---
title: Failure Modes
description: CHAPTER 6 — Debugging, Failure Modes, and Troubleshooting Matrix
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Failure Modes
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents the failure paths that are actually visible from the `MongoClient` implementation and its adjacent runtime dependencies. In this codebase, problems typically come from one of five places: URL/connect startup, pool lifecycle, command execution, session state, or cross-layer wiring into `Model` and `Mongo`. `connect()` does relay pool `"error"` and `"close"` onto the client, but many real failures still surface as thrown or rejected awaited calls, so `try/catch` remains the primary debugging tool.    

> **Note**
> `new MongoClient(url, options)` does not open a socket. Real runtime failures begin at `connect()`, at the first command, or when a helper such as `Model` / `Mongo` resolves work against an unwired or closed client.   

---

### **1. Where Failures Surface**

#### **1.1 Failure domains**

| Failure domain      | Primary entry point                                                                    | What usually fails here                                                       | How it appears                                     |
| ------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------- |
| URL / startup       | `await client.connect()`                                                               | URL parsing, handshake, authentication, pool warm-up                          | thrown/rejected connect                            |
| Pool lifecycle      | `executeCommand()` via any driver operation                                            | closed pool, pool saturation, dead connections                                | thrown/rejected operation                          |
| Session state       | `startTransaction()`, `commitTransaction()`, `abortTransaction()`, `withTransaction()` | invalid transaction state transitions                                         | exact session errors                               |
| Change streams      | `watch()`, `next()`, `for await`, `"change"` listeners                                 | lazy stream not started, cluster-scope surprises, server-side watch failures  | silent inactivity, error event, iterator rejection |
| Cross-layer helpers | `Model` / `Mongo` usage                                                                | client not wired, wrong default DB, helpers still pointing at a closed client | helper-specific errors or later pool failures      |

#### **1.2 Debugging rule of thumb**

Treat `MongoClient` debugging as a path trace:

```text picker
URL
  -> connect()
      -> ConnectionPool
          -> Connection / hello / auth
              -> executeCommand()
                  -> ClientSession injection (optional)
                      -> raw command result
```

The earlier the failure happens in that path, the less likely a higher-level helper can tell you anything useful. Startup problems belong to `connect()`. Runtime pool problems belong to awaited operations. Session-state problems belong to `ClientSession`. Helper-wiring problems belong to `Model` or `Mongo`.     

---

### **2. Exact Visible Error Messages**

A malformed connection string can also fail in `connect()` because the code calls `new URL(this.url)`, but that message comes from Node’s `URL` constructor rather than from RawMongo itself. The table below focuses on exact strings that are defined directly in the provided code. 

#### **2.1 Client / Pool / Transport Errors**

| Exact message                                        | Raised by                      | When it happens                                                             |
| ---------------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------- |
| `Client must be connected before running operations` | `MongoClient.executeCommand()` | An operation runs before `connect()` created a pool                         |
| `Pool is closed`                                     | `ConnectionPool.acquire()`     | Work is attempted after `close()` has closed the pool                       |
| `Connection pool wait queue timeout`                 | `ConnectionPool.acquire()`     | No idle connection becomes available within 5 seconds                       |
| `Handshake failed`                                   | `Connection.handshake()`       | The `hello` response is not truthy on `ok`                                  |
| `Connection destroyed`                               | `Connection.command()`         | A command is attempted on a destroyed connection                            |
| `Socket timeout`                                     | `Connection._onTimeout()`      | Socket timeout path fires                                                   |
| `Connection closed`                                  | `Connection.destroy()`         | Pending requests are rejected during teardown without a more specific error |
| `Protocol: invalid message length <n>`               | `Connection._drainIncoming()`  | Incoming framing is invalid or exceeds current max message size             |

These messages are produced by the `MongoClient` command path, the pool, and the connection layer. `executeCommand()` does not normalize them; it lets connection/pool failures propagate while always releasing the acquired connection in `finally`.   

#### **2.2 Authentication Errors**

| Exact message                                             | Raised by               | When it happens                                              |
| --------------------------------------------------------- | ----------------------- | ------------------------------------------------------------ |
| `Auth Step 1 Failed: <errmsg>`                            | `ScramSHA256.execute()` | `saslStart` replies with `ok === 0`                          |
| `Server nonce does not match client nonce (MITM attack?)` | `ScramSHA256.execute()` | SCRAM nonce validation fails                                 |
| `Auth Step 2 Failed: <errmsg>`                            | `ScramSHA256.execute()` | `saslContinue` replies with `ok === 0`                       |
| `Auth Finalize Failed: <errmsg>`                          | `ScramSHA256.execute()` | Final SCRAM continue fails                                   |
| `Auth Handshake failed to complete.`                      | `ScramSHA256.execute()` | Final SCRAM step does not finish with `done`                 |
| `Server signature verification failed`                    | `ScramSHA256.execute()` | Final server signature does not match the computed signature |

These strings come directly from the SCRAM implementation that `Connection.handshake()` invokes when credentials were supplied to the pool.   

#### **2.3 Session / Transaction Errors**

| Exact message                     | Raised by                                    | When it happens                                                           |
| --------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------- |
| `Transaction already in progress` | `ClientSession.startTransaction()`           | `startTransaction()` is called twice without ending the first transaction |
| `Session has ended`               | `ClientSession.startTransaction()`           | A transaction is started on an ended session                              |
| `No transaction in progress`      | `commitTransaction()` / `abortTransaction()` | Commit or abort is called without an active transaction                   |

`ClientSession` owns these checks; `MongoClient` only injects the session and transaction fields into outgoing commands when a session is passed in `options.session`.  

#### **2.4 Helper-Wiring Errors**

| Exact message                                                      | Raised by                | When it happens                                        |
| ------------------------------------------------------------------ | ------------------------ | ------------------------------------------------------ |
| `Database client not set. Call Model.setClient(client).`           | `Model._resolveClient()` | Model code runs before `Model.setClient(...)` happened |
| `Mongo: Client not connected. Call Mongo.setClient(client) first.` | `new Mongo(...)`         | Raw `Mongo` helper is used before client wiring        |
| `Mongo: Client not connected.`                                     | `Mongo.db(name)`         | `Mongo.db(...)` is used before client wiring           |

These are cross-layer wiring errors, not pool errors. They usually mean `connect()` was never called, or that the helper is being used outside the intended lifecycle.   

---

### **3. Troubleshooting Matrix**

The matrix below is built directly from the `MongoClient`, `ConnectionPool`, `ClientSession`, `ChangeStream`, `Model`, and `Mongo` implementations.      

| Symptom                                                            | Likely cause                                                                                 | How to confirm                                                                               | Fix                                                                                                          |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| First operation fails before any real work happens                 | `connect()` was never awaited                                                                | `client.s.pool` is still `null`                                                              | `await client.connect()` before any database/collection/model work                                           |
| Operations fail after shutdown with `Pool is closed`               | `close()` ran, but code kept using the same client or helpers wired to it                    | `client.s.pool.closed === true`                                                              | Stop using the closed client; create and wire a new one                                                      |
| `client.on("error")` did not tell you startup failed               | Startup failure rejected `connect()` directly instead of flowing through a pool relay        | Wrap `await client.connect()` in `try/catch` and compare behavior                            | Use `try/catch` for startup and awaited operations; treat events as secondary diagnostics                    |
| `connect()` fails during startup                                   | Handshake or SCRAM auth failed                                                               | Inspect the thrown error text (`Handshake failed`, `Auth Step ...`, etc.)                    | Verify target host/port, credentials, authSource, and TLS usage                                              |
| Transactions fail immediately                                      | Session state is invalid                                                                     | Inspect `session.inTransaction`, `session.hasEnded`, `session.txnNumber`                     | Start a fresh session, avoid nested `startTransaction()`, and commit/abort only inside an active transaction |
| `endSession()` seems silent                                        | That method is fire-and-forget and swallows errors                                           | `session.hasEnded` becomes `true` immediately                                                | Treat `endSession()` as local cleanup, not as a confirmed server acknowledgement                             |
| `Model` code says the database client is not set                   | Global model wiring never happened                                                           | `Model._client` is missing                                                                   | Connect the client first or call `Model.setClient(client)` explicitly                                        |
| `Mongo.collection(...)` says the client is not connected           | `Mongo.setClient(...)` never happened                                                        | `Mongo._client` is missing                                                                   | Connect the client first or wire `Mongo.setClient(client)` explicitly                                        |
| Everything defaults to the `test` database unexpectedly            | URL path was absent, or `db()` ran before `connect()` set `parsedUrl`                        | Check `client.s.parsedUrl?.pathname` and the call order                                      | Put the DB in the connection string, call `connect()` first, or pass an explicit DB name                     |
| `client.watch()` appears to do nothing                             | The change stream was created but never activated                                            | `stream.cursor` remains `null`                                                               | Attach a `"change"` listener or consume with `next()` / `for await...of`                                     |
| Cluster watch behaves too broadly or fails on permissions          | `client.watch()` is cluster-wide and runs against `admin.1` with `allChangesForCluster`      | Confirm you called `client.watch()`, not `db.watch()` or `collection.watch()`                | Use `db.watch()` / `collection.watch()` for narrower scope, or use an admin-capable account                  |
| Load spikes start timing out                                       | Pool is saturated and the wait queue hit its 5-second deadline                               | Inspect `client.s.pool.inUse.size` versus pool max, and the thrown error                     | Increase `maxPoolSize` deliberately or reduce concurrent in-flight work                                      |
| You expected a client `"close"` event from `await client.close()`  | `MongoClient` relays pool `"close"`, but the shown `ConnectionPool.close()` does not emit it | Compare the relay setup with `ConnectionPool.close()`                                        | Rely on `await client.close()`, not on a close event, as the shutdown signal                                 |
| Helpers still resolve after shutdown, but the next operation fails | `close()` does not unwind `Model` / `Mongo` global wiring                                    | `Mongo._client` / `Model._client` still point at the old client while `pool.closed === true` | Rewire a new client or avoid helper calls after shutdown                                                     |

> **Warning**
> A closed client can still look “wired” from the ORM/helper perspective. `connect()` sets `Model` and `Mongo` globals, but `close()` only closes the pool; it does not clear those globals. That means helper resolution can still succeed and fail only on the next command when the pool reports `Pool is closed`.   

---

### **4. Deep-Dive Failure Paths**

#### **4.1 Startup and `connect()` failures**

`connect()` performs all of the following in one method:

* URL parsing
* credential extraction
* auth source extraction
* pool construction
* pool warm-up
* global `Model` / `Mongo` wiring
* default DB selection
* `return this`

That means a failure in `connect()` can be:

* a bad URL
* a network/connect issue
* a `hello` handshake failure
* an auth failure
* a pool warm-up failure

Because `connect()` awaits `this.s.pool.connect()`, startup problems are normally caught at startup time rather than deferred until the first command.  

#### **4.2 Pool and command-path failures**

`executeCommand()` is the critical runtime bridge. It throws if no pool exists, acquires one connection, injects `$db`, optionally injects session/transaction state, delegates to `conn.command(...)`, then releases the connection in `finally`. This is why pool health directly affects every higher-level database operation. 

Two concrete operational states matter:

##### **State A — Not connected yet**

```js picker
const client = new MongoClient("mongodb://localhost:27017/app");
await client.db().command({ ping: 1 });
// -> throws "Client must be connected before running operations"
```

##### **State B — Previously connected, now closed**

```js picker
const client = await new MongoClient("mongodb://localhost:27017/app").connect();
await client.close();
await client.db().command({ ping: 1 });
// -> later fails through the closed pool path
```

In state B, the pool still exists on `client.s.pool`, but it has been marked closed by `ConnectionPool.close()`. That is why the observed error changes from “not connected” to “pool is closed.”  

#### **4.3 Session and transaction failures**

`ClientSession` is strict about local state transitions:

* `startTransaction()` rejects nested starts
* ended sessions cannot start a transaction
* commit/abort require an active transaction
* local transaction flags are cleared in `finally`
* `abortTransaction()` ignores abort errors as best effort
* `endSession()` is best-effort and does not await a confirmed server acknowledgement

This means a transaction can be “over” locally even if the server-side commit or abort path failed. That is not guesswork; it follows from the `finally` blocks in `commitTransaction()` and `abortTransaction()`. 

> **Note**
> `MongoClient` does not interpret `session.txnOptions` during command execution. The command bridge injects `lsid`, `txnNumber`, `autocommit`, and the first-command `startTransaction` flag only.  

#### **4.4 Change-stream failures and “nothing happened” bugs**

`ChangeStream` is lazy. Creating the stream object does not create the underlying cursor immediately.

It activates in either of these ways:

* the first `"change"` listener is added
* `next()`, `hasNext()`, or async iteration is used

That is why this code looks valid but does nothing:

```js picker
const stream = client.watch();
// no listener
// no next()
// no for await
```

By contrast, this activates the stream:

```js picker
const stream = client.watch();
stream.on("change", (change) => {
  console.log(change);
});
```

For `MongoClient` specifically, the stream is cluster-wide: `ChangeStream` sets `allChangesForCluster = true` and runs the aggregation cursor against `admin.1`. The source comment on `MongoClient.watch()` also says cluster watch requires admin privileges.  

#### **4.5 Cross-layer wiring surprises**

A successful `connect()` also performs global wiring:

* `Model.setClient(this)`
* `Mongo.setClient(this)`
* default DB assignment for both layers

That is convenient, but it creates two practical debugging rules:

1. the last successful connect can become the shared default client/database context
2. `close()` does not undo that wiring

Also, `Model.setClient(...)` bumps `Model._clientEpoch`, which invalidates cached collection handles. That behavior is intentional and matters when diagnosing “why did my model suddenly resolve a different collection handle?” after reconnecting or swapping clients.   

---

### **5. Safe Inspection Techniques**

#### **5.1 Public and normal-state checks**

These are normal things to inspect during debugging:

* `client.url`
* `client.options`
* `db.databaseName`
* `session.inTransaction`
* `session.txnNumber`
* `session.hasEnded`
* `stream.isClosed`
* `stream.resumeToken`

#### **5.2 Important internal machinery — not part of the stable API**

These are useful for diagnosis, but they are implementation details:

* `client.s.parsedUrl`
* `client.s.pool`
* `client.s.pool.closed`
* `client.s.pool.available.length`
* `client.s.pool.inUse.size`
* `stream.cursor`
* `Model._client`
* `Model._dbName`
* `Mongo._client`
* `Mongo._dbName`

> **Warning**
> Use these for debugging only. They are code-visible today, but they are not a stability promise of the public API.     

#### **5.3 Copy/paste debug snapshot**

```js picker
function debugClient(client) {
  return {
    hasParsedUrl: !!client?.s?.parsedUrl,
    urlDbPath: client?.s?.parsedUrl?.pathname ?? null,
    hasPool: !!client?.s?.pool,
    poolClosed: client?.s?.pool?.closed ?? null,
    idleConnections: client?.s?.pool?.available?.length ?? null,
    inUseConnections: client?.s?.pool?.inUse?.size ?? null,
  };
}

function debugSession(session) {
  return {
    inTransaction: session?.inTransaction ?? null,
    isStartingTransaction: session?.isStartingTransaction ?? null,
    txnNumber: session?.txnNumber ?? null,
    hasEnded: session?.hasEnded ?? null,
  };
}

function debugStream(stream) {
  return {
    isClosed: stream?.isClosed ?? null,
    hasCursor: !!stream?.cursor,
    resumeToken: stream?.resumeToken ?? null,
  };
}
```

This matches the state shapes exposed by the current implementation.    

---

### **6. Logging and Event Hooks That Actually Help**

#### **6.1 Prefer `try/catch` first**

Because many failures reject the awaited call directly, the most reliable logging pattern is still:

```js picker
try {
  const client = await new MongoClient("mongodb://localhost:27017/app").connect();
  // work
} catch (err) {
  console.error("[startup or command failure]", err);
}
```

#### **6.2 Then add event hooks where they are proven useful**

```js picker
const client = await new MongoClient("mongodb://localhost:27017/app").connect();

client.on("error", (err) => {
  console.error("[client error event]", err);
});

const stream = client.watch();

stream.on("change", (change) => {
  console.log("[change]", change);
});

stream.on("error", (err) => {
  console.error("[stream error event]", err);
});

stream.on("close", () => {
  console.log("[stream closed]");
});
```

This works best for change streams, because `ChangeStream` explicitly emits `"change"`, `"error"`, and `"close"` from its own lifecycle. For `MongoClient`, be more conservative: the relay exists, but the shown pool code does not forward every underlying connection failure as a pool event, and `ConnectionPool.close()` does not visibly emit `"close"` on the pool itself.   

---

### **7. Debug Recipes**

#### **7.1 Startup probe**

Use this when `connect()` fails and you need to separate “bad URL / bad auth / bad server” from later application logic.

```js picker
import { MongoClient } from "#rawmongo";

try {
  const client = await new MongoClient(
    "mongodb://user:pass@localhost:27017/app?authSource=admin"
  ).connect();

  console.log("connected", debugClient(client));
  await client.close();
} catch (err) {
  console.error("connect failed:", err);
}
```

If the failure happens here, it is in URL parsing, handshake, auth, or pool warm-up—not in your collections, models, or queries.   

#### **7.2 Pool saturation probe**

Use this when you suspect concurrency is outrunning pool capacity.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app?maxPoolSize=2"
).connect();

try {
  const ops = Array.from({ length: 20 }, () =>
    client.db().command({ ping: 1 })
  );

  await Promise.allSettled(ops);
  console.log(debugClient(client));
} finally {
  await client.close();
}
```

If the pool is saturated, the code path eventually reaches the 5-second wait queue timeout. 

#### **7.3 Session-state probe**

Use this when transaction behavior feels inconsistent.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();
const session = client.startSession();

try {
  console.log("before:", debugSession(session));

  session.startTransaction();
  console.log("after start:", debugSession(session));

  await session.abortTransaction();
  console.log("after abort:", debugSession(session));
} finally {
  session.endSession();
  await client.close();
}
```

This lets you see the local state transitions that `ClientSession` enforces directly. 

#### **7.4 Change-stream activation probe**

Use this when a stream object exists but appears idle.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();
const stream = client.watch();

console.log("before activation:", debugStream(stream));

stream.on("change", (change) => {
  console.log("change:", change);
});

console.log("after listener added:", debugStream(stream));
```

The key question is whether the stream has actually initialized its cursor yet. In this implementation, listener attachment is an activation event. 

---

### **8. Summary**

The most important debugging fact about `MongoClient` is that it is not just a connection shell. It is the root of:

* pool-backed runtime execution
* session injection
* cluster-wide watch setup
* shared `Model` / `Mongo` wiring

So the fastest way to debug it is to identify **which lifecycle boundary you are crossing**:

* startup (`connect()`)
* command execution (`executeCommand()`)
* session state (`ClientSession`)
* stream activation (`ChangeStream`)
* helper resolution (`Model` / `Mongo`)

Once you know that boundary, the implementation exposes a small, concrete set of exact error strings and internal state checks that make failures reproducible and diagnosable.      


