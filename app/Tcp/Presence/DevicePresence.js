"use strict";
import { TcpPresenceDefinition } from "#tcp/studio/index.js";
export default class DevicePresence extends TcpPresenceDefinition {
    static id = "device.presence";
    static prefix = "rawnode:tcp:device:presence:";
    static heartbeatMs = 10000;
    static ttlMs = 30000;
    static cleanupIntervalMs = 30000;
    static distributed = true;
}
