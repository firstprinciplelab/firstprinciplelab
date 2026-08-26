'use strict';

import {
  normalizeProtocol,
  normalizeRouteName,
  stableStringify,
} from './safe.js';

import {
  clientRouteError,
} from './errors/ClientProtocolRouteError.js';

export const CLIENT_PROTOCOL_MANIFEST_SCHEMA_VERSION = 1;

export class ClientProtocolManifest {
  constructor(value = null, options = {}) {
    this.protocol = normalizeProtocol(options.protocol || value?.protocol || 'protocol');
    this.strict = options.strict !== false;
    this.schemaVersion = CLIENT_PROTOCOL_MANIFEST_SCHEMA_VERSION;
    this.protocolVersion = null;
    this.fingerprint = null;
    this.features = Object.freeze([]);
    this.routes = Object.freeze([]);
    this.routesByName = new Map();
    if (value) this.load(value);
  }

  load(value) {
    const manifest = value?.default && typeof value.default === 'object'
      ? value.default
      : value;
    if (!manifest || typeof manifest !== 'object') {
      throw clientRouteError('Client protocol manifest must be an object.', 'CLIENT_MANIFEST_INVALID');
    }

    const schemaVersion = Number(manifest.schemaVersion ?? 1);
    if (schemaVersion !== CLIENT_PROTOCOL_MANIFEST_SCHEMA_VERSION) {
      throw clientRouteError(
        `Unsupported client manifest schema version '${schemaVersion}'.`,
        'CLIENT_MANIFEST_SCHEMA_UNSUPPORTED',
        { details: { expected: CLIENT_PROTOCOL_MANIFEST_SCHEMA_VERSION, actual: schemaVersion } },
      );
    }

    const protocol = normalizeProtocol(manifest.protocol || this.protocol);
    if (protocol !== this.protocol) {
      throw clientRouteError(
        `Manifest protocol '${protocol}' does not match client router '${this.protocol}'.`,
        'CLIENT_MANIFEST_PROTOCOL_MISMATCH',
      );
    }

    const entries = Array.isArray(manifest.routes) ? manifest.routes : [];
    if (this.strict && entries.length > 100_000) {
      throw clientRouteError('Client manifest route count exceeds the configured safety limit.', 'CLIENT_MANIFEST_TOO_LARGE');
    }

    const routes = [];
    const byName = new Map();
    for (const input of entries) {
      const route = normalizeEntry(input, protocol);
      if (byName.has(route.name)) {
        throw clientRouteError(
          `Duplicate client manifest route '${route.name}'.`,
          'CLIENT_MANIFEST_ROUTE_DUPLICATE',
          { route: route.name },
        );
      }
      byName.set(route.name, route);
      routes.push(route);
    }

    this.schemaVersion = schemaVersion;
    this.protocolVersion = manifest.protocolVersion == null ? null : String(manifest.protocolVersion);
    this.fingerprint = manifest.fingerprint == null ? null : String(manifest.fingerprint);
    this.features = Object.freeze(Array.isArray(manifest.features) ? manifest.features.map(String) : []);
    this.routes = Object.freeze(routes);
    this.routesByName = byName;
    return this;
  }

  get(name) {
    return this.routesByName.get(String(name || '')) || null;
  }

  has(name) {
    return this.routesByName.has(String(name || ''));
  }

  verifyFingerprint(actual, options = {}) {
    const expected = this.fingerprint;
    if (!expected || !actual) return options.required !== true;
    if (String(actual) === expected) return true;
    if (options.throw !== false) {
      throw clientRouteError(
        'Client protocol manifest fingerprint does not match the server contract.',
        'CLIENT_MANIFEST_FINGERPRINT_MISMATCH',
        { details: { expected, actual: String(actual) } },
      );
    }
    return false;
  }

  snapshot() {
    return Object.freeze({
      schemaVersion: this.schemaVersion,
      protocol: this.protocol,
      protocolVersion: this.protocolVersion,
      fingerprint: this.fingerprint,
      features: this.features,
      routes: this.routes,
    });
  }

  canonical() {
    return stableStringify(this.snapshot());
  }
}

function normalizeEntry(input, protocol) {
  if (!input || typeof input !== 'object') {
    throw clientRouteError('Client manifest route must be an object.', 'CLIENT_MANIFEST_ROUTE_INVALID');
  }
  const name = normalizeRouteName(input.name);
  const direction = normalizeDirection(input.direction);
  const kind = String(input.kind || defaultKind(protocol)).trim().toLowerCase();
  return Object.freeze({
    ...input,
    name,
    protocol,
    direction,
    kind,
    event: input.event == null ? null : String(input.event),
    path: input.path == null ? null : String(input.path),
    method: input.method == null ? null : String(input.method).toUpperCase(),
    timeoutMs: Math.max(0, Number(input.timeoutMs) || 0),
    maxPayloadBytes: Math.max(0, Number(input.maxPayloadBytes) || 0),
    maxResponseBytes: Math.max(0, Number(input.maxResponseBytes) || 0),
    ack: normalizeAck(input.ack),
    reliability: input.reliability == null ? null : String(input.reliability),
    response: input.response == null ? null : String(input.response),
    correlation: input.correlation == null ? null : String(input.correlation),
    replay: input.replay == null ? null : String(input.replay),
    metadata: Object.freeze({ ...(input.metadata || {}) }),
    tags: Object.freeze(Array.isArray(input.tags) ? input.tags.map(String) : []),
  });
}

function normalizeDirection(value) {
  const direction = String(value || 'client-to-server').trim().toLowerCase();
  const aliases = new Map([
    ['outgoing', 'client-to-server'],
    ['incoming', 'server-to-client'],
    ['c2s', 'client-to-server'],
    ['s2c', 'server-to-client'],
  ]);
  const normalized = aliases.get(direction) || direction;
  if (!['client-to-server', 'server-to-client', 'lifecycle'].includes(normalized)) {
    throw clientRouteError(`Invalid client manifest direction '${direction}'.`, 'CLIENT_MANIFEST_DIRECTION_INVALID');
  }
  return normalized;
}

function normalizeAck(value) {
  if (value == null) return Object.freeze({ mode: 'none', timeoutMs: 0 });
  if (typeof value === 'string') return Object.freeze({ mode: value, timeoutMs: 0 });
  return Object.freeze({
    mode: String(value.mode || 'none'),
    timeoutMs: Math.max(0, Number(value.timeoutMs) || 0),
  });
}

function defaultKind(protocol) {
  if (protocol === 'udp') return 'datagram';
  if (protocol === 'http') return 'http';
  return 'event';
}

export default ClientProtocolManifest;
