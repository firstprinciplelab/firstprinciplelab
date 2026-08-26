'use strict';
import TcpOperationDefinition from './TcpOperationDefinition.js';
export class TcpEventDefinition extends TcpOperationDefinition {
  static kind = 'event';
  static operationKind = 'event';
  static direction = 'client-to-server';
}
export default TcpEventDefinition;
