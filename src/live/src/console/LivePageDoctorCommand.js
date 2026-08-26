'use strict';

// src/live/src/console/LivePageDoctorCommand.js
// Diagnose Live full-page + SDSPA page support.

import path from 'node:path';
import { stat } from 'node:fs/promises';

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
  return fallback;
}

async function exists(file) {
  try { return (await stat(file)).isFile(); } catch { return false; }
}

function viewToPath(root, viewName) {
  let view = String(viewName || '').trim();
  if (!view) return null;
  if (view.endsWith('.rnv')) view = view.slice(0, -4);
  return path.join(root, 'resources', 'views', ...view.split('.')) + '.rnv';
}

export class LivePageDoctorCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'live:pages:doctor';
    this.description = 'Diagnose RawNode Live full-page and Live SDSPA layouts, assets, and route renderer.';
  }

  async handle() {
    const root = this.app?.rootPath || process.cwd();
    const livePages = safeResolve(this.app, 'live.pages');
    const live = safeResolve(this.app, 'live');
    const view = safeResolve(this.app, 'view');
    const config = safeResolve(this.app, 'config');
    const settings = livePages?.safeSettings?.() || cfgGet(config, 'live.pages', {}) || {};

    const pageLayout = settings.layout || 'layouts.live.app';
    const spaLayout = settings.spaLayout || 'layouts.live.spa';
    const pageLayoutPath = viewToPath(root, pageLayout);
    const spaLayoutPath = viewToPath(root, spaLayout);
    const adapterPath = path.join(root, 'resources', 'assets', 'js', 'rawnode-live-page.js');
    const cssPath = path.join(root, 'resources', 'assets', 'css', 'rawnode-live-page.css');

    const result = {
      ok: true,
      livePagesBound: !!livePages,
      liveRuntimeBound: !!live,
      viewBound: !!view,
      settings,
      layouts: {
        page: { view: pageLayout, file: pageLayoutPath, exists: await exists(pageLayoutPath) },
        sdspa: { view: spaLayout, file: spaLayoutPath, exists: await exists(spaLayoutPath) },
      },
      assets: {
        adapter: { file: adapterPath, exists: await exists(adapterPath) },
        stylesheet: { file: cssPath, exists: await exists(cssPath) },
      },
      warnings: [],
    };

    if (!result.livePagesBound) result.warnings.push('live.pages is not bound. Register the upgraded LiveServiceProvider.');
    if (!result.liveRuntimeBound) result.warnings.push('live runtime is not bound. Live actions will not work.');
    if (!result.viewBound) result.warnings.push('view engine is not bound. Live page layouts cannot render.');
    if (!result.layouts.page.exists) result.warnings.push(`Missing Live page layout: ${pageLayoutPath}`);
    if (!result.layouts.sdspa.exists) result.warnings.push(`Missing Live SDSPA layout: ${spaLayoutPath}`);
    if (!result.assets.adapter.exists) result.warnings.push(`Missing Live page adapter: ${adapterPath}`);
    if (!result.assets.stylesheet.exists) result.warnings.push(`Missing Live page stylesheet: ${cssPath}`);

    result.ok = result.warnings.length === 0;
    return result;
  }
}

export default LivePageDoctorCommand;
