# Changelog

## 2.0.0

- Rebuilt the module as an ESM-first, instance-safe synthetic-data engine.
- Added secure, deterministic, hybrid, and sequence random modes.
- Added stable deterministic clocks, random snapshots, forks, scopes, and replay.
- Added versioned locales, fallback chains, dataset overlays, and tenant-aware resolution.
- Added fluent schemas, JSON Schema inference, safe pattern generation, compiled dependencies, computed fields, nested validation, async generation, transforms, refinements, and unique fields.
- Added Laravel-style factories, states, sequences, relationships, lifecycle callbacks, persistence adapters, factory streams, and bounded chunked seeding.
- Added RawMongo-compatible persistence and in-memory test persistence.
- Added lazy streams, bounded generation slices, backpressure, abort support, and JSONL/JSON/CSV exporters.
- Added built-in coherent scenarios and domain packs.
- Added bounded LRU/TTL cache, seed/locale/tenant-aware two-level memoization, exact uniqueness, distributed cache/Redis adapters, and approximate Bloom uniqueness.
- Added metrics, Prometheus output, globally bounded event history, diagnostics, service provider, facade, RawNode command bindings, CLI, examples, migration guide, and JSDoc/TypeScript declarations.
- Removed singleton-only internals, import-time profile generation, unbounded histories, placeholder tests, and unrelated HTTP/filesystem behavior from the core.
