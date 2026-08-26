'use strict';

function argument(args, key, fallback = undefined) {
  if (!args) return fallback;
  if (typeof args.get === 'function') return args.get(key) ?? fallback;
  if (Object.prototype.hasOwnProperty.call(args, key)) return args[key];
  return fallback;
}

function resolveManager(app) {
  try {
    return app?.resolve?.('view.importmap')
      || app?.resolve?.('importmap.manager')
      || app?.importmap?.()
      || null;
  } catch {
    return null;
  }
}

export class ImportMapDoctorCommand {
  static signature = 'importmap:doctor';
  signature = ImportMapDoctorCommand.signature;
  description = 'Validate RawNode browser import-map aliases, scopes, security policy and required specifiers.';

  constructor(app = null) { this.app = app; }

  async handle(args = {}) {
    const manager = resolveManager(this.app);
    if (!manager) return { ok: false, error: 'view.importmap binding not found' };

    const configured = this.app?.resolve?.('config')?.get?.('importmap.diagnostics.require') || [];
    const required = argument(args, 'require', configured);
    return manager.doctor({
      force: argument(args, 'force', false) === true,
      require: Array.isArray(required)
        ? required
        : String(required || '').split(',').map((value) => value.trim()).filter(Boolean),
    });
  }
}

export class ImportMapListCommand {
  static signature = 'importmap:list';
  signature = ImportMapListCommand.signature;
  description = 'List the normalized browser import map without rendering HTML.';

  constructor(app = null) { this.app = app; }

  async handle(args = {}) {
    const manager = resolveManager(this.app);
    if (!manager) return { ok: false, error: 'view.importmap binding not found' };

    const includeMap = argument(args, 'map', true) !== false;
    return manager.snapshot({ includeMap });
  }
}

export class ImportMapResolveCommand {
  static signature = 'importmap:resolve {specifier}';
  signature = ImportMapResolveCommand.signature;
  description = 'Resolve a browser module specifier exactly as RawNode View will resolve it.';

  constructor(app = null) { this.app = app; }

  async handle(args = {}) {
    const manager = resolveManager(this.app);
    if (!manager) return { ok: false, error: 'view.importmap binding not found' };

    const positional = argument(args, '_', []);
    const specifier = argument(args, 'specifier', Array.isArray(positional) ? positional[0] : positional);
    const parentUrl = argument(args, 'parent', argument(args, 'parentUrl', null));

    if (!specifier) return { ok: false, error: 'specifier is required' };

    const resolved = manager.resolve(specifier, parentUrl, { throwOnMissing: false });
    return {
      ok: resolved != null,
      specifier: String(specifier),
      parentUrl: parentUrl || null,
      resolved,
    };
  }
}

export function registerImportMapCommands(app) {
  if (!app || typeof app.singleton !== 'function') return app;
  app.singleton('command.importmap.doctor', () => new ImportMapDoctorCommand(app));
  app.singleton('command.importmap.list', () => new ImportMapListCommand(app));
  app.singleton('command.importmap.resolve', () => new ImportMapResolveCommand(app));
  return app;
}

export default {
  ImportMapDoctorCommand,
  ImportMapListCommand,
  ImportMapResolveCommand,
  registerImportMapCommands,
};
