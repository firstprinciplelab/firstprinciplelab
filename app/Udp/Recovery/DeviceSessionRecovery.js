'use strict';

import { UdpRecoveryDefinition } from '#udp/studio/index.js';

export default class DeviceSessionRecovery extends UdpRecoveryDefinition {
  static id = 'device.session.recovery';
  static ttlMs = 60_000;
  static maximumOperations = 1_024;
  static maximumBytes = 8 * 1_024 * 1_024;
  static requireContractMatch = true;
  static retryOutcomeUnknown = false;
}
