"use strict";
import { WebSocketRoomDefinition } from "#ws/studio/index.js";
export default class ChatRoom extends WebSocketRoomDefinition {
    static id = "chat.room";
    static pattern = "chat:{roomId}";
    static maxMembers = 0;
    static tenantScoped = true;
    static private = true;
}
