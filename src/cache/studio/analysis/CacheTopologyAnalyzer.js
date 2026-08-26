'use strict';
export class CacheTopologyAnalyzer {
  analyze(records = [], runtime = {}) {
    const definitions = records.filter((record) => (record.definition || record).kind === 'cache').map((record) => record.definition || record);
    const byStore = {};
    for (const definition of definitions) {
      const store = definition.store || 'app';
      const bucket = byStore[store] || { definitions: 0, l2: 0, encrypted: 0, scopes: {} };
      bucket.definitions++;
      if (definition.l2 !== false) bucket.l2++;
      if (definition.requiresEncryption) bucket.encrypted++;
      bucket.scopes[definition.scope] = (bucket.scopes[definition.scope] || 0) + 1;
      byStore[store] = bucket;
    }
    return Object.freeze({ ok: true, stores: Object.freeze(byStore), runtime, totalDefinitions: definitions.length });
  }
}
export default CacheTopologyAnalyzer;
