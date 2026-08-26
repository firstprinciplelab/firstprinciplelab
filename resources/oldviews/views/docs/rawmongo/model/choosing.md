---
title: Choosing
description: CHAPTER 14 — Choosing Between `Model`, `Mongo`, `QueryBuilder`, and `Collection`
section: rawmongo-model
docPath: rawmongo/model
category: Choosing
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

RawMongo deliberately exposes more than one entry point for working with the same database. The package entrypoint exports both driver-facing types such as `MongoClient`, `Db`, `Collection`, and `Admin`, and ORM-facing types such as `Model`, `Mongo`, `QueryBuilder`, and `Validator`. In normal application flow, `MongoClient.connect()` also auto-wires both `Model` and `Mongo` to the active client and assigns a default database name from the connection URI, so these APIs are designed to coexist rather than compete.  

The practical question is not “which one is correct,” but “which one matches the job.” `Model` is the highest-level surface for validated document workflows and hydrated reads. `Mongo` is a shell-like collection factory. `QueryBuilder` is the fluent query layer. `Collection` is the raw driver-style collection API. Choosing the right one makes the code more predictable and prevents accidental misuse of features like validation, hydration, relation helpers, or raw operator writes.   

### **1. The Abstraction Ladder**

The comparison below is derived directly from the exported package surface, the `Model.query()` and `Model.native()` implementations, the `Mongo` factory, `Collection.table()`, and the `QueryBuilder` constructor defaults.     

| Entry point                                        | What you start with            | Best for                                                           | What it adds                                                                               | What it does not add                             |
| -------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| `new User(...)` / instance methods                 | one wrapped document           | validated single-document create/update/delete                     | schema validation on `save()`, accessors/mutators, `fill()`, `toJSON()`, relation starters | set-based bulk behavior, raw collection parity   |
| `User` static class methods                        | model-scoped collection access | hydrated reads, model-aware query entry, collection-scoped helpers | `_collection()` cache, `query()`, hydrated helpers, polymorphic registry, raw escape hatch | no automatic validation on static raw writes     |
| `User.query()` / `User.where()`                    | model-aware `QueryBuilder`     | fluent hydrated reads                                              | injected `modelClass`, injected cache engine                                               | no instance serialization or relation ownership  |
| `Mongo.collection("users")` / `new Mongo("users")` | raw `Collection`               | shell-like direct collection access                                | terse collection factory, shared client/db resolution                                      | no model semantics, no hydration, no validation  |
| `Mongo.table("users")`                             | raw-table `QueryBuilder`       | fluent queries without defining a model subclass                   | builder syntax from a collection name                                                      | no model class, no model hydration, no relations |
| raw `Collection`                                   | driver collection handle       | exact raw collection API                                           | direct CRUD, cursors, commands, stats, indexes                                             | no model behavior at all                         |

> **Note**
> `Model` and `Mongo` are close in convenience, but they are not equivalent. `Model` is class-based and model-aware. `Mongo` is collection-name-based and intentionally returns raw collection behavior.  

### **2. Exact Construction Paths**

#### **2.1 `User.query()` and `User.native()`**

`User.query()` is not a generic builder factory. It constructs `new QueryBuilder(this._collection(), this, this._cacheEngine())`, which means the builder receives three important things up front: the resolved collection, the model class itself, and the current cache engine. `User.native()` returns exactly `this._collection()`, and `_collection()` itself caches the resolved `client.db(dbName).collection(collectionName)` handle per subclass using the current client epoch, client identity, db name, and collection name.  

That makes `User.query()` the right starting point when later reads should hydrate into `User` instances, and `User.native()` the right escape hatch when you want the raw collection API without giving up model-scoped collection resolution. The two entry points share the same underlying collection handle; they differ in whether a model-aware builder is created on top of it. 

#### **2.2 `Mongo.collection()`, `new Mongo()`, and `Mongo.table()`**

`Mongo` is a collection factory, not a model class. Its constructor resolves a client from `options.client || Mongo._client || Model._client`, resolves a database name from `options.dbName || Mongo._dbName || Model._dbName || "test"`, and then returns `client.db(dbName).collection(collectionName)` directly. `Mongo.collection(name)` is an alias for `new Mongo(name)`, and `Mongo.table(name)` calls `new Mongo(name).table()`. 

That last point matters because `Collection.table()` returns `new QueryBuilder(this)`. It does not supply a model class and does not supply a cache engine by default. So a builder that starts from `Mongo.table("users")` is fluent, but it is not model-aware in the way `User.query()` is.   

#### **2.3 What `MongoClient.connect()` wires automatically**

A normal app does not need to call `Model.setClient(...)` and `Mongo.setClient(...)` separately after a successful connection. `MongoClient.connect()` already does both, and it also derives the default database from the URI path and writes that database name into both `Model` and `Mongo`. That is why `User.query()`, `User.native()`, and `Mongo.collection("users")` usually work immediately after connecting once.  

### **3. What the Builder Carries Changes the Result Type**

A `QueryBuilder` only hydrates results when it has a model class. The constructor defaults `modelClass = null`, and `get()` only hydrates when `this.modelClass` is truthy. `first()` and `find(id)` both flow through that same read path. That means `User.query().get()` can return `User[]`, while `Mongo.table("users").get()` returns plain documents because the builder came from `Collection.table()` with no model class attached.   

This is the single biggest practical difference between `Model.query()` and `Mongo.table()`. The syntax may look similar, but one builder carries ORM context and the other carries only collection context. In other words, the fluent API is not the same thing as the model layer.  

### **4. Decision Matrix**

The matrix below follows directly from the source-level construction paths and runtime behavior described above.    

| Goal                                                                                 | Best entry point                              | Why                                                      |
| ------------------------------------------------------------------------------------ | --------------------------------------------- | -------------------------------------------------------- |
| create or edit one document with schema validation/defaults                          | model instance + `save()`                     | instance `save()` is the built-in validation path        |
| read application data as hydrated models                                             | `User.query()` / `User.where()`               | builder gets `modelClass = User`                         |
| start a fluent query without defining a model subclass                               | `Mongo.table("users")`                        | quick builder from a collection name                     |
| run tooling or migration queries against arbitrary collections                       | `Mongo.table(...)` or `Mongo.collection(...)` | avoids subclass setup and matches shell-like usage       |
| call collection commands, stats, indexes, or Atlas Search helpers from a model class | `User` static passthroughs or `User.native()` | model-scoped collection access, raw collection semantics |
| require exact raw collection control                                                 | `User.native()` or `Mongo.collection(...)`    | both return the raw `Collection` surface                 |
| use relation helpers, serialization hooks, or polymorphic lookups                    | `Model` instance / class                      | only `Model` provides those behaviors                    |

> **Tip**
> The source already uses `Mongo.table("migrations")` inside the migrator to `pluck("migration")` and `insert(...)`. That is a strong signal that `Mongo.table()` is intended for tooling and collection-centric workflows where defining a model subclass adds little value. 

### **5. Same Task, Different Entry Point**

#### **5.1 Read one user**

Hydrated, model-aware lookup:

```js picker
const user = await User.findById(id);
```

Raw document through the model class:

```js picker
const doc = await User.findOne({ _id: id });
```

Shell-like collection access without a model subclass:

```js picker
const doc = await Mongo.collection("users").findOne({ _id: id });
```

The overload trap is worth calling out explicitly: `User.find(idStringOrObjectId)` enters ORM lookup mode, but `User.find({ _id: id })` returns a raw `FindCursor`. The method name stays the same while the return type changes with the argument shape. 

#### **5.2 Update one document**

Validated document-style update:

```js picker
const user = await User.findById(id);
user.set("email_verified", true);
await user.save();
```

Operator-precise raw update through the model class:

```js picker
await User.updateOne(
  { _id: id },
  { $set: { email_verified: true } }
);
```

Operator-precise raw update with no model subclass:

```js picker
await Mongo.collection("users").updateOne(
  { _id: id },
  { $set: { email_verified: true } }
);
```

These three examples are not interchangeable. Instance `save()` validates first, and when `_id` already exists it sends one `$set` containing every enumerable non-`_id` field in `_doc`. Raw `updateOne()` performs exactly the operator document you give it. 

#### **5.3 Start a fluent query**

Model-aware fluent query:

```js picker
const admins = await User
  .where("role", "admin")
  .orderBy("_id", "desc")
  .get();
```

Collection-aware fluent query without a model subclass:

```js picker
const admins = await Mongo
  .table("users")
  .where("role", "admin")
  .orderBy("_id", "desc")
  .get();
```

The chains look almost identical, but the first one hydrates into `User` instances while the second returns plain documents, because `User.query()` injects the model class and `Mongo.table()` does not.   

#### **5.4 Create an index**

Model-scoped passthrough:

```js picker
await User.createIndex({ email: 1 }, { unique: true });
```

Raw collection from the model class:

```js picker
await User.native().createIndex({ email: 1 }, { unique: true });
```

Shell-like collection access:

```js picker
await Mongo.collection("users").createIndex({ email: 1 }, { unique: true });
```

All three end at collection-layer index creation. The difference is not the server command; it is how you choose and scope the collection handle. `User.createIndex(...)` forwards through `_collection()`, `User.native()` returns `_collection()` directly, and `Mongo.collection(...)` resolves the collection by name through the shared client/db context.   

### **6. Operational Differences That Decide the Choice**

#### **6.1 Validation lives on instance `save()`**

The most important dividing line is validation. Instance `save()` always calls instance `validate()` first, and `validate()` only uses `this.constructor.schema`. That behavior belongs to `Model` instances, not to raw static writes, not to `Mongo`, and not to `Collection`. A fluent or static write path may still be convenient, but it is not the same persistence contract. 

#### **6.2 Relations and serialization exist only on `Model`**

`hasMany()`, `hasOne()`, `belongsTo()`, `belongsToMany()`, `morphMany()`, `morphTo()`, `fill()`, `get()`, `set()`, `toJSON()`, and `toObject()` are model behaviors. `Mongo` and `Collection` do not provide them because they are not document-wrapper abstractions. If the workflow needs relationship starters, accessors/mutators, hidden fields, appended fields, or polymorphic resolution, start from a `Model` subclass rather than a raw collection surface.   

#### **6.3 Aggregation caveats belong to `QueryBuilder`, no matter where it started**

The builder layer has its own execution rules. `get()` honors aggregation mode, but `paginate()`, `chunk()`, and `lazy()` use `collection.find(...)`, and builder write operations use `_filter`-based collection writes. That caveat applies whether the builder started from `User.query()` or `Mongo.table()`. The difference is model hydration, not executor semantics.  

#### **6.4 Raw atomic helpers and hydrated atomic helpers are not the same thing**

`Model` exposes both raw atomic helpers such as `findOneAndUpdate()` and hydrated wrappers such as `findOneAndUpdateModel()`. At the builder layer, passthrough atomic helpers also wrap a truthy result into `new this.modelClass(result)` when a model class exists. That is convenient for document-shaped returns, but it is not the same thing as working with the raw collection reply. When you need exact raw atomic result handling, prefer the raw collection-facing path.   

### **7. Anti-Patterns**

| Anti-pattern                                                                            | Why it is misleading                                      | Better choice                                                 |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------- |
| using `Mongo.table("users")` and expecting model instances                              | the builder has no `modelClass`                           | use `User.query()`                                            |
| using `save()` for highly selective operator updates                                    | `save()` builds a broad `$set` from the current document  | use `updateOne()` / `updateMany()`                            |
| using `User.find(filterObject)` and expecting hydrated results                          | object form returns a raw cursor                          | use `User.where(...).get()` or `findBy...()` helpers          |
| using `User.native()` expecting a different driver implementation                       | it returns the same resolved RawMongo `Collection` handle | use it only as a lower-level surface, not as a separate stack |
| choosing `Model` for migrations or arbitrary utility collections with no model behavior | subclassing adds ceremony without adding useful semantics | use `Mongo.table(...)` or `Mongo.collection(...)`             |

> **Warning**
> `Mongo` is not a “lighter `Model`.” It is a raw collection factory with shared client/db convenience. The moment you need schema validation, relation helpers, accessors/mutators, or model-shaped serialization, you have crossed back into `Model` territory.  

### **8. Recommended Rule of Thumb**

A reliable rule is:

* start with a **model instance** when one document and validation are the center of the workflow
* start with a **model query** when hydrated reads and model semantics matter
* start with **`Mongo`** when the task is collection-centric and shell-like
* drop to **`Collection`** when you want the rawest, most direct API surface

That rule matches the source closely because `Model` is a thin but opinionated coordination layer, while `Mongo` and `Collection` are intentionally closer to the driver and mongosh mental model. The APIs overlap on purpose, but they do not promise the same semantics.   


