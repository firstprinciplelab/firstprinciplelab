# RawNode Cache Enterprise Upgrade

## Compatibility first

The canonical implementation is now `src/cache/RawNodeCache.js`, with `src/cache/index.js` acting as the public export surface. The primitive synchronous L1 API remains available, Redis remains optional, legacy marker/envelope decoding remains supported, and the existing repository, provider, facade, commands, integrations, events, and cache configuration names remain present.

## Major runtime components

### `RawNodeCache`

The primitive engine owns L1 storage, TTL scheduling, L2 reads/writes, codecs, encryption, in-flight producers, metrics, health, flight recording, and lifecycle. Compatibility mode keeps the ordinary memory-only get/set path allocation-minimized.

### `CacheManager`

The manager owns named stores, immutable repositories, AsyncLocalStorage context, tag sets, store/namespace epochs, distributed invalidation, warmers, background work, framework commands, and graceful coordinated shutdown.

### `CacheRepository`

The repository composes store, tenant, namespace, tag, epoch, TTL, stale window, jitter, codec, consistency, failure policy, cancellation, and L1/L2 policy into deterministic physical keys and operations.

### TTL subsystem

The timing wheel remains the high-churn TTL path and the min-heap remains the long-horizon fallback. Scheduling now uses the injected clock, bounded catch-up, coalesced due work, explicit wheel-to-heap transfer, budgeted expiration, and cooperative compaction.

### Redis L2 subsystem

`L2WriteBuffer` serializes write-behind work, bounds item and byte queues, coalesces superseded per-key mutations, preserves final ordering, retries classified failures, and implements closed/open/half-open circuit behavior. Caller-owned Redis clients are not closed by the cache.

### Serialization and encryption

`CacheCodecRegistry` and `CacheEnvelope` provide versioned encoding with fresh and stale deadlines, codec metadata, payload bounds, optional checksum verification, and legacy decoding. `CacheEncryption` adds optional AES-256-GCM protection, authenticated context, key rotation, plaintext migration, and read repair using Node core cryptography.

### Coherence

`CacheTagSet` provides scan-free generational tags. `CacheEpochSet` applies the same model to stores and namespaces, preventing old Redis values from becoming reachable after a logical clear. `RedisCacheInvalidationBus` provides bounded versioned Pub/Sub delivery, while `RedisCacheInvalidationJournal` optionally provides durable replay.

### Stampede protection

`InFlightRegistry` bounds concurrent producers and waiters, propagates deadlines and abort signals, supports stale-if-error, and records key generations so an invalidated producer cannot repopulate removed data.

### Integrations

- HTTP response cache: binary-safe, size-bounded, privacy-aware, conditional-request aware, and non-blocking for write-behind persistence.
- RawMongo: positive and missing-record caching, deterministic query identity, model/record/query tags, and invalidation hooks.
- Views: fragment helpers and structural directives with tenant, locale, theme, and source/compiler fingerprinting.
- Foundation: provider bindings, facade access, health, metrics, test utilities, named stores, and 16 console commands.

## Profiles

- `compat`: preserves current application defaults and the lowest-overhead L1 path.
- `enterprise`: enables stronger bounded defaults while remaining operationally tolerant.
- `production`: enables integrity-oriented and read-your-writes defaults.
- `strict`: rejects invalid/unsafe configuration and uses stronger distributed behavior.

Use compatibility mode for the first merge validation, then opt into stronger profiles after application-specific tests pass.
