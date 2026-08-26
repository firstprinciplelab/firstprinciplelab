'use strict';

import ClientProtocolRoutePattern from './ClientProtocolRoutePattern.js';
import { normalizeRouteName, parseBytes, toArray } from './safe.js';

export class ClientProtocolRoute {
  constructor(router, definition = {}) {
    this.router = router;
    this.protocol = router.protocol;
    this.direction = definition.direction || 'server-to-client';
    this.kind = definition.kind || 'event';
    this.event = definition.event == null ? null : String(definition.event);
    this.path = definition.path == null ? null : String(definition.path);
    this.method = definition.method == null ? null : String(definition.method).toUpperCase();
    this.lifecycle = definition.lifecycle == null ? null : String(definition.lifecycle);
    this.handler = definition.handler || null;
    this.routeName = definition.name ? normalizeRouteName(definition.name) : null;
    this.middlewareStack = [...toArray(definition.middleware)];
    this.timeoutMs = Math.max(0, Number(definition.timeoutMs) || 0);
    this.maxPayloadBytes = parseBytes(definition.maxPayloadBytes ?? definition.maxPayload, 0);
    this.maxResponseBytes = parseBytes(definition.maxResponseBytes ?? definition.maxResponse, 0);
    this.ackPolicy = normalizeAck(definition.ack);
    this.reliabilityMode = definition.reliability || null;
    this.responseMode = definition.response || null;
    this.correlationMode = definition.correlation || null;
    this.replayMode = definition.replay || null;
    this.idempotency = definition.idempotency || null;
    this.metadata = { ...(definition.metadata || {}) };
    this.routeTags = [...toArray(definition.tags).map(String)];
    this.pattern = new ClientProtocolRoutePattern(this.event || this.path || this.lifecycle || '', {
      separator: this.path?.includes('/') ? '/' : undefined,
      encode: this.kind === 'rpc' || this.kind === 'http',
    });
  }

  name(value) {
    const previous = this.nameOrSignature;
    this.routeName = normalizeRouteName(value);
    this.router?.routes?.reindex?.(this, previous);
    return this;
  }
  middleware(...value) { this.middlewareStack.push(...toArray(value)); return this; }
  timeout(value) { this.timeoutMs = Math.max(0, Number(value) || 0); return this; }
  maxPayload(value) { this.maxPayloadBytes = parseBytes(value, 0); return this; }
  maxResponse(value) { this.maxResponseBytes = parseBytes(value, 0); return this; }
  ack(value) { this.ackPolicy = normalizeAck(value); return this; }
  reliability(value) { this.reliabilityMode = String(value || 'inherit'); return this; }
  response(value) { this.responseMode = String(value || 'optional'); return this; }
  correlation(value) { this.correlationMode = String(value || 'preserve'); return this; }
  replay(value) { this.replayMode = String(value || 'none'); return this; }
  idempotent(enabled = true, options = {}) { this.idempotency = { enabled: enabled === true, ...options }; return this; }
  meta(value = {}) { Object.assign(this.metadata, value || {}); return this; }
  tags(...value) { this.routeTags.push(...toArray(value).map(String)); return this; }

  get nameOrSignature() {
    return this.routeName || `${this.protocol}:${this.direction}:${this.event || this.path || this.lifecycle}`;
  }

  get manifest() {
    return Object.freeze({
      name: this.nameOrSignature,
      protocol: this.protocol,
      direction: this.direction,
      kind: this.kind,
      event: this.event,
      path: this.path,
      method: this.method,
      lifecycle: this.lifecycle,
      timeoutMs: this.timeoutMs,
      maxPayloadBytes: this.maxPayloadBytes,
      maxResponseBytes: this.maxResponseBytes,
      ack: this.ackPolicy,
      reliability: this.reliabilityMode,
      response: this.responseMode,
      correlation: this.correlationMode,
      replay: this.replayMode,
      idempotency: this.idempotency,
      metadata: Object.freeze({ ...this.metadata }),
      tags: Object.freeze([...this.routeTags]),
    });
  }
}

function normalizeAck(value) {
  if (value == null) return { mode: 'none', timeoutMs: 0 };
  if (typeof value === 'string') return { mode: value, timeoutMs: 0 };
  return {
    mode: String(value.mode || 'none'),
    timeoutMs: Math.max(0, Number(value.timeoutMs) || 0),
  };
}

export default ClientProtocolRoute;
