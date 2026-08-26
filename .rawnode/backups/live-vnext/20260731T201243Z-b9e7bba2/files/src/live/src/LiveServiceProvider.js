// src/live/src/LiveServiceProvider.js
'use strict';

import path from 'node:path';
import { stat, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { LiveRuntime } from './server/LiveRuntime.js';
import { LiveProtocolRouter } from './server/LiveProtocolRouter.js';
import { SpaRenderer } from './spa/SpaRenderer.js';
import { ComponentRegistry } from './components/ComponentRegistry.js';
import { LiveMetrics } from './server/LiveMetrics.js';
import { LiveRoomPolicy } from './server/LiveRoomPolicy.js';
import { LiveStateStore } from './server/LiveStateStore.js';
import { LiveDoctorCommand } from './console/LiveDoctorCommand.js';
import { LivePageRenderer } from './pages/LivePageRenderer.js';
import { LivePageDoctorCommand } from './console/LivePageDoctorCommand.js';
import { LivePageInstallCommand } from './console/LivePageInstallCommand.js';

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key); } catch { return fallback; }
}

function cfgGet(config, key, fallback = undefined) {
  try {
    if (config && typeof config.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

function toBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const s = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enabled'].includes(s)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disabled'].includes(s)) return false;
  return fallback;
}

function toKebab(value) {
  return String(value || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[_\s]+/g, '-')
    .replace(/-+/g, '-')
    .toLowerCase();
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepGet(obj, key, fallback = undefined) {
  if (!obj || typeof key !== 'string' || !key) return fallback;
  let cursor = obj;
  for (const part of key.split('.').filter(Boolean)) {
    if (cursor == null) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}

function envString(name) {
  const value = process.env[name];
  if (value === undefined || value === null) return undefined;
  const out = String(value).trim();
  return out === '' ? undefined : out;
}

function envBool(name, fallback = undefined) {
  const value = envString(name);
  if (value === undefined) return fallback;
  return toBool(value, fallback);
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

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default class LiveServiceProvider {
  static dependencies = ['app'];
  static priority = 11;

  constructor(app) {
    this.app = app;
    this._autoRegistered = false;
  }

  register() {
    const app = this.app;

    app.singleton('live.config', () => this._liveConfig());

    app.singleton('live.registry', () => new ComponentRegistry());
    app.singleton('live.spa', () => new SpaRenderer(app));
    app.singleton('live.metrics', () => new LiveMetrics(app.resolve('live.config')?.metrics || {}));
    app.singleton('live.rooms', () => LiveRoomPolicy.fromConfig(app.resolve('live.config')?.rooms || app.resolve('live.config')?.roomPolicy || {}));
    app.singleton('live.state', () => LiveStateStore.fromApp(app, app.resolve('live.config')?.state || {}));

    app.singleton('live', () => {
      const config = safeResolve(app, 'config');
      const liveCfg = app.resolve('live.config');
      const spa = app.resolve('live.spa');
      const logger = safeResolve(app, 'logger', console) || console;

      return new LiveRuntime(app, {
        registry: app.resolve('live.registry'),
        metrics: app.resolve('live.metrics'),
        roomPolicy: app.resolve('live.rooms'),
        stateStore: app.resolve('live.state'),
        logger,
        secret: liveCfg.secret,
        keys: liveCfg.keys,
        trace: liveCfg.trace,
        defaultRoom: liveCfg.defaultRoom,
        spaTarget: liveCfg.spaTarget,
        limits: liveCfg.limits,
        navigation: liveCfg.navigation,
        actions: liveCfg.actions,
        idempotency: liveCfg.idempotency,
        onNavigate: async ({ url, cookie, target, morph, preserveScroll, titleStrategy }) => {
          const page = await spa.render(url, { cookie: cookie || '' });
          const headers = page && typeof page.headers === 'object' && page.headers ? page.headers : {};
          const h = (key) => headers[String(key).toLowerCase()];
          const statusCode = Number(page?.statusCode || 200);
          const location = h('location');

          if ([301, 302, 303, 307, 308].includes(statusCode) && location) return { redirect: String(location) };

          const isSdspa = String(h('x-rawnode-sdspa') || '') === '1';
          if (!isSdspa) return { redirect: String(page?.url || url || '/') };

          const regions = (() => {
            const value = h('x-rawnode-sdspa-regions');
            if (typeof value !== 'string' || !value.trim()) return [];
            try {
              const parsed = JSON.parse(value);
              if (Array.isArray(parsed)) return parsed.map(String).map((s) => s.trim()).filter(Boolean);
            } catch {}
            return value.split(',').map((s) => s.trim()).filter(Boolean);
          })();

          return {
            target: typeof h('x-rawnode-sdspa-target') === 'string' ? h('x-rawnode-sdspa-target') : (target || '#app'),
            html: String(page?.html || ''),
            title: typeof h('x-rawnode-sdspa-title') === 'string' ? h('x-rawnode-sdspa-title') : (page?.title ? String(page.title) : null),
            titleStrategy: typeof h('x-rawnode-sdspa-title-strategy') === 'string' ? h('x-rawnode-sdspa-title-strategy') : (titleStrategy || null),
            morph: h('x-rawnode-sdspa-morph') === '1' ? true : h('x-rawnode-sdspa-morph') === '0' ? false : (typeof morph === 'boolean' ? morph : null),
            preserveScroll: h('x-rawnode-sdspa-preserve-scroll') === '1' ? true : h('x-rawnode-sdspa-preserve-scroll') === '0' ? false : (typeof preserveScroll === 'boolean' ? preserveScroll : null),
            layout: typeof h('x-rawnode-sdspa-layout') === 'string' ? h('x-rawnode-sdspa-layout') : null,
            regions,
            url: page?.url || url,
            statusCode,
            headers,
          };
        },
      });
    });

    app.singleton('live.router', () => new LiveProtocolRouter(app.resolve('live'), { logger: safeResolve(app, 'logger', console) || console }));

    app.singleton('live.pages', () => {
      const liveCfg = app.resolve('live.config');
      return new LivePageRenderer(app, liveCfg.pages || {});
    });
    app.singleton('live.pageRenderer', () => app.resolve('live.pages'));

    app.singleton('command.live.doctor', () => new LiveDoctorCommand(app));
    app.singleton('command.live.pages.doctor', () => new LivePageDoctorCommand(app));
    app.singleton('command.live.pages.install', () => new LivePageInstallCommand(app));

    try { app.tag?.('command.live.pages.doctor', 'console.command'); } catch {}
    try { app.tag?.('command.live.pages.install', 'console.command'); } catch {}

    if (typeof app.live !== 'function') app.live = () => app.resolve('live');
    if (typeof app.livePages !== 'function') app.livePages = () => app.resolve('live.pages');
    if (typeof app.livePage !== 'function') app.livePage = () => app.resolve('live.pages');
  }

  async boot() {
    const app = this.app;
    const logger = safeResolve(app, 'logger', console) || console;

    if (!this._autoRegistered) {
      this._autoRegistered = true;
      await this._autoRegisterComponents(logger);
    }

    const router = app.resolve('live.router');

    const ws = safeResolve(app, 'ws');
    if (ws) router.attachWs(ws);

    const tcp = safeResolve(app, 'tcp');
    if (tcp) router.attachTcp(tcp);

    safeResolve(app, 'events')?.dispatch?.('live:ready', app.resolve('live').health());
  }

  async teardown() {
    try { await this.app.resolve('live.state')?.close?.(); } catch {}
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
      routes: isPlainObject(liveCfg.routes) ? liveCfg.routes : {},
      pages: this._livePagesConfig(liveCfg),
    };
  }

  _livePagesConfig(liveCfg = {}) {
    const pageCfg = isPlainObject(liveCfg.pages) ? liveCfg.pages : {};
    const env = (name, fallback = undefined) => {
      const value = envString(name);
      return value === undefined ? fallback : value;
    };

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
        wsPath: env('LIVE_CLIENT_WS_PATH', deepGet(pageCfg, 'client.wsPath', '')),
        authMode: env('LIVE_CLIENT_AUTH_MODE', deepGet(pageCfg, 'client.authMode', 'cookie')),
        spaNavigation: envBool('LIVE_CLIENT_SPA_NAVIGATION', deepGet(pageCfg, 'client.spaNavigation', true)),
        actionTimeoutMs: envInt('LIVE_CLIENT_ACTION_TIMEOUT_MS', deepGet(pageCfg, 'client.actionTimeoutMs', 15_000)),
        clickLockMs: envInt('LIVE_CLIENT_CLICK_LOCK_MS', deepGet(pageCfg, 'client.clickLockMs', 300)),
      },
    };
  }

  async _autoRegisterComponents(logger) {
    const app = this.app;
    const config = safeResolve(app, 'config');
    const liveCfg = cfgGet(config, 'live.components', {}) || {};

    let paths = liveCfg.paths;
    if (typeof paths === 'string' && paths.trim()) paths = [paths.trim()];
    if (!Array.isArray(paths)) paths = ['app/Http/Live', 'app/Live'];

    const enabledCfg = liveCfg.autoRegister;
    let enabled = toBool(enabledCfg, false);
    const recursive = toBool(liveCfg.recursive, true);
    const aliases = toBool(liveCfg.aliases, true);
    const naming = typeof liveCfg.naming === 'string' && liveCfg.naming ? liveCfg.naming : 'kebab';
    const ignore = liveCfg.ignore instanceof RegExp ? liveCfg.ignore : /(^_|\.test\.js$|\.spec\.js$)/i;
    const root = app.rootPath || process.cwd();

    const existsDir = async (abs) => {
      try { return (await stat(abs)).isDirectory(); } catch { return false; }
    };

    if (enabledCfg === undefined) {
      for (const rel of paths) {
        const abs = path.isAbsolute(rel) ? rel : path.join(root, rel);
        if (await existsDir(abs)) { enabled = true; break; }
      }
    }

    if (!enabled) return;

    const registry = app.resolve('live.registry');
    let discovered = 0;

    for (const rel of paths) {
      const baseAbs = path.isAbsolute(rel) ? rel : path.join(root, rel);
      if (!(await existsDir(baseAbs))) continue;
      const stack = [baseAbs];

      while (stack.length) {
        const cur = stack.pop();
        let entries = [];
        try { entries = await readdir(cur, { withFileTypes: true }); }
        catch (error) { logger?.warn?.(`[Live] readdir failed: ${cur} :: ${error?.message || error}`); continue; }

        for (const ent of entries) {
          if (ignore.test(ent.name)) continue;
          const full = path.join(cur, ent.name);
          if (ent.isDirectory()) { if (recursive) stack.push(full); continue; }
          if (!ent.isFile() || !/\.(mjs|js)$/i.test(ent.name)) continue;

          const relFile = path.relative(baseAbs, full).replace(/\.(mjs|js)$/i, '');
          const parts = relFile.split(path.sep).filter(Boolean);
          if (!parts.length) continue;
          const baseName = parts.at(-1);

          let mod;
          try { mod = await import(pathToFileURL(full).href); }
          catch (error) { logger?.warn?.(`[Live] component import failed: ${full} :: ${error?.message || error}`); continue; }

          const Component = typeof mod?.default === 'function' ? mod.default : typeof mod?.[baseName] === 'function' ? mod[baseName] : null;
          if (!Component) continue;

          const rawKey = parts.join('.');
          const key = naming === 'kebab' ? parts.map(toKebab).join('.') : rawKey;
          registry.register(key, Component);
          discovered++;

          if (aliases) {
            if (rawKey !== key) registry.register(rawKey, Component);
            if (parts.length === 1) {
              const alias = toKebab(baseName);
              if (alias && alias !== key) registry.register(alias, Component);
            }
          }
        }
      }
    }

    logger?.info?.(`[Live] auto-registered ${discovered} components`);
  }
}