'use strict';

import { UdpEventDefinition } from '#udp/studio/index.js';

export default class TelemetryConfigurationChangedEvent extends UdpEventDefinition {
  static id = 'telemetry.configuration.changed';
  static version = '1.0.0';
  static path = 'telemetry.configuration.changed';
  static reliability = 'reliable';
  static response = 'none';
  static correlation = 'preserve';
  static replay = 'transport';
  static delivery = 'session-reliable';
  static maxPayloadBytes = 64 * 1_024;
  static maxResponseBytes = 0;
  static security = Object.freeze({
    validatedPeer: true,
    encryption: 'required',
    antiAmplification: true,
  });
}
