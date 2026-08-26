'use strict';

import { EventEmitter } from 'node:events';
import AckManager from './AckManager.js';
import BroadcastOperator from './BroadcastOperator.js';

export default class TcpSocket extends EventEmitter {
  constructor(raw, io, context) {
    super(); this.raw = raw; this.io = io; this.id = context?.id || `${process.pid}:${Math.random().toString(16).slice(2)}`; this.ip = context?.ip || raw.remoteAddress || 'unknown'; this.context = context || null; this.connected = true; this.data = Object.create(null);
    this.acks = new AckManager(this, { timeoutMs: io?.options?.ackTimeoutMs || io?.options?.protocol?.ackTimeoutMs, maxPending: io?.options?.protocol?.maxPendingAcks, unrefTimers: io?.options?.unrefTimers });
  }
  emit(event, data, ack) { this.io._sendEvent(this, event, data, ack); return true; }
  _emitLocal(event, ...args) { return super.emit(event, ...args); }
  send(event, data, ack) { return this.emit(event, data, ack); }
  notify(event, data) { return this.io._sendEventAsync(this, event, data); }
  request(event, data, options = {}) { const { id, promise } = this.acks.create(null, options); return this.io._sendPacketAsync(this, { e: event, d: data, i: id }).then(() => promise); }
  emitWithAck(event, data, options = {}) { return this.request(event, data, options); }
  timeout(ms) { return { emit: (event, data) => this.request(event, data, { timeoutMs: ms }), request: (event, data, options = {}) => this.request(event, data, { ...options, timeoutMs: ms }) }; }
  join(room) { this.io._joinRoomSync(this, room); return this; }
  async joinAsync(room) { await this.io._joinRoom(this, room); return this; }
  leave(room) { this.io._leaveRoomSync(this, room); return this; }
  async leaveAsync(room) { await this.io._leaveRoom(this, room); return this; }
  leaveAll() { for (const room of this.io.rooms.getRooms(this)) this.io._leaveRoomSync(this, room); return this; }
  to(room) { return new BroadcastOperator(this.io, { exceptSockets: [this] }).to(room); }
  except(room) { return new BroadcastOperator(this.io, { exceptSockets: [this] }).except(room); }
  disconnect(reason = 'server disconnect') { this.io.disconnect(this, reason); return this; }
  _trackAck(fn, timeoutMs) { return this.acks.create(fn, { timeoutMs }).id; }
  _handleAck(id, data) { return this.acks.resolve(id, data); }
  _clearAcks(error) { this.acks.rejectAll(error); }
  pressure() { return { acks: this.acks.snapshot(), rooms: this.io.rooms.getRooms(this).length, ingress: this._ingress?.snapshot?.() || null, writer: this._writer?.snapshot?.() || null }; }
}
