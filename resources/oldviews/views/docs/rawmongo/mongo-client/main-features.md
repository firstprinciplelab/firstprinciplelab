---
title: Main Features
description: RawMongo MongoClient, covering connection lifecycle, pooling, URI parsing, Db access, command execution, sessions, transactions, change streams, protocol flow, events, shutdown, and production patterns.
version: 1.x
category: RawMongo
canonical: /docs/1.x/rawmongo/mongo-client/features
---

**Production reference for `src/rawmongo/driver/mongo_client.js`, the RawMongo native-driver-style client responsible for connection lifecycle, pooling, database access, command execution, session injection, transaction metadata, and cluster-wide change streams.**

---

### Feature map

```txt picker
MongoClient
├── identity
│   ├── extends EventEmitter
│   ├── stores url/options
│   └── owns internal state object s
│
├── connection lifecycle
│   ├── constructor(url, options)
│   ├── connect()
│   └── close()
│
├── URI/config parsing
│   ├── host
│   ├── port
│   ├── username/password
│   ├── authSource
│   ├── minPoolSize
│   ├── maxPoolSize
│   ├── tls
│   └── default database path
│
├── pool integration
│   ├── ConnectionPool
│   ├── TCP/TLS sockets
│   ├── hello handshake
│   ├── SCRAM-SHA-256 auth
│   ├── LIFO hot connection reuse
│   ├── min/max pool sizing
│   ├── wait queue timeout
│   └── graceful close
│
├── database access
│   └── db(dbName, options) → Db
│
├── command execution
│   ├── executeCommand(dbName, command, options)
│   ├── $db injection
│   ├── $readPreference injection
│   ├── lsid injection
│   ├── transaction metadata injection
│   ├── pool acquire/release
│   └── protocol command dispatch
│
├── sessions and transactions
│   ├── startSession(options)
│   ├── ClientSession
│   ├── startTransaction()
│   ├── commitTransaction()
│   ├── abortTransaction()
│   └── withTransaction()
│
├── change streams
│   └── watch(pipeline, options) → ChangeStream
│
└── RawMongo integration
    ├── Model.setClient(this)
    ├── Mongo.setClient(this)
    └── Mongo.setDbName(defaultDb)
```

---

### 1. Client identity

`MongoClient` is the root object for native-style RawMongo usage.

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 2,
  maxPoolSize: 20,
});
```

Internally, the client stores:

```js picker
this.url = url;
this.options = options;
this.s = {
  parsedUrl: null,
  pool: null,
};
```

The `s` object is the client’s internal driver state. It stores the parsed URL and the active connection pool.

Because `MongoClient` extends `EventEmitter`, applications can listen for driver lifecycle events:

```js picker
client.on('error', (error) => {
  logger.error('[mongo] error', error);
});

client.on('close', () => {
  logger.info('[mongo] pool closed');
});
```

---

### 2. Constructor

```js picker
new MongoClient(url, options = {})
```

#### Parameters

| Parameter | Type | Description |
|---|---:|---|
| `url` | `string` | MongoDB connection string. |
| `options` | `object` | Driver options such as pool sizing, TLS, read preference, read concern, and write concern. |

Example:

```js picker
const client = new MongoClient('mongodb://localhost:27017/app', {
  minPoolSize: 1,
  maxPoolSize: 10,
});
```

Production example:

```js picker
const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: Number(process.env.MONGO_MIN_POOL_SIZE || 2),
  maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE || 20),
  readPreference: 'primary',
  readConcern: { level: 'majority' },
  writeConcern: { w: 'majority' },
});
```

---

### 3. `connect()`

```js picker
await client.connect();
```

`connect()` is responsible for:

1. parsing the URI
2. extracting host and port
3. extracting credentials
4. resolving `authSource`
5. resolving pool sizing
6. creating the `ConnectionPool`
7. forwarding pool events
8. warming the minimum pool
9. wiring RawMongo global facades
10. setting the default database name

#### Example

```js picker
const client = new MongoClient(
  'mongodb://app_user:secret@mongo.internal:27017/app?authSource=admin&minPoolSize=2&maxPoolSize=20'
);

await client.connect();
```

#### URI fields used by the current implementation

```txt picker
mongodb://username:password@host:port/database?authSource=admin&minPoolSize=2&maxPoolSize=20
```

| URI part | Used for |
|---|---|
| `hostname` | Pool host. Defaults to `localhost`. |
| `port` | Pool port. Defaults to `27017`. |
| `username` | SCRAM auth username. |
| `password` | SCRAM auth password. |
| `pathname` | Default database name. Defaults to `test`. |
| `authSource` | Authentication database. Defaults to `admin`. |
| `minPoolSize` | Minimum warmed pool size. |
| `maxPoolSize` | Maximum pool size. |

#### Options used by `connect()`

| Option | Description |
|---|---|
| `minPoolSize` | Minimum pool size if not supplied in URI. |
| `maxPoolSize` | Maximum pool size if not supplied in URI. |
| `tls` | Enables TLS sockets. |
| `readPreference` | Default inherited by `db()`. |
| `readConcern` | Default inherited by `db()`. |
| `writeConcern` | Default inherited by `db()`. |

#### Return value

`connect()` returns the connected client instance:

```js picker
const client = await new MongoClient(uri).connect();
```

---

### 4. Connection pool integration

When `connect()` runs, MongoClient creates a `ConnectionPool`:

```js picker
this.s.pool = new ConnectionPool({
  host,
  port,
  minSize: minPoolSize,
  maxSize: maxPoolSize,
  tls,
  auth,
  authSource,
});
```

The pool is responsible for managing socket lifecycle and command throughput.

#### Pool behavior

```txt picker
ConnectionPool
├── warms minPoolSize connections
├── reuses idle connections with LIFO behavior
├── creates new connections up to maxPoolSize
├── waits for a released connection when saturated
├── releases connections back to idle pool
├── removes closed/destroyed connections
└── closes all idle and in-use connections on shutdown
```

#### Sizing example

```js picker
const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 2,
  maxPoolSize: 20,
});
```

Choose pool sizes based on:

- process count
- expected concurrent database operations
- MongoDB deployment capacity
- latency profile
- long-running cursors/change streams
- transaction usage

For most RawNode HTTP applications, start modestly and scale with measurement.

---

### 5. Connection internals

Each pool connection wraps a single TCP or TLS socket.

On connect, the connection:

```txt picker
TCP/TLS socket opens
  → hello command runs
  → server framing limits are read
  → SCRAM-SHA-256 authentication runs when credentials exist
  → socket becomes ready
```

#### Socket behavior

RawMongo connections currently use:

```js picker
socket.setKeepAlive(true, 30000);
socket.setNoDelay(true);
```

`setKeepAlive()` helps preserve long-lived sockets. `setNoDelay()` disables Nagle’s algorithm, which is useful for latency-sensitive request/response command traffic.

#### Inbound safety

Connections keep an inbound chunk queue and process messages in bounded batches. This prevents large bursts of socket data from monopolizing the event loop.

The connection also tracks:

```txt picker
maxMessageSizeBytes
maxMessagesPerTick
inboundHighWaterMark
inboundLowWaterMark
```

When inbound buffered bytes exceed the high watermark, the socket pauses. When the buffer drains below the low watermark, the socket resumes.

---

### 6. Authentication

MongoClient extracts username and password from the URI:

```txt picker
mongodb://username:password@host:27017/app?authSource=admin
```

If credentials exist, the pool connection authenticates during handshake using SCRAM-SHA-256.

```js picker
const client = new MongoClient(
  'mongodb://app_user:secret@localhost:27017/app?authSource=admin'
);

await client.connect();
```

#### `authSource`

`authSource` controls which database stores the user credential.

```txt picker
?authSource=admin
```

If omitted, RawMongo currently defaults to `admin`.

#### Production rules

Do this:

```bash
MONGO_URI=mongodb://app_user:secret@mongo.internal:27017/app?authSource=admin
```

Avoid this:

```js picker
const client = new MongoClient('mongodb://app_user:secret@mongo.internal:27017/app');
```

Never hard-code production secrets in source code.

---

### 7. TLS

TLS can be enabled with constructor options:

```js picker
const client = new MongoClient(process.env.MONGO_URI, {
  tls: true,
});

await client.connect();
```

The current client also treats the `mongodb+srv:` protocol as a TLS signal.

Important implementation note: the current `MongoClient` parses a single host and port from the URI. Do not document automatic DNS SRV topology discovery unless that feature is implemented separately.

---

### 8. RawMongo global wiring

After a successful connection, MongoClient automatically wires the global RawMongo ORM/facade state:

```txt picker
Model.setClient(client)
Mongo.setClient(client)
Model._dbName = defaultDb
Mongo.setDbName(defaultDb)
```

This means the following works after `client.connect()`:

```js picker
import { Mongo, MongoClient } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URI);
await client.connect();

await Mongo.db('app').users.insertOne({ name: 'Alice' });
```

It also means RawMongo models can resolve their collection through the connected client.

---

### 9. `db()`

```js picker
client.db(dbName, options = {})
```

Returns a RawMongo `Db` instance.

#### Example

```js picker
const db = client.db('app');
const users = db.collection('users');

await users.findOne({ email: 'alice@example.com' });
```

#### Default database

If `dbName` is omitted, RawMongo uses the URI pathname:

```js picker
const client = new MongoClient('mongodb://localhost:27017/app');
await client.connect();

const db = client.db(); // app
```

If the URI has no database path, RawMongo uses `test`.

#### Db-level option inheritance

`client.db(name, options)` merges client-level defaults into the returned `Db` options:

```js picker
const client = new MongoClient(uri, {
  readPreference: 'primary',
  readConcern: { level: 'majority' },
  writeConcern: { w: 'majority' },
});

await client.connect();

const db = client.db('app', {
  readPreference: 'secondaryPreferred',
});
```

Per-call options win over client defaults.

---

### 10. `startSession()`

```js picker
const session = client.startSession(options = {});
```

Creates a `ClientSession` with a MongoDB logical session id (`lsid`).

```js picker
const session = client.startSession();

try {
  await client.db('app').collection('users').insertOne(
    { email: 'alice@example.com' },
    { session }
  );
} finally {
  session.endSession();
}
```

#### Session lifecycle

```txt picker
startSession()
  → use session in operations
  → endSession()
```

`endSession()` marks the session ended and sends `endSessions` in a fire-and-forget command.

#### Session safety

`executeCommand()` rejects attempts to use an ended session:

```js picker
const session = client.startSession();
session.endSession();

await client.db('app').collection('users').findOne({}, { session });
// Error: Cannot use a session that has ended.
```

---

### 11. Transactions

RawMongo transactions are powered by `ClientSession`.

#### Manual transaction

```js picker
const session = client.startSession();

try {
  session.startTransaction({
    readConcern: { level: 'snapshot' },
    writeConcern: { w: 'majority' },
  });

  const db = client.db('app');

  await db.collection('orders').insertOne(
    { status: 'paid', created_at: new Date() },
    { session }
  );

  await db.collection('ledger').insertOne(
    { type: 'order_paid', created_at: new Date() },
    { session }
  );

  await session.commitTransaction();
} catch (error) {
  if (session.inTransaction) {
    await session.abortTransaction();
  }

  throw error;
} finally {
  session.endSession();
}
```

#### Transaction helper

```js picker
const session = client.startSession();

try {
  await session.withTransaction(async () => {
    const db = client.db('app');

    await db.collection('accounts').updateOne(
      { _id: fromAccountId },
      { $inc: { balance: -100 } },
      { session }
    );

    await db.collection('accounts').updateOne(
      { _id: toAccountId },
      { $inc: { balance: 100 } },
      { session }
    );
  });
} finally {
  session.endSession();
}
```

#### Command metadata injection

When a session is active, `executeCommand()` injects:

```txt picker
lsid
```

When the session is inside a transaction, it also injects:

```txt picker
txnNumber
autocommit: false
startTransaction: true  // only for the first command
```

This is centralized in `MongoClient.executeCommand()` so `Db` and `Collection` operations do not need to duplicate transaction metadata handling.

---

### 12. `executeCommand()`

```js picker
await client.executeCommand(dbName, command, options = {});
```

`executeCommand()` is the internal command dispatcher used by `Db` and `Collection`.

It should usually be called through `db.command()` or collection methods, but it is useful to understand because it is the core execution path.

#### Flow

```txt picker
executeCommand(dbName, command, options)
  ├── verify pool exists
  ├── acquire connection
  ├── add $db
  ├── map readPreference to $readPreference when needed
  ├── inject session lsid when provided
  ├── inject transaction fields when active
  ├── send command through connection
  └── release connection in finally
```

#### Example direct command

```js picker
const result = await client.executeCommand('admin', { ping: 1 });
```

Preferred high-level equivalent:

```js picker
const result = await client.db('admin').command({ ping: 1 });
```

#### Read preference handling

RawMongo treats `readPreference` as a driver/protocol option. It does not leave raw `readPreference` inside the normal command document.

```js picker
await client.db('app').collection('users').find(
  { active: true },
  { readPreference: 'secondaryPreferred' }
).toArray();
```

For non-primary read preference, command execution maps it into MongoDB’s `$readPreference` shape:

```js picker
$readPreference: { mode: 'secondaryPreferred' }
```

#### Pool safety

The connection is released even when command execution fails:

```js picker
try {
  const result = await conn.command(finalCommand, options);
  return result;
} finally {
  this.s.pool.release(conn);
}
```

This is essential for production reliability.

---

### 13. Protocol integration

RawMongo’s command path uses the RawMongo wire protocol implementation.

The protocol layer uses MongoDB `OP_MSG` and supports:

```txt picker
Section Kind 0 → main BSON command body
Section Kind 1 → document sequences for bulk writes and batches
flags          → moreToCome, exhaustAllowed
request ids    → request/response correlation
lazy batches   → optional cursor batch materialization
```

This enables command-level compatibility for normal CRUD, aggregation, indexes, sessions, transactions, and cursor responses.

#### Bulk command document sequences

Operations such as insert-many can send document sequences using:

```js picker
{
  documents: preparedDocs,
  identifier: 'documents',
}
```

The protocol encodes those as an OP_MSG Section Kind 1 document sequence.

#### Lazy cursor documents

Cursor paths can request lazy document handling with execution options such as:

```js picker
{ lazyDocuments: true }
```

Non-cursor command paths materialize cursor batches into normal JavaScript objects for backwards-compatible behavior.

---

### 14. `watch()`

```js picker
const stream = client.watch(pipeline = [], options = {});
```

Creates a cluster-level `ChangeStream`.

```js picker
const stream = client.watch([
  { $match: { operationType: { $in: ['insert', 'update', 'delete'] } } },
], {
  fullDocument: 'updateLookup',
});

stream.on('change', (change) => {
  console.log('Cluster change:', change);
});
```

Cluster-level watch is useful for:

- audit pipelines
- cache invalidation
- multi-database observability
- internal monitoring
- distributed event publishing

For narrower scope, prefer `db.watch()` or `collection.watch()`:

```js picker
const dbStream = client.db('app').watch();
const collectionStream = client.db('app').collection('users').watch();
```

---

### 15. `close()`

```js picker
await client.close();
```

Closes the active connection pool.

The pool destroys idle and in-use connections, clears its lists, and marks itself closed.

#### Graceful shutdown

```js picker
const client = new MongoClient(process.env.MONGO_URI);
await client.connect();

async function shutdown(signal) {
  logger.info(`[mongo] received ${signal}, closing client`);

  try {
    await client.close();
  } finally {
    process.exit(0);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
```

#### Test cleanup

```js picker
afterEach(async () => {
  await client.close();
});
```

---

### 16. Events

MongoClient forwards pool events:

```js picker
client.on('error', (error) => {
  logger.error('[mongo] pool error', error);
});

client.on('close', () => {
  logger.info('[mongo] pool closed');
});
```

Use event listeners for:

- logging connection failures
- metrics
- alerting
- graceful degradation
- test diagnostics

Do not rely only on `console.error()` in production. Wire these events into RawNode’s logger or event system.

---

### 17. RawNode framework integration

In a RawNode application, the RawMongo provider can expose the client through the container:

```js picker
const client = app.resolve('mongoClient');
const db = app.resolve('db');
```

Typical provider helpers include:

```txt picker
mongo             → RawMongo manager
mongoClient       → MongoClient instance
db                → default Db instance
mongo.admin       → Admin helper
mongo.schema      → Schema helper
mongo.migrator    → Migrator helper
mongo.gridfs      → GridFSBucket instance
Mongo             → facade class
Model             → ORM base class
Collection        → collection class
ObjectId          → BSON ObjectId
BSON              → BSON namespace
```

#### Controller example

```js picker
export class UserController {
  async index(req, res) {
    const client = req.app.resolve('mongoClient');
    const users = await client
      .db('app')
      .collection('users')
      .find({ active: true })
      .sort({ created_at: -1 })
      .limit(25)
      .toArray();

    return res.json({ users });
  }
}
```

#### Service example

```js picker
export class UserRepository {
  constructor(app) {
    this.client = app.resolve('mongoClient');
  }

  collection() {
    return this.client.db('app').collection('users');
  }

  async findByEmail(email) {
    return this.collection().findOne({ email });
  }
}
```

---

### 18. Production configuration patterns

#### Environment variables

```bash
MONGO_URI=mongodb://app_user:secret@mongo.internal:27017/app?authSource=admin
MONGO_MIN_POOL_SIZE=2
MONGO_MAX_POOL_SIZE=20
MONGO_TLS=false
MONGO_EAGER_CONNECT=true
MONGO_FAIL_FAST=true
```

#### Raw constructor usage

```js picker
const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: Number(process.env.MONGO_MIN_POOL_SIZE || 2),
  maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE || 20),
  tls: process.env.MONGO_TLS === 'true',
  writeConcern: { w: 'majority' },
});
```

#### RawNode provider usage

```js picker
const client = app.resolve('mongoClient');
await client.db('admin').command({ ping: 1 });
```

#### Worker usage

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 1,
  maxPoolSize: 5,
});

await client.connect();

try {
  await processJobs(client);
} finally {
  await client.close();
}
```

---

### 19. Migration from MongoDB Native Node.js Driver

RawMongo MongoClient is intentionally shaped around the familiar native driver flow.

#### Existing native-driver code

```js picker
import { MongoClient } from 'mongodb';

const client = new MongoClient(process.env.MONGO_URI);
await client.connect();

const db = client.db('app');
const users = db.collection('users');

const user = await users.findOne({ email });
```

#### RawMongo equivalent

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URI);
await client.connect();

const db = client.db('app');
const users = db.collection('users');

const user = await users.findOne({ email });
```

#### Recommended migration strategy

```txt picker
1. Replace imports.
2. Keep MongoClient → db() → collection() structure.
3. Confirm critical operations and options.
4. Move scripts/admin flows to Mongo.db() shell style where desired.
5. Introduce Model and QueryBuilder gradually.
6. Add RawNode provider integration for app-wide lifecycle management.
```

---

### 20. Observability recipes

#### Command latency wrapper

```js picker
export async function measuredCommand(client, dbName, command, options = {}) {
  const started = performance.now();

  try {
    const result = await client.executeCommand(dbName, command, options);

    metrics.observe('mongo_command_duration_ms', performance.now() - started, {
      db: dbName,
      command: Object.keys(command)[0] || 'unknown',
      status: 'ok',
    });

    return result;
  } catch (error) {
    metrics.observe('mongo_command_duration_ms', performance.now() - started, {
      db: dbName,
      command: Object.keys(command)[0] || 'unknown',
      status: 'error',
    });

    throw error;
  }
}
```

#### Pool health check

```js picker
export async function mongoHealth(client) {
  const started = performance.now();

  try {
    const ping = await client.db('admin').command({ ping: 1 });

    return {
      ok: ping.ok === 1,
      latencyMs: Math.round(performance.now() - started),
    };
  } catch (error) {
    return {
      ok: false,
      error: error.message,
      latencyMs: Math.round(performance.now() - started),
    };
  }
}
```

---

### 21. Security guidance

#### Keep credentials out of code

Use environment variables, secrets managers, or deployment secret injection.

```bash
MONGO_URI=mongodb://app_user:secret@mongo.internal:27017/app?authSource=admin
```

#### Use least-privilege database users

Application clients should not use admin/root credentials for normal workload operations.

Separate credentials for:

```txt picker
application reads/writes
migration/index management
admin diagnostics
backup/restore
monitoring
```

#### Use TLS for remote databases

```js picker
const client = new MongoClient(process.env.MONGO_URI, {
  tls: true,
});
```

#### Avoid logging credentials

Never log the raw URI in production logs. Redact username and password before logging.

#### Add comments to high-risk writes

```js picker
await client.db('app').collection('users').deleteMany(
  { disabled: true },
  { comment: 'scheduled disabled user cleanup' }
);
```

---

### 22. Performance guidance

#### Reuse the client

Bad:

```js picker
export async function handler(req, res) {
  const client = new MongoClient(process.env.MONGO_URI);
  await client.connect();

  const user = await client.db('app').collection('users').findOne({});

  await client.close();
  return res.json(user);
}
```

Good:

```js picker
const client = new MongoClient(process.env.MONGO_URI);
await client.connect();

export async function handler(req, res) {
  const user = await client.db('app').collection('users').findOne({});
  return res.json(user);
}
```

#### Keep pool sizing realistic

More connections are not always faster. Oversized pools can increase server load, context switching, queueing, and latency.

Start with:

```txt picker
minPoolSize: 1–2
maxPoolSize: 10–30 per process
```

Then tune from real latency, throughput, and server metrics.

#### Prefer cursor iteration for large result sets

```js picker
const cursor = client.db('app').collection('events').find({});

for await (const event of cursor.batchSize(500)) {
  await processEvent(event);
}
```

Avoid `toArray()` on unbounded queries.

#### Use indexes before increasing pool size

```js picker
await client.db('app').collection('users').createIndex({ email: 1 }, { unique: true });
await client.db('app').collection('orders').createIndex({ user_id: 1, created_at: -1 });
```

---

### 23. Error handling patterns

#### Connection failure

```js picker
try {
  await client.connect();
} catch (error) {
  logger.error('[mongo] failed to connect', error);
  throw error;
}
```

#### Command failure

```js picker
try {
  await client.db('app').collection('users').insertOne(user);
} catch (error) {
  logger.error('[mongo] insert failed', {
    message: error.message,
    collection: 'users',
  });

  throw error;
}
```

#### Transaction failure

```js picker
const session = client.startSession();

try {
  await session.withTransaction(async () => {
    await runBusinessOperation(session);
  });
} catch (error) {
  logger.error('[mongo] transaction failed', error);
  throw error;
} finally {
  session.endSession();
}
```

---

### 24. Testing patterns

#### Isolated client per test file

```js picker
let client;

beforeAll(async () => {
  client = new MongoClient(process.env.MONGO_TEST_URI);
  await client.connect();
});

afterAll(async () => {
  await client.close();
});
```

#### Drop test collections

```js picker
afterEach(async () => {
  await client.db('test').collection('users').deleteMany({});
});
```

#### Test session behavior

```js picker
const session = client.startSession();

await client.db('test').collection('events').insertOne(
  { type: 'test' },
  { session }
);

session.endSession();
```

---

### 25. API reference

#### `new MongoClient(url, options = {})`

Creates a client instance.

```js picker
const client = new MongoClient(uri, options);
```

#### `client.connect()`

Parses URI, creates the pool, connects, authenticates, wires RawMongo globals, and returns the client.

```js picker
await client.connect();
```

#### `client.db(dbName, options = {})`

Returns a `Db` instance.

```js picker
const db = client.db('app');
```

#### `client.startSession(options = {})`

Creates a `ClientSession`.

```js picker
const session = client.startSession();
```

#### `client.executeCommand(dbName, command, options = {})`

Executes a raw command against a database.

```js picker
await client.executeCommand('admin', { ping: 1 });
```

#### `client.watch(pipeline = [], options = {})`

Creates a cluster-level `ChangeStream`.

```js picker
const stream = client.watch([], { fullDocument: 'updateLookup' });
```

#### `client.close()`

Closes the active pool.

```js picker
await client.close();
```

---

### 26. Compatibility notes

RawMongo MongoClient follows the native-driver mental model:

```txt picker
MongoClient → Db → Collection → Cursor
```

The current implementation supports the core path needed by normal RawNode application workloads:

```txt picker
connect
close
db
collection access through Db
command execution
read/write/default option propagation into Db
sessions
transactions
cluster-level change streams
SCRAM-SHA-256 auth
TCP/TLS pool
OP_MSG command flow
```

Current boundaries to document clearly:

```txt picker
single-host URI parsing in current client
no documented automatic SRV DNS host discovery yet
no documented multi-host topology discovery yet
pool wait queue is intentionally simple in current implementation
MongoClient is lower-level than Mongo facade and Model ORM
```

This keeps the documentation honest while still showing the strength of the current implementation.

---

### 27. Production checklist

Before deploying RawMongo MongoClient:

```txt picker
[ ] Use MONGO_URI from environment/secrets.
[ ] Use least-privilege MongoDB credentials.
[ ] Set authSource intentionally.
[ ] Enable TLS when connecting over untrusted networks.
[ ] Tune minPoolSize and maxPoolSize per process.
[ ] Reuse one MongoClient per process.
[ ] Attach error and close listeners.
[ ] Add graceful shutdown hooks.
[ ] Use indexes for hot queries.
[ ] Use maxTimeMS for user-facing queries where needed.
[ ] Use comments for critical operations.
[ ] Use sessions/transactions only on supported topologies.
[ ] Close sessions after use.
[ ] Close the client in tests, workers, and shutdown.
[ ] Monitor command latency and connection failures.
```

---

### 28. Final summary

RawMongo MongoClient is the production driver root for RawMongo.

It provides:

```txt picker
explicit connection lifecycle
pooled TCP/TLS sockets
SCRAM-SHA-256 authentication
native-style db() access
centralized command execution
read preference mapping
session and transaction injection
cluster-level change streams
RawMongo facade and Model auto-wiring
framework container compatibility
```

Use it when you need infrastructure-grade control. Pair it with `Mongo`, `Db`, `Collection`, `Cursor`, `ClientSession`, `ChangeStream`, `Model`, and `QueryBuilder` to build a complete RawNode data layer that is fast, familiar, and production-ready.
