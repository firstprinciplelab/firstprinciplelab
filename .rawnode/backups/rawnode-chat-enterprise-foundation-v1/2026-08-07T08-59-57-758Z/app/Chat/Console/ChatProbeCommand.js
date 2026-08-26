'use strict';
export default class ChatProbeCommand {
  constructor(app) { this.app = app; this.signature = 'chat:probe {--json}'; this.description = 'Run an in-process RawNode Chat readiness and protocol probe.'; }
  async handle() {
    const doctor = resolve(this.app, 'command.chat:doctor');
    if (doctor?.handle) return await doctor.handle();
    const health = resolve(this.app, 'chat.health')?.() || null;
    return { ok: health?.ready === true, health, at: Date.now() };
  }
}
function resolve(app, key) { try { return app?.resolve?.(key); } catch { return null; } }
