---
title: Final Source Concordance
description: CHAPTER 12 — Final Source Concordance & Maintenance Appendix
section: rawmongo-change-stream
docPath: rawmongo/change-stream
category: Final Source Concordance
sourceFile: src/rawmongo/driver/change-stream.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter closes the module documentation set with a compact, source-driven appendix: which files actually define `ChangeStream` behavior, which files only provide acquisition or packaging surfaces, which exact strings and boundaries are visible in source, and which behaviors deserve explicit regression coverage during future refactors. The goal is not to add new API surface, but to leave a precise maintenance map for anyone touching this module later.     

---

### **2. Source Concordance**

#### **2.1 Modules that directly shape runtime behavior**

At runtime, only a compact set of modules actually participates in change-stream execution. `change_stream.js` owns the stream object, scope routing, lazy startup, evented consumption, iterator consumption, and in-memory resume-token updates. `collection.js`, `db.js`, and `mongo_client.js` are the public watch-entry surfaces that construct the stream. `cursor.js` owns aggregate / `getMore` / `killCursors`, batching, and lazy BSON decode. `session.js` contributes session and transaction state. `pool.js`, `protocol.js`, and `auth.js` supply handshake, authentication, pooled command transport, and lazy cursor-batch wire decoding.         

| Area             | Primary file(s)                             | Proven responsibility                                                                  |
| ---------------- | ------------------------------------------- | -------------------------------------------------------------------------------------- |
| Stream semantics | `change_stream.js`                          | `resumeToken`, `isClosed`, lazy `_initCursor()`, `change/error/close`, iterator mode   |
| Raw acquisition  | `collection.js`, `db.js`, `mongo_client.js` | `watch(...)` constructors for collection, db, and cluster scope                        |
| Cursor execution | `cursor.js`                                 | aggregate command building, `getMore`, batch buffering, lazy BSON decode, cursor close |
| Session context  | `session.js`, `mongo_client.js`             | `lsid`, transaction flags, `txnNumber`, `autocommit`, `startTransaction` injection     |
| Transport        | `pool.js`, `protocol.js`, `auth.js`         | pooled connection lifecycle, OP_MSG encode/decode, SCRAM-SHA-256 auth                  |

#### **2.2 Modules that are adjacent, but not part of stream execution**

Several RawMongo modules live next to this feature and are exported from the package root, but they are not dependencies of the `ChangeStream` runtime path. `QueryBuilder`, `Validator`, `Schema`, `Migrator`, and `GridFSBucket` are adjacent tooling/ORM/storage exports. `change_stream.js` itself imports only `EventEmitter` and dynamically `./cursor.js`; it does not call those modules. The singleton `observer` exists as a global internal event emitter, but `change_stream.js` does not import or emit to it. The package root also does not export `ChangeStream` in this snapshot.        

| Adjacent module               | Relationship to `ChangeStream`                      |
| ----------------------------- | --------------------------------------------------- |
| `builder.js` / `QueryBuilder` | No direct stream dependency                         |
| `validator.js` / `Validator`  | No direct stream dependency                         |
| `schema.js` / `Schema`        | No direct stream dependency                         |
| `migrator.js` / `Migrator`    | No direct stream dependency                         |
| `bucket.js` / `GridFSBucket`  | No direct stream dependency                         |
| `observer.js` / `observer`    | Exists, but unused by `change_stream.js`            |
| `index.js`                    | Exports surrounding modules, but not `ChangeStream` |

> **Note**
> This boundary is valuable operationally. It means debugging a change-stream issue should start with the driver, cursor, session, pool, and protocol layers — not with the ORM query builder, validator, migration, or GridFS layers.    

---

### **3. Acquisition Surface: Final Quick Reference**

The practical acquisition surface is broader than the file export, but narrower than the full package. `Collection.watch(...)`, `Db.watch(...)`, and `MongoClient.watch(...)` each return `new ChangeStream(...)`. `Model.watch(...)` delegates to the model’s raw collection watch. `Mongo.collection(name)` returns a raw driver `Collection`, and `Mongo.db(name)` returns a raw `Db`, so both expose the same `.watch(...)` route indirectly. The application service provider does not register a standalone stream service; instead it binds a manager that exposes `client()` and `db()`, from which ordinary watch calls proceed.      

| Access path                                | Returns        | Scope                     |
| ------------------------------------------ | -------------- | ------------------------- |
| `collection.watch(...)`                    | `ChangeStream` | Collection                |
| `db.watch(...)`                            | `ChangeStream` | Database                  |
| `client.watch(...)`                        | `ChangeStream` | Cluster                   |
| `Model.watch(...)`                         | `ChangeStream` | Model → collection        |
| `Model.native().watch(...)`                | `ChangeStream` | Explicit raw collection   |
| `Mongo.collection(name).watch(...)`        | `ChangeStream` | Factory → collection      |
| `Mongo.db(name).watch(...)`                | `ChangeStream` | Factory → db              |
| `app.resolve('mongo').client().watch(...)` | `ChangeStream` | Provider manager → client |
| `app.resolve('mongo').db().watch(...)`     | `ChangeStream` | Provider manager → db     |

> **Warning**
> `new Mongo('users')` returns a raw driver `Collection`, not a wrapper object with separate stream behavior. That is why watch support on that path is really collection watch, not a distinct factory-defined stream API.  

---

### **4. Exact Visible Messages Relevant to This Module**

The following user-visible strings are directly present in source and are the most important ones to keep stable or at least consciously version when behavior changes. They come from the surrounding acquisition and execution layers, not just from `change_stream.js` itself.     

| Source layer                                               | Exact string                                                       | Why it matters to `ChangeStream` users                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `MongoClient.executeCommand(...)`                          | `Client must be connected before running operations`               | Real startup/consumption failure if no pool exists                |
| `Model._resolveClient()`                                   | `Database client not set. Call Model.setClient(client).`           | Common model-watch acquisition failure                            |
| `Mongo` constructor                                        | `Mongo: Client not connected. Call Mongo.setClient(client) first.` | Common factory-watch acquisition failure                          |
| `Mongo.db(name)`                                           | `Mongo: Client not connected.`                                     | DB factory acquisition failure                                    |
| `ClientSession.startTransaction()`                         | `Transaction already in progress`                                  | Session misuse before stream command execution                    |
| `ClientSession.startTransaction()`                         | `Session has ended`                                                | Session lifecycle misuse                                          |
| `ClientSession.commitTransaction()` / `abortTransaction()` | `No transaction in progress`                                       | Transaction-state misuse                                          |
| cursor command path                                        | `new Error(response.errmsg)`                                       | Server-side aggregate / `getMore` error text is surfaced directly |

> **Note**
> `ChangeStream` itself is intentionally thin and does not define many custom human-readable errors. Most practical failures arrive from acquisition or lower-level execution layers. That is consistent with the file’s role as a stream orchestrator rather than a command engine.   

---

### **5. Final Maintenance Rules**

#### **5.1 Behaviors worth treating as public contract**

These are the safest long-term compatibility anchors for the module:

| Contract          | Current behavior                                                           |
| ----------------- | -------------------------------------------------------------------------- |
| Constructor       | Lazy; no cursor opened immediately                                         |
| Consumption modes | `next()`, `hasNext()`, async iteration, and event mode all supported       |
| Event contract    | `change`, `error`, `close`                                                 |
| Resume tracking   | `resumeToken` seeded from options and updated from `change._id`            |
| Explicit shutdown | `close()` marks the stream closed, closes cursor if present, emits `close` |
| Watch acquisition | collection/db/client/model paths all route to the same stream class        |

Those are the behaviors application code is most likely to rely on directly.     

#### **5.2 Behaviors worth treating as implementation detail**

These are real and important, but should be versioned carefully if changed:

| Internal behavior                            | Why it is sensitive                                         |
| -------------------------------------------- | ----------------------------------------------------------- |
| Duck-typed scope detection                   | Affects mocks, wrappers, and alternate parent objects       |
| `.1` namespace strategy for db/cluster watch | Affects aggregate / `getMore` / `killCursors` command shape |
| `startAfter` folded into `resumeAfter` path  | Affects resume semantics materially                         |
| `newListener`-based auto-start               | Affects event-mode startup timing                           |
| Shared cursor across iterator and event mode | Affects mixed-consumption behavior                          |
| Observer non-integration                     | A future change here would expand observability surface     |

Those behaviors are all visible in code, but they are better treated as “known mechanics” than as public guarantees.   

> **Warning**
> If any future version root-exports `ChangeStream`, preserves `startAfter` distinctly, emits to the global `observer`, or replaces the db/cluster `.1` namespace strategy, that is a real behavioral expansion and should be documented prominently in release notes.   

---

### **6. Minimal Contract-Test Appendix**

A compact regression suite for maintainers should verify these exact points after any change in the driver, cursor, or acquisition layers:

| Test name                       | What should remain true                                                               |
| ------------------------------- | ------------------------------------------------------------------------------------- |
| Lazy construction               | `cursor` is still `null` right after construction                                     |
| Pull startup                    | `next()` or `hasNext()` initializes lazily                                            |
| Event startup                   | First `change` listener starts streaming                                              |
| Resume mutation                 | `resumeToken` updates from `change._id`                                               |
| Explicit close                  | `close()` sets stream `isClosed`, closes cursor if present, emits `close`             |
| Exhaustion vs closure           | Exhaustion alone does not flip stream `isClosed`                                      |
| Collection/db/client routes     | All `.watch(...)` entry points still create compatible streams                        |
| Model route                     | `Model.watch(...)` still delegates to raw collection watch                            |
| Factory route                   | `Mongo.collection(...).watch()` still works through raw collection return             |
| Package-root omission or export | Any change is intentional and documented                                              |
| Session forwarding              | Session-aware watch options still reach command execution                             |
| Cursor continuation             | Aggregate / `getMore` / close behavior still matches current cursor layer assumptions |

That matrix matches the real seams where behavior can drift: stream orchestration, cursor command construction, session injection, and acquisition wrappers.      

---

### **7. Final Summary**

`ChangeStream` stays understandable because its boundaries stay tight. It owns stream semantics, not transport; resume-token tracking, not persistence; watch orchestration, not query building; event and iterator consumption, not model hydration or migration logic. The rest of RawMongo matters only insofar as it constructs the stream, executes the underlying cursor commands, or provides higher-level access to the same driver objects. That clean separation is the reason this module is relatively easy to audit and relatively easy to keep stable.      
