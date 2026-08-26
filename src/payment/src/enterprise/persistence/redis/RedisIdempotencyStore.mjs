'use strict';

import { IdempotencyConflictError } from '../../errors/PaymentError.mjs';
import { sleep } from '../../support/stable.mjs';

const COMPLETE_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then return -1 end
local record = cjson.decode(raw)
if record.requestHash ~= ARGV[1] then return -2 end
if record.status ~= 'in_progress' then return -3 end
if ARGV[2] ~= '' and type(record.owner) == 'string' and record.owner ~= ARGV[2] then return -4 end
record.status = 'completed'
record.value = cjson.decode(ARGV[3])
record.updatedAt = tonumber(ARGV[4])
record.expiresAt = tonumber(ARGV[4]) + tonumber(ARGV[5])
redis.call('SET', KEYS[1], cjson.encode(record), 'PX', ARGV[5])
return 1
`;

const FAIL_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 0 end
local record = cjson.decode(raw)
if record.requestHash ~= ARGV[1] then return -2 end
if record.status ~= 'in_progress' then return 0 end
if ARGV[2] ~= '' and type(record.owner) == 'string' and record.owner ~= ARGV[2] then return -4 end
return redis.call('DEL', KEYS[1])
`;

export class RedisIdempotencyStore {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('RedisIdempotencyStore requires a Redis client.');
    this.client = client;
    this.pollMs = Math.max(5, Number(options.pollMs || 25));
    this.requireAtomicCompletion = options.requireAtomicCompletion !== false;
  }

  async reserve(key, requestHash, ttlMs, metadata = {}) {
    const now = Date.now();
    const record = {
      key,
      requestHash,
      owner: metadata.owner || null,
      status: 'in_progress',
      createdAt: now,
      updatedAt: now,
      expiresAt: now + ttlMs,
    };
    const acquired = await this.#setNx(key, encode(record), ttlMs);
    if (acquired) return { status: 'reserved', record };
    const existing = await this.get(key);
    if (!existing) return this.reserve(key, requestHash, ttlMs, metadata);
    if (existing.requestHash !== requestHash) throw new IdempotencyConflictError(undefined, { details: { key } });
    if (existing.status === 'completed') return { status: 'completed', value: existing.value, record: existing };
    return { status: 'in_progress', record: existing };
  }

  async complete(key, requestHash, value, ttlMs, metadata = {}) {
    const owner = metadata.owner || '';
    const now = Date.now();
    const encodedValue = encode(value ?? null);

    try {
      const result = Number(await evalScript(this.client, COMPLETE_SCRIPT, [key], [
        requestHash,
        owner,
        encodedValue,
        String(now),
        String(ttlMs),
      ]));
      if (result === 1) return this.get(key);
      throw ownershipError(result, key);
    } catch (error) {
      if (error?.code !== 'PAYMENT_REDIS_EVAL_UNAVAILABLE' || this.requireAtomicCompletion) throw error;
    }

    // Compatibility fallback for minimal Redis clients. Enterprise deployments
    // should expose EVAL so completion remains an atomic compare-and-set.
    const existing = await this.get(key);
    this.#assertOwnership(existing, key, requestHash, owner);
    const record = { ...existing, status: 'completed', value, updatedAt: now, expiresAt: now + ttlMs };
    await this.#set(key, encode(record), ttlMs);
    return record;
  }

  async fail(key, requestHash, _error, metadata = {}) {
    const owner = metadata.owner || '';
    try {
      const result = Number(await evalScript(this.client, FAIL_SCRIPT, [key], [requestHash, owner]));
      if (result >= 0) return result > 0;
      throw ownershipError(result, key);
    } catch (error) {
      if (error?.code !== 'PAYMENT_REDIS_EVAL_UNAVAILABLE' || this.requireAtomicCompletion) throw error;
    }

    const existing = await this.get(key);
    if (!existing) return false;
    this.#assertOwnership(existing, key, requestHash, owner);
    await this.delete(key);
    return true;
  }

  async wait(key, requestHash, timeoutMs = 60_000, signal) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const record = await this.get(key);
      if (!record) return undefined;
      if (record.requestHash !== requestHash) throw new IdempotencyConflictError(undefined, { details: { key } });
      if (record.status === 'completed') return record.value;
      await sleep(this.pollMs, signal);
    }
    return undefined;
  }

  async get(key) {
    const value = await call(this.client, ['GET', key]);
    if (value == null) return null;
    try { return decode(Buffer.isBuffer(value) ? value.toString('utf8') : String(value)); }
    catch { return null; }
  }
  async delete(key) { return call(this.client, ['DEL', key]); }
  async health() {
    try {
      await call(this.client, ['PING']);
      return { ok: true, status: 'healthy', driver: 'redis', atomicCompletion: hasEval(this.client) };
    } catch (error) {
      return { ok: false, status: 'unhealthy', driver: 'redis', atomicCompletion: hasEval(this.client), error: error?.message || String(error) };
    }
  }
  snapshot() { return { driver: 'redis', atomicCompletion: hasEval(this.client), requireAtomicCompletion: this.requireAtomicCompletion }; }

  #assertOwnership(existing, key, requestHash, owner) {
    if (!existing || existing.requestHash !== requestHash || existing.status !== 'in_progress') {
      throw new IdempotencyConflictError('Idempotency reservation is missing or no longer owned.', { details: { key } });
    }
    if (owner && existing.owner && existing.owner !== owner) {
      throw new IdempotencyConflictError('Idempotency reservation is no longer owned by this executor.', { details: { key } });
    }
  }

  async #setNx(key, value, ttlMs) {
    if (typeof this.client.set === 'function') {
      try {
        const result = await this.client.set(key, value, { NX: true, PX: ttlMs });
        return result === 'OK' || result === true;
      } catch {}
    }
    const result = await call(this.client, ['SET', key, value, 'NX', 'PX', String(ttlMs)]);
    return result === 'OK' || result === true;
  }
  async #set(key, value, ttlMs) {
    if (typeof this.client.set === 'function') {
      try { return await this.client.set(key, value, { PX: ttlMs }); }
      catch {}
    }
    return call(this.client, ['SET', key, value, 'PX', String(ttlMs)]);
  }
}

function ownershipError(result, key) {
  const reason = result === -1
    ? 'missing'
    : result === -2
      ? 'request_hash_mismatch'
      : result === -3
        ? 'not_in_progress'
        : result === -4
          ? 'owner_mismatch'
          : 'unknown';
  return new IdempotencyConflictError('Idempotency reservation is missing or no longer owned.', {
    details: { key, reason },
  });
}

function hasEval(client) {
  return typeof client?.sendCommand === 'function'
    || typeof client?.command === 'function'
    || typeof client?.call === 'function'
    || typeof client?.eval === 'function';
}

async function evalScript(client, script, keys, args) {
  const command = ['EVAL', script, String(keys.length), ...keys, ...args];
  if (typeof client?.sendCommand === 'function') return client.sendCommand(command);
  if (typeof client?.command === 'function') return client.command(command);
  if (typeof client?.call === 'function') return client.call(...command);
  if (typeof client?.eval === 'function') return client.eval(script, keys.length, ...keys, ...args);
  const error = new TypeError('Redis client does not expose EVAL for atomic idempotency completion.');
  error.code = 'PAYMENT_REDIS_EVAL_UNAVAILABLE';
  throw error;
}

async function call(client, command) {
  const name = String(command[0]).toLowerCase();
  if (typeof client?.[name] === 'function') return client[name](...command.slice(1));
  if (typeof client?.sendCommand === 'function') return client.sendCommand(command);
  if (typeof client?.command === 'function') return client.command(command);
  if (typeof client?.call === 'function') return client.call(...command);
  throw new TypeError('Redis client does not expose a compatible command method.');
}

function encode(value) {
  return JSON.stringify(value, (_key, item) => typeof item === 'bigint'
    ? { __rawnodeBigInt: item.toString() }
    : item);
}

function decode(value) {
  return JSON.parse(value, (_key, item) => item
    && typeof item === 'object'
    && Object.keys(item).length === 1
    && typeof item.__rawnodeBigInt === 'string'
      ? BigInt(item.__rawnodeBigInt)
      : item);
}

export default RedisIdempotencyStore;
