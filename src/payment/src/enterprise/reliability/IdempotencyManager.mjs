'use strict';

import {
  IdempotencyConflictError,
  IdempotencyInProgressError,
  IdempotencyRequiredError,
  IdempotencyWaitTimeoutError,
} from '../errors/PaymentError.mjs';
import { PaymentResult } from '../domain/PaymentResult.mjs';
import { sha256, stableSerialize } from '../support/stable.mjs';

export class IdempotencyManager {
  constructor(store, options = {}) {
    if (!store) throw new TypeError('IdempotencyManager requires a store.');
    this.store = store;
    this.enabled = options.enabled !== false;
    this.ttlMs = Math.max(1_000, Number(options.ttlMs || 86_400_000));
    this.waitTimeoutMs = Math.max(100, Number(options.waitTimeoutMs || 60_000));
    this.prefix = options.prefix || 'rawnode:payment:idempotency:';
    this.owner = options.owner || `${process.pid}`;
    this.metrics = options.metrics || null;
  }

  key(scope, key) { return `${this.prefix}${sha256(`${scope}:${key}`)}`; }

  async execute(options = {}, callback) {
    if (typeof callback !== 'function') throw new TypeError('Idempotency execute() requires a callback.');
    if (options.required === true && !options.idempotencyKey) {
      throw new IdempotencyRequiredError(undefined, { details: { scope: options.scope || 'payment' } });
    }
    if (!this.enabled || !options.idempotencyKey) return callback({ replayed: false });

    const scope = options.scope || 'payment';
    const storageKey = this.key(scope, options.idempotencyKey);
    const requestHash = sha256(stableSerialize(options.request));
    const ttlMs = Number(options.ttlMs || this.ttlMs);
    const waitTimeoutMs = Number(options.waitTimeoutMs || this.waitTimeoutMs);

    let reservation;
    try {
      reservation = await this.store.reserve(storageKey, requestHash, ttlMs, { owner: this.owner });
    } catch (error) {
      if (error instanceof IdempotencyConflictError) this.metrics?.increment?.('idempotency_conflicts', 1, { scope });
      throw error;
    }

    if (reservation.status === 'completed') {
      this.metrics?.increment?.('idempotency_replays', 1, { scope });
      return restoreResult(reservation.value, true);
    }

    if (reservation.status === 'in_progress') {
      this.metrics?.increment?.('idempotency_waits', 1, { scope });
      let value;
      try { value = await this.store.wait(storageKey, requestHash, waitTimeoutMs, options.signal); }
      catch (error) {
        if (error instanceof IdempotencyConflictError) throw error;
        throw new IdempotencyInProgressError(undefined, { cause: error, details: { scope, waitTimeoutMs } });
      }
      if (value === undefined) throw new IdempotencyWaitTimeoutError(undefined, { details: { scope, waitTimeoutMs } });
      return restoreResult(value, true);
    }

    if (reservation.status !== 'reserved') {
      throw new IdempotencyConflictError('Unexpected idempotency reservation state.', {
        details: { scope, status: reservation.status },
      });
    }

    try {
      const value = await callback({ replayed: false, storageKey, requestHash });
      await this.store.complete(storageKey, requestHash, serializeResult(value), ttlMs, { owner: this.owner });
      this.metrics?.increment?.('idempotency_completed', 1, { scope });
      return value;
    } catch (error) {
      await Promise.resolve(
        this.store.fail(storageKey, requestHash, error, { retain: options.retainFailures === true, owner: this.owner }),
      ).catch(() => {});
      throw error;
    }
  }
}

function serializeResult(value) {
  if (value instanceof PaymentResult || value?.constructor?.name === 'PaymentResult') {
    return { __rawnodePaymentResult: true, ...value.toJSON({ includeRaw: true }) };
  }
  if (value && typeof value.toJSON === 'function') return { __rawnodeJsonResult: true, value: value.toJSON() };
  return value;
}

function restoreResult(value, replayed) {
  if (value?.__rawnodePaymentResult === true) {
    const copy = { ...value };
    delete copy.__rawnodePaymentResult;
    return new PaymentResult({ ...copy, idempotencyReplayed: replayed });
  }
  if (value?.__rawnodeJsonResult === true) return { ...value.value, idempotencyReplayed: replayed };
  if (value && typeof value === 'object' && !Array.isArray(value)) return { ...value, idempotencyReplayed: replayed };
  return value;
}

export default IdempotencyManager;
