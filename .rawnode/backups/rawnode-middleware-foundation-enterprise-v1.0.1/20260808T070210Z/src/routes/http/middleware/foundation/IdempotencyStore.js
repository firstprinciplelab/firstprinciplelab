'use strict';

export class MemoryIdempotencyStore {
  constructor(options = {}) {
    this.maximumEntries = Math.max(1, Number(options.maximumEntries) || 10_000);
    this.defaultTtlMs = Math.max(1_000, Number(options.ttlMs) || 24 * 60 * 60 * 1_000);
    this.records = new Map();
    this.stats = { created: 0, hits: 0, conflicts: 0, completed: 0, failed: 0, evicted: 0, expired: 0 };
  }

  begin(key, fingerprint, options = {}) {
    this.prune();
    const now = Date.now();
    const existing = this.records.get(key);
    if (existing) {
      this.stats.hits += 1;
      if (existing.fingerprint !== fingerprint) this.stats.conflicts += 1;
      return { owner: false, record: existing };
    }
    while (this.records.size >= this.maximumEntries) {
      const oldest = this.records.keys().next().value;
      if (oldest === undefined) break;
      const record = this.records.get(oldest);
      this.records.delete(oldest);
      this.stats.evicted += 1;
      record?.reject?.(Object.assign(new Error('Idempotency record evicted.'), { code: 'IDEMPOTENCY_RECORD_EVICTED' }));
    }
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    // Pending waiters attach explicit handlers. This guard prevents a failed
    // owner request with no waiters from becoming an unhandled rejection.
    promise.catch(() => {});
    const ttlMs = Math.max(1_000, Number(options.ttlMs) || this.defaultTtlMs);
    const record = {
      key,
      fingerprint,
      state: 'pending',
      createdAt: now,
      expiresAt: now + ttlMs,
      response: null,
      promise,
      resolve,
      reject,
    };
    this.records.set(key, record);
    this.stats.created += 1;
    return { owner: true, record };
  }

  complete(key, response) {
    const record = this.records.get(key);
    if (!record) return false;
    record.state = 'completed';
    record.response = response;
    this.stats.completed += 1;
    record.resolve(response);
    record.resolve = null;
    record.reject = null;
    return true;
  }

  fail(key, error, options = {}) {
    const record = this.records.get(key);
    if (!record) return false;
    this.stats.failed += 1;
    record.state = 'failed';
    record.reject?.(error);
    if (options.retain !== true) this.records.delete(key);
    return true;
  }

  forget(key) {
    return this.records.delete(key);
  }

  prune(now = Date.now()) {
    for (const [key, record] of this.records) {
      if (record.expiresAt > now) continue;
      this.records.delete(key);
      this.stats.expired += 1;
      record.reject?.(Object.assign(new Error('Idempotency record expired.'), { code: 'IDEMPOTENCY_RECORD_EXPIRED' }));
    }
  }

  snapshot() {
    const states = Object.create(null);
    for (const record of this.records.values()) states[record.state] = (states[record.state] || 0) + 1;
    return Object.freeze({ entries: this.records.size, maximumEntries: this.maximumEntries, states: Object.freeze(states), stats: Object.freeze({ ...this.stats }) });
  }
}

export default MemoryIdempotencyStore;
