'use strict';
import { deepFreeze, digest, strings } from '../support/index.js';
import { normalizedBase, staticValue } from './definition.js';

export class SdspaApplicationDefinition {
  static kind = 'application';
  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const base = normalizedBase(Target, source, 'application');
    this.id = base.id; this.name = base.name; this.version = base.version; this.kind = 'application';
    this.description = base.description; this.tags = base.tags; this.enabled = base.enabled;
    this.basePath = String(source.basePath || staticValue(Target, 'basePath') || '/');
    this.preset = String(source.preset || staticValue(Target, 'preset') || 'blank');
    this.pages = deepFreeze(strings(source.pages || staticValue(Target, 'pages', [])));
    this.layouts = deepFreeze(strings(source.layouts || staticValue(Target, 'layouts', [])));
    this.regions = deepFreeze(strings(source.regions || staticValue(Target, 'regions', [])));
    this.modules = deepFreeze(strings(source.modules || staticValue(Target, 'modules', [])));
    this.integrations = deepFreeze(strings(source.integrations || staticValue(Target, 'integrations', [])));
    this.middleware = deepFreeze(strings(source.middleware || staticValue(Target, 'middleware', [])));
    this.security = deepFreeze({ sameOrigin: true, ...(staticValue(Target, 'security', {}) || {}), ...(source.security || {}) });
    this.metadata = base.metadata;
    this.fingerprint = digest(this.toJSON({ fingerprint: false })); Object.freeze(this);
  }
  toJSON(options = {}) { const value = { id: this.id, name: this.name, version: this.version, kind: this.kind, description: this.description, tags: this.tags, enabled: this.enabled, basePath: this.basePath, preset: this.preset, pages: this.pages, layouts: this.layouts, regions: this.regions, modules: this.modules, integrations: this.integrations, middleware: this.middleware, security: this.security, metadata: this.metadata }; if (options.fingerprint !== false) value.fingerprint = this.fingerprint; return value; }
  static from(value) { if (value instanceof this) return value; if (typeof value === 'function') return new this({}, value); return new this(value || {}, value?.constructor); }
}
export default SdspaApplicationDefinition;
