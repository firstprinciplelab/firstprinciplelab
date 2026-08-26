---
title: Performance Characteristics
description: CHAPTER 6 — Performance Characteristics & Optimization Guidance
section: rawmongo-collection
docPath: rawmongo-collection
category: Performance Characteristics
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`Collection` is a thin driver-facing layer. Most of its runtime cost comes from three places: command count, result materialization, and cursor lifecycle. Creating a `Collection`, `FindCursor`, `AggregationCursor`, `ChangeStream`, or `QueryBuilder` is local object construction; the expensive work begins when a method actually executes a command or when a cursor is consumed. `Db.collection(name)` returns a new `Collection`; `Collection.find()` returns a `FindCursor`; `aggregate()` returns an `AggregationCursor`; `watch()` returns a `ChangeStream`; and `table()` / `query()` return a `QueryBuilder`. By contrast, helpers such as `countDocuments()`, `insertMany()`, `_update()`-backed writes, and `findOneAndUpdate()` execute commands when awaited. 

### **1. Performance Model**

#### **1.1 Cheap handles vs expensive work**

| Operation                               | Immediate network I/O? | Practical cost model                              | Notes                           |
| --------------------------------------- | ---------------------- | ------------------------------------------------- | ------------------------------- |
| `db.collection("users")`                | No                     | O(1) local object creation                        | returns `new Collection(...)`   |
| `collection.find(filter)`               | No                     | O(1) local cursor allocation                      | command is deferred             |
| `collection.aggregate(pipeline)`        | No                     | O(1) local cursor allocation                      | command is deferred             |
| `collection.watch(...)`                 | No                     | O(1) wrapper allocation                           | stream starts later             |
| `collection.table()` / `query()`        | No                     | O(1) builder allocation                           | no cache engine by default      |
| `cursor.next()` / `hasNext()` first use | Yes                    | first command + first batch                       | lazy initialization             |
| `cursor.toArray()`                      | Yes                    | O(n) time and O(n) memory                         | materializes all remaining docs |
| `insertMany(docs)`                      | Yes                    | O(n) preprocessing + one command                  | assigns missing `_id` values    |
| `bulkWrite(ops)`                        | Yes                    | O(n) helper dispatches, potentially many commands | not a single server bulk        |
| `builder.paginate()`                    | Yes                    | two collection operations                         | count + `find(...).toArray()`   |

The core optimization rule is simple: **prefer streaming cursors over eager arrays, and prefer fewer commands over more commands**. The code paths in `Collection`, `cursor.js`, `builder.js`, and `mongo_client.js` make that tradeoff very explicit. 

> **Tip**
> Treat `Collection` as a lightweight namespace handle. Performance tuning usually happens one layer down, in cursor options and command shape, not in collection creation itself. 

---

### **2. Read-Path Performance**

#### **2.1 Lazy execution is the default**

`find()` and `aggregate()` do not execute immediately. The returned cursor initializes only when methods such as `next()`, `hasNext()`, `toArray()`, `forEach()`, or async iteration are used. Inside `_initialize()`, the cursor builds the command, passes execution options with `lazyDocuments: true`, and stores the first batch. Later batches are fetched by `_getMore()`. 

That lazy design changes where errors and latency appear:

* `collection.find({...})` is cheap.
* `await cursor.next()` is where the first command is actually paid for.
* `await cursor.toArray()` pays for the whole result set.

#### **2.2 Per-document BSON decode is also lazy**

`AbstractCursor.next()` reads a document from the in-memory batch, and only then deserializes it if the batch entry is a `Buffer` or an iovec-style structure. The code also clears the batch array once the batch has been fully consumed to help garbage collection. `_coalesceIovec()` uses a reusable slab for smaller payloads and allocates a dedicated buffer for larger ones. 

That gives RawMongo an important fast path:

* network batches can stay in a lighter representation until consumption
* documents are decoded one at a time
* fully consumed batches are dropped early

> **Note**
> This means `for await...of` can be substantially more memory-friendly than `toArray()` for large result sets, because decoding and retention happen incrementally instead of all at once. The code proves the incremental decode path; it does not promise any specific benchmark. 

#### **2.3 Batch size behavior**

There are two batch-size defaults visible in code:

* `getMore` uses `this.options.batchSize || 1000`
* `AggregationCursor._buildAggCommand()` emits `cursor: { batchSize: cmdOptions.batchSize || 1000 }`

`FindCursor._buildFindCommand()` does **not** create its own default batch size; it only spreads explicit command options. So for `find()`, the first command only carries `batchSize` if you set it yourself, while later `getMore` calls still fall back to `1000`. 

##### **Recommended pattern**

```js picker
const cursor = db
  .collection("users")
  .find({ active: true })
  .batchSize(200);

for await (const doc of cursor) {
  // process incrementally
}
```

This keeps the first `find` command and later `getMore` calls aligned around the same explicit batch size. 

#### **2.4 `toArray()` vs streaming**

`toArray()` is implemented by iterating the cursor and pushing every document into an array. `forEach()` iterates without building a result array. `map(fn)` stores a transform function and applies it inside `next()`, which can avoid an additional full-array pass if you otherwise planned to do `await cursor.toArray()` followed by `array.map(...)`. 

> **Warning**
> `toArray()` is the highest-memory read path in this module family because it retains every remaining document at once. Use it only for bounded result sets. 

---

### **3. Write-Path Performance**

#### **3.1 Inserts**

`insertOne()` delegates to `insertMany([doc], options)`. `insertMany()` maps over every input document, assigns a fresh `ObjectId` when `_id` is missing, builds the `insert` command, executes it once, and then constructs an `insertedIds` object keyed by input index. That means the local cost grows with the input array size even before the network round trip begins. 

#### **3.2 Updates and deletes**

`updateOne()`, `updateMany()`, and `replaceOne()` all route through `_update()`, which constructs one `update` command per call. `deleteOne()`, `deleteMany()`, and `remove()` do the same through `_delete()`. These are straightforward single-command helpers, so their performance mostly tracks the number of method calls you make, not any internal batching. 

#### **3.3 Atomic helpers can reduce command count**

`findOneAndUpdate()` and `findOneAndDelete()` issue one `findAndModify`-style command and return either `res.value` or the raw result when `includeResultMetadata` is set. If your workflow would otherwise be “read a document, then write, then maybe read again,” these helpers can reduce that to a single command when the atomic semantics fit your use case. 

##### **Example**

```js picker
const doc = await db.collection("users").findOneAndUpdate(
  { email: "ada@example.com" },
  { $set: { role: "admin" } },
  { returnDocument: "after" }
);
```

This is often cheaper than a separate `findOne()` followed by `updateOne()` followed by another `findOne()`. The code guarantees one collection command here; it does not add a second implicit fetch. 

#### **3.4 `bulkWrite()` is not a true wire-level bulk executor**

This is the single most important write-performance caveat in `Collection`.

`bulkWrite()` loops through the operations array in JavaScript and dispatches each entry to `insertOne()`, `updateOne()`, `updateMany()`, `deleteOne()`, `deleteMany()`, or `replaceOne()`. In other words, it is a sequential compatibility adapter, not a single server-side bulk command path. The legacy bulk builder eventually funnels into the same `collection.bulkWrite(...)` implementation for non-empty queues, so it inherits the same performance profile. 

> **Warning**
> Do not choose `bulkWrite()` here because you expect one wire command. Choose it because you want one API entry point for mixed operations and you accept per-operation dispatch. 

---

### **4. Materialization & Memory Hot Spots**

Several convenience methods are intentionally easy to use, but they allocate full arrays.

#### **4.1 Collection helpers that always materialize arrays**

| Helper                  | Why it materializes                                        |
| ----------------------- | ---------------------------------------------------------- |
| `findAllBy()`           | calls `.toArray()`                                         |
| `pluck()`               | calls `.toArray()` after projection                        |
| `random()`              | calls `aggregate(...).toArray()`                           |
| `latest()` / `oldest()` | call `find().sort().limit().toArray()`                     |
| `listSearchIndexes()`   | calls `aggregate([{ $listSearchIndexes: ... }]).toArray()` |
| `latencyStats()`        | calls `aggregate([{ $collStats: ... }]).toArray()`         |

These are all perfectly valid for small or bounded result sets, but they are not streaming APIs. 

#### **4.2 Small helper calls can still multiply command count**

`dataSize()`, `storageSize()`, `totalIndexSize()`, and `totalSize()` each call `stats()` separately. There is no memoization or shared `collStats` reuse at the `Collection` layer. If you need multiple metrics in the same code path, one explicit `stats()` call is cheaper than calling several size helpers one after another. 

##### **Better pattern**

```js picker
const stats = await users.stats();

const summary = {
  dataSize: stats.size || 0,
  storageSize: stats.storageSize || 0,
  totalIndexSize: stats.totalIndexSize || 0,
  totalSize: (stats.storageSize || 0) + (stats.totalIndexSize || 0)
};
```

That reproduces the helper logic with one command instead of several. 

#### **4.3 `exists()` avoids document payloads**

`exists(filter)` uses `countDocuments(filter, { limit: 1 })` and returns a boolean. If you only need presence/absence, that avoids reading and retaining a whole document object. 

#### **4.4 `listIndexes()` is lighter, but only first-batch aware**

`Db.listIndexes()` returns `res.cursor?.firstBatch || []`. That keeps the helper lightweight, but it also means the method does not walk subsequent batches for unusually large index sets. From a performance perspective, that bounds client work; from a completeness perspective, it can under-return. 

---

### **5. QueryBuilder Performance Through `Collection.table()`**

`Collection.table()` and `query()` return `new QueryBuilder(this)`. The builder constructor defaults `modelClass` to `null`, `cacheEngine` to `null`, and `_cacheTTL` to `0`. So the builder path created from a plain `Collection` starts with **no hydration** and **no caching** unless another layer injects those features. 

#### **5.1 Builder read modes**

`QueryBuilder.get()` has three clear phases:

1. build the actual collection query
2. optionally intercept with cache only when `_cacheTTL > 0` and `cacheEngine` exists
3. optionally hydrate models when `modelClass` exists

If no cache engine is present, `get()` immediately executes either `collection.aggregate(pipeline).toArray()` or `collection.find(filter, options).toArray()`. 

#### **5.2 Pagination always costs two operations**

`paginate(perPage, page)` performs:

1. `collection.countDocuments(this._filter)`
2. `collection.find(this._filter, { ...this._options, skip, limit }).toArray()`

That is a fixed two-query pattern in this implementation, before any optional model hydration. 

#### **5.3 Streaming builder methods**

The builder gives you two lower-memory alternatives:

* `chunk(count, callback)` streams through a cursor and yields arrays of bounded size
* `lazy()` yields one document at a time through async iteration

For forward-only large scans, `chunkById(count, callback)` is especially useful because it orders by `_id`, sets a limit, and advances with `where("_id", ">", lastId)` rather than building a growing skip offset. 

##### **Example**

```js picker
await db
  .collection("users")
  .table()
  .where("active", true)
  .chunkById(500, async (rows) => {
    for (const row of rows) {
      // process row
    }
  });
```

This pattern is centered on bounded windows instead of one large materialized array. 

> **Tip**
> For long-running passes over large filtered sets, `chunkById()` is the builder-side pattern that most clearly avoids repeated `skip`-based paging in this codebase. 

#### **5.4 Random ordering is aggregation-backed**

`inRandomOrder()` switches the builder into aggregation mode and appends `$sample` with `size: this._options.limit || 100`. That is convenient, but it is not a lightweight sort modifier; it is an aggregation rewrite. 

---

### **6. Connection Pool, I/O Lifecycle & Change Streams**

#### **6.1 Every command goes through the pool**

`MongoClient.executeCommand()`:

* throws if the client is not connected
* acquires a connection from the pool
* adds `$db`
* injects `lsid` and transaction metadata when `options.session` is present
* sends the command
* releases the connection in `finally`

That means `Collection` itself does not pin a dedicated connection or maintain long-lived transport state between operations. 

#### **6.2 Cursor ownership matters**

Cursors initialize lazily, fetch more batches with `getMore`, and issue `killCursors` in `close()` when there is a live cursor id. `Collection.findOne()` is the notable convenience exception: it creates a cursor, reads one result, closes it, and returns. Direct `find()` / `aggregate()` callers own cursor cleanup themselves. 

#### **6.3 Change streams are cheap to create, but easy to auto-start**

`Collection.watch()` just returns a `ChangeStream`. The stream constructor does not fetch immediately, but adding a `"change"` listener triggers `_initCursor().then(() => this._streamEvents())`. Iterator consumption does the same kind of lazy startup through `next()` / `hasNext()`. While changes arrive, `resumeToken` is updated from each change document’s `_id`. `close()` closes the underlying cursor and emits `"close"`. 

> **Warning**
> `stream.on("change", ...)` is not a passive subscription in this implementation. It is the trigger that starts the evented consumption loop when no cursor exists yet. 

---

### **7. Recommended High-Throughput Patterns**

#### **7.1 Pattern table**

| Goal                           | Prefer                                               | Why                                                      |
| ------------------------------ | ---------------------------------------------------- | -------------------------------------------------------- |
| Large sequential scan          | `find(...).batchSize(n)` + `for await...of`          | lazy init, lazy BSON decode, bounded memory              |
| Filtered batched processing    | `table().where(...).chunk(...)`                      | bounded arrays, early stop support                       |
| Very large forward-only pass   | `table().where(...).chunkById(...)`                  | `_id` windowing instead of one giant materialization     |
| Need one updated document back | `findOneAndUpdate(..., { returnDocument: "after" })` | one command instead of read/write/read                   |
| Need multiple size metrics     | one `stats()` call                                   | avoids repeated `collStats` calls                        |
| Need only presence/absence     | `exists(filter)`                                     | boolean result without fetching a document               |
| Need random small sample       | `random(size)` or builder `inRandomOrder()`          | aggregation-backed convenience for small bounded samples |

#### **7.2 Streaming scan example**

```js picker
const cursor = db
  .collection("users")
  .find({ active: true })
  .batchSize(250)
  .comment("scan:active-users");

for await (const doc of cursor) {
  // process doc
}
```

This keeps reads incremental and avoids retaining the whole result set in one array. 

#### **7.3 Reuse one `stats()` result**

```js picker
const stats = await db.collection("users").stats({ scale: 1024 });

console.log({
  sizeKB: stats.size || 0,
  storageKB: stats.storageSize || 0,
  totalIndexKB: stats.totalIndexSize || 0
});
```

That is the lowest-command way to inspect several collection-size metrics at once. 

---

### **8. Avoid This on Hot Paths**

| Pattern                                                      | Why it is expensive here                               | Better alternative                                      |
| ------------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------- |
| `find(...).toArray()` on unbounded sets                      | full materialization of all remaining docs             | async iteration or builder `chunk()`                    |
| `findAllBy()` for huge matches                               | hard-coded `.toArray()`                                | `find({ ... })` and stream manually                     |
| `bulkWrite()` for “one fast bulk command”                    | sequential helper loop, potentially many commands      | explicit batching with full awareness of per-op cost    |
| repeated `dataSize()` / `storageSize()` / `totalIndexSize()` | each helper calls `stats()`                            | one `stats()` call                                      |
| event-listener change streams for short one-off work         | first `"change"` listener auto-starts streaming loop   | iterator/`next()` if you want tighter lifecycle control |
| deep pagination as a scan strategy                           | `paginate()` always does count + `find(...).toArray()` | `chunk()` or `chunkById()` for traversal                |

These are not theoretical concerns; they fall straight out of the code paths shown in `collection.js`, `cursor.js`, `builder.js`, and `change_stream.js`. 

---

### **9. Summary**

`Collection` is fast when you use it as a thin namespace handle and let cursors stream work incrementally. Its strongest performance traits are lazy cursor execution, per-document lazy BSON decode, batch-array cleanup after consumption, and easy access to chunked iteration through both raw cursors and the `QueryBuilder`. Its biggest performance traps are eager array materialization (`toArray()` and helper methods built on it), repeated command helpers that could be collapsed into one command, and the sequential implementation of `bulkWrite()`. In practical terms, the safest optimization strategy is: create handles freely, stream whenever result sets may grow, choose atomic one-command helpers when semantics fit, and treat `bulkWrite()` as convenience rather than a low-level bulk-performance primitive. 
