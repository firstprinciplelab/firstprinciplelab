'use strict';

import { PaymentConfigurationError } from '../errors/PaymentError.mjs';

export class ProviderRegistry {
  constructor(options = {}) {
    this.providers = new Map();
    this.descriptors = new Map();
    this.duplicatePolicy = options.duplicatePolicy || 'reject';
  }

  register(name, providerOrFactory, descriptor = {}) {
    const normalized = String(name || providerOrFactory?.name || providerOrFactory?.constructor?.providerName || '').trim().toLowerCase();
    if (!normalized) throw new PaymentConfigurationError('Payment providers require a non-empty name.');
    if (this.providers.has(normalized) && this.duplicatePolicy !== 'replace' && descriptor.replace !== true) {
      throw new PaymentConfigurationError(`Payment provider [${normalized}] is already registered.`);
    }

    const isFactory = typeof providerOrFactory === 'function' && typeof providerOrFactory.execute !== 'function';
    if (!isFactory && (!providerOrFactory || typeof providerOrFactory.execute !== 'function')) {
      throw new PaymentConfigurationError(`Payment provider [${normalized}] must expose execute() or be a provider factory.`);
    }

    const entry = {
      factory: isFactory ? providerOrFactory : null,
      instance: isFactory ? null : providerOrFactory,
    };
    if (entry.instance) entry.instance.name = normalized;
    this.providers.set(normalized, entry);
    this.descriptors.set(normalized, Object.freeze({
      name: normalized,
      version: descriptor.version || entry.instance?.version || '1',
      capabilities: Array.from(descriptor.capabilities || entry.instance?.capabilities || []),
      source: descriptor.source || 'runtime',
      lazy: isFactory,
      ...descriptor,
      replace: undefined,
    }));
    return this;
  }

  extend(name, factory, options = {}) {
    return this.register(name, factory, { ...options, source: options.source || 'extension', replace: options.replace === true });
  }

  has(name) { return this.providers.has(String(name).toLowerCase()); }

  get(name, context = {}) {
    const normalized = String(name || '').toLowerCase();
    const entry = this.providers.get(normalized);
    if (!entry) {
      throw new PaymentConfigurationError(`Payment provider ${name} not configured.`, {
        code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
        details: { provider: name, configured: this.names() },
      });
    }
    if (!entry.instance) {
      const instance = entry.factory(context);
      if (!instance || typeof instance.execute !== 'function') {
        throw new PaymentConfigurationError(`Payment provider factory [${normalized}] did not return a provider instance.`);
      }
      instance.name = normalized;
      entry.instance = instance;
      const descriptor = this.descriptors.get(normalized);
      this.descriptors.set(normalized, Object.freeze({
        ...descriptor,
        version: instance.version || descriptor.version,
        capabilities: Array.from(instance.capabilities || descriptor.capabilities || []),
      }));
    }
    return entry.instance;
  }

  remove(name) {
    const normalized = String(name).toLowerCase();
    this.descriptors.delete(normalized);
    return this.providers.delete(normalized);
  }

  names() { return Array.from(this.providers.keys()); }
  describe(name) { return this.descriptors.get(String(name).toLowerCase()) || null; }
  list() { return this.names().map((name) => this.describe(name)); }

  async health(context = {}) {
    const entries = await Promise.all(this.names().map(async (name) => {
      try {
        const provider = this.get(name, context);
        return [name, await provider.health(context)];
      } catch (error) {
        return [name, { ok: false, provider: name, status: 'unhealthy', error: error?.message || String(error) }];
      }
    }));
    return Object.fromEntries(entries);
  }

  async close() {
    const instances = Array.from(this.providers.values(), (entry) => entry.instance).filter(Boolean);
    await Promise.allSettled(instances.map((provider) => provider.close?.()));
  }
}

export default ProviderRegistry;
