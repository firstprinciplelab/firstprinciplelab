'use strict';
export class RawNodeCache {
  constructor() { this.store = new Map(); }
  get(key) { return this.store.get(key); }
  set(key, value) { this.store.set(key, value); return value; }
  delete(key) { return this.store.delete(key); }
  clear() { this.store.clear(); }
}
export default RawNodeCache;
