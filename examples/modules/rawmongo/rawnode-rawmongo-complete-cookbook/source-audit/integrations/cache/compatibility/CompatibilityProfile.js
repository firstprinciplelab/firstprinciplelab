'use strict';

export const CACHE_COMPATIBILITY_PROFILES = Object.freeze({
  compat: Object.freeze({
    name: 'compat',
    legacyEnvelopeRead: true,
    legacyValueMarkers: true,
    legacyPhysicalKeys: true,
    undefinedMeansDelete: true,
    syncL1Get: true,
    permissivePlugins: true,
  }),
  enterprise: Object.freeze({
    name: 'enterprise',
    legacyEnvelopeRead: true,
    legacyValueMarkers: true,
    legacyPhysicalKeys: true,
    undefinedMeansDelete: true,
    syncL1Get: true,
    permissivePlugins: false,
  }),
  production: Object.freeze({
    name: 'production',
    legacyEnvelopeRead: true,
    legacyValueMarkers: true,
    legacyPhysicalKeys: false,
    undefinedMeansDelete: true,
    syncL1Get: true,
    permissivePlugins: false,
  }),
  strict: Object.freeze({
    name: 'strict',
    legacyEnvelopeRead: true,
    legacyValueMarkers: true,
    legacyPhysicalKeys: false,
    undefinedMeansDelete: false,
    syncL1Get: true,
    permissivePlugins: false,
  }),
});

export function resolveCacheCompatibilityProfile(profile = 'compat', overrides = {}) {
  const name = typeof profile === 'string' ? profile : profile?.name || 'compat';
  const preset = CACHE_COMPATIBILITY_PROFILES[name] || CACHE_COMPATIBILITY_PROFILES.compat;
  return Object.freeze({ ...preset, ...(typeof profile === 'object' ? profile : {}), ...overrides, name });
}
