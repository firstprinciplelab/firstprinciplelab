'use strict';

// src/routes/ProtocolRouteManager.js
// Protocol-native application routing coordinator.
//
// This class never creates HTTP, WebSocket, TCP, or UDP listeners. It compiles
// application routes and attaches them to the exact runtimes supplied by the
// transport providers or RawNode Unified.

import { EventEmitter } from 'node:events';
import RouteMetrics from './core/RouteMetrics.js';
import RouteManifest from './core/RouteManifest.js';
import RouteFileLoader from './core/RouteFileLoader.js';
import MiddlewareResolver from './core/MiddlewareResolver.js';
import MiddlewarePipeline from './core/MiddlewarePipeline.js';
import ControllerActionResolver from './core/ControllerActionResolver.js';
import RouteCompiler from './core/RouteCompiler.js';
import WsRouter from './ws/WsRouter.js';
import TcpRouterAdapter from './tcp/TcpRouterAdapter.js';
import UdpRouter from './udp/UdpRouter.js';
import { setWsRouter } from './ws/WsRouteFacade.js';
import { setTcpRouter } from './tcp/TcpRouteFacade.js';
import { setUdpRouter } from './udp/UdpRouteFacade.js';
import { RouteConfigurationError } from './core/errors/RouteError.js';
import { safeClone } from './support/safe.js';
import { runtimeIdentity } from './ws/WebSocketRouteRuntimeCoordinator.js';

const RUNTIME_PROTOCOLS = Object.freeze(['ws', 'tcp', 'udp']);
const TERMINAL_STATES = new Set(['closed']);

export class ProtocolRouteManager extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = normalize(options);
    this.app = options.app || null;
    this.container = options.container || this.app?.container || this.app || null;
    this.httpRouter = options.httpRouter || null;
    this.runtimes = {
      ws: options.ws || options.wsRuntime || null,
      tcp: options.tcp || options.tcpRuntime || null,
      udp: options.udp || options.udpRuntime || null,
    };

    this.metricsRegistry = new RouteMetrics(this.options.observability);
    this.manifestRegistry = new RouteManifest({
      detectGlobalNameConflicts: this.options.detectGlobalNameConflicts,
    });
    this.loader = new RouteFileLoader({
      rootPath: this.options.rootPath,
      production: this.options.production,
      security: this.options.security,
    });

    this.state = 'idle';
    this.startedAt = 0;
    this.drainingAt = 0;
    this.closedAt = 0;
    this.lastError = null;
    this.loadResult = null;
    this.reloadCount = 0;
    this.compiledAt = 0;
    this.runtimeAttachments = Object.create(null);

    this._bootPromise = null;
    this._reloadPromise = null;
    this._drainPromise = null;
    this._closePromise = null;
    this._createRoutingGraph();
  }

  _createRoutingGraph() {
    this.middlewareResolver = new MiddlewareResolver({
      app: this.app,
      container: this.container,
      aliases: this.options.middlewareAliases,
      protocolAliases: this.options.protocolMiddlewareAliases,
      maxMiddleware: this.options.middleware.maxDepth,
    });

    this.middlewarePipeline = new MiddlewarePipeline({
      resolver: this.middlewareResolver,
      metrics: this.metricsRegistry,
      maxDepth: this.options.middleware.maxDepth,
      timeoutMs: this.options.middleware.timeoutMs,
      unrefTimers: true,
    });

    this.controllerResolver = new ControllerActionResolver({
      app: this.app,
      container: this.container,
      metrics: this.metricsRegistry,
    });

    this.compiler = new RouteCompiler({
      app: this.app,
      container: this.container,
      controllerResolver: this.controllerResolver,
      middlewareResolver: this.middlewareResolver,
      middlewarePipeline: this.middlewarePipeline,
      metrics: this.metricsRegistry,
      timeoutMs: this.options.limits.routeTimeoutMs,
      unrefTimers: true,
    });

    const common = {
      app: this.app,
      container: this.container,
      compiler: this.compiler,
      metrics: this.metricsRegistry,
      duplicatePolicy: this.options.duplicatePolicy,
      production: this.options.production,
    };

    this.ws = new WsRouter({
      ...common,
      required: this._protocolRequired('ws'),
      maxPayloadBytes: this.options.limits.wsPayloadBytes,
    });

    this.tcp = new TcpRouterAdapter({
      ...common,
      required: this._protocolRequired('tcp'),
      maxPayloadBytes: this.options.limits.tcpPayloadBytes,
    });

    this.udp = new UdpRouter({
      ...common,
      required: this._protocolRequired('udp'),
      maxPayloadBytes: this.options.limits.udpPayloadBytes,
      maxResponseBytes: this.options.limits.udpResponseBytes,
    });

    setWsRouter(this.ws);
    setTcpRouter(this.tcp);
    setUdpRouter(this.udp);
  }

  alias(protocol, name, middleware) {
    this.middlewareResolver.alias(name, middleware, protocol);
    return this;
  }

  setHttpRouter(router) {
    this.httpRouter = router || null;
    return this;
  }

  setRuntime(protocol, runtime, options = {}) {
    if (!RUNTIME_PROTOCOLS.includes(protocol)) {
      throw new TypeError(`Unknown protocol '${protocol}'.`);
    }

    const router = this[protocol];
    const previous = this.runtimes[protocol];
    if (previous === runtime) {
      if (
        options.reattach === true
        && runtime
        && this.compiledAt
        && router?.attached !== true
      ) {
        this._attach(protocol, router, options);
      }
      return this;
    }

    if (router?.attached && options.preserveAttachment !== true) {
      router.detach(previous || null, {
        reason: options.reason || 'runtime-changed',
      });
    }

    this.runtimes[protocol] = runtime || null;
    this.runtimeAttachments[protocol] = runtime
      ? {
          runtimeIdentity: runtimeIdentity(runtime),
          attached: false,
          generation: options.generation || null,
          source: options.source || 'setRuntime',
          at: Date.now(),
        }
      : null;

    if (
      options.reattach === true
      && runtime
      && this.compiledAt
      && this.options.protocols[protocol]
    ) {
      this._attach(protocol, router, options);
    } else {
      this._refreshReadinessState({ emit: options.emit !== false });
    }
    return this;
  }

  acceptRuntimeAttachment(protocol, runtime, metadata = {}) {
    if (!RUNTIME_PROTOCOLS.includes(protocol)) {
      throw new TypeError(`Unknown protocol '${protocol}'.`);
    }
    if (!runtime) {
      throw new TypeError(`A ${protocol} runtime is required.`);
    }

    this.runtimes[protocol] = runtime;
    this.runtimeAttachments[protocol] = {
      runtimeIdentity: runtimeIdentity(runtime),
      attached: this[protocol]?.attached === true
        && this[protocol]?.runtime === runtime,
      generation: metadata.generation || metadata.routeGeneration || null,
      managerGeneration: metadata.managerGeneration || null,
      source: metadata.source || 'runtime-coordinator',
      at: metadata.at || Date.now(),
    };

    const wasReady = this.state === 'ready';
    const ready = this._refreshReadinessState({ emit: false });
    const payload = {
      protocol,
      runtimeIdentity: runtimeIdentity(runtime),
      metadata: safeClone(metadata),
      ready,
      health: this.health(),
    };
    this.emit('runtimeAttached', payload);
    if (ready && !wasReady) this.emit('ready', this.snapshot());
    return this;
  }

  setRuntimes(runtimes = {}, options = {}) {
    if ('http' in runtimes || 'httpRouter' in runtimes) {
      this.setHttpRouter(runtimes.httpRouter ?? runtimes.http);
    }
    for (const protocol of RUNTIME_PROTOCOLS) {
      if (protocol in runtimes) this.setRuntime(protocol, runtimes[protocol], options);
    }
    return this;
  }

  boot(options = {}) {
    if (this.state === 'ready' || this.state === 'standby') {
      return Promise.resolve(this);
    }
    if (this._bootPromise) return this._bootPromise;
    if (TERMINAL_STATES.has(this.state)) {
      return Promise.reject(new RouteConfigurationError(
        'Protocol route manager is closed and cannot be booted again.',
        { code: 'ROUTE_MANAGER_CLOSED' },
      ));
    }

    let tracked;
    tracked = this._boot(options).finally(() => {
      if (this._bootPromise === tracked) this._bootPromise = null;
    });
    this._bootPromise = tracked;
    return tracked;
  }

  async _boot(options) {
    if (!this.options.enabled) {
      this.state = 'disabled';
      this.emit('disabled', this.snapshot());
      return this;
    }

    this.lastError = null;
    this._assertRequiredRuntimes();
    this.state = 'loading';
    this.emit('loading', { at: Date.now(), reload: options.reload === true });

    try {
      const entries = this._routeFileEntries();
      this.loadResult = await this.loader.load(entries, {
        reload: options.reload === true,
        context: this,
        invokeDefault: options.invokeDefault !== false,
      });

      this.state = 'compiling';
      this.emit('compiling', this.loadResult);

      this._compileAndAttach();
      this._buildManifest();
      if (this.options.freeze) this.freeze();

      this.compiledAt = Date.now();
      this.startedAt ||= this.compiledAt;
      if (options.reload === true) this.reloadCount++;

      const ready = this._refreshReadinessState({ emit: false });
      const event = options.reload === true
        ? 'reloaded'
        : ready ? 'ready' : 'standby';
      this.emit(event, this.snapshot());
      return this;
    } catch (error) {
      this.lastError = error;
      this._detachAll();
      this.state = 'failed';
      this.emit('routeError', error);
      this.emit('failed', error);
      if (this.options.failFast || this.options.required || options.throwOnError === true) {
        throw error;
      }
      return this;
    }
  }

  _assertRequiredRuntimes() {
    if (
      this.options.protocols.http
      && this.options.files.http.required
      && !this.httpRouter
    ) {
      throw new RouteConfigurationError(
        'The required HTTP route registry is unavailable.',
        {
          code: 'HTTP_ROUTE_REGISTRY_UNAVAILABLE',
          protocol: 'http',
          details: { required: true },
        },
      );
    }

    for (const protocol of RUNTIME_PROTOCOLS) {
      if (!this.options.protocols[protocol]) continue;
      if (protocol === 'ws' && this.options.runtimeLifecycle.websocket.deferred) {
        continue;
      }

      const required = this._protocolRequired(protocol);
      if (
        !this.runtimes[protocol]
        && (required || this.options.disabledProtocolPolicy === 'error')
      ) {
        throw new RouteConfigurationError(
          `The ${protocol} route runtime is unavailable.`,
          {
            code: 'ROUTE_RUNTIME_UNAVAILABLE',
            protocol,
            details: { required },
          },
        );
      }
    }
  }

  _routeFileEntries() {
    const entries = [];

    if (this.options.files.http.managed && this._shouldCompileProtocol('http')) {
      entries.push({
        protocol: 'http',
        file: this.options.files.http.file,
        required: this.options.files.http.required,
      });
    }

    for (const protocol of RUNTIME_PROTOCOLS) {
      if (!this._shouldCompileProtocol(protocol)) continue;
      const definition = this.options.files[protocol];
      if (!definition?.file) continue;
      entries.push({
        protocol,
        file: definition.file,
        required: definition.required,
      });
    }

    return entries;
  }

  _shouldCompileProtocol(protocol) {
    if (this.options.protocols[protocol]) return true;
    if (this.options.disabledProtocolPolicy === 'compile') return true;
    if (this.options.disabledProtocolPolicy === 'error') {
      const definition = this.options.files[protocol];
      if (definition?.file) {
        throw new RouteConfigurationError(
          `Route file '${definition.file}' targets disabled protocol '${protocol}'.`,
          {
            code: 'ROUTE_PROTOCOL_DISABLED',
            protocol,
            details: { file: definition.file },
          },
        );
      }
    }
    return false;
  }

  _compileAndAttach() {
    // Compilation is independent from WebSocket engine creation. This allows
    // routes/ws.js to be compiled while WebSocketServiceProvider remains lazy.
    this.ws.compile();

    for (const protocol of RUNTIME_PROTOCOLS) {
      if (!this.options.protocols[protocol]) continue;
      this._attach(protocol, this[protocol], {
        allowStandby: protocol === 'ws'
          && this.options.runtimeLifecycle.websocket.deferred,
      });
    }

    const compiledRoutes = [
      ...this.ws.routes.list(),
      ...this.tcp.routes.list(),
      ...this.udp.routes.list(),
    ];
    this.metricsRegistry.synchronize?.(compiledRoutes);
  }

  _attach(protocol, router, options = {}) {
    const runtime = this.runtimes[protocol];
    if (!runtime) {
      const required = this._protocolRequired(protocol);
      const allowStandby = options.allowStandby === true;
      if (
        !allowStandby
        && (required || this.options.disabledProtocolPolicy === 'error')
      ) {
        throw new RouteConfigurationError(
          `The ${protocol} route runtime is unavailable.`,
          {
            code: 'ROUTE_RUNTIME_UNAVAILABLE',
            protocol,
            details: { required },
          },
        );
      }
      this.runtimeAttachments[protocol] = null;
      this.emit(allowStandby ? 'protocolStandby' : 'protocolSkipped', {
        protocol,
        required,
        reason: 'runtime-unavailable',
      });
      return false;
    }

    router.attach(runtime, {
      reason: options.reason || 'route-manager-attach',
    });
    this.runtimeAttachments[protocol] = {
      runtimeIdentity: runtimeIdentity(runtime),
      attached: router.attached === true && router.runtime === runtime,
      generation: router.attachmentGeneration || null,
      source: options.source || 'route-manager',
      at: Date.now(),
    };
    return true;
  }

  _refreshReadinessState(options = {}) {
    if (!this.compiledAt && !this.loadResult) return false;
    const protocols = this._protocolHealth();
    const requiredOk = this._requiredProtocolsReady(protocols);
    const previous = this.state;

    if (this.state !== 'closed' && this.state !== 'closing' && this.state !== 'draining') {
      this.state = requiredOk ? 'ready' : 'standby';
    }

    if (options.emit !== false && previous !== this.state) {
      this.emit('stateChanged', {
        previous,
        state: this.state,
        at: Date.now(),
      });
    }
    return requiredOk;
  }

  _protocolHealth() {
    return {
      http: {
        ok: !this.options.protocols.http
          || !this.options.files.http.required
          || !!this.httpRouter,
        ready: !!this.httpRouter,
        enabled: this.options.protocols.http,
        required: this.options.files.http.required,
        available: !!this.httpRouter,
      },
      ws: this.ws.health(),
      tcp: this.tcp.health(),
      udp: this.udp.health(),
    };
  }

  _requiredProtocolsReady(protocols = this._protocolHealth()) {
    return protocols.http.ok
      && RUNTIME_PROTOCOLS.every((protocol) => (
        !this.options.protocols[protocol]
        || !this._protocolRequired(protocol)
        || protocols[protocol].ok
      ));
  }

  _buildManifest() {
    this.manifestRegistry = new RouteManifest({
      detectGlobalNameConflicts: this.options.detectGlobalNameConflicts,
    });

    if (this.httpRouter?.list) {
      const httpRoutes = this.httpRouter.list();
      if (Array.isArray(httpRoutes)) {
        for (const route of httpRoutes) {
          this.manifestRegistry.add({
            protocol: 'http',
            kind: 'request',
            name: route.name || null,
            matcher: {
              method: route.method,
              path: route.path,
            },
            middleware: route.middleware || [],
            source: route.meta?.source || this.options.files.http.file || 'routes/web.js',
            metadata: route.meta || null,
          });
        }
      }
    }

    this.manifestRegistry
      .add(this.ws.list())
      .add(this.tcp.list())
      .add(this.udp.list());

    if (this.options.freeze) this.manifestRegistry.freeze();
  }

  freeze() {
    this.ws.freeze();
    this.tcp.freeze();
    this.udp.freeze();
    if (!this.manifestRegistry.frozen) this.manifestRegistry.freeze();
    return this;
  }

  reload(options = {}) {
    if (this._reloadPromise) return this._reloadPromise;
    if (this.options.production || !this.options.development.reload) {
      return Promise.reject(new RouteConfigurationError(
        'Route reload is disabled in this environment.',
        { code: 'ROUTE_RELOAD_DISABLED' },
      ));
    }

    let tracked;
    tracked = this._reload(options).finally(() => {
      if (this._reloadPromise === tracked) this._reloadPromise = null;
    });
    this._reloadPromise = tracked;
    return tracked;
  }

  async _reload(options) {
    const previous = {
      ws: this.ws,
      tcp: this.tcp,
      udp: this.udp,
      manifest: this.manifestRegistry,
      loadResult: this.loadResult,
      compiledAt: this.compiledAt,
      runtimeAttachments: safeClone(this.runtimeAttachments),
      state: this.state,
    };

    previous.ws.detach();
    previous.tcp.detach();
    previous.udp.detach();

    this._createRoutingGraph();
    this.compiledAt = 0;
    this.runtimeAttachments = Object.create(null);
    this.state = 'idle';
    this.emit('reloading', { at: Date.now() });

    try {
      await this.boot({
        ...options,
        reload: true,
        throwOnError: true,
      });

      if (this.state !== 'ready' && this.state !== 'standby') {
        throw this.lastError || new RouteConfigurationError(
          'Route reload did not produce a compiled route graph.',
          { code: 'ROUTE_RELOAD_NOT_READY' },
        );
      }
      return this;
    } catch (error) {
      this.ws.detach();
      this.tcp.detach();
      this.udp.detach();

      this.ws = previous.ws;
      this.tcp = previous.tcp;
      this.udp = previous.udp;
      this.manifestRegistry = previous.manifest;
      this.loadResult = previous.loadResult;
      this.compiledAt = previous.compiledAt;
      this.runtimeAttachments = previous.runtimeAttachments;
      this.state = previous.state === 'ready' ? 'ready' : previous.state;

      setWsRouter(this.ws);
      setTcpRouter(this.tcp);
      setUdpRouter(this.udp);

      if (this.runtimes.ws && this.options.protocols.ws) this.ws.attach(this.runtimes.ws);
      if (this.runtimes.tcp && this.options.protocols.tcp) this.tcp.attach(this.runtimes.tcp);
      if (this.runtimes.udp && this.options.protocols.udp) this.udp.attach(this.runtimes.udp);

      this.lastError = error;
      this.emit('reloadFailed', error);
      throw error;
    }
  }

  beginDrain(options = {}) {
    if (this.state === 'closed' || this.state === 'closing') return Promise.resolve(this);
    if (this._drainPromise) return this._drainPromise;

    let tracked;
    tracked = (async () => {
      this.state = 'draining';
      this.drainingAt ||= Date.now();
      this.emit('draining', {
        at: this.drainingAt,
        reason: options.reason || 'route-drain',
      });
      this._detachAll();
      return this;
    })().finally(() => {
      if (this._drainPromise === tracked) this._drainPromise = null;
    });

    this._drainPromise = tracked;
    return tracked;
  }

  async waitForIdle(timeoutMs = 30_000, options = {}) {
    const timeout = Math.max(0, Number(timeoutMs) || 0);
    const pollMs = Math.max(1, Number(options.pollMs) || 10);
    const startedAt = Date.now();

    while (this.activeDispatches() > 0) {
      if (timeout > 0 && Date.now() - startedAt >= timeout) {
        const error = new RouteConfigurationError(
          `Protocol routes did not become idle within ${timeout}ms.`,
          {
            code: 'ROUTE_DRAIN_TIMEOUT',
            details: { active: this.activeDispatches(), timeoutMs: timeout },
          },
        );
        if (options.throwOnTimeout === true) throw error;
        return false;
      }
      await delay(pollMs);
    }
    return true;
  }

  activeDispatches() {
    return this.metricsRegistry.active?.()
      ?? Number(this.metricsRegistry.snapshot()?.global?.active || 0);
  }

  list(options = {}) {
    return this.manifestRegistry.list(options);
  }

  named(name) {
    return this.manifestRegistry.named(name);
  }

  fingerprint() {
    return this.manifestRegistry.fingerprint();
  }

  metrics(format = 'snapshot') {
    return format === 'prometheus'
      ? this.metricsRegistry.toPrometheus()
      : this.metricsRegistry.snapshot();
  }

  prometheus() {
    return this.metrics('prometheus');
  }

  health() {
    const protocols = this._protocolHealth();
    const requiredOk = this._requiredProtocolsReady(protocols);
    const compiled = !!this.compiledAt || !!this.loadResult;
    const disabledOk = this.state === 'disabled' && this.options.required !== true;
    const ready = this.state === 'ready' && compiled && requiredOk;

    return {
      ok: ready || disabledOk,
      ready,
      compiled,
      standby: this.state === 'standby',
      live: this.state !== 'closed',
      state: this.state,
      routes: this.manifestRegistry.entries.length,
      active: this.activeDispatches(),
      fingerprint: compiled ? this.fingerprint() : null,
      protocols,
      runtimeAttachments: safeClone(this.runtimeAttachments),
      reloadCount: this.reloadCount,
      compiledAt: this.compiledAt || null,
      startedAt: this.startedAt || null,
      drainingAt: this.drainingAt || null,
      closedAt: this.closedAt || null,
      lastError: safeError(this.lastError),
    };
  }

  doctor() {
    const diagnostics = [];

    for (const protocol of RUNTIME_PROTOCOLS) {
      if (!this.options.protocols[protocol]) continue;
      if (!this.runtimes[protocol]) {
        const deferred = protocol === 'ws'
          && this.options.runtimeLifecycle.websocket.deferred;
        diagnostics.push({
          level: deferred ? 'info' : this._protocolRequired(protocol) ? 'error' : 'warning',
          code: deferred ? 'ROUTE_RUNTIME_STANDBY' : 'ROUTE_RUNTIME_MISSING',
          protocol,
          message: deferred
            ? 'WebSocket routes are compiled and waiting for the provider-owned runtime.'
            : `${protocol} route runtime is unavailable.`,
        });
      }
    }

    if (this.options.protocols.http && !this.httpRouter) {
      diagnostics.push({
        level: this.options.files.http.required ? 'error' : 'warning',
        code: 'HTTP_ROUTE_REGISTRY_MISSING',
        protocol: 'http',
        message: 'The HTTP router is unavailable for the unified route manifest.',
      });
    }

    if (
      this.runtimes.ws
      && this.ws.attached
      && this.ws.runtime !== this.runtimes.ws
    ) {
      diagnostics.push({
        level: 'error',
        code: 'WS_ROUTE_RUNTIME_IDENTITY_MISMATCH',
        protocol: 'ws',
        message: 'WsRouter is attached to a different runtime than the route manager records.',
        details: {
          expected: runtimeIdentity(this.runtimes.ws),
          actual: runtimeIdentity(this.ws.runtime),
        },
      });
    }

    if (this.options.production && !this.options.freeze) {
      diagnostics.push({
        level: 'warning',
        code: 'ROUTE_TABLE_NOT_FROZEN',
        message: 'Production route tables should be frozen.',
      });
    }

    if (this.options.production && this.options.development.reload) {
      diagnostics.push({
        level: 'warning',
        code: 'ROUTE_RELOAD_ENABLED_IN_PRODUCTION',
        message: 'Development route reload should be disabled in production.',
      });
    }

    return {
      ok: !diagnostics.some((item) => item.level === 'error'),
      state: this.state,
      diagnostics,
      health: this.health(),
      routes: this.list(),
    };
  }

  snapshot() {
    return {
      ...this.health(),
      loaded: safeClone(this.loadResult),
      manifest: this.manifestRegistry.snapshot(),
      metrics: this.metrics(),
      websocket: this.ws.snapshot?.() || this.ws.health(),
      runtimes: {
        http: describeRuntime(this.httpRouter),
        ws: describeRuntime(this.runtimes.ws),
        tcp: describeRuntime(this.runtimes.tcp),
        udp: describeRuntime(this.runtimes.udp),
      },
      options: safeClone({
        production: this.options.production,
        required: this.options.required,
        protocols: this.options.protocols,
        files: this.options.files,
        freeze: this.options.freeze,
        disabledProtocolPolicy: this.options.disabledProtocolPolicy,
        runtimeLifecycle: this.options.runtimeLifecycle,
      }),
    };
  }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    if (this.state === 'closed') return Promise.resolve(this);

    let tracked;
    tracked = (async () => {
      await this.beginDrain({ reason: options.reason || 'route-manager-close' });
      this.state = 'closing';

      const idle = await this.waitForIdle(options.timeoutMs ?? 30_000, {
        throwOnTimeout: options.throwOnTimeout === true,
        pollMs: options.pollMs,
      });

      const results = await Promise.allSettled([
        this.ws.close(),
        this.tcp.close(),
        this.udp.close(),
      ]);
      const failures = results
        .map((result, index) => ({ result, protocol: RUNTIME_PROTOCOLS[index] }))
        .filter(({ result }) => result.status === 'rejected');

      this.state = 'closed';
      this.closedAt = Date.now();
      this.emit('closed', { at: this.closedAt, idle, failures: failures.length });

      if (failures.length && options.throwOnError === true) {
        throw new AggregateError(
          failures.map(({ result }) => result.reason),
          'One or more protocol route adapters failed to close.',
        );
      }
      return this;
    })().finally(() => {
      if (this._closePromise === tracked) this._closePromise = null;
    });

    this._closePromise = tracked;
    return tracked;
  }

  async [Symbol.asyncDispose]() {
    await this.close();
  }

  _protocolRequired(protocol) {
    return this.options.protocols[protocol]
      && this.options.files[protocol]?.required === true;
  }

  _detachAll() {
    for (const protocol of [...RUNTIME_PROTOCOLS].reverse()) {
      try { this[protocol]?.detach?.(); } catch {}
    }
  }
}

function normalize(options) {
  const source = options.config || options;
  const protocols = {
    http: source.protocols?.http !== false,
    ws: source.protocols?.ws !== false && source.protocols?.websocket !== false,
    tcp: source.protocols?.tcp !== false,
    udp: source.protocols?.udp !== false,
  };

  const files = {
    http: normalizeFile(source.files?.http, 'routes/web.js'),
    ws: normalizeFile(source.files?.ws, 'routes/ws.js'),
    tcp: normalizeFile(source.files?.tcp, 'routes/tcp.js'),
    udp: normalizeFile(source.files?.udp, 'routes/udp.js'),
  };

  return {
    enabled: source.enabled !== false,
    required: source.required === true,
    production: source.production === true || process.env.NODE_ENV === 'production',
    failFast: source.failFast === true,
    freeze: source.freeze === true,
    duplicatePolicy: source.duplicatePolicy || 'error',
    detectGlobalNameConflicts: source.detectGlobalNameConflicts !== false,
    disabledProtocolPolicy: source.disabledProtocolPolicy || 'skip',
    runtimeLifecycle: {
      websocket: {
        deferred: source.runtimeLifecycle?.websocket?.deferred !== false,
        observeManager: source.runtimeLifecycle?.websocket?.observeManager !== false,
        attachTimeoutMs: positiveInteger(
          source.runtimeLifecycle?.websocket?.attachTimeoutMs,
          15_000,
        ),
        requireIdentityMatch: source.runtimeLifecycle?.websocket?.requireIdentityMatch !== false,
        historyLimit: positiveInteger(
          source.runtimeLifecycle?.websocket?.historyLimit,
          32,
        ),
      },
    },
    rootPath: source.rootPath || options.app?.rootPath || process.cwd(),
    protocols,
    files,
    middleware: {
      maxDepth: positiveInteger(source.middleware?.maxDepth, 128),
      timeoutMs: nonNegativeInteger(source.middleware?.timeoutMs, 30_000),
    },
    limits: {
      routeTimeoutMs: nonNegativeInteger(source.limits?.routeTimeoutMs, 30_000),
      wsPayloadBytes: positiveInteger(source.limits?.wsPayloadBytes, 512 * 1024),
      tcpPayloadBytes: positiveInteger(source.limits?.tcpPayloadBytes, 1024 * 1024),
      udpPayloadBytes: positiveInteger(source.limits?.udpPayloadBytes, 256 * 1024),
      udpResponseBytes: nonNegativeInteger(source.limits?.udpResponseBytes, 256 * 1024),
    },
    observability: source.observability || {
      enabled: true,
      prefix: 'rawnode_routes',
    },
    development: {
      reload: source.development?.reload !== false,
      ...(source.development || {}),
    },
    security: {
      enforceRoot: source.security?.enforceRoot === true,
      allowAbsolutePaths: source.security?.allowAbsolutePaths === true,
      allowedExtensions: Array.isArray(source.security?.allowedExtensions)
        ? source.security.allowedExtensions
        : ['.js', '.mjs'],
      maxPathBytes: positiveInteger(source.security?.maxPathBytes, 4_096),
      maxRouteFiles: positiveInteger(source.security?.maxRouteFiles, 16),
    },
    middlewareAliases: source.middlewareAliases || {},
    protocolMiddlewareAliases: source.protocolMiddlewareAliases || {},
  };
}

function normalizeFile(value, fallback) {
  if (typeof value === 'string') {
    return { file: value, required: false, managed: false };
  }
  return {
    file: value?.file || fallback,
    required: value?.required === true,
    managed: value?.managed === true,
  };
}

function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

function nonNegativeInteger(value, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : fallback;
}

function describeRuntime(value) {
  if (!value) return { available: false, type: null };
  const constructor = value?.constructor?.name || typeof value;
  return {
    available: true,
    type: constructor,
    state: value.state || value.status || null,
  };
}

function safeError(error) {
  if (!error) return null;
  return {
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
  };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default ProtocolRouteManager;


