
'use strict';

import { PhoneConfigurationError } from '../errors/PhoneError.mjs';
import { LegacyProviderAdapter } from './LegacyProviderAdapter.mjs';
import { BUILTIN_PROVIDERS } from './builtin.mjs';

function canonical(name) { return String(name || '').trim().toLowerCase(); }

export class ProviderRegistry {
  constructor(options = {}) {
    this.definitions = new Map();
    this.aliases = new Map();
    this.instances = new Map();
    this.duplicate = options.duplicate || 'reject';
    if (options.builtins !== false) for (const ProviderClass of BUILTIN_PROVIDERS) this.register(ProviderClass);
    for (const [name, provider] of Object.entries(options.providers || {})) this.register(provider, { name, replace: true });
  }

  register(definition, options = {}) {
    const name = canonical(options.name || definition?.providerName || definition?.name || definition?.constructor?.providerName || definition?.constructor?.name);
    if (!name) throw new PhoneConfigurationError('Provider registration requires a name');
    if (this.definitions.has(name) && options.replace !== true && this.duplicate === 'reject') throw new PhoneConfigurationError(`Phone provider already registered: ${name}`);
    this.definitions.set(name, definition);
    for (const alias of options.aliases || definition?.aliases || definition?.constructor?.aliases || []) this.aliases.set(canonical(alias), name);
    return this;
  }

  alias(alias, provider) { this.aliases.set(canonical(alias), this.resolveName(provider)); return this; }
  resolveName(name) { const key = canonical(name); return this.aliases.get(key) || key; }
  has(name) { return this.definitions.has(this.resolveName(name)) || this.instances.has(this.resolveName(name)); }

  create(name, config = {}, context = {}) {
    const key = this.resolveName(name);
    const definition = this.definitions.get(key);
    if (!definition) throw new PhoneConfigurationError(`Unsupported provider: ${name}`);
    let instance;
    if (typeof definition === 'function') {
      const source = Function.prototype.toString.call(definition);
      if (/^class\s/.test(source) || definition.prototype?.send || definition.prototype?.sendSMS) instance = new definition(config, context);
      else instance = definition(config, context);
    } else if (definition && typeof definition.create === 'function') instance = definition.create(config, context);
    else instance = definition;
    if (!instance) throw new PhoneConfigurationError(`Provider factory "${key}" returned no instance`);
    if (typeof instance.send !== 'function' && typeof instance.sendSMS === 'function') instance = new LegacyProviderAdapter(key, instance, config);
    if (typeof instance.send !== 'function') throw new PhoneConfigurationError(`Provider "${key}" must implement send() or sendSMS()`);
    if (!instance.name) instance.name = key;
    return instance;
  }

  configure(configurations = {}, context = {}) {
    for (const [name, config] of Object.entries(configurations)) {
      const key = this.resolveName(name);
      this.instances.set(key, this.create(key, config, context));
    }
    return this;
  }

  set(name, instance) {
    const key = this.resolveName(name);
    this.instances.set(key, typeof instance.send === 'function' ? instance : new LegacyProviderAdapter(key, instance));
    return this;
  }
  get(name) { const key = this.resolveName(name); const value = this.instances.get(key); if (!value) throw new PhoneConfigurationError(`Phone provider is not configured: ${name}`); return value; }
  names() { return Array.from(this.instances.keys()); }
  definitionsList() { return Array.from(this.definitions.keys()); }
  metadata() {
    return this.names().map((name) => {
      const provider = this.instances.get(name);
      return { name, capabilities: [...(provider.capabilities?.() || ['sms'])], configured: true, constructor: provider.constructor?.name || null };
    });
  }
  async close() { await Promise.allSettled(Array.from(this.instances.values(), (provider) => provider.close?.())); this.instances.clear(); }
}

export default ProviderRegistry;
