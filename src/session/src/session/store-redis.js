'use strict';

// src/session/store-redis.js
// Redis adapter with Lua-atomic versioning/CAS, bounded locks, and explicit ownership.

import { randomBytes } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { makeSessionRecord, normalizeRecord, conflictResult, throwConflict } from './store-contract.js';
import { defineStoreCapabilities } from './store-capabilities.js';
import { KeyedMutex } from './keyed-mutex.js';
import { SessionRecordCorruptionError, SessionBackpressureError } from './errors.js';

const WRITE_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
local actual = 0
local createdAt = tonumber(ARGV[3])
if raw then
  local ok, current = pcall(cjson.decode, raw)
  if ok and current then
    actual = tonumber(current.version) or 0
    createdAt = tonumber(current.createdAt) or createdAt
  end
end
local record = cjson.decode(ARGV[1])
record.version = actual + 1
record.createdAt = createdAt
record.updatedAt = tonumber(ARGV[3])
local ttl = tonumber(ARGV[2]) or 0
if ttl > 0 then record.expiresAt = tonumber(ARGV[3]) + ttl end
local encoded = cjson.encode(record)
if ttl > 0 then redis.call('PSETEX', KEYS[1], ttl, encoded) else redis.call('SET', KEYS[1], encoded) end
return {1, actual + 1}
`;

const CAS_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
local actual = 0
local createdAt = tonumber(ARGV[4])
if raw then
  local ok, current = pcall(cjson.decode, raw)
  if ok and current then
    actual = tonumber(current.version) or 0
    createdAt = tonumber(current.createdAt) or createdAt
  end
end
local expected = tonumber(ARGV[1]) or 0
if actual ~= expected then return {0, actual} end
local record = cjson.decode(ARGV[2])
record.version = actual + 1
record.createdAt = createdAt
record.updatedAt = tonumber(ARGV[4])
local ttl = tonumber(ARGV[3]) or 0
if ttl > 0 then record.expiresAt = tonumber(ARGV[4]) + ttl end
local encoded = cjson.encode(record)
if ttl > 0 then redis.call('PSETEX', KEYS[1], ttl, encoded) else redis.call('SET', KEYS[1], encoded) end
return {1, actual + 1}
`;

const ROTATE_SCRIPT = `
local raw = nil
local actual = 0
if KEYS[1] ~= '' then raw = redis.call('GET', KEYS[1]) end
if raw then
  local ok, current = pcall(cjson.decode, raw)
  if ok and current then actual = tonumber(current.version) or 0 end
end
local expected = tonumber(ARGV[1])
if expected and expected >= 0 and actual ~= expected then return {0, actual} end
local record = cjson.decode(ARGV[2])
record.version = 1
record.createdAt = tonumber(ARGV[4])
record.updatedAt = tonumber(ARGV[4])
local ttl = tonumber(ARGV[3]) or 0
if ttl > 0 then record.expiresAt = tonumber(ARGV[4]) + ttl end
local encoded = cjson.encode(record)
if ttl > 0 then redis.call('PSETEX', KEYS[2], ttl, encoded) else redis.call('SET', KEYS[2], encoded) end
if KEYS[1] ~= '' and KEYS[1] ~= KEYS[2] then redis.call('DEL', KEYS[1]) end
return {1, 1}
`;

const UNLOCK_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0
`;

export class RedisStore {
  constructor(clientOrOptions = {}, maybeOptions = undefined) {
    const options = clientOrOptions?.client ? clientOrOptions : { ...(maybeOptions || {}), client: clientOrOptions };
    if (!options.client) throw new TypeError('RedisStore: client is required');
    this.client = options.client;
    this.prefix = typeof options.prefix === 'string' ? options.prefix : 'sess:';
    this.lockPrefix = options.lockPrefix || `${this.prefix}lock:`;
    this.name = options.name || 'redis';
    this.serializer = options.serializer || JSON;
    this.ownsClient = options.owned === true || options.ownsClient === true;
    this.corruptionPolicy = options.corruptionPolicy || 'miss';
    this.lockRetryMs = Math.max(1, Number(options.lockRetryMs) || 25);
    this._fallbackMutex = new KeyedMutex({ name: `${this.name}:fallback`, maxKeys: options.maxLockKeys || 100_000 });
    this._hasEval = !!(this.client?.scripts?.eval || this.client?.eval || this.client?.sendCommand);
    this._stats = {
      gets: 0, hits: 0, misses: 0, sets: 0, destroys: 0, touches: 0, conflicts: 0,
      parseErrors: 0, evals: 0, locks: 0, lockTimeouts: 0, rotations: 0, createdAt: Date.now(),
    };
    defineStoreCapabilities(this, {
      ttl: true,
      touch: true,
      atomicCompareAndSwap: this._hasEval,
      atomicRotate: this._hasEval && options.cluster !== true,
      distributedLock: true,
      durable: true,
      shared: true,
      ownsClient: this.ownsClient,
      consistencyScope: this._hasEval ? 'distributed' : 'process',
    });
  }

  _key(id) { return `${this.prefix}${id}`; }
  _lockKey(id) { return `${this.lockPrefix}${id}`; }
  _encode(value) { return this.serializer.stringify ? this.serializer.stringify(value) : JSON.stringify(value); }
  _decode(value) {
    const text = Buffer.isBuffer(value) || value instanceof Uint8Array ? Buffer.from(value).toString('utf8') : String(value);
    return this.serializer.parse ? this.serializer.parse(text) : JSON.parse(text);
  }

  async _eval(script, keys = [], args = []) {
    this._stats.evals++;
    if (this.client?.scripts && typeof this.client.scripts.eval === 'function') return this.client.scripts.eval(script, keys, args);
    if (typeof this.client.eval === 'function') {
      try { return await this.client.eval(script, keys, args); }
      catch (first) {
        try { return await this.client.eval(script, keys.length, ...keys, ...args); }
        catch { throw first; }
      }
    }
    if (typeof this.client.sendCommand === 'function') return this.client.sendCommand(['EVAL', script, keys.length, ...keys, ...args]);
    throw new TypeError('Redis client does not support EVAL.');
  }

  async get(id) { const record = await this.getWithMeta(id); return record ? record.data : null; }

  async getWithMeta(id) {
    this._stats.gets++;
    const raw = await this.client.get(this._key(id));
    if (raw == null) { this._stats.misses++; return null; }
    try {
      const record = normalizeRecord(this._decode(raw));
      this._stats.hits++;
      return record;
    } catch (cause) {
      this._stats.parseErrors++;
      if (this.corruptionPolicy === 'delete') await this.destroy(id).catch(() => {});
      if (this.corruptionPolicy === 'throw') throw new SessionRecordCorruptionError('Redis session record could not be decoded.', { cause, store: this.name });
      this._stats.misses++;
      return null;
    }
  }

  _record(data, ttlMs, options = {}) {
    return makeSessionRecord(data, {
      version: 0,
      expiresAt: ttlMs ? Date.now() + Number(ttlMs) : null,
      absoluteExpiresAt: options.absoluteExpiresAt,
      internal: options.internal,
      meta: options.meta,
      formatVersion: options.formatVersion,
    });
  }

  async set(id, data, ttlMs, options = {}) {
    if (this._hasEval) {
      const now = Date.now();
      const reply = await this._eval(WRITE_SCRIPT, [this._key(id)], [this._encode(this._record(data, ttlMs, options)), String(Number(ttlMs) || 0), String(now)]);
      const version = numberAt(reply, 1, 1);
      this._stats.sets++;
      return { ok: true, version };
    }
    return this._fallbackMutex.run(id, async () => {
      const current = await this.getWithMeta(id);
      const version = Number.isFinite(Number(options.version)) ? Number(options.version) : (current?.version || 0) + 1;
      const record = makeSessionRecord(data, { ...options, version, createdAt: current?.createdAt, expiresAt: ttlMs ? Date.now() + Number(ttlMs) : null });
      await this._setRaw(this._key(id), this._encode(record), ttlMs);
      this._stats.sets++;
      return { ok: true, version };
    }, options);
  }

  async compareAndSwap(id, data, ttlMs, expectedVersion, options = {}) {
    const expected = Number(expectedVersion || 0);
    if (this._hasEval) {
      const now = Date.now();
      const reply = await this._eval(CAS_SCRIPT, [this._key(id)], [String(expected), this._encode(this._record(data, ttlMs, options)), String(Number(ttlMs) || 0), String(now)]);
      const ok = numberAt(reply, 0, 0) === 1;
      const actual = numberAt(reply, 1, 0);
      if (!ok) {
        this._stats.conflicts++;
        if (options.throwOnConflict) throwConflict(id, expected, actual, { store: this.name });
        return conflictResult(expected, actual);
      }
      this._stats.sets++;
      return { ok: true, version: actual };
    }
    return this._fallbackMutex.run(id, async () => {
      const current = await this.getWithMeta(id);
      const actual = current?.version || 0;
      if (actual !== expected) {
        this._stats.conflicts++;
        if (options.throwOnConflict) throwConflict(id, expected, actual, { store: this.name });
        return conflictResult(expected, actual);
      }
      const version = actual + 1;
      const record = makeSessionRecord(data, {
        ...options,
        version,
        createdAt: current?.createdAt,
        expiresAt: ttlMs ? Date.now() + Number(ttlMs) : null,
      });
      await this._setRaw(this._key(id), this._encode(record), ttlMs);
      this._stats.sets++;
      return { ok: true, version };
    }, options);
  }

  async rotate(oldId, newId, data, ttlMs, options = {}) {
    if (this._hasEval && options.cluster !== true) {
      try {
        const now = Date.now();
        const reply = await this._eval(ROTATE_SCRIPT, [oldId ? this._key(oldId) : '', this._key(newId)], [String(options.expectedVersion == null ? -1 : Number(options.expectedVersion)), this._encode(this._record(data, ttlMs, options)), String(Number(ttlMs) || 0), String(now)]);
        if (numberAt(reply, 0, 0) !== 1) return conflictResult(options.expectedVersion, numberAt(reply, 1, 0));
        this._stats.rotations++;
        return { ok: true, id: newId, oldId, version: 1, rotated: true };
      } catch (error) {
        if (!/CROSSSLOT/i.test(error?.message || '')) throw error;
      }
    }
    // Cluster-safe availability order: create new, then remove old.
    const created = await this.compareAndSwap(newId, data, ttlMs, 0, options);
    if (created?.conflict) return created;
    if (oldId && oldId !== newId) await this.destroy(oldId);
    this._stats.rotations++;
    return { ...created, id: newId, oldId, rotated: true, atomic: false };
  }

  async _setRaw(key, value, ttlMs) {
    if (!ttlMs) return this.client.set(key, value);
    try { return await this.client.set(key, value, 'PX', Number(ttlMs)); }
    catch {
      try { return await this.client.set(key, value, { PX: Number(ttlMs) }); }
      catch {
        await this.client.set(key, value);
        if (typeof this.client.pexpire === 'function') return this.client.pexpire(key, Number(ttlMs));
        return this.client.expire(key, Math.ceil(Number(ttlMs) / 1000));
      }
    }
  }

  async destroy(id) { const result = await this.client.del(this._key(id)); this._stats.destroys++; return Number(result) > 0; }

  async touch(id, ttlMs) {
    if (!ttlMs) return false;
    let result = 0;
    if (typeof this.client.pexpire === 'function') result = await this.client.pexpire(this._key(id), Number(ttlMs));
    else if (typeof this.client.expire === 'function') result = await this.client.expire(this._key(id), Math.ceil(Number(ttlMs) / 1000));
    else return false;
    this._stats.touches++;
    return Number(result) > 0 || result === true || String(result).toUpperCase() === 'OK';
  }

  async ttl(id) {
    if (typeof this.client.pttl === 'function') return Number(await this.client.pttl(this._key(id)));
    if (typeof this.client.ttl === 'function') return Number(await this.client.ttl(this._key(id))) * 1000;
    return null;
  }
  async has(id) { return typeof this.client.exists === 'function' ? Number(await this.client.exists(this._key(id))) > 0 : !!(await this.getWithMeta(id)); }

  async withLock(id, callback, options = {}) {
    const key = this._lockKey(id);
    const token = randomBytes(18).toString('base64url');
    const ttlMs = Math.max(1000, Number(options.ttlMs) || 15_000);
    const timeoutMs = Math.max(0, Number(options.timeoutMs) || 5_000);
    const deadline = Date.now() + timeoutMs;
    while (true) {
      let acquired = false;
      try {
        const result = await this.client.set(key, token, 'NX', 'PX', ttlMs);
        acquired = result === 'OK' || result === true || result === 1;
      } catch {
        const result = await this.client.set(key, token, { NX: true, PX: ttlMs });
        acquired = result === 'OK' || result === true || result === 1;
      }
      if (acquired) break;
      if (timeoutMs === 0 || Date.now() >= deadline) {
        this._stats.lockTimeouts++;
        throw new SessionBackpressureError('Timed out waiting for distributed session lock.', { code: 'SESSION_LOCK_TIMEOUT', details: { id, timeoutMs } });
      }
      await sleep(Math.min(this.lockRetryMs, Math.max(1, deadline - Date.now())), options.signal);
    }
    this._stats.locks++;
    try { return await callback(); }
    finally { try { await this._eval(UNLOCK_SCRIPT, [key], [token]); } catch {} }
  }

  stats() { return { ...this._stats, ownsClient: this.ownsClient, eval: this._hasEval, uptimeMs: Date.now() - this._stats.createdAt }; }
  async health() {
    try { if (typeof this.client.ping === 'function') await this.client.ping(); return { ok: true, driver: this.name, stats: this.stats() }; }
    catch (error) { return { ok: false, driver: this.name, error: error?.message || String(error), stats: this.stats() }; }
  }
  async close() {
    if (!this.ownsClient) return;
    if (typeof this.client.quit === 'function') await this.client.quit();
    else if (typeof this.client.close === 'function') await this.client.close();
    else if (typeof this.client.disconnect === 'function') await this.client.disconnect();
  }
}

function numberAt(reply, index, fallback) {
  const value = Array.isArray(reply) ? reply[index] : reply?.[index];
  const number = Number(Buffer.isBuffer(value) ? value.toString('utf8') : value);
  return Number.isFinite(number) ? number : fallback;
}
function sleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(signal.reason || new Error('Aborted'));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms); timer.unref?.();
    signal?.addEventListener?.('abort', () => { clearTimeout(timer); reject(signal.reason || new Error('Aborted')); }, { once: true });
  });
}
export default RedisStore;
