---
title: RawMongo Collection
description:  Collection — native-driver compatible, mongosh-friendly, fluent, async, and enterprise-ready.
section: rawmongo-collection
docPath: rawmongo-collection
category: Use Cases & Mental Model
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---


**RawMongo Collection is the production document-operation engine of RawMongo.**

A `Collection` represents one MongoDB collection and gives you the complete application-facing surface for reading documents, writing documents, aggregating data, managing indexes, watching real-time changes, inspecting collection health, and bridging into RawNode’s fluent QueryBuilder.

It is designed for three audiences at once:

```js
// 1. mongosh-style usage
const db = Mongo.db('app');
await db.users.find({ active: true }).sort({ created_at: -1 }).limit(25).toArray();

// 2. native-driver-style usage
const users = Mongo.rawDb('app').collection('users');
await users.insertOne({ name: 'Alice' });

// 3. RawNode fluent usage
await Mongo.collection('users').table().where('active', true).latest('created_at').get();
```

RawMongo Collection exists so developers migrating from the MongoDB Native Node.js Driver can keep the familiar `db.collection('users').find(...)` workflow, while RawNode developers can also use expressive shell-style and Laravel-like APIs without giving up low-level control.

---

## Definition

A **RawMongo Collection** is a low-level, asynchronous, native-driver-inspired object for operating on a single MongoDB collection.

It is returned by:

```js
const users = Mongo.collection('users');
const users = Mongo.db('app').users;
const users = Mongo.db('app').getCollection('users');
const users = Mongo.rawDb('app').collection('users');
const users = User.native();
```

Use it when you want direct access to MongoDB-style collection operations:

```js
await users.insertOne({ name: 'Alice' });
await users.updateOne({ email }, { $set: { verified: true } });
await users.createIndex({ email: 1 }, { unique: true });
await users.watch([], { fullDocument: 'updateLookup' });
```

---

## Why it matters

RawMongo Collection is the layer where RawMongo becomes more than an ORM. It is the direct, production-grade database primitive that powers:

- application CRUD,
- native-driver migration,
- `mongosh`-style `db.users` access,
- QueryBuilder and Model operations,
- sessions and transactions,
- change streams,
- bulk writes,
- indexes and Atlas Search helpers,
- collection diagnostics,
- sharding diagnostics,
- low-level command execution.

You can use it as your main database API or as the escape hatch underneath Models and QueryBuilder.

---

## Strongest selling points

### Native-driver familiar

```js
const client = Mongo.client();
const db = client.db('app');
const users = db.collection('users');

await users.insertOne({ name: 'Alice' });
const docs = await users.find({ active: true }).toArray();
```

The mental model is intentionally familiar: **client → database → collection → cursor/result**.

### mongosh-like developer joy

```js
const db = Mongo.db('app');

await db.users.insertOne({ name: 'Alice' });
await db.users.find({ active: true }).sort({ created_at: -1 }).limit(10).toArray();
await db.users.createIndex({ email: 1 }, { unique: true });
```

This gives scripts, seeders, migrations, admin commands, and controllers the same natural feel as `mongosh`.

### Production option propagation

Collection operations understand production options such as `session`, `writeConcern`, `readConcern`, `readPreference`, `comment`, `collation`, `hint`, `arrayFilters`, `let`, `maxTimeMS`, and `bypassDocumentValidation`.

```js
await db.users.updateMany(
  { active: false },
  { $set: { archived: true, archived_at: new Date() } },
  {
    session,
    writeConcern: { w: 'majority' },
    comment: 'archive inactive users',
    collation: { locale: 'en', strength: 2 },
    hint: { active: 1 },
  }
);
```

RawMongo separates command fields from driver/protocol execution options so session and read preference metadata do not get blindly embedded into command documents.

### Cursor-first reads

```js
const users = await db.users
  .find({ active: true }, { maxTimeMS: 1000 })
  .project({ password: 0 })
  .sort({ created_at: -1 })
  .limit(50)
  .toArray();
```

Reads return RawMongo cursors, so you can stream results through async iteration instead of loading everything at once.

```js
for await (const user of db.users.find({ active: true }).batchSize(500)) {
  await processUser(user);
}
```

### Bulk write power

```js
await db.users.bulkWrite(
  [
    { insertOne: { document: { name: 'Alice', active: true } } },
    { updateOne: { filter: { email }, update: { $set: { verified: true } }, upsert: true } },
    { deleteMany: { filter: { archived: true } } },
  ],
  {
    ordered: false,
    writeConcern: { w: 'majority' },
    comment: 'user maintenance batch',
  }
);
```

Bulk writes inherit top-level production options and pass per-operation options where they belong.

### Index and search management

```js
await db.users.createIndex({ email: 1 }, { unique: true });
await db.users.createIndexes([
  { key: { role: 1, active: 1 }, name: 'role_active_idx' },
  { key: { created_at: -1 }, name: 'created_at_desc_idx' },
]);

const indexes = await db.users.listIndexes();
```

RawMongo Collection also includes Atlas Search helper methods for deployments that support them:

```js
await db.products.createSearchIndex({
  name: 'products_search',
  definition: {
    mappings: {
      dynamic: true,
    },
  },
});
```

### Real-time by default

```js
const stream = db.users.watch(
  [{ $match: { operationType: { $in: ['insert', 'update', 'delete'] } } }],
  { fullDocument: 'updateLookup' }
);

stream.on('change', (change) => {
  console.log('User changed:', change);
});
```

Collection-level `watch()` creates a RawMongo ChangeStream for real-time apps, audit pipelines, cache invalidation, notifications, dashboards, and cross-service synchronization.

### Diagnostics built in

```js
const stats = await db.users.stats();
const size = await db.users.dataSize();
const storage = await db.users.storageSize();
const indexes = await db.users.totalIndexSize();
const capped = await db.users.isCapped();
```

Collection diagnostics are available directly where you need them.

### QueryBuilder bridge

```js
const users = await db.users
  .table()
  .where('active', true)
  .whereIn('role', ['admin', 'editor'])
  .latest('created_at')
  .limit(25)
  .get();
```

Collection is not isolated from the rest of RawNode. It can become a fluent QueryBuilder at any time.

---

## Quick start

```js
import { Mongo } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, {
  dbName: 'app',
  maxPoolSize: 20,
});

const db = Mongo.db('app');
const users = db.users;

await users.insertOne({
  name: 'Alice',
  email: 'alice@example.com',
  active: true,
  created_at: new Date(),
});

const activeUsers = await users
  .find({ active: true })
  .project({ password: 0 })
  .sort({ created_at: -1 })
  .limit(25)
  .toArray();

console.log(activeUsers);

await Mongo.close();
```

---

## Access patterns

### mongosh-style collection access

```js
const db = Mongo.db('app');

await db.users.findOne({ email: 'alice@example.com' });
await db.sessions.deleteMany({ expires_at: { $lt: new Date() } });
```

### Special collection names

Use `getCollection()` when a collection name contains special characters or collides with a database method:

```js
await db.getCollection('blog-posts').findOne({ slug: 'hello' });
await db.getCollection('analytics.events').insertOne({ type: 'page_view' });
await db.getCollection('stats').find({}).toArray();
```

### Facade access

```js
const users = Mongo.collection('users');
await users.findOne({ email });
```

### Native-driver-style access

```js
const users = Mongo.rawDb('app').collection('users');
await users.find({ active: true }).toArray();
```

### Model escape hatch

```js
const users = User.native();
await users.createIndex({ email: 1 }, { unique: true });
```

---

## Core capability map

| Area | Collection API |
|---|---|
| Reads | `find`, `findOne`, `aggregate`, `distinct`, `countDocuments`, `estimatedDocumentCount` |
| Writes | `insertOne`, `insertMany`, `updateOne`, `updateMany`, `replaceOne`, `deleteOne`, `deleteMany` |
| Atomic helpers | `findOneAndUpdate`, `findOneAndReplace`, `findOneAndDelete`, `findAndModify` |
| Bulk | `bulkWrite`, `initializeOrderedBulkOp`, `initializeUnorderedBulkOp` |
| Indexes | `createIndex`, `createIndexes`, `dropIndex`, `dropIndexes`, `hideIndex`, `unhideIndex`, `listIndexes`, `indexInformation`, `getIndexes`, `reIndex` |
| Search indexes | `createSearchIndex`, `createSearchIndexes`, `dropSearchIndex`, `updateSearchIndex`, `listSearchIndexes` |
| Realtime | `watch` |
| Diagnostics | `stats`, `dataSize`, `storageSize`, `totalIndexSize`, `totalSize`, `isCapped`, `latencyStats` |
| Management | `rename`, `renameCollection`, `drop`, `validate`, `mapReduce` |
| Sharding | `getShardDistribution`, `getShardVersion`, `analyzeShardKey`, `configureQueryAnalyzer` |
| Helpers | `findById`, `findBy`, `findAllBy`, `findByEmail`, `findByUsername`, `exists`, `pluck`, `random`, `upsert`, `latest`, `oldest`, `chunk` |
| RawNode fluent bridge | `table`, `query` |

---

## Enterprise use cases

RawMongo Collection is built for serious database workloads:

- high-throughput API CRUD,
- multi-document transactional workflows,
- operational scripts and seeders,
- admin dashboards,
- audit trails,
- cache invalidation via change streams,
- search-index lifecycle management,
- index tuning and diagnostics,
- batch processing with `chunk()`,
- native-driver migration projects,
- RawNode Model and QueryBuilder escape hatches.

---

## Production recipes

### Safe user-facing read

```js
const users = await db.users
  .find(
    { active: true },
    {
      maxTimeMS: 1000,
      readConcern: { level: 'majority' },
      readPreference: 'primaryPreferred',
      comment: 'admin user search',
    }
  )
  .project({ password: 0, api_token_hash: 0 })
  .sort({ created_at: -1 })
  .limit(50)
  .toArray();
```

### Transactional write

```js
await Mongo.transaction(async (session, { db }) => {
  await db.accounts.updateOne(
    { _id: fromAccountId },
    { $inc: { balance: -100 } },
    { session, writeConcern: { w: 'majority' } }
  );

  await db.accounts.updateOne(
    { _id: toAccountId },
    { $inc: { balance: 100 } },
    { session, writeConcern: { w: 'majority' } }
  );

  await db.ledger.insertOne(
    { fromAccountId, toAccountId, amount: 100, created_at: new Date() },
    { session }
  );
});
```

### Index-backed lookup

```js
await db.users.createIndex({ email: 1 }, { unique: true });

const user = await db.users.findOne(
  { email: 'alice@example.com' },
  {
    hint: { email: 1 },
    maxTimeMS: 500,
    comment: 'login lookup',
  }
);
```

### Large batch processing

```js
await db.users.chunk(1000, async (batch) => {
  await processBatch(batch);
});
```

---

## Production checklist

Before relying on a collection in production, confirm:

- frequently queried fields have indexes,
- user-facing reads use `maxTimeMS`,
- important writes use intentional `writeConcern`,
- high-volume updates use `hint` where appropriate,
- multi-step writes use `session` / transactions when needed,
- bulk jobs use `ordered: false` when independent operations can continue after failures,
- change streams are closed during shutdown,
- collection stats and index sizes are monitored,
- privileged management helpers are not exposed to untrusted users.

---

## Compatibility positioning

RawMongo Collection aims for practical compatibility with the MongoDB Native Node.js Driver’s application-level collection workflow while adding RawNode-native ergonomics.

Use native-style APIs when migrating:

```js
const collection = Mongo.rawDb('app').collection('users');
```

Use shell-style APIs when writing expressive RawNode code:

```js
const collection = Mongo.db('app').users;
```

Use fluent APIs when you want Laravel-like developer joy:

```js
const query = Mongo.db('app').users.table();
```

---

## Next steps

- Read the **RawMongo QueryBuilder** docs for fluent querying.
- Read the **RawMongo ChangeStream** docs for real-time collection watching.
- Read the **RawMongo Model** docs for ORM-style document models.
- Read the **RawMongo Admin** docs for server-level diagnostics.

