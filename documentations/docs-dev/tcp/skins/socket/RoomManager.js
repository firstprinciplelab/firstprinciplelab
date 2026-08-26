'use strict';

// src/tcp/skins/socket/RoomManager.js
export default class RoomManager {
  constructor() {
    this.rooms = new Map();         // Map<room, Set<socket>>
    this.socketRooms = new WeakMap(); // WeakMap<socket, Set<room>>
  }

  join(socket, room) {
    if (!room) return;
    let set = this.rooms.get(room);
    if (!set) {
      set = new Set();
      this.rooms.set(room, set);
    }
    set.add(socket);

    let rooms = this.socketRooms.get(socket);
    if (!rooms) {
      rooms = new Set();
      this.socketRooms.set(socket, rooms);
    }
    rooms.add(room);
  }

  leave(socket, room) {
    if (!room) return;

    const set = this.rooms.get(room);
    if (set) {
      set.delete(socket);
      if (set.size === 0) this.rooms.delete(room);
    }

    const rooms = this.socketRooms.get(socket);
    if (rooms) rooms.delete(room);
  }

  leaveAll(socket) {
    const rooms = this.socketRooms.get(socket);
    if (!rooms) return;

    for (const room of rooms) {
      const set = this.rooms.get(room);
      if (!set) continue;
      set.delete(socket);
      if (set.size === 0) this.rooms.delete(room);
    }

    rooms.clear();
  }

  has(socket, room) {
    const set = this.rooms.get(room);
    return !!set && set.has(socket);
  }

  size(room) {
    const set = this.rooms.get(room);
    return set ? set.size : 0;
  }

  getSockets(room) {
    const set = this.rooms.get(room);
    return set ? Array.from(set) : [];
  }

  getRooms(socket) {
    const rooms = this.socketRooms.get(socket);
    return rooms ? Array.from(rooms) : [];
  }

  allRooms() {
    return Array.from(this.rooms.keys());
  }
}
