'use strict';

import { EventEmitter } from 'node:events';
import { Router, routerProto } from './router/index.js';
import { createHttp1Server } from './server/http1.js';
import { createHttp2Server } from './server/http2.js';
import { SignalManager } from './server/SignalManager.js';
import { defaultErrorHandler, defaultNotFoundHandler } from './middleware/errors.js';
import { HookRegistry } from './hooks/HookRegistry.js';
import { RequestContextManager } from './context/RequestContext.js';
import { HttpMetrics } from './observability/HttpMetrics.js';
import { Diagnostics } from './observability/Diagnostics.js';
import { EventLoopMonitor } from './observability/EventLoopMonitor.js';
import { FileResponder } from './files/FileResponder.js';
import { closeSharedJsonWorkerPool } from './workers/JsonWorkerPool.js';
import { closeJsonParsePool } from './body/JsonParsePool.js';
import { closeJsonStringifyPool } from './http/JsonStringifyPool.js';
import { ConfigurationError, ServiceUnavailableError } from './errors/HttpError.js';
import { secureHeaders } from './security/secure-headers.js';
import {
  createApplicationSettings,
  profileDefaults,
  LEGACY_PROFILE_SETTINGS,
  normalizeProfile as normalizeApplicationProfile,
} from './foundation/ApplicationSettings.js';

const PROFILES = LEGACY_PROFILE_SETTINGS;

function isPromiseLike(value) {
  return value != null && typeof value.then === 'function';
}

function normalizeProfile(value) {
  try { return normalizeApplicationProfile(value || 'compat'); }
  catch { return 'compat'; }
}

const REQUEST_HOOK_PHASES = Object.freeze([
  // Readiness must complete before the first request when an onReady hook exists.
  'onReady',
  'onRequest',
  'preRouting',
  'preHandler',
  'onSend',
  'onResponse',
  'onError',
  'onTimeout',
]);

/**
 * Recompute request-path feature flags only when configuration changes.
 *
 * The compatibility and ultra profiles intentionally compile down to a very
 * small request path. Enterprise features still switch this off immediately
 * when hooks, plugins, decorators, context propagation, metrics, or HTTP
 * lifecycle listeners are enabled.
 */
function refreshRequestPath(app) {
  if (!app?._contextManager || !app?._metrics || !app?._hooks || !app?._events) return false;

  const requestIds = app.settings?.['request ids'] === true || app._contextManager.requestIdHeader === true;
  const contextRequired = app.settings?.['context storage'] === true || app._contextManager.enabled === true || requestIds;
  const lifecycleHooks = REQUEST_HOOK_PHASES.some((phase) => app._hooks.has(phase));
  const httpListeners = app._events.eventNames().some((name) => typeof name === 'string' && name.startsWith('http:'));
  const lightweightProfile = app.settings?.profile === 'compat' || app.settings?.profile === 'ultra';

  app._contextRequired = contextRequired;
  app._requestLifecycleEnabled = contextRequired || app._metrics.enabled === true;
  app._fastRequestPath = lightweightProfile
    && app._metrics.enabled !== true
    && !contextRequired
    && !app._secureHeadersMiddleware
    && app._plugins.length === 0
    && app._requestDecorators.size === 0
    && app._responseDecorators.size === 0
    && !lifecycleHooks
    && !httpListeners;

  return app._fastRequestPath;
}

export function App(options = {}) {
  const app = Router(options.router || {});
  Object.setPrototypeOf(app, appProto);

  const profile = normalizeProfile(options.profile);
  app._settingsOverrides = Object.assign(Object.create(null), options.settings || {});
  app.settings = Object.assign(Object.create(null), PROFILES[profile], app._settingsOverrides);
  app.settings.env = options.env || app.settings.env || process.env.NODE_ENV || 'development';
  app.settings.profile = profile;
  app.settings['subdomain offset'] ??= 2;
  app.locals = Object.create(null);
  app._configurationOverrides = {
    env: app.settings.env,
    server: { ...(options.server || {}) },
    metrics: { ...(options.metrics || {}) },
    diagnostics: { ...(options.diagnostics || {}) },
    hooks: { ...(options.hooks || {}) },
    files: { ...(options.files || {}) },
    requestId: { ...(options.context?.requestId || {}) },
    eventLoop: { ...(options.eventLoop || {}) },
    security: options.security && typeof options.security === 'object' ? { ...options.security } : {},
  };
  app.config = createApplicationSettings({ profile, ...app._configurationOverrides });

  // Router/app integration. Child routers inherit this pointer when mounted.
  app._app = app;
  app._notFoundHandler = options.onNotFound || defaultNotFoundHandler;
  app._errorHandler = options.onError || defaultErrorHandler;
  app._diagnostics = new Diagnostics(options.diagnostics || {});
  app._recordDiagnostic = (codeOrEntry, message, details, level) => app._diagnostics.record(codeOrEntry, message, details, level);
  app._diagnosticHandler = (entry) => app._recordDiagnostic(entry);
  app._onLateError = options.onLateError || ((error, req) => app._recordDiagnostic({
    type: 'late-error',
    error,
    requestId: req?.id,
    route: req?.routeName || req?.route?.path,
  }));

  app._onNotFound = (req, res) => {
    app.emit('http:not-found', req, res);
    return app._notFoundHandler(req, res);
  };
  app._onError = (error, req, res) => {
    app._recordDiagnostic({
      type: 'http-error',
      level: Number(error?.status || error?.statusCode || 500) >= 500 ? 'error' : 'warn',
      message: error?.message,
      error,
      requestId: req?.id,
      method: req?.method,
      url: req?.originalUrl || req?.url,
      route: req?.routeName || req?.route?.path,
    });
    app.emit('http:error', error, req, res);
    return app._errorHandler(error, req, res);
  };

  app._hooks = new HookRegistry({
    ...(options.hooks || {}),
    onDiagnostic: (entry) => app._recordDiagnostic(entry),
  });
  app._metrics = new HttpMetrics({
    enabled: options.metrics?.enabled ?? app.settings.metrics === true,
    ...(options.metrics || {}),
  });
  app._eventLoopExplicit = options.eventLoop?.enabled;
  app._eventLoop = new EventLoopMonitor({
    enabled: options.eventLoop?.enabled ?? app.settings['event loop monitoring'] === true,
    ...(options.eventLoop || {}),
  });
  const contextOptions = options.context || {};
  app._contextManager = new RequestContextManager({
    enabled: contextOptions.enabled ?? app.settings['context storage'] === true,
    asyncLocalStorage: contextOptions.asyncLocalStorage ?? app.settings['context storage'] === true,
    requestIdHeader: contextOptions.requestIdHeader ?? app.settings['request ids'] === true,
    ...contextOptions,
  });
  // Historical alias retained for integrations built against early enterprise snapshots.
  app._contextStorage = app._contextManager;

  app._fileResponder = options.fileResponder instanceof FileResponder
    ? options.fileResponder
    : new FileResponder(options.files || {});
  app._servers = new Set();
  app._signalManagers = new Set();
  app._plugins = [];
  app._pluginNames = new Set();
  app._pluginRecords = new Map();
  app._pluginRegistration = [];
  app._readyPromise = null;
  app._drainPromise = null;
  app._closePromise = null;
  app._drainNotified = false;
  app._ready = false;
  app._draining = false;
  app._closed = false;
  app._serverOverrides = { ...(options.server || {}) };
  app._serverOptions = { ...(profileDefaults(profile).server || {}), ...app._serverOverrides };
  app._secureHeadersOptions = options.security?.headers ?? options.secureHeaders ?? {};
  app._secureHeadersDisabled = app._secureHeadersOptions === false;
  app._secureHeadersMiddleware = !app._secureHeadersDisabled && app.settings['secure headers'] === true
    ? secureHeaders(app._secureHeadersOptions || {})
    : null;
  app._requestDecorators = new Map();
  app._responseDecorators = new Map();
  app._middlewareAliases = new Map();
  app._handlerResolver = options.handlerResolver || null;
  app._events = new EventEmitter();
  app._events.setMaxListeners(Number(options.maxListeners || 0));
  refreshRequestPath(app);
  return app;
}

export const appProto = Object.create(routerProto);

appProto.set = function set(name, value) {
  const key = String(name);
  this.settings[key] = value;
  this._settingsOverrides[key] = value;
  if (key === 'metrics' && this._metrics) this._metrics.enabled = value === true;
  if (key === 'context storage' && this._contextManager) {
    this._contextManager.configure({ enabled: value === true, asyncLocalStorage: value === true });
  }
  if (key === 'request ids' && this._contextManager) this._contextManager.requestIdHeader = value === true;
  if (key === 'secure headers' && this._secureHeadersOptions !== false) {
    this._secureHeadersMiddleware = value === true ? secureHeaders(this._secureHeadersOptions || {}) : null;
  }
  refreshRequestPath(this);
  return this;
};
appProto.get = function get(name, ...handlers) {
  if (handlers.length === 0 && typeof name === 'string' && !name.startsWith('/')) return this.settings[name];
  return routerProto.get.call(this, name, ...handlers);
};
appProto.enable = function enable(name) { return this.set(name, true); };
appProto.disable = function disable(name) { return this.set(name, false); };
appProto.enabled = function enabled(name) { return this.get(name) === true; };
appProto.disabled = function disabled(name) { return !this.enabled(name); };
appProto.configuration = function configuration() { return this.config; };
appProto.configGet = function configGet(path, fallback = undefined) {
  let current = this.config;
  for (const part of String(path || '').split('.').filter(Boolean)) {
    if (current == null || !Object.prototype.hasOwnProperty.call(current, part)) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
};
appProto.profile = function profile(name = undefined) {
  if (name === undefined) return this.settings.profile;
  const normalized = normalizeProfile(name);
  Object.assign(this.settings, PROFILES[normalized], this._settingsOverrides);
  this.settings.profile = normalized;
  if (this.settings['freeze routes'] === true && this._ready) this.freezeRoutes();
  else if (this.settings['freeze routes'] !== true && this._frozen) this.unfreezeRoutes();
  this._metrics.enabled = this.settings.metrics === true;
  this._contextManager.configure({
    enabled: this.settings['context storage'] === true,
    asyncLocalStorage: this.settings['context storage'] === true,
    requestIdHeader: this.settings['request ids'] === true,
  });
  if (this._eventLoopExplicit === undefined) {
    if (this.settings['event loop monitoring'] === true) this._eventLoop.enable();
    else this._eventLoop.disable();
  }
  this._serverOptions = { ...(profileDefaults(normalized).server || {}), ...this._serverOverrides };
  this._secureHeadersMiddleware = !this._secureHeadersDisabled && this.settings['secure headers'] === true
    ? secureHeaders(this._secureHeadersOptions || {})
    : null;
  this.config = createApplicationSettings({
    ...this._configurationOverrides,
    profile: normalized,
    env: this.settings.env,
    server: this._serverOptions,
    metrics: {
      ...(this._configurationOverrides?.metrics || {}),
      enabled: this._metrics.enabled,
    },
  });
  refreshRequestPath(this);
  return this;
};

// Lightweight EventEmitter facade; it does not alter the callable application prototype.
for (const method of ['on', 'once', 'prependListener', 'prependOnceListener']) {
  appProto[method] = function eventOn(...args) {
    this._events[method](...args);
    refreshRequestPath(this);
    return this;
  };
}
for (const method of ['off', 'removeListener']) {
  appProto[method] = function eventOff(...args) {
    this._events[method](...args);
    refreshRequestPath(this);
    return this;
  };
}
appProto.emit = function emit(...args) { return this._events.emit(...args); };
appProto.listenerCount = function listenerCount(name) { return this._events.listenerCount(name); };

appProto.onNotFound = function onNotFound(handler) {
  if (typeof handler !== 'function') throw new TypeError('app.onNotFound(handler) requires a function');
  this._notFoundHandler = handler;
  return this;
};
appProto.onError = function onError(handler) {
  if (typeof handler !== 'function') throw new TypeError('app.onError(handler) requires a function');
  this._errorHandler = handler;
  return this;
};
appProto.onLateError = function onLateError(handler) {
  if (typeof handler !== 'function') throw new TypeError('app.onLateError(handler) requires a function');
  this._onLateError = handler;
  return this;
};

appProto.addHook = function addHook(name, handler, options = {}) {
  this._hooks.add(name, handler, options);
  refreshRequestPath(this);
  return this;
};
appProto.hook = appProto.addHook;

appProto.register = function register(plugin, options = {}) {
  if (this._closed) {
    throw new ConfigurationError('Cannot register a plugin after the application has closed', {
      code: 'APPLICATION_CLOSED',
    });
  }
  if (this._ready || this._readyPromise) {
    throw new ConfigurationError('Cannot register a plugin after application readiness has begun', {
      code: 'APPLICATION_ALREADY_READY',
    });
  }

  const descriptor = typeof plugin === 'function'
    ? { name: plugin.name || `plugin-${this._plugins.length + 1}`, register: plugin }
    : plugin;
  if (!descriptor || typeof descriptor !== 'object') throw new TypeError('app.register(plugin) expects a function or plugin object');
  const name = String(descriptor.name || `plugin-${this._plugins.length + 1}`);
  if (this._pluginNames.has(name)) {
    if (options.duplicate === 'ignore') return this;
    throw new ConfigurationError(`Plugin [${name}] is already registered`, { code: 'DUPLICATE_PLUGIN' });
  }

  const requires = Array.isArray(descriptor.requires)
    ? descriptor.requires
    : (Array.isArray(descriptor.dependencies) ? descriptor.dependencies : []);
  const dependencyRecords = [];
  for (const dependency of requires) {
    const dependencyName = String(dependency);
    const dependencyRecord = this._pluginRecords.get(dependencyName);
    if (!dependencyRecord) {
      throw new ConfigurationError(`Plugin [${name}] requires [${dependencyName}] to be registered first`, {
        code: 'PLUGIN_DEPENDENCY_MISSING',
        details: { plugin: name, dependency: dependencyName },
      });
    }
    dependencyRecords.push(dependencyRecord);
  }

  const record = {
    name,
    plugin: descriptor,
    options,
    requires: requires.map(String),
    registered: false,
    booted: false,
    ready: false,
    drained: false,
    closed: false,
    failed: null,
    registrationPromise: null,
  };
  this._pluginNames.add(name);
  this._pluginRecords.set(name, record);
  this._plugins.push(record);
  refreshRequestPath(this);

  const rollbackSynchronousFailure = (error) => {
    record.failed = error;
    this._pluginNames.delete(name);
    this._pluginRecords.delete(name);
    const index = this._plugins.indexOf(record);
    if (index !== -1) this._plugins.splice(index, 1);
    refreshRequestPath(this);
    throw error;
  };

  const markRegistered = () => {
    const hookResult = this._hooks.run('onRegister', this, descriptor, options);
    if (isPromiseLike(hookResult)) {
      return Promise.resolve(hookResult).then(() => { record.registered = true; });
    }
    record.registered = true;
    return undefined;
  };

  const invokeRegistration = () => {
    let result;
    try {
      result = typeof descriptor.register === 'function'
        ? descriptor.register(this, options)
        : undefined;
    } catch (error) {
      return rollbackSynchronousFailure(error);
    }
    if (isPromiseLike(result)) return Promise.resolve(result).then(markRegistered);
    return markRegistered();
  };

  const dependenciesReady = dependencyRecords.every((dependency) => dependency.registered);
  let registration;
  if (dependenciesReady) {
    registration = invokeRegistration();
  } else {
    registration = Promise.all(dependencyRecords.map((dependency) => dependency.registrationPromise)).then(invokeRegistration);
  }

  if (isPromiseLike(registration)) {
    record.registrationPromise = Promise.resolve(registration).catch((error) => {
      record.failed = error;
      throw error;
    });
    this._pluginRegistration.push(record.registrationPromise);
  } else {
    record.registrationPromise = Promise.resolve();
  }
  return this;
};
appProto.usePlugin = appProto.register;

appProto.decorate = function decorate(name, value, options = {}) {
  const key = String(name);
  if (key in this && options.override !== true) {
    throw new ConfigurationError(`Application decoration [${key}] already exists`, { code: 'DECORATION_CONFLICT' });
  }
  Object.defineProperty(this, key, {
    value,
    enumerable: options.enumerable === true,
    configurable: options.configurable !== false,
    writable: options.writable !== false,
  });
  return this;
};
appProto.decorateRequest = function decorateRequest(name, value, options = {}) {
  this._requestDecorators.set(String(name), { value, factory: options.factory === true, ...options });
  refreshRequestPath(this);
  return this;
};
appProto.decorateResponse = function decorateResponse(name, value, options = {}) {
  this._responseDecorators.set(String(name), { value, factory: options.factory === true, ...options });
  refreshRequestPath(this);
  return this;
};

appProto.aliasMiddleware = function aliasMiddleware(name, handler) {
  this._middlewareAliases.set(String(name), handler);
  routerProto.aliasMiddleware.call(this, name, handler);
  return this;
};

appProto.setHandlerResolver = function setHandlerResolver(resolver) {
  if (resolver != null && typeof resolver !== 'function') throw new TypeError('Handler resolver must be a function');
  this._handlerResolver = resolver;
  return this;
};
appProto.resolveHandler = function resolveHandler(descriptor, req, res) {
  if (typeof this._handlerResolver === 'function') return this._handlerResolver(descriptor, req, res, this);
  if (typeof descriptor === 'string' && typeof this.resolve === 'function') {
    const [binding, method = 'handle'] = descriptor.split('@');
    const instance = this.resolve(binding);
    if (typeof instance?.[method] === 'function') return instance[method].bind(instance);
    if (typeof instance === 'function') return instance;
  }
  return null;
};

appProto.ready = function ready() {
  if (this._closed) return Promise.reject(new ServiceUnavailableError('Application is closed'));
  if (this._ready) return Promise.resolve(this);
  if (this._readyPromise) return this._readyPromise;

  this._readyPromise = (async () => {
    await Promise.all(this._pluginRegistration);
    for (const record of this._plugins) {
      if (!record.booted && typeof record.plugin.boot === 'function') {
        await record.plugin.boot(this, record.options);
        record.booted = true;
      }
      if (!record.ready && typeof record.plugin.ready === 'function') {
        await record.plugin.ready(this, record.options);
        record.ready = true;
      }
    }
    if (this.settings['freeze routes'] === true && !this._frozen) this.freezeRoutes();
    await this._hooks.run('onReady', this);
    this._ready = true;
    this.emit('ready', this);
    return this;
  })().catch((error) => {
    this._readyPromise = null;
    this._recordDiagnostic({ type: 'application-ready-error', error, level: 'error' });
    throw error;
  });
  return this._readyPromise;
};
appProto.boot = appProto.ready;

appProto.createServer = function createServer(options = {}) {
  if (this._closed) throw new ServiceUnavailableError('Application is closed');
  if (this._fastRequestPath && this.settings['freeze routes'] === true && !this._frozen) this.freezeRoutes();
  return createHttp1Server(this, { ...this._serverOptions, ...options });
};

appProto.listen = function listen(...args) {
  let createOptions = {};
  let listenArgs = args;
  if (args[0] && typeof args[0] === 'object' && !Array.isArray(args[0]) && (
    'https' in args[0] || 'tls' in args[0] || 'server' in args[0] ||
    'timeouts' in args[0] || 'limits' in args[0] || 'gracefulShutdown' in args[0]
  )) {
    const input = { ...args[0] };
    const serverOptions = input.server && typeof input.server === 'object' ? input.server : {};
    createOptions = {
      ...serverOptions,
      https: input.https ?? input.tls ?? serverOptions.https ?? serverOptions.tls,
      timeouts: input.timeouts ?? serverOptions.timeouts,
      limits: input.limits ?? serverOptions.limits,
      gracefulShutdown: input.gracefulShutdown ?? serverOptions.gracefulShutdown,
    };
    for (const key of ['https', 'timeouts', 'limits', 'gracefulShutdown']) {
      if (createOptions[key] === undefined) delete createOptions[key];
    }
    delete input.server;
    delete input.https;
    delete input.tls;
    delete input.timeouts;
    delete input.limits;
    delete input.gracefulShutdown;
    listenArgs = [input, ...args.slice(1)];
  }
  const server = this.createServer(createOptions);
  server.listen(...listenArgs);
  return server;
};

appProto.start = async function start(...args) {
  const server = this.listen(...args);
  await server.whenListening();
  await this.ready();
  return server;
};

appProto.listenTls = function listenTls(tls, ...args) {
  const server = this.createServer({ https: tls });
  server.listen(...args);
  return server;
};

appProto.createHttp2Server = function createApplicationHttp2Server(options = {}) {
  return createHttp2Server(this, options);
};

appProto.listenHttp2 = function listenHttp2(options = {}, ...args) {
  const input = options && typeof options === 'object' && !Array.isArray(options) ? { ...options } : {};
  const listen = input.listen && typeof input.listen === 'object' ? { ...input.listen } : null;
  delete input.listen;
  const server = this.createHttp2Server(input);
  if (listen) server.listen(listen, ...args);
  else if (args.length) server.listen(...args);
  return server;
};

appProto.startHttp2 = async function startHttp2(options = {}, ...args) {
  const server = this.listenHttp2(options, ...args);
  await server.whenListening();
  await this.ready();
  return server;
};

appProto.manageSignals = function manageSignals(options = {}) {
  const manager = options instanceof SignalManager ? options : new SignalManager(this, options);
  manager.install();
  this._signalManagers.add(manager);
  return manager;
};

appProto._beginRequest = function _beginRequest(req, res, extra = {}) {
  if (!req.originalUrl) req.originalUrl = req.url || '/';
  // Embedding layers may provide their own context. Metrics still need a token,
  // otherwise the request can finish with hooks but never reach the counters.
  if (!req._metricsToken) req._metricsToken = this._metrics.begin(req);
  if (req.context) return req.context;
  return (this._contextRequired || extra.force === true)
    ? this._contextManager.create(req, res, { app: this, ...extra })
    : null;
};

appProto._finishRequest = function _finishRequest(req, res, meta = {}) {
  const responseHook = this._hooks.compile('onResponse');
  const hasResponseListeners = this.listenerCount('http:response:finished') > 0;
  if (!req._metricsToken && !responseHook && !hasResponseListeners && !req.context) return;
  if (req._rawnodeFinished) return;
  req._rawnodeFinished = true;
  try {
    this._metrics.finish(req._metricsToken, req, res, {
      routeName: req.routeName,
      routePattern: req.route?.path,
      ...meta,
    });
    if (responseHook) {
      const result = responseHook(req, res, {
        ...meta,
        durationMs: req.context?.elapsedMs?.() ?? meta.durationMs,
        statusCode: res.statusCode,
        requestId: req.id,
        route: req.route,
        routeName: req.routeName,
      });
      if (isPromiseLike(result)) result.catch((error) => this._onLateError(error, req, res));
    }
    if (meta.aborted) req.context?.abort?.(meta.error || new Error('Request aborted'));
    if (hasResponseListeners) this.emit('http:response:finished', req, res, meta);
  } finally {
    this._contextManager.release(req.context);
  }
};

appProto._onServerReady = function _onServerReady(server) {
  this._draining = false;
  this.ready().catch((error) => this._recordDiagnostic({ type: 'ready-error', error, level: 'error' }));
  this.emit('http:server:listening', server);
  return server;
};
appProto._notifyDrain = function _notifyDrain(server = null) {
  if (this._drainNotified) return this._drainPromise || Promise.resolve(this);
  this._drainNotified = true;
  this._draining = true;
  this._drainPromise = (async () => {
    await this._hooks.run('onDrain', this, server);
    for (const record of this._plugins) {
      if (record.drained) continue;
      if (typeof record.plugin.drain === 'function') await record.plugin.drain(this, record.options);
      record.drained = true;
    }
    return this;
  })().catch((error) => {
    this._recordDiagnostic({ type: 'drain-hook-error', error, level: 'error' });
    throw error;
  });
  return this._drainPromise;
};
appProto._onServerDrain = function _onServerDrain(server) {
  this._notifyDrain(server).catch((error) => this._recordDiagnostic({ type: 'drain-error', error, level: 'error' }));
  this.emit('http:server:draining', server);
};
appProto._onServerClosed = function _onServerClosed(server) {
  this._servers.delete(server);
  this.emit('http:server:closed', server);
};

appProto.handle = function handle(req, res, out) {
  if (this._fastRequestPath && this._ready) {
    if (!req.originalUrl) req.originalUrl = req.url || '/';
    req.app ||= this;
    res.app ||= this;
    req.res ||= res;
    res.req ||= req;
    res.locals ||= Object.create(null);
    return routerProto.handle.call(this, req, res, (error) => {
      if (out) return out(error);
      if (error) return this._errorHandler(error, req, res);
      if (!res.headersSent && !res.writableEnded) return this._notFoundHandler(req, res);
    });
  }

  if (!req.originalUrl) req.originalUrl = req.url || '/';
  req.app ||= this;
  res.app ||= this;
  req.res ||= res;
  res.req ||= req;
  res.locals ||= Object.create(null);
  if (this._secureHeadersMiddleware && !res.headersSent) {
    this._secureHeadersMiddleware(req, res, () => {});
  }
  if (!req.context && this._requestLifecycleEnabled) this._beginRequest(req, res);

  const dispatch = () => {
    const route = () => routerProto.handle.call(this, req, res, (error) => {
      if (out) return out(error);
      if (error) return this._dispatchError(error, req, res);
      if (!res.headersSent && !res.writableEnded) return this._onNotFound(req, res);
    });

    const onRequest = this._hooks.compile('onRequest');
    const preRouting = this._hooks.compile('preRouting');
    if (!onRequest && !preRouting) return route();

    return Promise.resolve(onRequest?.(req, res)).then((result) => {
      if (result === false || res.writableEnded) return undefined;
      return preRouting?.(req, res);
    }).then((result) => {
      if (result === false || res.writableEnded) return undefined;
      return route();
    }).catch((error) => this._dispatchError(error, req, res));
  };

  const run = req.context ? () => this._contextManager.run(req.context, dispatch) : dispatch;
  if (this._ready) return run();
  return this.ready().then(run, (error) => {
    if (out) return out(error);
    return this._dispatchError(error, req, res);
  });
};

appProto._dispatchError = function _dispatchError(error, req, res) {
  const onError = this._hooks.compile('onError');
  if (!onError) return this._onError(error, req, res);
  return Promise.resolve(onError(error, req, res)).then((result) => {
    if (result === false || res.writableEnded) return result;
    return this._onError(error, req, res);
  }, (hookError) => this._onError(hookError, req, res));
};

appProto.context = function context() { return this._contextManager.current(); };
appProto.currentContext = appProto.context;
appProto.metrics = function metrics(format = 'snapshot') {
  if (format === 'prometheus') {
    const base = this._metrics.prometheus().trimEnd();
    const loop = this._eventLoop.snapshot();
    if (!loop.enabled) return `${base}\n`;
    const prefix = this._metrics.prefix;
    return `${base}\n# TYPE ${prefix}_event_loop_delay_seconds gauge\n${prefix}_event_loop_delay_seconds{quantile="0.50"} ${loop.p50Ms / 1000}\n${prefix}_event_loop_delay_seconds{quantile="0.95"} ${loop.p95Ms / 1000}\n${prefix}_event_loop_delay_seconds{quantile="0.99"} ${loop.p99Ms / 1000}\n`;
  }
  return { ...this._metrics.snapshot(), eventLoop: this._eventLoop.snapshot() };
};
appProto.metricsText = function metricsText() { return this.metrics('prometheus'); };
appProto.eventLoop = function eventLoop() { return this._eventLoop.snapshot(); };
appProto.diagnostics = function diagnostics() {
  return {
    application: {
      ready: this._ready,
      draining: this._draining,
      closed: this._closed,
      profile: this.settings.profile,
      environment: this.settings.env,
      activeContexts: this._contextManager.activeCount(),
    },
    router: routerProto.diagnostics.call(this),
    runtime: this._diagnostics.snapshot(),
    hooks: this._hooks.snapshot(),
    metrics: this._metrics.snapshot(),
    eventLoop: this._eventLoop.snapshot(),
    servers: Array.from(this._servers, (server) => server.diagnostics?.() || server.health?.()),
    signalManagers: Array.from(this._signalManagers, (manager) => manager.snapshot()),
    plugins: this._plugins.map((record) => ({
      name: record.name,
      registered: record.registered,
      booted: record.booted,
      ready: record.ready,
      drained: record.drained,
      closed: record.closed,
      failed: record.failed ? { name: record.failed.name, message: record.failed.message, code: record.failed.code } : null,
      requires: record.requires || [],
    })),
  };
};
appProto.health = function health() {
  const servers = Array.from(this._servers, (server) => server.health?.()).filter(Boolean);
  return {
    ok: !this._closed,
    live: !this._closed,
    ready: this._ready && !this._draining && servers.every((server) => server.ready !== false),
    draining: this._draining,
    eventLoop: this._eventLoop.snapshot(),
    servers,
  };
};

appProto.drain = function drain(options = {}) {
  if (this._closed) return Promise.resolve(this.health());
  if (this._drainPromise && !options.force) {
    return Promise.all([
      this._drainPromise,
      ...Array.from(this._servers, (server) => server._rawnodeClosePromise).filter(Boolean),
    ]).then(() => this.health());
  }

  const lifecycle = this._notifyDrain();
  const servers = Array.from(this._servers, (server) => server.gracefulClose?.(options)).filter(Boolean);
  return Promise.all([lifecycle, ...servers]).then(() => this.health());
};

appProto.close = function close(options = {}) {
  if (this._closePromise) return this._closePromise;
  if (this._closed) return Promise.resolve(this.health());

  this._closePromise = (async () => {
    await this.drain(options);
    const reason = new ServiceUnavailableError('Application is closing', { code: 'APPLICATION_CLOSING' });
    this._contextManager.abortAll(reason);
    for (let i = this._plugins.length - 1; i >= 0; i--) {
      const record = this._plugins[i];
      if (record.closed) continue;
      if (typeof record.plugin.close === 'function') await record.plugin.close(this, record.options);
      record.closed = true;
    }
    await this._hooks.run('onClose', this);
    if (options.closeSharedWorkers !== false) {
      await Promise.allSettled([closeSharedJsonWorkerPool(), closeJsonParsePool(), closeJsonStringifyPool()]);
    }
    this._eventLoop.close();
    for (const manager of this._signalManagers) manager.uninstall();
    this._signalManagers.clear();
    this._contextManager.disable();
    this._closed = true;
    this.emit('close', this);
    return this.health();
  })().catch((error) => {
    this._recordDiagnostic({ type: 'application-close-error', error, level: 'error' });
    throw error;
  });
  return this._closePromise;
};

export { PROFILES as APPLICATION_PROFILES };
