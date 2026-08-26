'use strict';
import { DataDefinition, normalizeSimpleDefinition } from './DataDefinition.js';
export class DataProjectionDefinition extends DataDefinition {
  static kind = 'projection'; static source = null; static collection = null; static projector = null; static checkpoint = null; static events = Object.freeze([]);
  static describe() { return normalizeSimpleDefinition(this, 'projection', { source: null, collection: null, projector: null, checkpoint: null, events: [] }); }
}
export default DataProjectionDefinition;
