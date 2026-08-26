'use strict';

import { createHash } from 'node:crypto';
import { resolveViewCompatibilityProfile, VIEW_COMPATIBILITY_PROFILES } from '../compatibility/CompatibilityProfile.js';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);
const COMPILERS = new Set(['legacy', 'ir']);


const TOP_LEVEL_KEYS = new Set([
  'profile', 'compatibility', 'compatibilityOverrides', 'identity', 'environment',
  'root', 'compiler', 'hydrate', 'watch', 'allowAbsolutePaths', 'strictRoot',
  'enforceRealpathRoot', 'cache', 'manifest', 'manifestPath', 'cachePath',
  'security', 'limits', 'lifecycle', 'observability', 'namespaces', 'namespace',
  'themes', 'themeRoots', 'tenants', 'tenantRoots', 'markdown', 'universal',
  // Runtime injection and legacy RawView constructor options.
  'app', 'events', 'logger', 'runtime', 'helpers', 'shared', 'cacheInstance',
  'ownsCache', 'markdownPipeline', 'resolver', 'theme', 'tenant', 'profiler',
  'viewManifest', 'docsResolver', 'directives', 'composers', 'creators',
  'universalManager',
]);

const NESTED_KEYS = Object.freeze({
  cache: new Set(['maxItems', 'stdTTL', 'useBuffer', 'identityVersion']),
  manifest: new Set([
    'enabled', 'required', 'path', 'outDir', 'verifyIntegrity', 'verifyBytes',
    'strictCompatibility', 'allowV1', 'allowLazyFallback', 'enforceRoot',
    'maxArtifactBytes', 'allowedRoots',
  ]),
  security: new Set([
    'allowedProtocols', 'allowRelativeUrls', 'allowFragments',
    'allowProtocolRelative', 'fallbackHref', 'blockUnicodeControlChars',
    'requireTrustedHtmlForRaw', 'acceptLegacyTrustedHtml', 'untrustedRawPolicy',
    'rawAttributePolicy', 'cspNonce', 'autoNonceScripts', 'autoNonceStyles',
    'markdownHtmlPolicy', 'protectReservedHelpers', 'onViolation',
  ]),
  lifecycle: new Set(['closeTimeoutMs', 'watcherDebounceMs']),
  observability: new Set(['enabled', 'slowMs', 'historyLimit', 'prefix']),
  universal: new Set([
    'enabled', 'profile', 'autoBoot', 'rootSelector', 'wrapRoot', 'rootTag',
    'rootClass', 'browserEntry', 'browserBoot',
    'moduleBase', 'descriptorScript', 'stateScript', 'allowCustomCapabilities',
    'allowDynamicModules', 'requireManifestModules', 'capabilities', 'state',
    'manifest', 'security', 'lifecycle',
  ]),
});

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function object(value) { return isPlainObject(value) ? value : {}; }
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
function string(value, fallback = '') {
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
}
function merge(base, overlay) {
  const output = { ...object(base) };
  for (const [key, value] of Object.entries(object(overlay))) {
    output[key] = isPlainObject(value) && isPlainObject(output[key])
      ? merge(output[key], value)
      : value;
  }
  return output;
}
function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
}
function digest(value) {
  return createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
}

function assertKnownKeys(value, allowed, label) {
  if (!isPlainObject(value)) return;
  const unknown = Object.keys(value).filter((key) => !allowed.has(key));
  if (!unknown.length) return;
  throw new ViewConfigurationError(`Unknown RawNode View configuration ${unknown.length === 1 ? 'key' : 'keys'} in ${label}: ${unknown.join(', ')}.`, {
    code: 'VIEW_CONFIGURATION_UNKNOWN_KEY',
    details: { label, unknown, supported: [...allowed].sort() },
  });
}

export class ViewConfigurationError extends Error {
  constructor(message, options = {}) {
    super(message, { cause: options.cause });
    this.name = 'ViewConfigurationError';
    this.code = options.code || 'VIEW_CONFIGURATION_ERROR';
    this.details = options.details || null;
  }
}

export class ViewConfiguration {
  constructor(input = {}, options = {}) {
    const source = object(input);
    const environment = string(options.environment || source.environment || process.env.APP_ENV || process.env.NODE_ENV, 'development').toLowerCase();
    const requestedProfile = source.profile || options.profile || process.env.VIEW_PROFILE || (environment === 'production' ? 'enterprise' : 'compat');
    if (typeof requestedProfile === 'string' && !Object.prototype.hasOwnProperty.call(VIEW_COMPATIBILITY_PROFILES, requestedProfile)) {
      throw new ViewConfigurationError(`Unsupported RawNode View profile '${requestedProfile}'.`, {
        code: 'VIEW_PROFILE_INVALID',
        details: { requested: requestedProfile, supported: Object.keys(VIEW_COMPATIBILITY_PROFILES) },
      });
    }
    const profile = resolveViewCompatibilityProfile(requestedProfile, source.compatibilityOverrides || {});
    if (profile.strictConfiguration) {
      assertKnownKeys(source, TOP_LEVEL_KEYS, 'view');
      for (const [section, allowed] of Object.entries(NESTED_KEYS)) {
        assertKnownKeys(source[section], allowed, `view.${section}`);
      }
      assertKnownKeys(source.limits, new Set(Object.keys(profile.limits)), 'view.limits');
    }
    const compilerValue = string(source.compiler || process.env.RAWNODE_VIEW_COMPILER, 'ir').toLowerCase();
    const compiler = compilerValue.startsWith('ir') ? 'ir' : compilerValue;
    if (!COMPILERS.has(compiler)) {
      throw new ViewConfigurationError(`Unsupported RawNode View compiler '${compilerValue}'.`, {
        code: 'VIEW_COMPILER_INVALID',
        details: { compiler: compilerValue, supported: [...COMPILERS] },
      });
    }

    const configuredManifest = object(source.manifest);
    const configuredSecurity = object(source.security);
    const configuredLimits = object(source.limits);
    const configuredLifecycle = object(source.lifecycle);
    const configuredCache = object(source.cache);
    const configuredObservability = object(source.observability);
    const configuredUniversal = object(source.universal);

    const manifest = {
      enabled: bool(configuredManifest.enabled, profile.manifest.required || environment === 'production'),
      required: bool(configuredManifest.required, profile.manifest.required),
      path: string(configuredManifest.path || source.manifestPath || process.env.VIEW_MANIFEST_PATH, 'storage/framework/views/manifest.json'),
      outDir: string(configuredManifest.outDir || source.cachePath || process.env.VIEW_CACHE_PATH, 'storage/framework/views'),
      verifyIntegrity: bool(configuredManifest.verifyIntegrity, profile.manifest.verifyIntegrity),
      verifyBytes: bool(configuredManifest.verifyBytes, profile.manifest.verifyBytes),
      strictCompatibility: bool(configuredManifest.strictCompatibility, profile.manifest.strictCompatibility),
      allowV1: bool(configuredManifest.allowV1, profile.manifest.allowV1),
      allowLazyFallback: bool(configuredManifest.allowLazyFallback, profile.manifest.allowLazyFallback),
      enforceRoot: bool(configuredManifest.enforceRoot, profile.manifest.enforceRoot),
      maxArtifactBytes: integer(configuredManifest.maxArtifactBytes, 64 * 1024 * 1024, 1),
      allowedRoots: Array.isArray(configuredManifest.allowedRoots)
        ? configuredManifest.allowedRoots.map((value) => String(value))
        : [],
    };

    if (manifest.required && !manifest.enabled) {
      throw new ViewConfigurationError('RawNode View manifest cannot be disabled while it is required.', {
        code: 'VIEW_MANIFEST_REQUIRED_BUT_DISABLED',
      });
    }

    const security = {
      ...configuredSecurity,
      allowedProtocols: Array.isArray(configuredSecurity.allowedProtocols)
        ? [...configuredSecurity.allowedProtocols]
        : ['http:', 'https:', 'mailto:', 'tel:'],
      allowRelativeUrls: bool(configuredSecurity.allowRelativeUrls, true),
      allowFragments: bool(configuredSecurity.allowFragments, true),
      allowProtocolRelative: bool(configuredSecurity.allowProtocolRelative, true),
      requireTrustedHtmlForRaw: bool(configuredSecurity.requireTrustedHtmlForRaw, profile.requireTrustedHtmlForRaw),
      acceptLegacyTrustedHtml: bool(configuredSecurity.acceptLegacyTrustedHtml, profile.acceptLegacyTrustedHtml),
      untrustedRawPolicy: string(configuredSecurity.untrustedRawPolicy, profile.untrustedRawPolicy),
      rawAttributePolicy: string(configuredSecurity.rawAttributePolicy, profile.rawAttributePolicy),
      markdownHtmlPolicy: string(configuredSecurity.markdownHtmlPolicy, 'escape'),
      protectReservedHelpers: bool(configuredSecurity.protectReservedHelpers, profile.protectReservedHelpers),
    };
    for (const [name, value] of Object.entries({
      untrustedRawPolicy: security.untrustedRawPolicy,
      rawAttributePolicy: security.rawAttributePolicy,
    })) {
      if (!['allow', 'warn', 'throw'].includes(value)) {
        throw new ViewConfigurationError(`Unsupported RawNode View ${name} '${value}'.`, {
          code: 'VIEW_SECURITY_POLICY_INVALID',
          details: { name, value, supported: ['allow', 'warn', 'throw'] },
        });
      }
    }
    if (!['escape', 'strip', 'trusted-only', 'allow-safe-subset', 'deny'].includes(security.markdownHtmlPolicy)) {
      throw new ViewConfigurationError(`Unsupported Markdown HTML policy '${security.markdownHtmlPolicy}'.`, {
        code: 'VIEW_MARKDOWN_HTML_POLICY_INVALID',
        details: { value: security.markdownHtmlPolicy },
      });
    }

    const limits = {};
    for (const [key, fallback] of Object.entries(profile.limits)) {
      limits[key] = integer(configuredLimits[key], fallback, key === 'deadlineMs' ? 0 : 1);
    }

    const normalized = {
      profile: profile.name,
      compatibility: profile,
      environment,
      root: string(source.root || process.env.VIEW_ROOT, 'resources/views'),
      compiler,
      hydrate: bool(source.hydrate ?? process.env.RAWNODE_VIEW_HYDRATE, false),
      watch: profile.allowWatchers && bool(source.watch ?? process.env.VIEW_WATCH, environment !== 'production'),
      allowAbsolutePaths: bool(source.allowAbsolutePaths, profile.allowAbsolutePaths),
      strictRoot: bool(source.strictRoot, true),
      enforceRealpathRoot: bool(source.enforceRealpathRoot, profile.enforceRealpathRoot),
      cache: {
        maxItems: integer(configuredCache.maxItems, 5_000, 1),
        stdTTL: integer(configuredCache.stdTTL, 0, 0),
        useBuffer: bool(configuredCache.useBuffer, false),
        identityVersion: profile.cacheIdentityVersion,
      },
      manifest,
      security,
      limits,
      lifecycle: {
        closeTimeoutMs: integer(configuredLifecycle.closeTimeoutMs, 5_000, 1, 120_000),
        watcherDebounceMs: integer(configuredLifecycle.watcherDebounceMs, 25, 0, 10_000),
      },
      observability: {
        enabled: bool(configuredObservability.enabled, true),
        slowMs: integer(configuredObservability.slowMs, 50, 0, 60 * 60 * 1_000),
        historyLimit: integer(configuredObservability.historyLimit, 256, 1, 1_000_000),
        prefix: string(configuredObservability.prefix, 'rawnode_view'),
      },
      namespaces: { ...object(source.namespaces || source.namespace) },
      themes: { ...object(source.themes || source.themeRoots) },
      tenants: { ...object(source.tenants || source.tenantRoots) },
      markdown: merge({ extensions: ['admonitions', 'taskLists', 'codeTabs'] }, source.markdown),
      universal: merge(profile.universal || {}, configuredUniversal),
    };

    normalized.identity = digest({
      profile: normalized.profile,
      compiler: normalized.compiler,
      hydrate: normalized.hydrate,
      security: normalized.security,
      limits: normalized.limits,
      namespaces: normalized.namespaces,
      themes: normalized.themes,
      tenants: normalized.tenants,
      universal: normalized.universal,
    });

    this.value = deepFreeze(normalized);
  }

  get(path, fallback = undefined) {
    if (!path) return this.value;
    let current = this.value;
    for (const part of String(path).split('.')) {
      if (!current || !Object.prototype.hasOwnProperty.call(current, part)) return fallback;
      current = current[part];
    }
    return current;
  }

  toJSON() { return this.value; }
  snapshot() {
    return Object.freeze({
      profile: this.value.profile,
      environment: this.value.environment,
      root: this.value.root,
      compiler: this.value.compiler,
      hydrate: this.value.hydrate,
      watch: this.value.watch,
      manifest: { ...this.value.manifest },
      universal: { ...this.value.universal },
      identity: this.value.identity,
    });
  }
}

export function normalizeViewConfiguration(input = {}, options = {}) {
  return input instanceof ViewConfiguration ? input : new ViewConfiguration(input, options);
}

export default ViewConfiguration;
