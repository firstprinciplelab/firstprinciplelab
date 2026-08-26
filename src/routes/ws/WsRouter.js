'use strict';

import { EventEmitter } from 'node:events';
import { ProtocolRouteCollection } from '../core/ProtocolRouteCollection.js';
import { ProtocolRouteGroupStack } from '../core/ProtocolRouteGroup.js';
import WsRoute from './WsRoute.js';
import WsControllerDispatcher from './WsControllerDispatcher.js';
import {
  ProtocolRouteNotAttachedError,
  RouteConfigurationError,
} from '../core/errors/RouteError.js';
import { createWsClientManifest } from './WsClientManifest.js';
import { runtimeIdentity } from './WebSocketRouteRuntimeCoordinator.js';

/**
 * Protocol-native WebSocket application router.
 *
 * The router owns only route handlers attached to a supplied WebSocket engine.
 * It never creates, listens, closes, or otherwise owns the engine itself.
 */
export class WsRouter extends EventEmitter {
  constructor(options = {}) {
    super();

    this.options = options;
    this.routes = new ProtocolRouteCollection('ws', {
      duplicatePolicy: options.duplicatePolicy || 'error',
    });
    this.groups = new ProtocolRouteGroupStack({
      namespace: '/',
      separator: '',
    });
    this.globalMiddleware = [];
    this.dispatcher = new WsControllerDispatcher(options);

    this.runtime = null;
    this.attached = false;
    this.frozen = false;
    this.compiled = false;
    this.attachmentGeneration = 0;
    this.attachmentAttempts = 0;
    this.attachmentReplacements = 0;
    this.idempotentAttachments = 0;
    this.lastAttachment = null;
    this.lastAttachmentError = null;

    this._activeAttachment = null;
    this._attachmentHistory = [];
    this._historyLimit = boundedInteger(
      options.attachmentHistoryLimit,
      32,
      1,
      1_024,
    );

    this.setMaxListeners(0);
  }

  use(...middleware) {
    this._assertMutable();
    this.globalMiddleware.push(...middleware.flat());
    return this;
  }

  namespace(name, options, callback) {
    this._assertMutable();
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }

    const current = this.groups.current().options.namespace || '/';
    const namespace = resolveNamespace(current, name);
    return this.groups.run(
      { ...(options || {}), namespace },
      () => callback(this),
    );
  }

  group(options, callback) {
    this._assertMutable();
    return this.groups.run(options || {}, () => callback(this));
  }

  command(event, handler) {
    return this._register('event', event, handler);
  }

  event(event, handler) {
    return this.command(event, handler);
  }

  on(event, handler) {
    return this.command(event, handler);
  }

  outbound(event, options = {}) {
    const route = this._register('outbound', event, null);
    if (options.name) route.name(options.name);
    if (options.ack) route.ack(options.ack);
    if (options.maxPayloadBytes) route.maxPayload(options.maxPayloadBytes);
    if (options.timeoutMs) route.timeout(options.timeoutMs);
    if (options.meta) route.meta(options.meta);
    if (options.tags) route.tags(options.tags);
    return route;
  }

  publishes(event, options = {}) {
    return this.outbound(event, options);
  }

  connection(handler) {
    return this._register('connection', null, handler);
  }

  disconnect(handler) {
    return this._register('disconnect', null, handler);
  }

  socketError(handler) {
    return this._register('socket-error', null, handler);
  }

  namespaceError(handler) {
    return this._register('namespace-error', null, handler);
  }

  _register(kind, event, handler) {
    this._assertMutable();

    const group = this.groups.current().options;
    const route = new WsRoute(
      kind,
      group.namespace || '/',
      event,
      handler,
      {
        collection: this.routes,
        timeoutMs: group.timeoutMs,
        concurrency: group.concurrency,
        maxPayloadBytes: this.options.maxPayloadBytes,
      },
    );

    if (group.middleware.length) route.middleware(...group.middleware);
    if (group.name) route._groupNamePrefix = group.name;
    if (Object.keys(group.meta).length) route.meta(group.meta);
    if (group.tags.length) route.tags(group.tags);

    const originalName = route.name.bind(route);
    route.name = (value) => originalName(`${group.name || ''}${value}`);
    this.routes.add(route);
    return route;
  }

  compile() {
    if (this.compiled) return this;

    for (const route of this.routes.list()) {
      if (route.kind === 'outbound') continue;
      this.dispatcher.compile(route, this.globalMiddleware);
    }

    this.compiled = true;
    this.emit('compiled', {
      routes: this.routes.length,
      handlers: this.routes.list().filter((route) => route.kind !== 'outbound').length,
      at: Date.now(),
    });
    return this;
  }

  /**
   * Attach to an existing provider-owned runtime.
   *
   * Same-runtime calls are idempotent. Runtime replacement is transactional:
   * the new listener graph is staged first, then committed, and only afterward
   * are the old route-owned handlers removed.
   */
  attach(runtime, options = {}) {
    this.attachRuntime(runtime, options);
    return this;
  }

  attachRuntime(runtime, options = {}) {
    assertRuntime(runtime);
    this.compile();
    this.attachmentAttempts++;

    if (
      this.attached
      && this.runtime === runtime
      && this._activeAttachment?.runtime === runtime
    ) {
      this.idempotentAttachments++;
      this.lastAttachment = {
        ok: true,
        idempotent: true,
        runtimeIdentity: runtimeIdentity(runtime),
        generation: this.attachmentGeneration,
        routes: this.routes.length,
        at: Date.now(),
      };
      return this.lastAttachment;
    }

    const previous = this._activeAttachment;
    const record = this._createAttachmentRecord(runtime, options);

    try {
      const byNamespace = groupBy(
        this.routes.list(),
        (route) => route.namespaceValue,
      );

      for (const [name, routes] of byNamespace) {
        const namespace = runtime.of(name);
        this._attachNamespace(namespace, routes, record);
      }
    } catch (error) {
      this._disposeAttachment(record, { reason: 'stage-failed' });
      this.lastAttachmentError = compactError(error);
      this._recordAttachment('failed', {
        runtimeIdentity: record.runtimeIdentity,
        error: this.lastAttachmentError,
        at: Date.now(),
      });
      this.emit('attachFailed', error, {
        runtimeIdentity: record.runtimeIdentity,
      });
      throw error;
    }

    this._activeAttachment = record;
    this.runtime = runtime;
    this.attached = true;
    this.attachmentGeneration++;
    record.generation = this.attachmentGeneration;
    record.committedAt = Date.now();
    this.lastAttachmentError = null;

    if (previous && previous.runtime !== runtime) {
      this.attachmentReplacements++;
      this._disposeAttachment(previous, {
        reason: options.reason || 'runtime-replaced',
      });
    }

    this.lastAttachment = {
      ok: true,
      idempotent: false,
      replaced: !!previous && previous.runtime !== runtime,
      runtimeIdentity: record.runtimeIdentity,
      previousRuntimeIdentity: previous?.runtimeIdentity || null,
      generation: record.generation,
      namespaces: record.namespaces.size,
      routes: this.routes.length,
      at: record.committedAt,
    };

    this._recordAttachment('attached', this.lastAttachment);
    this.emit('attached', this.lastAttachment);
    if (this.lastAttachment.replaced) this.emit('replaced', this.lastAttachment);
    return this.lastAttachment;
  }

  _createAttachmentRecord(runtime, options) {
    return {
      runtime,
      runtimeIdentity: runtimeIdentity(runtime),
      options: safeMetadata(options),
      createdAt: Date.now(),
      committedAt: 0,
      generation: 0,
      namespaces: new Map(),
      sockets: new Map(),
      disposers: [],
      disposed: false,
    };
  }

  _attachNamespace(namespace, routes, record) {
    if (!namespace || typeof namespace.on !== 'function') {
      throw new ProtocolRouteNotAttachedError(
        'WebSocket namespace does not expose on(event, handler).',
        { protocol: 'ws' },
      );
    }

    const connectionRoute = routes.find((route) => route.kind === 'connection');
    const disconnectRoute = routes.find((route) => route.kind === 'disconnect');
    const socketErrorRoute = routes.find((route) => route.kind === 'socket-error');
    const namespaceErrorRoute = routes.find((route) => route.kind === 'namespace-error');
    const events = routes.filter((route) => route.kind === 'event');
    const exact = events.filter((route) => !route.eventPattern);
    const dynamic = events
      .filter((route) => route.eventPattern)
      .sort((a, b) => b.eventPattern.score - a.eventPattern.score);

    const onConnection = (socket) => {
      if (!socket || record.disposed || record.sockets.has(socket)) return;

      const binding = {
        socket,
        handlers: [],
        anyHandler: null,
        disconnectHandler: null,
        errorHandler: null,
        disposed: false,
      };
      record.sockets.set(socket, binding);

      if (connectionRoute) {
        void this._dispatch(connectionRoute, {
          socket,
          namespace,
          event: 'connection',
          payload: null,
        });
      }

      for (const route of exact) {
        const handler = (payload, ack) => {
          void this._dispatch(route, {
            socket,
            namespace,
            event: route.eventValue,
            payload,
            ack,
          });
        };
        socket.on(route.eventValue, handler);
        binding.handlers.push([route.eventValue, handler]);
      }

      if (dynamic.length && typeof socket.onAny === 'function') {
        binding.anyHandler = (event, payload, ack) => {
          for (const route of dynamic) {
            const params = route.eventPattern.match(event, route.constraints);
            if (!params) continue;
            void this._dispatch(route, {
              socket,
              namespace,
              event,
              payload,
              ack,
              params,
            });
            break;
          }
        };
        socket.onAny(binding.anyHandler);
      }

      binding.disconnectHandler = (code, reason) => {
        this._disposeSocketBinding(record, binding);
        if (disconnectRoute) {
          void this._dispatch(disconnectRoute, {
            socket,
            namespace,
            event: 'disconnect',
            payload: { code, reason },
          });
        }
      };
      socket.once?.('disconnect', binding.disconnectHandler);

      if (socketErrorRoute) {
        binding.errorHandler = (error) => {
          void this._dispatch(socketErrorRoute, {
            socket,
            namespace,
            event: 'error',
            payload: error,
          });
        };
        socket.on?.('error', binding.errorHandler);
      }
    };

    namespace.on('connection', onConnection);
    record.namespaces.set(namespace, {
      namespace,
      routes,
      onConnection,
      onError: null,
    });
    record.disposers.push(() => namespace.off?.('connection', onConnection));

    if (namespaceErrorRoute) {
      const onError = (error) => {
        void this._dispatch(namespaceErrorRoute, {
          socket: null,
          namespace,
          event: 'namespace:error',
          payload: error,
        });
      };
      namespace.on?.('error', onError);
      record.namespaces.get(namespace).onError = onError;
      record.disposers.push(() => namespace.off?.('error', onError));
    }
  }

  _disposeSocketBinding(record, binding) {
    if (!binding || binding.disposed) return;
    binding.disposed = true;
    const socket = binding.socket;

    for (const [event, handler] of binding.handlers.splice(0)) {
      try { socket.off?.(event, handler); } catch {}
    }
    if (binding.anyHandler) {
      try { socket.offAny?.(binding.anyHandler); } catch {}
    }
    if (binding.disconnectHandler) {
      try { socket.off?.('disconnect', binding.disconnectHandler); } catch {}
    }
    if (binding.errorHandler) {
      try { socket.off?.('error', binding.errorHandler); } catch {}
    }
    record.sockets.delete(socket);
  }

  async _dispatch(route, native) {
    try {
      return await this.dispatcher.dispatch(route, native);
    } catch (error) {
      this.emit('routeError', error, route, native);
      return false;
    }
  }

  detach(runtime = null, options = {}) {
    const record = this._activeAttachment;
    if (!record) {
      this.attached = false;
      this.runtime = null;
      return this;
    }
    if (runtime && record.runtime !== runtime) return this;

    this._disposeAttachment(record, {
      reason: options.reason || 'detach',
    });

    if (this._activeAttachment === record) {
      this._activeAttachment = null;
      this.attached = false;
      this.runtime = null;
    }

    this.emit('detached', {
      runtimeIdentity: record.runtimeIdentity,
      generation: record.generation,
      reason: options.reason || 'detach',
      at: Date.now(),
    });
    return this;
  }

  _disposeAttachment(record, options = {}) {
    if (!record || record.disposed) return;
    record.disposed = true;

    for (const binding of Array.from(record.sockets.values())) {
      this._disposeSocketBinding(record, binding);
    }

    for (const dispose of record.disposers.splice(0).reverse()) {
      try { dispose(); } catch {}
    }

    record.namespaces.clear();
    this._recordAttachment('detached', {
      runtimeIdentity: record.runtimeIdentity,
      generation: record.generation,
      reason: options.reason || 'detach',
      at: Date.now(),
    });
  }

  freeze() {
    this.compile();
    this.routes.seal();
    this.frozen = true;
    return this;
  }

  list() {
    return this.routes.manifest();
  }

  named(name) {
    return this.routes.named(name);
  }

  clientManifest(options = {}) {
    return createWsClientManifest(this.routes.list(), options);
  }

  clientFingerprint(options = {}) {
    return this.clientManifest(options).fingerprint;
  }

  health() {
    const routes = this.routes.list();
    const attached = this.attached
      && !!this.runtime
      && this._activeAttachment?.runtime === this.runtime
      && this._activeAttachment?.disposed !== true;

    return {
      ok: !this.options.required || attached,
      ready: attached,
      compiled: this.compiled,
      attached,
      standby: this.compiled && !attached,
      routes: routes.length,
      handlers: routes.filter((route) => route.kind !== 'outbound').length,
      contracts: routes.filter((route) => route.kind === 'outbound').length,
      frozen: this.frozen,
      runtimeIdentity: runtimeIdentity(this.runtime),
      generation: this.attachmentGeneration,
      attachmentAttempts: this.attachmentAttempts,
      replacements: this.attachmentReplacements,
      idempotentAttachments: this.idempotentAttachments,
      activeSockets: this._activeAttachment?.sockets.size || 0,
      namespaces: this._activeAttachment?.namespaces.size || 0,
      lastAttachment: this.lastAttachment,
      lastAttachmentError: this.lastAttachmentError,
    };
  }

  snapshot() {
    return {
      ...this.health(),
      attachmentHistory: this._attachmentHistory.slice(),
    };
  }

  close() {
    this.detach(null, { reason: 'router-close' });
    return Promise.resolve(this);
  }

  _recordAttachment(type, value) {
    this._attachmentHistory.push({ type, ...value });
    if (this._attachmentHistory.length > this._historyLimit) {
      this._attachmentHistory.splice(
        0,
        this._attachmentHistory.length - this._historyLimit,
      );
    }
  }

  _assertMutable() {
    if (this.frozen) {
      throw new RouteConfigurationError(
        'WebSocket route registry is frozen.',
        { protocol: 'ws' },
      );
    }
  }
}

function assertRuntime(runtime) {
  if (!runtime || typeof runtime.of !== 'function') {
    throw new ProtocolRouteNotAttachedError(
      'WebSocket router requires a runtime exposing of(namespace).',
      { protocol: 'ws' },
    );
  }
}

function resolveNamespace(current, child) {
  const value = String(child || '/');
  if (value.startsWith('/')) return normalize(value);
  return normalize(`${current === '/' ? '' : current}/${value}`);
}

function normalize(value) {
  const name = `/${String(value || '/').replace(/^\/+|\/+$/g, '')}`;
  return name === '//' ? '/' : name;
}

function groupBy(values, key) {
  const map = new Map();
  for (const value of values) {
    const id = key(value);
    const list = map.get(id) || [];
    list.push(value);
    map.set(id, list);
  }
  return map;
}

function compactError(error) {
  if (!error) return null;
  return {
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
    details: error.details || null,
  };
}

function safeMetadata(value) {
  if (!value || typeof value !== 'object') return {};
  const output = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry == null || ['string', 'number', 'boolean'].includes(typeof entry)) {
      output[key] = entry;
    }
  }
  return output;
}

function boundedInteger(value, fallback, minimum, maximum) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum
    ? number
    : fallback;
}

export default WsRouter;
