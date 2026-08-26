"use strict";
import { WebSocketPresenceDefinition } from "#ws/studio/index.js";
export default class UserPresence extends WebSocketPresenceDefinition {
    static id = "chat.user.presence";
    static scope = "user";
    static heartbeatMs = 10000;
    static ttlMs = 30000;
    static distributed = false;
}
