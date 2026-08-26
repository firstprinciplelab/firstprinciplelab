---
title: Sessions, Transactions, Authentication
description: CHAPTER 9 — Sessions, Transactions, Authentication & Wire-Level Runtime Context
section: rawmongo-change-stream
docPath: rawmongo/change-stream
category: Sessions, Transactions, Authentication
sourceFile: src/rawmongo/driver/change-stream.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Exists**

`ChangeStream` looks simple from the outside, but the runtime path beneath it crosses several other RawMongo layers: session state, transaction metadata, connection pooling, authentication, wire-protocol decoding, and optional application-container startup. This chapter documents those boundaries precisely, because `change_stream.js` itself does **not** own any of them. It stores `parent`, `pipeline`, `options`, `cursor`, `isClosed`, and `resumeToken`; then it lazy-initializes a cursor and consumes it. Everything below that point is delegated.   

The practical consequence is important: when you pass `{ session }` into a watch call, or when a stream fails because the client is not connected, or when lazy BSON decode happens one document at a time, those behaviors are real parts of the `ChangeStream` execution path even though they are implemented elsewhere. This chapter maps that full path without treating adjacent internals as extra public API.    

---

### **2. Responsibility Split Across the Stack**

The following split is what the code actually proves:

| Layer                                  | Owned responsibilities                                                                                                                                                 | Not owned here                                                                                 |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `ChangeStream`                         | Stores scope/pipeline/options, seeds and updates `resumeToken`, lazy-starts the cursor, supports iterator and evented consumption, closes the cursor and emits `close` | Connection setup, auth, session creation, transaction control, BSON parsing policy, socket I/O |
| `AggregationCursor` / `AbstractCursor` | Builds aggregate/getMore commands, manages cursor id and batches, requests lazy document delivery, decodes BSON on demand in `next()`, sends `killCursors` on close    | Change-stream semantics, resume-token ownership                                                |
| `MongoClient`                          | Parses URI during `connect()`, creates the pool, auto-wires `Model` and `Mongo`, injects `$db`, `lsid`, and transaction fields into commands                           | Change-stream event loop and resume-token mutation                                             |
| `ClientSession`                        | Owns `lsid`, transaction state flags, commit/abort helpers, `endSession()`                                                                                             | Stream lifecycle                                                                               |
| Pool / Auth / Protocol                 | Handshake, optional SCRAM-SHA-256 auth, request/response correlation, OP_MSG encoding/decoding, lazy cursor batch materialization                                      | Change-stream scope selection and stream events                                                |

This split is visible directly in `change_stream.js`, `cursor.js`, `mongo_client.js`, `session.js`, `pool.js`, `auth.js`, and `protocol.js`.       

---

### **3. Session Propagation: The Exact Path**

#### **3.1 `ChangeStream` stores and forwards options, it does not interpret sessions**

The constructor stores `options` directly on the instance. `_initCursor()` then forwards those options either into `parent.aggregate(finalPipeline, this.options)` for collection scope or into `new AggregationCursor(..., { ...this.options, aggregate: 1 })` for database and cluster scopes. There is no special branch in `ChangeStream` for `session`; the option is simply preserved and forwarded.   

#### **3.2 The cursor strips `session` out of the command body, then forwards it as execution context**

`AggregationCursor._buildAggCommand()` removes `session` from `this.options` before constructing the aggregate command document. Later, `AbstractCursor._initialize()` and `_getMore()` call `client.executeCommand(...)` with cloned execution options that include `lazyDocuments: true`; that is where the forwarded session remains relevant. In other words, `session` is not serialized into the aggregate command body by the cursor builder, but it is still sent as execution context to `MongoClient.executeCommand(...)`. 

#### **3.3 `MongoClient.executeCommand(...)` is where session metadata is actually attached**

When `options.session` exists, `MongoClient.executeCommand(...)` injects:

* `lsid`
* `txnNumber` when `session.inTransaction`
* `autocommit = false` when `session.inTransaction`
* `startTransaction = true` on the first transactional command when `session.isStartingTransaction` is set

That makes change-stream commands session-aware through composition rather than through logic inside `ChangeStream` itself. 

#### **3.4 Practical implication**

Passing a session into a watch call means the stream’s aggregate and later `getMore` requests will run through the same session-aware command injector as other driver operations. This chapter documents that forwarding behavior only; whether a specific server accepts every session/transaction combination is a server-side concern outside the scope of `change_stream.js`.   

##### **Session propagation flow**

```text picker
watch(..., { session })
        │
        ▼
ChangeStream stores options by reference
        │
        ▼
_initCursor() forwards options to AggregationCursor / aggregate()
        │
        ▼
AggregationCursor builds aggregate command
(session removed from command body)
        │
        ▼
AbstractCursor._initialize() / _getMore()
call client.executeCommand(..., execOptions)
        │
        ▼
MongoClient.executeCommand()
injects lsid / txnNumber / autocommit / startTransaction
```

---

### **4. Transaction Interaction and Its Limits**

#### **4.1 What the session object actually contains**

`ClientSession` generates an `id` wrapped as `{ id: new BSON.UUID() }` and tracks:

| Field                   | Initial value | Meaning                      |
| ----------------------- | ------------: | ---------------------------- |
| `inTransaction`         |       `false` | Transaction active flag      |
| `txnNumber`             |           `0` | Monotonic transaction number |
| `isStartingTransaction` |       `false` | First-command marker         |
| `hasEnded`              |       `false` | Ended-session marker         |
| `clusterTime`           |        `null` | Session timing metadata      |
| `operationTime`         |        `null` | Session timing metadata      |

Those fields are directly owned by `ClientSession`, not by `ChangeStream`. 

#### **4.2 Transaction lifecycle is external to the stream**

`ClientSession.startTransaction()` sets `inTransaction = true`, `isStartingTransaction = true`, and increments `txnNumber`. `commitTransaction()` and `abortTransaction()` send admin commands through `client.executeCommand("admin", ..., { session: this })`. `withTransaction(fn)` wraps that lifecycle for general driver work. `ChangeStream` never calls any of these methods. 

#### **4.3 What `ChangeStream` will do with an active transaction**

If the stream is created with a session whose `inTransaction` flag is already true, the stream’s aggregate/getMore commands will inherit the transaction metadata injection performed by `MongoClient.executeCommand(...)`. That is the exact behavior the code guarantees. `ChangeStream` does not begin, commit, retry, or abort transactions on your behalf.  

> **Warning**
> The presence of transaction metadata in the command path does **not** mean `ChangeStream` is a transaction manager. It only means the command injector will attach session/transaction fields when the supplied session says a transaction is active.  

#### **4.4 A subtle but important edge case: `endSession()` is not stream shutdown**

`ClientSession.endSession()` sets `hasEnded = true` and sends `endSessions` as a fire-and-forget admin command using `{ session: null }` to avoid recursion. But `MongoClient.executeCommand(...)` does not check `session.hasEnded`; it only checks whether `options.session` exists before injecting `lsid` and optional transaction fields. That means ending a session is **not** the same as closing a stream, and the driver does not add a “session already ended” guard at command-execution time. By inspection, stream shutdown and session shutdown are separate concerns.  

> **Best practice**
> Close the stream explicitly, then end the session explicitly. Do not rely on `endSession()` as a substitute for `stream.close()`.  

---

### **5. Connection, Authentication, and Pooling Context**

#### **5.1 The stream assumes a connected client**

`MongoClient.executeCommand(...)` throws `Client must be connected before running operations` when `this.s.pool` is absent. Since `ChangeStream` is lazy, construction can succeed long before that error would appear; the error only surfaces when `_initCursor()`, `next()`, `hasNext()`, or the event loop actually needs to run a command.  

#### **5.2 Authentication happens during pool connection, not during stream creation**

`MongoClient.connect()` parses the URI, extracts credentials and `authSource`, creates a `ConnectionPool`, and passes `auth` plus `authSource` into that pool. Each pool connection performs `hello` during handshake and then runs SCRAM-SHA-256 authentication when credentials exist. `ChangeStream` does none of this directly; it inherits the already-authenticated pooled command path.   

#### **5.3 Every stream command borrows and releases a pooled connection**

`MongoClient.executeCommand(...)` acquires a connection from the pool, sends the command, and releases the connection in `finally`. `ConnectionPool` warms `minPoolSize`, reuses available connections LIFO-style, creates new ones until `maxPoolSize`, and otherwise waits for an available connection with a timeout. Change streams therefore share the same pool mechanics as every other driver command path.  

> **Note**
> This module does not pin one socket to one `ChangeStream`. The stream owns a cursor id and command sequence, but command execution still happens through pooled connection acquisition.  

---

### **6. Wire Protocol and Lazy BSON Decode**

#### **6.1 The cursor path opts into lazy document delivery**

`AbstractCursor._initialize()` and `_getMore()` both call `client.executeCommand(...)` with `lazyDocuments: true`. At the connection/protocol layer, that means cursor batches can stay as raw `Buffer` values or iovec-like views until the cursor actually consumes a document. `AbstractCursor.next()` then deserializes the document on demand before returning it. Since `ChangeStream.next()` simply delegates to `this.cursor.next()`, change documents follow that same lazy-decode path.    

#### **6.2 Why this matters for `ChangeStream`**

This design keeps `ChangeStream` thin and memory-aware:

* initial cursor batches are not all eagerly deserialized by default
* BSON decode cost is paid when each change is actually read
* `resumeToken` is updated only after the decoded change document is returned and inspected for `_id`

That behavior is a joint result of the cursor and protocol layers, not a custom optimization inside `change_stream.js`.   

##### **Runtime trace**

```text picker
ChangeStream.next()
    → cursor.next()
       → if needed, execute aggregate/getMore with lazyDocuments: true
       → connection decodes OP_MSG framing
       → cursor batch docs remain Buffer/iovec views
       → AbstractCursor.next() deserializes one doc
    → ChangeStream updates resumeToken from change._id
```

---

### **7. Applied Recipes**

#### **7.1 Start a stream with an explicit session**

```js
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const session = client.startSession();

const stream = client.db('app').watch([], {
  session,
  fullDocument: 'default'
});

try {
  for await (const change of stream) {
    console.log(change.operationType, stream.resumeToken);
  }
} finally {
  await stream.close();
  session.endSession();
  await client.close();
}
```

This works because `ChangeStream` forwards `session` into the cursor path and `MongoClient.executeCommand(...)` injects the session metadata into the actual wire command.    

#### **7.2 Force startup under your own `try/catch` before switching to pure event mode**

```js
const stream = db.watch([], { session });

try {
  await stream.hasNext(); // forces lazy init now
} catch (err) {
  console.error('startup failed:', err);
  throw err;
}

stream.on('change', (change) => {
  console.log(change);
});

stream.on('error', (err) => {
  console.error('runtime stream error:', err);
});
```

This pattern is useful because the constructor’s auto-start hook only does `_initCursor().then(() => this._streamEvents())`; startup failures are therefore easier to surface deterministically when you explicitly await initialization first. 

#### **7.3 Keep stream closure and session closure separate**

```js
const session = client.startSession();
const stream = collection.watch([], { session });

try {
  const first = await stream.next();
  console.log(first);
} finally {
  await stream.close();   // stream lifecycle
  session.endSession();   // session lifecycle
}
```

This ordering matches the code’s ownership model. `ChangeStream.close()` sets `isClosed`, closes the cursor if present, and emits `close`; `endSession()` marks the session ended and separately sends `endSessions`. They are not interchangeable.  

#### **7.4 Use the application container to manage connection timing, not to create a special stream service**

```js
const mongo = app.resolve('mongo');
await mongo.ready();

const stream = mongo.db().collection('users').watch();

try {
  for await (const change of stream) {
    console.log(change);
  }
} finally {
  await stream.close();
  await mongo.close();
}
```

The service provider binds a `mongo` manager with `client()`, `db()`, `ready()`, and `close()`, but it does not bind a standalone `ChangeStream` service. Streams are still created from the normal client/db/collection surfaces.  

---

### **8. What `ChangeStream` Deliberately Does Not Own**

`change_stream.js` does **not**:

* create sessions
* begin or end transactions
* authenticate connections
* open sockets directly
* parse OP_MSG frames
* eagerly deserialize full cursor batches
* integrate with the global `observer` singleton

The last point is worth stating explicitly: RawMongo includes a singleton `observer` `EventEmitter` in `utils/observer.js`, but `change_stream.js` does not import or use it. Stream lifecycle is exposed through the stream’s own `change`, `error`, and `close` events instead.  

> **Note**
> This narrow scope is a feature. It keeps the module predictable: `ChangeStream` owns stream semantics; adjacent layers own transport, authentication, session state, and protocol details.

---

### **9. Summary**

`ChangeStream` sits on top of a larger runtime stack, but its own contract stays narrow and stable. It forwards execution context rather than inventing it. Sessions are attached later by `MongoClient.executeCommand(...)`; transaction flags come from `ClientSession`; authentication happens during pooled connection handshake; cursor batches are transported via OP_MSG and decoded lazily; and explicit stream closure remains separate from session or client shutdown. Understanding those seams is the key to using this module safely in production without assigning it responsibilities it does not actually implement.