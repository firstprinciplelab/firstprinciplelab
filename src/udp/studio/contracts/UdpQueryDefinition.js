'use strict';
import UdpOperationDefinition from './UdpOperationDefinition.js';
export class UdpQueryDefinition extends UdpOperationDefinition {
  static kind = 'query';
  static direction = 'client-to-server';
  static reliability = 'reliable';
  static response = 'required';
  static correlation = 'required';
  static replay = 'transport';
  static delivery = 'session-reliable';
  static mutates = false;
  static security = Object.freeze({ validatedPeer: true, encryption: 'inherit', antiAmplification: true });
  static overflow = Object.freeze({ strategy: 'reject', volatile: false, coalesceKey: null });
}
export default UdpQueryDefinition;
