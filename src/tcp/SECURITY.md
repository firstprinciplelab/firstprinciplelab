# RawNode TCP Security

## Security model

RawNode TCP treats every network byte, event name, route, room, metric label, cluster envelope, certificate, and proxy identity as untrusted until validated.

Security features are defense-in-depth. Applications must still authenticate principals, authorize operations, validate domain payloads, and configure the deployment network correctly.

## Resource exhaustion protection

Enterprise defaults bound:

- Active and per-IP connections
- New connections per IP and rate-table entries
- Frame bytes and frames parsed per push
- Ingress items and bytes
- Outbound items, bytes, and socket writable bytes
- Global buffered memory
- Event and byte rates
- Pending ACKs and rooms per socket
- Compression input, output, ratio, concurrency, and backlog
- JSON worker jobs and bytes
- Client offline queues
- Cluster message bytes
- Metrics labels and recorder history

Hard overflow defaults to disconnect for ordered protocols. Silent dropping must be explicitly selected and is inappropriate for RPC or durable commands.

## TLS

For production:

- Use TLS 1.2 or newer.
- Keep certificate and key material out of logs and snapshots.
- Verify client certificates when mTLS is required.
- Validate SNI contexts before activation.
- Monitor certificate expiry diagnostics.
- Rotate secure contexts and ticket keys through controlled deployment hooks.
- Set `rejectUnauthorized` deliberately on clients; do not disable verification outside isolated tests.
- Keep the bounded TLS session cache sized by entries, bytes, and TTL.

`SecureHybridServer` classifies application traffic only after TLS has been established and decrypted.

## Authentication and authorization

`HandshakeAuthenticator` enforces a real deadline even if a custom resolver ignores `AbortSignal`. A connection principal can be placed in the connection scope and used by event, route, and room policies.

Authentication answers “who is this connection?” Authorization remains per operation. Long-lived connections should re-evaluate revocable permissions or receive revocation events from the application layer.

## PROXY protocol

PROXY protocol v1/v2 changes the identity used for rate limiting and admission. Enable it only when the immediate upstream is trusted and always emits a valid header.

Do not expose a PROXY-enabled listener directly to arbitrary clients. An attacker able to reach that listener can otherwise claim another source IP.

The parser bounds header bytes, validates address families and ports, supports fragmentation, and can require a header before admission.

## Payload and schema safety

The built-in schema compiler blocks `__proto__`, `prototype`, and `constructor`, and caps depth, key count, array size, string length, and total input. Application validators may be injected, but they must preserve equivalent bounds.

Event names have length and reserved-prefix checks. Route patterns are compiled during boot, and duplicate routes are rejected.

## Compression safety

Typed compression prevents ambiguity between compressed and uncompressed frames. Inflation is bounded by compressed input, output bytes, compression ratio, grace bytes, concurrency, backlog, timeout, and cancellation.

Do not increase `maxInflateBytes` or `maxRatio` without matching ingress and global memory budgets.

## Cluster security

Cluster envelopes carry version, namespace, node ID, message ID, creation time, expiry, tenant metadata, and bounded payloads. Namespaces isolate applications sharing a process or Redis service.

Redis Pub/Sub is transient and at-most-once. Redis Streams is at-least-once. Durable handlers must be idempotent and should use application-level authorization where messages cross trust boundaries.

## Logging and diagnostics

Default diagnostics redact credentials, authorization values, TLS material, secrets, tokens, and raw payloads. Production loggers should record stable error codes and safe metadata rather than frames.

Avoid user-controlled values as unlimited metric labels. The metrics registry caps label count and length and routes overflow into bounded buckets.

## Reporting vulnerabilities

Report security issues privately to the RawNode maintainers. Include the affected version, deployment mode, protocol version, configuration, and a minimal reproduction. Do not publish credentials, certificates, or private payloads in reports.
