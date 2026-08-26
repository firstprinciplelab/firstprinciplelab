'use strict';
import { deepFreeze, digest, stableValue } from '../support/index.js';

export class SdspaStoryDefinition {
  constructor(source = {}) {
    this.subject = String(source.subject || source.page || source.application || 'unknown');
    this.name = String(source.name || 'default');
    this.url = String(source.url || '/');
    this.method = String(source.method || 'GET').toUpperCase();
    this.variables = deepFreeze(stableValue(source.variables || source.data || {}));
    this.state = deepFreeze(stableValue(source.state || {}));
    this.expected = deepFreeze(stableValue(source.expected || {}));
    this.metadata = deepFreeze(stableValue(source.metadata || {}));
    this.fingerprint = digest(this.toJSON({ fingerprint: false })); Object.freeze(this);
  }
  toJSON(options = {}) { const value = { subject: this.subject, name: this.name, url: this.url, method: this.method, variables: this.variables, state: this.state, expected: this.expected, metadata: this.metadata }; if (options.fingerprint !== false) value.fingerprint = this.fingerprint; return value; }
  static from(value) { return value instanceof this ? value : new this(value || {}); }
}
export default SdspaStoryDefinition;
