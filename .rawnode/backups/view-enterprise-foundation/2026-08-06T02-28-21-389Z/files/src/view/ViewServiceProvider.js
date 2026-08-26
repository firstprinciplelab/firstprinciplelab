'use strict';

// src/view/ViewServiceProvider.js

import { RawView, ViewManifest } from './index.js';
import { registerViewCommands } from './console/ViewCommands.js';
import {
  ImportMapManager,
  ImportMapConfigurationError,
  registerImportMapCommands,
} from './importmap/index.js';

function safeGet(config, key, fallback = undefined) {
  try {
    if (config && typeof config.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

function safeResolve(app, key, fallback = null) {
  try {
    const value = app?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function safeHas(app, key) {
  try { return app?.has?.(key) === true || app?.container?.has?.(key) === true; }
  catch { return false; }
}

function currentNonce(app) {
  const request = safeResolve(app, 'request');
  const response = safeResolve(app, 'response');
  return request?.cspNonce
    || request?.raw?.cspNonce
    || response?.locals?.cspNonce
    || response?.raw?.locals?.cspNonce
    || '';
}

function trusted(view, html, meta = null) {
  if (!html) return '';
  return typeof view?.security?.trusted === 'function'
    ? view.security.trusted(html, meta)
    : html;
}

export class ViewServiceProvider {
  static priority = 15;
  static dependencies = ['app'];

  constructor(app) {
    this.app = app;
    this.importmaps = null;
  }

  register() {
    const app = this.app;
    const config = safeResolve(app, 'config');
    const viewConfig = safeGet(config, 'view', {}) || {};
    const importMapConfig = safeGet(config, 'importmap', {}) || {};
    const logger = safeResolve(app, 'logger', console);
    const events = safeResolve(app, 'events');

    try {
      this.importmaps = new ImportMapManager(importMapConfig, {
        logger,
        events,
        profile: importMapConfig.profile,
        baseUrl: importMapConfig.baseUrl,
      });
    } catch (error) {
      const failFast = importMapConfig?.diagnostics?.failFast === true
        || process.env.NODE_ENV === 'production';
      logger?.error?.('[rawnode-view] import map configuration failed', {
        error: error?.message || String(error),
        code: error?.code || null,
      });
      if (failFast) throw error;
      this.importmaps = new ImportMapManager({ enabled: false, imports: {} });
    }

    if (!safeHas(app, 'view.importmap')) app.singleton('view.importmap', () => this.importmaps);
    if (!safeHas(app, 'importmap.manager')) app.singleton('importmap.manager', () => this.importmaps);

    app.singleton('view', () => {
      const view = new RawView({
        app,
        root: viewConfig.root || process.env.VIEW_ROOT || 'resources/views',
        compiler: viewConfig.compiler || process.env.RAWNODE_VIEW_COMPILER || 'ir',
        hydrate: viewConfig.hydrate ?? false,
        watch: viewConfig.watch ?? process.env.NODE_ENV !== 'production',
        cache: viewConfig.cache || { maxItems: 5000 },
        namespaces: viewConfig.namespaces || {},
        themes: viewConfig.themes || {},
        tenants: viewConfig.tenants || {},
        security: viewConfig.security || {},
        observability: viewConfig.observability || {},
        markdown: viewConfig.markdown || {},
        events,
        logger,
      });

      view.importmap = this.importmaps;

      const importmap = (...args) => {
        let state = null;
        if (args.length && ImportMapManager.isRenderState(args[args.length - 1])) state = args.pop();
        const map = args[0] ?? null;
        const options = args[1] && typeof args[1] === 'object' ? args[1] : {};
        const html = this.importmaps.render(map, {
          ...options,
          nonce: options.nonce ?? currentNonce(app),
          state: state || options.state || options.renderState || null,
        });
        return trusted(view, html, { type: 'importmap' });
      };

      const importmapPreload = (specifiers = null, options = {}, state = null) => {
        if (ImportMapManager.isRenderState(options)) {
          state = options;
          options = {};
        }
        return trusted(view, this.importmaps.renderPreloads(specifiers, {
          ...options,
          state: state || options.state || options.renderState || null,
        }), { type: 'modulepreload' });
      };

      view.helper({
        importmap,
        import_map: importmap,
        importmap_json: (options = {}) => this.importmaps.toJSON(options),
        importmap_resolve: (specifier, parentUrl = null, fallback = '') => (
          this.importmaps.resolve(specifier, parentUrl) ?? fallback
        ),
        importmap_has: (specifier, parentUrl = null) => this.importmaps.has(specifier, parentUrl),
        importmap_preload: importmapPreload,
        modulepreload: importmapPreload,
        importmap_snapshot: (includeMap = false) => this.importmaps.snapshot({ includeMap: includeMap === true }),
        importmap_doctor: (options = {}) => this.importmaps.doctor(options),
      });

      view.directives({
        importmap: (args) => {
          const value = String(args || '').trim();
          return value
            ? `_out += data.importmap(${value}, data.$sys);`
            : `_out += data.importmap(null, data.$sys);`;
        },
        importMap: (args) => {
          const value = String(args || '').trim();
          return value
            ? `_out += data.importmap(${value}, data.$sys);`
            : `_out += data.importmap(null, data.$sys);`;
        },
        importmapPreload: (args) => {
          const value = String(args || '').trim();
          return value
            ? `_out += data.importmap_preload(${value}, data.$sys);`
            : `_out += data.importmap_preload(null, data.$sys);`;
        },
        modulepreload: (args) => {
          const value = String(args || '').trim();
          return value
            ? `_out += data.modulepreload(${value}, data.$sys);`
            : `_out += data.modulepreload(null, data.$sys);`;
        },
      });

      return view;
    });

    if (typeof app.view !== 'function') app.view = () => app.resolve('view');
    if (typeof app.importmap !== 'function') app.importmap = () => app.resolve('view.importmap');

    registerViewCommands(app);
    registerImportMapCommands(app);
  }

  async boot() {
    const app = this.app;
    const config = safeResolve(app, 'config');
    const viewConfig = safeGet(config, 'view', {}) || {};
    const importMapConfig = safeGet(config, 'importmap', {}) || {};
    const view = app.resolve('view');
    const logger = safeResolve(app, 'logger', console);

    const report = this.importmaps.doctor({
      require: importMapConfig?.diagnostics?.require || [],
    });

    if (!report.ok && importMapConfig?.diagnostics?.failFast !== false) {
      throw new ImportMapConfigurationError('RawNode browser import map failed validation.', {
        code: 'IMPORTMAP_DOCTOR_FAILED',
        details: { issues: report.issues },
      });
    }

    if (viewConfig.manifest?.enabled && viewConfig.manifest?.path) {
      try {
        view.useManifest(await ViewManifest.fromFile(viewConfig.manifest.path));
      } catch (error) {
        logger?.warn?.('[rawnode-view] manifest unavailable; falling back to lazy compilation', {
          path: viewConfig.manifest.path,
          error: error?.message || String(error),
        });
      }
    }

    safeResolve(app, 'events')?.dispatch?.('view:ready', {
      root: view.root,
      compiler: view.compiler,
      hydrate: view.hydrate,
      manifest: !!view.manifest,
      importmap: this.importmaps.snapshot({ includeMap: false }),
    });
  }

  async teardown() {
    try { await this.app.resolve('view')?.close?.(); } catch {}
    try { this.importmaps?.close?.(); } catch {}
    this.importmaps = null;
  }
}

export default ViewServiceProvider;
