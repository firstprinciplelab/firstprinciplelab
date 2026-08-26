'use strict';
import UdpOperationDefinition from './UdpOperationDefinition.js';
export class UdpEventDefinition extends UdpOperationDefinition {
  static kind = 'event';
  static direction = 'server-to-client';
  static reliability = 'reliable';
  static response = 'none';
  static correlation = 'preserve';
  static replay = 'transport';
  static delivery = 'session-reliable';
  static maxResponseBytes = 0;
  static mutates = false;
}
export default UdpEventDefinition;
