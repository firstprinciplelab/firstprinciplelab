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

export default Object.freeze({
  enabled: bool('CHAT_ENABLED', true),
  required: bool('CHAT_REQUIRED', false),
  production: (process.env.APP_ENV || process.env.NODE_ENV) === 'production',
  path: process.env.CHAT_HTTP_PATH || '/chat',
  websocket: Object.freeze({
    path: process.env.WS_PATH || '/realtime',
    namespace: process.env.CHAT_WS_NAMESPACE || '/chat',
  }),
  identity: Object.freeze({
    allowGuests: bool('CHAT_ALLOW_GUESTS', true),
    minimumDisplayName: int('CHAT_DISPLAY_NAME_MIN', 2, 1, 20),
    maximumDisplayName: int('CHAT_DISPLAY_NAME_MAX', 40, 2, 80),
  }),
  rooms: Object.freeze({
    default: process.env.CHAT_DEFAULT_ROOM || 'general',
    allowGuestCreation: bool('CHAT_ALLOW_GUEST_ROOM_CREATION', true),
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
  }),
  rateLimits: Object.freeze({
    messages: Object.freeze({ limit: int('CHAT_MESSAGE_RATE_LIMIT', 30, 1, 10_000), windowMs: int('CHAT_MESSAGE_RATE_WINDOW_MS', 10_000, 100, 3_600_000) }),
    roomCreation: Object.freeze({ limit: int('CHAT_ROOM_CREATE_RATE_LIMIT', 5, 1, 1_000), windowMs: int('CHAT_ROOM_CREATE_RATE_WINDOW_MS', 60_000, 100, 3_600_000) }),
    typing: Object.freeze({ limit: int('CHAT_TYPING_RATE_LIMIT', 12, 1, 1_000), windowMs: int('CHAT_TYPING_RATE_WINDOW_MS', 5_000, 100, 60_000) }),
  }),
  diagnostics: Object.freeze({
    enabled: bool('CHAT_DIAGNOSTICS', process.env.NODE_ENV !== 'production'),
  }),
});
