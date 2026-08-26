---
title: Main Features
description: Collection CRUD, cursors, options, indexes, bulk writes, change streams, diagnostics, and enterprise usage.
slug: /docs/1.x/rawmongo/collection/features
---

This page is the production reference for `src/rawmongo/driver/collection.js`.

RawMongo Collection is the direct document-operation layer of RawMongo. It provides native-driver-style collection access, `mongosh`-friendly usage through `Mongo.db('app').users`, RawNode QueryBuilder integration, production option propagation, index management, diagnostics, change streams, and helper methods for common application patterns.

---

## Mental model

A `Collection` belongs to a `Db` instance and represents a single MongoDB collection:

```txt
MongoClient
└── Db
    └── Collection
        ├── Cursor reads
        ├── CRUD writes
        ├── Aggregation
        ├── Indexes
        ├── Change streams
        ├── Diagnostics
        └── QueryBuilder bridge
```

In application code:

```js
const db = Mongo.db('app');
const users = db.users;

await users.insertOne({ name: 'Alice' });
await users.find({ active: true }).toArray();
```

---

## Construction and core properties

A collection is constructed from a database object, a collection name, and optional collection-level options:

```js
const users = db.collection('users', {
  readPreference: 'primaryPreferred',
  writeConcern: { w: 'majority' },
});
```

Core properties:

```js
users.db;              // parent Db instance
users.collectionName;  // collection name
users.options;         // collection-level options
users.client;          // parent MongoClient
users.dbName;          // parent database name
```

---

## Access patterns

### Shell-style access

```js
const db = Mongo.db('app');
await db.users.findOne({ email: 'alice@example.com' });
```

### Explicit collection access

```js
const users = Mongo.collection('users');
await users.find({ active: true }).toArray();
```

### Native-driver-style access

```js
const users = Mongo.rawDb('app').collection('users');
await users.insertOne({ name: 'Native Style' });
```

### Model escape hatch

```js
const users = User.native();
await users.createIndex({ email: 1 }, { unique: true });
```

---

## Execution model

Every collection command ultimately flows through:

```js
await collection.execute(command, options);
```

The collection execution layer is responsible for resolving operation options and passing driver/protocol options to the client command executor.

### Operation option merging

Collection operations merge options in this order:

```txt
Db options
→ Db read/write concern defaults
→ Collection options
→ Per-operation options
```

That lets you configure defaults at the database or collection level, then override them per operation.

```js
const users = Mongo.rawDb('app').collection('users', {
  writeConcern: { w: 'majority' },
});

await users.insertOne(
  { name: 'Alice' },
  { comment: 'create user from admin' }
);
```

### Read option hygiene

Read operations inherit read-oriented options and strip write-only options such as `writeConcern`, `bypassDocumentValidation`, and `ordered`.

```js
await users.countDocuments(
  { active: true },
  {
    readConcern: { level: 'majority' },
    readPreference: 'primaryPreferred',
    maxTimeMS: 1000,
    comment: 'count active users',
  }
);
```

### Write option hygiene

Write operations inherit write-oriented options and avoid forcing read-only options into write command documents.

```js
await users.updateMany(
  { active: false },
  { $set: { archived: true } },
  {
    writeConcern: { w: 'majority' },
    comment: 'archive inactive users',
  }
);
```

### Execution-only options

RawMongo separates execution/protocol options from MongoDB command fields. Execution options include:

```txt
session
requestId
moreToCome
exhaustAllowed
lazyDocuments
readPreference
documents
identifier
```

This separation matters because `session`, `readPreference`, and bulk document sequences should not be blindly embedded as normal command fields.

---

## Read operations

### `find(filter, options)`

Returns a `FindCursor`.

```js
const cursor = users.find(
  { active: true },
  {
    maxTimeMS: 1000,
    comment: 'active users report',
  }
);

const docs = await cursor
  .project({ password: 0 })
  .sort({ created_at: -1 })
  .limit(50)
  .toArray();
```

Use `find()` for multi-document reads, cursor iteration, projection, sorting, limits, batching, and streaming-style processing.

### `findOne(filter, options)`

Returns the first matching document or `null`.

```js
const user = await users.findOne({ email: 'alice@example.com' });
```

Internally this creates a cursor, applies `limit(1)`, fetches one document, and closes the cursor.

### `aggregate(pipeline, options)`

Returns an `AggregationCursor`.

```js
const revenue = await db.orders.aggregate([
  { $match: { status: 'paid' } },
  { $group: { _id: '$currency', total: { $sum: '$amount' } } },
  { $sort: { total: -1 } },
], {
  allowDiskUse: true,
  comment: 'revenue dashboard aggregation',
}).toArray();
```

### `distinct(key, filter, options)`

Returns unique values for a field.

```js
const roles = await users.distinct('role', { active: true }, {
  collation: { locale: 'en', strength: 2 },
  maxTimeMS: 1000,
});
```

Supported command options include `readConcern`, `collation`, `comment`, `maxTimeMS`, and `hint`.

### `countDocuments(filter, options)`

Counts matching documents.

```js
const count = await users.countDocuments(
  { active: true },
  {
    readConcern: { level: 'majority' },
    maxTimeMS: 1000,
    comment: 'active user count',
  }
);
```

Supported command options include `readConcern`, `collation`, `comment`, `maxTimeMS`, `hint`, `limit`, and `skip`.

### `estimatedDocumentCount(options)`

Returns a collection-wide count. In the current RawMongo implementation, this delegates to `countDocuments({}, options)`.

```js
const total = await users.estimatedDocumentCount();
```

### `watch(pipeline, options)`

Creates a collection-level `ChangeStream`.

```js
const stream = users.watch(
  [{ $match: { operationType: { $in: ['insert', 'update', 'delete'] } } }],
  { fullDocument: 'updateLookup' }
);

stream.on('change', (change) => {
  console.log(change);
});
```

---

## Insert operations

### `insertOne(doc, options)`

Inserts one document and returns an acknowledged insert result.

```js
const result = await users.insertOne(
  {
    name: 'Alice',
    email: 'alice@example.com',
    created_at: new Date(),
  },
  {
    writeConcern: { w: 'majority' },
    comment: 'create user',
  }
);

console.log(result.insertedId);
```

If `_id` is missing, RawMongo assigns an `ObjectId` before sending the insert.

### `insertMany(docs, options)`

Inserts multiple documents using an OP_MSG document sequence.

```js
const result = await users.insertMany(
  [
    { name: 'Alice', active: true },
    { name: 'Bob', active: false },
  ],
  {
    ordered: false,
    writeConcern: { w: 'majority' },
    bypassDocumentValidation: true,
    comment: 'seed users',
  }
);

console.log(result.insertedCount);
console.log(result.insertedIds);
```

`insertMany()` validates that the input is an array and that each document is an object.

Supported command options include `writeConcern`, `bypassDocumentValidation`, and `comment`.

---

## Bulk writes

### `bulkWrite(operations, options)`

Runs multiple write operations in a single high-level workflow.

```js
await users.bulkWrite(
  [
    {
      insertOne: {
        document: { name: 'Alice', email: 'alice@example.com' },
      },
    },
    {
      updateOne: {
        filter: { email: 'bob@example.com' },
        update: { $set: { active: true } },
        upsert: true,
      },
    },
    {
      deleteMany: {
        filter: { archived: true },
      },
    },
  ],
  {
    ordered: false,
    writeConcern: { w: 'majority' },
    comment: 'bulk user maintenance',
  }
);
```

Supported operation types:

```txt
insertOne
updateOne
updateMany
deleteOne
deleteMany
replaceOne
```

Bulk-level options are inherited by each operation. Per-operation options override inherited options.

---

## Update and replace operations

### `updateOne(filter, update, options)`

Updates one matching document.

```js
await users.updateOne(
  { email: 'alice@example.com' },
  { $set: { verified: true, verified_at: new Date() } },
  {
    writeConcern: { w: 'majority' },
    comment: 'verify user',
  }
);
```

### `updateMany(filter, update, options)`

Updates all matching documents.

```js
await users.updateMany(
  { active: false },
  { $set: { archived: true, archived_at: new Date() } },
  {
    collation: { locale: 'en', strength: 2 },
    hint: { active: 1 },
    comment: 'archive inactive users',
  }
);
```

### `replaceOne(filter, replacement, options)`

Replaces one matching document.

```js
await db.profiles.replaceOne(
  { user_id: userId },
  {
    user_id: userId,
    bio: 'RawNode developer',
    updated_at: new Date(),
  },
  { upsert: true }
);
```

### Shared update result shape

Update and replace methods return an object shaped like:

```js
{
  acknowledged: true,
  modifiedCount: 1,
  upsertedId: null,
  upsertedCount: 0,
  matchedCount: 1,
}
```

### Supported update options

Command-level options include:

```txt
writeConcern
bypassDocumentValidation
comment
let
```

Update-entry options include:

```txt
collation
arrayFilters
hint
```

---

## Delete operations

### `deleteOne(filter, options)`

Deletes one matching document.

```js
await users.deleteOne({ email: 'old@example.com' });
```

### `deleteMany(filter, options)`

Deletes all matching documents.

```js
await db.sessions.deleteMany(
  { expires_at: { $lt: new Date() } },
  { comment: 'cleanup expired sessions' }
);
```

### `remove(filter, options)`

Legacy/deprecated compatibility alias. Use `deleteOne()` or `deleteMany()` for new code.

```js
await users.remove({ archived: true });
await users.remove({ email }, { justOne: true });
```

### Delete result shape

```js
{
  acknowledged: true,
  deletedCount: 3,
}
```

Supported delete options include `writeConcern`, `comment`, `let`, `collation`, and `hint`.

---

## Atomic find-and-modify helpers

### `findOneAndUpdate(filter, update, options)`

Updates one document and returns the selected document value by default.

```js
const updated = await users.findOneAndUpdate(
  { email: 'alice@example.com' },
  { $set: { verified: true } },
  {
    returnDocument: 'after',
    projection: { password: 0 },
    writeConcern: { w: 'majority' },
    comment: 'verify user and return updated document',
  }
);
```

Return-after aliases supported by the current helper:

```txt
returnDocument: 'after'
returnOriginal: false
new: true
```

### `findOneAndReplace(filter, replacement, options)`

Replaces one document and returns the selected document value. In the current implementation, this delegates to `findOneAndUpdate()` with the replacement document.

```js
const profile = await db.profiles.findOneAndReplace(
  { user_id: userId },
  { user_id: userId, bio: 'Updated', updated_at: new Date() },
  { returnDocument: 'after' }
);
```

### `findOneAndDelete(filter, options)`

Deletes one matching document and returns the deleted document by default.

```js
const deleted = await db.invites.findOneAndDelete(
  { email: 'alice@example.com' },
  {
    sort: { created_at: -1 },
    projection: { token: 0 },
    comment: 'consume latest invite',
  }
);
```

### `includeResultMetadata`

By default, the `findOneAnd*` helpers return `res.value`. Set `includeResultMetadata: true` to return the full command result.

```js
const result = await users.findOneAndUpdate(
  { email },
  { $set: { active: true } },
  { includeResultMetadata: true }
);

console.log(result.value);
console.log(result.lastErrorObject);
```

### `findAndModify(options)`

Raw compatibility helper for direct `findAndModify` command usage.

```js
const result = await users.findAndModify({
  query: { email },
  update: { $set: { active: true } },
  new: true,
  session,
});
```

Execution-only options are stripped from the command document before execution.

---

## Index management

### `createIndex(keys, options)`

```js
await users.createIndex({ email: 1 }, { unique: true });
```

### `createIndexes(indexSpecs, options)`

```js
await users.createIndexes([
  {
    key: { role: 1, active: 1 },
    name: 'role_active_idx',
  },
  {
    key: { created_at: -1 },
    name: 'created_at_desc_idx',
  },
]);
```

### `listIndexes(options)`

```js
const indexes = await users.listIndexes();
```

### `indexInformation(options)`

```js
const info = await users.indexInformation();
```

### `dropIndex(indexName, options)`

```js
await users.dropIndex('role_active_idx');
```

### `dropIndexes(options)`

```js
await users.dropIndexes();
```

### `hideIndex(indexName)` and `unhideIndex(indexName)`

```js
await users.hideIndex('role_active_idx');
await users.unhideIndex('role_active_idx');
```

These methods issue `collMod` commands to toggle index visibility for the query planner.

### `getIndexes()`

Alias for `listIndexes()`.

```js
const indexes = await users.getIndexes();
```

### `reIndex(options)`

```js
await users.reIndex();
```

Use cautiously. Reindexing can be expensive and should be reserved for controlled maintenance windows.

---

## Atlas Search index helpers

RawMongo Collection includes Atlas Search index helpers for deployments that support Atlas Search commands.

### `createSearchIndex(description)`

```js
const name = await db.products.createSearchIndex({
  name: 'products_search',
  definition: {
    mappings: { dynamic: true },
  },
});
```

### `createSearchIndexes(descriptions)`

```js
const names = await db.products.createSearchIndexes([
  {
    name: 'products_search',
    definition: { mappings: { dynamic: true } },
  },
]);
```

### `dropSearchIndex(name)`

```js
await db.products.dropSearchIndex('products_search');
```

### `updateSearchIndex(name, definition)`

```js
await db.products.updateSearchIndex('products_search', {
  mappings: { dynamic: false },
});
```

### `listSearchIndexes(options)`

```js
const searchIndexes = await db.products.listSearchIndexes();
```

This uses the `$listSearchIndexes` aggregation stage.

> Atlas Search features depend on the deployment and server feature availability. Guard these operations in production admin tools and CI pipelines.

---

## Collection statistics and size helpers

### `stats(options)`

Returns collection statistics using `collStats`.

```js
const stats = await users.stats({ scale: 1024 * 1024 });
```

### `dataSize()`

```js
const bytes = await users.dataSize();
```

### `storageSize()`

```js
const bytes = await users.storageSize();
```

### `totalIndexSize()`

```js
const bytes = await users.totalIndexSize();
```

### `totalSize()`

```js
const bytes = await users.totalSize();
```

### `isCapped(options)`

```js
if (await logs.isCapped()) {
  console.log('logs is capped');
}
```

---

## Collection management

### `rename(newName, options)`

```js
await db.users.rename('accounts', { dropTarget: false });
```

### `renameCollection(newName, dropTarget)`

Shell-like alias around `rename()`.

```js
await db.users.renameCollection('accounts', false);
```

### `drop(options)`

```js
await db.temporary_imports.drop();
```

### `validate(options)`

```js
const report = await db.users.validate({ full: true });
```

### `mapReduce(map, reduce, options)`

```js
const result = await db.orders.mapReduce(
  function map() { emit(this.status, 1); },
  function reduce(key, values) { return Array.sum(values); },
  { out: { inline: 1 } }
);
```

MapReduce is included as a compatibility/legacy utility. Prefer aggregation pipelines for most new workloads.

---

## Explain helpers

`collection.explain(verbosity)` returns an object with explainable helpers.

```js
const plan = await users.explain('executionStats').find(
  { email: 'alice@example.com' },
  { hint: { email: 1 } }
);
```

Supported explain paths:

```js
await users.explain().find(filter, options);
await users.explain().aggregate(pipeline, options);
await users.explain().count(filter, options);
```

---

## Change streams

Collection change streams are created with `watch()`.

```js
const stream = db.orders.watch(
  [
    { $match: { operationType: 'insert' } },
  ],
  {
    fullDocument: 'updateLookup',
  }
);

for await (const change of stream) {
  await handleNewOrder(change.fullDocument);
}
```

Use cases:

- audit logs,
- notifications,
- websocket broadcasting,
- cache invalidation,
- ETL pipelines,
- analytics streams,
- multi-service synchronization.

Production guidance:

```js
const stream = db.users.watch([], { fullDocument: 'updateLookup' });

process.on('SIGTERM', async () => {
  await stream.close();
});
```

---

## Sharding and latency diagnostics

### `getShardDistribution()`

```js
const distribution = await db.orders.getShardDistribution();
```

Returns shard stats when available. If the collection is not sharded, the current implementation returns a string stating that the collection is not sharded.

### `getShardVersion()`

```js
const version = await db.orders.getShardVersion();
```

### `analyzeShardKey(key)`

```js
const report = await db.orders.analyzeShardKey({ tenant_id: 1, created_at: 1 });
```

### `configureQueryAnalyzer(options)`

```js
await db.orders.configureQueryAnalyzer({ mode: 'full', samplesPerSecond: 5 });
```

### `latencyStats(options)`

```js
const stats = await db.orders.latencyStats({ histograms: true });
```

These helpers are pass-through administrative helpers. Availability depends on deployment topology, server version, and privileges.

---

## Legacy bulk API adapters

RawMongo supports classic bulk builder patterns.

### Ordered bulk

```js
const bulk = db.users.initializeOrderedBulkOp();

bulk.insert({ name: 'Alice' });

bulk
  .find({ email: 'bob@example.com' })
  .upsert()
  .updateOne({ $set: { active: true } });

await bulk.execute({ writeConcern: { w: 'majority' } });
```

### Unordered bulk

```js
const bulk = db.users.initializeUnorderedBulkOp();

bulk.insert({ name: 'A' });
bulk.find({ inactive: true }).remove();
bulk.find({ email }).collation({ locale: 'en', strength: 2 }).update({ $set: { active: true } });

await bulk.execute();
```

Bulk find modifiers:

```txt
upsert()
hint(hintSpec)
collation(spec)
arrayFilters(filters)
update(updateMods)
updateOne(updateMods)
replaceOne(replacement)
remove()
removeOne()
```

---

## RawNode QueryBuilder bridge

### `table()`

Creates a RawMongo `QueryBuilder` for this collection.

```js
const users = await db.users
  .table()
  .where('active', true)
  .whereIn('role', ['admin', 'editor'])
  .latest('created_at')
  .limit(25)
  .get();
```

### `query()`

Alias for `table()`.

```js
const query = db.users.query();
```

This is the bridge between native collection power and RawNode’s Laravel-inspired fluent database API.

---

## Convenience helpers

### `findById(id, options)`

```js
const user = await users.findById('662a44d9f130000000000001');
```

String ObjectIds are converted to `ObjectId` when valid.

### `findBy(field, value, options)`

```js
const user = await users.findBy('email', 'alice@example.com');
```

### `findAllBy(field, value, options)`

```js
const admins = await users.findAllBy('role', 'admin');
```

### `findByEmail(email, options)`

```js
const user = await users.findByEmail('alice@example.com');
```

### `findByUsername(username, options)`

```js
const user = await users.findByUsername('alice');
```

### `exists(filter)`

```js
if (await users.exists({ email })) {
  throw new Error('Email already exists.');
}
```

### `pluck(field, filter)`

```js
const emails = await users.pluck('email', { active: true });
```

Nested paths are supported:

```js
const cities = await users.pluck('profile.address.city');
```

### `random(size)`

```js
const samples = await users.random(5);
```

Uses `$sample` aggregation.

### `upsert(filter, update, options)`

```js
await users.upsert(
  { email },
  { name: 'Alice', active: true },
  { writeConcern: { w: 'majority' } }
);
```

This helper wraps the update payload in `$set` and applies `upsert: true`.

### `latest(limit)` and `oldest(limit)`

```js
const latestUsers = await users.latest(10);
const oldestUsers = await users.oldest(10);
```

These sort by `_id` in descending or ascending order.

### `chunk(size, callback)`

```js
await users.chunk(500, async (batch) => {
  await processBatch(batch);
});
```

Return `false` from the callback to stop early:

```js
await users.chunk(500, async (batch) => {
  if (shouldStop(batch)) return false;
  await processBatch(batch);
});
```

---

## Production options reference

### Common read options

```js
await users.find(
  { active: true },
  {
    session,
    readConcern: { level: 'majority' },
    readPreference: 'primaryPreferred',
    maxTimeMS: 1000,
    comment: 'active users read',
    hint: { active: 1 },
    collation: { locale: 'en', strength: 2 },
  }
).toArray();
```

### Common write options

```js
await users.insertMany(
  [{ name: 'Alice' }, { name: 'Bob' }],
  {
    session,
    ordered: false,
    writeConcern: { w: 'majority' },
    bypassDocumentValidation: true,
    comment: 'bulk user seed',
  }
);
```

### Update-specific options

```js
await users.updateMany(
  { 'items.status': 'pending' },
  { $set: { 'items.$[item].status': 'processed' } },
  {
    arrayFilters: [{ 'item.status': 'pending' }],
    hint: { 'items.status': 1 },
    let: { now: new Date() },
    comment: 'process pending embedded items',
  }
);
```

### Delete-specific options

```js
await users.deleteMany(
  { archived: true },
  {
    hint: { archived: 1 },
    comment: 'delete archived users',
  }
);
```

---

## Sessions and transactions

Collection methods accept `session`.

```js
const session = Mongo.startSession();

try {
  session.startTransaction();

  await db.users.insertOne(
    { name: 'Alice', created_at: new Date() },
    { session }
  );

  await db.audit_logs.insertOne(
    { action: 'user_created', created_at: new Date() },
    { session }
  );

  await session.commitTransaction();
} catch (error) {
  await session.abortTransaction();
  throw error;
} finally {
  await session.endSession();
}
```

Or use the RawMongo facade helper:

```js
await Mongo.transaction(async (session, { db }) => {
  await db.users.insertOne({ name: 'Alice' }, { session });
  await db.audit_logs.insertOne({ action: 'user_created' }, { session });
});
```

---

## Error handling

RawMongo Collection checks command responses and throws an `Error` when a command result is missing or has `ok: 0`.

```js
try {
  await users.insertMany(docs, { ordered: true });
} catch (error) {
  console.error(error.message);
  console.error(error.result);
}
```

The original command result is attached to `error.result` when available.

---

## Migration mapping

| MongoDB Native Driver style | RawMongo Collection equivalent |
|---|---|
| `db.collection('users')` | `Mongo.rawDb('app').collection('users')` |
| `collection.find(filter)` | `collection.find(filter)` |
| `collection.findOne(filter)` | `collection.findOne(filter)` |
| `collection.insertOne(doc)` | `collection.insertOne(doc)` |
| `collection.insertMany(docs)` | `collection.insertMany(docs)` |
| `collection.updateOne(filter, update)` | `collection.updateOne(filter, update)` |
| `collection.updateMany(filter, update)` | `collection.updateMany(filter, update)` |
| `collection.deleteOne(filter)` | `collection.deleteOne(filter)` |
| `collection.deleteMany(filter)` | `collection.deleteMany(filter)` |
| `collection.aggregate(pipeline)` | `collection.aggregate(pipeline)` |
| `collection.watch(pipeline)` | `collection.watch(pipeline)` |
| `collection.createIndex(keys, options)` | `collection.createIndex(keys, options)` |
| `collection.bulkWrite(ops, options)` | `collection.bulkWrite(ops, options)` |

RawMongo adds additional shell-style and framework-style entry points:

```js
Mongo.db('app').users;
Mongo.collection('users');
User.native();
collection.table();
```

---

## API reference

### Core

```txt
collection.client
collection.dbName
collection.execute(command, options)
```

### Reads

```txt
collection.find(filter, options)
collection.findOne(filter, options)
collection.aggregate(pipeline, options)
collection.distinct(key, filter, options)
collection.countDocuments(filter, options)
collection.estimatedDocumentCount(options)
collection.watch(pipeline, options)
```

### Writes

```txt
collection.insertOne(doc, options)
collection.insertMany(docs, options)
collection.bulkWrite(operations, options)
collection.updateOne(filter, update, options)
collection.updateMany(filter, update, options)
collection.replaceOne(filter, replacement, options)
collection.deleteOne(filter, options)
collection.deleteMany(filter, options)
collection.remove(filter, options)
```

### Atomic helpers

```txt
collection.findOneAndUpdate(filter, update, options)
collection.findOneAndReplace(filter, replacement, options)
collection.findOneAndDelete(filter, options)
collection.findAndModify(options)
```

### Indexes

```txt
collection.createIndex(keys, options)
collection.createIndexes(indexSpecs, options)
collection.dropIndex(indexName, options)
collection.dropIndexes(options)
collection.hideIndex(indexName)
collection.unhideIndex(indexName)
collection.listIndexes(options)
collection.indexInformation(options)
collection.getIndexes()
collection.reIndex(options)
```

### Search indexes

```txt
collection.createSearchIndex(description)
collection.createSearchIndexes(descriptions)
collection.dropSearchIndex(name)
collection.updateSearchIndex(name, definition)
collection.listSearchIndexes(options)
```

### Diagnostics and management

```txt
collection.stats(options)
collection.dataSize()
collection.storageSize()
collection.totalIndexSize()
collection.totalSize()
collection.isCapped(options)
collection.latencyStats(options)
collection.validate(options)
collection.mapReduce(map, reduce, options)
collection.rename(newName, options)
collection.renameCollection(newName, dropTarget)
collection.drop(options)
```

### Sharding

```txt
collection.getShardDistribution()
collection.getShardVersion()
collection.analyzeShardKey(key)
collection.configureQueryAnalyzer(options)
```

### Legacy bulk

```txt
collection.initializeOrderedBulkOp()
collection.initializeUnorderedBulkOp()
```

### RawNode helpers

```txt
collection.table()
collection.query()
collection.findById(id, options)
collection.findBy(field, value, options)
collection.findAllBy(field, value, options)
collection.findByEmail(email, options)
collection.findByUsername(username, options)
collection.exists(filter)
collection.pluck(field, filter)
collection.random(size)
collection.upsert(filter, update, options)
collection.latest(limit)
collection.oldest(limit)
collection.chunk(size, callback)
```

---

## Production checklist

Use this checklist before shipping collection-heavy code:

- Add indexes for frequently queried fields.
- Use `maxTimeMS` on user-facing reads and reports.
- Use `comment` on critical operations for observability.
- Use `writeConcern` intentionally for important writes.
- Use `readConcern` and `readPreference` intentionally for distributed deployments.
- Use transactions for multi-document invariants.
- Use `ordered: false` for independent bulk jobs that can continue after one failure.
- Use `hint` when critical queries must use a specific index.
- Use `collation` for locale-aware matching and sorting.
- Close change streams during graceful shutdown.
- Do not expose admin, validation, shard, or index management helpers to untrusted request paths.
- Prefer aggregation pipelines over `mapReduce()` for new workloads.
- Treat Atlas Search helpers as deployment-specific.

---

## Accuracy notes

The current RawMongo Collection implementation includes broad native-driver-inspired behavior and RawNode-specific helpers. A few methods are intentionally compatibility-oriented:

- `remove()` is deprecated-style compatibility; prefer `deleteOne()` or `deleteMany()`.
- `count()` is legacy-style compatibility; prefer `countDocuments()` or `estimatedDocumentCount()`.
- `estimatedDocumentCount()` currently delegates to `countDocuments({})`.
- `findOneAndReplace()` currently delegates to `findOneAndUpdate()` with the replacement document.
- Atlas Search, sharding, validation, profiling, and management commands depend on MongoDB deployment support and privileges.
- `mapReduce()` is legacy-compatible and should usually be replaced by aggregation pipelines in new code.

---

## Recommended usage by team role

| Role | Recommended Collection usage |
|---|---|
| Backend engineer | CRUD, aggregation, indexes, transactions, change streams |
| Platform engineer | stats, index inspection, validation, shard diagnostics, graceful shutdown |
| Data engineer | aggregation, chunking, latency stats, change streams |
| Migration engineer | native-style `Mongo.rawDb().collection()` and one-to-one method mapping |
| RawNode app developer | `Mongo.db().users`, `collection.table()`, Model escape hatches |

---

## Summary

RawMongo Collection is the operational heart of RawMongo. It gives RawNode applications a direct, async, production-grade MongoDB collection API with native-driver familiarity, shell-style developer joy, strong option propagation, fluent QueryBuilder integration, and enterprise diagnostics.

Use it directly when you need control. Use it underneath Models when you need structure. Use it through `Mongo.db('app').users` when you want the power of `mongosh` inside RawNode.
