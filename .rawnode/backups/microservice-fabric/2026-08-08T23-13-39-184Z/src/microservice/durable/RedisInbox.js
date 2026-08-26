'use strict';

function command(client, args) {
  if (typeof client?.sendCommand === 'function') return client.sendCommand(args);
  const [name, ...rest] = args;
  const method = name.toLowerCase();
  if (typeof client?.[method] === 'function') return client[method](...rest);
  throw new TypeError(`Redis client does not support ${name}.`);
}
function text(value) { return Buffer.isBuffer(value) ? value.toString('utf8') : value == null ? null : String(value); }

/** Distributed message inbox with Redis NX admission. */
export class RedisInbox {
  constructor(redis, options = {}) {
    if (!redis) throw new TypeError('RedisInbox requires Redis.');
    this.redis = redis;
    this.prefix = options.prefix || 'rawnode:microservice:inbox:';
    this.ttlMs = Math.max(1, Number(options.ttlMs) || 86_400_000);
    this.stats = { admitted: 0, duplicates: 0, completed: 0, failed: 0 };
  }
  key(id) { return `${this.prefix}${String(id)}`; }

  async begin(id, metadata = {}) {
    const now = Date.now();
    const record = JSON.stringify({ state: 'processing', createdAt: now, expiresAt: now + this.ttlMs, metadata });
    const result = text(await command(this.redis, ['SET', this.key(id), record, 'NX', 'PX', this.ttlMs]));
    const admitted = result === 'OK';
    if (admitted) this.stats.admitted++; else this.stats.duplicates++;
    return admitted;
  }

  async get(id) {
    const raw = text(await command(this.redis, ['GET', this.key(id)]));
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }

  async complete(id, result = null) {
    const key = this.key(id);
    const current = await this.get(id);
    if (!current) return false;
    const record = JSON.stringify({ ...current, state: 'completed', completedAt: Date.now(), result });
    const updated = text(await command(this.redis, ['SET', key, record, 'XX', 'PX', this.ttlMs])) === 'OK';
    if (updated) this.stats.completed++;
    return updated;
  }

  async fail(id, error = null, options = {}) {
    const key = this.key(id);
    this.stats.failed++;
    if (options.retain !== true) return Number(await command(this.redis, ['DEL', key])) > 0;
    const current = await this.get(id);
    if (!current) return false;
    const record = JSON.stringify({ ...current, state: 'failed', failedAt: Date.now(), error: { code: error?.code || null, message: error?.message || String(error) } });
    return text(await command(this.redis, ['SET', key, record, 'XX', 'PX', this.ttlMs])) === 'OK';
  }

  snapshot() { return { driver: 'redis', prefix: this.prefix, ttlMs: this.ttlMs, stats: { ...this.stats } }; }
  async close() {}
}

export default RedisInbox;
