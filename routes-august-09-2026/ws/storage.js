"use strict";
export default function storageRealtime(Ws) {
    Ws.namespace("/storage").event("upload:watch", async (socket, payload) =>
        socket.join(`storage:upload:${payload.sessionId}`)
    );
}
