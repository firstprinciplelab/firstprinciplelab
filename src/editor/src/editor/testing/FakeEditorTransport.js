'use strict';

import { EventEmitter } from 'node:events';

class FakeRoomBroadcaster {
  constructor(server, room) {
    this.server = server;
    this.room = String(room);
  }

  emit(event, payload) {
    this.server.broadcasts.push({ room: this.room, event, payload });
    for (const socket of this.server.sockets) {
      if (socket.rooms.has(this.room)) socket.emit(event, payload);
    }
    return true;
  }
}

function listeners(map, event) {
  const list = map.get(String(event));
  return list ? list.slice() : [];
}

export class FakeEditorSocket {
  constructor(options = {}) {
    this.id = String(options.id || `socket-${Date.now()}`);
    this.user = options.user || null;
    this.auth = options.auth || null;
    this.tenant = options.tenant || null;
    this.workspace = options.workspace || null;
    this.request = options.request || null;
    this.handshake = options.handshake || Object.create(null);
    this.rooms = new Set();
    this.sent = [];
    this.connected = true;
    this.bufferedAmount = 0;
    this._serverHandlers = new Map();
    this._clientHandlers = new Map();
  }

  on(event, listener) {
    const key = String(event);
    const list = this._serverHandlers.get(key) || [];
    list.push(listener);
    this._serverHandlers.set(key, list);
    return this;
  }

  once(event, listener) {
    const wrapped = (...args) => {
      this.off(event, wrapped);
      return listener(...args);
    };
    return this.on(event, wrapped);
  }

  off(event, listener) {
    const key = String(event);
    const list = this._serverHandlers.get(key) || [];
    this._serverHandlers.set(key, list.filter((item) => item !== listener));
    return this;
  }

  removeListener(event, listener) {
    return this.off(event, listener);
  }

  clientOn(event, listener) {
    const key = String(event);
    const list = this._clientHandlers.get(key) || [];
    list.push(listener);
    this._clientHandlers.set(key, list);
    return () => this.clientOff(key, listener);
  }

  clientOff(event, listener) {
    const key = String(event);
    const list = this._clientHandlers.get(key) || [];
    this._clientHandlers.set(key, list.filter((item) => item !== listener));
  }

  /** Server-to-client emission, matching Socket.IO server Socket semantics. */
  emit(event, payload) {
    this.sent.push({ event: String(event), payload });
    for (const listener of listeners(this._clientHandlers, event)) listener(payload);
    return true;
  }

  /** Client-to-server emission used by tests. */
  async receive(event, payload) {
    const results = [];
    for (const listener of listeners(this._serverHandlers, event)) results.push(await listener(payload));
    return results;
  }

  join(room) {
    this.rooms.add(String(room));
    return this;
  }

  leave(room) {
    this.rooms.delete(String(room));
    return this;
  }

  send(packet) {
    this.sent.push({ event: 'message', payload: packet });
    for (const listener of listeners(this._clientHandlers, 'message')) listener(packet);
    return true;
  }

  async disconnect(reason = 'test') {
    if (!this.connected) return;
    this.connected = false;
    await this.receive('disconnect', reason);
    await this.receive('close', reason);
    this.removeAllListeners();
  }

  close(_code = 1000, reason = 'closed') {
    return this.disconnect(reason);
  }

  removeAllListeners() {
    this._serverHandlers.clear();
    this._clientHandlers.clear();
  }
}

export class FakeEditorTransport extends EventEmitter {
  constructor() {
    super();
    this.sockets = new Set();
    this.broadcasts = [];
    this.closed = false;
  }

  connect(options = {}) {
    if (this.closed) throw new Error('FakeEditorTransport is closed.');
    const socket = options instanceof FakeEditorSocket ? options : new FakeEditorSocket(options);
    this.sockets.add(socket);
    socket.once('disconnect', () => this.sockets.delete(socket));
    super.emit('connection', socket);
    return socket;
  }

  to(room) {
    return new FakeRoomBroadcaster(this, room);
  }

  in(room) {
    return this.to(room);
  }

  close() {
    this.closed = true;
    for (const socket of this.sockets) void socket.disconnect('server close');
    this.sockets.clear();
    this.removeAllListeners();
  }
}
