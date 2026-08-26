'use strict';

import { UdpReliabilityDefinition } from '#udp/studio/index.js';

export default class TelemetryReliability extends UdpReliabilityDefinition {
  static id = 'telemetry.reliability';
  static maxChunkSize = 1_024;
  static maxMessageSize = 256 * 1_024;
  static maxPending = 256;
  static maxQueue = 2_048;
  static maxRetries = 8;
  static initialRtoMs = 200;
  static minRtoMs = 60;
  static maxRtoMs = 2_000;
  static ackDelayMs = 15;
  static reorderWindow = 64;
}
