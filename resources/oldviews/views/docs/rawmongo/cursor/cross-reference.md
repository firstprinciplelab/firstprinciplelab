---
title: Ecosystem Cross-Reference
description: CHAPTER 12 — Ecosystem Cross-Reference, Access Paths & Hidden Cursor Consumers
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Ecosystem Cross-Reference
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Introduction**

This chapter is the ecosystem appendix for `cursor.js`.

The earlier chapters explained the cursor module itself. This one answers a different question: **where does cursor behavior surface elsewhere in RawMongo, which APIs return raw cursors, which APIs hide them, and which package entry points do or do not expose them at all?** That matters because the normal application path is not “construct `FindCursor` directly.” The normal path is through `Collection`, `Db`, `Model`, `Mongo`, `ChangeStream`, `GridFSBucket`, and—in containerized apps—`MongoServiceProvider`.

---

### **2. What the Top-Level Package Actually Exports**

The shown package barrel exports the core driver (`MongoClient`, `Db`, `Collection`, `Admin`), the ORM layer (`Model`, `Mongo`, `QueryBuilder`, `Validator`), tooling, BSON types, and `GridFSBucket`. It does **not** visibly re-export `FindCursor` or `AggregationCursor` from `src/rawmongo/index.js`. In this source snapshot, that means top-level package consumers are clearly expected to reach cursor behavior through the higher-level driver and ORM objects rather than via a top-level cursor export.

#### **2.1 Package-surface table**

| Package export path shown in `index.js` | Present?    | Notes                                  |
| --------------------------------------- | ----------- | -------------------------------------- |
| `MongoClient`                           | ✅           | core driver entry point                |
| `Db`                                    | ✅           | database facade                        |
| `Collection`                            | ✅           | main raw collection API                |
| `Admin`                                 | ✅           | admin facade                           |
| `Model`                                 | ✅           | ORM model base                         |
| `Mongo`                                 | ✅           | raw collection factory                 |
| `QueryBuilder`                          | ✅           | ORM query layer                        |
| `Validator`                             | ✅           | validation helper                      |
| `GridFSBucket`                          | ✅           | file/gridfs layer                      |
| `FindCursor`                            | ❌ not shown | not exported from the top-level barrel |
| `AggregationCursor`                     | ❌ not shown | not exported from the top-level barrel |

> **Note**
> This does not prove file-path imports are impossible. It proves only that the **top-level package barrel shown here does not advertise cursor classes as first-class public exports**.

---

### **3. The Real Access Paths Into `cursor.js`**

#### **3.1 Driver-layer entry points**

The primary raw driver construction points are `Collection.find()`, `Collection.aggregate()`, and `Db.aggregate()`.

`Collection.find(filter, options)` returns `new FindCursor(...)`. `Collection.aggregate(pipeline, options)` returns `new AggregationCursor(...)`. `Collection.findOne(filter, options)` does **not** return a cursor; it creates a temporary `FindCursor`, applies `limit(1)`, reads one result with `next()`, closes it, and returns the document. `Collection.watch()` returns `new ChangeStream(this, pipeline, options)`.

`Db.watch()` returns a `ChangeStream`, while `Db.aggregate()` returns an `AggregationCursor` built with namespace `${databaseName}.1` and `{ ...options, aggregate: 1 }`, which is the database-level aggregate override path already described in earlier chapters.

#### **3.2 Driver access-path table**

| API                      | What you receive       | Cursor visibility                      | Ownership model              |
| ------------------------ | ---------------------- | -------------------------------------- | ---------------------------- |
| `collection.find()`      | `FindCursor`           | explicit                               | caller owns lifecycle        |
| `collection.aggregate()` | `AggregationCursor`    | explicit                               | caller owns lifecycle        |
| `collection.findOne()`   | one document or `null` | hidden temporary cursor                | helper owns lifecycle        |
| `collection.watch()`     | `ChangeStream`         | wrapped underlying `AggregationCursor` | caller owns stream lifecycle |
| `db.aggregate()`         | `AggregationCursor`    | explicit                               | caller owns lifecycle        |
| `db.watch()`             | `ChangeStream`         | wrapped underlying `AggregationCursor` | caller owns stream lifecycle |
| `client.watch()`         | `ChangeStream`         | wrapped underlying `AggregationCursor` | caller owns stream lifecycle |

Source-backed from `collection.js`, `db.js`, and `change_stream.js`.

---

### **4. `ChangeStream` Is the Official Evented Wrapper**

`ChangeStream` is not a separate low-level protocol implementation. It is an `EventEmitter` wrapper that internally creates or delegates to an `AggregationCursor` depending on scope:

* collection scope → `parent.aggregate(...)`
* database scope → manual `new AggregationCursor(parent.client, \`${db}.1`, ..., { aggregate: 1 })`
* cluster scope → manual `new AggregationCursor(parent, 'admin.1', ..., { aggregate: 1 })` plus `allChangesForCluster = true`

Once initialized, it forwards `next()`, `hasNext()`, and async iteration to the underlying cursor, updates `resumeToken` from each change document’s `_id`, emits `change` during `_streamEvents()`, emits `error` on stream failures, and emits `close` when closed.

#### **4.1 Practical consequence**

This is the strongest cross-module proof that RawMongo treats:

* `FindCursor` / `AggregationCursor` as **result traversal primitives**
* `ChangeStream` as the **evented abstraction**

So when an application wants `on('change')`, resume tokens, or scope-aware watch setup, it should use `ChangeStream`, not plain cursors.

---

### **5. ORM Access Paths Back to Raw Cursors**

#### **5.1 `Model.native()` is the raw escape hatch**

`Model._collection()` resolves and caches a raw `Collection` handle using `client.db(dbName).collection(colName)`. `Model.native()` simply returns that cached collection. `Model.query()` then builds a `QueryBuilder` over the same collection handle. That means `Model.native()` is the direct ORM-to-driver escape hatch back into the same `Collection.find()` and `Collection.aggregate()` paths that create `FindCursor` and `AggregationCursor`.

#### **5.2 `Model.find()` is overloaded**

`Model.find(arg, options)` is not always cursor-returning. If `arg` is a string or `ObjectId`, it routes into ORM mode through `this.query().find(arg)`. If `arg` is a filter object, it returns `this._collection().find(arg || {}, options)`, which is the raw `FindCursor` path. That is a real dual-mode API in this source snapshot.

#### **5.3 Other model-level cursor-adjacent delegates**

`Model.watch()` delegates directly to `this._collection().watch(...)`, so it returns a `ChangeStream`. `Model.explain()` delegates to `this._collection().explain(...)`. `Model.chunk()` delegates to collection-level `chunk()` but hydrates each batch before yielding it to the callback. Those methods prove that the ORM layer does not replace cursor semantics entirely; it selectively wraps or forwards them.

#### **5.4 ORM access-path table**

| Model API              | What it returns         | Under the hood                          |
| ---------------------- | ----------------------- | --------------------------------------- |
| `Model.native()`       | raw `Collection`        | cached `client.db(...).collection(...)` |
| `Model.find(id)`       | hydrated ORM path       | `QueryBuilder` route                    |
| `Model.find(filter)`   | raw `FindCursor`        | delegates to `_collection().find(...)`  |
| `Model.aggregate(...)` | raw `AggregationCursor` | delegates to collection                 |
| `Model.watch(...)`     | `ChangeStream`          | delegates to collection                 |
| `Model.chunk(...)`     | no cursor returned      | collection chunk + hydration            |

These behaviors are explicit in `model.js`.

> **Tip**
> `Model.find()` is one of the easiest places to accidentally switch between ORM mode and raw cursor mode, because the return type depends on the argument shape.

---

### **6. `Mongo` Is a Raw Collection Factory, Not a Cursor Layer**

`Mongo` is the shell-like factory class. Its constructor resolves a client and database, then directly returns `client.db(dbName).collection(collectionName)`. Its static `collection()`, `get()`, and `table()` helpers are thin aliases over that behavior. In other words, `Mongo` is **not** a separate cursor abstraction—it is another gateway into the raw `Collection` API that eventually creates `FindCursor` and `AggregationCursor`.

#### **6.1 Why this matters**

For application code, this means all of the cursor semantics documented in earlier chapters still apply when access starts here:

```js picker
Mongo.collection('users').find(...)
Mongo.get('users').aggregate(...)
new Mongo('users').find(...)
```

Those are just alternate ways to obtain a raw `Collection`, not alternate cursor engines.

---

### **7. `MongoClient.connect()` Quietly Shapes Cursor Access Everywhere Else**

`MongoClient.connect()` does more than open the pool. It also globally wires the ORM layer by calling `Model.setClient(this)`, `Mongo.setClient(this)`, sets a default database name from the URI path, writes that into `Model._dbName`, and calls `Mongo.setDbName(defaultDb)`. That means later calls to `Model.native()`, `Model.query()`, and `new Mongo(name)` all inherit the connected client and default database automatically after a successful client connection.

#### **7.1 Operational consequence**

This is why the following three paths converge onto the same underlying raw cursor behavior after `connect()`:

* `client.db().collection('users').find(...)`
* `Model.native().find(...)`
* `new Mongo('users').find(...)`

They differ in ergonomics, but not in the final driver collection they resolve to.

---

### **8. Hidden Cursor Consumers Outside “Normal Query Code”**

#### **8.1 GridFS download paths use cursors internally**

`GridFSBucket.openDownloadStream(id)` verifies file existence with `filesCollection.findOne(...)`, then lazily starts a chunk cursor via `chunksCollection.find({ files_id: id }).sort({ n: 1 })`, reading chunks with `cursor.next()` inside a `Readable` stream implementation. `openDownloadStreamByName(filename, options)` does something slightly richer: it creates a temporary `fileCursor` with `find(...).sort(...).skip(...).limit(1)`, reads one file doc with `fileCursor.next()`, explicitly closes that file cursor, then opens the chunk cursor used for streaming data blocks.

#### **8.2 Why this is important**

This proves that `cursor.js` is not only used by ordinary query code. It also powers file streaming internals in GridFS-style flows. In those paths:

* the caller never sees the cursor object directly
* cursor lifecycle is owned by the stream implementation
* `next()` still remains the per-chunk read primitive

> **Note**
> The `fileCursor` in `openDownloadStreamByName()` follows the same “temporary owned cursor” pattern as `Collection.findOne()`: create, read one result, close explicitly.

---

### **9. Helper APIs That Consume Cursors Without Returning Them**

#### **9.1 `Collection.chunk()`**

`Collection.chunk(size, callback)` creates `const cursor = this.find()`, iterates with `for await...of`, batches documents, and explicitly closes the cursor if the callback returns `false`. The helper owns the cursor because it never returns it to the caller.

#### **9.2 `Model.chunk()`**

`Model.chunk(size, callback)` delegates to the collection helper, but converts each batch into hydrated model instances before invoking the callback. This means `cursor.js` is still doing the traversal work, but the ORM layer changes the callback payload shape from raw docs to models.

#### **9.3 Ownership implication**

This reinforces a simple cross-module rule:

* if the API returns a cursor, the caller owns it
* if the API hides the cursor inside a helper or stream, that wrapper owns cleanup and batching behavior

RawMongo’s own helpers follow that rule consistently across `findOne()`, `chunk()`, and GridFS download methods.

---

### **10. Dependency-Injection / Service-Provider Surface**

`MongoServiceProvider` binds `mongo`, `mongoClient`, `db`, and helpers such as `mongo.admin`, `mongo.validator`, `mongo.schema`, `mongo.migrator`, and `mongo.gridfs`. It also binds classes and types including `MongoClient`, `Model`, `QueryBuilder`, `Collection`, `Admin`, `Validator`, `Schema`, `Migrator`, `Mongo`, BSON types, and `GridFSBucket`. In the shown registration block, it does **not** bind `FindCursor` or `AggregationCursor` as named container singletons.

#### **10.1 Practical reading**

That DI surface matches the top-level barrel:

* `Collection` is available
* `QueryBuilder` is available
* `GridFSBucket` is available
* cursor classes are not first-class DI primitives in the shown provider

So in containerized apps, the source-backed way to reach cursor behavior is still through `Collection`, `Db`, `Model.native()`, `Mongo`, or `GridFSBucket`, not through a provider-bound cursor class token.

---

### **11. The One Cross-Module Compatibility Seam Still Visible Here**

`Collection.explain(verbosity)` and `QueryBuilder.explain(verbosity)` both create a cursor and then call `cursor.explain(verbosity)`. That expectation is visible in the wrapper code. However, the reviewed `cursor.js` implementation shows `FindCursor`, `AggregationCursor`, and inherited shared methods such as `next()`, `hasNext()`, `toArray()`, `forEach()`, `map()`, `close()`, `rewind()`, `count()`, `size()`, and the command builders—but no visible `explain()` method in this file. This chapter therefore preserves the earlier conclusion: cursor-level `explain()` remains **⚠️ Needs verification** in this source snapshot.

---

### **12. Ecosystem Reference Matrix**

#### **12.1 Where cursor behavior is explicit vs hidden**

| Module / API                                                | Raw cursor returned?             | Wrapped?            | Hidden/internal use?     |
| ----------------------------------------------------------- | -------------------------------- | ------------------- | ------------------------ |
| `Collection.find()`                                         | Yes, `FindCursor`                | No                  | No                       |
| `Collection.aggregate()`                                    | Yes, `AggregationCursor`         | No                  | No                       |
| `Collection.findOne()`                                      | No                               | No                  | Yes                      |
| `Db.aggregate()`                                            | Yes, `AggregationCursor`         | No                  | No                       |
| `Collection.watch()` / `Db.watch()` / `MongoClient.watch()` | No                               | Yes, `ChangeStream` | underlying cursor hidden |
| `Model.find(filter)`                                        | Yes, raw `FindCursor`            | No                  | No                       |
| `Model.find(id)`                                            | No                               | ORM/query wrapper   | Yes                      |
| `Model.native()`                                            | returns `Collection`, not cursor | No                  | access gateway           |
| `Mongo.collection()` / `new Mongo()`                        | returns `Collection`, not cursor | No                  | access gateway           |
| `GridFSBucket.openDownloadStream*()`                        | No                               | stream wrapper      | Yes                      |
| `Collection.chunk()` / `Model.chunk()`                      | No                               | helper wrapper      | Yes                      |

Source-backed from the package barrel, driver, ORM, change-stream, bucket, and provider files cited above.

---

### **13. Summary**

The key ecosystem truths around `cursor.js` are these:

`FindCursor` and `AggregationCursor` are real driver classes, but this source snapshot does **not** present them as top-level package exports or DI-bound primitives. Instead, RawMongo expects you to reach them through `Collection`, `Db`, `Model.native()`, and `Mongo`, while `ChangeStream`, `GridFSBucket`, `findOne()`, and `chunk()` wrap or hide cursor ownership for higher-level workflows.

The most important hidden consumers are:

* `ChangeStream`, which wraps `AggregationCursor` for evented change delivery and resume-token tracking
* `GridFSBucket`, which uses cursors internally to resolve file metadata and stream chunk documents
* `Model.find(filter)`, which returns a raw `FindCursor`, while `Model.find(id)` does not

That makes `cursor.js` a deeper and more widely reused module than a plain “collection query helper.” It is one of the central traversal engines underneath RawMongo’s driver, ORM, watch, and GridFS layers.