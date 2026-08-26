---
title: Integration Patterns
description: CHAPTER 4 — Integration Patterns, Practical Recipes, and Performance Guidance
section: rawmongo-pool
docPath: rawmongo/pool/integration-patterns
category: Integration Patterns
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`pool.js` is most useful when understood in context. In normal application code, `MongoClient` owns the pool, borrows a connection per command, injects `$db` and session metadata, and releases the connection in `finally`. Direct `ConnectionPool` usage is appropriate for driver work, low-level tests, and infrastructure code that needs explicit control over handshake-complete sockets and raw command execution. This chapter focuses on those real operating patterns.

---

### **1. How This Module Is Intended to Be Used**

#### **Use-path decision table**

| Scenario                             | Recommended entry point                                                   | Why                                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Normal application CRUD and commands | `MongoClient`, `Db`, `Collection`                                         | They sit above the pool and add command context automatically                                    |
| Large reads and cursor iteration     | `Collection.find()` / `aggregate()`                                       | Cursor paths enable `lazyDocuments: true` internally                                             |
| Sessions / transactions              | `MongoClient.executeCommand()`, `Db.command()`, or `Collection.execute()` | Session fields are injected above the pool                                                       |
| Low-level protocol testing           | `ConnectionPool` directly                                                 | Gives you a ready `Connection` handle                                                            |
| Raw OP_MSG command control           | `ConnectionPool` directly                                                 | Lets you pass protocol options like `documents`, `identifier`, `moreToCome`, or `exhaustAllowed` |

> **Note**
> `ConnectionPool` is the right layer when you need socket-and-command control. It is not the right layer when you want the safest or most ergonomic application API.

---

### **2. Confirmed Integration Points in the RawMongo Stack**

#### **Pool handoff across adjacent modules**

| Adjacent module                    | Confirmed interaction with `pool.js`                                                                                                       | Why it matters                                                            |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| `MongoClient.connect()`            | Parses the URL, extracts credentials, builds a `ConnectionPool`, calls `pool.connect()`, then auto-configures `Model` and `Mongo`          | Direct pool use bypasses URI parsing and ORM auto-wiring                  |
| `MongoClient.executeCommand()`     | Calls `pool.acquire()`, adds `$db`, injects session and transaction fields, calls `conn.command()`, then `pool.release(conn)` in `finally` | This is the real command-execution bridge above the pool                  |
| `Db.command()`                     | Delegates to `client.executeCommand(dbName, command, options)`                                                                             | Database-level commands still flow through the pool                       |
| `Collection.execute()`             | Delegates to `client.executeCommand(dbName, command, options)`                                                                             | Collection-scoped raw commands still flow through the pool                |
| `FindCursor` / `AggregationCursor` | Call `executeCommand(..., { ...options, lazyDocuments: true })` for initial query and `getMore`                                            | Cursor reads intentionally bypass eager batch materialization in the pool |
| `ClientSession`                    | Stores session state above the pool; commit/abort use `client.executeCommand()`                                                            | Session lifecycle is not managed by `ConnectionPool` itself               |

#### **The most important integration distinction**

##### **Above the pool**

These layers add behavior:

* `$db` injection
* `lsid` injection
* transaction flags such as `txnNumber`, `autocommit`, and `startTransaction`
* cursor-specific `lazyDocuments: true`
* ORM auto-configuration in `MongoClient.connect()`

##### **Inside the pool**

This layer does **not** add command semantics. It only:

* creates ready connections,
* encodes commands,
* writes bytes,
* decodes replies,
* matches replies to `pendingRequests`,
* recycles or destroys connections.

> **Warning**
> `conn.command(...)` sends exactly what you give it. If you use the pool directly, you must provide a complete command document yourself.

---

### **3. Safe Operating Rules**

#### **Direct-use rules that match the source**

| Rule                                                                                       | Why                                                                                   |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Always put `pool.release(conn)` in `finally`                                               | That is how `MongoClient.executeCommand()` behaves internally                         |
| Include `$db` when calling `conn.command(...)` directly                                    | The pool does not inject database names                                               |
| Release exactly once                                                                       | `release(conn)` has no duplicate-release guard                                        |
| Do not release until all work on that connection has finished                              | The pool does not know whether you still have in-flight commands                      |
| Prefer `acquire()` over `connect()` for predictable direct use                             | `connect()` warm-creates connections but does not track them in `available` / `inUse` |
| Use `Db.command()`, `Collection.execute()`, or `MongoClient.executeCommand()` for sessions | Session metadata is injected above the pool                                           |
| Attach low-level listeners to borrowed connections, not only to the pool                   | The pool class does not emit pool-level events in this file                           |
| Always call `close()` at teardown                                                          | That destroys tracked connections and prevents future `acquire()` calls               |

#### **Critical source-truth caveats**

> **Warning — warm-up is not normal acquisition**
>
> `pool.connect()` creates `minPoolSize` connections in parallel, but the current implementation does not store them in `available` or `inUse`. Do not treat it as proof that the pool is prefilled.

> **Warning — direct commands are not session-aware**
>
> `Connection.command()` has no special handling for sessions or transactions. Those fields are injected only by higher layers.

> **Warning — no connection pinning is implemented here**
>
> `MongoClient.executeCommand()` acquires and releases a connection per command. The source shown for this layer does not implement transaction or session pinning to a specific socket.

---

### **4. Practical Recipes**

#### **4.1 Preferred application path: let `MongoClient` own the pool**

This is the safest normal-use path.

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient('mongodb://localhost:27017/app');

await client.connect();

try {
  const reply = await client.db('admin').command({ ping: 1 });
  console.log(reply.ok); // 1
} finally {
  await client.close();
}
```

##### **Why this is preferable**

`MongoClient` handles:

* URL parsing,
* auth extraction,
* pool construction,
* `$db` injection,
* release in `finally`,
* ORM auto-wiring.

---

#### **4.2 Direct low-level command on a borrowed connection**

Use this when you need raw control.

```js picker
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  maxPoolSize: 4
});

const conn = await pool.acquire();

try {
  const reply = await conn.command({
    ping: 1,
    $db: 'admin'
  });

  console.log(reply.ok); // 1
} finally {
  if (!conn.isDestroyed) pool.release(conn);
  await pool.close();
}
```

##### **Why this works**

`acquire()` returns a connection that is already:

* socket-connected,
* handshaken with `hello`,
* optionally authenticated.

---

#### **4.3 Direct authenticated connection**

Authentication is still performed during the connection handshake, even when you use the pool directly.

```js picker
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: 'db.internal',
  port: 27017,
  tls: true,
  auth: {
    username: 'app',
    password: process.env.DB_PASSWORD
  },
  authSource: 'admin',
  maxPoolSize: 2
});

const conn = await pool.acquire();

try {
  const reply = await conn.command({
    ping: 1,
    $db: 'admin'
  });

  console.log(reply.ok);
} finally {
  if (!conn.isDestroyed) pool.release(conn);
  await pool.close();
}
```

##### **What happens internally**

The connection runs:

1. `hello`
2. SCRAM-SHA-256 auth if `auth` exists

before `acquire()` resolves.

---

#### **4.4 Run multiple sequential commands on one borrowed connection**

A single borrow can cover multiple round-trips.

```js picker
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017
});

const conn = await pool.acquire();

try {
  const hello = await conn.command({
    hello: 1,
    $db: 'admin'
  });

  const buildInfo = await conn.command({
    buildInfo: 1,
    $db: 'admin'
  });

  console.log({
    helloOk: hello.ok,
    version: buildInfo.version
  });
} finally {
  if (!conn.isDestroyed) pool.release(conn);
  await pool.close();
}
```

##### **When this pattern is useful**

Use it when you want:

* one explicit borrow,
* several related low-level commands,
* no acquire/release overhead between them.

---

#### **4.5 Run multiple in-flight commands on one connection**

The source supports multiple pending requests on the same connection because replies are matched through `responseTo`.

```js picker
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017
});

const conn = await pool.acquire();

try {
  const [pong, hello] = await Promise.all([
    conn.command({ ping: 1, $db: 'admin' }),
    conn.command({ hello: 1, $db: 'admin' })
  ]);

  console.log({
    pingOk: pong.ok,
    helloOk: hello.ok
  });
} finally {
  // Important: do not release until all in-flight work has settled
  if (!conn.isDestroyed) pool.release(conn);
  await pool.close();
}
```

##### **Why this works**

Each call stores a distinct `requestId` entry in `pendingRequests`, and incoming replies are resolved by `msg.responseTo`.

> **Warning**
> This is supported by the current source, but lifecycle ownership is fully yours. Releasing too early can make the same connection borrowable while your promises are still in flight.

---

#### **4.6 Send a raw OP_MSG document sequence**

This is the pool-level way to perform a bulk insert without higher-level helpers.

```js picker
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017
});

const conn = await pool.acquire();

try {
  const reply = await conn.command(
    {
      insert: 'users',
      ordered: true,
      $db: 'app'
    },
    {
      identifier: 'documents',
      documents: [
        { _id: 1, name: 'Ada' },
        { _id: 2, name: 'Lin' }
      ]
    }
  );

  console.log({
    ok: reply.ok,
    inserted: reply.n
  });
} finally {
  if (!conn.isDestroyed) pool.release(conn);
  await pool.close();
}
```

##### **Important distinction**

This direct pool path does **not** add `_id` values for you.

That `_id` mutation happens in `Collection.insertMany()`, not in `pool.js`.

---

#### **4.7 Use sessions and transactions at the layer that actually injects them**

For session-aware command execution, stay above the pool.

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient('mongodb://localhost:27017/app');
await client.connect();

const session = client.startSession();

try {
  await session.withTransaction(async (s) => {
    await client.db('app').command(
      {
        insert: 'users',
        ordered: true
      },
      {
        session: s,
        identifier: 'documents',
        documents: [
          { _id: 3, name: 'Grace' }
        ]
      }
    );
  });
} finally {
  session.endSession();
  await client.close();
}
```

##### **Why this is the confirmed path**

`MongoClient.executeCommand()` is the code that adds:

* `lsid`
* `txnNumber`
* `autocommit`
* `startTransaction` on the first transactional command

##### **Important adjacent-module caveat**

Session forwarding is **confirmed** in:

* `MongoClient.executeCommand()`
* `Db.command()`
* `Collection.execute()`
* cursor initialization and `getMore`

It is **not uniformly guaranteed** by every `Collection` convenience helper in the current source, because several helpers rebuild or drop the options object before delegating.

---

#### **4.8 Read large result sets through the cursor layer**

This is the intended lazy-document path.

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient('mongodb://localhost:27017/app');
await client.connect();

try {
  const cursor = client
    .db('app')
    .collection('users')
    .find({ active: true }, { batchSize: 500 });

  for await (const user of cursor) {
    console.log(user._id);
  }
} finally {
  await client.close();
}
```

##### **Why this matters for the pool**

The cursor code calls `executeCommand(..., { ...options, lazyDocuments: true })`.

That means:

* the pool does **not** eagerly deserialize every cursor batch,
* the cursor deserializes each document when you consume it.

> **Tip**
> For large reads, this is the intended higher-level performance path. Direct pool users generally should not set `lazyDocuments: true` unless they also want to handle raw BSON buffers or iovec views.

---

#### **4.9 Observe low-level connection lifecycle directly**

The pool itself does not emit pool-level events in this file, but the borrowed connection does.

```js picker
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017
});

const conn = await pool.acquire();

conn.on('error', (err) => {
  console.error('connection error:', err.message);
});

conn.on('close', () => {
  console.log('connection closed');
});

try {
  await conn.command({
    ping: 1,
    $db: 'admin'
  });
} finally {
  if (!conn.isDestroyed) pool.release(conn);
  await pool.close();
}
```

##### **When to use this**

Use direct connection listeners when you are:

* debugging low-level transport issues,
* validating teardown behavior,
* testing protocol error paths.

---

### **5. Performance Characteristics**

#### **Performance summary table**

| Area                  | Confirmed behavior                                                    | Operational effect                                          | Guidance                                                                   |
| --------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------- |
| Idle reuse            | `available.pop()` uses LIFO                                           | Recently used connections are reused first                  | Good default for hot-command workloads                                     |
| Borrow overhead       | `MongoClient.executeCommand()` acquires and releases per command      | Simple lifecycle, but one borrow per operation              | Use high-level APIs unless you intentionally want a sticky borrowed handle |
| Warm-up               | `connect()` creates `minPoolSize` connections but does not track them | Can create live connections outside normal pool bookkeeping | Prefer on-demand `acquire()` for direct use                                |
| Saturation            | Wait path polls every 10 ms and times out after 5 s                   | Bursty overload can reject with wait-queue timeout          | Size `maxPoolSize` to expected concurrency or throttle callers             |
| Socket config         | `setKeepAlive(true, 30000)` and `setNoDelay(true)`                    | Lower latency and stable long-lived sockets                 | Automatic                                                                  |
| Inbound buffering     | Chunk queue with high/low watermarks and pause/resume                 | Limits unbounded inbound memory growth                      | Automatic; not pool-configurable in current file                           |
| Decode path           | Zero-copy reads when contiguous; iovec views when split across chunks | Fewer allocations on inbound messages                       | Automatic                                                                  |
| Cursor reads          | `lazyDocuments: true` in cursor paths                                 | Defers BSON cost until actual iteration                     | Prefer cursor APIs for large result sets                                   |
| Fairness              | Max 256 messages per tick, then `setImmediate()`                      | Reduces event-loop starvation under bursts                  | Automatic                                                                  |
| Outbound flow control | No explicit `'drain'` handling                                        | Relies on Node socket buffering                             | Avoid unbounded fan-out on one connection                                  |
| Request deadlines     | No per-request timeout in this file                                   | A command can wait until reply or connection teardown       | Add application-level deadlines if needed                                  |
| Pool maintenance      | No idle pruning or background replenishment                           | Simpler runtime, fewer safeguards                           | Manage lifecycle explicitly                                                |

#### **What to optimize first**

##### **1. Match `maxPoolSize` to real concurrency**

If the application can issue 50 concurrent operations but the pool is configured for 5 tracked connections, the wait path will start polling and can reject after 5 seconds with:

```text picker
Connection pool wait queue timeout
```

##### **2. Prefer cursor APIs for large reads**

High-level cursor code is the only confirmed path that intentionally opts into lazy per-document deserialization.

##### **3. Release promptly**

A live connection in `inUse` does not help anyone else. Release it as soon as the work for that borrow is finished.

##### **4. Reuse a borrowed connection intentionally for low-level bursts**

When you are writing raw infrastructure code, a short sequence of related commands on the same borrowed handle can reduce borrow/release overhead.

##### **5. Do not rely on `connect()` for strict pool sizing**

Because warm-created connections are not tracked, it is not a strict prefill or hard cap mechanism in the current implementation.

---

### **6. Visible Failure Boundaries**

#### **Exact error messages exposed by this module**

| Scenario                                 | Error text                                                           |
| ---------------------------------------- | -------------------------------------------------------------------- |
| Acquire from a closed pool               | `Pool is closed`                                                     |
| Wait path exceeds timeout                | `Connection pool wait queue timeout`                                 |
| Send on a destroyed connection           | `Connection destroyed`                                               |
| Connection closes without explicit error | `Connection closed`                                                  |
| Socket timeout handler fires             | `Socket timeout`                                                     |
| Invalid framed message length            | `Protocol: invalid message length <n>`                               |
| Unterminated CString while decoding      | `Protocol: unterminated CString`                                     |
| Unsupported opcode in decode             | `Protocol: Unsupported OpCode <n>. Only OP_MSG (2013) is supported.` |

#### **What gets rejected when a connection dies**

When `destroy(error)` runs:

* every pending request promise is rejected,
* `pendingRequests` is cleared,
* inbound buffered data is dropped,
* the socket is destroyed,
* the connection emits `'close'`.

That makes teardown immediate and deterministic, even though it is not graceful.

---

### **7. Confirmed “Do Not Assume” List**

| Assumption                                                                       | Actual source behavior                                                                 |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `pool.connect()` pre-populates `available`                                       | It does not store warmed connections there                                             |
| `maxPoolSize` is always a hard global ceiling                                    | Warm-created untracked connections can exist outside `available` / `inUse` bookkeeping |
| `pool.on('error')` will surface connection errors from this file                 | `ConnectionPool` does not emit pool-level events here                                  |
| `conn.command()` will add `$db` for me                                           | It will not                                                                            |
| `conn.command()` will inject session metadata                                    | It will not                                                                            |
| Transaction commands stay on one socket automatically                            | No pinning logic is visible in this layer                                              |
| Every collection helper preserves `options.session`                              | Not uniformly confirmed in the current source                                          |
| `await pool.close()` closes untracked warm-up connections created by `connect()` | It only destroys tracked `available` and `inUse` connections                           |

---

This chapter covered the real operating patterns around `pool.js`: how the rest of RawMongo uses it, how to use it directly without breaking lifecycle rules, what the best recipes look like, and which performance and failure characteristics are visible in the source.

