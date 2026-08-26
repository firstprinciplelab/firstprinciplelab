'use strict';

import { IdempotencyConflictError } from '../errors/MicroserviceError.js';
import { randomId, sha256, sleep, stableStringify } from '../support/safe.js';

function command(client, args) { if (typeof client?.sendCommand === 'function') return client.sendCommand(args); const [name, ...rest] = args; const method = name.toLowerCase(); if (typeof client?.[method] === 'function') return client[method](...rest); throw new TypeError(`Redis client does not support ${name}.`); }
function text(value) { return Buffer.isBuffer(value) ? value.toString('utf8') : value == null ? null : String(value); }

export class RedisIdempotencyStore {
  constructor(redis, options = {}) { if (!redis) throw new TypeError('RedisIdempotencyStore requires Redis.'); this.redis = redis; this.prefix = options.prefix || 'rawnode:microservice:idempotency:'; this.ttlMs = Math.max(1, Number(options.ttlMs) || 86_400_000); this.pendingTtlMs = Math.max(1, Number(options.pendingTtlMs) || 60_000); this.pollMs = Math.max(5, Number(options.pollMs) || 25); this.owner = randomId('idem'); this.stats = { acquired: 0, hits: 0, conflicts: 0, waits: 0, completed: 0, failed: 0 }; }
  key(id) { return `${this.prefix}${id}`; }
  async run(id, payload, work, options = {}) {
    const key = this.key(id); const fingerprint = options.fingerprint || sha256(stableStringify(payload)); const owner = `${this.owner}:${randomId('op')}`; const pending = JSON.stringify({ state: 'pending', owner, fingerprint, createdAt: Date.now() });
    const acquired = text(await command(this.redis, ['SET', key, pending, 'NX', 'PX', Number(options.pendingTtlMs || this.pendingTtlMs)])) === 'OK';
    if (!acquired) return await this.wait(key, fingerprint, payload, work, options);
    this.stats.acquired++;
    try { const value = await work(); const record = JSON.stringify({ state: 'completed', fingerprint, value, completedAt: Date.now() }); const script = "local v=redis.call('GET',KEYS[1]);if not v then return 0 end;local o=cjson.decode(v);if o.owner~=ARGV[1] then return -1 end;redis.call('SET',KEYS[1],ARGV[2],'PX',ARGV[3]);return 1"; const updated = Number(await command(this.redis, ['EVAL', script, 1, key, owner, record, Number(options.ttlMs || this.ttlMs)])); if (updated !== 1) throw Object.assign(new Error('Idempotency lease was lost before completion.'), { code: 'MICROSERVICE_IDEMPOTENCY_LEASE_LOST', retryable: true }); this.stats.completed++; return value; }
    catch (error) { this.stats.failed++; const script = "local v=redis.call('GET',KEYS[1]);if not v then return 0 end;local o=cjson.decode(v);if o.owner==ARGV[1] then return redis.call('DEL',KEYS[1]) end;return 0"; try { await command(this.redis, ['EVAL', script, 1, key, owner]); } catch {} throw error; }
  }
  async wait(key, fingerprint, payload, work, options = {}) {
    const deadlineAt = Number(options.deadlineAt || Date.now() + this.pendingTtlMs); this.stats.waits++;
    while (Date.now() < deadlineAt) {
      const raw = text(await command(this.redis, ['GET', key])); if (!raw) return await this.run(key.slice(this.prefix.length), payload, work, { ...options, fingerprint });
      const record = JSON.parse(raw); if (record.fingerprint !== fingerprint) { this.stats.conflicts++; throw new IdempotencyConflictError(); }
      if (record.state === 'completed') { this.stats.hits++; return record.value; }
      await sleep(this.pollMs, { signal: options.signal, ref: options.ref !== false });
    }
    throw Object.assign(new Error('Timed out waiting for idempotent operation completion.'), { code: 'MICROSERVICE_IDEMPOTENCY_WAIT_TIMEOUT', retryable: true });
  }
  snapshot() { return { driver: 'redis', prefix: this.prefix, ttlMs: this.ttlMs, pendingTtlMs: this.pendingTtlMs, stats: { ...this.stats } }; }
  async close() {}
}
export default RedisIdempotencyStore;
