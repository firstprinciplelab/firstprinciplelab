"use strict";
import { WebSocketCommandDefinition } from "#ws/studio/index.js";
export default class ChatMessageSendCommand extends WebSocketCommandDefinition {
    static id = "chat.message.send";
    static namespace = "/chat";
    static event = "message:send";
    static acknowledgement = Object.freeze({ mode: "required", timeoutMs: 5000 });
    static maxPayloadBytes = 32768;
    static timeoutMs = 10000;
    static concurrency = 64;
    static middleware = Object.freeze(["ws.auth", "ws.tenant", "ws.chat.rate-limit"]);
    static auth = true;
    static ability = "chat.message.send";
    static mutates = true;
    static tags = Object.freeze(["chat", "message", "write"]);
    static durability = Object.freeze({ enabled: true, required: false, stream: "rawnode:ws:chat" });
    static recovery = Object.freeze({ enabled: true, required: false, ttlMs: 120000 });
    static backpressure = Object.freeze({
        strategy: "reject",
        maxBufferedBytes: 2097152,
        maxQueuedMessages: 2048,
        dropVolatile: false,
    });
    static schema(payload) {
        if (!payload || typeof payload !== "object" || Array.isArray(payload))
            return { ok: false, message: "Message payload must be an object." };
        const roomId = String(payload.roomId || "").trim();
        const body = String(payload.body || "").trim();
        if (!roomId || roomId.length > 128)
            return { ok: false, message: "roomId is required and must not exceed 128 characters." };
        if (!body || body.length > 4000)
            return { ok: false, message: "body is required and must not exceed 4,000 characters." };
        return { ok: true };
    }
}
