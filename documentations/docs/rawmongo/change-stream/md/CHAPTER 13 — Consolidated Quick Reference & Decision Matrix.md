# **RawMongo — driver/change_stream.js Documentation**

## **CHAPTER 13 — Consolidated Quick Reference & Decision Matrix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Final Module Snapshot**

`ChangeStream` is a file-level driver export that extends `EventEmitter`, stores `parent`, `pipeline`, `options`, `cursor`, `isClosed`, and `resumeToken`, and supports two real consumption styles: evented (`change` / `error` / `close`) and pull-based (`next()`, `hasNext()`, `for await...of`). In this codebase, it is normally acquired through `.watch(...)` methods on `Collection`, `Db`, `MongoClient`, or `Model`, not through the package root, because `src/rawmongo/index.js` does not re-export `ChangeStream`.      

> **Note**
> The module stays intentionally narrow: it owns stream semantics, not connection setup, authentication, session creation, transaction lifecycle, or protocol decoding. Those responsibilities live in adjacent driver layers.      

---

# **2. Which Entry Point Should You Use?**

The table below is the practical decision matrix for application code.

| Goal                           | Best entry point                                                   | What it returns | Why this is the right route                                                   |
| ------------------------------ | ------------------------------------------------------------------ | --------------- | ----------------------------------------------------------------------------- |
| Watch one collection           | `collection.watch(...)`                                            | `ChangeStream`  | Narrowest scope; collection branch delegates to `aggregate(...)`              |
| Watch one database             | `db.watch(...)`                                                    | `ChangeStream`  | One stream across collections in a single db                                  |
| Watch the whole cluster        | `client.watch(...)`                                                | `ChangeStream`  | Cluster-wide path; code comment marks it as admin-privileged                  |
| Stay in ORM code               | `Model.watch(...)`                                                 | `ChangeStream`  | Thin delegation to the model’s raw collection                                 |
| Use the RawMongo factory style | `Mongo.collection(name).watch(...)` or `Mongo.db(name).watch(...)` | `ChangeStream`  | `Mongo` returns raw driver objects                                            |
| Use the application container  | `app.resolve('mongo').client().watch(...)` or `.db().watch(...)`   | `ChangeStream`  | Service provider gives managed client/db access, not a new stream abstraction |

All routes above are code-proven: `Collection.watch`, `Db.watch`, and `MongoClient.watch` construct `new ChangeStream(...)`; `Model.watch` delegates to `_collection().watch(...)`; `Mongo` returns raw `Collection` or `Db`; and `RawMongoServiceProvider` binds manager/client/db helpers rather than a dedicated `ChangeStream` service.      

> **Warning**
> `new Mongo('users')` returns a raw driver `Collection`, not a separate wrapper instance with its own stream API. Watch behavior on that path comes from the returned `Collection`.  

---

# **3. Public Contract at a Glance**

## **3.1 Export table**

| Export         | Type  | Public?                    | Notes                               |
| -------------- | ----- | -------------------------- | ----------------------------------- |
| `ChangeStream` | Class | ✅ File-level public export | Exported by `change_stream.js` only |

## **3.2 Core methods and events**

| Surface                                                 | Kind           | Actual behavior                                                                   |
| ------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------- |
| `new ChangeStream(parent, pipeline = [], options = {})` | constructor    | Lazy; stores inputs and seeds `resumeToken`                                       |
| `next()`                                                | async method   | Initializes lazily, returns next raw change doc, updates `resumeToken` from `_id` |
| `hasNext()`                                             | async method   | Initializes lazily, delegates to cursor                                           |
| `[Symbol.asyncIterator]()`                              | async iterator | Pull-mode streaming                                                               |
| `close()`                                               | async method   | Sets `isClosed`, closes cursor if present, emits `close`                          |
| `change`                                                | event          | Emitted in event mode for each truthy change doc                                  |
| `error`                                                 | event          | Emitted by `_streamEvents()` while still open                                     |
| `close`                                                 | event          | Emitted by `close()`                                                              |

## **3.3 Instance state**

| Field         | Initial meaning                                            |   |                    |   |       |
| ------------- | ---------------------------------------------------------- | - | ------------------ | - | ----- |
| `parent`      | watched `MongoClient`, `Db`, or `Collection`-shaped object |   |                    |   |       |
| `pipeline`    | stored user pipeline                                       |   |                    |   |       |
| `options`     | stored user options                                        |   |                    |   |       |
| `cursor`      | `null` until lazy initialization                           |   |                    |   |       |
| `isClosed`    | `false` until explicit stream close                        |   |                    |   |       |
| `resumeToken` | `options.resumeAfter                                       |   | options.startAfter |   | null` |

All of these entries come directly from the class implementation. The constructor is lazy, the stream updates only `resumeToken` when it consumes a change with `_id`, and `close()` is the only stream-level path that flips `isClosed` to `true`. 

---

# **4. Option Contract: What This File Actually Uses**

`ChangeStream` reads only a small subset of the options object directly. Everything else is mostly forwarded downstream.  

| Option         | Directly read by `ChangeStream`? | Actual behavior                                                            |
| -------------- | -------------------------------- | -------------------------------------------------------------------------- |
| `fullDocument` | Yes                              | Written into `$changeStream.fullDocument`; defaults to `'default'`         |
| `resumeAfter`  | Yes                              | Seeds `resumeToken`, later written to `$changeStream.resumeAfter`          |
| `startAfter`   | Yes                              | Also seeds `resumeToken`                                                   |
| `batchSize`    | No                               | Forwarded to cursor layer; aggregate/getMore default to `1000` when absent |
| `session`      | No                               | Forwarded to cursor/client execution path                                  |
| other keys     | No                               | Forwarded without validation in this file                                  |

> **Warning**
> `startAfter` is not preserved as a distinct wire-level field in this implementation. It is folded into `resumeToken`, and `_initCursor()` always writes that value back as `$changeStream.resumeAfter`. 

---

# **5. Scope & Command Matrix**

The most important implementation-level matrix is below.

| Scope      | Parent test in `_initCursor()`         | Cursor path                                                                              | Distinct behavior                                     |
| ---------- | -------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Collection | `parent.collectionName && parent.db`   | `parent.aggregate(finalPipeline, this.options)`                                          | Uses raw collection aggregation directly              |
| Database   | `parent.databaseName && parent.client` | `new AggregationCursor(client, \`${db}.1`, finalPipeline, { ...options, aggregate: 1 })` | Database aggregate-on-`1` path                        |
| Cluster    | `parent.connect`                       | `new AggregationCursor(parent, 'admin.1', finalPipeline, { ...options, aggregate: 1 })`  | Also sets `$changeStream.allChangesForCluster = true` |

That scope logic is duck-typed, not `instanceof`-based. It also depends on the cursor layer’s aggregate-command builder spreading `...cmdOptions` after `aggregate: collName`, which is why the db/client watch paths can force `aggregate: 1`.   

> **Note**
> `Db.aggregate(...)` separately uses the same conceptual pattern—namespace `${databaseName}.1` plus `aggregate: 1`—so the db-level change-stream path is aligned with the broader database-aggregation design in this driver. 

---

# **6. Lifecycle Timeline**

A correct mental model for runtime behavior is this sequence:

1. **Construction**
   The stream stores `parent`, `pipeline`, and `options` by reference, sets `cursor = null`, `isClosed = false`, seeds `resumeToken`, and installs a `newListener` hook. 

2. **Lazy startup**
   Real initialization happens only when you call `next()`, `hasNext()`, start async iteration, or attach the first `change` listener. 

3. **Cursor creation**
   `_initCursor()` prepends the `$changeStream` stage, applies `resumeAfter` from `resumeToken`, chooses a scope branch, and obtains an aggregation cursor. 

4. **Consumption**
   `next()` delegates to the cursor, receives the decoded change doc, and updates `resumeToken` from `_id`. Event mode loops over `hasNext()` / `next()` and emits `change`.  

5. **Explicit shutdown**
   `close()` sets `isClosed = true`, closes the cursor if present, and emits `close`. The underlying cursor then issues best-effort `killCursors`.  

> **Warning**
> Cursor exhaustion and stream closure are not the same thing. When the underlying cursor runs out of data, `ChangeStream.isClosed` does not automatically become `true`; only `ChangeStream.close()` sets that flag.  

---

# **7. Integration Cheat Sheet**

## **7.1 ORM**

`Model.watch(...)` is a direct delegation to the raw collection watch path. It does not hydrate change documents into model instances. `Model.native()` returns the same raw collection if you want to make that boundary explicit. `MongoClient.connect()` auto-wires the connected client into `Model` and sets the default db name.   

## **7.2 Factory**

`Mongo.collection(name)` and `new Mongo(name)` resolve and return a raw `Collection`; `Mongo.db(name)` returns a raw `Db`. These are convenience acquisition paths, not alternative stream implementations. `MongoClient.connect()` also auto-wires `Mongo.setClient(...)` and the default db name.  

## **7.3 Service provider**

`RawMongoServiceProvider` binds a `mongo` manager plus `mongoClient`, `db`, helper services, and RawMongo class references, but not a standalone `ChangeStream` service. `RawMongoManager` exposes `client()`, `db()`, `connect()`, `ready()`, and `close()`, so stream acquisition still happens through normal `.watch(...)` surfaces. 

---

# **8. Error and Diagnostics Quick Table**

| Layer                             | Exact or effective failure                                                           | What it usually means                                           |
| --------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| `MongoClient.executeCommand(...)` | `Client must be connected before running operations`                                 | Stream tried to execute before the client pool existed          |
| `Model._resolveClient()`          | `Database client not set. Call Model.setClient(client).`                             | `Model.watch()` was used before ORM client wiring               |
| `Mongo` factory                   | `Mongo: Client not connected. Call Mongo.setClient(client) first.`                   | Factory collection acquisition failed before any stream existed |
| cursor layer                      | `new Error(response.errmsg)`                                                         | Server returned `ok: 0` for aggregate or `getMore`              |
| session layer                     | `Session has ended`, `Transaction already in progress`, `No transaction in progress` | Session/transaction misuse outside the stream itself            |

These messages come from the acquisition, session, and command-execution layers surrounding `ChangeStream`, which is why most practical stream failures surface below the stream file itself.     

---

# **9. Safe Usage Rules**

Use these rules as the shortest reliable operating guide:

| Rule                                                              | Why it matches the implementation                         |
| ----------------------------------------------------------------- | --------------------------------------------------------- |
| Connect the client before first consumption                       | Command execution requires a pool                         |
| Use one consumption mode per stream                               | Event mode and iterator mode share one cursor             |
| Treat `pipeline` and `options` as immutable after construction    | They are stored by reference and initialization is lazy   |
| Persist `resumeToken` outside the stream                          | The stream keeps it only in memory                        |
| Close the stream explicitly before closing client/session/manager | Stream closure is its own lifecycle step                  |
| Prefer the narrowest watch scope that solves the problem          | Scope changes privileges, command shape, and blast radius |

All six rules are directly supported by the source: lazy input storage, shared-cursor consumption, in-memory resume-token tracking, explicit `close()`, and multiple scope-specific acquisition paths.    

> **Best practice**
> In container-managed code, the safe order is: `await manager.ready()` → create and consume stream → `await stream.close()` → `await manager.close()`. The same pattern applies without the provider: connect first, close stream first, close client last.   

---

# **10. Stable Contract vs Internal Mechanics**

## **10.1 Stable enough to build against**

* `.watch(...)` entry points on `Collection`, `Db`, `MongoClient`, and `Model`
* `next()`, `hasNext()`, async iteration, and evented streaming
* `change`, `error`, and `close` events
* `resumeToken` as the stream’s in-memory checkpoint field
* explicit `close()` as the stream shutdown API     

## **10.2 Real, but not ideal to couple to**

* duck-typed parent detection
* `_initCursor()` and `_streamEvents()`
* `.1` namespaces for db/cluster watch
* `startAfter` collapsing into the `resumeAfter` path
* direct field mutation of `cursor` / `isClosed`
* non-use of the global `observer` singleton   

> **Note**
> The `observer` singleton exists in RawMongo, but `change_stream.js` does not import or emit to it. Stream observability in this module is through the stream’s own events and adjacent client/pool events only.   

---

# **11. Final One-Screen Template**

```js
import { MongoClient } from './mongo_client.js';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const stream = client.db('app').collection('users').watch([], {
  fullDocument: 'updateLookup',
  batchSize: 100
});

try {
  for await (const change of stream) {
    console.log(change.operationType, stream.resumeToken);
  }
} finally {
  await stream.close();
  await client.close();
}
```

This example matches the real driver contract: `MongoClient.connect()` sets up the pool, collection watch constructs `ChangeStream`, `next()` / async iteration consume raw decoded change docs, `resumeToken` updates in memory from `_id`, and `close()` is explicit.    

---

# **12. Closing Summary**

`ChangeStream` is best understood as a **small, lazy orchestration layer over RawMongo’s aggregation cursor stack**. The stream chooses scope, injects `$changeStream`, tracks the latest `_id` as `resumeToken`, supports both push and pull consumption, and closes explicitly. Everything else—URI parsing, authentication, pool management, session injection, transaction flags, command framing, and lazy BSON decode—belongs to adjacent layers. That separation is why the module is both predictable to use and straightforward to maintain.       

Reply: “Begin Chapter 14” to continue.
