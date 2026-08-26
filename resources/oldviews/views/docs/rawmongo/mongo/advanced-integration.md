---
title: Advanced Integration
description: CHAPTER 11 — Advanced Integration: Change Streams, Sessions, Atomic Operations, and Admin Escape Hatches
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Advanced Integration
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

`Mongo` is intentionally tiny, but that small facade unlocks a surprisingly large part of RawMongo’s driver surface because it returns raw downstream objects immediately. Once you call `Mongo.get("users")`, `Mongo.collection("users", ...)`, or `Mongo.db("app")`, you are no longer limited to simple CRUD. You can use change streams, explicit database commands, atomic single-document mutations, index management, and, with care, session-aware command execution.

This chapter covers those advanced capabilities from the perspective of the `Mongo` module: what `Mongo` exposes directly, what it unlocks indirectly through `Collection` and `Db`, and where the current code has important option-forwarding boundaries.

> **Warning**
>
> `Mongo` itself does **not** implement sessions, transactions, or change-stream machinery. It exposes those capabilities only because it returns raw `Collection` and `Db` objects that do.

---

### **2. Capability Map**

| Goal                                 | Best entrypoint                                                     | Immediate return type | Why this path exists                                               |
| ------------------------------------ | ------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------ |
| Watch changes on a collection        | `Mongo.get("users")`                                                | `Collection`          | `Collection.watch()` returns a `ChangeStream`                      |
| Watch changes on a database          | `Mongo.db("app")`                                                   | `Db`                  | `Db.watch()` returns a `ChangeStream`                              |
| Watch changes across the cluster     | connected `MongoClient`                                             | `MongoClient`         | `MongoClient.watch()` is client-level, not a `Mongo` facade method |
| Run explicit DB commands             | `Mongo.db("app")`                                                   | `Db`                  | `Db.command()` forwards directly to `client.executeCommand(...)`   |
| Run admin commands                   | `Mongo.db("app").admin()`                                           | `Admin`               | exposes `ping()`, `serverStatus()`, `listDatabases()`, and more    |
| Do atomic find-and-modify operations | `Mongo.get("users")`                                                | `Collection`          | raw collection exposes `findOneAndUpdate()` / `findOneAndDelete()` |
| Manage indexes                       | `Mongo.get("users")`                                                | `Collection`          | raw collection exposes index helpers                               |
| Start a raw fluent query             | `Mongo.table("users")`                                              | `QueryBuilder`        | builder path for raw docs, not model hydration                     |
| Use transactions safely              | connected `MongoClient` + `Mongo.db(...).command(..., { session })` | `MongoClient`, `Db`   | proven session propagation path in current code                    |

> **Tip**
>
> The advanced rule is simple: use `Mongo` to get the right downstream object first, then use that object’s native capability.

---

### **3. Change Streams and Live Observation**

#### **3.1 Collection-level change streams**

Because `Mongo.get("users")` returns a raw `Collection`, you can call `.watch()` on it immediately.

```js picker
const users = Mongo.get("users");
const stream = users.watch();
```

That returns a `ChangeStream`, not a cursor or array.

##### **Why it exists**

This is the direct collection-level live-update path. It is the right choice when the scope is one collection and you want to observe inserts, updates, deletes, and related change events for that collection.

##### **How the stream is initialized**

`Collection.watch(pipeline = [], options = {})` returns `new ChangeStream(this, pipeline, options)`. The `ChangeStream` constructor stores the parent object, the pipeline, the options, and a `resumeToken` seeded from `options.resumeAfter` or `options.startAfter` when provided.

---

#### **3.2 Database-level change streams**

`Mongo.db("app")` returns a raw `Db`, and `Db.watch()` is available there too.

```js picker
const dbStream = Mongo.db("app").watch();
```

##### **Why this path exists**

Use database-level watching when the scope is broader than one collection but narrower than the whole cluster.

##### **Implementation shape**

For a `Db` parent, the change stream builds a database-level aggregation cursor using a namespace shaped like:

```txt
<database>.1
```

and passes `aggregate: 1` in the aggregation options.

---

#### **3.3 Cluster-level change streams**

This is **not** a `Mongo` facade method, but it is part of the advanced surface around the module.

```js picker
const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const clusterStream = client.watch();
```

##### **Why it matters here**

`Mongo` does not expose cluster-wide watching itself, but Chapter 11 is about the advanced capabilities you reach once RawMongo is wired. Cluster watch belongs to the adjacent `MongoClient` layer.

##### **Implementation detail**

When the parent is a `MongoClient`, the change stream injects:

```js picker
allChangesForCluster: true
```

into the `$changeStream` stage and runs the aggregation against the `admin` database with `aggregate: 1`.

---

#### **3.4 Two supported consumption modes**

The `ChangeStream` class supports both:

* evented consumption
* async iteration

##### **Evented usage**

```js picker
const stream = Mongo.get("users").watch();

stream.on("change", (change) => {
  console.log("change:", change);
});

stream.on("error", (err) => {
  console.error(err);
});
```

##### **Async iterator usage**

```js picker
const stream = Mongo.db("app").watch();

for await (const change of stream) {
  console.log(change);
}
```

##### **Why both exist**

The code is explicitly designed to support both styles:

* `stream.on("change", ...)`
* `await stream.next()`
* `for await (const change of stream)`

##### **Important runtime behavior**

Adding a `"change"` listener triggers automatic cursor initialization and event streaming through the `newListener` hook. If you want pull-style control instead, use `next()`, `hasNext()`, or `for await`.

---

#### **3.5 Resume token behavior**

The change stream keeps a `resumeToken` internally.

##### **Seed sources**

At construction time, it uses:

* `options.resumeAfter`
* or `options.startAfter`

if either was provided.

##### **Update behavior**

After every successful `next()`, if the change document has an `_id`, the stream updates `resumeToken = change._id`.

##### **Operational meaning**

That makes the stream capable of resuming from the latest observed token, as long as your surrounding application persists and reuses that token appropriately.

---

#### **3.6 Closing behavior**

```js picker
await stream.close();
```

`close()`:

* marks the stream as closed
* closes the underlying cursor if one exists
* emits a `"close"` event

This is the correct cleanup path for a long-running watcher.

> **Warning**
>
> `Mongo` itself still owns no cleanup lifecycle. The cleanup belongs to the returned `ChangeStream` or the connected `MongoClient`.

---

### **4. Sessions and Transactions**

#### **4.1 `Mongo` is not the session owner**

The session API belongs to `MongoClient`, not to `Mongo`.

```js picker
const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const session = client.startSession();
```

##### **Why this matters**

You cannot do this:

```js picker
Mongo.startSession();
```

There is no such API on the `Mongo` facade.

---

#### **4.2 Session lifecycle that the code actually proves**

A `ClientSession` supports:

* `startTransaction(options = {})`
* `commitTransaction()`
* `abortTransaction()`
* `withTransaction(fn, options = {})`
* `endSession()`

##### **What `withTransaction()` does**

It:

1. starts a transaction
2. runs your callback
3. commits on success
4. aborts on failure if still in a transaction

##### **What `endSession()` does**

It sends an `endSessions` command to the `admin` database in fire-and-forget style and ignores errors on that cleanup path.

---

#### **4.3 How transaction fields are injected**

The session-aware logic lives in `MongoClient.executeCommand(dbName, command, options = {})`.

When `options.session` exists, RawMongo injects:

* `lsid`
* `txnNumber`
* `autocommit: false`
* `startTransaction: true` on the first transactional command only

That is the actual mechanism that makes transactions work in this codebase.

> **Note**
>
> Session support is not determined by “does this method accept an `options` object?”
> It is determined by whether the code path eventually passes `options.session` into `client.executeCommand(...)`.

---

#### **4.4 Session propagation matrix**

This is one of the most important advanced-reference tables for the module family.

| Path                                                              | `options.session` reaches `client.executeCommand(...)` as execute options? | Notes                                                                              |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `Mongo.db("app").command(cmd, { session })`                       | Yes                                                                        | safest raw command path for transaction-aware work                                 |
| `Mongo.db("app").admin().command(cmd, { session })`               | Yes                                                                        | admin path forwards options correctly                                              |
| `Mongo.get("users").find(filter, { session })`                    | Yes                                                                        | cursor stores options and forwards them during execution                           |
| `Mongo.get("users").aggregate(pipeline, { session })`             | Yes                                                                        | aggregation cursor forwards options during execution                               |
| `Mongo.get("users").findOne(filter, { session })`                 | Yes                                                                        | implemented via `find(...).limit(1)` cursor path                                   |
| `Mongo.table("users")...`                                         | No public session API                                                      | builder has no public `.session(...)` method                                       |
| `Mongo.get("users").insertOne(doc, { session })`                  | No proven execute-options forwarding                                       | `insertMany()` only passes `{ documents, identifier }` as execute options          |
| `insertMany()`, `updateOne()`, `updateMany()`, `replaceOne()`     | No proven execute-options forwarding                                       | command is executed without passing the original options object as execute options |
| `deleteOne()`, `deleteMany()`                                     | No proven execute-options forwarding                                       | same limitation                                                                    |
| `findOneAndUpdate()`, `findOneAndDelete()`, `findOneAndReplace()` | No proven execute-options forwarding                                       | options are merged into command body, not passed as execute options                |
| `distinct()`, `countDocuments()`                                  | No proven execute-options forwarding                                       | options are merged into command body, not passed as execute options                |

> **Warning**
>
> The code path that injects `lsid` and transaction fields is reached only when `options.session` is passed as **execute options** to `client.executeCommand(...)`. Several collection convenience methods do not currently do that.

---

#### **4.5 Safe transaction pattern in current code**

For transaction-sensitive writes, the most defensible path is raw `Db.command(...)` with `{ session }`.

```js picker
import {ObjectId} from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    const db = Mongo.db("app");
    const _id = new ObjectId();

    await db.command({
      insert: "users",
      documents: [{ _id, email: "alice@example.com", active: true }]
    }, { session });

    await db.command({
      update: "users",
      updates: [
        {
          q: { _id },
          u: { $set: { verified: true } },
          multi: false,
          upsert: false
        }
      ]
    }, { session });
  });
} finally {
  session.endSession();
  await client.close();
}
```

##### **Why this is the recommended advanced path**

It uses a code path where session propagation is clearly wired:

* `Db.command(..., { session })`
* `MongoClient.executeCommand(...)`
* transaction fields injected automatically

##### **What to avoid for strict transactional guarantees**

Avoid assuming collection convenience writes are transaction-aware just because they accept an `options` parameter. In the current code, many of those methods do not forward the options object as execute options.

---

### **5. Atomic Single-Document Operations**

#### **5.1 Raw collection operations**

Because `Mongo.get("users")` returns a `Collection`, you can use the atomic helpers directly:

* `findOneAndUpdate(filter, update, options)`
* `findOneAndDelete(filter, options)`
* `findOneAndReplace(filter, replacement, options)`

##### **Example**

```js picker
const users = Mongo.get("users");

const after = await users.findOneAndUpdate(
  { email: "alice@example.com" },
  { $set: { active: true } },
  { returnDocument: "after" }
);

console.log(after);
```

##### **Why this path exists**

These are the single-document mutation helpers for “change something and return the affected document” workflows.

---

#### **5.2 Supported options proven by code**

##### **For `findOneAndUpdate()`**

| Option                    | Meaning in current code                                       |
| ------------------------- | ------------------------------------------------------------- |
| `returnDocument: "after"` | sets `new: true` in the command                               |
| `projection`              | mapped to `fields`                                            |
| `sort`                    | forwarded into the command                                    |
| `upsert`                  | converted to boolean and forwarded                            |
| `includeResultMetadata`   | returns the full command response instead of only `res.value` |
| other fields              | merged into the command object                                |

##### **For `findOneAndDelete()`**

| Option                  | Meaning in current code                                       |
| ----------------------- | ------------------------------------------------------------- |
| `projection`            | mapped to `fields`                                            |
| `sort`                  | forwarded into the command                                    |
| `includeResultMetadata` | returns the full command response instead of only `res.value` |
| other fields            | merged into the command object                                |

> **Note**
>
> `findOneAndReplace()` is not separately implemented. It is an alias to `findOneAndUpdate(filter, replacement, options)`.

---

#### **5.3 Returning metadata instead of just the document**

```js picker
const result = await Mongo.get("users").findOneAndUpdate(
  { email: "alice@example.com" },
  { $set: { active: true } },
  { includeResultMetadata: true, returnDocument: "after" }
);

console.log(result);
```

##### **Why this matters**

This is the advanced path when you need the full command result instead of just the returned document value.

---

#### **5.4 Builder passthroughs**

`QueryBuilder` also exposes:

* `findOneAndUpdate(...)`
* `findOneAndDelete(...)`

##### **Raw builder example**

```js picker
const doc = await Mongo
  .table("users")
  .where({ email: "alice@example.com" })
  .findOneAndUpdate(
    { $set: { active: true } },
    { returnDocument: "after" }
  );
```

##### **Behavior difference**

On a raw `Mongo.table(...)` builder, the result is a plain document.

On a model-backed builder such as `User.query()`, the returned document is hydrated into a model instance when a result exists.

##### **Why this distinction matters**

This is another example of the `Mongo` path being raw by design, while the `Model` path adds model semantics on top of the same underlying collection capability.

---

### **6. Index and Search-Index Management**

#### **6.1 Standard collection indexes**

Since `Mongo.get("users")` returns a raw `Collection`, index helpers are immediately available.

##### **Common methods**

* `createIndex(keys, options = {})`
* `createIndexes(indexSpecs, options = {})`
* `dropIndex(indexName, options = {})`
* `dropIndexes(options = {})`
* `listIndexes(options = {})`
* `indexInformation(options = {})`
* `hideIndex(indexName)`
* `unhideIndex(indexName)`

##### **Example**

```js picker
const users = Mongo.get("users");

await users.createIndex({ email: 1 }, { unique: true });

const indexes = await users.listIndexes();
console.log(indexes);

await users.hideIndex("email_1");
await users.unhideIndex("email_1");
```

##### **Why these exist on the raw path**

Index management is collection-level infrastructure work. Returning a raw `Collection` makes those capabilities available without needing a second admin wrapper around collections.

---

#### **6.2 Important naming behavior in `createIndexes()`**

`Collection.createIndexes(...)` delegates to `Db.createIndexes(...)`.

When an index spec has no `name`, RawMongo generates one from the key pattern and assigns it back onto the spec object.

##### **Example**

```js picker
const specs = [
  { key: { email: 1 }, unique: true }
];

await Mongo.get("users").createIndexes(specs);

console.log(specs[0].name); // "email_1"
```

##### **Why this matters**

The spec objects are not treated as immutable in that path. Missing index names are filled in by mutating the provided spec objects.

---

#### **6.3 Search-index helpers**

The raw collection path also exposes Atlas Search-oriented helpers:

* `createSearchIndex(description)`
* `createSearchIndexes(descriptions)`
* `dropSearchIndex(name)`
* `updateSearchIndex(name, definition)`
* `listSearchIndexes(options = {})`

##### **Safe example shape**

```js picker
const users = Mongo.get("users");

const descriptions = [
  searchIndexDescriptionA,
  searchIndexDescriptionB
];

await users.createSearchIndexes(descriptions);

const searchIndexes = await users.listSearchIndexes();
console.log(searchIndexes);
```

##### **Implementation note**

`listSearchIndexes()` uses an aggregation pipeline with the `$listSearchIndexes` stage and returns `.toArray()`.

> **Warning**
>
> The module forwards the search-index description objects you provide. It does not validate or normalize their internal schema in `mongo.js`.

---

### **7. Database and Admin Escape Hatches**

#### **7.1 Explicit database commands**

`Mongo.db("app")` is the correct entrypoint when your work is database-scoped rather than collection-scoped.

```js picker
const db = Mongo.db("app");
const stats = await db.command({ dbStats: 1 });

console.log(stats);
```

##### **Why this matters**

This is the clean escape hatch for raw database commands without manually reaching through a client or collection.

---

#### **7.2 Database-level aggregation**

`Db.aggregate(pipeline, options = {})` exists for database-level aggregation use cases.

```js picker
const cursor = Mongo.db("admin").aggregate([
  { $currentOp: { allUsers: true, localOps: true } }
]);

for await (const row of cursor) {
  console.log(row);
}
```

##### **Why it exists**

This is the database-level aggregation path for commands that conceptually aggregate over the database rather than over a single collection.

---

#### **7.3 Admin helper access**

A `Db` can produce an `Admin` helper.

```js picker
const admin = Mongo.db("app").admin();

console.log(await admin.ping());
console.log(await admin.listDatabases());
```

##### **Available helper methods**

The `Admin` class exposes:

* `command(command, options = {})`
* `buildInfo(options = {})`
* `serverStatus(options = {})`
* `ping(options = {})`
* `listDatabases(options = {})`
* `replSetGetStatus(options = {})`
* `validateCollection(collectionName, options = {})`

##### **Why this is useful**

It separates “I need a database handle” from “I need server/admin commands.”

---

#### **7.4 Important `validateCollection()` nuance**

Most `Admin` methods execute against the `admin` database, but `validateCollection(collectionName, options)` is a special case in the current code.

##### **Actual behavior**

It executes against the parent database name:

```js picker
this.db.client.executeCommand(this.db.databaseName, cmd, options)
```

not forcibly against `"admin"`.

##### **Why this matters**

That is a real, source-backed nuance. If you use `admin.validateCollection("users")`, the validation command runs against the database that produced the `Admin` instance.

---

### **8. Choosing the Right Advanced Path**

| You need to…                                       | Use this path                               | Reason                                     |
| -------------------------------------------------- | ------------------------------------------- | ------------------------------------------ |
| observe one collection live                        | `Mongo.get("users").watch()`                | collection-scoped change stream            |
| observe one database live                          | `Mongo.db("app").watch()`                   | db-scoped change stream                    |
| observe the cluster live                           | connected `MongoClient.watch()`             | cluster-wide change stream is client-level |
| run a transaction-safe raw write flow              | `Mongo.db("app").command(..., { session })` | proven session propagation path            |
| do a one-document atomic update and return the doc | `Mongo.get("users").findOneAndUpdate(...)`  | direct collection atomic helper            |
| manage indexes on a named collection               | `Mongo.get("users").createIndex(...)`       | raw collection surface                     |
| call admin APIs                                    | `Mongo.db("app").admin()`                   | explicit admin helper                      |
| stay fluent but raw                                | `Mongo.table("users")`                      | raw `QueryBuilder`, not hydration          |

> **Tip**
>
> For advanced work, prefer the most explicit path available:
>
> * `Collection` for collection-scoped infrastructure and atomic ops
> * `Db` for commands and transaction-safe raw command execution
> * `Admin` for server/admin helpers
> * `MongoClient` for sessions and cluster-wide watching

---

### **9. Chapter Summary**

The `Mongo` module stays small by design, but it opens a wide advanced surface because it returns raw downstream objects immediately.

The most important advanced facts are:

* collection-level change streams come from `Mongo.get(...).watch()`
* database-level change streams come from `Mongo.db(...).watch()`
* cluster-wide watching belongs to `MongoClient.watch()`
* sessions and transactions belong to `MongoClient.startSession()` and `ClientSession`
* transaction field injection happens only when `options.session` reaches `client.executeCommand(...)`
* several collection convenience methods do **not** currently forward execute options in that way
* atomic find-and-modify helpers are available directly on the raw collection path
* index, search-index, database-command, and admin-helper access all become available as soon as `Mongo` hands you the correct downstream object

That is the advanced value of this module: **it is a small facade with a large escape-hatch surface.**


