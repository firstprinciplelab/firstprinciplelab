---
title: Performance
description: CHAPTER 17 — Performance, Pooling, Backpressure, and Memory Behavior
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: Performance
tags: [rawmongo, db, database]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`Db` itself is lightweight. Its performance profile is mostly determined by what it creates or delegates to: `MongoClient.executeCommand()`, `ConnectionPool`, `AggregationCursor`, `ChangeStream`, `Collection`, and `Admin`. This chapter documents the performance-relevant behavior that is visible from `Db` usage: local wrapper allocation, command round trips, pooling, cursor batching, lazy BSON materialization, and long-lived resource cleanup.

### **1. Performance Model at a Glance**

`Db` has almost no expensive local work. The important costs are downstream.

| Operation type            | Example                                                                     | Cost source                                   |
| ------------------------- | --------------------------------------------------------------------------- | --------------------------------------------- |
| Local wrapper creation    | `db.collection('users')`, `db.admin()`, `db.aggregate([...])`, `db.watch()` | JS object allocation only                     |
| Immediate command         | `db.command(...)`, `db.stats()`, `db.listIndexes(...)`                      | pool acquire + socket command + server reply  |
| Cursor consumption        | `cursor.next()`, `cursor.toArray()`, `for await...of`                       | initial command + possible `getMore` commands |
| Change stream consumption | `stream.on('change')`, `stream.next()`                                      | long-lived server cursor + repeated reads     |
| Metadata transformation   | `collections()`, `getCollectionNames()`, `indexInformation()`               | one command plus local mapping/reduction      |

#### **1.1 Core rule**

> `Db` is cheap to create.
> Commands, cursor consumption, and change-stream consumption are where real runtime cost appears.

### **2. Local Allocation Costs**

The following `Db` methods do not talk to the server when called:

```js picker
const users = db.collection('users');
const admin = db.admin();
const auditDb = db.getSiblingDB('audit');
const cursor = db.aggregate([{ $currentOp: {} }]);
const stream = db.watch();
```

#### **2.1 Wrapper factories are not cached**

`Db` creates fresh wrappers every time.

| Method                         | Allocation                                          |
| ------------------------------ | --------------------------------------------------- |
| `collection(name, options)`    | `new Collection(this, name, options)`               |
| `admin()`                      | `new Admin(this)`                                   |
| `getSiblingDB(name)`           | `this.client.db(name)`, which returns `new Db(...)` |
| `aggregate(pipeline, options)` | `new AggregationCursor(...)`                        |
| `watch(pipeline, options)`     | `new ChangeStream(...)`                             |

##### **Example**

```js picker
const a = db.collection('users');
const b = db.collection('users');

console.log(a === b); // false
```

##### **Performance guidance**

Do not avoid `db.collection(name)` because of network cost; there is no network cost. Cache wrappers only when object identity or application architecture benefits from it.

### **3. Immediate Command Cost**

Every immediate `Db` command eventually goes through:

```js picker
client.executeCommand(dbName, command, options)
```

That downstream client method:

1. checks that a pool exists
2. acquires a connection from the pool
3. builds a final command with `$db`
4. injects session / transaction fields when `options.session` exists
5. sends the command through the connection
6. releases the connection in `finally`

#### **3.1 Round-trip behavior**

| Method pattern                       | Round trips                                                             |
| ------------------------------------ | ----------------------------------------------------------------------- |
| `db.command({ ping: 1 })`            | 1                                                                       |
| `db.createCollection('x')`           | 1                                                                       |
| `db.getCollectionNames()`            | 1, through `getCollectionInfos()`                                       |
| `db.collections()`                   | 1                                                                       |
| `db.createIndexes('users', specs)`   | 1                                                                       |
| multiple `db.createIndex(...)` calls | 1 per call                                                              |
| `db.aggregate(...)`                  | 0 at creation; 1 on first consumption, then more if `getMore` is needed |
| `db.watch(...)`                      | 0 at creation; starts on event/pull consumption                         |

#### **3.2 Prefer batch helpers when they exist**

##### **Less efficient**

```js picker
await db.createIndex('users', { email: 1 }, { name: 'email_1' });
await db.createIndex('users', { createdAt: -1 }, { name: 'createdAt_-1' });
```

##### **More efficient**

```js picker
await db.createIndexes('users', [
  { key: { email: 1 }, name: 'email_1' },
  { key: { createdAt: -1 }, name: 'createdAt_-1' }
]);
```

`createIndexes()` sends one command for multiple indexes.

> Warning
> `createIndexes()` mutates index specs by adding `name` when missing. Clone reusable spec objects when needed.

### **4. Connection Pool Behavior Visible from `Db`**

`Db` has no pool of its own. All pooling is owned by `MongoClient`.

#### **4.1 Pool sizing defaults**

From the adjacent `MongoClient` and `ConnectionPool` implementation:

| Setting                    | Source                                             | Default                |
| -------------------------- | -------------------------------------------------- | ---------------------- |
| `minPoolSize`              | URI query param, then client option, then fallback | `1`                    |
| `maxPoolSize`              | URI query param, then client option, then fallback | `10`                   |
| minimum enforced pool size | `ConnectionPool` constructor                       | at least `1`           |
| maximum enforced pool size | `ConnectionPool` constructor                       | at least `minPoolSize` |

##### **Example**

```js picker
const client = await new MongoClient(
  'mongodb://127.0.0.1:27017/app?minPoolSize=2&maxPoolSize=20'
).connect();

const db = client.db();
```

#### **4.2 Pool warm-up**

`ConnectionPool.connect()` creates `minPoolSize` connections during client connection.

That means `await client.connect()` includes pool warm-up cost.

#### **4.3 Pool acquisition strategy**

The current pool acquisition strategy is:

1. reuse an idle connection from `available` with LIFO behavior
2. if no idle connection exists and `inUse.size < maxPoolSize`, create a new connection
3. otherwise wait in a simple queue loop

The wait loop checks every `10 ms` and times out after `5000 ms`.

##### **Visible timeout**

```text
Connection pool wait queue timeout
```

#### **4.4 What this means for `Db` workloads**

`Db` does not throttle commands. If application code starts too many concurrent commands, the pool can become the bottleneck.

##### **Potentially high-pressure pattern**

```js picker
await Promise.all(
  names.map(name => db.collection(name).findOne({}))
);
```

This can issue many concurrent command paths through the same client pool.

##### **Safer bounded-concurrency pattern**

```js picker
async function mapWithLimit(items, limit, fn) {
  const results = [];
  const executing = new Set();

  for (const item of items) {
    const promise = Promise.resolve().then(() => fn(item));
    results.push(promise);
    executing.add(promise);

    promise.finally(() => executing.delete(promise));

    if (executing.size >= limit) {
      await Promise.race(executing);
    }
  }

  return Promise.all(results);
}

const docs = await mapWithLimit(names, 5, async (name) => {
  return db.collection(name).findOne({});
});
```

> Note
> Concurrency limiting is application-level. `Db` does not provide a built-in queue.

### **5. Socket and Backpressure Behavior Below `Db`**

The connection layer includes several performance and safety mechanisms. They are not configured through `Db`, but they affect `Db` operations.

#### **5.1 Socket options**

Each connection sets:

| Socket setting    | Value                                 |
| ----------------- | ------------------------------------- |
| keep-alive        | enabled with `30000` ms initial delay |
| Nagle’s algorithm | disabled with `setNoDelay(true)`      |

This favors lower-latency command traffic.

#### **5.2 Inbound buffering and pause/resume**

The connection tracks inbound chunks without concatenating every packet into one large buffer.

| Setting                               | Default                                                            |
| ------------------------------------- | ------------------------------------------------------------------ |
| inbound high-water mark               | `16 * 1024 * 1024` bytes                                           |
| inbound low-water mark                | `8 * 1024 * 1024` bytes                                            |
| max messages processed per drain tick | `256`                                                              |
| fallback max message size             | `64 * 1024 * 1024` bytes, updated from server hello when available |

When buffered inbound data reaches the high-water mark, the socket is paused. It resumes after buffered data falls to the low-water mark.

#### **5.3 Practical meaning for `Db` users**

These mechanisms help protect process memory and event-loop fairness under large replies, but they do not replace good application-level choices:

* prefer cursor iteration over `toArray()` for large result sets
* use appropriate `batchSize`
* close cursors and streams
* avoid unbounded concurrent commands

### **6. Cursor Memory Behavior**

`db.aggregate()` returns an `AggregationCursor`. The cursor is lazy and uses batch-based consumption.

#### **6.1 Lazy execution**

```js picker
const cursor = db.aggregate([{ $currentOp: {} }]);

// No server command yet.

const first = await cursor.next(); // first execution point
```

#### **6.2 Lazy BSON document materialization**

Cursor execution passes:

```js picker
lazyDocuments: true
```

into `client.executeCommand()`.

That means cursor batches can contain raw BSON buffers or iovec-style views. Individual documents are deserialized inside `cursor.next()` only when they are actually consumed.

##### **Why this matters**

| Pattern                           | Memory behavior                                 |
| --------------------------------- | ----------------------------------------------- |
| `await cursor.next()`             | deserializes one document                       |
| `for await (const doc of cursor)` | incremental consumption                         |
| `await cursor.toArray()`          | eventually materializes all remaining documents |
| early break from iteration        | avoids deserializing later documents            |

##### **Streaming-friendly pattern**

```js picker
const cursor = db.aggregate([{ $currentOp: {} }]).batchSize(50);

try {
  for await (const doc of cursor) {
    console.log(doc);

    if (shouldStop(doc)) {
      break;
    }
  }
} finally {
  await cursor.close();
}
```

#### **6.3 Batch cleanup inside `next()`**

After a cursor batch is fully consumed, the cursor sets:

```js picker
this.batch = [];
this._batchIndex = 0;
```

This helps release references to consumed batch data.

#### **6.4 I/O vector coalescing**

When a BSON document straddles multiple inbound chunks, the cursor can coalesce it at deserialize time.

The current cursor uses:

| Behavior                      | Detail                                          |
| ----------------------------- | ----------------------------------------------- |
| small/medium iovec coalescing | uses a reusable slab when possible              |
| default slab size             | `64 * 1024` bytes                               |
| large iovec threshold         | over `256 * 1024` bytes gets a dedicated buffer |
| coalescing timing             | only when the document is actually deserialized |

This is internal cursor machinery, but it explains why cursor-based consumption is more memory-conscious than eager reply materialization.

### **7. `toArray()` vs Async Iteration**

`toArray()` is convenient, but it is the highest-memory cursor consumption pattern.

#### **7.1 `toArray()` materializes all remaining results**

```js picker
const docs = await db.aggregate([{ $currentOp: {} }]).toArray();
```

Use it when the full result set is expected to be small enough to fit comfortably in memory.

#### **7.2 Async iteration is safer for large results**

```js picker
const cursor = db.aggregate([{ $currentOp: {} }]);

for await (const doc of cursor) {
  console.log(doc);
}
```

This consumes documents incrementally.

#### **7.3 `forEach()` is also sequential**

The cursor’s `forEach(fn)` implementation awaits each callback.

```js picker
await cursor.forEach(async (doc) => {
  await processDoc(doc);
});
```

This is safer than launching unbounded work inside an array map, but total runtime depends on callback latency.

#### **7.4 `map()` is a transform, not a parallel map**

```js picker
const cursor = db
  .aggregate([{ $currentOp: {} }])
  .map(doc => doc.opid);
```

`map(fn)` stores one transform and returns the same cursor. It does not run work immediately and does not create parallelism.

> Warning
> `itcount()` calls `next()` repeatedly and increments while the returned value is truthy. If a `map()` transform returns a falsy value such as `0`, `false`, or `null`, `itcount()` can stop earlier than expected.

### **8. Batch Size Behavior**

For database-scoped aggregation, `Db` forces cursor construction through:

```js picker
new AggregationCursor(client, `${dbName}.1`, pipeline, { ...options, aggregate: 1 })
```

The cursor later builds:

```js picker
{
  aggregate: 1,
  pipeline,
  cursor: { batchSize: options.batchSize || 1000 },
  ...cmdOptions
}
```

#### **8.1 Default batch size**

If no batch size is set, the cursor command uses:

```js picker
1000
```

for `cursor.batchSize`.

#### **8.2 Setting batch size before execution**

```js picker
const cursor = db
  .aggregate([{ $currentOp: {} }])
  .batchSize(100);

for await (const doc of cursor) {
  console.log(doc);
}
```

Set modifiers before the first consumption whenever possible.

#### **8.3 `getMore` also uses `batchSize`**

Follow-up `getMore` commands use:

```js picker
batchSize: this.options.batchSize || 1000
```

So changing `batchSize()` after initialization can affect later `getMore` requests, even though other initial-command options may already be locked in.

#### **8.4 Tradeoff**

| Batch size choice | Tradeoff                                         |
| ----------------- | ------------------------------------------------ |
| smaller batch     | lower peak batch memory, more `getMore` commands |
| larger batch      | fewer round trips, higher peak local memory      |
| default `1000`    | current RawMongo cursor fallback                 |

### **9. Change Stream Performance and Resource Behavior**

`db.watch()` is lazy at creation but long-lived after consumption starts.

#### **9.1 Start triggers**

| Action                               | Starts server work? |
| ------------------------------------ | ------------------- |
| `const stream = db.watch()`          | No                  |
| `stream.on('change', handler)`       | Yes                 |
| `await stream.next()`                | Yes                 |
| `for await (const change of stream)` | Yes                 |

#### **9.2 Database-wide scope can increase event volume**

`db.watch()` observes the database scope, not a single collection.

When only one collection matters, prefer:

```js picker
const stream = db.collection('users').watch();
```

instead of:

```js picker
const stream = db.watch([
  { $match: { 'ns.coll': 'users' } }
]);
```

The collection-scoped watch communicates the narrower intent earlier in the API.

#### **9.3 Always close long-lived streams**

```js picker
const stream = db.watch();

try {
  for await (const change of stream) {
    console.log(change);
  }
} finally {
  await stream.close();
}
```

A change stream owns an underlying cursor after initialization. `Db` does not clean it up for you.

### **10. Metadata Performance**

Metadata helpers are easy to overuse because they are simple.

#### **10.1 Avoid duplicate metadata calls**

##### **Less efficient**

```js picker
const names = await db.getCollectionNames();
const infos = await db.getCollectionInfos();
```

This performs two `listCollections` commands.

##### **More efficient**

```js picker
const infos = await db.getCollectionInfos();
const names = infos.map(info => info.name);
```

#### **10.2 Choose the narrowest return shape you need**

| Need                | Method                 | Notes                    |
| ------------------- | ---------------------- | ------------------------ |
| collection wrappers | `collections()`        | discards metadata        |
| raw metadata        | `getCollectionInfos()` | returns raw `firstBatch` |
| names only          | `getCollectionNames()` | maps raw info to names   |

#### **10.3 Index metadata limitations**

`listIndexes()` returns:

```js picker
res.cursor?.firstBatch || []
```

It does not iterate additional batches. `indexInformation()` inherits that limitation and then discards metadata except `name` and `key`.

Use these helpers for ordinary cases. Use a lower-level command/cursor flow if complete multi-batch index listing is required.

### **11. Command Payload Size and Materialization**

Immediate command methods do not request lazy cursor materialization.

That means for non-cursor command paths, the connection layer materializes cursor batches eagerly before resolving the promise.

#### **11.1 Immediate helper implication**

Methods like these return already-materialized JS objects:

```js picker
await db.getCollectionInfos();
await db.listIndexes('users');
await db.command({ listCollections: 1 });
```

#### **11.2 Cursor implication**

Methods like this defer document materialization:

```js picker
const cursor = db.aggregate([{ $currentOp: {} }]);
```

The difference matters for large results.

> Tip
> If the result can be large, prefer a cursor-based API when one exists. If the helper only returns `firstBatch`, know that it is both limited and eager.

### **12. Cleanup and Resource Ownership**

`Db` has no `close()` method because it owns no sockets or cursors directly.

#### **12.1 Cleanup responsibility table**

| Object              | Created by                       | Cleanup method         |
| ------------------- | -------------------------------- | ---------------------- |
| `MongoClient`       | `new MongoClient(...).connect()` | `await client.close()` |
| `AggregationCursor` | `db.aggregate()`                 | `await cursor.close()` |
| `ChangeStream`      | `db.watch()`                     | `await stream.close()` |
| `Collection`        | `db.collection()`                | none                   |
| `Admin`             | `db.admin()`                     | none                   |
| `Db`                | `client.db()` / `getSiblingDB()` | none                   |

#### **12.2 Cursor close behavior**

`AbstractCursor.close()`:

1. marks the cursor closed
2. sends `killCursors` when it has a non-zero cursor id
3. ignores errors from the cleanup command

This makes `close()` safe to call in `finally`, but a silent close does not prove the server accepted `killCursors`.

#### **12.3 Recommended shutdown order**

```js picker
await stream.close();
await cursor.close();
await client.close();
```

Close long-lived execution objects before closing the client.

### **13. Optimization Recipes**

#### **13.1 Cache the client, not the `Db`, when possible**

```js picker
const client = await new MongoClient(uri).connect();

export function appDb() {
  return client.db('app');
}
```

`Db` is cheap, and the client owns the expensive pool.

#### **13.2 Create several indexes in one command**

```js picker
await db.createIndexes('events', [
  { key: { type: 1 }, name: 'type_1' },
  { key: { createdAt: -1 }, name: 'createdAt_-1' }
]);
```

#### **13.3 Use async iteration for large aggregation results**

```js picker
const cursor = db.aggregate(pipeline).batchSize(100);

try {
  for await (const doc of cursor) {
    await handleDoc(doc);
  }
} finally {
  await cursor.close();
}
```

#### **13.4 Derive names from existing metadata**

```js picker
const infos = await db.getCollectionInfos({}, { nameOnly: true });
const names = infos.map(info => info.name);
```

Avoid calling `getCollectionNames()` separately when you already have `infos`.

#### **13.5 Limit application concurrency around command-heavy loops**

```js picker
const collections = await db.getCollectionNames();

const results = await mapWithLimit(collections, 5, async (name) => {
  return db.collection(name).findOne({});
});
```

Tune the limit relative to `maxPoolSize` and workload latency.

#### **13.6 Prefer collection-scoped watch when possible**

```js picker
const stream = db.collection('orders').watch();
```

Use `db.watch()` only when database-wide visibility is required.

### **14. Performance Troubleshooting Matrix**

| Symptom                                      | Likely cause                                | How to confirm                                                                     | Fix                                                 |
| -------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------- |
| `Connection pool wait queue timeout`         | Too many concurrent operations for the pool | Check command concurrency and `maxPoolSize`                                        | Increase pool size or limit application concurrency |
| High memory use during aggregation           | `toArray()` materialized all results        | Replace `toArray()` with `for await...of` and observe memory                       | Stream results and set `batchSize()`                |
| Metadata calls feel expensive                | Multiple `listCollections` commands         | Count calls to `getCollectionInfos()`, `getCollectionNames()`, and `collections()` | Fetch once and derive needed shapes locally         |
| Index creation is slow across many indexes   | Many `createIndex()` calls                  | Log number of index commands                                                       | Use one `createIndexes()` call                      |
| Watch receives too many events               | Database-wide `db.watch()` is too broad     | Compare with collection-specific requirements                                      | Use `collection.watch()` or a validated `$match`    |
| Batch memory spikes                          | Batch size too large for result documents   | Check cursor `batchSize` and document sizes                                        | Lower `batchSize()`                                 |
| Too many round trips during cursor reads     | Batch size too small                        | Count `getMore` frequency                                                          | Increase `batchSize()` carefully                    |
| App keeps resources open after shutdown path | Cursors/streams not explicitly closed       | Track calls to `close()`                                                           | Close streams and cursors before `client.close()`   |
| `listIndexes()` misses data in unusual cases | Helper only returns `firstBatch`            | Compare expected full cursor behavior                                              | Use a lower-level cursor-aware path                 |

### **15. Confirmed Implementation Notes**

| Behavior                                                                                    | Status      | Why it matters                                                |
| ------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------- |
| `Db` wrapper creation is local and does not perform network I/O                             | ✅ Confirmed | `Db`, `Collection`, and `Admin` wrappers are cheap            |
| `MongoClient.executeCommand()` acquires and releases one pooled connection per command      | ✅ Confirmed | Immediate `Db` methods are round-trip and pool-bound          |
| Pool defaults are `minPoolSize = 1` and `maxPoolSize = 10` unless URI/options override them | ✅ Confirmed | Pool tuning happens at the client layer                       |
| The pool uses LIFO reuse for idle connections                                               | ✅ Confirmed | Hot idle connections are reused first                         |
| Pool wait queue checks every `10 ms` and times out after `5000 ms`                          | ✅ Confirmed | Explains `Connection pool wait queue timeout`                 |
| The connection layer uses inbound high/low water marks of `16 MiB` and `8 MiB` by default   | ✅ Confirmed | Protects against unbounded inbound buffering                  |
| Cursor execution passes `lazyDocuments: true`                                               | ✅ Confirmed | Cursor documents are deserialized lazily                      |
| Non-cursor command paths eagerly materialize cursor batches in the connection layer         | ✅ Confirmed | Immediate metadata helpers can allocate full returned batches |
| Cursor `next()` clears consumed batches to help release references                          | ✅ Confirmed | Streaming iteration is memory-friendlier than `toArray()`     |
| Default cursor batch size is `1000` when no batch size is provided                          | ✅ Confirmed | Affects initial aggregate and `getMore` behavior              |
| `db.watch()` is database-scoped and lazy until evented or pull-based consumption starts     | ✅ Confirmed | Avoid broad watches when collection scope is enough           |
| `Db` has no cleanup method; cleanup belongs to client, cursors, and streams                 | ✅ Confirmed | Use explicit shutdown ordering                                |

