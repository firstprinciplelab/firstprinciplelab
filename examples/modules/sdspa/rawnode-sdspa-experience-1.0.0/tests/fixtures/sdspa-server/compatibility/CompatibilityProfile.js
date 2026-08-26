'use strict';

const BASE = Object.freeze({
  name: 'compat',
  requestAliases: true,
  legacyHeaders: true,
  permissivePageDiscovery: true,
  strictAssets: false,
  strictModules: false,
  hardReloadOnBuildMismatch: true,
  defaults: Object.freeze({}),
});

export const SDSPA_COMPATIBILITY_PROFILES = Object.freeze({
  compat: BASE,
  enterprise: Object.freeze({
    ...BASE,
    name: 'enterprise',
    strictAssets: true,
    strictModules: true,
    defaults: Object.freeze({ manifest: Object.freeze({ strict: false }) }),
  }),
  production: Object.freeze({
    ...BASE,
    name: 'production',
    permissivePageDiscovery: false,
    strictAssets: true,
    strictModules: true,
    defaults: Object.freeze({
      security: Object.freeze({ failOnCrossOrigin: true, rejectInlineScripts: true }),
      manifest: Object.freeze({ strict: true }),
      diagnostics: Object.freeze({ internalRoutes: false }),
    }),
  }),
  strict: Object.freeze({
    ...BASE,
    name: 'strict',
    permissivePageDiscovery: false,
    strictAssets: true,
    strictModules: true,
    defaults: Object.freeze({
      security: Object.freeze({ failOnCrossOrigin: true, rejectInlineScripts: true, requireNonceForScripts: true }),
      manifest: Object.freeze({ strict: true }),
      assets: Object.freeze({ allowClassicScripts: false, allowInlineScripts: false, allowInlineStyles: false }),
    }),
  }),
});

export function resolveSdspaCompatibilityProfile(profile = 'enterprise', overrides = {}) {
  const supplied = profile && typeof profile === 'object' ? profile : null;
  const requested = typeof profile === 'string' ? profile : supplied?.name || supplied?.profile || 'enterprise';
  const preset = SDSPA_COMPATIBILITY_PROFILES[requested] || SDSPA_COMPATIBILITY_PROFILES.enterprise;
  return Object.freeze({ ...preset, ...(supplied || {}), ...(overrides || {}), name: preset.name });
}

export const resolveCompatibilityProfile = resolveSdspaCompatibilityProfile;
export default resolveSdspaCompatibilityProfile;
