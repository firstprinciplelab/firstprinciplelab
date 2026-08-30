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
function integerCsv(name, fallback = []) {
  const value = string(name);
  const source = value == null ? fallback : value.split(',');
  return Object.freeze([...new Set(source.map(Number).filter((item) => Number.isFinite(item) && item > 0))].sort((a, b) => a - b));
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
    workers: string('FPL_NOTIFICATION_WORKERS_COLLECTION', 'fpl_notification_workers'),
    operationsAudit: string('FPL_NOTIFICATION_OPERATIONS_AUDIT_COLLECTION', 'fpl_notification_operations_audit'),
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
    health: Object.freeze({
      enabled: bool('FPL_NOTIFICATION_WORKER_HEALTH_ENABLED', true),
      required: bool('FPL_NOTIFICATION_WORKER_HEALTH_REQUIRED', production),
      heartbeatPersistMs: int('FPL_NOTIFICATION_WORKER_HEALTH_PERSIST_MS', 10_000, 1_000, 10 * 60_000),
      ttlMs: int('FPL_NOTIFICATION_WORKER_HEALTH_TTL_MS', 90_000, 10_000, 24 * 60 * 60_000),
      stoppedTtlMs: int('FPL_NOTIFICATION_WORKER_STOPPED_TTL_MS', 24 * 60 * 60_000, 60_000, 30 * 24 * 60 * 60_000),
      latencyBucketsMs: integerCsv('FPL_NOTIFICATION_LATENCY_BUCKETS_MS', [10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000, 10_000, 30_000, 60_000, 300_000]),
    }),
  }),

  operations: Object.freeze({
    replay: Object.freeze({
      minReasonChars: int('FPL_NOTIFICATION_REPLAY_REASON_MIN', 30, 10, 4_096),
      maxReplays: int('FPL_NOTIFICATION_MAX_REPLAYS', 3, 1, 100),
    }),
    health: Object.freeze({
      alerts: Object.freeze({
        workerStaleMs: int('FPL_NOTIFICATION_ALERT_WORKER_STALE_MS', 45_000, 5_000, 24 * 60 * 60_000),
        pendingWarning: int('FPL_NOTIFICATION_ALERT_PENDING_WARNING', 100, 0, 10_000_000),
        pendingCritical: int('FPL_NOTIFICATION_ALERT_PENDING_CRITICAL', 1_000, 0, 10_000_000),
        pendingAgeWarningMs: int('FPL_NOTIFICATION_ALERT_PENDING_AGE_WARNING_MS', 60_000, 0, 30 * 24 * 60 * 60_000),
        pendingAgeCriticalMs: int('FPL_NOTIFICATION_ALERT_PENDING_AGE_CRITICAL_MS', 10 * 60_000, 0, 30 * 24 * 60 * 60_000),
        deadLetterWarning: int('FPL_NOTIFICATION_ALERT_DEAD_LETTER_WARNING', 1, 0, 10_000_000),
        deadLetterCritical: int('FPL_NOTIFICATION_ALERT_DEAD_LETTER_CRITICAL', 25, 0, 10_000_000),
        stalledWarning: int('FPL_NOTIFICATION_ALERT_STALLED_WARNING', 1, 0, 10_000_000),
        stalledCritical: int('FPL_NOTIFICATION_ALERT_STALLED_CRITICAL', 10, 0, 10_000_000),
      }),
    }),
    retention: Object.freeze({
      deliveredDays: int('FPL_NOTIFICATION_RETENTION_DELIVERED_DAYS', 30, 1, 3_650),
      deadLetterDays: int('FPL_NOTIFICATION_RETENTION_DEAD_LETTER_DAYS', 180, 1, 3_650),
      operationsAuditDays: int('FPL_NOTIFICATION_RETENTION_OPERATIONS_AUDIT_DAYS', 365, 1, 3_650),
      maxBatch: int('FPL_NOTIFICATION_RETENTION_BATCH_SIZE', 1_000, 1, 100_000),
      allowDeadLetterPurge: bool('FPL_NOTIFICATION_ALLOW_DEAD_LETTER_PURGE', false),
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
    deadLetterPageSize: int('FPL_NOTIFICATION_DEAD_LETTER_PAGE_SIZE', 100, 1, 500),
  }),
});
