'use strict';
// src/routes/ws.js
import Ws from '#routes-ws';
// import ChatController from '#ws-controllers/ChatController.js';
// import ObserveChatRoute from '#app-ws/Middleware/ObserveChatRoute.js';
// import ResolveChatIdentity from '#app-ws/Middleware/ResolveChatIdentity.js';
// import VerifyChatConnectionTicket from '#app-ws/Middleware/VerifyChatConnectionTicket.js';
// import ChatRateLimit from '#app-ws/Middleware/ChatRateLimit.js';
// import ValidateChatRoom from '#app-ws/Middleware/ValidateChatRoom.js';
// import ChatSchemas from '#app-ws/Support/ChatSchemas.js';

// Ws.namespace('/chat', {name: 'ws.chat.', middleware: [ObserveChatRoute, ResolveChatIdentity, VerifyChatConnectionTicket]}, () => {
//   Ws.connection([ChatController, 'connected'])
//     .name('connected')
//     .timeout(10_000)
//     .tags('chat', 'lifecycle');

//   Ws.command('room:list', [ChatController, 'listRooms'])
//     .name('room.list')
//     .ack({ mode: 'required', timeoutMs: 5_000 })
//     .schema(ChatSchemas.roomList)
//     .maxPayload('8kb')
//     .concurrency(32)
//     .tags('chat', 'rooms');

//   Ws.command('room:create', [ChatController, 'createRoom'])
//     .name('room.create')
//     .middleware(ChatRateLimit)
//     .limits({ rate: { limit: 5, windowMs: 60_000 } })
//     .ack({ mode: 'required', timeoutMs: 7_500 })
//     .schema(ChatSchemas.roomCreate)
//     .maxPayload('16kb')
//     .concurrency(8)
//     .tags('chat', 'rooms', 'write');

//   Ws.command('room:join', [ChatController, 'join'])
//     .name('room.join')
//     .middleware(ValidateChatRoom)
//     .meta({ roomAction: 'join' })
//     .ack({ mode: 'required', timeoutMs: 10_000 })
//     .schema(ChatSchemas.room)
//     .maxPayload('16kb')
//     .concurrency(64)
//     .tags('chat', 'rooms');

//   Ws.command('room:leave', [ChatController, 'leave'])
//     .name('room.leave')
//     .middleware(ValidateChatRoom)
//     .meta({ roomAction: 'leave' })
//     .ack({ mode: 'required', timeoutMs: 5_000 })
//     .schema(ChatSchemas.room)
//     .maxPayload('8kb')
//     .concurrency(64)
//     .tags('chat', 'rooms');

//   Ws.command('message:history', [ChatController, 'history'])
//     .name('message.history')
//     .middleware(ValidateChatRoom)
//     .meta({ roomAction: 'history', mustBePresent: true })
//     .ack({ mode: 'required', timeoutMs: 10_000 })
//     .schema(ChatSchemas.history)
//     .maxPayload('16kb')
//     .concurrency(32)
//     .tags('chat', 'messages', 'read');

//   Ws.command('message:send', [ChatController, 'send'])
//     .name('message.send')
//     .middleware(ValidateChatRoom, ChatRateLimit)
//     .meta({ roomAction: 'send', mustBePresent: true })
//     .limits({ rate: { limit: 30, windowMs: 10_000 } })
//     .ack({ mode: 'required', timeoutMs: 10_000 })
//     .schema(ChatSchemas.messageSend)
//     .maxPayload('64kb')
//     .concurrency(64)
//     .tags('chat', 'messages', 'write');

//   Ws.command('message:edit', [ChatController, 'edit'])
//     .name('message.edit')
//     .middleware(ChatRateLimit)
//     .limits({ rate: { limit: 20, windowMs: 10_000 } })
//     .ack({ mode: 'required', timeoutMs: 7_500 })
//     .schema(ChatSchemas.messageMutation)
//     .maxPayload('64kb')
//     .concurrency(32)
//     .tags('chat', 'messages', 'write');

//   Ws.command('message:delete', [ChatController, 'remove'])
//     .name('message.delete')
//     .middleware(ChatRateLimit)
//     .limits({ rate: { limit: 20, windowMs: 10_000 } })
//     .ack({ mode: 'required', timeoutMs: 7_500 })
//     .schema(ChatSchemas.messageMutation)
//     .maxPayload('8kb')
//     .concurrency(32)
//     .tags('chat', 'messages', 'write');

//   Ws.command('typing:start', [ChatController, 'typingStart'])
//     .name('typing.start')
//     .middleware(ValidateChatRoom, ChatRateLimit)
//     .meta({ roomAction: 'typing', mustBePresent: true })
//     .limits({ rate: { limit: 12, windowMs: 5_000 } })
//     .ack({ mode: 'optional', timeoutMs: 3_000 })
//     .schema(ChatSchemas.typing)
//     .maxPayload('4kb')
//     .concurrency(128)
//     .tags('chat', 'typing');

//   Ws.command('typing:stop', [ChatController, 'typingStop'])
//     .name('typing.stop')
//     .middleware(ValidateChatRoom, ChatRateLimit)
//     .meta({ roomAction: 'typing', mustBePresent: true })
//     .limits({ rate: { limit: 12, windowMs: 5_000 } })
//     .ack({ mode: 'optional', timeoutMs: 3_000 })
//     .schema(ChatSchemas.typing)
//     .maxPayload('4kb')
//     .concurrency(128)
//     .tags('chat', 'typing');

//   Ws.command('room:read', [ChatController, 'read'])
//     .name('room.read')
//     .middleware(ValidateChatRoom)
//     .meta({ roomAction: 'read', mustBePresent: true })
//     .ack({ mode: 'required', timeoutMs: 5_000 })
//     .schema(ChatSchemas.read)
//     .maxPayload('8kb')
//     .concurrency(64)
//     .tags('chat', 'read-state');

//   Ws.outbound('chat:ready').name('ready').maxPayload('64kb');
//   Ws.outbound('room:created').name('room.created').maxPayload('16kb');
//   Ws.outbound('user:joined').name('user.joined').maxPayload('16kb');
//   Ws.outbound('user:left').name('user.left').maxPayload('16kb');
//   Ws.outbound('user:disconnected').name('user.disconnected').maxPayload('16kb');
//   Ws.outbound('presence:update').name('presence.update').maxPayload('128kb');
//   Ws.outbound('message:new').name('message.new').maxPayload('64kb');
//   Ws.outbound('message:updated').name('message.updated').maxPayload('64kb');
//   Ws.outbound('message:deleted').name('message.deleted').maxPayload('16kb');
//   Ws.outbound('typing:update').name('typing.update').maxPayload('16kb');
//   Ws.outbound('read:update').name('read.update').maxPayload('16kb');
//   Ws.outbound('chat:error').name('error').maxPayload('16kb');
//   Ws.outbound('rawnode:error').name('route.error').maxPayload('16kb');

//   Ws.socketError([ChatController, 'socketError'])
//     .name('socket.error')
//     .tags('chat', 'lifecycle');

//   Ws.disconnect([ChatController, 'disconnected'])
//     .name('disconnected')
//     .timeout(5_000)
//     .tags('chat', 'lifecycle');
// });

export default Ws;
