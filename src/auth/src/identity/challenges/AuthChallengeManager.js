'use strict';

import { OneTimeCredentialStore } from '../stores/OneTimeCredentialStore.js';
import { deepFreeze, randomId } from '../support.js';

export class AuthChallengeManager {
  constructor(options = {}) {
    if (!options.hasher && !options.store) throw new TypeError('AuthChallengeManager requires a hasher or credential store.');
    this.ownsStore = options.ownsStore ?? !options.store;
    this.store = options.store || new OneTimeCredentialStore({ hasher: options.hasher, store: options.atomicStore, ownsStore: false, prefix: options.prefix || 'auth:challenge:', ttl: options.ttl || '10m' });
    this.defaultTtl = options.ttl || '10m';
    this.audit = options.audit || null;
    this.metrics = options.metrics || null;
  }

  async issue(type, subjectId, options = {}) {
    const issued = await this.store.issue(`challenge:${String(type)}`, String(subjectId), {
      ttl: options.ttl || this.defaultTtl,
      bytes: options.bytes || 32,
      maxAttempts: options.maxAttempts || 5,
      metadata: {
        challengeId: options.challengeId || randomId('challenge'),
        guard: options.guard || null,
        tenantId: options.tenantId || null,
        requiredAssurance: options.requiredAssurance || null,
        methods: [...(options.methods || [])],
        context: options.context || {},
      },
    });
    await this.audit?.record?.('auth:challenge:issued', { type: String(type), subjectId: String(subjectId), challengeId: issued.id, tenantId: options.tenantId || null });
    this.metrics?.inc?.('challenge_issued_total', { type: safeLabel(type) });
    return deepFreeze({ ...issued, type: String(type), challengeId: issued.id, methods: [...(options.methods || [])] });
  }

  async consume(type, token, options = {}) {
    const consumed = await this.store.consume(`challenge:${String(type)}`, token, options);
    const outcome = consumed.ok ? 'accepted' : consumed.reason || 'rejected';
    this.metrics?.inc?.('challenge_consumed_total', { type: safeLabel(type), outcome: safeLabel(outcome) });
    await this.audit?.record?.(`auth:challenge:${outcome}`, { type: String(type), subjectId: consumed.subjectId || null, reason: consumed.reason || null });
    return deepFreeze(consumed);
  }

  revoke(type, id) { return this.store.revoke(`challenge:${String(type)}`, id); }
  health() { return this.store.health(); }
  close() { return this.ownsStore ? this.store.close() : undefined; }
}
function safeLabel(value) { return String(value || 'unknown').replace(/[^a-zA-Z0-9_.:-]/g, '_').slice(0, 64); }
export default AuthChallengeManager;
