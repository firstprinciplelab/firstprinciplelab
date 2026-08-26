'use strict';
import UdpOperationDefinition from './UdpOperationDefinition.js';
export class UdpCommandDefinition extends UdpOperationDefinition {
  static kind = 'command';
  static direction = 'client-to-server';
  static reliability = 'reliable';
  static response = 'required';
  static correlation = 'required';
  static replay = 'reject';
  static delivery = 'session-reliable';
  static mutates = true;
  static idempotency = Object.freeze({ enabled: true, key: 'operationId', ttlMs: 86_400_000 });
  static security = Object.freeze({ validatedPeer: true, encryption: 'inherit', antiAmplification: true });
  static overflow = Object.freeze({ strategy: 'reject', volatile: false, coalesceKey: null });
}
export default UdpCommandDefinition;
