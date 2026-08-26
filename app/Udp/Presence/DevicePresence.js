'use strict';

import { UdpPresenceDefinition } from '#udp/studio/index.js';

export default class DevicePresence extends UdpPresenceDefinition {
  static id = 'device.presence';
  static prefix = 'rawnode:udp:device:presence:';
  static identity = 'authenticated-device';
  static heartbeatMs = 10_000;
  static ttlMs = 30_000;
  static cleanupIntervalMs = 30_000;
  static maximumMetadataBytes = 4_096;
  static distributed = false;
}
