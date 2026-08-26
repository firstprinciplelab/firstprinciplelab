'use strict';
import { deepFreeze, digest, strings } from '../support/index.js';
import { normalizedBase, normalizeVariables, staticValue } from './definition.js';

export class SdspaFormDefinition {
  static kind = 'form';
  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const base = normalizedBase(Target, source, 'form');
    this.id = base.id; this.name = base.name; this.version = base.version; this.kind = 'form';
    this.description = base.description; this.tags = base.tags; this.enabled = base.enabled;
    this.method = String(source.method || staticValue(Target, 'method') || 'POST').toUpperCase();
    this.action = String(source.action || staticValue(Target, 'action') || `/${this.id}`);
    this.page = source.page || staticValue(Target, 'page') || null;
    this.variables = normalizeVariables(source.variables || staticValue(Target, 'variables', {}));
    this.steps = deepFreeze(strings(source.steps || staticValue(Target, 'steps', [])));
    this.intercept = source.intercept ?? staticValue(Target, 'intercept', true);
    this.multipart = source.multipart ?? staticValue(Target, 'multipart', false);
    this.metadata = base.metadata;
    this.fingerprint = digest(this.toJSON({ fingerprint: false })); Object.freeze(this);
  }
  toJSON(options = {}) { const value = { id: this.id, name: this.name, version: this.version, kind: this.kind, description: this.description, tags: this.tags, enabled: this.enabled, method: this.method, action: this.action, page: this.page, variables: this.variables.toJSON(), steps: this.steps, intercept: this.intercept, multipart: this.multipart, metadata: this.metadata }; if (options.fingerprint !== false) value.fingerprint = this.fingerprint; return value; }
  static from(value) { if (value instanceof this) return value; if (typeof value === 'function') return new this({}, value); return new this(value || {}, value?.constructor); }
}
export default SdspaFormDefinition;
