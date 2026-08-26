---
title: RawMongo Cursor Main Features
description: Complete production reference for RawMongo FindCursor, AggregationCursor, async iteration, batching, modifiers, and cursor lifecycle management.
version: 1.x
category: RawMongo
canonical: /docs/1.x/rawmongo/cursor/features
---


RawMongo Cursor is the lazy, batch-oriented result reader used by RawMongo `find()` and `aggregate()` operations.

It provides:

- async iteration with `for await`;
- progressive batch fetching with `getMore`;
- lazy BSON document materialization;
- `toArray()`, `forEach()`, `map()`, `next()`, and `hasNext()`;
- shared query options such as `batchSize`, `maxTimeMS`, `comment`, `collation`, `hint`, `readConcern`, and `readPref`;
- `FindCursor` for collection reads;
- `AggregationCursor` for aggregation pipelines;
- cursor cleanup with `close()` / `killCursors`;
- safe retry/re-read patterns through `clone()` and `rewind()`.

---

### Definition

A **cursor** is a lazy handle to a MongoDB query result.

It is not the result itself. It is the object that knows how to:

1. build the initial MongoDB command;
2. request the first batch;
3. keep the returned cursor id;
4. fetch more batches with `getMore`;
5. deserialize documents as they are consumed;
6. close the server-side cursor when needed.

```js picker
const cursor = db.users.find({ active: true });

const first = await cursor.next();
```

---

### Entry points

#### From a shell-style database

```js picker
const db = Mongo.db('app');

const cursor = db.users.find({ active: true });
```

#### From a native-style collection

```js picker
const collection = Mongo.rawDb('app').collection('users');

const cursor = collection.find({ active: true });
```

#### From the facade

```js picker
const cursor = Mongo.collection('users').find({ active: true });
```

#### From aggregation

```js picker
const cursor = db.orders.aggregate([
  { $match: { status: 'paid' } },
  { $group: { _id: '$currency', total: { $sum: '$amount' } } },
]);
```

---

### Cursor types

RawMongo currently provides two primary cursor classes.

| Cursor | Created by | Purpose |
|---|---|---|
| `FindCursor` | `collection.find(filter, options)` | Reads documents from a collection. |
| `AggregationCursor` | `collection.aggregate(pipeline, options)` | Reads documents produced by an aggregation pipeline. |

Both share the same base cursor behavior: async iteration, batching, `next()`, `hasNext()`, `toArray()`, `forEach()`, `map()`, `close()`, `rewind()`, and shared modifiers.

---

### Async iteration

RawMongo Cursor implements JavaScript async iteration.

```js picker
for await (const user of db.users.find({ active: true })) {
  console.log(user.email);
}
```

This is the preferred pattern for large result sets because it avoids loading all documents into memory at once.

#### Production export example

```js picker
const cursor = db.users
  .find({ active: true })
  .project({ name: 1, email: 1, created_at: 1 })
  .sort({ created_at: 1 })
  .batchSize(1_000)
  .comment('active-user-export');

try {
  for await (const user of cursor) {
    await writer.write(user);
  }
} finally {
  await cursor.close();
}
```

---

### `next()`

Reads the next document from the cursor.

```js picker
const cursor = db.users.find({ active: true });

const first = await cursor.next();
```

If the cursor has not executed yet, `next()` initializes it. If the current batch is exhausted and the server cursor is still open, it fetches the next batch.

When the cursor is exhausted, `next()` returns `null`.

```js picker
let doc;

while ((doc = await cursor.next())) {
  await handle(doc);
}
```

---

### `hasNext()`

Checks whether another document is available.

```js picker
const cursor = db.jobs.find({ status: 'queued' }).batchSize(100);

while (await cursor.hasNext()) {
  const job = await cursor.next();
  await processJob(job);
}
```

`hasNext()` may initialize the cursor or fetch another batch if the current batch is empty and the server cursor is still open.

---

### `toArray()`

Consumes the cursor and returns all remaining documents as an array.

```js picker
const users = await db.users
  .find({ active: true })
  .sort({ created_at: -1 })
  .limit(25)
  .toArray();
```

Use `toArray()` for small, bounded result sets.

#### Safe usage

```js picker
const page = await db.users
  .find({ active: true })
  .sort({ created_at: -1 })
  .skip(50)
  .limit(25)
  .toArray();
```

#### Avoid this for large reads

```js picker
const allLogs = await db.logs.find({}).toArray();
```

Use async iteration instead:

```js picker
for await (const log of db.logs.find({}).batchSize(2_000)) {
  await archive(log);
}
```

---

### `forEach(fn)`

Runs a callback for each document.

```js picker
await db.users.find({ active: true }).forEach(async (user) => {
  await sendDigest(user);
});
```

The callback is awaited, so it can perform asynchronous work.

For complex control flow, prefer `for await` because it gives you clearer `break`, `continue`, and `try/finally` behavior.

---

### `map(fn)`

Transforms documents as they are read.

```js picker
const emails = await db.users
  .find({ active: true })
  .project({ email: 1 })
  .map((user) => user.email)
  .toArray();
```

Use `map()` for lightweight transformations.

```js picker
const rows = await db.orders
  .find({ status: 'paid' })
  .map((order) => ({
    id: String(order._id),
    amount: order.amount,
    currency: order.currency,
  }))
  .toArray();
```

---

### `batchSize(n)`

Controls how many documents MongoDB returns per batch.

```js picker
const cursor = db.logs.find({ level: 'error' }).batchSize(1_000);
```

Use smaller batches when:

- documents are large;
- memory pressure is high;
- each document requires heavy processing;
- you want smoother backpressure.

Use larger batches when:

- documents are small;
- network round trips dominate;
- the consumer can process quickly;
- you are doing high-throughput exports.

#### Example

```js picker
for await (const event of db.events.find({}).batchSize(5_000)) {
  await processEvent(event);
}
```

---

### `maxTimeMS(ms)`

Limits server execution time.

```js picker
const users = await db.users
  .find({ active: true })
  .maxTimeMS(1_000)
  .toArray();
```

Use `maxTimeMS()` for user-facing searches, dashboards, admin panels, and any query that should not consume unbounded server time.

---

### `comment(text)`

Attaches a query comment for diagnostics, profiling, and operational audit trails.

```js picker
const result = await db.orders
  .find({ status: 'paid' })
  .comment('finance-dashboard-paid-orders')
  .toArray();
```

Use comments to identify important application queries in MongoDB logs, profiler output, or server diagnostics.

---

### `collation(spec)`

Sets collation for string comparison rules.

```js picker
const users = await db.users
  .find({ name: 'alice' })
  .collation({ locale: 'en', strength: 2 })
  .toArray();
```

This is useful for case-insensitive matching and locale-aware sorting.

---

### `hint(spec)`

Forces MongoDB to use a specific index.

```js picker
const users = await db.users
  .find({ active: true })
  .hint({ active: 1, created_at: -1 })
  .sort({ created_at: -1 })
  .toArray();
```

Use `hint()` when you need predictable query planning or when an operational query must use a known index.

---

### `readConcern(level)`

Sets read concern.

```js picker
const users = await db.users
  .find({ active: true })
  .readConcern('majority')
  .toArray();
```

You may pass a string:

```js picker
.readConcern('majority')
```

or an object:

```js picker
.readConcern({ level: 'majority' })
```

---

### `readPref(mode, tags)`

Sets read preference.

```js picker
const analytics = await db.events
  .find({ type: 'page_view' })
  .readPref('secondaryPreferred')
  .batchSize(2_000)
  .toArray();
```

With tags:

```js picker
const cursor = db.events
  .find({ type: 'page_view' })
  .readPref('secondaryPreferred', [{ region: 'us-east' }]);
```

Read preference is handled as an execution option and propagated to the underlying command execution path.

---

### `close()`

Closes the cursor.

```js picker
const cursor = db.users.find({ active: true });

try {
  const first = await cursor.next();
  console.log(first);
} finally {
  await cursor.close();
}
```

When the server cursor is still open, RawMongo sends a `killCursors` command. The current implementation also propagates `session` and `readPreference` options during close when present.

Use `close()` when:

- you stop reading before the cursor is exhausted;
- you break from a loop early;
- an error interrupts cursor processing;
- you are writing long-running background workers.

#### Early break example

```js picker
const cursor = db.jobs.find({ status: 'queued' }).batchSize(100);

try {
  for await (const job of cursor) {
    if (shouldStop(job)) break;
    await processJob(job);
  }
} finally {
  await cursor.close();
}
```

---

### `rewind()`

Resets a cursor so it can execute again.

```js picker
const cursor = db.users.find({ active: true }).limit(10);

const firstPass = await cursor.toArray();

cursor.rewind();

const secondPass = await cursor.toArray();
```

`rewind()` clears the cursor id, local batch, batch index, and execution state.

> Note: `rewind()` throws if the cursor is already closed. In many production flows, `clone()` is safer when you need to repeat a query.

---

### `clone()`

Creates a new cursor with the same query state.

#### FindCursor clone

```js picker
const base = db.users
  .find({ active: true })
  .project({ email: 1 })
  .sort({ created_at: -1 });

const firstPage = await base.clone().limit(25).toArray();
const secondPage = await base.clone().skip(25).limit(25).toArray();
```

#### AggregationCursor clone

```js picker
const base = db.orders.aggregate([
  { $match: { status: 'paid' } },
  { $group: { _id: '$currency', total: { $sum: '$amount' } } },
]);

const rows = await base.clone().batchSize(500).toArray();
```

Use `clone()` when the same query shape is reused across multiple reads.

---

### `itcount()`

Counts documents by iterating through the cursor.

```js picker
const count = await db.users.find({ active: true }).itcount();
```

This consumes the cursor.

Use `itcount()` when you intentionally want to count by iteration. For a server-side count from a `FindCursor`, use `count()`.

---

### `objsLeftInBatch()`

Returns the number of documents remaining in the current in-memory batch.

```js picker
const cursor = db.users.find({ active: true }).batchSize(100);

await cursor.next();

console.log(cursor.objsLeftInBatch());
```

This is useful for debugging, instrumentation, or advanced batch-aware processing.

---

### `isExhausted()`

Returns true when the cursor is closed and no documents remain in the local batch.

```js picker
if (cursor.isExhausted()) {
  console.log('No more documents');
}
```

---

### Current `isClosed` API note

The current implementation stores cursor state in a boolean property named `isClosed`.

```js picker
if (cursor.isClosed) {
  console.log('Cursor is closed');
}
```

The source also declares a prototype method named `isClosed()`, but that method is shadowed by the boolean instance property. Until the naming conflict is resolved, use the boolean property directly.

Recommended future-safe naming would be either:

```js picker
cursor.closed
```

or:

```js picker
cursor.isClosed()
```

but not both with the same name.

---

### FindCursor

`FindCursor` is returned by `collection.find()`.

```js picker
const cursor = db.users.find({ active: true });
```

It supports document-query modifiers, pagination, count helpers, and tailable cursor options.

---

#### `limit(num)`

Limits the number of documents returned.

```js picker
const users = await db.users
  .find({ active: true })
  .limit(10)
  .toArray();
```

---

#### `sort(spec)`

Sorts the result set.

```js picker
const users = await db.users
  .find({ active: true })
  .sort({ created_at: -1 })
  .toArray();
```

---

#### `skip(num)`

Skips documents before returning results.

```js picker
const users = await db.users
  .find({ active: true })
  .sort({ created_at: -1 })
  .skip(50)
  .limit(25)
  .toArray();
```

For deep pagination, prefer range-based pagination with an indexed field when possible.

---

#### `project(spec)`

Selects which fields to return.

```js picker
const users = await db.users
  .find({ active: true })
  .project({ name: 1, email: 1, password: 0 })
  .toArray();
```

Use projection to reduce network traffic and avoid exposing sensitive fields.

---

#### `allowDiskUse(bool)`

Allows server-side disk use for eligible operations.

```js picker
const users = await db.users
  .find({ active: true })
  .sort({ created_at: -1 })
  .allowDiskUse(true)
  .toArray();
```

---

#### `min(bounds)` and `max(bounds)`

Set index bounds for the query.

```js picker
const cursor = db.events
  .find({})
  .hint({ created_at: 1 })
  .min({ created_at: new Date('2026-01-01') })
  .max({ created_at: new Date('2026-02-01') });
```

These are advanced query planner controls. Use them when you understand the target index and operational need.

---

#### `returnKey(bool)`

Returns only index keys.

```js picker
const keys = await db.users
  .find({ active: true })
  .hint({ active: 1, created_at: -1 })
  .returnKey(true)
  .toArray();
```

---

#### `showRecordId(bool)`

Requests record id metadata from MongoDB.

```js picker
const docs = await db.users
  .find({ active: true })
  .showRecordId(true)
  .toArray();
```

---

#### `tailable(awaitData = true)`

Marks the cursor as tailable.

```js picker
const cursor = db.capped_events
  .find({})
  .tailable(true)
  .batchSize(100);
```

Tailable cursors require an appropriate MongoDB collection type and deployment behavior. Use them for capped collection style streams. For modern real-time document changes, prefer RawMongo ChangeStream when your MongoDB topology supports it.

---

#### `count(applySkipLimit = false)`

Runs a server-side count command for the cursor filter.

```js picker
const total = await db.users.find({ active: true }).count();
```

By default, `count()` does not apply cursor `skip()` and `limit()`.

```js picker
const totalPageSize = await db.users
  .find({ active: true })
  .skip(50)
  .limit(25)
  .count(true);
```

The current implementation separates command fields from execution options such as `session`, `readPreference`, `requestId`, and lazy document flags.

---

#### `size()`

Alias for `count(true)`.

```js picker
const pageSize = await db.users
  .find({ active: true })
  .skip(50)
  .limit(25)
  .size();
```

---

### AggregationCursor

`AggregationCursor` is returned by `collection.aggregate()`.

```js picker
const cursor = db.orders.aggregate([
  { $match: { status: 'paid' } },
  { $group: { _id: '$currency', total: { $sum: '$amount' } } },
]);
```

It supports the shared cursor API plus aggregation-specific `allowDiskUse()`.

---

### Aggregation pipeline reads

```js picker
const rows = await db.orders
  .aggregate([
    { $match: { status: 'paid' } },
    { $group: { _id: '$currency', total: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $sort: { total: -1 } },
  ])
  .batchSize(500)
  .toArray();
```

---

### `allowDiskUse(bool)`

Allows MongoDB to use temporary disk space for supported aggregation operations.

```js picker
const rows = await db.orders
  .aggregate([
    { $match: { status: 'paid' } },
    { $group: { _id: '$user_id', total: { $sum: '$amount' } } },
    { $sort: { total: -1 } },
  ])
  .allowDiskUse(true)
  .toArray();
```

Use this for large aggregation workloads where MongoDB may exceed in-memory limits.

---

### Aggregation batch size

AggregationCursor builds the aggregate command with a cursor document. If no batch size is set, the current implementation defaults the aggregate cursor batch size to `1000`.

```js picker
const cursor = db.orders
  .aggregate([{ $match: { status: 'paid' } }])
  .batchSize(2_000);
```

---

### Lazy BSON materialization

RawMongo Cursor requests lazy document handling during command execution.

Internally, cursor batches may contain raw BSON buffers or iovec views. Documents are deserialized as `next()` returns them, instead of eagerly materializing the entire batch before your application consumes it.

This helps reduce memory pressure in high-volume reads.

```js picker
for await (const event of db.events.find({}).batchSize(5_000)) {
  await processEvent(event);
}
```

The cursor also drops fully consumed local batches to help garbage collection during large scans.

---

### Sessions and read preference propagation

Cursor options can carry session and read preference through the execution path.

```js picker
const session = Mongo.startSession();

try {
  const users = await db.users
    .find({ active: true }, { session })
    .readPref('primaryPreferred')
    .toArray();
} finally {
  await session.endSession();
}
```

During cursor close, RawMongo propagates `session` and `readPreference` to `killCursors` when present.

---

### Error handling

Cursor command errors throw JavaScript errors.

```js picker
try {
  const users = await db.users
    .find({ active: true })
    .maxTimeMS(100)
    .toArray();
} catch (err) {
  console.error('Cursor failed:', err.message);
}
```

When using long-running cursors, pair `try/finally` with `close()`.

```js picker
const cursor = db.users.find({ active: true }).batchSize(500);

try {
  for await (const user of cursor) {
    await processUser(user);
  }
} finally {
  await cursor.close();
}
```

---

### Performance patterns

#### Prefer projection

```js picker
await db.users
  .find({ active: true })
  .project({ name: 1, email: 1 })
  .toArray();
```

Projection reduces response size, BSON decode work, network traffic, and accidental data exposure.

---

#### Use indexes and hints for operational queries

```js picker
await db.events
  .find({ tenant_id: tenantId, created_at: { $gte: start } })
  .hint({ tenant_id: 1, created_at: -1 })
  .sort({ created_at: -1 })
  .limit(100)
  .toArray();
```

---

#### Avoid unbounded `toArray()`

```js picker
// Risky for large collections
await db.logs.find({}).toArray();
```

Use:

```js picker
for await (const log of db.logs.find({}).batchSize(1_000)) {
  await processLog(log);
}
```

---

#### Add query comments

```js picker
await db.orders
  .find({ status: 'paid' })
  .comment('orders-report:paid')
  .toArray();
```

This makes production diagnostics much easier.

---

#### Set time limits

```js picker
await db.users
  .find({ active: true })
  .maxTimeMS(2_000)
  .toArray();
```

Use time limits for user-facing queries and admin tooling.

---

### Security guidance

#### Do not expose raw user input directly as a query object

Avoid:

```js picker
await db.users.find(req.query).toArray();
```

Prefer whitelisted filters:

```js picker
const filter = {};

if (typeof req.query.email === 'string') {
  filter.email = req.query.email.toLowerCase();
}

if (req.query.active === 'true') {
  filter.active = true;
}

const users = await db.users
  .find(filter)
  .project({ password: 0 })
  .limit(50)
  .toArray();
```

---

#### Always project sensitive fields away

```js picker
await db.users
  .find({})
  .project({ password: 0, password_hash: 0, tokens: 0 })
  .toArray();
```

---

#### Use `maxTimeMS()` on untrusted search paths

```js picker
await db.users
  .find(filter)
  .maxTimeMS(1_000)
  .limit(50)
  .toArray();
```

---

### Production recipes

#### Paginated API endpoint

```js picker
export class UserController {
  async index(req, res) {
    const db = Mongo.db('app');

    const page = Math.max(1, Number(req.query.page || 1));
    const perPage = Math.min(100, Math.max(1, Number(req.query.perPage || 25)));

    const users = await db.users
      .find({ active: true })
      .project({ password: 0 })
      .sort({ created_at: -1 })
      .skip((page - 1) * perPage)
      .limit(perPage)
      .maxTimeMS(1_000)
      .comment('api:users:index')
      .toArray();

    return res.json({ data: users, page, perPage });
  }
}
```

---

#### Background export job

```js picker
export async function exportActiveUsers() {
  const db = Mongo.db('app');

  const cursor = db.users
    .find({ active: true })
    .project({ name: 1, email: 1, created_at: 1 })
    .sort({ created_at: 1 })
    .batchSize(1_000)
    .comment('job:export-active-users');

  try {
    for await (const user of cursor) {
      await writeUserRow(user);
    }
  } finally {
    await cursor.close();
  }
}
```

---

#### Analytics aggregation

```js picker
const rows = await Mongo.db('app').orders
  .aggregate([
    { $match: { status: 'paid', created_at: { $gte: new Date('2026-01-01') } } },
    { $group: { _id: '$currency', total: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $sort: { total: -1 } },
  ])
  .allowDiskUse(true)
  .batchSize(500)
  .maxTimeMS(10_000)
  .comment('analytics:paid-orders-by-currency')
  .toArray();
```

---

#### Cursor with session

```js picker
const session = Mongo.startSession();

try {
  const cursor = Mongo.db('app').users
    .find({ active: true }, { session })
    .batchSize(500);

  for await (const user of cursor) {
    await processUser(user, { session });
  }
} finally {
  await session.endSession();
}
```

---

### Operational checklist

For production cursor usage:

- Use `limit()` for API pages.
- Use `project()` to avoid returning unnecessary or sensitive fields.
- Use `batchSize()` for large reads.
- Use `maxTimeMS()` for user-facing or admin-triggered reads.
- Use `comment()` for important production queries.
- Use `hint()` for known operational queries that must use a specific index.
- Use async iteration for unbounded reads.
- Use `toArray()` only for intentionally bounded result sets.
- Use `try/finally` and `close()` when exiting early.
- Use `clone()` instead of reusing a consumed cursor when repeating a query.
- Do not pass unvalidated request query objects directly into `find()`.

---

### API reference

#### Shared cursor methods

```txt
cursor[Symbol.asyncIterator]()
cursor.toArray()
cursor.forEach(fn)
cursor.map(fn)
cursor.next()
cursor.hasNext()
cursor.close()
cursor.rewind()
cursor.batchSize(n)
cursor.maxTimeMS(ms)
cursor.comment(text)
cursor.collation(spec)
cursor.hint(spec)
cursor.readConcern(level)
cursor.readPref(mode, tags)
cursor.isExhausted()
cursor.objsLeftInBatch()
cursor.itcount()
```

#### Shared cursor properties

```txt
cursor.client
cursor.namespace
cursor.options
cursor.id
cursor.batch
cursor.isClosed
cursor.executed
```

#### FindCursor methods

```txt
cursor.clone()
cursor.limit(num)
cursor.sort(spec)
cursor.skip(num)
cursor.project(spec)
cursor.allowDiskUse(bool)
cursor.min(bounds)
cursor.max(bounds)
cursor.returnKey(bool)
cursor.showRecordId(bool)
cursor.tailable(awaitData)
cursor.count(applySkipLimit)
cursor.size()
```

#### AggregationCursor methods

```txt
cursor.clone()
cursor.allowDiskUse(bool)
```

AggregationCursor also inherits all shared cursor methods.

---

### Compatibility notes

RawMongo Cursor follows the familiar MongoDB cursor mental model: lazy execution, server cursor ids, batched reads, `getMore`, `killCursors`, async iteration, and query modifiers.

The current implementation does **not** expose every method from the official MongoDB Node.js Driver cursor API. In particular, this uploaded cursor implementation does not currently include a cursor-level `explain()` or Node.js `Readable` stream adapter. Use RawMongo command access for low-level command needs, and use async iteration for streaming-style document processing.

---

### Recommended next improvements

For even stronger native-driver migration parity, future cursor improvements could include:

- `explain(verbosity)`;
- `stream()` / Readable stream adapter;
- `tryNext()`;
- `maxAwaitTimeMS()` for tailable/change-stream style reads;
- `addCursorFlag()`;
- `withReadPreference()` alias;
- rename either the `isClosed` property or `isClosed()` method to avoid method shadowing;
- stronger TypeScript/JSDoc type declarations for cursor generics.

---

### Summary

RawMongo Cursor is the production result-reading layer of RawMongo.

Use it for:

- document reads;
- aggregation results;
- large exports;
- batch processing;
- operational dashboards;
- background jobs;
- controlled memory usage;
- native-driver-style cursor workflows inside RawNode.

Use `toArray()` for small bounded reads. Use `for await` for serious production workloads.
