'use strict';

// config/http.js
// Unified RawNode MVC + rawnode-http-server configuration.
// Existing HttpServiceProvider keys remain intact; the enterprise transport
// consumes the additive profile, integration, lifecycle, limit, context,
// compression, accessLog, management, and eventLoop sections.

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);

const env = process.env.APP_ENV || process.env.NODE_ENV || 'development';
const isProd = env === 'production';

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  const integer = Math.trunc(number);
  return integer >= min && integer <= max ? integer : fallback;
}

function parseDurationMs(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));

  const match = String(value).trim().match(/^(\d+(?:\.\d+)?)(ms|s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|week|weeks)?$/i);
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

function duration(name, fallback) {
  return parseDurationMs(process.env[name], fallback);
}

function parseBytes(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));

  const match = String(value).trim().match(/^(\d+(?:\.\d+)?)(b|kb|kib|k|mb|mib|m|gb|gib|g)?$/i);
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

function bytes(name, fallback) {
  return parseBytes(process.env[name], fallback);
}

function csv(name, fallback = []) {
  const value = process.env[name];
  if (value == null || value === '') {
    if (Array.isArray(fallback)) return fallback.slice();
    return String(fallback || '').split(',').map((entry) => entry.trim()).filter(Boolean);
  }
  return String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}

const rateLimitRaw = process.env.HTTP_RATE_LIMIT;
const rateLimitIsNumber = /^\d+$/.test(String(rateLimitRaw || '').trim());
const rateLimitLimit = int('HTTP_RATE_LIMIT_MAX', rateLimitIsNumber ? Number(rateLimitRaw) : 120, { min: 0 });
const requestTimeout = duration('HTTP_REQUEST_TIMEOUT', isProd ? 30_000 : 0);
const routeTimeout = duration('HTTP_ROUTE_TIMEOUT', 30_000);
const shutdownTimeout = duration(
  'HTTP_SHUTDOWN_TIMEOUT_MS',
  duration('HTTP_SHUTDOWN_TIMEOUT', duration('HTTP_DRAIN_TIMEOUT_MS', duration('HTTP_CLOSE_TIMEOUT_MS', 30_000))),
);
const requestIdHeader = process.env.HTTP_REQUEST_ID_HEADER || 'x-request-id';
const corsOrigins = process.env.HTTP_CORS_ORIGINS || process.env.HTTP_CORS_API_ORIGINS || process.env.CORS_ORIGINS || '';

export default {
  enabled: bool('HTTP_ENABLED', true),
  env,
  profile: process.env.HTTP_PROFILE || (isProd ? 'enterprise' : 'safe'),
  failFast: bool('HTTP_FAIL_FAST', isProd),
  bootSummary: bool('HTTP_BOOT_SUMMARY', true),
  bootRoutes: bool('HTTP_BOOT_ROUTES', false),
  autoStart: bool('HTTP_SERVER_AUTO_START', false),
  routeTimeoutMs: routeTimeout,
  closeTimeoutMs: shutdownTimeout,

  integration: {
    // Keep the existing MVC Router/Kernel as the application layer. The new
    // package is the managed transport beneath it.
    replaceLegacyManager: bool('HTTP_SERVER_REPLACE_LEGACY', true),
    preserveLegacyBinding: process.env.HTTP_SERVER_LEGACY_BINDING || 'http.server.legacy',
    kernelBinding: process.env.HTTP_KERNEL_BINDING || 'Kernel',
    attachWebSocket: bool('HTTP_ATTACH_WS', true),
    websocketUpgradePriority: int('HTTP_WS_UPGRADE_PRIORITY', -1_000),

    // The existing MVC middleware stack remains authoritative by default,
    // preventing duplicate session/security/body/rate-limit work.
    delegateSecurity: bool('HTTP_SERVER_DELEGATE_SECURITY', true),
    delegateCors: bool('HTTP_SERVER_DELEGATE_CORS', true),
    delegateRateLimit: bool('HTTP_SERVER_DELEGATE_RATE_LIMIT', true),
    delegateBody: bool('HTTP_SERVER_DELEGATE_BODY', true),

    requestScope: bool('HTTP_SERVER_REQUEST_SCOPE', true),
    bridgeEvents: bool('HTTP_SERVER_BRIDGE_EVENTS', true),
    bridgeRequestEvents: bool('HTTP_SERVER_BRIDGE_REQUEST_EVENTS', false),
  },

  server: {
    host: process.env.HTTP_HOST || process.env.HOST || '0.0.0.0',
    port: int('HTTP_PORT', int('PORT', 3000, { min: 0, max: 65_535 }), { min: 0, max: 65_535 }),
    backlog: int('HTTP_BACKLOG', undefined, { min: 1 }),
    exclusive: bool('HTTP_EXCLUSIVE', false),
    reusePort: bool('HTTP_REUSE_PORT', false),
    noDelay: bool('HTTP_NO_DELAY', true),
    requireHostHeader: bool('HTTP_REQUIRE_HOST', isProd),
    insecureHTTPParser: bool('HTTP_INSECURE_PARSER', false),
    joinDuplicateHeaders: bool('HTTP_JOIN_DUPLICATE_HEADERS', false),
    fastPath: bool('HTTP_FAST_PATH', false),
    attachWebSocket: bool('HTTP_ATTACH_WS', true),

    // Flat keys are retained for the existing HttpServiceProvider.
    headersTimeout: duration('HTTP_HEADERS_TIMEOUT', 15_000),
    requestTimeout,
    keepAliveTimeout: duration('HTTP_KEEP_ALIVE_TIMEOUT', 5_000),
    drainTimeoutMs: shutdownTimeout,
    retryAfterSeconds: int('HTTP_RETRY_AFTER_SECONDS', 1, { min: 0 }),
    maxHeadersCount: int('HTTP_MAX_HEADERS_COUNT', int('HTTP_MAX_HEADERS', 100, { min: 0 }), { min: 0 }),

    timeouts: {
      headersTimeout: duration('HTTP_HEADERS_TIMEOUT', 15_000),
      requestTimeout,
      keepAliveTimeout: duration('HTTP_KEEP_ALIVE_TIMEOUT', 5_000),
      socketTimeout: duration('HTTP_SOCKET_TIMEOUT', 0),
      connectionsCheckingInterval: duration('HTTP_CONNECTION_CHECK_INTERVAL_MS', 30_000),
      handlerTimeout: routeTimeout,
      timeoutDestroyDelay: duration('HTTP_TIMEOUT_DESTROY_DELAY_MS', 1_000),
    },

    limits: {
      maxHeaderSize: bytes('HTTP_MAX_HEADER_BYTES', 16 * 1024),
      maxHeadersCount: int('HTTP_MAX_HEADERS_COUNT', int('HTTP_MAX_HEADERS', 100, { min: 0 }), { min: 0 }),
      maxRequestTargetBytes: bytes('HTTP_MAX_TARGET_BYTES', 16 * 1024),
      maxPathSegments: int('HTTP_MAX_PATH_SEGMENTS', 256, { min: 0 }),
      maxActiveRequests: int('HTTP_MAX_ACTIVE_REQUESTS', 0, { min: 0 }),
      maxConnections: int('HTTP_MAX_CONNECTIONS', 0, { min: 0 }),
      maxRequestsPerSocket: int('HTTP_MAX_REQUESTS_PER_SOCKET', 1_000, { min: 0 }),
    },

    gracefulShutdown: {
      timeoutMs: shutdownTimeout,
      retryAfterSeconds: int('HTTP_RETRY_AFTER_SECONDS', 1, { min: 0 }),
      closeUpgrades: bool('HTTP_CLOSE_UPGRADES', true),
      force: bool('HTTP_FORCE_CLOSE', true),
    },

    tls: {
      enabled: bool('HTTP_TLS', false),
      keyPath: process.env.HTTP_TLS_KEY,
      certPath: process.env.HTTP_TLS_CERT,
      caPath: process.env.HTTP_TLS_CA,
      minVersion: process.env.HTTP_TLS_MIN_VERSION || 'TLSv1.2',
      requestCert: bool('HTTP_TLS_REQUEST_CERT', false),
      rejectUnauthorized: bool('HTTP_TLS_REJECT_UNAUTHORIZED', true),
    },
  },

  response: {
    // Keep the listener budget bounded and local to each ServerResponse. RawNode
    // owns several legitimate lifecycle observers and Node's pipeline() adds
    // temporary completion/error observers while a stream is active.
    maxListeners: int('HTTP_RESPONSE_MAX_LISTENERS', 32, { min: 16, max: 256 }),
    pipelineListenerHeadroom: int('HTTP_PIPELINE_LISTENER_HEADROOM', 8, { min: 4, max: 32 }),
  },

  requestId: {
    enabled: bool('HTTP_REQUEST_ID', true),
    header: requestIdHeader,
    expose: bool('HTTP_EXPOSE_REQUEST_ID', bool('HTTP_REQUEST_ID_EXPOSE', true)),
    trustInbound: bool('HTTP_REQUEST_ID_TRUST_INBOUND', true),
    maxLength: int('HTTP_REQUEST_ID_MAX_LENGTH', 128, { min: 16, max: 1_024 }),
  },

  context: {
    enabled: bool('HTTP_CONTEXT', true),
    asyncLocalStorage: bool('HTTP_ASYNC_CONTEXT', true),
    requestId: {
      header: requestIdHeader,
      expose: bool('HTTP_EXPOSE_REQUEST_ID', true),
      trustIncoming: bool('HTTP_REQUEST_ID_TRUST_INBOUND', true),
      maxLength: int('HTTP_REQUEST_ID_MAX_LENGTH', 128, { min: 16, max: 1_024 }),
    },
  },

  trustedProxy: {
    enabled: bool('TRUST_PROXY', bool('HTTP_TRUST_PROXY', false)),
    trust: process.env.HTTP_TRUSTED_PROXIES || process.env.TRUSTED_PROXIES || 'loopback',
  },

  security: {
    enabled: bool('HTTP_SECURITY_HEADERS', bool('HTTP_SECURITY_ENABLED', isProd || bool('HTTP_SECURITY_NONCE', false) || bool('HTTP_HSTS', false))),
    headers: {
      profile: process.env.HTTP_SECURITY_PROFILE || (isProd ? 'spa' : 'dev'),
      enabled: bool('HTTP_SECURITY_HEADERS', bool('HTTP_SECURITY_ENABLED', isProd)),
      nonce: bool('HTTP_SECURITY_NONCE', bool('HTTP_CSP_NONCE', false)),
      cspNonce: bool('HTTP_SECURITY_NONCE', bool('HTTP_CSP_NONCE', false)),
      contentSecurityPolicy: process.env.HTTP_CSP || false,
      cspReportOnly: bool('HTTP_CSP_REPORT_ONLY', false),
      forceHttps: bool('HTTP_FORCE_HTTPS', false),
      hsts: bool('HTTP_HSTS', isProd),
      hstsMaxAge: int('HTTP_HSTS_MAX_AGE', 31_536_000, { min: 0 }),
      referrerPolicy: process.env.HTTP_REFERRER_POLICY || 'strict-origin-when-cross-origin',
    },
    hostPolicy: {
      enabled: bool('HTTP_HOST_POLICY', false),
      allowed: csv('HTTP_ALLOWED_HOSTS', []),
    },
    requestLimits: {
      enabled: bool('HTTP_REQUEST_LIMITS', true),
      maxUrlBytes: bytes('HTTP_MAX_TARGET_BYTES', 16 * 1024),
      maxHeaderBytes: bytes('HTTP_MAX_HEADER_BYTES', 16 * 1024),
      maxHeaders: int('HTTP_MAX_HEADERS', 100, { min: 1 }),
      maxContentLength: bytes('HTTP_BODY_MAX_BYTES', bytes('HTTP_JSON_MAX_BYTES', 1024 * 1024)),
      maxPathSegments: int('HTTP_MAX_PATH_SEGMENTS', 256, { min: 1 }),
    },
  },

  cors: {
    enabled: bool('HTTP_CORS', !!corsOrigins),
    origins: corsOrigins || false,
    credentials: bool('HTTP_CORS_CREDENTIALS', bool('HTTP_CORS_API_CREDENTIALS', bool('CORS_CREDENTIALS', false))),
    methods: csv('HTTP_CORS_METHODS', ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']),
    headers: csv('HTTP_CORS_HEADERS', ['Content-Type', 'Authorization', 'X-Requested-With', 'X-CSRF-Token']),
    allowedHeaders: csv('HTTP_CORS_HEADERS', ['Content-Type', 'Authorization', 'X-Requested-With', 'X-CSRF-Token']),
    exposedHeaders: csv('HTTP_CORS_EXPOSED_HEADERS', [requestIdHeader]),
    maxAge: int('HTTP_CORS_MAX_AGE', 600, { min: 0 }),
    reject: bool('HTTP_CORS_REJECT', false),
  },

  rateLimit: {
    enabled: bool('HTTP_RATE_LIMIT_ENABLED', rateLimitIsNumber ? Number(rateLimitRaw) > 0 : bool('HTTP_RATE_LIMIT', false)),
    limit: Math.max(1, rateLimitLimit || 1),
    max: Math.max(1, rateLimitLimit || 1),
    window: process.env.HTTP_RATE_LIMIT_WINDOW || '1m',
    windowMs: duration('HTTP_RATE_LIMIT_WINDOW_MS', parseDurationMs(process.env.HTTP_RATE_LIMIT_WINDOW, 60_000)),
    standardHeaders: bool('HTTP_RATE_LIMIT_STANDARD_HEADERS', true),
    legacyHeaders: bool('HTTP_RATE_LIMIT_LEGACY_HEADERS', true),
    includeRoute: bool('HTTP_RATE_LIMIT_INCLUDE_ROUTE', true),
    maxEntries: int('HTTP_RATE_LIMIT_MEMORY_MAX_KEYS', 250_000, { min: 1 }),
    passOnStoreError: bool('HTTP_RATE_LIMIT_PASS_ON_ERROR', false),
    presets: {
      api: {
        limit: int('HTTP_RATE_LIMIT_API', 120, { min: 1 }),
        window: process.env.HTTP_RATE_LIMIT_API_WINDOW || '1m',
        windowMs: duration('HTTP_RATE_LIMIT_API_WINDOW_MS', parseDurationMs(process.env.HTTP_RATE_LIMIT_API_WINDOW, 60_000)),
        prefix: 'http:rate:api:',
      },
      web: {
        limit: int('HTTP_RATE_LIMIT_WEB', 300, { min: 1 }),
        window: process.env.HTTP_RATE_LIMIT_WEB_WINDOW || '1m',
        windowMs: duration('HTTP_RATE_LIMIT_WEB_WINDOW_MS', parseDurationMs(process.env.HTTP_RATE_LIMIT_WEB_WINDOW, 60_000)),
        prefix: 'http:rate:web:',
      },
      auth: {
        limit: int('HTTP_RATE_LIMIT_AUTH', 20, { min: 1 }),
        window: process.env.HTTP_RATE_LIMIT_AUTH_WINDOW || '1m',
        windowMs: duration('HTTP_RATE_LIMIT_AUTH_WINDOW_MS', parseDurationMs(process.env.HTTP_RATE_LIMIT_AUTH_WINDOW, 60_000)),
        prefix: 'http:rate:auth:',
      },
    },
  },

  compression: {
    enabled: bool('HTTP_COMPRESSION_ENABLED', bool('HTTP_COMPRESSION', isProd)),
    minBytes: bytes('HTTP_COMPRESSION_MIN_BYTES', 1_024),
    probeBytes: bytes('HTTP_COMPRESSION_PROBE_BYTES', 16 * 1_024),
    encodings: csv('HTTP_COMPRESSION_ENCODINGS', ['br', 'gzip']),
  },

  accessLog: {
    enabled: bool('HTTP_ACCESS_LOG', isProd),
    slowMs: duration('HTTP_ACCESS_LOG_SLOW_MS', 250),
    sampleRate: Number(process.env.HTTP_ACCESS_LOG_SAMPLE_RATE || 1),
    includeQuery: bool('HTTP_ACCESS_LOG_QUERY', false),
    skip: csv('HTTP_ACCESS_LOG_SKIP', []),
  },

  metrics: {
    enabled: bool('HTTP_METRICS', true),
    prefix: process.env.HTTP_METRICS_PREFIX || 'rawnode_http',
    maxRouteLabels: int('HTTP_METRICS_MAX_ROUTE_LABELS', int('HTTP_METRICS_MAX_ROUTES', 2_000, { min: 1 }), { min: 1 }),
    maxErrors: int('HTTP_METRICS_MAX_ERRORS', 25, { min: 1 }),
    mode: process.env.HTTP_METRICS_MODE || (bool('HTTP_METRICS_BIND_EVENTS', false) ? 'events' : 'middleware'),
    bindEvents: bool('HTTP_METRICS_BIND_EVENTS', false),
  },

  eventLoop: {
    enabled: bool('HTTP_EVENT_LOOP_METRICS', isProd),
    resolution: int('HTTP_EVENT_LOOP_RESOLUTION_MS', 20, { min: 1 }),
  },

  health: {
    ready: false,
    timeoutMs: duration('HTTP_HEALTH_TIMEOUT_MS', 1_000),
    eventLoopDelay: bool('HTTP_HEALTH_EVENT_LOOP', true),
    eventLoopResolution: int('HTTP_HEALTH_EVENT_LOOP_RESOLUTION', 20, { min: 1 }),
  },

  diagnostics: {
    historyLimit: int('HTTP_DIAGNOSTIC_HISTORY', 256, { min: 0 }),
    routes: {
      enabled: bool('HTTP_INTERNAL_ROUTES', bool('HTTP_DIAGNOSTIC_ROUTES', false)),
      livePath: process.env.HTTP_HEALTH_PATH || '/health',
      readyPath: process.env.HTTP_READY_PATH || '/ready',
      metricsPath: process.env.HTTP_METRICS_PATH || '/metrics',
      metrics: bool('HTTP_METRICS_ROUTE', false),
    },
  },

  management: {
    enabled: bool('HTTP_INTERNAL_ROUTES', false),
    healthPath: process.env.HTTP_HEALTH_PATH || '/health',
    readyPath: process.env.HTTP_READY_PATH || '/ready',
    metricsPath: process.env.HTTP_METRICS_PATH || '/metrics',
    metrics: bool('HTTP_METRICS_ROUTE', false),
    token: process.env.HTTP_MANAGEMENT_TOKEN || process.env.HTTP_METRICS_TOKEN,
    public: bool('HTTP_MANAGEMENT_PUBLIC', false),
    allowLoopback: bool('HTTP_MANAGEMENT_LOOPBACK', !isProd),
    hideUnauthorized: bool('HTTP_MANAGEMENT_HIDE_UNAUTHORIZED', true),
    deepReady: bool('HTTP_READY_DEEP', true),
  },

  body: {
    enabled: bool('HTTP_BODY_PARSER', false),
    mount: bool('HTTP_SERVER_BODY_PARSER', false),
    maxBytes: bytes('HTTP_BODY_MAX_BYTES', bytes('HTTP_JSON_MAX_BYTES', 1024 * 1024)),
    asyncThresholdBytes: bytes('HTTP_JSON_ASYNC_THRESHOLD', 64 * 1024),
    timeoutMs: duration('HTTP_BODY_TIMEOUT', requestTimeout),
    keepRawBody: bool('HTTP_KEEP_RAW_BODY', false),
    strictJson: bool('HTTP_JSON_STRICT', false),
    cacheSmall: bool('HTTP_JSON_CACHE_SMALL', false),
    workers: int('HTTP_JSON_WORKERS', undefined, { min: 1 }),
    workerMaxPending: int('HTTP_JSON_WORKER_MAX_PENDING', undefined, { min: 1 }),
    json: true,
    urlencoded: true,
    text: false,
    raw: false,
    ndjson: false,
    multipart: false,
  },

  session: {
    default: bool('HTTP_SESSION_DEFAULT', true),
  },

  kernel: {
    global: bool('HTTP_KERNEL_GLOBAL', true),
  },

  signals: {
    enabled: bool('HTTP_SERVER_HANDLE_SIGNALS', bool('HTTP_HANDLE_SIGNALS', false)),
    signals: csv('HTTP_SHUTDOWN_SIGNALS', ['SIGTERM', 'SIGINT']),
    timeoutMs: shutdownTimeout,
    forceExit: bool('HTTP_SIGNAL_FORCE_EXIT', false),
    setExitCode: bool('HTTP_SIGNAL_SET_EXIT_CODE', true),
  },

  exceptions: {
    debug: bool('HTTP_EXCEPTION_DEBUG', !isProd),
    problemJson: bool('HTTP_PROBLEM_JSON', true),
    redact: ['authorization', 'cookie', 'set-cookie', 'x-csrf-token'],
  },
};