'use strict';

import { DataVariableContract } from './DataVariableContract.js';
import { DataDefinitionError } from '../errors/DataStudioError.js';
import { clone, kebab, snake, stableValue } from '../support/index.js';

export class DataDefinition {
  static kind = 'definition';
  static id = null;
  static version = '1.0.0';
  static variables = Object.freeze({});
  static metadata = Object.freeze({});

  static describe() {
    const id = String(this.id || this.name || '').trim();
    if (!id) throw new DataDefinitionError(`${this.name || 'DataDefinition'} requires a stable id.`);
    return Object.freeze({
      kind: String(this.kind || 'definition'),
      id,
      key: `${this.kind || 'definition'}:${id}`,
      version: String(this.version || '1.0.0'),
      className: this.name || null,
      variables: this.variables instanceof DataVariableContract ? this.variables : new DataVariableContract(this.variables || {}),
      metadata: Object.freeze(stableValue(this.metadata || {})),
      source: this.source || null,
    });
  }
}

export function normalizeModelDefinition(Target) {
  const base = DataDefinition.describe.call(Target);
  const model = Target.model || null;
  const modelName = String(Target.modelName || model?.name || base.id).trim();
  const collection = String(Target.collection || model?.collectionName || snake(pluralize(kebab(base.id)))).trim();
  if (!collection) throw new DataDefinitionError(`${Target.name} requires a collection name.`);
  return Object.freeze({
    ...base,
    kind: 'model', key: `model:${base.id}`,
    model, modelName, connection: Target.connection || null, database: Target.database || null, collection,
    fields: Object.freeze(stableValue(Target.fields || Target.schema || {})),
    indexes: Object.freeze((Target.indexes || []).map((entry) => Object.freeze(stableValue(entry)))),
    relations: Object.freeze(stableValue(Target.relations || {})),
    cache: Object.freeze(stableValue(Target.cache || { enabled: false })),
    tenancy: Object.freeze(stableValue(Target.tenancy || { enabled: false, required: false, field: 'tenant_id' })),
    events: Object.freeze(stableValue(Target.events || {})),
    security: Object.freeze(stableValue(Target.security || { sensitive: [], exportable: true })),
    factory: Target.factory || null,
    seeder: Target.seeder || null,
    observer: Target.observer || null,
    validator: Target.validator || null,
    repository: Target.repository || null,
  });
}

export function normalizeSimpleDefinition(Target, kind, defaults = {}) {
  const base = DataDefinition.describe.call(Target);
  return Object.freeze({
    ...base,
    kind,
    key: `${kind}:${base.id}`,
    ...Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, clone(Target[key] ?? value)])),
  });
}

function pluralize(value) {
  const word = String(value || '');
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(word)) return `${word}es`;
  return `${word}s`;
}
export default DataDefinition;
