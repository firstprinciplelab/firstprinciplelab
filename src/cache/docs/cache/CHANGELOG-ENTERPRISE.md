# RawNode Cache Enterprise Changelog

## Added

- Canonical single cache engine implementation.
- Compatibility, enterprise, production, and strict profiles.
- Deep immutable configuration normalization and redaction.
- Structured cache error hierarchy.
- Versioned codec registry and L2 envelope.
- Optional worker-thread encoding and decoding.
- Optional AES-256-GCM L2 encryption with rotation.
- Ordered, byte-bounded, coalescing Redis write buffer.
- Closed/open/half-open Redis circuit behavior.
- Bounded in-flight producer registry with cancellation and anti-resurrection generations.
- Store and namespace epochs.
- Versioned bounded invalidation messages and optional Redis Streams replay journal.
- Renewable Redis/local cache leases and fencing tokens.
- AsyncLocalStorage cache context.
- Memory-pressure trimming and cooperative explicit pruning.
- Bounded flight recorder, health, metrics, diagnostics, and Prometheus output.
- Expanded immutable fluent repository methods.
- Binary-safe production HTTP cache integration.
- RawMongo and view cache integration upgrades.
- Sixteen cache console commands.
- First-party FakeClock, MemoryRedis, FaultInjector, CacheRecorder, and CacheHarness.
- Framework provider graph and first-party declarations.

## Corrected

- Nested configuration defaults can no longer be erased by shallow merges.
- The first Redis-backed tag flush advances the generation correctly.
- LFU minimum-frequency state remains valid after removals and updates.
- Old Redis entries cannot rehydrate after store or namespace clears.
- Older queued writes cannot overtake newer accepted mutations.
- Unsupported cyclic values are not silently converted to lossy strings.
- Getters are not executed while generating deterministic cache keys.
- Long-running producers cannot repopulate invalidated entries.
- Detached stale refresh failures are isolated and recorded.
- HTTP cache persistence does not delay the original response.
- Binary bodies, HEAD, 304, `Vary`, cookie, authorization, and private-response behavior are handled safely.
- CacheManager shutdown drains tracked background work before closing stores.

## Preserved

- Existing V1 exports and own-prototype methods.
- Synchronous L1 `get`, `set`, `del`, counter, TTL, and bulk behavior.
- Optional Redis support.
- LRU/LFU policy names.
- Heap/timing-wheel TTL model.
- Legacy cache value and envelope decoding.
- Existing repository/facade/provider integration entry points.
