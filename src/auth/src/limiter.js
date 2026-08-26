'use strict';

import { parseDurationMs } from './support.js';

/**
 * Process-local atomic limiter store. Map updates happen synchronously before
 * the returned Promise resolves, so concurrent calls in the same process cannot
 * observe or overwrite the same pre-increment count.
 */
export class MemoryRateLimitStore {
  constructor({ sweepMs = 60_000, maxKeys = 250_000 } = {}) {
    this.hits = new Map();
    this.maxKeys = Math.max(1, Number(maxKeys) || 250_000);
    this._timer = sweepMs > 0 ? setInterval(() => this.sweep(), sweepMs) : null;
    this._timer?.unref?.();
    this.stats = { gets: 0, increments: 0, deletes: 0, rejectedKeys: 0, expired: 0 };
  }

  async get(key) {
    this.stats.gets++;
    const id = String(key);
    const rec = this.hits.get(id);
    if (!rec) return { count: 0, expiresAt: null };
    if (rec.expiresAt && Date.now() >= rec.expiresAt) {
      this.hits.delete(id);
      this.stats.expired++;
      return { count: 0, expiresAt: null };
    }
    return { ...rec };
  }

  async put(key, rec) {
    const id = String(key);
    this._ensureCapacity();
    this.hits.set(id, { count: Math.max(0, Number(rec.count) || 0), expiresAt: rec.expiresAt || null });
    return { ok: true, ...(await this.get(id)) };
  }

  async incrementAtomic(key, increment = 1, windowMs = 60_000) {
    const id = String(key);
    this._ensureCapacity();
    const now = Date.now();
    const current = this.hits.get(id);
    const active = current?.expiresAt && current.expiresAt > now;
    const next = {
      count: (active ? Number(current.count || 0) : 0) + Math.max(0, Number(increment) || 0),
      expiresAt: active ? current.expiresAt : now + Math.max(1, Number(windowMs) || 60_000),
    };
    this.hits.set(id, next);
    this.stats.increments++;
    return { ...next };
  }

  async consume(key, options = {}) {
    const maximum = Math.max(1, Number(options.maximum ?? options.maxAttempts ?? 5));
    const cost = Math.max(0, Number(options.cost ?? options.increment ?? 1));
    const rec = await this.incrementAtomic(key, cost, options.windowMs);
    return {
      allowed: rec.count <= maximum,
      count: rec.count,
      maximum,
      remaining: Math.max(0, maximum - rec.count),
      expiresAt: rec.expiresAt,
      retryAfterMs: Math.max(0, rec.expiresAt - Date.now()),
      atomic: true,
    };
  }

  async delete(key) { this.stats.deletes++; return this.hits.delete(String(key)); }

  sweep(budgetMs = 4, max = 10_000) {
    const start = globalThis.performance?.now?.() ?? Date.now();
    const now = Date.now();
    let inspected = 0;
    for (const [key, rec] of this.hits) {
      if (rec.expiresAt && now >= rec.expiresAt) { this.hits.delete(key); this.stats.expired++; }
      if (++inspected >= max || ((globalThis.performance?.now?.() ?? Date.now()) - start) >= budgetMs) break;
    }
    return inspected;
  }

  health() { return { ok: true, atomic: true, distributed: false, entries: this.hits.size, maxKeys: this.maxKeys, stats: { ...this.stats } }; }
  snapshot() { return this.health(); }
  async close() { if (this._timer) clearInterval(this._timer); this._timer = null; this.hits.clear(); }
  _ensureCapacity() { if (this.hits.size < this.maxKeys) return; this.sweep(8, Math.max(1_000, Math.ceil(this.maxKeys / 10))); if (this.hits.size >= this.maxKeys) { const oldest = this.hits.keys().next().value; if (oldest !== undefined) this.hits.delete(oldest); this.stats.rejectedKeys++; } }
}

/** Distributed fixed-window limiter backed by RawNode Redis EVAL. */
export class RedisRateLimitStore {
  constructor(redis, options = {}) {
    if (!redis || typeof redis.sendCommand !== 'function') {
      throw new TypeError('RedisRateLimitStore requires a RawNode Redis client exposing sendCommand().');
    }
    this.redis = redis;
    this.prefix = options.prefix || '';
    this.closed = false;
    this.stats = { gets: 0, increments: 0, deletes: 0, errors: 0 };
  }

  key(value) { return `${this.prefix}${String(value)}`; }

  async get(key) {
    this._assertOpen();
    const redisKey = this.key(key);
    try {
      const result = await this.redis.sendCommand(['EVAL', "local v=redis.call('GET',KEYS[1]); if not v then return {'0','-2'} end; return {v,tostring(redis.call('PTTL',KEYS[1]))}", 1, redisKey]);
      const count = Number(Array.isArray(result) ? result[0] : result || 0);
      const ttlMs = Number(Array.isArray(result) ? result[1] : -2);
      this.stats.gets++;
      return { count, expiresAt: ttlMs > 0 ? Date.now() + ttlMs : null, ttlMs };
    } catch (error) { this.stats.errors++; throw error; }
  }

  async incrementAtomic(key, increment = 1, windowMs = 60_000) {
    this._assertOpen();
    const redisKey = this.key(key);
    const script = "local v=redis.call('INCRBY',KEYS[1],ARGV[1]); local ttl=redis.call('PTTL',KEYS[1]); if ttl<0 then redis.call('PEXPIRE',KEYS[1],ARGV[2]); ttl=tonumber(ARGV[2]); end; return {tostring(v),tostring(ttl)}";
    try {
      const result = await this.redis.sendCommand(['EVAL', script, 1, redisKey, String(Math.trunc(Number(increment || 0))), String(Math.max(1, Math.trunc(Number(windowMs || 60_000))))]);
      const count = Number(Array.isArray(result) ? result[0] : result);
      const ttlMs = Number(Array.isArray(result) ? result[1] : windowMs);
      this.stats.increments++;
      return { count, value: count, expiresAt: Date.now() + Math.max(0, ttlMs), ttlMs };
    } catch (error) { this.stats.errors++; throw error; }
  }

  async consume(key, options = {}) {
    const maximum = Math.max(1, Number(options.maximum ?? options.maxAttempts ?? 5));
    const rec = await this.incrementAtomic(key, options.cost ?? 1, options.windowMs ?? 60_000);
    return {
      allowed: rec.count <= maximum,
      count: rec.count,
      maximum,
      remaining: Math.max(0, maximum - rec.count),
      expiresAt: rec.expiresAt,
      retryAfterMs: rec.ttlMs,
      atomic: true,
      distributed: true,
    };
  }

  async delete(key) { this._assertOpen(); this.stats.deletes++; return Number(await this.redis.sendCommand(['DEL', this.key(key)])) > 0; }
  async put(key, record, ttlMs = 0) {
    this._assertOpen();
    const args = ['SET', this.key(key), String(Math.max(0, Number(record?.count || 0)))];
    const ttl = Number(ttlMs) > 0 ? Number(ttlMs) : Number(record?.expiresAt || 0) - Date.now();
    if (ttl > 0) args.push('PX', String(Math.max(1, Math.trunc(ttl))));
    const result = await this.redis.sendCommand(args);
    return result === 'OK' || result === true;
  }
  async health() {
    try { await this.redis.sendCommand(['PING']); return { ok: !this.closed, atomic: true, distributed: true, stats: { ...this.stats } }; }
    catch (error) { return { ok: false, atomic: true, distributed: true, error: error?.message || String(error), stats: { ...this.stats } }; }
  }
  snapshot() { return { atomic: true, distributed: true, closed: this.closed, stats: { ...this.stats } }; }
  async close() { this.closed = true; }
  _assertOpen() { if (this.closed) throw Object.assign(new Error('Redis rate limiter store is closed.'), { code: 'AUTH_LIMITER_STORE_CLOSED' }); }
}

/**
 * Atomic adapter for RawNode CacheRepository/CacheManager surfaces.
 * Its underlying cache decides whether atomicity is process-local or Redis-backed.
 */
export class CacheRateLimitStore {
  constructor(cache, options = {}) {
    if (!cache) throw new TypeError('CacheRateLimitStore requires a cache service.');
    this.cache = cache;
    this.ttlUnit = options.ttlUnit || 'ms';
    this.distributed = options.distributed === true || cache?.useRedis === true || cache?.cache?.useRedis === true;
    this.stats = { gets: 0, increments: 0, deletes: 0 };
  }
  async get(key) {
    const value = await this.cache.get?.(key);
    this.stats.gets++;
    if (value && typeof value === 'object' && 'count' in value) return value;
    return { count: Number(value || 0), expiresAt: null };
  }
  async incrementAtomic(key, increment = 1, windowMs = 60_000) {
    let count;
    if (typeof this.cache.incrementAsync === 'function') count = await this.cache.incrementAsync(key, increment, Math.ceil(windowMs / 1000), { atomic: true });
    else if (typeof this.cache.increment === 'function') count = await this.cache.increment(key, increment, `${Math.max(1, Math.trunc(windowMs))}ms`, { atomic: true });
    else throw Object.assign(new Error('Cache service does not expose increment().'), { code: 'AUTH_CACHE_INCREMENT_MISSING' });
    this.stats.increments++;
    return { count: Number(count), value: Number(count), expiresAt: Date.now() + Number(windowMs), ttlMs: Number(windowMs) };
  }
  async consume(key, options = {}) {
    const maximum = Math.max(1, Number(options.maximum ?? options.maxAttempts ?? 5));
    const rec = await this.incrementAtomic(key, options.cost ?? 1, options.windowMs ?? 60_000);
    return { allowed: rec.count <= maximum, count: rec.count, maximum, remaining: Math.max(0, maximum - rec.count), expiresAt: rec.expiresAt, retryAfterMs: rec.ttlMs, atomic: true, distributed: this.distributed };
  }
  async put(key, rec, ttlMs = 0) { return await this.cache.set?.(key, rec?.count ?? rec, `${Math.max(1, Math.trunc(ttlMs || 60_000))}ms`); }
  async delete(key) { this.stats.deletes++; return await (this.cache.del?.(key) ?? this.cache.delete?.(key) ?? this.cache.forget?.(key)); }
  health() { return { ok: true, atomic: true, distributed: this.distributed, stats: { ...this.stats } }; }
  snapshot() { return this.health(); }
  async close() {}
}

/**
 * Atomic, async rate limiter. Shared stores should expose incrementAtomic() or
 * consume(). The legacy get/put contract remains supported behind a keyed
 * serialization fallback so existing adapters continue to work unchanged.
 */
export class RateLimiter {
  constructor(options = {}, maybeDecaySeconds = undefined) {
    if (typeof options === 'number') options = { maxAttempts: options, decay: `${maybeDecaySeconds ?? 60}s` };
    this.maxAttempts = Math.max(1, Number(options.maxAttempts ?? options.max ?? 5));
    this.decayMs = Math.max(1, parseDurationMs(options.decayMs ?? options.decay ?? options.window ?? '60s', 60_000));
    this.store = options.store || new MemoryRateLimitStore(options.memory || {});
    this.prefix = options.prefix || 'auth:limiter:';
    this.strictAtomic = options.strictAtomic === true || options.requireAtomic === true;
    this.locks = new Map();
    this.stats = { hits: 0, consumed: 0, allowed: 0, denied: 0, fallbackSerialized: 0 };
  }

  key(raw) { return `${this.prefix}${String(raw || 'global')}`; }

  async hit(rawKey, increment = 1) {
    const result = await this._increment(this.key(rawKey), increment);
    this.stats.hits++;
    return result.count;
  }

  async consume(rawKey, options = {}) {
    const key = this.key(rawKey);
    const maximum = Math.max(1, Number(options.maxAttempts ?? options.maximum ?? this.maxAttempts));
    let result;
    if (typeof this.store.consume === 'function') {
      result = await this.store.consume(key, { maximum, cost: options.cost ?? 1, windowMs: options.decayMs ?? options.windowMs ?? this.decayMs });
    } else {
      const rec = await this._increment(key, options.cost ?? 1, options.decayMs ?? options.windowMs ?? this.decayMs);
      result = { allowed: rec.count <= maximum, count: rec.count, maximum, remaining: Math.max(0, maximum - rec.count), expiresAt: rec.expiresAt, retryAfterMs: Math.max(0, Number(rec.expiresAt || 0) - Date.now()), atomic: typeof this.store.incrementAtomic === 'function' };
    }
    this.stats.consumed++;
    this.stats[result.allowed ? 'allowed' : 'denied']++;
    return result;
  }

  async tooManyAttempts(rawKey) {
    const rec = await this.store.get(this.key(rawKey));
    return !!(rec?.expiresAt && Number(rec.expiresAt) > Date.now() && Number(rec.count || 0) >= this.maxAttempts);
  }

  async remaining(rawKey) {
    const rec = await this.store.get(this.key(rawKey));
    if (!rec?.expiresAt || Number(rec.expiresAt) <= Date.now()) return this.maxAttempts;
    return Math.max(0, this.maxAttempts - Number(rec.count || 0));
  }

  async availableIn(rawKey) {
    const rec = await this.store.get(this.key(rawKey));
    if (!rec?.expiresAt) return 0;
    return Math.max(0, Math.ceil((Number(rec.expiresAt) - Date.now()) / 1000));
  }

  async clear(rawKey) { return await this.store.delete(this.key(rawKey)); }

  async attempt(rawKey, callback, options = {}) {
    const admission = await this.consume(rawKey, options);
    if (!admission.allowed) return false;
    const output = await callback(admission);
    if (output && options.clearOnSuccess !== false) await this.clear(rawKey);
    return output;
  }

  for(rawKey) {
    const parent = this;
    return Object.freeze({
      hit: (n) => parent.hit(rawKey, n),
      consume: (options) => parent.consume(rawKey, options),
      tooMany: () => parent.tooManyAttempts(rawKey),
      remaining: () => parent.remaining(rawKey),
      availableIn: () => parent.availableIn(rawKey),
      clear: () => parent.clear(rawKey),
      attempt: (callback, options) => parent.attempt(rawKey, callback, options),
    });
  }

  async health() {
    const store = await this.store.health?.() || { ok: true, atomic: typeof this.store.incrementAtomic === 'function' || typeof this.store.consume === 'function' };
    return { ok: store.ok !== false && (!this.strictAtomic || store.atomic !== false), maxAttempts: this.maxAttempts, decayMs: this.decayMs, strictAtomic: this.strictAtomic, store, stats: { ...this.stats } };
  }
  snapshot() { return { maxAttempts: this.maxAttempts, decayMs: this.decayMs, prefix: this.prefix, strictAtomic: this.strictAtomic, stats: { ...this.stats } }; }
  async close() { this.locks.clear(); await this.store.close?.(); }

  async _increment(key, increment, windowMs = this.decayMs) {
    if (typeof this.store.incrementAtomic === 'function') return await this.store.incrementAtomic(key, increment, windowMs);
    if (this.strictAtomic) throw Object.assign(new Error('Rate limiter store does not provide atomic increment semantics.'), { code: 'AUTH_LIMITER_ATOMIC_REQUIRED', status: 503 });
    return await this._serialized(key, async () => {
      const rec = await this.store.get(key);
      const now = Date.now();
      const active = rec?.expiresAt && Number(rec.expiresAt) > now;
      const next = { count: (active ? Number(rec.count || 0) : 0) + Math.max(0, Number(increment) || 0), expiresAt: active ? Number(rec.expiresAt) : now + Math.max(1, Number(windowMs) || this.decayMs) };
      await this.store.put(key, next, windowMs);
      this.stats.fallbackSerialized++;
      return next;
    });
  }

  async _serialized(key, callback) {
    const previous = this.locks.get(key) || Promise.resolve();
    let release;
    const current = new Promise((resolve) => { release = resolve; });
    const chain = previous.then(() => current);
    this.locks.set(key, chain);
    await previous;
    try { return await callback(); }
    finally {
      release();
      if (this.locks.get(key) === chain) this.locks.delete(key);
    }
  }
}

export default RateLimiter;
