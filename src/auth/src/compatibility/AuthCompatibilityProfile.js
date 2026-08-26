'use strict';

const BASE_LIMITS = Object.freeze({
  maxGuardsPerRequest: 16,
  resolutionTimeoutMs: 10_000,
  maxSnapshotRoles: 128,
  maxSnapshotPermissions: 512,
  maxHeaderBytes: 16 * 1024,
  maxTokenBytes: 128 * 1024,
  maxCredentialSources: 8,
  maxTenantManagers: 1_000,
  maxMetricSeries: 4_096,
  maxAuditQueueItems: 10_000,
});

const BASE = Object.freeze({
  name: 'compat',
  requestContext: true,
  globalContextMiddleware: true,
  eagerResolution: 'credentials',
  failOnConfigurationError: true,
  resolutionErrorPolicy: 'propagate',
  strictRequestIsolation: false,
  strictConfiguration: false,
  allowUnknownConfiguration: true,
  attachRequestHelpers: true,
  mirrorUserToRequest: true,
  clearInvalidSessionIdentity: false,
  cacheGuestResolution: true,
  freezeContextSnapshot: false,
  emitContextEvents: false,
  metrics: true,
  credentialConflictPolicy: 'first-success',
  rejectQueryCredentials: false,
  requireAtomicOneTimeCredentials: false,
  requireDistributedRateLimiting: false,
  requirePurposeSeparatedKeys: false,
  jwtPayloadFallback: true,
  failClosedRisk: false,
  failClosedAudit: false,
  limits: BASE_LIMITS,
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
    credentialConflictPolicy: 'reject',
    rejectQueryCredentials: true,
    requireAtomicOneTimeCredentials: true,
    requirePurposeSeparatedKeys: true,
    jwtPayloadFallback: false,
    limits: Object.freeze({
      ...BASE_LIMITS,
      maxGuardsPerRequest: 12,
      resolutionTimeoutMs: 7_500,
      maxTenantManagers: 500,
    }),
  }),

  production: Object.freeze({
    ...BASE,
    name: 'production',
    strictRequestIsolation: true,
    strictConfiguration: true,
    allowUnknownConfiguration: false,
    clearInvalidSessionIdentity: true,
    freezeContextSnapshot: true,
    emitContextEvents: true,
    credentialConflictPolicy: 'reject',
    rejectQueryCredentials: true,
    requireAtomicOneTimeCredentials: true,
    requirePurposeSeparatedKeys: true,
    jwtPayloadFallback: false,
    failClosedRisk: true,
    failClosedAudit: true,
    limits: Object.freeze({
      ...BASE_LIMITS,
      maxGuardsPerRequest: 8,
      resolutionTimeoutMs: 5_000,
      maxSnapshotRoles: 64,
      maxSnapshotPermissions: 256,
      maxTokenBytes: 64 * 1024,
      maxTenantManagers: 250,
    }),
  }),

  strict: Object.freeze({
    ...BASE,
    name: 'strict',
    eagerResolution: 'always',
    strictRequestIsolation: true,
    strictConfiguration: true,
    allowUnknownConfiguration: false,
    clearInvalidSessionIdentity: true,
    freezeContextSnapshot: true,
    emitContextEvents: true,
    credentialConflictPolicy: 'reject',
    rejectQueryCredentials: true,
    requireAtomicOneTimeCredentials: true,
    requireDistributedRateLimiting: true,
    requirePurposeSeparatedKeys: true,
    jwtPayloadFallback: false,
    failClosedRisk: true,
    failClosedAudit: true,
    limits: Object.freeze({
      ...BASE_LIMITS,
      maxGuardsPerRequest: 4,
      resolutionTimeoutMs: 3_000,
      maxSnapshotRoles: 32,
      maxSnapshotPermissions: 128,
      maxTokenBytes: 48 * 1024,
      maxTenantManagers: 100,
    }),
  }),

  test: Object.freeze({
    ...BASE,
    name: 'test',
    eagerResolution: 'always',
    strictRequestIsolation: true,
    strictConfiguration: true,
    allowUnknownConfiguration: false,
    clearInvalidSessionIdentity: true,
    freezeContextSnapshot: true,
    emitContextEvents: false,
    credentialConflictPolicy: 'reject',
    rejectQueryCredentials: true,
    requireAtomicOneTimeCredentials: true,
    requirePurposeSeparatedKeys: false,
    jwtPayloadFallback: false,
    limits: Object.freeze({
      ...BASE_LIMITS,
      resolutionTimeoutMs: 1_000,
      maxTenantManagers: 32,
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
