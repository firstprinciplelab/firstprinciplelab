'use strict';

import { TransportError } from '../errors/MicroserviceError.js';

export class TransportRegistry {
  constructor() { this.adapters = new Map(); this.frozen = false; this.prepared = false; }

  register(adapter, options = {}) {
    if (this.frozen) throw new TransportError('Transport registry is frozen.', { code: 'MICROSERVICE_TRANSPORTS_FROZEN' });
    if (!adapter?.name || typeof adapter.call !== 'function') throw new TypeError('Transport adapter must expose name and call().');
    if (this.adapters.has(adapter.name) && options.replace !== true) throw new TransportError(`Transport '${adapter.name}' already exists.`, { code: 'MICROSERVICE_TRANSPORT_DUPLICATE' });
    this.adapters.set(adapter.name, adapter);
    return adapter;
  }

  get(name, options = {}) {
    const adapter = this.adapters.get(String(name));
    if (!adapter && options.required !== false) throw new TransportError(`Transport '${name}' is unavailable.`, { code: 'MICROSERVICE_TRANSPORT_UNAVAILABLE' });
    return adapter || null;
  }

  supportedNames(instance, allowed = [], options = {}) {
    const names = allowed.length ? allowed : Object.keys(instance?.endpoints || {});
    return names.filter((name) => {
      const adapter = this.adapters.get(name);
      return adapter && adapter.supports(instance, options);
    });
  }

  select(instance, allowed = [], options = {}) {
    const names = this.supportedNames(instance, allowed, options);
    if (options.preferred && names.includes(options.preferred)) return this.adapters.get(options.preferred);
    if (names.length) return this.adapters.get(names[0]);
    throw new TransportError(`No compatible transport is available for '${instance?.service || 'service'}'.`, {
      code: 'MICROSERVICE_TRANSPORT_NOT_SELECTABLE',
      service: instance?.service,
      endpoint: instance?.instanceId,
      details: { allowed: allowed.length ? allowed : Object.keys(instance?.endpoints || {}), available: [...this.adapters.keys()] },
    });
  }

  list() { return [...this.adapters.values()]; }

  async prepare(options = {}) {
    if (this.prepared && options.refresh !== true) return this;
    for (const adapter of this.list()) await adapter.prepare?.(options);
    this.prepared = true;
    return this;
  }

  freeze() { this.frozen = true; return this; }

  health() {
    const adapters = this.list().map((adapter) => adapter.health?.() || { ok: true, name: adapter.name });
    return { ok: adapters.every((entry) => entry.ok !== false), ready: adapters.some((entry) => entry.ready !== false), frozen: this.frozen, prepared: this.prepared, adapters };
  }
  snapshot() { return { ...this.health(), adapters: this.list().map((adapter) => adapter.snapshot?.() || adapter.health?.()) }; }
  async close() { await Promise.allSettled(this.list().map((adapter) => adapter.close?.())); this.adapters.clear(); this.prepared = false; }
}

export default TransportRegistry;
