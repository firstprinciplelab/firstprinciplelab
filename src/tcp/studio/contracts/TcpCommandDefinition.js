'use strict';
import TcpOperationDefinition from './TcpOperationDefinition.js';
export class TcpCommandDefinition extends TcpOperationDefinition {
  static kind = 'command';
  static operationKind = 'event';
  static direction = 'client-to-server';
  static acknowledgement = Object.freeze({ mode: 'required', timeoutMs: 5_000 });
  static mutates = true;
}
export default TcpCommandDefinition;
