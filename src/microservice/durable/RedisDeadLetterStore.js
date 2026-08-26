'use strict';

import { randomId, redact } from '../support/safe.js';

function command(client, args) {
  if (typeof client?.sendCommand === 'function') return client.sendCommand(args);
  const [name, ...rest] = args;
  const method = name.toLowerCase();
  if (typeof client?.[method] === 'function') return client[method](...rest);
  throw new TypeError(`Redis client does not support ${name}.`);
}
function text(value) { return Buffer.isBuffer(value) ? value.toString('utf8') : value == null ? null : String(value); }

/** Durable dead-letter store for Redis-only deployments. */
export class RedisDeadLetterStore {
  constructor(redis, options = {}) {
    if (!redis) throw new TypeError('RedisDeadLetterStore requires Redis.');
    this.redis = redis;
    this.prefix = options.prefix || 'rawnode:microservice:dead-letter:';
    this.indexKey = `${this.prefix}index`;
    this.retentionMs = Math.max(1, Number(options.retentionMs) || 30 * 86_400_000);
    this.stats = { added: 0, replayed: 0, replayFailed: 0, removed: 0, listed: 0 };
  }

  key(id) { return `${this.prefix}record:${String(id)}`; }

  async add(input = {}) {
    const now = Date.now();
    const record = {
      id: String(input.id || randomId('dead')),
      service: input.service || null,
      operation: input.operation || null,
      correlationId: input.envelope?.correlationId || input.correlationId || null,
      envelope: redact(input.envelope),
      error: redact(input.error),
      attempts: Number(input.attempts || 1),
      replayState: 'pending',
      failedAt: now,
      updatedAt: now,
      expiresAt: now + Number(input.retentionMs || this.retentionMs),
      metadata: redact(input.metadata || {}),
    };
    const result = text(await command(this.redis, ['SET', this.key(record.id), JSON.stringify(record), 'NX', 'PX', record.expiresAt - now]));
    if (result !== 'OK') throw Object.assign(new Error(`Dead letter '${record.id}' already exists.`), { code: 'MICROSERVICE_DEAD_LETTER_EXISTS' });
    await command(this.redis, ['ZADD', this.indexKey, String(record.failedAt), record.id]);
    this.stats.added++;
    return record;
  }

  async get(id) {
    const raw = text(await command(this.redis, ['GET', this.key(id)]));
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }

  async list(options = {}) {
    const limit = Math.max(1, Number(options.limit) || 100);
    const overfetch = Math.min(10_000, Math.max(limit, limit * 4));
    const ids = await command(this.redis, ['ZREVRANGE', this.indexKey, '0', String(overfetch - 1)]);
    const values = [];
    for (const idValue of ids || []) {
      const id = text(idValue);
      const record = await this.get(id);
      if (!record) { try { await command(this.redis, ['ZREM', this.indexKey, id]); } catch {} continue; }
      if (options.service && record.service !== options.service) continue;
      if (options.operation && record.operation !== options.operation) continue;
      if (options.replayState && record.replayState !== options.replayState) continue;
      values.push(record);
      if (values.length >= limit) break;
    }
    this.stats.listed++;
    return values;
  }

  async remove(id) {
    const key = String(id);
    const removed = Number(await command(this.redis, ['DEL', this.key(key)])) > 0;
    await command(this.redis, ['ZREM', this.indexKey, key]);
    if (removed) this.stats.removed++;
    return removed;
  }

  async replay(id, handler) {
    const key = String(id);
    const script = [
      "local raw=redis.call('GET',KEYS[1])",
      "if not raw then return false end",
      "local record=cjson.decode(raw)",
      "if record.replayState~='pending' and record.replayState~='failed' then return false end",
      "record.replayState='replaying'",
      "record.replayStartedAt=tonumber(ARGV[1])",
      "record.updatedAt=tonumber(ARGV[1])",
      "redis.call('SET',KEYS[1],cjson.encode(record),'PX',ARGV[2])",
      'return cjson.encode(record)',
    ].join(';');
    const current = await this.get(key);
    if (!current) return null;
    const ttl = Math.max(1, Number(current.expiresAt || 0) - Date.now() || this.retentionMs);
    const claimedRaw = text(await command(this.redis, ['EVAL', script, 1, this.key(key), String(Date.now()), String(ttl)]));
    if (!claimedRaw) return null;
    const record = JSON.parse(claimedRaw);
    try {
      const value = await handler(record);
      this.stats.replayed++;
      if (value?.ok !== false) await this.remove(key);
      else await this.markFailed(key, value?.error);
      return value;
    } catch (error) {
      this.stats.replayFailed++;
      await this.markFailed(key, error);
      throw error;
    }
  }

  async markFailed(id, error) {
    const record = await this.get(id);
    if (!record) return false;
    record.replayState = 'failed';
    record.replayError = redact(error);
    record.updatedAt = Date.now();
    const ttl = Math.max(1, Number(record.expiresAt || 0) - Date.now() || this.retentionMs);
    return text(await command(this.redis, ['SET', this.key(id), JSON.stringify(record), 'XX', 'PX', ttl])) === 'OK';
  }

  snapshot() { return { driver: 'redis', prefix: this.prefix, retentionMs: this.retentionMs, stats: { ...this.stats } }; }
  async close() {}
}

export default RedisDeadLetterStore;
