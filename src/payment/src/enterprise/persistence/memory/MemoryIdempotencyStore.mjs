'use strict';
import { IdempotencyConflictError } from '../../errors/PaymentError.mjs';

export class MemoryIdempotencyStore {
  constructor(options = {}) {
    this.maxEntries = Math.max(1, Number(options.maxEntries ?? 100_000));
    this.clock = options.clock || { now: () => Date.now() };
    this.records = new Map();
  }

  reserve(key, requestHash, ttlMs, metadata = {}) {
    this.#purgeExpired();
    const now = this.clock.now();
    let record = this.records.get(key);
    if (record && record.expiresAt <= now) { this.records.delete(key); record = null; }
    if (!record) {
      if (this.records.size >= this.maxEntries) this.#evictOldest();
      if (this.records.size >= this.maxEntries) {
        throw new Error('Memory idempotency store reached capacity while all entries are in progress.');
      }
      record = {
        key,
        requestHash,
        owner: metadata.owner || null,
        status: 'in_progress',
        createdAt: now,
        updatedAt: now,
        expiresAt: now + ttlMs,
        value: undefined,
        waiters: new Set(),
      };
      this.records.set(key, record);
      return { status: 'reserved', record: this.#public(record) };
    }
    if (record.requestHash !== requestHash) throw new IdempotencyConflictError(undefined, { details: { key } });
    if (record.status === 'completed') return { status: 'completed', value: record.value, record: this.#public(record) };
    return { status: 'in_progress', record: this.#public(record) };
  }

  complete(key, requestHash, value, ttlMs, metadata = {}) {
    const record = this.records.get(key);
    this.#assertOwnership(record, key, requestHash, metadata.owner);
    record.status = 'completed';
    record.value = value;
    record.updatedAt = this.clock.now();
    record.expiresAt = record.updatedAt + ttlMs;
    for (const waiter of record.waiters) waiter.resolve(value);
    record.waiters.clear();
    return this.#public(record);
  }

  fail(key, requestHash, error, metadata = {}) {
    const record = this.records.get(key);
    if (!record || record.requestHash !== requestHash) return false;
    if (metadata.owner && record.owner && metadata.owner !== record.owner) {
      throw new IdempotencyConflictError('Idempotency reservation is no longer owned by this executor.', {
        details: { key },
      });
    }
    for (const waiter of record.waiters) waiter.reject(error);
    record.waiters.clear();
    this.records.delete(key);
    return true;
  }

  wait(key, requestHash, timeoutMs = 60_000, signal) {
    const record = this.records.get(key);
    if (!record || record.requestHash !== requestHash) return Promise.resolve(undefined);
    if (record.status === 'completed') return Promise.resolve(record.value);
    if (signal?.aborted) return Promise.reject(signal.reason || new Error('Aborted'));
    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject, timer: null, onAbort: null };
      const cleanup = () => {
        clearTimeout(waiter.timer);
        signal?.removeEventListener?.('abort', waiter.onAbort);
        record.waiters.delete(waiter);
      };
      waiter.resolve = (value) => { cleanup(); resolve(value); };
      waiter.reject = (error) => { cleanup(); reject(error); };
      if (timeoutMs > 0) waiter.timer = setTimeout(() => waiter.resolve(undefined), timeoutMs);
      if (signal) {
        waiter.onAbort = () => waiter.reject(signal.reason || new Error('Aborted'));
        signal.addEventListener('abort', waiter.onAbort, { once: true });
      }
      record.waiters.add(waiter);
    });
  }

  get(key) {
    const record = this.records.get(key);
    if (!record || record.expiresAt <= this.clock.now()) { if (record) this.records.delete(key); return null; }
    return this.#public(record);
  }
  delete(key) { return this.records.delete(key); }
  clear() { this.records.clear(); }
  snapshot() {
    let inProgress = 0;
    let completed = 0;
    for (const record of this.records.values()) record.status === 'completed' ? completed++ : inProgress++;
    return { driver: 'memory', size: this.records.size, inProgress, completed, maxEntries: this.maxEntries };
  }

  #assertOwnership(record, key, requestHash, owner) {
    if (!record || record.requestHash !== requestHash || record.status !== 'in_progress') {
      throw new IdempotencyConflictError('Idempotency reservation is missing or no longer owned.', { details: { key } });
    }
    if (owner && record.owner && owner !== record.owner) {
      throw new IdempotencyConflictError('Idempotency reservation is no longer owned by this executor.', { details: { key } });
    }
  }

  #public(record) {
    return {
      key: record.key,
      requestHash: record.requestHash,
      owner: record.owner || null,
      status: record.status,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      expiresAt: record.expiresAt,
    };
  }
  #purgeExpired() {
    const now = this.clock.now();
    for (const [key, record] of this.records) if (record.expiresAt <= now) this.records.delete(key);
  }
  #evictOldest() {
    let candidate = null;
    for (const [key, record] of this.records) {
      if (record.status === 'in_progress') continue;
      if (!candidate || record.updatedAt < candidate[1].updatedAt) candidate = [key, record];
    }
    if (candidate) this.records.delete(candidate[0]);
  }
}
export default MemoryIdempotencyStore;
