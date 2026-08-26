'use strict';
import UdpOperationDefinition from './UdpOperationDefinition.js';
export class UdpDatagramDefinition extends UdpOperationDefinition {
  static kind = 'datagram';
  static reliability = 'unreliable';
  static response = 'none';
  static correlation = 'none';
  static replay = 'transport';
  static delivery = 'best-effort';
  static maxResponseBytes = 0;
  static client = Object.freeze({ required: false, handler: null, module: null });
  static overflow = Object.freeze({ strategy: 'drop-volatile', volatile: true, coalesceKey: null });
}
export default UdpDatagramDefinition;
