---
title:  Resource Ownership
description: CHAPTER 11 — Resource Ownership, Cleanup, and Shutdown Semantics
section: rawmongo-pool
docPath: rawmongo/pool/resource-ownership
category: Resource Ownership
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`pool.js` is easiest to reason about when ownership is explicit. This chapter documents who creates the pool, who borrows connections, who is responsible for releasing them, how sessions/cursors/change streams clean themselves up, and why shutdown order matters. The most important source-truth takeaway is simple:

**server-side cleanup in RawMongo often depends on a still-open pool.**

If you close the client first, later best-effort cleanup calls can quietly degrade into local-only state changes.

---

### **1. Ownership Map**

#### **Who owns what**

| Resource                                   | Created by                                       | Held by                                              | How it is closed / released                                         | Primary owner                             |
| ------------------------------------------ | ------------------------------------------------ | ---------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------- |
| `ConnectionPool`                           | `MongoClient.connect()` or direct caller         | `client.s.pool` or local variable                    | `pool.close()`                                                      | `MongoClient` or direct caller            |
| internal `Connection`                      | `ConnectionPool._createConnection()`             | `pool.available`, `pool.inUse`, or a direct borrower | `pool.release(conn)`, `conn.destroy()`, or `pool.close()`           | Pool while tracked; caller while borrowed |
| `ClientSession`                            | `client.startSession()`                          | caller                                               | `session.endSession()`                                              | caller                                    |
| transaction state                          | `session.startTransaction()`                     | session object                                       | `commitTransaction()`, `abortTransaction()`, or `withTransaction()` | session / caller                          |
| cursor (`FindCursor`, `AggregationCursor`) | `find()`, `aggregate()`, change stream internals | caller or `ChangeStream`                             | `cursor.close()`                                                    | caller or owning wrapper                  |
| `ChangeStream`                             | `watch()`                                        | caller                                               | `changeStream.close()`                                              | caller                                    |
| temporary `findOne()` cursor               | `Collection.findOne()`                           | method-local only                                    | auto-closed inside `findOne()`                                      | helper method                             |

> **Note**
> `Db` and `Collection` are lightweight wrappers in the current source. They do not expose their own `close()` method.

---

### **2. Client and Pool Ownership**

#### **2.1 What `MongoClient.connect()` actually owns**

In the current source, `MongoClient.connect()` does more than create a pool:

1. parses the URI,
2. creates a `ConnectionPool`,
3. attaches pool listeners to re-emit `"error"` and `"close"` on the client,
4. awaits `pool.connect()`,
5. globally wires `Model` and `Mongo`,
6. sets the default ORM database name.

That means one client connection call has both **transport ownership** and **global ORM side effects**.

#### **2.2 What `MongoClient.close()` actually does**

`MongoClient.close()` only does this:

```js picker
if (this.s.pool) {
  await this.s.pool.close();
}
```

It does **not**:

* clear `this.s.pool`,
* end active sessions,
* close tracked cursors or change streams,
* undo `Model.setClient(this)`,
* undo `Mongo.setClient(this)`,
* clear `Model._dbName`,
* clear `Mongo._dbName`.

> **Warning**
> `MongoClient.connect()` globally wires `Model` and `Mongo`, but `MongoClient.close()` does not unwind that global state. In the current source, those references remain until another client overwrites them.

#### **2.3 Post-close behavior of the client**

Because `close()` does not null out `this.s.pool`, later operations do **not** fail with:

```text picker
Client must be connected before running operations
```

Instead, they usually reach `pool.acquire()`, which then throws:

```text picker
Pool is closed
```

That means RawMongo distinguishes these two states:

| State                         | Likely error                                         |
| ----------------------------- | ---------------------------------------------------- |
| client never connected        | `Client must be connected before running operations` |
| client connected, then closed | `Pool is closed`                                     |

---

### **3. Borrowed Connection Ownership**

#### **3.1 The safe high-level path**

`MongoClient.executeCommand()` owns the acquire/release lifecycle correctly:

* it borrows with `await this.s.pool.acquire()`,
* it builds and sends the final command,
* it releases in `finally`.

That means high-level driver calls such as `Db.command()` and `Collection.execute()` do not leak borrowed connections by default.

#### **3.2 What `release(conn)` really means**

At the pool layer, release is **bookkeeping**, not shutdown.

`pool.release(conn)`:

* removes the connection from `inUse`,
* pushes it back to `available` if it is still live and the pool is not closed.

It does **not**:

* end the socket,
* flush or cancel pending work,
* validate caller ownership,
* prevent duplicate release.

> **Warning**
> A borrowed internal `Connection` remains your responsibility until you release it or destroy it. The pool assumes the caller knows when the handle is truly no longer in use.

#### **3.3 No connection pinning at this layer**

The current execution path acquires one connection per command and releases it afterward. Neither `pool.js` nor `MongoClient.executeCommand()` implements session pinning or transaction pinning to a single socket.

That means:

* sessions carry logical state,
* transactions carry logical command fields,
* but connection ownership is still per command.

---

### **4. Session Lifecycle and Cleanup**

#### **4.1 Session creation is caller-owned**

`client.startSession()` just returns:

```js picker
new ClientSession(this, options)
```

There is no connectivity check in that method.

##### **Practical consequence**

You can create a session object even after the client is closed. The object exists, but commands run through it will later fail when they try to use the closed pool.

#### **4.2 What the session owns**

A `ClientSession` owns:

* `id`
* `inTransaction`
* `txnNumber`
* `isStartingTransaction`
* `hasEnded`
* `clusterTime`
* `operationTime`

It does **not** own a dedicated connection.

#### **4.3 Transaction lifecycle**

##### **`startTransaction(options)`**

This method:

* throws if a transaction is already in progress,
* throws if the session has ended,
* sets `inTransaction = true`,
* sets `isStartingTransaction = true`,
* increments `txnNumber`,
* stores `txnOptions`.

##### **`commitTransaction()`**

This method:

* throws if no transaction is active,
* sends `commitTransaction: 1` through `client.executeCommand("admin", ..., { session: this })`,
* resets `inTransaction` and `isStartingTransaction` in `finally`.

##### **`abortTransaction()`**

This method:

* throws if no transaction is active,
* sends `abortTransaction: 1` through `executeCommand(...)`,
* ignores command errors,
* still resets local transaction state in `finally`.

#### **4.4 Important `withTransaction()` nuance**

`withTransaction()` does:

1. `startTransaction()`
2. run your callback
3. `commitTransaction()`
4. if an error is caught and `this.inTransaction` is still true, call `abortTransaction()`

That last condition matters.

> **Warning**
> `commitTransaction()` resets `inTransaction = false` in `finally`, even if the commit command throws. So if commit fails, `withTransaction()` catches the error but will **not** call `abortTransaction()` afterward, because the local session state is already no longer “in transaction.”

That behavior is code-faithful and important for maintainers.

#### **4.5 `endSession()` is fire-and-forget**

`endSession()` is not async. It:

1. returns early if `hasEnded` is already true,
2. sets `hasEnded = true`,
3. sends `endSessions: [this.id]` through `client.executeCommand("admin", ..., { session: null })`,
4. ignores all errors with `.catch(() => {})`.

##### **What that means operationally**

| Behavior                             | Current source behavior                    |
| ------------------------------------ | ------------------------------------------ |
| repeat `endSession()` calls          | idempotent; later calls return immediately |
| waits for server acknowledgement     | No                                         |
| exposes failure to caller            | No                                         |
| prevents recursive session injection | Yes, via `{ session: null }`               |

> **Warning**
> If you care about sending the server-side `endSessions` command, call `session.endSession()` **before** `client.close()`. After the pool is closed, that fire-and-forget command will fail silently.

---

### **5. Cursor Lifecycle and Cleanup**

#### **5.1 Cursor ownership is lazy**

A cursor is created as a JS object first. It does not immediately create a server cursor.

Server interaction begins when the cursor is first used:

* `next()`
* `hasNext()`
* async iteration
* `toArray()`
* `forEach()`

During `_initialize()` and `_getMore()`, the cursor uses:

```js picker
this.client.executeCommand(dbName, cmd, { ...this.options, lazyDocuments: true })
```

So cursor execution still depends on the client and pool being open.

#### **5.2 Automatic close-on-exhaustion**

Cursors mark themselves closed when the server cursor id is missing or equals `0`.

That happens in both:

* `_initialize()`
* `_getMore()`

So a fully exhausted cursor becomes locally closed automatically.

#### **5.3 What `cursor.close()` actually does**

`cursor.close()`:

1. sets `isClosed = true`,
2. if `id` exists and is not `"0"`, sends `killCursors`,
3. ignores errors from that command.

That means cursor close has two layers:

| Layer                             | Always happens?                                                 |
| --------------------------------- | --------------------------------------------------------------- |
| local `isClosed = true`           | Yes                                                             |
| server-side `killCursors` command | Only when a live cursor id exists and the command can still run |

> **Note**
> Closing a never-initialized cursor is a local state change only. There is no server cursor id yet, so no `killCursors` command is sent.

#### **5.4 `rewind()` is not reopen-after-close**

`rewind()` throws if the cursor is already closed. It only resets execution state for a cursor that is not closed yet.

That means close is terminal for that cursor object in the current source.

#### **5.5 Helper-level cleanup above the cursor**

Some higher-level helpers do perform their own cursor cleanup.

##### **`Collection.findOne()`**

It:

1. creates a cursor,
2. calls `next()`,
3. calls `await cursor.close()`,
4. returns the document.

So `findOne()` owns and closes its temporary cursor for you.

##### **`Collection.chunk()`**

If the callback returns `false`, it explicitly closes the cursor before returning.

> **Tip**
> These helpers are exceptions, not a general cursor registry. Most cursor objects remain caller-owned.

---

### **6. Change Stream Lifecycle and Cleanup**

#### **6.1 A change stream owns one underlying cursor**

`ChangeStream` is an `EventEmitter` wrapper around an internal aggregation cursor. It stores that cursor on `this.cursor`.

The cursor is initialized lazily based on parent type:

* `Collection` → collection-scoped aggregation
* `Db` → database-scoped aggregation cursor with namespace `${db}.1`
* `MongoClient` → cluster-scoped aggregation cursor with namespace `admin.1`

#### **6.2 Auto-start behavior**

The constructor wires a `"newListener"` handler:

* when a `"change"` listener is added,
* and no cursor exists yet,
* the change stream auto-initializes and starts `_streamEvents()`.

> **Warning**
> Adding a `"change"` listener is not passive in the current source. It can start the underlying server-side stream immediately.

#### **6.3 What `changeStream.close()` actually does**

`changeStream.close()`:

1. sets `isClosed = true`,
2. if an underlying cursor exists, awaits `cursor.close()`,
3. emits `"close"`.

##### **Practical consequence**

A never-started change stream closes locally without ever creating or killing a server cursor.

##### **Important shutdown consequence**

If the client pool is already closed, the underlying `cursor.close()` path can no longer reliably send `killCursors`. Local stream state still closes, but server-side cleanup becomes best-effort at best.

#### **6.4 Resume token ownership**

The change stream stores `resumeToken` on itself and updates it from each returned change document’s `_id`.

That state belongs to the change stream object, not the pool.

---

### **7. What Is Automatic vs Caller-Managed**

#### **Lifecycle responsibility table**

| Behavior                                                  | Automatic? | Current implementation                  |
| --------------------------------------------------------- | ---------- | --------------------------------------- |
| command-level acquire/release through `executeCommand()`  | Yes        | acquire and release happen in `finally` |
| direct borrowed connection release                        | No         | caller must release or destroy it       |
| pool shutdown when calling `client.close()`               | Yes        | delegated to `pool.close()`             |
| session auto-end on `client.close()`                      | No         | not implemented                         |
| cursor auto-close on `client.close()`                     | No         | not implemented                         |
| change stream auto-close on `client.close()`              | No         | not implemented                         |
| transaction commit/abort state reset                      | Yes        | local flags reset in `finally`          |
| `abortTransaction()` surfacing abort failure              | No         | abort errors are ignored                |
| `endSession()` surfacing server failure                   | No         | errors are swallowed                    |
| `cursor.close()` surfacing `killCursors` failure          | No         | errors are swallowed                    |
| `ChangeStream` auto-start when adding `"change"` listener | Yes        | implemented in constructor              |
| `Model` / `Mongo` unwiring on `client.close()`            | No         | not implemented                         |

---

### **8. Shutdown Order That Actually Works**

#### **Recommended order**

When you care about proper server-side cleanup, use this order:

1. close change streams,
2. close long-lived cursors,
3. end sessions,
4. close the client,
5. let the pool close last.

##### **Why this order matters**

* `cursor.close()` needs a live client/pool to send `killCursors`.
* `changeStream.close()` depends on `cursor.close()`.
* `session.endSession()` needs a live client/pool to send `endSessions`.
* `client.close()` shuts down the pool those cleanup paths depend on.

> **Warning**
> Reversing the order often turns server-side cleanup into silent no-ops, because several cleanup methods intentionally swallow errors.

---

### **9. Practical Shutdown Recipes**

#### **9.1 High-level application shutdown**

```js picker
import { MongoClient } from './src/rawmongo/index.js';

const client = new MongoClient('mongodb://localhost:27017/app');
await client.connect();

const session = client.startSession();
const users = client.db('app').collection('users');
const cursor = users.find({ active: true }, { session });
const stream = client.watch();

try {
  // ... application work ...
} finally {
  // Close long-lived server-side resources before the client pool is closed
  await stream.close().catch(() => {});
  await cursor.close().catch(() => {});

  // Fire-and-forget in current source; call before client.close()
  session.endSession();

  await client.close();
}
```

#### **9.2 Direct low-level pool shutdown**

```js picker
import { ConnectionPool } from './src/rawmongo/core/pool.js';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  maxPoolSize: 2
});

const conn = await pool.acquire();

try {
  await conn.command({ ping: 1, $db: 'admin' });
} finally {
  if (!conn.isDestroyed) {
    pool.release(conn);
  }
  await pool.close();
}
```

#### **9.3 Transaction usage with explicit lifecycle awareness**

```js picker
const session = client.startSession();

try {
  session.startTransaction();

  await client.db('app').command(
    { ping: 1 },
    { session }
  );

  await session.commitTransaction();
} catch (err) {
  if (session.inTransaction) {
    await session.abortTransaction();
  }
  throw err;
} finally {
  session.endSession();
}
```

This mirrors the current source behavior more explicitly than assuming hidden connection ownership.

---

### **10. Source-Visible Lifecycle Pitfalls**

#### **Pitfall 1 — closing the client first**

After `client.close()`, later calls such as `cursor.close()` or `session.endSession()` may no longer reach the server successfully.

#### **Pitfall 2 — assuming `endSession()` is awaitable**

It is not. It is fire-and-forget and swallows failures.

#### **Pitfall 3 — assuming sessions own sockets**

They do not. Sessions hold logical transaction state only.

#### **Pitfall 4 — assuming `withTransaction()` always aborts after any failure**

Not after commit failure. `commitTransaction()` resets local state in `finally`, so the later catch block sees `inTransaction === false`.

#### **Pitfall 5 — forgetting global ORM side effects**

`MongoClient.connect()` globally wires `Model` and `Mongo`; `close()` does not undo that wiring.

#### **Pitfall 6 — assuming adding a `"change"` listener is harmless**

In the current `ChangeStream`, it can immediately start background event consumption.

---

### **11. Maintainer Notes**

This chapter exposes a useful maintenance rule:

> **RawMongo cleanup is layered, not centralized.**

* `pool.js` manages tracked connections.
* `MongoClient.executeCommand()` manages per-command borrow/release.
* `ClientSession` manages local transaction flags and fire-and-forget `endSessions`.
* cursors manage their own `killCursors`.
* change streams manage their own underlying cursor.
* ORM globals are wired at connect time and not unwired at close time.

That means lifecycle fixes should usually be made at the layer that owns the resource, not by teaching the pool to guess what higher-level objects still exist.

---

This chapter documented the real ownership boundaries around `pool.js`: who creates resources, who must release them, what cleanup is automatic, what cleanup is only best-effort, and why shutdown order affects observable behavior.


