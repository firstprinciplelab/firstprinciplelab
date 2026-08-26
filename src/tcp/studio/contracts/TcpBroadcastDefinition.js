'use strict';
import TcpOperationDefinition from './TcpOperationDefinition.js';
export class TcpBroadcastDefinition extends TcpOperationDefinition {
  static kind = 'broadcast';
  static operationKind = 'event';
  static direction = 'server-to-client';
  static acknowledgement = Object.freeze({ mode: 'none', timeoutMs: 0 });
  static mutates = false;
}
export default TcpBroadcastDefinition;
