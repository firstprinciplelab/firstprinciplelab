'use strict';

const BASE_LIMITS = Object.freeze({
  maxSourceBytes: 4 * 1024 * 1024,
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
  maxManifestBytes: 32 * 1024 * 1024,
  maxCoverageSamples: 10_000,
  maxProfileSnapshots: 2_000,
  maxDesignSystemBytes: 8 * 1024 * 1024,
  maxBuildBytes: 64 * 1024 * 1024,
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
    limits: Object.freeze({ ...BASE_LIMITS, maxSourceBytes: 2 * 1024 * 1024, maxSelectorBytes: 8 * 1024 }),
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
    requireManifest: false,
    hotReload: false,
    studio: false,
    visualStudio: false,
    browserCoverage: false,
    browserProfiling: false,
    designSystemAuthoring: false,
    limits: Object.freeze({ ...BASE_LIMITS, maxSourceBytes: 1024 * 1024, maxSheets: 5_000, maxThemes: 500, maxRecipes: 5_000, maxAtomicRules: 50_000 }),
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
    hotReload: false,
    studio: false,
    visualStudio: false,
    browserCoverage: false,
    browserProfiling: false,
    designSystemAuthoring: false,
    limits: Object.freeze({ ...BASE_LIMITS, maxSourceBytes: 512 * 1024, maxSheets: 2_000, maxTokens: 25_000, maxThemes: 250, maxRecipes: 2_500, maxAtomicRules: 25_000, maxGraphNodes: 25_000, maxGraphEdges: 100_000, maxManifestBytes: 16 * 1024 * 1024, maxBuildBytes: 32 * 1024 * 1024 }),
  }),
});

export function resolveCssCompatibilityProfile(profile = 'enterprise', overrides = {}) {
  const supplied = profile && typeof profile === 'object' ? profile : null;
  const requested = typeof profile === 'string' ? profile : supplied?.name || 'enterprise';
  const preset = CSS_COMPATIBILITY_PROFILES[requested];
  if (!preset) throw Object.assign(new Error(`Unsupported RawNode CSS profile '${requested}'.`), { code: 'CSS_PROFILE_INVALID' });
  return Object.freeze({ ...preset, ...(supplied || {}), ...(overrides || {}), name: requested, limits: Object.freeze({ ...preset.limits, ...(supplied?.limits || {}), ...(overrides?.limits || {}) }) });
}
export default resolveCssCompatibilityProfile;
