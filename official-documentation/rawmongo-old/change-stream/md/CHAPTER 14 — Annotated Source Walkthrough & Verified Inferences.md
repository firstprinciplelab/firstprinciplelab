# **RawMongo — driver/change_stream.js Documentation**

## **CHAPTER 14 — Annotated Source Walkthrough & Verified Inferences**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Why This Chapter Exists**

The earlier chapters documented the public contract, recipes, performance profile, troubleshooting matrix, and maintenance boundaries of `ChangeStream`. This chapter does something different: it walks through real execution paths exactly as the source implements them, then calls out the non-obvious inferences that fall out of reading `change_stream.js` together with the adjacent driver, ORM, and infrastructure files. The result is a tighter mental model for maintainers and advanced users who want to know not just **what** the stream does, but **where** each behavior actually comes from.   

> **Note**
> `ChangeStream` is deliberately thin. Once it has chosen a scope and created a cursor, the heavy work belongs to the cursor, client, pool, protocol, and session layers. That division is visible throughout the codebase and is central to understanding this module correctly.    

---

# **2. Walkthrough A — `collection.watch(...).next()`**

This is the narrowest and easiest-to-follow execution path.

## **2.1 Acquisition**

`Collection.watch(pipeline = [], options = {})` returns `new ChangeStream(this, pipeline, options)`. No network work happens here. The collection object is merely passed into the stream as its `parent`.  

```js
const stream = db.collection('users').watch([], {
  fullDocument: 'updateLookup'
});
```

## **2.2 Construction**

The constructor stores:

* `parent`
* `pipeline`
* `options`
* `cursor = null`
* `isClosed = false`
* `resumeToken = options.resumeAfter || options.startAfter || null`

It also attaches a `newListener` hook that auto-starts the stream only when the first `'change'` listener is added. At this stage there is still no cursor and no command has been sent. 

## **2.3 First read**

When `await stream.next()` runs, the method sees `!this.cursor` and calls `_initCursor()`. In the collection-shaped branch, `_initCursor()` creates a new `finalPipeline` with a synthesized `$changeStream` stage in front, defaults `fullDocument` to `'default'` when absent, copies `resumeToken` into `$changeStream.resumeAfter` when present, and then delegates to `this.parent.aggregate(finalPipeline, this.options)`.  

## **2.4 Aggregate command construction**

`Collection.aggregate(...)` constructs an `AggregationCursor`. The cursor’s `_buildAggCommand()` then produces an aggregate command whose core fields are:

* `aggregate: <collectionName>`
* `pipeline: this.pipeline`
* `cursor: { batchSize: cmdOptions.batchSize || 1000 }`

It strips `session` and `noCursorTimeout` out of the command body first, so those options are not serialized directly into the aggregate document by the cursor builder. 

## **2.5 Command execution**

`AbstractCursor._initialize()` calls `client.executeCommand(dbName, cmd, execOptions)` with `lazyDocuments: true` added to the execution options. `MongoClient.executeCommand(...)` then injects `$db`, optionally injects `lsid` and transaction fields when `options.session` exists, acquires a pooled connection, sends the command, and releases the connection afterward.   

## **2.6 Returning the change**

The cursor stores the returned `firstBatch`, but individual change documents may remain as raw `Buffer` values or iovec-like views until `AbstractCursor.next()` actually consumes them. At that point the cursor lazily deserializes the document and returns it. `ChangeStream.next()` then copies `change._id` into `stream.resumeToken` when present and returns the raw decoded change document unchanged.   

### **One-line trace**

```text
Collection.watch() → ChangeStream.next() → _initCursor()
→ Collection.aggregate() → AggregationCursor._buildAggCommand()
→ MongoClient.executeCommand() → cursor.next() → ChangeStream.resumeToken update
```

---

# **3. Walkthrough B — `db.watch(...).on('change', ...)`**

Database-scope event mode introduces two important differences: auto-start and the db-level aggregate-on-`1` path.

## **3.1 Acquisition and auto-start**

`Db.watch(...)` returns `new ChangeStream(this, pipeline, options)`. When the first `'change'` listener is registered, the constructor’s `newListener` hook runs `_initCursor().then(() => this._streamEvents())` as long as there is not already a cursor. No other event name triggers this auto-start path.  

```js
const stream = db.watch();
stream.on('change', (change) => {
  console.log(change);
});
```

## **3.2 DB-scope cursor creation**

The db branch of `_initCursor()` checks `this.parent.databaseName && this.parent.client`, dynamically imports `AggregationCursor`, and constructs it with namespace `${databaseName}.1` plus `{ ...this.options, aggregate: 1 }`. That is the real runtime path, even though nearby comments also mention `$cmd`-style reasoning. The executable code is the source of truth here. 

`Db.aggregate(...)` separately uses the same general strategy—namespace `${databaseName}.1` with `aggregate: 1`—so the change-stream db branch aligns with the broader db-level aggregation design already present in the driver. 

## **3.3 Event loop behavior**

Once `_streamEvents()` starts, it repeatedly:

1. checks `!this.isClosed`
2. awaits `hasNext()`
3. awaits `next()`
4. emits `'change'` for each truthy change document

If an error happens **inside that loop**, `_streamEvents()` emits `'error'` only while the stream is still open. 

> **Warning**
> The constructor’s auto-start hook uses `_initCursor().then(() => this._streamEvents())` and does not attach a local `.catch(...)` there. By direct inspection, this file explicitly converts errors from `_streamEvents()` into `'error'` emissions, but it does **not** add the same explicit conversion for `_initCursor()` failures that occur before the event loop starts. 

That detail is subtle, but operationally useful.

> **Tip**
> When you want deterministic startup diagnostics, forcing lazy initialization yourself with `await stream.hasNext()` or `await stream.next()` under your own `try/catch` is easier to reason about than relying only on event auto-start. That recommendation follows from the source flow above. 

---

# **4. Walkthrough C — `client.watch(..., { session })`**

Cluster scope adds the broadest scope, the most privilege sensitivity, and the clearest separation between stream logic and session logic.

## **4.1 Cluster acquisition**

`MongoClient.watch(...)` returns `new ChangeStream(this, pipeline, options)`. The adjacent method comment explicitly marks this as the cluster-wide watch path and notes that it requires admin privileges. 

## **4.2 Cluster initialization**

The client-shaped branch of `_initCursor()` is selected by `this.parent.connect`. That branch modifies the first stage by setting:

```js
finalPipeline[0].$changeStream.allChangesForCluster = true;
```

It then constructs `AggregationCursor(this.parent, 'admin.1', finalPipeline, { ...this.options, aggregate: 1 })`. So cluster-wide change streams are a distinct path, not just “db watch on admin.” 

## **4.3 Session forwarding**

`ChangeStream` does not interpret `session` specially. It forwards `options` downstream. The cursor strips `session` from the aggregate command body, but `AbstractCursor._initialize()` and `_getMore()` still pass execution options to `MongoClient.executeCommand(...)`, and that client method injects:

* `lsid`
* `txnNumber` when `session.inTransaction`
* `autocommit = false`
* `startTransaction = true` on the first transactional command when flagged

That means session-aware streams are supported through composition, not because `ChangeStream` manages sessions.    

## **4.4 Authentication and transport**

Authentication is also outside the stream. `MongoClient.connect()` builds the pool, hands credentials and `authSource` into it, and pooled connections run `hello` and optional SCRAM-SHA-256 during handshake. Every later stream command simply borrows a pooled connection, sends its command, and releases the connection. `ChangeStream` itself never authenticates or opens sockets.   

> **Note**
> Even though cluster watch targets the `admin` database, it does not use the `Admin` helper class. The code path is `MongoClient.watch(...)` → `ChangeStream` → `AggregationCursor('admin.1', ...)`, while `Admin` is a separate helper around `db.client.executeCommand('admin', ...)`.   

---

# **5. Verified Inferences That Matter in Real Maintenance**

The following points are not marketing claims or generic MongoDB assumptions. They are direct, source-supported conclusions drawn from how the files interact.    

| Verified inference                                                   | Why it is supported                                                                                                                                                                                      |   |            |   |                                                                                         |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | - | ---------- | - | --------------------------------------------------------------------------------------- |
| Existing streams stay bound to their original parent objects.        | `ChangeStream` stores `parent` in the constructor and never re-resolves it later. Changes to `Model.setClient(...)` or `Mongo.setClient(...)` affect future acquisition, not already-created streams.    |   |            |   |                                                                                         |
| Event mode and iterator mode share one cursor.                       | Both public consumption styles delegate to the same `this.cursor` field; the file adds no coordination layer between them.                                                                               |   |            |   |                                                                                         |
| Exhaustion is not the same as explicit stream closure.               | Cursor exhaustion eventually stops iteration, but only `ChangeStream.close()` sets stream-level `isClosed = true` and emits `'close'`.                                                                   |   |            |   |                                                                                         |
| The global `observer` singleton is not part of stream observability. | RawMongo defines `observer` as a singleton `EventEmitter`, but `change_stream.js` never imports or emits to it. Stream lifecycle is exposed through the stream’s own events instead.                     |   |            |   |                                                                                         |
| Package-root acquisition is intentionally indirect in this snapshot. | `src/rawmongo/index.js` exports `MongoClient`, `Db`, `Collection`, `Admin`, ORM types, migrations, and GridFS, but not `ChangeStream`.                                                                   |   |            |   |                                                                                         |
| `startAfter` semantics are collapsed into the `resumeAfter` path.    | The constructor seeds `resumeToken` from `resumeAfter                                                                                                                                                    |   | startAfter |   | null`, and `_initCursor()`always writes that value back to`$changeStream.resumeAfter`.  |

---

# **6. File-Level Change Hotspots**

If you modify any of the files below, you are implicitly modifying `ChangeStream` behavior even if `change_stream.js` itself does not change.     

| File                      | Why it is a hotspot                                                                           |
| ------------------------- | --------------------------------------------------------------------------------------------- |
| `driver/change_stream.js` | Stream contract, scope routing, auto-start, event loop, resume-token mutation                 |
| `driver/cursor.js`        | Aggregate/getMore/killCursors shape, batch-size defaults, lazy decode, cursor close semantics |
| `driver/mongo_client.js`  | Pool dependency, session/transaction field injection, ORM/factory auto-wiring                 |
| `driver/db.js`            | Database watch acquisition surface and db-level aggregation alignment                         |
| `driver/collection.js`    | Collection watch acquisition surface and collection aggregation path                          |
| `orm/model.js`            | `Model.watch(...)` delegation and collection-handle caching                                   |
| `orm/mongo.js`            | Factory route returning raw driver objects rather than wrapper instances                      |
| `utils/observer.js`       | Currently uninvolved; adding integration here would expand observability contract materially  |

---

# **7. Bottom-Line Mental Model**

The cleanest way to hold this module in your head is:

* **Acquire** a stream from a collection, db, client, model, factory-returned driver object, or provider-managed handle.
* **Lazily initialize** on first pull or first `'change'` listener.
* **Delegate** actual command work to `AggregationCursor` and `MongoClient.executeCommand(...)`.
* **Track** only one piece of stream-specific document state: `resumeToken`.
* **Close** the stream explicitly, because stream closure, cursor exhaustion, session ending, and client shutdown are all distinct lifecycle events in this codebase.    

That is the source-level truth of `change_stream.js`: a small orchestration layer over RawMongo’s cursor and command stack, with very little hidden magic and several carefully visible seams. 

Reply: “Begin Chapter 15” to continue.
