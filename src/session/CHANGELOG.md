# Changelog

## 3.1.0 — Canonical enterprise provider

### Composition and compatibility

- Replaced the duplicate Foundation provider with a thin re-export of the canonical Session integration.
- Preserved `SessionStoreManager`, every legacy binding/alias, callable `session.health()`, application helpers, middleware aliases, View helpers, and console commands.
- Added idempotent registration, promise-coalesced boot/teardown, structured provider state, and bounded shutdown reporting.

### Configuration and policy

- Made `SessionConfiguration` the only policy normalizer and removed compat-default bleed-through into production/strict profiles.
- Added key-ring environment loading, provider lifecycle policy, canonical Cache/Mongo/Redis bindings, persistent registry/revocation selection, durable invalidation settings, health thresholds, and ownership controls.
- Retained `SESSION_DOMAIN`, `SESSION_SECURE`, and `SESSION_TTL_SECONDS` as compatibility aliases.
- Added fail-fast checks for placeholder secrets, insecure production cookies, token versions below v3, non-durable stores, local-only distributed services, missing CAS, and binding collisions.

### Framework integration

- Integrated `cache.store.sessions`, `database`, `redis.publisher`, `redis.subscriber`, and dedicated/duplicated Redis Stream clients without taking ownership of shared infrastructure.
- Added complete bindings for health, readiness, liveness, diagnostics, Prometheus output, capabilities, secret diagnostics, provider state, and boot reports.
- Added request-safe facade/current-session bindings, read-only middleware, CSRF no-op mode, View directive deduplication, Console registry synchronization, and application helper restoration.

### Validation and operations

- Added provider contract tests for legacy behavior, production secret policy, Redis invalidation ownership, Mongo durability, registry/revocation, and production v3 profile enforcement.
- Added reviewed development, production Mongo, and production Redis environment profiles plus a SessionServiceProvider upgrade guide and environment audit.

## 3.0.0 — Enterprise upgrade

### Compatibility

- Preserved the original default export, public exports, constructor signatures, and core prototype methods.
- Preserved direct-property request-session access.
- Preserved v1/v2 token readers and legacy inline flash/CSRF records.
- Kept `compat` as the default profile.
- Consolidated standalone and Foundation provider paths onto one canonical class.

### Correctness

- Stopped middleware API installation from marking sessions dirty.
- Corrected CSRF-only empty-session handling.
- Persisted stateless flash consumption.
- Replaced one-shot commit state with a revision-aware coordinator.
- Added repeated bounded commit passes for mutations made during storage I/O.
- Added exact-once commit, conflict, error, and destroy hook boundaries.
- Corrected cookie prefix read/write identity.
- Corrected missing-key detection for `has()`.
- Added tenant-wide invalidation publication.
- Applied total byte limits to the actual persistence path.

### Concurrency and storage

- Added atomic process-local MemoryStore CAS and rotation.
- Added Redis Lua CAS and rotation.
- Added Mongo conditional CAS and rotation.
- Added store capability descriptors and fail-fast guarantee checks.
- Prevented EncryptedStore from silently downgrading atomic operations.
- Added named stores and custom store factories.
- Added bounded memory admission, byte accounting, LRU eviction, and budgeted pruning.

### Security

- Added version 3 purpose- and audience-bound encrypted tokens.
- Added authenticated token issue time and expiry.
- Added request-aware cookie resolver, aliases, duplicate policy, and parser bounds.
- Added masked CSRF, origin validation, and Fetch Metadata policy.
- Added bounded serializer graph, array, key, value, and work limits.
- Added user and tenant revocation epochs.
- Added authenticated, namespaced, replay-bounded invalidation envelopes.
- Added safe regeneration ordering and redacted diagnostics.

### Distributed operation

- Added Redis and Mongo session registries.
- Added memory, Redis, and Mongo revocation epoch stores.
- Added Redis Streams durable invalidation transport.
- Added commit queue backpressure and graceful drain.
- Added explicit external-resource ownership.

### Developer experience

- Added an `AsyncLocalStorage`-backed `Session` facade with request-safe context propagation and explicit standalone context helpers.
- Added fluent response flash/input/error helpers and the `request.sessionId` alias without removing `request.sessionID`.
- Added package subpaths for `@rawnode/session/facade` and `@rawnode/session/context`.
- Added collision-safe fluent session methods, bags, expirations, locking, transactions, atomic helpers, and lifecycle hooks.
- Added `SessionConfiguration` profiles.
- Added health, diagnostics, flight recorder, metrics, and Prometheus output.
- Added seven console commands and a standalone CLI.
- Added first-party declarations.
- Added fake sessions, fake clock, request harness, recorder, fault store, and store contract suite.
- Added compatibility, security, lifecycle, distributed, provider, and type tests.
