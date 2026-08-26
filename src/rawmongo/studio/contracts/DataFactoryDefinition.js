'use strict';
import { DataDefinition, normalizeSimpleDefinition } from './DataDefinition.js';
export class DataFactoryDefinition extends DataDefinition {
  static kind = 'factory'; static model = null; static factory = null; static states = Object.freeze([]); static relationships = Object.freeze([]); static safety = Object.freeze({ synthetic: true });
  static describe() { return normalizeSimpleDefinition(this, 'factory', { model: null, factory: null, states: [], relationships: [], safety: { synthetic: true } }); }
}
export default DataFactoryDefinition;
