'use strict';

import { ThrottleException } from '../exceptions/HttpException.js';

const DUR_RE = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)?$/i;

function parseDurationMs(value, fallback = 60_000) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(1, Math.trunc(value));
  const m = String(value || '').trim().match(DUR_RE);
  if (!m) return fallback;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return fallback;
  const unit = (m[2] || 'ms').toLowerCase();
  if (unit === 'd') return Math.trunc(n * 86_400_000);
  if (unit === 'h') return Math.trunc(n * 3_600_000);
  if (unit === 'm') return Math.trunc(n * 60_000);
  if (unit === 's') return Math.trunc(n * 1_000);
  return Math.max(1, Math.trunc(n));
}

function parsePositiveInt(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.trunc(n);
}

function clientIp(req) {
  return req?.clientIp || req?.ip?.() || req?.raw?.socket?.remoteAddress || req?.socket?.remoteAddress || 'unknown';
}

function requestPath(req) {
  if (typeof req?.path === 'function') return req.path();
  const url = req?.url || req?.raw?.url || '/';
  const q = String(url).indexOf('?');
  return q === -1 ? String(url || '/') : String(url).slice(0, q);
}

export class MemoryWindowStore {
  constructor(options = {}) {
    this.map = new Map();
    this.maxKeys = parsePositiveInt(options.maxKeys, 250_000);
    this._hits = 0;
  }

  async hit(key, windowMs) {
    const now = Date.now();
    let rec = this.map.get(key);

    if (!rec || rec.resetAt <= now) {
      rec = { count: 0, resetAt: now + windowMs, touchedAt: now };
      this.map.set(key, rec);
    }

    rec.count++;
    rec.touchedAt = now;

    // Cheap amortized cleanup. Keeps the zero-dependency memory store safe for long-lived processes.
    if (((this._hits = (this._hits + 1) >>> 0) & 255) === 0) this.sweep(now);

    return { count: rec.count, resetAt: rec.resetAt };
  }

  async reset(key) {
    this.map.delete(key);
  }

  sweep(now = Date.now()) {
    for (const [key, rec] of this.map) {
      if (!rec || rec.resetAt <= now) this.map.delete(key);
    }

    if (this.map.size <= this.maxKeys) return;

    // Drop oldest touched entries first if a burst creates too many unique keys.
    const overflow = this.map.size - this.maxKeys;
    const oldest = [...this.map.entries()]
      .sort((a, b) => (a[1]?.touchedAt || 0) - (b[1]?.touchedAt || 0))
      .slice(0, overflow);

    for (const [key] of oldest) this.map.delete(key);
  }
}

export class RateLimitMiddleware {
  constructor(options = {}) {
    this.limit = parsePositiveInt(options.limit ?? options.max ?? options.maxAttempts, 60);
    this.windowMs = parseDurationMs(options.window ?? options.windowMs ?? options.decay ?? '1m');
    this.prefix = options.prefix || 'http:rate:';
    this.store = options.store || new MemoryWindowStore(options.memory || {});
    this.keyResolver = options.keyResolver || ((req) => clientIp(req));
    this.includeRoute = options.includeRoute === true;
    this.headers = options.headers !== false;
    this.standardHeaders = options.standardHeaders !== false;
    this.legacyHeaders = options.legacyHeaders !== false;
    this.message = options.message || 'Too Many Requests';
  }

  static fromSpec(spec, base = {}) {
    const parts = Array.isArray(spec) ? spec : String(spec || '').split(',');
    const [limitRaw, windowRaw] = parts.map((s) => String(s || '').trim());
    return new RateLimitMiddleware({
      ...base,
      limit: parsePositiveInt(limitRaw, base.limit || 60),
      window: windowRaw || base.window || base.windowMs || '1m',
    });
  }

  parameterized(spec) {
    return RateLimitMiddleware.fromSpec(spec, this._baseOptions());
  }

  withParameters(...params) {
    return RateLimitMiddleware.fromSpec(params, this._baseOptions());
  }

  async handle(req, res, next) {
    try {
      const key = this._key(req);
      const { count, resetAt } = await hitStore(this.store, key, this.windowMs);
      const remaining = Math.max(0, this.limit - count);
      const retryAfter = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));

      if (this.headers) this._writeHeaders(res?.raw || res, { count, remaining, resetAt, retryAfter });

      if (count > this.limit) {
        return next(new ThrottleException(retryAfter, this.message, {
          details: { limit: this.limit, remaining: 0, resetAt },
        }));
      }

      return next();
    } catch (error) {
      return next(error);
    }
  }

  _key(req) {
    const identity = this.keyResolver(req) || 'unknown';
    if (!this.includeRoute) return this.prefix + identity;
    return `${this.prefix}${identity}:${String(req?.method || req?.raw?.method || 'GET').toUpperCase()}:${requestPath(req)}`;
  }

  _writeHeaders(raw, { remaining, resetAt, retryAfter }) {
    if (!raw || typeof raw.setHeader !== 'function') return;

    if (this.legacyHeaders) {
      raw.setHeader('X-RateLimit-Limit', String(this.limit));
      raw.setHeader('X-RateLimit-Remaining', String(remaining));
      raw.setHeader('X-RateLimit-Reset', String(Math.ceil(resetAt / 1000)));
    }

    if (this.standardHeaders) {
      raw.setHeader('RateLimit-Limit', String(this.limit));
      raw.setHeader('RateLimit-Remaining', String(remaining));
      raw.setHeader('RateLimit-Reset', String(retryAfter));
    }

    if (remaining <= 0) raw.setHeader('Retry-After', String(retryAfter));
  }

  _baseOptions() {
    return {
      limit: this.limit,
      windowMs: this.windowMs,
      prefix: this.prefix,
      store: this.store,
      keyResolver: this.keyResolver,
      includeRoute: this.includeRoute,
      headers: this.headers,
      standardHeaders: this.standardHeaders,
      legacyHeaders: this.legacyHeaders,
      message: this.message,
    };
  }
}

async function hitStore(store, key, windowMs) {
  if (store && typeof store.hit === 'function') return store.hit(key, windowMs);

  if (store && typeof store.get === 'function' && typeof store.set === 'function') {
    const now = Date.now();
    let rec = await store.get(key);
    if (!rec || rec.resetAt <= now) rec = { count: 0, resetAt: now + windowMs };
    rec.count++;
    await store.set(key, rec, Math.ceil((rec.resetAt - now) / 1000));
    return rec;
  }

  throw new Error('[RateLimitMiddleware] Store must implement hit(key, windowMs) or get/set.');
}

export default RateLimitMiddleware;


