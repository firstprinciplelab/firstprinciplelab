'use strict';

// src/cache/repository.js
// Immutable, fluent, generation-aware cache repository.

import { parseDurationSeconds, parseDurationMs } from './support/duration.js';
import { buildScopedKey, normalizeKeyPart, stableStringify } from './support/key.js';
import { RedisCacheLock, LocalCacheLock, CacheLockTimeoutError } from './locks/redis-lock.js';

const EMPTY = Object.freeze([]);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function normalizeTags(tags) {
  if (tags == null) return [];
  const list = Array.isArray(tags) ? tags : [tags];
  return Array.from(new Set(list.flat(Infinity).map((tag) => String(tag).trim()).filter(Boolean))).sort();
}

function entriesFrom(value) {
  if (value instanceof Map) return Array.from(value.entries());
  if (Array.isArray(value)) return value;
  if (isPlainObject(value)) return Object.entries(value);
  return [];
}

function parseRememberArgs(ttlOrOptions, fetcher, maybeOptions) {
  if (typeof ttlOrOptions === 'function') {
    return { ttl: undefined, fetcher: ttlOrOptions, options: isPlainObject(fetcher) ? fetcher : {} };
  }
  if (isPlainObject(ttlOrOptions)) {
    return { ttl: ttlOrOptions.ttl, fetcher, options: { ...ttlOrOptions, ...(maybeOptions || {}) } };
  }
  return { ttl: ttlOrOptions, fetcher, options: maybeOptions || {} };
}

function freezeContext(context) {
  const output = {
    tenant: context.tenant ?? null,
    namespace: context.namespace ?? null,
    prefix: context.prefix || 'rncache',
    tags: Object.freeze(normalizeTags(context.tags)),
    ttl: context.ttl,
    swr: context.swr ? Object.freeze({ ...context.swr }) : null,
    jitter: context.jitter,
    codec: context.codec ?? null,
    consistency: context.consistency ?? null,
    durability: context.durability ?? null,
    failurePolicy: context.failurePolicy || 'open',
    timeoutMs: context.timeoutMs ?? null,
    signal: context.signal ?? null,
    l2: context.l2 !== false,
    bypass: context.bypass === true,
  };
  return Object.freeze(output);
}

function resultValue(meta, fallback = undefined) {
  return meta?.hit ? meta.value : fallback;
}

function safePromise(value) {
  return value && typeof value.then === 'function' ? value : Promise.resolve(value);
}

/**
 * CacheRepository is an immutable, tenant/tag/namespace-aware cache facade.
 * Every fluent method returns a new repository; the shared manager and engines
 * are never mutated by fluent context changes.
 */
export class CacheRepository {
  constructor(manager, storeName = null, context = {}) {
    if (!manager) throw new TypeError('CacheRepository requires a CacheManager.');
    this.manager = manager;
    this.storeName = String(storeName || manager.defaultStore || 'default');
    this.context = freezeContext({
      tenant: null,
      namespace: null,
      prefix: manager.keyPrefix || 'rncache',
      tags: EMPTY,
      ttl: undefined,
      swr: null,
      jitter: undefined,
      codec: null,
      consistency: null,
      durability: null,
      failurePolicy: 'open',
      timeoutMs: null,
      signal: null,
      l2: true,
      bypass: false,
      ...context,
    });
    Object.freeze(this);
  }

  get cache() { return this.manager.store(this.storeName); }

  clone(patch = {}) {
    const nextStore = patch.storeName == null ? this.storeName : String(patch.storeName);
    const contextPatch = patch.context && isPlainObject(patch.context)
      ? patch.context
      : Object.fromEntries(Object.entries(patch).filter(([key]) => key !== 'storeName'));
    return new CacheRepository(this.manager, nextStore, { ...this.context, ...contextPatch });
  }

  store(name) { return this.clone({ storeName: name }); }
  tenant(id) { return this.clone({ tenant: id == null ? null : String(id) }); }
  forTenant(id) { return this.tenant(id); }
  forCurrentContext(options = {}) {
    const current = this.manager.context?.current?.() || {};
    let repository = this;
    if (current.tenant != null) repository = repository.tenant(current.tenant);
    if (options.namespace !== false && current.namespace != null) repository = repository.namespace(current.namespace);
    if (options.tags !== false && current.tags?.length) repository = repository.tags(current.tags);
    if (options.signal !== false && current.signal) repository = repository.signal(current.signal);
    return repository;
  }

  forCurrentTenant() {
    const tenant = this.manager.context?.tenant?.();
    return tenant == null ? this : this.tenant(tenant);
  }
  namespace(name) { return this.clone({ namespace: name == null ? null : String(name) }); }
  ns(name) { return this.namespace(name); }
  within(name) { return this.namespace(name); }
  prefix(prefix) { return this.clone({ prefix: prefix || 'rncache' }); }
  withPrefix(prefix) { return this.prefix(prefix); }
  tags(tags) { return this.clone({ tags: normalizeTags([...(this.context.tags || EMPTY), ...normalizeTags(tags)]) }); }
  withTags(tags) { return this.tags(tags); }
  tag(tag) { return this.tags(tag); }
  withoutTags(tags) {
    const removed = new Set(normalizeTags(tags));
    return this.clone({ tags: (this.context.tags || EMPTY).filter((tag) => !removed.has(tag)) });
  }
  untagged() { return this.clone({ tags: EMPTY }); }
  ttl(value) { return this.clone({ ttl: value }); }
  expiresIn(value) { return this.ttl(value); }
  swr(value) { return this.clone({ swr: value == null ? null : (isPlainObject(value) ? value : { staleFor: value }) }); }
  staleFor(value) { return this.swr(value); }
  jitter(value) { return this.clone({ jitter: value }); }
  codec(name) { return this.clone({ codec: name == null ? null : String(name) }); }
  consistency(policy) { return this.clone({ consistency: policy == null ? null : String(policy) }); }
  durability(policy) { return this.clone({ durability: policy == null ? null : String(policy) }); }
  failOpen() { return this.clone({ failurePolicy: 'open' }); }
  failClosed() { return this.clone({ failurePolicy: 'closed' }); }
  timeout(value) { return this.clone({ timeoutMs: value == null ? null : parseDurationMs(value, 0) }); }
  signal(signal) { return this.clone({ signal: signal || null }); }
  onlyL1() { return this.clone({ l2: false }); }
  bypass(enabled = true) { return this.clone({ bypass: enabled === true }); }

  _keyVersioning() {
    const config = this.manager.configSnapshot?.cacheConfig?.keyVersioning || {};
    return {
      enabled: config.enabled !== false,
      legacyFallback: config.legacyFallback !== false,
      readRepair: config.readRepair !== false,
    };
  }

  /** Compatibility helper retained from the V1 repository surface. */
  async _tagVersionParts() {
    const tags = normalizeTags(this.context.tags);
    if (!tags.length) return [];
    const versions = await this.manager.tagSet(this.storeName).versions(tags);
    return tags.map((tag, index) => `${normalizeKeyPart(tag)}@${versions[index] || 1}`);
  }

  async _compileScope() {
    const tags = normalizeTags(this.context.tags);
    const tagPartsPromise = tags.length
      ? this.manager.tagSet(this.storeName).versions(tags).then((versions) => tags.map((tag, index) => `${normalizeKeyPart(tag)}@${versions[index] || 1}`))
      : Promise.resolve(EMPTY);

    const versioning = this._keyVersioning();
    const epochPromise = versioning.enabled
      ? this.manager.epochSet(this.storeName).versions(this.storeName, this.context.namespace)
      : Promise.resolve({ store: null, namespace: null });

    const [tagParts, epoch] = await Promise.all([tagPartsPromise, epochPromise]);
    const epochs = versioning.enabled
      ? [`store@${epoch.store || 1}`, ...(this.context.namespace ? [`namespace@${epoch.namespace || 1}`] : [])]
      : EMPTY;

    return Object.freeze({
      storeName: this.storeName,
      tenant: this.context.tenant,
      namespace: this.context.namespace,
      prefix: this.context.prefix,
      tags: Object.freeze(tagParts),
      epochs: Object.freeze(epochs),
      versioning,
      maxKeyBytes: this.cache.options?.maxKeyBytes,
    });
  }

  _physical(scope, key, { legacy = false } = {}) {
    return buildScopedKey({
      store: scope.storeName,
      tenant: scope.tenant,
      namespace: scope.namespace,
      epochs: legacy ? EMPTY : scope.epochs,
      tags: scope.tags,
      key,
      prefix: scope.prefix,
      maxKeyBytes: scope.maxKeyBytes,
    });
  }

  async key(key) { return this._physical(await this._compileScope(), key); }
  async legacyKey(key) { return this._physical(await this._compileScope(), key, { legacy: true }); }

  ttlSeconds(value = this.context.ttl, fallback = undefined) {
    if (value === undefined || value === null) return fallback;
    return parseDurationSeconds(value, fallback ?? 0);
  }

  _operationOptions(options = {}) {
    const swr = options.swr ?? this.context.swr ?? null;
    const jitter = options.jitter ?? this.context.jitter ?? this.cache.options?.ttlJitter;
    const consistency = options.consistency ?? this.context.consistency ?? this.context.durability ?? undefined;
    const signal = options.signal ?? this.context.signal ?? undefined;
    const timeoutMs = options.timeoutMs ?? this.context.timeoutMs ?? undefined;
    const codec = options.codec ?? this.context.codec ?? undefined;
    const l2 = options.l2 ?? this.context.l2;
    return { ...options, swr, jitter, consistency, signal, timeoutMs, codec, l2 };
  }

  async _guard(operation, fallback) {
    try { return await operation(); }
    catch (error) {
      if (this.context.failurePolicy === 'closed') throw error;
      try { this.manager.logger?.warn?.(`[CacheRepository:${this.storeName}] Cache operation failed open.`, error); } catch {}
      return typeof fallback === 'function' ? fallback(error) : fallback;
    }
  }

  async _readPhysical(physical, options = {}) {
    if (options.l2 === false || this.context.l2 === false) {
      return this.cache.getWithMeta(physical, options);
    }
    if (typeof this.cache.getAsyncWithMeta === 'function') return this.cache.getAsyncWithMeta(physical, options);
    const value = typeof this.cache.getAsync === 'function' ? await this.cache.getAsync(physical, options) : this.cache.get(physical, options);
    return { hit: value !== undefined, value, source: 'unknown' };
  }

  async _readCompiled(scope, logicalKey, options = {}) {
    if (this.context.bypass || options.bypass === true) return { hit: false, value: undefined, source: 'bypass' };
    const operationOptions = this._operationOptions(options);
    const physical = this._physical(scope, logicalKey);
    let meta = await this._readPhysical(physical, operationOptions);
    if (meta.hit || !scope.versioning.enabled || !scope.versioning.legacyFallback) return { ...meta, key: physical, logicalKey };

    const legacy = this._physical(scope, logicalKey, { legacy: true });
    if (legacy === physical) return { ...meta, key: physical, logicalKey };
    const legacyMeta = await this._readPhysical(legacy, operationOptions);
    if (!legacyMeta.hit) return { ...meta, key: physical, logicalKey, legacyKey: legacy };

    if (scope.versioning.readRepair && options.readRepair !== false) {
      const ttlSeconds = legacyMeta.ttlMs > 0 ? Math.max(1, Math.ceil(legacyMeta.ttlMs / 1000)) : (legacyMeta.ttlMs === -1 ? 0 : this.ttlSeconds(undefined, 0));
      const repair = safePromise(this.cache.setAsync?.(physical, legacyMeta.value, ttlSeconds, {
        ...operationOptions,
        swr: legacyMeta.staleTtlMs > 0 ? { staleFor: Math.ceil(legacyMeta.staleTtlMs / 1000) } : operationOptions.swr,
        waitL2: false,
        emit: false,
      }) ?? this.cache.set(physical, legacyMeta.value, ttlSeconds, operationOptions));
      this.manager.trackBackground?.(repair, 'legacy-read-repair') || repair.catch(() => {});
    }
    return { ...legacyMeta, key: physical, legacyKey: legacy, logicalKey, migrated: true };
  }

  async getWithMeta(key, options = {}) {
    const scope = await this._compileScope();
    return this._guard(() => this._readCompiled(scope, key, options), { hit: false, value: undefined, source: 'error' });
  }

  async getEntry(key, options = {}) { return this.getWithMeta(key, options); }
  async get(key, options = {}) { return resultValue(await this.getWithMeta(key, options)); }

  async put(key, value, ttl = this.context.ttl, options = {}) {
    if (this.context.bypass || options.bypass === true) return true;
    const scope = await this._compileScope();
    const physical = this._physical(scope, key);
    const operationOptions = this._operationOptions(options);
    const waitL2 = operationOptions.waitL2 ?? (this.manager.invalidationEnabled && this.cache.useRedis && operationOptions.l2 !== false);

    return this._guard(async () => {
      if (typeof this.cache.setAsync === 'function') await this.cache.setAsync(physical, value, this.ttlSeconds(ttl), { ...operationOptions, waitL2 });
      else this.cache.set(physical, value, this.ttlSeconds(ttl), operationOptions);
      await this.manager.publishInvalidation('key', {
        store: this.storeName,
        key: physical,
        legacyKey: scope.versioning.legacyFallback ? this._physical(scope, key, { legacy: true }) : null,
        reason: options.reason || 'put',
        sourceMutation: true,
      });
      return true;
    }, true);
  }

  async set(key, value, ttl = this.context.ttl, options = {}) { return this.put(key, value, ttl, options); }
  async forever(key, value, options = {}) { return this.put(key, value, 0, options); }

  async remember(key, ttlOrOptions, fetcher, maybeOptions) {
    const parsed = parseRememberArgs(ttlOrOptions, fetcher, maybeOptions);
    if (typeof parsed.fetcher !== 'function') throw new TypeError('CacheRepository.remember() requires a fetcher function.');
    const ttl = parsed.ttl ?? this.context.ttl;
    const options = this._operationOptions(parsed.options || {});
    if (this.context.bypass || options.bypass === true) return parsed.fetcher({ signal: options.signal, key, cache: this });

    const scope = await this._compileScope();
    const existing = await this._guard(() => this._readCompiled(scope, key, { ...options, allowStale: false }), { hit: false });
    if (existing.hit) return existing.value;
    const physical = this._physical(scope, key);

    if (options.lock) return this._rememberWithLock(scope, key, physical, ttl, parsed.fetcher, options);

    return this._guard(() => this.cache.getOrFetch(physical, parsed.fetcher, this.ttlSeconds(ttl), {
      ...options,
      staleWhileRevalidate: !!(options.staleWhileRevalidate || options.swr),
      cacheUndefined: options.cacheUndefined === true,
      waitL2: options.waitL2 ?? (this.manager.invalidationEnabled && this.cache.useRedis),
    }), async () => parsed.fetcher({ signal: options.signal, key, cache: this }));
  }

  async rememberForever(key, fetcher, options = {}) { return this.remember(key, { ...options, ttl: 0 }, fetcher); }

  async rememberNullable(key, ttlOrOptions, fetcher, maybeOptions) {
    const parsed = parseRememberArgs(ttlOrOptions, fetcher, maybeOptions);
    return this.remember(key, { ...(parsed.options || {}), ttl: parsed.ttl, cacheUndefined: true }, parsed.fetcher);
  }

  async rememberMissing(key, ttlOrOptions, fetcher, maybeOptions) {
    const parsed = parseRememberArgs(ttlOrOptions, fetcher, maybeOptions);
    return this.remember(key, {
      ...(parsed.options || {}),
      ttl: parsed.ttl,
      cacheUndefined: true,
      negative: true,
    }, parsed.fetcher);
  }

  async flexible(key, windows, fetcher, options = {}) {
    const [fresh, stale] = Array.isArray(windows) ? windows : [windows, null];
    return this.remember(key, {
      ...options,
      ttl: fresh,
      swr: stale ? { staleFor: stale } : null,
      staleWhileRevalidate: true,
    }, fetcher);
  }

  async _rememberWithLock(scope, logicalKey, physical, ttl, fetcher, options) {
    const stale = await this._readCompiled(scope, logicalKey, { ...options, allowStale: true, quiet: true });
    if (stale.hit && !stale.stale) return stale.value;
    const lockCfg = isPlainObject(options.lock) ? options.lock : {};
    const wait = lockCfg.wait || lockCfg.block || '250ms';
    const lockTtl = lockCfg.ttl || '10s';
    const staleIfLocked = lockCfg.staleIfLocked !== false;
    const lock = this.lock(`rebuild:${physical}`, lockTtl, lockCfg);

    try {
      return await lock.block(wait, async (lease) => {
        const again = await this._readPhysical(physical, options);
        if (again.hit && !again.stale) return again.value;
        lease?.assertOwned?.();
        const value = await fetcher({ signal: options.signal, key: logicalKey, cache: this, lease });
        lease?.assertOwned?.();
        await this.put(logicalKey, value, ttl, options);
        return value;
      });
    } catch (error) {
      if (error instanceof CacheLockTimeoutError && staleIfLocked && stale.hit) return stale.value;
      if (options.staleIfError && stale.hit) return stale.value;
      throw error;
    }
  }

  async refresh(key, ttlOrOptions, fetcher, maybeOptions) {
    const parsed = parseRememberArgs(ttlOrOptions, fetcher, maybeOptions);
    if (typeof parsed.fetcher !== 'function') throw new TypeError('CacheRepository.refresh() requires a fetcher function.');
    const options = this._operationOptions(parsed.options || {});
    const value = await parsed.fetcher({ signal: options.signal, key, cache: this });
    await this.put(key, value, parsed.ttl ?? this.context.ttl, options);
    return value;
  }

  async rememberMany(keys, ttlOrOptions, fetcher, maybeOptions) {
    const parsed = parseRememberArgs(ttlOrOptions, fetcher, maybeOptions);
    if (typeof parsed.fetcher !== 'function') throw new TypeError('CacheRepository.rememberMany() requires a fetcher function.');
    const list = Array.from(keys || []);
    const options = parsed.options || {};
    const concurrency = Math.max(1, Math.min(1_024, Number(options.concurrency) || 16));
    const output = {};
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, async () => {
      while (cursor < list.length) {
        const index = cursor++;
        const key = list[index];
        output[String(key)] = await this.remember(key, { ...options, ttl: parsed.ttl }, (context) => parsed.fetcher(key, context));
      }
    }));
    return output;
  }

  async warm(entries, ttl = this.context.ttl, options = {}) {
    if (typeof entries === 'function') return entries(this);
    const pairs = entriesFrom(entries);
    if (!pairs.length) return { warmed: 0, failed: [] };
    const failed = [];
    let warmed = 0;
    for (const [key, valueOrFetcher] of pairs) {
      try {
        const value = typeof valueOrFetcher === 'function' ? await valueOrFetcher({ key, cache: this, signal: options.signal }) : valueOrFetcher;
        await this.put(key, value, ttl, options);
        warmed++;
      } catch (error) {
        failed.push({ key: String(key), code: error?.code || null, message: error?.message || String(error) });
        if (options.failFast) throw error;
      }
    }
    return { warmed, failed };
  }

  async pull(key, fallback = undefined) {
    const meta = await this.getWithMeta(key);
    if (!meta.hit) return fallback;
    await this.forget(key);
    return meta.value;
  }

  async forget(key, options = {}) {
    const scope = await this._compileScope();
    const physical = this._physical(scope, key);
    const legacy = scope.versioning.legacyFallback ? this._physical(scope, key, { legacy: true }) : null;
    const operationOptions = this._operationOptions(options);
    const deleted = this.cache.del(physical, operationOptions);
    if (legacy && legacy !== physical) this.cache.del(legacy, operationOptions);
    await this.manager.publishInvalidation('keys', { store: this.storeName, keys: [physical, legacy].filter(Boolean), reason: options.reason || 'forget' });
    return deleted;
  }

  async del(key, options = {}) { return this.forget(key, options); }
  async delete(key, options = {}) { return this.forget(key, options); }

  async many(keys, options = {}) {
    const list = Array.from(keys || []);
    const scope = await this._compileScope();
    const physical = list.map((key) => this._physical(scope, key));
    const operationOptions = this._operationOptions(options);
    const values = this.context.bypass || options.bypass === true
      ? Object.create(null)
      : await this._guard(() => this.cache.many(physical, operationOptions), Object.create(null));
    const output = {};
    const legacyMisses = [];

    for (let index = 0; index < list.length; index++) {
      const value = values[String(physical[index])];
      output[String(list[index])] = value;
      if (value === undefined && scope.versioning.enabled && scope.versioning.legacyFallback) legacyMisses.push(index);
    }

    if (legacyMisses.length) {
      const legacyKeys = legacyMisses.map((index) => this._physical(scope, list[index], { legacy: true }));
      const legacyValues = await this._guard(() => this.cache.many(legacyKeys, operationOptions), Object.create(null));
      for (let offset = 0; offset < legacyMisses.length; offset++) {
        const index = legacyMisses[offset];
        const value = legacyValues[String(legacyKeys[offset])];
        if (value !== undefined) output[String(list[index])] = value;
      }
    }
    return output;
  }

  async getMany(keys, options = {}) { return this.many(keys, options); }

  async putMany(entries, ttl = this.context.ttl, options = {}) {
    const pairs = entriesFrom(entries);
    if (!pairs.length || this.context.bypass || options.bypass === true) return pairs.length;
    const scope = await this._compileScope();
    const physicalPairs = pairs.map(([key, value]) => [this._physical(scope, key), value]);
    const operationOptions = this._operationOptions(options);
    const waitL2 = operationOptions.waitL2 ?? (this.manager.invalidationEnabled && this.cache.useRedis && operationOptions.l2 !== false);
    const count = typeof this.cache.putManyAsync === 'function'
      ? await this._guard(() => this.cache.putManyAsync(physicalPairs, this.ttlSeconds(ttl), { ...operationOptions, waitL2 }), 0)
      : this.cache.putMany(Object.fromEntries(physicalPairs), this.ttlSeconds(ttl), operationOptions);
    await this.manager.publishInvalidation('keys', { store: this.storeName, keys: physicalPairs.map(([key]) => key), reason: options.reason || 'putMany', sourceMutation: true });
    return count;
  }

  async setMany(entries, ttl = this.context.ttl, options = {}) { return this.putMany(entries, ttl, options); }

  async delMany(keys, options = {}) {
    const list = Array.from(keys || []);
    const scope = await this._compileScope();
    const physical = list.map((key) => this._physical(scope, key));
    const legacy = scope.versioning.legacyFallback ? list.map((key) => this._physical(scope, key, { legacy: true })) : EMPTY;
    const operationOptions = this._operationOptions(options);
    const count = this.cache.delMany(physical, operationOptions);
    if (legacy.length) this.cache.delMany(legacy, operationOptions);
    await this.manager.publishInvalidation('keys', { store: this.storeName, keys: Array.from(new Set([...physical, ...legacy])), reason: options.reason || 'delMany' });
    return count;
  }

  async deleteMany(keys, options = {}) { return this.delMany(keys, options); }

  async has(key) { return (await this.getWithMeta(key, { quiet: true })).hit; }

  async touch(key, ttl = this.context.ttl, options = {}) {
    const physical = await this.key(key);
    const result = this.cache.touch(physical, this.ttlSeconds(ttl), this._operationOptions(options));
    if (result) await this.manager.publishInvalidation('key', { store: this.storeName, key: physical, reason: options.reason || 'touch', sourceMutation: true });
    return result;
  }

  async persist(key, options = {}) {
    const physical = await this.key(key);
    const result = this.cache.persist(physical, this._operationOptions(options));
    if (result) await this.manager.publishInvalidation('key', { store: this.storeName, key: physical, reason: options.reason || 'persist', sourceMutation: true });
    return result;
  }

  async ttlOf(key) { return this.cache.ttlOf(await this.key(key)); }
  async ttlMs(key) { return this.cache.ttlMs(await this.key(key)); }
  async expiresAt(key) {
    const ttl = await this.ttlMs(key);
    return ttl < 0 ? null : new Date(Date.now() + ttl);
  }

  async flush() {
    const tags = normalizeTags(this.context.tags);
    if (tags.length) return this.flushTags(tags);
    if (this.context.namespace) return this.flushNamespace(this.context.namespace);
    return this.manager.flushStore(this.storeName);
  }

  async flushTags(tags = this.context.tags) {
    const list = normalizeTags(tags);
    const versions = await this.manager.tagSet(this.storeName).flush(list);
    await this.manager.publishInvalidation('tags', { store: this.storeName, tags: list, versions });
    return versions;
  }

  async flushNamespace(namespace = this.context.namespace) {
    if (!namespace) throw new TypeError('CacheRepository.flushNamespace() requires a namespace.');
    return this.manager.flushNamespace(this.storeName, namespace);
  }

  lock(key, ttl = '10s', options = {}) {
    const physical = `${this.context.prefix}:lock:${this.storeName}:${normalizeKeyPart(key)}`;
    if (this.cache.useRedis && this.cache.redis) {
      const l2Key = this.cache._l2Key ? this.cache._l2Key(physical) : physical;
      const strictAtomic = options.strictAtomic ?? ['production', 'strict'].includes(this.cache.options.profile);
      return new RedisCacheLock(this.cache.redis, l2Key, ttl, { signal: this.context.signal, ...options, strictAtomic });
    }
    return new LocalCacheLock(physical, ttl, { signal: this.context.signal, ...options });
  }

  async increment(key, amount = 1, ttl = this.context.ttl, options = {}) {
    const physical = await this.key(key);
    const operationOptions = this._operationOptions(options);
    const value = typeof this.cache.incrementAsync === 'function'
      ? await this.cache.incrementAsync(physical, amount, this.ttlSeconds(ttl), operationOptions)
      : this.cache.increment(physical, amount, this.ttlSeconds(ttl), operationOptions);
    await this.manager.publishInvalidation('key', { store: this.storeName, key: physical, reason: options.reason || 'increment', sourceMutation: true });
    return value;
  }

  async decrement(key, amount = 1, ttl = this.context.ttl, options = {}) { return this.increment(key, -Math.abs(Number(amount || 1)), ttl, options); }

  async compareAndSet(key, expected, value, ttl = this.context.ttl, options = {}) {
    const physical = await this.key(key);
    const result = await this.cache.compareAndSet(physical, expected, value, this.ttlSeconds(ttl), this._operationOptions(options));
    if (result) await this.manager.publishInvalidation('key', { store: this.storeName, key: physical, reason: 'compareAndSet', sourceMutation: true });
    return result;
  }

  async setIfAbsent(key, value, ttl = this.context.ttl, options = {}) {
    const physical = await this.key(key);
    const result = await this.cache.setIfAbsent(physical, value, this.ttlSeconds(ttl), this._operationOptions(options));
    if (result) await this.manager.publishInvalidation('key', { store: this.storeName, key: physical, reason: 'setIfAbsent', sourceMutation: true });
    return result;
  }

  async swap(key, value, ttl = this.context.ttl, options = {}) {
    const physical = await this.key(key);
    const previous = await this.cache.swap(physical, value, this.ttlSeconds(ttl), this._operationOptions(options));
    await this.manager.publishInvalidation('key', { store: this.storeName, key: physical, reason: 'swap', sourceMutation: true });
    return previous;
  }

  memoize(fn, options = {}) {
    if (typeof fn !== 'function') throw new TypeError('CacheRepository.memoize() requires a function.');
    const prefix = options.prefix || fn.name || 'anonymous';
    const repository = options.ttl == null ? this : this.ttl(options.ttl);
    return async function memoizedCacheFunction(...args) {
      const key = typeof options.key === 'function' ? await options.key(...args) : `${prefix}:${stableStringify(args)}`;
      return repository.remember(key, options, () => fn.apply(this, args));
    };
  }

  async inspect(key, options = {}) {
    const scope = await this._compileScope();
    const meta = await this._readCompiled(scope, key, { ...options, quiet: true, allowStale: true });
    return {
      store: this.storeName,
      logicalKey: key,
      physicalKey: this._physical(scope, key),
      legacyKey: scope.versioning.legacyFallback ? this._physical(scope, key, { legacy: true }) : null,
      context: { ...this.context, signal: this.context.signal ? '[AbortSignal]' : null },
      scope: { ...scope, versioning: { ...scope.versioning } },
      meta,
    };
  }

  explain() {
    return {
      store: this.storeName,
      context: { ...this.context, signal: this.context.signal ? '[AbortSignal]' : null },
      keyVersioning: this._keyVersioning(),
      capabilities: {
        redis: this.cache.useRedis,
        invalidation: this.manager.invalidationEnabled,
        atomicCounters: this.cache.useRedis,
        distributedLocks: this.cache.useRedis,
      },
    };
  }

  stats() { return this.cache.getStats(); }
  info(options) { return this.cache.info(options); }
  health() { return this.cache.health(); }
  metrics() { return this.cache.metrics(); }
  prometheus(prefix) { return this.cache.prometheus(prefix, { store: this.storeName }); }
}

export default CacheRepository;
