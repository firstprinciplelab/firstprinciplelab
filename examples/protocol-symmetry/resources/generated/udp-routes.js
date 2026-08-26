'use strict';

export default Object.freeze({
  "schemaVersion": 1,
  "protocol": "udp",
  "protocolVersion": "1.0.0",
  "features": [
    "datagrams",
    "reliable-delivery",
    "request-correlation",
    "idempotency",
    "replay-policy",
    "client-controllers",
    "client-middleware"
  ],
  "routes": [
    {
      "name": "udp.ping",
      "protocol": "udp",
      "direction": "client-to-server",
      "kind": "datagram",
      "path": "ping",
      "timeoutMs": 0,
      "maxPayloadBytes": 1024,
      "maxResponseBytes": 1024,
      "reliability": "unreliable",
      "response": "required",
      "correlation": "required",
      "replay": "none"
    },
    {
      "name": "udp.device.telemetry.ingest",
      "protocol": "udp",
      "direction": "client-to-server",
      "kind": "datagram",
      "path": "device.:deviceId.telemetry",
      "timeoutMs": 0,
      "maxPayloadBytes": 65536,
      "maxResponseBytes": 8192,
      "reliability": "reliable",
      "response": "required",
      "correlation": "required",
      "replay": "transport",
      "idempotency": {
        "enabled": true,
        "ttlMs": 60000
      }
    },
    {
      "name": "udp.device.beacon",
      "protocol": "udp",
      "direction": "client-to-server",
      "kind": "datagram",
      "path": "device.:deviceId.beacon",
      "timeoutMs": 0,
      "maxPayloadBytes": 4096,
      "maxResponseBytes": 0,
      "reliability": "unreliable",
      "response": "none",
      "correlation": "preserve",
      "replay": "none"
    },
    {
      "name": "udp.device.command",
      "protocol": "udp",
      "direction": "server-to-client",
      "kind": "datagram",
      "path": "device.:deviceId.command",
      "timeoutMs": 0,
      "maxPayloadBytes": 16384,
      "maxResponseBytes": 0,
      "reliability": "reliable",
      "response": "none",
      "correlation": "preserve",
      "replay": "none"
    }
  ],
  "fingerprint": "ebbbe50293eef8a4418ba3c5b21b343067cd79cdf94fa26e1e89ffa126f2e151"
});
