---
title: Operating Model
description: CHAPTER 1 — Role, Lifecycle, and Operating Model
section: rawmongo-pool
docPath: rawmongo/pool
category: Operating Model
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **Table of Contents**

1. [Introduction](#-1-introduction)
2. [What Problem This Module Solves](#-2-what-problem-this-module-solves)
3. [When to Use It vs Not Use It](#-3-when-to-use-it-vs-not-use-it)
4. [Export Surface and Stability](#-4-export-surface-and-stability)
5. [Mental Model](#-5-mental-model)
6. [Lifecycle, State, and Integration Points](#-6-lifecycle-state-and-integration-points)
7. [Quick Start](#-7-quick-start)
8. [Important Source-Truth Caveats](#-8-important-source-truth-caveats)
9. [Compatibility Snapshot](#-9-compatibility-snapshot)

---

### **1. Introduction**

`pool.js` is RawMongo’s low-level connection runtime for a single MongoDB endpoint. It sits below `MongoClient`, above `WireProtocol` and `ScramSHA256`, and is responsible for turning a host/port pair into reusable TCP or TLS sockets that are handshake-complete, optionally authenticated, and able to correlate outgoing requests with incoming OP_MSG replies. The file exports `ConnectionPool`; the heavier socket, buffering, and decode machinery lives in the internal `Connection` class. This module is Node-only, server-side infrastructure, and it is **not** re-exported from RawMongo’s package root.   

In normal application code, you usually do **not** import this file directly. `MongoClient.connect()` constructs a `ConnectionPool`, uses it for command execution, and releases borrowed connections after each command. That makes `pool.js` a foundational driver module, but usually an internal-facing one. 

> **Note**
> `ConnectionPool` is a real file export, but not a package-root export. Treat it as infrastructure API first, application API second. 

---

### **2. What Problem This Module Solves**

A MongoDB driver needs more than “open a socket and write bytes.” This module exists to solve five concrete problems.

##### **2.1 Reusing live connections**

Opening a brand-new socket for every command would be expensive and operationally noisy. `ConnectionPool` keeps idle connections for reuse and returns them with a borrow/release API. The idle stack is LIFO, which favors recently used connections. 

##### **2.2 Making each socket usable before first command**

A raw socket is not a ready MongoDB connection. Each internal `Connection` runs a `hello` handshake immediately after the socket connects, and then performs SCRAM-SHA-256 authentication if credentials are present. A connection is marked ready only after that completes successfully.  

##### **2.3 Matching responses to requests**

MongoDB replies come back asynchronously. `Connection.command()` assigns a request id, stores a pending resolver in `pendingRequests`, and `_drainIncoming()` resolves or rejects the matching promise when a reply with the same `responseTo` arrives. 

##### **2.4 Protecting the process from inbound burst pressure**

The internal `Connection` keeps an incoming chunk queue, enforces message-length sanity checks, pauses the socket when buffered inbound bytes cross a high watermark, and resumes when the queue drains below a low watermark. It also yields with `setImmediate()` after a bounded number of messages per tick.  

##### **2.5 Destroying work predictably on failure**

When a connection fails, the module rejects all pending requests, clears tracked state, destroys the socket, and emits `close` on the internal `Connection`. That gives the driver a clear failure boundary instead of leaving in-flight promises hanging. 

---

### **3. When to Use It vs Not Use It**

#### **Use this module when…**

| Scenario                                                      | Why `pool.js` is the right layer                                                     |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| You are working on RawMongo driver internals                  | This is the actual borrow/release, socket, handshake, and request-correlation layer. |
| You need to test connection lifecycle behavior directly       | `ConnectionPool.acquire()`, `release()`, and `close()` expose the real lifecycle.    |
| You need raw command access over a ready connection           | Borrow a connection and call `conn.command(...)` directly.                           |
| You are diagnosing low-level buffering, framing, or auth flow | The logic lives here, not in `Db`, `Collection`, or `Model`.                         |

#### **Do not use this module when…**

| Scenario                                 | Better RawMongo module                     |
| ---------------------------------------- | ------------------------------------------ |
| Normal CRUD or aggregation work          | `Collection`                               |
| Database-scoped commands                 | `Db`                                       |
| Application-level connection lifecycle   | `MongoClient`                              |
| Model/query-builder workflows            | `Model`, `Mongo`, `QueryBuilder`           |
| You want a supported package-root import | `MongoClient` from `src/rawmongo/index.js` |

`pool.js` is also the wrong layer when you need full topology management. This file accepts a single `host` and `port`, and its own comment describes SDAM as stubs rather than a complete server-discovery implementation. 

---

### **4. Export Surface and Stability**

#### **4.1 Top-level module surface**

| Export           | Type  | Purpose                                                           | Stable?                                                           |
| ---------------- | ----- | ----------------------------------------------------------------- | ----------------------------------------------------------------- |
| `ConnectionPool` | Class | Manages a set of internal `Connection` instances for one endpoint | ⚠️ Internal-facing file export; not re-exported from package root |

#### **4.2 Important internal machinery**

| Symbol       | Kind                     | Purpose                                                                    | Stable? |
| ------------ | ------------------------ | -------------------------------------------------------------------------- | ------- |
| `Connection` | Internal class           | Wraps one TCP/TLS socket, handshake, auth, buffering, decode, and teardown | No      |
| `protocol`   | Module-private singleton | Shared `WireProtocol` instance used for request ids and encode/decode      | No      |

#### **4.3 Why the stability label matters**

RawMongo’s root `index.js` exports `MongoClient`, `Db`, `Collection`, `Admin`, ORM modules, migrations, and GridFS, but it does **not** export `ConnectionPool`. That is the clearest source-level signal that `pool.js` is meant to support driver internals rather than act as a first-line application import. 

---

### **5. Mental Model**

The easiest way to think about `pool.js` is this:

**`ConnectionPool` manages borrowing.
`Connection` manages readiness.
`WireProtocol` manages bytes.
`ScramSHA256` manages login.**

A borrowed connection is expected to be more than “open.” In this design, a usable connection is one that has already:

1. connected a TCP or TLS socket,
2. run `hello`,
3. updated its max message size if the server reported one,
4. optionally completed SCRAM-SHA-256 authentication.

That design keeps higher layers simpler. `MongoClient.executeCommand()` can borrow a connection and send a command without re-running handshake or auth on every operation.  

The module also draws a line between **raw replies** and **higher-level normalization**. `Connection.command()` resolves with the decoded server reply object. The only normalization performed here is optional cursor-batch materialization when `lazyDocuments` is not requested. Cursor code paths in `cursor.js` explicitly opt into `lazyDocuments: true` and deserialize documents later, one document at a time.  

#### **ASCII flow**

```text picker
MongoClient.connect()
    |
    v
new ConnectionPool(...)
    |
    v
pool.connect() / pool.acquire()
    |
    v
new Connection(...)
    |
    +--> net.connect(...) or tls.connect(...)
    |
    +--> hello
    |
    +--> optional SCRAM-SHA-256 auth
    |
    v
ready connection
    |
    v
conn.command(document)
    |
    +--> WireProtocol.encode(...)
    +--> socket.write(...)
    |
incoming chunks
    |
    +--> Connection chunk queue
    +--> framing checks
    +--> WireProtocol.decodeFromReader(...)
    +--> pendingRequests.get(responseTo)
    |
    v
resolve / reject caller promise
    |
    v
pool.release(conn) or conn.destroy(...)
```

---

### **6. Lifecycle, State, and Integration Points**

#### **6.1 Connection state that matters**

| Field             | Meaning                                                  |   Starts as | Changes when                                          |
| ----------------- | -------------------------------------------------------- | ----------: | ----------------------------------------------------- |
| `isReady`         | Connection finished handshake/auth successfully          |     `false` | Set to `true` after `handshake()` resolves            |
| `isDestroyed`     | Idempotent teardown guard                                |     `false` | Set to `true` in `destroy()`                          |
| `pendingRequests` | Request-id map for in-flight commands                    | empty `Map` | Populated in `command()`, cleared on reply or destroy |
| `_bufferedBytes`  | Total unread inbound bytes in the chunk queue            |         `0` | Changes on data arrival and byte consumption          |
| `_isPaused`       | Whether inbound socket reads are paused for backpressure |     `false` | Set when buffered bytes cross watermarks              |

#### **6.2 Pool state that matters**

| Field          | Meaning                                                                  |
| -------------- | ------------------------------------------------------------------------ |
| `available`    | Idle connections eligible for reuse                                      |
| `inUse`        | Borrowed connections currently checked out                               |
| `connectionId` | Monotonic id assigned to newly created connections                       |
| `closed`       | Stops future `acquire()` calls and causes `close()` behavior to dominate |

#### **6.3 Integration points inside RawMongo**

| Adjacent module | How it integrates                                                                          |
| --------------- | ------------------------------------------------------------------------------------------ |
| `MongoClient`   | Creates the pool from URL/options, borrows on `executeCommand()`, releases in `finally`    |
| `auth.js`       | Supplies `ScramSHA256`, called during connection handshake when credentials exist          |
| `protocol.js`   | Supplies `WireProtocol`, used for request ids, command encoding, and response decoding     |
| `cursor.js`     | Uses `lazyDocuments: true` so cursor batches can remain lazily parsed until iteration time |
| `index.js`      | Does not re-export `ConnectionPool`, which affects how callers should treat its stability  |

`MongoClient` also forwards `host`, `port`, `minPoolSize`, `maxPoolSize`, `tls`, `auth`, and `authSource` into the pool. Session injection happens **above** the pool, in `MongoClient.executeCommand()`, before the command reaches `Connection.command()`. 

---

### **7. Quick Start**

#### **7.1 Preferred: use the pool through `MongoClient`**

This is the normal path for application code.

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient('mongodb://localhost:27017/admin');

await client.connect();

const reply = await client.db('admin').command({ ping: 1 });
console.log(reply.ok); // 1 on success

await client.close();
```

What happens under the hood:

* `MongoClient.connect()` parses the URL.
* It creates a `ConnectionPool`.
* The pool creates ready connections.
* `Db.command()` eventually borrows one pooled connection, sends the command, and releases it in `finally`. 

#### **7.2 Direct: import `ConnectionPool` from the module file**

This is useful for driver work, low-level tests, or custom infrastructure code.

```js picker
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  minPoolSize: 1,
  maxPoolSize: 4,
  auth: { username: 'myUser', password: 'myPass' },
  authSource: 'admin',
  tls: false
});

// Smallest working path: acquire() will create, connect, handshake, and authenticate.
const conn = await pool.acquire();

try {
  const reply = await conn.command({
    ping: 1,
    $db: 'admin'
  });

  console.log(reply.ok); // 1 on success
} finally {
  pool.release(conn);
  await pool.close();
}
```

> **Warning**
> When you call `conn.command(...)` directly, you are below `MongoClient.executeCommand()`. That means you must include `$db` yourself, and you do not get session injection automatically.  

---

### **8. Important Source-Truth Caveats**

These are not guesses. They are behaviors visible in the current source and should shape how you evaluate this module.

> **Warning — `connect()` warm-up is not tracked**
>
> `ConnectionPool.connect()` creates `minPoolSize` connections and awaits them, but it does **not** place the resulting connections into `available` or `inUse`. The intent is warm-up; the actual bookkeeping does not retain those connections in pool state. Treat `connect()` as a warm-up hook with a current implementation caveat, not as proof that `available.length === minPoolSize` afterward. 

> **Warning — the pool class does not emit pool-level events in this file**
>
> `ConnectionPool` extends `EventEmitter`, but this module does not call `this.emit('error')` or `this.emit('close')` on the pool itself. Internal `Connection` instances do emit `'error'` and `'close'`, and `MongoClient` attaches listeners to the pool, but this file does not forward those events upward.  

> **⚠️ Needs verification — `protocol.js` contains duplicate method definitions**
>
> The loaded `WireProtocol` source contains multiple `materializeCursorBatches()`, `_materializeBatch()`, and `decodeFromReader()` definitions. In JavaScript classes, the last definition wins. The final `decodeFromReader()` also references `ID_CURSOR_FIRST_BATCH` and `ID_CURSOR_NEXT_BATCH`, while the visible defined constants earlier in the file use different names (`ID_FIRST_BATCH_BYTES` and `ID_NEXT_BATCH_BYTES`). That means advanced cursor/document-sequence handling must be documented from the **last** method bodies, but should also be treated as implementation-risky in the current source snapshot.   

> **Note — pool sizing is normalized, not trusted verbatim**
>
> `minPoolSize`/`minSize` are clamped to at least `1`, and `maxPoolSize`/`maxSize` are clamped to at least the effective minimum. You cannot configure a zero-sized pool through this constructor. 

---

### **9. Compatibility Snapshot**

| Topic                       | Status                                                              |
| --------------------------- | ------------------------------------------------------------------- |
| Runtime                     | Node.js / server-side only                                          |
| Browser support             | Not applicable                                                      |
| Network stack               | `node:net`, `node:tls`                                              |
| Events                      | `node:events`                                                       |
| Crypto/auth dependency      | `ScramSHA256` from `auth.js`, which uses `node:crypto` and `Buffer` |
| Process globals used        | `process.platform`, `process.arch` in `hello` client metadata       |
| Topology scope in this file | Single host + port; no full SDAM/topology layer here                |
| TLS model                   | Simple boolean switch between `net.connect()` and `tls.connect()`   |

The module’s public behavior also assumes MongoDB OP_MSG support, because `WireProtocol` only supports opcode `2013` in the visible source.   

---

This chapter established what `pool.js` is, where it lives in the RawMongo stack, how it actually behaves, and which source-level caveats matter before you rely on it directly.

