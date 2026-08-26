'use strict';

function has(app, key) { try { return !!(app?.has?.(key) || app?.container?.has?.(key)); } catch { return false; } }
function resolve(app, key, fallback = null) { try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; } }

export class AccessDoctorCommand {
  constructor(app) { this.app = app; this.signature = 'access:doctor'; this.description = 'Diagnose RawNode Access configuration, schema, cache, and bindings.'; }
  async handle({ prometheus = false } = {}) {
    const access = resolve(this.app, 'access');
    const metrics = resolve(this.app, 'access.metrics');
    const result = {
      ok: !!access,
      services: {
        access: has(this.app, 'access'),
        auth: has(this.app, 'auth'),
        gate: has(this.app, 'gate'),
        db: !!(resolve(this.app, 'db') || resolve(this.app, 'database') || resolve(this.app, 'rawmongo')),
        cache: has(this.app, 'cache'),
        events: has(this.app, 'events'),
      },
      config: resolve(this.app, 'access.config'),
      metrics: metrics?.snapshot?.() || {},
    };
    console.log(prometheus && metrics?.prometheus ? metrics.prometheus() : JSON.stringify(result, null, 2));
    return result.ok ? 0 : 1;
  }
}

export default AccessDoctorCommand;
