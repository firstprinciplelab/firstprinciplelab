"use strict";
import { TcpRecoveryDefinition } from "#tcp/studio/index.js";
export default class DeviceSessionRecovery extends TcpRecoveryDefinition {
    static id = "device.session.recovery";
    static ttlMs = 60000;
    static maximumOperations = 1024;
    static maximumBytes = 8388608;
    static requireContractMatch = true;
}
