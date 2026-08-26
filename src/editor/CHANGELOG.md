# Changelog

## 2.0.0 — 2026-07-14

### Enterprise kernel

- Preserved the RawNode Editor v1 public surface while moving mutations behind an authoritative unit-of-work kernel.
- Added scoped compare-and-swap commits, exactly-once operation identity, operation leases, stale-worker takeover, recent-operation recovery, idempotent revisions, and durable outbox finalization.
- Added tenant/workspace isolation to documents, operations, revisions, cache keys, outbox records, HTTP context, and realtime rooms.

### Security and protocol

- Added trusted server actor context, transport-independent policy authorization, bounded rate limiting, structured errors, bounded JSON streaming, strict route/body identity, ETags, and `If-Match` handling.
- Added versioned protocol envelopes and rich operation support while retaining all six v1 operation names and payload semantics.
- Added hardened URL normalization, trusted-HTML capability objects, metadata prototype-pollution filtering, duplicate block detection, and configurable document/block/text limits.

### Schema and rendering

- Added schema versions, deterministic migrations, first-class mark registration, unknown-block preservation, renderer output limits, block caching, streaming HTML, plain-text, Markdown, and JSON rendering.

### Realtime and browser

- Added authenticated scoped membership, presence, cursor throttling, replay, version-gap recovery, queue backpressure, acknowledgements, reconnect support, and complete listener teardown.
- Replaced full editing-tree rerenders with keyed block patching and selection/IME preservation.
- Added committed-versus-optimistic state, bounded offline persistence, coalescing, deterministic rebase, undo/redo, rich-leaf preservation, paste sanitation, accessible status announcements, and fluent command chains.

### Operations and DX

- Added production/compatibility/collaborative/readonly/testing profiles, first-party declarations, testing repositories and transports, generators, doctor/inspect/history/restore/export/import/migrate/compact/prune commands, a reversible enterprise migration, and a backup-aware installer.
- Added a zero-dependency benchmark and release validation suite.
