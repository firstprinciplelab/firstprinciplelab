"use strict";
import { WebSocketApplicationDefinition } from "#ws/studio/index.js";
import ChatController from "../Controllers/ChatController.js";
import ChatMessageSendCommand from "../Commands/ChatMessageSendCommand.js";
import ChatMessageCreatedBroadcast from "../Broadcasts/ChatMessageCreatedBroadcast.js";
export default class ChatApplication extends WebSocketApplicationDefinition {
    static id = "chat";
    static version = "1.0.0";
    static namespace = "/chat";
    static definitions = Object.freeze([ChatMessageSendCommand, ChatMessageCreatedBroadcast]);
    static clientApplication = "chat.client";
    static autoRegister = false;
    static register(router) {
        router.namespace(
            this.namespace,
            { tags: ["application:chat"], meta: { application: this.id, applicationVersion: this.version } },
            () => {
                router.connection([ChatController, "connected"]).name("chat.connected");
                router.disconnect([ChatController, "disconnected"]).name("chat.disconnected");
                ChatMessageSendCommand.registerServer(router, [ChatController, "send"]);
                ChatMessageCreatedBroadcast.registerServer(router);
            }
        );
        return router;
    }
}
