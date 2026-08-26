---
title: Incremental Adoption
description: CHAPTER 15 — Incremental Adoption and Refactoring Paths
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Incremental Adoption
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter explains how to evolve a RawMongo codebase **without throwing away your existing `MongoClient` runtime**. The source code shows that `MongoClient`, `Db`, `Mongo`, `Model`, and the RawNode service-provider layer are not separate transport systems. They all converge on the same connected client and, in most cases, the same final `client.db(...).collection(...)` resolution path. That makes incremental refactoring realistic: you can start low-level, add convenience later, and still drop back down to raw commands where precision matters.     

### **1. Why incremental adoption works**

A successful `MongoClient.connect()` does three foundational things:

1. it creates the live pool-backed client runtime,
2. it defines the default database from the URI path,
3. it wires that client and database into `Model` and `Mongo`.  

That wiring matters because both higher-level layers ultimately resolve back to the driver:

* `Db.command()` forwards to `client.executeCommand(this.databaseName, command, options)`, so `Db` is just a database-scoped façade over the connected client. 
* `Mongo` resolves a client from `options.client || Mongo._client || Model._client`, resolves a database name, and returns `client.db(dbName).collection(collectionName)` directly. 
* `Model._collection()` resolves the collection through `client.db(dbName).collection(colName)`, caches that handle per subclass, and `native()` exposes the raw collection again.  

So the migration story is not “replace one stack with another.” It is “choose a different surface over the same connected runtime.”   

---

### **2. Path 1 — Start raw with `MongoClient`, then introduce `Db` boundaries**

The most conservative starting point is direct client ownership:

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

try {
  const users = client.db("app").collection("users");
  console.log(await users.countDocuments({}));
} finally {
  await client.close();
}
```

That works because `MongoClient` owns the full lifecycle: URI parsing, pool creation, default database resolution, sessions, raw command execution, and shutdown. `db(dbName?)` is just a wrapper factory that returns `new Db(this, name)`. `close()` only closes the current pool.  

The first clean refactor is usually not toward ORM features. It is toward an explicit database boundary:

```js picker
const appDb = client.db("app");
const auditDb = client.db("audit");

await appDb.command({ ping: 1 });
await auditDb.command({ dbStats: 1 });
```

That refactor is safe because `Db.command()` is a thin pass-through to `client.executeCommand(this.databaseName, command, options)`. You gain clearer database scope without changing transport ownership or how commands are actually executed. `Db` also adds useful database-scoped helpers such as `getSiblingDB(name)`, `aggregate(...)`, and `watch(...)`.  

> **Tip**
> This is the best first refactor when the codebase is still driver-first. It reduces repetition without changing semantics.

---

### **3. Path 2 — Add `Mongo` for shell-like raw collection access**

Once the runtime is already connected, `Mongo` becomes a convenience layer for raw collections.

The important source-backed fact is that `Mongo` does **not** create connections. It only resolves a client and database, then returns `client.db(dbName).collection(collectionName)`. That means this:

```js picker
const users = Mongo.collection("users");
```

is essentially a shorter spelling of:

```js picker
const users = client.db(dbName).collection("users");
```

after `MongoClient.connect()` has already called `Mongo.setClient(this)` and `Mongo.setDbName(defaultDb)`.  

#### **3.1 Good migration target**

```js picker
import { MongoClient, Mongo } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

try {
  const users = Mongo.collection("users");
  console.log(await users.findOne({ email: "a@example.com" }));
} finally {
  await client.close();
}
```

#### **3.2 When this is a good idea**

Use this step when:

* you already own connection lifecycle with `MongoClient`,
* you want shell-style ergonomics,
* you still want raw driver behavior instead of ORM hydration. 

#### **3.3 When not to do it**

Skip this refactor in multi-client code unless you pass `{ client, dbName }` explicitly, because `Mongo` resolves from shared static state when no explicit client is given. That shared state is written during `MongoClient.connect()`.  

> **Warning**
> `Mongo` is a convenience factory, not a lifecycle owner. If no client is wired, it throws `"Mongo: Client not connected. Call Mongo.setClient(client) first."` 

---

### **4. Path 3 — Move selected domains to `Model`, not the whole application at once**

`Model` is designed for gradual adoption because it sits above the same client and collection path, not beside it.

The key mechanics are:

* `MongoClient.connect()` calls `Model.setClient(this)` and writes the default database. 
* `Model.setClient()` bumps `Model._clientEpoch`, which invalidates cached collection handles. 
* `Model._collection()` resolves the raw collection through `client.db(dbName).collection(colName)` and caches it. 
* `Model.native()` returns that raw driver collection again. `clearCaches()` exists explicitly for test or dynamic-schema scenarios. 

That makes the migration path very forgiving:

```js picker
import { MongoClient, Model } from "#rawmongo";

class User extends Model {}

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

try {
  const first = await User.first();          // ORM-style
  const rawUsers = User.native();            // Raw escape hatch

  console.log(first);
  console.log(await rawUsers.countDocuments({}));
} finally {
  await client.close();
}
```

#### **4.1 Why this works well incrementally**

You can migrate one collection or one domain model at a time. Existing raw code can keep using `client.db(...).collection(...)` or `Mongo.collection(...)`, while new code uses `User.query()`, `User.first()`, or `User.find(...)`. Both eventually land on the same collection handle.  

#### **4.2 Good rule**

Adopt `Model` where you want:

* reusable domain semantics,
* hydration,
* query-builder chaining,
* model-level conveniences,

but keep `native()` close at hand for operations that should remain purely driver-level. 

> **Note**
> `Model.clearCaches({ global: true })` is the source-backed cleanup/reset hook for test suites or dynamic model setups. Do not expect `client.close()` to clear model caches automatically. 

---

### **5. Path 4 — Refactor transaction-critical code *downward* to `Db.command()` or `executeCommand()`**

Incremental adoption is not only “move upward.” Sometimes the correct refactor is to move a hot or correctness-sensitive path back down to the command layer.

That recommendation is directly supported by the code:

* `startSession()` returns a `ClientSession`. 
* `ClientSession.startTransaction()` flips `inTransaction`, sets `isStartingTransaction`, and increments `txnNumber`. `commitTransaction()` and `abortTransaction()` delegate back to `client.executeCommand("admin", ...)`. `withTransaction()` wraps the whole cycle. 
* `MongoClient.executeCommand()` is where session metadata is actually injected: `$db`, `lsid`, `txnNumber`, `autocommit`, and the first-command `startTransaction` flag. 

So when a code path must have explicit, predictable transaction metadata, the safest refactor target is:

```js picker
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
      ]
    }, { session });
  });
} finally {
  session.endSession();
}
```

That is a valid *downward* refactor from model helpers or collection convenience methods back to a narrower, command-level path.   

> **Warning**
> Use this when correctness matters more than convenience. The command bridge is the only place where session injection is visibly guaranteed in this module.

---

### **6. Path 5 — Widen or narrow change-stream scope without changing the rest of the runtime**

`ChangeStream` is also migration-friendly because scope is chosen by parent type, not by a separate connection system.

The source shows three distinct parent-based behaviors:

| Parent        | Effective scope                                               |
| ------------- | ------------------------------------------------------------- |
| `Collection`  | collection watch                                              |
| `Db`          | database watch on `${databaseName}.1`                         |
| `MongoClient` | cluster watch on `admin.1` with `allChangesForCluster = true` |

That means you can refactor watch scope **without changing the rest of the data-access stack**.  

#### **6.1 Narrow first**

```js picker
const stream = client.db("app").watch();
```

#### **6.2 Widen only when intended**

```js picker
const stream = client.watch();
```

Because `client.watch()` is the cluster-wide path, this should be a deliberate refactor, not an incidental one. The class also supports both evented and async-iterator consumption, and stores `resumeAfter || startAfter` as `resumeToken`.  

> **Tip**
> Watch scope is one of the easiest things to refactor safely in RawMongo, because the parent object itself tells `ChangeStream` what to do.

---

### **7. Path 6 — Move lifecycle orchestration into `RawMongoManager` / `MongoServiceProvider`**

If the application grows into a container-managed RawNode app, you do not need to replace `MongoClient`. You can wrap it.

`RawMongoManager` constructs `new MongoClient(settings.url, { minPoolSize, maxPoolSize, tls })` early, then exposes:

* `client()`
* `db(dbName)`
* `admin(dbName)`
* `schema(dbName)`
* `migrator(dbName)`
* `gridfs(dbName)`
* `connect()`
* `ready()`
* `close()` 

It also adds orchestration that `MongoClient` itself does not provide:

* `_connected` state,
* `_connectPromise` reuse,
* timeouts around connect and close,
* cached `Db` / `Admin` / `Schema` / `Migrator` / `GridFSBucket` handles,
* cache clearing of those manager-owned handles on close. 

`RawMongoServiceProvider.register()` then binds that manager under `'mongo'`, exposes a redacted `'mongo.settings'`, keeps `'mongoClient'` and `'db'` shortcuts, and binds helper/tool singletons into the container. `boot()` can connect eagerly or lazily depending on settings. `teardown()` calls `manager.close()`.  

#### **7.1 Refactor shape**

Before:

```js picker
const client = await new MongoClient(process.env.MONGO_URL).connect();
const db = client.db("app");
```

After provider adoption:

```js picker
const mongo = app.resolve("mongo");
await mongo.ready();

const db = app.resolve("db");
const settings = app.resolve("mongo.settings"); // redacted URL view
```

That is an orchestration refactor, not a transport refactor. The underlying client is still `MongoClient`.  

> **Note**
> This is the cleanest path when the codebase needs boot/teardown management, safe config exposure, and container-friendly helper binding.

---

### **8. Refactoring recipes**

#### **8.1 Raw driver → database boundary**

```text
MongoClient + client.db(...).collection(...)
            ↓
MongoClient + Db.command()/Db.watch()/Db.aggregate()
```

Choose this when the code repeats DB names often or mixes DB-scoped commands with collection work. 

#### **8.2 Explicit collection handles → `Mongo` shortcuts**

```text
client.db("app").collection("users")
            ↓
Mongo.collection("users")
```

Choose this only after client lifecycle is already owned elsewhere. 

#### **8.3 Raw collections → `Model`**

```text
Mongo.collection("users")
            ↓
User extends Model
            ↓
User.native() for escape hatch
```

Choose this when you want hydration, query-building, and model-specific helpers without giving up raw access.  

#### **8.4 Convenience API → command bridge**

```text
Collection / Model helper
            ↓
Db.command(..., { session })
or
client.executeCommand(...)
```

Choose this when transaction/session behavior must be explicit.  

#### **8.5 Direct startup code → provider-managed lifecycle**

```text
new MongoClient(...).connect()
            ↓
app.resolve("mongo").ready()
```

Choose this when the app already has a container and needs redacted settings plus managed boot/teardown.  

---

### **9. What should stay stable during a refactor**

The best RawMongo refactors keep these things unchanged:

* the URI and its database path,
* the owning `MongoClient`,
* the actual database and collection names,
* the final collection handle semantics,
* explicit session ownership when transactions are involved.    

That is why these migrations are relatively safe. The same connected client continues to sit underneath all of them.

---

### **10. Final guidance**

The most reliable adoption order for a real codebase is:

1. **Own lifecycle with `MongoClient` first**
2. **Introduce `Db` where database scope becomes meaningful**
3. **Add `Mongo` only for ergonomic raw access**
4. **Adopt `Model` per domain, not all at once**
5. **Drop back to `Db.command()` / `executeCommand()` for transaction-critical flows**
6. **Move boot/teardown into `RawMongoManager` only when the application needs container orchestration**

That order matches the code’s real architecture. It avoids unnecessary rewrites, keeps the transport layer explicit, and lets you move up or down the abstraction stack as the module itself intends.


