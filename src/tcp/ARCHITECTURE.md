# RawNode TCP Architecture

## Design goals

RawNode TCP is designed around five non-negotiable properties:

1. Direct primitive Node.js transport control.
2. Bounded memory and concurrency at every asynchronous boundary.
3. Backward-compatible V1/V2 behavior and public APIs.
4. Additive enterprise features negotiated or explicitly enabled.
5. Deterministic lifecycle ownership with no hidden resources.

## Layering

```text
node:net / node:tls / accepted Duplex
        │
        ▼
server lifecycle and admission
        │
        ▼
connection context and request scope
        │
        ▼
frame parser and protocol negotiation
        │
        ▼
bounded ingress controller
        │
        ▼
decode → decompress → validate → middleware
        │
        ▼
SocketSkin event handler or ExpressSkin route
        │
        ▼
encode → compress → frame
        │
        ▼
bounded WriteQueue → socket backpressure
```

The transport core does not import application controllers, models, Redis, authentication implementations, or the RawNode container. Integration modules inject those concerns.

## Core transport

`BaseRawNodeServer` owns state transitions, listener creation, admission, connection registration, timeouts, byte accounting, health, pressure, draining, and teardown. `RawNodeServer` supplies `node:net`; `SecureRawNodeServer` supplies `node:tls`.

`HybridServer` classifies a bounded first prefix and hands the complete buffered data to HTTP, TLS, or RawNode TCP. `SecureHybridServer` performs the same classification after TLS decryption. The original first packet is never truncated.

`DuplexStreamAdapter` applies the same skin contract to a stream accepted elsewhere. It is intentionally separate from the native listener so the direct `node:net` fast path remains unchanged.

## Connection lifecycle

```text
created → ready → listening → draining → closed
                       └──────────────→ failed
```

Admission occurs while the socket is paused. It can enforce global connections, per-IP connections, per-IP accept rates, custom asynchronous policy, PROXY identity, and admission deadlines. Connection scopes are aborted when the socket closes.

Shutdown is idempotent:

1. Stop accepting new work.
2. Notify negotiated peers that the server is draining.
3. Wait for accepted handlers, ingress queues, and writes.
4. Abort remaining connection scopes at the deadline.
5. Destroy remaining sockets.
6. Close skins, workers, timers, adapters, and observability resources.

## Framing and protocol versions

V1 and V2 are retained as compatibility protocols. V2 uses:

```text
[UInt32BE payload length][UInt8 frame type][payload]
```

V3 is additive and negotiated. It provides frame flags, explicit codec/compression identity, stream and correlation identifiers, cancellation, deadlines, and checksums. A V3 peer does not send V3 frames until both sides advertise compatible capabilities.

`FrameParser` supports fragmented packets, sticky packets, bounded buffering, legacy detection, and a zero-copy path when a complete frame is uniquely available.

## Compression

Compression is never inferred from payload contents. Negotiated typed compression marks compressed JSON with its own frame type. Small messages may remain uncompressed safely after negotiation.

Legacy compression mode remains available for peers that understand the historical handshake but not typed frames. Decompression enforces input bytes, output bytes, ratio, grace bytes, concurrency, backlog, timeout, and cancellation.

## Flow control

`IngressController` owns inbound frame admission. It tracks bytes, items, active handlers, and queue age. It pauses the underlying stream at the high-water mark and resumes below the low-water mark.

`WriteQueue` owns outbound admission. It tracks application-buffered bytes, queued items, and the socket's `writableLength`. Writes can be awaited, canceled, drained, or rejected before admission. The queue uses a bounded ring rather than repeated `Array.shift()` operations.

A shared `MemoryBudget` can cap aggregate buffered data across all connections.

## Runtime and scopes

`RequestScope` provides hierarchical connection and message bindings. `AsyncContext` propagates connection ID, message ID, tenant, principal, event or route, deadline, and cancellation without passing them through every application method.

`MiddlewarePipeline` supports functions, classes, instances, and container aliases. It awaits all promise-returning middleware and rejects multiple `next()` calls.

`MessageDispatcher`, `HookBus`, and `PluginManager` provide bounded extension points outside the parser and write hot paths.

## Socket skin

`SocketSkin` provides events, ACKs, rooms, namespaces, middleware, schemas, policies, heartbeats, presence, distributed broadcasts, and observability.

Every socket owns:

- A bounded parser and ingress controller
- A bounded `WriteQueue`
- A bounded acknowledgement manager
- Connection context and data store
- Room membership limits
- Optional heartbeat state

Handlers default to serial order. Parallel mode is explicit and has a concurrency limit.

## Express/RPC skin

`ExpressSkin` compiles a radix route collection with static, constrained parameter, and catch-all branches. It supports route groups, names, reverse generation, global and route middleware, 404 handlers, error boundaries, correlated responses, and streaming.

Files and streams are emitted as a start envelope, bounded stream frames, and an end envelope. Source reads advance only when the outbound queue admits the prior chunk.

## Clients

`TcpClient` preserves the original eager `socket`, `writer`, and `parser` fields. It adds explicit state, ordered output, reconnect policy, bounded offline admission, negotiated compression, Promise ACKs, heartbeat, cancellation, health, pressure, ref/unref, and async disposal.

`SecureTcpClient` adds TLS. `RpcClient` adds correlated request/response tickets with deadline and cancellation cleanup.

## Distribution

`ClusterManager` coordinates one or more injected transports. Node IPC is lazy and namespaced. Redis Pub/Sub provides transient fan-out. Redis Streams provides durable at-least-once work with acknowledgement, retry accounting, expiry, and dead-letter handling.

Distributed presence stores expiring membership and filters stale records. Cluster envelopes are versioned and bounded.

## Observability

`MetricsRegistry` provides counters, gauges, bounded labels, and cumulative histogram export. `TcpHealth` and `TcpDiagnostics` expose state without raw payloads. `TcpFlightRecorder` is a bounded chronological ring for safe lifecycle and protocol metadata.

Observability is designed not to create unbounded cardinality from event names, room names, tenants, connection IDs, or errors.

## Framework integration

`TcpManager` owns named servers and clients. `TcpServiceProvider` binds the manager, default skin, router, factories, helpers, facade, event bridge, and console commands. TLS files are loaded asynchronously during preparation, never synchronously in a request path.
