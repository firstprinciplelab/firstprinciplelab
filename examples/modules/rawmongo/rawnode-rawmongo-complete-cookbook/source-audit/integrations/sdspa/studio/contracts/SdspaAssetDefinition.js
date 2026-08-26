'use strict';
import { deepFreeze, digest, strings } from '../support/index.js';
import { normalizedBase, staticValue } from './definition.js';

export class SdspaAssetDefinition {
  static kind = 'asset';
  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const base = normalizedBase(Target, source, 'asset');
    this.id = base.id; this.name = base.name; this.version = base.version; this.kind = 'asset';
    this.description = base.description; this.tags = base.tags; this.enabled = base.enabled;
    this.type = String(source.type || staticValue(Target, 'type') || inferType(source.url || staticValue(Target, 'url')));
    this.url = String(source.url || staticValue(Target, 'url') || '');
    this.scope = String(source.scope || staticValue(Target, 'scope') || 'page');
    this.owner = String(source.owner || staticValue(Target, 'owner') || 'sdspa:page');
    this.dependencies = deepFreeze(strings(source.dependencies || staticValue(Target, 'dependencies', [])));
    this.required = source.required ?? staticValue(Target, 'required', true);
    this.integrity = source.integrity || staticValue(Target, 'integrity') || null;
    this.crossorigin = source.crossorigin || staticValue(Target, 'crossorigin') || null;
    this.referrerPolicy = source.referrerPolicy || staticValue(Target, 'referrerPolicy') || null;
    this.media = source.media || staticValue(Target, 'media') || null;
    this.priority = Number(source.priority ?? staticValue(Target, 'priority', 0));
    this.metadata = base.metadata;
    this.fingerprint = digest(this.toJSON({ fingerprint: false })); Object.freeze(this);
  }
  toJSON(options = {}) { const value = { id: this.id, name: this.name, version: this.version, kind: this.kind, description: this.description, tags: this.tags, enabled: this.enabled, type: this.type, url: this.url, scope: this.scope, owner: this.owner, dependencies: this.dependencies, required: this.required, integrity: this.integrity, crossorigin: this.crossorigin, referrerPolicy: this.referrerPolicy, media: this.media, priority: this.priority, metadata: this.metadata }; if (options.fingerprint !== false) value.fingerprint = this.fingerprint; return value; }
  static from(value) { if (value instanceof this) return value; if (typeof value === 'function') return new this({}, value); return new this(value || {}, value?.constructor); }
}
function inferType(url = '') { const value = String(url); if (/\.css(?:[?#]|$)/i.test(value)) return 'style'; if (/\.(?:m?js)(?:[?#]|$)/i.test(value)) return 'module'; if (/\.(?:png|jpe?g|gif|webp|svg)(?:[?#]|$)/i.test(value)) return 'image'; if (/\.(?:woff2?|ttf|otf)(?:[?#]|$)/i.test(value)) return 'font'; return 'fetch'; }
export default SdspaAssetDefinition;
