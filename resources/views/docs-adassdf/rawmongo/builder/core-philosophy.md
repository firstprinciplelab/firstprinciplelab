---
title: Core Philosophy
description: CHAPTER 1 — Introduction & Core Philosophy
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/core-philosophy
category: Core Philosophy
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


### **Table of Contents**

1. Introduction
2. What problem this module solves
3. When to use it vs not use it
4. Where it sits in the RawMongo stack
5. Mental model, lifecycle, and internal state
6. Quick start
7. Public surface preview
8. Important caveats already visible in the code
9. Chapter summary

---

### **1. Introduction**

`src/rawmongo/orm/builder.js` exports `QueryBuilder`, RawMongo’s fluent, stateful query-construction layer for common read and write workflows. It sits above the driver-facing `Collection` API, can optionally hydrate result arrays into model instances, and can optionally route reads through an injected cache engine. RawMongo also re-exports it from the package index as a public ORM-layer type.  

This module is not a separate database runtime. It does not own connections, sessions, sockets, or command execution. Instead, it accumulates query state in memory and then delegates execution to an existing driver `Collection`. That makes it a convenience layer, not a replacement for RawMongo’s native driver semantics.  

At a practical level, `QueryBuilder` gives RawMongo a Laravel-style fluent surface for filters, projections, ordering, pagination, chunking, and a few atomic helpers, while still preserving RawMongo’s underlying collection behavior for the actual database call. 

---

### **2. What Problem Does This Module Solve?**

RawMongo already exposes native `Collection`, `Db`, and `MongoClient` primitives. `QueryBuilder` exists because many application queries are repetitive at the driver level.

##### **✔ Challenge 1 — Common filters become noisy with raw driver calls**

A simple query with filtering, ordering, projection, and limiting is shorter and easier to read with chained methods than with repeated option objects.

##### **✔ Challenge 2 — Model hydration should be optional, not mandatory**

When a builder is created from `Model.query()`, RawMongo can return model instances instead of plain documents. When it is created from `Collection.table()`, it stays closer to raw collection behavior.  

##### **✔ Challenge 3 — Pagination and chunking are app-level patterns**

The module adds `paginate()`, `chunk()`, `lazy()`, and `chunkById()` so application code does not need to hand-roll those patterns repeatedly. 

##### **✔ Challenge 4 — Repeated reads may benefit from caching**

The builder can wrap `get()` with an injected cache engine through `cache(seconds)`, as long as the builder was constructed with a cache instance. The code expects a `getOrFetch(key, fn, ttl)` method on that cache object. 

##### **✔ Challenge 5 — Teams often want “ORM ergonomics” without losing native escape hatches**

`QueryBuilder` improves the common path, but it still relies on driver `Collection` methods for execution. When you need full driver behavior, you can drop back to `Collection`, `Mongo`, or `Model.native()` patterns elsewhere in RawMongo.   

---

### **3. When to Use It vs Not Use It**

#### **Use `QueryBuilder` when...**

| Scenario                                                                                  | Why `QueryBuilder` fits                                                                                        |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| You want fluent filters such as `where()`, `orWhere()`, `whereIn()`, and `whereBetween()` | The builder keeps query code compact and chainable.                                                            |
| You want projection, sorting, offset, and limit in one chain                              | `select()`, `project()`, `orderBy()`, `skip()`, `take()`, and aliases are built in.                            |
| You want application-level conveniences                                                   | `first()`, `firstOrFail()`, `value()`, `pluck()`, `paginate()`, `chunk()`, and `lazy()` are provided directly. |
| You want model hydration on reads                                                         | `Model.query()` constructs the builder with the model class so `get()` can return model instances.             |
| You want optional cache-aware reads                                                       | `cache(seconds)` activates a cache path when a cache engine was injected.                                      |

 

#### **Do not use `QueryBuilder` when...**

| Scenario                                                                               | Better choice                                                                                                    |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| You need raw cursor control, direct cursor modifiers, or driver-native cursor behavior | Use `Collection.find()` / `Collection.aggregate()` directly.                                                     |
| You need arbitrary aggregation pipelines                                               | Use `Collection.aggregate()` or `Model.aggregate()`; this builder only exposes a very small aggregation surface. |
| You need model save/delete/validation workflows                                        | Use `Model` instances and `Model.create()` / `save()` style APIs.                                                |
| You need shell-like raw collection access                                              | Use `Mongo.collection()` / `Mongo.get()` / `new Mongo(...)`.                                                     |
| You need connection/session lifecycle                                                  | Use `MongoClient`, `Db`, and `Collection` directly.                                                              |

   

> **Note**
> `QueryBuilder` is an ORM-layer convenience module. It does not replace driver concepts like `MongoClient`, `Db`, `Collection`, sessions, or raw cursors.  

---

### **4. Where It Sits in the RawMongo Stack**

`QueryBuilder` is a public ORM-layer class, but you usually do not instantiate it manually. RawMongo wires it in from three main entry points:

| Entry point                                 | What it returns                                                   | Builder context                         |
| ------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------- |
| `collection.table()` / `collection.query()` | `new QueryBuilder(this)`                                          | Raw collection only                     |
| `Model.query()`                             | `new QueryBuilder(this._collection(), this, this._cacheEngine())` | Collection + model class + cache engine |
| `Mongo.table(name)`                         | `new Mongo(name).table()`                                         | Raw collection first, then builder      |

  

One important integration detail is that `MongoClient.connect()` auto-wires `Model` and `Mongo` to the connected client and sets the default database name from the URI path. That makes `Model.query()` and `Mongo.table()` usable immediately after a successful client connection. 

> **Tip**
> If you want hydrated results and optional cache participation, start from `Model.query()`. If you want plain documents and direct collection semantics, start from `Collection.table()`.

---

### **5. Mental Model, Lifecycle, and Internal State**

`QueryBuilder` is best understood as a mutable state container with terminal methods.

#### **5.1 Internal state created by the constructor**

| Field            |  Default | Purpose                                     | Stable?             |
| ---------------- | -------: | ------------------------------------------- | ------------------- |
| `collection`     | required | Driver collection used for execution        | ✅ Publicly relevant |
| `modelClass`     |   `null` | Optional hydration target                   | ✅ Publicly relevant |
| `cacheEngine`    |   `null` | Optional cache adapter                      | ✅ Publicly relevant |
| `_filter`        |     `{}` | Accumulated query filter                    | ⚠️ Internal         |
| `_options`       |     `{}` | Find/options state and builder modifiers    | ⚠️ Internal         |
| `_pipeline`      |     `[]` | Aggregation stages added by builder helpers | ⚠️ Internal         |
| `_isAggregation` |  `false` | Switches `get()` into aggregation mode      | ⚠️ Internal         |
| `_cacheTTL`      |      `0` | Enables cache-aware `get()` when `> 0`      | ⚠️ Internal         |



#### **5.2 Lifecycle**

```text picker
Model.query() / Collection.table() / Mongo.table()
                    │
                    ▼
             QueryBuilder instance
                    │
     chain methods mutate in-memory state
     (_filter, _options, _pipeline, _cacheTTL)
                    │
                    ├─ get() / first() / paginate() / chunk() / lazy()
                    │      │
                    │      ├─ optional cacheEngine.getOrFetch(...)
                    │      ├─ collection.find(...) OR collection.aggregate(...)
                    │      └─ optional model hydration
                    │
                    ├─ insert() / update() / delete() / increment() / decrement()
                    │      └─ direct delegation to Collection write helpers
                    │
                    └─ findOneAndUpdate() / findOneAndDelete()
                           └─ direct delegation with overload logic
```

   

#### **5.3 Execution model**

`get()` is the center of the read path:

* In normal mode, it runs `collection.find(this._filter, this._options).toArray()`.
* In aggregation mode, it prepends `{ $match: this._filter }` to the builder pipeline, then appends `$sort`, `$skip`, `$limit`, and `$project` stages from `_options`, and finally runs `collection.aggregate(pipeline).toArray()`.
* If caching is enabled and a cache engine exists, it wraps the read in `cacheEngine.getOrFetch(...)`.
* If `modelClass` exists and the raw result is an array, it hydrates using `modelClass._hydrateMany()` when present, otherwise `new modelClass(doc)` per document. 

#### **5.4 The most important design truth**

The builder mutates itself.

That is not a side note. It is the core design. Methods like `where()`, `select()`, `orderBy()`, `cache()`, `limit()`, and `join()` all update the same builder instance and return `this`. Terminal helpers such as `first()`, `value()`, `pluck()`, `find()`, and `chunkById()` also mutate builder state before executing. Reusing a builder instance means reusing its accumulated state. 

---

### **6. Quick Start**

#### **6.1 Start from a raw collection**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const rows = await client
  .db()
  .collection('users')
  .table()
  .where('age', '>=', 18)
  .orderBy('createdAt', 'desc')
  .take(10)
  .get();

console.log(rows);

await client.close();
```

This path returns plain documents because the builder was created from `Collection.table()`, not from a model class.  

#### **6.2 Start from a model**

```js picker
import { MongoClient, Model } from '#rawmongo';

await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

class User extends Model {}

const admins = await User
  .where({ role: 'admin', active: true })
  .latest()
  .take(5)
  .get();

console.log(admins[0] instanceof User); // true
```

This path can hydrate results into `User` instances because `Model.query()` passes the model class into `QueryBuilder`. After `MongoClient.connect()`, `Model` has already been wired to the active client and default database.  

---

### **7. Public Surface Preview**

#### **7.1 Top-level export**

| Export         | Type  | Purpose                                                            | Stable?  |
| -------------- | ----- | ------------------------------------------------------------------ | -------- |
| `QueryBuilder` | Class | Fluent query construction and execution over a driver `Collection` | ✅ Public |

`QueryBuilder` is exported from `src/rawmongo/orm/builder.js` and re-exported from `src/rawmongo/index.js`.  

#### **7.2 High-level capability groups**

| Group                | Examples                                                                      |
| -------------------- | ----------------------------------------------------------------------------- |
| Query construction   | `where`, `orWhere`, `whereIn`, `whereBetween`, `select`, `project`, `orderBy` |
| Aggregation helpers  | `join`, `leftJoin`, `inRandomOrder`                                           |
| Read execution       | `get`, `first`, `firstOrFail`, `find`, `value`, `pluck`, `count`, `exists`    |
| Write execution      | `insert`, `update`, `delete`, `increment`, `decrement`                        |
| Large-result helpers | `paginate`, `chunk`, `lazy`, `chunkById`                                      |
| Atomic passthroughs  | `findOneAndUpdate`, `findOneAndDelete`                                        |
| Debug helpers        | `dump`, `dd`                                                                  |



#### **7.3 Events**

This module does not extend `EventEmitter` and does not emit events of its own. 

---

### **8. Important Caveats Already Visible in the Code**

> **Warning**
> `explain()` is not usable as written in the current code. `QueryBuilder.explain()` calls `this.build()`, but this class does not define `build()`. In addition, the cursor classes shown in `cursor.js` do not expose a cursor-level `explain()` method. Treat `QueryBuilder.explain()` as broken until surrounding code changes. ⚠️ Needs verification.  

> **Warning**
> `join()` and `leftJoin()` are Mongo aggregation helpers, not SQL join planners. The `operator` parameter is ignored, and `leftJoin()` is only an alias to `join()`. Both methods create a `$lookup` stage and set `as` to the table name. ✅ Confirmed. 

> **Note**
> Aggregation reads inside `get()` do not pass the full `_options` object into `collection.aggregate()`. In aggregation mode, the builder only converts `sort`, `skip`, `limit`, and `projection` into pipeline stages. Options set with `hint()`, `collation()`, `comment()`, `maxTimeMS()`, and `readConcern()` are stored on `_options`, but this `get()` path does not forward them to `aggregate()`. ✅ Confirmed. 

> **Note**
> The builder is intentionally mutable. `first()` sets `limit(1)`, `value()` and `pluck()` add projection state, `find()` adds an `_id` filter, and `chunkById()` adds sort, limit, and advancing `_id` constraints. Do not expect these helpers to leave the builder unchanged. ✅ Confirmed. 

> **Note**
> `_id` casting is not consistent across all methods. `find(id)` uses `ObjectId.isValid(id)`, but `_whereInto()`, `whereIn()`, and `whereNotIn()` cast based on 24-character string length for `_id` fields. That means the builder’s `_id` auto-cast behavior depends on which method you call. ✅ Confirmed. 

> **Warning**
> `dd()` is a hard-stop debug helper. It prints the builder state and then calls `process.exit(1)`. Combined with the `node:crypto` import used for cache-key hashing, this makes the module clearly Node-oriented rather than browser-safe. ✅ Confirmed. 

---

### **9. Chapter Summary**

`QueryBuilder` is RawMongo’s fluent ORM-layer builder for everyday query composition. Its value is not that it replaces the driver, but that it compresses frequent application patterns into a compact, chainable, stateful interface. It becomes more useful when created from `Model.query()` because it can hydrate results and participate in model-level caching, and it stays closer to the driver when created from `Collection.table()`.   

The key ideas to carry into the next chapter are simple: the builder is mutable, its terminal methods delegate to a real `Collection`, aggregation support is intentionally narrow, and a few caveats in the current implementation deserve attention before production use. 
