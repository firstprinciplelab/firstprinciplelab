'use strict';
import { deepFreeze, interpolate } from '../support/index.js';
import { CacheVariableContract } from './CacheVariableContract.js';
export class CacheKeyDefinition {
  static id = null;
  static version = '1.0.0';
  static template = '{id}';
  static variables = Object.freeze({});
  static maxBytes = 1_024;
  static describe() {
    const id = String(this.id || this.name || '').trim();
    if (!id) throw new TypeError('CacheKeyDefinition requires an id.');
    return deepFreeze({ kind: 'key', id, version: String(this.version || '1.0.0'), template: String(this.template || '{id}'), variables: this.variables || {}, maxBytes: Math.max(1, Number(this.maxBytes) || 1_024) });
  }
  static compile(input = {}) {
    const contract = this.describe();
    const variables = new CacheVariableContract(contract.variables).compile(input);
    const value = interpolate(contract.template, variables);
    if (Buffer.byteLength(value) > contract.maxBytes) throw new RangeError(`Cache key [${contract.id}] exceeds ${contract.maxBytes} bytes.`);
    return Object.freeze({ value, variables });
  }
}
export default CacheKeyDefinition;
