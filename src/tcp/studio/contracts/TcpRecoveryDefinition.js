'use strict';
import TcpDefinition from './TcpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class TcpRecoveryDefinition extends TcpDefinition {
  static kind = 'recovery';
  static ttlMs = 60_000;
  static maximumOperations = 1024;
  static maximumBytes = 8 * 1024 * 1024;
  static requireContractMatch = true;
  static describe(){return deepFreeze({ ...super.describe(), ttlMs:Math.max(1,Number(this.ttlMs)||60000), maximumOperations:Math.max(1,Number(this.maximumOperations)||1024), maximumBytes:Math.max(1,Number(this.maximumBytes)||8388608), requireContractMatch:this.requireContractMatch!==false });}
}
export default TcpRecoveryDefinition;
