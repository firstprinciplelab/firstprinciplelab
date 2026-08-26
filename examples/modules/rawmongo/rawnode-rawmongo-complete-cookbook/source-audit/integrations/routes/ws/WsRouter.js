
'use strict';

import { EventEmitter } from 'node:events';
import { ProtocolRouteCollection } from '../core/ProtocolRouteCollection.js';
import { ProtocolRouteGroupStack } from '../core/ProtocolRouteGroup.js';
import WsRoute from './WsRoute.js';
import WsControllerDispatcher from './WsControllerDispatcher.js';
import { ProtocolRouteNotAttachedError, RouteConfigurationError } from '../core/errors/RouteError.js';
import { createWsClientManifest } from './WsClientManifest.js';

export class WsRouter extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options;
    this.routes = new ProtocolRouteCollection('ws', { duplicatePolicy: options.duplicatePolicy || 'error' });
    this.groups = new ProtocolRouteGroupStack({ namespace: '/', separator: '' });
    this.globalMiddleware = [];
    this.dispatcher = new WsControllerDispatcher(options);
    this.runtime = null;
    this.attached = false;
    this.frozen = false;
    this._detach = [];
  }

  use(...middleware) { this._assertMutable(); this.globalMiddleware.push(...middleware.flat()); return this; }

  namespace(name, options, callback) {
    this._assertMutable();
    if (typeof options === 'function') { callback = options; options = {}; }
    const current = this.groups.current().options.namespace || '/';
    const namespace = resolveNamespace(current, name);
    return this.groups.run({ ...(options || {}), namespace }, () => callback(this));
  }

  group(options, callback) { this._assertMutable(); return this.groups.run(options || {}, () => callback(this)); }
  command(event, handler) { return this._register('event', event, handler); }
  event(event, handler) { return this.command(event, handler); }
  on(event, handler) { return this.command(event, handler); }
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
  publishes(event, options = {}) { return this.outbound(event, options); }
  connection(handler) { return this._register('connection', null, handler); }
  disconnect(handler) { return this._register('disconnect', null, handler); }
  socketError(handler) { return this._register('socket-error', null, handler); }
  namespaceError(handler) { return this._register('namespace-error', null, handler); }

  _register(kind, event, handler) {
    this._assertMutable();
    const group = this.groups.current().options;
    const route = new WsRoute(kind, group.namespace || '/', event, handler, { collection: this.routes, timeoutMs: group.timeoutMs, concurrency: group.concurrency, maxPayloadBytes: this.options.maxPayloadBytes });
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
    if (this.frozen) return this;
    for (const route of this.routes.list()) {
      if (route.kind === 'outbound') continue;
      this.dispatcher.compile(route, this.globalMiddleware);
    }
    return this;
  }

  attach(runtime) {
    if (this.attached) return this;
    if (!runtime || typeof runtime.of !== 'function') throw new ProtocolRouteNotAttachedError('WebSocket router requires a runtime exposing of(namespace).', { protocol: 'ws' });
    this.compile();
    this.runtime = runtime;
    const byNamespace = groupBy(this.routes.list(), (route) => route.namespaceValue);
    for (const [name, routes] of byNamespace) this._attachNamespace(runtime.of(name), routes);
    this.attached = true;
    this.emit('attached', { routes: this.routes.length });
    return this;
  }

  _attachNamespace(namespace, routes) {
    const connectionRoute = routes.find((route) => route.kind === 'connection');
    const disconnectRoute = routes.find((route) => route.kind === 'disconnect');
    const socketErrorRoute = routes.find((route) => route.kind === 'socket-error');
    const namespaceErrorRoute = routes.find((route) => route.kind === 'namespace-error');
    const events = routes.filter((route) => route.kind === 'event');
    const exact = events.filter((route) => !route.eventPattern);
    const dynamic = events.filter((route) => route.eventPattern).sort((a, b) => b.eventPattern.score - a.eventPattern.score);

    const onConnection = (socket) => {
      if (connectionRoute) void this._dispatch(connectionRoute, { socket, namespace, event: 'connection', payload: null });
      const handlers = [];
      for (const route of exact) {
        const handler = (payload, ack) => void this._dispatch(route, { socket, namespace, event: route.eventValue, payload, ack });
        socket.on(route.eventValue, handler);
        handlers.push([route.eventValue, handler]);
      }
      let anyHandler = null;
      if (dynamic.length && typeof socket.onAny === 'function') {
        anyHandler = (event, payload, ack) => {
          for (const route of dynamic) {
            const params = route.eventPattern.match(event, route.constraints);
            if (params) { void this._dispatch(route, { socket, namespace, event, payload, ack, params }); break; }
          }
        };
        socket.onAny(anyHandler);
      }
      const onDisconnect = (code, reason) => {
        for (const [event, handler] of handlers) socket.off?.(event, handler);
        if (anyHandler) socket.offAny?.(anyHandler);
        if (disconnectRoute) void this._dispatch(disconnectRoute, { socket, namespace, event: 'disconnect', payload: { code, reason } });
      };
      socket.once?.('disconnect', onDisconnect);
      if (socketErrorRoute) socket.on?.('error', (error) => void this._dispatch(socketErrorRoute, { socket, namespace, event: 'error', payload: error }));
    };
    namespace.on('connection', onConnection);
    this._detach.push(() => namespace.off?.('connection', onConnection));
    if (namespaceErrorRoute) {
      const onError = (error) => void this._dispatch(namespaceErrorRoute, { socket: null, namespace, event: 'namespace:error', payload: error });
      namespace.on?.('error', onError);
      this._detach.push(() => namespace.off?.('error', onError));
    }
  }

  async _dispatch(route, native) {
    try { return await this.dispatcher.dispatch(route, native); }
    catch (error) { this.emit('routeError', error, route, native); return false; }
  }

  detach() { for (const dispose of this._detach.splice(0)) { try { dispose(); } catch {} } this.attached = false; this.runtime = null; return this; }
  freeze() { this.compile(); this.routes.seal(); this.frozen = true; return this; }
  list() { return this.routes.manifest(); }
  named(name) { return this.routes.named(name); }
  clientManifest(options = {}) { return createWsClientManifest(this.routes.list(), options); }
  clientFingerprint(options = {}) { return this.clientManifest(options).fingerprint; }
  health() {
    const routes = this.routes.list();
    return {
      ok: !this.options.required || this.attached,
      attached: this.attached,
      routes: routes.length,
      handlers: routes.filter((route) => route.kind !== 'outbound').length,
      contracts: routes.filter((route) => route.kind === 'outbound').length,
      frozen: this.frozen,
    };
  }
  close() { this.detach(); return Promise.resolve(this); }
  _assertMutable() { if (this.frozen) throw new RouteConfigurationError('WebSocket route registry is frozen.', { protocol: 'ws' }); }
}

function resolveNamespace(current, child) { const value = String(child || '/'); if (value.startsWith('/')) return normalize(value); return normalize(`${current === '/' ? '' : current}/${value}`); }
function normalize(value) { const name = `/${String(value || '/').replace(/^\/+|\/+$/g, '')}`; return name === '//' ? '/' : name; }
function groupBy(values, key) { const map = new Map(); for (const value of values) { const id = key(value); const list = map.get(id) || []; list.push(value); map.set(id, list); } return map; }
export default WsRouter;
