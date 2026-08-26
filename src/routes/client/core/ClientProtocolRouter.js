'use strict';

import ClientProtocolManifest from './ClientProtocolManifest.js';
import ClientProtocolRoute from './ClientProtocolRoute.js';
import ClientProtocolRouteCollection from './ClientProtocolRouteCollection.js';
import ClientProtocolRouteOperator from './ClientProtocolRouteOperator.js';
import ClientProtocolRequest from './ClientProtocolRequest.js';
import ClientProtocolResponse from './ClientProtocolResponse.js';
import ClientProtocolControllerDispatcher from './ClientProtocolControllerDispatcher.js';
import ClientProtocolMiddlewarePipeline from './ClientProtocolMiddlewarePipeline.js';
import { assertPayloadBytes, normalizeProtocol, toArray, withTimeout } from './safe.js';
import { clientRouteError } from './errors/ClientProtocolRouteError.js';

export class ClientProtocolRouter {
  constructor(options = {}) {
    this.protocol = normalizeProtocol(options.protocol);
    this.client = options.client || null;
    this.adapter = options.adapter || null;
    this.container = options.container || null;
    this.name = options.name || `rawnode-${this.protocol}-client-routes`;
    this.strictManifest = options.strictManifest !== false;
    this.manifest = options.manifest instanceof ClientProtocolManifest
      ? options.manifest
      : new ClientProtocolManifest(options.manifest || { protocol: this.protocol, routes: [] }, {
          protocol: this.protocol,
          strict: this.strictManifest,
        });
    this.routes = new ClientProtocolRouteCollection(this.protocol);
    this.globalMiddleware = [];
    this.dispatcher = new ClientProtocolControllerDispatcher({ container: this.container });
    this.pipeline = new ClientProtocolMiddlewarePipeline({ container: this.container, timeoutMs: options.middlewareTimeoutMs });
    this.disposers = [];
    this.listeners = new Map();
    this.mounted = false;
    this.closed = false;
    this.lastError = null;
    this.metrics = {
      mounts: 0,
      incoming: 0,
      outgoing: 0,
      failures: 0,
      payloadRejected: 0,
      unmatchedIncoming: 0,
    };
  }

  use(...middleware) { this.globalMiddleware.push(...toArray(middleware)); return this; }

  define(definition) {
    const route = definition instanceof ClientProtocolRoute
      ? definition
      : new ClientProtocolRoute(this, definition);
    this.routes.add(route);
    return route;
  }

  mount(definition, options = {}) {
    if (this.closed) throw clientRouteError('Client router is closed.', 'CLIENT_ROUTER_CLOSED');
    if (options.manifest) {
      this.manifest = options.manifest instanceof ClientProtocolManifest
        ? options.manifest
        : new ClientProtocolManifest(options.manifest, { protocol: this.protocol, strict: options.strictManifest ?? this.strictManifest });
    }

    if (typeof definition === 'function') definition(this);
    else if (definition?.install) definition.install(this);
    else if (definition?.build) definition.build(this);
    else if (definition != null) throw clientRouteError('Client route definition is not installable.', 'CLIENT_ROUTE_DEFINITION_INVALID');

    this.installManifestContracts();
    if (this.mounted) this.detachTransport();
    this.attach();
    this.metrics.mounts += 1;
    return this;
  }

  installManifestContracts() {
    for (const contract of this.manifest.routes) {
      if (!contract.name || this.routes.has(contract.name)) continue;
      this.define(contract);
    }
  }

  attach() {
    if (!this.adapter || typeof this.adapter.attach !== 'function') {
      throw clientRouteError(`No ${this.protocol} client transport adapter is available.`, 'CLIENT_TRANSPORT_ADAPTER_MISSING');
    }
    this.adapter.syncRoutes?.(this.routes.routes);
    const dispose = this.adapter.attach({
      incoming: (value, payload, meta) => this.dispatchIncoming(value, payload, meta),
      lifecycle: (name, payload, meta) => this.dispatchLifecycle(name, payload, meta),
      error: (error, meta) => this.handleError(error, meta),
    });
    this.disposers.push(...toArray(dispose));
    this.mounted = true;
    return this;
  }

  route(name, params = {}) {
    const route = this.routes.get(name) || this.manifest.get(name);
    if (!route) {
      throw clientRouteError(`Unknown ${this.protocol} client route '${String(name)}'.`, 'CLIENT_ROUTE_NOT_FOUND', {
        protocol: this.protocol,
        route: String(name),
      });
    }
    const definition = route instanceof ClientProtocolRoute ? route : new ClientProtocolRoute(this, route);
    return this.createOperator(definition, params);
  }

  createOperator(route, params) {
    return new ClientProtocolRouteOperator(this, route, params);
  }

  has(name) { return this.routes.has(name) || this.manifest.has(name); }

  async executeOutgoing(route, payload, params = {}, options = {}) {
    if (this.closed) throw clientRouteError('Client router is closed.', 'CLIENT_ROUTER_CLOSED');
    if (route.direction !== 'client-to-server') {
      throw clientRouteError(`Route '${route.nameOrSignature}' is not a client-to-server operation.`, 'CLIENT_ROUTE_DIRECTION_INVALID');
    }
    try {
      assertPayloadBytes(payload, route.maxPayloadBytes, { protocol: this.protocol, route: route.nameOrSignature });
      const result = await withTimeout(
        this.adapter.execute(route, payload, params, options),
        options.timeoutMs || route.timeoutMs || route.ackPolicy?.timeoutMs,
        { protocol: this.protocol, route: route.nameOrSignature, phase: 'outgoing' },
      );
      if (route.maxResponseBytes) assertPayloadBytes(result, route.maxResponseBytes, { protocol: this.protocol, route: route.nameOrSignature });
      this.metrics.outgoing += 1;
      this.emit('route:outgoing', { route: route.nameOrSignature, result });
      return result;
    } catch (error) {
      this.metrics.failures += 1;
      this.lastError = error;
      this.emit('route:error', { route: route.nameOrSignature, error });
      throw error;
    }
  }

  async dispatchIncoming(value, payload, meta = {}) {
    const matches = this.routes.matchIncoming(value);
    if (!matches.length) {
      this.metrics.unmatchedIncoming += 1;
      this.emit('route:unmatched', { value, payload, meta });
      return false;
    }
    for (const match of matches) await this.dispatchRoute(match.route, payload, match.params, { ...meta, event: value });
    return true;
  }

  async dispatchLifecycle(name, payload, meta = {}) {
    const routes = this.routes.lifecycleRoutes(name);
    for (const route of routes) await this.dispatchRoute(route, payload, {}, { ...meta, lifecycle: name });
    this.emit(`lifecycle:${name}`, payload, meta);
    return routes.length > 0;
  }

  async dispatchRoute(route, payload, params, meta) {
    try {
      assertPayloadBytes(payload, route.maxPayloadBytes, { protocol: this.protocol, route: route.nameOrSignature });
      const request = new ClientProtocolRequest({
        protocol: this.protocol,
        route,
        client: this.client,
        router: this,
        payload,
        params,
        event: meta.event,
        path: meta.path,
        lifecycle: meta.lifecycle,
        meta,
        signal: meta.signal,
      });
      const response = new ClientProtocolResponse({
        request,
        router: this,
        adapter: this.adapter,
        replyHandle: meta.reply,
      });
      const context = { protocol: this.protocol, route, request, response, client: this.client, router: this, meta };
      const result = await this.pipeline.run(
        [...this.globalMiddleware, ...route.middlewareStack],
        context,
        () => this.dispatcher.dispatch(route.handler, request, response, context),
      );
      if (result !== undefined && meta.reply && !response.replied) await response.reply(result);
      this.metrics.incoming += 1;
      this.emit('route:incoming', { route: route.nameOrSignature, payload, result });
      return result;
    } catch (error) {
      this.metrics.failures += 1;
      this.lastError = error;
      this.emit('route:error', { route: route.nameOrSignature, error, payload });
      if (meta.reply) {
        try { await meta.reply({ ok: false, code: error?.code || 'CLIENT_ROUTE_DISPATCH_FAILED', message: error?.message || 'Client route failed.' }); } catch {}
      }
      throw error;
    }
  }

  handleError(error, meta = {}) {
    this.metrics.failures += 1;
    this.lastError = error;
    this.emit('transport:error', error, meta);
  }

  on(name, listener) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name).add(listener);
    return this;
  }

  off(name, listener) {
    this.listeners.get(name)?.delete(listener);
    return this;
  }

  emit(name, ...args) {
    for (const listener of this.listeners.get(name) || []) {
      try { listener(...args); } catch {}
    }
  }

  list(options = {}) {
    return Object.freeze(this.routes.list(options).map((route) => route.manifest));
  }

  health() {
    return Object.freeze({
      ok: !this.closed && this.lastError == null,
      protocol: this.protocol,
      mounted: this.mounted,
      closed: this.closed,
      routes: this.routes.routes.length,
      manifestRoutes: this.manifest.routes.length,
      fingerprint: this.manifest.fingerprint,
      lastError: this.lastError ? { code: this.lastError.code || null, message: this.lastError.message || String(this.lastError) } : null,
      metrics: Object.freeze({ ...this.metrics }),
    });
  }

  snapshot() {
    return Object.freeze({
      name: this.name,
      protocol: this.protocol,
      routes: this.list(),
      manifest: this.manifest.snapshot(),
      health: this.health(),
    });
  }

  detachTransport() {
    for (const dispose of this.disposers.splice(0)) {
      try { if (typeof dispose === 'function') dispose(); } catch {}
    }
    this.mounted = false;
    return true;
  }

  close() {
    if (this.closed) return false;
    this.closed = true;
    this.detachTransport();
    this.dispatcher.clear();
    this.pipeline.clear();
    this.routes.clear();
    this.listeners.clear();
    this.mounted = false;
    return true;
  }
}

export default ClientProtocolRouter;
