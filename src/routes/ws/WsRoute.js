'use strict';

import { ProtocolRoute } from '../core/ProtocolRoute.js';
import { ReservedProtocolEventError, RouteConfigurationError } from '../core/errors/RouteError.js';
import RoutePattern from '../support/RoutePattern.js';
import { normalizeName, parseBytes } from '../support/safe.js';

export const WS_RESERVED_EVENTS = new Set([
  'connect', 'connection', 'disconnect', 'disconnecting', 'error', 'newListener', 'removeListener',
  'socket:connect', 'socket:disconnect', 'socket:error', '__rn:hello', '__rn:hello_ack', 'ack',
]);

export class WsRoute extends ProtocolRoute {
  constructor(kind, namespace, event, handler, options = {}) {
    const matcher = { namespace: normalizeNamespace(namespace) };
    if (event != null) matcher.event = normalizeName(event, { label: 'WebSocket event', maxLength: options.maxEventNameLength || 256 });
    super('ws', kind, matcher, handler, options);
    this.namespaceValue = matcher.namespace;
    this.eventValue = matcher.event || null;
    this.directionValue = kind === 'outbound'
      ? 'server-to-client'
      : kind === 'event'
        ? 'client-to-server'
        : 'lifecycle';
    this.ackPolicy = Object.freeze({
      mode: kind === 'outbound' ? 'none' : 'optional',
      timeoutMs: 5_000,
    });
    this.payloadLimitBytes = parseBytes(options.maxPayloadBytes, 512 * 1024, { min: 1 });
    this.allowReserved = options.allowReserved === true;
    this.eventPattern = this.eventValue && /(^|[:/])[:*]/.test(this.eventValue)
      ? new RoutePattern(this.eventValue, { separator: this.eventValue.includes('/') ? '/' : ':', maxSegments: 32 })
      : null;
    if (this.eventValue && WS_RESERVED_EVENTS.has(this.eventValue) && !this.allowReserved) {
      throw new ReservedProtocolEventError(`WebSocket event '${this.eventValue}' is reserved.`, { protocol: 'ws', route: this.eventValue });
    }
  }

  ack(options = {}) {
    this._assertMutable();
    if (typeof options === 'string') options = { mode: options };
    const mode = String(options.mode || 'optional');
    if (!['none', 'optional', 'required'].includes(mode)) throw new RouteConfigurationError(`Unsupported WebSocket acknowledgement mode '${mode}'.`, { protocol: 'ws' });
    this.ackPolicy = Object.freeze({ mode, timeoutMs: Math.max(1, Number(options.timeoutMs || options.timeout || 5_000)) });
    return this;
  }
  namespace(value) { this._assertMutable(); this.namespaceValue = normalizeNamespace(value); this.matcher = Object.freeze({ ...this.matcher, namespace: this.namespaceValue }); return this; }
  reserved(allowed = true) { this._assertMutable(); this.allowReserved = allowed === true; return this; }
  maxPayload(value) { this._assertMutable(); this.payloadLimitBytes = parseBytes(value, this.payloadLimitBytes, { min: 1 }); return this; }

  signature() { return `ws:${this.kind}:${this.namespaceValue}:${this.eventValue || ''}`; }
  manifest() {
    return Object.freeze({
      ...super.manifest(),
      direction: this.directionValue,
      namespace: this.namespaceValue,
      event: this.eventValue,
      ack: { ...this.ackPolicy },
      maxPayloadBytes: this.payloadLimitBytes,
      reserved: this.allowReserved,
      parameters: this.eventPattern?.tokens
        ?.filter((token) => token.type !== 'static')
        .map((token) => ({
          name: token.name,
          wildcard: token.type === 'wildcard',
        })) || [],
    });
  }
}

function normalizeNamespace(value) { let name = String(value || '/').trim(); if (!name.startsWith('/')) name = `/${name}`; if (name.length > 1) name = name.replace(/\/+$/g, ''); return name || '/'; }
export default WsRoute;


