'use strict';

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const ROOM_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const CLIENT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;
const MESSAGE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;

export class LiveChatValidationError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'LiveChatValidationError';
    this.code = options.code || 'LIVE_CHAT_VALIDATION_ERROR';
    this.field = options.field || null;
    this.status = Number(options.status || 422);
  }
}

export function clampInt(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(number)));
}

export function normalizeChatRoom(value, fallback = 'public.chat.general') {
  const room = String(value || fallback || '').trim();
  if (!ROOM_RE.test(room)) {
    throw new LiveChatValidationError('The chat room name is invalid.', {
      code: 'LIVE_CHAT_INVALID_ROOM',
      field: 'room',
    });
  }
  return room;
}

export function normalizeDisplayName(value, maxLength = 40) {
  const max = clampInt(maxLength, 2, 120, 40);
  const name = String(value || '')
    .replace(CONTROL_CHARS, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

  if (name.length < 2) {
    throw new LiveChatValidationError('Enter a display name with at least 2 characters.', {
      code: 'LIVE_CHAT_INVALID_DISPLAY_NAME',
      field: 'displayName',
    });
  }

  return name;
}

export function normalizeMessageBody(value, maxLength = 1000) {
  const max = clampInt(maxLength, 1, 10_000, 1000);
  const body = String(value || '')
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_CHARS, '')
    .trim();

  if (!body) {
    throw new LiveChatValidationError('Write a message before sending.', {
      code: 'LIVE_CHAT_EMPTY_MESSAGE',
      field: 'message',
    });
  }

  if (body.length > max) {
    throw new LiveChatValidationError(`Messages may not exceed ${max} characters.`, {
      code: 'LIVE_CHAT_MESSAGE_TOO_LONG',
      field: 'message',
    });
  }

  return body;
}

export function normalizeClientId(value) {
  const id = String(value || '').trim();
  if (!CLIENT_ID_RE.test(id)) {
    throw new LiveChatValidationError('The browser identity is invalid.', {
      code: 'LIVE_CHAT_INVALID_CLIENT_ID',
      field: 'clientId',
    });
  }
  return id;
}

export function normalizeMessageId(value) {
  const id = String(value || '').trim();
  if (!MESSAGE_ID_RE.test(id)) {
    throw new LiveChatValidationError('The message identifier is invalid.', {
      code: 'LIVE_CHAT_INVALID_MESSAGE_ID',
      field: 'messageId',
    });
  }
  return id;
}

export function initials(value) {
  const words = String(value || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  return words.map((word) => word[0]?.toUpperCase() || '').join('') || '?';
}

export function toDate(value, fallback = new Date(0)) {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : fallback;
}

export function formatChatTime(value) {
  const date = toDate(value);
  return new Intl.DateTimeFormat('en', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function serializeChatMessage(document = {}) {
  const createdAt = toDate(document.created_at || document.createdAt || new Date());
  const updatedAt = toDate(document.updated_at || document.updatedAt || createdAt);

  return {
    id: String(document.id || document._id || ''),
    room: String(document.room || ''),
    body: String(document.body || ''),
    senderName: String(document.sender_name || document.senderName || 'Guest'),
    clientId: String(document.sender_client_id || document.clientId || ''),
    initials: initials(document.sender_name || document.senderName || 'Guest'),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    timeLabel: formatChatTime(createdAt),
  };
}

export function createChatMessageDocument({
  id,
  room,
  body,
  displayName,
  clientId,
  now = new Date(),
  retentionDays = 0,
} = {}) {
  const createdAt = toDate(now, new Date());
  const document = {
    id: normalizeMessageId(id),
    room: normalizeChatRoom(room),
    body: String(body),
    sender_name: String(displayName),
    sender_client_id: normalizeClientId(clientId),
    kind: 'text',
    created_at: createdAt,
    updated_at: createdAt,
    deleted_at: null,
  };

  const days = clampInt(retentionDays, 0, 3650, 0);
  if (days > 0) {
    document.expires_at = new Date(createdAt.getTime() + days * 86_400_000);
  }

  return document;
}

export class SlidingWindowRateLimiter {
  constructor(options = {}) {
    this.limit = clampInt(options.limit, 1, 10_000, 12);
    this.windowMs = clampInt(options.windowMs, 100, 86_400_000, 10_000);
    this.maxKeys = clampInt(options.maxKeys, 16, 1_000_000, 10_000);
    this.buckets = new Map();
  }

  hit(key, options = {}) {
    const now = Number.isFinite(Number(options.now)) ? Number(options.now) : Date.now();
    const limit = clampInt(options.limit, 1, 10_000, this.limit);
    const windowMs = clampInt(options.windowMs, 100, 86_400_000, this.windowMs);
    const bucketKey = String(key || 'anonymous').slice(0, 256);
    const cutoff = now - windowMs;
    const previous = this.buckets.get(bucketKey) || [];
    const active = previous.filter((timestamp) => timestamp > cutoff);

    if (active.length >= limit) {
      const retryAfterMs = Math.max(1, active[0] + windowMs - now);
      this.buckets.set(bucketKey, active);
      return { ok: false, retryAfterMs, remaining: 0 };
    }

    active.push(now);
    this.buckets.set(bucketKey, active);
    this._compact(now, windowMs);

    return {
      ok: true,
      retryAfterMs: 0,
      remaining: Math.max(0, limit - active.length),
    };
  }

  _compact(now, windowMs) {
    if (this.buckets.size <= this.maxKeys) return;
    const cutoff = now - windowMs;

    for (const [key, timestamps] of this.buckets) {
      if (!timestamps.some((timestamp) => timestamp > cutoff)) this.buckets.delete(key);
      if (this.buckets.size <= this.maxKeys) break;
    }

    while (this.buckets.size > this.maxKeys) {
      const first = this.buckets.keys().next().value;
      if (first === undefined) break;
      this.buckets.delete(first);
    }
  }

  clear(key = undefined) {
    if (key === undefined) this.buckets.clear();
    else this.buckets.delete(String(key));
  }
}
