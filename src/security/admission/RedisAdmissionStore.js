'use strict';

import { boundedNumber } from '../support/safe.js';
import { SecurityAdmissionError } from '../support/errors.js';

const SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local capacity = tonumber(ARGV[2])
local refill = tonumber(ARGV[3])
local cost = tonumber(ARGV[4])
local ttl = tonumber(ARGV[5])
local row = redis.call('HMGET', key, 'tokens', 'updated')
local tokens = tonumber(row[1])
local updated = tonumber(row[2])
if tokens == nil then tokens = capacity end
if updated == nil then updated = now end
local elapsed = math.max(0, now - updated)
tokens = math.min(capacity, tokens + (elapsed / 1000.0) * refill)
local allowed = 0
if tokens >= cost then tokens = tokens - cost allowed = 1 end
redis.call('HSET', key, 'tokens', tostring(tokens), 'updated', tostring(now))
redis.call('PEXPIRE', key, ttl)
local retry = 0
if allowed == 0 then
  if refill > 0 then retry = math.ceil(((cost - tokens) / refill) * 1000) else retry = ttl end
end
return { allowed, tostring(tokens), retry }
`;

export class RedisAdmissionStore {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('RedisAdmissionStore requires a Redis client.');
    this.client = client;
    this.name = options.name || 'redis-admission';
    this.distributed = true;
    this.prefix = options.prefix || 'rawnode:security:admission:';
    this.failClosed = options.failClosed === true;
    this.stats = { consumed: 0, allowed: 0, denied: 0, errors: 0 };
  }

  key(value) { return `${this.prefix}${value}`; }
  async consume(key, options = {}) {
    const capacity = boundedNumber(options.capacity, 1, 0.000001, 1_000_000_000);
    const refill = boundedNumber(options.refillPerSecond, 0, 0, 1_000_000_000);
    const cost = boundedNumber(options.cost, 1, 0.000001, 1_000_000_000);
    const ttlMs = Math.max(1_000, Number(options.ttlMs) || Math.ceil((capacity / Math.max(refill, 0.000001)) * 2_000));
    try {
      const result = await command(this.client, ['EVAL', SCRIPT, 1, this.key(key), Date.now(), capacity, refill, cost, ttlMs]);
      const values = Array.isArray(result) ? result : [result?.[0], result?.[1], result?.[2]];
      const allowed = Number(values[0]) === 1;
      const remaining = Number(values[1]) || 0;
      const retryAfterMs = Number(values[2]) || 0;
      this.stats.consumed++; this.stats[allowed ? 'allowed' : 'denied']++;
      return { allowed, remaining, capacity, cost, retryAfterMs, distributed: true };
    } catch (error) {
      this.stats.errors++;
      if (this.failClosed) throw new SecurityAdmissionError('Distributed admission store failed.', { code: 'SECURITY_ADMISSION_STORE_FAILED', cause: error, retryAfterMs: ttlMs });
      return { allowed: true, degraded: true, error: { name: error?.name, code: error?.code, message: error?.message || String(error) }, capacity, cost, retryAfterMs: 0, distributed: true };
    }
  }
  async reset(key) { try { return Number(await command(this.client, ['DEL', this.key(key)])) > 0; } catch { return false; } }
  async health() { try { const pong = await command(this.client, ['PING']); return { ok: /pong|ok|1/i.test(String(pong)), ready: true, live: true, name: this.name, distributed: true, stats: { ...this.stats } }; } catch (error) { return { ok: false, ready: false, live: true, name: this.name, distributed: true, error: error?.message, stats: { ...this.stats } }; } }
  snapshot() { return { name: this.name, distributed: true, prefix: this.prefix, stats: { ...this.stats } }; }
  async close() {}
}
async function command(client, args) { if (typeof client.sendCommand === 'function') return await client.sendCommand(args); if (typeof client.command === 'function') return await client.command(args); if (typeof client.eval === 'function') return await client.eval(args[1], { keys: [args[3]], arguments: args.slice(4).map(String) }); throw new TypeError('Redis client does not expose sendCommand(), command(), or eval().'); }
export default RedisAdmissionStore;
