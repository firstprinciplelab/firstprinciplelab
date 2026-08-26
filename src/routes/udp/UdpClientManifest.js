'use strict';

import { createHash } from 'node:crypto';
import { stableStringify } from '../client/core/safe.js';
import { getUdpClientContractRegistry } from './UdpClientContracts.js';

export function buildUdpClientManifest(options = {}) {
  const routes = collectRoutes(options);
  const publicRoutes = [];
  for (const route of routes) {
    const entry = normalizeUdpRoute(route);
    if (entry) publicRoutes.push(entry);
  }
  publicRoutes.push(...getUdpClientContractRegistry().list());
  publicRoutes.sort((left, right) => left.name.localeCompare(right.name));

  const base = {
    schemaVersion: 1,
    protocol: 'udp',
    protocolVersion: String(options.protocolVersion || '1.0.0'),
    features: Object.freeze([
      'datagrams',
      'reliable-delivery',
      'request-correlation',
      'idempotency',
      'replay-policy',
      'client-controllers',
      'client-middleware',
      'manifest-fingerprint',
      ...(options.features || []),
    ]),
    routes: Object.freeze(publicRoutes),
  };
  const fingerprint = createHash('sha256').update(stableStringify(base)).digest('hex');
  return Object.freeze({ ...base, fingerprint });
}

export function renderUdpClientManifestModule(manifest, options = {}) {
  const value = manifest || buildUdpClientManifest(options);
  return `'use strict';\n\nexport default Object.freeze(${JSON.stringify(value, null, 2)});\n`;
}

function collectRoutes(options) {
  if (Array.isArray(options.routes)) return options.routes;
  if (typeof options.routeManager?.list === 'function') return options.routeManager.list({ protocol: 'udp' }) || [];
  if (typeof options.router?.list === 'function') return options.router.list() || [];
  return [];
}

function normalizeUdpRoute(input) {
  const route = unwrap(input);
  if (!route || route.protocol && String(route.protocol).toLowerCase() !== 'udp') return null;
  const path = route.path ?? route.event ?? route.eventValue ?? route.matcher?.path ?? route.matcher?.event ?? null;
  if (!path) return null;
  const name = String(route.name || route.routeName || route.nameOrSignature || `udp.${String(path).replace(/[^a-z0-9]+/giu, '.')}`);
  return Object.freeze({
    name,
    protocol: 'udp',
    direction: 'client-to-server',
    kind: 'datagram',
    path: String(path),
    timeoutMs: number(route.timeoutMs ?? route.timeout, 0),
    maxPayloadBytes: number(route.maxPayloadBytes ?? route.limits?.payloadBytes ?? route.maxPayload, 0),
    maxResponseBytes: number(route.maxResponseBytes ?? route.limits?.responseBytes ?? route.maxResponse, 0),
    reliability: String(route.reliability ?? route.reliabilityMode ?? 'inherit'),
    response: String(route.response ?? route.responseMode ?? 'optional'),
    correlation: String(route.correlation ?? route.correlationMode ?? 'preserve'),
    replay: String(route.replay ?? route.replayMode ?? 'none'),
    idempotency: route.idempotency || null,
    metadata: Object.freeze({ ...(route.metadata || route.meta || {}) }),
    tags: Object.freeze(Array.isArray(route.tags) ? route.tags.map(String) : []),
  });
}

function unwrap(input) {
  if (!input) return null;
  if (typeof input.manifest === 'function') return input.manifest();
  if (input.manifest && typeof input.manifest === 'object') return input.manifest;
  if (typeof input.toManifest === 'function') return input.toManifest();
  return input;
}
function number(value, fallback) { const result = Number(value); return Number.isFinite(result) ? Math.max(0, result) : fallback; }

export default buildUdpClientManifest;
