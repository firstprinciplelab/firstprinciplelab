'use strict';
import TcpDefinition from './TcpDefinition.js';
import { deepFreeze, projectDiagnostic } from '../support/index.js';
export class TcpPresenceDefinition extends TcpDefinition {
  static kind = 'presence';
  static prefix = 'rawnode:tcp:presence:';
  static heartbeatMs = 10_000;
  static ttlMs = 30_000;
  static cleanupIntervalMs = 30_000;
  static distributed = false;
  static metadata = Object.freeze({});
  static describe(){return deepFreeze({ ...super.describe(), prefix:String(this.prefix||'rawnode:tcp:presence:'), heartbeatMs:Math.max(1,Number(this.heartbeatMs)||10000), ttlMs:Math.max(1,Number(this.ttlMs)||30000), cleanupIntervalMs:Math.max(1,Number(this.cleanupIntervalMs)||30000), distributed:this.distributed===true, presenceMetadata:projectDiagnostic(this.metadata||{}) });}
}
export default TcpPresenceDefinition;
