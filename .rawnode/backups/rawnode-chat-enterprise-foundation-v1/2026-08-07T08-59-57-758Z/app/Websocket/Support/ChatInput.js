'use strict';
// app/Websocket/Support/ChatInput.js
import { randomUUID } from 'node:crypto';
import { chatError } from './ChatError.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ROOM_SLUG = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/u;
const CLIENT_ID = /^[A-Za-z0-9._:-]{8,128}$/u;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{8,160}$/u;
const CONTROL = /[\u0000-\u001f\u007f]/u;

export function assertSafePayload(value, options = {}) {
  const maximumDepth = Math.max(1, Number(options.maxDepth) || 8);
  const maximumKeys = Math.max(1, Number(options.maxKeys) || 256);
  let keys = 0;
  const seen = new WeakSet();

  const visit = (current, depth) => {
    if (current == null || typeof current !== 'object') return;
    if (depth > maximumDepth) throw chatError('Chat payload nesting is too deep.', 'CHAT_INVALID_PAYLOAD', { status: 422 });
    if (seen.has(current)) throw chatError('Circular chat payloads are not supported.', 'CHAT_INVALID_PAYLOAD', { status: 422 });
    seen.add(current);

    for (const key of Object.keys(current)) {
      if (BLOCKED_KEYS.has(key)) throw chatError('Chat payload contains an unsafe key.', 'CHAT_INVALID_PAYLOAD', { status: 422 });
      keys++;
      if (keys > maximumKeys) throw chatError('Chat payload contains too many fields.', 'CHAT_INVALID_PAYLOAD', { status: 422 });
      visit(current[key], depth + 1);
    }
  };

  visit(value, 0);
  return value;
}

export function normalizeDisplayName(value, options = {}) {
  const minimum = Math.max(1, Number(options.min) || 2);
  const maximum = Math.max(minimum, Number(options.max) || 40);
  const name = String(value ?? '').trim().replace(/\s+/gu, ' ');
  if (name.length < minimum || name.length > maximum || CONTROL.test(name)) {
    throw chatError(`Display name must contain ${minimum}-${maximum} safe characters.`, 'CHAT_IDENTITY_INVALID', { status: 422 });
  }
  return name;
}

export function normalizeClientId(value) {
  const id = String(value ?? '').trim();
  if (!CLIENT_ID.test(id)) {
    throw chatError('Client identifier is invalid.', 'CHAT_IDENTITY_INVALID', { status: 422 });
  }
  return id;
}

export function normalizeRoomSlug(value) {
  const slug = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/gu, '-')
    .replace(/[^a-z0-9._-]+/gu, '-')
    .replace(/-+/gu, '-')
    .replace(/^-+|-+$/gu, '');

  if (!ROOM_SLUG.test(slug)) {
    throw chatError('Room identifier must contain 1-64 lowercase letters, numbers, dots, underscores, or hyphens.', 'CHAT_ROOM_INVALID', { status: 422 });
  }
  return slug;
}

export function normalizeRoomName(value) {
  const name = String(value ?? '').trim().replace(/\s+/gu, ' ');
  if (name.length < 2 || name.length > 64 || CONTROL.test(name)) {
    throw chatError('Room name must contain 2-64 safe characters.', 'CHAT_ROOM_INVALID', { status: 422 });
  }
  return name;
}

export function normalizeRoomDescription(value) {
  const description = String(value ?? '').trim().replace(/\s+/gu, ' ');
  if (description.length > 240 || CONTROL.test(description)) {
    throw chatError('Room description may contain at most 240 safe characters.', 'CHAT_ROOM_INVALID', { status: 422 });
  }
  return description;
}

export function normalizeMessageText(value, maximumBytes = 5_000) {
  const text = String(value ?? '').trim();
  if (!text) throw chatError('A message is required.', 'CHAT_MESSAGE_REQUIRED', { status: 422 });
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > maximumBytes || CONTROL.test(text)) {
    throw chatError(`Message exceeds the ${maximumBytes}-byte limit.`, 'CHAT_MESSAGE_TOO_LONG', { status: 422, details: { bytes, maximumBytes } });
  }
  return text;
}

export function normalizeIdempotencyKey(value, fallback = null) {
  const candidate = String(value || fallback || randomUUID()).trim();
  if (!IDEMPOTENCY_KEY.test(candidate)) {
    throw chatError('Message idempotency key is invalid.', 'CHAT_INVALID_PAYLOAD', { status: 422 });
  }
  return candidate;
}

export function normalizePublicId(value, label = 'identifier') {
  const id = String(value ?? '').trim();
  if (!/^[A-Za-z0-9._:-]{8,160}$/u.test(id)) {
    throw chatError(`Chat ${label} is invalid.`, 'CHAT_INVALID_PAYLOAD', { status: 422 });
  }
  return id;
}

export function boundedInteger(value, fallback, minimum, maximum) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(minimum, Math.min(maximum, Math.trunc(number)));
}

export function normalizeCursor(value) {
  const cursor = value == null ? null : String(value).trim();
  if (!cursor) return null;
  if (cursor.length > 512 || !/^[A-Za-z0-9_-]+$/u.test(cursor)) {
    throw chatError('History cursor is invalid.', 'CHAT_INVALID_PAYLOAD', { status: 422 });
  }
  return cursor;
}

export function plainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : Object.create(null);
}
