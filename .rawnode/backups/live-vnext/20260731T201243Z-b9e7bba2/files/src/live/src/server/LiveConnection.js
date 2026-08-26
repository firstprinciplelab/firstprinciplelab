// src/live/src/server/LiveConnection.js
'use strict';

export class LiveConnection {
  constructor({ transport, socket, logger = console }) {
    this.transport = transport;
    this.socket = socket;
    this.logger = logger;
    this.meta = Object.create(null);
  }

  id() {
    return this.socket?.id ?? this.socket?.socket?.remoteAddress ?? null;
  }

  join(room) {
    if (this.socket?.join) return this.socket.join(room);
    return false;
  }

  leave(room) {
    if (this.socket?.leave) return this.socket.leave(room);
    return false;
  }

  send(event, data) {
    if (!event) return false;
    const ev = String(event);
    const packet = JSON.stringify([ev, data]);

    if (typeof this.socket?.rawSend === 'function') {
      try {
        const result = this.socket.rawSend(packet);
        if (result !== false) return true;
      } catch (error) { this.logger?.error?.('[rawnode-live] rawSend failed:', error); }
    }

    if (typeof this.socket?.send === 'function') {
      try {
        if (this.socket.send.length >= 2) this.socket.send(ev, data);
        else this.socket.send(packet);
        return true;
      } catch (error) { this.logger?.error?.('[rawnode-live] send failed:', error); }
    }

    if (typeof this.socket?.emit === 'function') {
      try {
        this.socket.emit(ev, data);
        return true;
      } catch (error) { this.logger?.error?.('[rawnode-live] emit failed:', error); }
    }

    return false;
  }

  close(code = 1000, reason = 'normal') {
    try {
      if (typeof this.socket?.close === 'function') return this.socket.close(code, reason);
      if (typeof this.socket?.disconnect === 'function') return this.socket.disconnect(true);
      if (typeof this.socket?.end === 'function') return this.socket.end();
    } catch {}
    return false;
  }
}
