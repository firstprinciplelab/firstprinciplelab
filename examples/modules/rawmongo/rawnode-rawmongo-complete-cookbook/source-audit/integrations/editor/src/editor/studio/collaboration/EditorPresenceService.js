'use strict';

export class EditorPresenceService {
  constructor(options = {}) { this.bridgeResolver = options.bridgeResolver || (() => null); }
  bridge() { return this.bridgeResolver?.() || null; }
  room(documentId, context = {}) { return this.bridge()?.room?.(documentId, context) || null; }
  members(documentId, context = {}) {
    const bridge = this.bridge();
    const room = bridge?.room?.(documentId, context);
    if (!room || !bridge?.registry?.members) return [];
    return bridge.registry.members(room).map((entry) => ({ connectionId: entry.id, actorId: entry.context?.actorId || null, tenantId: entry.context?.tenantId || null, workspaceId: entry.context?.workspaceId || null, connectedAt: entry.connectedAt, rooms: entry.rooms?.size || 0 }));
  }
  snapshot(documentId = null, context = {}) { const bridge = this.bridge(); return documentId ? { room: this.room(documentId, context), members: this.members(documentId, context) } : (bridge?.snapshot?.() || { attached: false, connections: 0, rooms: {} }); }
}
export default EditorPresenceService;
