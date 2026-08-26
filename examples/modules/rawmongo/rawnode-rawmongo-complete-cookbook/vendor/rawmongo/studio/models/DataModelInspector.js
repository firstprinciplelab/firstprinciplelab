'use strict';
import { redact } from '../support/index.js';
export class DataModelInspector { inspect(record) { const model = record?.definition || record; return Object.freeze({ ok: Boolean(model), model: model ? redact({ id: model.id, modelName: model.modelName, collection: model.collection, connection: model.connection, database: model.database, fields: model.fields, indexes: model.indexes, relations: model.relations, cache: model.cache, tenancy: model.tenancy, events: model.events, security: model.security }) : null }); } }
export default DataModelInspector;
