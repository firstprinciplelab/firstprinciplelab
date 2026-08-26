'use strict';

import { CacheKeyCompiler } from '../compiler/CacheKeyCompiler.js';

export class CacheKeyInspector {
  constructor(options = {}) {
    this.compiler = options.compiler || new CacheKeyCompiler();
  }

  explain(record, variables = {}) {
    return this.compiler.explain(record, variables);
  }

  inspect(record, variables = {}) {
    return this.explain(record, variables);
  }
}

export default CacheKeyInspector;
