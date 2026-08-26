---
title: Failed Connect Semantics
description: CHAPTER 14 — Failed Connect Semantics, State Persistence, and Pool Tracking Audit
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/core-philosophy
category: Failed Connect
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Matters**

Most chapters above describe the intended role of `auth.js`: a small SCRAM-SHA-256 worker used during connection bootstrap. This chapter answers a different question:

**What state does RawMongo keep or leave behind when bootstrap succeeds, partially succeeds, or fails?**

That matters because the real auth path crosses several layers:

```text picker
MongoClient.connect()
  -> ConnectionPool.connect()
    -> ConnectionPool._createConnection()
      -> Connection.connect()
        -> Connection.handshake()
          -> hello
          -> ScramSHA256.execute()
```

Those steps live across `mongo_client.js`, `pool.js`, and `auth.js` (`mongo_client.js`:36-89; `pool.js`:54-121, 619-689; `auth.js`:22-117). The important source-truth detail is that some client and pool state is committed **before** `connect()` knows whether the full startup sequence will succeed.

---

### **2. What `MongoClient.connect()` Commits Before Success Is Known**

`MongoClient.connect()` mutates the client object in stages, not all at once.

#### **2.1 Mutation order**

The method does the following in order (`mongo_client.js`:36-89):

| Step                                                                     | Happens before `await this.s.pool.connect()`? | Effect                                                      |
| ------------------------------------------------------------------------ | --------------------------------------------: | ----------------------------------------------------------- |
| parse URL into `this.s.parsedUrl`                                        |                                           Yes | client now remembers the parsed URI                         |
| compute `host`, `port`, `username`, `password`, `authSource`, pool sizes |                                           Yes | connection settings are fixed for this call                 |
| assign `this.s.pool = new ConnectionPool(...)`                           |                                           Yes | client now has a pool object even before bootstrap succeeds |
| attach `pool.on("error")` and `pool.on("close")` forwarding              |                                           Yes | listeners are registered before warm-up begins              |
| `await this.s.pool.connect()`                                            |                                             — | this is the actual warm-up and auth boundary                |
| `Model.setClient(this)` / `Mongo.setClient(this)`                        |                        No, only after success | ORM globals are wired only after warm-up resolves           |
| set default db on `Model` / `Mongo`                                      |                        No, only after success | ORM db defaults are assigned only after warm-up resolves    |
| `return this`                                                            |                        No, only after success | successful `connect()` is chainable at the client level     |

#### **2.2 Immediate implication**

A rejected `client.connect()` does **not** mean “nothing changed.”

✅ Confirmed from code:

* `this.s.parsedUrl` has already been assigned
* `this.s.pool` has already been assigned
* pool listeners have already been attached

What has **not** happened yet on failure is the ORM/global wiring block at lines 74–87 of `mongo_client.js`.

> **Important**
> `MongoClient.connect()` does not contain a rollback block that clears `this.s.parsedUrl` or `this.s.pool` if `pool.connect()` rejects (`mongo_client.js`:59-89).

---

### **3. Successful Bootstrap State**

When startup succeeds, the code reaches a stable and mostly consistent state.

#### **3.1 Connection-level success**

At the socket level, `Connection.connect()` opens either a TCP or TLS socket, waits for the socket connect callback, runs `handshake()`, then sets `this.isReady = true` and resolves (`pool.js`:54-83).

`handshake()` itself runs:

1. `hello`
2. `response.ok` check
3. optional `_maxMessageSizeBytes` update from the server
4. `new ScramSHA256().execute(...)` if `this.options.auth` exists
5. returns the `hello` response (`pool.js`:89-121)

So a successful connection means:

| State                                                 | Where set                            | Meaning                                        |
| ----------------------------------------------------- | ------------------------------------ | ---------------------------------------------- |
| `conn.isReady = true`                                 | `Connection.connect()`               | socket completed bootstrap                     |
| auth, if configured, already ran                      | `Connection.handshake()`             | later commands use an authenticated connection |
| connection object returned from `_createConnection()` | `ConnectionPool._createConnection()` | pool warm-up/acquire can continue              |

#### **3.2 Client-level success**

Only after `await this.s.pool.connect()` resolves does `MongoClient.connect()` wire ORM globals:

```js picker
Model.setClient(this);
Mongo.setClient(this);
Model._dbName = defaultDb;
Mongo.setDbName(defaultDb);
```

(`mongo_client.js`:74-87)

That means successful client bootstrap produces all of the following:

| State                                               | Result |
| --------------------------------------------------- | ------ |
| `this.s.parsedUrl` set                              | yes    |
| `this.s.pool` set                                   | yes    |
| pool warm-up resolved                               | yes    |
| `Model._client` / `Mongo._client` wired via setters | yes    |
| default ORM db name set                             | yes    |
| `connect()` returns the client instance             | yes    |

---

### **4. Rejected `connect()` Does Not Fully Rewind Client State**

This is one of the most important runtime truths in the current code.

#### **4.1 Failure propagation path**

When `hello` or SCRAM auth fails inside a single `Connection`, the path is:

```text
Connection.handshake() throws
  -> Connection.connect() catch path runs destroy(err) and reject(err)
  -> ConnectionPool._createConnection() rejects
  -> ConnectionPool.connect() Promise.all(...) rejects
  -> MongoClient.connect() rejects before ORM wiring
```

This is directly visible in:

* `Connection.connect()` catch path calling `this.destroy(err); reject(err);` (`pool.js`:58-66)
* `ConnectionPool.connect()` awaiting `Promise.all(promises)` (`pool.js`:619-625)
* `MongoClient.connect()` awaiting `this.s.pool.connect()` before calling `Model.setClient(...)` (`mongo_client.js`:74-87)

#### **4.2 What remains true after failure**

After a rejected `client.connect()`:

| Question                                          | Current code answer |
| ------------------------------------------------- | ------------------- |
| Is `this.s.parsedUrl` still assigned?             | Yes                 |
| Is `this.s.pool` still assigned?                  | Yes                 |
| Are ORM globals wired automatically?              | No                  |
| Was `Model._dbName` set by this `connect()` call? | No                  |
| Was `Mongo._dbName` set by this `connect()` call? | No                  |

That means a failed client is **not** reset to the same state it had before `connect()` was called.

#### **4.3 Why ORM behavior differs from direct driver wrappers**

This split becomes clearer when you compare the downstream entry points.

`MongoClient.db()` simply returns a new `Db` wrapper based on the parsed URL path or `"test"` fallback (`mongo_client.js`:97-104). It does not require the ORM globals to be set.

By contrast:

* `Model._resolveClient()` throws `Database client not set. Call Model.setClient(client).` when no client has been wired (`model.js`:114-118)
* `new Mongo(name)` throws `Mongo: Client not connected. Call Mongo.setClient(client) first.` when no client is available through `Mongo._client` or `Model._client` (`mongo.js`:26-31)

So after a rejected `client.connect()`:

| Surface                                 | Current behavior                                        |
| --------------------------------------- | ------------------------------------------------------- |
| `client.db()`                           | still returns a `Db` wrapper                            |
| ORM static/global usage through `Model` | still fails because `Model.setClient(this)` did not run |
| ORM shell-style usage through `Mongo`   | still fails because `Mongo.setClient(this)` did not run |

> **Note**
> This is a clean code-truth distinction: the low-level driver wrapper object can still exist after failed bootstrap, while the ORM auto-wiring block remains unapplied.

#### **4.4 `executeCommand()` only checks for pool presence, not previous connect success**

`MongoClient.executeCommand(...)` guards only on:

```js picker
if (!this.s.pool) throw new Error("Client must be connected before running operations");
```

(`mongo_client.js`:128-129)

Because `this.s.pool` is assigned before `await this.s.pool.connect()`, a failed earlier `connect()` does not automatically guarantee that later command execution will hit that guard. The client object still has a pool instance reference.

That does **not** prove every later command will succeed. It does prove that “connect previously rejected” and “client has no pool object” are not equivalent states in the current implementation.

---

### **5. Pool Tracking Audit**

This is the most consequential state-consistency detail in the connection layer.

#### **5.1 The only tracked connection containers**

`ConnectionPool` tracks connections in exactly two containers:

| Container   | Purpose                                 |
| ----------- | --------------------------------------- |
| `available` | idle pooled connections                 |
| `inUse`     | actively checked-out pooled connections |

These are initialized in the constructor (`pool.js`:613-617).

The only places that add to those containers are:

* `this.inUse.add(conn)` in `acquire()` (`pool.js`:635, 643)
* `this.available.push(conn)` in `release()` (`pool.js`:663-667)

There is no other add path in `pool.js`.

#### **5.2 Warm-up path does not insert connections into pool bookkeeping**

`ConnectionPool.connect()` warms up the pool like this:

```js picker
const promises = [];
for (let i = 0; i < this.minPoolSize; i++) {
  promises.push(this._createConnection());
}
await Promise.all(promises);
```

(`pool.js`:619-625)

`_createConnection()` creates a `Connection`, attaches a `close` listener that removes it from `inUse` and `available` if present, then awaits `conn.connect()` and returns the `conn` object (`pool.js`:670-689).

What it does **not** do is insert that returned connection into either tracked container.

✅ Confirmed from current code:

* warm-up creates connections
* warm-up awaits them
* warm-up does **not** push them into `available`
* warm-up does **not** push them into `inUse`

#### **5.3 Practical consequence of the current warm-up code**

As written, `minPoolSize` warm-up does not populate the pool’s tracked idle list.

That leads to the following source-truth outcomes:

| Outcome                                                                            | Why it follows from the code                                                                                                    |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| first later `acquire()` may create another connection even after warm-up succeeded | `available.length` is still `0`, so `acquire()` falls through to `_createConnection()` when capacity allows (`pool.js`:631-645) |
| warm-up connections are outside normal `release()` flow                            | only acquired connections can later be released into `available`                                                                |
| warm-up connections are not in `inUse` either                                      | no insert happens during warm-up                                                                                                |
| warm-up close-listener cleanup is bookkeeping-light                                | its removal logic only affects `available` and `inUse`, and warm-up connections were never inserted there (`pool.js`:681-686)   |

> **Warning**
> This is not a documentation guess. It is the direct result of the current `connect()` and `_createConnection()` implementations.

#### **5.4 Shutdown consequence**

`ConnectionPool.close()` destroys only tracked connections:

```js picker
for (const conn of this.available) conn.destroy();
for (const conn of this.inUse) conn.destroy();
this.available = [];
this.inUse.clear();
```

(`pool.js`:692-698)

Because warm-up connections are not inserted into `available` or `inUse`, they are outside this normal shutdown loop unless some later code path has made them tracked by some other means.

That makes the current warm-up path and shutdown path inconsistent with one another.

---

### **6. Partial-Failure Semantics During Warm-Up**

The startup failure path becomes more interesting when `minPoolSize` is greater than `1`.

#### **6.1 What `Promise.all(...)` means here**

`ConnectionPool.connect()` uses `await Promise.all(promises)` over multiple `_createConnection()` calls (`pool.js`:619-625).

That means:

* one failed connection setup rejects the whole warm-up promise
* other connection-creation promises may already have succeeded or may still be in flight
* there is no cleanup block in `ConnectionPool.connect()` that iterates previously opened warm-up connections and destroys them after one sibling fails

#### **6.2 Combined effect with the tracking model**

When you combine:

* `Promise.all(...)` warm-up
* no warm-up insertion into `available` / `inUse`
* `MongoClient.connect()` assigning `this.s.pool` before awaiting warm-up
* `MongoClient.connect()` having no cleanup `catch`/`finally` around `await this.s.pool.connect()`

you get this confirmed state model:

| Situation                                    | Current code consequence                                         |
| -------------------------------------------- | ---------------------------------------------------------------- |
| one warm-up connection fails                 | `client.connect()` rejects                                       |
| another warm-up connection already succeeded | it may remain outside pool bookkeeping                           |
| client later calls `close()`                 | `close()` only targets tracked `available` / `inUse` connections |
| ORM globals                                  | not wired, because success block never ran                       |

This is one of the most important behavior audits in the current RawMongo connection stack.

---

### **7. Event Propagation Audit**

There is another boundary mismatch in the current startup code.

#### **7.1 What `MongoClient.connect()` expects**

Before awaiting warm-up, the client attaches:

```js picker
this.s.pool.on("error", (err) => this.emit("error", err));
this.s.pool.on("close", () => this.emit("close"));
```

(`mongo_client.js`:70-72)

This strongly suggests that the client expects the pool to emit `"error"` and `"close"`.

#### **7.2 What `ConnectionPool` actually emits**

In the current `pool.js`, `ConnectionPool` itself does not emit `"error"` or `"close"` anywhere.

The only visible emits in that file are inside `Connection`:

* `this.emit('error', err)` in `_onError()` (`pool.js`:554-557)
* `this.emit('close')` in `destroy()` (`pool.js`:567-590)

`ConnectionPool._createConnection()` listens only for each connection’s `"close"` event so it can remove that connection from bookkeeping (`pool.js`:681-686). It does not re-emit those events from the pool.

#### **7.3 Practical consequence**

✅ Confirmed from current code:

* bootstrap failures surface primarily as rejected promises
* `MongoClient`’s pool-level `"error"` / `"close"` forwarding does not currently have matching emits from `ConnectionPool`
* connection-level close/error activity is not automatically re-broadcast as pool-level events

So the code path for startup failure visibility is promise rejection first, not pool event emission.

---

### **8. Shutdown and Recovery Semantics**

#### **8.1 What `client.close()` really does**

`MongoClient.close()` is short:

```js picker
if (this.s.pool) {
  await this.s.pool.close();
}
```

(`mongo_client.js`:115-119)

So close behavior depends entirely on what the pool tracks.

#### **8.2 Safe interpretation of current recovery behavior**

The code supports these narrow conclusions:

| Recovery question                                                                     | Safe answer from source                                               |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Does failed `connect()` automatically reset the client object?                        | No                                                                    |
| Does failed `connect()` automatically clear `this.s.pool`?                            | No                                                                    |
| Does failed `connect()` automatically wire ORM globals?                               | No                                                                    |
| Does `client.close()` close every connection the pool has ever opened during warm-up? | Not if that connection was never inserted into `available` or `inUse` |
| Are pool `"error"` / `"close"` events a reliable recovery signal today?               | Not from current `ConnectionPool` code                                |

#### **8.3 Most conservative operational reading**

The safest source-grounded operational reading is:

> After a rejected `client.connect()`, treat the client as partially initialized rather than fully rolled back.

That statement is directly supported by the presence of retained `parsedUrl` and `pool` state, the missing ORM/global wiring, and the current pool bookkeeping model.

---

### **9. What Maintainers Should Patch First**

This chapter is documentation, not a patch set, but the code makes a repair order fairly obvious.

#### **9.1 Highest-value fixes**

| Fix area                                                                                               | Why it matters most                                                                     |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| insert warm-up connections into `available` during `ConnectionPool.connect()` or `_createConnection()` | makes `minPoolSize` mean “tracked idle capacity” rather than “untracked opened sockets” |
| close partially opened warm-up connections on `Promise.all(...)` failure                               | aligns failure semantics with pool ownership expectations                               |
| re-emit connection `"error"` / `"close"` from `ConnectionPool` if client-level forwarding is intended  | makes `MongoClient`’s current listener forwarding meaningful                            |
| clear or replace `this.s.pool` on failed `MongoClient.connect()` if full rollback is desired           | makes client state easier to reason about after bootstrap failure                       |

#### **9.2 Regression checks for those fixes**

After touching this area, the most important checks are:

| Check                                                                                                 | Why                                  |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------ |
| after successful warm-up, tracked idle connections actually exist                                     | validates `minPoolSize` semantics    |
| after failed warm-up, already-open connections are destroyed                                          | validates cleanup                    |
| after failed `client.connect()`, client state is either intentionally retained or intentionally reset | validates state model                |
| `client.close()` reaches every pool-owned connection                                                  | validates shutdown consistency       |
| pool event forwarding either works or is removed                                                      | validates observability expectations |

---

### **10. Summary**

This chapter surfaces four source-truth behaviors that matter a lot in production reasoning:

1. `MongoClient.connect()` assigns `parsedUrl` and `pool` **before** startup success is known (`mongo_client.js`:40-74).
2. A rejected `connect()` leaves the client **partially initialized**, not fully rolled back (`mongo_client.js`:59-89).
3. `ConnectionPool.connect()` currently warms connections with `Promise.all(...)` but does **not** insert those warm-up connections into `available` or `inUse`, so pool tracking and shutdown semantics do not fully line up (`pool.js`:613-625, 670-698).
4. `MongoClient` forwards pool `"error"` and `"close"` listeners, but `ConnectionPool` does not currently emit those events, so bootstrap failure visibility is mainly promise-driven, not pool-event-driven (`mongo_client.js`:70-72; `pool.js`:554-590, 597-698).

Those are not abstract design opinions. They are concrete behaviors proven by the current code and are essential context for anyone maintaining RawMongo’s auth/bootstrap path.