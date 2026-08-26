'use strict';

import path from 'node:path';
import { UniversalViewManifest } from '../manifest/UniversalViewManifest.js';

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; }
  catch { return fallback; }
}
function option(options, key, fallback = undefined) {
  if (options?.[key] !== undefined) return options[key];
  const camel = key.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
  return options?.[camel] !== undefined ? options[camel] : fallback;
}
function bool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
}

class BaseUniversalViewCommand {
  constructor(app) { this.app = app; }
  manager() { return safeResolve(this.app, 'view.universal') || safeResolve(this.app, 'view')?.universalView; }
  output(value) { return value; }
}

export class UniversalViewDoctorCommand extends BaseUniversalViewCommand {
  constructor(app) { super(app); this.signature = 'view:universal:doctor {view?}'; this.description = 'Inspect Universal View runtime, capabilities, manifest, lifecycle and a selected RNV source.'; }
  async handle(viewName = null, options = {}) {
    if (viewName && typeof viewName === 'object') { options = viewName; viewName = option(options, 'view', null); }
    const manager = this.manager();
    if (!manager) return this.output({ ok: false, code: 'UNIVERSAL_VIEW_MANAGER_MISSING' });
    let analysis = null;
    let descriptor = null;
    if (viewName) {
      analysis = await manager.analyze(viewName, { refresh: bool(option(options, 'refresh'), false) });
      descriptor = (await manager.describe(viewName)).toJSON();
    }
    const snapshot = manager.snapshot();
    return this.output({
      ok: !manager.closed,
      runtime: snapshot,
      analysis,
      descriptor,
      checks: {
        serverRenderingPreserved: true,
        optInBrowserRuntime: snapshot.config.enabled,
        dynamicModulesAllowed: snapshot.config.allowDynamicModules,
        manifestRequired: snapshot.config.manifest.required,
        publicStateSecretKeyRejection: snapshot.config.state.rejectSecretLikeKeys,
      },
    });
  }
}

export class UniversalViewManifestCommand extends BaseUniversalViewCommand {
  constructor(app) { super(app); this.signature = 'view:universal:manifest'; this.description = 'Compile verified SSR/DOM artifacts and the Universal View manifest.'; }
  async handle(options = {}) {
    const manager = this.manager();
    if (!manager) throw Object.assign(new Error('Universal View manager is unavailable.'), { code: 'UNIVERSAL_VIEW_MANAGER_MISSING' });
    return this.output(await manager.precompile({
      root: option(options, 'root', manager.view.root),
      outDir: option(options, 'out', option(options, 'out-dir', 'storage/framework/views')),
      manifestPath: option(options, 'manifest', option(options, 'manifest-path', 'storage/framework/views/universal-manifest.json')),
      viewManifestPath: option(options, 'view-manifest', 'storage/framework/views/manifest.json'),
      compiler: option(options, 'compiler', manager.view.compiler),
      hydrate: bool(option(options, 'hydrate'), true),
      moduleBase: option(options, 'module-base', manager.config.moduleBase),
    }));
  }
}

export class UniversalViewManifestVerifyCommand extends BaseUniversalViewCommand {
  constructor(app) { super(app); this.signature = 'view:universal:manifest:verify {manifest?}'; this.description = 'Verify Universal View manifest identity, protocol, descriptors and browser artifacts.'; }
  async handle(manifest = null, options = {}) {
    if (manifest && typeof manifest === 'object') { options = manifest; manifest = null; }
    const manager = this.manager();
    const file = path.resolve(manifest || option(options, 'manifest', manager?.config?.manifest?.path || 'storage/framework/views/universal-manifest.json'));
    const value = await UniversalViewManifest.fromFile(file, {
      verifyIntegrity: bool(option(options, 'integrity'), true),
      verifyArtifacts: bool(option(options, 'artifacts'), false),
      enforceRoot: bool(option(options, 'enforce-root'), true),
      allowedRoots: option(options, 'allowed-roots', []),
    });
    return this.output(await value.verify({
      throwOnError: bool(option(options, 'strict'), false),
      publicRoot: option(options, 'public-root', null),
    }));
  }
}

export class UniversalViewInspectCommand extends BaseUniversalViewCommand {
  constructor(app) { super(app); this.signature = 'view:universal:inspect {view}'; this.description = 'Show static capabilities, state contract, islands, companions and artifact identity for an RNV view.'; }
  async handle(viewName, options = {}) {
    const manager = this.manager();
    const analysis = await manager.analyze(viewName, { refresh: bool(option(options, 'refresh'), false) });
    const descriptor = await manager.describe(viewName, options);
    return this.output({ ok: true, analysis, descriptor: descriptor.toJSON() });
  }
}

export function registerUniversalViewCommands(app) {
  const commands = [
    UniversalViewDoctorCommand,
    UniversalViewManifestCommand,
    UniversalViewManifestVerifyCommand,
    UniversalViewInspectCommand,
  ];
  for (const Command of commands) {
    try {
      if (typeof app?.command === 'function') app.command(Command);
      else if (typeof app?.resolve === 'function') app.resolve('console')?.register?.(Command);
    } catch {}
  }
  return commands;
}

export default registerUniversalViewCommands;
