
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
const csv = (name, fallback = []) => {
  const value = process.env[name];
  return value ? String(value).split(',').map((entry) => entry.trim()).filter(Boolean) : fallback;
};
const configured = (...names) => names.some((name) => process.env[name] != null && process.env[name] !== '');

const providers = { log: {} };

if (configured('TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER')) {
  providers.twilio = {
    accountSid: process.env.TWILIO_ACCOUNT_SID,
    authToken: process.env.TWILIO_AUTH_TOKEN,
    fromNumber: process.env.TWILIO_FROM_NUMBER,
    statusCallback: process.env.TWILIO_STATUS_CALLBACK,
    webhookUrl: process.env.TWILIO_WEBHOOK_URL,
  };
}
if (configured('VONAGE_API_KEY', 'VONAGE_API_SECRET', 'VONAGE_FROM_NUMBER')) {
  providers.vonage = {
    apiKey: process.env.VONAGE_API_KEY,
    apiSecret: process.env.VONAGE_API_SECRET,
    fromNumber: process.env.VONAGE_FROM_NUMBER,
    statusCallback: process.env.VONAGE_STATUS_CALLBACK,
    webhookSecret: process.env.VONAGE_WEBHOOK_SECRET,
  };
}
if (configured('BANDWIDTH_API_TOKEN', 'BANDWIDTH_API_SECRET', 'BANDWIDTH_USER_ID', 'BANDWIDTH_FROM_NUMBER')) {
  providers.bandwidth = {
    apiToken: process.env.BANDWIDTH_API_TOKEN,
    apiSecret: process.env.BANDWIDTH_API_SECRET,
    userId: process.env.BANDWIDTH_USER_ID,
    applicationId: process.env.BANDWIDTH_APPLICATION_ID,
    fromNumber: process.env.BANDWIDTH_FROM_NUMBER,
    webhookSecret: process.env.BANDWIDTH_WEBHOOK_SECRET,
  };
}
if (configured('PLIVO_AUTH_ID', 'PLIVO_AUTH_TOKEN', 'PLIVO_FROM_NUMBER')) {
  providers.plivo = {
    authId: process.env.PLIVO_AUTH_ID,
    authToken: process.env.PLIVO_AUTH_TOKEN,
    fromNumber: process.env.PLIVO_FROM_NUMBER,
    statusCallback: process.env.PLIVO_STATUS_CALLBACK,
    webhookSecret: process.env.PLIVO_WEBHOOK_SECRET,
  };
}
if (configured('INFOBIP_API_KEY', 'INFOBIP_BASE_URL', 'INFOBIP_FROM_NUMBER')) {
  providers.infobip = {
    apiKey: process.env.INFOBIP_API_KEY,
    baseUrl: process.env.INFOBIP_BASE_URL,
    fromNumber: process.env.INFOBIP_FROM_NUMBER,
    statusCallback: process.env.INFOBIP_STATUS_CALLBACK,
    webhookSecret: process.env.INFOBIP_WEBHOOK_SECRET,
  };
}
if (configured('TELNYX_API_KEY', 'TELNYX_FROM_NUMBER')) {
  providers.telnyx = {
    apiKey: process.env.TELNYX_API_KEY,
    fromNumber: process.env.TELNYX_FROM_NUMBER,
    publicKey: process.env.TELNYX_PUBLIC_KEY,
    webhookUrl: process.env.TELNYX_WEBHOOK_URL,
  };
}
if (configured('MESSAGEBIRD_ACCESS_KEY', 'MESSAGEBIRD_FROM_NUMBER')) {
  providers['message-bird'] = {
    accessKey: process.env.MESSAGEBIRD_ACCESS_KEY,
    fromNumber: process.env.MESSAGEBIRD_FROM_NUMBER,
    statusCallback: process.env.MESSAGEBIRD_STATUS_CALLBACK,
    signingKey: process.env.MESSAGEBIRD_SIGNING_KEY,
  };
}

export default {
  profile: process.env.PHONE_PROFILE || (process.env.NODE_ENV === 'production' ? 'production' : 'v1'),
  defaultProvider: process.env.PHONE_PROVIDER || 'log',
  fallbackProviders: csv('PHONE_FALLBACK_PROVIDERS'),
  defaultCountryCode: process.env.PHONE_DEFAULT_COUNTRY_CODE || '',
  providers,

  retryOptions: {
    attempts: int('PHONE_RETRY_ATTEMPTS', 3),
    delay: int('PHONE_RETRY_DELAY_MS', 500),
    maxDelayMs: int('PHONE_RETRY_MAX_DELAY_MS', 30_000),
    strategy: process.env.PHONE_RETRY_STRATEGY || undefined,
  },
  transport: {
    timeoutMs: int('PHONE_TIMEOUT_MS', 15_000),
    maxSockets: int('PHONE_MAX_SOCKETS', 100),
    maxFreeSockets: int('PHONE_MAX_FREE_SOCKETS', 20),
    maxResponseBytes: int('PHONE_MAX_RESPONSE_BYTES', 2 * 1024 * 1024),
    keepAlive: process.env.PHONE_KEEP_ALIVE !== 'false',
  },
  rateLimit: {
    limit: int('PHONE_RATE_LIMIT', 60),
    interval: int('PHONE_RATE_INTERVAL_MS', 60_000),
    maxQueued: int('PHONE_RATE_MAX_QUEUED', 10_000),
    maxWaitMs: int('PHONE_RATE_MAX_WAIT_MS', 0),
    driver: process.env.PHONE_RATE_DRIVER || 'memory',
  },
  routing: { strategy: process.env.PHONE_ROUTING_STRATEGY || 'ordered' },
  circuitBreaker: {
    failureThreshold: int('PHONE_CIRCUIT_FAILURES', 5),
    successThreshold: int('PHONE_CIRCUIT_SUCCESSES', 2),
    openMs: int('PHONE_CIRCUIT_OPEN_MS', 30_000),
  },
  bulkhead: {
    concurrency: int('PHONE_PROVIDER_CONCURRENCY', 20),
    maxQueued: int('PHONE_PROVIDER_MAX_QUEUED', 1000),
  },
  idempotency: {
    enabled: process.env.PHONE_IDEMPOTENCY !== 'false',
    required: bool('PHONE_IDEMPOTENCY_REQUIRED', false),
    driver: process.env.PHONE_IDEMPOTENCY_DRIVER || 'memory',
    prefix: process.env.PHONE_IDEMPOTENCY_PREFIX || 'phone:',
    storePrefix: process.env.PHONE_IDEMPOTENCY_STORE_PREFIX || undefined,
    ttlMs: int('PHONE_IDEMPOTENCY_TTL_MS', 24 * 60 * 60 * 1000),
    leaseMs: int('PHONE_IDEMPOTENCY_LEASE_MS', 120_000),
    pollMs: int('PHONE_IDEMPOTENCY_POLL_MS', 50),
    maxWaitMs: int('PHONE_IDEMPOTENCY_MAX_WAIT_MS', 5 * 60_000),
    maxEntries: int('PHONE_IDEMPOTENCY_MAX', 100_000),
    maxValueBytes: int('PHONE_IDEMPOTENCY_MAX_VALUE_BYTES', 2 * 1024 * 1024),
  },
  queue: {
    enabled: bool('PHONE_QUEUE_ENABLED', false),
    driver: process.env.PHONE_QUEUE_DRIVER || 'memory',
    concurrency: int('PHONE_QUEUE_CONCURRENCY', 4),
    maxJobs: int('PHONE_QUEUE_MAX_JOBS', 100_000),
    leaseMs: int('PHONE_QUEUE_LEASE_MS', 60_000),
    autoStart: bool('PHONE_QUEUE_AUTO_START', false),
  },
  outbox: {
    enabled: bool('PHONE_OUTBOX_ENABLED', false),
    driver: process.env.PHONE_OUTBOX_DRIVER || 'memory',
    maxRecords: int('PHONE_OUTBOX_MAX_RECORDS', 100_000),
    leaseMs: int('PHONE_OUTBOX_LEASE_MS', 60_000),
  },
  policies: {
    enabled: bool('PHONE_POLICIES_ENABLED', process.env.NODE_ENV === 'production'),
    suppression: { enabled: bool('PHONE_SUPPRESSION_ENABLED', false) },
    quietHours: {
      enabled: bool('PHONE_QUIET_HOURS', false),
      startHour: int('PHONE_QUIET_START', 21),
      endHour: int('PHONE_QUIET_END', 8),
      timezoneOffsetMinutes: int('PHONE_TIMEZONE_OFFSET_MINUTES', 0),
      action: process.env.PHONE_QUIET_ACTION || 'reject',
    },
    destinations: {
      enabled: bool('PHONE_DESTINATION_POLICY', false),
      allowPrefixes: csv('PHONE_ALLOW_PREFIXES'),
      denyPrefixes: csv('PHONE_DENY_PREFIXES'),
    },
    tenantQuota: {
      enabled: bool('PHONE_TENANT_QUOTA_ENABLED', false),
      maxMessages: int('PHONE_TENANT_MAX_MESSAGES', 100_000),
      maxSegments: int('PHONE_TENANT_MAX_SEGMENTS', 1_000_000),
      intervalMs: int('PHONE_TENANT_QUOTA_INTERVAL_MS', 24 * 60 * 60 * 1000),
    },
  },
  receipts: {
    requireVerification: bool('PHONE_REQUIRE_WEBHOOK_VERIFICATION', process.env.NODE_ENV === 'production'),
    maxMessages: int('PHONE_RECEIPT_MAX_MESSAGES', 1_000_000),
  },
  inbound: {
    requireVerification: bool('PHONE_REQUIRE_WEBHOOK_VERIFICATION', process.env.NODE_ENV === 'production'),
    maxEntries: int('PHONE_INBOUND_MAX_ENTRIES', 1_000_000),
  },
  verification: {
    secret: process.env.PHONE_VERIFICATION_SECRET || process.env.APP_KEY,
    requireSecret: bool('PHONE_VERIFICATION_REQUIRE_SECRET', process.env.NODE_ENV === 'production'),
    ttlMs: int('PHONE_VERIFICATION_TTL_MS', 10 * 60_000),
    maxAttempts: int('PHONE_VERIFICATION_ATTEMPTS', 5),
    digits: int('PHONE_VERIFICATION_DIGITS', 6),
    resendCooldownMs: int('PHONE_VERIFICATION_RESEND_MS', 60_000),
  },
  metrics: {
    enabled: process.env.PHONE_METRICS !== 'false',
    prefix: process.env.PHONE_METRICS_PREFIX || 'rawnode_phone',
    historyLimit: int('PHONE_METRICS_HISTORY', 256),
  },
  audit: { enabled: bool('PHONE_AUDIT_ENABLED', false), limit: int('PHONE_AUDIT_LIMIT', 1000) },
  logging: { enabled: process.env.PHONE_LOGGING !== 'false', redact: process.env.PHONE_REDACT_LOGS !== 'false' },
  limits: {
    maxBodyBytes: int('PHONE_MAX_BODY_BYTES', 64 * 1024),
    maxSegments: int('PHONE_MAX_SEGMENTS', 20),
    maxRecipients: int('PHONE_MAX_RECIPIENTS', 1000),
    maxMediaUrls: int('PHONE_MAX_MEDIA_URLS', 10),
  },
};
