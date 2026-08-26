'use strict';

// src/view/console/ViewCommands.js

import { resolve } from 'node:path';
import { precompileViews } from '../manifest/precompile.js';
import { ViewManifest } from '../manifest/ViewManifest.js';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);

function arg(args, key, fallback = undefined) {
  if (!args) return fallback;
  if (typeof args.get === 'function') return args.get(key) ?? fallback;
  if (Object.prototype.hasOwnProperty.call(args, key)) return args[key];
  return fallback;
}

function bool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function csv(value, fallback = []) {
  if (value == null || value === '') return [...fallback];
  const source = Array.isArray(value) ? value : String(value).split(',');
  return [...new Set(source.map((entry) => String(entry).trim()).filter(Boolean))];
}

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; }
  catch { return fallback; }
}

function configValue(app, path, fallback = undefined) {
  const configuration = safeResolve(app, 'view.configuration');
  if (configuration?.get) {
    const value = configuration.get(path);
    if (value !== undefined) return value;
  }
  const config = safeResolve(app, 'config');
  try {
    const value = config?.get?.(`view.${path}`);
    return value === undefined ? fallback : value;
  } catch { return fallback; }
}

export class ViewClearCommand {
  static signature = 'view:clear';
  signature = ViewClearCommand.signature;
  description = 'Clear RawNode view, Markdown, dependency and manifest caches.';

  constructor(app = null) { this.app = app; }

  async handle(args = {}) {
    const view = safeResolve(this.app, 'view') || this.app?.view?.();
    const viewName = arg(args, 'view', arg(args, 'name', null));
    const count = viewName
      ? await view?.cacheManager?.forget?.(viewName)
      : await view?.cacheManager?.clear?.();
    return { ok: true, view: viewName || null, cleared: count ?? 0 };
  }
}

export class ViewWarmCommand {
  static signature = 'view:warm';
  signature = ViewWarmCommand.signature;
  description = 'Warm selected views into the active exact-identity cache.';

  constructor(app = null) { this.app = app; }

  async handle(args = {}) {
    const view = safeResolve(this.app, 'view') || this.app?.view?.();
    const views = arg(args, 'views', arg(args, '_', []));
    const list = csv(views);
    return await view?.cacheManager?.warm?.(list, {
      failFast: bool(arg(args, 'fail-fast', arg(args, 'failFast', false))),
      render: {
        tenant: arg(args, 'tenant'),
        theme: arg(args, 'theme'),
        locale: arg(args, 'locale'),
      },
    });
  }
}

export class ViewPrecompileCommand {
  static signature = 'view:precompile';
  signature = ViewPrecompileCommand.signature;
  description = 'Precompile RawNode views into verified, immutable SSR/DOM artifacts and an atomic manifest.';

  constructor(app = null) { this.app = app; }

  async handle(args = {}) {
    const root = arg(args, 'root', configValue(this.app, 'root', 'resources/views'));
    const outDir = arg(
      args,
      'out',
      arg(args, 'outDir', configValue(this.app, 'manifest.outDir', 'storage/framework/views')),
    );
    const manifestPath = arg(
      args,
      'manifest',
      configValue(this.app, 'manifest.path', `${outDir}/manifest.json`),
    );
    const compiler = arg(args, 'compiler', configValue(this.app, 'compiler', 'ir'));
    const hydrate = bool(arg(args, 'hydrate', configValue(this.app, 'hydrate', true)), true);
    const targets = csv(arg(args, 'target', arg(args, 'targets', 'ssr,dom')), ['ssr', 'dom']);
    const result = await precompileViews({
      root,
      outDir,
      manifestPath,
      compiler,
      hydrate,
      targets,
      profile: arg(args, 'profile', configValue(this.app, 'profile', 'enterprise')),
      verify: bool(arg(args, 'verify', true), true),
    });
    return { ok: result.verification?.ok !== false, ...result };
  }
}

export class ViewManifestVerifyCommand {
  static signature = 'view:manifest:verify';
  signature = ViewManifestVerifyCommand.signature;
  description = 'Verify the RawNode View manifest schema, compatibility, paths, bytes and SHA-256 artifact integrity.';

  constructor(app = null) { this.app = app; }

  async handle(args = {}) {
    const manifestPath = resolve(String(arg(
      args,
      'manifest',
      arg(args, 'path', configValue(this.app, 'manifest.path', 'storage/framework/views/manifest.json')),
    )));
    const manifest = await ViewManifest.fromFile(manifestPath, {
      root: arg(args, 'root', configValue(this.app, 'root', 'resources/views')),
      verification: {
        ...configValue(this.app, 'manifest', {}),
        verifyHashes: bool(arg(args, 'hashes', true), true),
        verifyBytes: bool(arg(args, 'bytes', true), true),
        strictCompatibility: bool(arg(args, 'strict', configValue(this.app, 'manifest.strictCompatibility', false))),
        allowV1: bool(arg(args, 'allow-v1', configValue(this.app, 'manifest.allowV1', true)), true),
      },
    });
    const report = await manifest.verify({ throwOnError: false });
    return {
      ok: report.ok,
      manifestPath,
      snapshot: manifest.snapshot(),
      report,
    };
  }
}

export class ViewDoctorCommand {
  static signature = 'view:doctor';
  signature = ViewDoctorCommand.signature;
  description = 'Inspect RawNode View compatibility, configuration, lifecycle, security, cache and manifest health.';

  constructor(app = null) { this.app = app; }

  async handle(args = {}) {
    const view = safeResolve(this.app, 'view') || this.app?.view?.();
    if (!view) return { ok: false, error: { code: 'VIEW_BINDING_MISSING', message: 'view binding not found' } };

    const health = view.health?.() || view.diagnostics?.() || null;
    let manifest = health?.manifest || null;
    if (bool(arg(args, 'verify-manifest', arg(args, 'production', false)), false)) {
      const manifestPath = configValue(this.app, 'manifest.path', null);
      if (!manifestPath) {
        manifest = { ok: false, error: { code: 'VIEW_MANIFEST_PATH_MISSING', message: 'View manifest path is not configured.' } };
      } else {
        try { manifest = await new ViewManifestVerifyCommand(this.app).handle({ manifest: manifestPath, strict: true }); }
        catch (error) {
          manifest = { ok: false, error: { code: error?.code || 'VIEW_MANIFEST_VERIFY_FAILED', message: error?.message || String(error) } };
        }
      }
    }

    const manifestRequired = configValue(this.app, 'manifest.required', false) === true;
    const ok = health?.ok !== false && (!manifestRequired || manifest?.ok !== false);
    return {
      ok,
      checkedAt: new Date().toISOString(),
      profile: view.profile?.name || configValue(this.app, 'profile', 'compat'),
      health,
      manifest,
      productionReady: ok
        && view.profile?.name !== 'compat'
        && (!manifestRequired || manifest?.ok !== false),
    };
  }
}

export function registerViewCommands(app) {
  if (!app || typeof app.singleton !== 'function') return app;
  const definitions = {
    'command.view.clear': () => new ViewClearCommand(app),
    'command.view.warm': () => new ViewWarmCommand(app),
    'command.view.precompile': () => new ViewPrecompileCommand(app),
    'command.view.manifest.verify': () => new ViewManifestVerifyCommand(app),
    'command.view.doctor': () => new ViewDoctorCommand(app),
  };
  for (const [key, factory] of Object.entries(definitions)) {
    app.singleton(key, factory);
    try { (app.container || app)?.tag?.(key, 'console.command'); } catch {}
  }
  return app;
}

export default {
  ViewClearCommand,
  ViewWarmCommand,
  ViewPrecompileCommand,
  ViewManifestVerifyCommand,
  ViewDoctorCommand,
  registerViewCommands,
};
