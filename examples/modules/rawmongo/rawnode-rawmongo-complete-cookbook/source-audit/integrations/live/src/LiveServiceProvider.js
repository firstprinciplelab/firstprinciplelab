'use strict';

// src/live/src/LiveServiceProvider.js

import path from 'node:path';
import { stat, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { randomBytes } from 'node:crypto';

import { LiveRuntime } from './server/LiveRuntime.js';
import { LiveProtocolRouter } from './server/LiveProtocolRouter.js';
import { ComponentRegistry } from './components/ComponentRegistry.js';
import { LiveMetrics } from './server/LiveMetrics.js';
import { LiveRoomPolicy } from './server/LiveRoomPolicy.js';
import { LiveStateStore } from './server/LiveStateStore.js';
import { LiveDoctorCommand } from './console/LiveDoctorCommand.js';
import { LivePageDoctorCommand } from './console/LivePageDoctorCommand.js';
import { LivePageInstallCommand } from './console/LivePageInstallCommand.js';
import { LivePageRenderer } from './pages/LivePageRenderer.js';
import { LiveCluster } from './server/LiveCluster.js';
import { LiveComponent } from './components/LiveComponent.js';
import { LiveForm, form } from './components/LiveForm.js';
import { action } from './components/ActionPolicy.js';
import { LivePropDefinition, LivePropsResolver, prop } from './components/LiveProps.js';
import { LiveComponentTreeRegistry } from './components/LiveComponentTreeRegistry.js';
import { SpaRenderer } from './spa/SpaRenderer.js';
import { LiveOperationLedger } from './vnext/delivery/LiveOperationLedger.js';
import { LiveActionScheduler } from './vnext/delivery/LiveActionScheduler.js';
import { LiveResumeRegistry } from './vnext/resume/LiveResumeRegistry.js';
import {
  LiveViewFormatRegistry,
  LiveViewRenderer,
  createDefaultLiveViewRegistry,
} from './views/index.js';
import { LiveViewDoctorCommand } from './console/LiveViewDoctorCommand.js';
import { MakeLiveMarkdownCommand } from './console/MakeLiveMarkdownCommand.js';
import {
  allowsBackgroundAutoStart,
  allowsTransportAutoStart,
} from '#foundation/lifecycle/InvocationContext.js';

import { installLiveStudio } from './studio/index.js';
/* -------------------------------------------------------------------------- */
/* Utilities                                                                  */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepGet(obj, key, fallback = undefined) {
  if (!obj || typeof key !== 'string' || !key) return fallback;
  const parts = key.split('.').filter(Boolean);
  let current = obj;

  for (const part of parts) {
    if (current == null) return fallback;
    current = current[part];
  }

  return current === undefined ? fallback : current;
}

function cfgGet(config, key, fallback = undefined) {
  try {
    if (config && typeof config.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {
    return fallback;
  }

  return deepGet(config, key, fallback);
}

function envString(name) {
  const value = process.env[name];
  if (value === undefined || value === null) return undefined;
  const out = String(value).trim();
  return out === '' ? undefined : out;
}

function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number') return value !== 0;

  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envBool(name, fallback = undefined) {
  const value = envString(name);
  if (value === undefined) return fallback;
  return parseBool(value, fallback);
}

function envInt(name, fallback = undefined) {
  const value = envString(name);
  if (value === undefined) return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : fallback;
}

function toList(value) {
  if (value === undefined || value === null || value === '') return [];
  if (Array.isArray(value)) return value.map((entry) => String(entry).trim()).filter(Boolean);
  return String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}

function toKebab(value) {
  return String(value || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[_\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

function safeHas(app, key) {
  try {
    return !!app?.container?.has?.(key);
  } catch {
    return false;
  }
}

function safeResolve(app, key, fallback = null) {
  try {
    if (!safeHas(app, key)) return fallback;
    const value = app?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function resolveFirst(app, keys, fallback = null) {
  for (const key of keys) {
    const value = safeResolve(app, key, null);
    if (value) return value;
  }
  return fallback;
}

function resolveLogger(app) {
  const logger = safeResolve(app, 'logger', null);
  if (logger && (typeof logger.info === 'function' || typeof logger.log === 'function')) return logger;
  return console;
}

function log(logger, level, ...args) {
  const fn = logger?.[level] || logger?.log || console.log;
  try {
    fn.call(logger, ...args);
  } catch {
    console.log(...args);
  }
}

function getHeader(headers, name) {
  if (!headers || typeof headers !== 'object') return undefined;
  const wanted = String(name).toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (String(key).toLowerCase() === wanted) return value;
  }
  return undefined;
}

function isRedirectStatus(statusCode) {
  return statusCode === 301 || statusCode === 302 || statusCode === 303 || statusCode === 307 || statusCode === 308;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sendJson(res, statusCode, payload) {
  if (res && typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(payload);
  }

  const raw = res?.raw || res;
  const body = JSON.stringify(payload ?? null);
  try { raw.statusCode = statusCode; } catch {}
  try { raw.setHeader?.('Content-Type', 'application/json; charset=utf-8'); } catch {}
  try { raw.setHeader?.('Content-Length', Buffer.byteLength(body)); } catch {}
  return raw?.end?.(body);
}

function sendText(res, statusCode, body, contentType = 'text/plain; charset=utf-8') {
  if (res && typeof res.status === 'function' && typeof res.type === 'function' && typeof res.send === 'function') {
    return res.status(statusCode).type(contentType).send(body);
  }

  const raw = res?.raw || res;
  const out = String(body ?? '');
  try { raw.statusCode = statusCode; } catch {}
  try { raw.setHeader?.('Content-Type', contentType); } catch {}
  try { raw.setHeader?.('Content-Length', Buffer.byteLength(out)); } catch {}
  return raw?.end?.(out);
}

function normalizeIgnoreMatcher(ignore) {
  if (ignore instanceof RegExp) return (name) => ignore.test(name);

  const entries = toList(ignore);
  if (!entries.length) return (name) => /(^_|\.test\.[cm]?js$|\.spec\.[cm]?js$)/i.test(name);

  return (name) => entries.some((entry) => {
    if (!entry) return false;
    if (entry.startsWith('/') && entry.endsWith('/')) {
      try { return new RegExp(entry.slice(1, -1)).test(name); } catch { return false; }
    }
    return String(name).includes(entry);
  });
}

/* -------------------------------------------------------------------------- */
/* Provider                                                                   */
/* -------------------------------------------------------------------------- */

export class LiveServiceProvider {
  static dependencies = ['app'];
  static priority = 11;

  static provides = [
    'live',
    'live.runtime',
    'live.router',
    'live.registry',
    'live.spa',
    'live.metrics',
    'live.rooms',
    'live.roomPolicy',
    'live.state',
    'live.props',
    'live.viewFormats',
    'live.views',
    'live.viewRenderer',
    'live.treeRegistry',
    'live.operations',
    'live.scheduler',
    'live.resume',
    'live.cluster',
    'live.pages',
    'live.pageRenderer',
    'command.live.doctor',
    'command.live.pages.doctor',
    'command.live.pages.install',
    'command.live.views.doctor',
    'command.make.live.markdown',
  ];

  constructor(app) {
    this.app = app;
    this._autoRegistered = false;
    this._viewWired = false;
    this._routesWired = false;
    this._attachedTransports = new Set();
    this._attachedTransportEndpoints = new WeakSet();
    this._transportObservers = [];
    this._transportObservationStarted = false;
    this._clusterStarted = false;
    this._ephemeralResumeSecret = null;
  }

  register() {
    installLiveStudio(this.app || this.application || this.container, { provider: this });

    const app = this.app;

    app.singleton('live.config', () => this._liveConfig());

    app.singleton('live.registry', () => new ComponentRegistry());

    app.singleton('live.spa', () => new SpaRenderer(app));

    app.singleton('live.metrics', () => {
      const liveCfg = app.resolve('live.config');
      return new LiveMetrics(liveCfg.metrics || {});
    });

    app.singleton('live.rooms', () => {
      const liveCfg = app.resolve('live.config');
      return LiveRoomPolicy.fromConfig(liveCfg.rooms || liveCfg.roomPolicy || {});
    });

    app.singleton('live.roomPolicy', () => app.resolve('live.rooms'));

    app.singleton('live.state', () => {
      const liveCfg = app.resolve('live.config');
      return LiveStateStore.fromApp(app, liveCfg.state || {});
    });

    app.singleton('live.props', () => {
      const liveCfg = app.resolve('live.config');
      return new LivePropsResolver({
        ...(isPlainObject(liveCfg.props) ? liveCfg.props : {}),
        production: String(process.env.APP_ENV || process.env.NODE_ENV || '').toLowerCase() === 'production',
      });
    });

    app.singleton('live.viewFormats', () => {
      const liveCfg = app.resolve('live.config');
      const views = isPlainObject(liveCfg.views) ? liveCfg.views : {};
      const production = String(process.env.APP_ENV || process.env.NODE_ENV || '').toLowerCase() === 'production';
      return createDefaultLiveViewRegistry({ production, config: views });
    });

    app.singleton('live.views', () => {
      const liveCfg = app.resolve('live.config');
      const production = String(process.env.APP_ENV || process.env.NODE_ENV || '').toLowerCase() === 'production';
      return new LiveViewRenderer({
        app,
        view: safeResolve(app, 'view'),
        metrics: app.resolve('live.metrics'),
        logger: resolveLogger(app),
        production,
        config: isPlainObject(liveCfg.views) ? liveCfg.views : {},
        registry: app.resolve('live.viewFormats'),
      });
    });
    app.singleton('live.viewRenderer', () => app.resolve('live.views'));

    app.singleton('live.treeRegistry', () => {
      const liveCfg = app.resolve('live.config');
      const tree = isPlainObject(liveCfg.tree) ? liveCfg.tree : {};
      return new LiveComponentTreeRegistry({
        ...tree,
        strictKeys: tree.strictKeys ?? String(process.env.APP_ENV || process.env.NODE_ENV || '').toLowerCase() === 'production',
        logger: resolveLogger(app),
        metrics: app.resolve('live.metrics'),
      });
    });

    app.singleton('live.operations', () => {
      const liveCfg = app.resolve('live.config');
      return new LiveOperationLedger({
        ...(isPlainObject(liveCfg.idempotency) ? liveCfg.idempotency : {}),
        ...(isPlainObject(liveCfg.delivery) ? liveCfg.delivery : {}),
      });
    });

    app.singleton('live.scheduler', () => {
      const liveCfg = app.resolve('live.config');
      return new LiveActionScheduler(isPlainObject(liveCfg.scheduler) ? liveCfg.scheduler : {});
    });

    app.singleton('live.resume', () => {
      const liveCfg = app.resolve('live.config');
      const resume = isPlainObject(liveCfg.resume) ? liveCfg.resume : {};
      return new LiveResumeRegistry({
        ...resume,
        secret: this._resumeSecret(liveCfg),
      });
    });

    app.singleton('live', () => this._createRuntime());
    app.singleton('live.runtime', () => app.resolve('live'));

    app.singleton('live.router', () => {
      const runtime = app.resolve('live');
      const liveCfg = app.resolve('live.config');
      return new LiveProtocolRouter(runtime, {
        logger: resolveLogger(app),
        maxPacketBytes: liveCfg?.limits?.maxPacketBytes,
      });
    });

    app.singleton('live.cluster', () => this._createCluster());

    app.singleton('live.pages', () => {
      const liveCfg = app.resolve('live.config');
      return new LivePageRenderer(app, liveCfg.pages || {});
    });
    app.singleton('live.pageRenderer', () => app.resolve('live.pages'));

    app.singleton('command.live.doctor', () => new LiveDoctorCommand(app));
    app.singleton('command.live.pages.doctor', () => new LivePageDoctorCommand(app));
    app.singleton('command.live.pages.install', () => new LivePageInstallCommand(app));
    app.singleton('command.live.views.doctor', () => new LiveViewDoctorCommand(app));
    app.singleton('command.make.live.markdown', () => new MakeLiveMarkdownCommand(app));

    // Let ConsoleServiceProvider discover provider-owned commands during syncFromContainer().
    try { app.tag?.('command.live.doctor', 'console.command'); } catch {}
    try { app.tag?.('command.live.pages.doctor', 'console.command'); } catch {}
    try { app.tag?.('command.live.pages.install', 'console.command'); } catch {}
    try { app.tag?.('command.live.views.doctor', 'console.command'); } catch {}
    try { app.tag?.('command.make.live.markdown', 'console.command'); } catch {}

    // Developer-joy aliases and primitives.
    app.singleton('LiveRuntime', () => LiveRuntime);
    app.singleton('LiveProtocolRouter', () => LiveProtocolRouter);
    app.singleton('LiveComponent', () => LiveComponent);
    app.singleton('LiveForm', () => LiveForm);
    app.singleton('LiveProp', () => LivePropDefinition);
    app.singleton('LivePropsResolver', () => LivePropsResolver);
    app.singleton('LiveComponentTreeRegistry', () => LiveComponentTreeRegistry);
    app.singleton('LiveViewFormatRegistry', () => LiveViewFormatRegistry);
    app.singleton('LiveViewRenderer', () => LiveViewRenderer);
    app.singleton('LiveAction', () => action);
    app.singleton('live.action', () => action);
    app.singleton('live.form', () => form);
    app.singleton('live.prop', () => prop);

    // Backward-compatible app helper. Do not overwrite a custom helper.
    if (typeof app.live !== 'function') {
      app.live = () => app.resolve('live');
    }

    if (typeof app.liveComponent !== 'function') {
      app.liveComponent = (name, props = {}, options = {}) => app.resolve('live').renderComponent(name, props, options);
    }

    if (typeof app.liveViews !== 'function') {
      app.liveViews = () => app.resolve('live.views');
    }

    if (typeof app.livePages !== 'function') {
      app.livePages = () => app.resolve('live.pages');
    }

    if (typeof app.livePage !== 'function') {
      app.livePage = () => app.resolve('live.pages');
    }
  }

  async boot(context = {}) {
    const app = this.app;
    const logger = resolveLogger(app);
    const liveCfg = app.resolve('live.config');
    const startTransports = context.startTransports
      ?? context.startTransport
      ?? allowsTransportAutoStart(app);
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(app);

    if (parseBool(liveCfg.enabled, true) === false) {
     // log(logger, 'info', '[LiveServiceProvider] LIVE_ENABLED=false; Live runtime bindings are registered but boot is skipped.');
      return;
    }

    try {
      if (!this._autoRegistered) {
        this._autoRegistered = true;
        await this._autoRegisterComponents(logger);
      }

      this._wireViewHelpers(logger);
      this._wireInternalRoutes(logger);

      const runtime = app.resolve('live');
      const router = app.resolve('live.router');

      // Protocol listeners are passive bindings, not transport starts. During
      // `node raw serve`, Console intentionally boots providers under a network
      // auto-start embargo and Unified creates the physical WebSocket engine only
      // during the explicit server handoff. Observe that side-effect-free manager
      // only for a server-owning lifecycle; finite commands remain observer-free.
      if (startTransports || this._shouldObserveTransportHandoff(context)) {
        this._observeTransportManagers(router, liveCfg, logger);
      }

      if (startTransports) await this._attachTransports(router, liveCfg, logger);
      if (startBackground) await this._startCluster(liveCfg, logger);

      runtime.metrics?.set?.('components_registered', runtime.registry?.list?.().length || 0);

      safeResolve(app, 'events')?.dispatch?.('live:ready', runtime.health());

      if (parseBool(liveCfg.bootSummary ?? process.env.LIVE_BOOT_SUMMARY, true)) {
        const health = runtime.health();
        // log(
        //   logger,
        //   'info',
        //   `[LiveServiceProvider] Ready: components=${health.components}, transports=${Array.from(this._attachedTransports).join(',') || 'none'}, state=${liveCfg?.state?.driver || 'memory'}`
        // );
      }
    } catch (error) {
      log(logger, 'error', '[LiveServiceProvider] Boot failed:', error?.stack || error?.message || error);

      const failFast = parseBool(
        liveCfg.failFast ?? process.env.LIVE_FAIL_FAST,
        (process.env.APP_ENV || process.env.NODE_ENV) === 'production'
      );

      if (failFast) throw error;
    }
  }

  async teardown() {
    const logger = resolveLogger(this.app);

    this._disposeTransportObservers();

    try {
      const cluster = safeResolve(this.app, 'live.cluster');
      if (cluster && typeof cluster.stop === 'function') await cluster.stop();
    } catch (error) {
      log(logger, 'warn', '[LiveServiceProvider] Cluster stop failed:', error?.message || error);
    }

    try {
      const router = safeResolve(this.app, 'live.router');
      if (router && typeof router.close === 'function') await router.close();
    } catch (error) {
      log(logger, 'warn', '[LiveServiceProvider] Protocol router close failed:', error?.message || error);
    }

    try {
      const runtime = safeResolve(this.app, 'live');
      if (runtime && typeof runtime.close === 'function') await runtime.close();
    } catch (error) {
      log(logger, 'warn', '[LiveServiceProvider] Runtime close failed:', error?.message || error);
    }

    try {
      const views = safeResolve(this.app, 'live.views');
      if (views && typeof views.close === 'function') await views.close();
    } catch (error) {
      log(logger, 'warn', '[LiveServiceProvider] Live view renderer close failed:', error?.message || error);
    }

    try {
      const state = safeResolve(this.app, 'live.state');
      if (state && typeof state.close === 'function') await state.close();
    } catch (error) {
      log(logger, 'warn', '[LiveServiceProvider] State store close failed:', error?.message || error);
    }

    this._attachedTransports.clear();
    this._attachedTransportEndpoints = new WeakSet();
    this._clusterStarted = false;
    safeResolve(this.app, 'events')?.dispatch?.('live:stopped');
  }

  _liveConfig() {
    const config = safeResolve(this.app, 'config');
    const liveCfg = cfgGet(config, 'live', {}) || {};

    return {
      ...liveCfg,
      enabled: envBool('LIVE_ENABLED', liveCfg.enabled ?? true),
      failFast: envBool('LIVE_FAIL_FAST', liveCfg.failFast),
      bootSummary: envBool('LIVE_BOOT_SUMMARY', liveCfg.bootSummary ?? true),
      components: isPlainObject(liveCfg.components) ? liveCfg.components : {},
      metrics: isPlainObject(liveCfg.metrics) ? liveCfg.metrics : {},
      rooms: isPlainObject(liveCfg.rooms) ? liveCfg.rooms : {},
      roomPolicy: isPlainObject(liveCfg.roomPolicy) ? liveCfg.roomPolicy : {},
      state: isPlainObject(liveCfg.state) ? liveCfg.state : {},
      security: isPlainObject(liveCfg.security) ? liveCfg.security : {},
      props: isPlainObject(liveCfg.props) ? liveCfg.props : {},
      views: isPlainObject(liveCfg.views) ? liveCfg.views : {},
      tree: isPlainObject(liveCfg.tree) ? liveCfg.tree : {},
      delivery: isPlainObject(liveCfg.delivery) ? liveCfg.delivery : {},
      scheduler: isPlainObject(liveCfg.scheduler) ? liveCfg.scheduler : {},
      resume: isPlainObject(liveCfg.resume) ? liveCfg.resume : {},
      idempotency: isPlainObject(liveCfg.idempotency) ? liveCfg.idempotency : {},
      transports: {
        ...(isPlainObject(liveCfg.transports) ? liveCfg.transports : {}),
        ws: envBool('LIVE_WS', deepGet(liveCfg, 'transports.ws', true)),
        tcp: envBool('LIVE_TCP', deepGet(liveCfg, 'transports.tcp', true)),
      },
      routes: {
        ...(isPlainObject(liveCfg.routes) ? liveCfg.routes : {}),
      },
      pages: this._livePagesConfig(liveCfg),
      cluster: {
        ...(isPlainObject(liveCfg.cluster) ? liveCfg.cluster : {}),
      },
    };
  }

  _livePagesConfig(liveCfg = {}) {
    const pageCfg = isPlainObject(liveCfg.pages) ? liveCfg.pages : {};
    const config = safeResolve(this.app, 'config');

    const env = (name, fallback = undefined) => {
      const value = envString(name);
      return value === undefined ? fallback : value;
    };

    // Live and the WebSocket provider must describe the same physical upgrade
    // endpoint. An empty Live-only path previously produced ws://host:port even
    // when the canonical WebSocket provider was mounted at /realtime.
    const configuredWsPath = deepGet(pageCfg, 'client.wsPath', undefined);
    const inheritedWsPath = cfgGet(config, 'ws.path', cfgGet(config, 'websocket.path', '/'));
    const clientWsPath = env('LIVE_CLIENT_WS_PATH', configuredWsPath || inheritedWsPath || '/');

    return {
      ...pageCfg,
      enabled: envBool('LIVE_PAGES_ENABLED', pageCfg.enabled ?? true),
      defaultMode: env('LIVE_PAGE_MODE', pageCfg.defaultMode || 'page'),
      layout: env('LIVE_PAGE_LAYOUT', pageCfg.layout || 'layouts.live.app'),
      spaLayout: env('LIVE_PAGE_SPA_LAYOUT', pageCfg.spaLayout || 'layouts.live.spa'),
      target: env('LIVE_PAGE_TARGET', pageCfg.target || liveCfg.spaTarget || '#app'),
      layoutTarget: env('LIVE_PAGE_LAYOUT_TARGET', pageCfg.layoutTarget || '#rn-layout'),
      layoutOnSpa: envBool('LIVE_PAGE_LAYOUT_ON_SPA', pageCfg.layoutOnSpa ?? true),
      morph: envBool('LIVE_PAGE_MORPH', pageCfg.morph ?? true),
      preserveScroll: envBool('LIVE_PAGE_PRESERVE_SCROLL', pageCfg.preserveScroll ?? true),
      titleStrategy: env('LIVE_PAGE_TITLE_STRATEGY', pageCfg.titleStrategy || 'server'),
      script: env('LIVE_CLIENT_SCRIPT', pageCfg.script || '/assets/js/live.js'),
      adapterScript: env('LIVE_PAGE_ADAPTER_SCRIPT', pageCfg.adapterScript || '/assets/js/rawnode-live-page.js'),
      sdspaScript: env('LIVE_PAGE_SDSPA_SCRIPT', pageCfg.sdspaScript || '/assets/js/rawnode-sdspa.js'),
      stylesheet: env('LIVE_PAGE_STYLESHEET', pageCfg.stylesheet || '/assets/css/rawnode-live-page.css'),
      regions: toList(env('LIVE_PAGE_REGIONS', pageCfg.regions || [])),
      assets: {
        ...(isPlainObject(pageCfg.assets) ? pageCfg.assets : {}),
        enabled: envBool('LIVE_PAGE_ASSETS', deepGet(pageCfg, 'assets.enabled', true)),
        autoStyles: envBool('LIVE_PAGE_AUTO_STYLES', deepGet(pageCfg, 'assets.autoStyles', true)),
        autoScripts: envBool('LIVE_PAGE_AUTO_SCRIPTS', deepGet(pageCfg, 'assets.autoScripts', true)),
        reloadScripts: envBool('LIVE_PAGE_RELOAD_SCRIPTS', deepGet(pageCfg, 'assets.reloadScripts', true)),
        failFast: envBool('LIVE_PAGE_ASSET_FAIL_FAST', deepGet(pageCfg, 'assets.failFast', false)),
      },
      client: {
        ...(isPlainObject(pageCfg.client) ? pageCfg.client : {}),
        debug: envBool('LIVE_CLIENT_DEBUG', deepGet(pageCfg, 'client.debug', liveCfg.trace ?? false)),
        wsPath: clientWsPath,
        authMode: env('LIVE_CLIENT_AUTH_MODE', deepGet(pageCfg, 'client.authMode', 'cookie')),
        spaNavigation: envBool('LIVE_CLIENT_SPA_NAVIGATION', deepGet(pageCfg, 'client.spaNavigation', true)),
        actionTimeoutMs: envInt('LIVE_CLIENT_ACTION_TIMEOUT_MS', deepGet(pageCfg, 'client.actionTimeoutMs', 15_000)),
        clickLockMs: envInt('LIVE_CLIENT_CLICK_LOCK_MS', deepGet(pageCfg, 'client.clickLockMs', 300)),
      },
    };
  }

  _resumeSecret(liveCfg = {}) {
    const resume = isPlainObject(liveCfg.resume) ? liveCfg.resume : {};
    const configuredKeys = Array.isArray(liveCfg.keys) ? liveCfg.keys.filter(Boolean) : [];
    const primary = configuredKeys.find((entry) => entry?.primary === true) || configuredKeys[0] || null;
    const configured = resume.secret
      || primary?.secret
      || primary?.key
      || primary?.value
      || liveCfg.secret
      || process.env.LIVE_SECRET
      || process.env.RAWNODE_LIVE_SECRET
      || process.env.APP_KEY;

    if (configured) return String(configured);

    const config = safeResolve(this.app, 'config');
    const environment = String(
      process.env.APP_ENV
      || process.env.NODE_ENV
      || cfgGet(config, 'app.env', 'production')
      || 'production'
    ).toLowerCase();

    if (environment === 'production') {
      const error = new Error('RawNode Live resume requires LIVE_SECRET, RAWNODE_LIVE_SECRET, APP_KEY, or a configured Live key in production.');
      error.code = 'LIVE_RESUME_SECRET_REQUIRED';
      throw error;
    }

    if (!this._ephemeralResumeSecret) {
      this._ephemeralResumeSecret = randomBytes(32).toString('base64url');
    }
    return this._ephemeralResumeSecret;
  }

  _createRuntime() {
    const app = this.app;
    const liveCfg = app.resolve('live.config');
    const spa = app.resolve('live.spa');
    const logger = resolveLogger(app);

    const runtime = new LiveRuntime(app, {
      registry: app.resolve('live.registry'),
      metrics: app.resolve('live.metrics'),
      roomPolicy: app.resolve('live.rooms'),
      stateStore: app.resolve('live.state'),
      propsResolver: app.resolve('live.props'),
      viewRenderer: app.resolve('live.viewRenderer'),
      treeRegistry: app.resolve('live.treeRegistry'),
      operationLedger: app.resolve('live.operations'),
      scheduler: app.resolve('live.scheduler'),
      resumeRegistry: app.resolve('live.resume'),
      identityResolver: safeResolve(app, 'live.identityResolver'),
      logger,
      secret: liveCfg.secret,
      keys: liveCfg.keys,
      trace: liveCfg.trace,
      defaultRoom: liveCfg.defaultRoom,
      spaTarget: liveCfg.spaTarget,
      limits: liveCfg.limits,
      navigation: liveCfg.navigation,
      actions: liveCfg.actions,
      security: liveCfg.security,
      props: liveCfg.props,
      tree: liveCfg.tree,
      delivery: liveCfg.delivery,
      schedulerOptions: liveCfg.scheduler,
      batching: liveCfg.batching,
      resume: liveCfg.resume,
      idempotency: liveCfg.idempotency,
      onNavigate: this._createNavigateHandler(spa),
    });

    runtime.provider = this;
    return runtime;
  }

  _createNavigateHandler(spa) {
    return async ({ url, cookie, target, morph, preserveScroll, titleStrategy }) => {
      const page = await spa.render(url, { cookie: cookie || '' });
      const headers = isPlainObject(page?.headers) ? page.headers : {};
      const header = (name) => getHeader(headers, name);
      const statusCode = Number(page?.statusCode || 200);
      const location = header('location');

      if (isRedirectStatus(statusCode) && location) {
        return { redirect: String(location) };
      }

      const isServerDrivenSpa = String(header('x-rawnode-sdspa') || '') === '1';
      if (!isServerDrivenSpa) {
        return { redirect: String(page?.url || url || '/') };
      }

      const regions = (() => {
        const value = header('x-rawnode-sdspa-regions');
        if (typeof value !== 'string' || !value.trim()) return [];
        try {
          const parsed = JSON.parse(value);
          if (Array.isArray(parsed)) return parsed.map(String).map((entry) => entry.trim()).filter(Boolean);
        } catch {}
        return value.split(',').map((entry) => entry.trim()).filter(Boolean);
      })();

      const morphHeader = header('x-rawnode-sdspa-morph');
      const scrollHeader = header('x-rawnode-sdspa-preserve-scroll');

      return {
        target: typeof header('x-rawnode-sdspa-target') === 'string'
          ? header('x-rawnode-sdspa-target')
          : (target || '#app'),
        html: String(page?.html || ''),
        title: typeof header('x-rawnode-sdspa-title') === 'string'
          ? header('x-rawnode-sdspa-title')
          : (page?.title ? String(page.title) : null),
        titleStrategy: typeof header('x-rawnode-sdspa-title-strategy') === 'string'
          ? header('x-rawnode-sdspa-title-strategy')
          : (titleStrategy || null),
        morph: morphHeader === '1' ? true : morphHeader === '0' ? false : (typeof morph === 'boolean' ? morph : null),
        preserveScroll: scrollHeader === '1' ? true : scrollHeader === '0' ? false : (typeof preserveScroll === 'boolean' ? preserveScroll : null),
        layout: typeof header('x-rawnode-sdspa-layout') === 'string' ? header('x-rawnode-sdspa-layout') : null,
        regions,
        url: page?.url || url,
        statusCode,
        headers,
      };
    };
  }

  _createCluster() {
    const app = this.app;
    const liveCfg = app.resolve('live.config');
    const clusterCfg = isPlainObject(liveCfg.cluster) ? liveCfg.cluster : {};
    const enabled = envBool('LIVE_CLUSTER_ENABLED', parseBool(clusterCfg.enabled, false));

    if (!enabled) return null;

    const redis = clusterCfg.redis
      || resolveFirst(app, ['redis.publisher', 'redis', 'cache.redis'], null);

    if (!redis || typeof redis.publish !== 'function' || typeof redis.subscribe !== 'function') {
      return null;
    }

    const cluster = new LiveCluster({
      redis,
      runtime: app.resolve('live'),
      logger: resolveLogger(app),
      channel: envString('LIVE_CLUSTER_CHANNEL') || clusterCfg.channel || 'rawnode:live',
      nodeId: envString('NODE_ID') || clusterCfg.nodeId || undefined,
    });

    app.resolve('live').cluster = cluster;
    return cluster;
  }

  async _startCluster(liveCfg, logger) {
    const clusterCfg = isPlainObject(liveCfg.cluster) ? liveCfg.cluster : {};
    const enabled = envBool('LIVE_CLUSTER_ENABLED', parseBool(clusterCfg.enabled, false));
    if (!enabled || this._clusterStarted) return;

    const cluster = safeResolve(this.app, 'live.cluster');
    if (!cluster) {
      log(logger, 'warn', '[LiveServiceProvider] LIVE_CLUSTER_ENABLED=true but no Redis pub/sub client is available.');
      return;
    }

    await cluster.start();
    this._clusterStarted = true;
    //log(logger, 'info', `[LiveServiceProvider] Cluster bridge listening on ${cluster.channel}.`);
  }

  _shouldObserveTransportHandoff(context = {}) {
    const invocation = isPlainObject(context?.invocation) ? context.invocation : context;
    const consoleInvocation = context?.console === true
      || String(invocation?.kind || invocation?.runtime || '').toLowerCase() === 'console';

    if (!consoleInvocation) return true;

    const command = String(context?.command || invocation?.command || '').trim().toLowerCase();
    if (command === 'serve') return true;

    const metadata = isPlainObject(invocation?.metadata)
      ? invocation.metadata
      : (isPlainObject(context?.metadata) ? context.metadata : {});
    if (metadata.explicitTransportHandoff === true) return true;

    // Defensive compatibility for full provider-graph boots whose command name
    // was not propagated by an older Console runtime. Finite commands use the
    // selective lifecycle and therefore never satisfy this branch.
    return metadata.selective === false
      && (context?.profile === 'full' || metadata.applicationBootEmbargo === true);
  }

  _observeTransportManagers(router, liveCfg, logger) {
    if (this._transportObservationStarted) return;

    const transports = isPlainObject(liveCfg.transports) ? liveCfg.transports : {};
    if (!parseBool(transports.ws, true)) return;

    // Resolving ws.manager is side-effect free: it returns the provider-owned
    // lifecycle manager but does not construct or attach a WebSocket engine.
    const manager = resolveFirst(this.app, ['ws.manager', 'ws.runtime'], null);
    if (!manager || typeof manager.on !== 'function') return;
    this._transportObservationStarted = true;

    const attach = (endpoint) => {
      try {
        this._attachWsEndpoint(router, endpoint, logger);
      } catch (error) {
        log(logger, 'error', '[LiveServiceProvider] Deferred WebSocket protocol attachment failed:', error?.stack || error?.message || error);
      }
    };

    manager.on('created', attach);
    this._transportObservers.push({ target: manager, event: 'created', handler: attach });

    // WebSocket may already have been constructed by an eager/background
    // provider earlier in the same boot. Peek only; never call engine() here.
    const existing = typeof manager.peekEngine === 'function'
      ? manager.peekEngine()
      : typeof manager.currentEngine === 'function'
        ? manager.currentEngine()
        : manager._engine || null;
    if (existing) attach(existing);
  }

  _attachWsEndpoint(router, endpoint, _logger = null) {
    if (!endpoint || typeof endpoint.on !== 'function') return false;
    if (this._attachedTransportEndpoints.has(endpoint)) return false;
    router.attachWs(endpoint);
    this._attachedTransportEndpoints.add(endpoint);
    this._attachedTransports.add('ws');
    return true;
  }

  _disposeTransportObservers() {
    for (const observer of this._transportObservers.splice(0)) {
      try { observer.target?.off?.(observer.event, observer.handler); } catch {}
      try { observer.target?.removeListener?.(observer.event, observer.handler); } catch {}
    }
    this._transportObservationStarted = false;
  }

  async _attachTransports(router, liveCfg, logger) {
    const transports = isPlainObject(liveCfg.transports) ? liveCfg.transports : {};

    const wsEnabled = parseBool(transports.ws, true);
    if (wsEnabled) {
      const ws = resolveFirst(this.app, toList(transports.wsBindings || transports.wsBinding).length
        ? toList(transports.wsBindings || transports.wsBinding)
        : ['ws', 'websocket', 'io']);

      this._attachWsEndpoint(router, ws, logger);
    }

    const tcpEnabled = parseBool(transports.tcp, true);
    if (tcpEnabled) {
      const tcp = resolveFirst(this.app, toList(transports.tcpBindings || transports.tcpBinding).length
        ? toList(transports.tcpBindings || transports.tcpBinding)
        : ['tcp', 'tcp.io', 'io.tcp']);

      if (tcp && typeof tcp.on === 'function' && !this._attachedTransports.has('tcp')) {
        router.attachTcp(tcp);
        this._attachedTransports.add('tcp');
      }
    }

    if (!this._attachedTransports.size) {
      log(logger, 'warn', '[LiveServiceProvider] No WS/TCP transport was attached. SSR helpers still work, but browser Live actions need a transport.');
    }
  }

  _wireViewHelpers(logger) {
    if (this._viewWired) return;

    const view = safeResolve(this.app, 'view');
    if (!view || typeof view.helper !== 'function') return;

    const app = this.app;

    view.helper('live', async (name, props = {}, options = {}) => {
      return await app.resolve('live').renderComponent(name, props, options);
    });

    view.helper('liveChild', async (parent, name, props = {}, options = {}) => {
      if (!parent || typeof parent.child !== 'function') {
        throw Object.assign(new Error('liveChild() requires the current $component as its first argument.'), {
          code: 'LIVE_CHILD_PARENT_REQUIRED',
        });
      }
      return await parent.child(name, props, options);
    });

    view.helper('liveScript', (src = '/assets/js/live.js') => {
      const safeSrc = escapeHtml(src);
      return `<script type="module" src="${safeSrc}"></script>`;
    });

    if (typeof view.directive === 'function') {
      view.directive('live', (args) => {
        const expression = String(args || '').trim();
        if (!expression) return `_out += '';`;
        return `_out += await live(${expression});`;
      });

      view.directive('liveChild', (args) => {
        const expression = String(args || '').trim();
        if (!expression) return `_out += '';`;
        return `_out += await liveChild(${expression});`;
      });

      view.directive('liveScript', (args) => {
        const expression = String(args || '').trim();
        return expression ? `_out += liveScript(${expression});` : `_out += liveScript();`;
      });
    }

    view.helper('livePageConfig', (extra = {}) => app.resolve('live.pages').renderConfigJson(extra));

    view.helper('livePageScripts', (mode = 'page') => {
      const cfg = app.resolve('live.pages').settings();
      const scripts = [cfg.adapterScript];
      if (String(mode).toLowerCase() === 'sdspa' || String(mode).toLowerCase() === 'spa') scripts.push(cfg.sdspaScript);
      scripts.push(cfg.script);
      return scripts
        .filter(Boolean)
        .map((src) => `<script type="module" src="${escapeHtml(src)}"></script>`)
        .join('\n');
    });

    view.helper('livePageStyles', () => {
      const href = app.resolve('live.pages').settings().stylesheet || '/assets/css/rawnode-live-page.css';
      return `<link rel="stylesheet" href="${escapeHtml(href)}" data-rn-head />`;
    });

    this._viewWired = true;
    // log(logger, 'info', '[LiveServiceProvider] View helpers registered: live(), @live(...), liveScript(), @liveScript(), livePageConfig(), livePageScripts(), livePageStyles().');
  }

  _wireInternalRoutes(logger) {
    if (this._routesWired) return;

    const app = this.app;
    const router = safeResolve(app, 'router');
    if (!router || typeof router.get !== 'function') return;

    const config = safeResolve(app, 'config');
    const liveCfg = app.resolve('live.config');
    const routesCfg = isPlainObject(liveCfg.routes) ? liveCfg.routes : {};

    const internalRoutesEnabled = envBool(
      'LIVE_INTERNAL_ROUTES',
      parseBool(routesCfg.enabled, parseBool(cfgGet(config, 'http.internalRoutes', process.env.HTTP_INTERNAL_ROUTES), false))
    );

    const healthEnabled = envBool('LIVE_HEALTH_ROUTE', parseBool(routesCfg.health, internalRoutesEnabled));
    const metricsEnabled = envBool(
      'LIVE_METRICS_ROUTE',
      parseBool(routesCfg.metrics, parseBool(cfgGet(config, 'http.metricsRoute', process.env.HTTP_METRICS_ROUTE), false))
    );

    if (!healthEnabled && !metricsEnabled) return;

    const healthPath = envString('LIVE_HEALTH_PATH') || routesCfg.healthPath || '/health/live';
    const metricsPath = envString('LIVE_METRICS_PATH') || routesCfg.metricsPath || '/metrics/live';

    if (healthEnabled) {
      router.get(healthPath, async (_req, res) => {
        const runtime = app.resolve('live');
        return sendJson(res, runtime.health().ok ? 200 : 503, runtime.health());
      });
    }

    if (metricsEnabled) {
      router.get(metricsPath, async (_req, res) => {
        const metrics = app.resolve('live.metrics');
        const body = typeof metrics.prometheus === 'function'
          ? metrics.prometheus()
          : JSON.stringify(metrics.snapshot?.() || {}, null, 2);
        return sendText(res, 200, body, 'text/plain; version=0.0.4; charset=utf-8');
      });
    }

    const pagesManifestEnabled = envBool('LIVE_PAGES_MANIFEST_ROUTE', parseBool(routesCfg.pagesManifest, false));
    if (pagesManifestEnabled) {
      const pagesManifestPath = envString('LIVE_PAGES_MANIFEST_PATH') || routesCfg.pagesManifestPath || '/__live/pages';
      router.get(pagesManifestPath, async (_req, res) => sendJson(res, 200, app.resolve('live.pages').manifest()));
    }

    this._routesWired = true;
    // log(logger, 'info', `[LiveServiceProvider] Internal routes wired: ${healthEnabled ? healthPath : ''} ${metricsEnabled ? metricsPath : ''}`.trim());
  }

  async _autoRegisterComponents(logger) {
    const app = this.app;
    const liveCfg = app.resolve('live.config');
    const componentCfg = isPlainObject(liveCfg.components) ? liveCfg.components : {};

    let paths = componentCfg.paths;
    if (typeof paths === 'string' && paths.trim()) paths = [paths.trim()];
    if (!Array.isArray(paths) || !paths.length) paths = ['app/Http/Live', 'app/Live'];

    const recursive = parseBool(componentCfg.recursive, true);
    const aliases = parseBool(componentCfg.aliases, true);
    const naming = typeof componentCfg.naming === 'string' && componentCfg.naming ? componentCfg.naming : 'kebab';
    const ignore = normalizeIgnoreMatcher(componentCfg.ignore);
    const root = app.rootPath || process.cwd();

    const existsDir = async (absolutePath) => {
      try { return (await stat(absolutePath)).isDirectory(); } catch { return false; }
    };

    let enabled = parseBool(componentCfg.autoRegister, false);
    if (componentCfg.autoRegister === undefined) {
      enabled = false;
      for (const rel of paths) {
        const absolute = path.isAbsolute(rel) ? rel : path.join(root, rel);
        if (await existsDir(absolute)) { enabled = true; break; }
      }
    }

    if (!enabled) return;

    const registry = app.resolve('live.registry');
    let discovered = 0;
    const registered = [];

    for (const rel of paths) {
      const baseAbs = path.isAbsolute(rel) ? rel : path.join(root, rel);
      if (!(await existsDir(baseAbs))) continue;

      const stack = [baseAbs];
      while (stack.length) {
        const current = stack.pop();
        let entries = [];

        try {
          entries = await readdir(current, { withFileTypes: true });
        } catch (error) {
          log(logger, 'warn', `[LiveServiceProvider] Could not read component directory ${current}:`, error?.message || error);
          continue;
        }

        for (const entry of entries) {
          if (ignore(entry.name)) continue;

          const full = path.join(current, entry.name);
          if (entry.isDirectory()) {
            if (recursive) stack.push(full);
            continue;
          }

          if (!entry.isFile() || !/\.[cm]?js$/i.test(entry.name)) continue;

          const relFile = path.relative(baseAbs, full).replace(/\.[cm]?js$/i, '');
          const parts = relFile.split(path.sep).filter(Boolean);
          if (!parts.length) continue;

          const baseName = parts[parts.length - 1];
          const mod = await this._importComponent(full, logger);
          if (!mod) continue;

          const Component = this._resolveComponentExport(mod, baseName);
          if (!Component) continue;

          const rawKey = parts.join('.');
          const primaryKey = naming === 'kebab' ? parts.map(toKebab).join('.') : rawKey;
          const explicitKey = Component.componentName || Component.key || Component.liveName || null;
          const key = explicitKey ? String(explicitKey).trim() : primaryKey;

          this._registerComponentAlias(registry, key, Component, registered);
          discovered++;

          if (aliases) {
            this._registerComponentAlias(registry, rawKey, Component, registered);
            this._registerComponentAlias(registry, primaryKey, Component, registered);
            this._registerComponentAlias(registry, parts.map(toKebab).join('/'), Component, registered);

            if (parts.length === 1) {
              this._registerComponentAlias(registry, toKebab(baseName), Component, registered);
              this._registerComponentAlias(registry, baseName, Component, registered);
            }
          }
        }
      }
    }

    if (discovered > 0) {
      //log(logger, 'info', `[LiveServiceProvider] Auto-registered ${discovered} Live components (${registered.length} names).`);
    }
  }

  async _importComponent(filePath, logger) {
    try {
      return await import(pathToFileURL(filePath).href);
    } catch (error) {
      log(logger, 'warn', `[LiveServiceProvider] Component import failed: ${filePath}:`, error?.message || error);
      return null;
    }
  }

  _resolveComponentExport(mod, baseName) {
    if (typeof mod?.default === 'function') return mod.default;
    if (typeof mod?.[baseName] === 'function') return mod[baseName];

    const normalizedBase = toKebab(baseName);
    for (const [key, value] of Object.entries(mod || {})) {
      if (typeof value !== 'function') continue;
      if (toKebab(key) === normalizedBase) return value;
    }

    return null;
  }

  _registerComponentAlias(registry, name, Component, registered) {
    const key = String(name || '').trim();
    if (!key) return;
    registry.register(key, Component);
    registered.push(key);
  }
}

export default LiveServiceProvider;
