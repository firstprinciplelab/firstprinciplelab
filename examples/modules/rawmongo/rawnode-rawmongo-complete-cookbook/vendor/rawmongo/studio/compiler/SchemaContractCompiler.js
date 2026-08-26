'use strict';
const TYPE_MAP = Object.freeze({ string: 'string', number: ['double','int','long','decimal'], integer: ['int','long'], boolean: 'bool', date: 'date', object: 'object', array: 'array', objectId: 'objectId', 'objectId[]': 'array' });
export class SchemaContractCompiler {
  compile(modelInput) {
    const model = modelInput?.definition || modelInput; const properties = {}; const required = [];
    for (const [field, rule] of Object.entries(model.fields || {})) {
      const bsonType = rule.bsonType || TYPE_MAP[rule.type] || undefined; properties[field] = Object.freeze({ ...(bsonType ? { bsonType } : {}), ...(rule.enum ? { enum: [...rule.enum] } : {}), ...(rule.description ? { description: rule.description } : {}) }); if (rule.required) required.push(field);
    }
    return Object.freeze({ kind: 'schema', id: model.id, collection: model.collection, options: Object.freeze({ validator: Object.freeze({ $jsonSchema: Object.freeze({ bsonType: 'object', properties: Object.freeze(properties), ...(required.length ? { required: Object.freeze(required) } : {}) }) }) }), indexes: model.indexes || [] });
  }
}
export default SchemaContractCompiler;
