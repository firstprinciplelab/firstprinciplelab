'use strict';

import { resolveCssCompatibilityProfile } from '../compatibility/CompatibilityProfile.js';

const TOP_LEVEL = new Set([
  'enabled', 'profile', 'compatibilityOverrides', 'environment',
  'rootSelector', 'scopeAttribute', 'layer', 'tokens', 'themes', 'compiler',
  'atomic', 'recipes', 'runtime', 'ssr', 'manifest', 'hot', 'distribution',
  'persistence', 'coverage', 'profiling', 'designSystem', 'view', 'transitions',
  'build', 'observability', 'studio', 'security', 'limits',
  'intelligence', 'patches', 'designOps', 'federation', 'delivery',
  'continuity', 'adaptive', 'quality', 'collaboration', 'optimization',
]);

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function bool(value, fallback) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function integer(value, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}

function number(value, fallback, min = -Infinity, max = Infinity) {
  const candidate = Number(value);
  return Number.isFinite(candidate) && candidate >= min && candidate <= max ? candidate : fallback;
}

function strings(value, fallback = []) {
  const source = Array.isArray(value) ? value : value == null ? fallback : [value];
  return [...new Set(source.map(String).map((entry) => entry.trim()).filter(Boolean))];
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export class CssConfiguration {
  constructor(input = {}, options = {}) {
    const source = object(input);
    const environment = String(
      options.environment
      || source.environment
      || process.env.APP_ENV
      || process.env.NODE_ENV
      || 'development',
    ).trim().toLowerCase();
    const requested = source.profile
      || options.profile
      || process.env.CSS_PROFILE
      || (environment === 'production' ? 'production' : 'enterprise');

    this.profile = resolveCssCompatibilityProfile(requested, source.compatibilityOverrides || {});
    if (this.profile.strictConfiguration) {
      const unknown = Object.keys(source).filter((key) => !TOP_LEVEL.has(key));
      if (unknown.length) {
        throw Object.assign(new Error(`Unknown RawNode CSS configuration keys: ${unknown.join(', ')}`), {
          code: 'CSS_CONFIGURATION_UNKNOWN_KEY',
          details: { unknown, supported: [...TOP_LEVEL].sort() },
        });
      }
    }

    const limitsInput = { ...this.profile.limits, ...object(source.limits) };
    const limits = Object.fromEntries(
      Object.entries(this.profile.limits).map(([key, fallback]) => [
        key,
        integer(limitsInput[key], fallback, 1),
      ]),
    );

    const patchKey = source.patches?.signingKey || null;
    const requireSignature = bool(
      source.patches?.requireSignature,
      this.profile.requireSignedPatches && Boolean(patchKey),
    );

    this.value = deepFreeze({
      enabled: bool(source.enabled, true),
      profile: this.profile.name,
      environment,
      rootSelector: String(source.rootSelector || ':root'),
      scopeAttribute: String(source.scopeAttribute || 'data-rn-css-scope'),
      layer: String(source.layer || 'rawnode'),

      tokens: {
        prefix: String(source.tokens?.prefix || 'rn'),
        ...object(source.tokens),
      },
      themes: {
        attribute: String(source.themes?.attribute || 'data-rn-theme'),
        default: source.themes?.default || 'default',
        ...object(source.themes),
      },
      compiler: {
        scope: source.compiler?.scope !== false,
        minify: bool(source.compiler?.minify, environment === 'production'),
        ...object(source.compiler),
      },
      atomic: {
        enabled: source.atomic?.enabled !== false,
        prefix: String(source.atomic?.prefix || 'rn-a'),
        layer: source.atomic?.layer || 'rawnode.utilities',
        ...object(source.atomic),
      },
      recipes: {
        enabled: source.recipes?.enabled !== false,
        ...object(source.recipes),
      },
      runtime: {
        structuralReactivity: bool(source.runtime?.structuralReactivity, this.profile.allowStructuralReactivity),
        scheduler: String(source.runtime?.scheduler || 'raf'),
        ...object(source.runtime),
      },
      ssr: {
        collect: source.ssr?.collect !== false,
        inlineCritical: bool(source.ssr?.inlineCritical, true),
        stream: source.ssr?.stream !== false,
        ...object(source.ssr),
      },
      manifest: {
        required: bool(source.manifest?.required, this.profile.requireManifest),
        path: String(source.manifest?.path || 'storage/framework/css/css-manifest.json'),
        verifyOnBoot: bool(source.manifest?.verifyOnBoot, this.profile.requireManifest),
        ...object(source.manifest),
      },
      hot: {
        enabled: bool(source.hot?.enabled, this.profile.hotReload),
        paths: strings(source.hot?.paths, ['resources/css', 'resources/styles']),
        debounceMs: integer(source.hot?.debounceMs, 75, 0),
        ...object(source.hot),
      },
      distribution: {
        enabled: bool(source.distribution?.enabled, this.profile.themeDistribution),
        channel: String(source.distribution?.channel || 'rawnode:css:themes'),
        namespace: String(source.distribution?.namespace || 'default'),
        signingKey: source.distribution?.signingKey || null,
        ...object(source.distribution),
      },
      persistence: {
        enabled: source.persistence?.enabled !== false,
        prefix: String(source.persistence?.prefix || 'rawnode:css:theme:'),
        ttl: source.persistence?.ttl || '30d',
        ...object(source.persistence),
      },
      coverage: {
        enabled: bool(source.coverage?.enabled, this.profile.browserCoverage),
        maxSamples: integer(source.coverage?.maxSamples, limits.maxCoverageSamples, 1),
        ...object(source.coverage),
      },
      profiling: {
        enabled: bool(source.profiling?.enabled, this.profile.browserProfiling),
        maxSnapshots: integer(source.profiling?.maxSnapshots, limits.maxProfileSnapshots, 1),
        ...object(source.profiling),
      },
      designSystem: {
        enabled: bool(source.designSystem?.enabled, this.profile.designSystemAuthoring),
        path: String(source.designSystem?.path || 'resources/design-system/rawnode-css.json'),
        allowWrite: bool(source.designSystem?.allowWrite, this.profile.designSystemAuthoring),
        ...object(source.designSystem),
      },
      view: {
        nativeScopedStyles: bool(source.view?.nativeScopedStyles, this.profile.viewNativeStyles),
        directive: String(source.view?.directive || 'cssscope'),
        globalDirective: String(source.view?.globalDirective || 'cssglobal'),
        ...object(source.view),
      },
      transitions: {
        enabled: bool(source.transitions?.enabled, this.profile.transitions),
        autoStart: bool(source.transitions?.autoStart, false),
        sdspa: source.transitions?.sdspa !== false,
        live: source.transitions?.live !== false,
        default: String(source.transitions?.default || 'fade'),
        ...object(source.transitions),
      },
      build: {
        enabled: bool(source.build?.enabled, this.profile.buildOptimization),
        outDir: String(source.build?.outDir || 'public/build/rawnode-css'),
        minify: source.build?.minify !== false,
        pruneUnused: bool(source.build?.pruneUnused, false),
        useCoverage: bool(source.build?.useCoverage, false),
        prewarmPaths: strings(source.build?.prewarmPaths, ['resources/css', 'resources/styles']),
        prewarmConcurrency: integer(source.build?.prewarmConcurrency, 4, 1, 64),
        prewarmMaxFiles: integer(source.build?.prewarmMaxFiles, 10_000, 1, 1_000_000),
        ...object(source.build),
      },

      intelligence: {
        enabled: bool(source.intelligence?.enabled, this.profile.styleIntelligence),
        replaceThreshold: number(source.intelligence?.replaceThreshold, 0.65, 0, 1),
        preferSheetReplace: bool(source.intelligence?.preferSheetReplace, false),
        ...object(source.intelligence),
      },
      patches: {
        enabled: bool(source.patches?.enabled, this.profile.stylePatches),
        application: String(source.patches?.application || process.env.APP_NAME || 'rawnode'),
        namespace: String(source.patches?.namespace || 'default'),
        channel: String(source.patches?.channel || 'rawnode:css:patches'),
        signingKey: patchKey,
        signingKeyId: String(source.patches?.signingKeyId || 'rawnode-css-v4'),
        requireSignature,
        ttlMs: integer(source.patches?.ttlMs, 5 * 60_000, 1, 24 * 60 * 60_000),
        clockSkewMs: integer(source.patches?.clockSkewMs, 30_000, 0, 10 * 60_000),
        autoStart: bool(source.patches?.autoStart, false),
        ...object(source.patches),
      },
      designOps: {
        enabled: bool(source.designOps?.enabled, this.profile.designOps),
        approval: { minimumApprovals: 1, ...object(source.designOps?.approval) },
        policy: { requireCompatibility: true, requireMigrationPlan: false, ...object(source.designOps?.policy) },
        rollout: { defaultPercentage: 5, maxConcurrent: 100, ...object(source.designOps?.rollout) },
        ...object(source.designOps),
      },
      federation: {
        enabled: bool(source.federation?.enabled, this.profile.federation),
        strict: bool(source.federation?.strict, environment === 'production'),
        ...object(source.federation),
      },
      delivery: {
        enabled: bool(source.delivery?.enabled, this.profile.differentialDelivery),
        earlyHints: source.delivery?.earlyHints !== false,
        prefetch: source.delivery?.prefetch !== false,
        cache: {
          maxEntries: integer(source.delivery?.cache?.maxEntries, 10_000, 1),
          maxBytes: integer(source.delivery?.cache?.maxBytes, 128 * 1024 * 1024, 1),
          ttlMs: integer(source.delivery?.cache?.ttlMs, 60 * 60_000, 1),
          ...object(source.delivery?.cache),
        },
        ...object(source.delivery),
      },
      continuity: {
        enabled: bool(source.continuity?.enabled, this.profile.visualContinuity),
        reducedMotion: String(source.continuity?.reducedMotion || 'respect'),
        interruption: String(source.continuity?.interruption || 'replace'),
        ...object(source.continuity),
      },
      adaptive: {
        enabled: bool(source.adaptive?.enabled, this.profile.adaptiveDesign),
        initial: object(source.adaptive?.initial),
        ...object(source.adaptive),
      },
      quality: {
        enabled: bool(source.quality?.enabled, this.profile.visualContracts),
        failOnError: bool(source.quality?.failOnError, environment === 'production'),
        budget: object(source.quality?.budget),
        ...object(source.quality),
      },
      collaboration: {
        enabled: bool(source.collaboration?.enabled, this.profile.collaboration),
        presenceTtlMs: integer(source.collaboration?.presenceTtlMs, 30_000, 1_000),
        ...object(source.collaboration),
      },
      optimization: {
        enabled: bool(source.optimization?.enabled, this.profile.continuousOptimization),
        topology: object(source.optimization?.topology),
        validation: object(source.optimization?.validation),
        ...object(source.optimization),
      },

      observability: {
        enabled: bool(source.observability?.enabled, this.profile.metrics),
        prefix: String(source.observability?.prefix || 'rawnode_css'),
        historyLimit: integer(source.observability?.historyLimit, 256, 0, 100_000),
        ...object(source.observability),
      },
      studio: {
        enabled: bool(source.studio?.enabled, this.profile.studio),
        visual: bool(source.studio?.visual, this.profile.visualStudio),
        intelligence: bool(source.studio?.intelligence, this.profile.studio),
        ...object(source.studio),
      },
      security: {
        rejectUnsafeSelectors: bool(source.security?.rejectUnsafeSelectors, this.profile.rejectUnsafeSelectors),
        rejectDangerousUrls: bool(source.security?.rejectDangerousUrls, this.profile.rejectDangerousUrls),
        allowGlobalEscape: bool(source.security?.allowGlobalEscape, this.profile.allowGlobalEscape),
        ...object(source.security),
      },
      limits,
    });
  }

  get(path, fallback = undefined) {
    if (!path) return this.value;
    let current = this.value;
    for (const part of String(path).split('.')) current = current?.[part];
    return current === undefined ? fallback : current;
  }

  toJSON() { return structuredClone(this.value); }
}

export default CssConfiguration;
