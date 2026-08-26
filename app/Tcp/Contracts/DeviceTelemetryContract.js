"use strict";
import { TcpContractDefinition } from "#tcp/studio/index.js";
export default class DeviceTelemetryContract extends TcpContractDefinition {
    static id = "device.telemetry";
    static request = Object.freeze({
        operationId: { type: "string", required: true },
        deviceId: { type: "string", required: true },
        readings: { type: "object", required: true },
    });
    static response = Object.freeze({
        ok: { type: "boolean", required: true },
        duplicate: { type: "boolean", required: true },
    });
    static limits = Object.freeze({ maxPayloadBytes: 65536, maxResponseBytes: 8192 });
}
