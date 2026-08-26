# RawNode Session Enterprise Upgrade — Implementation Report

## Scope

This package is a compatibility-preserving replacement for the uploaded RawNode Session bundle. It keeps every captured V1 export, constructor shape, middleware signature, direct session-property pattern, and legacy token/record reader while upgrading the runtime underneath those contracts.

The package can be copied into a RawNode framework as an overlay or installed independently as `@rawnode/session`. It uses only primitive Node.js modules and injected RawNode services.

## Correctness repairs

The upgrade repairs the highest-risk lifecycle and concurrency issues rather than hiding them behind configuration:

- framework API installation no longer marks every request dirty;
- an unchanged session with `resave: false` performs zero writes and zero version increments;
- CSRF-only sessions persist when configured to do so;
- stateless flash consumption is represented in the next cookie;
- request-aware cookie prefixing uses one canonical identity for both reads and writes;
- serializer byte limits apply to the actual store/cookie persistence path;
- commit failures remain retryable when delivery is known and are marked ambiguous when it is not;
- mutations made while storage I/O is pending are committed in a bounded later pass;
- regeneration persists the replacement before revoking the old session;
- tenant invalidation has a complete publisher path;
- security-sensitive stateful responses persist before `finish`, and failed required commits do not issue a new cookie;
- new stateful IDs and stateless mutations are rejected after the cookie/header boundary;
- application data may safely use keys such as `get`, `set`, `id`, and `version`.

## Architecture delivered

### Configuration and profiles

`SessionConfiguration` normalizes legacy options, validates enums and ranges, applies immutable profiles, and freezes configuration branches. Profiles include `compat`, `enterprise`, `production`, `strict`, `stateless`, and `test`.

### Request context and fluent API

The middleware exposes the original direct-property behavior plus collection operations, typed accessors, bags, flash/old-input/error bags, scoped CSRF, expirations, locks, transactions, atomic helpers, and lifecycle hooks. `SessionContextStorage` and the `Session` facade use `AsyncLocalStorage`, preserving request context across asynchronous boundaries without global request state.

### Commit lifecycle

`SessionCommitCoordinator` owns header finalization, durable commits, repeatable commit passes, security-sensitive before-finish persistence, late-mutation policy, and exact hook boundaries. `SessionCommitQueue` bounds in-flight work, queued work, and queued bytes and supports graceful drain.

### Tokens, cookies, and records

- V3 AES-256-GCM envelopes authenticate purpose, audience, issued time, expiry, namespace, and request-aware cookie identity.
- V1 and V2 token readers remain enabled.
- Cookie parsing is bounded and supports aliases, duplicate policy, automatic prefixes, and migration cleanup.
- V3 records separate application data from internal flash, CSRF, expiry, and reserved-key state while retaining legacy inline readers.

### Stores and concurrency

- `MemoryStore` provides process-atomic CAS/rotation with bounded memory and pruning.
- `NativeStore` integrates injected RawNode Cache capabilities.
- `RedisStore` performs CAS and rotation in one Lua operation.
- `MongoStore` uses conditional versioned writes.
- `EncryptedStore` preserves wrapped-store capabilities and never silently downgrades an atomic request.
- `SessionStoreManager` supports named stores, custom drivers, ownership transfer, and immutable capability inspection.

### Distributed operation

The package includes memory, Redis, and Mongo registries; user/tenant revocation epochs; authenticated Pub/Sub invalidation; optional Redis Stream replay and dead-lettering; deduplication; replay-window validation; namespace isolation; and ownership-safe shutdown.

### Security and observability

The serializer bounds depth, nodes, keys, arrays, values, total bytes, and work units. CSRF supports intent-scoped masked tokens, Origin checks, Fetch Metadata checks, trusted origins, and safe production defaults. Metrics, health, diagnostics, Prometheus text, and a bounded redacted flight recorder are included.

### Developer experience

The package adds:

- `Session` facade and explicit context helpers;
- `app.session()`, `app.sessions()`, `app.sessionStore()`, and `app.sessionHealth()`;
- `request.sessionId` while preserving `request.sessionID`;
- response helpers such as `with()`, `withInput()`, and `withErrors()`;
- seven console commands for doctor, stats, store probe, prune, revoke, key policy, and benchmarks;
- first-party declaration files;
- fake clock/session/store utilities, a request harness, recorder, fault injection, and reusable store-contract suite;
- additive migrations, architecture/security/operations/upgrade documentation, configuration reference, and production checklist.

## Compatibility strategy

- `compat` remains the default profile.
- Existing imports remain valid.
- Existing tokens and records remain readable.
- Existing cookies can migrate through aliases and dual-name reads.
- Existing direct property access remains valid.
- Foundation re-exports the exact canonical provider class to prevent provider drift.
- A captured V1 manifest and behavioral probes protect the original public surface.

## Canonical provider v3.1

The Foundation and standalone provider paths now resolve the same implementation. The provider activates the complete Session v3 service graph, preserves V1 bindings and helpers, validates deployment topology before boot, resolves existing Cache/RawMongo/Redis services, starts authenticated and optionally durable invalidation, registers health/readiness/diagnostics and seven commands, and drains owned wrappers without closing injected infrastructure.

The configuration loader no longer overlays a module-evaluated compat snapshot onto production/strict input. This prevents `token.writeVersion=2` and other compatibility choices from weakening stronger profiles. The provider suite explicitly verifies production v3 normalization, placeholder-secret rejection, Redis ownership, and Mongo store/registry/revocation topology.

The supplied Mama Africa VIP environment was audited separately. RawMongo is the available durable backend and Redis is currently disabled, so the included development and production Mongo profiles are the direct migration path. Real-looking secrets from the supplied environment are never copied into generated artifacts.

## Validation gates

The release tooling validates syntax and relative imports, package exports, canonical provider identity, V1 compatibility, zero runtime dependencies, behavior, strict declarations, a clean installed-package consumer, and bounded benchmarks. `VALIDATION.json` records the exact environment and results for the packaged build.

Redis and RawMongo semantics are covered by deterministic API-compatible adapters. No claim is made that this build contacted a live Redis server or live RawMongo deployment; live infrastructure probes remain deployment gates for the target environment.
