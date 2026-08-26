'use strict';
import { CacheDefinitionError } from '../errors/CacheStudioError.js';
import { stableValue } from '../support/index.js';

export class CacheStoreDefinition {
  static kind = 'store';
  static id = null;
  static version = '1.0.0';
  static driver = 'memory';
  static tiered = false;
  static redisRequired = false;
  static encryption = false;
  static consistency = 'eventual';
  static limits = Object.freeze({});
  static metadata = Object.freeze({});

  static describe() {
    const id = String(this.id || this.name || '').trim();
    if (!id) throw new CacheDefinitionError('CacheStoreDefinition requires an id.');
    return Object.freeze({
      kind: 'store',
      id,
      key: `store:${id}`,
      version: String(this.version || '1.0.0'),
      driver: String(this.driver || 'memory'),
      tiered: this.tiered === true,
      redisRequired: this.redisRequired === true || this.tiered === true,
      encryption: this.encryption === true,
      consistency: String(this.consistency || 'eventual'),
      limits: Object.freeze(stableValue(this.limits || {})),
      metadata: Object.freeze(stableValue(this.metadata || {})),
    });
  }
}
export default CacheStoreDefinition;
