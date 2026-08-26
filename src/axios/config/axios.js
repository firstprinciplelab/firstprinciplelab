'use strict';

const bool = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).trim().toLowerCase());
};
const int = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= 0 ? value : fallback;
};
const csv = (name, fallback = []) => {
  const value = process.env[name];
  return value ? String(value).split(',').map((entry) => entry.trim()).filter(Boolean) : fallback;
};

export default {
  profile: process.env.AXIOS_PROFILE || (process.env.NODE_ENV === 'production' ? 'production' : 'compat'),
  default: process.env.AXIOS_DEFAULT_CLIENT || 'default',
  baseURL: process.env.AXIOS_BASE_URL || null,
  headers: {
    Accept: 'application/json, text/plain, */*',
    'User-Agent': process.env.AXIOS_USER_AGENT || 'RawNode-Axios/2.0',
  },
  responseType: process.env.AXIOS_RESPONSE_TYPE || 'auto',
  throwHttpErrors: bool('AXIOS_THROW_HTTP_ERRORS', false),
  decompress: process.env.AXIOS_DECOMPRESS !== 'false',

  timeout: {
    queueMs: int('AXIOS_QUEUE_TIMEOUT_MS', 5_000),
    connectMs: int('AXIOS_CONNECT_TIMEOUT_MS', 10_000),
    headersMs: int('AXIOS_HEADERS_TIMEOUT_MS', 30_000),
    bodyIdleMs: int('AXIOS_BODY_IDLE_TIMEOUT_MS', 30_000),
    totalMs: int('AXIOS_TOTAL_TIMEOUT_MS', 60_000),
  },

  limits: {
    maxResponseBytes: int('AXIOS_MAX_RESPONSE_BYTES', 16 * 1024 * 1024),
    maxDecompressedBytes: int('AXIOS_MAX_DECOMPRESSED_BYTES', 64 * 1024 * 1024),
    maxCompressionRatio: int('AXIOS_MAX_COMPRESSION_RATIO', 100),
    maxRequestBytes: int('AXIOS_MAX_REQUEST_BYTES', 64 * 1024 * 1024),
    maxHeaderBytes: int('AXIOS_MAX_HEADER_BYTES', 64 * 1024),
    maxHeaders: int('AXIOS_MAX_HEADERS', 256),
    maxUrlBytes: int('AXIOS_MAX_URL_BYTES', 16 * 1024),
    maxQueryParameters: int('AXIOS_MAX_QUERY_PARAMS', 2_048),
    maxRedirects: int('AXIOS_MAX_REDIRECTS', 10),
  },

  transport: {
    default: process.env.AXIOS_TRANSPORT || 'http1',
    keepAlive: process.env.AXIOS_KEEP_ALIVE !== 'false',
    keepAliveMsecs: int('AXIOS_KEEP_ALIVE_MS', 1_000),
    maxSockets: int('AXIOS_MAX_SOCKETS', 256),
    maxFreeSockets: int('AXIOS_MAX_FREE_SOCKETS', 64),
    maxTotalSockets: int('AXIOS_MAX_TOTAL_SOCKETS', 1_024),
    scheduling: process.env.AXIOS_SOCKET_SCHEDULING || 'lifo',
    http2: {
      enabled: bool('AXIOS_HTTP2', false),
      maxSessionsPerOrigin: int('AXIOS_HTTP2_SESSIONS', 1),
      idleTimeoutMs: int('AXIOS_HTTP2_IDLE_TIMEOUT_MS', 30_000),
    },
    tls: {
      rejectUnauthorized: process.env.AXIOS_TLS_VERIFY !== 'false',
      minVersion: process.env.AXIOS_TLS_MIN_VERSION || 'TLSv1.2',
    },
  },

  scheduler: {
    maxConcurrent: int('AXIOS_MAX_CONCURRENT', 512),
    maxConcurrentPerOrigin: int('AXIOS_MAX_CONCURRENT_PER_ORIGIN', 128),
    maxQueued: int('AXIOS_MAX_QUEUED', 10_000),
    maxQueuedBytes: int('AXIOS_MAX_QUEUED_BYTES', 128 * 1024 * 1024),
    queueTimeoutMs: int('AXIOS_QUEUE_TIMEOUT_MS', 5_000),
    overflow: process.env.AXIOS_QUEUE_OVERFLOW || 'reject',
  },

  retry: {
    enabled: process.env.AXIOS_RETRY !== 'false',
    maxAttempts: int('AXIOS_RETRY_ATTEMPTS', 3),
    baseDelayMs: int('AXIOS_RETRY_DELAY_MS', 100),
    maxDelayMs: int('AXIOS_RETRY_MAX_DELAY_MS', 5_000),
    jitter: process.env.AXIOS_RETRY_JITTER || 'full',
    methods: csv('AXIOS_RETRY_METHODS', ['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']),
    statuses: csv('AXIOS_RETRY_STATUSES', ['408', '425', '429', '500', '502', '503', '504']).map(Number),
    budget: {
      enabled: process.env.AXIOS_RETRY_BUDGET !== 'false',
      ratio: Number(process.env.AXIOS_RETRY_BUDGET_RATIO || 0.2),
      minRetries: int('AXIOS_RETRY_BUDGET_MIN', 10),
      windowMs: int('AXIOS_RETRY_BUDGET_WINDOW_MS', 10_000),
    },
  },

  circuitBreaker: {
    enabled: bool('AXIOS_CIRCUIT_BREAKER', process.env.NODE_ENV === 'production'),
    minimumRequests: int('AXIOS_CIRCUIT_MIN_REQUESTS', 10),
    windowSize: int('AXIOS_CIRCUIT_WINDOW', 50),
    failureRate: Number(process.env.AXIOS_CIRCUIT_FAILURE_RATE || 0.5),
    openMs: int('AXIOS_CIRCUIT_OPEN_MS', 30_000),
    halfOpenMax: int('AXIOS_CIRCUIT_HALF_OPEN_MAX', 2),
  },

  cache: {
    enabled: bool('AXIOS_CACHE', false),
    defaultTtlMs: int('AXIOS_CACHE_TTL_MS', 0),
    staleIfErrorMs: int('AXIOS_CACHE_STALE_IF_ERROR_MS', 0),
    staleWhileRevalidateMs: int('AXIOS_CACHE_STALE_REVALIDATE_MS', 0),
    maxEntries: int('AXIOS_CACHE_MAX_ENTRIES', 1_000),
    maxBytes: int('AXIOS_CACHE_MAX_BYTES', 64 * 1024 * 1024),
    maxEntryBytes: int('AXIOS_CACHE_MAX_ENTRY_BYTES', 4 * 1024 * 1024),
    coalesce: process.env.AXIOS_CACHE_COALESCE !== 'false',
  },

  security: {
    mode: process.env.AXIOS_SECURITY_MODE || (process.env.NODE_ENV === 'production' ? 'production' : 'compat'),
    allowedProtocols: csv('AXIOS_ALLOWED_PROTOCOLS', ['http:', 'https:']),
    allowedHosts: csv('AXIOS_ALLOWED_HOSTS', []),
    deniedHosts: csv('AXIOS_DENIED_HOSTS', []),
    allowedPorts: csv('AXIOS_ALLOWED_PORTS', []).map(Number),
    deniedPorts: csv('AXIOS_DENIED_PORTS', []).map(Number),
    allowPrivateNetworks: bool('AXIOS_ALLOW_PRIVATE_NETWORKS', process.env.NODE_ENV !== 'production'),
    allowLoopback: bool('AXIOS_ALLOW_LOOPBACK', process.env.NODE_ENV !== 'production'),
    allowLinkLocal: bool('AXIOS_ALLOW_LINK_LOCAL', false),
    validateDns: process.env.AXIOS_VALIDATE_DNS !== 'false',
    pinResolvedAddress: process.env.AXIOS_PIN_DNS !== 'false',
    blockDnsRebinding: process.env.AXIOS_BLOCK_DNS_REBINDING !== 'false',
  },

  observability: {
    enabled: process.env.AXIOS_METRICS !== 'false',
    prefix: process.env.AXIOS_METRICS_PREFIX || 'rawnode_axios',
    historyLimit: int('AXIOS_HISTORY_LIMIT', 256),
    slowMs: int('AXIOS_SLOW_MS', 1_000),
    diagnosticsChannel: process.env.AXIOS_DIAGNOSTICS_CHANNEL !== 'false',
    emitEvents: process.env.AXIOS_EVENTS !== 'false',
    redact: true,
  },

  workers: {
    json: {
      enabled: bool('AXIOS_JSON_WORKERS', false),
      thresholdBytes: int('AXIOS_JSON_WORKER_THRESHOLD', 256 * 1024),
      size: int('AXIOS_JSON_WORKER_SIZE', 1),
      maxQueued: int('AXIOS_JSON_WORKER_MAX_QUEUED', 128),
      maxQueuedBytes: int('AXIOS_JSON_WORKER_MAX_BYTES', 64 * 1024 * 1024),
      timeoutMs: int('AXIOS_JSON_WORKER_TIMEOUT_MS', 30_000),
      overflow: process.env.AXIOS_JSON_WORKER_OVERFLOW || 'sync',
    },
  },

  clients: {
    // payments: {
    //   baseURL: process.env.PAYMENTS_API_URL,
    //   headers: { Authorization: `Bearer ${process.env.PAYMENTS_API_TOKEN}` },
    //   timeout: { totalMs: 15_000 },
    //   retry: { maxAttempts: 2 },
    // },
  },
};
