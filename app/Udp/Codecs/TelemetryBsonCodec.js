'use strict';

import { UdpCodecDefinition } from '#udp/studio/index.js';

export default class TelemetryBsonCodec extends UdpCodecDefinition {
  static id = 'telemetry.bson';
  static mediaType = 'application/bson';
  static maximumBytes = 256 * 1_024;
  static deterministic = true;

  static encode(value, context = {}) {
    const bson = context.app?.resolve?.('bson');
    if (!bson?.serialize) throw new Error('RawNode BSON is unavailable.');
    return bson.serialize(value);
  }

  static decode(value, context = {}) {
    const bson = context.app?.resolve?.('bson');
    if (!bson?.deserialize) throw new Error('RawNode BSON is unavailable.');
    return bson.deserialize(value);
  }
}
