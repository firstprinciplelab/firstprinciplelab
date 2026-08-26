'use strict';
import { DataDefinition, normalizeSimpleDefinition } from './DataDefinition.js';
export class DataObserverDefinition extends DataDefinition {
  static kind = 'observer'; static model = null; static observer = null; static events = Object.freeze([]); static afterCommit = true;
  static describe() { return normalizeSimpleDefinition(this, 'observer', { model: null, observer: null, events: [], afterCommit: true }); }
}
export default DataObserverDefinition;
