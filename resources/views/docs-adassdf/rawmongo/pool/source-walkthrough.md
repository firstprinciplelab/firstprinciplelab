---
title: Source Walkthrough
description: CHAPTER 7 — Annotated Source Walkthrough and Maintainer Notes
section: rawmongo-pool
docPath: rawmongo/pool/source-walkthrough
category: Source Walkthrough
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is maintainer-facing. Instead of restating the public API, it walks the file in execution order, shows exactly which methods mutate which state, and identifies the places where adjacent RawMongo modules depend on `pool.js` behavior. It also calls out the highest-impact maintenance points in the current source, clearly separating **current behavior** from **possible future fixes**.

---

### **1. Why This Chapter Exists**

By Chapter 6, the exported API is already documented. What remains most useful is the part you need when you are:

* debugging a production issue inside the driver,
* reviewing a pull request against `pool.js`,
* deciding whether a bug belongs to the pool, protocol, session layer, or collection helpers,
* patching the file without accidentally breaking cursor behavior or command execution above it.

`pool.js` is small enough to read end-to-end, but it is also deceptively layered:

* `ConnectionPool` is the exported class,
* `Connection` is the real socket runtime,
* `WireProtocol` handles OP_MSG encode/decode,
* `ScramSHA256` handles authentication,
* `MongoClient`, `Db`, `Collection`, and `Cursor` shape what actually gets sent through the pool.

---

### **2. Execution Order Walkthrough**

#### **2.1 Direct pool startup path**

This is the exact runtime order when a caller uses `ConnectionPool` directly.

```text picker
new ConnectionPool(options)
  ->
pool.connect() or pool.acquire()
  ->
_createConnection()
  ->
new Connection({
  id, host, port, tls, auth, authSource
})
  ->
conn.connect()
  ->
net.connect(...) or tls.connect(...)
  ->
handshake()
  ->
command({ hello: 1, $db: 'admin', client: ... })
  ->
pendingRequests.set(requestId, ...)
  ->
socket.write(...)
  ->
_onData(...)
  ->
_drainIncoming()
  ->
protocol.decodeFromReader(...)
  ->
pendingRequests.get(responseTo)
  ->
resolve hello
  ->
optional SCRAM-SHA-256 auth
  ->
conn.isReady = true
```

##### **What this proves**

A connection returned by `_createConnection()` is not just socket-open. It is handshake-complete and optionally authenticated.

---

#### **2.2 Normal driver command path**

This is the path used by `Db.command()`, `Collection.execute()`, and many higher-level helpers.

```text picker
Db.command(command, options)
  or
Collection.execute(command, options)
  ->
MongoClient.executeCommand(dbName, command, options)
  ->
pool.acquire()
  ->
finalCommand = { ...command, $db: dbName }
  ->
optional session/transaction injection
  ->
conn.command(finalCommand, options)
  ->
socket write + response decode
  ->
finally { pool.release(conn) }
```

##### **What the pool sees**

The pool does **not** know:

* which `Db` object issued the command,
* whether the command came from a collection helper or admin path,
* whether the caller is in a session unless those fields were already injected above it.

It only sees:

* a complete BSON command document,
* protocol options,
* a borrow/release lifecycle.

---

#### **2.3 Cursor initialization path**

Cursor execution is the most important “special” integration.

```text picker
collection.find(...) / aggregate(...)
  ->
new FindCursor(...) / new AggregationCursor(...)
  ->
cursor._initialize()
  ->
client.executeCommand(dbName, cmd, { ...options, lazyDocuments: true })
  ->
pool.acquire()
  ->
conn.command(finalCommand, { ...options, lazyDocuments: true })
  ->
protocol.decodeFromReader(...)
  ->
request.lazyDocuments === true
  ->
NO eager materialization in pool
  ->
cursor.batch = response.cursor.firstBatch
  ->
cursor.next()
  ->
Buffer or iovec -> BSON.deserialize(...)
```

##### **Why this matters**

`pool.js` has two reply modes:

| Mode  | Trigger                          | Result                                                       |
| ----- | -------------------------------- | ------------------------------------------------------------ |
| eager | default                          | `protocol.materializeCursorBatches(msg)` runs before resolve |
| lazy  | `options.lazyDocuments === true` | raw batch entries remain `Buffer` or iovec views             |

This is the main reason `pool.js` and `cursor.js` must stay aligned.

---

### **3. Method-by-Method State Mutation Map**

#### **3.1 `ConnectionPool` mutation matrix**

| Method                 | State it mutates                                                                                               | Exact effect                                                                               |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `constructor(options)` | `options`, `host`, `port`, `minPoolSize`, `maxPoolSize`, `tls`, `available`, `inUse`, `connectionId`, `closed` | Initializes pool state only                                                                |
| `connect()`            | indirect: `connectionId` via `_createConnection()`                                                             | Creates `minPoolSize` ready connections, but does not place them in `available` or `inUse` |
| `acquire()`            | `inUse`, maybe `connectionId`, maybe `available`                                                               | Pops one idle connection or creates a new one, then marks it borrowed                      |
| `release(conn)`        | `inUse`, `available`                                                                                           | Removes from `inUse`, pushes back to `available` if still live and pool is open            |
| `_createConnection()`  | `connectionId`, plus cleanup hooks affecting `inUse` and `available` later                                     | Allocates a new internal `Connection`, registers `'close'` cleanup                         |
| `close()`              | `closed`, `available`, `inUse`                                                                                 | Marks pool closed, destroys tracked connections, clears both collections                   |

#### **3.2 `Connection` mutation matrix**

| Method                                   | State it mutates                                          | Exact effect                                                                  |
| ---------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `constructor(options)`                   | all core fields                                           | Initializes socket, queue, reader, backpressure, and pending-request state    |
| `connect()`                              | `socket`, listeners, `isReady`                            | Opens transport and marks connection ready only after handshake succeeds      |
| `handshake()`                            | `_maxMessageSizeBytes`                                    | Replaces the initial framing ceiling if `hello` returns `maxMessageSizeBytes` |
| `command(doc, options)`                  | `pendingRequests`                                         | Stores one entry keyed by request id before writing to the socket             |
| `_onData(chunk)`                         | `_chunks`, `_bufferedBytes`, `_isPaused`, `_isDraining`   | Enqueues inbound bytes and starts the drain loop                              |
| `_drainIncoming()`                       | `pendingRequests`, `_isPaused`, `_isDraining`             | Decodes replies, resolves/rejects requests, toggles pause/resume state        |
| `read*()` / `skip()` / `_consumeBytes()` | `_chunkHead`, `_chunkOffset`, `_bufferedBytes`, `_chunks` | Advances the read cursor through the inbound queue                            |
| `destroy(error)`                         | `isDestroyed`, `pendingRequests`, queue state, `socket`   | Rejects all in-flight work, clears buffers, destroys socket, emits `'close'`  |

> **Note**
> `isReady` is a historical success flag, not a live-socket flag. Once set to `true`, it is not reset on destroy.

---

### **4. Annotated Walkthrough by Source Region**

#### **4.1 Constructor region**

##### **`Connection` constructor**

This is where the file decides:

* the connection has its own copy of selected options,
* inbound parsing is queue-based instead of concat-based,
* request/response matching is per connection,
* high/low watermarks are connection-local,
* the connection begins life as `isReady = false` and `isDestroyed = false`.

##### **`ConnectionPool` constructor**

This is where the file decides:

* pool size aliases are supported (`minPoolSize` / `minSize`, `maxPoolSize` / `maxSize`),
* sizes are clamped,
* endpoint selection is single-host and single-port,
* auth settings are retained only on `this.options`, then forwarded later.

> **Warning**
> Because the pool stores the original `options` object by reference, later mutation of that object can affect future connection creation.

---

#### **4.2 Transport setup region**

##### **`Connection.connect()`**

This is the only place where sockets are created.

Confirmed behavior:

* `tls.connect({ host, port }, onConnect)` when `tls` is truthy,
* `net.connect({ host, port }, onConnect)` otherwise,
* installs listeners for `'data'`, `'error'`, `'close'`, and `'timeout'`,
* enables keepalive with `30000`,
* disables Nagle with `setNoDelay(true)`.

##### **What this region does not do**

It does not:

* pass custom TLS materials like CA or certificates,
* configure socket timeout duration,
* retry,
* reject on socket `'error'` through the local promise callback directly.

---

#### **4.3 Handshake region**

##### **`Connection.handshake()`**

This region establishes protocol readiness.

It always sends:

```js picker
{
  hello: 1,
  $db: 'admin',
  client: {
    driver: { name: 'rawnode-rawmongo', version: '1.0.0' },
    os: { type: process.platform, architecture: process.arch }
  }
}
```

Then it:

1. checks `response.ok`,
2. updates `_maxMessageSizeBytes` if the server provided one,
3. performs SCRAM-SHA-256 auth when `this.options.auth` exists.

##### **Important consequence**

Authentication is not part of the pool constructor and not part of `ConnectionPool.acquire()` itself. It is part of the connection’s own startup lifecycle.

---

#### **4.4 Command send region**

##### **`Connection.command(doc, options)`**

This is the file’s most important runtime join-point.

It does four things:

1. assigns or accepts a request id,
2. encodes the OP_MSG buffer,
3. stores a `pendingRequests` entry,
4. writes to the socket.

The tracked pending entry shape is:

```js picker
{ resolve, reject, lazyDocuments }
```

##### **Why the ordering matters**

The code stores the pending entry before the write completes. That is correct for asynchronous reply matching.

##### **What it intentionally leaves out**

There is no:

* per-request timeout,
* outbound drain queue,
* retry,
* session injection,
* `$db` injection.

Those concerns belong elsewhere or do not exist in the current implementation.

---

#### **4.5 Inbound parse region**

##### **`_onData(chunk)` + `_drainIncoming()`**

This region is the core of the runtime.

###### **Step-by-step**

1. chunk is appended,
2. `_bufferedBytes` grows,
3. socket may pause at the high watermark,
4. `_drainIncoming()` loops while enough bytes are present,
5. the next framed length is peeked,
6. message length is sanity-checked,
7. `protocol.decodeFromReader(this, msgLength)` parses the message,
8. `pendingRequests.get(msg.responseTo)` finds the waiter,
9. eager materialization runs unless `lazyDocuments` is true,
10. request is deleted and resolved or rejected.

##### **Critical design choice**

The `Connection` object doubles as the streaming reader. That is why the class implements:

* `peekInt32LE()`
* `readInt32LE()`
* `readUInt32LE()`
* `readUInt8()`
* `readBytes(length)`
* `skip(length)`
* `skipCString(maxBytes)`

This reader contract is what binds `pool.js` to the active `WireProtocol.decodeFromReader(...)` implementation.

---

#### **4.6 Teardown region**

##### **`destroy(error)`**

This is the file’s one-stop failure boundary.

It is idempotent and does all of the following on first entry:

* sets `isDestroyed = true`,
* rejects every pending request,
* clears `pendingRequests`,
* clears the inbound queue and related counters,
* destroys the socket and nulls it,
* emits `'close'`.

##### **What adjacent code depends on**

`ConnectionPool._createConnection()` attaches:

```js picker
conn.on('close', () => {
  this.inUse.delete(conn);
  const index = this.available.indexOf(conn);
  if (index !== -1) this.available.splice(index, 1);
});
```

That means the pool’s cleanup strategy depends on connection-level `'close'`, not on pool-level lifecycle events.

---

### **5. Cross-Module Contracts That Matter**

#### **5.1 Contract with `MongoClient`**

`MongoClient.connect()` assumes:

* it can build a pool from host/port/auth/tls data,
* `await pool.connect()` is the startup entry point,
* the pool may emit `'error'` and `'close'`.

`MongoClient.executeCommand()` assumes:

* `pool.acquire()` returns a ready connection,
* it can add `$db`,
* it can add session/transaction fields,
* `pool.release(conn)` in `finally` is always correct.

##### **Confirmed asymmetry**

`MongoClient` attaches:

```js picker
this.s.pool.on("error", ...)
this.s.pool.on("close", ...)
```

but `ConnectionPool` does not emit those events in the current file.

---

#### **5.2 Contract with `cursor.js`**

`cursor.js` assumes:

* `executeCommand(..., { ...options, lazyDocuments: true })` preserves raw batch entries,
* batch entries may be either `Buffer` or iovec views,
* deserialization may happen one document at a time in `next()`.

##### **Why this is important**

If `pool.js` stops honoring `lazyDocuments`, cursor iteration becomes eagerly materialized again and the current cursor code path loses its intended memory/CPU behavior.

---

#### **5.3 Contract with `session.js`**

`ClientSession` creates:

```js picker
this.id = { id: new BSON.UUID() };
```

`MongoClient.executeCommand()` later injects:

```js picker
finalCommand.lsid = { id: session.id };
```

That means the current command path wraps the session id object one level deeper than the session constructor already did.

> **Warning**
> This is not a `pool.js` bug, but the pool faithfully transmits whatever the higher layer gives it. If session commands look malformed on the wire, the fix belongs above the pool.

---

#### **5.4 Contract with `collection.js`**

`Collection.execute(command, options)` correctly forwards execution options to `client.executeCommand(...)`.

But several higher-level helpers build command bodies and then call `execute(cmd)` without forwarding the original execution options separately.

##### **Examples visible in the current source**

* `insertMany()` forwards only `{ documents, identifier }` as execution options.
* `_update()` calls `this.execute(cmd)` after embedding some behavior into the command body.
* helpers like `distinct()` and `countDocuments()` spread `options` into the command object, not necessarily into execution options.

##### **Why this matters for the pool**

The pool only sees the final command and the final execution options. If a collection helper drops `options.session`, the pool cannot reconstruct it.

---

### **6. Non-Stable Internals That Other Modules Already Rely On**

These are implementation details, but adjacent code already depends on them.

| Internal behavior                                                             | Who relies on it                                            | Why it matters                                                  |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------- |
| `acquire()` returns the internal `Connection` object directly                 | `MongoClient.executeCommand()` and direct low-level callers | That object provides `command()` and emits `'close'`            |
| `conn.command(..., { lazyDocuments: true })` suppresses eager materialization | `cursor.js`                                                 | Lazy cursor decoding depends on it                              |
| `readBytes(length)` may return an iovec object on cross-chunk reads           | `protocol.js` and `cursor.js`                               | The decode and cursor paths must both tolerate non-Buffer views |
| `destroy()` emits `'close'` after cleanup                                     | `ConnectionPool._createConnection()`                        | Pool cleanup removes dead connections using that event          |
| `pendingRequests` is keyed by request id / `responseTo`                       | all concurrent command use on one connection                | Reply routing depends on it                                     |
| `hello.maxMessageSizeBytes` rewrites `_maxMessageSizeBytes`                   | `Connection` framing checks                                 | Server-advertised limits influence later decode validation      |

> **Warning**
> These are real runtime contracts, even though they are not exported as stable package-level API.

---

### **7. High-Impact Maintenance Points**

This section is intentionally about **where to patch**, not about pretending those fixes already exist.

#### **7.1 Maintenance matrix**

| Concern                       | Current location                                                           | Current behavior                                                            | Why it matters                                                                       | Possible patch point                                                             |
| ----------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| warm-up tracking              | `ConnectionPool.connect()`                                                 | creates connections but does not store them in `available` / `inUse`        | makes warm-up untracked and `close()` incomplete for those connections               | track returned connections in `available` during `connect()`                     |
| pool-level event forwarding   | `ConnectionPool._createConnection()` / `Connection._onError()` / `close()` | pool never emits `'error'` or `'close'`                                     | `MongoClient` listens for events the pool does not emit                              | forward connection events at pool level or stop attaching unused listeners above |
| early connect rejection       | `Connection.connect()`                                                     | socket `'error'` does not directly call the promise’s local `reject`        | early network failures are not modeled as cleanly as handshake failures              | wire early socket failure into the `connect()` promise path                      |
| waiter cleanup                | `ConnectionPool.acquire()`                                                 | waiter interval is cleared on success, but the 5 s timeout is not cleared   | unnecessary timer callback still fires later                                         | clear the timeout when the waiter resolves                                       |
| waiters after close           | `ConnectionPool.acquire()` / `close()`                                     | existing waiters are not actively canceled by `close()`                     | shutdown can leave callers waiting until timeout                                     | keep explicit waiter records and reject them on close                            |
| live-idle scan                | `ConnectionPool.acquire()`                                                 | only the single popped idle connection is checked for `isDestroyed`         | destroyed entries deeper in `available` are not skipped proactively                  | scan until a live idle connection is found or stack is empty                     |
| low-level tuning pass-through | `ConnectionPool._createConnection()`                                       | does not forward `maxMessageSizeBytes`, `maxMessagesPerTick`, or watermarks | constructor supports them at `Connection` level but pool users cannot configure them | forward selected tuning keys when creating `Connection`                          |
| request id `0` edge           | `Connection.command()` + `WireProtocol.encode()`                           | `0` is falsy in both places                                                 | wrap-around can desync pending map and sent header id                                | treat `0` as a valid explicit request id instead of falling back                 |
| rich TLS options              | `Connection.connect()` / `_createConnection()`                             | transport choice is boolean only                                            | limits secure deployment flexibility                                                 | pass explicit TLS options through the pool and into `tls.connect()`              |
| request deadlines             | `Connection.command()`                                                     | no per-request timeout exists                                               | hung operations depend on connection teardown or higher-level timeout                | add timer support to `pendingRequests` entries if desired                        |

> **Note**
> These are maintenance notes, not part of the current API contract. If any of them are implemented, the behavior documented in earlier chapters should be updated accordingly.

---

#### **7.2 Highest-risk patch areas**

##### **Patch area A: protocol/reader compatibility**

Because `protocol.js` currently contains duplicate `decodeFromReader()` and `materializeCursorBatches()` definitions, any patch that changes:

* `readBytes()`,
* iovec behavior,
* eager vs lazy batch materialization,

must be tested against cursor initialization and `next()` iteration.

##### **Patch area B: pool startup and shutdown**

If you change `connect()` to track warm-created connections, you also need to reason about:

* whether they belong in `available`,
* whether `close()` should now destroy them,
* whether `acquire()`’s capacity rules should count them.

##### **Patch area C: event semantics**

If you add pool-level `'error'` or `'close'` emissions, you are changing observable behavior not just for direct pool users, but also for `MongoClient`, which already subscribes to those events.

---

### **8. Maintainer-Safe Trace Harness**

This snippet helps trace real execution order without modifying source files permanently.

```js picker
import { ConnectionPool } from '#rawmongo';

function poolState(pool) {
  return {
    closed: pool.closed,
    available: pool.available.length,
    inUse: pool.inUse.size,
    nextConnectionId: pool.connectionId
  };
}

function connState(conn) {
  return {
    id: conn.id,
    isReady: conn.isReady,
    isDestroyed: conn.isDestroyed,
    pending: conn.pendingRequests.size,
    bufferedBytes: conn._bufferedBytes,
    paused: conn._isPaused
  };
}

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  maxPoolSize: 2
});

console.log('[pool:new]', poolState(pool));

const conn = await pool.acquire();

console.log('[pool:after acquire]', poolState(pool));
console.log('[conn:after acquire]', connState(conn));

conn.on('error', (err) => {
  console.error('[conn:error]', err.message, connState(conn));
});

conn.on('close', () => {
  console.error('[conn:close]', connState(conn));
});

const originalCommand = conn.command.bind(conn);
conn.command = async (doc, options = {}) => {
  console.log('[conn:command:start]', { doc, options, state: connState(conn) });
  try {
    const res = await originalCommand(doc, options);
    console.log('[conn:command:ok]', { responseTo: res.responseTo, ok: res.ok });
    return res;
  } catch (err) {
    console.error('[conn:command:error]', {
      message: err.message,
      cause: err.cause
    });
    throw err;
  }
};

try {
  await conn.command({ ping: 1, $db: 'admin' });
} finally {
  if (!conn.isDestroyed) {
    pool.release(conn);
    console.log('[pool:after release]', poolState(pool));
  }

  await pool.close();
  console.log('[pool:after close]', poolState(pool));
}
```

#### **What this harness is good for**

| Use case                           | Why it helps                                     |
| ---------------------------------- | ------------------------------------------------ |
| confirming acquire/release balance | shows `inUse` and `available` transitions        |
| spotting hung requests             | shows `pendingRequests.size` over time           |
| checking liveness                  | shows `isDestroyed` and `isReady` separately     |
| diagnosing transport failures      | logs connection `'error'` and `'close'` directly |
| validating direct command shape    | logs the exact document sent to `conn.command()` |

---

### **9. What This Chapter Adds to the Module Documentation**

Earlier chapters explained **what** the module does. This chapter explains **how the file is wired together**:

* the exact runtime order from pool creation to reply resolution,
* the fields each method mutates,
* the hidden contracts that adjacent modules already depend on,
* the highest-impact maintenance points in the current source,
* and the safest way to trace the file in a live debugging session.

That perspective is the difference between using `pool.js` and maintaining it.



