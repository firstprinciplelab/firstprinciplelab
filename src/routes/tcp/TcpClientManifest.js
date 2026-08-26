'use strict';

import { createHash } from 'node:crypto';
import { stableStringify } from '../client/core/safe.js';
import { getTcpClientContractRegistry } from './TcpClientContracts.js';

export function buildTcpClientManifest(options = {}) {
  const routes = collectRoutes(options);
  const publicRoutes = [];
  for (const route of routes) {
    const entry = normalizeTcpRoute(route);
    if (entry) publicRoutes.push(entry);
  }
  publicRoutes.push(...getTcpClientContractRegistry().list());
  publicRoutes.sort((left, right) => left.name.localeCompare(right.name));

  const base = {
    schemaVersion: 1,
    protocol: 'tcp',
    protocolVersion: String(options.protocolVersion || '1.0.0'),
    features: Object.freeze([
      'rpc',
      'events',
      'acknowledgements',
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

export function renderTcpClientManifestModule(manifest, options = {}) {
  const value = manifest || buildTcpClientManifest(options);
  return `'use strict';\n\nexport default Object.freeze(${JSON.stringify(value, null, 2)});\n`;
}

function collectRoutes(options) {
  if (Array.isArray(options.routes)) return options.routes;
  if (typeof options.routeManager?.list === 'function') return options.routeManager.list({ protocol: 'tcp' }) || [];
  if (typeof options.router?.list === 'function') return options.router.list() || [];
  return [];
}

function normalizeTcpRoute(input) {
  const route = unwrap(input);
  if (!route || route.protocol && String(route.protocol).toLowerCase() !== 'tcp') return null;
  const kind = String(route.kind || route.type || (route.method && route.path ? 'rpc' : 'event')).toLowerCase();
  const event = route.event ?? route.eventValue ?? route.matcher?.event ?? null;
  const path = route.path ?? route.pattern ?? route.matcher?.path ?? null;
  const method = route.method ?? route.verb ?? null;
  if (!event && !path) return null;
  const name = String(route.name || route.routeName || route.nameOrSignature || `tcp.${kind}.${event || method || 'route'}.${path || event}`);
  return Object.freeze({
    name,
    protocol: 'tcp',
    direction: 'client-to-server',
    kind: kind === 'rpc' || method ? 'rpc' : 'event',
    method: method == null ? null : String(method).toUpperCase(),
    path: path == null ? null : String(path),
    event: event == null ? null : String(event),
    timeoutMs: number(route.timeoutMs ?? route.timeout, 0),
    maxPayloadBytes: number(route.maxPayloadBytes ?? route.limits?.payloadBytes ?? route.maxPayload, 0),
    maxResponseBytes: number(route.maxResponseBytes ?? route.limits?.responseBytes ?? route.maxResponse, 0),
    ack: normalizeAck(route.ack ?? route.ackPolicy),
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
function normalizeAck(value) {
  if (value == null) return Object.freeze({ mode: 'none', timeoutMs: 0 });
  if (typeof value === 'string') return Object.freeze({ mode: value, timeoutMs: 0 });
  return Object.freeze({ mode: String(value.mode || 'none'), timeoutMs: number(value.timeoutMs, 0) });
}
function number(value, fallback) { const result = Number(value); return Number.isFinite(result) ? Math.max(0, result) : fallback; }

export default buildTcpClientManifest;
