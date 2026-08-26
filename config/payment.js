'use strict';

// config/payment.js
// RawNode Payment — compatibility-preserving enterprise configuration.

import { paymentDefaults } from '#payment';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  if (value === true || value === false) return value;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const value = Number(process.env[name]);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function number(name, fallback, { min = -Infinity, max = Infinity } = {}) {
  const value = Number(process.env[name]);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function csv(name, fallback = []) {
  const value = process.env[name];
  const items = value == null || value === ''
    ? fallback
    : String(value).split(',');
  return Array.from(new Set(items.map((item) => String(item).trim()).filter(Boolean)));
}

const defaults = paymentDefaults(process.env);
const runtime = process.env.APP_ENV || process.env.NODE_ENV || 'development';
const production = runtime === 'production';
const profile = process.env.PAYMENT_PROFILE || (production ? 'production' : 'v1');
const durable = profile === 'enterprise' || profile === 'production';
const paymentEnvironment = process.env.PAYMENT_ENVIRONMENT || (production ? 'production' : 'sandbox');

const stripeApiKey = paymentEnvironment === 'production'
  ? process.env.STRIPE_API_KEY
  : (process.env.STRIPE_SANDBOX_API_KEY || process.env.STRIPE_API_KEY);

const stripeWebhookSecrets = csv(
  'STRIPE_WEBHOOK_SECRETS',
  [process.env.STRIPE_WEBHOOK_SECRET].filter(Boolean),
);

const queueDriver = process.env.PAYMENT_QUEUE_DRIVER || (durable ? 'redis-stream' : 'memory');
const durableStore = process.env.PAYMENT_DURABLE_STORE || 'rawmongo';

export default {
  ...defaults,

  profile,
  environment: paymentEnvironment,
  default: process.env.PAYMENT_PROVIDER || defaults.default || 'stripe',

  providers: {
    ...defaults.providers,

    stripe: {
      ...defaults.providers.stripe,
      enabled: bool('STRIPE_ENABLED', Boolean(stripeApiKey)),
      apiKey: stripeApiKey,
      baseUrl: process.env.STRIPE_HOST || defaults.providers.stripe.baseUrl,
      port: int('STRIPE_PORT', defaults.providers.stripe.port, { min: 1, max: 65_535 }),
      apiVersion: process.env.STRIPE_API_VERSION || defaults.providers.stripe.apiVersion,
      timeoutMs: int('STRIPE_TIMEOUT_MS', defaults.providers.stripe.timeoutMs, { min: 100 }),
      maxResponseBytes: int(
        'STRIPE_MAX_RESPONSE_BYTES',
        defaults.providers.stripe.maxResponseBytes,
        { min: 1_024 },
      ),
      webhookSecrets: stripeWebhookSecrets,
    },

    // Built-in deterministic provider for tests and local sandbox scenarios only.
    fake: {
      enabled: bool('PAYMENT_FAKE_ENABLED', false),
      latencyMs: int('PAYMENT_FAKE_LATENCY_MS', 0, { min: 0, max: 60_000 }),
      outcome: process.env.PAYMENT_FAKE_OUTCOME || 'success',
    },
  },

  transport: {
    ...defaults.transport,
    timeoutMs: int('PAYMENT_TIMEOUT_MS', defaults.transport.timeoutMs, { min: 100 }),
    connectTimeoutMs: int('PAYMENT_CONNECT_TIMEOUT_MS', defaults.transport.connectTimeoutMs, { min: 100 }),
    maxResponseBytes: int('PAYMENT_MAX_RESPONSE_BYTES', defaults.transport.maxResponseBytes, { min: 1_024 }),
    maxSockets: int('PAYMENT_MAX_SOCKETS', defaults.transport.maxSockets, { min: 1 }),
    maxFreeSockets: int('PAYMENT_MAX_FREE_SOCKETS', defaults.transport.maxFreeSockets, { min: 0 }),
    keepAliveMsecs: int('PAYMENT_KEEP_ALIVE_MS', defaults.transport.keepAliveMsecs, { min: 100 }),
    minVersion: process.env.PAYMENT_TLS_MIN_VERSION || defaults.transport.minVersion || 'TLSv1.2',
  },

  retries: {
    ...defaults.retries,
    maxRetries: int('PAYMENT_MAX_RETRIES', defaults.retries.maxRetries, { min: 0, max: 10 }),
    baseDelayMs: int('PAYMENT_RETRY_BASE_MS', defaults.retries.baseDelayMs, { min: 1 }),
    maxDelayMs: int('PAYMENT_RETRY_MAX_MS', defaults.retries.maxDelayMs, { min: 1 }),
    jitter: number('PAYMENT_RETRY_JITTER', defaults.retries.jitter, { min: 0, max: 1 }),
  },

  circuitBreaker: {
    ...defaults.circuitBreaker,
    failureThreshold: int('PAYMENT_CIRCUIT_FAILURES', defaults.circuitBreaker.failureThreshold, { min: 1 }),
    resetTimeoutMs: int('PAYMENT_CIRCUIT_RESET_MS', defaults.circuitBreaker.resetTimeoutMs, { min: 100 }),
    halfOpenMaxCalls: int('PAYMENT_CIRCUIT_HALF_OPEN', defaults.circuitBreaker.halfOpenMaxCalls, { min: 1 }),
  },

  bulkhead: {
    ...defaults.bulkhead,
    concurrency: int('PAYMENT_CONCURRENCY', defaults.bulkhead.concurrency, { min: 1 }),
    maxPending: int('PAYMENT_MAX_PENDING', defaults.bulkhead.maxPending, { min: 0 }),
  },

  queue: {
    ...defaults.queue,
    driver: queueDriver,
    worker: bool('PAYMENT_QUEUE_WORKER', false),
    stream: process.env.PAYMENT_QUEUE_STREAM || defaults.queue.stream,
    deadLetterStream: process.env.PAYMENT_QUEUE_DEAD_STREAM || defaults.queue.deadLetterStream,
    group: process.env.PAYMENT_QUEUE_GROUP || defaults.queue.group,
    consumer: process.env.PAYMENT_QUEUE_CONSUMER || process.env.NODE_ID || defaults.queue.consumer,
    maxLength: int('PAYMENT_QUEUE_MAX_LENGTH', defaults.queue.maxLength, { min: 100 }),
    batchSize: int('PAYMENT_QUEUE_BATCH_SIZE', defaults.queue.batchSize, { min: 1 }),
    blockMs: int('PAYMENT_QUEUE_BLOCK_MS', defaults.queue.blockMs, { min: 0 }),
    maxAttempts: int('PAYMENT_QUEUE_MAX_ATTEMPTS', defaults.queue.maxAttempts, { min: 1 }),
    retryBaseMs: int('PAYMENT_QUEUE_RETRY_BASE_MS', defaults.queue.retryBaseMs, { min: 1 }),
    retryMaxMs: int('PAYMENT_QUEUE_RETRY_MAX_MS', defaults.queue.retryMaxMs, { min: 1 }),
    visibilityTimeoutMs: int('PAYMENT_QUEUE_VISIBILITY_MS', defaults.queue.visibilityTimeoutMs, { min: 1_000 }),
    claimIntervalMs: int('PAYMENT_QUEUE_CLAIM_INTERVAL_MS', defaults.queue.claimIntervalMs, { min: 1_000 }),
    recoverPending: bool('PAYMENT_QUEUE_RECOVER_PENDING', true),
    strictRecovery: bool('PAYMENT_QUEUE_STRICT_RECOVERY', production),
    concurrency: int('PAYMENT_QUEUE_CONCURRENCY', defaults.queue.concurrency, { min: 1 }),
    maxPending: int('PAYMENT_QUEUE_MAX_PENDING', defaults.queue.maxPending, { min: 0 }),
    maxPendingBytes: int('PAYMENT_QUEUE_MAX_BYTES', defaults.queue.maxPendingBytes, { min: 1_024 }),
    defaultTimeoutMs: int('PAYMENT_QUEUE_TIMEOUT_MS', defaults.queue.defaultTimeoutMs, { min: 0 }),
  },

  idempotency: {
    ...defaults.idempotency,
    enabled: bool('PAYMENT_IDEMPOTENCY', true),
    requiredForWrites: bool('PAYMENT_IDEMPOTENCY_REQUIRED', durable),
    ttlMs: int('PAYMENT_IDEMPOTENCY_TTL_MS', defaults.idempotency.ttlMs, { min: 1_000 }),
    waitTimeoutMs: int('PAYMENT_IDEMPOTENCY_WAIT_MS', defaults.idempotency.waitTimeoutMs, { min: 100 }),
    prefix: process.env.PAYMENT_IDEMPOTENCY_PREFIX || defaults.idempotency.prefix,
    maxEntries: int('PAYMENT_IDEMPOTENCY_MAX', defaults.idempotency.maxEntries, { min: 100 }),
  },

  cache: {
    ...defaults.cache,
    maxItems: int('PAYMENT_CACHE_MAX_ITEMS', defaults.cache.maxItems, { min: 1 }),
    maxBytes: int('PAYMENT_CACHE_MAX_BYTES', defaults.cache.maxBytes, { min: 1_024 }),
    ttlMs: int('PAYMENT_CACHE_TTL_MS', defaults.cache.ttlMs, { min: 0 }),
  },

  webhooks: {
    ...defaults.webhooks,
    enabled: bool('PAYMENT_WEBHOOKS', true),
    path: process.env.PAYMENT_WEBHOOK_PATH || defaults.webhooks.path,
    toleranceSeconds: int('PAYMENT_WEBHOOK_TOLERANCE', defaults.webhooks.toleranceSeconds, { min: 0 }),
    maxBodyBytes: int('PAYMENT_WEBHOOK_MAX_BYTES', defaults.webhooks.maxBodyBytes, { min: 1_024 }),
    processAsync: bool('PAYMENT_WEBHOOK_ASYNC', durable),
    maxAttempts: int('PAYMENT_WEBHOOK_MAX_ATTEMPTS', defaults.webhooks.maxAttempts, { min: 1, max: 100 }),
    processingLeaseMs: int('PAYMENT_WEBHOOK_LEASE_MS', defaults.webhooks.processingLeaseMs, { min: 1_000 }),
  },

  metrics: {
    ...defaults.metrics,
    enabled: bool('PAYMENT_METRICS', true),
    prefix: process.env.PAYMENT_METRICS_PREFIX || defaults.metrics.prefix,
    maxSeries: int('PAYMENT_METRICS_MAX_SERIES', defaults.metrics.maxSeries, { min: 32 }),
  },

  events: {
    ...defaults.events,
    persistOutbox: bool('PAYMENT_OUTBOX_EVENTS', durable),
    publishRedis: bool('PAYMENT_EVENTS_REDIS', durable),
    channelPrefix: process.env.PAYMENT_EVENT_CHANNEL_PREFIX || defaults.events.channelPrefix,
    listenerErrorPolicy: process.env.PAYMENT_LISTENER_ERRORS || (production ? 'isolate' : 'propagate'),
  },

  outbox: {
    ...defaults.outbox,
    enabled: bool('PAYMENT_OUTBOX', durable),
    autoStart: bool('PAYMENT_OUTBOX_AUTOSTART', durable),
    intervalMs: int('PAYMENT_OUTBOX_INTERVAL_MS', defaults.outbox.intervalMs, { min: 100 }),
    batchSize: int('PAYMENT_OUTBOX_BATCH_SIZE', defaults.outbox.batchSize, { min: 1 }),
    maxAttempts: int('PAYMENT_OUTBOX_MAX_ATTEMPTS', defaults.outbox.maxAttempts, { min: 1 }),
    baseDelayMs: int('PAYMENT_OUTBOX_RETRY_BASE_MS', defaults.outbox.baseDelayMs, { min: 10 }),
    maxDelayMs: int('PAYMENT_OUTBOX_RETRY_MAX_MS', defaults.outbox.maxDelayMs, { min: 10 }),
    leaseMs: int('PAYMENT_OUTBOX_LEASE_MS', defaults.outbox.leaseMs, { min: 1_000 }),
  },

  audit: {
    ...defaults.audit,
    enabled: bool('PAYMENT_AUDIT', true),
    historyLimit: int('PAYMENT_AUDIT_HISTORY', defaults.audit.historyLimit, { min: 0 }),
  },

  ledger: {
    ...defaults.ledger,
    enabled: bool('PAYMENT_LEDGER', true),
  },

  validation: {
    ...defaults.validation,
    maxDepth: int('PAYMENT_MAX_DEPTH', defaults.validation.maxDepth, { min: 1 }),
    maxKeys: int('PAYMENT_MAX_KEYS', defaults.validation.maxKeys, { min: 1 }),
    maxInputBytes: int('PAYMENT_MAX_INPUT_BYTES', defaults.validation.maxInputBytes, { min: 1_024 }),
  },

  security: {
    ...defaults.security,
    rejectRawCardData: bool('PAYMENT_REJECT_RAW_CARD', true),
    maxMetadataKeys: int('PAYMENT_MAX_METADATA_KEYS', defaults.security.maxMetadataKeys, { min: 0 }),
    maxMetadataValueBytes: int(
      'PAYMENT_MAX_METADATA_VALUE_BYTES',
      defaults.security.maxMetadataValueBytes,
      { min: 1 },
    ),
    // Use an independent payment key. Do not silently fall back to APP_KEY.
    encryptionKey: process.env.PAYMENT_ENCRYPTION_KEY || undefined,
    encryptionKeyId: process.env.PAYMENT_ENCRYPTION_KEY_ID || defaults.security.encryptionKeyId || 'primary',
  },

  stores: {
    payment: process.env.PAYMENT_STORE || (durable ? durableStore : 'memory'),
    ledger: process.env.PAYMENT_LEDGER_STORE || (durable ? durableStore : 'memory'),
    idempotency: process.env.PAYMENT_IDEMPOTENCY_STORE || (durable ? durableStore : 'memory'),
    webhooks: process.env.PAYMENT_WEBHOOK_STORE || (durable ? durableStore : 'memory'),
    outbox: process.env.PAYMENT_OUTBOX_STORE || (durable ? durableStore : 'memory'),
  },

  tenancy: {
    ...defaults.tenancy,
    enabled: bool('PAYMENT_TENANCY', false),
    required: bool('PAYMENT_TENANT_REQUIRED', false),
  },

  // Payment Studio is an application/developer-experience layer. The
  // Foundation provider strips this block before constructing PaymentManager.
  studio: {
    enabled: bool('PAYMENT_STUDIO_ENABLED', true),
    strict: bool('PAYMENT_STUDIO_STRICT', production),

    paths: {
      definitions: process.env.PAYMENT_DEFINITIONS_PATH || 'app/Payments',
      receiptDefinitions: process.env.PAYMENT_RECEIPT_DEFINITIONS_PATH || 'app/Payments/Receipts',
      policies: process.env.PAYMENT_POLICIES_PATH || 'app/Payments/Policies',
      listeners: process.env.PAYMENT_LISTENERS_PATH || 'app/Listeners',
      views: process.env.PAYMENT_VIEWS_PATH || 'resources/views/payment',
      stories: process.env.PAYMENT_STORIES_PATH || 'resources/payment/stories',
      previews: process.env.PAYMENT_PREVIEW_PATH || 'storage/framework/payment/previews',
      receipts: process.env.PAYMENT_RECEIPTS_PATH || 'storage/framework/payment/receipts',
      approvals: process.env.PAYMENT_APPROVALS_PATH || 'storage/app/private/payment/approvals',
      snapshots: process.env.PAYMENT_SNAPSHOTS_PATH || 'tests/Payment/__snapshots__',
      manifest: process.env.PAYMENT_MANIFEST_PATH || 'storage/framework/payment/manifest.json',
      tests: process.env.PAYMENT_TESTS_PATH || 'tests/Payment',
    },

    discovery: {
      discoverOnBoot: bool('PAYMENT_STUDIO_DISCOVER_ON_BOOT', !production),
    },

    rendering: {
      namespace: process.env.PAYMENT_VIEW_NAMESPACE || 'payment',
    },

    receipts: {
      driver: process.env.PAYMENT_RECEIPT_STORE || (durable ? 'rawmongo' : 'filesystem'),
      collection: process.env.PAYMENT_RECEIPT_COLLECTION || 'payment_receipts',
      numberPrefix: process.env.PAYMENT_RECEIPT_PREFIX || 'RN',
      merchant: {
        name: process.env.PAYMENT_MERCHANT_NAME || process.env.APP_NAME || 'RawNode',
        email: process.env.PAYMENT_MERCHANT_EMAIL || process.env.MAIL_FROM_ADDRESS || undefined,
        website: process.env.PAYMENT_MERCHANT_URL || process.env.APP_URL || undefined,
      },
      integrity: {
        algorithm: process.env.PAYMENT_RECEIPT_INTEGRITY_ALGORITHM
          || (process.env.PAYMENT_RECEIPT_INTEGRITY_KEY ? 'hmac-sha256' : 'sha256'),
        key: process.env.PAYMENT_RECEIPT_INTEGRITY_KEY || undefined,
        keyId: process.env.PAYMENT_RECEIPT_INTEGRITY_KEY_ID || undefined,
      },
    },

    approvals: {
      driver: process.env.PAYMENT_APPROVAL_STORE || (durable ? 'rawmongo' : 'memory'),
      collection: process.env.PAYMENT_APPROVAL_COLLECTION || 'payment_operation_approvals',
      ttlMs: int('PAYMENT_APPROVAL_TTL_MS', 15 * 60 * 1000, { min: 1_000 }),
    },

    cli: {
      mutationsEnabled: bool('PAYMENT_CLI_MUTATIONS', false),
      liveEnabled: bool('PAYMENT_CLI_LIVE', false),
      allowedOperations: csv('PAYMENT_CLI_ALLOWED_OPERATIONS', []),
      allowedProviders: csv('PAYMENT_CLI_ALLOWED_PROVIDERS', []),
      allowedEnvironments: csv('PAYMENT_CLI_ALLOWED_ENVIRONMENTS', ['sandbox', 'test', 'development']),
      requireReason: bool('PAYMENT_CLI_REQUIRE_REASON', true),
      requireIdempotency: bool('PAYMENT_CLI_REQUIRE_IDEMPOTENCY', true),
      requireApproval: bool('PAYMENT_CLI_REQUIRE_APPROVAL', production),
      maximumAmountMinor: int('PAYMENT_CLI_MAX_AMOUNT_MINOR', Number.MAX_SAFE_INTEGER, { min: 0 }),
      lockTtlMs: int('PAYMENT_CLI_LOCK_TTL_MS', 60_000, { min: 1_000 }),
      requireDistributedLock: bool('PAYMENT_CLI_REQUIRE_DISTRIBUTED_LOCK', production),
      requireAudit: bool('PAYMENT_CLI_REQUIRE_AUDIT', true),
    },

    server: {
      host: process.env.PAYMENT_STUDIO_HOST || '127.0.0.1',
      port: int('PAYMENT_STUDIO_PORT', 0, { min: 0, max: 65_535 }),
      requireToken: bool('PAYMENT_STUDIO_REQUIRE_TOKEN', true),
    },

    limits: {
      maxVariableBytes: int('PAYMENT_STUDIO_MAX_VARIABLE_BYTES', 2 * 1024 * 1024, { min: 1_024 }),
      maxMetadataKeys: int('PAYMENT_MAX_METADATA_KEYS', defaults.security.maxMetadataKeys, { min: 0 }),
      maxMetadataValueBytes: int('PAYMENT_MAX_METADATA_VALUE_BYTES', defaults.security.maxMetadataValueBytes, { min: 1 }),
      maxHtmlBytes: int('PAYMENT_RECEIPT_MAX_HTML_BYTES', 1024 * 1024, { min: 1_024 }),
      maxTextBytes: int('PAYMENT_RECEIPT_MAX_TEXT_BYTES', 256 * 1024, { min: 1_024 }),
      renderTimeoutMs: int('PAYMENT_RENDER_TIMEOUT_MS', 10_000, { min: 100 }),
      maximumAmountMinor: int('PAYMENT_MAX_AMOUNT_MINOR', Number.MAX_SAFE_INTEGER, { min: 0 }),
      timelineItems: int('PAYMENT_TIMELINE_MAX_ITEMS', 1_000, { min: 1, max: 100_000 }),
    },
  },

  // Framework-only settings are stripped before PaymentManager receives config.
  framework: {
    enabled: bool('PAYMENT_ENABLED', true),
    required: bool('PAYMENT_REQUIRED', production),
    eager: bool('PAYMENT_EAGER', true),
    failFast: bool('PAYMENT_FAIL_FAST', production || durable),
    strictConfig: bool('PAYMENT_STRICT_CONFIG', production || durable),
    bootSummary: bool('PAYMENT_BOOT_SUMMARY', true),

    registerCommands: bool('PAYMENT_REGISTER_COMMANDS', true),
    registerRoutes: bool('PAYMENT_REGISTER_ROUTES', true),
    registerReadiness: bool('PAYMENT_READINESS', true),
    registerAppHelpers: bool('PAYMENT_APP_HELPERS', true),
    autoloadTaggedProviders: bool('PAYMENT_AUTOLOAD_PROVIDERS', true),

    startQueueWorker: bool('PAYMENT_QUEUE_WORKER', false),
    startOutbox: bool('PAYMENT_OUTBOX_AUTOSTART', durable),

    healthCheckOnBoot: bool('PAYMENT_HEALTH_CHECK_ON_BOOT', production || durable),
    healthCritical: bool('PAYMENT_READINESS_CRITICAL', production || durable),
    healthTimeoutMs: int('PAYMENT_HEALTH_TIMEOUT_MS', 10_000, { min: 100 }),
    shutdownTimeoutMs: int('PAYMENT_SHUTDOWN_TIMEOUT_MS', 30_000, { min: 1_000 }),

    rawWebhookRoute: bool('PAYMENT_WEBHOOK_RAW_ROUTE', true),
    webhookRouteRequired: bool('PAYMENT_WEBHOOK_ROUTE_REQUIRED', production),
    webhookRouteName: process.env.PAYMENT_WEBHOOK_ROUTE_NAME || 'payment.webhooks.receive',
    routeCollision: process.env.PAYMENT_WEBHOOK_ROUTE_COLLISION || (production ? 'error' : 'skip'),
    bindingCollision: process.env.PAYMENT_BINDING_COLLISION || (production ? 'error' : 'preserve'),

    allowMemoryStores: bool('PAYMENT_ALLOW_MEMORY_STORES', !durable),
    requireWebhookSecrets: bool('PAYMENT_REQUIRE_WEBHOOK_SECRETS', production),
    allowSandboxKeysInProduction: bool('PAYMENT_ALLOW_SANDBOX_KEYS_IN_PRODUCTION', false),

    redisConnection: process.env.PAYMENT_REDIS_CONNECTION || undefined,
    databaseBinding: process.env.PAYMENT_DATABASE_BINDING || 'db',
    auditBinding: process.env.PAYMENT_AUDIT_BINDING || 'audit.sink',
    tenantResolverBinding: process.env.PAYMENT_WEBHOOK_TENANT_RESOLVER || 'payment.webhook.tenantResolver',
    providerTag: process.env.PAYMENT_PROVIDER_TAG || 'payment.provider',
    duplicateProviderPolicy: process.env.PAYMENT_DUPLICATE_PROVIDER_POLICY || (production ? 'error' : 'preserve'),
  },
};