'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);
const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').trim().toLowerCase();
const production = ['production', 'prod'].includes(environment);

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}
function int(name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
}
function number(name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= min && value <= max ? value : fallback;
}
function string(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null) return fallback;
  return String(value).trim() || fallback;
}

export default Object.freeze({
  enabled: bool('FPL_NOTIFICATIONS_ENABLED', true),
  environment,
  production,
  driver: String(process.env.FPL_NOTIFICATIONS_DRIVER || (production ? 'rawmongo' : 'memory')).toLowerCase(),

  persistence: Object.freeze({
    requireTransactions: bool('FPL_NOTIFICATIONS_REQUIRE_TRANSACTIONS', production),
  }),

  collections: Object.freeze({
    notifications: string('FPL_NOTIFICATIONS_COLLECTION', 'fpl_notifications'),
    deliveries: string('FPL_NOTIFICATION_DELIVERIES_COLLECTION', 'fpl_notification_deliveries'),
    preferences: string('FPL_NOTIFICATION_PREFERENCES_COLLECTION', 'fpl_notification_preferences'),
  }),

  worker: Object.freeze({
    autostart: bool('FPL_NOTIFICATION_WORKER_AUTOSTART', false),
    pollMs: int('FPL_NOTIFICATION_WORKER_POLL_MS', 500, 10, 60_000),
    batchSize: int('FPL_NOTIFICATION_WORKER_BATCH_SIZE', 50, 1, 10_000),
    concurrency: int('FPL_NOTIFICATION_WORKER_CONCURRENCY', 8, 1, 256),
    leaseMs: int('FPL_NOTIFICATION_WORKER_LEASE_MS', 30_000, 5_000, 30 * 60_000),
    heartbeatMs: int('FPL_NOTIFICATION_WORKER_HEARTBEAT_MS', 10_000, 0, 10 * 60_000),
    retry: Object.freeze({
      maxAttempts: int('FPL_NOTIFICATION_MAX_ATTEMPTS', 8, 1, 100),
      baseDelayMs: int('FPL_NOTIFICATION_RETRY_BASE_MS', 1_000, 1, 60 * 60_000),
      maxDelayMs: int('FPL_NOTIFICATION_RETRY_MAX_MS', 15 * 60_000, 1, 24 * 60 * 60_000),
      jitter: number('FPL_NOTIFICATION_RETRY_JITTER', 0.2, 0, 1),
    }),
  }),

  channels: Object.freeze({
    inApp: Object.freeze({ enabled: true, required: true }),
    events: Object.freeze({ enabled: bool('FPL_NOTIFICATIONS_EVENTS_ENABLED', true), required: false }),
    mail: Object.freeze({
      enabled: bool('FPL_NOTIFICATIONS_MAIL_ENABLED', false),
      required: bool('FPL_NOTIFICATIONS_MAIL_REQUIRED', false),
      defaultEnabled: bool('FPL_NOTIFICATIONS_MAIL_DEFAULT', false),
      from: string('FPL_NOTIFICATIONS_MAIL_FROM'),
    }),
  }),

  csrf: Object.freeze({
    secret: string('FPL_NOTIFICATIONS_CSRF_SECRET'),
    ttlMs: int('FPL_NOTIFICATIONS_CSRF_TTL_MS', 30 * 60_000, 60_000, 24 * 60 * 60_000),
  }),

  workspace: Object.freeze({
    pageSize: int('FPL_NOTIFICATIONS_PAGE_SIZE', 50, 1, 500),
  }),
});
