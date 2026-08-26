'use strict';
import { DataDefinition, normalizeSimpleDefinition } from './DataDefinition.js';
export class DataStoryDefinition extends DataDefinition {
  static kind = 'story'; static subject = null; static story = 'default'; static data = Object.freeze({}); static expected = Object.freeze({});
  static describe() { return normalizeSimpleDefinition(this, 'story', { subject: null, story: 'default', data: {}, expected: {} }); }
}
export default DataStoryDefinition;
