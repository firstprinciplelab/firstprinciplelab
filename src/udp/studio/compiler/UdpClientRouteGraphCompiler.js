'use strict';
import { deepFreeze } from '../support/index.js';
const KINDS = new Set(['datagram','command','query','event','broadcast']);
export class UdpClientRouteGraphCompiler {
  constructor(options = {}) {
    this.registry = options.registry;
    this.manifest = options.manifest || null;
  }
  compile(options = {}) {
    const manifest = options.manifest || this.manifest;
    const definitions = this.registry
      .all()
      .filter((entry) => KINDS.has(entry.kind) && entry.client?.required !== false)
      .map((entry) => ({
        id: entry.id,
        name: entry.id,
        protocol: 'udp',
        version: entry.version,
        kind: 'datagram',
        operationKind: entry.kind,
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
        metadata: {
          contractVersion: entry.version,
          operationKind: entry.kind,
          delivery: entry.delivery,
        },
        tags: entry.tags || [],
        source: 'definition',
      }));
    const runtime = (manifest?.routes || [])
      .map((entry) => ({
        id: entry.id || entry.name,
        name: entry.name || entry.id,
        protocol: 'udp',
        version: entry.version || entry.metadata?.contractVersion || null,
        kind: entry.kind || 'datagram',
        operationKind: entry.operationKind || entry.metadata?.operationKind || 'datagram',
        direction: entry.direction,
        path: entry.path,
        reliability: entry.reliability,
        response: entry.response,
        correlation: entry.correlation,
        replay: entry.replay,
        delivery: entry.delivery || entry.metadata?.delivery || null,
        timeoutMs: Number(entry.timeoutMs || 0),
        maxPayloadBytes: Number(entry.maxPayloadBytes || 0),
        maxResponseBytes: Number(entry.maxResponseBytes || 0),
        idempotency: entry.idempotency || null,
        codec: entry.codec || entry.metadata?.codec || null,
        security: entry.security || entry.metadata?.security || null,
        durability: entry.durability || entry.metadata?.durability || null,
        metadata: entry.metadata || {},
        tags: entry.tags || [],
        source: 'manifest',
      }))
      .filter((entry) => entry.id && entry.path);
    const map = new Map();
    for (const entry of [...runtime, ...definitions]) map.set(entry.id, entry);
    return deepFreeze({
      schemaVersion: 2,
      protocol: 'udp',
      side: 'client',
      routes: [...map.values()].sort((a, b) => a.id.localeCompare(b.id)),
    });
  }
}
export default UdpClientRouteGraphCompiler;
