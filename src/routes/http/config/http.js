'use strict';

const bool = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
};

const int = (name, fallback) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
};

export default {
  server: {
    host: process.env.HOST || process.env.HTTP_HOST || '0.0.0.0',
    port: int('PORT', int('HTTP_PORT', 3000)),
    headersTimeout: int('HTTP_HEADERS_TIMEOUT', 60_000),
    requestTimeout: int('HTTP_REQUEST_TIMEOUT', 300_000),
    keepAliveTimeout: int('HTTP_KEEP_ALIVE_TIMEOUT', 5_000),
    drainTimeoutMs: int('HTTP_DRAIN_TIMEOUT_MS', 30_000),
    attachWebSocket: process.env.HTTP_ATTACH_WS !== 'false',
    tls: {
      enabled: bool('HTTP_TLS', false),
      keyPath: process.env.HTTP_TLS_KEY,
      certPath: process.env.HTTP_TLS_CERT,
      caPath: process.env.HTTP_TLS_CA,
    },
  },

  response: {
    // Response-local only. Node's stream.pipeline() temporarily installs
    // completion/error listeners in addition to RawNode lifecycle observers.
    maxListeners: Math.min(256, Math.max(16, int('HTTP_RESPONSE_MAX_LISTENERS', 32))),
    pipelineListenerHeadroom: Math.min(32, Math.max(4, int('HTTP_PIPELINE_LISTENER_HEADROOM', 8))),
  },

  requestId: {
    enabled: process.env.HTTP_REQUEST_ID !== 'false',
    header: process.env.HTTP_REQUEST_ID_HEADER || 'x-request-id',
    expose: process.env.HTTP_REQUEST_ID_EXPOSE !== 'false',
    trustInbound: process.env.HTTP_REQUEST_ID_TRUST_INBOUND !== 'false',
  },

  trustedProxy: {
    enabled: bool('HTTP_TRUST_PROXY', false),
    trust: process.env.HTTP_TRUSTED_PROXIES || '127.0.0.1,::1',
  },

  security: {
    enabled: bool('HTTP_SECURITY_HEADERS', process.env.NODE_ENV === 'production'),
    headers: {
      profile: process.env.HTTP_SECURITY_PROFILE || (process.env.NODE_ENV === 'production' ? 'spa' : 'dev'),
      nonce: bool('HTTP_CSP_NONCE', false),
      cspReportOnly: bool('HTTP_CSP_REPORT_ONLY', false),
      forceHttps: bool('HTTP_FORCE_HTTPS', false),
      hstsMaxAge: int('HTTP_HSTS_MAX_AGE', 15_552_000),
    },
  },

  cors: {
    enabled: bool('HTTP_CORS', false),
    origins: process.env.HTTP_CORS_ORIGINS || false,
    credentials: bool('HTTP_CORS_CREDENTIALS', false),
    maxAge: int('HTTP_CORS_MAX_AGE', 600),
  },

  rateLimit: {
    enabled: bool('HTTP_RATE_LIMIT', false),
    limit: int('HTTP_RATE_LIMIT_MAX', 120),
    windowMs: int('HTTP_RATE_LIMIT_WINDOW_MS', 60_000),
    headers: process.env.HTTP_RATE_LIMIT_HEADERS !== 'false',
  },

  metrics: {
    enabled: process.env.HTTP_METRICS !== 'false',
    prefix: process.env.HTTP_METRICS_PREFIX || 'rawnode_http',
    maxRouteLabels: int('HTTP_METRICS_MAX_ROUTE_LABELS', 2000),
  },

  health: {
    ready: false,
    timeoutMs: int('HTTP_HEALTH_TIMEOUT_MS', 1000),
    eventLoopDelay: process.env.HTTP_HEALTH_EVENT_LOOP !== 'false',
  },

  diagnostics: {
    routes: {
      enabled: bool('HTTP_DIAGNOSTIC_ROUTES', false),
      livePath: process.env.HTTP_HEALTH_PATH || '/health',
      readyPath: process.env.HTTP_READY_PATH || '/ready',
      metricsPath: process.env.HTTP_METRICS_PATH || '/metrics',
      metrics: process.env.HTTP_METRICS_ROUTE !== 'false',
    },
  },

  exceptions: {
    debug: process.env.APP_ENV !== 'production' && process.env.NODE_ENV !== 'production',
    problemJson: process.env.HTTP_PROBLEM_JSON !== 'false',
    redact: ['authorization', 'cookie', 'set-cookie', 'x-csrf-token'],
  },
};


