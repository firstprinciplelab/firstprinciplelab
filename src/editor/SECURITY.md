# Security Model

RawNode Editor treats all client document, operation, cursor, presence, URL, metadata, and rendering input as untrusted.

## Trust boundaries

- Actor, tenant, workspace, request, trace, and transport identity come from server context. A client payload cannot replace them.
- Authorization is evaluated through one policy surface across HTTP, WebSocket, console, and internal calls.
- Writes are validated against the authoritative persisted version. Cache state is never used to approve a mutation.
- Operation IDs are scoped by tenant, workspace, and document. Reusing an ID with a different payload fails closed.

## Input and output controls

- HTTP bodies, operations, documents, blocks, text, code, URLs, metadata, batches, histories, replays, render output, realtime packets, and queues have configurable hard limits.
- URL values are repeatedly decoded, stripped of control characters, normalized, and checked against protocol allowlists.
- Raw HTML requires an explicit `TrustedEditorHtml` capability; ordinary strings remain escaped.
- Nested metadata strips `__proto__`, `prototype`, and `constructor` keys and enforces depth/key/byte bounds.
- Unknown blocks are preserved as opaque safe data and rendered through a safe placeholder until their extension is available.

## Persistence and recovery

- Compare-and-swap prevents lost updates.
- Unique scoped operation identities provide exactly-once semantics.
- Leases allow recovery from a worker that stops after reservation.
- A bounded recent-operation window repairs a stop after document CAS but before history/outbox completion.
- Revision and outbox finalization are idempotent.

## Deployment responsibilities

Production deployments must bind an application policy or RawNode access gate, enable authentication, configure tenant context where applicable, run the enterprise indexes, keep secrets outside source control, use TLS, enforce trusted proxy settings, and validate RawMongo/Redis behavior in the actual topology.

Report suspected vulnerabilities privately to the RawNode maintainers rather than opening a public issue containing exploit details or sensitive deployment data.
