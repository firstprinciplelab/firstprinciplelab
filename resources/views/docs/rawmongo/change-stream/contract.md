---
title: Command Contract
description: CHAPTER 10 — Command Contract, Observability & Deployment Checklists
section: rawmongo-change-stream
docPath: rawmongo/change-stream
category: Command Contract
sourceFile: src/rawmongo/driver/change-stream.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter consolidates the parts of `ChangeStream` that matter most when you are operating the module in real applications: the exact command shapes it drives through the cursor stack, which adjacent modules do and do not participate in stream execution, which events you can actually observe, and what a safe startup/shutdown sequence looks like across raw-driver, ORM, factory, and service-provider usage. `ChangeStream` itself remains a small `EventEmitter` wrapper that stores `parent`, `pipeline`, `options`, `cursor`, `isClosed`, and `resumeToken`, then delegates actual command execution to the aggregation cursor and client layers.   

This chapter is intentionally operational. It does not redefine the public API from earlier chapters. Instead, it turns the code into a deployment-oriented reference: what command shape is sent for each scope, what you can log, what you should close first, and what the module explicitly leaves to other layers.   

---

### **2. Exact Command Contract by Watch Scope**

#### **2.1 Scope matrix**

The table below is the most compact “wire-shape” summary of the module.

| Watch scope | Parent detector in `ChangeStream` | Cursor namespace    | Aggregate command field | Extra `$changeStream` flags       | Command `$db` | `getMore.collection` | `killCursors` target |
| ----------- | --------------------------------- | ------------------- | ----------------------- | --------------------------------- | ------------- | -------------------- | -------------------- |
| Collection  | `collectionName && db`            | `<db>.<collection>` | collection name         | none beyond normal stage defaults | watched db    | collection name      | collection name      |
| Database    | `databaseName && client`          | `<db>.1`            | `1`                     | none beyond normal stage defaults | watched db    | `"1"`                | `"1"`                |
| Cluster     | `connect`                         | `admin.1`           | `1`                     | `allChangesForCluster = true`     | `admin`       | `"1"`                | `"1"`                |

That matrix follows directly from `ChangeStream._initCursor()`, `AggregationCursor._buildAggCommand()`, `AbstractCursor._getMore()`, `AbstractCursor.close()`, and `MongoClient.executeCommand(...)`. Collection scope delegates to `Collection.aggregate(...)`; database and cluster scopes construct `AggregationCursor` manually with a namespace ending in `.1` and override `aggregate` to `1`. `MongoClient.executeCommand(...)` then injects `$db` from the namespace-derived database name.    

> **Warning**
> The `.1` namespace is not a documentation typo. It is the actual executable path used for database and cluster watch in this codebase. Because `_getMore()` and `close()` derive the collection token from that namespace, both commands target collection `"1"` on those paths. Treat that as an implementation fact, not as a user-facing stable API guarantee.  

#### **2.2 The first pipeline stage is always synthesized**

Before any cursor exists, `_initCursor()` builds a new `finalPipeline` that prepends:

```js picker
{ $changeStream: { fullDocument: this.options.fullDocument || 'default' } }
```

If `resumeToken` is set, that same stage receives `resumeAfter = this.resumeToken`. For cluster scope only, the stage also receives `allChangesForCluster = true`. User stages are appended after this injected first stage. 

#### **2.3 Aggregate command body: what survives forwarding**

For aggregation cursors, `_buildAggCommand()` strips `session` and `noCursorTimeout` out of the command body, then returns:

```js picker
{
  aggregate: collName,
  pipeline: this.pipeline,
  cursor: { batchSize: cmdOptions.batchSize || 1000 },
  ...cmdOptions
}
```

That means forwarded options are not copied blindly into the aggregate BSON document. `session` is kept for command execution context rather than command body serialization, `noCursorTimeout` is also removed here, and `batchSize` defaults to `1000` if absent. Database and cluster watch paths rely on `...cmdOptions` to override `aggregate: collName` with `aggregate: 1`. 

#### **2.4 `getMore` and `killCursors` behavior**

After initialization, the underlying cursor owns continuation commands. `_getMore()` builds:

```js picker
{
  getMore: this.id,
  collection: collName,
  batchSize: this.options.batchSize || 1000
}
```

`close()` sends:

```js picker
{
  killCursors: collName,
  cursors: [this.id]
}
```

Because `collName` comes from the namespace suffix, collection watch uses the real collection name, while database and cluster watch use `"1"`. Cleanup errors in the cursor close path are intentionally ignored. 

> **Note**
> This module therefore has two different layers of “close”: the stream-level `ChangeStream.close()` and the cursor-level `AbstractCursor.close()`. The first sets `isClosed` and emits `close`; the second handles `killCursors` best-effort transport cleanup.  

---

### **3. Which Adjacent Modules Actually Participate**

#### **3.1 Participation matrix**

| Module                                 | Participates directly in stream execution? | Why it matters                                                                                         |
| -------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `ChangeStream`                         | Yes                                        | Owns scope selection, lazy startup, resume-token tracking, stream events                               |
| `Collection`                           | Yes                                        | Collection watch constructs the stream; collection aggregate is the collection-scope cursor path       |
| `Db`                                   | Yes                                        | Database watch constructs the stream; database identity determines db-scope namespace and `$db`        |
| `MongoClient`                          | Yes                                        | Cluster watch constructs the stream; `executeCommand()` injects `$db`, session, and transaction fields |
| `AbstractCursor` / `AggregationCursor` | Yes                                        | Build aggregate/getMore/killCursors, manage batches, decode BSON lazily                                |
| `ClientSession`                        | Indirectly                                 | Supplies `lsid` and transaction flags when passed through options                                      |
| `Admin`                                | No, for stream creation                    | Helpful elsewhere, but `ChangeStream` does not use `db.admin()` or `Admin.command()`                   |
| global `observer` singleton            | No                                         | Exists, but `change_stream.js` does not publish to it                                                  |

That split is code-proven. `MongoClient.watch(...)`, `Db.watch(...)`, and `Collection.watch(...)` all create a `ChangeStream`; `AggregationCursor` and `MongoClient.executeCommand(...)` handle the actual command path; the `Admin` helper and the `observer` singleton are not referenced by `change_stream.js`.       

#### **3.2 Why `Admin` is not part of the stream path**

This is an easy assumption to get wrong because cluster watch runs on the `admin` database. The implementation still does **not** use the `Admin` helper class. It constructs `ChangeStream` through `MongoClient.watch(...)`, then `ChangeStream` builds an `AggregationCursor` over `admin.1`. The `Admin` class is a separate helper around `db.client.executeCommand('admin', ...)`.   

#### **3.3 Why the global `observer` does not help you here**

RawMongo includes a singleton `observer` `EventEmitter` intended for internal driver events and monitoring, but `change_stream.js` never imports or emits to it. For this module, your observable contract is the stream’s own `change`, `error`, and `close` events, plus any surrounding client/pool events you subscribe to separately.   

---

### **4. Observability and Logging That Match the Code**

#### **4.1 What you can observe safely**

| Signal source              | Observable values                                                        | Notes                                |
| -------------------------- | ------------------------------------------------------------------------ | ------------------------------------ |
| `ChangeStream`             | `change`, `error`, `close`, `resumeToken`, `isClosed`, `cursor !== null` | Primary stream-level diagnostics     |
| `MongoClient`              | `error`, `close` re-emitted from the pool                                | Useful for broader connection health |
| `AbstractCursor` internals | `id`, `batch`, `_batchIndex`, `executed`, `isClosed`                     | Debug-only, not a stable public API  |

The most stable operational signals are stream events and a few instance fields. Stream startup can be inferred from `cursor !== null`; progress can be inferred from `resumeToken`; explicit stream shutdown is `isClosed === true` after `close()`. Client-level connection issues surface through `MongoClient` events because the client forwards pool `error` and `close` to its own emitter.   

#### **4.2 Recommended logging shape**

A safe production log line usually needs only these fields:

```js picker
stream.on('change', (change) => {
  console.log({
    operationType: change.operationType,
    ns: change.ns,
    resumeToken: stream.resumeToken,
    closed: stream.isClosed
  });
});
```

That pattern aligns with the real contract: `change` emits the raw decoded change document, and `resumeToken` is updated from `change._id` when present. This avoids over-logging full payloads while still giving you sequence and scope information. 

> **Warning**
> `ChangeStream` does not redact change payloads. Any logging policy around `fullDocument`, namespace content, or `_id` values belongs to your application, not to the module. 

#### **4.3 Startup diagnostics pattern**

Because event auto-start uses `_initCursor().then(() => this._streamEvents())` without an explicit rejection handler, the cleanest deterministic startup check remains a manual awaited call such as `await stream.hasNext()` or `await stream.next()` inside your own `try/catch` before committing to pure event mode. That forces lazy initialization on your schedule rather than only through the constructor’s `newListener` hook. 

---

### **5. Deployment Checklists by Acquisition Style**

#### **5.1 Raw driver checklist**

| Phase             | What to do                                                            | Why                                                         |
| ----------------- | --------------------------------------------------------------------- | ----------------------------------------------------------- |
| Before first read | `await client.connect()`                                              | Commands fail if no pool exists                             |
| Stream creation   | Choose `collection.watch`, `db.watch`, or `client.watch` deliberately | Scope changes aggregate shape and privilege expectations    |
| Runtime           | Consume through one mode only: iterator or events                     | Both paths share one cursor                                 |
| Shutdown          | `await stream.close()` before `await client.close()`                  | Preserves stream-level close semantics before pool shutdown |

This sequence follows the client and stream ownership rules exactly. `MongoClient.executeCommand(...)` requires a connected pool, and `ChangeStream.close()` is the only path that marks the stream itself closed and emits `close`.    

#### **5.2 ORM / model checklist**

| Phase           | What to do                                                                                           | Why                                                                           |
| --------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Bootstrap       | Connect a `MongoClient` first                                                                        | `connect()` auto-wires `Model` and default db name                            |
| Stream creation | Use `Model.watch(...)` for convenience or `Model.native().watch(...)` for explicit raw-driver access | Both reach the same raw stream implementation                                 |
| Reconfiguration | Treat existing streams as fixed to their original collection parent                                  | Later `Model.setClient()` affects future lookups, not already-created streams |

`Model.watch(...)` delegates to `this._collection().watch(...)`, `_collection()` caches raw collection handles per subclass, and `MongoClient.connect()` automatically calls `Model.setClient(this)` and assigns the default db name.  

#### **5.3 Factory checklist**

| Phase                | What to do                                                                          | Why                                                                        |
| -------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Bootstrap            | Ensure `Mongo.setClient(client)` has happened, normally via `MongoClient.connect()` | The factory needs a client before it can return a raw collection or db     |
| Stream creation      | Remember `new Mongo('users')` returns a raw `Collection`                            | Watch support comes from the returned driver collection                    |
| Error interpretation | Factory errors happen before any stream exists                                      | Missing-client failures belong to the factory layer, not to `ChangeStream` |

The `Mongo` constructor is intentionally a collection factory that returns `client.db(dbName).collection(collectionName)`. It is not a wrapper around a stream abstraction.  

#### **5.4 Service-provider checklist**

| Phase           | What to do                                                                                        | Why                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Bootstrap       | Resolve `mongo` manager and call `await manager.ready()` when you need an active connection       | The manager constructs the client early but connects lazily                                |
| Stream creation | Use `manager.client().watch()`, `manager.db().watch()`, or `manager.db().collection(...).watch()` | There is no dedicated change-stream service binding                                        |
| Shutdown        | Close streams explicitly, then `await manager.close()`                                            | Manager shutdown resets client and cached handles, but does not replace stream-level close |

`RawMongoServiceProvider` binds the manager plus driver/helper services, not a standalone `ChangeStream` service. `RawMongoManager.ready()` is an alias for `connect()`, and `close()` clears its cached db/admin/schema/migrator/gridfs handles after closing the client. 

---

### **6. Invariants and Non-Goals Worth Remembering**

#### **6.1 Stable operational invariants**

| Invariant                                          | Actual behavior                                                             |
| -------------------------------------------------- | --------------------------------------------------------------------------- |
| Construction is lazy                               | No cursor or network call at constructor time                               |
| `resumeToken` is in-memory only                    | Seeded from options, then replaced from each consumed change `_id`          |
| Event mode auto-starts only on `'change'` listener | `error` / `close` listeners alone do not start the stream                   |
| Exhaustion is not explicit closure                 | Stream stops producing values, but `isClosed` stays `false` until `close()` |
| Package root does not export `ChangeStream`        | Obtain it through `.watch(...)` or direct file import                       |

All five are visible directly in `change_stream.js` and `index.js`.  

#### **6.2 Non-goals of this module**

`ChangeStream` does **not** implement persistent checkpoint storage, automatic retry/resume orchestration, model-instance hydration of change payloads, global observer emission, package-root export convenience, or client/session shutdown on your behalf. Those absences are just as important as the features the module does provide.    

> **Note**
> The narrow scope is what keeps the module predictable. Stream semantics live here; transport, session state, authentication, and application-container policy live elsewhere.    

---

### **7. Summary**

By Chapter 10, the module’s operational picture is fully clear. `ChangeStream` is the stream-level orchestrator; `AggregationCursor` is the command-and-batch engine; `MongoClient.executeCommand(...)` is the final command injector and pool consumer; sessions, transactions, authentication, and protocol framing live below that; ORM, factory, and service-provider layers only change how you **acquire** the stream, not what the stream **is**. The most important production facts are the command-scope matrix, the difference between exhaustion and explicit closure, the absence of global observer integration, and the need to close the stream explicitly before tearing down the surrounding client or manager.     