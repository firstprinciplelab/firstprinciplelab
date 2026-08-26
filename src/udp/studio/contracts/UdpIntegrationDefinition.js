'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze, uniqueStrings } from '../support/index.js';
export class UdpIntegrationDefinition extends UdpDefinition {
  static kind = 'integration';
  static services = Object.freeze([]);
  static required = false;
  static describe() { return deepFreeze({ ...super.describe(), services: uniqueStrings(this.services), required: this.required === true }); }
}
export default UdpIntegrationDefinition;
