'use strict';

import { UdpCompressionDefinition } from '#udp/studio/index.js';

export default class TelemetryCompressionPolicy extends UdpCompressionDefinition {
  static id = 'telemetry.compression';
  static enabled = false;
  static algorithm = 'deflateRaw';
  static minimumBytes = 1_024;
  static maximumSyncBytes = 32 * 1_024;
  static maximumInflateBytes = 64 * 1_024;
  static requireEncryption = true;
}
