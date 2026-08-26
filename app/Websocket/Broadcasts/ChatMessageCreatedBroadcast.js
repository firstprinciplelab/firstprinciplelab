"use strict";
import { WebSocketBroadcastDefinition } from "#ws/studio/index.js";
export default class ChatMessageCreatedBroadcast extends WebSocketBroadcastDefinition {
    static id = "chat.message.created";
    static namespace = "/chat";
    static event = "message:new";
    static maxPayloadBytes = 65536;
    static tags = Object.freeze(["chat", "message", "read"]);
    static client = Object.freeze({
        required: true,
        handler: "messageCreated",
        module: "/assets/js/websocket/controllers/ChatClientController.js",
    });
}
