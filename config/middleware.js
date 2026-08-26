'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);

function string(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
}
function bool(name, fallback = false) {
  const value = string(name);
  if (value === undefined) return fallback;
  const normalized = value.toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}
function int(name, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : fallback;
}
function csv(name, fallback = []) {
  const value = string(name);
  if (value === undefined) return fallback.slice();
  return Array.from(new Set(value.split(',').map((entry) => entry.trim()).filter(Boolean)));
}

const environment = string('APP_ENV', string('NODE_ENV', 'development'));
const production = environment === 'production';
const profile = string('MIDDLEWARE_PROFILE', production ? 'production' : 'enterprise');

export default Object.freeze({
  enabled: bool('MIDDLEWARE_ENABLED', true),
  required: bool('MIDDLEWARE_REQUIRED', production),
  profile,
  duplicatePolicy: string('MIDDLEWARE_DUPLICATE_POLICY', profile === 'strict' ? 'error' : 'priority'),
  freezeAfterBoot: bool('MIDDLEWARE_FREEZE_AFTER_BOOT', production || profile === 'strict'),
  bootSummary: bool('MIDDLEWARE_BOOT_SUMMARY', true),
  maxGroupDepth: int('MIDDLEWARE_MAX_GROUP_DEPTH', 32, 1, 256),

  groups: Object.freeze({
    web: Object.freeze(csv('MIDDLEWARE_WEB_GROUP', [
      'request.context',
      'requestId?',
      'security?',
      'session?',
      'csrf?',
      'auth.context?',
    ])),
    api: Object.freeze(csv('MIDDLEWARE_API_GROUP', [
      'request.context',
      'requestId?',
      'security?',
      'cors?',
      'accept.json',
      'body?',
      'throttle.api?',
    ])),
  }),

  timeout: Object.freeze({
    defaultMs: int('MIDDLEWARE_TIMEOUT_MS', 30_000, 1, 24 * 60 * 60 * 1_000),
    maximumMs: int('MIDDLEWARE_TIMEOUT_MAX_MS', 120_000, 1, 24 * 60 * 60 * 1_000),
  }),

  concurrency: Object.freeze({
    defaultLimit: int('MIDDLEWARE_CONCURRENCY_LIMIT', 32, 1, 1_000_000),
    maxQueue: int('MIDDLEWARE_CONCURRENCY_MAX_QUEUE', 128, 0, 1_000_000),
    waitTimeoutMs: int('MIDDLEWARE_CONCURRENCY_WAIT_TIMEOUT_MS', 5_000, 0, 60 * 60 * 1_000),
  }),

  idempotency: Object.freeze({
    enabled: bool('MIDDLEWARE_IDEMPOTENCY_ENABLED', true),
    required: bool('MIDDLEWARE_IDEMPOTENCY_REQUIRED', false),
    header: string('MIDDLEWARE_IDEMPOTENCY_HEADER', 'idempotency-key'),
    ttlMs: int('MIDDLEWARE_IDEMPOTENCY_TTL_MS', 24 * 60 * 60 * 1_000, 1_000),
    maximumEntries: int('MIDDLEWARE_IDEMPOTENCY_MAX_ENTRIES', 10_000, 1, 1_000_000),
    maximumResponseBytes: int('MIDDLEWARE_IDEMPOTENCY_MAX_RESPONSE_BYTES', 1024 * 1024, 0, 64 * 1024 * 1024),
    scope: string('MIDDLEWARE_IDEMPOTENCY_SCOPE', 'user'),
  }),

  maintenance: Object.freeze({
    enabled: bool('APP_MAINTENANCE', false),
    message: string('APP_MAINTENANCE_MESSAGE', 'The application is temporarily unavailable for maintenance.'),
    retryAfterSeconds: int('APP_MAINTENANCE_RETRY_AFTER', 60, 1, 86_400),
    allowedPaths: Object.freeze(csv('APP_MAINTENANCE_ALLOWED_PATHS', ['/health', '/ready'])),
    allowedRoles: Object.freeze(csv('APP_MAINTENANCE_ALLOWED_ROLES', ['super-admin'])),
    bypassHeader: string('APP_MAINTENANCE_BYPASS_HEADER', 'x-rawnode-maintenance-bypass'),
    bypassToken: string('APP_MAINTENANCE_BYPASS_TOKEN', undefined),
  }),

  audit: Object.freeze({
    enabled: bool('MIDDLEWARE_AUDIT_ENABLED', production),
    eventName: string('MIDDLEWARE_AUDIT_EVENT', 'http:request:audit'),
    includeQuery: bool('MIDDLEWARE_AUDIT_INCLUDE_QUERY', false),
  }),

  tenant: Object.freeze({
    required: bool('MIDDLEWARE_TENANT_REQUIRED', false),
    header: string('MIDDLEWARE_TENANT_HEADER', 'x-tenant-id'),
    maximumBytes: int('MIDDLEWARE_TENANT_MAX_BYTES', 256, 8, 4096),
  }),

  locale: Object.freeze({
    defaultLocale: string('APP_LOCALE', 'en'),
    allowed: Object.freeze(csv('APP_LOCALES', [])),
    header: string('MIDDLEWARE_LOCALE_HEADER', 'x-locale'),
  }),

  signed: Object.freeze({
    secret: string('MIDDLEWARE_SIGNED_SECRET', string('APP_KEY', string('RAWNODE_APP_KEY', undefined))),
    requireExpiry: bool('MIDDLEWARE_SIGNED_REQUIRE_EXPIRY', true),
    clockSkewMs: int('MIDDLEWARE_SIGNED_CLOCK_SKEW_MS', 30_000, 0, 10 * 60 * 1_000),
  }),
});
