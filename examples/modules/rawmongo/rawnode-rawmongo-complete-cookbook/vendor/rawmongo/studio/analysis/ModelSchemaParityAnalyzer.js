'use strict';
export class ModelSchemaParityAnalyzer {
  analyze(modelInput, schemaInput = null) {
    const model = modelInput?.definition || modelInput || {}; const schema = schemaInput?.definition || schemaInput || {};
    const modelFields = new Set(Object.keys(model.fields || {}));
    const validatorProperties = schema.validator?.$jsonSchema?.properties || schema.options?.validator?.$jsonSchema?.properties || {};
    const schemaFields = new Set(Object.keys(validatorProperties));
    const missingInSchema = [...modelFields].filter((field) => !schemaFields.has(field));
    const unknownInModel = [...schemaFields].filter((field) => !modelFields.has(field));
    const requiredModel = new Set(Object.entries(model.fields || {}).filter(([, rule]) => rule?.required).map(([field]) => field));
    const requiredSchema = new Set(schema.validator?.$jsonSchema?.required || schema.options?.validator?.$jsonSchema?.required || []);
    const requiredMismatch = [...new Set([...requiredModel, ...requiredSchema])].filter((field) => requiredModel.has(field) !== requiredSchema.has(field));
    return Object.freeze({ ok: !requiredMismatch.length, model: model.id || model.modelName || null, schema: schema.id || schema.collection || null, missingInSchema: Object.freeze(missingInSchema), unknownInModel: Object.freeze(unknownInModel), requiredMismatch: Object.freeze(requiredMismatch) });
  }
}
export default ModelSchemaParityAnalyzer;
