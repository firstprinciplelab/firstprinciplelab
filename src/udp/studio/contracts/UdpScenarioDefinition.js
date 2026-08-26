'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze, projectDiagnostic } from '../support/index.js';
export class UdpScenarioDefinition extends UdpDefinition {
  static kind = 'scenario';
  static steps = Object.freeze([]);
  static network = Object.freeze({ loss: 0, duplication: 0, reordering: 0 });
  static describe() { return deepFreeze({ ...super.describe(), steps: projectDiagnostic(this.steps || []), network: projectDiagnostic(this.network || {}) }); }
}
export default UdpScenarioDefinition;
