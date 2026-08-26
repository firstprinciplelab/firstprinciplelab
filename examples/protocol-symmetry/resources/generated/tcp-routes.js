'use strict';

export default Object.freeze({
  "schemaVersion": 1,
  "protocol": "tcp",
  "protocolVersion": "1.0.0",
  "features": [
    "rpc",
    "events",
    "acknowledgements",
    "client-controllers",
    "client-middleware"
  ],
  "routes": [
    {
      "name": "tcp.v1.devices.show",
      "protocol": "tcp",
      "direction": "client-to-server",
      "kind": "rpc",
      "method": "GET",
      "path": "/v1/devices/:deviceId",
      "timeoutMs": 5000,
      "maxPayloadBytes": 8192,
      "maxResponseBytes": 0,
      "ack": {
        "mode": "none",
        "timeoutMs": 0
      }
    },
    {
      "name": "tcp.v1.devices.config.update",
      "protocol": "tcp",
      "direction": "client-to-server",
      "kind": "rpc",
      "method": "POST",
      "path": "/v1/devices/:deviceId/config",
      "timeoutMs": 7500,
      "maxPayloadBytes": 65536,
      "maxResponseBytes": 0,
      "ack": {
        "mode": "none",
        "timeoutMs": 0
      }
    },
    {
      "name": "tcp.device.telemetry",
      "protocol": "tcp",
      "direction": "client-to-server",
      "kind": "event",
      "event": "device:telemetry",
      "timeoutMs": 0,
      "maxPayloadBytes": 65536,
      "maxResponseBytes": 0,
      "ack": {
        "mode": "required",
        "timeoutMs": 5000
      }
    },
    {
      "name": "tcp.device.config.updated",
      "protocol": "tcp",
      "direction": "server-to-client",
      "kind": "event",
      "event": "device:config:updated",
      "timeoutMs": 0,
      "maxPayloadBytes": 32768,
      "maxResponseBytes": 0,
      "ack": {
        "mode": "none",
        "timeoutMs": 0
      }
    },
    {
      "name": "tcp.device.command",
      "protocol": "tcp",
      "direction": "server-to-client",
      "kind": "event",
      "event": "device:command",
      "timeoutMs": 0,
      "maxPayloadBytes": 16384,
      "maxResponseBytes": 0,
      "ack": {
        "mode": "none",
        "timeoutMs": 0
      }
    }
  ],
  "fingerprint": "c8540ef527f698b2194565cc7eb5dc1abd725e76dc315377c4698fdb5361bdf0"
});
