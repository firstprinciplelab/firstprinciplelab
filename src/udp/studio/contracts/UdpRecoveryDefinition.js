'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class UdpRecoveryDefinition extends UdpDefinition {
  static kind = 'recovery';
  static ttlMs = 60_000;
  static maximumOperations = 1_024;
  static maximumBytes = 8 * 1024 * 1024;
  static requireContractMatch = true;
  static retryOutcomeUnknown = false;
  static describe() {
    return deepFreeze({
      ...super.describe(),
      ttlMs: Math.max(1_000, Number(this.ttlMs) || 60_000),
      maximumOperations: Math.max(1, Number(this.maximumOperations) || 1_024),
      maximumBytes: Math.max(1_024, Number(this.maximumBytes) || 8 * 1024 * 1024),
      requireContractMatch: this.requireContractMatch !== false,
      retryOutcomeUnknown: this.retryOutcomeUnknown === true,
    });
  }
}
export default UdpRecoveryDefinition;
