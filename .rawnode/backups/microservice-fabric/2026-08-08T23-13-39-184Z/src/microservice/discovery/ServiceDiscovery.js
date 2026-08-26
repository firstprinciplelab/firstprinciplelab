'use strict';

import { DiscoveryError, ServiceNotFoundError } from '../errors/MicroserviceError.js';

export class ServiceDiscovery {
  constructor(registry, options = {}) {
    if (!registry) throw new TypeError('ServiceDiscovery requires a registry.');
    this.registry = registry;
    this.cacheTtlMs = Math.max(0, Number(options.cacheTtlMs ?? 1_000));
    this.staleWhileRevalidateMs = Math.max(0, Number(options.staleWhileRevalidateMs ?? 5_000));
    this.negativeTtlMs = Math.max(0, Number(options.negativeTtlMs ?? 500));
    this.required = options.required === true;
    this.cache = new Map(); this.inflight = new Map(); this.watchers = new Map(); this.closed = false;
    this.stats = { hits: 0, misses: 0, stale: 0, refreshes: 0, errors: 0 };
  }
  async resolve(service, options = {}) {
    if (this.closed) throw new DiscoveryError('Service discovery is closed.', { code: 'MICROSERVICE_DISCOVERY_CLOSED' });
    const key = String(service); const now = Date.now(); const cached = this.cache.get(key);
    if (cached && cached.expiresAt > now && options.refresh !== true) { this.stats.hits++; return filter(cached.instances, options); }
    if (cached && cached.staleUntil > now && options.refresh !== true) { this.stats.stale++; void this.refresh(key).catch(() => {}); return filter(cached.instances, options); }
    this.stats.misses++; const instances = await this.refresh(key); const selected = filter(instances, options);
    if (!selected.length && options.required !== false && this.required) throw new ServiceNotFoundError(key, { code: 'MICROSERVICE_NO_HEALTHY_INSTANCES' });
    return selected;
  }
  async refresh(service) {
    if (this.inflight.has(service)) return await this.inflight.get(service);
    const operation = Promise.resolve(this.registry.list(service, { states: ['ready', 'degraded', 'starting', 'draining'] }))
      .then((instances) => { const now = Date.now(); const ttl = instances.length ? this.cacheTtlMs : this.negativeTtlMs; this.cache.set(service, { instances, fetchedAt: now, expiresAt: now + ttl, staleUntil: now + ttl + this.staleWhileRevalidateMs }); this.stats.refreshes++; return instances; })
      .catch((error) => { this.stats.errors++; const cached = this.cache.get(service); if (cached && cached.staleUntil > Date.now()) return cached.instances; throw new DiscoveryError(`Discovery refresh failed for '${service}'.`, { cause: error, service, code: 'MICROSERVICE_DISCOVERY_REFRESH_FAILED' }); })
      .finally(() => this.inflight.delete(service));
    this.inflight.set(service, operation); return await operation;
  }
  invalidate(service = null) { if (service == null) this.cache.clear(); else this.cache.delete(String(service)); }
  watch(service, listener) {
    const key = String(service); const listenersKey = `${key}:listeners`;
    if (!this.watchers.has(key)) this.watchers.set(key, this.registry.watch?.(key, () => { this.invalidate(key); for (const callback of this.watchers.get(listenersKey) || []) callback(key); }) || (() => {}));
    const listeners = this.watchers.get(listenersKey) || new Set(); listeners.add(listener); this.watchers.set(listenersKey, listeners);
    return () => { listeners.delete(listener); if (!listeners.size) { this.watchers.get(key)?.(); this.watchers.delete(key); this.watchers.delete(listenersKey); } };
  }
  health() { return { ok: !this.closed && (this.registry.health?.().ok !== false), ready: !this.closed && (this.registry.health?.().ready !== false), cacheEntries: this.cache.size, inflight: this.inflight.size, stats: { ...this.stats }, registry: this.registry.health?.() || null }; }
  snapshot() { return { ...this.health(), cache: Object.fromEntries([...this.cache].map(([service, value]) => [service, { count: value.instances.length, fetchedAt: value.fetchedAt, expiresAt: value.expiresAt, staleUntil: value.staleUntil }])) }; }
  async close() { this.closed = true; for (const [key, cleanup] of this.watchers) if (!key.endsWith(':listeners')) cleanup?.(); this.watchers.clear(); this.cache.clear(); this.inflight.clear(); }
}
function filter(instances, options) {
  const now = Date.now(); const transports = options.transports ? new Set(options.transports) : null;
  const includeDraining = options.includeDraining === true; const includeDegraded = options.includeDegraded !== false;
  return (instances || []).filter((instance) => instance.live(now)
    && (instance.state === 'ready' || (includeDegraded && instance.state === 'degraded') || (includeDraining && instance.state === 'draining'))
    && (!transports || [...transports].some((transport) => !!instance.endpoint(transport))));
}
export default ServiceDiscovery;
