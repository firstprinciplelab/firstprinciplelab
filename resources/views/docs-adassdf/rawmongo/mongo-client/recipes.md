---
title: Recipes
description: CHAPTER 4 — Recipes and Integration Patterns
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Recipes
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter turns the API from Chapters 1–3 into practical patterns. That matters more for `MongoClient` than for many other modules, because `connect()` is not only a transport step; it also creates and warms the pool, then wires the higher-level `Model` and `Mongo` layers to the same connected runtime and default database. The recipes below are therefore organized around one idea: **connect once, then branch deliberately into `Db`, `Collection`, `ClientSession`, `Mongo`, `Model`, and `ChangeStream` as needed**.

### **1. Recipe Map**

| Recipe | Focus                                                          | Best when                                          |
| ------ | -------------------------------------------------------------- | -------------------------------------------------- |
| 1      | Connect once and reuse one client                              | Normal app startup and scripts                     |
| 2      | Work with multiple databases from one client                   | One process, multiple DBs                          |
| 3      | Run database and admin commands through `Db`                   | Command-oriented workflows                         |
| 4      | Scope a manual session around related operations               | You need explicit session ownership                |
| 5      | Use `withTransaction()` with command-level operations          | You need guaranteed transaction metadata injection |
| 6      | Bridge into `Mongo` for shell-like raw access                  | You want raw collections after `connect()`         |
| 7      | Bridge into `Model` and use `native()` when needed             | ORM-first code with escape hatches                 |
| 8      | Watch the whole cluster in evented mode                        | Long-lived listeners                               |
| 9      | Watch the whole cluster with async iteration and resume tokens | Controlled stream consumers                        |
| 10     | Shut down predictably and understand post-close behavior       | Services, workers, scripts                         |

> **Note**
> These recipes stay centered on `MongoClient`, but some intentionally touch adjacent modules because `MongoClient.connect()` makes those integrations live. That is proven behavior in the code, not a convenience assumption.

---

### **2. Recipe 1 — Connect Once and Reuse One Client**

###### **Scenario**

You want the normal RawMongo runtime shape: one connected client, one default database from the URL, and collections resolved from that connected context.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app?minPoolSize=1&maxPoolSize=5"
).connect();

try {
  const db = client.db();                 // resolves to "app"
  const users = db.collection("users");

  const insert = await users.insertOne({ name: "Alice" });
  const doc = await users.findOne({ _id: insert.insertedId });

  console.log(doc);
} finally {
  await client.close();
}
```

###### **Explanation**

`connect()` parses the URL, creates a `ConnectionPool`, awaits `pool.connect()`, and returns the same `MongoClient` instance. `db()` then uses the parsed URL path as its fallback database name, and `Collection.insertOne()` / `findOne()` are available from that `Db` handle. The pool warms its minimum number of connections immediately, so this pattern is the intended startup path rather than a lazy “connect later if needed” flow.

###### **Gotchas**

If you call `client.db()` **before** `connect()`, the fallback database is `"test"` because `parsedUrl` is still `null`. The URL-derived fallback only exists after `connect()` has already parsed and stored the connection string.

###### **Best practices**

Use one `MongoClient` per process or service instance, connect it once during startup, and close it once during shutdown. In short-lived scripts, keep the `try/finally` pattern so sockets are always released even when operations fail.

---

### **3. Recipe 2 — Work With Multiple Databases From One Client**

###### **Scenario**

You want one client and pool, but more than one logical database handle.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app"
).connect();

try {
  const appDb = client.db();         // "app"
  const auditDb = client.db("audit");

  await appDb.collection("users").insertOne({ email: "a@example.com" });
  await auditDb.collection("entries").insertOne({
    kind: "user-created",
    email: "a@example.com"
  });
} finally {
  await client.close();
}
```

###### **Explanation**

`client.db(name)` always returns a fresh `Db` wrapper for the chosen database name. That means one connected client can fan out into multiple `Db` handles without creating more clients or more pools. The `Db` object is lightweight: it stores the client reference, the database name, and a small options bag, then resolves collections from there.

###### **Gotchas**

Calling `client.db("audit")` does **not** change the default database that `connect()` already pushed into `Model._dbName` and `Mongo._dbName`. The shared ORM/raw-factory default remains the URL-path database unless you explicitly change those other layers yourself. `db()` only returns a wrapper; it does not re-run the global wiring step from `connect()`.

###### **Best practices**

Put your primary application database in the connection-string path so `client.db()`, `Mongo.collection(...)`, and model resolution all start from the same baseline. Use explicit `client.db("otherDb")` calls for side databases such as audit, jobs, or analytics.

---

### **4. Recipe 3 — Run Database and Admin Commands Through `Db`**

###### **Scenario**

You want to stay at the public driver layer and run commands through a database handle instead of calling `executeCommand()` directly.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app"
).connect();

try {
  const db = client.db();

  const ping = await db.command({ ping: 1 });
  const stats = await db.stats();

  await db.createCollection("logs");
  await db.renameCollection("logs", "app_logs");

  console.log(ping.ok, stats.db);
} finally {
  await client.close();
}
```

###### **Explanation**

`Db.command()` delegates to `client.executeCommand(this.databaseName, command, options)`, so it is the normal public entry point for database-scoped commands. `Db.stats()`, `createCollection()`, and `dropCollection()` are thin wrappers over `command()`. `renameCollection()` is special: it builds the command using the current database name but executes it against the `admin` database, which matches the command’s required routing in the code.

###### **Gotchas**

`Db.command()` returns the raw command response. `MongoClient` does not normalize that result into a higher-level shape. If you need convenience return values, use the higher-level helper when one exists. Also, `renameCollection()` is an admin-routed operation even when the source and target collections live in your application database.

###### **Best practices**

Prefer `db.command(...)` over direct `client.executeCommand(...)` when a command is naturally database-scoped. It keeps the target database explicit and leaves raw client-level command execution for truly advanced cases.

---

### **5. Recipe 4 — Scope a Manual Session Around Related Operations**

###### **Scenario**

You want explicit session lifetime control and a place to clean up that session deterministically.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app"
).connect();

const session = client.startSession();

try {
  const res = await client.db("app").command({ ping: 1 }, { session });
  console.log(res.ok);
} finally {
  session.endSession();
  await client.close();
}
```

###### **Explanation**

`startSession()` returns a `ClientSession` immediately. When that session is supplied as `options.session`, `MongoClient.executeCommand()` injects the logical session id (`lsid`) into the outgoing command. `endSession()` is idempotent and sends an `endSessions` command in a fire-and-forget path with `{ session: null }` so session cleanup does not recurse through itself.

###### **Gotchas**

Creating a session does **not** verify that the client is currently connected. The session object can exist before the pool exists, but it becomes useful only when an actual command goes through the connected client path. Also, the session constructor stores `options`, but `MongoClient` itself does not interpret those session options in this file.

###### **Best practices**

Always end a session in `finally`, even if you are also closing the client. The code does not automatically end all sessions when `client.close()` runs, so session cleanup remains your responsibility at the usage site.

---

### **6. Recipe 5 — Use `withTransaction()` With Command-Level Operations**

###### **Scenario**

You want transaction metadata attached with certainty in the current codebase.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app"
).connect();

const db = client.db("app");
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await db.command({
      update: "accounts",
      updates: [
        {
          q: { owner: "A" },
          u: { $inc: { balance: -100 } },
          multi: false,
          upsert: false
        },
        {
          q: { owner: "B" },
          u: { $inc: { balance: 100 } },
          multi: false,
          upsert: false
        }
      ],
      ordered: true
    }, { session });
  });
} finally {
  session.endSession();
  await client.close();
}
```

###### **Explanation**

`ClientSession.withTransaction()` calls `startTransaction()`, runs your callback, commits if the callback succeeds, and aborts if it throws. During command execution, `MongoClient.executeCommand()` attaches `lsid`, `txnNumber`, `autocommit: false`, and `startTransaction: true` on the first transactional command. The update command shape above matches the same top-level MongoDB command structure used by the collection update helpers internally.

###### **Gotchas**

In the code shown, command-level operations are the safest transaction path. Several collection convenience writers do **not** visibly forward the caller’s options/session into `executeCommand()`. For example, `insertMany()` calls `execute(cmd, { documents, identifier: "documents" })`, and the update helper path builds the command and calls `execute(cmd)` without forwarding the original options object. That means you should not assume every convenience write method is session-aware in this implementation.

###### **Best practices**

For transaction-heavy code in this version of RawMongo, prefer `db.command(...)` or `client.executeCommand(...)` inside `withTransaction()`. That keeps session propagation explicit and matches the exact command bridge where transaction fields are injected.

---

### **7. Recipe 6 — Bridge Into `Mongo` for Shell-Like Raw Access**

###### **Scenario**

You want shell-like collection access after one normal `MongoClient.connect()` call.

```js picker
import { MongoClient, Mongo } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app"
).connect();

try {
  const users = Mongo.collection("users");
  await users.insertOne({ email: "alice@example.com" });

  const adminDb = Mongo.db("admin");
  const ping = await adminDb.command({ ping: 1 });

  console.log(ping.ok);
} finally {
  await client.close();
}
```

###### **Explanation**

`connect()` wires the shared raw factory by calling `Mongo.setClient(this)` and `Mongo.setDbName(defaultDb)`. After that, `Mongo.collection(name)` becomes an alias for `new Mongo(name)`, and the `Mongo` constructor returns `client.db(dbName).collection(collectionName)` directly. `Mongo.db(name)` likewise returns a `Db` wrapper from the connected client.

###### **Gotchas**

`Mongo` is not a lifecycle owner. If you use `Mongo.collection(...)` before `MongoClient.connect()` or before manually calling `Mongo.setClient(...)`, it throws `"Mongo: Client not connected. Call Mongo.setClient(client) first."` Also remember that the default database used by `Mongo` comes from `Mongo._dbName`, then `Model._dbName`, then `"test"`.

###### **Best practices**

Use `Mongo` for shell-like convenience once the real lifecycle is already managed by `MongoClient`. Keep all connection ownership, startup, and shutdown logic at the `MongoClient` layer.

---

### **8. Recipe 7 — Bridge Into `Model` and Use `native()` When Needed**

###### **Scenario**

You want to use the ORM layer, but still keep a clean escape hatch back to the raw collection.

```js picker
import { MongoClient, Model } from "#rawmongo";

class User extends Model {}

const client = await new MongoClient(
  "mongodb://localhost:27017/app"
).connect();

try {
  await User.native().insertOne({ name: "Alice" });

  const firstUser = await User.first();
  console.log(firstUser);

  const rawUser = await User.native().findOne({ name: "Alice" });
  console.log(rawUser);
} finally {
  await client.close();
}
```

###### **Explanation**

`connect()` calls `Model.setClient(this)` and sets `Model._dbName` from the URL path, so model resolution works immediately after the client connects. Inside the model layer, `_collection()` caches the resolved raw collection handle per subclass using the active client, db name, collection name, and a client epoch. `native()` exposes that raw cached collection directly, while helpers such as `first()` route through the query builder path.

###### **Gotchas**

The default collection name comes from the model class name lowercased with an appended `s`, so `User` resolves to `users` unless you override that behavior in the model class. Also, model resolution depends on the shared client wiring from `Model.setClient(...)`; without that, `_resolveClient()` throws `"Database client not set. Call Model.setClient(client)."`.

###### **Best practices**

Use model helpers for application-facing logic, and use `native()` for specialized driver operations that the ORM layer does not shape for you. That keeps most of your code expressive while preserving a direct raw escape hatch when needed.

---

### **9. Recipe 8 — Watch the Whole Cluster in Evented Mode**

###### **Scenario**

You want a long-lived listener that reacts to cluster-wide change events.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://admin:secret@localhost:27017/admin?authSource=admin",
  { tls: false }
).connect();

const stream = client.watch(
  [{ $match: { operationType: "insert" } }],
  { fullDocument: "updateLookup" }
);

stream.on("change", (change) => {
  console.log(change.operationType, change.ns);
});

stream.on("error", (err) => {
  console.error(err);
});

// later, during shutdown
await stream.close();
await client.close();
```

###### **Explanation**

`client.watch()` returns a `ChangeStream`. The stream does not immediately create its underlying cursor; it initializes lazily. In evented usage, that initialization starts automatically when a `"change"` listener is attached. When the parent is a `MongoClient`, the stream builds a cluster-wide `$changeStream` pipeline with `allChangesForCluster = true` and runs it against `admin.1`. The source code comment on `MongoClient.watch()` explicitly marks this as requiring admin privileges.

###### **Gotchas**

`client.watch()` is a **cluster-wide** watch, not a database watch. If you only need one database or one collection, use `client.db("name").watch(...)` or `collection.watch(...)` instead. Also, because initialization is lazy, simply constructing the stream object is not the same thing as actively consuming it.

###### **Best practices**

Always close the stream explicitly during shutdown. `ChangeStream.close()` sets the closed flag, closes the underlying cursor if it exists, and emits `"close"`, which makes it the correct cleanup path for both evented and iterator-based consumers.

---

### **10. Recipe 9 — Watch the Whole Cluster With Async Iteration and Resume Tokens**

###### **Scenario**

You want controlled consumption with `for await...of`, and you want the resume token after each processed event.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://admin:secret@localhost:27017/admin?authSource=admin"
).connect();

let resumeToken = null;
const stream = client.watch([], {
  resumeAfter: resumeToken,
  fullDocument: "default"
});

try {
  for await (const change of stream) {
    resumeToken = change._id; // persist this after successful processing
    console.log(change.operationType);
    break;
  }
} finally {
  await stream.close();
  await client.close();
}
```

###### **Explanation**

The `ChangeStream` constructor seeds `resumeToken` from `options.resumeAfter || options.startAfter || null`. In iterator mode, `next()` lazily initializes the cursor if needed, returns the next change, and updates `this.resumeToken = change._id` whenever a change document contains `_id`. The async iterator implementation simply loops over `hasNext()` and `next()`, so this pattern is the cleanest way to build controlled consumers that checkpoint progress between events.

###### **Gotchas**

In the current implementation, `startAfter` is accepted as an input seed, but the generated `$changeStream` stage always writes the stored token back as `resumeAfter`. Also, iterator mode does not auto-start from event listeners; it starts only when you call `next()`, `hasNext()`, or begin `for await...of`.

###### **Best practices**

Persist the resume token **after** your handler successfully processes the event, not before. In this implementation, the updated token is simply `change._id`, so the safest checkpoint boundary is “event handled successfully, then store `_id`.”

---

### **11. Recipe 10 — Shut Down Predictably and Understand Post-Close Behavior**

###### **Scenario**

You want a clean shutdown path and you want to know what changes after `close()`.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app"
).connect();

try {
  // do work
} finally {
  await client.close();
}
```

A post-close check looks like this:

```js picker
try {
  await client.db().command({ ping: 1 });
} catch (err) {
  console.error(err.message);
}
```

###### **Explanation**

`MongoClient.close()` calls `this.s.pool.close()` when a pool exists. The pool then marks itself closed, destroys every available and in-use connection, empties its idle array, and clears its in-use set. Later attempts to acquire a connection from that pool throw `"Pool is closed"`. Under saturation, the pool’s wait queue rejects after five seconds with `"Connection pool wait queue timeout"`.

###### **Gotchas**

Pre-connect failure and post-close failure are different states. Before any connection exists, `executeCommand()` throws `"Client must be connected before running operations"`. After `close()`, the client still holds `s.pool`, but that pool is closed, so later work fails through the pool path instead. `close()` also does **not** null out `s.pool` or unwind the global `Model` / `Mongo` wiring established during `connect()`.

###### **Best practices**

Treat a `MongoClient` instance as a startup-to-shutdown runtime object. Do not cycle the same instance through repeated connect/close loops unless you have intentionally audited that lifecycle for your app. In this implementation, the clearest shape is: **construct → connect once → reuse → close once**.

---

### **12. What These Recipes Reveal About the Module**

The recipes above point to three practical truths about `MongoClient`.

First, it is a **runtime owner**. It owns URL parsing, pool creation, pool warm-up, and shutdown behavior. Second, it is a **command router**. `Db.command()` and `executeCommand()` are the places where session and transaction metadata are actually attached. Third, it is a **cross-layer bridge**. One successful `connect()` changes how `Db`, `Mongo`, `Model`, and `ChangeStream` all resolve work afterward.

That is the key reason these recipes mix layers more than a normal driver chapter would: the code itself does.


