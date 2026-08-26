'use strict';

import { PhoneConfigurationError } from '../errors/index.mjs';

const SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local interval = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
redis.call('ZREMRANGEBYSCORE', key, '-inf', now - interval)
local count = redis.call('ZCARD', key)
if count >= limit then
  local first = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retry = interval
  if first[2] then retry = math.max(1, interval - (now - tonumber(first[2]))) end
  return {0, retry, 0}
end
local member = tostring(now) .. ':' .. tostring(ARGV[4])
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, interval)
return {1, 0, limit - count - 1}
`;

export class RedisRateLimitStore {
  constructor(client, options = {}) { if (!client) throw new PhoneConfigurationError('Redis rate-limit store requires a Redis client'); this.client = client; this.prefix = options.prefix || 'rawnode:phone:rate:'; this.sequence = 0; }
  async acquire(key, options = {}) {
    const args = [String(options.now || Date.now()), String(options.intervalMs || 1000), String(options.limit || 1), String(++this.sequence)];
    const fullKey = `${this.prefix}${key}`;
    let result;
    if (typeof this.client.eval === 'function') {
      try { result = await this.client.eval(SCRIPT, { keys: [fullKey], arguments: args }); }
      catch { result = await this.client.eval(SCRIPT, 1, fullKey, ...args); }
    } else if (typeof this.client.sendCommand === 'function') result = await this.client.sendCommand(['EVAL', SCRIPT, '1', fullKey, ...args]);
    else if (typeof this.client.command === 'function') result = await this.client.command(['EVAL', SCRIPT, '1', fullKey, ...args]);
    else throw new PhoneConfigurationError('Redis client does not expose eval/sendCommand/command');
    return { allowed: Number(result?.[0]) === 1, retryAfterMs: Number(result?.[1]) || 0, remaining: Number(result?.[2]) || 0 };
  }
  async reset(key) { const full = `${this.prefix}${key}`; if (typeof this.client.del === 'function') return this.client.del(full); if (typeof this.client.command === 'function') return this.client.command(['DEL', full]); return 0; }
  snapshot() { return { distributed: true, prefix: this.prefix }; }
}
export default RedisRateLimitStore;
