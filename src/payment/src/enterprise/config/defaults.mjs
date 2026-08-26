'use strict';

import { parseBoolean, parseInteger } from '../support/stable.mjs';

export function paymentDefaults(env = process.env) {
  const runtime = env.APP_ENV || env.NODE_ENV || 'development';
  const production = runtime === 'production';

  return {
    profile: env.PAYMENT_PROFILE || (production ? 'strict' : 'v1'),
    environment: env.PAYMENT_ENVIRONMENT || (production ? 'production' : 'sandbox'),
    default: env.PAYMENT_PROVIDER || 'stripe',
    providers: {
      stripe: {
        enabled: Boolean(env.STRIPE_API_KEY || env.STRIPE_SANDBOX_API_KEY),
        apiKey: production
          ? env.STRIPE_API_KEY
          : (env.STRIPE_SANDBOX_API_KEY || env.STRIPE_API_KEY),
        baseUrl: env.STRIPE_HOST || 'api.stripe.com',
        port: parseInteger(env.STRIPE_PORT, 443, { min: 1, max: 65535 }),
        apiVersion: env.STRIPE_API_VERSION || undefined,
        timeoutMs: parseInteger(env.STRIPE_TIMEOUT_MS || env.PAYMENT_TIMEOUT_MS, 30_000, { min: 100 }),
        maxResponseBytes: parseInteger(env.STRIPE_MAX_RESPONSE_BYTES, 2 * 1024 * 1024, { min: 1024 }),
        webhookSecrets: [env.STRIPE_WEBHOOK_SECRET].filter(Boolean),
      },
    },
    transport: {
      timeoutMs: parseInteger(env.PAYMENT_TIMEOUT_MS, 30_000, { min: 100 }),
      connectTimeoutMs: parseInteger(env.PAYMENT_CONNECT_TIMEOUT_MS, 5_000, { min: 100 }),
      maxResponseBytes: parseInteger(env.PAYMENT_MAX_RESPONSE_BYTES, 2 * 1024 * 1024, { min: 1024 }),
      maxSockets: parseInteger(env.PAYMENT_MAX_SOCKETS, 64, { min: 1 }),
      maxFreeSockets: parseInteger(env.PAYMENT_MAX_FREE_SOCKETS, 16, { min: 0 }),
      keepAliveMsecs: parseInteger(env.PAYMENT_KEEP_ALIVE_MS, 1_000, { min: 100 }),
      minVersion: env.PAYMENT_TLS_MIN_VERSION || 'TLSv1.2',
    },
    retries: {
      maxRetries: parseInteger(env.PAYMENT_MAX_RETRIES, 2, { min: 0, max: 10 }),
      baseDelayMs: parseInteger(env.PAYMENT_RETRY_BASE_MS, 100, { min: 1 }),
      maxDelayMs: parseInteger(env.PAYMENT_RETRY_MAX_MS, 5_000, { min: 1 }),
      jitter: Number.isFinite(Number(env.PAYMENT_RETRY_JITTER)) ? Number(env.PAYMENT_RETRY_JITTER) : 0.2,
    },
    circuitBreaker: {
      failureThreshold: parseInteger(env.PAYMENT_CIRCUIT_FAILURES, 5, { min: 1 }),
      resetTimeoutMs: parseInteger(env.PAYMENT_CIRCUIT_RESET_MS, 15_000, { min: 100 }),
      halfOpenMaxCalls: parseInteger(env.PAYMENT_CIRCUIT_HALF_OPEN, 1, { min: 1 }),
    },
    bulkhead: {
      concurrency: parseInteger(env.PAYMENT_CONCURRENCY, 32, { min: 1 }),
      maxPending: parseInteger(env.PAYMENT_MAX_PENDING, 10_000, { min: 0 }),
    },
    queue: {
      driver: env.PAYMENT_QUEUE_DRIVER || 'memory',
      worker: parseBoolean(env.PAYMENT_QUEUE_WORKER, false),
      stream: env.PAYMENT_QUEUE_STREAM || 'rawnode:payment:jobs',
      deadLetterStream: env.PAYMENT_QUEUE_DEAD_STREAM || 'rawnode:payment:jobs:dead',
      group: env.PAYMENT_QUEUE_GROUP || 'rawnode-payment',
      consumer: env.PAYMENT_QUEUE_CONSUMER || undefined,
      maxLength: parseInteger(env.PAYMENT_QUEUE_MAX_LENGTH, 100_000, { min: 100 }),
      batchSize: parseInteger(env.PAYMENT_QUEUE_BATCH_SIZE, 25, { min: 1 }),
      blockMs: parseInteger(env.PAYMENT_QUEUE_BLOCK_MS, 5_000, { min: 0 }),
      maxAttempts: parseInteger(env.PAYMENT_QUEUE_MAX_ATTEMPTS, 5, { min: 1 }),
      retryBaseMs: parseInteger(env.PAYMENT_QUEUE_RETRY_BASE_MS, 250, { min: 1 }),
      retryMaxMs: parseInteger(env.PAYMENT_QUEUE_RETRY_MAX_MS, 30_000, { min: 1 }),
      visibilityTimeoutMs: parseInteger(env.PAYMENT_QUEUE_VISIBILITY_MS, 60_000, { min: 1_000 }),
      claimIntervalMs: parseInteger(env.PAYMENT_QUEUE_CLAIM_INTERVAL_MS, 15_000, { min: 1_000 }),
      recoverPending: env.PAYMENT_QUEUE_RECOVER_PENDING !== 'false',
      strictRecovery: parseBoolean(env.PAYMENT_QUEUE_STRICT_RECOVERY, false),
      concurrency: parseInteger(env.PAYMENT_QUEUE_CONCURRENCY, 8, { min: 1 }),
      maxPending: parseInteger(env.PAYMENT_QUEUE_MAX_PENDING, 10_000, { min: 0 }),
      maxPendingBytes: parseInteger(env.PAYMENT_QUEUE_MAX_BYTES, 64 * 1024 * 1024, { min: 1024 }),
      defaultTimeoutMs: parseInteger(env.PAYMENT_QUEUE_TIMEOUT_MS, 60_000, { min: 0 }),
    },
    idempotency: {
      enabled: env.PAYMENT_IDEMPOTENCY !== 'false',
      ttlMs: parseInteger(env.PAYMENT_IDEMPOTENCY_TTL_MS, 24 * 60 * 60 * 1_000, { min: 1_000 }),
      waitTimeoutMs: parseInteger(env.PAYMENT_IDEMPOTENCY_WAIT_MS, 60_000, { min: 100 }),
      prefix: env.PAYMENT_IDEMPOTENCY_PREFIX || 'rawnode:payment:idempotency:',
      maxEntries: parseInteger(env.PAYMENT_IDEMPOTENCY_MAX, 100_000, { min: 100 }),
      requiredForWrites: parseBoolean(env.PAYMENT_IDEMPOTENCY_REQUIRED, false),
    },
    cache: {
      maxItems: parseInteger(env.PAYMENT_CACHE_MAX_ITEMS, 50_000, { min: 1 }),
      maxBytes: parseInteger(env.PAYMENT_CACHE_MAX_BYTES, 64 * 1024 * 1024, { min: 1024 }),
      ttlMs: parseInteger(env.PAYMENT_CACHE_TTL_MS, 60_000, { min: 0 }),
    },
    webhooks: {
      enabled: parseBoolean(env.PAYMENT_WEBHOOKS, true),
      path: env.PAYMENT_WEBHOOK_PATH || '/webhooks/payment/:provider',
      toleranceSeconds: parseInteger(env.PAYMENT_WEBHOOK_TOLERANCE, 300, { min: 0 }),
      maxBodyBytes: parseInteger(env.PAYMENT_WEBHOOK_MAX_BYTES, 2 * 1024 * 1024, { min: 1024 }),
      processAsync: env.PAYMENT_WEBHOOK_ASYNC !== 'false',
      maxAttempts: parseInteger(env.PAYMENT_WEBHOOK_MAX_ATTEMPTS, 5, { min: 1, max: 100 }),
      processingLeaseMs: parseInteger(env.PAYMENT_WEBHOOK_LEASE_MS, 5 * 60_000, { min: 1_000 }),
    },
    metrics: {
      enabled: env.PAYMENT_METRICS !== 'false',
      prefix: env.PAYMENT_METRICS_PREFIX || 'rawnode_payment',
      maxSeries: parseInteger(env.PAYMENT_METRICS_MAX_SERIES, 2_048, { min: 32 }),
    },
    events: {
      persistOutbox: parseBoolean(env.PAYMENT_OUTBOX_EVENTS, production),
      channelPrefix: env.PAYMENT_EVENT_CHANNEL_PREFIX || 'rawnode:payment:',
      publishRedis: parseBoolean(env.PAYMENT_EVENTS_REDIS, false),
      listenerErrorPolicy: env.PAYMENT_LISTENER_ERRORS || 'isolate',
    },
    outbox: {
      enabled: parseBoolean(env.PAYMENT_OUTBOX, production),
      autoStart: parseBoolean(env.PAYMENT_OUTBOX_AUTOSTART, production),
      intervalMs: parseInteger(env.PAYMENT_OUTBOX_INTERVAL_MS, 5_000, { min: 100 }),
      batchSize: parseInteger(env.PAYMENT_OUTBOX_BATCH_SIZE, 100, { min: 1 }),
      maxAttempts: parseInteger(env.PAYMENT_OUTBOX_MAX_ATTEMPTS, 10, { min: 1 }),
      baseDelayMs: parseInteger(env.PAYMENT_OUTBOX_RETRY_BASE_MS, 1_000, { min: 10 }),
      maxDelayMs: parseInteger(env.PAYMENT_OUTBOX_RETRY_MAX_MS, 5 * 60_000, { min: 10 }),
      leaseMs: parseInteger(env.PAYMENT_OUTBOX_LEASE_MS, 60_000, { min: 1_000 }),
    },
    audit: {
      enabled: env.PAYMENT_AUDIT !== 'false',
      historyLimit: parseInteger(env.PAYMENT_AUDIT_HISTORY, 1_000, { min: 0 }),
    },
    ledger: {
      enabled: env.PAYMENT_LEDGER !== 'false',
    },
    validation: {
      maxDepth: parseInteger(env.PAYMENT_MAX_DEPTH, 24, { min: 1 }),
      maxKeys: parseInteger(env.PAYMENT_MAX_KEYS, 4_096, { min: 1 }),
      maxInputBytes: parseInteger(env.PAYMENT_MAX_INPUT_BYTES, 2 * 1024 * 1024, { min: 1024 }),
    },
    security: {
      rejectRawCardData: env.PAYMENT_REJECT_RAW_CARD !== 'false',
      maxMetadataKeys: parseInteger(env.PAYMENT_MAX_METADATA_KEYS, 50, { min: 0 }),
      maxMetadataValueBytes: parseInteger(env.PAYMENT_MAX_METADATA_VALUE_BYTES, 500, { min: 1 }),
      encryptionKey: env.PAYMENT_ENCRYPTION_KEY || undefined,
      encryptionKeyId: env.PAYMENT_ENCRYPTION_KEY_ID || 'primary',
    },
    stores: {
      payment: env.PAYMENT_STORE || 'memory',
      ledger: env.PAYMENT_LEDGER_STORE || 'memory',
      idempotency: env.PAYMENT_IDEMPOTENCY_STORE || 'memory',
      webhooks: env.PAYMENT_WEBHOOK_STORE || 'memory',
      outbox: env.PAYMENT_OUTBOX_STORE || 'memory',
    },
    tenancy: {
      enabled: parseBoolean(env.PAYMENT_TENANCY, false),
      required: parseBoolean(env.PAYMENT_TENANT_REQUIRED, false),
    },
  };
}

export default paymentDefaults();
