'use strict';

export class RawNodeCache {
  constructor() {
    this.store = new Map();
  }
  get(key) { return this.store.get(key); }
  set(key, value) { this.store.set(key, value); return this; }
  has(key) { return this.store.has(key); }
  delete(key) { return this.store.delete(key); }
  clear() { const size = this.store.size; this.store.clear(); return size; }
  async close() { this.store.clear(); }
}

export default RawNodeCache;
