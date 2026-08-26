'use strict';
// src/foundation/providers/SdspaServiceProvider.js

import {
  SdspaManager,
  SdspaManifest,
  SdspaMiddleware,
} from '#routes/http/index.js';

/* -------------------------------------------------------------------------- */
/*                               tiny utilities                               */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const DURATION_RE = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)?$/i;
const SECRETISH = /password|secret|token|cookie|authorization|hash|pepper|key|credential|private/i;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepGet(object, path, fallback = undefined) {
  if (!object || typeof path !== 'string' || path === '') return fallback;
  const parts = path.split('.');
  let cursor = object;
  for (const part of parts) {
    if (cursor == null) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}

function configGet(config, key, fallback = undefined) {
  if (!config) return fallback;
  if (typeof config.get === 'function') {
    try {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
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
  if (typeof value === 'number') return value !== 0;
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envBool(name, fallback = false) {
  const value = envString(name);
  return value === undefined ? fallback : parseBool(value, fallback);
}

function envInt(name, fallback = undefined) {
  const value = envString(name);
  if (value === undefined) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function parseDurationMs(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));
  const match = String(value).trim().match(DURATION_RE);
  if (!match) return fallback;
  const n = Number(match[1]);
  if (!Number.isFinite(n)) return fallback;
  const unit = (match[2] || 'ms').toLowerCase();
  const multiplier = unit === 'd' ? 86_400_000 : unit === 'h' ? 3_600_000 : unit === 'm' ? 60_000 : unit === 's' ? 1_000 : 1;
  return Math.max(0, Math.trunc(n * multiplier));
}

function envDuration(name, fallback = 0) {
  const value = envString(name);
  return value === undefined ? parseDurationMs(fallback, fallback) : parseDurationMs(value, parseDurationMs(fallback, fallback));
}

function normalizeList(value, fallback = []) {
  const raw = value === undefined ? fallback : value;
  if (raw === undefined || raw === null || raw === false || raw === '') return [];
  const list = Array.isArray(raw) ? raw : String(raw).split(',');
  return Array.from(new Set(list.map((item) => String(item || '').trim()).filter(Boolean)));
}

function envList(name, fallback = []) {
  const value = envString(name);
  return value === undefined ? normalizeList(fallback, []) : normalizeList(value, []);
}

function firstDefined(...values) {
  for (const value of values) if (value !== undefined && value !== null) return value;
  return undefined;
}

function safeResolve(app, key, fallback = null) {
  try {
    return app?.resolve?.(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function safeHas(app, key) {
  try {
    return !!app?.container?.has?.(key);
  } catch {
    return false;
  }
}

function resolveLogger(app) {
  const logger = safeResolve(app, 'logger');
  if (logger && (typeof logger.info === 'function' || typeof logger.log === 'function')) return logger;
  return console;
}

function log(logger, level, ...args) {
  const fn = logger?.[level] || logger?.log || console.log;
  try { fn.call(logger, ...args); } catch { console.log(...args); }
}

function currentEnv() {
  return String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
}

function publicSettings(settings) {
  const redact = (value, key = '') => {
    if (SECRETISH.test(String(key))) return value ? '[redacted]' : value;
    if (Array.isArray(value)) return value.map((entry) => redact(entry, key));
    if (isPlainObject(value)) {
      const out = {};
      for (const [k, v] of Object.entries(value)) out[k] = redact(v, k);
      return out;
    }
    return value;
  };
  return redact(settings);
}

/* -------------------------------------------------------------------------- */
/*                            settings normalization                           */
/* -------------------------------------------------------------------------- */

function normalizeSdspaSettings(config) {
  const raw = isPlainObject(configGet(config, 'sdspa', {})) ? configGet(config, 'sdspa', {}) : {};
  const env = currentEnv();
  const prod = env === 'production';

  const rawHead = isPlainObject(raw.head) ? raw.head : {};
  const rawNavigation = isPlainObject(raw.navigation) ? raw.navigation : {};
  const rawHistory = isPlainObject(raw.history) ? raw.history : {};
  const rawScroll = isPlainObject(raw.scroll) ? raw.scroll : {};
  const rawClient = isPlainObject(raw.client) ? raw.client : {};
  const rawDiagnostics = isPlainObject(raw.diagnostics) ? raw.diagnostics : {};
  const rawDiagnosticsRoutes = isPlainObject(rawDiagnostics.routes) ? rawDiagnostics.routes : {};
  const rawSecurity = isPlainObject(raw.security) ? raw.security : {};
  const rawMetrics = isPlainObject(raw.metrics) ? raw.metrics : {};
  const rawMiddlewareLayer = isPlainObject(raw.middlewareLayer) ? raw.middlewareLayer : {};
  const rawManifest = isPlainObject(raw.manifest) ? raw.manifest : {};

  const enabled = envBool('SDSPA_ENABLED', raw.enabled !== false);
  const internalRoutes = envBool(
    'SDSPA_INTERNAL_ROUTES',
    firstDefined(rawDiagnosticsRoutes.enabled, rawDiagnostics.internalRoutes, envBool('HTTP_INTERNAL_ROUTES', false))
  );

  return {
    enabled,
    env,
    production: prod,
    bootSummary: envBool('SDSPA_BOOT_SUMMARY', firstDefined(raw.bootSummary, true)),
    failFast: envBool('SDSPA_FAIL_FAST', firstDefined(raw.failFast, prod)),

    layout: envString('SDSPA_LAYOUT') ?? raw.layout ?? 'layouts.app',
    target: envString('SDSPA_TARGET') ?? raw.target ?? '#app',
    layoutTarget: envString('SDSPA_LAYOUT_TARGET') ?? raw.layoutTarget ?? '#rn-layout',
    preserveScroll: envBool('SDSPA_PRESERVE_SCROLL', firstDefined(raw.preserveScroll, true)),
    morph: envBool('SDSPA_MORPH', firstDefined(raw.morph, true)),
    layoutOnSpa: envBool('SDSPA_LAYOUT_ON_SPA', firstDefined(raw.layoutOnSpa, true)),
    titleStrategy: envString('SDSPA_TITLE_STRATEGY') ?? raw.titleStrategy ?? 'server',
    regions: envList('SDSPA_REGIONS', raw.regions || []),
    middleware: envList('SDSPA_MIDDLEWARE', raw.middleware || []),

    head: {
      enabled: envBool('SDSPA_HEAD', firstDefined(rawHead.enabled, true)),
      attr: envString('SDSPA_HEAD_ATTR') ?? rawHead.attr ?? 'data-rn-head',
      manageAttr: envString('SDSPA_HEAD_MANAGE_ATTR') ?? rawHead.manageAttr ?? 'data-rn-spa-head',
      allowInlineScripts: envBool('SDSPA_HEAD_INLINE_SCRIPTS', firstDefined(rawHead.allowInlineScripts, false)),
    },

    navigation: {
      enabled: envBool('SDSPA_NAVIGATION', firstDefined(rawNavigation.enabled, enabled)),
      sameOrigin: envBool('SDSPA_SAME_ORIGIN', firstDefined(rawNavigation.sameOrigin, true)),
      interceptLinks: envBool('SDSPA_LINKS', firstDefined(rawNavigation.interceptLinks, true)),
      interceptForms: envBool('SDSPA_FORMS', firstDefined(rawNavigation.interceptForms, true)),
      prefetch: envBool('SDSPA_PREFETCH', firstDefined(rawNavigation.prefetch, false)),
      timeoutMs: envDuration('SDSPA_TIMEOUT', firstDefined(rawNavigation.timeoutMs, '30s')),
      allowedPrefixes: envList('SDSPA_ALLOWED_PREFIXES', rawNavigation.allowedPrefixes || ['/']),
      deny: envList('SDSPA_DENY', rawNavigation.deny || []),
    },

    history: {
      enabled: envBool('SDSPA_HISTORY', firstDefined(rawHistory.enabled, true)),
      restoreOnPop: envBool('SDSPA_HISTORY_RESTORE', firstDefined(rawHistory.restoreOnPop, true)),
    },

    scroll: {
      restore: envBool('SDSPA_SCROLL_RESTORE', firstDefined(rawScroll.restore, true)),
      topOnNavigate: envBool('SDSPA_SCROLL_TOP', firstDefined(rawScroll.topOnNavigate, true)),
    },

    client: {
      enabled: envBool('SDSPA_CLIENT', firstDefined(rawClient.enabled, true)),
      scriptPath: envString('SDSPA_CLIENT_SCRIPT') ?? rawClient.scriptPath ?? '/assets/js/rawnode-sdspa.js',
      autoStart: envBool('SDSPA_CLIENT_AUTOSTART', firstDefined(rawClient.autoStart, true)),
      exposeGlobal: envBool('SDSPA_CLIENT_GLOBAL', firstDefined(rawClient.exposeGlobal, true)),
    },

    middlewareLayer: {
      enabled: envBool('SDSPA_MIDDLEWARE_ENABLED', firstDefined(rawMiddlewareLayer.enabled, enabled)),
      global: envBool('SDSPA_GLOBAL_MIDDLEWARE', firstDefined(rawMiddlewareLayer.global, true)),
      allowedMethods: envList('SDSPA_ALLOWED_METHODS', rawMiddlewareLayer.allowedMethods || ['GET', 'HEAD']),
      markAccepted: envBool('SDSPA_MARK_ACCEPTED', firstDefined(rawMiddlewareLayer.markAccepted, true)),
    },

    diagnostics: {
      enabled: envBool('SDSPA_DIAGNOSTICS', firstDefined(rawDiagnostics.enabled, true)),
      routes: {
        enabled: internalRoutes,
        basePath: envString('SDSPA_INTERNAL_BASE') ?? rawDiagnosticsRoutes.basePath ?? '/__rawnode/sdspa',
        summaryPath: envString('SDSPA_SUMMARY_PATH') ?? rawDiagnosticsRoutes.summaryPath ?? '/__rawnode/sdspa',
        routesPath: envString('SDSPA_ROUTES_PATH') ?? rawDiagnosticsRoutes.routesPath ?? '/__rawnode/sdspa/routes',
        configPath: envString('SDSPA_CONFIG_PATH') ?? rawDiagnosticsRoutes.configPath ?? '/__rawnode/sdspa/config',
      },
    },

    security: {
      sameOrigin: envBool('SDSPA_SECURITY_SAME_ORIGIN', firstDefined(rawSecurity.sameOrigin, true)),
      allowedOrigins: envList('SDSPA_ALLOWED_ORIGINS', rawSecurity.allowedOrigins || []),
      failOnCrossOrigin: envBool('SDSPA_FAIL_ON_CROSS_ORIGIN', firstDefined(rawSecurity.failOnCrossOrigin, prod)),
    },

    metrics: {
      enabled: envBool('SDSPA_METRICS', firstDefined(rawMetrics.enabled, true)),
      prefix: envString('SDSPA_METRICS_PREFIX') ?? rawMetrics.prefix ?? 'rawnode_sdspa',
    },

    manifest: {
      maxRoutes: envInt('SDSPA_MANIFEST_MAX_ROUTES', Number.isFinite(Number(rawManifest.maxRoutes)) ? Number(rawManifest.maxRoutes) : 10_000),
    },

    protocol: {
      requestHeaders: envList('SDSPA_REQUEST_HEADERS', raw.protocol?.requestHeaders || ['X-RawNode-SDSPA', 'X-RawNode-SPA', 'X-RawPress-SPA']),
      queryKeys: envList('SDSPA_QUERY_KEYS', raw.protocol?.queryKeys || ['__rawnode_sdspa', '__rawnode_spa', '__rn_sdspa', '__raw_spa_mode']),
    },
  };
}

/* -------------------------------------------------------------------------- */
/*                              service provider                              */
/* -------------------------------------------------------------------------- */

export class SdspaServiceProvider {
  static dependencies = ['app'];
  static priority = 7;

  constructor(app) {
    this.app = app;
    this._settings = null;
    this._booted = false;
  }

  register() {
    const app = this.app;
    const settings = this._settings = normalizeSdspaSettings(safeResolve(app, 'config'));

    this._singleton('sdspa.config', () => settings);
    this._singleton('sdspa.settings', () => publicSettings(settings));
    this._singleton('sdspa.manifest', () => new SdspaManifest(settings.manifest || {}));
    this._singleton('sdspa', () => new SdspaManager(app, {
      ...settings,
      manifest: safeResolve(app, 'sdspa.manifest'),
    }));

    this._singleton('sdspa.middleware', () => new SdspaMiddleware({
      ...settings,
      ...(settings.middlewareLayer || {}),
    }));
    this._singleton('middleware.sdspa', () => safeResolve(app, 'sdspa.middleware'));
    this._singleton('middleware.serverSpa', () => safeResolve(app, 'sdspa.middleware'));
    this._singleton('middleware.rawnodeSpa', () => safeResolve(app, 'sdspa.middleware'));
    this._singleton('sdspa.routeMiddleware', () => this._routeMiddlewareMap());

    if (typeof app.sdspa !== 'function') app.sdspa = () => app.resolve('sdspa');
  }

  async boot() {
    const settings = this._settings || this._config();
    const logger = resolveLogger(this.app);

    if (settings.enabled === false) {
      if (settings.bootSummary) log(logger, 'info', '[SdspaServiceProvider] SDSPA disabled (SDSPA_ENABLED=false).');
      return;
    }

    try {
      this._validateSettings(settings);
      this._registerRouteAliases();
      this._installGlobalMiddleware(settings);
      this._registerDiagnosticsRoutes(settings);
      this._booted = true;
      if (settings.bootSummary) this._logBootSummary(settings, logger);
    } catch (error) {
      log(logger, 'error', '[SdspaServiceProvider] boot failed:', error?.stack || error);
      if (settings.failFast) throw error;
    }
  }

  async teardown() {
    const manager = safeResolve(this.app, 'sdspa');
    if (manager && typeof manager.close === 'function') await manager.close();
    this._booted = false;
  }

  _config() {
    return this._settings || normalizeSdspaSettings(safeResolve(this.app, 'config'));
  }

  _singleton(key, factory, options = {}) {
    const replace = options.replace === true;
    if (!replace && safeHas(this.app, key)) return;
    this.app.singleton?.(key, factory);
  }

  _routeMiddlewareMap() {
    const map = Object.create(null);
    const mw = safeResolve(this.app, 'sdspa.middleware');
    if (mw) {
      map.sdspa = mw;
      map.serverSpa = mw;
      map.rawnodeSpa = mw;
    }
    return map;
  }

  _registerRouteAliases() {
    const router = safeResolve(this.app, 'router');
    const aliases = safeResolve(this.app, 'sdspa.routeMiddleware');
    if (!router || !aliases || typeof aliases !== 'object') return;

    const existing = router.middlewareMap || Object.create(null);
    if (typeof router.alias === 'function') {
      for (const [name, middleware] of Object.entries(aliases)) {
        if (!(name in existing)) router.alias(name, middleware);
      }
      return;
    }

    if (typeof router.aliases === 'function') {
      const missing = Object.create(null);
      for (const [name, middleware] of Object.entries(aliases)) if (!(name in existing)) missing[name] = middleware;
      router.aliases(missing);
    }
  }

  _installGlobalMiddleware(settings) {
    if (settings.middlewareLayer?.enabled === false || settings.middlewareLayer?.global === false) return;
    const middleware = safeResolve(this.app, 'sdspa.middleware');
    if (!middleware) return;

    const stack = safeResolve(this.app, 'kernel.global');
    if (Array.isArray(stack)) {
      if (!stack.some((entry) => entry === middleware || entry?.__rawnodeSdspaMiddleware === true)) stack.push(middleware);
      return;
    }

    if (!safeHas(this.app, 'kernel.global')) {
      this._singleton('kernel.global', () => [middleware]);
    }
  }

  _registerDiagnosticsRoutes(settings) {
    if (settings.diagnostics?.routes?.enabled !== true) return;

    const router = safeResolve(this.app, 'router');
    if (!router || typeof router.get !== 'function') return;

    const addIfMissing = (routePath, handler, name) => {
      if (!routePath || typeof handler !== 'function') return;
      if (typeof router.has === 'function' && router.has('GET', routePath)) return;
      router.get(routePath, handler);
      router.withoutSession?.();
      router.name?.(name);
    };

    const routes = settings.diagnostics.routes;
    addIfMissing(routes.summaryPath || '/__rawnode/sdspa', (_req, res) => {
      const manager = safeResolve(this.app, 'sdspa');
      return res.json(manager?.diagnostics?.() || { status: 'missing' });
    }, 'diagnostics.sdspa');

    addIfMissing(routes.routesPath || '/__rawnode/sdspa/routes', (_req, res) => {
      const manifest = safeResolve(this.app, 'sdspa.manifest');
      return res.json(manifest?.snapshot?.() || { routes: [], components: [] });
    }, 'diagnostics.sdspa.routes');

    addIfMissing(routes.configPath || '/__rawnode/sdspa/config', (_req, res) => {
      return res.json(publicSettings(this._settings || this._config()));
    }, 'diagnostics.sdspa.config');
  }

  _validateSettings(settings) {
    const errors = [];
    const warnings = [];

    if (settings.titleStrategy && !['server', 'client'].includes(String(settings.titleStrategy))) {
      errors.push(`Invalid sdspa.titleStrategy: ${settings.titleStrategy}. Expected "server" or "client".`);
    }

    if (!String(settings.target || '').startsWith('#') && !String(settings.target || '').startsWith('.')) {
      warnings.push(`SDSPA target "${settings.target}" is unusual. Prefer an id/class selector such as #app.`);
    }

    if (settings.production && settings.head?.allowInlineScripts === true) {
      warnings.push('SDSPA head.allowInlineScripts=true in production weakens CSP safety.');
    }

    if (errors.length) {
      const error = new Error('[SdspaServiceProvider] invalid configuration: ' + errors.join(' '));
      error.errors = errors;
      throw error;
    }

    if (warnings.length) {
      const logger = resolveLogger(this.app);
      for (const warning of warnings) log(logger, 'warn', `[SdspaServiceProvider] ${warning}`);
    }
  }

  _logBootSummary(settings, logger) {
    const manager = safeResolve(this.app, 'sdspa');
    const manifest = safeResolve(this.app, 'sdspa.manifest');
    log(logger, 'info', '[SdspaServiceProvider] ready', {
      enabled: settings.enabled !== false,
      target: settings.target,
      layout: settings.layout,
      layoutOnSpa: settings.layoutOnSpa,
      morph: settings.morph,
      preserveScroll: settings.preserveScroll,
      globalMiddleware: settings.middlewareLayer?.global !== false,
      diagnostics: settings.diagnostics?.routes?.enabled === true,
      routes: manifest?.routes?.size ?? manager?.snapshot?.()?.manifest?.counts?.routes ?? 0,
    });
  }
}

export default SdspaServiceProvider;