---
title: Model Convenience Proxies
description: CHAPTER 14 — Model Convenience Proxies: Which Static APIs Use QueryBuilder and Which Bypass It
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/model
category: Model Convenience Proxies
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---
 *(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Exists**

`QueryBuilder` is a public RawMongo export, but many developers will touch it indirectly through `Model` static methods long before they instantiate or chain a builder explicitly. That makes one distinction operationally important:

**some `Model` static APIs are true `QueryBuilder` proxies, while many others bypass `QueryBuilder` entirely and delegate straight to the underlying `Collection`.**

That difference changes return types, hydration behavior, cache participation, aggregation support, dotted-path behavior, and explain-path safety. `Model.query()` creates `new QueryBuilder(this._collection(), this, this._cacheEngine())`, while several other `Model` methods call `this._collection()` directly instead.   

---

### **2. The Split at a Glance**

#### **2.1 High-level map**

| `Model` API                                                                                 | Uses `QueryBuilder`? | Underlying route                                                  | Typical return style      |
| ------------------------------------------------------------------------------------------- | -------------------: | ----------------------------------------------------------------- | ------------------------- |
| `query()`                                                                                   |                  Yes | `new QueryBuilder(this._collection(), this, this._cacheEngine())` | builder                   |
| `where(...)`                                                                                |                  Yes | `this.query().where(...)`                                         | builder                   |
| `select(...)`                                                                               |                  Yes | `this.query().select(...)`                                        | builder                   |
| `orderBy(...)`                                                                              |                  Yes | `this.query().orderBy(...)`                                       | builder                   |
| `first()`                                                                                   |                  Yes | `this.query().first()`                                            | hydrated model or `null`  |
| `find(id)` when `id` is string/ObjectId                                                     |                  Yes | `this.query().find(id)`                                           | hydrated model or `null`  |
| `find(filterObject)`                                                                        |                   No | `this._collection().find(filter, options)`                        | raw `FindCursor`          |
| `findOne(...)`                                                                              |                   No | `this._collection().findOne(...)`                                 | plain document            |
| `aggregate(...)`                                                                            |                   No | `this._collection().aggregate(...)`                               | raw `AggregationCursor`   |
| `countDocuments(...)`                                                                       |                   No | `this._collection().countDocuments(...)`                          | number                    |
| `distinct(...)`                                                                             |                   No | `this._collection().distinct(...)`                                | raw values                |
| `watch(...)`                                                                                |                   No | `this._collection().watch(...)`                                   | `ChangeStream`            |
| `explain(...)`                                                                              |                   No | `this._collection().explain(...)`                                 | collection explain helper |
| `findById(...)`, `findBy(...)`, `findAllBy(...)`, `findByEmail(...)`, `findByUsername(...)` |                   No | collection helper, then hydrate                                   | hydrated model(s)         |
| `pluck(...)`                                                                                |                   No | `this._collection().pluck(...)`                                   | plain values              |
| `random(...)`                                                                               |                   No | `this._collection().random(...)`, then hydrate                    | hydrated models           |
| `latest(...)`, `oldest(...)`                                                                |                   No | collection helper, then hydrate                                   | hydrated models           |
| `chunk(...)`                                                                                |                   No | collection helper, then hydrate batch                             | callback batches          |
| raw atomic helpers                                                                          |                   No | `this._collection().findOneAndUpdate/Delete(...)`                 | raw collection result     |
| hydrated atomic variants                                                                    |                   No | raw collection helper, then `_hydrateOne(...)`                    | hydrated model or `null`  |
| `native()`                                                                                  |    No builder at all | `this._collection()`                                              | raw `Collection`          |

That table is the practical contract of `Model`’s interaction with `QueryBuilder`. It is not enough to know that both live in the ORM layer; you also need to know which static methods actually start a builder and which ones skip it.   

---

### **3. The True Builder Entry: `Model.query()`**

#### **3.1 Exact construction**

`Model.query()` is the canonical model-to-builder bridge:

```js picker
static query() {
    return new QueryBuilder(this._collection(), this, this._cacheEngine());
}
```

That means a builder created from a model receives three things at construction time:

* the subclass-resolved `Collection`
* the model class itself
* the model cache engine, if one exists  

#### **3.2 Why that matters**

Because the builder receives both `modelClass` and `cacheEngine`, model-originated builders can do two things that plain collection builders do not do by default:

* hydrate `get()` results into model instances
* route `get()` through `cacheEngine.getOrFetch(...)` when `cache(ttl)` is used and a cache engine exists  

`Model._cacheEngine()` returns `this._cache || Model._cache`, and `Model._collection()` caches the resolved collection handle per subclass using the current client epoch, db name, and collection name. That makes `Model.query()` both context-aware and optimized for repeated use. 

> **Note**
> `Model.query()` is the only model static entry that directly creates a `QueryBuilder`. Every other builder-flavored model convenience method delegates to `query()` first.

---

### **4. Tiny Proxies That Really Are Builder Proxies**

#### **4.1 Direct builder pass-throughs**

These static methods are true thin proxies:

```js picker
static where(...args) {
    return this.query().where(...args);
}

static select(...args) {
    return this.query().select(...args);
}

static orderBy(...args) {
    return this.query().orderBy(...args);
}

static first() {
    return this.query().first();
}
```

So these are genuine builder starts, not special-purpose model helpers. They inherit all the usual builder semantics, including mutable terminal helpers, aggregation mode, and cache-aware `get()` behavior where applicable.  

#### **4.2 Practical consequence**

These two snippets are the same category of operation:

```js picker
const q = User.query().where('active', true);
const q2 = User.where('active', true);
```

Both create model-backed builders. Both can later use `get()`, `first()`, `paginate()`, `chunkById()`, atomic builder passthroughs, and so on.

---

### **5. `Model.find(...)` Is a Split API, Not a Single Mode**

This is one of the most important integration details in the entire model layer.

#### **5.1 Exact behavior**

`Model.find(arg, options)` does this:

```js picker
if (typeof arg === "string" || arg instanceof ObjectId) {
    return this.query().find(arg);
}
return this._collection().find(arg || {}, options);
```

So the same method name has two execution modes:

| Call shape                     | Route               | Return style                    |
| ------------------------------ | ------------------- | ------------------------------- |
| `User.find("64...")`           | builder path        | hydrated model lookup semantics |
| `User.find(new ObjectId(...))` | builder path        | hydrated model lookup semantics |
| `User.find({ active: true })`  | raw collection path | `FindCursor`                    |

That behavior is explicitly documented in the code comment as “Universal Find.” 

#### **5.2 Why this matters**

This means `Model.find(...)` is not uniformly “ORM mode” or “driver mode.” It changes category based on the argument type.

##### **Example**

```js picker
const one = await User.find("65f2e4d4c8d9b31d9f1c5a10");
const manyCursor = User.find({ active: true });
```

The first call uses `QueryBuilder.find(id)`, which itself casts valid string ids with `ObjectId.isValid(...)`, appends an `_id` filter, and then executes `first()`. The second call skips the builder entirely and returns a raw cursor from the collection.  

> **Warning**
> Do not assume `Model.find(...)` always returns the same type. It is a deliberate dual-mode API.

---

### **6. Model Helpers That Bypass QueryBuilder but Still Hydrate**

A second group of `Model` methods does **not** use `QueryBuilder`, but still returns hydrated models by calling raw collection helpers first and then `_hydrateOne(...)` or `_hydrateMany(...)`.

#### **6.1 Hydrated lookup helpers**

| Method                     | Underlying route                                       | Hydration            |
| -------------------------- | ------------------------------------------------------ | -------------------- |
| `findById(id)`             | `this._collection().findById(id, options)`             | `_hydrateOne(doc)`   |
| `findBy(field, value)`     | `this._collection().findBy(field, value, options)`     | `_hydrateOne(doc)`   |
| `findAllBy(field, value)`  | `this._collection().findAllBy(field, value, options)`  | `_hydrateMany(docs)` |
| `findByEmail(email)`       | `this._collection().findByEmail(email, options)`       | `_hydrateOne(doc)`   |
| `findByUsername(username)` | `this._collection().findByUsername(username, options)` | `_hydrateOne(doc)`   |

These methods are model conveniences, but they are **collection helper wrappers**, not builder wrappers. 

#### **6.2 Collection helper hydration wrappers**

| Method                  | Underlying route                      | Hydration                           |
| ----------------------- | ------------------------------------- | ----------------------------------- |
| `random(size)`          | `this._collection().random(size)`     | `_hydrateMany(docs)`                |
| `latest(limit)`         | `this._collection().latest(limit)`    | `_hydrateMany(docs)`                |
| `oldest(limit)`         | `this._collection().oldest(limit)`    | `_hydrateMany(docs)`                |
| `chunk(size, callback)` | `this._collection().chunk(size, ...)` | each batch hydrated before callback |

Again, these are not builder paths. They do not go through `Model.query()` first.  

---

### **7. Why “Hydrated but Not Builder-Backed” Matters**

This is where developers often misread the API.

#### **7.1 `User.latest(5)` is not builder `latest()`**

At the builder layer:

```js picker
latest(column = "createdAt") {
    return this.orderBy(column, "desc");
}
```

So `QueryBuilder.latest()` defaults to `createdAt` descending. 

At the collection layer:

```js picker
async latest(limit = 1) {
    return this.find().sort({ _id: -1 }).limit(limit).toArray();
}
```

And `Model.latest(limit)` hydrates that collection result. So `User.latest(5)` means `_id` descending, not `createdAt` descending.  

##### **Comparison**

| Call                                  | Sort basis             |
| ------------------------------------- | ---------------------- |
| `User.query().latest().take(5).get()` | `createdAt` descending |
| `User.latest(5)`                      | `_id` descending       |

> **Note**
> These are both valid APIs. They just come from different layers and answer slightly different questions.

---

#### **7.2 `User.random(5)` is not builder `inRandomOrder()`**

`Model.random(size)` delegates to `Collection.random(size)`, which runs:

```js picker
aggregate([{ $sample: { size } }]).toArray()
```

and then hydrates the returned docs.  

By contrast, builder `inRandomOrder()` snapshots sample size from the **current** limit or defaults to `100`:

```js picker
this._pipeline.push({ $sample: { size: this._options.limit || 100 } });
```

So these are not equivalent:

```js picker
await User.random(5);
await User.query().limit(5).inRandomOrder().get();
await User.query().inRandomOrder().limit(5).get();
```

Only the first and second reliably start with a sample size of `5`. The third samples `100` first, then limits to `5`. 

---

#### **7.3 `User.pluck(...)` is not builder `pluck(...)`**

`Model.pluck(field, filter)` delegates to `Collection.pluck(field, filter)`, and collection `pluck()` traverses dotted paths using:

```js picker
field.split(".").reduce((obj, key) => obj?.[key], doc)
```

So dotted paths work on raw collection docs.  

Builder `pluck(column)` behaves differently. It calls `select(column)`, then `get()`, and extracts values with either `doc.get(column)` or direct property access `doc[column]`. That means plain-document builder pluck does **not** do dotted-path traversal unless the result object implements `get()`. 

##### **Comparison**

| Call                                                        |                  Dotted path on plain docs? |
| ----------------------------------------------------------- | ------------------------------------------: |
| `User.pluck('profile.email', { active: true })`             |                                         Yes |
| `User.query().where('active', true).pluck('profile.email')` | No, unless getter exists on hydrated object |

> **Tip**
> Use `Model.pluck()` when dotted-path extraction is the requirement. Use builder `pluck()` when fluent builder state matters more.

---

### **8. Model Helpers That Bypass QueryBuilder Entirely**

A large part of the `Model` surface is just a raw or near-raw collection façade.

#### **8.1 Direct collection passthroughs**

These all skip the builder:

| Method family                                                      | Route                               |
| ------------------------------------------------------------------ | ----------------------------------- |
| `findOne`, `estimatedDocumentCount`, `countDocuments`              | `this._collection().<method>(...)`  |
| `aggregate`, `distinct`, `watch`, `bulkWrite`                      | `this._collection().<method>(...)`  |
| `updateOne`, `updateMany`, `replaceOne`, `deleteOne`, `deleteMany` | `this._collection().<method>(...)`  |
| `createIndex`, `createIndexes`, `dropIndex`, `listIndexes`, etc.   | `this._collection().<method>(...)`  |
| stats / diagnostics / management / sharding helpers                | `this._collection().<method>(...)`  |
| `native()`                                                         | returns `this._collection()` itself |

These are not builder sugar. They are raw collection access behind model naming and collection resolution.  

#### **8.2 Why this is a good design choice**

The model layer preserves two parallel lanes:

* a fluent builder lane for common app queries
* a raw collection lane for exact driver behavior

That is why `Model.native()` exists and why so many model methods simply forward to `_collection()`. 

---

### **9. Explain Paths: Model Uses Collection Explain, Not Builder Explain**

This is an important safety and correctness distinction.

#### **9.1 Model explain route**

`Model.explain(verbosity)` is:

```js picker
static explain(verbosity) {
    return this._collection().explain(verbosity);
}
```

So model explain is explicitly collection-backed. 

Collection explain returns an object with:

* `find(filter, options)`
* `aggregate(pipeline, options)`
* `count(filter, options)` 

#### **9.2 Why that is safer than builder explain in the shown source**

The shown `QueryBuilder.explain()` contains:

```js picker
const { filter, options } = this.build();
```

but the visible builder class does not define `build()`. That makes the model’s choice to delegate to collection explain especially important in practice. 

> **Warning**
> For explain workflows, `Model.explain()` and `Collection.explain()` are the better-supported surfaces in the shown source.

##### **Example**

```js picker
const plan = await User
  .explain('queryPlanner')
  .find({ active: true });
```

That path is grounded in the collection implementation, not the incomplete builder explain path. 

---

### **10. Atomic Methods: Raw vs Hydrated Model APIs vs Builder Passthroughs**

#### **10.1 Raw model atomic helpers**

These model methods are direct pass-throughs:

```js picker
static async findOneAndUpdate(filter, update, options) {
    return this._collection().findOneAndUpdate(filter, update, options);
}

static async findOneAndDelete(filter, options) {
    return this._collection().findOneAndDelete(filter, options);
}
```

So they preserve collection-level return behavior, including metadata-return cases. 

#### **10.2 Explicit hydrated atomic variants**

The model layer also exposes opt-in hydrated variants:

```js picker
static async findOneAndUpdateModel(filter, update, options) {
    const doc = await this._collection().findOneAndUpdate(filter, update, options);
    return this._hydrateOne(doc);
}

static async findOneAndDeleteModel(filter, options) {
    const doc = await this._collection().findOneAndDelete(filter, options);
    return this._hydrateOne(doc);
}
```

These are explicit and unambiguous. 

#### **10.3 Why this matters for builder users**

Builder atomic passthroughs wrap any truthy result with `new this.modelClass(result)`. That means model-backed builder atomics can accidentally wrap metadata objects when collection `includeResultMetadata` is used. The explicit `Model.findOneAndUpdateModel(...)` and `Model.findOneAndDeleteModel(...)` helpers are often clearer choices when you want hydration by intent rather than by builder side effect.  

---

### **11. Bootstrap and Provider Effects on Model-Originated Builders**

#### **11.1 Driver bootstrap**

`MongoClient.connect()` does more than open a connection. It also runs:

* `Model.setClient(this)`
* `Mongo.setClient(this)`
* sets default db on `Model._dbName`
* sets default db on `Mongo` 

That means `Model.query()` starts working immediately after a successful driver connect, because `_resolveClient()` and `_collection()` now have the required global wiring. 

#### **11.2 Provider bootstrap**

`MongoServiceProvider` binds the `QueryBuilder` class into the container and, during boot, resolves `cache` when available and calls `Model.setCache(cache)`. That affects future `Model.query()` builders because `Model._cacheEngine()` is what gets passed into the builder constructor. 

> **Note**
> Provider boot does not instantiate builders for you. It prepares the environment that makes model-created builders context-rich.

---

### **12. Practical Recipes**

#### **12.1 Real builder proxy**

```js picker
const users = await User
  .where('active', true)
  .orderBy('createdAt', 'desc')
  .get();
```

This is a true builder flow because `where()` and `orderBy()` both start from `this.query()`. 

---

#### **12.2 Dual-mode `find()`**

```js picker
const one = await User.find('65f2e4d4c8d9b31d9f1c5a10'); // builder lookup
const cursor = User.find({ active: true });              // raw FindCursor
```

Use the first when you want a one-record ORM-style lookup. Use the second when you want raw cursor behavior. 

---

#### **12.3 Exact dotted-path pluck**

```js picker
const emails = await User.pluck('profile.email', { active: true });
```

Prefer this over builder `pluck()` when dotted-path traversal is required.  

---

#### **12.4 Explicit hydrated atomic update**

```js picker
const user = await User.findOneAndUpdateModel(
  { email: 'a@example.com' },
  { $set: { active: true } },
  { returnDocument: 'after' }
);
```

Use this when you want a hydrated document result from an atomic update without relying on builder wrapping behavior. 

---

#### **12.5 Collection explain through model context**

```js picker
const plan = await User
  .explain('queryPlanner')
  .find({ active: true });
```

This uses collection explain, not builder explain.  

---

### **13. Consumer Guidance**

#### **13.1 Use `Model.query()` or builder proxies when...**

* you want fluent filters, sorting, projections, and builder chaining
* you want builder-driven aggregation helpers like `join()` or `inRandomOrder()`
* you want cache-aware `get()` on a model-originated builder
* you want model hydration through the builder path  

#### **13.2 Use model collection-backed helpers when...**

* you want dotted-path `pluck()`
* you want collection-native `latest()`, `oldest()`, or `random()` semantics
* you want direct explain helpers
* you want raw cursor behavior from `find(filter)` or `aggregate(...)`
* you want explicit raw or hydrated atomic variants without builder overload inference   

#### **13.3 Use `Model.native()` when...**

* you want the correct model-to-collection resolution
* but you do not want any builder or model convenience semantics on the next call 

---

### **14. Chapter Summary**

The important truth is simple:

**`Model` is not just a builder factory. It is a layered façade that sometimes creates `QueryBuilder`, sometimes delegates straight to `Collection`, and sometimes delegates to `Collection` and then hydrates the result.**

The most important boundaries are:

* `query()`, `where()`, `select()`, `orderBy()`, and `first()` are true builder entry points
* `find(...)` is dual-mode and changes behavior by argument type
* many “nice” model helpers such as `pluck`, `random`, `latest`, `oldest`, `chunk`, and `explain` are collection-backed, not builder-backed
* explicit hydrated atomic helpers already exist, so builder atomic wrapping is not the only way to get hydrated results
* `Model.native()` remains the clean escape hatch when exact driver semantics matter    

Understanding those distinctions makes the builder easier to use correctly because it shows where the model layer is truly “builder sugar” and where it is deliberately something else.