'use strict';

const bool = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
};
const int = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
};

const runtime = process.env.APP_ENV || process.env.NODE_ENV || 'development';
const production = runtime === 'production';

module.exports = {
  profile: process.env.PAYMENT_PROFILE || (production ? 'strict' : 'v1'),
  environment: process.env.PAYMENT_ENVIRONMENT || (production ? 'production' : 'sandbox'),
  default: process.env.PAYMENT_PROVIDER || 'stripe',
  providers: {
    stripe: {
      enabled: Boolean(process.env.STRIPE_API_KEY || process.env.STRIPE_SANDBOX_API_KEY),
      apiKey: production
        ? process.env.STRIPE_API_KEY
        : (process.env.STRIPE_SANDBOX_API_KEY || process.env.STRIPE_API_KEY),
      baseUrl: process.env.STRIPE_HOST || 'api.stripe.com',
      port: int('STRIPE_PORT', 443),
      apiVersion: process.env.STRIPE_API_VERSION || undefined,
      timeoutMs: int('STRIPE_TIMEOUT_MS', int('PAYMENT_TIMEOUT_MS', 30_000)),
      maxResponseBytes: int('STRIPE_MAX_RESPONSE_BYTES', 2 * 1024 * 1024),
      webhookSecrets: [process.env.STRIPE_WEBHOOK_SECRET].filter(Boolean),
    },
  },
  transport: {
    timeoutMs: int('PAYMENT_TIMEOUT_MS', 30_000),
    connectTimeoutMs: int('PAYMENT_CONNECT_TIMEOUT_MS', 5_000),
    maxResponseBytes: int('PAYMENT_MAX_RESPONSE_BYTES', 2 * 1024 * 1024),
    maxSockets: int('PAYMENT_MAX_SOCKETS', 64),
    maxFreeSockets: int('PAYMENT_MAX_FREE_SOCKETS', 16),
    keepAliveMsecs: int('PAYMENT_KEEP_ALIVE_MS', 1_000),
    minVersion: process.env.PAYMENT_TLS_MIN_VERSION || 'TLSv1.2',
  },
  retries: {
    maxRetries: int('PAYMENT_MAX_RETRIES', 2),
    baseDelayMs: int('PAYMENT_RETRY_BASE_MS', 100),
    maxDelayMs: int('PAYMENT_RETRY_MAX_MS', 5_000),
    jitter: Number.isFinite(Number(process.env.PAYMENT_RETRY_JITTER))
      ? Number(process.env.PAYMENT_RETRY_JITTER)
      : 0.2,
  },
  circuitBreaker: {
    failureThreshold: int('PAYMENT_CIRCUIT_FAILURES', 5),
    resetTimeoutMs: int('PAYMENT_CIRCUIT_RESET_MS', 15_000),
    halfOpenMaxCalls: int('PAYMENT_CIRCUIT_HALF_OPEN', 1),
  },
  bulkhead: {
    concurrency: int('PAYMENT_CONCURRENCY', 32),
    maxPending: int('PAYMENT_MAX_PENDING', 10_000),
  },
  queue: {
    driver: process.env.PAYMENT_QUEUE_DRIVER || 'memory',
    worker: bool('PAYMENT_QUEUE_WORKER', false),
    stream: process.env.PAYMENT_QUEUE_STREAM || 'rawnode:payment:jobs',
    deadLetterStream: process.env.PAYMENT_QUEUE_DEAD_STREAM || 'rawnode:payment:jobs:dead',
    group: process.env.PAYMENT_QUEUE_GROUP || 'rawnode-payment',
    consumer: process.env.PAYMENT_QUEUE_CONSUMER || undefined,
    maxLength: int('PAYMENT_QUEUE_MAX_LENGTH', 100_000),
    batchSize: int('PAYMENT_QUEUE_BATCH_SIZE', 25),
    blockMs: int('PAYMENT_QUEUE_BLOCK_MS', 5_000),
    maxAttempts: int('PAYMENT_QUEUE_MAX_ATTEMPTS', 5),
    retryBaseMs: int('PAYMENT_QUEUE_RETRY_BASE_MS', 250),
    retryMaxMs: int('PAYMENT_QUEUE_RETRY_MAX_MS', 30_000),
    concurrency: int('PAYMENT_QUEUE_CONCURRENCY', 8),
    maxPending: int('PAYMENT_QUEUE_MAX_PENDING', 10_000),
    maxPendingBytes: int('PAYMENT_QUEUE_MAX_BYTES', 64 * 1024 * 1024),
    defaultTimeoutMs: int('PAYMENT_QUEUE_TIMEOUT_MS', 60_000),
  },
  idempotency: {
    enabled: process.env.PAYMENT_IDEMPOTENCY !== 'false',
    ttlMs: int('PAYMENT_IDEMPOTENCY_TTL_MS', 24 * 60 * 60 * 1_000),
    waitTimeoutMs: int('PAYMENT_IDEMPOTENCY_WAIT_MS', 60_000),
    prefix: process.env.PAYMENT_IDEMPOTENCY_PREFIX || 'rawnode:payment:idempotency:',
    maxEntries: int('PAYMENT_IDEMPOTENCY_MAX', 100_000),
    requiredForWrites: bool('PAYMENT_IDEMPOTENCY_REQUIRED', false),
  },
  cache: {
    maxItems: int('PAYMENT_CACHE_MAX_ITEMS', 50_000),
    maxBytes: int('PAYMENT_CACHE_MAX_BYTES', 64 * 1024 * 1024),
    ttlMs: int('PAYMENT_CACHE_TTL_MS', 60_000),
  },
  webhooks: {
    enabled: bool('PAYMENT_WEBHOOKS', true),
    path: process.env.PAYMENT_WEBHOOK_PATH || '/webhooks/payment/:provider',
    toleranceSeconds: int('PAYMENT_WEBHOOK_TOLERANCE', 300),
    maxBodyBytes: int('PAYMENT_WEBHOOK_MAX_BYTES', 2 * 1024 * 1024),
    processAsync: process.env.PAYMENT_WEBHOOK_ASYNC !== 'false',
    maxAttempts: int('PAYMENT_WEBHOOK_MAX_ATTEMPTS', 5),
  },
  metrics: {
    enabled: process.env.PAYMENT_METRICS !== 'false',
    prefix: process.env.PAYMENT_METRICS_PREFIX || 'rawnode_payment',
    maxSeries: int('PAYMENT_METRICS_MAX_SERIES', 2_048),
  },
  events: {
    persistOutbox: bool('PAYMENT_OUTBOX_EVENTS', production),
    channelPrefix: process.env.PAYMENT_EVENT_CHANNEL_PREFIX || 'rawnode:payment:',
    publishRedis: bool('PAYMENT_EVENTS_REDIS', false),
    listenerErrorPolicy: process.env.PAYMENT_LISTENER_ERRORS || 'isolate',
  },
  outbox: {
    enabled: bool('PAYMENT_OUTBOX', production),
    autoStart: bool('PAYMENT_OUTBOX_AUTOSTART', production),
    intervalMs: int('PAYMENT_OUTBOX_INTERVAL_MS', 5_000),
    batchSize: int('PAYMENT_OUTBOX_BATCH_SIZE', 100),
    maxAttempts: int('PAYMENT_OUTBOX_MAX_ATTEMPTS', 10),
    baseDelayMs: int('PAYMENT_OUTBOX_RETRY_BASE_MS', 1_000),
    maxDelayMs: int('PAYMENT_OUTBOX_RETRY_MAX_MS', 5 * 60_000),
  },
  audit: {
    enabled: process.env.PAYMENT_AUDIT !== 'false',
    historyLimit: int('PAYMENT_AUDIT_HISTORY', 1_000),
  },
  ledger: { enabled: process.env.PAYMENT_LEDGER !== 'false' },
  validation: {
    maxDepth: int('PAYMENT_MAX_DEPTH', 24),
    maxKeys: int('PAYMENT_MAX_KEYS', 4_096),
    maxInputBytes: int('PAYMENT_MAX_INPUT_BYTES', 2 * 1024 * 1024),
  },
  security: {
    rejectRawCardData: process.env.PAYMENT_REJECT_RAW_CARD !== 'false',
    maxMetadataKeys: int('PAYMENT_MAX_METADATA_KEYS', 50),
    maxMetadataValueBytes: int('PAYMENT_MAX_METADATA_VALUE_BYTES', 500),
    encryptionKey: process.env.PAYMENT_ENCRYPTION_KEY || undefined,
    encryptionKeyId: process.env.PAYMENT_ENCRYPTION_KEY_ID || 'primary',
  },
  stores: {
    payment: process.env.PAYMENT_STORE || 'memory',
    ledger: process.env.PAYMENT_LEDGER_STORE || 'memory',
    idempotency: process.env.PAYMENT_IDEMPOTENCY_STORE || 'memory',
    webhooks: process.env.PAYMENT_WEBHOOK_STORE || 'memory',
    outbox: process.env.PAYMENT_OUTBOX_STORE || 'memory',
  },
  tenancy: {
    enabled: bool('PAYMENT_TENANCY', false),
    required: bool('PAYMENT_TENANT_REQUIRED', false),
  },
};
