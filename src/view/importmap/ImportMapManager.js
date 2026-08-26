'use strict';

import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import {
  ImportMapConfigurationError,
  ImportMapResolutionError,
} from './ImportMapError.js';
import {
  ImportMapPolicy,
  resolveImportMapPolicy,
} from './ImportMapPolicy.js';

const RESERVED_CONFIGURATION_KEYS = new Set([
  'enabled',
  'profile',
  'imports',
  'scopes',
  'preload',
  'resources',
  'security',
  'rendering',
  'diagnostics',
  'metadata',
  'baseUrl',
  'appUrl',
  'origin',
  'buildId',
  'version',
  'schemaVersion',
]);

const HTML_ATTR_NAME = /^[A-Za-z_:][A-Za-z0-9:._-]*$/;

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function asArray(value) {
  if (value == null || value === false) return [];
  return Array.isArray(value) ? value.slice() : [value];
}

function uniqueStrings(value) {
  return Array.from(new Set(asArray(value).map((item) => String(item).trim()).filter(Boolean)));
}

function freezeObject(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) freezeObject(child);
  return Object.freeze(value);
}

function sortObject(input) {
  const output = Object.create(null);
  for (const key of Object.keys(input || {}).sort()) output[key] = input[key];
  return output;
}

function stablePayload(value) {
  if (Array.isArray(value)) return value.map(stablePayload);
  if (!isPlainObject(value)) return value;
  const output = Object.create(null);
  for (const key of Object.keys(value).sort()) output[key] = stablePayload(value[key]);
  return output;
}

function stableStringify(value, pretty = false) {
  return JSON.stringify(stablePayload(value), null, pretty ? 2 : 0);
}

function jsonForScript(value, pretty = false) {
  return stableStringify(value, pretty)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeBoolean(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).trim().toLowerCase());
}

function byteLength(value) {
  return Buffer.byteLength(String(value ?? ''), 'utf8');
}

function hashText(value) {
  return createHash('sha256').update(String(value), 'utf8').digest('base64url');
}

function mapLike(value) {
  return isPlainObject(value) ? value : Object.create(null);
}

function extractLegacyImports(source) {
  const output = Object.create(null);
  for (const [key, value] of Object.entries(mapLike(source))) {
    if (RESERVED_CONFIGURATION_KEYS.has(key)) continue;
    if (typeof value === 'string') output[key] = value;
  }
  return output;
}

function normalizeDefinition(source) {
  const raw = mapLike(source);
  const structured = isPlainObject(raw.imports) || isPlainObject(raw.scopes);
  const imports = structured ? mapLike(raw.imports) : extractLegacyImports(raw);

  return {
    enabled: raw.enabled !== false,
    profile: raw.profile || null,
    baseUrl: raw.baseUrl || raw.appUrl || raw.origin || null,
    imports,
    scopes: mapLike(raw.scopes),
    preload: uniqueStrings(raw.preload),
    resources: mapLike(raw.resources),
    security: mapLike(raw.security),
    rendering: mapLike(raw.rendering),
    diagnostics: mapLike(raw.diagnostics),
    metadata: mapLike(raw.metadata),
    buildId: raw.buildId || null,
    version: raw.version || null,
    schemaVersion: Number.isSafeInteger(raw.schemaVersion) ? raw.schemaVersion : 1,
  };
}

function normalizeResourceMetadata(input) {
  const output = Object.create(null);
  for (const [specifier, raw] of Object.entries(mapLike(input))) {
    if (!isPlainObject(raw)) continue;
    output[specifier] = Object.freeze({
      integrity: raw.integrity ? String(raw.integrity) : null,
      crossorigin: raw.crossorigin ? String(raw.crossorigin) : null,
      referrerpolicy: raw.referrerpolicy ? String(raw.referrerpolicy) : null,
      fetchpriority: raw.fetchpriority ? String(raw.fetchpriority) : null,
      media: raw.media ? String(raw.media) : null,
    });
  }
  return Object.freeze(output);
}

function longestPrefixMatch(map, specifier) {
  let selected = null;
  for (const key of Object.keys(map || {})) {
    if (!key.endsWith('/')) continue;
    if (!specifier.startsWith(key)) continue;
    if (selected == null || key.length > selected.length) selected = key;
  }
  return selected;
}

function resolveFromMap(map, specifier) {
  if (!map || typeof map !== 'object') return null;
  if (Object.prototype.hasOwnProperty.call(map, specifier)) return map[specifier];
  const prefix = longestPrefixMatch(map, specifier);
  if (!prefix) return null;
  const target = map[prefix];
  if (typeof target !== 'string' || !target.endsWith('/')) return null;
  return `${target}${specifier.slice(prefix.length)}`;
}

function normalizeParentUrl(parentUrl, baseUrl) {
  if (!parentUrl) return null;
  try { return new URL(String(parentUrl), baseUrl).href; }
  catch { return null; }
}

function isRenderState(value) {
  if (!value || typeof value !== 'object') return false;
  return typeof value.include === 'function'
    || Object.prototype.hasOwnProperty.call(value, '__vite')
    || Object.prototype.hasOwnProperty.call(value, '__rnImportMap')
    || Object.prototype.hasOwnProperty.call(value, 'viewName');
}

function safeCustomAttributes(attributes = {}) {
  const output = Object.create(null);
  for (const [name, value] of Object.entries(attributes || {})) {
    const normalized = String(name || '').toLowerCase();
    if (!HTML_ATTR_NAME.test(name)) continue;
    if (!normalized.startsWith('data-') && !normalized.startsWith('aria-')) continue;
    output[name] = value;
  }
  return output;
}

function attrsToString(attributes = {}) {
  const out = [];
  for (const [name, value] of Object.entries(attributes || {})) {
    if (!HTML_ATTR_NAME.test(name) || value === false || value == null) continue;
    if (value === true) out.push(name);
    else out.push(`${name}="${escapeAttr(value)}"`);
  }
  return out.length ? ` ${out.join(' ')}` : '';
}

/**
 * Canonical import-map registry, validator, resolver, renderer and diagnostics
 * surface for RawNode View.
 */
export class ImportMapManager {
  constructor(definition = {}, options = {}) {
    this.logger = options.logger || null;
    this.events = options.events || null;
    this._closed = false;
    this._compiled = null;
    this._definition = normalizeDefinition(definition);
    this._warnings = [];
    this._metrics = {
      compiled: 0,
      renders: 0,
      skippedRenders: 0,
      resolves: 0,
      misses: 0,
      preloads: 0,
      warnings: 0,
      errors: 0,
      bytes: 0,
      lastCompiledAt: null,
      lastRenderedAt: null,
      lastError: null,
    };

    const policyInput = {
      profile: options.profile || this._definition.profile || 'compat',
      baseUrl: options.baseUrl || this._definition.baseUrl || undefined,
      ...this._definition.security,
      ...(options.security || {}),
      onWarning: (warning) => this._recordWarning(warning),
    };

    this._basePolicy = options.policy instanceof ImportMapPolicy
      ? options.policy.clone({ onWarning: (warning) => this._recordWarning(warning) })
      : resolveImportMapPolicy(policyInput);
    this.policy = this._basePolicy;

    this.replace(definition, { compile: options.compile !== false });
  }

  get enabled() {
    return this._definition.enabled !== false;
  }

  get definition() {
    return this._definition;
  }

  get compiled() {
    return this.compile();
  }

  _assertOpen() {
    if (this._closed) {
      throw new ImportMapConfigurationError('ImportMapManager is closed.', {
        code: 'IMPORTMAP_MANAGER_CLOSED',
      });
    }
  }

  _recordWarning(warning) {
    if (!warning) return;
    this._warnings.push(warning);
    this._metrics.warnings++;
    try { this.logger?.warn?.(`[RawNode ImportMap] ${warning.message}`, warning.details || undefined); } catch {}
    this._emit('view:importmap:warning', warning);
  }

  _recordError(error) {
    this._metrics.errors++;
    this._metrics.lastError = {
      at: Date.now(),
      code: error?.code || null,
      message: error?.message || String(error),
    };
    this._emit('view:importmap:error', this._metrics.lastError);
  }

  _emit(name, payload) {
    try {
      if (typeof this.events?.dispatch === 'function') this.events.dispatch(name, payload);
      else if (typeof this.events?.emit === 'function') this.events.emit(name, payload);
    } catch {}
  }

  replace(definition = {}, options = {}) {
    this._assertOpen();
    this._definition = normalizeDefinition(definition);
    this._compiled = null;
    this._warnings = [];

    const requestedPolicy = {
      profile: this._definition.profile || this._basePolicy?.profile || 'compat',
      baseUrl: this._definition.baseUrl || this._basePolicy?.baseUrl?.href,
      ...this._definition.security,
      onWarning: (warning) => this._recordWarning(warning),
    };
    this.policy = this._basePolicy instanceof ImportMapPolicy
      ? this._basePolicy.clone(requestedPolicy)
      : resolveImportMapPolicy(requestedPolicy);

    if (options.compile !== false) this.compile({ force: true });
    return this;
  }

  merge(...definitions) {
    this._assertOpen();
    const current = this._definition;
    const merged = {
      enabled: current.enabled,
      profile: current.profile,
      baseUrl: current.baseUrl,
      imports: { ...current.imports },
      scopes: Object.fromEntries(
        Object.entries(current.scopes || {}).map(([scope, imports]) => [scope, { ...mapLike(imports) }]),
      ),
      preload: current.preload.slice(),
      resources: { ...current.resources },
      security: { ...current.security },
      rendering: { ...current.rendering },
      diagnostics: { ...current.diagnostics },
      metadata: { ...current.metadata },
      buildId: current.buildId,
      version: current.version,
      schemaVersion: current.schemaVersion,
    };

    for (const definition of definitions.flat()) {
      const next = normalizeDefinition(definition);
      Object.assign(merged.imports, next.imports);
      for (const [scope, imports] of Object.entries(next.scopes || {})) {
        merged.scopes[scope] = { ...(merged.scopes[scope] || {}), ...mapLike(imports) };
      }
      merged.preload.push(...next.preload);
      Object.assign(merged.resources, next.resources);
      Object.assign(merged.security, next.security);
      Object.assign(merged.rendering, next.rendering);
      Object.assign(merged.diagnostics, next.diagnostics);
      Object.assign(merged.metadata, next.metadata);
      if (next.profile) merged.profile = next.profile;
      if (next.baseUrl) merged.baseUrl = next.baseUrl;
      if (next.buildId) merged.buildId = next.buildId;
      if (next.version) merged.version = next.version;
      merged.enabled = next.enabled;
    }

    merged.preload = uniqueStrings(merged.preload);
    return this.replace(merged);
  }

  _entryFailure(error, warnings, details = {}) {
    this._recordError(error);
    if (this.policy.invalidEntry === 'throw' || this.policy.strict) throw error;
    const warning = this.policy.warning(
      error.code || 'IMPORTMAP_ENTRY_SKIPPED',
      error.message,
      { ...(error.details || {}), ...details },
    );
    warnings.push(warning);
    return null;
  }

  _normalizeImports(input, options = {}) {
    const output = Object.create(null);
    const warnings = options.warnings || [];
    const entries = Object.entries(mapLike(input));
    const limit = options.limit || this.policy.maxImports;

    if (entries.length > limit) {
      throw new ImportMapConfigurationError(
        `Import map contains ${entries.length} entries; maximum is ${limit}.`,
        {
          code: 'IMPORTMAP_ENTRY_LIMIT_EXCEEDED',
          details: { count: entries.length, max: limit, scope: options.scope || null },
        },
      );
    }

    for (const [rawSpecifier, rawTarget] of entries) {
      try {
        const specifier = this.policy.normalizeSpecifier(rawSpecifier, warnings);
        const target = this.policy.normalizeTarget(rawTarget, specifier, warnings);
        output[specifier] = target;
      } catch (error) {
        this._entryFailure(error, warnings, {
          specifier: rawSpecifier,
          scope: options.scope || null,
        });
      }
    }

    return sortObject(output);
  }

  compile(options = {}) {
    this._assertOpen();
    if (this._compiled && options.force !== true) return this._compiled;

    if (!this.enabled) {
      this._compiled = freezeObject({
        schemaVersion: this._definition.schemaVersion,
        enabled: false,
        imports: Object.freeze(Object.create(null)),
        scopes: Object.freeze(Object.create(null)),
        preload: Object.freeze([]),
        resources: Object.freeze(Object.create(null)),
        json: '{"imports":{}}',
        prettyJson: '{\n  "imports": {}\n}',
        hash: hashText('{"imports":{}}'),
        etag: '"disabled"',
        bytes: 14,
        warnings: Object.freeze([]),
        buildId: this._definition.buildId,
        version: this._definition.version,
      });
      return this._compiled;
    }

    const warnings = [];

    try {
      const imports = this._normalizeImports(this._definition.imports, { warnings });
      const scopeEntries = Object.entries(this._definition.scopes || {});

      if (scopeEntries.length > this.policy.maxScopes) {
        throw new ImportMapConfigurationError(
          `Import map contains ${scopeEntries.length} scopes; maximum is ${this.policy.maxScopes}.`,
          {
            code: 'IMPORTMAP_SCOPE_LIMIT_EXCEEDED',
            details: { count: scopeEntries.length, max: this.policy.maxScopes },
          },
        );
      }

      const scopes = Object.create(null);
      for (const [rawScope, scopedImports] of scopeEntries) {
        try {
          const scope = this.policy.normalizeScope(rawScope);
          scopes[scope] = this._normalizeImports(scopedImports, {
            warnings,
            scope,
            limit: this.policy.maxEntriesPerScope,
          });
        } catch (error) {
          this._entryFailure(error, warnings, { scope: rawScope });
        }
      }

      const payload = Object.create(null);
      payload.imports = imports;
      if (Object.keys(scopes).length) payload.scopes = sortObject(scopes);

      const json = jsonForScript(payload, false);
      const prettyJson = jsonForScript(payload, true);
      const bytes = byteLength(json);

      if (bytes > this.policy.maxJsonBytes) {
        throw new ImportMapConfigurationError(
          `Rendered import map is ${bytes} bytes; maximum is ${this.policy.maxJsonBytes}.`,
          {
            code: 'IMPORTMAP_BYTE_LIMIT_EXCEEDED',
            details: { bytes, max: this.policy.maxJsonBytes },
          },
        );
      }

      const hash = hashText(json);
      const compiled = {
        schemaVersion: this._definition.schemaVersion,
        enabled: true,
        imports: freezeObject(imports),
        scopes: freezeObject(sortObject(scopes)),
        preload: Object.freeze(this._definition.preload.slice()),
        resources: normalizeResourceMetadata(this._definition.resources),
        json,
        prettyJson,
        hash,
        etag: `"sha256-${hash}"`,
        bytes,
        warnings: Object.freeze(warnings.slice()),
        buildId: this._definition.buildId,
        version: this._definition.version,
      };

      this._compiled = freezeObject(compiled);
      this._metrics.compiled++;
      this._metrics.bytes = bytes;
      this._metrics.lastCompiledAt = Date.now();
      this._emit('view:importmap:compiled', this.snapshot({ includeMap: false }));
      return this._compiled;
    } catch (error) {
      this._recordError(error);
      throw error;
    }
  }

  subset(specifiers = [], options = {}) {
    const compiled = this.compile();
    const list = uniqueStrings(specifiers);
    const imports = Object.create(null);

    for (const specifier of list) {
      if (Object.prototype.hasOwnProperty.call(compiled.imports, specifier)) {
        imports[specifier] = compiled.imports[specifier];
        continue;
      }

      const prefix = longestPrefixMatch(compiled.imports, specifier);
      if (prefix) imports[prefix] = compiled.imports[prefix];
      else if (options.requireMapped !== false) {
        throw new ImportMapResolutionError(`Import-map specifier '${specifier}' is not mapped.`, {
          code: 'IMPORTMAP_SPECIFIER_NOT_MAPPED',
          details: { specifier },
        });
      }
    }

    const payload = { imports: sortObject(imports) };
    if (options.includeScopes === true) payload.scopes = compiled.scopes;
    return freezeObject(payload);
  }

  toJSON(options = {}) {
    const compiled = this.compile();
    if (options.specifiers) {
      return jsonForScript(this.subset(options.specifiers, options), options.pretty === true);
    }
    return options.pretty === true ? compiled.prettyJson : compiled.json;
  }

  has(specifier, parentUrl = null) {
    return this.resolve(specifier, parentUrl, { throwOnMissing: false }) != null;
  }

  resolve(specifier, parentUrl = null, options = {}) {
    const compiled = this.compile();
    const key = String(specifier ?? '').trim();
    if (!key) return null;

    this._metrics.resolves++;

    const parent = normalizeParentUrl(parentUrl, this.policy.baseUrl);
    if (parent) {
      let selectedScope = null;
      for (const scope of Object.keys(compiled.scopes || {})) {
        const scopeUrl = normalizeParentUrl(scope, this.policy.baseUrl);
        if (!scopeUrl || !parent.startsWith(scopeUrl)) continue;
        if (selectedScope == null || scopeUrl.length > selectedScope.url.length) {
          selectedScope = { key: scope, url: scopeUrl };
        }
      }

      if (selectedScope) {
        const scoped = resolveFromMap(compiled.scopes[selectedScope.key], key);
        if (scoped) return scoped;
      }
    }

    const resolved = resolveFromMap(compiled.imports, key);
    if (resolved) return resolved;

    this._metrics.misses++;
    if (options.throwOnMissing === true) {
      throw new ImportMapResolutionError(`Import-map specifier '${key}' is not mapped.`, {
        code: 'IMPORTMAP_SPECIFIER_NOT_MAPPED',
        details: { specifier: key, parentUrl },
      });
    }
    return null;
  }

  render(source = null, options = {}) {
    this._assertOpen();

    const manager = source && source !== this._definition
      ? new ImportMapManager(source, {
          policy: this.policy,
          logger: this.logger,
          events: this.events,
        })
      : this;

    try {
      const compiled = manager.compile();
      if (!compiled.enabled) return '';

      const rendering = {
        id: 'rawnode-importmap',
        pretty: false,
        nonce: null,
        once: true,
        dataAttributes: true,
        ...manager._definition.rendering,
        ...(options || {}),
      };

      const state = rendering.state || rendering.renderState || null;
      if (rendering.once !== false && state && state.__rnImportMap?.hash === compiled.hash) {
        this._metrics.skippedRenders++;
        return '';
      }

      const payload = options.specifiers
        ? jsonForScript(manager.subset(options.specifiers, options), rendering.pretty === true)
        : (rendering.pretty === true ? compiled.prettyJson : compiled.json);

      const attributes = {
        ...safeCustomAttributes(rendering.attributes),
        type: 'importmap',
        id: rendering.id || null,
        nonce: rendering.nonce || null,
        'data-rn-importmap': rendering.dataAttributes === false ? null : '1',
        'data-rn-importmap-hash': rendering.dataAttributes === false ? null : compiled.hash,
        'data-rn-build': rendering.dataAttributes === false ? null : compiled.buildId,
      };

      const html = `<script${attrsToString(attributes)}>${payload}</script>`;

      if (state && rendering.once !== false) {
        state.__rnImportMap = Object.freeze({
          hash: compiled.hash,
          id: rendering.id || null,
          bytes: compiled.bytes,
        });
      }

      this._metrics.renders++;
      this._metrics.lastRenderedAt = Date.now();
      this._emit('view:importmap:rendered', {
        hash: compiled.hash,
        bytes: compiled.bytes,
        id: rendering.id || null,
      });
      return html;
    } finally {
      if (manager !== this) manager.close();
    }
  }

  renderPreloads(specifiers = null, options = {}) {
    this._assertOpen();
    const compiled = this.compile();
    const list = uniqueStrings(specifiers == null ? compiled.preload : specifiers);
    const state = options.state || options.renderState || null;
    const rendered = state ? (state.__rnModulePreloads ??= new Set()) : null;
    const tags = [];

    for (const specifier of list) {
      const href = this.resolve(specifier, options.parentUrl, {
        throwOnMissing: options.throwOnMissing === true,
      });
      if (!href || rendered?.has(href)) continue;

      const metadata = compiled.resources[specifier] || {};
      const attributes = {
        ...safeCustomAttributes(options.attributes),
        rel: 'modulepreload',
        href,
        integrity: metadata.integrity,
        crossorigin: metadata.crossorigin,
        referrerpolicy: metadata.referrerpolicy,
        fetchpriority: metadata.fetchpriority,
        media: metadata.media,
      };
      tags.push(`<link${attrsToString(attributes)}>`);
      rendered?.add(href);
      this._metrics.preloads++;
    }

    return tags.join('\n');
  }

  doctor(options = {}) {
    let compiled = null;
    const issues = [];

    try {
      compiled = this.compile({ force: options.force === true });
    } catch (error) {
      issues.push({
        level: 'error',
        code: error?.code || 'IMPORTMAP_COMPILE_FAILED',
        message: error?.message || String(error),
        details: error?.details || null,
      });
    }

    if (compiled) {
      for (const warning of compiled.warnings) {
        issues.push({ level: 'warning', ...warning });
      }

      if (!compiled.enabled) {
        issues.push({
          level: 'info',
          code: 'IMPORTMAP_DISABLED',
          message: 'The RawNode browser import map is disabled by configuration.',
          details: null,
        });
      } else {
        for (const requested of uniqueStrings(options.require || [])) {
          if (!this.has(requested)) {
            issues.push({
              level: 'error',
              code: 'IMPORTMAP_REQUIRED_SPECIFIER_MISSING',
              message: `Required browser specifier '${requested}' is not mapped.`,
              details: { specifier: requested },
            });
          }
        }

        if (!Object.keys(compiled.imports).length) {
          issues.push({
            level: 'warning',
            code: 'IMPORTMAP_EMPTY',
            message: 'The browser import map has no imports.',
            details: null,
          });
        }
      }
    }

    return Object.freeze({
      ok: !issues.some((issue) => issue.level === 'error'),
      profile: this.policy.profile,
      enabled: this.enabled,
      hash: compiled?.hash || null,
      bytes: compiled?.bytes || 0,
      imports: compiled ? Object.keys(compiled.imports).length : 0,
      scopes: compiled ? Object.keys(compiled.scopes).length : 0,
      preloads: compiled?.preload?.length || 0,
      issues: Object.freeze(issues),
    });
  }

  snapshot(options = {}) {
    const compiled = this.compile();
    const output = {
      enabled: compiled.enabled,
      profile: this.policy.profile,
      schemaVersion: compiled.schemaVersion,
      buildId: compiled.buildId,
      version: compiled.version,
      hash: compiled.hash,
      etag: compiled.etag,
      bytes: compiled.bytes,
      imports: Object.keys(compiled.imports).length,
      scopes: Object.keys(compiled.scopes).length,
      preload: compiled.preload.slice(),
      warnings: compiled.warnings.slice(),
      policy: this.policy.snapshot(),
      metrics: { ...this._metrics },
    };

    if (options.includeMap === true) {
      output.map = {
        imports: { ...compiled.imports },
        scopes: Object.fromEntries(
          Object.entries(compiled.scopes).map(([scope, imports]) => [scope, { ...imports }]),
        ),
      };
    }

    return freezeObject(output);
  }

  close() {
    if (this._closed) return;
    this._closed = true;
    this._compiled = null;
    this._warnings = [];
    this._emit('view:importmap:closed', { at: Date.now() });
  }

  static isRenderState(value) {
    return isRenderState(value);
  }
}

export {
  jsonForScript as serializeImportMapForScript,
  isRenderState as isImportMapRenderState,
};

export default ImportMapManager;
