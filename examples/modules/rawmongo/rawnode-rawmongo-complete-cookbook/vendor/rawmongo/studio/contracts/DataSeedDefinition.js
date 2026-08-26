'use strict';
import { DataDefinition, normalizeSimpleDefinition } from './DataDefinition.js';
export class DataSeedDefinition extends DataDefinition {
  static kind = 'seed'; static seeder = null; static environment = Object.freeze(['development', 'testing']); static idempotent = true; static maxRecords = 100000; static tenantScoped = false;
  static describe() { return normalizeSimpleDefinition(this, 'seed', { seeder: null, environment: ['development', 'testing'], idempotent: true, maxRecords: 100000, tenantScoped: false }); }
}
export default DataSeedDefinition;
