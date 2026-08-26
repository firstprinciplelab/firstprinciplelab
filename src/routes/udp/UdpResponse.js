'use strict';

import { ProtocolResponseAlreadySentError } from '../core/errors/RouteError.js';
import { safeError } from '../support/safe.js';

export class UdpResponse {
  constructor(native, request, route, options = {}) {
    this.native = native;
    this.request = request;
    this.route = route;
    this.production = options.production !== false;
    this.sent = false;
    this._reliable = reliability(route.reliabilityPolicy, request.reliable);
  }

  reliable(value = true) { this._open(); this._reliable = value !== false; return this; }
  unreliable() { return this.reliable(false); }

  reply(data, reliable = this._reliable) {
    this._open();
    if (this.route.responsePolicy === 'none') throw Object.assign(new Error('UDP route does not permit a response.'), { code: 'UDP_RESPONSE_FORBIDDEN', expose: true });
    this._assertBudget(data);
    const result = this.native?.reply?.(data, reliable);
    this.sent = result !== false;
    return result;
  }

  send(path, data, reliable = this._reliable) {
    this._open();
    if (this.route.responsePolicy === 'none') throw Object.assign(new Error('UDP route does not permit a response.'), { code: 'UDP_RESPONSE_FORBIDDEN', expose: true });
    this._assertBudget(data);
    const result = this.native?.send?.(path, data, reliable);
    this.sent = result !== false;
    return result;
  }

  error(error, options = {}) {
    if (this.route.responsePolicy === 'none' || this.sent) return false;
    if (!this.request.validated && this.request.id == null && options.allowUncorrelated !== true) return false;
    const payload = { ok: false, error: safeError(error, this.production) };
    try { return this.reply(payload, options.reliable ?? this._reliable); }
    catch { return false; }
  }

  noContent() { this._open(); this.sent = true; return true; }
  _assertBudget(data) { const bytes = size(data); if (this.route.maxResponseBytes > 0 && bytes > this.route.maxResponseBytes) throw Object.assign(new Error('UDP response exceeds route byte budget.'), { code: 'UDP_RESPONSE_BUDGET_EXCEEDED', status: 413, expose: true }); }
  _open() { if (this.sent) throw new ProtocolResponseAlreadySentError('UDP response already sent.', { protocol: 'udp', route: this.route?.nameOrSignature }); }
}
function reliability(policy, inbound) { if (policy === 'reliable') return true; if (policy === 'unreliable') return false; return typeof inbound === 'boolean' ? inbound : true; }
function size(value) { if (value == null) return 0; if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength; if (typeof value === 'string') return Buffer.byteLength(value); try { return Buffer.byteLength(JSON.stringify(value)); } catch { return Number.MAX_SAFE_INTEGER; } }
export default UdpResponse;


