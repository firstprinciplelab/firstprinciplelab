'use strict';

import { UdpBroadcastDefinition } from '#udp/studio/index.js';

export default class DeviceFleetBroadcast extends UdpBroadcastDefinition {
  static id = 'device.fleet.snapshot';
  static path = 'device.fleet.snapshot';
  static reliability = 'unreliable';
  static delivery = 'best-effort';
  static maxPayloadBytes = 32 * 1_024;
  static overflow = Object.freeze({
    strategy: 'coalesce',
    volatile: true,
    coalesceKey: 'fleetId',
  });
}
