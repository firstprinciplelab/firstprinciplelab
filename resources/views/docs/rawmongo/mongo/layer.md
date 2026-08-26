---
title: Choosing the Right Layer
description: CHAPTER 12 — Choosing the Right Layer: `Mongo` vs `MongoClient`, `Db`, `Collection`, `QueryBuilder`, and `Model`
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Choosing the Right Layer
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

`Mongo` is easiest to use correctly when you treat it as one layer in a small stack of related abstractions rather than as a standalone mini-driver. This chapter explains exactly where `Mongo` sits relative to the adjacent RawMongo modules it depends on or hands off to:

* `MongoClient`
* `Db`
* `Collection`
* `QueryBuilder`
* `Model`
* `Validator`

The goal is simple: help you choose the right abstraction for each job without mixing responsibilities or assuming `Mongo` does more than it actually does.

> **Warning**
>
> `Mongo` is not a second ORM and not a connection manager.
> It is a raw-access facade that resolves runtime context and then hands you a downstream object immediately.

---

### **2. Why This Chapter Matters**

Most real mistakes with `Mongo` are not syntax mistakes. They are **layer mistakes**.

Typical examples:

* using `Mongo` when the code really needs `Model` validation
* using `Mongo.table(...)` and expecting hydrated model instances
* using `Mongo.setDbName(...)` in tenant-scoped request code
* debugging a collection problem as if it were a `Mongo` problem, even though the real behavior lives in `Collection`
* treating `new Mongo("users")` like a wrapper object instead of a `Collection`

This chapter gives a source-backed map of where each concern actually lives.

---

### **3. The Layer Map**

#### **3.1 High-level comparison table**

| Layer          | What it owns                                                          | What it returns or exposes                                 | Best use                             |
| -------------- | --------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------ |
| `MongoClient`  | connection, pool, sessions, cluster watch, command execution          | `Db`, sessions, cluster `ChangeStream`                     | bootstrap and runtime ownership      |
| `Mongo`        | client/db resolution and raw entrypoint shortcuts                     | `Collection`, `Db`, raw `QueryBuilder`                     | collection-name-based raw access     |
| `Db`           | db-scoped commands and db-level helpers                               | `Collection`, `Admin`, db `ChangeStream`, db aggregation   | explicit database work               |
| `Collection`   | raw CRUD, aggregation, indexes, collection helpers                    | cursors, results, `ChangeStream`, raw `QueryBuilder`       | direct driver-style collection work  |
| `QueryBuilder` | fluent query composition                                              | raw docs or hydrated models depending on constructor shape | ergonomic querying                   |
| `Model`        | validation/defaults path, hydration, model-centric collection caching | model-aware `QueryBuilder`, raw collection escape hatch    | application/domain-level data access |
| `Validator`    | schema enforcement and defaults application                           | validated document                                         | model validation path                |

#### **3.2 The shortest accurate mental model**

```text picker
MongoClient.connect()
      |
      |-- wires Model
      |-- wires Mongo
      v
Mongo
  |-- get(name)        -> Collection
  |-- collection(...)  -> Collection
  |-- db(name)         -> Db
  |-- table(name)      -> QueryBuilder(collection only)
      |
      +----------------------------+
                                   |
Model -----------------------------+
  |-- native() -> cached Collection
  |-- query()  -> QueryBuilder(collection, modelClass, cache)
  |-- create()/save() -> validate() -> Collection writes
```

> **Tip**
>
> The best way to read this stack is:
>
> * `MongoClient` owns runtime resources
> * `Mongo` chooses an entrypoint
> * downstream objects do the real work

---

### **4. `Mongo` vs `MongoClient`**

#### **4.1 What `MongoClient` adds that `Mongo` does not**

`MongoClient` owns the actual runtime:

* parsing the connection URL
* creating the connection pool
* connecting and closing
* session creation
* transaction-related command injection
* cluster-wide change streams
* low-level command execution

By contrast, `Mongo` owns none of those things.

##### **Use `MongoClient` when you need**

* `connect()`
* `close()`
* `startSession()`
* cluster-wide `.watch()`
* explicit runtime ownership

##### **Use `Mongo` when you already have or already wired a client**

* `Mongo.get("users")`
* `Mongo.collection("users", { client, dbName })`
* `Mongo.db("admin")`
* `Mongo.table("users")`

#### **4.2 The automatic wiring contract**

The most important integration point is `MongoClient.connect()`.

After a successful connection, it:

* calls `Model.setClient(this)`
* calls `Mongo.setClient(this)`
* computes the default db name from the URL path or `"test"`
* assigns that db name to `Model`
* calls `Mongo.setDbName(defaultDb)`

That is why this is the preferred bootstrap:

```js picker
import { MongoClient, Mongo } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const users = Mongo.get("users");
```

##### **Why this is the safest default**

It keeps the raw `Mongo` path and the model path aligned from the beginning.

> **Warning**
>
> `Mongo.setClient(client)` configures `Mongo`.
> It does **not** replace the full bootstrap behavior of `MongoClient.connect()`.

---

### **5. `Mongo` vs `Db`**

#### **5.1 What `Mongo.db(name)` really is**

`Mongo.db(name)` is the explicit database-selection escape hatch.

```js picker
const db = Mongo.db("admin");
```

That returns a raw `Db`, which is the right object for:

* database commands
* database-level aggregation
* database-level change streams
* `Admin` access
* sibling collection access from one explicit db handle

#### **5.2 When to stop at `Mongo` and when to keep going to `Db`**

##### **Stay at `Mongo` when**

the task starts from a collection name and needs one collection:

```js picker
const users = Mongo.get("users");
```

##### **Move to `Db` when**

the task is db-scoped:

```js picker
const appDb = Mongo.db("app");
await appDb.command({ ping: 1 });

const users = appDb.collection("users");
```

#### **5.3 Why `Mongo` exists at all if `Db` already does this**

Because many application call sites do not naturally start from a database object. They start from a collection name.

`Mongo` compresses this:

```js picker
client.db("app").collection("users")
```

into this:

```js picker
Mongo.get("users")
```

or, with overrides:

```js picker
Mongo.collection("users", { client, dbName: "app" })
```

> **Note**
>
> `Mongo` is convenience above `Db`, not a replacement for `Db`.

---

### **6. `Mongo` vs `Collection`**

#### **6.1 The most important fact in the whole module family**

`new Mongo("users")` returns a raw `Collection`.

That means almost every method people casually call “a Mongo method” is actually a `Collection` method after the constructor handoff.

##### **Example**

```js picker
const users = Mongo.get("users");

await users.insertOne({ email: "alice@example.com" });
await users.findOne({ email: "alice@example.com" });
await users.createIndex({ email: 1 }, { unique: true });
await users.watch();
```

All of those behaviors come from `Collection`, not from `Mongo`.

#### **6.2 What `Collection` adds beyond `Mongo`**

`Collection` is where the actual collection surface lives:

* `find()`
* `findOne()`
* `insertOne()`
* `insertMany()`
* `updateOne()`
* `updateMany()`
* `deleteOne()`
* `deleteMany()`
* `aggregate()`
* `watch()`
* `table()`
* index helpers
* search-index helpers
* atomic find-and-modify helpers
* batching helpers such as `chunk()`

`Mongo` does not wrap or rename those methods. It hands you the collection directly.

#### **6.3 Practical rule**

If you already have a `Collection`, you are past the `Mongo` layer.

```js picker
const users = Mongo.get("users");

// From here on, you are working with Collection semantics.
```

> **Tip**
>
> Debug `Mongo` only until the handoff is complete.
> After that, debug the returned `Collection`.

---

### **7. `Mongo` vs `QueryBuilder`**

#### **7.1 What `Mongo.table(name)` really does**

`Mongo.table("users")` is not a special ORM builder. It simply resolves a collection and then calls `.table()` on that collection.

```js picker
const builder = Mongo.table("users");
```

Under the hood, that becomes a raw builder constructed from the collection only.

#### **7.2 What that means for results**

Because the builder is created without a `modelClass` and without a cache engine:

* reads return plain documents
* `.cache(...)` does not become effective by default
* there is no model hydration on this path

##### **Example**

```js picker
const row = await Mongo
  .table("users")
  .where("active", true)
  .first();

console.log(row); // plain document
```

#### **7.3 When `Mongo.table(...)` is the right layer**

Use it when you want:

* fluent query composition
* collection-name-driven access
* raw documents
* readable admin/reporting code
* builder convenience without model semantics

##### **Good fit**

```js picker
const rows = await Mongo
  .table("orders")
  .where("status", "paid")
  .orderBy("_id", "desc")
  .paginate(25, 1);
```

#### **7.4 When it is the wrong layer**

Do not use `Mongo.table(...)` when the code needs:

* hydrated model instances
* model cache behavior
* model relationship usage
* validation/defaults before writes

That is the `Model` layer.

---

### **8. `Mongo` vs `Model`**

#### **8.1 The single clean distinction**

Use `Mongo` when the **collection name** is the primary fact.

Use `Model` when the **model class** is the primary fact.

That distinction holds up across almost every real code path.

#### **8.2 What `Model` adds beyond `Mongo`**

`Model` adds behavior that `Mongo` intentionally does not:

* validation through `Validator`
* defaults application through validation
* instance-level save/delete flows
* model hydration on reads
* model-aware `QueryBuilder`
* cache-engine injection into the builder
* per-subclass collection-handle caching
* accessors, mutators, JSON shaping, relationships, and related model behavior

#### **8.3 Side-by-side comparison**

| Concern                 | `Mongo` path           | `Model` path                               |
| ----------------------- | ---------------------- | ------------------------------------------ |
| entry fact              | collection name        | model class                                |
| raw collection access   | yes                    | yes via `native()`                         |
| validation/defaults     | no                     | yes in `save()` when schema exists         |
| read result shape       | raw docs               | model instances on model-aware query paths |
| collection caching      | no                     | yes, per subclass                          |
| cache engine on builder | no by default          | yes when configured                        |
| write convenience       | raw collection methods | `create()`, `save()`, `delete()`           |
| raw escape hatch        | already raw            | `native()`                                 |

#### **8.4 Example: same query, different layer**

##### **Raw**

```js picker
const rawUser = await Mongo
  .table("users")
  .where("email", "alice@example.com")
  .first();
```

##### **Model-aware**

```js picker
const user = await User
  .query()
  .where("email", "alice@example.com")
  .first();
```

##### **Difference**

The first returns a plain document.
The second returns a hydrated `User` instance.

#### **8.5 Example: same write, different guarantees**

##### **Raw**

```js picker
await Mongo.get("users").insertOne(payload);
```

##### **Model-aware**

```js picker
await User.create(payload);
```

##### **Difference**

The raw path inserts directly.
The model path creates a model instance, validates it, applies defaults through validation when schema exists, then saves it.

> **Warning**
>
> Raw `Mongo` writes bypass the model validation/defaults path entirely.

#### **8.6 Model-centric raw escape hatch**

When the model class is the natural entrypoint but you still need raw collection semantics, use:

```js picker
const users = User.native();
```

That gives you the raw `Collection` for the model while still following the model’s collection-resolution path.

##### **Why this matters**

It is often better than switching to `Mongo.get("users")` in model-heavy code, because the model layer already knows:

* which collection name to use
* which client to use
* which db name to use

---

### **9. `Mongo` vs `Validator` and Schema-Driven Behavior**

#### **9.1 `Mongo` does not invoke `Validator`**

`Validator` appears in the model layer, not in `mongo.js`.

That means this:

```js picker
await Mongo.get("users").insertOne(doc);
```

does not trigger schema validation or defaults application.

#### **9.2 Where validation actually happens**

Validation happens when `Model.validate()` is invoked, which occurs during model save flows.

##### **Example**

```js picker
const user = new User(doc);
await user.save();
```

That path can validate and apply defaults before the collection write occurs.

#### **9.3 Decision rule**

If the write must respect a model schema, use `Model`.

If the write is intentionally raw or infrastructure-like, use `Mongo`.

---

### **10. Migration Patterns Between Layers**

#### **10.1 Start raw, then move to fluent raw**

##### **Before**

```js picker
const users = Mongo.get("users");
const docs = await users.find({ active: true }).toArray();
```

##### **After**

```js picker
const docs = await Mongo
  .table("users")
  .where("active", true)
  .get();
```

##### **Why move**

You keep raw semantics but gain fluent readability.

---

#### **10.2 Start fluent raw, then move to model-aware**

##### **Before**

```js picker
const row = await Mongo
  .table("users")
  .where("email", email)
  .first();
```

##### **After**

```js picker
const user = await User
  .query()
  .where("email", email)
  .first();
```

##### **Why move**

You now want hydration, model semantics, or cache participation.

---

#### **10.3 Start model-aware, then drop to raw for a hot path**

##### **Before**

```js picker
const user = await User.query().where("_id", id).first();
```

##### **After**

```js picker
const users = User.native();
const user = await users.findOne({ _id: id });
```

##### **Why move**

You want the model’s collection resolution but need a lean raw collection read.

---

#### **10.4 Start at collection scope, then move to db scope**

##### **Before**

```js picker
const users = Mongo.get("users");
```

##### **After**

```js picker
const db = Mongo.db("app");
const users = db.collection("users");
```

##### **Why move**

You also need database commands, `Admin`, db watch, or multiple collections from one explicit db handle.

---

#### **10.5 Replace shared-state mutation with explicit override**

##### **Before**

```js picker
Mongo.setDbName("tenant_a");
const users = Mongo.get("users");
```

##### **After**

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "tenant_a"
});
```

##### **Why move**

Per-call overrides are safer in scoped or multi-tenant code.

---

### **11. Safe Mixed-Mode Architectures**

RawMongo supports using multiple layers in the same runtime, but the composition should be deliberate.

#### **11.1 Shared bootstrap, mixed access styles**

```js picker
const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const rawUsers = Mongo.get("users");
const hydratedUser = await User.query().where("active", true).first();
```

##### **Why this works**

The same `connect()` call wires both `Mongo` and `Model`.

---

#### **11.2 Raw ingest + model read**

```js picker
await Mongo.get("events").insertMany(batch);

const recent = await Event.query().orderBy("_id", "desc").paginate(50, 1);
```

##### **Why this can be reasonable**

The ingest path may intentionally stay raw and fast, while the read path uses model semantics for the application layer.

---

#### **11.3 Model writes + raw infrastructure operations**

```js picker
await User.create(payload);

const users = User.native();
await users.createIndex({ email: 1 }, { unique: true });
```

##### **Why this works**

The application write stays model-aware, while collection administration stays raw.

---

#### **11.4 Explicit db + raw collection + model query together**

```js picker
const db = Mongo.db("app");
await db.command({ ping: 1 });

const audit = db.collection("audit_logs");
await audit.insertOne({ kind: "healthcheck", at: new Date() });

const user = await User.query().where("email", "alice@example.com").first();
```

##### **Why this is valid**

Each line is using the layer that actually owns the relevant behavior.

---

### **12. Common Confusions and the Correct Layer**

| Confusion                                                                           | Correct answer                                                                        |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| “`Mongo` should validate this document for me.”                                     | No. That is the `Model` + `Validator` path.                                           |
| “`Mongo.table()` should give me model instances.”                                   | No. It builds a raw collection-backed `QueryBuilder`.                                 |
| “`Mongo` should close the runtime when I’m done.”                                   | No. `MongoClient.close()` owns shutdown.                                              |
| “`Mongo.get()` should be enough for tenant-scoped overrides.”                       | Not when you need explicit context. Use `Mongo.collection(name, { client, dbName })`. |
| “I already called `Mongo.setClient()`, so model queries should work too.”           | Not necessarily. `Model` resolves its own client state.                               |
| “Once I have `users = Mongo.get('users')`, I’m still working with `Mongo` methods.” | No. You are working with a `Collection`.                                              |
| “If I need admin commands, I should keep stretching `Mongo`.”                       | Usually no. Move to `Mongo.db(name)` and then `db.admin()` or `db.command(...)`.      |

---

### **13. Decision Matrix**

#### **13.1 Choose by the first thing you know**

| The first thing you know is…                         | Start here                                             |
| ---------------------------------------------------- | ------------------------------------------------------ |
| connection URL / runtime lifecycle                   | `MongoClient`                                          |
| database name                                        | `Mongo.db(name)`                                       |
| collection name                                      | `Mongo.get(name)` or `Mongo.collection(name, options)` |
| need for fluent raw querying                         | `Mongo.table(name)`                                    |
| model class                                          | `Model` / `User.query()` / `User.native()`             |
| need for validation/defaults                         | `Model`                                                |
| need for raw driver admin/index/change-stream access | `Collection` or `Db`                                   |

#### **13.2 Choose by the behavior you need**

| You need…                     | Best layer                         |
| ----------------------------- | ---------------------------------- |
| connection and teardown       | `MongoClient`                      |
| raw collection CRUD           | `Collection` via `Mongo`           |
| raw fluent filters            | `QueryBuilder` via `Mongo.table()` |
| hydrated records              | `Model.query()`                    |
| validated model writes        | `Model.create()` / `save()`        |
| explicit db commands          | `Db`                               |
| server/admin helpers          | `Admin` via `Db.admin()`           |
| collection change streams     | `Collection.watch()`               |
| db change streams             | `Db.watch()`                       |
| transaction/session ownership | `MongoClient` + `ClientSession`    |

---

### **14. Chapter Summary**

`Mongo` is most useful when you stop asking it to be everything.

It is not trying to replace:

* `MongoClient` for runtime ownership
* `Db` for database-scoped work
* `Collection` for real raw operations
* `QueryBuilder` for fluent queries
* `Model` for validation, hydration, and model-centric behavior

Instead, it gives you a clean collection-name-based bridge into those deeper layers.

The practical rule is:

* bootstrap with `MongoClient`
* choose `Mongo` when the collection name is your starting point
* switch to `Db`, `Collection`, `QueryBuilder`, or `Model` as soon as the job clearly belongs there

That is the intended architecture of `mongo.js`, and using it that way keeps the code predictable, explicit, and easy to maintain.


