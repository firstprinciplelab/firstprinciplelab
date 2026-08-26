'use strict';

const BASE = Object.freeze({
  name: 'v1',
  rawLegacyResults: true,
  allowHttpErrorResults: true,
  validateWrites: false,
  requireWriteIdempotency: false,
  requireWriteIdempotencyForRetries: false,
  durableStoresRequired: false,
  failOnPersistenceError: false,
  strictSecrets: false,
  emitLifecycleEvents: true,
  isolateListenerErrors: true,
  freezeResults: false,
});

export const PAYMENT_COMPATIBILITY_PROFILES = Object.freeze({
  v1: BASE,
  strict: Object.freeze({
    ...BASE,
    name: 'strict',
    allowHttpErrorResults: false,
    validateWrites: true,
    requireWriteIdempotencyForRetries: true,
    strictSecrets: true,
    freezeResults: true,
  }),
  enterprise: Object.freeze({
    ...BASE,
    name: 'enterprise',
    allowHttpErrorResults: false,
    validateWrites: true,
    requireWriteIdempotency: true,
    requireWriteIdempotencyForRetries: true,
    durableStoresRequired: true,
    failOnPersistenceError: true,
    strictSecrets: true,
    isolateListenerErrors: true,
    freezeResults: true,
  }),
  production: Object.freeze({
    ...BASE,
    name: 'production',
    allowHttpErrorResults: false,
    validateWrites: true,
    requireWriteIdempotency: true,
    requireWriteIdempotencyForRetries: true,
    durableStoresRequired: true,
    failOnPersistenceError: true,
    strictSecrets: true,
    isolateListenerErrors: true,
    freezeResults: true,
  }),
});

export function resolvePaymentCompatibilityProfile(profile = 'v1', overrides = {}) {
  const requested = typeof profile === 'string' ? profile : profile?.name || 'v1';
  const name = PAYMENT_COMPATIBILITY_PROFILES[requested] ? requested : 'v1';
  const preset = PAYMENT_COMPATIBILITY_PROFILES[name];
  return Object.freeze({
    ...preset,
    ...(profile && typeof profile === 'object' ? profile : {}),
    ...(overrides || {}),
    name,
  });
}

export default resolvePaymentCompatibilityProfile;
