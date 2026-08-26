'use strict';

import { RawSocketClient } from '#ws';
import clientRoutes from '../routes/ws.js';
import serverManifest from '../generated/ws-routes.js';
import { persistRoom, websocketEndpoint } from '../config.js';

export default class ChatSocketService {
  constructor(options = {}) {
    this.config = options.config;
    this.identity = options.identity;
    this.store = options.store;
    this.queue = options.queue;
    this.notifications = options.notifications;
    this.gapDetector = options.gapDetector || null;
    this.destroyed = false;
    this.activeRoom = null;
    this.typing = false;
    this.typingTimer = null;
    this.identityReconnectPending = false;
    this.runtime = {
      store: this.store,
      service: this,
      notifications: this.notifications,
      config: this.config,
      gapDetector: this.gapDetector,
    };

    const endpoint = websocketEndpoint(this.config.websocketPath);
    this.socket = new RawSocketClient(endpoint, {
      autoConnect: false,
      namespace: this.config.namespace,
      query: {
        clientId: this.identity.clientId,
        displayName: this.identity.displayName,
        ...(this.config.connectionTicket
          ? { ticket: this.config.connectionTicket }
          : {}),
      },
      reconnection: true,
      reconnectionAttempts: 12,
      reconnectionDelay: 250,
      reconnectionDelayMax: 8_000,
      randomizationFactor: 0.35,
      ackTimeout: 10_000,
      offlineQueue: this.config.browser?.durableOutbox !== true,
      maxQueueMessages: 1_000,
      maxQueueBytes: 2 * 1024 * 1024,
      maxBufferedAmount: 4 * 1024 * 1024,
      debug: !this.config.production,
    });

    this.socket.useRoutes(clientRoutes, {
      manifest: serverManifest,
      app: this.runtime,
      required: true,
      production: this.config.production,
      strictManifest: true,
      /* Chat verifies its own namespace-scoped fingerprint in chat:ready. */
      strictFingerprint: false,
      enforceNamespace: true,
      timeoutMs: 10_000,
      middlewareTimeoutMs: 5_000,
      maxPayloadBytes: 128 * 1024,
    });

    this._bindTransportDiagnostics(endpoint);
  }

  connect() {
    if (this.destroyed) return;
    this.store.setConnection('connecting', {
      endpoint: this.socket.url,
      path: this.config.websocketPath,
      namespace: this.config.namespace,
      routeHealth: this.socket.routeHealth(),
    });
    this.socket.connect();
  }

 

    async handleReady(
    payload,
  ) {
    const serverFingerprint = payload?.protocol?.fingerprint || null;
    const expectedFingerprint = this.config.protocol?.fingerprint || null;
    if (
      this.config.protocol?.strictFingerprint === true &&
      serverFingerprint &&
      expectedFingerprint &&
      serverFingerprint !== expectedFingerprint
    ) {
      const error = createError(
        'CHAT_PROTOCOL_MISMATCH',
        'The browser and server Chat protocol fingerprints differ.',
        { serverFingerprint, expectedFingerprint },
      );
      this.store.pushError(error);
      throw error;
    }

    this.store.setUser(
      payload.user ||
      this.store.currentUser(),
    );

    this.store.setRooms(
      payload.rooms ||
      this.config.initialRooms ||
      [],
    );

    /*
     * The protocol is ready, but the room has not yet been acknowledged.
     */
    this.store.setConnection(
      'connecting',
      {
        protocolReady: true,

        socketId:
          payload.socketId ||
          this.socket.id ||
          null,

        routeHealth:
          this.socket.routeHealth(),
      },
    );

    const desired =
      this.store.activeRoom() ||
      this.config.defaultRoom ||
      'general';

    try {
      /*
       * ValidateChatRoom's mustBePresent check becomes true only after this
       * command adds the current socket to ChatPresenceService.
       */
      await this.joinRoom(
        desired,
        {
          restore: true,
        },
      );

      this.store.setConnection(
        'online',
        {
          protocolReady: true,
          roomReady: true,

          socketId:
            payload.socketId ||
            this.socket.id ||
            null,

          routeHealth:
            this.socket.routeHealth(),
        },
      );

      await this.retryPending();
    } catch (error) {
      this.store.setConnection(
        'failed',
        {
          protocolReady: true,
          roomReady: false,

          lastErrorCode:
            error?.code ||
            null,

          lastError:
            error?.message ||
            String(error),
        },
      );

      this.store.pushError(
        error,
      );

      throw error;
    }
  }
  async refreshRooms(search = '') {
    const response = await this.request('ws.chat.room.list', { search, limit: 100 });
    this.store.setRooms(response.rooms || []);
    return response.rooms || [];
  }

  async createRoom(input) {
    const response = await this.request('ws.chat.room.create', input);
    if (response.room) this.store.upsertRoom(response.room);
    await this.joinRoom(response.room.slug);
    return response.room;
  }

  

    async joinRoom(
    room,
    options = {},
  ) {
    const slug =
      String(
        room ||
        this.config.defaultRoom ||
        'general',
      );

    const previousRoom =
      this.activeRoom;

    /*
     * Validate and join the target first. A rejected target must never remove
     * the user from the currently working room.
     */
    const response =
      await this.request(
        'ws.chat.room.join',
        {
          room:
            slug,

          historyLimit:
            this.config.historyLimit,
        },
      );

    /*
     * The required acknowledgement proves the server accepted membership.
     * Only now may this room become the active browser room.
     */
    this.activeRoom =
      slug;

    persistRoom(
      slug,
    );

    this.store.setActiveRoom(
      slug,
    );

    if (response.room) {
      this.store.upsertRoom(
        response.room,
      );
    }

    this.store.setPresence(
      slug,
      response.presence ||
      [],
    );

    if (response.history) {
      this.store.replaceHistory(
        slug,
        response.history.messages ||
        [],
        {
          nextCursor:
            response.history
              .nextCursor,

          hasMore:
            response.history
              .hasMore,
        },
      );
      this.gapDetector?.seed?.(slug, response.history.messages || []);
    }

    /*
     * Leave the previous room only after the target room has committed.
     */
    if (
      previousRoom &&
      previousRoom !== slug &&
      !options.restore
    ) {
      try {
        await this.request(
          'ws.chat.room.leave',
          {
            room:
              previousRoom,
          },
        );
      } catch (error) {
        /*
         * The target join is already successful, so do not roll the UI back.
         * Record the cleanup failure for diagnostics and retry/reconciliation.
         */
        this.store.pushError(
          error,
        );

        this.store.patchDiagnostics({
          lastRoomLeaveError: {
            room:
              previousRoom,

            code:
              error?.code ||
              null,

            message:
              error?.message ||
              String(error),

            at:
              Date.now(),
          },
        });
      }
    }

    await this.markRead(
      lastMessageId(
        this.store
          .messagesByRoom()
          .get(slug),
      ),
    ).catch(() => {});

    return response;
  }

  async leaveRoom(room) {
    if (!room) return null;
    const response = await this.request('ws.chat.room.leave', { room });
    if (this.activeRoom === room) this.activeRoom = null;
    return response;
  }

  async loadOlderHistory() {
    const room = this.store.activeRoom();
    if (!room || this.store.historyLoading()) return;
    const page = this.store.paginationCursors().get(room) || {};
    if (page.hasMore === false) return;
    this.store.historyLoading.set(true);
    try {
      const response = await this.request('ws.chat.message.history', {
        room,
        cursor: page.cursor || null,
        limit: this.config.historyLimit,
      });
      this.store.prependHistory(room, response.messages || [], {
        nextCursor: response.nextCursor,
        hasMore: response.hasMore,
      });
    } finally {
      this.store.historyLoading.set(false);
    }
  }

  async sendMessage(text) {
    const room = this.store.activeRoom();
    if (!room) throw createError('CHAT_ROOM_REQUIRED', 'Select a room before sending a message.');
    const record = this.queue.create(room, text, this.store.currentUser());
    return await this._sendRecord(record);
  }

  async retryPending() {
    if (!this.socket.connected) return;
    for (const record of this.queue.pending()) {
      if (record.status === 'acknowledged') continue;
      await this._sendRecord(record).catch(() => {});
    }
  }

  async retryMessage(idempotencyKey) {
    const record = this.store.pendingMessages().get(idempotencyKey);
    if (!record) return null;
    return await this._sendRecord(record);
  }

  async editMessage(messageId, text) {
    return await this.request('ws.chat.message.edit', { messageId, text });
  }

  async deleteMessage(messageId) {
    return await this.request('ws.chat.message.delete', { messageId });
  }

 

    typingStart() {
    const room =
      this.store.activeRoom();

    if (
      !room ||
      this.typing ||
      this.store.connection() !==
        'online' ||
      !this.socket.connected
    ) {
      return;
    }

    this.typing = true;

    void this.socket
      .route(
        'ws.chat.typing.start',
      )
      .emit({
        room,
      });

    clearTimeout(
      this.typingTimer,
    );

    this.typingTimer =
      setTimeout(
        () => {
          this.typingStop();
        },
        3_500,
      );
  }

  typingStop() {
    const room =
      this.store.activeRoom();

    clearTimeout(
      this.typingTimer,
    );

    this.typingTimer = null;

    if (!this.typing) {
      return;
    }

    this.typing = false;

    if (
      !room ||
      this.store.connection() !==
        'online' ||
      !this.socket.connected
    ) {
      return;
    }

    try {
      this.socket
        .route(
          'ws.chat.typing.stop',
        )
        .emit({
          room,
        });
    } catch {}
  }

  async markRead(messageId = null) {
    const room = this.store.activeRoom();
    if (!room || !this.socket.connected) return null;
    const response = await this.request('ws.chat.room.read', { room, messageId });
    this.store.setUnread(room, 0);
    return response;
  }

  async recoverGap(diagnostic) {
    const room = diagnostic?.room;
    if (!room || !this.socket.connected) return null;
    const response = await this.request('ws.chat.message.history', {
      room,
      cursor: null,
      limit: Math.min(100, this.config.historyLimit || 50),
    });
    const messages = response.messages || [];
    this.store.replaceHistory(room, messages, {
      append: true,
      nextCursor: response.nextCursor,
      hasMore: response.hasMore,
    });
    this.gapDetector?.seed?.(room, messages);
    const maximum = messages.reduce((value, message) => Math.max(value, Number(message?.sequence) || 0), 0);
    this.gapDetector?.resolve?.(room, maximum || null);
    this.store.patchDiagnostics({ lastSequenceGap: null, lastGapRecoveryAt: Date.now() });
    return response;
  }

  updateIdentity(identity) {
    this.identity = identity;
    this.socket.options.query = {
      ...(this.socket.options.query || {}),
      clientId: identity.clientId,
      displayName: identity.displayName,
    };

    if (this.destroyed || this.identityReconnectPending) return;

    const hadTransport = Boolean(this.socket.ws);
    if (!hadTransport) {
      this.socket.disconnect(1000, 'identity updated');
      this.connect();
      return;
    }

    /*
     * RawSocketClient emits `close` only after its previous transport has
     * cleared internal state. Waiting for that event prevents the old socket's
     * close callback from nulling a newly-created connection.
     */
    this.identityReconnectPending = true;
    this.socket.once('close', () => {
      this.identityReconnectPending = false;
      if (!this.destroyed) this.connect();
    });
    this.socket.disconnect(1000, 'identity updated');
  }

  async request(name, payload, options = {}) {
    const started = performance.now();
    try {
      const response = await this.socket.route(name).request(payload, options);
      this.store.incrementDiagnostic('acknowledgements');
      this.store.patchDiagnostics({ lastRoundTripMs: Math.round(performance.now() - started) });
      return response;
    } catch (error) {
      this.store.pushError(error);
      throw error;
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    clearTimeout(this.typingTimer);
    this.typingTimer = null;
    this.identityReconnectPending = false;
    this.socket.unuseRoutes();
    this.socket.destroy();
  }

  async _sendRecord(input) {
    const record = this.queue.begin(input);
    this.store.incrementDiagnostic('messagesSent');
    try {
      const acknowledgement = await this.request('ws.chat.message.send', {
        room: record.room,
        text: record.text,
        clientTempId: record.clientTempId,
        idempotencyKey: record.idempotencyKey,
      });
      this.queue.acknowledge(record, acknowledgement);
      return acknowledgement;
    } catch (error) {
      this.queue.fail(record, error);
      this.notifications.show(error.message || 'Message delivery failed.', { level: 'error' });
      throw error;
    }
  }

  _bindTransportDiagnostics(endpoint) {
    this.store.patchDiagnostics({
      profile: this.config.profile,
      endpoint,
      path: this.config.websocketPath,
      namespace: this.config.namespace,
      protocolVersion: this.config.protocol?.version || null,
      protocolFingerprint: this.config.protocol?.fingerprint || null,
    });
    this.socket.on('reconnect_attempt', (attempt) => {
      this.store.setConnection('reconnecting', { reconnectAttempt: attempt });
    });
    this.socket.on('reconnect', (attempt) => {
      this.store.patchDiagnostics({ reconnectAttempt: attempt });
    });
    this.socket.on('reconnect_failed', () => this.store.setConnection('failed'));
    this.socket.on('disconnect', () => {
      if (!this.destroyed) this.store.setConnection(this.socket.active ? 'reconnecting' : 'offline');
    });
    this.socket.on('routes:mismatch', (diagnostic) => {
      this.store.pushError(createError('CHAT_ROUTE_MANIFEST_MISMATCH', 'The browser and server WebSocket route manifests differ.', diagnostic));
    });
  }
}

function lastMessageId(messages = []) {
  return messages.length ? messages[messages.length - 1]?.id || null : null;
}

function createError(code, message, details = null) {
  return Object.assign(new Error(message), { code, details });
}
