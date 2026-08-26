"use strict";
import { TcpCodecDefinition } from "#tcp/studio/index.js";
export default class TelemetryBsonCodec extends TcpCodecDefinition {
    static id = "telemetry.bson";
    static mediaType = "application/bson";
    static maximumBytes = 65536;
    static encode(value) {
        return value;
    }
    static decode(value) {
        return value;
    }
}
