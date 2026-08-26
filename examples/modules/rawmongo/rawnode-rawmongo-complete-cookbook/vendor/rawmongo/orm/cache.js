'use strict';

import { deepClone } from '../utils/document.js';
import { canonicalHash } from '../utils/canonical.js';
import { getMongoContext } from '../context.js';

function secondsToMS(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, number * 1000) : 0;
}
async function call(target, names, ...args) {
  for (const name of names) if (typeof target?.[name] === 'function') return target[name](...args);
  return undefined;
}

/**
 * Query cache adapter with single-flight loading, immutable snapshots,
 * generation-based invalidation, stale-while-revalidate, and transaction-aware
 * post-commit invalidation.
 */
export class QueryCacheCoordinator {
  constructor(cache, options = {}) {
    if (!cache) throw new TypeError('QueryCacheCoordinator requires a cache backend.');
    this.cache = cache;
    this.prefix = options.prefix || 'rawmongo:qcache';
    this.cloneOnRead = options.cloneOnRead !== false;
    this.cloneOnWrite = options.cloneOnWrite !== false;
    this.defaultStaleSeconds = Math.max(0, Number(options.staleSeconds || 0));
    this.negativeTTLSeconds = Math.max(0, Number(options.negativeTTLSeconds || 0));
    this._inflight = new Map();
    this._generations = new Map();
    this._transactionInvalidations = new WeakMap();
    this._pendingTransactions = new Set();
    this._stats = { hits: 0, misses: 0, staleHits: 0, loads: 0, coalesced: 0, invalidations: 0, deferredInvalidations: 0, rolledBackInvalidations: 0, errors: 0 };
  }

  async getOrFetch(baseKey, loader, ttlSeconds, options = {}) {
    if (typeof loader !== 'function') throw new TypeError('getOrFetch requires a loader function.');
    const tags = this._normalizeTags(options.tags);
    const key = await this.key(baseKey, tags);
    const now = Date.now();
    const cached = await this._get(key);
    if (cached && cached.expiresAt > now) {
      this._stats.hits++;
      return this._owned(cached.value);
    }
    if (cached && cached.staleUntil > now && options.staleWhileRevalidate !== false) {
      this._stats.staleHits++;
      void this._load(key, loader, ttlSeconds, tags, options).catch(() => {});
      return this._owned(cached.value);
    }
    this._stats.misses++;
    return this._load(key, loader, ttlSeconds, tags, options);
  }

  async remember(baseKey, ttlSeconds, loader, options = {}) {
    return this.getOrFetch(baseKey, loader, ttlSeconds, options);
  }

  async key(baseKey, tags = []) {
    const generations = [];
    for (const tag of this._normalizeTags(tags)) generations.push([tag, await this.generation(tag)]);
    return `${this.prefix}:${canonicalHash({ baseKey, generations })}`;
  }

  async generation(tag) {
    const name = String(tag);
    if (this._generations.has(name)) return this._generations.get(name);
    const stored = await this._get(`${this.prefix}:generation:${name}`);
    const value = Number(stored?.value ?? stored ?? 0) || 0;
    this._generations.set(name, value);
    return value;
  }

  async invalidate(tags, options = {}) {
    const list = this._normalizeTags(tags);
    if (!list.length) return 0;
    const session = options.session || getMongoContext()?.session;
    if (session?.inTransaction && typeof session.afterCommit === 'function' && options.immediate !== true) {
      return this._deferInvalidation(session, list, options);
    }

    for (const tag of list) {
      let value;
      if (typeof this.cache.incr === 'function') value = Number(await this.cache.incr(`${this.prefix}:generation:${tag}`)) || 0;
      else {
        value = (await this.generation(tag)) + 1;
        await this._set(`${this.prefix}:generation:${tag}`, { value, expiresAt: Number.MAX_SAFE_INTEGER, staleUntil: Number.MAX_SAFE_INTEGER });
      }
      this._generations.set(tag, value);
    }

    // Use RawNode Cache generational tags when available, without requiring it.
    try {
      if (typeof this.cache.flushTags === 'function') await this.cache.flushTags(list);
      else if (typeof this.cache.repository === 'function') await this.cache.repository().flushTags(list);
    } catch { /* generation bump already invalidated local fingerprints */ }
    this._stats.invalidations += list.length;
    return list.length;
  }

  invalidateForCommand(dbName, command, options = {}) {
    const collection = command?.insert ?? command?.update ?? command?.delete ?? command?.findAndModify
      ?? command?.create ?? command?.drop ?? command?.createIndexes ?? command?.dropIndexes ?? null;
    const tags = [`db:${dbName}`];
    if (collection && typeof collection === 'string') tags.push(`collection:${dbName}.${collection}`);
    return this.invalidate(tags, options);
  }

  async forget(baseKey, tags = []) { return this._delete(await this.key(baseKey, tags)); }
  snapshot() { return Object.freeze({ ...this._stats, inflight: this._inflight.size, pendingTransactions: this._pendingTransactions.size, generations: Object.fromEntries(this._generations) }); }
  async close() { this._inflight.clear(); this._pendingTransactions.clear(); this._transactionInvalidations = new WeakMap(); }

  _deferInvalidation(session, tags, options = {}) {
    let record = this._transactionInvalidations.get(session);
    if (!record) {
      record = { tags: new Set(), options: { ...options }, registeredAt: Date.now() };
      this._transactionInvalidations.set(session, record);
      this._pendingTransactions.add(session);
      session.afterCommit(async () => {
        const current = this._transactionInvalidations.get(session);
        this._transactionInvalidations.delete(session);
        this._pendingTransactions.delete(session);
        if (!current?.tags?.size) return 0;
        return this.invalidate(Array.from(current.tags), {
          ...current.options,
          session: null,
          immediate: true,
        });
      }, {
        name: 'rawmongo.query-cache.invalidate',
        policy: options.failurePolicy || options.policy || 'propagate',
      });
      session.afterRollback(() => {
        const current = this._transactionInvalidations.get(session);
        this._transactionInvalidations.delete(session);
        this._pendingTransactions.delete(session);
        this._stats.rolledBackInvalidations += current?.tags?.size || 0;
      }, {
        name: 'rawmongo.query-cache.discard',
        policy: 'isolate',
      });
    }
    for (const tag of tags) record.tags.add(tag);
    record.options = { ...record.options, ...options };
    this._stats.deferredInvalidations += tags.length;
    return 0;
  }

  _normalizeTags(tags) { return Array.from(new Set((Array.isArray(tags) ? tags : [tags]).filter(Boolean).map(String))).sort(); }
  _owned(value) { return this.cloneOnRead ? deepClone(value) : value; }

  async _load(key, loader, ttlSeconds, tags, options) {
    if (this._inflight.has(key)) { this._stats.coalesced++; return this._owned(await this._inflight.get(key)); }
    const promise = (async () => {
      this._stats.loads++;
      const value = await loader();
      const ttl = value == null && this.negativeTTLSeconds > 0 ? this.negativeTTLSeconds : Number(ttlSeconds || 0);
      const now = Date.now();
      const staleSeconds = Number(options.staleSeconds ?? this.defaultStaleSeconds);
      const envelope = {
        value: this.cloneOnWrite ? deepClone(value) : value,
        tags,
        createdAt: now,
        expiresAt: ttl > 0 ? now + secondsToMS(ttl) : Number.MAX_SAFE_INTEGER,
        staleUntil: ttl > 0 ? now + secondsToMS(ttl + Math.max(0, staleSeconds)) : Number.MAX_SAFE_INTEGER,
      };
      await this._set(key, envelope, ttl > 0 ? ttl + Math.max(0, staleSeconds) : 0);
      return envelope.value;
    })();
    this._inflight.set(key, promise);
    try { return this._owned(await promise); }
    catch (error) { this._stats.errors++; throw error; }
    finally { this._inflight.delete(key); }
  }

  async _get(key) { return call(this.cache, ['get'], key); }
  async _set(key, value, ttlSeconds = 0) {
    const result = await call(this.cache, ['set', 'put'], key, value, ttlSeconds);
    return result;
  }
  async _delete(key) { return call(this.cache, ['del', 'delete', 'forget'], key); }
}

export function createQueryCache(cache, options = {}) { return new QueryCacheCoordinator(cache, options); }
