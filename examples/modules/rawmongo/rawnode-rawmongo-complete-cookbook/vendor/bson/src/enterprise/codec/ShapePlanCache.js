'use strict';

const { ByteUtils } = require('../../utils/byte-utils');

function category(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (value instanceof Uint8Array) return 'bytes';
  if (value instanceof Date) return 'date';
  if (value instanceof RegExp) return 'regexp';
  if (value && typeof value === 'object' && typeof value._bsontype === 'string') {
    return `bson:${value._bsontype}`;
  }
  return typeof value;
}

/**
 * Produce a side-effect-free shape key.
 *
 * Shape discovery must never invoke user getters. Besides being surprising, a
 * preliminary getter read can change the document before the real serializer
 * sees it. Accessor-bearing objects therefore deoptimize to the generic path.
 */
function shapeKey(document) {
  if (!document || typeof document !== 'object') return null;
  if (Array.isArray(document) || document instanceof Map || document._bsontype) return null;

  let keys;
  try {
    keys = Object.keys(document);
  } catch {
    return null;
  }
  if (keys.length > 64) return null;

  const parts = new Array(keys.length);
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index];
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(document, key);
    } catch {
      return null;
    }
    if (!descriptor || descriptor.get || descriptor.set) return null;
    parts[index] = `${key}:${category(descriptor.value)}`;
  }
  return `object|${parts.join('|')}`;
}

class ShapePlanCache {
  constructor(options = {}) {
    this.maxEntries = Math.max(0, Number(options.maxEntries ?? options.shapeEntries ?? 512) || 0);
    this.maxBytes = Math.max(0, Number(options.maxBytes ?? options.shapeBytes ?? 2 * 1024 * 1024) || 0);
    this.maxKeyEntries = Math.max(0, Number(options.maxKeyEntries ?? this.maxEntries * 8) || 0);
    this.maxShapeKeyEntries = Math.max(0, Number(options.maxShapeKeyEntries ?? this.maxEntries) || 0);

    this.map = new Map();
    this.keyBytes = new Map();
    this.shapeKeys = new Map();
    this.bytes = 0;
    this.stats = {
      hits: 0,
      misses: 0,
      sets: 0,
      evictions: 0,
      deoptimizations: 0,
      encodedKeyHits: 0,
      encodedKeyMisses: 0,
      keyListHits: 0,
      keyListMisses: 0,
    };
  }

  lookup(document) {
    const key = shapeKey(document);
    if (!key || this.maxEntries === 0) {
      this.stats.deoptimizations++;
      return { key: null, plan: null };
    }
    const plan = this.map.get(key);
    if (!plan) {
      this.stats.misses++;
      return { key, plan: null };
    }
    this.map.delete(key);
    this.map.set(key, plan);
    plan.hits++;
    this.stats.hits++;
    return { key, plan };
  }

  record(key, byteLength) {
    if (!key || !Number.isSafeInteger(byteLength) || byteLength < 5 || this.maxEntries === 0) return;
    const previous = this.map.get(key);
    if (previous) {
      previous.samples++;
      previous.estimatedBytes = Math.ceil((previous.estimatedBytes * 3 + byteLength) / 4);
      previous.maxBytes = Math.max(previous.maxBytes, byteLength);
      this.map.delete(key);
      this.map.set(key, previous);
      return;
    }
    const cost = Buffer.byteLength(key, 'utf8') + 64;
    const plan = { key, estimatedBytes: byteLength, maxBytes: byteLength, samples: 1, hits: 0, cost };
    this.map.set(key, plan);
    this.bytes += cost;
    this.stats.sets++;
    this.#evictPlans();
  }

  /** Return pre-encoded UTF-8 field-name bytes without the trailing NUL. */
  encodedKey(key) {
    if (this.maxKeyEntries === 0 || typeof key !== 'string' || key.length > 1024) return null;
    const existing = this.keyBytes.get(key);
    if (existing) {
      this.keyBytes.delete(key);
      this.keyBytes.set(key, existing);
      this.stats.encodedKeyHits++;
      return existing;
    }
    this.stats.encodedKeyMisses++;
    const size = ByteUtils.utf8ByteLength(key);
    const encoded = ByteUtils.allocateUnsafe(size);
    ByteUtils.encodeUTF8Into(encoded, key, 0);
    this.keyBytes.set(key, encoded);
    while (this.keyBytes.size > this.maxKeyEntries) this.keyBytes.delete(this.keyBytes.keys().next().value);
    return encoded;
  }

  /**
   * Return a stable key list for ordinary objects. The key signature, not the
   * constructor name, is the cache identity so unrelated classes cannot poison
   * one another's plans.
   */
  keysFor(object) {
    let keys;
    try {
      keys = Object.keys(object);
    } catch {
      return null;
    }
    if (this.maxShapeKeyEntries === 0 || keys.length > 128) return keys;
    const signature = keys.join('\u0000');
    const cached = this.shapeKeys.get(signature);
    if (cached) {
      this.shapeKeys.delete(signature);
      this.shapeKeys.set(signature, cached);
      this.stats.keyListHits++;
      return cached;
    }
    this.stats.keyListMisses++;
    const frozen = Object.freeze(keys.slice());
    this.shapeKeys.set(signature, frozen);
    while (this.shapeKeys.size > this.maxShapeKeyEntries) this.shapeKeys.delete(this.shapeKeys.keys().next().value);
    return frozen;
  }

  #evictPlans() {
    while (this.map.size > this.maxEntries || this.bytes > this.maxBytes) {
      const first = this.map.keys().next();
      if (first.done) break;
      const plan = this.map.get(first.value);
      this.map.delete(first.value);
      this.bytes -= plan?.cost || 0;
      this.stats.evictions++;
    }
  }

  clear() {
    this.map.clear();
    this.keyBytes.clear();
    this.shapeKeys.clear();
    this.bytes = 0;
  }

  snapshot() {
    return Object.freeze({
      entries: this.map.size,
      bytes: this.bytes,
      encodedKeys: this.keyBytes.size,
      keyLists: this.shapeKeys.size,
      maxEntries: this.maxEntries,
      maxBytes: this.maxBytes,
      stats: Object.freeze({ ...this.stats }),
    });
  }
}

module.exports = { ShapePlanCache, shapeKey, category };
