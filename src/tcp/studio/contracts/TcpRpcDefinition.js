'use strict';
import TcpOperationDefinition from './TcpOperationDefinition.js';
export class TcpRpcDefinition extends TcpOperationDefinition {
  static kind = 'rpc';
  static operationKind = 'rpc';
  static method = 'POST';
  static path = '/';
  static direction = 'client-to-server';
  static acknowledgement = Object.freeze({ mode: 'none', timeoutMs: 0 });
}
export default TcpRpcDefinition;
