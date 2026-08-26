'use strict';

const command = (name, event, maxPayloadBytes, timeoutMs = 5_000, mode = 'required') => Object.freeze({
  name: `ws.chat.${name}`,
  direction: 'client-to-server',
  namespace: '/chat',
  event,
  ack: Object.freeze({ mode, timeoutMs }),
  maxPayloadBytes,
});

const outbound = (name, event, maxPayloadBytes) => Object.freeze({
  name: `ws.chat.${name}`,
  direction: 'server-to-client',
  namespace: '/chat',
  event,
  ack: Object.freeze({ mode: 'none', timeoutMs: 5_000 }),
  maxPayloadBytes,
});

export default Object.freeze({
  schemaVersion: 1,
  protocol: 'ws',
  fingerprint: null,
  routes: Object.freeze([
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
  ]),
});
