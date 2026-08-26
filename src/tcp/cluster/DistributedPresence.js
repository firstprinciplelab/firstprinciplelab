'use strict';

export class DistributedPresence {
  constructor(redis, options = {}) {
    if (!redis) throw new TypeError('Redis client required');
    this.redis = redis;
    this.prefix = options.prefix || 'rawnode:tcp:presence:';
    this.ttlSeconds = Math.max(1, Number(options.ttlSeconds) || 60);
    this.stats = { joins: 0, leaves: 0, touches: 0, reads: 0, expiredFiltered: 0 };
  }
  key(room) { return `${this.prefix}${room}`; }
  async join(room, connectionId, meta = {}) {
    const key = this.key(room);
    const value = JSON.stringify({ connectionId, meta, expiresAt: Date.now() + this.ttlSeconds * 1000 });
    await this.redis.hset?.(key, connectionId, value);
    await this.redis.expire?.(key, this.ttlSeconds);
    this.stats.joins++;
    return true;
  }
  async touch(room, connectionId, meta = {}) { this.stats.touches++; return this.join(room, connectionId, meta); }
  async leave(room, connectionId) { this.stats.leaves++; return this.redis.hdel?.(this.key(room), connectionId); }
  async members(room) {
    const key = this.key(room);
    const values = await this.redis.hgetall?.(key);
    this.stats.reads++;
    if (!values) return [];
    const entries = Array.isArray(values) ? Object.fromEntries(chunk(values, 2)) : values;
    const now = Date.now();
    const output = [];
    for (const [connectionId, value] of Object.entries(entries)) {
      let parsed = null;
      try { parsed = JSON.parse(value); } catch {}
      if (!parsed) continue;
      if (parsed.expiresAt && parsed.expiresAt <= now) {
        this.stats.expiredFiltered++;
        void Promise.resolve(this.redis.hdel?.(key, connectionId)).catch(() => {});
        continue;
      }
      output.push(parsed);
    }
    return output;
  }
  snapshot() { return { prefix: this.prefix, ttlSeconds: this.ttlSeconds, stats: { ...this.stats } }; }
}
function chunk(values, size) { const output = []; for (let index = 0; index < values.length; index += size) output.push(values.slice(index, index + size)); return output; }
export default DistributedPresence;
