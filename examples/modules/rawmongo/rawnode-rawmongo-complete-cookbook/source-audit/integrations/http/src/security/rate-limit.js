'use strict';
import { TooManyRequestsError } from '../errors/HttpError.js';
import { parseMilliseconds } from '../support/duration.js';

export class MemoryRateLimitStore {
  constructor(options = {}) {
    this.maxEntries = Math.max(1, Number(options.maxEntries || 100_000));
    this.entries = new Map();
  }
  async increment(key, windowMs, now = Date.now()) {
    let entry = this.entries.get(key);
    if (!entry || entry.resetAt <= now) entry = { count: 0, resetAt: now + windowMs };
    entry.count++;
    this.entries.set(key, entry);
    if (this.entries.size > this.maxEntries) {
      for (const [candidate, value] of this.entries) {
        if (value.resetAt <= now || this.entries.size > this.maxEntries) this.entries.delete(candidate);
        if (this.entries.size <= this.maxEntries) break;
      }
    }
    return { ...entry };
  }
  async close() { this.entries.clear(); }
}

export function rateLimit(options = {}) {
  const windowMs = parseMilliseconds(options.windowMs ?? options.window ?? '1m', 60_000);
  const max = Math.max(1, Number(options.max || 60));
  const store = options.store || new MemoryRateLimitStore(options);
  const keyGenerator = options.keyGenerator || ((req) => req.ip || req.socket?.remoteAddress || 'unknown');

  return async function rateLimitMiddleware(req, res, next) {
    try {
      if (typeof options.skip === 'function' && await options.skip(req)) return next();
      const key = String(await keyGenerator(req));
      const result = await store.increment(key, windowMs);
      const remaining = Math.max(0, max - result.count);
      const resetSeconds = Math.max(0, Math.ceil((result.resetAt - Date.now()) / 1000));
      if (options.standardHeaders !== false) {
        res.setHeader('RateLimit-Limit', String(max));
        res.setHeader('RateLimit-Remaining', String(remaining));
        res.setHeader('RateLimit-Reset', String(resetSeconds));
      }
      if (result.count <= max) return next();
      res.setHeader('Retry-After', String(resetSeconds));
      return next(new TooManyRequestsError(options.message || 'Too Many Requests', { retryAfter: resetSeconds }));
    } catch (error) {
      return options.passOnStoreError ? next() : next(error);
    }
  };
}
