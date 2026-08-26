'use strict';

import { EventEmitter } from 'node:events';
import { ServiceInstance } from './ServiceInstance.js';
import { DiscoveryError } from '../errors/MicroserviceError.js';

export class MemoryServiceRegistry extends EventEmitter {
  constructor(options = {}) {
    super();
    this.services = new Map();
    this.leaseTtlMs = Math.max(1_000, Number(options.leaseTtlMs) || 30_000);
    this.maxServices = Math.max(1, Number(options.maxServices) || 10_000);
    this.maxInstances = Math.max(1, Number(options.maxInstances) || 100_000);
    this.instanceCount = 0;
    this.closed = false;
    this.stats = { registered: 0, renewed: 0, deregistered: 0, expired: 0, lists: 0, rejected: 0 };
  }

  async register(input, options = {}) {
    this.assertOpen();
    const ttlMs = Math.max(1_000, Number(options.ttlMs) || this.leaseTtlMs);
    const instance = input instanceof ServiceInstance ? input : new ServiceInstance({ ...input, expiresAt: Date.now() + ttlMs });
    let records = this.services.get(instance.service);
    if (!records) {
      if (this.services.size >= this.maxServices) { this.stats.rejected++; throw new DiscoveryError('In-memory registry service limit exceeded.', { code: 'MICROSERVICE_REGISTRY_SERVICE_LIMIT' }); }
      records = new Map(); this.services.set(instance.service, records);
    }
    if (!records.has(instance.instanceId) && this.instanceCount >= this.maxInstances) { this.stats.rejected++; throw new DiscoveryError('In-memory registry instance limit exceeded.', { code: 'MICROSERVICE_REGISTRY_INSTANCE_LIMIT' }); }
    const leased = new ServiceInstance({ ...instance.toJSON(), registeredAt: records.get(instance.instanceId)?.registeredAt || Date.now(), updatedAt: Date.now(), expiresAt: Date.now() + ttlMs });
    if (!records.has(leased.instanceId)) this.instanceCount++;
    records.set(leased.instanceId, leased);
    this.stats.registered++;
    this.emit('changed', { type: 'registered', instance: leased });
    this.emit(`changed:${leased.service}`, { type: 'registered', instance: leased });
    return leased;
  }

  async renew(service, instanceId, patch = {}, options = {}) {
    this.assertOpen();
    const records = this.services.get(String(service)); const current = records?.get(String(instanceId));
    if (!current) throw new DiscoveryError(`Cannot renew missing instance '${service}/${instanceId}'.`, { code: 'MICROSERVICE_REGISTRY_INSTANCE_MISSING' });
    const ttlMs = Math.max(1_000, Number(options.ttlMs) || this.leaseTtlMs);
    const next = new ServiceInstance({ ...current.toJSON(), ...patch, service: current.service, instanceId: current.instanceId, registeredAt: current.registeredAt, updatedAt: Date.now(), expiresAt: Date.now() + ttlMs });
    records.set(current.instanceId, next); this.stats.renewed++;
    this.emit('changed', { type: 'renewed', instance: next }); this.emit(`changed:${next.service}`, { type: 'renewed', instance: next });
    return next;
  }

  async deregister(service, instanceId) {
    const records = this.services.get(String(service)); if (!records) return false;
    const current = records.get(String(instanceId)); const removed = records.delete(String(instanceId));
    if (removed) { this.instanceCount--; this.stats.deregistered++; if (!records.size) this.services.delete(String(service)); this.emit('changed', { type: 'deregistered', instance: current }); this.emit(`changed:${service}`, { type: 'deregistered', instance: current }); }
    return removed;
  }

  async list(service, options = {}) {
    this.assertOpen(); this.stats.lists++; this.prune();
    const now = Date.now(); const states = options.states ? new Set(options.states) : null;
    return [...(this.services.get(String(service))?.values() || [])].filter((instance) => instance.live(now) && (!states || states.has(instance.state))).sort((a, b) => a.instanceId.localeCompare(b.instanceId));
  }
  async servicesList() { this.prune(); return [...this.services.keys()].sort(); }
  watch(service, listener) { const event = `changed:${String(service)}`; this.on(event, listener); return () => this.off(event, listener); }
  prune(now = Date.now()) {
    for (const [service, records] of this.services) for (const [instanceId, instance] of records) if (instance.expiresAt && instance.expiresAt <= now) { records.delete(instanceId); this.instanceCount--; this.stats.expired++; this.emit('changed', { type: 'expired', instance }); this.emit(`changed:${service}`, { type: 'expired', instance }); }
    for (const [service, records] of this.services) if (!records.size) this.services.delete(service);
  }
  health() { return { ok: !this.closed, ready: !this.closed, driver: 'memory', services: this.services.size, instances: this.instanceCount, stats: { ...this.stats } }; }
  snapshot() { return { ...this.health(), records: Object.fromEntries([...this.services].map(([service, records]) => [service, [...records.values()].map((instance) => instance.toJSON())])) }; }
  async close() { this.closed = true; this.services.clear(); this.instanceCount = 0; this.removeAllListeners(); }
  assertOpen() { if (this.closed) throw new DiscoveryError('Service registry is closed.', { code: 'MICROSERVICE_REGISTRY_CLOSED' }); }
}
export default MemoryServiceRegistry;
