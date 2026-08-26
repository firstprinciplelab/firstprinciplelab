"use strict";
import { TcpBroadcastDefinition } from "#tcp/studio/index.js";
export default class DeviceConfigurationChangedBroadcast extends TcpBroadcastDefinition {
    static id = "device.configuration.changed";
    static event = "device:configuration:changed";
    static maxPayloadBytes = 65536;
    static client = Object.freeze({
        required: true,
        handler: "configurationChanged",
        module: "resources/clients/tcp/controllers/DeviceClientController.js",
    });
}
