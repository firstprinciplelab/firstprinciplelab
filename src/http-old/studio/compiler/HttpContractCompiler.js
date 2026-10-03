'use strict';

import { deepFreeze, estimateBytes, stableStringify } from '../support/index.js';

export class HttpContractCompiler {
  constructor(options = {}) {
    this.registry = options.registry || null;
    this.maxContractBytes = Math.max(1, Number(options.maxContractBytes) || 1_048_576);
  }

  compile(options = {}) {
    const definitions = (options.definitions || this.registry?.all?.() || []).map((entry) => sourceFree(entry));
    const result = deepFreeze({
      protocol: 'http',
      schemaVersion: 1,
      definitions,
      counts: Object.freeze(Object.fromEntries([...new Set(definitions.map((entry) => entry.kind))].sort().map((kind) => [kind, definitions.filter((entry) => entry.kind === kind).length]))),
    });
    if (estimateBytes(stableStringify(result)) > this.maxContractBytes) throw new RangeError(`HTTP contract exceeds ${this.maxContractBytes} bytes.`);
    return result;
  }
}

function sourceFree(entry) {
  const value = { ...entry };
  delete value.implementation;
  delete value.source;
  if (value.sourceFile) value.sourceFile = String(value.sourceFile).replaceAll('\\', '/');
  return value;
}

export default HttpContractCompiler;
