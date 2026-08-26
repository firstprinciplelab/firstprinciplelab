# RawNode Session Architecture

## Request path

```text
RawNode HTTP request
        │
        ▼
createSessionMiddleware
        │
        ├─ secure-request and trusted-proxy evaluation
        ├─ bounded cookie parsing and canonical identity resolution
        ▼
SessionManager.getSession
        │
        ├─ v3 token validation
        ├─ v1/v2 compatibility reader
        ├─ purpose / audience / namespace / cookie binding
        ├─ cryptographic expiry
        ├─ stateful store read or stateless payload decode
        ├─ legacy record normalization
        └─ user and tenant revocation epoch check
        ▼
Session proxy + mutation journal
        │
        ├─ direct property compatibility
        ├─ collision-safe fluent API
        ├─ flash / CSRF / expirations / reserved-key sidecar
        └─ revisioned changed paths and semantic operations
        ▼
Application middleware and controller
        │
        ▼
SessionCommitCoordinator
        │
        ├─ cookie header deadline
        ├─ repeatable commit state machine
        ├─ bounded serializer.prepare()
        ├─ atomic CAS / merge / last-write-wins policy
        ├─ registry update
        ├─ invalidation publication
        ├─ hook dispatch
        └─ queue admission, deadlines, metrics, diagnostics
```

## Core boundaries

### SessionConfiguration

Configuration is normalized once, validated, recursively frozen, and exposed through immutable snapshots. Compatibility profiles own defaults; individual options remain additive overrides.

### SessionManager

The manager owns protocol and persistence orchestration, not request ergonomics. It is responsible for token codecs, store selection, record normalization, conflict policy, revocation, registry updates, invalidation, graceful drain, and resource ownership.

### Request-local context and facade

`SessionContextStorage` uses Node.js `AsyncLocalStorage` to bind the active session, request, response, manager, and coordinator to the asynchronous request chain. The `Session` facade resolves this context first and only then consults the framework request binding. This prevents cross-request state leakage while preserving Laravel-like static ergonomics.

### Session middleware

The middleware owns request-scoped state. It attaches a proxy, exposes the fluent API, consumes flash data, installs response hooks, and delegates persistence to the coordinator.

### Mutation journal

`createMutationTracker()` records a monotonically increasing revision, changed and deleted paths, and semantic operations. Installing framework methods runs untracked, so API setup cannot make an unchanged session dirty.

### Commit coordinator

A coordinator is attached once per request. It distinguishes cookie finalization from store persistence and tracks:

```text
idle → committing → committed
             │
             ├─ mutation during I/O → another bounded pass
             ├─ conflict → reject or three-way merge
             └─ failure → retryable, ambiguous, or terminal result
```

A public `commit()` invocation runs hooks once, even when internal persistence needs more than one pass.

### Commit queue

The queue limits in-flight operations, pending operations, and pending bytes. Essential writes can be rejected explicitly under overload. Nonessential touches can be dropped according to policy. Shutdown drains admitted work within a deadline.

### Cookie resolver

The resolver computes a canonical identity for each request. It supports aliases during migration, request-aware `__Host-` / `__Secure-` prefixes, duplicate-cookie policies, parser byte and pair limits, and clearing of retired aliases.

### Token codec

Version 3 authenticates:

```text
version
purpose
key id
issued at
expires at
audience
namespace
cookie identity
payload
```

Stateful session-ID tokens, stateless data tokens, encrypted store records, and invalidation messages use distinct purposes. Existing v1/v2 token readers remain available.

### Record codec

Version 3 records separate user data from internal state. The compatibility reader also accepts original records where flash and CSRF data were stored inline.

### Stores

Every store advertises immutable capabilities. Conflict policies are validated against those capabilities in fail-fast profiles.

| Adapter | Atomic CAS | Atomic rotate | Shared | Durable |
|---|---:|---:|---:|---:|
| Memory | yes, process-scoped | yes | no | no |
| Native Cache | delegated | delegated when available | driver-dependent | driver-dependent |
| Redis | Lua | Lua | yes | yes |
| Mongo | conditional write | conditional write | yes | yes |
| EncryptedStore | mirrors wrapped store | mirrors wrapped store | mirrors | mirrors |

### Registry versus revocation

The registry answers operational questions such as “which devices are active?” Revocation epochs answer security questions such as “is this session older than the latest user logout?” They are intentionally separate.

### Invalidation

The invalidation bus authenticates and bounds messages, suppresses self-echoes, rejects replay-window violations, and deduplicates envelope IDs. A durable Redis Stream transport can replay messages that Pub/Sub could not deliver.

### Observability

Metrics, health, diagnostics, and the flight recorder are independent services. Labels and histories are bounded. Raw session IDs and session payloads are not emitted by default.

## Resource ownership

Every external adapter receives an `owned` decision. Closing a manager may close a client only when the session module constructed or explicitly owns it. Shared application Redis, cache, and database clients are detached but not terminated.

## Non-blocking model

- no synchronous filesystem access occurs in request paths;
- Redis and Mongo operations are awaited;
- cryptographic primitives use Node core;
- queue and map growth are bounded;
- expiration scans are time- and item-budgeted;
- store operations accept deadlines and signals where the adapter can honor them;
- shutdown drains admitted operations without accepting unbounded new work;
- synchronous CPU work is strictly byte-, node-, depth-, and work-unit-bounded; no synchronous filesystem or network I/O exists in request paths.
