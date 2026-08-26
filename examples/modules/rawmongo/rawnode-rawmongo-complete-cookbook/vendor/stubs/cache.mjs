'use strict';
export class RawNodeCache {
  constructor(options = {}) { this.options = options; this.store = new Map(); }
  async get(key) { return this.store.get(String(key)); }
  async set(key, value) { this.store.set(String(key), value); return true; }
  async delete(key) { return this.store.delete(String(key)); }
  async del(key) { return this.delete(key); }
  async forget(key) { return this.delete(key); }
  async clear() { const size = this.store.size; this.store.clear(); return size; }
  async close() { this.store.clear(); }
}
export default RawNodeCache;
