'use strict';

import { randomUUID } from 'node:crypto';
import { RawMongoConfigurationError } from '../errors.js';

function plain(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function isEmptyMongoFilter(filter) {
  return !plain(filter) || Object.keys(filter).length === 0;
}

/** Explicit, expiring capability for broad/destructive data operations. */
export class DestructiveIntent {
  constructor(options = {}) {
    if (!options.reason || !String(options.reason).trim()) {
      throw new RawMongoConfigurationError('DestructiveIntent requires a non-empty reason.', {
        code: 'RAWMONGO_DESTRUCTIVE_REASON_REQUIRED',
      });
    }
    this.id = options.id || randomUUID();
    this.reason = String(options.reason).trim();
    this.actor = options.actor == null ? null : String(options.actor);
    this.operation = options.operation == null ? null : String(options.operation);
    this.namespace = options.namespace == null ? null : String(options.namespace);
    this.deploymentId = options.deploymentId == null ? null : String(options.deploymentId);
    this.maxAffected = options.maxAffected == null ? null : Number(options.maxAffected);
    this.issuedAt = Number(options.issuedAt || Date.now());
    this.expiresAt = Number(options.expiresAt || this.issuedAt + Math.max(1_000, Number(options.ttlMS || 15 * 60_000)));
    this.metadata = Object.freeze({ ...(options.metadata || {}) });
    Object.freeze(this);
  }

  assert(context = {}) {
    const now = Number(context.now || Date.now());
    if (this.expiresAt <= now) {
      throw new RawMongoConfigurationError('DestructiveIntent has expired.', {
        code: 'RAWMONGO_DESTRUCTIVE_INTENT_EXPIRED',
        details: { id: this.id, expiresAt: this.expiresAt, now },
      });
    }
    if (this.operation && context.operation && this.operation !== context.operation) {
      throw new RawMongoConfigurationError(`DestructiveIntent is scoped to [${this.operation}], not [${context.operation}].`, {
        code: 'RAWMONGO_DESTRUCTIVE_OPERATION_MISMATCH',
      });
    }
    if (this.namespace && context.namespace && this.namespace !== context.namespace) {
      throw new RawMongoConfigurationError(`DestructiveIntent is scoped to [${this.namespace}], not [${context.namespace}].`, {
        code: 'RAWMONGO_DESTRUCTIVE_NAMESPACE_MISMATCH',
      });
    }
    if (context.requireActor === true && !this.actor) {
      throw new RawMongoConfigurationError('DestructiveIntent requires an actor in strict mode.', {
        code: 'RAWMONGO_DESTRUCTIVE_ACTOR_REQUIRED',
      });
    }
    return true;
  }

  toJSON() {
    return { id: this.id, reason: this.reason, actor: this.actor, operation: this.operation, namespace: this.namespace, deploymentId: this.deploymentId, maxAffected: this.maxAffected, issuedAt: this.issuedAt, expiresAt: this.expiresAt, metadata: this.metadata };
  }

  static issue(options = {}) { return new this(options); }
}

function normalizeIntent(value) {
  if (value instanceof DestructiveIntent) return value;
  if (plain(value)) return new DestructiveIntent(value);
  return null;
}

/**
 * Enforce or audit explicit destructive intent without changing compat-mode
 * behavior. The caller determines whether a filter is broad.
 */
export function assertDestructiveIntent(options = {}) {
  if (options.broad !== true) return null;
  const client = options.client || null;
  const profile = String(options.profile || client?.options?.profile || 'compat');
  const policy = String(options.policy || client?.options?.destructiveIntentPolicy || (profile === 'strict' ? 'require' : 'allow'));
  const namespace = options.namespace || null;
  const operation = options.operation || 'destructive-operation';
  const supplied = options.intent || options.capability || null;
  const intent = normalizeIntent(supplied);

  if (intent) intent.assert({ operation, namespace, requireActor: profile === 'strict' });
  if (!intent && options.allowAll !== true && policy === 'require') {
    throw new RawMongoConfigurationError(
      `RawMongo [${operation}] against the full namespace [${namespace || 'unknown'}] requires a DestructiveIntent.`,
      {
        code: 'RAWMONGO_DESTRUCTIVE_INTENT_REQUIRED',
        details: { operation, namespace, profile },
      },
    );
  }

  const event = Object.freeze({
    operation,
    namespace,
    profile,
    policy,
    authorized: !!intent || options.allowAll === true,
    intent: intent?.toJSON?.() || null,
    at: Date.now(),
  });
  if (policy === 'audit' || policy === 'warn' || policy === 'require') {
    try { client?.emit?.('destructiveOperation', event); } catch {}
    try { client?.flightRecorder?.record?.('destructiveOperation', event); } catch {}
  }
  return intent || (options.allowAll === true ? Object.freeze({ allowAll: true }) : null);
}

export default DestructiveIntent;
