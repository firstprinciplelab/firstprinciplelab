'use strict';

import { deepFreeze, normalizeId, uniqueStrings } from '../support/index.js';
import { normalizeVariables } from './HttpVariableContract.js';

export class HttpDefinition {
  static kind = 'definition';
  static id = null;
  static version = '1.0.0';
  static tags = Object.freeze([]);
  static variables = Object.freeze({});
  static metadata = Object.freeze({});

  static describe() {
    return deepFreeze({
      kind: String(this.kind || 'definition'),
      id: normalizeId(this.id, 'HTTP definition id'),
      version: String(this.version || '1.0.0'),
      tags: uniqueStrings(this.tags),
      variables: normalizeVariables(this.variables),
      metadata: { ...(this.metadata || {}) },
    });
  }

  static resolveVariables(values = {}) {
    const result = Object.create(null);
    for (const [name, contract] of Object.entries(normalizeVariables(this.variables))) {
      result[name] = contract.resolve(values?.[name], name);
    }
    return Object.freeze(result);
  }
}

export default HttpDefinition;
