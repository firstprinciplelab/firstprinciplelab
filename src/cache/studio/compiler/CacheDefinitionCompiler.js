'use strict';

import { CacheKeyCompiler } from './CacheKeyCompiler.js';
import { CacheVariableCompiler } from './CacheVariableCompiler.js';
import { digest, stableValue } from '../support/index.js';

export class CacheDefinitionCompiler {
  constructor(options = {}) {
    this.keys = options.keys || new CacheKeyCompiler();
    this.variables = options.variables || new CacheVariableCompiler();
  }

  compile(record) {
    const value = record?.definition
      || (typeof record?.describe === 'function' ? record.describe() : record);
    const output = {
      ...stableValue(value),
      variables: this.variables.compile(value.variables),
      keyContract: value.kind === 'cache'
        ? this.keys.compile(value)
        : null,
      source: record?.source || value.source || null,
    };
    output.fingerprint = digest(output);
    return Object.freeze(output);
  }
}

export default CacheDefinitionCompiler;
