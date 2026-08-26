'use strict';

// src/routes/providers/ProtocolRouteServiceProvider.js
//
// Zero-dependency Foundation-compatible provider for RawNode protocol routes.
// The provider owns route configuration, compilation, runtime attachment,
// readiness, diagnostics and teardown. It never creates network listeners and
// never replaces the HTTP, WebSocket, TCP or UDP transport engines.

import path from 'node:path';
import { access, stat } from 'node:fs/promises';

import defaultConfig from '../../../config/routes.js';
import ProtocolRouteManager from '../ProtocolRouteManager.js';
import WebSocketRouteRuntimeCoordinator from '../ws/WebSocketRouteRuntimeCoordinator.js';
import { registerRouteCommands } from '../console/registerRouteCommands.js';
import { safeClone } from '../support/safe.js';

const PROVIDER_ID = 'rawnode.routes.server';
const PROVIDER_VERSION = '3.0.0-enterprise';
const COMMAND_TAG = 'console.command';
const PROTOCOLS = Object.freeze(['http', 'ws', 'tcp', 'udp']);
const RUNTIME_PROTOCOLS = Object.freeze(['ws', 'tcp', 'udp']);
const PROVIDER_STATES = new Set([
  'registered',
  'initializing',
  'standby',
  'booting',
  'loading',
  'compiling',
  'ready',
  'degraded',
  'reloading',
  'draining',
  'closing',
  'closed',
  'disabled',
  'failed',
]);
const PROVIDER_DEPENDENCIES = Object.freeze([
  'ConfigServiceProvider',
  'HttpServiceProvider',
  'WebSocketServiceProvider',
  'TcpServiceProvider',
  'UdpServiceProvider',
]);
const DEFAULT_RUNTIME_BINDINGS = Object.freeze({
  http: Object.freeze(['router', 'http.router']),
  wsManager: Object.freeze(['ws.manager', 'ws.runtime']),
  ws: Object.freeze(['ws', 'io', 'websocket']),
  tcpEvents: Object.freeze(['tcp', 'tcp.io', 'io.tcp']),
  tcpRpc: Object.freeze([
    'tcp.rpc.runtime',
    'tcp.express.runtime',
    'tcp.application',
  ]),
  udp: Object.freeze(['udp', 'udp.app', 'udp.router']),
});
const PROFILE_PRESETS = Object.freeze({
  compat: Object.freeze({
    failFast: false,
    strictConfig: false,
    freeze: false,
    doctorOnBoot: false,
    doctorFailFast: false,
    rollbackOnBootFailure: true,
  }),
  development: Object.freeze({
    failFast: false,
    strictConfig: false,
    freeze: false,
    doctorOnBoot: true,
    doctorFailFast: false,
    rollbackOnBootFailure: true,
  }),
  test: Object.freeze({
    failFast: true,
    strictConfig: true,
    freeze: false,
    doctorOnBoot: true,
    doctorFailFast: true,
    rollbackOnBootFailure: true,
  }),
  production: Object.freeze({
    failFast: true,
    strictConfig: true,
    freeze: true,
    doctorOnBoot: true,
    doctorFailFast: true,
    rollbackOnBootFailure: true,
  }),
  enterprise: Object.freeze({
    failFast: true,
    strictConfig: true,
    freeze: true,
    doctorOnBoot: true,
    doctorFailFast: true,
    rollbackOnBootFailure: true,
  }),
  strict: Object.freeze({
    failFast: true,
    strictConfig: true,
    freeze: true,
    doctorOnBoot: true,
    doctorFailFast: true,
    rollbackOnBootFailure: true,
  }),
});
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const SENSITIVE_KEY = /(?:secret|password|passwd|token|authorization|cookie|credential|private[_-]?key|api[_-]?key|pepper)/i;
const DUPLICATE_POLICIES = new Set(['error', 'replace', 'ignore']);
const DISABLED_PROTOCOL_POLICIES = new Set(['skip', 'compile', 'error']);
const ROUTE_MODULE_POLICIES = new Set(['auto', 'explicit', 'ignore']);
const SERVER_PHASE_PROVIDER_REFERENCES = Object.freeze([
  'HttpServerServiceProvider',
  'rawnode.unified.server',
  'UnifiedServerServiceProvider',
]);
const ALLOWED_ROUTE_EXTENSIONS = new Set(['.js', '.mjs']);
const PROMETHEUS_PREFIX_RE = /^[a-zA-Z_:][a-zA-Z0-9_:]*$/;

export class ProtocolRouteProviderError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'ProtocolRouteProviderError';
    this.code = options.code || 'PROTOCOL_ROUTE_PROVIDER_ERROR';
    this.phase = options.phase || 'provider';
    this.status = Number.isInteger(options.status) ? options.status : 500;
    this.details = options.details || null;
    this.expose = options.expose === true;
  }

  toJSON(options = {}) {
    const production = options.production !== false;
    return {
      name: this.name,
      code: this.code,
      phase: this.phase,
      status: this.status,
      message: this.expose || !production ? this.message : 'Route provider failure',
      ...(!production && this.details ? { details: redact(this.details) } : {}),
    };
  }
}

/**
 * Framework integration for src/routes/http, src/routes/ws, src/routes/tcp and
 * src/routes/udp.
 *
 * The manager is resolved during init so route facades and application route
 * files mutate the same registries that will be attached to the real protocol
 * runtimes during boot. Route modules must load after the protocol providers but
 * before HttpServerServiceProvider calls runtime.ready() and before Unified starts
 * accepting traffic.
 */
export class ProtocolRouteServiceProvider {
  static providerId = PROVIDER_ID;
  static version = PROVIDER_VERSION;
  static dependencies = ['app'];
  static optionalDependsOn = PROVIDER_DEPENDENCIES;
  static after = PROVIDER_DEPENDENCIES;
  static before = SERVER_PHASE_PROVIDER_REFERENCES;

  // Preserve the original working route-load phase: protocol runtimes are
  // registered/booted first, application route modules are then imported, and
  // only afterward may HttpServerServiceProvider call runtime.ready().
  static priority = 10;
  static provides = Object.freeze([
    'routes',
    'routes.provider',
    'routes.server.provider',
    'routes.manager',
    'routes.config',
    'routes.http',
    'routes.ws',
    'routes.ws.runtime.coordinator',
    'routes.ws.runtime.health',
    'routes.ws.runtime.ensure',
    'routes.ws.runtime.identity',
    'routes.tcp',
    'routes.udp',
    'routes.loader',
    'routes.compiler',
    'routes.controllerResolver',
    'routes.middlewareResolver',
    'routes.manifest',
    'routes.metrics.registry',
    'routes.boot',
    'routes.reload',
    'routes.drain',
    'routes.close',
    'routes.list',
    'routes.named',
    'routes.health',
    'routes.readiness',
    'routes.liveness',
    'routes.metrics',
    'routes.prometheus',
    'routes.snapshot',
    'routes.fingerprint',
    'routes.doctor',
  ]);
  static capabilities = Object.freeze([
    'routing.http',
    'routing.websocket',
    'routing.tcp',
    'routing.udp',
    'routing.manifest',
    'routing.readiness',
    'routing.reload',
    'routing.observability',
  ]);

  constructor(app) {
    this.app = app;
    this._manager = null;
    this._settings = null;
    this._bootPromise = null;
    this._reloadPromise = null;
    this._drainPromise = null;
    this._closePromise = null;
    this._readinessRegistry = null;
    this._readinessNames = [];
    this._state = 'registered';
    this._lastError = null;
    this._bootedAt = 0;
    this._closedAt = 0;
    this._runtimeResolution = null;
    this._bootstrapLoadResult = null;
    this._managerListeners = [];
    this._wsRuntimeManager = null;
    this._wsRuntimeCoordinator = null;
  }

  register() {
    const app = this.app;

    bindInstance(app, 'routes.provider', this);
    bindInstance(app, 'routes.server.provider', this);
    bindSingleton(app, 'routes.config', () => publicConfig(this.settings()));
    bindSingleton(app, 'routes.manager', () => this.manager());
    bindAlias(app, 'routes', 'routes.manager');
    bindAlias(app, 'protocol.routes', 'routes.manager');
    bindAlias(app, 'routes.server', 'routes.manager');

    bindSingleton(app, 'routes.http', () => this.manager().httpRouter);
    bindSingleton(app, 'routes.ws', () => this.manager().ws);
    bindSingleton(app, 'routes.ws.runtime.coordinator', () => this.webSocketRuntimeCoordinator());
    bindSingleton(app, 'routes.ws.runtime.health', () => () => this.webSocketRuntimeHealth());
    bindSingleton(app, 'routes.ws.runtime.ensure', () => (runtime, options = {}) => this.ensureWebSocketRuntime(runtime, options));
    bindSingleton(app, 'routes.ws.runtime.identity', () => () => this.webSocketRuntimeHealth().runtimeIdentity);
    bindSingleton(app, 'routes.tcp', () => this.manager().tcp);
    bindSingleton(app, 'routes.udp', () => this.manager().udp);

    bindSingleton(app, 'router.http', () => this.manager().httpRouter);
    bindSingleton(app, 'router.ws', () => this.manager().ws);
    bindSingleton(app, 'router.tcp', () => this.manager().tcp);
    bindSingleton(app, 'router.udp', () => this.manager().udp);

    bindSingleton(app, 'routes.loader', () => this.manager().loader);
    bindSingleton(app, 'routes.compiler', () => this.manager().compiler);
    bindSingleton(app, 'routes.controllerResolver', () => this.manager().controllerResolver);
    bindSingleton(app, 'routes.middlewareResolver', () => this.manager().middlewareResolver);
    bindSingleton(app, 'routes.manifest', () => this.manager().manifestRegistry);
    bindSingleton(app, 'routes.metrics.registry', () => this.manager().metricsRegistry);

    bindSingleton(app, 'routes.boot', () => (options = {}) => this.boot(options));
    bindSingleton(app, 'routes.start', () => (options = {}) => this.boot(options));
    bindSingleton(app, 'routes.reload', () => (options = {}) => this.reload(options));
    bindSingleton(app, 'routes.drain', () => (options = {}) => this.beginDrain(options));
    bindSingleton(app, 'routes.waitForIdle', () => (timeoutMs, options = {}) => this.waitForIdle(timeoutMs, options));
    bindSingleton(app, 'routes.close', () => (options = {}) => this.close(options));
    bindSingleton(app, 'routes.list', () => (options = {}) => this.manager().list(options));
    bindSingleton(app, 'routes.named', () => (name) => this.manager().named(name));
    bindSingleton(app, 'routes.health', () => () => this.health());
    bindSingleton(app, 'routes.ready', () => () => this.readiness());
    bindSingleton(app, 'routes.readiness', () => () => this.readiness());
    bindSingleton(app, 'routes.liveness', () => () => this.liveness());
    bindSingleton(app, 'routes.metrics', () => (format = 'snapshot') => this.manager().metrics(format));
    bindSingleton(app, 'routes.prometheus', () => () => this.manager().prometheus());
    bindSingleton(app, 'routes.snapshot', () => () => this.snapshot());
    bindSingleton(app, 'routes.fingerprint', () => () => this.manager().fingerprint());
    bindSingleton(app, 'routes.doctor', () => (options = {}) => this.doctor(options));
    bindSingleton(app, 'routes.provider.state', () => () => this.providerState());

    bindSingleton(app, 'routes.health.handler', () => this._jsonHandler(() => this.health()));
    bindSingleton(app, 'routes.ready.handler', () => this._jsonHandler(() => this.readiness()));
    bindSingleton(app, 'routes.liveness.handler', () => this._jsonHandler(() => this.liveness()));
    bindSingleton(app, 'routes.metrics.handler', () => this._metricsHandler());

    const settings = this.settings();
    if (settings.commands.enabled !== false) registerRouteCommands(app);

    for (const key of [
      'routes',
      'routes.manager',
      'routes.http',
      'routes.ws',
      'routes.ws.runtime.coordinator',
      'routes.tcp',
      'routes.udp',
      'router.http',
      'router.ws',
      'router.tcp',
      'router.udp',
    ]) {
      tag(app, key, 'routes', 'routing', 'rawnode');
    }

    for (const key of [
      'routes.health',
      'routes.ready',
      'routes.readiness',
      'routes.liveness',
    ]) {
      tag(app, key, 'health', 'readiness', 'routes');
    }

    for (const key of [
      'routes.metrics',
      'routes.prometheus',
      'routes.snapshot',
      'routes.doctor',
      'routes.fingerprint',
    ]) {
      tag(app, key, 'observability', 'routes');
    }

    this._installApplicationHelpers();
    this._emit('routes:provider:registered', {
      providerId: PROVIDER_ID,
      version: PROVIDER_VERSION,
      settings: publicConfig(settings),
    });
  }

  init() {
    this._setState('initializing');
    this.manager();
    this.webSocketRuntimeCoordinator().start({ activate: false });
    this._setState(this.settings().enabled ? 'standby' : 'disabled');
  }

  settings() {
    if (this._settings) return this._settings;

    const config = safeResolve(this.app, 'config', null);
    const explicit = configGet(config, 'routes', null);
    const rootPath = path.resolve(this.app?.rootPath || process.cwd());
    const merged = deepMerge(defaultConfig, isPlainObject(explicit) ? explicit : {});
    this._settings = normalizeSettings(merged, rootPath);

    const validation = validateSettings(this._settings);
    if (!validation.ok && this._settings.strictConfig) {
      throw new ProtocolRouteProviderError(
        `Invalid route provider configuration:\n- ${validation.errors.join('\n- ')}`,
        {
          code: 'ROUTE_PROVIDER_CONFIG_INVALID',
          phase: 'configuration',
          details: validation,
        },
      );
    }

    return this._settings;
  }

  manager() {
    if (this._manager) return this._manager;

    const settings = this.settings();
    const resolved = this._resolveRuntimes(settings, {
      eagerWebSocket: false,
    });
    this._runtimeResolution = resolved.report;
    this._wsRuntimeManager = resolved.wsManager || null;

    this._manager = new ProtocolRouteManager({
      app: this.app,
      container: this.app?.container || this.app,
      config: settings,
      httpRouter: resolved.values.http,
      ws: resolved.values.ws,
      tcp: resolved.values.tcp,
      udp: resolved.values.udp,
    });
    this._bridgeManagerEvents(this._manager);
    this.webSocketRuntimeCoordinator();
    return this._manager;
  }

  webSocketRuntimeCoordinator() {
    if (this._wsRuntimeCoordinator) return this._wsRuntimeCoordinator;

    const settings = this.settings();
    const manager = this._manager || this.manager();
    const wsManager = this._wsRuntimeManager || this._resolveWebSocketManager(settings);
    this._wsRuntimeManager = wsManager;

    this._wsRuntimeCoordinator = new WebSocketRouteRuntimeCoordinator({
      manager: wsManager,
      router: manager.ws,
      required: settings.protocols.ws && settings.files.ws.required,
      attachTimeoutMs: settings.runtimeLifecycle.websocket.attachTimeoutMs,
      historyLimit: settings.runtimeLifecycle.websocket.historyLimit,
      logger: safeResolve(this.app, 'logger', console),
      onAttached: (runtime, metadata) => {
        manager.acceptRuntimeAttachment('ws', runtime, {
          ...metadata,
          source: metadata?.metadata?.source || metadata?.source || 'ws.manager',
        });
      },
    });

    this._wsRuntimeCoordinator.on('state', ({ state }) => {
      this._emit('routes:ws:runtime-state', {
        state,
        health: this._wsRuntimeCoordinator.health(),
      });
    });
    this._wsRuntimeCoordinator.on('attachFailed', (failure) => {
      this._lastError = failure?.error || failure;
      this._emit('routes:ws:runtime-attach-failed', failure);
    });
    this._wsRuntimeCoordinator.start({ activate: false });
    return this._wsRuntimeCoordinator;
  }

  _resolveWebSocketManager(settings = this.settings()) {
    if (settings.runtimeLifecycle.websocket.observeManager === false) return null;
    const candidates = mergeCandidates(
      settings.runtimeBindings.wsManager,
      DEFAULT_RUNTIME_BINDINGS.wsManager,
    );
    return resolveFirstDetailed(this.app, candidates).value || null;
  }

  async ensureWebSocketRuntime(runtime, options = {}) {
    const settings = this.settings();
    if (!settings.protocols.ws) {
      return {
        ok: true,
        ready: true,
        skipped: true,
        reason: 'websocket-routes-disabled',
      };
    }

    const coordinator = this.webSocketRuntimeCoordinator();
    coordinator.setRouter(this.manager().ws, { detachPrevious: false });
    await coordinator.activate();
    await coordinator.ensureAttached(runtime, {
      source: options.source || options.reason || 'explicit-runtime-ensure',
      reason: options.reason || 'explicit-runtime-ensure',
      managerGeneration: options.managerGeneration || null,
    });

    if (options.wait !== false) {
      await coordinator.waitUntilAttached({
        runtime,
        timeoutMs: options.timeoutMs || settings.runtimeLifecycle.websocket.attachTimeoutMs,
      });
    }

    const health = coordinator.health();
    if (
      settings.runtimeLifecycle.websocket.requireIdentityMatch
      && !coordinator.identityMatches(runtime)
    ) {
      throw new ProtocolRouteProviderError(
        'WebSocket route runtime identity does not match the provider-owned runtime.',
        {
          code: 'WS_ROUTE_RUNTIME_IDENTITY_MISMATCH',
          phase: 'attachment',
          details: health,
        },
      );
    }
    return health;
  }

  webSocketRuntimeHealth() {
    return this._wsRuntimeCoordinator
      ? this._wsRuntimeCoordinator.health()
      : {
          ok: !this.settings().files.ws.required,
          ready: false,
          live: this._state !== 'closed',
          state: 'uninitialized',
          required: this.settings().files.ws.required,
        };
  }

  boot(options = {}) {
    if (this._state === 'ready') return Promise.resolve(this.manager());
    if (this._bootPromise) return this._bootPromise;
    if (this._state === 'closed' || this._state === 'closing') {
      return Promise.reject(new ProtocolRouteProviderError(
        'Route provider is closed and cannot be booted again.',
        {
          code: 'ROUTE_PROVIDER_CLOSED',
          phase: 'boot',
        },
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
    const settings = this.settings();
    if (!settings.enabled) {
      this._setState('disabled');
      this._registerReadiness(settings);
      return this.manager();
    }

    this._setState('booting');
    this._registerReadiness(settings);
    this._emit('routes:provider:booting', {
      providerId: PROVIDER_ID,
      protocols: settings.protocols,
    });

    try {
      this.refreshRuntimes();
      if (settings.provider.doctorOnBoot !== false) {
        const preflight = await this.doctor({
          deep: settings.provider.doctorDeepOnBoot,
          phase: 'preflight',
        });

        if (!preflight.ok && (settings.provider.doctorFailFast || settings.failFast || settings.required)) {
          throw new ProtocolRouteProviderError(
            'Route provider preflight failed.',
            {
              code: 'ROUTE_PROVIDER_PREFLIGHT_FAILED',
              phase: 'preflight',
              details: preflight,
            },
          );
        }
      }

      this._bootstrapLoadResult = await this._loadBootstrapFiles({
        reload: false,
      });

      const manager = await withTimeout(
        this.manager().boot({
          ...options,
          throwOnError: settings.failFast || settings.required,
        }),
        settings.lifecycle.bootTimeoutMs,
        'Protocol route boot',
        'ROUTE_PROVIDER_BOOT_TIMEOUT',
      );

      const coordinator = this.webSocketRuntimeCoordinator();
      coordinator.setRouter(manager.ws, { detachPrevious: false });
      await coordinator.activate();

      let health = manager.health();
      const deferredWebSocketStandby =
        health.compiled === true
        && health.state === 'standby'
        && settings.protocols.ws === true
        && settings.runtimeLifecycle.websocket.deferred === true
        && coordinator.health().state === 'standby';

      if (!health.ready && !deferredWebSocketStandby) {
        const error = manager.lastError || new ProtocolRouteProviderError(
          'Protocol route manager did not become ready.',
          {
            code: 'PROTOCOL_ROUTES_NOT_READY',
            phase: 'boot',
            details: {
              health,
              websocketRuntime: coordinator.health(),
            },
          },
        );
        if (settings.required || settings.failFast) throw error;
      }

      health = manager.health();

      if (settings.expectedFingerprint && health.fingerprint !== settings.expectedFingerprint) {
        throw new ProtocolRouteProviderError(
          'The compiled route fingerprint does not match ROUTES_EXPECTED_FINGERPRINT.',
          {
            code: 'ROUTE_FINGERPRINT_MISMATCH',
            phase: 'boot',
            details: {
              expected: settings.expectedFingerprint,
              actual: health.fingerprint,
            },
          },
        );
      }

      this._bootedAt ||= Date.now();
      this._setState(
        health.ready
          ? 'ready'
          : deferredWebSocketStandby
            ? 'standby'
            : 'degraded',
      );

      if (settings.bootSummary !== false) this._logSummary(manager);
      this._emit(
        health.ready
          ? 'routes:provider:ready'
          : deferredWebSocketStandby
            ? 'routes:provider:standby'
            : 'routes:provider:degraded',
        this.snapshot(),
      );
      return manager;
    } catch (cause) {
      this._lastError = cause;
      this._setState('failed');

      if (settings.provider.rollbackOnBootFailure !== false && this._manager) {
        await withTimeout(
          this._manager.close({
            timeoutMs: settings.lifecycle.rollbackTimeoutMs,
            throwOnError: false,
          }),
          settings.lifecycle.rollbackTimeoutMs,
          'Protocol route rollback',
          'ROUTE_PROVIDER_ROLLBACK_TIMEOUT',
        ).catch(() => {});
      }

      const failure = safeError(
        cause,
        {
          production: settings.production,
          includeStack: !settings.production,
          maxDepth: 12,
        },
      );

      /*
       * Always emit the complete bounded cause chain before fail-fast rethrows.
       * The Bootstrapper's Error inspection may collapse nested causes to
       * `[Error]`, which previously hid the actual module/controller/import that
       * failed while evaluating routes/web.js.
       */
      safeLog(
        this.app,
        'error',
        '[RouteServiceProvider] Route boot failed.',
        failure,
      );

      const wrapped = cause instanceof ProtocolRouteProviderError
        ? cause
        : new ProtocolRouteProviderError(
          'Protocol route provider failed during boot.',
          {
            code: cause?.code || 'ROUTE_PROVIDER_BOOT_FAILED',
            phase: 'boot',
            cause,
            details: failure,
          },
        );

      this._emit('routes:provider:failed', {
        error: safeError(wrapped),
        health: this.health(),
      });

      if (settings.required || settings.failFast) throw wrapped;
      safeLog(this.app, 'error', '[RouteServiceProvider] Protocol routes entered degraded mode.', wrapped);
      this._setState('degraded');
      return this.manager();
    }
  }

  refreshRuntimes() {
    const resolved = this._resolveRuntimes(this.settings(), {
      eagerWebSocket: false,
    });
    this._runtimeResolution = resolved.report;
    if (resolved.wsManager) {
      this._wsRuntimeManager = resolved.wsManager;
    }
    this.manager().setRuntimes(resolved.values);
    return resolved;
  }

  reload(options = {}) {
    if (this._reloadPromise) return this._reloadPromise;
    let tracked;
    tracked = this._reload(options).finally(() => {
      if (this._reloadPromise === tracked) this._reloadPromise = null;
    });
    this._reloadPromise = tracked;
    return tracked;
  }

  async _reload(options) {
    const settings = this.settings();
    if (settings.production || settings.development.reload !== true) {
      throw new ProtocolRouteProviderError(
        'Route reload is disabled in this environment.',
        {
          code: 'ROUTE_RELOAD_DISABLED',
          phase: 'reload',
          status: 409,
          expose: true,
        },
      );
    }

    this._setState('reloading');
    this.refreshRuntimes();

    try {
      const manager = await withTimeout(
        this.manager().reload(options),
        settings.lifecycle.reloadTimeoutMs,
        'Protocol route reload',
        'ROUTE_PROVIDER_RELOAD_TIMEOUT',
      );

      const coordinator = this.webSocketRuntimeCoordinator();
      coordinator.setRouter(manager.ws, { detachPrevious: false });
      await coordinator.activate();

      const health = manager.health();
      this._setState(health.ready ? 'ready' : 'standby');
      this._emit('routes:provider:reloaded', this.snapshot());
      return manager;
    } catch (cause) {
      this._lastError = cause;
      this._setState(this.manager().health().ready ? 'ready' : 'degraded');
      this._emit('routes:provider:reload-failed', { error: safeError(cause) });
      throw cause;
    }
  }

  beginDrain(options = {}) {
    if (this._drainPromise) return this._drainPromise;
    let tracked;
    tracked = (async () => {
      if (this._state === 'closed' || this._state === 'closing') return this;
      this._setState('draining');
      await this.manager().beginDrain({
        reason: options.reason || 'provider-drain',
      });
      this._emit('routes:provider:draining', this.snapshot());
      return this;
    })().finally(() => {
      if (this._drainPromise === tracked) this._drainPromise = null;
    });
    this._drainPromise = tracked;
    return tracked;
  }

  waitForIdle(timeoutMs = this.settings().lifecycle.idleTimeoutMs, options = {}) {
    if (!this._manager) return Promise.resolve(true);
    return this._manager.waitForIdle(timeoutMs, options);
  }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    if (this._state === 'closed') return Promise.resolve(this);

    let tracked;
    tracked = this._close(options).finally(() => {
      if (this._closePromise === tracked) this._closePromise = null;
    });
    this._closePromise = tracked;
    return tracked;
  }

  async _close(options) {
    const settings = this.settings();
    this._setState('closing');
    this._unregisterReadiness();

    let closeError = null;
    try {
      if (this._wsRuntimeCoordinator) {
        await this._wsRuntimeCoordinator.close({
          reason: options.reason || 'provider-teardown',
          detach: true,
        });
      }
      if (this._manager) {
        await withTimeout(
          this._manager.close({
            timeoutMs: options.timeoutMs ?? settings.lifecycle.idleTimeoutMs,
            throwOnTimeout: options.throwOnTimeout === true,
            throwOnError: options.throwOnError === true,
            reason: options.reason || 'provider-teardown',
          }),
          options.timeoutMs ?? settings.lifecycle.shutdownTimeoutMs,
          'Protocol route shutdown',
          'ROUTE_PROVIDER_SHUTDOWN_TIMEOUT',
        );
      }
    } catch (error) {
      closeError = error;
      this._lastError = error;
      safeLog(this.app, 'warn', '[RouteServerServiceProvider] Route shutdown completed with an error.', error);
      if (options.throwOnError === true || settings.lifecycle.throwOnShutdownError) throw error;
    } finally {
      this._removeManagerListeners();
      this._closedAt = Date.now();
      this._setState('closed');
      this._emit('routes:provider:closed', {
        at: this._closedAt,
        error: safeError(closeError),
      });
    }
    return this;
  }

  async teardown() {
    await this.close({ reason: 'provider-teardown' });
  }

  async shutdown() {
    await this.close({ reason: 'provider-shutdown' });
  }

  async [Symbol.asyncDispose]() {
    await this.close({ reason: 'async-dispose' });
  }

  health() {
    const settings = this.settings();
    const managerHealth = this._manager
      ? this._manager.health()
      : {
        ok: !settings.enabled && !settings.required,
        ready: false,
        live: true,
        state: settings.enabled ? this._state : 'disabled',
        routes: 0,
        active: 0,
        protocols: {},
      };

    const disabledOk = !settings.enabled && !settings.required;
    const ready = this._state === 'ready' && managerHealth.ready === true;

    return {
      ...managerHealth,
      ok: ready || disabledOk,
      ready,
      live: this._state !== 'closed',
      providerId: PROVIDER_ID,
      providerVersion: PROVIDER_VERSION,
      providerState: this._state,
      enabled: settings.enabled,
      required: settings.required,
      production: settings.production,
      bootedAt: this._bootedAt || null,
      closedAt: this._closedAt || null,
      runtimeResolution: safeClone(this._runtimeResolution),
      websocketRuntime: this.webSocketRuntimeHealth(),
      bootstrapFiles: safeClone(this._bootstrapLoadResult),
      lastProviderError: safeError(this._lastError),
      checkedAt: Date.now(),
    };
  }

  readiness() {
    const health = this.health();
    return {
      ...health,
      ok: health.ready === true || (!health.enabled && !health.required),
      check: 'readiness',
      checkedAt: Date.now(),
    };
  }

  liveness() {
    const terminalFailure = this._state === 'failed' && this.settings().required;
    return {
      ok: this._state !== 'closed' && !terminalFailure,
      live: this._state !== 'closed',
      state: this._state,
      providerId: PROVIDER_ID,
      checkedAt: Date.now(),
      lastError: safeError(this._lastError),
    };
  }

  providerState() {
    return {
      id: PROVIDER_ID,
      version: PROVIDER_VERSION,
      state: this._state,
      bootedAt: this._bootedAt || null,
      closedAt: this._closedAt || null,
      lastError: safeError(this._lastError),
    };
  }

  snapshot() {
    return {
      provider: this.providerState(),
      health: this.health(),
      manager: this._manager ? this._manager.snapshot() : null,
      configuration: publicConfig(this.settings()),
      runtimeResolution: safeClone(this._runtimeResolution),
      websocketRuntime: this._wsRuntimeCoordinator
        ? this._wsRuntimeCoordinator.snapshot()
        : null,
      bootstrapFiles: safeClone(this._bootstrapLoadResult),
    };
  }

  async doctor(options = {}) {
    const settings = this.settings();
    const diagnostics = [];
    const validation = validateSettings(settings);

    for (const message of validation.errors) {
      diagnostics.push({
        level: 'error',
        code: 'ROUTE_CONFIG_INVALID',
        message,
      });
    }
    for (const message of validation.warnings) {
      diagnostics.push({
        level: 'warning',
        code: 'ROUTE_CONFIG_WARNING',
        message,
      });
    }

    const runtime = this._runtimeResolution || this._resolveRuntimes(settings).report;
    for (const protocol of RUNTIME_PROTOCOLS) {
      if (!settings.protocols[protocol]) continue;
      const record = runtime[protocol];
      const required = settings.files[protocol]?.required === true;
      if (!record?.available) {
        const deferredWebSocket = protocol === 'ws'
          && settings.runtimeLifecycle.websocket.deferred
          && record?.manager?.available === true;
        diagnostics.push({
          level: deferredWebSocket
            ? 'info'
            : required || settings.disabledProtocolPolicy === 'error'
              ? 'error'
              : 'warning',
          code: deferredWebSocket
            ? 'WS_ROUTE_RUNTIME_STANDBY'
            : 'ROUTE_RUNTIME_MISSING',
          protocol,
          message: deferredWebSocket
            ? 'WebSocket route compilation is waiting for ws.manager to publish its provider-owned engine.'
            : `No existing ${protocol} runtime could be resolved.`,
          bindings: record?.candidates || [],
        });
      }
      if (record?.error) {
        diagnostics.push({
          level: 'error',
          code: 'ROUTE_RUNTIME_RESOLUTION_FAILED',
          protocol,
          message: record.error.message,
          binding: record.binding,
        });
      }
    }

    if (settings.protocols.http && !runtime.http?.available) {
      diagnostics.push({
        level: settings.files.http.required ? 'error' : 'warning',
        code: 'HTTP_ROUTE_REGISTRY_MISSING',
        protocol: 'http',
        message: 'The existing HTTP Router binding could not be resolved.',
        bindings: runtime.http?.candidates || [],
      });
    }

    if (settings.production && settings.files.http.managed !== true) {
      diagnostics.push({
        level: 'warning',
        code: 'HTTP_ROUTE_FILE_EXTERNAL_OWNER',
        protocol: 'http',
        message: 'routes/web.js is not managed by the route server provider. Ensure another provider loads it before Unified starts.',
      });
    }

    if (settings.production && settings.development.reload) {
      diagnostics.push({
        level: 'error',
        code: 'ROUTE_RELOAD_ENABLED_IN_PRODUCTION',
        message: 'Development route reload must be disabled in production.',
      });
    }

    if (settings.development.reloadHttp) {
      diagnostics.push({
        level: 'warning',
        code: 'HTTP_ROUTE_RELOAD_NOT_ATOMIC',
        protocol: 'http',
        message:
          'HTTP route reload is enabled even though the current HTTP registry ' +
          'does not expose atomic replacement semantics.',
      });
    }

    if (options.deep === true) {
      const fileDiagnostics = await inspectRouteFiles(settings);
      diagnostics.push(...fileDiagnostics);
    }

    const managerDoctor = this._manager ? this._manager.doctor() : null;
    if (managerDoctor?.diagnostics?.length) diagnostics.push(...managerDoctor.diagnostics);

    const result = {
      ok: !diagnostics.some((item) => item.level === 'error'),
      providerId: PROVIDER_ID,
      providerVersion: PROVIDER_VERSION,
      phase: options.phase || 'runtime',
      state: this._state,
      diagnostics: dedupeDiagnostics(diagnostics),
      health: this.health(),
      configuration: publicConfig(settings),
      runtimeResolution: safeClone(runtime),
      websocketRuntime: this.webSocketRuntimeHealth(),
      routes: this._manager ? this._manager.list() : [],
    };

    return result;
  }

  _resolveRuntimes(settings, options = {}) {
    const bindings = settings.runtimeBindings;
    const http = resolveFirstDetailed(
      this.app,
      mergeCandidates(bindings.http, DEFAULT_RUNTIME_BINDINGS.http),
    );

    const wsManagerRecord = resolveFirstDetailed(
      this.app,
      mergeCandidates(bindings.wsManager, DEFAULT_RUNTIME_BINDINGS.wsManager),
    );
    const wsManager = wsManagerRecord.value || null;
    let wsValue = peekWebSocketEngine(wsManager);
    let wsRecord = {
      value: wsValue,
      binding: wsValue ? `${wsManagerRecord.binding}.peekEngine()` : null,
      candidates: wsManagerRecord.candidates,
      error: wsManagerRecord.error,
    };

    // Compatibility fallback for older applications that expose only `ws`.
    // Current Foundation applications expose ws.manager, so this path is not
    // used and route compilation remains side-effect-free.
    if (!wsManager && options.allowLegacyWebSocketFallback !== false) {
      wsRecord = resolveFirstDetailed(
        this.app,
        mergeCandidates(bindings.ws, DEFAULT_RUNTIME_BINDINGS.ws),
      );
      wsValue = wsRecord.value;
    }

    const udp = resolveFirstDetailed(
      this.app,
      mergeCandidates(bindings.udp, DEFAULT_RUNTIME_BINDINGS.udp),
    );
    const tcpEvents = resolveFirstDetailed(
      this.app,
      mergeCandidates(bindings.tcpEvents, DEFAULT_RUNTIME_BINDINGS.tcpEvents),
    );
    let tcpRpc = resolveFirstDetailed(
      this.app,
      mergeCandidates(bindings.tcpRpc, DEFAULT_RUNTIME_BINDINGS.tcpRpc),
    );

    if (!tcpRpc.value && !tcpRpc.error) {
      const configured = this._resolveConfiguredTcpRouter();
      if (configured) {
        tcpRpc = {
          value: configured,
          binding: 'tcp.manager.router(configured-express-skin)',
          candidates: tcpRpc.candidates,
          error: null,
        };
      }
    }

    const tcp = tcpEvents.value && tcpRpc.value
      ? Object.freeze({ events: tcpEvents.value, rpc: tcpRpc.value })
      : (tcpEvents.value || tcpRpc.value || null);

    return {
      wsManager,
      values: {
        http: http.value,
        ws: wsValue,
        tcp,
        udp: udp.value,
      },
      report: {
        http: resolutionReport(http),
        ws: {
          ...resolutionReport(wsRecord),
          manager: resolutionReport(wsManagerRecord),
          sideEffectFree: !!wsManager,
        },
        tcp: {
          available: !!tcp,
          type: describeRuntime(tcp),
          events: resolutionReport(tcpEvents),
          rpc: resolutionReport(tcpRpc),
          candidates: Array.from(new Set([
            ...tcpEvents.candidates,
            ...tcpRpc.candidates,
          ])),
          error: safeError(tcpEvents.error || tcpRpc.error),
        },
        udp: resolutionReport(udp),
      },
    };
  }

  _resolveConfiguredTcpRouter() {
    const manager = safeResolve(this.app, 'tcp.manager', null);
    if (!manager || typeof manager.router !== 'function') return null;

    const settings = safeResolve(this.app, 'tcp.settings', null)
      || safeResolve(this.app, 'tcp.config', null);
    const defaultName = settings?.default || manager.defaultName || 'default';
    const connection = settings?.connections?.[defaultName] || null;

    // A manager router is listener-attached only when the configured server skin
    // is Express. Never create a detached transient RPC router silently.
    if (connection && String(connection.skin || '').toLowerCase() === 'express') {
      try { return manager.router(defaultName); }
      catch { return null; }
    }
    return null;
  }

  async _loadBootstrapFiles(options = {}) {
    const settings = this.settings();
    const entries = settings.bootstrapFiles
      .filter((entry) => {
        if (entry.enabled === false) return false;
        const protocol = entry.protocol || 'http';
        const protocolEnabled = settings.protocols[protocol] !== false;
        if (protocolEnabled) return true;
        if (settings.disabledProtocolPolicy === 'compile') return true;
        if (settings.disabledProtocolPolicy === 'error') {
          throw new ProtocolRouteProviderError(
            `Bootstrap route file '${entry.file}' targets disabled protocol '${protocol}'.`,
            {
              code: 'ROUTE_PROTOCOL_DISABLED',
              phase: 'loading',
              details: { protocol, file: entry.file },
            },
          );
        }
        return false;
      })
      .map((entry) => ({
        protocol: entry.protocol || 'http',
        file: entry.file,
        required: entry.required === true,
      }));

    if (!entries.length) return { loaded: [], skipped: [] };

    return await this.manager().loader.load(entries, {
      reload: options.reload === true,
      context: this.manager(),
      defaultExportPolicy:
        settings.moduleLoading.defaultExportPolicy,
    });
  }

  _registerReadiness(settings) {
    if (settings.readiness.enabled === false || this._readinessRegistry) return;

    const registry = safeResolve(this.app, 'app.readiness', null)
      || safeResolve(this.app, 'readiness', null);
    if (!registry || typeof registry.register !== 'function') return;

    registry.register(settings.readiness.name, () => this.readiness(), {
      critical: settings.readiness.critical === true,
      timeoutMs: settings.readiness.timeoutMs,
      tags: ['routes', 'readiness'],
    });
    this._readinessNames.push(settings.readiness.name);

    if (settings.readiness.liveness !== false) {
      registry.register(settings.readiness.livenessName, () => this.liveness(), {
        critical: false,
        timeoutMs: settings.readiness.timeoutMs,
        tags: ['routes', 'liveness'],
      });
      this._readinessNames.push(settings.readiness.livenessName);
    }

    this._readinessRegistry = registry;
  }

  _unregisterReadiness() {
    if (!this._readinessRegistry) return;
    for (const name of this._readinessNames.splice(0)) {
      try { this._readinessRegistry.unregister?.(name); }
      catch {}
    }
    this._readinessRegistry = null;
  }

  _bridgeManagerEvents(manager) {
    const on = (event, handler) => {
      manager.on(event, handler);
      this._managerListeners.push([event, handler]);
    };

    on('loading', (payload) => {
      this._setState('loading');
      this._emit('routes:loading', payload);
    });
    on('compiling', (payload) => {
      this._setState('compiling');
      this._emit('routes:compiling', payload);
    });
    on('ready', (snapshot) => this._emit('routes:ready', snapshot));
    on('reloaded', (snapshot) => this._emit('routes:reloaded', snapshot));
    on('reloading', (payload) => this._emit('routes:reloading', payload));
    on('reloadFailed', (error) => this._emit('routes:reload-failed', { error: safeError(error) }));
    on('draining', (payload) => this._emit('routes:draining', payload));
    on('protocolSkipped', (payload) => this._emit('routes:protocol-skipped', payload));
    on('protocolStandby', (payload) => {
      if (this._state !== 'booting' && this._state !== 'compiling') {
        this._setState('standby');
      }
      this._emit('routes:protocol-standby', payload);
    });
    on('runtimeAttached', (payload) => {
      const health = manager.health();
      if (health.ready) this._setState('ready');
      this._emit('routes:runtime-attached', payload);
      if (health.ready) this._emit('routes:provider:ready', this.snapshot());
    });
    on('routeError', (error) => this._emit('routes:error', safeError(error)));
    on('failed', (error) => this._emit('routes:failed', safeError(error)));
    on('closed', (payload) => this._emit('routes:closed', payload));
  }

  _removeManagerListeners() {
    if (!this._manager) return;
    for (const [event, handler] of this._managerListeners.splice(0)) {
      try { this._manager.off?.(event, handler); }
      catch {}
    }
  }

  _installApplicationHelpers() {
    const app = this.app;
    defineHelper(app, 'routes', () => this.manager());
    defineHelper(app, 'routeServer', () => this.manager());
    defineHelper(app, 'httpRoutes', () => this.manager().httpRouter);
    defineHelper(app, 'wsRoutes', () => this.manager().ws);
    defineHelper(app, 'tcpRoutes', () => this.manager().tcp);
    defineHelper(app, 'udpRoutes', () => this.manager().udp);
    defineHelper(app, 'routeHealth', () => this.health());
    defineHelper(app, 'routeReadiness', () => this.readiness());
  }

  _jsonHandler(factory) {
    return async (_req, res) => {
      const payload = await factory();
      const status = payload.ok ? 200 : 503;
      return sendJson(res, status, payload);
    };
  }

  _metricsHandler() {
    return async (_req, res) => {
      const body = this.manager().prometheus();
      return sendText(res, 200, body, 'text/plain; version=0.0.4; charset=utf-8');
    };
  }

  _setState(state) {
    if (!PROVIDER_STATES.has(state)) {
      throw new ProtocolRouteProviderError(
        `Unknown route provider state '${state}'.`,
        {
          code: 'ROUTE_PROVIDER_STATE_INVALID',
          phase: 'lifecycle',
        },
      );
    }
    if (this._state === state) return;
    const previous = this._state;
    this._state = state;
    this._emit('routes:provider:state', {
      previous,
      state,
      at: Date.now(),
    });
  }

  _emit(name, payload) {
    const events = safeResolve(this.app, 'events', null);
    try {
      if (typeof events?.dispatch === 'function') events.dispatch(name, payload);
      else if (typeof events?.emit === 'function') events.emit(name, payload);
    } catch {}
    try { this.app?.emit?.(name, payload); }
    catch {}
  }

  _logSummary(manager) {
    const health = manager.health();

    const level = health.ready
      ? 'info'
      : health.state === 'failed'
        ? 'error'
        : 'warn';

    const message = health.ready
      ? (
        `[RouteServiceProvider] ${health.routes} routes compiled ` +
        `(${health.fingerprint || 'unsealed'}).`
      )
      : (
        '[RouteServiceProvider] Route boot did not become ready: ' +
        `state=${health.state}, routes=${health.routes}.`
      );

    safeLog(
      this.app,
      level,
      message,
      {
        state: health.state,
        ready: health.ready === true,
        routes: health.routes,
        fingerprint: health.fingerprint || null,
        protocols: health.protocols,
        routeFiles: safeClone(
          manager.loadResult || null,
        ),
        bootstrapFiles: safeClone(
          this._bootstrapLoadResult,
        ),
        lastManagerError:
          health.lastError ||
          safeError(manager.lastError),
        lastProviderError:
          safeError(this._lastError),
      },
    );
  }
}

function normalizeSettings(input, rootPath) {
  const environment = String(
    input.environment
      || process.env.APP_ENV
      || process.env.NODE_ENV
      || 'development',
  ).toLowerCase();
  const production = input.production === true || environment === 'production';
  const requestedProfile = String(
    input.profile
      || (production ? 'production' : environment === 'test' ? 'test' : 'development'),
  ).toLowerCase();
  const profile = PROFILE_PRESETS[requestedProfile]
    ? requestedProfile
    : production ? 'production' : 'compat';
  const preset = PROFILE_PRESETS[profile];

  const source = deepMerge(preset, input);
  const protocols = {
    http: source.protocols?.http !== false,
    ws: source.protocols?.ws !== false && source.protocols?.websocket !== false,
    tcp: source.protocols?.tcp !== false,
    udp: source.protocols?.udp !== false,
  };

  const settings = {
    ...source,
    environment,
    profile,
    rootPath,
    production,
    enabled: source.enabled !== false,
    required: source.required === true,
    failFast: source.failFast ?? preset.failFast,
    strictConfig: source.strictConfig ?? preset.strictConfig,
    freeze: source.freeze ?? preset.freeze,
    bootSummary: source.bootSummary !== false,
    duplicatePolicy: source.duplicatePolicy || 'error',
    detectGlobalNameConflicts: source.detectGlobalNameConflicts !== false,
    disabledProtocolPolicy: source.disabledProtocolPolicy || 'skip',
    expectedFingerprint: nonEmpty(source.expectedFingerprint),
    protocols,
    files: {
      http: normalizeFile(source.files?.http, 'routes/web.js', true),
      ws: normalizeFile(source.files?.ws, 'routes/ws.js', false),
      tcp: normalizeFile(source.files?.tcp, 'routes/tcp.js', false),
      udp: normalizeFile(source.files?.udp, 'routes/udp.js', false),
    },
    bootstrapFiles: normalizeBootstrapFiles(source.bootstrapFiles ?? source.files?.bootstrap),
    middleware: {
      maxDepth: boundedInteger(source.middleware?.maxDepth, 128, 1, 1_024),
      timeoutMs: boundedInteger(source.middleware?.timeoutMs, 30_000, 0, 600_000),
    },
    limits: {
      routeTimeoutMs: boundedInteger(source.limits?.routeTimeoutMs, 30_000, 0, 600_000),
      wsPayloadBytes: boundedInteger(source.limits?.wsPayloadBytes, 512 * 1024, 1),
      tcpPayloadBytes: boundedInteger(source.limits?.tcpPayloadBytes, 1024 * 1024, 1),
      udpPayloadBytes: boundedInteger(source.limits?.udpPayloadBytes, 256 * 1024, 1),
      udpResponseBytes: boundedInteger(source.limits?.udpResponseBytes, 256 * 1024, 0),
    },
    observability: {
      enabled: source.observability?.enabled !== false,
      prefix: source.observability?.prefix || 'rawnode_routes',
      maxRoutes: boundedInteger(source.observability?.maxRoutes, 2_048, 16, 100_000),
      ...(source.observability || {}),
    },
    readiness: {
      enabled: source.readiness?.enabled !== false,
      critical: source.readiness?.critical === true || source.required === true,
      timeoutMs: boundedInteger(source.readiness?.timeoutMs, 2_000, 1, 60_000),
      name: source.readiness?.name || 'protocol.routes',
      liveness: source.readiness?.liveness !== false,
      livenessName: source.readiness?.livenessName || 'protocol.routes.liveness',
    },
    lifecycle: {
      bootTimeoutMs: boundedInteger(source.lifecycle?.bootTimeoutMs, 30_000, 1, 600_000),
      reloadTimeoutMs: boundedInteger(source.lifecycle?.reloadTimeoutMs, 30_000, 1, 600_000),
      rollbackTimeoutMs: boundedInteger(source.lifecycle?.rollbackTimeoutMs, 5_000, 1, 120_000),
      idleTimeoutMs: boundedInteger(source.lifecycle?.idleTimeoutMs, 30_000, 0, 600_000),
      shutdownTimeoutMs: boundedInteger(source.lifecycle?.shutdownTimeoutMs, 15_000, 1, 600_000),
      throwOnShutdownError: source.lifecycle?.throwOnShutdownError === true,
    },
    provider: {
      doctorOnBoot: source.provider?.doctorOnBoot ?? preset.doctorOnBoot,
      doctorDeepOnBoot: source.provider?.doctorDeepOnBoot === true,
      doctorFailFast: source.provider?.doctorFailFast ?? preset.doctorFailFast,
      rollbackOnBootFailure: source.provider?.rollbackOnBootFailure ?? preset.rollbackOnBootFailure,
    },
    moduleLoading: {
      defaultExportPolicy: String(
        source.moduleLoading?.defaultExportPolicy ||
        'auto',
      )
        .trim()
        .toLowerCase(),
    },
    security: {
      enforceRoot: source.security?.enforceRoot ?? production,
      allowAbsolutePaths: source.security?.allowAbsolutePaths === true,
      allowedExtensions: normalizeExtensions(source.security?.allowedExtensions),
      maxPathBytes: boundedInteger(source.security?.maxPathBytes, 4_096, 64, 65_536),
      maxRouteFiles: boundedInteger(source.security?.maxRouteFiles, 16, 1, 1_024),
    },
    runtimeLifecycle: {
      websocket: {
        deferred: source.runtimeLifecycle?.websocket?.deferred !== false,
        observeManager: source.runtimeLifecycle?.websocket?.observeManager !== false,
        attachTimeoutMs: boundedInteger(
          source.runtimeLifecycle?.websocket?.attachTimeoutMs,
          15_000,
          1,
          600_000,
        ),
        requireIdentityMatch: source.runtimeLifecycle?.websocket?.requireIdentityMatch !== false,
        historyLimit: boundedInteger(
          source.runtimeLifecycle?.websocket?.historyLimit,
          32,
          1,
          1_024,
        ),
      },
    },
    runtimeBindings: normalizeRuntimeBindings(source.runtimeBindings),
    development: {
      reload: source.development?.reload ?? !production,
      reloadHttp: source.development?.reloadHttp === true,
      reloadBootstrapFiles: source.development?.reloadBootstrapFiles === true,
    },
    commands: {
      enabled: source.commands?.enabled !== false,
    },
    middlewareAliases: isPlainObject(source.middlewareAliases) ? source.middlewareAliases : {},
    protocolMiddlewareAliases: isPlainObject(source.protocolMiddlewareAliases)
      ? source.protocolMiddlewareAliases
      : {},
  };

  return deepFreezePlain(settings);
}

function validateSettings(settings) {
  const errors = [];
  const warnings = [];

  if (!DUPLICATE_POLICIES.has(settings.duplicatePolicy)) {
    errors.push(`duplicatePolicy must be one of: ${Array.from(DUPLICATE_POLICIES).join(', ')}.`);
  }
  if (!DISABLED_PROTOCOL_POLICIES.has(settings.disabledProtocolPolicy)) {
    errors.push(`disabledProtocolPolicy must be one of: ${Array.from(DISABLED_PROTOCOL_POLICIES).join(', ')}.`);
  }
  if (!ROUTE_MODULE_POLICIES.has(settings.moduleLoading.defaultExportPolicy)) {
    errors.push(
      `moduleLoading.defaultExportPolicy must be one of: ${Array.from(ROUTE_MODULE_POLICIES).join(', ')}.`,
    );
  }
  if (!PROMETHEUS_PREFIX_RE.test(settings.observability.prefix)) {
    errors.push('observability.prefix must be a valid Prometheus metric prefix.');
  }
  if (settings.bootstrapFiles.length + PROTOCOLS.length > settings.security.maxRouteFiles) {
    errors.push(`Configured route files exceed security.maxRouteFiles (${settings.security.maxRouteFiles}).`);
  }
  if (settings.production && settings.freeze !== true) {
    warnings.push('Production route registries should be frozen after compilation.');
  }
  if (settings.production && settings.development.reload === true) {
    errors.push('development.reload must be false in production.');
  }
  if (settings.development.reloadHttp === true) {
    warnings.push(
      'development.reloadHttp is enabled even though the current HTTP router does not support atomic route replacement.',
    );
  }
  if (settings.production && settings.duplicatePolicy !== 'error') {
    warnings.push("Production duplicatePolicy should normally be 'error'.");
  }
  if (settings.protocols.ws && !settings.protocols.http && settings.files.ws.required) {
    warnings.push('WebSocket routes are required while HTTP routes are disabled; verify the WebSocket runtime is attached by another HTTP owner.');
  }
  return { ok: errors.length === 0, errors, warnings };
}

async function inspectRouteFiles(settings) {
  const diagnostics = [];
  const definitions = [
    ...settings.bootstrapFiles,
    ...PROTOCOLS.map((protocol) => ({ protocol, ...settings.files[protocol] })),
  ].filter((entry) => entry?.file && entry.enabled !== false);

  for (const entry of definitions) {
    const file = String(entry.file);
    const protocol = entry.protocol || 'http';
    const byteLength = Buffer.byteLength(file);

    if (byteLength > settings.security.maxPathBytes) {
      diagnostics.push({
        level: 'error',
        code: 'ROUTE_FILE_PATH_TOO_LONG',
        protocol,
        file,
        message: `Route file path exceeds ${settings.security.maxPathBytes} bytes.`,
      });
      continue;
    }

    const absolute = path.isAbsolute(file) ? path.normalize(file) : path.resolve(settings.rootPath, file);
    if (path.isAbsolute(file) && !settings.security.allowAbsolutePaths) {
      diagnostics.push({
        level: 'error',
        code: 'ROUTE_ABSOLUTE_PATH_FORBIDDEN',
        protocol,
        file: absolute,
        message: 'Absolute route-file paths are disabled.',
      });
      continue;
    }

    if (settings.security.enforceRoot && !insideRoot(settings.rootPath, absolute)) {
      diagnostics.push({
        level: 'error',
        code: 'ROUTE_FILE_OUTSIDE_ROOT',
        protocol,
        file: absolute,
        message: 'Route file resolves outside the application root.',
      });
      continue;
    }

    const extension = path.extname(absolute).toLowerCase();
    if (!settings.security.allowedExtensions.includes(extension)) {
      diagnostics.push({
        level: 'error',
        code: 'ROUTE_FILE_EXTENSION_FORBIDDEN',
        protocol,
        file: absolute,
        message: `Route-file extension '${extension || '(none)'}' is not allowed.`,
      });
      continue;
    }

    try {
      await access(absolute);
      const information = await stat(absolute);
      if (!information.isFile()) {
        diagnostics.push({
          level: 'error',
          code: 'ROUTE_FILE_NOT_REGULAR',
          protocol,
          file: absolute,
          message: 'Route path is not a regular file.',
        });
      }
    } catch (error) {
      diagnostics.push({
        level: entry.required ? 'error' : 'info',
        code: entry.required ? 'ROUTE_FILE_REQUIRED_MISSING' : 'ROUTE_FILE_OPTIONAL_MISSING',
        protocol,
        file: absolute,
        message: entry.required
          ? 'Required route file is unavailable.'
          : 'Optional route file is unavailable and will be skipped.',
        error: safeError(error),
      });
    }
  }

  return diagnostics;
}

function normalizeFile(value, fallback, managedDefault) {
  if (typeof value === 'string') {
    return {
      file: value,
      required: false,
      managed: managedDefault,
    };
  }
  return {
    file: nonEmpty(value?.file) || fallback,
    required: value?.required === true,
    managed: value?.managed ?? managedDefault,
  };
}

function normalizeBootstrapFiles(value) {
  const source = value == null
    ? [{ protocol: 'http', file: 'routes/docs.js', required: false, enabled: true }]
    : Array.isArray(value) ? value : [value];

  return source
    .map((entry) => {
      if (typeof entry === 'string') {
        return { protocol: 'http', file: entry, required: false, enabled: true };
      }
      if (!isPlainObject(entry) || !nonEmpty(entry.file)) return null;
      return {
        protocol: entry.protocol || 'http',
        file: String(entry.file),
        required: entry.required === true,
        enabled: entry.enabled !== false,
      };
    })
    .filter(Boolean);
}

function normalizeRuntimeBindings(value) {
  const source = isPlainObject(value) ? value : {};
  return {
    http: normalizeBindingList(source.http),
    wsManager: normalizeBindingList(source.wsManager),
    ws: normalizeBindingList(source.ws),
    tcpEvents: normalizeBindingList(source.tcpEvents),
    tcpRpc: normalizeBindingList(source.tcpRpc),
    udp: normalizeBindingList(source.udp),
  };
}

function normalizeBindingList(value) {
  if (Array.isArray(value)) return Array.from(new Set(value.map(String).map((item) => item.trim()).filter(Boolean)));
  if (typeof value === 'string' && value.trim()) return [value.trim()];
  return [];
}

function normalizeExtensions(value) {
  const source = Array.isArray(value) ? value : value ? String(value).split(',') : Array.from(ALLOWED_ROUTE_EXTENSIONS);
  const extensions = Array.from(new Set(source.map((item) => {
    const extension = String(item).trim().toLowerCase();
    return extension.startsWith('.') ? extension : `.${extension}`;
  }).filter(Boolean)));
  return extensions.length ? extensions : Array.from(ALLOWED_ROUTE_EXTENSIONS);
}

function mergeCandidates(configured, defaults) {
  return Array.from(new Set([
    ...(Array.isArray(configured) ? configured : []),
    ...defaults,
  ]));
}

function resolveFirstDetailed(app, candidates) {
  let firstError = null;
  let firstErrorBinding = null;

  for (const key of candidates) {
    // Containers that expose has() let us distinguish an absent optional
    // binding from a binding whose factory actually failed.
    if (hasBinding(app, key) === false) continue;
    try {
      const value = app?.resolve?.(key);
      if (value != null) {
        return {
          value,
          binding: key,
          candidates,
          error: null,
        };
      }
    } catch (error) {
      if (!firstError) {
        firstError = error;
        firstErrorBinding = key;
      }
    }
  }

  return {
    value: null,
    binding: firstErrorBinding,
    candidates,
    error: firstError,
  };
}

function hasBinding(app, key) {
  let supported = false;
  try {
    if (typeof app?.has === 'function') {
      supported = true;
      if (app.has(key)) return true;
    }
  } catch {}
  try {
    if (typeof app?.container?.has === 'function') {
      supported = true;
      if (app.container.has(key)) return true;
    }
  } catch {}
  return supported ? false : null;
}

function peekWebSocketEngine(manager) {
  if (!manager) return null;
  for (const method of ['peekEngine', 'currentEngine', 'peekRuntime']) {
    if (typeof manager[method] !== 'function') continue;
    try {
      const value = manager[method]();
      if (value) return value;
    } catch {}
  }
  return manager._engine || null;
}

function resolutionReport(result) {
  return {
    available: !!result.value,
    binding: result.binding || null,
    candidates: result.candidates,
    type: describeRuntime(result.value),
    error: safeError(result.error),
  };
}

function describeRuntime(value) {
  if (!value) return null;
  if (value.events || value.rpc) {
    return {
      composite: true,
      events: value.events?.constructor?.name || null,
      rpc: value.rpc?.constructor?.name || null,
    };
  }
  return value.constructor?.name || typeof value;
}

function insideRoot(root, file) {
  const relative = path.relative(path.resolve(root), path.resolve(file));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function publicConfig(value) {
  return redact(safeCloneForPublic(value));
}

function safeCloneForPublic(value, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object') {
    if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
    if (typeof value === 'bigint') return value.toString();
    return value;
  }
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((entry) => safeCloneForPublic(entry, seen));
  if (!isPlainObject(value)) return `[${value.constructor?.name || 'Object'}]`;
  const output = Object.create(null);
  for (const [key, entry] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    output[key] = safeCloneForPublic(entry, seen);
  }
  return output;
}

function redact(value, key = '', seen = new WeakSet()) {
  if (SENSITIVE_KEY.test(key)) return '[REDACTED]';
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((entry) => redact(entry, key, seen));
  const output = Object.create(null);
  for (const [name, entry] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(name)) continue;
    output[name] = redact(entry, name, seen);
  }
  return output;
}

function deepMerge(...objects) {
  const output = Object.create(null);
  for (const object of objects) {
    if (!isPlainObject(object)) continue;
    for (const [key, value] of Object.entries(object)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (isPlainObject(value) && isPlainObject(output[key])) {
        output[key] = deepMerge(output[key], value);
      } else if (isPlainObject(value)) {
        output[key] = deepMerge(value);
      } else if (Array.isArray(value)) {
        output[key] = value.slice();
      } else {
        output[key] = value;
      }
    }
  }
  return output;
}

function deepFreezePlain(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const entry of value) deepFreezePlain(entry, seen);
    return Object.freeze(value);
  }
  if (!isPlainObject(value)) return value;
  for (const entry of Object.values(value)) deepFreezePlain(entry, seen);
  return Object.freeze(value);
}

function dedupeDiagnostics(items) {
  const seen = new Set();
  const output = [];
  for (const item of items) {
    const key = `${item.level}|${item.code}|${item.protocol || ''}|${item.file || ''}|${item.message || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(item);
  }
  return output;
}

function configGet(config, key, fallback) {
  try {
    const value = typeof config?.get === 'function' ? config.get(key) : config?.[key];
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function safeResolve(app, key, fallback = null) {
  try {
    const value = app?.resolve?.(key);
    return value == null ? fallback : value;
  } catch {
    return fallback;
  }
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function nonEmpty(value) {
  if (value == null) return null;
  const text = String(value).trim();
  return text || null;
}

function boundedInteger(value, fallback, min, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  if (typeof app?.bind === 'function') return app.bind(key, factory);
  throw new ProtocolRouteProviderError(
    `Application cannot bind singleton '${key}'.`,
    {
      code: 'ROUTE_CONTAINER_UNSUPPORTED',
      phase: 'register',
    },
  );
}

function bindInstance(app, key, value) {
  if (typeof app?.instance === 'function') return app.instance(key, value);
  if (typeof app?.container?.instance === 'function') return app.container.instance(key, value);
  return bindSingleton(app, key, () => value);
}

function bindAlias(app, alias, target) {
  try {
    if (typeof app?.alias === 'function') {
      return app.alias(alias, target);
    }
    if (typeof app?.container?.alias === 'function') {
      return app.container.alias(alias, target);
    }
  } catch {}
  return bindSingleton(app, alias, () => app.resolve(target));
}

function tag(app, key, ...names) {
  for (const name of names) {
    try { (app?.container || app)?.tag?.(key, name || COMMAND_TAG); }
    catch {}
  }
}

function defineHelper(app, name, callback) {
  if (!app || Object.prototype.hasOwnProperty.call(app, name)) return;
  try {
    Object.defineProperty(app, name, {
      configurable: true,
      enumerable: false,
      value: callback,
    });
  } catch {}
}

function safeLog(app, level, message, context = null) {
  const logger = safeResolve(app, 'logger', null);
  const fn = logger?.[level] || console[level] || console.log;
  try { fn.call(logger || console, message, context || undefined); }
  catch {}
}

function safeError(error, options = {}, seen = new Set(), depth = 0) {
  if (error == null) return null;

  const maximumDepth = Math.max(1, Number(options.maxDepth) || 8);
  const objectLike = (typeof error === 'object' && error !== null)
    || typeof error === 'function';

  if (objectLike) {
    if (seen.has(error)) {
      return {
        name: 'Error',
        code: 'ERROR_CAUSE_CIRCULAR',
        phase: null,
        message: '[Circular error cause]',
      };
    }
    seen.add(error);
  }

  const output = {
    name: String(error?.name || 'Error'),
    code: error?.code == null ? null : String(error.code),
    phase: error?.phase == null ? null : String(error.phase),
    status: Number.isInteger(error?.status) ? error.status : null,
    message: String(error?.message || error),
  };

  if (options.includeStack === true && typeof error?.stack === 'string') {
    output.stack = error.stack;
  }

  if (error?.details != null) {
    try { output.details = redact(safeClone(error.details)); }
    catch { output.details = '[Unserializable error details]'; }
  }

  if (error?.cause != null && depth + 1 < maximumDepth) {
    output.cause = safeError(
      error.cause,
      options,
      seen,
      depth + 1,
    );
  }

  return output;
}

function withTimeout(work, timeoutMs, label, code) {
  const timeout = Number(timeoutMs || 0);
  if (!(timeout > 0)) return Promise.resolve(work);

  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new ProtocolRouteProviderError(
        `${label} exceeded ${timeout}ms.`,
        {
          code,
          phase: 'lifecycle',
          details: { timeoutMs: timeout },
        },
      ));
    }, timeout);
    timer.unref?.();
  });

  return Promise.race([Promise.resolve(work), timeoutPromise])
    .finally(() => clearTimeout(timer));
}

function sendJson(res, status, payload) {
  if (typeof res?.status === 'function' && typeof res?.json === 'function') {
    return res.status(status).json(payload);
  }
  if (res) {
    res.statusCode = status;
    res.setHeader?.('content-type', 'application/json; charset=utf-8');
    res.end?.(JSON.stringify(payload));
  }
  return payload;
}

function sendText(res, status, body, contentType) {
  if (typeof res?.status === 'function') {
    const current = res.status(status);
    if (typeof current.type === 'function') current.type(contentType);
    if (typeof current.send === 'function') return current.send(body);
    if (typeof current.end === 'function') return current.end(body);
  }
  if (res) {
    res.statusCode = status;
    res.setHeader?.('content-type', contentType);
    res.end?.(body);
  }
  return body;
}

export default ProtocolRouteServiceProvider;


