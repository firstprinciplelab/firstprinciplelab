---
title:  Error Propagation
description: CHAPTER 14 — Error Propagation, Recovery Boundaries, and Caller-Visible Failure Modes
section: rawmongo-pool
docPath: rawmongo/pool/error-propagation
category: Error Propagation
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`pool.js` sits at the point where local driver errors, remote MongoDB command failures, socket failures, protocol decode failures, and higher-level session/cursor abstractions all meet. This chapter documents exactly how those failures travel through the current source: which ones reject promises, which ones emit events, which ones are swallowed, which ones destroy the underlying connection, and which ones are only visible above the pool.

---

### **1. Error Surface by Layer**

The fastest way to debug RawMongo failure behavior is to identify which layer actually owns the error.

| Layer                          | Main failure shape                                            | How it surfaces                                                  |
| ------------------------------ | ------------------------------------------------------------- | ---------------------------------------------------------------- |
| `ConnectionPool`               | borrow lifecycle problems                                     | thrown / rejected promises from `acquire()`                      |
| internal `Connection`          | socket, protocol, pending-request, teardown problems          | promise rejection, connection `'error'`, connection `'close'`    |
| `MongoClient.executeCommand()` | command shaping, session/transaction injection context        | rethrows lower-layer failure after `finally` release             |
| `ClientSession`                | local transaction-state validation and admin command wrappers | synchronous throws, async rejects, or swallowed cleanup failures |
| `AbstractCursor`               | initialization, `getMore`, local BSON materialization         | rejected `next()` / `hasNext()` / `toArray()` / async iteration  |
| `ChangeStream`                 | cursor-backed stream loop failures                            | rejected iterator calls or emitted `'error'` in event mode       |

> **Note**
> `pool.js` does not retry automatically, does not classify operations as retryable, and does not expose a pool-level retry policy.

---

### **2. Startup and Connection-Establishment Failures**

#### **2.1 Pool-level startup**

There are two startup entry points:

* `pool.connect()`
* `pool.acquire()`

`pool.connect()` warm-creates `minPoolSize` connections and rejects if any `_createConnection()` call rejects. `pool.acquire()` rejects immediately when `closed === true`, and later rejects with `Connection pool wait queue timeout` if it cannot obtain a tracked connection within 5 seconds.

| Failure point                                | Current error surface                         |
| -------------------------------------------- | --------------------------------------------- |
| pool already closed                          | `Error('Pool is closed')`                     |
| wait queue times out                         | `Error('Connection pool wait queue timeout')` |
| warm-created connection fails during startup | `pool.connect()` rejects                      |

#### **2.2 Connection startup**

`Connection.connect()` creates the socket, attaches listeners, and then runs `handshake()`.

`handshake()` can fail because:

* `hello` failed,
* `hello` returned falsy `ok`,
* SCRAM auth failed.

Those failures reject the handshake path, which then calls `destroy(err)` and rejects the promise created by `connect()`.

#### **2.3 Socket error path nuance**

There is an important source-visible edge here:

* socket `'error'` is handled by `_onError(err)`,
* `_onError(err)` emits `'error'` on the connection and then destroys it,
* but `Connection.connect()` does **not** directly wire socket `'error'` into the local promise’s `reject(...)` callback.

> **Warning**
> Handshake failures have a clean promise rejection path. Early raw socket errors do not use the same direct rejection wiring in the current source.

#### **2.4 Startup/auth error examples**

These are exact visible error texts from the current source family.

| Failure point                | Error text                                                |
| ---------------------------- | --------------------------------------------------------- |
| `hello` reply not OK         | `Handshake failed`                                        |
| first SCRAM step rejected    | `Auth Step 1 Failed: ...`                                 |
| server nonce mismatch        | `Server nonce does not match client nonce (MITM attack?)` |
| second SCRAM step rejected   | `Auth Step 2 Failed: ...`                                 |
| final SCRAM ack rejected     | `Auth Finalize Failed: ...`                               |
| final SCRAM state incomplete | `Auth Handshake failed to complete.`                      |
| server signature mismatch    | `Server signature verification failed`                    |

---

### **3. Command-Execution Failure Paths**

#### **3.1 Local pre-send failure**

`Connection.command(doc, options)` rejects immediately with:

```js picker
Error('Connection destroyed')
```

when the handle is already torn down.

#### **3.2 Server command failure**

When a decoded reply matches an in-flight request and has `msg.ok === 0`, the connection rejects that request with:

```js picker
new Error(msg.errmsg || 'Unknown MongoDB Error', { cause: msg })
```

That means:

* the rejection message is usually the server’s `errmsg`,
* the raw decoded MongoDB reply is preserved in `err.cause`.

#### **3.3 Decode or materialization failure**

If `protocol.decodeFromReader(...)` throws, or if eager batch materialization throws, `_drainIncoming()` destroys the whole connection.

That does **not** fail just one request. It tears down the connection and rejects every still-pending request on that connection.

#### **3.4 Pending request teardown behavior**

`destroy(error)` walks `pendingRequests` and rejects each one with:

* the provided `error`, or
* `Error('Connection closed')` when no explicit error was supplied.

That means there are two distinct close-time rejection classes:

| Teardown path                    | Pending request rejection    |
| -------------------------------- | ---------------------------- |
| destroy with explicit failure    | original error object        |
| destroy without explicit failure | `Error('Connection closed')` |

#### **3.5 Command execution through `MongoClient.executeCommand()`**

At the higher driver layer, `executeCommand()` always releases the borrowed connection in `finally`, regardless of whether the command succeeded or failed.

```text
acquire
  -> shape finalCommand
  -> await conn.command(...)
  -> finally release
```

So a command failure does **not** leak the borrow by itself.

> **Note**
> The release guarantee applies only to tracked borrow/release bookkeeping. It does not repair or retry a failed command.

---

### **4. Protocol Failures vs Server Failures**

These two classes look similar to callers, but they mean different things.

#### **4.1 Server failures**

These are ordinary MongoDB replies with `ok === 0`.

Characteristics:

* the command round-trip completed,
* the connection may remain usable,
* the caller gets `err.cause` with the decoded reply.

#### **4.2 Protocol failures**

These happen in local decode/materialization code.

Characteristics:

* the local connection is destroyed,
* every pending request on that connection is rejected,
* there is no successful decoded server reply to preserve as `err.cause`.

#### **4.3 Common protocol/decode errors**

| Error text pattern                                                   | Meaning                                   |
| -------------------------------------------------------------------- | ----------------------------------------- |
| `Protocol: invalid message length <n>`                               | framed message-length sanity check failed |
| `Protocol: Unsupported OpCode <n>. Only OP_MSG (2013) is supported.` | non-OP_MSG reply                          |
| `Protocol: unterminated CString`                                     | bounded CString scan failed               |
| `Protocol: invalid BSON size <n>`                                    | invalid BSON size during decode           |
| `Protocol: truncated ...`                                            | incomplete protocol section/body          |

> **Warning**
> In the current source, protocol failure is connection-fatal. There is no attempt to recover the stream and continue using the same socket.

---

### **5. Session and Transaction Failure Propagation**

`ClientSession` adds its own error behavior above the pool.

#### **5.1 Synchronous validation failures**

These throw immediately:

| Method                | Synchronous throw condition | Error text                        |
| --------------------- | --------------------------- | --------------------------------- |
| `startTransaction()`  | already in transaction      | `Transaction already in progress` |
| `startTransaction()`  | session already ended       | `Session has ended`               |
| `commitTransaction()` | not in transaction          | `No transaction in progress`      |
| `abortTransaction()`  | not in transaction          | `No transaction in progress`      |

#### **5.2 Commit path**

`commitTransaction()`:

* sends `commitTransaction: 1` through `executeCommand(...)`,
* rethrows command failure,
* still resets `inTransaction` and `isStartingTransaction` in `finally`.

So a failed commit is caller-visible, but local transaction state is already cleared afterward.

#### **5.3 Abort path**

`abortTransaction()`:

* sends `abortTransaction: 1`,
* catches and ignores command failure,
* still resets local transaction state in `finally`.

So abort is explicitly **best effort** in the current source.

#### **5.4 `withTransaction()`**

`withTransaction()` rethrows callback failure or commit failure, but it aborts only when `this.inTransaction` is still true inside the `catch` block.

Because `commitTransaction()` clears local transaction state in `finally`, a commit failure does not satisfy that condition later.

> **Warning**
> In the current source, `withTransaction()` does not perform a second abort attempt after a failed commit, because the local state has already been cleared.

#### **5.5 `endSession()`**

`endSession()` is fire-and-forget:

* it marks `hasEnded = true`,
* it sends `endSessions: [this.id]`,
* it swallows any later failure with `.catch(() => {})`.

So session-end failure is **not** visible to the caller.

---

### **6. Cursor Failure Propagation**

Cursors sit above the pool but still depend on the same `executeCommand()` path.

#### **6.1 Initialization and `getMore`**

`_initialize()` and `_getMore()` can reject when:

* `executeCommand(...)` rejects,
* the server reply has `ok === 0`,
* BSON lazy-deserialization later fails while reading a document.

These failures surface through:

* `next()`
* `hasNext()`
* `toArray()`
* `forEach()`
* async iteration

#### **6.2 Cursor close**

`cursor.close()` is intentionally asymmetric:

* it always sets `isClosed = true`,
* it sends `killCursors` only when there is a live cursor id,
* it ignores any `killCursors` error.

So `close()` gives you reliable local closure, but not guaranteed visible server-side cleanup success.

#### **6.3 BSON materialization failures during lazy cursor reads**

Cursor `next()` can fail during lazy BSON handling:

* direct `Buffer` batch entry → `BSON.deserialize(doc)`
* iovec batch entry → `_coalesceIovec(...)` then `BSON.deserialize(...)`

If deserialization fails there, the rejection occurs at cursor-consumption time rather than inside the pool’s eager materialization path.

---

### **7. Change Stream Failure Propagation**

Change streams add an evented failure surface on top of cursor behavior.

#### **7.1 Iterator-style consumption**

These methods reject like cursor methods do:

* `next()`
* `hasNext()`
* async iteration

#### **7.2 Event-emitter mode**

`_streamEvents()` wraps the loop in `try/catch`.

When the loop fails while `isClosed === false`, the change stream emits:

```js picker
'error'
```

instead of returning a rejected promise to the original listener registration site.

That means event mode and iterator mode have different failure surfaces:

| Change-stream consumption mode      | Failure surface         |
| ----------------------------------- | ----------------------- |
| `await stream.next()` / `for await` | rejected promise        |
| `stream.on('change', ...)`          | emitted `'error'` event |

#### **7.3 Close behavior**

`changeStream.close()`:

* sets `isClosed = true`,
* awaits `cursor.close()` when present,
* emits `'close'`.

So close is caller-visible as an event, but underlying server cleanup still inherits cursor close’s best-effort behavior.

---

### **8. Event Emission vs Promise Rejection**

This is the simplest way to understand what to listen for and what to `catch`.

| Surface                               | Promise rejection                    | Event emission                                          | Swallows errors?                         |
| ------------------------------------- | ------------------------------------ | ------------------------------------------------------- | ---------------------------------------- |
| `pool.acquire()`                      | Yes                                  | No pool emits confirmed here                            | No                                       |
| `conn.command()`                      | Yes                                  | connection `'error'` / `'close'` can also happen        | No                                       |
| `Connection.connect()` handshake path | Yes                                  | connection `'error'` / `'close'` may also happen        | Partly nuanced on raw socket error path  |
| `MongoClient.executeCommand()`        | Yes                                  | client re-emits pool events only if the pool emits them | No                                       |
| `commitTransaction()`                 | Yes                                  | No                                                      | No                                       |
| `abortTransaction()`                  | No command failure visible           | No                                                      | Yes                                      |
| `endSession()`                        | No                                   | No                                                      | Yes                                      |
| `cursor.next()` / `hasNext()`         | Yes                                  | No                                                      | No                                       |
| `cursor.close()`                      | No `killCursors` failure visible     | No                                                      | Yes                                      |
| `changeStream.next()` / `hasNext()`   | Yes                                  | No                                                      | No                                       |
| event-mode `ChangeStream` loop        | No direct returned promise to caller | `'error'`, `'close'`, `'change'`                        | Loop error emitted, not rethrown outward |

> **Note**
> `MongoClient.connect()` subscribes to pool `"error"` and `"close"`, but `pool.js` itself does not emit those events at pool level in the current source.

---

### **9. Recovery Boundaries**

The module family has very clear “stop here” boundaries.

#### **9.1 No automatic retry in the pool**

Neither `ConnectionPool` nor `Connection` retries:

* connect,
* handshake,
* auth,
* command send,
* reply decode,
* protocol recovery after stream corruption.

#### **9.2 One bad connection does not automatically rebuild others**

The pool destroys only the affected connection object. It does not run a global pool reset or background replenishment loop.

#### **9.3 Operation semantics are not classified here**

The pool layer does not distinguish:

* reads vs writes,
* idempotent vs non-idempotent operations,
* retry-safe vs retry-unsafe command families.

So any retry decision belongs above the pool.

#### **9.4 Best-effort cleanup is not a recovery mechanism**

`abortTransaction()`, `endSession()`, `cursor.close()`, and some change-stream cleanup paths intentionally hide certain failures. They should be treated as cleanup helpers, not as robust transactional recovery guarantees.

---

### **10. Practical Caller Patterns**

#### **10.1 Distinguish server command failure from local connection/protocol failure**

```js picker
try {
  await client.db('admin').command({ ping: 1 });
} catch (err) {
  if (err.cause) {
    console.error('MongoDB reply:', err.cause);
  } else {
    console.error('Local driver/pool/protocol failure:', err.message);
  }
}
```

#### **10.2 Observe direct low-level connection failure**

```js picker
const conn = await pool.acquire();

conn.on('error', (err) => {
  console.error('connection error:', err.message);
});

conn.on('close', () => {
  console.error('connection closed');
});
```

#### **10.3 End higher-level resources before shutting down the client**

```js picker
await stream.close().catch(() => {});
await cursor.close().catch(() => {});
session.endSession();
await client.close();
```

This matches the current source better than closing the client first and expecting later cleanup calls to remain server-visible.

---

### **11. Maintainer Takeaway**

The error model around `pool.js` is consistent once you separate four classes of behavior:

| Class                          | Current rule                                                       |
| ------------------------------ | ------------------------------------------------------------------ |
| ordinary command failure       | rejected promise, often with `err.cause`                           |
| protocol/connection failure    | connection destroyed, pending requests rejected                    |
| high-level best-effort cleanup | local state changes first, remote cleanup failure may be swallowed |
| evented stream failure         | emitted `'error'` instead of a directly returned rejected promise  |

That separation is the real failure contract of the module family.


