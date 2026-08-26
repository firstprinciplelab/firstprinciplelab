'use strict';

import { deepMerge, deepFreeze, cloneValue } from './utilities.mjs';
import { resolveCompatibilityProfile } from './CompatibilityProfile.mjs';
import { PhoneConfigurationError } from '../errors/index.mjs';

export const DEFAULT_CONFIGURATION = Object.freeze({
  profile: 'v1',
  defaultProvider: null,
  providers: {},
  fallbackProviders: [],
  routing: { strategy: 'ordered', weighted: { weights: {} }, costAware: { costs: {} }, geo: { routes: {} }, sticky: { enabled: false, ttlMs: 86_400_000 } },
  retry: { attempts: 3, baseDelayMs: 1000, maxDelayMs: 30_000, factor: 2, jitter: 0.2, maxElapsedMs: 0 },
  transport: { connectTimeoutMs: 10_000, responseTimeoutMs: 30_000, totalTimeoutMs: 45_000, maxRequestBytes: 2 * 1024 * 1024, maxResponseBytes: 2 * 1024 * 1024, agent: { keepAlive: true, maxSockets: 64, maxFreeSockets: 16 } },
  rateLimit: { enabled: true, limit: 60, intervalMs: 60_000, maxPending: 10_000, maxWaitMs: 0 },
  providerRateLimits: {},
  circuitBreaker: { enabled: true, failureThreshold: 5, successThreshold: 2, openMs: 30_000, halfOpenMaxCalls: 1 },
  bulkhead: { concurrency: 32, maxQueue: 1000 },
  idempotency: { enabled: true, ttlMs: 86_400_000, maxEntries: 100_000, prefix: 'phone:' },
  queue: { enabled: false, concurrency: 4, pollMs: 250, leaseMs: 30_000, maxAttempts: 5, maxJobs: 100_000 },
  outbox: { enabled: false },
  scheduling: { durable: false },
  receipts: { requireVerification: false, ttlMs: 86_400_000, maxEntries: 1_000_000 },
  webhooks: { replayWindowMs: 300_000, maxReplayEntries: 100_000 },
  verification: { enabled: true, digits: 6, ttlMs: 300_000, maxAttempts: 5, resendCooldownMs: 30_000 },
  security: {
    phoneNumbers: { strict: false, defaultCountryCode: null, maxLength: 32 },
    media: { allowedProtocols: ['https:'], allowPrivateHosts: false, maxUrls: 10, maxUrlBytes: 16 * 1024 },
    limits: { maxMessageBytes: 64 * 1024, maxSegments: 20, maxMetadataBytes: 32 * 1024, maxRecipients: 1000 },
  },
  policies: {
    consent: { required: false },
    quietHours: { enabled: false, startHour: 21, endHour: 8, timeZone: 'UTC', mode: 'reject' },
    tenantQuota: { enabled: false, limit: 10_000, intervalMs: 86_400_000 },
    destinations: { allowPrefixes: [], denyPrefixes: [] },
    suppressions: { maxEntries: 1_000_000 },
  },
  metrics: { enabled: true, prefix: 'rawnode_phone', maxSeries: 2048 },
  audit: { enabled: false, maxEntries: 1000 },
  hooks: { errorPolicy: 'isolate-after-accept' },
  health: { providerTimeoutMs: 2000 },
  deliveryDeadlineMs: 120_000,
});

function legacyPatch(options = {}) {
  const patch = {};
  if (options.retryOptions) patch.retry = { attempts: options.retryOptions.attempts, baseDelayMs: options.retryOptions.delay, strategy: 'linear', jitter: 0 };
  if (options.rateLimit) patch.rateLimit = { ...options.rateLimit, intervalMs: options.rateLimit.intervalMs ?? options.rateLimit.interval };
  if (options.metricsUpdateCallback) patch.metricsUpdateCallback = options.metricsUpdateCallback;
  if (options.alertCallback) patch.alertCallback = options.alertCallback;
  if (options.logger) patch.logger = options.logger;
  if (options.loggerOptions) patch.loggerOptions = options.loggerOptions;
  if (options.customProviders) patch.customProviders = options.customProviders;
  if (options.providerInstances) patch.providerInstances = options.providerInstances;
  return patch;
}

export function normalizeConfiguration(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new PhoneConfigurationError('Phone configuration must be an object');
  const profile = resolveCompatibilityProfile(options.profile || 'v1', options.compatibility || {});
  let config = deepMerge(DEFAULT_CONFIGURATION, options);
  config = deepMerge(config, legacyPatch(options));
  config.profile = profile;
  config.security.phoneNumbers.strict = options.security?.phoneNumbers?.strict ?? profile.strictValidation;
  config.retry.strategy = options.retry?.strategy || options.retryOptions?.strategy || profile.retryStrategy;
  config.retry.classification = options.retry?.classification || profile.retryClassification;
  config.scheduling.durable = options.scheduling?.durable ?? profile.durableScheduling;
  config.receipts.requireVerification = options.receipts?.requireVerification ?? profile.requireWebhookVerification;
  config.audit.enabled = options.audit?.enabled ?? profile.audit;
  config.hooks.errorPolicy = options.hooks?.errorPolicy || profile.hookErrorPolicy;
  if (!config.providers || typeof config.providers !== 'object') throw new PhoneConfigurationError("Configuration must include a 'providers' object");
  if (!config.defaultProvider) throw new PhoneConfigurationError("Configuration must specify a 'defaultProvider'");
  if (!Object.keys(config.providers).length && !Object.keys(config.providerInstances || {}).length) throw new PhoneConfigurationError('At least one phone provider must be configured');
  return profile.freezeConfiguration ? deepFreeze(config) : config;
}

export class Configuration {
  constructor(options = {}) { this.value = normalizeConfiguration(options); }
  get(path, fallback = undefined) { const parts = String(path || '').split('.').filter(Boolean); let current = this.value; for (const part of parts) { if (current == null || !Object.prototype.hasOwnProperty.call(current, part)) return fallback; current = current[part]; } return current; }
  all() { return cloneValue(this.value); }
}

export default Configuration;
