---
title:Quick Start
description: CHAPTER 4 — Quick Start, Bootstrapping, and First Working Patterns
section: rawmongo-mongo
docPath: rawmongo/mongo
category:Quick Start
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---


*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

This chapter shows the fastest safe way to start using `Mongo`, then walks through the first practical patterns you will actually use in an application: bootstrapping shared state, opening a raw collection, running basic CRUD, switching into the raw `QueryBuilder`, dropping to database-level commands, and bridging to `Model` when you want hydration instead of plain documents.

RawMongo re-exports `Mongo` from the package index, and the simplest bootstrap path is `MongoClient.connect()`, because that method wires both `Model` and `Mongo` and sets the default database name from the URL path or `"test"`.

> **✅ Confirmed**
>
> For most applications, the best first step is **not** `Mongo.setClient(...)` manually. It is:
>
> 1. create a `MongoClient`
> 2. `await client.connect()`
> 3. start using `Mongo.get(...)`, `new Mongo(...)`, or `Mongo.table(...)`

---

### **2. Quick Entry-Point Map**

`Mongo` is small, but the entrypoint you choose changes what you get back.

| Entry point                                     | Returns        | Best for                      |
| ----------------------------------------------- | -------------- | ----------------------------- |
| `new Mongo("users")`                            | `Collection`   | Minimal raw collection access |
| `Mongo.get("users")`                            | `Collection`   | Shared-state shortcut         |
| `Mongo.collection("users", { client, dbName })` | `Collection`   | Explicit overrides            |
| `Mongo.db("admin")`                             | `Db`           | Database-level commands       |
| `Mongo.table("users")`                          | `QueryBuilder` | Fluent raw querying           |

Those behaviors are direct consequences of `mongo.js`: the constructor returns `client.db(dbName).collection(collectionName)`, `db()` returns `client.db(name)`, and `table()` calls `.table()` on the returned collection.

---

### **3. Fastest Working Setup**

#### **3.1 Recommended happy path**

```js picker
import { MongoClient, Mongo } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const users = Mongo.get("users");

const created = await users.insertOne({
  email: "alice@example.com",
  active: true
});

const user = await users.findOne({ _id: created.insertedId });

console.log(user);

await client.close();
```

##### **What this does**

After `connect()`:

* `Mongo` already has a client
* the default db name is already set
* `Mongo.get("users")` returns a raw `Collection`
* `client.close()` closes the underlying pool

#### **3.2 Why this path is preferred**

It keeps the two higher-level access styles aligned:

* `Mongo` raw collection access
* `Model` model-aware access

That shared wiring happens automatically in `MongoClient.connect()`. If you later add models, you do not need a second bootstrap path for them.

---

### **4. Manual Wiring When You Need Explicit Control**

There are valid cases for bypassing `MongoClient.connect()` auto-wiring, especially in tests or custom bootstrap code.

```js picker
import { Mongo } from "#rawmongo";

// Assume `client` is already a compatible RawMongo client.
Mongo.setClient(client);
Mongo.setDbName("tenant_a");

const users = Mongo.get("users");
const doc = await users.findOne({ email: "alice@example.com" });
```

This works because `Mongo` stores two class-wide defaults:

* `Mongo._client`
* `Mongo._dbName`

and the constructor resolves them before falling back to `Model` state.

> **Warning**
>
> Manual `Mongo.setClient(...)` only configures `Mongo`.
> It does **not** configure `Model`. `Model` resolves its own client state through `this._client || Model._client`.

#### **4.1 Best explicit-override pattern**

When the override is local to one call site, prefer `Mongo.collection(name, options)` instead of mutating shared class state:

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "tenant_a"
});
```

That is clearer and safer than temporarily changing the global defaults for the class.

#### **4.2 Why `Mongo.get(name)` is not enough for overrides**

`Mongo.get(name)` accepts only the collection name.

```js picker
const users = Mongo.get("users"); // no options here
```

If you need a specific `client` or `dbName`, use `new Mongo(name, options)` or `Mongo.collection(name, options)` instead.

---

### **5. First Raw Collection Operations**

Once you have a collection, you are on the driver-facing path. The returned object is a real RawMongo `Collection`, so the methods come from `collection.js`, not from `Mongo` itself.

#### **5.1 Reads**

```js picker
const users = Mongo.get("users");

const total = await users.countDocuments({ active: true });
const oneUser = await users.findOne({ email: "alice@example.com" });
```

`Collection.find()` creates a `FindCursor`, `findOne()` uses `find(...).limit(1)` and closes the cursor, and `countDocuments()` issues a `count` command and returns `res.n`. `watch()` is also available at this level because you are holding a raw collection handle.

#### **5.2 Inserts**

```js picker
const users = Mongo.get("users");

const doc = { email: "alice@example.com" };
const res = await users.insertOne(doc);

console.log(res.insertedId);
console.log(doc._id); // same value
```

`insertOne()` delegates to `insertMany([doc])`. `insertMany()` assigns a new `_id` when it sees `undefined` or `null`, builds the command payload, and returns `{ acknowledged, insertedCount, insertedIds }`. Because `_id` is assigned directly onto each input document, the original document object is mutated in place.

> **Warning**
>
> Insert helpers here are **input-mutating** when `_id` is missing.
> That is real runtime behavior, not just a convenience comment.

#### **5.3 Updates**

```js picker
const users = Mongo.get("users");

const update = await users.updateOne(
  { email: "alice@example.com" },
  { $set: { active: false } }
);

console.log(update);
```

`updateOne()` and `updateMany()` both delegate to `_update(...)`, which normalizes the result into:

* `acknowledged`
* `modifiedCount`
* `upsertedId`
* `upsertedCount`
* `matchedCount`

#### **5.4 Deletes**

```js picker
const users = Mongo.get("users");

const result = await users.deleteOne({ email: "alice@example.com" });

console.log(result.deletedCount);
```

`deleteOne()` and `deleteMany()` both delegate to `_delete(...)`, which returns `{ acknowledged: true, deletedCount: res.n }`.

---

### **6. Starting a Fluent Raw Query with `Mongo.table()`**

`Mongo.table(name)` is the fastest path into the raw `QueryBuilder`.

```js picker
const user = await Mongo
  .table("users")
  .where("email", "alice@example.com")
  .first();

console.log(user);
```

That call chain works because:

1. `Mongo.table(name)` does `new Mongo(name).table()`
2. `Collection.table()` returns `new QueryBuilder(this)`
3. `QueryBuilder` defaults `modelClass = null` and `cache = null` in that constructor path

#### **6.1 What you can do immediately**

```js picker
const page = await Mongo
  .table("users")
  .where("active", true)
  .orderBy("createdAt", "desc")
  .paginate(20, 1);
```

`QueryBuilder` supports fluent filter, sort, limit, pagination, projection, and convenience retrieval helpers such as:

* `where(...)`
* `orWhere(...)`
* `whereIn(...)`
* `select(...)`
* `orderBy(...)`
* `first()`
* `pluck(...)`
* `paginate(...)`

#### **6.2 Builder writes are also available**

```js picker
await Mongo.table("users").insert({
  email: "bob@example.com",
  active: true
});

await Mongo
  .table("users")
  .where("active", false)
  .update({ reviewed: true });

await Mongo
  .table("users")
  .where("active", false)
  .delete();
```

At the builder level:

* `insert(data)` delegates to `collection.insertOne()` or `collection.insertMany()`
* `update(data)` delegates to `collection.updateMany(this._filter, { $set: data })`
* `delete()` delegates to `collection.deleteMany(this._filter)`

#### **6.3 Raw-builder return semantics**

This is the most important quick-start detail for `Mongo.table(...)`:

* `QueryBuilder.get()` hydrates only when `modelClass` is present
* `Mongo.table(...)` creates the builder without a model class
* so reads return plain documents, not `Model` instances

> **Tip**
>
> Treat `Mongo.table("users")` as a **raw fluent query surface**.
> Treat `User.query()` as a **model-aware fluent query surface**.

#### **6.4 Overriding client/db when you still want the builder**

`Mongo.table(name)` does not accept `{ client, dbName }`, but this pattern does:

```js picker
const builder = Mongo
  .collection("users", { client, dbName: "tenant_a" })
  .table();

const first = await builder.where("active", true).first();
```

That works because `Mongo.collection(...)` returns a `Collection`, and `Collection.table()` returns the raw `QueryBuilder`.

---

### **7. Database-Level Access with `Mongo.db(name)`**

Use `Mongo.db(name)` when the job is database-scoped rather than collection-scoped.

```js picker
const adminDb = Mongo.db("admin");
const ping = await adminDb.command({ ping: 1 });

console.log(ping);
```

`Mongo.db(name)` resolves the shared client and returns `client.db(name)`. In RawMongo, that gives you a `Db` instance. `Db.collection(name)` then returns a `Collection`, and `Db.command(command, options)` forwards to `client.executeCommand(this.databaseName, command, options)`.

#### **7.1 Example: db command + collection from the db handle**

```js picker
const db = Mongo.db("app");

await db.command({ ping: 1 });

const users = db.collection("users");
const activeCount = await users.countDocuments({ active: true });
```

This is useful when you want:

* database commands
* multiple collections from one explicit db handle
* db-level administration flows

> **Warning**
>
> `Mongo.db(name)` throws `Mongo: Client not connected.` when no client is available.

---

### **8. Bridging to the Model Layer**

`Mongo` and `Model` are adjacent, but they are not the same abstraction.

```js picker
import { MongoClient, Mongo, Model } from "#rawmongo";

class User extends Model {}

await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const rawUsers = User.native();
const hydratedUser = await User.query().where("active", true).first();
const rawUser = await Mongo.table("users").where("active", true).first();

console.log(rawUsers.collectionName);  // "users"
console.log(hydratedUser instanceof User); // true
console.log(rawUser instanceof User);      // false
```

`Model.native()` returns the model’s cached raw collection handle, while `Model.query()` creates `new QueryBuilder(this._collection(), this, this._cacheEngine())`. By contrast, `Mongo.table("users")` creates `new QueryBuilder(collection)` with no model class attached. That is why the first model query hydrates and the second raw query does not.

#### **8.1 Why the distinction matters**

Choose the entrypoint based on the thing you already know:

| You already know…   | Use     |
| ------------------- | ------- |
| the collection name | `Mongo` |
| the model class     | `Model` |

That keeps the code honest about whether it expects:

* raw documents
* hydrated model instances
* per-class cached collection handles
* model-aware cache integration

---

### **9. Real Integration Example: Migrations**

`Mongo` is not limited to request-time CRUD. The migration system uses it as a lightweight runtime bridge.

Inside `Migrator.run()`:

* `Mongo.table("migrations").pluck("migration")` reads applied migration names
* pending files are discovered from disk
* `Mongo.table("migrations").insert(...)` records completed migrations

That is a concrete example of the intended role of this module:

* lightweight
* collection-name-based
* fluent when convenient
* still close to raw driver semantics

```js picker
const ran = await Mongo.table("migrations").pluck("migration");

await Mongo.table("migrations").insert({
  migration: "20251218201938_create_sessions_table.js",
  batch: 1,
  ran_at: new Date()
});
```

---

### **10. Resource Ownership and Shutdown**

`Mongo` itself owns no sockets, no pool, and no teardown process. It only resolves a handle and returns it. Connection ownership remains with `MongoClient`, and shutdown happens through `client.close()`.

That means the safe lifecycle is:

```js picker
const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const users = Mongo.get("users");
  await users.insertOne({ email: "ops@example.com" });
} finally {
  await client.close();
}
```

> **Tip**
>
> When documenting or testing `Mongo`, always think in two layers:
>
> * `Mongo` resolves handles
> * `MongoClient` owns runtime resources

---

### **11. First-Step Checklist**

| Goal                   | Preferred pattern                               | Why                                     |
| ---------------------- | ----------------------------------------------- | --------------------------------------- |
| Fastest normal setup   | `await new MongoClient(url).connect()`          | Wires `Mongo` and `Model` together      |
| Raw collection access  | `Mongo.get("users")`                            | Smallest shared-state shortcut          |
| Per-call override      | `Mongo.collection("users", { client, dbName })` | Avoids mutating shared defaults         |
| Fluent raw query       | `Mongo.table("users")`                          | Returns raw `QueryBuilder`              |
| Database command       | `Mongo.db("admin").command({...})`              | Explicit db-level work                  |
| Hydrated model query   | `User.query()`                                  | Builder gets model class + cache engine |
| Raw model escape hatch | `User.native()`                                 | Direct collection handle                |
| Proper teardown        | `await client.close()`                          | `Mongo` does not close resources        |

---

### **12. Chapter Summary**

The quickest way to become productive with `Mongo` is to let `MongoClient.connect()` wire the runtime, then choose the narrowest entrypoint that matches the task:

* `Mongo.get(...)` for raw collection access
* `Mongo.collection(..., { client, dbName })` for explicit overrides
* `Mongo.table(...)` for raw fluent querying
* `Mongo.db(...)` for db-level commands

The biggest practical gotchas are also the simplest ones:

* `Mongo` returns raw driver objects
* `Mongo.table(...)` returns plain documents, not model instances
* insert helpers may mutate input documents by assigning `_id`
* closing the runtime is always the client’s job, not `Mongo`’s


