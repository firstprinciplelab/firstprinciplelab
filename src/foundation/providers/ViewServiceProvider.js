'use strict';

// src/foundation/providers/ViewServiceProvider.js

import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import {
  RawView,
  ViewManifest,
  ImportMapManager,
  ImportMapConfigurationError,
  registerViewCommands,
  registerUniversalViewCommands,
  registerImportMapCommands,
  registerAuthAccessViewFeatures,
} from '#view';
import { createDocsResolver } from '#view/docs/registry.js';
import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';

import { installViewStudio } from '../../view/studio/index.js';
/* -------------------------------------------------------------------------- */
/* Small zero-dependency provider utilities                                    */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const DURATION_RE = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)?$/i;
const SECRETISH = /password|secret|token|cookie|authorization|hash|pepper|key|credential|private/i;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function deepGet(object, key, fallback = undefined) {
  if (!object || typeof key !== 'string' || key.length === 0) return fallback;

  const parts = key.split('.');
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

function deepMerge(...objects) {
  const out = Object.create(null);

  for (const obj of objects) {
    if (!isPlainObject(obj)) continue;

    for (const [key, value] of Object.entries(obj)) {
      if (UNSAFE_KEYS.has(key)) continue;

      if (isPlainObject(value) && isPlainObject(out[key])) {
        out[key] = deepMerge(out[key], value);
        continue;
      }

      if (isPlainObject(value)) {
        out[key] = deepMerge(value);
        continue;
      }

      out[key] = Array.isArray(value) ? value.slice() : value;
    }
  }

  return out;
}

function envString(name) {
  const value = process.env[name];
  if (value === undefined || value === null) return undefined;
  const normalized = String(value).trim();
  return normalized.length ? normalized : undefined;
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

function envBool(name, fallback = undefined) {
  const value = envString(name);
  return value === undefined ? fallback : parseBool(value, fallback);
}

function toInt(value, fallback) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function envInt(name, fallback = undefined) {
  const value = envString(name);
  return value === undefined ? fallback : toInt(value, fallback);
}

function parseDurationMs(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));

  const match = String(value).trim().match(DURATION_RE);
  if (!match) return fallback;

  const n = Number(match[1]);
  if (!Number.isFinite(n)) return fallback;

  const unit = (match[2] || 'ms').toLowerCase();
  const multiplier =
    unit === 'd' ? 86_400_000 :
    unit === 'h' ? 3_600_000 :
    unit === 'm' ? 60_000 :
    unit === 's' ? 1_000 : 1;

  return Math.max(0, Math.trunc(n * multiplier));
}

function nodeEnv() {
  return (envString('APP_ENV') || envString('NODE_ENV') || 'development').toLowerCase();
}

function isProductionEnv() {
  const env = nodeEnv();
  return env === 'production' || env === 'prod';
}

function safeHas(app, key) {
  try {
    if (typeof app?.has === 'function' && app.has(key)) return true;
  } catch {}

  try {
    if (typeof app?.container?.has === 'function' && app.container.has(key)) return true;
  } catch {}

  return false;
}

function safeResolve(app, key, fallback = null) {
  try {
    if (typeof app?.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}

  try {
    if (typeof app?.container?.resolve === 'function') {
      const value = app.container.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}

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

function dispatch(app, eventName, payload = {}) {
  try {
    const events = safeResolve(app, 'events', null);
    if (events && typeof events.dispatch === 'function') return events.dispatch(eventName, payload);
    if (events && typeof events.emit === 'function') return events.emit(eventName, payload);
  } catch {}
  return undefined;
}

function rootPath(app) {
  return app?.rootPath || process.cwd();
}

function resolveAppPath(app, value, fallback = '.') {
  const selected = value == null || value === '' ? fallback : value;
  const raw = String(selected);
  return path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(rootPath(app), raw);
}

function normalizeCompiler(value, fallback = 'ir') {
  const selected = String(value || fallback || 'ir').trim().toLowerCase();
  if (selected === 'legacy') return 'legacy';
  if (selected.startsWith('ir')) return 'ir';
  return fallback || 'ir';
}

function normalizeUrlPrefix(value, fallback = '/') {
  let s = String(value || fallback || '/').trim();
  if (!s) s = fallback || '/';
  if (!s.startsWith('/')) s = `/${s}`;
  s = s.replace(/\/+/g, '/').replace(/\/+$/, '');
  return s || '/';
}

function normalizeBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

function asArray(value) {
  if (value == null || value === '') return [];
  if (Array.isArray(value)) return value;
  return String(value).split(',').map((x) => x.trim()).filter(Boolean);
}

function normalizeMap(value = {}) {
  if (!isPlainObject(value)) return Object.create(null);
  return deepMerge(value);
}

function normalizeFunctionMap(value = {}) {
  const out = Object.create(null);
  if (!isPlainObject(value)) return out;

  for (const [key, fn] of Object.entries(value)) {
    if (typeof fn === 'function') out[key] = fn;
  }

  return out;
}

function normalizeCallbackEntries(value = []) {
  if (!Array.isArray(value)) return [];

  return value
    .filter((entry) => entry && typeof (entry.callback || entry.fn) === 'function')
    .map((entry) => ({ ...entry }));
}

function pathIsInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}

function isPromiseLike(value) {
  return value && (typeof value === 'object' || typeof value === 'function') && typeof value.then === 'function';
}

function fnv1a32(input) {
  const str = String(input ?? '');
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function jsonForScript(value) {
  return JSON.stringify(value ?? null)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function getRequestHeader(req, name) {
  const key = String(name || '').toLowerCase();
  try {
    if (typeof req?.header === 'function') {
      const value = req.header(key);
      if (value != null) return value;
    }
  } catch {}

  const headers = req?.headers || req?.raw?.headers || {};
  return headers[key] ?? headers[name] ?? headers[String(name || '').toUpperCase()] ?? null;
}

function setStatus(res, statusCode) {
  const code = toInt(statusCode, 200);
  try {
    if (typeof res?.status === 'function') return res.status(code) || res;
  } catch {}

  try { if (res) res.statusCode = code; } catch {}
  try { if (res?.raw) res.raw.statusCode = code; } catch {}
  return res;
}

function setHeader(res, name, value) {
  try {
    if (typeof res?.header === 'function') {
      res.header(name, value);
      return res;
    }
  } catch {}

  try {
    if (typeof res?.setHeader === 'function') {
      res.setHeader(name, value);
      return res;
    }
  } catch {}

  try {
    if (typeof res?.raw?.setHeader === 'function') {
      res.raw.setHeader(name, value);
      return res;
    }
  } catch {}

  return res;
}

function sendBody(res, body = '') {
  try {
    if (typeof res?.send === 'function') return res.send(body);
  } catch {}

  try {
    if (typeof res?.end === 'function') return res.end(body);
  } catch {}

  try {
    if (typeof res?.raw?.end === 'function') return res.raw.end(body);
  } catch {}

  return body;
}

function notFound(res) {
  setStatus(res, 404);
  setHeader(res, 'Content-Type', 'text/plain; charset=utf-8');
  return sendBody(res, 'Not Found');
}

function forbidden(res) {
  setStatus(res, 403);
  setHeader(res, 'Content-Type', 'text/plain; charset=utf-8');
  return sendBody(res, 'Forbidden');
}

function notModified(res, etag) {
  setStatus(res, 304);
  setHeader(res, 'ETag', etag);
  return sendBody(res, '');
}

function maybeDecodeURIComponent(value) {
  const raw = String(value ?? '');
  try { return decodeURIComponent(raw); } catch { return raw; }
}

function isSafeViewName(viewName) {
  const value = String(viewName ?? '').trim();
  if (!value) return false;
  if (value.includes('\0') || value.includes('\\')) return false;
  if (value.includes('..')) return false;
  if (value.startsWith('/') || path.isAbsolute(value)) return false;
  if (/^[A-Za-z]:[\\/]/.test(value)) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(value)) return false;
  if (value.includes(':') && !value.includes('::')) return false;
  return /^[A-Za-z0-9_./@:-]+$/.test(value);
}

function isSafeRelativeFilePath(value) {
  const s = String(value ?? '').trim();
  if (!s) return false;
  if (s.includes('\0') || s.includes('\\')) return false;
  if (s.startsWith('/') || path.isAbsolute(s)) return false;
  const parts = s.split('/').filter(Boolean);
  if (!parts.length) return false;
  return parts.every((part) => part !== '..' && part !== '.' && !UNSAFE_KEYS.has(part));
}

function extensionOfFileName(value) {
  const s = String(value || '').toLowerCase();
  if (s.endsWith('.rnv.php')) return '.rnv.php';
  if (s.endsWith('.rnp.php')) return '.rnp.php';
  if (s.endsWith('.rp.php')) return '.rp.php';
  if (s.endsWith('.blade.php')) return '.blade.php';
  return path.extname(s);
}

function responseCacheControl(value, fallback) {
  const raw = String(value || fallback || '').trim();
  return raw || fallback;
}

/* -------------------------------------------------------------------------- */
/* View provider settings                                                      */
/* -------------------------------------------------------------------------- */

function normalizeViewSettings(app, config) {
  const env = nodeEnv();
  const production = isProductionEnv();

  const appCfg = configGet(config, 'app', {}) || {};
  const viewCfg = configGet(config, 'view', {}) || {};
  const docsCfg = deepMerge(configGet(config, 'docs', {}) || {}, viewCfg.docs || {});
  const assetsCfg = deepMerge(appCfg.assets || {}, configGet(config, 'assets', {}) || {}, viewCfg.assets || {});
  const rawImportMapCfg = configGet(config, 'importmap', {}) || {};
  const importMapCfg = isPlainObject(rawImportMapCfg)
    ? deepMerge(rawImportMapCfg, isPlainObject(viewCfg.importmap) ? viewCfg.importmap : {})
    : Object.create(null);
  const importMapDiagnosticsCfg = isPlainObject(importMapCfg.diagnostics)
    ? importMapCfg.diagnostics
    : Object.create(null);
  const importMapEndpointCfg = isPlainObject(importMapDiagnosticsCfg.endpoint)
    ? importMapDiagnosticsCfg.endpoint
    : Object.create(null);

  const root = resolveAppPath(app, envString('VIEW_ROOT') ?? viewCfg.root, 'resources/views');

  const profile = envString('VIEW_PROFILE') ?? viewCfg.profile ?? (production ? 'enterprise' : 'compat');
  const compiler = normalizeCompiler(envString('RAWNODE_VIEW_COMPILER') ?? viewCfg.compiler, 'ir');
  const hydrate = envBool('RAWNODE_VIEW_HYDRATE', parseBool(viewCfg.hydrate, false));
  const watch = envBool('VIEW_WATCH', parseBool(viewCfg.watch, !production));

  const cacheCfg = isPlainObject(viewCfg.cache) ? viewCfg.cache : {};
  const cache = deepMerge({
    maxItems: envInt('VIEW_CACHE_MAX_ITEMS', toInt(cacheCfg.maxItems, 5000)),
    stdTTL: toInt(cacheCfg.stdTTL ?? cacheCfg.ttl, 0),
    useBuffer: cacheCfg.useBuffer === true,
  }, cacheCfg);

  const manifestCfg = isPlainObject(viewCfg.manifest) ? viewCfg.manifest : {};
  const manifestPath = resolveAppPath(
    app,
    envString('VIEW_MANIFEST_PATH') ?? manifestCfg.path ?? viewCfg.manifestPath,
    'storage/framework/views/manifest.json'
  );
  const manifestOutDir = resolveAppPath(
    app,
    envString('VIEW_CACHE_PATH') ?? envString('VIEW_COMPILED_PATH') ?? manifestCfg.outDir ?? manifestCfg.cachePath ?? viewCfg.cachePath,
    'storage/framework/views'
  );

  const securityCfg = isPlainObject(viewCfg.security) ? viewCfg.security : {};
  const observabilityCfg = isPlainObject(viewCfg.observability) ? viewCfg.observability : {};
  const markdownCfg = isPlainObject(viewCfg.markdown) ? viewCfg.markdown : {};
  const universalCfg = isPlainObject(viewCfg.universal) ? viewCfg.universal : {};

  const endpointsCfg = isPlainObject(viewCfg.endpoints) ? viewCfg.endpoints : {};
  const hydrationEndpointCfg = isPlainObject(endpointsCfg.hydration) ? endpointsCfg.hydration : {};
  const sourceEndpointCfg = isPlainObject(endpointsCfg.source) ? endpointsCfg.source : {};
  const metricsEndpointCfg = isPlainObject(endpointsCfg.metrics) ? endpointsCfg.metrics : {};

  const sourceExts = new Set([
    '.rnv',
    '.rnv.php',
    '.rnp.php',
    '.rp.php',
    '.blade.php',
    '.php',
    '.md',
    ...asArray(sourceEndpointCfg.extensions || envString('VIEW_SOURCE_EXTENSIONS')).map((x) => String(x).toLowerCase()),
  ]);

  const warmCfg = isPlainObject(viewCfg.warm) ? viewCfg.warm : {};

  return Object.freeze({
    env,
    production,
    appName: envString('RAWNODE_APP_NAME') || envString('APP_NAME') || appCfg.name || 'RawNode',
    appUrl: envString('RAWNODE_APP_URL') || envString('APP_URL') || appCfg.url || '',
    root,
    profile,
    compiler,
    hydrate,
    watch,
    cache,
    docs: docsCfg,
    assets: assetsCfg,
    importmap: deepMerge(importMapCfg, {
      enabled: envBool('IMPORTMAP_ENABLED', importMapCfg.enabled !== false),
      profile: envString('IMPORTMAP_PROFILE') || importMapCfg.profile || (production ? 'production' : 'compat'),
      baseUrl: envString('IMPORTMAP_BASE_URL') || importMapCfg.baseUrl || envString('APP_URL') || appCfg.url || 'http://rawnode.local/',
      diagnostics: deepMerge(importMapDiagnosticsCfg, {
        enabled: envBool('IMPORTMAP_DIAGNOSTICS', importMapDiagnosticsCfg.enabled !== false),
        failFast: envBool('IMPORTMAP_FAIL_FAST', parseBool(importMapDiagnosticsCfg.failFast, production)),
        require: asArray(envString('IMPORTMAP_REQUIRE') || importMapDiagnosticsCfg.require),
      }),
    }),
    namespaces: normalizeMap(viewCfg.namespaces),
    themes: normalizeMap(viewCfg.themes),
    tenants: normalizeMap(viewCfg.tenants),
    theme: envString('VIEW_THEME') ?? viewCfg.theme ?? null,
    tenant: envString('VIEW_TENANT') ?? viewCfg.tenant ?? null,
    shared: normalizeMap(viewCfg.shared),
    composers: normalizeCallbackEntries(viewCfg.composers),
    creators: normalizeCallbackEntries(viewCfg.creators),
    directives: normalizeFunctionMap(viewCfg.directives),
    helpers: normalizeFunctionMap(viewCfg.helpers),
    security: deepMerge({
      requireTrustedHtmlForRaw: production,
      markdownHtmlPolicy: production ? 'escape' : 'allow-safe',
      cspNonce: null,
      autoNonceScripts: envBool('VIEW_AUTO_NONCE_SCRIPTS', securityCfg.autoNonceScripts === true),
      autoNonceStyles: envBool('VIEW_AUTO_NONCE_STYLES', securityCfg.autoNonceStyles === true),
    }, securityCfg),
    observability: deepMerge({
      enabled: envBool('VIEW_OBSERVABILITY', observabilityCfg.enabled !== false),
      slowMs: envInt('VIEW_SLOW_MS', toInt(observabilityCfg.slowMs, 50)),
      historyLimit: envInt('VIEW_HISTORY_LIMIT', toInt(observabilityCfg.historyLimit, 256)),
      prefix: envString('VIEW_METRICS_PREFIX') || observabilityCfg.prefix || 'rawnode_view',
    }, observabilityCfg),
    markdown: markdownCfg,
    universal: deepMerge({
      enabled: envBool('VIEW_UNIVERSAL_ENABLED', parseBool(universalCfg.enabled, false)),
      profile: envString('VIEW_UNIVERSAL_PROFILE') || universalCfg.profile || profile,
      autoBoot: envBool('VIEW_UNIVERSAL_AUTO_BOOT', parseBool(universalCfg.autoBoot, false)),
      rootSelector: envString('VIEW_UNIVERSAL_ROOT') || universalCfg.rootSelector || null,
      wrapRoot: envBool('VIEW_UNIVERSAL_WRAP_ROOT', parseBool(universalCfg.wrapRoot, true)),
      rootTag: envString('VIEW_UNIVERSAL_ROOT_TAG') || universalCfg.rootTag || 'div',
      rootClass: envString('VIEW_UNIVERSAL_ROOT_CLASS') || universalCfg.rootClass || null,
      browserEntry: envString('VIEW_UNIVERSAL_ENTRY') || universalCfg.browserEntry || '#universal-view',
      browserBoot: envString('VIEW_UNIVERSAL_BOOT') || universalCfg.browserBoot || '/assets/js/view/universal/boot.js',
      moduleBase: envString('VIEW_UNIVERSAL_MODULE_BASE') || universalCfg.moduleBase || '/__rnv__/views/',
      manifest: deepMerge({
        enabled: envBool('VIEW_UNIVERSAL_MANIFEST', parseBool(universalCfg.manifest?.enabled, false)),
        required: envBool('VIEW_UNIVERSAL_MANIFEST_REQUIRED', parseBool(universalCfg.manifest?.required, false)),
        path: resolveAppPath(app, envString('VIEW_UNIVERSAL_MANIFEST_PATH') || universalCfg.manifest?.path, 'storage/framework/views/universal-manifest.json'),
        verifyIntegrity: envBool('VIEW_UNIVERSAL_MANIFEST_VERIFY_INTEGRITY', parseBool(universalCfg.manifest?.verifyIntegrity, true)),
        verifyArtifacts: envBool('VIEW_UNIVERSAL_MANIFEST_VERIFY_ARTIFACTS', parseBool(universalCfg.manifest?.verifyArtifacts, false)),
        enforceRoot: envBool('VIEW_UNIVERSAL_MANIFEST_ENFORCE_ROOT', parseBool(universalCfg.manifest?.enforceRoot, true)),
      }, universalCfg.manifest || {}),
    }, universalCfg),
    manifest: Object.freeze({
      enabled: envBool('VIEW_MANIFEST', parseBool(manifestCfg.enabled, production)),
      path: manifestPath,
      outDir: manifestOutDir,
      failFast: envBool('VIEW_MANIFEST_FAIL_FAST', parseBool(manifestCfg.failFast, false)),
    }),
    warm: Object.freeze({
      enabled: envBool('VIEW_WARM_ON_BOOT', parseBool(warmCfg.enabled ?? viewCfg.warmOnBoot, false)),
      views: asArray(envString('VIEW_WARM_VIEWS') || warmCfg.views || viewCfg.warmViews),
      failFast: envBool('VIEW_WARM_FAIL_FAST', parseBool(warmCfg.failFast, false)),
    }),
    endpoints: Object.freeze({
      hydration: Object.freeze({
        enabled: envBool('VIEW_HYDRATION_ROUTE', parseBool(hydrationEndpointCfg.enabled, true)),
        path: hydrationEndpointCfg.path || envString('VIEW_HYDRATION_PATH') || '/__rnv__/views/:file',
        cacheControl: responseCacheControl(
          envString('VIEW_HYDRATION_CACHE_CONTROL') || hydrationEndpointCfg.cacheControl,
          production ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate'
        ),
        compiler: normalizeCompiler(hydrationEndpointCfg.compiler || 'ir', 'ir'),
        hydrate: parseBool(hydrationEndpointCfg.hydrate, true),
      }),
      source: Object.freeze({
        enabled: envBool('VIEW_SOURCE_ROUTE', parseBool(sourceEndpointCfg.enabled, !production)),
        path: sourceEndpointCfg.path || envString('VIEW_SOURCE_PATH') || '/resources/views/:file',
        root,
        extensions: sourceExts,
      }),
      metrics: Object.freeze({
        enabled: envBool('VIEW_METRICS_ROUTE', parseBool(metricsEndpointCfg.enabled, false)),
        path: metricsEndpointCfg.path || envString('VIEW_METRICS_PATH') || '/__rnv__/metrics',
      }),
      importmap: Object.freeze({
        enabled: envBool('IMPORTMAP_ENDPOINT', parseBool(importMapEndpointCfg.enabled, false)),
        path: importMapEndpointCfg.path || envString('IMPORTMAP_ENDPOINT_PATH') || '/__rnv__/importmap.json',
        cacheControl: responseCacheControl(
          envString('IMPORTMAP_ENDPOINT_CACHE_CONTROL') || importMapEndpointCfg.cacheControl,
          production ? 'public, max-age=300, must-revalidate' : 'no-store'
        ),
      }),
    }),
    boot: Object.freeze({
      summary: envBool('VIEW_BOOT_SUMMARY', parseBool(viewCfg.bootSummary ?? viewCfg.boot?.summary, true)),
      failFast: envBool('VIEW_FAIL_FAST', parseBool(viewCfg.failFast ?? viewCfg.boot?.failFast, production)),
    }),
  });
}

/* -------------------------------------------------------------------------- */
/* Asset and request helpers                                                   */
/* -------------------------------------------------------------------------- */

function createAssetHelpers(app, settings) {
  const appCfg = configGet(safeResolve(app, 'config', null), 'app', {}) || {};
  const assetsCfg = settings.assets || {};
  const production = settings.production;

  const baseUrl = normalizeBaseUrl(assetsCfg.baseUrl ?? assetsCfg.url ?? appCfg.assetUrl ?? process.env.ASSET_URL ?? '');
  let mount = normalizeUrlPrefix(assetsCfg.mount ?? assetsCfg.path ?? '/assets', '/assets');
  if (mount === '') mount = '/';

  const version = assetsCfg.version ?? process.env.ASSET_VERSION ?? '';
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

  const absoluteAssetAllowed = (value) => {
    const lower = String(value || '').toLowerCase();
    return lower.startsWith('http://') ||
      lower.startsWith('https://') ||
      lower.startsWith('//') ||
      lower.startsWith('data:') ||
      lower.startsWith('blob:');
  };

  const asset = (input, options = {}) => {
    if (input == null) return baseUrl ? baseUrl + mount : mount;

    let s = String(input).trim();
    if (!s) return baseUrl ? baseUrl + mount : mount;

    if (absoluteAssetAllowed(s)) return s;

    while (s.startsWith('./')) s = s.slice(2);
    if (!s.startsWith('/')) s = `/${s}`;

    if (mount !== '/' && !(s === mount || s.startsWith(`${mount}/`))) {
      s = mount + s;
    }

    let selectedVersion = version;
    if (options && typeof options === 'object' && hasOwn(options, 'version')) {
      selectedVersion = options.version;
    }

    if (selectedVersion && selectedVersion !== false) {
      s += `${s.includes('?') ? '&' : '?'}v=${encodeURIComponent(String(selectedVersion))}`;
    }

    return baseUrl ? baseUrl + s : s;
  };

  const sourceCfg = isPlainObject(assetsCfg.source) ? assetsCfg.source : {};
  const sourceBaseUrl = normalizeBaseUrl(sourceCfg.baseUrl ?? baseUrl);
  const sourceMount = normalizeUrlPrefix(sourceCfg.mount ?? sourceCfg.path ?? mount, mount);
  const sourceVersionDefault = sourceCfg.version ?? false;

  const source = (input, options = {}) => {
    if (input == null) return sourceBaseUrl ? sourceBaseUrl + sourceMount : sourceMount;

    let s = String(input).trim();
    if (!s) return sourceBaseUrl ? sourceBaseUrl + sourceMount : sourceMount;

    if (absoluteAssetAllowed(s)) return s;

    while (s.startsWith('./')) s = s.slice(2);
    if (!s.startsWith('/')) s = `/${s}`;

    if (sourceMount !== '/' && !(s === sourceMount || s.startsWith(`${sourceMount}/`))) {
      s = sourceMount + s;
    }

    let selectedVersion = sourceVersionDefault;
    if (options && typeof options === 'object' && hasOwn(options, 'version')) {
      selectedVersion = options.version;
    }

    if (selectedVersion && selectedVersion !== false) {
      s += `${s.includes('?') ? '&' : '?'}v=${encodeURIComponent(String(selectedVersion))}`;
    }

    return sourceBaseUrl ? sourceBaseUrl + s : s;
  };

  const publicRoot = resolveAppPath(
    app,
    assetsCfg.publicRoot ?? assetsCfg.publicPath ?? appCfg.publicPath,
    'public'
  );

  const diskSubdir = String(
    assetsCfg.diskSubdir ?? assetsCfg.publicSubdir ?? assetsCfg.dir ?? (mount === '/' ? '' : mount.replace(/^\//, ''))
  ).replace(/^\/+/, '').replace(/\/+$/, '');

  const publicAssetsRoot = diskSubdir ? path.join(publicRoot, diskSubdir) : publicRoot;

  const createJsonStore = (absolutePath, { ttlMs = 0 } = {}) => {
    let cache = null;
    let meta = null;
    let inflight = null;
    let nextCheck = 0;

    const read = async () => {
      if (cache && ttlMs === 0) return cache;

      const now = Date.now();
      if (cache && ttlMs > 0 && now < nextCheck) return cache;
      if (ttlMs > 0) nextCheck = now + ttlMs;

      if (inflight) return inflight;

      inflight = (async () => {
        try {
          const st = await stat(absolutePath);
          if (cache && meta && meta.mtimeMs === st.mtimeMs && meta.size === st.size) return cache;

          const raw = await readFile(absolutePath, 'utf8');
          const parsed = JSON.parse(raw);
          cache = parsed && typeof parsed === 'object' ? parsed : {};
          meta = { mtimeMs: st.mtimeMs, size: st.size };
          return cache;
        } catch {
          if (!cache) cache = {};
          return cache;
        } finally {
          inflight = null;
        }
      })();

      return inflight;
    };

    return { path: absolutePath, read };
  };

  const resolvePublicPath = (relOrAbs) => {
    if (!relOrAbs) return null;
    const s = String(relOrAbs);
    if (path.isAbsolute(s)) return s;
    return path.join(publicAssetsRoot, ...s.split(/[\\/]+/).filter(Boolean));
  };

  const manifestTtlMs = (() => {
    const cfg = assetsCfg.manifestTtlMs ?? assetsCfg.manifestTtl ?? assetsCfg.manifestCacheTtlMs;
    if (cfg == null) return production ? 0 : 500;
    return parseDurationMs(cfg, production ? 0 : 500);
  })();

  const mixCfg = isPlainObject(assetsCfg.mix) ? assetsCfg.mix : {};
  const mixManifestPath = resolvePublicPath(mixCfg.manifestPath ?? mixCfg.manifest ?? 'mix-manifest.json');
  const mixStore = mixManifestPath ? createJsonStore(mixManifestPath, { ttlMs: manifestTtlMs }) : null;

  const normalizeMixKey = (input) => {
    let s = String(input ?? '').trim();
    while (s.startsWith('./')) s = s.slice(2);
    if (!s.startsWith('/')) s = `/${s}`;
    return s;
  };

  const mix = async (input, options = {}) => {
    const strict = options?.strict ?? mixCfg.strict ?? production;
    if (!mixStore) return asset(input);

    const key = normalizeMixKey(input);
    const manifest = await mixStore.read();
    const mapped = manifest?.[key] ?? manifest?.[key.replace(/^\//, '')];

    if (!mapped) {
      if (strict) throw new Error(`[mix] Missing manifest entry for "${key}" in ${mixStore.path}`);
      return asset(input);
    }

    return asset(mapped, { version: false });
  };

  const viteCfg = isPlainObject(assetsCfg.vite) ? assetsCfg.vite : {};
  const viteBuildDir = String(viteCfg.buildDir ?? assetsCfg.buildDir ?? 'build').replace(/^\/+/, '').replace(/\/+$/, '');
  const viteDevServer = viteCfg.devServer ?? process.env.VITE_DEV_SERVER_URL ?? process.env.VITE_DEV_SERVER ?? process.env.VITE_URL ?? '';
  const viteManifestRel = viteCfg.manifestPath ?? viteCfg.manifest ?? 'manifest.json';
  const viteManifestPath = (() => {
    if (!viteManifestRel) return null;
    const rel = String(viteManifestRel);
    if (path.isAbsolute(rel)) return rel;
    const hasSep = /[\\/]/.test(rel);
    return resolvePublicPath(hasSep ? rel : `${viteBuildDir}/${rel}`);
  })();

  const viteStore = viteManifestPath ? createJsonStore(viteManifestPath, { ttlMs: manifestTtlMs }) : null;
  let viteManifestRef = null;
  let viteSrcIndex = null;

  const normalizeViteKey = (key) => String(key ?? '').trim().replace(/^[\\/]+/, '');

  const buildViteAsset = (relativeFile) => {
    let s = String(relativeFile ?? '').replace(/^[\\/]+/, '');
    if (viteBuildDir && !s.startsWith(`${viteBuildDir}/`)) s = `${viteBuildDir}/${s}`;
    return asset(s, { version: false });
  };

  const ensureViteIndex = (manifest) => {
    if (manifest === viteManifestRef) return;

    viteManifestRef = manifest;
    viteSrcIndex = new Map();

    for (const [key, value] of Object.entries(manifest || {})) {
      if (value && typeof value === 'object' && typeof value.src === 'string') {
        viteSrcIndex.set(normalizeViteKey(value.src), key);
      }
    }
  };

  const resolveViteEntry = (manifest, entry) => {
    const normalized = normalizeViteKey(entry);
    const key = manifest?.[normalized] ? normalized : viteSrcIndex?.get(normalized);
    return key ? { key, rec: manifest[key] } : null;
  };

  const collectViteDeps = (manifest, key, seen, out) => {
    const rec = manifest?.[key];
    if (!rec || typeof rec !== 'object') return;

    const imports = Array.isArray(rec.imports) ? rec.imports : [];
    for (const importKey of imports) {
      if (seen.has(importKey)) continue;
      seen.add(importKey);
      out.push(importKey);
      collectViteDeps(manifest, importKey, seen, out);
    }
  };

  const currentNonce = () => {
    const req = safeResolve(app, 'request', null);
    const res = safeResolve(app, 'response', null);
    return req?.cspNonce || req?.raw?.cspNonce || res?.locals?.cspNonce || res?.raw?.locals?.cspNonce || '';
  };

  const vite = async (...args) => {
    let sys = null;
    if (args.length && args[args.length - 1] && typeof args[args.length - 1].include === 'function') {
      sys = args.pop();
    }

    const entrypoints = args[0];
    const options = isPlainObject(args[1]) ? args[1] : {};
    const entries = Array.isArray(entrypoints) ? entrypoints : entrypoints != null ? [entrypoints] : [];
    if (!entries.length) return '';

    const state = sys && (sys.__vite ??= {
      clientInjected: false,
      modulePreloads: new Set(),
      css: new Set(),
      scripts: new Set(),
    });

    const tags = [];

    if (!production && viteDevServer) {
      const devBase = String(viteDevServer).replace(/\/+$/, '');
      const devUrl = (input) => `${devBase}/${String(input).replace(/^[\\/]+/, '')}`;
      const withClient = options.withClient ?? true;

      if (withClient && (!state || !state.clientInjected)) {
        tags.push(`<script type="module" src="${escapeAttr(devUrl('@vite/client'))}"></script>`);
        if (state) state.clientInjected = true;
      }

      for (const entry of entries) {
        const key = normalizeViteKey(entry);
        if (!key) continue;
        if (state && state.scripts.has(key)) continue;

        if (key.endsWith('.css')) tags.push(`<link rel="stylesheet" href="${escapeAttr(devUrl(key))}">`);
        else tags.push(`<script type="module" src="${escapeAttr(devUrl(key))}"></script>`);

        if (state) state.scripts.add(key);
      }

      return tags.join('\n');
    }

    if (!viteStore) {
      for (const entry of entries) {
        const key = String(entry ?? '').trim();
        if (!key) continue;
        if (key.endsWith('.css')) tags.push(`<link rel="stylesheet" href="${escapeAttr(asset(key))}">`);
        else tags.push(`<script type="module" src="${escapeAttr(asset(key))}"></script>`);
      }
      return tags.join('\n');
    }

    const manifest = await viteStore.read();
    ensureViteIndex(manifest);

    const preload = options.preload ?? true;
    const crossorigin = options.crossorigin ?? viteCfg.crossorigin ?? 'anonymous';
    const nonce = options.nonce ?? currentNonce() ?? null;
    const strict = options.strict ?? viteCfg.strict ?? production;

    const pushAttrs = (extra = {}) => {
      const attrs = [];
      if (crossorigin) attrs.push(`crossorigin="${escapeAttr(crossorigin)}"`);
      if (nonce) attrs.push(`nonce="${escapeAttr(nonce)}"`);
      for (const [name, value] of Object.entries(extra)) {
        if (value == null || value === false) continue;
        attrs.push(value === true ? name : `${name}="${escapeAttr(value)}"`);
      }
      return attrs.length ? ` ${attrs.join(' ')}` : '';
    };

    const entryObjects = [];
    for (const entry of entries) {
      const resolved = resolveViteEntry(manifest, entry);
      if (!resolved?.rec) {
        if (strict) throw new Error(`[vite] Missing manifest entry for "${entry}" in ${viteStore.path}`);
        continue;
      }
      entryObjects.push(resolved);
    }

    const depKeys = [];
    const seen = new Set();
    for (const { key } of entryObjects) {
      if (seen.has(key)) continue;
      seen.add(key);
      collectViteDeps(manifest, key, seen, depKeys);
    }

    if (preload) {
      for (const depKey of depKeys) {
        const rec = manifest?.[depKey];
        if (!rec?.file) continue;

        const href = buildViteAsset(rec.file);
        if (state && state.modulePreloads.has(href)) continue;

        tags.push(`<link rel="modulepreload" href="${escapeAttr(href)}"${pushAttrs(rec.integrity ? { integrity: rec.integrity } : {})}>`);
        if (state) state.modulePreloads.add(href);
      }
    }

    const cssFiles = new Set();
    const addCss = (rec) => {
      const css = Array.isArray(rec?.css) ? rec.css : [];
      for (const file of css) cssFiles.add(file);
    };

    for (const { rec } of entryObjects) addCss(rec);
    for (const depKey of depKeys) addCss(manifest?.[depKey]);

    for (const cssRel of cssFiles) {
      const href = buildViteAsset(cssRel);
      if (state && state.css.has(href)) continue;
      tags.push(`<link rel="stylesheet" href="${escapeAttr(href)}"${pushAttrs()}>`);
      if (state) state.css.add(href);
    }

    for (const { rec } of entryObjects) {
      if (!rec?.file) continue;
      const src = buildViteAsset(rec.file);
      if (state && state.scripts.has(src)) continue;
      tags.push(`<script type="module" src="${escapeAttr(src)}"${pushAttrs(rec.integrity ? { integrity: rec.integrity } : {})}></script>`);
      if (state) state.scripts.add(src);
    }

    return tags.join('\n');
  };

  return {
    asset,
    source,
    src: source,
    mix,
    vite,
    currentNonce,
    manifestStores: { mix: mixStore, vite: viteStore },
  };
}


/* -------------------------------------------------------------------------- */
/* View Auth / Access helper utilities                                         */
/* -------------------------------------------------------------------------- */

function normalizeAccessRole(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-');
}

function normalizeAccessPermission(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/:+/g, ':')
    .replace(/\.{2,}/g, '.');
}

function accessList(value) {
  if (value == null || value === '') return [];

  if (value instanceof Set) {
    return Array.from(value).flatMap((entry) => accessList(entry));
  }

  if (Array.isArray(value)) {
    return value.flatMap((entry) => accessList(entry));
  }

  if (typeof value === 'object') {
    const named = value.name ?? value.role ?? value.role_name ?? value.permission ?? value.permission_name ?? value.value;
    return named == null ? [] : accessList(named);
  }

  return String(value)
    .split(/[|,]/g)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function accessUserValue(user, key, fallback = undefined) {
  if (!user) return fallback;

  if (typeof user.get === 'function') {
    try {
      const value = user.get(key);
      return value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
  }

  return user[key] === undefined ? fallback : user[key];
}

function directUserRoles(user) {
  const out = new Set();

  for (const key of ['role', 'role_name', 'primary_role']) {
    for (const role of accessList(accessUserValue(user, key, null))) {
      const normalized = normalizeAccessRole(role);
      if (normalized) out.add(normalized);
    }
  }

  for (const key of ['roles', 'roleNames', 'role_names']) {
    for (const role of accessList(accessUserValue(user, key, []))) {
      const normalized = normalizeAccessRole(role);
      if (normalized) out.add(normalized);
    }
  }

  return Array.from(out);
}

function directUserPermissions(user) {
  const out = new Set();

  for (const key of ['permission', 'permission_name']) {
    for (const permission of accessList(accessUserValue(user, key, null))) {
      const normalized = normalizeAccessPermission(permission);
      if (normalized) out.add(normalized);
    }
  }

  for (const key of ['permissions', 'permissionNames', 'permission_names', 'abilities']) {
    for (const permission of accessList(accessUserValue(user, key, []))) {
      const normalized = normalizeAccessPermission(permission);
      if (normalized) out.add(normalized);
    }
  }

  return Array.from(out);
}

function hasDirectUserRole(access, user, roles) {
  if (process.env.ACCESS_USER_ROLE_FALLBACK === 'false' || process.env.VIEW_ACCESS_ROLE_FALLBACK === 'false') return false;

  const currentRoles = directUserRoles(user);
  if (!currentRoles.length) return false;
  if (currentRoles.includes('super-admin')) return true;

  const required = accessList(roles).map(normalizeAccessRole).filter(Boolean);
  for (const role of required) {
    if (currentRoles.includes(role)) return true;
    try {
      if (access?.hierarchy && typeof access.hierarchy.has === 'function' && access.hierarchy.has(currentRoles, role)) return true;
    } catch {
      // ignore hierarchy fallback failures
    }
  }

  return false;
}


function hasAllDirectUserRoles(access, user, roles) {
  if (process.env.ACCESS_USER_ROLE_FALLBACK === 'false' || process.env.VIEW_ACCESS_ROLE_FALLBACK === 'false') return false;

  const currentRoles = directUserRoles(user);
  if (!currentRoles.length) return false;
  if (currentRoles.includes('super-admin')) return true;

  const required = accessList(roles).map(normalizeAccessRole).filter(Boolean);
  if (!required.length) return false;

  return required.every((role) => {
    if (currentRoles.includes(role)) return true;
    try {
      return !!(access?.hierarchy
        && typeof access.hierarchy.has === 'function'
        && access.hierarchy.has(currentRoles, role));
    } catch {
      return false;
    }
  });
}

function hasDirectUserPermission(access, user, permissions) {
  const currentPermissions = directUserPermissions(user);
  if (!currentPermissions.length) return false;

  const required = accessList(permissions).map(normalizeAccessPermission).filter(Boolean);
  for (const permission of required) {
    if (currentPermissions.includes(permission)) return true;
    try {
      if (access?.matcher && typeof access.matcher.matches === 'function') {
        if (currentPermissions.some((entry) => access.matcher.matches(entry, permission))) return true;
      }
    } catch {
      // ignore permission fallback failures
    }
  }

  return false;
}

function createFrameworkHelpers(app, settings, assetHelpers) {
  const appUrl = normalizeBaseUrl(settings.appUrl || '');

  const currentRequest = () => safeResolve(app, 'request', null);
  const currentResponse = () => safeResolve(app, 'response', null);

  const url = (input = '') => {
    const value = String(input ?? '').trim();
    if (!value) return appUrl || '/';
    if (/^(?:[a-z]+:)?\/\//i.test(value) || value.startsWith('mailto:') || value.startsWith('tel:')) return value;
    const pathValue = value.startsWith('/') ? value : `/${value}`;
    return appUrl ? appUrl + pathValue : pathValue;
  };

  const route = (name, params = {}, query = undefined) => {
    const router = safeResolve(app, 'router', null);
    const candidates = ['route', 'url', 'to', 'path'];
    for (const method of candidates) {
      if (typeof router?.[method] !== 'function') continue;
      try {
        const out = router[method](name, params, query);
        if (out != null) return String(out);
      } catch {}
    }
    return String(name || '');
  };

  const csrfToken = () => {
    const req = currentRequest();
    const res = currentResponse();
    if (typeof req?.csrfToken === 'function') {
      try { return req.csrfToken(); } catch {}
    }
    return req?.csrfToken || req?.session?._csrf || res?.locals?.csrfToken || '';
  };

  const csrfField = () => {
    const token = csrfToken();
    return token ? `<input type="hidden" name="_token" value="${escapeAttr(token)}">` : '';
  };

  const nonce = () => assetHelpers.currentNonce() || '';

  const authUser = (provided = null) => {
    if (provided) return provided;

    const req = currentRequest();
    return req?.user || req?.auth?.user || req?.session?.user || null;
  };

  const accessService = () => safeResolve(app, 'access', null) || safeResolve(app, 'Access', null) || globalThis.RawNodeAccess || null;

  const accessContext = (context = {}) => {
    const req = currentRequest();
    const base = isPlainObject(context) ? { ...context } : Object.create(null);

    if (!base.guard) base.guard = envString('ACCESS_GUARD') || envString('AUTH_GUARD') || 'web';
    if (!base.request && req) base.request = req;
    if (!base.req && req) base.req = req;
    if (!base.tenantId && req?.tenantId) base.tenantId = req.tenantId;
    if (!base.teamId && req?.teamId) base.teamId = req.teamId;
    if (base.audit === undefined) base.audit = envBool('VIEW_ACCESS_AUDIT', false);
    if (!base.source) base.source = 'view';

    return base;
  };


  // Authorization directives may occur hundreds of times in a large dashboard
  // layout. Cache their promises for the lifetime of the current request so
  // duplicate @role/@can checks share one AccessResolver result instead of
  // amplifying into repeated Mongo queries.
  const requestDecisionCaches = new WeakMap();
  const objectIdentities = new WeakMap();
  let nextObjectIdentity = 1;

  const objectIdentity = (value, prefix) => {
    if (value == null) return `${prefix}:null`;
    const explicit = accessUserValue(value, '_id', undefined)
      ?? accessUserValue(value, 'id', undefined);
    if (explicit != null && typeof explicit !== 'object') return `${prefix}:${String(explicit)}`;
    if ((typeof value !== 'object' && typeof value !== 'function')) return `${prefix}:${String(value)}`;
    let id = objectIdentities.get(value);
    if (!id) {
      id = nextObjectIdentity++;
      objectIdentities.set(value, id);
    }
    return `${prefix}:#${id}`;
  };

  const accessScopeKey = (ctx = {}) => [
    String(ctx.guard || 'web'),
    String(ctx.tenantId ?? ctx.tenant_id ?? '_global'),
    String(ctx.teamId ?? ctx.team_id ?? '_global'),
  ].join(':');

  const decisionCache = () => {
    const req = currentRequest();
    if (!req || (typeof req !== 'object' && typeof req !== 'function')) return null;
    let cache = requestDecisionCaches.get(req);
    if (!cache) {
      cache = new Map();
      requestDecisionCaches.set(req, cache);
    }
    return cache;
  };

  const rememberDecision = async (key, callback) => {
    if (envBool('VIEW_ACCESS_MEMOIZE', true) === false) return await callback();
    const cache = decisionCache();
    if (!cache) return await callback();
    if (cache.has(key)) return await cache.get(key);

    const pending = Promise.resolve().then(callback);
    cache.set(key, pending);
    try {
      return await pending;
    } catch (error) {
      cache.delete(key);
      throw error;
    }
  };

  const hasAnyRoleForUser = async (user, roles, context = {}) => {
    const actor = authUser(user);
    const required = Array.from(new Set(accessList(roles).map(normalizeAccessRole).filter(Boolean)));
    if (!actor || required.length === 0) return false;

    const access = accessService();
    const ctx = accessContext(context);

    // Most Mama Africa users carry their primary role on the hydrated User
    // document. This zero-I/O check is authoritative for view visibility and
    // avoids querying model_roles for every sidebar directive.
    if (hasDirectUserRole(access, actor, required)) return true;

    const key = [
      'roles:any',
      objectIdentity(actor, 'actor'),
      accessScopeKey(ctx),
      required.slice().sort().join(','),
    ].join('|');

    if (access && typeof access.hasAnyRole === 'function') {
      try {
        return !!(await rememberDecision(key, () => access.hasAnyRole(actor, required, ctx)));
      } catch {
        return false;
      }
    }

    // Compatibility for custom access services that expose only hasRole().
    if (access && typeof access.hasRole === 'function') {
      try {
        return !!(await rememberDecision(key, async () => {
          for (const role of required) if (await access.hasRole(actor, role, ctx)) return true;
          return false;
        }));
      } catch {
        return false;
      }
    }

    return false;
  };

  const hasAllRolesForUser = async (user, roles, context = {}) => {
    const actor = authUser(user);
    const required = Array.from(new Set(accessList(roles).map(normalizeAccessRole).filter(Boolean)));
    if (!actor || required.length === 0) return false;

    const access = accessService();
    const ctx = accessContext(context);
    if (hasAllDirectUserRoles(access, actor, required)) return true;

    const key = [
      'roles:all',
      objectIdentity(actor, 'actor'),
      accessScopeKey(ctx),
      required.slice().sort().join(','),
    ].join('|');

    if (access && typeof access.hasAllRoles === 'function') {
      try {
        return !!(await rememberDecision(key, () => access.hasAllRoles(actor, required, ctx)));
      } catch {
        return false;
      }
    }

    if (access && typeof access.hasRole === 'function') {
      try {
        return !!(await rememberDecision(key, async () => {
          for (const role of required) if (!(await access.hasRole(actor, role, ctx))) return false;
          return true;
        }));
      } catch {
        return false;
      }
    }

    return false;
  };

  const canForUser = async (user, ability, subject = null, context = {}) => {
    const actor = authUser(user);
    const permission = normalizeAccessPermission(ability);
    if (!actor || !permission) return false;

    const access = accessService();
    const ctx = accessContext(context);
    const key = [
      'can',
      objectIdentity(actor, 'actor'),
      accessScopeKey(ctx),
      permission,
      objectIdentity(subject, 'subject'),
    ].join('|');

    // Prefer the canonical AccessManager. Authorizable(Model).can() delegates to
    // this same manager, so calling both used to execute every decision twice.
    if (access && typeof access.can === 'function') {
      try {
        const allowed = !!(await rememberDecision(key, () => access.can(actor, permission, subject, ctx)));
        if (allowed) return true;
        return hasDirectUserPermission(access, actor, permission);
      } catch {
        return hasDirectUserPermission(access, actor, permission);
      }
    }

    if (typeof actor.can === 'function') {
      try {
        return !!(await rememberDecision(key, () => actor.can(permission, subject, ctx)));
      } catch {
        // continue to app/direct fallback
      }
    }

    if (typeof app.can === 'function') {
      try {
        return !!(await rememberDecision(key, () => app.can(actor, permission, subject, ctx)));
      } catch {
        // continue to direct permission fallback
      }
    }

    return hasDirectUserPermission(access, actor, permission);
  };

  const cannotForUser = async (user, ability, subject = null, context = {}) => !(await canForUser(user, ability, subject, context));

  const canAnyForUser = async (user, abilities, subject = null, context = {}) => {
    const list = accessList(abilities);
    if (!list.length) return false;
    for (const ability of list) if (await canForUser(user, ability, subject, context)) return true;
    return false;
  };

  const canAllForUser = async (user, abilities, subject = null, context = {}) => {
    const list = accessList(abilities);
    if (!list.length) return false;
    for (const ability of list) if (!(await canForUser(user, ability, subject, context))) return false;
    return true;
  };

  const hasRole = async (roles, user = null, context = {}) => hasAnyRoleForUser(user, roles, context);
  const hasAnyRole = async (roles, user = null, context = {}) => hasAnyRoleForUser(user, roles, context);
  const hasAllRoles = async (roles, user = null, context = {}) => hasAllRolesForUser(user, roles, context);
  const role = hasAnyRole;

  const adminRoles = () => envString('VIEW_ADMIN_ROLES') || envString('ACCESS_ADMIN_ROLES') || 'admin|super-admin';
  const staffRoles = () => envString('VIEW_STAFF_ROLES') || 'staff|admin|super-admin';
  const superAdminRoles = () => envString('VIEW_SUPER_ADMIN_ROLE') || envString('ACCESS_SUPER_ADMIN_ROLE') || 'super-admin';

  const admin = async (user = null, context = {}) => hasAnyRoleForUser(user, adminRoles(), context);
  const staff = async (user = null, context = {}) => hasAnyRoleForUser(user, staffRoles(), context);
  const superAdmin = async (user = null, context = {}) => hasAnyRoleForUser(user, superAdminRoles(), context);

  const can = async (ability, subject = null, context = {}) => canForUser(null, ability, subject, context);
  const cannot = async (ability, subject = null, context = {}) => cannotForUser(null, ability, subject, context);
  const canAny = async (abilities, subject = null, context = {}) => canAnyForUser(null, abilities, subject, context);
  const canAll = async (abilities, subject = null, context = {}) => canAllForUser(null, abilities, subject, context);
  const permission = async (value, subject = null, context = {}) => canForUser(null, value, subject, context);
  const hasPermission = permission;

  const old = (key, fallback = '') => {
    const req = currentRequest();
    const source = req?.old || req?.flash?.old || req?.session?.old || req?.session?._old_input || null;
    if (!key) return source || Object.create(null);
    return deepGet(source, key, fallback);
  };

  const errors = (key = null, fallback = null) => {
    const req = currentRequest();
    const source = req?.errors || req?.flash?.errors || req?.session?.errors || req?.session?._errors || null;
    if (!key) return source || Object.create(null);
    return deepGet(source, key, fallback);
  };

  return {
    app: () => app,
    env: (name = null, fallback = undefined) => {
      if (name == null) return settings.env;
      const key = String(name);
      if (SECRETISH.test(key)) return fallback;
      if (settings.production && !envBool('VIEW_ALLOW_ENV_HELPER', false)) return fallback;
      return envString(key) ?? fallback;
    },
    production: () => settings.production,
    url,
    route,
    csrf_token: csrfToken,
    csrfToken,
    csrf_field: csrfField,
    csrfField,
    nonce,
    csp_nonce: nonce,
    request: currentRequest,
    response: currentResponse,
    user: authUser,
    auth_user: authUser,
    auth_check: async () => !!authUser(),
    authCheck: async () => !!authUser(),
    role,
    hasRole,
    hasAnyRole,
    hasAllRoles,
    admin,
    staff,
    superAdmin,
    can,
    cannot,
    canAny,
    canAll,
    permission,
    hasPermission,
    __view_user: authUser,
    __view_hasAnyRole: hasAnyRoleForUser,
    __view_hasAllRoles: hasAllRolesForUser,
    __view_admin: admin,
    __view_staff: staff,
    __view_superAdmin: superAdmin,
    __view_can: canForUser,
    __view_cannot: cannotForUser,
    __view_canAny: canAnyForUser,
    __view_canAll: canAllForUser,
    __view_permission: canForUser,
    old,
    errors,
    e: escapeHtml,
    json: jsonForScript,
  };
}

/* -------------------------------------------------------------------------- */
/* Provider                                                                    */
/* -------------------------------------------------------------------------- */

export class ViewServiceProvider {
  static dependencies = ['app'];
  static priority = 5;

  constructor(app) {
    this.app = app;
    this._settings = null;
    this._routesRegistered = false;
    this._manifestLoaded = false;
    this._importMapManager = null;
  }

  register() {
    const app = this.app;
    const config = app.resolve('config');
    const settings = normalizeViewSettings(app, config);
    const logger = resolveLogger(app);

    this._settings = settings;

    try {
      this._importMapManager = new ImportMapManager(settings.importmap, {
        profile: settings.importmap.profile,
        baseUrl: settings.importmap.baseUrl,
        logger,
        events: safeResolve(app, 'events', null),
      });
    } catch (error) {
      log(logger, 'error', '[ViewServiceProvider] Import map configuration failed:', error?.message || error);
      if (settings.importmap?.diagnostics?.failFast || settings.boot.failFast) throw error;

      this._importMapManager = new ImportMapManager({
        enabled: false,
        profile: 'compat',
        imports: {},
      }, {
        logger,
        events: safeResolve(app, 'events', null),
      });
    }

    app.singleton('view', () => {
      const runtimeLogger = resolveLogger(app);
      const events = safeResolve(app, 'events', null);

      const view = new RawView({
        app,
        root: settings.root,
        profile: settings.profile,
        environment: settings.env,
        compiler: settings.compiler,
        hydrate: settings.hydrate,
        watch: settings.watch && allowsBackgroundAutoStart(app),
        cache: settings.cache,
        namespaces: settings.namespaces,
        themes: settings.themes,
        tenants: settings.tenants,
        theme: settings.theme,
        tenant: settings.tenant,
        security: settings.security,
        observability: {
          ...settings.observability,
          events,
          logger: runtimeLogger,
        },
        markdown: settings.markdown,
        universal: settings.universal,
        events,
        logger: runtimeLogger,
        shared: settings.shared,
        composers: settings.composers,
        creators: settings.creators,
        helpers: settings.helpers || undefined,
        directives: settings.directives || undefined,
      });

      view.importmap = this._importMapManager;
      view.setDocsResolver(createDocsResolver(settings.docs));
      this._registerBuiltInViewFeatures(view, settings, this._importMapManager);

      return view;
    });

    // App-level joy helpers. Keep non-breaking: do not override custom methods.
    if (typeof app.view !== 'function') app.view = () => app.resolve('view');
    if (typeof app.render !== 'function') app.render = (name, data = {}, opts = null) => app.resolve('view').render(name, data, opts);
    if (typeof app.universalView !== 'function') app.universalView = (name = null) => name == null ? app.resolve('view.universal') : app.resolve('view').universal(name);
    if (typeof app.importmap !== 'function') app.importmap = () => app.resolve('view.importmap');

    if (!safeHas(app, 'view.importmap')) app.singleton('view.importmap', () => this._importMapManager);
    if (!safeHas(app, 'importmap.manager')) app.singleton('importmap.manager', () => this._importMapManager);

    app.singleton('view.settings', () => this._safeSettingsSnapshot());
    app.singleton('view.root', () => settings.root);
    app.singleton('view.cache', () => app.resolve('view').cacheManager);
    app.singleton('view.profiler', () => app.resolve('view').profiler);
    app.singleton('view.security', () => app.resolve('view').security);
    app.singleton('view.manifest', () => app.resolve('view').manifest);
    app.singleton('view.universal', () => app.resolve('view').universalView);
    app.singleton('universal.view', () => app.resolve('view').universalView);
    app.singleton('RawView', () => RawView);
    app.singleton('View', () => RawView);

    try {
      registerViewCommands(app);
      registerUniversalViewCommands(app);
      registerImportMapCommands(app);
    } catch (error) {
      log(logger, 'warn', '[ViewServiceProvider] View/import-map commands could not be registered:', error?.message || error);
    }

    // <rawnode-view-studio:register>
    this.viewStudio = installViewStudio(
      this.app,
      {
        provider: this,
      },
    );
    // </rawnode-view-studio:register>
    this._registerRoutesIfPossible();
    dispatch(app, 'view:provider:registered', this._safeSettingsSnapshot());
  }

  async boot() {
    const app = this.app;
    const logger = resolveLogger(app);
    const settings = this._settings || normalizeViewSettings(app, safeResolve(app, 'config', null));
    const view = app.resolve('view');

    this._registerRoutesIfPossible();

    if (settings.importmap?.diagnostics?.enabled !== false && this._importMapManager) {
      const report = this._importMapManager.doctor({
        require: settings.importmap.diagnostics.require,
      });

      if (!report.ok) {
        const error = new ImportMapConfigurationError(
          'RawNode browser import map failed validation.',
          {
            code: 'IMPORTMAP_DOCTOR_FAILED',
            details: { issues: report.issues },
          },
        );
        log(logger, 'error', '[ViewServiceProvider] Import map doctor failed:', report);
        if (settings.importmap.diagnostics.failFast || settings.boot.failFast) throw error;
      } else if (settings.boot.summary) {
        // log(logger, 'info', '[ViewServiceProvider] Import map ready', {
        //   profile: report.profile,
        //   imports: report.imports,
        //   scopes: report.scopes,
        //   bytes: report.bytes,
        //   hash: report.hash,
        //   warnings: report.issues.filter((issue) => issue.level === 'warning').length,
        // });
      }

      dispatch(app, 'view:importmap:ready', report);
    }

    if (settings.manifest.enabled && settings.manifest.path && !this._manifestLoaded) {
      try {
        view.useManifest(await ViewManifest.fromFile(settings.manifest.path));
        this._manifestLoaded = true;
       // log(logger, 'info', `[ViewServiceProvider] Loaded view manifest: ${settings.manifest.path}`);
      } catch (error) {
        log(logger, 'warn', '[ViewServiceProvider] View manifest unavailable; falling back to lazy compilation:', error?.message || error);
        if (settings.manifest.failFast || settings.boot.failFast) throw error;
      }
    }

    if (settings.universal?.enabled && settings.universal?.manifest?.enabled) {
      try {
        await view.loadUniversalManifest(settings.universal.manifest.path, {
          verifyIntegrity: settings.universal.manifest.verifyIntegrity,
          verifyArtifacts: settings.universal.manifest.verifyArtifacts,
          enforceRoot: settings.universal.manifest.enforceRoot,
        });
      } catch (error) {
        log(logger, settings.universal.manifest.required ? 'error' : 'warn', '[ViewServiceProvider] Universal View manifest unavailable:', error?.message || error);
        if (settings.universal.manifest.required || settings.boot.failFast) throw error;
      }
    }

    if (settings.warm.enabled && settings.warm.views.length) {
      try {
        const result = await view.warm(settings.warm.views, { failFast: settings.warm.failFast });
        //if (settings.boot.summary) log(logger, 'info', '[ViewServiceProvider] Warmed views:', result);
      } catch (error) {
        log(logger, 'warn', '[ViewServiceProvider] View warm failed:', error?.message || error);
        if (settings.warm.failFast || settings.boot.failFast) throw error;
      }
    }

    if (settings.boot.summary) {
      // log(logger, 'info', '[ViewServiceProvider] booted', {
      //   root: settings.root,
      //   compiler: view.compiler,
      //   hydrate: view.hydrate,
      //   watch: view.watch ?? (settings.watch && allowsBackgroundAutoStart(app)),
      //   manifest: !!view.manifest,
      //   hydrationRoute: settings.endpoints.hydration.enabled ? settings.endpoints.hydration.path : false,
      //   sourceRoute: settings.endpoints.source.enabled ? settings.endpoints.source.path : false,
      //   importMap: this._importMapManager?.snapshot?.({ includeMap: false }) || null,
      //   importMapRoute: settings.endpoints.importmap.enabled ? settings.endpoints.importmap.path : false,
      // });
    }

    // <rawnode-view-studio:boot>
    await this.viewStudio?.boot?.();
    // </rawnode-view-studio:boot>
    dispatch(app, 'view:ready', {
      root: settings.root,
      compiler: view.compiler,
      hydrate: view.hydrate,
      watch: view.watch ?? (settings.watch && allowsBackgroundAutoStart(app)),
      manifest: !!view.manifest,
      universal: view.universalView?.snapshot?.() || null,
      importmap: this._importMapManager?.snapshot?.({ includeMap: false }) || null,
    });
  }

  async teardown() {
    // <rawnode-view-studio:close>
    await this.viewStudio?.close?.();
    // </rawnode-view-studio:close>

    const logger = resolveLogger(this.app);

    try {
      if (safeHas(this.app, 'view')) {
        const view = this.app.resolve('view');
        if (view && typeof view.close === 'function') await view.close();
      }
    } catch (error) {
      log(logger, 'warn', '[ViewServiceProvider] View close failed:', error?.message || error);
    }

    try {
      this._importMapManager?.close?.();
    } catch (error) {
      log(logger, 'warn', '[ViewServiceProvider] Import map close failed:', error?.message || error);
    } finally {
      this._importMapManager = null;
    }
  }

  _registerBuiltInViewFeatures(view, settings, importMapManager = null) {
    const assetHelpers = createAssetHelpers(this.app, settings);
    const frameworkHelpers = createFrameworkHelpers(this.app, settings, assetHelpers);
    const requestUserPromises = new WeakMap();

    const resolveRequestUser = async (req) => {
      if (!req) return null;
      if (req.user) return req.user;
      if (typeof req?.auth?.user !== 'function') return req?.auth?.user || req?.session?.user || null;

      if ((typeof req === 'object' || typeof req === 'function') && requestUserPromises.has(req)) {
        return await requestUserPromises.get(req);
      }

      const pending = Promise.resolve().then(() => req.auth.user()).catch((error) => {
        if (typeof req === 'object' || typeof req === 'function') requestUserPromises.delete(req);
        throw error;
      });
      if (typeof req === 'object' || typeof req === 'function') requestUserPromises.set(req, pending);
      return await pending;
    };

    const importMaps = importMapManager || safeResolve(this.app, 'view.importmap', null);
    const importMapRenderOptionKeys = new Set([
      'id',
      'pretty',
      'once',
      'nonce',
      'dataAttributes',
      'attributes',
      'specifiers',
      'includeScopes',
      'requireMapped',
      'state',
      'renderState',
    ]);

    const trustedViewHtml = (html, meta = null) => {
      if (!html) return '';
      if (view.security && typeof view.security.trusted === 'function') {
        return view.security.trusted(html, meta);
      }
      return html;
    };

    const isImportMapRenderOptions = (value) => {
      if (!isPlainObject(value)) return false;
      const keys = Object.keys(value);
      return keys.length > 0 && keys.every((key) => importMapRenderOptionKeys.has(key));
    };

    const parseImportMapHelperArgs = (inputArgs) => {
      const args = Array.from(inputArgs || []);
      let renderState = null;

      if (args.length && ImportMapManager.isRenderState(args[args.length - 1])) {
        renderState = args.pop();
      }

      let map = null;
      let options = Object.create(null);

      if (args.length === 1 && isImportMapRenderOptions(args[0])) {
        options = args[0];
      } else {
        map = args[0] ?? null;
        if (isPlainObject(args[1])) options = args[1];
      }

      return { map, options, renderState };
    };

    const withImportMapManager = (map, callback) => {
      if (!importMaps) return callback(null);
      if (map == null) return callback(importMaps);

      const temporary = new ImportMapManager(map, {
        policy: importMaps.policy,
        logger: resolveLogger(this.app),
        events: safeResolve(this.app, 'events', null),
      });

      try {
        return callback(temporary);
      } finally {
        temporary.close();
      }
    };

    const importmap = (...args) => {
      if (!importMaps) return '';
      const { map, options, renderState } = parseImportMapHelperArgs(args);
      const nonce = options.nonce ?? assetHelpers.currentNonce() ?? null;
      const html = importMaps.render(map, {
        ...options,
        nonce,
        state: renderState || options.state || options.renderState || null,
      });
      return trustedViewHtml(html, {
        type: 'importmap',
        hash: map == null ? importMaps.compile().hash : null,
      });
    };

    const importmapJson = (map = null, options = {}) => withImportMapManager(
      map,
      (manager) => manager ? manager.toJSON(options) : '{"imports":{}}',
    );

    const importmapResolve = (specifier, parentUrl = null, fallback = '') => {
      if (!importMaps) return fallback;
      return importMaps.resolve(specifier, parentUrl, { throwOnMissing: false }) ?? fallback;
    };

    const importmapHas = (specifier, parentUrl = null) => {
      return !!importMaps?.has?.(specifier, parentUrl);
    };

    const importmapPreload = (specifiers = null, options = {}, renderState = null) => {
      if (!importMaps) return '';
      if (ImportMapManager.isRenderState(options)) {
        renderState = options;
        options = Object.create(null);
      }
      const html = importMaps.renderPreloads(specifiers, {
        ...(isPlainObject(options) ? options : {}),
        state: renderState || options?.state || options?.renderState || null,
      });
      return trustedViewHtml(html, { type: 'modulepreload' });
    };

    view
      .share({
        appName: settings.appName,
        appUrl: settings.appUrl,
        appEnv: settings.env,
        isProduction: settings.production,
        rawnode: {
          appName: settings.appName,
          appUrl: settings.appUrl,
          env: settings.env,
        },
      })
      .helper({
        asset: assetHelpers.asset,
        source: assetHelpers.source,
        src: assetHelpers.source,
        mix: assetHelpers.mix,
        vite: assetHelpers.vite,
        config: (key, fallback = undefined) => {
          const config = safeResolve(this.app, 'config', null);
          return configGet(config, key, fallback);
        },
        importmap,
        import_map: importmap,
        importmap_json: importmapJson,
        importmapJson,
        importmap_resolve: importmapResolve,
        importmapResolve,
        importmap_has: importmapHas,
        importmapHas,
        importmap_preload: importmapPreload,
        importmapPreload,
        modulepreload: importmapPreload,
        importmap_snapshot: (includeMap = false) => importMaps?.snapshot?.({ includeMap: includeMap === true }) || null,
        importmap_doctor: (options = {}) => importMaps?.doctor?.(options) || { ok: false, issues: [] },
        ...frameworkHelpers,
      })
      .directives({
        asset: (args) => {
          const a = String(args || '').trim();
          return a ? `_out += data.asset(${a});` : `_out += data.asset();`;
        },
        source: (args) => {
          const a = String(args || '').trim();
          return a ? `_out += data.source(${a});` : `_out += data.source();`;
        },
        src: (args) => {
          const a = String(args || '').trim();
          return a ? `_out += data.src(${a});` : `_out += data.src();`;
        },
        mix: (args) => {
          const a = String(args || '').trim();
          return a ? `_out += await data.mix(${a});` : '';
        },
        vite: (args) => {
          const a = String(args || '').trim();
          return a ? `_out += await data.vite(${a}, data.$sys);` : `_out += await data.vite([], data.$sys);`;
        },
        config: (args) => {
          const a = String(args || '').trim();
          return a ? `_out += data.config(${a});` : '';
        },
        importmap: (args) => {
          const a = String(args || '').trim();
          return a
            ? `_out += data.importmap(${a}, data.$sys);`
            : `_out += data.importmap(null, data.$sys);`;
        },
        importMap: (args) => {
          const a = String(args || '').trim();
          return a
            ? `_out += data.importmap(${a}, data.$sys);`
            : `_out += data.importmap(null, data.$sys);`;
        },
        importmapPreload: (args) => {
          const a = String(args || '').trim();
          return a
            ? `_out += data.importmap_preload(${a}, data.$sys);`
            : `_out += data.importmap_preload(null, data.$sys);`;
        },
        importMapPreload: (args) => {
          const a = String(args || '').trim();
          return a
            ? `_out += data.importmap_preload(${a}, data.$sys);`
            : `_out += data.importmap_preload(null, data.$sys);`;
        },
        modulepreload: (args) => {
          const a = String(args || '').trim();
          return a
            ? `_out += data.modulepreload(${a}, data.$sys);`
            : `_out += data.modulepreload(null, data.$sys);`;
        },
        csrf: () => `_out += data.csrf_field();`,
        csrfField: () => `_out += data.csrf_field();`,
        nonce: () => `_out += data.nonce();`,
        cspNonce: () => `_out += data.csp_nonce();`,
        route: (args) => {
          const a = String(args || '').trim();
          return a ? `_out += data.route(${a});` : '';
        },
        url: (args) => {
          const a = String(args || '').trim();
          return a ? `_out += data.url(${a});` : `_out += data.url();`;
        },
        live: (args) => {
          const a = String(args || '').trim();
          if (!a) return `_out += "";`;
          return `_out += await data.__live(${a});`;
        },

        // Auth-aware structural directives.
        // These read the render payload first because Response._buildViewData()
        // already injects { user, auth, __auth } for HTTP renders. They then
        // fall back to auth_check/authCheck helpers when an app installs the
        // deeper Auth/Access bridge.
        auth: (args) => {
          const a = String(args || '').trim();
          const fallback = `((data.auth && data.auth.check === true) || (data.__auth && data.__auth.check === true) || !!data.user || !!data.$user)`;
          const expr = a
            ? `((typeof data.auth_check === "function") ? await data.auth_check(${a}) : ((typeof data.authCheck === "function") ? await data.authCheck(${a}) : ${fallback}))`
            : `(${fallback} || ((typeof data.auth_check === "function") && await data.auth_check()) || ((typeof data.authCheck === "function") && await data.authCheck()))`;
          return `if (${expr}) {`;
        },
        elseauth: (args) => {
          const a = String(args || '').trim();
          const fallback = `((data.auth && data.auth.check === true) || (data.__auth && data.__auth.check === true) || !!data.user || !!data.$user)`;
          const expr = a
            ? `((typeof data.auth_check === "function") ? await data.auth_check(${a}) : ((typeof data.authCheck === "function") ? await data.authCheck(${a}) : ${fallback}))`
            : `(${fallback} || ((typeof data.auth_check === "function") && await data.auth_check()) || ((typeof data.authCheck === "function") && await data.authCheck()))`;
          return `} else if (${expr}) {`;
        },
        endauth: () => `}`,


        guest: (args) => {
          const a = String(args || '').trim();
          const fallback = `((data.auth && data.auth.check === true) || (data.__auth && data.__auth.check === true) || !!data.user || !!data.$user)`;
          const expr = a
            ? `((typeof data.auth_check === "function") ? await data.auth_check(${a}) : ((typeof data.authCheck === "function") ? await data.authCheck(${a}) : ${fallback}))`
            : `(${fallback} || ((typeof data.auth_check === "function") && await data.auth_check()) || ((typeof data.authCheck === "function") && await data.authCheck()))`;
          return `if (!(${expr})) {`;
        },
        elseguest: (args) => {
          const a = String(args || '').trim();
          const fallback = `((data.auth && data.auth.check === true) || (data.__auth && data.__auth.check === true) || !!data.user || !!data.$user)`;
          const expr = a
            ? `((typeof data.auth_check === "function") ? await data.auth_check(${a}) : ((typeof data.authCheck === "function") ? await data.authCheck(${a}) : ${fallback}))`
            : `(${fallback} || ((typeof data.auth_check === "function") && await data.auth_check()) || ((typeof data.authCheck === "function") && await data.authCheck()))`;
          return `} else if (!(${expr})) {`;
        },
        endguest: () => `}`,

        // Access / RBAC structural directives.
        // Unknown directives are intentionally emitted literally by the compiler,
        // so every opening and closing directive must be registered here.
        role: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_hasAnyRole(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        elserole: (args) => {
          const a = String(args || '').trim();
          return a ? `} else if (await data.__view_hasAnyRole(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `} else {`;
        },
        endrole: () => `}`,

        hasRole: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_hasAnyRole(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        hasrole: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_hasAnyRole(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        endHasRole: () => `}`,
        endhasrole: () => `}`,

        hasAnyRole: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_hasAnyRole(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        hasanyrole: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_hasAnyRole(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        endHasAnyRole: () => `}`,
        endhasanyrole: () => `}`,

        hasAllRoles: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_hasAllRoles(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        hasallroles: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_hasAllRoles(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        endHasAllRoles: () => `}`,
        endhasallroles: () => `}`,

        staff: () => `if (await data.__view_staff(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null)) {`,
        elsestaff: () => `} else if (await data.__view_staff(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null)) {`,
        endstaff: () => `}`,

        admin: () => `if (await data.__view_admin(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null)) {`,
        elseadmin: () => `} else if (await data.__view_admin(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null)) {`,
        endadmin: () => `}`,

        superAdmin: () => `if (await data.__view_superAdmin(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null)) {`,
        superadmin: () => `if (await data.__view_superAdmin(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null)) {`,
        elsesuperadmin: () => `} else if (await data.__view_superAdmin(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null)) {`,
        endSuperAdmin: () => `}`,
        endsuperadmin: () => `}`,

        can: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_can(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        elsecan: (args) => {
          const a = String(args || '').trim();
          return a ? `} else if (await data.__view_can(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `} else {`;
        },
        endcan: () => `}`,

        cannot: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_cannot(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        elsecannot: (args) => {
          const a = String(args || '').trim();
          return a ? `} else if (await data.__view_cannot(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `} else {`;
        },
        endcannot: () => `}`,

        canAny: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_canAny(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        canany: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_canAny(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        elsecanany: (args) => {
          const a = String(args || '').trim();
          return a ? `} else if (await data.__view_canAny(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `} else {`;
        },
        endCanAny: () => `}`,
        endcanany: () => `}`,

        canAll: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_canAll(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        canall: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_canAll(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        elsecanall: (args) => {
          const a = String(args || '').trim();
          return a ? `} else if (await data.__view_canAll(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `} else {`;
        },
        endCanAll: () => `}`,
        endcanall: () => `}`,

        permission: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_permission(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        elsepermission: (args) => {
          const a = String(args || '').trim();
          return a ? `} else if (await data.__view_permission(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `} else {`;
        },
        endpermission: () => `}`,

        hasPermission: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_permission(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        haspermission: (args) => {
          const a = String(args || '').trim();
          return a ? `if (await data.__view_permission(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), ${a})) {` : `if (false) {`;
        },
        endHasPermission: () => `}`,
        endhaspermission: () => `}`,
      });

    // RawNode Live is optional. The helper must fail softly when Live is not bound.
    view.helper('__live', async (name, props) => {
      const key = String(name ?? '').trim();
      if (!key) return '';

      const live = safeResolve(this.app, 'live', null);
      if (!live || typeof live.renderComponent !== 'function') return '';

      return await live.renderComponent(key, props == null ? {} : props);
    });

    // Request-scope composer: gives layouts convenient, safe globals while staying no-op for CLI/email renders.
    view.composer('*', async ({ data = {} } = {}) => {
      const req = safeResolve(this.app, 'request', null);
      const res = safeResolve(this.app, 'response', null);

      let requestUser = null;
      try { requestUser = await resolveRequestUser(req); } catch { requestUser = null; }

      const dataUser = data?.user || data?.__auth?.user || data?.auth?.user || data?.$user || null;
      const user = dataUser || requestUser || null;

      const dataAuthCheck = typeof data?.auth?.check === 'boolean'
        ? data.auth.check
        : (typeof data?.__auth?.check === 'boolean' ? data.__auth.check : undefined);
      const authenticated = dataAuthCheck === true || !!user;

      let csrf = req?.csrfToken || req?.session?._csrf || res?.locals?.csrfToken || '';
      if (typeof req?.csrfToken === 'function') {
        try { csrf = await req.csrfToken(); } catch { csrf = ''; }
      }
      const cspNonce = assetHelpers.currentNonce();

      return {
        $app: this.app,
        $env: settings.env,
        $production: settings.production,
        $request: req || null,
        $response: res || null,
        $user: user,
        $auth: {
          ...(isPlainObject(data?.auth) ? data.auth : {}),
          user,
          check: authenticated,
          guest: !authenticated,
        },
        csrfToken: csrf,
        cspNonce,
        $importmap: importMaps?.snapshot?.({ includeMap: false }) || null,
      };
    }, { priority: -1000 });

    // Canonical Auth/Access bridge. This intentionally runs after the legacy
    // helper/directive registration above so current-user resolution, guard
    // selection, and authorization all delegate to one request-scoped context.
    const authConfig = safeResolve(this.app, 'auth.config', null) || {};
    this._authAccessBridge = registerAuthAccessViewFeatures(view, this.app, {
      ...(isPlainObject(authConfig.views) ? authConfig.views : {}),
      defaultGuard: authConfig.views?.defaultGuard || authConfig.defaults?.guard || 'web',
    });

    const markdownExtensions = asArray(settings.markdown.extensions || settings.markdown.enabledExtensions || []);
    for (const ext of markdownExtensions) view.markdownExtension(ext);
  }

  _registerRoutesIfPossible() {
    if (this._routesRegistered) return false;

    const settings = this._settings;
    if (!settings) return false;

    const router = safeResolve(this.app, 'router', null);
    if (!router || typeof router.get !== 'function') return false;

    if (settings.endpoints.hydration.enabled) {
      router.get(settings.endpoints.hydration.path, async (req, res) => this._handleHydrationModule(req, res));
    }

    if (settings.endpoints.source.enabled && !settings.production) {
      router.get(settings.endpoints.source.path, async (req, res) => this._handleSourceTemplate(req, res));
    }

    if (settings.endpoints.metrics.enabled) {
      router.get(settings.endpoints.metrics.path, async (_req, res) => this._handleMetrics(res));
    }

    if (settings.endpoints.importmap.enabled) {
      router.get(settings.endpoints.importmap.path, async (req, res) => this._handleImportMap(req, res));
    }

    this._routesRegistered = true;
    return true;
  }

  async _handleHydrationModule(req, res) {
    const settings = this._settings;
    const raw = req?.params?.file ?? req?.params?.[0] ?? '';
    const decoded = maybeDecodeURIComponent(raw);

    if (!decoded.endsWith('.rnv.js')) return notFound(res);

    const viewName = decoded.slice(0, -'.rnv.js'.length);
    if (!isSafeViewName(viewName)) return notFound(res);

    try {
      const view = this.app.resolve('view');
      const code = await view.clientModule(viewName, {
        compiler: settings.endpoints.hydration.compiler,
        hydrate: settings.endpoints.hydration.hydrate,
      });

      const etag = `W/"${String(code.length).toString(36)}-${fnv1a32(code).toString(36)}"`;
      const inm = getRequestHeader(req, 'if-none-match');
      if (inm && String(inm) === etag) return notModified(res, etag);

      setHeader(res, 'Content-Type', 'application/javascript; charset=utf-8');
      setHeader(res, 'Cache-Control', settings.endpoints.hydration.cacheControl);
      setHeader(res, 'ETag', etag);
      setHeader(res, 'X-Content-Type-Options', 'nosniff');
      return sendBody(res, code);
    } catch (error) {
      dispatch(this.app, 'view:hydration-module:error', {
        viewName,
        error: error?.message || String(error),
      });
      return notFound(res);
    }
  }

  async _handleSourceTemplate(req, res) {
    const settings = this._settings;
    if (settings.production) return forbidden(res);

    const raw = req?.params?.file ?? req?.params?.[0] ?? '';
    const decoded = maybeDecodeURIComponent(raw);

    if (!isSafeRelativeFilePath(decoded)) return notFound(res);

    const ext = extensionOfFileName(decoded);
    if (!settings.endpoints.source.extensions.has(ext)) return notFound(res);

    const root = path.resolve(settings.endpoints.source.root || settings.root);
    const absolutePath = path.resolve(root, decoded);

    if (!pathIsInside(absolutePath, root)) return notFound(res);

    try {
      const fileStat = await stat(absolutePath);
      if (!fileStat.isFile()) return notFound(res);

      const content = await readFile(absolutePath, 'utf8');
      setHeader(res, 'Content-Type', 'text/plain; charset=utf-8');
      setHeader(res, 'Cache-Control', 'no-store');
      setHeader(res, 'X-Content-Type-Options', 'nosniff');
      return sendBody(res, content);
    } catch {
      return notFound(res);
    }
  }

  async _handleImportMap(req, res) {
    try {
      const manager = this._importMapManager || safeResolve(this.app, 'view.importmap', null);
      if (!manager) return notFound(res);

      const compiled = manager.compile();
      const inm = getRequestHeader(req, 'if-none-match');
      if (inm && String(inm) === compiled.etag) return notModified(res, compiled.etag);

      setHeader(res, 'Content-Type', 'application/json; charset=utf-8');
      setHeader(res, 'Cache-Control', this._settings.endpoints.importmap.cacheControl);
      setHeader(res, 'ETag', compiled.etag);
      setHeader(res, 'X-Content-Type-Options', 'nosniff');
      setHeader(res, 'Vary', 'Accept-Encoding');
      return sendBody(res, manager.toJSON({ pretty: !this._settings.production }));
    } catch (error) {
      dispatch(this.app, 'view:importmap:endpoint:error', {
        error: error?.message || String(error),
        code: error?.code || null,
      });
      setStatus(res, 500);
      return sendBody(res, jsonForScript({
        error: 'Import map unavailable',
        code: error?.code || 'IMPORTMAP_ENDPOINT_ERROR',
      }));
    }
  }

  async _handleMetrics(res) {
    try {
      const view = this.app.resolve('view');
      const body = typeof view.prometheus === 'function' ? view.prometheus() : '';
      setHeader(res, 'Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
      setHeader(res, 'Cache-Control', 'no-store');
      return sendBody(res, body || '');
    } catch (error) {
      setStatus(res, 500);
      return sendBody(res, error?.message || 'View metrics unavailable');
    }
  }

  _safeSettingsSnapshot() {
    const s = this._settings;
    if (!s) return null;

    return {
      env: s.env,
      production: s.production,
      root: s.root,
      profile: s.profile,
      compiler: s.compiler,
      hydrate: s.hydrate,
      watch: s.watch,
      cache: s.cache,
      manifest: {
        enabled: s.manifest.enabled,
        path: s.manifest.path,
        outDir: s.manifest.outDir,
      },
      universal: {
        enabled: s.universal?.enabled === true,
        profile: s.universal?.profile || null,
        rootSelector: s.universal?.rootSelector || null,
        manifest: s.universal?.manifest ? {
          enabled: s.universal.manifest.enabled === true,
          required: s.universal.manifest.required === true,
          path: s.universal.manifest.path,
        } : null,
      },
      endpoints: {
        hydration: { enabled: s.endpoints.hydration.enabled, path: s.endpoints.hydration.path },
        source: { enabled: s.endpoints.source.enabled && !s.production, path: s.endpoints.source.path },
        metrics: { enabled: s.endpoints.metrics.enabled, path: s.endpoints.metrics.path },
        importmap: { enabled: s.endpoints.importmap.enabled, path: s.endpoints.importmap.path },
      },
      importmap: this._importMapManager?.snapshot?.({ includeMap: false }) || null,
      namespaces: Object.keys(s.namespaces || {}),
      themes: Object.keys(s.themes || {}),
      tenants: Object.keys(s.tenants || {}),
    };
  }
}

export default ViewServiceProvider;
