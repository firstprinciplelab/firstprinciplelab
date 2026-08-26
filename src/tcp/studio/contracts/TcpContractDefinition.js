'use strict';
import TcpDefinition from './TcpDefinition.js';
import { deepFreeze, projectDiagnostic } from '../support/index.js';
export class TcpContractDefinition extends TcpDefinition {
  static kind = 'contract';
  static request = Object.freeze({});
  static response = Object.freeze({});
  static limits = Object.freeze({ maxPayloadBytes: 1024 * 1024, maxResponseBytes: 1024 * 1024 });
  static describe() {
    return deepFreeze({
      ...super.describe(),
      request: projectDiagnostic(this.request || {}),
      response: projectDiagnostic(this.response || {}),
      limits: {
        maxPayloadBytes: Math.max(1, Number(this.limits?.maxPayloadBytes) || 1024 * 1024),
        maxResponseBytes: Math.max(1, Number(this.limits?.maxResponseBytes) || 1024 * 1024),
      },
    });
  }
}
export default TcpContractDefinition;
