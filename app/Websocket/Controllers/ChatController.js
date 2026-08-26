"use strict";
import { randomUUID } from "node:crypto";
import WebSocketController from "../Base/WebSocketController.js";
export default class ChatController extends WebSocketController {
    static dependencies = ["app"];
    async send(request, response) {
        request.signal?.throwIfAborted?.();
        const message = Object.freeze({
            id: randomUUID(),
            roomId: String(request.payload.roomId),
            body: String(request.payload.body).trim(),
            senderId: request.user?.id || request.socket?.id || null,
            tenantId: request.tenant?.id || request.tenant || null,
            createdAt: new Date().toISOString(),
        });
        await this.dispatch("chat:message:created", message, { signal: request.signal });
        response.to(message.roomId).exceptSender().emit("message:new", message);
        return { ok: true, messageId: message.id, createdAt: message.createdAt };
    }
    async connected(request) {
        await this.dispatch(
            "chat:socket:connected",
            { socketId: request.socket?.id || null, userId: request.user?.id || null },
            { signal: request.signal }
        );
    }
    async disconnected(request) {
        await this.dispatch(
            "chat:socket:disconnected",
            { socketId: request.socket?.id || null, userId: request.user?.id || null },
            { signal: request.signal }
        );
    }
}
