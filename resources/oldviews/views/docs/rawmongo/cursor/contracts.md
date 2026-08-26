---
title: Integration Contracts
description: CHAPTER 5 — Integration Contracts, Resource Ownership & Internal Boundaries
docPath: rawmongo/cursor
category: Integration Contracts
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Introduction**

Chapters 1 through 4 covered the cursor API itself: what it does, how it is consumed, how options flow, and how it behaves operationally. This chapter covers the next layer out: **how `cursor.js` is actually used by the rest of RawMongo**, which module owns cleanup in each path, which internal assumptions adjacent code depends on, and which seams are clearly implementation details rather than stable cursor API. 

This matters because RawMongo does not treat cursors as isolated objects. They are constructed by `Collection` and `Db`, wrapped by `ChangeStream`, executed through `MongoClient`, and, in some cases, hidden behind convenience methods like `findOne()` and `chunk()`. Understanding those relationships is what makes cursor usage predictable in production.    

---

### **2. Where This Module Sits at Runtime**

#### **2.1 Construction entry points**

In this source snapshot, the normal way to obtain a cursor is **not** to instantiate `FindCursor` or `AggregationCursor` directly from the top-level package barrel. Instead, adjacent driver modules construct them for you:

| Entry point                               | What it returns     | Ownership model                        | Notes                                                       |
| ----------------------------------------- | ------------------- | -------------------------------------- | ----------------------------------------------------------- |
| `Collection.find(filter, options)`        | `FindCursor`        | caller owns cursor lifecycle           | collection-scoped query                                     |
| `Collection.findOne(filter, options)`     | one document        | method owns temporary cursor lifecycle | implemented via `find(...).limit(1)` + `next()` + `close()` |
| `Collection.aggregate(pipeline, options)` | `AggregationCursor` | caller owns cursor lifecycle           | collection-scoped aggregation                               |
| `Db.aggregate(pipeline, options)`         | `AggregationCursor` | caller owns cursor lifecycle           | database-level aggregate via `aggregate: 1` override        |
| `Collection.watch(...)`                   | `ChangeStream`      | caller owns stream lifecycle           | wraps an underlying `AggregationCursor`                     |
| `Db.watch(...)`                           | `ChangeStream`      | caller owns stream lifecycle           | database-level change stream                                |
| `MongoClient.watch(...)`                  | `ChangeStream`      | caller owns stream lifecycle           | cluster-level change stream                                 |

`Collection.find()` constructs `new FindCursor(...)`, `Collection.aggregate()` constructs `new AggregationCursor(...)`, and `Collection.findOne()` explicitly creates a temporary cursor, reads one document, then closes it before returning. `Collection.watch()` returns `new ChangeStream(this, pipeline, options)`. 

`Db.watch()` also returns `new ChangeStream(this, pipeline, options)`, while `Db.aggregate()` constructs a database-level `AggregationCursor` using namespace `${databaseName}.1` and injects `{ ...options, aggregate: 1 }`. That proves the aggregation cursor is intentionally used for more than collection-local pipelines. 

`MongoClient.watch()` is the cluster-level entry point and returns `new ChangeStream(this, pipeline, options)`. The package-level `src/rawmongo/index.js` snapshot exports `MongoClient`, `Db`, `Collection`, and `Admin`, but the shown barrel does **not** re-export `FindCursor` or `AggregationCursor`, so the practical public construction path is through the driver objects above.  

#### **2.2 ASCII integration map**

```text picker
MongoClient
   ├── db(name) ----------------------> Db
   │                                      ├── aggregate(...) ----> AggregationCursor
   │                                      ├── watch(...) --------> ChangeStream
   │                                      └── collection(name) --> Collection
   │                                                                  ├── find(...) ------> FindCursor
   │                                                                  ├── findOne(...) ---> temporary FindCursor
   │                                                                  ├── aggregate(...) -> AggregationCursor
   │                                                                  └── watch(...) -----> ChangeStream
   │
   └── watch(...) --------------------> ChangeStream
                                             └── wraps AggregationCursor internally
```

This is the real layering contract for `cursor.js` inside RawMongo. `cursor.js` is the result-consumption layer; `Collection`, `Db`, and `ChangeStream` are the construction and orchestration layers around it.   

---

### **3. The Command-Execution Contract with `MongoClient`**

#### **3.1 `cursor.js` does not talk to the wire directly**

`cursor.js` never opens sockets and never writes protocol frames itself. Its job is to build commands and delegate execution to `client.executeCommand(...)`. `_initialize()` and `_getMore()` both derive `dbName` and command payloads from cursor state, then pass those commands into the client layer.  

By contrast, `MongoClient.executeCommand()` is where RawMongo:

* checks connectivity
* acquires a pooled connection
* injects `$db`
* injects session and transaction fields when applicable
* calls `conn.command(...)`
* releases the connection in a `finally` block

That means the cursor is **stateful about query progress**, but **stateless about transport ownership**. It does not pin a dedicated socket in its own instance state. 

#### **3.2 Connection ownership is command-scoped, not cursor-scoped**

The cursor object survives across many server round trips, but each server round trip is delegated separately:

* initial batch via `_initialize()`
* subsequent batches via `_getMore()`
* optional cleanup via `close()`

Each one goes back through `MongoClient.executeCommand()`, which acquires and releases a pooled connection around that single command. The cursor therefore owns **cursor ID state**, not a pool checkout.  

> **Note**
> This design is why cursor lifecycle and connection lifecycle are different concerns in RawMongo. Closing a cursor does not close the client, and closing the client does not imply graceful consumption of every still-open cursor.

#### **3.3 Raw server replies are normalized only at the cursor boundary**

The client layer returns the raw command result from `conn.command(...)`. `cursor.js` then expects a MongoDB cursor reply shape and reads:

* `response.cursor.id`
* `response.cursor.firstBatch`
* `response.cursor.nextBatch`

The cursor module does not normalize those into custom wrapper objects. It consumes the server reply shape directly and turns only individual documents into deserialized JavaScript values as they are read.  

---

### **4. Session and Transaction Propagation**

#### **4.1 The session field is deliberately stripped from command builders**

`_buildFindCommand()` removes `session` from `this.options` before returning the `find` command document. `_buildAggCommand()` removes both `session` and `noCursorTimeout` before returning the aggregate command document. This shows that cursor builders do **not** intend to place session metadata directly inside the BSON command body. 

#### **4.2 Session metadata is forwarded as execution options**

After building the command, `_initialize()` and `_getMore()` construct execution options by copying `this.options` and forcing `lazyDocuments: true`. Those execution options are then passed as the third argument to `client.executeCommand(dbName, cmd, execOptions)`. In other words:

* builder methods shape the **command**
* cursor execution forwards **execution options**
* the client layer decides how those options become wire-level command fields  

#### **4.3 `MongoClient.executeCommand()` is where transaction fields are injected**

`MongoClient.executeCommand()` inspects `options.session`. When present, it adds:

* `lsid`
* `txnNumber`
* `autocommit: false`
* `startTransaction: true` on the first command in a transaction

That makes `cursor.js` session-aware by delegation rather than by embedding session logic itself. The cursor does not need to know transaction state details; it only needs to forward `options.session` through the execution path. 

#### **4.4 Transaction lifecycle belongs to `ClientSession`, not the cursor**

`ClientSession.startTransaction()` sets `inTransaction`, increments `txnNumber`, and marks the first command with `isStartingTransaction`. `commitTransaction()` and `abortTransaction()` both call back into `client.executeCommand(...)` with `{ session: this }`. This confirms the intended separation of concerns:

* cursor: query/result lifecycle
* session: transaction lifecycle
* client: wire-level session/transaction injection 

#### **4.5 Important caveat: `count()` and `close()` do not follow the same path**

`FindCursor.count()` builds a separate `count` command using `...this.options`, optionally adds `limit` and `skip`, and then calls `this.client.executeCommand(dbName, cmd)` **without** the third execution-options argument. `close()` similarly sends `killCursors` with no separate execution options. That means these helper paths are not execution-equivalent to `_initialize()` and `_getMore()`, which explicitly pass `execOptions` and rely on the client layer for session injection.   

> **Warning**
> In session-sensitive or transaction-sensitive code, treat `count()` / `size()` and `close()` as adjacent commands, not as identical extensions of the main cursor iteration path.

---

### **5. The Event Model Boundary: Cursor vs Change Stream**

#### **5.1 Why plain cursors are not RawMongo’s event-delivery abstraction**

`AbstractCursor` inherits from `EventEmitter`, which makes event subscription technically possible at the class level. But the adjacent driver module that actually advertises and implements evented consumption is `ChangeStream`, not plain query cursors. `ChangeStream` is the layer that documents and emits `change`, `error`, and `close` around an underlying `AggregationCursor`.  

#### **5.2 `ChangeStream` is a wrapper over `AggregationCursor`**

For collection-scoped streams, `ChangeStream` simply calls `parent.aggregate(finalPipeline, options)`. For database-scoped and cluster-scoped streams, it constructs an `AggregationCursor` manually and overrides `aggregate: 1`. It then delegates `next()`, `hasNext()`, and async iteration to that cursor. On top of that delegation, it adds:

* resume token tracking
* event emission
* stream lifecycle state (`isClosed`)  

#### **5.3 Supported evented path**

| Abstraction         | Async iteration | Evented delivery                        | Resume token tracking | Underlying cursor   |
| ------------------- | --------------- | --------------------------------------- | --------------------- | ------------------- |
| `FindCursor`        | Yes             | not documented as the delivery contract | No                    | self                |
| `AggregationCursor` | Yes             | not documented as the delivery contract | No                    | self                |
| `ChangeStream`      | Yes             | Yes (`change`, `error`, `close`)        | Yes                   | `AggregationCursor` |

This is the clean boundary to remember: **use cursors for batch/result traversal; use change streams for evented database change delivery.** 

---

### **6. Resource Ownership and Cleanup Rules**

#### **6.1 Ownership matrix**

| Path                        | Who creates the cursor/stream? | Who is expected to close it?  | Notes                                           |
| --------------------------- | ------------------------------ | ----------------------------- | ----------------------------------------------- |
| `collection.find(...)`      | `Collection`                   | caller                        | plain `FindCursor`                              |
| `collection.aggregate(...)` | `Collection`                   | caller                        | plain `AggregationCursor`                       |
| `db.aggregate(...)`         | `Db`                           | caller                        | DB-level `AggregationCursor`                    |
| `collection.findOne(...)`   | `Collection`                   | `Collection.findOne()` itself | temporary cursor is auto-closed                 |
| `collection.watch(...)`     | `Collection`                   | caller closes `ChangeStream`  | `ChangeStream.close()` closes underlying cursor |
| `db.watch(...)`             | `Db`                           | caller closes `ChangeStream`  | wrapper closes inner cursor                     |
| `client.watch(...)`         | `MongoClient`                  | caller closes `ChangeStream`  | cluster-level watch wrapper                     |

`Collection.findOne()` is the clearest example of auto-owned cursor cleanup: it creates `this.find(...).limit(1)`, reads one result with `next()`, then always calls `await cursor.close()` before returning. That is a higher-level convenience method layered on top of cursor semantics. 

`ChangeStream.close()` sets its own closed state, closes the underlying cursor if present, and emits `close`. So once a cursor is wrapped by a `ChangeStream`, the stream becomes the lifecycle owner from the caller’s point of view. 

#### **6.2 Natural exhaustion vs explicit close**

`cursor.js` marks the cursor closed when the server cursor ID is missing or zero-like after initialization or `getMore()`. Explicit `close()` is different: it marks the cursor closed immediately and then sends a best-effort `killCursors`. These are two distinct closure paths:

* **natural exhaustion**: server says there is nothing left
* **explicit close**: caller stops early and asks for cleanup 

#### **6.3 Adjacent code follows those rules explicitly**

`Collection.chunk(size, callback)` shows the intended integration style: it consumes a cursor with `for await...of`, and if the callback returns `false`, it closes the cursor explicitly before returning early. That is exactly the ownership pattern a caller should use when a cursor may stop before natural exhaustion. 

> **Tip**
> When you are writing higher-level utilities on top of RawMongo cursors, model them after `findOne()` and `chunk()`: decide clearly whether the helper owns the cursor internally or returns it to the caller.

---

### **7. Internal Contracts Adjacent Modules Rely On**

#### **7.1 Namespace contract**

`cursor.js` repeatedly splits `namespace` at the first `.` to derive `dbName` and collection-like target names. Adjacent modules rely on that by creating namespaces such as:

* `${db.databaseName}.${collectionName}`
* `${databaseName}.1`
* `'admin.1'`

This is why database-level and cluster-level aggregate flows can reuse `AggregationCursor` without a special subclass. The cursor does not validate “real collection names”; it trusts the namespace string supplied by adjacent code.   

#### **7.2 Option-overlay contract**

`_buildAggCommand()` returns a default aggregate command but spreads `...cmdOptions` afterward. `Db.aggregate()` and `ChangeStream` rely on that behavior by passing `{ aggregate: 1 }` in options. Without that spread order, database-level and cluster-level aggregate integration would not work through the same cursor class.   

The same general pattern exists on the find side as well: `_buildFindCommand()` spreads `...this.modifiers` and then `...commandOptions`, so raw option keys can override builder output. That is flexible, but it also means adjacent abstractions must be careful not to pass conflicting keys unless that override is intentional. 

#### **7.3 Reply-shape contract**

`_initialize()` and `_getMore()` both assume MongoDB cursor reply documents with a `cursor` field containing `id`, `firstBatch`, and `nextBatch`. Any lower-level change to command result shape would break cursor behavior directly because this file does not normalize reply structure before reading it.  

#### **7.4 Lazy-document contract**

`next()` assumes that a batch item may already be a deserialized object, a raw `Buffer`, or an iovec-like object carrying `__iovec === 1`. `_initialize()` and `_getMore()` force `lazyDocuments: true`, so the adjacent protocol/pool layer is expected to deliver cursor documents in one of those BSON-deserializable raw shapes. That is a private but critical boundary between the cursor module and lower driver internals.  

#### **7.5 Scratch-buffer contract**

The `_bsonSlab` and `_bsonSlabOffset` fields exist only to support `_coalesceIovec(...)`. They are not public cursor state, but they are part of the internal decode contract that keeps repeated small iovec merges from allocating a new buffer every time. Adjacent modules should treat those fields as implementation details, not as introspection hooks.  

---

### **8. Verification Notes and Integration Sharp Edges**

#### **8.1 Cursor-level `explain()` is an adjacent expectation, not a documented cursor API here**

`Collection.explain(verbosity)` constructs a cursor and then calls `cursor.explain(verbosity)` for both `find()` and `aggregate()`. That expectation clearly exists in the collection layer. In this cursor documentation set, however, `explain()` is not part of the documented cursor API surface established from `cursor.js` itself, so this integration point should be treated as **⚠️ Needs verification** for this exact source snapshot.  

#### **8.2 `isClosed` is both state and method name**

The cursor file assigns `this.isClosed = false` and also defines an `isClosed()` method. That means adjacent code should treat `cursor.isClosed` as the reliable state field. This naming collision is not just cosmetic; it affects runtime shape. 

#### **8.3 `rewind()` is local-state reset only**

`rewind()` clears local execution state and throws `Error('Cursor is closed')` if already closed, but it does not send `killCursors`. As an integration rule, helpers and wrappers should prefer a fresh cursor or `clone()` over rewinding an already-executed cursor that may still correspond to a live server cursor.  

#### **8.4 `count()` is outside the main iteration contract**

Because `FindCursor.count()` is a standalone command helper rather than a reused iteration path, higher-level utilities should not assume that `count()` shares exactly the same session, transaction, or lazy-document behavior as `next()` and `hasNext()`. It belongs to the same cursor object, but not to the same command path.  

---

### **9. Integration Examples**

#### **9.1 Collection-level construction**

```js picker
const cursor = db.collection('users').find({ active: true });

try {
  for await (const doc of cursor) {
    console.log(doc.email);
  }
} finally {
  await cursor.close();
}
```

**What this demonstrates:** `Collection.find()` is the standard entry point, and the caller owns lifecycle once a plain cursor is returned. 

---

#### **9.2 Method-owned lifecycle with `findOne()`**

```js picker
const user = await db.collection('users').findOne({ email: 'a@example.com' });
console.log(user);
```

**What this demonstrates:** `findOne()` is not a special wire protocol path in this file set. It is a convenience wrapper that internally creates a `FindCursor`, applies `limit(1)`, reads one document with `next()`, then closes the cursor before returning. 

---

#### **9.3 Database-level aggregation**

```js picker
const cursor = db.aggregate([
  { $currentOp: {} }
]);

const rows = await cursor.toArray();
console.log(rows);
```

**What this demonstrates:** `Db.aggregate()` reuses `AggregationCursor` by constructing namespace `${databaseName}.1` and overriding the aggregate command target to `1`. That is an intentional integration pattern, not an accident.  

---

#### **9.4 Evented change delivery is a different abstraction**

```js picker
const stream = db.collection('users').watch();

stream.on('change', (change) => {
  console.log(change);
});

stream.on('error', (err) => {
  console.error(err);
});

stream.on('close', () => {
  console.log('stream closed');
});
```

**What this demonstrates:** event delivery belongs to `ChangeStream`, which wraps an `AggregationCursor` internally and emits `change`, `error`, and `close`. Plain cursors are the batch-iteration primitive; change streams are the evented abstraction.  

---

#### **9.5 Session-aware iteration path**

```js picker
const session = client.startSession();
session.startTransaction();

try {
  const cursor = db.collection('orders').find({ status: 'pending' }, { session });

  for await (const doc of cursor) {
    console.log(doc._id);
  }

  await session.commitTransaction();
} catch (err) {
  await session.abortTransaction();
  throw err;
}
```

**What this demonstrates:** the cursor forwards `session` through execute options, and `MongoClient.executeCommand()` is the layer that injects `lsid`, `txnNumber`, `autocommit`, and `startTransaction`. The cursor participates in transactions, but it does not author transaction fields itself.   

---

### **10. Summary**

This chapter defines the practical contract around `cursor.js`:

* `Collection`, `Db`, and `ChangeStream` are the real construction layers around cursors.
* `MongoClient.executeCommand()` is the transport and session/transaction injection layer.
* `ChangeStream` is the evented wrapper over `AggregationCursor`.
* `Collection.findOne()` is an owned temporary-cursor helper.
* database-level and cluster-level aggregate flows work because `AggregationCursor` intentionally accepts command-target overrides like `aggregate: 1`.
* several important seams — namespace shape, raw reply shape, lazy document buffers, and option overlay behavior — are **real internal contracts**, but they are **not** stable public API promises by themselves.    

That is the boundary to keep in mind when you build higher-level helpers: use cursor objects for traversal, use change streams for evented change delivery, and let the client/session layers own transport and transaction semantics.
