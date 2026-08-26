'use strict';

// src/foundation/providers/RedisServiceProvider.js

import {
  createClient,
  normalizeRedisOptions,
  validateRedisOptions,
  safeRedisOptions,
  RedisConfiguration,
  RawNodeRedis,
  RawNodeRedisError,
  RedisConnection,
  RedisConnectionError,
  IoRedisAdapter,
  RedisCluster,
  RedisSentinel,
  KeyMutationChain,
  TransactionChain,
  ScriptManager,
  StreamManager,
  FunctionManager,
  RedisPrimitives,
  FencedLockLease,
  DistributedPrimitives,
  RedisLease,
  EnterpriseStreams,
  DeadLetterManager,
  DelayedStreamQueue,
  RedisCodecClient,
  RedisNamespaceClient,
  codecs,
  ClientTrackingCache,
  PubSubManager,
  ConnectionPool,
  ConnectionLease,
  RedisRoleManager,
  ClusterTopology,
  SentinelTopology,
  RedisConfigurationError,
  RedisCommandError,
  RedisCommandPolicyError,
  RedisTimeoutError,
  RedisAbortError,
  RedisDeliveryError,
  RedisTopologyError,
  RedisPoolError,
  RedisDoctorError,
  wrapRedisError,
  deliveryError,
  RedisMetrics,
  FlightRecorder,
  RedisHealth,
  RedisContext,
  redisContext,
  RedisObservability,
  formatPrometheus,
  RedisDoctor,
  runRedisDoctor,
  formatDoctorReport,
} from '#redis';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const DRIVERS = new Set(['standalone', 'cluster', 'sentinel']);
const CONNECTION_NAME = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const REDIS_SERVICE_TAG = 'redis.service';
const REDIS_HEALTH_TAG = 'health.check';

const CONNECTION_EVENTS = Object.freeze([
  'connect',
  'ready',
  'reconnecting',
  'disconnect',
  'end',
  'close',
  'error',
  'pending:underflow',
  'publisher:ready',
  'publisher:reconnecting',
  'publisher:disconnect',
  'publisher:end',
  'publisher:error',
  'topology',
  'topology:error',
  'topology:moved',
  'node:ready',
  'node:reconnecting',
  'node:disconnect',
  'node:error',
  'node:removed',
  'sentinel:master',
  'sentinel:switch-master',
  'sentinel:recovered',
  'sentinel:error',
  'sentinel:node-error',
  'sentinel:poll-error',
]);

const REDIS_PRIMITIVE_BINDINGS = Object.freeze({
  RedisConfiguration,
  RawNodeRedis,
  RawNodeRedisError,
  RedisConnection,
  RedisConnectionError,
  IoRedisAdapter,
  RedisCluster,
  RedisSentinel,
  KeyMutationChain,
  TransactionChain,
  ScriptManager,
  StreamManager,
  FunctionManager,
  RedisPrimitives,
  FencedLockLease,
  DistributedPrimitives,
  RedisLease,
  EnterpriseStreams,
  DeadLetterManager,
  DelayedStreamQueue,
  RedisCodecClient,
  RedisNamespaceClient,
  ClientTrackingCache,
  PubSubManager,
  ConnectionPool,
  ConnectionLease,
  RedisRoleManager,
  ClusterTopology,
  SentinelTopology,
  RedisConfigurationError,
  RedisCommandError,
  RedisCommandPolicyError,
  RedisTimeoutError,
  RedisAbortError,
  RedisDeliveryError,
  RedisTopologyError,
  RedisPoolError,
  RedisDoctorError,
  RedisMetrics,
  FlightRecorder,
  RedisHealth,
  RedisContext,
  RedisObservability,
  RedisDoctor,
});

const META_KEYS = new Set([
  'enabled',
  'profile',
  'connection',
  'default',
  'defaultConnection',
  'subscriber',
  'subscriberConnection',
  'publisherConnection',
  'cacheConnection',
  'connections',
  'aliases',
  'eagerConnect',
  'eagerConnections',
  'requiredConnections',
  'healthConnections',
  'readyTimeoutMs',
  'healthTimeoutMs',
  'shutdownTimeoutMs',
  'healthCheckOnBoot',
  'healthPing',
  'failFast',
  'bootSummary',
  'strictConnections',
  'strictConfig',
  'connectConcurrency',
  'shutdownConcurrency',
  'exposeGlobal',
  'events',
  'eventBridge',
]);

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

export class RedisProviderError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      name: 'RedisProviderError',
      code: options.code || 'REDIS_PROVIDER_ERROR',
    });
  }
}

export class RedisProviderConfigurationError extends RedisConfigurationError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      code: options.code || 'REDIS_PROVIDER_CONFIG_INVALID',
    });
    this.name = 'RedisProviderConfigurationError';
  }
}

/* -------------------------------------------------------------------------- */
/* Tiny utilities                                                             */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function cloneValue(value, seen = new Map()) {
  if (value == null || typeof value !== 'object') return value;
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (ArrayBuffer.isView(value)) return value.slice ? value.slice() : value;
  if (value instanceof ArrayBuffer) return value.slice(0);
  if (value instanceof URL) return new URL(value.href);
  if (seen.has(value)) return seen.get(value);

  if (Array.isArray(value)) {
    const out = [];
    seen.set(value, out);
    for (const item of value) out.push(cloneValue(item, seen));
    return out;
  }

  if (!isPlainObject(value)) return value;

  const out = {};
  seen.set(value, out);
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    out[key] = cloneValue(item, seen);
  }
  return out;
}

function deepMerge(...sources) {
  const out = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key) || value === undefined) continue;
      if (isPlainObject(value)) {
        out[key] = deepMerge(isPlainObject(out[key]) ? out[key] : {}, value);
      } else {
        out[key] = cloneValue(value);
      }
    }
  }
  return out;
}

function deepFreeze(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  if (Buffer.isBuffer(value) || ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return value;
  seen.add(value);
  for (const item of Object.values(value)) deepFreeze(item, seen);
  return Object.freeze(value);
}

function deepGet(obj, path, fallback) {
  if (!obj || typeof path !== 'string' || !path) return fallback;
  const parts = path.split('.');
  let current = obj;
  for (const part of parts) {
    if (current == null) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

function configGet(config, key, fallback) {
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

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function parseList(value, fallback = []) {
  if (Array.isArray(value)) {
    const out = value.map((item) => String(item).trim()).filter(Boolean);
    return out.length ? out : fallback;
  }
  if (typeof value !== 'string') return fallback;
  const out = value.split(',').map((item) => item.trim()).filter(Boolean);
  return out.length ? out : fallback;
}

function parseJson(value, fallback = undefined) {
  if (isPlainObject(value) || Array.isArray(value)) return cloneValue(value);
  if (typeof value !== 'string' || !value.trim()) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function toNumber(value, fallback) {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function toInt(value, fallback, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
  const number = toNumber(value, fallback);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(number)));
}

function toPositiveInt(value, fallback) {
  return toInt(value, fallback, 1);
}

function envString(name, env = process.env) {
  const value = env?.[name];
  if (value == null) return undefined;
  const normalized = String(value).trim();
  return normalized ? normalized : undefined;
}

function envBool(name, env = process.env) {
  const value = envString(name, env);
  return value === undefined ? undefined : parseBool(value, undefined);
}

function envInt(name, env = process.env) {
  const value = envString(name, env);
  if (value === undefined) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : undefined;
}

function envList(name, env = process.env) {
  const value = envString(name, env);
  return value === undefined ? undefined : parseList(value, []);
}

function envJson(name, env = process.env) {
  const value = envString(name, env);
  return value === undefined ? undefined : parseJson(value, undefined);
}

function normalizeDriver(value) {
  const driver = String(value || 'standalone').trim().toLowerCase();
  if (['single', 'normal', 'default', 'redis'].includes(driver)) return 'standalone';
  if (['redis-cluster', 'clustered'].includes(driver)) return 'cluster';
  if (['redis-sentinel', 'failover'].includes(driver)) return 'sentinel';
  return driver;
}

function normalizeConnectionName(value, fallback = 'default') {
  const name = String(value || fallback).trim();
  if (!CONNECTION_NAME.test(name) || BLOCKED_KEYS.has(name)) {
    throw new RedisProviderConfigurationError(`Invalid Redis connection name: ${name || '<empty>'}`, {
      code: 'REDIS_CONNECTION_NAME_INVALID',
      details: { name },
    });
  }
  return name;
}

function envSuffix(name) {
  return String(name)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_');
}

function safeError(error) {
  if (!error) return null;
  const json = typeof error.toJSON === 'function' ? error.toJSON() : null;
  return {
    name: error.name || json?.name || 'Error',
    code: error.code || json?.code,
    message: error.message || json?.message || String(error),
    delivery: error.delivery || json?.delivery,
    ambiguous: error.ambiguous === true || json?.ambiguous === true,
    retryable: error.retryable === true || json?.retryable === true,
    fatal: error.fatal === true || json?.fatal === true,
    status: error.status || json?.status,
    node: error.node || json?.node,
    slot: error.slot ?? json?.slot,
  };
}

function resolveLogger(app) {
  try {
    if (app?.container?.has?.('logger')) {
      const logger = app.resolve('logger');
      if (logger && (typeof logger.info === 'function' || typeof logger.log === 'function')) return logger;
    }
  } catch {
    // fall through
  }
  return console;
}

function safeResolve(app, key, fallback = null) {
  try {
    if (app?.container?.has?.(key)) return app.resolve(key);
  } catch {
    // ignore optional service resolution errors
  }
  return fallback;
}

function resolveEvents(app) {
  const events = safeResolve(app, 'events', null);
  if (!events) return null;
  if (typeof events.dispatch === 'function' || typeof events.emit === 'function') return events;
  return null;
}

function dispatch(events, eventName, payload) {
  if (!events) return;
  try {
    if (typeof events.dispatch === 'function') {
      Promise.resolve(events.dispatch(eventName, payload)).catch(() => {});
    } else if (typeof events.emit === 'function') {
      events.emit(eventName, payload);
    }
  } catch {
    // Redis lifecycle events must never break the application lifecycle.
  }
}

function log(logger, level, ...args) {
  const fn = logger?.[level] || logger?.log || console.log;
  try {
    fn.call(logger, ...args);
  } catch {
    try { console.log(...args); } catch {}
  }
}

function withTimeout(promise, timeoutMs, label, signal = undefined) {
  const ms = toInt(timeoutMs, 0, 0);
  if (signal?.aborted) {
    return Promise.reject(new RedisProviderError(`${label || 'Redis operation'} aborted.`, {
      code: 'REDIS_PROVIDER_ABORTED',
      delivery: 'not_admitted',
    }));
  }
  if (ms <= 0 && !signal) return Promise.resolve(promise);

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;
    let abortHandler = null;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (signal && abortHandler) signal.removeEventListener('abort', abortHandler);
    };

    const finish = (handler, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      handler(value);
    };

    if (ms > 0) {
      timer = setTimeout(() => finish(reject, new RedisProviderError(
        `${label || 'Redis operation'} timed out after ${ms}ms.`,
        { code: 'REDIS_PROVIDER_TIMEOUT', delivery: 'not_admitted' },
      )), ms);
      timer.unref?.();
    }

    if (signal) {
      abortHandler = () => finish(reject, new RedisProviderError(
        `${label || 'Redis operation'} aborted.`,
        { code: 'REDIS_PROVIDER_ABORTED', delivery: 'not_admitted' },
      ));
      signal.addEventListener('abort', abortHandler, { once: true });
    }

    Promise.resolve(promise).then(
      (value) => finish(resolve, value),
      (error) => finish(reject, error),
    );
  });
}

async function mapLimit(items, limit, worker) {
  const list = Array.from(items || []);
  if (!list.length) return [];
  const concurrency = Math.max(1, Math.min(list.length, toInt(limit, 4, 1, 128)));
  const results = new Array(list.length);
  let cursor = 0;

  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (cursor < list.length) {
      const index = cursor++;
      results[index] = await worker(list[index], index);
    }
  }));

  return results;
}

function bufferText(value) {
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  return String(value ?? '');
}

function appEnvironment(env = process.env) {
  return String(env.APP_ENV || env.NODE_ENV || 'production').trim().toLowerCase();
}

function publicClientName(app, connectionName, env = process.env) {
  const configured = envString(`REDIS_${envSuffix(connectionName)}_CLIENT_NAME`, env)
    || (connectionName === 'default' ? envString('REDIS_CLIENT_NAME', env) : undefined);
  if (configured) return configured;

  const appName = String(env.RAWNODE_APP_NAME || env.APP_NAME || app?.name || 'rawnode')
    .trim()
    .replace(/[^A-Za-z0-9_.:-]+/g, '-');
  const environment = appEnvironment(env).replace(/[^A-Za-z0-9_.:-]+/g, '-');
  return `${appName}:${environment}:${connectionName}:${process.pid}`.slice(0, 255);
}

/* -------------------------------------------------------------------------- */
/* Configuration normalization                                                */
/* -------------------------------------------------------------------------- */

function resolveRedisRoot(config) {
  const candidates = [
    configGet(config, 'redis', null),
    configGet(config, 'redis.redis', null),
    configGet(config, 'database.redis', null),
    configGet(config, 'services.redis', null),
  ];

  for (const candidate of candidates) {
    if (!isPlainObject(candidate)) continue;
    if (isPlainObject(candidate.redis) && (
      isPlainObject(candidate.redis.connections)
      || candidate.redis.driver
      || candidate.redis.url
      || candidate.redis.host
    )) {
      return candidate.redis;
    }
    return candidate;
  }

  return {};
}

function looksLikeConnectionConfig(value) {
  if (!isPlainObject(value)) return false;
  return Boolean(
    value.url
    || value.path
    || value.host
    || value.port
    || value.driver
    || value.password
    || value.username
    || value.db !== undefined
    || value.database !== undefined
    || value.nodes
    || value.startupNodes
    || value.sentinels
    || value.masterName
    || value.master,
  );
}

function connectionMapFromRoot(root) {
  if (isPlainObject(root.connections)) return root.connections;

  if (isPlainObject(root.default) && looksLikeConnectionConfig(root.default)) {
    const out = {};
    for (const [name, value] of Object.entries(root)) {
      // In the legacy root-map shape, connection objects win over metadata
      // names such as `default` and `subscriber`.
      if (isPlainObject(value) && looksLikeConnectionConfig(value)) {
        out[name] = value;
        continue;
      }
      if (META_KEYS.has(name)) continue;
    }
    return out;
  }

  if (looksLikeConnectionConfig(root)) return { default: root };
  return { default: {} };
}

function clientDefaultsFromRoot(root) {
  const out = {};
  const legacyConnectionMap = isPlainObject(root?.default) && looksLikeConnectionConfig(root.default);
  for (const [key, value] of Object.entries(root || {})) {
    if (META_KEYS.has(key) || BLOCKED_KEYS.has(key)) continue;
    if (legacyConnectionMap && isPlainObject(value) && looksLikeConnectionConfig(value)) continue;
    out[key] = cloneValue(value);
  }
  return out;
}

function stripConnectionMeta(input) {
  if (!isPlainObject(input)) return {};
  const out = {};
  for (const [key, value] of Object.entries(input)) {
    if (META_KEYS.has(key) || BLOCKED_KEYS.has(key)) continue;
    out[key] = cloneValue(value);
  }
  return out;
}

function globalEnvOverrides(env = process.env) {
  const protocol = envBool('REDIS_RESP3', env) === true
    ? 3
    : firstDefined(envInt('REDIS_PROTOCOL', env), envString('REDIS_PROTOCOL', env));
  const tlsEnabled = envBool('REDIS_TLS', env);
  const rejectUnauthorized = envBool('REDIS_TLS_REJECT_UNAUTHORIZED', env);
  const tls = tlsEnabled === undefined && rejectUnauthorized === undefined && !envString('REDIS_TLS_SERVERNAME', env)
    ? undefined
    : {
        enabled: tlsEnabled !== false,
        rejectUnauthorized: rejectUnauthorized !== false,
        servername: envString('REDIS_TLS_SERVERNAME', env),
      };

  const clusterNodes = envList('REDIS_CLUSTER_NODES', env);
  const sentinels = envList('REDIS_SENTINELS', env);

  return {
    profile: envString('REDIS_PROFILE', env),
    driver: envString('REDIS_DRIVER', env),
    url: envString('REDIS_URL', env),
    path: envString('REDIS_SOCKET_PATH', env),
    host: envString('REDIS_HOST', env),
    port: envInt('REDIS_PORT', env),
    username: envString('REDIS_USERNAME', env),
    password: envString('REDIS_PASSWORD', env),
    database: firstDefined(envInt('REDIS_DATABASE', env), envInt('REDIS_DB', env)),
    protocol,
    name: envString('REDIS_CLIENT_NAME', env),
    tls,
    connectTimeout: envInt('REDIS_CONNECT_TIMEOUT_MS', env),
    socketTimeout: envInt('REDIS_SOCKET_TIMEOUT_MS', env),
    commandTimeoutMs: envInt('REDIS_COMMAND_TIMEOUT_MS', env),
    maxOfflineQueue: envInt('REDIS_MAX_OFFLINE_QUEUE', env),
    maxOfflineQueueBytes: envInt('REDIS_MAX_OFFLINE_QUEUE_BYTES', env),
    maxPendingCommands: envInt('REDIS_MAX_PENDING_COMMANDS', env),
    offlineQueueStrategy: envString('REDIS_OFFLINE_QUEUE_STRATEGY', env),
    nodes: clusterNodes,
    startupNodes: clusterNodes,
    sentinels,
    masterName: envString('REDIS_SENTINEL_MASTER', env),
    observability: {
      enabled: envBool('REDIS_OBSERVABILITY', env),
      metrics: envBool('REDIS_METRICS', env),
      historyLimit: envInt('REDIS_EVENT_HISTORY', env),
      slowCommandMs: envInt('REDIS_SLOW_COMMAND_MS', env),
      prometheusPrefix: envString('REDIS_METRICS_PREFIX', env),
    },
    security: {
      redact: envBool('REDIS_REDACT', env),
      requireTlsForPassword: envBool('REDIS_REQUIRE_TLS_FOR_PASSWORD', env),
    },
    commandPolicy: {
      mode: envString('REDIS_COMMAND_POLICY', env),
      dangerous: envString('REDIS_DANGEROUS_COMMANDS', env),
      unknownClusterKeys: envString('REDIS_UNKNOWN_CLUSTER_KEYS', env),
    },
    gracefulShutdown: {
      enabled: envBool('REDIS_GRACEFUL_SHUTDOWN', env),
      timeoutMs: envInt('REDIS_SHUTDOWN_TIMEOUT_MS', env),
    },
    tracking: {
      enabled: envBool('REDIS_TRACKING', env),
      mode: envString('REDIS_TRACKING_MODE', env),
      noloop: envBool('REDIS_TRACKING_NOLOOP', env),
    },
    publisher: {
      enabled: envBool('REDIS_PUBLISHER_ENABLED', env),
      useForPublish: envBool('REDIS_PUBLISHER_USE_FOR_PUBLISH', env),
      replyOff: envBool('REDIS_PUBLISHER_REPLY_OFF', env),
      writeOnly: envBool('REDIS_PUBLISHER_WRITE_ONLY', env),
      fallbackToMain: envBool('REDIS_PUBLISHER_FALLBACK', env),
    },
    roles: {
      enabled: envBool('REDIS_ROLE_POOLS', env),
    },
    bootstrap: {
      hello: envBool('REDIS_BOOTSTRAP_HELLO', env),
      setInfo: envBool('REDIS_BOOTSTRAP_SETINFO', env),
      ignoreUnsupported: envBool('REDIS_BOOTSTRAP_IGNORE_UNSUPPORTED', env),
    },
  };
}

function connectionEnvOverrides(name, env = process.env) {
  const prefix = `REDIS_${envSuffix(name)}`;
  const protocol = envBool(`${prefix}_RESP3`, env) === true
    ? 3
    : firstDefined(envInt(`${prefix}_PROTOCOL`, env), envString(`${prefix}_PROTOCOL`, env));
  const tlsEnabled = envBool(`${prefix}_TLS`, env);
  const rejectUnauthorized = envBool(`${prefix}_TLS_REJECT_UNAUTHORIZED`, env);
  const tls = tlsEnabled === undefined && rejectUnauthorized === undefined && !envString(`${prefix}_TLS_SERVERNAME`, env)
    ? undefined
    : {
        enabled: tlsEnabled !== false,
        rejectUnauthorized: rejectUnauthorized !== false,
        servername: envString(`${prefix}_TLS_SERVERNAME`, env),
      };

  const nodes = envList(`${prefix}_CLUSTER_NODES`, env);
  const sentinels = envList(`${prefix}_SENTINELS`, env);

  return {
    enabled: envBool(`${prefix}_ENABLED`, env),
    profile: envString(`${prefix}_PROFILE`, env),
    driver: envString(`${prefix}_DRIVER`, env),
    url: envString(`${prefix}_URL`, env),
    path: envString(`${prefix}_SOCKET_PATH`, env),
    host: envString(`${prefix}_HOST`, env),
    port: envInt(`${prefix}_PORT`, env),
    username: envString(`${prefix}_USERNAME`, env),
    password: envString(`${prefix}_PASSWORD`, env),
    database: firstDefined(envInt(`${prefix}_DATABASE`, env), envInt(`${prefix}_DB`, env)),
    protocol,
    name: envString(`${prefix}_CLIENT_NAME`, env),
    tls,
    connectTimeout: envInt(`${prefix}_CONNECT_TIMEOUT_MS`, env),
    socketTimeout: envInt(`${prefix}_SOCKET_TIMEOUT_MS`, env),
    commandTimeoutMs: envInt(`${prefix}_COMMAND_TIMEOUT_MS`, env),
    maxOfflineQueue: envInt(`${prefix}_MAX_OFFLINE_QUEUE`, env),
    maxOfflineQueueBytes: envInt(`${prefix}_MAX_OFFLINE_QUEUE_BYTES`, env),
    maxPendingCommands: envInt(`${prefix}_MAX_PENDING_COMMANDS`, env),
    offlineQueueStrategy: envString(`${prefix}_OFFLINE_QUEUE_STRATEGY`, env),
    nodes,
    startupNodes: nodes,
    sentinels,
    masterName: envString(`${prefix}_SENTINEL_MASTER`, env),
  };
}

function pruneUndefined(value) {
  if (Array.isArray(value)) return value.map(pruneUndefined);
  if (!isPlainObject(value)) return value;
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    if (isPlainObject(item)) {
      const nested = pruneUndefined(item);
      if (Object.keys(nested).length) out[key] = nested;
    } else {
      out[key] = pruneUndefined(item);
    }
  }
  return out;
}

function normalizeTopologyLists(options) {
  const out = { ...options };
  const nodes = firstDefined(out.nodes, out.startupNodes, out.clusterNodes, out.cluster?.nodes);
  if (typeof nodes === 'string') out.nodes = parseList(nodes, []);
  else if (Array.isArray(nodes)) out.nodes = nodes.slice();

  const sentinels = firstDefined(out.sentinels, out.sentinel?.sentinels);
  if (typeof sentinels === 'string') out.sentinels = parseList(sentinels, []);
  else if (Array.isArray(sentinels)) out.sentinels = sentinels.slice();

  return out;
}

function topologyValidation(options, name) {
  const errors = [];
  const driver = normalizeDriver(options.driver);

  if (!DRIVERS.has(driver)) {
    errors.push({ code: 'REDIS_DRIVER_UNSUPPORTED', message: `Unsupported Redis driver '${driver}' for connection '${name}'.` });
    return errors;
  }

  if (driver === 'cluster') {
    const nodes = options.nodes || options.startupNodes || options.cluster?.nodes || [];
    if (!Array.isArray(nodes) || nodes.length === 0) {
      errors.push({ code: 'REDIS_CLUSTER_SEEDS_REQUIRED', message: `Redis Cluster connection '${name}' requires at least one startup node.` });
    }
    if (Number(options.database ?? options.db ?? 0) !== 0) {
      errors.push({ code: 'REDIS_CLUSTER_DATABASE_UNSUPPORTED', message: `Redis Cluster connection '${name}' must use database 0.` });
    }
  }

  if (driver === 'sentinel') {
    const sentinels = options.sentinels || options.sentinel?.sentinels || [];
    const masterName = options.masterName || options.master || options.sentinel?.masterName;
    if (!Array.isArray(sentinels) || sentinels.length === 0) {
      errors.push({ code: 'REDIS_SENTINEL_ENDPOINTS_REQUIRED', message: `Redis Sentinel connection '${name}' requires sentinel endpoints.` });
    }
    if (!masterName) {
      errors.push({ code: 'REDIS_SENTINEL_MASTER_REQUIRED', message: `Redis Sentinel connection '${name}' requires masterName.` });
    }
  }

  return errors;
}

function normalizeConnectionOptions(name, input, defaults, settings, app, env) {
  const connectionEnv = name === settings.defaultConnection ? {} : connectionEnvOverrides(name, env);
  const connectionInput = stripConnectionMeta(input);
  const merged = pruneUndefined(deepMerge(defaults, connectionInput, connectionEnv));

  // A URL is an endpoint envelope. Lower-precedence host/port/auth/db defaults
  // must not silently overwrite values encoded in a more specific URL.
  const endpointKeys = ['path', 'host', 'port', 'username', 'password', 'database', 'db', 'tls', 'protocol', 'family', 'connectTimeout', 'socketTimeout', 'name'];
  const globalUrl = name === settings.defaultConnection ? envString('REDIS_URL', env) : undefined;
  let urlLayer = null;
  if (connectionEnv.url) urlLayer = connectionEnv;
  else if (connectionInput.url) urlLayer = deepMerge(connectionInput, connectionEnv);
  else if (globalUrl) urlLayer = pruneUndefined(globalEnvOverrides(env));

  if (urlLayer?.url) {
    for (const key of endpointKeys) {
      if (urlLayer[key] === undefined) delete merged[key];
    }
    merged.url = urlLayer.url;
    for (const key of endpointKeys) {
      if (urlLayer[key] !== undefined) merged[key] = cloneValue(urlLayer[key]);
    }
  }

  let explicitDatabase;
  if (connectionEnv.url) {
    explicitDatabase = firstDefined(connectionEnv.database, connectionEnv.db);
  } else if (connectionInput.url) {
    explicitDatabase = firstDefined(connectionEnv.database, connectionEnv.db, connectionInput.database, connectionInput.db);
  } else if (globalUrl) {
    const globalDb = firstDefined(envInt('REDIS_DATABASE', env), envInt('REDIS_DB', env));
    explicitDatabase = firstDefined(connectionEnv.database, connectionEnv.db, globalDb);
  } else {
    explicitDatabase = firstDefined(
      connectionEnv.database,
      connectionEnv.db,
      connectionInput.database,
      connectionInput.db,
    );
  }
  if (explicitDatabase !== undefined) {
    merged.database = explicitDatabase;
    merged.db = explicitDatabase;
  }
  if (merged.protocol === undefined && merged.parser?.protocol !== undefined) {
    merged.protocol = merged.parser.protocol;
  }
  merged.driver = normalizeDriver(merged.driver || settings.driver);
  merged.profile = String(merged.profile || settings.profile).toLowerCase();
  merged.name = merged.name || publicClientName(app, name, env);

  if (merged.parser && !merged.parserOptions) merged.parserOptions = cloneValue(merged.parser);
  if (merged.clientReplyOff !== undefined || merged.writeOnly !== undefined) {
    merged.publisher = deepMerge(merged.publisher || {}, {
      enabled: merged.publisher?.enabled ?? true,
      replyOff: merged.publisher?.replyOff ?? merged.clientReplyOff,
      writeOnly: merged.publisher?.writeOnly ?? merged.writeOnly,
    });
  }

  const withTopology = normalizeTopologyLists(merged);
  const validation = validateRedisOptions(withTopology);
  const shouldValidateTopology = settings.enabled !== false && merged.enabled !== false;
  const errors = [
    ...(validation.errors || []),
    ...(shouldValidateTopology ? topologyValidation(validation.options || withTopology, name) : []),
  ];

  if (errors.length && shouldValidateTopology && settings.strictConfig !== false) {
    throw new RedisProviderConfigurationError(
      `Invalid Redis configuration for connection '${name}': ${errors.map((item) => item.message).join(' ')}`,
      {
        code: errors[0]?.code || 'REDIS_CONNECTION_CONFIG_INVALID',
        details: { connection: name, errors },
      },
    );
  }

  const options = validation.options || normalizeRedisOptions(withTopology);
  options.driver = merged.driver;
  options.enabled = merged.enabled !== false;
  options.connectionName = name;
  options.name = merged.name;
  options.autoConnect = merged.autoConnect !== false;
  options.lazyConnect = merged.lazyConnect === true;

  if (options.driver === 'cluster') {
    options.nodes = withTopology.nodes || withTopology.startupNodes;
    options.startupNodes = withTopology.startupNodes || withTopology.nodes;
  }
  if (options.driver === 'sentinel') {
    options.sentinels = withTopology.sentinels;
    options.masterName = withTopology.masterName || withTopology.master || withTopology.sentinel?.masterName;
  }

  return deepFreeze(options);
}

function sanitizePublicValue(value, seen = new WeakSet()) {
  if (value == null) return value;
  if (typeof value === 'function') return '[function]';
  if (typeof value !== 'object') return value;
  if (Buffer.isBuffer(value)) return `[buffer:${value.length}]`;
  if (ArrayBuffer.isView(value)) return `[typed-array:${value.byteLength}]`;
  if (value instanceof ArrayBuffer) return `[array-buffer:${value.byteLength}]`;
  if (value instanceof URL) return value.toString();
  if (value instanceof Error) return safeError(value);
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => sanitizePublicValue(item, seen));
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    out[key] = sanitizePublicValue(item, seen);
  }
  return out;
}

function publicConnectionOptions(options) {
  const safe = safeRedisOptions(options);
  delete safe.logger;
  delete safe.events;
  delete safe.connectionName;
  if (safe.observability) {
    delete safe.observability.logger;
    delete safe.observability.events;
  }
  if (safe.tls) {
    if (safe.tls.ca) safe.tls.ca = '[configured]';
    if (safe.tls.cert) safe.tls.cert = '[configured]';
    if (safe.tls.key) safe.tls.key = '[redacted]';
    if (safe.tls.pfx) safe.tls.pfx = '[redacted]';
  }
  return sanitizePublicValue(safe);
}

function publicSettings(settings) {
  const connections = {};
  for (const [name, options] of Object.entries(settings.connections)) {
    connections[name] = publicConnectionOptions(options);
  }
  return deepFreeze({
    enabled: settings.enabled,
    environment: settings.environment,
    production: settings.production,
    profile: settings.profile,
    driver: settings.driver,
    defaultConnection: settings.defaultConnection,
    subscriberConnection: settings.subscriberConnection,
    publisherConnection: settings.publisherConnection,
    cacheConnection: settings.cacheConnection,
    aliases: cloneValue(settings.aliases),
    eagerConnect: settings.eagerConnect,
    eagerConnections: settings.eagerConnections.slice(),
    requiredConnections: settings.requiredConnections.slice(),
    healthConnections: settings.healthConnections.slice(),
    readyTimeoutMs: settings.readyTimeoutMs,
    healthTimeoutMs: settings.healthTimeoutMs,
    shutdownTimeoutMs: settings.shutdownTimeoutMs,
    healthCheckOnBoot: settings.healthCheckOnBoot,
    healthPing: settings.healthPing,
    failFast: settings.failFast,
    bootSummary: settings.bootSummary,
    strictConnections: settings.strictConnections,
    strictConfig: settings.strictConfig,
    connectConcurrency: settings.connectConcurrency,
    shutdownConcurrency: settings.shutdownConcurrency,
    exposeGlobal: settings.exposeGlobal,
    connections,
  });
}

function normalizeRedisSettings(config, app, env = process.env) {
  const root = resolveRedisRoot(config);
  const environment = appEnvironment(env);
  const production = environment === 'production';
  const test = environment === 'test';

  const defaultConnection = normalizeConnectionName(firstDefined(
    envString('REDIS_CONNECTION', env),
    root.defaultConnection,
    root.connection,
    'default',
  ));
  const subscriberConnection = normalizeConnectionName(firstDefined(
    envString('REDIS_SUBSCRIBER_CONNECTION', env),
    root.subscriberConnection,
    typeof root.subscriber === 'string' ? root.subscriber : undefined,
    'subscriber',
  ));
  const publisherConnection = normalizeConnectionName(firstDefined(
    envString('REDIS_PUBLISHER_CONNECTION', env),
    root.publisherConnection,
    typeof root.publisher === 'string' ? root.publisher : undefined,
    'publisher',
  ));
  const cacheConnection = normalizeConnectionName(firstDefined(
    envString('REDIS_CACHE_CONNECTION', env),
    root.cacheConnection,
    'cache',
  ));

  const enabled = envBool('REDIS_ENABLED', env) ?? parseBool(root.enabled, true);
  const profile = String(firstDefined(
    envString('REDIS_PROFILE', env),
    root.profile,
    production ? 'enterprise' : 'compat',
  )).toLowerCase() === 'enterprise' ? 'enterprise' : 'compat';
  const driver = normalizeDriver(firstDefined(envString('REDIS_DRIVER', env), root.driver, 'standalone'));

  const eagerConnect = envBool('REDIS_EAGER_CONNECT', env) ?? parseBool(root.eagerConnect, false);
  const readyTimeoutMs = toPositiveInt(firstDefined(envInt('REDIS_READY_TIMEOUT_MS', env), root.readyTimeoutMs, 15_000), 15_000);
  const healthTimeoutMs = toPositiveInt(firstDefined(envInt('REDIS_HEALTH_TIMEOUT_MS', env), root.healthTimeoutMs, 2_000), 2_000);
  const shutdownTimeoutMs = toPositiveInt(firstDefined(envInt('REDIS_SHUTDOWN_TIMEOUT_MS', env), root.shutdownTimeoutMs, 15_000), 15_000);
  const healthCheckOnBoot = envBool('REDIS_HEALTH_CHECK_ON_BOOT', env)
    ?? parseBool(root.healthCheckOnBoot, eagerConnect);
  const healthPing = envBool('REDIS_HEALTH_PING', env) ?? parseBool(root.healthPing, true);
  const failFast = envBool('REDIS_FAIL_FAST', env) ?? parseBool(root.failFast, production);
  const bootSummary = envBool('REDIS_BOOT_SUMMARY', env) ?? parseBool(root.bootSummary, true);
  const strictConnections = envBool('REDIS_STRICT_CONNECTIONS', env)
    ?? parseBool(root.strictConnections, profile === 'enterprise');
  const strictConfig = envBool('REDIS_STRICT_CONFIG', env)
    ?? parseBool(root.strictConfig, profile === 'enterprise');
  const exposeGlobal = envBool('REDIS_EXPOSE_GLOBAL', env)
    ?? parseBool(root.exposeGlobal, !production && profile === 'compat');
  const connectConcurrency = toInt(firstDefined(envInt('REDIS_CONNECT_CONCURRENCY', env), root.connectConcurrency, 4), 4, 1, 64);
  const shutdownConcurrency = toInt(firstDefined(envInt('REDIS_SHUTDOWN_CONCURRENCY', env), root.shutdownConcurrency, 8), 8, 1, 64);

  const configuredEager = firstDefined(envList('REDIS_EAGER_CONNECTIONS', env), parseList(root.eagerConnections, []));
  const configuredRequired = firstDefined(envList('REDIS_REQUIRED_CONNECTIONS', env), parseList(root.requiredConnections, []));
  const configuredHealth = firstDefined(envList('REDIS_HEALTH_CONNECTIONS', env), parseList(root.healthConnections, []));

  const rootDefaults = clientDefaultsFromRoot(root);
  const defaults = pruneUndefined(deepMerge(
    rootDefaults,
    globalEnvOverrides(env),
    {
      profile,
      driver,
      observability: {
        enabled: root.observability?.enabled ?? root.observability,
        metrics: root.metrics?.enabled ?? root.metrics,
      },
      gracefulShutdown: {
        enabled: root.gracefulShutdown?.enabled ?? profile === 'enterprise',
        timeoutMs: shutdownTimeoutMs,
      },
    },
  ));

  const rawConnections = connectionMapFromRoot(root);
  const connections = {};
  const normalizationContext = { profile, driver, defaultConnection, enabled, strictConfig };

  for (const [rawName, rawOptions] of Object.entries(rawConnections)) {
    if (BLOCKED_KEYS.has(rawName) || !isPlainObject(rawOptions)) continue;
    const name = normalizeConnectionName(rawName);
    connections[name] = normalizeConnectionOptions(name, rawOptions, defaults, normalizationContext, app, env);
  }

  if (!connections[defaultConnection]) {
    connections[defaultConnection] = normalizeConnectionOptions(defaultConnection, {}, defaults, normalizationContext, app, env);
  }

  if (!connections[subscriberConnection]) {
    connections[subscriberConnection] = normalizeConnectionOptions(
      subscriberConnection,
      { publisher: { enabled: false }, tracking: { enabled: false } },
      connections[defaultConnection],
      normalizationContext,
      app,
      env,
    );
  }

  if (!connections[publisherConnection]) {
    connections[publisherConnection] = normalizeConnectionOptions(
      publisherConnection,
      {
        publisher: {
          enabled: true,
          useForPublish: true,
          replyOff: true,
          writeOnly: true,
          fallbackToMain: true,
        },
        tracking: { enabled: false },
      },
      connections[defaultConnection],
      normalizationContext,
      app,
      env,
    );
  }

  const aliases = {};
  for (const [alias, target] of Object.entries(isPlainObject(root.aliases) ? root.aliases : {})) {
    aliases[normalizeConnectionName(alias)] = normalizeConnectionName(target);
  }
  if (!connections[cacheConnection]) aliases[cacheConnection] = defaultConnection;

  const resolveAlias = (name) => {
    let current = normalizeConnectionName(name);
    const seen = new Set();
    while (aliases[current]) {
      if (seen.has(current)) {
        throw new RedisProviderConfigurationError(`Circular Redis connection alias detected at '${current}'.`, {
          code: 'REDIS_CONNECTION_ALIAS_CIRCULAR',
        });
      }
      seen.add(current);
      current = aliases[current];
    }
    if (!connections[current]) {
      throw new RedisProviderConfigurationError(`Redis alias '${name}' targets unconfigured connection '${current}'.`, {
        code: 'REDIS_CONNECTION_ALIAS_TARGET_INVALID',
      });
    }
    return current;
  };
  for (const alias of Object.keys(aliases)) resolveAlias(alias);

  const names = Object.keys(connections);
  const expandNames = (input, fallback) => {
    const list = Array.isArray(input) ? input : [];
    if (!list.length) return fallback.slice();
    if (list.includes('*')) return names.filter((name) => connections[name]?.enabled !== false);
    return Array.from(new Set(list.map((name) => resolveAlias(name))));
  };

  const eagerConnections = expandNames(configuredEager, [defaultConnection]);
  const requiredConnections = expandNames(configuredRequired, eagerConnections);
  const healthConnections = expandNames(configuredHealth, requiredConnections.length ? requiredConnections : [defaultConnection]);

  const settings = {
    enabled,
    environment,
    production,
    test,
    profile,
    driver,
    defaultConnection,
    subscriberConnection,
    publisherConnection,
    cacheConnection,
    aliases: deepFreeze(aliases),
    eagerConnect,
    eagerConnections: deepFreeze(eagerConnections),
    requiredConnections: deepFreeze(requiredConnections),
    healthConnections: deepFreeze(healthConnections),
    readyTimeoutMs,
    healthTimeoutMs,
    shutdownTimeoutMs,
    healthCheckOnBoot,
    healthPing,
    failFast,
    bootSummary,
    strictConnections,
    strictConfig,
    exposeGlobal,
    connectConcurrency,
    shutdownConcurrency,
    connections: deepFreeze(connections),
  };

  return deepFreeze(settings);
}

/* -------------------------------------------------------------------------- */
/* Redis manager                                                              */
/* -------------------------------------------------------------------------- */

export class RedisManager {
  constructor(app, logger, settings) {
    this.app = app;
    this.logger = logger || console;
    this.settings = settings;
    this._publicSettings = publicSettings(settings);
    this._events = resolveEvents(app);
    this._clients = new Map();
    this._connectPromises = new Map();
    this._listenerCleanup = new Map();
    this._states = new Map();
    this._closing = false;
    this._closed = false;
    this._generation = 0;
  }

  config() {
    return this._publicSettings;
  }

  _dispatch(eventName, payload) {
    if (!this._events) this._events = resolveEvents(this.app);
    dispatch(this._events, eventName, payload);
  }

  configuredNames() {
    return Object.keys(this.settings.connections);
  }

  createdNames() {
    return Array.from(this._clients.keys());
  }

  has(name = null) {
    const resolved = this._resolveName(name, { throwUnknown: false });
    return !!resolved && !!this.settings.connections[resolved];
  }

  hasClient(name = null) {
    const resolved = this._resolveName(name, { throwUnknown: false });
    return !!resolved && this._clients.has(resolved);
  }

  _resolveName(name, options = {}) {
    const requested = name == null || name === '' ? this.settings.defaultConnection : normalizeConnectionName(name);
    let current = requested;
    const visited = new Set();

    while (this.settings.aliases[current]) {
      if (visited.has(current)) {
        throw new RedisProviderConfigurationError(`Circular Redis connection alias detected at '${current}'.`, {
          code: 'REDIS_CONNECTION_ALIAS_CIRCULAR',
        });
      }
      visited.add(current);
      current = this.settings.aliases[current];
    }

    if (this.settings.connections[current]) return current;
    if (options.throwUnknown === false) return null;

    if (!this.settings.strictConnections && this.settings.connections[this.settings.defaultConnection]) {
      log(this.logger, 'warn', `[RedisManager] Unknown connection '${requested}'; falling back to '${this.settings.defaultConnection}'.`);
      return this.settings.defaultConnection;
    }

    throw new RedisProviderConfigurationError(`Redis connection '${requested}' is not configured.`, {
      code: 'REDIS_CONNECTION_NOT_CONFIGURED',
      details: { requested, available: this.configuredNames() },
    });
  }

  _assertAvailable() {
    if (!this.settings.enabled) {
      throw new RedisProviderError('Redis is disabled by configuration.', {
        code: 'REDIS_DISABLED',
        delivery: 'not_admitted',
      });
    }
    if (this._closing || this._closed) {
      throw new RedisProviderError('Redis manager is closing or closed.', {
        code: 'REDIS_MANAGER_CLOSED',
        delivery: 'not_admitted',
      });
    }
  }

  _runtimeOptions(name) {
    const base = this.settings.connections[name];
    return deepMerge(base, {
      connectionName: name,
      logger: this.logger,
      observability: {
        ...(base.observability || {}),
        logger: this.logger,
      },
    });
  }

  connection(name = null) {
    this._assertAvailable();
    const connectionName = this._resolveName(name);
    if (this._clients.has(connectionName)) return this._clients.get(connectionName);

    const options = this._runtimeOptions(connectionName);
    if (options.enabled === false) {
      throw new RedisProviderError(`Redis connection '${connectionName}' is disabled.`, {
        code: 'REDIS_CONNECTION_DISABLED',
        delivery: 'not_admitted',
        details: { connection: connectionName },
      });
    }

    let client;
    try {
      client = createClient(options);
    } catch (error) {
      throw new RedisProviderError(`Could not create Redis connection '${connectionName}': ${error?.message || error}`, {
        code: error?.code || 'REDIS_CLIENT_CREATE_FAILED',
        cause: error,
        delivery: 'not_admitted',
        details: { connection: connectionName },
      });
    }

    this._clients.set(connectionName, client);
    this._states.set(connectionName, {
      name: connectionName,
      driver: options.driver,
      createdAt: Date.now(),
      connectedAt: null,
      lastReadyAt: null,
      lastDisconnectAt: null,
      lastError: null,
      connectAttempts: 0,
      generation: ++this._generation,
    });
    this._attachClientEvents(connectionName, client);

    this._dispatch('redis:connection:created', {
      connection: connectionName,
      driver: options.driver,
      profile: options.profile,
      generation: this._generation,
      capabilities: client.capabilities?.() || null,
    });

    return client;
  }

  client(name = null) {
    return this.connection(name);
  }

  default() {
    return this.connection(this.settings.defaultConnection);
  }

  publisher() {
    return this.connection(this.settings.publisherConnection);
  }

  subscriber() {
    return this.connection(this.settings.subscriberConnection);
  }

  cache() {
    return this.connection(this.settings.cacheConnection);
  }

  _attachClientEvents(name, client) {
    if (!client || typeof client.on !== 'function') return;
    const cleanups = [];

    for (const eventName of CONNECTION_EVENTS) {
      const listener = (payload) => this._onClientEvent(name, eventName, payload, client);
      try {
        client.on(eventName, listener);
        cleanups.push(() => client.off?.(eventName, listener));
      } catch {
        // Some topology adapters may not expose every EventEmitter method.
      }
    }

    this._listenerCleanup.set(name, () => {
      for (const cleanup of cleanups) {
        try { cleanup(); } catch {}
      }
    });
  }

  _onClientEvent(name, eventName, payload, client) {
    const state = this._states.get(name);
    const now = Date.now();

    if (state) {
      if (eventName === 'connect') state.connectedAt = now;
      if (eventName === 'ready') state.lastReadyAt = now;
      if (eventName === 'disconnect' || eventName === 'close' || eventName === 'end') state.lastDisconnectAt = now;
      if (eventName === 'error' || eventName.endsWith(':error') || eventName === 'node:error') {
        state.lastError = safeError(payload?.error || payload);
      }
    }

    const errorLike = payload?.error || (payload instanceof Error ? payload : null);
    if (eventName === 'error' || eventName.endsWith(':error') || eventName === 'node:error') {
      log(this.logger, 'error', `[redis:${name}] ${eventName}:`, safeError(errorLike || payload));
    } else if (eventName === 'reconnecting' || eventName === 'publisher:reconnecting') {
      log(this.logger, 'warn', `[redis:${name}] ${eventName}`, payload || {});
    } else if (eventName === 'ready') {
      log(this.logger, 'debug', `[redis:${name}] ready (${client.capabilities?.().cluster ? 'cluster' : client.capabilities?.().sentinel ? 'sentinel' : 'standalone'})`);
    }

    this._dispatch(`redis:connection:${eventName}`, {
      connection: name,
      driver: this.settings.connections[name]?.driver,
      payload: errorLike ? safeError(errorLike) : payload,
      status: client.status,
      ready: client.isReady?.() ?? client.ready ?? false,
    });
  }

  async connect(name = null, options = {}) {
    this._assertAvailable();
    const connectionName = this._resolveName(name);
    const client = this.connection(connectionName);
    if (client.isReady?.() === true || client.ready === true) return client;
    if (this._connectPromises.has(connectionName)) return this._connectPromises.get(connectionName);

    const state = this._states.get(connectionName);
    if (state) state.connectAttempts++;
    const timeoutMs = toPositiveInt(options.timeoutMs ?? this.settings.readyTimeoutMs, this.settings.readyTimeoutMs);

    const promise = (async () => {
      this._dispatch('redis:connection:connecting', {
        connection: connectionName,
        attempt: state?.connectAttempts || 1,
      });

      try {
        if (typeof client.connectAsync === 'function') {
          await withTimeout(
            client.connectAsync({ timeoutMs, signal: options.signal }),
            timeoutMs,
            `redis:${connectionName}:connect`,
            options.signal,
          );
        } else {
          const result = client.connect?.();
          if (result && typeof result.then === 'function') {
            await withTimeout(result, timeoutMs, `redis:${connectionName}:connect`, options.signal);
          } else if (!(client.isReady?.() === true || client.ready === true)) {
            await this._waitForReady(client, connectionName, timeoutMs, options.signal);
          }
        }

        return client;
      } catch (error) {
        if (state) state.lastError = safeError(error);
        this._dispatch('redis:connection:failed', {
          connection: connectionName,
          error: safeError(error),
        });
        throw error;
      }
    })().finally(() => this._connectPromises.delete(connectionName));

    this._connectPromises.set(connectionName, promise);
    return promise;
  }

  ready(name = null, options = {}) {
    return this.connect(name, options);
  }

  _waitForReady(client, name, timeoutMs, signal) {
    if (client.isReady?.() === true || client.ready === true) return Promise.resolve(client);
    return withTimeout(new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        client.off?.('ready', onReady);
        client.off?.('error', onError);
        client.off?.('close', onClose);
      };
      const finish = (handler, value) => {
        if (settled) return;
        settled = true;
        cleanup();
        handler(value);
      };
      const onReady = () => finish(resolve, client);
      const onError = (error) => finish(reject, error);
      const onClose = () => finish(reject, new RedisProviderError(`Redis connection '${name}' closed before ready.`, {
        code: 'REDIS_CONNECT_CLOSED',
      }));
      client.once?.('ready', onReady);
      client.once?.('error', onError);
      client.once?.('close', onClose);
      if (client.isReady?.() === true || client.ready === true) onReady();
    }), timeoutMs, `redis:${name}:ready`, signal);
  }

  async connectMany(names, options = {}) {
    const list = this._normalizeNameList(names);
    const concurrency = options.concurrency || this.settings.connectConcurrency;
    const results = await mapLimit(list, concurrency, async (name) => {
      try {
        const client = await this.connect(name, options);
        return { connection: name, ok: true, client };
      } catch (error) {
        return { connection: name, ok: false, error };
      }
    });

    if (options.throwOnError !== false) {
      const failed = results.filter((result) => !result.ok);
      if (failed.length) {
        throw new RedisProviderError(
          `Failed to connect Redis connection${failed.length === 1 ? '' : 's'}: ${failed.map((item) => item.connection).join(', ')}.`,
          {
            code: 'REDIS_CONNECT_MANY_FAILED',
            cause: failed[0].error,
            details: { failures: failed.map((item) => ({ connection: item.connection, error: safeError(item.error) })) },
          },
        );
      }
    }

    return results;
  }

  readyAll(options = {}) {
    return this.connectMany(options.names || this.configuredNames(), options);
  }

  async ping(name = null, options = {}) {
    const connectionName = this._resolveName(name);
    const client = options.connect === false
      ? this.connection(connectionName)
      : await this.connect(connectionName, { timeoutMs: options.timeoutMs, signal: options.signal });
    const timeoutMs = toPositiveInt(options.timeoutMs ?? this.settings.healthTimeoutMs, this.settings.healthTimeoutMs);
    const reply = await withTimeout(
      client.sendCommand(['PING'], { timeoutMs, signal: options.signal }),
      timeoutMs,
      `redis:${connectionName}:ping`,
      options.signal,
    );
    return bufferText(reply);
  }

  async health(name = null, options = {}) {
    const connectionName = this._resolveName(name);
    const configured = this.settings.connections[connectionName];
    const existing = this._clients.get(connectionName);

    if (!existing && options.connect !== true) {
      return {
        ok: true,
        status: 'not_created',
        configured: true,
        connected: false,
        connection: connectionName,
        driver: configured.driver,
        profile: configured.profile,
        required: this.settings.requiredConnections.includes(connectionName),
        ping: null,
        error: null,
      };
    }

    let client = existing;
    let connectionError = null;
    if (!client || options.connect === true) {
      try {
        client = await this.connect(connectionName, {
          timeoutMs: options.timeoutMs ?? this.settings.readyTimeoutMs,
          signal: options.signal,
        });
      } catch (error) {
        connectionError = error;
      }
    }

    if (!client) {
      return {
        ok: false,
        status: 'connect_failed',
        configured: true,
        connected: false,
        connection: connectionName,
        driver: configured.driver,
        profile: configured.profile,
        ping: null,
        error: safeError(connectionError),
      };
    }

    const base = typeof client.health === 'function'
      ? client.health()
      : {
          status: client.isReady?.() || client.ready ? 'ok' : 'not_ready',
          readiness: client.isReady?.() || client.ready ? 'ready' : 'not_ready',
        };

    let ping = null;
    let pingError = null;
    if (options.ping !== false && (client.isReady?.() === true || client.ready === true)) {
      try {
        ping = await this.ping(connectionName, {
          connect: false,
          timeoutMs: options.timeoutMs ?? this.settings.healthTimeoutMs,
          signal: options.signal,
        });
      } catch (error) {
        pingError = error;
      }
    }

    const ready = client.isReady?.() === true || client.ready === true;
    const baseStatus = String(base?.status || '').toLowerCase();
    const baseHealthy = !baseStatus || ['ok', 'ready', 'up', 'available', 'healthy'].includes(baseStatus);
    const pingHealthy = options.ping === false || ping === 'PONG';
    const ok = ready && baseHealthy && pingHealthy && !connectionError;

    return {
      ...base,
      ok,
      configured: true,
      connected: ready,
      connection: connectionName,
      driver: configured.driver,
      profile: configured.profile,
      required: this.settings.requiredConnections.includes(connectionName),
      ping,
      error: safeError(connectionError || pingError),
    };
  }

  async healthAll(options = {}) {
    const names = this._normalizeNameList(options.names || this.settings.healthConnections);
    const results = await mapLimit(names, options.concurrency || this.settings.connectConcurrency, async (name) => {
      return this.health(name, options);
    });
    const byConnection = Object.fromEntries(results.map((result) => [result.connection, result]));
    const requiredFailures = results.filter((result) => result.required && !result.ok);
    return {
      ok: requiredFailures.length === 0,
      status: requiredFailures.length ? 'failed' : (results.some((result) => !result.ok) ? 'degraded' : 'ok'),
      requiredFailures: requiredFailures.map((result) => result.connection),
      connections: byConnection,
    };
  }

  liveness(name = null) {
    const connectionName = this._resolveName(name);
    const client = this._clients.get(connectionName);
    const probe = client?.health?.()?.probes?.liveness || null;
    const alive = !this._closed && !this._closing && probe?.alive !== false;
    return {
      status: alive ? 'up' : 'down',
      alive,
      enabled: this.settings.enabled,
      connection: connectionName,
      created: !!client,
      client: probe,
      checkedAt: Date.now(),
    };
  }

  livenessAll(options = {}) {
    const names = this._normalizeNameList(options.names || this.settings.healthConnections);
    const probes = names.map((name) => this.liveness(name));
    return {
      ok: probes.every((probe) => probe.alive),
      status: probes.every((probe) => probe.alive) ? 'up' : 'down',
      connections: Object.fromEntries(probes.map((probe) => [probe.connection, probe])),
    };
  }

  async readiness(name = null, options = {}) {
    const health = await this.health(name, {
      ...options,
      connect: options.connect !== false,
      ping: options.ping !== false,
    });
    return {
      ...health,
      status: health.ok ? 'ready' : 'not_ready',
      ready: health.ok,
      checkedAt: Date.now(),
    };
  }

  async readinessAll(options = {}) {
    const health = await this.healthAll({
      ...options,
      connect: options.connect !== false,
      ping: options.ping !== false,
    });
    return {
      ...health,
      status: health.ok ? 'ready' : 'not_ready',
      ready: health.ok,
      checkedAt: Date.now(),
    };
  }

  async dependency(name = null, options = {}) {
    const readiness = await this.readiness(name, options);
    return {
      ...readiness,
      status: readiness.ready ? 'available' : 'unavailable',
      available: readiness.ready,
    };
  }

  async dependencyAll(options = {}) {
    const readiness = await this.readinessAll(options);
    return {
      ...readiness,
      status: readiness.ready ? 'available' : 'unavailable',
      available: readiness.ready,
    };
  }

  metrics(name = null) {
    if (name != null) {
      const connectionName = this._resolveName(name);
      return this._clients.get(connectionName)?.metrics?.() || null;
    }
    const out = {};
    for (const [connectionName, client] of this._clients) out[connectionName] = client.metrics?.() || null;
    return out;
  }

  capabilities(name = null) {
    const connectionName = this._resolveName(name);
    const client = this.connection(connectionName);
    return client.capabilities?.() || null;
  }

  pressure(name = null) {
    if (name != null) {
      const connectionName = this._resolveName(name);
      return this._clients.get(connectionName)?.pressure?.() || null;
    }
    const out = {};
    for (const [connectionName, client] of this._clients) out[connectionName] = client.pressure?.() || null;
    return out;
  }

  diagnostics(name = null) {
    const connectionName = this._resolveName(name);
    return this.connection(connectionName).diagnostics?.() || null;
  }

  prometheus(name = null) {
    const connectionName = this._resolveName(name);
    return this.connection(connectionName).prometheus?.() || '';
  }

  doctor(name = null, options = {}) {
    const connectionName = this._resolveName(name);
    const client = this.connection(connectionName);
    const doctor = new RedisDoctor({
      ...options,
      client,
      timeoutMs: options.timeoutMs ?? this.settings.healthTimeoutMs,
    });
    return doctor.run(this.settings.connections[connectionName]);
  }

  namespace(prefix, options = {}, name = null) {
    return this.connection(name).namespace(prefix, options);
  }

  withCodec(codec = codecs.json(), name = null) {
    return this.connection(name).withCodec(codec);
  }

  scripts(name = null) {
    return this.connection(name).scripts;
  }

  functions(name = null) {
    return this.connection(name).functions;
  }

  streams(name = null) {
    return this.connection(name).streams;
  }

  enterpriseStreams(name = null) {
    return this.connection(name).enterpriseStreams;
  }

  primitives(name = null) {
    return this.connection(name).primitives;
  }

  tracking(name = null, options = {}) {
    const connectionName = this._resolveName(name);
    const client = this.connection(connectionName);
    if (typeof client.trackingCache !== 'function') {
      throw new RedisProviderError(`Redis connection '${connectionName}' does not support client tracking.`, {
        code: 'REDIS_TRACKING_UNSUPPORTED',
        delivery: 'not_admitted',
        details: { connection: connectionName, capabilities: client.capabilities?.() || null },
      });
    }
    return client.trackingCache(options);
  }

  acquireRole(role, name = null, options = {}) {
    const client = this.connection(name);
    if (typeof client.acquireRole !== 'function') {
      throw new RedisProviderError(`Redis connection '${this._resolveName(name)}' does not support role pools.`, {
        code: 'REDIS_ROLE_UNSUPPORTED',
      });
    }
    return client.acquireRole(role, options);
  }

  withRole(role, handler, name = null, options = {}) {
    const client = this.connection(name);
    if (typeof client.withRole !== 'function') {
      throw new RedisProviderError(`Redis connection '${this._resolveName(name)}' does not support role pools.`, {
        code: 'REDIS_ROLE_UNSUPPORTED',
      });
    }
    return client.withRole(role, handler, options);
  }

  runWithContext(context, handler, name = null) {
    const client = this.connection(name);
    if (typeof client.runWithContext === 'function') return client.runWithContext(context, handler);
    return redisContext.run(context, handler);
  }

  async inspect(name = null, options = {}) {
    const connectionName = this._resolveName(name);
    const client = options.connect === true
      ? await this.connect(connectionName, options)
      : this.connection(connectionName);
    const diagnostics = client.diagnostics?.();
    return {
      connection: connectionName,
      configuration: publicConnectionOptions(this.settings.connections[connectionName]),
      health: await this.health(connectionName, {
        connect: options.connect === true,
        ping: options.ping !== false,
        timeoutMs: options.timeoutMs,
        signal: options.signal,
      }),
      capabilities: client.capabilities?.() || null,
      pressure: client.pressure?.() || null,
      metrics: client.metrics?.() || null,
      snapshot: client.snapshot?.() || null,
      recent: diagnostics?.recent?.(options.recent || 50) || [],
    };
  }

  snapshot() {
    const clients = {};
    for (const name of this.configuredNames()) {
      const client = this._clients.get(name);
      const state = this._states.get(name);
      clients[name] = {
        created: !!client,
        status: client?.status || 'not_created',
        ready: client?.isReady?.() ?? client?.ready ?? false,
        state: state ? { ...state } : null,
        capabilities: client?.capabilities?.() || null,
      };
    }
    return {
      // Keep the original RedisManager snapshot contract available at the top
      // level while exposing the richer runtime snapshot additively.
      ...this._publicSettings,
      enabled: this.settings.enabled,
      closing: this._closing,
      closed: this._closed,
      generation: this._generation,
      configuration: this._publicSettings,
      clients,
    };
  }

  async reconnect(name = null, options = {}) {
    const connectionName = this._resolveName(name);
    await this.close(connectionName, { ...options, drain: options.drain !== false });
    this._closed = false;
    this._closing = false;
    return this.connect(connectionName, options);
  }

  async close(name = null, options = {}) {
    const connectionName = this._resolveName(name);
    const client = this._clients.get(connectionName);
    if (!client) return { connection: connectionName, closed: false, reason: 'not_created' };

    const cleanup = this._listenerCleanup.get(connectionName);
    const timeoutMs = toPositiveInt(options.timeoutMs ?? this.settings.shutdownTimeoutMs, this.settings.shutdownTimeoutMs);
    let error = null;

    try {
      if (typeof client.close === 'function') {
        await withTimeout(
          client.close({
            timeoutMs,
            drain: options.drain !== false,
            signal: options.signal,
          }),
          timeoutMs,
          `redis:${connectionName}:close`,
          options.signal,
        );
      } else if (typeof client.quit === 'function') {
        await withTimeout(client.quit(), timeoutMs, `redis:${connectionName}:quit`, options.signal);
      } else {
        client.disconnect?.();
      }
    } catch (caught) {
      error = caught;
      try { client.disconnect?.(); } catch {}
    } finally {
      try { cleanup?.(); } catch {}
      this._listenerCleanup.delete(connectionName);
      this._clients.delete(connectionName);
      this._connectPromises.delete(connectionName);
      this._states.delete(connectionName);
    }

    this._dispatch('redis:connection:closed', {
      connection: connectionName,
      graceful: options.drain !== false,
      error: safeError(error),
    });

    if (error && options.throwOnError === true) throw error;
    return { connection: connectionName, closed: true, error };
  }

  async closeAll(options = {}) {
    if (this._closing) return [];
    this._closing = true;
    const names = this.createdNames();

    try {
      const results = await mapLimit(names, options.concurrency || this.settings.shutdownConcurrency, async (name) => {
        try {
          return await this.close(name, {
            timeoutMs: options.timeoutMs ?? this.settings.shutdownTimeoutMs,
            drain: options.drain !== false,
            signal: options.signal,
          });
        } catch (error) {
          return { connection: name, closed: false, error };
        }
      });
      this._closed = true;
      return results;
    } finally {
      this._closing = false;
    }
  }

  quitAll(options = {}) {
    return this.closeAll({ ...options, drain: true });
  }

  _normalizeNameList(names) {
    const input = Array.isArray(names) ? names : parseList(names, []);
    const source = input.length ? input : [this.settings.defaultConnection];
    const resolved = [];
    const seen = new Set();
    for (const name of source) {
      const connectionName = this._resolveName(name);
      if (seen.has(connectionName)) continue;
      seen.add(connectionName);
      resolved.push(connectionName);
    }
    return resolved;
  }
}

/* -------------------------------------------------------------------------- */
/* Service provider                                                           */
/* -------------------------------------------------------------------------- */

export class RedisServiceProvider {
  static dependencies = ['app'];
  static priority = 1;

  // Registration is intentionally eager but connection creation remains lazy.
  // This guarantees app.redis() and every binding exist after bootstrap without
  // opening any Redis sockets until a connection is resolved or boot warming is enabled.
  static deferred = false;

  static provides = [
    'redis',
    'redis.manager',
    'redis.connection',
    'redis.client',
    'redis.default',
    'redis.publisher',
    'redis.subscriber',
    'redis.cache',
    'redis.settings',
    'redis.config',
    'redis.health',
    'redis.health.all',
    'redis.liveness',
    'redis.liveness.all',
    'redis.readiness',
    'redis.readiness.all',
    'redis.dependency',
    'redis.dependency.all',
    'redis.inspect',
    'redis.metrics',
    'redis.diagnostics',
    'redis.prometheus',
    'redis.doctor',
    'redis.capabilities',
    'redis.pressure',
    'redis.namespace',
    'redis.codec',
    'redis.scripts',
    'redis.functions',
    'redis.streams',
    'redis.enterpriseStreams',
    'redis.primitives',
    'redis.tracking',
    'redis.role',
    'redis.withRole',
    'redis.context',
  ];

  constructor(app) {
    this.app = app;
    this._settings = null;
    this._manager = null;
    this._bridge = null;
    this._bridgeStarted = false;
  }

  register() {
    const config = this.app.resolve('config');
    const logger = resolveLogger(this.app);
    const settings = normalizeRedisSettings(config, this.app, process.env);
    const manager = new RedisManager(this.app, logger, settings);

    this._settings = settings;
    this._manager = manager;

    this._bindCoreServices(manager, settings);
    this._bindPrimitives();
    this._bindHelpers(manager, settings);
    this._tagServices();

    log(logger, 'debug', '[RedisServiceProvider] Redis services registered; connections remain lazy until resolved.');
  }

  _bindCoreServices(manager, settings) {
    const app = this.app;

    app.singleton('redis.manager', () => manager);
    app.singleton('redis.settings', () => manager.config());
    app.singleton('redis.config', () => manager.config());

    // Backward-compatible default client binding.
    app.singleton('redis', () => manager.default());
    app.singleton('redis.client', () => manager.default());
    app.singleton('redis.default', () => manager.default());

    // Named connection factory and conventional aliases.
    app.singleton('redis.connection', () => (name = null) => manager.connection(name));
    app.singleton('redis.publisher', () => manager.publisher());
    app.singleton('redis.subscriber', () => manager.subscriber());
    app.singleton('redis.cache', () => manager.cache());

    // Lifecycle and operations.
    app.singleton('redis.connect', () => (name = null, options = {}) => manager.connect(name, options));
    app.singleton('redis.ready', () => (name = null, options = {}) => manager.ready(name, options));
    app.singleton('redis.readyAll', () => (options = {}) => manager.readyAll(options));
    app.singleton('redis.close', () => (name = null, options = {}) => manager.close(name, options));
    app.singleton('redis.closeAll', () => (options = {}) => manager.closeAll(options));
    app.singleton('redis.reconnect', () => (name = null, options = {}) => manager.reconnect(name, options));

    // Health, diagnostics, and observability.
    app.singleton('redis.health', () => (name = null, options = {}) => manager.health(name, options));
    app.singleton('redis.health.all', () => (options = {}) => manager.healthAll(options));
    app.singleton('redis.liveness', () => (name = null) => manager.liveness(name));
    app.singleton('redis.liveness.all', () => (options = {}) => manager.livenessAll(options));
    app.singleton('redis.readiness', () => (name = null, options = {}) => manager.readiness(name, options));
    app.singleton('redis.readiness.all', () => (options = {}) => manager.readinessAll(options));
    app.singleton('redis.dependency', () => (name = null, options = {}) => manager.dependency(name, options));
    app.singleton('redis.dependency.all', () => (options = {}) => manager.dependencyAll(options));
    app.singleton('redis.inspect', () => (name = null, options = {}) => manager.inspect(name, options));
    app.singleton('redis.metrics', () => (name = null) => manager.metrics(name));
    app.singleton('redis.diagnostics', () => (name = null) => manager.diagnostics(name));
    app.singleton('redis.prometheus', () => (name = null) => manager.prometheus(name));
    app.singleton('redis.doctor', () => (name = null, options = {}) => manager.doctor(name, options));
    app.singleton('redis.capabilities', () => (name = null) => manager.capabilities(name));
    app.singleton('redis.pressure', () => (name = null) => manager.pressure(name));
    app.singleton('redis.snapshot', () => () => manager.snapshot());

    // Fluent feature accessors.
    app.singleton('redis.namespace', () => (prefix, options = {}, name = null) => manager.namespace(prefix, options, name));
    app.singleton('redis.codec', () => (codec = codecs.json(), name = null) => manager.withCodec(codec, name));
    app.singleton('redis.codecs', () => codecs);
    app.singleton('redis.scripts', () => (name = null) => manager.scripts(name));
    app.singleton('redis.functions', () => (name = null) => manager.functions(name));
    app.singleton('redis.streams', () => (name = null) => manager.streams(name));
    app.singleton('redis.enterpriseStreams', () => (name = null) => manager.enterpriseStreams(name));
    app.singleton('redis.primitives', () => (name = null) => manager.primitives(name));
    app.singleton('redis.tracking', () => (name = null, options = {}) => manager.tracking(name, options));
    app.singleton('redis.role', () => (role, name = null, options = {}) => manager.acquireRole(role, name, options));
    app.singleton('redis.withRole', () => (role, handler, name = null, options = {}) => manager.withRole(role, handler, name, options));

    // Shared correlation context.
    app.singleton('redis.context', () => redisContext);
    app.singleton('runRedisContext', () => (context, handler, name = null) => manager.runWithContext(context, handler, name));
    app.singleton('getRedisContext', () => () => redisContext.get());

    // Low-level factories for advanced consumers.
    app.singleton('redis.createClient', () => createClient);
    app.singleton('redis.normalizeOptions', () => normalizeRedisOptions);
    app.singleton('redis.validateOptions', () => validateRedisOptions);
    app.singleton('redis.safeOptions', () => safeRedisOptions);
    app.singleton('redis.runDoctor', () => runRedisDoctor);
    app.singleton('redis.formatDoctorReport', () => formatDoctorReport);
    app.singleton('redis.formatPrometheus', () => formatPrometheus);
    app.singleton('redis.wrapError', () => wrapRedisError);
    app.singleton('redis.deliveryError', () => deliveryError);

    // Explicit connection names are useful to downstream providers.
    app.singleton('redis.connection.names', () => deepFreeze({
      default: settings.defaultConnection,
      subscriber: settings.subscriberConnection,
      publisher: settings.publisherConnection,
      cache: settings.cacheConnection,
    }));
  }

  _bindPrimitives() {
    const app = this.app;
    for (const [name, value] of Object.entries(REDIS_PRIMITIVE_BINDINGS)) {
      if (!app.container?.has?.(name)) app.singleton(name, () => value);
      const namespaced = `redis.${name}`;
      if (!app.container?.has?.(namespaced)) app.singleton(namespaced, () => value);
    }
    if (!app.container?.has?.('RedisManager')) app.singleton('RedisManager', () => RedisManager);
    if (!app.container?.has?.('redis.RedisManager')) app.singleton('redis.RedisManager', () => RedisManager);
    if (!app.container?.has?.('RedisProviderError')) app.singleton('RedisProviderError', () => RedisProviderError);
    if (!app.container?.has?.('RedisProviderConfigurationError')) {
      app.singleton('RedisProviderConfigurationError', () => RedisProviderConfigurationError);
    }
  }

  _bindHelpers(manager, settings) {
    const app = this.app;

    if (typeof app.redis !== 'function') {
      app.redis = (name = null) => manager.connection(name);
    }
    if (typeof app.redisConnection !== 'function') {
      app.redisConnection = (name = null) => manager.connection(name);
    }
    if (typeof app.redisReady !== 'function') {
      app.redisReady = (name = null, options = {}) => manager.ready(name, options);
    }
    if (typeof app.redisHealth !== 'function') {
      app.redisHealth = (name = null, options = {}) => manager.health(name, options);
    }
    if (typeof app.redisNamespace !== 'function') {
      app.redisNamespace = (prefix, options = {}, name = null) => manager.namespace(prefix, options, name);
    }
    if (typeof app.withRedisContext !== 'function') {
      app.withRedisContext = (context, handler, name = null) => manager.runWithContext(context, handler, name);
    }

    // Compatibility profile: development can preserve the historical
    // globalThis.redis helper. Enterprise and production profiles default it off,
    // and an existing process-global value is never overwritten.
    if (settings.exposeGlobal && typeof globalThis.redis !== 'function') {
      Object.defineProperty(globalThis, 'redis', {
        configurable: true,
        enumerable: false,
        writable: false,
        value: app.redis,
      });
    }
  }

  _tagServices() {
    const container = this.app.container;
    if (!container || typeof container.tag !== 'function') return;

    for (const key of RedisServiceProvider.provides) {
      if (container.has?.(key)) container.tag(key, REDIS_SERVICE_TAG);
    }
    for (const key of ['redis.health.all', 'redis.readiness.all', 'redis.dependency.all']) {
      if (container.has?.(key)) container.tag(key, REDIS_HEALTH_TAG);
    }
  }

  async boot(context = {}) {
    const logger = resolveLogger(this.app);
    const events = resolveEvents(this.app);
    const manager = this.app.resolve('redis.manager');
    const settings = manager.settings || this._settings;
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(this.app);

    dispatch(events, 'redis:provider:booting', {
      enabled: settings.enabled,
      profile: settings.profile,
      defaultConnection: settings.defaultConnection,
      eagerConnect: settings.eagerConnect,
      connections: manager.config().connections,
    });

    if (!settings.enabled) {
      log(logger, 'info', '[RedisServiceProvider] Redis is disabled by REDIS_ENABLED=false.');
      dispatch(events, 'redis:provider:disabled', { profile: settings.profile });
      return;
    }

    try {
      let connectResults = [];
      let health = null;

      if (settings.eagerConnect) {
        connectResults = await manager.connectMany(settings.eagerConnections, {
          timeoutMs: settings.readyTimeoutMs,
          concurrency: settings.connectConcurrency,
          throwOnError: false,
        });

        const failed = connectResults.filter((result) => !result.ok);
        if (failed.length) {
          const requiredFailures = failed.filter((result) => settings.requiredConnections.includes(result.connection));
          if (requiredFailures.length) {
            throw new RedisProviderError(
              `Required Redis connection${requiredFailures.length === 1 ? '' : 's'} failed: ${requiredFailures.map((item) => item.connection).join(', ')}.`,
              {
                code: 'REDIS_REQUIRED_CONNECTION_FAILED',
                cause: requiredFailures[0].error,
                details: {
                  failures: requiredFailures.map((item) => ({
                    connection: item.connection,
                    error: safeError(item.error),
                  })),
                },
              },
            );
          }
        }

      }

      if (settings.healthCheckOnBoot) {
        health = await manager.healthAll({
          names: settings.healthConnections,
          connect: true,
          ping: settings.healthPing,
          timeoutMs: settings.healthTimeoutMs,
          concurrency: settings.connectConcurrency,
        });
        if (!health.ok) {
          throw new RedisProviderError('Redis boot health check failed for one or more required connections.', {
            code: 'REDIS_BOOT_HEALTH_FAILED',
            details: health,
          });
        }
      }

      if (startBackground) await this._startEventBridge(logger);

      if (settings.bootSummary) {
        if (settings.eagerConnect) {
          const connected = connectResults.filter((result) => result.ok).map((result) => result.connection);
          log(
            logger,
            'info',
            `[RedisServiceProvider] Ready profile=${settings.profile} `
              + `connections=${connected.join(',') || 'none'} `
              + `required=${settings.requiredConnections.join(',') || 'none'} `
              + `health=${health?.status || (settings.healthCheckOnBoot ? 'unknown' : 'skipped')}.`,
          );
        } else {
          log(
            logger,
            'info',
            `[RedisServiceProvider] Ready in lazy mode profile=${settings.profile}; `
              + `configured=${manager.configuredNames().join(',')}.`,
          );
        }
      }

      dispatch(events, 'redis:provider:ready', {
        profile: settings.profile,
        eagerConnect: settings.eagerConnect,
        health,
        snapshot: manager.snapshot(),
      });
    } catch (error) {
      log(logger, 'error', '[RedisServiceProvider] Redis boot failed:', safeError(error));
      dispatch(events, 'redis:provider:failed', {
        error: safeError(error),
        snapshot: manager.snapshot(),
      });
      if (settings.failFast) throw error;
    }
  }

  async _startEventBridge(logger) {
    if (this._bridgeStarted) return;
    const config = safeResolve(this.app, 'config', null);
    const enabled = parseBool(firstDefined(
      configGet(config, 'events.bridge.redis.enabled', undefined),
      configGet(config, 'app.events.bridge.redis.enabled', undefined),
      envBool('EVENTS_REDIS'),
      false,
    ), false);
    const autoStart = parseBool(firstDefined(
      configGet(config, 'events.bridge.redis.autoStart', undefined),
      configGet(config, 'app.events.bridge.redis.autoStart', undefined),
      true,
    ), true);

    if (!enabled || !autoStart || this._settings?.test) return;
    if (!this.app.container?.has?.('events.bridge.redis')) return;

    try {
      const bridge = this.app.resolve('events.bridge.redis');
      if (!bridge || typeof bridge.start !== 'function') return;
      this._bridge = bridge;
      const result = await bridge.start();
      this._bridgeStarted = result !== false;
    } catch (error) {
      log(logger, 'warn', '[RedisServiceProvider] Redis event bridge did not start:', safeError(error));
      if (this._settings?.failFast && parseBool(configGet(config, 'events.bridge.redis.required', false), false)) throw error;
    }
  }

  async teardown() {
    const logger = resolveLogger(this.app);
    const events = resolveEvents(this.app);
    const manager = this._manager || safeResolve(this.app, 'redis.manager', null);
    if (!manager) return;

    dispatch(events, 'redis:provider:tearing-down', {
      connections: manager.createdNames(),
    });

    try {
      if (this._bridgeStarted && this._bridge && typeof this._bridge.stop === 'function') {
        await withTimeout(
          this._bridge.stop(),
          Math.min(this._settings.shutdownTimeoutMs, 5_000),
          'redis:event-bridge:stop',
        ).catch((error) => {
          log(logger, 'warn', '[RedisServiceProvider] Redis event bridge stop failed:', safeError(error));
        });
      }

      const results = await manager.closeAll({
        timeoutMs: this._settings.shutdownTimeoutMs,
        concurrency: this._settings.shutdownConcurrency,
        drain: true,
      });

      const failures = results.filter((result) => result.error);
      if (failures.length) {
        log(logger, 'warn', '[RedisServiceProvider] Some Redis connections required forced shutdown:',
          failures.map((result) => ({ connection: result.connection, error: safeError(result.error) })));
      }

      dispatch(events, 'redis:provider:closed', {
        results: results.map((result) => ({
          connection: result.connection,
          closed: result.closed,
          error: safeError(result.error),
        })),
      });
    } catch (error) {
      log(logger, 'warn', '[RedisServiceProvider] Redis teardown failed:', safeError(error));
      dispatch(events, 'redis:provider:teardown-failed', { error: safeError(error) });
    } finally {
      this._bridge = null;
      this._bridgeStarted = false;
      if (this._settings?.exposeGlobal && globalThis.redis === this.app.redis) {
        try { delete globalThis.redis; } catch {}
      }
    }
  }
}

export default RedisServiceProvider;
