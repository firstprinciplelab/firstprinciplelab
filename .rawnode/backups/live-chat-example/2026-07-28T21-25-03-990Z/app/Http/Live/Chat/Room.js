'use strict';

import crypto from 'node:crypto';

import { LiveComponent } from '#live';
import {
  LiveChatValidationError,
  SlidingWindowRateLimiter,
  clampInt,
  createChatMessageDocument,
  normalizeChatRoom,
  normalizeClientId,
  normalizeDisplayName,
  normalizeMessageBody,
  normalizeMessageId,
  serializeChatMessage,
} from '#app/Support/LiveChat.js';

const limiter = new SlidingWindowRateLimiter({
  limit: 12,
  windowMs: 10_000,
  maxKeys: 10_000,
});

function safeResolve(app, key, fallback = null) {
  try {
    const value = app?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function configValue(app) {
  const config = safeResolve(app, 'config');
  try {
    return config?.get?.('livechat') || {};
  } catch {
    return {};
  }
}

function duplicateKey(error) {
  return Number(error?.code) === 11000 || /duplicate key/i.test(String(error?.message || ''));
}

export default class Room extends LiveComponent {
  static key = 'chat.room';
  static view = 'live.chat.room';

  static actions = [
    'refresh',
    'sendMessage',
    'deleteMessage',
  ];

  static shouldPersist = false;
  static shouldBroadcast = true;
  static broadcastRoom = null;
  static broadcastFields = ['messages', 'total', 'loadedAt'];

  constructor(ctx = {}) {
    super(ctx);
    this._skipBroadcast = false;
  }

  getBroadcastRoom(defaultRoom = null) {
    if (this._skipBroadcast) return null;
    return super.getBroadcastRoom(defaultRoom);
  }

  settings() {
    const config = configValue(this.app);
    return {
      collection: String(config.collection || process.env.LIVE_CHAT_COLLECTION || 'live_chat_messages'),
      defaultRoom: String(config.defaultRoom || process.env.LIVE_CHAT_ROOM || 'public.chat.general'),
      pageSize: clampInt(config.pageSize ?? process.env.LIVE_CHAT_PAGE_SIZE, 10, 250, 100),
      maxMessageLength: clampInt(
        config.maxMessageLength ?? process.env.LIVE_CHAT_MAX_MESSAGE_LENGTH,
        1,
        10_000,
        1000,
      ),
      maxDisplayNameLength: clampInt(
        config.maxDisplayNameLength ?? process.env.LIVE_CHAT_MAX_DISPLAY_NAME_LENGTH,
        2,
        120,
        40,
      ),
      rateLimit: {
        limit: clampInt(
          config.rateLimit?.limit ?? process.env.LIVE_CHAT_RATE_LIMIT,
          1,
          1000,
          12,
        ),
        windowMs: clampInt(
          config.rateLimit?.windowMs ?? process.env.LIVE_CHAT_RATE_WINDOW_MS,
          100,
          86_400_000,
          10_000,
        ),
      },
      retentionDays: clampInt(
        config.retentionDays ?? process.env.LIVE_CHAT_RETENTION_DAYS,
        0,
        3650,
        0,
      ),
      allowGuestDelete: config.allowGuestDelete !== false
        && String(process.env.LIVE_CHAT_ALLOW_GUEST_DELETE || 'true').toLowerCase() !== 'false',
    };
  }

  messagesCollection() {
    const settings = this.settings();

    if (typeof this.app?.collection === 'function') {
      return this.app.collection(settings.collection);
    }

    const factory = safeResolve(this.app, 'mongo.collection');
    if (typeof factory === 'function') return factory(settings.collection);

    const mongo = safeResolve(this.app, 'mongo') || safeResolve(this.app, 'rawmongo');
    if (mongo && typeof mongo.collection === 'function') return mongo.collection(settings.collection);

    const db = safeResolve(this.app, 'db') || safeResolve(this.app, 'mongo.db');
    if (db && typeof db.collection === 'function') return db.collection(settings.collection);

    throw new Error('RawMongo is not available. Register MongoServiceProvider before LiveServiceProvider.');
  }

  async mount(props = {}) {
    const settings = this.settings();
    const room = normalizeChatRoom(props.room || this.room || settings.defaultRoom, settings.defaultRoom);

    this.room = room;

    await super.mount({
      room,
      title: String(props.title || 'RawNode Live Chat'),
      messages: [],
      total: 0,
      limit: clampInt(props.limit, 10, 250, settings.pageSize),
      maxMessageLength: settings.maxMessageLength,
      loadedAt: null,
      lastCreatedId: null,
      lastDeletedId: null,
      error: null,
    });

    this.state.room = room;
    await this.loadMessages();
  }

  async refresh() {
    this._skipBroadcast = false;
    this.state.error = null;
    await this.loadMessages();
  }

  async sendMessage(bodyInput, displayNameInput, clientIdInput, messageIdInput = null) {
    this._skipBroadcast = false;
    this.state.error = null;
    this.state.lastCreatedId = null;

    try {
      const settings = this.settings();
      const room = normalizeChatRoom(this.state.room || this.room || settings.defaultRoom, settings.defaultRoom);
      const body = normalizeMessageBody(bodyInput, settings.maxMessageLength);
      const displayName = normalizeDisplayName(displayNameInput, settings.maxDisplayNameLength);
      const clientId = normalizeClientId(clientIdInput);
      const messageId = normalizeMessageId(messageIdInput || crypto.randomUUID());

      const rate = limiter.hit(`${room}:${clientId}`, settings.rateLimit);
      if (!rate.ok) {
        const seconds = Math.max(1, Math.ceil(rate.retryAfterMs / 1000));
        throw new LiveChatValidationError(`You are sending messages too quickly. Try again in ${seconds}s.`, {
          code: 'LIVE_CHAT_RATE_LIMITED',
          status: 429,
        });
      }

      const collection = this.messagesCollection();
      const existing = await collection.findOne({ id: messageId, room });

      if (!existing) {
        const document = createChatMessageDocument({
          id: messageId,
          room,
          body,
          displayName,
          clientId,
          retentionDays: settings.retentionDays,
        });

        try {
          await collection.insertOne(document);
        } catch (error) {
          if (!duplicateKey(error)) throw error;
        }
      }

      this.state.lastCreatedId = messageId;
      await this.loadMessages();
      return { ok: true, messageId };
    } catch (error) {
      this._skipBroadcast = true;
      this.state.error = error instanceof LiveChatValidationError
        ? error.message
        : 'The message could not be sent. Please try again.';

      this.logger?.warn?.('[LiveChat] sendMessage failed', {
        code: error?.code || null,
        message: error?.message || String(error),
      });

      await this.loadMessages({ preserveError: true });
      return { ok: false, error: this.state.error };
    }
  }

  async deleteMessage(messageIdInput, clientIdInput) {
    this._skipBroadcast = false;
    this.state.error = null;
    this.state.lastDeletedId = null;

    try {
      const settings = this.settings();
      if (!settings.allowGuestDelete) {
        throw new LiveChatValidationError('Message deletion is disabled for this demo.', {
          code: 'LIVE_CHAT_DELETE_DISABLED',
          status: 403,
        });
      }

      const room = normalizeChatRoom(this.state.room || this.room || settings.defaultRoom, settings.defaultRoom);
      const messageId = normalizeMessageId(messageIdInput);
      const clientId = normalizeClientId(clientIdInput);
      const collection = this.messagesCollection();
      const message = await collection.findOne({
        id: messageId,
        room,
        deleted_at: null,
      });

      if (!message) {
        await this.loadMessages();
        return { ok: true, missing: true };
      }

      if (String(message.sender_client_id || '') !== clientId) {
        throw new LiveChatValidationError('You can only delete messages created in this browser session.', {
          code: 'LIVE_CHAT_DELETE_FORBIDDEN',
          status: 403,
        });
      }

      const now = new Date();
      await collection.updateOne(
        { id: messageId, room, sender_client_id: clientId, deleted_at: null },
        {
          $set: {
            body: '',
            deleted_at: now,
            updated_at: now,
          },
        },
      );

      this.state.lastDeletedId = messageId;
      await this.loadMessages();
      return { ok: true, messageId };
    } catch (error) {
      this._skipBroadcast = true;
      this.state.error = error instanceof LiveChatValidationError
        ? error.message
        : 'The message could not be deleted.';

      this.logger?.warn?.('[LiveChat] deleteMessage failed', {
        code: error?.code || null,
        message: error?.message || String(error),
      });

      await this.loadMessages({ preserveError: true });
      return { ok: false, error: this.state.error };
    }
  }

  async loadMessages(options = {}) {
    const settings = this.settings();
    const room = normalizeChatRoom(this.state.room || this.room || settings.defaultRoom, settings.defaultRoom);
    const limit = clampInt(this.state.limit, 10, 250, settings.pageSize);
    const collection = this.messagesCollection();

    const documents = await collection
      .find({ room, deleted_at: null })
      .sort({ created_at: -1 })
      .limit(limit)
      .toArray();

    const messages = documents.reverse().map(serializeChatMessage);
    const total = await collection.countDocuments({ room, deleted_at: null });

    this.state.room = room;
    this.state.messages = messages;
    this.state.total = Number(total || 0);
    this.state.limit = limit;
    this.state.maxMessageLength = settings.maxMessageLength;
    this.state.loadedAt = new Date().toISOString();

    if (!options.preserveError) this.state.error = null;
  }
}
