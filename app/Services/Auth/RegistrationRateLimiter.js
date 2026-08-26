'use strict';

import { createHash } from 'node:crypto';

const SHARED_KEY = Symbol.for('RawNode.Live.RegistrationRateLimiter.v1');
const shared = globalThis[SHARED_KEY] instanceof Map ? globalThis[SHARED_KEY] : new Map();
if (!(globalThis[SHARED_KEY] instanceof Map)) {
  Object.defineProperty(globalThis, SHARED_KEY, {
    configurable: false,
    enumerable: false,
    writable: false,
    value: shared,
  });
}

export class RegistrationRateLimitError extends Error {
  constructor(retryAfterMs) {
    super('Too many registration attempts. Please try again later.');
    this.name = 'RegistrationRateLimitError';
    this.code = 'REGISTRATION_RATE_LIMITED';
    this.status = 429;
    this.retryAfterMs = Math.max(1_000, Number(retryAfterMs) || 60_000);
    this.fieldErrors = { registration: this.message };
  }
}

export class RegistrationRateLimiter {
  constructor(options = {}) {
    this.app = options.app || null;
    this.redis = options.redis || resolveFirst(this.app, ['redis.client', 'redis', 'redis.default']);
    this.limit = bounded(options.limit, 5, 1, 100);
    this.windowMs = bounded(options.windowMs, 10 * 60_000, 10_000, 24 * 60 * 60_000);
    this.maxLocalKeys = bounded(options.maxLocalKeys, 10_000, 100, 1_000_000);
    this.prefix = String(options.prefix || 'rawnode:live:registration:rate:');
    this.local = shared;
  }

  async consume(subject = 'anonymous') {
    const key = this.key(subject);
    try {
      const redisResult = await this._consumeRedis(key);
      if (redisResult) return redisResult;
    } catch (error) {
      // A policy rejection is authoritative. Only infrastructure failures fall
      // back to the bounded in-process limiter.
      if (error?.code === 'REGISTRATION_RATE_LIMITED') throw error;
    }
    return this._consumeLocal(key);
  }

  key(subject) {
    const digest = createHash('sha256').update(String(subject || 'anonymous')).digest('hex');
    return `${this.prefix}${digest}`;
  }

  async _consumeRedis(key) {
    if (!this.redis || typeof this.redis.sendCommand !== 'function') return null;
    const count = Number(await this.redis.sendCommand(['INCR', key])) || 0;
    if (count === 1) await this.redis.sendCommand(['PEXPIRE', key, String(this.windowMs)]);
    if (count > this.limit) {
      const ttl = Number(await this.redis.sendCommand(['PTTL', key]).catch(() => this.windowMs));
      throw new RegistrationRateLimitError(ttl > 0 ? ttl : this.windowMs);
    }
    return { allowed: true, count, remaining: Math.max(0, this.limit - count), resetInMs: this.windowMs };
  }

  _consumeLocal(key) {
    const now = Date.now();
    this._prune(now);
    const current = this.local.get(key);
    const bucket = !current || current.expiresAt <= now
      ? { count: 0, expiresAt: now + this.windowMs }
      : current;
    bucket.count += 1;
    this.local.set(key, bucket);
    if (bucket.count > this.limit) throw new RegistrationRateLimitError(bucket.expiresAt - now);
    return {
      allowed: true,
      count: bucket.count,
      remaining: Math.max(0, this.limit - bucket.count),
      resetInMs: Math.max(0, bucket.expiresAt - now),
    };
  }

  _prune(now = Date.now()) {
    for (const [key, bucket] of this.local) {
      if (bucket.expiresAt <= now) this.local.delete(key);
    }
    while (this.local.size >= this.maxLocalKeys) this.local.delete(this.local.keys().next().value);
  }
}

function resolveFirst(app, keys) {
  for (const key of keys) {
    try {
      const value = app?.resolve?.(key) ?? app?.container?.resolve?.(key);
      if (value) return value;
    } catch {}
  }
  return null;
}

function bounded(value, fallback, minimum, maximum) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(minimum, Math.min(maximum, Math.trunc(number)));
}

export default RegistrationRateLimiter;
