'use strict';
import { DataDefinition, normalizeModelDefinition } from './DataDefinition.js';
export class DataModelDefinition extends DataDefinition {
  static kind = 'model'; static model = null; static connection = null; static database = null; static collection = null;
  static fields = Object.freeze({}); static indexes = Object.freeze([]); static relations = Object.freeze({});
  static cache = Object.freeze({ enabled: false }); static tenancy = Object.freeze({ enabled: false, required: false, field: 'tenant_id' });
  static events = Object.freeze({}); static security = Object.freeze({ sensitive: [], exportable: true });
  static factory = null; static seeder = null; static observer = null; static validator = null; static repository = null;
  static describe() { return normalizeModelDefinition(this); }
}
export default DataModelDefinition;
