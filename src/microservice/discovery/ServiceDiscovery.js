'use strict';

import { DiscoveryError, ServiceNotFoundError } from '../errors/MicroserviceError.js';
import { versionsCompatible } from '../support/safe.js';

export class ServiceDiscovery {
  constructor(registry, options = {}) {
    if (!registry) throw new TypeError('ServiceDiscovery requires a registry.');
    this.registry = registry;
    this.cacheTtlMs = Math.max(0, Number(options.cacheTtlMs ?? 1_000));
    this.staleWhileRevalidateMs = Math.max(0, Number(options.staleWhileRevalidateMs ?? 5_000));
    this.negativeTtlMs = Math.max(0, Number(options.negativeTtlMs ?? 500));
    this.required = options.required === true;
    this.failClosed = options.failClosed === true;
    this.allowStale = options.allowStale !== false;
    this.includeDegraded = options.includeDegraded === true;
    this.cache = new Map();
    this.inflight = new Map();
    this.watchers = new Map();
    this.closed = false;
    this.stats = {
      hits: 0, misses: 0, stale: 0, staleRejected: 0,
      refreshes: 0, errors: 0, incompatible: 0, degradedExcluded: 0,
    };
  }

  async resolve(service, options = {}) {
    if (this.closed) throw new DiscoveryError('Service discovery is closed.', { code: 'MICROSERVICE_DISCOVERY_CLOSED' });
    const key = String(service);
    const now = Date.now();
    const cached = this.cache.get(key);
    const failClosed = options.failClosed ?? this.failClosed;
    const allowStale = options.allowStale ?? this.allowStale;

    if (cached && cached.expiresAt > now && options.refresh !== true) {
      this.stats.hits++;
      return this.requiredResult(key, this.filter(cached.instances, options), options);
    }
    if (cached && cached.staleUntil > now && options.refresh !== true && allowStale && !failClosed) {
      this.stats.stale++;
      void this.refresh(key, { failClosed, allowStale }).catch(() => {});
      return this.requiredResult(key, this.filter(cached.instances, options), options);
    }
    if (cached && cached.staleUntil > now) this.stats.staleRejected++;

    this.stats.misses++;
    const instances = await this.refresh(key, { failClosed, allowStale });
    return this.requiredResult(key, this.filter(instances, options), options);
  }

  filter(instances, options = {}) {
    const now = Date.now();
    const transports = options.transports ? new Set(options.transports) : null;
    const includeDraining = options.includeDraining === true;
    const includeDegraded = options.includeDegraded ?? this.includeDegraded;
    const expectedVersion = options.expectedVersion || null;
    const expectedContractHash = options.expectedContractHash || null;
    const versionPolicy = options.versionPolicy || 'major';
    const requireServiceVersion = options.requireServiceVersion === true;
    const requireContractHash = options.requireContractHash === true;
    const output = [];

    for (const instance of instances || []) {
      if (!instance?.live?.(now)) continue;
      if (instance.state === 'degraded' && !includeDegraded) { this.stats.degradedExcluded++; continue; }
      if (!(instance.state === 'ready' || (includeDegraded && instance.state === 'degraded') || (includeDraining && instance.state === 'draining'))) continue;
      if (transports && ![...transports].some((transport) => !!instance.endpoint(transport))) continue;
      if (requireServiceVersion && !instance.version) { this.stats.incompatible++; continue; }
      if (expectedVersion && instance.version && !versionsCompatible(expectedVersion, instance.version, versionPolicy)) { this.stats.incompatible++; continue; }
      if (requireContractHash && !instance.contractHash) { this.stats.incompatible++; continue; }
      if (expectedContractHash && instance.contractHash && instance.contractHash !== expectedContractHash) { this.stats.incompatible++; continue; }
      output.push(instance);
    }
    return output;
  }

  requiredResult(service, instances, options = {}) {
    const required = options.required ?? this.required;
    if (!instances.length && required) {
      throw new ServiceNotFoundError(service, {
        code: 'MICROSERVICE_NO_HEALTHY_INSTANCES',
        details: {
          expectedVersion: options.expectedVersion || null,
          expectedContractHash: options.expectedContractHash || null,
        },
      });
    }
    return instances;
  }

  async refresh(service, options = {}) {
    if (this.inflight.has(service)) return await this.inflight.get(service);
    const failClosed = options.failClosed ?? this.failClosed;
    const allowStale = options.allowStale ?? this.allowStale;
    const operation = Promise.resolve(
      this.registry.list(service, { states: ['ready', 'degraded', 'starting', 'draining'] }),
    )
      .then((instances) => {
        const now = Date.now();
        const ttl = instances.length ? this.cacheTtlMs : this.negativeTtlMs;
        this.cache.set(service, {
          instances,
          fetchedAt: now,
          expiresAt: now + ttl,
          staleUntil: now + ttl + (allowStale ? this.staleWhileRevalidateMs : 0),
        });
        this.stats.refreshes++;
        return instances;
      })
      .catch((error) => {
        this.stats.errors++;
        const cached = this.cache.get(service);
        if (allowStale && !failClosed && cached && cached.staleUntil > Date.now()) return cached.instances;
        throw new DiscoveryError(`Discovery refresh failed for '${service}'.`, {
          cause: error,
          service,
          code: 'MICROSERVICE_DISCOVERY_REFRESH_FAILED',
        });
      })
      .finally(() => this.inflight.delete(service));
    this.inflight.set(service, operation);
    return await operation;
  }

  invalidate(service = null) { if (service == null) this.cache.clear(); else this.cache.delete(String(service)); }
  watch(service, listener) {
    const key = String(service);
    const listenersKey = `${key}:listeners`;
    if (!this.watchers.has(key)) {
      this.watchers.set(key, this.registry.watch?.(key, () => {
        this.invalidate(key);
        for (const callback of this.watchers.get(listenersKey) || []) callback(key);
      }) || (() => {}));
    }
    const listeners = this.watchers.get(listenersKey) || new Set();
    listeners.add(listener);
    this.watchers.set(listenersKey, listeners);
    return () => {
      listeners.delete(listener);
      if (!listeners.size) {
        this.watchers.get(key)?.();
        this.watchers.delete(key);
        this.watchers.delete(listenersKey);
      }
    };
  }

  health() {
    const registry = this.registry.health?.() || null;
    return {
      ok: !this.closed && registry?.ok !== false,
      ready: !this.closed && registry?.ready !== false,
      failClosed: this.failClosed,
      allowStale: this.allowStale,
      includeDegraded: this.includeDegraded,
      cacheEntries: this.cache.size,
      inflight: this.inflight.size,
      stats: { ...this.stats },
      registry,
    };
  }
  snapshot() {
    return {
      ...this.health(),
      cache: Object.fromEntries([...this.cache].map(([service, value]) => [service, {
        count: value.instances.length,
        fetchedAt: value.fetchedAt,
        expiresAt: value.expiresAt,
        staleUntil: value.staleUntil,
      }])),
    };
  }
  async close() {
    this.closed = true;
    for (const [key, cleanup] of this.watchers) if (!key.endsWith(':listeners')) cleanup?.();
    this.watchers.clear();
    this.cache.clear();
    this.inflight.clear();
  }
}

export default ServiceDiscovery;
