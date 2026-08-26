'use strict';

import { parseDurationMs } from './support.js';

export class MemoryRateLimitStore {
  constructor({ sweepMs = 60_000, maxKeys = 250_000 } = {}) {
    this.hits = new Map();
    this.maxKeys = maxKeys;
    this._timer = sweepMs > 0 ? setInterval(() => this.sweep(), sweepMs) : null;
    this._timer?.unref?.();
  }

  async get(key) {
    const rec = this.hits.get(String(key));
    if (!rec) return { count: 0, expiresAt: null };
    if (rec.expiresAt && Date.now() > rec.expiresAt) {
      this.hits.delete(String(key));
      return { count: 0, expiresAt: null };
    }
    return { ...rec };
  }

  async put(key, rec) {
    if (this.hits.size > this.maxKeys) this.sweep(4, 2000);
    this.hits.set(String(key), { count: rec.count || 0, expiresAt: rec.expiresAt || null });
  }

  async delete(key) { this.hits.delete(String(key)); }

  sweep(budgetMs = 4, max = 10_000) {
    const start = performance?.now?.() ?? Date.now();
    const now = Date.now();
    let i = 0;
    for (const [key, rec] of this.hits) {
      if (rec.expiresAt && now > rec.expiresAt) this.hits.delete(key);
      if (++i >= max || ((performance?.now?.() ?? Date.now()) - start) >= budgetMs) break;
    }
  }

  async close() {
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
    this.hits.clear();
  }
}

/**
 * Async-safe rate limiter with memory/cache/redis-like stores.
 * The store only needs get(key), put(key, rec), and delete(key).
 */
export class RateLimiter {
  constructor(options = {}, maybeDecaySeconds = undefined) {
    if (typeof options === 'number') {
      options = { maxAttempts: options, decay: `${maybeDecaySeconds ?? 60}s` };
    }

    this.maxAttempts = Math.max(1, Number(options.maxAttempts ?? options.max ?? 5));
    this.decayMs = parseDurationMs(options.decayMs ?? options.decay ?? options.window ?? '60s', 60_000);
    this.store = options.store || new MemoryRateLimitStore(options.memory || {});
    this.prefix = options.prefix || 'auth:limiter:';
  }

  key(raw) { return `${this.prefix}${String(raw || 'global')}`; }

  async hit(rawKey, increment = 1) {
    const key = this.key(rawKey);
    const rec = await this.store.get(key);
    const now = Date.now();
    const expiresAt = rec.expiresAt && rec.expiresAt > now ? rec.expiresAt : now + this.decayMs;
    const next = { count: (rec.expiresAt && rec.expiresAt > now ? rec.count : 0) + increment, expiresAt };
    await this.store.put(key, next, this.decayMs);
    return next.count;
  }

  async tooManyAttempts(rawKey) {
    const rec = await this.store.get(this.key(rawKey));
    return !!(rec.expiresAt && rec.expiresAt > Date.now() && rec.count >= this.maxAttempts);
  }

  async remaining(rawKey) {
    const rec = await this.store.get(this.key(rawKey));
    return Math.max(0, this.maxAttempts - (rec.count || 0));
  }

  async availableIn(rawKey) {
    const rec = await this.store.get(this.key(rawKey));
    if (!rec.expiresAt) return 0;
    return Math.max(0, Math.ceil((rec.expiresAt - Date.now()) / 1000));
  }

  async clear(rawKey) { await this.store.delete(this.key(rawKey)); }

  async attempt(rawKey, callback) {
    if (await this.tooManyAttempts(rawKey)) return false;
    await this.hit(rawKey);
    const out = await callback();
    if (out) await this.clear(rawKey);
    return out;
  }

  for(rawKey) {
    const parent = this;
    return {
      hit: (n) => parent.hit(rawKey, n),
      tooMany: () => parent.tooManyAttempts(rawKey),
      remaining: () => parent.remaining(rawKey),
      availableIn: () => parent.availableIn(rawKey),
      clear: () => parent.clear(rawKey),
      attempt: (cb) => parent.attempt(rawKey, cb),
    };
  }
}
