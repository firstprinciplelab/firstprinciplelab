'use strict';

// src/foundation/providers/BSONServiceProvider.js

import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';

import path from 'node:path';
import { Buffer } from 'node:buffer';
import { readFile, stat } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';

import BSONImport from '#bson';

/* -------------------------------------------------------------------------- */
/* BSON module normalization                                                    */
/* -------------------------------------------------------------------------- */

function normalizeBSONModule(value) {
  if (value && typeof value.createBSON === 'function') return value;
  if (value?.default && typeof value.default.createBSON === 'function') return value.default;
  return value;
}

const BSON = normalizeBSONModule(BSONImport);

if (!BSON || typeof BSON.createBSON !== 'function') {
  throw new TypeError(
    '[BSONServiceProvider] #bson must expose createBSON(), serialize(), and deserialize().',
  );
}

/* -------------------------------------------------------------------------- */
/* Tiny zero-dependency utilities                                               */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const BYTE_UNITS = Object.freeze({
  b: 1,
  kb: 1024,
  kib: 1024,
  mb: 1024 * 1024,
  mib: 1024 * 1024,
  gb: 1024 * 1024 * 1024,
  gib: 1024 * 1024 * 1024,
});

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function deepGet(object, key, fallback = undefined) {
  if (!object || typeof key !== 'string' || !key) return fallback;
  const parts = key.split('.').filter(Boolean);
  let current = object;

  for (const part of parts) {
    if (current == null) return fallback;
    current = current[part];
  }

  return current === undefined ? fallback : current;
}

function deepMerge(...values) {
  const output = {};

  for (const value of values) {
    if (!isPlainObject(value)) continue;

    for (const [key, child] of Object.entries(value)) {
      if (child === undefined) continue;

      if (isPlainObject(child) && isPlainObject(output[key])) {
        output[key] = deepMerge(output[key], child);
      } else if (isPlainObject(child)) {
        output[key] = deepMerge(child);
      } else if (Array.isArray(child)) {
        output[key] = child.slice();
      } else if (child instanceof Set) {
        output[key] = new Set(child);
      } else {
        output[key] = child;
      }
    }
  }

  return output;
}

function deepFreeze(value, seen = new Set()) {
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);

  if (value instanceof Set || value instanceof Map) return value;

  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function configGet(config, key, fallback = undefined) {
  if (!config) return fallback;

  if (typeof config.get === 'function') {
    try {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
  }

  return deepGet(config, key, fallback);
}

function envString(name, fallback = undefined) {
  const value = process.env[name];
  if (value === undefined || value === null) return fallback;
  const normalized = String(value).trim();
  return normalized === '' ? fallback : normalized;
}

function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (value === undefined || value === null || value === '') return fallback;

  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envBool(name, fallback = undefined) {
  const value = envString(name, undefined);
  return value === undefined ? fallback : parseBool(value, fallback);
}

function parseInteger(value, fallback = undefined, options = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  const integer = Math.trunc(number);
  const minimum = options.minimum ?? Number.MIN_SAFE_INTEGER;
  const maximum = options.maximum ?? Number.MAX_SAFE_INTEGER;
  return Math.min(maximum, Math.max(minimum, integer));
}

function envInteger(name, fallback = undefined, options = {}) {
  return parseInteger(envString(name, undefined), fallback, options);
}

function parseNumber(value, fallback = undefined, options = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  const minimum = options.minimum ?? -Number.MAX_VALUE;
  const maximum = options.maximum ?? Number.MAX_VALUE;
  return Math.min(maximum, Math.max(minimum, number));
}

function parseBytes(value, fallback = undefined, options = {}) {
  if (value === undefined || value === null || value === '') return fallback;

  let bytes;
  if (typeof value === 'number') {
    bytes = value;
  } else {
    const normalized = String(value).trim().toLowerCase().replaceAll('_', '');
    const match = normalized.match(/^([0-9]+(?:\.[0-9]+)?)\s*(b|kb|kib|mb|mib|gb|gib)?$/i);
    if (!match) return fallback;
    bytes = Number(match[1]) * (BYTE_UNITS[match[2] || 'b'] || 1);
  }

  if (!Number.isFinite(bytes)) return fallback;
  const integer = Math.trunc(bytes);
  const minimum = options.minimum ?? 1;
  const maximum = options.maximum ?? Number.MAX_SAFE_INTEGER;
  return Math.min(maximum, Math.max(minimum, integer));
}

function envBytes(name, fallback = undefined, options = {}) {
  return parseBytes(envString(name, undefined), fallback, options);
}

function parseList(value, fallback = []) {
  if (value === undefined || value === null || value === false || value === '') {
    return Array.isArray(fallback) ? fallback.slice() : [];
  }

  if (Array.isArray(value)) return value.slice();
  if (value instanceof Set) return Array.from(value);

  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function envList(name, fallback = []) {
  const value = envString(name, undefined);
  return value === undefined ? parseList(fallback) : parseList(value);
}

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function safeHas(app, key) {
  try {
    if (typeof app?.has === 'function' && app.has(key)) return true;
  } catch {}

  try {
    return !!app?.container?.has?.(key);
  } catch {
    return false;
  }
}

function safeResolve(app, key, fallback = null) {
  try {
    if (safeHas(app, key) || key === 'app' || key === 'config') {
      const value = app?.resolve?.(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

function resolveLogger(app) {
  const logger = safeResolve(app, 'logger', null);
  if (logger && (
    typeof logger.info === 'function' ||
    typeof logger.warn === 'function' ||
    typeof logger.error === 'function' ||
    typeof logger.log === 'function'
  )) {
    return logger;
  }
  return console;
}

function log(logger, level, ...args) {
  const operation = logger?.[level] || logger?.log || console.log;
  try {
    operation.call(logger, ...args);
  } catch {
    console.log(...args);
  }
}

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  throw new Error(`[BSONServiceProvider] Cannot bind singleton [${String(key)}].`);
}

function bindInstance(app, key, value) {
  if (typeof app?.instance === 'function') return app.instance(key, value);
  if (typeof app?.container?.instance === 'function') return app.container.instance(key, value);
  return bindSingleton(app, key, () => value);
}

function bindSingletonIfMissing(app, key, factory) {
  if (safeHas(app, key)) return app;
  return bindSingleton(app, key, factory);
}

function alias(app, aliasKey, targetKey) {
  try {
    if (typeof app?.alias === 'function') return app.alias(aliasKey, targetKey);
  } catch {}

  try {
    return app?.container?.alias?.(aliasKey, targetKey);
  } catch {
    return undefined;
  }
}

function tag(app, key, ...tags) {
  try {
    if (typeof app?.tag === 'function') return app.tag(key, ...tags);
  } catch {}

  try {
    return app?.container?.tag?.(key, ...tags);
  } catch {
    return undefined;
  }
}

function defineHelper(target, name, value) {
  if (!target || Object.prototype.hasOwnProperty.call(target, name) || name in target) return false;
  Object.defineProperty(target, name, {
    configurable: true,
    enumerable: false,
    writable: false,
    value,
  });
  return true;
}

function resolveEvents(app) {
  const events = safeResolve(app, 'events', null);
  return events && (
    typeof events.dispatch === 'function' ||
    typeof events.emit === 'function'
  ) ? events : null;
}

async function dispatch(app, eventName, payload = {}) {
  const events = resolveEvents(app);
  if (!events) return undefined;

  try {
    if (typeof events.dispatch === 'function') return await events.dispatch(eventName, payload);
    return events.emit(eventName, payload);
  } catch {
    // BSON lifecycle telemetry is isolated from application startup/shutdown.
    return undefined;
  }
}

function safeError(error) {
  if (!error) return null;
  return Object.freeze({
    name: error.name || 'Error',
    code: error.code,
    message: error.message || String(error),
    offset: error.offset,
    path: error.path,
  });
}

function withTimeout(promise, timeoutMs, label) {
  const duration = parseInteger(timeoutMs, 0, { minimum: 0 });
  if (!duration) return Promise.resolve(promise);

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const error = new Error(`${label || 'Operation'} timed out after ${duration}ms.`);
      error.code = 'BSON_PROVIDER_TIMEOUT';
      reject(error);
    }, duration);
    timer.unref?.();

    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function appEnvironment(app) {
  return String(
    app?.environment ||
    process.env.APP_ENV ||
    process.env.NODE_ENV ||
    'development',
  ).trim().toLowerCase();
}

function normalizePolicy(value, allowed, fallback) {
  const normalized = value == null ? '' : String(value).trim().toLowerCase();
  return allowed.includes(normalized) ? normalized : fallback;
}

function constructorLabel(value) {
  if (typeof value === 'function') return value.name || '[anonymous constructor]';
  return String(value);
}

function publicSettings(settings) {
  return deepFreeze({
    enabled: settings.enabled,
    environment: settings.environment,
    profile: typeof settings.profile === 'string' ? settings.profile : settings.profile?.name || 'custom',
    provider: { ...settings.provider },
    serialize: { ...settings.serialize },
    deserialize: deepMerge(settings.deserialize),
    limits: { ...settings.limits },
    security: { ...settings.security },
    memory: { ...settings.memory },
    workers: { ...settings.workers },
    observability: { ...settings.observability },
    cache: { ...settings.cache },
    rawmongo: deepMerge(settings.rawmongo),
    toBSONAllowlist: settings.toBSONAllowlist.map(constructorLabel),
  });
}

/* -------------------------------------------------------------------------- */
/* Configuration normalization                                                 */
/* -------------------------------------------------------------------------- */

export function normalizeBSONSettings(app, api = BSON) {
  const config = safeResolve(app, 'config', null);
  const configured = configGet(config, 'bson', {}) || {};
  const environment = appEnvironment(app);
  const production = environment === 'production';

  const configuredProvider = isPlainObject(configured.provider) ? configured.provider : {};
  const configuredRawMongo = isPlainObject(configured.rawmongo) ? configured.rawmongo : {};

  const profile = firstDefined(
    envString('BSON_PROFILE'),
    configured.profile,
    'compat',
  );

  if (
    typeof profile === 'string' &&
    api.BSON_PROFILES &&
    !Object.prototype.hasOwnProperty.call(api.BSON_PROFILES, profile)
  ) {
    const error = new Error(`[BSONServiceProvider] Unknown BSON profile [${profile}].`);
    error.code = 'BSON_PROVIDER_UNKNOWN_PROFILE';
    throw error;
  }

  const enabled = envBool('BSON_ENABLED', parseBool(configuredProvider.enabled, true));

  const provider = {
    enabled,
    failFast: envBool('BSON_FAIL_FAST', parseBool(configuredProvider.failFast, production)),
    bootSummary: envBool('BSON_BOOT_SUMMARY', parseBool(configuredProvider.bootSummary, true)),
    healthCheckOnBoot: envBool(
      'BSON_HEALTH_CHECK_ON_BOOT',
      parseBool(configuredProvider.healthCheckOnBoot, true),
    ),
    smokeCheckOnBoot: envBool(
      'BSON_SMOKE_CHECK_ON_BOOT',
      parseBool(configuredProvider.smokeCheckOnBoot, true),
    ),
    doctorOnBoot: envBool(
      'BSON_DOCTOR_ON_BOOT',
      parseBool(configuredProvider.doctorOnBoot, false),
    ),
    doctorDepth: envInteger(
      'BSON_DOCTOR_DEPTH',
      parseInteger(configuredProvider.doctorDepth, 2_000, { minimum: 1 }),
      { minimum: 1 },
    ),
    freezeOnBoot: envBool(
      'BSON_FREEZE_ON_BOOT',
      parseBool(configuredProvider.freezeOnBoot, production),
    ),
    registerCommands: envBool(
      'BSON_REGISTER_COMMANDS',
      parseBool(configuredProvider.registerCommands, true),
    ),
    registerAppHelpers: envBool(
      'BSON_REGISTER_APP_HELPERS',
      parseBool(configuredProvider.registerAppHelpers, true),
    ),
    registerTypeBindings: envBool(
      'BSON_REGISTER_TYPE_BINDINGS',
      parseBool(configuredProvider.registerTypeBindings, true),
    ),
    exposeGlobal: envBool(
      'BSON_EXPOSE_GLOBAL',
      parseBool(configuredProvider.exposeGlobal, false),
    ),
    shutdownTimeoutMs: envInteger(
      'BSON_SHUTDOWN_TIMEOUT_MS',
      parseInteger(configuredProvider.shutdownTimeoutMs, 5_000, { minimum: 1 }),
      { minimum: 1 },
    ),
  };

  const serialize = deepMerge(configured.serialize || {}, {
    checkKeys: envBool('BSON_CHECK_KEYS', deepGet(configured, 'serialize.checkKeys', undefined)),
    serializeFunctions: envBool(
      'BSON_SERIALIZE_FUNCTIONS',
      deepGet(configured, 'serialize.serializeFunctions', undefined),
    ),
    ignoreUndefined: envBool(
      'BSON_IGNORE_UNDEFINED',
      deepGet(configured, 'serialize.ignoreUndefined', undefined),
    ),
    iterative: envBool('BSON_ITERATIVE_SERIALIZER', deepGet(configured, 'serialize.iterative', undefined)),
    shapeCache: envBool('BSON_SHAPE_CACHE', deepGet(configured, 'serialize.shapeCache', undefined)),
  });

  const deserialize = deepMerge(configured.deserialize || {}, {
    promoteValues: envBool('BSON_PROMOTE_VALUES', deepGet(configured, 'deserialize.promoteValues', undefined)),
    promoteLongs: envBool('BSON_PROMOTE_LONGS', deepGet(configured, 'deserialize.promoteLongs', undefined)),
    promoteBuffers: envBool('BSON_PROMOTE_BUFFERS', deepGet(configured, 'deserialize.promoteBuffers', undefined)),
    useBigInt64: envBool('BSON_USE_BIGINT64', deepGet(configured, 'deserialize.useBigInt64', undefined)),
    bsonRegExp: envBool('BSON_REGEXP_WRAPPER', deepGet(configured, 'deserialize.bsonRegExp', undefined)),
    iterative: envBool('BSON_ITERATIVE_DESERIALIZER', deepGet(configured, 'deserialize.iterative', undefined)),
    validation: deepMerge(deepGet(configured, 'deserialize.validation', {}), {
      utf8: envBool('BSON_VALIDATE_UTF8', deepGet(configured, 'deserialize.validation.utf8', undefined)),
    }),
  });

  const limits = deepMerge(configured.limits || {}, {
    enabled: envBool('BSON_LIMITS_ENABLED', deepGet(configured, 'limits.enabled', undefined)),
    maxDocumentBytes: envBytes(
      'BSON_MAX_DOCUMENT_BYTES',
      parseBytes(deepGet(configured, 'limits.maxDocumentBytes', undefined), undefined),
    ),
    maxMessageBytes: envBytes(
      'BSON_MAX_MESSAGE_BYTES',
      parseBytes(deepGet(configured, 'limits.maxMessageBytes', undefined), undefined),
    ),
    maxDepth: envInteger('BSON_MAX_DEPTH', deepGet(configured, 'limits.maxDepth', undefined), { minimum: 1 }),
    maxKeys: envInteger('BSON_MAX_KEYS', deepGet(configured, 'limits.maxKeys', undefined), { minimum: 1 }),
    maxArrayItems: envInteger(
      'BSON_MAX_ARRAY_ITEMS',
      deepGet(configured, 'limits.maxArrayItems', undefined),
      { minimum: 1 },
    ),
    maxStringBytes: envBytes(
      'BSON_MAX_STRING_BYTES',
      parseBytes(deepGet(configured, 'limits.maxStringBytes', undefined), undefined),
    ),
    maxBinaryBytes: envBytes(
      'BSON_MAX_BINARY_BYTES',
      parseBytes(deepGet(configured, 'limits.maxBinaryBytes', undefined), undefined),
    ),
    maxWorkUnits: envInteger(
      'BSON_MAX_WORK_UNITS',
      deepGet(configured, 'limits.maxWorkUnits', undefined),
      { minimum: 1 },
    ),
  });

  const security = deepMerge(configured.security || {}, {
    accessorPolicy: normalizePolicy(
      envString('BSON_ACCESSOR_POLICY', deepGet(configured, 'security.accessorPolicy', undefined)),
      ['invoke', 'skip', 'reject'],
      undefined,
    ),
    toBSONPolicy: normalizePolicy(
      envString('BSON_TO_BSON_POLICY', deepGet(configured, 'security.toBSONPolicy', undefined)),
      ['invoke', 'reject', 'allowlist'],
      undefined,
    ),
    duplicateKeyPolicy: normalizePolicy(
      envString('BSON_DUPLICATE_KEY_POLICY', deepGet(configured, 'security.duplicateKeyPolicy', undefined)),
      ['last-wins', 'reject'],
      undefined,
    ),
    objectPrototype: normalizePolicy(
      envString('BSON_OBJECT_PROTOTYPE', deepGet(configured, 'security.objectPrototype', undefined)),
      ['default', 'null'],
      undefined,
    ),
    canonicalArrays: envBool(
      'BSON_CANONICAL_ARRAYS',
      deepGet(configured, 'security.canonicalArrays', undefined),
    ),
    randomFallback: normalizePolicy(
      envString('BSON_RANDOM_FALLBACK', deepGet(configured, 'security.randomFallback', undefined)),
      ['legacy', 'error'],
      undefined,
    ),
  });

  const memory = deepMerge(configured.memory || {}, {
    initialBytes: envBytes(
      'BSON_INITIAL_BUFFER_BYTES',
      parseBytes(deepGet(configured, 'memory.initialBytes', undefined), undefined),
    ),
    legacyMinimumBytes: envBytes(
      'BSON_LEGACY_MINIMUM_BYTES',
      parseBytes(deepGet(configured, 'memory.legacyMinimumBytes', undefined), undefined),
    ),
    maxLeaseBytes: envBytes(
      'BSON_MAX_LEASE_BYTES',
      parseBytes(deepGet(configured, 'memory.maxLeaseBytes', undefined), undefined),
    ),
    maxRetainedBytes: envBytes(
      'BSON_MAX_RETAINED_BYTES',
      parseBytes(deepGet(configured, 'memory.maxRetainedBytes', undefined), undefined),
    ),
    maxBuffersPerBin: envInteger(
      'BSON_MAX_BUFFERS_PER_BIN',
      deepGet(configured, 'memory.maxBuffersPerBin', undefined),
      { minimum: 1 },
    ),
    zeroOnRelease: envBool(
      'BSON_ZERO_ON_RELEASE',
      deepGet(configured, 'memory.zeroOnRelease', undefined),
    ),
  });

  const workers = deepMerge(configured.workers || {}, {
    enabled: firstDefined(
      envBool('BSON_WORKERS', undefined),
      envBool('BSON_WORKER_ENABLED', undefined),
      deepGet(configured, 'workers.enabled', undefined),
    ),
    thresholdBytes: envBytes(
      'BSON_WORKER_THRESHOLD_BYTES',
      parseBytes(deepGet(configured, 'workers.thresholdBytes', undefined), undefined),
    ),
    size: envInteger('BSON_WORKER_SIZE', deepGet(configured, 'workers.size', undefined), { minimum: 0 }),
    maxQueued: envInteger(
      'BSON_WORKER_MAX_QUEUED',
      deepGet(configured, 'workers.maxQueued', undefined),
      { minimum: 1 },
    ),
    timeoutMs: envInteger(
      'BSON_WORKER_TIMEOUT_MS',
      deepGet(configured, 'workers.timeoutMs', undefined),
      { minimum: 1 },
    ),
  });

  const observability = deepMerge(configured.observability || {}, {
    enabled: envBool('BSON_METRICS', deepGet(configured, 'observability.enabled', undefined)),
    sampleRate: parseNumber(
      envString('BSON_METRICS_SAMPLE_RATE', deepGet(configured, 'observability.sampleRate', undefined)),
      undefined,
      { minimum: 0, maximum: 1 },
    ),
    slowMs: envInteger(
      'BSON_SLOW_MS',
      deepGet(configured, 'observability.slowMs', undefined),
      { minimum: 0 },
    ),
    prefix: envString(
      'BSON_METRICS_PREFIX',
      deepGet(configured, 'observability.prefix', 'rawnode_bson'),
    ),
  });

  const cache = deepMerge(configured.cache || {}, {
    shapeEntries: envInteger(
      'BSON_SHAPE_CACHE_ENTRIES',
      deepGet(configured, 'cache.shapeEntries', undefined),
      { minimum: 1 },
    ),
    shapeBytes: envBytes(
      'BSON_SHAPE_CACHE_BYTES',
      parseBytes(deepGet(configured, 'cache.shapeBytes', undefined), undefined),
    ),
    projectionEntries: envInteger(
      'BSON_PROJECTION_CACHE_ENTRIES',
      deepGet(configured, 'cache.projectionEntries', undefined),
      { minimum: 1 },
    ),
  });

  const configuredAllowlist = firstDefined(
    envString('BSON_TO_BSON_ALLOWLIST'),
    configured.toBSONAllowlist,
    deepGet(configured, 'security.toBSONAllowlist', undefined),
    [],
  );

  const rawmongoEnabled = envBool(
    'BSON_RAWMONGO_ENABLED',
    parseBool(configuredRawMongo.enabled, true),
  );

  const rawmongoProfile = firstDefined(
    envString('BSON_RAWMONGO_PROFILE'),
    configuredRawMongo.profile,
    'rawmongo',
  );

  if (
    typeof rawmongoProfile === 'string' &&
    api.BSON_PROFILES &&
    !Object.prototype.hasOwnProperty.call(api.BSON_PROFILES, rawmongoProfile)
  ) {
    const error = new Error(`[BSONServiceProvider] Unknown RawMongo BSON profile [${rawmongoProfile}].`);
    error.code = 'BSON_PROVIDER_UNKNOWN_RAWMONGO_PROFILE';
    throw error;
  }

  const rawmongo = deepMerge(configuredRawMongo, {
    enabled: rawmongoEnabled,
    profile: rawmongoProfile,
    warmOnBoot: envBool(
      'BSON_RAWMONGO_WARM_ON_BOOT',
      parseBool(configuredRawMongo.warmOnBoot, false),
    ),
    maxBsonObjectSize: envBytes(
      'BSON_RAWMONGO_MAX_DOCUMENT_BYTES',
      parseBytes(configuredRawMongo.maxBsonObjectSize, undefined),
    ),
    maxMessageSizeBytes: envBytes(
      'BSON_RAWMONGO_MAX_MESSAGE_BYTES',
      parseBytes(configuredRawMongo.maxMessageSizeBytes, undefined),
    ),
    maxWriteBatchSize: envInteger(
      'BSON_RAWMONGO_MAX_WRITE_BATCH_SIZE',
      configuredRawMongo.maxWriteBatchSize,
      { minimum: 1 },
    ),
    observability: deepMerge(configuredRawMongo.observability || {}, {
      enabled: envBool(
        'BSON_RAWMONGO_METRICS',
        deepGet(configuredRawMongo, 'observability.enabled', observability.enabled),
      ),
      prefix: envString(
        'BSON_RAWMONGO_METRICS_PREFIX',
        deepGet(configuredRawMongo, 'observability.prefix', `${observability.prefix || 'rawnode_bson'}_rawmongo`),
      ),
    }),
  });

  return deepFreeze({
    enabled,
    environment,
    profile,
    provider,
    serialize,
    deserialize,
    limits,
    security,
    memory,
    workers,
    observability,
    cache,
    rawmongo,
    toBSONAllowlist: parseList(configuredAllowlist),
  });
}

/* -------------------------------------------------------------------------- */
/* Runtime manager                                                             */
/* -------------------------------------------------------------------------- */

function resolveToBSONAllowlist(app, configured = []) {
  const output = new Set();

  for (const entry of parseList(configured)) {
    if (typeof entry === 'function') {
      output.add(entry);
      if (entry.name) output.add(entry.name);
      continue;
    }

    const label = String(entry).trim();
    if (!label) continue;

    const resolved = safeResolve(app, label, null);
    if (typeof resolved === 'function') {
      output.add(resolved);
      if (resolved.name) output.add(resolved.name);
    } else {
      output.add(label);
    }
  }

  const externallyBound = safeResolve(app, 'bson.toBSONAllowlist', null);
  if (externallyBound && externallyBound !== configured) {
    for (const entry of externallyBound instanceof Set ? externallyBound : parseList(externallyBound)) {
      if (typeof entry === 'function') {
        output.add(entry);
        if (entry.name) output.add(entry.name);
      } else if (entry != null && String(entry).trim()) {
        output.add(String(entry).trim());
      }
    }
  }

  return output;
}

function runtimeOverrides(settings, extra = {}, app = null) {
  return deepMerge(
    {
      serialize: settings.serialize,
      deserialize: settings.deserialize,
      limits: settings.limits,
      security: settings.security,
      memory: settings.memory,
      workers: allowsBackgroundAutoStart(app)
        ? settings.workers
        : { ...settings.workers, enabled: false },
      observability: settings.observability,
      cache: settings.cache,
    },
    extra,
  );
}

function createDeepDocument(depth) {
  const root = {};
  let current = root;
  for (let index = 0; index < depth; index++) {
    current.value = { index };
    current = current.value;
  }
  return root;
}

export class BSONManager {
  constructor(app, api, settings, logger = console) {
    this.app = app;
    this.api = api;
    this.settings = settings;
    this.logger = logger;
    this.runtimes = new Map();
    this.managedRuntimes = new Set();
    this.rawMongoCodecInstance = null;
    this.closed = false;
    this.booted = false;
    this.frozen = false;
    this.allowlist = resolveToBSONAllowlist(app, settings.toBSONAllowlist);
  }

  assertEnabled() {
    if (!this.settings.enabled) {
      const error = new Error('RawNode BSON provider is disabled.');
      error.code = 'BSON_PROVIDER_DISABLED';
      throw error;
    }
    if (this.closed) {
      const error = new Error('RawNode BSON provider is closed.');
      error.code = 'BSON_PROVIDER_CLOSED';
      throw error;
    }
  }

  createRuntime(profile = this.settings.profile, overrides = {}) {
    this.assertEnabled();

    const runtime = this.api.createBSON({
      profile,
      ...runtimeOverrides(this.settings, overrides, this.app),
      dependencies: {
        app: this.app,
        events: resolveEvents(this.app),
        logger: this.logger,
        toBSONAllowlist: this.allowlist,
      },
      toBSONAllowlist: this.allowlist,
    });

    if (this.frozen) runtime.freeze?.();
    this.managedRuntimes.add(runtime);
    return runtime;
  }

  runtime(profile = 'default') {
    this.assertEnabled();

    // Object profiles are intentionally not cached under String(profile), which
    // would collapse every custom profile into the same `[object Object]` key.
    if (isPlainObject(profile)) return this.createRuntime(profile);

    const key = profile === undefined || profile === null || profile === '' ? 'default' : String(profile);
    if (this.runtimes.has(key)) return this.runtimes.get(key);

    const selectedProfile = key === 'default' ? this.settings.profile : profile;
    const runtime = this.createRuntime(selectedProfile);
    this.runtimes.set(key, runtime);
    return runtime;
  }

  applicationRuntime() {
    return this.runtime('default');
  }

  _rawMongoBaseRuntime() {
    const key = 'rawmongo.base';
    if (this.runtimes.has(key)) return this.runtimes.get(key);

    const overrides = deepMerge(
      this.settings.rawmongo.runtime || {},
      { observability: this.settings.rawmongo.observability },
    );
    const runtime = this.createRuntime(this.settings.rawmongo.profile || 'rawmongo', overrides);
    this.runtimes.set(key, runtime);
    return runtime;
  }

  rawMongoRuntime() {
    return this.rawMongoCodec().runtime;
  }

  rawMongoCodec() {
    this.assertEnabled();
    if (!this.settings.rawmongo.enabled) {
      const error = new Error('RawMongo BSON integration is disabled.');
      error.code = 'BSON_RAWMONGO_DISABLED';
      throw error;
    }

    if (!this.rawMongoCodecInstance) {
      if (typeof this.api.RawMongoBsonCodec !== 'function') {
        const error = new Error('#bson does not expose RawMongoBsonCodec.');
        error.code = 'BSON_RAWMONGO_CODEC_UNAVAILABLE';
        throw error;
      }

      const baseRuntime = this._rawMongoBaseRuntime();
      this.rawMongoCodecInstance = new this.api.RawMongoBsonCodec(
        baseRuntime,
        {
          maxBsonObjectSize: this.settings.rawmongo.maxBsonObjectSize,
          maxMessageSizeBytes: this.settings.rawmongo.maxMessageSizeBytes,
          maxWriteBatchSize: this.settings.rawmongo.maxWriteBatchSize,
        },
      );
      this.runtimes.set('rawmongo', this.rawMongoCodecInstance.runtime);
    }

    return this.rawMongoCodecInstance;
  }

  registerToBSON(...constructors) {
    this.assertEnabled();

    for (const value of constructors.flat()) {
      if (value === undefined || value === null || value === '') continue;
      if (typeof value === 'function') {
        this.allowlist.add(value);
        if (value.name) this.allowlist.add(value.name);
      } else {
        this.allowlist.add(String(value));
      }
    }

    for (const runtime of this.managedRuntimes) {
      for (const value of this.allowlist) runtime.toBSONAllowlist?.add?.(value);
    }

    return this;
  }

  encoder(options = {}) {
    return this.applicationRuntime().encoder(options);
  }

  decoder(options = {}) {
    return this.applicationRuntime().decoder(options);
  }

  serialize(document, options = {}) {
    return this.applicationRuntime().serialize(document, options);
  }

  serializeLeased(document, options = {}) {
    return this.applicationRuntime().serializeLeased(document, options);
  }

  deserialize(bytes, options = {}) {
    return this.applicationRuntime().deserialize(bytes, options);
  }

  view(bytes, options = {}) {
    return this.applicationRuntime().view(bytes, options);
  }

  inspect(bytes, options = {}) {
    return this.applicationRuntime().inspect(bytes, options);
  }

  health() {
    if (!this.settings.enabled) {
      return deepFreeze({
        ok: true,
        status: 'disabled',
        enabled: false,
        profile: typeof this.settings.profile === 'string' ? this.settings.profile : 'custom',
      });
    }

    if (this.closed) {
      return deepFreeze({
        ok: false,
        status: 'closed',
        enabled: true,
        issues: ['manager-closed'],
      });
    }

    const runtime = this.applicationRuntime();
    const application = runtime.health.check();
    const rawmongo = this.rawMongoCodecInstance
      ? {
          enabled: true,
          profile: this.rawMongoCodecInstance.runtime.profile.name,
          limits: { ...this.rawMongoCodecInstance.limits },
          health: this.rawMongoCodecInstance.runtime.health.check(),
        }
      : { enabled: this.settings.rawmongo.enabled, initialized: false };

    const issues = [
      ...(application.issues || []).map((issue) => `application:${issue}`),
      ...(rawmongo.health?.issues || []).map((issue) => `rawmongo:${issue}`),
    ];

    return deepFreeze({
      ok: application.ok && (rawmongo.health?.ok ?? true),
      status: issues.length ? 'degraded' : 'healthy',
      enabled: true,
      profile: runtime.profile.name,
      issues,
      application,
      rawmongo,
    });
  }

  diagnostics() {
    const runtimes = {};
    for (const [name, runtime] of this.runtimes) runtimes[name] = runtime.diagnostics();

    return deepFreeze({
      enabled: this.settings.enabled,
      closed: this.closed,
      booted: this.booted,
      settings: publicSettings(this.settings),
      runtimes,
      rawmongo: this.rawMongoCodecInstance
        ? {
            profile: this.rawMongoCodecInstance.runtime.profile.name,
            limits: { ...this.rawMongoCodecInstance.limits },
          }
        : null,
      toBSONAllowlist: Array.from(this.allowlist, constructorLabel),
    });
  }

  metrics() {
    const application = this.runtimes.get('default')?.metrics?.snapshot?.() || null;
    const rawmongo = this.runtimes.get('rawmongo')?.metrics?.snapshot?.() || null;
    return deepFreeze({ application, rawmongo });
  }

  prometheus() {
    const outputs = [];
    const seen = new Set();

    for (const runtime of this.managedRuntimes) {
      if (seen.has(runtime)) continue;
      seen.add(runtime);
      const output = runtime.metrics?.prometheus?.();
      if (output) outputs.push(output.trimEnd());
    }

    return outputs.length ? `${outputs.join('\n')}\n` : '';
  }

  async smokeCheck() {
    this.assertEnabled();
    const runtime = this.applicationRuntime();
    const document = {
      ok: true,
      module: 'rawnode-bson',
      nested: { value: 42 },
      values: [1, 'two', false, null],
    };

    const bytes = runtime.serialize(document);
    const decoded = runtime.deserialize(bytes);
    if (!decoded.ok || decoded.nested?.value !== 42 || decoded.values?.[1] !== 'two') {
      const error = new Error('BSON smoke-check roundtrip mismatch.');
      error.code = 'BSON_PROVIDER_SMOKE_CHECK_FAILED';
      throw error;
    }

    const directTarget = Buffer.allocUnsafe(bytes.byteLength + 16);
    const direct = runtime.serializeIntoBuffer({ direct: true }, directTarget, { index: 8 });
    const directDecoded = runtime.deserialize(directTarget.subarray(8, direct.nextIndex));
    if (!directDecoded.direct) {
      const error = new Error('BSON direct-target smoke check failed.');
      error.code = 'BSON_PROVIDER_DIRECT_WRITE_FAILED';
      throw error;
    }

    const lease = runtime.serializeLeased({ leased: true });
    try {
      const leasedDecoded = runtime.deserialize(lease.bytes);
      if (!leasedDecoded.leased) throw new Error('BSON leased roundtrip mismatch.');
    } finally {
      lease.release();
    }

    return deepFreeze({
      ok: true,
      profile: runtime.profile.name,
      bytes: bytes.byteLength,
      directBytes: direct.bytesWritten,
    });
  }

  async doctor(options = {}) {
    this.assertEnabled();
    const runtime = this.applicationRuntime();
    const depth = parseInteger(options.depth, this.settings.provider.doctorDepth, { minimum: 1 });
    const checks = [];

    const check = async (name, operation) => {
      const started = performance.now();
      try {
        const detail = await operation();
        checks.push({ name, ok: true, durationMs: performance.now() - started, detail });
      } catch (error) {
        checks.push({
          name,
          ok: false,
          durationMs: performance.now() - started,
          error: safeError(error),
        });
      }
    };

    await check('smoke', () => this.smokeCheck());

    await check('iterative-depth', async () => {
      // Stack-safety and the active profile's resource limits are different
      // concerns. Use a bounded temporary runtime whose depth ceiling is large
      // enough for this probe, then verify the active profile limit separately.
      const temporary = runtime.withProfile('compat', {
        serialize: { iterative: true, shapeCache: false },
        deserialize: { iterative: true },
        limits: {
          enabled: true,
          maxDepth: depth + 8,
          maxDocumentBytes: Math.max(64 * 1024 * 1024, depth * 128),
          maxMessageBytes: Math.max(128 * 1024 * 1024, depth * 256),
          maxKeys: Math.max(100_000, depth * 4),
          maxArrayItems: 1_000_000,
          maxStringBytes: 32 * 1024 * 1024,
          maxBinaryBytes: 64 * 1024 * 1024,
          maxWorkUnits: Math.max(2_000_000, depth * 64),
        },
        observability: { enabled: false, sampleRate: 0 },
        workers: { enabled: false },
      });

      try {
        const bytes = temporary.serialize(createDeepDocument(depth), { iterative: true });
        temporary.deserialize(bytes, { iterative: true });
        return { depth, bytes: bytes.byteLength };
      } finally {
        await temporary.close?.();
      }
    });

    if (runtime.profile.limits.enabled && Number.isFinite(runtime.profile.limits.maxDepth)) {
      await check('configured-depth-limit', () => {
        const maximum = runtime.profile.limits.maxDepth;
        const probeDepth = maximum + 1;

        try {
          runtime.serialize(createDeepDocument(probeDepth), { iterative: true });
        } catch (error) {
          if (error?.code === 'BSON_MAX_DEPTH_EXCEEDED' || error?.name === 'BSONDepthError') {
            return { maximum, rejectedDepth: probeDepth, code: error.code };
          }
          throw error;
        }

        const error = new Error(`BSON depth limit ${maximum} was not enforced.`);
        error.code = 'BSON_PROVIDER_DEPTH_LIMIT_NOT_ENFORCED';
        throw error;
      });
    }

    await check('reentrant-serialization', async () => {
      const temporary = runtime.profile.security.toBSONPolicy === 'invoke'
        ? null
        : runtime.withProfile('compat');
      const compatible = temporary || runtime;

      try {
        const document = {
          nested: {
            toBSON() {
              const inner = compatible.serialize({ safe: true });
              if (!compatible.deserialize(inner).safe) throw new Error('Nested serialization failed.');
              return { safe: true };
            },
          },
        };

        const decoded = compatible.deserialize(compatible.serialize(document));
        if (!decoded.nested?.safe) throw new Error('Outer serialization was corrupted.');
        return { profile: compatible.profile.name };
      } finally {
        await temporary?.close?.();
      }
    });

    if (this.settings.rawmongo.enabled) {
      await check('rawmongo-op-msg', () => {
        const message = this.rawMongoCodec().encodeOpMsg({ ping: 1, $db: 'admin' });
        try {
          return {
            requestId: message.requestId,
            bytes: message.byteLength,
            segments: message.segments.length,
          };
        } finally {
          message.release();
        }
      });
    }

    await check('health', () => this.health());

    const failures = checks.filter((entry) => !entry.ok);
    return deepFreeze({
      ok: failures.length === 0,
      profile: runtime.profile.name,
      node: process.version,
      checks,
      health: this.health(),
    });
  }

  async warmup() {
    this.assertEnabled();
    const result = await this.smokeCheck();
    if (this.settings.rawmongo.enabled && this.settings.rawmongo.warmOnBoot) {
      const message = this.rawMongoCodec().encodeOpMsg({ ping: 1, $db: 'admin' });
      message.release();
    }
    this.booted = true;
    return result;
  }

  freeze() {
    this.frozen = true;
    for (const runtime of this.managedRuntimes) runtime.freeze?.();
    return this;
  }

  async close() {
    if (this.closed) return;
    this.closed = true;

    const codec = this.rawMongoCodecInstance;
    this.rawMongoCodecInstance = null;
    await codec?.close?.();

    const runtimes = Array.from(this.managedRuntimes);
    this.runtimes.clear();
    this.managedRuntimes.clear();

    const results = await Promise.allSettled(runtimes.map((runtime) => runtime.close?.()));
    const failures = results.filter((result) => result.status === 'rejected');
    if (failures.length) {
      const error = new AggregateError(
        failures.map((failure) => failure.reason),
        'One or more BSON runtimes failed to close.',
      );
      error.code = 'BSON_PROVIDER_CLOSE_FAILED';
      throw error;
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Console commands                                                            */
/* -------------------------------------------------------------------------- */

class BSONCommand {
  constructor(app) {
    this.app = app;
  }

  manager() {
    const manager = safeResolve(this.app, 'bson.manager', null);
    if (!manager) throw new Error('BSON manager is not registered.');
    return manager;
  }
}

export class BSONDoctorCommand extends BSONCommand {
  constructor(app) {
    super(app);
    this.signature = 'bson:doctor {--depth=} {--json}';
    this.description = 'Validate RawNode BSON compatibility, depth safety, ownership, RawMongo integration, and health';
  }

  async handle(_args = {}, options = {}) {
    return this.manager().doctor({ depth: options.depth });
  }
}

export class BSONHealthCommand extends BSONCommand {
  constructor(app) {
    super(app);
    this.signature = 'bson:health {--json}';
    this.description = 'Show BSON runtime, memory-arena, worker, and RawMongo codec health';
  }

  async handle() {
    return this.manager().health();
  }
}

export class BSONMetricsCommand extends BSONCommand {
  constructor(app) {
    super(app);
    this.signature = 'bson:metrics {--prometheus} {--json}';
    this.description = 'Show BSON encode/decode, copy, arena, lazy-view, and worker metrics';
  }

  async handle(_args = {}, options = {}) {
    return options.prometheus ? this.manager().prometheus() : this.manager().metrics();
  }
}

export class BSONConfigCommand extends BSONCommand {
  constructor(app) {
    super(app);
    this.signature = 'bson:config {--json}';
    this.description = 'Show the effective redacted BSON provider configuration';
  }

  async handle() {
    return publicSettings(this.manager().settings);
  }
}

export class BSONInspectCommand extends BSONCommand {
  constructor(app) {
    super(app);
    this.signature = 'bson:inspect {file} {--max-documents=} {--json}';
    this.description = 'Inspect BSON document boundaries and element layouts without exposing values';
  }

  async handle(args = {}, options = {}) {
    const file = args.file || args[0];
    if (!file) throw new Error('bson:inspect requires a file path.');

    const absolute = path.resolve(this.app?.rootPath || process.cwd(), String(file));
    const metadata = await stat(absolute);
    if (!metadata.isFile()) throw new Error(`Not a regular file: ${absolute}`);

    const configuredMaximum = this.manager().settings.limits.maxMessageBytes;
    const maximumFileBytes = Number.isFinite(configuredMaximum)
      ? configuredMaximum
      : 256 * 1024 * 1024;

    if (metadata.size > maximumFileBytes) {
      const error = new Error(
        `BSON inspection file ${metadata.size} bytes exceeds ${maximumFileBytes} bytes.`,
      );
      error.code = 'BSON_INSPECT_FILE_TOO_LARGE';
      throw error;
    }

    const bytes = await readFile(absolute);
    const maximum = parseInteger(
      options.maxDocuments ?? options['max-documents'],
      10_000,
      { minimum: 1 },
    );

    const documents = [];
    let offset = 0;
    const runtime = this.manager().applicationRuntime();

    while (offset < bytes.byteLength && documents.length < maximum) {
      if (offset + 4 > bytes.byteLength) {
        throw new Error(`Trailing ${bytes.byteLength - offset} bytes after BSON documents.`);
      }

      const size = bytes.readInt32LE(offset);
      if (size < 5 || offset + size > bytes.byteLength) {
        throw new Error(`Invalid BSON document size ${size} at offset ${offset}.`);
      }

      documents.push({
        offset,
        ...runtime.inspect(bytes.subarray(offset, offset + size)),
      });
      offset += size;
    }

    return deepFreeze({
      file: absolute,
      bytes: bytes.byteLength,
      documents,
      trailingBytes: bytes.byteLength - offset,
    });
  }
}

export class BSONBenchCommand extends BSONCommand {
  constructor(app) {
    super(app);
    this.signature = 'bson:bench {--iterations=} {--json}';
    this.description = 'Run a bounded zero-dependency BSON provider microbenchmark';
  }

  async handle(_args = {}, options = {}) {
    const iterations = parseInteger(options.iterations, 100_000, {
      minimum: 1,
      maximum: 10_000_000,
    });
    const runtime = this.manager().applicationRuntime();
    const document = {
      _id: 'provider-benchmark',
      name: 'RawNode BSON',
      active: true,
      count: 42,
      tags: ['rawnode', 'bson', 'enterprise'],
      nested: { one: 1, two: 2, three: 3 },
    };
    const bytes = runtime.serialize(document);

    const measure = (name, operation) => {
      for (let index = 0; index < Math.min(iterations, 2_000); index++) operation();
      const started = performance.now();
      for (let index = 0; index < iterations; index++) operation();
      const durationMs = performance.now() - started;
      return {
        name,
        iterations,
        durationMs,
        operationsPerSecond: durationMs > 0 ? iterations / durationMs * 1_000 : 0,
      };
    };

    return deepFreeze({
      profile: runtime.profile.name,
      documentBytes: bytes.byteLength,
      results: [
        measure('serialize', () => runtime.serialize(document)),
        measure('deserialize', () => runtime.deserialize(bytes)),
        measure('calculateObjectSize', () => runtime.calculateObjectSize(document)),
      ],
    });
  }
}

const COMMAND_BINDINGS = Object.freeze([
  ['command.bson.doctor', BSONDoctorCommand],
  ['command.bson.health', BSONHealthCommand],
  ['command.bson.metrics', BSONMetricsCommand],
  ['command.bson.config', BSONConfigCommand],
  ['command.bson.inspect', BSONInspectCommand],
  ['command.bson.bench', BSONBenchCommand],
]);

/* -------------------------------------------------------------------------- */
/* Type/error binding catalog                                                  */
/* -------------------------------------------------------------------------- */

const BSON_TYPE_NAMES = Object.freeze([
  'BSONValue',
  'Code',
  'BSONSymbol',
  'DBRef',
  'Binary',
  'ObjectId',
  'UUID',
  'Long',
  'Timestamp',
  'Double',
  'Int32',
  'MinKey',
  'MaxKey',
  'BSONRegExp',
  'Decimal128',
]);

const BSON_ERROR_NAMES = Object.freeze([
  'BSONError',
  'BSONVersionError',
  'BSONRuntimeError',
  'BSONOffsetError',
  'BSONConfigurationError',
  'BSONLimitError',
  'BSONDepthError',
  'BSONWorkBudgetError',
  'BSONDuplicateKeyError',
  'BSONAccessorError',
  'BSONEncodingError',
  'BSONMalformedDocumentError',
  'BSONOwnershipError',
]);

const BSON_CLASS_NAMES = Object.freeze([
  'BsonRuntime',
  'ByteArena',
  'BufferLease',
  'BsonBufferLease',
  'BsonDocumentView',
  'BsonArrayView',
  'BsonElementView',
  'BsonMetrics',
  'BsonHealth',
  'EncoderBuilder',
  'DecoderBuilder',
  'BsonDocumentFramer',
  'BsonDecodeStream',
  'BsonEncodeStream',
  'RawMongoBsonCodec',
  'WireMessage',
]);

function availableCatalog(api, names) {
  const output = {};
  for (const name of names) {
    if (api[name] !== undefined) output[name] = api[name];
  }
  return Object.freeze(output);
}

/* -------------------------------------------------------------------------- */
/* Service provider                                                            */
/* -------------------------------------------------------------------------- */

export class BSONServiceProvider {
  static providerId = 'rawnode.bson';
  static dependencies = ['app'];
  static priority = 1;
  static after = ['ConfigServiceProvider', 'LoggerServiceProvider'];
  static before = ['MongoServiceProvider'];
  static capabilities = ['bson', 'serialization', 'binary-codec', 'rawmongo-codec'];
  static provides = [
    'BSON',
    'bson',
    'bson.api',
    'bson.module',
    'bson.manager',
    'bson.provider',
    'bson.enabled',
    'bson.config',
    'bson.settings',
    'bson.runtime',
    'bson.codec',
    'bson.encoder',
    'bson.decoder',
    'bson.serialize',
    'bson.serializeLeased',
    'bson.deserialize',
    'bson.calculateObjectSize',
    'bson.view',
    'bson.inspect',
    'bson.metrics',
    'bson.health',
    'bson.health.check',
    'bson.diagnostics',
    'bson.prometheus',
    'bson.doctor',
    'bson.profile',
    'bson.createRuntime',
    'bson.registerToBSON',
    'bson.rawmongo',
    'bson.rawmongo.runtime',
    'bson.rawmongo.negotiate',
    'bson.types',
    'bson.errors',
    'bson.classes',
    'command.bson.doctor',
    'command.bson.health',
    'command.bson.metrics',
    'command.bson.config',
    'command.bson.inspect',
    'command.bson.bench',
  ];

  constructor(app) {
    this.app = app;
    this.manager = null;
    this.settings = null;
    this.booted = false;
    this.globalWasInstalled = false;
  }

  register() {
    const app = this.app;
    const logger = resolveLogger(app);
    const settings = normalizeBSONSettings(app, BSON);
    const manager = new BSONManager(app, BSON, settings, logger);

    this.settings = settings;
    this.manager = manager;

    bindInstance(app, 'bson.provider', this);
    bindInstance(app, 'BSON', BSON);
    bindInstance(app, 'bson.api', BSON);
    bindInstance(app, 'bson.module', BSON);
    bindInstance(app, 'bson.enabled', settings.enabled);
    bindInstance(app, 'bson.config', publicSettings(settings));
    bindInstance(app, 'bson.settings', publicSettings(settings));
    bindInstance(app, 'bson.manager', manager);

    bindSingleton(app, 'bson', () => manager.applicationRuntime());
    bindSingleton(app, 'bson.runtime', () => manager.applicationRuntime());
    bindSingleton(app, 'bson.codec', () => manager.applicationRuntime());
    bindSingleton(app, 'bson.encoder', () => manager.encoder());
    bindSingleton(app, 'bson.decoder', () => manager.decoder());

    bindSingleton(app, 'bson.serialize', () => (document, options = {}) => manager.serialize(document, options));
    bindSingleton(app, 'bson.serializeLeased', () => (document, options = {}) => manager.serializeLeased(document, options));
    bindSingleton(app, 'bson.deserialize', () => (bytes, options = {}) => manager.deserialize(bytes, options));
    bindSingleton(app, 'bson.calculateObjectSize', () => (document, options = {}) => (
      manager.applicationRuntime().calculateObjectSize(document, options)
    ));
    bindSingleton(app, 'bson.view', () => (bytes, options = {}) => manager.view(bytes, options));
    bindSingleton(app, 'bson.inspect', () => (bytes, options = {}) => manager.inspect(bytes, options));

    bindSingleton(app, 'bson.metrics', () => manager.applicationRuntime().metrics);
    bindSingleton(app, 'bson.health', () => manager.applicationRuntime().health);
    bindSingleton(app, 'bson.health.check', () => () => manager.health());
    bindSingleton(app, 'bson.diagnostics', () => () => manager.diagnostics());
    bindSingleton(app, 'bson.prometheus', () => () => manager.prometheus());
    bindSingleton(app, 'bson.doctor', () => (options = {}) => manager.doctor(options));
    bindSingleton(app, 'bson.profile', () => (profile) => manager.runtime(profile));
    bindSingleton(app, 'bson.createRuntime', () => (profile, overrides = {}) => manager.createRuntime(profile, overrides));
    bindSingleton(app, 'bson.registerToBSON', () => (...constructors) => manager.registerToBSON(...constructors));

    bindSingleton(app, 'bson.rawmongo', () => manager.rawMongoCodec());
    bindSingleton(app, 'bson.rawmongo.runtime', () => manager.rawMongoRuntime());
    bindSingleton(app, 'bson.rawmongo.negotiate', () => (hello = {}) => manager.rawMongoCodec().negotiate(hello));

    const types = availableCatalog(BSON, BSON_TYPE_NAMES);
    const errors = availableCatalog(BSON, BSON_ERROR_NAMES);
    const classes = availableCatalog(BSON, BSON_CLASS_NAMES);

    bindInstance(app, 'bson.types', types);
    bindInstance(app, 'bson.errors', errors);
    bindInstance(app, 'bson.classes', classes);
    bindInstance(app, 'bson.profiles', BSON.BSON_PROFILES || Object.freeze({}));

    if (settings.provider.registerTypeBindings) {
      for (const [name, value] of Object.entries(types)) {
        bindInstance(app, `bson.type.${name}`, value);
        bindSingletonIfMissing(app, name, () => value);
      }

      for (const [name, value] of Object.entries(errors)) {
        bindInstance(app, `bson.error.${name}`, value);
        bindSingletonIfMissing(app, name, () => value);
      }

      for (const [name, value] of Object.entries(classes)) {
        bindInstance(app, `bson.class.${name}`, value);
      }
    }

    if (settings.provider.registerCommands) {
      for (const [key, CommandClass] of COMMAND_BINDINGS) {
        bindSingleton(app, key, () => new CommandClass(app));
        tag(app, key, 'console.command', 'bson', 'diagnostics');
      }
      bindSingleton(app, 'bson.commands', () => COMMAND_BINDINGS.map(([key]) => app.resolve(key)));
    }

    alias(app, 'bson.engine', 'bson');
    alias(app, 'bson.manager.runtime', 'bson');

    tag(app, 'bson', 'bson', 'serialization', 'binary-codec');
    tag(app, 'bson.metrics', 'bson', 'observability', 'metrics');
    tag(app, 'bson.health.check', 'bson', 'health.check', 'readiness');
    tag(app, 'bson.rawmongo', 'bson', 'rawmongo', 'database-codec');

    if (settings.provider.registerAppHelpers) this.installAppHelpers();

    if (settings.provider.exposeGlobal && !Object.prototype.hasOwnProperty.call(globalThis, 'BSON')) {
      Object.defineProperty(globalThis, 'BSON', {
        configurable: true,
        enumerable: false,
        get: () => BSON,
      });
      this.globalWasInstalled = true;
    }

    if (logger !== console && typeof logger.debug === 'function') {
      log(logger, 'debug', '[BSONServiceProvider] bindings registered', publicSettings(settings));
    }
  }

  installAppHelpers() {
    const app = this.app;

    defineHelper(app, 'bson', () => app.resolve('bson'));
    defineHelper(app, 'bsonModule', () => app.resolve('BSON'));
    defineHelper(app, 'bsonEncoder', (options = {}) => app.resolve('bson').encoder(options));
    defineHelper(app, 'bsonDecoder', (options = {}) => app.resolve('bson').decoder(options));
    defineHelper(app, 'bsonView', (bytes, options = {}) => app.resolve('bson').view(bytes, options));
    defineHelper(app, 'bsonInspect', (bytes, options = {}) => app.resolve('bson').inspect(bytes, options));
    defineHelper(app, 'bsonRawMongo', () => app.resolve('bson.rawmongo'));
    defineHelper(app, 'bsonHealth', () => app.resolve('bson.manager').health());
  }

  async boot() {
    if (this.booted) return;

    const app = this.app;
    const logger = resolveLogger(app);
    const settings = this.settings || normalizeBSONSettings(app, BSON);
    const manager = this.manager || safeResolve(app, 'bson.manager', null);

    await dispatch(app, 'bson:provider:booting', {
      enabled: settings.enabled,
      profile: typeof settings.profile === 'string' ? settings.profile : settings.profile?.name || 'custom',
      rawmongo: settings.rawmongo.enabled,
    });

    if (!settings.enabled) {
      this.booted = true;
      if (settings.provider.bootSummary) {
        log(logger, 'info', '[BSONServiceProvider] disabled by BSON_ENABLED=false. Static BSON API remains bound as [BSON].');
      }
      await dispatch(app, 'bson:provider:disabled', {});
      return;
    }

    try {
      const runtime = manager.applicationRuntime();
      let smoke = null;
      let health = null;
      let doctor = null;

      if (settings.provider.smokeCheckOnBoot) smoke = await manager.warmup();
      else manager.booted = true;

      if (settings.rawmongo.enabled && settings.rawmongo.warmOnBoot) manager.rawMongoCodec();

      if (settings.provider.healthCheckOnBoot) {
        health = manager.health();
        if (!health.ok) {
          const error = new Error('[BSONServiceProvider] BSON health check failed.');
          error.code = 'BSON_PROVIDER_HEALTH_CHECK_FAILED';
          error.health = health;
          throw error;
        }
      }

      if (settings.provider.doctorOnBoot) {
        doctor = await manager.doctor({ depth: settings.provider.doctorDepth });
        if (!doctor.ok) {
          const error = new Error('[BSONServiceProvider] BSON doctor reported one or more failures.');
          error.code = 'BSON_PROVIDER_DOCTOR_FAILED';
          error.doctor = doctor;
          throw error;
        }
      }

      if (settings.provider.freezeOnBoot) manager.freeze();

      this.booted = true;

      if (settings.provider.bootSummary) {
        const arena = runtime.arena.snapshot();
        log(
          logger,
          'info',
          `[BSONServiceProvider] Ready: profile=${runtime.profile.name}, ` +
          `metrics=${runtime.metrics.enabled ? 'on' : 'off'}, ` +
          `workers=${runtime.profile.workers.enabled ? 'on' : 'off'}, ` +
          `rawmongo=${settings.rawmongo.enabled ? 'on' : 'off'}, ` +
          `arena=${arena.minBytes}-${arena.maxLeaseBytes} bytes.`,
        );
      }

      await dispatch(app, 'bson:provider:ready', {
        profile: runtime.profile.name,
        smoke,
        health,
        doctor,
        settings: publicSettings(settings),
      });
    } catch (error) {
      log(logger, 'error', '[BSONServiceProvider] boot failed:', error?.message || error);
      await dispatch(app, 'bson:provider:failed', { error: safeError(error) });
      if (settings.provider.failFast) throw error;
    }
  }

  async teardown() {
    const app = this.app;
    const logger = resolveLogger(app);
    const settings = this.settings;
    const manager = this.manager;

    await dispatch(app, 'bson:provider:tearing-down', {
      profile: manager?.runtimes?.get('default')?.profile?.name || null,
    });

    try {
      if (manager) {
        await withTimeout(
          manager.close(),
          settings?.provider?.shutdownTimeoutMs || 5_000,
          'BSON provider shutdown',
        );
      }
      await dispatch(app, 'bson:provider:closed', {});
    } catch (error) {
      log(logger, 'warn', '[BSONServiceProvider] shutdown failed:', error?.message || error);
      await dispatch(app, 'bson:provider:teardown-failed', { error: safeError(error) });
      if (settings?.provider?.failFast) throw error;
    } finally {
      if (this.globalWasInstalled) {
        try { delete globalThis.BSON; } catch {}
        this.globalWasInstalled = false;
      }
      this.booted = false;
      this.manager = null;
    }
  }
}

/**
 * Compatibility spelling for the package-level provider name.
 */
export const BsonServiceProvider = BSONServiceProvider;

export default BSONServiceProvider;
