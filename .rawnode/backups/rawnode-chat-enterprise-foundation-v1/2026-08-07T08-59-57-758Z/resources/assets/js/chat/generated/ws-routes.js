'use strict';

export default Object.freeze({
  "schemaVersion": 2,
  "protocolVersion": "2.0.0",
  "protocol": "ws",
  "namespace": "/chat",
  "routes": [
    {
      "name": "ws.chat.room.list",
      "direction": "client-to-server",
      "namespace": "/chat",
      "event": "room:list",
      "ack": {
        "mode": "required",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 8192
    },
    {
      "name": "ws.chat.room.create",
      "direction": "client-to-server",
      "namespace": "/chat",
      "event": "room:create",
      "ack": {
        "mode": "required",
        "timeoutMs": 7500
      },
      "maxPayloadBytes": 16384
    },
    {
      "name": "ws.chat.room.join",
      "direction": "client-to-server",
      "namespace": "/chat",
      "event": "room:join",
      "ack": {
        "mode": "required",
        "timeoutMs": 10000
      },
      "maxPayloadBytes": 16384
    },
    {
      "name": "ws.chat.room.leave",
      "direction": "client-to-server",
      "namespace": "/chat",
      "event": "room:leave",
      "ack": {
        "mode": "required",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 8192
    },
    {
      "name": "ws.chat.message.history",
      "direction": "client-to-server",
      "namespace": "/chat",
      "event": "message:history",
      "ack": {
        "mode": "required",
        "timeoutMs": 10000
      },
      "maxPayloadBytes": 16384
    },
    {
      "name": "ws.chat.message.send",
      "direction": "client-to-server",
      "namespace": "/chat",
      "event": "message:send",
      "ack": {
        "mode": "required",
        "timeoutMs": 10000
      },
      "maxPayloadBytes": 65536
    },
    {
      "name": "ws.chat.message.edit",
      "direction": "client-to-server",
      "namespace": "/chat",
      "event": "message:edit",
      "ack": {
        "mode": "required",
        "timeoutMs": 7500
      },
      "maxPayloadBytes": 65536
    },
    {
      "name": "ws.chat.message.delete",
      "direction": "client-to-server",
      "namespace": "/chat",
      "event": "message:delete",
      "ack": {
        "mode": "required",
        "timeoutMs": 7500
      },
      "maxPayloadBytes": 8192
    },
    {
      "name": "ws.chat.typing.start",
      "direction": "client-to-server",
      "namespace": "/chat",
      "event": "typing:start",
      "ack": {
        "mode": "optional",
        "timeoutMs": 3000
      },
      "maxPayloadBytes": 4096
    },
    {
      "name": "ws.chat.typing.stop",
      "direction": "client-to-server",
      "namespace": "/chat",
      "event": "typing:stop",
      "ack": {
        "mode": "optional",
        "timeoutMs": 3000
      },
      "maxPayloadBytes": 4096
    },
    {
      "name": "ws.chat.room.read",
      "direction": "client-to-server",
      "namespace": "/chat",
      "event": "room:read",
      "ack": {
        "mode": "required",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 8192
    },
    {
      "name": "ws.chat.ready",
      "direction": "server-to-client",
      "namespace": "/chat",
      "event": "chat:ready",
      "ack": {
        "mode": "none",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 65536
    },
    {
      "name": "ws.chat.room.created",
      "direction": "server-to-client",
      "namespace": "/chat",
      "event": "room:created",
      "ack": {
        "mode": "none",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 16384
    },
    {
      "name": "ws.chat.user.joined",
      "direction": "server-to-client",
      "namespace": "/chat",
      "event": "user:joined",
      "ack": {
        "mode": "none",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 16384
    },
    {
      "name": "ws.chat.user.left",
      "direction": "server-to-client",
      "namespace": "/chat",
      "event": "user:left",
      "ack": {
        "mode": "none",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 16384
    },
    {
      "name": "ws.chat.user.disconnected",
      "direction": "server-to-client",
      "namespace": "/chat",
      "event": "user:disconnected",
      "ack": {
        "mode": "none",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 16384
    },
    {
      "name": "ws.chat.presence.update",
      "direction": "server-to-client",
      "namespace": "/chat",
      "event": "presence:update",
      "ack": {
        "mode": "none",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 131072
    },
    {
      "name": "ws.chat.message.new",
      "direction": "server-to-client",
      "namespace": "/chat",
      "event": "message:new",
      "ack": {
        "mode": "none",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 65536
    },
    {
      "name": "ws.chat.message.updated",
      "direction": "server-to-client",
      "namespace": "/chat",
      "event": "message:updated",
      "ack": {
        "mode": "none",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 65536
    },
    {
      "name": "ws.chat.message.deleted",
      "direction": "server-to-client",
      "namespace": "/chat",
      "event": "message:deleted",
      "ack": {
        "mode": "none",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 16384
    },
    {
      "name": "ws.chat.typing.update",
      "direction": "server-to-client",
      "namespace": "/chat",
      "event": "typing:update",
      "ack": {
        "mode": "none",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 16384
    },
    {
      "name": "ws.chat.read.update",
      "direction": "server-to-client",
      "namespace": "/chat",
      "event": "read:update",
      "ack": {
        "mode": "none",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 16384
    },
    {
      "name": "ws.chat.error",
      "direction": "server-to-client",
      "namespace": "/chat",
      "event": "chat:error",
      "ack": {
        "mode": "none",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 16384
    },
    {
      "name": "ws.chat.route.error",
      "direction": "server-to-client",
      "namespace": "/chat",
      "event": "rawnode:error",
      "ack": {
        "mode": "none",
        "timeoutMs": 5000
      },
      "maxPayloadBytes": 16384
    }
  ],
  "fingerprint": "a462ea105876f978093321a331faf1129a14a76c381c437f6eb1cf1182dfb6d4",
  "features": [
    "required-acknowledgements",
    "cursor-history",
    "idempotent-message-send",
    "room-presence",
    "typing-state",
    "read-state",
    "optimistic-mutations",
    "durable-outbox",
    "cluster-ready-presence",
    "connection-ticket"
  ]
});
