'use strict';

import ChatRepository from '#app-ws/Repositories/ChatRepository.js';
import ChatPresenceService from '#app-ws/Services/ChatPresenceService.js';
import ChatProtocolSerializer from '#app-ws/Services/ChatProtocolSerializer.js';
import ChatMetrics from '#app-ws/Services/ChatMetrics.js';
import ChatConsistencyService from '#app-ws/Services/ChatConsistencyService.js';
import ChatService from '#app-ws/Services/ChatService.js';

const STATES = Object.freeze({
  NEW: 'new',
  DISABLED: 'disabled',
  REGISTERED: 'registered',
  BOOTING: 'booting',
  READY: 'ready',
  DEGRADED: 'degraded',
  FAILED: 'failed',
  STOPPING: 'stopping',
  STOPPED: 'stopped',
});

export default class ChatServiceProvider {
  static dependencies = ['app'];

  static after = Object.freeze([
    'ConfigServiceProvider',
    'MongoServiceProvider',
    'WebSocketServiceProvider',
  ]);

  static before = Object.freeze([
    'rawnode.routes.server',
    'RouteServerServiceProvider',
    'UnifiedServerServiceProvider',
  ]);

  static priority = 82;

  constructor(app) {
    this.app = app;
    this.booted = false;
    this.state = STATES.NEW;
    this.lastError = null;
    this.startedAt = Date.now();
    this.bootedAt = null;
    this.stoppedAt = null;
    this._bootPromise = null;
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

    singleton(app, 'chat.consistency', () => {
      const config = chatConfig(app);
      return new ChatConsistencyService({
        repository: resolve(app, 'chat.repository'),
        metrics: resolve(app, 'chat.metrics'),
        logger: resolve(app, 'logger', console),
        enabled: config.consistency?.enabled !== false,
        maximumPendingRooms: config.consistency?.maximumPendingRooms,
        flushDelayMs: config.consistency?.flushDelayMs,
        concurrency: config.consistency?.concurrency,
        maximumAttempts: config.consistency?.maximumAttempts,
      });
    });

    singleton(app, 'chat.service', () => {
      const config = chatConfig(app);
      return new ChatService({
        repository: resolve(app, 'chat.repository'),
        presence: resolve(app, 'chat.presence'),
        serializer: resolve(app, 'chat.serializer'),
        metrics: resolve(app, 'chat.metrics'),
        consistency: resolve(app, 'chat.consistency'),
        logger: resolve(app, 'logger', console),
        events: resolve(app, 'events', null),
        production: config.production === true,
        defaultRoom: config.rooms?.default,
        allowGuestRoomCreation: config.rooms?.allowGuestCreation !== false,
        messageMaximumBytes: config.messages?.maximumBytes,
        authorizeRoom: resolve(app, 'chat.authorizeRoom', null),
      });
    });

    singleton(app, 'chat.health', () => () => this.health());
    singleton(app, 'chat.readiness', () => () => this.readiness());
    singleton(app, 'chat.diagnostics', () => () => this.diagnostics());

    if (typeof app.chat !== 'function') app.chat = () => resolve(app, 'chat.service');
    if (typeof app.chatHealth !== 'function') app.chatHealth = () => this.health();

    this.state = STATES.REGISTERED;
  }

  async boot() {
    if (this._bootPromise) return await this._bootPromise;
    this._bootPromise = this._boot();
    try {
      return await this._bootPromise;
    } finally {
      this._bootPromise = null;
    }
  }

  async _boot() {
    const config = chatConfig(this.app);
    if (config.enabled === false) {
      this.state = STATES.DISABLED;
      this.booted = false;
      return this.health();
    }

    this.state = STATES.BOOTING;
    this.lastError = null;

    try {
      await resolve(this.app, 'chat.service').boot();
      this.booted = true;
      this.bootedAt = Date.now();
      this.state = STATES.READY;
      resolve(this.app, 'chat.metrics', null)?.increment?.('protocolReady');

      resolve(this.app, 'logger', console)?.info?.(
        '[ChatServiceProvider] Chat v2 services are ready.',
        {
          protocolVersion: config.protocol?.version || 2,
          namespace: config.websocket?.namespace || '/chat',
          path: config.websocket?.path || '/realtime',
          defaultRoom: config.rooms?.default || 'general',
        },
      );
      return this.health();
    } catch (error) {
      this.booted = false;
      this.lastError = safeError(error);
      this.state = config.required === true ? STATES.FAILED : STATES.DEGRADED;
      resolve(this.app, 'chat.metrics', null)?.increment?.('bootFailures');

      resolve(this.app, 'logger', console)?.error?.(
        '[ChatServiceProvider] Chat v2 boot failed.',
        this.lastError,
      );

      if (config.required === true) throw error;
      return this.health();
    }
  }

  readiness() {
    const config = chatConfig(this.app);
    return {
      ok: this.state === STATES.READY || this.state === STATES.DISABLED,
      ready: this.state === STATES.READY,
      enabled: config.enabled !== false,
      required: config.required === true,
      state: this.state,
      storageReady: this.booted,
      lastError: this.lastError ? { ...this.lastError } : null,
      at: Date.now(),
    };
  }

  health() {
    const config = chatConfig(this.app);
    const presence = resolve(this.app, 'chat.presence', null)?.snapshotAll?.() || null;
    const consistency = resolve(this.app, 'chat.consistency', null)?.snapshot?.() || null;
    const metrics = resolve(this.app, 'chat.metrics', null)?.snapshot?.() || null;

    return {
      ok: this.state === STATES.READY || this.state === STATES.DISABLED,
      ready: this.state === STATES.READY,
      enabled: config.enabled !== false,
      required: config.required === true,
      state: this.state,
      storageReady: this.booted,
      protocolVersion: config.protocol?.version || 2,
      startedAt: this.startedAt,
      bootedAt: this.bootedAt,
      stoppedAt: this.stoppedAt,
      lastError: this.lastError ? { ...this.lastError } : null,
      presence,
      consistency,
      metrics,
      at: Date.now(),
    };
  }

  diagnostics() {
    const config = chatConfig(this.app);
    return {
      ...this.health(),
      config: {
        path: config.path || '/chat',
        protocol: { ...config.protocol },
        websocket: { ...config.websocket },
        rooms: {
          default: config.rooms?.default,
          maximumRooms: config.rooms?.maximumRooms,
          maximumUsersPerRoom: config.rooms?.maximumUsersPerRoom,
        },
        messages: {
          maximumBytes: config.messages?.maximumBytes,
          historyLimit: config.messages?.historyLimit,
          historyMaximum: config.messages?.historyMaximum,
        },
        browserQueue: { ...config.browserQueue },
      },
    };
  }

  async teardown() {
    if (this.state === STATES.STOPPED || this.state === STATES.STOPPING) return;
    this.state = STATES.STOPPING;

    await resolve(this.app, 'chat.consistency', null)?.close?.();
    resolve(this.app, 'chat.presence', null)?.close?.();

    this.booted = false;
    this.stoppedAt = Date.now();
    this.state = STATES.STOPPED;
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

function safeError(error) {
  if (!error) return null;
  return {
    name: error.name || 'Error',
    code: error.code || null,
    status: Number(error.status) || null,
    message: error.message || String(error),
    retryable: error.retryable === true,
    at: Date.now(),
  };
}
