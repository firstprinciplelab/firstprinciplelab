'use strict';
export default class ChatDoctorCommand {
  constructor(app) { this.app = app; this.signature = 'chat:doctor {--json}'; this.description = 'Inspect RawNode Chat protocol, storage, delivery, presence, security and SLO readiness.'; }
  async handle() {
    const health = resolve(this.app, 'chat.health')?.() || { ok: false, ready: false };
    const diagnostics = resolve(this.app, 'chat.diagnostics')?.() || null;
    const protocol = resolve(this.app, 'chat.protocol')?.verify?.() || null;
    const slo = resolve(this.app, 'chat.slo')?.evaluate?.({ deliveryBacklog: diagnostics?.deliveryBacklog || 0 }) || null;
    return { ok: health.ok !== false && health.ready === true && protocol?.ok !== false && slo?.ok !== false, health, protocol, slo, diagnostics, at: Date.now() };
  }
}
function resolve(app, key) { try { return app?.resolve?.(key); } catch { return null; } }
