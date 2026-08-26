'use strict';

import { createHash } from 'node:crypto';
import { stableSerialize } from '../support/stable.mjs';
import { PaymentPersistenceError } from '../errors/PaymentError.mjs';

export class PaymentLedger {
  constructor(store, options = {}) {
    if (!store) throw new TypeError('PaymentLedger requires a ledger store.');
    this.store = store;
    this.enabled = options.enabled !== false;
    this.strict = options.strict === true;
    this.hashAlgorithm = options.hashAlgorithm || 'sha256';
    this.metrics = options.metrics || null;
    this.maxAppendAttempts = Math.max(1, Number(options.maxAppendAttempts || 8));
    this.sequenceByTenant = new Map();
    this.locks = new Map();
  }

  async append(input = {}) {
    if (!this.enabled) return null;
    const key = tenantKey(input.tenantId);
    return this.#serialize(key, async () => {
      const tenantId = input.tenantId ?? null;
      let lastError = null;

      for (let attempt = 1; attempt <= this.maxAppendAttempts; attempt++) {
        const previous = await this.store.last?.({ tenantId });
        const sequence = Number(previous?.sequence || this.sequenceByTenant.get(key) || 0) + 1;
        const entry = {
          id: input.id || `${key}:${sequence}`,
          sequence,
          previousHash: previous?.hash || null,
          tenantId,
          paymentId: input.paymentId || input.operationId || null,
          operationId: input.operationId || null,
          provider: input.provider || null,
          providerId: input.providerId || null,
          operation: input.operation || null,
          type: input.type || 'event',
          status: input.status || null,
          amountMinor: input.amountMinor ?? null,
          currency: input.currency ? String(input.currency).toUpperCase() : null,
          metadata: input.metadata || null,
          createdAt: input.createdAt || new Date().toISOString(),
        };
        entry.hash = hashEntry(entry, this.hashAlgorithm);

        try {
          const stored = await this.store.append(entry);
          this.sequenceByTenant.set(key, sequence);
          this.metrics?.increment?.('ledger_entries', 1, { type: entry.type, provider: entry.provider || 'unknown' });
          return stored;
        } catch (error) {
          lastError = error;
          if (isSequenceConflict(error) && attempt < this.maxAppendAttempts) {
            this.metrics?.increment?.('ledger_conflicts', 1, { type: entry.type, provider: entry.provider || 'unknown' });
            continue;
          }
          this.metrics?.increment?.('ledger_failures', 1, { type: entry.type, provider: entry.provider || 'unknown' });
          if (this.strict) {
            throw new PaymentPersistenceError('Unable to append the payment ledger entry.', {
              cause: error,
              ambiguous: true,
              details: { tenantId, sequence, operationId: entry.operationId, attempts: attempt },
            });
          }
          return null;
        }
      }

      if (this.strict) {
        throw new PaymentPersistenceError('Unable to append the payment ledger entry after optimistic retries.', {
          cause: lastError,
          ambiguous: true,
          details: { tenantId, attempts: this.maxAppendAttempts, operationId: input.operationId || null },
        });
      }
      return null;
    });
  }

  recordResult(result, request = {}, context = {}) {
    return this.append({
      tenantId: result.tenantId ?? context.tenantId ?? null,
      paymentId: result.id || result.operationId,
      operationId: result.operationId || context.operationId,
      provider: result.provider,
      providerId: result.id,
      operation: result.operation,
      type: result.success ? 'operation_succeeded' : 'operation_failed',
      status: result.status,
      amountMinor: result.amount ?? request.amount ?? null,
      currency: result.currency ?? request.currency ?? null,
      metadata: {
        traceId: result.traceId || context.traceId || null,
        attempts: result.attempts,
        providerRequestId: result.providerRequestId || null,
      },
      createdAt: result.createdAt,
    });
  }

  async verify(query = {}) {
    const entries = await this.store.list({ ...query, limit: query.limit ?? undefined });
    const failures = [];
    let previousHash = null;
    let previousSequence = 0;

    for (const entry of entries) {
      const expectedHash = hashEntry(entry, this.hashAlgorithm);
      if (entry.hash !== expectedHash) {
        failures.push({ sequence: entry.sequence, code: 'HASH_MISMATCH', expectedHash, actualHash: entry.hash });
      }
      if (entry.previousHash !== previousHash) {
        failures.push({
          sequence: entry.sequence,
          code: 'PREVIOUS_HASH_MISMATCH',
          expectedPreviousHash: previousHash,
          actualPreviousHash: entry.previousHash,
        });
      }
      if (Number(entry.sequence) !== previousSequence + 1) {
        failures.push({ sequence: entry.sequence, code: 'SEQUENCE_GAP', expectedSequence: previousSequence + 1 });
      }
      previousHash = entry.hash;
      previousSequence = Number(entry.sequence);
    }

    return {
      ok: failures.length === 0,
      count: entries.length,
      failures,
      lastHash: previousHash,
      lastSequence: previousSequence,
    };
  }

  snapshot() {
    return {
      enabled: this.enabled,
      strict: this.strict,
      hashAlgorithm: this.hashAlgorithm,
      maxAppendAttempts: this.maxAppendAttempts,
      store: this.store.snapshot?.() || null,
    };
  }

  async #serialize(key, callback) {
    const previous = this.locks.get(key) || Promise.resolve();
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const tail = previous.then(() => gate);
    this.locks.set(key, tail);
    await previous;
    try { return await callback(); }
    finally {
      release();
      if (this.locks.get(key) === tail) this.locks.delete(key);
    }
  }
}

function isSequenceConflict(error) {
  return error?.code === 11000
    || error?.code === 'DUPLICATE_KEY'
    || /duplicate|unique|sequence conflict/i.test(error?.message || '');
}

function hashEntry(entry, algorithm) {
  const source = { ...entry };
  delete source.hash;
  return createHash(algorithm).update(stableSerialize(source)).digest('hex');
}

function tenantKey(value) {
  return value == null ? '_' : String(value);
}

export default PaymentLedger;
