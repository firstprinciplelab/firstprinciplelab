'use strict';

// src/live/src/pages/LivePageRenderer.js
// RawNode Live full-page + SDSPA page renderer.
// Zero external dependencies. Additive: Router.live() can delegate here and still fall back.

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const SECRETISH = /password|secret|token|cookie|authorization|hash|pepper|key|credential|private/i;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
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

function normalizeComponentKey(value) {
  return String(value || '')
    .split('.')
    .map((part) => toKebab(part.trim()))
    .filter(Boolean)
    .join('.');
}

function normalizeViewName(value) {
  if (value === false || value === null || value === undefined) return value;
  if (typeof value !== 'string') return value;
  let out = value.trim();
  if (!out) return out;
  if (out.endsWith('.rnv.js')) out = out.slice(0, -'.rnv.js'.length);
  if (out.endsWith('.rnv')) out = out.slice(0, -'.rnv'.length);
  return out;
}

function safeResolve(app, key, fallback = null) {
  try {
    const value = app?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function cfgGet(config, key, fallback = undefined) {
  try {
    if (config && typeof config.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}

  if (!config || typeof key !== 'string' || !key) return fallback;
  let cursor = config;
  for (const part of key.split('.')) {
    if (cursor == null) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}

function header(req, name) {
  const wanted = String(name || '').toLowerCase();
  if (!wanted) return undefined;

  try {
    if (typeof req?.header === 'function') {
      const value = req.header(wanted) ?? req.header(name);
      if (value !== undefined) return value;
    }
  } catch {}

  const headers = req?.headers || req?.raw?.headers || null;
  if (!headers || typeof headers !== 'object') return undefined;

  for (const [key, value] of Object.entries(headers)) {
    if (String(key).toLowerCase() === wanted) return value;
  }
  return undefined;
}

function input(req, name) {
  try {
    if (typeof req?.input === 'function') return req.input(name);
  } catch {}

  if (req?.query && Object.prototype.hasOwnProperty.call(req.query, name)) return req.query[name];

  try {
    const url = req?.url || req?.raw?.url || '';
    const parsed = new URL(String(url || '/'), 'http://rawnode.local');
    return parsed.searchParams.get(name);
  } catch {
    return undefined;
  }
}

function detectSdspaRequest(req) {
  const requestHeaders = [
    'x-rawnode-sdspa',
    'x-rawnode-spa',
    'x-rn-sdspa',
    'x-rawpress-spa',
    'x-requested-with',
  ];

  for (const name of requestHeaders) {
    const value = String(header(req, name) ?? '').trim().toLowerCase();
    if (value === '1' || value === 'true' || value === 'yes') return true;
    if (name === 'x-requested-with' && value === 'rawnode-sdspa') return true;
  }

  const queryKeys = ['__rawnode_sdspa', '__rawnode_spa', '__rn_sdspa', '__raw_spa_mode'];
  for (const key of queryKeys) {
    const value = String(input(req, key) ?? '').trim().toLowerCase();
    if (value === '1' || value === 'true' || value === 'yes') return true;
  }

  return false;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJson(value) {
  try {
    return JSON.stringify(value ?? null)
      .replace(/</g, '\\u003C')
      .replace(/>/g, '\\u003E')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  } catch {
    return '{}';
  }
}

function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (!isPlainObject(value)) return value;
  const out = {};
  for (const [key, entry] of Object.entries(value)) out[key] = SECRETISH.test(key) ? '[redacted]' : redact(entry);
  return out;
}

function uniqueList(values) {
  return Array.from(new Set(toList(values)));
}

function safePageModules(values) {
  const output = [];
  for (const entry of toList(values).slice(0, 32)) {
    if (entry.length > 512) continue;
    if (/^#[A-Za-z][A-Za-z0-9_./@-]{0,255}$/.test(entry)) {
      if (!output.includes(entry)) output.push(entry);
      continue;
    }
    if (entry.startsWith('//') || !entry.startsWith('/')) continue;
    let parsed;
    try { parsed = new URL(entry, 'http://rawnode.local'); } catch { continue; }
    if (parsed.origin !== 'http://rawnode.local') continue;
    if (parsed.pathname.split('/').some((segment) => segment === '..')) continue;
    if (!/\.(?:m?js)$/i.test(parsed.pathname)) continue;
    if (!output.includes(entry)) output.push(entry);
  }
  return output;
}

function renderPageModuleAssets(modules) {
  return safePageModules(modules)
    .filter((specifier) => specifier.startsWith('/'))
    .map((specifier) => (
      `<script type="module" src="${escapeHtml(specifier)}" data-rn-page-module="${escapeHtml(specifier)}" data-rn-import-module data-rn-asset-scope="page" data-rn-page-script></script>`
    )).join('');
}

function resolveStatusCode(value, fallback = 200) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 100 && n <= 599 ? Math.trunc(n) : fallback;
}

async function resolveMaybe(value, fallback, ...args) {
  const chosen = value === undefined ? fallback : value;
  if (typeof chosen === 'function') return await chosen(...args);
  return chosen;
}

function setHeader(res, name, value) {
  try {
    if (typeof res?.header === 'function') return res.header(name, value);
    if (typeof res?.set === 'function') return res.set(name, value);
  } catch {}

  const raw = res?.raw || res;
  try { raw?.setHeader?.(name, value); } catch {}
}

function send(res, statusCode, body) {
  try {
    if (typeof res?.status === 'function' && typeof res?.send === 'function') {
      return res.status(statusCode).send(body);
    }
  } catch {}

  const raw = res?.raw || res;
  try { raw.statusCode = statusCode; } catch {}
  try { raw?.setHeader?.('Content-Type', 'text/html; charset=utf-8'); } catch {}
  try { raw?.setHeader?.('Content-Length', Buffer.byteLength(String(body || ''))); } catch {}
  return raw?.end?.(String(body || ''));
}

function render(res, statusCode, viewName, data) {
  if (typeof res?.status === 'function' && typeof res?.render === 'function') {
    return res.status(statusCode).render(viewName, data);
  }
  if (typeof res?.render === 'function') return res.render(viewName, data);
  return send(res, statusCode, String(data?.slot || data?.$slot || ''));
}

function normalizeOptionsConfig(options = {}) {
  return isPlainObject(options) ? options : {};
}

function safeTitleFromComponent(Component, componentName) {
  const value = Component?.title || Component?.pageTitle || Component?.displayName || null;
  if (typeof value === 'string' && value.trim()) return value.trim();
  const last = String(componentName || 'Live').split('.').filter(Boolean).pop() || 'Live';
  return last.split('-').map((part) => part ? part.charAt(0).toUpperCase() + part.slice(1) : part).join(' ');
}

export class LivePageRenderer {
  constructor(app, options = {}) {
    this.app = app;
    this.options = normalizeOptionsConfig(options);
    this.startedAt = Date.now();
  }

  isEnabled() {
    return parseBool(envString('LIVE_PAGES_ENABLED'), parseBool(this.options.enabled, true));
  }

  settings() {
    const config = safeResolve(this.app, 'config');
    const liveCfg = cfgGet(config, 'live', {}) || {};
    const pages = isPlainObject(liveCfg.pages) ? liveCfg.pages : {};
    const merged = { ...this.options, ...pages };
    const inheritedWsPath = cfgGet(config, 'ws.path', cfgGet(config, 'websocket.path', '/')) || '/';

    return {
      enabled: parseBool(envString('LIVE_PAGES_ENABLED'), parseBool(merged.enabled, true)),
      defaultMode: envString('LIVE_PAGE_MODE') || merged.defaultMode || 'page',
      layout: normalizeViewName(envString('LIVE_PAGE_LAYOUT') || merged.layout || 'layouts.live.app'),
      spaLayout: normalizeViewName(envString('LIVE_PAGE_SPA_LAYOUT') || merged.spaLayout || 'layouts.live.spa'),
      target: envString('LIVE_PAGE_TARGET') || merged.target || cfgGet(config, 'sdspa.target', '#app') || '#app',
      layoutTarget: envString('LIVE_PAGE_LAYOUT_TARGET') || merged.layoutTarget || cfgGet(config, 'sdspa.layoutTarget', '#rn-layout') || '#rn-layout',
      layoutOnSpa: parseBool(envString('LIVE_PAGE_LAYOUT_ON_SPA'), parseBool(merged.layoutOnSpa, true)),
      morph: parseBool(envString('LIVE_PAGE_MORPH'), parseBool(merged.morph, true)),
      preserveScroll: parseBool(envString('LIVE_PAGE_PRESERVE_SCROLL'), parseBool(merged.preserveScroll, true)),
      titleStrategy: envString('LIVE_PAGE_TITLE_STRATEGY') || merged.titleStrategy || cfgGet(config, 'sdspa.titleStrategy', 'server') || 'server',
      script: envString('LIVE_CLIENT_SCRIPT') || merged.script || '/assets/js/live.js',
      adapterScript: envString('LIVE_PAGE_ADAPTER_SCRIPT') || merged.adapterScript || '/assets/js/rawnode-live-page.js',
      sdspaScript: envString('LIVE_PAGE_SDSPA_SCRIPT') || merged.sdspaScript || '/assets/js/rawnode-sdspa.js',
      stylesheet: envString('LIVE_PAGE_STYLESHEET') || merged.stylesheet || '/assets/css/rawnode-live-page.css',
      rawFetchScript: envString('LIVE_PAGE_RAW_FETCH_SCRIPT') || merged.rawFetchScript || '/assets/js/rawFetch.js',
      regions: uniqueList(envString('LIVE_PAGE_REGIONS') || merged.regions || []),
      head: parseBool(envString('LIVE_PAGE_HEAD'), parseBool(merged.head, true)),
      assets: {
        enabled: parseBool(envString('LIVE_PAGE_ASSETS'), parseBool(merged.assets?.enabled, true)),
        autoStyles: parseBool(envString('LIVE_PAGE_AUTO_STYLES'), parseBool(merged.assets?.autoStyles, true)),
        autoScripts: parseBool(envString('LIVE_PAGE_AUTO_SCRIPTS'), parseBool(merged.assets?.autoScripts, true)),
        reloadScripts: parseBool(envString('LIVE_PAGE_RELOAD_SCRIPTS'), parseBool(merged.assets?.reloadScripts, true)),
        failFast: parseBool(envString('LIVE_PAGE_ASSET_FAIL_FAST'), parseBool(merged.assets?.failFast, false)),
      },
      client: {
        debug: parseBool(envString('LIVE_CLIENT_DEBUG'), parseBool(merged.client?.debug ?? liveCfg.trace, false)),
        wsPath: envString('LIVE_CLIENT_WS_PATH') || merged.client?.wsPath || inheritedWsPath,
        authMode: envString('LIVE_CLIENT_AUTH_MODE') || merged.client?.authMode || 'cookie',
        actionTimeoutMs: Number(merged.client?.actionTimeoutMs || envString('LIVE_CLIENT_ACTION_TIMEOUT_MS') || 15000),
        clickLockMs: Number(merged.client?.clickLockMs || envString('LIVE_CLIENT_CLICK_LOCK_MS') || 300),
        spaNavigation: parseBool(envString('LIVE_CLIENT_SPA_NAVIGATION'), parseBool(merged.client?.spaNavigation, true)),
      },
    };
  }

  safeSettings() {
    return redact(this.settings());
  }

  async renderLiveRoute(context = {}) {
    if (!this.isEnabled()) return false;

    const {
      req,
      res,
      path: routePath = '/',
      componentName: rawComponentName,
      Component,
      options = {},
      viewName = false,
      key = 'component',
      propsFactory = {},
      pageDataFactory = {},
      pageEnabled = false,
      targetSelector = '#app',
      scriptSrc = '/assets/js/live.js',
      title = 'Live',
    } = context;

    if (options.livePages === false || options.enterprise === false) return false;

    // Preserve legacy name-first Router.live('counter', Counter, { view: '...' }) behavior
    // unless the developer explicitly opts into the Live Pages layer.
    const explicitLivePage = options.page === true
      || options.sdspa === true
      || options.spa === true
      || options.mode === 'sdspa'
      || options.layout !== undefined
      || options.livePage === true
      || options.fullPage === true;

    if (!pageEnabled && viewName !== false && !explicitLivePage) return false;

    const app = req?.app || res?.app || this.app;
    const live = safeResolve(app, 'live');
    if (!live || typeof live.renderComponent !== 'function') return false;

    const cfg = this.settings();
    const componentName = normalizeComponentKey(rawComponentName || Component?.key || Component?.componentName || Component?.name);
    if (!componentName) throw new Error('LivePageRenderer could not infer the Live component name.');

    if (typeof Component === 'function') {
      try { live.register(componentName, Component); } catch {}
    }

    const props = await resolveMaybe(propsFactory, {}, req, res);
    const pageData = await resolveMaybe(pageDataFactory, {}, req, res);

    let room = await resolveMaybe(options.room, null, req, res, props);
    room = typeof room === 'string' && room.trim() ? room.trim() : null;

    const cookie = String(header(req, 'cookie') || req?.headers?.cookie || '');
    const componentResult = typeof live.renderComponentResult === 'function'
      ? await live.renderComponentResult(componentName, props || {}, {
        request: req,
        cookie,
        room,
        page: true,
      })
      : {
        html: await live.renderComponent(componentName, props || {}, {
          request: req,
          cookie,
          room,
          page: true,
        }),
        view: null,
      };
    let componentHtml = String(componentResult?.html || '');
    const liveView = componentResult?.view && typeof componentResult.view === 'object'
      ? componentResult.view
      : null;

    const modeRaw = await resolveMaybe(options.mode, options.sdspa || options.spa ? 'sdspa' : cfg.defaultMode, req, res, props);
    const mode = String(modeRaw || 'page').toLowerCase() === 'sdspa' || String(modeRaw || '').toLowerCase() === 'spa'
      ? 'sdspa'
      : 'page';

    const sdspaMode = mode === 'sdspa';
    const isSpaRequest = detectSdspaRequest(req);
    const layoutFallback = sdspaMode ? cfg.spaLayout : cfg.layout;
    const layout = normalizeViewName(await resolveMaybe(options.layout, layoutFallback, req, res, props));
    const layoutOnSpa = parseBool(await resolveMaybe(options.layoutOnSpa, cfg.layoutOnSpa, req, res, props), cfg.layoutOnSpa);
    const target = String(await resolveMaybe(options.target, targetSelector || cfg.target, req, res, props) || cfg.target || '#app');
    const layoutTarget = String(await resolveMaybe(options.layoutTarget, cfg.layoutTarget, req, res, props) || cfg.layoutTarget || '#rn-layout');
    const morph = parseBool(await resolveMaybe(
      options.morph,
      liveView?.morph == null ? cfg.morph : liveView.morph,
      req,
      res,
      props,
    ), liveView?.morph == null ? cfg.morph : liveView.morph);
    const preserveScroll = parseBool(await resolveMaybe(options.preserveScroll, cfg.preserveScroll, req, res, props), cfg.preserveScroll);
    const titleStrategy = String(await resolveMaybe(options.titleStrategy, cfg.titleStrategy, req, res, props) || cfg.titleStrategy || 'server');
    const status = resolveStatusCode(options.status, 200);
    const resolvedTitle = await resolveMaybe(
      options.title,
      liveView?.title || title || safeTitleFromComponent(Component, componentName),
      req,
      res,
      props,
    );
    const head = await resolveMaybe(options.head, '', req, res, props);
    const rawRegions = await resolveMaybe(options.regions, cfg.regions, req, res, props);
    const regions = uniqueList([
      ...toList(rawRegions),
      ...toList(liveView?.sdspaRegions || []),
    ]);
    const routePageModules = await resolveMaybe(options.pageModules, [], req, res, props);
    const pageModules = safePageModules([
      ...toList(liveView?.pageModules || []),
      ...toList(routePageModules),
    ]);
    componentHtml += renderPageModuleAssets(pageModules);

    const currentUrl = String(req?.url || req?.raw?.url || routePath || '/');
    const layoutName = typeof layout === 'string' && layout.trim() ? layout.trim() : null;

    if (sdspaMode) this.applySdspaHeaders(res, {
      target,
      morph,
      preserveScroll,
      titleStrategy,
      title: resolvedTitle,
      regions,
      pageModules,
      layout: layoutName,
      layoutTarget,
    });

    if (layout === false || layout === null || layout === undefined || layout === '') {
      return send(res, status, componentHtml);
    }

    if (sdspaMode && isSpaRequest && layoutOnSpa === false) {
      return send(res, status, componentHtml);
    }

    const page = {
      type: 'live',
      mode,
      url: currentUrl,
      component: componentName,
      title: typeof resolvedTitle === 'string' && resolvedTitle.trim() ? resolvedTitle.trim() : null,
      props: props || {},
      room,
      layout: layoutName,
      target,
      layoutTarget,
      regions,
      pageModules,
      view: liveView,
      head: typeof head === 'string' ? head : '',
      renderedAt: new Date().toISOString(),
    };

    const livePage = this.createClientConfig({
      cfg,
      page,
      componentName,
      target,
      layoutTarget,
      mode,
      sdspaMode,
      titleStrategy,
      morph,
      preserveScroll,
      scriptSrc,
      pageModules,
    });

    const sdspa = sdspaMode ? {
      enabled: true,
      target,
      layoutTarget,
      morph,
      preserveScroll,
      titleStrategy,
      layout: layoutName,
      regions,
      pageModules,
      assets: cfg.assets,
    } : {
      enabled: false,
      target,
      layoutTarget,
    };

    const data = {
      ...(isPlainObject(pageData) ? pageData : {}),
      [key || 'component']: componentHtml,
      slot: componentHtml,
      $slot: componentHtml,
      page,
      $page: page,
      livePage,
      $livePage: livePage,
      sdspa,
      $sdspa: sdspa,
      livePageConfigJson: safeJson(livePage),
      sdspaConfigJson: safeJson(sdspa),
      pageJson: safeJson(page),
      head: typeof head === 'string' ? head : '',
      request: req,
    };

    return render(res, status, layoutName, data);
  }

  applySdspaHeaders(res, meta = {}) {
    setHeader(res, 'X-RawNode-SDSPA', '1');
    setHeader(res, 'X-RawNode-SDSPA-Target', String(meta.target || '#app'));
    setHeader(res, 'X-RawNode-SDSPA-Layout-Target', String(meta.layoutTarget || '#rn-layout'));
    setHeader(res, 'X-RawNode-SDSPA-Morph', meta.morph ? '1' : '0');
    setHeader(res, 'X-RawNode-SDSPA-Preserve-Scroll', meta.preserveScroll ? '1' : '0');
    setHeader(res, 'X-RawNode-SDSPA-Title-Strategy', String(meta.titleStrategy || 'server'));
    if (typeof meta.title === 'string' && meta.title.trim()) setHeader(res, 'X-RawNode-SDSPA-Title', meta.title.trim());
    if (Array.isArray(meta.regions) && meta.regions.length) setHeader(res, 'X-RawNode-SDSPA-Regions', JSON.stringify(meta.regions));
    if (Array.isArray(meta.pageModules) && meta.pageModules.length) setHeader(res, 'X-RawNode-SDSPA-Page-Modules', JSON.stringify(meta.pageModules));
    if (meta.layout) setHeader(res, 'X-RawNode-SDSPA-Layout', String(meta.layout));
  }

  createClientConfig({ cfg, page, componentName, target, layoutTarget, mode, sdspaMode, titleStrategy, morph, preserveScroll, scriptSrc, pageModules = [] }) {
    const live = {
      debug: cfg.client.debug,
      path: cfg.client.wsPath || '',
      authMode: cfg.client.authMode || 'cookie',
      actionTimeoutMs: cfg.client.actionTimeoutMs,
      clickLockMs: cfg.client.clickLockMs,
      spa: {
        // Let rawnode-sdspa own broad link interception in SDSPA layouts.
        enabled: sdspaMode ? false : cfg.client.spaNavigation,
        selector: 'a[rawnode-link], a[rawpress-link], a[data-live-navigate]',
      },
      morph: {
        enabled: morph,
        preserveScroll,
      },
      heartbeat: {
        enabled: true,
        intervalMs: 25000,
        timeoutMs: 75000,
      },
      protocol: {
        version: 3,
        supportedVersions: [3, 2, 1],
        capabilities: [
          'browser-control-plane',
          'ownership-aware-patches',
          'reactive-local-state',
          'safe-browser-commands',
          'action-batching',
          'streaming-collections',
          'optimistic-transactions',
          'offline-reconciliation',
          'multi-tab-coordination',
          'live-forms',
          'live-uploads',
        ],
      },
      browser: cfg.browser || {},
    };

    const sdspaConfig = {
      enabled: sdspaMode,
      target,
      layoutTarget,
      morph,
      preserveScroll,
      titleStrategy,
      assets: cfg.assets,
      navigation: {
        interceptLinks: sdspaMode,
        interceptForms: sdspaMode,
      },
    };

    return {
      runtime: 'rawnode-live-page',
      version: 4,
      mode,
      component: componentName,
      target,
      layoutTarget,
      titleStrategy,
      morph,
      preserveScroll,
      page,
      pageModules: safePageModules(pageModules),
      scripts: {
        live: scriptSrc || cfg.script,
        adapter: cfg.adapterScript,
        sdspa: cfg.sdspaScript,
      },
      styles: {
        page: cfg.stylesheet,
      },
      live,
      sdspa: sdspaConfig,
    };
  }

  manifest() {
    const live = safeResolve(this.app, 'live');
    const registry = live?.registry || safeResolve(this.app, 'live.registry');
    return {
      livePages: 'rawnode-live-pages-v4',
      enabled: this.isEnabled(),
      uptimeMs: Date.now() - this.startedAt,
      settings: this.safeSettings(),
      components: typeof registry?.list === 'function' ? registry.list() : [],
      layouts: {
        page: this.settings().layout,
        sdspa: this.settings().spaLayout,
      },
    };
  }

  renderConfigJson(extra = {}) {
    return safeJson({ ...this.createClientConfig({
      cfg: this.settings(),
      page: {},
      componentName: 'unknown',
      target: this.settings().target,
      layoutTarget: this.settings().layoutTarget,
      mode: this.settings().defaultMode,
      sdspaMode: this.settings().defaultMode === 'sdspa',
      titleStrategy: this.settings().titleStrategy,
      morph: this.settings().morph,
      preserveScroll: this.settings().preserveScroll,
      scriptSrc: this.settings().script,
    }), ...extra });
  }
}

export function createLivePageRenderer(app, options = {}) {
  return new LivePageRenderer(app, options);
}

export default LivePageRenderer;

