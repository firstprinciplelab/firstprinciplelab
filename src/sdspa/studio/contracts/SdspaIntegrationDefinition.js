'use strict';
import { deepFreeze, digest, strings } from '../support/index.js';
import { normalizedBase, staticValue } from './definition.js';

export class SdspaIntegrationDefinition {
  static kind = 'integration';
  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const base = normalizedBase(Target, source, 'integration');
    this.id = base.id; this.name = base.name; this.version = base.version; this.kind = 'integration';
    this.description = base.description; this.tags = base.tags; this.enabled = base.enabled;
    this.runtime = String(source.runtime || staticValue(Target, 'runtime') || this.id);
    this.owner = String(source.owner || staticValue(Target, 'owner') || this.runtime);
    this.module = source.module || staticValue(Target, 'module') || null;
    this.dependencies = deepFreeze(strings(source.dependencies || staticValue(Target, 'dependencies', [])));
    this.activate = String(source.activate || staticValue(Target, 'activate') || 'activate');
    this.deactivate = String(source.deactivate || staticValue(Target, 'deactivate') || 'deactivate');
    this.required = source.required ?? staticValue(Target, 'required', false);
    this.metadata = base.metadata;
    this.fingerprint = digest(this.toJSON({ fingerprint: false })); Object.freeze(this);
  }
  toJSON(options = {}) { const value = { id: this.id, name: this.name, version: this.version, kind: this.kind, description: this.description, tags: this.tags, enabled: this.enabled, runtime: this.runtime, owner: this.owner, module: this.module, dependencies: this.dependencies, activate: this.activate, deactivate: this.deactivate, required: this.required, metadata: this.metadata }; if (options.fingerprint !== false) value.fingerprint = this.fingerprint; return value; }
  static from(value) { if (value instanceof this) return value; if (typeof value === 'function') return new this({}, value); return new this(value || {}, value?.constructor); }
}
export default SdspaIntegrationDefinition;
