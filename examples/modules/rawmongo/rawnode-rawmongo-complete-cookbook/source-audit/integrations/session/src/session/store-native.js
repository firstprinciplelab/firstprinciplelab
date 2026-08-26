'use strict';

// src/session/store-native.js
// RawNode Cache adapter with process-atomic CAS and explicit resource ownership.

import { safeClone } from './serializer.js';
import { makeSessionRecord, normalizeRecord, conflictResult, throwConflict } from './store-contract.js';
import { defineStoreCapabilities } from './store-capabilities.js';
import { KeyedMutex } from './keyed-mutex.js';

export class NativeStore {
  constructor(options = {}) {
    const ttlMs = Number.isFinite(Number(options.ttlMs)) ? Number(options.ttlMs) : 86_400_000;
    this.name = options.name || 'native';
    this.clone = options.clone !== false;
    this._defaultTtlMs = ttlMs;
    this._versions = new Map();
    this._mutex = new KeyedMutex({ name: `${this.name}:lock`, maxKeys: options.maxLockKeys || 100_000 });
    this.ownsCache = options.owned ?? options.ownsCache ?? !options.cache;
    // RawNode Cache is injected by SessionServiceProvider in the framework.
    // The bounded local adapter keeps the standalone module dependency-free.
    this.cache = options.cache || new LocalNativeCache({
      stdTTL: Math.max(0, Math.floor(ttlMs / 1000)),
      maxItems: options.maxItems || 50_000,
    });
    const nativeCas = typeof this.cache.compareAndSwap === 'function' || typeof this.cache.cas === 'function';
    defineStoreCapabilities(this, {
      ttl: true,
      touch: true,
      atomicCompareAndSwap: true,
      atomicRotate: nativeCas && typeof this.cache.rotate === 'function',
      distributedLock: false,
      durable: false,
      shared: this.cache.useRedis === true || !!this.cache.redis,
      ownsClient: this.ownsCache,
      consistencyScope: nativeCas ? 'store' : 'process',
    });
  }

  _copy(value) { return this.clone ? safeClone(value) : value; }
  _ttlSeconds(ttlMs = this._defaultTtlMs) { return ttlMs ? Math.max(0, Math.ceil(Number(ttlMs) / 1000)) : 0; }

  async _read(id) {
    if (!this.cache || !id) return null;
    if (typeof this.cache.get === 'function') {
      const value = await this.cache.get(id);
      if (value !== undefined && value !== null) return value;
    }
    const hasSecondTier = this.cache.useRedis === true || !!this.cache.redis || !!this.cache.options?.redis;
    if (hasSecondTier && typeof this.cache.getOrFetch === 'function') {
      const value = await this.cache.getOrFetch(id, async () => undefined, this._ttlSeconds(), { staleWhileRevalidate: false });
      if (value !== undefined && value !== null) return value;
    }
    if (typeof this.cache.getL2 === 'function') return await this.cache.getL2(id);
    return null;
  }

  async _write(id, record, ttlMs) {
    const ttl = this._ttlSeconds(ttlMs);
    if (typeof this.cache.set === 'function') return await this.cache.set(id, record, ttl);
    if (typeof this.cache.put === 'function') return await this.cache.put(id, record, ttl);
    throw new TypeError('[session:native] cache adapter must implement set() or put().');
  }

  async _delete(id) {
    if (typeof this.cache.del === 'function') return await this.cache.del(id);
    if (typeof this.cache.delete === 'function') return await this.cache.delete(id);
    if (typeof this.cache.destroy === 'function') return await this.cache.destroy(id);
    return false;
  }

  async get(id) { const record = await this.getWithMeta(id); return record ? this._copy(record.data) : null; }

  async getWithMeta(id) {
    const raw = await this._read(id);
    if (raw == null) { this._versions.delete(id); return null; }
    const record = normalizeRecord(raw, { version: this._versions.get(id) || 0 });
    record.data = this._copy(record.data);
    record.internal = this._copy(record.internal);
    this._versions.set(id, record.version || 0);
    return record;
  }

  async set(id, data, ttlMs = this._defaultTtlMs, options = {}) {
    return this._mutex.run(id, async () => {
      const current = await this.getWithMeta(id);
      const version = Number.isFinite(Number(options.version)) ? Number(options.version) : (current?.version || 0) + 1;
      const record = makeSessionRecord(this._copy(data), {
        version,
        createdAt: current?.createdAt,
        expiresAt: ttlMs ? Date.now() + Number(ttlMs) : null,
        absoluteExpiresAt: options.absoluteExpiresAt,
        internal: this._copy(options.internal || current?.internal || Object.create(null)),
        meta: options.meta || current?.meta,
      });
      await this._write(id, record, ttlMs);
      this._versions.set(id, version);
      return { ok: true, version };
    }, options);
  }

  async compareAndSwap(id, data, ttlMs, expectedVersion, options = {}) {
    const native = this.cache.compareAndSwap || this.cache.cas;
    if (typeof native === 'function') {
      const record = makeSessionRecord(this._copy(data), {
        version: Number(expectedVersion || 0) + 1,
        expiresAt: ttlMs ? Date.now() + Number(ttlMs) : null,
        internal: this._copy(options.internal || Object.create(null)),
        meta: options.meta,
      });
      const result = await native.call(this.cache, id, record, expectedVersion, this._ttlSeconds(ttlMs));
      if (result === false || result?.conflict) return conflictResult(expectedVersion, result?.actualVersion ?? null);
      this._versions.set(id, record.version);
      return { ok: true, version: record.version };
    }

    return this._mutex.run(id, async () => {
      const current = await this.getWithMeta(id);
      const actual = current?.version || 0;
      const expected = Number(expectedVersion || 0);
      if (actual !== expected) {
        if (options.throwOnConflict) throwConflict(id, expected, actual, { store: this.name });
        return conflictResult(expected, actual);
      }
      const record = makeSessionRecord(this._copy(data), {
        version: actual + 1,
        createdAt: current?.createdAt,
        expiresAt: ttlMs ? Date.now() + Number(ttlMs) : null,
        absoluteExpiresAt: options.absoluteExpiresAt,
        internal: this._copy(options.internal || current?.internal || Object.create(null)),
        meta: options.meta || current?.meta,
      });
      await this._write(id, record, ttlMs);
      this._versions.set(id, actual + 1);
      return { ok: true, version: actual + 1 };
    }, options);
  }

  async rotate(oldId, newId, data, ttlMs, options = {}) {
    if (typeof this.cache.rotate === 'function') return this.cache.rotate(oldId, newId, data, ttlMs, options);
    const key = [String(oldId || ''), String(newId || '')].sort().join('|');
    return this._mutex.run(`rotate:${key}`, async () => {
      const current = oldId ? await this.getWithMeta(oldId) : null;
      if (options.expectedVersion != null && (current?.version || 0) !== Number(options.expectedVersion || 0)) {
        return conflictResult(options.expectedVersion, current?.version || 0);
      }
      // Availability-safe order: persist the new identity before removing the old one.
      const result = await this.set(newId, data, ttlMs, { ...options, version: 1 });
      if (oldId && oldId !== newId) await this.destroy(oldId);
      return { ...result, id: newId, oldId, rotated: true };
    }, options);
  }

  async destroy(id) { this._versions.delete(id); return this._delete(id); }

  async touch(id, ttlMs = this._defaultTtlMs) {
    if (typeof this.cache.touch === 'function') return !!(await this.cache.touch(id, this._ttlSeconds(ttlMs)));
    const record = await this.getWithMeta(id);
    if (!record) return false;
    await this._write(id, makeSessionRecord(record.data, {
      ...record,
      version: record.version,
      updatedAt: Date.now(),
      expiresAt: ttlMs ? Date.now() + Number(ttlMs) : null,
      internal: record.internal,
      meta: record.meta,
    }), ttlMs);
    return true;
  }

  async has(id) { return !!(await this.getWithMeta(id)); }
  async ttl(id) { const record = await this.getWithMeta(id); return !record?.expiresAt ? null : Math.max(0, Number(record.expiresAt) - Date.now()); }
  withLock(id, callback, options = {}) { return this._mutex.run(id, callback, options); }

  stats() {
    const cache = typeof this.cache?.getStats === 'function' ? this.cache.getStats()
      : typeof this.cache?.stats === 'function' ? this.cache.stats()
        : typeof this.cache?.info === 'function' ? this.cache.info({ keys: false }) : {};
    return { ...cache, versions: this._versions.size, locks: this._mutex.stats(), ownsCache: this.ownsCache };
  }
  health() { return { ok: true, driver: this.name, stats: this.stats() }; }
  async close() { if (this.ownsCache && typeof this.cache?.close === 'function') await this.cache.close(); }
}

class LocalNativeCache {
  constructor(options = {}) {
    this.stdTTL = Math.max(0, Number(options.stdTTL) || 0);
    this.maxItems = Math.max(1, Number(options.maxItems) || 50_000);
    this.map = new Map();
    this._stats = { hits: 0, misses: 0, sets: 0, deletes: 0, evictions: 0 };
  }
  _entry(key) {
    const entry = this.map.get(String(key));
    if (!entry) { this._stats.misses++; return null; }
    if (entry.expiresAt && entry.expiresAt <= Date.now()) { this.map.delete(String(key)); this._stats.misses++; return null; }
    this.map.delete(String(key)); this.map.set(String(key), entry);
    this._stats.hits++;
    return entry;
  }
  get(key) { const entry = this._entry(key); return entry ? entry.value : undefined; }
  set(key, value, ttlSeconds = this.stdTTL) {
    const normalized = String(key);
    if (!this.map.has(normalized) && this.map.size >= this.maxItems) { this.map.delete(this.map.keys().next().value); this._stats.evictions++; }
    this.map.delete(normalized);
    this.map.set(normalized, { value, expiresAt: ttlSeconds ? Date.now() + Number(ttlSeconds) * 1000 : null });
    this._stats.sets++;
    return true;
  }
  del(key) { const deleted = this.map.delete(String(key)); if (deleted) this._stats.deletes++; return deleted ? 1 : 0; }
  touch(key, ttlSeconds = this.stdTTL) { const entry = this._entry(key); if (!entry) return false; entry.expiresAt = ttlSeconds ? Date.now() + Number(ttlSeconds) * 1000 : null; return true; }
  stats() { return { ...this._stats, items: this.map.size, maxItems: this.maxItems }; }
  close() { this.map.clear(); }
}

export default NativeStore;
