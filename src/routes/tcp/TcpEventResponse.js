'use strict';

import { ProtocolResponseAlreadySentError } from '../core/errors/RouteError.js';
import { safeError } from '../support/safe.js';

export class TcpEventResponse {
  constructor(options = {}) {
    this.socket = options.socket;
    this.acknowledge = typeof options.ack === 'function' ? options.ack : null;
    this.route = options.route;
    this.runtime = options.runtime;
    this.production = options.production !== false;
    this.metrics = options.metrics || null;
    this.sent = false;
    this.acknowledged = false;
    this._rooms = new Set();
    this._exceptSender = false;
  }
  ack(payload = null) { if (this.acknowledged) throw new ProtocolResponseAlreadySentError('TCP acknowledgement already sent.', { protocol: 'tcp', route: this.route?.nameOrSignature }); if (!this.acknowledge) { if (this.route?.ackPolicy?.mode === 'required') throw Object.assign(new Error('Required TCP acknowledgement channel is missing.'), { code: 'TCP_ACK_REQUIRED', expose: true }); return false; } this.acknowledged = true; this.sent = true; this.metrics?.ack?.(this.route); this.acknowledge(payload); return true; }
  error(error) { const body = safeError(error, this.production); if (this.acknowledge && !this.acknowledged) return this.ack({ ok: false, error: body }); return this.socket?.emit?.('rawnode:error', { ok: false, error: body }) ?? false; }
  to(room) { for (const value of Array.isArray(room) ? room : [room]) if (value != null) this._rooms.add(String(value)); return this; }
  exceptSender(value = true) { this._exceptSender = value !== false; return this; }
  emit(event, payload) { let operator = null; for (const room of this._rooms) operator = operator ? operator.to?.(room) || operator : this.socket?.to?.(room) || this.runtime?.to?.(room); if (!operator && this._exceptSender) operator = this.runtime?.except?.(this.socket); const result = (operator || this.socket)?.emit?.(String(event), payload); this.sent = result !== false; return result; }
  disconnect(reason = 'server disconnect') { this.sent = true; return this.socket?.disconnect?.(reason) ?? this.socket?.close?.() ?? false; }
}
export default TcpEventResponse;


