---
title: FAQ 
description: CHAPTER 8 — FAQ and Source-Backed Clarifications
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: FAQ 
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter answers the questions that usually come up after the API reference, recipes, and troubleshooting sections. Every answer below is derived strictly from the provided source code for `mongo_client.js` and its directly relevant integration points.

### **1. Is `MongoClient` the default export of RawMongo?**

Yes.

`index.js` exports `MongoClient` as a named export and also re-imports it as the module’s default export. That means both of these forms are code-backed:

```js picker
import MongoClient from "#rawmongo";
```

```js picker
import { MongoClient } from "#rawmongo";
```

*Source: `index.js` 17–20, 68–71.*

---

### **2. Do I have to call `await client.connect()` before I can use the client?**

For **real operations**, yes.

`client.db()` can be called before `connect()`, because it only returns a `Db` wrapper. But the actual command bridge, `executeCommand()`, throws `"Client must be connected before running operations"` when no pool exists. Since `Db.command()` and `Collection.execute()` both route into that bridge, real database work requires a connected client.

Also, the higher-level `Model` and `Mongo` helpers are auto-wired during `connect()`. Without that wiring, `Model` and `Mongo` can throw their own “client not connected” errors.

*Source: `mongo_client.js` 79–89, 97–103, 128–129; `db.js` 121–125; `collection.js` 33–35; `model.js` 114–117; `mongo.js` 28–31, 77–80.*

---

### **3. What database does `client.db()` use when I omit the name?**

It uses the database name from the connection-string path **if `connect()` has already parsed the URL**. Otherwise it falls back to `"test"`.

The logic is explicit:

* if `dbName` is passed, use it,
* else if `this.s.parsedUrl.pathname.length > 1`, use that path without the leading slash,
* else use `"test"`.

That means this difference is real:

```js picker
const client = new MongoClient("mongodb://localhost:27017/app");

client.db();          // "test" fallback before connect()
await client.connect();
client.db();          // "app" after connect()
```

*Source: `mongo_client.js` 40–41, 83–87, 97–103.*

---

### **4. Does `connect()` change global ORM state, or only this client instance?**

It changes **both**.

`connect()` creates the pool for this client instance, but it also rewires shared ORM/runtime globals:

* `Model.setClient(this)`
* `Mongo.setClient(this)`
* `Model._dbName = defaultDb`
* `Mongo.setDbName(defaultDb)`

That means a successful connection becomes the default client/database context for RawMongo’s `Model` and `Mongo` helpers.

`Model.setClient()` also bumps `Model._clientEpoch`, and `Model._collection()` uses that epoch to invalidate cached collection handles. So this is a real cross-layer state change, not just a convenience alias.

*Source: `mongo_client.js` 74–89; `model.js` 51–55, 126–154; `mongo.js` 45–50.*

> **Warning**
> In multi-client processes, this shared wiring means “last connected default client” behavior is possible if application code relies on `Model` or `Mongo` globals instead of explicit client references.

---

### **5. Is `connect()` idempotent?**

The code does **not** implement an idempotence guard.

Each call to `connect()` reparses the URL, builds a new `ConnectionPool`, assigns it to `this.s.pool`, attaches listeners, awaits `pool.connect()`, and rewires `Model` and `Mongo`. There is no visible `if (alreadyConnected)` check, and no automatic close of a previous pool inside `connect()` itself.

Treat `connect()` as a **startup operation**, not as a cheap no-op you can call repeatedly.

*Source: `mongo_client.js` 36–89.*

---

### **6. What exactly does `client.close()` close?**

`client.close()` only closes the current pool.

The method does nothing except:

```js picker
if (this.s.pool) {
  await this.s.pool.close();
}
```

And `ConnectionPool.close()` marks the pool closed, destroys every tracked available and in-use connection, clears the idle array, and clears the in-use set.

It does **not** automatically:

* end sessions,
* close change streams,
* clear `this.s.pool`,
* unwind `Model` / `Mongo` global wiring.

Those are separate lifecycle concerns.

*Source: `mongo_client.js` 115–118; `pool.js` 692–698; `session.js` 100–109; `change_stream.js` 131–135.*

---

### **7. Should I expect `await client.close()` to emit a client `"close"` event?**

Not reliably from the shown code.

`MongoClient.connect()` does register:

```js picker
this.s.pool.on("close", () => this.emit("close"));
```

But the shown `ConnectionPool.close()` implementation destroys connections and clears internal collections without calling `this.emit("close")`.

So the relay wiring exists, but the pool close path shown here does not visibly trigger that event.

*Source: `mongo_client.js` 70–72; `pool.js` 692–698.*

> **Note**
> Use `await client.close()` itself as the shutdown signal. Do not rely on a client `"close"` event unless you have separately verified a pool event emission path.

---

### **8. Can I create a session before connecting the client?**

Yes, but it is only a local wrapper at that point.

`startSession()` always returns `new ClientSession(this, options)` and does not check whether a pool already exists. The session object initializes local flags such as `inTransaction`, `txnNumber`, `isStartingTransaction`, and `hasEnded`.

However, the first actual command path still depends on `executeCommand()`, which throws if no pool exists. So a session can be created before `connect()`, but it is not operationally useful until the client is connected.

*Source: `mongo_client.js` 111–112, 128–129; `session.js` 16–33.*

---

### **9. How are transaction fields actually attached to commands?**

They are attached in two steps.

First, `ClientSession.startTransaction()` updates local session state:

* `inTransaction = true`
* `isStartingTransaction = true`
* `txnNumber++`

Then `MongoClient.executeCommand()` checks `options.session` and injects:

* `lsid`
* `txnNumber` as `new BSON.Long(session.txnNumber)` when in a transaction
* `autocommit = false`
* `startTransaction = true` on the first transactional command only

After that first command, `isStartingTransaction` is reset to `false`.

`commitTransaction()` and `abortTransaction()` are implemented as commands against `"admin"` via `client.executeCommand(...)`. `abortTransaction()` explicitly ignores errors during abort as best effort.

*Source: `session.js` 39–50, 53–79, 86–109; `mongo_client.js` 137–155.*

---

### **10. Is `client.watch()` database-scoped or cluster-scoped?**

It is **cluster-scoped**.

`mongo_client.js` explicitly describes `watch()` as watching changes across the entire cluster and says it requires admin privileges. The `ChangeStream` implementation confirms that behavior: when the parent is a `MongoClient`, it sets `allChangesForCluster = true` and builds the aggregation cursor against `'admin.1'`.

If you want a narrower scope, use `db.watch(...)` or `collection.watch(...)` instead.

*Source: `mongo_client.js` 164–169; `change_stream.js` 77–85; `db.js` 233–237; `collection.js` 83–85.*

---

### **11. How does change stream activation and resuming work?**

Two important behaviors are confirmed in the code.

First, the stream stores its initial resume token from:

```js picker
options.resumeAfter || options.startAfter || null
```

Second, the stream is **lazy**:

* adding a `"change"` listener triggers `_initCursor()` and then `_streamEvents()`,
* calling `next()`, `hasNext()`, or using async iteration also triggers lazy cursor initialization.

As changes arrive, `next()` updates `this.resumeToken = change._id` when `_id` exists. `close()` sets `isClosed = true`, closes the cursor if one exists, and emits `"close"`.

*Source: `change_stream.js` 19–33, 42–49, 93–105, 108–135.*

> **Note**
> In the current implementation, `startAfter` is accepted as input, but the generated `$changeStream` stage reuses the stored token as `resumeAfter`.

---

### **12. Can I authenticate later with `db.authenticate()` instead of putting credentials in the URL?**

No.

`Db.authenticate()` does not perform database authentication. It throws:

```js picker
authenticate() is not supported. Provide auth credentials in connection string.
```

That matches the `MongoClient.connect()` path, which reads username/password from the URL and reads `authSource` from the URI query string before building the pool.

*Source: `db.js` 223–227; `mongo_client.js` 47–67.*

---

### **13. Do `insertMany()` and `updateOne()` visibly preserve `session` options in this implementation?**

Not in the shown convenience methods.

`Collection.execute()` can forward options to `client.executeCommand(...)`, but the specific implementations matter:

* `insertMany()` calls `this.execute(cmd, { documents, identifier: "documents" })`
* `_update()` calls `this.execute(cmd)` with **no** forwarded options object

That means a caller-provided `options.session` is not visibly preserved by those helper paths in the code shown here.

When you need explicit session/transaction propagation, the safest source-backed path is `db.command(...)` or `client.executeCommand(...)`.

*Source: `collection.js` 33–35, 99–115, 197–212; `mongo_client.js` 128–160.*

> **Warning**
> This is a behavior detail of the shown code, not a general MongoDB-driver rule.

---

### **14. Why do `Model` or `Mongo` sometimes say the client is not connected?**

Because both helpers resolve their client from shared static state, not from magic.

`Model._resolveClient()` throws `"Database client not set. Call Model.setClient(client)."` when no model client has been wired. `Mongo` throws `"Mongo: Client not connected. Call Mongo.setClient(client) first."` in its constructor and `"Mongo: Client not connected."` in `Mongo.db(...)` when no client is available.

A normal `MongoClient.connect()` call wires both layers automatically. If you do not call `connect()`, you must wire those layers manually.

*Source: `mongo_client.js` 79–87; `model.js` 114–117; `mongo.js` 28–31, 77–80.*

---

### **15. Can multiple `MongoClient` instances coexist safely with `Model` and `Mongo` globals?**

They can coexist at the raw-client level, but shared helper resolution is **global**, not isolated.

Each `connect()` rewires `Model` and `Mongo` to that client. `Model.setClient()` also increments a global epoch, and `Model._collection()` caches collection handles using that epoch plus client/db/collection identity. So later rewiring invalidates caches and changes what the shared helpers resolve.

In multi-client or multi-tenant applications, prefer explicit client/database references over shared global helper state.

*Source: `mongo_client.js` 79–87; `model.js` 51–55, 126–154; `mongo.js` 17–19, 45–50.*

---

### **16. Can `minPoolSize` effectively be `0` in this implementation?**

No.

`MongoClient.connect()` reads pool sizes with `||`, so a parsed value of `0` is treated as falsy and falls through to the next fallback. Then `ConnectionPool` normalizes the minimum with:

```js picker
this.minPoolSize = Math.max(1, min);
```

So the effective minimum pool size is always at least `1` in the shown code.

*Source: `mongo_client.js` 52–54; `pool.js` 604–608.*

---

### **17. Does `pool.connect()` warm reusable idle connections, or only create them?**

It definitely creates them, but the shown code does **not** explicitly place those warmed connections into `available` or `inUse`.

`ConnectionPool.connect()` loops `minPoolSize` times and awaits `_createConnection()`. `_createConnection()` creates a `Connection`, waits for `conn.connect()`, and returns it. The normal reusable-pool bookkeeping happens in `acquire()` and `release()`, not inside `connect()` itself.

That makes the warm-up path a notable implementation detail of the current code.

*Source: `pool.js` 619–625, 628–667, 670–689.*

---

### **18. What is the cleanest mental model for `MongoClient` after all of this?**

Treat it as three things at once:

1. a **connection owner** that parses the URL and manages the pool,
2. a **command bridge** that injects `$db`, sessions, and transaction flags,
3. a **global integration point** that rewires `Model` and `Mongo`.

That mental model explains most surprising behavior in the module: default DB fallback, helper rewiring, session injection, cluster-wide watches, and post-close “helper still resolves but pool is closed” failures.

*Source: `mongo_client.js` 36–89, 97–169; `model.js` 51–55, 126–162; `mongo.js` 26–50.*

---

This FAQ closes the loop on the module’s most important edge cases, especially the ones that are easy to miss if you only read the happy-path API surface.


