'use strict';

// src/session/store.js
// Bounded in-memory store with atomic CAS, safe rotation, LRU admission, and budgeted pruning.

import { Buffer } from 'node:buffer';
import { safeClone } from './serializer.js';
import { makeSessionRecord, normalizeRecord, conflictResult, throwConflict } from './store-contract.js';
import { defineStoreCapabilities } from './store-capabilities.js';
import { KeyedMutex } from './keyed-mutex.js';
import { SessionBackpressureError } from './errors.js';

function monotonicNow() {
  return globalThis.performance && typeof globalThis.performance.now === 'function' ? performance.now() : Date.now();
}

export class MemoryStore {
  constructor(options = {}) {
    this.sessions = new Map();
    this.name = options.name || 'memory';
    this.clone = options.clone !== false;
    this.maxItems = positive(options.maxItems, 100_000);
    this.maxBytes = positive(options.maxBytes ?? options.maxSize, 128 * 1024 * 1024);
    this.maxRecordBytes = positive(options.maxRecordBytes, 2 * 1024 * 1024);
    this.totalBytes = 0;
    this.checkInterval = nonNegative(options.checkPeriod ?? options.checkInterval, 60_000);
    this.pruneBudgetMs = positive(options.pruneBudgetMs, 4);
    this.pruneMaxPerTick = positive(options.pruneMaxPerTick, 2000);
    this._iterator = null;
    this._timer = null;
    this._mutex = new KeyedMutex({ name: `${this.name}:lock`, maxKeys: options.maxLockKeys || this.maxItems });
    this._stats = {
      gets: 0, hits: 0, misses: 0, sets: 0, touches: 0, destroys: 0, conflicts: 0,
      expired: 0, pruned: 0, evicted: 0, rejected: 0, rotations: 0, bytesWritten: 0,
      createdAt: Date.now(),
    };

    defineStoreCapabilities(this, {
      ttl: true,
      touch: true,
      atomicCompareAndSwap: true,
      atomicRotate: true,
      distributedLock: false,
      durable: false,
      shared: false,
      consistencyScope: 'process',
      maxRecordBytes: this.maxRecordBytes,
    });
    if (this.checkInterval > 0) this.startPruning();
  }

  _copy(value) { return this.clone ? safeClone(value) : value; }
  _expired(entry, now = Date.now()) { return !!(entry?.expiresAt && entry.expiresAt <= now); }

  _recordBytes(record) {
    let bytes;
    try { bytes = Buffer.byteLength(JSON.stringify(record)); }
    catch { bytes = this.maxRecordBytes + 1; }
    if (bytes > this.maxRecordBytes) {
      this._stats.rejected++;
      throw new SessionBackpressureError(`Session record exceeds MemoryStore maxRecordBytes (${bytes} > ${this.maxRecordBytes}).`, {
        code: 'SESSION_STORE_RECORD_TOO_LARGE', details: { bytes, maxRecordBytes: this.maxRecordBytes },
      });
    }
    return bytes;
  }

  _delete(id, reason = 'destroy') {
    const entry = this.sessions.get(id);
    if (!entry) return false;
    this.sessions.delete(id);
    this.totalBytes = Math.max(0, this.totalBytes - entry.bytes);
    if (reason === 'expired') this._stats.expired++;
    else if (reason === 'pruned') this._stats.pruned++;
    else if (reason === 'evicted') this._stats.evicted++;
    else this._stats.destroys++;
    return true;
  }

  _entry(id, { touchLru = true } = {}) {
    const entry = this.sessions.get(id);
    if (!entry) return null;
    if (this._expired(entry)) { this._delete(id, 'expired'); return null; }
    if (touchLru) {
      this.sessions.delete(id);
      entry.lastAccessAt = Date.now();
      this.sessions.set(id, entry);
    }
    return entry;
  }

  _admit(id, bytes) {
    const previous = this.sessions.get(id);
    const previousBytes = previous?.bytes || 0;
    while ((this.sessions.size - (previous ? 1 : 0)) >= this.maxItems || (this.totalBytes - previousBytes + bytes) > this.maxBytes) {
      const first = this.sessions.keys().next();
      if (first.done) break;
      if (first.value === id && this.sessions.size === 1) break;
      this._delete(first.value, 'evicted');
    }
    if ((this.sessions.size - (previous ? 1 : 0)) >= this.maxItems || (this.totalBytes - previousBytes + bytes) > this.maxBytes) {
      this._stats.rejected++;
      throw new SessionBackpressureError('MemoryStore capacity is exhausted.', {
        code: 'SESSION_STORE_CAPACITY', details: { maxItems: this.maxItems, maxBytes: this.maxBytes, bytes },
      });
    }
  }

  async get(id) {
    const record = await this.getWithMeta(id);
    return record ? this._copy(record.data) : null;
  }

  async getWithMeta(id) {
    this._stats.gets++;
    const entry = this._entry(id);
    if (!entry) { this._stats.misses++; return null; }
    this._stats.hits++;
    const record = normalizeRecord(entry.record);
    record.data = this._copy(record.data);
    record.internal = this._copy(record.internal);
    return record;
  }

  async set(id, data, ttlMs, options = {}) {
    return this._mutex.run(id, () => this._setUnlocked(id, data, ttlMs, options), options);
  }

  _setUnlocked(id, data, ttlMs, options = {}) {
    const previous = this._entry(id, { touchLru: false });
    const actual = previous?.record?.version || 0;
    const version = Number.isFinite(Number(options.version)) ? Number(options.version) : actual + 1;
    const now = Date.now();
    const expiresAt = ttlMs ? now + Number(ttlMs) : null;
    const record = makeSessionRecord(this._copy(data), {
      version,
      createdAt: previous?.record?.createdAt || now,
      updatedAt: now,
      expiresAt,
      absoluteExpiresAt: options.absoluteExpiresAt,
      internal: this._copy(options.internal || previous?.record?.internal || Object.create(null)),
      meta: options.meta || previous?.record?.meta,
      formatVersion: options.formatVersion,
    });
    const bytes = this._recordBytes(record);
    this._admit(id, bytes);
    if (previous) this.totalBytes -= previous.bytes;
    this.sessions.delete(id);
    this.sessions.set(id, { record, expiresAt, bytes, lastAccessAt: now });
    this.totalBytes += bytes;
    this._stats.sets++;
    this._stats.bytesWritten += bytes;
    return { ok: true, version, record: normalizeRecord(record) };
  }

  async compareAndSwap(id, data, ttlMs, expectedVersion, options = {}) {
    return this._mutex.run(id, () => {
      const current = this._entry(id, { touchLru: false });
      const actual = current?.record?.version || 0;
      const expected = Number(expectedVersion || 0);
      if (actual !== expected) {
        this._stats.conflicts++;
        if (options.throwOnConflict === true) throwConflict(id, expected, actual, { store: this.name });
        return conflictResult(expected, actual);
      }
      return this._setUnlocked(id, data, ttlMs, { ...options, version: actual + 1 });
    }, options);
  }

  async rotate(oldId, newId, data, ttlMs, options = {}) {
    const key = [String(oldId || ''), String(newId || '')].sort().join('|');
    return this._mutex.run(`rotate:${key}`, () => {
      const current = oldId ? this._entry(oldId, { touchLru: false }) : null;
      const actual = current?.record?.version || 0;
      if (options.expectedVersion != null && actual !== Number(options.expectedVersion || 0)) {
        this._stats.conflicts++;
        return conflictResult(options.expectedVersion, actual);
      }
      const result = this._setUnlocked(newId, data, ttlMs, { ...options, version: 1 });
      if (oldId && oldId !== newId) this._delete(oldId, 'destroy');
      this._stats.rotations++;
      return { ...result, oldId, id: newId, rotated: true };
    }, options);
  }

  async destroy(id) { return this._mutex.run(id, () => this._delete(id, 'destroy')); }

  async touch(id, ttlMs) {
    return this._mutex.run(id, () => {
      const entry = this._entry(id, { touchLru: false });
      if (!entry) return false;
      const now = Date.now();
      entry.expiresAt = ttlMs ? now + Number(ttlMs) : null;
      entry.record.expiresAt = entry.expiresAt;
      entry.record.updatedAt = now;
      this._stats.touches++;
      return true;
    });
  }

  async has(id) { return !!this._entry(id); }
  async ttl(id) { const entry = this._entry(id, { touchLru: false }); return !entry?.expiresAt ? null : Math.max(0, entry.expiresAt - Date.now()); }
  withLock(id, callback, options = {}) { return this._mutex.run(id, callback, options); }

  async pruneExpired(options = {}) {
    const now = Number(options.now) || Date.now();
    const start = monotonicNow();
    const budgetMs = Number(options.budgetMs) || this.pruneBudgetMs;
    const max = Number(options.max) || this.pruneMaxPerTick;
    let count = 0;
    if (!this._iterator) this._iterator = this.sessions.entries();
    while (count < max && monotonicNow() - start < budgetMs) {
      const next = this._iterator.next();
      if (next.done) { this._iterator = this.sessions.entries(); break; }
      const [id, entry] = next.value;
      if (this._expired(entry, now)) { this._delete(id, 'pruned'); count++; }
    }
    return count;
  }

  startPruning() {
    this.stopPruning();
    this._timer = setInterval(() => { void this.pruneExpired(); }, this.checkInterval);
    this._timer.unref?.();
  }
  stopPruning() { if (this._timer) clearInterval(this._timer); this._timer = null; this._iterator = null; }
  async close() { this.stopPruning(); }

  stats() {
    return {
      ...this._stats,
      size: this.sessions.size,
      bytes: this.totalBytes,
      maxItems: this.maxItems,
      maxBytes: this.maxBytes,
      locks: this._mutex.stats(),
      uptimeMs: Date.now() - this._stats.createdAt,
    };
  }
  health() { return { ok: true, driver: this.name, stats: this.stats() }; }
}

function positive(value, fallback) { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : fallback; }
function nonNegative(value, fallback) { const n = Number(value); return Number.isSafeInteger(n) && n >= 0 ? n : fallback; }
export default MemoryStore;
