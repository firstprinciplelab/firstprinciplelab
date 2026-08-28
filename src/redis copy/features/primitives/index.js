'use strict';
// src/redis/features/primitives/index.js
import { randomUUID } from 'node:crypto';

const ACQUIRE_LOCK = `
local current = redis.call('GET', KEYS[1])
if current then return nil end
local fence = redis.call('INCR', KEYS[2])
local value = ARGV[1] .. ':' .. tostring(fence)
redis.call('PSETEX', KEYS[1], ARGV[2], value)
return { fence, value }
`;

const RELEASE_LOCK = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

const EXTEND_LOCK = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
return 0
`;

const SLIDING_WINDOW = `
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, now - window)
local count = redis.call('ZCARD', KEYS[1])
if count >= limit then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return {0, count, oldest[2] or now}
end
redis.call('ZADD', KEYS[1], now, member)
redis.call('PEXPIRE', KEYS[1], window)
return {1, count + 1, now + window}
`;

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Object.assign(new Error('Operation aborted'), { code: 'REDIS_OPERATION_ABORTED' }));
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
    signal?.addEventListener?.('abort', () => { clearTimeout(timer); reject(Object.assign(new Error('Operation aborted'), { code: 'REDIS_OPERATION_ABORTED' })); }, { once: true });
  });
}

export class FencedLockLease {
  constructor(manager, name, token, fence, value, options) {
    this.manager = manager;
    this.name = name;
    this.token = token;
    this.fence = Number(fence);
    this.value = value;
    this.ttlMs = options.ttlMs;
    this.released = false;
    this.lost = false;
    this._renewTimer = null;
    if (options.autoRenew) this._armRenew(options.renewEveryMs || Math.max(100, Math.floor(this.ttlMs / 3)));
  }

  async extend(ttlMs = this.ttlMs) {
    if (this.released || this.lost) return false;
    const ok = Number(await this.manager.client.scripts.call('rawnode:lock:extend', [this.manager._lockKey(this.name)], [this.value, ttlMs])) === 1;
    if (!ok) this.lost = true;
    return ok;
  }

  async release() {
    if (this.released) return false;
    this.released = true;
    if (this._renewTimer) clearInterval(this._renewTimer);
    this._renewTimer = null;
    return Number(await this.manager.client.scripts.call('rawnode:lock:release', [this.manager._lockKey(this.name)], [this.value])) === 1;
  }

  async dispose() { return this.release(); }
  async [Symbol.asyncDispose]() { return this.release(); }

  _armRenew(intervalMs) {
    this._renewTimer = setInterval(() => {
      void this.extend().catch((error) => {
        this.lost = true;
        this.manager.client.emit?.('lock:lost', { name: this.name, fence: this.fence, error });
        clearInterval(this._renewTimer);
      });
    }, intervalMs);
    this._renewTimer.unref?.();
  }
}

export class RedisPrimitives {
  constructor(client, options = {}) {
    this.client = client;
    this.prefix = options.prefix || 'rawnode';
    this._defineScripts();
  }

  lock(name) {
    const manager = this;
    return {
      async acquire(options = {}) {
        const ttlMs = Math.max(1, Number(options.ttlMs ?? parseDuration(options.ttl ?? '10s')) || 10_000);
        const waitMs = Math.max(0, Number(options.waitMs ?? parseDuration(options.wait ?? 0)) || 0);
        const retryMs = Math.max(5, Number(options.retryMs) || 50);
        const deadline = Date.now() + waitMs;
        const token = options.token || randomUUID();
        do {
          const result = await manager.client.scripts.call(
            'rawnode:lock:acquire',
            [manager._lockKey(name), manager._fenceKey(name)],
            [token, ttlMs],
            { routeKey: manager._lockKey(name) },
          );
          if (Array.isArray(result) && result.length >= 2) {
            const fence = Number(result[0]);
            const value = String(Buffer.isBuffer(result[1]) ? result[1].toString('utf8') : result[1]);
            return new FencedLockLease(manager, name, token, fence, value, { ...options, ttlMs });
          }
          if (Date.now() >= deadline) break;
          await sleep(Math.min(retryMs, Math.max(1, deadline - Date.now())), options.signal);
        } while (Date.now() <= deadline);
        const error = new Error(`Could not acquire Redis lock '${name}'.`);
        error.code = 'REDIS_LOCK_NOT_ACQUIRED';
        throw error;
      },
    };
  }

  async rateLimit(name, options = {}) {
    const now = Number(options.now || Date.now());
    const windowMs = Math.max(1, Number(options.windowMs ?? parseDuration(options.window ?? '1m')) || 60_000);
    const limit = Math.max(1, Number(options.limit) || 60);
    const member = `${now}:${randomUUID()}`;
    const result = await this.client.scripts.call('rawnode:rate:sliding', [this._key('rate', name)], [now, windowMs, limit, member]);
    const allowed = Number(result?.[0]) === 1;
    const count = Number(result?.[1] || 0);
    const resetAt = Number(result?.[2] || (now + windowMs));
    return { allowed, count, remaining: Math.max(0, limit - count), limit, resetAt, retryAfterMs: allowed ? 0 : Math.max(0, resetAt - now) };
  }

  async idempotent(name, ttlMs, fn) {
    const key = this._key('idempotency', name);
    const token = randomUUID();
    const acquired = await this.client.sendCommand(['SET', key, token, 'PX', Math.max(1, Number(ttlMs) || 60_000), 'NX']);
    if (!acquired) return { executed: false, duplicate: true };
    try { return { executed: true, duplicate: false, value: await fn() }; }
    catch (error) { await this.client.sendCommand(['DEL', key]).catch(() => {}); throw error; }
  }

  _defineScripts() {
    const scripts = this.client.scripts;
    if (!scripts?.has?.('rawnode:lock:acquire')) scripts?.define?.('rawnode:lock:acquire', ACQUIRE_LOCK, { keys: 2, version: '1' });
    if (!scripts?.has?.('rawnode:lock:release')) scripts?.define?.('rawnode:lock:release', RELEASE_LOCK, { keys: 1, version: '1' });
    if (!scripts?.has?.('rawnode:lock:extend')) scripts?.define?.('rawnode:lock:extend', EXTEND_LOCK, { keys: 1, version: '1' });
    if (!scripts?.has?.('rawnode:rate:sliding')) scripts?.define?.('rawnode:rate:sliding', SLIDING_WINDOW, { keys: 1, version: '1' });
  }

  _key(kind, name) { return `${this.prefix}:${kind}:{${name}}`; }
  _lockKey(name) { return this._key('lock', name); }
  _fenceKey(name) { return this._key('fence', name); }
}

function parseDuration(value) {
  if (typeof value === 'number') return value;
  const match = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?\s*$/i.exec(String(value || ''));
  if (!match) return 0;
  const amount = Number(match[1]);
  const unit = (match[2] || 'ms').toLowerCase();
  return amount * ({ ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit] || 1);
}
