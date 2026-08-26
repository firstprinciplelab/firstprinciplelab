# RawNode RawMongo — Definitive Handbook, Cookbook, and Production Manual

This handbook is generated from the latest uploaded RawMongo and RawBSON source used in this package. Every code example imports a reflected public surface, executes an assertion, prints machine-readable output, and closes owned resources. The package labels material as **source-verified offline**, **topology-gated**, or **application extension** so a live-server guarantee is never implied by an import check.

Use this document as the narrative guide; use `examples/` for runnable code, `applications/` for complete systems, `docs/` for reference/runbooks, `tests/` for verification, and `source-audit/` for provenance.


## 1. Source Audit and Canonical Runtime Map

The canonical runtime map is recorded in [Source Audit](docs/SOURCE_AUDIT.md). The important decisions are:

- The Foundation `RawMongoServiceProvider` is the canonical full-framework provider.
- Foundation `MongoServiceProvider` is a compatibility subclass.
- The module-owned `integrations/RawMongoServiceProvider` is a separate standalone embedding provider.
- `operations/executor.js` is the canonical `OperationExecutor`; `operation/operation_executor.js` is a deprecated re-export.
- `createOperationContext()` from `core/operation-context.js` is canonical; `OperationContext` is a compatibility wrapper.
- `config/database.js`, `config/rawmongo.js`, and `config/bson.js` have distinct ownership.
- `studio/index.js` is the canonical Data Studio entrypoint.

| Classification | Ordinary recommendation |
|---|---|
| Preferred public API | `#rawmongo` and verified `#rawmongo/*` public subpaths |
| Low-level driver API | `MongoClient`, `Db`, `Collection`, `Admin`, cursor, topology, pool and wire types |
| ORM API | `Model`, `Mongo`, `QueryBuilder`, relations, repositories, factories, tenancy |
| Enterprise persistence API | `UnitOfWork`, `DomainEvent`, `AuditTrail`, `RawMongoAuditLedger`, `OutboxDispatcher` |
| Framework alias | Foundation bindings and `app.mongo()` / `app.db()` |
| Testing API | `#rawmongo/testing` memory and scripted implementations |
| Data Studio API | `#rawmongo/studio` contracts, analyzers, generators, manager and server |
| Compatibility wrapper | Foundation `MongoServiceProvider`; `operation/context.js`, `operation/deadline.js` |
| Deprecated path | `operation/operation_executor.js` |
| Internal implementation | Files outside root/public entrypoints and Studio entrypoint |
| Inactive copy | Older duplicate source or overlay snapshots not selected by current imports/tests |

The audit retains import/reflection reports and exact current command descriptors under `source-audit/`. It also records source gaps—missing framework import-map evidence, absent RawBSON package targets, missing Data Studio config, and a few implementation inconsistencies—in [Known Source Gaps](docs/KNOWN_SOURCE_GAPS.md). Those gaps are not filled with generic MongoDB-driver assumptions.


## 2. Raw BSON, Driver, ORM, Enterprise, Schema, and Studio Boundaries

RawMongo is six cooperating layers, not one interchangeable API:

```text
A  Raw BSON       binary values, EJSON, views, streams, budgets, arenas, workers
B  Core Driver    MongoClient, Db, Collection, cursors, sessions, topology, pools
C  ORM            Model, QueryBuilder, relations, repositories, factories, tenancy
D  Enterprise     UnitOfWork, identity map, domain events, audit, outbox
E  Schema         desired state, inspection, plans, synchronization, migrations
F  Data Studio    contracts, graphs, drift, plans, stories, snapshots, operations
```

Choose the highest layer that expresses the application intent without discarding needed control. Use BSON directly for binary/codec work, the driver for precise command or topology control, the ORM for application models, enterprise persistence for atomic aggregate workflows, schema tooling for deployment state, and Studio for design/diagnosis. A Studio contract is not a runtime model, and a low-level collection command is not automatically the preferred ORM route.

See [Architecture](docs/ARCHITECTURE.md) for the full execution and commit-boundary diagrams.


## 3. Verified Public APIs, Imports, Exports, and Bindings

The cookbook verifies the root RawMongo surface plus public subpaths for core, driver, ORM, enterprise, migrations, GridFS, observability, extensions, integrations, testing, config, console and compatibility. It verifies the RawBSON root plus EJSON, document, stream, RawMongo, security, memory, workers and testing adapters.

```js
import { MongoClient } from '#rawmongo';
import { Model, QueryBuilder } from '#rawmongo/orm';
import { UnitOfWork } from '#rawmongo/enterprise';
import { MemoryMongoClient } from '#rawmongo/testing';
import { installDataStudio } from '#rawmongo/studio';
import BSON, { EJSON } from '#bson';
```

The exact export names and reflected methods are in [Public API Reference](docs/PUBLIC_API_REFERENCE.md). The exact Foundation and standalone service keys are in [Service Bindings](docs/SERVICE_BINDINGS.md). The Foundation application helpers are `app.mongo()` and `app.db(name)`; they are framework conveniences, not global standalone state.

The cookbook’s import map is package-local because the requested current framework `package.json` was not independently present. Reconcile these aliases with the real application before copying examples.


## 4. Environment and Dotenv Layering

Connection identity and credentials belong to `config/database.js`; RawMongo runtime policy belongs to `config/rawmongo.js`; BSON behavior belongs to `config/bson.js`. The source-read key inventory contains 20 database keys, 207 RawMongo keys, and 30 BSON keys. The supplied development baseline contributes 69 keys.

Precedence:

```text
.env < .env.d/*.env < environment < local < environment-local < secret < process.env
```

Use `env/.env.example` as the safe baseline and select a topology-specific profile only for its matching validation suite. Production credentials, TLS keys, audit keys and field-protection keys remain unset in shared files. Full ownership and key lists are in [Environment Reference](docs/ENVIRONMENT_REFERENCE.md).


## 5. Compatibility, Production, and Strict Profiles

| Profile | Topology engine | Retry defaults | Wire hardening | Observability | Destructive policy |
|---|---|---|---|---|---|
| compat | auto | off | checksum/strict flags/segmented wire off | metrics; tracing/flight off | allow |
| enterprise | SDAM | reads+writes on | checksum+strict flags+segmented wire | tracing+flight on | audit |
| production | SDAM | reads+writes on | enterprise defaults with tighter operational limits | bounded production history | audit |
| strict | SDAM | reads+writes on | strict limits and deadlines | bounded; cardinality errors | require |

`compat` preserves historical behavior and is the migration starting point. `enterprise` enables SDAM, retry defaults, checksum verification, segmented wire messages, tracing, the flight recorder, larger bounded pools and audit-oriented destructive intent. `production` tightens operational bounds while retaining additive compatibility. `strict` applies shorter deadlines, lower memory/concurrency limits, disabled cursor prefetch, required destructive intent and metrics-cardinality errors.

Profiles do not grant topology capabilities. A strict client connected to a standalone server still cannot be treated as transaction-capable.


## 6. 60-Second RawMongo Quick Start

**Layer B — Core Driver. Topology-gated.**

```js
import { MongoClient } from '#rawmongo';

const uri = process.env.RAWMONGO_INTEGRATION_URI || process.env.MONGO_URI;
if (!uri) throw new Error('Set RAWMONGO_INTEGRATION_URI or MONGO_URI.');

const client = new MongoClient(uri, { profile: 'enterprise' });

try {
  await client.connect();
  const db = client.db(process.env.RAWMONGO_DATABASE || 'rawnode');
  const result = await db.command({ ping: 1 });
  console.log(result);
} finally {
  await client.close({ force: true });
}
```

Run the complete asserted version with:

```bash
node examples/009-mongoclient-quick-start/index.js
```

Without a URI, the example emits a structured skip. That is deliberate: connection correctness cannot be proved against a nonexistent server.


## 7. BSON Types, EJSON, Views, Streaming, and Security

RawBSON provides BSON value types (`ObjectId`, `Decimal128`, `Long`, `Timestamp`, `Double`, `Int32`, `UUID`, `Binary`, `MinKey`, `MaxKey`), synchronous and asynchronous encode/decode, EJSON, on-demand document/array/element views, streaming encode/decode/framing, byte arenas and leases, worker pools, security budgets, metrics/health, and a RawMongo `OP_MSG` codec.

Use views when reading only a subset of a large document; use streams when documents arrive incrementally; use leased buffers and `release()` when the API returns ownership; use workers only for workloads that justify transfer/coordination overhead. Production/strict profiles impose depth, key, string, binary, document, message and work-unit budgets.

Runnable sequence: [002 BSON Primitives](examples/002-bson-primitives/README.md), [003 BSON Serialize and Deserialize](examples/003-bson-serialize-and-deserialize/README.md), [004 EJSON](examples/004-ejson/README.md), [005 BSON Security Budgets](examples/005-bson-security-budgets/README.md), [006 BSON Document Views](examples/006-bson-document-views/README.md), [007 BSON Streaming](examples/007-bson-streaming/README.md), [008 BSON RawMongo Codec](examples/008-bson-rawmongo-codec/README.md).


## 8. MongoClient, URI, Authentication, TLS, and Pooling

`MongoClient` owns topology, pools, sessions, operation execution, metrics, tracing, flight recorder and shutdown. URI parsing/redaction must occur before logging. Authentication surfaces include SCRAM-SHA-256, SCRAM-SHA-1, X.509 and PLAIN, selected through current URI/options and mechanism registry. TLS policy validates trust/identity options and supports context rotation under runtime policy.

Pool safety is bounded by min/max size, max connecting, wait-queue timeout/size, idle timeout, in-flight limits, outbound item/byte ceilings and hierarchical client/pool memory budgets. Raising `maxPoolSize` is not a substitute for closing cursors or fixing slow queries.

Examples: [009 MongoClient Quick Start](examples/009-mongoclient-quick-start/README.md), [011 URI Resolution and Redaction](examples/011-uri-resolution-and-redaction/README.md), [012 Authentication](examples/012-authentication/README.md), [013 TLS](examples/013-tls/README.md), [014 Connection Pool](examples/014-connection-pool/README.md). Authentication and TLS execute only with their matching integration URIs and trust material.


## 9. Topology, Read Preference, Concerns, and Server Selection

The SDAM topology layer distinguishes standalone, replica-set-with-primary, replica-set-without-primary, sharded, load-balanced and direct modes. Selection combines command requirements, read preference, tag sets, maximum staleness, local threshold/latency window, operation count and transaction pinning.

Read preference is a workload decision, not a performance decoration. Secondary reads may return data with different freshness; pair them with an explicit read concern and business tolerance. Write concern controls acknowledgement durability and latency. Transactions and writes requiring a primary override unsuitable preferences.

See [015 Topology and Server Selection](examples/015-topology-and-server-selection/README.md), [038 Read and Write Concerns](examples/038-read-and-write-concerns/README.md) and [Topology Matrix](docs/TOPOLOGY_MATRIX.md).


## 10. Operation Context, Deadlines, Cancellation, Delivery, and Retry

Every operation should carry one stable context and one absolute deadline through server selection, checkout, connect, socket I/O, retries and backoff. `Deadline.from({ timeoutMS, signal })` preserves cancellation and can derive capped child phase options.

Delivery states are:

```text
notAdmitted → queued → written → possiblyExecuted
                               ↘ serverRejected
                               ↘ acknowledged
                               ↘ outcomeUnknown
```

`acknowledged` prohibits database-command retry. `outcomeUnknown` requires reconciliation. Retry eligibility combines command descriptor, session/transaction state, error labels/codes, delivery state, idempotency/statement identity, shared deadline and retry budget. Post-ack cache, codec, observer or callback errors retain `committed: true` and cannot replay the command.

Examples: [016 Operation Context](examples/016-operation-context/README.md), [017 Deadlines and Cancellation](examples/017-deadlines-and-cancellation/README.md), [018 Delivery States](examples/018-delivery-states/README.md), [019 Retries](examples/019-retries/README.md). Fault invariants: [Failure Injection](docs/FAILURE_INJECTION.md).


## 11. Database and Collection CRUD

`Db` provides collection/admin/command access. `Collection` covers insert, find, count/distinct, update/replace, delete, find-and-modify, bulk, index, search-index, validation/statistics and watch operations. The current write-result normalization preserves acknowledgement, inserted IDs/counts, matched/modified/upserted/deleted counts, raw result metadata and structured write errors.

Use stable `_id` or an application idempotency key for externally retried workflows. Distinguish replacement documents from update operators/pipelines. Never pass an unrestricted filter to destructive bulk operations in production without explicit intent and an affected-record limit.

Examples: [020 Database and Collection Basics](examples/020-database-and-collection-basics/README.md), [021 Insert Operations](examples/021-insert-operations/README.md), [022 Read Operations](examples/022-read-operations/README.md), [023 Update Operations](examples/023-update-operations/README.md), [024 Delete Operations](examples/024-delete-operations/README.md), [025 Find-and-Modify Operations](examples/025-find-and-modify-operations/README.md), [026 Bulk Writes](examples/026-bulk-writes/README.md).


## 12. Cursors, Streaming, Pagination, Aggregation, and Bulk Writes

Cursors are resources. Consume with `for await`, bounded `take`, `stream`, chunking or cursor pagination and close early when stopping. `toArraySafe()`/bounded collection policies are preferable to unbounded materialization in request paths. Cursor state tracks initialization, server cursor ID, current batch, queued operations, close/exhaustion and optional prefetch.

Bulk planning respects negotiated BSON object size, message size and write-batch count while retaining original operation indices. Ordered mode stops at the first failure; unordered mode can continue compatible batches and must report partial results accurately.

Examples: [027 Cursors](examples/027-cursors/README.md), [028 Bounded Array Collection](examples/028-bounded-array-collection/README.md), [029 Cursor Streaming](examples/029-cursor-streaming/README.md), [030 Pagination](examples/030-pagination/README.md), [031 Aggregation](examples/031-aggregation/README.md), [032 Query Plan Guarding](examples/032-query-plan-guarding/README.md), [026 Bulk Writes](examples/026-bulk-writes/README.md).


## 13. Indexes, Admin, Search Indexes, and Query Plans

Use collection index APIs for create/list/drop/sync operations and `Admin` for deployment-level commands. Search-index methods are present, but server/product support must be confirmed before use. Query budgets can require an index, reject collection scans, cap examined documents/keys, cap server execution time and reject blocking sorts.

Data Studio’s plan analyzer should parse actual explain structures and report evidence—winning plan, examined/returned ratio, keys, sort/fetch behavior and execution time. Index advice must account for tenant and soft-delete predicates, relation keys, collation and equality-sort-range ordering.

Examples: [032 Query Plan Guarding](examples/032-query-plan-guarding/README.md), [033 Index Management](examples/033-index-management/README.md), [034 Search Index APIs](examples/034-search-index-apis/README.md), [035 Admin API](examples/035-admin-api/README.md), [093 Query Plan Analysis](examples/093-query-plan-analysis/README.md).


## 14. Sessions, Transactions, and Change Streams

Sessions own server-session checkout, transaction numbers, causal/snapshot metadata and pinned resources. Always end explicitly or use the client helpers that own cleanup.

Transactions require a capable replica set or sharded deployment. Put every operation in the callback on the supplied session. RawMongo separates confirmed database commit from post-commit callbacks; an after-commit failure must never make the application callback run again after a confirmed commit.

Change streams require topology support. Persist resume tokens/checkpoints deliberately, bound resume attempts and treat history loss as a terminal recovery event rather than silently skipping an interval.

Examples: [036 Sessions](examples/036-sessions/README.md), [037 Transactions](examples/037-transactions/README.md), [038 Read and Write Concerns](examples/038-read-and-write-concerns/README.md), [039 Change Streams](examples/039-change-streams/README.md).


## 15. GridFS

`GridFSBucket` provides streaming upload/download, metadata, rename/delete, index preparation, integrity checks and orphan inspection/repair. Configure chunk size, batch byte ceiling and concurrent chunks to fit total client memory and server limits.

Pipe streams with error/abort handling. On interrupted upload, inspect metadata/chunks before deleting anything. On download abort, destroy/close the stream so its cursor and connection can return to the pool.

Examples: [040 GridFS Upload](examples/040-gridfs-upload/README.md), [041 GridFS Download](examples/041-gridfs-download/README.md), [042 GridFS Integrity and Repair](examples/042-gridfs-integrity-and-repair/README.md).


## 16. Models, Attributes, Hooks, Casts, and Serialization

A `Model` binds collection/database context, schema, casts, defaults, fillable/guarded fields, hidden/visible/appended values, timestamps, soft deletes, tenant/version identity, hooks/plugins/scopes and field protection. Current instance access is reliably expressed through `get(path)` and `set(path, value)`.

Hydrated database documents use `new ModelClass(document, { exists: true })` internally. New models validate/cast/default according to schema and strategy. Dirty tracking compares original/current state and persistence builds partial `$set/$unset/$inc/$push/$pull/$addToSet` mutations. Optimistic concurrency adds the version to the identity filter and increments atomically.

Hook nuance: promise-style hooks can be zero-argument methods using `this`; one-argument hooks are callback middleware receiving `next`.

Examples: [043 Basic Model](examples/043-basic-model/README.md), [044 Model Creation and Persistence](examples/044-model-creation-and-persistence/README.md), [045 Model Schema, Casts, and Defaults](examples/045-model-schema-casts-and-defaults/README.md), [046 Mass Assignment](examples/046-mass-assignment/README.md), [047 Model Attributes and Serialization](examples/047-model-attributes-and-serialization/README.md), [048 Model Dirty Tracking](examples/048-model-dirty-tracking/README.md), [049 Atomic Model Mutations](examples/049-atomic-model-mutations/README.md), [050 Model Hooks](examples/050-model-hooks/README.md), [051 Model Plugins and Extensions](examples/051-model-plugins-and-extensions/README.md).


## 17. QueryBuilder, Scopes, Macros, and Caching

`QueryBuilder` composes application predicates separately from protected tenant/soft-delete/global predicates and compiles them through `QueryAst`. It supports conditions, groups, projections, sort, pagination, aggregation, relation loading/counts, mutations, explain/budgets and caching.

Use `.fork()` for independent branches. Do not assume `.immutable()` alone makes every subsequent fluent call a persistent functional chain. Register macros/scopes during boot and freeze registries under production policy.

Query caching must derive deterministic fingerprints, clone according to policy, bound value sizes and invalidate after commit. Inside a transaction, collect invalidation tags and apply them only after confirmed commit; discard them on rollback. Stampede protection must have bounded waiters/deadlines.

Examples: [052 QueryBuilder Quick Start](examples/052-querybuilder-quick-start/README.md), [053 Advanced Query Conditions](examples/053-advanced-query-conditions/README.md), [054 Query Builder Mutation](examples/054-query-builder-mutation/README.md), [055 Scopes](examples/055-scopes/README.md), [056 Query Macros](examples/056-query-macros/README.md), [057 Immutable Query Builders](examples/057-immutable-query-builders/README.md), [058 Query Caching](examples/058-query-caching/README.md), [059 Cache Stampede Protection](examples/059-cache-stampede-protection/README.md).


## 18. Relationships, Repositories, and Tenancy

Relations cover one-to-one, one-to-many, belongs-to, many-to-many, through and polymorphic definitions plus eager loading, counts and existence. Request-scoped batching deduplicates keys and records evidence-backed N+1 diagnostics.

`MongoRepository` encapsulates model-oriented queries. `TenantMongoRepository` and `TenantContext` enforce tenant predicates/assignment. The exact context call is:

```js
await TenantContext.run('tenant-a', async () => {
  // TenantContext.get() === 'tenant-a'
}, { actorId: 'user-1' });
```

Every instance mutation should use the central identity filter: primary key, tenant key, optimistic version, discriminator and relevant deleted state. A cross-tenant mismatch must not collapse into a successful `_id`-only write.

Examples: [060 One-to-One and One-to-Many Relationships](examples/060-one-to-one-and-one-to-many-relationships/README.md), [061 Many-to-Many Relationships](examples/061-many-to-many-relationships/README.md), [062 Through and Polymorphic Relationships](examples/062-through-and-polymorphic-relationships/README.md), [063 Relation Counts and Existence](examples/063-relation-counts-and-existence/README.md), [064 N+1 Avoidance](examples/064-n-1-avoidance/README.md), [065 Repositories](examples/065-repositories/README.md), [066 Tenant Repository](examples/066-tenant-repository/README.md), [067 Tenant Context](examples/067-tenant-context/README.md).


## 19. Factories, Faker, and Validator Integration

RawMongo factories provide model construction, states, sequences and persistence callbacks. Data Studio adds deterministic preview, story and seed safety surfaces. RawNode Faker is optional: inject it when installed, but do not make persistence correctness depend on generated data.

RawMongo’s native validator remains authoritative for model schema and database safety. `RawNodeValidatorAdapter` is an extension path for the framework Validator manager. Validate untrusted request input at the HTTP boundary, then let model/database validation enforce persistence invariants again.

Examples: [068 Model Factories](examples/068-model-factories/README.md), [069 Faker Integration](examples/069-faker-integration/README.md), [070 RawNode Validator Integration](examples/070-rawnode-validator-integration/README.md), [094 Factory Preview and Deterministic Seeds](examples/094-factory-preview-and-deterministic-seeds/README.md).


## 20. Unit of Work, Domain Events, Audit, and Outbox

`UnitOfWork` tracks aggregate identity, capacity, mutations and events and executes within a session/transaction where supported. Identity-map limits prevent long-lived requests/workers from retaining unbounded models. Flush planning should preserve insert/update/relation/delete dependencies.

`DomainEvent` records aggregate, event, payload and metadata. The transactional outbox persists delivery intent in the same transaction as domain state, then a fenced dispatcher claims, renews, retries and dead-letters outside the transaction. Tamper-evident audit uses a purpose-specific key, stream sequence and chained integrity metadata; required audit should be transactionally coupled to the write.

The authoritative database commit occurs before post-commit callbacks. Callback/cache/publication failure is a post-commit failure, not proof that the database rolled back.

Examples: [071 Unit of Work](examples/071-unit-of-work/README.md), [072 Domain Events](examples/072-domain-events/README.md), [073 Transactional Outbox](examples/073-transactional-outbox/README.md), [074 Audit Trail](examples/074-audit-trail/README.md); complete workflow: [commerce platform](applications/multi-tenant-commerce/README.md).


## 21. Desired-State Schema and Migration Tooling

`RawMongoSchemaDefinition`, `Schema`, `SchemaManager`, `Blueprint`, `SchemaLoader` and `SchemaSynchronizer` express desired collections, validators, options and indexes. Inspection normalizes server metadata before diffing. Plans classify create/online/backfill/review/rebuild/destructive/unsupported work.

`Migrator` provides discovery, checksums, batches, status, rollback/reset/refresh, execution journals and distributed lease/fencing. Online migrations progress through planned, preflight, expand, backfill, verify, activate, contract and completion phases. Durable backfills persist checkpoints and assert ownership before writes.

`Blueprint.export()` returns index specifications; the collection name is `blueprint.collectionName`.

Examples: [075 Desired-State Schema](examples/075-desired-state-schema/README.md), [076 Schema Inspection](examples/076-schema-inspection/README.md), [077 Schema Planning](examples/077-schema-planning/README.md), [078 Safe Schema Synchronization](examples/078-safe-schema-synchronization/README.md), [079 Creating a Migration](examples/079-creating-a-migration/README.md), [080 Running Migrations](examples/080-running-migrations/README.md), [081 Fenced Migration Lease](examples/081-fenced-migration-lease/README.md), [082 Migration Checksum Divergence](examples/082-migration-checksum-divergence/README.md), [083 Schema Generation](examples/083-schema-generation/README.md).


## 22. Data Studio

Data Studio is a design and operations control plane, not a replacement runtime ORM. It discovers/validates model, schema, relation, factory, seed, query, migration, backfill, story and observer contracts; builds manifests; analyzes parity, drift, index coverage, relations and explain plans; previews factories/stories; manages snapshots; and exposes guarded local operations.

Use `installDataStudio()` to obtain the manager, call `discover()`/analysis methods, and call `close()`. `DataStudioServer` exposes direct `host`, `readOnly` and `allowRemote` properties; production should remain loopback-only and read-only unless authorization, CSRF/same-origin, mutation capabilities, limits and audit are supplied.

The current missing config import and snapshot comparison defect are documented rather than hidden. Examples: [089 Data Studio Installation](examples/089-data-studio-installation/README.md), [090 Data Studio Model Contract](examples/090-data-studio-model-contract/README.md), [091 Data Studio Linting](examples/091-data-studio-linting/README.md), [092 Schema Drift and Index Coverage](examples/092-schema-drift-and-index-coverage/README.md), [093 Query Plan Analysis](examples/093-query-plan-analysis/README.md), [094 Factory Preview and Deterministic Seeds](examples/094-factory-preview-and-deterministic-seeds/README.md), [095 Data Stories and Snapshots](examples/095-data-stories-and-snapshots/README.md), [096 Data Studio Manifest](examples/096-data-studio-manifest/README.md), [097 Data Studio Cache and Outbox Diagnostics](examples/097-data-studio-cache-and-outbox-diagnostics/README.md), [098 Local Data Studio](examples/098-local-data-studio/README.md). Exact 88 commands: [Command Reference](docs/COMMAND_REFERENCE.md).


## 23. RawNode Framework and HTTP Integration

The Foundation provider registers the manager, clients, database/collection/admin/schema/migration/GridFS/session/transaction/watch helpers, health/metrics/doctor services, request context middleware, BSON/RawMongo surfaces and console commands. `app.mongo()` returns the manager; `app.db(name)` resolves a database through it.

HTTP controllers should validate request data, derive authorization/tenant context from trusted middleware, call a repository/service, map structured RawMongo errors, and avoid leaking raw server errors or credentials. Request cancellation should flow into RawMongo operation signals/deadlines.

The complete route/controller/service example is [099 HTTP CRUD API](examples/099-http-crud-api/README.md) and the article application under `applications/article-platform`.


## 24. Auth, Access, Session, Live, Editor, and Events Integration

Authentication finds the principal; Access/Gate decides authorization; Session supplies request state; RawMongo enforces database identity/tenant/version constraints. Do not treat possession of an `_id` as authorization.

Events may receive post-commit domain/outbox notifications. Redis may bridge cache invalidation, cluster coordination or durable event transport, but MongoDB remains the durable outbox source in that pattern. Live dashboards should project change-stream/outbox events and own their resume/checkpoint state. Editor persistence should use optimistic operation/version identity and outbox/realtime projection rather than direct unversioned document overwrite.

The source-audited integration modules are retained under `source-audit/integrations/`. Examples: [070 RawNode Validator Integration](examples/070-rawnode-validator-integration/README.md), [099 HTTP CRUD API](examples/099-http-crud-api/README.md), [100 Live Dashboard with Change Streams](examples/100-live-dashboard-with-change-streams/README.md) and all three complete applications.


## 25. Security and Failure-Injection Examples

Security controls include URI/command redaction, blocked object keys/path validation, strict wire flags/checksums, BSON/transport/resource budgets, bounded queues, field protection, tenant isolation, optimistic concurrency, destructive intent, audit chains, lease fencing and registry freezing.

Fault tests must assert phase, delivery, committed/retryable status and cleanup. They must cover pre-write, during-write, post-write, post-ack, topology, pool, transaction, cursor, change stream, GridFS, migration/backfill, tenant and audit failures.

See [005 BSON Security Budgets](examples/005-bson-security-budgets/README.md), [018 Delivery States](examples/018-delivery-states/README.md), [019 Retries](examples/019-retries/README.md), [032 Query Plan Guarding](examples/032-query-plan-guarding/README.md), [042 GridFS Integrity and Repair](examples/042-gridfs-integrity-and-repair/README.md), [059 Cache Stampede Protection](examples/059-cache-stampede-protection/README.md), [067 Tenant Context](examples/067-tenant-context/README.md), [074 Audit Trail](examples/074-audit-trail/README.md), [081 Fenced Migration Lease](examples/081-fenced-migration-lease/README.md), [082 Migration Checksum Divergence](examples/082-migration-checksum-divergence/README.md), [087 Structured Errors](examples/087-structured-errors/README.md) and [Failure Injection Runbook](docs/FAILURE_INJECTION.md).


## 26. Metrics, Health, Diagnostics, and Console Commands

`RawMongoMetrics` records bounded counters/gauges/histograms and renders Prometheus text through `prometheus()`. High-cardinality operation/request/tenant/document identifiers belong in traces or the bounded flight recorder, not metric labels. `RawMongoTracer` and `RawMongoFlightRecorder` expose phase-level latency and recent redacted evidence.

Health distinguishes liveness, readiness and deep connectivity. The exact command inventory is 23 RawMongo commands plus 88 Data Studio commands, retained in [Command Reference](docs/COMMAND_REFERENCE.md).

Operational examples: [084 RawMongo Doctor](examples/084-rawmongo-doctor/README.md), [085 Metrics](examples/085-metrics/README.md), [086 Health and Readiness](examples/086-health-and-readiness/README.md), [087 Structured Errors](examples/087-structured-errors/README.md), [088 Extension Registries](examples/088-extension-registries/README.md).


## 27. Testing and Topology Validation

The package executes source, import, public-surface, zero-dependency, example, vendor enterprise, failure-injection, active-handle, contract and application tests offline. It provides four environment-gated live suites for standalone-or-better, replica set, sharded and TLS/auth deployments.

The latest offline example report is **100/100 successful**, with **12 structured topology skips**. A skip is recorded as an external requirement, not converted into a pass. See [Testing](docs/TESTING.md) and [Topology Matrix](docs/TOPOLOGY_MATRIX.md).

```bash
node tools/validate.mjs
node --test tests/integration/*.test.mjs
```


## 28. Complete Article Platform

`applications/article-platform` is a complete model-oriented HTTP system with `User`, `Article`, `Tag` and `Comment` models; repositories; article service; controller; provider; routes; migration; desired-state schema; factory; deterministic seed and tests.

It demonstrates model schemas, fillable/hidden values, relationships, repository/service separation, publication state, HTTP response mapping and deterministic cleanup. Its default runnable validation uses `MemoryMongoClient`; replace the test client with the Foundation-managed client for deployment.

Run:

```bash
node applications/article-platform/src/index.js
node --test applications/article-platform/tests/*.test.mjs
```

See [Article Platform](applications/article-platform/README.md).


## 29. Complete Multi-Tenant Commerce Platform

`applications/multi-tenant-commerce` demonstrates tenant-scoped `Product`, `Inventory`, `Order` and `OrderItem` models; tenant repositories; checkout Unit of Work; optimistic identity; field protection; domain events; transactional outbox; audit-ready metadata; controller/routes; migration/schema and tests.

`TenantContext.run(tenantId, callback, options)` is used at the service boundary. The memory test setup adds an explicitly test-only `withTransaction` convenience adapter; production uses the real client’s transaction helper and requires a transaction-capable topology.

Run:

```bash
node applications/multi-tenant-commerce/src/index.js
node --test applications/multi-tenant-commerce/tests/*.test.mjs
```

See [Multi-Tenant Commerce](applications/multi-tenant-commerce/README.md).


## 30. Complete Enterprise Operations Platform

`applications/enterprise-operations` composes Data Studio contracts, schema/index/plan analysis, durable backfill definition, change-stream projection bridge, RawMongo metrics, tracing, flight recorder, doctor output, local read-only Studio, migration/schema and tests.

The memory client cannot truthfully report a live SDAM topology, so doctor output may be degraded in offline execution. The application asserts structure and cleanup without pretending that memory readiness is live database readiness.

Run:

```bash
node applications/enterprise-operations/src/index.js
node --test applications/enterprise-operations/tests/*.test.mjs
```

See [Enterprise Operations](applications/enterprise-operations/README.md).


## 31. Benchmarks

The cookbook benchmark is a local zero-dependency microbenchmark. It records Node/V8/platform/CPU count, warmup/iteration counts, throughput, p50/p95/p99 latency, event-loop delay and memory deltas. It makes no comparison claim against another driver or framework.

| Scenario | Iterations | ops/s | p50 ms | p95 ms | p99 ms |
|---|---|---|---|---|---|
| 01-bson-serialize-small | 200 | 91232.05 | 0.0116 | 0.0143 | 0.0341 |
| 02-bson-deserialize-small | 200 | 131402.76 | 0.0068 | 0.0081 | 0.0422 |
| 03-bson-ejson-roundtrip | 200 | 77261.87 | 0.0117 | 0.0138 | 0.0294 |
| 04-bson-size-calculation | 200 | 282302.06 | 0.0028 | 0.0043 | 0.0067 |
| 05-wire-opmsg-encode | 200 | 104831.75 | 0.0073 | 0.0183 | 0.0343 |
| 06-wire-opmsg-decode | 200 | 74364.70 | 0.0072 | 0.0128 | 0.0442 |
| 07-bson-segmented-opmsg | 200 | 37556.08 | 0.0222 | 0.0447 | 0.0774 |
| 08-memory-insert-one | 200 | 33221.72 | 0.0240 | 0.0384 | 0.0576 |
| 09-memory-find-one | 200 | 9797.25 | 0.0917 | 0.1490 | 0.2852 |
| 10-memory-update-one | 200 | 221917.21 | 0.0043 | 0.0047 | 0.0052 |
| 11-query-ast-compile | 200 | 37901.92 | 0.0193 | 0.0472 | 0.0787 |
| 12-query-builder-compile | 200 | 39400.65 | 0.0234 | 0.0295 | 0.0633 |
| 13-model-hydration | 200 | 878665.13 | 0.0010 | 0.0012 | 0.0014 |
| 14-model-validation-and-make | 200 | 682302.77 | 0.0010 | 0.0014 | 0.0054 |
| 15-repository-query | 200 | 55436.66 | 0.0147 | 0.0184 | 0.0767 |
| 16-tenant-context | 200 | 411048.15 | 0.0023 | 0.0026 | 0.0029 |
| 17-unit-of-work-plan | 200 | 184267.43 | 0.0052 | 0.0058 | 0.0063 |
| 18-field-protection | 200 | 15038.07 | 0.0604 | 0.1075 | 0.1470 |
| 19-audit-seal-verify | 200 | 34296.38 | 0.0256 | 0.0345 | 0.0760 |
| 20-metrics-record | 200 | 166652.78 | 0.0059 | 0.0063 | 0.0071 |
| 21-trace-and-flight | 200 | 69640.31 | 0.0124 | 0.0203 | 0.0583 |
| 22-schema-and-plan-analysis | 200 | 26332.16 | 0.0326 | 0.0526 | 0.1246 |

Reproduce with:

```bash
BENCH_ITERATIONS=2000 BENCH_WARMUP=200 node benchmarks/run.mjs
```

Results vary by hardware, Node/V8, BSON profile and process state. Live MongoDB benchmarks must additionally record server version/topology, network, document size, pool size, concurrency, concerns and warm/cold cache state. Full data: [benchmark report](benchmarks/RESULTS.md).


## 32. Production Deployment Guide

Deployment is topology-, policy- and capacity-driven:

1. Choose standalone/replica set/sharded guarantees explicitly.
2. Put credentials and TLS material in secret sources.
3. calculate total pools across every process/server/deployment overlap.
4. apply additive control-plane migrations.
5. inspect and approve schema/index plans.
6. expose lightweight liveness and workload-aware readiness.
7. stop admission, drain workers/streams/pools and flush evidence on shutdown.
8. use expand/backfill/verify/activate/contract for online changes.
9. keep Data Studio protected and read-only by default.
10. restore-test backups and verify indexes, migrations, audit and outbox state.

The executable checklist and incident procedures are in [Production Deployment](docs/PRODUCTION_DEPLOYMENT.md) and [Operational Runbook](docs/OPERATIONS_RUNBOOK.md).


## 33. API-to-Example Index

The complete index maps all 100 examples, every current RawMongo root export and every current RawBSON root export to the most relevant runnable example family:

- [Complete API-to-Example Index](docs/API_TO_EXAMPLE_INDEX.md)
- [Public API Reference](docs/PUBLIC_API_REFERENCE.md)
- [Examples Matrix](docs/EXAMPLES_MATRIX.md)

The index is navigational. A symbol listed under a low-level example is not thereby promoted to a preferred application import.


## 34. Validation Status and External Requirements

Offline validation in this package covers all 100 examples, current vendor enterprise tests, failure and cleanup invariants, three complete applications, imports, source syntax, package surfaces and zero-dependency checks. `VALIDATION_REPORT.json` is regenerated by `node tools/validate.mjs`.

External requirements remain:

- a live standalone-or-better MongoDB URI for CRUD/readiness;
- a replica set for transaction/change-stream validation;
- a sharded URI for mongos validation;
- a TLS/auth URI and trust material;
- the actual current application `package.json` to reconcile framework aliases;
- corrected upstream RawBSON package targets for an installed-package consumer gate;
- a live workload benchmark before publishing performance claims.

See [Acceptance Matrix](docs/ACCEPTANCE_MATRIX.md). Topology-gated and qualified items remain visibly labeled.


## 35. Final Usage Checklist

- [ ] Select the correct layer and public subpath.
- [ ] Reconcile cookbook aliases with the application import map.
- [ ] Keep credentials in `database.js`/secret sources and policy in `rawmongo.js`.
- [ ] Choose topology from required guarantees, then verify negotiated capabilities.
- [ ] Set absolute deadlines and propagate cancellation.
- [ ] Treat delivery and commit states as authoritative; reconcile outcome-unknown writes.
- [ ] Close clients, sessions, cursors, change streams and GridFS streams.
- [ ] Use bounded cursor/stream consumption and calculate process-wide pool/memory budgets.
- [ ] Enforce tenant/version identity on every mutation.
- [ ] Validate at request, model and database boundaries.
- [ ] Apply cache invalidation, events and outbox work after confirmed commit.
- [ ] Use purpose-separated field-protection and audit keys.
- [ ] Plan schema changes; require intent/approval for destructive work.
- [ ] Fence migration/backfill/outbox ownership.
- [ ] Freeze extension registries in production/strict policy.
- [ ] Keep Studio loopback-only/read-only unless fully authorized and audited.
- [ ] Run offline validation and every topology-specific suite required by deployment.
- [ ] Reproduce benchmarks on deployment-representative infrastructure.
- [ ] Build and verify the SHA-256 manifest.
- [ ] Review [Known Source Gaps](docs/KNOWN_SOURCE_GAPS.md) before release.

