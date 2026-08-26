'use strict';

// src/foundation/providers/HttpServerServiceProvider.js
//
// Enterprise transport provider for RawNode.
//
// The provider intentionally keeps the existing MVC Kernel/Router as the
// application layer. rawnode-http-server becomes the managed HTTP transport
// underneath it, so existing controllers, route middleware, sessions, views,
// auth, and response behavior remain intact while the process gains bounded
// request handling, request context, native metrics, graceful drain, TLS,
// upgrade multiplexing, and production diagnostics.

import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import net from 'node:net';

import rawnodeHttp, {
  createNodeHandler,
  trustedProxy,
  hostPolicy,
  requestLimits,
  cors,
  rateLimit,
  MemoryRateLimitStore,
  compress,
  accessLog,
  json,
  urlencoded,
  text,
  raw as rawBody,
  ndjson,
  multipart,
} from '#http-server';
import {
  allowsTransportAutoStart,
  currentConsoleBootIntent,
} from '../../console/execution/ConsoleBootContext.js';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const PROFILES = new Set(['compat', 'v1', 'safe', 'strict', 'enterprise', 'ultra']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const DURATION_RE = /^(\d+(?:\.\d+)?)(ms|s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|week|weeks)?$/i;
const BYTES_RE = /^(\d+(?:\.\d+)?)(b|kb|kib|k|mb|mib|m|gb|gib|g)?$/i;
const MANAGEMENT_HEADER = 'x-rawnode-management-token';
const COMMAND_TAG = 'console.command';

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

export class HttpServerProviderError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'HttpServerProviderError';
    this.code = options.code || 'HTTP_SERVER_PROVIDER_ERROR';
    this.status = Number(options.status || 500);
    this.details = options.details || null;
  }
}

/* -------------------------------------------------------------------------- */
/* Safe configuration helpers                                                 */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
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
      } else if (Array.isArray(value)) {
        out[key] = value.map((item) => cloneValue(item));
      } else {
        out[key] = value;
      }
    }
  }
  return out;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function deepGet(object, path, fallback = undefined) {
  if (!object || typeof path !== 'string' || !path) return fallback;
  let current = object;
  for (const part of path.split('.')) {
    if (BLOCKED_KEYS.has(part) || current == null) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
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
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized === '' ? fallback : normalized;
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
  if (value == null) return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envBool(name, fallback = false) {
  const value = envString(name, undefined);
  return value === undefined ? fallback : parseBool(value, fallback);
}

function toInteger(value, fallback, options = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  const integer = Math.trunc(number);
  const min = options.min ?? Number.MIN_SAFE_INTEGER;
  const max = options.max ?? Number.MAX_SAFE_INTEGER;
  return integer >= min && integer <= max ? integer : fallback;
}

function envInt(name, fallback, options = {}) {
  return toInteger(envString(name, undefined), fallback, options);
}

function parseDurationMs(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));

  const match = String(value).trim().match(DURATION_RE);
  if (!match) return fallback;

  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return fallback;
  const unit = (match[2] || 'ms').toLowerCase();
  const multiplier =
    unit === 'ms' ? 1 :
    ['s', 'sec', 'secs', 'second', 'seconds'].includes(unit) ? 1_000 :
    ['m', 'min', 'mins', 'minute', 'minutes'].includes(unit) ? 60_000 :
    ['h', 'hr', 'hrs', 'hour', 'hours'].includes(unit) ? 3_600_000 :
    ['d', 'day', 'days'].includes(unit) ? 86_400_000 :
    ['w', 'week', 'weeks'].includes(unit) ? 604_800_000 : 1;

  return Math.max(0, Math.trunc(amount * multiplier));
}

function parseBytes(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));

  const match = String(value).trim().match(BYTES_RE);
  if (!match) return fallback;

  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return fallback;
  const unit = (match[2] || 'b').toLowerCase();
  const multiplier =
    ['g', 'gb', 'gib'].includes(unit) ? 1024 ** 3 :
    ['m', 'mb', 'mib'].includes(unit) ? 1024 ** 2 :
    ['k', 'kb', 'kib'].includes(unit) ? 1024 : 1;

  return Math.max(0, Math.trunc(amount * multiplier));
}

function normalizeList(value, fallback = []) {
  if (value == null || value === '' || value === false) return fallback.slice();
  if (value === true || value === '*') return ['*'];
  const list = Array.isArray(value) ? value : String(value).split(',');
  return Array.from(new Set(list.map((item) => String(item).trim()).filter(Boolean)));
}

function normalizeProfile(value, fallback) {
  const normalized = String(value || fallback || 'safe').trim().toLowerCase();
  if (!PROFILES.has(normalized)) return fallback || 'safe';
  return normalized === 'v1' ? 'compat' : normalized;
}

function normalizePath(value, fallback) {
  let path = String(value || fallback || '/').trim();
  if (!path.startsWith('/')) path = `/${path}`;
  path = path.replace(/\/{2,}/g, '/');
  return path || '/';
}

function appEnvironment() {
  return String(process.env.APP_ENV || process.env.NODE_ENV || 'development').trim().toLowerCase();
}

function safeResolve(app, key, fallback = null) {
  try {
    const value = app?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function safeHas(app, key) {
  try { return !!app?.container?.has?.(key); }
  catch { return false; }
}

function safeInstance(app, key, value) {
  if (typeof app?.instance === 'function') return app.instance(key, value);
  return app?.container?.instance?.(key, value);
}

function safeSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  return app?.container?.singleton?.(key, factory);
}

function safeBind(app, key, factory, scope = 'transient') {
  if (typeof app?.bind === 'function') return app.bind(key, factory, scope);
  return app?.container?.bind?.(key, factory, scope);
}

function safeTag(app, key, tag) {
  try { app?.container?.tag?.(key, tag); } catch {}
}

function createLogger(value) {
  const logger = value && typeof value === 'object' ? value : console;
  const fallback = () => {};
  return {
    debug: typeof logger.debug === 'function' ? logger.debug.bind(logger) : fallback,
    info: typeof logger.info === 'function'
      ? logger.info.bind(logger)
      : (typeof logger.log === 'function' ? logger.log.bind(logger) : fallback),
    warn: typeof logger.warn === 'function'
      ? logger.warn.bind(logger)
      : (typeof logger.log === 'function' ? logger.log.bind(logger) : fallback),
    error: typeof logger.error === 'function'
      ? logger.error.bind(logger)
      : (typeof logger.log === 'function' ? logger.log.bind(logger) : fallback),
  };
}

function withTimeout(promise, timeoutMs, label) {
  const ms = Math.max(0, Number(timeoutMs) || 0);
  if (!ms) return Promise.resolve(promise);

  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new HttpServerProviderError(`${label} timed out after ${ms}ms`, {
      code: 'HTTP_SERVER_PROVIDER_TIMEOUT',
      details: { timeoutMs: ms, operation: label },
    })), ms);
    timer.unref?.();
  });

  return Promise.race([
    Promise.resolve(promise).finally(() => { if (timer) clearTimeout(timer); }),
    timeout,
  ]);
}

function isPromiseLike(value) {
  return value != null && typeof value.then === 'function';
}

function hashToken(value) {
  return createHash('sha256').update(String(value || ''), 'utf8').digest();
}

function safeTokenEqual(left, right) {
  if (!left || !right) return false;
  const leftHash = hashToken(left);
  const rightHash = hashToken(right);
  return leftHash.length === rightHash.length && timingSafeEqual(leftHash, rightHash);
}

function remoteAddress(req) {
  return String(req?.ip || req?.clientIp || req?.socket?.remoteAddress || '')
    .replace(/^::ffff:/, '')
    .split('%', 1)[0];
}

function isLoopback(address) {
  const ip = String(address || '').replace(/^::ffff:/, '');
  if (ip === '::1' || ip === '127.0.0.1') return true;
  if (net.isIP(ip) === 4) return ip.startsWith('127.');
  return false;
}

function publicSettings(settings) {
  return deepFreeze({
    enabled: settings.enabled,
    env: settings.env,
    profile: settings.profile,
    failFast: settings.failFast,
    autoStart: settings.autoStart,
    integration: {
      replaceLegacyManager: settings.integration.replaceLegacyManager,
      kernelBinding: settings.integration.kernelBinding,
      attachWebSocket: settings.integration.attachWebSocket,
      delegateSecurity: settings.integration.delegateSecurity,
      delegateCors: settings.integration.delegateCors,
      delegateRateLimit: settings.integration.delegateRateLimit,
      delegateBody: settings.integration.delegateBody,
    },
    server: {
      host: settings.server.host,
      port: settings.server.port,
      tls: {
        enabled: settings.server.tls.enabled,
        configured: !!((settings.server.tls.key || settings.server.tls.keyPath) && (settings.server.tls.cert || settings.server.tls.certPath)),
        minVersion: settings.server.tls.minVersion,
      },
      timeouts: { ...settings.server.timeouts },
      limits: { ...settings.server.limits },
      gracefulShutdown: { ...settings.server.gracefulShutdown },
    },
    context: {
      enabled: settings.context.enabled,
      asyncLocalStorage: settings.context.asyncLocalStorage,
      requestIdHeader: settings.context.requestIdHeader,
      requestId: { ...settings.context.requestId },
    },
    metrics: { ...settings.metrics },
    eventLoop: { ...settings.eventLoop },
    security: {
      headers: {
        enabled: settings.security.headers.enabled,
        hsts: !!settings.security.headers.hsts,
        referrerPolicy: settings.security.headers.referrerPolicy,
      },
      trustedProxy: {
        enabled: settings.security.trustedProxy.enabled,
        trust: cloneValue(settings.security.trustedProxy.trust),
      },
      hostPolicy: {
        enabled: settings.security.hostPolicy.enabled,
        allowed: cloneValue(settings.security.hostPolicy.allowed),
      },
      requestLimits: { ...settings.security.requestLimits },
    },
    cors: {
      enabled: settings.cors.enabled,
      origins: cloneValue(settings.cors.origins),
      credentials: settings.cors.credentials,
    },
    rateLimit: {
      enabled: settings.rateLimit.enabled,
      max: settings.rateLimit.max,
      windowMs: settings.rateLimit.windowMs,
      maxEntries: settings.rateLimit.maxEntries,
    },
    compression: {
      enabled: settings.compression.enabled,
      minBytes: settings.compression.minBytes,
      encodings: settings.compression.encodings.slice(),
    },
    accessLog: {
      enabled: settings.accessLog.enabled,
      slowMs: settings.accessLog.slowMs,
      sampleRate: settings.accessLog.sampleRate,
    },
    body: {
      mount: settings.body.mount,
      maxBytes: settings.body.maxBytes,
      asyncThresholdBytes: settings.body.asyncThresholdBytes,
    },
    management: {
      enabled: settings.management.enabled,
      healthPath: settings.management.healthPath,
      readyPath: settings.management.readyPath,
      metricsPath: settings.management.metricsPath,
      metrics: settings.management.metrics,
      tokenConfigured: !!settings.management.token,
      allowLoopback: settings.management.allowLoopback,
      public: settings.management.public,
    },
    signals: {
      enabled: settings.signals.enabled,
      signals: settings.signals.signals.slice(),
      timeoutMs: settings.signals.timeoutMs,
    },
  });
}

/**
 * Normalize existing `config/http.js`, optional `http.runtime` overrides, and
 * the current HTTP_* environment surface into the rawnode-http-server shape.
 */
export function normalizeHttpServerSettings(config = null) {
  const env = appEnvironment();
  const production = env === 'production';

  const legacy = isPlainObject(configGet(config, 'http', {})) ? configGet(config, 'http', {}) : {};
  const runtime = deepMerge(
    isPlainObject(configGet(config, 'http.serverRuntime', {})) ? configGet(config, 'http.serverRuntime', {}) : {},
    isPlainObject(configGet(config, 'http.runtime', {})) ? configGet(config, 'http.runtime', {}) : {},
    isPlainObject(configGet(config, 'httpServer', {})) ? configGet(config, 'httpServer', {}) : {},
    isPlainObject(configGet(config, 'http-server', {})) ? configGet(config, 'http-server', {}) : {},
  );
  const raw = deepMerge(legacy, runtime);

  const profile = normalizeProfile(
    firstDefined(envString('HTTP_PROFILE'), raw.profile),
    production ? 'enterprise' : 'safe',
  );

  const rawServer = isPlainObject(raw.server) ? raw.server : {};
  const rawTimeouts = isPlainObject(rawServer.timeouts) ? rawServer.timeouts : {};
  const rawLimits = isPlainObject(rawServer.limits) ? rawServer.limits : {};
  const rawGraceful = isPlainObject(rawServer.gracefulShutdown) ? rawServer.gracefulShutdown : {};
  const rawTls = isPlainObject(rawServer.tls) ? rawServer.tls : {};
  const rawIntegration = isPlainObject(raw.integration) ? raw.integration : {};
  const rawContext = isPlainObject(raw.context) ? raw.context : {};
  const rawRequestId = isPlainObject(raw.requestId)
    ? raw.requestId
    : (isPlainObject(rawContext.requestId) ? rawContext.requestId : {});
  const rawMetrics = isPlainObject(raw.metrics) ? raw.metrics : {};
  const rawEventLoop = isPlainObject(raw.eventLoop) ? raw.eventLoop : {};
  const rawDiagnostics = isPlainObject(raw.diagnostics) ? raw.diagnostics : {};
  const rawSecurity = isPlainObject(raw.security) ? raw.security : {};
  const rawHeaders = isPlainObject(rawSecurity.headers) ? rawSecurity.headers : {};
  const rawTrustedProxy = isPlainObject(raw.trustedProxy)
    ? raw.trustedProxy
    : (isPlainObject(rawSecurity.trustedProxy) ? rawSecurity.trustedProxy : {});
  const rawHostPolicy = isPlainObject(rawSecurity.hostPolicy) ? rawSecurity.hostPolicy : {};
  const rawRequestLimits = isPlainObject(rawSecurity.requestLimits) ? rawSecurity.requestLimits : {};
  const rawCors = isPlainObject(raw.cors) ? raw.cors : {};
  const rawRateLimit = isPlainObject(raw.rateLimit) ? raw.rateLimit : {};
  const rawCompression = isPlainObject(raw.compression) ? raw.compression : {};
  const rawAccessLog = isPlainObject(raw.accessLog) ? raw.accessLog : {};
  const rawBody = isPlainObject(raw.body) ? raw.body : {};
  const rawManagement = isPlainObject(raw.management)
    ? raw.management
    : (isPlainObject(rawDiagnostics.routes) ? rawDiagnostics.routes : {});
  const rawSignals = isPlainObject(raw.signals) ? raw.signals : {};

  const requestTimeout = parseDurationMs(
    firstDefined(envString('HTTP_REQUEST_TIMEOUT_MS'), envString('HTTP_REQUEST_TIMEOUT'), rawTimeouts.requestTimeout, rawServer.requestTimeout),
    production ? 30_000 : 0,
  );
  const handlerTimeout = parseDurationMs(
    firstDefined(envString('HTTP_HANDLER_TIMEOUT_MS'), envString('HTTP_HANDLER_TIMEOUT'), envString('HTTP_ROUTE_TIMEOUT'), rawTimeouts.handlerTimeout, raw.routeTimeoutMs, raw.routeTimeout),
    30_000,
  );
  const gracefulTimeout = parseDurationMs(
    firstDefined(envString('HTTP_SHUTDOWN_TIMEOUT_MS'), envString('HTTP_SHUTDOWN_TIMEOUT'), envString('HTTP_DRAIN_TIMEOUT_MS'), envString('HTTP_CLOSE_TIMEOUT_MS'), rawGraceful.timeoutMs, rawServer.drainTimeoutMs, rawServer.closeTimeoutMs),
    30_000,
  );

  const requestIdHeader = envString('HTTP_REQUEST_ID_HEADER', rawRequestId.header || 'x-request-id');
  const exposeRequestId = envBool('HTTP_EXPOSE_REQUEST_ID', envBool('HTTP_REQUEST_ID_EXPOSE', rawRequestId.expose !== false));

  const trustedProxyEnabled = envBool(
    'TRUST_PROXY',
    envBool('HTTP_TRUST_PROXY', parseBool(rawTrustedProxy.enabled, false)),
  );
  const trustedProxyTrust = firstDefined(
    envString('HTTP_TRUSTED_PROXIES'),
    envString('TRUSTED_PROXIES'),
    rawTrustedProxy.trust,
    rawTrustedProxy.proxies,
    ['loopback'],
  );

  const corsOrigins = normalizeList(firstDefined(
    envString('HTTP_CORS_ORIGINS'),
    envString('HTTP_CORS_API_ORIGINS'),
    envString('CORS_ORIGINS'),
    rawCors.origins,
    rawCors.allowedOrigins,
  ));

  const legacyRate = envString('HTTP_RATE_LIMIT', undefined);
  const rateLimitMax = envInt(
    'HTTP_RATE_LIMIT_MAX',
    /^\d+$/.test(String(legacyRate || ''))
      ? Number(legacyRate)
      : toInteger(rawRateLimit.max ?? rawRateLimit.limit, 120, { min: 1 }),
    { min: 0 },
  );
  const rateLimitEnabled = envBool(
    'HTTP_RATE_LIMIT_ENABLED',
    legacyRate !== undefined
      ? (/^\d+$/.test(legacyRate) ? Number(legacyRate) > 0 : parseBool(legacyRate, false))
      : parseBool(rawRateLimit.enabled, false),
  );

  const jsonMaxBytes = parseBytes(
    firstDefined(envString('HTTP_JSON_MAX_BYTES'), envString('HTTP_BODY_MAX_BYTES'), rawBody.maxBytes, rawBody.json?.limit),
    1024 * 1024,
  );
  const jsonAsyncThreshold = parseBytes(
    firstDefined(envString('HTTP_JSON_ASYNC_THRESHOLD'), rawBody.asyncThresholdBytes, rawBody.json?.worker?.thresholdBytes),
    64 * 1024,
  );

  const securityHeadersEnabled = envBool(
    'HTTP_SECURITY_HEADERS',
    envBool('HTTP_SECURITY_ENABLED', parseBool(rawSecurity.enabled ?? rawHeaders.enabled, production)),
  );
  const hstsEnabled = envBool('HTTP_HSTS', parseBool(rawHeaders.hsts, production));

  const settings = {
    enabled: envBool('HTTP_SERVER_ENABLED', envBool('HTTP_ENABLED', parseBool(raw.enabled, true))),
    env,
    production,
    profile,
    failFast: envBool('HTTP_SERVER_FAIL_FAST', envBool('HTTP_FAIL_FAST', parseBool(raw.failFast, production))),
    bootSummary: envBool('HTTP_SERVER_BOOT_SUMMARY', envBool('HTTP_BOOT_SUMMARY', parseBool(raw.bootSummary, env !== 'test'))),
    autoStart: envBool('HTTP_SERVER_AUTO_START', parseBool(raw.autoStart, false)),

    integration: {
      replaceLegacyManager: envBool('HTTP_SERVER_REPLACE_LEGACY', parseBool(rawIntegration.replaceLegacyManager, true)),
      preserveLegacyBinding: envString('HTTP_SERVER_LEGACY_BINDING', rawIntegration.preserveLegacyBinding || 'http.server.legacy'),
      kernelBinding: envString('HTTP_KERNEL_BINDING', rawIntegration.kernelBinding || 'Kernel'),
      attachWebSocket: envBool('HTTP_ATTACH_WS', parseBool(rawServer.attachWebSocket ?? rawIntegration.attachWebSocket, true)),
      websocketUpgradePriority: envInt('HTTP_WS_UPGRADE_PRIORITY', toInteger(rawIntegration.websocketUpgradePriority, -1_000)),
      delegateSecurity: envBool('HTTP_SERVER_DELEGATE_SECURITY', parseBool(rawIntegration.delegateSecurity, true)),
      delegateCors: envBool('HTTP_SERVER_DELEGATE_CORS', parseBool(rawIntegration.delegateCors, true)),
      delegateRateLimit: envBool('HTTP_SERVER_DELEGATE_RATE_LIMIT', parseBool(rawIntegration.delegateRateLimit, true)),
      delegateBody: envBool('HTTP_SERVER_DELEGATE_BODY', parseBool(rawIntegration.delegateBody, true)),
      bridgeEvents: envBool('HTTP_SERVER_BRIDGE_EVENTS', parseBool(rawIntegration.bridgeEvents, true)),
      bridgeRequestEvents: envBool('HTTP_SERVER_BRIDGE_REQUEST_EVENTS', parseBool(rawIntegration.bridgeRequestEvents, false)),
      requestScope: envBool('HTTP_SERVER_REQUEST_SCOPE', parseBool(rawIntegration.requestScope, true)),
    },

    runtime: {
      settings: isPlainObject(raw.runtime?.settings) ? cloneValue(raw.runtime.settings) : {},
      files: isPlainObject(raw.files) ? cloneValue(raw.files) : {},
      hooks: isPlainObject(raw.hooks) ? cloneValue(raw.hooks) : {},
    },

    server: {
      host: envString('HTTP_HOST', envString('HOST', rawServer.host || '0.0.0.0')),
      port: envInt('HTTP_PORT', envInt('PORT', toInteger(rawServer.port, 3000, { min: 0 })), { min: 0, max: 65_535 }),
      backlog: envInt('HTTP_BACKLOG', toInteger(rawServer.backlog, undefined, { min: 1 }), { min: 1 }),
      exclusive: envBool('HTTP_EXCLUSIVE', parseBool(rawServer.exclusive, false)),
      reusePort: envBool('HTTP_REUSE_PORT', parseBool(rawServer.reusePort, false)),
      noDelay: envBool('HTTP_NO_DELAY', rawServer.noDelay !== false),
      requireHostHeader: envBool('HTTP_REQUIRE_HOST', parseBool(rawServer.requireHostHeader, profile !== 'compat' && profile !== 'ultra')),
      insecureHTTPParser: envBool('HTTP_INSECURE_PARSER', parseBool(rawServer.insecureHTTPParser, false)),
      joinDuplicateHeaders: envBool('HTTP_JOIN_DUPLICATE_HEADERS', parseBool(rawServer.joinDuplicateHeaders, false)),
      fastPath: envBool('HTTP_FAST_PATH', parseBool(rawServer.fastPath, profile === 'ultra')),
      timeouts: {
        headersTimeout: parseDurationMs(firstDefined(envString('HTTP_HEADERS_TIMEOUT_MS'), envString('HTTP_HEADERS_TIMEOUT'), rawTimeouts.headersTimeout, rawServer.headersTimeout), 15_000),
        requestTimeout,
        keepAliveTimeout: parseDurationMs(firstDefined(envString('HTTP_KEEP_ALIVE_TIMEOUT_MS'), envString('HTTP_KEEP_ALIVE_TIMEOUT'), rawTimeouts.keepAliveTimeout, rawServer.keepAliveTimeout), 5_000),
        socketTimeout: parseDurationMs(firstDefined(envString('HTTP_SOCKET_TIMEOUT_MS'), envString('HTTP_SOCKET_TIMEOUT'), rawTimeouts.socketTimeout, rawServer.timeout), 0),
        connectionsCheckingInterval: parseDurationMs(firstDefined(envString('HTTP_CONNECTION_CHECK_INTERVAL_MS'), rawTimeouts.connectionsCheckingInterval), 30_000),
        handlerTimeout,
        timeoutDestroyDelay: parseDurationMs(firstDefined(envString('HTTP_TIMEOUT_DESTROY_DELAY_MS'), rawTimeouts.timeoutDestroyDelay), 1_000),
      },
      limits: {
        maxHeaderSize: parseBytes(firstDefined(envString('HTTP_MAX_HEADER_BYTES'), rawLimits.maxHeaderSize, rawServer.maxHeaderSize), 16 * 1024),
        maxHeadersCount: envInt('HTTP_MAX_HEADERS', envInt('HTTP_MAX_HEADERS_COUNT', toInteger(rawLimits.maxHeadersCount ?? rawServer.maxHeadersCount, 100, { min: 0 })), { min: 0 }),
        maxRequestTargetBytes: parseBytes(firstDefined(envString('HTTP_MAX_TARGET_BYTES'), rawLimits.maxRequestTargetBytes), 16 * 1024),
        maxPathSegments: envInt('HTTP_MAX_PATH_SEGMENTS', toInteger(rawLimits.maxPathSegments, 256, { min: 0 }), { min: 0 }),
        maxActiveRequests: envInt('HTTP_MAX_ACTIVE_REQUESTS', toInteger(rawLimits.maxActiveRequests, 0, { min: 0 }), { min: 0 }),
        maxConnections: envInt('HTTP_MAX_CONNECTIONS', toInteger(rawLimits.maxConnections, 0, { min: 0 }), { min: 0 }),
        maxRequestsPerSocket: envInt('HTTP_MAX_REQUESTS_PER_SOCKET', toInteger(rawLimits.maxRequestsPerSocket, 1_000, { min: 0 }), { min: 0 }),
      },
      gracefulShutdown: {
        timeoutMs: gracefulTimeout,
        retryAfterSeconds: envInt('HTTP_RETRY_AFTER_SECONDS', toInteger(rawGraceful.retryAfterSeconds ?? rawServer.retryAfterSeconds, 1, { min: 0 }), { min: 0 }),
        closeUpgrades: envBool('HTTP_CLOSE_UPGRADES', rawGraceful.closeUpgrades !== false),
        force: envBool('HTTP_FORCE_CLOSE', rawGraceful.force !== false),
      },
      tls: {
        ...cloneValue(rawTls),
        enabled: envBool('HTTP_TLS', parseBool(rawTls.enabled, false)),
        keyPath: envString('HTTP_TLS_KEY', rawTls.keyPath),
        certPath: envString('HTTP_TLS_CERT', rawTls.certPath),
        caPath: envString('HTTP_TLS_CA', rawTls.caPath),
        minVersion: envString('HTTP_TLS_MIN_VERSION', rawTls.minVersion || 'TLSv1.2'),
        requestCert: envBool('HTTP_TLS_REQUEST_CERT', parseBool(rawTls.requestCert, false)),
        rejectUnauthorized: envBool('HTTP_TLS_REJECT_UNAUTHORIZED', rawTls.rejectUnauthorized !== false),
      },
    },

    context: {
      enabled: envBool('HTTP_CONTEXT', parseBool(rawContext.enabled, profile !== 'compat' && profile !== 'ultra')),
      asyncLocalStorage: envBool('HTTP_ASYNC_CONTEXT', parseBool(rawContext.asyncLocalStorage, profile !== 'compat' && profile !== 'ultra')),
      requestIdHeader: exposeRequestId,
      requestId: {
        header: requestIdHeader.toLowerCase(),
        responseHeader: exposeRequestId ? requestIdHeader : 'X-Request-Id',
        trustIncoming: envBool('HTTP_REQUEST_ID_TRUST_INBOUND', rawRequestId.trustInbound ?? rawRequestId.trustIncoming ?? true),
        maxLength: envInt('HTTP_REQUEST_ID_MAX_LENGTH', toInteger(rawRequestId.maxLength, 128, { min: 16, max: 1024 }), { min: 16, max: 1024 }),
      },
    },

    metrics: {
      enabled: envBool('HTTP_METRICS', parseBool(rawMetrics.enabled, true)),
      prefix: envString('HTTP_METRICS_PREFIX', rawMetrics.prefix || 'rawnode_http'),
      maxRouteLabels: envInt('HTTP_METRICS_MAX_ROUTES', envInt('HTTP_METRICS_MAX_ROUTE_LABELS', toInteger(rawMetrics.maxRouteLabels, 1024, { min: 1 })), { min: 1 }),
    },

    eventLoop: {
      enabled: envBool('HTTP_EVENT_LOOP_METRICS', parseBool(rawEventLoop.enabled, production)),
      resolution: envInt('HTTP_EVENT_LOOP_RESOLUTION_MS', toInteger(rawEventLoop.resolution, 20, { min: 1 }), { min: 1 }),
    },

    diagnostics: {
      historyLimit: envInt('HTTP_DIAGNOSTIC_HISTORY', toInteger(rawDiagnostics.historyLimit, 256, { min: 0 }), { min: 0 }),
    },

    security: {
      headers: {
        ...cloneValue(rawHeaders),
        enabled: securityHeadersEnabled,
        hsts: hstsEnabled ? {
          maxAge: envInt('HTTP_HSTS_MAX_AGE', toInteger(rawHeaders.hsts?.maxAge ?? rawHeaders.hstsMaxAge, 31_536_000, { min: 0 }), { min: 0 }),
          includeSubDomains: envBool('HTTP_HSTS_INCLUDE_SUBDOMAINS', parseBool(rawHeaders.hsts?.includeSubDomains, true)),
          preload: envBool('HTTP_HSTS_PRELOAD', parseBool(rawHeaders.hsts?.preload, false)),
        } : false,
        referrerPolicy: envString('HTTP_REFERRER_POLICY', rawHeaders.referrerPolicy || 'strict-origin-when-cross-origin'),
        contentSecurityPolicy: rawHeaders.contentSecurityPolicy || envString('HTTP_CSP', false),
      },
      trustedProxy: {
        ...cloneValue(rawTrustedProxy),
        enabled: trustedProxyEnabled,
        trust: trustedProxyTrust,
      },
      hostPolicy: {
        ...cloneValue(rawHostPolicy),
        enabled: envBool('HTTP_HOST_POLICY', parseBool(rawHostPolicy.enabled, false)),
        allowed: normalizeList(firstDefined(envString('HTTP_ALLOWED_HOSTS'), rawHostPolicy.allowed, rawHostPolicy.hosts)),
      },
      requestLimits: {
        ...cloneValue(rawRequestLimits),
        enabled: envBool('HTTP_REQUEST_LIMITS', parseBool(rawRequestLimits.enabled, profile !== 'compat')),
        maxUrlBytes: parseBytes(firstDefined(envString('HTTP_MAX_TARGET_BYTES'), rawRequestLimits.maxUrlBytes), 16 * 1024),
        maxHeaderBytes: parseBytes(firstDefined(envString('HTTP_MAX_HEADER_BYTES'), rawRequestLimits.maxHeaderBytes), 16 * 1024),
        maxHeaders: envInt('HTTP_MAX_HEADERS', toInteger(rawRequestLimits.maxHeaders, 100, { min: 1 }), { min: 1 }),
        maxContentLength: parseBytes(firstDefined(envString('HTTP_BODY_MAX_BYTES'), envString('HTTP_JSON_MAX_BYTES'), rawRequestLimits.maxContentLength), jsonMaxBytes),
        maxPathSegments: envInt('HTTP_MAX_PATH_SEGMENTS', toInteger(rawRequestLimits.maxPathSegments, 256, { min: 1 }), { min: 1 }),
      },
    },

    cors: {
      ...cloneValue(rawCors),
      enabled: envBool('HTTP_CORS', parseBool(rawCors.enabled, corsOrigins.length > 0)),
      origins: corsOrigins.length === 1 && corsOrigins[0] === '*' ? '*' : corsOrigins,
      credentials: envBool('HTTP_CORS_CREDENTIALS', envBool('HTTP_CORS_API_CREDENTIALS', envBool('CORS_CREDENTIALS', parseBool(rawCors.credentials, false)))),
      methods: normalizeList(firstDefined(envString('HTTP_CORS_METHODS'), rawCors.methods), ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']),
      allowedHeaders: normalizeList(firstDefined(envString('HTTP_CORS_HEADERS'), rawCors.allowedHeaders, rawCors.headers), ['Content-Type', 'Authorization', 'X-Requested-With', 'X-CSRF-Token']),
      exposedHeaders: normalizeList(firstDefined(envString('HTTP_CORS_EXPOSED_HEADERS'), rawCors.exposedHeaders), [requestIdHeader]),
      maxAge: envInt('HTTP_CORS_MAX_AGE', toInteger(rawCors.maxAge, 600, { min: 0 }), { min: 0 }),
      reject: envBool('HTTP_CORS_REJECT', parseBool(rawCors.reject, false)),
    },

    rateLimit: {
      ...cloneValue(rawRateLimit),
      enabled: rateLimitEnabled && rateLimitMax > 0,
      max: Math.max(1, rateLimitMax || 1),
      windowMs: parseDurationMs(firstDefined(envString('HTTP_RATE_LIMIT_WINDOW_MS'), envString('HTTP_RATE_LIMIT_WINDOW'), rawRateLimit.windowMs, rawRateLimit.window), 60_000),
      maxEntries: envInt('HTTP_RATE_LIMIT_MEMORY_MAX_KEYS', toInteger(rawRateLimit.maxEntries ?? rawRateLimit.memory?.maxKeys, 250_000, { min: 1 }), { min: 1 }),
      standardHeaders: envBool('HTTP_RATE_LIMIT_STANDARD_HEADERS', rawRateLimit.standardHeaders !== false),
      passOnStoreError: envBool('HTTP_RATE_LIMIT_PASS_ON_ERROR', parseBool(rawRateLimit.passOnStoreError, false)),
      includeRoute: envBool('HTTP_RATE_LIMIT_INCLUDE_ROUTE', parseBool(rawRateLimit.includeRoute, true)),
    },

    compression: {
      ...cloneValue(rawCompression),
      enabled: envBool('HTTP_COMPRESSION_ENABLED', envBool('HTTP_COMPRESSION', parseBool(rawCompression.enabled, false))),
      minBytes: parseBytes(firstDefined(envString('HTTP_COMPRESSION_MIN_BYTES'), rawCompression.minBytes), 1024),
      probeBytes: parseBytes(firstDefined(envString('HTTP_COMPRESSION_PROBE_BYTES'), rawCompression.probeBytes), 16 * 1024),
      encodings: normalizeList(firstDefined(envString('HTTP_COMPRESSION_ENCODINGS'), rawCompression.encodings), ['br', 'gzip']),
    },

    accessLog: {
      ...cloneValue(rawAccessLog),
      enabled: envBool('HTTP_ACCESS_LOG', parseBool(rawAccessLog.enabled, production)),
      slowMs: parseDurationMs(firstDefined(envString('HTTP_ACCESS_LOG_SLOW_MS'), rawAccessLog.slowMs), 250),
      sampleRate: Number(firstDefined(envString('HTTP_ACCESS_LOG_SAMPLE_RATE'), rawAccessLog.sampleRate, 1)),
      includeQuery: envBool('HTTP_ACCESS_LOG_QUERY', parseBool(rawAccessLog.includeQuery, false)),
      skip: normalizeList(firstDefined(envString('HTTP_ACCESS_LOG_SKIP'), rawAccessLog.skip), []),
    },

    body: {
      ...cloneValue(rawBody),
      mount: envBool('HTTP_SERVER_BODY_PARSER', parseBool(rawBody.mount, false)),
      maxBytes: jsonMaxBytes,
      asyncThresholdBytes: jsonAsyncThreshold,
      timeoutMs: parseDurationMs(firstDefined(envString('HTTP_BODY_TIMEOUT'), rawBody.timeoutMs), requestTimeout),
      strictJson: envBool('HTTP_JSON_STRICT', parseBool(rawBody.strictJson ?? rawBody.json?.strict, false)),
      cacheSmall: envBool('HTTP_JSON_CACHE_SMALL', parseBool(rawBody.cacheSmall, false)),
      workers: envInt('HTTP_JSON_WORKERS', toInteger(rawBody.workers, undefined, { min: 1 }), { min: 1 }),
      workerMaxPending: envInt('HTTP_JSON_WORKER_MAX_PENDING', toInteger(rawBody.workerMaxPending, undefined, { min: 1 }), { min: 1 }),
      urlencoded: rawBody.urlencoded !== false,
      text: parseBool(rawBody.text, false),
      raw: parseBool(rawBody.raw, false),
      ndjson: parseBool(rawBody.ndjson, false),
      multipart: parseBool(rawBody.multipart, false),
    },

    management: {
      ...cloneValue(rawManagement),
      enabled: envBool('HTTP_SERVER_INTERNAL_ROUTES', envBool('HTTP_INTERNAL_ROUTES', parseBool(rawManagement.enabled, false))),
      healthPath: normalizePath(envString('HTTP_HEALTH_PATH', rawManagement.healthPath || rawManagement.livePath), '/health'),
      readyPath: normalizePath(envString('HTTP_READY_PATH', rawManagement.readyPath), '/ready'),
      metricsPath: normalizePath(envString('HTTP_METRICS_PATH', rawManagement.metricsPath), '/metrics'),
      metrics: envBool('HTTP_METRICS_ROUTE', parseBool(rawManagement.metrics, false)),
      token: envString('HTTP_MANAGEMENT_TOKEN', envString('HTTP_METRICS_TOKEN', rawManagement.token)),
      public: envBool('HTTP_MANAGEMENT_PUBLIC', parseBool(rawManagement.public, false)),
      allowLoopback: envBool(
        'HTTP_MANAGEMENT_LOOPBACK',
        rawManagement.allowLoopback === undefined ? !production : rawManagement.allowLoopback !== false,
      ),
      hideUnauthorized: envBool('HTTP_MANAGEMENT_HIDE_UNAUTHORIZED', rawManagement.hideUnauthorized !== false),
      deepReady: envBool('HTTP_READY_DEEP', rawManagement.deepReady !== false),
    },

    signals: {
      ...cloneValue(rawSignals),
      enabled: envBool('HTTP_SERVER_HANDLE_SIGNALS', parseBool(rawSignals.enabled, false)),
      signals: normalizeList(firstDefined(envString('HTTP_SHUTDOWN_SIGNALS'), rawSignals.signals), ['SIGTERM', 'SIGINT']),
      timeoutMs: gracefulTimeout,
      forceExit: envBool('HTTP_SIGNAL_FORCE_EXIT', parseBool(rawSignals.forceExit, false)),
      setExitCode: envBool('HTTP_SIGNAL_SET_EXIT_CODE', rawSignals.setExitCode !== false),
    },
  };

  settings.accessLog.sampleRate = Number.isFinite(settings.accessLog.sampleRate)
    ? Math.max(0, Math.min(1, settings.accessLog.sampleRate))
    : 1;

  return deepFreeze(settings);
}

/* -------------------------------------------------------------------------- */
/* Upgrade bridge                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Adapt `server.on('upgrade', handler)` consumers to the managed server's
 * explicit upgrade registry. This prevents two independent `upgrade` listeners
 * from racing and destroying the same socket.
 */
export function createUpgradeBridge(server, options = {}) {
  if (!server || typeof server.registerUpgrade !== 'function') return server;

  // Map the consumer-visible listener to the managed registry disposer.  A
  // `once()` wrapper is deliberately stored under the original listener so
  // `off('upgrade', original)` behaves exactly like EventEmitter.
  const registrations = new Map();
  const priority = Number(options.priority ?? -1_000);

  const register = (key, handler) => {
    const dispose = server.registerUpgrade('*', handler, { priority });
    registrations.set(key, { dispose, handler });
  };

  const bridge = {
    raw: server,

    on(event, listener) {
      if (event !== 'upgrade') {
        server.on?.(event, listener);
        return this;
      }
      if (typeof listener !== 'function' || registrations.has(listener)) return this;
      register(listener, listener);
      return this;
    },

    once(event, listener) {
      if (event !== 'upgrade') {
        server.once?.(event, listener);
        return this;
      }
      if (typeof listener !== 'function' || registrations.has(listener)) return this;
      let fired = false;
      const wrapped = (...args) => {
        if (fired) return undefined;
        fired = true;
        this.off('upgrade', listener);
        return listener(...args);
      };
      register(listener, wrapped);
      return this;
    },

    off(event, listener) {
      if (event !== 'upgrade') {
        server.off?.(event, listener);
        return this;
      }
      const record = registrations.get(listener);
      if (record) {
        registrations.delete(listener);
        try { record.dispose(); } catch {}
      }
      return this;
    },

    removeListener(event, listener) { return this.off(event, listener); },

    removeAllListeners(event = undefined) {
      if (event === undefined || event === 'upgrade') {
        for (const record of registrations.values()) {
          try { record.dispose(); } catch {}
        }
        registrations.clear();
      }
      if (event !== 'upgrade') server.removeAllListeners?.(event);
      return this;
    },

    address() { return server.address?.() || null; },
    get listening() { return server.listening === true; },
    get closed() { return server._rawnodeState?.closed === true; },

    dispose() {
      this.removeAllListeners('upgrade');
      return this;
    },
  };

  return bridge;
}

/* -------------------------------------------------------------------------- */
/* Managed framework transport                                                */
/* -------------------------------------------------------------------------- */

export class RawNodeHttpServerManager {
  constructor(frameworkApp, runtime, settings, options = {}) {
    if (!frameworkApp) throw new TypeError('RawNodeHttpServerManager requires the framework application.');
    if (!runtime || typeof runtime.handle !== 'function') throw new TypeError('RawNodeHttpServerManager requires a rawnode-http-server application.');

    this.app = frameworkApp;
    this.runtime = runtime;
    this.settings = settings;
    this.logger = createLogger(options.logger || safeResolve(frameworkApp, 'logger', console));

    this.server = null;
    this.sockets = new Set();
    this.listening = false;
    this.draining = false;
    this.closed = false;
    this.startedAt = null;
    this.createdAt = Date.now();
    this.lastError = null;

    this._ownedByRuntime = false;
    this._createPromise = null;
    this._listenPromise = null;
    this._closePromise = null;
    this._nodeHandlers = new Map();
    this._externalActiveRequests = 0;
    this._serverListeners = [];
    this._pendingUpgrades = [];
    this._upgradeDisposers = [];
    this._upgradeBridge = null;
    this._wsTarget = null;
    this._wsService = null;
  }

  configure(settings) {
    if (this.server || this.listening) {
      throw new HttpServerProviderError('HTTP server settings cannot be replaced after server creation.', {
        code: 'HTTP_SERVER_ALREADY_CREATED',
      });
    }
    this.settings = settings;
    return this;
  }

  nodeHandler(options = {}) {
    const transport = String(options.transport || 'rawnode-framework');
    if (!this._nodeHandlers.has(transport)) {
      const dispatch = createNodeHandler(this.runtime, {
        ...options,
        transport,
      });

      // Existing-server adoption cannot use createHttp1Server's native request
      // gate, so mirror the two lifecycle-critical policies here: reject new
      // work while draining and bound concurrent requests. Ordinary request
      // target/header/body policy still runs through the transport middleware.
      const handler = (req, res) => {
        const limits = this.settings.server.limits || {};
        const graceful = this.settings.server.gracefulShutdown || {};
        const maxActive = Math.max(0, Number(limits.maxActiveRequests) || 0);

        if (this.draining) {
          return this._rejectExternalRequest(req, res, 503, 'HTTP_SERVER_DRAINING', graceful.retryAfterSeconds);
        }
        if (maxActive > 0 && this._externalActiveRequests >= maxActive) {
          return this._rejectExternalRequest(req, res, 503, 'HTTP_SERVER_OVERLOADED', graceful.retryAfterSeconds);
        }

        this._externalActiveRequests++;
        let finalized = false;
        const finalize = () => {
          if (finalized) return;
          finalized = true;
          this._externalActiveRequests = Math.max(0, this._externalActiveRequests - 1);
          res.off?.('finish', finalize);
          res.off?.('close', finalize);
        };
        res.once?.('finish', finalize);
        res.once?.('close', finalize);

        try {
          return dispatch(req, res);
        } catch (error) {
          finalize();
          throw error;
        }
      };

      this._nodeHandlers.set(transport, handler);
    }
    return this._nodeHandlers.get(transport);
  }

  handler(options = {}) { return this.nodeHandler(options); }

  async create(overrides = {}) {
    if (this.server) return this.server;
    if (this._createPromise) return this._createPromise;
    this._assertEnabled();

    this._createPromise = (async () => {
      const options = deepMerge(this.settings.server, overrides || {});
      const https = await this._loadTls(options.tls || {});
      const server = this.runtime.createServer({
        timeouts: options.timeouts,
        limits: options.limits,
        gracefulShutdown: options.gracefulShutdown,
        https,
        noDelay: options.noDelay,
        requireHostHeader: options.requireHostHeader,
        insecureHTTPParser: options.insecureHTTPParser,
        joinDuplicateHeaders: options.joinDuplicateHeaders,
        fastPath: options.fastPath,
      });

      this._ownedByRuntime = true;
      this._bindServer(server);
      await this._attachWebSocket(server);
      this._applyPendingUpgrades(server);
      return server;
    })().catch((error) => {
      this._createPromise = null;
      this.lastError = error;
      throw error;
    });

    return this._createPromise;
  }

  async adopt(server, options = {}) {
    if (!server || typeof server.on !== 'function') {
      throw new TypeError('http.server.adopt(server) requires a Node HTTP server/EventEmitter.');
    }
    if (this.server && this.server !== server) {
      throw new HttpServerProviderError('A different HTTP server is already attached.', {
        code: 'HTTP_SERVER_ALREADY_ATTACHED',
      });
    }

    this._ownedByRuntime = options.ownedByRuntime === true;
    this._bindServer(server);
    this._applyExternalServerOptions(server, deepMerge(this.settings.server, options.server || {}));
    if (options.attachWebSocket !== false) await this._attachWebSocket(server);
    this._applyPendingUpgrades(server);
    return server;
  }

  async listen(port = undefined, host = undefined, overrides = {}) {
    if (this._listenPromise) return this._listenPromise;
    this._assertEnabled();

    let listenOptions;
    let serverOverrides = overrides || {};

    if (isPlainObject(port)) {
      const input = { ...port };
      serverOverrides = isPlainObject(input.server) ? input.server : {};
      delete input.server;
      listenOptions = input;
    } else {
      listenOptions = {
        port: port ?? this.settings.server.port,
        host: host ?? this.settings.server.host,
      };
      if (this.settings.server.backlog != null) listenOptions.backlog = this.settings.server.backlog;
      if (this.settings.server.exclusive === true) listenOptions.exclusive = true;
      if (this.settings.server.reusePort === true) listenOptions.reusePort = true;
    }

    const resolvedPort = Number(listenOptions.port);
    if (!Number.isInteger(resolvedPort) || resolvedPort < 0 || resolvedPort > 65_535) {
      throw new HttpServerProviderError(`Invalid HTTP port [${listenOptions.port}].`, {
        code: 'HTTP_SERVER_INVALID_PORT',
        details: { port: listenOptions.port },
      });
    }
    listenOptions.port = resolvedPort;

    this._listenPromise = (async () => {
      const server = await this.create(serverOverrides);
      if (!server.listening) {
        server.listen(listenOptions);
        if (typeof server.whenListening === 'function') await server.whenListening();
        else await waitForServerEvent(server, 'listening');
      }
      await this.runtime.ready();
      this.listening = true;
      this.draining = false;
      this.startedAt ||= Date.now();
      return server;
    })().catch((error) => {
      this._listenPromise = null;
      this.lastError = error;
      throw error;
    });

    return this._listenPromise;
  }

  async start(...args) { return this.listen(...args); }

  registerUpgrade(path, handler, options = {}) {
    if (typeof path === 'function') {
      options = handler || {};
      handler = path;
      path = '*';
    }
    if (typeof handler !== 'function') throw new TypeError('registerUpgrade(path, handler) requires a handler function.');

    const record = { path: String(path || '*'), handler, options: { ...options }, disposed: false, dispose: null };
    this._pendingUpgrades.push(record);
    if (this.server) this._applyUpgradeRecord(this.server, record);

    return () => {
      if (record.disposed) return false;
      record.disposed = true;
      try { record.dispose?.(); } catch {}
      const index = this._pendingUpgrades.indexOf(record);
      if (index !== -1) this._pendingUpgrades.splice(index, 1);
      return true;
    };
  }

  async reloadTls(tls = this.settings.server.tls) {
    if (!this.server || typeof this.server.reloadTls !== 'function') {
      throw new HttpServerProviderError('TLS reload is available only after an HTTPS server has been created.', {
        code: 'HTTP_TLS_RELOAD_UNAVAILABLE',
      });
    }
    const context = await this._loadTls({ ...tls, enabled: true });
    this.server.reloadTls(context);
    this._dispatch('http:server:tls-reloaded', { at: Date.now() });
    return this.server;
  }

  async drain(options = {}) {
    if (!this.server) return this.health();
    this.draining = true;
    this._dispatch('http:server:draining', this.health());

    if (typeof this.server.gracefulClose === 'function') {
      await this.server.gracefulClose({
        timeoutMs: options.timeoutMs ?? this.settings.server.gracefulShutdown.timeoutMs,
        force: options.force ?? this.settings.server.gracefulShutdown.force,
        closeUpgrades: options.closeUpgrades ?? this.settings.server.gracefulShutdown.closeUpgrades,
      });
    } else {
      await this._closeExternalServer(options);
    }

    this.listening = false;
    this._dispatch('http:server:drained', this.health());
    return this.health();
  }

  async close(options = {}) {
    if (this._closePromise) return this._closePromise;
    if (this.closed) return this.health();

    this._closePromise = (async () => {
      this._detachWebSocket();
      if (this.server) await this.drain(options);
      await this.runtime.close({
        timeoutMs: options.timeoutMs ?? this.settings.server.gracefulShutdown.timeoutMs,
        closeSharedWorkers: options.closeSharedWorkers !== false,
      });
      this._removeServerListeners();
      for (const dispose of this._upgradeDisposers.splice(0)) {
        try { dispose(); } catch {}
      }
      this._upgradeBridge?.dispose?.();
      this._upgradeBridge = null;
      this.server = null;
      this.sockets.clear();
      this.listening = false;
      this.draining = false;
      this.closed = true;
      this._dispatch('http:server:closed', this.health());
      return this.health();
    })().catch((error) => {
      this.lastError = error;
      throw error;
    });

    return this._closePromise;
  }

  address() { return this.server?.address?.() || null; }

  health() {
    const native = this.server?.health?.() || {
      ok: !this.closed,
      live: !this.closed,
      ready: !!this.server?.listening && !this.draining,
      draining: this.draining,
      listening: !!this.server?.listening,
      activeConnections: this.sockets.size,
    };
    const runtime = this.runtime.health?.() || null;
    return {
      ok: this.settings.enabled !== false && native.ok !== false && runtime?.ok !== false,
      live: !this.closed,
      ready: this.settings.enabled !== false && this.runtime._ready === true && native.ready !== false && !this.draining,
      enabled: this.settings.enabled,
      listening: !!this.server?.listening,
      draining: this.draining || native.draining === true,
      closed: this.closed,
      address: this.address(),
      uptimeMs: this.startedAt ? Date.now() - this.startedAt : 0,
      server: native,
      runtime,
    };
  }

  metrics(format = 'snapshot') {
    if (format === 'prometheus') return this.runtime.metrics?.('prometheus') || '';
    return {
      ...(this.runtime.metrics?.() || {}),
      transport: {
        listening: !!this.server?.listening,
        draining: this.draining,
        sockets: this.sockets.size,
        activeExternalRequests: this._externalActiveRequests,
        address: this.address(),
        uptimeMs: this.startedAt ? Date.now() - this.startedAt : 0,
      },
    };
  }

  diagnostics() {
    return {
      manager: {
        enabled: this.settings.enabled,
        profile: this.settings.profile,
        listening: !!this.server?.listening,
        draining: this.draining,
        closed: this.closed,
        ownedByRuntime: this._ownedByRuntime,
        address: this.address(),
        sockets: this.sockets.size,
        activeExternalRequests: this._externalActiveRequests,
        pendingUpgrades: this._pendingUpgrades.filter((entry) => !entry.disposed).length,
        websocketAttached: !!this._wsTarget,
        lastError: this.lastError ? {
          name: this.lastError.name,
          code: this.lastError.code,
          message: this.lastError.message,
        } : null,
      },
      runtime: this.runtime.diagnostics?.() || null,
      server: this.server?.diagnostics?.() || null,
    };
  }

  async _loadTls(tls) {
    if (!tls?.enabled) return null;
    const output = { ...tls };
    delete output.enabled;

    if (!output.key && output.keyPath) output.key = await readFile(output.keyPath);
    if (!output.cert && output.certPath) output.cert = await readFile(output.certPath);
    if (!output.ca && output.caPath) output.ca = await readFile(output.caPath);

    delete output.keyPath;
    delete output.certPath;
    delete output.caPath;

    if (!output.key || !output.cert) {
      throw new HttpServerProviderError('HTTPS requires both a TLS key and certificate.', {
        code: 'HTTP_TLS_CONFIGURATION_INVALID',
      });
    }
    return output;
  }

  _bindServer(server) {
    if (this.server === server) return server;
    this._removeServerListeners();
    this.server = server;
    this.closed = false;
    this.draining = !!server.draining;
    this.listening = server.listening === true;
    this.sockets = server?._rawnodeState?.sockets || this.sockets || new Set();

    const onListening = () => {
      this.listening = true;
      this.draining = false;
      this.startedAt ||= Date.now();
      this._dispatch('http:server:listening', {
        address: this.address(),
        profile: this.settings.profile,
      });
    };
    const onClose = () => {
      this.listening = false;
      this._dispatch('http:server:native-closed', { address: this.address() });
    };
    const onError = (error) => {
      this.lastError = error;
      this._dispatch('http:server:error', error, { address: this.address() });
    };
    const onConnection = (socket) => {
      if (server?._rawnodeState?.sockets) return;
      this.sockets.add(socket);
      socket.once?.('close', () => this.sockets.delete(socket));
    };

    server.on?.('listening', onListening);
    server.on?.('close', onClose);
    server.on?.('error', onError);
    server.on?.('connection', onConnection);
    this._serverListeners.push(
      [server, 'listening', onListening],
      [server, 'close', onClose],
      [server, 'error', onError],
      [server, 'connection', onConnection],
    );
    return server;
  }

  _removeServerListeners() {
    for (const [server, event, listener] of this._serverListeners.splice(0)) {
      try { server.off?.(event, listener); } catch {}
    }
  }

  _applyExternalServerOptions(server, options) {
    const timeouts = options.timeouts || {};
    const limits = options.limits || {};
    if (Number.isFinite(Number(timeouts.requestTimeout))) server.requestTimeout = Number(timeouts.requestTimeout);
    if (Number.isFinite(Number(timeouts.headersTimeout))) server.headersTimeout = Number(timeouts.headersTimeout);
    if (Number.isFinite(Number(timeouts.keepAliveTimeout))) server.keepAliveTimeout = Number(timeouts.keepAliveTimeout);
    if (Number.isFinite(Number(timeouts.socketTimeout))) server.timeout = Number(timeouts.socketTimeout);
    if (Number.isFinite(Number(timeouts.connectionsCheckingInterval)) && 'connectionsCheckingInterval' in server) {
      server.connectionsCheckingInterval = Number(timeouts.connectionsCheckingInterval);
    }
    if (Number.isFinite(Number(limits.maxHeadersCount))) server.maxHeadersCount = Number(limits.maxHeadersCount);
    if (Number.isFinite(Number(limits.maxRequestsPerSocket))) server.maxRequestsPerSocket = Number(limits.maxRequestsPerSocket);
    if (Number(limits.maxConnections) > 0) server.maxConnections = Number(limits.maxConnections);
  }

  async _attachWebSocket(server) {
    if (!this.settings.integration.attachWebSocket || this._wsTarget) return null;
    const attach = safeResolve(this.app, 'ws.attach') || safeResolve(this.app, 'websocket.attach');
    const ws = safeResolve(this.app, 'ws') || safeResolve(this.app, 'websocket');
    if (typeof attach !== 'function' && typeof ws?.attach !== 'function') return null;

    const target = typeof server.registerUpgrade === 'function'
      ? createUpgradeBridge(server, { priority: this.settings.integration.websocketUpgradePriority })
      : server;

    try {
      this._wsService = typeof attach === 'function' ? attach(target) : ws.attach(target);
      this._wsTarget = target;
      if (target !== server) this._upgradeBridge = target;
      this._dispatch('http:server:websocket-attached', { managedUpgradeRegistry: target !== server });
      return this._wsService;
    } catch (error) {
      this.lastError = error;
      if (this.settings.failFast) throw error;
      this.logger.warn('[HttpServerServiceProvider] WebSocket attachment failed.', {
        error: error?.message || String(error),
      });
      return null;
    }
  }

  _detachWebSocket() {
    if (!this._wsTarget) return;
    try { this._wsService?.detach?.(this._wsTarget); } catch {}
    try { this._upgradeBridge?.dispose?.(); } catch {}
    this._wsTarget = null;
    this._wsService = null;
  }

  _applyPendingUpgrades(server) {
    for (const record of this._pendingUpgrades) this._applyUpgradeRecord(server, record);
  }

  _applyUpgradeRecord(server, record) {
    if (record.disposed || record.dispose) return;
    if (typeof server.registerUpgrade === 'function') {
      record.dispose = server.registerUpgrade(record.path, record.handler, record.options);
      this._upgradeDisposers.push(record.dispose);
      return;
    }

    const listener = (req, socket, head) => {
      const pathname = String(req?.url || '/').split('?', 1)[0];
      if (record.path !== '*' && pathname !== record.path) return;
      return record.handler(req, socket, head, server);
    };
    server.on?.('upgrade', listener);
    record.dispose = () => server.off?.('upgrade', listener);
    this._upgradeDisposers.push(record.dispose);
  }

  async _closeExternalServer(options = {}) {
    const server = this.server;
    if (!server) return;
    const timeoutMs = Number(options.timeoutMs ?? this.settings.server.gracefulShutdown.timeoutMs) || 0;
    server.closeIdleConnections?.();

    let timer = null;
    const close = new Promise((resolve, reject) => {
      if (!server.listening) return resolve();
      server.close((error) => error ? reject(error) : resolve());
    });
    const timeout = timeoutMs > 0
      ? new Promise((resolve) => {
          timer = setTimeout(() => {
            if (options.force ?? this.settings.server.gracefulShutdown.force) {
              server.closeAllConnections?.();
              for (const socket of this.sockets) socket.destroy?.();
            }
            resolve();
          }, timeoutMs);
          timer.unref?.();
        })
      : new Promise(() => {});

    await Promise.race([close, timeout]);
    if (timer) clearTimeout(timer);
  }


  _rejectExternalRequest(req, res, status, code, retryAfterSeconds = 1) {
    if (res.writableEnded) return undefined;
    const retryAfter = Math.max(1, Number(retryAfterSeconds) || 1);
    res.statusCode = status;
    res.setHeader?.('connection', 'close');
    res.setHeader?.('retry-after', String(retryAfter));
    res.setHeader?.('content-type', 'application/json; charset=utf-8');
    const body = JSON.stringify({
      error: status === 503 ? 'Service Unavailable' : 'Request Rejected',
      code,
      requestId: req?.id || null,
    });
    res.setHeader?.('content-length', String(Buffer.byteLength(body)));
    res.end?.(body);
    this._dispatch('http:server:request-rejected', { code, status, url: req?.url });
    return undefined;
  }

  _assertEnabled() {
    if (this.closed) {
      throw new HttpServerProviderError('HTTP server manager is closed.', { code: 'HTTP_SERVER_CLOSED' });
    }
    if (this.settings.enabled === false) {
      throw new HttpServerProviderError('HTTP server is disabled by configuration.', {
        code: 'HTTP_SERVER_DISABLED',
        status: 503,
      });
    }
  }

  _dispatch(event, ...args) {
    dispatchFrameworkEvent(this.app, event, ...args);
  }
}

function waitForServerEvent(server, event) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      server.off?.(event, onEvent);
      server.off?.('error', onError);
    };
    const onEvent = (...args) => { cleanup(); resolve(args); };
    const onError = (error) => { cleanup(); reject(error); };
    server.once?.(event, onEvent);
    server.once?.('error', onError);
  });
}

function dispatchFrameworkEvent(app, event, ...args) {
  const events = safeResolve(app, 'events');
  try {
    if (typeof events?.dispatch === 'function') return events.dispatch(event, ...args);
    if (typeof events?.emit === 'function') return events.emit(event, ...args);
  } catch {}
  return undefined;
}

/* -------------------------------------------------------------------------- */
/* Runtime integration                                                        */
/* -------------------------------------------------------------------------- */

function resolveFrameworkHandler(frameworkApp, descriptor) {
  if (typeof descriptor !== 'string') return null;
  const separator = descriptor.lastIndexOf('@');
  const binding = separator === -1 ? descriptor : descriptor.slice(0, separator);
  const method = separator === -1 ? 'handle' : descriptor.slice(separator + 1);
  const target = safeResolve(frameworkApp, binding);
  if (typeof target?.[method] === 'function') return target[method].bind(target);
  if (typeof target === 'function' && method === 'handle') return target;
  return null;
}

function managementGuard(settings) {
  return function rawnodeManagementGuard(req, res, next) {
    if (settings.management.public) return next();

    if (settings.management.token) {
      const authorization = String(req.headers?.authorization || '');
      const bearer = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
      const header = String(req.headers?.[MANAGEMENT_HEADER] || '');
      if (safeTokenEqual(bearer || header, settings.management.token)) return next();
    } else if (settings.management.allowLoopback && isLoopback(remoteAddress(req))) {
      return next();
    }

    if (settings.management.hideUnauthorized) {
      res.status(404).json({ error: 'Not Found', requestId: req.id || null });
      return undefined;
    }
    res.status(401).json({ error: 'Management authentication required', requestId: req.id || null });
    return undefined;
  };
}

function createKernelBridge(frameworkApp, settings) {
  return function frameworkKernelBridge(req, res, next = null) {
    const forwardError = (error) => {
      if (typeof next === 'function') return next(error);
      throw error;
    };

    const kernel = safeResolve(frameworkApp, settings.integration.kernelBinding)
      || safeResolve(frameworkApp, 'kernel')
      || safeResolve(frameworkApp, 'http.kernel');

    if (!kernel || typeof kernel.handle !== 'function') {
      return forwardError(new HttpServerProviderError(
        `Missing MVC HTTP kernel binding [${settings.integration.kernelBinding}].`,
        { code: 'HTTP_KERNEL_NOT_BOUND' },
      ));
    }

    // Keep the legacy RequestIdMiddleware and EventBus context on the same ID as
    // the transport context, without trusting arbitrary oversized input.
    const header = settings.context.requestId.header;
    if (req.id && !req.headers?.[header]) {
      req.headers ||= Object.create(null);
      req.headers[header] = req.id;
    }

    req.frameworkApp = frameworkApp;
    res.frameworkApp = frameworkApp;

    const run = () => kernel.handle(req, res);
    const container = frameworkApp.container;

    try {
      if (settings.integration.requestScope && typeof container?.runInRequestScope === 'function') {
        const scoped = new Map([
          ['request', req],
          ['response', res],
          ['request.raw', req],
          ['response.raw', res],
          ['http.context', req.context || null],
          ['request.id', req.id || null],
        ]);
        const result = container.runInRequestScope(run, scoped);
        if (isPromiseLike(result)) return result.catch(forwardError);
        return result;
      }

      const result = run();
      if (isPromiseLike(result)) return result.catch(forwardError);
      return result;
    } catch (error) {
      return forwardError(error);
    }
  };
}

/* -------------------------------------------------------------------------- */
/* Doctor                                                                     */
/* -------------------------------------------------------------------------- */

export class HttpServerDoctor {
  constructor(app, settings) {
    this.app = app;
    this.settings = settings;
  }

  async run(options = {}) {
    const errors = [];
    const warnings = [];
    const settings = this.settings;

    if (!settings.enabled) warnings.push({ code: 'HTTP_DISABLED', message: 'HTTP transport is disabled.' });
    if (!PROFILES.has(settings.profile)) errors.push({ code: 'HTTP_PROFILE_INVALID', message: `Unknown profile [${settings.profile}].` });
    if (!Number.isInteger(settings.server.port) || settings.server.port < 0 || settings.server.port > 65_535) {
      errors.push({ code: 'HTTP_PORT_INVALID', message: 'HTTP port must be between 0 and 65535.' });
    }
    if (settings.server.tls.enabled && (!(settings.server.tls.key || settings.server.tls.keyPath) || !(settings.server.tls.cert || settings.server.tls.certPath))) {
      errors.push({ code: 'HTTP_TLS_INCOMPLETE', message: 'TLS is enabled but key/certificate material is incomplete.' });
    }
    if (settings.cors.enabled && settings.cors.credentials && (settings.cors.origins === '*' || settings.cors.origins?.includes?.('*'))) {
      errors.push({ code: 'HTTP_CORS_WILDCARD_CREDENTIALS', message: 'Credentialed CORS cannot use wildcard origins.' });
    }
    if (settings.security.hostPolicy.enabled && !settings.security.hostPolicy.allowed.length) {
      errors.push({ code: 'HTTP_HOST_POLICY_EMPTY', message: 'Host policy is enabled without allowed hosts.' });
    }
    if (settings.management.enabled && settings.production && settings.management.public) {
      errors.push({ code: 'HTTP_MANAGEMENT_PUBLIC', message: 'Management routes are public in production.' });
    }
    if (settings.management.enabled && settings.production && !settings.management.public && !settings.management.token) {
      errors.push({
        code: 'HTTP_MANAGEMENT_TOKEN_REQUIRED',
        message: 'Production management routes require HTTP_MANAGEMENT_TOKEN; loopback-only access is a development convenience.',
      });
    }
    if (settings.production && !['enterprise', 'strict'].includes(settings.profile)) {
      warnings.push({ code: 'HTTP_PROFILE_NON_PRODUCTION', message: `Profile [${settings.profile}] is not the recommended production profile.` });
    }
    if (settings.production && settings.server.timeouts.requestTimeout === 0) {
      warnings.push({ code: 'HTTP_REQUEST_TIMEOUT_DISABLED', message: 'Request timeout is disabled in production.' });
    }
    if (settings.production && settings.server.timeouts.handlerTimeout === 0) {
      warnings.push({ code: 'HTTP_HANDLER_TIMEOUT_DISABLED', message: 'Handler timeout is disabled in production.' });
    }
    if (settings.production && settings.security.trustedProxy.enabled && settings.security.trustedProxy.trust === true) {
      warnings.push({ code: 'HTTP_TRUST_PROXY_ALL', message: 'All proxies are trusted. Prefer explicit CIDRs.' });
    }
    if (settings.production && settings.security.headers.hsts && !settings.server.tls.enabled && !settings.security.trustedProxy.enabled) {
      warnings.push({ code: 'HTTP_HSTS_WITHOUT_HTTPS', message: 'HSTS is enabled but neither local TLS nor trusted proxy HTTPS is configured.' });
    }
    if (settings.integration.replaceLegacyManager && !safeHas(this.app, 'http.server')) {
      errors.push({ code: 'HTTP_SERVER_BINDING_MISSING', message: 'The http.server manager binding is missing.' });
    }

    const manager = safeResolve(this.app, 'http.server.manager');
    const report = {
      ok: errors.length === 0,
      timestamp: new Date().toISOString(),
      settings: publicSettings(settings),
      errors,
      warnings,
      health: manager?.health?.() || null,
      diagnostics: options.deep ? manager?.diagnostics?.() || null : undefined,
    };
    return report;
  }
}

export class HttpServerDoctorCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'http:server:doctor';
    this.description = 'Validate RawNode HTTP server configuration, lifecycle, security, and transport health.';
  }

  async handle() {
    const doctor = this.app.resolve('http.server.doctor');
    const report = await doctor.run({ deep: true });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (!report.ok) process.exitCode = 1;
    return report;
  }
}

/* -------------------------------------------------------------------------- */
/* Provider                                                                   */
/* -------------------------------------------------------------------------- */

export class HttpServerServiceProvider {
  static dependencies = ['app'];

  // RouteServiceProvider boots at priority 10. Booting this provider later lets
  // route files register optional native HTTP routes before enterprise profiles
  // freeze/compile the runtime route table.
  static priority = 15;

  constructor(app) {
    this.app = app;
    this._settings = null;
    this._runtime = null;
    this._manager = null;
    this._rateLimitStore = null;
    this._signalManager = null;
    this._eventCleanups = [];
    this._booted = false;
  }

  register() {
    const app = this.app;
    const bootstrapSettings = normalizeHttpServerSettings(safeResolve(app, 'config'));

    // Preserve an already-bound legacy manager before replacing the canonical
    // key. This makes rollout reversible and keeps older integrations available.
    if (bootstrapSettings.integration.replaceLegacyManager && safeHas(app, 'http.server')) {
      const legacy = safeResolve(app, 'http.server');
      if (legacy && !safeHas(app, bootstrapSettings.integration.preserveLegacyBinding)) {
        safeInstance(app, bootstrapSettings.integration.preserveLegacyBinding, legacy);
      }
    }

    safeBind(app, 'http.server.config', () => this._config(), 'transient');
    safeBind(app, 'http.server.settings', () => publicSettings(this._config()), 'transient');
    safeSingleton(app, 'http.server.module', () => rawnodeHttp);

    safeSingleton(app, 'http.server.runtime', () => this._createRuntime(this._config()));
    safeSingleton(app, 'http.runtime', () => app.resolve('http.server.runtime'));

    safeSingleton(app, 'http.server.manager', () => {
      if (!this._manager) {
        this._manager = new RawNodeHttpServerManager(
          app,
          app.resolve('http.server.runtime'),
          this._config(),
          { logger: safeResolve(app, 'logger', console) },
        );
      }
      return this._manager;
    });

    if (bootstrapSettings.integration.replaceLegacyManager) {
      safeSingleton(app, 'http.server', () => app.resolve('http.server.manager'));
    } else if (!safeHas(app, 'http.server')) {
      safeSingleton(app, 'http.server', () => app.resolve('http.server.manager'));
    }

    safeSingleton(app, 'http.handler', () => app.resolve('http.server.manager').nodeHandler({ transport: 'rawnode-framework' }));
    safeSingleton(app, 'http.nodeHandler', () => app.resolve('http.handler'));
    safeSingleton(app, 'http.server.handler', () => app.resolve('http.handler'));

    // First-party middleware factories remain available even when the MVC
    // kernel owns the global middleware stack.
    safeSingleton(app, 'http.server.middleware.trustedProxy', () => trustedProxy(this._config().security.trustedProxy));
    safeSingleton(app, 'http.server.middleware.hostPolicy', () => hostPolicy({ allowed: this._config().security.hostPolicy.allowed }));
    safeSingleton(app, 'http.server.middleware.requestLimits', () => requestLimits(this._config().security.requestLimits));
    safeSingleton(app, 'http.server.middleware.cors', () => cors(this._config().cors));
    safeSingleton(app, 'http.server.middleware.rateLimit', () => this._createRateLimitMiddleware());
    safeSingleton(app, 'http.server.middleware.compression', () => compress(this._config().compression));
    safeSingleton(app, 'http.server.middleware.accessLog', () => this._createAccessLogMiddleware());

    safeSingleton(app, 'http.server.parsers', () => this._parserFactories());
    safeSingleton(app, 'http.server.doctor', () => new HttpServerDoctor(app, this._config()));
    safeSingleton(app, 'command.http.server.doctor', () => new HttpServerDoctorCommand(app));
    safeTag(app, 'command.http.server.doctor', COMMAND_TAG);

    // Fluent application helpers. Existing framework methods are never clobbered.
    if (typeof app.httpServer !== 'function') app.httpServer = () => app.resolve('http.server.manager');
    if (typeof app.httpRuntime !== 'function') app.httpRuntime = () => app.resolve('http.server.runtime');
    if (typeof app.httpHandler !== 'function') app.httpHandler = () => app.resolve('http.handler');
    if (typeof app.http !== 'function') app.http = () => app.resolve('http.server');
  }

  async init() {
    // ConfigServiceProvider has completed its async initialization by this phase.
    this._settings = normalizeHttpServerSettings(safeResolve(this.app, 'config'));
  }

  async boot() {
    const settings = this._config();
    const logger = createLogger(safeResolve(this.app, 'logger', console));
    const consoleIntent = currentConsoleBootIntent(this.app);
    const transportAutoStartAllowed = allowsTransportAutoStart(this.app);
    const autoStart = settings.autoStart && transportAutoStartAllowed;

    if (!settings.enabled) {
      if (settings.bootSummary) logger.info('[HttpServerServiceProvider] HTTP transport disabled.');
      return;
    }

    try {
      const doctor = new HttpServerDoctor(this.app, settings);
      const report = await doctor.run();
      if (!report.ok) {
        const error = new HttpServerProviderError('Invalid HTTP server configuration.', {
          code: 'HTTP_SERVER_CONFIGURATION_INVALID',
          details: report.errors,
        });
        if (settings.failFast) throw error;
        logger.warn('[HttpServerServiceProvider] Configuration warnings/errors detected.', {
          errors: report.errors,
          warnings: report.warnings,
        });
      } else if (report.warnings.length && settings.bootSummary) {
        logger.warn('[HttpServerServiceProvider] Configuration warnings.', { warnings: report.warnings });
      }

      const runtime = this.app.resolve('http.server.runtime');
      const manager = this.app.resolve('http.server.manager');
      await runtime.ready();

      this._registerHealthChecks(manager);
      if (transportAutoStartAllowed) this._installSignals(manager);

      if (autoStart) {
        await manager.listen(settings.server.port, settings.server.host);
      }

      this._booted = true;
      dispatchFrameworkEvent(this.app, 'http:runtime:booted', {
        profile: settings.profile,
        autoStart,
        configuredAutoStart: settings.autoStart,
        autoStartSuppressed: settings.autoStart && !transportAutoStartAllowed,
        consoleCommand: consoleIntent?.command || null,
      });

      if (settings.bootSummary) {
        logger.info('[HttpServerServiceProvider] booted', {
          profile: settings.profile,
          enabled: settings.enabled,
          autoStart,
          configuredAutoStart: settings.autoStart,
          autoStartSuppressed: settings.autoStart && !transportAutoStartAllowed,
          consoleCommand: consoleIntent?.command || null,
          transport: settings.integration.replaceLegacyManager ? 'managed' : 'sidecar',
          endpoint: `${settings.server.tls.enabled ? 'https' : 'http'}://${settings.server.host}:${settings.server.port}`,
          requestContext: settings.context.enabled,
          metrics: settings.metrics.enabled,
          eventLoop: settings.eventLoop.enabled,
          compression: settings.compression.enabled,
          websocket: settings.integration.attachWebSocket,
          internalRoutes: settings.management.enabled,
        });
      }
    } catch (error) {
      logger.error('[HttpServerServiceProvider] boot failed.', {
        code: error?.code,
        error: error?.stack || error?.message || String(error),
      });
      if (settings.failFast) throw error;
    }
  }

  async teardown() {
    const settings = this._config();
    const logger = createLogger(safeResolve(this.app, 'logger', console));

    try { this._signalManager?.uninstall?.(); } catch {}
    this._signalManager = null;

    for (const cleanup of this._eventCleanups.splice(0)) {
      try { cleanup(); } catch {}
    }

    try {
      const manager = this._manager || safeResolve(this.app, 'http.server.manager');
      if (manager) {
        await withTimeout(
          manager.close({ timeoutMs: settings.server.gracefulShutdown.timeoutMs }),
          settings.server.gracefulShutdown.timeoutMs + 1_000,
          '[HttpServerServiceProvider] shutdown',
        );
      }
      await this._rateLimitStore?.close?.();
      this._rateLimitStore = null;
      this._booted = false;
    } catch (error) {
      logger.warn('[HttpServerServiceProvider] shutdown failed.', {
        code: error?.code,
        error: error?.message || String(error),
      });
      if (settings.failFast) throw error;
    }
  }

  _config() {
    if (!this._settings) this._settings = normalizeHttpServerSettings(safeResolve(this.app, 'config'));
    return this._settings;
  }

  _createRuntime(settings) {
    if (this._runtime) return this._runtime;
    const frameworkApp = this.app;
    const logger = createLogger(safeResolve(frameworkApp, 'logger', console));

    const runtimeSettings = {
      ...(settings.runtime.settings || {}),
      'request ids': settings.context.requestIdHeader,
      'context storage': settings.context.enabled,
      metrics: settings.metrics.enabled,
      // Existing SecurityHeadersMiddleware owns CSP nonce generation and the
      // framework security profile by default. Turn this back on by setting
      // HTTP_SERVER_DELEGATE_SECURITY=false.
      'secure headers': settings.integration.delegateSecurity
        ? false
        : settings.security.headers.enabled,
    };

    const runtime = rawnodeHttp({
      profile: settings.profile,
      env: settings.env,
      settings: runtimeSettings,
      server: {
        timeouts: settings.server.timeouts,
        limits: settings.server.limits,
        gracefulShutdown: settings.server.gracefulShutdown,
        noDelay: settings.server.noDelay,
        requireHostHeader: settings.server.requireHostHeader,
        insecureHTTPParser: settings.server.insecureHTTPParser,
        joinDuplicateHeaders: settings.server.joinDuplicateHeaders,
        fastPath: settings.server.fastPath,
      },
      context: settings.context,
      metrics: settings.metrics,
      diagnostics: settings.diagnostics,
      eventLoop: settings.eventLoop,
      hooks: settings.runtime.hooks,
      files: settings.runtime.files,
      security: {
        headers: settings.security.headers,
      },
      onLateError: (error, req) => {
        logger.error('[RawNode HTTP] late request error', {
          requestId: req?.id,
          route: req?.routeName || req?.route?.path,
          code: error?.code,
          error: error?.message || String(error),
        });
        dispatchFrameworkEvent(frameworkApp, 'http:runtime:late-error', error, req);
      },
    });

    runtime.decorate('frameworkApp', frameworkApp);
    runtime.decorate('container', frameworkApp.container);
    runtime.decorate('resolve', (key) => frameworkApp.resolve(key));
    runtime.decorate('make', (target) => {
      if (typeof target === 'string') return frameworkApp.resolve(target);
      if (typeof frameworkApp.container?.build === 'function') return frameworkApp.container.build(target);
      return new target(frameworkApp);
    });
    runtime.decorateRequest('raw', (req) => req, { factory: true });
    runtime.decorateResponse('raw', (_req, res) => res, { factory: true });
    runtime.decorateRequest('frameworkApp', frameworkApp);
    runtime.decorateResponse('frameworkApp', frameworkApp);
    runtime.setHandlerResolver((descriptor) => resolveFrameworkHandler(frameworkApp, descriptor));

    this._syncMiddlewareAliases(runtime);
    this._installTransportMiddleware(runtime, settings);
    this._registerManagementRoutes(runtime, settings);

    // The framework Kernel is the terminal fallback rather than ordinary
    // middleware. Native rawnode-http-server routes/plugins can therefore be
    // registered until ready()/freeze without being shadowed by the MVC bridge.
    runtime.onNotFound(createKernelBridge(frameworkApp, settings));
    this._wireRuntimeEvents(runtime, settings);

    this._runtime = runtime;
    return runtime;
  }

  _syncMiddlewareAliases(runtime) {
    const aliases = safeResolve(this.app, 'http.routeMiddleware');
    if (!aliases || typeof aliases !== 'object') return;
    for (const [name, handler] of Object.entries(aliases)) {
      if (handler) runtime.aliasMiddleware(name, handler);
    }
  }

  _installTransportMiddleware(runtime, settings) {
    if (settings.security.trustedProxy.enabled) {
      runtime.use(trustedProxy(settings.security.trustedProxy));
    }
    if (settings.security.hostPolicy.enabled) {
      runtime.use(hostPolicy({ allowed: settings.security.hostPolicy.allowed }));
    }
    if (settings.security.requestLimits.enabled) {
      runtime.use(requestLimits(settings.security.requestLimits));
    }
    if (settings.cors.enabled && !settings.integration.delegateCors) {
      runtime.use(cors(settings.cors));
    }
    if (settings.rateLimit.enabled && !settings.integration.delegateRateLimit) {
      runtime.use(this._createRateLimitMiddleware());
    }
    if (settings.accessLog.enabled) {
      runtime.use(this._createAccessLogMiddleware());
    }
    if (settings.compression.enabled) {
      runtime.use(compress(settings.compression));
    }
    if (settings.body.mount && !settings.integration.delegateBody) {
      const parsers = this._parserFactories();
      runtime.use(parsers.json());
      if (settings.body.urlencoded) runtime.use(parsers.urlencoded());
      if (settings.body.text) runtime.use(parsers.text());
      if (settings.body.raw) runtime.use(parsers.raw());
      if (settings.body.ndjson) runtime.use(parsers.ndjson());
      if (settings.body.multipart) runtime.use(parsers.multipart());
    }
  }

  _parserFactories() {
    const settings = this._config();
    const common = {
      limit: settings.body.maxBytes,
      timeoutMs: settings.body.timeoutMs,
    };
    const worker = {
      enabled: settings.body.asyncThresholdBytes > 0,
      thresholdBytes: settings.body.asyncThresholdBytes,
      workers: settings.body.workers,
      maxPending: settings.body.workerMaxPending,
    };
    return Object.freeze({
      json: (overrides = {}) => json({
        ...common,
        strict: settings.body.strictJson,
        worker,
        ...overrides,
      }),
      urlencoded: (overrides = {}) => urlencoded({ ...common, ...overrides }),
      text: (overrides = {}) => text({ ...common, ...overrides }),
      raw: (overrides = {}) => rawBody({ ...common, ...overrides }),
      ndjson: (overrides = {}) => ndjson({ ...common, ...overrides }),
      multipart: (overrides = {}) => multipart({ ...common, ...overrides }),
    });
  }

  _createRateLimitMiddleware() {
    const settings = this._config();
    this._rateLimitStore ||= new MemoryRateLimitStore({ maxEntries: settings.rateLimit.maxEntries });
    return rateLimit({
      ...settings.rateLimit,
      store: this._rateLimitStore,
      keyGenerator: async (req) => {
        const base = req.ip || req.clientIp || req.socket?.remoteAddress || 'unknown';
        if (!settings.rateLimit.includeRoute) return base;
        return `${base}:${req.routeName || req.route?.path || req.method || 'request'}`;
      },
    });
  }

  _createAccessLogMiddleware() {
    const settings = this._config();
    const logger = createLogger(safeResolve(this.app, 'logger', console));
    return accessLog({
      ...settings.accessLog,
      logger: {
        info: (record) => logger.info('[HTTP]', record),
        warn: (record) => logger.warn('[HTTP slow]', record),
      },
    });
  }

  _registerManagementRoutes(runtime, settings) {
    if (!settings.management.enabled) return;
    const guard = managementGuard(settings);

    runtime.get(settings.management.healthPath, guard, (_req, res) => {
      const manager = safeResolve(this.app, 'http.server.manager');
      return res.status(200).json(manager?.health?.() || runtime.health());
    }).name('rawnode.management.health').tag('management', 'health');

    runtime.get(settings.management.readyPath, guard, async (_req, res) => {
      const manager = safeResolve(this.app, 'http.server.manager');
      const frameworkHealth = safeResolve(this.app, 'http.health');
      const framework = typeof frameworkHealth?.snapshot === 'function'
        ? await frameworkHealth.snapshot({ deep: settings.management.deepReady })
        : null;
      const transport = manager?.health?.() || runtime.health();
      const ready = transport.ready !== false && framework?.ready !== false && framework?.ok !== false;
      return res.status(ready ? 200 : 503).json({ ready, transport, framework });
    }).name('rawnode.management.ready').tag('management', 'health');

    if (settings.management.metrics) {
      runtime.get(settings.management.metricsPath, guard, (_req, res) => {
        const manager = safeResolve(this.app, 'http.server.manager');
        const native = manager?.metrics?.('prometheus') || runtime.metrics('prometheus');
        const frameworkMetrics = safeResolve(this.app, 'http.metrics');
        const legacy = typeof frameworkMetrics?.prometheus === 'function' ? frameworkMetrics.prometheus() : '';
        const body = [native, legacy].filter(Boolean).join('\n').replace(/\n{3,}/g, '\n\n');
        res.status(200).type('text/plain; version=0.0.4; charset=utf-8').send(body);
      }).name('rawnode.management.metrics').tag('management', 'metrics');
    }
  }

  _wireRuntimeEvents(runtime, settings) {
    if (!settings.integration.bridgeEvents) return;

    const onReady = () => dispatchFrameworkEvent(this.app, 'http:runtime:ready', runtime);
    const onClose = () => dispatchFrameworkEvent(this.app, 'http:runtime:closed', runtime);
    const onError = (error, req, res) => dispatchFrameworkEvent(this.app, 'http:runtime:error', error, req, res);

    runtime.on('ready', onReady);
    runtime.on('close', onClose);
    runtime.on('http:error', onError);
    this._eventCleanups.push(
      () => runtime.off('ready', onReady),
      () => runtime.off('close', onClose),
      () => runtime.off('http:error', onError),
    );

    runtime.addHook('onTimeout', (req, res, error) => {
      dispatchFrameworkEvent(this.app, 'http:request:timeout', error, req, res);
    }, { priority: -100 });

    if (settings.integration.bridgeRequestEvents) {
      runtime.addHook('onRequest', (req, res) => {
        dispatchFrameworkEvent(this.app, 'http:runtime:request', req, res);
      }, { priority: -100 });
      runtime.addHook('onResponse', (req, res, meta) => {
        dispatchFrameworkEvent(this.app, 'http:runtime:response', req, res, meta);
      }, { priority: 100 });
    }
  }

  _registerHealthChecks(manager) {
    const health = safeResolve(this.app, 'http.health');
    if (!health || typeof health.register !== 'function') return;
    try {
      health.register('http.transport', () => manager.health(), {
        critical: true,
        timeoutMs: 1_000,
      });
    } catch {}
  }

  _installSignals(manager) {
    const settings = this._config();
    if (!settings.signals.enabled || this._signalManager) return;
    this._signalManager = manager.runtime.manageSignals({
      signals: settings.signals.signals,
      timeoutMs: settings.signals.timeoutMs,
      forceExit: settings.signals.forceExit,
      setExitCode: settings.signals.setExitCode,
      onSignal: (signal) => dispatchFrameworkEvent(this.app, 'http:server:signal', signal),
    });
  }
}

export default HttpServerServiceProvider;
