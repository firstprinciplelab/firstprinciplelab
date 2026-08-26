"use strict";
import ProtocolController from "#routes/core/ProtocolController.js";
export default class WebSocketController extends ProtocolController {
    async acknowledge(response, payload = {}) {
        return response?.ack?.(payload) ?? payload;
    }
    async broadcast(response, room, event, payload) {
        return response?.to?.(room)?.exceptSender?.().emit?.(event, payload);
    }
}
