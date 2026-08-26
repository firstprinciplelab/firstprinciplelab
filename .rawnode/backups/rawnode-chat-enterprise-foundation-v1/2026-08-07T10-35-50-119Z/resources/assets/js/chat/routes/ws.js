'use strict';
// resources/assets/js/chat/routes/ws.js
import { defineClientWsRoutes } from '#ws-client-routing';
import SafeInboundPayload from '../middleware/SafeInboundPayload.js';
import ConnectionController from '../controllers/ConnectionController.js';
import RoomController from '../controllers/RoomController.js';
import MessageController from '../controllers/MessageController.js';

export default defineClientWsRoutes((Ws) => {
  Ws.namespace('/chat', {name: 'ws.chat.',middleware: [SafeInboundPayload]}, () => {
    Ws.connection([ConnectionController, 'connected'])
      .name('connected');

    Ws.event('chat:ready', [ConnectionController, 'ready'])
      .name('ready')
      .maxPayload('64kb');

    Ws.event('room:created', [RoomController, 'created'])
      .name('room.created')
      .maxPayload('16kb');

    Ws.event('user:joined', [RoomController, 'joined'])
      .name('user.joined')
      .maxPayload('16kb');

    Ws.event('user:left', [RoomController, 'left'])
      .name('user.left')
      .maxPayload('16kb');

    Ws.event('user:disconnected', [RoomController, 'disconnected'])
      .name('user.disconnected')
      .maxPayload('16kb');

    Ws.event('presence:update', [RoomController, 'presence'])
      .name('presence.update')
      .maxPayload('128kb');

    Ws.event('message:new', [MessageController, 'created'])
      .name('message.new')
      .maxPayload('64kb');

    Ws.event('message:updated', [MessageController, 'updated'])
      .name('message.updated')
      .maxPayload('64kb');

    Ws.event('message:deleted', [MessageController, 'deleted'])
      .name('message.deleted')
      .maxPayload('16kb');

    Ws.event('typing:update', [MessageController, 'typing'])
      .name('typing.update')
      .maxPayload('16kb');

    Ws.event('read:update', [RoomController, 'read'])
      .name('read.update')
      .maxPayload('16kb');

    Ws.event('chat:error', [ConnectionController, 'chatError'])
      .name('error')
      .maxPayload('16kb');

    Ws.event('rawnode:error', [ConnectionController, 'routeError'])
      .name('route.error')
      .maxPayload('16kb');

    Ws.error([ConnectionController, 'transportError'])
      .name('transport.error');

    Ws.disconnect([ConnectionController, 'disconnected'])
      .name('disconnected');
  });
}, { name: 'rawnode-chat-client-routes' });
