'use strict';

import { UdpEncryptionDefinition } from '#udp/studio/index.js';

export default class DeviceEncryptionPolicy extends UdpEncryptionDefinition {
  static id = 'device.encryption';
  static enabled = true;
  static required = true;
  static algorithm = 'aes-256-gcm';
  static activeKeyId = '2026-08';
  static acceptedKeyIds = Object.freeze(['2026-08', '2026-07']);
  static bindHandshake = 'require';
  static requireValidatedPeer = true;
  static replayWindow = 64;
  static maximumKeyAttempts = 4;
}
