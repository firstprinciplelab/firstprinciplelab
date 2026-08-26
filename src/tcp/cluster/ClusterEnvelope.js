'use strict';
import { randomUUID } from 'node:crypto';
import { TcpClusterError } from '../errors/TcpError.js';

export const CLUSTER_ENVELOPE_VERSION = 1;
export function createClusterEnvelope(type, payload, options = {}) {
  const envelope = {
    __rawnodeTcp: true,
    version: CLUSTER_ENVELOPE_VERSION,
    id: options.id || randomUUID(),
    type: String(type),
    namespace: options.namespace || 'default',
    origin: options.origin || `${process.pid}`,
    tenantId: options.tenantId ?? null,
    createdAt: options.createdAt || Date.now(),
    expiresAt: options.expiresAt || (options.ttlMs ? Date.now() + options.ttlMs : 0),
    payload,
  };
  const maxBytes = Number(options.maxBytes) || 1024 * 1024;
  const bytes = Buffer.byteLength(JSON.stringify(envelope));
  if (bytes > maxBytes) throw new TcpClusterError('Cluster envelope exceeds maximum size', { code: 'TCP_CLUSTER_ENVELOPE_TOO_LARGE', meta: { bytes, maxBytes } });
  return envelope;
}
export function validateClusterEnvelope(value, options = {}) {
  if (!value || value.__rawnodeTcp !== true || value.version !== CLUSTER_ENVELOPE_VERSION || typeof value.type !== 'string') return false;
  if (value.expiresAt && value.expiresAt <= Date.now()) return false;
  if (options.namespace && value.namespace !== options.namespace) return false;
  return true;
}
