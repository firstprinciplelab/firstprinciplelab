'use strict';

// src/view/ViewServiceProvider.js

import { RawView, ViewManifest } from './index.js';
import { normalizeViewConfiguration } from './configuration/ViewConfiguration.js';
import { registerViewCommands } from './console/ViewCommands.js';
import { registerUniversalViewCommands } from './universal/console/UniversalViewCommands.js';
import {
  ImportMapManager,
  ImportMapConfigurationError,
  registerImportMapCommands,
} from './importmap/index.js';

import { installViewStudio } from './studio/index.js';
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
    this.viewConfiguration = null;
  }

  register() {
    const app = this.app;
    const config = safeResolve(app, 'config');
    const viewConfig = safeGet(config, 'view', {}) || {};
    const importMapConfig = safeGet(config, 'importmap', {}) || {};
    const logger = safeResolve(app, 'logger', console);
    const events = safeResolve(app, 'events');
    this.viewConfiguration = normalizeViewConfiguration({
      ...viewConfig,
      root: viewConfig.root || process.env.VIEW_ROOT || 'resources/views',
    });
    const normalizedViewConfig = this.viewConfiguration.toJSON();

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
        ...normalizedViewConfig,
        app,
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

    if (!safeHas(app, 'view.configuration')) app.singleton('view.configuration', () => this.viewConfiguration);
    if (!safeHas(app, 'view.runtime')) app.singleton('view.runtime', () => app.resolve('view').runtime);
    if (!safeHas(app, 'view.security')) app.singleton('view.security', () => app.resolve('view').security);
    if (!safeHas(app, 'view.cache')) app.singleton('view.cache', () => app.resolve('view').cacheManager);
    if (!safeHas(app, 'view.health')) app.singleton('view.health', () => ({ snapshot: () => app.resolve('view').health() }));
    if (!safeHas(app, 'view.universal')) app.singleton('view.universal', () => app.resolve('view').universalView);
    if (!safeHas(app, 'universal.view')) app.singleton('universal.view', () => app.resolve('view').universalView);

    if (typeof app.view !== 'function') app.view = () => app.resolve('view');
    if (typeof app.universalView !== 'function') app.universalView = (name = null) => name == null ? app.resolve('view.universal') : app.resolve('view').universal(name);
    if (typeof app.importmap !== 'function') app.importmap = () => app.resolve('view.importmap');

    registerViewCommands(app);
    registerUniversalViewCommands(app);
    registerImportMapCommands(app);
  
    // <rawnode-view-studio:register>
    this.viewStudio = installViewStudio(
      this.app,
      {
        provider: this,
      },
    );
    // </rawnode-view-studio:register>
}

  async boot() {
    const app = this.app;
    const config = safeResolve(app, 'config');
    const rawViewConfig = safeGet(config, 'view', {}) || {};
    const viewConfiguration = this.viewConfiguration || normalizeViewConfiguration({
      ...rawViewConfig,
      root: rawViewConfig.root || process.env.VIEW_ROOT || 'resources/views',
    });
    const viewConfig = viewConfiguration.toJSON();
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
        const manifest = await ViewManifest.fromFile(viewConfig.manifest.path, {
          root: view.root,
          verification: viewConfig.manifest,
        });
        const verification = await manifest.verify({
          throwOnError: viewConfig.manifest.required || viewConfig.manifest.strictCompatibility,
        });
        if (!verification.ok) throw Object.assign(new Error('RawNode View manifest verification failed.'), { code: 'VIEW_MANIFEST_VERIFICATION_FAILED', verification });
        view.useManifest(manifest);
      } catch (error) {
        const failClosed = viewConfig.manifest.required || viewConfig.manifest.allowLazyFallback === false;
        logger?.[failClosed ? 'error' : 'warn']?.('[rawnode-view] manifest unavailable or invalid', {
          path: viewConfig.manifest.path,
          error: error?.message || String(error),
          code: error?.code || null,
          fallback: !failClosed,
        });
        if (failClosed) throw error;
      }
    } else if (viewConfig.manifest?.required) {
      throw Object.assign(new Error('RawNode View manifest is required by the active compatibility profile.'), {
        code: 'VIEW_MANIFEST_REQUIRED',
      });
    }

    if (viewConfig.universal?.enabled && viewConfig.universal?.manifest?.enabled !== false) {
      try {
        await view.loadUniversalManifest(viewConfig.universal.manifest?.path || 'storage/framework/views/universal-manifest.json', {
          verifyIntegrity: viewConfig.universal.manifest?.verifyIntegrity !== false,
          verifyArtifacts: viewConfig.universal.manifest?.verifyArtifacts === true,
          enforceRoot: viewConfig.universal.manifest?.enforceRoot !== false,
        });
      } catch (error) {
        const required = viewConfig.universal.manifest?.required === true;
        logger?.[required ? 'error' : 'warn']?.('[rawnode-view] universal manifest unavailable or invalid', {
          error: error?.message || String(error),
          code: error?.code || null,
          required,
        });
        if (required) throw error;
      }
    }

    safeResolve(app, 'events')?.dispatch?.('view:ready', {
      root: view.root,
      profile: view.profile?.name || viewConfig.profile,
      compiler: view.compiler,
      hydrate: view.hydrate,
      manifest: view.manifest?.snapshot?.() || null,
      runtime: view.runtime?.snapshot?.() || null,
      universal: view.universalView?.snapshot?.() || null,
      importmap: this.importmaps.snapshot({ includeMap: false }),
    });
  
    // <rawnode-view-studio:boot>
    await this.viewStudio?.boot?.();
    // </rawnode-view-studio:boot>
}

  async teardown() {
    try { await this.app.resolve('view')?.close?.(); } catch {}
    try { this.importmaps?.close?.(); } catch {}
    this.importmaps = null;
    this.viewConfiguration = null;
  }
}

export default ViewServiceProvider;
