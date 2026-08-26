---
title: Mutation Matrix
description: CHAPTER 14 — Side Effects, Resource Ownership & Mutation Matrix
section: rawmongo-collection
docPath: rawmongo-collection
category:  Mutation Matrix
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is the fastest way to answer three operational questions about `Collection`: what allocates wrappers but does not talk to MongoDB yet, what mutates caller-owned data or shared state, and who owns cleanup after a method returns. `Collection` is a lightweight namespace handle that stores `db`, `collectionName`, and `options`, forwards `execute()` into the client, and then branches into cursor, stream, builder, direct-command, and compatibility paths depending on the method family.

### **1. The Core Rule**

`Collection` itself owns **collection context**, not transport lifetime. The expensive or stateful work usually moves immediately into one of four adjacent objects:

* `MongoClient` for command execution
* `FindCursor` / `AggregationCursor` for lazy reads
* `ChangeStream` for watch behavior
* `QueryBuilder` for fluent composition

That is why the same class can feel both tiny and wide at the same time: the handle is small, but it is the hub that allocates almost every other collection-scoped object in the stack.

---

### **2. Zero-I/O Surfaces vs Immediate-I/O Surfaces**

#### **2.1 Surfaces that only allocate or forward context**

| Surface                                                     | What you get back   | Immediate MongoDB I/O? | Cleanup owner            |
| ----------------------------------------------------------- | ------------------- | ---------------------- | ------------------------ |
| `db.collection(name)`                                       | `Collection`        | No                     | none                     |
| `find()`                                                    | `FindCursor`        | No                     | caller                   |
| `aggregate()`                                               | `AggregationCursor` | No                     | caller                   |
| `watch()`                                                   | `ChangeStream`      | No                     | caller                   |
| `table()` / `query()`                                       | `QueryBuilder`      | No                     | none                     |
| `initializeOrderedBulkOp()` / `initializeUnorderedBulkOp()` | `LegacyBulkBuilder` | No                     | caller until `execute()` |
| `execute(command, options)`                                 | raw command result  | Yes                    | n/a                      |

`Db.collection()` constructs `new Collection(this, name, options)`. `Collection.find()` and `aggregate()` allocate cursor objects, `watch()` allocates a `ChangeStream`, `table()` creates `new QueryBuilder(this)`, and the legacy bulk initializers allocate a `LegacyBulkBuilder`. Only `execute()` is an immediate pass-through command surface in this group.

#### **2.2 Surfaces that execute immediately**

| Family                                                              | Immediate I/O? | Mutates caller input?              | Main side effect                                            |
| ------------------------------------------------------------------- | -------------- | ---------------------------------- | ----------------------------------------------------------- |
| `findOne()`                                                         | Yes            | No                                 | creates a temporary cursor and closes it on the normal path |
| `insertOne()` / `insertMany()`                                      | Yes            | Yes                                | assigns missing `_id` values onto the original docs         |
| `bulkWrite()`                                                       | Yes            | Indirectly, through nested inserts | loops through operations sequentially                       |
| `updateOne()` / `updateMany()` / `replaceOne()`                     | Yes            | No                                 | normalize write counts through `_update()`                  |
| `deleteOne()` / `deleteMany()` / `remove()`                         | Yes            | No                                 | normalize delete counts through `_delete()`                 |
| `findOneAndUpdate()` / `findOneAndReplace()` / `findOneAndDelete()` | Yes            | No                                 | direct `findAndModify` command path                         |
| `pluck()` / `random()` / `latest()` / `oldest()`                    | Yes            | No                                 | materialize arrays                                          |
| `chunk()`                                                           | Yes            | No                                 | accumulates in-memory batches and may close early           |

This split is visible directly in the file. `findOne()` allocates a cursor, calls `next()`, and then closes it before returning. `insertMany()` assigns `_id` into any document whose `_id` is missing, and `insertOne()` inherits that behavior because it delegates to `insertMany([doc], options)`. `bulkWrite()` iterates over the operations array and dispatches one helper at a time. The update and delete families collapse into `_update()` and `_delete()`, while the convenience helpers at the bottom of the file often end in `.toArray()` or a callback-driven batch loop.

> **Warning**
> `bulkWrite()` is a convenience dispatcher, not one server-side bulk command. Its state changes are the sum of many helper calls, not one atomic bulk engine.

---

### **3. Input Mutation Matrix**

#### **3.1 Caller-owned objects that can be mutated**

| Method                                                | Mutation                                             | Why it happens                                            |
| ----------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------- |
| `insertMany(docs)`                                    | missing `_id` is assigned directly on each input doc | the method prepares documents in place before executing   |
| `insertOne(doc)`                                      | same as `insertMany()`                               | it delegates to `insertMany([doc], options)`              |
| `Db.createIndexes()` via `Collection.createIndexes()` | unnamed specs get `spec.name = ...`                  | the DB helper generates names in place                    |
| `LegacyBulkFind.upsert/hint/collation/arrayFilters`   | mutates `this.options` on the compatibility helper   | the fluent builder stores modifiers before queuing the op |

`insertMany()` is the most visible mutation point in the main public API. It walks the original array and assigns `new ObjectId()` when `_id` is missing. Index creation has a second, less obvious mutation point: `Collection.createIndexes()` delegates to `Db.createIndexes()`, and that DB helper fills in `spec.name` directly on unnamed index spec objects. Inside the legacy bulk compatibility layer, `LegacyBulkFind` accumulates modifiers on its own `options` object before `_addOp()` copies them into the queued operation payload.

#### **3.2 Surfaces that do not mutate caller input but do build transient state**

`bulkWrite()` builds a transient `results` accumulator, increments counters, and records `insertedIds` / `upsertedIds` keyed by operation index. `_update()` and `_delete()` normalize raw replies into compact result objects. `chunk()` accumulates batch arrays in memory, and `ChangeStream` advances `resumeToken` as changes arrive. These are real state changes, but they are internal to the helper or returned wrapper rather than mutations of caller-owned documents.

---

### **4. Cleanup Ownership Matrix**

#### **4.1 Caller-owned cleanup**

| Object returned     | Created by               | Who must close it?                      |
| ------------------- | ------------------------ | --------------------------------------- |
| `FindCursor`        | `find()`                 | caller                                  |
| `AggregationCursor` | `aggregate()`            | caller                                  |
| `ChangeStream`      | `watch()`                | caller                                  |
| `LegacyBulkBuilder` | bulk initializer methods | caller decides when `execute()` happens |

#### **4.2 Method-owned cleanup**

| Method                 | Cleanup it performs                                                      |
| ---------------------- | ------------------------------------------------------------------------ |
| `findOne()`            | closes its temporary cursor on the normal success path                   |
| `chunk()`              | closes the cursor only when the callback returns `false` on a full batch |
| `ChangeStream.close()` | closes the underlying cursor, marks the stream closed, emits `close`     |

`findOne()` is the main convenience method that owns its own cursor lifecycle: it creates a cursor, limits it to one, reads one result, then closes it before returning. By contrast, `find()` and `aggregate()` return caller-owned cursors. `chunk()` is only partially cleanup-aware: it explicitly closes the cursor on the early-stop path, but the final partial batch does not use the same stop contract. On the watch side, `ChangeStream.close()` closes the underlying cursor if present and then emits `"close"`.

> **Note**
> `watch()` itself does not start server work immediately. The returned `ChangeStream` becomes active on first iterator consumption or when the first `"change"` listener is attached.

##### **Safe cleanup pattern**

```js
const cursor = users.find({ active: true });

try {
  for await (const doc of cursor) {
    // process doc
  }
} finally {
  await cursor.close();
}
```

That pattern matches the actual ownership model of `find()` and `aggregate()`: the collection allocates the wrapper, but the caller owns its lifetime.

---

### **5. Cross-Layer State Changes Outside `Collection`**

#### **5.1 `MongoClient.connect()` rewires the ORM/facade layer**

When the client connects, it automatically calls `Model.setClient(this)` and `Mongo.setClient(this)`, computes the default database from the URL path, stores it on `Model._dbName`, and forwards it into `Mongo.setDbName(defaultDb)`. That means the raw driver, the `Mongo` facade, and the model layer all converge on the same connected client after one successful `connect()` call.

#### **5.2 `Model._collection()` is cached**

The model layer caches the resolved raw `Collection` handle per subclass using `client`, `dbName`, `collectionName`, and `Model._clientEpoch`. `Model.native()` is just a public escape hatch that returns that cached raw collection, while `Model.query()` builds a `QueryBuilder` with both the raw collection and the model class attached.

#### **5.3 `Mongo` returns a raw `Collection`, not a wrapper**

`new Mongo(collectionName, options)` resolves a client and database name, then returns `client.db(dbName).collection(collectionName)`. `Mongo.collection(name)` is only a static shortcut to that constructor, and `Mongo.table(name)` immediately calls `.table()` on the returned raw collection handle.

#### **5.4 `Collection.table()` and `Model.query()` are not equivalent**

`Collection.table()` constructs `new QueryBuilder(this)`, so the resulting builder starts with `modelClass = null` and `cacheEngine = null`. `Model.query()` constructs `new QueryBuilder(this._collection(), this, this._cacheEngine())`, which means it carries model hydration and cache context. That one constructor difference is the reason raw-collection fluent queries and model-fluent queries share syntax but not identical semantics.

---

### **6. Change Stream Ownership & Auto-Start Rules**

`ChangeStream` is one of the most stateful objects that `Collection` can return, so its lifecycle rules are worth isolating.

| Behavior              | Code-proven rule                                                        |   |                    |   |       |
| --------------------- | ----------------------------------------------------------------------- | - | ------------------ | - | ----- |
| Initial state         | `cursor = null`, `isClosed = false`, `resumeToken = options.resumeAfter |   | options.startAfter |   | null` |
| Auto-start trigger    | first `"change"` listener                                               |   |                    |   |       |
| Collection scope init | `this.parent.aggregate(finalPipeline, this.options)`                    |   |                    |   |       |
| Token update          | `next()` overwrites `resumeToken` from `change._id`                     |   |                    |   |       |
| Shutdown              | `close()` closes cursor if present, sets `isClosed`, emits `"close"`    |   |                    |   |       |

The constructor wires a `newListener` hook so the first `"change"` listener automatically calls `_initCursor()` and then `_streamEvents()`. At collection scope, `_initCursor()` simply delegates into `parent.aggregate(...)`. During iteration, `next()` updates `resumeToken` from each change document’s `_id`, and `close()` performs the stream shutdown sequence explicitly.

> **Warning**
> `startAfter` is collapsed into the same internal `resumeToken` field and then written back as `resumeAfter` in the `$changeStream` stage.

---

### **7. Non-Stable Details to Avoid Depending On**

#### **7.1 Compatibility classes are reachable, but not top-level stable API**

`initializeOrderedBulkOp()` and `initializeUnorderedBulkOp()` are public, but the classes they return are internal compatibility types: `LegacyBulkBuilder` and `LegacyBulkFind`. Those objects are useful for backward compatibility, but application code should depend on the initializer methods, not on the internal class names or object internals.

#### **7.2 `Collection.explain()` and `QueryBuilder.explain()` both depend on cursor `.explain()`**

`Collection.explain()` creates helper methods whose `find()` and `aggregate()` branches call `cursor.explain(verbosity)`. `QueryBuilder.explain()` does the same thing through either `collection.aggregate(...).explain(...)` or `collection.find(...).explain(...)`. Those dependencies are explicit in the code and should be treated carefully if you are extending or refactoring the cursor layer.

#### **7.3 `QueryBuilder.dd()` is process-level, not collection-level, but it still matters here**

Because `Collection.table()` returns a `QueryBuilder`, it also exposes the builder debugging pair:

* `dump()` prints filter / pipeline / options
* `dd()` prints and then calls `process.exit(1)`

That is a real operational side effect and a good reason to prefer `dump()` in long-running processes.

#### **7.4 Delegated quirks are part of the real collection contract**

`Collection.drop(options)` delegates into `Db.dropCollection(name)`, which currently ignores the second argument and emits only `{ drop: name }`. `Collection.createIndexes()` inherits the DB helper’s in-place `spec.name` generation. `listIndexes()` inherits the DB helper’s `firstBatch`-only behavior. These are not theoretical edge cases; they are the actual runtime contract of the delegated collection methods in this codebase.

---

### **8. Final Matrix**

| Question                                  | Best answer for this module                                                                         |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Does this method only allocate a wrapper? | `find()`, `aggregate()`, `watch()`, `table()`, `query()`, bulk initializers                         |
| Does this method execute right now?       | `execute()`, `findOne()`, inserts, writes, stats/index/search helpers, convenience helpers          |
| Does it mutate caller input?              | `insertMany()` / `insertOne()`, delegated unnamed `createIndexes()` specs                           |
| Who closes the resource?                  | caller for cursors/streams; `findOne()` only on its normal path; `ChangeStream.close()` for streams |
| Where does cross-layer state get rewired? | `MongoClient.connect()` and `Model._collection()`                                                   |
| Which objects are compatibility-oriented? | `remove()`, `count()`, raw `findAndModify()`, legacy bulk builders                                  |

`Collection` is easiest to reason about when you stop thinking of it as one uniform API and start thinking of it as a dispatcher with several distinct operational profiles: wrapper allocation, direct command execution, delegated DB operations, and compatibility adapters. Once you know which profile you are calling, the side effects become predictable.
