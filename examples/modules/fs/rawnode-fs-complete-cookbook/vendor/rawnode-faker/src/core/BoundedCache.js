'use strict';

import { byteSizeOf, clampInt, structuredCloneSafe } from './utils.js';

function expiryFrom(ttlMs) {
  const ttl = Number(ttlMs);
  return Number.isFinite(ttl) && ttl > 0 ? Date.now() + ttl : 0;
}

/** A compact insertion-ordered LRU + TTL cache with byte and item caps. */
export class BoundedCache {
  constructor(options = {}) {
    this.maxItems = clampInt(options.maxItems, 1_000, 0, 10_000_000);
    this.maxBytes = clampInt(options.maxBytes, 16 * 1024 * 1024, 0, Number.MAX_SAFE_INTEGER);
    this.defaultTtlMs = clampInt(options.ttlMs, 0, 0, Number.MAX_SAFE_INTEGER);
    this.cloneValues = options.cloneValues === true;
    this._map = new Map();
    this._bytes = 0;
    this._inflight = new Map();
    this._stats = {
      hits: 0,
      misses: 0,
      sets: 0,
      deletes: 0,
      evictions: 0,
      expirations: 0,
      deduped: 0,
    };
  }

  get size() { return this._map.size; }
  get bytes() { return this._bytes; }

  has(key) {
    const miss = Symbol('rawnode.faker.cache.miss');
    return this.get(key, miss) !== miss;
  }

  get(key, fallback = undefined) {
    const cacheKey = String(key);
    const entry = this._map.get(cacheKey);
    if (!entry) {
      this._stats.misses++;
      return fallback;
    }
    if (entry.expiresAt && entry.expiresAt <= Date.now()) {
      this._remove(cacheKey, entry, 'expiration');
      this._stats.misses++;
      return fallback;
    }

    this._map.delete(cacheKey);
    this._map.set(cacheKey, entry);
    this._stats.hits++;
    return this.cloneValues ? structuredCloneSafe(entry.value) : entry.value;
  }

  set(key, value, options = {}) {
    const cacheKey = String(key);
    const previous = this._map.get(cacheKey);
    if (previous) this._remove(cacheKey, previous, 'replace');

    const stored = this.cloneValues ? structuredCloneSafe(value) : value;
    const bytes = byteSizeOf(cacheKey) + byteSizeOf(stored);
    const entry = {
      value: stored,
      bytes,
      createdAt: Date.now(),
      expiresAt: expiryFrom(options.ttlMs ?? this.defaultTtlMs),
      namespace: options.namespace || null,
    };

    // Oversized values are intentionally not cached.
    if ((this.maxItems === 0) || (this.maxBytes > 0 && bytes > this.maxBytes)) return value;

    this._map.set(cacheKey, entry);
    this._bytes += bytes;
    this._stats.sets++;
    this._trim();
    return value;
  }

  delete(key) {
    const cacheKey = String(key);
    const entry = this._map.get(cacheKey);
    if (!entry) return false;
    this._remove(cacheKey, entry, 'delete');
    return true;
  }

  clear(namespace = undefined) {
    if (namespace === undefined) {
      this._map.clear();
      this._bytes = 0;
      this._inflight.clear();
      return;
    }
    for (const [key, entry] of this._map) {
      if (entry.namespace === namespace) this._remove(key, entry, 'delete');
    }
  }

  async getOrSet(key, producer, options = {}) {
    const cacheKey = String(key);
    const miss = Symbol('miss');
    const existing = this.get(cacheKey, miss);
    if (existing !== miss) return existing;
    if (this._inflight.has(cacheKey)) {
      this._stats.deduped++;
      return this._inflight.get(cacheKey);
    }

    const promise = Promise.resolve().then(producer).then((value) => {
      this.set(cacheKey, value, options);
      return value;
    }).finally(() => {
      this._inflight.delete(cacheKey);
    });

    this._inflight.set(cacheKey, promise);
    return promise;
  }

  prune(now = Date.now(), max = 10_000) {
    let removed = 0;
    for (const [key, entry] of this._map) {
      if (removed >= max) break;
      if (entry.expiresAt && entry.expiresAt <= now) {
        this._remove(key, entry, 'expiration');
        removed++;
      }
    }
    return removed;
  }

  keys() { return Array.from(this._map.keys()); }

  snapshot(options = {}) {
    const includeValues = options.includeValues === true;
    return {
      version: 1,
      maxItems: this.maxItems,
      maxBytes: this.maxBytes,
      defaultTtlMs: this.defaultTtlMs,
      bytes: this._bytes,
      entries: Array.from(this._map, ([key, entry]) => ({
        key,
        expiresAt: entry.expiresAt,
        namespace: entry.namespace,
        ...(includeValues ? { value: structuredCloneSafe(entry.value) } : {}),
      })),
      stats: { ...this._stats },
    };
  }

  restore(snapshot) {
    if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.entries)) return this;
    this.clear();
    for (const entry of snapshot.entries) {
      if (!Object.prototype.hasOwnProperty.call(entry, 'value')) continue;
      const ttlMs = entry.expiresAt ? Math.max(0, entry.expiresAt - Date.now()) : 0;
      if (entry.expiresAt && ttlMs === 0) continue;
      this.set(entry.key, entry.value, { ttlMs, namespace: entry.namespace });
    }
    return this;
  }

  metrics() {
    return { ...this._stats, size: this.size, bytes: this.bytes, inflight: this._inflight.size };
  }

  _trim() {
    while (
      (this.maxItems > 0 && this._map.size > this.maxItems) ||
      (this.maxBytes > 0 && this._bytes > this.maxBytes)
    ) {
      const first = this._map.entries().next().value;
      if (!first) break;
      this._remove(first[0], first[1], 'eviction');
    }
  }

  _remove(key, entry, reason) {
    if (!this._map.delete(key)) return;
    this._bytes = Math.max(0, this._bytes - (entry.bytes || 0));
    if (reason === 'delete') this._stats.deletes++;
    if (reason === 'eviction') this._stats.evictions++;
    if (reason === 'expiration') this._stats.expirations++;
  }
}

export default BoundedCache;
