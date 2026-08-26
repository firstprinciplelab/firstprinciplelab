---
title:  Routing
description: CHAPTER 9 — Cross-Module Command Routing and Option Propagation
section: rawmongo-pool
docPath: rawmongo/pool/routing
category: Routing
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`pool.js` is not where most caller-facing behavior is decided. In practice, the most important question is this:

**Which higher-level driver methods actually reach `MongoClient.executeCommand(dbName, command, options)` with a real `options` object?**

That question determines whether the pool-bound command gets:

* `$db` injection,
* `lsid` injection,
* transaction fields,
* cursor `lazyDocuments: true`,
* or none of the above.

This chapter maps that routing precisely from source.

---

### **1. The One Canonical Pool Router**

#### **✅ Confirmed**

There is exactly one normal driver path that shapes a command before it hits the pool:

```js picker
MongoClient.executeCommand(dbName, command, options = {})
```

That method:

1. acquires a pooled connection,
2. builds `finalCommand = { ...command, $db: dbName }`,
3. injects `lsid` when `options.session` exists,
4. injects `txnNumber`, `autocommit`, and first-command `startTransaction` when the session is in a transaction,
5. calls `conn.command(finalCommand, options)`,
6. releases the connection in `finally`.

**Source:** `mongo_client.js:128–160`

> **Note**
> From the pool’s point of view, every higher-level API surface reduces to whether it eventually calls `executeCommand()` with a meaningful second `options` argument.

---

### **2. The Three Option-Propagation Patterns**

Almost every adjacent module falls into one of three source patterns.

#### **Pattern A — Separate execution options are preserved**

```js picker
client.executeCommand(dbName, command, options)
```

This is the only pattern that allows `MongoClient.executeCommand()` to see `options.session` and inject `lsid` / transaction fields.

Examples:

* `Db.command()` — `db.js:121–124`
* `Db.executeDbAdminCommand()` — `db.js:142–143`
* `Collection.execute()` — `collection.js:33–35`
* `Admin.command()` — `admin.js:23–25`

#### **Pattern B — options are merged into the command body**

```js picker
const cmd = { ..., ...options };
return this.execute(cmd);      // or this.command(cmd)
```

In this pattern, the caller’s options are no longer a separate execution-options object. If `session` was present, it becomes just another command field named `session`; `MongoClient.executeCommand()` does **not** see it in `options.session`, so normal session injection does not happen.

Examples appear throughout `Collection` and `Db`.

#### **Pattern C — only a selected subset is forwarded**

```js picker
return this.execute(cmd, { documents, identifier });
```

This preserves only the explicit subset placed in the second argument. Any other original options are dropped unless the method also copied them into the command body.

---

### **3. Routing Matrix by Driver Surface**

#### **3.1 Core pass-through surfaces**

| Surface                        | Route to pool                                                   | Separate execution options? | Session / txn injection available? | Source                    |
| ------------------------------ | --------------------------------------------------------------- | --------------------------- | ---------------------------------- | ------------------------- |
| `MongoClient.executeCommand()` | direct                                                          | Yes                         | Yes                                | `mongo_client.js:128–160` |
| `Db.command()`                 | `client.executeCommand(this.databaseName, command, options)`    | Yes                         | Yes                                | `db.js:121–124`           |
| `Db.executeDbAdminCommand()`   | `client.executeCommand('admin', command, options)`              | Yes                         | Yes                                | `db.js:142–143`           |
| `Collection.execute()`         | `client.executeCommand(this.db.databaseName, command, options)` | Yes                         | Yes                                | `collection.js:33–35`     |
| `Admin.command()`              | `client.executeCommand('admin', command, options)`              | Yes                         | Yes                                | `admin.js:23–25`          |

These are the **escape hatches** that preserve the pool-facing execution path cleanly.

---

#### **3.2 Cursor-backed surfaces**

| Surface                  | Route to pool                                                  | Separate execution options?     | Session / txn injection available? | Known shaping                                          |
| ------------------------ | -------------------------------------------------------------- | ------------------------------- | ---------------------------------- | ------------------------------------------------------ |
| `Collection.find()`      | builds `FindCursor`                                            | Yes, during cursor init/getMore | Yes                                | command builder strips `session` from command body     |
| `Collection.aggregate()` | builds `AggregationCursor`                                     | Yes, during cursor init/getMore | Yes                                | command builder strips `session` and `noCursorTimeout` |
| `Db.aggregate()`         | builds `AggregationCursor` with `{ ...options, aggregate: 1 }` | Yes                             | Yes                                | DB-level aggregate is forced to `aggregate: 1`         |
| `ChangeStream`           | builds `AggregationCursor` internally                          | Yes                             | Yes                                | inherits aggregation cursor behavior                   |

**Source:** `collection.js:41–55`, `cursor.js:163–216`, `cursor.js:350–360`, `cursor.js:382–392`, `db.js:243–246`, `change_stream.js:39–86`

> **Tip**
> Cursor initialization and `getMore` are the main high-level paths that intentionally preserve execution options **and** add `lazyDocuments: true` before work reaches the pool.

---

### **4. Session and Transaction Propagation Map**

This section answers the most important adjacent-module question for `pool.js`:

**Will `options.session` survive all the way to `MongoClient.executeCommand()` as a real execution option?**

#### **4.1 Reliable session-aware paths**

| API family                                                 | Session reaches `executeCommand(..., options)`? | Why                                                          |
| ---------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| `Db.command(command, { session })`                         | Yes                                             | separate `options` forwarded                                 |
| `Collection.execute(command, { session })`                 | Yes                                             | separate `options` forwarded                                 |
| `Admin.command(command, { session })`                      | Yes                                             | separate `options` forwarded                                 |
| `Collection.find(filter, { session })`                     | Yes                                             | cursor `_initialize()` / `_getMore()` forward copied options |
| `Collection.aggregate(pipeline, { session })`              | Yes                                             | aggregation cursor forwards copied options                   |
| `Db.aggregate(pipeline, { session })`                      | Yes                                             | DB aggregation cursor forwards copied options                |
| `ChangeStream` created with `{ session }`                  | Yes                                             | uses `AggregationCursor` internally                          |
| `ClientSession.commitTransaction()` / `abortTransaction()` | Yes                                             | both call `executeCommand("admin", ..., { session: this })`  |

**Source:** `mongo_client.js:128–160`, `collection.js:33–35`, `collection.js:41–55`, `cursor.js:163–216`, `db.js:121–124`, `db.js:243–246`, `admin.js:23–25`, `change_stream.js:39–86`, `session.js:53–79`

#### **4.2 Not session-aware in the normal injected sense**

| API family                                                                | What happens instead                                                                                                    | Source                                                                    |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `Collection.distinct()` / `countDocuments()`                              | `options` are spread into `cmd`, then `this.execute(cmd)` is called with no second options object                       | `collection.js:57–75`                                                     |
| `Collection.validate()` / `mapReduce()` / `reIndex()` / `findAndModify()` | same pattern: command built with `...options`, then executed without separate execution options                         | `collection.js:433–446`, `collection.js:529–531`, `collection.js:603–609` |
| `Collection.findOneAndDelete()` / `findOneAndUpdate()`                    | extra options merged into `cmd`, then `client.executeCommand(this.dbName, cmd)` is called with no second options object | `collection.js:252–265`, `collection.js:567–582`                          |
| `FindCursor.count()` / `size()`                                           | `this.options` are spread into the count command, then `executeCommand(dbName, cmd)` runs with no second options object | `cursor.js:327–344`                                                       |
| `AbstractCursor.close()`                                                  | `killCursors` is sent without reusing the cursor’s original options                                                     | `cursor.js:234–245`                                                       |

> **Warning**
> In these paths, a caller-supplied `session` is either embedded into the command body as a plain `session` field or lost entirely. It is **not** handled by `MongoClient.executeCommand()` as `options.session`.

---

### **5. Collection Helper Families by Behavior Class**

#### **5.1 Helpers that preserve the canonical pool path**

These are the collection-level routes that keep execution options separate.

| Method family          | Behavior                                                                          | Source                                                          |
| ---------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `execute()`            | perfect pass-through to `client.executeCommand(..., options)`                     | `collection.js:33–35`                                           |
| `find()` / `findOne()` | build a `FindCursor`, which later forwards copied options via cursor init/getMore | `collection.js:41–49`, `cursor.js:163–216`, `cursor.js:350–360` |
| `aggregate()`          | build an `AggregationCursor`, which later forwards copied options                 | `collection.js:52–55`, `cursor.js:163–216`, `cursor.js:382–392` |
| `watch()`              | builds a `ChangeStream`, which eventually builds an aggregation cursor            | `collection.js:83–85`, `change_stream.js:39–86`                 |

#### **5.2 Helpers that merge options into the command**

These methods keep the public method signature ergonomic, but they do **not** preserve execution options as a separate object.

| Method family      | Observed pattern                                                    | Effect                        |
| ------------------ | ------------------------------------------------------------------- | ----------------------------- |
| `distinct()`       | `cmd = { distinct, key, query, ...options }`; `this.execute(cmd)`   | session injection unavailable |
| `countDocuments()` | `cmd = { count, query, ...options }`; `this.execute(cmd)`           | session injection unavailable |
| `validate()`       | `cmd = { validate, ...options }`; `this.execute(cmd)`               | session injection unavailable |
| `mapReduce()`      | `cmd = { mapReduce, map, reduce, ...options }`; `this.execute(cmd)` | session injection unavailable |
| `findAndModify()`  | `cmd = { findAndModify, ...options }`; `this.execute(cmd)`          | session injection unavailable |
| `reIndex()`        | `cmd = { reIndex, ...options }`; `this.execute(cmd)`                | session injection unavailable |

**Source:** `collection.js:57–75`, `collection.js:433–446`, `collection.js:529–531`, `collection.js:603–609`

#### **5.3 Helpers that forward only a subset**

These methods are more restrictive: they do not even keep all caller options in the command body.

| Method family                                                 | What survives                                                             | What is dropped                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------- |
| `insertMany()` / `insertOne()`                                | `ordered` in the command, `documents` + `identifier` in execution options | original `session` and most other options |
| `_update()` → `updateOne()` / `updateMany()` / `replaceOne()` | `upsert`, `multi`, `ordered`                                              | other options are not forwarded           |
| `_delete()` → `deleteOne()` / `deleteMany()` / `remove()`     | `limit`, `ordered`                                                        | other options are not forwarded           |

**Source:** `collection.js:91–120`, `collection.js:185–224`, `collection.js:235–287`

> **Warning**
> These families are the clearest examples of helper-layer option loss. The pool is not the cause; the loss happens before the command reaches `MongoClient.executeCommand()`.

---

### **6. Cursor-Specific Semantics That Matter to the Pool**

#### **6.1 Initialization and `getMore` are intentionally lazy**

`AbstractCursor._initialize()` and `_getMore()` build:

```js picker
const execOptions =
  this.options && typeof this.options === 'object'
    ? { ...this.options, lazyDocuments: true }
    : { lazyDocuments: true };
```

and then call:

```js picker
this.client.executeCommand(dbName, cmd, execOptions)
```

**Source:** `cursor.js:163–216`

That means:

* cursor startup and `getMore` preserve copied execution options,
* the pool sees `options.lazyDocuments === true`,
* the pool therefore skips eager cursor-batch materialization.

#### **6.2 Find cursors strip only `session`**

`FindCursor._buildFindCommand()` removes `session` from the command body before returning the command document.

**Source:** `cursor.js:350–360`

That is the correct shape for later session injection in `MongoClient.executeCommand()`.

#### **6.3 Aggregation cursors strip `session` and `noCursorTimeout`**

`AggregationCursor._buildAggCommand()` destructures:

```js picker
const { session, noCursorTimeout, ...cmdOptions } = this.options;
```

and then builds the aggregate command from `cmdOptions`.

**Source:** `cursor.js:382–392`

##### **Confirmed consequence**

`session` is preserved via the separate execution-options path, but `noCursorTimeout` is removed from the aggregate command and is not consumed by `executeCommand()`. In the current source, `noCursorTimeout` on `AggregationCursor` is effectively dropped.

#### **6.4 Cursor `count()` does not reuse the safe cursor path**

`FindCursor.count()` spreads `this.options` into a count command and calls `executeCommand(dbName, cmd)` without a second options object.

**Source:** `cursor.js:327–344`

So `find(..., { session })` is session-aware during cursor execution, but `cursor.count()` is not.

#### **6.5 Cursor `close()` is also separate**

`AbstractCursor.close()` sends `killCursors` without reusing the original cursor options.

**Source:** `cursor.js:234–245`

That means:

* initial query and `getMore` can carry a session,
* the later `killCursors` cleanup path cannot.

---

### **7. Database and Admin Helper Families**

#### **7.1 Database-level pass-throughs**

| Method                       | Behavior                                                          | Source          |
| ---------------------------- | ----------------------------------------------------------------- | --------------- |
| `Db.command()`               | forwards command and options separately                           | `db.js:121–124` |
| `Db.executeDbAdminCommand()` | forwards command and options separately to admin DB               | `db.js:142–143` |
| `Db.aggregate()`             | builds an `AggregationCursor`, so it inherits cursor option rules | `db.js:243–246` |

#### **7.2 Database helpers that fold options into the command**

The following families build `cmd` with `...options` and then call `this.command(cmd)`:

* `createCollection()`
* `collections()`
* `createIndexes()`
* `dropIndex()` / `dropIndexes()`
* `listIndexes()`
* `addUser()` / `removeUser()`
* `createView()`
* `getCollectionInfos()`
* `setProfilingLevel()`

Representative sources: `db.js:43–74`, `db.js:151–180`, `db.js:301–319`, `db.js:354–356`

##### **Effect**

These helpers do not preserve `options.session` as a separate execution option.

#### **7.3 Database helpers that only preserve selected pieces**

`Db.stats()` forwards only `scale` in the command body:

```js picker
return this.command({ dbStats: 1, scale: options.scale || 1 });
```

**Source:** `db.js:95–104`

So any other caller option is dropped.

#### **7.4 Admin surfaces**

Most `Admin` helpers are clean pass-throughs because they call `this.command({ ... }, options)` and `Admin.command()` itself forwards separate options to `client.executeCommand('admin', ...)`.

Examples:

* `buildInfo()`
* `serverStatus()`
* `ping()`
* `listDatabases()`
* `replSetGetStatus()`

**Source:** `admin.js:23–63`

##### **Special case: `Admin.validateCollection()`**

This one is different:

1. it builds `cmd = { validate: collectionName, ...options }`,
2. then calls `this.db.client.executeCommand(this.db.databaseName, cmd, options)`.

**Source:** `admin.js:71–95`

That means it is both:

* command-body merged, and
* separately forwarded.

If `options.session` is provided, current source would both keep a raw `session` field inside `cmd` **and** allow `MongoClient.executeCommand()` to inject `lsid`.

> **Warning**
> `Admin.validateCollection()` is the clearest mixed-behavior helper in the adjacent driver layer.

---

### **8. Change Streams and the `Mongo` Factory**

#### **8.1 Change streams inherit aggregation-cursor behavior**

`ChangeStream._initCursor()` routes as follows:

* `Collection.watch()` → `parent.aggregate(finalPipeline, options)`
* `Db.watch()` → `new AggregationCursor(parent.client, \`${dbName}.1`, finalPipeline, { ...options, aggregate: 1 })`
* `MongoClient.watch()` → `new AggregationCursor(parent, 'admin.1', finalPipeline, { ...options, aggregate: 1 })`

**Source:** `change_stream.js:39–86`

So change streams inherit:

* the separate execution-options path,
* `lazyDocuments: true`,
* aggregation-cursor option stripping, including the current `noCursorTimeout` drop.

#### **8.2 `Mongo` is just a `Collection` factory**

`new Mongo(collectionName, options)` literally returns:

```js picker
client.db(dbName).collection(collectionName)
```

**Source:** `mongo.js:26–38`

So every Collection-level routing rule in this chapter applies unchanged to the ORM-facing `Mongo` factory.

---

### **9. Safe Escape Hatches When Session Correctness Matters**

When you need session or transaction correctness, use the APIs that preserve separate execution options.

#### **9.1 Session-safe insert**

```js picker
await users.execute(
  {
    insert: 'users',
    ordered: true
  },
  {
    session,
    identifier: 'documents',
    documents: [
      { _id: 1, name: 'Ada' },
      { _id: 2, name: 'Lin' }
    ]
  }
);
```

Why this is safer than `insertMany(docs, { session })` in the current source:

* `Collection.execute()` forwards `options` separately,
* `insertMany()` only forwards `documents` and `identifier`.

#### **9.2 Session-safe update**

```js picker
await users.execute(
  {
    update: 'users',
    updates: [
      {
        q: { _id: 1 },
        u: { $set: { active: true } },
        upsert: false,
        multi: false
      }
    ],
    ordered: true
  },
  { session }
);
```

Why this matters:

* `_update()` currently keeps only `upsert`, `multi`, and `ordered`,
* extra execution options are otherwise lost before the command reaches the pool.

#### **9.3 Session-safe count**

```js picker
const res = await users.execute(
  {
    count: 'users',
    query: { active: true }
  },
  { session }
);

console.log(res.n);
```

Why this is safer than `countDocuments(filter, { session })` or `cursor.count()`:

* both helper paths merge options into the command or drop them,
* they do not preserve `options.session` for injection.

#### **9.4 Session-safe admin command**

```js picker
const res = await client.db('admin').admin().ping({ session });
console.log(res.ok);
```

Why this works:

* `Admin.command()` is a clean pass-through to `client.executeCommand('admin', command, options)`.

---

### **10. Maintainer Consequences**

This chapter has one main implementation consequence:

> **If a helper does not preserve separate execution options, that is a helper-layer behavior, not a pool-layer behavior.**

So when you debug or patch a session/transaction problem:

* fix `Collection`, `Db`, `Cursor`, or `Admin` if they shape options incorrectly,
* do **not** patch `pool.js` to compensate for higher-layer option loss.

#### **Refactor rule of thumb**

A helper remains pool-compatible only if one of these is true:

1. it calls `client.executeCommand(dbName, command, options)` directly, or
2. it routes through a wrapper that does the same, or
3. it is a cursor path whose `_initialize()` / `_getMore()` still pass copied execution options separately.

If not, the pool will only see the already-shaped command and cannot reconstruct the caller’s intent.

---

### **11. Final Takeaway**

`pool.js` is the transport layer, but **option propagation is decided above it**.

From the pool’s perspective, the entire adjacent driver stack reduces to one binary question:

**Did `options.session` survive as a real execution option by the time the call reached `MongoClient.executeCommand()`?**

* If yes, the pool-bound command gets `$db`, `lsid`, and transaction fields as needed.
* If no, the pool just sends whatever command document it was handed.

That is the real integration contract between `pool.js` and the rest of RawMongo.


