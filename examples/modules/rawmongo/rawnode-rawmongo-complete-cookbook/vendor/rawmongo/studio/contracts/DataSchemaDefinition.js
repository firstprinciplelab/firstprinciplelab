'use strict';
import { DataDefinition, normalizeSimpleDefinition } from './DataDefinition.js';
export class DataSchemaDefinition extends DataDefinition {
  static kind = 'schema'; static collection = null; static options = Object.freeze({}); static validator = null; static indexes = Object.freeze([]);
  static describe() { return normalizeSimpleDefinition(this, 'schema', { collection: this.collection || this.id, options: {}, validator: null, indexes: [] }); }
}
export default DataSchemaDefinition;
