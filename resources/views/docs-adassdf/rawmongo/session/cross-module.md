---
title: Cross-Module
description: CHAPTER 11 — Cross-Module Session Propagation Catalogue
section: rawmongo-session
docPath: rawmongo/session
category: Cross-Module
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`ClientSession` is only half of the story. The other half is whether a given RawMongo entry point preserves `options.session` until it reaches `MongoClient.executeCommand(dbName, command, options)`. This chapter is a cross-module catalogue of exactly that behavior: which APIs preserve sessions correctly, which flatten session data into command bodies, which discard it entirely, and which have split behavior across their internal steps.

> **Warning**
> In this codebase, **a `session` key inside the command document is not enough**.
> `MongoClient.executeCommand(...)` only activates logical-session and transaction injection from the **third argument**: `options.session`.

---

### **1. Status legend**

| Status                   | Meaning                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| ✅ **Preserved**          | `options.session` survives to `executeCommand(...)` as execution metadata                                                 |
| 🔀 **Split**             | one internal step preserves the session, another step does not                                                            |
| ⚠️ **Flattened**         | `session` may be merged into the command body, index spec, or stage options instead of being passed as execution metadata |
| ❌ **Discarded**          | user `options.session` is dropped before command execution                                                                |
| ∅ **No session surface** | the method does not expose an execution-options parameter that can carry a session                                        |

#### **How to read the tables**

A method can still be “callable” with a `{ session }` object while being unsafe for transactions. The dangerous cases are:

* the session is **flattened** into the command,
* the session is **discarded**,
* or only part of a multi-step flow preserves it.

---

### **2. Driver root, database, and admin APIs**

#### **2.1 `MongoClient`**

| API                                               | Status | Why                                                                                        |
| ------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------ |
| `client.startSession(options)`                    | ✅      | creates and returns `ClientSession`; no command dispatch yet                               |
| `client.executeCommand(dbName, command, options)` | ✅      | this is the actual session injection point                                                 |
| `client.watch(pipeline, options)`                 | ✅      | `ChangeStream` stores `options`, and the underlying aggregation cursor later forwards them |

#### **2.2 `Db`**

| API                                          | Status | Why                                                                                                                   |
| -------------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------- |
| `db.command(command, options)`               | ✅      | forwards `options` directly to `client.executeCommand(...)`                                                           |
| `db.executeDbAdminCommand(command, options)` | ✅      | same forwarding model, but targets `admin`                                                                            |
| `db.admin().command(command, options)`       | ✅      | same forwarding model through `Admin.command(...)`                                                                    |
| `db.aggregate(pipeline, options)`            | ✅      | creates `AggregationCursor(..., options)`; cursor preserves execution options                                         |
| `db.watch(pipeline, options)`                | ✅      | `ChangeStream` preserves options into the underlying cursor                                                           |
| `db.collection(name, options)`               | ∅      | factory only; no command dispatch here                                                                                |
| `db.createCollection(name, options)`         | ⚠️     | spreads `options` into the command body via `this.command({ create: name, ...options })`                              |
| `db.renameCollection(from, to, options)`     | ⚠️     | builds command with `...options`, then calls `client.executeCommand('admin', cmd)` without separate execution options |
| `db.collections(options)`                    | ⚠️     | spreads `options` into `{ listCollections: 1, ...options }` before `db.command(...)`                                  |
| `db.stats(options)`                          | ❌      | only `scale` is read into the command; no execution-options forwarding                                                |
| `db.createIndex(...)`                        | ⚠️     | routes through `createIndexes(...)`; `options` do not survive as execution metadata                                   |
| `db.createIndexes(...)`                      | ⚠️     | spreads `options` into the command body, then calls `this.command(cmd)` without passing `options` separately          |
| `db.dropIndex(...)`                          | ⚠️     | spreads `options` into command body                                                                                   |
| `db.dropIndexes(...)`                        | ⚠️     | inherited from `dropIndex(...)`                                                                                       |
| `db.listIndexes(...)`                        | ⚠️     | spreads `options` into command body                                                                                   |
| `db.indexInformation(...)`                   | ⚠️     | inherited from `listIndexes(...)`                                                                                     |
| `db.addUser(username, password, options)`    | ⚠️     | spreads `options` into command body                                                                                   |
| `db.removeUser(username, options)`           | ⚠️     | spreads `options` into command body                                                                                   |
| `db.dropCollection(name)`                    | ∅      | no execution-options parameter                                                                                        |
| `db.dropDatabase()`                          | ∅      | no execution-options parameter                                                                                        |
| `db.authenticate()`                          | ∅      | throws; not a session surface                                                                                         |
| `db.logout()`                                | ∅      | local helper; no command dispatch                                                                                     |

#### **2.3 `Admin`**

| API                                                 | Status | Why                                                                                         |
| --------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------- |
| `admin.command(command, options)`                   | ✅      | forwards `options` directly to `client.executeCommand('admin', ...)`                        |
| `admin.buildInfo(options)`                          | ✅      | built on `admin.command(...)`                                                               |
| `admin.serverStatus(options)`                       | ✅      | built on `admin.command(...)`                                                               |
| `admin.ping(options)`                               | ✅      | built on `admin.command(...)`                                                               |
| `admin.listDatabases(options)`                      | ✅      | built on `admin.command(...)`                                                               |
| `admin.replSetGetStatus(options)`                   | ✅      | built on `admin.command(...)`                                                               |
| `admin.validateCollection(collectionName, options)` | 🔀     | passes `options` both into the command body **and** as the third execution-options argument |

> **Note**
> `Admin.validateCollection(...)` is better than a fully flattened helper because it still preserves `options.session` as execution metadata. But it also duplicates those option keys into the command body, which is a code-level quirk worth remembering.

---

### **3. Collection API catalogue**

#### **3.1 Raw collection entry points**

| API                                       | Status | Why                                                                           |
| ----------------------------------------- | ------ | ----------------------------------------------------------------------------- |
| `collection.execute(command, options)`    | ✅      | forwards `options` directly to `client.executeCommand(...)`                   |
| `collection.find(filter, options)`        | ✅      | creates `FindCursor(..., options)`; cursor preserves execution options        |
| `collection.aggregate(pipeline, options)` | ✅      | creates `AggregationCursor(..., options)`; cursor preserves execution options |
| `collection.watch(pipeline, options)`     | ✅      | `ChangeStream` stores `options` and forwards them via the underlying cursor   |

These four are the **most reliable collection-level session surfaces** in the current codebase.

---

#### **3.2 Read helpers**

| API                                            | Status | Why                                                                                                                     |
| ---------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------- |
| `collection.findOne(filter, options)`          | 🔀     | the initial `find` is session-preserving, but the later `cursor.close()` issues `killCursors` without execution options |
| `collection.distinct(key, filter, options)`    | ⚠️     | spreads `options` into the command body, then calls `execute(cmd)` without separate execution options                   |
| `collection.countDocuments(filter, options)`   | ⚠️     | same flattening pattern as `distinct(...)`                                                                              |
| `collection.estimatedDocumentCount(options)`   | ⚠️     | built on `countDocuments({}, options)`                                                                                  |
| `collection.findById(id, options)`             | 🔀     | built on `findOne(...)`                                                                                                 |
| `collection.findBy(field, value, options)`     | 🔀     | built on `findOne(...)`                                                                                                 |
| `collection.findByEmail(email, options)`       | 🔀     | built on `findOne(...)`                                                                                                 |
| `collection.findByUsername(username, options)` | 🔀     | built on `findOne(...)`                                                                                                 |
| `collection.findAllBy(field, value, options)`  | ✅      | built on `find(..., options).toArray()`                                                                                 |
| `collection.exists(filter)`                    | ❌      | built on `countDocuments(filter, { limit: 1 })` with no session parameter surface                                       |
| `collection.pluck(field, filter)`              | ∅      | uses `find(filter)` with no execution-options parameter                                                                 |
| `collection.random(size)`                      | ∅      | uses `aggregate([{ $sample: ... }])` with no execution-options parameter                                                |
| `collection.latest(limit)`                     | ∅      | uses `find()` with no execution-options parameter                                                                       |
| `collection.oldest(limit)`                     | ∅      | uses `find()` with no execution-options parameter                                                                       |
| `collection.chunk(size, callback)`             | ∅      | uses `find()` with no execution-options parameter                                                                       |

> **Tip**
> `findOne(...)` is still a usable session-aware read path for the **query** itself. The split only appears during the follow-up `killCursors` cleanup call.

---

#### **3.3 Insert helpers**

| API                                         | Status | Why                                                                                                                                          |
| ------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `collection.insertOne(doc, options)`        | ❌      | delegates to `insertMany([doc], options)`                                                                                                    |
| `collection.insertMany(docs, options)`      | ❌      | user `options` do not become execution options; `execute(cmd, { documents, identifier })` replaces them                                      |
| `collection.bulkWrite(operations, options)` | ❌      | outer `options.session` is not forwarded; inner operations inherit the limitations of `insertOne` / `updateOne` / `deleteOne` / `replaceOne` |

##### **Important nuance**

`insertMany(...)` also mutates input documents by assigning `_id` when absent. That is separate from session behavior, but it matters in transaction-critical code because the operation is both **stateful** and **non-session-preserving**.

---

#### **3.4 Update and delete helpers**

| API                                                   | Status | Why                                                                                               |
| ----------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------- |
| `collection.updateOne(filter, update, options)`       | ❌      | calls `_update(...)`, which builds a command and executes it without forwarding execution options |
| `collection.updateMany(filter, update, options)`      | ❌      | same                                                                                              |
| `collection.replaceOne(filter, replacement, options)` | ❌      | same                                                                                              |
| `collection.deleteOne(filter, options)`               | ❌      | calls `_delete(...)`, which executes without forwarding execution options                         |
| `collection.deleteMany(filter, options)`              | ❌      | same                                                                                              |
| `collection.remove(filter, options)`                  | ❌      | same                                                                                              |
| `collection.upsert(filter, update, options)`          | ❌      | built on `updateOne(...)`                                                                         |

##### **What survives vs what does not**

Inside `_update(...)`, only these option-derived fields survive into the command body:

* `upsert`
* `multi`
* `ordered`

Inside `_delete(...)`, only these survive:

* `limit`
* `ordered`

`session` does **not** survive as execution metadata in either path.

---

#### **3.5 Atomic find-and-modify helpers**

| API                                                          | Status | Why                                                                                                                             |
| ------------------------------------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `collection.findOneAndUpdate(filter, update, options)`       | ⚠️     | `otherOptions` are merged into the command body, then `client.executeCommand(...)` is called without a third `options` argument |
| `collection.findOneAndReplace(filter, replacement, options)` | ⚠️     | alias of `findOneAndUpdate(...)`                                                                                                |
| `collection.findOneAndDelete(filter, options)`               | ⚠️     | `extraOptions` are merged into the command body, then executed without a third `options` argument                               |
| `collection.findAndModify(options)`                          | ⚠️     | spreads `options` into the command body and calls `execute(cmd)` without separate execution options                             |

> **Tip**
> If you need atomic `findAndModify` semantics *and* correct session forwarding, the proven escape hatch is:
>
> ```js picker
> await collection.execute(
>   { findAndModify: "...", query: ..., update: ... },
>   { session }
> );
> ```

---

#### **3.6 Index and search-index APIs**

| API                                              | Status | Why                                                                         |
| ------------------------------------------------ | ------ | --------------------------------------------------------------------------- |
| `collection.createIndex(keys, options)`          | ⚠️     | inherited from `db.createIndex(...)`                                        |
| `collection.createIndexes(specs, options)`       | ⚠️     | inherited from `db.createIndexes(...)`                                      |
| `collection.dropIndex(indexName, options)`       | ⚠️     | inherited from `db.dropIndex(...)`                                          |
| `collection.dropIndexes(options)`                | ⚠️     | inherited from `db.dropIndexes(...)`                                        |
| `collection.listIndexes(options)`                | ⚠️     | inherited from `db.listIndexes(...)`                                        |
| `collection.indexInformation(options)`           | ⚠️     | inherited from `db.indexInformation(...)`                                   |
| `collection.hideIndex(indexName)`                | ∅      | no execution-options parameter; direct `client.executeCommand(...)` call    |
| `collection.unhideIndex(indexName)`              | ∅      | same                                                                        |
| `collection.createSearchIndex(description)`      | ∅      | no execution-options parameter                                              |
| `collection.createSearchIndexes(descriptions)`   | ∅      | no execution-options parameter                                              |
| `collection.dropSearchIndex(name)`               | ∅      | no execution-options parameter                                              |
| `collection.updateSearchIndex(name, definition)` | ∅      | no execution-options parameter                                              |
| `collection.listSearchIndexes(options)`          | ⚠️     | `options` are stage options for `$listSearchIndexes`, not execution options |

> **Warning**
> `listSearchIndexes(options)` looks like a normal options-bearing method, but here `options` are embedded in the aggregation stage:
>
> ```js picker
> [{ $listSearchIndexes: options }]
> ```
>
> They do **not** become cursor execution options.

---

#### **3.7 Stats, management, and sharding helpers**

| API                                                | Status | Why                                                                                                               |
| -------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------- |
| `collection.stats(options)`                        | ❌      | only `scale` is used; execution options are not forwarded                                                         |
| `collection.isCapped(options)`                     | ❌      | built on `stats(options)`                                                                                         |
| `collection.validate(options)`                     | ⚠️     | spreads `options` into the command body, then calls `execute(cmd)` without separate execution options             |
| `collection.mapReduce(map, reduce, options)`       | ⚠️     | same pattern as `validate(...)`                                                                                   |
| `collection.reIndex(options)`                      | ⚠️     | same pattern                                                                                                      |
| `collection.rename(newName, options)`              | ⚠️     | inherited from `db.renameCollection(...)`                                                                         |
| `collection.renameCollection(newName, dropTarget)` | ⚠️     | alias of `rename(...)`                                                                                            |
| `collection.drop(options)`                         | ❌      | passes `options` to `db.dropCollection(...)`, but that method does not accept a second execution-options argument |
| `collection.dataSize()`                            | ∅      | built on `stats()` with no execution-options parameter                                                            |
| `collection.storageSize()`                         | ∅      | built on `stats()`                                                                                                |
| `collection.totalIndexSize()`                      | ∅      | built on `stats()`                                                                                                |
| `collection.totalSize()`                           | ∅      | built on `stats()`                                                                                                |
| `collection.getShardDistribution()`                | ∅      | built on `stats()`                                                                                                |
| `collection.getShardVersion()`                     | ∅      | no execution-options parameter                                                                                    |
| `collection.analyzeShardKey(key)`                  | ∅      | no execution-options parameter                                                                                    |
| `collection.configureQueryAnalyzer(options)`       | ∅      | no execution-options parameter                                                                                    |
| `collection.latencyStats(options)`                 | ⚠️     | `options` become `$collStats.latencyStats` stage options, not execution options                                   |

---

#### **3.8 Legacy bulk helpers**

| API                                      | Status | Why                                                                                       |
| ---------------------------------------- | ------ | ----------------------------------------------------------------------------------------- |
| `collection.initializeOrderedBulkOp()`   | ∅      | builder factory only                                                                      |
| `collection.initializeUnorderedBulkOp()` | ∅      | builder factory only                                                                      |
| `LegacyBulkBuilder.execute(options)`     | ❌      | delegates to `collection.bulkWrite(...)`, which does not preserve outer `options.session` |
| `LegacyBulkFind.*`                       | ❌      | operations eventually route through `bulkWrite(...)` and inherit helper limitations       |

---

### **4. Cursor and change-stream catalogue**

#### **4.1 `FindCursor` and `AggregationCursor`**

| API / phase                                      | Status | Why                                                                                                                              |
| ------------------------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------------------------- |
| cursor construction with `{ session }`           | ✅      | `options` are stored on the cursor                                                                                               |
| `_initialize()`                                  | ✅      | calls `client.executeCommand(dbName, cmd, execOptions)` where `execOptions` includes cursor `options` plus `lazyDocuments: true` |
| `_getMore()`                                     | ✅      | same preservation model as `_initialize()`                                                                                       |
| `next()` / `hasNext()` / async iteration         | ✅      | rely on `_initialize()` / `_getMore()`                                                                                           |
| `toArray()` / `forEach()` / iterator consumption | ✅      | inherit the session-preserving cursor lifecycle                                                                                  |
| `close()`                                        | ❌      | sends `killCursors` without forwarding cursor execution options                                                                  |
| `FindCursor.count(applySkipLimit)`               | ⚠️     | spreads `this.options` into the command body and calls `executeCommand(...)` without separate execution options                  |
| `FindCursor.size()`                              | ⚠️     | built on `count(true)`                                                                                                           |
| `clone()`                                        | ✅      | clones `options`, so an existing internal session value is retained                                                              |

#### **Important internal detail**

Both cursor command builders intentionally strip `session` out of the command body:

* `FindCursor._buildFindCommand()` removes `session`
* `AggregationCursor._buildAggCommand()` removes `session`

That is the **correct** shape for these session-aware cursor paths, because the session remains in `execOptions`, where `MongoClient.executeCommand(...)` can actually use it.

---

#### **4.2 `ChangeStream`**

| API / phase                                   | Status | Why                                                                                 |
| --------------------------------------------- | ------ | ----------------------------------------------------------------------------------- |
| `new ChangeStream(parent, pipeline, options)` | ✅      | stores `options`; session can flow later through the underlying cursor              |
| `_initCursor()` for collection watch          | ✅      | uses `parent.aggregate(finalPipeline, this.options)`                                |
| `_initCursor()` for DB watch                  | ✅      | builds `AggregationCursor(..., { ...this.options, aggregate: 1 })`                  |
| `_initCursor()` for client watch              | ✅      | same pattern on `admin.1`                                                           |
| `next()` / `hasNext()` / async iteration      | ✅      | delegate to the underlying cursor                                                   |
| evented mode via `.on('change', ...)`         | ✅      | auto-started cursor still uses the same preserved options                           |
| `close()`                                     | 🔀     | closes the underlying cursor, but cursor `close()` itself is not session-preserving |

> **Note**
> Change streams are session-aware during setup and iteration because they are aggregation-cursor-backed. Their cleanup still inherits the cursor `killCursors` limitation.

---

### **5. ORM, facade, and tooling catalogue**

#### **5.1 `Mongo` facade**

| API                                  | Status | Why                                                                                            |
| ------------------------------------ | ------ | ---------------------------------------------------------------------------------------------- |
| `new Mongo(collectionName, options)` | ∅      | returns a raw `Collection`; session behavior depends on the chosen collection method afterward |
| `Mongo.collection(name, options)`    | ∅      | same                                                                                           |
| `Mongo.get(name)`                    | ∅      | same                                                                                           |
| `Mongo.db(name)`                     | ∅      | returns raw `Db`; session behavior depends on the chosen DB method afterward                   |
| `Mongo.table(name)`                  | ∅      | returns `QueryBuilder`; no direct session API                                                  |

#### **5.2 `Model`**

| API                                 | Status | Why                                                                              |
| ----------------------------------- | ------ | -------------------------------------------------------------------------------- |
| `Model.native()`                    | ∅      | returns raw `Collection`; session behavior depends on the next collection method |
| `Model.query()`                     | ∅      | returns `QueryBuilder`; no direct session API                                    |
| `Model.create(attributes, options)` | ❌      | calls `instance.save(options)`, which uses `insertOne(...)` or `updateOne(...)`  |
| `model.save(options)`               | ❌      | routes to `col.insertOne(...)` or `col.updateOne(...)`                           |
| `model.delete(options)`             | ❌      | routes to `col.deleteOne(...)`                                                   |

> **Tip**
> For model-centric code that still needs correct driver sessions, the clean escape hatch is:
>
> ```js picker
> const col = User.native();
> await col.execute(command, { session });
> ```

#### **5.3 `QueryBuilder`**

| API / path                                               | Status                 | Why                                                                                                                                                                       |
| -------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| builder construction                                     | ∅                      | no public session method exists                                                                                                                                           |
| `get()` on non-aggregation queries                       | ⚠️                     | `collection.find(this._filter, this._options).toArray()` would preserve a manually injected internal `_options.session`, but there is no stable public API for setting it |
| `get()` on aggregation queries                           | ❌                      | calls `collection.aggregate(pipeline).toArray()` and drops `_options` entirely                                                                                            |
| `first()` / `find(id)` / `value()` / other non-agg reads | ⚠️                     | inherit non-aggregation `get()` behavior                                                                                                                                  |
| `paginate()`                                             | 🔀                     | `countDocuments(...)` is not session-preserving, while the `find(..., { ...this._options, skip, limit })` portion would preserve a manually injected internal session     |
| `chunk()`                                                | ⚠️                     | uses `collection.find(this._filter, this._options)`; same internal-only caveat                                                                                            |
| `lazy()`                                                 | ⚠️                     | same                                                                                                                                                                      |
| `insert(data)`                                           | ∅ / effectively unsafe | delegates to `insertOne()` / `insertMany()` with no session surface                                                                                                       |
| `update(data)`                                           | ∅ / effectively unsafe | delegates to `updateMany()` with no session surface                                                                                                                       |
| `delete()`                                               | ∅ / effectively unsafe | delegates to `deleteMany()` with no session surface                                                                                                                       |
| `increment()` / `decrement()`                            | ∅ / effectively unsafe | delegates to `updateMany()` with no session surface                                                                                                                       |
| `count()`                                                | ∅ / effectively unsafe | delegates to `countDocuments()` with no session surface                                                                                                                   |
| `findOneAndUpdate(...)` passthrough                      | ∅ / effectively unsafe | delegates to collection helper without a builder-level session API                                                                                                        |

> **Warning**
> `QueryBuilder` is **not** a stable session abstraction in the shown source.
> Non-aggregation reads could carry a manually inserted internal `_options.session`, but that is an implementation detail, not a public contract.

#### **5.4 `Schema`, `Migrator`, and `MongoServiceProvider`**

| API / surface                              | Status | Why                                                                                                                     |
| ------------------------------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------- |
| `Schema.create(...)` / `Schema.table(...)` | ∅      | tooling surface; no driver-session API                                                                                  |
| `Migrator` built-in flows                  | ∅      | migration bookkeeping uses `Mongo.table(...)` / query-builder paths without session support                             |
| `MongoServiceProvider`                     | ∅      | container integration only; it can supply the connected `MongoClient`, but it does not manage `ClientSession` lifecycle |

---

### **6. Best replacement map**

The table below shows the safest proven replacement when an existing helper is not session-correct.

| Current call                                         | Session-correct replacement                                                                                                                               |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `collection.insertOne(doc, { session })`             | `collection.execute({ insert: collection.collectionName, documents: [doc], ordered: true }, { session })`                                                 |
| `collection.insertMany(docs, { session })`           | `collection.execute({ insert: collection.collectionName, documents: docs, ordered: true }, { session })`                                                  |
| `collection.updateOne(filter, update, { session })`  | `collection.execute({ update: collection.collectionName, updates: [{ q: filter, u: update, upsert: false, multi: false }], ordered: true }, { session })` |
| `collection.updateMany(filter, update, { session })` | `collection.execute({ update: collection.collectionName, updates: [{ q: filter, u: update, upsert: false, multi: true }], ordered: true }, { session })`  |
| `collection.deleteOne(filter, { session })`          | `collection.execute({ delete: collection.collectionName, deletes: [{ q: filter, limit: 1 }], ordered: true }, { session })`                               |
| `collection.deleteMany(filter, { session })`         | `collection.execute({ delete: collection.collectionName, deletes: [{ q: filter, limit: 0 }], ordered: true }, { session })`                               |
| `collection.countDocuments(filter, { session })`     | `db.command({ count: collection.collectionName, query: filter }, { session })`                                                                            |
| `collection.distinct(key, filter, { session })`      | `collection.execute({ distinct: collection.collectionName, key, query: filter }, { session })`                                                            |
| `collection.findOneAndUpdate(...)`                   | `collection.execute({ findAndModify: collection.collectionName, query: ..., update: ..., new: ... }, { session })`                                        |
| `db.createCollection(name, { session })`             | `db.command({ create: name }, { session })`                                                                                                               |
| `db.renameCollection(..., { session })`              | `client.executeCommand('admin', { renameCollection: ..., to: ..., dropTarget: ... }, { session })`                                                        |
| `Model.create(attrs, { session })`                   | `Model.native().execute(...)` or `db.command(...)`, then hydrate a model manually if needed                                                               |
| `Mongo.table('users').update(...)`                   | `Mongo.collection('users').execute(...)`                                                                                                                  |

> **Tip**
> The general escape hatch is always the same:
>
> ```js picker
> await db.command(command, { session });
> ```
>
> or, when collection context is useful:
>
> ```js picker
> await collection.execute(command, { session });
> ```

---

### **7. Practical reading rules**

#### **Rule 1 — Trust the third argument, not the method signature**

A method that accepts `options = {}` is **not** automatically session-aware.

#### **Rule 2 — Cursor-backed reads are the safest high-level read paths**

These preserve execution options correctly:

* `find(...)`
* `findOne(...)` for the query phase
* `aggregate(...)`
* `watch(...)`

#### **Rule 3 — Convenience writes are the weakest surface**

The collection-level write helpers are where session loss happens most often.

#### **Rule 4 — Tooling and ORM layers are not driver-session authorities**

`Model`, `QueryBuilder`, `Schema`, and `Migrator` are useful, but when correctness depends on sessions, drop back to the raw driver path.

---

### **8. Summary**

This chapter reduces the session story of the entire RawMongo stack to one operational rule:

> **Session-correct code stays on a path that preserves `options.session` until `MongoClient.executeCommand(...)`.**

In the current source, the strongest proven paths are:

* `db.command(...)`
* `db.executeDbAdminCommand(...)`
* `admin.command(...)`
* `collection.execute(...)`
* cursor-backed `find(...)`
* cursor-backed `aggregate(...)`
* `watch(...)`

The weakest surfaces are:

* collection convenience writes,
* flattened command helpers,
* query-builder writes,
* and tooling APIs that were never designed as driver-session surfaces.

That matrix is the practical reference you should keep beside the `ClientSession` API itself.



