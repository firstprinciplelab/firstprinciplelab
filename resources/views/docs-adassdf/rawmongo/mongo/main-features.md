---
title: Main Features
description: Native driver-style collection access, shell-like helpers, shared client binding, runtime conventions, and production integration.
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Main Features
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

**Production reference for `src/rawmongo/orm/mongo.js`, the RawMongo facade that unifies mongosh-style access, native-driver-style access, QueryBuilder access, commands, sessions, transactions, GridFS, change streams, and BSON helpers.**

This document explains the full current `Mongo` facade surface and how to use it safely in enterprise RawNode applications.

---

### Feature map

```js picker
Mongo
├── connection lifecycle
│   ├── connect()
│   ├── disconnect()
│   ├── close()
│   ├── setClient()
│   ├── setDbName()
│   └── configure()
│
├── database access
│   ├── db()          → shell-style proxied Db
│   ├── shell()       → shell-style proxied Db
│   ├── rawDb()       → unproxied Db
│   ├── use()         → set default DB and return shell Db
│   ├── getDB()
│   ├── getSiblingDB()
│   └── unwrapDb()
│
├── collection access
│   ├── collection()
│   ├── getCollection()
│   ├── get()
│   ├── table()
│   ├── query()
│   └── withCollection()
│
├── commands and operations
│   ├── command()
│   ├── runCommand()
│   ├── admin()
│   ├── ping()
│   ├── stats()
│   ├── listCollections()
│   ├── getCollectionNames()
│   ├── listDatabases()
│   └── serverStatus()
│
├── advanced database features
│   ├── gridfs()
│   ├── watch()
│   ├── startSession()
│   ├── withSession()
│   ├── transaction()
│   └── withTransaction()
│
└── BSON helpers
    ├── BSON
    ├── ObjectId
    ├── Decimal128
    ├── Long
    ├── Timestamp
    ├── UUID
    ├── Binary
    ├── objectId()
    ├── id()
    ├── isObjectId()
    ├── types()
    └── help()
```

---

### 1. Facade identity

`Mongo` is a static facade class.

It stores framework-level state:

```txt picker
Mongo._client  → current MongoClient
Mongo._dbName  → current default database name
Mongo._app     → optional RawNode Application reference
```

It exposes shared RawMongo primitives:

```js picker
Mongo.BSON;
Mongo.Collection;
Mongo.GridFSBucket;
Mongo.ObjectId;
Mongo.Decimal128;
Mongo.Long;
Mongo.Timestamp;
Mongo.Double;
Mongo.Int32;
Mongo.MinKey;
Mongo.MaxKey;
Mongo.UUID;
Mongo.Binary;
```

This means application code can import only `Mongo` and still access the most common RawMongo entry points.

---

### 2. Constructor behavior

The `Mongo` constructor is intentionally collection-oriented:

```js picker
const users = new Mongo('users');
```

This is equivalent to:

```js picker
const users = Mongo.collection('users');
```

It returns a `Collection` instance rather than a `Mongo` instance. This keeps backward compatibility with earlier RawMongo usage while allowing the class itself to act as a richer static facade.

Recommended modern style:

```js picker
const users = Mongo.collection('users');
```

---

### 3. Connection lifecycle

#### `Mongo.connect(uri, options)`

Connects a RawMongo client, stores it as the active facade client, and optionally sets the default database name.

```js picker
await Mongo.connect(process.env.MONGO_URI, {
  dbName: 'app',
  minPoolSize: 2,
  maxPoolSize: 20,
});
```

If no URI argument is passed, the facade checks:

```txt picker
options.uri
options.url
process.env.MONGO_URI
process.env.MONGODB_URI
```

Example:

```js picker
await Mongo.connect(null, {
  dbName: process.env.MONGO_DB || 'app',
});
```

#### `Mongo.disconnect(options)` / `Mongo.close(options)`

Closes the active client when available.

```js picker
await Mongo.close();
```

Graceful shutdown pattern:

```js picker
process.once('SIGTERM', async () => {
  await Mongo.close();
  process.exit(0);
});
```

#### `Mongo.setClient(client, options)`

Explicitly wires an existing client into the facade.

```js picker
Mongo.setClient(client, {
  dbName: 'app',
});
```

By default, this also syncs the `Model` client so ORM models and the `Mongo` facade share the same connection.

Disable model sync when needed:

```js picker
Mongo.setClient(client, {
  syncModel: false,
});
```

#### `Mongo.setDbName(name)`

Sets the default facade database name.

```js picker
Mongo.setDbName('analytics');
```

The name must be a non-empty string and cannot contain null bytes.

#### `Mongo.configure(options)`

Convenience method for wiring multiple values.

```js picker
Mongo.configure({
  app,
  client,
  dbName: 'app',
});
```

---

### 4. Framework integration

#### `Mongo.setApplication(app)` / `Mongo.setApp(app)`

Stores the RawNode application instance for lazy client resolution.

```js picker
Mongo.setApplication(app);
```

When no explicit facade client is set, `Mongo` can attempt to resolve:

```txt picker
app.resolve('mongoClient')
app.resolve('mongo').client()
```

This allows RawNode’s service provider to pre-wire the facade while preserving lazy/eager connection strategies.

---

### 5. Client resolution

#### `Mongo.client(options)`

Returns the active client.

```js picker
const client = Mongo.client();
```

Aliases:

```js picker
Mongo.getClient();
Mongo.getMongo();
```

#### `Mongo.hasClient()`

Checks whether the facade can resolve a client from:

```txt picker
Mongo._client
Model._client
RawNode application container
```

Example:

```js picker
if (!Mongo.hasClient()) {
  await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });
}
```

---

### 6. Database access

#### `Mongo.db(name, options)`

Returns a shell-style proxied `Db` object.

```js picker
const db = Mongo.db('app');

await db.users.find({ active: true }).toArray();
```

`Mongo.db()` is the recommended API for mongosh-style application code.

#### `Mongo.shell(name, options)`

Explicit shell proxy factory.

```js picker
const db = Mongo.shell('app');
await db.posts.find({ published: true }).toArray();
```

#### `Mongo.rawDb(name, options)`

Returns the unproxied `Db` object.

```js picker
const db = Mongo.rawDb('app');
const users = db.collection('users');
```

Use `rawDb()` when:

- Migrating native-driver code.
- Avoiding shell proxy behavior.
- Accessing database methods where explicit native shape is preferred.
- Passing a `Db` object into lower-level code.

#### `Mongo.use(name, options)`

Sets the default database name and returns the shell-style proxy.

```js picker
const db = Mongo.use('analytics');
await db.events.insertOne({ type: 'page_view' });
```

#### `Mongo.getSiblingDB(name, options)`

Facade-level sibling database helper.

```js picker
const adminDb = Mongo.getSiblingDB('admin');
await adminDb.runCommand({ ping: 1 });
```

The shell proxy also binds `db.getSiblingDB(name)` to return another shell-style database proxy:

```js picker
const db = Mongo.db('app');
const admin = db.getSiblingDB('admin');
```

#### `Mongo.unwrapDb(db)`

Returns the underlying raw `Db` when passed a shell proxy.

```js picker
const shellDb = Mongo.db('app');
const rawDb = Mongo.unwrapDb(shellDb);
```

---

### 7. Shell proxy mechanics

The shell proxy is one of the most important features of `Mongo`.

#### Dynamic property access

Unknown properties become collections:

```js picker
const db = Mongo.db('app');

await db.users.findOne({ email: 'alice@example.com' });
await db.orders.countDocuments({ status: 'paid' });
await db.audit_logs.insertOne({ action: 'login' });
```

#### Real Db methods are protected

The proxy checks the real `Db` object first.

```js picker
await db.stats();                         // real Db.stats()
await db.getCollection('stats').find({}); // collection named "stats"
```

This avoids accidental shadowing.

#### Promise traps are blocked

The proxy blocks these names as dynamic collections:

```txt picker
then
catch
finally
```

That prevents JavaScript from treating a shell database proxy like a Promise.

#### Dangerous prototype names are blocked

The proxy also blocks collection access for names such as:

```txt picker
constructor
prototype
__proto__
inspect
```

This protects shell property access from unsafe prototype-like lookups.

#### Proxy caching

Shell database proxies are cached per client/database using a `WeakMap`.

```js picker
const a = Mongo.db('app');
const b = Mongo.db('app');
```

The same client/database pair can reuse the proxy instance for lower overhead.

Disable cache when needed:

```js picker
const db = Mongo.db('app', { cache: false });
```

#### Disable proxy when needed

Prefer `Mongo.rawDb()` for raw access:

```js picker
const db = Mongo.rawDb('app');
```

The internal proxy factory also respects options such as `proxy: false`, `shell: false`, or `raw: true`.

---

### 8. Collection access

#### `Mongo.collection(name, options)`

Returns a RawMongo `Collection` instance.

```js picker
const users = Mongo.collection('users');

await users.insertOne({
  name: 'Alice',
  created_at: new Date(),
});
```

Options can include database selection and collection options:

```js picker
const users = Mongo.collection('users', {
  dbName: 'tenant_a',
  readPreference: 'primaryPreferred',
});
```

#### `Mongo.getCollection(name, options)`

Alias for `Mongo.collection()`.

```js picker
await Mongo.getCollection('users').findOne({ email });
```

#### `Mongo.get(name, options)`

Shell-friendly alias for `Mongo.collection()`.

```js picker
await Mongo.get('users').countDocuments({ active: true });
```

#### `Mongo.table(name, options)`

Starts a RawMongo QueryBuilder for the collection.

```js picker
const users = await Mongo.table('users')
  .where('active', true)
  .orderBy('created_at', 'desc')
  .limit(25)
  .get();
```

#### `Mongo.query(name, options)`

Alias for `Mongo.table()`.

```js picker
const emails = await Mongo.query('users')
  .where('active', true)
  .pluck('email');
```

#### `Mongo.withCollection(name, callback, options)`

Callback helper for scoped collection usage.

```js picker
await Mongo.withCollection('users', async (users) => {
  await users.insertOne({ name: 'Alice' });
});
```

Useful for tests, scripts, and dependency-light services.

---

### 9. Commands and diagnostics

#### `Mongo.command(command, options)`

Runs a database command against the selected database.

```js picker
await Mongo.command({ ping: 1 }, { dbName: 'app' });
```

Internal facade-only options such as `client`, `dbName`, `database`, `shell`, `proxy`, `raw`, `cache`, `collectionOptions`, and `transactionOptions` are stripped before command execution.

#### `Mongo.runCommand(command, options)`

Alias for `Mongo.command()`.

```js picker
await Mongo.runCommand({ dbStats: 1 }, { dbName: 'app' });
```

#### `Mongo.ping(options)`

Convenience health check.

```js picker
await Mongo.ping({ dbName: 'app' });
```

#### `Mongo.stats(options)`

Database stats shortcut.

```js picker
const stats = await Mongo.stats({ dbName: 'app' });
```

#### `Mongo.listCollections(options)`

Returns collection objects for the current database.

```js picker
const collections = await Mongo.listCollections({ dbName: 'app' });
```

#### `Mongo.getCollectionNames(options)`

Returns collection names for the current database.

```js picker
const names = await Mongo.getCollectionNames({ dbName: 'app' });
```

#### `Mongo.listDatabases(options)`

Admin-level database inventory.

```js picker
const dbs = await Mongo.listDatabases();
```

#### `Mongo.serverStatus(options)`

Admin-level server status.

```js picker
const status = await Mongo.serverStatus();
```

---

### 10. Admin access

#### `Mongo.admin(options)`

Returns the RawMongo Admin helper for the selected database/client.

```js picker
const admin = Mongo.admin();

await admin.ping();
await admin.buildInfo();
await admin.serverStatus();
await admin.listDatabases();
```

Use this for production diagnostics, liveness checks, server metadata, and controlled administrative tooling.

---

### 11. GridFS access

#### `Mongo.gridfs(options)`

Creates a `GridFSBucket` using the selected database.

```js picker
const bucket = Mongo.gridfs({
  dbName: 'app',
  bucketName: 'uploads',
});
```

Production upload pattern:

```js picker
const id = Mongo.objectId();

const upload = bucket.openUploadStreamWithId(id, 'contract.pdf', {
  metadata: {
    contentType: 'application/pdf',
    uploaded_by: Mongo.objectId(userId),
  },
});

readableStream.pipe(upload);
```

Download pattern:

```js picker
const download = bucket.openDownloadStream(id);
download.pipe(responseStream);
```

---

### 12. Change streams

#### `Mongo.watch(pipeline, options)`

Starts a client/cluster-level change stream through the active client.

```js picker
const stream = Mongo.watch([], {
  fullDocument: 'updateLookup',
});

stream.on('change', (change) => {
  console.log(change);
});
```

For collection-level streams, use shell or collection access:

```js picker
const stream = Mongo.db('app').users.watch([
  { $match: { operationType: { $in: ['insert', 'update'] } } },
]);

for await (const change of stream) {
  console.log(change);
}
```

---

### 13. Sessions

#### `Mongo.startSession(options)`

Starts a client session.

```js picker
const session = Mongo.startSession();

try {
  await Mongo.db('app').users.insertOne(
    { name: 'Session User' },
    { session }
  );
} finally {
  await session.endSession();
}
```

#### `Mongo.withSession(callback, options)`

Starts a session, passes useful context into the callback, and ends the session in a `finally` block.

```js picker
await Mongo.withSession(async (session, { client, db, rawDb, collection, Mongo }) => {
  await db.users.insertOne({ name: 'Alice' }, { session });
  await collection('audit_logs').insertOne({ action: 'insert_user' }, { session });
});
```

Callback context:

```txt picker
session      → ClientSession
client       → active MongoClient
 db          → shell-style Db proxy
rawDb        → unproxied Db
collection   → scoped collection resolver
Mongo        → facade class
```

---

### 14. Transactions

#### `Mongo.transaction(callback, options)`

Runs a transaction through `session.withTransaction()`.

```js picker
await Mongo.transaction(async (session, { db }) => {
  await db.accounts.updateOne(
    { _id: Mongo.objectId(fromId) },
    { $inc: { balance: -100 } },
    { session }
  );

  await db.accounts.updateOne(
    { _id: Mongo.objectId(toId) },
    { $inc: { balance: 100 } },
    { session }
  );

  await db.ledger.insertOne({
    from_id: Mongo.objectId(fromId),
    to_id: Mongo.objectId(toId),
    amount: 100,
    created_at: new Date(),
  }, { session });
}, {
  dbName: 'banking',
  transactionOptions: {
    readConcern: { level: 'snapshot' },
    writeConcern: { w: 'majority' },
  },
});
```

#### `Mongo.withTransaction(callback, options)`

Alias for `Mongo.transaction()`.

```js picker
await Mongo.withTransaction(async (session, ctx) => {
  await ctx.db.orders.insertOne({ status: 'pending' }, { session });
});
```

Production note: transactions require a MongoDB deployment topology that supports transactions.

---

### 15. BSON helpers

#### `Mongo.objectId(value)`

Creates an `ObjectId` or returns an existing `ObjectId` unchanged.

```js picker
const id = Mongo.objectId();
const existing = Mongo.objectId('662a44d9f130000000000001');
```

#### `Mongo.id(value)`

Alias for `Mongo.objectId()`.

```js picker
await Mongo.db('app').users.findOne({ _id: Mongo.id(userId) });
```

#### `Mongo.isObjectId(value)`

Checks whether a value is an ObjectId or valid ObjectId input.

```js picker
if (!Mongo.isObjectId(req.params.id)) {
  return res.status(400).json({ error: 'Invalid id' });
}
```

#### `Mongo.types()`

Returns a dictionary of RawMongo BSON and core types.

```js picker
const { ObjectId, Decimal128, GridFSBucket } = Mongo.types();
```

---

### 16. Shell help

#### `Mongo.help()`

Returns a compact guide to common facade usage.

```js picker
console.log(Mongo.help());
```

The help surface groups examples into:

```txt picker
connection
database
collection
sessions
bson
```

This is useful for REPL sessions, docs generators, and internal developer tooling.

---

### 17. Native-driver migration patterns

#### Before: official-style native driver

```js picker
import { MongoClient } from 'mongodb';

const client = new MongoClient(uri);
await client.connect();

const db = client.db('app');
const users = db.collection('users');

await users.insertOne({ name: 'Alice' });
```

#### After: RawMongo native-style path

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient(uri);
await client.connect();

const db = client.db('app');
const users = db.collection('users');

await users.insertOne({ name: 'Alice' });
```

#### After: RawMongo facade path

```js picker
import { Mongo } from '#rawmongo';

await Mongo.connect(uri, { dbName: 'app' });

await Mongo.rawDb('app')
  .collection('users')
  .insertOne({ name: 'Alice' });
```

#### After: RawMongo shell path

```js picker
const db = Mongo.db('app');
await db.users.insertOne({ name: 'Alice' });
```

This allows migration to happen gradually.

---

### 18. Production recipes

#### Health check endpoint

```js picker
export class HealthController {
  async mongo(req, res) {
    const started = performance.now();

    try {
      await Mongo.ping();

      return res.json({
        ok: true,
        service: 'mongo',
        latency_ms: Math.round(performance.now() - started),
      });
    } catch (error) {
      return res.status(503).json({
        ok: false,
        service: 'mongo',
        error: error.message,
      });
    }
  }
}
```

#### Tenant-scoped database access

```js picker
function tenantDb(tenant) {
  return Mongo.db(`tenant_${tenant.slug}`);
}

const db = tenantDb(req.tenant);
await db.users.find({ active: true }).limit(50).toArray();
```

#### Safe ID lookup

```js picker
async function findUserById(id) {
  if (!Mongo.isObjectId(id)) return null;

  return Mongo.db('app').users.findOne({
    _id: Mongo.objectId(id),
  });
}
```

#### Script-style seeding

```js picker
await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });

const db = Mongo.db();

await db.users.insertMany([
  { name: 'Admin', role: 'admin', created_at: new Date() },
  { name: 'Editor', role: 'editor', created_at: new Date() },
], {
  ordered: false,
  writeConcern: { w: 'majority' },
  comment: 'initial user seed',
});

await Mongo.close();
```

#### Command-driven maintenance

```js picker
const collections = await Mongo.getCollectionNames({ dbName: 'app' });

for (const name of collections) {
  const stats = await Mongo.command({ collStats: name }, { dbName: 'app' });
  console.log(name, stats.count, stats.size);
}
```

---

### 19. Safety guidance

#### Validate dynamic collection names

`Mongo.collection(name)` rejects empty names and names containing null bytes.

```js picker
Mongo.collection('users'); // ok
```

When collection names come from user input, validate them at the application layer before calling RawMongo.

#### Prefer `getCollection()` for unusual names

```js picker
await Mongo.db('app').getCollection('tenant-events.v1').find({}).toArray();
```

#### Do not expose admin helpers publicly

Keep these behind internal permissions:

```js picker
Mongo.admin();
Mongo.serverStatus();
Mongo.listDatabases();
Mongo.command({ ... });
```

#### Use query comments for observability

```js picker
await Mongo.db('app').orders.find(
  { status: 'paid' },
  { comment: 'dashboard paid orders' }
).limit(50).toArray();
```

#### Use `rawDb()` in libraries

When writing reusable libraries, prefer raw `Db` objects unless you specifically want shell proxy behavior:

```js picker
export function createRepository(db = Mongo.rawDb('app')) {
  const users = db.collection('users');
  return { users };
}
```

---

### 20. Performance guidance

#### Use shell mode for ergonomics, not as a substitute for indexes

```js picker
await db.users.createIndex({ email: 1 }, { unique: true });
```

#### Use projection

```js picker
await db.users.find(
  { active: true },
  { projection: { password: 0, tokens: 0 } }
).toArray();
```

#### Use limits and batch sizes

```js picker
for await (const event of db.events.find({}).batchSize(1000)) {
  await processEvent(event);
}
```

#### Use transactions intentionally

Transactions are powerful, but they should be scoped tightly:

```js picker
await Mongo.transaction(async (session, { db }) => {
  // only the operations that must be atomic
}, { dbName: 'app' });
```

---

### 21. Testing patterns

#### Test with explicit client wiring

```js picker
beforeAll(async () => {
  await Mongo.connect(process.env.TEST_MONGO_URI, {
    dbName: 'rawnode_test',
  });
});

afterAll(async () => {
  await Mongo.close();
});
```

#### Reset database between tests

```js picker
beforeEach(async () => {
  await Mongo.rawDb('rawnode_test').dropDatabase();
});
```

#### Use `withCollection()` for concise tests

```js picker
await Mongo.withCollection('users', async (users) => {
  await users.insertOne({ email: 'test@example.com' });
  const count = await users.countDocuments({});
  assert.equal(count, 1);
}, { dbName: 'rawnode_test' });
```

---

### 22. API reference

#### Configuration and lifecycle

```txt picker
new Mongo(collectionName, options)
Mongo.setApplication(app)
Mongo.setApp(app)
Mongo.setClient(client, options)
Mongo.clearClient(options)
Mongo.setDbName(name)
Mongo.configure(options)
Mongo.hasClient()
Mongo.client(options)
Mongo.getClient(options)
Mongo.getMongo(options)
Mongo.getDbName(options)
Mongo.getName(options)
Mongo.resolveClient(options)
Mongo.resolveDbName(name)
Mongo.connect(uri, options)
Mongo.disconnect(options)
Mongo.close(options)
```

#### Database access

```txt picker
Mongo.rawDb(name, options)
Mongo.db(name, options)
Mongo.getDB(name, options)
Mongo.use(name, options)
Mongo.getSiblingDB(name, options)
Mongo.shell(name, options)
Mongo.unwrapDb(db)
```

#### Collection and QueryBuilder access

```txt picker
Mongo.collection(name, options)
Mongo.getCollection(name, options)
Mongo.get(name, options)
Mongo.table(name, options)
Mongo.query(name, options)
Mongo.withCollection(name, callback, options)
```

#### Commands and operations

```txt picker
Mongo.command(command, options)
Mongo.runCommand(command, options)
Mongo.admin(options)
Mongo.gridfs(options)
Mongo.watch(pipeline, options)
Mongo.ping(options)
Mongo.stats(options)
Mongo.listCollections(options)
Mongo.getCollectionNames(options)
Mongo.listDatabases(options)
Mongo.serverStatus(options)
```

#### Sessions and transactions

```txt picker
Mongo.startSession(options)
Mongo.withSession(callback, options)
Mongo.transaction(callback, options)
Mongo.withTransaction(callback, options)
```

#### BSON and diagnostics

```txt picker
Mongo.objectId(value)
Mongo.id(value)
Mongo.isObjectId(value)
Mongo.types()
Mongo.help()
```

#### Static properties

```txt picker
Mongo.BSON
Mongo.Collection
Mongo.GridFSBucket
Mongo.ObjectId
Mongo.Decimal128
Mongo.Long
Mongo.Timestamp
Mongo.Double
Mongo.Int32
Mongo.MinKey
Mongo.MaxKey
Mongo.UUID
Mongo.Binary
Mongo.RAW_DB
Mongo.SHELL_PROXY
```

---

### 23. Recommended usage by role

| Role | Recommended API |
|---|---|
| App developer | `Mongo.db()`, `Mongo.table()`, `Model` |
| Native driver migrator | `Mongo.client()`, `Mongo.rawDb()` |
| Script author | `Mongo.connect()`, `Mongo.db()`, `Mongo.close()` |
| Platform engineer | `Mongo.command()`, `Mongo.admin()`, `Mongo.serverStatus()` |
| Realtime engineer | `Mongo.watch()`, `db.collection.watch()` |
| Storage engineer | `Mongo.gridfs()` |
| Test engineer | `Mongo.setClient()`, `Mongo.setDbName()`, `Mongo.withCollection()` |

---

### 24. Common mistakes

#### Mistake: using dot access for special collection names

```js picker
// Not possible for collection names with dashes.
db.blog-posts;
```

Use:

```js picker
db.getCollection('blog-posts');
```

#### Mistake: expecting `Mongo.db()` to return raw Db only

`Mongo.db()` returns a shell proxy. Use `Mongo.rawDb()` for unproxied database access.

```js picker
const raw = Mongo.rawDb('app');
```

#### Mistake: running unbounded reads

```js picker
await db.events.find({}).toArray(); // dangerous on large collections
```

Prefer:

```js picker
for await (const event of db.events.find({}).batchSize(1000)) {
  await processEvent(event);
}
```

#### Mistake: forgetting to end manually-created sessions

```js picker
const session = Mongo.startSession();
try {
  // work
} finally {
  await session.endSession();
}
```

Or use:

```js picker
await Mongo.withSession(async (session, ctx) => {
  // work
});
```

---

### 25. Summary

`Mongo` is the RawMongo facade that connects everything:

```txt picker
Mongo.db()          shell-like DX
Mongo.rawDb()       native-driver migration path
Mongo.collection()  direct collection access
Mongo.table()       QueryBuilder entry point
Mongo.command()     database command access
Mongo.admin()       admin command helper
Mongo.gridfs()      file storage
Mongo.watch()       change stream entry point
Mongo.transaction() transactional workflow
Mongo.objectId()    BSON convenience
```

It is the recommended first import for RawMongo application code because it gives teams shell-like speed, native-driver compatibility, and RawNode framework ergonomics without splitting database logic across multiple unrelated entry points.
