'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze, projectDiagnostic } from '../support/index.js';
export class UdpContractDefinition extends UdpDefinition {
  static kind = 'contract';
  static request = Object.freeze({});
  static response = Object.freeze({});
  static limits = Object.freeze({ maxPayloadBytes: 64 * 1024, maxResponseBytes: 64 * 1024 });
  static describe() {
    return deepFreeze({
      ...super.describe(),
      request: projectDiagnostic(this.request || {}),
      response: projectDiagnostic(this.response || {}),
      limits: {
        maxPayloadBytes: Math.max(1, Number(this.limits?.maxPayloadBytes) || 64 * 1024),
        maxResponseBytes: Math.max(0, Number(this.limits?.maxResponseBytes) || 64 * 1024),
      },
    });
  }
}
export default UdpContractDefinition;
