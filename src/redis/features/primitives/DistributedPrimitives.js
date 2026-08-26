'use strict';
// src/redis/features/primitives/DistributedPrimitives.js
import { randomBytes } from 'node:crypto';

const LOCK_ACQUIRE = `
if redis.call('exists', KEYS[1]) == 0 then
  local fence = redis.call('incr', KEYS[2])
  redis.call('psetex', KEYS[1], ARGV[1], ARGV[2] .. ':' .. fence)
  return fence
end
return false`;

const LOCK_RELEASE = `
local value = redis.call('get', KEYS[1])
if value and string.sub(value, 1, string.len(ARGV[1]) + 1) == ARGV[1] .. ':' then
  return redis.call('del', KEYS[1])
end
return 0`;

const LOCK_EXTEND = `
local value = redis.call('get', KEYS[1])
if value and string.sub(value, 1, string.len(ARGV[1]) + 1) == ARGV[1] .. ':' then
  return redis.call('pexpire', KEYS[1], ARGV[2])
end
return 0`;

const SEMAPHORE_ACQUIRE = `
redis.call('zremrangebyscore', KEYS[1], '-inf', ARGV[1])
if redis.call('zcard', KEYS[1]) < tonumber(ARGV[2]) then
  redis.call('zadd', KEYS[1], ARGV[3], ARGV[4])
  redis.call('pexpire', KEYS[1], ARGV[5])
  return 1
end
return 0`;

const RATE_LIMIT = `
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
redis.call('zremrangebyscore', KEYS[1], '-inf', now - window)
local count = redis.call('zcard', KEYS[1])
if count >= limit then
  local oldest = redis.call('zrange', KEYS[1], 0, 0, 'WITHSCORES')
  return {0, count, oldest[2] and (tonumber(oldest[2]) + window - now) or window}
end
redis.call('zadd', KEYS[1], now, ARGV[4])
redis.call('pexpire', KEYS[1], window)
return {1, count + 1, 0}`;

function token() { return randomBytes(24).toString('base64url'); }
function sleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(Object.assign(new Error('Operation aborted.'), { code: 'REDIS_PRIMITIVE_ABORTED' }));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
    signal?.addEventListener?.('abort', () => { clearTimeout(timer); reject(Object.assign(new Error('Operation aborted.'), { code: 'REDIS_PRIMITIVE_ABORTED' })); }, { once: true });
  });
}

export class RedisLease {
  constructor(client, name, owner, fence, options = {}) {
    this.client = client;
    this.name = name;
    this.owner = owner;
    this.fence = Number(fence);
    this.ttlMs = Number(options.ttlMs || 10_000);
    this.lockKey = options.lockKey;
    this.fenceKey = options.fenceKey;
    this.released = false;
    this._renewTimer = null;
    this.onRenewFailure = options.onRenewFailure;
    if (options.autoRenew) this._scheduleRenew(Number(options.renewEveryMs || Math.max(100, Math.floor(this.ttlMs / 3))));
  }

  async extend(ttlMs = this.ttlMs) {
    if (this.released) return false;
    const result = await this.client.sendCommand(['EVAL', LOCK_EXTEND, 1, this.lockKey, this.owner, ttlMs]);
    return Number(result) === 1;
  }

  async release() {
    if (this.released) return false;
    this.released = true;
    if (this._renewTimer) clearTimeout(this._renewTimer);
    const result = await this.client.sendCommand(['EVAL', LOCK_RELEASE, 1, this.lockKey, this.owner]);
    return Number(result) === 1;
  }

  async [Symbol.asyncDispose]() { await this.release(); }

  _scheduleRenew(interval) {
    this._renewTimer = setTimeout(async () => {
      try {
        const ok = await this.extend();
        if (!ok) throw Object.assign(new Error('Redis lease ownership was lost.'), { code: 'REDIS_LEASE_LOST' });
        if (!this.released) this._scheduleRenew(interval);
      } catch (error) {
        this.onRenewFailure?.(error, this);
      }
    }, interval);
    this._renewTimer.unref?.();
  }
}

export class DistributedPrimitives {
  constructor(client, options = {}) {
    this.client = client;
    this.prefix = options.prefix || 'rawnode';
    this._singleFlights = new Map();
  }

  async acquireLock(name, options = {}) {
    const ttlMs = Math.max(100, Number(options.ttlMs || options.ttl || 10_000));
    const waitMs = Math.max(0, Number(options.waitMs || options.wait || 0));
    const retryMs = Math.max(5, Number(options.retryMs || 25));
    const owner = options.owner || token();
    const tag = options.hashTag || name;
    const lockKey = `${this.prefix}:lock:{${tag}}:${name}`;
    const fenceKey = `${this.prefix}:fence:{${tag}}:${name}`;
    const deadline = Date.now() + waitMs;

    do {
      const fence = await this.client.sendCommand(['EVAL', LOCK_ACQUIRE, 2, lockKey, fenceKey, ttlMs, owner], { signal: options.signal });
      if (fence !== null && fence !== false && Number(fence) > 0) {
        return new RedisLease(this.client, name, owner, fence, {
          ttlMs, lockKey, fenceKey,
          autoRenew: options.autoRenew === true,
          renewEveryMs: options.renewEveryMs,
          onRenewFailure: options.onRenewFailure,
        });
      }
      if (Date.now() >= deadline) break;
      await sleep(Math.min(retryMs, Math.max(1, deadline - Date.now())), options.signal);
    } while (true);

    return null;
  }

  async withLock(name, options, handler) {
    if (typeof options === 'function') { handler = options; options = {}; }
    const lease = await this.acquireLock(name, options || {});
    if (!lease) throw Object.assign(new Error(`Could not acquire Redis lock [${name}].`), { code: 'REDIS_LOCK_TIMEOUT' });
    try { return await handler(lease); }
    finally { await lease.release().catch(() => {}); }
  }

  async acquireSemaphore(name, options = {}) {
    const limit = Math.max(1, Number(options.limit || 1));
    const ttlMs = Math.max(100, Number(options.ttlMs || 30_000));
    const owner = options.owner || token();
    const key = `${this.prefix}:semaphore:{${options.hashTag || name}}:${name}`;
    const now = Date.now();
    const ok = await this.client.sendCommand(['EVAL', SEMAPHORE_ACQUIRE, 1, key, now - ttlMs, limit, now, owner, ttlMs]);
    if (Number(ok) !== 1) return null;
    return {
      owner,
      release: async () => Number(await this.client.sendCommand(['ZREM', key, owner])) === 1,
    };
  }

  async rateLimit(name, options = {}) {
    const now = Date.now();
    const windowMs = Math.max(1, Number(options.windowMs || 60_000));
    const limit = Math.max(1, Number(options.limit || 60));
    const key = `${this.prefix}:rate:{${options.hashTag || name}}:${name}`;
    const result = await this.client.sendCommand(['EVAL', RATE_LIMIT, 1, key, now, windowMs, limit, `${now}:${token()}`]);
    return { allowed: Number(result?.[0]) === 1, count: Number(result?.[1] || 0), retryAfterMs: Number(result?.[2] || 0), limit, windowMs };
  }

  singleFlight(key, handler) {
    if (this._singleFlights.has(key)) return this._singleFlights.get(key);
    const promise = Promise.resolve().then(handler).finally(() => this._singleFlights.delete(key));
    this._singleFlights.set(key, promise);
    return promise;
  }

  async idempotent(key, options = {}, handler) {
    const redisKey = `${this.prefix}:idempotency:${key}`;
    const ttlMs = Math.max(1000, Number(options.ttlMs || 24 * 60 * 60_000));
    const existing = await this.client.sendCommand(['GET', redisKey]);
    if (existing != null) return JSON.parse(Buffer.isBuffer(existing) ? existing.toString('utf8') : String(existing));
    const result = await handler();
    await this.client.sendCommand(['SET', redisKey, JSON.stringify(result), 'PX', ttlMs, 'NX']);
    return result;
  }
}

export default DistributedPrimitives;
