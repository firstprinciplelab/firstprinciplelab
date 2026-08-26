'use strict';
import { deepFreeze } from '../support/index.js';
export class CachePolicyDefinition {
  static id = null;
  static version = '1.0.0';
  static environment = Object.freeze({});
  static decisions = Object.freeze({});
  static describe() {
    const id = String(this.id || this.name || '').trim();
    if (!id) throw new TypeError('CachePolicyDefinition requires an id.');
    return deepFreeze({ kind: 'policy', id, version: String(this.version || '1.0.0'), environment: this.environment || {}, decisions: this.decisions || {} });
  }
  static evaluate(context = {}) { return Object.freeze({ allowed: true, context }); }
}
export default CachePolicyDefinition;
