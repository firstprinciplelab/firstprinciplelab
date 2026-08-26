'use strict';

import { normalizeRouteName, parseBytes, toArray } from '../core/safe.js';

export class ServerClientContract {
  constructor(registry, definition = {}) {
    this.registry = registry;
    this.protocol = registry.protocol;
    this.direction = 'server-to-client';
    this.kind = definition.kind || (this.protocol === 'udp' ? 'datagram' : 'event');
    this.event = definition.event == null ? null : String(definition.event);
    this.path = definition.path == null ? null : String(definition.path);
    this.routeName = definition.name ? normalizeRouteName(definition.name) : null;
    this.maxPayloadBytes = parseBytes(definition.maxPayloadBytes ?? definition.maxPayload, 0);
    this.maxResponseBytes = parseBytes(definition.maxResponseBytes ?? definition.maxResponse, 0);
    this.ackPolicy = normalizeAck(definition.ack);
    this.reliabilityMode = definition.reliability || null;
    this.responseMode = definition.response || null;
    this.correlationMode = definition.correlation || null;
    this.replayMode = definition.replay || null;
    this.metadata = { ...(definition.metadata || {}) };
    this.routeTags = [...toArray(definition.tags).map(String)];
  }

  name(value) { this.routeName = normalizeRouteName(value); this.registry.reindex(this); return this; }
  maxPayload(value) { this.maxPayloadBytes = parseBytes(value, 0); return this; }
  maxResponse(value) { this.maxResponseBytes = parseBytes(value, 0); return this; }
  ack(value) { this.ackPolicy = normalizeAck(value); return this; }
  reliability(value) { this.reliabilityMode = String(value || 'inherit'); return this; }
  response(value) { this.responseMode = String(value || 'none'); return this; }
  correlation(value) { this.correlationMode = String(value || 'preserve'); return this; }
  replay(value) { this.replayMode = String(value || 'none'); return this; }
  meta(value = {}) { Object.assign(this.metadata, value || {}); return this; }
  tags(...value) { this.routeTags.push(...toArray(value).map(String)); return this; }

  get nameOrSignature() { return this.routeName || `${this.protocol}.outbound.${this.event || this.path}`; }
  toManifest() {
    return Object.freeze({
      name: this.nameOrSignature,
      protocol: this.protocol,
      direction: this.direction,
      kind: this.kind,
      event: this.event,
      path: this.path,
      maxPayloadBytes: this.maxPayloadBytes,
      maxResponseBytes: this.maxResponseBytes,
      ack: Object.freeze({ ...this.ackPolicy }),
      reliability: this.reliabilityMode,
      response: this.responseMode,
      correlation: this.correlationMode,
      replay: this.replayMode,
      metadata: Object.freeze({ ...this.metadata }),
      tags: Object.freeze([...this.routeTags]),
    });
  }
}

function normalizeAck(value) {
  if (value == null) return { mode: 'none', timeoutMs: 0 };
  if (typeof value === 'string') return { mode: value, timeoutMs: 0 };
  return { mode: String(value.mode || 'none'), timeoutMs: Math.max(0, Number(value.timeoutMs) || 0) };
}

export default ServerClientContract;
