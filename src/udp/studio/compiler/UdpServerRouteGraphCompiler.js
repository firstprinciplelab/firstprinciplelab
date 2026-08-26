'use strict';
import { deepFreeze } from '../support/index.js';
const KINDS = new Set(['datagram','command','query','event','broadcast']);
export class UdpServerRouteGraphCompiler {
  constructor(options = {}) {
    this.registry = options.registry;
    this.routeManager = options.routeManager || null;
  }
  compile(options = {}) {
    const definitions = this.registry.all().filter((entry) => KINDS.has(entry.kind)).map(routeFromDefinition);
    const runtime = collectRuntime(options.routeManager || this.routeManager);
    const routes = merge(runtime, definitions);
    return deepFreeze({ schemaVersion: 2, protocol: 'udp', side: 'server', routes });
  }
}
function routeFromDefinition(entry) {
  return {
    id: entry.id,
    name: entry.id,
    version: entry.version,
    kind: entry.kind,
    direction: entry.direction,
    path: entry.path,
    reliability: entry.reliability,
    response: entry.response,
    correlation: entry.correlation,
    replay: entry.replay,
    delivery: entry.delivery,
    timeoutMs: entry.timeoutMs,
    maxPayloadBytes: entry.maxPayloadBytes,
    maxResponseBytes: entry.maxResponseBytes,
    idempotency: entry.idempotency,
    codec: entry.codec,
    security: entry.security,
    durability: entry.durability,
    client: entry.client,
    metadata: entry.metadata || {},
    tags: entry.tags || [],
    source: 'definition',
  };
}
function collectRuntime(manager) {
  try {
    const values = manager?.list?.({ protocol: 'udp' }) || manager?.list?.() || [];
    return values.map((input) => {
      const route = typeof input?.manifest === 'function' ? input.manifest() : input?.manifest || input;
      return {
        id: route.name || route.routeName || route.nameOrSignature || null,
        name: route.name || route.routeName || route.nameOrSignature || null,
        version: route.metadata?.contractVersion || route.meta?.contractVersion || null,
        kind: route.metadata?.operationKind || 'datagram',
        direction: route.direction || 'client-to-server',
        path: route.path || route.matcher?.path || null,
        reliability: route.reliability || route.reliabilityMode || 'inherited',
        response: route.response || route.responseMode || 'optional',
        correlation: route.correlation || route.correlationMode || 'preserve',
        replay: route.replay || route.replayMode || 'transport',
        delivery: route.metadata?.delivery || null,
        timeoutMs: Number(route.timeoutMs || route.timeout || 0),
        maxPayloadBytes: Number(route.maxPayloadBytes || 0),
        maxResponseBytes: Number(route.maxResponseBytes || 0),
        idempotency: route.idempotency || route.idempotencyPolicy || null,
        codec: route.metadata?.codec || null,
        security: route.metadata?.security || null,
        durability: route.metadata?.durability || null,
        metadata: route.metadata || route.meta || {},
        tags: route.tags || route.routeTags || [],
        source: 'runtime',
      };
    }).filter((entry) => entry.id && entry.path);
  } catch { return []; }
}
function merge(runtime, definitions) {
  const map = new Map();
  for (const entry of [...runtime, ...definitions]) map.set(entry.id || entry.name || entry.path, entry);
  return [...map.values()].sort((a, b) => a.id.localeCompare(b.id));
}
export default UdpServerRouteGraphCompiler;
