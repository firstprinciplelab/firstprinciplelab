---
title: Downstream Surface Map
description: CHAPTER 13 — Downstream Surface Map: What Each `Mongo` Entry Point Immediately Unlocks
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Downstream Surface Map
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

`Mongo` is small on purpose. Most of its practical power comes from the fact that it returns real downstream objects immediately:

* `Collection`
* `Db`
* `QueryBuilder`

This chapter maps those return paths in one place so you can answer a simple but important question:

> “After I call this `Mongo` method, what can I do next, and which module actually owns that behavior?”

That is the right way to reason about `mongo.js`. The facade is thin. The returned object is where the capability lives.

> **Warning**
>
> This chapter is intentionally focused on **what `Mongo` unlocks**, not on pretending that all of those methods belong to `Mongo` itself.
> After the handoff, you are using the downstream object’s API.

---

### **2. The Three Immediate Return Shapes**

#### **2.1 Entry-point map**

| `Mongo` entry point                             | Immediate return type | Real behavior lives in | Typical next call  |
| ----------------------------------------------- | --------------------- | ---------------------- | ------------------ |
| `new Mongo("users")`                            | `Collection`          | `collection.js`        | `findOne(...)`     |
| `Mongo.get("users")`                            | `Collection`          | `collection.js`        | `insertOne(...)`   |
| `Mongo.collection("users", { client, dbName })` | `Collection`          | `collection.js`        | `createIndex(...)` |
| `Mongo.db("app")`                               | `Db`                  | `db.js`                | `command(...)`     |
| `Mongo.table("users")`                          | `QueryBuilder`        | `builder.js`           | `where(...).get()` |

#### **2.2 Why this distinction matters**

These calls do not all give you the same kind of object.

```js picker
const users = Mongo.get("users");   // Collection
const db = Mongo.db("app");         // Db
const query = Mongo.table("users"); // QueryBuilder
```

So the next step is not “what can `Mongo` do now?”
The next step is “what can this returned object do now?”

---

### **3. What `new Mongo()`, `Mongo.get()`, and `Mongo.collection()` Unlock**

All three paths resolve a collection and return a raw `Collection`.

```js picker
const users = Mongo.get("users");
```

At that point, you are on the `Collection` surface.

#### **3.1 Collection capability table**

| Capability family                   | Immediate methods available                                                                                                                                                                                          |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reads                               | `find`, `findOne`, `aggregate`, `distinct`, `countDocuments`, `estimatedDocumentCount`, `count`, `exists`, `pluck`, `random`, `latest`, `oldest`, `findById`, `findBy`, `findAllBy`, `findByEmail`, `findByUsername` |
| Writes                              | `insertOne`, `insertMany`, `bulkWrite`, `updateOne`, `updateMany`, `replaceOne`, `upsert`, `deleteOne`, `deleteMany`, `remove`                                                                                       |
| Atomic single-document ops          | `findOneAndUpdate`, `findOneAndDelete`, `findOneAndReplace`, `findAndModify`                                                                                                                                         |
| Indexes                             | `createIndex`, `createIndexes`, `dropIndex`, `dropIndexes`, `listIndexes`, `indexInformation`, `getIndexes`, `hideIndex`, `unhideIndex`, `reIndex`                                                                   |
| Search indexes                      | `createSearchIndex`, `createSearchIndexes`, `dropSearchIndex`, `updateSearchIndex`, `listSearchIndexes`                                                                                                              |
| Observation                         | `watch`                                                                                                                                                                                                              |
| Collection management               | `validate`, `stats`, `isCapped`, `rename`, `renameCollection`, `drop`, `mapReduce`                                                                                                                                   |
| Size / diagnostic helpers           | `dataSize`, `storageSize`, `totalIndexSize`, `totalSize`, `latencyStats`, `explain`                                                                                                                                  |
| Sharding / admin-style passthroughs | `getShardDistribution`, `getShardVersion`, `analyzeShardKey`, `configureQueryAnalyzer`                                                                                                                               |
| Builder bridge                      | `table`, `query`                                                                                                                                                                                                     |
| Legacy bulk adapters                | `initializeOrderedBulkOp`, `initializeUnorderedBulkOp`                                                                                                                                                               |
| Batch helpers                       | `chunk`                                                                                                                                                                                                              |

> **Note**
>
> `Mongo.collection("users", { client, dbName })` only affects **which collection handle is returned**.
> It does not change the `Collection` API you receive.

---

#### **3.2 Common next-step patterns from the collection path**

##### **Direct raw read**

```js picker
const user = await Mongo.get("users").findOne({ email: "alice@example.com" });
```

##### **Direct raw write**

```js picker
await Mongo.get("users").insertOne({ email: "alice@example.com" });
```

##### **Atomic mutation**

```js picker
const updated = await Mongo.get("users").findOneAndUpdate(
  { email: "alice@example.com" },
  { $set: { active: true } },
  { returnDocument: "after" }
);
```

##### **Collection watch**

```js picker
const stream = Mongo.get("users").watch();
```

##### **Index management**

```js picker
await Mongo.get("users").createIndex({ email: 1 }, { unique: true });
```

##### **Bridge into fluent raw querying**

```js picker
const rows = await Mongo.get("users").table().where("active", true).get();
```

---

#### **3.3 Important collection-path notes**

##### **What is especially useful**

The collection path is the richest immediate surface that `Mongo` unlocks. It is the right place for:

* raw CRUD
* indexes
* change streams
* atomic find-and-modify operations
* lightweight admin-like collection utilities

##### **What it does not add**

It does not add model validation, model hydration, or model-aware caching. Those are separate behaviors that live above the raw collection layer.

> **Warning**
>
> Once you are on a `Collection`, you are outside the `Mongo` abstraction.
> Debug collection behavior in `collection.js`, not in `mongo.js`.

---

### **4. What `Mongo.db(name)` Unlocks**

`Mongo.db(name)` returns a raw `Db`.

```js picker
const db = Mongo.db("app");
```

This is the correct entrypoint when the job is database-scoped instead of collection-scoped.

#### **4.1 Db capability table**

| Capability family          | Immediate methods available                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Collection access          | `collection`, `getCollection`, `collections`                                                                       |
| Collection management      | `createCollection`, `dropCollection`, `renameCollection`, `createView`, `getCollectionInfos`, `getCollectionNames` |
| Database lifecycle         | `dropDatabase`, `stats`                                                                                            |
| Commands                   | `command`, `runCommand`, `executeDbAdminCommand`                                                                   |
| Admin bridge               | `admin`                                                                                                            |
| Index proxies              | `createIndex`, `createIndexes`, `dropIndex`, `dropIndexes`, `listIndexes`, `indexInformation`                      |
| User / auth helpers        | `addUser`, `removeUser`, `authenticate`, `logout`                                                                  |
| Observation                | `watch`                                                                                                            |
| Database aggregation       | `aggregate`                                                                                                        |
| Shell / context helpers    | `getMongo`, `getName`, `getSiblingDB`                                                                              |
| Profiling / diagnostics    | `listCommands`, `getProfilingStatus`, `setProfilingLevel`, `getLogComponents`, `setLogLevel`                       |
| Shell-only warning helpers | `printShardingStatus`, `commandHelp`                                                                               |

---

#### **4.2 Common next-step patterns from the db path**

##### **Database command**

```js picker
const ping = await Mongo.db("app").command({ ping: 1 });
```

##### **Get a collection from an explicit db**

```js picker
const users = Mongo.db("app").collection("users");
const count = await users.countDocuments({});
```

##### **Admin helper**

```js picker
const admin = Mongo.db("app").admin();
const info = await admin.serverStatus();
```

##### **Database watch**

```js picker
const stream = Mongo.db("app").watch();
```

##### **Database aggregation**

```js picker
const cursor = Mongo.db("admin").aggregate([
  { $currentOp: { allUsers: true, localOps: true } }
]);
```

##### **Switch to another sibling db**

```js picker
const configDb = Mongo.db("app").getSiblingDB("config");
```

---

#### **4.3 Important db-path notes**

##### **When this is the right layer**

Use `Mongo.db(name)` when you need:

* a database command
* several collections from one explicit db
* db-level aggregation
* db-level watching
* the `Admin` helper

##### **When it is not the right layer**

If the job is simply “work with collection `users`,” this is often more ceremony than you need:

```js picker
Mongo.db("app").collection("users")
```

In that case, `Mongo.get("users")` or `Mongo.collection("users", { client, dbName })` is usually the cleaner entrypoint.

> **Tip**
>
> Reach for `Db` when the **database name itself** is part of the operation.

---

### **5. What `Mongo.table(name)` Unlocks**

`Mongo.table(name)` returns a raw `QueryBuilder`.

```js picker
const query = Mongo.table("users");
```

This is a collection-backed fluent query path, not a model-backed one.

#### **5.1 QueryBuilder capability table**

| Capability family                 | Immediate methods available                                                                                                                    |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Projection                        | `select`, `addSelect`, `project`                                                                                                               |
| Filters                           | `where`, `orWhere`, `whereIn`, `whereNotIn`, `whereNull`, `whereNotNull`, `whereBetween`                                                       |
| Native modifiers                  | `hint`, `collation`, `comment`, `maxTimeMS`, `readConcern`, `cache`                                                                            |
| Ordering / range                  | `orderBy`, `latest`, `oldest`, `inRandomOrder`, `skip`, `offset`, `take`, `limit`                                                              |
| Retrieval                         | `get`, `first`, `firstOrFail`, `find`, `value`, `pluck`, `count`, `exists`, `doesntExist`, `paginate`, `chunk`, `lazy`, `chunkById`, `explain` |
| Joins / aggregation-style helpers | `join`, `leftJoin`                                                                                                                             |
| Writes                            | `insert`, `update`, `delete`, `increment`, `decrement`                                                                                         |
| Atomic passthroughs               | `findOneAndUpdate`, `findOneAndDelete`                                                                                                         |
| Debugging                         | `dump`, `dd`                                                                                                                                   |

> **Warning**
>
> `Mongo.table(name)` builds the builder from a raw collection only.
> That means the builder has **no model class** and **no cache engine** by default.

---

#### **5.2 Common next-step patterns from the builder path**

##### **Fluent raw query**

```js picker
const rows = await Mongo
  .table("users")
  .where("active", true)
  .orderBy("_id", "desc")
  .get();
```

##### **Single raw row**

```js picker
const row = await Mongo
  .table("users")
  .where("email", "alice@example.com")
  .first();
```

##### **Pagination**

```js picker
const page = await Mongo
  .table("users")
  .where("active", true)
  .paginate(20, 1);
```

##### **Set-based update**

```js picker
await Mongo
  .table("users")
  .where("active", false)
  .update({ reviewed: true });
```

##### **Batch processing**

```js picker
await Mongo
  .table("users")
  .where("active", true)
  .chunk(500, async (batch) => {
    for (const row of batch) {
      // process
    }
  });
```

##### **Join-style lookup**

```js picker
const orders = await Mongo
  .table("orders")
  .join("users", "user_id", "=", "_id")
  .get();
```

---

#### **5.3 Important builder-path notes**

##### **What you get**

This path gives you fluent composition with raw-document semantics.

##### **What you do not get**

This path does **not** give you:

* model hydration
* model validation
* model relationships
* model cache integration by default

##### **What that means in practice**

This:

```js picker
const row = await Mongo.table("users").where("active", true).first();
```

returns a plain document.

This:

```js picker
const user = await User.query().where("active", true).first();
```

returns a hydrated model instance.

> **Tip**
>
> `Mongo.table(...)` is best understood as a **raw fluent query surface**, not an ORM query surface.

---

### **6. Capability-First Decision Table**

Use this table when you know the next thing you need to do, but you are unsure which `Mongo` entrypoint should come first.

| You need to do this next                                                    | Start here                                      | Why                                |
| --------------------------------------------------------------------------- | ----------------------------------------------- | ---------------------------------- |
| run `findOne`, `insertOne`, `aggregate`, or `createIndex` on one collection | `Mongo.get("users")`                            | shortest path to `Collection`      |
| use a specific client or database for one collection                        | `Mongo.collection("users", { client, dbName })` | explicit per-call context          |
| run a database command                                                      | `Mongo.db("app")`                               | returns `Db` directly              |
| use `Admin` helpers                                                         | `Mongo.db("app").admin()`                       | `Admin` comes from `Db`            |
| start a fluent raw query                                                    | `Mongo.table("users")`                          | returns `QueryBuilder`             |
| paginate with builder syntax                                                | `Mongo.table("users")`                          | pagination lives on `QueryBuilder` |
| watch one collection                                                        | `Mongo.get("users").watch()`                    | `watch()` is on `Collection`       |
| watch one database                                                          | `Mongo.db("app").watch()`                       | `watch()` is on `Db`               |
| create a view                                                               | `Mongo.db("app").createView(...)`               | db-scoped operation                |
| validate or hydrate models                                                  | `Model` / `User.query()` / `User.create()`      | not a raw `Mongo` concern          |
| start a session                                                             | connected `MongoClient`                         | sessions are client-owned          |
| close the runtime                                                           | connected `MongoClient`                         | shutdown is client-owned           |

---

### **7. What None of the `Mongo` Entry Points Do Directly**

This is the hard boundary section.

#### **7.1 Not owned by `Mongo`**

| Concern                     | Where it actually belongs                  |
| --------------------------- | ------------------------------------------ |
| connecting to MongoDB       | `MongoClient.connect()`                    |
| closing runtime resources   | `MongoClient.close()`                      |
| creating sessions           | `MongoClient.startSession()`               |
| transaction lifecycle       | `ClientSession` + client command execution |
| validation and defaults     | `Model` + `Validator`                      |
| model hydration             | model-backed `QueryBuilder`                |
| model collection caching    | `Model._collection()`                      |
| cluster-wide change streams | `MongoClient.watch()`                      |

#### **7.2 Why this matters**

If a call site expects one of those behaviors, the fix is usually **not** to push harder on `Mongo`.
The fix is to move to the correct adjacent layer.

> **Warning**
>
> `Mongo` is the right abstraction only until the job clearly belongs to another object.

---

### **8. Canonical Mini-Playbooks**

#### **8.1 Raw collection infrastructure work**

Start at the collection path.

```js picker
const users = Mongo.get("users");

await users.createIndex({ email: 1 }, { unique: true });
const stats = await users.stats();
```

#### **8.2 Database command and admin work**

Start at the db path.

```js picker
const db = Mongo.db("app");
await db.command({ ping: 1 });

const admin = db.admin();
const databases = await admin.listDatabases();
```

#### **8.3 Fluent raw reporting query**

Start at the builder path.

```js picker
const rows = await Mongo
  .table("orders")
  .where("status", "paid")
  .orderBy("_id", "desc")
  .paginate(25, 1);
```

#### **8.4 Collection watch**

Start at the collection path, not the builder path.

```js picker
const stream = Mongo.get("users").watch();

stream.on("change", (change) => {
  console.log(change);
});
```

#### **8.5 Explicit per-call override plus fluent querying**

Start with `collection(...)`, then bridge into `.table()`.

```js picker
const rows = await Mongo
  .collection("users", { client, dbName: "tenant_a" })
  .table()
  .where("active", true)
  .get();
```

#### **8.6 Model-required workflow**

Leave `Mongo` entirely.

```js picker
const user = await User.query().where("email", "alice@example.com").first();
await User.create(payload);
```

---

### **9. Stable Usage Rules**

#### **9.1 Safe assumptions**

You can safely build application code around these usage rules:

| Rule                                                                                | Safe? | Reason                                    |
| ----------------------------------------------------------------------------------- | ----- | ----------------------------------------- |
| `Mongo.get()` / `new Mongo()` / `Mongo.collection()` lead to raw collection methods | Yes   | constructor returns a `Collection`        |
| `Mongo.db()` leads to db-scoped methods                                             | Yes   | returns a `Db`                            |
| `Mongo.table()` leads to fluent raw query methods                                   | Yes   | returns a raw `QueryBuilder`              |
| raw collection and raw builder paths bypass model semantics                         | Yes   | no model class is attached on those paths |
| explicit overrides belong on `Mongo.collection(name, { client, dbName })`           | Yes   | that is the per-call override entrypoint  |

#### **9.2 Unsafe assumptions**

Do **not** build long-term application logic around these assumptions:

| Unsafe assumption                                                 | Why it is unsafe                                                                |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| “I still have a `Mongo` instance after `new Mongo(...)`.”         | you do not                                                                      |
| “`Mongo.table()` should hydrate models.”                          | it does not by default                                                          |
| “`Mongo.setDbName()` is a safe request-scoped override.”          | it mutates shared class state                                                   |
| “Any advanced behavior I want should stay on the `Mongo` facade.” | many advanced behaviors belong to `Db`, `Collection`, `Model`, or `MongoClient` |

---

### **10. Chapter Summary**

This chapter reduces the module to its most practical truth:

* `Mongo` is the doorway
* `Collection`, `Db`, and `QueryBuilder` are the rooms

Use the doorway that matches the job:

* collection work → `Mongo.get(...)` or `Mongo.collection(...)`
* database work → `Mongo.db(...)`
* fluent raw querying → `Mongo.table(...)`

And once the handoff happens, reason about the returned object’s API, not about `Mongo` itself. That is the cleanest, most accurate way to use `src/rawmongo/orm/mongo.js` in production code.


