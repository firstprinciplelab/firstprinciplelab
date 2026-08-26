"use strict";
import { TcpApplicationDefinition } from "#tcp/studio/index.js";
export default class DeviceGatewayApplication extends TcpApplicationDefinition {
    static id = "device.gateway";
    static connection = "default";
    static definitions = Object.freeze([
        "telemetry.ingest",
        "device.configuration.changed",
        "device.group",
        "device.presence",
        "device.telemetry",
    ]);
    static clients = Object.freeze(["device.gateway.client"]);
}
