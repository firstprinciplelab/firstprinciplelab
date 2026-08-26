'use strict';
export class IndexCoverageAnalyzer {
  analyze(modelInput) {
    const model = modelInput.definition || modelInput;
    const indexes = model.indexes || []; const covered = new Set();
    for (const index of indexes) {
      const key = index.key || index.fields || index;
      const fields = Array.isArray(key) ? key.map((entry) => Array.isArray(entry) ? entry[0] : entry) : Object.keys(key || {});
      for (let i = 1; i <= fields.length; i++) covered.add(fields.slice(0, i).join(','));
    }
    const requirements = [];
    if (model.tenancy?.required) requirements.push({ reason: 'tenancy', fields: [model.tenancy.field || 'tenant_id'] });
    for (const [name, relation] of Object.entries(model.relations || {})) if (relation.localField || relation.foreignKey) requirements.push({ reason: `relation:${name}`, fields: [relation.localField || relation.foreignKey] });
    const missing = requirements.filter((entry) => !covered.has(entry.fields.join(',')));
    return Object.freeze({ ok: missing.length === 0, model: model.id, indexes: Object.freeze(indexes), requirements: Object.freeze(requirements), missing: Object.freeze(missing) });
  }
}
export default IndexCoverageAnalyzer;
