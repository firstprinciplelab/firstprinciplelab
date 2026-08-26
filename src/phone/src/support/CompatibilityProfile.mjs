'use strict';

const BASE = Object.freeze({
  name: 'v1',
  strictValidation: false,
  retryClassification: 'legacy',
  retryStrategy: 'linear',
  hookErrorPolicy: 'isolate-after-accept',
  rawLegacyResults: true,
  durableScheduling: false,
  requireWebhookVerification: false,
  requireIdempotencyStore: false,
  requireDistributedRateLimit: false,
  freezeConfiguration: false,
  metrics: true,
  audit: false,
  failOnUnsupportedCapability: true,
});

export const COMPATIBILITY_PROFILES = Object.freeze({
  v1: BASE,
  strict: Object.freeze({
    ...BASE,
    name: 'strict',
    strictValidation: true,
    retryClassification: 'safe',
    retryStrategy: 'exponential',
    durableScheduling: true,
    requireWebhookVerification: true,
    audit: true,
    freezeConfiguration: true,
  }),
  production: Object.freeze({
    ...BASE,
    name: 'production',
    strictValidation: true,
    retryClassification: 'safe',
    retryStrategy: 'decorrelated',
    hookErrorPolicy: 'isolate',
    durableScheduling: true,
    requireWebhookVerification: true,
    requireIdempotencyStore: false,
    requireDistributedRateLimit: false,
    audit: true,
    freezeConfiguration: true,
  }),
});

export function resolveCompatibilityProfile(profile = 'v1', overrides = {}) {
  const name = typeof profile === 'string' ? profile : profile?.name || 'v1';
  const preset = COMPATIBILITY_PROFILES[name];
  if (!preset) throw new TypeError(`Unknown phone compatibility profile: ${name}`);
  const supplied = profile && typeof profile === 'object' ? profile : {};
  return Object.freeze({ ...preset, ...supplied, ...overrides, name });
}

export default resolveCompatibilityProfile;
