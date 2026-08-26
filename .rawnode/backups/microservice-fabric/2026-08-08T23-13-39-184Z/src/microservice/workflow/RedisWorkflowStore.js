'use strict';

function command(client, args) {
  if (typeof client?.sendCommand === 'function') return client.sendCommand(args);
  const [name, ...rest] = args;
  const method = name.toLowerCase();
  if (typeof client?.[method] === 'function') return client[method](...rest);
  throw new TypeError(`Redis client does not support ${name}.`);
}
function text(value) { return Buffer.isBuffer(value) ? value.toString('utf8') : value == null ? null : String(value); }

/** Durable optimistic workflow store for Redis-only deployments. */
export class RedisWorkflowStore {
  constructor(redis, options = {}) {
    if (!redis) throw new TypeError('RedisWorkflowStore requires Redis.');
    this.redis = redis;
    this.prefix = options.prefix || 'rawnode:microservice:workflow:';
    this.indexKey = `${this.prefix}index`;
    this.retentionMs = Math.max(1, Number(options.retentionMs) || 30 * 86_400_000);
    this.stats = { created: 0, read: 0, updated: 0, conflicts: 0, deleted: 0, listed: 0 };
  }

  key(id) { return `${this.prefix}record:${String(id)}`; }

  async create(record) {
    const value = normalizeRecord(record, this.retentionMs);
    const json = JSON.stringify(value);
    const result = text(await command(this.redis, ['SET', this.key(value.id), json, 'NX', 'PX', ttlFor(value, this.retentionMs)]));
    if (result !== 'OK') {
      const error = new Error(`Workflow '${value.id}' already exists.`);
      error.code = 'MICROSERVICE_WORKFLOW_EXISTS';
      throw error;
    }
    await command(this.redis, ['ZADD', this.indexKey, String(value.updatedAt), value.id]);
    this.stats.created++;
    return value;
  }

  async get(id) {
    const raw = text(await command(this.redis, ['GET', this.key(id)]));
    this.stats.read++;
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }

  async update(id, patch, options = {}) {
    const key = this.key(id);
    const current = await this.get(id);
    if (!current) return null;
    const expected = options.expectedRevision == null ? -1 : Number(options.expectedRevision);
    if (expected >= 0 && Number(current.revision) !== expected) return this.conflict();
    const next = normalizeRecord({
      ...current,
      ...structuredClone(patch || {}),
      id: current.id,
      revision: Number(current.revision || 0) + 1,
      updatedAt: Date.now(),
    }, this.retentionMs);
    const script = [
      "local raw=redis.call('GET',KEYS[1])",
      "if not raw then return -2 end",
      "local current=cjson.decode(raw)",
      "local expected=tonumber(ARGV[1])",
      "if expected>=0 and tonumber(current.revision or 0)~=expected then return -1 end",
      "redis.call('SET',KEYS[1],ARGV[2],'PX',ARGV[3])",
      "redis.call('ZADD',KEYS[2],ARGV[4],ARGV[5])",
      'return 1',
    ].join(';');
    const result = Number(await command(this.redis, [
      'EVAL', script, 2, key, this.indexKey,
      String(expected), JSON.stringify(next), String(ttlFor(next, this.retentionMs)),
      String(next.updatedAt), String(next.id),
    ]));
    if (result === -1) return this.conflict();
    if (result === -2) return null;
    this.stats.updated++;
    return next;
  }

  conflict() {
    this.stats.conflicts++;
    const error = new Error('Workflow revision conflict.');
    error.code = 'MICROSERVICE_WORKFLOW_REVISION_CONFLICT';
    error.retryable = true;
    throw error;
  }

  async list(options = {}) {
    const limit = Math.max(1, Number(options.limit) || 100);
    const overfetch = Math.min(10_000, Math.max(limit, limit * 4));
    const ids = await command(this.redis, ['ZREVRANGE', this.indexKey, '0', String(overfetch - 1)]);
    const values = [];
    for (const id of ids || []) {
      const record = await this.get(text(id));
      if (!record) {
        try { await command(this.redis, ['ZREM', this.indexKey, text(id)]); }
        catch {}
        continue;
      }
      if (options.name && record.name !== options.name) continue;
      if (options.state && record.state !== options.state) continue;
      values.push(record);
      if (values.length >= limit) break;
    }
    this.stats.listed++;
    return values;
  }

  async delete(id) {
    const key = String(id);
    const result = Number(await command(this.redis, ['DEL', this.key(key)]));
    await command(this.redis, ['ZREM', this.indexKey, key]);
    if (result > 0) this.stats.deleted++;
    return result > 0;
  }

  snapshot() { return { driver: 'redis', prefix: this.prefix, retentionMs: this.retentionMs, stats: { ...this.stats } }; }
  async close() {}
}

function normalizeRecord(record, retentionMs) {
  const now = Date.now();
  return {
    ...structuredClone(record),
    id: String(record.id),
    revision: Number(record.revision || 0),
    createdAt: Number(record.createdAt || now),
    updatedAt: Number(record.updatedAt || now),
    expiresAt: Number(record.expiresAt || now + retentionMs),
  };
}
function ttlFor(record, fallback) { return Math.max(1, Number(record.expiresAt || 0) - Date.now() || fallback); }

export default RedisWorkflowStore;
