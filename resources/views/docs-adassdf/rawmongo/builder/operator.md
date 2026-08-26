---
title: perator’s Quick Reference
description: CHAPTER 12 — Operator’s Quick Reference & Behavior Matrices
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/operator
category: perator’s Quick Reference
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


### **1. Purpose of This Chapter**

This chapter is the compact operator’s reference for `QueryBuilder`. It is meant for the moment when you already understand the module, but you want one place that answers the fast operational questions:

* Where should I create the builder from?
* Which terminal methods go through `get()`?
* Which helpers mutate the builder?
* When do cache, hydration, aggregation, and raw driver behavior actually apply?
* When should I stop using `QueryBuilder` and drop to `Collection`, `Model`, or `Mongo`?

`QueryBuilder` is a public RawMongo export, but it is still a thin façade over a real `Collection`, and its behavior changes materially depending on whether it came from `Collection.table()`, `Model.query()`, or `Mongo.table(name)`.    

---

### **2. One-Page Mental Model**

```text picker
entry path
   │
   ├─ Collection.table()      -> plain builder over raw Collection
   ├─ Model.query()           -> builder + modelClass + model cache engine
   └─ Mongo.table(name)       -> shell-style Collection -> builder
   │
   ▼
mutate builder state
   ├─ _filter
   ├─ _options
   ├─ _pipeline
   ├─ _isAggregation
   └─ _cacheTTL
   │
   ▼
pick terminal route
   ├─ get()-based reads
   ├─ direct find()-based helpers
   ├─ write helpers
   └─ atomic passthroughs
   │
   ▼
delegate to Collection / cursor / client command layer
```

A fresh builder always starts with a `collection`, optional `modelClass`, optional `cacheEngine`, plus empty `_filter`, `_options`, and `_pipeline`, with `_isAggregation = false` and `_cacheTTL = 0`. `get()` is then the central dispatcher: it chooses between `find(...).toArray()` and `aggregate(...).toArray()`, optionally goes through `cacheEngine.getOrFetch(...)`, and hydrates result arrays when `modelClass` exists.  

---

### **3. Builder Creation Quick Reference**

#### **3.1 Creation-path matrix**

| Entry path                                                                     | Actual construction                                               |      Hydration? |                                    Cache-aware `get()`? | Best fit                        |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------- | --------------: | ------------------------------------------------------: | ------------------------------- |
| `collection.table()`                                                           | `new QueryBuilder(this)`                                          |              No |                            No, unless manually injected | fluent plain-document reads     |
| `collection.query()`                                                           | alias of `table()`                                                |              No |                            No, unless manually injected | same as `table()`               |
| `Model.query()`                                                                | `new QueryBuilder(this._collection(), this, this._cacheEngine())` |             Yes | Yes, when a model cache exists and `cache(ttl)` is used | ORM-style hydrated reads        |
| `Model.where(...)`, `Model.select(...)`, `Model.orderBy(...)`, `Model.first()` | each starts with `this.query()`                                   |             Yes |                            Yes, same as `Model.query()` | short ORM convenience calls     |
| `Mongo.table(name)`                                                            | `new Mongo(name).table()`                                         |              No |                                           No by default | shell-style scripts and tooling |
| `new QueryBuilder(collection, modelClass, cache)`                              | manual                                                            | depends on args |                                         depends on args | explicit custom construction    |

The important difference is `Model.query()`: it injects the resolved collection, the model class, and the model cache engine. `Collection.table()` only injects a collection, and `Mongo.table(name)` reaches the builder by first returning a raw collection from `new Mongo(name)`.   

#### **3.2 Bootstrapping that makes these paths work**

| Bootstrap action                                     | Effect on builders                                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `MongoClient.connect()`                              | wires `Model.setClient(this)`, `Mongo.setClient(this)`, and sets default DB on both layers |
| `Model.setCache(cache)`                              | enables future `Model.query()` builders to inherit a cache engine                          |
| `MongoServiceProvider.boot()` with a `cache` binding | calls `Model.setCache(cache)`                                                              |
| `MongoServiceProvider.register()`                    | binds `QueryBuilder` into the container as the class/type                                  |

That is why `User.query()` and `Mongo.table('users')` become usable immediately after a successful driver connection, and why model-originated builders can become cache-aware in a provider-managed app.   

---

### **4. Terminal Method Behavior Matrix**

#### **4.1 Read-path matrix**

| Method          | Underlying route                                      | Honors `_pipeline` / aggregation mode? | Cache-aware? | Hydration behavior                                     |   Mutates builder? |
| --------------- | ----------------------------------------------------- | -------------------------------------: | -----------: | ------------------------------------------------------ | -----------------: |
| `get()`         | `find(...).toArray()` or `aggregate(...).toArray()`   |                                    Yes |          Yes | `_hydrateMany()` fast path, else `new modelClass(doc)` | No reset after run |
| `first()`       | `limit(1)` then `get()`                               |                                    Yes |          Yes | same as `get()`                                        |                Yes |
| `firstOrFail()` | `first()` + throw `Error("DocumentNotFound")` on miss |                                    Yes |          Yes | same as `get()`                                        |                Yes |
| `find(id)`      | `where("_id", id)` then `first()`                     |                                    Yes |          Yes | same as `get()`                                        |                Yes |
| `value(column)` | `select(column)` then `first()`                       |                                    Yes |          Yes | getter-aware if result exposes `get()`                 |                Yes |
| `pluck(column)` | `select(column)` then `get()`                         |                                    Yes |          Yes | getter-aware if result exposes `get()`                 |                Yes |
| `count()`       | `collection.countDocuments(_filter)`                  |                                     No |           No | none                                                   |                 No |
| `exists()`      | `first()` then boolean cast                           |                                    Yes |          Yes | same as `get()`                                        |                Yes |
| `doesntExist()` | negated `exists()`                                    |                                    Yes |          Yes | same as `get()`                                        |                Yes |

This is the core split in the module. The builder’s fluent read semantics really belong to `get()` and the helpers that call it. `count()` is a separate route that only sees `_filter`.  

#### **4.2 Large-result helpers**

| Method                       | Underlying route                                         | Cache-aware? | Aggregation-aware? | Hydration style            |              Mutates builder? |
| ---------------------------- | -------------------------------------------------------- | -----------: | -----------------: | -------------------------- | ----------------------------: |
| `paginate(perPage, page)`    | `countDocuments(_filter)` + direct `find(...).toArray()` |           No |                 No | `new modelClass(doc)` only | No permanent skip/limit write |
| `chunk(count, callback)`     | direct `find(...)` cursor                                |           No |                 No | `new modelClass(doc)` only |                            No |
| `lazy()`                     | direct `find(...)` cursor as async generator             |           No |                 No | `new modelClass(doc)` only |                            No |
| `chunkById(count, callback)` | repeated `get()` calls with `_id` windows                |          Yes |                Yes | same as `get()`            |                           Yes |

`chunkById()` is the outlier: unlike `paginate()`, `chunk()`, and `lazy()`, it repeatedly uses `get()`, so it preserves cache interception, builder-driven aggregation behavior, and the model bulk-hydration fast path.  

#### **4.3 Write and atomic helpers**

| Method                   | Underlying route                        | Single-doc or many-doc? | Notes                     |
| ------------------------ | --------------------------------------- | ----------------------: | ------------------------- |
| `insert(data)`           | `insertOne(data)` or `insertMany(data)` |             one or many | delegates directly        |
| `update(data)`           | `updateMany(_filter, { $set: data })`   |                    many | ignores limit/sort        |
| `delete()`               | `deleteMany(_filter)`                   |                    many | ignores limit/sort        |
| `increment(col, amount)` | `updateMany(_filter, { $inc: ... })`    |                    many | ignores limit/sort        |
| `decrement(col, amount)` | negative `increment(...)`               |                    many | same semantics            |
| `findOneAndUpdate(...)`  | `collection.findOneAndUpdate(...)`      |                     one | narrow overload detection |
| `findOneAndDelete(...)`  | `collection.findOneAndDelete(...)`      |                     one | narrow overload detection |

The write helpers are convenience wrappers over collection behavior, not model lifecycle writes. For atomic passthroughs, the builder wraps any truthy result with `new this.modelClass(result)` when a model class is present.  

---

### **5. State-Mutation Matrix**

#### **5.1 Explicit state writers**

| State slot            | Methods that write it                                                                    | Notes                                                     |
| --------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `_filter`             | `where`, `orWhere`, `whereIn`, `whereNotIn`, `whereNull`, `whereNotNull`, `whereBetween` | `orWhere()` can replace the whole filter with `$or`       |
| `_options.projection` | `project`, `select`, `addSelect`                                                         | `project()` replaces; `select()` merges includes          |
| `_options.sort`       | `orderBy`, `latest`, `oldest`                                                            | later same-key sort overwrites                            |
| `_options.skip`       | `skip`, `offset`                                                                         | last write wins                                           |
| `_options.limit`      | `take`, `limit`                                                                          | last write wins                                           |
| `_pipeline`           | `join`, `leftJoin`, `inRandomOrder`                                                      | stages append                                             |
| `_isAggregation`      | `join`, `leftJoin`, `inRandomOrder`                                                      | once set, later `get()` uses aggregation mode             |
| `_cacheTTL`           | `cache`                                                                                  | enables cache-aware `get()` only when cache engine exists |

These state writes are all visible directly in `builder.js`; there is no immutable builder clone path in the shown class.  

#### **5.2 Implicit mutators you should treat carefully**

| Method                       | Hidden mutation                                                    |
| ---------------------------- | ------------------------------------------------------------------ |
| `first()`                    | sets `limit(1)`                                                    |
| `firstOrFail()`              | inherits `first()` mutation                                        |
| `find(id)`                   | adds `_id` filter and sets `limit(1)`                              |
| `value(column)`              | adds projection and sets `limit(1)`                                |
| `pluck(column)`              | adds projection                                                    |
| `exists()` / `doesntExist()` | inherit `first()` mutation                                         |
| `chunkById()`                | adds ascending `_id` sort, limit, and moving `_id > lastId` filter |

This is the main reason short-lived builders are safer than reused builders.  

---

### **6. Filter and Operator Quick Reference**

#### **6.1 Supported `where()` forms**

| Form                               | Meaning                  |
| ---------------------------------- | ------------------------ |
| `where('age', 18)`                 | equality                 |
| `where('age', '>=', 18)`           | comparison               |
| `where({ age: 18, active: true })` | object-expanded equality |

`_whereInto()` also merges repeated comparison operators for the same field when the current field value is already an object, so range chaining like `>=` and `<` accumulates onto one filter field object. 

#### **6.2 Operator mapping**

| Builder operator | Emitted filter                                  |
| ---------------- | ----------------------------------------------- |
| `=`              | direct equality                                 |
| `!=`, `<>`       | `$ne`                                           |
| `>`              | `$gt`                                           |
| `>=`             | `$gte`                                          |
| `<`              | `$lt`                                           |
| `<=`             | `$lte`                                          |
| `like`           | case-insensitive anchored regex using `% -> .*` |

The `"like"` operator is implemented with a JavaScript `RegExp`, not SQL parser logic.  

#### **6.3 `_id` coercion quick reference**

| Method                      | `_id` handling                            |
| --------------------------- | ----------------------------------------- |
| `find(id)`                  | casts when `ObjectId.isValid(id)` is true |
| `where('_id', value)`       | casts 24-character strings                |
| `whereIn('_id', values)`    | casts 24-character string array members   |
| `whereNotIn('_id', values)` | same as `whereIn()`                       |

That means `_id` coercion is method-specific, not globally uniform.  

---

### **7. “Use This Instead” Guide**

| Requirement                     | Prefer                                                      | Why                                                                                      |
| ------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Hydrated fluent reads           | `Model.query()`                                             | builder gets model class + model cache engine                                            |
| Plain fluent reads              | `collection.table()` or `Mongo.table(name)`                 | no hydration overhead                                                                    |
| Raw collection escape hatch     | `Model.native()`                                            | keeps model-to-collection resolution, drops builder semantics                            |
| Explain plans                   | `Collection.explain()` or `Model.explain()`                 | builder `explain()` references `this.build()` in the shown code                          |
| Dotted-path pluck on plain docs | `Collection.pluck()` or `Model.pluck()`                     | builder `pluck()` uses direct property access unless getter exists                       |
| Exact random sample size        | `Collection.random(size)` or `Model.random(size)`           | builder `inRandomOrder()` snapshots current limit or `100`                               |
| Raw atomic metadata             | collection/model raw atomic helpers                         | builder atomics wrap truthy results as model instances                                   |
| Hydrated atomic document helper | `Model.findOneAndUpdateModel()` / `findOneAndDeleteModel()` | explicit hydrated variants already exist                                                 |
| Session / transaction control   | lower driver layer or `Model.native()`                      | session fields are injected in `MongoClient.executeCommand(...)`, not by builder helpers |

The lower layers are not fallback-only APIs. They are the correct APIs whenever you need exact driver options, dotted-path extraction on raw documents, explicit explain behavior, or session-aware command routing.      

---

### **8. Fast Warnings**

> **Warning**
> `join()` and `leftJoin()` are Mongo `$lookup` helpers. `leftJoin()` is only an alias, and `join()` ignores its `operator` argument. 

> **Warning**
> `paginate()`, `chunk()`, and `lazy()` are direct `find()` paths. They do not inherit cache interception from `get()`, and they do not honor `_pipeline` / `_isAggregation`. 

> **Warning**
> `dd()` is a hard stop. It calls `dump()` and then `process.exit(1)`. 

> **Warning**
> `QueryBuilder.explain()` is ⚠️ **Needs verification** in the shown source because it references `this.build()`, which is not defined in the visible class body. `Collection.explain()` and `Model.explain()` are clearer supported surfaces.   

---

### **9. Copy/Paste Patterns**

#### **9.1 Fresh builder per terminal intent**

```js picker
const email = await User.query().where('active', true).value('email');
const rows  = await User.query().where('active', true).get();
```

Use this pattern because `value()` mutates projection and limit state before executing. 

#### **9.2 Plain fluent read**

```js picker
const rows = await client
  .db()
  .collection('users')
  .table()
  .where('active', true)
  .latest()
  .limit(10)
  .get();
```

This creates a builder from `Collection.table()` and returns plain documents. 

#### **9.3 Hydrated fluent read with model cache participation**

```js picker
const users = await User
  .query()
  .where('role', 'admin')
  .cache(60)
  .get();
```

This uses model-originated builder construction and the cache-aware `get()` path.  

#### **9.4 Exact dotted-path pluck on raw docs**

```js picker
const emails = await User.native().pluck('profile.email', { active: true });
```

Prefer this over builder `pluck()` when dotted-path traversal matters.  

#### **9.5 Explicit atomic overload**

```js picker
const updated = await User
  .query()
  .findOneAndUpdate(
    { email: 'a@example.com' },
    { $set: { active: true } },
    { returnDocument: 'after' }
  );
```

The explicit three-argument form avoids overload ambiguity. 

---

### **10. Chapter Summary**

This chapter is the compact operational map for `QueryBuilder`.

The shortest accurate summary is:

* create the builder from the right layer
* remember that `get()` is the central rich execution path
* treat `paginate()`, `chunk()`, and `lazy()` as different routes, not aliases
* assume builders are mutable and short-lived unless you intentionally want state carry-forward
* drop to `Collection`, `Model`, or `Model.native()` when you need exact driver semantics, explain helpers, dotted-path pluck behavior, raw metadata, or session-aware execution. 