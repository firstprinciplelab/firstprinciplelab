'use strict';

import { EventEmitter } from 'node:events';
import { ProtocolRouteCollection } from '../core/ProtocolRouteCollection.js';
import { ProtocolRouteGroupStack } from '../core/ProtocolRouteGroup.js';
import { ProtocolRouteNotAttachedError, RouteConfigurationError } from '../core/errors/RouteError.js';
import UdpRoute from './UdpRoute.js';
import UdpControllerDispatcher from './UdpControllerDispatcher.js';

export class UdpRouter extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options;
    this.routes = new ProtocolRouteCollection('udp', { duplicatePolicy: options.duplicatePolicy || 'error' });
    this.groups = new ProtocolRouteGroupStack({ prefix: '', separator: '.' });
    this.globalMiddleware = [];
    this.dispatcher = new UdpControllerDispatcher(options);
    this.runtime = null;
    this.attached = false;
    this.frozen = false;
    this._detach = [];
    this._dynamicMiddlewareInstalled = false;
  }

  use(...middleware) { this._assertMutable(); this.globalMiddleware.push(...middleware.flat()); return this; }
  group(options, callback) { this._assertMutable(); return this.groups.run({ separator: '.', ...(options || {}) }, () => callback(this)); }
  route(path, handler) {
    this._assertMutable();
    const group = this.groups.current().options;
    const prefix = String(group.prefix || '').replace(/\.+$/g, '');
    const suffix = String(path || '').replace(/^\.+/g, '');
    const full = prefix && suffix ? `${prefix}.${suffix}` : (prefix || suffix);
    const route = new UdpRoute(full, handler, { timeoutMs: group.timeoutMs, concurrency: group.concurrency, maxPayloadBytes: this.options.maxPayloadBytes, maxResponseBytes: this.options.maxResponseBytes });
    if (group.middleware.length) route.middleware(...group.middleware);
    if (Object.keys(group.meta).length) route.meta(group.meta);
    if (group.tags.length) route.tags(group.tags);
    const originalName = route.name.bind(route);
    route.name = (value) => originalName(`${group.name || ''}${value}`);
    this.routes.add(route);
    return route;
  }
  on(path, handler) { return this.route(path, handler); }

  compile() { if (this.frozen) return this; for (const route of this.routes.list()) this.dispatcher.compile(route, this.globalMiddleware); return this; }

  attach(runtime) {
    if (this.attached) return this;
    if (!runtime || typeof runtime.on !== 'function' || typeof runtime.use !== 'function') throw new ProtocolRouteNotAttachedError('UDP router requires the existing UdpApp runtime.', { protocol: 'udp' });
    this.compile(); this.runtime = runtime;
    const exact = this.routes.list().filter((route) => !route.pathPattern);
    const dynamic = this.routes.list().filter((route) => route.pathPattern).sort((a, b) => b.pathPattern.score - a.pathPattern.score);
    for (const route of exact) {
      const previous = runtime.routes?.get?.(route.path);
      if (previous && this.options.nativeDuplicatePolicy !== 'replace') throw new RouteConfigurationError(`UDP runtime already owns route '${route.path}'.`, { protocol: 'udp', route: route.path });
      const handler = (body, response, request) => this.dispatcher.dispatch(route, body, response, request).catch((error) => this.emit('routeError', error, route, request));
      runtime.on(route.path, handler);
      this._detach.push(() => { if (previous) runtime.on(route.path, previous); else runtime.off?.(route.path); });
    }
    if (dynamic.length) {
      const middleware = (request, response, next) => {
        if (!this.attached) return next();
        for (const route of dynamic) {
          const params = route.pathPattern.match(request.path, route.constraints);
          if (params) return this.dispatcher.dispatch(route, request.body, response, request, params).catch((error) => this.emit('routeError', error, route, request));
        }
        return next();
      };
      runtime.use(middleware);
      this._dynamicMiddlewareInstalled = true;
    }
    this.attached = true;
    this.emit('attached', { routes: this.routes.length });
    return this;
  }

  detach() { this.attached = false; for (const dispose of this._detach.splice(0).reverse()) { try { dispose(); } catch {} } this.runtime = null; return this; }
  freeze() { this.compile(); this.routes.seal(); this.frozen = true; return this; }
  list() { return this.routes.manifest(); }
  named(name) { return this.routes.named(name); }
  health() { return { ok: !this.options.required || this.attached, attached: this.attached, routes: this.routes.length, dynamicMiddleware: this._dynamicMiddlewareInstalled, frozen: this.frozen }; }
  close() { this.detach(); return Promise.resolve(this); }
  _assertMutable() { if (this.frozen) throw new RouteConfigurationError('UDP route registry is frozen.', { protocol: 'udp' }); }
}
export default UdpRouter;


