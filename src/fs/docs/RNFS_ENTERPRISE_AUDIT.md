# RawNode FS Enterprise Architecture, Audit, and Phase 0–1 Implementation

### 3.0.1 portability erratum

The 3.0.0 case-only compatibility file was removed. Both class names now come from one canonical physical file.

**Authoritative inputs:** `rawnode-src-fs-full-code(8).txt`, `filesystem(5).js`, `rawnode-src-foundation-full-code(45).txt`, and `package(8).json`.

**Implementation status legend:** **Complete** means implemented and covered by the default local test suite; **Partial** means a safe foundation is implemented but the full enterprise feature is not; **Designed** means the contract and rollout are specified but no runtime claim is made; **Rejected** means deliberately excluded because the semantics or complexity are not justified yet.

The selected release is deliberately coherent: it completes **Phase 0 (baseline and canonicalization)** and **Phase 1 (operation correctness)**, plus the immediate P0 data-loss and security fixes required to make those phases safe. It does **not** pretend that persistent resumable multipart, durable transfer checkpoints, quota accounting, a durable event outbox, chunked-encryption rotation, composite mounts, or a full storage-link control plane are already complete.

## 1. Source Audit and Canonical Runtime Map

### Authoritative source resolution

The prompt named `(7)` and `filesystem(4).js`, but newer uploads were present. The audit therefore used `(8)` and `filesystem(5).js`, as required by the “latest uploaded source is the sole source of truth” rule.

| Concern | Pre-upgrade authoritative runtime | Classification | Decision |
|---|---|---|---|
| RNFS engine | `src/fs/RNFS.js` in the latest FS bundle | Canonical module runtime | Retained and replaced in place with the execution-engine implementation. |
| Package entry | `src/fs/index.js` | Canonical standalone entrypoint | Retained; exports expanded additively. |
| Module provider | `src/fs/RNFSServiceProvider.js` | Stale/minimal duplicate | Replaced by the single canonical provider. |
| Foundation provider | `src/foundation/providers/RNFSServiceProvider.js` in Foundation | Active framework provider, richer duplicate | Converted to a thin re-export of the module-owned provider. |
| Foundation alias provider | `src/foundation/providers/FileSystemServiceProvider.js` | Compatibility entrypoint | Converted to a thin re-export. |
| Storage facade | `src/support/Facades/Storage.js` | Framework facade with wrong accessor | Corrected to resolve `storage`, not the raw `fs` engine. |
| Configuration | uploaded `filesystem(5).js` | Latest framework configuration | Preserved and extended additively. |
| Package map | uploaded `package(8).json` | Framework alias/import truth | Used to determine that `#fs` maps to `src/fs/src/fs/index.js` in a framework installation. |
| Driver casing | `HttpReadonlyDriver.js` existed while `drivers/index.js` imported `HttpReadOnlyDriver.js` | Confirmed packaging defect | `HttpReadonlyDriver.js` is the single physical implementation and exports both class names; package aliases preserve both import spellings. |
| Tests | seven inherited files in the FS bundle | Sparse baseline; one file was only a helper | Preserved, repaired, and expanded with first-party conformance, fault, security, lifecycle, RawMongo, CLI, and fuzz tests. |

### Canonical post-upgrade flow

```text
rawnode-fs root export
        │
        ├── createRNFS() ──> RNFS engine
        │                     ├── immutable OperationContext
        │                     ├── OperationExecutor
        │                     ├── AdmissionController
        │                     ├── Driver + capability descriptor
        │                     ├── Metadata adapter
        │                     ├── PolicyEngine
        │                     ├── Metrics / AuditLogger
        │                     └── ReconciliationRegistry
        │
        └── RNFSServiceProvider (one implementation)
                              ├── engine aliases: fs/rnfs/RNFS/filesystem/FileSystem
                              ├── manager aliases: storage/Storage/files/Files
                              ├── app.fs(), app.storage(), app.disk()
                              └── lifecycle/health/config integration

Foundation provider files ── thin re-exports ──┘
```

No second provider now owns configuration, timers, aliases, or an independent RNFS instance.

### Runtime-flow audit

**Write:** parse/canonicalize URI → resolve mount → validate `write` capability → acquire bounded admission → create child/root operation context → authorize → normalize stream input → enforce byte limit and backpressure → optional AES-GCM encryption → streaming SHA-256 → driver write → construct metadata record → metadata CAS/upsert → audit → versioned object event → operation metrics → release admission. A driver commit followed by metadata/finalization failure becomes `RNFS_PARTIAL_COMMIT` and creates a reconciliation record.

**Read:** parse URI → resolve mount → validate `read`/`range.read` → acquire admission → authorize with current metadata → driver stream → optional decrypt → byte/integrity transforms → return stream. The operation remains active until the stream reaches `end`, errors, or closes early; it is no longer recorded as successful merely because the stream object was returned.

**Append:** capability and authorization checks → reject encrypted whole-object append → stream append → recompute/persist trustworthy metadata. Drivers that do not explicitly advertise append fail predictably.

**Copy/move:** use native copy only when the source/destination driver and capability allow it; otherwise stream source to destination. Move reports `copied`, `verified`, `sourceDeleted`, `state`, and `atomic`; cross-driver move is never described as atomic. Source-deletion failure is a partial commit.

**Remove:** authorize against metadata → driver removal → metadata removal → audit/event. A driver delete followed by metadata failure becomes a reconciliation record rather than silent drift.

**List/search:** driver listing and metadata search use explicit limits and cursor forms. Numeric offsets are not presented as stable cloud cursors.

**Presign:** capability check → authorization → driver-native URL/signature. Event/error serialization strips query values and credentials.

**Multipart:** existing low-level create/upload/complete/abort calls remain available and capability-gated. Provider-native behavior is preserved. Persistent upload sessions, restart-safe inspection, and stale-session cleanup are explicitly Phase 3, not claimed here.

**Provider boot/shutdown:** `register()` binds factories only; `init()` validates configuration; `boot()` initializes the one engine and starts a health heartbeat only when invocation policy permits; `teardown()` stops timers and deterministically closes engine, metadata, audit, HTTP agents, and owned drivers.

A machine-readable runtime inventory is included at `docs/runtime-inventory.json`.

## 2. Current Public and Behavioral Contract

The compatibility baseline is `contracts/v2-public-manifest.json`. It records root exports, subpaths, class methods, aliases, errors, events, metrics, bindings, URI behavior, representative return shapes, configuration keys, profiles, and intentional safety migrations.

### Preserved root surface

The important original symbols remain: `RNFS`, `createRNFS`, `RNFSServiceProvider`, `FileSystemServiceProvider`, `Storage`, `Files`, `FileSystem`, `PolicyEngine`, `Metrics`, `AuditLogger`, `MemoryMetadata`, `RawMongoMetadata`, all original driver classes, S3-compatible provider classes, URI helpers, and existing error helpers. New execution, capability, security, and reconciliation symbols are additive.

### Preserved direct methods

All original direct methods remain callable with the same positional pattern `(uri, options, context)` or operation-specific equivalents:

```text
read, write, append, copy, move, remove, mkdir, exists, stat, list,
presign, setMetadata, getMetadata, search, setPermissions, getPermissions,
checkAccess, createMultipart, uploadPart, completeMultipart, abortMultipart
```

Additive methods are `verify`, bounded `getBuffer`/`getText`, `capabilities`, execution snapshots, reconciliation status, metrics, and health.

### URI and result compatibility

- URI shape remains `<scheme>://<mount>/<path>`.
- Existing valid `local://`, `memory://`, `s3://`, `gcs://`, `azure://`, `webdav://`, `http://`, and provider-alias URIs remain valid.
- `read()` still returns a stream.
- `search()` remains array-compatible. `searchPage()` is the explicit cursor API.
- `presign()` remains driver-defined because providers have materially different form/header requirements.
- `move()` is strengthened with explicit partial state; callers that only inspect the original fields continue to work.

### Compatibility profiles

- **compat:** historical development defaults, legacy tenant path strategy, permissive scheme/mount behavior where previously expected.
- **production:** strict scheme/mount checks, deny-by-default policy, hashed tenant path, and private/reserved endpoint denial unless explicitly allowed.
- **strict:** production-oriented contract enforcement and frozen mount mutation after initialization.

Intentional changes are documented in `UPGRADE.md` and tested: traversal fails closed; encrypted append is rejected; bounded convenience reads require `maxBytes`; unsafe conditional emulation is not performed.

## 3. Current Capability Matrix

The complete runtime-generated matrix is `docs/capability-matrix.json`. The concise matrix below uses **N** for native, **E** for explicit engine emulation, and **—** for unsupported.

| Driver family | Read/range | Write | Append | List | Copy/move | Presign | Multipart | Conditional write | Read-only |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Local | N/N | N | N | N, bounded numeric cursor | N/N; atomic move only within documented local constraints | — | — | Native `ifNoneMatch: *`; unsupported preconditions fail | No |
| Memory | N/N | N | N | N, bounded | N/N | — | — | N | No |
| S3 | N/N | N | — | N, opaque continuation token | N server copy / engine move | N | N | N | Configurable |
| S3-compatible providers | N/N | N | — | N, opaque token | N server copy / engine move | N | N where provider supports S3 multipart | N/provider-defined | Configurable |
| GCS XML API | N/N | N | — | N/provider cursor | Engine copy/move in this phase | N, async signing preferred | — in current driver | Generation/HTTP preconditions | Configurable |
| Azure Blob | N/N | N | — | N/marker | Engine copy/move in this phase | N | Native uncommitted blocks | N | Configurable |
| WebDAV | N/server-dependent | N | — | N, bounded XML result | N, same-server semantics | — | — | Server-dependent `If-*` | Configurable |
| HTTP/HTTPS/CDN | N/server-dependent | — | — | — | — | URL exposure only when policy permits | — | — | Yes |

Capability presence is no longer inferred from `BaseDriver` prototype stubs. Every driver owns a frozen descriptor with implementation, consistency, atomicity, range, cursor, checksum, conditional behavior, size limits, and notes. Unsupported calls fail with stable capability/read-only errors before a stub is executed.

Object-store folders are not described as real directories; S3 copy is not called rename; ETags are not universally called hashes; WebDAV semantics remain server-defined; HTTP mounts explicitly report `readOnly: true`.

## 4. Confirmed Defects, Risks, and Test Gaps

### Confirmed defects corrected in this release

| Severity | Confirmed defect | Consequence before | Resolution |
|---|---|---|---|
| P0 correctness | Case-sensitive import requested `HttpReadOnlyDriver.js` while only `HttpReadonlyDriver.js` existed | Six of seven inherited test files could not load on Linux | Canonical import correction, dual class-name export, package aliases, and portable-path checks. |
| P0 correctness | Read success was recorded before the returned stream completed | Truncated/failed reads appeared successful and released capacity too early | Stream-lifetime operation tracking. |
| P0 correctness | Object commit followed by metadata/finalization failure was returned as an ordinary failure without commit state | Callers could retry and duplicate/overwrite while drift remained hidden | Partial-commit error, delivery state, reconciliation record. |
| P0 correctness | Whole-object AES-GCM encrypted append was permitted | Ciphertext envelope corruption | Explicit rejection with migration guidance. |
| P0 correctness | Local `ifNoneMatch: '*'` was ignored | Create-only writes could overwrite | Atomic exclusive destination creation; unsupported conditions fail. |
| P0 correctness | Append could retain stale hashes | Integrity metadata lied | Recomputed/persisted final metadata. |
| P0 correctness | RawMongo search materialized unbounded cursors | Memory exhaustion | Bounded limit/cursor/projection path; no unbounded `toArray()`. |
| P0 correctness | Operation timeout timers could be unref'ed while an awaited operation had no other handle | Awaited deadline promise could remain unsettled | Operational deadline timers stay referenced; background heartbeats remain unref'ed. |
| P0 security | URI/path checks did not comprehensively reject encoded/double-encoded traversal and control forms | Mount escape/path confusion | Fail-closed canonicalization and fuzz tests. |
| P0 security | Remote endpoint policy did not centrally prevent private/reserved targets and DNS rebinding | SSRF and endpoint confusion | NetworkPolicy authorization, address validation, pinned lookup. |
| P0 security | XML parsing lacked complete size/depth/declaration bounds | Resource exhaustion / unsafe declarations | Bounded parser helpers; DTD/entity/declaration denial. |
| P1 compatibility | Module and Foundation providers had drifted | Different aliases, config, health, timers, and manager behavior depending on import | One canonical provider; thin re-exports. |
| P1 DX | `Storage` facade resolved raw `fs` rather than the manager | `Storage.disk()` and manager semantics could be unavailable | Accessor corrected to `storage`; `FileSystem` remains engine. |
| P1 reliability | HTTP retry classification did not apply `Retry-After` to backoff | Provider throttling guidance ignored | Bounded `Retry-After`, deadline-aware sleep, no ambiguous streamed-write retry. |
| P1 operations | Audit/metrics/metadata structures could grow without hard cardinality or queue bounds | Memory/disk pressure under failure/noise | Queue/byte/series/history/record bounds and overflow policy. |
| P1 correctness | HTTP driver denied mutations but described itself as writable | Diagnostics/capability plans contradicted runtime | Explicit `readOnly: true`. |

### Confirmed test gaps in the uploaded baseline

- `tests/index.test.js` was a fixture/helper, not a test.
- No provider identity/alias test.
- No cancellation, admission, deadline, queue-byte, or stream-lifecycle test.
- No partial-commit/finalization fault injection.
- No RawMongo bounded-cursor/index test.
- No SSRF/DNS-rebinding, malicious XML, double-encoding, prototype-pollution, tenant-collision, or symlink escape test.
- No reusable driver-conformance suite.
- No CLI active-handle/dry-run/machine-output test.
- No type-consumer, package-export, compatibility-manifest, or seeded fuzz test.

### Residual risks, not falsely marked complete

- Node core does not expose portable `openat2`-style path resolution; local symlink defenses materially reduce risk but cannot eliminate every cross-process symlink-swap race on every platform.
- Persistent multipart sessions, restart-safe transfer checkpoints, strict distributed quotas, durable reconciliation storage by default, and a durable event outbox are not in Phase 0–1.
- Whole-object AES-GCM format v1 remains backward-compatible but does not provide plaintext range reads or key-rotation orchestration.
- Live cloud conformance is environment-gated and was not required for the default suite.

## 5. Prioritized Improvement Matrix

| Priority | Current behavior/risk | Implemented or proposed change | Compatibility | Complexity | Validation | Rollout |
|---|---|---|---|---|---|---|
| P0 correctness | Partial object/metadata commits ambiguous | Delivery state + `RNFS_PARTIAL_COMMIT` + reconciliation | Additive result/error fields | Medium | Fault injection | Complete now |
| P0 correctness | Read completes before stream | Track stream to end/error/early close | Same stream API | Medium | Slow/early-close tests | Complete now |
| P0 security | Path/URI ambiguity | Strict canonicalization and limits | Invalid inputs now fail | Medium | Seeded fuzz/security | Complete now |
| P0 security | SSRF/rebinding | Central endpoint authorization and pinned DNS | Production hardening; compat configurable | High | Local fake network tests | Complete now |
| P1 compatibility | Two providers | One canonical module provider | Import-compatible re-exports | Medium | Identity/binding tests | Complete now |
| P1 reliability | Unbounded work | Admission, bytes, cursors, queues, series | Config defaults additive | High | Load/fault tests | Complete now (global bounds) |
| P1 reliability | Unsafe retries | Delivery-aware bounded retries | Safer; ambiguous writes stop | Medium | Fake HTTP server | Complete now |
| P1 observability | High cardinality/noisy audit | Allowed labels, series cap, queue-byte cap, redaction | Additive | Medium | Cardinality/audit tests | Complete now |
| P2 DX | Only manager/disk facade | Immutable file/prefix/transfer builders | Additive | Medium | Type/behavior tests | Designed Phase 5 |
| P2 operations | Minimal CLI | Framework command suite, link/reconcile/repair/key operations | Additive | High | Finite-command lifecycle tests | Partial CLI now; Phase 5 |
| P3 capability | Provider-native calls but no durable sessions | UploadSession repository and cleanup | Additive | High | Restart/fault fake-provider suite | Designed Phase 3 |
| P3 capability | Copy/move ad hoc | Transfer plan/checkpoint engine | Additive result model | High | Fault matrix | Designed Phase 3 |
| P3 governance | No distributed strict quota ledger | Reservation/commit quota adapter | Additive, opt-in | High | Race tests | Designed Phase 4 |
| P3 security | Encryption v1 whole object | Versioned chunked envelope and key ring | Requires dual-reader migration | Very high | Golden ciphertext/rotation tests | Designed Phase 4 |
| Rejected now | Mirror/replicated/sharded mounts | Do not add until partial-write/repair semantics are durable | Avoids misleading guarantees | Very high | Future proof-of-contract | Rejected for this release |
| Rejected now | “Transactions” over object + metadata + event | Use explicit journal/reconciliation/outbox instead | Honest semantics | High | Failure-boundary tests | Rejected terminology |

## 6. Architecture Decisions

1. **Module owns the canonical provider.** Foundation may adapt/re-export but cannot fork behavior.
2. **Capabilities are data, not method-existence guesses.** Base stubs remain for stable class shape, but execution consults the descriptor.
3. **Operation identity is immutable and top-level generated once.** Nested copy/move/read/write children share parent correlation and do not become unrelated operations.
4. **Streams define operation lifetime.** A returned readable is not success until consumption ends.
5. **Admission occurs before expensive work.** Concurrent operations, queued operations, in-flight bytes, and queued bytes are bounded globally in Phase 1. Per-mount/per-tenant schedulers are a compatible Phase 2 extension.
6. **Authorization and integrity fail closed; optional observability is isolated.** Event/listener errors cannot retroactively convert a committed object into an unknown ordinary error unless strict compliance policy explicitly requires it.
7. **No unsafe retry of ambiguous writes.** Replay requires a rewindable body and explicit idempotency/retry intent.
8. **Metadata is a separate consistency domain.** The implementation exposes partial commits and reconciliation; it does not claim cross-resource ACID.
9. **Memory convenience is explicit.** `getBuffer` and `getText` require a positive maximum.
10. **Network access has one policy boundary.** Drivers do not each invent SSRF rules.
11. **Compatibility profiles carry intentional behavioral tightening.** Security fixes are never silently disguised as identical behavior.
12. **Advanced features wait for durable semantics.** Multipart sessions, transfer checkpoints, quota reservations, and outbox delivery are designed together rather than shipped as disconnected fragments.

## 7. Complete Proposed Directory Structure

The implemented tree is directly usable; planned Phase 2–6 directories are shown to preserve architectural direction without implying completion.

```text
rawnode-fs/
├── bin/
│   └── rnfs.js
├── config/
│   └── filesystem.js
├── contracts/
│   └── v2-public-manifest.json
├── database/
│   └── migrations/
│       └── 20260731000000_create_rnfs_enterprise_collections.js
├── docs/
│   ├── RNFS_ENTERPRISE_AUDIT.md
│   ├── CHANGE_PROTOCOL.md
│   ├── TEST_REPORT.md
│   ├── benchmark-results.json
│   ├── capability-matrix.json
│   └── runtime-inventory.json
├── benchmarks/
│   └── run.mjs
├── src/
│   ├── foundation/providers/
│   │   ├── RNFSServiceProvider.js          # compatibility re-export
│   │   └── FileSystemServiceProvider.js    # compatibility re-export
│   ├── support/
│   │   ├── Facade.js
│   │   └── Facades/Storage.js
│   └── fs/
│       ├── RNFS.js
│       ├── RNFSServiceProvider.js          # canonical provider
│       ├── index.js
│       ├── errors.js
│       ├── uri.js
│       ├── facades.js
│       ├── contracts/
│       │   ├── capabilities.js
│       │   └── index.js
│       ├── operation/
│       │   ├── OperationContext.js
│       │   ├── OperationExecutor.js
│       │   ├── AdmissionController.js
│       │   ├── Deadline.js
│       │   ├── DeliveryState.js
│       │   └── index.js
│       ├── consistency/
│       │   ├── ReconciliationRegistry.js
│       │   └── index.js
│       ├── drivers/
│       │   ├── BaseDriver.js
│       │   ├── LocalDriver.js
│       │   ├── MemoryDriver.js
│       │   ├── S3Driver.js
│       │   ├── S3CompatibleDriver.js
│       │   ├── GCSDriver.js
│       │   ├── AzureBlobDriver.js
│       │   ├── WebDAVDriver.js
│       │   ├── HttpReadonlyDriver.js
│       │   └── index.js
│       ├── metadata/
│       │   ├── record.js
│       │   ├── MemoryMetadata.js
│       │   ├── RawMongoMetadata.js
│       │   └── index.js
│       ├── security/
│       │   ├── PolicyEngine.js
│       │   ├── NetworkPolicy.js
│       │   ├── Encryption.js
│       │   └── index.js
│       ├── observability/
│       │   ├── Metrics.js
│       │   ├── AuditLogger.js
│       │   └── index.js
│       ├── http/
│       │   ├── HttpClient.js
│       │   └── index.js
│       ├── testing/
│       │   └── index.js
│       └── utils/
│           ├── bytes.js
│           ├── path.js
│           ├── range.js
│           ├── stream.js
│           ├── crypto.js
│           └── xml.js
├── tests/
│   ├── inherited compatibility tests
│   ├── provider-enterprise.test.js
│   ├── operation-engine.test.js
│   ├── driver-conformance.test.js
│   ├── metadata-observability.test.js
│   ├── rawmongo-metadata.test.js
│   ├── security-hardening.test.js
│   ├── http-client.test.js
│   ├── fuzz.test.js
│   ├── cli.test.js
│   └── types/public-api.ts
├── tools/
│   ├── check-source.mjs
│   ├── check-exports.mjs
│   ├── check-compatibility.mjs
│   ├── check-zero-deps.mjs
│   ├── check-types.mjs
│   ├── run-tests.mjs
│   └── build-manifest.mjs
├── types/
│   ├── index.d.ts
│   └── subpath declarations
├── package.json
├── README.md
├── CHANGELOG.md
├── UPGRADE.md
├── COMPATIBILITY.md
└── LICENSE

Future additive domains, not present in the completed phase:
src/fs/uploads/, src/fs/transfers/, src/fs/quotas/, src/fs/outbox/,
src/fs/credentials/, src/fs/links/, src/fs/composite/, src/fs/console/.
```

## 8. Canonical Operation and Result Model

`OperationContext` contains a generated operation ID, parent ID, root ID, request/correlation IDs, actor/principal and tenant fields, mount, subject, operation name, idempotency key, immutable metadata, retry attempt, deadline, linked signal, timestamps, queue duration, transferred bytes, delivery state, and outcome. Serialization is bounded and omits secrets/full payloads.

Nested execution receives `parent.child(...)`; it preserves root identity and correlation while assigning a unique child operation ID. Drivers receive the context and signal but cannot mutate the public context contract.

The implemented delivery model distinguishes admission and network/write certainty:

```text
notAdmitted → queued → executing
                    ├── acknowledged/committed
                    ├── serverRejected/failed
                    ├── partiallyCommitted
                    └── outcomeUnknown
```

Errors include stable code, HTTP-like status, retryability, retry-after, operation/correlation IDs, delivery state, committed flag, bounded details, and redacted JSON serialization. `RNFSPartialCommitError` is used when the object side has committed and a later consistency boundary fails.

Representative strengthened move result:

```js
{
  copied: true,
  verified: true,
  sourceDeleted: false,
  state: 'partiallyCommitted',
  atomic: false,
  reconciliationId: '...'
}
```

No ordinary success is returned when source deletion failed.

## 9. Driver and Capability Architecture

`BaseDriver` owns an immutable capability set and details map. `describe()` produces a frozen, serializable descriptor. `assertDriverCapability()` is invoked before driver execution and distinguishes read-only mutation from unsupported capability.

Capability details document:

- native versus engine-emulated behavior;
- consistency and atomicity scope;
- single-range/server-dependent range behavior;
- numeric versus opaque cursors;
- checksum limitations;
- conditional support;
- provider part semantics;
- read-only state.

S3-compatible aliases normalize to one driver family while retaining provider-specific endpoint defaults. Native S3 server-side copy is used only for same compatible domain. GCS signing has an asynchronous path. Azure blocks are exposed as provider multipart primitives. WebDAV copy/move remain same-server/server-defined. HTTP/CDN offers read/range/stat/exists/URL exposure only.

The reusable conformance suite currently executes the full mutable contract for local and memory and the unsupported/read-only contract for HTTP. Remote protocol paths are exercised with first-party HTTP fakes; a complete live-account matrix remains opt-in.

## 10. Streaming, Backpressure, and Admission Control

All object data paths accept stream-like inputs, async iterables, buffers, typed arrays, strings, and runtime `Blob` where available. The stream utility normalizes inputs without full-object buffering, uses `pipeline()`, propagates abort, stops upstream on downstream failure, and enforces byte limits through bounded transforms.

Admission is acquired before driver I/O. Implemented bounds:

- maximum concurrent top-level operations;
- maximum queued operations;
- maximum in-flight bytes;
- maximum queued bytes;
- bounded operation history.

Queue wait and active counts are observable. Rejection is stable and explicit. Nested child operations reuse the parent lease so a transfer does not deadlock by recursively consuming global slots.

The current scheduler is global. Per-mount, per-tenant, multipart-part, transfer-job, and metadata-specific pools are **designed Phase 2–3** extensions. The operation context already carries the keys required to add them without changing direct APIs.

Progress is byte-accounted at operation level; the implementation intentionally does not emit an EventEmitter event for every chunk. A throttled progress reporter is deferred to the transfer/upload subsystem.

`getBuffer()` and `getText()` reject calls without explicit positive `maxBytes`, preventing a convenience API from hiding unbounded memory use.

## 11. Atomicity, Consistency, and Reconciliation

### Local

Local write uses a private temporary file, streaming pipeline, optional file fsync, rename/commit, and cleanup. Create-only writes use exclusive destination semantics. Path validation, root confinement, symlink checks, path depth/byte limits, and mount-root deletion guards are applied. The documented guarantee is atomic destination replacement within the same filesystem to the extent provided by the host OS and configured durability; it is not a cross-resource transaction with metadata.

### Cloud

Provider-native conditional headers are passed when available. S3/GCS/Azure/WebDAV conditions are not generalized into an unsafe check-then-write. Local supports native create-only and rejects unsupported `ifMatch`. ETag is treated as a validator/provider identifier, not a universal MD5.

### Cross-resource consistency

Object data, RNFS metadata, audit, and events are separate resources. The implemented state machine therefore records:

- object committed + metadata failed;
- object removed + metadata removal failed;
- destination copied + source delete failed;
- finalization/audit failure under strict policy.

`ReconciliationRegistry` records bounded pending work and exposes list/count/resolve/health. It accepts an injected adapter, but its default is in-memory; durable RawMongo reconciliation persistence is a next consistency phase. The included migration creates object and reconciliation indexes needed by that adapter.

Best-effort events are post-commit and isolated by default. A durable outbox is not claimed.

## 12. Retry, Deadline, Cancellation, and Delivery Semantics

`OperationDeadline` supports relative timeout, absolute deadline, linked external signal, phase checks, and abortable sleep. Operational timers remain referenced so awaiting code always settles; background provider heartbeat timers are unref'ed.

HTTP retries are:

- bounded by attempts and total operation deadline;
- exponential with jitter;
- `Retry-After` aware and bounded;
- restricted to retryable statuses/network classes;
- automatically safe for GET/HEAD/OPTIONS;
- allowed for replayable idempotent writes only when explicitly identified;
- denied for non-rewindable bodies;
- denied after ambiguous write delivery unless the caller explicitly opts into an idempotent replay policy.

Socket idle timeout and absolute operation timeout are implemented. Distinct connect/header/body phase timers are represented in configuration but are not yet independently enforced by the Node HTTP wrapper; this is marked **Partial**, not complete.

Cancellation destroys request, response, stream, and pipeline; releases admission once; records cancellation/error metrics; and settles exactly once.

## 13. Multipart and Transfer Architecture

### Preserved runtime today

The original low-level multipart methods remain capability-gated and callable for S3 and Azure primitives. Completion is no longer silently treated as a generic operation, and events are versioned/redacted. Copy/move chooses native same-driver copy where available or a streamed engine path and returns honest move state.

### Phase 3 design

A persistent `UploadSession` will contain stable RNFS upload ID, provider upload ID, URI, actor/tenant ownership, expected bytes/type/checksum, part sizing, completed part validators/checksums, status, expiry, idempotency key, resume-token hash, and cleanup policy. Repositories will include memory and RawMongo implementations. Completion will be compare-and-swap and idempotent.

The transfer engine will compile a plan:

```text
native same-provider copy
    else native same-driver copy
    else streamed copy
    else checkpointed multipart copy for large/restartable objects
```

A transfer record will pin source version/generation, track offset/parts, destination preconditions, checksums, progress, compensation, and final source-deletion state. Workers and cleanup will only start under invocation-owned long-running processes.

These contracts are **Designed**, not shipped as “resumable” or “exactly once” in this release.

## 14. Metadata, Search, and RawMongo Design

The normalized metadata record supports URI, scheme, mount, path, tenant, owner, size, content type, visibility, ETag, provider version, hashes, encryption envelope metadata, ACL, tags, custom metadata, status, revision, timestamps, deletion, and reconciliation fields.

Hardening includes:

- prototype-pollution key rejection;
- cycle/depth controls;
- record/custom metadata byte limits;
- tag count/size limits;
- immutable normalization copies;
- compare-and-swap metadata revision;
- bounded `searchPage()` and `search()`;
- projections that preserve cursor identity;
- batch get/upsert/remove methods;
- adapter health and idempotent close.

`RawMongoMetadata` uses `find().sort().limit()` and cursor iteration rather than unbounded `toArray()`. The migration creates indexes for canonical URI identity, tenant/mount/path, owner, tags, status, updated time, metadata revision, and reconciliation lookup.

Memory metadata has hard record and scan caps; it is appropriate for tests/small processes, not presented as distributed durable metadata.

## 15. Encryption, Integrity, and Key Management

The existing AES-256-GCM format remains readable and writable. Per-operation async key resolver overrides are honored before global resolver fallback. Key material is not written into diagnostics or metadata; only non-secret envelope information is retained. Streaming hash calculation is preserved.

Safety changes:

- encrypted append is rejected because appending ciphertext to a whole-object GCM envelope is invalid;
- missing/invalid keys fail closed;
- integrity mismatch raises `RNFS_INTEGRITY_ERROR`;
- `verify()` streams and computes SHA-256 without whole-object buffering;
- transfer/write metadata does not equate ETag with a cryptographic hash.

Not yet complete:

- key-ring primary/historical lookup and revocation;
- online re-encryption jobs;
- version 2 authenticated chunked envelope;
- plaintext range reads for encrypted content;
- provider-native CRC32C/whole multipart checksum negotiation.

The future envelope must dual-read v1 and v2 and include format, algorithm, key ID, nonce strategy, AAD strategy, chunk size, plaintext/ciphertext hashes, and creation time. Rotation cannot ship until golden ciphertext and interruption tests exist.

## 16. Security Threat Model and Hardening

### URI/path boundary

Rejected inputs include traversal, encoded and double-encoded traversal, null/control bytes, malformed percent encoding, unsafe backslash/alternate separator forms, scheme/mount confusion in strict profiles, excessive path bytes/depth/segment length, and mount escape. Deterministic fuzz properties assert that normalization never escapes the mount.

### Local filesystem boundary

The driver uses root-realpath checks, symlink refusal unless explicitly enabled, private temporary names/modes, mount-root deletion protection, bounded recursive/list work, and cleanup. Residual cross-process symlink-swap risk is documented because portable Node core lacks kernel-relative no-follow traversal for every segment on every OS.

### Remote boundary

`NetworkPolicy` denies URL credentials, unapproved protocols, denied/unlisted hosts, private/reserved IPs in strict mode, empty DNS results, and address changes outside the pinned set. Requests receive a pinned lookup callback. Redirects are not followed by default. TLS verification defaults on. Request headers reject injection and sensitive output is redacted.

### XML/body boundary

XML helpers cap bytes, nesting, tag/item counts, and deny declarations/entities/DTD-like constructs. Error bodies and list responses are bounded; rejected responses are drained/destroyed. S3 200 responses containing an embedded `<Error>` are treated as failures.

### Metadata/diagnostic boundary

Prototype-pollution keys, cycles, oversize metadata, unbounded tags, secrets, full payloads, and signed query values are excluded or redacted. Metric labels are allowlisted and bounded.

## 17. Authorization, Tenancy, and Quotas

`PolicyEngine` remains the standalone authorization primitive and receives operation, resource, auth context, metadata, mount, and attributes. Existing ACL/role/rule behavior is preserved. Production configuration defaults to deny; direct compat remains configurable.

Tenant-scoped storage remains `Storage.forTenant(id).disk(name)`. Production path derivation uses a readable sanitized prefix plus cryptographic suffix so two distinct raw identifiers cannot collapse to one directory. The raw tenant ID remains in operation/metadata context, while the path segment is safe.

Full RawNode Auth/Access ability registration (`fs.read`, `fs.write`, `fs.acl.manage`, and so on) is **Partial**: provider injection points and fail-closed policy are present, but this release does not bind every ability into the Access module or provide policy discovery.

Strict race-aware quotas are **Designed Phase 4**. They require reservation/commit/release records, idempotency, and a durable store. A cached metadata count alone will not be marketed as enforcement. Current object-size, stream-byte, concurrency, and queued-byte limits are operational limits, not tenant billing quotas.

## 18. Fluent Storage API and Developer Experience

Implemented additive layers:

```js
const disk = app.storage().disk('private');
await disk.put('users/42/avatar.jpg', stream, { contentType: 'image/jpeg' });
const body = await disk.read('users/42/avatar.jpg');
const tenantDisk = app.storage().forTenant('acme').disk('private');
```

Direct RNFS methods remain first-class and independently usable. Manager aliases are coherent; disk prefixes are path-safe; bounded text/buffer helpers, capabilities, verification, execution snapshots, health, and reconciliation are available.

Phase 5 will add immutable file/prefix/transfer builders only after method names and result types are frozen. No hidden execution will occur on builder construction. Batch will use bounded concurrency and per-item results; no compensated plan will be called a transaction.

The current release intentionally does not add superficial fluent aliases for every method.

## 19. Public Assets, Links, HTTP, and CDN Integration

The uploaded `links.storage` configuration and public/private mounts are preserved: source, target, URL, strategy, relative mode, copy fallback, source creation, and required flag remain available. Public and private visibility remains metadata/mount policy, not an assumption that every object is web-accessible.

HTTP/CDN mounts now have explicit read-only capabilities, SSRF controls, bounded responses, range/stat support, URL exposure policy, and redacted headers.

Still **Partial/Designed**:

- idempotent `fs:link`, inspect, repair, safe unlink command implementation;
- a RawNode HTTP response helper for conditional GET, `If-Range`, content disposition, and private download authorization;
- direct browser upload form builders across providers;
- CDN invalidation/cache integration.

These are not claimed complete merely because configuration keys exist.

## 20. Events, Audit, Metrics, Health, and Diagnostics

Implemented versioned events include provider lifecycle, operation start/success/error, object write/remove, multipart complete/abort, health, error, and reconciliation required. Payloads include operation identity/correlation and bounded subject, never object contents or secrets. Delivery is best effort unless strict observability policy is selected; durable outbox delivery remains Phase 2/4.

Audit logging has bounded item/byte queues, event-size limits, overflow policy, deep redaction, optional fsync, deterministic flush/close, and tamper-evident previous/current hash chaining. Compliance-sensitive deployments may fail an operation’s finalization according to configured policy; such post-object failure becomes explicit partial commit.

Metrics include operations total/success/error, active operations, duration, queue wait, bytes transferred, audit failures, partial failures, and reconciliation pending. Only allowlisted low-cardinality labels are accepted; series and history are bounded. Prometheus text never labels full URI, object key, user, tenant, credential ID, or signed URL.

Health distinguishes engine state and per-mount ready/read-only/degraded/unavailable/misconfigured outcomes. Optional probes are deadline-bound and invocation-aware. Dedicated create/delete probe objects and a complete repair loop are **Partial**; background heartbeat does not start for finite commands unless explicitly owned.

## 21. Provider, Lifecycle, and Console Integration

The provider separates binding, init, boot, background start, health, and teardown. Resolution does not perform I/O. Engine/driver init and close are idempotent. Partial boot errors are recorded and fail-fast behavior is configurable. Timers are stopped before shutdown; owned drivers, metadata, audit, HTTP agents, and executor are closed once.

Bindings resolve one engine and one manager:

```text
engine:  fs, rnfs, RNFS, filesystem, FileSystem
manager: storage, storage.manager, Storage, files, Files
ops:     fs.config, fs.health, fs.metrics, fs.capabilities
helpers: app.fs(), app.storage(), app.disk(name)
```

The standalone CLI supports list, stat, cat, put, copy, move, remove, verify, capabilities, and doctor with JSON/compact output, timeout/cancellation, and dry-run for destructive commands. `cat` waits for pipeline completion before close, fixing the prior premature shutdown. CLI tests verify valid machine output and no leaked active handles in the exercised paths.

The larger framework `fs:*` command tree—links, multipart inspection/cleanup, transfer resume, reconcile/repair, and key rotation—is Phase 5. No finite FS command is permitted to start HTTP/WS/TCP/UDP/Unified listeners or background workers.

## 22. Package Exports, Types, and Documentation

The package is ESM-native, Node `>=20.19`, and has empty dependencies, optionalDependencies, and peerDependencies. Exports are:

```text
rawnode-fs
rawnode-fs/provider
rawnode-fs/drivers
rawnode-fs/contracts
rawnode-fs/operation
rawnode-fs/metadata
rawnode-fs/security
rawnode-fs/observability
rawnode-fs/consistency
rawnode-fs/http
rawnode-fs/testing
rawnode-fs/config
rawnode-fs/package.json
```

Strict NodeNext declarations cover the implemented runtime: RNFS, providers, manager/disk, operation context/deadline/executor, capabilities, drivers, metadata, policy/network, metrics/audit, reconciliation, errors, configuration, and test helpers. Type-consumer tests prevent declarations from advertising nonexistent runtime APIs.

Documentation includes package README, changelog, compatibility profiles, upgrade guidance, source audit, machine inventories, exact change protocol, tests, and benchmark output.

## 23. Complete Implementation

The complete production code is included in the upgrade overlay, not represented by pseudocode. Every existing-file replacement and every new-file creation is reproduced in `docs/CHANGE_PROTOCOL.md` using the required **File / Anchor / Action / Payload** format. Existing anchors are exact copies from the newest authoritative upload; new-file entries state that the file did not previously exist.

Implemented domains:

- canonical engine/provider/facades/config/package surface;
- capability descriptors and enforcement;
- operation context, delivery state, deadline, cancellation, admission, executor;
- partial commit and reconciliation;
- hardened local/memory/S3/S3-compatible/GCS/Azure/WebDAV/HTTP drivers;
- bounded metadata and RawMongo migration;
- encryption compatibility and integrity verification;
- network/path/range/XML/stream hardening;
- bounded audit and metrics;
- CLI, test helpers, checks, types, documentation, benchmark.

Not represented as complete code in this phase: persistent upload sessions, transfer checkpoints/workers, quota ledger, durable event outbox, encryption-v2 rotation, storage-link control plane, batch/file builders, and composite mounts.

## 24. Complete Tests and Fuzz Harnesses

The default suite contains 41 local, deterministic tests after the final HTTP read-only descriptor regression was added. Coverage areas:

- all inherited local/memory/encryption/policy/S3-compatible behavior;
- canonical provider identity, aliases, helpers, lifecycle, hashed tenant paths;
- operation identity, nested context, queue/concurrency/byte bounds, cancellation, deadlines, read-stream lifetime;
- object/finalization partial commits and reconciliation;
- local/memory reusable conformance and HTTP read-only enforcement;
- bounded metadata, metadata CAS, projections/cursors, RawMongo query limits and indexes;
- audit queue/redaction/hash chain and metric cardinality;
- traversal, double encoding, null/malformed encoding, symlink escape, local create-only precondition;
- SSRF, DNS pinning, safe read retry, ambiguous streamed-write non-retry, explicit replayable idempotent retry;
- bounded XML and prototype-pollution rejection;
- deterministic URI/range/XML fuzzing;
- CLI stream completion, JSON output, dry-run, and active-handle cleanup;
- strict NodeNext public API consumer.

Fault injection is first-party through `FaultInjectionDriver`; no cloud accounts, SDKs, emulators, or third-party test libraries are needed. Live provider tests remain an optional future matrix.

## 25. Benchmarks and Validation

The reproducible command used for the included evidence was:

```bash
node --expose-gc benchmarks/run.mjs \
  --memory=200 --local=40 --samples=3 --bytes=1024
```

On the artifact-generation environment, median results were:

| Case | Median operations/s | Median MiB/s | Important qualification |
|---|---:|---:|---|
| Direct `Map` set/get | 3,026,474 | 1,477.771 | Not feature-equivalent; no URI, policy, hashing, metadata, admission, or lifecycle. |
| RNFS memory write/read | 4,016 | 1.961 | Includes full RNFS pipeline and metadata. |
| Direct Node file write/read | 11,071 | 5.406 | No RNFS hash/metadata; direct reads buffer each file. |
| RNFS local write/read | 601 | 0.293 | `fsync` enabled, atomic temp/rename, hashing, metadata, policy, executor. |

Event-loop-delay p95 was 10.936 ms and p99/max reflected a 348.127 ms fsync-heavy outlier in this short microbenchmark. These numbers are evidence of overhead and durability cost, not a superiority claim. Re-run on deployment storage and compare equivalent durability before drawing conclusions. Full raw results and runtime parameters are in `docs/benchmark-results.json`.

Validation also includes source syntax/import graph, package export loading, zero-dependency enforcement, compatibility manifest probes, full tests, and NodeNext type checks.

## 26. Migration and Backward Compatibility

1. Run the installer in dry-run mode and resolve checksum conflicts.
2. Apply the overlay; backups are created before every replacement.
3. Run source/import/export/compatibility/tests/types.
4. Apply the additive RawMongo migration when database metadata/reconciliation is used.
5. Keep `FS_PROFILE=compat` for the first deployment if historical permissive network/tenant behavior is required.
6. Inventory tenant paths, copy legacy tenant data to hashed prefixes, then enable production path strategy.
7. Keep encryption format v1 enabled; no ciphertext rewrite is required. Replace encrypted append with full plaintext rewrite.
8. Add explicit `maxBytes` to all convenience reads.
9. Review remote endpoint allowlists before production strict mode.
10. Monitor `partial_failures_total` and reconciliation pending records during rollout.

Rollback restores checksummed backups and removes files created by the overlay. It does not automatically reverse external object writes or database migrations performed after deployment.

## 27. Run and Verification Procedure

Standalone worktree:

```bash
npm run check
npm test
npm run check:types
npm run doctor
npm run bench -- --memory=200 --local=40 --samples=3 --bytes=1024
npm run manifest
```

Framework overlay:

```bash
node install.mjs --root=/path/to/rawnode
node install.mjs --root=/path/to/rawnode --apply

# Run inside the target after installation
node --check src/fs/src/fs/index.js
node --test tests/rnfs-upgrade/*.test.js

# Roll back, dry-run first
node rollback.mjs --root=/path/to/rawnode
node rollback.mjs --root=/path/to/rawnode --apply
```

The installer detects framework layout (`src/fs/src/fs`) versus standalone layout (`src/fs`), verifies original/new checksums, refuses divergent targets, writes atomically, records backup state under `.rawnode`, verifies syntax/imports/tests, and automatically restores on failed verification.

## 28. Final Acceptance Checklist

Status: **✅ complete**, **◐ partial/qualified**, **○ designed/not implemented in this phase**.

1. ✅ Every current public export still resolves.
2. ✅ Every current direct RNFS method remains present and inherited behavioral probes pass.
3. ✅ Existing URI formats remain valid.
4. ✅ Existing configuration keys remain valid; extensions are additive.
5. ✅ Existing driver aliases remain valid.
6. ✅ Local, memory, S3 families, GCS, Azure, WebDAV, and HTTP remain available.
7. ✅ One canonical RNFS provider implementation exists.
8. ✅ Framework aliases resolve one engine and one manager.
9. ✅ Driver capabilities are explicit and testable.
10. ✅ Unsupported operations fail predictably.
11. ✅ Object-store semantics are not represented as POSIX semantics.
12. ✅ Operations carry stable immutable context.
13. ✅ Top-level operations and streams support cancellation and absolute/relative deadlines.
14. ◐ Global operation/queue/byte bounds are complete; per-mount/per-tenant pools are Phase 2.
15. ✅ Stream backpressure is preserved through pipelines/transforms.
16. ✅ Large objects are not buffered by default.
17. ✅ Retry behavior is bounded and classified.
18. ✅ Ambiguous writes are not blindly retried.
19. ✅ Delivery state is exposed for partial/unknown outcomes.
20. ✅ Local writes remain crash-safe to the documented temp/fsync/rename level.
21. ✅ Native provider preconditions are used where implemented; unsupported local conditions fail.
22. ✅ Metadata drift is detectable.
23. ✅ Partial commits produce reconciliation records.
24. ✅ Cross-driver move does not claim atomicity.
25. ○ Restart-safe resumable multipart sessions are Phase 3.
26. ○ Persistent stale multipart inspection/cleanup is Phase 3.
27. ○ Checkpointed transfer jobs with restart resume are Phase 3; direct transfer cancellation/verification is present.
28. ✅ Metadata searches are bounded and cursor-based.
29. ✅ RawMongo migration/index contract is included.
30. ✅ Metadata updates support optimistic revision checks.
31. ✅ Encryption v1 remains backward compatible.
32. ○ Operational key rotation/re-encryption is Phase 4.
33. ✅ Streaming integrity verification is available.
34. ✅ ETags are not universally treated as content hashes.
35. ✅ Traversal and encoded traversal fail closed.
36. ✅ Symlink/mount escape defenses are tested, with portable TOCTOU residual documented.
37. ✅ HTTP and WebDAV share SSRF/DNS-pinning hardening.
38. ✅ XML parsing is bounded and rejects unsafe declarations.
39. ✅ Credentials are redacted from diagnostics/events/errors.
40. ◐ Presigned output is authorization/capability-controlled and diagnostics redact queries; provider-wide form policy remains Phase 5.
41. ✅ Production tenant namespaces use collision-resistant suffixes.
42. ◐ Production policy fails closed; full RawNode Access ability registration is Phase 4.
43. ○ Strict distributed quotas are Phase 4.
44. ✅ Public/private visibility configuration remains coherent.
45. ◐ Link configuration is preserved; safe idempotent link command/control plane is Phase 5.
46. ◐ Manager/disk fluent APIs are additive; immutable file/transfer builders are Phase 5.
47. ✅ Convenience reads require explicit memory limits.
48. ○ Bounded batch API is Phase 5.
49. ✅ Implemented events use versioned, bounded, redacted payloads.
50. ○ Durable post-commit outbox is not claimed; current delivery is documented best effort.
51. ✅ Audit logging has bounded backpressure and shutdown behavior.
52. ✅ Metrics reject high-cardinality labels and cap series.
53. ✅ Health distinguishes ready/read-only/degraded/unavailable/misconfigured states.
54. ◐ Probe deadlines/lifecycle are present; a full dedicated create/delete probe-object suite is Phase 5.
55. ✅ Background heartbeat respects invocation policy.
56. ✅ Finite FS commands start no server or worker.
57. ✅ Exercised finite CLI commands leave no active handles.
58. ✅ Shutdown is idempotent.
59. ◐ No leak is known in covered paths; exhaustive live-cloud descriptor/socket leak proof remains environment-gated.
60. ✅ Machine-readable CLI output is valid JSON.
61. ✅ Type declarations pass strict NodeNext consumer checks and match implemented runtime surface.
62. ✅ Local/memory/read-only driver-conformance tests pass.
63. ✅ Security tests pass.
64. ✅ Fault-injection/partial-commit tests pass.
65. ✅ Compatibility tests pass.
66. ✅ Source, import, and export checks pass.
67. ✅ Benchmarks are reproducible and parameterized.
68. ✅ No unsupported performance claim is made.
69. ✅ No external dependency is introduced.
70. ✅ All inherited working tests pass; live-provider behavior remains explicitly unclaimed without credentials.

**Release conclusion:** Phase 0 and Phase 1 are production-ready as an independently releasable foundation, with immediate P0 hardening from later phases. The incomplete enterprise domains are isolated behind additive contracts and are not mislabeled as finished.
