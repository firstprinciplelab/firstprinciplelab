'use strict';

import { UdpDurabilityDefinition } from '#udp/studio/index.js';

export default class DurableTelemetryChannel extends UdpDurabilityDefinition {
  static id = 'telemetry.durable';
  static stream = 'rawnode:udp:telemetry';
  static deadLetterStream = 'rawnode:udp:telemetry:dead';
  static group = 'rawnode-udp-telemetry';
  static maxLength = 100_000;
  static batchSize = 100;
  static blockMs = 5_000;
  static maxAttempts = 5;
  static claimIdleMs = 30_000;
}
