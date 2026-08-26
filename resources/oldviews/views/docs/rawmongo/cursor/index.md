---
title: RawMongo Cursor
description: Cursor iteration, streaming semantics, contracts, traces, and consumer guarantees for RawMongo.
section: rawmongo-cursor
docPath: rawmongo/cursor
category: RawMongo Cursor
tags: [rawmongo, cursor, driver]
---

**RawMongo Cursor** is the lazy result reader behind RawMongo `find()` and `aggregate()` operations. It gives RawNode applications a clean, MongoDB-native cursor experience while keeping large result sets memory-safe, async-first, and production-friendly.

Use it when you need to read documents progressively instead of loading everything at once.

```js picker
import { Mongo } from '#rawmongo';

const db = Mongo.db('app');

const cursor = db.users
  .find({ active: true })
  .project({ password: 0 })
  .sort({ created_at: -1 })
  .batchSize(500)
  .maxTimeMS(5_000)
  .comment('active-user-export');

for await (const user of cursor) {
  console.log(user.email);
}
```

RawMongo Cursor is designed for the workloads where database access becomes serious: exports, dashboards, background jobs, analytics, operational tooling, real-time processing, and high-volume APIs.

---

### What is RawMongo Cursor?

RawMongo Cursor is the object returned by RawMongo collection reads:

```js picker
const cursor = db.users.find({ active: true });
```

and aggregation operations:

```js picker
const cursor = db.orders.aggregate([
  { $match: { status: 'paid' } },
  { $group: { _id: '$currency', total: { $sum: '$amount' } } },
]);
```

A cursor does **not** immediately load every matching document into memory. Instead, it requests documents in batches, keeps track of the server cursor id, fetches additional batches with `getMore`, and lets your application consume the result set progressively.

That means you can process 50 documents or 50 million documents with the same programming model:

```js picker
for await (const doc of db.events.find({ type: 'login' }).batchSize(1_000)) {
  await processLoginEvent(doc);
}
```

---

### Why it matters

Many database APIs look fine when the result set is small. They become dangerous when the result set grows.

This is unsafe for large workloads:

```js picker
const allEvents = await db.events.find({}).toArray();
```

This is production-safe:

```js picker
for await (const event of db.events.find({}).batchSize(1_000)) {
  await handleEvent(event);
}
```

RawMongo Cursor gives you both styles. Use `toArray()` when the result set is intentionally small. Use async iteration when the result set may be large.

---

### Strongest selling points

#### Lazy by default

A cursor initializes only when you consume it with `next()`, `hasNext()`, `toArray()`, `forEach()`, or `for await`.

```js picker
const cursor = db.users.find({ active: true });

// No result batch is needed until consumption begins.
const first = await cursor.next();
```

#### Async iterable

RawMongo Cursor works directly with JavaScript’s async iteration protocol.

```js picker
for await (const user of db.users.find({ active: true })) {
  console.log(user.email);
}
```

#### Batch-aware

Control memory pressure and network pacing with `batchSize()`.

```js picker
const cursor = db.logs
  .find({ level: 'error' })
  .batchSize(2_000);
```

#### Native MongoDB query modifiers

Find cursors support the modifiers developers expect:

```js picker
const users = await db.users
  .find({ active: true })
  .project({ password: 0 })
  .sort({ created_at: -1 })
  .skip(100)
  .limit(50)
  .toArray();
```

#### Production controls

Attach comments, time limits, collation, hints, read concern, and read preference.

```js picker
const users = await db.users
  .find({ active: true })
  .hint({ active: 1, created_at: -1 })
  .collation({ locale: 'en', strength: 2 })
  .readConcern('majority')
  .readPref('primaryPreferred')
  .maxTimeMS(2_000)
  .comment('admin-user-search')
  .toArray();
```

#### Lazy BSON materialization

RawMongo Cursor is optimized for high-throughput batch reads. Cursor batches can be received lazily and materialized document-by-document as the cursor is consumed. This keeps hot-path memory usage lower than eagerly converting every document before your application asks for it.

#### Graceful cursor cleanup

When you stop early, close the cursor. RawMongo sends `killCursors` when there is still an open server cursor.

```js picker
const cursor = db.users.find({ active: true }).batchSize(500);

try {
  const first = await cursor.next();
  console.log(first);
} finally {
  await cursor.close();
}
```

---

### Common usage patterns

#### Convert a small result set to an array

```js picker
const recentUsers = await db.users
  .find({ active: true })
  .sort({ created_at: -1 })
  .limit(25)
  .toArray();
```

Use this for small, bounded result sets.

---

#### Stream through a large export

```js picker
const cursor = db.users
  .find({ active: true })
  .project({ name: 1, email: 1, created_at: 1 })
  .sort({ created_at: 1 })
  .batchSize(1_000)
  .comment('daily-active-user-export');

try {
  for await (const user of cursor) {
    await exportUser(user);
  }
} finally {
  await cursor.close();
}
```

Use this for exports, ETL jobs, report generation, and background workers.

---

#### Process documents one at a time

```js picker
const cursor = db.orders.find({ status: 'pending' }).batchSize(250);

let processed = 0;

while (await cursor.hasNext()) {
  const order = await cursor.next();
  await processOrder(order);
  processed++;
}

console.log({ processed });
```

---

#### Transform results with `map()`

```js picker
const emails = await db.users
  .find({ active: true })
  .project({ email: 1 })
  .map((user) => user.email)
  .toArray();
```

`map()` applies a transform as each document is read.

---

#### Use aggregation cursors

```js picker
const summary = await db.orders
  .aggregate([
    { $match: { status: 'paid' } },
    { $group: { _id: '$currency', total: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $sort: { total: -1 } },
  ])
  .allowDiskUse(true)
  .batchSize(500)
  .comment('revenue-summary')
  .toArray();
```

---

### Cursor entry points

RawMongo Cursor is available through every RawMongo access style.

#### mongosh-style

```js picker
const db = Mongo.db('app');
const cursor = db.users.find({ active: true });
```

#### Native-driver-style

```js picker
const users = Mongo.rawDb('app').collection('users');
const cursor = users.find({ active: true });
```

#### Facade-style

```js picker
const cursor = Mongo.collection('users').find({ active: true });
```

---

### FindCursor in one glance

```js picker
const cursor = db.users
  .find({ active: true })
  .project({ password: 0 })
  .sort({ created_at: -1 })
  .skip(50)
  .limit(25)
  .batchSize(500)
  .maxTimeMS(2_000)
  .comment('paginated-active-users');

const users = await cursor.toArray();
```

FindCursor is for document reads from one collection. It supports filtering, projection, sorting, pagination, batch control, read options, and count helpers.

---

### AggregationCursor in one glance

```js picker
const cursor = db.orders
  .aggregate([
    { $match: { status: 'paid' } },
    { $group: { _id: '$user_id', total: { $sum: '$amount' } } },
    { $sort: { total: -1 } },
  ])
  .allowDiskUse(true)
  .batchSize(1_000);

for await (const row of cursor) {
  console.log(row);
}
```

AggregationCursor is for MongoDB aggregation pipelines. It supports async iteration, array conversion, batching, comments, timeouts, read options, and `allowDiskUse()`.

---

### Production guidance

#### Use `toArray()` only for bounded result sets

```js picker
const page = await db.users.find({ active: true }).limit(25).toArray();
```

#### Use async iteration for unbounded or large reads

```js picker
for await (const doc of db.logs.find({}).batchSize(1_000)) {
  await handleLog(doc);
}
```

#### Add `maxTimeMS()` for user-facing queries

```js picker
await db.users
  .find({ email: /example\.com$/ })
  .maxTimeMS(1_000)
  .toArray();
```

#### Add `comment()` for auditability

```js picker
await db.orders
  .find({ status: 'paid' })
  .comment('finance-dashboard-orders')
  .toArray();
```

#### Close cursors when exiting early

```js picker
const cursor = db.jobs.find({ status: 'queued' }).batchSize(100);

try {
  const job = await cursor.next();
  if (!job) return;
  await runJob(job);
} finally {
  await cursor.close();
}
```

---

### Current API note

The current cursor implementation exposes `cursor.isClosed` as a boolean state property. Although the source also declares an `isClosed()` method, the instance property shadows that method in JavaScript. Use `cursor.isClosed` directly until the method/property naming conflict is resolved.

```js picker
if (cursor.isClosed) {
  console.log('Cursor closed');
}
```

Use `cursor.isExhausted()` and `cursor.objsLeftInBatch()` for additional cursor state checks.

---

### Best fit

RawMongo Cursor is best for:

- paginated API reads;
- large exports;
- background jobs;
- ETL pipelines;
- dashboard queries;
- aggregation reports;
- admin tooling;
- real-time support systems that need controlled batch reads;
- migrations from native MongoDB driver cursor workflows.

---

### Next page

Read the full feature reference:

**[RawMongo Cursor Main Features](/docs/1.x/rawmongo/cursor/features)**
