'use strict';

const { RateLimitError } = require('../errors/index.cjs');
const { sleep, throwIfAborted } = require('../support/utilities.cjs');

class MemoryRateLimitStore {
  constructor(options = {}) {
    this.maxScopes = Math.max(1, Number(options.maxScopes || options.maxKeys || 100_000));
    this.scopes = new Map();
  }

  inspect(key, limit, interval, now = Date.now()) {
    if (limit <= 0) return { allowed: true, retryAfterMs: 0 };
    let calls = this.scopes.get(String(key)) || [];
    const cutoff = now - interval;
    let start = 0;
    while (start < calls.length && calls[start] <= cutoff) start += 1;
    if (start) calls = calls.slice(start);
    if (calls.length) this.scopes.set(String(key), calls);
    else this.scopes.delete(String(key));
    if (calls.length >= limit) {
      return {
        allowed: false,
        retryAfterMs: Math.max(1, interval - (now - calls[0])),
      };
    }
    return { allowed: true, retryAfterMs: 0 };
  }

  consume(key, limit, interval, now = Date.now()) {
    const status = this.inspect(key, limit, interval, now);
    if (!status.allowed) return status;
    const normalized = String(key);
    const calls = this.scopes.get(normalized) || [];
    calls.push(now);
    this.scopes.set(normalized, calls);
    if (this.scopes.size > this.maxScopes) this._compact(now, interval);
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

  _compact(now, interval) {
    for (const [key, calls] of this.scopes) {
      if (!calls.length || now - calls[calls.length - 1] > interval) this.scopes.delete(key);
      if (this.scopes.size <= this.maxScopes) break;
    }
    while (this.scopes.size > this.maxScopes) {
      this.scopes.delete(this.scopes.keys().next().value);
    }
  }

  snapshot() {
    return { type: 'memory', scopes: this.scopes.size, maxScopes: this.maxScopes };
  }

  async close() {
    this.scopes.clear();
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

class RedisRateLimitStore {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('Redis rate-limit store requires a Redis client.');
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
    throw new TypeError('Redis client does not expose EVAL.');
  }

  snapshot() {
    return { type: 'redis', prefix: this.prefix };
  }

  async close() {}
}

class RateLimiter {
  constructor(limitOrOptions = 60, interval = 60_000, dependencies = {}) {
    const options = typeof limitOrOptions === 'object'
      ? { ...limitOrOptions }
      : { limit: limitOrOptions, interval };
    this.limit = Math.max(0, Number(options.limit ?? 60));
    this.interval = Math.max(1, Number(options.interval ?? options.intervalMs ?? 60_000));
    this.maxQueue = Math.max(0, Number(options.maxQueue ?? options.maxQueued ?? 10_000));
    this.maxWaitMs = Math.max(0, Number(options.maxWaitMs ?? 0));
    this.rules = options.rules || {};
    this.store = dependencies.store || options.store || new MemoryRateLimitStore(options);
    this.metrics = dependencies.metrics || options.metrics || null;
    this.waiting = 0;
    this.waitedMs = 0;
    this.rejected = 0;
    this.closed = false;
  }

  async schedule(options = {}) {
    const input = typeof options === 'string' ? { scope: options } : options;
    const scope = input.scope || input.key || 'global';
    return this._waitForRules(
      this.limit > 0 ? [{ key: scope, limit: this.limit, interval: this.interval }] : [],
      { signal: input.signal, onWait: input.onWait },
    );
  }

  async acquire(context = {}, options = {}) {
    return this._waitForRules(this._rules(context), {
      signal: options.signal || context.signal,
      onWait: options.onWait || context.onWait,
    });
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

  async _waitForRules(rules, options = {}) {
    if (this.closed) {
      throw new RateLimitError('Phone rate limiter is closed.', {
        code: 'PHONE_RATE_LIMITER_CLOSED',
      });
    }
    if (!rules.length) return { waitedMs: 0, waited: false, retryAfterMs: 0 };

    const started = Date.now();
    let queued = false;
    for (;;) {
      throwIfAborted(options.signal);
      const decision = typeof this.store.acquireMany === 'function'
        ? await this.store.acquireMany(rules, Date.now())
        : await this._acquireSequential(rules);

      if (decision.allowed) {
        if (queued) this.waiting = Math.max(0, this.waiting - 1);
        return {
          waitedMs: Date.now() - started,
          waited: queued,
          retryAfterMs: 0,
        };
      }

      const waitMs = Math.max(1, Number(decision.retryAfterMs || 1));
      if (this.maxWaitMs > 0 && Date.now() - started + waitMs > this.maxWaitMs) {
        if (queued) this.waiting = Math.max(0, this.waiting - 1);
        this.rejected += 1;
        throw new RateLimitError('Phone rate limit wait exceeds configured maximum.', {
          retryAfterMs: waitMs,
        });
      }
      if (!queued) {
        if (this.waiting >= this.maxQueue) {
          this.rejected += 1;
          throw new RateLimitError('Phone rate limit queue is full.', {
            retryAfterMs: waitMs,
          });
        }
        queued = true;
        this.waiting += 1;
      }

      this.metrics?.recordRateLimitWait?.(waitMs);
      try {
        options.onWait?.({ retryAfterMs: waitMs, rules });
      } catch {}

      try {
        await sleep(waitMs, options.signal);
        this.waitedMs += waitMs;
      } catch (error) {
        if (queued) this.waiting = Math.max(0, this.waiting - 1);
        throw error;
      }
    }
  }

  async _acquireSequential(rules) {
    let retryAfterMs = 0;
    for (const rule of rules) {
      const decision = await this.store.acquire(
        rule.key,
        rule.limit,
        rule.interval,
        Date.now(),
      );
      retryAfterMs = Math.max(retryAfterMs, Number(decision.retryAfterMs || 0));
    }
    return retryAfterMs > 0
      ? { allowed: false, retryAfterMs }
      : { allowed: true, retryAfterMs: 0 };
  }

  snapshot() {
    return {
      limit: this.limit,
      interval: this.interval,
      waiting: this.waiting,
      waitedMs: this.waitedMs,
      rejected: this.rejected,
      store: this.store.snapshot?.() || null,
    };
  }

  async close() {
    this.closed = true;
    await this.store.close?.();
  }
}

module.exports = { RateLimiter, MemoryRateLimitStore, RedisRateLimitStore };
