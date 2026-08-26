'use strict';

import { UdpHandshakeDefinition } from '#udp/studio/index.js';

export default class DeviceHandshakePolicy extends UdpHandshakeDefinition {
  static id = 'device.handshake';
  static mode = 'required';
  static bindPort = true;
  static rateWindowMs = 1_000;
  static rateMaximum = 20;
  static maximumEntries = 65_536;
  static amplificationFactor = 3;
  static maximumUnvalidatedResponseBytes = 64 * 1_024;
  static natRebinding = 'reauthenticate-on-rebind';
}
