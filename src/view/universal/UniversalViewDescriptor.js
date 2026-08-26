'use strict';

import {
  UNIVERSAL_BROWSER_CAPABILITIES,
  UNIVERSAL_DEFAULT_LIMITS,
  UNIVERSAL_HYDRATION_STRATEGIES,
  UNIVERSAL_VIEW_PROTOCOL_VERSION,
  UNIVERSAL_VIEW_VERSION,
} from './constants.js';
import {
  UniversalViewCapabilityError,
  UniversalViewConfigurationError,
  UniversalViewSecurityError,
} from './errors/UniversalViewError.js';
import { byteLength, deepFreeze, sha256, stableStringify, uniqueStrings } from './support/safe.js';

const CAPABILITIES = new Set(UNIVERSAL_BROWSER_CAPABILITIES);
const STRATEGIES = new Set(UNIVERSAL_HYDRATION_STRATEGIES);
const SAFE_ID = /^[a-z0-9][a-z0-9._:-]{0,255}$/i;
const SAFE_VIEW = /^[a-z0-9_@.-]+(?:(?:::|\/)[a-z0-9_@.-]+)*$/i;
const SAFE_IMPORT_ALIAS = /^#[a-z0-9][a-z0-9._/-]*$/i;

function hasPathTraversal(value) {
  let decoded = String(value || '').replaceAll('\\', '/');
  for (let pass = 0; pass < 3; pass++) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next.replaceAll('\\', '/');
    } catch { break; }
  }
  return decoded.split('/').some((segment) => segment === '..');
}

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function normalizeModule(value, options = {}) {
  if (value == null || value === '') return null;
  const module = String(value).trim();
  const maxBytes = options.maxBytes
    || UNIVERSAL_DEFAULT_LIMITS.maxModuleSpecifierBytes;
  if (!module || module.includes('\0')) {
    throw new UniversalViewSecurityError(
      'Universal View module specifier is empty or invalid.',
      { code: 'UNIVERSAL_VIEW_MODULE_SPECIFIER_INVALID' },
    );
  }
  if (byteLength(module) > maxBytes) {
    throw new UniversalViewSecurityError(
      'Universal View module specifier exceeds the configured byte limit.',
      {
        code: 'UNIVERSAL_VIEW_MODULE_SPECIFIER_BYTES',
        details: { bytes: byteLength(module), maxBytes },
      },
    );
  }

  const prefixes = Array.isArray(options.allowedModulePrefixes)
    ? options.allowedModulePrefixes.map(String)
    : null;
  const prefixAllowed = !prefixes?.length
    || prefixes.some((prefix) => (
      prefix === '#'
        ? module.startsWith('#')
        : module.startsWith(prefix)
    ));

  if (module.startsWith('#')) {
    if (!SAFE_IMPORT_ALIAS.test(module) || !prefixAllowed) {
      throw new UniversalViewSecurityError(
        `Universal View module alias is denied: ${module}.`,
        {
          code: 'UNIVERSAL_VIEW_MODULE_ALIAS_DENIED',
          details: { module, allowedModulePrefixes: prefixes || [] },
        },
      );
    }
    return module;
  }

  const pathLike = module.startsWith('/')
    || module.startsWith('./')
    || module.startsWith('../');
  if (pathLike) {
    if (hasPathTraversal(module)) {
      throw new UniversalViewSecurityError(
        `Universal View module path traversal is denied: ${module}.`,
        {
          code: 'UNIVERSAL_VIEW_MODULE_TRAVERSAL',
          details: { module },
        },
      );
    }
    if (!prefixAllowed) {
      throw new UniversalViewSecurityError(
        `Universal View module path is denied: ${module}.`,
        {
          code: 'UNIVERSAL_VIEW_MODULE_PREFIX_DENIED',
          details: { module, allowedModulePrefixes: prefixes || [] },
        },
      );
    }
    return module;
  }

  let parsed = null;
  try { parsed = new URL(module); } catch {}
  if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) {
    throw new UniversalViewSecurityError(
      `Unsupported Universal View module specifier: ${module}.`,
      {
        code: 'UNIVERSAL_VIEW_MODULE_SPECIFIER_INVALID',
        details: { module },
      },
    );
  }
  const allowedOrigins = new Set(
    (options.allowedModuleOrigins || []).map(String),
  );
  if (!allowedOrigins.has(parsed.origin)) {
    throw new UniversalViewSecurityError(
      `Universal View module origin is denied: ${parsed.origin}.`,
      {
        code: 'UNIVERSAL_VIEW_MODULE_ORIGIN_DENIED',
        details: { module, origin: parsed.origin },
      },
    );
  }
  return parsed.href;
}

function normalizeCapabilities(value, options = {}) {
  const maximum = options.max || UNIVERSAL_DEFAULT_LIMITS.maxCapabilities;
  const capabilities = uniqueStrings(value, { max: maximum + 1, maxBytes: 128 });
  if (capabilities.length > maximum) {
    throw new UniversalViewCapabilityError(
      `Universal View capabilities exceed the maximum of ${maximum}.`,
      {
        code: 'UNIVERSAL_VIEW_CAPABILITY_LIMIT',
        details: { count: capabilities.length, maximum },
      },
    );
  }
  for (const capability of capabilities) {
    if (!CAPABILITIES.has(capability) && options.allowCustom !== true) {
      throw new UniversalViewCapabilityError(`Unknown Universal View capability '${capability}'.`, {
        code: 'UNIVERSAL_VIEW_CAPABILITY_UNKNOWN',
        details: { capability, supported: UNIVERSAL_BROWSER_CAPABILITIES },
      });
    }
  }
  return capabilities;
}

function normalizeStrategy(value, fallback = 'load') {
  const strategy = String(value || fallback).trim().toLowerCase();
  if (!STRATEGIES.has(strategy)) {
    throw new UniversalViewConfigurationError(`Unsupported hydration strategy '${strategy}'.`, {
      code: 'UNIVERSAL_VIEW_HYDRATION_STRATEGY_INVALID',
      details: { strategy, supported: UNIVERSAL_HYDRATION_STRATEGIES },
    });
  }
  return strategy;
}

function boundedArray(value, maximum, label) {
  const list = Array.isArray(value) ? value : [];
  if (list.length > maximum) {
    throw new UniversalViewConfigurationError(
      `${label} exceeds the maximum of ${maximum}.`,
      {
        code: 'UNIVERSAL_VIEW_DESCRIPTOR_COLLECTION_LIMIT',
        details: { label, count: list.length, maximum },
      },
    );
  }
  return list;
}

function normalizeMismatch(value = 'recover-boundary') {
  const policy = String(value || 'recover-boundary').trim().toLowerCase();
  if (!['recover-boundary', 'warn', 'throw', 'reload'].includes(policy)) {
    throw new UniversalViewConfigurationError(
      `Unsupported hydration mismatch policy '${policy}'.`,
      {
        code: 'UNIVERSAL_VIEW_MISMATCH_POLICY_INVALID',
        details: { policy },
      },
    );
  }
  return policy;
}

function normalizeIsland(input, index, options) {
  const source = typeof input === 'string' ? { name: input } : object(input);
  const name = String(source.name || source.id || '').trim();
  if (!name || !SAFE_ID.test(name)) throw new UniversalViewConfigurationError(`Universal View island at index ${index} requires a safe name.`, { code: 'UNIVERSAL_VIEW_ISLAND_NAME_INVALID' });
  return {
    id: String(source.id || `${name}:${index}`),
    name,
    selector: source.selector ? String(source.selector) : `[data-rn-island="${name}"]`,
    strategy: normalizeStrategy(source.strategy || source.hydrate || source.mode, 'load'),
    media: source.media ? String(source.media) : null,
    module: normalizeModule(source.module || source.specifier, options),
    integrity: source.integrity ? String(source.integrity) : null,
    required: source.required !== false,
    capabilities: normalizeCapabilities(source.capabilities || [], options),
  };
}

function normalizeCompanion(input, index, options) {
  const source = typeof input === 'string' ? { module: input } : object(input);
  const module = normalizeModule(source.module || source.specifier, options);
  if (!module) throw new UniversalViewConfigurationError(`Universal View companion at index ${index} requires a module.`, { code: 'UNIVERSAL_VIEW_COMPANION_MODULE_REQUIRED' });
  return {
    id: String(source.id || `companion:${index}`),
    module,
    integrity: source.integrity ? String(source.integrity) : null,
    strategy: normalizeStrategy(source.strategy || source.hydrate, 'load'),
    required: source.required !== false,
    capabilities: normalizeCapabilities(source.capabilities || [], options),
  };
}

function normalizeResource(input, index) {
  const source = typeof input === 'string' ? { key: input } : object(input);
  const key = String(source.key || source.name || '').trim();
  if (!key || byteLength(key) > 2_048) throw new UniversalViewConfigurationError(`Universal View resource at index ${index} requires a bounded key.`, { code: 'UNIVERSAL_VIEW_RESOURCE_KEY_INVALID' });
  return {
    key,
    endpoint: source.endpoint ? String(source.endpoint) : null,
    method: String(source.method || 'GET').toUpperCase(),
    cache: source.cache === false ? false : object(source.cache),
    persist: source.persist === true || (source.persist && typeof source.persist === 'object') ? source.persist : false,
    offline: source.offline === true || (source.offline && typeof source.offline === 'object') ? source.offline : false,
  };
}

export class UniversalViewDescriptor {
  constructor(input = {}, options = {}) {
    const source = object(input);
    const view = String(source.view || source.viewName || '').trim();
    if (!view || (!SAFE_VIEW.test(view) && !options.allowAbsoluteView)) {
      throw new UniversalViewConfigurationError(`Invalid Universal View name '${view || '(empty)'}'.`, {
        code: 'UNIVERSAL_VIEW_NAME_INVALID',
        details: { view },
      });
    }
    const id = String(source.id || `view:${sha256(`${view}:${source.variant || ''}`).slice(0, 20)}`);
    if (!SAFE_ID.test(id)) throw new UniversalViewConfigurationError(`Invalid Universal View descriptor id '${id}'.`, { code: 'UNIVERSAL_VIEW_DESCRIPTOR_ID_INVALID' });

    const capabilities = normalizeCapabilities(source.capabilities || [], options);
    const maxIslands = options.maxIslands || UNIVERSAL_DEFAULT_LIMITS.maxIslands;
    const maxCompanions = options.maxCompanions || UNIVERSAL_DEFAULT_LIMITS.maxCompanions;
    const maxResources = options.maxResources || UNIVERSAL_DEFAULT_LIMITS.maxResources;
    const islands = boundedArray(source.islands, maxIslands, 'Universal View islands')
      .map((entry, index) => normalizeIsland(entry, index, options));
    const companions = boundedArray(source.companions, maxCompanions, 'Universal View companions')
      .map((entry, index) => normalizeCompanion(entry, index, options));
    const resources = boundedArray(source.resources, maxResources, 'Universal View resources')
      .map(normalizeResource);

    for (const island of islands) for (const capability of island.capabilities) if (!capabilities.includes(capability)) capabilities.push(capability);
    for (const companion of companions) for (const capability of companion.capabilities) if (!capabilities.includes(capability)) capabilities.push(capability);
    if (islands.length && !capabilities.includes('islands')) capabilities.push('islands');
    if (companions.length && !capabilities.includes('companions')) capabilities.push('companions');
    if (resources.length && !capabilities.includes('resources')) capabilities.push('resources');

    const descriptor = {
      schemaVersion: 1,
      protocolVersion: Number(source.protocolVersion) || UNIVERSAL_VIEW_PROTOCOL_VERSION,
      runtimeVersion: UNIVERSAL_VIEW_VERSION,
      id,
      view,
      variant: source.variant ? String(source.variant) : null,
      buildId: source.buildId ? String(source.buildId) : null,
      sourceHash: source.sourceHash ? String(source.sourceHash) : null,
      rootSelector: Object.prototype.hasOwnProperty.call(source, 'rootSelector')
        ? (source.rootSelector ? String(source.rootSelector) : null)
        : `[data-rn-view-id="${id}"]`,
      hydration: {
        enabled: source.hydration?.enabled !== false && source.hydrate !== false,
        strategy: normalizeStrategy(source.hydration?.strategy || source.strategy, 'load'),
        timeoutMs: Math.max(0, Number(source.hydration?.timeoutMs || options.hydrationTimeoutMs || UNIVERSAL_DEFAULT_LIMITS.hydrationTimeoutMs)),
        mismatch: normalizeMismatch(source.hydration?.mismatch || options.mismatch),
        media: source.hydration?.media ? String(source.hydration.media) : null,
        rootMargin: source.hydration?.rootMargin ? String(source.hydration.rootMargin) : null,
        events: Array.isArray(source.hydration?.events)
          ? uniqueStrings(source.hydration.events, { max: 32, maxBytes: 128 })
          : null,
      },
      artifacts: {
        dom: source.artifacts?.dom ? {
          module: normalizeModule(source.artifacts.dom.module || source.artifacts.dom.specifier, options),
          sha256: source.artifacts.dom.sha256 ? String(source.artifacts.dom.sha256) : null,
          bytes: Number(source.artifacts.dom.bytes) || null,
        } : null,
        ssr: source.artifacts?.ssr ? { ...source.artifacts.ssr } : null,
      },
      capabilities,
      publicState: {
        id: String(source.publicState?.id || id),
        keys: uniqueStrings(source.publicState?.keys || source.stateKeys || [], { max: UNIVERSAL_DEFAULT_LIMITS.maxPublicStateKeys, maxBytes: 2_048 }),
        sha256: source.publicState?.sha256 ? String(source.publicState.sha256) : null,
        bytes: Number(source.publicState?.bytes) || 0,
      },
      islands,
      companions,
      resources,
      ownership: {
        navigation: 'sdspa',
        dom: 'view',
        reactivity: 'reactive',
        realtime: 'raw-socket-client-or-live',
        live: 'live',
        editor: 'editor',
      },
      metadata: object(source.metadata),
    };

    const canonical = stableStringify(descriptor);
    descriptor.integrity = {
      algorithm: 'sha256',
      descriptor: sha256(canonical),
    };
    if (byteLength(canonical) > (options.maxDescriptorBytes || UNIVERSAL_DEFAULT_LIMITS.maxDescriptorBytes)) {
      throw new UniversalViewConfigurationError('Universal View descriptor exceeds the configured byte limit.', {
        code: 'UNIVERSAL_VIEW_DESCRIPTOR_BYTES',
        details: { bytes: byteLength(canonical), maxBytes: options.maxDescriptorBytes || UNIVERSAL_DEFAULT_LIMITS.maxDescriptorBytes },
      });
    }
    this.value = deepFreeze(descriptor);
  }

  toJSON() { return this.value; }
  snapshot() { return this.value; }
  get id() { return this.value.id; }
  get view() { return this.value.view; }
}

export function createUniversalViewDescriptor(input = {}, options = {}) {
  return input instanceof UniversalViewDescriptor ? input : new UniversalViewDescriptor(input, options);
}

export default UniversalViewDescriptor;
