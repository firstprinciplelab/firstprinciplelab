---
title: Refactoring Playbook
description: CHAPTER 15 — Refactoring Playbook: Moving Between Raw, Fluent, and Model-Aware APIs
section: rawmongo-model
docPath: rawmongo/model
category: Refactoring Playbook
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

RawMongo exposes several overlapping ways to reach the same collection: `Model`, `Mongo`, `QueryBuilder`, and `Collection` are all exported from the package entrypoint, and `MongoClient.connect()` automatically wires both `Model` and `Mongo` to the connected client and assigns a default database from the connection URI. That means refactoring between these layers is a normal part of using the library, not an edge case. The important goal is to change abstraction level **without** accidentally changing validation, hydration, caching, or write semantics.  

### **1. What This Chapter Solves**

The earlier chapters explained each API in isolation. This chapter answers a different question:

**How do you move existing code from one RawMongo surface to another without semantic drift?**

That matters because the layers are similar in shape but not identical in behavior:

* `User.query()` creates a `QueryBuilder` with both `modelClass` and cache engine attached
* `Mongo.table("users")` creates a builder with neither of those
* instance `save()` validates and performs a broad `$set` update
* static raw writes do not validate and preserve operator-level intent
* `User.find(...)` is overloaded by argument type.     

### **2. Refactor Map at a Glance**

| Starting point                    | Move to                                                  | What improves                                     | What changes semantically                                      |
| --------------------------------- | -------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------- |
| `Mongo.table("users")`            | `User.query()`                                           | hydration, model helpers, cache-engine support    | results become model instances instead of plain documents      |
| `Mongo.collection("users")`       | `User.native()`                                          | model-scoped collection resolution                | still raw collection behavior                                  |
| raw `insertOne()` / `updateOne()` | `User.create()` / instance `save()`                      | schema validation and defaults on instance writes | updates become broad `$set` writes from `_doc`                 |
| instance `save()`                 | static `updateOne()` / `updateMany()`                    | precise operators and set-based writes            | validation/defaults stop happening automatically               |
| `User.find(filterObject)`         | `User.findById()` / `findOne()` / `User.query().first()` | explicit return shape                             | avoids overload ambiguity                                      |
| `User` static passthrough         | `User.native()`                                          | wider collection signature access                 | same lower collection layer, fewer model-level wrappers        |
| ad-hoc collection tooling         | `Mongo.table(...)`                                       | less ceremony                                     | no model hydration, no model relations, no model serialization |

This table follows directly from how each surface is constructed in source: `Model.query()` passes `(collection, modelClass, cacheEngine)`, `Collection.table()` passes only `(collection)`, and `Mongo.table(name)` simply returns `new Mongo(name).table()`.    

### **3. Promoting Raw Fluent Reads Into Model-Aware Reads**

The cleanest refactor in this module is moving from a collection-centric builder to a model-aware builder.

#### **Before**

```js picker
const admins = await Mongo
  .table("users")
  .where("role", "admin")
  .orderBy("_id", "desc")
  .get();
```

#### **After**

```js picker
const admins = await User
  .where("role", "admin")
  .orderBy("_id", "desc")
  .get();
```

The syntax looks nearly identical, but the constructor path is different. `Mongo.table("users")` becomes `new Mongo(name).table()`, and `Collection.table()` returns `new QueryBuilder(this)` with no `modelClass` and no cache engine. By contrast, `User.query()` returns `new QueryBuilder(this._collection(), this, this._cacheEngine())`, so later `get()` can hydrate into `User` instances and, when a cache engine is configured, `.cache(seconds)` can actually call `getOrFetch(...)`.    

#### **What changes in practice**

| Concern                                       | `Mongo.table("users")`                    | `User.query()`                         |
| --------------------------------------------- | ----------------------------------------- | -------------------------------------- |
| builder type                                  | `QueryBuilder`                            | `QueryBuilder`                         |
| `modelClass`                                  | `null`                                    | `User`                                 |
| cache engine                                  | `null` unless manually injected elsewhere | `User._cache` or global `Model._cache` |
| `get()` result                                | plain documents                           | `User[]`                               |
| `first()` result                              | plain document or `null`                  | `User` or `null`                       |
| accessors / `toJSON()` / relations on results | unavailable                               | available                              |

That means this refactor is appropriate when the later code path wants model behavior, not just builder syntax. If the code only needs plain documents, the raw builder may still be the simpler choice.  

> **Tip**
> This refactor is also the easiest way to make query caching real. On a `Mongo.table(...)` builder, `.cache(60)` only sets `_cacheTTL`; there is no cache engine attached by default. On a `User.query()` builder, the cache engine can come from `User.setCache(...)` or global `Model.setCache(...)`.   

### **4. Promoting Raw Writes Into Validated Model Writes**

Another common refactor is moving from raw collection-style writes to instance persistence.

#### **Before**

```js picker
await Mongo.collection("users").insertOne({
  email: "ada@example.com",
  first_name: "Ada",
});
```

#### **After**

```js picker
const user = await User.create({
  email: "ada@example.com",
  first_name: "Ada",
});
```

This is a real semantic change. `User.create()` allocates an instance and then calls instance `save()`. `save()` always runs instance `validate()` first, and `validate()` only uses `this.constructor.schema`. On update, `save()` builds one `$set` document from every enumerable non-`_id` field in `_doc`; it does not preserve operator-level intent from the old raw write. 

#### **When this promotion is a good fit**

Use it when you want:

* schema validation
* schema defaults applied on instance writes
* model instances returned immediately
* accessor/mutator behavior and `toJSON()` on the same object lifecycle

Use it only when a document-centric persistence flow is appropriate. Raw collection writes and static raw model writes still exist for maintenance jobs, operator-heavy updates, or set-based workflows.  

> **Warning**
> This promotion does **not** mean `static get defaults()` starts applying. The instance validation path reads `schema`, not `defaults`. If you want defaults during `save()`, they need to live inside `schema` rules handled by `Validator`.  

### **5. Demoting Instance Writes Into Precise Operator Writes**

The reverse refactor is equally important.

#### **Before**

```js picker
const user = await User.findById(id);
delete user._doc.reset_token;
await user.save();
```

#### **After**

```js picker
await User.updateOne(
  { _id: id },
  { $unset: { reset_token: "" } }
);
```

This demotion is the right move whenever the original instance path is too broad. Instance `save()` always validates and, on the update branch, sends one `$set` containing the full enumerable document minus `_id`. Raw `updateOne()` and `updateMany()` preserve the operator document you pass in, because they forward into the collection update path instead of rebuilding it from `_doc`.  

#### **Choose this demotion when you need**

| Need                                           | Better entry point                    |
| ---------------------------------------------- | ------------------------------------- |
| `$unset`, `$inc`, or operator-specific writes  | static raw update helpers             |
| set-based multi-document updates               | `updateMany()` or builder `.update()` |
| maintenance jobs or batch transitions          | raw collection/model static writes    |
| avoiding validation on trusted internal writes | static/raw writes                     |

This is one of the clearest semantic boundaries in `model.js`: instance writes are document-shaped and validation-aware; raw writes are operator-shaped and validation-agnostic.   

### **6. Replacing Ambiguous APIs With Explicit Ones**

`User.find(...)` is convenient, but it is not the best refactor target because the return type depends on the argument shape.

```js picker
User.find("6650d8d7d1b15c7fb8b52411"); // ORM lookup mode
User.find({ role: "admin" });         // raw cursor mode
```

The implementation checks `typeof arg === "string" || arg instanceof ObjectId`; those values route to `this.query().find(arg)`, while everything else routes to `this._collection().find(arg || {}, options)`. During refactors, prefer explicit APIs such as `findById()`, `findOne()`, `query().first()`, or `native().find(...)` so the return shape is obvious from the call site. 

#### **Refactor-safe replacements**

| Intent                        | Prefer                                                    |
| ----------------------------- | --------------------------------------------------------- |
| one hydrated model by id      | `User.findById(id)`                                       |
| one raw document              | `User.findOne(filter)`                                    |
| one hydrated model by filter  | `User.query().where(...).first()`                         |
| raw cursor                    | `User.native().find(filter)` or `User.find(filterObject)` |
| relation-scoped single result | `relationBuilder.first()`                                 |

This makes maintenance easier because later readers do not need to remember the `find()` overload rule before understanding the call.  

### **7. Keeping Tooling on `Mongo.table(...)` When Model Semantics Do Not Help**

Not every refactor should move upward into `Model`. The migration tooling already shows a good counterexample: `Migrator.run()` uses `Mongo.table('migrations').pluck('migration')` and `Mongo.table('migrations').insert(...)` instead of defining a `Migration` model subclass. That is a strong signal that collection-centric tooling can stay on `Mongo.table(...)` when model hydration, relations, and serialization add little value. 

#### **Keep tooling on `Mongo.table(...)` when**

* the collection is operational rather than domain-facing
* you only need fluent filtering and direct writes
* plain documents are fine
* a dedicated model class would be mostly boilerplate

#### **Promote tooling into a model only when**

* schema-backed instance writes matter
* model instances improve readability
* relations or serialization hooks are genuinely useful
* polymorphic registration or app-specific helpers belong on the class

This is not an ideological choice. It is a matter of using the smallest abstraction that preserves the behavior you actually need. `Mongo.table(...)` already provides fluent syntax without introducing model hydration.   

### **8. Escaping From Model Wrappers to `native()`**

Sometimes the refactor should go downward only one level, not all the way to `Mongo.collection(...)`.

#### **Before**

```js picker
await User.dropIndex("email_unique");
```

#### **After**

```js picker
await User.native().dropIndex("email_unique", { maxTimeMS: 1000 });
```

The reason is not that `User.dropIndex(...)` is wrong. It is that some static model wrappers intentionally expose a narrower signature than the underlying collection method. In `model.js`, `dropIndex()` takes only `indexName`, while `Collection.dropIndex(indexName, options = {})` accepts the full second argument. `native()` is the correct model-scoped escape hatch when you want the resolved collection but need the wider raw method surface.  

#### **When `native()` is the right refactor target**

* you still want the model’s resolved collection context
* you need raw collection method signatures
* you do **not** need to abandon the model class entirely
* you understand that `native()` still returns RawMongo’s own `Collection`, not a different driver implementation

That last point matters: `native()` broadens access, but it does not change lower-layer behavior.  

### **9. Boot Refactors: Remove Redundant Wiring, Keep Explicit Registration**

A common cleanup refactor is to simplify boot code after a switch to `MongoClient.connect()`.

#### **Before**

```js picker
const client = await new MongoClient(uri).connect();
Model.setClient(client);
Mongo.setClient(client);
Model._dbName = "app";
Mongo.setDbName("app");
```

#### **After**

```js picker
await new MongoClient(uri).connect();
```

`MongoClient.connect()` already calls `Model.setClient(this)` and `Mongo.setClient(this)`, then derives the default database from the URI path and writes that value into both `Model` and `Mongo`. So manual client wiring is usually redundant in normal application startup. 

The important exception is polymorphic setup. `Model.register(...)` and `Model.registerAs(...)` are still valuable explicit boot-time calls, because `morphTo()` only falls back to a generic dynamic subclass when it cannot resolve a registered class. Keeping explicit registration during boot remains the safer choice for custom collection names and app-specific model behavior.  

### **10. Refactor Checklist for Semantic Drift**

Use this checklist before and after moving code between RawMongo layers.

| Question                                                     | Why it matters                                                                             |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Will results become model instances or stay plain documents? | `User.query()` hydrates; `Mongo.table()` does not                                          |
| Should validation/defaults happen automatically?             | only instance `save()` does that                                                           |
| Is the write operator-shaped or document-shaped?             | static/raw writes preserve operators; `save()` rebuilds a broad `$set`                     |
| Is `.cache(seconds)` expected to work?                       | it needs a cache engine, which `User.query()` can inject and `Collection.table()` does not |
| Is the builder aggregation-backed?                           | `get()` honors aggregation mode, but `paginate()`, `chunk()`, and `lazy()` use `find()`    |
| Are you relying on raw atomic metadata?                      | hydrated builder/model wrappers can wrap whatever truthy result they receive               |
| Is the method signature narrower on the model class?         | `native()` may be needed instead of the model wrapper                                      |

Every row above is grounded in the current source: the builder constructor defaults `modelClass = null`, `get()` uses the cache engine only when present, `paginate()` / `chunk()` / `lazy()` go through `collection.find(...)`, and builder atomic passthroughs wrap a truthy result in `new this.modelClass(result)` when a model class exists.   

> **Warning**
> The two refactors most likely to change behavior silently are:
>
> 1. moving from raw writes to instance `save()`
> 2. moving from `Mongo.table(...)` to `User.query()`
>
> The first introduces validation and broad `$set` updates. The second introduces hydration and potential cache-engine use.   

### **11. Closing Guidance**

The safest way to refactor in RawMongo is to move only one abstraction level at a time:

* raw collection → model-scoped raw collection with `native()`
* collection builder → model-aware builder with `query()`
* raw writes → instance persistence only when validation and document-shaped updates are desired
* instance persistence → raw writes only when operator precision matters

That approach keeps behavior legible because each layer adds a specific, source-visible set of semantics rather than a vague “higher-level” abstraction. RawMongo is designed to let you move between those layers deliberately; the important part is recognizing exactly what you gain and what you give up at each step.    


