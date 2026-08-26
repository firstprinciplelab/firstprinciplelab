# Configuration Reference

Configuration accepts either top-level compatibility options or the structured sections below. Structured configuration is preferred for new applications.

## Profiles

```js
{ profile: 'compat' }
{ profile: 'enterprise' }
```

`compat` preserves historical defaults. `enterprise` enables finite production ceilings and observability.

## Server

```js
server: {
  host: '0.0.0.0',
  port: 7070,
  backlog: 511,
  pauseOnConnect: true,
  allowHalfOpen: false,
  noDelay: true,
  keepAlive: true,
  keepAliveInitialDelay: 30_000,
  socketTimeoutMs: 120_000,
  maxConnections: 100_000,
  maxConnectionsPerIP: 2_000,
  maxNewConnectionsPerIPPerWindow: 200,
  newConnectionWindowMs: 1_000,
  maxRateLimitEntries: 100_000,
  rateLimitEntryTtlMs: 60_000,
  admissionTimeoutMs: 5_000,
  drainTimeoutMs: 10_000,
  forceCloseTimeoutMs: 2_000,
  unrefTimers: false,
  allowConnection: async (socket, context) => true,
}
```

A zero connection limit means unlimited only in the compatibility profile. Production deployments should use finite limits.

## Flow

```js
flow: {
  maxFrameSize: 8 * 1024 * 1024,
  maxQueueBytesPerSocket: 8 * 1024 * 1024,
  maxQueueItemsPerSocket: 4_096,
  maxSocketWritableBytes: 64 * 1024 * 1024,
  maxIngressBytesPerSocket: 16 * 1024 * 1024,
  maxIngressFramesPerSocket: 4_096,
  ingressHighWaterBytes: 8 * 1024 * 1024,
  ingressLowWaterBytes: 4 * 1024 * 1024,
  maxGlobalBufferedBytes: 512 * 1024 * 1024,
  overflow: 'disconnect',
}
```

`overflow` may be `disconnect`, `drop-newest`, or `drop-oldest`. Only use a drop policy for explicitly lossy traffic.

## Protocol

```js
protocol: {
  versions: [3, 2, 1],
  preferredVersion: 3,
  wireFormat: 'object',
  maxEventNameLength: 128,
  reservedEventPrefixes: ['__rn:'],
  maxEventsPerSecond: 5_000,
  maxBytesPerSecond: 32 * 1024 * 1024,
  maxPendingAcks: 2_048,
  ackTimeoutMs: 10_000,
  handshakeTimeoutMs: 10_000,
  messageTimeoutMs: 30_000,
  maxRoomsPerSocket: 1_024,
  handlerMode: 'serial',
  maxConcurrentHandlers: 1,
  onViolation: 'disconnect',
}
```

Parallel handlers must set `handlerMode: 'parallel'` and a finite `maxConcurrentHandlers`.

## Compression

```js
compression: {
  enabled: true,
  advertise: true,
  algorithm: 'deflate',
  thresholdBytes: 1_024,
  level: 6,
  maxInputBytes: 8 * 1024 * 1024,
  maxInflateBytes: 8 * 1024 * 1024,
  maxRatio: 100,
  ratioGraceBytes: 64 * 1024,
  maxConcurrent: 4,
  maxQueued: 256,
  timeoutMs: 10_000,
}
```

Compression is negotiated per connection. Typed compression permits small messages to remain plain JSON.

## Worker pools

```js
workers: {
  json: {
    enabled: true,
    asyncThresholdBytes: 64 * 1024,
    poolSize: 2,
    maxPending: 2_000,
    maxPendingBytes: 64 * 1024 * 1024,
    timeoutMs: 30_000,
    maxRespawns: 5,
    unref: true,
  },
  stringify: {
    enabled: true,
    asyncThresholdBytes: 64 * 1024,
    poolSize: 2,
    maxPending: 2_000,
    maxPendingBytes: 64 * 1024 * 1024,
    timeoutMs: 30_000,
    maxRespawns: 5,
    unref: true,
  },
}
```

Small payloads stay inline. Large payloads receive uniquely owned transferable memory.

## Observability

```js
observability: {
  enabled: true,
  metricsPrefix: 'rawnode_tcp_',
  maxLabelsPerMetric: 1_024,
  maxLabelLength: 128,
  historyLimit: 256,
  logProtocolErrors: true,
}
```

Do not raise label limits merely to include connection IDs or arbitrary event names.

## Security

```js
security: {
  trustProxy: false,
  proxyProtocol: false,
  redact: true,
}
```

Hybrid servers also accept:

```js
proxyProtocol: {
  required: true,
  allowV1: true,
  allowV2: true,
  maxHeaderBytes: 512,
  preserveTlvs: false,
}
```

## TLS

TLS material may be supplied inline or as file paths when using `TcpManager.prepare()` or `listen()`.

```js
tls: {
  key: './certs/server.key',
  cert: './certs/server.crt',
  ca: './certs/ca.crt',
  minVersion: 'TLSv1.2',
}

mtls: {
  required: true,
  requestCert: true,
}

alpnProtocols: ['http/1.1', 'rawnode-tcp/2']

sessionResumption: {
  enabled: true,
  cache: {
    maxEntries: 10_000,
    maxBytes: 64 * 1024 * 1024,
    ttlMs: 10 * 60 * 1000,
  },
}
```

## Client

```js
{
  connectTimeoutMs: 10_000,
  closeTimeoutMs: 5_000,
  maxFrameSize: 8 * 1024 * 1024,
  maxQueueBytes: 16 * 1024 * 1024,
  maxQueueItems: 10_000,
  maxSocketWritableBytes: 64 * 1024 * 1024,
  offlineQueue: true,
  maxOfflineQueueBytes: 16 * 1024 * 1024,
  maxOfflineQueueItems: 10_000,
  ackTimeoutMs: 10_000,
  maxPendingAcks: 10_000,
  heartbeat: { enabled: true, intervalMs: 25_000, timeoutMs: 10_000 },
  reconnect: { enabled: true, maxAttempts: 20, minDelayMs: 100, maxDelayMs: 10_000, jitter: 0.2 },
  compression: { enabled: true },
}
```

## Named manager configuration

```js
export default {
  default: 'public',
  autoStart: false,
  connections: {
    public: {
      profile: 'enterprise',
      type: 'server',
      skin: 'socket',
      host: '0.0.0.0',
      port: 7070,
    },
    rpc: {
      profile: 'enterprise',
      type: 'server',
      skin: 'express',
      host: '127.0.0.1',
      port: 7071,
    },
  },
};
```
