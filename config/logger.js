'use strict';

// config/logger.js

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, min = 0) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.max(min, Math.trunc(value)) : fallback;
}

function list(name, fallback = []) {
  const value = process.env[name];
  if (value == null || value === '') return [...fallback];
  return String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}

function optionalBoolean(value) {
  if (value == null || value === '') return undefined;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return undefined;
}

function logFileName() {
  const legacy = process.env.LOG_FILE;
  return process.env.LOG_FILE_NAME
    || (optionalBoolean(legacy) === undefined ? legacy : undefined)
    || 'application.log';
}

const environment = process.env.APP_ENV || process.env.NODE_ENV || 'development';
const production = environment === 'production';
const service = process.env.LOG_SERVICE || process.env.APP_NAME || process.env.RAWNODE_APP_NAME || 'RawNode';

const consoleEnabled = bool('LOG_CONSOLE_ENABLED', true);
const fileEnabled = bool('LOG_FILE_ENABLED', false);
const auditEnabled = bool('LOG_AUDIT_ENABLED', false);
const redisEnabled = bool('LOG_REDIS_ENABLED', false);
const remoteHttpEnabled = bool('LOG_REMOTE_HTTP_ENABLED', false);
const tcpEnabled = bool('LOG_TCP_ENABLED', false);
const udpEnabled = bool('LOG_UDP_ENABLED', false);
const consoleJson = bool('LOG_CONSOLE_JSON', production);

const knownChannels = new Set(['console', 'daily', 'audit', 'redis', 'remote-http', 'tcp', 'udp', 'null']);
const configuredStack = list('LOG_STACK_CHANNELS', []);
const defaultStack = [
  consoleEnabled && 'console',
  fileEnabled && 'daily',
  auditEnabled && 'audit',
  redisEnabled && 'redis',
  remoteHttpEnabled && 'remote-http',
  tcpEnabled && 'tcp',
  udpEnabled && 'udp',
].filter(Boolean);
const stackChannels = (configuredStack.length ? configuredStack : defaultStack)
  .filter((name) => knownChannels.has(name));
if (!stackChannels.length) stackChannels.push('null');


export default {
  enabled: bool('LOG_ENABLED', true),
  profile: process.env.LOG_PROFILE || (production ? 'production' : 'v1'),
  level: process.env.LOG_LEVEL || (production ? 'info' : 'debug'),
  mode: process.env.LOG_MODE || (production ? 'object' : 'json'),
  channel: process.env.LOG_CHANNEL || 'stack',
  service,
  environment,

  provider: {
    strictConfig: bool('LOG_STRICT_CONFIG', production),
    failFast: bool('LOG_FAIL_FAST', production),
    bootSummary: bool('LOG_BOOT_SUMMARY', true),
    healthCheckOnBoot: bool('LOG_HEALTH_CHECK_ON_BOOT', production),
    readyTimeoutMs: int('LOG_READY_TIMEOUT_MS', 10_000, 1),
    flushTimeoutMs: int('LOG_FLUSH_TIMEOUT_MS', 5_000, 1),
    shutdownTimeoutMs: int('LOG_SHUTDOWN_TIMEOUT_MS', 10_000, 1),
    globals: bool('LOG_GLOBALS', true),
    doctorOnBoot: bool('LOG_DOCTOR_ON_BOOT', false),
    doctorFailFast: bool('LOG_DOCTOR_FAIL_FAST', production),
    reopenOnSighup: bool('LOG_REOPEN_ON_SIGHUP', false),
  },

  context: {
    enabled: bool('LOG_CONTEXT', true),
  },

  security: {
    redact: bool('LOG_REDACT', true),
    sanitize: bool('LOG_SANITIZE', true),
    stripAnsi: bool('LOG_STRIP_ANSI', production),
    replacement: process.env.LOG_REDACTION_REPLACEMENT || '[REDACTED]',
    paths: list('LOG_REDACTION_PATHS', []),
  },

  queue: {
    maxItems: int('LOG_QUEUE_MAX_ITEMS', 20_000, 1),
    maxBytes: int('LOG_QUEUE_MAX_BYTES', 64 * 1024 * 1024, 1),
    overflow: process.env.LOG_QUEUE_OVERFLOW || 'severity-aware',
    budgetMs: int('LOG_QUEUE_BUDGET_MS', 6),
    maxPerSlice: int('LOG_QUEUE_MAX_PER_SLICE', 1_000, 1),
    flushTimeoutMs: int('LOG_QUEUE_FLUSH_TIMEOUT_MS', 5_000, 1),
    writeTimeoutMs: int('LOG_WRITE_TIMEOUT_MS', 10_000, 1),
    maxRetries: int('LOG_TRANSPORT_RETRIES', 2),
    retryDelayMs: int('LOG_RETRY_DELAY_MS', 50),
    retryMaxDelayMs: int('LOG_RETRY_MAX_DELAY_MS', 2_000),
  },

  circuitBreaker: {
    threshold: int('LOG_CIRCUIT_THRESHOLD', 5, 1),
    resetTimeoutMs: int('LOG_CIRCUIT_RESET_MS', 30_000, 1),
  },

  observability: {
    enabled: bool('LOG_METRICS', true),
    prefix: process.env.LOG_METRICS_PREFIX || 'rawnode_logger',
  },

  processErrors: {
    enabled: bool('LOG_PROCESS_ERRORS', true),
    uncaughtException: bool('LOG_CAPTURE_UNCAUGHT', true),
    unhandledRejection: bool('LOG_CAPTURE_REJECTIONS', true),
    warning: bool('LOG_CAPTURE_WARNINGS', !production),
    exitOnUncaught: bool('LOG_EXIT_ON_UNCAUGHT', false),
    flushTimeoutMs: int('LOG_PROCESS_FLUSH_TIMEOUT_MS', 5_000, 1),
  },

  http: {
    enabled: bool('LOG_HTTP_ENABLED', true),
    requestLevel: process.env.LOG_HTTP_REQUEST_LEVEL || 'info',
    responseLevel: process.env.LOG_HTTP_RESPONSE_LEVEL || 'info',
    errorLevel: process.env.LOG_HTTP_ERROR_LEVEL || 'error',
    requestIdHeader: process.env.LOG_HTTP_REQUEST_ID_HEADER || process.env.HTTP_REQUEST_ID_HEADER || 'x-request-id',
    logRequest: bool('LOG_HTTP_REQUESTS', true),
    logResponse: bool('LOG_HTTP_RESPONSES', true),
    includeHeaders: bool('LOG_HTTP_HEADERS', false),
  },

  events: {
    enabled: bool('LOG_EVENTS_ENABLED', false),
    channel: process.env.LOG_EVENTS_CHANNEL || 'events',
    listeners: {
      // 'mongo:provider:failed': 'error',
      // 'payment:failed': { level: 'error', mapper: (event) => event },
    },
  },

  channels: {
    stack: {
      driver: 'stack',
      channels: stackChannels,
      ignoreExceptions: false,
    },

    console: {
      driver: 'console',
      enabled: consoleEnabled,
      level: process.env.LOG_CONSOLE_LEVEL || undefined,
      format: consoleJson ? 'json' : 'text',
      json: consoleJson,
      structured: consoleJson,
      colors: !consoleJson && !process.env.NO_COLOR && bool('LOG_COLORS', true),
      prefix: process.env.LOG_PREFIX ?? `[${service}] `,
      suffix: process.env.LOG_SUFFIX ?? '',
      textOptions: {
        includeTimestamp: true,
        includeLevel: true,
        includeChannel: true,
        includeContext: bool('LOG_CONSOLE_CONTEXT', false),
        separator: process.env.LOG_CONSOLE_SEPARATOR || ' ',
      },
    },

    daily: {
      driver: 'file',
      enabled: fileEnabled,
      level: process.env.LOG_FILE_LEVEL || undefined,
      directory: process.env.LOG_DIRECTORY || process.env.LOG_DIR || 'storage/logs',
      filename: logFileName(),
      maxBytes: int('LOG_FILE_MAX_BYTES', 25 * 1024 * 1024, 1),
      rotateIntervalMs: int('LOG_ROTATE_INTERVAL_MS', 24 * 60 * 60 * 1_000),
      compress: bool('LOG_COMPRESS', true),
      fsync: bool('LOG_FILE_FSYNC', false),
      retention: {
        maxFiles: int('LOG_RETENTION_FILES', 14),
        maxAgeMs: int('LOG_RETENTION_AGE_MS', 14 * 24 * 60 * 60 * 1_000),
        maxBytes: int('LOG_RETENTION_BYTES', 2 * 1024 * 1024 * 1024),
      },
    },

    audit: {
      driver: 'audit',
      enabled: auditEnabled,
      level: process.env.LOG_AUDIT_LEVEL || 'notice',
      directory: process.env.LOG_AUDIT_DIRECTORY || 'storage/logs/audit',
      filename: process.env.LOG_AUDIT_FILE || 'audit.ndjson',
      secret: process.env.LOG_AUDIT_SECRET || process.env.APP_KEY,
      keyId: process.env.LOG_AUDIT_KEY_ID || 'primary',
      fsync: bool('LOG_AUDIT_FSYNC', true),
      retention: {
        maxFiles: int('LOG_AUDIT_RETENTION_FILES', 90),
        maxAgeMs: int('LOG_AUDIT_RETENTION_AGE_MS', 90 * 24 * 60 * 60 * 1_000),
      },
    },

    redis: {
      driver: 'redis-stream',
      enabled: redisEnabled,
      binding: process.env.LOG_REDIS_BINDING || 'redis',
      stream: process.env.LOG_REDIS_STREAM || 'rawnode:logs',
      maxLength: int('LOG_REDIS_MAX_LENGTH', 100_000, 100),
      approximate: bool('LOG_REDIS_APPROXIMATE', true),
    },

    'remote-http': {
      driver: 'http-batch',
      enabled: remoteHttpEnabled,
      url: process.env.LOG_REMOTE_HTTP_URL,
      batchSize: int('LOG_REMOTE_HTTP_BATCH_SIZE', 250, 1),
      flushIntervalMs: int('LOG_REMOTE_HTTP_FLUSH_MS', 1_000, 1),
      requestTimeoutMs: int('LOG_REMOTE_HTTP_TIMEOUT_MS', 10_000, 1),
      headers: {},
    },

    tcp: {
      driver: bool('LOG_TCP_TLS', false) ? 'tls' : 'tcp',
      enabled: tcpEnabled,
      host: process.env.LOG_TCP_HOST || '127.0.0.1',
      port: int('LOG_TCP_PORT', 0),
      reconnect: bool('LOG_TCP_RECONNECT', true),
    },

    udp: {
      driver: 'udp',
      enabled: udpEnabled,
      host: process.env.LOG_UDP_HOST || '127.0.0.1',
      port: int('LOG_UDP_PORT', 0),
      maxPacketBytes: int('LOG_UDP_MAX_PACKET_BYTES', 60 * 1024, 512),
    },

    null: {
      driver: 'null',
      enabled: true,
    },
  },
};