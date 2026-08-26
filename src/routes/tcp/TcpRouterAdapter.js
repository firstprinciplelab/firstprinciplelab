'use strict';

import { EventEmitter } from 'node:events';
import { ProtocolRouteCollection } from '../core/ProtocolRouteCollection.js';
import { ProtocolRouteGroupStack } from '../core/ProtocolRouteGroup.js';
import { RouteConfigurationError } from '../core/errors/RouteError.js';
import { joinPath } from '../support/safe.js';
import TcpRoute from './TcpRoute.js';
import TcpCompositeBridge from './TcpCompositeBridge.js';
import TcpControllerDispatcher from './TcpControllerDispatcher.js';

export class TcpRouterAdapter extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options;
    this.routes = new ProtocolRouteCollection('tcp', { duplicatePolicy: options.duplicatePolicy || 'error' });
    this.groups = new ProtocolRouteGroupStack({ prefix: '', separator: '/' });
    this.globalMiddleware = [];
    this.dispatcher = new TcpControllerDispatcher(options);
    this.bridge = null;
    this.runtime = null;
    this.attached = false;
    this.frozen = false;
    this._detach = [];
    for (const verb of ['get', 'post', 'put', 'delete', 'patch', 'head', 'options']) this[verb] = (path, handler) => this.rpc(verb.toUpperCase(), path, handler);
  }

  use(...middleware) { this._assertMutable(); this.globalMiddleware.push(...middleware.flat()); return this; }
  group(options, callback) { this._assertMutable(); return this.groups.run(options || {}, () => callback(this)); }
  prefix(prefix, callback) { return this.group({ prefix }, callback); }

  rpc(method, path, handler) {
    this._assertMutable();
    const group = this.groups.current().options;
    const route = new TcpRoute('rpc', { method, path: joinPath(group.prefix, path) }, handler, { timeoutMs: group.timeoutMs, concurrency: group.concurrency, maxPayloadBytes: this.options.maxPayloadBytes });
    this._decorate(route, group);
    this.routes.add(route);
    return route;
  }
  any(path, handler) { return this.rpc('ANY', path, handler); }
  event(event, handler) {
    this._assertMutable();
    const group = this.groups.current().options;
    const name = group.prefix && !group.prefix.startsWith('/') ? `${group.prefix}${event}` : String(event);
    const route = new TcpRoute('event', { event: name }, handler, { timeoutMs: group.timeoutMs, concurrency: group.concurrency, maxPayloadBytes: this.options.maxPayloadBytes });
    this._decorate(route, group);
    this.routes.add(route);
    return route;
  }

  _decorate(route, group) {
    if (group.middleware.length) route.middleware(...group.middleware);
    if (Object.keys(group.meta).length) route.meta(group.meta);
    if (group.tags.length) route.tags(group.tags);
    const originalName = route.name.bind(route);
    route.name = (value) => originalName(`${group.name || ''}${value}`);
  }

  compile() { if (this.frozen) return this; for (const route of this.routes.list()) this.dispatcher.compile(route, this.globalMiddleware); return this; }

  attach(runtime) {
    if (this.attached) return this;
    this.compile();
    this.runtime = runtime;
    this.bridge = new TcpCompositeBridge(runtime);
    const rpcRoutes = this.routes.list().filter((route) => route.kind === 'rpc');
    const eventRoutes = this.routes.list().filter((route) => route.kind === 'event');
    this.bridge.assert({ rpc: rpcRoutes.length > 0, events: eventRoutes.length > 0 });
    for (const route of rpcRoutes) this._attachRpc(route, this.bridge.rpc);
    for (const route of eventRoutes) this._attachEvent(route, this.bridge.events);
    this.attached = true;
    this.emit('attached', { routes: this.routes.length, bridge: this.bridge.snapshot() });
    return this;
  }

  _attachRpc(route, rpc) {
    const handler = (request, response) => this.dispatcher.dispatchRpc(route, request, response).catch((error) => this.emit('routeError', error, route, request));
    const nativeRoute = rpc.route(route.method, route.path, handler);
    if (route.routeName) nativeRoute.name?.(route.routeName);
    for (const [name, constraint] of route.constraints) nativeRoute.where?.(name, constraint);
    if (route.timeoutMs) nativeRoute.timeout?.(route.timeoutMs);
    nativeRoute.meta?.({ rawnodeRoute: route.manifest() });
    this._detach.push(() => {
      const router = rpc.router;
      const match = router?.lookup?.(route.method, route.path);
      if (match?.route === nativeRoute && router?.collection?.routes) {
        const index = router.collection.routes.indexOf(nativeRoute);
        if (index !== -1) router.collection.routes.splice(index, 1);
      }
    });
  }

  _attachEvent(route, events) {
    const previous = events._handlers?.get?.(route.eventValue);
    const handler = (socket, payload, ack, context) => this.dispatcher.dispatchEvent(route, socket, payload, ack, { ...(context || {}), runtime: events }).catch((error) => this.emit('routeError', error, route, socket));
    events.handle(route.eventValue, handler, { timeoutMs: route.timeoutMs, metadata: { rawnodeRoute: route.manifest() } });
    this._detach.push(() => { if (!events._handlers) return; if (previous) events._handlers.set(route.eventValue, previous); else events._handlers.delete(route.eventValue); });
  }

  detach() { for (const dispose of this._detach.splice(0).reverse()) { try { dispose(); } catch {} } this.attached = false; this.bridge = null; this.runtime = null; return this; }
  freeze() { this.compile(); this.routes.seal(); this.frozen = true; return this; }
  list() { return this.routes.manifest(); }
  named(name) { return this.routes.named(name); }
  health() { return { ok: !this.options.required || this.attached, attached: this.attached, routes: this.routes.length, bridge: this.bridge?.snapshot() || null, frozen: this.frozen }; }
  close() { this.detach(); return Promise.resolve(this); }
  _assertMutable() { if (this.frozen) throw new RouteConfigurationError('TCP route registry is frozen.', { protocol: 'tcp' }); }
}

export default TcpRouterAdapter;


