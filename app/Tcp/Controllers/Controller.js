"use strict";
import { ProtocolController } from "#routes/core/ProtocolController.js";
export default class Controller extends ProtocolController {
    socket(request) {
        return request.socket;
    }
    async join(request, room) {
        return (await request.socket?.joinAsync?.(room)) ?? request.socket?.join?.(room);
    }
    async leave(request, room) {
        return (await request.socket?.leaveAsync?.(room)) ?? request.socket?.leave?.(room);
    }
    to(response, room) {
        return response.to(room);
    }
}
