'use strict';

import { UdpContractDefinition } from '#udp/studio/index.js';

export default class TelemetryContract extends UdpContractDefinition {
  static id = 'telemetry.payload';
  static version = '1.0.0';
  static maxPayloadBytes = 64 * 1024;
  static maxResponseBytes = 8 * 1024;
  static request = Object.freeze({
    operationId: Object.freeze({ type: 'string', required: true, maximumBytes: 128 }),
    deviceId: Object.freeze({ type: 'string', required: true, maximumBytes: 128 }),
    readings: Object.freeze({ type: 'object', required: true, maximumEntries: 128 }),
  });
  static response = Object.freeze({
    ok: Object.freeze({ type: 'boolean', required: true }),
    operationId: Object.freeze({ type: 'string', required: true }),
    duplicate: Object.freeze({ type: 'boolean', required: true }),
  });
}
