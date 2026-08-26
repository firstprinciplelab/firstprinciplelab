'use strict';
export class StickyRoutingStore {
  constructor(options = {}) { this.ttlMs = Math.max(1000, Number(options.ttlMs) || 24 * 60 * 60 * 1000); this.maxEntries = Math.max(1, Number(options.maxEntries) || 100_000); this.map = new Map(); }
  async get(key) { const item = this.map.get(String(key)); if (!item) return null; if (item.expiresAt <= Date.now()) { this.map.delete(String(key)); return null; } return item.provider; }
  async set(key, provider, ttlMs = this.ttlMs) { if (this.map.size >= this.maxEntries && !this.map.has(String(key))) this.map.delete(this.map.keys().next().value); this.map.set(String(key), { provider, expiresAt: Date.now() + ttlMs }); return provider; }
  async delete(key) { return this.map.delete(String(key)); }
  snapshot() { return { size: this.map.size, ttlMs: this.ttlMs, maxEntries: this.maxEntries }; }
}
export default StickyRoutingStore;
