'use strict';
import { deepFreeze, digest, strings } from '../support/index.js';
import { normalizedBase, staticValue } from './definition.js';
import { SdspaRegionDefinition } from './SdspaRegionDefinition.js';
import { SdspaModuleDefinition } from './SdspaModuleDefinition.js';

export class SdspaLayoutDefinition {
  static kind = 'layout';
  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const base = normalizedBase(Target, source, 'layout');
    this.id = base.id; this.name = base.name; this.version = base.version; this.kind = 'layout';
    this.description = base.description; this.tags = base.tags; this.enabled = base.enabled;
    this.view = String(source.view || staticValue(Target, 'view') || `layouts.sdspa.${this.id}`);
    this.target = String(source.target || staticValue(Target, 'target') || '#rn-layout');
    this.pageTarget = String(source.pageTarget || staticValue(Target, 'pageTarget') || '#app');
    this.compatibilityKey = source.compatibilityKey || staticValue(Target, 'compatibilityKey') || null;
    this.assets = deepFreeze(strings(source.assets || staticValue(Target, 'assets', [])));
    this.modules = deepFreeze((source.modules || staticValue(Target, 'modules', []) || []).map((entry) => typeof entry === 'string' ? entry : SdspaModuleDefinition.from(entry).toJSON()));
    this.regions = deepFreeze((source.regions || staticValue(Target, 'regions', []) || []).map((entry) => typeof entry === 'string' ? entry : SdspaRegionDefinition.from(entry).toJSON()));
    this.security = deepFreeze({ sameOrigin: true, allowInlineScripts: false, ...(staticValue(Target, 'security', {}) || {}), ...(source.security || {}) });
    this.metadata = base.metadata;
    this.fingerprint = digest(this.toJSON({ fingerprint: false })); Object.freeze(this);
  }
  toJSON(options = {}) { const value = { id: this.id, name: this.name, version: this.version, kind: this.kind, description: this.description, tags: this.tags, enabled: this.enabled, view: this.view, target: this.target, pageTarget: this.pageTarget, compatibilityKey: this.compatibilityKey, assets: this.assets, modules: this.modules, regions: this.regions, security: this.security, metadata: this.metadata }; if (options.fingerprint !== false) value.fingerprint = this.fingerprint; return value; }
  static from(value) { if (value instanceof this) return value; if (typeof value === 'function') return new this({}, value); return new this(value || {}, value?.constructor); }
}
export default SdspaLayoutDefinition;
