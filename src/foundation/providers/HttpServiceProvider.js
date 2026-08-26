'use strict';
// src/foundation/providers/HttpServiceProvider.js

import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';

import {
  HttpServerManager,
  ExceptionHandler,
  HttpMetrics,
  HealthCheck,
  RequestIdMiddleware,
  TrustedProxyMiddleware,
  SecurityHeadersMiddleware,
  CorsMiddleware,
  RateLimitMiddleware,
  createBodyParser,
} from '#routes/http/index.js';


/* -------------------------------------------------------------------------- */
/*                               tiny utilities                               */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const DURATION_RE = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)?$/i;
const BYTES_RE = /^(\d+(?:\.\d+)?)(b|kb|k|mb|m|gb|g)?$/i;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepGet(object, path, fallback = undefined) {
  if (!object || typeof path !== 'string' || path === '') return fallback;
  const parts = path.split('.');
  let cursor = object;
  for (const part of parts) {
    if (cursor == null) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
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

function envString(name) {
  const value = process.env[name];
  if (value === undefined || value === null) return undefined;
  const out = String(value).trim();
  return out === '' ? undefined : out;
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

function envBool(name, fallback = false) {
  const value = envString(name);
  return value === undefined ? fallback : parseBool(value, fallback);
}

function toNumber(value, fallback) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function envInt(name, fallback = undefined) {
  const value = envString(name);
  if (value === undefined) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function parseDurationMs(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));

  const match = String(value).trim().match(DURATION_RE);
  if (!match) return fallback;

  const n = Number(match[1]);
  if (!Number.isFinite(n)) return fallback;

  const unit = (match[2] || 'ms').toLowerCase();
  const multiplier =
    unit === 'd' ? 86_400_000 :
    unit === 'h' ? 3_600_000 :
    unit === 'm' ? 60_000 :
    unit === 's' ? 1_000 : 1;

  return Math.max(0, Math.trunc(n * multiplier));
}

function parseBytes(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));

  const match = String(value).trim().match(BYTES_RE);
  if (!match) return fallback;

  const n = Number(match[1]);
  if (!Number.isFinite(n)) return fallback;

  const unit = (match[2] || 'b').toLowerCase();
  const multiplier =
    unit === 'g' || unit === 'gb' ? 1024 * 1024 * 1024 :
    unit === 'm' || unit === 'mb' ? 1024 * 1024 :
    unit === 'k' || unit === 'kb' ? 1024 : 1;

  return Math.max(0, Math.trunc(n * multiplier));
}

function normalizeList(value) {
  if (value === undefined || value === null || value === false || value === '') return null;
  if (value === true || value === '*') return '*';
  if (Array.isArray(value)) return value.map(String).map((s) => s.trim()).filter(Boolean);
  const list = String(value).split(',').map((s) => s.trim()).filter(Boolean);
  return list.length ? list : null;
}

function safeResolve(app, key, fallback = null) {
  try {
    return app?.resolve?.(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function safeHas(app, key) {
  try {
    return !!app?.container?.has?.(key);
  } catch {
    return false;
  }
}

function resolveLogger(app) {
  const logger = safeResolve(app, 'logger');
  if (logger && (typeof logger.info === 'function' || typeof logger.log === 'function')) return logger;
  return console;
}

function log(logger, level, ...args) {
  const fn = logger?.[level] || logger?.log || console.log;
  try {
    fn.call(logger, ...args);
  } catch {
    console.log(...args);
  }
}

function withTimeout(promise, ms, label) {
  const timeoutMs = toNumber(ms, 0);
  if (!timeoutMs || timeoutMs <= 0) return promise;

  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
  });

  return Promise.race([
    Promise.resolve(promise).finally(() => {
      if (timer) clearTimeout(timer);
    }),
    timeout,
  ]);
}

function currentEnv() {
  return String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
}

function isProductionEnv() {
  return currentEnv() === 'production';
}

function firstDefined(...values) {
  for (const value of values) if (value !== undefined && value !== null) return value;
  return undefined;
}

function isNumericString(value) {
  return typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim());
}

function clonePlain(value) {
  if (!isPlainObject(value)) return value;
  const out = {};
  for (const [key, entry] of Object.entries(value)) {
    out[key] = isPlainObject(entry) ? clonePlain(entry) : Array.isArray(entry) ? entry.slice() : entry;
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/*                            settings normalization                           */
/* -------------------------------------------------------------------------- */

function normalizeHttpSettings(config) {
  const raw = isPlainObject(configGet(config, 'http', {})) ? configGet(config, 'http', {}) : {};
  const env = currentEnv();
  const prod = env === 'production';

  const rawServer = isPlainObject(raw.server) ? raw.server : {};
  const rawRequestId = isPlainObject(raw.requestId) ? raw.requestId : {};
  const rawTrustedProxy = isPlainObject(raw.trustedProxy) ? raw.trustedProxy : {};
  const rawSecurity = isPlainObject(raw.security) ? raw.security : {};
  const rawSecurityHeaders = isPlainObject(rawSecurity.headers) ? rawSecurity.headers : rawSecurity;
  const rawCors = isPlainObject(raw.cors) ? raw.cors : {};
  const rawRateLimit = isPlainObject(raw.rateLimit) ? raw.rateLimit : {};
  const rawMetrics = isPlainObject(raw.metrics) ? raw.metrics : {};
  const rawHealth = isPlainObject(raw.health) ? raw.health : {};
  const rawDiagnostics = isPlainObject(raw.diagnostics) ? raw.diagnostics : {};
  const rawRoutes = isPlainObject(rawDiagnostics.routes) ? rawDiagnostics.routes : {};
  const rawExceptions = isPlainObject(raw.exceptions) ? raw.exceptions : {};
  const rawBody = isPlainObject(raw.body) ? raw.body : {};
  const rawSession = isPlainObject(raw.session) ? raw.session : {};
  const rawKernel = isPlainObject(raw.kernel) ? raw.kernel : {};
  const rawSignals = isPlainObject(raw.signals) ? raw.signals : {};

  const enabled = envBool('HTTP_ENABLED', parseBool(raw.enabled, true));
  const failFast = envBool('HTTP_FAIL_FAST', parseBool(raw.failFast, prod));
  const bootSummary = envBool('HTTP_BOOT_SUMMARY', parseBool(raw.bootSummary, env !== 'test'));
  const bootRoutes = envBool('HTTP_BOOT_ROUTES', parseBool(raw.bootRoutes, false));

  const requestTimeout = parseDurationMs(
    firstDefined(envString('HTTP_REQUEST_TIMEOUT'), rawServer.requestTimeout),
    300_000
  );

  const routeTimeout = parseDurationMs(
    firstDefined(envString('HTTP_ROUTE_TIMEOUT'), raw.routeTimeoutMs, raw.routeTimeout),
    30_000
  );

  const headersTimeout = parseDurationMs(
    firstDefined(envString('HTTP_HEADERS_TIMEOUT'), rawServer.headersTimeout),
    60_000
  );

  const keepAliveTimeout = parseDurationMs(
    firstDefined(envString('HTTP_KEEP_ALIVE_TIMEOUT'), rawServer.keepAliveTimeout),
    5_000
  );

  const drainTimeoutMs = parseDurationMs(
    firstDefined(envString('HTTP_DRAIN_TIMEOUT_MS'), rawServer.drainTimeoutMs),
    30_000
  );

  const closeTimeoutMs = parseDurationMs(
    firstDefined(envString('HTTP_CLOSE_TIMEOUT_MS'), raw.closeTimeoutMs, rawServer.closeTimeoutMs, drainTimeoutMs),
    drainTimeoutMs
  );

  const tlsEnabled = envBool('HTTP_TLS', parseBool(rawServer.tls?.enabled, false));

  const server = {
    ...clonePlain(rawServer),
    host: envString('HTTP_HOST') || envString('HOST') || rawServer.host || '0.0.0.0',
    port: envInt('HTTP_PORT', envInt('PORT', toNumber(rawServer.port, 3000))),
    headersTimeout,
    requestTimeout,
    keepAliveTimeout,
    drainTimeoutMs,
    closeTimeoutMs,
    timeout: parseDurationMs(firstDefined(envString('HTTP_SOCKET_TIMEOUT'), rawServer.timeout), rawServer.timeout ?? 0),
    maxHeadersCount: envInt('HTTP_MAX_HEADERS_COUNT', toNumber(rawServer.maxHeadersCount, undefined)),
    retryAfterSeconds: envInt('HTTP_RETRY_AFTER_SECONDS', toNumber(rawServer.retryAfterSeconds, 5)),
    attachWebSocket: envBool('HTTP_ATTACH_WS', parseBool(rawServer.attachWebSocket, true)),
    tls: {
      ...(isPlainObject(rawServer.tls) ? rawServer.tls : {}),
      enabled: tlsEnabled,
      keyPath: envString('HTTP_TLS_KEY') || rawServer.tls?.keyPath,
      certPath: envString('HTTP_TLS_CERT') || rawServer.tls?.certPath,
      caPath: envString('HTTP_TLS_CA') || rawServer.tls?.caPath,
    },
  };

  const requestId = {
    ...clonePlain(rawRequestId),
    enabled: envBool('HTTP_REQUEST_ID', parseBool(rawRequestId.enabled, true)),
    header: envString('HTTP_REQUEST_ID_HEADER') || rawRequestId.header || 'x-request-id',
    expose: envBool('HTTP_EXPOSE_REQUEST_ID', envBool('HTTP_REQUEST_ID_EXPOSE', parseBool(rawRequestId.expose, true))),
    trustInbound: envBool('HTTP_REQUEST_ID_TRUST_INBOUND', parseBool(rawRequestId.trustInbound, true)),
  };

  const trustedProxyEnabled = envBool(
    'TRUST_PROXY',
    envBool('HTTP_TRUST_PROXY', parseBool(rawTrustedProxy.enabled, false))
  );

  const trustedProxy = {
    ...clonePlain(rawTrustedProxy),
    enabled: trustedProxyEnabled,
    trust: envString('HTTP_TRUSTED_PROXIES') || envString('TRUSTED_PROXIES') || rawTrustedProxy.trust || rawTrustedProxy.proxies || '127.0.0.1,::1',
  };

  const securityNonce = envBool(
    'HTTP_SECURITY_NONCE',
    envBool('HTTP_CSP_NONCE', parseBool(rawSecurityHeaders.nonce ?? rawSecurityHeaders.cspNonce, false))
  );

  const hstsEnabled = envBool('HTTP_HSTS', parseBool(rawSecurityHeaders.hsts, prod));
  const securityEnabled = envBool(
    'HTTP_SECURITY_HEADERS',
    envBool('HTTP_SECURITY_ENABLED', parseBool(rawSecurity.enabled ?? rawSecurityHeaders.enabled, prod || securityNonce || hstsEnabled))
  );

  const securityHeaders = {
    ...clonePlain(rawSecurityHeaders),
    enabled: securityEnabled,
    profile: envString('HTTP_SECURITY_PROFILE') || rawSecurityHeaders.profile || (prod ? 'spa' : 'dev'),
    nonce: securityNonce,
    cspNonce: securityNonce,
    cspReportOnly: envBool('HTTP_CSP_REPORT_ONLY', parseBool(rawSecurityHeaders.cspReportOnly, false)),
    forceHttps: envBool('HTTP_FORCE_HTTPS', parseBool(rawSecurityHeaders.forceHttps, false)),
    hsts: hstsEnabled,
    hstsMaxAge: envInt('HTTP_HSTS_MAX_AGE', toNumber(rawSecurityHeaders.hstsMaxAge, 31_536_000)),
    referrerPolicy: envString('HTTP_REFERRER_POLICY') || rawSecurityHeaders.referrerPolicy || 'strict-origin-when-cross-origin',
  };

  const security = {
    ...clonePlain(rawSecurity),
    enabled: securityEnabled,
    headers: securityHeaders,
  };

  const origins = firstDefined(
    envString('HTTP_CORS_ORIGINS'),
    envString('HTTP_CORS_API_ORIGINS'),
    envString('CORS_ORIGINS'),
    rawCors.origins,
    rawCors.allowedOrigins
  );

  const corsOrigins = normalizeList(origins);
  const corsEnabled = envBool('HTTP_CORS', parseBool(rawCors.enabled, !!corsOrigins));

  const cors = {
    ...clonePlain(rawCors),
    enabled: corsEnabled,
    origins: corsOrigins || false,
    credentials: envBool('HTTP_CORS_CREDENTIALS', envBool('HTTP_CORS_API_CREDENTIALS', envBool('CORS_CREDENTIALS', parseBool(rawCors.credentials, false)))),
    methods: normalizeList(envString('HTTP_CORS_METHODS') || rawCors.methods || 'GET,POST,PUT,PATCH,DELETE,OPTIONS'),
    headers: normalizeList(envString('HTTP_CORS_HEADERS') || rawCors.headers || rawCors.allowedHeaders || 'Content-Type,Authorization,X-Requested-With,X-CSRF-Token'),
    exposedHeaders: normalizeList(envString('HTTP_CORS_EXPOSED_HEADERS') || rawCors.exposedHeaders || 'X-Request-Id'),
    maxAge: envInt('HTTP_CORS_MAX_AGE', toNumber(rawCors.maxAge, 600)),
  };

  const rateLimit = normalizeRateLimit(rawRateLimit);

  const metricsEnabled = envBool('HTTP_METRICS', parseBool(rawMetrics.enabled, true));
  const metricsBindEvents = envBool('HTTP_METRICS_BIND_EVENTS', parseBool(rawMetrics.bindEvents, false));
  const metricsMode = envString('HTTP_METRICS_MODE') || rawMetrics.mode || (metricsBindEvents ? 'events' : 'middleware');

  const metrics = {
    ...clonePlain(rawMetrics),
    enabled: metricsEnabled,
    prefix: envString('HTTP_METRICS_PREFIX') || rawMetrics.prefix || 'rawnode_http',
    maxRouteLabels: envInt('HTTP_METRICS_MAX_ROUTE_LABELS', toNumber(rawMetrics.maxRouteLabels, 2000)),
    maxErrors: envInt('HTTP_METRICS_MAX_ERRORS', toNumber(rawMetrics.maxErrors, 25)),
    bindEvents: metricsBindEvents || metricsMode === 'events',
    mode: metricsMode,
    middleware: isPlainObject(rawMetrics.middleware) ? rawMetrics.middleware : {},
  };

  const health = {
    ...clonePlain(rawHealth),
    ready: false,
    timeoutMs: parseDurationMs(firstDefined(envString('HTTP_HEALTH_TIMEOUT_MS'), rawHealth.timeoutMs), 1000),
    eventLoopDelay: envBool('HTTP_HEALTH_EVENT_LOOP', parseBool(rawHealth.eventLoopDelay, true)),
    eventLoopResolution: envInt('HTTP_HEALTH_EVENT_LOOP_RESOLUTION', toNumber(rawHealth.eventLoopResolution, 20)),
  };

  const internalRoutesEnabled = envBool(
    'HTTP_INTERNAL_ROUTES',
    envBool('HTTP_DIAGNOSTIC_ROUTES', parseBool(rawRoutes.enabled, false))
  );

  const diagnostics = {
    ...clonePlain(rawDiagnostics),
    routes: {
      ...clonePlain(rawRoutes),
      enabled: internalRoutesEnabled,
      livePath: envString('HTTP_HEALTH_PATH') || rawRoutes.livePath || rawRoutes.healthPath || '/health',
      readyPath: envString('HTTP_READY_PATH') || rawRoutes.readyPath || '/ready',
      metricsPath: envString('HTTP_METRICS_PATH') || rawRoutes.metricsPath || '/metrics',
      metrics: envBool('HTTP_METRICS_ROUTE', parseBool(rawRoutes.metrics, false)),
    },
  };

  const exceptions = {
    ...clonePlain(rawExceptions),
    debug: envBool('HTTP_EXCEPTION_DEBUG', parseBool(rawExceptions.debug, !prod)),
    problemJson: envBool('HTTP_PROBLEM_JSON', parseBool(rawExceptions.problemJson, true)),
    redact: rawExceptions.redact || ['authorization', 'cookie', 'set-cookie', 'x-csrf-token'],
  };

  const bodyMaxBytes = parseBytes(
    firstDefined(envString('HTTP_BODY_MAX_BYTES'), envString('HTTP_JSON_MAX_BYTES'), rawBody.maxBytes),
    1024 * 1024
  );

  const body = {
    ...clonePlain(rawBody),
    enabled: envBool('HTTP_BODY_PARSER', parseBool(rawBody.enabled, false)),
    maxBytes: bodyMaxBytes,
    timeoutMs: parseDurationMs(firstDefined(envString('HTTP_BODY_TIMEOUT'), envString('HTTP_REQUEST_BODY_TIMEOUT'), rawBody.timeoutMs), 0),
    keepRawBody: envBool('HTTP_KEEP_RAW_BODY', parseBool(rawBody.keepRawBody, false)),
    json: rawBody.json !== false,
    urlencoded: rawBody.urlencoded !== false,
    text: rawBody.text || false,
    raw: rawBody.raw || false,
  };

  const session = {
    ...clonePlain(rawSession),
    default: envBool('HTTP_SESSION_DEFAULT', parseBool(rawSession.default, true)),
  };

  const kernel = {
    ...clonePlain(rawKernel),
    global: envBool('HTTP_KERNEL_GLOBAL', parseBool(rawKernel.global, true)),
  };

  const signals = {
    ...clonePlain(rawSignals),
    enabled: envBool('HTTP_HANDLE_SIGNALS', parseBool(rawSignals.enabled, false)),
    signals: normalizeList(envString('HTTP_SHUTDOWN_SIGNALS') || rawSignals.signals || 'SIGTERM,SIGINT') || ['SIGTERM', 'SIGINT'],
  };

  return Object.freeze({
    enabled,
    env,
    production: prod,
    failFast,
    bootSummary,
    bootRoutes,
    routeTimeoutMs: routeTimeout,
    closeTimeoutMs,
    server: Object.freeze(server),
    requestId: Object.freeze(requestId),
    trustedProxy: Object.freeze(trustedProxy),
    security: Object.freeze(security),
    cors: Object.freeze(cors),
    rateLimit: Object.freeze(rateLimit),
    metrics: Object.freeze(metrics),
    health: Object.freeze(health),
    diagnostics: Object.freeze(diagnostics),
    exceptions: Object.freeze(exceptions),
    body: Object.freeze(body),
    session: Object.freeze(session),
    kernel: Object.freeze(kernel),
    signals: Object.freeze(signals),
  });
}

function normalizeRateLimit(rawRateLimit = {}) {
  const legacy = envString('HTTP_RATE_LIMIT');
  const explicitEnabled = envString('HTTP_RATE_LIMIT_ENABLED');
  const maxEnv = envString('HTTP_RATE_LIMIT_MAX');

  const limit = envInt(
    'HTTP_RATE_LIMIT_MAX',
    isNumericString(legacy) ? Math.trunc(Number(legacy)) : toNumber(rawRateLimit.limit ?? rawRateLimit.max ?? rawRateLimit.maxAttempts, 120)
  );

  const enabledFallback = isNumericString(legacy)
    ? Number(legacy) > 0
    : parseBool(rawRateLimit.enabled, false);

  const enabled = explicitEnabled !== undefined
    ? parseBool(explicitEnabled, enabledFallback)
    : (legacy !== undefined && !isNumericString(legacy) ? parseBool(legacy, enabledFallback) : enabledFallback);

  const base = {
    ...clonePlain(rawRateLimit),
    enabled,
    limit,
    max: limit,
    window: envString('HTTP_RATE_LIMIT_WINDOW') || rawRateLimit.window || undefined,
    windowMs: parseDurationMs(
      firstDefined(envString('HTTP_RATE_LIMIT_WINDOW_MS'), envString('HTTP_RATE_LIMIT_WINDOW'), rawRateLimit.windowMs, rawRateLimit.window),
      60_000
    ),
    prefix: envString('HTTP_RATE_LIMIT_PREFIX') || rawRateLimit.prefix || 'http:rate:',
    headers: envBool('HTTP_RATE_LIMIT_HEADERS', parseBool(rawRateLimit.headers, true)),
    standardHeaders: envBool('HTTP_RATE_LIMIT_STANDARD_HEADERS', parseBool(rawRateLimit.standardHeaders, true)),
    legacyHeaders: envBool('HTTP_RATE_LIMIT_LEGACY_HEADERS', parseBool(rawRateLimit.legacyHeaders, true)),
    includeRoute: envBool('HTTP_RATE_LIMIT_INCLUDE_ROUTE', parseBool(rawRateLimit.includeRoute, false)),
    memory: {
      ...(isPlainObject(rawRateLimit.memory) ? rawRateLimit.memory : {}),
      maxKeys: envInt('HTTP_RATE_LIMIT_MEMORY_MAX_KEYS', toNumber(rawRateLimit.memory?.maxKeys, 250_000)),
    },
  };

  base.presets = {
    ...(isPlainObject(rawRateLimit.presets) ? rawRateLimit.presets : {}),
    api: normalizeRateLimitPreset('API', rawRateLimit.presets?.api, base),
    web: normalizeRateLimitPreset('WEB', rawRateLimit.presets?.web, base),
    auth: normalizeRateLimitPreset('AUTH', rawRateLimit.presets?.auth, base),
  };

  // Keep HTTP_RATE_LIMIT_MAX from causing lint confusion if HTTP_RATE_LIMIT is absent.
  if (maxEnv !== undefined && !Number.isFinite(Number(maxEnv))) base.limit = toNumber(rawRateLimit.limit, 120);

  return base;
}

function normalizeRateLimitPreset(tag, rawPreset = {}, base = {}) {
  const prefix = `HTTP_RATE_LIMIT_${tag}`;
  const limit = envInt(prefix, toNumber(rawPreset?.limit ?? rawPreset?.max, base.limit || 60));
  const windowMs = parseDurationMs(
    firstDefined(envString(`${prefix}_WINDOW_MS`), envString(`${prefix}_WINDOW`), rawPreset?.windowMs, rawPreset?.window, base.windowMs),
    base.windowMs || 60_000
  );

  return {
    ...clonePlain(rawPreset || {}),
    limit,
    max: limit,
    windowMs,
    window: envString(`${prefix}_WINDOW`) || rawPreset?.window || `${windowMs}ms`,
    prefix: rawPreset?.prefix || `${base.prefix || 'http:rate:'}${tag.toLowerCase()}:`,
    headers: rawPreset?.headers ?? base.headers,
    standardHeaders: rawPreset?.standardHeaders ?? base.standardHeaders,
    legacyHeaders: rawPreset?.legacyHeaders ?? base.legacyHeaders,
    includeRoute: rawPreset?.includeRoute ?? base.includeRoute,
  };
}

function publicSettings(settings) {
  return {
    enabled: settings.enabled,
    env: settings.env,
    production: settings.production,
    failFast: settings.failFast,
    bootSummary: settings.bootSummary,
    routeTimeoutMs: settings.routeTimeoutMs,
    closeTimeoutMs: settings.closeTimeoutMs,
    server: {
      host: settings.server.host,
      port: settings.server.port,
      tls: { enabled: !!settings.server.tls?.enabled },
      headersTimeout: settings.server.headersTimeout,
      requestTimeout: settings.server.requestTimeout,
      keepAliveTimeout: settings.server.keepAliveTimeout,
      drainTimeoutMs: settings.server.drainTimeoutMs,
      attachWebSocket: settings.server.attachWebSocket,
    },
    requestId: settings.requestId,
    trustedProxy: { enabled: settings.trustedProxy.enabled, trust: settings.trustedProxy.trust },
    security: {
      enabled: settings.security.enabled,
      profile: settings.security.headers?.profile,
      nonce: !!settings.security.headers?.nonce,
      hsts: !!settings.security.headers?.hsts,
    },
    cors: {
      enabled: settings.cors.enabled,
      origins: settings.cors.origins === '*' ? '*' : Array.isArray(settings.cors.origins) ? settings.cors.origins.slice() : false,
      credentials: settings.cors.credentials,
    },
    rateLimit: {
      enabled: settings.rateLimit.enabled,
      limit: settings.rateLimit.limit,
      windowMs: settings.rateLimit.windowMs,
      includeRoute: settings.rateLimit.includeRoute,
    },
    metrics: {
      enabled: settings.metrics.enabled,
      prefix: settings.metrics.prefix,
      mode: settings.metrics.mode,
      bindEvents: settings.metrics.bindEvents,
    },
    diagnostics: settings.diagnostics,
    body: {
      enabled: settings.body.enabled,
      maxBytes: settings.body.maxBytes,
      timeoutMs: settings.body.timeoutMs,
      keepRawBody: settings.body.keepRawBody,
    },
    session: settings.session,
  };
}

/* -------------------------------------------------------------------------- */
/*                              service provider                              */
/* -------------------------------------------------------------------------- */

export class HttpServiceProvider {
  static dependencies = ['app'];
  static priority = 6;

  constructor(app) {
    this.app = app;
    this._settings = null;
    this._signalHandlers = [];
    this._booted = false;
  }

  register() {
    const app = this.app;
    const settings = this._settings = normalizeHttpSettings(safeResolve(app, 'config'));
    const logger = resolveLogger(app);

    this._singleton('http.config', () => settings);
    this._singleton('http.settings', () => publicSettings(settings));
    this._singleton('http.exceptions', () => new ExceptionHandler({
      ...(settings.exceptions || {}),
      logger,
    }));
    this._singleton('http.metrics', () => new HttpMetrics(settings.metrics || {}));
    this._singleton('http.health', () => new HealthCheck(settings.health || {}));
    this._singleton('http.server', () => new HttpServerManager(app, settings.server || {}));

    this._singleton('middleware.requestId', () => new RequestIdMiddleware(settings.requestId || {}));
    this._singleton('middleware.trustedProxy', () => new TrustedProxyMiddleware(settings.trustedProxy || {}));
    this._singleton('middleware.securityHeaders', () => new SecurityHeadersMiddleware(settings.security?.headers || settings.security || {}));
    this._singleton('middleware.cors', () => new CorsMiddleware(settings.cors || {}));
    this._singleton('middleware.throttle', () => new RateLimitMiddleware(settings.rateLimit || {}));
    this._singleton('middleware.throttle.api', () => new RateLimitMiddleware(settings.rateLimit?.presets?.api || settings.rateLimit || {}));
    this._singleton('middleware.throttle.web', () => new RateLimitMiddleware(settings.rateLimit?.presets?.web || settings.rateLimit || {}));
    this._singleton('middleware.throttle.auth', () => new RateLimitMiddleware(settings.rateLimit?.presets?.auth || settings.rateLimit || {}));
    this._singleton('middleware.body', () => createBodyParser(settings.body || {}));
    this._singleton('middleware.body.json', () => createBodyParser({ ...(settings.body || {}), urlencoded: false, text: false, raw: false }));
    this._singleton('middleware.body.urlencoded', () => createBodyParser({ ...(settings.body || {}), json: false, text: false, raw: false }));

    this._singleton('http.routeMiddleware', () => this._routeMiddlewareMap());

    // Kernel already supports `kernel.global`. Register a compatibility-safe stack
    // only if the application has not explicitly bound one already.
    if (settings.enabled !== false && settings.kernel?.global !== false && !safeHas(app, 'kernel.global')) {
      this._singleton('kernel.global', () => this._globalMiddleware());
    }

    // Fluent helpers. Never clobber Application-level implementations.
    if (typeof app.http !== 'function') app.http = () => app.resolve('http.server');
    if (typeof app.health !== 'function') app.health = () => app.resolve('http.health');
    if (typeof app.httpMetrics !== 'function') app.httpMetrics = () => app.resolve('http.metrics');
    if (typeof app.httpExceptions !== 'function') app.httpExceptions = () => app.resolve('http.exceptions');
  }

  async boot(context = {}) {
    const settings = this._settings || this._config();
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(this.app);
    const logger = resolveLogger(this.app);
    const health = safeResolve(this.app, 'http.health');

    if (settings.enabled === false) {
      health?.ready?.(false);
      if (settings.bootSummary) log(logger, 'info', '[HttpServiceProvider] HTTP disabled (HTTP_ENABLED=false).');
      return;
    }

    try {
      this._validateSettings(settings);
      this._registerRouteAliases();
      this._registerHealthChecks(settings);
      this._wireMetrics(settings);
      this._registerDiagnosticsRoutes(settings);
      if (startBackground) this._installSignalHandlers(settings);

      health?.ready?.(true);
      this._booted = true;

      if (settings.bootSummary) this._logBootSummary(settings, logger);
      if (settings.bootRoutes) this._logRoutes(logger);
    } catch (error) {
      health?.ready?.(false);
      log(logger, 'error', '[HttpServiceProvider] boot failed:', error?.stack || error);
      if (settings.failFast) throw error;
    }
  }

  async teardown() {
    const settings = this._settings || this._config();
    const logger = resolveLogger(this.app);

    this._removeSignalHandlers();

    try { safeResolve(this.app, 'http.health')?.ready?.(false); } catch {}

    try {
      const server = safeResolve(this.app, 'http.server');
      if (server && typeof server.close === 'function') {
        await withTimeout(server.close({ timeoutMs: settings.closeTimeoutMs || settings.server?.closeTimeoutMs }), settings.closeTimeoutMs, '[HttpServiceProvider] http.server.close()');
      }
    } catch (error) {
      log(logger, 'warn', '[HttpServiceProvider] HTTP server close failed:', error?.message || error);
      if (settings.failFast) throw error;
    } finally {
      try { safeResolve(this.app, 'http.health')?.close?.(); } catch {}
      this._booted = false;
    }
  }

  _singleton(key, factory, options = {}) {
    const replace = options.replace === true;
    if (!replace && safeHas(this.app, key)) return;
    this.app.singleton?.(key, factory);
  }

  _globalMiddleware() {
    const settings = this._settings || this._config();
    const stack = [];

    if (settings.requestId?.enabled !== false) this._pushResolved(stack, 'middleware.requestId');
    if (settings.trustedProxy?.enabled === true) this._pushResolved(stack, 'middleware.trustedProxy');
    if (settings.security?.enabled === true || settings.security?.headers?.enabled === true) this._pushResolved(stack, 'middleware.securityHeaders');
    if (settings.cors?.enabled === true) this._pushResolved(stack, 'middleware.cors');
    if (settings.body?.enabled === true) this._pushResolved(stack, 'middleware.body');
    if (settings.rateLimit?.enabled === true) this._pushResolved(stack, 'middleware.throttle');

    if (settings.metrics?.enabled !== false && settings.metrics?.mode !== 'events') {
      const metrics = safeResolve(this.app, 'http.metrics');
      const middleware = metrics?.middleware?.(settings.metrics?.middleware || {});
      if (typeof middleware === 'function') stack.push(middleware);
    }

    return stack;
  }

  _routeMiddlewareMap() {
    const app = this.app;
    const map = Object.create(null);

    const add = (name, key) => {
      const value = safeResolve(app, key);
      if (value) map[name] = value;
    };

    add('requestId', 'middleware.requestId');
    add('trustedProxy', 'middleware.trustedProxy');
    add('security', 'middleware.securityHeaders');
    add('securityHeaders', 'middleware.securityHeaders');
    add('cors', 'middleware.cors');
    add('throttle', 'middleware.throttle');
    add('rateLimit', 'middleware.throttle');
    add('throttle.api', 'middleware.throttle.api');
    add('throttle.web', 'middleware.throttle.web');
    add('throttle.auth', 'middleware.throttle.auth');
    add('body', 'middleware.body');
    add('bodyParser', 'middleware.body');
    add('jsonBody', 'middleware.body.json');
    add('urlencoded', 'middleware.body.urlencoded');

    return map;
  }

  _pushResolved(stack, key) {
    const value = safeResolve(this.app, key);
    if (value) stack.push(value);
  }

  _registerRouteAliases() {
    const router = safeResolve(this.app, 'router');
    const aliases = safeResolve(this.app, 'http.routeMiddleware');
    if (!router || !aliases || typeof aliases !== 'object') return;

    // Preserve application-defined aliases. Provider aliases only fill missing names.
    const existing = router.middlewareMap || Object.create(null);
    if (typeof router.alias === 'function') {
      for (const [name, middleware] of Object.entries(aliases)) {
        if (!(name in existing)) router.alias(name, middleware);
      }
      return;
    }

    if (typeof router.aliases === 'function') {
      const missing = Object.create(null);
      for (const [name, middleware] of Object.entries(aliases)) if (!(name in existing)) missing[name] = middleware;
      router.aliases(missing);
      return;
    }

    if (typeof router.setMiddlewareMap === 'function') {
      router.setMiddlewareMap({ ...aliases, ...existing });
    }
  }

  _registerDiagnosticsRoutes(settings) {
    const routes = settings.diagnostics?.routes || {};
    if (routes.enabled !== true) return;

    const router = safeResolve(this.app, 'router');
    if (!router || typeof router.get !== 'function') return;

    const health = safeResolve(this.app, 'http.health');
    const metrics = safeResolve(this.app, 'http.metrics');

    const addIfMissing = (method, routePath, handler, name) => {
      if (!routePath || typeof handler !== 'function') return;
      if (typeof router.has === 'function' && router.has(method, routePath)) return;
      router[method.toLowerCase()](routePath, handler);
      router.withoutSession?.();
      router.name?.(name || `diagnostics.${routePath.replace(/^\/+/, '').replace(/\W+/g, '.') || 'root'}`);
    };

    addIfMissing('GET', routes.livePath || '/health', health?.middleware?.('live'), 'diagnostics.health');
    addIfMissing('GET', routes.readyPath || '/ready', health?.middleware?.('ready'), 'diagnostics.ready');

    if (routes.metrics === true && metrics && typeof metrics.prometheus === 'function') {
      addIfMissing('GET', routes.metricsPath || '/metrics', (_req, res) => {
        const text = metrics.prometheus();
        return res.status(200).type('text/plain; version=0.0.4; charset=utf-8').end(text);
      }, 'diagnostics.metrics');
    }
  }

  _registerHealthChecks(settings) {
    const health = safeResolve(this.app, 'http.health');
    if (!health || typeof health.register !== 'function') return;

    try {
      health.register('http.provider', () => ({
        booted: this._booted,
        enabled: settings.enabled,
        env: settings.env,
      }), { critical: false });
    } catch {}

    try {
      health.register('http.server', () => {
        const server = safeResolve(this.app, 'http.server');
        return server?.metrics?.() || { listening: false, sockets: 0 };
      }, { critical: false });
    } catch {}
  }

  _wireMetrics(settings) {
    if (settings.metrics?.enabled === false) return;
    if (settings.metrics?.bindEvents !== true && settings.metrics?.mode !== 'events') return;

    const events = safeResolve(this.app, 'events');
    const metrics = safeResolve(this.app, 'http.metrics');
    metrics?.bindEvents?.(events);
  }

  _installSignalHandlers(settings) {
    if (settings.signals?.enabled !== true) return;
    if (!Array.isArray(settings.signals.signals) || !settings.signals.signals.length) return;

    this._removeSignalHandlers();

    for (const signal of settings.signals.signals) {
      const handler = async () => {
        const logger = resolveLogger(this.app);
        log(logger, 'info', `[HttpServiceProvider] received ${signal}; draining HTTP server.`);
        try {
          await this.teardown();
        } catch (error) {
          log(logger, 'error', '[HttpServiceProvider] graceful shutdown failed:', error?.stack || error);
          process.exitCode = 1;
        }
      };

      try {
        process.once(signal, handler);
        this._signalHandlers.push({ signal, handler });
      } catch {
        // Some runtimes do not support every signal. Ignore for portability.
      }
    }
  }

  _removeSignalHandlers() {
    for (const { signal, handler } of this._signalHandlers.splice(0)) {
      try { process.off(signal, handler); } catch {}
    }
  }

  _validateSettings(settings) {
    const errors = [];

    if (!Number.isFinite(Number(settings.server?.port)) || Number(settings.server.port) <= 0) {
      errors.push('server.port must be a positive number.');
    }

    if (settings.server?.tls?.enabled === true) {
      if (!settings.server.tls.key && !settings.server.tls.keyPath) errors.push('server.tls.keyPath is required when HTTP_TLS=true.');
      if (!settings.server.tls.cert && !settings.server.tls.certPath) errors.push('server.tls.certPath is required when HTTP_TLS=true.');
    }

    if (settings.cors?.credentials === true && settings.cors?.origins === '*') {
      errors.push('CORS credentials cannot be enabled with wildcard origins.');
    }

    if (settings.rateLimit?.enabled === true && (!Number.isFinite(Number(settings.rateLimit.limit)) || Number(settings.rateLimit.limit) <= 0)) {
      errors.push('rateLimit.limit must be a positive number when rate limiting is enabled.');
    }

    if (settings.production && settings.security?.enabled !== true) {
      errors.push('security headers are disabled in production. Set HTTP_SECURITY_HEADERS=true or HTTP_FAIL_FAST=false to continue intentionally.');
    }

    if (errors.length && settings.failFast) {
      throw new Error(`[HttpServiceProvider] Invalid HTTP configuration:\n- ${errors.join('\n- ')}`);
    }

    if (errors.length) {
      const logger = resolveLogger(this.app);
      for (const error of errors) log(logger, 'warn', `[HttpServiceProvider] ${error}`);
    }
  }

  _logBootSummary(settings, logger) {
    const globalStack = settings.enabled === false || settings.kernel?.global === false ? 0 : this._globalMiddleware().length;
    const routes = safeResolve(this.app, 'router')?.list?.() || [];

    log(logger, 'info', '[HttpServiceProvider] booted', {
      enabled: settings.enabled,
      env: settings.env,
      server: `${settings.server.tls?.enabled ? 'https' : 'http'}://${settings.server.host}:${settings.server.port}`,
      requestId: settings.requestId.enabled !== false,
      trustedProxy: settings.trustedProxy.enabled === true,
      security: settings.security.enabled === true ? settings.security.headers?.profile || true : false,
      cors: settings.cors.enabled === true,
      bodyParser: settings.body.enabled === true,
      rateLimit: settings.rateLimit.enabled === true ? `${settings.rateLimit.limit}/${settings.rateLimit.windowMs}ms` : false,
      metrics: settings.metrics.enabled === true ? settings.metrics.mode : false,
      diagnostics: settings.diagnostics?.routes?.enabled === true,
      globalMiddleware: globalStack,
      routes: Array.isArray(routes) ? routes.length : undefined,
    });
  }

  _logRoutes(logger) {
    const router = safeResolve(this.app, 'router');
    const routes = router?.list?.();
    if (!Array.isArray(routes)) return;
    for (const route of routes) {
      log(logger, 'info', `[HTTP route] ${route.method} ${route.path}${route.name ? ` (${route.name})` : ''}`);
    }
  }

  _config() {
    if (this._settings) return this._settings;
    this._settings = normalizeHttpSettings(safeResolve(this.app, 'config'));
    return this._settings;
  }
}

export default HttpServiceProvider;
