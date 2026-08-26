'use strict';

import { deepFreeze } from '../support.js';

export class FederationProviderRegistry {
  constructor(options = {}) {
    this.providers = new Map();
    this.frozen = false;
    for (const [name, provider] of Object.entries(options.providers || {})) this.register(name, provider);
  }

  register(name, provider, options = {}) {
    if (this.frozen) throw Object.assign(new Error('Federation provider registry is frozen.'), { code: 'AUTH_FEDERATION_REGISTRY_FROZEN' });
    const key = String(name);
    if (!provider || typeof provider.begin !== 'function' || typeof provider.callback !== 'function') throw new TypeError('Federation provider must expose begin() and callback().');
    if (this.providers.has(key) && options.replace !== true) throw Object.assign(new Error(`Federation provider [${key}] is already registered.`), { code: 'AUTH_FEDERATION_DUPLICATE' });
    this.providers.set(key, provider);
    return this;
  }

  get(name) { return this.providers.get(String(name)) || null; }
  has(name) { return this.providers.has(String(name)); }
  names() { return Object.freeze([...this.providers.keys()].sort()); }
  freeze() { this.frozen = true; return this; }
  begin(name, context = {}, options = {}) { const provider = this.require(name); return provider.begin(context, options); }
  callback(name, context = {}, options = {}) { const provider = this.require(name); return provider.callback(context, options); }
  unlink(name, principal, options = {}) { const provider = this.require(name); if (typeof provider.unlink !== 'function') throw Object.assign(new Error(`Federation provider [${name}] cannot unlink identities.`), { code: 'AUTH_FEDERATION_UNLINK_UNSUPPORTED' }); return provider.unlink(principal, options); }
  require(name) { const provider = this.get(name); if (!provider) throw Object.assign(new Error(`Federation provider [${name}] is not registered.`), { code: 'AUTH_FEDERATION_PROVIDER_MISSING' }); return provider; }
  snapshot() { return deepFreeze({ frozen: this.frozen, providers: this.names().map((name) => ({ name, capabilities: [...(this.get(name)?.capabilities || [])] })) }); }
  async close() { for (const provider of this.providers.values()) await provider.close?.(); this.providers.clear(); }
}

export class FederationProvider {
  constructor(options = {}) { this.options = options; this.capabilities = Object.freeze([...(options.capabilities || ['login'])]); }
  async begin() { throw new Error('FederationProvider.begin() must be implemented.'); }
  async callback() { throw new Error('FederationProvider.callback() must be implemented.'); }
}
export default FederationProviderRegistry;
