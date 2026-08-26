'use strict';

import { RawSocketClient } from '#ws';
import clientRoutes from '../routes/ws.js';
import serverManifest from '../generated/ws-routes.js';
import {
  persistRoom,
  websocketEndpoint,
} from '../config.js';

export default class ChatSocketService {
  constructor(options = {}) {
    this.config = options.config;
    this.identity = options.identity;
    this.preferredRoom = options.preferredRoom || this.config.defaultRoom || 'general';
    this.store = options.store;
    this.queue = options.queue;
    this.notifications = options.notifications;
    this.destroyed = false;
    this.activeRoom = null;
    this.typing = false;
    this.typingTimer = null;
    this.readyTimer = null;
    this.retryTimer = null;
    this.retrying = null;
    this.identityReconnectPending = false;
    this.runtime = {
      store: this.store,
      service: this,
      notifications: this.notifications,
      config: this.config,
    };

    const endpoint = websocketEndpoint(this.config.websocketPath);
    const query = {
      clientId: this.identity.clientId,
      displayName: this.identity.displayName,
    };
    if (this.config.token) query.token = this.config.token;

    this.socket = new RawSocketClient(endpoint, {
      autoConnect: false,
      namespace: this.config.namespace,
      query,
      reconnection: true,
      reconnectionAttempts: 12,
      reconnectionDelay: 250,
      reconnectionDelayMax: 8_000,
      randomizationFactor: 0.35,
      ackTimeout: 10_000,

      // Chat v2 uses its durable, idempotent application outbox. Keeping the
      // transport queue disabled avoids two independent retry owners.
      offlineQueue: false,
      maxBufferedAmount: 4 * 1024 * 1024,
      debug: !this.config.production,
    });

    this.socket.useRoutes(clientRoutes, {
      manifest: serverManifest,
      app: this.runtime,
      required: true,
      production: this.config.production,
      strictManifest: true,
      strictFingerprint: false,
      enforceNamespace: true,
      timeoutMs: 10_000,
      middlewareTimeoutMs: 5_000,
      maxPayloadBytes: 128 * 1024,
    });

    this._bindTransportDiagnostics(endpoint);
  }

  connect() {
    if (this.destroyed || this.socket.connected || this.socket.connecting) return;
    this.store.setConnection('connecting', {
      transportState: 'connecting',
      endpoint: this.socket.url,
      path: this.config.websocketPath,
      namespace: this.config.namespace,
      routeHealth: this.socket.routeHealth(),
    });
    this.socket.connect();
  }

  handleTransportOpen() {
    if (this.destroyed) return;
    this.store.setProtocolReady(false);
    this.store.setRoomReady(false);
    this.store.setConnection('connecting', {
      transportState: 'open',
      socketId: this.socket.id || null,
      closeCode: null,
      closeReason: null,
    });
    this._startReadyDeadline();
  }

  async handleReady(payload) {
    this._clearReadyDeadline();

    const protocolVersion = Number(payload.protocolVersion || 1);
    if (protocolVersion !== Number(this.config.protocolVersion)) {
      throw createError(
        'CHAT_PROTOCOL_VERSION_MISMATCH',
        `Browser chat protocol v${this.config.protocolVersion} cannot use server protocol v${protocolVersion}.`,
        { retryable: false },
      );
    }

    this.store.setUser(payload.user || this.store.currentUser());
    this.store.setServerHealth(payload.chatHealth || {
      ready: true,
      storageReady: true,
      state: 'ready',
    });
    this.store.setProtocolReady(true, {
      protocolVersion,
      socketId: payload.socketId || this.socket.id || null,
      routeHealth: this.socket.routeHealth(),
    });

    try {
      const rooms = await this.refreshRooms();
      const desired = chooseRoom(
        this.preferredRoom,
        payload.defaultRoom || this.config.defaultRoom,
        rooms,
      );
      await this.joinRoom(desired, { restore: true });
      this.store.setConnection('online', {
        transportState: 'open',
        protocolVersion,
        socketId: payload.socketId || this.socket.id || null,
      });
      await this.retryPending();
    } catch (error) {
      this.store.setRoomReady(false);
      this.store.setConnection('failed', {
        lastErrorCode: error?.code || 'CHAT_BOOTSTRAP_FAILED',
        lastError: error?.message || String(error),
      });
      this.store.pushError(error);
      throw error;
    }
  }

  async refreshRooms(search = '') {
    const response = await this.request('ws.chat.room.list', {
      search,
      limit: 100,
    });
    const rooms = response.rooms || [];
    this.store.setRooms(rooms);
    return rooms;
  }

  async createRoom(input) {
    this._assertOnline();
    const response = await this.request('ws.chat.room.create', input);
    if (response.room) this.store.upsertRoom(response.room);
    await this.joinRoom(response.room.slug);
    return response.room;
  }

  async joinRoom(room, options = {}) {
    const slug = String(room || this.config.defaultRoom || 'general');

    if (
      this.activeRoom === slug
      && this.store.activeRoom() === slug
      && this.store.roomReady()
    ) {
      return { joined: true, room: this.store.activeRoomRecord(), restored: true };
    }

    if (this.activeRoom && this.activeRoom !== slug && !options.restore) {
      await this.leaveRoom(this.activeRoom).catch(() => {});
    }

    this.store.setRoomReady(false);
    this.store.historyLoading.set(true);
    this.store.markHistoryLoaded(slug, false);

    try {
      const response = await this.request('ws.chat.room.join', {
        room: slug,
        historyLimit: this.config.historyLimit,
      });

      this.activeRoom = slug;
      this.preferredRoom = slug;
      persistRoom(slug);
      this.store.setPreferredRoom(slug);
      this.store.setActiveRoom(slug);

      if (response.room) this.store.upsertRoom(response.room);
      this.store.setPresence(slug, response.presence || []);

      if (response.history) {
        this.store.replaceHistory(slug, response.history.messages || [], {
          nextCursor: response.history.nextCursor,
          hasMore: response.history.hasMore,
        });
      } else {
        this.store.replaceHistory(slug, [], {
          nextCursor: null,
          hasMore: false,
        });
      }

      this.store.setRoomReady(true, { activeRoom: slug });
      await this.markRead(
        lastMessageId(this.store.messagesByRoom().get(slug)),
      ).catch(() => {});
      return response;
    } finally {
      this.store.historyLoading.set(false);
    }
  }

  async leaveRoom(room) {
    if (!room || !this.socket.connected || !this.store.protocolReady()) return null;
    const response = await this.request('ws.chat.room.leave', { room });
    if (this.activeRoom === room) {
      this.activeRoom = null;
      this.store.setActiveRoom(null);
      this.store.setRoomReady(false);
    }
    return response;
  }

  async loadOlderHistory() {
    const room = this.store.activeRoom();
    if (!room || this.store.historyLoading() || !this.store.roomReady()) return;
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
    const room = this.store.activeRoom() || this.store.preferredRoom();
    if (!room) {
      throw createError('CHAT_ROOM_REQUIRED', 'Select a room before sending a message.');
    }

    const record = this.queue.create(room, text, this.store.currentUser());
    if (!this.store.canSend()) {
      this._scheduleRetry();
      return { queued: true, record };
    }
    return await this._sendRecord(record);
  }

  async retryPending() {
    if (!this.store.canSend()) return { attempted: 0 };
    if (this.retrying) return await this.retrying;

    this.retrying = (async () => {
      let attempted = 0;
      for (const record of this.queue.pending({ ready: true })) {
        if (!this.store.canSend()) break;
        attempted++;
        await this._sendRecord(record).catch(() => {});
      }
      this._scheduleRetry();
      return { attempted };
    })().finally(() => {
      this.retrying = null;
    });

    return await this.retrying;
  }

  async retryMessage(idempotencyKey) {
    const record = this.queue.retry(idempotencyKey);
    if (!record) return null;
    if (!this.store.canSend()) return { queued: true, record };
    return await this._sendRecord(record);
  }

  async editMessage(messageId, text) {
    this._assertOnline();
    return await this.request('ws.chat.message.edit', { messageId, text });
  }

  async deleteMessage(messageId) {
    this._assertOnline();
    return await this.request('ws.chat.message.delete', { messageId });
  }

  typingStart() {
    const room = this.store.activeRoom();
    if (!room || !this.store.canSend() || this.typing) return;
    this.typing = true;
    void this.socket.route('ws.chat.typing.start').emit({ room });
    clearTimeout(this.typingTimer);
    this.typingTimer = setTimeout(() => this.typingStop(), 3_500);
  }

  typingStop() {
    const room = this.store.activeRoom();
    clearTimeout(this.typingTimer);
    this.typingTimer = null;
    if (!room || !this.typing) return;
    this.typing = false;
    try {
      this.socket.route('ws.chat.typing.stop').emit({ room });
    } catch {}
  }

  async markRead(messageId = null) {
    const room = this.store.activeRoom();
    if (!room || !this.store.canSend()) return null;
    const response = await this.request('ws.chat.room.read', { room, messageId });
    this.store.setUnread(room, 0);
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

    this.identityReconnectPending = true;
    this.socket.once('close', () => {
      this.identityReconnectPending = false;
      if (!this.destroyed) this.connect();
    });
    this.socket.disconnect(1000, 'identity updated');
  }

  async request(name, payload, options = {}) {
    if (!this.socket.connected) {
      throw createError('CHAT_TRANSPORT_OFFLINE', 'The WebSocket transport is offline.', {
        retryable: true,
      });
    }

    const started = performance.now();
    try {
      const response = await this.socket.route(name).request(payload, options);
      this.store.incrementDiagnostic('acknowledgements');
      this.store.patchDiagnostics({
        lastRoundTripMs: Math.round(performance.now() - started),
      });
      return response;
    } catch (error) {
      this.store.pushError(error);
      throw error;
    }
  }

  handleDisconnected(payload = null) {
    this._clearReadyDeadline();
    this.store.setProtocolReady(false);
    this.store.setRoomReady(false);
    const reconnecting = this.socket.active === true && !this.destroyed;
    this.store.setConnection(reconnecting ? 'reconnecting' : 'offline', {
      transportState: 'closed',
      socketId: null,
      disconnect: payload,
    });
  }

  handleTransportError(error) {
    const normalized = error instanceof Error
      ? error
      : Object.assign(
        new Error(error?.message || 'WebSocket connection failed.'),
        error || {},
      );
    this.store.pushError(normalized);
    this.store.patchDiagnostics({
      lastErrorCode: normalized.code || 'CHAT_TRANSPORT_ERROR',
      lastError: normalized.message,
    });
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    clearTimeout(this.typingTimer);
    clearTimeout(this.retryTimer);
    this._clearReadyDeadline();
    this.typingTimer = null;
    this.retryTimer = null;
    this.identityReconnectPending = false;
    this.socket.unuseRoutes();
    this.socket.destroy();
  }

  async _sendRecord(input) {
    if (!this.store.canSend()) {
      this._scheduleRetry();
      return { queued: true, record: input };
    }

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
      if (isRetryable(error) && record.attempts < this.config.browserQueue.maximumAttempts) {
        this.queue.defer(record, error);
        this._scheduleRetry();
        this.notifications.show(
          'Message queued for retry when the connection is ready.',
          { level: 'warning' },
        );
      } else {
        this.queue.fail(record, error);
        this.notifications.show(
          error.message || 'Message delivery failed.',
          { level: 'error' },
        );
      }
      throw error;
    }
  }

  _startReadyDeadline() {
    this._clearReadyDeadline();
    this.readyTimer = setTimeout(() => {
      const error = createError(
        'CHAT_PROTOCOL_READY_TIMEOUT',
        `RawNode Chat did not receive chat:ready within ${this.config.readyTimeoutMs}ms.`,
        { retryable: true },
      );
      this.store.setConnection('failed', {
        lastErrorCode: error.code,
        lastError: error.message,
      });
      this.store.pushError(error);
      this.notifications.show(error.message, { level: 'error' });
    }, this.config.readyTimeoutMs);
  }

  _clearReadyDeadline() {
    clearTimeout(this.readyTimer);
    this.readyTimer = null;
  }

  _scheduleRetry() {
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
    if (this.destroyed || !this.store.canSend()) return;

    const pending = this.queue.pending();
    if (!pending.length) return;
    const now = Date.now();
    const nextAt = Math.min(...pending.map((record) => Number(record.nextAttemptAt) || now));
    const delay = Math.max(25, nextAt - now);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.retryPending();
    }, delay);
  }

  _assertOnline() {
    if (!this.store.canSend()) {
      throw createError(
        'CHAT_NOT_READY',
        'Chat is not ready for this operation.',
        { retryable: true },
      );
    }
  }

  _bindTransportDiagnostics(endpoint) {
    this.store.patchDiagnostics({
      endpoint,
      path: this.config.websocketPath,
      namespace: this.config.namespace,
    });

    this.socket.on('reconnect_attempt', (attempt) => {
      this.store.setConnection('reconnecting', {
        transportState: 'connecting',
        reconnectAttempt: attempt,
      });
    });

    this.socket.on('reconnect', (attempt) => {
      this.store.patchDiagnostics({ reconnectAttempt: attempt });
    });

    this.socket.on('reconnect_failed', () => {
      this.store.setConnection('failed', {
        lastErrorCode: 'CHAT_RECONNECT_FAILED',
        lastError: 'RawNode Chat could not reconnect.',
      });
    });

    this.socket.on('close', (event) => {
      this.store.patchDiagnostics({
        closeCode: Number(event?.code) || null,
        closeReason: event?.reason || null,
      });
    });

    this.socket.on('routes:mismatch', (diagnostic) => {
      this.store.pushError(createError(
        'CHAT_ROUTE_MANIFEST_MISMATCH',
        'The browser and server WebSocket route manifests differ.',
        { details: diagnostic },
      ));
    });
  }
}

function chooseRoom(preferred, fallback, rooms) {
  const slugs = new Set((rooms || []).map((room) => room.slug));
  if (preferred && slugs.has(preferred)) return preferred;
  if (fallback && slugs.has(fallback)) return fallback;
  return rooms?.[0]?.slug || fallback || preferred || 'general';
}

function lastMessageId(messages = []) {
  return messages.length ? messages[messages.length - 1]?.id || null : null;
}

function isRetryable(error) {
  if (error?.retryable === true) return true;
  return new Set([
    'ACK_TIMEOUT',
    'SEND_FAILED',
    'CHAT_TRANSPORT_OFFLINE',
    'CHAT_STORAGE_UNAVAILABLE',
    'CLIENT_WS_ROUTE_TIMEOUT',
    'CLIENT_WS_ACK_REQUIRED',
  ]).has(String(error?.code || ''));
}

function createError(code, message, options = {}) {
  return Object.assign(new Error(message), {
    code,
    retryable: options.retryable === true,
    details: options.details || null,
  });
}
