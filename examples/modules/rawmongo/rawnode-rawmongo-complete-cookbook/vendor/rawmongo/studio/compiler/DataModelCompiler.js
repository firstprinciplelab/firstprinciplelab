'use strict';
import { SchemaContractCompiler } from './SchemaContractCompiler.js';
import { IndexContractCompiler } from './IndexContractCompiler.js';
import { RelationContractCompiler } from './RelationContractCompiler.js';
import { FactoryContractCompiler } from './FactoryContractCompiler.js';
import { ValidatorParityCompiler } from './ValidatorParityCompiler.js';
import { digest, stableValue } from '../support/index.js';
export class DataModelCompiler {
  constructor(options = {}) { this.schemas = options.schemas || new SchemaContractCompiler(); this.indexes = options.indexes || new IndexContractCompiler(); this.relations = options.relations || new RelationContractCompiler(); this.factories = options.factories || new FactoryContractCompiler(); this.validators = options.validators || new ValidatorParityCompiler(); }
  compile(input) { const model = input?.definition || (typeof input?.describe === 'function' ? input.describe() : input); const compiled = { kind: 'model', id: model.id, version: model.version, modelName: model.modelName, collection: model.collection, connection: model.connection, database: model.database, fields: stableValue(model.fields || {}), schema: this.schemas.compile(model), indexes: this.indexes.compile(model), relations: this.relations.compile(model), factory: this.factories.compile(model), validator: this.validators.compile(model), cache: stableValue(model.cache || {}), tenancy: stableValue(model.tenancy || {}), events: stableValue(model.events || {}), security: stableValue(model.security || {}) }; return Object.freeze({ ...compiled, fingerprint: digest(compiled) }); }
}
export default DataModelCompiler;
