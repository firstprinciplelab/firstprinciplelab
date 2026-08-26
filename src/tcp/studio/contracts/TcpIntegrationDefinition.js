'use strict';
import TcpDefinition from './TcpDefinition.js';
import { deepFreeze, uniqueStrings } from '../support/index.js';
export class TcpIntegrationDefinition extends TcpDefinition {
  static kind = 'integration';
  static bindings = Object.freeze([]);
  static optional = true;
  static describe(){return deepFreeze({ ...super.describe(), bindings:uniqueStrings(this.bindings), optional:this.optional!==false });}
}
export default TcpIntegrationDefinition;
