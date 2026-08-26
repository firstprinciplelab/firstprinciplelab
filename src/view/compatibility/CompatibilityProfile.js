'use strict';

const BASE_LIMITS = Object.freeze({
  maxSourceBytes: 8 * 1024 * 1024,
  maxMarkdownBytes: 8 * 1024 * 1024,
  maxOutputBytes: 32 * 1024 * 1024,
  maxIncludeDepth: 64,
  maxComponentDepth: 64,
  maxLayoutDepth: 16,
  maxSections: 4_096,
  maxStacks: 4_096,
  maxOnceKeys: 65_536,
  maxIterations: 5_000_000,
  maxCallbacks: 4_096,
  maxProps: 16_384,
  deadlineMs: 30_000,
});

const BASE = Object.freeze({
  name: 'compat',
  strictConfiguration: false,
  allowUnknownConfiguration: true,
  allowAbsolutePaths: true,
  enforceRealpathRoot: false,
  allowWatchers: true,
  acceptLegacyTrustedHtml: true,
  requireTrustedHtmlForRaw: false,
  untrustedRawPolicy: 'allow',
  rawAttributePolicy: 'allow',
  protectReservedHelpers: false,
  exposeRuntimeHelpers: false,
  executionBudgets: false,
  safeDataBags: false,
  emitRenderEvents: false,
  freezeRuntime: false,
  cacheIdentityVersion: 2,
  universal: Object.freeze({
    enabled: false,
    profile: 'compat',
    allowCustomCapabilities: true,
    allowDynamicModules: true,
    requireManifestModules: false,
    requireIntegrity: false,
    manifestRequired: false,
  }),
  manifest: Object.freeze({
    required: false,
    verifyIntegrity: false,
    verifyBytes: false,
    strictCompatibility: false,
    allowV1: true,
    allowLazyFallback: true,
    enforceRoot: false,
  }),
  limits: BASE_LIMITS,
});

export const VIEW_COMPATIBILITY_PROFILES = Object.freeze({
  compat: BASE,

  enterprise: Object.freeze({
    ...BASE,
    name: 'enterprise',
    enforceRealpathRoot: true,
    untrustedRawPolicy: 'warn',
    rawAttributePolicy: 'warn',
    protectReservedHelpers: false,
    exposeRuntimeHelpers: true,
    executionBudgets: true,
    safeDataBags: true,
    emitRenderEvents: true,
    universal: Object.freeze({
      ...BASE.universal,
      profile: 'enterprise',
    }),
    manifest: Object.freeze({
      ...BASE.manifest,
      verifyIntegrity: true,
      verifyBytes: true,
      enforceRoot: true,
    }),
    limits: Object.freeze({
      ...BASE_LIMITS,
      maxSourceBytes: 4 * 1024 * 1024,
      maxMarkdownBytes: 4 * 1024 * 1024,
      maxOutputBytes: 16 * 1024 * 1024,
      maxIncludeDepth: 48,
      maxComponentDepth: 48,
      maxIterations: 2_000_000,
      deadlineMs: 20_000,
    }),
  }),

  production: Object.freeze({
    ...BASE,
    name: 'production',
    strictConfiguration: true,
    allowUnknownConfiguration: false,
    allowAbsolutePaths: false,
    enforceRealpathRoot: true,
    allowWatchers: false,
    acceptLegacyTrustedHtml: false,
    requireTrustedHtmlForRaw: true,
    untrustedRawPolicy: 'throw',
    rawAttributePolicy: 'throw',
    protectReservedHelpers: true,
    exposeRuntimeHelpers: true,
    executionBudgets: true,
    safeDataBags: true,
    emitRenderEvents: true,
    freezeRuntime: true,
    universal: Object.freeze({
      ...BASE.universal,
      profile: 'production',
      allowCustomCapabilities: false,
      allowDynamicModules: false,
      requireManifestModules: true,
      requireIntegrity: true,
      manifestRequired: true,
    }),
    manifest: Object.freeze({
      required: true,
      verifyIntegrity: true,
      verifyBytes: true,
      strictCompatibility: true,
      allowV1: true,
      allowLazyFallback: false,
      enforceRoot: true,
    }),
    limits: Object.freeze({
      ...BASE_LIMITS,
      maxSourceBytes: 2 * 1024 * 1024,
      maxMarkdownBytes: 2 * 1024 * 1024,
      maxOutputBytes: 8 * 1024 * 1024,
      maxIncludeDepth: 32,
      maxComponentDepth: 32,
      maxLayoutDepth: 8,
      maxSections: 2_048,
      maxStacks: 2_048,
      maxOnceKeys: 16_384,
      maxIterations: 1_000_000,
      maxCallbacks: 1_024,
      maxProps: 4_096,
      deadlineMs: 10_000,
    }),
  }),

  strict: Object.freeze({
    ...BASE,
    name: 'strict',
    strictConfiguration: true,
    allowUnknownConfiguration: false,
    allowAbsolutePaths: false,
    enforceRealpathRoot: true,
    allowWatchers: false,
    acceptLegacyTrustedHtml: false,
    requireTrustedHtmlForRaw: true,
    untrustedRawPolicy: 'throw',
    rawAttributePolicy: 'throw',
    protectReservedHelpers: true,
    exposeRuntimeHelpers: true,
    executionBudgets: true,
    safeDataBags: true,
    emitRenderEvents: true,
    freezeRuntime: true,
    universal: Object.freeze({
      ...BASE.universal,
      profile: 'strict',
      allowCustomCapabilities: false,
      allowDynamicModules: false,
      requireManifestModules: true,
      requireIntegrity: true,
      manifestRequired: true,
    }),
    manifest: Object.freeze({
      required: true,
      verifyIntegrity: true,
      verifyBytes: true,
      strictCompatibility: true,
      allowV1: false,
      allowLazyFallback: false,
      enforceRoot: true,
    }),
    limits: Object.freeze({
      ...BASE_LIMITS,
      maxSourceBytes: 1024 * 1024,
      maxMarkdownBytes: 1024 * 1024,
      maxOutputBytes: 4 * 1024 * 1024,
      maxIncludeDepth: 24,
      maxComponentDepth: 24,
      maxLayoutDepth: 4,
      maxSections: 1_024,
      maxStacks: 1_024,
      maxOnceKeys: 8_192,
      maxIterations: 250_000,
      maxCallbacks: 512,
      maxProps: 2_048,
      deadlineMs: 5_000,
    }),
  }),

  test: Object.freeze({
    ...BASE,
    name: 'test',
    allowAbsolutePaths: false,
    enforceRealpathRoot: true,
    allowWatchers: false,
    untrustedRawPolicy: 'throw',
    requireTrustedHtmlForRaw: true,
    protectReservedHelpers: true,
    exposeRuntimeHelpers: true,
    executionBudgets: true,
    safeDataBags: true,
    emitRenderEvents: false,
    universal: Object.freeze({ ...BASE.universal, enabled: true, profile: 'test', requireIntegrity: true }),
    manifest: Object.freeze({ ...BASE.manifest, verifyIntegrity: true, verifyBytes: true, enforceRoot: true }),
    limits: Object.freeze({ ...BASE_LIMITS, deadlineMs: 2_000 }),
  }),
});

function mergeLimits(base, supplied, overrides) {
  return Object.freeze({
    ...(base || BASE_LIMITS),
    ...(supplied || {}),
    ...(overrides || {}),
  });
}

function mergeManifest(base, supplied, overrides) {
  return Object.freeze({
    ...(base || BASE.manifest),
    ...(supplied || {}),
    ...(overrides || {}),
  });
}

export function resolveViewCompatibilityProfile(profile = 'compat', overrides = {}) {
  const supplied = profile && typeof profile === 'object' ? profile : null;
  const requested = typeof profile === 'string' ? profile : supplied?.name || 'compat';
  const preset = VIEW_COMPATIBILITY_PROFILES[requested] || VIEW_COMPATIBILITY_PROFILES.compat;
  const result = {
    ...preset,
    ...(supplied || {}),
    ...(overrides || {}),
    name: preset.name,
  };
  result.limits = mergeLimits(preset.limits, supplied?.limits, overrides?.limits);
  result.manifest = mergeManifest(preset.manifest, supplied?.manifest, overrides?.manifest);
  result.universal = Object.freeze({
    ...(preset.universal || BASE.universal),
    ...(supplied?.universal || {}),
    ...(overrides?.universal || {}),
  });
  return Object.freeze(result);
}

export const resolveCompatibilityProfile = resolveViewCompatibilityProfile;
export default resolveViewCompatibilityProfile;
