'use strict';

export class LRUCache {
  constructor(max = 2048) {
    if (!Number.isSafeInteger(max) || max < 1) throw new TypeError('LRU max must be a positive safe integer');
    this.max = max;
    this.map = new Map();
  }

  get size() { return this.map.size; }

  has(key) { return this.map.has(key); }

  get(key) {
    if (!this.map.has(key)) return undefined;
    const value = this.map.get(key);
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  set(key, value) {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, value);
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
    return this;
  }

  delete(key) { return this.map.delete(key); }
  clear() { this.map.clear(); }
  keys() { return this.map.keys(); }
  entries() { return this.map.entries(); }
}

export default LRUCache;
