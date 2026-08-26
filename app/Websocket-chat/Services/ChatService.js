'use strict';
// app/Websocket/Services/ChatService.js
import { performance } from 'node:perf_hooks';
import {
  boundedInteger,
  normalizeCursor,
  normalizeIdempotencyKey,
  normalizeMessageText,
  normalizePublicId,
  normalizeRoomDescription,
  normalizeRoomName,
  normalizeRoomSlug,
} from '../Support/ChatInput.js';
import { chatError, isChatError } from '../Support/ChatError.js';

export default class ChatService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.presence = options.presence;
    this.serializer = options.serializer;
    this.metrics = options.metrics;
    this.logger = options.logger || console;
    this.events = options.events || null;
    this.delivery = options.delivery || null;
    this.audit = options.audit || null;
    this.flightRecorder = options.flightRecorder || null;
    this.production = options.production === true;
    this.allowGuestRoomCreation = options.allowGuestRoomCreation !== false;
    this.authorizeRoom = typeof options.authorizeRoom === 'function'
      ? options.authorizeRoom
      : defaultRoomAuthorization;
    this.messageMaximumBytes = Math.max(128, Number(options.messageMaximumBytes) || 5_000);
  }

  async boot() {
    return await this._database('ensure-general-room', () => this.repository.ensureGeneralRoom());
  }



    async listRooms(
    input,
    user,
  ) {
    const rooms =
      await this._database(
        'list-rooms',
        () => {
          return this.repository
            .listRooms({
              search:
                input?.search,

              limit:
                boundedInteger(
                  input?.limit,
                  50,
                  1,
                  100,
                ),
            });
        },
      );

    /*
     * Apply the same policy used by requireRoom(). A room that cannot be
     * joined must not be presented as a clickable room.
     */
    const authorizedRooms =
      [];

    for (
      const room
      of rooms
    ) {
      const allowed =
        await this.authorizeRoom(
          user,
          room,
          'list',
        );

      if (allowed) {
        authorizedRooms.push(
          room,
        );
      }
    }

    const unread =
      user?.id
        ? await this._database(
            'unread-counts',
            () => {
              return this.repository
                .unreadCounts(
                  authorizedRooms,
                  user.id,
                );
            },
          )
        : Object.create(null);

    return authorizedRooms.map(
      (room) => {
        const slug =
          room.get?.(
            'slug',
          ) ||
          room.slug;

        return this.serializer.room(
          room,
          {
            memberCount:
              this.presence
                .memberCount(
                  slug,
                ),

            unreadCount:
              unread[slug] ||
              0,
          },
        );
      },
    );
  }

  async createRoom(input, user) {
    if (user?.guest && !this.allowGuestRoomCreation) {
      throw chatError('Guest users cannot create rooms.', 'CHAT_ROOM_FORBIDDEN', { status: 403 });
    }
    const name = normalizeRoomName(input?.name);
    const slug = normalizeRoomSlug(input?.slug || name);
    const description = normalizeRoomDescription(input?.description);
    const room = await this._database('create-room', () => this.repository.createRoom({
      name,
      slug,
      description,
      visibility: 'public',
      userId: user.id,
    }));
    this.metrics?.increment('roomsCreated');
    this._event('chat:room:created', { room: slug, userId: user.id });
    await this.audit?.record?.('chat.room.created', { actor: user, room: slug, subjectType: 'chat_room', subjectId: slug });
    return this.serializer.room(room, { memberCount: 0, unreadCount: 0 });
  }

  async requireRoom(value, user, action = 'join', cachedRoom = null) {
    const slug = normalizeRoomSlug(value);
    const room = cachedRoom && String(cachedRoom.get?.('slug') || cachedRoom.slug) === slug
      ? cachedRoom
      : await this._database('find-room', () => this.repository.findRoom(slug, { includeDisabled: true }));
    if (!room) throw chatError('Chat room not found.', 'CHAT_ROOM_NOT_FOUND', { status: 404 });
    if (room.get('status') !== 'active') throw chatError('This chat room is disabled.', 'CHAT_ROOM_DISABLED', { status: 410 });
    if (!await this.authorizeRoom(user, room, action)) {
      throw chatError('You are not allowed to access this chat room.', 'CHAT_ROOM_FORBIDDEN', { status: 403 });
    }
    return room;
  }

  async join(input, user, socket, cachedRoom = null) {
    const room = await this.requireRoom(input?.room || input?.slug || 'general', user, 'join', cachedRoom);
    const slug = room.get('slug');
    await socket.join?.(slug);
    await this._database('join-membership', () => this.repository.joinMembership(slug, user));
    const presence = await this.presence.join(slug, user, socket.id, socket);
    // const history = await this.history({ room: slug, limit: input?.historyLimit || 50 }, user);
        const history =
      await this.history(
        {
          room:
            slug,

          limit:
            input?.historyLimit ||
            50,
        },
        user,
        room,
      );
    this.metrics?.increment('roomJoins');
    this._syncGauges();
    this._event('chat:room:joined', { room: slug, userId: user.id, socketId: socket.id });
    return {
      room: this.serializer.room(room, { memberCount: presence.memberCount, unreadCount: 0 }),
      user: this.serializer.user(user),
      presence: this.serializer.presence(presence.snapshot),
      history,
      firstPresence: presence.firstPresence,
    };
  }

  // async leave(input, user, socket) {
  //   const slug = normalizeRoomSlug(input?.room || input?.slug);
  //   await socket.leave?.(slug);
  //   await this._database('leave-membership', () => this.repository.leaveMembership(slug, user.id));
  //   const presence = this.presence.leave(slug, user.id, socket.id);
  //   this.metrics?.increment('roomLeaves');
  //   this._syncGauges();
  //   this._event('chat:room:left', { room: slug, userId: user.id, socketId: socket.id });
  //   return {
  //     room: slug,
  //     user: this.serializer.user(user),
  //     memberCount: presence.memberCount,
  //     presence: this.serializer.presence(presence.snapshot),
  //     lastPresence: presence.lastPresence,
  //   };
  // }

    async leave(
    input,
    user,
    socket,
  ) {
    const slug =
      normalizeRoomSlug(
        input?.room ||
        input?.slug,
      );

    await socket.leave?.(
      slug,
    );

    const presence =
      await this.presence.leave(
        slug,
        user.id,
        socket.id,
        socket,
      );

    /*
     * A user can have several sockets or browser tabs in one room. Persist
     * left_at only when the final socket has left.
     */
    if (presence.lastPresence) {
      await this._database(
        'leave-membership',
        () => {
          return this.repository
            .leaveMembership(
              slug,
              user.id,
            );
        },
      );
    }

    this.metrics?.increment(
      'roomLeaves',
    );

    this._syncGauges();

    this._event(
      'chat:room:left',
      {
        room:
          slug,

        userId:
          user.id,

        socketId:
          socket.id,

        lastPresence:
          presence.lastPresence,
      },
    );

    return {
      room:
        slug,

      user:
        this.serializer.user(
          user,
        ),

      memberCount:
        presence.memberCount,

      presence:
        this.serializer.presence(
          presence.snapshot,
        ),

      lastPresence:
        presence.lastPresence,
    };
  }

  async history(input, user, cachedRoom = null) {
    const room = await this.requireRoom(input?.room || 'general', user, 'history', cachedRoom);
    const result = await this._database('message-history', () => this.repository.history({
      roomSlug: room.get('slug'),
      cursor: normalizeCursor(input?.cursor),
      limit: boundedInteger(input?.limit, 50, 1, 100),
    }));
    return this.serializer.history(result);
  }

  async send(input, user, cachedRoom = null) {
    const room = await this.requireRoom(input?.room || 'general', user, 'send', cachedRoom);
    const text = normalizeMessageText(input?.text, this.messageMaximumBytes);
    const idempotencyKey = normalizeIdempotencyKey(input?.idempotencyKey || input?.idempotency_key);
    const clientTempId = input?.clientTempId
      ? normalizePublicId(input.clientTempId, 'temporary identifier')
      : null;

    const attributes = {
      roomSlug: room.get('slug'),
      senderId: user.id,
      senderName: user.displayName,
      text,
      clientTempId,
      idempotencyKey,
    };
    const result = await this._database(
      'create-message',
      () => this.delivery?.enabled
        ? this.delivery.persistMessage(attributes)
        : this.repository.createMessage(attributes),
    );

    if (result.duplicate) this.metrics?.increment('duplicateIdempotencyHits');
    else this.metrics?.increment('messagesAccepted');
    this._event('chat:message:accepted', {
      messageId: result.message.get?.('id') || result.message.id,
      room: room.get('slug'),
      userId: user.id,
      duplicate: result.duplicate,
    });
    const serialized = this.serializer.message(result.message);
    await this.audit?.record?.('chat.message.accepted', {
      actor: user,
      room: room.get('slug'),
      subjectType: 'chat_message',
      subjectId: serialized.id,
      metadata: { duplicate: result.duplicate, sequence: result.sequence || serialized.sequence || null },
    });
    return {
      message: serialized,
      duplicate: result.duplicate,
      idempotencyKey,
      clientTempId,
      sequence: result.sequence || serialized.sequence || null,
      outboxId: result.outboxId || null,
      deliveryState: result.deliveryState || (result.duplicate ? 'delivered' : 'pending'),
    };
  }

  async edit(input, user) {
    const messageId = normalizePublicId(input?.messageId || input?.id, 'message identifier');
    const text = normalizeMessageText(input?.text, this.messageMaximumBytes);
    const message = await this._database('edit-message', () => this.repository.editMessage(messageId, user.id, text));
    this.metrics?.increment('messagesEdited');
    this._event('chat:message:edited', { messageId, room: message.get('room_slug'), userId: user.id });
    await this.audit?.record?.('chat.message.edited', { actor: user, room: message.get('room_slug'), subjectType: 'chat_message', subjectId: messageId });
    return this.serializer.message(message);
  }

  async remove(input, user) {
    const messageId = normalizePublicId(input?.messageId || input?.id, 'message identifier');
    const message = await this._database('delete-message', () => this.repository.deleteMessage(messageId, user.id));
    this.metrics?.increment('messagesDeleted');
    this._event('chat:message:deleted', { messageId, room: message.get('room_slug'), userId: user.id });
    await this.audit?.record?.('chat.message.deleted', { actor: user, room: message.get('room_slug'), subjectType: 'chat_message', subjectId: messageId });
    return this.serializer.message(message);
  }

  async markRead(input, user, cachedRoom = null) {
    const room = await this.requireRoom(input?.room, user, 'read', cachedRoom);
    const messageId = input?.messageId ? normalizePublicId(input.messageId, 'message identifier') : null;
    await this._database('mark-read', () => this.repository.markRead(room.get('slug'), user, messageId));
    this.metrics?.increment('readUpdates');
    return { room: room.get('slug'), messageId, userId: user.id, readAt: new Date().toISOString() };
  }

  async disconnected(socket, user) {
    const updates = await this.presence.disconnect(socket.id, user?.id || null, socket);
    for (const update of updates) {
      if (update.lastPresence && update.userId) {
        await this._database('disconnect-membership', () => this.repository.leaveMembership(update.room, update.userId));
      }
    }
    this.metrics?.increment('disconnections');
    this._syncGauges();
    return updates.map((update) => ({
      ...update,
      user: this.serializer.user({ id: update.userId, displayName: user?.displayName || 'Guest', role: user?.role || 'member', guest: user?.guest === true }),
      presence: this.serializer.presence(update.snapshot),
    }));
  }

  async _database(operation, callback) {
    const startedAt = performance.now();
    try {
      return await callback();
    } catch (error) {
      if (isChatError(error)) throw error;
      this.metrics?.error(error);
      this.flightRecorder?.record?.('database.error', { operation, code: error?.code || null, message: error?.message || String(error) });
      this.logger?.error?.('[Chat] Database operation failed.', {
        operation,
        code: error?.code || null,
        message: error?.message || String(error),
      });
      throw chatError('Chat storage is temporarily unavailable.', 'CHAT_STORAGE_UNAVAILABLE', {
        status: 503,
        retryable: true,
        expose: true,
        cause: error,
      });
    } finally {
      this.metrics?.endDatabase(startedAt);
    }
  }

  _event(name, payload) {
    this.flightRecorder?.record?.(name, payload);
    try {
      if (typeof this.events?.dispatch === 'function') this.events.dispatch(name, payload);
      else this.events?.emit?.(name, payload);
    } catch (error) {
      this.logger?.warn?.('[Chat] Observability event failed.', { name, code: error?.code || null });
    }
  }

  _syncGauges() {
    const snapshot = this.presence.snapshotAll();
    this.metrics?.gauge('activeSockets', snapshot.activeSockets);
    this.metrics?.gauge('activeRooms', snapshot.rooms);
    this.metrics?.gauge('typingUsers', snapshot.typingUsers);
  }
}

async function defaultRoomAuthorization(_user, room) {
  return room?.get?.('visibility') !== 'private';
}
