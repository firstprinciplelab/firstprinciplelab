'use strict';

const { ByteUtils } = require('../internal/core-api.cjs');

class ShapePlanCache {
  constructor(options = {}) {
    this.maxEntries = Math.max(0, Number(options.maxEntries ?? options.shapeEntries) || 512);
    this.maxBytes = Math.max(0, Number(options.maxBytes ?? options.shapeBytes) || 2 * 1024 * 1024);
    this.metrics = options.metrics || null;
    this.keyEntries = new Map();
    this.shapeEntries = new Map();
    this.bytes = 0;
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
  }

  encodedKey(key) {
    const name = String(key);
    let bytes = this.keyEntries.get(name);
    if (bytes) {
      this.keyEntries.delete(name);
      this.keyEntries.set(name, bytes);
      this.hits++;
      this.metrics?.increment?.('shapeCacheHits');
      return bytes;
    }

    this.misses++;
    this.metrics?.increment?.('shapeCacheMisses');
    const length = ByteUtils.utf8ByteLength(name);
    bytes = ByteUtils.allocateUnsafe(length);
    ByteUtils.encodeUTF8Into(bytes, name, 0);
    this._set(this.keyEntries, name, bytes, length + name.length * 2);
    return bytes;
  }

  keysFor(object) {
    const keys = Object.keys(object);
    if (this.maxEntries === 0) return keys;
    const signature = keys.join('\u001f');
    const plan = this.shapeEntries.get(signature);
    if (plan && plan.keys.length === keys.length) {
      this.shapeEntries.delete(signature);
      this.shapeEntries.set(signature, plan);
      this.hits++;
      this.metrics?.increment?.('shapeCacheHits');
      return plan.keys;
    }
    this.misses++;
    this.metrics?.increment?.('shapeCacheMisses');
    const frozen = Object.freeze(keys.slice());
    const size = signature.length * 2 + frozen.reduce((total, key) => total + key.length * 2, 0);
    this._set(this.shapeEntries, signature, { keys: frozen, size }, size);
    return frozen;
  }

  _set(map, key, value, size) {
    if (this.maxEntries === 0 || size > this.maxBytes) return;
    while ((this.keyEntries.size + this.shapeEntries.size) >= this.maxEntries || this.bytes + size > this.maxBytes) {
      const target = this.keyEntries.size ? this.keyEntries : this.shapeEntries;
      const oldest = target.keys().next();
      if (oldest.done) break;
      const previous = target.get(oldest.value);
      target.delete(oldest.value);
      this.bytes = Math.max(0, this.bytes - (previous?.size || previous?.byteLength || oldest.value.length * 2));
      this.evictions++;
    }
    map.set(key, value);
    this.bytes += size;
  }

  clear() {
    this.keyEntries.clear();
    this.shapeEntries.clear();
    this.bytes = 0;
  }

  snapshot() {
    return Object.freeze({
      entries: this.keyEntries.size + this.shapeEntries.size,
      keyEntries: this.keyEntries.size,
      shapeEntries: this.shapeEntries.size,
      bytes: this.bytes,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      hitRate: this.hits + this.misses === 0 ? 0 : this.hits / (this.hits + this.misses),
    });
  }
}

module.exports = { ShapePlanCache };
