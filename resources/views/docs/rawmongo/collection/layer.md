---
title: Choosing the Right Layer
description: CHAPTER 12 — Choosing the Right Layer, Avoiding API Traps & Safe Migration Paths
section: rawmongo-collection
docPath: rawmongo-collection
category: Choosing the Right Layer
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`Collection` is the raw collection-centered hub of RawMongo, but it does not live alone. `MongoClient.connect()` auto-wires both `Model` and `Mongo` to the same client and default database, `Mongo.collection(name)` returns a real raw `Collection`, `Model.native()` returns a cached raw `Collection`, `Collection.table()` returns a `QueryBuilder` with no model class, and `Model.query()` returns a `QueryBuilder` with the model class and cache engine attached. This chapter explains how to choose among those layers without accidentally crossing into different semantics just because two APIs have similar names.     

### **1. Decision Guide: Which Entry Point Should You Use?**

#### **1.1 Layer selection matrix**

| Need                                                             | Best entry point                                | Why it fits                                                                     | Main trade-off                                                   |
| ---------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Explicit raw collection handle with no global coupling           | `db.collection("users")`                        | Direct, local, driver-style context                                             | You manage abstraction boundaries yourself                       |
| Shell-style access after global bootstrapping                    | `Mongo.collection("users")`                     | Short and convenient; returns the same raw `Collection` type                    | Relies on globally configured client/db                          |
| Fluent querying over raw documents                               | `collection.table()` or `collection.query()`    | Gives you `QueryBuilder` ergonomics without switching to ORM hydration          | Results stay raw unless another layer hydrates them              |
| Fluent querying that returns model instances                     | `Model.query()`                                 | Builder is created with `modelClass` and cache engine                           | You are now operating at the model layer                         |
| Mostly model-driven code with occasional raw-driver escape hatch | `Model.native()`                                | Keeps ORM ergonomics while exposing the underlying raw `Collection` when needed | Easy to blur layer boundaries if overused                        |
| Short CLI / tooling code that wants mongosh-like ergonomics      | `Mongo.collection(name)` or `Mongo.table(name)` | Matches the intended “native driver replica” / shell-like facade style          | Less explicit than passing `Db` or `Collection` handles directly |

This matrix is not theoretical. `Db.collection()` constructs `new Collection(this, name, options)`, `Mongo.collection()` resolves client/db and returns `client.db(dbName).collection(collectionName)`, `Collection.table()` returns `new QueryBuilder(this)`, and `Model.query()` returns `new QueryBuilder(this._collection(), this, this._cacheEngine())`. `Model.native()` is just a public escape hatch over the cached raw collection handle.     

#### **1.2 The practical rule**

Use `Collection` when you care most about exact driver-facing behavior.
Use `Collection.table()` when you want fluent filtering and pagination but still want raw documents.
Use `Model.query()` when you want fluent querying plus model hydration.
Use `Mongo.collection()` only when global wiring is acceptable and the shorter call site is worth the implicit dependency.   

---

### **2. Same-Sounding APIs, Different Semantics**

One of the easiest ways to misuse RawMongo is to assume that similarly named methods across `Collection`, `QueryBuilder`, `Mongo`, and `Model` all mean the same thing. They do not.

#### **2.1 `latest()` and `oldest()` do not mean one thing everywhere**

##### **Collection helpers**

```js picker
await collection.latest(10);
await collection.oldest(10);
```

These are collection convenience helpers that sort by `_id` descending or ascending and then materialize with `.toArray()`. 

##### **Model helpers**

```js picker
await User.latest(10);
await User.oldest(10);
```

These delegate to the underlying collection helpers and then hydrate the returned documents into model instances. That means they still use `_id` ordering, not a timestamp column.  

##### **Builder helpers**

```js picker
await User.query().latest().get();
await collection.table().oldest().get();
```

`QueryBuilder.latest(column = "createdAt")` and `oldest(column = "createdAt")` are builder ordering helpers, and their default column is `createdAt`, not `_id`. 

> **Warning**
> `Collection.latest()` and `Model.latest()` are `_id`-based convenience helpers.
> `QueryBuilder.latest()` is a builder sort helper whose default column is `createdAt`.
> Those names look aligned, but the semantics are different.   

#### **2.2 `find()` also changes meaning by layer**

##### **Collection**

```js picker
const cursor = collection.find({ active: true });
```

This always returns a raw `FindCursor`. It is a lazy driver read path, not an ORM finder. 

##### **Model**

```js picker
await User.find("507f1f77bcf86cd799439011");
const cursor = User.find({ active: true });
```

`Model.find(arg, options)` is overloaded:

* if `arg` is a string or `ObjectId`, it uses the ORM-style query path
* if `arg` is a filter object, it returns the raw collection cursor path

That makes `Model.find()` convenient, but also easy to misunderstand if you expect one stable return type. 

> **Note**
> When you want hydrated results for filter-based reads, prefer `Model.query().where(...).get()` or `first()`. Use `Model.find(filter)` only when you intentionally want raw cursor behavior.  

#### **2.3 `table()` is fluent, but not model-aware**

```js picker
const qb = collection.table();
```

This builds `new QueryBuilder(this)` at the collection layer. The `QueryBuilder` constructor defaults `modelClass = null`, so fluent results remain raw documents by default.  

By contrast:

```js picker
const qb = User.query();
```

This builds `new QueryBuilder(this._collection(), this, this._cacheEngine())`, which means the builder has both the model class and cache engine available. Raw results coming out of builder execution are then hydrated into model instances when appropriate.  

---

### **3. Anti-Patterns to Avoid**

#### **3.1 Anti-pattern matrix**

| Anti-pattern                                                                            | What the code actually does                                                                                                        | Better choice                                                                                |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Using `bulkWrite()` because you expect one server-side bulk command                     | `Collection.bulkWrite()` is a sequential JavaScript loop over helper methods                                                       | Use it only for API convenience; otherwise call explicit helpers knowingly                   |
| Using `Collection.upsert()` for `$inc`, `$push`, replacement docs, or pipeline updates  | `upsert()` always wraps your payload inside `$set` and forces `upsert: true`                                                       | Use `updateOne(filter, updateDoc, { upsert: true })`                                         |
| Assuming `Collection.latest()` means “sort by createdAt”                                | It sorts by `_id`                                                                                                                  | Use explicit `find().sort({ createdAt: -1 })` or `QueryBuilder.latest("createdAt")`          |
| Assuming `Collection.table()` will return model instances                               | It creates a builder with `modelClass = null`                                                                                      | Use `Model.query()` when you need hydrated results                                           |
| Calling `Model.find(filter)` and expecting hydrated documents                           | Filter objects go to the raw cursor path                                                                                           | Use `Model.query().where(...).get()` or `first()`                                            |
| Using `remove()` in new code                                                            | It is explicitly marked deprecated and just maps into `_delete()`                                                                  | Use `deleteOne()` or `deleteMany()`                                                          |
| Depending on `collection.explain().find()` or `builder.explain()` as confirmed behavior | Both rely on cursor `.explain()` paths that are not proven in the provided cursor code                                             | Use the explicit count explain path or a raw explain command                                 |
| Passing `options` into `drop()` expecting them to affect the command                    | `Collection.drop(options)` delegates to `Db.dropCollection(name)`, which ignores the second argument in the current implementation | Use the current `drop()` only for plain drop behavior                                        |
| Using `dd()` in a long-running process                                                  | `QueryBuilder.dd()` calls `process.exit(1)` after dumping                                                                          | Use `dump()` for inspection without process termination                                      |
| Carrying legacy bulk helpers into new code by default                                   | `initializeOrderedBulkOp()` / `initializeUnorderedBulkOp()` funnel back into `collection.bulkWrite(...)` for non-empty builders    | Prefer explicit collection helpers or direct `bulkWrite()` if its limitations are acceptable |

These are all direct consequences of the code, not style opinions. `bulkWrite()` loops over operation entries one by one, `upsert()` wraps with `$set`, `remove()` is marked deprecated, `drop(options)` delegates into a DB helper that only emits `{ drop: name }`, `QueryBuilder.dd()` exits the process, `Collection.table()` builds a builder with no model class, and `Model.find()` is visibly overloaded by argument type.        

---

### **4. Migration Playbooks**

#### **4.1 Migrate from `Mongo.collection()` to explicit `Db.collection()` in reusable code**

##### **Before**

```js picker
import { Mongo } from "#rawmongo";

export async function deactivateUser(id) {
  return Mongo.collection("users").updateOne(
    { _id: id },
    { $set: { active: false } }
  );
}
```

##### **After**

```js picker
export async function deactivateUser(db, id) {
  const users = db.collection("users");

  return users.updateOne(
    { _id: id },
    { $set: { active: false } }
  );
}
```

##### **Why migrate**

`Mongo.collection(name)` is intentionally a globally wired facade that resolves client and db from shared state and returns a raw `Collection`. That is great for scripts and shell-style usage, but explicit `Db` injection is usually the cleaner dependency boundary for application services and tests.  

#### **4.2 Migrate from `Collection.table()` to `Model.query()` when you need hydration**

##### **Before**

```js picker
const rows = await db
  .collection("users")
  .table()
  .where("active", true)
  .get();
```

##### **After**

```js picker
const users = await User
  .query()
  .where("active", true)
  .get();
```

##### **Why migrate**

`Collection.table()` gives you a fluent builder, but not a model-aware one. `Model.query()` builds the same style of fluent API while attaching `modelClass` and cache engine, which allows hydrated results and model-centric behavior on the builder path. Keep `User.native()` available when you need a raw collection escape hatch inside the same codebase.   

#### **4.3 Migrate from `remove()` to explicit delete methods**

##### **Before**

```js picker
await users.remove({ status: "archived" }, { justOne: false });
await users.remove({ email }, { justOne: true });
```

##### **After**

```js picker
await users.deleteMany({ status: "archived" });
await users.deleteOne({ email });
```

##### **Why migrate**

The explicit methods are clearer, align with the rest of the module, and avoid the deprecated compatibility path. The underlying behavior already funnels through the same shared delete core. 

#### **4.4 Migrate from legacy bulk builders to clearer write flows**

##### **Before**

```js picker
const bulk = users.initializeOrderedBulkOp();

bulk.insert({ email: "a@example.com" });

bulk
  .find({ email: "b@example.com" })
  .upsert()
  .updateOne({ $set: { active: true } });

await bulk.execute();
```

##### **After — direct `bulkWrite()`**

```js picker
await users.bulkWrite([
  { insertOne: { document: { email: "a@example.com" } } },
  {
    updateOne: {
      filter: { email: "b@example.com" },
      update: { $set: { active: true } },
      upsert: true
    }
  }
]);
```

##### **After — or fully explicit helpers**

```js picker
await users.insertOne({ email: "a@example.com" });

await users.updateOne(
  { email: "b@example.com" },
  { $set: { active: true } },
  { upsert: true }
);
```

##### **Why migrate**

The legacy bulk API is compatibility-oriented. Its queued operations eventually flow back into `collection.bulkWrite(...)`, and that `bulkWrite()` implementation is itself a sequential helper loop. In new code, explicit helper calls are often easier to reason about than compatibility builders layered over a compatibility-style bulk adapter.   

#### **4.5 Migrate from convenience helpers to explicit operations when semantics matter**

##### **Before**

```js picker
await users.upsert({ email }, payload);
const rows = await users.latest(20);
```

##### **After**

```js picker
await users.updateOne(
  { email },
  { $set: payload, $inc: { writes: 1 } },
  { upsert: true }
);

const rows = await users
  .find({})
  .sort({ createdAt: -1 })
  .limit(20)
  .toArray();
```

##### **Why migrate**

The convenience helpers are real API, but they are intentionally opinionated:

* `upsert()` always means `$set`
* `latest()` always means `_id` descending
* `oldest()` always means `_id` ascending

When those opinions stop matching your application semantics, the right move is to drop back to the explicit collection method family. 

---

### **5. Recommended Architecture Patterns**

#### **5.1 Repository/service pattern centered on `Collection`**

Use this when you want explicit dependencies, raw command control, and predictable driver-facing behavior.

```js picker
export class UserRepository {
  constructor(db) {
    this.users = db.collection("users");
  }

  async disableByEmail(email) {
    return this.users.updateOne(
      { email },
      { $set: { active: false } }
    );
  }

  findActiveCursor() {
    return this.users.find({ active: true });
  }
}
```

This pattern keeps the code honest about where data access lives and avoids hidden global client/db state. The collection handle itself is lightweight, so constructing and storing it in a repository is natural.  

#### **5.2 Model-first pattern with raw escape hatch**

Use this when most of the app wants models, but some flows still need collection-level operations.

```js picker
const people = await User.query().where("active", true).get();

await User.native().createIndex({ email: 1 }, { unique: true });
```

`Model.query()` is the hydrated fluent path. `Model.native()` is the raw-driver escape hatch. That combination works well when you want one primary abstraction but do not want to give up collection-level capabilities.  

#### **5.3 Shell/tooling pattern with `Mongo`**

Use this when bootstrapping, migrations, or ad hoc admin scripts benefit from terse syntax.

```js picker
await Mongo.collection("users").createIndex({ email: 1 }, { unique: true });

const admins = await Mongo
  .table("users")
  .where("role", "admin")
  .get();
```

This matches the stated design of `Mongo` as a shell-like native-driver replica that simply returns real collection handles. Tooling modules such as `Schema` also use `Mongo.collection(...)` as their execution path.  

#### **5.4 Reporting/read-heavy pattern with `QueryBuilder`**

Use this when you want builder ergonomics such as `paginate`, `chunk`, `lazy`, or `chunkById`, but you still want to decide whether results should stay raw or be hydrated.

```js picker
const page = await db
  .collection("users")
  .table()
  .where("active", true)
  .paginate(50, 1);

await User
  .query()
  .where("active", true)
  .chunkById(500, async (models) => {
    // process models
  });
```

The same builder class supports both patterns; the difference is whether it was created from `Collection.table()` or `Model.query()`.   

---

### **6. Final Rules of Thumb**

| Rule                                                                   | Why it holds in this codebase                                                                   |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Prefer `db.collection()` in reusable application code                  | It is explicit and not tied to global state                                                     |
| Prefer `Mongo.collection()` in shell-like or tooling-style code        | It is intentionally a convenience facade that returns the same raw collection type              |
| Prefer `Collection.table()` for fluent raw documents                   | Builder has no model class there                                                                |
| Prefer `Model.query()` for fluent hydrated results                     | Builder is created with the model class and cache engine                                        |
| Prefer explicit methods over convenience helpers when semantics matter | Helpers like `upsert()` and `latest()` are opinionated wrappers                                 |
| Prefer explicit modern methods over compatibility shims in new code    | `remove()`, raw `findAndModify()`, and legacy bulk builders are compatibility-oriented surfaces |

---

### **7. Summary**

The most important design lesson in RawMongo’s `Collection` module is that **the stack is layered, but not duplicated**. `Mongo` does not invent a new collection type; it returns the same raw `Collection`. `Model.native()` also returns that same raw `Collection`. `Collection.table()` and `Model.query()` both use `QueryBuilder`, but only the model path adds `modelClass` and cache context. Once you see those relationships clearly, the right choice becomes straightforward:

* use `Collection` when you want exact driver behavior
* use `Mongo` when you want the same raw handle through a shell-style facade
* use `Collection.table()` when you want fluent raw-document queries
* use `Model.query()` when you want fluent model-hydrated queries
* use `Model.native()` when model-driven code occasionally needs to drop back down to the raw collection layer

The biggest mistakes happen when similar method names are assumed to mean the same thing across those layers. In RawMongo, they often do not—and the code proves where those differences are.      


