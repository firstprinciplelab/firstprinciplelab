'use strict';

import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseDurationMs } from '../support/duration.js';
import { CacheError, CacheOperationAbortedError } from '../errors.js';

function token() { return randomBytes(16).toString('hex'); }
function commandOk(value) { return value === 'OK' || value === true || value === 1 || value === '1'; }
function text(value) { return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? ''); }

export class CacheLockTimeoutError extends CacheError {
  constructor(key, options = {}) {
    super(`Timed out waiting for cache lock [${key}].`, { ...options, name: 'CacheLockTimeoutError', code: 'CACHE_LOCK_TIMEOUT', retryable: true, details: { ...(options.details || {}), key } });
  }
}

export class CacheLockLostError extends CacheError {
  constructor(key, options = {}) {
    super(`Cache lock [${key}] was lost before the protected operation completed.`, { ...options, name: 'CacheLockLostError', code: 'CACHE_LOCK_LOST', retryable: true, details: { ...(options.details || {}), key } });
  }
}

class BaseCacheLease extends EventEmitter {
  constructor(key, ttl, options = {}) {
    super();
    this.key = String(key);
    this.ttlMs = Math.max(1, parseDurationMs(ttl, 10_000, { numberUnit: options.numberUnit || 'ms' }));
    this.retryMs = Math.max(1, parseDurationMs(options.retryMs ?? '25ms', 25, { numberUnit: 'ms' }));
    this.owner = options.owner || token();
    this.acquired = false;
    this.lost = false;
    this.fencingToken = null;
    this.autoRenew = options.autoRenew === true;
    this.renewEveryMs = Math.max(10, parseDurationMs(options.renewEveryMs ?? Math.floor(this.ttlMs / 3), Math.floor(this.ttlMs / 3), { numberUnit: 'ms' }));
    this.maxWaiters = Math.max(1, Number(options.maxWaiters) || 10_000);
    this.waiters = 0;
    this.signal = options.signal || null;
    this._renewTimer = null;
  }

  _throwIfAborted(signal = this.signal) {
    if (!signal?.aborted) return;
    if (signal.reason instanceof Error) throw signal.reason;
    throw new CacheOperationAbortedError(`Waiting for cache lock [${this.key}] was aborted.`, { details: { key: this.key, reason: signal.reason ?? null } });
  }

  _startRenewal() {
    if (!this.autoRenew || !this.acquired || this._renewTimer) return;
    const renew = async () => {
      this._renewTimer = null;
      if (!this.acquired) return;
      try {
        const ok = await this.extend();
        if (!ok) this._markLost();
      } catch (error) {
        this._markLost(error);
      }
      if (this.acquired && !this.lost) {
        this._renewTimer = setTimeout(renew, this.renewEveryMs);
        this._renewTimer.unref?.();
      }
    };
    this._renewTimer = setTimeout(renew, this.renewEveryMs);
    this._renewTimer.unref?.();
  }

  _stopRenewal() { if (this._renewTimer) clearTimeout(this._renewTimer); this._renewTimer = null; }
  _markLost(error = null) { if (this.lost) return; this.lost = true; this.acquired = false; this._stopRenewal(); this.emit('lost', error || new CacheLockLostError(this.key)); }
  assertOwned() { if (!this.acquired || this.lost) throw new CacheLockLostError(this.key); return true; }

  async block(wait = '250ms', fn = null, options = {}) {
    const signal = options.signal || this.signal;
    const waitMs = Math.max(0, parseDurationMs(wait, 250, { numberUnit: 'ms' }));
    const deadline = Date.now() + waitMs;
    if (this.waiters >= this.maxWaiters) throw new CacheLockTimeoutError(this.key, { code: 'CACHE_LOCK_WAITER_LIMIT' });
    this.waiters++;
    try {
      while (Date.now() <= deadline) {
        this._throwIfAborted(signal);
        if (await this.acquire()) {
          if (typeof fn !== 'function') return true;
          try {
            const result = await fn(this);
            if (options.assertOwned !== false) this.assertOwned();
            return result;
          } finally { await this.release(); }
        }
        const remaining = deadline - Date.now();
        if (remaining <= 0) break;
        await sleep(Math.min(this.retryMs + Math.floor(Math.random() * Math.max(1, this.retryMs / 4)), remaining), undefined, { signal }).catch((error) => { throw error; });
      }
    } finally { this.waiters--; }
    throw new CacheLockTimeoutError(this.key, { details: { waitMs } });
  }

  run(fn, options = {}) { return this.block(options.wait || options.block || '250ms', fn, options); }
  async [Symbol.asyncDispose]() { await this.release(); }
}

/** Redis distributed lease with atomic ownership, renewal and fencing token. */
export class RedisCacheLock extends BaseCacheLease {
  constructor(redis, key, ttl = '10s', options = {}) {
    if (!redis || typeof redis.sendCommand !== 'function') throw new TypeError('RedisCacheLock requires a RawNodeRedis-like client with sendCommand().');
    super(key, ttl, options);
    this.redis = redis;
    this.strictAtomic = options.strictAtomic === true;
    this.fenceKey = options.fenceKey || `${this.key}:fence`;
  }

  async acquire(ttl = null) {
    this._throwIfAborted();
    const ttlMs = ttl == null ? this.ttlMs : Math.max(1, parseDurationMs(ttl, this.ttlMs, { numberUnit: 'ms' }));
    const script = "if redis.call('SET', KEYS[1], ARGV[1], 'NX', 'PX', ARGV[2]) then return redis.call('INCR', KEYS[2]) else return 0 end";
    try {
      const result = await this.redis.sendCommand(['EVAL', script, 2, this.key, this.fenceKey, this.owner, ttlMs]);
      const fence = Number(result);
      this.acquired = Number.isFinite(fence) && fence > 0;
      if (this.acquired) { this.fencingToken = fence; this.lost = false; this._startRenewal(); }
      return this.acquired;
    } catch (error) {
      if (this.strictAtomic) throw error;
      const result = await this.redis.sendCommand(['SET', this.key, this.owner, 'NX', 'PX', ttlMs]);
      this.acquired = commandOk(result);
      if (this.acquired) { this.fencingToken = null; this.lost = false; this._startRenewal(); }
      return this.acquired;
    }
  }

  async release() {
    this._stopRenewal();
    if (!this.acquired && !this.lost) return false;
    const script = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end";
    try {
      const result = await this.redis.sendCommand(['EVAL', script, 1, this.key, this.owner]);
      const released = Number(result) === 1;
      this.acquired = false;
      if (!released) this.lost = true;
      return released;
    } catch (error) {
      if (this.strictAtomic) throw error;
      try {
        const current = await this.redis.sendCommand(['GET', this.key]);
        if (text(current) === this.owner) {
          await this.redis.sendCommand(['DEL', this.key]);
          this.acquired = false;
          return true;
        }
      } catch {}
      this._markLost(error);
      return false;
    }
  }

  async extend(ttl = null) {
    if (!this.acquired) return false;
    const ttlMs = ttl == null ? this.ttlMs : Math.max(1, parseDurationMs(ttl, this.ttlMs, { numberUnit: 'ms' }));
    const script = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('PEXPIRE', KEYS[1], ARGV[2]) else return 0 end";
    const result = await this.redis.sendCommand(['EVAL', script, 1, this.key, this.owner, ttlMs]);
    const extended = Number(result) === 1;
    if (!extended) this._markLost();
    return extended;
  }

  /** V1-compatible own prototype method; delegates to the lease implementation. */
  async block(wait = '250ms', fn = null, options = {}) {
    return super.block(wait, fn, options);
  }

  async remainingMs() {
    if (!this.acquired) return -2;
    const value = await this.redis.sendCommand(['PTTL', this.key]);
    return Number(value);
  }
}

/** Process-local lease with the same public contract and fencing semantics. */
export class LocalCacheLock extends BaseCacheLease {
  static locks = new Map();
  static fences = new Map();

  constructor(key, ttl = '10s', options = {}) { super(key, ttl, { retryMs: '10ms', ...options }); }

  static prune(now = Date.now(), limit = 1_000) {
    let removed = 0;
    for (const [key, entry] of this.locks) {
      if (entry.expiresAt <= now) { this.locks.delete(key); removed++; }
      if (removed >= limit) break;
    }
    return removed;
  }

  async acquire(ttl = null) {
    this._throwIfAborted();
    const now = Date.now();
    const current = LocalCacheLock.locks.get(this.key);
    if (current && current.expiresAt > now && current.owner !== this.owner) return false;
    const ttlMs = ttl == null ? this.ttlMs : Math.max(1, parseDurationMs(ttl, this.ttlMs, { numberUnit: 'ms' }));
    const fence = (LocalCacheLock.fences.get(this.key) || 0) + 1;
    LocalCacheLock.fences.set(this.key, fence);
    LocalCacheLock.locks.set(this.key, { owner: this.owner, expiresAt: now + ttlMs, fence });
    this.fencingToken = fence;
    this.acquired = true;
    this.lost = false;
    this._startRenewal();
    if (LocalCacheLock.locks.size > 100_000) LocalCacheLock.prune(now);
    return true;
  }

  async release() {
    this._stopRenewal();
    const current = LocalCacheLock.locks.get(this.key);
    if (current?.owner === this.owner) {
      LocalCacheLock.locks.delete(this.key);
      this.acquired = false;
      return true;
    }
    if (this.acquired) this._markLost();
    return false;
  }

  async extend(ttl = null) {
    if (!this.acquired) return false;
    const current = LocalCacheLock.locks.get(this.key);
    if (current?.owner !== this.owner) { this._markLost(); return false; }
    const ttlMs = ttl == null ? this.ttlMs : Math.max(1, parseDurationMs(ttl, this.ttlMs, { numberUnit: 'ms' }));
    current.expiresAt = Date.now() + ttlMs;
    return true;
  }

  /** V1-compatible own prototype method; delegates to the lease implementation. */
  async block(wait = '250ms', fn = null, options = {}) {
    return super.block(wait, fn, options);
  }

  async remainingMs() {
    const current = LocalCacheLock.locks.get(this.key);
    if (!current) return -2;
    return Math.max(0, current.expiresAt - Date.now());
  }
}

export const CacheLease = RedisCacheLock;
