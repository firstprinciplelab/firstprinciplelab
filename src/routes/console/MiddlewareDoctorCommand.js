'use strict';

export class MiddlewareDoctorCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'middleware:doctor {--json}';
    this.description = 'Diagnose RawNode middleware aliases, group compilation, provider ownership, and required bindings.';
  }

  async handle() {
    const registry = resolve(this.app, 'middleware.registry');
    if (!registry) {
      return {
        ok: false,
        diagnostics: [{ level: 'error', code: 'MIDDLEWARE_REGISTRY_MISSING', message: 'Middleware registry is unavailable.' }],
      };
    }
    const container = this.app?.container || this.app;
    return registry.doctor({
      hasBinding(key) {
        try { return !!(container?.has?.(key) || container?.bound?.(key)); }
        catch { return false; }
      },
    });
  }
}

function resolve(app, key) {
  try { return app?.resolve?.(key) || app?.container?.resolve?.(key) || null; }
  catch { return null; }
}

export default MiddlewareDoctorCommand;
