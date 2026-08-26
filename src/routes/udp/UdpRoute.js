'use strict';

import { ProtocolRoute } from '../core/ProtocolRoute.js';
import { RouteConfigurationError } from '../core/errors/RouteError.js';
import RoutePattern from '../support/RoutePattern.js';
import { normalizeName, parseBytes } from '../support/safe.js';

export class UdpRoute extends ProtocolRoute {
  constructor(path, handler, options = {}) {
    const value = normalizeName(path, { label: 'UDP route', maxLength: 256 });
    super('udp', 'datagram', { path: value }, handler, options);
    this.path = value;
    this.pathPattern = /(^|\.)[:*]/.test(value) ? new RoutePattern(value, { separator: '.', maxSegments: 32 }) : null;
    this.reliabilityPolicy = 'inherited';
    this.responsePolicy = 'optional';
    this.maxPayloadBytes = parseBytes(options.maxPayloadBytes, 256 * 1024, { min: 1 });
    this.maxResponseBytes = parseBytes(options.maxResponseBytes, 256 * 1024, { min: 0 });
    this.idempotencyPolicy = null;
    this.replayPolicy = 'transport';
    this.correlationPolicy = 'preserve';
  }

  reliability(value) { this._assertMutable(); const policy = String(value || 'inherited'); if (!['reliable', 'unreliable', 'inherited'].includes(policy)) throw new RouteConfigurationError(`Unsupported UDP reliability policy '${policy}'.`, { protocol: 'udp' }); this.reliabilityPolicy = policy; return this; }
  response(value) { this._assertMutable(); const policy = String(value || 'optional'); if (!['none', 'optional', 'required'].includes(policy)) throw new RouteConfigurationError(`Unsupported UDP response policy '${policy}'.`, { protocol: 'udp' }); this.responsePolicy = policy; return this; }
  idempotent(value = true, options = {}) { this._assertMutable(); this.idempotencyPolicy = value === false ? null : Object.freeze({ enabled: true, key: options.key || null, ttlMs: Math.max(0, Number(options.ttlMs || 0)) }); return this; }
  replay(value = 'transport') { this._assertMutable(); const policy = String(value); if (!['transport', 'allow', 'reject'].includes(policy)) throw new RouteConfigurationError(`Unsupported UDP replay policy '${policy}'.`, { protocol: 'udp' }); this.replayPolicy = policy; return this; }
  maxPayload(value) { this._assertMutable(); this.maxPayloadBytes = parseBytes(value, this.maxPayloadBytes, { min: 1 }); return this; }
  maxResponse(value) { this._assertMutable(); this.maxResponseBytes = parseBytes(value, this.maxResponseBytes, { min: 0 }); return this; }
  correlation(value = 'preserve') { this._assertMutable(); const policy = String(value); if (!['preserve', 'required', 'none'].includes(policy)) throw new RouteConfigurationError(`Unsupported UDP correlation policy '${policy}'.`, { protocol: 'udp' }); this.correlationPolicy = policy; return this; }
  signature() { return `udp:datagram:${this.path}`; }
  manifest() { return Object.freeze({ ...super.manifest(), reliability: this.reliabilityPolicy, response: this.responsePolicy, maxPayloadBytes: this.maxPayloadBytes, maxResponseBytes: this.maxResponseBytes, idempotency: this.idempotencyPolicy, replay: this.replayPolicy, correlation: this.correlationPolicy }); }
}
export default UdpRoute;


