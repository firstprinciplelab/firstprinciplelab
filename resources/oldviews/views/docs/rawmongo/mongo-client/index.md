---
title: RawMongo MongoClient
description: Native-driver-compatible MongoDB client, zero-dependency connection engine, connection pool owner, command executor, session manager, and cluster-level change-stream entry point for RawMongo.
version: 1.x
canonical: /docs/1.x/rawmongo/mongo-client
---


**RawMongo MongoClient is the native-driver-style connection entry point for RawMongo.**

It is the class that opens the MongoDB connection, creates and owns the connection pool, selects databases, executes wire-protocol commands, starts sessions, coordinates transaction metadata, wires the RawMongo ORM/facade, and exposes cluster-level change streams.

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 2,
  maxPoolSize: 20,
  tls: true,
});

await client.connect();

const db = client.db('app');
const users = db.collection('users');

await users.insertOne({
  name: 'Alice',
  email: 'alice@example.com',
  active: true,
  created_at: new Date(),
});

const results = await users
  .find({ active: true })
  .sort({ created_at: -1 })
  .limit(20)
  .toArray();

await client.close();
```

RawMongo MongoClient is designed for teams that want the familiar shape of the MongoDB Native Node.js Driver while staying inside the RawNode philosophy: **primitive Node.js, zero dependency bloat, async-first execution, direct protocol control, and framework-level developer joy.**

---

### View Official Documentation

You are reading the official RawNode documentation page for:

```txt picker
http://localhost:3000/docs/1.x/rawmongo/mongo-client
```

Related RawMongo pages:

```txt picker
/docs/1.x/rawmongo
/docs/1.x/rawmongo/mongo
/docs/1.x/rawmongo/db
/docs/1.x/rawmongo/collection
/docs/1.x/rawmongo/cursor
/docs/1.x/rawmongo/model
/docs/1.x/rawmongo/builder
/docs/1.x/rawmongo/change-stream
/docs/1.x/rawmongo/gridfs
/docs/1.x/rawmongo/auth
/docs/1.x/rawmongo/admin
```

---

### What MongoClient Is

**MongoClient is the root runtime object for RawMongo database connectivity.**

It owns the connection lifecycle:

```txt picker
MongoClient
  ├── parses the connection URI
  ├── extracts host, port, credentials, authSource, and pool sizing
  ├── creates the ConnectionPool
  ├── opens TCP/TLS sockets
  ├── performs MongoDB hello handshake
  ├── authenticates with SCRAM-SHA-256 when credentials exist
  ├── creates Db instances
  ├── executes commands through pooled connections
  ├── injects sessions and transaction metadata
  ├── exposes cluster-level change streams
  └── closes sockets during shutdown
```

In RawMongo, application code can use MongoDB through three layers:

```txt picker
1. MongoClient        Low-level native-driver-style access
2. Mongo facade       Shell-like + framework-friendly access
3. Model/Builder      ORM and fluent application queries
```

`MongoClient` is the lowest application-facing layer. It is the layer you choose when you want the closest migration path from the official MongoDB Native Node.js Driver.

---

### Strongest Selling Points

#### 1. Native-driver-style migration path

RawMongo MongoClient keeps the same mental model developers already know:

```js picker
const client = new MongoClient(uri);
await client.connect();

const db = client.db('app');
const users = db.collection('users');

await users.findOne({ email });
```

That means a migration can start with import replacement and progressively adopt RawMongo-specific features later.

---

#### 2. Zero-dependency connection engine

MongoClient is backed by RawMongo’s own connection pool, wire protocol, session layer, and command executor. It uses primitive Node.js capabilities such as events, TCP/TLS sockets, buffers, streams, and BSON serialization through RawMongo’s BSON alias.

The result is a driver architecture built for direct control, fewer layers, and lower framework overhead.

---

#### 3. Built-in connection pooling

MongoClient creates a `ConnectionPool` during `connect()` and warms up the configured minimum pool size.

```js picker
const client = new MongoClient('mongodb://localhost:27017/app', {
  minPoolSize: 2,
  maxPoolSize: 30,
});

await client.connect();
```

The pool uses hot connection reuse, creates new connections up to `maxPoolSize`, and returns connections to the available stack after each command.

---

#### 4. Command-level protocol control

Every database and collection operation ultimately flows through:

```js picker
await client.executeCommand(dbName, command, options);
```

That makes MongoClient the central point for:

```txt picker
$db injection
read preference conversion
session id injection
transaction metadata injection
connection acquisition
command dispatch
connection release
```

This is why RawMongo can offer native-driver-like options while still keeping a compact and transparent command pipeline.

---

#### 5. Automatic Model and Mongo facade wiring

When the client connects, it automatically wires:

```txt picker
Model.setClient(client)
Mongo.setClient(client)
Mongo.setDbName(defaultDb)
```

That means once the client is connected, these immediately work:

```js picker
import { Mongo, Model } from '#rawmongo';

await client.connect();

await Mongo.db().users.findOne({});
await User.query().where('active', true).get();
```

`MongoClient` powers the lower-level runtime, while `Mongo`, `Model`, and `QueryBuilder` provide developer-joy layers above it.

---

#### 6. Session and transaction support

MongoClient can start logical sessions:

```js picker
const session = client.startSession();

try {
  session.startTransaction();

  await client.db('app').collection('orders').insertOne(order, { session });
  await client.db('app').collection('ledger').insertOne(entry, { session });

  await session.commitTransaction();
} catch (error) {
  await session.abortTransaction();
  throw error;
} finally {
  await session.endSession();
}
```

RawMongo injects `lsid`, `txnNumber`, `autocommit`, and `startTransaction` metadata through `executeCommand()` when a session is attached to an operation.

---

#### 7. Cluster-level change streams

MongoClient exposes cluster-level watching:

```js picker
const stream = client.watch([], {
  fullDocument: 'updateLookup',
});

stream.on('change', (change) => {
  console.log('Cluster change:', change);
});
```

Use this when you need to observe changes across the client scope rather than one collection or one database.

---

### Quick Start

#### Standalone usage

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient('mongodb://localhost:27017/rawnode', {
  minPoolSize: 1,
  maxPoolSize: 10,
});

client.on('error', (error) => {
  console.error('[mongo] error:', error);
});

client.on('close', () => {
  console.warn('[mongo] pool closed');
});

await client.connect();

const db = client.db();

await db.collection('users').insertOne({
  name: 'Alice',
  created_at: new Date(),
});

console.log(await db.collection('users').findOne({ name: 'Alice' }));

await client.close();
```

---

#### RawNode framework usage

When RawMongo is booted through the RawMongo service provider, the framework exposes the connected client through the container:

```js picker
const client = app.resolve('mongoClient');
const db = app.resolve('db');
const mongo = app.resolve('mongo');

await mongo.ready();

await db.collection('users').findOne({});
```

The provider can connect eagerly during boot or lazily when `mongo.ready()` / `mongo.connect()` is called.

---

#### Native-driver migration usage

Before:

```js picker
import { MongoClient } from 'mongodb';

const client = new MongoClient(process.env.MONGO_URI);
await client.connect();

const users = client.db('app').collection('users');
await users.insertOne({ name: 'Alice' });
```

After:

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URI);
await client.connect();

const users = client.db('app').collection('users');
await users.insertOne({ name: 'Alice' });
```

Then gradually adopt RawMongo facade features:

```js picker
import { Mongo } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });

await Mongo.db('app').users.insertOne({ name: 'Alice' });
await Mongo.table('users').where('active', true).get();
```

---

### Connection Flow

```txt picker
new MongoClient(uri, options)
        │
        ▼
client.connect()
        │
        ├── parse URI
        ├── extract host / port
        ├── extract username / password
        ├── resolve authSource
        ├── resolve minPoolSize / maxPoolSize
        ├── create ConnectionPool
        ├── warm up minimum connections
        ├── perform hello handshake
        ├── authenticate with SCRAM-SHA-256 when credentials exist
        ├── wire Model + Mongo facade
        └── return client
```

That flow gives RawMongo a clean separation:

```txt picker
MongoClient     owns the application-facing connection lifecycle
ConnectionPool  owns socket reuse and lifecycle
Connection      owns TCP/TLS socket, hello, auth, request/response mapping
WireProtocol    owns OP_MSG encode/decode
Db              owns database-level commands
Collection      owns document-level commands
Cursor          owns lazy result streaming
Session         owns lsid and transaction state
```

---

### Production Connection Example

```js picker
import { MongoClient } from '#rawmongo';

export async function createMongoClient() {
  const client = new MongoClient(process.env.MONGO_URI, {
    minPoolSize: Number(process.env.MONGO_MIN_POOL_SIZE || 2),
    maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE || 20),
    tls: process.env.MONGO_TLS === 'true',
    readPreference: 'primary',
    writeConcern: { w: 'majority' },
    readConcern: { level: 'majority' },
  });

  client.on('error', (error) => {
    console.error('[mongo] driver error:', error);
  });

  client.on('close', () => {
    console.warn('[mongo] connection pool closed');
  });

  await client.connect();
  return client;
}
```

Use one MongoClient per application process and reuse it for the lifetime of that process.

---

### Database Selection

```js picker
const db = client.db('app');
```

If no database name is passed, MongoClient uses the database from the URI path:

```js picker
const client = new MongoClient('mongodb://localhost:27017/rawnode');
await client.connect();

const db = client.db(); // rawnode
```

You can pass database-level options:

```js picker
const db = client.db('analytics', {
  readPreference: 'secondaryPreferred',
  readConcern: { level: 'majority' },
  writeConcern: { w: 1 },
});
```

Those options are carried into the `Db` instance and inherited by collection operations where applicable.

---

### Command Execution

MongoClient’s command executor is the internal backbone of RawMongo:

```js picker
const result = await client.executeCommand('admin', { ping: 1 });
```

Production examples:

```js picker
await client.executeCommand('app', {
  createIndexes: 'users',
  indexes: [
    {
      key: { email: 1 },
      name: 'email_unique_idx',
      unique: true,
    },
  ],
});
```

```js picker
await client.executeCommand('admin', { serverStatus: 1 });
```

Most application code should use `Db`, `Collection`, `Mongo`, `Model`, or `QueryBuilder`. Use `executeCommand()` for low-level driver compatibility, internal extensions, diagnostics, and advanced server commands.

---

### Sessions and Transactions

```js picker
const session = client.startSession();

await session.withTransaction(async () => {
  const orders = client.db('app').collection('orders');
  const ledger = client.db('app').collection('ledger');

  await orders.insertOne(order, { session });
  await ledger.insertOne(entry, { session });
});

await session.endSession();
```

During commands with a session, MongoClient injects the logical session id. During active transactions, it also injects transaction number and autocommit metadata.

---

### Change Streams

```js picker
const stream = client.watch([
  {
    $match: {
      operationType: { $in: ['insert', 'update', 'delete'] },
    },
  },
], {
  fullDocument: 'updateLookup',
});

for await (const change of stream) {
  console.log(change);
}
```

Use cluster-level watch carefully. For most application workflows, collection-level or database-level `watch()` is easier to scope and secure.

---

### Graceful Shutdown

```js picker
const client = new MongoClient(process.env.MONGO_URI);
await client.connect();

async function shutdown(signal) {
  console.log(`[mongo] closing after ${signal}`);
  await client.close();
  process.exit(0);
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
```

When used through RawNode, provider teardown calls the RawMongo manager close path for you.

---

### Current Compatibility Notes

RawMongo MongoClient intentionally mirrors the Native Node.js Driver mental model, but it is still RawMongo’s own implementation.

Current production notes:

```txt picker
Supported strongly:
  - MongoClient constructor
  - connect()
  - db()
  - startSession()
  - close()
  - executeCommand()
  - watch()
  - pooled command execution
  - SCRAM-SHA-256 credentials from URI
  - authSource
  - min/max pool sizing
  - readPreference command conversion
  - session metadata injection
  - transaction metadata injection

Important boundaries:
  - Use direct mongodb://host:port/database URIs for predictable deployment.
  - The current code treats mongodb+srv as TLS-enabled, but DNS SRV discovery should be considered a future hardening target unless separately implemented.
  - Multi-host replica-set URI parsing should be validated before relying on it in production.
  - Always test transaction behavior against the exact MongoDB topology you deploy.
```

This makes MongoClient excellent for RawMongo’s current native-driver migration target while keeping future extension paths clean.

---

### When to Use MongoClient Directly

Use MongoClient directly when you want:

```txt picker
- native-driver migration compatibility
- explicit connection lifecycle control
- standalone scripts
- test fixtures
- lower-level diagnostics
- direct command execution
- custom session and transaction orchestration
- framework-independent RawMongo usage
```

Use the `Mongo` facade when you want:

```txt picker
- mongosh-style db.users syntax
- app-level helpers
- transactions through Mongo.transaction()
- GridFS helpers
- BSON helpers
- RawNode developer joy
```

Use `Model` and `QueryBuilder` when you want:

```txt picker
- schema validation
- hydrated model instances
- fluent application queries
- cache-aware reads
- relationship helpers
- ORM-style application code
```

---

### API Snapshot

```txt picker
new MongoClient(url, options)
client.connect()
client.db(dbName?, options?)
client.startSession(options?)
client.executeCommand(dbName, command, options?)
client.watch(pipeline?, options?)
client.close()
```

---

### The Bottom Line

RawMongo MongoClient is the engine-level gateway into MongoDB for RawNode.

It gives you:

```txt picker
native-driver familiarity
RawNode performance discipline
pooled TCP/TLS connections
SCRAM-SHA-256 authentication
command-level protocol control
session and transaction metadata
cluster-level change streams
automatic ORM/facade wiring
graceful shutdown behavior
```

It is the foundation that lets RawMongo offer three powerful experiences from one ecosystem:

```txt picker
MongoClient  → native-driver compatibility
Mongo        → mongosh-style + RawNode facade
Model        → Laravel-like document ORM
```
