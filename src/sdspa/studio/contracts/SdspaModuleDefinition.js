'use strict';
import { deepFreeze, digest, strings } from '../support/index.js';
import { normalizedBase, staticValue } from './definition.js';

export class SdspaModuleDefinition {
  static kind = 'module';
  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const base = normalizedBase(Target, source, 'module');
    this.id = base.id; this.name = base.name; this.version = base.version; this.kind = 'module';
    this.description = base.description; this.tags = base.tags; this.enabled = base.enabled;
    this.specifier = String(source.specifier || staticValue(Target, 'specifier') || `#sdspa-app/modules/${this.id}`);
    this.mount = String(source.mount || staticValue(Target, 'mount') || 'mount');
    this.unmount = String(source.unmount || staticValue(Target, 'unmount') || 'unmount');
    this.dependencies = deepFreeze(strings(source.dependencies || staticValue(Target, 'dependencies', [])));
    this.required = source.required ?? staticValue(Target, 'required', true);
    this.timeoutMs = Number(source.timeoutMs || staticValue(Target, 'timeoutMs', 15_000));
    this.owner = String(source.owner || staticValue(Target, 'owner') || 'sdspa:page');
    this.metadata = base.metadata;
    this.fingerprint = digest(this.toJSON({ fingerprint: false })); Object.freeze(this);
  }
  toJSON(options = {}) { const value = { id: this.id, name: this.name, version: this.version, kind: this.kind, description: this.description, tags: this.tags, enabled: this.enabled, specifier: this.specifier, mount: this.mount, unmount: this.unmount, dependencies: this.dependencies, required: this.required, timeoutMs: this.timeoutMs, owner: this.owner, metadata: this.metadata }; if (options.fingerprint !== false) value.fingerprint = this.fingerprint; return value; }
  static from(value) { if (value instanceof this) return value; if (typeof value === 'function') return new this({}, value); return new this(value || {}, value?.constructor); }
}
export default SdspaModuleDefinition;
