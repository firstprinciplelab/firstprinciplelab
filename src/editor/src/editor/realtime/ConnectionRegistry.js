'use strict';

import { createEditorId } from '../core/uid.js';

export class ConnectionRegistry {
  constructor() {
    this.connections = new Map();
    this.bySocket = new WeakMap();
  }

  add(socket, context = {}) {
    const id = socket?.id ? String(socket.id) : createEditorId('conn');
    const entry = {
      id,
      socket,
      context,
      rooms: new Set(),
      documents: new Map(),
      handlers: [],
      cursorAt: new Map(),
      connectedAt: Date.now(),
    };
    this.connections.set(id, entry);
    if (socket && typeof socket === 'object') this.bySocket.set(socket, id);
    return entry;
  }

  get(socketOrId) {
    const id = typeof socketOrId === 'string' ? socketOrId : this.bySocket.get(socketOrId);
    return id ? this.connections.get(id) || null : null;
  }

  remove(socketOrId) {
    const entry = this.get(socketOrId);
    if (!entry) return null;
    this.connections.delete(entry.id);
    return entry;
  }

  join(entry, room, documentId = null) {
    const name = String(room);
    entry?.rooms.add(name);
    if (entry?.documents && documentId != null) entry.documents.set(name, String(documentId));
  }

  leave(entry, room) {
    const name = String(room);
    entry?.rooms.delete(name);
    entry?.documents?.delete(name);
  }

  has(entry, room) {
    return !!entry?.rooms.has(String(room));
  }

  members(room) {
    const name = String(room);
    return Array.from(this.connections.values()).filter((entry) => entry.rooms.has(name));
  }

  clear() {
    const entries = Array.from(this.connections.values());
    this.connections.clear();
    return entries;
  }

  snapshot() {
    const rooms = new Map();
    for (const entry of this.connections.values()) {
      for (const room of entry.rooms) rooms.set(room, (rooms.get(room) || 0) + 1);
    }
    return { connections: this.connections.size, rooms: Object.fromEntries(rooms) };
  }
}
