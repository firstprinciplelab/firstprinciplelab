"use strict";

export default Object.freeze({
    schemaVersion: 1,
    protocol: "ws",
    fingerprint: "replace-with-node-raw-ws-client-routes-output",
    routes: Object.freeze([
        Object.freeze({
            name: "ws.chat.room.join",
            direction: "client-to-server",
            namespace: "/chat",
            event: "room:join",
            ack: Object.freeze({
                mode: "required",
                timeoutMs: 5_000,
            }),
            maxPayloadBytes: 16 * 1024,
            timeoutMs: null,
            parameters: Object.freeze([]),
            metadata: Object.freeze({}),
        }),
        Object.freeze({
            name: "ws.chat.message.send",
            direction: "client-to-server",
            namespace: "/chat",
            event: "message:send",
            ack: Object.freeze({
                mode: "required",
                timeoutMs: 5_000,
            }),
            maxPayloadBytes: 64 * 1024,
            timeoutMs: null,
            parameters: Object.freeze([]),
            metadata: Object.freeze({}),
        }),
        Object.freeze({
            name: "ws.chat.ready",
            direction: "server-to-client",
            namespace: "/chat",
            event: "chat:ready",
            ack: Object.freeze({
                mode: "none",
                timeoutMs: 5_000,
            }),
            maxPayloadBytes: 8 * 1024,
            timeoutMs: null,
            parameters: Object.freeze([]),
            metadata: Object.freeze({}),
        }),
        Object.freeze({
            name: "ws.chat.message.new",
            direction: "server-to-client",
            namespace: "/chat",
            event: "message:new",
            ack: Object.freeze({
                mode: "none",
                timeoutMs: 5_000,
            }),
            maxPayloadBytes: 64 * 1024,
            timeoutMs: null,
            parameters: Object.freeze([]),
            metadata: Object.freeze({}),
        }),
    ]),
});
