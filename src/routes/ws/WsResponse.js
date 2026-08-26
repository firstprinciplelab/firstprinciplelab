'use strict';

import { ProtocolResponseAlreadySentError } from '../core/errors/RouteError.js';
import { safeError } from '../support/safe.js';

export class WsResponse {
  constructor(options = {}) {
    this.socket = options.socket;
    this.namespace = options.namespace;
    this.acknowledge = typeof options.ack === 'function' ? options.ack : null;
    this.route = options.route || null;
    this.production = options.production !== false;
    this.metrics = options.metrics || null;
    this.sent = false;
    this.acknowledged = false;
    this._rooms = new Set();
    this._exceptSender = false;
    this._broadcast = false;
  }

  ack(payload = null) {
    if (this.acknowledged) throw new ProtocolResponseAlreadySentError('WebSocket acknowledgement already sent.', { protocol: 'ws', route: this.route?.nameOrSignature });
    if (!this.acknowledge) {
      if (this.route?.ackPolicy?.mode === 'required') throw Object.assign(new Error('Required WebSocket acknowledgement channel is missing.'), { code: 'WS_ACK_REQUIRED', expose: true });
      return false;
    }
    this.acknowledged = true;
    this.sent = true;
    this.metrics?.ack?.(this.route);
    this.acknowledge(payload);
    return true;
  }

  error(error, code = null) {
    const body = error instanceof Error ? safeError(error, this.production) : { name: 'Error', code: code || 'WS_ROUTE_ERROR', message: String(error || 'WebSocket route error') };
    if (this.acknowledge && !this.acknowledged) return this.ack({ ok: false, error: body });
    this.emit('rawnode:error', { ok: false, error: body });
    return false;
  }

  to(room) { for (const value of Array.isArray(room) ? room : [room]) if (value != null) this._rooms.add(String(value)); return this; }
  exceptSender(value = true) { this._exceptSender = value !== false; return this; }
  broadcast(value = true) { this._broadcast = value !== false; return this; }

  emit(event, payload) {
    if (!this.socket || this.socket.connected === false || this.socket.readyState === 'CLOSED') return false;
    let operator = null;
    if (this._rooms.size) {
      for (const room of this._rooms) {
        if (!operator) operator = this._exceptSender || this._broadcast ? this.socket.to?.(room) : this.namespace?.to?.(room);
        else operator = operator.to?.(room) || operator;
      }
    }
    if (!operator && (this._exceptSender || this._broadcast)) {
      const skin = this.namespace?.io?.skin || this.namespace?.skin;
      operator = skin?.except?.(this.socket) || this.socket?.broadcast;
    }
    const target = operator || this.namespace || this.socket;
    const result = target?.emit?.(String(event), payload);
    this.sent = result !== false;
    return result;
  }

  disconnect(code = 1000, reason = 'server disconnect') { this.sent = true; return this.socket?.disconnect?.(code, reason) ?? this.socket?.close?.(code, reason) ?? false; }
}

export default WsResponse;


