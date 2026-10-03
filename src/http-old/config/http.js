'use strict';

const integer = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
};

const enabled = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
};

export default {
  profile: process.env.HTTP_PROFILE || (process.env.NODE_ENV === 'production' ? 'enterprise' : 'safe'),

  server: {
    timeouts: {
      headersTimeout: integer('HTTP_HEADERS_TIMEOUT_MS', 15_000),
      requestTimeout: integer('HTTP_REQUEST_TIMEOUT_MS', 30_000),
      keepAliveTimeout: integer('HTTP_KEEP_ALIVE_TIMEOUT_MS', 5_000),
      handlerTimeout: integer('HTTP_HANDLER_TIMEOUT_MS', 0),
    },
    limits: {
      maxHeaderSize: integer('HTTP_MAX_HEADER_BYTES', 16 * 1024),
      maxHeadersCount: integer('HTTP_MAX_HEADERS', 100),
      maxRequestTargetBytes: integer('HTTP_MAX_TARGET_BYTES', 16 * 1024),
      maxPathSegments: integer('HTTP_MAX_PATH_SEGMENTS', 256),
      maxActiveRequests: integer('HTTP_MAX_ACTIVE_REQUESTS', 0),
      maxConnections: integer('HTTP_MAX_CONNECTIONS', 0),
      maxRequestsPerSocket: integer('HTTP_MAX_REQUESTS_PER_SOCKET', 1_000),
    },
    gracefulShutdown: {
      timeoutMs: integer('HTTP_SHUTDOWN_TIMEOUT_MS', 30_000),
      retryAfterSeconds: integer('HTTP_RETRY_AFTER_SECONDS', 1),
      closeUpgrades: true,
      force: true,
    },
  },

  context: {
    enabled: process.env.HTTP_CONTEXT !== 'false',
    asyncLocalStorage: process.env.HTTP_ASYNC_CONTEXT !== 'false',
    requestIdHeader: true,
    requestId: {
      header: 'x-request-id',
      responseHeader: 'X-Request-Id',
      trustIncoming: true,
      maxLength: integer('HTTP_REQUEST_ID_MAX_LENGTH', 128),
    },
  },

  metrics: {
    enabled: process.env.HTTP_METRICS !== 'false',
    prefix: process.env.HTTP_METRICS_PREFIX || 'rawnode_http',
    maxRouteLabels: integer('HTTP_METRICS_MAX_ROUTES', 1_024),
  },

  eventLoop: {
    enabled: enabled('HTTP_EVENT_LOOP_METRICS', process.env.NODE_ENV === 'production'),
    resolution: integer('HTTP_EVENT_LOOP_RESOLUTION_MS', 20),
  },

  diagnostics: {
    historyLimit: integer('HTTP_DIAGNOSTIC_HISTORY', 256),
  },

  security: {
    headers: {
      contentSecurityPolicy: process.env.HTTP_CSP || false,
      hsts: enabled('HTTP_HSTS', process.env.NODE_ENV === 'production'),
    },
  },
};
