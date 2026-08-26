"use strict";


// src/submodules/middlewares/rate-limiter/adapters/rawcache.js

/**
 * RawCacheAdapter
 * - Bridge your RawCache module to RateLimiter's adapter interface.
 * - Adjust method mappings to your RawCache API (names below are examples).
 *
 * Required semantics:
 *   get(key)            -> state(object) | number | null
 *   put(key, state, ttlMs)
 *   incrWithTTL(key, delta, ttlMs) -> returns NEW integer value
 */

class RawCacheAdapter {
  constructor(rawcache) {
    this.rc = rawcache; // your RawCache client/instance
    // Verify capabilities (adapt names here to your implementation)
    if (typeof this.rc.get !== "function") throw new Error("RawCacheAdapter: rawcache.get required");
    if (typeof this.rc.set !== "function") throw new Error("RawCacheAdapter: rawcache.set required");
    // Either pexpire or set with ttl; adapt below
    if (typeof this.rc.pexpire !== "function" && typeof this.rc.set !== "function") {
      throw new Error("RawCacheAdapter: rawcache.pexpire or TTL-capable set required");
    }
    // Optional fast path:
    this.hasIncr = typeof this.rc.incrby === "function" || typeof this.rc.incrBy === "function" || typeof this.rc.incr === "function";
  }

  async get(key) {
    const v = await this.rc.get(key);
    if (v == null) return null;
    if (typeof v === "object") return v;
    if (typeof v === "number") return v;
    try { return JSON.parse(String(v)); } catch { return null; }
  }

  async put(key, state, ttlMs) {
    const payload = typeof state === "string" ? state : JSON.stringify(state);
    if (typeof this.rc.set === "function") {
      if (ttlMs && ttlMs > 0) {
        // Prefer "PX" semantics if your rc.set supports options, else set + pexpire
        if (this.rc.set.length >= 3) {
          return this.rc.set(key, payload, { px: ttlMs });
        } else {
          const ok = await this.rc.set(key, payload);
          if (typeof this.rc.pexpire === "function") await this.rc.pexpire(key, ttlMs);
          return ok;
        }
      }
      return this.rc.set(key, payload);
    }
    throw new Error("RawCacheAdapter: unsupported put()");
  }

  async incrWithTTL(key, delta, ttlMs) {
    // If RawCache has atomic incr + pexpire, use it; else emulate (single-process only)
    const d = Number(delta || 0);
    if (this.hasIncr) {
      const inc = this.rc.incrby || this.rc.incrBy || this.rc.incr;
      const val = await inc.call(this.rc, key, d);
      if (typeof this.rc.pexpire === "function") await this.rc.pexpire(key, Math.max(1, ttlMs|0));
      return Number(val);
    }
    // Fallback (not atomic across processes)
    const cur = Number(await this.rc.get(key) || 0);
    const next = cur + d;
    await this.put(key, String(next), ttlMs);
    return next;
  }
}

export default { RawCacheAdapter };
