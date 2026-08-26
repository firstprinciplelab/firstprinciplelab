'use strict';

import { normalizeName } from '../support/utilities.mjs';
import { PhoneConfigurationError } from '../errors/index.mjs';
import { assertProviderContract } from '../contracts/index.mjs';
import { LegacyProviderAdapter } from './LegacyProviderAdapter.mjs';
import { TwilioProvider } from './twilio/TwilioProvider.mjs';
import { VonageProvider } from './vonage/VonageProvider.mjs';
import { BandwidthProvider } from './bandwidth/BandwidthProvider.mjs';
import { PlivoProvider } from './plivo/PlivoProvider.mjs';
import { InfobipProvider } from './infobip/InfobipProvider.mjs';
import { TelnyxProvider } from './telnyx/TelnyxProvider.mjs';
import { MessageBirdProvider } from './message-bird/MessageBirdProvider.mjs';
import { NullProvider } from './null/NullProvider.mjs';
import { LogProvider } from './log/LogProvider.mjs';

const BUILT_INS = [TwilioProvider, VonageProvider, BandwidthProvider, PlivoProvider, InfobipProvider, TelnyxProvider, MessageBirdProvider, NullProvider, LogProvider];

export class ProviderRegistry {
  constructor(options = {}) {
    this.definitions = new Map();
    this.aliases = new Map();
    this.instances = new Map();
    this.duplicatePolicy = options.duplicatePolicy || 'reject';
    this.context = options.context || {};
    for (const Provider of BUILT_INS) this.register(Provider.providerName, Provider, { aliases: Provider.aliases, replace: true });
    for (const [name, definition] of Object.entries(options.customProviders || {})) this.register(name, definition, { replace: options.replaceCustom === true });
    for (const [name, instance] of Object.entries(options.providerInstances || {})) this.registerInstance(name, instance, { replace: true });
  }

  register(name, definition, options = {}) {
    const canonical = normalizeName(name);
    if (!canonical) throw new PhoneConfigurationError('Provider name is required');
    if (this.definitions.has(canonical) && options.replace !== true && this.duplicatePolicy === 'reject') throw new PhoneConfigurationError(`Phone provider is already registered: ${canonical}`, { code: 'PHONE_PROVIDER_DUPLICATE' });
    this.definitions.set(canonical, definition);
    this.aliases.set(canonical, canonical);
    for (const alias of options.aliases || definition?.aliases || []) this.aliases.set(normalizeName(alias), canonical);
    return this;
  }

  registerInstance(name, instance, options = {}) {
    const canonical = normalizeName(name);
    if (this.instances.has(canonical) && options.replace !== true) throw new PhoneConfigurationError(`Phone provider instance is already registered: ${canonical}`);
    const provider = typeof instance.send === 'function' ? instance : new LegacyProviderAdapter(canonical, instance, options);
    provider.name ||= canonical;
    this.instances.set(canonical, provider);
    this.aliases.set(canonical, canonical);
    return this;
  }

  canonical(name) { return this.aliases.get(normalizeName(name)) || normalizeName(name); }
  has(name) { const key = this.canonical(name); return this.instances.has(key) || this.definitions.has(key); }

  resolve(name, config = {}, context = {}) {
    const canonical = this.canonical(name);
    if (this.instances.has(canonical)) return this.instances.get(canonical);
    const definition = this.definitions.get(canonical);
    if (!definition) throw new PhoneConfigurationError(`Unsupported phone provider: ${name}`, { code: 'PHONE_PROVIDER_UNSUPPORTED', details: { provider: name } });
    let provider;
    if (typeof definition === 'function') {
      try { provider = new definition(config, { ...this.context, ...context }); }
      catch (error) {
        if (/class constructor/i.test(error?.message || '')) throw error;
        provider = definition(config, { ...this.context, ...context });
      }
    } else if (definition && typeof definition.create === 'function') provider = definition.create(config, { ...this.context, ...context });
    else provider = definition;
    if (provider && typeof provider.sendSMS === 'function' && typeof provider.send !== 'function') provider = new LegacyProviderAdapter(canonical, provider, { capabilities: definition.capabilities });
    provider.name ||= canonical;
    assertProviderContract(provider);
    this.instances.set(canonical, provider);
    return provider;
  }

  configure(configs = {}, context = {}) {
    const configured = new Map();
    for (const [name, config] of Object.entries(configs || {})) configured.set(this.canonical(name), this.resolve(name, config, context));
    return configured;
  }

  names() { return Array.from(new Set([...this.definitions.keys(), ...this.instances.keys()])); }
  aliasesFor(name) { const canonical = this.canonical(name); return Array.from(this.aliases.entries()).filter(([, value]) => value === canonical).map(([alias]) => alias); }
  snapshot() {
    return this.names().map((name) => {
      const instance = this.instances.get(name);
      return { name, aliases: this.aliasesFor(name), configured: !!instance, capabilities: instance ? Array.from(instance.capabilities?.() || []) : Array.from(this.definitions.get(name)?.providerCapabilities || []) };
    });
  }
  async close() { await Promise.allSettled(Array.from(this.instances.values(), (provider) => provider.close?.())); }
}

export { BUILT_INS };
export default ProviderRegistry;
