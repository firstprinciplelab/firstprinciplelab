'use strict';
export class PresenceManager {
  constructor(options = {}) { this.rooms = options.rooms; this.distributed = options.distributed || null; }
  async join(socket, room, meta = {}) { this.rooms.join(socket, room); await this.distributed?.join?.(room, socket.id, meta); }
  async leave(socket, room) { this.rooms.leave(socket, room); await this.distributed?.leave?.(room, socket.id); }
  async members(room) { const local = this.rooms.getSockets(room).map((socket) => ({ connectionId: socket.id, local: true })); const remote = await this.distributed?.members?.(room) || []; return [...local, ...remote.filter((item) => !local.some((localItem) => localItem.connectionId === item.connectionId))]; }
}
export default PresenceManager;
