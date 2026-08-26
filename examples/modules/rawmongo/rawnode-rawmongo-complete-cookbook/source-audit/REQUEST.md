

You are the Lead Architect, Principal Maintainer, Database Engineer, and Documentation Author for **RawNode RawMongo**, also known as **rawnode-rawmongo**.

Using the **latest uploaded source files as the sole source of truth**, create the definitive RawMongo handbook, cookbook, examples suite, integration guide, operational runbook, and production-deployment manual—from the smallest BSON and MongoDB connection example through a complete multi-tenant, transactional, event-driven enterprise application.

The primary authoritative sources include:

* `rawnode-src-rawmongo-full-code.txt`
* `rawnode-src-bson-full-code.txt`
* the latest `config/rawmongo.js`
* the latest `config/database.js`
* the latest `config/bson.js`
* the current `RawMongoServiceProvider`
* the current Foundation Mongo/RawMongo integration
* the current framework `package.json`
* all current RawMongo public subpath entrypoints
* all current BSON public subpath entrypoints
* all current RawMongo migrations, schema definitions, generators, tests, benchmarks, type declarations, compatibility manifests, and examples
* all current Data Studio source files
* the current RawNode Cache, Redis, Events, Validator, Faker, Auth, Access, Session, HTTP, Live, SDSPA, Editor, FS, Console, Config, Dotenv, Logger, Test, and Foundation modules wherever their real APIs materially affect RawMongo
* the supplied `.env.dev/41-live-rawmongo.env`

Do not rely on older uploads, remembered APIs, generic MongoDB-driver knowledge, Mongoose conventions, Prisma conventions, TypeORM conventions, or methods that merely seem likely to exist.

Every import, export, constructor, method, option, result shape, error code, event, metric, service binding, command, environment variable, topology requirement, and cleanup contract must be verified against the latest source before it appears in an example.

# Primary Objective

Create a complete progressive learning and operations system covering these RawMongo layers:

```text
Raw BSON
    BSON primitives
    serialization and deserialization
    EJSON
    document and array views
    on-demand decoding
    streaming codecs
    security budgets
    memory arenas
    workers
    RawMongo wire integration

RawMongo Core Driver
    MongoClient
    Db
    Collection
    Admin
    cursors
    sessions
    transactions
    change streams
    GridFS
    wire protocol
    topology
    authentication
    TLS
    connection pools

RawMongo Operation Runtime
    operation context
    deadlines
    cancellation
    admission control
    delivery states
    retry classification
    idempotency
    write-result normalization
    metrics
    redaction

RawMongo ORM
    Model
    Mongo facade
    QueryBuilder
    schemas
    casts
    hooks
    virtuals
    mass assignment
    serialization
    soft deletion
    scopes
    macros
    relationships
    repositories
    factories
    validation
    caching
    tenancy

RawMongo Enterprise Persistence
    Unit of Work
    identity map
    domain events
    audit trail
    outbox
    optimistic concurrency
    transaction boundaries
    post-commit callbacks
    failure recovery

RawMongo Database Management
    desired-state schemas
    collection inspection
    schema diff
    schema synchronization
    migrations
    fenced migration leases
    checksums
    migration generation
    schema generation

RawMongo Data Studio
    model contracts
    schema contracts
    relation graphs
    index coverage
    query-plan analysis
    schema drift
    factories
    deterministic seeds
    stories
    snapshots
    backfills
    migration safety
    manifests
    cache diagnostics
    outbox diagnostics
    local Studio

RawNode Framework Integration
    service provider
    application helpers
    request context
    Cache
    Validator
    Events
    Redis
    Faker
    Auth
    Access
    Session
    HTTP
    Live
    Editor
    Console

Production and Enterprise Operations
    replica sets
    read preference
    read concern
    write concern
    retryable reads and writes
    transactions
    TLS
    credential rotation
    connection pools
    readiness and liveness
    observability
    graceful shutdown
    multi-tenancy
    failure injection
    deployment validation
```

The final guide must teach both:

1. **how to use every meaningful RawMongo capability**, and
2. **why, when, and under which MongoDB topology guarantees it should be used**.

Do not produce a shallow API inventory.

Build:

* a 60-second quick start;
* a progressive tutorial;
* a task-oriented cookbook;
* a complete API-to-example index;
* production failure and recovery examples;
* three complete applications;
* automated tests;
* environment profiles;
* benchmarks;
* deployment runbooks;
* a final operational checklist.

# 1. Source Canonicalization

The uploaded source may contain:

* current canonical implementations;
* older RawMongo versions;
* copied providers;
* legacy Foundation providers;
* compatibility wrappers;
* deprecated operation paths;
* module-owned integrations;
* generated source;
* previous Studio overlays;
* several files with identical titles.

Before writing examples, determine the active implementation through:

1. package imports;
2. package exports;
3. the current `#rawmongo` mapping;
4. the current `#bson` mapping;
5. public subpath entrypoints;
6. service-provider imports;
7. service bindings;
8. Console registration;
9. test imports;
10. current application boot paths;
11. configuration loading;
12. compatibility manifests.

Classify every important surface as:

| Classification             | Meaning                                                 |
| -------------------------- | ------------------------------------------------------- |
| Preferred public API       | Use in ordinary application examples                    |
| Low-level driver API       | Use when direct driver control is needed                |
| ORM API                    | Use for model-oriented application code                 |
| Enterprise persistence API | Use for Unit of Work, events, outbox, and auditing      |
| Framework alias            | Use inside RawNode applications                         |
| Testing API                | Use only in tests and fixtures                          |
| Data Studio API            | Use for development, design, validation, and operations |
| Compatibility wrapper      | Supported but not preferred                             |
| Deprecated path            | Migration examples only                                 |
| Internal implementation    | Do not recommend directly                               |
| Inactive copy              | Do not use                                              |

Explicitly resolve:

* the canonical `RawMongoServiceProvider`;
* whether an older `MongoServiceProvider` is now a compatibility alias;
* the canonical `OperationExecutor`;
* deprecated `operation/operation_executor.js` compatibility;
* the canonical configuration source;
* the canonical `Schema` and `SchemaManager`;
* the canonical `Migrator`;
* the canonical BSON runtime;
* the canonical Data Studio entrypoint;
* all supported public import forms.

Do not use a source file merely because its name looks newer.

# 2. Existing Capabilities That Must Be Preserved

Treat the current implementation as an advanced platform, not greenfield code.

Preserve and document, where present:

## Core driver

```text
MongoClient
Db
Collection
Admin
AbstractCursor
FindCursor
AggregationCursor
ChangeStream
ClientSession
TRANSACTION_STATES
Connection
ConnectionPool
ServerSession
ServerSessionPool
```

## Protocol, topology, and security

```text
WireProtocol
OP_MSG
OP_MSG_FLAGS
CRC32C
Mongo URI parsing
topology discovery
server selection
read preferences
SCRAM-SHA-256
SCRAM-SHA-1
X.509
PLAIN authentication
TLS policy
credential rotation
TLS-context rotation
```

## Operation runtime

```text
OperationContext
createOperationContext
OperationExecutor
Deadline
abortableSleep
DeliveryState
writeWasAttempted
withDelivery
RetryBudget
write-result normalization
bulk-write planning
operation metadata
```

## ORM

```text
Model
Mongo
QueryBuilder
Validator
MongoRepository
TenantMongoRepository
ModelFactory
Factory
FactoryRegistry
QueryCacheCoordinator
RawNodeValidatorAdapter
relationships
tenancy
UnitOfWork
DomainEvent
AuditTrail
OutboxDispatcher
```

## Database management

```text
Schema
SchemaManager
Blueprint
Migrator
MigrationLease
SchemaLoader
SchemaSynchronizer
RawMongoSchemaDefinition
migration generation
schema generation
```

## GridFS and realtime data

```text
GridFSBucket
ChangeStream
resume tokens
checkpoints
upload streams
download streams
integrity verification
orphan inspection and repair
```

## Enterprise extension points

```text
command middleware
query macros
validators
casts
result codecs
cache strategies
topology observers
registry freezing
```

## Observability and testing

```text
RawMongoMetrics
rawMongoHealth
RawMongoDoctorCommand
MemoryMongoClient
MemoryDb
MemoryCollection
MemoryCursor
ScriptedConnection
FakeClock
```

## Data Studio

Preserve and document its model, schema, relation, factory, seed, query, migration, manifest, cache, event, testing, preview, and operational surfaces.

Do not replace these capabilities with simplified example-only abstractions.

# 3. RawMongo Layer Boundaries

Every example must state which layer it uses.

## Layer A — Raw BSON

Use when demonstrating:

* BSON primitives;
* binary encoding;
* EJSON;
* on-demand views;
* streaming codecs;
* message framing;
* security budgets;
* worker offloading.

## Layer B — Core Mongo Driver

Use when demonstrating:

* direct database access;
* commands;
* collection CRUD;
* sessions;
* transactions;
* topology;
* pools;
* change streams;
* GridFS.

## Layer C — ORM

Use for:

* application models;
* fluent queries;
* relationships;
* hooks;
* casts;
* serialization;
* repositories;
* tenant-scoped data.

## Layer D — Enterprise Persistence

Use for:

* Unit of Work;
* aggregate mutation;
* domain events;
* outbox;
* audit;
* post-commit workflows;
* optimistic concurrency.

## Layer E — Schema and Migration Tooling

Use for:

* desired-state schema definitions;
* collection inspection;
* migration generation;
* migration execution;
* schema plan and sync.

## Layer F — Data Studio

Use for:

* model contracts;
* relation graphs;
* drift analysis;
* query plans;
* factory preview;
* deterministic stories;
* manifests;
* guarded operational tooling.

Do not present a Data Studio contract as if it were a normal runtime model.

Do not present a low-level collection command as the preferred ORM API unless its additional control is needed.

# 4. Configuration Ownership

Preserve the source’s configuration separation.

## `config/database.js`

This file should own:

* connection identity;
* connection URI;
* host;
* port;
* database;
* username;
* password;
* authentication source;
* replica-set identity;
* connection-specific credentials.

## `config/rawmongo.js`

This file should own:

* RawMongo enablement;
* profile;
* eager/lazy connection;
* fail-fast policy;
* pool sizing;
* deadlines;
* retries;
* topology behavior;
* read/write concerns;
* limits;
* cursor policy;
* change streams;
* GridFS;
* observability;
* health;
* cache;
* validation;
* request context;
* command registration;
* bindings;
* extension freezing;
* migration paths;
* schema paths;
* generation policy.

## `config/bson.js`

This file should own:

* BSON compatibility profile;
* serialization behavior;
* deserialization behavior;
* codec limits;
* accessor and `toBSON` policies;
* memory arenas;
* workers;
* observability;
* RawMongo BSON integration.

Do not duplicate credentials across `database.js` and `rawmongo.js`.

Do not put plaintext production credentials in shared environment files.

# 5. Environment Baseline

Use the supplied `.env.dev/41-live-rawmongo.env` as an authoritative development input:

```dotenv
# =============================================================================
# RawMongo / MongoDB
# =============================================================================
# Shared defaults. Higher-precedence environment/local/secret layers may
# override these values according to the RawNode dotenv source plan.

DB_CONNECTION=mongodb
DB_HOST=127.0.0.1
DB_PORT=27017
DB_NAME=rawnode
DB_USER=

# Prefer a secret-injected URI in production. Do not commit credentials.
# MONGO_URI=mongodb://user:password@mongo-1:27017,mongo-2:27017/rawnode?replicaSet=rs0

MONGO_ENABLED=true
MONGO_PROFILE=compat
MONGO_EAGER_CONNECT=true
MONGO_FAIL_FAST=true
MONGO_BOOT_SUMMARY=true
MONGO_READY_TIMEOUT_MS=15000
MONGO_SHUTDOWN_TIMEOUT_MS=5000
MONGO_BOOT_CONCURRENCY=4
MONGO_SHUTDOWN_CONCURRENCY=4

MONGO_MIN_POOL_SIZE=2
MONGO_MAX_POOL_SIZE=20
MONGO_MAX_CONNECTING=4
MONGO_WAIT_QUEUE_TIMEOUT_MS=5000
MONGO_MAX_IDLE_TIME_MS=0

MONGO_SERVER_SELECTION_TIMEOUT_MS=30000
MONGO_CONNECT_TIMEOUT_MS=10000
MONGO_HANDSHAKE_TIMEOUT_MS=10000
MONGO_AUTH_TIMEOUT_MS=15000
MONGO_SOCKET_TIMEOUT_MS=0
MONGO_HEARTBEAT_FREQUENCY_MS=10000
MONGO_LOCAL_THRESHOLD_MS=15

MONGO_RETRY_READS=false
MONGO_RETRY_WRITES=false
MONGO_RETRY_ATTEMPTS=0
MONGO_RETRY_BASE_DELAY_MS=25
MONGO_RETRY_MAX_DELAY_MS=1000
MONGO_RETRY_JITTER=0.2

MONGO_OBSERVABILITY=true
MONGO_METRICS=true
MONGO_METRICS_PREFIX=rawnode_mongo
MONGO_EMIT_EVENTS=false
MONGO_LOG_COMMANDS=false
MONGO_LOG_SLOW_COMMANDS=true
MONGO_LOG_COMMAND_FAILURES=true
MONGO_INCLUDE_STACK_IN_DEVELOPMENT=false
MONGO_SLOW_COMMAND_MS=250
MONGO_REDACT_COMMANDS=true
MONGO_REDACT_FIELDS=password,pass,pwd,secret,token,accessToken,refreshToken,authorization,apiKey,api_key,privateKey,certificate,cert,ca,pfx,passphrase

MONGO_HEALTH_CHECK_ON_BOOT=true
MONGO_HEALTH_PING=true
MONGO_HEALTH_TIMEOUT_MS=5000
MONGO_CONNECT_ON_READINESS=true
MONGO_HEALTH_INCLUDE_OPTIONAL=false

MONGO_CACHE_ENABLED=true
MONGO_CACHE_REQUIRED=false
MONGO_CACHE_BINDING=cache
MONGO_CACHE_PREFIX=rawmongo:qcache
MONGO_CACHE_STALE_SECONDS=30
MONGO_CACHE_NEGATIVE_TTL_SECONDS=15

MONGO_VALIDATOR_ENABLED=true
MONGO_VALIDATOR_REQUIRED=false
MONGO_VALIDATOR_BINDING=validator.manager
MONGO_VALIDATOR_EXTENSION=rawnode
MONGO_VALIDATOR_DEFAULT=false
MONGO_VALIDATOR_SCHEMA_DIALECT=rawmongo
MONGO_VALIDATOR_PRESERVE_NATIVE=true

MONGO_COMMANDS_ENABLED=true
MONGO_DOCTOR_COMMAND=true
MONGO_LIFECYCLE_COMMANDS=true
MONGO_MIGRATION_COMMANDS=true
MONGO_MIGRATIONS_PATH=database/migrations

MONGO_CONTEXT_ATTACH_TO_REQUEST=true
MONGO_TRUST_CONNECTION_HEADER=false
MONGO_TRUST_TENANT_HEADER=false
```

Audit every variable and classify it as:

| Status               | Meaning                               |
| -------------------- | ------------------------------------- |
| Active               | Consumed exactly by current source    |
| Alias                | Supported under another canonical key |
| Deprecated           | Compatibility only                    |
| Ignored              | Present but unused                    |
| Missing but required | Needed by the selected topology       |
| Development-safe     | Suitable for local use                |
| Production-unsafe    | Must change before deployment         |
| Secret               | Must come from a protected layer      |

Explain in detail:

* how RawNode Dotenv precedence applies;
* why later duplicate keys override earlier values;
* why `MONGO_URI` should win over host/port fields;
* where `DB_PASSWORD` belongs;
* why `MONGO_PROFILE=compat` is appropriate for local compatibility;
* when `production` or `strict` should be selected;
* why `MONGO_FAIL_FAST=true` is valid when Mongo is a required durable dependency;
* why eager connection is useful for required services;
* how pool sizing relates to process count and workload;
* why unbounded socket timeouts need careful production review;
* why retryable reads and writes should only be enabled after replica-set validation;
* why transaction examples require a suitable MongoDB topology;
* why change streams require replica-set or sharded-cluster support;
* why tenant and connection headers remain untrusted by default;
* why command logging is disabled by default;
* why redaction must remain enabled;
* how Cache and Validator integrations degrade when optional;
* why health checks and readiness are different.

Also audit all current environment variables that are not in the supplied file, including verified keys for:

* `MONGO_URI`;
* `DB_PASSWORD`;
* authentication source;
* TLS;
* replica set;
* topology engine;
* direct connection;
* load balancing;
* read preference;
* read concern;
* write concern;
* operation timeout;
* BSON/message limits;
* cursor limits;
* change-stream resume attempts;
* GridFS limits;
* cache cloning;
* schema paths;
* schema discovery limits;
* generation locks;
* extension freezing.

Provide complete examples for:

```text
.env.dev.example
.env.test.example
.env.production.example
.env.replica-set.example
.env.strict.example
```

# 6. Profiles

Create a verified comparison table for:

```text
compat
production
strict
```

Cover:

| Capability                 | compat | production | strict |
| -------------------------- | -----: | ---------: | -----: |
| Topology engine            |        |            |        |
| Retryable reads            |        |            |        |
| Retryable writes           |        |            |        |
| Default operation deadline |        |            |        |
| Pool sizes                 |        |            |        |
| Queue timeout              |        |            |        |
| Cursor limits              |        |            |        |
| GridFS limits              |        |            |        |
| Command redaction          |        |            |        |
| Slow-command threshold     |        |            |        |
| Checksum verification      |        |            |        |

Fill values from the latest source.

Do not infer behavior from profile names.

Provide one complete connection example per profile.

# 7. Verified Public API Matrix

Before the examples, produce a matrix:

| Symbol | Canonical import | Layer | Purpose | Topology requirements | Stability |
| ------ | ---------------- | ----- | ------- | --------------------- | --------- |

Include all meaningful public symbols.

At minimum include:

```text
MongoClient
Db
Collection
Admin
FindCursor
AggregationCursor
ChangeStream
ClientSession
GridFSBucket

WireProtocol
Connection
ConnectionPool
Deadline
OperationContext
OperationExecutor
DeliveryState
RetryBudget

Model
Mongo
QueryBuilder
Validator
MongoRepository
TenantMongoRepository
ModelFactory
FactoryRegistry
QueryCacheCoordinator

Relation
RelationDefinition
TenantManager
TenantContext
UnitOfWork
DomainEvent
AuditTrail
OutboxDispatcher

Schema
SchemaManager
Blueprint
Migrator
MigrationLease

RawMongoExtensions
ExtensionRegistry

RawMongoMetrics
rawMongoHealth
RawMongoServiceProvider

MemoryMongoClient
ScriptedConnection
FakeClock

ObjectId
Decimal128
Long
Timestamp
Double
Int32
UUID
Binary
MinKey
MaxKey
```

Also map all BSON package surfaces and RawMongo public subpath surfaces.

Do not invent a published package specifier when only the framework alias is currently verified.

# 8. Import Strategy

Document the exact current import styles.

## RawNode framework alias

Prefer:

```js
import {
  MongoClient,
  Model,
  QueryBuilder,
  ObjectId,
} from '#rawmongo';
```

only when verified.

## BSON alias

Use the verified current BSON import:

```js
import BSON from '#bson';
```

or named imports if supported by the active alias.

## Public subpaths

Show current subpath imports for:

```text
core
driver
orm
migrations
gridfs
observability
integrations
extensions
testing
config
compatibility
console
```

Use only subpaths present in the current package/export surface.

## Internal imports

Use relative internal paths only for:

* RawMongo’s own tests;
* module development;
* compatibility tests.

Label them as internal.

# 9. Example Accuracy Labels

Label every example with one or more of:

* **Source-verified**
* **Test-verified**
* **Executed in this response**
* **Standalone RawMongo**
* **RawNode framework integration**
* **Requires local MongoDB**
* **Requires replica set**
* **Requires TLS**
* **Requires authentication**
* **Requires Redis**
* **Requires RawNode Cache**
* **Requires RawNode Events**
* **Production**
* **Enterprise**
* **Compatibility example**
* **Application extension**
* **External deployment validation required**

Never claim an example was executed unless it actually was.

Never claim a transaction or change-stream example works against a standalone server.

# 10. Required Format for Every Example

Each example must contain:

### Purpose

What the example proves.

### Level

One of:

* Basic
* Intermediate
* Advanced
* Production
* Enterprise

### Layer

Identify:

* BSON;
* core driver;
* ORM;
* schema;
* migrations;
* GridFS;
* Data Studio;
* framework integration.

### Topology requirements

Identify:

* no database;
* standalone MongoDB;
* replica set;
* sharded cluster;
* load-balanced deployment.

### Prerequisites

List:

* providers;
* configuration;
* environment variables;
* database state;
* indexes;
* services;
* optional integrations.

### Directory structure

Show every file.

### Complete code

Provide every file without omissions.

### Run commands

Provide exact commands.

### Expected result

Show expected:

* return shape;
* database document;
* write result;
* cursor result;
* delivery state;
* metric;
* health result;
* command output;
* event sequence.

### Execution flow

Explain the complete internal path.

For example:

```text
Model query
    → QueryBuilder
    → tenant/global scopes
    → query cache
    → Collection
    → OperationExecutor
    → server selection
    → pool acquisition
    → BSON encoding
    → OP_MSG
    → MongoDB
    → BSON decoding
    → result codec
    → model hydration
```

### Failure behavior

Explain:

* timeout;
* cancellation;
* server-selection failure;
* duplicate key;
* validation failure;
* transaction conflict;
* ambiguous write;
* retry behavior;
* cleanup.

### Cleanup

Close:

* cursors;
* change streams;
* sessions;
* GridFS streams;
* Mongo clients;
* timers;
* Studio servers;
* workers.

### Production notes

Explain what must change in production.

### Verification

Provide a `node:test` test or an exact validation procedure.

# 11. Progressive Example Ladder

Create examples in the following order.

## Example 1 — Public API and Package Surface

Verify every documented import.

Assert that public subpaths and named exports resolve.

Do not connect to MongoDB.

## Example 2 — BSON Primitives

Demonstrate:

* `ObjectId`;
* `Decimal128`;
* `Long`;
* `Timestamp`;
* `Double`;
* `Int32`;
* `UUID`;
* `Binary`;
* `MinKey`;
* `MaxKey`.

Show creation, serialization, comparison, JSON representation, and round trips.

## Example 3 — BSON Serialize and Deserialize

Demonstrate the canonical serializer and deserializer.

Cover:

* strings;
* numbers;
* dates;
* arrays;
* nested documents;
* binary;
* ObjectId;
* Decimal128;
* maximum document size;
* invalid values.

## Example 4 — EJSON

Demonstrate:

* relaxed EJSON;
* canonical EJSON;
* `parse`;
* `stringify`;
* `serialize`;
* `deserialize`;
* BSON-type preservation.

## Example 5 — BSON Security Budgets

Demonstrate:

* maximum depth;
* maximum keys;
* maximum array items;
* maximum string bytes;
* maximum binary bytes;
* work-unit limits;
* dangerous accessor policy;
* duplicate-key policy.

## Example 6 — BSON Document Views

Use current document, array, and element view APIs.

Demonstrate on-demand field access without fully materializing every value.

## Example 7 — BSON Streaming

Demonstrate:

* encode stream;
* decode stream;
* document framing;
* chunk boundaries;
* backpressure;
* malformed frame;
* cancellation;
* cleanup.

## Example 8 — BSON RawMongo Codec

Demonstrate the canonical RawMongo wire codec and CRC32C behavior.

Do not duplicate BSON logic inside the example.

## Example 9 — MongoClient Quick Start

Create the smallest complete connection example:

```js
const client = new MongoClient(uri, options);

try {
  await client.connect();
  const db = client.db('rawnode');
  const result = await db.command({ ping: 1 });
  console.log(result);
} finally {
  await client.close();
}
```

Use the exact current API.

## Example 10 — Application Service Provider

Show:

* provider registration;
* canonical bindings;
* framework aliases;
* eager connection;
* lazy connection;
* `app.db()`;
* `app.collection()`;
* health;
* teardown.

Verify which helpers actually exist.

## Example 11 — URI Resolution and Redaction

Demonstrate:

* URI parsing;
* host/port fallback;
* percent-encoded credentials;
* replica-set URI;
* TLS URI;
* redacted diagnostics;
* malformed URI rejection.

## Example 12 — Authentication

Demonstrate current support for:

* SCRAM-SHA-256;
* SCRAM-SHA-1;
* X.509;
* PLAIN only where appropriate.

Do not expose credentials.

## Example 13 — TLS

Demonstrate:

* CA;
* client certificate;
* private key;
* hostname validation;
* insecure-certificate rejection;
* credential/TLS rotation where supported.

## Example 14 — Connection Pool

Demonstrate:

* minimum and maximum pool size;
* maximum connecting;
* wait queue;
* acquisition;
* release;
* capacity rejection;
* idle eviction;
* metrics;
* graceful close.

## Example 15 — Topology and Server Selection

Demonstrate:

* standalone;
* replica set;
* primary;
* secondary;
* nearest;
* preferred modes;
* tags;
* local threshold;
* selection timeout;
* diagnostics.

## Example 16 — Operation Context

Create a complete context containing:

```text
operation ID
request ID
correlation ID
trace ID
actor
tenant
connection
database
deadline
AbortSignal
command metadata
```

Show AsyncLocalStorage propagation.

## Example 17 — Deadlines and Cancellation

Demonstrate:

* operation deadline;
* external abort;
* pool-wait cancellation;
* server-selection timeout;
* socket timeout;
* cursor timeout;
* cleanup.

## Example 18 — Delivery States

Demonstrate:

```text
notAdmitted
queued
written
possiblyExecuted
serverRejected
acknowledged
outcomeUnknown
```

Explain correct retry behavior for each.

## Example 19 — Retries

Demonstrate:

* retry budget;
* exponential delay;
* jitter;
* retryable reads;
* retryable writes;
* non-rewindable operations;
* deadline exhaustion;
* transaction labels;
* no blind retry after ambiguous write.

## Example 20 — Database and Collection Basics

Demonstrate:

* selecting a database;
* selecting a collection;
* creating a collection;
* checking collection names;
* dropping a collection;
* renaming a collection.

## Example 21 — Insert Operations

Demonstrate:

* `insertOne`;
* `insertMany`;
* ordered behavior;
* unordered behavior where supported;
* acknowledged results;
* duplicate-key errors;
* write concern.

## Example 22 — Read Operations

Demonstrate:

* `find`;
* `findOne`;
* projections;
* filters;
* sort;
* limit;
* skip;
* hints;
* collation;
* max time.

## Example 23 — Update Operations

Demonstrate:

* `updateOne`;
* `updateMany`;
* replacement;
* upsert;
* array filters;
* pipeline update if supported;
* normalized write result.

## Example 24 — Delete Operations

Demonstrate:

* `deleteOne`;
* `deleteMany`;
* `findOneAndDelete`;
* acknowledged result;
* safe filter requirements.

## Example 25 — Find-and-Modify Operations

Demonstrate:

* find-and-update;
* find-and-replace;
* return-before/after behavior;
* projection;
* upsert;
* concurrency concerns.

## Example 26 — Bulk Writes

Demonstrate:

* ordered bulk;
* unordered bulk;
* insert/update/delete mix;
* batch splitting;
* maximum batch size;
* detailed results;
* partial failure;
* retry safety.

## Example 27 — Cursors

Demonstrate:

* async iteration;
* `next`;
* `tryNext`;
* `hasNext`;
* `batchSize`;
* `limit`;
* `sort`;
* `project`;
* `close`;
* cursor exhaustion;
* cursor budgets.

## Example 28 — Bounded Array Collection

Demonstrate `toArraySafe()` or the current bounded equivalent.

Never show unbounded `toArray()` as the preferred production pattern.

## Example 29 — Cursor Streaming

Demonstrate:

* Node stream;
* slow consumer;
* cancellation;
* automatic close;
* byte limits;
* document limits;
* event-loop-friendly iteration.

## Example 30 — Pagination

Demonstrate:

* offset pagination;
* cursor pagination;
* stable sort key;
* ObjectId cursor;
* next cursor;
* duplicate/missing row avoidance.

## Example 31 — Aggregation

Demonstrate:

* `$match`;
* `$project`;
* `$group`;
* `$sort`;
* `$lookup`;
* `$unwind`;
* `$facet`;
* disk-use policy;
* aggregation cursor;
* explain.

## Example 32 — Query Plan Guarding

Use current plan-analysis APIs to demonstrate:

* explain;
* required index;
* documents examined;
* keys examined;
* in-memory sort detection;
* maximum examined ratio;
* query rejection.

## Example 33 — Index Management

Demonstrate:

* create index;
* unique index;
* compound index;
* partial index;
* sparse index;
* TTL index;
* text index;
* wildcard index;
* hashed index;
* hidden index;
* list indexes;
* drop index;
* rebuild behavior where supported.

## Example 34 — Search Index APIs

Document current search-index methods separately from ordinary indexes.

Do not imply availability on every MongoDB deployment.

## Example 35 — Admin API

Demonstrate supported admin operations:

* server status;
* database stats;
* command listing;
* profiling;
* logs;
* replica-set or sharding inspection where supported.

Protect administrative operations with explicit authorization.

## Example 36 — Sessions

Demonstrate:

* `startSession`;
* causal metadata;
* cluster time;
* operation time;
* session snapshots;
* session end;
* session pool.

## Example 37 — Transactions

Use a replica-set-gated example.

Demonstrate:

* start;
* commit;
* abort;
* `withTransaction`;
* transaction state;
* retry labels;
* post-commit callback;
* rollback callback;
* timeout;
* unknown commit result.

Do not present transactions as supported on a standalone topology.

## Example 38 — Read and Write Concerns

Demonstrate:

* read concern;
* write concern;
* majority;
* journaling;
* timeout;
* tradeoffs.

## Example 39 — Change Streams

Use a replica-set-gated example.

Demonstrate:

* collection watch;
* database watch;
* client watch;
* pipeline;
* resume token;
* checkpoint;
* reconnect;
* resume attempts;
* invalidation;
* close.

## Example 40 — GridFS Upload

Demonstrate:

* upload stream;
* custom file ID;
* metadata;
* chunk size;
* backpressure;
* cancellation;
* partial upload cleanup.

## Example 41 — GridFS Download

Demonstrate:

* download by ID;
* download by name;
* range;
* stream;
* missing file;
* abort;
* cleanup.

## Example 42 — GridFS Integrity and Repair

Demonstrate:

* verify;
* incomplete uploads;
* orphan chunks;
* inspection;
* cleanup;
* repair.

## Example 43 — Basic Model

Create a complete model:

```js
export class User extends Model {
  static collection = 'users';
  static schema = {};
}
```

Use the actual current model contract.

## Example 44 — Model Creation and Persistence

Demonstrate:

* constructor;
* `create`;
* `save`;
* refresh;
* delete;
* force delete;
* restore;
* serialization.

## Example 45 — Model Schema, Casts, and Defaults

Demonstrate:

* native RawMongo validation;
* casts;
* defaults;
* transforms;
* strict mode;
* custom rules;
* immutable fields.

## Example 46 — Mass Assignment

Demonstrate:

* fillable;
* guarded;
* unsafe key rejection;
* fill;
* direct set;
* production recommendations.

## Example 47 — Model Attributes and Serialization

Demonstrate:

* hidden;
* visible;
* appends;
* virtuals;
* `toObject`;
* `toJSON`;
* `only`;
* `except`.

## Example 48 — Model Dirty Tracking

Demonstrate:

* original values;
* modified paths;
* direct modified paths;
* dirty state;
* atomic operations;
* synchronization after save.

## Example 49 — Atomic Model Mutations

Demonstrate:

* increment;
* decrement;
* unset;
* push;
* pull;
* add-to-set;
* conflicting atomic mutations.

## Example 50 — Model Hooks

Demonstrate all current pre/post hooks.

Provide a lifecycle-order test.

## Example 51 — Model Plugins and Extensions

Demonstrate trusted plugin registration without mutating global production registries after freeze.

## Example 52 — QueryBuilder Quick Start

Demonstrate:

* `where`;
* `orWhere`;
* projection;
* sort;
* first;
* get;
* count;
* exists.

## Example 53 — Advanced Query Conditions

Cover:

* groups;
* negation;
* any/all/none;
* `whereIn`;
* null;
* between;
* like;
* exists;
* conditional `when`;
* `unless`;
* `tap`.

Use only current methods.

## Example 54 — Query Builder Mutation

Demonstrate:

* insert;
* update;
* delete;
* force delete;
* restore;
* increment;
* decrement;
* upsert methods.

## Example 55 — Scopes

Demonstrate:

* local scopes;
* global scopes;
* removing one global scope;
* removing all global scopes;
* tenant scope;
* soft-delete scope.

## Example 56 — Query Macros

Demonstrate:

* register;
* use;
* duplicate policy;
* forget;
* production freeze;
* diagnostics.

## Example 57 — Immutable Query Builders

Demonstrate clone/fork/immutable behavior so reusable queries do not leak mutation.

## Example 58 — Query Caching

Demonstrate:

* cache enablement;
* cache key;
* tags;
* stale window;
* negative cache;
* invalidation;
* model generation;
* clone-on-read/write;
* cache bypass.

## Example 59 — Cache Stampede Protection

Use current RawNode Cache facilities where supported.

Do not invent locking behavior that is absent.

## Example 60 — One-to-One and One-to-Many Relationships

Demonstrate:

* belongs-to;
* has-one;
* has-many;
* eager load;
* lazy load;
* missing relation.

## Example 61 — Many-to-Many Relationships

Demonstrate:

* pivot collection;
* inverse relation;
* relation metadata;
* bounded eager loading.

## Example 62 — Through and Polymorphic Relationships

Demonstrate:

* has-many-through;
* morph-many;
* morph-to;
* registered polymorphic types;
* unknown-type handling.

## Example 63 — Relation Counts and Existence

Demonstrate current `withCount` and `withExists` behavior where implemented.

## Example 64 — N+1 Avoidance

Show an inefficient implementation and the correct eager-loading solution.

Measure query count.

## Example 65 — Repositories

Create a complete `MongoRepository`.

Show:

* query composition;
* retrieval;
* persistence;
* domain boundary;
* unit tests.

## Example 66 — Tenant Repository

Create a `TenantMongoRepository`.

Demonstrate automatic tenant scoping and cross-tenant denial.

## Example 67 — Tenant Context

Use:

* `TenantManager`;
* `TenantContext`;
* `runTenantContext`;
* current tenant ID;
* tenant bypass capability.

Do not trust `x-tenant-id` directly.

## Example 68 — Model Factories

Use current RawMongo factories.

Demonstrate:

* deterministic state;
* sequences;
* relationships;
* persistence;
* in-memory fixtures.

## Example 69 — Faker Integration

Use RawNode Faker where available.

Demonstrate deterministic fixture generation without making Faker a dependency of RawMongo Core.

## Example 70 — RawNode Validator Integration

Show:

* native RawMongo validation first;
* additive RawNode Validator policy;
* preserved native semantics;
* optional integration;
* required integration failure.

## Example 71 — Unit of Work

Demonstrate:

* attach;
* identity map;
* new models;
* dirty models;
* removed models;
* flush;
* transaction.

## Example 72 — Domain Events

Record events on models and release them through the Unit of Work.

Explain when an event is merely in-memory.

## Example 73 — Transactional Outbox

Demonstrate:

* domain mutation;
* outbox record;
* commit;
* publisher;
* retry;
* failed entry;
* replay;
* idempotency.

Do not claim durable event delivery without persisted outbox semantics.

## Example 74 — Audit Trail

Demonstrate:

* actor;
* tenant;
* entity;
* before state;
* after state;
* operation ID;
* redaction;
* retention.

## Example 75 — Desired-State Schema

Create a complete schema file under:

```text
database/schemas/
```

Demonstrate:

* collection options;
* validators;
* indexes;
* TTL;
* time-series options where supported;
* collation.

## Example 76 — Schema Inspection

Use:

```bash
node raw mongo:schema:inspect users
```

Show live options, validators, and indexes.

## Example 77 — Schema Planning

Use:

```bash
node raw mongo:schema:plan users
```

Show non-mutating drift detection.

## Example 78 — Safe Schema Synchronization

Use:

```bash
node raw mongo:schema:sync users --dry-run
node raw mongo:schema:sync users --apply
```

Show how destructive changes require explicit flags.

## Example 79 — Creating a Migration

Use the exact `make:migration` signature.

Demonstrate:

* create collection;
* alter collection;
* create index;
* TTL index;
* rollback;
* dry run;
* immutable source.

## Example 80 — Running Migrations

Document:

```text
mongo:migrate
mongo:rollback
mongo:refresh
mongo:migrate:status
mongo:migrate:validate
```

Include human and JSON output.

## Example 81 — Fenced Migration Lease

Demonstrate two migration runners and prove only one owns the valid lease.

## Example 82 — Migration Checksum Divergence

Modify an applied migration in a controlled test and demonstrate validation failure.

## Example 83 — Schema Generation

Use the exact `make:schema` command and options.

## Example 84 — RawMongo Doctor

Run:

```bash
node raw mongo:doctor
```

Document topology, pools, sessions, cursors, TLS, metrics, migrations, and health.

## Example 85 — Metrics

Show:

* snapshot;
* Prometheus output;
* command duration;
* slow commands;
* pool waits;
* retries;
* server selection;
* cursor activity;
* transaction activity;
* GridFS activity.

## Example 86 — Health and Readiness

Demonstrate:

* liveness;
* readiness;
* ping;
* lazy connection;
* required connection failure;
* optional connection failure;
* redacted output.

## Example 87 — Structured Errors

Create a complete error matrix:

| Error | Code | Retryable | Delivery state | Recommended response |
| ----- | ---- | --------: | -------------- | -------------------- |

Cover:

* configuration;
* network;
* timeout;
* server selection;
* authentication;
* TLS;
* pool capacity;
* duplicate key;
* validation;
* cursor;
* transaction;
* migration;
* topology;
* BSON;
* outcome unknown.

## Example 88 — Extension Registries

Demonstrate:

* command middleware;
* query macro;
* validator;
* cast;
* result codec;
* cache strategy;
* topology observer;
* freeze.

## Example 89 — Data Studio Installation

Use the current Data Studio installation API.

Show framework bindings and application helpers such as `app.dataStudio()` where supported.

## Example 90 — Data Studio Model Contract

Create a complete model definition containing:

* schema;
* indexes;
* relations;
* factory;
* cache;
* validator;
* events;
* tenancy.

## Example 91 — Data Studio Linting

Run:

```text
db:validate
db:lint
db:model:contract
db:relation:graph
db:relation:indexes
```

Use exact current commands.

## Example 92 — Schema Drift and Index Coverage

Demonstrate:

* desired model;
* live collection;
* drift;
* missing index;
* migration plan;
* apply guard.

## Example 93 — Query Plan Analysis

Demonstrate:

```text
db:query:show
db:query:explain
db:query:lint
db:query:benchmark
db:slow-queries
```

## Example 94 — Factory Preview and Deterministic Seeds

Demonstrate:

* factory preview;
* seed plan;
* guarded seed run;
* production denial;
* seed journal;
* verification.

## Example 95 — Data Stories and Snapshots

Demonstrate:

* story definition;
* scenario execution;
* snapshot comparison;
* explicit snapshot update.

## Example 96 — Data Studio Manifest

Demonstrate:

* build;
* write;
* verify;
* diff;
* fingerprint;
* production optimization.

## Example 97 — Data Studio Cache and Outbox Diagnostics

Demonstrate current cache and outbox commands.

## Example 98 — Local Data Studio

Start the explicit token-protected local Studio.

Explain:

* local-only default;
* token;
* read-only mode;
* deliberate transport ownership;
* graceful close.

## Example 99 — HTTP CRUD API

Build a complete RawNode HTTP API using:

* controller;
* request validation;
* model or repository;
* pagination;
* structured errors;
* tenant context;
* tests.

## Example 100 — Live Dashboard with Change Streams

Build a gated replica-set example combining:

* RawMongo change stream;
* RawNode Events;
* RawNode Live;
* one shared realtime connection;
* resume token;
* backpressure;
* teardown.

# 12. Complete Application A — RawMongo Article Platform

Build a complete beginner-to-intermediate application containing:

```text
app/
├── Http/
│   ├── Controllers/
│   │   ├── ArticleController.js
│   │   └── CommentController.js
│   └── Requests/
│       ├── CreateArticleRequest.js
│       └── UpdateArticleRequest.js
├── Models/
│   ├── User.js
│   ├── Article.js
│   ├── Comment.js
│   └── Tag.js
├── Repositories/
│   ├── ArticleRepository.js
│   └── CommentRepository.js
├── Services/
│   └── PublishingService.js
└── Providers/
    └── ArticleServiceProvider.js

database/
├── migrations/
├── schemas/
├── factories/
└── seeds/

routes/
└── web.js

tests/
├── unit/
├── integration/
└── http/
```

It must demonstrate:

* models;
* schemas;
* migrations;
* CRUD;
* relationships;
* scopes;
* pagination;
* validation;
* caching;
* hooks;
* soft deletion;
* factories;
* seeds;
* HTTP errors;
* metrics;
* tests;
* graceful shutdown.

# 13. Complete Application B — Multi-Tenant Commerce Platform

Build a production-oriented application demonstrating:

* tenant context;
* tenant repositories;
* users;
* products;
* categories;
* inventory;
* orders;
* order items;
* unique tenant indexes;
* transactions;
* optimistic concurrency;
* Unit of Work;
* domain events;
* outbox;
* audit;
* cache invalidation;
* Access policies;
* request context;
* cursor pagination;
* GridFS product media;
* migrations;
* schema planning;
* health;
* metrics.

Prove one tenant cannot read or mutate another tenant’s data.

# 14. Complete Application C — Enterprise Operations and Data Studio

Build an enterprise application demonstrating:

* replica-set deployment;
* TLS;
* authenticated connections;
* retryable reads and writes;
* read/write concerns;
* transactions;
* change streams;
* resumable processing;
* RawNode Events bridge;
* outbox worker;
* Data Studio contracts;
* schema drift;
* index analysis;
* migration plans;
* backfills;
* deterministic stories;
* query-plan policies;
* slow-query inspection;
* health;
* metrics;
* operational commands;
* graceful failover;
* graceful shutdown.

# 15. Example Suite Structure

Organize all examples into:

```text
examples/rawmongo/
├── README.md
├── 00-api-surface/
├── 01-bson-types/
├── 02-bson-ejson/
├── 03-bson-streaming/
├── 04-client-quick-start/
├── 05-provider/
├── 06-uri-auth-tls/
├── 07-pool-topology/
├── 08-operation-context/
├── 09-delivery-retry/
├── 10-collection-crud/
├── 11-cursors-pagination/
├── 12-aggregation/
├── 13-bulk-writes/
├── 14-indexes/
├── 15-sessions-transactions/
├── 16-change-streams/
├── 17-gridfs/
├── 18-models/
├── 19-query-builder/
├── 20-relationships/
├── 21-repositories-tenancy/
├── 22-factories-validation/
├── 23-cache/
├── 24-unit-of-work/
├── 25-schema/
├── 26-migrations/
├── 27-observability/
├── 28-extensions/
├── 29-data-studio/
├── 30-testing/
├── article-platform/
├── tenant-commerce/
└── enterprise-operations/
```

Each directory must contain:

```text
README.md
complete source files
tests
.env.example where required
topology requirements
run commands
expected results
failure behavior
cleanup instructions
validation status
```

# 16. Security Requirements

Provide explicit examples and tests for:

* credential redaction;
* URI redaction;
* command redaction;
* secret-field redaction;
* prototype-pollution keys;
* untrusted MongoDB operators;
* unsafe object spreading into queries;
* mass assignment;
* tenant-ID spoofing;
* connection-header spoofing;
* cross-tenant ObjectId substitution;
* duplicate-key handling;
* regex abuse;
* unbounded `$in` arrays;
* unbounded aggregation pipelines;
* excessive projection;
* unbounded cursor materialization;
* BSON depth and byte limits;
* TLS hostname validation;
* certificate verification;
* authentication failure;
* unauthorized admin commands;
* migration tampering;
* destructive schema synchronization;
* GridFS filename and metadata validation;
* change-stream payload redaction.

Do not construct filters directly from untrusted request bodies.

Do not trust browser-supplied tenant identity.

Do not log complete Mongo commands in production unless an explicitly redacted diagnostic mode is enabled.

# 17. Failure-Injection Requirements

Create deterministic examples for:

1. DNS failure;
2. connection refused;
3. TLS failure;
4. authentication failure;
5. server-selection timeout;
6. pool exhaustion;
7. wait-queue timeout;
8. socket closure before write;
9. socket closure after write;
10. ambiguous write outcome;
11. retryable-read failure;
12. transient transaction error;
13. unknown commit result;
14. duplicate key;
15. validation failure;
16. cursor killed by server;
17. change-stream invalidation;
18. resume-token failure;
19. GridFS partial upload;
20. migration lease loss;
21. checksum divergence;
22. cache failure;
23. external Validator failure;
24. outbox persistence failure;
25. shutdown during active work.

For every case show:

* returned error;
* error code;
* delivery state;
* retryability;
* committed/unknown state;
* event;
* metric;
* cleanup;
* operator response.

# 18. Testing Strategy

Use only:

* `node:test`;
* `node:assert`;
* current RawNode Test utilities;
* current RawMongo testing exports;
* `MemoryMongoClient`;
* `MemoryDb`;
* `MemoryCollection`;
* `MemoryCursor`;
* `ScriptedConnection`;
* `FakeClock`;
* local MongoDB for environment-gated integration tests.

Default tests must not require MongoDB.

Create separate test groups:

```text
unit
contract
compatibility
security
failure injection
standalone integration
replica-set integration
TLS integration
authentication integration
performance
active-handle cleanup
```

Every significant example must test:

* success;
* invalid input;
* timeout or cancellation;
* cleanup;
* no active-handle leak.

# 19. Topology Validation Matrix

Create a matrix:

| Capability         | Memory fake | Standalone | Replica set | Sharded cluster |
| ------------------ | ----------: | ---------: | ----------: | --------------: |
| Basic CRUD         |             |            |             |                 |
| Retryable reads    |             |            |             |                 |
| Retryable writes   |             |            |             |                 |
| Sessions           |             |            |             |                 |
| Transactions       |             |            |             |                 |
| Change streams     |             |            |             |                 |
| Read preference    |             |            |             |                 |
| Majority concerns  |             |            |             |                 |
| GridFS             |             |            |             |                 |
| Causal consistency |             |            |             |                 |

Populate the matrix from verified MongoDB and RawMongo behavior.

Do not mark a capability as validated without running the corresponding environment test.

# 20. Console Commands

Document every current RawMongo command with its exact signature.

At minimum:

```text
mongo:doctor

make:migration
make:schema

mongo:migrate
mongo:rollback
mongo:refresh
mongo:migrate:status
mongo:migrate:validate

mongo:schema:list
mongo:schema:validate
mongo:schema:inspect
mongo:schema:plan
mongo:schema:sync
```

Also document every installed Data Studio command separately.

For every command show:

* exact arguments;
* exact options;
* human output;
* JSON output;
* boot profile;
* required services;
* whether it mutates data;
* whether `--apply` is required;
* locking behavior;
* failure exit codes;
* cleanup.

Finite commands must not start:

* HTTP;
* WebSocket;
* TCP;
* UDP;
* Unified Server;
* Data Studio server;
* change-stream workers;
* outbox workers;
* file watchers;
* recurring health timers.

`db:studio` is an explicit long-running listener and must be documented as such.

# 21. Production Deployment Guide

Provide separate deployment guides for:

## Development standalone

* local MongoDB;
* compatibility profile;
* retries disabled;
* transactions and change streams not assumed.

## Production replica set

* secret URI;
* TLS;
* authentication;
* retryable reads and writes;
* transaction validation;
* change streams;
* majority concern;
* pool sizing;
* health;
* shutdown.

## Sharded cluster

* router endpoints;
* read preferences;
* transaction considerations;
* change streams;
* shard-key-aware queries;
* query-plan checks.

## Multi-process RawNode

* pool size per process;
* total connection budget;
* graceful deployment;
* readiness;
* fail-fast dependencies;
* migration ownership;
* outbox-worker ownership.

Include:

* backups;
* restore validation;
* index verification;
* migration rollout;
* schema drift;
* monitoring;
* capacity planning;
* credential rotation;
* certificate rotation;
* incident response.

# 22. Metrics and Observability

Demonstrate current metrics and add no invented metric names.

Create a reference explaining:

* commands;
* duration;
* failures;
* slow commands;
* retries;
* pool state;
* pool wait;
* topology;
* server selection;
* sessions;
* transactions;
* cursors;
* change streams;
* GridFS;
* cache;
* validation;
* migrations.

Metrics must not use high-cardinality labels for:

* full query;
* document ID;
* user ID;
* tenant ID;
* request ID;
* full collection namespace.

Use structured logs and traces for those values.

# 23. Benchmarks

Create reproducible benchmarks for:

```text
BSON encode
BSON decode
EJSON
on-demand document access
stream encoding
stream decoding
connection acquisition
insertOne
findOne
cursor iteration
bulk insert
aggregation
Model hydration
QueryBuilder overhead
cache hit
cache miss
transaction
change-stream receive
GridFS upload
GridFS download
schema inspection
migration discovery
```

Record:

* Node version;
* MongoDB version;
* RawMongo revision;
* BSON profile;
* RawMongo profile;
* topology;
* host hardware;
* network;
* document size;
* concurrency;
* pool size;
* warm/cold state;
* p50;
* p95;
* p99;
* throughput;
* CPU;
* memory;
* event-loop delay.

Compare RawMongo with the official MongoDB driver only under equivalent options, topology, durability, BSON behavior, and workloads.

Do not claim performance superiority without reproducible evidence.

# 24. Required Response Structure

Use exactly this structure:

1. **Source Audit and Canonical Runtime Map**
2. **Raw BSON, Driver, ORM, Enterprise, Schema, and Studio Boundaries**
3. **Verified Public APIs, Imports, Exports, and Bindings**
4. **Environment and Dotenv Layering**
5. **Compatibility, Production, and Strict Profiles**
6. **60-Second RawMongo Quick Start**
7. **BSON Types, EJSON, Views, Streaming, and Security**
8. **MongoClient, URI, Authentication, TLS, and Pooling**
9. **Topology, Read Preference, Concerns, and Server Selection**
10. **Operation Context, Deadlines, Cancellation, Delivery, and Retry**
11. **Database and Collection CRUD**
12. **Cursors, Streaming, Pagination, Aggregation, and Bulk Writes**
13. **Indexes, Admin, Search Indexes, and Query Plans**
14. **Sessions, Transactions, and Change Streams**
15. **GridFS**
16. **Models, Attributes, Hooks, Casts, and Serialization**
17. **QueryBuilder, Scopes, Macros, and Caching**
18. **Relationships, Repositories, and Tenancy**
19. **Factories, Faker, and Validator Integration**
20. **Unit of Work, Domain Events, Audit, and Outbox**
21. **Desired-State Schema and Migration Tooling**
22. **Data Studio**
23. **RawNode Framework and HTTP Integration**
24. **Auth, Access, Session, Live, Editor, and Events Integration**
25. **Security and Failure-Injection Examples**
26. **Metrics, Health, Diagnostics, and Console Commands**
27. **Testing and Topology Validation**
28. **Complete Article Platform**
29. **Complete Multi-Tenant Commerce Platform**
30. **Complete Enterprise Operations Platform**
31. **Benchmarks**
32. **Production Deployment Guide**
33. **API-to-Example Index**
34. **Validation Status and External Requirements**
35. **Final Usage Checklist**

After the API map and environment explanation, present the 60-second quick start immediately.

# 25. Mandatory File Presentation Format

For every new example file, use exactly:

**File**: `examples/rawmongo/04-client-quick-start/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
// complete production-ready source
```

For every modification to an existing application file, use exactly:

**File**: `config/rawmongo.js`

**Anchor**: Locate this exact line or block:

```js
// exact source copied from the latest uploaded file
```

**Action**: Replace it with:

or:

**Action**: Insert before it:

or:

**Action**: Insert after it:

**Payload**:

```js
// complete replacement or insertion
```

Never use line numbers.

Never use approximate anchors.

Never use anchors from older uploads.

Do not modify RawMongo Core merely to make an example easier.

When an example exposes a missing API, document the gap rather than silently inventing a method.

# 26. Code Completeness Rules

Do not use:

```js
// ...
// omitted
// existing implementation
// configure this yourself
// add your logic here
// TODO
```

Every example must include:

* complete imports;
* complete model classes;
* complete schemas;
* complete migrations;
* complete controllers;
* complete repositories;
* complete configuration;
* complete error handling;
* complete cleanup;
* real assertions;
* exact commands;
* expected output.

Every public method must exist in the current source.

Every command signature must be exact.

Every topology requirement must be stated.

Every active resource must be closed.

# 27. Optional Downloadable Cookbook

When practical, produce:

```text
rawnode-rawmongo-complete-cookbook/
├── examples/
├── applications/
├── database/
├── tests/
├── env/
├── docs/
├── benchmarks/
├── tools/
├── MANIFEST.json
└── README.md
```

Include:

* source checks;
* import checks;
* package-export checks;
* BSON compatibility checks;
* type checks;
* tests;
* topology-gated tests;
* SHA-256 manifest;
* zero external dependencies.

# 28. Final Acceptance Criteria

The guide is complete only when:

1. The latest RawMongo source was audited.
2. The latest BSON source was audited.
3. Canonical and compatibility implementations are separated.
4. Every public RawMongo export is mapped.
5. Every public BSON export is mapped.
6. Every service binding is documented.
7. Every application helper is verified.
8. Configuration ownership is explained.
9. Every supplied environment key is audited.
10. Missing production keys are identified.
11. A 60-second connection example works.
12. BSON primitives are demonstrated.
13. EJSON is demonstrated.
14. BSON budgets are demonstrated.
15. BSON streaming is demonstrated.
16. RawMongo BSON integration is demonstrated.
17. URI parsing is demonstrated.
18. URI redaction is demonstrated.
19. Authentication is demonstrated.
20. TLS is demonstrated.
21. Pool behavior is demonstrated.
22. Pool capacity failure is demonstrated.
23. Topology selection is demonstrated.
24. Read preference is demonstrated.
25. Operation context is demonstrated.
26. Deadline propagation is demonstrated.
27. Cancellation is demonstrated.
28. Every delivery state is explained.
29. Retry safety is demonstrated.
30. Ambiguous writes are not blindly retried.
31. CRUD operations are demonstrated.
32. Write results are normalized correctly.
33. Cursors are demonstrated.
34. Cursor cleanup is demonstrated.
35. Unbounded cursor materialization is discouraged.
36. Cursor pagination is demonstrated.
37. Aggregation is demonstrated.
38. Bulk writes are demonstrated.
39. Index management is demonstrated.
40. Query-plan validation is demonstrated.
41. Sessions are demonstrated.
42. Transactions are replica-set gated.
43. Transaction retry behavior is demonstrated.
44. Change streams are topology gated.
45. Resume tokens are demonstrated.
46. GridFS upload is streamed.
47. GridFS download is streamed.
48. GridFS cleanup is demonstrated.
49. Models are demonstrated.
50. Model persistence is demonstrated.
51. Casts and defaults are demonstrated.
52. Hooks are demonstrated.
53. Virtuals are demonstrated.
54. Mass assignment is protected.
55. Dirty tracking is demonstrated.
56. Atomic model updates are demonstrated.
57. QueryBuilder is demonstrated.
58. Query scopes are demonstrated.
59. Query macros are demonstrated.
60. Query cache behavior is demonstrated.
61. Relationships are demonstrated.
62. N+1 avoidance is demonstrated.
63. Repositories are demonstrated.
64. Tenant repositories are demonstrated.
65. Tenant context is demonstrated.
66. Cross-tenant access is tested.
67. Factories are demonstrated.
68. Faker remains optional.
69. Native validation remains authoritative.
70. RawNode Validator integration is demonstrated.
71. Unit of Work is demonstrated.
72. Identity-map behavior is demonstrated.
73. Domain events are demonstrated.
74. Audit is demonstrated.
75. Transactional outbox is demonstrated.
76. Desired-state schemas are demonstrated.
77. Schema inspection is demonstrated.
78. Schema planning is demonstrated.
79. Guarded synchronization is demonstrated.
80. Migration generation is demonstrated.
81. Migration execution is demonstrated.
82. Migration rollback is demonstrated.
83. Migration checksums are validated.
84. Fenced migration ownership is demonstrated.
85. RawMongo Doctor is documented.
86. Metrics are demonstrated.
87. Health and readiness are distinguished.
88. Structured errors are mapped.
89. Extension registries are demonstrated.
90. Production registries freeze.
91. Data Studio installation is demonstrated.
92. Data Studio contracts are demonstrated.
93. Relation graphs are demonstrated.
94. Schema drift is demonstrated.
95. Index coverage is demonstrated.
96. Query analysis is demonstrated.
97. Seed safety is demonstrated.
98. Stories and snapshots are demonstrated.
99. Data manifests are demonstrated.
100. Current Console commands are exact.
101. Destructive commands require explicit intent.
102. Finite commands start no network listener.
103. Finite commands start no background worker.
104. Machine-readable output remains valid JSON.
105. Memory testing APIs are demonstrated.
106. Live MongoDB tests are environment-gated.
107. Standalone and replica-set capabilities are separated.
108. TLS tests are environment-gated.
109. Authentication tests are environment-gated.
110. Failure injection covers ambiguous outcomes.
111. Graceful shutdown is demonstrated.
112. Shutdown is idempotent.
113. Cursors do not leak.
114. Sessions do not leak.
115. Change streams do not leak.
116. GridFS streams do not leak.
117. Pool waiters do not leak.
118. BSON workers do not leak.
119. Data Studio does not leak a server.
120. No `MaxListenersExceededWarning` occurs.
121. Type declarations match runtime APIs.
122. Package-consumer checks pass.
123. Source checks pass.
124. Compatibility checks pass.
125. Security tests pass.
126. Unit tests pass.
127. Integration tests pass.
128. Benchmarks are reproducible.
129. Performance claims are evidence-based.
130. No external dependency is introduced.
131. No invented API appears.
132. No placeholder code remains.
133. Existing RawMongo behavior is not silently broken.

The final result should function as the authoritative **RawMongo Handbook and Cookbook**:

```text
wire-native
BSON-complete
topology-aware
pool-bounded
deadline-aware
cancellation-aware
delivery-honest
transaction-capable
change-stream-capable
GridFS-capable
ORM-fluent
relationship-rich
tenant-safe
cache-aware
schema-driven
migration-safe
event-driven
observable
testable
zero-dependency
production-ready
enterprise-ready
```

The guide must be approachable enough for a developer making their first MongoDB query, deep enough for an architect designing transactional multi-tenant persistence, and rigorous enough for an operator running RawMongo against authenticated, TLS-protected replica sets and sharded production clusters.
