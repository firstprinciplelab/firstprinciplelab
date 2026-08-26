'use strict';

const { serializeForStore } = require('../support/utilities.cjs');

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

class RedisIdempotencyStore {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('Redis idempotency store requires a Redis client.');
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

  async set(key, value, ttlMs = this.ttlMs) {
    const duration = Math.max(1_000, Number(ttlMs || this.ttlMs));
    const record = value?.state
      ? serializeForStore(value)
      : {
          state: 'fulfilled',
          value: serializeForStore(value),
          completedAt: Date.now(),
          expiresAt: Date.now() + duration,
        };
    record.expiresAt ||= Date.now() + duration;
    const encoded = JSON.stringify(record);
    this._assertSize(encoded);
    await this._setRaw(this.key(key), encoded, duration);
    return value;
  }

  async begin(key, owner, leaseMs = this.leaseMs) {
    const duration = Math.max(1_000, Number(leaseMs || this.leaseMs));
    const redisKey = this.key(key);
    const now = Date.now();
    const record = {
      state: 'pending',
      owner: String(owner),
      startedAt: now,
      expiresAt: now + duration,
    };
    const set = method(this.client, 'set');
    if (!set) throw new TypeError('Redis client does not expose SET.');

    let result;
    try {
      result = await set(redisKey, JSON.stringify(record), 'NX', 'PX', duration);
    } catch {
      result = await set(redisKey, JSON.stringify(record), { NX: true, PX: duration });
    }

    if (result === 'OK' || result === true) return { acquired: true, record };
    return { acquired: false, record: await this.get(key) };
  }

  async complete(key, owner, value, ttlMs = this.ttlMs) {
    const duration = Math.max(1_000, Number(ttlMs || this.ttlMs));
    const record = {
      state: 'fulfilled',
      value: serializeForStore(value),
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
    if (!get) throw new TypeError('Redis client does not expose GET.');
    return parse(await get(redisKey));
  }

  async _setRaw(redisKey, encoded, ttlMs) {
    const set = method(this.client, 'set');
    if (!set) throw new TypeError('Redis client does not expose SET.');
    try {
      return await set(redisKey, encoded, 'PX', ttlMs);
    } catch {
      return set(redisKey, encoded, { PX: ttlMs });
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
        return Number(await evaluate(script, keys.length, ...keys, ...args));
      } catch (firstError) {
        try {
          return Number(await evaluate(script, { keys, arguments: args }));
        } catch {
          throw firstError;
        }
      }
    }

    const send = method(this.client, 'sendCommand', 'command');
    if (send) {
      return Number(await send(['EVAL', script, String(keys.length), ...keys, ...args]));
    }

    // Compatibility fallback for small custom Redis clients. RawNode Redis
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

  _assertSize(encoded) {
    const size = Buffer.byteLength(encoded);
    if (size > this.maxValueBytes) {
      const error = new Error(`Idempotency result exceeds ${this.maxValueBytes} bytes.`);
      error.code = 'PHONE_IDEMPOTENCY_VALUE_TOO_LARGE';
      throw error;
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

module.exports = { RedisIdempotencyStore };
