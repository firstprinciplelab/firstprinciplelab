"use strict";

// src/submodules/middlewares/rate-limiter/adapters/memory.js

/**
 * MemoryAdapter
 * - Single-process storage with TTL and atomic incrWithTTL.
 * - Good for tests and single-node deployments.
 */

class MemoryAdapter {
  constructor({ sweepMs = 5_000 } = {}) {
    this._store = new Map(); // key -> value (object|number)
    this._ttl = new Map();   // key -> expiresAt (ms)
    this._timer = setInterval(() => this._sweep(), sweepMs);
    if (this._timer.unref) this._timer.unref();
  }

  _now() { return Date.now(); }
  _expired(key, now) {
    const t = this._ttl.get(key);
    return typeof t === "number" && t <= now;
  }
  _setTTL(key, ttlMs, now) {
    if (ttlMs && ttlMs > 0) this._ttl.set(key, now + ttlMs);
    else this._ttl.delete(key);
  }
  _sweep() {
    const now = this._now();
    for (const [k] of this._ttl) {
      if (this._expired(k, now)) { this._ttl.delete(k); this._store.delete(k); }
    }
  }

  async get(key) {
    const now = this._now();
    if (this._expired(key, now)) { this._ttl.delete(key); this._store.delete(key); return null; }
    const v = this._store.get(key);
    return v === undefined ? null : v;
  }

  async put(key, state, ttlMs) {
    const now = this._now();
    this._store.set(key, state);
    this._setTTL(key, ttlMs, now);
    return true;
  }

  async incrWithTTL(key, delta, ttlMs) {
    const now = this._now();
    if (this._expired(key, now)) { this._ttl.delete(key); this._store.delete(key); }
    const cur = Number(this._store.get(key) || 0);
    const next = cur + Number(delta || 0);
    this._store.set(key, next);
    this._setTTL(key, ttlMs, now);
    return next;
  }
}

export default { MemoryAdapter };
