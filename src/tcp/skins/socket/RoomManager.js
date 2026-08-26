'use strict';

export default class RoomManager {
  constructor(options = {}) { this.rooms = new Map(); this.socketRooms = new WeakMap(); this.maxRooms = Math.max(0, Number(options.maxRooms) || 0); this.maxRoomsPerSocket = Math.max(0, Number(options.maxRoomsPerSocket) || 0); }
  forEachSocket(room, fn) { const set = this.rooms.get(String(room)); if (!set) return 0; let count = 0; for (const socket of set) { count++; fn(socket); } return count; }
  join(socket, room) {
    const name = normalizeRoom(room); if (!name) return false;
    let owned = this.socketRooms.get(socket); if (!owned) { owned = new Set(); this.socketRooms.set(socket, owned); }
    if (owned.has(name)) return false;
    if (this.maxRoomsPerSocket > 0 && owned.size >= this.maxRoomsPerSocket) throw new Error('TCP_MAX_ROOMS_PER_SOCKET');
    if (!this.rooms.has(name) && this.maxRooms > 0 && this.rooms.size >= this.maxRooms) throw new Error('TCP_MAX_ROOMS');
    let set = this.rooms.get(name); if (!set) { set = new Set(); this.rooms.set(name, set); }
    set.add(socket); owned.add(name); return true;
  }
  leave(socket, room) { const name = normalizeRoom(room); if (!name) return false; const set = this.rooms.get(name); const removed = !!set?.delete(socket); if (set && !set.size) this.rooms.delete(name); const owned = this.socketRooms.get(socket); owned?.delete(name); return removed; }
  leaveAll(socket) { const owned = this.socketRooms.get(socket); if (!owned) return []; const rooms = Array.from(owned); for (const room of rooms) this.leave(socket, room); owned.clear(); return rooms; }
  has(socket, room) { return this.rooms.get(String(room))?.has(socket) || false; }
  size(room) { return this.rooms.get(String(room))?.size || 0; }
  getSockets(room) { return Array.from(this.rooms.get(String(room)) || []); }
  getRooms(socket) { return Array.from(this.socketRooms.get(socket) || []); }
  allRooms() { return Array.from(this.rooms.keys()); }
  clear() { this.rooms.clear(); this.socketRooms = new WeakMap(); }
  snapshot() { return { rooms: this.rooms.size, memberships: Array.from(this.rooms.values()).reduce((sum, set) => sum + set.size, 0) }; }
}
function normalizeRoom(room) { const value = String(room ?? '').trim(); if (!value || value.length > 512 || /[\x00-\x1f\x7f]/.test(value)) return null; return value; }
