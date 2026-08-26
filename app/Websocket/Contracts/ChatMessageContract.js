"use strict";
import { WebSocketContractDefinition } from "#ws/studio/index.js";
export default class ChatMessageContract extends WebSocketContractDefinition {
    static id = "chat.message";
    static input = Object.freeze({
        roomId: { type: "string", required: true, maxBytes: 128 },
        body: { type: "string", required: true, maxBytes: 16000 },
    });
    static output = Object.freeze({
        messageId: { type: "uuid", required: true },
        createdAt: { type: "string", required: true },
    });
    static errors = Object.freeze({ validation: "WS_VALIDATION_FAILED", authorization: "WS_AUTHORIZATION_FAILED" });
}
