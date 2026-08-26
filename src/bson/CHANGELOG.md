# Changelog

## 2.0.0 — 2026-07-16

### Added

- Compatibility, strict, production, RawMongo, and web runtime profiles.
- Iterative encoder, decoder, and size calculator with explicit traversal frames.
- Reentrant-safe private fast buffer and independent arena leases.
- Direct-target, leased, async, fluent, view, stream, sequence, and worker APIs.
- Lazy document and array views with explicit ownership.
- Structured enterprise errors and configurable security policies.
- Bounded byte arenas, stream buffering, worker queues, and work budgets.
- Metrics, Prometheus output, diagnostics, health checks, and RawNode Console commands.
- Segmented RawMongo OP_MSG codec, CRC-32C, server-limit negotiation, and write batching.
- Dual CommonJS/ESM exports and first-party TypeScript declarations.
- Immutable v1 compatibility subpath and differential compatibility tooling.
- Installed-package consumer validation, source checks, manifest generation, and zero-dependency enforcement.

### Changed

- Exact `Long` string parsing now uses native `BigInt` internally for correct 64-bit boundaries.
- Deep documents fall back from the compatibility fast path to iterative traversal rather than failing with call-stack exhaustion.
- EJSON and on-demand subpaths expose both namespace objects and top-level functions.

### Preserved

- Original root API and defaults.
- BSON wire representation and public wrapper types.
- `serializeWithBufferAndIndex()` last-index return contract.
