'use strict';

// src/foundation/providers/CacheServiceProvider.js
// RawNode Cache enterprise orchestration provider.
//
// Design contracts:
// - app.resolve('cache') remains the synchronous primitive default engine.
// - cache.repository and app.cacheRepository() expose the fluent repository.
// - Redis ownership remains with the Redis provider/CacheManager; this provider
//   never closes an injected shared Redis client directly.
// - configuration, health, commands, integrations, warmers and shutdown are
//   bounded, idempotent, observable and compatibility preserving.

import { performance } from 'node:perf_hooks';
import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';

import {
  RawNodeCache,
  CacheManager,
  CacheRepository,
  CacheConfiguration,
  CacheContext,
  CacheTagSet,
  CacheEpochSet,
  CacheCodecRegistry,
  CodecWorkerPool,
  CacheEncryption,
  CacheFlightRecorder,
  MemoryPressureController,
  CacheHarness,
  CacheRecorder,
  FaultInjector,
  MemoryRedis,
  FakeClock,
  createRouteCacheMiddleware,
  registerViewCache,
  createModelCache,
} from '#cache';

import { installCacheStudio } from '#cache/studio/index.js';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const PROFILE_NAMES = new Set(['compat', 'enterprise', 'production', 'strict']);
const REDIS_REQUIRED_CONSISTENCY = new Set(['write-through', 'l2-required', 'atomic-per-key']);
const HELPER_OWNER = Symbol.for('rawnode.cache.provider.helper.v2');
const ROUTER_OWNER = Symbol.for('rawnode.cache.provider.router.v2');

export const CACHE_PROVIDER_STATES = Object.freeze({
  IDLE: 'idle',
  REGISTERING: 'registering',
  REGISTERED: 'registered',
  BOOTING: 'booting',
  READY: 'ready',
  DEGRADED: 'degraded',
  FAILED: 'failed',
  CLOSING: 'closing',
  CLOSED: 'closed',
});

const COMMANDS = Object.freeze({
  'command.cache.doctor': 'doctorCommand',
  'command.cache.stats': 'statsCommand',
  'command.cache.clear': 'clearCommand',
  'command.cache.forget': 'forgetCommand',
  'command.cache.tags.flush': 'tagsFlushCommand',
  'command.cache.stores': 'storesCommand',
  'command.cache.inspect': 'inspectCommand',
  'command.cache.warm': 'warmCommand',
  'command.cache.invalidation.status': 'invalidationStatusCommand',
  'command.cache.invalidation.reconcile': 'invalidationReconcileCommand',
  'command.cache.config': 'configCommand',
  'command.cache.metrics': 'metricsCommand',
  'command.cache.locks': 'locksCommand',
  'command.cache.prune': 'pruneCommand',
  'command.cache.refresh': 'refreshCommand',
  'command.cache.benchmark': 'benchmarkCommand',
});

const CLASS_BINDINGS = Object.freeze({
  RawNodeCache,
  CacheManager,
  CacheRepository,
  CacheConfiguration,
  CacheContext,
  CacheTagSet,
  CacheEpochSet,
  CacheCodecRegistry,
  CodecWorkerPool,
  CacheEncryption,
  CacheFlightRecorder,
  MemoryPressureController,
});

const TESTING_SURFACE = Object.freeze({
  CacheHarness,
  CacheRecorder,
  FaultInjector,
  MemoryRedis,
  FakeClock,
});

export class CacheProviderError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'RawNode cache provider error.'), options.cause ? { cause: options.cause } : undefined);
    this.name = 'CacheProviderError';
    this.code = options.code || 'CACHE_PROVIDER_ERROR';
    this.phase = options.phase || null;
    this.retryable = options.retryable === true;
    this.details = options.details && typeof options.details === 'object' ? { ...options.details } : null;
  }
}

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

function deepGet(value, path, fallback = undefined) {
  if (!value || !path) return fallback;
  let current = value;
  for (const part of String(path).split('.')) {
    if (current == null) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

function configGet(config, key, fallback = undefined) {
  if (!config) return fallback;
  try {
    if (typeof config.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return deepGet(config, key, fallback);
}

function envString(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized === '' ? fallback : normalized;
}

function parseBoolean(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envBoolean(name, fallback = false) {
  const value = envString(name, undefined);
  return value === undefined ? fallback : parseBoolean(value, fallback);
}

function integer(value, fallback, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}

function envInteger(name, fallback, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
  const value = envString(name, undefined);
  return value === undefined ? fallback : integer(value, fallback, min, max);
}

function list(value, fallback = []) {
  const source = value == null || value === '' ? fallback : value;
  const values = Array.isArray(source) ? source : String(source).split(',');
  return Array.from(new Set(values.flat().map((entry) => String(entry).trim()).filter(Boolean)));
}

function safeError(error, options = {}) {
  if (!error) return null;
  const output = {
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
    phase: error.phase || options.phase || null,
    retryable: error.retryable === true,
  };
  if (options.includeStack === true && error.stack) output.stack = error.stack;
  return output;
}

function safeHas(app, key) {
  try {
    if (typeof app?.bound === 'function') return app.bound(key);
    if (typeof app?.container?.bound === 'function') return app.container.bound(key);
    if (typeof app?.container?.has === 'function') return app.container.has(key);
  } catch {}
  return false;
}

function safeResolve(app, key, fallback = null) {
  try {
    if (typeof app?.tryResolve === 'function') return app.tryResolve(key, fallback);
    if (typeof app?.container?.tryResolve === 'function') return app.container.tryResolve(key, fallback);
    if (!safeHas(app, key) && key !== 'config' && key !== 'app') return fallback;
    const value = app?.resolve?.(key) ?? app?.container?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function resolveLogger(app) {
  const logger = safeResolve(app, 'logger', null) || safeResolve(app, 'log', null);
  if (logger && ['debug', 'info', 'warn', 'error', 'log'].some((method) => typeof logger[method] === 'function')) return logger;
  return console;
}

function log(logger, level, message, context = undefined) {
  const fn = logger?.[level] || logger?.log || console.log;
  try {
    if (context === undefined) fn.call(logger, message);
    else fn.call(logger, message, context);
  } catch {
    if (context === undefined) console.log(message);
    else console.log(message, context);
  }
}

function dispatch(app, eventName, payload = {}) {
  const events = safeResolve(app, 'events', null);
  if (!events) return false;
  try {
    const result = typeof events.dispatch === 'function'
      ? events.dispatch(eventName, payload)
      : typeof events.emit === 'function'
        ? events.emit(eventName, payload)
        : false;
    if (result && typeof result.then === 'function') result.catch(() => {});
    return result !== false;
  } catch {
    return false;
  }
}

function bindSingleton(app, key, factory, options = {}) {
  const container = app?.container || app;
  if (options.replace === false && safeHas(app, key)) return false;

  if (typeof container?.singletonFactory === 'function') {
    container.singletonFactory(key, factory, {
      tags: options.tags || [],
      metadata: options.metadata || null,
    });
    return true;
  }
  if (typeof app?.singleton === 'function') app.singleton(key, factory);
  else if (typeof container?.singleton === 'function') container.singleton(key, factory);
  else if (typeof app?.bind === 'function') app.bind(key, factory, 'singleton');
  else throw new CacheProviderError(`Application cannot bind cache service [${String(key)}].`, {
    code: 'CACHE_PROVIDER_BINDING_UNSUPPORTED',
    phase: 'register',
  });

  for (const tagName of options.tags || []) tag(app, key, tagName);
  return true;
}

function bindValue(app, key, value, options = {}) {
  const container = app?.container || app;
  if (options.replace === false && safeHas(app, key)) return false;
  if (typeof container?.bindValue === 'function') {
    container.bindValue(key, value, { tags: options.tags || [], metadata: options.metadata || null });
    return true;
  }
  if (typeof app?.instance === 'function') app.instance(key, value);
  else if (typeof container?.instance === 'function') container.instance(key, value);
  else bindSingleton(app, key, () => value, options);
  for (const tagName of options.tags || []) tag(app, key, tagName);
  return true;
}

function tag(app, key, ...tags) {
  const values = list(tags);
  if (!values.length) return false;
  try {
    if (typeof app?.tag === 'function') app.tag(key, ...values);
    else app?.container?.tag?.(key, ...values);
    return true;
  } catch {
    return false;
  }
}

function alias(app, aliasKey, targetKey) {
  try {
    if (safeHas(app, aliasKey)) return false;
    if (typeof app?.alias === 'function') app.alias(aliasKey, targetKey);
    else app?.container?.alias?.(aliasKey, targetKey);
    return true;
  } catch {
    return false;
  }
}

function withTimeout(work, timeoutMs, label, signal = null) {
  const ms = integer(timeoutMs, 0, 0);
  if (signal?.aborted) return Promise.reject(signal.reason || new CacheProviderError(`${label} was aborted.`, {
    code: 'CACHE_PROVIDER_ABORTED',
    phase: label,
  }));
  if (!ms && !signal) return Promise.resolve(work);

  let timer = null;
  let onAbort = null;
  return Promise.race([
    Promise.resolve(work),
    ...(ms > 0 ? [new Promise((_, reject) => {
      timer = setTimeout(() => reject(new CacheProviderError(`${label} exceeded ${ms}ms.`, {
        code: 'CACHE_PROVIDER_TIMEOUT',
        phase: label,
        retryable: true,
        details: { timeoutMs: ms },
      })), ms);
      timer.unref?.();
    })] : []),
    ...(signal ? [new Promise((_, reject) => {
      onAbort = () => reject(signal.reason || new CacheProviderError(`${label} was aborted.`, {
        code: 'CACHE_PROVIDER_ABORTED',
        phase: label,
      }));
      signal.addEventListener('abort', onAbort, { once: true });
    })] : []),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener('abort', onAbort);
  });
}

async function mapConcurrent(entries, concurrency, callback) {
  const input = Array.from(entries || []);
  const output = new Array(input.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(input.length || 1, concurrency || 1)) }, async () => {
    while (cursor < input.length) {
      const index = cursor++;
      output[index] = await callback(input[index], index);
    }
  }));
  return output;
}

function defineOwnedHelper(target, name, value, records, owner = HELPER_OWNER) {
  if (!target || typeof value !== 'function') return false;
  const existing = Object.getOwnPropertyDescriptor(target, name);
  if (existing && typeof existing.value === 'function' && existing.value[owner] !== true) return false;
  if (!existing) {
    let inherited;
    try { inherited = target[name]; } catch { inherited = undefined; }
    if (typeof inherited === 'function' && inherited[owner] !== true) return false;
  }

  Object.defineProperty(value, owner, { configurable: false, enumerable: false, value: true });
  records.push({ target, name, descriptor: existing || null });
  Object.defineProperty(target, name, {
    configurable: true,
    enumerable: existing?.enumerable ?? false,
    writable: false,
    value,
  });
  return true;
}

function restoreOwnedHelpers(records, owner = HELPER_OWNER) {
  for (let index = records.length - 1; index >= 0; index--) {
    const record = records[index];
    try {
      const current = Object.getOwnPropertyDescriptor(record.target, record.name);
      if (!current || current.value?.[owner] !== true) continue;
      if (record.descriptor) Object.defineProperty(record.target, record.name, record.descriptor);
      else delete record.target[record.name];
    } catch {}
  }
  records.length = 0;
}

function storeRedisPolicy(cacheConfig, storeName) {
  const globalRedis = cacheConfig.redis;
  const store = isPlainObject(cacheConfig.stores?.[storeName]) ? cacheConfig.stores[storeName] : {};
  const localRedis = store.redis;
  const explicitlyDisabled = localRedis === false
    || (isPlainObject(localRedis) && localRedis.enabled === false);
  const enabled = explicitlyDisabled
    ? false
    : localRedis === true
      ? true
      : isPlainObject(localRedis) && typeof localRedis.enabled === 'boolean'
        ? localRedis.enabled
        : typeof globalRedis === 'boolean'
          ? globalRedis
          : isPlainObject(globalRedis) && globalRedis.enabled === true;
  const required = explicitlyDisabled
    ? false
    : isPlainObject(localRedis) && typeof localRedis.required === 'boolean'
      ? localRedis.required
      : isPlainObject(globalRedis) && globalRedis.required === true;
  const consistency = String(store.consistency || cacheConfig.consistency || 'eventual');
  return {
    enabled,
    required: required || REDIS_REQUIRED_CONSISTENCY.has(consistency),
    consistency,
  };
}

function resolveProviderSettings(app) {
  const config = safeResolve(app, 'config', null);
  const suppliedCacheConfig = configGet(config, 'cache', {}) || {};
  const cacheConfig = isPlainObject(suppliedCacheConfig) ? suppliedCacheConfig : {};
  const appConfig = configGet(config, 'app', {}) || {};
  const environment = envString('APP_ENV', envString('NODE_ENV', appConfig.env || app?.environment || 'development'));
  const production = ['production', 'prod'].includes(String(environment).toLowerCase());
  const profileOverride = envString('CACHE_PROFILE', undefined);
  const profile = String(profileOverride || cacheConfig.profile || (production ? 'production' : 'compat')).toLowerCase();
  if (!PROFILE_NAMES.has(profile)) {
    throw new CacheProviderError(`Unsupported cache profile [${profile}].`, {
      code: 'CACHE_PROVIDER_PROFILE_INVALID',
      phase: 'register',
      details: { profile, supported: Array.from(PROFILE_NAMES) },
    });
  }

  const defaultStore = envString('CACHE_STORE', cacheConfig.default || cacheConfig.driver || 'app');
  const bootConfig = isPlainObject(cacheConfig.boot) ? cacheConfig.boot : {};
  const instrumentation = isPlainObject(cacheConfig.instrumentation) ? cacheConfig.instrumentation : {};
  const invalidationConfig = isPlainObject(cacheConfig.invalidation) ? cacheConfig.invalidation : {};
  const globalRedis = isPlainObject(cacheConfig.redis) ? cacheConfig.redis : {};
  const view = isPlainObject(cacheConfig.view) ? cacheConfig.view : {};
  const route = isPlainObject(cacheConfig.route) ? cacheConfig.route : {};
  const model = isPlainObject(cacheConfig.model) ? cacheConfig.model : {};
  const health = isPlainObject(cacheConfig.health) ? cacheConfig.health : {};
  const commands = isPlainObject(cacheConfig.commands) ? cacheConfig.commands : {};

  const redisEnabled = envBoolean('CACHE_REDIS_ENABLED', globalRedis.enabled === true);
  const redisRequired = envBoolean('CACHE_REDIS_REQUIRED', globalRedis.required === true);
  const redisBinding = envString('CACHE_REDIS_BINDING', globalRedis.binding || 'redis');
  const redisReadyTimeoutMs = envInteger(
    'CACHE_REDIS_READY_TIMEOUT_MS',
    integer(globalRedis.readyTimeoutMs, 5_000, 1),
    1,
  );

  const invalidationDefault = typeof invalidationConfig.enabled === 'boolean'
    ? invalidationConfig.enabled
    : redisEnabled;
  const invalidationEnabled = envBoolean('CACHE_INVALIDATION', invalidationDefault);
  const invalidationRequired = envBoolean(
    'CACHE_INVALIDATION_REQUIRED',
    invalidationConfig.required === true || invalidationConfig.failFast === true,
  );
  const invalidationStartTimeoutMs = envInteger(
    'CACHE_INVALIDATION_START_TIMEOUT_MS',
    integer(invalidationConfig.startTimeoutMs, 5_000, 1),
    1,
  );
  const invalidationChannel = envString(
    'CACHE_INVALIDATION_CHANNEL',
    invalidationConfig.channel || 'rawnode:cache:invalidate',
  );

  const eagerDefault = envBoolean('CACHE_EAGER_DEFAULT', bootConfig.eagerDefault === true);
  const eagerStores = list(envString('CACHE_EAGER_STORES', undefined), bootConfig.eagerStores || []);
  const requiredStores = list(envString('CACHE_REQUIRED_STORES', undefined), bootConfig.requiredStores || []);
  const warm = envBoolean('CACHE_WARM_ON_BOOT', bootConfig.warm === true);
  const warmConcurrency = envInteger(
    'CACHE_WARM_CONCURRENCY',
    integer(bootConfig.warmConcurrency, 4, 1, 128),
    1,
    128,
  );
  const storeConcurrency = envInteger(
    'CACHE_BOOT_CONCURRENCY',
    integer(bootConfig.storeConcurrency ?? bootConfig.concurrency, 4, 1, 128),
    1,
    128,
  );
  const warmFailFast = envBoolean('CACHE_WARM_FAIL_FAST', bootConfig.warmFailFast === true);
  const healthCheckOnBoot = envBoolean(
    'CACHE_HEALTH_CHECK_ON_BOOT',
    bootConfig.healthCheckOnBoot ?? (redisRequired || production),
  );
  const failFast = envBoolean('CACHE_FAIL_FAST', bootConfig.failFast === true || profile === 'strict');
  const closeTimeoutMs = envInteger(
    'CACHE_CLOSE_TIMEOUT_MS',
    integer(bootConfig.closeTimeoutMs ?? cacheConfig.lifecycle?.closeTimeoutMs, 10_000, 1),
    1,
  );
  const freezeExtensions = envBoolean(
    'CACHE_FREEZE_EXTENSIONS',
    bootConfig.freezeExtensions ?? (profile === 'production' || profile === 'strict'),
  );

  // Build one effective snapshot so the provider, manager and every store see
  // the same env-overridden profile and lifecycle policies. This is crucial for
  // invalidation because CacheManager intentionally reads its startup policy
  // from the supplied configuration snapshot rather than process.env directly.
  const profileStores = profileOverride === undefined
    ? (cacheConfig.stores || {})
    : Object.fromEntries(Object.entries(cacheConfig.stores || {}).map(([name, store]) => [
        name,
        isPlainObject(store) ? { ...store, profile } : store,
      ]));

  let effectiveCacheConfig = deepMerge(cacheConfig, {
    profile,
    default: defaultStore,
    stores: profileStores,
    redis: {
      ...globalRedis,
      enabled: redisEnabled,
      required: redisRequired,
      binding: redisBinding,
      readyTimeoutMs: redisReadyTimeoutMs,
    },
    invalidation: {
      ...invalidationConfig,
      enabled: invalidationEnabled,
      required: invalidationRequired,
      startTimeoutMs: invalidationStartTimeoutMs,
      channel: invalidationChannel,
    },
    boot: {
      ...bootConfig,
      eagerDefault,
      eagerStores: [...eagerStores],
      requiredStores: [...requiredStores],
      warm,
      warmConcurrency,
      storeConcurrency,
      warmFailFast,
      healthCheckOnBoot,
      failFast,
      closeTimeoutMs,
      freezeExtensions,
    },
  });

  const configuredStores = Array.from(new Set([
    defaultStore,
    ...Object.keys(effectiveCacheConfig.stores || {}),
  ]));

  if (redisRequired) {
    for (const storeName of configuredStores) {
      const policy = storeRedisPolicy(effectiveCacheConfig, storeName);
      if (policy.enabled && !requiredStores.includes(storeName)) requiredStores.push(storeName);
    }
    effectiveCacheConfig = deepMerge(effectiveCacheConfig, {
      boot: { requiredStores: [...requiredStores] },
    });
  }

  return Object.freeze({
    cacheConfig: effectiveCacheConfig,
    environment,
    production,
    profile,
    defaultStore,
    configuredStores: Object.freeze(configuredStores),
    redis: Object.freeze({
      enabled: redisEnabled,
      required: redisRequired,
      binding: redisBinding,
      readyTimeoutMs: redisReadyTimeoutMs,
    }),
    invalidation: Object.freeze({
      enabled: invalidationEnabled,
      required: invalidationRequired,
      startTimeoutMs: invalidationStartTimeoutMs,
      channel: invalidationChannel,
    }),
    boot: Object.freeze({
      eagerDefault,
      eagerStores: Object.freeze([...eagerStores]),
      requiredStores: Object.freeze([...requiredStores]),
      warm,
      warmConcurrency,
      storeConcurrency,
      warmFailFast,
      healthCheckOnBoot,
      failFast,
      closeTimeoutMs,
      freezeExtensions,
    }),
    health: Object.freeze({
      enabled: envBoolean('CACHE_HEALTH_ENABLED', health.enabled !== false),
      critical: envBoolean('CACHE_HEALTH_CRITICAL', health.critical ?? redisRequired),
      heartbeatMs: envInteger('CACHE_HEALTH_HEARTBEAT_MS', integer(health.heartbeatMs, 0, 0), 0),
      timeoutMs: envInteger('CACHE_HEALTH_TIMEOUT_MS', integer(health.timeoutMs, 5_000, 1), 1),
      failOnDegraded: envBoolean('CACHE_HEALTH_FAIL_ON_DEGRADED', health.failOnDegraded === true),
      probeStores: Object.freeze(list(envString('CACHE_HEALTH_STORES', undefined), health.stores || [])),
      emitEverySample: envBoolean('CACHE_HEALTH_EMIT_EVERY_SAMPLE', health.emitEverySample === true),
    }),
    commands: Object.freeze({
      enabled: envBoolean('CACHE_COMMANDS_ENABLED', commands.enabled !== false),
    }),
    integrations: Object.freeze({
      view: Object.freeze({
        enabled: envBoolean('CACHE_VIEW_HELPERS', view.enabled !== false),
        fragments: envBoolean('CACHE_VIEW_FRAGMENTS', view.fragments?.enabled ?? view.fragments !== false),
        required: envBoolean('CACHE_VIEW_REQUIRED', view.required === true),
        options: isPlainObject(view.fragments) ? { ...view.fragments } : { ...view },
      }),
      route: Object.freeze({
        enabled: envBoolean('CACHE_ROUTE_HELPERS', route.enabled !== false),
        required: envBoolean('CACHE_ROUTE_REQUIRED', route.required === true),
        options: { ...route },
      }),
      model: Object.freeze({
        enabled: envBoolean('CACHE_MODEL_WIRING', model.enabled !== false),
        required: envBoolean('CACHE_MODEL_REQUIRED', model.required === true),
        store: envString('CACHE_MODEL_STORE', model.store || defaultStore),
        options: { ...model },
      }),
    }),
    instrumentation: Object.freeze({
      emitEvents: process.env.CACHE_EMIT_EVENTS !== 'false' && instrumentation.emitEvents !== false,
      bootSummary: envBoolean('CACHE_BOOT_SUMMARY', instrumentation.bootSummary ?? production),
      includeStack: envBoolean('CACHE_INCLUDE_STACK', !production),
    }),
  });
}

function readinessFailureWarnings(health, requiredRedis, failOnDegraded) {
  const warnings = Array.isArray(health?.warnings) ? health.warnings : [];
  if (failOnDegraded) return warnings;
  return warnings.filter((warning) => {
    if (warning === 'redis_not_ready' || warning === 'l2_circuit_open') return requiredRedis;
    if (warning === 'l2_write_queue_near_capacity') return requiredRedis;
    return false;
  });
}

function actualRedisClient(value) {
  if (value && typeof value.sendCommand === 'function') return value;
  if (value?.client && typeof value.client.sendCommand === 'function') return value.client;
  if (value?.redis && typeof value.redis.sendCommand === 'function') return value.redis;
  return null;
}

function clientIsReady(client) {
  try {
    if (typeof client?.isReady === 'function') return client.isReady() === true;
    if (client?.ready === true) return true;
    return client?.status === 'ready';
  } catch {
    return false;
  }
}

function waitForClientEvent(client, timeoutMs, signal) {
  if (clientIsReady(client)) return Promise.resolve(client);
  if (!client || typeof client.once !== 'function') return Promise.resolve(client);

  return withTimeout(new Promise((resolve, reject) => {
    const cleanup = () => {
      client.off?.('ready', onReady);
      client.off?.('error', onError);
      client.off?.('close', onClose);
    };
    const onReady = () => { cleanup(); resolve(client); };
    const onError = (error) => { cleanup(); reject(error); };
    const onClose = () => {
      cleanup();
      reject(new CacheProviderError('Redis closed before the cache store became ready.', {
        code: 'CACHE_PROVIDER_REDIS_CLOSED',
        phase: 'redis-ready',
        retryable: true,
      }));
    };
    client.once('ready', onReady);
    client.once('error', onError);
    client.once('close', onClose);
    try {
      if (!clientIsReady(client) && typeof client.connect === 'function' && client.isConnecting?.() !== true) {
        const result = client.connect();
        result?.catch?.(onError);
      }
    } catch (error) {
      onError(error);
    }
  }), timeoutMs, 'cache Redis readiness', signal);
}

async function ensureRedisReady(cache, timeoutMs, signal) {
  if (!cache?.useRedis) return { enabled: false, ready: true };
  const client = cache.redis;
  if (clientIsReady(client)) return { enabled: true, ready: true };

  if (typeof client?.connectAsync === 'function') {
    await withTimeout(client.connectAsync({ timeoutMs, signal }), timeoutMs, 'cache Redis readiness', signal);
  } else if (typeof client?.ready === 'function') {
    await withTimeout(client.ready({ timeoutMs, signal }), timeoutMs, 'cache Redis readiness', signal);
  } else {
    await waitForClientEvent(client, timeoutMs, signal);
  }
  return { enabled: true, ready: clientIsReady(client) };
}

function writeOutput(output, value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  if (output && typeof output.write === 'function') output.write(`${text}\n`);
  else process.stdout.write(`${text}\n`);
}

export class CacheProviderHealthCommand {
  constructor(provider) {
    this.provider = provider;
    this.signature = 'cache:health {store?} {--readiness} {--liveness} {--instantiate}';
    this.description = 'Inspect provider, store, Redis L2, invalidation and readiness health.';
  }

  async handle(args = {}, output = null) {
    const store = args.store ?? args[0] ?? args?._?.[0] ?? null;
    const options = { instantiate: parseBoolean(args.instantiate ?? args['--instantiate'], false) };
    const result = parseBoolean(args.liveness ?? args['--liveness'], false)
      ? await this.provider.liveness(options)
      : parseBoolean(args.readiness ?? args['--readiness'], false)
        ? await this.provider.readiness(options)
        : await this.provider.health(store, options);
    writeOutput(output, result);
    return result.ok === false ? 1 : 0;
  }
}

export class CacheProviderStatusCommand {
  constructor(provider) {
    this.provider = provider;
    this.signature = 'cache:provider {--diagnostics}';
    this.description = 'Inspect CacheServiceProvider lifecycle, integrations, boot steps and safe configuration.';
  }

  async handle(args = {}, output = null) {
    const result = parseBoolean(args.diagnostics ?? args['--diagnostics'], false)
      ? await this.provider.diagnostics()
      : this.provider.snapshot();
    writeOutput(output, result);
    return result.ok === false ? 1 : 0;
  }
}

export class CacheServiceProvider {
  static dependencies = ['app'];
  static priority = 5;
  static providerId = 'rawnode.cache.enterprise';
  static after = Object.freeze([
    'rawnode.config.enterprise',
    'ConfigServiceProvider',
    'LoggerServiceProvider',
    'RedisServiceProvider',
    'EventServiceProvider',
    'MongoServiceProvider',
    'ViewServiceProvider',
  ]);
  static before = Object.freeze([
    'SessionServiceProvider',
    'AuthServiceProvider',
    'HttpServerServiceProvider',
    'rawnode.routes.server',
  ]);
  static provides = Object.freeze([
    'cache', 'cache.default', 'cache.engine', 'cache.manager', 'cache.repository',
    'cache.store', 'cache.repo', 'cache.repositories', 'cache.context', 'cache.current',
    'cache.tags', 'cache.tenant', 'cache.namespace', 'cache.lock', 'cache.health',
    'cache.readiness', 'cache.liveness', 'cache.metrics', 'cache.prometheus',
    'cache.diagnostics', 'cache.configuration', 'cache.invalidation', 'cache.testing',
    'cache.route.middleware', 'cache.model',
  ]);

  constructor(app) {
    if (!app) throw new CacheProviderError('CacheServiceProvider requires the application instance.', {
      code: 'CACHE_PROVIDER_APP_REQUIRED',
      phase: 'construct',
    });
    this.app = app;
    this.logger = resolveLogger(app);
    this.state = CACHE_PROVIDER_STATES.IDLE;
    this.settings = null;
    this.lastError = null;
    this.lastHealth = null;
    this.lastBootReport = null;
    this.startedAt = 0;
    this.readyAt = 0;
    this.closedAt = 0;

    this._manager = null;
    this._bootPromise = null;
    this._closePromise = null;
    this._healthPromises = new Map();
    this._healthTimer = null;
    this._healthStatus = null;
    this._readinessRegistry = null;
    this._readinessNames = [];
    this._helperRecords = [];
    this._routerRecords = [];
    this._integrationDisposers = [];
    this._observedStores = new WeakSet();
    this._warmersInstalled = false;
    this._bootController = null;

    this._metrics = {
      createdAt: Date.now(),
      registerTotal: 0,
      registerFailures: 0,
      bootTotal: 0,
      bootFailures: 0,
      degradedBoots: 0,
      closeTotal: 0,
      closeFailures: 0,
      managerCreations: 0,
      storesCreated: 0,
      healthChecks: 0,
      readinessChecks: 0,
      livenessChecks: 0,
      warmerRuns: 0,
      warmerFailures: 0,
      integrationSuccesses: 0,
      integrationFailures: 0,
      redisReadinessFailures: 0,
      registerDurationMs: 0,
      bootDurationMs: 0,
      closeDurationMs: 0,
      lastBootAt: null,
      lastCloseAt: null,
    };
  }

  register(context = {}) {
    if ([CACHE_PROVIDER_STATES.REGISTERING, CACHE_PROVIDER_STATES.REGISTERED, CACHE_PROVIDER_STATES.BOOTING, CACHE_PROVIDER_STATES.READY, CACHE_PROVIDER_STATES.DEGRADED].includes(this.state)) {
      return this;
    }
    if ([CACHE_PROVIDER_STATES.CLOSING, CACHE_PROVIDER_STATES.CLOSED].includes(this.state)) {
      throw new CacheProviderError('A closing or closed CacheServiceProvider cannot be registered again.', {
        code: 'CACHE_PROVIDER_CLOSED',
        phase: 'register',
      });
    }

    const startedAt = performance.now();
    this.state = CACHE_PROVIDER_STATES.REGISTERING;
    this._metrics.registerTotal++;
    try {
      if (context.signal?.aborted) throw context.signal.reason || new CacheProviderError('Cache provider registration was aborted.', {
        code: 'CACHE_PROVIDER_ABORTED',
        phase: 'register',
      });

      this.settings = resolveProviderSettings(this.app);
      this.logger = resolveLogger(this.app);
      this._bindClasses();
      this._bindCoreServices();
      this._bindOperationalServices();
      this._bindTestingServices();
      this._bindNamedStores();
      this._bindCommands();
      this._bindAliases();
      this._installApplicationHelpers();
      this._tagServices();

      // Cache Studio registration is additive and side-effect free. It binds
      // definitions, manifests, generators, diagnostics, and provider-owned
      // Console commands without resolving CacheManager, Redis, View, Events,
      // RawMongo, or any network listener.
      installCacheStudio(this.app, {
        provider: this,
        settings: this.settings,
      });

      this.state = CACHE_PROVIDER_STATES.REGISTERED;
      dispatch(this.app, 'cache:provider:registered', {
        profile: this.settings.profile,
        defaultStore: this.settings.defaultStore,
        configuredStores: [...this.settings.configuredStores],
        redis: { enabled: this.settings.redis.enabled, required: this.settings.redis.required },
        invalidation: { enabled: this.settings.invalidation.enabled, channel: this.settings.invalidation.channel },
      });
      return this;
    } catch (error) {
      this._metrics.registerFailures++;
      this.state = CACHE_PROVIDER_STATES.FAILED;
      this.lastError = safeError(error, { phase: 'register', includeStack: this.settings?.instrumentation?.includeStack });
      dispatch(this.app, 'cache:provider:failed', { phase: 'register', error: this.lastError });
      throw error;
    } finally {
      this._metrics.registerDurationMs = performance.now() - startedAt;
    }
  }

  _bindClasses() {
    for (const [name, value] of Object.entries(CLASS_BINDINGS)) {
      bindValue(this.app, name, value, { replace: false, tags: ['cache.class', 'cache'] });
      bindValue(this.app, `cache.${name}`, value, { replace: false, tags: ['cache.class', 'cache'] });
    }
  }

  _bindCoreServices() {
    const app = this.app;
    bindValue(app, 'cache.provider', this, { tags: ['cache', 'provider'] });
    bindSingleton(app, 'cache.settings', () => this.safeSettings(), { tags: ['cache', 'configuration'] });
    bindSingleton(app, 'cache.manager', () => this.manager(), { tags: ['cache', 'manager'] });

    // V1 compatibility root: primitive synchronous default store.
    bindSingleton(app, 'cache', () => this.store(), { tags: ['cache', 'cache.engine'] });
    bindSingleton(app, 'cache.default', () => this.store(), { tags: ['cache', 'cache.engine'] });

    // Fluent immutable repository surface.
    bindSingleton(app, 'cache.repository', () => this.repository(), { tags: ['cache', 'cache.repository'] });
    bindSingleton(app, 'cache.repositories', () => (name = null) => this.repository(name));
    bindSingleton(app, 'cache.repo', () => (name = null) => this.repository(name));
    bindSingleton(app, 'cache.store', () => (name = null) => this.store(name));
    bindSingleton(app, 'cache.current', () => (store = null, options = {}) => this.manager().forCurrentContext(store, options));
    bindSingleton(app, 'cache.context', () => this.manager().context);
    bindSingleton(app, 'cache.context.run', () => (value, callback, ...args) => this.manager().runWithContext(value, callback, ...args));
    bindSingleton(app, 'cache.context.current', () => () => this.manager().context.current());

    bindSingleton(app, 'cache.tags', () => (tags, store = null) => this.repository(store).tags(tags));
    bindSingleton(app, 'cache.tenant', () => (tenant, store = null) => this.repository(store).tenant(tenant));
    bindSingleton(app, 'cache.namespace', () => (namespace, store = null) => this.repository(store).namespace(namespace));
    bindSingleton(app, 'cache.ttl', () => (ttl, store = null) => this.repository(store).ttl(ttl));
    bindSingleton(app, 'cache.swr', () => (staleFor, store = null) => this.repository(store).swr(staleFor));
    bindSingleton(app, 'cache.jitter', () => (jitter, store = null) => this.repository(store).jitter(jitter));
    bindSingleton(app, 'cache.lock', () => (key, ttl = '10s', options = {}, store = null) => this.repository(store).lock(key, ttl, options));

    bindSingleton(app, 'cache.tag-set', () => (store = null) => this.manager().tagSet(store));
    bindSingleton(app, 'cache.epochs', () => (store = null) => this.manager().epochSet(store));
    bindSingleton(app, 'cache.warmer.register', () => (name, warmer, options = {}) => this.manager().registerWarmer(name, warmer, options));
    bindSingleton(app, 'cache.warmer', () => (name) => this.manager().warmer(name));
  }

  _bindOperationalServices() {
    const app = this.app;
    bindSingleton(app, 'cache.configuration', () => (store = null) => this.store(store).configuration);
    bindSingleton(app, 'cache.safe-configuration', () => () => this.manager().safeConfiguration());
    bindSingleton(app, 'cache.health', () => (storeOrOptions = null, options = {}) => this.health(storeOrOptions, options));
    bindSingleton(app, 'cache.health.check', () => (options = {}) => this.readiness(options), { tags: ['health.check', 'readiness.check', 'cache'] });
    bindSingleton(app, 'cache.readiness', () => (options = {}) => this.readiness(options), { tags: ['readiness.check', 'cache'] });
    bindSingleton(app, 'cache.liveness', () => (options = {}) => this.liveness(options), { tags: ['liveness.check', 'cache'] });
    bindSingleton(app, 'cache.dependency', () => (options = {}) => this.dependencyHealth(options), { tags: ['dependency.check', 'cache'] });
    bindSingleton(app, 'cache.metrics', () => () => this.metrics(), { tags: ['metrics.collector', 'cache'] });
    bindSingleton(app, 'cache.prometheus', () => (prefix = 'rawnode_cache') => this.prometheus(prefix));
    bindSingleton(app, 'cache.diagnostics', () => () => this.diagnostics());
    bindSingleton(app, 'cache.snapshot', () => () => this.snapshot());
    bindSingleton(app, 'cache.flush', () => (store = null) => this.manager().flushStore(store));
    bindSingleton(app, 'cache.flush-namespace', () => (namespace, store = null) => this.manager().flushNamespace(store, namespace));
    bindSingleton(app, 'cache.close', () => (options = {}) => this.teardown(options));

    bindSingleton(app, 'cache.invalidation', () => {
      const provider = this;
      return Object.freeze({
        start: () => provider.manager().startInvalidationBus(),
        publish: (type, payload = {}) => provider.manager().publishInvalidation(type, payload),
        snapshot: () => provider.manager()._bus?.snapshot?.() || {
          enabled: provider.settings.invalidation.enabled,
          started: false,
          channel: provider.settings.invalidation.channel,
        },
        onMessage: (handler) => {
          const bus = provider.manager()._bus;
          if (!bus?.onMessage) {
            throw new CacheProviderError('Cache invalidation bus has not been started.', {
              code: 'CACHE_PROVIDER_INVALIDATION_NOT_STARTED',
              phase: 'invalidation',
            });
          }
          return bus.onMessage(handler);
        },
        get bus() { return provider.manager()._bus || null; },
        get started() { return provider.manager()._bus?.started === true; },
      });
    });
    bindSingleton(app, 'cache.invalidation.start', () => () => this.manager().startInvalidationBus());
    bindSingleton(app, 'cache.invalidation.publish', () => (type, payload = {}) => this.manager().publishInvalidation(type, payload));

    bindSingleton(app, 'cache.codecs', () => (store = null) => this.store(store).codecs);
    bindSingleton(app, 'cache.codec-workers', () => (store = null) => this.store(store).codecWorkers);
    bindSingleton(app, 'cache.encryption', () => (store = null) => this.store(store).encryption);
    bindSingleton(app, 'cache.flight-recorder', () => (store = null) => this.store(store).flightRecorder);
    bindSingleton(app, 'cache.memory-pressure', () => (store = null) => this.store(store).memoryPressure);

    bindSingleton(app, 'cache.route.middleware', () => (options = {}) => createRouteCacheMiddleware(this.manager(), {
      ...(this.settings.integrations.route.options || {}),
      ...options,
    }));
    bindSingleton(app, 'cache.model', () => (Model, options = {}) => createModelCache(
      Model,
      this.repository(options.store || this.settings.integrations.model.store),
      { ...(this.settings.integrations.model.options || {}), ...options },
    ));
  }

  _bindTestingServices() {
    bindValue(this.app, 'cache.testing', TESTING_SURFACE, { tags: ['cache', 'testing'] });
    bindSingleton(this.app, 'cache.testing.harness', () => (options = {}) => new CacheHarness(options));
    bindSingleton(this.app, 'cache.testing.recorder', () => (target, options = {}) => new CacheRecorder(target, options));
    bindSingleton(this.app, 'cache.testing.faults', () => (options = {}) => new FaultInjector(options));
    bindSingleton(this.app, 'cache.testing.redis', () => (options = {}) => new MemoryRedis(options));
    bindSingleton(this.app, 'cache.testing.clock', () => (start = Date.now()) => new FakeClock(start));
  }

  _bindNamedStores() {
    for (const storeName of this.settings.configuredStores) {
      const bindingName = String(storeName).replace(/[^a-zA-Z0-9_.:-]/g, '_');
      bindSingleton(this.app, `cache.store.${bindingName}`, () => this.store(storeName), { tags: ['cache.store', 'cache'] });
      bindSingleton(this.app, `cache.repository.${bindingName}`, () => this.repository(storeName), { tags: ['cache.repository', 'cache'] });
    }
  }

  _bindCommands() {
    if (!this.settings.commands.enabled) return;
    for (const [binding, method] of Object.entries(COMMANDS)) {
      bindSingleton(this.app, binding, () => this.manager()[method](), { tags: ['console.command', 'cache.command', 'cache'] });
    }
    bindSingleton(this.app, 'command.cache.health', () => new CacheProviderHealthCommand(this), { tags: ['console.command', 'cache.command', 'cache'] });
    bindSingleton(this.app, 'command.cache.provider', () => new CacheProviderStatusCommand(this), { tags: ['console.command', 'cache.command', 'cache'] });
  }

  _bindAliases() {
    alias(this.app, 'cache.engine', 'cache');
    alias(this.app, 'cache.default.store', 'cache.default');
    alias(this.app, 'cache.default.repository', 'cache.repository');
    alias(this.app, 'cache.manager.default', 'cache.manager');
  }

  _tagServices() {
    for (const key of CacheServiceProvider.provides) {
      if (safeHas(this.app, key)) tag(this.app, key, 'cache');
    }
  }

  _installApplicationHelpers() {
    const app = this.app;
    defineOwnedHelper(app, 'cacheManager', () => this.manager(), this._helperRecords);
    defineOwnedHelper(app, 'cacheStore', (store = null) => this.store(store), this._helperRecords);
    defineOwnedHelper(app, 'cacheRepository', (store = null) => this.repository(store), this._helperRecords);
    defineOwnedHelper(app, 'cacheRepo', (store = null) => this.repository(store), this._helperRecords);
    defineOwnedHelper(app, 'cacheForCurrentContext', (store = null, options = {}) => this.manager().forCurrentContext(store, options), this._helperRecords);
    defineOwnedHelper(app, 'cacheTags', (tags, store = null) => this.repository(store).tags(tags), this._helperRecords);
    defineOwnedHelper(app, 'cacheTenant', (tenant, store = null) => this.repository(store).tenant(tenant), this._helperRecords);
    defineOwnedHelper(app, 'cacheNamespace', (namespace, store = null) => this.repository(store).namespace(namespace), this._helperRecords);
    defineOwnedHelper(app, 'cacheLock', (key, ttl = '10s', options = {}, store = null) => this.repository(store).lock(key, ttl, options), this._helperRecords);
    defineOwnedHelper(app, 'cacheHealth', (options = {}) => this.health(options), this._helperRecords);
    defineOwnedHelper(app, 'cacheReadiness', (options = {}) => this.readiness(options), this._helperRecords);
    defineOwnedHelper(app, 'cacheMetrics', () => this.metrics(), this._helperRecords);
    defineOwnedHelper(app, 'cacheDiagnostics', () => this.diagnostics(), this._helperRecords);
    defineOwnedHelper(app, 'withCacheContext', (value, callback, ...args) => this.manager().runWithContext(value, callback, ...args), this._helperRecords);
    defineOwnedHelper(app, 'cacheRoute', (options = {}) => createRouteCacheMiddleware(this.manager(), {
      ...(this.settings.integrations.route.options || {}),
      ...options,
    }), this._helperRecords);
    defineOwnedHelper(app, 'modelCache', (Model, options = {}) => createModelCache(
      Model,
      this.repository(options.store || this.settings.integrations.model.store),
      { ...(this.settings.integrations.model.options || {}), ...options },
    ), this._helperRecords);

    // Application.cache() is deliberately not replaced. In the current
    // framework it resolves the compatibility binding named `cache`, which must
    // remain the primitive engine for RawMongo and existing applications.
  }

  manager() {
    if (this._manager) return this._manager;
    if ([CACHE_PROVIDER_STATES.CLOSING, CACHE_PROVIDER_STATES.CLOSED].includes(this.state)) {
      throw new CacheProviderError('Cache manager is unavailable after provider shutdown.', {
        code: 'CACHE_PROVIDER_CLOSED',
        phase: 'resolve',
      });
    }
    if (!this.settings) this.settings = resolveProviderSettings(this.app);
    this.logger = resolveLogger(this.app);
    let managerConfig = this.settings.cacheConfig;
    if (this.settings.invalidation.enabled) {
      const invalidation = isPlainObject(managerConfig.invalidation) ? managerConfig.invalidation : {};
      const shared = actualRedisClient(safeResolve(this.app, this.settings.redis.binding, null))
        || actualRedisClient(safeResolve(this.app, 'redis.cache', null))
        || actualRedisClient(safeResolve(this.app, 'redis.client', null))
        || actualRedisClient(safeResolve(this.app, 'redis', null));
      const publisher = actualRedisClient(invalidation.publisher)
        || actualRedisClient(safeResolve(this.app, 'redis.publisher', null))
        || shared;
      const subscriber = actualRedisClient(invalidation.subscriber)
        || actualRedisClient(safeResolve(this.app, 'redis.subscriber', null))
        || shared;
      if (publisher || subscriber || shared) {
        managerConfig = deepMerge(managerConfig, {
          invalidation: {
            ...invalidation,
            ...(shared ? { redis: shared } : {}),
            ...(publisher ? { publisher } : {}),
            ...(subscriber ? { subscriber } : {}),
          },
        });
      }
    }
    this._manager = new CacheManager(this.app, {
      logger: this.logger,
      config: managerConfig,
    });
    this._metrics.managerCreations++;
    this._installWarmers(this._manager);
    return this._manager;
  }

  store(name = null) {
    const manager = this.manager();
    const before = manager.instantiatedStores().length;
    const cache = manager.store(name);
    if (manager.instantiatedStores().length > before) this._metrics.storesCreated++;
    this._observeStore(cache, String(name || manager.defaultStore));
    return cache;
  }

  repository(name = null) {
    return this.manager().repository(name);
  }

  _observeStore(cache, name) {
    if (!cache || this._observedStores.has(cache)) return cache;
    this._observedStores.add(cache);
    const event = (type) => (...args) => {
      dispatch(this.app, `cache:store:${type}`, {
        store: name,
        ...(type === 'error' ? { error: safeError(args[0], { includeStack: this.settings.instrumentation.includeStack }) } : {}),
      });
    };
    cache.on?.('redis:ready', event('redis-ready'));
    cache.on?.('redis:reconnecting', event('redis-reconnecting'));
    cache.on?.('cacheError', event('error'));
    if (this.settings.boot.freezeExtensions && typeof cache.freezeExtensions === 'function') cache.freezeExtensions();
    return cache;
  }

  _installWarmers(manager) {
    if (this._warmersInstalled) return;
    const warmers = isPlainObject(this.settings.cacheConfig.warmers) ? this.settings.cacheConfig.warmers : {};
    for (const [name, definition] of Object.entries(warmers)) {
      if (typeof definition === 'function') {
        manager.registerWarmer(name, definition, { replace: true });
        continue;
      }
      if (!isPlainObject(definition)) continue;
      const producer = definition.producer || definition.fetch;
      if (typeof producer !== 'function') continue;
      manager.registerWarmer(name, async (_defaultRepository, activeManager) => {
        let repository = activeManager.repository(definition.store)
          .namespace(definition.namespace || 'warmers')
          .tags(definition.tags || [])
          .ttl(definition.ttl || '5m');
        if (definition.tenant != null) repository = repository.tenant(definition.tenant);
        return repository.refresh(definition.key || name, definition.ttl || '5m', () => producer({
          app: this.app,
          manager: activeManager,
          repository,
          provider: this,
        }));
      }, { replace: true });
    }
    this._warmersInstalled = true;
  }

  boot(context = {}) {
    if ([CACHE_PROVIDER_STATES.READY, CACHE_PROVIDER_STATES.DEGRADED].includes(this.state)) return Promise.resolve(this);
    if (this._bootPromise) return this._bootPromise;
    if (this.state === CACHE_PROVIDER_STATES.IDLE) this.register(context);
    if (this.state === CACHE_PROVIDER_STATES.FAILED) {
      return Promise.reject(new CacheProviderError('Cache provider is in a failed state and cannot be rebooted safely because resolved singleton bindings may reference the failed manager.', {
        code: 'CACHE_PROVIDER_FAILED',
        phase: 'boot',
        details: { error: this.lastError },
      }));
    }
    const operation = this._boot(context);
    const shared = operation.finally(() => {
      if (this._bootPromise === shared) this._bootPromise = null;
    });
    this._bootPromise = shared;
    return shared;
  }

  async _boot(context = {}) {
    const startedAt = performance.now();
    this._metrics.bootTotal++;
    this._metrics.lastBootAt = Date.now();
    this.startedAt ||= Date.now();
    this.state = CACHE_PROVIDER_STATES.BOOTING;
    this.lastError = null;
    this._bootController = new AbortController();
    const signal = context.signal || this._bootController.signal;
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(this.app);
    const manager = this.manager();
    const report = {
      ok: true,
      degraded: false,
      profile: this.settings.profile,
      defaultStore: this.settings.defaultStore,
      steps: [],
      warnings: this.recommendations(),
      startedAt: new Date().toISOString(),
      elapsedMs: 0,
    };

    const step = async (name, callback, options = {}) => {
      const stepStarted = performance.now();
      try {
        if (signal?.aborted) throw signal.reason || new CacheProviderError(`Cache boot step [${name}] was aborted.`, {
          code: 'CACHE_PROVIDER_ABORTED', phase: name,
        });
        const value = await callback();
        const degraded = value && typeof value === 'object' && value.ok === false;
        if (degraded) {
          report.ok = false;
          report.degraded = true;
        }
        report.steps.push({
          name,
          ok: !degraded,
          required: options.required === true,
          elapsedMs: performance.now() - stepStarted,
          value,
        });
        return value;
      } catch (error) {
        const entry = {
          name,
          ok: false,
          required: options.required === true,
          elapsedMs: performance.now() - stepStarted,
          error: safeError(error, { phase: name, includeStack: this.settings.instrumentation.includeStack }),
        };
        report.steps.push(entry);
        report.ok = false;
        report.degraded = true;
        dispatch(this.app, 'cache:provider:step-failed', entry);
        if (options.required === true) {
          try { Object.defineProperty(error, 'cacheProviderRequired', { value: true, configurable: true }); } catch {}
          throw error;
        }
        if (this.settings.boot.failFast) throw error;
        log(this.logger, 'warn', `[CacheServiceProvider] Optional boot step [${name}] failed.`, entry.error);
        return null;
      }
    };

    try {
      await step('readiness-registration', () => this._registerReadiness(), { required: false });
      await step('configuration-preflight', () => this._preflight(), { required: true });
      await step('distributed-invalidation', () => (
        startBackground
          ? this._startInvalidation(signal)
          : { skipped: true, reason: 'console-invocation-policy' }
      ), {
        required: startBackground && this.settings.invalidation.required,
      });
      await step('store-startup', () => this._startConfiguredStores(signal), {
        required: this.settings.redis.required || this.settings.boot.requiredStores.length > 0,
      });
      await step('view-integration', () => this._wireView(), { required: this.settings.integrations.view.required });
      await step('route-integration', () => this._wireRouter(), { required: this.settings.integrations.route.required });
      await step('model-integration', () => this._wireModel(), { required: this.settings.integrations.model.required });
      if (this.settings.boot.warm) {
        await step('cache-warmers', () => this.runWarmers(null, {
          concurrency: this.settings.boot.warmConcurrency,
          failFast: this.settings.boot.warmFailFast,
          signal,
        }), { required: this.settings.boot.warmFailFast });
      }
      if (this.settings.boot.healthCheckOnBoot && this.settings.health.enabled) {
        await step('boot-health-check', async () => {
          const health = await this.readiness({ instantiate: true, signal });
          if (!health.ok) throw new CacheProviderError('Cache boot readiness check failed.', {
            code: 'CACHE_PROVIDER_NOT_READY',
            phase: 'boot-health-check',
            details: health,
          });
          return health;
        }, { required: this.settings.boot.failFast || this.settings.redis.required });
      }

      if (startBackground) this._startHealthHeartbeat();
      this.state = report.degraded ? CACHE_PROVIDER_STATES.DEGRADED : CACHE_PROVIDER_STATES.READY;
      if (report.degraded) this._metrics.degradedBoots++;
      this.readyAt = Date.now();
      report.elapsedMs = performance.now() - startedAt;
      report.completedAt = new Date().toISOString();
      this.lastBootReport = report;

      if (this.settings.instrumentation.bootSummary) {
        log(this.logger, report.degraded ? 'warn' : 'info', '[CacheServiceProvider] Boot completed.', {
          state: this.state,
          profile: this.settings.profile,
          defaultStore: manager.defaultStore,
          configuredStores: manager.configuredStores(),
          instantiatedStores: manager.instantiatedStores(),
          invalidation: manager._bus?.snapshot?.() || { enabled: false },
          elapsedMs: Number(report.elapsedMs.toFixed(3)),
        });
      }

      dispatch(this.app, report.degraded ? 'cache:provider:degraded' : 'cache:provider:ready', {
        state: this.state,
        profile: this.settings.profile,
        defaultStore: manager.defaultStore,
        stores: manager.instantiatedStores(),
        invalidation: manager._bus?.snapshot?.() || null,
        elapsedMs: report.elapsedMs,
      });
      return this;
    } catch (error) {
      this._metrics.bootFailures++;
      this.state = CACHE_PROVIDER_STATES.FAILED;
      this.lastError = safeError(error, { phase: 'boot', includeStack: this.settings.instrumentation.includeStack });
      report.ok = false;
      report.elapsedMs = performance.now() - startedAt;
      report.completedAt = new Date().toISOString();
      this.lastBootReport = report;
      dispatch(this.app, 'cache:provider:failed', { phase: 'boot', error: this.lastError, report });
      if (error?.cacheProviderRequired === true || this.settings.boot.failFast || this.settings.redis.required) {
        await manager.close({ timeoutMs: this.settings.boot.closeTimeoutMs }).catch(() => {});
        throw error;
      }
      this.state = CACHE_PROVIDER_STATES.DEGRADED;
      this._metrics.degradedBoots++;
      log(this.logger, 'error', '[CacheServiceProvider] Cache boot degraded; application boot will continue.', this.lastError);
      return this;
    } finally {
      this._metrics.bootDurationMs = performance.now() - startedAt;
      this._bootController = null;
    }
  }

  _preflight() {
    const failures = [];
    if (this.settings.redis.required && !this.settings.redis.enabled) {
      failures.push({ code: 'CACHE_REDIS_REQUIRED_DISABLED', message: 'CACHE_REDIS_REQUIRED=true requires CACHE_REDIS_ENABLED=true.' });
    }
    if (this.settings.invalidation.required && !this.settings.invalidation.enabled) {
      failures.push({ code: 'CACHE_INVALIDATION_REQUIRED_DISABLED', message: 'Required distributed invalidation is disabled.' });
    }
    if (this.settings.invalidation.enabled && !this.settings.redis.enabled) {
      failures.push({ code: 'CACHE_INVALIDATION_REDIS_DISABLED', message: 'Distributed invalidation requires Redis.' });
    }
    const encryption = this.settings.cacheConfig.encryption || {};
    const encryptionKeys = Array.isArray(encryption.keys) ? encryption.keys : [];
    if (encryption.enabled === true && encryption.key == null && encryptionKeys.length === 0) {
      failures.push({ code: 'CACHE_ENCRYPTION_KEY_MISSING', message: 'Cache L2 encryption is enabled without configured key material.' });
    }
    for (const storeName of this.settings.configuredStores) {
      const policy = storeRedisPolicy(this.settings.cacheConfig, storeName);
      if (policy.required && !policy.enabled) {
        failures.push({
          code: 'CACHE_STORE_REDIS_POLICY_INVALID',
          message: `Cache store [${storeName}] uses consistency [${policy.consistency}] but Redis L2 is disabled.`,
          store: storeName,
          consistency: policy.consistency,
        });
      }
    }
    if (failures.length) {
      throw new CacheProviderError('Cache provider configuration preflight failed.', {
        code: 'CACHE_PROVIDER_CONFIGURATION_INVALID',
        phase: 'configuration-preflight',
        details: { failures },
      });
    }
    return { ok: true, warnings: this.recommendations() };
  }

  async _startInvalidation(signal) {
    if (!this.settings.invalidation.enabled) return { enabled: false, started: false };
    const bus = await withTimeout(
      this.manager().startInvalidationBus(),
      this.settings.invalidation.startTimeoutMs,
      'cache invalidation startup',
      signal,
    );
    const snapshot = bus?.snapshot?.() || { enabled: true, started: !!bus };
    dispatch(this.app, 'cache:invalidation:ready', snapshot);
    return snapshot;
  }

  async _startConfiguredStores(signal) {
    const names = new Set(this.settings.boot.eagerStores);
    if (this.settings.boot.eagerDefault) names.add(this.settings.defaultStore);
    for (const storeName of this.settings.boot.requiredStores) names.add(storeName);

    const entries = Array.from(names);
    if (!entries.length) return { ok: true, stores: [], failed: [] };

    const stores = await mapConcurrent(entries, this.settings.boot.storeConcurrency, async (storeName) => {
      const policy = storeRedisPolicy(this.settings.cacheConfig, storeName);
      const required = policy.required || this.settings.boot.requiredStores.includes(storeName);
      try {
        if (signal?.aborted) throw signal.reason || new CacheProviderError('Cache store startup was aborted.', {
          code: 'CACHE_PROVIDER_ABORTED', phase: 'store-startup', details: { store: storeName },
        });
        const cache = this.store(storeName);
        await cache.start?.();
        if (policy.required) {
          if (!cache.useRedis) {
            throw new CacheProviderError(`Cache store [${storeName}] requires Redis L2, but Redis is not enabled for the store.`, {
              code: 'CACHE_PROVIDER_REQUIRED_STORE_NO_REDIS',
              phase: 'store-startup',
              details: { store: storeName, consistency: policy.consistency },
            });
          }
          try {
            await ensureRedisReady(cache, this.settings.redis.readyTimeoutMs, signal);
          } catch (error) {
            this._metrics.redisReadinessFailures++;
            throw new CacheProviderError(`Redis L2 for required cache store [${storeName}] did not become ready.`, {
              code: 'CACHE_PROVIDER_REDIS_NOT_READY',
              phase: 'store-startup',
              retryable: true,
              cause: error,
              details: { store: storeName },
            });
          }
        }
        const result = {
          store: storeName,
          ok: true,
          required,
          redis: cache.useRedis,
          ready: cache.isReady?.() !== false,
        };
        dispatch(this.app, 'cache:store:ready', result);
        return result;
      } catch (error) {
        const result = {
          store: storeName,
          ok: false,
          required,
          error: safeError(error, {
            phase: 'store-startup',
            includeStack: this.settings.instrumentation.includeStack,
          }),
        };
        dispatch(this.app, 'cache:store:failed', result);
        if (required) throw error;
        log(this.logger, 'warn', `[CacheServiceProvider] Optional cache store [${storeName}] failed to start.`, result.error);
        return result;
      }
    });

    const failed = stores.filter((entry) => !entry.ok);
    return { ok: failed.length === 0, stores: stores.filter((entry) => entry.ok), failed };
  }

  _wireView() {
    const policy = this.settings.integrations.view;
    if (!policy.enabled) return { enabled: false, wired: false };
    const view = safeResolve(this.app, 'view', null);
    if (!view) {
      if (policy.required) throw new CacheProviderError('Required RawNode View service is unavailable.', {
        code: 'CACHE_PROVIDER_VIEW_UNAVAILABLE', phase: 'view-integration',
      });
      return { enabled: true, wired: false, reason: 'view-unavailable' };
    }
    try {
      const wired = policy.fragments
        ? registerViewCache(view, this.manager(), policy.options)
        : false;
      this._metrics.integrationSuccesses++;
      return { enabled: true, wired, fragments: policy.fragments };
    } catch (error) {
      this._metrics.integrationFailures++;
      throw new CacheProviderError('RawNode View cache integration failed.', {
        code: 'CACHE_PROVIDER_VIEW_INTEGRATION_FAILED',
        phase: 'view-integration',
        cause: error,
      });
    }
  }

  _wireRouter() {
    const policy = this.settings.integrations.route;
    if (!policy.enabled) return { enabled: false, wired: false };
    const router = safeResolve(this.app, 'router', null);
    if (!router) {
      if (policy.required) throw new CacheProviderError('Required RawNode Router service is unavailable.', {
        code: 'CACHE_PROVIDER_ROUTER_UNAVAILABLE', phase: 'route-integration',
      });
      return { enabled: true, wired: false, reason: 'router-unavailable' };
    }
    const factory = (options = {}) => createRouteCacheMiddleware(this.manager(), {
      ...policy.options,
      ...options,
    });
    const existing = typeof router.cacheMiddleware === 'function' || typeof router.routeCache === 'function';
    let wired = existing;
    wired = defineOwnedHelper(router, 'cacheMiddleware', factory, this._routerRecords, ROUTER_OWNER) || wired;
    wired = defineOwnedHelper(router, 'routeCache', factory, this._routerRecords, ROUTER_OWNER) || wired;
    if (wired) this._metrics.integrationSuccesses++;
    if (!wired && policy.required) throw new CacheProviderError('Required Router cache helpers could not be installed.', {
      code: 'CACHE_PROVIDER_ROUTER_WIRING_FAILED', phase: 'route-integration',
    });
    return { enabled: true, wired, existing };
  }

  async _wireModel() {
    const policy = this.settings.integrations.model;
    if (!policy.enabled) return { enabled: false, wired: false };

    // RawMongo's own provider is the preferred coordinator because it can wire
    // every named connection and preserve transaction-aware query-cache rules.
    const mongo = safeResolve(this.app, 'mongo', null) || safeResolve(this.app, 'rawmongo', null);
    if (mongo && typeof mongo.wireCache === 'function') {
      if (mongo._cacheCoordinators instanceof Map && mongo._cacheCoordinators.size > 0) {
        return { enabled: true, wired: true, coordinator: 'mongo-manager', existing: true };
      }
      try {
        const wired = await mongo.wireCache(this.store(policy.store), {
          ...policy.options,
          enabled: true,
        });
        this._metrics.integrationSuccesses++;
        return { enabled: true, wired: wired !== false, coordinator: 'mongo-manager' };
      } catch (error) {
        this._metrics.integrationFailures++;
        throw new CacheProviderError('RawMongo manager cache integration failed.', {
          code: 'CACHE_PROVIDER_MODEL_INTEGRATION_FAILED',
          phase: 'model-integration',
          cause: error,
        });
      }
    }

    const Model = safeResolve(this.app, 'Model', null)
      || safeResolve(this.app, 'rawmongo.Model', null)
      || safeResolve(this.app, 'mongo.Model', null);
    if (!Model) {
      if (policy.required) throw new CacheProviderError('Required RawMongo Model service is unavailable.', {
        code: 'CACHE_PROVIDER_MODEL_UNAVAILABLE', phase: 'model-integration',
      });
      return { enabled: true, wired: false, reason: 'model-unavailable' };
    }

    try {
      const previous = Object.prototype.hasOwnProperty.call(Model, '_cache') ? Model._cache : undefined;
      if (typeof Model.setCache === 'function') Model.setCache(this.store(policy.store));
      this._integrationDisposers.push(() => {
        try { if (typeof Model.setCache === 'function') Model.setCache(previous ?? null); } catch {}
      });
      this._metrics.integrationSuccesses++;
      return { enabled: true, wired: true, coordinator: 'model-static' };
    } catch (error) {
      this._metrics.integrationFailures++;
      throw new CacheProviderError('RawMongo Model cache integration failed.', {
        code: 'CACHE_PROVIDER_MODEL_INTEGRATION_FAILED',
        phase: 'model-integration',
        cause: error,
      });
    }
  }

  async runWarmers(only = null, options = {}) {
    const manager = this.manager();
    const entries = only
      ? [[String(only), manager.warmer(only)]]
      : Array.from(manager.warmers());
    const valid = entries.filter(([, warmer]) => typeof warmer === 'function');
    if (!valid.length) return { ok: true, warmed: [], failed: [], skipped: only ? [`Unknown warmer [${only}].`] : ['No cache warmers registered.'] };

    const results = await mapConcurrent(valid, options.concurrency || this.settings.boot.warmConcurrency, async ([name, warmer]) => {
      const startedAt = performance.now();
      this._metrics.warmerRuns++;
      try {
        if (options.signal?.aborted) throw options.signal.reason || new CacheProviderError('Cache warmer execution was aborted.', {
          code: 'CACHE_PROVIDER_ABORTED', phase: 'cache-warmers',
        });
        const value = await warmer(manager.repository(), manager, name);
        return { name, ok: true, elapsedMs: performance.now() - startedAt, value };
      } catch (error) {
        this._metrics.warmerFailures++;
        const result = { name, ok: false, elapsedMs: performance.now() - startedAt, error: safeError(error, { includeStack: this.settings.instrumentation.includeStack }) };
        if (options.failFast) throw error;
        return result;
      }
    });
    const failed = results.filter((entry) => !entry.ok);
    return { ok: failed.length === 0, warmed: results.filter((entry) => entry.ok), failed };
  }

  async health(storeOrOptions = null, maybeOptions = {}) {
    this._metrics.healthChecks++;
    const store = typeof storeOrOptions === 'string' ? storeOrOptions : null;
    const options = isPlainObject(storeOrOptions) ? storeOrOptions : maybeOptions;
    if (store) {
      const cache = this.store(store);
      const health = cache.health?.() || { ok: true };
      const policy = storeRedisPolicy(this.settings.cacheConfig, store);
      const criticalWarnings = readinessFailureWarnings(health, policy.required, this.settings.health.failOnDegraded);
      return {
        ok: criticalWarnings.length === 0,
        store,
        requiredRedis: policy.required,
        criticalWarnings,
        health,
        checkedAt: new Date().toISOString(),
      };
    }
    return this.readiness({ ...options, mode: 'health' });
  }

  async readiness(options = {}) {
    this._metrics.readinessChecks++;
    const key = `${options.instantiate === true ? 1 : 0}:${options.connect === false ? 0 : 1}`;
    if (this._healthPromises.has(key)) return this._healthPromises.get(key);
    const operation = this._readiness(options);
    this._healthPromises.set(key, operation);
    try {
      return await operation;
    } finally {
      if (this._healthPromises.get(key) === operation) this._healthPromises.delete(key);
    }
  }

  async _readiness(options = {}) {
    const checkedAt = new Date().toISOString();
    if (this.state === CACHE_PROVIDER_STATES.FAILED) return { ok: false, state: this.state, error: this.lastError, checkedAt };
    if ([CACHE_PROVIDER_STATES.CLOSING, CACHE_PROVIDER_STATES.CLOSED].includes(this.state)) return { ok: false, state: this.state, checkedAt };
    if (!this._manager) return { ok: true, state: this.state, lazy: true, stores: {}, checkedAt };

    const names = new Set(this._manager.instantiatedStores());
    for (const name of this.settings.health.probeStores) names.add(name);
    if (options.instantiate === true) {
      for (const name of this.settings.boot.requiredStores) names.add(name);
      if (this.settings.boot.eagerDefault) names.add(this.settings.defaultStore);
      for (const name of this.settings.boot.eagerStores) names.add(name);
    }

    const stores = {};
    const failures = [];
    for (const name of names) {
      const cache = this.store(name);
      const policy = storeRedisPolicy(this.settings.cacheConfig, name);
      if (policy.required && !cache.useRedis) {
        failures.push({ store: name, reason: 'redis_required_but_disabled' });
      } else if (policy.required && !clientIsReady(cache.redis) && options.connect !== false) {
        try { await ensureRedisReady(cache, this.settings.redis.readyTimeoutMs, options.signal); }
        catch (error) {
          failures.push({ store: name, reason: 'redis_not_ready', error: safeError(error) });
        }
      }
      const health = cache.health?.() || { ok: true };
      const criticalWarnings = readinessFailureWarnings(health, policy.required, this.settings.health.failOnDegraded);
      if (criticalWarnings.length) failures.push({ store: name, reason: 'degraded', warnings: criticalWarnings });
      stores[name] = { requiredRedis: policy.required, criticalWarnings, health };
    }

    if (this.settings.invalidation.required && !this._manager._bus?.started) {
      failures.push({ reason: 'invalidation_not_ready' });
    }

    const result = {
      ok: failures.length === 0,
      state: this.state,
      profile: this.settings.profile,
      lazy: names.size === 0,
      invalidation: this._manager._bus?.snapshot?.() || { enabled: this.settings.invalidation.enabled, started: false },
      stores,
      failures,
      checkedAt,
    };
    this.lastHealth = result;
    return result;
  }

  async liveness() {
    this._metrics.livenessChecks++;
    const ok = ![CACHE_PROVIDER_STATES.FAILED, CACHE_PROVIDER_STATES.CLOSED].includes(this.state)
      && this._manager?.state !== 'closed';
    return {
      ok,
      state: this.state,
      managerState: this._manager?.state || 'lazy',
      uptimeMs: this.startedAt ? Date.now() - this.startedAt : 0,
      checkedAt: new Date().toISOString(),
    };
  }

  async dependencyHealth(options = {}) {
    const readiness = await this.readiness({
      ...options,
      instantiate: options.instantiate ?? (this.settings.redis.required || this.settings.boot.requiredStores.length > 0),
    });
    return {
      ok: readiness.ok,
      required: this.settings.health.critical,
      redisRequired: this.settings.redis.required,
      invalidationRequired: this.settings.invalidation.required,
      readiness,
    };
  }

  _registerReadiness() {
    if (!this.settings.health.enabled) return { enabled: false };
    const registry = safeResolve(this.app, 'app.readiness', null);
    if (!registry || typeof registry.register !== 'function') return { enabled: true, registered: false, reason: 'registry-unavailable' };
    this._readinessRegistry = registry;
    const readinessName = 'cache';
    const livenessName = 'cache.liveness';
    registry.register(readinessName, () => this.readiness({
      instantiate: this.settings.redis.required || this.settings.boot.requiredStores.length > 0,
    }), {
      critical: this.settings.health.critical,
      timeoutMs: this.settings.health.timeoutMs,
      tags: ['readiness', 'cache'],
    });
    registry.register(livenessName, () => this.liveness(), {
      critical: true,
      timeoutMs: this.settings.health.timeoutMs,
      tags: ['liveness', 'cache'],
    });
    this._readinessNames = [readinessName, livenessName];
    return { enabled: true, registered: true, names: [...this._readinessNames] };
  }

  _unregisterReadiness() {
    for (const name of this._readinessNames) {
      try { this._readinessRegistry?.unregister?.(name); } catch {}
    }
    this._readinessNames = [];
    this._readinessRegistry = null;
  }

  _startHealthHeartbeat() {
    this._stopHealthHeartbeat();
    const intervalMs = this.settings.health.heartbeatMs;
    if (!this.settings.health.enabled || intervalMs <= 0) return;
    let running = false;
    this._healthTimer = setInterval(async () => {
      if (running || [CACHE_PROVIDER_STATES.CLOSING, CACHE_PROVIDER_STATES.CLOSED].includes(this.state)) return;
      running = true;
      try {
        const health = await this.readiness({ instantiate: false });
        const status = health.ok ? 'ready' : 'degraded';
        const changed = this._healthStatus !== status;
        this._healthStatus = status;
        if (changed || this.settings.health.emitEverySample) {
          dispatch(this.app, health.ok ? 'cache:health:ready' : 'cache:health:degraded', health);
        }
      } catch (error) {
        dispatch(this.app, 'cache:health:error', { error: safeError(error) });
      } finally {
        running = false;
      }
    }, intervalMs);
    this._healthTimer.unref?.();
  }

  _stopHealthHeartbeat() {
    if (this._healthTimer) clearInterval(this._healthTimer);
    this._healthTimer = null;
    this._healthStatus = null;
  }

  metrics() {
    const stores = this._manager?.stats?.() || {};
    return {
      provider: {
        ...this._metrics,
        state: this.state,
        uptimeMs: this.startedAt ? Date.now() - this.startedAt : 0,
      },
      stores,
      sampledAt: new Date().toISOString(),
    };
  }

  prometheus(prefix = 'rawnode_cache') {
    const metricPrefix = String(prefix || 'rawnode_cache').replace(/[^a-zA-Z0-9_:]/g, '_');
    const stateValues = Object.values(CACHE_PROVIDER_STATES);
    const lines = [
      `# TYPE ${metricPrefix}_provider_state gauge`,
      ...stateValues.map((state) => `${metricPrefix}_provider_state{state=${JSON.stringify(state)}} ${this.state === state ? 1 : 0}`),
      `# TYPE ${metricPrefix}_provider_boot_total counter`,
      `${metricPrefix}_provider_boot_total ${this._metrics.bootTotal}`,
      `# TYPE ${metricPrefix}_provider_boot_failures_total counter`,
      `${metricPrefix}_provider_boot_failures_total ${this._metrics.bootFailures}`,
      `# TYPE ${metricPrefix}_provider_health_checks_total counter`,
      `${metricPrefix}_provider_health_checks_total ${this._metrics.healthChecks + this._metrics.readinessChecks + this._metrics.livenessChecks}`,
      `# TYPE ${metricPrefix}_provider_warmer_failures_total counter`,
      `${metricPrefix}_provider_warmer_failures_total ${this._metrics.warmerFailures}`,
    ];
    const storeMetrics = this._manager?.prometheus?.(metricPrefix) || '';
    return `${lines.join('\n')}\n${storeMetrics}`;
  }

  safeSettings() {
    return {
      environment: this.settings?.environment || null,
      production: this.settings?.production || false,
      profile: this.settings?.profile || null,
      defaultStore: this.settings?.defaultStore || null,
      configuredStores: this.settings ? [...this.settings.configuredStores] : [],
      redis: this.settings ? { ...this.settings.redis } : null,
      invalidation: this.settings ? { ...this.settings.invalidation } : null,
      boot: this.settings ? { ...this.settings.boot, eagerStores: [...this.settings.boot.eagerStores], requiredStores: [...this.settings.boot.requiredStores] } : null,
      health: this.settings ? { ...this.settings.health, probeStores: [...this.settings.health.probeStores] } : null,
      commands: this.settings ? { ...this.settings.commands } : null,
      integrations: this.settings ? {
        view: { enabled: this.settings.integrations.view.enabled, fragments: this.settings.integrations.view.fragments, required: this.settings.integrations.view.required },
        route: { enabled: this.settings.integrations.route.enabled, required: this.settings.integrations.route.required },
        model: { enabled: this.settings.integrations.model.enabled, required: this.settings.integrations.model.required, store: this.settings.integrations.model.store },
      } : null,
    };
  }

  recommendations() {
    if (!this.settings) return [];
    const output = [];
    const clustered = envInteger('NODE_APP_INSTANCE', 0, 0) > 0
      || envInteger('WEB_CONCURRENCY', 1, 1) > 1
      || envInteger('PM2_INSTANCES', 1, 1) > 1;
    if (this.settings.production && this.settings.profile === 'compat') {
      output.push({ level: 'warning', code: 'CACHE_PROFILE_COMPAT_PRODUCTION', message: 'Use CACHE_PROFILE=production after compatibility validation.' });
    }
    if (this.settings.invalidation.enabled && !this.settings.redis.enabled) {
      output.push({ level: 'error', code: 'CACHE_INVALIDATION_WITHOUT_REDIS', message: 'Distributed invalidation is enabled while Redis is disabled.' });
    }
    if (clustered && !this.settings.redis.enabled) {
      output.push({ level: 'warning', code: 'CACHE_CLUSTER_MEMORY_ONLY', message: 'Multiple processes with memory-only caching do not share entries, tags, locks or rate-limit counters.' });
    }
    if (clustered && this.settings.redis.enabled && !this.settings.invalidation.enabled) {
      output.push({ level: 'warning', code: 'CACHE_CLUSTER_INVALIDATION_DISABLED', message: 'Enable distributed invalidation to keep process-local L1 stores coherent.' });
    }
    if (this.settings.production && this.settings.cacheConfig.serialization?.checksum !== true) {
      output.push({ level: 'info', code: 'CACHE_CHECKSUM_RECOMMENDED', message: 'Enable CACHE_SERIALIZATION_CHECKSUM=true for production L2 corruption detection.' });
    }
    if (this.settings.cacheConfig.encryption?.enabled === true && this.settings.cacheConfig.encryption?.allowPlaintextRead !== false && this.settings.production) {
      output.push({ level: 'warning', code: 'CACHE_PLAINTEXT_MIGRATION_ENABLED', message: 'Disable plaintext L2 reads after the encrypted cache migration is complete.' });
    }
    if (this.settings.redis.enabled && this.settings.cacheConfig.l2?.maxPendingBytes == null) {
      output.push({ level: 'warning', code: 'CACHE_L2_BYTES_UNBOUNDED', message: 'Set CACHE_L2_MAX_PENDING_BYTES to bound Redis write-behind memory.' });
    }
    return output;
  }

  snapshot() {
    const manager = this._manager;
    return {
      ok: this.state !== CACHE_PROVIDER_STATES.FAILED,
      provider: 'rawnode.cache.enterprise',
      state: this.state,
      settings: this.safeSettings(),
      manager: manager ? {
        state: manager.state,
        defaultStore: manager.defaultStore,
        configuredStores: manager.configuredStores(),
        instantiatedStores: manager.instantiatedStores(),
        invalidation: manager._bus?.snapshot?.() || null,
        backgroundTasks: manager._backgroundTasks?.size || 0,
      } : { state: 'lazy', configuredStores: this.settings ? [...this.settings.configuredStores] : [] },
      integrations: {
        applicationHelpers: this._helperRecords.map((record) => record.name),
        routerHelpers: this._routerRecords.map((record) => record.name),
        disposers: this._integrationDisposers.length,
      },
      readiness: { registered: [...this._readinessNames] },
      lastError: this.lastError,
      lastHealth: this.lastHealth,
      lastBootReport: this.lastBootReport,
      metrics: { ...this._metrics },
      recommendations: this.recommendations(),
      startedAt: this.startedAt || null,
      readyAt: this.readyAt || null,
      closedAt: this.closedAt || null,
    };
  }

  async diagnostics() {
    const readiness = await this.readiness({ instantiate: false }).catch((error) => ({ ok: false, error: safeError(error) }));
    return {
      ...this.snapshot(),
      readiness,
      configuration: this._manager?.safeConfiguration?.() || null,
      stores: this._manager ? Object.fromEntries(Array.from(this._manager._stores, ([name, cache]) => [name, cache.diagnostics?.() || null])) : {},
    };
  }

  teardown(context = {}) {
    if (this.state === CACHE_PROVIDER_STATES.CLOSED) return Promise.resolve(this.snapshot());
    if (this._closePromise) return this._closePromise;
    const operation = this._teardown(context);
    const shared = operation.finally(() => {
      if (this._closePromise === shared) this._closePromise = null;
    });
    this._closePromise = shared;
    return shared;
  }

  async _teardown(context = {}) {
    const startedAt = performance.now();
    this._metrics.closeTotal++;
    this.state = CACHE_PROVIDER_STATES.CLOSING;
    this._bootController?.abort?.(new CacheProviderError('Cache provider is shutting down.', {
      code: 'CACHE_PROVIDER_SHUTDOWN', phase: 'teardown',
    }));
    this._stopHealthHeartbeat();
    this._healthPromises.clear();
    this._unregisterReadiness();

    restoreOwnedHelpers(this._routerRecords, ROUTER_OWNER);
    for (let index = this._integrationDisposers.length - 1; index >= 0; index--) {
      try { await this._integrationDisposers[index](); } catch {}
    }
    this._integrationDisposers.length = 0;

    let closeResult = null;
    try {
      if (this._manager) {
        closeResult = await withTimeout(
          this._manager.close({ timeoutMs: this.settings?.boot?.closeTimeoutMs }),
          this.settings?.boot?.closeTimeoutMs || 10_000,
          'cache provider shutdown',
          context.signal || null,
        );
      }
      this.state = CACHE_PROVIDER_STATES.CLOSED;
      this.closedAt = Date.now();
      this._metrics.lastCloseAt = this.closedAt;
      dispatch(this.app, 'cache:provider:closed', { ok: true, result: closeResult });
      return this.snapshot();
    } catch (error) {
      this._metrics.closeFailures++;
      this.lastError = safeError(error, { phase: 'teardown', includeStack: this.settings?.instrumentation?.includeStack });
      this.state = CACHE_PROVIDER_STATES.CLOSED;
      this.closedAt = Date.now();
      dispatch(this.app, 'cache:provider:close-failed', { error: this.lastError });
      log(this.logger, 'warn', '[CacheServiceProvider] Cache shutdown did not complete cleanly.', this.lastError);
      if (context.throwOnError === true) throw error;
      return this.snapshot();
    } finally {
      restoreOwnedHelpers(this._helperRecords, HELPER_OWNER);
      this._metrics.closeDurationMs = performance.now() - startedAt;
    }
  }

  async [Symbol.asyncDispose]() {
    await this.teardown();
  }
}

export default CacheServiceProvider;
