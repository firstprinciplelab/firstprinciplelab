"use strict";

const { normalizeProviderName } = require('../support/utilities.cjs');
const { PhoneConfigurationError } = require('../errors/index.cjs');
const { LegacyProviderAdapter } = require('./LegacyProviderAdapter.cjs');
const { TwilioProvider } = require('./TwilioProvider.cjs');
const { VonageProvider } = require('./VonageProvider.cjs');
const { BandwidthProvider } = require('./BandwidthProvider.cjs');
const { PlivoProvider } = require('./PlivoProvider.cjs');
const { InfobipProvider } = require('./InfobipProvider.cjs');
const { TelnyxProvider } = require('./TelnyxProvider.cjs');
const { MessageBirdProvider } = require('./MessageBirdProvider.cjs');
const { NullProvider } = require('./NullProvider.cjs');
const { LogProvider } = require('./LogProvider.cjs');

class ProviderRegistry {
  constructor(options = {}) {
    this.factories = new Map();
    this.aliases = new Map();
    if (options.builtins !== false) this.registerBuiltins();
  }

  registerBuiltins() {
    this.register('twilio', TwilioProvider);
    this.register('vonage', VonageProvider, { aliases: ['nexmo'] });
    this.register('bandwidth', BandwidthProvider, { aliases: ['bandwith'] });
    this.register('plivo', PlivoProvider);
    this.register('infobip', InfobipProvider);
    this.register('telnyx', TelnyxProvider);
    this.register('messagebird', MessageBirdProvider, { aliases: ['message-bird'] });
    this.register('null', NullProvider);
    this.register('log', LogProvider);
    return this;
  }

  register(name, provider, options = {}) {
    const key = normalizeProviderName(name);
    if (!key) throw new PhoneConfigurationError('Provider name is required.');
    if (this.factories.has(key) && options.replace !== true) throw new PhoneConfigurationError(`Provider already registered: ${key}`);
    this.factories.set(key, { provider, capabilities: options.capabilities || provider?.capabilities || null });
    for (const alias of options.aliases || []) this.aliases.set(normalizeProviderName(alias), key);
    return this;
  }

  alias(alias, target) {
    const targetKey = this.resolveName(target);
    if (!this.factories.has(targetKey)) throw new PhoneConfigurationError(`Cannot alias missing provider: ${target}`);
    this.aliases.set(normalizeProviderName(alias), targetKey);
    return this;
  }

  resolveName(name) {
    const key = normalizeProviderName(name);
    return this.aliases.get(key) || key;
  }

  has(name) { return this.factories.has(this.resolveName(name)); }
  names() { return Array.from(this.factories.keys()); }

  create(name, config = {}, context = {}) {
    const key = this.resolveName(name);
    const entry = this.factories.get(key);
    if (!entry) throw new PhoneConfigurationError(`Unsupported provider: ${name}`);
    const Candidate = entry.provider;
    let instance;
    if (Candidate && typeof Candidate.send === 'function' && typeof Candidate !== 'function') instance = Candidate;
    else if (Candidate && typeof Candidate.sendSMS === 'function' && typeof Candidate !== 'function') instance = Candidate;
    else if (typeof Candidate === 'function') {
      try { instance = new Candidate(config, { ...context, name: key }); }
      catch (firstError) {
        try { instance = new Candidate(config, context.logger); }
        catch { throw firstError; }
      }
    } else throw new PhoneConfigurationError(`Provider factory is invalid: ${name}`);
    if (typeof instance.send === 'function') {
      instance.name ||= key;
      return instance;
    }
    if (typeof instance.sendSMS === 'function') return new LegacyProviderAdapter(key, instance, { capabilities: entry.capabilities });
    throw new PhoneConfigurationError(`Provider ${name} must expose send() or sendSMS().`);
  }
}

module.exports = { ProviderRegistry };
