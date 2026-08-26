'use strict';
import { DataDefinition, normalizeSimpleDefinition } from './DataDefinition.js';
export class DataBackfillDefinition extends DataDefinition {
  static kind = 'backfill'; static collection = null; static batchSize = 500; static resume = true; static checkpoint = null; static operation = null;
  static describe() { return normalizeSimpleDefinition(this, 'backfill', { collection: null, batchSize: 500, resume: true, checkpoint: null, operation: null }); }
}
export default DataBackfillDefinition;
