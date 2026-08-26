'use strict';
// src/routes/console/RouteDoctorCommand.js
export class RouteDoctorCommand {
  constructor(app) { this.app = app; this.signature = 'route:doctor {--json}'; this.description = 'Inspect RawNode protocol route loading, runtime attachment, names, and production safety.'; }
  async handle() { const manager = this.app?.resolve?.('routes.manager') || this.app?.resolve?.('routes'); return manager?.doctor?.() || { ok: false, diagnostics: [{ level: 'error', code: 'ROUTE_MANAGER_MISSING', message: 'Route manager is unavailable.' }] }; }
}
export default RouteDoctorCommand;


