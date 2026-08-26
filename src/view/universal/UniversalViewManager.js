'use strict';

import path from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  UNIVERSAL_DEFAULT_LIMITS,
  UNIVERSAL_DESCRIPTOR_ATTRIBUTE,
  UNIVERSAL_DESCRIPTOR_SCRIPT_TYPE,
  UNIVERSAL_ROOT_ATTRIBUTE,
  UNIVERSAL_VIEW_PROTOCOL_VERSION,
  UNIVERSAL_VIEW_VERSION,
} from './constants.js';
import { UniversalSourceAnalyzer } from './compiler/UniversalSourceAnalyzer.js';
import { UniversalViewManifest } from './manifest/UniversalViewManifest.js';
import { PublicStateSerializer } from './state/PublicStateSerializer.js';
import { createUniversalViewDescriptor } from './UniversalViewDescriptor.js';
import { UniversalViewConfigurationError } from './errors/UniversalViewError.js';
import {
  byteLength,
  deepFreeze,
  escapeAttribute,
  escapeJsonForHtml,
  sha256,
  stableStringify,
  uniqueStrings,
} from './support/safe.js';

const SAFE_ROOT_TAG = /^[a-z][a-z0-9-]{0,63}$/i;

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : {};
}

function bool(value, fallback) {
  return value === true || value === false ? value : fallback;
}

function integer(value, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max
    ? number
    : fallback;
}

function nullableString(value) {
  if (value == null || value === '') return null;
  const normalized = String(value).trim();
  return normalized || null;
}

function safeRootTag(value = 'div') {
  const tag = String(value || 'div').trim().toLowerCase();
  if (!SAFE_ROOT_TAG.test(tag)) {
    throw new UniversalViewConfigurationError(`Invalid Universal View root tag '${tag}'.`, {
      code: 'UNIVERSAL_VIEW_ROOT_TAG_INVALID',
      details: { tag },
    });
  }
  return tag;
}

export function normalizeUniversalViewConfiguration(input = {}, compatibility = {}) {
  const source = object(input);
  const state = object(source.state);
  const manifest = object(source.manifest);
  const security = object(source.security);
  const lifecycle = object(source.lifecycle);
  const enabled = bool(source.enabled, compatibility.enabled === true);

  return deepFreeze({
    enabled,
    profile: String(source.profile || compatibility.profile || 'compat'),
    autoBoot: bool(source.autoBoot, false),
    rootSelector: nullableString(source.rootSelector),
    wrapRoot: bool(source.wrapRoot, true),
    rootTag: safeRootTag(source.rootTag || 'div'),
    rootClass: nullableString(source.rootClass),
    browserEntry: String(source.browserEntry || '#universal-view'),
    browserBoot: String(source.browserBoot || '/assets/js/view/universal/boot.js'),
    moduleBase: String(source.moduleBase || '/__rnv__/views/'),
    descriptorScript: bool(source.descriptorScript, true),
    stateScript: bool(source.stateScript, true),
    allowCustomCapabilities: bool(
      source.allowCustomCapabilities,
      compatibility.allowCustomCapabilities === true,
    ),
    allowDynamicModules: bool(
      source.allowDynamicModules,
      compatibility.allowDynamicModules !== false,
    ),
    requireManifestModules: bool(
      source.requireManifestModules,
      compatibility.requireManifestModules === true,
    ),
    capabilities: Object.freeze(uniqueStrings(source.capabilities || [], {
      max: UNIVERSAL_DEFAULT_LIMITS.maxCapabilities,
      maxBytes: 128,
    })),
    state: Object.freeze({
      maxBytes: integer(
        state.maxBytes,
        UNIVERSAL_DEFAULT_LIMITS.maxPublicStateBytes,
        1,
      ),
      maxDepth: integer(
        state.maxDepth,
        UNIVERSAL_DEFAULT_LIMITS.maxPublicStateDepth,
        1,
        256,
      ),
      maxKeys: integer(
        state.maxKeys,
        UNIVERSAL_DEFAULT_LIMITS.maxPublicStateKeys,
        1,
      ),
      maxArrayItems: integer(
        state.maxArrayItems,
        UNIVERSAL_DEFAULT_LIMITS.maxPublicStateArrayItems,
        1,
      ),
      maxStringBytes: integer(
        state.maxStringBytes,
        UNIVERSAL_DEFAULT_LIMITS.maxPublicStateStringBytes,
        1,
      ),
      deny: Object.freeze(uniqueStrings(state.deny || [], {
        max: 1_024,
        maxBytes: 2_048,
      })),
      rejectSecretLikeKeys: bool(state.rejectSecretLikeKeys, true),
      getterPolicy: String(state.getterPolicy || 'reject'),
    }),
    manifest: Object.freeze({
      enabled: bool(manifest.enabled, enabled),
      required: bool(
        manifest.required,
        compatibility.manifestRequired === true,
      ),
      path: String(
        manifest.path
        || 'storage/framework/views/universal-manifest.json',
      ),
      verifyIntegrity: bool(manifest.verifyIntegrity, true),
      verifyArtifacts: bool(manifest.verifyArtifacts, false),
      enforceRoot: bool(manifest.enforceRoot, true),
    }),
    security: Object.freeze({
      sameOriginModules: bool(security.sameOriginModules, true),
      requireIntegrity: bool(
        security.requireIntegrity,
        compatibility.requireIntegrity === true,
      ),
      allowModuleAliases: bool(security.allowModuleAliases, true),
      allowedModulePrefixes: Object.freeze(uniqueStrings(
        security.allowedModulePrefixes
        || ['#', '/__rnv__/views/', '/assets/js/'],
        { max: 128, maxBytes: 2_048 },
      )),
      allowedModuleOrigins: Object.freeze(uniqueStrings(
        security.allowedModuleOrigins || [],
        { max: 128, maxBytes: 2_048 },
      )),
    }),
    lifecycle: Object.freeze({
      hydrationTimeoutMs: integer(
        lifecycle.hydrationTimeoutMs,
        UNIVERSAL_DEFAULT_LIMITS.hydrationTimeoutMs,
        0,
        300_000,
      ),
      islandTimeoutMs: integer(
        lifecycle.islandTimeoutMs,
        UNIVERSAL_DEFAULT_LIMITS.islandTimeoutMs,
        0,
        300_000,
      ),
      companionTimeoutMs: integer(
        lifecycle.companionTimeoutMs,
        UNIVERSAL_DEFAULT_LIMITS.companionTimeoutMs,
        0,
        300_000,
      ),
    }),
  });
}

function moduleUrl(viewName, base) {
  const prefix = String(base || '/__rnv__/views/').replace(/\/*$/, '/');
  return `${prefix}${encodeURIComponent(String(viewName))}.rnv.js`;
}

function mergeRecords(base, overlay) {
  return { ...object(base), ...object(overlay) };
}

function mergeDescriptorCollection(base = [], overlay = [], identity) {
  const output = [];
  const positions = new Map();
  for (const item of [...(base || []), ...(overlay || [])]) {
    if (!item) continue;
    const key = String(identity(item) || '').trim();
    if (!key || !positions.has(key)) {
      if (key) positions.set(key, output.length);
      output.push(item);
      continue;
    }
    const index = positions.get(key);
    output[index] = { ...object(output[index]), ...object(item) };
  }
  return output;
}

function normalizeHydrateOption(options, config, view) {
  if (options.hydrate === true) return true;
  if (options.hydrate === false) return false;
  return config.enabled === true && view.hydrate !== false;
}

function hasDynamicDescriptorOverrides(options = {}) {
  return Boolean(
    options.domArtifact
    || (Array.isArray(options.islands) && options.islands.length)
    || (Array.isArray(options.companions) && options.companions.length)
  );
}

export class UniversalViewRequest {
  constructor(manager, viewName) {
    this.manager = manager;
    this.viewName = String(viewName || '');
    this.data = Object.create(null);
    this.options = Object.create(null);
  }

  with(data = {}) {
    this.data = mergeRecords(this.data, data);
    return this;
  }

  public(value = null, keys = null) {
    this.options.publicState = value;
    if (keys) this.options.publicStateKeys = keys;
    return this;
  }

  capabilities(...capabilities) {
    this.options.capabilities = [
      ...(this.options.capabilities || []),
      ...capabilities.flat(),
    ];
    return this;
  }

  island(island) {
    this.options.islands = [...(this.options.islands || []), island];
    return this;
  }

  companion(companion) {
    this.options.companions = [
      ...(this.options.companions || []),
      companion,
    ];
    return this;
  }

  resource(resource) {
    this.options.resources = [...(this.options.resources || []), resource];
    return this;
  }

  root(selector) {
    this.options.rootSelector = selector;
    return this;
  }

  wrap(value = true, options = {}) {
    this.options.wrapRoot = value;
    if (options.tag) this.options.rootTag = options.tag;
    if (options.className) this.options.rootClass = options.className;
    return this;
  }

  embed(value = true) {
    this.options.embed = value;
    return this;
  }

  hydrate(value = true) {
    this.options.hydrate = value;
    return this;
  }

  signal(signal) {
    this.options.signal = signal;
    return this;
  }

  render(options = {}) {
    return this.manager.render(
      this.viewName,
      this.data,
      { ...this.options, ...options },
    );
  }

  describe(options = {}) {
    return this.manager.describe(
      this.viewName,
      { ...this.options, ...options },
    );
  }
}

export class UniversalViewManager {
  constructor(options = {}) {
    if (!options.view) {
      throw new UniversalViewConfigurationError(
        'UniversalViewManager requires a RawView instance.',
        { code: 'UNIVERSAL_VIEW_INSTANCE_REQUIRED' },
      );
    }

    this.view = options.view;
    this.app = options.app || this.view.app || null;
    this.events = options.events || this.view.events || null;
    this.logger = options.logger || this.view.logger || null;
    this.config = normalizeUniversalViewConfiguration(
      options.config || {},
      options.compatibility || {},
    );
    this.serializer = options.serializer
      || new PublicStateSerializer(this.config.state);
    this.analyzer = options.analyzer || new UniversalSourceAnalyzer({
      view: this.view,
      maxSourceBytes: this.view.configuration?.get?.('limits.maxSourceBytes'),
    });
    this.manifest = options.manifest instanceof UniversalViewManifest
      ? options.manifest
      : null;
    this.analysisCache = new Map();
    this.closed = false;
    this.stats = {
      described: 0,
      rendered: 0,
      embedded: 0,
      hydratedResponses: 0,
      serverOnlyResponses: 0,
      stateBytes: 0,
      failures: 0,
    };
  }

  request(viewName) {
    return new UniversalViewRequest(this, viewName);
  }

  async analyze(viewName, options = {}) {
    const key = stableStringify([
      viewName,
      options.tenant || '',
      options.theme || '',
      options.locale || '',
    ]);
    if (options.refresh !== true && this.analysisCache.has(key)) {
      return this.analysisCache.get(key);
    }
    const analysis = await this.analyzer.analyze(viewName, options);
    this.analysisCache.set(key, analysis);
    return analysis;
  }

  async describe(viewName, options = {}) {
    this._assertOpen();
    try {
      const manifestDescriptor = this.manifest?.get?.(viewName) || null;
      if (this.config.requireManifestModules && !manifestDescriptor) {
        throw new UniversalViewConfigurationError(
          `Universal View '${viewName}' is not authorized by the production manifest.`,
          {
            code: 'UNIVERSAL_VIEW_MANIFEST_VIEW_REQUIRED',
            details: { viewName },
          },
        );
      }
      if (!this.config.allowDynamicModules && hasDynamicDescriptorOverrides(options)) {
        throw new UniversalViewConfigurationError(
          'Dynamic Universal View module overrides are disabled by the active profile.',
          {
            code: 'UNIVERSAL_VIEW_DYNAMIC_MODULES_DISABLED',
            details: { viewName },
          },
        );
      }

      const analysis = manifestDescriptor
        ? null
        : await this.analyze(viewName, options);
      const base = manifestDescriptor?.toJSON?.() || {};
      const capabilities = uniqueStrings([
        ...(base.capabilities || analysis?.capabilities || []),
        ...this.config.capabilities,
        ...(options.capabilities || []),
      ], {
        max: UNIVERSAL_DEFAULT_LIMITS.maxCapabilities,
        maxBytes: 128,
      });
      const sourceHash = base.sourceHash || analysis?.sourceHash || null;
      const buildId = options.buildId
        || this.manifest?.buildId
        || this.view.manifest?.buildId
        || null;
      const id = String(
        options.id
        || base.id
        || `view:${sha256(
          `${buildId || 'development'}:${viewName}:${sourceHash || ''}`,
        ).slice(0, 20)}`,
      );
      const explicitRoot = nullableString(
        options.rootSelector
        || base.rootSelector
        || this.config.rootSelector,
      );
      const hydrationEnabled = normalizeHydrateOption(
        options,
        this.config,
        this.view,
      );
      const managedRoot = hydrationEnabled
        && !explicitRoot
        && bool(options.wrapRoot, this.config.wrapRoot);
      const rootSelector = explicitRoot
        || (managedRoot
          ? `[${UNIVERSAL_ROOT_ATTRIBUTE}="${id}"]`
          : null);

      const descriptor = createUniversalViewDescriptor({
        ...base,
        id,
        view: viewName,
        buildId,
        sourceHash,
        rootSelector,
        hydration: {
          ...(base.hydration || {}),
          enabled: hydrationEnabled,
          strategy: options.strategy
            || base.hydration?.strategy
            || 'load',
          timeoutMs: options.hydrationTimeoutMs
            || this.config.lifecycle.hydrationTimeoutMs,
          mismatch: options.mismatch
            || base.hydration?.mismatch
            || 'recover-boundary',
          media: options.media || base.hydration?.media || null,
          rootMargin: options.rootMargin || base.hydration?.rootMargin || null,
          events: options.events || base.hydration?.events || null,
        },
        artifacts: {
          ...(base.artifacts || {}),
          dom: options.domArtifact
            || base.artifacts?.dom
            || {
              module: moduleUrl(viewName, this.config.moduleBase),
              sha256: null,
              bytes: null,
            },
        },
        capabilities,
        publicState: {
          ...(base.publicState || {}),
          id,
          keys: uniqueStrings(
            options.publicStateKeys
            || base.publicState?.keys
            || analysis?.publicStateKeys
            || [],
            {
              max: this.config.state.maxKeys,
              maxBytes: 2_048,
            },
          ),
        },
        islands: mergeDescriptorCollection(
          base.islands || analysis?.islands || [],
          options.islands || [],
          (item) => item.id || item.name || item.module,
        ),
        companions: mergeDescriptorCollection(
          base.companions || analysis?.companions || [],
          options.companions || [],
          (item) => item.id || item.module,
        ),
        resources: mergeDescriptorCollection(
          base.resources || analysis?.resources || [],
          options.resources || [],
          (item) => item.key || item.name,
        ),
        metadata: {
          ...(base.metadata || {}),
          ...(analysis
            ? {
                source: analysis.file,
                sourceBytes: analysis.sourceBytes,
                warnings: analysis.warnings,
              }
            : {}),
          universalManagedRoot: managedRoot,
          ...(options.metadata || {}),
        },
      }, {
        allowCustom: this.config.allowCustomCapabilities,
        hydrationTimeoutMs: this.config.lifecycle.hydrationTimeoutMs,
        allowedModulePrefixes: this.config.security.allowedModulePrefixes,
        allowedModuleOrigins: this.config.security.allowedModuleOrigins,
      });

      if (
        this.config.security.requireIntegrity
        && descriptor.toJSON().hydration.enabled
        && descriptor.toJSON().artifacts.dom
        && !descriptor.toJSON().artifacts.dom.sha256
      ) {
        throw new UniversalViewConfigurationError(
          `Universal View '${viewName}' requires a verified DOM artifact.`,
          {
            code: 'UNIVERSAL_VIEW_DOM_ARTIFACT_INTEGRITY_REQUIRED',
            details: { viewName, module: descriptor.toJSON().artifacts.dom.module },
          },
        );
      }

      this.stats.described++;
      return descriptor;
    } catch (error) {
      this.stats.failures++;
      this._emit('view:universal:describe:error', {
        viewName,
        error: error?.message || String(error),
        code: error?.code || null,
      });
      throw error;
    }
  }

  async render(viewName, data = {}, options = {}) {
    this._assertOpen();
    const startedAt = performance.now();
    try {
      const descriptor = await this.describe(viewName, options);
      const descriptorSnapshot = descriptor.toJSON();
      const hydrationEnabled = descriptorSnapshot.hydration.enabled === true;
      const publicState = hydrationEnabled
        ? (options.publicState !== undefined
            ? options.publicState
            : this.serializer.select(
                data,
                options.publicStateKeys
                  || descriptorSnapshot.publicState.keys,
                options.state || options,
              ))
        : Object.create(null);
      const state = hydrationEnabled
        ? this.serializer.serialize(
            publicState,
            options.state || {},
          )
        : deepFreeze({
            value: Object.create(null),
            json: '{}',
            bytes: 0,
            sha256: null,
          });
      const finalized = createUniversalViewDescriptor({
        ...descriptorSnapshot,
        publicState: {
          ...descriptorSnapshot.publicState,
          id: descriptor.id,
          sha256: state.sha256,
          bytes: state.bytes,
        },
      }, {
        allowCustom: this.config.allowCustomCapabilities,
        allowedModulePrefixes: this.config.security.allowedModulePrefixes,
        allowedModuleOrigins: this.config.security.allowedModuleOrigins,
      });

      const renderOptions = options.render
        && typeof options.render === 'object'
        ? {
            ...options.render,
            hydrate: hydrationEnabled,
            signal: options.signal || options.render.signal,
          }
        : {
            ...options,
            hydrate: hydrationEnabled,
          };
      for (const key of [
        'publicState',
        'publicStateKeys',
        'embed',
        'wrapRoot',
        'rootTag',
        'rootClass',
        'autoBoot',
      ]) delete renderOptions[key];

      const renderedBody = await this.view.render(
        viewName,
        data,
        renderOptions,
      );
      const managedRoot = finalized.toJSON().metadata?.universalManagedRoot === true;
      const body = managedRoot
        ? this.wrapBody(renderedBody, finalized, options)
        : renderedBody;
      const nonce = options.nonce || options.cspNonce || null;
      const descriptorScript = hydrationEnabled && this.config.descriptorScript
        ? this.renderDescriptorScript(finalized, { nonce })
        : '';
      const stateScript = hydrationEnabled && this.config.stateScript
        ? this.serializer.renderScript(state, {
            id: finalized.id,
            nonce,
          })
        : '';
      const bootScript = hydrationEnabled
        && bool(options.autoBoot, this.config.autoBoot)
        ? this.renderBootScript({ nonce })
        : '';
      const embed = hydrationEnabled && options.embed !== false;
      const scripts = `${stateScript}${descriptorScript}${bootScript}`;
      const html = embed ? `${body}${scripts}` : body;

      this.stats.rendered++;
      if (embed) this.stats.embedded++;
      if (hydrationEnabled) this.stats.hydratedResponses++;
      else this.stats.serverOnlyResponses++;
      this.stats.stateBytes += hydrationEnabled ? state.bytes : 0;

      const result = deepFreeze({
        html,
        body,
        descriptor: finalized.toJSON(),
        publicState: hydrationEnabled ? state.value : Object.create(null),
        state: hydrationEnabled
          ? { bytes: state.bytes, sha256: state.sha256 }
          : { bytes: 0, sha256: null },
        scripts: {
          descriptor: descriptorScript,
          state: stateScript,
          boot: bootScript,
          html: scripts,
        },
        assets: {
          browserEntry: this.config.browserEntry,
          browserBoot: this.config.browserBoot,
          required: hydrationEnabled,
        },
        headers: {
          'x-rawnode-view-protocol': String(
            UNIVERSAL_VIEW_PROTOCOL_VERSION,
          ),
          'x-rawnode-view-runtime': UNIVERSAL_VIEW_VERSION,
          'x-rawnode-view-id': finalized.id,
          'x-rawnode-view-state': hydrationEnabled ? state.sha256 : '',
          'x-rawnode-view-hydration': hydrationEnabled ? 'enabled' : 'disabled',
        },
        durationMs: performance.now() - startedAt,
      });

      this._emit('view:universal:rendered', {
        viewName,
        id: finalized.id,
        hydrationEnabled,
        stateBytes: hydrationEnabled ? state.bytes : 0,
        durationMs: result.durationMs,
      });
      return result;
    } catch (error) {
      this.stats.failures++;
      this._emit('view:universal:render:error', {
        viewName,
        error: error?.message || String(error),
        code: error?.code || null,
      });
      throw error;
    }
  }

  renderDescriptorScript(descriptor, options = {}) {
    const value = descriptor?.toJSON ? descriptor.toJSON() : descriptor;
    const json = stableStringify(value);
    if (byteLength(json) > UNIVERSAL_DEFAULT_LIMITS.maxDescriptorBytes) {
      throw new UniversalViewConfigurationError(
        'Universal View descriptor script exceeds the byte limit.',
        { code: 'UNIVERSAL_VIEW_DESCRIPTOR_SCRIPT_BYTES' },
      );
    }
    const nonce = options.nonce
      ? ` nonce="${escapeAttribute(options.nonce)}"`
      : '';
    return `<script type="${UNIVERSAL_DESCRIPTOR_SCRIPT_TYPE}" ${UNIVERSAL_DESCRIPTOR_ATTRIBUTE}="${escapeAttribute(value.id)}"${nonce}>${escapeJsonForHtml(json)}</script>`;
  }

  renderBootScript(options = {}) {
    const specifier = String(this.config.browserBoot || '').trim();
    if (!specifier) return '';
    const nonce = options.nonce
      ? ` nonce="${escapeAttribute(options.nonce)}"`
      : '';
    if (/^(?:https?:|\/|\.\.?\/)/i.test(specifier)) {
      return `<script type="module" src="${escapeAttribute(specifier)}"${nonce}></script>`;
    }
    if (specifier.startsWith('#')) {
      return `<script type="module"${nonce}>import ${JSON.stringify(specifier)};</script>`;
    }
    throw new UniversalViewConfigurationError(
      `Unsupported Universal View browser boot specifier '${specifier}'.`,
      {
        code: 'UNIVERSAL_VIEW_BOOT_SPECIFIER_INVALID',
        details: { specifier },
      },
    );
  }

  rootAttributes(descriptor, options = {}) {
    const value = descriptor?.toJSON ? descriptor.toJSON() : descriptor;
    const className = nullableString(options.className || this.config.rootClass);
    return [
      `${UNIVERSAL_ROOT_ATTRIBUTE}="${escapeAttribute(value.id)}"`,
      `data-rn-view="${escapeAttribute(value.view)}"`,
      `data-rn-view-build="${escapeAttribute(value.buildId || 'development')}"`,
      className ? `class="${escapeAttribute(className)}"` : null,
    ].filter(Boolean).join(' ');
  }

  wrapBody(body, descriptor, options = {}) {
    const tag = safeRootTag(options.rootTag || this.config.rootTag);
    const attributes = this.rootAttributes(descriptor, {
      className: options.rootClass,
    });
    return `<${tag} ${attributes}>${String(body ?? '')}</${tag}>`;
  }

  async loadManifest(file = this.config.manifest.path, options = {}) {
    this.manifest = await UniversalViewManifest.fromFile(path.resolve(file), {
      verifyIntegrity: options.verifyIntegrity
        ?? this.config.manifest.verifyIntegrity,
      verifyArtifacts: options.verifyArtifacts
        ?? this.config.manifest.verifyArtifacts,
      enforceRoot: options.enforceRoot
        ?? this.config.manifest.enforceRoot,
      allowedRoots: options.allowedRoots || [],
    });
    const report = await this.manifest.verify({
      throwOnError: this.config.manifest.required,
      publicRoot: options.publicRoot,
    });
    if (!report.ok && this.config.manifest.required) {
      throw new UniversalViewConfigurationError(
        'Required Universal View manifest is invalid.',
        {
          code: 'UNIVERSAL_VIEW_MANIFEST_REQUIRED_INVALID',
          details: report,
        },
      );
    }
    return report;
  }

  async precompile(options = {}) {
    const { precompileUniversalViews } = await import(
      './manifest/precompileUniversalViews.js'
    );
    return await precompileUniversalViews({
      root: this.view.root,
      view: this.view,
      browserEntry: this.config.browserEntry,
      browserBoot: this.config.browserBoot,
      moduleBase: this.config.moduleBase,
      ...options,
    });
  }

  snapshot() {
    return deepFreeze({
      enabled: this.config.enabled,
      closed: this.closed,
      config: this.config,
      manifest: this.manifest?.snapshot?.() || null,
      analysisCache: this.analysisCache.size,
      stats: { ...this.stats },
    });
  }

  health() {
    return { ok: !this.closed, ...this.snapshot() };
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.analysisCache.clear();
    this.manifest = null;
  }

  _assertOpen() {
    if (this.closed) {
      throw new UniversalViewConfigurationError(
        'Universal View manager is closed.',
        { code: 'UNIVERSAL_VIEW_CLOSED' },
      );
    }
  }

  _emit(name, payload) {
    try {
      if (typeof this.events?.dispatch === 'function') {
        const result = this.events.dispatch(name, payload);
        if (result && typeof result.then === 'function') {
          void result.catch(() => {});
        }
      } else {
        this.events?.emit?.(name, payload);
      }
    } catch {}
  }
}

export default UniversalViewManager;
