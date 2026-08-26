'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze, projectDiagnostic } from '../support/index.js';
export class UdpStoryDefinition extends UdpDefinition {
  static kind = 'story';
  static operation = null;
  static payload = Object.freeze({});
  static expected = Object.freeze({});
  static describe() { return deepFreeze({ ...super.describe(), operation: String(this.operation || ''), payload: projectDiagnostic(this.payload || {}), expected: projectDiagnostic(this.expected || {}) }); }
}
export default UdpStoryDefinition;
