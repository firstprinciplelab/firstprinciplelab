// src/rawnode-live/src/server/LiveStateStore.js
'use strict';

import { cloneJson, safeJsonParse } from '../security/payload.js';

export class LiveStateStore {
  async get(_key) { throw new Error('LiveStateStore.get() not implemented'); }
  async put(_key, _state, _options = {}) { throw new Error('LiveStateStore.put() not implemented'); }
  async compareAndSwap(_key, _state, _options = {}) { throw new Error('LiveStateStore.compareAndSwap() not implemented'); }
  async lock(_key, fn, _options = {}) { return await fn(); }
  async snapshot(key) { return await this.get(key); }
  async history(_key) { return []; }
  async destroy(_key) { return false; }
  async close() {}

  static fromApp(app, options = {}) {
    const driver = String(options.driver || options.default || '').toLowerCase();
    const redis = options.redis || safeResolve(app, 'redis');
    if ((driver === 'redis' || (!driver && redis?.sendCommand)) && redis?.sendCommand) {
      return new RedisLiveStateStore(redis, options.redisOptions || options);
    }
    return new MemoryLiveStateStore(options.memory || options);
  }
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key); } catch { return null; }
}

class AsyncMutexMap {
  constructor() { this.map = new Map(); }
  async lock(key, fn) {
    const prev = this.map.get(key) || Promise.resolve();
    let release;
    const next = new Promise((resolve) => { release = resolve; });
    this.map.set(key, prev.then(() => next).catch(() => next));
    await prev.catch(() => {});
    try { return await fn(); }
    finally {
      release();
      if (this.map.get(key) === next) this.map.delete(key);
    }
  }
}

export class MemoryLiveStateStore extends LiveStateStore {
  constructor(options = {}) {
    super();
    this.maxHistory = Number.isFinite(Number(options.maxHistory)) ? Math.max(0, Number(options.maxHistory)) : 10;
    this.records = new Map();
    this.mutex = new AsyncMutexMap();
  }

  async get(key) {
    const rec = this.records.get(String(key));
    if (!rec) return null;
    return { state: cloneJson(rec.state), rev: rec.rev, updatedAt: rec.updatedAt };
  }

  async put(key, state, options = {}) {
    const k = String(key);
    const current = this.records.get(k);
    const rev = Number.isFinite(Number(options.rev)) ? Number(options.rev) : ((current?.rev || 0) + 1);
    const history = current?.history || [];
    if (current && this.maxHistory > 0) {
      history.push({ rev: current.rev, state: cloneJson(current.state), updatedAt: current.updatedAt });
      if (history.length > this.maxHistory) history.splice(0, history.length - this.maxHistory);
    }
    const rec = { state: cloneJson(state || {}), rev, updatedAt: Date.now(), history };
    this.records.set(k, rec);
    return { state: cloneJson(rec.state), rev: rec.rev, updatedAt: rec.updatedAt };
  }

  async compareAndSwap(key, state, options = {}) {
    return await this.lock(key, async () => {
      const current = await this.get(key);
      const expected = Number(options.expectedRev ?? 0);
      const actual = Number(current?.rev || 0);
      if (expected !== actual) return { ok: false, conflict: true, expectedRev: expected, actualRev: actual, current };
      const next = await this.put(key, state, { rev: actual + 1 });
      return { ok: true, ...next };
    });
  }

  async lock(key, fn) { return await this.mutex.lock(String(key), fn); }

  async history(key) { return (this.records.get(String(key))?.history || []).map(cloneJson); }
  async destroy(key) { return this.records.delete(String(key)); }
}

export class RedisLiveStateStore extends LiveStateStore {
  constructor(redis, options = {}) {
    super();
    this.redis = redis;
    this.prefix = options.prefix || 'rawnode:live:state:';
    this.lockTtlMs = options.lockTtlMs || 15_000;
    this.lockWaitMs = options.lockWaitMs || 10_000;
  }

  key(key) { return `${this.prefix}${String(key)}`; }
  revKey(key) { return `${this.key(key)}:rev`; }
  stateKey(key) { return `${this.key(key)}:json`; }
  lockKey(key) { return `${this.key(key)}:lock`; }

  async get(key) {
    const [rawState, rawRev] = await Promise.all([
      this.redis.sendCommand(['GET', this.stateKey(key)]).catch(() => null),
      this.redis.sendCommand(['GET', this.revKey(key)]).catch(() => '0'),
    ]);
    if (rawState == null) return null;
    return { state: safeJsonParse(rawState, {}), rev: Number(rawRev) || 0, updatedAt: null };
  }

  async put(key, state, options = {}) {
    const rev = Number.isFinite(Number(options.rev)) ? Number(options.rev) : (Number(await this.redis.sendCommand(['INCR', this.revKey(key)]).catch(() => 0)) || 0);
    if (options.rev != null) await this.redis.sendCommand(['SET', this.revKey(key), String(rev)]);
    await this.redis.sendCommand(['SET', this.stateKey(key), JSON.stringify(state || {})]);
    return { state: cloneJson(state || {}), rev, updatedAt: Date.now() };
  }

  async compareAndSwap(key, state, options = {}) {
    const expected = Number(options.expectedRev ?? 0);
    const script = `
      local revKey = KEYS[1]
      local stateKey = KEYS[2]
      local expected = tonumber(ARGV[1]) or 0
      local payload = ARGV[2]
      local current = tonumber(redis.call('GET', revKey) or '0') or 0
      if current ~= expected then
        return {0, current, redis.call('GET', stateKey)}
      end
      local nextRev = current + 1
      redis.call('SET', revKey, tostring(nextRev))
      redis.call('SET', stateKey, payload)
      return {1, nextRev, payload}
    `;
    const res = await this.redis.sendCommand(['EVAL', script, '2', this.revKey(key), this.stateKey(key), String(expected), JSON.stringify(state || {})]);
    const ok = Array.isArray(res) ? Number(res[0]) === 1 : false;
    const rev = Array.isArray(res) ? Number(res[1]) || 0 : 0;
    const raw = Array.isArray(res) ? res[2] : null;
    if (!ok) return { ok: false, conflict: true, expectedRev: expected, actualRev: rev, current: { state: safeJsonParse(raw, {}), rev } };
    return { ok: true, state: cloneJson(state || {}), rev };
  }

  async lock(key, fn, options = {}) {
    const lockKey = this.lockKey(key);
    const token = `${Date.now()}:${Math.random().toString(36).slice(2)}`;
    const ttl = Math.max(250, options.ttlMs || this.lockTtlMs);
    const wait = Math.max(0, options.waitMs ?? this.lockWaitMs);
    const started = Date.now();

    while (true) {
      const ok = await this.redis.sendCommand(['SET', lockKey, token, 'NX', 'PX', String(ttl)]).catch(() => null);
      if (ok === 'OK') break;
      if (wait === 0 || Date.now() - started >= wait) throw new Error('Live state lock busy');
      await new Promise((resolve) => setTimeout(resolve, 20));
    }

    try { return await fn(); }
    finally {
      const script = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`;
      await this.redis.sendCommand(['EVAL', script, '1', lockKey, token]).catch(() => null);
    }
  }

  async destroy(key) {
    await this.redis.sendCommand(['DEL', this.stateKey(key), this.revKey(key)]);
    return true;
  }
}
