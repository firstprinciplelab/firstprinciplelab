'use strict';
export class RelationGraphAnalyzer {
  analyze(models = []) {
    const byName = new Map();
    for (const input of models) { const model = input.definition || input; byName.set(String(model.id), model); if (model.modelName) byName.set(String(model.modelName), model); }
    const edges = []; const issues = [];
    for (const source of new Set(byName.values())) {
      for (const [name, relation] of Object.entries(source.relations || {})) {
        const targetName = String(relation.model || relation.target || ''); const target = byName.get(targetName);
        const edge = Object.freeze({ source: source.id, name, type: relation.type || relation.relationType || 'relation', target: targetName, localField: relation.localField || relation.foreignKey || null, foreignField: relation.foreignField || '_id' });
        edges.push(edge);
        if (!target) issues.push(Object.freeze({ level: 'error', code: 'DATA_RELATION_TARGET_MISSING', ...edge }));
        if (!edge.localField) issues.push(Object.freeze({ level: 'warning', code: 'DATA_RELATION_LOCAL_FIELD_MISSING', ...edge }));
        if (source.tenancy?.required && target && !target.tenancy?.enabled) issues.push(Object.freeze({ level: 'warning', code: 'DATA_RELATION_TENANCY_ASYMMETRY', source: source.id, target: target.id, relation: name }));
      }
    }
    return Object.freeze({ ok: !issues.some((entry) => entry.level === 'error'), edges: Object.freeze(edges), issues: Object.freeze(issues) });
  }
}
export default RelationGraphAnalyzer;
