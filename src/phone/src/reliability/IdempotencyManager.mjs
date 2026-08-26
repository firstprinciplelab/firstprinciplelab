'use strict';

export class MemoryIdempotencyStore {
  constructor(options = {}) { this.maxEntries = Math.max(1, Number(options.maxEntries) || 100_000); this.ttlMs = Math.max(1000, Number(options.ttlMs) || 24 * 60 * 60 * 1000); this.map = new Map(); }
  async get(key) { const item = this.map.get(String(key)); if (!item) return null; if (item.expiresAt <= Date.now()) { this.map.delete(String(key)); return null; } return item.value; }
  async set(key, value, ttlMs = this.ttlMs) { if (this.map.size >= this.maxEntries && !this.map.has(String(key))) this.map.delete(this.map.keys().next().value); this.map.set(String(key), { value, expiresAt: Date.now() + ttlMs }); return value; }
  async delete(key) { return this.map.delete(String(key)); }
  snapshot() { return { size: this.map.size, maxEntries: this.maxEntries, ttlMs: this.ttlMs }; }
}

export class IdempotencyManager {
  constructor(options = {}) { this.store = options.store || new MemoryIdempotencyStore(options); this.inFlight = new Map(); this.ttlMs = Math.max(1000, Number(options.ttlMs) || 24 * 60 * 60 * 1000); this.prefix = options.prefix || 'phone:'; }
  async run(key, operation, options = {}) {
    if (!key) return operation();
    const full = `${this.prefix}${options.scope || ''}:${key}`;
    const cached = await this.store.get(full);
    if (cached != null) return cached;
    if (this.inFlight.has(full)) return this.inFlight.get(full);
    const promise = Promise.resolve().then(operation).then(async (value) => { await this.store.set(full, value, options.ttlMs || this.ttlMs); return value; }).finally(() => this.inFlight.delete(full));
    this.inFlight.set(full, promise);
    return promise;
  }
  async forget(key, options = {}) { return this.store.delete(`${this.prefix}${options.scope || ''}:${key}`); }
  snapshot() { return { inFlight: this.inFlight.size, store: this.store.snapshot?.() || null }; }
}
export default IdempotencyManager;
