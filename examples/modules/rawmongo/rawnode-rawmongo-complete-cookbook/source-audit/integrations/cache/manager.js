'use strict';

// src/cache/manager.js
// Enterprise cache-store coordinator. The manager owns framework integration,
// immutable repositories, generations, invalidation, warmers and lifecycle;
// RawNodeCache remains the canonical primitive engine for each store.

import { RawNodeCache } from './RawNodeCache.js';
import { CacheRepository } from './repository.js';
import { CacheTagSet } from './tags/tag-set.js';
import { CacheEpochSet } from './epochs/epoch-set.js';
import { CacheContext } from './context/CacheContext.js';
import { RedisCacheInvalidationBus } from './invalidation/redis-bus.js';
import { parseDurationSeconds, parseDurationMs } from './support/duration.js';
import { keyPreview, normalizeKeyPart } from './support/key.js';
import {
  CacheDoctorCommand,
  CacheStatsCommand,
  CacheClearCommand,
  CacheForgetCommand,
  CacheTagsFlushCommand,
  CacheStoresCommand,
  CacheInspectCommand,
  CacheWarmCommand,
  CacheInvalidationStatusCommand,
  CacheInvalidationReconcileCommand,
  CacheConfigCommand,
  CacheMetricsCommand,
  CacheLocksCommand,
  CachePruneCommand,
  CacheRefreshCommand,
  CacheBenchmarkCommand,
} from './console/commands.js';
import { CacheClosedError } from './errors.js';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const MANAGER_ONLY_KEYS = new Set([
  'default', 'driver', 'keyPrefix', 'prefix', 'stores', 'redis', 'invalidation',
  'instrumentation', 'keyVersioning', 'boot', 'warmers', 'route', 'view', 'model',
]);
const SECRET_NAMES = new Set([
  'password', 'pass', 'secret', 'token', 'apikey', 'api_key', 'privatekey',
  'private_key', 'signingkey', 'signing_key', 'key', 'credentials',
]);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function deepMerge(base, overlay) {
  const output = { ...(isPlainObject(base) ? base : {}) };
  for (const [key, value] of Object.entries(isPlainObject(overlay) ? overlay : {})) {
    output[key] = isPlainObject(value) && isPlainObject(output[key])
      ? deepMerge(output[key], value)
      : value;
  }
  return output;
}

function configGet(config, key, fallback = undefined) {
  try {
    if (config && typeof config.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  if (!config || !key) return fallback;
  let cursor = config;
  for (const part of String(key).split('.')) {
    if (cursor == null) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}

function safeResolve(app, key, fallback = null) {
  try {
    const value = app?.resolve?.(key) ?? app?.container?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch { return fallback; }
}

function envString(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return String(value).trim();
}

function envBool(name, fallback = false) {
  const value = envString(name);
  if (value === undefined) return fallback;
  const normalized = value.toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envNumber(name, fallback) {
  const value = envString(name);
  if (value === undefined) return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function normalizePrefix(value) {
  const prefix = String(value || '').trim().replace(/:+$/g, '');
  return prefix ? `${prefix}:` : '';
}

function storeEnvTag(storeName) {
  return String(storeName || 'default').toUpperCase().replace(/[^A-Z0-9]/g, '_');
}

function actualRedisClient(value) {
  if (value && typeof value.sendCommand === 'function') return value;
  if (value?.client && typeof value.client.sendCommand === 'function') return value.client;
  if (value?.redis && typeof value.redis.sendCommand === 'function') return value.redis;
  return null;
}

function redact(value, key = '', seen = new WeakSet(), depth = 0) {
  if (value == null || typeof value !== 'object') {
    if (SECRET_NAMES.has(String(key).toLowerCase())) return value == null ? value : '[redacted]';
    return value;
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return '[redacted]';
  if (typeof value.sendCommand === 'function') return '[RedisClient]';
  if (seen.has(value)) return '[Circular]';
  if (depth > 32) return '[MaxDepth]';
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((entry) => redact(entry, key, seen, depth + 1));
    const output = {};
    for (const [name, entry] of Object.entries(value)) {
      const normalized = name.toLowerCase();
      output[name] = SECRET_NAMES.has(normalized)
        || normalized.includes('password')
        || normalized.includes('secret')
        || normalized.endsWith('token')
        || normalized.includes('privatekey')
        || normalized.includes('private_key')
        ? (entry == null ? entry : '[redacted]')
        : redact(entry, name, seen, depth + 1);
    }
    return output;
  } finally { seen.delete(value); }
}

function pickStoreConfig(cacheConfig, name) {
  const stores = isPlainObject(cacheConfig?.stores) ? cacheConfig.stores : {};
  return isPlainObject(stores[name]) ? stores[name] : {};
}

function globalStorePolicy(cacheConfig) {
  const output = {};
  for (const [key, value] of Object.entries(cacheConfig || {})) {
    if (!MANAGER_ONLY_KEYS.has(key)) output[key] = value;
  }
  return output;
}

function stripRedisManagerFields(value) {
  const source = isPlainObject(value) ? { ...value } : {};
  for (const key of ['enabled', 'reuse', 'binding', 'client', 'prefix', 'l2Prefix', 'required']) delete source[key];
  return source;
}

function createEventsPlugin(app, storeName, enabled) {
  if (!enabled) return null;
  const dispatch = (event, payload) => {
    try {
      const events = safeResolve(app, 'events');
      const result = events?.dispatch?.(event, payload) ?? events?.emit?.(event, payload);
      result?.catch?.(() => {});
    } catch {}
  };
  return {
    onSet: (key, value) => dispatch('cache:set', { store: storeName, key: keyPreview(key), valueType: typeof value }),
    onDel: (key) => dispatch('cache:delete', { store: storeName, key: keyPreview(key) }),
    onEvict: (key) => dispatch('cache:evict', { store: storeName, key: keyPreview(key) }),
    onExpire: (key) => dispatch('cache:expire', { store: storeName, key: keyPreview(key) }),
    onHitStale: (key) => dispatch('cache:stale-hit', { store: storeName, key: keyPreview(key) }),
    onRevalidate: (key) => dispatch('cache:revalidate', { store: storeName, key: keyPreview(key) }),
    onL2Error: (error) => dispatch('cache:l2-error', { store: storeName, code: error?.code || null, message: error?.message || String(error) }),
  };
}

function timeoutPromise(timeoutMs, label) {
  let timer;
  const promise = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ timedOut: true, label }), timeoutMs);
    timer.unref?.();
  });
  return { promise, clear: () => clearTimeout(timer) };
}

export class CacheManager {
  constructor(app = null, options = {}) {
    this.app = app;
    this.options = options;
    this.logger = options.logger || safeResolve(app, 'logger', console) || console;
    this.context = options.context instanceof CacheContext ? options.context : new CacheContext(options.context || {});
    this.state = 'ready';
    this.startedAt = Date.now();
    this.closedAt = 0;

    this._stores = new Map();
    this._repositories = new Map();
    this._tagSets = new Map();
    this._epochSets = new Map();
    this._warmers = new Map();
    this._backgroundTasks = new Set();
    this._backgroundLabels = new Map();
    this._bus = null;
    this._busUnsubscribe = null;
    this._busStartPromise = null;
    this._closePromise = null;

    this._configSnapshot = this._resolveConfiguration();
    this.defaultStore = this._configSnapshot.defaultStore;
    this.keyPrefix = this._configSnapshot.keyPrefix;
  }

  get configSnapshot() { return this._configSnapshot; }

  _resolveConfiguration() {
    const config = safeResolve(this.app, 'config');
    const appConfig = configGet(config, 'app', {}) || {};
    const databaseConfig = configGet(config, 'database', {}) || {};
    const configured = configGet(config, 'cache', {}) || {};
    const cacheConfig = deepMerge(configured, this.options.config || {});
    const defaultStore = envString('CACHE_STORE', cacheConfig.default || cacheConfig.driver || 'app');
    const rawKeyPrefix = cacheConfig.keyPrefix || 'rncache';
    const keyPrefix = String(rawKeyPrefix).trim().replace(/:+$/g, '') || 'rncache';
    const instrumentation = {
      emitEvents: envBool('CACHE_EMIT_EVENTS', cacheConfig.instrumentation?.emitEvents !== false),
      logErrors: envBool('CACHE_LOG_ERRORS', cacheConfig.instrumentation?.logErrors !== false),
      logRedis: envBool('CACHE_LOG_REDIS', cacheConfig.instrumentation?.logRedis === true),
    };
    return Object.freeze({
      appConfig,
      databaseConfig,
      cacheConfig,
      defaultStore,
      keyPrefix,
      instrumentation,
      // Compatibility aliases retained for earlier manager consumers.
      appCfg: appConfig,
      databaseCfg: databaseConfig,
      cacheCfg: cacheConfig,
    });
  }

  get invalidationEnabled() {
    return this.configSnapshot.cacheConfig?.invalidation?.enabled === true;
  }

  configuredStores() {
    const names = Object.keys(this.configSnapshot.cacheConfig?.stores || {});
    if (!names.includes(this.defaultStore)) names.unshift(this.defaultStore);
    return Array.from(new Set(names));
  }

  instantiatedStores() { return Array.from(this._stores.keys()); }

  stores() {
    const configured = new Set(this.configuredStores());
    for (const name of this._stores.keys()) configured.add(name);
    return Array.from(configured, (name) => ({
      name,
      default: name === this.defaultStore,
      configured: Object.prototype.hasOwnProperty.call(this.configSnapshot.cacheConfig?.stores || {}, name) || name === this.defaultStore,
      instantiated: this._stores.has(name),
      state: this._stores.get(name)?.state || 'idle',
    }));
  }

  _resolveRedis(storeName, storeConfig) {
    const cacheConfig = this.configSnapshot.cacheConfig;
    const tag = storeEnvTag(storeName);
    const localSupplied = Object.prototype.hasOwnProperty.call(storeConfig, 'redis');
    const local = localSupplied ? storeConfig.redis : undefined;
    const global = cacheConfig.redis;

    if (local === false) return null;
    const direct = actualRedisClient(local) || actualRedisClient(global);

    const globalObject = isPlainObject(global) ? global : {};
    const localObject = isPlainObject(local) ? local : {};
    const descriptor = deepMerge(globalObject, localObject);
    const environmentOverride = envString(`CACHE_${tag}_REDIS_ENABLED`) ?? envString('CACHE_REDIS_ENABLED');
    let enabled;
    if (environmentOverride !== undefined) enabled = envBool(`CACHE_${tag}_REDIS_ENABLED`, envBool('CACHE_REDIS_ENABLED', false));
    else if (local === true) enabled = true;
    else if (localSupplied && isPlainObject(local) && typeof local.enabled === 'boolean') enabled = local.enabled;
    else if (typeof global === 'boolean') enabled = global;
    else if (typeof descriptor.enabled === 'boolean') enabled = descriptor.enabled;
    else enabled = !!direct;

    if (!enabled) return null;
    if (direct) return direct;

    const binding = descriptor.binding || 'redis';
    if (descriptor.reuse !== false || descriptor.binding) {
      for (const key of [binding, 'redis.client', 'redis']) {
        const candidate = actualRedisClient(safeResolve(this.app, key));
        if (candidate) return candidate;
      }
    }

    const redisOptions = stripRedisManagerFields(descriptor);
    redisOptions.host = envString(`CACHE_${tag}_REDIS_HOST`, envString('CACHE_REDIS_HOST', envString('REDIS_HOST', redisOptions.host)));
    redisOptions.port = envNumber(`CACHE_${tag}_REDIS_PORT`, envNumber('CACHE_REDIS_PORT', envNumber('REDIS_PORT', redisOptions.port)));
    const password = envString(`CACHE_${tag}_REDIS_PASSWORD`, envString('CACHE_REDIS_PASSWORD', envString('REDIS_PASSWORD', redisOptions.password)));
    if (password !== undefined) redisOptions.password = password;
    const db = envNumber(`CACHE_${tag}_REDIS_DB`, envNumber('CACHE_REDIS_DB', envNumber('REDIS_DB', redisOptions.db)));
    if (db !== undefined) redisOptions.db = db;
    return redisOptions;
  }

  _storeOptions(storeName) {
    const cacheConfig = this.configSnapshot.cacheConfig;
    const storeConfig = pickStoreConfig(cacheConfig, storeName);
    let options = deepMerge(globalStorePolicy(cacheConfig), storeConfig);
    if (isPlainObject(storeConfig.options)) options = deepMerge(options, storeConfig.options);
    delete options.options;

    if (options.stdTTL === undefined && options.ttl !== undefined) options.stdTTL = options.ttl;
    if (options.stdTTL === undefined) options.stdTTL = 0;
    options.storeName = storeName;

    const tag = storeEnvTag(storeName);
    options.stdTTL = envString(`CACHE_${tag}_TTL`, envString(`CACHE_${tag}_STD_TTL`, envString('CACHE_STD_TTL', options.stdTTL)));
    options.checkperiod = envNumber(`CACHE_${tag}_CHECKPERIOD`, envNumber('CACHE_CHECKPERIOD', options.checkperiod));
    options.maxItems = envNumber(`CACHE_${tag}_MAX_ITEMS`, envNumber('CACHE_MAX_ITEMS', options.maxItems));
    options.maxSize = envNumber(`CACHE_${tag}_MAX_SIZE`, envNumber('CACHE_MAX_SIZE', options.maxSize));
    options.policy = envString(`CACHE_${tag}_POLICY`, envString('CACHE_POLICY', options.policy));
    options.ttlEngine = envString(`CACHE_${tag}_TTL_ENGINE`, envString('CACHE_TTL_ENGINE', options.ttlEngine));
    options.ttlBudgetMs = envNumber(`CACHE_${tag}_TTL_BUDGET_MS`, envNumber('CACHE_TTL_BUDGET_MS', options.ttlBudgetMs));
    options.ttlMaxPerTick = envNumber(`CACHE_${tag}_TTL_MAX_PER_TICK`, envNumber('CACHE_TTL_MAX_PER_TICK', options.ttlMaxPerTick));

    const redis = this._resolveRedis(storeName, storeConfig);
    if (redis) {
      options.redis = redis;
      const explicit = storeConfig.l2Prefix
        ?? storeConfig.prefix
        ?? (isPlainObject(storeConfig.redis) ? storeConfig.redis.prefix || storeConfig.redis.l2Prefix : null)
        ?? cacheConfig.l2Prefix
        ?? cacheConfig.prefix
        ?? (isPlainObject(cacheConfig.redis) ? cacheConfig.redis.prefix || cacheConfig.redis.l2Prefix : null);
      const appName = envString('APP_NAME', this.configSnapshot.appConfig?.name || 'rawnode');
      const environment = envString('APP_ENV', envString('NODE_ENV', this.configSnapshot.appConfig?.env || 'production'));
      const base = normalizePrefix(explicit || `${appName}:${environment}:cache`);
      options.l2Prefix = base.endsWith(`${storeName}:`) ? base : `${base}${storeName}:`;
    } else {
      options.redis = false;
    }

    // Preserve explicitly supplied manager-level runtime primitives.
    for (const key of ['clock', 'random', 'sizeOf']) {
      if (Object.prototype.hasOwnProperty.call(this.options, key)) options[key] = this.options[key];
    }
    options.logger ||= this.logger;
    return options;
  }

  store(name = null) {
    if (this.state === 'closed' || this.state === 'closing') throw new CacheClosedError('manager.store');
    const storeName = String(name || this.defaultStore || 'app');
    if (this._stores.has(storeName)) return this._stores.get(storeName);

    const options = this._storeOptions(storeName);
    const cache = new RawNodeCache(options);
    const plugin = createEventsPlugin(this.app, storeName, this.configSnapshot.instrumentation.emitEvents);
    if (plugin) cache.use(plugin);

    if (this.configSnapshot.instrumentation.logErrors) {
      cache.on('cacheError', (error) => this.logger?.error?.(`[Cache:${storeName}]`, error));
      cache.on('error', (error) => this.logger?.error?.(`[Cache:${storeName}]`, error));
    }
    if (this.configSnapshot.instrumentation.logRedis && cache.useRedis) {
      cache.on('redis:ready', () => this.logger?.info?.(`[Cache:${storeName}] Redis L2 ready.`));
      cache.on('redis:reconnecting', () => this.logger?.warn?.(`[Cache:${storeName}] Redis L2 reconnecting.`));
    }

    this._stores.set(storeName, cache);
    return cache;
  }

  repository(name = null) {
    const storeName = String(name || this.defaultStore || 'app');
    if (!this._repositories.has(storeName)) this._repositories.set(storeName, new CacheRepository(this, storeName));
    return this._repositories.get(storeName);
  }

  repo(name = null) { return this.repository(name); }
  tags(tags) { return this.repository().tags(tags); }
  tenant(id) { return this.repository().tenant(id); }
  namespace(name) { return this.repository().namespace(name); }
  ttl(value) { return this.repository().ttl(value); }
  swr(value) { return this.repository().swr(value); }
  jitter(value) { return this.repository().jitter(value); }
  runWithContext(value, callback, ...args) { return this.context.run(value, callback, ...args); }
  forCurrentContext(store = null, options = {}) { return this.repository(store).forCurrentContext(options); }

  tagSet(storeName = null) {
    const name = String(storeName || this.defaultStore || 'app');
    if (!this._tagSets.has(name)) {
      const config = this.configSnapshot.cacheConfig?.tags || {};
      this._tagSets.set(name, new CacheTagSet(this.store(name), {
        ...config,
        prefix: config.prefix || `${this.keyPrefix}:tag:${name}`,
      }));
    }
    return this._tagSets.get(name);
  }

  epochSet(storeName = null) {
    const name = String(storeName || this.defaultStore || 'app');
    if (!this._epochSets.has(name)) {
      const config = this.configSnapshot.cacheConfig?.keyVersioning || {};
      this._epochSets.set(name, new CacheEpochSet(this.store(name), {
        ...config,
        prefix: config.epochPrefix || `${this.keyPrefix}:epoch:${name}`,
      }));
    }
    return this._epochSets.get(name);
  }

  registerWarmer(name, warmer, options = {}) {
    const key = String(name || '').trim();
    if (!key || typeof warmer !== 'function') throw new TypeError('CacheManager.registerWarmer(name, warmer) requires a name and function.');
    if (this._warmers.has(key) && options.replace !== true) throw new Error(`Cache warmer [${key}] is already registered.`);
    this._warmers.set(key, warmer);
    return this;
  }

  warmer(name) { return this._warmers.get(String(name)) || null; }
  warmers() { return this._warmers.entries(); }

  _resolveInvalidationRedis(config) {
    const direct = actualRedisClient(config.redis)
      || actualRedisClient(config.publisher)
      || actualRedisClient(config.subscriber)
      || actualRedisClient(safeResolve(this.app, config.binding || 'redis'))
      || actualRedisClient(safeResolve(this.app, 'redis.client'))
      || actualRedisClient(safeResolve(this.app, 'redis'));
    if (direct) return direct;
    if (isPlainObject(config.redis)) return stripRedisManagerFields(config.redis);
    if (isPlainObject(this.configSnapshot.cacheConfig.redis)) return stripRedisManagerFields(this.configSnapshot.cacheConfig.redis);
    return null;
  }

  startInvalidationBus() {
    if (!this.invalidationEnabled) return Promise.resolve(null);
    if (this._bus?.started) return Promise.resolve(this._bus);
    if (this._busStartPromise) return this._busStartPromise;

    const config = this.configSnapshot.cacheConfig.invalidation || {};
    this._busStartPromise = (async () => {
      const redis = this._resolveInvalidationRedis(config);
      const journal = config.journal?.enabled
        ? { ...config.journal, redis: config.journal.redis || redis }
        : config.journal;
      const bus = new RedisCacheInvalidationBus({
        ...config,
        redis,
        publisher: config.publisher || null,
        subscriber: config.subscriber || null,
        journal,
        logger: this.logger,
      });
      this._bus = bus;
      this._busUnsubscribe = bus.onMessage((message) => this.applyRemoteInvalidation(message));
      try {
        await bus.start();
        if (journal?.enabled && journal.replayOnStart === true) {
          await bus.replay({
            afterId: journal.replayAfterId,
            latest: journal.replayLatest !== false,
            count: Math.max(1, Number(journal.replayCount) || 1_000),
          });
        }
        return bus;
      } catch (error) {
        this._busUnsubscribe?.();
        this._busUnsubscribe = null;
        try { await bus.stop(); } catch {}
        this._bus = null;
        throw error;
      } finally { this._busStartPromise = null; }
    })();
    return this._busStartPromise;
  }

  async publishInvalidation(type, payload = {}) {
    if (!this.invalidationEnabled || this.state !== 'ready') return false;
    try {
      const bus = this._bus?.started ? this._bus : await this.startInvalidationBus();
      if (!bus) return false;
      await bus.publish(String(type).startsWith('cache:') ? String(type) : `cache:${type}`, payload);
      return true;
    } catch (error) {
      this.logger?.warn?.('[CacheManager] Failed to publish cache invalidation.', error);
      if (this.configSnapshot.cacheConfig.profile === 'strict') throw error;
      return false;
    }
  }

  async applyRemoteInvalidation(message = {}) {
    const storeName = String(message.store || this.defaultStore || 'app');
    const type = String(message.type || '').replace(/^cache:/, '');
    const cache = this._stores.get(storeName);

    if (type === 'key') {
      if (cache && message.key != null) cache.del(message.key, { l2: false, emit: false, reason: 'remote-invalidation' });
      if (cache && message.legacyKey != null) cache.del(message.legacyKey, { l2: false, emit: false, reason: 'remote-invalidation' });
      return true;
    }
    if (type === 'keys') {
      if (cache && Array.isArray(message.keys)) cache.delMany(message.keys.filter((key) => key != null), { l2: false, emit: false, reason: 'remote-invalidation' });
      return true;
    }
    if (type === 'tags') {
      const set = this.tagSet(storeName);
      if (message.versions && typeof message.versions === 'object') set.applyVersions(message.versions);
      else set.clearLocal(message.tags || null);
      return true;
    }
    if (type === 'store') {
      const version = Number(message.version ?? message.storeVersion);
      if (Number.isSafeInteger(version) && version > 0) this.epochSet(storeName).apply({ store: storeName, storeVersion: version });
      else this.epochSet(storeName).clearLocal();
      this._stores.get(storeName)?.clear({ l2: false, reason: 'remote-store-generation' });
      return true;
    }
    if (type === 'namespace') {
      const namespace = message.namespaceName ?? message.cacheNamespace ?? message.value ?? message.scope ?? message.namespace;
      const version = Number(message.version ?? message.namespaceVersion);
      if (namespace && Number.isSafeInteger(version) && version > 0) {
        this.epochSet(storeName).apply({ namespace, namespaceVersion: version });
      } else this.epochSet(storeName).clearLocal();
      if (cache && namespace) this._flushNamespaceL1(cache, namespace);
      return true;
    }
    return false;
  }

  /** V1 compatibility helper retained for callers that flush an L1 key prefix. */
  _flushByPrefix(cache, prefix) {
    const needle = String(prefix || '');
    if (!cache || !needle) return 0;
    let deleted = 0;
    for (const key of Array.from(cache.keys?.() || [])) {
      if (String(key).includes(needle) && cache.del(key, { l2: false, emit: false, reason: 'prefix-flush' })) deleted++;
    }
    return deleted;
  }

  _flushNamespaceL1(cache, namespace) {
    const needle = `:ns:${normalizeKeyPart(namespace)}:`;
    const keys = Array.from(cache.keys?.() || []);
    let deleted = 0;
    for (const key of keys) {
      if (String(key).includes(needle)) {
        if (cache.del(key, { l2: false, emit: false, reason: 'namespace-generation' })) deleted++;
      }
    }
    return deleted;
  }

  async flushStore(name = null) {
    const storeName = String(name || this.defaultStore || 'app');
    const cache = this.store(storeName);
    const version = await this.epochSet(storeName).bumpStore(storeName);
    cache.clear({ l2: false, reason: 'store-generation' });
    await this.publishInvalidation('store', { store: storeName, version, storeVersion: version });
    return { store: storeName, version, cleared: true };
  }

  async flushNamespace(name = null, namespace = null) {
    const storeName = String(name || this.defaultStore || 'app');
    const value = String(namespace || '').trim();
    if (!value) throw new TypeError('CacheManager.flushNamespace() requires a namespace.');
    const cache = this.store(storeName);
    const version = await this.epochSet(storeName).bumpNamespace(value);
    const deleted = this._flushNamespaceL1(cache, value);
    await this.publishInvalidation('namespace', {
      store: storeName,
      namespaceName: value,
      cacheNamespace: value,
      version,
      namespaceVersion: version,
    });
    return { store: storeName, namespace: value, version, deleted };
  }

  trackBackground(promise, label = 'background') {
    if (!promise || typeof promise.then !== 'function') return null;
    let task;
    task = Promise.resolve(promise)
      .catch((error) => {
        this.logger?.warn?.(`[CacheManager] Background task [${label}] failed.`, error);
        return undefined;
      })
      .finally(() => {
        this._backgroundTasks.delete(task);
        this._backgroundLabels.delete(task);
      });
    this._backgroundTasks.add(task);
    this._backgroundLabels.set(task, String(label));
    return task;
  }

  async drainBackground(options = {}) {
    const configured = this.configSnapshot.cacheConfig?.lifecycle?.closeTimeoutMs
      ?? this.configSnapshot.cacheConfig?.boot?.closeTimeoutMs
      ?? 10_000;
    const timeoutMs = parseDurationMs(options.timeoutMs ?? configured, 10_000, { numberUnit: 'ms' });
    const startedAt = Date.now();
    let completed = 0;
    while (this._backgroundTasks.size) {
      const tasks = Array.from(this._backgroundTasks);
      if (timeoutMs <= 0) await Promise.allSettled(tasks);
      else {
        const remaining = timeoutMs - (Date.now() - startedAt);
        if (remaining <= 0) break;
        const timeout = timeoutPromise(remaining, 'cache-manager-background');
        await Promise.race([Promise.allSettled(tasks), timeout.promise]).finally(timeout.clear);
      }
      completed += tasks.length;
      if (timeoutMs > 0 && Date.now() - startedAt >= timeoutMs) break;
    }
    return { completed, pending: this._backgroundTasks.size, timedOut: this._backgroundTasks.size > 0 };
  }

  stats() {
    return Object.fromEntries(Array.from(this._stores, ([name, cache]) => [name, cache.getStats?.() || {}]));
  }

  health() {
    return Object.fromEntries(Array.from(this._stores, ([name, cache]) => [name, cache.health?.() || { ok: true }]));
  }

  prometheus(prefix = 'rawnode_cache') {
    let output = '';
    for (const [name, cache] of this._stores) output += cache.prometheus?.(prefix, { store: name }) || '';
    return output;
  }

  safeConfiguration() {
    return {
      profile: this.configSnapshot.cacheConfig.profile || 'compat',
      default: this.defaultStore,
      keyPrefix: this.keyPrefix,
      invalidation: redact(this.configSnapshot.cacheConfig.invalidation || {}),
      stores: redact(this.configSnapshot.cacheConfig.stores || {}),
      global: redact(Object.fromEntries(Object.entries(this.configSnapshot.cacheConfig).filter(([key]) => !['stores', 'invalidation'].includes(key)))),
    };
  }

  doctorCommand() { return new CacheDoctorCommand(this); }
  statsCommand() { return new CacheStatsCommand(this); }
  clearCommand() { return new CacheClearCommand(this); }
  forgetCommand() { return new CacheForgetCommand(this); }
  tagsFlushCommand() { return new CacheTagsFlushCommand(this); }
  storesCommand() { return new CacheStoresCommand(this); }
  inspectCommand() { return new CacheInspectCommand(this); }
  warmCommand() { return new CacheWarmCommand(this); }
  invalidationStatusCommand() { return new CacheInvalidationStatusCommand(this); }
  invalidationReconcileCommand() { return new CacheInvalidationReconcileCommand(this); }
  configCommand() { return new CacheConfigCommand(this); }
  metricsCommand() { return new CacheMetricsCommand(this); }
  locksCommand() { return new CacheLocksCommand(this); }
  pruneCommand() { return new CachePruneCommand(this); }
  refreshCommand() { return new CacheRefreshCommand(this); }
  benchmarkCommand() { return new CacheBenchmarkCommand(this); }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    this._closePromise = this._close(options);
    return this._closePromise;
  }

  async _close(options = {}) {
    if (this.state === 'closed') return { state: this.state, stores: 0 };
    this.state = 'closing';
    const closeTimeoutMs = parseDurationMs(
      options.timeoutMs
        ?? this.configSnapshot.cacheConfig?.lifecycle?.closeTimeoutMs
        ?? this.configSnapshot.cacheConfig?.boot?.closeTimeoutMs
        ?? 10_000,
      10_000,
      { numberUnit: 'ms' },
    );

    const background = await this.drainBackground({ timeoutMs: closeTimeoutMs });
    if (background.timedOut) this.logger?.warn?.('[CacheManager] Background drain timed out.', background);

    this._busUnsubscribe?.();
    this._busUnsubscribe = null;
    try { await this._bus?.stop?.(); } catch (error) { this.logger?.warn?.('[CacheManager] Invalidation shutdown failed.', error); }
    this._bus = null;

    const closers = Array.from(this._stores.values(), (cache) => Promise.resolve(cache.close?.({ timeoutMs: closeTimeoutMs })).catch((error) => {
      this.logger?.warn?.('[CacheManager] Store shutdown failed.', error);
      return null;
    }));
    await Promise.allSettled(closers);

    this._stores.clear();
    this._repositories.clear();
    this._tagSets.clear();
    this._epochSets.clear();
    this._warmers.clear();
    this.context.disable();
    this.state = 'closed';
    this.closedAt = Date.now();
    return { state: this.state, stores: 0, background };
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

export default CacheManager;
