---
title: RawMongo Mongo
description: Native driver-style collection access, shell-like helpers, shared client binding, runtime conventions, and production integration.
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Mongo
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---


**The enterprise facade for RawMongo: mongosh-style shell access, native-driver-style control, and RawNode fluent database ergonomics from one clean API.**

RawMongo Mongo is the high-level entry point in `src/rawmongo/orm/mongo.js`. It is not a model, not only a collection factory, and not only a helper. It is the compatibility gateway that lets RawNode applications speak MongoDB in three productive ways:

```js picker
import { Mongo } from '#rawmongo';

// 1. mongosh-style shell access
const db = Mongo.db('app');
await db.users.find({ active: true }).sort({ created_at: -1 }).limit(20).toArray();

// 2. native-driver-style access
const users = Mongo.rawDb('app').collection('users');
await users.findOne({ email: 'alice@example.com' });

// 3. RawNode fluent access
await Mongo.table('users')
  .where('active', true)
  .orderBy('created_at', 'desc')
  .limit(20)
  .get();
```

RawMongo Mongo exists to make MongoDB access feel familiar to developers migrating from the MongoDB Native Node.js Driver, natural to developers who love `mongosh`, and joyful to developers building RawNode applications.

---

### Definition

**RawMongo Mongo** is the static facade and shell proxy factory for RawMongo.

It provides:

- Connection lifecycle helpers such as `Mongo.connect()`, `Mongo.client()`, and `Mongo.close()`.
- Shell-like database access through `Mongo.db('app').users`.
- Native-style database access through `Mongo.rawDb('app').collection('users')`.
- Direct collection access through `Mongo.collection('users')`.
- QueryBuilder access through `Mongo.table('users')` and `Mongo.query('users')`.
- Admin, command, GridFS, change stream, session, transaction, and BSON helper APIs.

In production terms, `Mongo` is the **database facade**: one safe, framework-aware, migration-friendly entry point for RawMongo.

---

### Why Mongo exists

MongoDB developers commonly move between three worlds:

```txt
mongosh scripts         → db.users.find(...)
Native Node.js driver   → client.db('app').collection('users')
Framework apps          → query builders, models, facades, services
```

RawMongo Mongo brings those worlds together.

Instead of forcing every developer into one style, it gives each team the right interface for the job:

| Use case | Best RawMongo Mongo API |
|---|---|
| Shell-like scripts, seeders, quick admin tasks | `Mongo.db('app').users` |
| Native driver migration | `Mongo.rawDb('app').collection('users')` or `Mongo.client().db('app')` |
| RawNode application queries | `Mongo.table('users')` or `Model.query()` |
| Health checks and commands | `Mongo.ping()`, `Mongo.command()`, `Mongo.admin()` |
| Transactions | `Mongo.transaction()` |
| Large files | `Mongo.gridfs()` |
| Realtime database changes | `Mongo.watch()` or `Mongo.db('app').users.watch()` |
| BSON values | `Mongo.objectId()`, `Mongo.Decimal128`, `Mongo.BSON` |

---

### The strongest selling point

RawMongo Mongo lets developers write database code that is **familiar, concise, and production-capable**:

```js picker
const db = Mongo.db('commerce');

await db.orders.insertOne({
  user_id: Mongo.objectId(userId),
  status: 'paid',
  amount: Mongo.Decimal128.fromString('49.99'),
  created_at: new Date(),
});

const recentOrders = await db.orders
  .find({ status: 'paid' }, { comment: 'recent paid orders' })
  .sort({ created_at: -1 })
  .limit(50)
  .toArray();
```

That is shell-like, direct, and readable — while still using RawMongo’s driver, cursor, collection, session, and command infrastructure underneath.

---

### Quick start

#### Standalone-style connection

```js picker
import { Mongo } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, {
  dbName: 'rawnode',
  minPoolSize: 2,
  maxPoolSize: 20,
});

const db = Mongo.db('rawnode');

await db.users.insertOne({
  name: 'Alice',
  email: 'alice@example.com',
  active: true,
  created_at: new Date(),
});

const users = await db.users
  .find({ active: true })
  .project({ password: 0 })
  .sort({ created_at: -1 })
  .limit(10)
  .toArray();

await Mongo.close();
```

#### RawNode framework usage

When RawNode boots the RawMongo provider, the facade can resolve the configured client and database:

```js picker
import { Mongo } from '#rawmongo';

export class UserController {
  async index(req, res) {
    const users = await Mongo.db()
      .users
      .find({ active: true }, { comment: 'active users index' })
      .sort({ created_at: -1 })
      .limit(25)
      .toArray();

    return res.json({ users });
  }
}
```

---

### Three access modes

#### 1. mongosh-style mode

Use `Mongo.db()` when you want database access that feels like `mongosh`:

```js picker
const db = Mongo.db('app');

await db.users.insertOne({ name: 'Alice' });
await db.users.find({ active: true }).toArray();
await db.orders.aggregate([{ $match: { status: 'paid' } }]).toArray();
```

`Mongo.db()` returns a shell-style proxy. Unknown property names are treated as collection names:

```js picker
await db.users.findOne({ email: 'alice@example.com' });
await db.sessions.deleteMany({ expires_at: { $lt: new Date() } });
```

#### 2. Native-driver-style mode

Use `Mongo.rawDb()` or `Mongo.client()` when migrating existing native-driver code:

```js picker
const users = Mongo.rawDb('app').collection('users');

await users.insertOne({ name: 'Alice' });

const user = await users.findOne({ email: 'alice@example.com' });
```

Or keep the classic driver shape:

```js picker
const client = Mongo.client();
const db = client.db('app');
const users = db.collection('users');

await users.find({ active: true }).limit(10).toArray();
```

#### 3. RawNode fluent mode

Use `Mongo.table()` for Laravel-like QueryBuilder ergonomics:

```js picker
const users = await Mongo.table('users')
  .where('active', true)
  .orderBy('created_at', 'desc')
  .limit(25)
  .get();
```

This is best when you want expressive framework code without giving up direct collection access.

---

### Shell proxy behavior

`Mongo.db(name)` returns a database proxy that behaves like a shell database object.

#### Dynamic collections

```js picker
const db = Mongo.db('blog');

await db.posts.insertOne({ title: 'RawMongo is fast' });
await db.comments.find({ approved: true }).toArray();
await db.audit_logs.countDocuments({ type: 'login' });
```

#### Real database methods win

If a property exists on the real `Db` object, RawMongo uses the real method first.

```js picker
await db.stats();                         // database stats
await db.getCollection('stats').find({}); // collection literally named "stats"
```

This prevents collection names from accidentally shadowing database operations.

#### Special collection names

Use `getCollection()` for names that contain dashes, spaces, dots, reserved names, or method collisions:

```js picker
await db.getCollection('blog-posts').findOne({ slug: 'hello' });
await db.getCollection('analytics.events').insertOne({ type: 'page_view' });
await db.getCollection('system.profile').find({}).limit(5).toArray();
```

#### Promise safety

The shell proxy intentionally blocks `then`, `catch`, and `finally` as dynamic collection names. This prevents `await Mongo.db('app')` from being mistaken for a Promise.

---

### Switching databases

```js picker
const db = Mongo.use('app');
await db.users.findOne({});

const adminDb = db.getSiblingDB('admin');
await adminDb.runCommand({ ping: 1 });
```

`Mongo.use(name)` changes the default database name used by the facade and returns the shell-style database proxy for that database.

---

### Direct collection access

Use `Mongo.collection()` when you already know the target collection and do not need a database variable:

```js picker
await Mongo.collection('users').insertOne({
  name: 'Alice',
  created_at: new Date(),
});

const user = await Mongo.getCollection('users').findOne({
  email: 'alice@example.com',
});
```

Aliases:

```js picker
Mongo.collection('users');
Mongo.getCollection('users');
Mongo.get('users');
new Mongo('users');
```

All of these return a RawMongo `Collection` instance.

---

### Commands and admin workflows

#### Database commands

```js picker
await Mongo.command({ ping: 1 }, { dbName: 'app' });
await Mongo.runCommand({ dbStats: 1 }, { dbName: 'app' });
```

#### Admin helpers

```js picker
const admin = Mongo.admin();

await admin.ping();
await admin.serverStatus();
await admin.listDatabases();
```

#### Facade shortcuts

```js picker
await Mongo.ping();
await Mongo.serverStatus();
await Mongo.listDatabases();
await Mongo.getCollectionNames({ dbName: 'app' });
```

---

### Sessions and transactions

RawMongo Mongo gives applications a concise transaction API while keeping access to the session and database context.

```js picker
await Mongo.transaction(async (session, { db }) => {
  await db.users.insertOne(
    { email: 'tx@example.com', created_at: new Date() },
    { session }
  );

  await db.audit_logs.insertOne(
    { action: 'user_created', created_at: new Date() },
    { session }
  );
}, {
  dbName: 'app',
  transactionOptions: {
    readConcern: { level: 'snapshot' },
    writeConcern: { w: 'majority' },
  },
});
```

For non-transactional session work:

```js picker
await Mongo.withSession(async (session, { db, collection }) => {
  await db.users.insertOne({ name: 'Session User' }, { session });
  await collection('audit_logs').insertOne({ action: 'session_insert' }, { session });
});
```

---

### GridFS from the facade

```js picker
const bucket = Mongo.gridfs({
  dbName: 'app',
  bucketName: 'uploads',
});

const fileId = Mongo.objectId();
const upload = bucket.openUploadStreamWithId(fileId, 'avatar.png', {
  metadata: {
    contentType: 'image/png',
    uploaded_by: Mongo.objectId(userId),
  },
});

readableStream.pipe(upload);
```

---

### Change streams from the facade

```js picker
const stream = Mongo.watch([], {
  fullDocument: 'updateLookup',
});

stream.on('change', (change) => {
  console.log('MongoDB changed:', change);
});
```

Collection-level shell style also works:

```js picker
for await (const change of Mongo.db('app').users.watch([], { fullDocument: 'updateLookup' })) {
  console.log(change);
}
```

---

### BSON helpers

RawMongo Mongo exposes common BSON primitives directly:

```js picker
const id = Mongo.objectId();

await Mongo.db('app').products.insertOne({
  _id: id,
  price: Mongo.Decimal128.fromString('19.99'),
  created_at: new Date(),
});

if (Mongo.isObjectId(id)) {
  console.log('valid ObjectId');
}
```

Available helper surface:

```txt
Mongo.BSON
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
Mongo.objectId(value)
Mongo.id(value)
Mongo.isObjectId(value)
Mongo.types()
```

---

### Production positioning

RawMongo Mongo is built for teams that need database access to be:

- **Migration-friendly** — native-driver-like access remains available.
- **Shell-like** — `db.users.find(...)` is available in app code, scripts, seeders, and admin tasks.
- **Framework-native** — integrates with RawNode’s provider/container lifecycle.
- **Direct** — command, admin, GridFS, change stream, session, and transaction APIs are reachable from one place.
- **Safe by convention** — collection names are validated, shell proxy Promise traps are blocked, and internal facade options are stripped before command execution.
- **Extensible** — `Mongo.setClient()`, `Mongo.setDbName()`, `Mongo.configure()`, and `Mongo.setApplication()` allow explicit wiring for standalone apps, tests, workers, and framework boot.

---

### Production checklist

Use this checklist when introducing RawMongo Mongo into production code:

```txt
[ ] Configure connection URI through environment variables.
[ ] Set explicit database name with MONGO_DB, Mongo.setDbName(), or Mongo.connect(..., { dbName }).
[ ] Tune pool sizes for workload and process count.
[ ] Use projections for user-facing reads.
[ ] Use limits and batch sizes for large result sets.
[ ] Use comments for important production queries.
[ ] Use writeConcern intentionally on critical writes.
[ ] Use sessions/transactions only on supported topologies.
[ ] Close Mongo gracefully during process shutdown.
[ ] Use getCollection() for collection names that collide with Db methods.
[ ] Keep rawDb() available for native-driver migration paths.
```

---

### Related documentation

- [RawMongo Overview](/docs/1.x/rawmongo)
- [RawMongo Collection](/docs/1.x/rawmongo/collection)
- [RawMongo Db](/docs/1.x/rawmongo/db)
- [RawMongo QueryBuilder](/docs/1.x/rawmongo/builder)
- [RawMongo Model](/docs/1.x/rawmongo/model)
- [RawMongo ChangeStream](/docs/1.x/rawmongo/change-stream)
- [RawMongo GridFS](/docs/1.x/rawmongo/gridfs)
- [RawMongo Admin](/docs/1.x/rawmongo/admin)
- [RawMongo Auth](/docs/1.x/rawmongo/auth)

---

### Summary

RawMongo Mongo is the API that makes RawMongo feel powerful immediately.

```txt
Mongo.db()         → mongosh-style shell proxy
Mongo.rawDb()      → native-driver-style Db
Mongo.collection() → direct Collection
Mongo.table()      → RawNode fluent QueryBuilder
Mongo.transaction()→ safe transaction helper
Mongo.gridfs()     → file storage
Mongo.watch()      → realtime database changes
Mongo.objectId()   → BSON convenience
```

It is the bridge between MongoDB’s native mental model, `mongosh` ergonomics, and RawNode’s framework joy.
