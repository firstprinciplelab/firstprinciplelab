'use strict';

import { boundedInteger, cloneSafe, deepFreeze } from '../support.js';

/**
 * Process-local linearizable key/value store.
 *
 * Every mutating operation is serialized per key. The contract mirrors the
 * atomic operations used by the Redis adapter so race tests behave identically
 * in development, test, and single-process production deployments.
 */
export class MemoryAtomicStore {
  constructor(options = {}) {
    this.name = options.name || 'auth-memory-atomic';
    this.maxEntries = boundedInteger(options.maxEntries ?? options.maxKeys, 250_000, 1);
    this.maxValueBytes = boundedInteger(options.maxValueBytes, 1024 * 1024, 64);
    this.entries = new Map();
    this.fences = new Map();
    this.locks = new Map();
    this.closed = false;
    this.stats = {
      gets: 0,
      puts: 0,
      increments: 0,
      consumes: 0,
      compares: 0,
      conflicts: 0,
      evicted: 0,
      expired: 0,
      createdAt: Date.now(),
    };
  }

  async get(key) {
    this._assertOpen();
    this.stats.gets++;
    return clone(this._active(String(key))?.value ?? null);
  }

  async put(key, value, options = {}) {
    this._assertOpen();
    const id = String(key);
    this._assertValue(value);
    return await this._withLock(id, async () => {
      const current = this._active(id);
      if (options.ifAbsent === true && current) {
        this.stats.conflicts++;
        return { ok: false, conflict: true, value: clone(current.value), version: current.version, expiresAt: current.expiresAt };
      }
      if (options.expectedVersion != null && Number(options.expectedVersion) !== Number(current?.version || 0)) {
        this.stats.conflicts++;
        return { ok: false, conflict: true, value: clone(current?.value ?? null), version: current?.version || 0, expiresAt: current?.expiresAt || null };
      }
      this._ensureCapacity(id);
      const version = Number(current?.version || 0) + 1;
      const expiresAt = expiryFrom(options, current?.expiresAt);
      this.entries.delete(id);
      this.entries.set(id, { value: clone(value), version, expiresAt, updatedAt: Date.now() });
      this.stats.puts++;
      return { ok: true, value: clone(value), version, expiresAt };
    });
  }

  async delete(key, options = {}) {
    this._assertOpen();
    const id = String(key);
    return await this._withLock(id, async () => {
      const current = this._active(id);
      if (!current) return false;
      if (options.expectedVersion != null && Number(options.expectedVersion) !== Number(current.version || 0)) {
        this.stats.conflicts++;
        return false;
      }
      return this.entries.delete(id);
    });
  }

  async increment(key, amount = 1, options = {}) {
    this._assertOpen();
    const id = String(key);
    const delta = Number(amount || 0);
    if (!Number.isFinite(delta)) throw new TypeError('Atomic increment must be finite.');
    return await this._withLock(id, async () => {
      const current = this._active(id);
      const value = Number(current?.value || 0) + delta;
      if (!Number.isFinite(value)) throw Object.assign(new RangeError('Atomic increment overflow.'), { code: 'AUTH_ATOMIC_INCREMENT_OVERFLOW' });
      this._ensureCapacity(id);
      const version = Number(current?.version || 0) + 1;
      const expiresAt = current?.expiresAt || expiryFrom(options, null);
      this.entries.delete(id);
      this.entries.set(id, { value, version, expiresAt, updatedAt: Date.now() });
      this.stats.increments++;
      return { value, version, expiresAt, ttlMs: expiresAt ? Math.max(0, expiresAt - Date.now()) : 0 };
    });
  }

  async compareExchange(key, expected, replacement, options = {}) {
    this._assertOpen();
    const id = String(key);
    this._assertValue(replacement);
    return await this._withLock(id, async () => {
      const current = this._active(id);
      const value = clone(current?.value ?? null);
      const matches = typeof options.compare === 'function'
        ? await options.compare(value, expected)
        : same(value, expected);
      this.stats.compares++;
      if (!matches) {
        this.stats.conflicts++;
        return { ok: false, conflict: true, value, version: current?.version || 0 };
      }
      this._ensureCapacity(id);
      const version = Number(current?.version || 0) + 1;
      const expiresAt = expiryFrom(options, current?.expiresAt);
      this.entries.delete(id);
      this.entries.set(id, { value: clone(replacement), version, expiresAt, updatedAt: Date.now() });
      return { ok: true, value: clone(replacement), previous: value, version, expiresAt };
    });
  }

  /** Atomically consume a value when an exact expected value still matches. */
  async consumeExpected(key, expected, options = {}) {
    this._assertOpen();
    const id = String(key);
    return await this._withLock(id, async () => {
      const current = this._active(id);
      if (!current) return { ok: false, reason: 'missing' };
      const value = clone(current.value);
      const matches = typeof options.compare === 'function'
        ? await options.compare(value, expected)
        : same(value, expected);
      if (!matches) {
        this.stats.conflicts++;
        return { ok: false, reason: 'conflict', value, version: current.version };
      }
      this.entries.delete(id);
      this.stats.consumes++;
      return { ok: true, value, version: current.version, expiresAt: current.expiresAt };
    });
  }

  async consume(key, predicate = null, options = {}) {
    this._assertOpen();
    const id = String(key);
    return await this._withLock(id, async () => {
      const current = this._active(id);
      if (!current) return { ok: false, reason: 'missing' };
      const value = clone(current.value);
      const accepted = typeof predicate === 'function' ? await predicate(value) : true;
      if (!accepted) return { ok: false, reason: 'predicate', value, version: current.version };
      if (options.expectedVersion != null && Number(options.expectedVersion) !== Number(current.version)) {
        this.stats.conflicts++;
        return { ok: false, reason: 'conflict', value, version: current.version };
      }
      this.entries.delete(id);
      this.stats.consumes++;
      return { ok: true, value, version: current.version, expiresAt: current.expiresAt };
    });
  }

  async fence(key) {
    this._assertOpen();
    const id = String(key);
    return await this._withLock(`fence:${id}`, async () => {
      const value = Number(this.fences.get(id) || 0) + 1;
      this.fences.set(id, value);
      return value;
    });
  }

  sweep(options = {}) {
    const now = Number(options.now || Date.now());
    const max = boundedInteger(options.max, 10_000, 1);
    const budgetMs = Math.max(0, Number(options.budgetMs ?? 4));
    const started = globalThis.performance?.now?.() ?? Date.now();
    let inspected = 0;
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt && entry.expiresAt <= now) {
        this.entries.delete(key);
        this.stats.expired++;
      }
      inspected++;
      if (inspected >= max || (globalThis.performance?.now?.() ?? Date.now()) - started >= budgetMs) break;
    }
    return inspected;
  }

  snapshot() {
    return deepFreeze({
      name: this.name,
      entries: this.entries.size,
      fences: this.fences.size,
      pendingLocks: this.locks.size,
      maxEntries: this.maxEntries,
      maxValueBytes: this.maxValueBytes,
      closed: this.closed,
      stats: { ...this.stats, uptimeMs: Date.now() - this.stats.createdAt },
    });
  }

  async health() { return { ok: !this.closed, atomic: true, linearizable: true, distributed: false, ...this.snapshot() }; }

  async close() {
    if (this.closed) return;
    this.closed = true;
    this.entries.clear();
    this.fences.clear();
    this.locks.clear();
  }

  _active(id) {
    const entry = this.entries.get(id);
    if (!entry) return null;
    if (entry.expiresAt && entry.expiresAt <= Date.now()) {
      this.entries.delete(id);
      this.stats.expired++;
      return null;
    }
    return entry;
  }

  _ensureCapacity(id) {
    if (this.entries.has(id) || this.entries.size < this.maxEntries) return;
    this.sweep({ budgetMs: 8, max: Math.max(1_000, Math.ceil(this.maxEntries / 10)) });
    if (this.entries.size < this.maxEntries) return;
    const oldest = this.entries.keys().next();
    if (!oldest.done) {
      this.entries.delete(oldest.value);
      this.stats.evicted++;
    }
  }

  _assertValue(value) {
    const bytes = valueBytes(value);
    if (bytes > this.maxValueBytes) {
      throw Object.assign(new Error(`Atomic store value exceeds ${this.maxValueBytes} bytes.`), {
        code: 'AUTH_ATOMIC_VALUE_TOO_LARGE',
        details: { bytes, maximum: this.maxValueBytes },
      });
    }
  }

  _assertOpen() {
    if (this.closed) throw Object.assign(new Error('Atomic store is closed.'), { code: 'AUTH_ATOMIC_STORE_CLOSED' });
  }

  async _withLock(key, callback) {
    const id = String(key);
    const previous = this.locks.get(id) || Promise.resolve();
    let release;
    const owned = new Promise((resolve) => { release = resolve; });
    const chain = previous.then(() => owned);
    this.locks.set(id, chain);
    await previous;
    try { return await callback(); }
    finally {
      release();
      if (this.locks.get(id) === chain) this.locks.delete(id);
    }
  }
}

function expiryFrom(options, current = null) {
  if (options.ttlMs > 0) return Date.now() + Number(options.ttlMs);
  if (options.expiresAt != null) {
    const value = options.expiresAt instanceof Date ? options.expiresAt.getTime() : Number(options.expiresAt);
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  return current || null;
}
function clone(value) { try { return structuredClone(value); } catch { return cloneSafe(value, { redact: false }); } }
function same(left, right) { try { return JSON.stringify(left) === JSON.stringify(right); } catch { return Object.is(left, right); } }
function valueBytes(value) { try { return Buffer.byteLength(JSON.stringify(value)); } catch { return Number.MAX_SAFE_INTEGER; } }

export default MemoryAtomicStore;
