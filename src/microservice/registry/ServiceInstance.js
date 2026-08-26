'use strict';

import { deepFreeze, deepMerge, normalizeIdentifier, randomId } from '../support/safe.js';

export const SERVICE_INSTANCE_STATES = Object.freeze(['starting', 'ready', 'degraded', 'draining', 'stopped']);

export class ServiceInstance {
  constructor(input = {}) {
    this.service = normalizeIdentifier(input.service || input.name, 'Service instance service');
    this.instanceId = normalizeIdentifier(input.instanceId || randomId('instance'), 'Service instance ID', { maxBytes: 512 });
    this.version = String(input.version || '1.0.0');
    this.contractHash = input.contractHash ? String(input.contractHash) : null;
    this.buildId = input.buildId ? String(input.buildId) : null;
    this.state = SERVICE_INSTANCE_STATES.includes(input.state) ? input.state : 'ready';
    this.namespace = String(input.namespace || 'default');
    this.zone = input.zone ? String(input.zone) : null;
    this.region = input.region ? String(input.region) : null;
    this.weight = Math.max(0.001, Number(input.weight) || 100);
    this.endpoints = deepFreeze(normalizeEndpoints(input.endpoints || {}));
    this.capabilities = Object.freeze([...new Set((input.capabilities || []).map(String))]);
    this.tags = Object.freeze([...new Set((input.tags || []).map(String))]);
    this.metadata = deepFreeze(deepMerge({}, input.metadata || {}));
    this.startedAt = Number(input.startedAt || Date.now());
    this.registeredAt = Number(input.registeredAt || Date.now());
    this.updatedAt = Number(input.updatedAt || Date.now());
    this.expiresAt = Number(input.expiresAt || 0);
    Object.freeze(this);
  }
  ready() { return this.state === 'ready'; }
  live(now = Date.now()) { return this.state !== 'stopped' && (!this.expiresAt || this.expiresAt > now); }
  endpoint(transport) { return this.endpoints[String(transport)] || null; }
  toJSON() { return { service: this.service, instanceId: this.instanceId, version: this.version, contractHash: this.contractHash, buildId: this.buildId, state: this.state, namespace: this.namespace, zone: this.zone, region: this.region, weight: this.weight, endpoints: this.endpoints, capabilities: [...this.capabilities], tags: [...this.tags], metadata: this.metadata, startedAt: this.startedAt, registeredAt: this.registeredAt, updatedAt: this.updatedAt, expiresAt: this.expiresAt }; }
}
function normalizeEndpoints(input) {
  const output = {};
  for (const [transport, endpoint] of Object.entries(input || {})) {
    if (!endpoint) continue;
    output[String(transport)] = typeof endpoint === 'string' ? { url: endpoint } : { ...endpoint };
  }
  return output;
}
export default ServiceInstance;
