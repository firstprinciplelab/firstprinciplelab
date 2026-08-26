'use strict';

const BASE = Object.freeze({
  name: 'compat',
  requestContext: true,
  globalContextMiddleware: true,
  eagerResolution: 'credentials',
  failOnConfigurationError: true,
  resolutionErrorPolicy: 'propagate',
  strictRequestIsolation: false,
  attachRequestHelpers: true,
  mirrorUserToRequest: true,
  clearInvalidSessionIdentity: false,
  cacheGuestResolution: true,
  freezeContextSnapshot: false,
  emitContextEvents: false,
  metrics: true,
  limits: Object.freeze({
    maxGuardsPerRequest: 16,
    resolutionTimeoutMs: 10_000,
    maxSnapshotRoles: 128,
    maxSnapshotPermissions: 512,
  }),
});

export const AUTH_COMPATIBILITY_PROFILES = Object.freeze({
  compat: BASE,

  enterprise: Object.freeze({
    ...BASE,
    name: 'enterprise',
    strictRequestIsolation: true,
    clearInvalidSessionIdentity: true,
    freezeContextSnapshot: true,
    emitContextEvents: true,
    limits: Object.freeze({
      ...BASE.limits,
      maxGuardsPerRequest: 12,
      resolutionTimeoutMs: 7_500,
    }),
  }),

  production: Object.freeze({
    ...BASE,
    name: 'production',
    strictRequestIsolation: true,
    clearInvalidSessionIdentity: true,
    freezeContextSnapshot: true,
    emitContextEvents: true,
    limits: Object.freeze({
      ...BASE.limits,
      maxGuardsPerRequest: 8,
      resolutionTimeoutMs: 5_000,
      maxSnapshotRoles: 64,
      maxSnapshotPermissions: 256,
    }),
  }),

  strict: Object.freeze({
    ...BASE,
    name: 'strict',
    eagerResolution: 'always',
    strictRequestIsolation: true,
    clearInvalidSessionIdentity: true,
    freezeContextSnapshot: true,
    emitContextEvents: true,
    limits: Object.freeze({
      ...BASE.limits,
      maxGuardsPerRequest: 4,
      resolutionTimeoutMs: 3_000,
      maxSnapshotRoles: 32,
      maxSnapshotPermissions: 128,
    }),
  }),

  test: Object.freeze({
    ...BASE,
    name: 'test',
    eagerResolution: 'always',
    strictRequestIsolation: true,
    clearInvalidSessionIdentity: true,
    freezeContextSnapshot: true,
    emitContextEvents: false,
    limits: Object.freeze({
      ...BASE.limits,
      resolutionTimeoutMs: 1_000,
    }),
  }),
});

export function resolveAuthCompatibilityProfile(profile = 'compat', overrides = {}) {
  const supplied = profile && typeof profile === 'object' ? profile : null;
  const requested = typeof profile === 'string' ? profile : supplied?.name || supplied?.profile || 'compat';
  const preset = AUTH_COMPATIBILITY_PROFILES[requested] || AUTH_COMPATIBILITY_PROFILES.compat;
  const suppliedLimits = supplied?.limits && typeof supplied.limits === 'object' ? supplied.limits : null;
  const overrideLimits = overrides?.limits && typeof overrides.limits === 'object' ? overrides.limits : null;

  return Object.freeze({
    ...preset,
    ...(supplied || {}),
    ...(overrides || {}),
    name: preset.name,
    limits: Object.freeze({
      ...(preset.limits || {}),
      ...(suppliedLimits || {}),
      ...(overrideLimits || {}),
    }),
  });
}

export default resolveAuthCompatibilityProfile;
