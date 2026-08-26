'use strict';
export default class ChatReconcileCommand {
  constructor(app) { this.app = app; this.signature = 'chat:reconcile {--outbox} {--rooms}'; this.description = 'Flush Chat room metadata repair and durable outbox queues.'; }
  async handle(options = {}) {
    const output = { ok: true, rooms: null, outbox: null };
    if (options.rooms !== false) output.rooms = await resolve(this.app, 'chat.consistency')?.flush?.({ force: true });
    if (options.outbox !== false) output.outbox = await resolve(this.app, 'chat.outbox.publisher')?.flush?.();
    return output;
  }
}
function resolve(app, key) { try { return app?.resolve?.(key); } catch { return null; } }
