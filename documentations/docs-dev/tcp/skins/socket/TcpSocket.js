'use strict';

// src/tcp/skins/socket/TcpSocket.js
import { EventEmitter } from 'node:events';

export default class TcpSocket extends EventEmitter {
  constructor(raw, io, ctx) {
    super();
    this.raw = raw;
    this.io = io;

    this.id = ctx?.id || `${process.pid}:${Math.random().toString(16).slice(2)}`;
    this.ip = ctx?.ip || raw.remoteAddress || 'unknown';

    this.context = ctx || null;

    this.connected = true;
    this.data = Object.create(null);

    this._ackSeq = 0;
    this._pendingAcks = new Map(); // id -> { fn, timer }
  }

  /**
   * Socket.IO-like: socket.emit() sends to the peer.
   * (Incoming events will be delivered via normal EventEmitter semantics using _emitLocal.)
   */
  emit(event, data, ack) {
    this.io._sendEvent(this, event, data, ack);
    return true;
  }

  _emitLocal(event, ...args) {
    return super.emit(event, ...args);
  }

  join(room) {
    this.io.rooms.join(this, room);
    return this;
  }

  leave(room) {
    this.io.rooms.leave(this, room);
    return this;
  }

  leaveAll() {
    this.io.rooms.leaveAll(this);
    return this;
  }

  disconnect() {
    this.io.disconnect(this);
  }

  _trackAck(fn, timeoutMs) {
    const id = (++this._ackSeq).toString(36);
    let timer = null;

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        const entry = this._pendingAcks.get(id);
        if (!entry) return;
        this._pendingAcks.delete(id);
        try { entry.fn({ error: 'ACK_TIMEOUT' }); } catch {}
      }, timeoutMs);

      // Don’t keep the process alive for ack timers
      timer.unref?.();
    }

    this._pendingAcks.set(id, { fn, timer });
    return id;
  }

  _handleAck(id, data) {
    const key = String(id);
    const entry = this._pendingAcks.get(key);
    if (!entry) return;

    this._pendingAcks.delete(key);
    if (entry.timer) clearTimeout(entry.timer);

    try { entry.fn(data); } catch {}
  }

  _clearAcks() {
    for (const [, entry] of this._pendingAcks) {
      if (entry.timer) clearTimeout(entry.timer);
    }
    this._pendingAcks.clear();
  }
}
