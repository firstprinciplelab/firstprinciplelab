'use strict';
export class RelationContractCompiler { compile(modelInput) { const model = modelInput?.definition || modelInput; return Object.freeze(Object.entries(model.relations || {}).map(([name, relation]) => Object.freeze({ name, source: model.id, type: relation.type || relation.relationType || 'belongsTo', target: relation.model || relation.target || null, localField: relation.localField || relation.foreignKey || null, foreignField: relation.foreignField || '_id', options: Object.freeze({ ...(relation.options || {}) }) }))); } }
export default RelationContractCompiler;
