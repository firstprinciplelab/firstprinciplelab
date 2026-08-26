'use strict';

const BASE = Object.freeze({
  name: 'compat',
  strictConfiguration: false,
  rejectUnsafeSelectors: false,
  rejectDangerousUrls: false,
  allowRuntimeMutation: true,
  allowStructuralReactivity: true,
  allowGlobalEscape: true,
  freezeRegistries: false,
  metrics: true,
  studio: true,
  limits: Object.freeze({
    maxSourceBytes: 4 * 1024 * 1024,
    maxSheets: 10_000,
    maxRulesPerSheet: 100_000,
    maxTokens: 100_000,
    maxThemes: 1_000,
    maxSelectorBytes: 16 * 1024,
    maxVariableBytes: 64 * 1024,
  }),
});

export const CSS_COMPATIBILITY_PROFILES = Object.freeze({
  compat: BASE,
  enterprise: Object.freeze({
    ...BASE,
    name: 'enterprise',
    strictConfiguration: true,
    rejectUnsafeSelectors: true,
    rejectDangerousUrls: true,
    freezeRegistries: false,
    limits: Object.freeze({ ...BASE.limits, maxSourceBytes: 2 * 1024 * 1024, maxSelectorBytes: 8 * 1024 }),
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
    studio: false,
    limits: Object.freeze({ ...BASE.limits, maxSourceBytes: 1024 * 1024, maxSheets: 5_000, maxThemes: 500 }),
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
    studio: false,
    limits: Object.freeze({ ...BASE.limits, maxSourceBytes: 512 * 1024, maxSheets: 2_000, maxTokens: 25_000, maxThemes: 250 }),
  }),
});

export function resolveCssCompatibilityProfile(profile = 'enterprise', overrides = {}) {
  const supplied = profile && typeof profile === 'object' ? profile : null;
  const requested = typeof profile === 'string' ? profile : supplied?.name || 'enterprise';
  const preset = CSS_COMPATIBILITY_PROFILES[requested];
  if (!preset) throw Object.assign(new Error(`Unsupported RawNode CSS profile '${requested}'.`), { code: 'CSS_PROFILE_INVALID' });
  return Object.freeze({
    ...preset,
    ...(supplied || {}),
    ...(overrides || {}),
    name: requested,
    limits: Object.freeze({ ...preset.limits, ...(supplied?.limits || {}), ...(overrides?.limits || {}) }),
  });
}

export default resolveCssCompatibilityProfile;
