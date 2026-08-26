---
title: RawMongo
description: A RawNode-native MongoDB wire driver, topology engine, shell facade, fluent query builder, ORM, migrations, GridFS, and production runtime.
section: rawmongo
docsNode: framework.rawmongo
docPath: rawmongo
category: Database
tags: [rawmongo, mongodb, driver, orm, query-builder, migrations, gridfs, observability]
audience: [application-developer, platform-engineer, framework-maintainer]
sourceFile: src/rawmongo/index.js
toc: true
tocDepth: 3
verifiedAt: 2026-07-20
verifiedAgainst: RawMongo enterprise source snapshot
---

# RawMongo

**One MongoDB layer—from wire protocol and topology selection to fluent queries, domain models, migrations, GridFS, and production operations.**

RawMongo is the database runtime for RawNode. It combines a Node.js-native MongoDB driver, a `mongosh`-style database facade, a Laravel-inspired query builder and model layer, migration and schema tooling, streaming GridFS, and operational diagnostics behind one consistent ESM API.

Use the lowest level that fits the job. Move between layers without changing database clients or abandoning MongoDB concepts.

```js picker
import { Mongo } from '@rawnode/rawmongo';

await Mongo.connect(process.env.MONGO_URI, {
  profile: 'production',
  dbName: 'app',
});

// Shell-style access
const activeUsers = await Mongo.db('app').users
  .find({ active: true })
  .sort({ createdAt: -1 })
  .limit(20)
  .toArray();

// Fluent access
const page = await Mongo.table('users')
  .where('active', true)
  .orderByDesc('createdAt')
  .paginate(20, 1);

await Mongo.close();
```

> [!NOTE]
> RawMongo is designed as a progressive database stack. You can use `MongoClient`, `Db`, and `Collection` directly, adopt the `Mongo` facade for concise application code, add `QueryBuilder` where fluent composition helps, and use `Model` only for domains that benefit from schemas, hooks, relations, and lifecycle behavior.

---

## Why RawMongo

RawMongo is built for teams that want direct MongoDB control without giving up framework structure or production tooling.

- **Driver-level control** — `MongoClient`, `Db`, `Collection`, cursors, sessions, transactions, change streams, GridFS, and administrative commands follow familiar MongoDB concepts.
- **Shell ergonomics** — `Mongo.db('app').users.find(...)` provides concise `mongosh`-style collection access.
- **Fluent application queries** — `Mongo.table('users').where(...).paginate(...)` gives application services a composable query API.
- **Domain models** — schemas, casting, validation, hooks, soft deletes, optimistic concurrency, relationships, scopes, factories, serialization, and atomic mutations are available when needed.
- **Production runtime** — topology discovery, server selection, connection pools, deadlines, retries, backpressure, command middleware, typed errors, metrics, health checks, redaction, and diagnostics are first-class.
- **Operational data patterns** — tenancy contexts, repositories, unit of work, audit records, domain events, and an outbox dispatcher are included.
- **Schema and migration tooling** — index plans, index synchronization, collection validation, migration leases, status, rollback, refresh, and schema commands are built in.
- **Streaming file storage** — GridFS uploads and downloads use Node.js streams, bounded batches, cancellation, integrity checks, and incomplete-upload cleanup.
- **Framework-native integration** — RawNode’s service provider wires the configured client, database, schema manager, migrator, GridFS, cache, commands, and BSON types into the container.
- **No broad third-party runtime stack** — RawMongo is built on Node.js core and RawNode primitives instead of layering a large dependency graph around MongoDB access.

---

## Choose Your Level of Control

RawMongo exposes several complementary application styles.

| Style | Best for | Entry point |
|---|---|---|
| Shell-style | Scripts, seeders, admin tools, concise application queries | `Mongo.db()` |
| Driver-style | Migrations, compatibility work, explicit low-level operations | `MongoClient`, `Mongo.rawDb()` |
| Fluent query builder | Filters, pagination, conditional queries, caching, chunks | `Mongo.table()`, `QueryBuilder` |
| Domain models | Validation, hooks, relations, soft deletes, domain behavior | `Model` |
| Core runtime | Protocol, topology, pools, retries, extensions, diagnostics | focused core exports |

The styles are interoperable because they share the same client and database runtime.

```js picker
const nativeUsers = Mongo.rawDb('app').collection('users');
const shellUsers = Mongo.db('app').users;
const fluentUsers = Mongo.table('users');

await nativeUsers.insertOne({ name: 'Ada', active: true });
await shellUsers.updateOne({ name: 'Ada' }, { $set: { verified: true } });
const users = await fluentUsers.where('verified', true).get();
```

---

## Architecture at a Glance

```text
Application code
├── Model / Repository / Unit of Work
├── QueryBuilder
├── Mongo shell facade
└── MongoClient / Db / Collection
            │
            ▼
Operation context and middleware
├── request / correlation / trace context
├── deadlines and cancellation
├── retry policy and delivery state
├── result codecs
└── metrics and redaction
            │
            ▼
Topology and server selection
├── standalone
├── replica set
├── sharded cluster
├── load-balanced deployment
└── read preference / capability checks
            │
            ▼
Connection pools and wire protocol
├── bounded checkout queues
├── socket backpressure
├── TLS and authentication
├── OP_MSG / BSON
└── graceful connection lifecycle
```

The public root exports preserve familiar high-level APIs while focused public surfaces expose driver, ORM, migrations, GridFS, configuration, observability, testing, compatibility, integrations, and extensions independently.

---

## Installation

### Standalone package

```bash
npm install @rawnode/rawmongo
```

```js picker
import {
  Mongo,
  MongoClient,
  Model,
  QueryBuilder,
  Schema,
  Migrator,
  GridFSBucket,
  ObjectId,
} from '@rawnode/rawmongo';
```

The default export is `MongoClient`:

```js picker
import MongoClient from '@rawnode/rawmongo';
```

### Inside a RawNode application

```js picker
import {
  Mongo,
  Model,
  ObjectId,
} from '#rawmongo';
```

RawNode’s `RawMongoServiceProvider` can create and connect the client, bind the selected database, wire `Mongo` and `Model`, register migrations and schema commands, and connect the query cache when configured.

---

## Requirements and Feature Availability

RawMongo targets modern ESM-based Node.js applications and MongoDB-compatible deployments.

Feature availability depends on the selected server version and topology:

- transactions require session and transaction support;
- change streams require a supporting replica-set, sharded, or compatible topology;
- retryable writes require compatible server capabilities and write semantics;
- Atlas Search helpers require a deployment that supports the corresponding search-index commands;
- authentication mechanisms and TLS policy must match the deployment configuration.

Use `client.capabilities()`, `client.health()`, `client.diagnostics()`, or `mongo:doctor` to inspect the runtime instead of assuming a capability from configuration alone.

---

## Quick Start

### 1. Connect

```js picker
import { Mongo } from '@rawnode/rawmongo';

await Mongo.connect(process.env.MONGO_URI, {
  profile: 'production',
  dbName: 'app',
  maxPoolSize: 50,
});
```

### 2. Write and read documents

```js picker
const db = Mongo.db('app');

await db.users.insertOne({
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  active: true,
  createdAt: new Date(),
});

const user = await db.users.findOne({
  email: 'ada@example.com',
});

console.log(user);
```

### 3. Use the fluent query builder

```js picker
const users = await Mongo.table('users')
  .where('active', true)
  .whereNotNull('email')
  .orderByDesc('createdAt')
  .take(25)
  .get();
```

### 4. Close gracefully

```js picker
await Mongo.close();
```

`MongoClient.close()` closes active cursors, ends sessions, releases pooled server sessions, closes topology connections, and shuts down client-owned query-cache resources.

---

## Connection Profiles

RawMongo provides policy profiles that establish coherent defaults while remaining overrideable.

| Profile | Intended use | Default posture |
|---|---|---|
| `compat` | Migration, local development, familiar driver behavior | conservative pool, retries off, permissive timeouts |
| `production` | Normal production services | SDAM topology, retries on, bounded idle resources, production pool defaults |
| `strict` | Security- and resource-sensitive workloads | strict mode, finite default operation timeout, tighter cursor/message budgets, lower slow-command threshold |

```js picker
const client = new MongoClient(process.env.MONGO_URI, {
  profile: 'strict',
  maxPoolSize: 40,
  timeoutMS: 15_000,
  waitQueueTimeoutMS: 5_000,
});
```

Profiles cover topology, pool sizing, timeouts, retries, message limits, cursor limits, change-stream resume attempts, GridFS batch limits, command redaction, and slow-operation thresholds.

> [!TIP]
> Treat a profile as a baseline policy—not a substitute for workload testing. Size pools, deadlines, cursor limits, and retry budgets from measured concurrency and latency.

---

## Shell-Style Database Access

`Mongo.db()` returns a database proxy that treats unknown safe properties as collection names.

```js picker
const db = Mongo.db('app');

await db.products.insertOne({
  sku: 'RAW-001',
  name: 'RawNode Hoodie',
  price: 45,
  active: true,
});

const products = await db.products
  .find({ active: true })
  .sort({ name: 1 })
  .toArray();
```

Database methods remain available on the same object:

```js picker
await db.createCollection('audit_events');
const names = await db.getCollectionNames();
const stats = await db.stats();
const admin = db.admin();
```

Use `Mongo.rawDb()` when you want the unproxied `Db` object explicitly:

```js picker
const rawDb = Mongo.rawDb('app');
const users = rawDb.collection('users');
```

---

## Driver APIs

### MongoClient

`MongoClient` owns the topology, server selection, pools, sessions, command execution, metrics, extensions, and graceful shutdown lifecycle.

```js picker
import { MongoClient } from '@rawnode/rawmongo';

const client = new MongoClient(process.env.MONGO_URI, {
  profile: 'production',
  appName: 'orders-api',
  minPoolSize: 0,
  maxPoolSize: 60,
  retryReads: true,
  retryWrites: true,
  observability: {
    metrics: true,
    redact: true,
    slowMs: 50,
  },
});

await client.connect();

const db = client.db('orders');
const orders = db.collection('orders');
```

### Db

`Db` provides collection access and database-level operations:

```js picker
const db = client.db('app');

await db.createCollection('events');
await db.createIndex('events', { createdAt: -1 });
await db.createView('active_users', 'users', [
  { $match: { active: true } },
]);

const result = await db.command({ ping: 1 });
```

### Collection

`Collection` supports CRUD, aggregation, bulk writes, indexes, search indexes, explain plans, collection statistics, sharding helpers, and convenience finders.

```js picker
const users = db.collection('users');

const inserted = await users.insertOne({
  email: 'ada@example.com',
  active: true,
});

const updated = await users.updateOne(
  { _id: inserted.insertedId },
  { $set: { verified: true } },
);

const page = await users
  .find({ verified: true })
  .sort({ createdAt: -1 })
  .limit(20)
  .toArray();
```

Write results expose normalized acknowledged counts while retaining access to the raw server result.

### Cursors

Find and aggregation operations use async cursors with iteration and stream-friendly access.

```js picker
const cursor = users
  .find({ active: true })
  .sort({ createdAt: -1 })
  .batchSize(100);

try {
  for await (const user of cursor) {
    await processUser(user);
  }
} finally {
  await cursor.close();
}
```

Production profiles can bound cursor document counts, batch bytes, total bytes, and idle time.

---

## Query Builder

`QueryBuilder` provides Laravel-style composition while preserving MongoDB filters, options, and aggregation behavior.

```js picker
const result = await Mongo.table('orders')
  .where('status', 'paid')
  .whereBetween('createdAt', [from, to])
  .whereIn('currency', ['RWF', 'USD'])
  .orderByDesc('createdAt')
  .select('number', 'customer', 'total', 'currency')
  .paginate(25, 1);
```

Common capabilities include:

```txt
where / orWhere / grouped conditions
whereIn / whereNotIn
whereNull / whereNotNull
whereBetween / whereLike
select / project / addSelect
sort / latest / oldest / random order
pagination / cursor pagination
chunk / chunkById / async cursor / stream
firstOrCreate / updateOrCreate / atomic variants
upsertMany
soft-delete scopes
conditional when / unless / tap
population and relation counts
query caching
explain plans and plan policies
query budgets and index requirements
```

### Query plan policy

```js picker
const orders = await Mongo.table('orders')
  .where('status', 'pending')
  .requireIndex()
  .forbidInMemorySort()
  .maxDocumentsExamined(10_000)
  .orderBy('createdAt')
  .get();
```

Use `explain()`, `advise()`, and `assertPlan()` during development and performance testing to make query assumptions executable.

---

## Models and Domain Behavior

`Model` is optional. Use it where domain behavior, validation, lifecycle hooks, serialization, relationships, or optimistic concurrency justify an object model.

```js picker
import {
  Model,
  ObjectId,
  relations,
} from '@rawnode/rawmongo';

class User extends Model {
  static get collectionName() {
    return 'users';
  }

  static timestamps = true;
  static softDeletes = true;
  static versionKey = 'version';

  static fillable = [
    'name',
    'email',
    'active',
  ];

  static hidden = [
    'passwordHash',
  ];

  static get schema() {
    return {
      name: {
        type: String,
        required: true,
        trim: true,
      },
      email: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
      },
      active: {
        type: Boolean,
        default: true,
      },
      organizationId: {
        type: ObjectId,
        required: true,
      },
    };
  }
}

User.defineScope('active', (query) => {
  query.where('active', true);
});

const user = await User.create({
  name: 'Ada Lovelace',
  email: 'ADA@EXAMPLE.COM',
  organizationId,
});

const activeUsers = await User
  .scope('active')
  .latest()
  .get();
```

Model capabilities include:

```txt
schema casting and query casting
sync and async validation strategies
custom casts and registered extensions
timestamps and soft deletes
fillable / guarded mass assignment
hidden / visible / appended fields
virtuals, getters, setters, and serialization
hooks and lifecycle scratch data
partial updates and atomic mutation helpers
optimistic concurrency through versionKey
local and global scopes
request-safe database-scoped subclasses
polymorphic model registration
relationship loading and aggregation
cache integration
domain-event recording
```

### Relationships

```js picker
class Post extends Model {
  static get collectionName() {
    return 'posts';
  }
}

User.relation(
  'posts',
  relations.hasMany(Post, {
    foreignKey: 'user_id',
  }),
);

const userWithPosts = await User.query()
  .with('posts')
  .findOrFail(userId);
```

Supported relation definitions include:

```txt
belongsTo
hasOne
hasMany
belongsToMany
morphOne
morphMany
```

---

## Transactions, Unit of Work, and Domain Events

### Transactions

```js picker
await Mongo.transaction(
  async (session, { collection }) => {
    const accounts = collection('accounts');

    await accounts.updateOne(
      { _id: fromAccount },
      { $inc: { balance: -amount } },
      { session },
    );

    await accounts.updateOne(
      { _id: toAccount },
      { $inc: { balance: amount } },
      { session },
    );
  },
  {
    transactionOptions: {
      readConcern: { level: 'snapshot' },
      writeConcern: { w: 'majority' },
    },
  },
);
```

RawMongo tracks active sessions, transaction state, server-session pooling, commit/abort hooks, and transaction-related error labels.

### Unit of Work

```js picker
await Mongo.withUnitOfWork(
  async (unit) => {
    const order = new Order({
      customerId,
      status: 'pending',
    });

    order.recordEvent('order.created', {
      customerId,
    });

    unit.persist(order);
  },
  {
    transaction: true,
    audit: true,
    outbox: true,
  },
);
```

The unit-of-work layer can coordinate model persistence, optimistic concurrency, audit records, domain events, transactional outbox records, and after-commit/after-rollback callbacks.

---

## Multi-Tenancy and Async Context

RawMongo uses `AsyncLocalStorage` for request-safe operation context.

```js picker
await Mongo.context(
  {
    requestId,
    correlationId,
    traceId,
    tenantId,
  },
  async () => {
    await service.handleRequest();
  },
);
```

Context values can flow into command execution without manually passing them through every method.

Tenant-aware models and queries can use row-level scoping:

```js picker
class Invoice extends Model {
  static tenantKey = 'tenant_id';
}

await runTenantContext('tenant-001', async () => {
  const invoices = await Invoice.query().get();
});
```

`TenantManager` also supports bounded database- or cluster-per-tenant client resolution with idle eviction. Bypassing tenant scope requires an explicit capability rather than a casual boolean flag.

---

## Change Streams

```js picker
const stream = Mongo.watch(
  [
    {
      $match: {
        operationType: {
          $in: ['insert', 'update', 'replace'],
        },
      },
    },
  ],
  {
    fullDocument: 'updateLookup',
    maxResumeAttempts: 3,
  },
);

try {
  for await (const change of stream) {
    await publishChange(change);
  }
} finally {
  await stream.close();
}
```

RawMongo’s change-stream layer tracks resume tokens, bounded resume attempts, cancellation, cursor lifecycle, and change-stream diagnostics.

---

## GridFS

RawMongo includes a production-oriented `GridFSBucket` built around Node.js streams.

### Upload

```js picker
import { pipeline } from 'node:stream/promises';
import { createReadStream } from 'node:fs';
import { Mongo } from '@rawnode/rawmongo';

const bucket = Mongo.gridfs({
  bucketName: 'documents',
});

const upload = bucket.openUploadStream(
  'report.pdf',
  {
    metadata: {
      contentType: 'application/pdf',
      ownerId,
    },
    maxBytes: 25 * 1024 * 1024,
    hashAlgorithm: 'sha256',
  },
);

await pipeline(
  createReadStream('./report.pdf'),
  upload,
);

console.log(upload.id);
```

### Download

```js picker
import { pipeline } from 'node:stream/promises';
import { createWriteStream } from 'node:fs';

await pipeline(
  bucket.openDownloadStream(fileId),
  createWriteStream('./downloaded-report.pdf'),
);
```

The implementation supports bounded chunk batching, stream backpressure, abort signals, deadlines, upload-size limits, integrity hashes, incomplete-upload tracking, cleanup, file inspection, orphaned-chunk discovery, verification, and repair operations.

---

## Schema and Migrations

MongoDB is schemaless, but production systems still need repeatable collection policy, validators, indexes, and migration history.

### Schema definition

```js picker
import { Schema } from '@rawnode/rawmongo';

await Schema.create('users', (table) => {
  table.validator(
    {
      $jsonSchema: {
        bsonType: 'object',
        required: ['email', 'createdAt'],
        properties: {
          email: { bsonType: 'string' },
          active: { bsonType: 'bool' },
          createdAt: { bsonType: 'date' },
        },
      },
    },
    'strict',
    'error',
  );

  table.unique('email');
  table.index({ active: 1, createdAt: -1 });
});
```

### Index planning and synchronization

```js picker
const plan = await Schema.diff('users', (table) => {
  table.unique('email');
  table.index({ active: 1, createdAt: -1 });
});

console.log(plan);

await Schema.syncIndexes(
  'users',
  (table) => {
    table.unique('email');
    table.index({ active: 1, createdAt: -1 });
  },
  {
    rebuildChanged: true,
    dropUnknown: false,
  },
);
```

### Migration commands

```bash
node raw mongo:migrate
node raw mongo:rollback --step=1
node raw mongo:refresh
node raw mongo:migrate:status
node raw mongo:migrate:validate
node raw mongo:schema:plan users
node raw mongo:schema:sync users
```

The migrator supports ordered migration discovery, batches, rollback, status, validation, and distributed migration leases so multiple application instances do not intentionally run the same migration concurrently.

---

## Authentication, TLS, and Connection Security

The core runtime exposes authentication mechanisms for:

```txt
SCRAM-SHA-256
SCRAM-SHA-1
MONGODB-X509
PLAIN
```

Connection policy supports:

```txt
standard and SRV connection strings
TLS context and certificate policy
server-name verification
bounded handshake and authentication deadlines
credential rotation
TLS-context rotation
connection-pool generation clearing
redacted connection diagnostics
```

```js picker
await client.rotateCredentials({
  username: nextUsername,
  password: nextPassword,
  authSource: 'admin',
});

await client.rotateTlsContext({
  ca,
  cert,
  key,
  servername: 'cluster.example.com',
});
```

Credential and TLS rotations update future connections without replacing the public client facade. Existing pools can be cleared so new sockets adopt the new policy.

> [!SECURITY]
> Keep credentials in the RawNode configuration/secret layer. Do not log raw connection strings or unredacted command payloads. Leave command redaction enabled unless a tightly controlled diagnostic workflow requires otherwise.

---

## Reliability, Deadlines, and Retry Safety

RawMongo classifies operations and tracks whether a write was admitted, attempted, rejected by the server, or left with an unknown outcome.

Reliability features include:

```txt
operation deadlines
AbortSignal cancellation
server-selection deadlines
pool wait-queue deadlines
bounded retry budgets
retryable read/write classification
MongoDB error-label handling
write delivery state
ambiguous-write metrics
backpressure errors
normalized write results
```

```js picker
const controller = new AbortController();

const result = await db.collection('orders').findOne(
  { number: 'ORD-1001' },
  {
    timeoutMS: 2_000,
    signal: controller.signal,
    retryReads: true,
  },
);
```

Retries are not a generic “repeat everything” mechanism. RawMongo evaluates command type, server capability, error labels, delivery state, transaction context, retry budget, and caller policy before retrying.

---

## Typed Errors

RawMongo normalizes transport, server, validation, concurrency, and migration failures into a typed hierarchy.

Important types include:

```txt
RawMongoConfigurationError
RawMongoProtocolError
RawMongoNetworkError
RawMongoConnectionError
RawMongoAuthenticationError
RawMongoTimeoutError
RawMongoAbortError
RawMongoPoolTimeoutError
RawMongoPoolClosedError
RawMongoBackpressureError
RawMongoCommandError
RawMongoWriteError
RawMongoDuplicateKeyError
RawMongoValidationError
RawMongoTransactionError
RawMongoConcurrencyError
RawMongoServerSelectionError
RawMongoQueryPlanError
RawMongoCursorError
RawMongoChangeStreamError
RawMongoMigrationError
```

Errors can carry operational context such as:

```txt
RawMongo error code
MongoDB server code and code name
MongoDB error labels
retryability
operation phase
delivery state
database and collection
command name
request, correlation, and trace IDs
structured details
original cause
```

```js picker
import {
  RawMongoDuplicateKeyError,
  RawMongoTimeoutError,
} from '@rawnode/rawmongo';

try {
  await users.insertOne({ email });
} catch (error) {
  if (error instanceof RawMongoDuplicateKeyError) {
    throw new Error('That email already exists.');
  }

  if (error instanceof RawMongoTimeoutError) {
    metrics.increment('users.mongo_timeout');
  }

  throw error;
}
```

---

## Observability and Diagnostics

RawMongo emits client and topology events, records low-cardinality metrics, exposes layered health checks, and provides redacted diagnostics.

### Command events

```js picker
client.on('commandStarted', (event) => {
  logger.debug('Mongo command started', event);
});

client.on('commandSlow', (event) => {
  logger.warn('Slow Mongo command', event);
});

client.on('commandFailed', (event) => {
  logger.error('Mongo command failed', event);
});
```

Topology, server-selection, heartbeat, connection-pool, cursor, session, transaction, change-stream, GridFS, and migration events are also exposed.

### Metrics

```js picker
const snapshot = client.metrics();
const prometheus = client.exportPrometheus();
```

Metrics cover command counts and latency, failures, retries, ambiguous writes, pool checkout behavior, pool gauges, cursors, sessions, and runtime events.

### Layered health

```js picker
const health = await client.health({
  readiness: true,
  ping: true,
  timeoutMS: 2_000,
});
```

Health distinguishes:

```txt
liveness
server-selection readiness
authenticated deep ping
degraded-but-serving states
pool saturation
pool waiters
topology compatibility
replica-set primary availability
open-cursor pressure
```

### Diagnostics

```js picker
const diagnostics = client.diagnostics();
```

Diagnostics include redacted URI information, topology and pool snapshots, sessions, capabilities, metrics, query cache, extension registries, TLS policy, and effective reliability settings.

### Doctor command

```bash
node raw mongo:doctor
```

The doctor can inspect topology, servers, pools, capabilities, sessions, cursors, TLS certificates, metrics, query cache, migrations, and health in one structured report.

---

## Query Cache

RawMongo can coordinate query caching through RawNode Cache or another compatible cache backend.

```js picker
client.setQueryCache(cache, {
  prefix: 'rawmongo:qcache',
  staleSeconds: 30,
  negativeTTLSeconds: 15,
});

const users = await User.query()
  .where('active', true)
  .cache(60)
  .get();
```

The cache coordinator supports stable cache keys, cloning policy, negative caching, tags, stale data policy, and model/query integration. Writes can invalidate relevant tags rather than requiring application-wide cache flushes.

---

## Extensions

RawMongo provides bounded, deterministic extension registries for:

```txt
command middleware
query macros
validators
casts
result codecs
cache strategies
topology observers
```

```js picker
client.registerExtension(
  'queryMacros',
  'recent',
  (query, days = 7) => {
    const since = new Date(
      Date.now() - days * 86_400_000,
    );

    return query.where('createdAt', '>=', since);
  },
);

client.freezeExtensions();
```

Registries are bounded and can be frozen during production boot so request handlers cannot mutate process-wide behavior accidentally.

---

## Testing and Compatibility

RawMongo includes in-memory and scripted test primitives:

```txt
MemoryMongoClient
MemoryDb
MemoryCollection
MemoryCursor
ScriptedConnection
FakeClock
filter matching
update application
```

```js picker
import {
  MemoryMongoClient,
  Model,
} from '@rawnode/rawmongo';

const client = new MemoryMongoClient();
Model.setClient(client);

await User.create({
  name: 'Test User',
  active: true,
});

const user = await User.query()
  .where('active', true)
  .first();
```

Compatibility helpers can capture and compare the public RawMongo surface, helping maintainers identify accidental API drift across releases.

---

## RawNode Framework Integration

`RawMongoServiceProvider` connects RawMongo to the RawNode application container.

Typical bindings include:

```txt
mongoClient
rawmongo
rawmongo.client
db
database
mongo.admin
mongo.gridfs
mongo.migrator
mongo.schema
rawmongo.metrics
rawmongo.health
Model
Mongo
QueryBuilder
Collection
Validator
Schema
Migrator
BSON types
```

Framework usage:

```js picker
export default class UserController {
  static properties = ['rawmongo.client'];

  constructor(client) {
    this.client = client;
  }

  async index(req, res) {
    const users = await this.client
      .db('app')
      .collection('users')
      .find({ active: true })
      .limit(50)
      .toArray();

    return res.json({ users });
  }
}
```

The provider can also:

```txt
read RawMongo and legacy database configuration
select a compatibility profile
connect eagerly or lazily
fail fast or continue in development
wire the query cache
register console commands
configure migrations
close owned clients during teardown
```

---

## Production Configuration

A production configuration should make limits and failure policy explicit.

```env
MONGO_ENABLED=true
MONGO_PROFILE=production
MONGO_EAGER_CONNECT=true
MONGO_FAIL_FAST=true

MONGO_MIN_POOL_SIZE=0
MONGO_MAX_POOL_SIZE=100
MONGO_MAX_CONNECTING=2
MONGO_WAIT_QUEUE_TIMEOUT_MS=10000
MONGO_MAX_IDLE_TIME_MS=60000

MONGO_SERVER_SELECTION_TIMEOUT_MS=30000
MONGO_CONNECT_TIMEOUT_MS=10000
MONGO_HANDSHAKE_TIMEOUT_MS=10000
MONGO_AUTH_TIMEOUT_MS=15000
MONGO_TIMEOUT_MS=0

MONGO_RETRY_READS=true
MONGO_RETRY_WRITES=true
MONGO_RETRY_ATTEMPTS=1

MONGO_OBSERVABILITY=true
MONGO_METRICS=true
MONGO_REDACT_COMMANDS=true
MONGO_SLOW_COMMAND_MS=50
MONGO_LOG_SLOW_COMMANDS=true
MONGO_LOG_COMMAND_FAILURES=true

MONGO_HEALTH_CHECK_ON_BOOT=true
MONGO_HEALTH_PING=true
MONGO_HEALTH_TIMEOUT_MS=2000

MONGO_CACHE_ENABLED=true
MONGO_COMMANDS_ENABLED=true
MONGO_FREEZE_EXTENSIONS=true
```

Credentials and connection endpoints belong in the database/secret configuration, not in logs or public diagnostics.

### Production checklist

- choose `production` or `strict` deliberately;
- set a finite pool wait timeout;
- size pools from measured concurrency;
- set operation deadlines for user-facing work;
- keep command redaction enabled;
- enable slow-command and failure reporting;
- expose liveness and readiness separately;
- monitor pool waiters, saturation, retries, and ambiguous writes;
- bound cursors and GridFS uploads;
- run migrations under a lease;
- freeze extension registries after boot;
- close the client during graceful shutdown;
- test transactions and change streams against the actual deployment topology.

---

## Migration from the Official MongoDB Node.js Driver

RawMongo intentionally preserves familiar concepts:

```js picker
// Familiar driver-style code
const client = new MongoClient(uri);
await client.connect();

const users = client
  .db('app')
  .collection('users');

const user = await users.findOne({ email });
```

A gradual migration can proceed in layers:

1. replace the client and retain `db().collection()` code;
2. adopt typed errors, deadlines, health, and diagnostics;
3. introduce `Mongo.db()` for shell-like application code;
4. use `Mongo.table()` where fluent composition improves readability;
5. introduce `Model` only for domains that benefit from lifecycle behavior;
6. move schema/index changes into migrations;
7. use unit-of-work, tenancy, and outbox patterns where operational requirements justify them.

RawMongo does not require an all-or-nothing ORM rewrite.

---

## Explore RawMongo

RawMongo is organized as focused primitive documentation products. Entering a submodule changes the sidebar to that submodule’s own guides and API surface.

### Core Driver

| Module | Purpose |
|---|---|
| [MongoClient](/docs/1.x/rawmongo/mongo-client) | Client lifecycle, topology, command execution, sessions, metrics, and diagnostics |
| [Db](/docs/1.x/rawmongo/db) | Database access, commands, views, indexes, profiling, and sibling databases |
| [Collection](/docs/1.x/rawmongo/collection) | CRUD, aggregation, bulk writes, indexes, search indexes, and collection operations |
| [Cursor](/docs/1.x/rawmongo/cursor) | Async iteration, batching, limits, streams, and cursor lifecycle |
| [Pool](/docs/1.x/rawmongo/pool) | Connection pooling, checkout queues, backpressure, and lifecycle |
| [Protocol](/docs/1.x/rawmongo/protocol) | Wire protocol, OP_MSG, checksums, deadlines, and operation execution |

### Data Modeling and ORM

| Module | Purpose |
|---|---|
| [Mongo](/docs/1.x/rawmongo/mongo) | Shell-style facade, connection helpers, transactions, health, and BSON helpers |
| [Builder](/docs/1.x/rawmongo/builder) | Fluent filters, writes, pagination, chunks, caching, and query policy |
| [Model](/docs/1.x/rawmongo/model) | Schemas, casting, hooks, relationships, soft deletes, concurrency, and serialization |
| [Schema](/docs/1.x/rawmongo/schema) | Collection validators, indexes, index plans, and schema synchronization |
| [Validator](/docs/1.x/rawmongo/validator) | Model/database validation strategies and adapters |

### Advanced and Operations

| Module | Purpose |
|---|---|
| [Admin](/docs/1.x/rawmongo/admin) | Administrative commands, topology inspection, diagnostics, and operations |
| [Auth](/docs/1.x/rawmongo/auth) | SCRAM, X.509, PLAIN, TLS, and authentication policy |
| [Change Stream](/docs/1.x/rawmongo/change-stream) | Realtime database changes, resume tokens, retries, and lifecycle |
| [GridFS](/docs/1.x/rawmongo/gridfs) | Stream-based large-file storage, integrity, cleanup, and repair |
| [Migrator](/docs/1.x/rawmongo/migrator) | Migration discovery, batches, rollback, status, validation, and leases |
| [Session](/docs/1.x/rawmongo/session) | Client sessions, transactions, session pools, and commit/rollback hooks |

---

## Security Guidance

RawMongo provides transport security, authentication mechanisms, redaction, deadlines, bounded resources, and typed errors. It does not replace application authorization.

Application responsibilities still include:

```txt
restricting administrative commands
validating user-supplied filters and updates
authorizing tenant and collection access
preventing operator injection where filters are assembled dynamically
protecting connection credentials
controlling raw command access
redacting sensitive application fields
limiting upload sizes and query result sizes
using least-privilege database users
```

> [!WARNING]
> Do not expose `Db.command()`, `Admin.command()`, or arbitrary aggregation/update documents directly to untrusted callers. Wrap database capabilities behind application-specific validation and authorization.

---

## Frequently Asked Questions

### Is RawMongo a replacement for the official MongoDB driver?

RawMongo can serve as the primary MongoDB driver in a RawNode application. Its driver layer intentionally uses familiar `MongoClient`, `Db`, `Collection`, cursor, session, and change-stream concepts, while adding RawNode-native runtime behavior and higher-level APIs.

### Is RawMongo an ORM?

It includes an ORM, but the ORM is optional. You can use only the driver, only the shell facade, only the query builder, or mix all layers by domain.

### Is RawMongo Mongoose-compatible?

The model layer provides many Mongoose-familiar concepts—schemas, casting, validation, hooks, virtuals, population, relationships, change tracking, and serialization—but RawMongo is not implemented as a Mongoose wrapper. Use the RawMongo model and query contracts documented here.

### Does RawMongo block the event loop?

Database I/O, topology monitoring, cursor iteration, transactions, and GridFS use asynchronous APIs and Node.js streams. Application callbacks can still block the event loop if they perform expensive synchronous work.

### Can one application use multiple databases?

Yes. Use `client.db(name)`, `Mongo.db(name)`, model-level database bindings, or request-safe database-scoped model subclasses. Multi-tenant workloads can also use tenant context or a bounded tenant client manager.

### Does RawMongo support transactions?

Yes, when the selected MongoDB topology reports transaction support. Use `client.withTransaction()`, `Mongo.transaction()`, or transactional unit-of-work flows.

### Does RawMongo support change streams?

Yes, when the deployment supports them. The implementation includes resume handling, bounded resume attempts, cancellation, and diagnostics.

### Can I use RawMongo without the RawNode framework?

Yes. Instantiate `MongoClient` directly or use `Mongo.connect()`. The service provider is an integration layer, not a requirement.

### How should I choose between `Mongo.db()`, `Mongo.rawDb()`, `Mongo.table()`, and `Model`?

- use `Mongo.db()` for concise shell-style access;
- use `Mongo.rawDb()` for explicit driver-style code;
- use `Mongo.table()` for fluent application queries;
- use `Model` when domain lifecycle and relationships justify it.

### Where should I begin?

Start with the [Quick Start](/docs/1.x/rawmongo/quick-start), then choose the submodule that matches your level of abstraction. For production deployment, continue with [Architecture](/docs/1.x/rawmongo/architecture), [Configuration](/docs/1.x/rawmongo/configuration), [MongoClient](/docs/1.x/rawmongo/mongo-client), [Pool](/docs/1.x/rawmongo/pool), and [Admin](/docs/1.x/rawmongo/admin).

---

## Next Steps

- [Quick Start](/docs/1.x/rawmongo/quick-start)
- [Main Features](/docs/1.x/rawmongo/main-features)
- [Architecture](/docs/1.x/rawmongo/architecture)
- [Configuration](/docs/1.x/rawmongo/configuration)
- [MongoClient](/docs/1.x/rawmongo/mongo-client)
- [Model](/docs/1.x/rawmongo/model)
- [Admin](/docs/1.x/rawmongo/admin)
- [API Reference](/docs/1.x/api/rawmongo)

