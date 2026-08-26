'use strict';

import { RateLimitError } from '../errors/PhoneError.mjs';
import { sleep, throwIfAborted } from '../support/utilities.mjs';

export class MemoryRateLimitStore {
  constructor(options = {}) {
    this.maxKeys = Math.max(1, Number(options.maxKeys || options.maxScopes || 100_000));
    this.buckets = new Map();
  }

  inspect(key, limit, interval, now = Date.now()) {
    if (limit <= 0) return { allowed: true, retryAfterMs: 0 };
    const normalized = String(key);
    let bucket = this.buckets.get(normalized) || [];
    let start = 0;
    while (start < bucket.length && now - bucket[start] >= interval) start += 1;
    if (start) bucket = bucket.slice(start);
    if (bucket.length) this.buckets.set(normalized, bucket);
    else this.buckets.delete(normalized);
    if (bucket.length >= limit) {
      return {
        allowed: false,
        retryAfterMs: Math.max(1, interval - (now - bucket[0])),
      };
    }
    return { allowed: true, retryAfterMs: 0 };
  }

  consume(key, limit, interval, now = Date.now()) {
    const status = this.inspect(key, limit, interval, now);
    if (!status.allowed) return status;
    const normalized = String(key);
    const bucket = this.buckets.get(normalized) || [];
    bucket.push(now);
    this.buckets.set(normalized, bucket);
    while (this.buckets.size > this.maxKeys) {
      this.buckets.delete(this.buckets.keys().next().value);
    }
    return status;
  }

  async acquire(key, limit, interval, now = Date.now()) {
    return this.consume(key, limit, interval, now);
  }

  async acquireMany(rules, now = Date.now()) {
    const statuses = rules.map((rule) => ({
      rule,
      status: this.inspect(rule.key, rule.limit, rule.interval, now),
    }));
    const retryAfterMs = Math.max(0, ...statuses.map(({ status }) => status.retryAfterMs || 0));
    if (retryAfterMs > 0) return { allowed: false, retryAfterMs };
    for (const { rule } of statuses) {
      this.consume(rule.key, rule.limit, rule.interval, now);
    }
    return { allowed: true, retryAfterMs: 0 };
  }

  snapshot() {
    return { type: 'memory', keys: this.buckets.size, maxKeys: this.maxKeys };
  }

  clear() {
    this.buckets.clear();
  }

  async close() {
    this.clear();
  }
}

const ACQUIRE_MANY_SCRIPT = `
local wait = 0
for i = 1, #KEYS do
  local current = tonumber(redis.call('GET', KEYS[i]) or '0')
  local limit = tonumber(ARGV[((i - 1) * 2) + 1])
  local interval = tonumber(ARGV[((i - 1) * 2) + 2])
  if current >= limit then
    local ttl = redis.call('PTTL', KEYS[i])
    if ttl < 1 then ttl = interval end
    if ttl > wait then wait = ttl end
  end
end
if wait > 0 then return {0, wait} end
for i = 1, #KEYS do
  local interval = tonumber(ARGV[((i - 1) * 2) + 2])
  local count = redis.call('INCR', KEYS[i])
  if count == 1 then redis.call('PEXPIRE', KEYS[i], interval) end
end
return {1, 0}`;

export class RedisRateLimitStore {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('RedisRateLimitStore requires a Redis client');
    this.client = client;
    this.prefix = options.prefix || 'rawnode:phone:limit:';
  }

  async acquire(key, limit, interval) {
    return this.acquireMany([{ key, limit, interval }]);
  }

  async consume(key, limit, interval) {
    return this.acquire(key, limit, interval);
  }

  async acquireMany(rules) {
    const active = (rules || []).filter((rule) => Number(rule.limit) > 0);
    if (!active.length) return { allowed: true, retryAfterMs: 0 };
    const keys = active.map((rule) => `${this.prefix}${String(rule.key)}`);
    const args = active.flatMap((rule) => [
      String(Math.max(1, Number(rule.limit))),
      String(Math.max(1, Number(rule.interval))),
    ]);
    const result = await this._eval(ACQUIRE_MANY_SCRIPT, keys, args);
    const allowed = Number(Array.isArray(result) ? result[0] : result?.allowed ?? result?.[0] ?? 0) === 1;
    const retryAfterMs = Number(Array.isArray(result) ? result[1] : result?.retryAfterMs ?? result?.[1] ?? 0);
    return { allowed, retryAfterMs: allowed ? 0 : Math.max(1, retryAfterMs || 1) };
  }

  async _eval(script, keys, args) {
    if (typeof this.client.eval === 'function') {
      try {
        return await this.client.eval(script, keys.length, ...keys, ...args);
      } catch (firstError) {
        try {
          return await this.client.eval(script, { keys, arguments: args });
        } catch {
          throw firstError;
        }
      }
    }
    if (typeof this.client.sendCommand === 'function') {
      return this.client.sendCommand(['EVAL', script, String(keys.length), ...keys, ...args]);
    }
    if (typeof this.client.command === 'function') {
      return this.client.command(['EVAL', script, String(keys.length), ...keys, ...args]);
    }
    throw new TypeError('Redis client does not expose EVAL');
  }

  snapshot() {
    return { type: 'redis', prefix: this.prefix };
  }

  async close() {}
}

export class RateLimiter {
  constructor(limitOrOptions = 60, interval = 60_000) {
    const options = typeof limitOrOptions === 'object'
      ? { ...limitOrOptions }
      : { limit: limitOrOptions, interval };
    this.limit = Math.max(0, Number(options.limit ?? 60));
    this.interval = Math.max(1, Number(options.interval ?? options.intervalMs ?? 60_000));
    this.maxQueued = Math.max(0, Number(options.maxQueued ?? options.maxQueue ?? 10_000));
    this.maxWaitMs = Math.max(0, Number(options.maxWaitMs ?? 0));
    this.store = options.store || new MemoryRateLimitStore(options.memory || options);
    this.rules = options.rules || {};
    this.queued = 0;
    this.waited = 0;
    this.rejected = 0;
    this.closed = false;
    this.metrics = options.metrics || null;
  }

  _rules(context = {}) {
    const output = [];
    if (this.limit > 0) output.push({ key: 'global', limit: this.limit, interval: this.interval });
    for (const [scope, config] of Object.entries(this.rules)) {
      const value = context[scope];
      if (value == null || Number(config?.limit) <= 0) continue;
      output.push({
        key: `${scope}:${value}`,
        limit: Math.max(1, Number(config.limit)),
        interval: Math.max(1, Number(config.interval || config.intervalMs || this.interval)),
      });
    }
    return output;
  }

  async acquire(context = {}, options = {}) {
    return this._waitForRules(this._rules(context), {
      signal: options.signal || context.signal,
      onWait: options.onWait || context.onWait,
    });
  }

  async schedule(options = {}) {
    const input = typeof options === 'string' ? { scope: options } : options;
    const key = input.scope || input.key || 'global';
    return this._waitForRules(
      this.limit > 0 ? [{ key, limit: this.limit, interval: this.interval }] : [],
      { signal: input.signal, onWait: input.onWait },
    );
  }

  async _waitForRules(rules, options = {}) {
    if (this.closed) {
      throw new RateLimitError('Phone rate limiter is closed', {
        code: 'PHONE_RATE_LIMITER_CLOSED',
      });
    }
    if (!rules.length) return { waitedMs: 0, waited: false, retryAfterMs: 0 };

    const started = Date.now();
    let queued = false;
    while (true) {
      throwIfAborted(options.signal);
      const decision = typeof this.store.acquireMany === 'function'
        ? await this.store.acquireMany(rules, Date.now())
        : await this._acquireSequential(rules);

      if (decision.allowed) {
        if (queued) this.queued = Math.max(0, this.queued - 1);
        return {
          waitedMs: Date.now() - started,
          waited: queued,
          retryAfterMs: 0,
        };
      }

      const wait = Math.max(1, Number(decision.retryAfterMs || 1));
      if (this.maxWaitMs > 0 && Date.now() - started + wait > this.maxWaitMs) {
        if (queued) this.queued = Math.max(0, this.queued - 1);
        this.rejected += 1;
        throw new RateLimitError('Phone rate limit wait exceeds configured maximum', {
          retryAfterMs: wait,
        });
      }
      if (!queued) {
        if (this.queued >= this.maxQueued) {
          this.rejected += 1;
          throw new RateLimitError('Phone rate limit queue is full', {
            retryAfterMs: wait,
          });
        }
        queued = true;
        this.queued += 1;
      }

      this.metrics?.recordRateLimitWait?.(wait);
      try {
        options.onWait?.({ retryAfterMs: wait, rules });
      } catch {}

      try {
        await sleep(wait, { signal: options.signal });
        this.waited += wait;
      } catch (error) {
        if (queued) this.queued = Math.max(0, this.queued - 1);
        throw error;
      }
    }
  }

  async _acquireSequential(rules) {
    let retryAfterMs = 0;
    for (const rule of rules) {
      const status = await this.store.acquire(
        rule.key,
        rule.limit,
        rule.interval,
        Date.now(),
      );
      retryAfterMs = Math.max(retryAfterMs, Number(status.retryAfterMs || 0));
    }
    return retryAfterMs > 0
      ? { allowed: false, retryAfterMs }
      : { allowed: true, retryAfterMs: 0 };
  }

  snapshot() {
    return {
      limit: this.limit,
      interval: this.interval,
      queued: this.queued,
      waitedMs: this.waited,
      rejected: this.rejected,
      store: this.store.snapshot?.() || null,
    };
  }

  async close() {
    this.closed = true;
    await this.store.close?.();
  }
}

export default RateLimiter;
