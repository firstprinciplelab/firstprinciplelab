'use strict';

import ChatRepository from '#app-ws/Repositories/ChatRepository.js';
import ChatPresenceService from '#app-ws/Services/ChatPresenceService.js';
import ChatConsistencyService from '#app-ws/Services/ChatConsistencyService.js';
import ChatProtocolSerializer from '#app-ws/Services/ChatProtocolSerializer.js';
import ChatMetrics from '#app-ws/Services/ChatMetrics.js';
import ChatService from '#app-ws/Services/ChatService.js';
import ChatProtocolManifest from '../Chat/Protocol/ChatProtocolManifest.js';
import ChatPresenceCoordinator from '../Chat/Presence/ChatPresenceCoordinator.js';
import ChatPresenceTopology from '../Chat/Presence/ChatPresenceTopology.js';
import ChatDeliveryService from '../Chat/Delivery/ChatDeliveryService.js';
import ChatOutboxPublisher from '../Chat/Delivery/ChatOutboxPublisher.js';
import ChatConnectionTicket from '../Chat/Security/ChatConnectionTicket.js';
import ChatSessionRevalidator from '../Chat/Security/ChatSessionRevalidator.js';
import ChatAuditService from '../Chat/Audit/ChatAuditService.js';
import ChatFlightRecorder from '../Chat/Observability/ChatFlightRecorder.js';
import ChatSloRegistry from '../Chat/Observability/ChatSloRegistry.js';
import { registerChatCommands } from '../Chat/Console/registerChatCommands.js';

const STATES = Object.freeze({
  NEW: 'new', REGISTERED: 'registered', BOOTING: 'booting', READY: 'ready',
  DEGRADED: 'degraded', FAILED: 'failed', DISABLED: 'disabled', STOPPING: 'stopping', STOPPED: 'stopped',
});

export default class ChatServiceProvider {
  static dependencies = ['app'];
  static after = Object.freeze(['ConfigServiceProvider', 'MongoServiceProvider', 'WebSocketServiceProvider']);
  static before = Object.freeze(['RouteServerServiceProvider', 'UnifiedServerServiceProvider']);
  static priority = 82;

  constructor(app) {
    this.app = app;
    this.state = STATES.NEW;
    this.booted = false;
    this.lastError = null;
    this.protocolVerification = null;
    this._protocolTimer = null;
  }

  register() {
    const app = this.app;
    this.state = STATES.REGISTERED;

    singleton(app, 'chat.metrics', () => new ChatMetrics({ maximumSamples: 2_048 }));
    singleton(app, 'chat.serializer', () => new ChatProtocolSerializer());
    singleton(app, 'chat.repository', () => new ChatRepository());
    singleton(app, 'chat.consistency', () => {
      const config = chatConfig(app);
      const consistency = new ChatConsistencyService({
        repository: resolve(app, 'chat.repository'),
        metrics: resolve(app, 'chat.metrics'),
        logger: resolve(app, 'logger', console),
        enabled: config.consistency?.enabled !== false,
        maximumPendingRooms: config.consistency?.maximumPendingRooms,
        flushDelayMs: config.consistency?.flushDelayMs,
        concurrency: config.consistency?.concurrency,
        maximumAttempts: config.consistency?.maximumAttempts,
      });
      resolve(app, 'chat.repository').setConsistency?.(consistency);
      return consistency;
    });
    singleton(app, 'chat.flightRecorder', () => {
      const config = chatConfig(app);
      return new ChatFlightRecorder({
        enabled: config.diagnostics?.flightRecorder !== false,
        maximumEntries: config.diagnostics?.maximumFlightEntries,
      });
    });
    singleton(app, 'chat.audit', () => {
      const config = chatConfig(app);
      return new ChatAuditService({
        enabled: config.audit?.enabled === true,
        required: config.audit?.required === true,
        key: config.audit?.key,
        retentionMs: config.audit?.retentionMs,
        logger: resolve(app, 'logger', console),
      });
    });
    singleton(app, 'chat.protocol', () => {
      const config = chatConfig(app);
      return new ChatProtocolManifest({
        routeManager: resolve(app, 'routes.manager', null),
        strict: config.protocol?.strict === true,
      });
    });
    singleton(app, 'chat.connectionTicket', () => {
      const config = chatConfig(app);
      return new ChatConnectionTicket({
        enabled: config.security?.ticket?.enabled === true,
        required: config.security?.ticket?.required === true,
        secret: config.security?.ticket?.secret,
        ttlMs: config.security?.ticket?.ttlMs,
        namespace: config.websocket?.namespace || '/chat',
      });
    });
    singleton(app, 'chat.sessionRevalidator', () => {
      const config = chatConfig(app);
      return new ChatSessionRevalidator({
        app,
        enabled: config.security?.sessionRevalidation?.enabled === true,
        required: config.security?.sessionRevalidation?.required === true,
        intervalMs: config.security?.sessionRevalidation?.intervalMs,
        metrics: resolve(app, 'chat.metrics'),
      });
    });
    singleton(app, 'chat.presence.local', () => {
      const config = chatConfig(app);
      return new ChatPresenceService({
        maximumRooms: config.rooms?.maximumRooms,
        maximumUsersPerRoom: config.rooms?.maximumUsersPerRoom,
        maximumSockets: config.presence?.maximumSockets,
        typingTimeoutMs: config.presence?.typingTimeoutMs,
      });
    });
    singleton(app, 'chat.presence', () => {
      const config = chatConfig(app);
      const distributed = config.presence?.distributed === true ? resolve(app, 'ws.presence', null) : null;
      return new ChatPresenceCoordinator({
        local: resolve(app, 'chat.presence.local'),
        distributed,
        namespace: config.websocket?.namespace || '/chat',
        logger: resolve(app, 'logger', console),
        required: config.presence?.required === true,
      });
    });
    singleton(app, 'chat.topology', () => new ChatPresenceTopology({ app, presence: resolve(app, 'chat.presence') }));
    singleton(app, 'chat.delivery', () => {
      const config = chatConfig(app);
      return new ChatDeliveryService({
        repository: resolve(app, 'chat.repository'),
        serializer: resolve(app, 'chat.serializer'),
        metrics: resolve(app, 'chat.metrics'),
        logger: resolve(app, 'logger', console),
        enabled: config.delivery?.enabled === true,
        required: config.delivery?.required === true,
        outboxRetentionMs: config.delivery?.retentionMs,
      });
    });
    singleton(app, 'chat.outbox.publisher', () => {
      const config = chatConfig(app);
      return new ChatOutboxPublisher({
        ws: resolve(app, 'ws', null),
        delivery: resolve(app, 'chat.delivery'),
        metrics: resolve(app, 'chat.metrics'),
        logger: resolve(app, 'logger', console),
        enabled: config.delivery?.enabled === true,
        required: config.delivery?.required === true,
        intervalMs: config.delivery?.publisherIntervalMs,
        batchSize: config.delivery?.batchSize,
        leaseMs: config.delivery?.leaseMs,
        maximumAttempts: config.delivery?.maximumAttempts,
      });
    });
    singleton(app, 'chat.slo', () => {
      const config = chatConfig(app);
      return new ChatSloRegistry({ metrics: resolve(app, 'chat.metrics'), ...config.slo });
    });
    singleton(app, 'chat.service', () => {
      const config = chatConfig(app);
      resolve(app, 'chat.consistency');
      return new ChatService({
        repository: resolve(app, 'chat.repository'),
        presence: resolve(app, 'chat.presence'),
        serializer: resolve(app, 'chat.serializer'),
        metrics: resolve(app, 'chat.metrics'),
        logger: resolve(app, 'logger', console),
        events: resolve(app, 'events', null),
        delivery: resolve(app, 'chat.delivery'),
        audit: resolve(app, 'chat.audit'),
        flightRecorder: resolve(app, 'chat.flightRecorder'),
        production: config.production === true,
        allowGuestRoomCreation: config.rooms?.allowGuestCreation !== false,
        messageMaximumBytes: config.messages?.maximumBytes,
        authorizeRoom: resolve(app, 'chat.authorizeRoom', null),
      });
    });

    singleton(app, 'chat.health', () => () => this.health());
    singleton(app, 'chat.readiness', () => () => this.readiness());
    singleton(app, 'chat.diagnostics', () => () => this.diagnostics());
    singleton(app, 'chat.prometheus', () => (prefix) => resolve(app, 'chat.metrics').prometheus(prefix));
    singleton(app, 'chat.manifest', () => () => resolve(app, 'chat.protocol').manifest());
    singleton(app, 'chat.showcase', () => () => this.showcase());
    registerChatCommands(app);

    if (typeof app.chat !== 'function') app.chat = () => resolve(app, 'chat.service');
    if (typeof app.chatHealth !== 'function') app.chatHealth = () => this.health();
  }

  async boot() {
    const config = chatConfig(this.app);
    if (config.enabled === false) {
      this.state = STATES.DISABLED;
      return this.health();
    }
    this.state = STATES.BOOTING;
    try {
      const presence = resolve(this.app, 'chat.presence');
      if (config.presence?.required === true && presence?.distributedEnabled !== true) {
        const error = new Error('Distributed Chat presence is required but RawNode WebSocket Redis presence is unavailable.');
        error.code = 'CHAT_DISTRIBUTED_PRESENCE_REQUIRED';
        throw error;
      }
      await resolve(this.app, 'chat.service').boot();
      resolve(this.app, 'chat.outbox.publisher').start();
      this.booted = true;
      this.state = STATES.READY;
      this._scheduleProtocolVerification();
      resolve(this.app, 'logger', console)?.info?.('[ChatServiceProvider] RawNode Chat Enterprise Foundation is ready.', {
        profile: config.profile,
        namespace: config.websocket?.namespace || '/chat',
        path: config.websocket?.path || '/realtime',
        durableDelivery: config.delivery?.enabled === true,
        distributedPresence: presence?.distributedEnabled === true,
      });
      return this.health();
    } catch (error) {
      this.lastError = normalizeError(error);
      this.state = config.required === true ? STATES.FAILED : STATES.DEGRADED;
      resolve(this.app, 'logger', console)?.error?.('[ChatServiceProvider] Chat Enterprise boot failed.', this.lastError);
      if (config.required === true) throw error;
      return this.health();
    }
  }

  health() {
    const config = chatConfig(this.app);
    const delivery = resolve(this.app, 'chat.delivery', null)?.snapshot?.() || null;
    const publisher = resolve(this.app, 'chat.outbox.publisher', null)?.snapshot?.() || null;
    const presence = resolve(this.app, 'chat.presence', null)?.snapshotAll?.() || null;
    const protocol = resolve(this.app, 'chat.protocol', null)?.lastVerification || null;
    const ready = this.state === STATES.READY && (!config.delivery?.required || delivery?.enabled === true) && (!config.presence?.required || presence?.distributed === true) && protocol?.ok !== false;
    return Object.freeze({
      ok: this.state !== STATES.FAILED,
      ready,
      enabled: config.enabled !== false,
      state: this.state,
      profile: config.profile,
      storageReady: this.booted,
      protocol,
      delivery,
      publisher,
      presence,
      lastError: this.lastError,
      at: Date.now(),
    });
  }

  readiness() {
    const health = this.health();
    return Object.freeze({ ok: health.ready, ready: health.ready, state: health.state, lastError: health.lastError, at: health.at });
  }

  diagnostics() {
    const config = chatConfig(this.app);
    const publisher = resolve(this.app, 'chat.outbox.publisher', null)?.snapshot?.() || null;
    return Object.freeze({
      ...this.health(),
      manifest: resolve(this.app, 'chat.protocol', null)?.manifest?.() || null,
      topology: resolve(this.app, 'chat.topology', null)?.snapshot?.() || null,
      metrics: resolve(this.app, 'chat.metrics', null)?.snapshot?.() || null,
      slo: resolve(this.app, 'chat.slo', null)?.evaluate?.({ deliveryBacklog: publisher?.stats?.claimed - publisher?.stats?.delivered || 0 }) || null,
      audit: resolve(this.app, 'chat.audit', null)?.snapshot?.() || null,
      security: {
        ticket: resolve(this.app, 'chat.connectionTicket', null)?.snapshot?.() || null,
        sessionRevalidation: resolve(this.app, 'chat.sessionRevalidator', null)?.snapshot?.() || null,
      },
      consistency: resolve(this.app, 'chat.consistency', null)?.snapshot?.() || null,
      flightRecorder: resolve(this.app, 'chat.flightRecorder', null)?.snapshot?.() || null,
      config: {
        profile: config.profile,
        websocket: { ...config.websocket },
        delivery: { enabled: config.delivery?.enabled, required: config.delivery?.required },
        presence: { distributed: config.presence?.distributed, required: config.presence?.required },
        browser: { ...config.browser },
      },
    });
  }

  showcase() {
    const diagnostics = this.diagnostics();
    return Object.freeze({
      product: 'RawNode Chat Enterprise Foundation',
      architecture: 'RawNode Dual-Graph Protocol MVC',
      health: { ok: diagnostics.ok, ready: diagnostics.ready, state: diagnostics.state },
      protocol: diagnostics.manifest,
      topology: diagnostics.topology,
      slo: diagnostics.slo,
      metrics: diagnostics.metrics,
      at: Date.now(),
    });
  }

  async teardown() {
    this.state = STATES.STOPPING;
    clearTimeout(this._protocolTimer);
    await resolve(this.app, 'chat.outbox.publisher', null)?.close?.();
    await resolve(this.app, 'chat.consistency', null)?.close?.();
    resolve(this.app, 'chat.presence', null)?.close?.();
    this.booted = false;
    this.state = STATES.STOPPED;
  }

  _scheduleProtocolVerification() {
    clearTimeout(this._protocolTimer);
    this._protocolTimer = setTimeout(() => {
      try {
        this.protocolVerification = resolve(this.app, 'chat.protocol').verify();
        if (this.protocolVerification?.ok === false) resolve(this.app, 'chat.metrics')?.increment?.('protocolMismatches');
      } catch (error) {
        this.protocolVerification = { ok: false, error: normalizeError(error), at: Date.now() };
        this.lastError = normalizeError(error);
        this.state = STATES.DEGRADED;
      }
    }, 0);
    this._protocolTimer.unref?.();
  }
}

function chatConfig(app) {
  try { const config = resolve(app, 'config', null); return config?.get?.('chat') || config?.chat || {}; } catch { return {}; }
}
function resolve(app, key, fallback = undefined) {
  try { const value = app?.resolve?.(key) ?? app?.container?.resolve?.(key); return value === undefined ? fallback : value; } catch { return fallback; }
}
function singleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  throw new TypeError(`Application cannot bind singleton '${key}'.`);
}
function normalizeError(error) {
  return { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error), retryable: error?.retryable === true, at: Date.now() };
}
