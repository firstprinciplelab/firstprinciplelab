'use strict';

import { boundedInteger, deepFreeze } from '../support.js';

function command(client, args) {
  if (typeof client?.sendCommand === 'function') return client.sendCommand(args);
  if (typeof client?.command === 'function') return client.command(...args);
  throw new TypeError('RedisAtomicStore requires a RawNode Redis client exposing sendCommand().');
}

/** Distributed linearizable atomic store implemented with Redis Lua scripts. */
export class RedisAtomicStore {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('RedisAtomicStore requires a Redis client.');
    this.client = client;
    this.name = options.name || 'auth-redis-atomic';
    this.prefix = options.prefix || 'rawnode:auth:atomic:';
    this.maxValueBytes = boundedInteger(options.maxValueBytes, 1024 * 1024, 64);
    this.strict = options.strict !== false;
    this.closed = false;
    this.stats = { gets: 0, puts: 0, increments: 0, compares: 0, consumes: 0, conflicts: 0, errors: 0 };
  }

  key(key) { return `${this.prefix}${String(key)}`; }

  async get(key) {
    this._assertOpen();
    const raw = await command(this.client, ['GET', this.key(key)]);
    this.stats.gets++;
    return raw == null ? null : parseRecord(raw).value;
  }

  async put(key, value, options = {}) {
    this._assertOpen();
    this._assertValue(value);
    const redisKey = this.key(key);
    const script = [
      "local current=redis.call('GET',KEYS[1])",
      "if ARGV[1]=='1' and current then return {0,current} end",
      "local version=0; local oldttl=-1",
      "if current then oldttl=redis.call('PTTL',KEYS[1]); local ok,obj=pcall(cjson.decode,current); if ok and obj and obj.version then version=tonumber(obj.version) or 0 end end",
      "if tonumber(ARGV[2])>=0 and version~=tonumber(ARGV[2]) then return {0,current or ''} end",
      "local next=cjson.encode({value=cjson.decode(ARGV[3]),version=version+1})",
      "redis.call('SET',KEYS[1],next)",
      "if tonumber(ARGV[4])>0 then redis.call('PEXPIRE',KEYS[1],ARGV[4]); oldttl=tonumber(ARGV[4]) elseif oldttl>0 then redis.call('PEXPIRE',KEYS[1],oldttl) end",
      "return {1,next,redis.call('PTTL',KEYS[1])}",
    ].join(';');
    try {
      const result = await command(this.client, ['EVAL', script, '1', redisKey,
        options.ifAbsent === true ? '1' : '0',
        options.expectedVersion == null ? '-1' : String(Number(options.expectedVersion)),
        JSON.stringify(value),
        String(ttlFrom(options)),
      ]);
      const ok = Number(item(result, 0)) === 1;
      const record = parseRecord(item(result, 1) || null);
      this.stats[ok ? 'puts' : 'conflicts']++;
      return { ok, conflict: !ok, value: record?.value ?? null, version: record?.version || 0, ttlMs: Number(item(result, 2) || 0) };
    } catch (error) {
      this.stats.errors++;
      throw error;
    }
  }

  async delete(key) {
    this._assertOpen();
    return Number(await command(this.client, ['DEL', this.key(key)])) > 0;
  }

  async increment(key, amount = 1, options = {}) {
    this._assertOpen();
    const delta = Number(amount || 0);
    if (!Number.isFinite(delta)) throw new TypeError('Atomic increment must be finite.');
    const script = [
      "local current=redis.call('GET',KEYS[1])",
      "local value=0; local version=0; local ttl=-1",
      "if current then ttl=redis.call('PTTL',KEYS[1]); local ok,obj=pcall(cjson.decode,current); if ok and obj then value=tonumber(obj.value) or 0; version=tonumber(obj.version) or 0 end end",
      "value=value+tonumber(ARGV[1])",
      "local next=cjson.encode({value=value,version=version+1})",
      "redis.call('SET',KEYS[1],next)",
      "if ttl>0 then redis.call('PEXPIRE',KEYS[1],ttl) elseif tonumber(ARGV[2])>0 then redis.call('PEXPIRE',KEYS[1],ARGV[2]); ttl=tonumber(ARGV[2]) end",
      "return {tostring(value),tostring(version+1),tostring(ttl)}",
    ].join(';');
    const result = await command(this.client, ['EVAL', script, '1', this.key(key), String(delta), String(ttlFrom(options))]);
    this.stats.increments++;
    return { value: Number(item(result, 0)), version: Number(item(result, 1)), ttlMs: Number(item(result, 2) || 0) };
  }

  async compareExchange(key, expected, replacement, options = {}) {
    this._assertOpen();
    this._assertValue(replacement);
    const redisKey = this.key(key);
    const currentRaw = await command(this.client, ['GET', redisKey]);
    const current = currentRaw == null ? null : parseRecord(currentRaw).value;
    const matches = typeof options.compare === 'function'
      ? await options.compare(current, expected)
      : same(current, expected);
    this.stats.compares++;
    if (!matches) {
      this.stats.conflicts++;
      return { ok: false, conflict: true, value: current };
    }
    const replacementRaw = encodeRecord(replacement, (currentRaw == null ? 0 : parseRecord(currentRaw).version) + 1);
    const result = await casRaw(this.client, redisKey, rawText(currentRaw), replacementRaw, ttlFrom(options));
    const ok = Number(item(result, 0)) === 1;
    if (!ok) this.stats.conflicts++;
    return { ok, conflict: !ok, value: ok ? replacement : parseRecord(item(result, 1) || null)?.value ?? null, previous: current };
  }

  async consumeExpected(key, expected, options = {}) {
    this._assertOpen();
    const redisKey = this.key(key);
    const currentRaw = await command(this.client, ['GET', redisKey]);
    if (currentRaw == null) return { ok: false, reason: 'missing' };
    const record = parseRecord(currentRaw);
    const matches = typeof options.compare === 'function'
      ? await options.compare(record.value, expected)
      : same(record.value, expected);
    if (!matches) {
      this.stats.conflicts++;
      return { ok: false, reason: 'conflict', value: record.value, version: record.version };
    }
    const script = "local current=redis.call('GET',KEYS[1]); if not current then return {0,''}; end; if current~=ARGV[1] then return {0,current}; end; redis.call('DEL',KEYS[1]); return {1,current}";
    const result = await command(this.client, ['EVAL', script, '1', redisKey, rawText(currentRaw)]);
    const ok = Number(item(result, 0)) === 1;
    if (ok) this.stats.consumes++; else this.stats.conflicts++;
    const actual = parseRecord(item(result, 1) || null);
    return { ok, reason: ok ? null : 'conflict', value: actual?.value ?? null, version: actual?.version || 0 };
  }

  async consume(key, predicate = null, options = {}) {
    const current = await this.get(key);
    if (current == null) return { ok: false, reason: 'missing' };
    if (typeof predicate === 'function' && !(await predicate(current))) return { ok: false, reason: 'predicate', value: current };
    return await this.consumeExpected(key, current, options);
  }

  async fence(key) {
    this._assertOpen();
    return Number(await command(this.client, ['INCR', `${this.key(key)}:fence`]));
  }

  snapshot() {
    return deepFreeze({
      name: this.name,
      prefix: this.prefix,
      maxValueBytes: this.maxValueBytes,
      strict: this.strict,
      closed: this.closed,
      stats: { ...this.stats },
    });
  }

  async health() {
    try {
      await command(this.client, ['PING']);
      return { ok: !this.closed, atomic: true, linearizable: true, distributed: true, ...this.snapshot() };
    } catch (error) {
      return { ok: false, atomic: true, linearizable: true, distributed: true, ...this.snapshot(), error: error?.message || String(error) };
    }
  }

  async close() { this.closed = true; }

  _assertValue(value) {
    const bytes = Buffer.byteLength(JSON.stringify(value));
    if (bytes > this.maxValueBytes) throw Object.assign(new Error(`Atomic store value exceeds ${this.maxValueBytes} bytes.`), { code: 'AUTH_ATOMIC_VALUE_TOO_LARGE' });
  }
  _assertOpen() { if (this.closed) throw Object.assign(new Error('Atomic store is closed.'), { code: 'AUTH_ATOMIC_STORE_CLOSED' }); }
}

async function casRaw(client, key, expectedRaw, replacementRaw, ttlMs) {
  const script = "local current=redis.call('GET',KEYS[1]); if (current or '')~=ARGV[1] then return {0,current or ''}; end; redis.call('SET',KEYS[1],ARGV[2]); if tonumber(ARGV[3])>0 then redis.call('PEXPIRE',KEYS[1],ARGV[3]); end; return {1,ARGV[2]}";
  return await command(client, ['EVAL', script, '1', key, expectedRaw, replacementRaw, String(ttlMs)]);
}
function encodeRecord(value, version = 1) { return JSON.stringify({ value, version }); }
function parseRecord(value) {
  if (value == null || value === '') return null;
  try {
    const parsed = JSON.parse(rawText(value));
    if (parsed && Object.prototype.hasOwnProperty.call(parsed, 'value')) return { value: parsed.value, version: Number(parsed.version || 0) };
    return { value: parsed, version: 0 };
  } catch { return { value: null, version: 0 }; }
}
function rawText(value) { return Buffer.isBuffer(value) || value instanceof Uint8Array ? Buffer.from(value).toString('utf8') : String(value ?? ''); }
function item(value, index) { return Array.isArray(value) ? value[index] : index === 0 ? value : null; }
function same(left, right) { try { return JSON.stringify(left) === JSON.stringify(right); } catch { return Object.is(left, right); } }
function ttlFrom(options) {
  if (Number(options.ttlMs) > 0) return Math.trunc(Number(options.ttlMs));
  if (options.expiresAt != null) {
    const time = options.expiresAt instanceof Date ? options.expiresAt.getTime() : Number(options.expiresAt);
    return Number.isFinite(time) ? Math.max(1, Math.trunc(time - Date.now())) : 0;
  }
  return 0;
}

export default RedisAtomicStore;
