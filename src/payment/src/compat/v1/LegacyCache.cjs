'use strict';

class LegacyCache {
  constructor(options = {}) {
    this.store = new Map();
    this.maxItems = Number.isInteger(options.maxItems) ? Math.max(1, options.maxItems) : 50_000;
  }
  set(key, value, ttl) {
    const normalized = String(key);
    this.store.delete(normalized);
    this.store.set(normalized, { value, expires: Number.isFinite(ttl) && ttl > 0 ? Date.now() + ttl : 0 });
    while (this.store.size > this.maxItems) this.store.delete(this.store.keys().next().value);
    return value;
  }
  get(key) {
    const normalized = String(key);
    const cached = this.store.get(normalized);
    if (!cached) return null;
    if (cached.expires && Date.now() > cached.expires) { this.store.delete(normalized); return null; }
    this.store.delete(normalized);
    this.store.set(normalized, cached);
    return cached.value;
  }
  delete(key) { return this.store.delete(String(key)); }
  clear() { this.store.clear(); }
  snapshot() { return { size: this.store.size, maxItems: this.maxItems }; }
}
module.exports = LegacyCache;
