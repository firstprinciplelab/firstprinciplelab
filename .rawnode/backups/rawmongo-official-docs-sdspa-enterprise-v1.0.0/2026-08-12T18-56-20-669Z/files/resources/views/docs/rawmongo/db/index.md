---
title: RawMongo Db
description:  The database-level command hub for RawMongo collections, commands, diagnostics, indexes, views, profiling, and shell-style database workflows.
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: RawMongo Db
canonical: /docs/1.x/rawmongo/db
tags: [rawmongo, db, database]
---


**RawMongo Db** is the database-level command hub in RawMongo. It represents a single MongoDB database and gives RawNode applications a native-driver-inspired surface for collection access, database commands, collection lifecycle management, database-wide change streams, index operations, views, profiling, and operational diagnostics.

Use it when you need to work at the database level instead of only at the collection level.

```js picker
import { Mongo } from '#rawmongo';

const db = Mongo.db('app');

await db.createCollection('audit_logs');

await db.users.insertOne({
  action: 'login',
  actor_id: Mongo.objectId(),
  created_at: new Date(),
});

const names = await db.getCollectionNames();
const stats = await db.stats({ scale: 1024 * 1024 });

console.log({ names, stats });
```

RawMongo Db is designed for the workloads where application database access becomes operational: provisioning collections, creating views, running commands, inspecting metadata, managing database indexes, watching database-wide changes, troubleshooting slow queries, and building internal admin tools.

---

### What is RawMongo Db?

RawMongo Db is the object returned by native-style database access:

```js picker
const client = Mongo.client();
const db = client.db('app');
```

or by the RawMongo facade:

```js picker
const db = Mongo.rawDb('app');
```

It is also the real database object behind RawMongo’s shell-style database proxy:

```js picker
const db = Mongo.db('app');

await db.users.find({ active: true }).toArray();
await db.runCommand({ ping: 1 });
```

The `Db` object sits between `MongoClient` and `Collection`:

```txt
MongoClient
  └── Db
        ├── Collection
        ├── Admin
        ├── ChangeStream
        └── database commands
```

That makes it the natural place for database-level behavior:

```js picker
const db = Mongo.rawDb('app');

const users = db.collection('users');
const admin = db.admin();
const info = await db.getCollectionInfos();
```

---

### Why it matters

Most application code talks to collections:

```js picker
await db.users.find({ active: true }).toArray();
```

But production systems also need database-level control:

```js picker
await db.createCollection('events');
await db.createView('active_users', 'users', [{ $match: { active: true } }]);
await db.setProfilingLevel(1, { slowms: 100 });
await db.watch([], { fullDocument: 'updateLookup' });
```

RawMongo Db gives you that control in a small, predictable, async-first surface.

---

### Strongest selling points

#### Database command hub

Run raw MongoDB commands directly against the selected database.

```js picker
const result = await db.command({ dbStats: 1 });
```

or with the mongosh-compatible alias:

```js picker
const result = await db.runCommand({ dbStats: 1 });
```

#### Native-driver mental model

Developers migrating from the MongoDB Native Node.js Driver can keep the same workflow:

```js picker
const client = Mongo.client();
const db = client.db('app');
const users = db.collection('users');

await users.insertOne({ name: 'Alice' });
```

#### mongosh-style ergonomics

When using `Mongo.db('app')`, RawMongo gives you a shell-style database proxy:

```js picker
const db = Mongo.db('app');

await db.users.insertOne({ name: 'Alice' });
await db.users.find({ active: true }).limit(10).toArray();
await db.getSiblingDB('admin').runCommand({ ping: 1 });
```

Real `Db` methods win over dynamic collection names. If you have a collection named `stats`, use `getCollection()`:

```js picker
await db.stats(); // database stats
await db.getCollection('stats').find({}).toArray(); // collection named "stats"
```

#### Collection lifecycle control

Create, drop, rename, and list collections from one place.

```js picker
await db.createCollection('jobs');
await db.renameCollection('jobs', 'background_jobs', { dropTarget: false });

const collections = await db.collections();
const names = await db.getCollectionNames();
```

#### Views and metadata

Create database views and inspect collection/view metadata.

```js picker
await db.createView('active_users', 'users', [
  { $match: { active: true } },
  { $project: { password: 0 } },
]);

const infos = await db.getCollectionInfos();
```

#### Database-wide change streams

Watch changes across an entire database instead of a single collection.

```js picker
const stream = db.watch([], {
  fullDocument: 'updateLookup',
});

stream.on('change', (change) => {
  console.log('database changed:', change);
});
```

#### Database-level aggregation

Run database-scoped aggregation pipelines for operational use cases such as current operation inspection.

```js picker
const ops = await db.aggregate([
  { $currentOp: { allUsers: true } },
  { $match: { active: true } },
]).toArray();
```

#### Index management from the database layer

Create, list, inspect, and drop indexes by collection name.

```js picker
await db.createIndex('users', { email: 1 }, { unique: true });

const indexes = await db.listIndexes('users');
const info = await db.indexInformation('users');
```

#### Profiling and diagnostics

Inspect available commands, read profiler status, temporarily enable profiling, and adjust server log verbosity when your deployment permissions allow it.

```js picker
const commands = await db.listCommands();
const profiling = await db.getProfilingStatus();

await db.setProfilingLevel(1, { slowms: 100 });
await db.setProfilingLevel(0);
```

#### Admin bridge

Move from database-level operations to admin-level server operations cleanly.

```js picker
const admin = db.admin();

await admin.ping();
const status = await admin.serverStatus();
const databases = await admin.listDatabases();
```

---

### Access patterns

#### Shell-style access

Use this when you want expressive application code and mongosh-like collection access.

```js picker
const db = Mongo.db('app');

await db.users.find({ active: true }).toArray();
await db.runCommand({ ping: 1 });
```

#### Raw Db access

Use this when you want the unproxied `Db` object.

```js picker
const db = Mongo.rawDb('app');

await db.collection('users').findOne({ email: 'alice@example.com' });
await db.command({ dbStats: 1 });
```

#### Native-client access

Use this when migrating existing native-driver-style code.

```js picker
const client = Mongo.client();
const db = client.db('app');

await db.collection('users').insertOne({ name: 'Alice' });
```

---

### Production examples

#### Create a collection and indexes

```js picker
const db = Mongo.db('app');

await db.createCollection('audit_logs');

await db.createIndexes('audit_logs', [
  { key: { actor_id: 1, created_at: -1 }, name: 'actor_created_idx' },
  { key: { action: 1 }, name: 'action_idx' },
]);
```

#### Build an internal database inventory endpoint

```js picker
export class DatabaseController {
  async inventory(req, res) {
    const db = Mongo.db('app');

    const [names, stats, profiling] = await Promise.all([
      db.getCollectionNames(),
      db.stats({ scale: 1024 * 1024 }),
      db.getProfilingStatus(),
    ]);

    return res.json({
      database: db.getName(),
      collections: names,
      stats,
      profiling,
    });
  }
}
```

#### Create a secure reporting view

```js picker
await db.createView('public_users', 'users', [
  {
    $project: {
      name: 1,
      email: 1,
      role: 1,
      created_at: 1,
      password: 0,
      api_tokens: 0,
    },
  },
]);
```

#### Watch the whole database

```js picker
const stream = Mongo.db('app').watch([
  {
    $match: {
      operationType: { $in: ['insert', 'update', 'delete'] },
    },
  },
]);

for await (const change of stream) {
  await publishAuditEvent(change);
}
```

---

### RawMongo Db vs Collection vs Admin

| Layer | Purpose | Example |
|---|---|---|
| `Db` | Database-level operations | `db.createCollection('users')` |
| `Collection` | Document-level operations | `db.users.find({})` |
| `Admin` | Server/admin-level operations | `db.admin().serverStatus()` |
| `Mongo` facade | App-level access and shortcuts | `Mongo.db('app')` |

Use `Db` when the operation belongs to the database as a whole. Use `Collection` when the operation targets documents in one collection. Use `Admin` when the operation targets the server, cluster, or admin database.

---

### Enterprise positioning

RawMongo Db is built for teams that need both developer joy and operational precision.

It gives application developers the simple workflow:

```js picker
const db = Mongo.db('app');
await db.users.find({ active: true }).toArray();
```

and gives platform teams the operational workflow:

```js picker
await db.getCollectionInfos();
await db.listCommands();
await db.getProfilingStatus();
await db.admin().serverStatus();
```

That makes RawMongo Db suitable for:

- API servers
- internal admin panels
- data tooling
- migration scripts
- seeders
- database health checks
- operations dashboards
- background workers
- multi-tenant database workflows
- real-time event pipelines

---

### Safety and production guidance

Database-level commands can change database state. Keep destructive operations guarded:

```js picker
if (process.env.NODE_ENV !== 'production') {
  await db.dropDatabase();
}
```

Prefer explicit roles and least-privilege credentials. Application users usually need collection-level read/write privileges. Operational commands such as profiling, log verbosity, user management, and admin diagnostics may require elevated roles.

For collection names that collide with real database methods, use `getCollection()`:

```js picker
const statsCollection = db.getCollection('stats');
```

For exact native-driver-style behavior, prefer the raw object:

```js picker
const db = Mongo.rawDb('app');
```

For expressive shell-style application code, prefer:

```js picker
const db = Mongo.db('app');
```

---

### Related documentation

- [RawMongo Overview](/docs/1.x/rawmongo)
- [RawMongo Collection](/docs/1.x/rawmongo/collection)
- [RawMongo Cursor](/docs/1.x/rawmongo/cursor)
- [RawMongo ChangeStream](/docs/1.x/rawmongo/change-stream)
- [RawMongo Admin](/docs/1.x/rawmongo/admin)
- [RawMongo QueryBuilder](/docs/1.x/rawmongo/builder)
