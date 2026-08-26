---
title: Module Selection Guide
description: CHAPTER 14 — Module Selection Guide: MongoClient vs Db vs Mongo vs Model
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Module Selection Guide
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---


*(Production-Grade, Enterprise-Level Documentation)*

---

RawMongo exports multiple entry points from the same package: low-level driver pieces such as `MongoClient`, `Db`, `Collection`, and `Admin`, plus higher-level surfaces such as `Model` and `Mongo`. `MongoClient` is also the package default export. The important design fact is that these are **not interchangeable entry points**. They sit at different layers and own different responsibilities.

### **1. Fast Selection Matrix**

| You need to…                                                                                  | Start here    | Why                                                                                                                        |
| --------------------------------------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Connect, close, start sessions, execute raw commands, or open a cluster-wide watch            | `MongoClient` | It owns URL parsing, pool creation, global helper wiring, `startSession()`, `executeCommand()`, and client-level `watch()` |
| Work inside one database with commands, indexes, DB watch, DB aggregate, or sibling-DB access | `Db`          | It is the database-scoped command hub and forwards through the connected client                                            |
| Get a raw collection with shell-like ergonomics after a client is already wired               | `Mongo`       | It resolves a client and database, then returns `client.db(dbName).collection(collectionName)` directly                    |
| Use ORM-style querying / CRUD with cached collection resolution and a raw escape hatch        | `Model`       | It resolves and caches collection handles, exposes `native()`, and supports explicit cache clearing                        |

A simple rule works well in practice:

```text
Own the runtime?        -> MongoClient
Own one database scope? -> Db
Want raw collection ergonomics? -> Mongo
Want model semantics?   -> Model
```

---

### **2. Start With `MongoClient` When Runtime Ownership Matters**

`MongoClient` is the correct starting point when your code needs to own connection lifecycle. The constructor is cheap: it stores `url`, `options`, and `s = { parsedUrl: null, pool: null }`. The real transition happens in `connect()`, which parses the URI, extracts credentials and query-string settings, creates the `ConnectionPool`, awaits `pool.connect()`, then wires `Model` and `Mongo` to the connected client and default database. It also exposes the runtime-only surfaces that the other layers depend on: `db()`, `startSession()`, `close()`, `executeCommand()`, and client-level `watch()`.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app?authSource=admin"
).connect();

try {
  const users = client.db().collection("users");
  console.log(await users.countDocuments({}));
} finally {
  await client.close();
}
```

> **Note**
> `MongoClient.connect()` is also the point where shared higher-level defaults become live, because it calls `Model.setClient(this)`, `Mongo.setClient(this)`, computes the default DB from the URI path, and assigns that DB to both helper layers.

Use `MongoClient` first whenever any of these are true:

* the process must decide **when** to connect and close,
* you need sessions or transactions,
* you need client-wide or raw command access,
* you want the rest of RawMongo to inherit one connected default client and DB.

---

### **3. Drop to `Db` When the Database Name Is the Unit of Work**

A `Db` instance is the right surface once connection ownership is already settled and your next concern is **database scope** rather than client scope. `client.db(name)` returns a new `Db` wrapper, and `Db.command()` forwards directly to `client.executeCommand(this.databaseName, command, options)`. The same class also exposes database-scoped helpers such as `admin()`, `executeDbAdminCommand()`, `watch()`, `aggregate()`, `getMongo()`, and `getSiblingDB(name)`.

```js picker
const appDb = client.db("app");
const auditDb = appDb.getSiblingDB("audit");

await appDb.command({ ping: 1 });
await auditDb.command({ dbStats: 1 });
```

`Db` is also the correct home for operations that are naturally database-scoped but still flow through the connected client, such as:

* `renameCollection(...)`, which internally routes through `client.executeCommand('admin', ...)`,
* database-wide change streams via `watch(...)`,
* database aggregation via `aggregate(...)` using the conceptual namespace `${databaseName}.1`.

> **Warning**
> `Db` is not a lifecycle owner. It does not connect by itself; it wraps a client you already have. Its `authenticate()` method is explicitly unsupported and throws `authenticate() is not supported. Provide auth credentials in connection string.`

So the practical reading is:

> **Use `Db` when your code already has a client and now needs a named database boundary.**

---

### **4. Use `Mongo` for Shell-Like Raw Collection Access, Not for Lifecycle**

`Mongo` is a convenience factory, not a replacement for `MongoClient`. Its constructor resolves a client from `options.client || Mongo._client || Model._client`, resolves a database name from `options.dbName || Mongo._dbName || Model._dbName || "test"`, and then directly returns `client.db(dbName).collection(collectionName)`. It also exposes shell-style static helpers such as `collection(name)`, `get(name)`, `db(name)`, and `table(name)`.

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

This is excellent when you want raw collection ergonomics after the runtime has already been established. It is **not** the right starting point for startup/shutdown because `Mongo`:

* does not parse a URI,
* does not create a pool,
* does not own `connect()` / `close()`,
* and throws if no explicit or shared client is available.

> **Warning**
> `Mongo` is best understood as a shortcut to `client.db(...).collection(...)`, not as an independent driver root.

Use `Mongo` when:

* you already connected a client,
* you want raw collection access with less ceremony,
* you are comfortable with shared helper state or are passing `{ client, dbName }` explicitly.

---

### **5. Use `Model` When You Want ORM Semantics and Cached Collection Resolution**

`Model` is the higher-level path for application-facing document workflows. It is not the transport owner, but it does have important runtime behavior of its own. `Model.setClient(client)` stores the client and bumps `Model._clientEpoch`. `_collection()` then resolves the collection through `client.db(dbName).collection(collectionName)` and caches that handle per subclass using the epoch, client, db name, and collection name. `native()` returns that raw collection directly, and `clearCaches()` gives you an explicit reset hook for tests or dynamic schema setups.

```js picker
import { MongoClient, Model } from "#rawmongo";

class User extends Model {}

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

try {
  const first = await User.first();
  const rawUsers = User.native();

  console.log(first);
  console.log(await rawUsers.countDocuments({}));
} finally {
  await client.close();
}
```

There are three practical consequences:

First, `Model` depends on client wiring. If no client has been set, `_resolveClient()` throws `Database client not set. Call Model.setClient(client).`

Second, `Model` has a built-in raw escape hatch. You do not need to abandon the model layer entirely just to reach the underlying collection; `native()` exists for exactly that purpose.

Third, cache behavior is deliberate. Because `setClient()` bumps the shared epoch, reconnecting or swapping clients invalidates cached collection handles for model subclasses without scanning them individually.

> **Tip**
> Use `Model` for most application CRUD/query work, then drop to `native()` only when you need exact raw-driver behavior.

---

### **6. Recommended Layer Combinations**

#### **6.1 Raw driver application**

Use this when you want explicit ownership and minimal abstraction.

```text
MongoClient -> Db -> Collection
```

Why this works: `MongoClient` owns the runtime, `Db` owns database scope, and collection objects sit below that boundary.

#### **6.2 ORM-first application**

Use this when you want model semantics but still want a real driver root.

```text
MongoClient -> Model
              \-> Model.native() when needed
```

Why this works: `connect()` wires the client into `Model`, and `Model` caches the resolved collection handle while keeping `native()` available as a raw escape hatch.

#### **6.3 Shell-like raw application**

Use this when you want the ergonomics of `Mongo.collection(...)` after one normal startup path.

```text
MongoClient -> Mongo.collection(...)
```

Why this works: `connect()` sets `Mongo._client` and `Mongo._dbName`, and `Mongo` then becomes a thin collection factory over the same client and default DB.

#### **6.4 Multi-client / multi-tenant application**

Use this when shared global helper state would be risky.

```text
MongoClient A -> clientA.db(...).collection(...)
MongoClient B -> clientB.db(...).collection(...)
```

Why this works: it avoids relying on shared `Model` / `Mongo` defaults that `connect()` rewrites globally.

> **Warning**
> In multi-client code, the most stable path is the most explicit one: keep using the concrete client instance instead of assuming helper globals stay isolated.

---

### **7. Common Mis-selections**

| Mistake                                                  | Why it fails in this codebase                                                                         | Better choice                                                |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Starting at `Mongo` before any client is wired           | `Mongo` throws when it cannot resolve `options.client`, `Mongo._client`, or `Model._client`           | Start with `MongoClient.connect()`                           |
| Treating `Db` as a lifecycle owner                       | `Db.command()` forwards through `client.executeCommand(...)`; it does not connect on its own          | Start with `MongoClient`, then create `Db`                   |
| Expecting `Db.authenticate()` to perform late login      | The method explicitly throws and tells you to use connection-string auth                              | Put credentials in the URI and connect through `MongoClient` |
| Using `client.watch()` when you only need database scope | Client-parent change streams set `allChangesForCluster = true` on `admin.1`; `Db.watch()` is narrower | Use `db.watch()` unless cluster scope is intentional         |
| Assuming `Model` state is per-client isolated            | `Model.setClient()` mutates shared static state and bumps a global epoch                              | Use explicit client/db paths where isolation matters         |

---

### **8. The Cleanest Boundary Rule**

Choose the **highest** layer that still honestly owns the job you are trying to do.

* Need runtime ownership? Use `MongoClient`.
* Need one database boundary? Use `Db`.
* Need shell-like raw collection access? Use `Mongo`.
* Need model semantics with a raw escape hatch? Use `Model`.

That boundary rule matches the actual source code much better than trying to force every task through one favorite abstraction.


