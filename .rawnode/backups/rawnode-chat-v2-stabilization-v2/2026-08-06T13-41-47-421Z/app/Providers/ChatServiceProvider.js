'use strict';

import ChatRepository from '#app-ws/Repositories/ChatRepository.js';
import ChatPresenceService from '#app-ws/Services/ChatPresenceService.js';
import ChatProtocolSerializer from '#app-ws/Services/ChatProtocolSerializer.js';
import ChatMetrics from '#app-ws/Services/ChatMetrics.js';
import ChatService from '#app-ws/Services/ChatService.js';

export default class ChatServiceProvider {
  static dependencies = ['app'];
  static after = Object.freeze([
    'ConfigServiceProvider',
    'MongoServiceProvider',
    'WebSocketServiceProvider',
  ]);
  static before = Object.freeze([
    'RouteServerServiceProvider',
    'UnifiedServerServiceProvider',
  ]);
  static priority = 82;

  constructor(app) {
    this.app = app;
    this.booted = false;
  }

  register() {
    const app = this.app;

    singleton(app, 'chat.metrics', () => new ChatMetrics({
      maximumSamples: 512,
    }));

    singleton(app, 'chat.serializer', () => new ChatProtocolSerializer());

    singleton(app, 'chat.repository', () => new ChatRepository());

    singleton(app, 'chat.presence', () => {
      const config = chatConfig(app);
      return new ChatPresenceService({
        maximumRooms: config.rooms?.maximumRooms,
        maximumUsersPerRoom: config.rooms?.maximumUsersPerRoom,
        maximumSockets: config.presence?.maximumSockets,
        typingTimeoutMs: config.presence?.typingTimeoutMs,
      });
    });

    singleton(app, 'chat.service', () => {
      const config = chatConfig(app);
      return new ChatService({
        repository: resolve(app, 'chat.repository'),
        presence: resolve(app, 'chat.presence'),
        serializer: resolve(app, 'chat.serializer'),
        metrics: resolve(app, 'chat.metrics'),
        logger: resolve(app, 'logger', console),
        events: resolve(app, 'events', null),
        production: config.production === true,
        allowGuestRoomCreation: config.rooms?.allowGuestCreation !== false,
        messageMaximumBytes: config.messages?.maximumBytes,
        authorizeRoom: resolve(app, 'chat.authorizeRoom', null),
      });
    });

    singleton(app, 'chat.health', () => () => this.health());
    singleton(app, 'chat.diagnostics', () => () => this.diagnostics());

    if (typeof app.chat !== 'function') app.chat = () => resolve(app, 'chat.service');
    if (typeof app.chatHealth !== 'function') app.chatHealth = () => this.health();
  }

  async boot() {
    const config = chatConfig(this.app);
    if (config.enabled === false) return;

    try {
      await resolve(this.app, 'chat.service').boot();
      this.booted = true;
      resolve(this.app, 'logger', console)?.info?.('[ChatServiceProvider] Chat services are ready.', {
        namespace: config.websocket?.namespace || '/chat',
        path: config.websocket?.path || '/realtime',
      });
    } catch (error) {
      resolve(this.app, 'logger', console)?.error?.('[ChatServiceProvider] Chat boot failed.', {
        code: error?.code || null,
        message: error?.message || String(error),
      });
      if (config.required === true) throw error;
    }
  }

  health() {
    const presence = resolve(this.app, 'chat.presence', null)?.snapshotAll?.() || null;
    const metrics = resolve(this.app, 'chat.metrics', null)?.snapshot?.() || null;
    return {
      ok: this.booted,
      ready: this.booted,
      presence,
      metrics,
      at: Date.now(),
    };
  }

  diagnostics() {
    const config = chatConfig(this.app);
    return {
      ...this.health(),
      config: {
        enabled: config.enabled !== false,
        required: config.required === true,
        websocket: { ...config.websocket },
        rooms: {
          default: config.rooms?.default,
          maximumRooms: config.rooms?.maximumRooms,
          maximumUsersPerRoom: config.rooms?.maximumUsersPerRoom,
        },
        messages: {
          maximumBytes: config.messages?.maximumBytes,
          historyLimit: config.messages?.historyLimit,
        },
      },
    };
  }

  async teardown() {
    resolve(this.app, 'chat.presence', null)?.close?.();
    this.booted = false;
  }
}

function chatConfig(app) {
  try {
    const config = resolve(app, 'config', null);
    return config?.get?.('chat') || config?.chat || {};
  } catch {
    return {};
  }
}

function resolve(app, key, fallback = undefined) {
  try {
    const value = app?.resolve?.(key) ?? app?.container?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function singleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  throw new TypeError(`Application cannot bind singleton '${key}'.`);
}
