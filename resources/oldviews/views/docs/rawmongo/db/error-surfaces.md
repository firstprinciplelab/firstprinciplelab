---
title: Error Surfaces
description: CHAPTER 15 — Error Surfaces, Failure Modes, and Diagnostic Workflowgo.
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: Error Surfaces
tags: [rawmongo, db, database]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`Db` is a thin routing layer, so many failures that appear during `Db` usage do **not** originate in `db.js` itself. They come from the connected client, the connection pool, the wire-protocol decoder, the session layer, or the lazy cursor / change-stream objects returned by `Db`. This chapter maps those boundaries precisely so you can tell where a failure started, when it should appear, and how to reproduce it with the least ambiguity.

### **1. Failure Model at a Glance**

There are four distinct failure surfaces around `Db`.

| Surface                     | Typical entry points                                                                        | When failure appears                                                           | What usually throws or emits                                       |
| --------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Local `Db` logic            | `authenticate()`, shell-compatibility helpers                                               | Immediately                                                                    | `Db` itself                                                        |
| Immediate command execution | `command()`, `createCollection()`, `stats()`, index helpers, profiling/logging/user helpers | On method call / await                                                         | `MongoClient.executeCommand()`, pool, protocol layer               |
| Lazy cursor execution       | `aggregate()`                                                                               | On first `next()`, `hasNext()`, `toArray()`, `for await`, or later `getMore()` | `AggregationCursor`, then client/pool/protocol layers              |
| Lazy stream execution       | `watch()`                                                                                   | On first `'change'` listener or first pull-based read                          | `ChangeStream`, then underlying cursor/client/pool/protocol layers |

#### **1.1 The core rule**

> **Creating a `Db`, `Collection`, `AggregationCursor`, or `ChangeStream` is often local only.**
> Most real failures happen later, when work actually reaches `MongoClient.executeCommand()`.

---

#### **1.2 Error timing by API family**

| API family                                                                                      | Immediate network I/O? | Earliest failure point                             |
| ----------------------------------------------------------------------------------------------- | ---------------------- | -------------------------------------------------- |
| Wrapper factories: `collection()`, `admin()`, `getSiblingDB()`                                  | No                     | Usually none at construction time                  |
| Immediate command helpers: `command()`, `createCollection()`, `dropDatabase()`, `listIndexes()` | Yes                    | The awaited method call                            |
| Lazy cursor factory: `aggregate()`                                                              | No                     | First cursor consumption                           |
| Lazy stream factory: `watch()`                                                                  | No                     | First `'change'` listener or first pull-based read |

### **2. Event Surfaces Around `Db`**

`Db` itself is **not** an `EventEmitter`. If you need runtime signals while using `Db`, the observable surfaces are adjacent objects.

#### **2.1 What emits and what does not**

| Object              | Emits events?                                                                    | Relevant events                  | Notes                                            |
| ------------------- | -------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------ |
| `Db`                | No                                                                               | none                             | `Db` is a command router, not an emitter         |
| `MongoClient`       | Yes                                                                              | `'error'`, `'close'`             | `connect()` forwards pool events onto the client |
| `ChangeStream`      | Yes                                                                              | `'change'`, `'error'`, `'close'` | Database-wide and collection-wide watches        |
| `AggregationCursor` | Inherits `EventEmitter`, but no public events are emitted in this implementation | none used                        | Treat it as a pull-based object                  |

#### **2.2 Why `MongoClient` matters for `Db` diagnostics**

During `connect()`, the client wires:

* pool `'error'` → client `'error'`
* pool `'close'` → client `'close'`

So the correct place to observe transport-level trouble for `Db` operations is usually the client.

##### **Example**

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

client.on('error', (err) => {
  console.error('client transport error:', err);
});

client.on('close', () => {
  console.log('client transport closed');
});

await client.connect();
const db = client.db();

await db.command({ ping: 1 });
await client.close();
```

> Note
> `Db` has no parallel `db.on('error', ...)` surface.

### **3. Failures Thrown Directly by `Db`**

Most `Db` methods do not throw their own custom errors. The main direct exception is `authenticate()`.

#### **3.1 Direct `Db`-thrown error**

| Method           | Exact behavior            | Exact message                                                                     |
| ---------------- | ------------------------- | --------------------------------------------------------------------------------- |
| `authenticate()` | always throws immediately | `authenticate() is not supported. Provide auth credentials in connection string.` |

##### **Example**

```js picker
try {
  await db.authenticate();
} catch (err) {
  console.error(err.message);
}
```

---

#### **3.2 Local warning-only compatibility methods**

These do not throw and do not execute server commands.

| Method                  | Behavior   | Visible effect           |
| ----------------------- | ---------- | ------------------------ |
| `printShardingStatus()` | local stub | `console.warn(...)` only |
| `commandHelp(command)`  | local stub | `console.warn(...)` only |
| `logout()`              | local stub | returns `{ ok: 1 }`      |

##### **Exact warning messages**

```text picker
RawMongo: printShardingStatus() is a shell-only helper. Use getSiblingDB('config') to inspect sharding.
```

```text picker
RawMongo: commandHelp() is a shell-only documentation helper.
```

> Warning
> These methods are compatibility surfaces, not operational diagnostics.

### **4. Immediate Command Failure Path**

When you call a command-bearing `Db` method, the failure path typically looks like this:

```text picker
Db helper
   │
   ▼
MongoClient.executeCommand(dbName, command, options)
   │
   ├─ verifies pool exists
   ├─ acquires pooled connection
   ├─ shapes final command ($db, session, txn fields)
   ├─ sends command through connection / protocol layer
   └─ releases connection in finally
```

This means errors usually come from one of five layers:

1. client precondition check
2. connection pool acquisition
3. socket / connection lifecycle
4. server command reply
5. wire-protocol decoding

#### **4.1 Client precondition failures**

##### **Before `connect()`**

If `this.s.pool` is still `null`, `MongoClient.executeCommand()` throws:

```text picker
Client must be connected before running operations
```

This is the error you get when a `Db` operation is attempted before `await client.connect()`.

##### **Example**

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');
const db = client.db();

try {
  await db.command({ ping: 1 });
} catch (err) {
  console.error(err.message);
}
```

---

#### **4.2 Post-close pool failures**

`MongoClient.close()` closes the pool, but in the current implementation it does **not** null out `this.s.pool`.

That means a later `Db` operation goes past the client’s “connected?” check and fails during pool acquisition instead.

##### **Exact pool-level message**

```text picker
Pool is closed
```

##### **Why this distinction matters**

| State                       | Likely message                                       |
| --------------------------- | ---------------------------------------------------- |
| Never connected             | `Client must be connected before running operations` |
| Connected once, then closed | `Pool is closed`                                     |

##### **Example**

```js picker
const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const db = client.db();

await client.close();

try {
  await db.command({ ping: 1 });
} catch (err) {
  console.error(err.message); // "Pool is closed"
}
```

---

#### **4.3 Pool exhaustion / wait-queue failure**

If the pool is alive but all connections are in use and `maxPoolSize` has been reached, `ConnectionPool.acquire()` enters a wait loop.

In the current implementation, that wait is hard-coded to **5000 ms**.

##### **Exact message**

```text picker
Connection pool wait queue timeout
```

##### **Why it happens**

* all connections are checked out
* none return within the wait period
* the pool rejects the queued acquire call

##### **Operational meaning**

This is not a `Db` bug. It is a concurrency / pool-capacity problem below `Db`.

> Note
> The 5-second wait is a current implementation detail of the pool, not a `Db` configuration option.

---

#### **4.4 Socket / connection teardown failures**

The connection layer can also destroy inflight work when the socket fails or times out.

##### **Exact messages visible in lower layers**

| Source                                                           | Exact message       |
| ---------------------------------------------------------------- | ------------------- |
| connection timeout handler                                       | `Socket timeout`    |
| destroyed connection with pending requests and no explicit error | `Connection closed` |

These can surface during any `Db` command, cursor fetch, or change-stream fetch that is in flight at the time.

---

#### **4.5 Server command failures**

If the server replies with `ok === 0`, the connection layer rejects the request with:

```js picker
new Error(msg.errmsg || 'Unknown MongoDB Error', { cause: msg })
```

##### **Confirmed consequences**

| Behavior                                                 | Meaning                                                    |
| -------------------------------------------------------- | ---------------------------------------------------------- |
| visible error message usually comes from `errmsg`        | raw server message surfaces directly                       |
| fallback message is `Unknown MongoDB Error`              | used only when no `errmsg` is present                      |
| current implementation attaches the raw reply as `cause` | useful for deeper inspection when supported by the runtime |

##### **Why helper choice matters here**

Because many convenience helpers merge `options` into the command document, malformed helper inputs often become malformed command documents, and the resulting error message is a **server** error, not a `Db` validation error.

##### **Example diagnostic pattern**

```js picker
try {
  await db.createCollection('events', { session: someSession });
} catch (err) {
  console.error(err.message);
  console.error(err.cause);
}
```

If this fails, the problem is often that the helper-shaped command document is not what you expected.

---

#### **4.6 Protocol decoding failures**

The protocol layer can throw parsing errors before the reply ever becomes a normal command result.

##### **Visible message family**

These errors begin with `Protocol:`.

Examples present in the source include:

| Message prefix / example                  | Meaning                               |
| ----------------------------------------- | ------------------------------------- |
| `Protocol: message length mismatch (...)` | framed message size check failed      |
| `Protocol: invalid message length ...`    | invalid wire message size             |
| `Protocol: Unsupported OpCode ...`        | non-`OP_MSG` reply path encountered   |
| `Protocol: truncated Kind 0 section`      | malformed message body                |
| `Protocol: invalid BSON size ...`         | malformed BSON size                   |
| `Protocol: Unknown Section Kind ...`      | unsupported or corrupt section kind   |
| `Protocol: unterminated CString`          | malformed cstring in the wire payload |

These are lower-level transport / framing failures, not command-level failures.

> Warning
> If an error starts with `Protocol:`, debugging the MongoDB command shape is usually the wrong first step. The failure is lower in the stack.

### **5. Lazy Failure Semantics for `aggregate()`**

`db.aggregate()` creates an `AggregationCursor` without network I/O. Errors arrive later.

#### **5.1 When aggregate errors actually happen**

| Action                               | Does it hit the server now? |
| ------------------------------------ | --------------------------- |
| `const cursor = db.aggregate([...])` | No                          |
| `await cursor.next()`                | Yes                         |
| `await cursor.hasNext()`             | Yes                         |
| `await cursor.toArray()`             | Yes                         |
| `for await (const doc of cursor)`    | Yes                         |

This is the most important debugging fact for database-scoped aggregation.

##### **Example**

```js picker
const cursor = db.aggregate([{ $currentOp: {} }]);

// No command has run yet.

try {
  await cursor.hasNext(); // first real execution point
} catch (err) {
  console.error(err.message);
}
```

---

#### **5.2 Cursor-layer defensive error checks**

After `client.executeCommand()` returns, `AggregationCursor` still checks:

* `if (response.ok === 0) throw new Error(response.errmsg);`

both during initialization and `getMore()`.

That means cursor-based flows have two possible server-error paths in the current implementation:

1. lower-layer rejection from the connection/pool request handler
2. defensive `response.ok === 0` checks inside the cursor code

The lower-layer rejection is the more general path, but both exist in source.

---

#### **5.3 Cursor lifecycle errors**

##### **`rewind()` on a closed cursor**

`AbstractCursor.rewind()` throws:

```text picker
Cursor is closed
```

if `this.isClosed` is already true.

##### **`close()` swallows kill-cursor failures**

`AbstractCursor.close()` tries to send `killCursors`, but catches and ignores errors from that cleanup attempt.

##### **Why that matters**

* operational cleanup failures may not be visible at close time
* if you need to diagnose cursor close behavior, inspect earlier transport errors too

> Note
> This is cleanup behavior in the returned cursor object, not in `Db` itself.

### **6. Lazy Failure Semantics for `watch()`**

`db.watch()` returns a `ChangeStream`. Like `aggregate()`, it is lazy. But its error delivery differs depending on consumption mode.

#### **6.1 When the watch actually starts**

| Action                               | Starts underlying cursor? |
| ------------------------------------ | ------------------------- |
| `const stream = db.watch()`          | No                        |
| `stream.on('change', handler)`       | Yes                       |
| `await stream.next()`                | Yes                       |
| `await stream.hasNext()`             | Yes                       |
| `for await (const change of stream)` | Yes                       |

---

#### **6.2 Error delivery differs by mode**

| Mode                 | How errors surface                          |
| -------------------- | ------------------------------------------- |
| Event mode           | emitted as `'error'` from `_streamEvents()` |
| Iterator / pull mode | thrown to the caller                        |

##### **Event mode example**

```js picker
const stream = db.watch();

stream.on('error', (err) => {
  console.error('watch error:', err);
});

stream.on('change', (change) => {
  console.log(change);
});
```

##### **Iterator mode example**

```js picker
const stream = db.watch();

try {
  for await (const change of stream) {
    console.log(change);
  }
} catch (err) {
  console.error('iterator watch error:', err);
} finally {
  await stream.close();
}
```

> Warning
> Do not expect iterator-mode errors to arrive through `'error'` listeners. In pull mode they are thrown.

---

#### **6.3 Close semantics**

`ChangeStream.close()`:

1. sets `isClosed = true`
2. closes the underlying cursor when present
3. emits `'close'`

##### **Important current behavior**

Natural exhaustion does **not** emit `'close'` in this file. The `'close'` event comes from `close()`.

### **7. Session and Transaction Failure Boundaries**

`Db` accepts sessions only through methods that truly preserve execution options, but session lifecycle errors belong to `ClientSession`, not `Db`.

#### **7.1 Session-layer errors you can see while using `Db`-driven workflows**

| Session method                                      | Exact message                     |
| --------------------------------------------------- | --------------------------------- |
| `startTransaction()` when already in a transaction  | `Transaction already in progress` |
| `startTransaction()` after session end              | `Session has ended`               |
| `commitTransaction()` without an active transaction | `No transaction in progress`      |
| `abortTransaction()` without an active transaction  | `No transaction in progress`      |

These are thrown before or around the admin commands that commit / abort.

#### **7.2 Why helper selection matters for session debugging**

If a `Db` helper merges `options` into the command document instead of forwarding them separately, the session layer never gets a chance to inject:

* `lsid`
* `txnNumber`
* `autocommit`
* `startTransaction`

So a “transaction didn’t work” symptom can really be an **option-routing** problem rather than a transaction-state problem.

##### **Safe reproduction pattern**

```js picker
const session = client.startSession();

try {
  session.startTransaction();

  await db.command({ create: 'audit_log' }, { session });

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

### **8. Diagnostic Workflow**

When a `Db` operation fails, this is the fastest source-accurate workflow.

#### **8.1 Step 1 — classify the error by timing**

| Question                                            | Likely branch                             |
| --------------------------------------------------- | ----------------------------------------- |
| Did it fail on `db.command(...)` immediately?       | immediate command path                    |
| Did it fail only when consuming a cursor or stream? | lazy cursor / watch path                  |
| Did it fail even before any server call?            | local compatibility or session-layer path |

#### **8.2 Step 2 — classify the message family**

| Message family                         | Most likely source                          |
| -------------------------------------- | ------------------------------------------- |
| `Client must be connected...`          | `MongoClient.executeCommand()` precondition |
| `Pool is closed`                       | post-close pool acquisition                 |
| `Connection pool wait queue timeout`   | pool saturation                             |
| `Socket timeout` / `Connection closed` | connection lifecycle                        |
| `Protocol: ...`                        | wire-protocol / decoding layer              |
| server `errmsg` text                   | server command rejection                    |
| `authenticate() is not supported...`   | direct `Db.authenticate()` throw            |
| `Cursor is closed`                     | cursor lifecycle                            |

#### **8.3 Step 3 — reduce the helper to a raw command when needed**

If a convenience helper may be reshaping `options`, reproduce the operation with `db.command(...)` or `db.executeDbAdminCommand(...)`.

##### **Example**

Instead of debugging:

```js picker
await db.createCollection('events', { session });
```

reduce it to:

```js picker
await db.command({ create: 'events' }, { session });
```

If the raw command works and the helper form does not, the problem is helper-side command shaping, not transport.

#### **8.4 Step 4 — force lazy objects to fail early**

To make `aggregate()` or `watch()` fail at a predictable point:

##### **Aggregation**

```js picker
const cursor = db.aggregate([{ $currentOp: {} }]);

try {
  await cursor.hasNext(); // forces initialization
} catch (err) {
  console.error(err);
}
```

##### **Watch**

```js picker
const stream = db.watch();

try {
  await stream.hasNext(); // forces initialization in pull mode
} catch (err) {
  console.error(err);
} finally {
  await stream.close();
}
```

#### **8.5 Step 5 — attach the right listeners**

For transport-level issues during `Db` usage:

```js picker
client.on('error', console.error);
client.on('close', () => console.log('client closed'));
```

For event-mode database watches:

```js picker
stream.on('error', console.error);
stream.on('close', () => console.log('stream closed'));
stream.on('change', (change) => console.log(change));
```

### **9. Production Recipes for Failure Isolation**

#### **9.1 Distinguish “never connected” from “already closed”**

```js picker
try {
  await db.command({ ping: 1 });
} catch (err) {
  switch (err.message) {
    case 'Client must be connected before running operations':
      console.error('client was never connected');
      break;
    case 'Pool is closed':
      console.error('client was connected once, then closed');
      break;
    default:
      console.error('other failure:', err);
  }
}
```

---

#### **9.2 Observe pool-level transport trouble while issuing `Db` commands**

```js picker
client.on('error', (err) => {
  console.error('transport error:', err.message);
});

client.on('close', () => {
  console.log('transport closed');
});

await db.command({ ping: 1 });
```

---

#### **9.3 Reproduce a convenience helper as a raw command**

```js picker
const session = client.startSession();

try {
  // Helper form
  // await db.renameCollection('a', 'b', { session });

  // Raw admin form
  const dbName = db.getName();
  await db.executeDbAdminCommand({
    renameCollection: `${dbName}.a`,
    to: `${dbName}.b`
  }, { session });
} finally {
  session.endSession();
}
```

This isolates command routing from helper command construction.

---

#### **9.4 Force lazy aggregation failure at startup instead of later**

```js picker
const cursor = db.aggregate([{ $currentOp: {} }]);

try {
  await cursor.hasNext(); // fail now rather than much later
} finally {
  await cursor.close();
}
```

---

#### **9.5 Use the correct watch error surface**

```js picker
const stream = db.watch();

stream.on('error', (err) => {
  console.error('event-mode watch error:', err.message);
});

stream.on('change', (change) => {
  console.log(change);
});
```

Or, for pull mode:

```js picker
const stream = db.watch();

try {
  const first = await stream.next();
  console.log(first);
} catch (err) {
  console.error('pull-mode watch error:', err.message);
} finally {
  await stream.close();
}
```

### **10. Exact Visible Error and Warning Messages**

This appendix lists the exact source-proven strings most relevant to `Db` operations.

| Message                                                                                                   | Origin                                                     |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `authenticate() is not supported. Provide auth credentials in connection string.`                         | `Db.authenticate()`                                        |
| `Client must be connected before running operations`                                                      | `MongoClient.executeCommand()` when `s.pool` is missing    |
| `Pool is closed`                                                                                          | `ConnectionPool.acquire()` after client close              |
| `Connection pool wait queue timeout`                                                                      | `ConnectionPool.acquire()` wait-queue timeout              |
| `Socket timeout`                                                                                          | connection timeout handler                                 |
| `Connection closed`                                                                                       | connection destroy path without a more specific error      |
| `Unknown MongoDB Error`                                                                                   | server reply had `ok === 0` but no `errmsg`                |
| `Cursor is closed`                                                                                        | `AbstractCursor.rewind()` on a closed cursor               |
| `Transaction already in progress`                                                                         | `ClientSession.startTransaction()`                         |
| `Session has ended`                                                                                       | `ClientSession.startTransaction()` after session end       |
| `No transaction in progress`                                                                              | `ClientSession.commitTransaction()` / `abortTransaction()` |
| `RawMongo: printShardingStatus() is a shell-only helper. Use getSiblingDB('config') to inspect sharding.` | `Db.printShardingStatus()`                                 |
| `RawMongo: commandHelp() is a shell-only documentation helper.`                                           | `Db.commandHelp()`                                         |

> Note
> Protocol-layer errors are a whole family rather than one fixed string. They all begin with `Protocol:` in the current implementation.

### **11. Confirmed Implementation Notes**

| Behavior                                                                                                            | Status      | Why it matters                                                         |             |                                            |
| ------------------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------- | ----------- | ------------------------------------------ |
| `Db` itself is not an event emitter                                                                                 | ✅ Confirmed | Transport and watch diagnostics live on adjacent objects               |             |                                            |
| `authenticate()` is the main direct `Db`-thrown failure path                                                        | ✅ Confirmed | Most other `Db` failures originate below `db.js`                       |             |                                            |
| `MongoClient.executeCommand()` throws `Client must be connected before running operations` only when no pool exists | ✅ Confirmed | Distinguishes pre-connect from post-close failure states               |             |                                            |
| After `client.close()`, later `Db` operations fail from `ConnectionPool.acquire()` with `Pool is closed`            | ✅ Confirmed | Post-close failures have a different message from pre-connect failures |             |                                            |
| Pool saturation surfaces as `Connection pool wait queue timeout` after a hard-coded 5000 ms wait                    | ✅ Confirmed | Important for concurrency diagnosis                                    |             |                                            |
| Server command failures generally surface as `Error(msg.errmsg                                                      |             | 'Unknown MongoDB Error', { cause: msg })` from the connection layer    | ✅ Confirmed | Server `errmsg` is the main message source |
| Protocol failures surface as `Protocol: ...` errors from the wire layer                                             | ✅ Confirmed | These indicate framing / decode trouble, not helper misuse             |             |                                            |
| `aggregate()` and `watch()` are lazy, so many failures occur only on first consumption                              | ✅ Confirmed | Error timing matters when debugging startup vs runtime failures        |             |                                            |
| `ChangeStream` emits `'error'` only in event mode; pull mode throws                                                 | ✅ Confirmed | Use the correct failure surface for the consumption mode               |             |                                            |
| `AbstractCursor.close()` ignores kill-cursor cleanup errors                                                         | ✅ Confirmed | Missing close-time errors do not prove cleanup succeeded               |             |                                            |
| Client pool `'error'` and `'close'` events are forwarded onto `MongoClient` during `connect()`                      | ✅ Confirmed | Listen on the client for transport-level diagnostics around `Db` usage |             |                                            |


