---
title: Use Cases & Mental Model
description: CHAPTER 1 — Introduction, Use Cases & Mental Model
section: rawmongo-collection
docPath: rawmongo-collection
category: Use Cases & Mental Model
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **Table of Contents**

1. [Introduction](#1-introduction)
2. [What Problem This Module Solves](#2-what-problem-this-module-solves)
3. [Public Surface at a Glance](#3-public-surface-at-a-glance)
4. [When to Use It vs Not Use It](#4-when-to-use-it-vs-not-use-it)
5. [Mental Model](#5-mental-model)
6. [Resource Ownership & Lifecycle](#6-resource-ownership--lifecycle)
7. [Quick Start](#7-quick-start)
8. [Critical Behavior Notes](#8-critical-behavior-notes)
9. [Summary](#9-summary)

---

### **1. Introduction**

`Collection` is RawMongo’s driver-facing handle for one MongoDB namespace. It is exported as part of the package’s core driver layer, created by `Db.collection(name)`, and used as the primary surface for collection-scoped work: CRUD operations, cursor-based reads, change streams, index management, collection statistics, Atlas Search helpers, sharding helpers, legacy compatibility helpers, and a bridge into the ORM-style `QueryBuilder`. The handle itself is lightweight: it stores `db`, `collectionName`, and `options`, plus convenience accessors for `client` and `dbName`. It does **not** own the connection lifecycle.   

This module is the right choice when you want **collection-level control** without stepping all the way up into `Model`, and without staying all the way down at raw `MongoClient.executeCommand()`. It sits in the middle of the RawMongo stack: above `MongoClient`/`Db` command transport, below `Model`, and directly adjacent to `FindCursor`, `AggregationCursor`, `ChangeStream`, and `QueryBuilder`.     

> **Note**
> `Collection` itself is **not** an `EventEmitter`. Evented behavior lives in adjacent types such as `ChangeStream` and the cursor classes. `Collection.watch()` returns a `ChangeStream`; `find()` and `aggregate()` return cursor objects.   

---

### **2. What Problem This Module Solves**

Applications rarely want to handcraft every MongoDB command document, but they also do not always want full model hydration, schema rules, or ORM conventions.

`Collection` solves that middle-layer problem by giving you a **namespace-aware command surface** with three important qualities:

##### **Collection context is automatic**

Once you have a handle, every method already knows:

* which database it belongs to
* which collection name it targets
* which client ultimately executes the command

That removes repetitive command boilerplate such as manually adding the collection name to each command. 

##### **Reads are cursor-first, not array-first**

`find()` and `aggregate()` return dedicated cursor types rather than materializing results immediately. That gives you async iteration, `toArray()`, batching, `getMore`, and explicit cursor cleanup. The actual network command is deferred until the cursor is first consumed.  

##### **Writes are normalized into small result objects**

Many write helpers do not return raw server replies. Instead, they normalize them into acknowledged/count/id shapes that are convenient for application code. `insertOne()`, `insertMany()`, `updateOne()`, `updateMany()`, `replaceOne()`, `deleteOne()`, `deleteMany()`, and `bulkWrite()` all do this to varying degrees. 

##### **It bridges to both low-level and higher-level APIs**

At the low end, it can issue collection-scoped commands and return cursors or normalized result objects. At the higher end, `table()` and `query()` create a `QueryBuilder`, and RawMongo’s `Mongo` facade can return a real `Collection` instance directly. `Model` also delegates many static operations to an underlying `Collection`.    

#### **Normalized vs Raw Behavior**

| Operation family                                                    | What you get back         | Notes                                                       |
| ------------------------------------------------------------------- | ------------------------- | ----------------------------------------------------------- |
| `find()`, `aggregate()`                                             | cursor objects            | Lazy, stream-like access                                    |
| `findOne()`                                                         | one document or `null`    | Uses a temporary cursor and closes it                       |
| `distinct()`, `countDocuments()`                                    | extracted values / counts | Returns `res.values` or `res.n`                             |
| insert/update/delete helpers                                        | normalized result objects | Not raw command documents                                   |
| `findOneAndUpdate()` / `findOneAndDelete()` / `findOneAndReplace()` | document by default       | Raw command result only when `includeResultMetadata` is set |
| many index / stats / sharding helpers                               | delegated command results | Often returned raw from `Db` or `executeCommand()`          |

This mix is deliberate in code, and it is one of the defining traits of the module.  

---

### **3. Public Surface at a Glance**

#### **Top-Level Export Table**

| Export       | Type  | Purpose                                | Stable?     |
| ------------ | ----- | -------------------------------------- | ----------- |
| `Collection` | class | Public driver-facing collection handle | ✅ Confirmed |

#### **Important Same-File Internals**

| Symbol              | Type  | Purpose                                                                                         | Stable?                       |
| ------------------- | ----- | ----------------------------------------------------------------------------------------------- | ----------------------------- |
| `LegacyBulkBuilder` | class | Compatibility builder returned by `initializeOrderedBulkOp()` and `initializeUnorderedBulkOp()` | Internal / compatibility-only |
| `LegacyBulkFind`    | class | Fluent helper returned by `LegacyBulkBuilder.find(query)`                                       | Internal / compatibility-only |

Only `Collection` is exported from this file. The legacy bulk helper classes are **not** exported directly, but public methods instantiate and return them. That makes them user-reachable behavior, without making them top-level stable exports. 

> **Tip**
> This file is broader than a strict CRUD wrapper. It includes driver-style operations, shell-style helpers, Atlas Search helpers, sharding passthroughs, legacy methods, and a query-builder bridge in one class. 

---

### **4. When to Use It vs Not Use It**

#### **Use `Collection` when…**

| Scenario                                                    | Why `Collection` fits                                         |
| ----------------------------------------------------------- | ------------------------------------------------------------- |
| You need raw-ish CRUD on one collection                     | It exposes direct document operations without model hydration |
| You want cursor control                                     | `find()` and `aggregate()` return dedicated cursor types      |
| You want a collection-scoped change stream                  | `watch()` returns a `ChangeStream`                            |
| You want index/search/stats helpers close to the collection | The class includes collection-level management methods        |
| You want a fluent builder without a model class             | `table()` / `query()` return `QueryBuilder(this)`             |

#### **Prefer another RawMongo module when…**

| Need                                                        | Better choice         | Why                                                            |
| ----------------------------------------------------------- | --------------------- | -------------------------------------------------------------- |
| Connect, close, pool, start sessions                        | `MongoClient`         | Connection lifecycle lives there                               |
| Database-scoped commands and collection discovery           | `Db`                  | `Db` owns database-level operations                            |
| Admin database commands                                     | `Admin`               | Server-level admin surface                                     |
| Hydrated model instances, defaults, relations, schema hooks | `Model`               | Higher-level ORM behavior                                      |
| Global collection access after client wiring                | `Mongo`               | Returns a real `Collection` handle from shared client/db state |
| Deployment-time schema/index migration flow                 | `Schema` / `Migrator` | Operational tooling, not runtime collection work               |

These boundaries are visible in the code: `Db.collection()` constructs `Collection`, `MongoClient` owns command execution and session injection, `Mongo` returns a `Collection`, `QueryBuilder` accepts a `Collection`, and `Model` routes many static helpers back through its underlying `Collection`.     

#### **Do not choose `Collection` for these assumptions**

##### **Assumption: “`bulkWrite()` means one server-side bulk command.”**

Not in this implementation. `bulkWrite()` loops through the operations array in JavaScript and calls the underlying helper methods one by one. That means it is a sequential adapter, not a single wire-level bulk command executor. 

##### **Assumption: “`estimatedDocumentCount()` uses a distinct metadata estimator.”**

Not here. The method simply calls `countDocuments({}, options)`. The comment says it uses metadata, but the runtime implementation delegates to the same count path with an empty query. 

##### **Assumption: “`table()` returns hydrated model results.”**

It does not. `Collection.table()` creates `new QueryBuilder(this)`, and `QueryBuilder` defaults `modelClass` to `null`. That means collection-driven builder queries return raw documents/values unless you work through `Model` instead.  

---

### **5. Mental Model**

#### **5.1 The handle is cheap**

Creating a collection handle is local object construction:

```js picker
const users = db.collection("users");
```

`Db.collection(name, options)` just returns `new Collection(this, name, options)`. No server round trip happens at handle creation time. The handle simply captures database context and collection name.  

#### **5.2 The object’s state is very small**

The constructor stores:

* `db`
* `collectionName`
* `options`

and exposes:

* `client`
* `dbName`

through getters. Within this file, methods construct command behavior from method arguments, not from persistent handle state. In practice, `this.options` is stored but not actively consumed by the methods shown here. 

#### **5.3 Reads split into cursor objects**

`find()` and `aggregate()` do **not** run immediately. They allocate `FindCursor` or `AggregationCursor`, passing:

* the client
* the fully qualified namespace
* the filter or pipeline
* the per-call options

The actual wire command is assembled and executed later by cursor initialization. The cursor layer owns batching, `getMore`, lazy BSON deserialization, async iteration, `toArray()`, `forEach()`, and `close()`.  

#### **5.4 Direct helpers build commands in place**

Write helpers and many management helpers construct MongoDB command documents directly inside the `Collection` method, then call either:

* `this.execute(command, options)`
* `this.client.executeCommand(dbName, command)`

That makes `Collection` the layer where command shape is normalized for application use. 

#### **5.5 Change streams are a wrapper around aggregation**

`watch()` returns `new ChangeStream(this, pipeline, options)`. The `ChangeStream` implementation then builds a `$changeStream` pipeline and, for collection-scoped watches, reuses `Collection.aggregate(...)` under the hood. The change stream supports both async iteration and event-emitter consumption, and it updates its `resumeToken` when change documents arrive.  

#### **5.6 `table()` and `query()` are bridges, not a mode switch**

`table()` returns `new QueryBuilder(this)`, and `query()` is just an alias. This does not convert the collection into a model-aware repository. It simply gives you a fluent builder starting from this collection handle. Because no model class is supplied at this entry point, the builder stays collection-centric.  

#### **ASCII Flow Diagram**

```text picker
Db.collection("users")
        │
        ▼
   Collection handle
   (db + collectionName)
        │
        ├── find(filter, options)
        │       ▼
        │   FindCursor
        │       ▼
        │   client.executeCommand(...)
        │       ▼
        │   next() / toArray() / close()
        │
        ├── aggregate(pipeline, options)
        │       ▼
        │   AggregationCursor
        │       ▼
        │   client.executeCommand(...)
        │
        ├── watch(pipeline, options)
        │       ▼
        │   ChangeStream
        │       ▼
        │   collection.aggregate([$changeStream, ...])
        │
        ├── insert/update/delete/stats/index helpers
        │       ▼
        │   command object + execute()
        │       ▼
        │   normalized result or delegated command result
        │
        └── table() / query()
                ▼
            QueryBuilder
                ▼
        collection.find()/aggregate()/writes
```

#### **Integration Points**

| Adjacent module                    | Relationship                                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------------- |
| `Db`                               | Creates the handle and owns many delegated collection/database operations              |
| `MongoClient`                      | Executes commands, injects session/transaction metadata when the option bag reaches it |
| `FindCursor` / `AggregationCursor` | Own lazy execution, batching, and cursor lifecycle                                     |
| `ChangeStream`                     | Wraps collection aggregation for watch behavior                                        |
| `QueryBuilder`                     | Fluent API starting from this collection                                               |
| `Mongo`                            | Convenience factory that returns a real `Collection`                                   |
| `Model`                            | Higher-level layer that forwards many static methods to an underlying `Collection`     |

      

---

### **6. Resource Ownership & Lifecycle**

`Collection` is **not** the owner of transport resources. It is a context object that creates or delegates to resource-owning types.

#### **Ownership Table**

| Resource                           | Created by                   | Owned by             | Cleanup responsibility             |
| ---------------------------------- | ---------------------------- | -------------------- | ---------------------------------- |
| `Collection` handle                | `Db.collection()`            | caller               | none                               |
| `FindCursor` / `AggregationCursor` | `find()` / `aggregate()`     | caller               | close explicitly if not exhausting |
| temporary cursor in `findOne()`    | `findOne()`                  | method-local         | auto-closed by `findOne()`         |
| `ChangeStream`                     | `watch()`                    | caller               | close explicitly                   |
| `ClientSession`                    | `MongoClient.startSession()` | caller               | `endSession()`                     |
| connections / pool                 | `MongoClient.connect()`      | `MongoClient` / pool | `client.close()`                   |

`findOne()` is unusually convenient here: it builds a cursor, limits it to one document, reads one result, then closes the cursor before returning. That predictable cleanup behavior does **not** apply to cursors you create directly with `find()` or `aggregate()`.     

> **Warning**
> If you use `find()` or `aggregate()` directly and stop consuming early, close the cursor yourself. The cursor implementation issues `killCursors` when it still has a live cursor id. 

> **Note**
> `ChangeStream` has its own lifecycle. It can be consumed via `await stream.next()` / `for await...of` or via `'change'` events, and `close()` emits `'close'`. 

---

### **7. Quick Start**

#### **7.1 Minimal raw/native usage**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const db = client.db();                  // default DB from URL
const users = db.collection("users");    // lightweight handle

const doc = { email: "ada@example.com", role: "admin" };

// insertOne() delegates to insertMany(), which assigns _id if missing
const insertResult = await users.insertOne(doc);

const found = await users.findById(insertResult.insertedId);

const recentAdmins = await users
  .find({ role: "admin" })
  .sort({ _id: -1 })
  .limit(10)
  .toArray();

console.log({
  assignedIdOnInputDoc: doc._id,
  insertedId: insertResult.insertedId,
  found,
  recentAdminsCount: recentAdmins.length,
});

await client.close();
```

##### **Expected behavior**

* `db.collection("users")` only creates a handle.
* `insertOne()` returns `{ acknowledged, insertedId }`.
* The original `doc` object now has `_id` if it did not have one already.
* `find()` returns a cursor; `.toArray()` materializes it.
* `client.close()` closes the underlying pool.   

#### **7.2 Collection + fluent builder usage**

```js picker
import { MongoClient, Mongo } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

// MongoClient.connect() wires Mongo to the same client and default DB
const emails = await Mongo
  .collection("users")
  .table()
  .where("role", "admin")
  .orderBy("_id", "desc")
  .pluck("email");

console.log(emails);

await client.close();
```

##### **Expected behavior**

* `Mongo.collection("users")` returns a real driver `Collection`.
* `table()` creates a `QueryBuilder` over that collection.
* Because this path starts from `Collection.table()`, results are builder/raw-document oriented, not model-hydrated.    

#### **7.3 Collection-scoped change stream**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const users = client.db().collection("users");

const stream = users.watch();

for await (const change of stream) {
  console.log("change:", change);
  break; // demo only
}

await stream.close();
await client.close();
```

This is the collection entry point for change streams. The returned object is a `ChangeStream`, not a cursor.  

---

### **8. Critical Behavior Notes**

#### **8.1 `find()` and `aggregate()` are lazy**

Calling `find()` or `aggregate()` does not execute a server command immediately. The cursor performs initialization on first consumption (`next()`, `hasNext()`, `toArray()`, `forEach()`, async iteration). That is the correct mental model for performance and error timing.  

#### **8.2 `insertOne()` and `insertMany()` mutate input documents**

If a document has `_id === undefined` or `_id === null`, `insertMany()` assigns `new ObjectId()` directly onto the original object. Since `insertOne()` delegates to `insertMany([doc], options)`, it inherits the same mutation. 

#### **8.3 `bulkWrite()` is a sequential adapter**

The implementation iterates over `operations` with a `for` loop and dispatches to `insertOne`, `updateOne`, `updateMany`, `deleteOne`, `deleteMany`, or `replaceOne` one at a time. This is useful compatibility behavior, but it is not the same as issuing one server-side bulk command. 

#### **8.4 Session/transaction propagation is not uniform**

`MongoClient.executeCommand()` injects `lsid`, `txnNumber`, `autocommit`, and `startTransaction` only when `options.session` reaches it in the **execution options bag**. Cursor paths do pass their options bag through the cursor layer to `executeCommand()`. Many direct `Collection` helpers instead merge `options` into the command document or ignore most options entirely, which means `session` is not forwarded consistently across the class. This matters for transactional code.   

#### **8.5 `estimatedDocumentCount()` does not match its own comment**

The comment says it uses collection metadata rather than a query. The code simply returns `this.countDocuments({}, options)`. Document the runtime truth, not the comment. 

#### **8.6 `Collection.explain()` has a visible caveat**

`Collection.explain().find()` and `.aggregate()` delegate to `cursor.explain(verbosity)`, but no `explain()` method is visible in the provided `AbstractCursor`, `FindCursor`, or `AggregationCursor` implementation.
**⚠️ Needs verification:** treat those two paths as incomplete until the cursor implementation confirms them. The `count` explain path is explicit in `Collection` itself and does not have this gap.  

#### **8.7 The handle’s stored `options` are not automatic per-operation defaults**

The constructor stores `options`, but methods shown in this file do not read `this.options` when building commands. Prefer per-call options over expecting collection-handle options to cascade automatically. 

> **Warning**
> If you are choosing between `Collection` and `Model`, this is one of the key differences: `Collection` is intentionally thin and command-oriented. It does not add schema validation, relation hydration, or model-aware result wrapping by itself.  

---

### **9. Summary**

`Collection` is RawMongo’s collection-scoped workhorse: a lightweight handle created by `Db`, executed through `MongoClient`, read through cursor types, watched through `ChangeStream`, and optionally bridged into `QueryBuilder`. It is the right layer when you want driver-style collection control with convenience wrappers, but without full ORM behavior. Its biggest strengths are namespace-aware CRUD, lazy cursor reads, broad collection management coverage, and easy interoperability with both `Mongo` and `Model`. Its biggest correctness caveats are uneven option/session forwarding across helpers, a sequential `bulkWrite()` implementation, and the visible `estimatedDocumentCount()` / `explain()` mismatches noted above. 
