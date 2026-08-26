'use strict';

import { safeClone } from '../support/utilities.mjs';

function method(client, ...names) {
  for (const name of names) {
    if (typeof client?.[name] === 'function') return client[name].bind(client);
  }
  return null;
}

function parse(value) {
  if (value == null) return null;
  try {
    return JSON.parse(Buffer.isBuffer(value) ? value.toString('utf8') : String(value));
  } catch {
    return null;
  }
}

function storable(value) {
  return JSON.parse(JSON.stringify(safeClone(value), (_key, item) => {
    if (item instanceof Date) return item.toISOString();
    if (typeof item === 'bigint') return String(item);
    if (item instanceof Error) {
      return {
        name: item.name,
        message: item.message,
        code: item.code || null,
        retryable: item.retryable === true,
        ambiguous: item.ambiguous === true,
      };
    }
    return item;
  }));
}

const COMPLETE_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if not current then return 0 end
local decoded = cjson.decode(current)
if decoded.state ~= 'pending' or decoded.owner ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3])
return 1`;

const OWNER_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if not current then return 0 end
local decoded = cjson.decode(current)
if decoded.state ~= 'pending' or decoded.owner ~= ARGV[1] then return 0 end
if ARGV[2] == 'DEL' then return redis.call('DEL', KEYS[1]) end
if ARGV[2] == 'PEXPIRE' then return redis.call('PEXPIRE', KEYS[1], ARGV[3]) end
return 0`;

export class RedisIdempotencyStore {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('RedisIdempotencyStore requires a Redis client');
    this.client = client;
    this.prefix = options.prefix || 'rawnode:phone:idempotency:';
    this.ttlMs = Math.max(1_000, Number(options.ttlMs || 24 * 60 * 60 * 1000));
    this.leaseMs = Math.max(1_000, Number(options.leaseMs || 120_000));
    this.maxValueBytes = Math.max(1_024, Number(options.maxValueBytes || 2 * 1024 * 1024));
  }

  key(key) {
    return `${this.prefix}${String(key)}`;
  }

  async get(key) {
    return this._getRaw(this.key(key));
  }

  async inspect(key) {
    return this.get(key);
  }

  async set(key, entry, ttlMs = this.ttlMs) {
    const duration = Math.max(1_000, Number(ttlMs || this.ttlMs));
    const record = entry?.state
      ? storable(entry)
      : {
          state: 'fulfilled',
          value: storable(entry),
          completedAt: Date.now(),
          expiresAt: Date.now() + duration,
        };
    record.expiresAt ||= Date.now() + duration;
    const encoded = JSON.stringify(record);
    this._assertSize(encoded);
    await this._setRaw(this.key(key), encoded, duration);
    return entry;
  }

  async begin(key, owner, leaseMs = this.leaseMs) {
    const duration = Math.max(1_000, Number(leaseMs || this.leaseMs));
    const now = Date.now();
    const record = {
      state: 'pending',
      owner: String(owner),
      startedAt: now,
      expiresAt: now + duration,
    };
    const set = method(this.client, 'set');
    if (!set) throw new TypeError('Redis client does not expose SET');

    let result;
    try {
      result = await set(this.key(key), JSON.stringify(record), 'NX', 'PX', duration);
    } catch {
      result = await set(this.key(key), JSON.stringify(record), { NX: true, PX: duration });
    }

    return result === 'OK' || result === true
      ? { acquired: true, record }
      : { acquired: false, record: await this.get(key) };
  }

  async complete(key, owner, value, ttlMs = this.ttlMs) {
    const duration = Math.max(1_000, Number(ttlMs || this.ttlMs));
    const record = {
      state: 'fulfilled',
      value: storable(value),
      completedAt: Date.now(),
      expiresAt: Date.now() + duration,
    };
    const encoded = JSON.stringify(record);
    this._assertSize(encoded);
    return Number(await this._eval(
      COMPLETE_SCRIPT,
      [this.key(key)],
      [String(owner), encoded, String(duration)],
    )) === 1;
  }

  async extend(key, owner, leaseMs = this.leaseMs) {
    const duration = Math.max(1_000, Number(leaseMs || this.leaseMs));
    return Number(await this._eval(
      OWNER_SCRIPT,
      [this.key(key)],
      [String(owner), 'PEXPIRE', String(duration)],
    )) === 1;
  }

  async release(key, owner) {
    return Number(await this._eval(
      OWNER_SCRIPT,
      [this.key(key)],
      [String(owner), 'DEL', '0'],
    )) === 1;
  }

  async delete(key) {
    return this._deleteRaw(this.key(key));
  }

  async _getRaw(redisKey) {
    const get = method(this.client, 'get');
    if (!get) throw new TypeError('Redis client does not expose GET');
    return parse(await get(redisKey));
  }

  async _setRaw(redisKey, value, ttlMs) {
    const set = method(this.client, 'set');
    if (!set) throw new TypeError('Redis client does not expose SET');
    try {
      return await set(redisKey, value, 'PX', ttlMs);
    } catch {
      return set(redisKey, value, { PX: ttlMs });
    }
  }

  async _deleteRaw(redisKey) {
    const del = method(this.client, 'del', 'unlink');
    return del ? Number(await del(redisKey)) > 0 : false;
  }

  async _eval(script, keys, args) {
    const evaluate = method(this.client, 'eval');
    if (evaluate) {
      try {
        return await evaluate(script, keys.length, ...keys, ...args);
      } catch (firstError) {
        try {
          return await evaluate(script, { keys, arguments: args });
        } catch {
          throw firstError;
        }
      }
    }

    const send = method(this.client, 'sendCommand', 'command');
    if (send) return send(['EVAL', script, String(keys.length), ...keys, ...args]);

    // Compatibility fallback for very small custom clients. RawNode Redis
    // exposes EVAL, so production operation remains atomic.
    const current = await this._getRaw(keys[0]);
    if (current?.state !== 'pending' || current.owner !== args[0]) return 0;
    if (script === COMPLETE_SCRIPT) {
      await this._setRaw(keys[0], args[1], Number(args[2]));
      return 1;
    }
    if (args[1] === 'DEL') return (await this._deleteRaw(keys[0])) ? 1 : 0;
    if (args[1] === 'PEXPIRE') {
      const expire = method(this.client, 'pexpire', 'pExpire');
      return expire ? Number(await expire(keys[0], Number(args[2]))) : 0;
    }
    return 0;
  }

  _assertSize(value) {
    if (Buffer.byteLength(value) > this.maxValueBytes) {
      throw Object.assign(
        new Error(`Idempotency result exceeds ${this.maxValueBytes} bytes`),
        { code: 'PHONE_IDEMPOTENCY_VALUE_TOO_LARGE' },
      );
    }
  }

  snapshot() {
    return {
      type: 'redis',
      prefix: this.prefix,
      ttlMs: this.ttlMs,
      leaseMs: this.leaseMs,
      maxValueBytes: this.maxValueBytes,
    };
  }

  async close() {}
}

export default RedisIdempotencyStore;
