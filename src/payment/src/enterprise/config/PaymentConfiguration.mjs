'use strict';

import { PaymentConfigurationError } from '../errors/PaymentError.mjs';
import { deepMerge, isPlainObject } from '../support/stable.mjs';
import { resolvePaymentCompatibilityProfile } from './CompatibilityProfile.mjs';
import { paymentDefaults } from './defaults.mjs';

const GLOBAL_KEYS = new Set([
  'profile', 'environment', 'default', 'defaultProvider', 'providers', 'transport',
  'retries', 'circuitBreaker', 'bulkhead', 'queue', 'idempotency', 'cache',
  'webhooks', 'metrics', 'events', 'outbox', 'audit', 'ledger', 'validation', 'security', 'stores', 'tenancy', 'requestTimeout',
]);

function normalizeProviderConfig(name, config, environment) {
  if (!isPlainObject(config)) return config;
  if (isPlainObject(config[environment])) return deepMerge(config, config[environment]);
  if (environment === 'production' && isPlainObject(config.production)) return deepMerge(config, config.production);
  if (environment !== 'production' && isPlainObject(config.sandbox)) return deepMerge(config, config.sandbox);
  return config;
}

function extractLegacyProviders(input, environment) {
  const providers = Object.create(null);
  for (const [key, value] of Object.entries(input || {})) {
    if (GLOBAL_KEYS.has(key)) continue;
    if (isPlainObject(value)) providers[key] = normalizeProviderConfig(key, value, environment);
  }
  return providers;
}

export class PaymentConfiguration {
  constructor(input = {}, options = {}) {
    const base = paymentDefaults(options.env || process.env);
    const environment = input.environment || base.environment;
    const legacyProviders = extractLegacyProviders(input, environment);
    const explicitProviders = isPlainObject(input.providers) ? input.providers : {};

    const merged = deepMerge(base, {
      ...input,
      default: input.default || input.defaultProvider || base.default,
      providers: deepMerge(base.providers, deepMerge(legacyProviders, explicitProviders)),
      transport: deepMerge(base.transport, {
        timeoutMs: input.requestTimeout || input.transport?.timeoutMs || base.transport.timeoutMs,
      }),
    });

    for (const [name, provider] of Object.entries(merged.providers || {})) {
      const explicitlyDisabled = explicitProviders[name]?.enabled === false || legacyProviders[name]?.enabled === false;
      if (provider?.apiKey && !explicitlyDisabled) provider.enabled = true;
    }

    this.values = merged;
    this.profile = resolvePaymentCompatibilityProfile(options.profile || merged.profile || 'v1');
    this.values.profile = this.profile.name;
    if (input?.idempotency?.requiredForWrites === undefined && this.profile.durableStoresRequired) {
      this.values.idempotency.requiredForWrites = true;
    }
    this.validate();
  }

  get(path, fallback = undefined) {
    if (!path) return this.values;
    const parts = String(path).split('.');
    let current = this.values;
    for (const part of parts) {
      if (current == null || typeof current !== 'object' || !(part in current)) return fallback;
      current = current[part];
    }
    return current === undefined ? fallback : current;
  }

  provider(name) {
    return this.get(`providers.${name}`, null);
  }

  toJSON() {
    return this.values;
  }

  validate() {
    const queue = this.get('queue');
    if (!Number.isInteger(queue.concurrency) || queue.concurrency < 1) {
      throw new PaymentConfigurationError('payment.queue.concurrency must be a positive integer.');
    }
    if (!Number.isInteger(queue.maxPending) || queue.maxPending < 0) {
      throw new PaymentConfigurationError('payment.queue.maxPending must be a non-negative integer.');
    }
    if (!['memory', 'redis', 'redis-stream'].includes(String(queue.driver || 'memory'))) {
      throw new PaymentConfigurationError('payment.queue.driver must be memory, redis, or redis-stream.');
    }
    if (!this.get('default')) {
      throw new PaymentConfigurationError('A default payment provider must be configured.');
    }
    return true;
  }

  diagnose() {
    const issues = [];
    const warnings = [];
    const providers = this.get('providers', {});
    const defaultProvider = this.get('default');

    if (!providers[defaultProvider] || providers[defaultProvider].enabled === false) {
      issues.push({ code: 'DEFAULT_PROVIDER_MISSING', message: `Default provider [${defaultProvider}] is not enabled.` });
    }

    for (const [name, provider] of Object.entries(providers)) {
      if (provider?.enabled === false) continue;
      if (!provider?.apiKey && name === 'stripe') {
        const target = this.profile.strictSecrets ? issues : warnings;
        target.push({ code: 'PROVIDER_SECRET_MISSING', provider: name, message: `Provider [${name}] has no API key.` });
      }
    }

    if (this.profile.durableStoresRequired) {
      for (const [store, driver] of Object.entries(this.get('stores', {}))) {
        if (driver === 'memory') warnings.push({
          code: 'MEMORY_STORE_IN_ENTERPRISE_PROFILE',
          store,
          message: `Store [${store}] is memory-backed; use RawMongo or Redis for multi-process durability.`,
        });
      }
    }

    return { ok: issues.length === 0, profile: this.profile.name, issues, warnings };
  }
}

export default PaymentConfiguration;
