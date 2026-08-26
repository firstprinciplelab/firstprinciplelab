// src/live/src/server/LiveConnection.js
'use strict';

import { encodeLivePacket } from '../protocol/LiveProtocol.js';

export class LiveConnection {
  constructor({ transport, socket, logger = console }) {
    this.transport = transport;
    this.socket = socket;
    this.logger = logger;
    this.meta = Object.create(null);
    this.rooms = new Set();
    this.clientSequence = 0;
    this.serverSequence = 0;
    this.closed = false;
  }

  id() {
    return this.socket?.id ?? this.socket?.sid ?? this.socket?.socket?.remoteAddress ?? null;
  }

  join(room) {
    const value = String(room || '').trim();
    if (!value) return false;
    const result = this.socket?.join ? this.socket.join(value) : false;
    this.rooms.add(value);
    return result;
  }

  leave(room) {
    const value = String(room || '').trim();
    if (!value) return false;
    const result = this.socket?.leave ? this.socket.leave(value) : false;
    this.rooms.delete(value);
    return result;
  }

  send(event, data) {
    if (!event || this.closed) return false;
    const name = String(event);
    const packet = JSON.stringify([name, data]);
    this.serverSequence++;

    if (typeof this.socket?.rawSend === 'function') {
      try {
        const result = this.socket.rawSend(packet);
        if (result !== false) return true;
      } catch (error) { this.logger?.error?.('[rawnode-live] rawSend failed:', error); }
    }

    if (typeof this.socket?.send === 'function') {
      try {
        if (this.socket.send.length >= 2) this.socket.send(name, data);
        else this.socket.send(packet);
        return true;
      } catch (error) { this.logger?.error?.('[rawnode-live] send failed:', error); }
    }

    if (typeof this.socket?.emit === 'function') {
      try {
        this.socket.emit(name, data);
        return true;
      } catch (error) { this.logger?.error?.('[rawnode-live] emit failed:', error); }
    }

    return false;
  }

  sendEnvelope(type, payload = null, meta = {}) {
    const packet = encodeLivePacket(type, payload, {
      protocolVersion: this.meta.protocolVersion || 3,
      sequence: ++this.serverSequence,
      connectionId: this.id(),
      ...meta,
    });
    return this.send('live:packet', packet);
  }

  close(code = 1000, reason = 'normal') {
    if (this.closed) return false;
    this.closed = true;
    try {
      if (typeof this.socket?.close === 'function') return this.socket.close(code, reason);
      if (typeof this.socket?.disconnect === 'function') return this.socket.disconnect(true);
      if (typeof this.socket?.end === 'function') return this.socket.end();
    } catch {}
    return false;
  }

  snapshot() {
    return Object.freeze({
      id: this.id(),
      transport: this.transport,
      closed: this.closed,
      rooms: Object.freeze(Array.from(this.rooms).sort()),
      protocolVersion: this.meta.protocolVersion || 1,
      capabilities: Object.freeze(Array.from(this.meta.capabilities || []).sort()),
      clientSequence: this.clientSequence,
      serverSequence: this.serverSequence,
    });
  }
}
