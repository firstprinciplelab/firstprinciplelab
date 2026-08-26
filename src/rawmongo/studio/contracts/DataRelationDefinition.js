'use strict';
import { DataDefinition, normalizeSimpleDefinition } from './DataDefinition.js';
export class DataRelationDefinition extends DataDefinition {
  static kind = 'relation'; static source = null; static target = null; static relationType = 'belongsTo'; static localField = null; static foreignField = '_id'; static options = Object.freeze({});
  static describe() { return normalizeSimpleDefinition(this, 'relation', { source: null, target: null, relationType: 'belongsTo', localField: null, foreignField: '_id', options: {} }); }
}
export default DataRelationDefinition;
