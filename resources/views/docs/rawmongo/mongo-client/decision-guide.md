---
title: Decision Guide
description: CHAPTER 10 — Decision Guide, Anti-Patterns, and Production Checklist
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Decision Guide
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter answers the practical question that remains after the API, recipes, performance notes, and troubleshooting matrix:

**How should `MongoClient` actually be used in a real RawMongo codebase?**

The code shows that `MongoClient` is not a lightweight convenience wrapper. It stores connection state, creates and owns the pool, injects session and transaction metadata into commands, and rewires shared `Model` and `Mongo` defaults during `connect()`. That makes it both a driver primitive and a global integration point.

### **1. Decision Guide**

#### **1.1 Fast scenario matrix**

| Application shape                     | Recommended primary entry point                                                                                | Why                                                           |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Standard API / web service            | `MongoClient` → `db()` / `collection()`                                                                        | clean lifecycle ownership, explicit shutdown                  |
| ORM-first app                         | `MongoClient.connect()` + `Model`                                                                              | `connect()` wires `Model` automatically                       |
| Raw shell-like convenience layer      | `MongoClient.connect()` + `Mongo.collection(...)`                                                              | `connect()` wires `Mongo` automatically                       |
| Multi-client or multi-tenant process  | explicit `client.db(name).collection(name)`                                                                    | avoids shared static helper state                             |
| Transaction-heavy workflows           | `startSession()` + `db.command(...)` / `executeCommand(...)`                                                   | transaction injection is guaranteed in the raw command bridge |
| Change-data-capture / watcher service | `db.watch(...)` or `collection.watch(...)` by default; `client.watch(...)` only when cluster scope is intended | client-level watch is cluster-wide                            |

Those recommendations follow directly from the code paths in `connect()`, `db()`, `startSession()`, `executeCommand()`, `watch()`, and the helper modules that consume the shared client state.

---

### **2. Recommended Usage Patterns**

#### **2.1 Pattern A — One client per process, connected once**

This is the clearest fit for the implementation.

The constructor only stores `url`, `options`, and internal state. `connect()` parses the URL, builds a `ConnectionPool`, awaits `pool.connect()`, wires `Model` and `Mongo`, and returns `this`. `close()` later closes the pool if present. That is a strong signal that `MongoClient` is intended to be a long-lived runtime object, not a disposable per-operation helper.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app"
).connect();

try {
  const users = client.db().collection("users");
  console.log(await users.countDocuments({}));
} finally {
  await client.close();
}
```

> **Tip**
> Put the intended default database in the connection-string path. After `connect()`, `db()` without arguments uses that parsed path; before `connect()`, the fallback is `"test"`.

#### **2.2 Pattern B — ORM-first application, but client-owned lifecycle**

If your application mainly uses `Model`, the right startup point is still `MongoClient.connect()`.

That is because `connect()` does two important things for the ORM layer: it calls `Model.setClient(this)` and sets `Model._dbName` from the URL pathname. In turn, `Model.setClient()` bumps `_clientEpoch`, and `Model._collection()` caches the raw collection handle by epoch, client, database, and collection name. So the ORM becomes live because the client connected first, not the other way around.

```js picker
import { MongoClient, Model } from "#rawmongo";

class User extends Model {}

const client = await new MongoClient(
  "mongodb://localhost:27017/app"
).connect();

try {
  const first = await User.first();
  console.log(first);

  const rawUsers = User.native();
  console.log(await rawUsers.countDocuments({}));
} finally {
  await client.close();
}
```

#### **2.3 Pattern C — Raw shell-like access after normal client startup**

`Mongo` is useful when you want shell-style ergonomics, but it is not a lifecycle owner.

Its constructor resolves the client from `options.client || Mongo._client || Model._client`, resolves the database from `options.dbName || Mongo._dbName || Model._dbName || "test"`, and returns `client.db(dbName).collection(collectionName)` directly. That means `Mongo` works best after a normal `MongoClient.connect()` call has already wired `Mongo._client` and `_dbName`.

```js picker
import { MongoClient, Mongo } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app"
).connect();

try {
  const users = Mongo.collection("users");
  console.log(await users.findOne({ email: "a@example.com" }));
} finally {
  await client.close();
}
```

#### **2.4 Pattern D — Explicit client references for multi-client code**

In multi-client or multi-tenant processes, avoid relying on shared `Model` and `Mongo` defaults unless you intentionally want “last connected client wins” behavior.

`connect()` rewires `Model` and `Mongo` every time it succeeds. `Model.setClient()` also advances the shared client epoch, which invalidates cached collection handles. `Mongo` resolves from shared static state as well. So the most stable shape for multi-client code is explicit handle usage: `client.db(name).collection(name)` or explicit `{ client, dbName }` options where supported.

```js picker
const clientA = await new MongoClient("mongodb://localhost:27017/app_a").connect();
const clientB = await new MongoClient("mongodb://localhost:27017/app_b").connect();

const usersA = clientA.db("app_a").collection("users");
const usersB = clientB.db("app_b").collection("users");
```

> **Warning**
> This is one of the most important architectural boundaries in the module: `MongoClient.connect()` changes shared higher-level state, not just the instance that called it.

#### **2.5 Pattern E — Transaction-heavy code through command-level paths**

For transaction-sensitive code in this implementation, the most dependable route is:

1. `const session = client.startSession()`
2. `await session.withTransaction(...)`
3. inside the callback, use `db.command(...)` or `client.executeCommand(...)`

That recommendation is code-backed. `ClientSession.startTransaction()` flips `inTransaction`, sets `isStartingTransaction`, and increments `txnNumber`. `MongoClient.executeCommand()` is where `lsid`, `txnNumber`, `autocommit: false`, and the first-command `startTransaction: true` flag are actually injected. `Db.command()` forwards directly into that bridge. By contrast, `Collection.insertMany()` and `Collection._update()` do not visibly forward the caller’s original `options.session`; `insertMany()` calls `execute()` with only `{ documents, identifier }`, and `_update()` calls `execute(cmd)` with no passed options object at all.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();
const db = client.db("app");
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await db.command({
      update: "accounts",
      updates: [
        { q: { owner: "A" }, u: { $inc: { balance: -100 } }, multi: false, upsert: false },
        { q: { owner: "B" }, u: { $inc: { balance: 100 } }, multi: false, upsert: false }
      ],
      ordered: true
    }, { session });
  });
} finally {
  session.endSession();
  await client.close();
}
```

#### **2.6 Pattern F — Narrow watch scope by default**

`client.watch()` is the broadest watch shape in the codebase.

The client method itself is documented as cluster-wide and requiring admin privileges. `ChangeStream._initCursor()` confirms that: when the parent is a `MongoClient`, it sets `$changeStream.allChangesForCluster = true` and builds the underlying aggregation cursor against `admin.1`. Database-level and collection-level watch routes exist as narrower alternatives through `Db.watch()` and `Collection.watch()`.

```js picker
// Narrower and usually safer
const dbStream = client.db("app").watch();

// Broadest possible scope
const clusterStream = client.watch();
```

Also remember that `ChangeStream` is lazy: adding a `"change"` listener starts the stream automatically, while iterator usage starts it on first `next()`, `hasNext()`, or `for await...of`. The stream stores `resumeAfter || startAfter` as `resumeToken`, updates that token from `change._id`, and requires explicit `close()` when you are done.

---

### **3. Anti-Patterns to Avoid**

#### **3.1 Anti-pattern matrix**

| Anti-pattern                                                            | Why it is wrong in this implementation                                                      | Better pattern                                                               |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Calling `client.db()` before `connect()` and expecting the URL database | before `connect()`, `parsedUrl` is still `null`, so no-arg `db()` falls back to `"test"`    | connect first or pass an explicit DB name                                    |
| Treating `connect()` as idempotent                                      | there is no “already connected” guard; it creates a new pool and rewires helpers every time | connect once per instance                                                    |
| Passing `authSource` in `options` and expecting it to be used           | `connect()` reads `authSource` from the URI query string, not from `this.options`           | put `authSource` in the connection string                                    |
| Using `client.watch()` when you only need one DB or collection          | client watch is cluster-wide on `admin.1` with `allChangesForCluster`                       | use `db.watch()` or `collection.watch()`                                     |
| Assuming `client.close()` unwires `Model` / `Mongo`                     | it only closes the pool                                                                     | close the client, then explicitly rewire a new client when needed            |
| Assuming all collection convenience writes preserve `session`           | some helpers do not visibly forward the caller’s session/options path                       | use `db.command(...)` or `executeCommand(...)` for transaction-critical code |
| Logging `client.url` in production                                      | the constructor stores the full URL verbatim, and credentials are parsed from that URL      | log a redacted URL instead                                                   |

Those are all direct consequences of the visible source, not generalized driver advice.

#### **3.2 The “shared helper after shutdown” trap**

One subtle failure mode deserves special emphasis.

After `connect()`, `Model` and `Mongo` are globally wired to the client and default DB. After `close()`, the client’s pool is closed, but those helper globals are not automatically cleared. So helper resolution can still appear to work until the next actual operation tries to acquire a connection and fails through the pool path. `Mongo` and `Model` are therefore convenience layers over a runtime you still need to own explicitly.

#### **3.3 The “zero-sized pool” assumption**

Do not assume `minPoolSize: 0` or `maxPoolSize: 0` survives in this implementation.

`MongoClient.connect()` reads pool-size values with `||`, so zero is treated as “unset,” and `ConnectionPool` then normalizes the minimum with `Math.max(1, min)` and the maximum with `Math.max(this.minPoolSize, max)`. The effective minimum pool size is therefore at least `1` in the shown code path.

---

### **4. Production Checklist**

Use this checklist before you call the module “done” in an application.

#### **4.1 Startup checklist**

| Check                                    | Why                                                            |
| ---------------------------------------- | -------------------------------------------------------------- |
| Put the intended DB name in the URI path | `db()`, `Model`, and `Mongo` all benefit from the same default |
| Put `authSource` in the URI query string | that is where `connect()` actually reads it                    |
| Treat the connection URL as sensitive    | `MongoClient` stores it verbatim in `this.url`                 |
| Connect once during startup              | `connect()` creates the pool and rewires helpers               |

These all follow directly from the constructor and `connect()` logic.

#### **4.2 Runtime checklist**

| Check                                                                          | Why                                                      |
| ------------------------------------------------------------------------------ | -------------------------------------------------------- |
| Use explicit `client.db(name).collection(name)` in multi-client code           | avoids shared helper-state ambiguity                     |
| Use `db.command(...)` / `executeCommand(...)` for transaction-critical flows   | this is where transaction fields are definitely injected |
| Prefer `db.watch()` / `collection.watch()` unless cluster scope is intentional | `client.watch()` is admin-scoped and cluster-wide        |
| Reuse the connected client instead of reconnecting                             | preserves clearer lifecycle and helper behavior          |

These points are grounded in `MongoClient`, `Db`, `ChangeStream`, `Model`, and `Mongo` behavior.

#### **4.3 Shutdown checklist**

A safe shutdown sequence in this codebase is:

1. close change streams,
2. end sessions,
3. close the client.

That order matches resource ownership. `ChangeStream.close()` explicitly closes the underlying cursor and emits `"close"`. `ClientSession.endSession()` is best-effort and fire-and-forget. `MongoClient.close()` only closes the pool, and `ConnectionPool.close()` only destroys tracked connections and clears pool state.

```js picker
const stream = client.db("app").watch();
const session = client.startSession();

try {
  // work
} finally {
  await stream.close();
  session.endSession();
  await client.close();
}
```

> **Warning**
> Do not assume `await client.close()` closes streams or ends sessions for you. The code does not do that automatically.

---

### **5. Final Operational Rule**

The cleanest mental model for production is:

```text
MongoClient owns lifecycle
Db and Collection own scoped operations
ClientSession owns transaction state
ChangeStream owns watch lifecycle
Model and Mongo are shared convenience layers wired by connect()
```

That model is exactly what the source code expresses. `MongoClient` is the owner, `Db` is the scoped command hub, `ClientSession` carries transaction state, `ChangeStream` selects scope from its parent type, and `Model` / `Mongo` are helper layers whose defaults are changed by `connect()`.

`MongoClient` is therefore at its best when you use it deliberately:

* one owned lifecycle,
* clear scope selection,
* explicit transaction paths,
* narrow watch scope by default,
* and no reliance on shared helper globals where isolation matters.


