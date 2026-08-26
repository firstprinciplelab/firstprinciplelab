# Operations Guide

## Readiness and liveness

Use `server.health()` for readiness decisions and `server.pressure()` for capacity decisions.

```js
const health = server.health();
if (!health.ok) {
  // remove the instance from admission or report not-ready
}
```

A server in `draining`, `closed`, or `failed` state is not ready for new connections. A saturated global memory budget or skin reports degraded capacity even while the listener is alive.

## Graceful shutdown

```js
async function shutdown(signal) {
  logger.info({ signal }, 'draining TCP server');
  await server.close({
    graceful: true,
    timeoutMs: 10_000,
    forceCloseTimeoutMs: 2_000,
  });
}

process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
```

Shutdown stops admission, sends a drain control frame where supported, waits for accepted handlers and writes, aborts remaining scopes at the deadline, and then closes sockets and owned resources. Calls are idempotent.

## Capacity planning

Measure before changing limits:

- Peak and p99 frame bytes
- Peak connections per process and per source IP
- Ingress frames and bytes per second
- Handler duration and concurrency
- Outbound queue high-water duration
- ACK count and RTT
- Compression ratio and duration
- Worker queue depth
- Global buffered bytes
- Event-loop delay and RSS

Keep `maxGlobalBufferedBytes` below the memory available after heap, code, TLS state, application caches, and operating-system socket buffers.

## Load shedding

Admission can reject before a socket starts consuming application resources. Use connection limits, per-IP limits, rate limits, event-loop health, RSS, and memory pressure to make early decisions.

```js
const server = new RawNodeServer(io, {
  profile: 'enterprise',
  server: {
    allowConnection: async (_socket, context) => {
      if (process.memoryUsage().rss > 1_500_000_000) return false;
      return context.ip !== '198.51.100.4';
    },
    admissionTimeoutMs: 2_000,
  },
});
```

Admission hooks must be bounded and should avoid remote calls unless they have strict deadlines.

## Backpressure alerts

Alert on sustained, not momentary, pressure:

- Ingress sockets paused for longer than the normal handler p99
- Outbound queue bytes above 75% for multiple intervals
- Socket writable bytes continuously growing
- Compression or worker backlog near capacity
- Global memory budget above 80%
- ACK timeout rate increasing
- Reconnect loops or cluster publish failures

## TLS operations

Monitor certificate `daysRemaining`, TLS handshake errors, authorization failures, SNI misses, and session-cache utilization.

Rotate certificates without restarting:

```js
server.updateSecureContext({ key: nextKey, cert: nextCert });
```

For multiple names:

```js
server.addSniContext('api.example.test', { key, cert });
```

Coordinate ticket-key rotation across workers if session resumption must survive rolling restarts.

## PROXY protocol deployment

Enable PROXY protocol only on a private listener reached through a trusted load balancer. Configure either optional or required mode:

```js
new HybridServer(io, httpHandler, null, {
  profile: 'enterprise',
  proxyProtocol: {
    required: true,
    allowV1: true,
    allowV2: true,
    maxHeaderBytes: 512,
  },
});
```

Apply network controls so clients cannot bypass the trusted proxy.

## Cluster operations

Node IPC is appropriate for workers on one host. RawNode Redis Pub/Sub is appropriate for transient multi-host fan-out. RawNode Redis Streams is appropriate for durable at-least-once work.

Monitor transport state, publication failures, rejected envelope bytes, dedupe pressure, expired messages, retry count, and dead-letter growth.

Do not share an unnamespaced channel or stream between unrelated applications.

## Client operations

Client health distinguishes connected, reconnecting, and unhealthy states. Offline queue admission is finite. Do not remove its byte limit; decide whether a message may be queued while disconnected.

```js
await client.notify('telemetry:sample', payload, { offline: false });
```

Use `offline: false` for data that is stale immediately and should fail fast.

## Process managers and rolling restarts

RawNode TCP needs no process-manager dependency. A supervisor should:

1. Start the new worker.
2. Wait for `health().ok` and a listening address.
3. Stop sending new connections to the old worker.
4. Trigger graceful close.
5. Enforce an external kill deadline longer than the server drain deadline.

## Diagnostics

```text
rawnode-tcp doctor --json
rawnode-tcp protocol --json
rawnode-tcp probe 127.0.0.1 7070 --json
```

Diagnostic output is redacted. Avoid adding raw payloads to custom log hooks.

## Deployment qualification

Before production rollout, run the included suite plus:

- Real kernel socket-limit tests
- Actual load balancer and PROXY behavior
- Production TLS chain and mTLS verification
- Multi-worker rolling restart
- Real RawNode Redis Pub/Sub and Streams failover
- Network delay, reset, packet fragmentation, and slow-reader tests
- Long-duration RSS and event-loop delay soak tests
