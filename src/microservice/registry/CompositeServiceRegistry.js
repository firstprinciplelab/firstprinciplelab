'use strict';

export class CompositeServiceRegistry {
  constructor(registries = [], options = {}) { this.registries = registries.filter(Boolean); this.writeIndex = Math.max(0, Number(options.writeIndex) || 0); }
  writer() { return this.registries[this.writeIndex] || this.registries[0] || null; }
  async register(instance, options) { return await this.writer()?.register(instance, options); }
  async renew(service, instanceId, patch, options) { return await this.writer()?.renew(service, instanceId, patch, options); }
  async deregister(service, instanceId) { const results = await Promise.allSettled(this.registries.map((registry) => registry.deregister?.(service, instanceId))); return results.some((result) => result.status === 'fulfilled' && result.value); }
  async list(service, options = {}) { const batches = await Promise.allSettled(this.registries.map((registry) => registry.list(service, options))); const byId = new Map(); for (const batch of batches) if (batch.status === 'fulfilled') for (const instance of batch.value || []) { const existing = byId.get(instance.instanceId); if (!existing || instance.updatedAt > existing.updatedAt) byId.set(instance.instanceId, instance); } return [...byId.values()]; }
  async servicesList() { const batches = await Promise.allSettled(this.registries.map((registry) => registry.servicesList?.())); return [...new Set(batches.flatMap((batch) => batch.status === 'fulfilled' ? batch.value || [] : []))].sort(); }
  watch(service, listener) { const cleanups = this.registries.map((registry) => registry.watch?.(service, listener)).filter(Boolean); return () => cleanups.forEach((cleanup) => cleanup()); }
  health() { const children = this.registries.map((registry) => registry.health?.() || { ok: true }); return { ok: children.some((entry) => entry.ok !== false), ready: children.some((entry) => entry.ready !== false), driver: 'composite', children }; }
  snapshot() { return { ...this.health(), registries: this.registries.map((registry) => registry.snapshot?.() || registry.health?.()) }; }
  async close() { await Promise.allSettled(this.registries.map((registry) => registry.close?.())); }
}
export default CompositeServiceRegistry;
