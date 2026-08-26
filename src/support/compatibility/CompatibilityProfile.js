'use strict';

import { deepFreeze, deepMerge, isPlainObject } from '../safe.js';
import { SupportConfigurationError } from '../errors/SupportError.js';

const BASE = deepFreeze({
  name: 'compat',
  facade: {
    globalApplicationFallback: true,
    contextIsolation: true,
    cacheResolvedRoots: false,
    accessorFallbacks: true,
    missingRootPolicy: 'throw',
    fakeScope: 'context-or-application',
    freezeRegistry: false,
  },
  pipeline: {
    maxDepth: 128,
    timeoutMs: 0,
    doubleNext: 'throw',
    cancellation: true,
    asyncResolution: true,
    terminate: false,
    freezePlans: false,
    legacyCompilerErrorPolicy: 'render',
  },
  legacy: {
    hash: {
      enabled: true,
      generate: 'legacy',
      malformedReturnsFalse: true,
      verifyCanonical: true,
      diagnostics: true,
    },
    jwt: {
      enabled: true,
      fallbackSecret: true,
      rejectFallbackSecret: false,
      validateHeader: false,
      validateClaims: false,
      malformedReturnsNull: true,
      diagnostics: true,
    },
  },
  observability: {
    enabled: true,
    events: false,
    flightRecorder: true,
    prometheus: true,
  },
  registry: { lateRegistration: true, duplicatePolicy: 'replace-same' },
});

export const SUPPORT_COMPATIBILITY_PROFILES = deepFreeze({
  compat: BASE,
  enterprise: deepMerge(BASE, {
    name: 'enterprise',
    facade: { cacheResolvedRoots: false, fakeScope: 'context-only' },
    pipeline: { timeoutMs: 30_000, terminate: true, legacyCompilerErrorPolicy: 'delegate' },
    legacy: {
      hash: { generate: 'legacy', diagnostics: true },
      jwt: { fallbackSecret: true, rejectFallbackSecret: false, validateHeader: true, diagnostics: true },
    },
    observability: { events: true },
    registry: { duplicatePolicy: 'error' },
  }),
  production: deepMerge(BASE, {
    name: 'production',
    facade: { globalApplicationFallback: false, fakeScope: 'context-only', freezeRegistry: true },
    pipeline: { timeoutMs: 30_000, terminate: true, freezePlans: true, legacyCompilerErrorPolicy: 'delegate' },
    legacy: {
      hash: { generate: 'legacy', diagnostics: true },
      jwt: { fallbackSecret: false, rejectFallbackSecret: true, validateHeader: true, validateClaims: true, diagnostics: true },
    },
    observability: { events: true },
    registry: { lateRegistration: false, duplicatePolicy: 'error' },
  }),
  strict: deepMerge(BASE, {
    name: 'strict',
    facade: { globalApplicationFallback: false, fakeScope: 'context-only', freezeRegistry: true },
    pipeline: { timeoutMs: 15_000, terminate: true, freezePlans: true, legacyCompilerErrorPolicy: 'propagate' },
    legacy: {
      hash: { generate: 'legacy', malformedReturnsFalse: false, diagnostics: true },
      jwt: { fallbackSecret: false, rejectFallbackSecret: true, validateHeader: true, validateClaims: true, malformedReturnsNull: false, diagnostics: true },
    },
    observability: { events: true },
    registry: { lateRegistration: false, duplicatePolicy: 'error' },
  }),
  test: deepMerge(BASE, {
    name: 'test',
    facade: { globalApplicationFallback: false, fakeScope: 'context-only' },
    pipeline: { timeoutMs: 2_000, terminate: true, legacyCompilerErrorPolicy: 'propagate' },
    observability: { events: false, flightRecorder: true },
    registry: { lateRegistration: true, duplicatePolicy: 'replace-same' },
  }),
});

export function resolveSupportCompatibilityProfile(profile = 'compat', overrides = {}) {
  const supplied = isPlainObject(profile) ? profile : null;
  const requested = typeof profile === 'string' ? profile : supplied?.name || 'compat';
  const preset = SUPPORT_COMPATIBILITY_PROFILES[requested];
  if (!preset) {
    throw new SupportConfigurationError(`Unsupported RawNode Support profile '${requested}'.`, {
      code: 'SUPPORT_PROFILE_INVALID',
      details: { requested, supported: Object.keys(SUPPORT_COMPATIBILITY_PROFILES) },
    });
  }
  return deepFreeze(deepMerge(preset, supplied || {}, overrides || {}, { name: requested }));
}

export const resolveCompatibilityProfile = resolveSupportCompatibilityProfile;
export default resolveSupportCompatibilityProfile;
