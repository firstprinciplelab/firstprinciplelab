'use strict';

// src/view/console/ViewCommands.js

import { precompileViews } from '../manifest/precompile.js';

function arg(args, key, fallback = undefined) {
  if (!args) return fallback;
  if (typeof args.get === 'function') return args.get(key) ?? fallback;
  if (Object.prototype.hasOwnProperty.call(args, key)) return args[key];
  return fallback;
}

export class ViewClearCommand {
  static signature = 'view:clear';
  signature = ViewClearCommand.signature;
  description = 'Clear RawNode view, markdown and manifest caches.';

  constructor(app = null) { this.app = app; }

  async handle(args = {}) {
    const view = this.app?.resolve?.('view') || this.app?.view?.();
    const count = await view?.cacheManager?.clear?.();
    return { ok: true, cleared: count ?? 0 };
  }
}

export class ViewWarmCommand {
  static signature = 'view:warm';
  signature = ViewWarmCommand.signature;
  description = 'Warm selected views into cache.';

  constructor(app = null) { this.app = app; }

  async handle(args = {}) {
    const view = this.app?.resolve?.('view') || this.app?.view?.();
    const views = arg(args, 'views', arg(args, '_', []));
    return await view?.cacheManager?.warm?.(Array.isArray(views) ? views : String(views).split(',').filter(Boolean));
  }
}

export class ViewPrecompileCommand {
  static signature = 'view:precompile';
  signature = ViewPrecompileCommand.signature;
  description = 'Precompile RawNode views into immutable SSR/DOM artifacts and a manifest.';

  constructor(app = null) { this.app = app; }

  async handle(args = {}) {
    const config = this.app?.resolve?.('config');
    const root = arg(args, 'root', config?.get?.('view.root') || 'resources/views');
    const outDir = arg(args, 'out', arg(args, 'outDir', config?.get?.('view.cachePath') || 'storage/framework/views'));
    const manifestPath = arg(args, 'manifest', `${outDir}/manifest.json`);
    const compiler = arg(args, 'compiler', config?.get?.('view.compiler') || 'ir');
    const hydrate = arg(args, 'hydrate', true) !== false;
    const targets = String(arg(args, 'target', arg(args, 'targets', 'ssr,dom'))).split(',').map((x) => x.trim()).filter(Boolean);
    return await precompileViews({ root, outDir, manifestPath, compiler, hydrate, targets });
  }
}

export class ViewDoctorCommand {
  static signature = 'view:doctor';
  signature = ViewDoctorCommand.signature;
  description = 'Inspect RawNode view configuration and cache health.';

  constructor(app = null) { this.app = app; }

  async handle() {
    const view = this.app?.resolve?.('view') || this.app?.view?.();
    if (!view) return { ok: false, error: 'view binding not found' };
    return {
      ok: true,
      root: view.root,
      compiler: view.compiler,
      hydrate: view.hydrate,
      resolver: view.resolver ? {
        namespaces: Array.from(view.resolver.namespaces.keys()),
        theme: view.resolver.defaultTheme,
        tenant: view.resolver.defaultTenant,
      } : null,
      cache: view.cacheManager?.snapshot?.() || null,
      metrics: view.metrics?.() || null,
    };
  }
}

export function registerViewCommands(app) {
  if (!app || typeof app.singleton !== 'function') return app;
  app.singleton('command.view.clear', () => new ViewClearCommand(app));
  app.singleton('command.view.warm', () => new ViewWarmCommand(app));
  app.singleton('command.view.precompile', () => new ViewPrecompileCommand(app));
  app.singleton('command.view.doctor', () => new ViewDoctorCommand(app));
  return app;
}

export default {
  ViewClearCommand,
  ViewWarmCommand,
  ViewPrecompileCommand,
  ViewDoctorCommand,
  registerViewCommands,
};
