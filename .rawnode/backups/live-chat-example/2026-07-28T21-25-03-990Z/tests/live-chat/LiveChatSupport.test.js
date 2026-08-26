'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  LiveChatValidationError,
  SlidingWindowRateLimiter,
  createChatMessageDocument,
  normalizeChatRoom,
  normalizeDisplayName,
  normalizeMessageBody,
  serializeChatMessage,
} from '../../app/Support/LiveChat.js';

test('normalizes safe room, display name, and message body values', () => {
  assert.equal(normalizeChatRoom('public.chat.general'), 'public.chat.general');
  assert.equal(normalizeDisplayName('  Ada   Lovelace  '), 'Ada Lovelace');
  assert.equal(normalizeMessageBody('  hello\r\nworld  '), 'hello\nworld');
});

test('rejects unsafe rooms and empty messages', () => {
  assert.throws(() => normalizeChatRoom('../admin'), LiveChatValidationError);
  assert.throws(() => normalizeMessageBody('   '), LiveChatValidationError);
});

test('creates and serializes a durable RawMongo message document', () => {
  const createdAt = new Date('2026-07-28T12:00:00.000Z');
  const document = createChatMessageDocument({
    id: 'message-12345678',
    room: 'public.chat.general',
    body: 'Hello RawNode',
    displayName: 'Ada Lovelace',
    clientId: 'client-12345678',
    now: createdAt,
    retentionDays: 7,
  });

  assert.equal(document.room, 'public.chat.general');
  assert.equal(document.body, 'Hello RawNode');
  assert.equal(document.expires_at.toISOString(), '2026-08-04T12:00:00.000Z');

  const view = serializeChatMessage(document);
  assert.equal(view.id, 'message-12345678');
  assert.equal(view.senderName, 'Ada Lovelace');
  assert.equal(view.initials, 'AL');
  assert.equal(view.createdAt, createdAt.toISOString());
});

test('sliding-window limiter rejects bursts and reports retry time', () => {
  const limiter = new SlidingWindowRateLimiter({ limit: 2, windowMs: 1000 });
  assert.equal(limiter.hit('client', { now: 1000 }).ok, true);
  assert.equal(limiter.hit('client', { now: 1100 }).ok, true);
  const rejected = limiter.hit('client', { now: 1200 });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.retryAfterMs, 800);
  assert.equal(limiter.hit('client', { now: 2101 }).ok, true);
});
