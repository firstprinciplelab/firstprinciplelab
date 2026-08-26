'use strict';
// src/foundation/providers/WebSocketServiceProvider.js

import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';

import {
  allowsBackgroundAutoStart,
  allowsTransportAutoStart,
  assertTransportStartAllowed,
} from '../lifecycle/InvocationContext.js';
import {
  SocketIOSkin,
  ExpressSkin,
  RedisClusterAdapter,
  RedisPresenceAdapter,
  RedisRtcDirectoryAdapter,
} from '#ws';

import { installWebSocketStudio } from '../../ws/studio/index.js';
/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const COMMAND_TAG = 'console.command';
const DEFAULT_PREFIX = 'rawnode:';
const DEFAULT_READY_TIMEOUT_MS = 15_000;
const DEFAULT_SHUTDOWN_TIMEOUT_MS = 20_000;
const DEFAULT_NODE_ID = `${hostname() || 'rawnode'}:${process.pid || 0}:${randomUUID().slice(0, 8)}`;

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const SENSITIVE_KEY = /(?:secret|password|passwd|token|authorization|cookie|credential|private[_-]?key|api[_-]?key)/i;

const PROFILE_DEFAULTS = Object.freeze({
  compat: Object.freeze({
    profile: 'compat',
  }),

  balanced: Object.freeze({
    profile: 'balanced',
    dynamicNamespaces: true,
    allowNamespaceFromPath: false,
    maxConnections: 100_000,
    maxNamespaces: 1_024,
    middlewareTimeoutMs: 15_000,
    roomManager: {
      observable: true,
      skipClosedSockets: true,
      emitErrors: true,
      maxRooms: 100_000,
      maxSocketsPerRoom: 50_000,
    },
    eventSocket: {
      maxAckCallbacks: 4_096,
      maxBufferMessages: 4_096,
      maxBufferBytes: 4 * 1024 * 1024,
      maxPausedBuffer: 256,
      maxPausedBytes: 2 * 1024 * 1024,
      closeOnBackpressureOverflow: true,
    },
  }),

  production: Object.freeze({
    profile: 'production',
    dynamicNamespaces: false,
    allowNamespaceFromPath: false,
    maxConnections: 100_000,
    maxNamespaces: 256,
    middlewareTimeoutMs: 10_000,
    trustProxy: false,
    roomManager: {
      observable: true,
      skipClosedSockets: true,
      emitErrors: true,
      maxRooms: 50_000,
      maxSocketsPerRoom: 25_000,
    },
    eventSocket: {
      maxAckCallbacks: 2_048,
      maxBufferMessages: 2_048,
      maxBufferBytes: 2 * 1024 * 1024,
      maxPausedBuffer: 128,
      maxPausedBytes: 1024 * 1024,
      closeOnProtocolError: true,
      closeOnBackpressureOverflow: true,
    },
  }),

  strict: Object.freeze({
    profile: 'strict',
    dynamicNamespaces: false,
    allowNamespaceFromPath: false,
    maxConnections: 50_000,
    maxNamespaces: 128,
    middlewareTimeoutMs: 5_000,
    trustProxy: false,
    roomManager: {
      observable: true,
      skipClosedSockets: true,
      emitErrors: true,
      maxRooms: 25_000,
      maxSocketsPerRoom: 10_000,
    },
    eventSocket: {
      maxAckCallbacks: 1_024,
      maxBufferMessages: 1_024,
      maxBufferBytes: 1024 * 1024,
      maxPausedBuffer: 64,
      maxPausedBytes: 512 * 1024,
      closeOnProtocolError: true,
      closeOnBackpressureOverflow: true,
      ackNoListener: true,
    },
  }),
});

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

export class WebSocketProviderError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'WebSocketProviderError';
    this.code = options.code || 'WS_PROVIDER_ERROR';
    this.phase = options.phase || null;
    this.details = options.details || null;
    this.retryable = options.retryable === true;
  }
}

/* -------------------------------------------------------------------------- */
/* Safe object/config helpers                                                 */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function cloneValue(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);

  if (Array.isArray(value)) {
    const out = [];
    seen.set(value, out);
    for (const item of value) out.push(cloneValue(item, seen));
    return out;
  }

  if (value instanceof Set) return new Set(Array.from(value, (item) => cloneValue(item, seen)));
  if (value instanceof Map) return new Map(Array.from(value, ([key, item]) => [key, cloneValue(item, seen)]));
  if (!isPlainObject(value)) return value;

  const out = Object.create(null);
  seen.set(value, out);

  for (const [key, item] of Object.entries(value)) {
    if (!BLOCKED_KEYS.has(key)) out[key] = cloneValue(item, seen);
  }

  return out;
}

function deepMerge(...sources) {
  const out = Object.create(null);

  for (const source of sources) {
    if (!isPlainObject(source)) continue;

    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;

      if (isPlainObject(value)) {
        out[key] = deepMerge(isPlainObject(out[key]) ? out[key] : {}, value);
      } else {
        out[key] = cloneValue(value);
      }
    }
  }

  return out;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;

  // Configuration may intentionally contain live clients, loggers, hooks, or
  // other class instances. Freezing those objects can break EventEmitter and
  // transport internals, so only freeze arrays and plain configuration trees.
  if (!Array.isArray(value) && !isPlainObject(value)) return value;

  seen.add(value);
  for (const item of Object.values(value)) deepFreeze(item, seen);
  return Object.freeze(value);
}

function deepGet(object, path, fallback = undefined) {
  if (!object || !path) return fallback;
  const parts = Array.isArray(path) ? path : String(path).split('.');
  let cursor = object;

  for (const part of parts) {
    if (cursor == null || typeof cursor !== 'object' || BLOCKED_KEYS.has(part)) return fallback;
    cursor = cursor[part];
  }

  return cursor === undefined ? fallback : cursor;
}

function configGet(config, key, fallback = undefined) {
  if (!config) return fallback;

  if (typeof config.get === 'function') {
    try {
      const value = config.get(key, fallback);
      return value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
  }

  return deepGet(config, key, fallback);
}

function safeResolve(app, key, fallback = null) {
  try {
    if (typeof app?.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }

    if (typeof app?.container?.resolve === 'function') {
      const value = app.container.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {
    return fallback;
  }

  return fallback;
}

function safeHas(app, key) {
  try {
    if (typeof app?.has === 'function') return app.has(key);
    if (typeof app?.container?.has === 'function') return app.container.has(key);
  } catch {}
  return false;
}

function bindSingleton(app, key, factory, { replace = false } = {}) {
  if (!replace && safeHas(app, key)) return false;

  if (typeof app?.singleton === 'function') {
    app.singleton(key, factory);
    return true;
  }

  if (typeof app?.container?.singleton === 'function') {
    app.container.singleton(key, factory);
    return true;
  }

  throw new WebSocketProviderError(`Application cannot bind singleton '${key}'.`, {
    code: 'WS_CONTAINER_UNSUPPORTED',
    phase: 'register',
  });
}

function tagBinding(app, key, ...tags) {
  for (const tag of tags.filter(Boolean)) {
    try {
      if (typeof app?.tag === 'function') {
        app.tag(key, tag);
      } else if (typeof app?.container?.tag === 'function') {
        app.container.tag(key, tag);
      }
    } catch {}
  }
}

function envName(name) {
  return String(name || '')
    .trim()
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
}

function wsEnv(key, fallback = undefined, env = process.env) {
  const suffix = envName(key);
  const value = env[`RAWNODE_WS_${suffix}`] ?? env[`WS_${suffix}`];
  return value === undefined ? fallback : value;
}

function envString(key, fallback = undefined, env = process.env) {
  const value = wsEnv(key, undefined, env);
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

function envBool(key, fallback = false, env = process.env) {
  const value = wsEnv(key, undefined, env);
  return value === undefined ? fallback : parseBool(value, fallback);
}

function toInteger(value, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const out = Math.trunc(n);
  if (out < min || out > max) return fallback;
  return out;
}

function envInt(key, fallback, options = {}, env = process.env) {
  const value = wsEnv(key, undefined, env);
  return value === undefined ? fallback : toInteger(value, fallback, options);
}

function parseDurationMs(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));

  const raw = String(value).trim().toLowerCase();
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)?$/.exec(raw);
  if (!match) return fallback;

  const amount = Number(match[1]);
  const unit = match[2] || 'ms';
  const multiplier = unit === 'd'
    ? 86_400_000
    : unit === 'h'
      ? 3_600_000
      : unit === 'm'
        ? 60_000
        : unit === 's'
          ? 1_000
          : 1;

  return Math.max(0, Math.trunc(amount * multiplier));
}

function envDuration(key, fallback, env = process.env) {
  const value = wsEnv(key, undefined, env);
  return value === undefined ? fallback : parseDurationMs(value, fallback);
}

function parseBytes(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));

  const raw = String(value).trim().toLowerCase();
  const match = /^(\d+(?:\.\d+)?)(b|kb|kib|mb|mib|gb|gib)?$/.exec(raw);
  if (!match) return fallback;

  const amount = Number(match[1]);
  const unit = match[2] || 'b';
  const multiplier = unit === 'gb' || unit === 'gib'
    ? 1024 ** 3
    : unit === 'mb' || unit === 'mib'
      ? 1024 ** 2
      : unit === 'kb' || unit === 'kib'
        ? 1024
        : 1;

  return Math.max(0, Math.trunc(amount * multiplier));
}

function envBytes(key, fallback, env = process.env) {
  const value = wsEnv(key, undefined, env);
  return value === undefined ? fallback : parseBytes(value, fallback);
}

function normalizeList(value, fallback = null) {
  if (value === undefined || value === null || value === false || value === '') return fallback;
  if (value === true || value === '*') return value === true ? ['*'] : '*';

  const list = Array.isArray(value) || value instanceof Set
    ? Array.from(value)
    : String(value).split(',');

  const normalized = Array.from(new Set(
    list
      .map((item) => String(item ?? '').trim())
      .filter(Boolean)
  ));

  return normalized.length ? normalized : fallback;
}

function envList(key, fallback = null, env = process.env) {
  const value = wsEnv(key, undefined, env);
  return value === undefined ? fallback : normalizeList(value, fallback);
}

function normalizePath(value, fallback = '/') {
  let path = String(value ?? fallback).trim();
  if (!path) path = fallback;
  if (!path.startsWith('/')) path = `/${path}`;
  path = path.replace(/\/{2,}/g, '/');
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  return path || '/';
}

function normalizePrefix(value, fallback = DEFAULT_PREFIX) {
  let prefix = String(value ?? fallback).trim() || fallback;
  if (!prefix.endsWith(':')) prefix += ':';
  return prefix;
}

function normalizeProfile(value) {
  const profile = String(value || 'compat').trim().toLowerCase();
  if (!(profile in PROFILE_DEFAULTS)) {
    throw new WebSocketProviderError(
      `Unknown WebSocket profile '${profile}'. Expected compat, balanced, production, or strict.`,
      { code: 'WS_PROFILE_INVALID', phase: 'config' }
    );
  }
  return profile;
}

function firstPlainConfig(config) {
  for (const key of ['ws', 'websocket', 'services.websocket', 'services.ws']) {
    const value = configGet(config, key, null);
    if (isPlainObject(value)) return cloneValue(value);
  }
  return Object.create(null);
}

function parseRedisUrl(value) {
  if (!value) return null;

  try {
    const url = new URL(String(value));
    if (url.protocol !== 'redis:' && url.protocol !== 'rediss:') return null;

    const db = url.pathname && url.pathname !== '/'
      ? toInteger(url.pathname.replace(/^\//, ''), 0, { min: 0 })
      : 0;

    return {
      host: url.hostname || '127.0.0.1',
      port: toInteger(url.port, 6379, { min: 1, max: 65_535 }),
      username: url.username ? decodeURIComponent(url.username) : undefined,
      password: url.password ? decodeURIComponent(url.password) : undefined,
      db,
      tls: url.protocol === 'rediss:' ? {} : undefined,
    };
  } catch {
    return null;
  }
}

function resolveRedisRoot(config) {
  const candidates = [
    configGet(config, 'redis.connections.default', null),
    configGet(config, 'redis.default', null),
    configGet(config, 'database.redis', null),
    configGet(config, 'cache.redis', null),
    configGet(config, 'redis', null),
  ];

  for (const candidate of candidates) {
    if (isPlainObject(candidate)) return candidate;
  }

  return Object.create(null);
}

function normalizeRedisOptions(config, raw = {}, env = process.env) {
  const base = resolveRedisRoot(config);
  const merged = deepMerge(base, isPlainObject(raw) ? raw : {});

  const urlValue =
    wsEnv('REDIS_URL', undefined, env) ??
    env.REDIS_URL ??
    merged.url ??
    merged.uri ??
    null;

  const fromUrl = parseRedisUrl(urlValue);

  const host =
    wsEnv('REDIS_HOST', undefined, env) ??
    env.REDIS_HOST ??
    fromUrl?.host ??
    merged.host ??
    '127.0.0.1';

  const port = toInteger(
    wsEnv('REDIS_PORT', undefined, env) ?? env.REDIS_PORT ?? fromUrl?.port ?? merged.port,
    6379,
    { min: 1, max: 65_535 }
  );

  const db = toInteger(
    wsEnv('REDIS_DB', undefined, env) ?? env.REDIS_DB ?? fromUrl?.db ?? merged.db,
    0,
    { min: 0 }
  );

  const username =
    wsEnv('REDIS_USERNAME', undefined, env) ??
    env.REDIS_USERNAME ??
    fromUrl?.username ??
    merged.username ??
    undefined;

  const password =
    wsEnv('REDIS_PASSWORD', undefined, env) ??
    env.REDIS_PASSWORD ??
    fromUrl?.password ??
    merged.password ??
    undefined;

  const tlsEnabled = envBool(
    'REDIS_TLS',
    fromUrl?.tls !== undefined || merged.tls === true || isPlainObject(merged.tls),
    env
  );

  return {
    ...merged,
    host: String(host),
    port,
    db,
    username: username || undefined,
    password: password || undefined,
    tls: tlsEnabled ? (isPlainObject(merged.tls) ? merged.tls : {}) : undefined,
    keepAlive: merged.keepAlive !== false,
    keepAliveDelay: toInteger(merged.keepAliveDelay, 1_000, { min: 0 }),
    noDelay: merged.noDelay !== false,
    maxOfflineQueue: toInteger(merged.maxOfflineQueue, 4_096, { min: 0 }),
  };
}

function redactedClone(value, key = '', seen = new WeakMap()) {
  if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
  if (value == null || typeof value !== 'object') {
    if (SENSITIVE_KEY.test(key) && value !== null && value !== undefined && value !== '') return '[redacted]';
    return value;
  }

  if (seen.has(value)) return '[Circular]';
  seen.set(value, true);

  if (Array.isArray(value)) return value.map((item) => redactedClone(item, key, seen));
  if (value instanceof Set) return Array.from(value, (item) => redactedClone(item, key, seen));
  if (value instanceof Map) return Object.fromEntries(Array.from(value, ([mapKey, item]) => [String(mapKey), redactedClone(item, String(mapKey), seen)]));

  const out = Object.create(null);
  for (const [childKey, item] of Object.entries(value)) {
    out[childKey] = SENSITIVE_KEY.test(childKey) && item !== null && item !== undefined && item !== ''
      ? '[redacted]'
      : redactedClone(item, childKey, seen);
  }
  return out;
}

function unwrapNamespace(payload) {
  if (!payload) return null;
  if (typeof payload.name === 'string' && payload.rooms) return payload;
  return payload.nsp || payload.namespace || payload.ns || null;
}

function unwrapHttpServer(value) {
  if (!value) return null;
  if (typeof value.on === 'function' && typeof value.emit === 'function') return value;
  if (value.server && typeof value.server.on === 'function') return value.server;
  if (value.raw && typeof value.raw.on === 'function') return value.raw;
  if (value.httpServer && typeof value.httpServer.on === 'function') return value.httpServer;
  return null;
}

function unwrapUdpTransport(value) {
  if (!value) return null;
  if (value.socket && typeof value.socket.send === 'function' && typeof value.on === 'function') return value;
  if (typeof value.send === 'function' && typeof value.on === 'function') return value;
  if (value.server && typeof value.server.on === 'function') return value.server;
  return null;
}

function clientReady(client) {
  if (!client) return false;

  try {
    if (typeof client.isReady === 'function') return client.isReady() === true;
  } catch {}

  if (client.isReady === true || client.ready === true || client.connected === true) return true;

  const status = String(
    client.status ??
    client.readyState ??
    client.state ??
    client.connection?.status ??
    ''
  ).toLowerCase();

  return status === 'ready' || status === 'connected' || status === 'open';
}

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, Math.max(0, ms));
  });
}

function withTimeout(promise, timeoutMs, label = 'operation') {
  const ms = toInteger(timeoutMs, 0, { min: 0 });
  if (!ms) return Promise.resolve(promise);

  let timer = null;

  return Promise.race([
    Promise.resolve(promise),
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new WebSocketProviderError(`${label} timed out after ${ms}ms.`, {
          code: 'WS_TIMEOUT',
          phase: label,
          retryable: true,
        }));
      }, ms);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function waitUntil(predicate, options = {}) {
  const timeoutMs = toInteger(options.timeoutMs, DEFAULT_READY_TIMEOUT_MS, { min: 0 });
  const intervalMs = toInteger(options.intervalMs, 25, { min: 1 });
  const startedAt = Date.now();

  while (true) {
    let result = false;
    try { result = await predicate(); } catch {}
    if (result) return true;

    if (timeoutMs > 0 && Date.now() - startedAt >= timeoutMs) {
      throw new WebSocketProviderError(`${options.label || 'WebSocket dependency'} did not become ready within ${timeoutMs}ms.`, {
        code: 'WS_DEPENDENCY_NOT_READY',
        phase: 'boot',
        retryable: true,
      });
    }

    await delay(intervalMs);
  }
}

function safeLog(logger, level, message, meta = undefined) {
  try {
    const fn = logger?.[level] || logger?.log || console[level] || console.log;
    if (meta === undefined) fn.call(logger || console, message);
    else fn.call(logger || console, message, meta);
  } catch {}
}

function normalizeProviderSettings(config, env = process.env) {
  const raw = firstPlainConfig(config);
  const applicationEnv = String(env.APP_ENV || env.NODE_ENV || configGet(config, 'app.env', 'production')).toLowerCase();
  const profile = normalizeProfile(wsEnv('PROFILE', raw.profile || 'compat', env));
  const production = applicationEnv === 'production' || profile === 'production' || profile === 'strict';
  const profileDefaults = PROFILE_DEFAULTS[profile];
  const merged = deepMerge(profileDefaults, raw, { profile });

  const nodeId = String(
    wsEnv('NODE_ID', undefined, env) ??
    env.RAWNODE_NODE_ID ??
    env.NODE_ID ??
    merged.nodeId ??
    DEFAULT_NODE_ID
  );

  const allowedOrigins = envList(
    'ALLOWED_ORIGINS',
    normalizeList(merged.allowedOrigins ?? merged.origins ?? null),
    env
  );

  const deniedOrigins = envList(
    'DENIED_ORIGINS',
    normalizeList(merged.deniedOrigins ?? merged.denyOrigins ?? null),
    env
  );

  const upgradeRaw = isPlainObject(merged.upgradeRateLimit)
    ? merged.upgradeRateLimit
    : { limit: merged.upgradeRateLimit };

  const protocolRaw = isPlainObject(merged.protocolOptions) ? merged.protocolOptions : {};
  const roomRaw = isPlainObject(merged.roomManager) ? merged.roomManager : {};
  const socketRaw = isPlainObject(merged.eventSocket)
    ? merged.eventSocket
    : (isPlainObject(merged.socket) ? merged.socket : {});
  const webrtcRaw = isPlainObject(merged.webrtc) ? merged.webrtc : {};
  const stunRaw = isPlainObject(merged.stun) ? merged.stun : {};

  const engine = deepMerge(merged, {
    profile,
    path: normalizePath(wsEnv('PATH', merged.path ?? merged.basePath ?? merged.socketPath ?? '/', env)),
    basePath: normalizePath(wsEnv('PATH', merged.path ?? merged.basePath ?? merged.socketPath ?? '/', env)),
    allowedOrigins,
    deniedOrigins,
    allowMissingOrigin: envBool('ALLOW_MISSING_ORIGIN', parseBool(merged.allowMissingOrigin, false), env),
    sameOriginOnly: envBool('SAME_ORIGIN_ONLY', parseBool(merged.sameOriginOnly, false), env),
    trustProxy: envBool('TRUST_PROXY', parseBool(merged.trustProxy, false), env),
    compress: envBool('COMPRESS', parseBool(merged.compress, false), env),
    dynamicNamespaces: envBool(
      'DYNAMIC_NAMESPACES',
      parseBool(merged.dynamicNamespaces ?? merged.allowDynamicNamespaces, true),
      env
    ),
    allowNamespaceFromPath: envBool(
      'ALLOW_NAMESPACE_FROM_PATH',
      parseBool(merged.allowNamespaceFromPath, true),
      env
    ),
    namespaceQueryKey: String(wsEnv('NAMESPACE_QUERY_KEY', merged.namespaceQueryKey ?? merged.nspQueryKey ?? 'nsp', env)),
    allowedNamespaces: envList('ALLOWED_NAMESPACES', normalizeList(merged.allowedNamespaces, null), env),
    deniedNamespaces: envList('DENIED_NAMESPACES', normalizeList(merged.deniedNamespaces, null), env),
    maxConnections: envInt('MAX_CONNECTIONS', toInteger(merged.maxConnections, 0, { min: 0 }), { min: 0 }, env),
    maxNamespaces: envInt('MAX_NAMESPACES', toInteger(merged.maxNamespaces, 0, { min: 0 }), { min: 0 }, env),
    middlewareTimeoutMs: envDuration(
      'MIDDLEWARE_TIMEOUT_MS',
      parseDurationMs(merged.middlewareTimeoutMs, 15_000),
      env
    ),
    closeCode: envInt('CLOSE_CODE', toInteger(merged.closeCode, 1001, { min: 1000, max: 4999 }), { min: 1000, max: 4999 }, env),
    closeReason: String(wsEnv('CLOSE_REASON', merged.closeReason || 'Server shutting down', env)),
    observable: envBool('OBSERVABLE', merged.observable !== false, env),
    debug: envBool('DEBUG', parseBool(merged.debug, false), env),
    upgradeRateLimit: {
      ...upgradeRaw,
      limit: envInt(
        'UPGRADE_RATE_LIMIT',
        toInteger(upgradeRaw.limit ?? upgradeRaw.max, 0, { min: 0 }),
        { min: 0 },
        env
      ),
      windowMs: envDuration(
        'UPGRADE_RATE_WINDOW_MS',
        parseDurationMs(upgradeRaw.windowMs, 1_000),
        env
      ),
      maxKeys: envInt(
        'UPGRADE_RATE_MAX_KEYS',
        toInteger(upgradeRaw.maxKeys, 50_000, { min: 1 }),
        { min: 1 },
        env
      ),
    },
    protocolOptions: {
      ...protocolRaw,
      maxPacketBytes: envBytes(
        'MAX_PACKET_BYTES',
        parseBytes(protocolRaw.maxPacketBytes, 10 * 1024 * 1024),
        env
      ),
      maxEventNameBytes: envBytes(
        'MAX_EVENT_NAME_BYTES',
        parseBytes(protocolRaw.maxEventNameBytes, 256),
        env
      ),
      maxAckIdBytes: envBytes(
        'MAX_ACK_ID_BYTES',
        parseBytes(protocolRaw.maxAckIdBytes, 64),
        env
      ),
      allowReservedEvents: envBool(
        'ALLOW_RESERVED_EVENTS',
        protocolRaw.allowReservedEvents !== false,
        env
      ),
    },
    roomManager: {
      ...roomRaw,
      observable: envBool('ROOMS_OBSERVABLE', roomRaw.observable !== false, env),
      skipClosedSockets: envBool('ROOMS_SKIP_CLOSED', roomRaw.skipClosedSockets === true, env),
      emitErrors: envBool('ROOMS_EMIT_ERRORS', roomRaw.emitErrors !== false, env),
      detailedBroadcastResult: envBool('ROOMS_DETAILED_BROADCAST', roomRaw.detailedBroadcastResult === true, env),
      maxRooms: envInt('MAX_ROOMS', toInteger(roomRaw.maxRooms, 0, { min: 0 }), { min: 0 }, env),
      maxSocketsPerRoom: envInt(
        'MAX_SOCKETS_PER_ROOM',
        toInteger(roomRaw.maxSocketsPerRoom, 0, { min: 0 }),
        { min: 0 },
        env
      ),
    },
    eventSocket: {
      ...socketRaw,
      ackTimeoutMs: envDuration('ACK_TIMEOUT_MS', parseDurationMs(socketRaw.ackTimeoutMs, 30_000), env),
      maxAckCallbacks: envInt(
        'MAX_ACK_CALLBACKS',
        toInteger(socketRaw.maxAckCallbacks, 10_000, { min: 1 }),
        { min: 1 },
        env
      ),
      maxPacketBytes: envBytes(
        'SOCKET_MAX_PACKET_BYTES',
        parseBytes(socketRaw.maxPacketBytes, protocolRaw.maxPacketBytes ?? 10 * 1024 * 1024),
        env
      ),
      maxBufferBytes: envBytes(
        'SOCKET_MAX_BUFFER_BYTES',
        parseBytes(socketRaw.maxBufferBytes, 2 * 1024 * 1024),
        env
      ),
      maxBufferMessages: envInt(
        'SOCKET_MAX_BUFFER_MESSAGES',
        toInteger(socketRaw.maxBufferMessages, 4_096, { min: 1 }),
        { min: 1 },
        env
      ),
      maxPausedBuffer: envInt(
        'SOCKET_MAX_PAUSED_MESSAGES',
        toInteger(socketRaw.maxPausedBuffer, 128, { min: 1 }),
        { min: 1 },
        env
      ),
      maxPausedBytes: envBytes(
        'SOCKET_MAX_PAUSED_BYTES',
        parseBytes(socketRaw.maxPausedBytes, 1024 * 1024),
        env
      ),
      maxInboundPerWindow: envInt(
        'SOCKET_MAX_INBOUND_PER_WINDOW',
        toInteger(socketRaw.maxInboundPerWindow, 0, { min: 0 }),
        { min: 0 },
        env
      ),
      inboundWindowMs: envDuration(
        'SOCKET_INBOUND_WINDOW_MS',
        parseDurationMs(socketRaw.inboundWindowMs, 1_000),
        env
      ),
      closeOnProtocolError: envBool(
        'CLOSE_ON_PROTOCOL_ERROR',
        socketRaw.closeOnProtocolError === true,
        env
      ),
      closeOnBackpressureOverflow: envBool(
        'CLOSE_ON_BACKPRESSURE_OVERFLOW',
        socketRaw.closeOnBackpressureOverflow !== false,
        env
      ),
      ackNoListener: envBool('ACK_NO_LISTENER', socketRaw.ackNoListener === true, env),
    },
    recovery: {
      enabled: false,
      ...(isPlainObject(merged.recovery) ? merged.recovery : {}),
      enabled: envBool(
        'RECOVERY_ENABLED',
        parseBool(merged.recovery?.enabled, false),
        env
      ),
    },
    webrtc: {
      ...webrtcRaw,
      enabled: envBool('WEBRTC_ENABLED', webrtcRaw.enabled !== false, env),
      topology: String(wsEnv('WEBRTC_TOPOLOGY', webrtcRaw.topology || 'mesh', env)),
      maxPeersPerRoom: envInt(
        'WEBRTC_MAX_PEERS_PER_ROOM',
        toInteger(webrtcRaw.maxPeersPerRoom ?? webrtcRaw.maxPeers, 64, { min: 1 }),
        { min: 1 },
        env
      ),
    },
    stun: {
      ...stunRaw,
      enabled: envBool('STUN_ENABLED', parseBool(stunRaw.enabled, false), env),
      strict: envBool('STUN_STRICT', stunRaw.strict !== false, env),
      maxPacketBytes: envBytes('STUN_MAX_PACKET_BYTES', parseBytes(stunRaw.maxPacketBytes, 2_048), env),
      allowPrivateAddresses: envBool(
        'STUN_ALLOW_PRIVATE_ADDRESSES',
        stunRaw.allowPrivateAddresses !== false,
        env
      ),
      rateLimit: {
        ...(isPlainObject(stunRaw.rateLimit) ? stunRaw.rateLimit : {}),
        enabled: envBool('STUN_RATE_LIMIT_ENABLED', stunRaw.rateLimit?.enabled !== false, env),
        windowMs: envDuration(
          'STUN_RATE_WINDOW_MS',
          parseDurationMs(stunRaw.rateLimit?.windowMs, 1_000),
          env
        ),
        maxPerWindow: envInt(
          'STUN_RATE_MAX',
          toInteger(stunRaw.rateLimit?.maxPerWindow, 240, { min: 1 }),
          { min: 1 },
          env
        ),
        maxKeys: envInt(
          'STUN_RATE_MAX_KEYS',
          toInteger(stunRaw.rateLimit?.maxKeys, 8_192, { min: 1 }),
          { min: 1 },
          env
        ),
      },
    },
  });

  for (const key of [
    'enabled', 'eager', 'failFast', 'bootSummary', 'cluster', 'presence',
    'rtcDirectory', 'lifecycle', 'observability', 'health', 'diagnostics',
    'events', 'redis', 'nodeId',
  ]) {
    delete engine[key];
  }

  const clusterRaw = isPlainObject(merged.cluster)
    ? merged.cluster
    : (isPlainObject(merged.redis) ? merged.redis : {});

  const clusterRedis = normalizeRedisOptions(
    config,
    isPlainObject(clusterRaw.redis) ? clusterRaw.redis : {},
    env
  );

  const cluster = deepFreeze({
    ...clusterRaw,
    enabled: envBool('CLUSTER_ENABLED', parseBool(clusterRaw.enabled, false), env),
    required: envBool('CLUSTER_REQUIRED', parseBool(clusterRaw.required, false), env),
    prefix: normalizePrefix(wsEnv('CLUSTER_PREFIX', clusterRaw.prefix || DEFAULT_PREFIX, env)),
    nodeId,
    serverId: nodeId,
    redis: clusterRedis,
    channelBase: String(wsEnv('CLUSTER_CHANNEL', clusterRaw.channelBase ?? clusterRaw.channel ?? 'ws:rooms', env)),
    channelPerNamespace: envBool(
      'CLUSTER_CHANNEL_PER_NAMESPACE',
      clusterRaw.channelPerNamespace === true,
      env
    ),
    queueWhenNotReady: envBool(
      'CLUSTER_QUEUE_WHEN_NOT_READY',
      clusterRaw.queueWhenNotReady === true,
      env
    ),
    maxQueueMessages: envInt(
      'CLUSTER_MAX_QUEUE_MESSAGES',
      toInteger(clusterRaw.maxQueueMessages, 4_096, { min: 0 }),
      { min: 0 },
      env
    ),
    maxQueueBytes: envBytes(
      'CLUSTER_MAX_QUEUE_BYTES',
      parseBytes(clusterRaw.maxQueueBytes, 8 * 1024 * 1024),
      env
    ),
    maxClusterPacketBytes: envBytes(
      'CLUSTER_MAX_PACKET_BYTES',
      parseBytes(clusterRaw.maxClusterPacketBytes, 2 * 1024 * 1024),
      env
    ),
    maxDataBytes: envBytes(
      'CLUSTER_MAX_DATA_BYTES',
      parseBytes(clusterRaw.maxDataBytes, 1024 * 1024),
      env
    ),
    maxRoomBytes: envBytes(
      'CLUSTER_MAX_ROOM_BYTES',
      parseBytes(clusterRaw.maxRoomBytes, 512),
      env
    ),
    acceptLegacyPackets: envBool(
      'CLUSTER_ACCEPT_LEGACY_PACKETS',
      clusterRaw.acceptLegacyPackets !== false,
      env
    ),
    clusterSecret: wsEnv('CLUSTER_SECRET', clusterRaw.clusterSecret ?? clusterRaw.secret ?? null, env),
    requireSignedPackets: envBool(
      'CLUSTER_REQUIRE_SIGNED_PACKETS',
      clusterRaw.requireSignedPackets === true,
      env
    ),
    signPackets: envBool('CLUSTER_SIGN_PACKETS', clusterRaw.signPackets !== false, env),
    dedupe: envBool('CLUSTER_DEDUPE', clusterRaw.dedupe !== false, env),
    dedupeTtlMs: envDuration(
      'CLUSTER_DEDUPE_TTL_MS',
      parseDurationMs(clusterRaw.dedupeTtlMs, 30_000),
      env
    ),
    dedupeMax: envInt(
      'CLUSTER_DEDUPE_MAX',
      toInteger(clusterRaw.dedupeMax, 20_000, { min: 1 }),
      { min: 1 },
      env
    ),
    readyTimeoutMs: envDuration(
      'CLUSTER_READY_TIMEOUT_MS',
      parseDurationMs(clusterRaw.readyTimeoutMs, DEFAULT_READY_TIMEOUT_MS),
      env
    ),
    allowRemotePacket: typeof clusterRaw.allowRemotePacket === 'function'
      ? clusterRaw.allowRemotePacket
      : null,
  });

  const presenceRaw = isPlainObject(merged.presence)
    ? merged.presence
    : (isPlainObject(clusterRaw.presence) ? clusterRaw.presence : {});

  const presence = deepFreeze({
    ...presenceRaw,
    enabled: envBool(
      'PRESENCE_ENABLED',
      parseBool(
        typeof clusterRaw.presence === 'boolean' ? clusterRaw.presence : presenceRaw.enabled,
        false
      ),
      env
    ),
    required: envBool('PRESENCE_REQUIRED', parseBool(presenceRaw.required, false), env),
    prefix: normalizePrefix(wsEnv('PRESENCE_PREFIX', presenceRaw.prefix || cluster.prefix, env)),
    nodeId,
    redis: normalizeRedisOptions(
      config,
      isPlainObject(presenceRaw.redis) ? presenceRaw.redis : clusterRedis,
      env
    ),
    heartbeatMs: envDuration(
      'PRESENCE_HEARTBEAT_MS',
      parseDurationMs(presenceRaw.heartbeatMs, 10_000),
      env
    ),
    nodeTtlMs: envDuration(
      'PRESENCE_NODE_TTL_MS',
      parseDurationMs(presenceRaw.nodeTtlMs, 30_000),
      env
    ),
    cleanupIntervalMs: envDuration(
      'PRESENCE_CLEANUP_INTERVAL_MS',
      parseDurationMs(presenceRaw.cleanupIntervalMs, 30_000),
      env
    ),
    publishEvents: envBool(
      'PRESENCE_PUBLISH_EVENTS',
      presenceRaw.publishEvents !== false,
      env
    ),
    meta: typeof presenceRaw.meta === 'function' ? presenceRaw.meta : null,
  });

  const rtcRaw = isPlainObject(merged.rtcDirectory)
    ? merged.rtcDirectory
    : (
        isPlainObject(webrtcRaw.directory)
          ? webrtcRaw.directory
          : (isPlainObject(clusterRaw.rtcDirectory) ? clusterRaw.rtcDirectory : {})
      );

  const rtcDirectory = deepFreeze({
    ...rtcRaw,
    enabled: envBool(
      'RTC_DIRECTORY_ENABLED',
      parseBool(
        typeof clusterRaw.rtcDirectory === 'boolean'
          ? clusterRaw.rtcDirectory
          : rtcRaw.enabled,
        false
      ),
      env
    ),
    required: envBool('RTC_DIRECTORY_REQUIRED', parseBool(rtcRaw.required, false), env),
    prefix: normalizePrefix(wsEnv('RTC_DIRECTORY_PREFIX', rtcRaw.prefix || cluster.prefix, env)),
    nodeId,
    redis: normalizeRedisOptions(
      config,
      isPlainObject(rtcRaw.redis) ? rtcRaw.redis : clusterRedis,
      env
    ),
    heartbeatMs: envDuration(
      'RTC_DIRECTORY_HEARTBEAT_MS',
      parseDurationMs(rtcRaw.heartbeatMs, 10_000),
      env
    ),
    nodeTtlMs: envDuration(
      'RTC_DIRECTORY_NODE_TTL_MS',
      parseDurationMs(rtcRaw.nodeTtlMs, 30_000),
      env
    ),
    peerTtlMs: envDuration(
      'RTC_DIRECTORY_PEER_TTL_MS',
      parseDurationMs(rtcRaw.peerTtlMs, 120_000),
      env
    ),
    cleanupIntervalMs: envDuration(
      'RTC_DIRECTORY_CLEANUP_INTERVAL_MS',
      parseDurationMs(rtcRaw.cleanupIntervalMs, 30_000),
      env
    ),
    publishEvents: envBool(
      'RTC_DIRECTORY_PUBLISH_EVENTS',
      rtcRaw.publishEvents !== false,
      env
    ),
    emitDirectErrors: envBool(
      'RTC_DIRECTORY_EMIT_DIRECT_ERRORS',
      rtcRaw.emitDirectErrors === true,
      env
    ),
  });

  const lifecycleRaw = isPlainObject(merged.lifecycle) ? merged.lifecycle : {};
  const observabilityRaw = isPlainObject(merged.observability) ? merged.observability : {};
  const eventsRaw = isPlainObject(merged.events) ? merged.events : {};
  const diagnosticsRaw = isPlainObject(merged.diagnostics) ? merged.diagnostics : {};
  const healthRaw = isPlainObject(merged.health) ? merged.health : {};

  const lifecycle = deepFreeze({
    autoAttachHttp: envBool(
      'AUTO_ATTACH_HTTP',
      lifecycleRaw.autoAttachHttp !== false,
      env
    ),
    autoAttachStunUdp: envBool(
      'STUN_AUTO_ATTACH_UDP',
      parseBool(lifecycleRaw.autoAttachStunUdp ?? stunRaw.autoAttachUdp, false),
      env
    ),
    stunListen: envBool(
      'STUN_LISTEN',
      parseBool(lifecycleRaw.stunListen ?? stunRaw.listen, false),
      env
    ),
    stunHost: String(wsEnv('STUN_HOST', lifecycleRaw.stunHost ?? stunRaw.host ?? '0.0.0.0', env)),
    stunPort: envInt(
      'STUN_PORT',
      toInteger(lifecycleRaw.stunPort ?? stunRaw.port, 3_478, { min: 1, max: 65_535 }),
      { min: 1, max: 65_535 },
      env
    ),
    waitForDependencies: envBool(
      'WAIT_FOR_DEPENDENCIES',
      parseBool(lifecycleRaw.waitForDependencies, production),
      env
    ),
    readyTimeoutMs: envDuration(
      'READY_TIMEOUT_MS',
      parseDurationMs(lifecycleRaw.readyTimeoutMs, DEFAULT_READY_TIMEOUT_MS),
      env
    ),
    shutdownTimeoutMs: envDuration(
      'SHUTDOWN_TIMEOUT_MS',
      parseDurationMs(lifecycleRaw.shutdownTimeoutMs, DEFAULT_SHUTDOWN_TIMEOUT_MS),
      env
    ),
    closeCode: envInt(
      'SHUTDOWN_CLOSE_CODE',
      toInteger(lifecycleRaw.closeCode ?? engine.closeCode, 1001, { min: 1000, max: 4999 }),
      { min: 1000, max: 4999 },
      env
    ),
    closeReason: String(wsEnv(
      'SHUTDOWN_CLOSE_REASON',
      lifecycleRaw.closeReason ?? engine.closeReason ?? 'Server shutting down',
      env
    )),
  });

  const observability = deepFreeze({
    enabled: envBool('OBSERVABILITY', observabilityRaw.enabled !== false, env),
    metrics: envBool('METRICS', observabilityRaw.metrics !== false, env),
    health: envBool('HEALTH', observabilityRaw.health !== false, env),
    redact: envBool('REDACT_DIAGNOSTICS', observabilityRaw.redact !== false, env),
    bootSummary: envBool(
      'BOOT_SUMMARY',
      parseBool(merged.bootSummary ?? observabilityRaw.bootSummary, true),
      env
    ),
    captureInboundEvents: envBool(
      'CAPTURE_INBOUND_EVENTS',
      parseBool(observabilityRaw.captureInboundEvents, false),
      env
    ),
    capturePayloads: envBool(
      'CAPTURE_PAYLOADS',
      parseBool(observabilityRaw.capturePayloads, false),
      env
    ),
    metricsPrefix: String(wsEnv('METRICS_PREFIX', observabilityRaw.metricsPrefix || 'rawnode_ws_provider', env)),
  });

  const events = deepFreeze({
    enabled: envBool('EVENTS', eventsRaw.enabled !== false, env),
    lifecycle: envBool('EVENTS_LIFECYCLE', eventsRaw.lifecycle !== false, env),
    connections: envBool('EVENTS_CONNECTIONS', eventsRaw.connections !== false, env),
    inbound: envBool('EVENTS_INBOUND', parseBool(eventsRaw.inbound, false), env),
    errors: envBool('EVENTS_ERRORS', eventsRaw.errors !== false, env),
  });

  const diagnostics = deepFreeze({
    enabled: envBool('DIAGNOSTICS', diagnosticsRaw.enabled !== false, env),
    registerCommands: envBool(
      'REGISTER_COMMANDS',
      diagnosticsRaw.registerCommands !== false,
      env
    ),
    autoRegisterRoutes: envBool(
      'DIAGNOSTIC_ROUTES',
      parseBool(diagnosticsRaw.autoRegisterRoutes ?? diagnosticsRaw.routes?.enabled, false),
      env
    ),
    healthPath: String(wsEnv('HEALTH_PATH', diagnosticsRaw.healthPath ?? diagnosticsRaw.routes?.healthPath ?? '/internal/ws/health', env)),
    metricsPath: String(wsEnv('METRICS_PATH', diagnosticsRaw.metricsPath ?? diagnosticsRaw.routes?.metricsPath ?? '/internal/ws/metrics', env)),
    middleware: diagnosticsRaw.middleware ?? diagnosticsRaw.routes?.middleware ?? null,
  });

  const health = deepFreeze({
    critical: envBool('HEALTH_CRITICAL', parseBool(healthRaw.critical, false), env),
    dependencyCritical: envBool(
      'DEPENDENCY_HEALTH_CRITICAL',
      parseBool(healthRaw.dependencyCritical, false),
      env
    ),
  });

  const settings = {
    enabled: envBool('ENABLED', merged.enabled !== false, env),
    eager: envBool('EAGER', parseBool(merged.eager, false), env),
    failFast: envBool('FAIL_FAST', parseBool(merged.failFast, production && profile !== 'compat'), env),
    env: applicationEnv,
    production,
    profile,
    nodeId,
    engine: deepFreeze(engine),
    cluster,
    presence,
    rtcDirectory,
    lifecycle,
    observability,
    events,
    diagnostics,
    health,
  };

  return deepFreeze(settings);
}

function validateProviderSettings(settings) {
  const errors = [];
  const warnings = [];
  const add = (target, code, message) => target.push({ code, message });

  if (!settings.enabled) {
    add(warnings, 'WS_DISABLED', 'WebSocket transport is disabled. Bindings remain available but automatic attachment is skipped.');
    return { ok: true, errors, warnings };
  }

  if (!settings.engine.path.startsWith('/')) {
    add(errors, 'WS_PATH_INVALID', 'WebSocket path must start with /.');
  }

  if (settings.profile === 'strict' && settings.engine.dynamicNamespaces) {
    add(errors, 'WS_STRICT_DYNAMIC_NAMESPACES', 'Strict profile cannot enable dynamic namespaces.');
  }

  if (settings.engine.middlewareTimeoutMs <= 0) {
    add(errors, 'WS_MIDDLEWARE_TIMEOUT_INVALID', 'middlewareTimeoutMs must be greater than zero.');
  }

  if (settings.engine.protocolOptions.maxPacketBytes <= 0) {
    add(errors, 'WS_MAX_PACKET_INVALID', 'protocolOptions.maxPacketBytes must be greater than zero.');
  }

  if (settings.cluster.requireSignedPackets && !settings.cluster.clusterSecret) {
    add(errors, 'WS_CLUSTER_SECRET_REQUIRED', 'Signed cluster packets are required but WS_CLUSTER_SECRET is missing.');
  }

  if (
    settings.cluster.clusterSecret &&
    Buffer.byteLength(String(settings.cluster.clusterSecret)) < 32
  ) {
    add(
      settings.production ? errors : warnings,
      'WS_CLUSTER_SECRET_WEAK',
      'WS_CLUSTER_SECRET should contain at least 32 bytes of high-entropy material.'
    );
  }

  if (settings.presence.heartbeatMs >= settings.presence.nodeTtlMs) {
    add(errors, 'WS_PRESENCE_TTL_INVALID', 'Presence nodeTtlMs must be greater than heartbeatMs.');
  }

  if (settings.rtcDirectory.heartbeatMs >= settings.rtcDirectory.nodeTtlMs) {
    add(errors, 'WS_RTC_DIRECTORY_TTL_INVALID', 'RTC directory nodeTtlMs must be greater than heartbeatMs.');
  }

  if (settings.rtcDirectory.enabled && settings.engine.webrtc?.enabled === false) {
    add(warnings, 'WS_RTC_DIRECTORY_WITHOUT_WEBRTC', 'RTC directory is enabled while WebRTC signaling is disabled.');
  }

  if (settings.lifecycle.stunListen && settings.engine.stun?.enabled !== true) {
    add(warnings, 'WS_STUN_LISTEN_DISABLED', 'WS_STUN_LISTEN is enabled but STUN itself is disabled.');
  }

  if (settings.production) {
    if (
      settings.engine.allowedOrigins == null &&
      settings.engine.sameOriginOnly !== true
    ) {
      add(
        settings.profile === 'strict' ? errors : warnings,
        'WS_ORIGIN_POLICY_OPEN',
        'Production WebSocket origin policy is open. Configure WS_ALLOWED_ORIGINS or WS_SAME_ORIGIN_ONLY=true.'
      );
    }

    const origins = settings.engine.allowedOrigins;
    if (origins === '*' || (Array.isArray(origins) && origins.includes('*'))) {
      add(
        settings.profile === 'strict' ? errors : warnings,
        'WS_ORIGIN_WILDCARD',
        'Wildcard WebSocket origins are not recommended in production.'
      );
    }

    if (settings.engine.dynamicNamespaces) {
      add(warnings, 'WS_DYNAMIC_NAMESPACES_PRODUCTION', 'Dynamic namespaces are enabled in production.');
    }

    if (settings.engine.allowNamespaceFromPath) {
      add(warnings, 'WS_NAMESPACE_FROM_PATH_PRODUCTION', 'Namespace discovery from URL paths is enabled in production.');
    }

    if (settings.engine.maxConnections === 0) {
      add(warnings, 'WS_CONNECTIONS_UNBOUNDED', 'WebSocket maxConnections is unlimited in production.');
    }

    if (settings.engine.upgradeRateLimit.limit === 0) {
      add(warnings, 'WS_UPGRADE_RATE_UNBOUNDED', 'Upgrade rate limiting is disabled in production.');
    }

    if (settings.engine.eventSocket.maxInboundPerWindow === 0) {
      add(warnings, 'WS_EVENT_RATE_UNBOUNDED', 'Per-socket inbound event rate limiting is disabled in production.');
    }

    if (settings.cluster.enabled && !settings.cluster.requireSignedPackets) {
      add(warnings, 'WS_CLUSTER_UNSIGNED', 'Cluster fanout is enabled without requiring signed packets.');
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

/* -------------------------------------------------------------------------- */
/* Redis plugin bridges                                                       */
/* -------------------------------------------------------------------------- */

class RedisRoomsPlugin {
  constructor(redisOptions, options = {}, logger = console) {
    this.name = 'rawnode:ws:redis-rooms';
    this.redisOptions = redisOptions || {};
    this.options = options || {};
    this.logger = logger || console;
    this.adapters = new Map();
    this.closed = false;
  }

  register(io) {
    this.io = io;
    if (io?._namespaces && typeof io._namespaces.values === 'function') {
      for (const namespace of io._namespaces.values()) this.ensure(namespace);
    }
    io.clusterRooms = this;
    return this;
  }

  onNamespace(payload) {
    this.ensure(unwrapNamespace(payload));
  }

  ensure(namespace) {
    if (this.closed || !namespace || typeof namespace.name !== 'string') return null;

    const name = namespace.name;
    let adapter = this.adapters.get(name);

    if (!adapter) {
      adapter = new RedisClusterAdapter(this.redisOptions, this.options.prefix, {
        ...this.options,
        namespace: name,
        serverId: this.options.nodeId || this.options.serverId,
        nodeId: this.options.nodeId,
        logger: this.logger,
        protocolOptions: {
          ...(this.options.protocolOptions || {}),
          maxClusterPacketBytes: this.options.maxClusterPacketBytes,
        },
      });

      this.adapters.set(name, adapter);
    }

    namespace.rooms = adapter;
    namespace.cluster = adapter;
    return adapter;
  }

  async ready(options = {}) {
    if (!this.adapters.size) return true;

    await waitUntil(
      () => Array.from(this.adapters.values()).every((adapter) => adapter?.ready === true),
      {
        timeoutMs: options.timeoutMs ?? this.options.readyTimeoutMs,
        label: 'Redis WebSocket room adapters',
      }
    );

    return true;
  }

  snapshot() {
    const namespaces = Object.create(null);
    for (const [name, adapter] of this.adapters) namespaces[name] = adapter?.snapshot?.() || null;
    return { closed: this.closed, namespaces };
  }

  metrics() {
    const namespaces = Object.create(null);
    for (const [name, adapter] of this.adapters) namespaces[name] = adapter?.metrics?.() || null;
    return { namespaces };
  }

  health() {
    const namespaces = Object.create(null);
    let ok = true;

    for (const [name, adapter] of this.adapters) {
      const value = adapter?.health?.() || { ok: adapter?.ready === true, ready: adapter?.ready === true };
      namespaces[name] = value;
      if (value?.ok === false || value?.ready === false) ok = false;
    }

    return {
      ok: !this.closed && ok,
      ready: !this.closed && ok,
      closed: this.closed,
      namespaces,
    };
  }

  close() {
    if (this.closed) return;
    this.closed = true;

    for (const adapter of this.adapters.values()) {
      try { adapter?.close?.(); } catch (error) {
        safeLog(this.logger, 'warn', '[WebSocketServiceProvider] Redis room adapter close failed.', {
          message: error?.message || String(error),
        });
      }
    }

    this.adapters.clear();
  }
}

class PresencePluginBridge {
  constructor(adapter) {
    this.name = 'rawnode:ws:presence-bridge';
    this.adapter = adapter;
  }

  register(io) {
    this.adapter.register(io);
    return this;
  }

  onNamespace(payload) {
    const namespace = unwrapNamespace(payload);
    if (namespace) return this.adapter.onNamespace(namespace);
  }

  onSocket(payload) {
    return this.adapter.onSocket(payload);
  }

  onDisconnect(payload) {
    return this.adapter.onDisconnect(payload);
  }

  close() {
    return this.adapter.close();
  }
}

class RtcDirectoryPluginBridge {
  constructor(adapter) {
    this.name = 'rawnode:ws:rtc-directory-bridge';
    this.adapter = adapter;
  }

  register(io) {
    return this.adapter.register(io);
  }

  close() {
    return this.adapter.close();
  }
}

/* -------------------------------------------------------------------------- */
/* Runtime manager                                                            */
/* -------------------------------------------------------------------------- */

export class WebSocketRuntimeManager extends EventEmitter {
  constructor(app, settings) {
    super();

    this.app = app;
    this.settings = settings;
    this.logger = safeResolve(app, 'logger', console) || console;

    this.state = 'registered';
    this.createdAt = Date.now();
    this.readyAt = 0;
    this.closedAt = 0;

    this._engine = null;
    this._engineGeneration = 0;
    this._clusterPlugin = null;
    this._presence = null;
    this._presenceBridge = null;
    this._rtcDirectory = null;
    this._rtcDirectoryBridge = null;

    this._attachedServers = new Set();
    this._stunTransports = new Set();
    this._routers = new Set();
    this._disposers = [];

    this._bootPromise = null;
    this._closePromise = null;
    this._healthRegistered = false;
    this._diagnosticRoutesRegistered = false;
    this._lastError = null;
    this._lastDoctor = null;

    this.stats = {
      enginesCreated: 0,
      boots: 0,
      bootFailures: 0,
      attachments: 0,
      detaches: 0,
      stunAttachments: 0,
      routersCreated: 0,
      connectionOpens: 0,
      connectionCloses: 0,
      inboundEvents: 0,
      errors: 0,
      quiesces: 0,
      closes: 0,
    };

    this.setMaxListeners(0);
  }

  get enabled() {
    return this.settings.enabled;
  }

  get io() {
    return this.engine();
  }

  /**
   * Return the current provider-owned engine without constructing it.
   * Route compilers, doctors and other passive integrations must use this
   * method instead of engine() when they only need to inspect lifecycle state.
   */
  peekEngine() {
    return this._engine;
  }

  currentEngine() {
    return this._engine;
  }

  engineGeneration() {
    return this._engineGeneration;
  }

  engine() {
    if (this._engine) return this._engine;

    if (this.state === 'closed') {
      throw new WebSocketProviderError('WebSocket runtime is closed.', {
        code: 'WS_RUNTIME_CLOSED',
        phase: 'resolve',
      });
    }

    const engineOptions = cloneValue(this.settings.engine);
    engineOptions.logger = engineOptions.logger || this.logger;
    engineOptions.observable = this.settings.observability.enabled && engineOptions.observable !== false;

    let rtcDirectory = null;

    try {
      if (this.settings.rtcDirectory.enabled) {
        rtcDirectory = new RedisRtcDirectoryAdapter(this.settings.rtcDirectory.redis, {
          ...this.settings.rtcDirectory,
          prefix: this.settings.rtcDirectory.prefix,
          nodeId: this.settings.rtcDirectory.nodeId,
          heartbeatMs: this.settings.rtcDirectory.heartbeatMs,
          nodeTtlMs: this.settings.rtcDirectory.nodeTtlMs,
          peerTtlMs: this.settings.rtcDirectory.peerTtlMs,
          cleanupIntervalMs: this.settings.rtcDirectory.cleanupIntervalMs,
          publishEvents: this.settings.rtcDirectory.publishEvents,
          emitDirectErrors: this.settings.rtcDirectory.emitDirectErrors,
          logger: this.logger,
        });

        engineOptions.webrtc = {
          ...(engineOptions.webrtc || {}),
          serverId: this.settings.nodeId,
          directory: rtcDirectory,
        };
      }

      const io = new SocketIOSkin(null, engineOptions);

      this._engine = io;
      this._engineGeneration++;
      this._rtcDirectory = rtcDirectory;
      this.stats.enginesCreated++;

      if (this.settings.cluster.enabled) {
        const clusterPlugin = new RedisRoomsPlugin(
          this.settings.cluster.redis,
          {
            ...this.settings.cluster,
            roomOptions: {
              ...(engineOptions.roomManager || {}),
              ...(this.settings.cluster.roomOptions || {}),
            },
            protocolOptions: {
              ...(engineOptions.protocolOptions || {}),
              ...(this.settings.cluster.protocolOptions || {}),
              maxClusterPacketBytes: this.settings.cluster.maxClusterPacketBytes,
            },
          },
          this.logger
        );

        this._clusterPlugin = clusterPlugin;
        io.io.usePlugin(clusterPlugin);
        io.cluster = clusterPlugin;
      }

      if (this.settings.presence.enabled) {
        const presence = new RedisPresenceAdapter(this.settings.presence.redis, {
          ...this.settings.presence,
          prefix: this.settings.presence.prefix,
          nodeId: this.settings.presence.nodeId,
          heartbeatMs: this.settings.presence.heartbeatMs,
          nodeTtlMs: this.settings.presence.nodeTtlMs,
          cleanupIntervalMs: this.settings.presence.cleanupIntervalMs,
          publishEvents: this.settings.presence.publishEvents,
          meta: this.settings.presence.meta,
          logger: this.logger,
        });

        const bridge = new PresencePluginBridge(presence);
        this._presence = presence;
        this._presenceBridge = bridge;
        io.io.usePlugin(bridge);
        io.presence = presence;
      }

      if (rtcDirectory) {
        const bridge = new RtcDirectoryPluginBridge(rtcDirectory);
        this._rtcDirectoryBridge = bridge;
        io.io.usePlugin(bridge);

        io.rtcDirectory = rtcDirectory;
        io.io.rtcDirectory = rtcDirectory;
        io.io.rtcAdapter = rtcDirectory;

        if (io.signaling?.options) io.signaling.options.directory = rtcDirectory;
      }

      this._wireEngineEvents(io);
      const lifecycle = Object.freeze({
        source: 'WebSocketRuntimeManager.engine',
        generation: this._engineGeneration,
        managerGeneration: this._engineGeneration,
        nodeId: this.settings.nodeId,
        createdAt: Date.now(),
      });
      this._dispatch('ws:engine:created', io, lifecycle);

      // Existing listeners that accept only the engine remain compatible. New
      // passive integrations receive lifecycle metadata as the second argument.
      this.emit('created', io, lifecycle);

      return io;
    } catch (error) {
      try { rtcDirectory?.close?.(); } catch {}
      this._engine = null;
      this._rtcDirectory = null;
      this._recordError(error, 'create');
      throw new WebSocketProviderError('Failed to create RawNode WebSocket runtime.', {
        code: 'WS_ENGINE_CREATE_FAILED',
        phase: 'create',
        cause: error,
      });
    }
  }

  async boot(context = {}) {
    if (this._bootPromise) return this._bootPromise;

    this._bootPromise = this._boot(context);
    return this._bootPromise;
  }

  async _boot(context = {}) {
    const transportAutoStart = context.startTransports ?? allowsTransportAutoStart(this.app);
    const backgroundAutoStart = context.startBackground ?? allowsBackgroundAutoStart(this.app);
    if (this.state === 'closed') {
      throw new WebSocketProviderError('Cannot boot a closed WebSocket runtime.', {
        code: 'WS_RUNTIME_CLOSED',
        phase: 'boot',
      });
    }

    this.state = 'booting';
    this.stats.boots++;

    const doctor = this.doctor({ includeRuntime: false });
    this._lastDoctor = doctor;

    for (const warning of doctor.warnings) {
      safeLog(this.logger, 'warn', `[WebSocketServiceProvider] ${warning.message}`);
    }

    if (doctor.errors.length) {
      const error = new WebSocketProviderError(
        `Invalid WebSocket configuration:\n- ${doctor.errors.map((item) => item.message).join('\n- ')}`,
        {
          code: 'WS_CONFIG_INVALID',
          phase: 'boot',
          details: doctor.errors,
        }
      );

      this.stats.bootFailures++;
      this._recordError(error, 'config');

      if (this.settings.failFast) {
        this.state = 'failed';
        throw error;
      }

      this.state = 'degraded';
    }

    this._registerHealthChecks();
    if (backgroundAutoStart) this._listenForHttpServer();

    if (!this.settings.enabled) {
      this.state = 'disabled';
      this.readyAt = Date.now();
      this._dispatch('ws:provider:booted', { enabled: false, state: this.state });
      this._logBootSummary();
      return this;
    }

    try {
      const mustCreate = backgroundAutoStart && (
        this.settings.eager ||
        this.settings.cluster.enabled ||
        this.settings.presence.enabled ||
        this.settings.rtcDirectory.enabled ||
        this.settings.lifecycle.stunListen ||
        this.settings.lifecycle.autoAttachStunUdp ||
        this._existingHttpServer() !== null
      );

      if (mustCreate) this.engine();

      if (transportAutoStart && this.settings.lifecycle.autoAttachHttp) {
        const server = this._existingHttpServer();
        if (server) this.attach(server);
      }

      if (this.settings.engine.stun?.enabled === true) {
        if (transportAutoStart && this.settings.lifecycle.stunListen) {
          assertTransportStartAllowed(this.app, 'websocket.stun.listen', { automatic: true });
          this.engine().stun.listen(
            this.settings.lifecycle.stunPort,
            this.settings.lifecycle.stunHost,
            this.settings.engine.stun
          );
        } else if (transportAutoStart && this.settings.lifecycle.autoAttachStunUdp) {
          const udp = unwrapUdpTransport(safeResolve(this.app, 'udp.server', null));
          if (udp) this.attachStun(udp);
        }
      }

      if (
        this.settings.diagnostics.enabled &&
        this.settings.diagnostics.autoRegisterRoutes
      ) {
        this._registerDiagnosticRoutes();
      }

      if (this.settings.lifecycle.waitForDependencies) {
        await this._waitForRequiredDependencies();
      }

      if (this.state !== 'degraded') this.state = 'ready';
      this.readyAt = Date.now();

      this._dispatch('ws:provider:booted', {
        enabled: true,
        state: this.state,
        profile: this.settings.profile,
        nodeId: this.settings.nodeId,
      });

      this.emit('ready', this.health());
      this._logBootSummary();
      return this;
    } catch (error) {
      this.stats.bootFailures++;
      this._recordError(error, 'boot');

      if (this.settings.failFast) {
        this.state = 'failed';
        throw error;
      }

      this.state = 'degraded';
      safeLog(this.logger, 'error', '[WebSocketServiceProvider] boot degraded.', {
        message: error?.message || String(error),
      });
      this._logBootSummary();
      return this;
    }
  }

  async ready(options = {}) {
    await this.boot();

    if (this.state === 'ready' || this.state === 'disabled') return this;
    if (this.state === 'degraded' && options.allowDegraded === true) return this;

    throw new WebSocketProviderError(`WebSocket runtime is not ready (state: ${this.state}).`, {
      code: 'WS_NOT_READY',
      phase: 'ready',
      details: this.health(),
    });
  }

  attach(server, options = {}) {
    const rawServer = unwrapHttpServer(server);
    if (!rawServer) {
      throw new WebSocketProviderError('ws.attach(server) requires a Node.js HTTP/HTTPS server or HttpServerManager.', {
        code: 'WS_ATTACH_BAD_SERVER',
        phase: 'attach',
      });
    }

    const io = this.engine();

    if (!this.settings.enabled && options.force !== true) return io;
    if (this._attachedServers.has(rawServer)) return io;

    io.attach(rawServer, options);
    this._attachedServers.add(rawServer);
    this.stats.attachments++;

    this._dispatch('ws:server:attached', {
      nodeId: this.settings.nodeId,
      attachedServers: this._attachedServers.size,
    });

    this.emit('attach', rawServer);
    return io;
  }

  detach(server = null) {
    if (!this._engine) return false;

    if (server) {
      const rawServer = unwrapHttpServer(server);
      if (!rawServer) return false;
      this._engine.detach(rawServer);
      this._attachedServers.delete(rawServer);
      this.stats.detaches++;
      return true;
    }

    this._engine.detach();
    this.stats.detaches += this._attachedServers.size;
    this._attachedServers.clear();
    return true;
  }

  createRouter(httpServer, options = {}) {
    const rawServer = httpServer ? unwrapHttpServer(httpServer) : null;
    if (httpServer && !rawServer) {
      throw new WebSocketProviderError('ws.router(server) received an unsupported HTTP server.', {
        code: 'WS_ROUTER_BAD_SERVER',
        phase: 'router',
      });
    }

    const base = this.settings.engine;
    const routerOptions = deepMerge({
      path: base.path,
      allowedOrigins: base.allowedOrigins,
      deniedOrigins: base.deniedOrigins,
      allowMissingOrigin: base.allowMissingOrigin,
      sameOriginOnly: base.sameOriginOnly,
      trustProxy: base.trustProxy,
      compress: base.compress,
      maxConnections: base.maxConnections,
      middlewareTimeoutMs: base.middlewareTimeoutMs,
      protocolOptions: base.protocolOptions,
      roomManager: base.roomManager,
      eventSocket: base.eventSocket,
      observable: base.observable,
      debug: base.debug,
      logger: this.logger,
    }, options);

    const router = new ExpressSkin(rawServer, routerOptions);
    this._routers.add(router);
    this.stats.routersCreated++;
    return router;
  }

  attachStun(udpTransport) {
    const transport = unwrapUdpTransport(udpTransport);
    if (!transport) {
      throw new WebSocketProviderError('ws.attachStun(transport) requires a RawNode UDP server or dgram socket.', {
        code: 'WS_STUN_BAD_TRANSPORT',
        phase: 'stun:attach',
      });
    }

    const io = this.engine();
    if (this.settings.engine.stun?.enabled !== true) return io;
    if (this._stunTransports.has(transport)) return io;

    io.attachStun(transport);
    this._stunTransports.add(transport);
    this.stats.stunAttachments++;
    return io;
  }

  detachStun(udpTransport = null) {
    if (!this._engine) return false;

    if (udpTransport) {
      const transport = unwrapUdpTransport(udpTransport);
      if (!transport) return false;
      this._engine.detachStun(transport);
      this._stunTransports.delete(transport);
      return true;
    }

    this._engine.detachStun();
    this._stunTransports.clear();
    return true;
  }

  async quiesce() {
    if (this.state === 'closed' || this.state === 'quiescing') return this;
    this.state = 'quiescing';
    this.stats.quiesces++;
    this.detach();

    this._dispatch('ws:provider:quiescing', {
      nodeId: this.settings.nodeId,
      activeConnections: this._activeConnections(),
    });

    return this;
  }

  async close(options = {}) {
    if (this._closePromise) return this._closePromise;
    this._closePromise = this._close(options);
    return this._closePromise;
  }

  async _close(options = {}) {
    if (this.state === 'closed') return this;

    await this.quiesce();
    this.state = 'closing';
    this.stats.closes++;

    this._disposeListeners();

    const code = toInteger(
      options.code ?? this.settings.lifecycle.closeCode,
      1001,
      { min: 1000, max: 4999 }
    );
    const reason = String(options.reason ?? this.settings.lifecycle.closeReason);
    const timeoutMs = parseDurationMs(
      options.timeoutMs,
      this.settings.lifecycle.shutdownTimeoutMs
    );

    const routerClosures = Array.from(this._routers, (router) => {
      try { return Promise.resolve(router?.close?.(code, reason)); }
      catch (error) { return Promise.reject(error); }
    });
    this._routers.clear();
    await Promise.allSettled(routerClosures);

    let shutdownError = null;

    if (this._engine) {
      try {
        await withTimeout(
          this._engine.close({ code, reason }),
          timeoutMs,
          'WebSocket shutdown'
        );
      } catch (error) {
        shutdownError = error;
        this._recordError(error, 'shutdown');
        safeLog(this.logger, 'warn', '[WebSocketServiceProvider] graceful close failed.', {
          message: error?.message || String(error),
        });
      }
    }

    this._attachedServers.clear();
    this._stunTransports.clear();

    this._engine = null;
    this._clusterPlugin = null;
    this._presence = null;
    this._presenceBridge = null;
    this._rtcDirectory = null;
    this._rtcDirectoryBridge = null;

    this.state = 'closed';
    this.closedAt = Date.now();

    this._dispatch('ws:provider:closed', {
      nodeId: this.settings.nodeId,
      uptimeMs: this.closedAt - this.createdAt,
    });

    this.emit('close', this.health());
    this.emit('closed', this.health());

    if (shutdownError && options.throwOnError === true) {
      throw shutdownError;
    }

    return this;
  }

  health() {
    const engineHealth = this._engine?.health?.() || null;
    const clusterHealth = this._clusterPlugin?.health?.() || {
      ok: !this.settings.cluster.enabled,
      ready: !this.settings.cluster.enabled,
      enabled: this.settings.cluster.enabled,
    };

    const presenceHealth = {
      enabled: this.settings.presence.enabled,
      required: this.settings.presence.required,
      started: this._presence?._started === true,
      clientReady: this._presence ? clientReady(this._presence.client) : false,
      nodeId: this._presence?.nodeId || this.settings.presence.nodeId,
      localSockets: this._presence?._localSockets?.size || 0,
      stats: this._presence ? { ...this._presence.stats } : null,
    };
    presenceHealth.ok = !presenceHealth.enabled || (
      presenceHealth.started && (
        !presenceHealth.required || presenceHealth.clientReady
      )
    );

    const rtcHealth = {
      enabled: this.settings.rtcDirectory.enabled,
      required: this.settings.rtcDirectory.required,
      started: this._rtcDirectory?._started === true,
      commandReady: this._rtcDirectory ? clientReady(this._rtcDirectory.client) : false,
      publisherReady: this._rtcDirectory ? clientReady(this._rtcDirectory.pub) : false,
      subscriberReady: this._rtcDirectory ? clientReady(this._rtcDirectory.sub) : false,
      nodeId: this._rtcDirectory?.nodeId || this.settings.rtcDirectory.nodeId,
      stats: this._rtcDirectory?.metrics?.() || (this._rtcDirectory ? { ...this._rtcDirectory.stats } : null),
    };
    rtcHealth.ok = !rtcHealth.enabled || (
      rtcHealth.started && (
        !rtcHealth.required || (
          rtcHealth.commandReady && rtcHealth.publisherReady && rtcHealth.subscriberReady
        )
      )
    );

    const stun = this._engine?.stunSnapshot?.() || null;
    const engineOk = !this._engine || engineHealth?.ok !== false;
    const clusterOk = !this.settings.cluster.required || clusterHealth.ok !== false;
    const presenceOk = !this.settings.presence.required || presenceHealth.ok;
    const rtcOk = !this.settings.rtcDirectory.required || rtcHealth.ok;
    const stateReady = this.state === 'ready' || this.state === 'disabled';
    const degradedReasons = [];

    if (this.state === 'degraded') degradedReasons.push('runtime');
    if (this.settings.cluster.enabled && clusterHealth.ok === false) degradedReasons.push('cluster');
    if (this.settings.presence.enabled && presenceHealth.ok === false) degradedReasons.push('presence');
    if (this.settings.rtcDirectory.enabled && rtcHealth.ok === false) degradedReasons.push('rtc-directory');
    if (engineHealth?.ok === false) degradedReasons.push('engine');

    return {
      ok: this.state !== 'failed' && this.state !== 'closed' && engineOk && clusterOk && presenceOk && rtcOk,
      ready: stateReady && engineOk && clusterOk && presenceOk && rtcOk,
      degraded: degradedReasons.length > 0,
      degradedReasons,
      enabled: this.settings.enabled,
      state: this.state,
      profile: this.settings.profile,
      nodeId: this.settings.nodeId,
      createdAt: this.createdAt,
      readyAt: this.readyAt,
      closedAt: this.closedAt,
      uptimeMs: (this.closedAt || Date.now()) - this.createdAt,
      attachedServers: this._attachedServers.size,
      activeConnections: this._activeConnections(),
      engineCreated: !!this._engine,
      engineGeneration: this._engineGeneration,
      engine: engineHealth,
      cluster: clusterHealth,
      presence: presenceHealth,
      rtcDirectory: rtcHealth,
      stun,
      lastError: this._lastError,
    };
  }

  snapshot(options = {}) {
    return {
      type: 'WebSocketRuntimeManager',
      health: this.health(),
      settings: options.includeSettings === false
        ? undefined
        : redactedClone(this.settings),
      engine: this._engine?.snapshot?.({
        includeStun: options.includeStun !== false,
        includeSignaling: options.includeSignaling !== false,
      }) || null,
      cluster: this._clusterPlugin?.snapshot?.() || null,
      presence: this._presence ? {
        nodeId: this._presence.nodeId,
        started: this._presence._started === true,
        localSockets: this._presence._localSockets?.size || 0,
        stats: { ...this._presence.stats },
      } : null,
      rtcDirectory: this._rtcDirectory?.metrics?.() || null,
      stats: { ...this.stats },
    };
  }

  metrics() {
    return {
      provider: {
        state: this.state,
        uptimeMs: (this.closedAt || Date.now()) - this.createdAt,
        attachedServers: this._attachedServers.size,
        activeConnections: this._activeConnections(),
        ...this.stats,
      },
      engine: this._engine?.metrics?.() || null,
      cluster: this._clusterPlugin?.metrics?.() || null,
      presence: this._presence ? { ...this._presence.stats } : null,
      rtcDirectory: this._rtcDirectory?.metrics?.() || null,
      stun: this._engine?.stunMetrics?.() || null,
    };
  }

  prometheus(prefix = this.settings.observability.metricsPrefix) {
    const metricPrefix = String(prefix || 'rawnode_ws_provider').replace(/[^A-Za-z0-9_:]/g, '_');
    const health = this.health();
    const stats = this.stats;

    const lines = [
      `# TYPE ${metricPrefix}_ready gauge`,
      `${metricPrefix}_ready ${health.ready ? 1 : 0}`,
      `# TYPE ${metricPrefix}_enabled gauge`,
      `${metricPrefix}_enabled ${this.settings.enabled ? 1 : 0}`,
      `# TYPE ${metricPrefix}_active_connections gauge`,
      `${metricPrefix}_active_connections ${health.activeConnections}`,
      `# TYPE ${metricPrefix}_attached_servers gauge`,
      `${metricPrefix}_attached_servers ${this._attachedServers.size}`,
      `# TYPE ${metricPrefix}_engines_created_total counter`,
      `${metricPrefix}_engines_created_total ${stats.enginesCreated}`,
      `# TYPE ${metricPrefix}_connection_opens_total counter`,
      `${metricPrefix}_connection_opens_total ${stats.connectionOpens}`,
      `# TYPE ${metricPrefix}_connection_closes_total counter`,
      `${metricPrefix}_connection_closes_total ${stats.connectionCloses}`,
      `# TYPE ${metricPrefix}_errors_total counter`,
      `${metricPrefix}_errors_total ${stats.errors}`,
    ];

    const engineText = this._engine?.io?.prometheus?.();
    if (typeof engineText === 'string' && engineText.trim()) lines.push(engineText.trim());

    return `${lines.join('\n')}\n`;
  }

  doctor(options = {}) {
    const validation = validateProviderSettings(this.settings);
    const report = {
      ok: validation.ok,
      state: this.state,
      profile: this.settings.profile,
      enabled: this.settings.enabled,
      nodeId: this.settings.nodeId,
      errors: validation.errors.slice(),
      warnings: validation.warnings.slice(),
      checks: {
        path: this.settings.engine.path,
        originPolicy: this.settings.engine.sameOriginOnly
          ? 'same-origin'
          : this.settings.engine.allowedOrigins == null
            ? 'open'
            : 'allow-list',
        dynamicNamespaces: this.settings.engine.dynamicNamespaces,
        maxConnections: this.settings.engine.maxConnections,
        upgradeRateLimit: this.settings.engine.upgradeRateLimit.limit,
        cluster: this.settings.cluster.enabled,
        clusterSigned: this.settings.cluster.requireSignedPackets,
        presence: this.settings.presence.enabled,
        rtcDirectory: this.settings.rtcDirectory.enabled,
        webrtc: this.settings.engine.webrtc?.enabled !== false,
        stun: this.settings.engine.stun?.enabled === true,
      },
      settings: redactedClone(this.settings),
    };

    if (options.includeRuntime !== false) report.health = this.health();
    report.ok = report.errors.length === 0 && (report.health ? report.health.ok !== false : true);
    return report;
  }

  _activeConnections() {
    return this._engine?.io?._connections?.size || 0;
  }

  async _waitForRequiredDependencies() {
    const waits = [];

    if (this.settings.cluster.enabled && (this.settings.cluster.required || this.settings.lifecycle.waitForDependencies)) {
      waits.push(this._clusterPlugin?.ready?.({ timeoutMs: this.settings.cluster.readyTimeoutMs }));
    }

    if (
      this.settings.presence.enabled &&
      (this.settings.presence.required || this.settings.lifecycle.waitForDependencies)
    ) {
      waits.push(waitUntil(
        () => this._presence?._started === true && clientReady(this._presence?.client),
        {
          timeoutMs: this.settings.lifecycle.readyTimeoutMs,
          label: 'Redis WebSocket presence adapter',
        }
      ));
    }

    if (
      this.settings.rtcDirectory.enabled &&
      (this.settings.rtcDirectory.required || this.settings.lifecycle.waitForDependencies)
    ) {
      waits.push(waitUntil(
        () => this._rtcDirectory?._started === true &&
          clientReady(this._rtcDirectory?.client) &&
          clientReady(this._rtcDirectory?.pub) &&
          clientReady(this._rtcDirectory?.sub),
        {
          timeoutMs: this.settings.lifecycle.readyTimeoutMs,
          label: 'Redis WebRTC directory adapter',
        }
      ));
    }

    await Promise.all(waits.filter(Boolean));
  }

  _existingHttpServer() {
    const manager = safeResolve(this.app, 'http.server', null);
    return unwrapHttpServer(manager);
  }

  _listenForHttpServer() {
    if (!this.settings.lifecycle.autoAttachHttp) return;

    const events = safeResolve(this.app, 'events', null);
    if (!events || typeof events.on !== 'function') return;

    const handler = () => {
      try {
        const server = this._existingHttpServer();
        if (server) this.attach(server);
      } catch (error) {
        this._recordError(error, 'http:auto-attach');
      }
    };

    try {
      const result = events.on('http:server:listening', handler);
      if (typeof result === 'function') {
        this._disposers.push(result);
      } else {
        this._disposers.push(() => {
          try { events.off?.('http:server:listening', handler); } catch {}
        });
      }
    } catch {}
  }

  _wireEngineEvents(io) {
    const onConnection = (socket) => {
      this.stats.connectionOpens++;

      if (this.settings.events.enabled && this.settings.events.connections) {
        this._dispatch('ws:connection:open', socket, {
          id: socket?.id || socket?.sid || null,
          namespace: socket?.nsp?.name || socket?.namespace || '/',
          nodeId: this.settings.nodeId,
        });
      }

      const onDisconnect = (reason) => {
        this.stats.connectionCloses++;
        if (this.settings.events.enabled && this.settings.events.connections) {
          this._dispatch('ws:connection:close', socket, {
            id: socket?.id || socket?.sid || null,
            reason: typeof reason === 'string' ? reason : reason?.reason || null,
            nodeId: this.settings.nodeId,
          });
        }
      };

      const onError = (error) => {
        this._recordError(error, 'socket');
        if (this.settings.events.enabled && this.settings.events.errors) {
          this._dispatch('ws:error:socket', socket, {
            id: socket?.id || socket?.sid || null,
            error: compactError(error),
          });
        }
      };

      socket?.on?.('disconnect', onDisconnect);
      socket?.on?.('error', onError);

      if (
        this.settings.observability.captureInboundEvents &&
        this.settings.events.enabled &&
        this.settings.events.inbound &&
        typeof socket?.onAny === 'function'
      ) {
        const onAny = (event, ...payload) => {
          this.stats.inboundEvents++;
          this._dispatch('ws:event:received', socket, event, {
            id: socket?.id || socket?.sid || null,
            payload: this.settings.observability.capturePayloads
              ? redactedClone(payload)
              : undefined,
            payloadCount: payload.length,
          });
        };

        socket.onAny(onAny);
      }
    };

    const onError = (error, meta) => {
      this._recordError(error, meta?.phase || 'engine');
      if (this.settings.events.enabled && this.settings.events.errors) {
        this._dispatch('ws:error:engine', {
          error: compactError(error),
          meta: redactedClone(meta),
        });
      }
    };

    io.on?.('connection', onConnection);
    io.on?.('error', onError);

    this._disposers.push(() => {
      try { io.off?.('connection', onConnection); } catch {}
      try { io.off?.('error', onError); } catch {}
    });
  }

  _registerHealthChecks() {
    if (this._healthRegistered || !this.settings.observability.health) return;

    const health = safeResolve(this.app, 'http.health', null);
    if (!health || typeof health.register !== 'function') return;

    try {
      health.register('websocket.provider', () => {
        const value = this.health();
        if (this.settings.health.critical && !value.ok) {
          throw new Error(`WebSocket provider unhealthy (${value.state}).`);
        }
        return value;
      }, {
        critical: this.settings.health.critical,
        timeoutMs: Math.min(this.settings.lifecycle.readyTimeoutMs, 5_000),
      });

      health.register('websocket.dependencies', () => {
        const value = this.health();
        const dependenciesOk =
          (!this.settings.cluster.required || value.cluster?.ok !== false) &&
          (!this.settings.presence.required || value.presence?.ok !== false) &&
          (!this.settings.rtcDirectory.required || value.rtcDirectory?.ok !== false);

        if (this.settings.health.dependencyCritical && !dependenciesOk) {
          throw new Error('A required WebSocket distributed dependency is unhealthy.');
        }

        return {
          ok: dependenciesOk,
          cluster: value.cluster,
          presence: value.presence,
          rtcDirectory: value.rtcDirectory,
        };
      }, {
        critical: this.settings.health.dependencyCritical,
        timeoutMs: Math.min(this.settings.lifecycle.readyTimeoutMs, 5_000),
      });

      this._healthRegistered = true;
    } catch (error) {
      this._recordError(error, 'health:register');
    }
  }

  _registerDiagnosticRoutes() {
    if (this._diagnosticRoutesRegistered) return;

    const router = safeResolve(this.app, 'router', null);
    if (!router || typeof router.get !== 'function') return;

    const middleware = this.settings.diagnostics.middleware;

    const register = (path, handler, name) => {
      if (!path) return;
      if (typeof router.has === 'function' && router.has('GET', path)) return;

      router.get(path, handler);
      if (middleware && typeof router.middleware === 'function') router.middleware(middleware);
      router.withoutSession?.();
      router.name?.(name);
    };

    register(
      this.settings.diagnostics.healthPath,
      async (_req, res) => sendJson(res, this.health().ready ? 200 : 503, this.health()),
      'diagnostics.ws.health'
    );

    register(
      this.settings.diagnostics.metricsPath,
      async (_req, res) => sendText(res, 200, this.prometheus(), 'text/plain; version=0.0.4; charset=utf-8'),
      'diagnostics.ws.metrics'
    );

    this._diagnosticRoutesRegistered = true;
  }

  _recordError(error, phase = 'unknown') {
    this.stats.errors++;
    this._lastError = {
      at: new Date().toISOString(),
      phase,
      name: error?.name || 'Error',
      code: error?.code || null,
      message: error?.message || String(error),
    };

    this.emit('runtimeError', this._lastError);
  }

  _dispatch(event, ...args) {
    if (!this.settings.events.enabled) return;

    if (
      (event.startsWith('ws:provider:') || event === 'ws:engine:created') &&
      !this.settings.events.lifecycle
    ) {
      return;
    }

    const events = safeResolve(this.app, 'events', null);
    if (!events) return;

    try {
      const result = typeof events.dispatch === 'function'
        ? events.dispatch(event, ...args)
        : typeof events.emit === 'function'
          ? events.emit(event, ...args)
          : null;

      if (result && typeof result.then === 'function') {
        result.catch((error) => this._recordError(error, `events:${event}`));
      }
    } catch (error) {
      this._recordError(error, `events:${event}`);
    }
  }

  _disposeListeners() {
    for (const dispose of this._disposers.splice(0)) {
      try { dispose(); } catch {}
    }
  }

  _logBootSummary() {
    if (!this.settings.observability.bootSummary) return;

    const health = this.health();
    // safeLog(this.logger, health.ready ? 'info' : 'warn', '[WebSocketServiceProvider] booted', {
    //   enabled: this.settings.enabled,
    //   state: this.state,
    //   profile: this.settings.profile,
    //   path: this.settings.engine.path,
    //   origins: this.settings.engine.sameOriginOnly
    //     ? 'same-origin'
    //     : this.settings.engine.allowedOrigins == null
    //       ? 'open'
    //       : this.settings.engine.allowedOrigins,
    //   dynamicNamespaces: this.settings.engine.dynamicNamespaces,
    //   maxConnections: this.settings.engine.maxConnections || 'unlimited',
    //   cluster: this.settings.cluster.enabled,
    //   presence: this.settings.presence.enabled,
    //   rtcDirectory: this.settings.rtcDirectory.enabled,
    //   webrtc: this.settings.engine.webrtc?.enabled !== false,
    //   stun: this.settings.engine.stun?.enabled === true,
    //   attachedServers: health.attachedServers,
    //   nodeId: this.settings.nodeId,
    // });
  }
}

function compactError(error) {
  if (!error) return null;
  return {
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
  };
}

function sendJson(res, status, payload) {
  if (typeof res?.status === 'function' && typeof res?.json === 'function') {
    return res.status(status).json(payload);
  }

  const raw = res?.raw || res;
  const body = JSON.stringify(payload);
  raw.statusCode = status;
  raw.setHeader?.('Content-Type', 'application/json; charset=utf-8');
  raw.setHeader?.('Content-Length', String(Buffer.byteLength(body)));
  return raw.end?.(body);
}

function sendText(res, status, body, contentType = 'text/plain; charset=utf-8') {
  if (typeof res?.status === 'function' && typeof res?.type === 'function' && typeof res?.end === 'function') {
    return res.status(status).type(contentType).end(body);
  }

  const raw = res?.raw || res;
  const value = String(body ?? '');
  raw.statusCode = status;
  raw.setHeader?.('Content-Type', contentType);
  raw.setHeader?.('Content-Length', String(Buffer.byteLength(value)));
  return raw.end?.(value);
}

/* -------------------------------------------------------------------------- */
/* Console commands                                                           */
/* -------------------------------------------------------------------------- */

export class WebSocketDoctorCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'ws:doctor';
    this.description = 'Diagnose RawNode WebSocket configuration, lifecycle, clustering, presence, RTC, and STUN.';
  }

  async handle() {
    return this.app.resolve('ws.manager').doctor({ includeRuntime: true });
  }
}

export class WebSocketConnectionsCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'ws:connections';
    this.description = 'Inspect active RawNode WebSocket connections and namespaces.';
  }

  async handle() {
    const manager = this.app.resolve('ws.manager');
    const snapshot = manager.snapshot({ includeSettings: false });
    return {
      health: snapshot.health,
      engine: snapshot.engine,
    };
  }
}

export class WebSocketRoomsCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'ws:rooms';
    this.description = 'Inspect local and clustered RawNode WebSocket rooms.';
  }

  async handle() {
    const manager = this.app.resolve('ws.manager');
    const snapshot = manager.snapshot({ includeSettings: false });
    return {
      namespaces: snapshot.engine?.engine?.namespaces || snapshot.engine?.namespaces || null,
      cluster: snapshot.cluster,
      presence: snapshot.presence,
    };
  }
}

export class WebSocketMetricsCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'ws:metrics';
    this.description = 'Display RawNode WebSocket provider, engine, cluster, RTC, presence, and STUN metrics.';
  }

  async handle() {
    return this.app.resolve('ws.manager').metrics();
  }
}

export class WebSocketClusterDoctorCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'ws:cluster:doctor';
    this.description = 'Diagnose RawNode WebSocket Redis fanout, presence, and RTC directory readiness.';
  }

  async handle() {
    const health = this.app.resolve('ws.manager').health();
    return {
      ok:
        health.cluster?.ok !== false &&
        health.presence?.ok !== false &&
        health.rtcDirectory?.ok !== false,
      cluster: health.cluster,
      presence: health.presence,
      rtcDirectory: health.rtcDirectory,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Service provider                                                           */
/* -------------------------------------------------------------------------- */

export class WebSocketServiceProvider {
  static dependencies = ['app'];
  static priority = 10;
  static provides = Object.freeze([
    'ws', 'io', 'websocket',
    'ws.manager', 'ws.runtime', 'ws.config', 'ws.settings',
    'ws.engine', 'ws.signaling', 'ws.stun',
    'ws.cluster', 'ws.presence', 'ws.rtcDirectory',
    'ws.attach', 'ws.detach', 'ws.router',
    'ws.attachStun', 'ws.detachStun',
    'ws.ready', 'ws.health', 'ws.snapshot', 'ws.metrics',
    'ws.prometheus', 'ws.doctor', 'ws.quiesce', 'ws.close',
  ]);

  constructor(app) {
    this.app = app;
    this.settings = null;
    this.runtime = null;
    this._shutdownHandler = null;
  }

  register() {
    const config = safeResolve(this.app, 'config', null);
    const settings = this.settings = normalizeProviderSettings(config, process.env);
    const runtime = this.runtime = new WebSocketRuntimeManager(this.app, settings);
    const app = this.app;

    bindSingleton(app, 'ws.provider', () => this);
    bindSingleton(app, 'ws.config', () => settings);
    bindSingleton(app, 'ws.settings', () => redactedClone(settings));
    bindSingleton(app, 'ws.manager', () => runtime);
    bindSingleton(app, 'ws.runtime', () => runtime);

    // Stable primary runtime and aliases. All resolve to the exact same instance.
    bindSingleton(app, 'ws', () => runtime.engine());
    bindSingleton(app, 'io', () => app.resolve('ws'));
    bindSingleton(app, 'websocket', () => app.resolve('ws'));

    bindSingleton(app, 'ws.engine', () => app.resolve('ws').io);
    bindSingleton(app, 'ws.signaling', () => app.resolve('ws').signaling);
    bindSingleton(app, 'ws.stun', () => app.resolve('ws').stun);
    bindSingleton(app, 'ws.cluster', () => {
      app.resolve('ws');
      return runtime._clusterPlugin;
    });
    bindSingleton(app, 'ws.presence', () => {
      const io = app.resolve('ws');
      return runtime._presence || io.presence || null;
    });
    bindSingleton(app, 'ws.presence.adapter', () => app.resolve('ws.presence'));
    bindSingleton(app, 'ws.rtcDirectory', () => {
      const io = app.resolve('ws');
      return runtime._rtcDirectory || io.rtcDirectory || null;
    });
    bindSingleton(app, 'ws.rtc.directory', () => app.resolve('ws.rtcDirectory'));

    bindSingleton(app, 'ws.router', () => (httpServer, options = {}) => runtime.createRouter(httpServer, options));
    bindSingleton(app, 'ws.attach', () => (httpServer, options = {}) => runtime.attach(httpServer, options));
    bindSingleton(app, 'websocket.attach', () => app.resolve('ws.attach'));
    bindSingleton(app, 'ws.detach', () => (httpServer = null) => runtime.detach(httpServer));
    bindSingleton(app, 'ws.attachStun', () => (udp) => runtime.attachStun(udp));
    bindSingleton(app, 'ws.detachStun', () => (udp = null) => runtime.detachStun(udp));
    bindSingleton(app, 'ws.ready', () => (options = {}) => runtime.ready(options));
    bindSingleton(app, 'ws.health', () => () => runtime.health());
    bindSingleton(app, 'ws.snapshot', () => (options = {}) => runtime.snapshot(options));
    bindSingleton(app, 'ws.metrics', () => () => runtime.metrics());
    bindSingleton(app, 'ws.prometheus', () => (prefix) => runtime.prometheus(prefix));
    bindSingleton(app, 'ws.doctor', () => (options = {}) => runtime.doctor(options));
    bindSingleton(app, 'ws.quiesce', () => () => runtime.quiesce());
    bindSingleton(app, 'ws.close', () => (options = {}) => runtime.close(options));

    bindSingleton(app, 'ws.health.handler', () => async (_req, res) => {
      const health = runtime.health();
      return sendJson(res, health.ready ? 200 : 503, health);
    });

    bindSingleton(app, 'ws.metrics.handler', () => async (_req, res) => {
      return sendText(res, 200, runtime.prometheus(), 'text/plain; version=0.0.4; charset=utf-8');
    });

    if (settings.diagnostics.enabled && settings.diagnostics.registerCommands) {
      this._registerCommands();
    }

    if (typeof app.ws !== 'function') app.ws = () => app.resolve('ws');
    if (typeof app.io !== 'function') app.io = () => app.resolve('ws');
    if (typeof app.websocket !== 'function') app.websocket = () => app.resolve('ws');
    if (typeof app.wsManager !== 'function') app.wsManager = () => app.resolve('ws.manager');

    if (allowsBackgroundAutoStart(app)) this._registerShutdownHook();
  
    // <rawnode-websocket-studio:register>
    this.wsStudio = installWebSocketStudio(
      this.app,
      {
        provider: this,
        runtime: this.runtime,
        providerSettings: this.settings,
      },
    );
    // </rawnode-websocket-studio:register>
}

  async boot(context = {}) {
    if (context.startBackground ?? allowsBackgroundAutoStart(this.app)) this._registerShutdownHook();
    await this.runtime.boot(context);
  
    // <rawnode-websocket-studio:boot>
    await this.wsStudio?.boot?.(context);
    // </rawnode-websocket-studio:boot>
}

  async teardown() {
    // <rawnode-websocket-studio:close>
    await this.wsStudio?.close?.();
    // </rawnode-websocket-studio:close>

    this._removeShutdownHook();
    await this.runtime.close();
  }

  _registerCommands() {
    const commands = [
      ['command.ws.doctor', WebSocketDoctorCommand],
      ['command.ws.connections', WebSocketConnectionsCommand],
      ['command.ws.rooms', WebSocketRoomsCommand],
      ['command.ws.metrics', WebSocketMetricsCommand],
      ['command.ws.cluster.doctor', WebSocketClusterDoctorCommand],
    ];

    for (const [key, Command] of commands) {
      bindSingleton(this.app, key, () => new Command(this.app));
      tagBinding(this.app, key, COMMAND_TAG, 'websocket.command');
    }
  }

  _registerShutdownHook() {
    const events = safeResolve(this.app, 'events', null);
    if (!events || typeof events.on !== 'function' || this._shutdownHandler) return;

    const handler = async () => {
      try { await this.runtime.close(); }
      catch (error) {
        safeLog(safeResolve(this.app, 'logger', console), 'warn', '[WebSocketServiceProvider] app shutdown close failed.', {
          message: error?.message || String(error),
        });
      }
    };

    this._shutdownHandler = { events, handler };

    try { events.on('app:shutdown', handler); }
    catch { this._shutdownHandler = null; }
  }

  _removeShutdownHook() {
    if (!this._shutdownHandler) return;
    const { events, handler } = this._shutdownHandler;
    this._shutdownHandler = null;
    try { events.off?.('app:shutdown', handler); } catch {}
  }
}

export default WebSocketServiceProvider;
