"use strict";
import { TcpRoomDefinition } from "#tcp/studio/index.js";
export default class DeviceGroupRoom extends TcpRoomDefinition {
    static id = "device.group";
    static prefix = "device-group:";
    static maxMembers = 10000;
    static maxRoomsPerConnection = 16;
    static distributed = true;
}
