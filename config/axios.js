'use strict';

// config/axios.js
// RawNode Axios enterprise client + framework-provider configuration.
//
// Compatibility contract:
// - development defaults to the `compat` Axios profile;
// - production defaults to the `production` profile;
// - all provider behavior is additive and may be tuned through AXIOS_* values;
// - credentials belong in environment/secret providers, never in this file.

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);

function string(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized === '' ? fallback : normalized;
}

function bool(name, fallback = false) {
  const value = string(name, undefined);
  if (value === undefined) return fallback;
  const normalized = value.toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const value = Number(string(name, undefined));
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
}

function number(name, fallback, min = -Infinity, max = Infinity) {
  const value = Number(string(name, undefined));
  return Number.isFinite(value) && value >= min && value <= max ? value : fallback;
}

function csv(name, fallback = []) {
  const value = string(name, undefined);
  const source = value === undefined ? fallback : value.split(',');
  return Array.from(new Set((Array.isArray(source) ? source : [source])
    .map((entry) => String(entry).trim())
    .filter(Boolean)));
}

function integerCsv(name, fallback = []) {
  return csv(name, fallback).map(Number).filter(Number.isSafeInteger);
}

const environment = string('APP_ENV', string('NODE_ENV', 'development')).toLowerCase();
const production = environment === 'production' || environment === 'prod';
const testing = environment === 'testing' || environment === 'test';

export default {
  profile: string('AXIOS_PROFILE', production ? 'production' : 'compat'),
  default: string('AXIOS_DEFAULT_CLIENT', 'default'),
  baseURL: string('AXIOS_BASE_URL', null),

  headers: {
    Accept: string('AXIOS_ACCEPT', 'application/json, text/plain, */*'),
    'User-Agent': string('AXIOS_USER_AGENT', 'RawNode-Axios/2.0'),
  },

  responseType: string('AXIOS_RESPONSE_TYPE', 'auto'),
  throwHttpErrors: bool('AXIOS_THROW_HTTP_ERRORS', false),
  decompress: bool('AXIOS_DECOMPRESS', true),

  timeout: {
    queueMs: int('AXIOS_QUEUE_TIMEOUT_MS', 5_000),
    connectMs: int('AXIOS_CONNECT_TIMEOUT_MS', 10_000),
    headersMs: int('AXIOS_HEADERS_TIMEOUT_MS', 30_000),
    bodyIdleMs: int('AXIOS_BODY_IDLE_TIMEOUT_MS', 30_000),
    totalMs: int('AXIOS_TOTAL_TIMEOUT_MS', production ? 30_000 : 60_000),
  },

  limits: {
    maxResponseBytes: int('AXIOS_MAX_RESPONSE_BYTES', 16 * 1024 * 1024, 1),
    maxDecompressedBytes: int('AXIOS_MAX_DECOMPRESSED_BYTES', 64 * 1024 * 1024, 1),
    maxCompressionRatio: int('AXIOS_MAX_COMPRESSION_RATIO', 100, 1),
    maxRequestBytes: int('AXIOS_MAX_REQUEST_BYTES', 64 * 1024 * 1024, 1),
    maxHeaderBytes: int('AXIOS_MAX_HEADER_BYTES', 64 * 1024, 1),
    maxHeaders: int('AXIOS_MAX_HEADERS', 256, 1),
    maxUrlBytes: int('AXIOS_MAX_URL_BYTES', 16 * 1024, 1),
    maxQueryParameters: int('AXIOS_MAX_QUERY_PARAMS', 2_048, 1),
    maxRedirects: int('AXIOS_MAX_REDIRECTS', 10, 0, 100),
  },

  transport: {
    default: string('AXIOS_TRANSPORT', 'http1'),
    keepAlive: bool('AXIOS_KEEP_ALIVE', true),
    keepAliveMsecs: int('AXIOS_KEEP_ALIVE_MS', 1_000),
    maxSockets: int('AXIOS_MAX_SOCKETS', 256, 1),
    maxFreeSockets: int('AXIOS_MAX_FREE_SOCKETS', 64, 1),
    maxTotalSockets: int('AXIOS_MAX_TOTAL_SOCKETS', 1_024, 1),
    scheduling: string('AXIOS_SOCKET_SCHEDULING', 'lifo'),
    socketTimeoutMs: int('AXIOS_SOCKET_TIMEOUT_MS', 0),

    http2: {
      enabled: bool('AXIOS_HTTP2', false),
      maxSessionsPerOrigin: int('AXIOS_HTTP2_SESSIONS', 1, 1),
      idleTimeoutMs: int('AXIOS_HTTP2_IDLE_TIMEOUT_MS', 30_000),
    },

    tls: {
      rejectUnauthorized: bool('AXIOS_TLS_VERIFY', true),
      minVersion: string('AXIOS_TLS_MIN_VERSION', 'TLSv1.2'),
    },
  },

  scheduler: {
    maxConcurrent: int('AXIOS_MAX_CONCURRENT', 512, 1),
    maxConcurrentPerOrigin: int('AXIOS_MAX_CONCURRENT_PER_ORIGIN', 128, 1),
    maxQueued: int('AXIOS_MAX_QUEUED', production ? 5_000 : 10_000, 1),
    maxQueuedBytes: int('AXIOS_MAX_QUEUED_BYTES', production ? 64 * 1024 * 1024 : 128 * 1024 * 1024, 1),
    queueTimeoutMs: int('AXIOS_QUEUE_TIMEOUT_MS', 5_000),
    overflow: string('AXIOS_QUEUE_OVERFLOW', 'reject'),
  },

  retry: {
    enabled: bool('AXIOS_RETRY', true),
    maxAttempts: int('AXIOS_RETRY_ATTEMPTS', 3, 1, 100),
    baseDelayMs: int('AXIOS_RETRY_DELAY_MS', 100),
    maxDelayMs: int('AXIOS_RETRY_MAX_DELAY_MS', 5_000),
    jitter: string('AXIOS_RETRY_JITTER', 'full'),
    honorRetryAfter: bool('AXIOS_RETRY_AFTER', true),
    retryNonIdempotentWithKey: bool('AXIOS_RETRY_NON_IDEMPOTENT_WITH_KEY', true),
    methods: csv('AXIOS_RETRY_METHODS', ['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']),
    statuses: integerCsv('AXIOS_RETRY_STATUSES', [408, 425, 429, 500, 502, 503, 504]),
    codes: csv('AXIOS_RETRY_CODES', [
      'ECONNRESET',
      'ECONNREFUSED',
      'EPIPE',
      'ETIMEDOUT',
      'EAI_AGAIN',
      'ENETUNREACH',
      'EHOSTUNREACH',
      'HTTP_CONNECT_TIMEOUT',
      'HTTP_HEADERS_TIMEOUT',
      'HTTP_BODY_IDLE_TIMEOUT',
    ]),
    budget: {
      enabled: bool('AXIOS_RETRY_BUDGET', true),
      ratio: number('AXIOS_RETRY_BUDGET_RATIO', 0.2, 0, 1),
      minRetries: int('AXIOS_RETRY_BUDGET_MIN', 10, 1),
      windowMs: int('AXIOS_RETRY_BUDGET_WINDOW_MS', 10_000, 1),
    },
  },

  redirects: {
    enabled: bool('AXIOS_REDIRECTS', true),
    max: int('AXIOS_MAX_REDIRECTS', 10, 0, 100),
    preservePost301302: bool('AXIOS_REDIRECT_PRESERVE_POST', false),
    allowProtocolDowngrade: bool('AXIOS_REDIRECT_ALLOW_DOWNGRADE', false),
    stripSensitiveHeadersOnCrossOrigin: bool('AXIOS_REDIRECT_STRIP_SENSITIVE', true),
  },

  circuitBreaker: {
    enabled: bool('AXIOS_CIRCUIT_BREAKER', production),
    minimumRequests: int('AXIOS_CIRCUIT_MIN_REQUESTS', 10, 1),
    windowSize: int('AXIOS_CIRCUIT_WINDOW', 50, 1),
    failureRate: number('AXIOS_CIRCUIT_FAILURE_RATE', 0.5, 0, 1),
    slowRequestMs: int('AXIOS_CIRCUIT_SLOW_MS', 5_000),
    slowRate: number('AXIOS_CIRCUIT_SLOW_RATE', 0.8, 0, 1),
    openMs: int('AXIOS_CIRCUIT_OPEN_MS', 30_000),
    halfOpenMax: int('AXIOS_CIRCUIT_HALF_OPEN_MAX', 2, 1),
  },

  cache: {
    enabled: bool('AXIOS_CACHE', false),
    defaultTtlMs: int('AXIOS_CACHE_TTL_MS', 0),
    staleIfErrorMs: int('AXIOS_CACHE_STALE_IF_ERROR_MS', 0),
    staleWhileRevalidateMs: int('AXIOS_CACHE_STALE_REVALIDATE_MS', 0),
    maxEntries: int('AXIOS_CACHE_MAX_ENTRIES', 1_000, 1),
    maxBytes: int('AXIOS_CACHE_MAX_BYTES', 64 * 1024 * 1024, 1),
    maxEntryBytes: int('AXIOS_CACHE_MAX_ENTRY_BYTES', 4 * 1024 * 1024, 1),
    coalesce: bool('AXIOS_CACHE_COALESCE', true),
    cacheAuthenticated: bool('AXIOS_CACHE_AUTHENTICATED', false),
    cacheSetCookie: bool('AXIOS_CACHE_SET_COOKIE', false),
    methods: csv('AXIOS_CACHE_METHODS', ['GET', 'HEAD']),
  },

  security: {
    mode: string('AXIOS_SECURITY_MODE', production ? 'production' : 'compat'),
    allowedProtocols: csv('AXIOS_ALLOWED_PROTOCOLS', ['http:', 'https:']),
    allowedHosts: csv('AXIOS_ALLOWED_HOSTS', []),
    deniedHosts: csv('AXIOS_DENIED_HOSTS', []),
    allowedPorts: integerCsv('AXIOS_ALLOWED_PORTS', []),
    deniedPorts: integerCsv('AXIOS_DENIED_PORTS', []),
    allowPrivateNetworks: bool('AXIOS_ALLOW_PRIVATE_NETWORKS', !production),
    allowLoopback: bool('AXIOS_ALLOW_LOOPBACK', !production),
    allowLinkLocal: bool('AXIOS_ALLOW_LINK_LOCAL', false),
    allowCredentialsInUrl: bool('AXIOS_ALLOW_URL_CREDENTIALS', false),
    validateDns: bool('AXIOS_VALIDATE_DNS', true),
    pinResolvedAddress: bool('AXIOS_PIN_DNS', true),
    blockDnsRebinding: bool('AXIOS_BLOCK_DNS_REBINDING', true),
    redactQuery: csv('AXIOS_REDACT_QUERY', [
      'token', 'access_token', 'api_key', 'apikey', 'key', 'secret',
      'signature', 'sig', 'password',
    ]),
  },

  observability: {
    enabled: bool('AXIOS_METRICS', true),
    prefix: string('AXIOS_METRICS_PREFIX', 'rawnode_axios'),
    historyLimit: int('AXIOS_HISTORY_LIMIT', 256, 1),
    slowMs: int('AXIOS_SLOW_MS', 1_000),
    diagnosticsChannel: bool('AXIOS_DIAGNOSTICS_CHANNEL', true),
    emitEvents: bool('AXIOS_EVENTS', true),
    redact: bool('AXIOS_REDACT', true),
  },

  workers: {
    json: {
      enabled: bool('AXIOS_JSON_WORKERS', production),
      thresholdBytes: int('AXIOS_JSON_WORKER_THRESHOLD', 256 * 1024, 1),
      size: int('AXIOS_JSON_WORKER_SIZE', 1, 1),
      maxQueued: int('AXIOS_JSON_WORKER_MAX_QUEUED', 128, 1),
      maxQueuedBytes: int('AXIOS_JSON_WORKER_MAX_BYTES', 64 * 1024 * 1024, 1),
      timeoutMs: int('AXIOS_JSON_WORKER_TIMEOUT_MS', 30_000, 1),
      closeTimeoutMs: int('AXIOS_JSON_WORKER_CLOSE_TIMEOUT_MS', 5_000, 1),
      overflow: string('AXIOS_JSON_WORKER_OVERFLOW', production ? 'reject' : 'sync'),
      respawn: bool('AXIOS_JSON_WORKER_RESPAWN', true),
    },
  },

  // Framework-provider orchestration. This section is removed before the core
  // AxiosConfiguration is constructed, so provider controls never leak into
  // individual request/client configuration.
  provider: {
    enabled: bool('AXIOS_ENABLED', true),
    required: bool('AXIOS_REQUIRED', false),

    boot: {
      eagerDefault: bool('AXIOS_EAGER_DEFAULT', production),
      eagerAll: bool('AXIOS_EAGER_ALL', false),
      eagerClients: csv('AXIOS_EAGER_CLIENTS', []),
      requiredClients: csv('AXIOS_REQUIRED_CLIENTS', []),
      concurrency: int('AXIOS_BOOT_CONCURRENCY', 4, 1, 128),
      failFast: bool('AXIOS_FAIL_FAST', false),
      healthCheckOnBoot: bool('AXIOS_HEALTH_CHECK_ON_BOOT', production),
      freezeClients: bool('AXIOS_FREEZE_CLIENTS', production),
      closeTimeoutMs: int('AXIOS_SHUTDOWN_TIMEOUT_MS', 10_000, 1),
      healthTimeoutMs: int('AXIOS_HEALTH_TIMEOUT_MS', 5_000, 1),
      bootSummary: bool('AXIOS_BOOT_SUMMARY', true),
    },

    health: {
      enabled: bool('AXIOS_HEALTH_ENABLED', true),
      critical: bool('AXIOS_READINESS_CRITICAL', false),
      failOnDegraded: bool('AXIOS_FAIL_ON_DEGRADED', false),
      instantiateConfigured: bool('AXIOS_HEALTH_INSTANTIATE_CONFIGURED', false),
      heartbeatMs: int('AXIOS_HEALTH_HEARTBEAT_MS', 0),
      timeoutMs: int('AXIOS_HEALTH_TIMEOUT_MS', 5_000, 1),
      probeOnBoot: bool('AXIOS_HEALTH_PROBE_ON_BOOT', false),
      probeOnReadiness: bool('AXIOS_HEALTH_PROBE_ON_READINESS', false),
      probes: {
        // Example:
        // payments: {
        //   client: 'payments',
        //   url: '/health',
        //   method: 'HEAD',
        //   statuses: [200, 204],
        //   timeoutMs: 2_000,
        //   required: true,
        // },
      },
    },

    // Request-scope metadata propagation. Request IDs and W3C trace headers
    // are safe defaults. Baggage and tenant headers remain opt-in because they
    // can disclose application-specific metadata to external upstreams.
    context: {
      enabled: bool('AXIOS_CONTEXT', true),
      propagateRequestId: bool('AXIOS_CONTEXT_REQUEST_ID', true),
      propagateTrace: bool('AXIOS_CONTEXT_TRACE', true),
      propagateTracestate: bool('AXIOS_CONTEXT_TRACESTATE', true),
      propagateBaggage: bool('AXIOS_CONTEXT_BAGGAGE', false),
      propagateTenant: bool('AXIOS_CONTEXT_TENANT', false),
      trustedClients: csv('AXIOS_CONTEXT_TRUSTED_CLIENTS', []),
      requestIdHeader: string('AXIOS_CONTEXT_REQUEST_ID_HEADER', 'x-request-id'),
      tenantHeader: string('AXIOS_CONTEXT_TENANT_HEADER', 'x-tenant-id'),
      maxHeaderBytes: int('AXIOS_CONTEXT_MAX_HEADER_BYTES', 8 * 1024, 128, 64 * 1024),
      maxRequestIdBytes: int('AXIOS_CONTEXT_MAX_REQUEST_ID_BYTES', 256, 16, 4 * 1024),
      maxTracestateBytes: int('AXIOS_CONTEXT_MAX_TRACESTATE_BYTES', 512, 16, 4 * 1024),
      maxBaggageBytes: int('AXIOS_CONTEXT_MAX_BAGGAGE_BYTES', 4 * 1024, 16, 32 * 1024),
      maxTenantBytes: int('AXIOS_CONTEXT_MAX_TENANT_BYTES', 256, 1, 4 * 1024),
    },

    integrations: {
      applicationHelpers: {
        enabled: bool('AXIOS_APP_HELPERS', true),
        collision: string('AXIOS_HELPER_COLLISION', 'keep'),
      },
      logger: {
        enabled: bool('AXIOS_LOG_INTEGRATION', true),
        errors: bool('AXIOS_LOG_ERRORS', true),
        retries: bool('AXIOS_LOG_RETRIES', false),
        slow: bool('AXIOS_LOG_SLOW', true),
        slowMs: int('AXIOS_LOG_SLOW_MS', int('AXIOS_SLOW_MS', 1_000)),
      },
      events: {
        enabled: bool('AXIOS_BRIDGE_EVENTS', false),
        requests: bool('AXIOS_BRIDGE_REQUESTS', false),
        responses: bool('AXIOS_BRIDGE_RESPONSES', false),
        retries: bool('AXIOS_BRIDGE_RETRIES', true),
        errors: bool('AXIOS_BRIDGE_ERRORS', true),
      },
      cache: {
        enabled: bool('AXIOS_RAWNODE_CACHE_ADAPTER', false),
        required: bool('AXIOS_RAWNODE_CACHE_REQUIRED', false),
        binding: string('AXIOS_CACHE_BINDING', 'cache'),
        prefix: string('AXIOS_CACHE_PREFIX', 'rawnode:http:'),
      },
      readiness: {
        enabled: bool('AXIOS_READINESS', true),
        name: string('AXIOS_READINESS_NAME', 'axios'),
      },
      extensions: {
        enabled: bool('AXIOS_EXTENSIONS', true),
        errorPolicy: string('AXIOS_EXTENSION_ERROR_POLICY', production ? 'warn' : 'warn'),
      },
      clientOptionsBinding: string('AXIOS_CLIENT_OPTIONS_BINDING', 'axios.client.options'),
    },

    commands: {
      enabled: bool('AXIOS_COMMANDS', true),
    },

    testing: {
      enabled: bool('AXIOS_TESTING', testing),
    },

    bindings: {
      collision: string('AXIOS_BINDING_COLLISION', 'replace'),
    },

    instrumentation: {
      includeStack: bool('AXIOS_INCLUDE_STACK', !production),
    },
  },

  clients: {
    // Named clients are lazy and inherit the root configuration.
    //
    // payments: {
    //   baseURL: process.env.PAYMENTS_API_URL,
    //   headers: { Authorization: `Bearer ${process.env.PAYMENTS_API_TOKEN}` },
    //   timeout: { totalMs: 15_000 },
    //   retry: { maxAttempts: 2 },
    //   cache: { enabled: false },
    // },
  },
};