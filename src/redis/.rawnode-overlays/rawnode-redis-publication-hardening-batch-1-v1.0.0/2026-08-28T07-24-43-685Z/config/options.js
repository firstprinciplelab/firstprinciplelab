'use strict';
// src/redis/config/options.js
import { isIP } from 'node:net';
import { RedisConfigurationError } from '../public/errors.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);

const COMPAT_PROFILE = Object.freeze({
  profile: 'compat',
  protocol: 2,
  failFastWhenClosed: true,
  commandPolicy: { mode: 'compat', dangerous: 'allow', unknownClusterKeys: 'fallback' },
  roles: { enabled: false },
  timeouts: {
    defaultMs: 0,
    maxTombstones: 10_000,
    maxTombstoneAgeMs: 60_000,
    disconnectOnTombstonePressure: false,
  },
  observability: {
    enabled: false,
    metrics: true,
    historyLimit: 512,
    slowCommandMs: 100,
    prometheusPrefix: 'rawnode_redis',
  },
  gracefulShutdown: { enabled: false, timeoutMs: 5_000 },
  security: { redact: true, requireTlsForPassword: false },
  bootstrap: { hello: false, setInfo: false, ignoreUnsupported: true },
});

const ENTERPRISE_PROFILE = Object.freeze({
  profile: 'enterprise',
  protocol: 2,
  failFastWhenClosed: true,
  commandPolicy: { mode: 'strict', dangerous: 'deny', unknownClusterKeys: 'reject' },
  roles: {
    enabled: true,
    transaction: { min: 0, max: 8, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 2_048 },
    blocking: { min: 0, max: 16, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 4_096 },
    monitor: { min: 0, max: 1, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 32 },
    topology: { min: 0, max: 2, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 128 },
  },
  timeouts: {
    defaultMs: 5_000,
    maxTombstones: 10_000,
    maxTombstoneAgeMs: 60_000,
    disconnectOnTombstonePressure: true,
  },
  observability: {
    enabled: true,
    metrics: true,
    historyLimit: 2_048,
    slowCommandMs: 50,
    prometheusPrefix: 'rawnode_redis',
  },
  gracefulShutdown: { enabled: true, timeoutMs: 15_000 },
  security: { redact: true, requireTlsForPassword: false },
  bootstrap: { hello: false, setInfo: true, ignoreUnsupported: true },
});

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function deepMerge(...sources) {
  const out = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (isPlainObject(value)) {
        out[key] = deepMerge(isPlainObject(out[key]) ? out[key] : {}, value);
      } else if (Array.isArray(value)) {
        out[key] = value.slice();
      } else {
        out[key] = value;
      }
    }
  }
  return out;
}

function decode(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

function normalizeProtocol(value, fallback = 2) {
  if (value === 'RESP3' || value === 'resp3' || Number(value) === 3) return 3;
  if (value === 'RESP2' || value === 'resp2' || Number(value) === 2) return 2;
  return fallback;
}

function normalizeDb(pathname, fallback = 0) {
  if (!pathname || pathname === '/') return fallback;
  const raw = pathname.replace(/^\/+/, '').split('/')[0];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

function normalizeHost(value, fallback = '127.0.0.1') {
  const host = String(value || fallback).trim();
  if (host.startsWith('[') && host.endsWith(']')) return host.slice(1, -1);
  return host || fallback;
}

export function parseRedisEndpoint(input, defaults = {}) {
  if (!input) return { ...defaults };

  if (typeof input === 'object' && !(input instanceof URL)) {
    return { ...defaults, ...input };
  }

  const raw = input instanceof URL ? input.href : String(input).trim();
  if (!raw) return { ...defaults };

  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    if (raw.startsWith('/')) return { ...defaults, path: raw };

    const bracket = /^\[([^\]]+)\](?::(\d+))?$/.exec(raw);
    if (bracket) {
      return { ...defaults, host: bracket[1], port: Number(bracket[2] || defaults.port || 6379) };
    }

    const lastColon = raw.lastIndexOf(':');
    if (lastColon > 0 && raw.indexOf(':') === lastColon) {
      const host = raw.slice(0, lastColon);
      const port = Number(raw.slice(lastColon + 1));
      return { ...defaults, host, port: Number.isFinite(port) ? port : (defaults.port || 6379) };
    }

    return { ...defaults, host: raw };
  }

  const url = new URL(raw);
  if (!['redis:', 'rediss:', 'redis+unix:'].includes(url.protocol)) {
    throw new RedisConfigurationError(`Unsupported Redis URL protocol: ${url.protocol}`, {
      code: 'REDIS_URL_PROTOCOL_UNSUPPORTED',
    });
  }

  const out = { ...defaults, url: raw };
  if (url.protocol === 'redis+unix:') {
    out.path = decode(url.pathname);
  } else {
    out.host = normalizeHost(url.hostname, defaults.host || '127.0.0.1');
    out.port = url.port ? Number(url.port) : (defaults.port || 6379);
    out.database = normalizeDb(url.pathname, defaults.database);
  }

  if (url.username) out.username = decode(url.username);
  if (url.password) out.password = decode(url.password);

  if (url.protocol === 'rediss:') {
    out.tls = isPlainObject(defaults.tls) ? { ...defaults.tls, enabled: true } : { enabled: true };
  }

  for (const [key, value] of url.searchParams) {
    switch (key.toLowerCase()) {
      case 'protocol': out.protocol = normalizeProtocol(value, out.protocol || 2); break;
      case 'family': out.family = Number(value) || undefined; break;
      case 'connecttimeout': out.connectTimeout = Number(value); break;
      case 'sockettimeout': out.socketTimeout = Number(value); break;
      case 'name': out.name = value; break;
      case 'db': out.database = Math.max(0, Number(value) || 0); break;
      default: break;
    }
  }

  return out;
}

function normalizeTls(tls, host) {
  if (tls === true) return { enabled: true, servername: isIP(host) ? undefined : host };
  if (!tls || tls === false) return null;
  const out = { ...tls, enabled: tls.enabled !== false };
  if (out.enabled && out.servername === undefined && host && !isIP(host)) out.servername = host;
  return out.enabled ? out : null;
}

function normalizeBoolean(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(value, fallback, min = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= min ? Math.floor(n) : fallback;
}

function normalizePublisher(source = {}) {
  if (source === true) return { enabled: true, replyOff: true, writeOnly: true };
  if (!isPlainObject(source)) return { enabled: false };
  return {
    ...source,
    enabled: source.enabled === true,
    replyOff: source.replyOff !== false,
    writeOnly: source.writeOnly !== false,
    fallbackToMain: source.fallbackToMain !== false,
    useForPublish: source.useForPublish === true,
  };
}

export function normalizeRedisOptions(input = {}) {
  const source = typeof input === 'string' || input instanceof URL
    ? { url: input }
    : deepMerge(input || {});

  const profileName = String(source.profile || 'compat').toLowerCase();
  const profile = profileName === 'enterprise' ? ENTERPRISE_PROFILE : COMPAT_PROFILE;
  const fromUrl = source.url ? parseRedisEndpoint(source.url) : {};
  const options = deepMerge(profile, fromUrl, source);

  options.profile = profileName === 'enterprise' ? 'enterprise' : 'compat';
  options.driver = String(options.driver || 'standalone').toLowerCase();
  options.protocol = normalizeProtocol(options.protocol, profile.protocol);
  options.host = normalizeHost(options.host, '127.0.0.1');
  options.port = int(options.port, 6379, 1);
  options.database = Number.isInteger(Number(options.database ?? options.db))
    ? Math.max(0, Number(options.database ?? options.db))
    : 0;
  options.db = options.database;
  options.username = options.username != null ? String(options.username) : undefined;
  options.password = options.password != null ? String(options.password) : undefined;
  options.name = options.name || options.clientName || undefined;
  options.tls = normalizeTls(options.tls, options.host);
  options.autoConnect = options.autoConnect !== false;
  options.lazyConnect = options.lazyConnect === true;
  options.observable = options.observable === true || options.observability?.enabled === true;
  options.failFastWhenClosed = options.failFastWhenClosed !== false;
  options.security = deepMerge(profile.security || {}, options.security || {});
  options.commandPolicy = deepMerge(profile.commandPolicy || {}, options.commandPolicy || {});
  options.roles = deepMerge(profile.roles || {}, options.roles || {});
  options.timeouts = deepMerge(profile.timeouts || {}, options.timeouts || {});
  if (source.commandTimeout != null || source.commandTimeoutMs != null) {
    options.timeouts.defaultMs = int(source.commandTimeout ?? source.commandTimeoutMs, options.timeouts.defaultMs, 0);
  }
  options.observability = deepMerge(profile.observability || {}, options.observability || {});
  options.gracefulShutdown = deepMerge(profile.gracefulShutdown || {}, options.gracefulShutdown || {});
  options.clientInfo = deepMerge({ libraryName: 'rawnode', libraryVersion: '2.0.0-enterprise' }, options.clientInfo || {});
  options.bootstrap = deepMerge(profile.bootstrap || {}, options.bootstrap || {});
  options.bootstrap.hello = options.bootstrap.hello === true || options.protocol === 3;
  options.publisher = normalizePublisher(options.publisher);
  options.pubsub = deepMerge({ poolSize: 1, returnBuffers: undefined, maxHandlerConcurrency: 64, maxBacklog: 10_000 }, options.pubsub || {});
  options.parserOptions = deepMerge(options.parserOptions || options.parser || {}, {
    protocol: options.protocol === 3 ? 'RESP3' : 'RESP2',
  });
  options.maxOfflineQueue = int(options.maxOfflineQueue, 1_000, 0);
  options.maxOfflineQueueBytes = int(options.maxOfflineQueueBytes, 64 * 1024 * 1024, 0);
  options.maxPendingCommands = int(options.maxPendingCommands, 0, 0);
  options.tracking = deepMerge({ enabled: false, mode: 'optin', noloop: true, cache: { maxEntries: 10_000, maxBytes: 64 * 1024 * 1024 } }, options.tracking || {});
  options.health = deepMerge({ maxPendingCommands: options.maxPendingCommands || 10_000, maxTopologyAgeMs: 90_000 }, options.health || {});
  options.unrefTimers = normalizeBoolean(options.unrefTimers, options.profile === 'enterprise');

  if (options.security.requireTlsForPassword && options.password && !options.tls && !options.path) {
    throw new RedisConfigurationError('Redis password authentication requires TLS under the active security policy.', {
      code: 'REDIS_TLS_REQUIRED',
    });
  }

  return options;
}

export function validateRedisOptions(input = {}) {
  const errors = [];
  let options;

  try {
    options = normalizeRedisOptions(input);
  } catch (error) {
    return {
      ok: false,
      errors: [{ code: error.code || 'REDIS_CONFIG_INVALID', message: error.message }],
      options: null,
    };
  }

  if (!options.path && !options.host) errors.push({ code: 'REDIS_HOST_REQUIRED', message: 'Redis host is required.' });
  if (!options.path && (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535)) {
    errors.push({ code: 'REDIS_PORT_INVALID', message: 'Redis port must be between 1 and 65535.' });
  }
  if (![2, 3].includes(options.protocol)) errors.push({ code: 'REDIS_PROTOCOL_INVALID', message: 'Redis protocol must be RESP2 or RESP3.' });
  if (options.database < 0) errors.push({ code: 'REDIS_DATABASE_INVALID', message: 'Redis database must be non-negative.' });
  if (!['error', 'drop-oldest', 'drop-newest'].includes(options.offlineQueueStrategy || 'error')) {
    errors.push({ code: 'REDIS_OFFLINE_STRATEGY_INVALID', message: 'offlineQueueStrategy must be error, drop-oldest, or drop-newest.' });
  }

  return { ok: errors.length === 0, errors, options };
}

export function safeRedisOptions(input = {}) {
  const options = normalizeRedisOptions(input);
  const out = deepMerge(options);

  if (out.password) out.password = '[redacted]';
  if (out.url) out.url = '[redacted-url]';
  if (out.tls?.key) out.tls.key = '[redacted]';
  if (out.tls?.pfx) out.tls.pfx = '[redacted]';
  if (out.sentinel?.password) out.sentinel.password = '[redacted]';
  if (out.sentinel?.tls?.key) out.sentinel.tls.key = '[redacted]';

  return out;
}

export { COMPAT_PROFILE, ENTERPRISE_PROFILE };


export function deepFreeze(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || value instanceof ArrayBuffer || seen.has(value)) return value;
  seen.add(value);
  for (const item of Object.values(value)) deepFreeze(item, seen);
  return Object.freeze(value);
}

export class RedisConfiguration {
  constructor(input = {}) {
    this.value = deepFreeze(normalizeRedisOptions(input));
  }

  get profile() { return this.value.profile; }
  get driver() { return this.value.driver; }
  get endpoint() {
    return Object.freeze({
      host: this.value.host,
      port: this.value.port,
      path: this.value.path,
      tls: !!this.value.tls,
      database: this.value.database,
    });
  }
  safe() { return deepFreeze(safeRedisOptions(this.value)); }
  toJSON() { return this.safe(); }
  static validate(input) { return validateRedisOptions(input); }
}

export default RedisConfiguration;
