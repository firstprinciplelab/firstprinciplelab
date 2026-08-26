'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze, projectDiagnostic } from '../support/index.js';
export class UdpFixtureDefinition extends UdpDefinition {
  static kind = 'fixture';
  static value = Object.freeze({});
  static describe() { return deepFreeze({ ...super.describe(), value: projectDiagnostic(this.value || {}) }); }
}
export default UdpFixtureDefinition;
