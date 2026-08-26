'use strict';
import { deepFreeze, digest, strings } from '../support/index.js';
import { normalizedBase, normalizeVariables, staticValue, serializeFunction } from './definition.js';
import { SdspaRegionDefinition } from './SdspaRegionDefinition.js';
import { SdspaModuleDefinition } from './SdspaModuleDefinition.js';
import { resolveSdspaViewFormat } from '../../core/SdspaViewFormat.js';

export class SdspaPageDefinition {
  static kind = 'page';
  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const base = normalizedBase(Target, source, 'page');
    this.id = base.id; this.name = base.name; this.version = base.version; this.kind = 'page';
    this.description = base.description; this.tags = base.tags; this.enabled = base.enabled;
    this.path = String(source.path || staticValue(Target, 'path') || `/${this.id}`);
    this.methods = deepFreeze(strings(source.methods || staticValue(Target, 'methods', ['GET'])).map((entry) => entry.toUpperCase()));
    this.view = String(source.view || staticValue(Target, 'view') || `sdspa.pages.${this.id}`);
    const formatOptions = Object.create(null);
    for (const key of ['format', 'viewFormat', 'rendererFormat', 'type', 'extension']) {
      const value = source[key] ?? staticValue(Target, key);
      if (value !== undefined && value !== null && value !== '') {
        formatOptions[key] = value;
      }
    }
    const markdown = source.markdown ?? staticValue(Target, 'markdown');
    const docs = source.docs ?? staticValue(Target, 'docs');
    if (markdown === true) formatOptions.markdown = true;
    if (docs === true) formatOptions.docs = true;
    this.format = resolveSdspaViewFormat(
      formatOptions,
      this.view,
      { format: 'rnv' },
    ).format;
    this.layout = source.layout ?? staticValue(Target, 'layout', 'layouts.sdspa.app');
    this.target = String(source.target || staticValue(Target, 'target') || '#app');
    this.layoutTarget = String(source.layoutTarget || staticValue(Target, 'layoutTarget') || '#rn-layout');
    this.middleware = deepFreeze(strings(source.middleware || staticValue(Target, 'middleware', [])));
    this.assets = deepFreeze(strings(source.assets || staticValue(Target, 'assets', [])));
    this.modules = deepFreeze((source.modules || staticValue(Target, 'modules', []) || []).map((entry) => typeof entry === 'string' ? entry : SdspaModuleDefinition.from(entry).toJSON()));
    this.regions = deepFreeze((source.regions || staticValue(Target, 'regions', []) || []).map((entry) => typeof entry === 'string' ? entry : SdspaRegionDefinition.from(entry).toJSON()));
    this.variables = normalizeVariables(source.variables || staticValue(Target, 'variables', {}), source.variableOptions || staticValue(Target, 'variableOptions', {}));
    this.cache = deepFreeze({ enabled: true, private: true, ttlMs: 30_000, ...(staticValue(Target, 'cache', {}) || {}), ...(source.cache || {}) });
    this.prefetch = deepFreeze({ enabled: true, mode: 'intent', ...(staticValue(Target, 'prefetch', {}) || {}), ...(source.prefetch || {}) });
    this.hydration = deepFreeze({ mode: 'auto', required: false, ...(staticValue(Target, 'hydration', {}) || {}), ...(source.hydration || {}) });
    this.transition = deepFreeze({ name: null, ...(staticValue(Target, 'transition', {}) || {}), ...(source.transition || {}) });
    this.focus = deepFreeze({ restore: true, autofocus: true, announce: true, ...(staticValue(Target, 'focus', {}) || {}), ...(source.focus || {}) });
    this.scroll = deepFreeze({ preserve: true, restore: true, topOnNavigate: true, anchor: true, ...(staticValue(Target, 'scroll', {}) || {}), ...(source.scroll || {}) });
    this.security = deepFreeze({ sameOrigin: true, allowInlineScripts: false, allowedModulePrefixes: ['#', '/assets/js/'], ...(staticValue(Target, 'security', {}) || {}), ...(source.security || {}) });
    this.morph = source.morph ?? staticValue(Target, 'morph', true);
    this.preserveScroll = source.preserveScroll ?? staticValue(Target, 'preserveScroll', true);
    this.titleStrategy = String(source.titleStrategy || staticValue(Target, 'titleStrategy') || 'server');
    this.shellMode = String(source.shellMode || staticValue(Target, 'shellMode') || 'preserve');
    this.data = source.data || staticValue(Target, 'data') || null;
    this.title = source.title || staticValue(Target, 'title') || null;
    this.head = source.head || staticValue(Target, 'head') || null;
    this.metadata = base.metadata;
    this.fingerprint = digest(this.toJSON({ fingerprint: false })); Object.freeze(this);
  }
  toJSON(options = {}) { const value = { id: this.id, name: this.name, version: this.version, kind: this.kind, description: this.description, tags: this.tags, enabled: this.enabled, path: this.path, methods: this.methods, view: this.view, format: this.format, layout: this.layout, target: this.target, layoutTarget: this.layoutTarget, middleware: this.middleware, assets: this.assets, modules: this.modules, regions: this.regions, variables: this.variables.toJSON(), cache: this.cache, prefetch: this.prefetch, hydration: this.hydration, transition: this.transition, focus: this.focus, scroll: this.scroll, security: this.security, morph: this.morph, preserveScroll: this.preserveScroll, titleStrategy: this.titleStrategy, shellMode: this.shellMode, data: serializeFunction(this.data), title: serializeFunction(this.title), head: serializeFunction(this.head), metadata: this.metadata }; if (options.fingerprint !== false) value.fingerprint = this.fingerprint; return value; }
  async resolveData(context = {}) { return typeof this.data === 'function' ? await this.data(context) : (this.data || {}); }
  async resolveTitle(context = {}) { return typeof this.title === 'function' ? await this.title(context) : this.title; }
  async resolveHead(context = {}) { return typeof this.head === 'function' ? await this.head(context) : (this.head || {}); }
  static from(value) { if (value instanceof this) return value; if (typeof value === 'function') return new this({}, value); return new this(value || {}, value?.constructor); }
}
export default SdspaPageDefinition;
