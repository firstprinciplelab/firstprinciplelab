'use strict';

const MIB = 1024 * 1024;

const BASE_LIMITS = Object.freeze({
  maxSourceBytes: 4 * MIB,
  maxSheets: 10_000,
  maxRulesPerSheet: 100_000,
  maxTokens: 100_000,
  maxThemes: 1_000,
  maxRecipes: 10_000,
  maxAtomicRules: 100_000,
  maxGraphNodes: 100_000,
  maxGraphEdges: 500_000,
  maxSelectorBytes: 16 * 1024,
  maxVariableBytes: 64 * 1024,
  maxManifestBytes: 32 * MIB,
  maxCoverageSamples: 10_000,
  maxProfileSnapshots: 2_000,
  maxDesignSystemBytes: 8 * MIB,
  maxBuildBytes: 64 * MIB,

  // Style Intelligence and patch protocol.
  maxIrSheets: 10_000,
  maxIrNodes: 500_000,
  maxStyleDiffChanges: 100_000,
  maxPatchOperations: 25_000,
  maxPatchBytes: 8 * MIB,
  maxPatchJournalEntries: 50_000,
  maxStyleQueryResults: 10_000,
  maxInvalidations: 100_000,

  // DesignOps and federation.
  maxDesignVersions: 100_000,
  maxDesignBranches: 10_000,
  maxDesignReleases: 100_000,
  maxTenantRollouts: 1_000_000,
  maxFederationApplications: 10_000,
  maxFederationNamespaces: 10_000,

  // Delivery, continuity, adaptive design and quality.
  maxPrefetchEdges: 100_000,
  maxVisualTransitions: 10_000,
  maxSharedElements: 10_000,
  maxNavigationStates: 10_000,
  maxAdaptiveRecipes: 10_000,
  maxVisualContracts: 10_000,
  maxVisualAssertions: 10_000,
  maxVisualMatrixCases: 10_000,

  // Collaboration and continuous optimization.
  maxCollaborationSessions: 1_000,
  maxCollaborationActors: 10_000,
  maxDesignComments: 100_000,
  maxTelemetrySeries: 100_000,
});

const BASE = Object.freeze({
  name: 'compat',
  strictConfiguration: false,
  rejectUnsafeSelectors: false,
  rejectDangerousUrls: false,
  allowRuntimeMutation: true,
  allowStructuralReactivity: true,
  allowGlobalEscape: true,
  freezeRegistries: false,
  requireManifest: false,
  requireSignedPatches: false,
  hotReload: true,
  themeDistribution: true,
  metrics: true,
  studio: true,
  visualStudio: true,
  browserCoverage: true,
  browserProfiling: true,
  designSystemAuthoring: true,
  viewNativeStyles: true,
  transitions: true,
  buildOptimization: true,
  styleIntelligence: true,
  stylePatches: true,
  designOps: true,
  federation: true,
  differentialDelivery: true,
  visualContinuity: true,
  adaptiveDesign: true,
  visualContracts: true,
  collaboration: true,
  continuousOptimization: true,
  limits: BASE_LIMITS,
});

export const CSS_COMPATIBILITY_PROFILES = Object.freeze({
  compat: BASE,

  enterprise: Object.freeze({
    ...BASE,
    name: 'enterprise',
    strictConfiguration: true,
    rejectUnsafeSelectors: true,
    rejectDangerousUrls: true,
    limits: Object.freeze({
      ...BASE_LIMITS,
      maxSourceBytes: 2 * MIB,
      maxSelectorBytes: 8 * 1024,
      maxPatchBytes: 4 * MIB,
    }),
  }),

  production: Object.freeze({
    ...BASE,
    name: 'production',
    strictConfiguration: true,
    rejectUnsafeSelectors: true,
    rejectDangerousUrls: true,
    allowStructuralReactivity: false,
    allowGlobalEscape: false,
    freezeRegistries: true,
    hotReload: false,
    studio: false,
    visualStudio: false,
    browserCoverage: false,
    browserProfiling: false,
    designSystemAuthoring: false,
    collaboration: false,
    limits: Object.freeze({
      ...BASE_LIMITS,
      maxSourceBytes: MIB,
      maxSheets: 5_000,
      maxThemes: 500,
      maxRecipes: 5_000,
      maxAtomicRules: 50_000,
      maxIrSheets: 5_000,
      maxIrNodes: 250_000,
      maxPatchBytes: 2 * MIB,
      maxPatchOperations: 10_000,
      maxCollaborationSessions: 100,
    }),
  }),

  strict: Object.freeze({
    ...BASE,
    name: 'strict',
    strictConfiguration: true,
    rejectUnsafeSelectors: true,
    rejectDangerousUrls: true,
    allowRuntimeMutation: false,
    allowStructuralReactivity: false,
    allowGlobalEscape: false,
    freezeRegistries: true,
    requireManifest: true,
    requireSignedPatches: true,
    hotReload: false,
    studio: false,
    visualStudio: false,
    browserCoverage: false,
    browserProfiling: false,
    designSystemAuthoring: false,
    collaboration: false,
    limits: Object.freeze({
      ...BASE_LIMITS,
      maxSourceBytes: 512 * 1024,
      maxSheets: 2_000,
      maxTokens: 25_000,
      maxThemes: 250,
      maxRecipes: 2_500,
      maxAtomicRules: 25_000,
      maxGraphNodes: 25_000,
      maxGraphEdges: 100_000,
      maxManifestBytes: 16 * MIB,
      maxBuildBytes: 32 * MIB,
      maxIrSheets: 2_000,
      maxIrNodes: 100_000,
      maxPatchBytes: MIB,
      maxPatchOperations: 5_000,
      maxStyleQueryResults: 2_500,
      maxInvalidations: 25_000,
      maxVisualMatrixCases: 2_500,
      maxTelemetrySeries: 25_000,
    }),
  }),
});

export function resolveCssCompatibilityProfile(profile = 'enterprise', overrides = {}) {
  const supplied = profile && typeof profile === 'object' ? profile : null;
  const requested = typeof profile === 'string' ? profile : supplied?.name || 'enterprise';
  const preset = CSS_COMPATIBILITY_PROFILES[requested];
  if (!preset) {
    throw Object.assign(new Error(`Unsupported RawNode CSS profile '${requested}'.`), {
      code: 'CSS_PROFILE_INVALID',
      details: { requested, supported: Object.keys(CSS_COMPATIBILITY_PROFILES) },
    });
  }
  return Object.freeze({
    ...preset,
    ...(supplied || {}),
    ...(overrides || {}),
    name: requested,
    limits: Object.freeze({
      ...preset.limits,
      ...(supplied?.limits || {}),
      ...(overrides?.limits || {}),
    }),
  });
}

export default resolveCssCompatibilityProfile;
