'use strict';

import { ProtocolRoute } from '../core/ProtocolRoute.js';
import { RouteConfigurationError } from '../core/errors/RouteError.js';
import { normalizeName, normalizePath, parseBytes } from '../support/safe.js';

export class TcpRoute extends ProtocolRoute {
  constructor(kind, matcher, handler, options = {}) {
    super('tcp', kind, normalizeMatcher(kind, matcher), handler, options);
    this.method = kind === 'rpc' ? String(this.matcher.method || 'GET').toUpperCase() : null;
    this.path = kind === 'rpc' ? normalizePath(this.matcher.path) : null;
    this.eventValue = kind === 'event' ? normalizeName(this.matcher.event, { label: 'TCP event', maxLength: 256 }) : null;
    this.ackPolicy = Object.freeze({ mode: kind === 'event' ? 'optional' : 'required', timeoutMs: 5_000 });
    this.payloadLimitBytes = parseBytes(options.maxPayloadBytes, 1024 * 1024, { min: 1 });
  }

  ack(options = {}) {
    this._assertMutable();
    if (typeof options === 'string') options = { mode: options };
    const mode = String(options.mode || 'optional');
    if (!['none', 'optional', 'required'].includes(mode)) throw new RouteConfigurationError(`Unsupported TCP acknowledgement mode '${mode}'.`, { protocol: 'tcp' });
    this.ackPolicy = Object.freeze({ mode, timeoutMs: Math.max(1, Number(options.timeoutMs || options.timeout || 5_000)) });
    return this;
  }
  maxPayload(value) { this._assertMutable(); this.payloadLimitBytes = parseBytes(value, this.payloadLimitBytes, { min: 1 }); return this; }
  rpc() { if (this.kind !== 'rpc') throw new RouteConfigurationError('This is not a TCP RPC route.', { protocol: 'tcp' }); return this; }
  event() { if (this.kind !== 'event') throw new RouteConfigurationError('This is not a TCP event route.', { protocol: 'tcp' }); return this; }
  signature() { return this.kind === 'rpc' ? `tcp:rpc:${this.method}:${this.path}` : `tcp:event:${this.eventValue}`; }
  manifest() { return Object.freeze({ ...super.manifest(), ack: { ...this.ackPolicy }, maxPayloadBytes: this.payloadLimitBytes }); }
}

function normalizeMatcher(kind, matcher) {
  if (kind === 'rpc') return { method: String(matcher?.method || 'GET').toUpperCase(), path: normalizePath(matcher?.path || '/') };
  return { event: normalizeName(matcher?.event, { label: 'TCP event', maxLength: 256 }) };
}
export default TcpRoute;


