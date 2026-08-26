'use strict';
import { deepFreeze, digest } from '../support/index.js';
import { normalizedBase, staticValue } from './definition.js';

export class SdspaRegionDefinition {
  static kind = 'region';
  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const base = normalizedBase(Target, source, 'region');
    this.id = base.id; this.name = base.name; this.version = base.version; this.kind = 'region';
    this.description = base.description; this.tags = base.tags; this.enabled = base.enabled;
    this.selector = String(source.selector || staticValue(Target, 'selector') || `#${this.id}`);
    this.mode = String(source.mode || staticValue(Target, 'mode') || 'morph');
    this.required = source.required ?? staticValue(Target, 'required', false);
    this.morph = source.morph ?? staticValue(Target, 'morph', true);
    this.persistent = source.persistent ?? staticValue(Target, 'persistent', true);
    this.owner = String(source.owner || staticValue(Target, 'owner') || `sdspa:region:${this.id}`);
    this.metadata = base.metadata;
    this.fingerprint = digest(this.toJSON({ fingerprint: false })); Object.freeze(this);
  }
  toJSON(options = {}) { const value = { id: this.id, name: this.name, version: this.version, kind: this.kind, description: this.description, tags: this.tags, enabled: this.enabled, selector: this.selector, mode: this.mode, required: this.required, morph: this.morph, persistent: this.persistent, owner: this.owner, metadata: this.metadata }; if (options.fingerprint !== false) value.fingerprint = this.fingerprint; return value; }
  static from(value) { if (value instanceof this) return value; if (typeof value === 'function') return new this({}, value); return new this(value || {}, value?.constructor); }
}
export default SdspaRegionDefinition;
