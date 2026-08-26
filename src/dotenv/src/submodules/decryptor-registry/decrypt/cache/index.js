
"use strict";
class LRU {
  constructor(opts) {
    const o = opts || {};
    this.max = typeof o.max === "number" ? o.max : 256;
    this.ttlMs = typeof o.ttlMs === "number" ? o.ttlMs : 300000;
    this._map = new Map();
    this.size = 0;
    this._onEvict = typeof o.onEvict === "function" ? o.onEvict : null;
  }
  _isExpired(e) { return (typeof e.expires === "number" && Date.now() >= e.expires); }
  get(k) {
    const e = this._map.get(k);
    if (e === undefined) { return undefined; }
    if (this._isExpired(e) === true) {
      this._map.delete(k); this.size = this._map.size;
      if (this._onEvict) this._onEvict(k, e.value);
      return undefined;
    }
    this._map.delete(k); this._map.set(k, e);
    return e.value;
  }
  set(k, v, ttl) {
    const expires = Date.now() + (typeof ttl === "number" ? ttl : this.ttlMs);
    if (this._map.has(k) === true) this._map.delete(k);
    this._map.set(k, { value: v, expires });
    while (this._map.size > this.max) {
      const oldestKey = this._map.keys().next().value;
      const evicted = this._map.get(oldestKey);
      this._map.delete(oldestKey);
      if (this._onEvict) this._onEvict(oldestKey, evicted.value);
    }
    this.size = this._map.size;
  }
  delete(k) { const ok = this._map.delete(k); this.size = this._map.size; return ok; }
  clear() { this._map.clear(); this.size = 0; }
}
export default LRU;

