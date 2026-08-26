---
title: Performance
description: CHAPTER 5 — Performance, Lifecycle Ownership, Compatibility, and Safety
section: rawmongo-session
docPath: rawmongo/session
category: Performance
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why this chapter matters**

`ClientSession` is lightweight in source size, but it sits on top of several driver behaviors that strongly affect real-world correctness and throughput:

* connection-pool acquisition and release,
* command mutation in `MongoClient.executeCommand(...)`,
* lazy cursor deserialization,
* best-effort cleanup semantics,
* and runtime assumptions inherited from the Node-only driver stack.

This chapter explains the module as an **operational component**, not just an API surface.

> **Warning**
> `ClientSession` follows a **local-first state model**. Several operations update local session state **before** or **regardless of** server acknowledgement. That keeps the implementation simple and fast, but it also means local state can diverge from server state after failures.

---

### **2. Performance characteristics**

#### **2.1 Cost profile by operation**

| Operation                                    |              Network I/O | Main local work                                                                                                               | Practical cost profile               |
| -------------------------------------------- | -----------------------: | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `client.startSession()`                      |                       No | allocate object, store options, generate `BSON.UUID` wrapper                                                                  | very low                             |
| `session.startTransaction()`                 |                       No | set flags, increment `txnNumber`, store `txnOptions`                                                                          | very low                             |
| session-bound `db.command(..., { session })` |                      Yes | pool acquire, clone command, inject `$db`, optionally inject session / transaction fields, await response, release connection | normal request/response cost         |
| `commitTransaction()`                        |                      Yes | dispatch command, then clear local flags in `finally`                                                                         | one extra round-trip                 |
| `abortTransaction()`                         |                      Yes | dispatch command, ignore abort error, clear local flags in `finally`                                                          | one extra round-trip                 |
| `session.withTransaction(fn)`                |      Depends on callback | wrapper around start / commit / abort                                                                                         | convenience cost only                |
| `session.endSession()`                       | Yes, but fire-and-forget | set `hasEnded = true`, dispatch `endSessions`, swallow failure                                                                | low local cost, non-blocking cleanup |
| cursor-backed read with `{ session }`        |                      Yes | initialize cursor, fetch batches, lazily deserialize documents during iteration                                               | efficient for streaming              |
| `toArray()` on cursor-backed read            |                      Yes | iterate entire cursor and accumulate all docs in memory                                                                       | potentially high memory cost         |

#### **2.2 What is cheap vs what is expensive**

##### **Cheap**

These operations are entirely local:

```js picker
const session = client.startSession();
session.startTransaction();
session.advanceClusterTime(value);
session.advanceOperationTime(value);
```

They do not talk to MongoDB on their own.

##### **Expensive**

These operations cross the network:

```js picker
await db.command({ ping: 1 }, { session });
await session.commitTransaction();
await session.abortTransaction();
```

The performance bottleneck is not the `ClientSession` object itself. It is the surrounding driver path:

1. acquire a pool connection,
2. build the final command,
3. send it over the socket,
4. wait for a response,
5. release the connection.

#### **2.3 Session commands are not connection-owned**

`MongoClient.executeCommand(...)` acquires a connection from the pool for **each command** and releases it in `finally`. No connection pinning logic appears in `session.js`, `mongo_client.js`, or `pool.js`.

##### **What that means**

* the session object does **not** reserve a socket,
* the session object does **not** reserve a pool slot,
* commit / abort do not use a dedicated connection,
* sequential commands in the same session may use different pooled connections.

> **Note**
> The pool itself uses an **available-stack LIFO strategy** (`pop()` on acquire, `push()` on release), so recently used connections are favored when they are idle.

#### **2.4 Pool saturation affects session workloads directly**

The pool is created by `MongoClient.connect()` and is bounded by `minPoolSize` / `maxPoolSize`. When all connections are in use:

* `acquire()` waits,
* checks every 10ms for an available connection,
* and times out after 5 seconds with:

```text picker
Connection pool wait queue timeout
```

##### **Operational consequence**

Long-lived transactions, unclosed change streams, or very slow commands can cause pool pressure that affects unrelated session-bound work.

#### **2.5 Cursor paths are the most performance-aware session integration**

Cursor-based reads (`find`, `aggregate`, and change-stream-backed cursors) enable `lazyDocuments: true` during `_initialize()` and `_getMore()`.

That has three concrete benefits:

| Behavior                                                              | Why it helps                                                    |
| --------------------------------------------------------------------- | --------------------------------------------------------------- |
| documents can remain as raw BSON buffers / iovec views until consumed | avoids eager parsing of entire batches                          |
| `next()` deserializes only the document being read                    | spreads CPU cost across iteration                               |
| consumed batches are cleared once exhausted                           | reduces long-lived array retention and helps garbage collection |

The cursor implementation also uses a reusable BSON slab for smaller coalesced iovec reads, which reduces repeated allocations when documents straddle buffer boundaries.

#### **2.6 `toArray()` is convenient but memory-heavy**

`AbstractCursor.toArray()` iterates the full cursor and pushes every result into a JavaScript array.

That is correct and straightforward, but it means:

* memory grows with result size,
* all lazy parsing cost is eventually paid,
* and your process retains the entire materialized result until the array becomes collectible.

For large reads, `for await...of` is the lower-pressure path.

#### **2.7 Change streams have two different cost profiles**

`ChangeStream` supports both:

1. **pull mode** — `await stream.next()` or `for await...of`
2. **push mode** — `stream.on('change', handler)`

The push mode has a special behavior: adding a `change` listener auto-starts the internal stream loop.

##### **Operational consequence**

A single `stream.on('change', ...)` call can create a long-lived background cursor and event loop without any extra `start()` call.

That is useful, but it means idle-looking code may still hold resources until `stream.close()` is called.

---

### **3. The module’s local-first operational model**

This is the most important runtime property of `ClientSession`.

#### **3.1 State transitions that happen before or regardless of acknowledgement**

| Operation                    | Local state change timing                                            | Server acknowledgement required before local state changes? |
| ---------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------- |
| `startTransaction()`         | immediate                                                            | No                                                          |
| first in-transaction command | `isStartingTransaction` is cleared before awaiting command result    | No                                                          |
| `commitTransaction()`        | clears `inTransaction` and `isStartingTransaction` in `finally`      | No                                                          |
| `abortTransaction()`         | clears `inTransaction` and `isStartingTransaction` in `finally`      | No                                                          |
| `endSession()`               | sets `hasEnded = true` before fire-and-forget `endSessions` dispatch | No                                                          |

#### **3.2 Why this matters**

This design is simple and fast, but it has real consequences.

##### **First-command flag is consumed early**

The first transactional command uses:

```js picker
finalCommand.startTransaction = true;
session.isStartingTransaction = false;
```

before awaiting the command result.

If that first command fails at the network or protocol level, the session still locally believes:

* the transaction is active, and
* the “first command” flag has already been consumed.

##### **Commit local state is cleared even on commit failure**

`commitTransaction()` always resets local transaction flags in `finally`, even if the commit command throws.

##### **Abort is best-effort**

`abortTransaction()` ignores errors from the abort command itself and still clears local transaction flags.

##### **End session is best-effort**

`endSession()` marks the session ended immediately and hides any failure to send `endSessions`.

> **Warning**
> This module prefers **local cleanup determinism** over acknowledgement-based state convergence. That is a valid design choice, but callers should not treat local flags as proof that the server observed the same transition.

---

### **4. Optimization guidance**

#### **4.1 Recommended patterns**

| Goal                      | Recommended pattern                                                          | Why                                             |
| ------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------- |
| minimal session overhead  | create one session per unit of work                                          | session creation itself is cheap                |
| session-safe writes       | use `db.command(...)` or `collection.execute(...)`                           | these preserve `options.session`                |
| large reads               | use cursor iteration, not `toArray()`                                        | lower memory pressure                           |
| predictable throughput    | set `batchSize(...)` on cursor workloads                                     | controls fetch granularity                      |
| avoid pool starvation     | keep transactions short                                                      | commands acquire pool connections one at a time |
| avoid silent session loss | avoid convenience helpers that flatten or drop execution options             | many write helpers are not session-safe         |
| low-noise cleanup         | settle transaction, close cursor/stream, then end session, then close client | matches actual ownership model                  |
| long-lived reactive feeds | close change streams explicitly                                              | event mode auto-starts and remains active       |

#### **4.2 Good high-volume read pattern**

```js picker
const session = client.startSession();
const cursor = db
  .collection("events")
  .find({ type: "audit" }, { session })
  .batchSize(500)
  .sort({ _id: 1 });

try {
  for await (const doc of cursor) {
    // Process incrementally.
    await handleEvent(doc);
  }
} finally {
  await cursor.close();
  session.endSession();
}
```

##### **Why this pattern is efficient**

* session forwarding is preserved,
* cursor batches are lazily deserialized,
* only one document is materialized at a time in the loop,
* and cleanup is explicit.

#### **4.3 Good transaction pattern for this codebase**

```js picker
const session = client.startSession();

try {
  session.startTransaction();

  await db.command(
    {
      insert: "orders",
      documents: [{ number: "A-1001" }],
      ordered: true
    },
    { session }
  );

  await db.command(
    {
      update: "inventory",
      updates: [
        {
          q: { sku: "X-1" },
          u: { $inc: { reserved: 1 } },
          upsert: false,
          multi: false
        }
      ],
      ordered: true
    },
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

##### **Why this pattern is the safest fit**

It stays on the code paths that actually preserve `options.session`, and it keeps the transaction scope narrow.

---

### **5. Resource ownership and lifecycle**

#### **5.1 Ownership matrix**

| Resource               | Created by                                          | Closed / released by                                            | Best-effort?                                                                            | Important note                                   |
| ---------------------- | --------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `ClientSession` object | `client.startSession()` or `new ClientSession(...)` | caller via `endSession()` plus GC                               | `endSession()` is best-effort on server side                                            | session does not own a socket                    |
| transaction state      | `startTransaction()`                                | `commitTransaction()` / `abortTransaction()`                    | local cleanup is deterministic; server acknowledgement is not guaranteed by local flags | state is stored on the session object            |
| pooled connection      | `ConnectionPool.acquire()` / `_createConnection()`  | `MongoClient.executeCommand()` `finally` block or pool shutdown | release is deterministic; close destroys sockets                                        | not session-owned                                |
| cursor server state    | cursor initialization                               | cursor exhaustion or `cursor.close()`                           | `killCursors` errors are ignored                                                        | cursor close is independent of session teardown  |
| change stream          | `watch(...)`                                        | `changeStream.close()`                                          | close is explicit                                                                       | adding a `change` listener auto-starts streaming |
| client pool            | `client.connect()`                                  | `client.close()`                                                | close destroys available and in-use connections                                         | affects all sessions and cursors                 |

#### **5.2 What `ClientSession` does *not* own**

`ClientSession` does **not** automatically:

* close cursors,
* close change streams,
* abort open transactions when ending the session,
* close the `MongoClient`,
* reserve or pin a connection,
* or wait for session-end acknowledgement.

#### **5.3 Recommended shutdown order**

The safest general order is:

1. finish or close any cursor / change stream using the session,
2. commit or abort the transaction if one is active,
3. call `session.endSession()`,
4. close the client last.

#### **5.4 The `endSession()` / `client.close()` race**

This is an important operational detail.

`endSession()` does this:

* sets `hasEnded = true`,
* starts an async `endSessions` command,
* returns immediately,
* ignores any resulting error.

So this pattern is valid but **not acknowledgement-strict**:

```js picker
session.endSession();
await client.close();
```

If `client.close()` destroys the pool before the queued `endSessions` command completes, the server-side end-session command can fail silently.

> **Warning**
> The current API does **not** provide an awaitable session close. You can order cleanup sensibly, but you cannot force a confirmed `endSessions` acknowledgement through `ClientSession` itself.

#### **5.5 Do not end a session while its cursor or stream is still active**

Because `hasEnded` is only checked by `startTransaction()`, ending a session does not automatically stop:

* cursor `getMore`,
* change-stream iteration,
* or other code paths already carrying the session object.

That means this is a bad pattern:

```js picker
const session = client.startSession();
const stream = db.collection("orders").watch([], { session });

session.endSession(); // too early
```

The local session is marked ended, but the open stream still exists and may continue to use the session object until another layer fails or the stream is closed.

---

### **6. Runtime compatibility and assumptions**

#### **6.1 Confirmed runtime assumptions**

| Topic                               | Status                           | What the source proves                                                              |
| ----------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------- |
| Node.js runtime                     | ✅ Confirmed                      | the driver stack imports `node:events`, `node:net`, `node:tls`, and `node:crypto`   |
| ESM module system                   | ✅ Confirmed                      | files use `import` / `export` syntax                                                |
| BSON dependency                     | ✅ Confirmed                      | `session.js`, `mongo_client.js`, `cursor.js`, and package exports depend on `#bson` |
| session factory path                | ✅ Confirmed                      | `MongoClient.startSession()` returns `new ClientSession(this, options)`             |
| package-root `ClientSession` export | ✅ Confirmed absent               | `src/rawmongo/index.js` does not re-export `ClientSession`                          |
| session events                      | ✅ Confirmed absent               | `ClientSession` is not an `EventEmitter`                                            |
| auto causal-consistency propagation | ✅ Confirmed absent               | cluster / operation times are stored locally only                                   |
| connection pinning                  | ✅ Confirmed absent in shown code | each command acquires and releases a pool connection independently                  |

#### **6.2 Connection-string and transport assumptions**

| Topic                                | Status                           | What the source proves                                                               |
| ------------------------------------ | -------------------------------- | ------------------------------------------------------------------------------------ |
| single host / single port extraction | ✅ Confirmed                      | `MongoClient.connect()` reads one `hostname` and one `port` from `new URL(this.url)` |
| query-based pool sizing              | ✅ Confirmed                      | `minPoolSize` / `maxPoolSize` can come from URL query params or client options       |
| TLS enablement                       | ✅ Confirmed                      | pool `tls` becomes truthy when `options.tls` is set or protocol is `mongodb+srv:`    |
| SCRAM-SHA-256 auth                   | ✅ Confirmed                      | auth implementation shown is `ScramSHA256` only                                      |
| DNS SRV seedlist resolution          | ✅ Confirmed absent in shown code | no SRV lookup logic is present; `mongodb+srv:` is only used as a TLS signal here     |

#### **6.3 Session metadata compatibility caveats**

##### **Nested `lsid` shape**

`ClientSession` stores:

```js picker
this.id = { id: new BSON.UUID() };
```

and `MongoClient.executeCommand()` later injects:

```js picker
finalCommand.lsid = { id: session.id };
```

So the emitted structure is more deeply nested than a plain `{ lsid: { id: UUID } }`.

| Topic                                     | Status                | Meaning                                                  |
| ----------------------------------------- | --------------------- | -------------------------------------------------------- |
| emitted nested `lsid` structure           | ✅ Confirmed           | this is what the current code builds                     |
| server-side acceptance across deployments | ⚠️ Needs verification | the source alone does not prove wire-level compatibility |

##### **Transaction option handling**

`startTransaction(options)` stores `txnOptions`, but no adjacent code shown automatically applies those options to commands.

| Topic                            | Status                           | Meaning                                         |
| -------------------------------- | -------------------------------- | ----------------------------------------------- |
| `txnOptions` storage             | ✅ Confirmed                      | session retains the object                      |
| automatic wire-level application | ✅ Confirmed absent in shown code | do not assume command shaping from `txnOptions` |

##### **Time helper expectations**

`advanceClusterTime(...)` and `advanceOperationTime(...)` rely on `greaterThan(...)` comparisons for meaningful ordering.

| Topic           | Status             | Meaning                                                              |
| --------------- | ------------------ | -------------------------------------------------------------------- |
| type validation | ✅ Confirmed absent | callers are responsible for passing compatible timestamp-like values |

---

### **7. Security and safety notes**

#### **7.1 Avoid logging raw connection URLs**

`MongoClient` stores the original URL on `client.url`, then parses username and password directly from it during `connect()`.

##### **Operational guidance**

Do not log raw connection strings in application logs, especially when credentials are embedded in the URI.

#### **7.2 Be careful what you store in session option bags**

Both:

* `session.options`
* `session.txnOptions`

are stored **by reference**.

That means:

* large objects stay reachable through the session,
* secrets remain attached to the session object,
* later external mutation changes what the session sees.

##### **Safer pattern**

```js picker
const session = client.startSession({ traceId: "req-42" });
session.startTransaction({ label: "checkout" });
```

##### **Riskier pattern**

```js picker
const session = client.startSession({
  password: process.env.DB_PASSWORD,
  hugePayload: someLargeObject
});
```

#### **7.3 Cleanup APIs are intentionally forgiving**

Three important cleanup surfaces hide failures:

| API                  | Failure behavior                           |
| -------------------- | ------------------------------------------ |
| `abortTransaction()` | catches and ignores abort-command errors   |
| `endSession()`       | catches and ignores `endSessions` failures |
| `cursor.close()`     | catches and ignores `killCursors` failures |

That reduces cleanup noise, but it also means:

* logs may show fewer symptoms than actually occurred,
* local teardown may look successful when server-side cleanup failed,
* and external telemetry is valuable in production.

#### **7.4 Do not confuse driver sessions with the package’s application session system**

The package root exports a separate session subsystem:

* `session`
* `SessionManager`
* `MemoryStore`
* `NativeStore`
* `MongoStore`

Those are **not** `ClientSession`.

> **Warning**
> Importing the wrong “session” concept is an easy integration mistake. For MongoDB driver sessions, use `client.startSession()`.

#### **7.5 Treat local state as advisory after failures**

These cases are especially important:

* first transactional command can consume `isStartingTransaction` before the round-trip succeeds,
* commit failure still clears local transaction flags,
* abort suppresses its own cleanup failure,
* ending a session does not prove server acknowledgement.

That does not make the module unusable. It means your application should treat local flags as **driver-local state**, not as a durable audit record of server-observed transitions.

---

### **8. Operational checklist**

| Check                                                                 | Why it matters                                             |
| --------------------------------------------------------------------- | ---------------------------------------------------------- |
| connect the client before session-bound work                          | `executeCommand()` requires an initialized pool            |
| use `client.startSession()` instead of package-root “session” exports | prevents importing the wrong subsystem                     |
| keep transactions narrow                                              | reduces pool pressure and long-lived local state           |
| use session-safe execution paths                                      | many convenience helpers do not preserve `options.session` |
| stream large reads                                                    | `toArray()` materializes everything                        |
| close change streams and cursors explicitly                           | neither is owned by the session                            |
| settle transaction before ending the session                          | `endSession()` does not auto-abort                         |
| close the client last                                                 | pool shutdown affects all outstanding work                 |
| do not rely on `endSession()` for confirmed acknowledgement           | it is fire-and-forget                                      |

---

### **9. Summary**

`ClientSession` is lightweight, but it is not “free” in the operational sense. Its real behavior depends on:

* pool acquisition and release,
* command mutation in `MongoClient.executeCommand(...)`,
* cursor deserialization strategy,
* and a deliberately forgiving cleanup model.

The most important production takeaway is this:

> **`ClientSession` is a local coordination object, not a fully self-validating transactional runtime.**

It is fast to create, cheap to mutate, and simple to reason about when everything succeeds. Under failure, however, it favors local cleanup and forward progress over acknowledgement-strict state tracking. That is the correct lens to use when deciding how to structure transactions, shutdown ordering, logging, and session-aware integration paths in RawMongo.



