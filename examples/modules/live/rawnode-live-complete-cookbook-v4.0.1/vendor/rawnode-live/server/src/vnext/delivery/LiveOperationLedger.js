// src/live/src/vnext/delivery/LiveOperationLedger.js
'use strict';

import { createHash } from 'node:crypto';
import { stableStringify } from '../../util/stableStringify.js';
import { LIVE_DELIVERY_STATE } from '../../protocol/LiveProtocol.js';
import { parseBytes } from '../../security/payload.js';

const TERMINAL = new Set([
  LIVE_DELIVERY_STATE.ACKNOWLEDGED,
  LIVE_DELIVERY_STATE.REJECTED,
  LIVE_DELIVERY_STATE.SUPERSEDED,
  LIVE_DELIVERY_STATE.CANCELLED,
  LIVE_DELIVERY_STATE.OUTCOME_UNKNOWN,
]);

const TRANSITIONS = Object.freeze({
  [LIVE_DELIVERY_STATE.NOT_ADMITTED]: new Set([
    LIVE_DELIVERY_STATE.QUEUED,
    LIVE_DELIVERY_STATE.ACCEPTED,
    LIVE_DELIVERY_STATE.REJECTED,
    LIVE_DELIVERY_STATE.CANCELLED,
  ]),
  [LIVE_DELIVERY_STATE.QUEUED]: new Set([
    LIVE_DELIVERY_STATE.SENT,
    LIVE_DELIVERY_STATE.ACCEPTED,
    LIVE_DELIVERY_STATE.REJECTED,
    LIVE_DELIVERY_STATE.SUPERSEDED,
    LIVE_DELIVERY_STATE.CANCELLED,
  ]),
  [LIVE_DELIVERY_STATE.SENT]: new Set([
    LIVE_DELIVERY_STATE.WRITTEN,
    LIVE_DELIVERY_STATE.POSSIBLY_EXECUTED,
    LIVE_DELIVERY_STATE.ACCEPTED,
    LIVE_DELIVERY_STATE.REJECTED,
    LIVE_DELIVERY_STATE.CANCELLED,
    LIVE_DELIVERY_STATE.OUTCOME_UNKNOWN,
  ]),
  [LIVE_DELIVERY_STATE.WRITTEN]: new Set([
    LIVE_DELIVERY_STATE.POSSIBLY_EXECUTED,
    LIVE_DELIVERY_STATE.ACCEPTED,
    LIVE_DELIVERY_STATE.REJECTED,
    LIVE_DELIVERY_STATE.OUTCOME_UNKNOWN,
  ]),
  [LIVE_DELIVERY_STATE.POSSIBLY_EXECUTED]: new Set([
    LIVE_DELIVERY_STATE.ACCEPTED,
    LIVE_DELIVERY_STATE.ACKNOWLEDGED,
    LIVE_DELIVERY_STATE.REJECTED,
    LIVE_DELIVERY_STATE.OUTCOME_UNKNOWN,
  ]),
  [LIVE_DELIVERY_STATE.ACCEPTED]: new Set([
    LIVE_DELIVERY_STATE.ACKNOWLEDGED,
    LIVE_DELIVERY_STATE.REJECTED,
    LIVE_DELIVERY_STATE.OUTCOME_UNKNOWN,
  ]),
});

export class LiveOperationConflictError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'LiveOperationConflictError';
    this.code = options.code || 'LIVE_OPERATION_CONFLICT';
    this.status = options.status || 409;
    this.details = options.details || null;
  }
}

/**
 * Bounded idempotency ledger for action admission and canonical-result replay.
 *
 * Semantics are deliberately honest: network delivery is at-least-once. The
 * same operation identity may arrive repeatedly, but a matching fingerprint
 * receives one canonical result. A reused identity with different input is
 * rejected as an idempotency conflict.
 */
export class LiveOperationLedger {
  constructor(options = {}) {
    this.maxEntries = integer(options.maxEntries, 10_000, 1);
    this.ttlMs = integer(options.ttlMs, 30 * 60_000, 1_000);
    this.maxResultBytes = Math.max(1_024, parseBytes(options.maxResultBytes, 2 * 1024 * 1024));
    this.clock = typeof options.clock === 'function' ? options.clock : Date.now;
    this.records = new Map();
    this.stats = {
      admitted: 0,
      duplicates: 0,
      conflicts: 0,
      transitions: 0,
      committed: 0,
      rejected: 0,
      cancelled: 0,
      evicted: 0,
      expired: 0,
    };
  }

  fingerprint(input) {
    return createHash('sha256').update(stableStringify(input ?? null)).digest('base64url');
  }

  admit(input = {}) {
    const operationId = normalizeOperationId(input.operationId || input.actionId || input.requestId);
    const fingerprint = String(input.fingerprint || this.fingerprint(input.input ?? null));
    const now = this.clock();
    this.prune(now);

    const existing = this.records.get(operationId);
    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        this.stats.conflicts++;
        throw new LiveOperationConflictError('The operation identity was reused with different action input.', {
          code: 'LIVE_IDEMPOTENCY_KEY_REUSED',
          details: { operationId },
        });
      }
      existing.lastSeenAt = now;
      existing.updatedAt = now;
      existing.expiresAt = now + this.ttlMs;
      existing.duplicates++;
      this.records.delete(operationId);
      this.records.set(operationId, existing);
      this.stats.duplicates++;
      return Object.freeze({ duplicate: true, record: cloneRecord(existing) });
    }

    const record = {
      operationId,
      fingerprint,
      state: LIVE_DELIVERY_STATE.NOT_ADMITTED,
      componentId: input.componentId == null ? null : String(input.componentId),
      componentName: input.componentName == null ? null : String(input.componentName),
      action: input.action == null ? null : String(input.action),
      requestSequence: finiteOrNull(input.requestSequence),
      responseSequence: null,
      revision: finiteOrNull(input.revision),
      createdAt: now,
      updatedAt: now,
      lastSeenAt: now,
      expiresAt: now + this.ttlMs,
      duplicates: 0,
      result: null,
      error: null,
      meta: safeMeta(input.meta),
    };

    this.records.set(operationId, record);
    this.stats.admitted++;
    this._enforceBound();
    return Object.freeze({ duplicate: false, record: cloneRecord(record) });
  }

  get(operationId) {
    const id = normalizeOperationId(operationId);
    const record = this.records.get(id);
    if (!record) return null;
    if (record.expiresAt <= this.clock()) {
      this.records.delete(id);
      this.stats.expired++;
      return null;
    }
    return cloneRecord(record);
  }

  transition(operationId, nextState, patch = {}) {
    const id = normalizeOperationId(operationId);
    const record = this.records.get(id);
    if (!record) throw new LiveOperationConflictError('Unknown Live operation identity.', {
      code: 'LIVE_OPERATION_NOT_FOUND',
      status: 404,
      details: { operationId: id },
    });

    const next = String(nextState || '');
    if (record.state !== next && !TERMINAL.has(record.state)) {
      const allowed = TRANSITIONS[record.state];
      if (allowed && !allowed.has(next)) {
        throw new LiveOperationConflictError(`Invalid Live delivery transition ${record.state} -> ${next}.`, {
          code: 'LIVE_DELIVERY_TRANSITION_INVALID',
          details: { operationId: id, current: record.state, next },
        });
      }
      record.state = next;
      this.stats.transitions++;
    }

    if (patch.responseSequence != null) record.responseSequence = finiteOrNull(patch.responseSequence);
    if (patch.revision != null) record.revision = finiteOrNull(patch.revision);
    if (patch.result !== undefined) record.result = this._boundedResult(patch.result);
    if (patch.error !== undefined) record.error = safeError(patch.error);
    if (patch.meta) record.meta = { ...record.meta, ...safeMeta(patch.meta) };
    record.updatedAt = this.clock();
    record.expiresAt = record.updatedAt + this.ttlMs;

    if (next === LIVE_DELIVERY_STATE.ACKNOWLEDGED) this.stats.committed++;
    if (next === LIVE_DELIVERY_STATE.REJECTED) this.stats.rejected++;
    if (next === LIVE_DELIVERY_STATE.CANCELLED) this.stats.cancelled++;

    this.records.delete(id);
    this.records.set(id, record);
    return cloneRecord(record);
  }

  commit(operationId, result, patch = {}) {
    return this.transition(operationId, LIVE_DELIVERY_STATE.ACKNOWLEDGED, { ...patch, result });
  }

  reject(operationId, error, patch = {}) {
    return this.transition(operationId, LIVE_DELIVERY_STATE.REJECTED, { ...patch, error });
  }

  cancel(operationId, patch = {}) {
    const existing = this.get(operationId);
    if (!existing || TERMINAL.has(existing.state)) return existing;
    return this.transition(operationId, LIVE_DELIVERY_STATE.CANCELLED, patch);
  }

  pending(operationIds = null) {
    const filter = operationIds == null ? null : new Set((Array.isArray(operationIds) ? operationIds : [operationIds]).map(String));
    const output = [];
    for (const record of this.records.values()) {
      if (filter && !filter.has(record.operationId)) continue;
      if (!TERMINAL.has(record.state)) output.push(cloneRecord(record));
    }
    return output;
  }

  prune(now = this.clock()) {
    // Records are kept in least-recently-touched order. Every touch refreshes
    // expiresAt and moves the record to the Map tail, so expiration pruning can
    // stop at the first live record instead of scanning the complete ledger on
    // every admission.
    for (const [key, record] of this.records) {
      if (record.expiresAt > now) break;
      this.records.delete(key);
      this.stats.expired++;
    }
    this._enforceBound();
    return this.records.size;
  }

  snapshot(options = {}) {
    const includeRecords = options.includeRecords === true;
    return Object.freeze({
      entries: this.records.size,
      maxEntries: this.maxEntries,
      ttlMs: this.ttlMs,
      maxResultBytes: this.maxResultBytes,
      stats: Object.freeze({ ...this.stats }),
      records: includeRecords ? Object.freeze(Array.from(this.records.values(), cloneRecord)) : undefined,
    });
  }

  close() {
    this.records.clear();
  }

  _boundedResult(result) {
    const serialized = JSON.stringify(result ?? null);
    const bytes = Buffer.byteLength(serialized);
    if (bytes > this.maxResultBytes) {
      throw new LiveOperationConflictError('Canonical Live operation result exceeds the ledger limit.', {
        code: 'LIVE_OPERATION_RESULT_TOO_LARGE',
        status: 413,
        details: { bytes, maximum: this.maxResultBytes },
      });
    }
    return JSON.parse(serialized);
  }

  _enforceBound() {
    while (this.records.size > this.maxEntries) {
      const oldest = this.records.keys().next().value;
      if (oldest === undefined) break;
      this.records.delete(oldest);
      this.stats.evicted++;
    }
  }
}

function normalizeOperationId(value) {
  const id = String(value || '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._:@-]{0,191}$/.test(id)) {
    throw new LiveOperationConflictError('A valid operationId/actionId is required.', {
      code: 'LIVE_OPERATION_ID_INVALID',
      status: 422,
    });
  }
  return id;
}

function finiteOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function safeMeta(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return Object.create(null);
  const out = Object.create(null);
  for (const [key, item] of Object.entries(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) continue;
    if (item == null || ['string', 'number', 'boolean'].includes(typeof item)) out[key] = item;
  }
  return out;
}

function safeError(error) {
  if (!error) return null;
  return {
    name: String(error.name || 'Error'),
    code: error.code == null ? 'LIVE_ACTION_FAILED' : String(error.code),
    message: String(error.message || error),
    retryable: error.retryable === true,
  };
}

function cloneRecord(record) {
  return Object.freeze({
    ...record,
    meta: Object.freeze({ ...record.meta }),
    result: record.result == null ? record.result : structuredClone(record.result),
    error: record.error ? Object.freeze({ ...record.error }) : null,
  });
}

function integer(value, fallback, minimum) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum ? number : fallback;
}

export default LiveOperationLedger;
