'use strict';

import { digest, stableValue } from '../support/index.js';

export class CacheObserverCompiler {
  compile(record) {
    const value = record?.definition || record;
    const output = {
      ...stableValue(value),
      fingerprint: null,
    };
    output.fingerprint = digest(output);
    return Object.freeze(output);
  }
}

export default CacheObserverCompiler;
