'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}
function int(name, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : fallback;
}
function number(name, fallback, minimum = 0, maximum = Number.MAX_VALUE) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= minimum && value <= maximum ? value : fallback;
}
function text(name, fallback = '') {
  const value = process.env[name];
  return value == null || String(value).trim() === '' ? fallback : String(value).trim();
}

const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const production = environment === 'production';
const profile = text('CHAT_PROFILE', production ? 'enterprise' : 'compat').toLowerCase();
const enterprise = ['enterprise', 'production', 'strict'].includes(profile);
const strict = profile === 'strict';

export default Object.freeze({
  enabled: bool('CHAT_ENABLED', true),
  required: bool('CHAT_REQUIRED', production),
  production,
  profile,
  path: text('CHAT_HTTP_PATH', '/chat'),
  protocolVersion: text('CHAT_PROTOCOL_VERSION', '2.0.0'),
  assetVersion: text('CHAT_ASSET_VERSION', '3'),

  websocket: Object.freeze({
    path: text('WS_PATH', '/realtime'),
    namespace: text('CHAT_WS_NAMESPACE', '/chat'),
  }),

  identity: Object.freeze({
    allowGuests: bool('CHAT_ALLOW_GUESTS', !production),
    minimumDisplayName: int('CHAT_DISPLAY_NAME_MIN', 2, 1, 20),
    maximumDisplayName: int('CHAT_DISPLAY_NAME_MAX', 40, 2, 80),
  }),

  rooms: Object.freeze({
    default: text('CHAT_DEFAULT_ROOM', 'general'),
    allowGuestCreation: bool('CHAT_ALLOW_GUEST_ROOM_CREATION', !production),
    maximumRooms: int('CHAT_MAX_ACTIVE_ROOMS', 1_000, 1, 100_000),
    maximumUsersPerRoom: int('CHAT_MAX_USERS_PER_ROOM', 10_000, 1, 1_000_000),
  }),

  messages: Object.freeze({
    maximumBytes: int('CHAT_MESSAGE_MAX_BYTES', 5_000, 128, 64 * 1024),
    historyLimit: int('CHAT_HISTORY_LIMIT', 50, 1, 100),
    historyMaximum: int('CHAT_HISTORY_MAXIMUM', 100, 1, 250),
  }),

  presence: Object.freeze({
    maximumSockets: int('CHAT_MAX_ACTIVE_SOCKETS', 100_000, 1, 1_000_000),
    typingTimeoutMs: int('CHAT_TYPING_TIMEOUT_MS', 4_000, 500, 30_000),
    distributed: bool('CHAT_DISTRIBUTED_PRESENCE', enterprise),
    required: bool('CHAT_DISTRIBUTED_PRESENCE_REQUIRED', strict),
  }),

  rateLimits: Object.freeze({
    messages: Object.freeze({ limit: int('CHAT_MESSAGE_RATE_LIMIT', 30, 1, 10_000), windowMs: int('CHAT_MESSAGE_RATE_WINDOW_MS', 10_000, 100, 3_600_000) }),
    roomCreation: Object.freeze({ limit: int('CHAT_ROOM_CREATE_RATE_LIMIT', 5, 1, 1_000), windowMs: int('CHAT_ROOM_CREATE_RATE_WINDOW_MS', 60_000, 100, 3_600_000) }),
    typing: Object.freeze({ limit: int('CHAT_TYPING_RATE_LIMIT', 12, 1, 1_000), windowMs: int('CHAT_TYPING_RATE_WINDOW_MS', 5_000, 100, 60_000) }),
  }),

  protocol: Object.freeze({
    strict: bool('CHAT_PROTOCOL_STRICT', strict),
    requireFingerprint: bool('CHAT_PROTOCOL_REQUIRE_FINGERPRINT', enterprise),
  }),

  delivery: Object.freeze({
    enabled: bool('CHAT_DURABLE_DELIVERY', enterprise),
    required: bool('CHAT_DURABLE_DELIVERY_REQUIRED', strict),
    publisherIntervalMs: int('CHAT_OUTBOX_PUBLISH_INTERVAL_MS', 1_000, 100, 60_000),
    batchSize: int('CHAT_OUTBOX_BATCH_SIZE', 100, 1, 1_000),
    leaseMs: int('CHAT_OUTBOX_LEASE_MS', 15_000, 1_000, 300_000),
    maximumAttempts: int('CHAT_OUTBOX_MAX_ATTEMPTS', 8, 1, 100),
    retentionMs: int('CHAT_OUTBOX_RETENTION_MS', 7 * 86_400_000, 60_000, 365 * 86_400_000),
  }),

  consistency: Object.freeze({
    enabled: bool('CHAT_CONSISTENCY_REPAIR', true),
    maximumPendingRooms: int('CHAT_CONSISTENCY_MAX_PENDING_ROOMS', 512, 1, 100_000),
    flushDelayMs: int('CHAT_CONSISTENCY_FLUSH_DELAY_MS', 250, 10, 60_000),
    concurrency: int('CHAT_CONSISTENCY_CONCURRENCY', 4, 1, 64),
    maximumAttempts: int('CHAT_CONSISTENCY_MAX_ATTEMPTS', 5, 1, 100),
  }),

  security: Object.freeze({
    ticket: Object.freeze({
      enabled: bool('CHAT_CONNECTION_TICKET', enterprise),
      required: bool('CHAT_CONNECTION_TICKET_REQUIRED', strict),
      secret: text('CHAT_CONNECTION_TICKET_SECRET', text('APP_KEY', '')),
      ttlMs: int('CHAT_CONNECTION_TICKET_TTL_MS', 300_000, 5_000, 86_400_000),
    }),
    sessionRevalidation: Object.freeze({
      enabled: bool('CHAT_SESSION_REVALIDATION', enterprise),
      required: bool('CHAT_SESSION_REVALIDATION_REQUIRED', strict),
      intervalMs: int('CHAT_SESSION_REVALIDATION_INTERVAL_MS', 60_000, 5_000, 3_600_000),
    }),
  }),

  audit: Object.freeze({
    enabled: bool('CHAT_AUDIT', enterprise),
    required: bool('CHAT_AUDIT_REQUIRED', strict),
    key: text('CHAT_AUDIT_KEY', ''),
    retentionMs: int('CHAT_AUDIT_RETENTION_MS', 90 * 86_400_000, 86_400_000, 10 * 365 * 86_400_000),
  }),

  browser: Object.freeze({
    durableOutbox: bool('CHAT_BROWSER_DURABLE_OUTBOX', enterprise),
    outboxKey: text('CHAT_BROWSER_OUTBOX_KEY', 'rawnode.chat.enterprise.outbox.v1'),
    maximumItems: int('CHAT_BROWSER_OUTBOX_MAX_ITEMS', 256, 1, 10_000),
    maximumBytes: int('CHAT_BROWSER_OUTBOX_MAX_BYTES', 2 * 1024 * 1024, 64 * 1024, 20 * 1024 * 1024),
    retentionMs: int('CHAT_BROWSER_OUTBOX_RETENTION_MS', 7 * 86_400_000, 60_000, 365 * 86_400_000),
    maximumAttempts: int('CHAT_BROWSER_OUTBOX_MAX_ATTEMPTS', 8, 1, 100),
    leaseMs: int('CHAT_BROWSER_OUTBOX_LEASE_MS', 15_000, 1_000, 300_000),
    retryBaseMs: int('CHAT_BROWSER_OUTBOX_RETRY_BASE_MS', 750, 100, 60_000),
    retryMaximumMs: int('CHAT_BROWSER_OUTBOX_RETRY_MAX_MS', 30_000, 1_000, 600_000),
    tabCoordination: bool('CHAT_BROWSER_TAB_COORDINATION', enterprise),
    gapRecovery: bool('CHAT_BROWSER_GAP_RECOVERY', enterprise),
  }),

  diagnostics: Object.freeze({
    enabled: bool('CHAT_DIAGNOSTICS', !production),
    flightRecorder: bool('CHAT_FLIGHT_RECORDER', true),
    maximumFlightEntries: int('CHAT_FLIGHT_RECORDER_MAX_ENTRIES', 1_024, 32, 100_000),
    showcase: bool('CHAT_SHOWCASE', !production),
  }),

  slo: Object.freeze({
    acknowledgementP95Ms: int('CHAT_SLO_ACK_P95_MS', 500, 1, 60_000),
    databaseP95Ms: int('CHAT_SLO_DATABASE_P95_MS', 250, 1, 60_000),
    routeErrorRate: number('CHAT_SLO_ROUTE_ERROR_RATE', 0.01, 0, 1),
    deliveryBacklog: int('CHAT_SLO_DELIVERY_BACKLOG', 1_000, 0, 1_000_000),
  }),
});
