'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze, uniqueStrings } from '../support/index.js';
export class UdpEncryptionDefinition extends UdpDefinition {
  static kind = 'encryption';
  static enabled = true;
  static required = true;
  static algorithm = 'aes-256-gcm';
  static activeKeyId = '0';
  static acceptedKeyIds = Object.freeze(['0']);
  static bindHandshake = 'require';
  static requireValidatedPeer = true;
  static replayWindow = 64;
  static maximumKeyAttempts = 4;
  static describe() {
    return deepFreeze({
      ...super.describe(),
      enabled: this.enabled !== false,
      required: this.required === true,
      algorithm: String(this.algorithm || 'aes-256-gcm'),
      activeKeyId: String(this.activeKeyId || '0'),
      acceptedKeyIds: uniqueStrings(this.acceptedKeyIds || [this.activeKeyId || '0']),
      bindHandshake: String(this.bindHandshake || 'require'),
      requireValidatedPeer: this.requireValidatedPeer !== false,
      replayWindow: Math.max(1, Number(this.replayWindow) || 64),
      maximumKeyAttempts: Math.max(1, Number(this.maximumKeyAttempts) || 4),
    });
  }
}
export default UdpEncryptionDefinition;
