'use strict';

import { normalizeKeyPart, hashKey } from '../support/key.js';

function toNumber(value, fallback = 1) {
  if (Buffer.isBuffer(value)) value = value.toString('utf8');
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

const INITIALIZE_SCRIPT = `
local out = {}
for i, key in ipairs(KEYS) do
  local value = redis.call('GET', key)
  if not value then
    redis.call('SET', key, '1', 'NX')
    value = redis.call('GET', key)
  end
  out[i] = value or '1'
end
return out
`;

const FLUSH_SCRIPT = `
local out = {}
for i, key in ipairs(KEYS) do
  if not redis.call('GET', key) then redis.call('SET', key, '1', 'NX') end
  out[i] = redis.call('INCR', key)
end
return out
`;

/** Scan-free, Redis-backed generational tags with atomic initialization. */
export class CacheTagSet {
  constructor(cache, options = {}) {
    this.cache = cache;
    this.prefix = options.prefix || '__rncache:tag';
    this.local = new Map(); // tagKey -> { version, expiresAt }
    this.maxKeyBytes = options.maxKeyBytes || cache?.options?.maxKeyBytes || 512;
    this.maxLocalTags = Math.max(16, Number(options.maxLocalTags) || 100_000);
    this.localTtlMs = Math.max(0, Number(options.localTtlMs) || 5 * 60_000);
    this.clock = options.clock && typeof options.clock.now === 'function' ? options.clock : (cache?.clock || Date);
    this.stats = { reads: 0, redisReads: 0, initializations: 0, flushes: 0, remoteApplies: 0, localEvictions: 0, errors: 0 };
  }

  tagKey(tag) {
    const normalized = normalizeKeyPart(tag, { maxKeyBytes: this.maxKeyBytes });
    if (normalized.length <= 160) return `${this.prefix}:${normalized}:version`;
    return `${this.prefix}:sha256:${hashKey(normalized, 32)}:version`;
  }

  redisKey(tag) {
    const key = this.tagKey(tag);
    return this.cache?._l2Key ? this.cache._l2Key(key) : key;
  }

  async version(tag) { return (await this.versions([tag]))[0] || 1; }

  async versions(tags = []) {
    const list = Array.from(new Set((Array.isArray(tags) ? tags : [tags]).map(String).map((tag) => tag.trim()).filter(Boolean)));
    if (!list.length) return [];
    this.stats.reads += list.length;
    const now = Number(this.clock.now());
    const output = new Array(list.length);
    const missing = [];

    for (let index = 0; index < list.length; index++) {
      const key = this.tagKey(list[index]);
      const entry = this.local.get(key);
      if (entry && (!entry.expiresAt || entry.expiresAt > now)) {
        output[index] = entry.version;
        // Refresh insertion order for bounded LRU behavior.
        this.local.delete(key);
        this.local.set(key, entry);
      } else {
        if (entry) this.local.delete(key);
        missing.push({ index, tag: list[index], key });
      }
    }

    if (missing.length) {
      const versions = await this._loadAndInitialize(missing.map((entry) => entry.tag));
      for (let i = 0; i < missing.length; i++) {
        const entry = missing[i];
        const version = versions[i] || 1;
        output[entry.index] = version;
        this._remember(entry.key, version, now);
      }
    }

    return output;
  }

  async _loadAndInitialize(tags) {
    if (!(this.cache?.useRedis && this.cache?.redis?.sendCommand)) return tags.map(() => 1);
    const keys = tags.map((tag) => this.redisKey(tag));
    this.stats.redisReads += keys.length;
    try {
      const values = await this.cache.redis.sendCommand(['EVAL', INITIALIZE_SCRIPT, keys.length, ...keys]);
      this.stats.initializations += keys.length;
      return (Array.isArray(values) ? values : []).map((value) => toNumber(value, 1));
    } catch (scriptError) {
      // Compatibility fallback for clients/ACLs without EVAL. SET NX happens
      // before the final MGET, so the first subsequent INCR is guaranteed to 2.
      try {
        if (typeof this.cache.redis.pipeline === 'function') {
          const pipeline = this.cache.redis.pipeline();
          for (const key of keys) {
            const args = ['SET', key, '1', 'NX'];
            if (typeof pipeline.sendCommand === 'function') pipeline.sendCommand(args);
            else pipeline.add?.(args);
          }
          await pipeline.exec();
        } else {
          for (const key of keys) await this.cache.redis.sendCommand(['SET', key, '1', 'NX']);
        }
        const values = await this.cache.redis.sendCommand(['MGET', ...keys]);
        this.stats.initializations += keys.length;
        return (Array.isArray(values) ? values : []).map((value) => toNumber(value, 1));
      } catch {
        this.stats.errors++;
        return tags.map(() => 1);
      }
    }
  }

  async flush(tags = []) {
    const list = Array.from(new Set((Array.isArray(tags) ? tags : [tags]).map(String).map((tag) => tag.trim()).filter(Boolean)));
    if (!list.length) return {};
    const result = {};
    const now = Number(this.clock.now());

    if (this.cache?.useRedis && this.cache?.redis?.sendCommand) {
      const keys = list.map((tag) => this.redisKey(tag));
      try {
        const values = await this.cache.redis.sendCommand(['EVAL', FLUSH_SCRIPT, keys.length, ...keys]);
        const versions = Array.isArray(values) ? values : [];
        for (let i = 0; i < list.length; i++) {
          const version = toNumber(versions[i], 2);
          result[list[i]] = version;
          this._remember(this.tagKey(list[i]), version, now);
        }
        this.stats.flushes += list.length;
        return result;
      } catch {
        // Sequential INCR remains correct because versions() initializes each key
        // before returning generation 1.
        for (const tag of list) {
          try {
            await this.cache.redis.sendCommand(['SET', this.redisKey(tag), '1', 'NX']);
            const version = toNumber(await this.cache.redis.sendCommand(['INCR', this.redisKey(tag)]), 2);
            result[tag] = version;
            this._remember(this.tagKey(tag), version, now);
          } catch {
            this.stats.errors++;
            const key = this.tagKey(tag);
            const version = (this.local.get(key)?.version || 1) + 1;
            result[tag] = version;
            this._remember(key, version, now);
          }
        }
        this.stats.flushes += list.length;
        return result;
      }
    }

    for (const tag of list) {
      const key = this.tagKey(tag);
      const version = (this.local.get(key)?.version || 1) + 1;
      result[tag] = version;
      this._remember(key, version, now);
    }
    this.stats.flushes += list.length;
    return result;
  }

  applyVersions(versions = {}) {
    const now = Number(this.clock.now());
    let count = 0;
    for (const [tag, value] of Object.entries(versions || {})) {
      const version = toNumber(value, 0);
      if (!version) continue;
      this._remember(this.tagKey(tag), version, now);
      count++;
    }
    this.stats.remoteApplies += count;
    return count;
  }

  clearLocal(tags = null) {
    if (!tags) { const size = this.local.size; this.local.clear(); return size; }
    let count = 0;
    for (const tag of (Array.isArray(tags) ? tags : [tags])) if (this.local.delete(this.tagKey(tag))) count++;
    return count;
  }

  _remember(key, version, now = Number(this.clock.now())) {
    if (this.local.has(key)) this.local.delete(key);
    this.local.set(key, { version, expiresAt: this.localTtlMs > 0 ? now + this.localTtlMs : 0 });
    while (this.local.size > this.maxLocalTags) {
      const oldest = this.local.keys().next().value;
      this.local.delete(oldest);
      this.stats.localEvictions++;
    }
  }

  snapshot() {
    return { prefix: this.prefix, localSize: this.local.size, maxLocalTags: this.maxLocalTags, localTtlMs: this.localTtlMs, stats: { ...this.stats } };
  }
}
