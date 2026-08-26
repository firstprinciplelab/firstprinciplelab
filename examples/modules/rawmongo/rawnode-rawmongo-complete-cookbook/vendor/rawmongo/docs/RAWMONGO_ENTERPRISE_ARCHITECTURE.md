# RawMongo Enterprise vNext Architecture

## 1. Design objective

The upgrade does not replace the known-good RawMongo driver. It consolidates existing protocol, topology, driver, ORM, migration, Studio, and observability features around shared invariants:

```text
one command descriptor
one operation identity
one absolute deadline
one retry budget
one delivery state
one acknowledgement boundary
one resource-admission hierarchy
one compiled model definition
one schema/deployment control plane
```

## 2. Execution pipeline

```text
Application / ORM / Collection
        │
        ▼
CommandDescriptorRegistry
        │ classifies routing, sessions, retries, redaction, caching
        ▼
OperationExecutionRecord
        │ pre-admission → selection → checkout → wire → server result
        ▼
Topology / Server / ConnectionPool
        │ bounded wait queues, generation checks, graceful drain
        ▼
Connection + WireProtocol + RawBSON
        │ frame reservation, CRC, segmented/contiguous messages
        ▼
MongoDB
        │
        ▼
Acknowledged / delivered boundary
        │ retry is now prohibited
        ▼
PostAcknowledgementCoordinator
        │ sessions, cache invalidation, codecs, observers, tracing
        ▼
Application result or committed PostCommitError
```

The critical invariant is that errors after acknowledgement preserve `committed: true` and can never route back into the database retry loop.

## 3. Wire and connection architecture

### Frame reservations

An incoming message is admitted as a complete frame after its declared length is available. The connection reserves that number of bytes from its hierarchy and allows the admitted frame to complete even when it exceeds the ordinary high-water mark. Additional traffic remains subject to budget and queue policy.

### CRC verification

Contiguous messages use a single full-buffer CRC pass. Fragmented socket readers use incremental CRC across buffers/iovecs. This avoids the original double-verification overhead while preserving live-path corruption detection.

### Segmented RawBSON output

Large document sequences can use RawBSON's leased `WireMessage` segments rather than constructing one aggregate Buffer. The contiguous encoder remains an independent compatibility and small-message path.

### Protocol security limits

Hardened profiles support limits for:

- message and BSON bytes;
- OP_MSG sections;
- sequence document count;
- sequence identifier bytes and path depth;
- unsafe path components;
- in-flight requests;
- outbound items and bytes;
- incoming frame reservations.

## 4. Lifecycle model

Client, pool, connection, operation, cursor, session, migration, and backfill lifecycles use explicit states or guarded transitions. Concurrent connect/close and cursor consumption share their active promises rather than starting duplicate work.

Graceful shutdown follows:

```text
ready → draining → reject new admission → wait for in-flight work
→ close cursors/sessions/pools → assert/release resources → closed
```

## 5. ORM contract

### `ModelDefinition`

A model compiles once into an immutable descriptor covering:

- database/connection/collection identity;
- attributes, defaults, casts, fillable/guarded policy;
- timestamps and soft deletes;
- tenant and optimistic-version policies;
- scopes and security predicates;
- relations and indexes;
- hooks/plugins/validation;
- field protection and cache policy;
- deterministic fingerprint.

Definition cache invalidation is tied to metadata mutations so runtime, Studio, and declaration generation cannot silently drift.

### Identity planner

Instance mutations compose one canonical filter from `_id`, tenant, version, discriminator, deletion state, and custom identity fields. Save, delete, force-delete, restore, and atomic updates therefore share the same identity policy.

### Query AST

`QueryAst` separates security predicates from application predicates and compiles them using structural `$and` composition. A user `orWhere()` cannot remove a tenant or soft-delete predicate.

### Write plan

`WritePlan` provides immutable fluent mutation intent and detects overlapping paths before I/O. Expected matched-count validation occurs after acknowledgement and reports a committed write-plan error rather than retrying the write.

## 6. Consistency services

### Unit of Work

The Unit of Work bounds entities, estimated bytes, and events; supports detach/clear/checkpoints; and persists model changes, audit records, and outbox records within the session boundary.

### Outbox

`OutboxDispatcher` claims work atomically with owner, lease expiry, attempt count, and fencing token. Renewal and final state transitions include the same ownership filter. Concurrency and maximum processed items are hard-bounded.

### Audit

`RawMongoAuditChain` derives a purpose-separated HMAC key, canonicalizes records, and links each record to the prior hash. `RawMongoAuditLedger` updates a per-stream head and inserts sealed records within an active MongoDB transaction to prevent forks across nodes.

### Field protection

`FieldProtector` supports randomized authenticated encryption, tenant-separated blind indexes, key IDs, rotation/rewrap, and update-policy checks. Query limitations remain explicit in model metadata.

## 7. Migration control plane

### Schema manifest

`SchemaManifest` canonically represents collection/index/validator intent, produces deterministic digests, signs manifests, verifies signatures, and emits actionable diffs.

### Deployment barrier

Application instances heartbeat build and supported schema ranges into `_rawmongo_deployments`. A migration can block activation or contraction while incompatible live instances remain.

### Online migration

`OnlineMigrationCoordinator` persists each phase:

```text
planned → preflighted → expanded → backfilling → backfilled
→ verified → activated → contracting → completed
```

Pause, resume, rollback, idempotency, and fencing are first-class.

### Durable backfill

`DurableBackfillJob` persists checkpoints after every batch, supports adaptive batch sizing, cooperative yielding, throttling, pause/resume, verification, item/batch ceilings, and stale-fence rejection.

## 8. Observability

RawMongo provides bounded metrics, tracing, a redacted byte/item-bounded flight recorder, and separate liveness/readiness/deep health views. Metric instruments and label series have hard cardinality ceilings; high-cardinality operation details remain in traces/flight records.

## 9. Framework integration

`RawMongoServiceProvider` owns an application-scoped `RawMongoManager`. Named connection definitions can be registered lazily, connected with bounded concurrency, and closed once according to ownership. Compatibility mode can retain process-global model binding; enterprise/production modes default to scoped binding.

Provider services include:

```text
rawmongo.manager
rawmongo.client
rawmongo.resources
rawmongo.command-descriptors
rawmongo.tracer
rawmongo.flight-recorder
rawmongo.audit.chain
rawmongo.audit.ledger
rawmongo.unitOfWork
rawmongo.outbox.dispatcher
rawmongo.types.generator
```
