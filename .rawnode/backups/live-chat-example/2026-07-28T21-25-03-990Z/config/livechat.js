'use strict';

const bool = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).trim().toLowerCase());
};

const int = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
};

export default {
  enabled: bool('LIVE_CHAT_ENABLED', true),
  path: process.env.LIVE_CHAT_PATH || '/live-chat',
  collection: process.env.LIVE_CHAT_COLLECTION || 'live_chat_messages',
  defaultRoom: process.env.LIVE_CHAT_ROOM || 'public.chat.general',
  title: process.env.LIVE_CHAT_TITLE || 'RawNode Live Chat',

  pageSize: int('LIVE_CHAT_PAGE_SIZE', 100),
  maxMessageLength: int('LIVE_CHAT_MAX_MESSAGE_LENGTH', 1000),
  maxDisplayNameLength: int('LIVE_CHAT_MAX_DISPLAY_NAME_LENGTH', 40),

  rateLimit: {
    limit: int('LIVE_CHAT_RATE_LIMIT', 12),
    windowMs: int('LIVE_CHAT_RATE_WINDOW_MS', 10_000),
  },

  retentionDays: int('LIVE_CHAT_RETENTION_DAYS', 0),
  allowGuestDelete: bool('LIVE_CHAT_ALLOW_GUEST_DELETE', true),
};
