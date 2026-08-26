'use strict';

const BASE = Object.freeze({
  name: 'v1',
  aliasMode: 'one-hop',
  asyncGraph: false,
  cacheFinalizedSingletons: false,
  strictRequestScope: false,
  requestScopeFallback: true,
  warnRequestScopeFallback: false,
  hookErrorPolicy: 'propagate',
  allowPromiseInSyncResolution: true,
  allowMutationAfterCompile: true,
  freezeAfterCompile: false,
  validateCaptiveDependencies: false,
  validateMissingDependencies: false,
  deferredFailurePolicy: 'sticky',
  deferredSyncReadiness: 'bindings',
  autoDispose: false,
  metrics: false,
  strictProviderIdentity: false,
  missingProviderDependencyPolicy: 'error',
  duplicateProviderPolicy: 'ignore',
});

export const COMPATIBILITY_PROFILES = Object.freeze({
  v1: BASE,

  strict: Object.freeze({
    ...BASE,
    name: 'strict',
    aliasMode: 'canonical',
    asyncGraph: true,
    cacheFinalizedSingletons: true,
    strictRequestScope: true,
    requestScopeFallback: false,
    warnRequestScopeFallback: true,
    hookErrorPolicy: 'propagate',
    allowPromiseInSyncResolution: false,
    validateCaptiveDependencies: true,
    validateMissingDependencies: true,
    deferredFailurePolicy: 'retry-explicitly',
    deferredSyncReadiness: 'bindings',
    strictProviderIdentity: true,
    duplicateProviderPolicy: 'error',
  }),

  production: Object.freeze({
    ...BASE,
    name: 'production',
    aliasMode: 'canonical',
    asyncGraph: true,
    cacheFinalizedSingletons: true,
    strictRequestScope: true,
    requestScopeFallback: false,
    warnRequestScopeFallback: false,
    hookErrorPolicy: 'isolate',
    allowPromiseInSyncResolution: false,
    allowMutationAfterCompile: false,
    freezeAfterCompile: true,
    validateCaptiveDependencies: true,
    validateMissingDependencies: true,
    deferredFailurePolicy: 'retry-explicitly',
    deferredSyncReadiness: 'bindings',
    metrics: true,
    strictProviderIdentity: true,
    duplicateProviderPolicy: 'error',
  }),
});

export function resolveCompatibilityProfile(profile = 'v1', overrides = {}) {
  const name = typeof profile === 'string' ? profile : profile?.name || 'v1';
  const preset = COMPATIBILITY_PROFILES[name] || COMPATIBILITY_PROFILES.v1;
  const supplied = profile && typeof profile === 'object' ? profile : null;

  return Object.freeze({
    ...preset,
    ...(supplied || {}),
    ...(overrides || {}),
    name,
  });
}

export default resolveCompatibilityProfile;
