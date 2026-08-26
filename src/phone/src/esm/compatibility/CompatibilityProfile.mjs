
'use strict';

const BASE = Object.freeze({
  name: 'v1',
  strictValidation: false,
  normalizePhoneNumbers: false,
  retryAllErrors: true,
  retryStrategy: 'linear',
  retryAmbiguous: true,
  fallbackAfterAmbiguous: true,
  hookErrorPolicy: 'propagate',
  requireWebhookVerification: false,
  durableScheduling: false,
  distributedRateLimitRequired: false,
  idempotencyRequired: false,
  policiesEnabled: false,
  redactLogs: false,
  metricsEnabled: true,
  queueOverflow: 'reject',
});

export const COMPATIBILITY_PROFILES = Object.freeze({
  v1: BASE,
  strict: Object.freeze({
    ...BASE,
    name: 'strict',
    strictValidation: true,
    normalizePhoneNumbers: true,
    retryAllErrors: false,
    retryStrategy: 'exponential',
    retryAmbiguous: false,
    fallbackAfterAmbiguous: false,
    hookErrorPolicy: 'propagate',
    requireWebhookVerification: true,
    idempotencyRequired: false,
    policiesEnabled: true,
    redactLogs: true,
  }),
  production: Object.freeze({
    ...BASE,
    name: 'production',
    strictValidation: true,
    normalizePhoneNumbers: true,
    retryAllErrors: false,
    retryStrategy: 'decorrelated',
    retryAmbiguous: false,
    fallbackAfterAmbiguous: false,
    hookErrorPolicy: 'isolate',
    requireWebhookVerification: true,
    durableScheduling: true,
    distributedRateLimitRequired: false,
    idempotencyRequired: false,
    policiesEnabled: true,
    redactLogs: true,
  }),
});

export function resolveCompatibilityProfile(profile = 'v1', overrides = {}) {
  const name = typeof profile === 'string' ? profile : profile?.name || 'v1';
  const preset = COMPATIBILITY_PROFILES[name];
  if (!preset) throw new Error(`Unknown phone compatibility profile: ${name}`);
  const supplied = profile && typeof profile === 'object' ? profile : null;
  return Object.freeze({ ...preset, ...(supplied || {}), ...(overrides || {}), name });
}

export default resolveCompatibilityProfile;
