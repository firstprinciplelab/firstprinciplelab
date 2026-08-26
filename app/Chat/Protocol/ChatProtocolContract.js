'use strict';

import { sha256, stableStringify } from '../Support/safe.js';

export const CHAT_PROTOCOL_SCHEMA_VERSION = 1;
export const CHAT_PROTOCOL_VERSION = '2.0.0';
export const CHAT_PROTOCOL_NAMESPACE = '/chat';

const command = (name, event, maxPayloadBytes, timeoutMs = 5_000, mode = 'required') => Object.freeze({
  name: `ws.chat.${name}`,
  direction: 'client-to-server',
  namespace: CHAT_PROTOCOL_NAMESPACE,
  event,
  ack: Object.freeze({ mode, timeoutMs }),
  maxPayloadBytes,
});
const outbound = (name, event, maxPayloadBytes) => Object.freeze({
  name: `ws.chat.${name}`,
  direction: 'server-to-client',
  namespace: CHAT_PROTOCOL_NAMESPACE,
  event,
  ack: Object.freeze({ mode: 'none', timeoutMs: 5_000 }),
  maxPayloadBytes,
});

export const CHAT_PROTOCOL_ROUTES = Object.freeze([
  command('room.list', 'room:list', 8 * 1024),
  command('room.create', 'room:create', 16 * 1024, 7_500),
  command('room.join', 'room:join', 16 * 1024, 10_000),
  command('room.leave', 'room:leave', 8 * 1024),
  command('message.history', 'message:history', 16 * 1024, 10_000),
  command('message.send', 'message:send', 64 * 1024, 10_000),
  command('message.edit', 'message:edit', 64 * 1024, 7_500),
  command('message.delete', 'message:delete', 8 * 1024, 7_500),
  command('typing.start', 'typing:start', 4 * 1024, 3_000, 'optional'),
  command('typing.stop', 'typing:stop', 4 * 1024, 3_000, 'optional'),
  command('room.read', 'room:read', 8 * 1024),
  outbound('ready', 'chat:ready', 64 * 1024),
  outbound('room.created', 'room:created', 16 * 1024),
  outbound('user.joined', 'user:joined', 16 * 1024),
  outbound('user.left', 'user:left', 16 * 1024),
  outbound('user.disconnected', 'user:disconnected', 16 * 1024),
  outbound('presence.update', 'presence:update', 128 * 1024),
  outbound('message.new', 'message:new', 64 * 1024),
  outbound('message.updated', 'message:updated', 64 * 1024),
  outbound('message.deleted', 'message:deleted', 16 * 1024),
  outbound('typing.update', 'typing:update', 16 * 1024),
  outbound('read.update', 'read:update', 16 * 1024),
  outbound('error', 'chat:error', 16 * 1024),
  outbound('route.error', 'rawnode:error', 16 * 1024),
]);

const fingerprintInput = Object.freeze({
  schemaVersion: CHAT_PROTOCOL_SCHEMA_VERSION,
  protocolVersion: CHAT_PROTOCOL_VERSION,
  protocol: 'ws',
  namespace: CHAT_PROTOCOL_NAMESPACE,
  routes: CHAT_PROTOCOL_ROUTES,
});
export const CHAT_PROTOCOL_FINGERPRINT = sha256(stableStringify(fingerprintInput));
export const CHAT_PROTOCOL_MANIFEST = Object.freeze({
  ...fingerprintInput,
  fingerprint: CHAT_PROTOCOL_FINGERPRINT,
  features: Object.freeze([
    'required-acknowledgements', 'cursor-history', 'idempotent-message-send',
    'room-presence', 'typing-state', 'read-state', 'optimistic-mutations',
    'durable-outbox', 'cluster-ready-presence', 'connection-ticket',
  ]),
});
export default CHAT_PROTOCOL_MANIFEST;
