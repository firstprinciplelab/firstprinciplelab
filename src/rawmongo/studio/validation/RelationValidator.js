'use strict';
const TYPES = new Set(['belongsTo','hasOne','hasMany','belongsToMany','morphOne','morphMany']);
export class RelationValidator {
  validate(input) { const relation = input?.definition || input || {}; const issues = []; if (!relation.source) issues.push(issue('DATA_RELATION_SOURCE_MISSING')); if (!relation.target) issues.push(issue('DATA_RELATION_TARGET_MISSING')); if (!TYPES.has(relation.relationType || relation.type)) issues.push(issue('DATA_RELATION_TYPE_INVALID', { type: relation.relationType || relation.type })); return Object.freeze({ ok: !issues.length, issues: Object.freeze(issues) }); }
}
function issue(code, details = null) { return Object.freeze({ level: 'error', code, message: code.replaceAll('_', ' ').toLowerCase(), details }); }
export default RelationValidator;
