"use strict";
export default class ChatPolicy {
    async send(user, room) {
        return Boolean(user && room) && (!room.tenantId || room.tenantId === user.tenantId);
    }
}
