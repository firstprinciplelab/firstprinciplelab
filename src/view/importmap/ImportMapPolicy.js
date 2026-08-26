'use strict';

import {
  ImportMapConfigurationError,
  ImportMapSecurityError,
} from './ImportMapError.js';

const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/;
const WHITESPACE = /\s/;
const DANGEROUS_PROTOCOLS = new Set([
  'javascript:',
  'data:',
  'vbscript:',
  'file:',
  'filesystem:',
]);

const PROFILE_DEFAULTS = Object.freeze({
  compat: Object.freeze({
    profile: 'compat',
    strict: false,
    normalizeLegacyWildcards: true,
    sameOrigin: false,
    requireHttpsExternal: false,
    allowProtocolRelative: false,
    allowBlob: false,
    maxImports: 8_192,
    maxScopes: 512,
    maxEntriesPerScope: 4_096,
    maxJsonBytes: 2 * 1024 * 1024,
    invalidEntry: 'warn',
  }),

  enterprise: Object.freeze({
    profile: 'enterprise',
    strict: true,
    normalizeLegacyWildcards: true,
    sameOrigin: true,
    requireHttpsExternal: true,
    allowProtocolRelative: false,
    allowBlob: false,
    maxImports: 4_096,
    maxScopes: 256,
    maxEntriesPerScope: 2_048,
    maxJsonBytes: 1024 * 1024,
    invalidEntry: 'throw',
  }),

  production: Object.freeze({
    profile: 'production',
    strict: true,
    normalizeLegacyWildcards: true,
    sameOrigin: true,
    requireHttpsExternal: true,
    allowProtocolRelative: false,
    allowBlob: false,
    maxImports: 4_096,
    maxScopes: 256,
    maxEntriesPerScope: 2_048,
    maxJsonBytes: 1024 * 1024,
    invalidEntry: 'throw',
  }),

  strict: Object.freeze({
    profile: 'strict',
    strict: true,
    normalizeLegacyWildcards: false,
    sameOrigin: true,
    requireHttpsExternal: true,
    allowProtocolRelative: false,
    allowBlob: false,
    maxImports: 2_048,
    maxScopes: 128,
    maxEntriesPerScope: 1_024,
    maxJsonBytes: 512 * 1024,
    invalidEntry: 'throw',
  }),
});

function plainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function stringList(value) {
  if (value == null || value === false) return [];
  const input = Array.isArray(value) ? value : String(value).split(',');
  return Array.from(new Set(input.map((item) => String(item).trim()).filter(Boolean)));
}

function integer(value, fallback, min, max) {
  const normalized = Number(value);
  return Number.isSafeInteger(normalized) && normalized >= min && normalized <= max
    ? normalized
    : fallback;
}

function normalizeBaseUrl(value) {
  const raw = String(value || 'http://rawnode.local/').trim();
  try {
    return new URL(raw, 'http://rawnode.local/');
  } catch (error) {
    throw new ImportMapConfigurationError(`Invalid import-map base URL '${raw}'.`, {
      code: 'IMPORTMAP_BASE_URL_INVALID',
      cause: error,
      details: { baseUrl: raw },
    });
  }
}

function normalizeOrigin(value, baseUrl) {
  try {
    return new URL(String(value), baseUrl).origin;
  } catch {
    return null;
  }
}

function normalizePrefix(value) {
  const input = String(value || '').trim();
  if (!input) return null;
  return input.endsWith('/') ? input : `${input}/`;
}

function outputUrl(url, baseUrl, preserveAbsolute = false) {
  if (!preserveAbsolute && url.origin === baseUrl.origin) {
    return `${url.pathname}${url.search}${url.hash}`;
  }
  return url.href;
}

/**
 * Security and normalization policy used by ImportMapManager.
 */
export class ImportMapPolicy {
  constructor(options = {}) {
    const supplied = plainObject(options) ? options : {};
    const profileName = String(supplied.profile || 'compat').trim().toLowerCase();
    const preset = PROFILE_DEFAULTS[profileName] || PROFILE_DEFAULTS.compat;

    this.profile = preset.profile;
    this.strict = supplied.strict ?? preset.strict;
    this.normalizeLegacyWildcards = supplied.normalizeLegacyWildcards ?? preset.normalizeLegacyWildcards;
    this.sameOrigin = supplied.sameOrigin ?? preset.sameOrigin;
    this.requireHttpsExternal = supplied.requireHttpsExternal ?? preset.requireHttpsExternal;
    this.allowProtocolRelative = supplied.allowProtocolRelative ?? preset.allowProtocolRelative;
    this.allowBlob = supplied.allowBlob ?? preset.allowBlob;
    this.invalidEntry = supplied.invalidEntry || preset.invalidEntry;

    this.maxImports = integer(supplied.maxImports, preset.maxImports, 1, 100_000);
    this.maxScopes = integer(supplied.maxScopes, preset.maxScopes, 0, 10_000);
    this.maxEntriesPerScope = integer(
      supplied.maxEntriesPerScope,
      preset.maxEntriesPerScope,
      1,
      100_000,
    );
    this.maxJsonBytes = integer(
      supplied.maxJsonBytes,
      preset.maxJsonBytes,
      1_024,
      64 * 1024 * 1024,
    );

    this.baseUrl = normalizeBaseUrl(supplied.baseUrl || supplied.appUrl || supplied.origin);
    this.allowedOrigins = new Set(
      stringList(supplied.allowedOrigins)
        .map((origin) => normalizeOrigin(origin, this.baseUrl))
        .filter(Boolean),
    );
    this.allowedOrigins.add(this.baseUrl.origin);

    this.allowedPrefixes = stringList(supplied.allowedPrefixes)
      .map(normalizePrefix)
      .filter(Boolean);
    this.deniedSpecifiers = stringList(supplied.deniedSpecifiers);
    this.deniedTargets = stringList(supplied.deniedTargets);
    this.preserveAbsoluteSameOrigin = supplied.preserveAbsoluteSameOrigin === true;
    this.onWarning = typeof supplied.onWarning === 'function' ? supplied.onWarning : null;
  }

  clone(overrides = {}) {
    return new ImportMapPolicy({
      profile: this.profile,
      strict: this.strict,
      normalizeLegacyWildcards: this.normalizeLegacyWildcards,
      sameOrigin: this.sameOrigin,
      requireHttpsExternal: this.requireHttpsExternal,
      allowProtocolRelative: this.allowProtocolRelative,
      allowBlob: this.allowBlob,
      invalidEntry: this.invalidEntry,
      maxImports: this.maxImports,
      maxScopes: this.maxScopes,
      maxEntriesPerScope: this.maxEntriesPerScope,
      maxJsonBytes: this.maxJsonBytes,
      baseUrl: this.baseUrl.href,
      allowedOrigins: Array.from(this.allowedOrigins),
      allowedPrefixes: this.allowedPrefixes,
      deniedSpecifiers: this.deniedSpecifiers,
      deniedTargets: this.deniedTargets,
      preserveAbsoluteSameOrigin: this.preserveAbsoluteSameOrigin,
      onWarning: this.onWarning,
      ...overrides,
    });
  }

  warning(code, message, details = null) {
    const warning = Object.freeze({ code, message, details });
    try { this.onWarning?.(warning); } catch {}
    return warning;
  }

  normalizeSpecifier(rawSpecifier, warnings = []) {
    let specifier = String(rawSpecifier ?? '').trim();

    if (!specifier) {
      throw new ImportMapConfigurationError('Import-map specifiers must not be empty.', {
        code: 'IMPORTMAP_SPECIFIER_EMPTY',
      });
    }

    if (CONTROL_CHARS.test(specifier) || WHITESPACE.test(specifier)) {
      throw new ImportMapConfigurationError(`Invalid import-map specifier '${specifier}'.`, {
        code: 'IMPORTMAP_SPECIFIER_INVALID',
        details: { specifier },
      });
    }

    for (const denied of this.deniedSpecifiers) {
      if (specifier === denied || specifier.startsWith(denied)) {
        throw new ImportMapSecurityError(`Import-map specifier '${specifier}' is denied by policy.`, {
          code: 'IMPORTMAP_SPECIFIER_DENIED',
          details: { specifier, denied },
        });
      }
    }

    if (specifier.endsWith('/*')) {
      if (!this.normalizeLegacyWildcards) {
        throw new ImportMapConfigurationError(
          `Import-map wildcard '${specifier}' is not native syntax. Use a trailing-slash prefix instead.`,
          {
            code: 'IMPORTMAP_WILDCARD_UNSUPPORTED',
            details: { specifier, replacement: specifier.slice(0, -1) },
          },
        );
      }

      const normalized = specifier.slice(0, -1);
      warnings.push(this.warning(
        'IMPORTMAP_WILDCARD_NORMALIZED',
        `Normalized legacy wildcard '${specifier}' to native prefix '${normalized}'.`,
        { from: specifier, to: normalized },
      ));
      specifier = normalized;
    }

    return specifier;
  }

  normalizeTarget(rawTarget, specifier, warnings = [], options = {}) {
    if (typeof rawTarget !== 'string') {
      throw new ImportMapConfigurationError(`Target for '${specifier}' must be a string URL.`, {
        code: 'IMPORTMAP_TARGET_INVALID_TYPE',
        details: { specifier, type: typeof rawTarget },
      });
    }

    let target = rawTarget.trim();
    if (!target) {
      throw new ImportMapConfigurationError(`Target for '${specifier}' must not be empty.`, {
        code: 'IMPORTMAP_TARGET_EMPTY',
        details: { specifier },
      });
    }

    if (CONTROL_CHARS.test(target)) {
      throw new ImportMapSecurityError(`Target for '${specifier}' contains control characters.`, {
        code: 'IMPORTMAP_TARGET_CONTROL_CHARACTERS',
        details: { specifier },
      });
    }

    if (target.endsWith('/*')) {
      if (!this.normalizeLegacyWildcards) {
        throw new ImportMapConfigurationError(
          `Import-map target wildcard '${target}' is not native syntax. Use a trailing-slash prefix instead.`,
          {
            code: 'IMPORTMAP_TARGET_WILDCARD_UNSUPPORTED',
            details: { specifier, target, replacement: target.slice(0, -1) },
          },
        );
      }

      const normalized = target.slice(0, -1);
      warnings.push(this.warning(
        'IMPORTMAP_TARGET_WILDCARD_NORMALIZED',
        `Normalized legacy target wildcard '${target}' to '${normalized}'.`,
        { specifier, from: target, to: normalized },
      ));
      target = normalized;
    }

    if (specifier.endsWith('/') && !target.endsWith('/')) {
      if (this.strict) {
        throw new ImportMapConfigurationError(
          `Prefix specifier '${specifier}' must map to a target ending in '/'.`,
          {
            code: 'IMPORTMAP_PREFIX_TARGET_INVALID',
            details: { specifier, target },
          },
        );
      }

      target = `${target}/`;
      warnings.push(this.warning(
        'IMPORTMAP_PREFIX_TARGET_NORMALIZED',
        `Appended '/' to prefix target for '${specifier}'.`,
        { specifier, target },
      ));
    }

    if (target.startsWith('//') && !this.allowProtocolRelative) {
      throw new ImportMapSecurityError(
        `Protocol-relative target '${target}' is not allowed for '${specifier}'.`,
        {
          code: 'IMPORTMAP_PROTOCOL_RELATIVE_DENIED',
          details: { specifier, target },
        },
      );
    }

    let url;
    try {
      url = new URL(target, options.baseUrl || this.baseUrl);
    } catch (error) {
      throw new ImportMapConfigurationError(`Invalid URL '${target}' for '${specifier}'.`, {
        code: 'IMPORTMAP_TARGET_URL_INVALID',
        cause: error,
        details: { specifier, target },
      });
    }

    const protocol = url.protocol.toLowerCase();
    if (DANGEROUS_PROTOCOLS.has(protocol) || (protocol === 'blob:' && !this.allowBlob)) {
      throw new ImportMapSecurityError(
        `Protocol '${protocol}' is not allowed for import-map target '${specifier}'.`,
        {
          code: 'IMPORTMAP_TARGET_PROTOCOL_DENIED',
          details: { specifier, target, protocol },
        },
      );
    }

    for (const denied of this.deniedTargets) {
      if (url.href.startsWith(denied) || url.pathname.startsWith(denied)) {
        throw new ImportMapSecurityError(`Target '${target}' is denied by import-map policy.`, {
          code: 'IMPORTMAP_TARGET_DENIED',
          details: { specifier, target, denied },
        });
      }
    }

    const external = url.origin !== this.baseUrl.origin;
    if (external && this.sameOrigin && !this.allowedOrigins.has(url.origin)) {
      throw new ImportMapSecurityError(
        `External origin '${url.origin}' is not allowed for '${specifier}'.`,
        {
          code: 'IMPORTMAP_TARGET_ORIGIN_DENIED',
          details: {
            specifier,
            target,
            origin: url.origin,
            allowedOrigins: Array.from(this.allowedOrigins),
          },
        },
      );
    }

    if (external && this.requireHttpsExternal && url.protocol !== 'https:') {
      throw new ImportMapSecurityError(
        `External target '${target}' for '${specifier}' must use HTTPS.`,
        {
          code: 'IMPORTMAP_TARGET_HTTPS_REQUIRED',
          details: { specifier, target },
        },
      );
    }

    if (this.allowedPrefixes.length && url.origin === this.baseUrl.origin) {
      const allowed = this.allowedPrefixes.some((prefix) => url.pathname.startsWith(prefix));
      if (!allowed) {
        throw new ImportMapSecurityError(
          `Same-origin target '${url.pathname}' is outside the allowed import-map prefixes.`,
          {
            code: 'IMPORTMAP_TARGET_PREFIX_DENIED',
            details: {
              specifier,
              target: url.pathname,
              allowedPrefixes: this.allowedPrefixes,
            },
          },
        );
      }
    }

    return outputUrl(url, this.baseUrl, this.preserveAbsoluteSameOrigin);
  }

  normalizeScope(rawScope) {
    const scope = String(rawScope ?? '').trim();
    if (!scope) {
      throw new ImportMapConfigurationError('Import-map scope keys must not be empty.', {
        code: 'IMPORTMAP_SCOPE_EMPTY',
      });
    }

    let url;
    try {
      url = new URL(scope, this.baseUrl);
    } catch (error) {
      throw new ImportMapConfigurationError(`Invalid import-map scope '${scope}'.`, {
        code: 'IMPORTMAP_SCOPE_INVALID',
        cause: error,
        details: { scope },
      });
    }

    if (url.origin !== this.baseUrl.origin && this.sameOrigin && !this.allowedOrigins.has(url.origin)) {
      throw new ImportMapSecurityError(`Import-map scope origin '${url.origin}' is not allowed.`, {
        code: 'IMPORTMAP_SCOPE_ORIGIN_DENIED',
        details: { scope, origin: url.origin },
      });
    }

    return outputUrl(url, this.baseUrl, this.preserveAbsoluteSameOrigin);
  }

  snapshot() {
    return Object.freeze({
      profile: this.profile,
      strict: this.strict,
      normalizeLegacyWildcards: this.normalizeLegacyWildcards,
      sameOrigin: this.sameOrigin,
      requireHttpsExternal: this.requireHttpsExternal,
      allowProtocolRelative: this.allowProtocolRelative,
      allowBlob: this.allowBlob,
      maxImports: this.maxImports,
      maxScopes: this.maxScopes,
      maxEntriesPerScope: this.maxEntriesPerScope,
      maxJsonBytes: this.maxJsonBytes,
      baseUrl: this.baseUrl.href,
      allowedOrigins: Array.from(this.allowedOrigins),
      allowedPrefixes: this.allowedPrefixes.slice(),
    });
  }
}

export function resolveImportMapPolicy(profileOrOptions = 'compat', overrides = {}) {
  if (profileOrOptions instanceof ImportMapPolicy) {
    return Object.keys(overrides || {}).length
      ? profileOrOptions.clone(overrides)
      : profileOrOptions;
  }

  if (typeof profileOrOptions === 'string') {
    return new ImportMapPolicy({ profile: profileOrOptions, ...overrides });
  }

  return new ImportMapPolicy({ ...(profileOrOptions || {}), ...(overrides || {}) });
}

export { PROFILE_DEFAULTS as IMPORT_MAP_PROFILES };
export default ImportMapPolicy;
