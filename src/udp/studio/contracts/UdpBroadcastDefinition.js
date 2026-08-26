'use strict';
import UdpOperationDefinition from './UdpOperationDefinition.js';
export class UdpBroadcastDefinition extends UdpOperationDefinition {
  static kind = 'broadcast';
  static direction = 'server-to-client';
  static reliability = 'unreliable';
  static response = 'none';
  static correlation = 'none';
  static replay = 'transport';
  static delivery = 'best-effort';
  static maxResponseBytes = 0;
  static mutates = false;
  static overflow = Object.freeze({ strategy: 'drop-volatile', volatile: true, coalesceKey: null });
}
export default UdpBroadcastDefinition;
