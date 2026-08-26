'use strict';
import { DataDefinition, normalizeSimpleDefinition } from './DataDefinition.js';
export class DataQueryDefinition extends DataDefinition {
  static kind = 'query'; static model = null; static collection = null; static filter = Object.freeze({}); static projection = null; static sort = null; static limit = 100; static policy = Object.freeze({});
  static describe() { return normalizeSimpleDefinition(this, 'query', { model: null, collection: null, filter: {}, projection: null, sort: null, limit: 100, policy: {} }); }
}
export default DataQueryDefinition;
