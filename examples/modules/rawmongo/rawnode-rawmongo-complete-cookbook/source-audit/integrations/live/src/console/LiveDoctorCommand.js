// src/rawnode-live/src/console/LiveDoctorCommand.js
'use strict';

export class LiveDoctorCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'live:doctor';
    this.description = 'Diagnose RawNode Live runtime configuration, transports, rooms, metrics, and components.';
  }

  async handle() {
    const live = this.app.resolve('live');
    const ws = safeResolve(this.app, 'ws');
    const tcp = safeResolve(this.app, 'tcp');
    const views = safeResolve(this.app, 'live.views');
    const result = {
      ok: true,
      health: live.health(),
      manifest: live.manifest(),
      views: {
        bound: !!views,
        health: views?.health?.() || null,
        manifest: views?.manifest?.() || null,
      },
      transports: {
        ws: !!ws,
        tcp: !!tcp,
      },
      warnings: [],
    };

    if (!result.health.secretConfigured) result.warnings.push('live.secret/live.keys is using the development fallback. Production boot will fail.');
    if (!result.transports.ws && !result.transports.tcp) result.warnings.push('No WebSocket or TCP transport is currently resolvable.');
    if (result.manifest.components.length === 0) result.warnings.push('No Live components registered.');
    if (!result.views.bound) result.warnings.push('live.views is not bound; Markdown-backed Live views are unavailable.');
    if (result.views.health && result.views.health.ok === false) result.warnings.push('RawNode Live view integration is not healthy.');

    result.ok = result.warnings.length === 0;
    return result;
  }
}

function safeResolve(app, key) {
  try { return app.resolve(key); } catch { return null; }
}
