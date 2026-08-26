---
title: Frequently Asked Questions
description: CHAPTER 9 — Frequently Asked Questions
section: rawmongo-collection
docPath: rawmongo-collection
category: Frequently Asked Questions
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter answers the most common “how does it actually behave?” questions about RawMongo’s `Collection` layer. The focus here is runtime truth from the code, especially where behavior may differ from assumptions carried over from the official MongoDB driver or from higher-level ORM usage.

> **Note**
> For this module, the safest rule is: trust the executable code more than comments, naming, or driver expectations.

---

### **1. Core Usage Questions**

##### **1.1 Is creating a `Collection` expensive?**

No. `Db.collection(name, options)` returns `new Collection(this, name, options)`, and the `Collection` constructor only stores `db`, `collectionName`, and `options`. No command is sent when the handle is created. Real work starts only when you execute a direct helper or consume a cursor.  

##### **1.2 When should I use `Collection` instead of `Model` or `Mongo`?**

Use `Collection` when you want raw driver-style collection behavior. `Mongo` is only a lightweight factory that returns a real `Collection` instance, while `Model` routes through its underlying collection and hydrates certain helpers into model instances. In other words:

* `Collection` = direct collection API
* `Mongo` = factory for direct collection API
* `Model` = higher-level wrapper over that collection API  

##### **1.3 Does `find()` execute immediately?**

No. `Collection.find()` returns a `FindCursor`. The actual command is built and executed later, when the cursor is first consumed through `next()`, `hasNext()`, `toArray()`, or async iteration. The cursor’s `_initialize()` method is where the first `executeCommand()` call happens.  

##### **1.4 Does `findOne()` automatically close its cursor?**

Yes, on the normal success path. `findOne()` internally does `this.find(filter, options).limit(1)`, reads one result with `next()`, then calls `close()` before returning the value. There is no `try/finally`, so an exception during `next()` would bypass that explicit close. 

##### **1.5 Do `insertOne()` and `insertMany()` mutate my input document?**

Yes. `insertOne()` delegates to `insertMany([doc], options)`, and `insertMany()` assigns a new `ObjectId` directly onto any input document whose `_id` is `undefined` or `null`. That mutation happens before the command is executed. 

---

### **2. Write and Helper Behavior Questions**

##### **2.1 Is `bulkWrite()` a true server-side bulk command?**

No. In this implementation, `bulkWrite()` is a sequential JavaScript loop over the operations array. Each operation is dispatched to helpers such as `insertOne()`, `updateOne()`, `updateMany()`, `deleteOne()`, `deleteMany()`, or `replaceOne()`. It is a convenience adapter, not one wire-level bulk execution primitive.  

> **Warning**
> Treat `bulkWrite()` here as an API convenience, not as a guarantee of official-driver bulk semantics.

##### **2.2 Does `upsert()` accept raw update operators?**

No. `Collection.upsert(filter, update, options)` always wraps your payload as `{ $set: update }` and forces `upsert: true`. If you need `$inc`, `$push`, replacement-style logic, or a mixed operator document, use `updateOne()` or `updateMany()` directly. 

##### **2.3 What is the difference between `countDocuments()`, `count()`, and `exists()`?**

`countDocuments(filter, options)` builds a `count` command with `query: filter` and returns `res.n`.
`count(filter, options)` is the legacy alias: with an empty filter it routes to `estimatedDocumentCount(options)`, otherwise it routes to `countDocuments(filter, options)`.
`exists(filter)` is a boolean helper built on top of `countDocuments(filter, { limit: 1 }) > 0`.  

##### **2.4 Does `estimatedDocumentCount()` really use collection metadata?**

Not in this code. Even though the comment says it uses collection metadata rather than a query, the implementation simply returns `this.countDocuments({}, options)`. The runtime truth is an empty-filter count path. 

##### **2.5 Do `latest()` and `oldest()` use `createdAt`?**

The `Collection` helpers do not. `Collection.latest(limit)` sorts by `_id: -1`, and `Collection.oldest(limit)` sorts by `_id: 1`. That is different from the `QueryBuilder` helpers, where `latest(column = "createdAt")` and `oldest(column = "createdAt")` are column-based ordering helpers.  

##### **2.6 Are `pluck()`, `random()`, `findAllBy()`, `latest()`, and `oldest()` streaming helpers?**

No. These all materialize arrays:

* `findAllBy()` calls `.toArray()`
* `pluck()` calls `.toArray()` after projection
* `random()` calls aggregation + `.toArray()`
* `latest()` / `oldest()` call `.toArray()` after sorting and limiting

They are convenience helpers for bounded result sets, not cursor-streaming APIs. 

---

### **3. Builder and Integration Questions**

##### **3.1 What do `table()` and `query()` actually return?**

They return a `QueryBuilder`. More specifically, `Collection.table()` does `new QueryBuilder(this)`, and `query()` is an alias for `table()`. The `QueryBuilder` constructor defaults `modelClass` to `null` and `cacheEngine` to `null`, so a builder created from a plain `Collection` is not model-aware by default.  

##### **3.2 Is `Mongo.collection("users")` a different kind of object?**

No. `Mongo` is a factory. Its constructor resolves a client and db name, then returns `client.db(dbName).collection(collectionName)`. So `Mongo.collection("users")` gives you the same raw driver `Collection` type, not a wrapper around it. 

##### **3.3 Does the `Collection` layer perform validation for me?**

Not by itself. Validation is exported separately as `Validator`, while `Collection` is exported as part of the core driver layer. The `Collection` file itself is focused on command shaping, cursors, helpers, and management operations. If you need schema-style validation, that responsibility lives above this driver layer. 

---

### **4. Sessions, Change Streams, and Explain**

##### **4.1 Can I rely on sessions and transactions with every `Collection` helper?**

**⚠️ Needs verification.**
Not uniformly in this snapshot.

At the client level, `MongoClient.executeCommand(dbName, command, options)` injects session and transaction fields only when `options.session` is present in the third-argument execution-options bag. Cursor-backed paths preserve that pattern because the cursor initializes through `executeCommand(..., execOptions)`. But many direct `Collection` helpers either merge option keys into the command body or only consume a small subset of options, which means session propagation is not consistent across the whole class.  

There is also a visible implementation caveat in the session shape itself: `ClientSession.id` is already initialized as `{ id: new BSON.UUID() }`, while `executeCommand()` later injects `lsid` as `{ id: session.id }`. That creates a nested shape in code and should be treated as needing verification before relying on transaction-heavy production usage in this snapshot.  

> **Tip**
> When session routing must be exact, prefer `collection.execute(command, { session })` or cursor-backed reads where the execution-options path is explicit.

##### **4.2 When does `watch()` start doing work?**

`Collection.watch()` itself is cheap; it returns a `ChangeStream` wrapper immediately. Actual work starts later in one of two ways:

* lazy iterator mode: the first `next()`, `hasNext()`, or async iteration triggers `_initCursor()`
* event mode: adding the first `"change"` listener triggers auto-start through the `newListener` hook

That auto-start behavior is explicit in the `ChangeStream` constructor.  

##### **4.3 Does `startAfter` stay `startAfter` in `watch()`?**

No. `ChangeStream` stores `resumeToken = options.resumeAfter || options.startAfter || null`, and then `_initCursor()` writes that token back into the pipeline as `resumeAfter`. So `startAfter` is folded into the same internal resume-token path and emitted as `resumeAfter` in the `$changeStream` stage. 

##### **4.4 Can I use `explain()` on `find()` and `aggregate()` right now?**

**⚠️ Needs verification.**
`Collection.explain()` explicitly defines:

* `find(filter, options)` → `cursor.explain(verbosity)`
* `aggregate(pipeline, options)` → `cursor.explain(verbosity)`
* `count(filter, options)` → explicit explain command

The `count` path is clearly implemented in `Collection`. But the provided cursor implementation shown in this code snapshot does not surface a matching public `explain()` method, so the `find()` and `aggregate()` explain helpers should be treated as unconfirmed until that cursor-side method is present. 

The same caveat applies to `QueryBuilder.explain()`, because it also routes into `collection.find(...).explain(...)` or `collection.aggregate(...).explain(...)`. 

---

### **5. Operational Questions**

##### **5.1 Does `drop(options)` actually use the options object?**

Not effectively here. `Collection.drop(options)` forwards to `Db.dropCollection(this.collectionName, options)`, but `Db.dropCollection(name)` only accepts `name` and issues `{ drop: name }`. In the current implementation, the options object does not affect the emitted drop command.  

##### **5.2 Can I stop `chunk()` early?**

Yes, but only on the full-batch path. `chunk(size, callback)` accumulates documents from `this.find()`, calls `callback(batch)` when a batch reaches the requested size, and if that callback returns `false`, it closes the cursor and stops. The final partial batch is still delivered to the callback, but there is no second stop-check after that last callback. 

##### **5.3 Should I still use `remove()`?**

Prefer `deleteOne()` or `deleteMany()`. The code explicitly marks `remove()` as deprecated and maps it into the same shared delete path with `limit = options.justOne ? 1 : 0`. It still exists, but it is a compatibility helper, not the preferred API.  

##### **5.4 Does `renameCollection(newName, dropTarget)` behave differently from `rename(newName, options)`?**

It is only a convenience wrapper. `Collection.renameCollection(newName, dropTarget = false)` calls `rename(newName, { dropTarget })`, and `rename()` delegates to `Db.renameCollection(...)`. That db helper runs an admin command and defaults `dropTarget` to `false`.  

##### **5.5 Are Atlas Search helpers raw or normalized?**

Mixed. `createSearchIndex()` returns the first created index name, and `createSearchIndexes()` returns an array of created index names, not the full raw server reply. `dropSearchIndex()` and `updateSearchIndex()` return direct command results. `listSearchIndexes()` is aggregation-backed and materializes the results with `.toArray()`.  

##### **5.6 Is the legacy bulk API separate from `bulkWrite()`?**

Not really. `initializeOrderedBulkOp()` and `initializeUnorderedBulkOp()` return `LegacyBulkBuilder`, and when that builder has queued operations, `execute()` funnels back into `this.collection.bulkWrite(this.operations, { ordered: this.ordered, ...options })`. So the legacy builder is a compatibility adapter over the same collection bulk path.  

---

### **6. Short Answers at a Glance**

| Question                                         | Answer                                                    |
| ------------------------------------------------ | --------------------------------------------------------- |
| Is `Collection` cheap to create?                 | Yes. It is just a lightweight handle.                     |
| Does `find()` execute right away?                | No. It is lazy through `FindCursor`.                      |
| Does `findOne()` close its cursor?               | Yes on the normal success path.                           |
| Do inserts mutate input docs?                    | Yes, when `_id` is missing.                               |
| Is `bulkWrite()` one true bulk command?          | No. It is a sequential helper loop.                       |
| Does `estimatedDocumentCount()` really estimate? | No separate estimator is implemented here.                |
| Do `latest()` / `oldest()` use `createdAt`?      | No. They use `_id`.                                       |
| Are `table()` / `query()` model-aware?           | No, not by default from a plain `Collection`.             |
| Does `watch()` start only when iterated?         | Not always; the first `"change"` listener auto-starts it. |
| Is `remove()` preferred?                         | No. It is deprecated.                                     |

---

### **7. Summary**

The `Collection` FAQ comes down to four themes.

First, the class is intentionally lightweight: creating a handle is cheap, and most real work begins only when you execute a helper or consume a cursor. Second, several convenience methods are simpler than their names suggest: `estimatedDocumentCount()` is really `countDocuments({})`, `latest()` is `_id`-based, and `upsert()` is always a `$set` helper. Third, the builder and factory integrations are thin: `Mongo` returns a raw `Collection`, and `table()` / `query()` return a plain `QueryBuilder` with no model class by default. Fourth, a few areas deserve extra caution in production code: session/transaction behavior is not uniform across all helpers, and `find()` / `aggregate()` explain helpers remain unconfirmed in this snapshot.
