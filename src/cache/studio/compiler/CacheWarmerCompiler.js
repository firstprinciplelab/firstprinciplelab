'use strict';

import { digest, stableValue } from '../support/index.js';

export class CacheWarmerCompiler {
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

export default CacheWarmerCompiler;
