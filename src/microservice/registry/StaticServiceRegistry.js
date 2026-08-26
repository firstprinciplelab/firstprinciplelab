'use strict';

import { ServiceInstance } from './ServiceInstance.js';

export class StaticServiceRegistry {
  constructor(input = {}) { this.records = new Map(); this.load(input); }
  load(input = {}) {
    this.records.clear();
    for (const [service, values] of Object.entries(input || {})) {
      const list = Array.isArray(values) ? values : [values];
      this.records.set(service, list.filter(Boolean).map((entry, index) => new ServiceInstance({ service, instanceId: entry.instanceId || `${service}-static-${index + 1}`, state: 'ready', expiresAt: 0, ...entry })));
    }
    return this;
  }
  async register(instance) { const value = instance instanceof ServiceInstance ? instance : new ServiceInstance(instance); const list = this.records.get(value.service) || []; this.records.set(value.service, [...list.filter((entry) => entry.instanceId !== value.instanceId), value]); return value; }
  async renew(service, instanceId, patch = {}) { const list = this.records.get(String(service)) || []; const current = list.find((entry) => entry.instanceId === String(instanceId)); if (!current) return null; return await this.register(new ServiceInstance({ ...current.toJSON(), ...patch, expiresAt: 0 })); }
  async deregister(service, instanceId) { const list = this.records.get(String(service)) || []; const next = list.filter((entry) => entry.instanceId !== String(instanceId)); this.records.set(String(service), next); return next.length !== list.length; }
  async list(service, options = {}) { const states = options.states ? new Set(options.states) : null; return [...(this.records.get(String(service)) || [])].filter((entry) => !states || states.has(entry.state)); }
  async servicesList() { return [...this.records.keys()].sort(); }
  watch() { return () => {}; }
  health() { return { ok: true, ready: true, driver: 'static', services: this.records.size, instances: [...this.records.values()].reduce((sum, list) => sum + list.length, 0) }; }
  snapshot() { return { ...this.health(), records: Object.fromEntries([...this.records].map(([service, entries]) => [service, entries.map((entry) => entry.toJSON())])) }; }
  async close() {}
}
export default StaticServiceRegistry;
