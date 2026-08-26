'use strict';

const BASE = Object.freeze({
  name: 'compat',
  // Canonical names used by the compatibility service.
  strictMissingKeys: false,
  strictSchema: false,
  unknownKeys: 'preserve',
  coerceSchemaValues: true,
  deepFreezeSnapshots: false,
  executableConfig: true,
  enableEval: false,
  loadRootEnv: false,
  envInterpolation: false,
  envDuplicatePolicy: 'last-wins',
  hookErrorPolicy: 'isolate',
  transformErrorPolicy: 'isolate',
  pluginDuplicatePolicy: 'replace',
  requireTrustedTenantResolver: false,
  allowRuntimeMutation: false,
  requireSignedPatches: false,
  watchPersistent: true,
  failClosedReload: false,
  workerValidation: true,
  pathCacheMax: 2048,
  namespaceCacheMax: 256,
  maxConfigDepth: 128,
  maxConfigKeys: 100_000,
  maxConfigBytes: 32 * 1024 * 1024,
  maxFileBytes: 8 * 1024 * 1024,
  interpolationFileRootOnly: false,
  lastKnownGood: false,

  // Additive aliases consumed by the enterprise kernel. Keeping them in the
  // same profile object prevents profile drift between public entry points.
  freezeSnapshots: false,
  cloneReads: false,
  runtimeMutation: false,
  evalInterpolation: false,
  enforceRemotePolicy: false,
  workers: true,
  metrics: true,
  diagnostics: true,
  failOnWarnings: false,
  preserveLegacyReturns: true,
});

export const COMPATIBILITY_PROFILES = Object.freeze({
  compat: BASE,
  v1: BASE,

  strict: Object.freeze({
    ...BASE,
    name: 'strict',
    strictMissingKeys: true,
    strictSchema: true,
    unknownKeys: 'warn',
    deepFreezeSnapshots: true,
    freezeSnapshots: true,
    loadRootEnv: true,
    envInterpolation: true,
    envDuplicatePolicy: 'warn',
    pluginDuplicatePolicy: 'reject',
    failClosedReload: true,
    watchPersistent: false,
    interpolationFileRootOnly: true,
  }),

  production: Object.freeze({
    ...BASE,
    name: 'production',
    strictMissingKeys: true,
    strictSchema: true,
    unknownKeys: 'reject',
    deepFreezeSnapshots: true,
    freezeSnapshots: true,
    executableConfig: false,
    enableEval: false,
    loadRootEnv: true,
    envInterpolation: true,
    envDuplicatePolicy: 'reject',
    hookErrorPolicy: 'isolate',
    transformErrorPolicy: 'reject',
    pluginDuplicatePolicy: 'reject',
    requireTrustedTenantResolver: true,
    allowRuntimeMutation: false,
    runtimeMutation: false,
    requireSignedPatches: true,
    watchPersistent: false,
    failClosedReload: true,
    interpolationFileRootOnly: true,
    lastKnownGood: true,
    enforceRemotePolicy: true,
  }),
});

export function resolveCompatibilityProfile(profile = undefined, overrides = {}) {
  const envProfile = process.env.RAWNODE_CONFIG_PROFILE;
  const requested = profile ?? envProfile ?? 'compat';
  const name = typeof requested === 'string' ? requested : requested?.name || 'compat';
  const preset = COMPATIBILITY_PROFILES[name] || COMPATIBILITY_PROFILES.compat;
  const supplied = requested && typeof requested === 'object' ? requested : null;

  return Object.freeze({
    ...preset,
    ...(supplied || {}),
    ...(overrides || {}),
    name: COMPATIBILITY_PROFILES[name] ? name : 'compat',
  });
}

export default resolveCompatibilityProfile;
