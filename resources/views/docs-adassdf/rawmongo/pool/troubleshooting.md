---
title:  Troubleshooting
description: CHAPTER 5 — Troubleshooting, Safety, and Compatibility
section: rawmongo-pool
docPath: rawmongo/pool/troubleshooting
category: Troubleshooting
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter focuses on operating `pool.js` under real failure conditions. The module has a small exported API, but the actual runtime surface is wider: borrowed `Connection` handles, internal queue state, protocol decode behavior, handshake/auth flow, and a few implementation caveats that materially affect debugging. The goal here is to show how to identify the failing layer, inspect the module safely, fix the most common mistakes, and understand the module’s security and runtime boundaries.

---

### **1. Diagnose the Right Layer First**

Most pool-related bugs become much easier once you identify **which layer is actually failing**.

#### **Failure-localization map**

| Signal you see                                                     | Most likely layer                                                 | What it means                                                                                      |
| ------------------------------------------------------------------ | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `Pool is closed`                                                   | `ConnectionPool.acquire()`                                        | The pool lifecycle is already terminal                                                             |
| `Connection pool wait queue timeout`                               | `ConnectionPool.acquire()`                                        | Borrow pressure exceeded tracked capacity long enough to hit the 5 s waiter timeout                |
| `Connection destroyed`                                             | `Connection.command()`                                            | You are sending on a handle that has already been torn down                                        |
| `Connection closed`                                                | `Connection.destroy()` / socket close                             | A pending command lost its connection while in flight                                              |
| `Protocol: ...` errors                                             | `Connection._drainIncoming()` / `WireProtocol.decodeFromReader()` | The inbound stream or protocol decode path failed                                                  |
| Rejection with `err.cause` containing a MongoDB reply              | Server command execution                                          | The server responded with `ok: 0`; this is not a local pool error                                  |
| Direct `conn.command(...)` behaves differently than `Db.command()` | Caller usage                                                      | You are below `$db`, session, and transaction injection                                            |
| Session / transaction fields missing                               | `MongoClient.executeCommand()` was bypassed                       | Direct pool use does not add `lsid`, `txnNumber`, `autocommit`, or `startTransaction`              |
| Cursor-specific failures                                           | `cursor.js` + `protocol.js` integration                           | Cursor paths intentionally use `lazyDocuments: true`, so decode/materialization differences matter |

> **Tip**
> Start with a minimal `ping` or `hello` through the exact layer you are debugging. If `MongoClient.db(...).command({ ping: 1 })` works but direct `conn.command(...)` does not, the problem is usually caller-supplied command shape, not socket connectivity.

---

### **2. Confirmed Observability Surface**

`pool.js` does **not** include a built-in logger, metrics emitter, or pool-level diagnostic callback system. The confirmed hooks are connection events and read-only inspection of visible instance fields.

#### **Event surface**

| Emitter          | Event     | Confirmed?                         | What it means                                                                                  |
| ---------------- | --------- | ---------------------------------- | ---------------------------------------------------------------------------------------------- |
| `Connection`     | `'error'` | ✅                                  | The underlying socket emitted an error; `_onError()` emits it, then destroys the connection    |
| `Connection`     | `'close'` | ✅                                  | The connection has been torn down; pending requests are already rejected                       |
| `ConnectionPool` | `'error'` | ⚠️ No emits confirmed in this file | The class extends `EventEmitter`, but `pool.js` does not call `this.emit('error')` on the pool |
| `ConnectionPool` | `'close'` | ⚠️ No emits confirmed in this file | Same caveat: listeners can be attached, but this file does not emit pool-level close events    |

#### **Direct low-level instrumentation**

```js picker
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017
});

const conn = await pool.acquire();

conn.on('error', (err) => {
  console.error('[conn error]', {
    id: conn.id,
    message: err.message
  });
});

conn.on('close', () => {
  console.error('[conn close]', {
    id: conn.id,
    destroyed: conn.isDestroyed
  });
});

try {
  const reply = await conn.command({ ping: 1, $db: 'admin' });
  console.log(reply);
} finally {
  if (!conn.isDestroyed) pool.release(conn);
  await pool.close();
}
```

> **Warning**
> For direct pool use, attach connection listeners to the **borrowed connection**, not just the pool. In this source snapshot, the pool itself does not forward connection `'error'` or `'close'` events.

#### **Server-command failures vs local failures**

When the server returns `ok: 0`, `conn.command()` rejects with an `Error` whose `cause` is the decoded MongoDB reply object. That is the confirmed way to distinguish a server command failure from a local socket/protocol failure.

```js picker
try {
  await conn.command({
    definitelyNotARealCommand: 1,
    $db: 'admin'
  });
} catch (err) {
  console.error('message:', err.message);
  console.error('server reply:', err.cause);
}
```

> **Note**
> Local pool, socket, and protocol failures do not come from this `err.cause` path. They are thrown directly by the pool, connection, or protocol code.

---

### **3. Safe Internal Inspection**

The module exposes several visible fields that are useful for debugging. They are **not** part of the stable public API, so treat them as read-only diagnostics.

#### **Recommended read-only inspection points**

| Object | Field                  | Meaning                                                                             | Safe to read? | Stable API? |
| ------ | ---------------------- | ----------------------------------------------------------------------------------- | ------------- | ----------- |
| `pool` | `closed`               | Whether future `acquire()` calls should fail                                        | Yes           | No          |
| `pool` | `available.length`     | Count of idle tracked connections                                                   | Yes           | No          |
| `pool` | `inUse.size`           | Count of borrowed tracked connections                                               | Yes           | No          |
| `pool` | `connectionId`         | Next numeric id source / number of created tracked-and-untracked connections so far | Yes           | No          |
| `conn` | `id`                   | Pool-assigned connection id                                                         | Yes           | No          |
| `conn` | `isReady`              | Handshake/auth completed successfully at least once                                 | Yes           | No          |
| `conn` | `isDestroyed`          | Connection teardown has started                                                     | Yes           | No          |
| `conn` | `pendingRequests.size` | Number of in-flight requests still waiting for replies                              | Yes           | No          |
| `conn` | `_bufferedBytes`       | Inbound bytes currently buffered in the chunk queue                                 | Yes           | No          |
| `conn` | `_isPaused`            | Whether inbound socket reads are paused by the backpressure logic                   | Yes           | No          |

#### **Read-only snapshot helpers**

```js picker
function poolSnapshot(pool) {
  return {
    closed: pool.closed,
    available: pool.available.length,
    inUse: pool.inUse.size,
    nextConnectionId: pool.connectionId
  };
}

function connectionSnapshot(conn) {
  return {
    id: conn.id,
    isReady: conn.isReady,
    isDestroyed: conn.isDestroyed,
    pendingRequests: conn.pendingRequests.size,
    bufferedBytes: conn._bufferedBytes,
    paused: conn._isPaused
  };
}
```

> **Warning**
> Do not mutate `pool.available`, `pool.inUse`, `conn.pendingRequests`, or underscored fields during diagnosis. These are live internals, not a management API.

#### **What these snapshots help confirm**

* **Borrow leaks**: `inUse.size` stays high while operations have already completed.
* **Idle reuse**: `available.length` grows after `release(conn)`.
* **Saturation**: `inUse.size === maxPoolSize` while `available.length === 0`.
* **Stalled replies**: `pendingRequests.size > 0` for longer than expected.
* **Inbound pressure**: `_bufferedBytes` grows and `_isPaused` flips to `true`.

---

### **4. Troubleshooting Matrix**

#### **Symptom → Cause → Confirmation → Fix**

| Symptom                                                                                                        | Likely cause                                                                                                                                                         | How to confirm                                                                                                                                                                  | Fix                                                                                                           |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `Pool is closed`                                                                                               | `close()` was already called on this pool                                                                                                                            | Inspect `pool.closed`                                                                                                                                                           | Create a new `ConnectionPool` instance; do not reuse a closed pool                                            |
| `Connection pool wait queue timeout`                                                                           | All tracked connections are busy, or connections are not being released                                                                                              | Inspect `pool.inUse.size`, `pool.available.length`, and release paths                                                                                                           | Release in `finally`, reduce borrow duration, throttle callers, or raise `maxPoolSize`                        |
| `Connection destroyed` on send                                                                                 | You are using a stale borrowed handle                                                                                                                                | Inspect `conn.isDestroyed` before sending                                                                                                                                       | Re-acquire a fresh connection; do not retain destroyed handles                                                |
| Pending command rejects with `Connection closed`                                                               | Socket closed or connection was destroyed while the request was in flight                                                                                            | Attach `conn.on('close', ...)`; inspect whether `pendingRequests.size` was non-zero                                                                                             | Diagnose the earlier socket/protocol failure; retry at a higher layer if safe                                 |
| Direct `conn.command(...)` is rejected by the server unexpectedly                                              | The raw command is incomplete, commonly missing `$db`                                                                                                                | Log the exact command document before sending                                                                                                                                   | Include `$db` yourself, or use `MongoClient.executeCommand()`, `Db.command()`, or `Collection.execute()`      |
| Session / transaction behavior is missing when using the pool directly                                         | Session injection only happens above the pool                                                                                                                        | Inspect the outgoing command; it will not include `lsid`, `txnNumber`, `autocommit`, or `startTransaction` unless a higher layer added them                                     | Use `MongoClient.executeCommand()` or higher APIs with `options.session`                                      |
| Pool listeners do not report connection errors                                                                 | `ConnectionPool` does not emit pool-level errors in this file                                                                                                        | Attach `pool.on('error', ...)` and note that it never fires from `pool.js`; attach `conn.on('error', ...)` instead                                                              | Observe and log errors on the borrowed connection, or patch the driver to forward them                        |
| An `'error'` event crashes or behaves badly during low-level use                                               | Borrowed `Connection` emits `'error'`, but no listener is attached                                                                                                   | Check `conn.listenerCount('error')` after acquire                                                                                                                               | Attach a connection `'error'` listener for direct use                                                         |
| `await pool.connect()` followed by `await pool.close()` does not behave like a normally tracked prefilled pool | Warm-created connections from `connect()` are not stored in `available` / `inUse`                                                                                    | After `await pool.connect()`, inspect `pool.available.length` and `pool.inUse.size`; both can remain `0` while `pool.connectionId` has advanced                                 | Prefer `acquire()` for predictable direct use, or patch `connect()` to track warmed connections               |
| `Protocol: invalid message length ...`                                                                         | Framing error, desync, corrupted stream, or incompatible peer behavior                                                                                               | Inspect the thrown message and note that the connection is destroyed immediately afterward                                                                                      | Verify that the endpoint really speaks MongoDB OP_MSG, and check TLS/auth/transport correctness               |
| `Protocol: Unsupported OpCode <n>. Only OP_MSG (2013) is supported.`                                           | Server or peer is not speaking OP_MSG to this socket                                                                                                                 | Inspect the exact error text                                                                                                                                                    | Use a compatible MongoDB endpoint; this module does not implement alternate wire opcodes                      |
| Command appears to hang without timing out                                                                     | No per-request timeout exists in this file, and socket timeout is not configured here                                                                                | `conn.pendingRequests.size` stays non-zero; there is no `socket.setTimeout(...)` call in the module                                                                             | Add an application-level timeout wrapper, or explicitly destroy the connection if you need fail-fast behavior |
| Same connection appears reusable more than once                                                                | Double-release or release-before-finish bug in caller code                                                                                                           | Inspect whether the same object is present multiple times in `pool.available` or whether release can run twice                                                                  | Release exactly once, and only after all awaited work on that connection has settled                          |
| Cursor/find/getMore path fails inside protocol decode with identifier-related errors                           | Current `protocol.js` snapshot contains duplicate decode methods and the active one references undeclared `ID_CURSOR_FIRST_BATCH` / `ID_CURSOR_NEXT_BATCH` constants | The stack points into `WireProtocol.decodeFromReader()` while parsing Kind 1 sections; a likely visible runtime error is `ReferenceError: ID_CURSOR_FIRST_BATCH is not defined` | Patch `protocol.js`; this is an adjacent protocol-layer issue, not a pool-API misuse                          |
| Early connection failures do not reject as cleanly as expected                                                 | `connect()` does not wire socket `'error'` directly to the promise’s local `reject(...)` callback                                                                    | Review `Connection.connect()` and observe that only the handshake path calls `reject(err)`                                                                                      | Add an outer timeout/retry wrapper in callers, or patch `connect()` to reject on early socket errors          |

> **Warning**
> A protocol or materialization failure inside `_drainIncoming()` destroys the **entire connection**, not just the single request that was being decoded at that moment.

---

### **5. Common Mistakes to Eliminate Early**

#### **Mistake 1: Treating `connect()` as a normal prefill**

`pool.connect()` is currently a warm-up helper with incomplete bookkeeping, not a proof that idle tracked connections exist afterward.

#### **Mistake 2: Expecting direct `conn.command(...)` to behave like `Db.command()`**

It will not. Direct commands do not gain:

* `$db`
* session metadata
* transaction flags

unless you provide them.

#### **Mistake 3: Releasing in more than one path**

`release(conn)` is intentionally small and trusts the caller. There is no duplicate-release guard.

#### **Mistake 4: Using `isReady` as a liveness check**

`isReady` becomes `true` after handshake/auth succeeds, but it does not flip back to `false` on destroy. Use `!conn.isDestroyed` when checking whether a handle is still usable.

#### **Mistake 5: Assuming timeouts exist because a timeout handler exists**

`Connection` registers a socket `'timeout'` listener, but this file does not call `socket.setTimeout(...)`. In this module alone, request hangs are not automatically timed out.

---

### **6. Security and Safety Notes**

Security-relevant behavior in `pool.js` is narrow but important.

#### **Security / safety matrix**

| Concern                  | Confirmed behavior                                                                                                                                | Guidance                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Credentials in memory    | The pool stores `options` by reference, and new `Connection` instances receive `auth` and `authSource` from it                                    | Do not log `pool.options`, `conn.options`, or raw config objects containing credentials       |
| Mutable auth config      | Because `this.options` is a reference, mutating the original options object after construction can change credentials used for future connections | Treat connection config as immutable after pool creation                                      |
| Raw command power        | Direct `conn.command(...)` can send arbitrary commands                                                                                            | Use least-privilege MongoDB credentials for direct pool code                                  |
| Authentication mechanism | The confirmed auth helper is SCRAM-SHA-256                                                                                                        | Do not assume alternate mechanisms are supported by this file                                 |
| SCRAM safety checks      | The helper checks that the server nonce starts with the client nonce and verifies server signature when a `v=` value is present                   | This is good baseline protection, but it does not replace transport security                  |
| TLS surface              | `tls: true` only selects `tls.connect({ host, port })`                                                                                            | Do not assume custom CA, client cert, or advanced TLS controls are exposed here               |
| Handshake metadata       | The `hello` command includes driver name/version and OS type/architecture                                                                         | Be aware that direct connections disclose this client metadata to the server                  |
| Inbound abuse protection | The connection enforces message-length sanity checks and inbound pause/resume watermarks                                                          | This helps bound parser pressure, but it is not a full security boundary or protocol firewall |
| Error logging            | Server command failures preserve the raw reply object in `err.cause`                                                                              | Log selectively; raw replies can contain more information than you want in production logs    |

> **Warning**
> `pool.js` is a transport/runtime layer, not a policy layer. It does not redact secrets, validate raw admin commands, or apply least-privilege safeguards for you.

---

### **7. Compatibility and Runtime Assumptions**

`pool.js` has a tighter compatibility envelope than higher-level modules.

#### **Compatibility matrix**

| Topic                   | Status                                 | Notes                                                                          |
| ----------------------- | -------------------------------------- | ------------------------------------------------------------------------------ |
| Runtime                 | ✅ Node.js only                         | Uses `node:net`, `node:tls`, and `node:events`                                 |
| Module style            | ✅ ESM source                           | Uses `import` syntax and `node:` specifiers                                    |
| Browser / edge runtime  | ❌ Not supported                        | Requires Node sockets                                                          |
| BSON dependency         | ✅ Required indirectly                  | `protocol.js` imports `#bson`, so the runtime must resolve that alias          |
| Transport model         | ✅ One endpoint per pool                | One `host` + one `port`; no topology discovery in this file                    |
| MongoDB wire protocol   | ✅ OP_MSG only                          | Non-OP_MSG replies are rejected                                                |
| Handshake model         | ✅ `hello` command                      | This file expects the server to accept `hello`                                 |
| Authentication          | ✅ SCRAM-SHA-256 only in visible source | No alternate mechanism is implemented here                                     |
| TLS configuration       | ⚠️ Minimal                             | Boolean switch only; not a full TLS options surface                            |
| Background monitoring   | ❌ Not present                          | No heartbeat loop, no topology monitor, no SDAM implementation beyond comments |
| Idle pruning            | ❌ Not present                          | Tracked connections are reused or destroyed only through caller lifecycle      |
| Automatic replenishment | ❌ Not present                          | The pool does not maintain `minPoolSize` continuously in the background        |
| Request timeout         | ❌ Not present                          | No per-request timer in `Connection.command()`                                 |
| Zero-sized pool         | ❌ Not supported                        | Constructor clamps minimum size to at least `1`                                |

#### **What this means operationally**

##### **Use `MongoClient` when you need driver semantics**

`MongoClient` adds URI parsing, session injection, and a more normal application workflow.

##### **Use `ConnectionPool` when you need infrastructure semantics**

Direct pool use is appropriate when you need:

* a raw, ready connection handle,
* custom command dispatch,
* deterministic borrow/release control,
* low-level testing of socket/protocol behavior.

##### **Do not treat this file as a topology manager**

There is no confirmed support here for:

* replica-set discovery,
* server selection,
* pinning to specific topology members,
* failover monitoring,
* SRV resolution.

---

### **8. Operational Checklist**

Before changing code, use this checklist.

#### **Low-level diagnosis flow**

1. Confirm whether the failing path is `MongoClient`-level or direct `ConnectionPool` use.
2. Attach `'error'` and `'close'` listeners to the borrowed `Connection`.
3. Snapshot `pool.closed`, `pool.available.length`, and `pool.inUse.size`.
4. Snapshot `conn.isDestroyed`, `conn.pendingRequests.size`, and `conn._bufferedBytes`.
5. Reproduce with a direct `{ ping: 1, $db: 'admin' }` command.
6. If direct commands fail only on cursor paths, inspect adjacent `protocol.js` behavior before blaming pool sizing or release logic.
7. If the command failure contains `err.cause`, treat it as a server reply first.
8. If the failure is a hang, remember that this file does not enforce request deadlines.

#### **Minimal safe test harness**

```js picker
import { ConnectionPool } from '#rawmongo';

function poolSnapshot(pool) {
  return {
    closed: pool.closed,
    available: pool.available.length,
    inUse: pool.inUse.size,
    nextConnectionId: pool.connectionId
  };
}

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  maxPoolSize: 2
});

const conn = await pool.acquire();

conn.on('error', (err) => {
  console.error('conn error:', err.message);
});

conn.on('close', () => {
  console.error('conn close');
});

console.log('before:', poolSnapshot(pool));

try {
  const res = await conn.command({ ping: 1, $db: 'admin' });
  console.log('reply:', res);
} catch (err) {
  console.error('message:', err.message);
  console.error('cause:', err.cause);
} finally {
  if (!conn.isDestroyed) pool.release(conn);
  console.log('after release:', poolSnapshot(pool));
  await pool.close();
}
```

> **Tip**
> This harness is small enough to isolate pool behavior without adding ORM, collection helpers, or cursor machinery.

---

This chapter covered the operational side of `pool.js`: how to observe it, how to inspect it safely, what the most common failures look like, and where the module’s real security and compatibility boundaries are.



