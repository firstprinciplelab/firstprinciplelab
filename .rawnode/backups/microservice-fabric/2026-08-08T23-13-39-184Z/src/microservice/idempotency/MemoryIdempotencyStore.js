'use strict';

import { IdempotencyConflictError } from '../errors/MicroserviceError.js';
import { sha256, stableStringify } from '../support/safe.js';

export class MemoryIdempotencyStore {
  constructor(options = {}) { this.ttlMs = Math.max(1, Number(options.ttlMs) || 86_400_000); this.pendingTtlMs = Math.max(1, Number(options.pendingTtlMs) || 60_000); this.maxEntries = Math.max(1, Number(options.maxEntries) || 100_000); this.entries = new Map(); this.stats = { hits: 0, misses: 0, conflicts: 0, pendingJoins: 0, completed: 0, failed: 0, evicted: 0 }; }
  fingerprint(payload) { return sha256(stableStringify(payload)); }
  async run(key, payload, work, options = {}) {
    const id = String(key || ''); if (!id) return await work(); this.prune(); const fingerprint = options.fingerprint || this.fingerprint(payload); const existing = this.entries.get(id);
    if (existing) {
      if (existing.fingerprint !== fingerprint) { this.stats.conflicts++; throw new IdempotencyConflictError(); }
      if (existing.state === 'completed') { this.stats.hits++; return existing.value; }
      if (existing.state === 'pending') { this.stats.pendingJoins++; return await existing.promise; }
    }
    this.stats.misses++; this.ensureCapacity();
    let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); promise.catch(() => {});
    const record = { key: id, fingerprint, state: 'pending', createdAt: Date.now(), expiresAt: Date.now() + this.pendingTtlMs, promise, resolve, reject, value: undefined, error: null }; this.entries.set(id, record);
    try { const value = await work(); record.state = 'completed'; record.value = value; record.expiresAt = Date.now() + Number(options.ttlMs || this.ttlMs); record.resolve(value); this.stats.completed++; return value; }
    catch (error) { record.state = 'failed'; record.error = { code: error?.code || null, message: error?.message || String(error) }; record.expiresAt = Date.now() + Math.min(this.ttlMs, 60_000); record.reject(error); this.entries.delete(id); this.stats.failed++; throw error; }
  }
  get(key) { this.prune(); return this.entries.get(String(key)) || null; }
  delete(key) { return this.entries.delete(String(key)); }
  ensureCapacity() { while (this.entries.size >= this.maxEntries) { this.entries.delete(this.entries.keys().next().value); this.stats.evicted++; } }
  prune(now = Date.now()) { for (const [key, record] of this.entries) if (record.expiresAt <= now) this.entries.delete(key); }
  snapshot() { this.prune(); return { driver: 'memory', entries: this.entries.size, ttlMs: this.ttlMs, pendingTtlMs: this.pendingTtlMs, maxEntries: this.maxEntries, stats: { ...this.stats } }; }
  async close() { for (const record of this.entries.values()) if (record.state === 'pending') record.reject(Object.assign(new Error('Idempotency store closed.'), { code: 'MICROSERVICE_IDEMPOTENCY_STORE_CLOSED' })); this.entries.clear(); }
}
export default MemoryIdempotencyStore;
