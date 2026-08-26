'use strict';
export class ModelValidator {
  validate(input) {
    const model = input?.definition || input || {}; const issues = [];
    if (!model.id) issues.push(error('DATA_MODEL_ID_MISSING', 'Model id is required.'));
    if (!model.collection) issues.push(error('DATA_MODEL_COLLECTION_MISSING', 'Collection is required.'));
    if (!model.fields || typeof model.fields !== 'object') issues.push(error('DATA_MODEL_FIELDS_INVALID', 'Fields must be an object.'));
    for (const [field, rule] of Object.entries(model.fields || {})) {
      if (!rule || typeof rule !== 'object') issues.push(error('DATA_MODEL_FIELD_INVALID', `Field ${field} must be an object.`));
      if (['__proto__','prototype','constructor'].includes(field)) issues.push(error('DATA_MODEL_FIELD_UNSAFE', `Field ${field} is unsafe.`));
    }
    if (model.tenancy?.required && !model.fields?.[model.tenancy.field || 'tenant_id']) issues.push(error('DATA_MODEL_TENANT_FIELD_MISSING', `Required tenant field ${model.tenancy.field || 'tenant_id'} is missing.`));
    return Object.freeze({ ok: !issues.length, issues: Object.freeze(issues) });
  }
}
function error(code, message, details = null) { return Object.freeze({ level: 'error', code, message, details }); }
export default ModelValidator;
