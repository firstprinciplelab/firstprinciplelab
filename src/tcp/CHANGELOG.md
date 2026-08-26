# Changelog

## 2.0.0-enterprise.0

### Compatibility

- Preserved all original root exports and client constructor behavior.
- Retained V1/V2 framing, event envelopes, callback ACKs, rooms, RPC routes, cluster IPC, and TLS APIs.
- Added `compat` and `enterprise` configuration profiles.

### Correctness

- Fixed secure-server initialization order.
- Added explicit typed compressed frames and safe legacy compression fallback.
- Prevented worker transfer from detaching sibling frame buffers.
- Awaited Express middleware and route execution.
- Corrected file 404 and backpressure-aware streaming behavior.
- Corrected output byte accounting and room gauges.
- Preserved complete hybrid first packets across protocol classification.
- Enforced authentication deadlines and single-shot heartbeat timeout.

### Flow control

- Added bounded ingress, outbound, offline, worker, compression, ACK, room, cluster, metric, and global memory budgets.
- Added high/low-water socket pausing and cancellation-aware queue removal.
- Added socket `writableLength` accounting and deterministic drain operations.

### Protocol

- Added negotiated V3 framing, flags, codecs, streams, cancellation, deadlines, correlation, and checksums.
- Added codec and compression registries.
- Hardened the historical four-byte client parser.

### Security

- Added handshake authentication, authorization, room policy, rate limiting, TLS policy, redaction, and bounded schema compilation.
- Added validated PROXY protocol v1/v2 parsing.
- Added SNI contexts, mTLS, certificate diagnostics, context rotation, ticket-key hooks, and bounded TLS session caching.

### Runtime and DX

- Added connection/message scopes, async context, middleware pipeline, hooks, and plugins.
- Added namespaces, fluent broadcasts, Promise ACKs, reconnect, heartbeat, secure client, and RPC client.
- Added named `TcpManager`, service provider, facade, application helpers, event bridge, and console commands.
- Added `DuplexStreamAdapter` for listener handoff and edge-compatible streams.

### Distribution and observability

- Added namespaced IPC, RawNode Redis Pub/Sub and Streams transports, distributed presence, envelope expiry, deduplication, retries, and dead-letter support.
- Added bounded metrics, Prometheus formatting, health, diagnostics, and flight recording.

### Quality

- Added first-party ESM declarations, deterministic tests, frame fuzzing, fake sockets/clocks, fault injection, source/import/export/hot-path checks, CLI doctor, and loopback benchmark.
