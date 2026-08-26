---
title: Execution
description: CHAPTER 12 — End-to-End Execution Timelines and State Transitions
section: rawmongo-pool
docPath: rawmongo/pool/execution
category: Execution
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents `pool.js` as a running system instead of a static API surface. The emphasis is temporal: what happens first, which layer mutates which state, when ownership changes hands, and where execution returns on success, exhaustion, or failure. In RawMongo’s current design, higher layers shape commands, `MongoClient.executeCommand()` injects execution context, `ConnectionPool` borrows a ready `Connection`, and the internal `Connection` instance drives OP_MSG send/decode/resolve over one socket-backed channel. `MongoClient.connect()` also has an important side effect outside the driver layer: it globally wires `Model` and `Mongo` to the connected client and default database.

---

### **1. Startup Timeline**

#### **1.1 Client connection sequence**

The startup path begins in `MongoClient.connect()`. It parses the URL, extracts host, port, username, password, `authSource`, and pool sizes, constructs a `ConnectionPool`, forwards pool `"error"` and `"close"` events to the client, awaits `pool.connect()`, and only then auto-wires `Model` and `Mongo` and sets the default database name. `MongoClient.close()` later does only one thing: delegate to `pool.close()`.

```text picker
new MongoClient(url)
  -> client.connect()
     -> parse URL
     -> extract auth + pool sizes
     -> new ConnectionPool(...)
     -> client listens to pool "error"/"close"
     -> await pool.connect()
     -> Model.setClient(client)
     -> Mongo.setClient(client)
     -> set default DB name
```

#### **1.2 Pool warm-up sequence**

`ConnectionPool.connect()` is a warm-up loop. It creates `minPoolSize` connections by repeatedly calling `_createConnection()` and awaiting `Promise.all(...)`. `_createConnection()` allocates a new internal `Connection`, forwards `id`, `host`, `port`, `tls`, `auth`, and `authSource`, attaches a `'close'` cleanup listener, awaits `conn.connect()`, and returns the ready connection.

> **Warning**
> In the current source, warm-created connections are **not** added to `available` or `inUse`. Startup therefore creates real ready connections, but it does **not** behave like a fully tracked prefilled idle pool.

#### **1.3 One connection becoming “ready”**

`Connection.connect()` opens either `net.connect()` or `tls.connect()`, installs socket listeners for `'data'`, `'error'`, `'close'`, and `'timeout'`, enables keepalive and disables Nagle, then runs `handshake()`. `handshake()` sends `hello`, updates `_maxMessageSizeBytes` if the server reports one, and runs SCRAM-SHA-256 authentication when credentials are present. Only after that does the connection flip `isReady` to `true`.

```text picker
new Connection(...)
  -> conn.connect()
     -> net.connect() or tls.connect()
     -> handshake()
        -> hello
        -> optional SCRAM-SHA-256 auth
     -> conn.isReady = true
```

#### **1.4 Startup state transitions**

| Object              | Field                | Before startup | After successful startup                       |
| ------------------- | -------------------- | -------------- | ---------------------------------------------- |
| `client.s.pool`     | pool handle          | `null`         | `ConnectionPool` instance                      |
| `pool.closed`       | pool lifecycle       | `false`        | still `false`                                  |
| `pool.connectionId` | connection id source | `0`            | incremented as warm-up connections are created |
| `conn.socket`       | transport            | `null`         | live TCP/TLS socket                            |
| `conn.isReady`      | readiness            | `false`        | `true` after `hello` and optional auth         |
| `conn.isDestroyed`  | teardown flag        | `false`        | still `false`                                  |

These state flips are split across `MongoClient.connect()`, `ConnectionPool.connect()`, `_createConnection()`, and `Connection.connect()`.

---

### **2. Ordinary Command Timeline**

#### **2.1 The canonical execution path**

The normal driver command path is:

```text picker
Db.command(...) / Collection.execute(...) / Admin.command(...)
  -> MongoClient.executeCommand(dbName, command, options)
  -> pool.acquire()
  -> conn.command(finalCommand, options)
  -> reply decode
  -> pool.release(conn)
```

`Db.command()` and `Collection.execute()` preserve a separate `options` object and route directly into `MongoClient.executeCommand(...)`, which is the one method that always injects `$db` before the command reaches the pool. 

#### **2.2 Borrow and shape**

Inside `executeCommand()`, the client first checks that a pool exists, acquires a connection, builds `finalCommand = { ...command, $db: dbName }`, optionally injects session and transaction fields, calls `conn.command(finalCommand, options)`, and releases the borrowed connection in `finally`. That means release happens on both success and error paths.

#### **2.3 Pool-side acquire sequence**

`ConnectionPool.acquire()` first rejects if the pool is closed. Otherwise it tries, in order:

1. pop a live connection from `available` using LIFO,
2. create a new tracked connection if `inUse.size < maxPoolSize`,
3. enter a polling wait path that checks every 10 ms and fails after 5 seconds with `Connection pool wait queue timeout`.

A released live connection is pushed back onto `available`; destroyed connections are not.

```text picker
pool.acquire()
  -> if closed: throw "Pool is closed"
  -> else try available.pop()
  -> else if under max: _createConnection()
  -> else wait queue (10 ms poll, 5 s timeout)
```

#### **2.4 Connection-side send sequence**

`Connection.command()` chooses a request id, encodes the command with `WireProtocol.encode(...)`, stores `{ resolve, reject, lazyDocuments }` in `pendingRequests`, and writes the buffer to the socket. It rejects immediately if the connection is already destroyed.

#### **2.5 Decode and resolve sequence**

When data arrives, `_onData()` appends the chunk, updates `_bufferedBytes`, pauses the socket if the high watermark is reached, and starts `_drainIncoming()`. The drain loop validates message length, calls `protocol.decodeFromReader(this, msgLength)`, looks up `pendingRequests.get(msg.responseTo)`, eagerly materializes cursor batches unless `lazyDocuments === true`, then resolves or rejects the pending request and removes it from the map. Any decode failure destroys the whole connection.

```text picker
socket 'data'
  -> _onData(chunk)
  -> _drainIncoming()
     -> validate framed length
     -> decodeFromReader(...)
     -> find pending request by responseTo
     -> optional eager materialization
     -> resolve / reject request
```

> **Note**
> Ordinary command paths and cursor paths intentionally diverge here. Non-cursor paths are eager by default; cursor paths opt into `lazyDocuments: true` and skip eager batch materialization.

---

### **3. Transaction Timeline**

#### **3.1 Session creation and local transaction state**

`client.startSession()` returns a `ClientSession` with a generated `id`, `inTransaction = false`, `txnNumber = 0`, `isStartingTransaction = false`, and `hasEnded = false`. `startTransaction()` then flips `inTransaction = true`, flips `isStartingTransaction = true`, increments `txnNumber`, and stores `txnOptions`.

#### **3.2 First transactional command**

The first command in a transaction still routes through `MongoClient.executeCommand(...)`. That method injects:

* `lsid = { id: session.id }`
* `txnNumber = new BSON.Long(session.txnNumber)`
* `autocommit = false`
* `startTransaction = true` only when `session.isStartingTransaction` is still true

It then resets `session.isStartingTransaction = false` immediately after injecting the first-command flag. Later transactional commands still carry `lsid`, `txnNumber`, and `autocommit`, but not `startTransaction`.

```text picker
session.startTransaction()
  -> inTransaction = true
  -> isStartingTransaction = true
  -> txnNumber++

first executeCommand(..., { session })
  -> add lsid
  -> add txnNumber
  -> add autocommit = false
  -> add startTransaction = true
  -> set isStartingTransaction = false
```

#### **3.3 Commit and abort**

`commitTransaction()` and `abortTransaction()` are thin wrappers over `client.executeCommand("admin", ...)` with `{ session: this }`. Both reset `inTransaction` and `isStartingTransaction` in `finally`, which means local session state is cleared whether the admin command succeeds or fails. `abortTransaction()` also swallows command errors explicitly.

#### **3.4 `withTransaction()` nuance**

`withTransaction()` calls `startTransaction()`, runs the callback, then calls `commitTransaction()`. In its `catch` block it aborts only when `this.inTransaction` is still true. Because `commitTransaction()` resets `inTransaction = false` in `finally`, a commit failure leaves local state already cleared, so the later `catch` block does **not** call `abortTransaction()`. That is the exact current control flow.

> **Warning**
> This behavior is not theoretical. It follows directly from `commitTransaction()` clearing local transaction flags in `finally` before `withTransaction()` decides whether an abort is still needed.

#### **3.5 Transaction state transitions**

| Moment                                                      | `inTransaction` | `isStartingTransaction` | `txnNumber` |
| ----------------------------------------------------------- | --------------: | ----------------------: | ----------: |
| new session                                                 |         `false` |                 `false` |         `0` |
| after `startTransaction()`                                  |          `true` |                  `true` | incremented |
| after first transactional command                           |          `true` |                 `false` |   unchanged |
| after `commitTransaction()` or `abortTransaction()` finally |         `false` |                 `false` |   unchanged |

The pool itself remains unaware of these fields; they are injected above the pool at command-shaping time.

---

### **4. Cursor Timeline**

#### **4.1 Construction is local; execution is deferred**

`Collection.find()` returns a `FindCursor`, `Collection.aggregate()` returns an `AggregationCursor`, and `Db.aggregate()` returns an `AggregationCursor` with namespace `${dbName}.1` and option override `aggregate: 1`. None of those constructors performs I/O immediately. Real server interaction starts only when the cursor is first consumed. 

#### **4.2 First consumption triggers `_initialize()`**

The first `next()` or `hasNext()` call checks `executed`, then runs `_initialize()`. `_initialize()`:

1. derives `dbName` from the namespace,
2. builds the command via `_buildFindCommand()` or `_buildAggCommand()`,
3. constructs `execOptions = { ...this.options, lazyDocuments: true }`,
4. calls `client.executeCommand(dbName, cmd, execOptions)`,
5. stores `cursor.id`, `firstBatch`, and `_batchIndex`,
6. marks the cursor closed immediately when the id is missing or `"0"`.

That `lazyDocuments: true` flag is the key pool-facing cursor contract.

#### **4.3 Batch consumption and `getMore`**

`next()` consumes one document from `batch`, lazily deserializing `Buffer` or iovec-backed entries into BSON objects on demand. When the local batch is exhausted, `_getMore()` sends a `getMore` command, again with copied execution options plus `lazyDocuments: true`, updates the cursor id and `nextBatch`, and marks the cursor closed when the new id is `"0"`.

```text picker
collection.find(...)
  -> new FindCursor(...)

first next()
  -> _initialize()
     -> build find command
     -> executeCommand(..., { ...options, lazyDocuments: true })
     -> store id + firstBatch

later next()
  -> if batch empty and id live: _getMore()
  -> executeCommand(getMore, { ...options, lazyDocuments: true })
  -> store nextBatch
```

#### **4.4 Close and helper ownership**

`cursor.close()` is local-first, server-second. It flips `isClosed = true` and, when a live cursor id exists, sends `killCursors` through `client.executeCommand(...)`, swallowing any error. `Collection.findOne()` is a useful special case: it creates a cursor, applies `limit(1)`, reads one document with `next()`, and then explicitly closes that temporary cursor before returning the result. 

> **Note**
> Cursor cleanup still depends on a live client and pool. If the pool is already closed, the local `isClosed` transition still happens, but the server-side `killCursors` path can no longer complete normally.

---

### **5. Change Stream Timeline**

#### **5.1 Creation is lazy**

`watch()` on `Collection`, `Db`, or `MongoClient` returns a `ChangeStream` wrapper. The constructor stores `parent`, `pipeline`, `options`, initializes `cursor = null`, `isClosed = false`, and sets `resumeToken` from `resumeAfter` or `startAfter`. No underlying aggregation cursor exists yet.

#### **5.2 Event-emitter mode auto-starts**

The constructor listens for `"newListener"`. When the added event is `"change"` and there is no cursor yet, it immediately calls `_initCursor()` and then starts `_streamEvents()`. So adding a `"change"` listener is itself an execution trigger in the current source.

#### **5.3 Scope resolution**

`_initCursor()` builds the `$changeStream` pipeline and then chooses scope by parent type:

* `Collection` parent → `parent.aggregate(finalPipeline, this.options)`
* `Db` parent → manual `AggregationCursor(this.parent.client, \`${dbName}.1`, finalPipeline, { ...options, aggregate: 1 })`
* `MongoClient` parent → set `allChangesForCluster = true`, then manual `AggregationCursor(this.parent, 'admin.1', finalPipeline, { ...options, aggregate: 1 })`

That means change streams reuse the aggregation-cursor path rather than bypassing it.

#### **5.4 Consumption and close**

`next()`, `hasNext()`, and async iteration all lazily initialize the cursor when needed. Each returned change updates `resumeToken` from `change._id`. In event-emitter mode, `_streamEvents()` loops until closed, emitting `'change'` for each document and `'error'` when the loop fails while still open. `close()` sets `isClosed = true`, closes the underlying cursor if it exists, and then emits `'close'`.

```text picker
collection.watch(...)
  -> new ChangeStream(...)

stream.on("change", fn)
  -> constructor's newListener hook fires
  -> _initCursor()
  -> _streamEvents()
     -> while !isClosed && await hasNext()
        -> change = await next()
        -> emit("change", change)

stream.close()
  -> isClosed = true
  -> await cursor.close()
  -> emit("close")
```

---

### **6. Shutdown Timeline**

#### **6.1 The order that preserves server-side cleanup**

The cleanest shutdown path is:

```text picker
changeStream.close()
  -> cursor.close()
     -> killCursors (best effort)

session.endSession()
  -> executeCommand("admin", { endSessions: [...] }, { session: null })
     -> best effort, fire-and-forget

client.close()
  -> pool.close()
     -> destroy tracked available + inUse connections
```

This order works because cursor close and session end both still need a functioning `executeCommand()` path before the pool is torn down. `client.close()` itself does not close sessions, cursors, or change streams for you.

#### **6.2 What `pool.close()` actually does**

`ConnectionPool.close()` flips `closed = true`, destroys every tracked idle and borrowed connection, empties `available`, and clears `inUse`. Each `Connection.destroy()` rejects all pending requests, drops buffered inbound data, destroys the socket, and emits `'close'`. The connection’s `isReady` flag is **not** reset; the real terminal signal is `isDestroyed = true`.

> **Warning**
> Because `session.endSession()` is fire-and-forget and `cursor.close()` ignores `killCursors` errors, shutting the pool first can silently degrade later cleanup into local-only state changes.

---

### **7. State Transition Reference**

#### **7.1 Driver and pool state**

| Object              | Field                  | Initial   | Active                            | Final / closed          |
| ------------------- | ---------------------- | --------- | --------------------------------- | ----------------------- |
| `client.s.pool`     | pool handle            | `null`    | `ConnectionPool`                  | still set, but closed   |
| `pool.closed`       | lifecycle              | `false`   | `false`                           | `true`                  |
| `pool.available`    | idle tracked conns     | `[]`      | grows on release                  | `[]` after `close()`    |
| `pool.inUse`        | borrowed tracked conns | empty set | grows on acquire                  | cleared on `close()`    |
| `pool.connectionId` | id source              | `0`       | increments per created connection | retains last-used value |

These transitions are distributed between `MongoClient.connect()`, `ConnectionPool.acquire()`, `release()`, and `close()`.

#### **7.2 Connection state**

| Field             | Initial | Active                          | Destroyed                   |
| ----------------- | ------- | ------------------------------- | --------------------------- |
| `socket`          | `null`  | live TCP/TLS handle             | `null`                      |
| `isReady`         | `false` | `true` after handshake          | stays `true`                |
| `isDestroyed`     | `false` | `false`                         | `true`                      |
| `pendingRequests` | empty   | entries added by `command()`    | cleared by reply or destroy |
| `_bufferedBytes`  | `0`     | grows/shrinks with inbound data | reset to `0`                |

`destroy()` is the only terminal path: it rejects pending requests, clears queue state, destroys the socket, and emits `'close'`.

#### **7.3 Session, cursor, and change stream state**

| Object           | Key fields                                                        | First flip                            | Terminal flip                             |
| ---------------- | ----------------------------------------------------------------- | ------------------------------------- | ----------------------------------------- |
| `ClientSession`  | `inTransaction`, `isStartingTransaction`, `txnNumber`, `hasEnded` | `startTransaction()` / `endSession()` | commit/abort finally or `hasEnded = true` |
| `AbstractCursor` | `executed`, `id`, `batch`, `isClosed`                             | `_initialize()`                       | exhaustion or `close()`                   |
| `ChangeStream`   | `cursor`, `resumeToken`, `isClosed`                               | `_initCursor()` / first change        | `close()`                                 |

These higher-level objects own logical state, but still depend on the pool-backed `executeCommand()` path for their server-facing work.

---

### **8. Maintainer Takeaway**

The end-to-end model of RawMongo’s current driver stack is stable in one important sense:

* **higher layers shape commands,**
* **`MongoClient.executeCommand()` injects context,**
* **`ConnectionPool` owns borrow/release,**
* **the internal `Connection` owns wire I/O,**
* **and long-lived abstractions such as sessions, cursors, and change streams are thin state machines layered on top.**

What makes this module family subtle is that several important lifecycle transitions happen in different layers at different times: startup wiring happens in `MongoClient.connect()`, readiness happens inside `Connection.handshake()`, eager vs lazy reply handling is chosen in `_drainIncoming()`, and cleanup often depends on still having a live pool available when higher-level objects decide to shut down.


