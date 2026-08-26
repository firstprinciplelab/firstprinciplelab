---
title:  Use Cases & Mental Model
description: CHAPTER 1 — Introduction, Use Cases & Mental Model
section: rawmongo-cursor
docPath: rawmongo/cursor
category:  Use Cases & Mental Model
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
> **Note**
> This chapter is written from the shipped `src/rawmongo/driver/cursor.js` implementation and its immediate driver integration points in the provided RawMongo source snapshot. 

### **Table of Contents**

1. [Introduction](#1-introduction)
2. [What Problem This Module Solves](#2-what-problem-this-module-solves)
3. [Public Export Overview](#3-public-export-overview)
4. [Where It Sits in RawMongo](#4-where-it-sits-in-rawmongo)
5. [When to Use It vs Not Use It](#5-when-to-use-it-vs-not-use-it)
6. [Mental Model](#6-mental-model)
7. [Lifecycle & State](#7-lifecycle--state)
8. [Quick Start](#8-quick-start)
9. [Confirmed Behaviors & Important Sharp Edges](#9-confirmed-behaviors--important-sharp-edges)
10. [Summary](#10-summary)

---

### **1. Introduction**

`cursor.js` is RawMongo’s driver-side cursor module for result-set consumption. It exports two concrete cursor types:

* `FindCursor` for `find()` operations
* `AggregationCursor` for `aggregate()` operations

Internally, both share `AbstractCursor`, an `EventEmitter`-based base class that handles lazy execution, server cursor IDs, batching, `getMore`, async iteration, optional per-document transformation, and lazy BSON materialization.

This module sits in the **public driver layer**, below RawMongo’s ORM conveniences and above the lower-level protocol/pool machinery. Developers should use it when they need **incremental result consumption**, **batch-aware reads**, **raw driver semantics**, or **fine control over cursor modifiers**.

It is not a model hydrator, not a Node stream, and not a change stream. It is the module that turns “this query returns many documents” into “consume those documents safely, lazily, and explicitly.”

---

### **2. What Problem This Module Solves**

MongoDB queries that return more than one document need more than a plain array.

##### **✔ Challenge 1 — Queries should not execute eagerly**

Creating a cursor should be cheap. The server round trip should happen only when the application actually starts consuming results.

##### **✔ Challenge 2 — Large result sets should be read in batches**

Applications need a way to read thousands of documents without forcing all of them into memory immediately.

##### **✔ Challenge 3 — Result decoding should be efficient**

RawMongo’s protocol layer can leave cursor documents as raw BSON buffers or iovec views. Something needs to deserialize them only when needed.

##### **✔ Challenge 4 — Cursor lifecycle must be explicit**

The driver must know when a cursor is still open, when it needs `getMore`, and when it should send `killCursors`.

##### **✔ Challenge 5 — Driver modifiers must remain chainable**

Batch sizing, read concern, collation, sort, limit, projection, and aggregation options should be configurable in a fluent style.

---

### **This module solves that by providing a lazy, batch-driven cursor runtime.**

##### **✓ Lazy first execution**

`find()` and `aggregate()` create cursor objects, but the initial command is not sent until consumption begins.

##### **✓ Explicit batch management**

The cursor stores the current batch, tracks the read offset, and issues `getMore` only when the local batch is exhausted.

##### **✓ On-demand BSON decode**

Documents can stay in raw BSON form until `next()` actually needs them.

##### **✓ Async iteration support**

You can use `for await...of`, `toArray()`, `forEach()`, `next()`, and `hasNext()` without building your own loop.

##### **✓ Best-effort cleanup**

`close()` marks the cursor closed and sends `killCursors` when a live server cursor ID still exists.

---

### **3. Public Export Overview**

#### **3.1 Top-Level Export Table**

| Export              | Type           | Purpose                                                 | Stable?         |
| ------------------- | -------------- | ------------------------------------------------------- | --------------- |
| `FindCursor`        | Class          | Cursor for collection `find()` results                  | ✅ Public export |
| `AggregationCursor` | Class          | Cursor for collection or database `aggregate()` results | ✅ Public export |
| `AbstractCursor`    | Internal class | Shared batching, iteration, decode, and lifecycle logic | ❌ Not exported  |

#### **3.2 One-Sentence Summary of Each Export**

##### **`FindCursor`**

Use this for raw driver-style `find()` result traversal with find-specific modifiers like `sort()`, `limit()`, `skip()`, `project()`, and `count()`.

##### **`AggregationCursor`**

Use this for raw driver-style aggregation result traversal with pipeline storage and aggregate-specific command building.

##### **`AbstractCursor`**

This is the internal engine both public cursor classes inherit from. It is important for understanding behavior, but it is **not** part of the stable public API surface.

---

### **4. Where It Sits in RawMongo**

`cursor.js` is not the entry point of the driver. It is the **result-consumption layer**.

#### **4.1 Primary Integration Points**

| Adjacent Module | Relationship to `cursor.js`                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------- |
| `Collection`    | `collection.find()` returns `FindCursor`; `collection.aggregate()` returns `AggregationCursor`    |
| `Db`            | `db.aggregate()` returns an `AggregationCursor` configured for database-level aggregation         |
| `MongoClient`   | `executeCommand()` performs the actual command execution and injects session/transaction metadata |
| `ChangeStream`  | Uses `AggregationCursor` internally as the underlying polling cursor                              |
| `Model`         | `Model.native()` gives access to a raw `Collection`, which then returns these cursor types        |

#### **4.2 Layer Position**

```text picker
MongoClient
   │
   ├── Db
   │    └── Collection
   │          ├── find()      ──> FindCursor
   │          └── aggregate() ──> AggregationCursor
   │
   ├── Db.aggregate()         ──> AggregationCursor
   └── ChangeStream           ──> AggregationCursor (internal use)
```

#### **4.3 What This Module Returns**

This module returns **plain BSON-deserialized JavaScript documents** or transformed values produced by `map(fn)`.

It does **not**:

* hydrate ORM models
* wrap documents in special result objects
* emit change notifications
* expose raw wire-protocol batches to consumers

---

### **5. When to Use It vs Not Use It**

#### **5.1 Use It When**

| Scenario                                     | Why this module fits                                                      |
| -------------------------------------------- | ------------------------------------------------------------------------- |
| You need to stream through many documents    | It reads batch-by-batch instead of forcing immediate full materialization |
| You want `for await...of` over query results | Async iteration is built in                                               |
| You need batch sizing or read modifiers      | Cursor modifiers are chainable                                            |
| You want raw driver behavior                 | This is below `Model` and `QueryBuilder` abstractions                     |
| You need explicit close control              | `close()` is part of the cursor lifecycle                                 |

#### **5.2 Prefer Another RawMongo Module When**

| Goal                                    | Prefer                            | Reason                                                              |
| --------------------------------------- | --------------------------------- | ------------------------------------------------------------------- |
| Fetch exactly one document              | `Collection.findOne()`            | Simpler lifecycle; it closes its own temporary cursor               |
| Work with hydrated models               | `Model.query()` or `QueryBuilder` | Higher-level API and model hydration                                |
| React to database changes as events     | `ChangeStream`                    | That module adds evented consumption and resume-token tracking      |
| Run database/admin commands             | `Db` or `Admin`                   | Cursors are for result traversal, not general command orchestration |
| You want a shell-like collection helper | `Mongo`                           | That module gives quick access to raw collections                   |

#### **5.3 Anti-Patterns**

Do **not** choose this module when:

* you only need a one-document lookup
* you want event-driven change delivery
* you expect a Node `Readable` stream
* you want ORM hydration by default
* you need a guaranteed cursor-level `explain()` API in this source snapshot

---

### **6. Mental Model**

The easiest way to think about RawMongo cursors is:

> **A cursor is a small state machine that delays the first command, holds a batch, fetches more when needed, and closes itself when the server says there is nothing left.**

#### **6.1 Core Algorithm**

1. A cursor instance is created with:

   * a `client`
   * a `namespace`
   * query/pipeline data
   * an `options` object

2. At creation time:

   * no command has run yet
   * `id` is `null`
   * `batch` is empty
   * `executed` is `false`

3. On first consumption:

   * `_initialize()` builds the real command
   * the command is executed with `lazyDocuments: true`
   * `firstBatch` and server cursor `id` are stored

4. Each `next()` call:

   * reads from the current batch
   * deserializes BSON if the document is still raw
   * applies the optional transform set by `map(fn)`

5. When the local batch is exhausted:

   * `_getMore()` runs if the server cursor `id` is still live

6. When the server cursor ID becomes `0`:

   * the cursor marks itself closed
   * further reads return `null`

#### **6.2 ASCII Flow Diagram**

```text picker
Collection.find() / Collection.aggregate() / Db.aggregate()
                        │
                        v
            FindCursor / AggregationCursor
                        │
                        │  first next() / hasNext() / toArray() / forEach() / for await
                        v
                   _initialize()
                        │
                        v
      client.executeCommand(dbName, cmd, { ...options, lazyDocuments: true })
                        │
                        v
              response.cursor.firstBatch + id
                        │
                        v
                    next()
               ┌────────┴────────┐
               │                 │
               v                 v
      local batch has docs   local batch empty
               │                 │
               v                 v
   BSON.deserialize if raw      _getMore()
               │                 │
               v                 v
      optional map(fn)      response.cursor.nextBatch
               │                 │
               └────────┬────────┘
                        v
               id == 0 ? closed : continue
```

#### **6.3 Why Lazy BSON Matters Here**

This module always executes cursor commands with `lazyDocuments: true`.

That means the lower protocol layer is allowed to leave cursor batch documents as raw BSON `Buffer` objects, or as iovec-style split views, until `next()` actually consumes a document.

The result is a clear division of work:

* protocol/pool layer: frame and transport the reply efficiently
* cursor layer: turn each document into a JavaScript object only when the application reads it

#### **6.4 Why `map(fn)` Lives on the Cursor**

In this implementation, `map(fn)` is not an array helper. It stores a single transform function in `_transform`, and that function is applied **inside `next()`**.

That means the transform participates in:

* manual `next()`
* `for await...of`
* `toArray()`
* `forEach()`
* `itcount()` indirectly

This design keeps transformation lazy and per-document.

---

### **7. Lifecycle & State**

#### **7.1 User-Relevant State Fields**

| Field                           | Meaning                                                | Initial Value                |
| ------------------------------- | ------------------------------------------------------ | ---------------------------- |
| `client`                        | Driver client used for command execution               | constructor argument         |
| `namespace`                     | Namespace string, usually `db.collection`              | constructor argument         |
| `options`                       | Mutable options object used by modifiers and execution | constructor argument or `{}` |
| `id`                            | Server cursor ID                                       | `null`                       |
| `batch`                         | Current in-memory batch                                | `[]`                         |
| `_batchIndex`                   | Offset inside `batch`                                  | `0`                          |
| `executed`                      | Whether the first command has already been sent        | `false`                      |
| `isClosed`                      | Whether the cursor is marked closed                    | `false`                      |
| `_transform`                    | Optional document transform function                   | `null`                       |
| `_bsonSlab` / `_bsonSlabOffset` | Scratch space for small iovec merges                   | `null` / `0`                 |

#### **7.2 State Transitions**

```text picker
fresh
  └── executed = false, id = null, batch = []

fresh
  └── first consumption
        └── initialized/open
              ├── firstBatch loaded
              ├── id may be live or 0
              └── batch drained by next()

initialized/open
  └── local batch exhausted
        └── _getMore()
              ├── new nextBatch
              └── or id becomes 0

exhausted/closed
  └── next() returns null
```

#### **7.3 Resource Ownership**

The cursor owns:

* its local batch state
* its server cursor ID lifecycle
* the responsibility to send `killCursors` on `close()` when possible

It does **not** own:

* the `MongoClient`
* the connection pool
* the database
* the collection

Closing a cursor does **not** close the client.

---

### **8. Quick Start**

#### **8.1 Minimal Raw `find()` Cursor**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const cursor = client
  .db()
  .collection('users')
  .find({ active: true }, { batchSize: 100 })
  .sort({ createdAt: -1 })
  .limit(10);

try {
  for await (const doc of cursor) {
    console.log(doc.email);
  }
} finally {
  await cursor.close();
  await client.close();
}
```

##### **Expected Behavior**

* `find()` creates the cursor object immediately.
* The actual `find` command is sent only when the loop begins.
* Documents are returned one at a time.
* The cursor fetches more batches only if needed.

---

#### **8.2 Minimal Aggregation Cursor**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const pipeline = [
  { $match: { status: 'paid' } },
  { $group: { _id: '$customerId', total: { $sum: '$amount' } } }
];

const cursor = client
  .db()
  .collection('orders')
  .aggregate(pipeline, { batchSize: 500 });

const results = await cursor.toArray();

console.log(results);
await client.close();
```

##### **Expected Behavior**

* The cursor stores the pipeline.
* `toArray()` consumes the entire cursor.
* All remaining documents are materialized into memory before the promise resolves.

> **Warning**
> `toArray()` is convenient, but it defeats incremental consumption. Use async iteration for very large result sets.

---

#### **8.3 Higher-Level Escape Hatch via `Model.native()`**

This is still a cursor example, but it shows how the module integrates with the ORM layer without becoming an ORM API.

```js picker
import { MongoClient, Model } from '#rawmongo';

class User extends Model {}

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const emails = await User
  .native()
  .find({ active: true })
  .project({ email: 1, _id: 0 })
  .map(doc => doc.email)
  .toArray();

console.log(emails);
await client.close();
```

##### **Why This Works**

* `MongoClient.connect()` wires the client into the higher-level layer.
* `Model.native()` returns the raw `Collection`.
* `Collection.find()` returns a `FindCursor`.
* `map(fn)` transforms each document lazily before `toArray()` collects the results.

> **Tip**
> This is the cleanest way to “drop down” from models to raw driver cursors without bypassing RawMongo entirely.

---

### **9. Confirmed Behaviors & Important Sharp Edges**

#### **9.1 Confirmed Behaviors**

##### **✅ Execution is lazy**

No initial command is sent at cursor construction time. The first command happens on first consumption.

##### **✅ `next()` returns `null` on exhaustion**

This module uses `null` as the exhausted sentinel for manual reads.

##### **✅ `hasNext()` can perform I/O**

If the current batch is empty and the server cursor is still live, `hasNext()` will call `_getMore()`.

##### **✅ Modifier methods are chainable**

Methods like `batchSize()`, `maxTimeMS()`, `sort()`, `limit()`, `project()`, and `allowDiskUse()` return `this`.

##### **✅ `close()` is best effort**

If `killCursors` fails, the error is ignored. The cursor still marks itself closed.

##### **✅ `FindCursor.count()` and `size()` run separate commands**

They are not derived from already buffered cursor documents.

##### **✅ This is a raw-document API**

The module returns plain JavaScript documents after BSON deserialization, unless you apply a transform.

##### **✅ The class hierarchy is `EventEmitter`-based**

But that does **not** mean this file emits useful cursor lifecycle or document events.

#### **9.2 Important Sharp Edges in This Source Snapshot**

> **Warning**
> The following items are not guesses. They are direct consequences of the current implementation.

##### **1. `isClosed()` collides with the `isClosed` boolean field**

The instance field `this.isClosed = false` shadows the prototype method `isClosed()`. In practice, `cursor.isClosed()` is not callable as a method on normal instances.

##### **2. There is no cursor-level `explain()` method here**

Adjacent modules call `cursor.explain(...)`, but `cursor.js` itself does not define it. Treat cursor-level `explain()` support as absent in this source snapshot.

##### **3. `FindCursor.count()` does not forward `session` through execution options**

The method spreads `this.options` into the count command object, but calls `client.executeCommand(dbName, cmd)` without passing `options.session`. That means iteration is session-aware, but `count()`/`size()` are not safely aligned with that behavior.

##### **4. `AggregationCursor` strips `noCursorTimeout`**

`_buildAggCommand()` removes `noCursorTimeout` from `options` and does not forward it elsewhere. In this file, that option has no effect.

##### **5. `rewind()` only works before the cursor is closed**

If the cursor is already closed or exhausted, `rewind()` throws `Error('Cursor is closed')`.

##### **6. `map(fn)` is a single transform slot**

Calling `map()` again overwrites the previous transform. It does not compose a pipeline of transforms.

##### **7. `itcount()` depends on truthy `next()` results**

Because it loops with `while (await this.next())`, a transform that returns `0`, `false`, `''`, or `null` can make `itcount()` stop early.

##### **8. Inputs are stored by reference**

`options` is stored directly, and modifier methods mutate it. `FindCursor.clone()` and `AggregationCursor.clone()` are shallow, not deep.

---

### **10. Summary**

`cursor.js` is RawMongo’s batch-aware, async-iterable result-consumption layer for `find()` and `aggregate()` operations.

It gives you:

* lazy first execution
* explicit server cursor lifecycle
* incremental `getMore`
* lazy BSON deserialization
* fluent driver modifiers
* multiple consumption styles

It does **not** try to be:

* an ORM abstraction
* a change stream
* a Node stream
* a lifecycle event bus

That clarity is the module’s strength. It keeps cursor behavior explicit, close to MongoDB semantics, and efficient enough to sit directly on top of RawMongo’s pool and protocol layers.

The next chapter will cover the **exhaustive API reference** for `FindCursor`, `AggregationCursor`, and the important internal machinery in `AbstractCursor`.
