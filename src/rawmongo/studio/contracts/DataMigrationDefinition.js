'use strict';
import { DataDefinition, normalizeSimpleDefinition } from './DataDefinition.js';
export class DataMigrationDefinition extends DataDefinition {
  static kind = 'migration'; static migration = null; static connection = null; static database = null; static changes = Object.freeze([]); static reversible = false;
  static describe() { return normalizeSimpleDefinition(this, 'migration', { migration: null, connection: null, database: null, changes: [], reversible: false }); }
}
export default DataMigrationDefinition;
