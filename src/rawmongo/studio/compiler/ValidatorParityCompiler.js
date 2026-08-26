'use strict';
export class ValidatorParityCompiler { compile(modelInput) { const model = modelInput?.definition || modelInput; const rules = {}; for (const [field, rule] of Object.entries(model.fields || {})) rules[field] = Object.freeze({ type: rule.type || 'any', required: rule.required === true, nullable: rule.nullable === true, enum: rule.enum ? Object.freeze([...rule.enum]) : null, maxBytes: rule.maxBytes ?? null }); return Object.freeze({ model: model.id, rules: Object.freeze(rules), validatorClass: model.validator?.name || null }); } }
export default ValidatorParityCompiler;
