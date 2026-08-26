'use strict';
import { deepFreeze } from '../support/index.js';
export class CacheIntegrationDefinition {
  static id = null;
  static version = '1.0.0';
  static owner = null;
  static sourceOfTruth = null;
  static definitions = Object.freeze([]);
  static events = Object.freeze([]);
  static transactional = false;
  static describe() {
    const id = String(this.id || this.name || '').trim();
    if (!id) throw new TypeError('CacheIntegrationDefinition requires an id.');
    return deepFreeze({ kind: 'integration', id, version: String(this.version || '1.0.0'), owner: this.owner, sourceOfTruth: this.sourceOfTruth, definitions: [...new Set(this.definitions || [])], events: [...new Set(this.events || [])], transactional: this.transactional === true });
  }
  static async install() { return () => {}; }
}
export default CacheIntegrationDefinition;
