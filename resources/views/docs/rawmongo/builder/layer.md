---
title: Choosing the Right Layer
description: HAPTER 8 — Choosing the Right Layer: QueryBuilder vs Collection vs Model vs Mongo
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/layer
category: Choosing the Right Layer
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---
*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Exists**

`QueryBuilder` is public, but it is not the only public way to reach MongoDB in RawMongo. The package also exports driver surfaces such as `MongoClient`, `Db`, and `Collection`, plus ORM-facing `Model` and shell-style `Mongo`. That means the real design question is not only “how do I use `QueryBuilder`?” but also “when should I use `QueryBuilder` instead of the layer above or below it?” 

That question matters because these surfaces are **connected but not interchangeable**. `Collection.table()` creates a plain builder over a raw collection, `Model.query()` creates a builder with model hydration and cache inheritance, `Mongo.table(name)` creates a builder through a shell-like collection factory, and `MongoClient.connect()` auto-wires `Model` and `Mongo` with the connected client and default database name.    

---

### **2. The Four Adjacent Surfaces**

#### **2.1 Surface map**

| Surface        | What it is                                            | Typical return style                                | Best for                                                       |
| -------------- | ----------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------- |
| `Collection`   | Raw driver-facing collection API                      | cursors, raw docs, normalized write results         | exact driver behavior, options, sessions, explain, commands    |
| `QueryBuilder` | Fluent mutable query layer over a `Collection`        | arrays, single docs, optional hydrated models       | fluent filters, projections, simple writes, pagination helpers |
| `Model`        | ORM surface over a collection plus instance lifecycle | hydrated models, model instances, raw pass-throughs | validation-aware saves, model conventions, hydrated reads      |
| `Mongo`        | Shell-style collection factory                        | raw `Collection`, or builder through `.table()`     | scripts, tooling, lightweight collection access                |

This is all public package surface, not internal-only machinery. RawMongo exports `MongoClient`, `Db`, `Collection`, `Model`, `Mongo`, and `QueryBuilder` from the main package index. 

#### **2.2 The most important rule**

`QueryBuilder` is not a separate database runtime. It is a convenience façade around a real `Collection`. The surrounding layer that creates it determines whether it is:

* plain-document oriented
* model-hydrating
* cache-aware
* shell-style
* already wired to a shared client and database

That is why choosing the entry path matters as much as choosing the builder methods.   

---

### **3. Exact Construction Equivalents**

#### **3.1 `Collection.table()` and `Collection.query()`**

At the driver layer, the handoff is minimal:

```js picker
table() {
  return new QueryBuilder(this);
}

query() {
  return this.table();
}
```

So a collection-created builder gets only a raw `Collection`. It does **not** receive a model class and does **not** receive a cache engine unless you manually construct a builder yourself. That means `get()` returns plain documents and cache interception is normally inactive.  

##### **Use this when**

You want fluent query composition, but you still want behavior to stay close to raw collection semantics.

---

#### **3.2 `Model.query()`**

At the ORM layer, `Model.query()` is materially different:

```js picker
static query() {
  return new QueryBuilder(this._collection(), this, this._cacheEngine());
}
```

That means a model-created builder receives:

* the subclass-resolved collection handle
* the model class itself
* the current model cache engine, if one exists

So `Model.query().get()` is not just “the same query builder with nicer syntax.” It is a builder that can hydrate results and can consult cache through `getOrFetch(...)` when caching is configured.  

##### **Use this when**

You want hydrated model instances back from fluent reads, or you want model-level cache inheritance.

---

#### **3.3 `Mongo.table(name)`**

`Mongo.table(name)` is the shell-style bridge:

```js picker
static table(name) {
  return new Mongo(name).table();
}
```

The important detail is that `new Mongo(name)` returns a raw `Collection` directly, after resolving client and database. So the real chain is:

```text
Mongo.table("users")
  -> new Mongo("users")
  -> Collection
  -> Collection.table()
  -> QueryBuilder
```

That makes `Mongo.table(name)` a fluent plain-document entry point, not a model-aware ORM entry point. 

##### **Use this when**

You want a short, script-friendly path like mongosh, but still want the fluent builder.

---

#### **3.4 `Model.native()`**

`Model.native()` is the cleanest escape hatch back to the raw driver collection:

```js picker
static native() {
  return this._collection();
}
```

This matters because it lets you keep model-level collection resolution while dropping below `QueryBuilder` when you need raw cursor behavior, explicit options, or collection-only helpers. 

##### **Use this when**

You want the correct collection for a model, but you do not want builder semantics.

---

#### **3.5 `MongoClient.connect()` is the global handoff**

A successful `MongoClient.connect()` does more than open sockets. It also auto-wires the ORM and shell-style layers:

```js picker
Model.setClient(this);
Mongo.setClient(this);

const defaultDb = parsed.pathname.length > 1 ? parsed.pathname.substring(1) : 'test';

Model._dbName = defaultDb;
Mongo.setDbName(defaultDb);
```

That is why `Model.query()` and `Mongo.table()` become usable immediately after connection without needing extra manual wiring. 

> **Note**
> This chapter is about the builder module, but this auto-wiring behavior is essential to understanding why the same `QueryBuilder` class behaves differently depending on where it comes from.

---

### **4. Native Equivalents: What `QueryBuilder` Really Wraps**

#### **4.1 Read-path equivalents**

| Builder call         | Lower-level reality                                                       | Notes                                      |
| -------------------- | ------------------------------------------------------------------------- | ------------------------------------------ |
| `builder.get()`      | `collection.find(...).toArray()` or `collection.aggregate(...).toArray()` | depends on `_isAggregation`                |
| `builder.first()`    | `limit(1)` then `get()`                                                   | mutates builder                            |
| `builder.find(id)`   | `where("_id", id)` then `first()`                                         | mutates builder                            |
| `builder.value(col)` | `select(col)` then `first()`                                              | mutates projection and limit               |
| `builder.pluck(col)` | `select(col)` then `get()`                                                | plain-doc path does direct property access |
| `builder.count()`    | `collection.countDocuments(_filter)`                                      | ignores pipeline and most option state     |
| `builder.exists()`   | `first()` then boolean cast                                               | mutates builder via `limit(1)`             |

Those are not conceptual equivalents. They are the literal execution paths in the code. `get()` is the central read executor, and most of the builder’s convenience reads are wrappers around it or around `countDocuments(...)`.  

#### **4.2 Write-path equivalents**

| Builder call             | Lower-level reality                                           | Implication                  |
| ------------------------ | ------------------------------------------------------------- | ---------------------------- |
| `insert(data)`           | `collection.insertOne(data)` or `insertMany(data)`            | no extra ORM validation      |
| `update(data)`           | `collection.updateMany(_filter, { $set: data })`              | always many-document         |
| `delete()`               | `collection.deleteMany(_filter)`                              | always many-document         |
| `increment(col, amount)` | `collection.updateMany(_filter, { $inc: { [col]: amount } })` | always many-document         |
| `decrement(col, amount)` | negative `increment(...)`                                     | same many-document semantics |

These are thin delegations, not special ORM write pipelines.  

#### **4.3 Insert behavior is inherited, not reinvented**

At the collection layer, `insertOne()` goes through `insertMany([doc])`, and `insertMany()` assigns an `_id` to documents that do not already have one. Because `QueryBuilder.insert()` delegates directly to those methods, it inherits that behavior.  

> **Warning**
> If insert-side input mutation, insert options, or exact write semantics matter, think of `builder.insert()` as a convenience alias over collection behavior, not as a separate write system.

---

### **5. Lookalikes Across Layers That Are Not Equivalent**

This is where most real-world confusion happens.

#### **5.1 `Model.find(...)` is overloaded by argument type**

`Model.find(arg, options)` has two modes:

* if `arg` is a string or `ObjectId`, it returns `this.query().find(arg)` — ORM-style builder lookup
* otherwise it returns `this._collection().find(arg || {}, options)` — raw driver cursor mode 

That means these two calls are **not** the same category of operation:

```js picker
await User.find("65f2...");
User.find({ active: true });
```

The first is hydrated ORM lookup behavior. The second is raw cursor behavior.

> **Warning**
> `Model.find(...)` is not “always ORM” or “always raw.” Its return style changes by argument type. 

---

#### **5.2 `User.latest(5)` is not the same as `User.query().latest().take(5).get()`**

These names look similar but they sort on different defaults.

At the builder layer:

```js picker
latest(column = "createdAt")
```

So `QueryBuilder.latest()` defaults to sorting by `createdAt`. 

At the collection layer:

```js picker
latest(limit = 1) {
  return this.find().sort({ _id: -1 }).limit(limit).toArray();
}
```

So collection `latest()` sorts by `_id`, not `createdAt`. `Model.latest(limit)` hydrates that collection helper.  

##### **Result**

| Call                                  | Sort basis             |
| ------------------------------------- | ---------------------- |
| `User.query().latest().take(5).get()` | `createdAt` descending |
| `User.latest(5)`                      | `_id` descending       |

> **Note**
> These are both valid APIs. They just answer different questions.

---

#### **5.3 `User.random(5)` is not the same as `User.query().limit(5).inRandomOrder().get()`**

At the collection layer:

```js picker
random(size = 1) {
  return this.aggregate([{ $sample: { size } }]).toArray();
}
```

`Model.random(size)` hydrates that result directly.  

At the builder layer:

```js picker
inRandomOrder() {
  this._isAggregation = true;
  this._pipeline.push({ $sample: { size: this._options.limit || 100 } });
  return this;
}
```

So builder randomization snapshots `$sample.size` from the **current** limit or defaults to `100`. 

##### **Result**

| Call                                          | Sample size behavior                 |
| --------------------------------------------- | ------------------------------------ |
| `User.random(5)`                              | exact sample size `5`                |
| `User.query().limit(5).inRandomOrder().get()` | sample size `5`                      |
| `User.query().inRandomOrder().limit(5).get()` | sample size `100`, then limit to `5` |

That is why method order matters on the builder path.

---

#### **5.4 `Collection.pluck("a.b")` and `QueryBuilder.pluck("a.b")` behave differently**

At the collection layer, `pluck(field, filter)` explicitly traverses dotted paths:

```js picker
field.split(".").reduce((obj, key) => obj?.[key], doc)
```

So dotted paths work on plain documents. 

At the builder layer, `pluck(column)` uses:

* `doc.get(column)` when the object exposes a `get()` method
* otherwise direct property access with `doc[column]` 

##### **Result**

| Call                                                   |                  Dotted path on plain docs? |
| ------------------------------------------------------ | ------------------------------------------: |
| `collection.pluck("profile.email", filter)`            |                                         Yes |
| `collection.table().where(...).pluck("profile.email")` | No, unless result objects implement `get()` |

> **Tip**
> Use `Collection.pluck()` when dotted-path extraction on raw documents is the requirement. Use builder `pluck()` when you want fluent filters and can rely on model getters or flat fields.

---

#### **5.5 `Collection.explain()` is currently safer than `QueryBuilder.explain()`**

`Collection.explain(verbosity)` returns an object with explicit `find`, `aggregate`, and `count` explain helpers. 

`QueryBuilder.explain()` currently does this:

```js picker
const { filter, options } = this.build();
```

but the shown `QueryBuilder` class does not define `build()`. 

> **Warning**
> The collection-level explain surface is the safer choice in the current source. `QueryBuilder.explain()` should be treated with caution until the missing `build()` dependency is resolved.

---

### **6. Choosing the Right Write Surface**

#### **6.1 Use `QueryBuilder` for set-based convenience writes**

Use the builder when the job is naturally “update all rows matching this fluent filter”:

```js picker
await User
  .query()
  .where('status', 'pending')
  .update({ status: 'processed' });
```

That is exactly what the builder implements: set-based convenience over `updateMany()` and `deleteMany()`. 

#### **6.2 Use model instances for validation-aware lifecycle writes**

`Model.create()` constructs an instance and calls `save()`. `save()` calls `validate()` first, then either updates the current document by `_id` or inserts a new one and copies the inserted `_id` back onto the instance. 

That makes instance saves fundamentally different from builder writes.

##### **Example**

```js picker
class User extends Model {
  static get schema() {
    return {
      name: String,
      active: Boolean,
    };
  }
}

const user = new User({ name: 'Ava', active: true });
await user.save(); // validate() runs first
```

> **Warning**
> `QueryBuilder.update()` is not the ORM equivalent of `Model.save()`. One is a set-based `updateMany()` convenience; the other is an instance lifecycle write with validation.  

#### **6.3 Use the raw collection layer when options matter**

Most builder write helpers do not accept an `options` object at all. By contrast, raw collection helpers expose the real driver-style options path for operations such as:

* `updateOne(filter, update, options)`
* `updateMany(filter, update, options)`
* `findOneAndUpdate(filter, update, options)`
* `deleteOne(filter, options)`
* `deleteMany(filter, options)`  

This matters for things like:

* explicit upsert behavior
* `includeResultMetadata`
* session/transaction participation
* other operation-level options

---

### **7. Sessions, Transactions, and Why the Driver Layer Matters**

`MongoClient.executeCommand(...)` understands `options.session` and injects `lsid`, transaction number, `autocommit`, and `startTransaction` flags into the outgoing command. `MongoClient.startSession()` creates a `ClientSession` for that flow. 

By contrast, most `QueryBuilder` convenience methods do not accept an options parameter at all. That makes the builder a poor primary surface when explicit session or transaction control is the goal.  

##### **Recommended pattern**

```js picker
import { MongoClient, Model } from './src/rawmongo/index.js';

await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

class User extends Model {}

const client = User.native().client;
const session = client.startSession();

await User.native().updateOne(
  { _id: someId },
  { $set: { active: true } },
  { session }
);

session.endSession();
```

> **Tip**
> `Model.native()` is usually the cleanest way to drop below `QueryBuilder` while keeping the correct model-to-collection resolution.  

---

### **8. Practical Recipes**

#### **8.1 The same logical read at three layers**

```js picker
import { MongoClient, Model, Mongo } from './src/rawmongo/index.js';

await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

class User extends Model {}

// 1) Raw driver
const rawCursor = User.native().find({ active: true });
const rawDocs = await rawCursor.toArray();

// 2) Fluent plain documents
const plainDocs = await Mongo
  .table('users')
  .where('active', true)
  .get();

// 3) Fluent hydrated models
const users = await User
  .query()
  .where('active', true)
  .get();
```

Use the first when you want raw cursor control, the second when you want fluent plain-document reads, and the third when you want hydrated model instances.   

---

#### **8.2 Validation-aware save vs fluent bulk update**

```js picker
class User extends Model {
  static get schema() {
    return {
      name: String,
      active: Boolean,
    };
  }
}

// Instance lifecycle write
const user = new User({ name: 'Ava', active: true });
await user.save();

// Set-based bulk update
await User
  .query()
  .where('active', false)
  .update({ active: true });
```

The first path validates and persists one instance. The second path does a direct `updateMany()` over the current filter.  

---

#### **8.3 Dotted-path extraction on raw documents**

```js picker
const emails = await User.native().pluck('profile.email', { active: true });
```

Prefer this over builder `pluck()` when you need dotted-path traversal on plain documents.  

---

#### **8.4 Shell-style script with a builder**

```js picker
import { MongoClient, Mongo } from './src/rawmongo/index.js';

await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const pending = await Mongo
  .table('jobs')
  .where('status', 'pending')
  .orderBy('_id', 'asc')
  .limit(100)
  .get();

console.log(pending);
```

This is a good fit for one-off scripts and tooling where model hydration is unnecessary. `Mongo.table()` is just a short route to a collection-backed builder. 

---

### **9. Decision Matrix**

| Goal                                      | Best surface                                     | Why                                                        |
| ----------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------- |
| Fluent filtered read returning plain docs | `collection.table()` or `Mongo.table(name)`      | low ceremony, no hydration overhead                        |
| Fluent filtered read returning models     | `Model.query()`                                  | builder gets `modelClass` and cache engine                 |
| One-document lifecycle with validation    | model instance `save()` / `create()`             | validation runs before persistence                         |
| Raw cursor behavior                       | `Collection.find()` / `aggregate()`              | direct cursor access                                       |
| Dotted-path pluck on plain docs           | `Collection.pluck()` or `Model.native().pluck()` | builder pluck does not traverse dotted paths on plain docs |
| Exact random sample size helper           | `Collection.random()` / `Model.random()`         | direct `$sample { size }` semantics                        |
| Session / transaction-aware write         | raw `Collection` / `Model.native()`              | explicit options/session path                              |
| Explain plans today                       | `Collection.explain()`                           | safer than current builder `explain()`                     |
| Shell-style quick access                  | `Mongo.collection()` / `Mongo.table()`           | shortest script-oriented path                              |

The codebase is intentionally multi-layered. Good usage is not about always choosing the highest layer. It is about choosing the surface whose guarantees match the job.    

---

### **10. Chapter Summary**

`QueryBuilder` is the right tool when the task is **fluent query composition over an already-resolved collection**. It is not the right tool for every database task.

The clearest boundaries are:

* start from `Collection.table()` when you want a fluent builder over raw documents
* start from `Model.query()` when you want hydration and model-level cache inheritance
* start from `Mongo.table()` when you want shell-style fluency in scripts or tooling
* drop to `Collection`, `Model.native()`, or model raw pass-throughs when you need exact driver options, sessions, transactions, explain plans, dotted-path pluck behavior, or validation-aware lifecycle writes    

That framing makes the module easier to reason about: `QueryBuilder` is not “the one true API.” It is the fluent middle layer in a deliberately tiered RawMongo design. 
