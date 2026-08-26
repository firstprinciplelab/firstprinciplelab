'use strict';
export default class ChatPresenceCommand {
  constructor(app) { this.app = app; this.signature = 'chat:presence {room?} {--json}'; this.description = 'Inspect RawNode Chat local and distributed presence.'; }
  async handle(room = null) {
    const presence = resolve(this.app, 'chat.presence');
    if (room) return await presence?.globalSnapshot?.(String(room));
    return resolve(this.app, 'chat.topology')?.snapshot?.() || presence?.snapshotAll?.() || null;
  }
}
function resolve(app, key) { try { return app?.resolve?.(key); } catch { return null; } }
