'use strict';

// app/Websocket/Controllers/ChatController.js

import Controller from './Controller.js';

export default class ChatController extends Controller {
  static dependencies = [
    'app',
    'chat.service',
    'chat.presence',
    'chat.metrics',
  ];

  constructor(app, chat, presence, metrics) {
    super(app);
    this.chat = chat;
    this.presence = presence;
    this.metrics = metrics;
  }

  /**
   * Protocol readiness is intentionally independent from room/database
   * bootstrap. The browser receives chat:ready immediately after identity and
   * route middleware succeed, then requests room:list and room:join through
   * required acknowledgements.
   */
  async connected(request) {
    const config = resolveConfig(request.app || this.app);
    const health = resolveHealth(request.app || this.app);

    this.metrics.increment('connections');

    request.socket?.emit?.('chat:ready', {
      protocolVersion: config.protocol?.version || 2,
      socketId: request.socket?.id || null,
      user: this.chat.serializer.user(request.user),
      namespace: request.namespace,
      defaultRoom: config.rooms?.default || this.chat.defaultRoom || 'general',
      capabilities: [
        'room:list',
        'room:create',
        'room:join',
        'room:leave',
        'message:history',
        'message:send',
        'message:edit',
        'message:delete',
        'typing',
        'read-state',
        'durable-idempotency',
      ],
      chatHealth: health.chat,
      routeHealth: health.routes,
      serverAt: new Date().toISOString(),
    });
  }

  async listRooms(request) {
    return {
      rooms: await this.chat.listRooms(request.payload || {}, request.user),
    };
  }

  async createRoom(request, response) {
    const room = await this.chat.createRoom(request.payload || {}, request.user);
    response.broadcast().emit('room:created', { room });
    return { created: true, room };
  }

  async join(request, response) {
    const result = await this.chat.join(
      request.payload || { room: this.chat.defaultRoom || 'general' },
      request.user,
      request.socket,
      this.roomFromContext(request),
    );

    if (result.firstPresence) {
      response.to(result.room.slug).exceptSender().emit('user:joined', {
        room: result.room.slug,
        user: result.user,
        memberCount: result.room.memberCount,
      });
    }

    response.to(result.room.slug).exceptSender().emit('presence:update', {
      room: result.room.slug,
      members: result.presence,
      memberCount: result.room.memberCount,
    });

    return {
      joined: true,
      ...result,
    };
  }

  async leave(request, response) {
    const result = await this.chat.leave(
      request.payload || {},
      request.user,
      request.socket,
    );

    if (result.lastPresence) {
      response.to(result.room).exceptSender().emit('user:left', {
        room: result.room,
        user: result.user,
        memberCount: result.memberCount,
      });
    }

    response.to(result.room).exceptSender().emit('presence:update', {
      room: result.room,
      members: result.presence,
      memberCount: result.memberCount,
    });

    return { left: true, ...result };
  }

  async history(request) {
    return await this.chat.history(
      request.payload || {},
      request.user,
      this.roomFromContext(request),
    );
  }

  async send(request, response) {
    const startedAt = this.metrics.begin();
    const result = await this.chat.send(
      request.payload || {},
      request.user,
      this.roomFromContext(request),
    );

    if (!result.duplicate) {
      response.to(result.message.room).exceptSender().emit('message:new', {
        message: result.message,
      });
      this.metrics.increment('messagesBroadcast');
    }

    this.metrics.endAcknowledgement(startedAt);
    return {
      accepted: true,
      ...result,
    };
  }

  async edit(request, response) {
    const message = await this.chat.edit(request.payload || {}, request.user);
    response.to(message.room).emit('message:updated', { message });
    return { updated: true, message };
  }

  async remove(request, response) {
    const message = await this.chat.remove(request.payload || {}, request.user);
    response.to(message.room).emit('message:deleted', { message });
    return { deleted: true, message };
  }

  async typingStart(request, response) {
    const room = request.context.chatRoom.get('slug');
    const users = this.presence.startTyping(
      room,
      request.user,
      request.socket.id,
      () => {
        try {
          request.socket?.to?.(room)?.emit?.('typing:update', {
            room,
            user: this.chat.serializer.user(request.user),
            typing: false,
          });
        } catch {}
      },
    );

    this.metrics.increment('typingStarted');
    this.metrics.gauge('typingUsers', this.presence.snapshotAll().typingUsers);
    response.to(room).exceptSender().emit('typing:update', {
      room,
      user: this.chat.serializer.user(request.user),
      typing: true,
      users: users.map((entry) => this.chat.serializer.user(entry.user)),
    });
    return { accepted: true, room };
  }

  async typingStop(request, response) {
    const room = request.context.chatRoom.get('slug');
    this.presence.stopTyping(room, request.user.id);
    this.metrics.increment('typingStopped');
    this.metrics.gauge('typingUsers', this.presence.snapshotAll().typingUsers);
    response.to(room).exceptSender().emit('typing:update', {
      room,
      user: this.chat.serializer.user(request.user),
      typing: false,
    });
    return { accepted: true, room };
  }

  async read(request, response) {
    const result = await this.chat.markRead(
      request.payload || {},
      request.user,
      this.roomFromContext(request),
    );
    response.to(result.room).exceptSender().emit('read:update', result);
    return { accepted: true, ...result };
  }

  async socketError(request) {
    request.socket?.emit?.('chat:error', {
      error: this.chat.serializer.error(request.payload, this.chat.production),
    });
  }

  async disconnected(request) {
    const updates = await this.chat.disconnected(request.socket, request.user);

    for (const update of updates) {
      if (update.lastPresence) {
        request.socket?.to?.(update.room)?.emit?.('user:disconnected', {
          room: update.room,
          user: update.user,
          memberCount: update.memberCount,
        });
      }
      request.socket?.to?.(update.room)?.emit?.('presence:update', {
        room: update.room,
        members: update.presence,
        memberCount: update.memberCount,
      });
    }

    this.logger?.info?.('[Chat] WebSocket disconnected.', {
      socketId: request.socket?.id || null,
      userId: request.user?.id || null,
      rooms: updates.map((entry) => entry.room),
    });
  }
}

function resolveConfig(app) {
  try {
    const config = app?.resolve?.('config');
    return config?.get?.('chat') || config?.chat || {};
  } catch {
    return {};
  }
}

function resolveHealth(app) {
  let routes = null;
  let chat = null;

  try {
    const value = app?.resolve?.('routes.health');
    routes = typeof value === 'function' ? value() : value || null;
  } catch {}

  try {
    const value = app?.resolve?.('chat.health');
    chat = typeof value === 'function' ? value() : value || null;
  } catch {}

  return { routes, chat };
}
