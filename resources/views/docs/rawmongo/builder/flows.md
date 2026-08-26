---
title: End-to-End Call Flows
description: CHAPTER 11 — End-to-End Call Flows, Sequence Diagrams, and Runtime Paths
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/flows
category: End-to-End Call Flows
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---
*(Production-Grade, Enterprise-Level Documentation)*
---

### **1. Why This Chapter Exists**

The earlier chapters documented the `QueryBuilder` API and its behavioral edges. This chapter answers a different production question:

**What actually happens, step by step, after a builder is created and a terminal method is called?**

That matters because `QueryBuilder` is public and re-exported from the RawMongo package index, but it is still only one layer in a larger runtime chain. A typical request starts at `Model.query()`, `Collection.table()`, or `Mongo.table(name)`, passes through mutable builder state, dispatches into a real `Collection`, and only then reaches cursor iteration or low-level command execution.   

---

### **2. Runtime Stack in One View**

#### **2.1 Layer map**

| Layer                  | What happens there                                           | Typical entry points                                       |
| ---------------------- | ------------------------------------------------------------ | ---------------------------------------------------------- |
| Entry layer            | Resolve client, db, collection, model context, cache context | `Model.query()`, `Collection.table()`, `Mongo.table(name)` |
| Builder layer          | Accumulate `_filter`, `_options`, `_pipeline`, `_cacheTTL`   | `where()`, `select()`, `join()`, `cache()`, `limit()`      |
| Dispatch layer         | Choose a terminal path                                       | `get()`, `paginate()`, `chunk()`, `findOneAndUpdate()`     |
| Driver layer           | Execute against a real collection                            | `find()`, `aggregate()`, `countDocuments()`, write helpers |
| Cursor / command layer | Materialize arrays, stream batches, or send wire commands    | `toArray()`, async iteration, `executeCommand()`           |

The code proves all five layers exist. `Model.query()` constructs a builder with a resolved collection, model class, and cache engine; `Collection.table()` constructs a builder over a raw collection; `Mongo.table(name)` routes through `new Mongo(name).table()`. The builder then delegates into collection methods such as `find()` and `aggregate()`, while cursor materialization happens lower in the driver layer.     

#### **2.2 End-to-end ladder**

```text picker
Model.query() / Collection.table() / Mongo.table(name)
                    │
                    ▼
             QueryBuilder instance
                    │
        mutate _filter / _options / _pipeline / _cacheTTL
                    │
                    ▼
          terminal method chooses execution route
                    │
        ┌───────────┼────────────┬──────────────┐
        ▼           ▼            ▼              ▼
       get()    paginate()   writes      atomic passthroughs
        │           │            │              │
        ▼           ▼            ▼              ▼
  find() or      find()      collection     collection
 aggregate()                  write helper   findAndModify helper
        │
        ▼
 FindCursor / AggregationCursor
        │
        ▼
   toArray() / async iteration / command execution
```

One additional low-level fact is important: once the driver reaches `MongoClient.executeCommand(...)`, session data is injected there, not in the builder. The client adds `$db`, and when `options.session` is present it also injects `lsid`, transaction number, autocommit, and `startTransaction` flags. That is why explicit session-heavy work belongs primarily to lower driver surfaces. 

---

### **3. Flow A — `Model.query() ... get()`**

#### **3.1 Sequence**

```js picker
const rows = await User
  .query()
  .where('active', true)
  .cache(60)
  .get();
```

```text picker
User.query()
  -> Model._collection()
  -> Model._cacheEngine()
  -> new QueryBuilder(collection, User, cache)
  -> where('active', true)
  -> cache(60)
  -> get()
     -> optional _generateCacheKey()
     -> optional cacheEngine.getOrFetch(...)
     -> performQuery()
        -> collection.find(...) OR collection.aggregate(...)
     -> hydrate via User._hydrateMany(...) or new User(doc)
```

#### **3.2 What the code proves**

`Model.query()` returns `new QueryBuilder(this._collection(), this, this._cacheEngine())`. `Model._cacheEngine()` resolves either the subclass cache or the global model cache, and `Model._resolveClient()` throws if no client has been wired yet. `Model._collection()` also caches the resolved collection handle per subclass using the current client epoch, db name, and collection name.  

Once the builder exists, `cache(60)` only sets `_cacheTTL`. The actual cache interception happens inside `get()`: if `_cacheTTL > 0` and `cacheEngine` exists, the builder generates a key from collection name, filter, options, and pipeline state, then calls `cacheEngine.getOrFetch(key, performQuery, ttl)`. After raw results return, `get()` prefers `modelClass._hydrateMany(rawResults)` when present, and otherwise falls back to `new modelClass(doc)` for each document.   

> **Note**
> This is the richest builder path in the module because it is the only common path that can combine model hydration and cache interception automatically.

---

### **4. Flow B — `Collection.table() ... get()`**

#### **4.1 Sequence**

```js picker
const rows = await client
  .db()
  .collection('users')
  .table()
  .where('active', true)
  .limit(10)
  .get();
```

```text picker
Db.collection('users')
  -> Collection instance
  -> Collection.table()
  -> new QueryBuilder(collection)
  -> where(...), limit(...)
  -> get()
     -> collection.find(_filter, _options).toArray()
     -> return raw documents
```

#### **4.2 What changes relative to the model path**

`Collection.table()` returns `new QueryBuilder(this)`, and `Collection.query()` is only an alias. That means the standard collection-created builder has a `collection`, but no `modelClass` and no `cacheEngine`. As a result, `get()` still performs the same core dispatch logic, but it returns plain documents and normally bypasses cache because no adapter was injected.  

At the collection layer, `find(filter, options)` returns a `FindCursor`, and `aggregate(pipeline, options)` returns an `AggregationCursor`. The shared cursor base class implements async iteration and `toArray()`, so the builder’s `get()` ultimately materializes results by driving cursor iteration to completion.  

> **Tip**
> This is the cleanest fluent path when you want builder ergonomics without model-instance cost.

---

### **5. Flow C — Aggregation-Aware vs Aggregation-Blind Terminals**

This is the most important runtime split in the module.

#### **5.1 Setup chain**

```js picker
const q = User
  .query()
  .join('profiles', '_id', '=', 'userId')
  .latest();
```

`join()` sets `_isAggregation = true` and pushes a `$lookup` stage. `leftJoin()` is only an alias to `join()`. `inRandomOrder()` also sets `_isAggregation = true`, but pushes `$sample` sized from the **current** limit or `100`. 

#### **5.2 Divergence table**

| Terminal      | Actual route                                         | Honors `_pipeline`? |          Uses cache? | Hydration style                                |
| ------------- | ---------------------------------------------------- | ------------------: | -------------------: | ---------------------------------------------- |
| `get()`       | `aggregate(...)` when `_isAggregation` is true       |                 Yes | Yes, when configured | `_hydrateMany()` fast path or `new Model(doc)` |
| `first()`     | `limit(1)` then `get()`                              |                 Yes |                  Yes | same as `get()`                                |
| `exists()`    | `first()` then boolean cast                          |                 Yes |                  Yes | same as `get()`                                |
| `paginate()`  | `countDocuments(...)` + direct `find(...).toArray()` |                  No |                   No | `new modelClass(doc)`                          |
| `chunk()`     | direct `find(...)` cursor                            |                  No |                   No | `new modelClass(doc)`                          |
| `lazy()`      | direct `find(...)` cursor                            |                  No |                   No | `new modelClass(doc)`                          |
| `chunkById()` | repeated `get()` calls                               |                 Yes |                  Yes | same as `get()`                                |

The builder code proves that `get()` switches into aggregation mode when `_isAggregation` is true, but `paginate()`, `chunk()`, and `lazy()` all call `this.collection.find(...)` directly and never consult `_pipeline`. `chunkById()` is the exception because it loops through `get()`.   

> **Warning**
> A chain with `join()` or `inRandomOrder()` only remains aggregation-aware on `get()`-based paths.

---

### **6. Flow D — `chunkById()` Window Traversal**

#### **6.1 Sequence**

```js picker
await User
  .query()
  .where('archived', false)
  .chunkById(1000, async (rows) => {
    // process rows
  });
```

```text picker
chunkById(1000, callback)
  -> orderBy('_id', 'asc')
  -> limit(1000)
  -> loop:
       if lastId exists:
          where('_id', '>', lastId)
       results = await get()
       callback(results)
       lastId = results[last]._id
       repeat until empty or short batch
```

#### **6.2 Why this path is special**

`chunkById()` is a large-result helper, but it is not implemented like `chunk()` or `lazy()`. It deliberately uses `get()` inside the loop, so it preserves cache interception, model bulk hydration, and aggregation-mode execution. It also mutates the builder aggressively by adding sort, limit, and a moving `_id > lastId` boundary across iterations.  

> **Note**
> This is the only built-in “walk the dataset in windows” helper that stays aligned with the builder’s full `get()` semantics.

---

### **7. Flow E — Atomic Passthroughs and Result Wrapping**

#### **7.1 `findOneAndUpdate()` route selection**

```js picker
const doc = await User
  .query()
  .where('email', 'a@example.com')
  .findOneAndUpdate(
    { $set: { active: true } },
    { returnDocument: 'after' }
  );
```

```text picker
findOneAndUpdate(arg1, arg2, arg3)
  -> if 3 args: explicit filter/update/options
  -> else if 2 args and arg2 looks like options:
         use current _filter as filter
  -> else if 2 args:
         arg1 is treated as filter, arg2 as update
  -> else:
         current _filter + arg1 update + {}
  -> collection.findOneAndUpdate(...)
  -> if result && modelClass:
         return new modelClass(result)
```

The 2-argument “use current builder filter” path only triggers when the second argument contains one of four truthy keys: `returnDocument`, `upsert`, `sort`, or `projection`. `findOneAndDelete()` uses a similarly narrow check in its single-argument path: `sort`, `projection`, or `maxTimeMS`. 

#### **7.2 Underlying collection behavior**

At the collection layer, `findOneAndUpdate(filter, update, options)` returns `res.value` by default, but returns the full command result when `includeResultMetadata` is requested. Raw `Model.findOneAndUpdate(...)` passes straight through to the collection, and `Model.findOneAndUpdateModel(...)` exists as an explicit hydrated variant.  

> **Warning**
> In builder model-context, any truthy atomic result is wrapped with `new this.modelClass(result)`. That includes metadata objects when the underlying collection path returns full command metadata.

---

### **8. Flow F — `Mongo.table(name)` and Tooling Usage**

#### **8.1 Shell-style sequence**

```js picker
const rows = await Mongo
  .table('users')
  .where('active', true)
  .pluck('email');
```

```text picker
Mongo.table('users')
  -> new Mongo('users')
  -> resolve client and db
  -> return raw Collection
  -> Collection.table()
  -> new QueryBuilder(collection)
  -> pluck('email')
     -> select('email')
     -> get()
```

`Mongo.table(name)` is implemented as `return new Mongo(name).table();`. The `Mongo` constructor itself resolves the client from `options.client || Mongo._client || Model._client`, resolves the db name from `options.dbName || Mongo._dbName || Model._dbName || "test"`, and then returns `client.db(dbName).collection(collectionName)` directly.  

#### **8.2 Why this matters**

This path proves that `QueryBuilder` is not only an application-ORM convenience. RawMongo’s own `Migrator` uses `Mongo.table('migrations').pluck('migration')` to read applied migration names and `Mongo.table('migrations').insert(...)` to record completed ones. 

> **Tip**
> `Mongo.table(name)` is the shortest route to a plain-document builder in scripts, migration tooling, and shell-like tasks.

---

### **9. Flow G — Bootstrap and Container Wiring**

#### **9.1 Direct driver bootstrap**

```js picker
await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
```

```text picker
MongoClient.connect()
  -> parse URL
  -> create ConnectionPool
  -> await pool.connect()
  -> Model.setClient(this)
  -> Mongo.setClient(this)
  -> derive default db from URL path or 'test'
  -> Model._dbName = defaultDb
  -> Mongo.setDbName(defaultDb)
  -> return connected client
```

This is the main reason `User.query()` and `Mongo.table('users')` work without manual client injection after a successful connection.  

#### **9.2 RawNode service-provider bootstrap**

When RawNode’s `MongoServiceProvider` is used, `register()` binds `QueryBuilder` as a singleton returning the class itself, alongside `Model`, `Mongo`, `Collection`, and related primitives. During `boot()`, the provider resolves `cache` when available and calls `Model.setCache(cache)`. If `eagerConnect` is disabled, boot logs that Mongo will connect lazily; otherwise it connects immediately.  

That means container boot does not create builder instances by itself, but it **does** determine whether future model-created builders inherit a cache engine and whether the model/mongo layers are already connected.

---

### **10. Operational Takeaways**

#### **10.1 The fastest way to reason about a builder call**

Ask three questions in order:

| Question                                   | Why it matters                                                                                           |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| **Where did the builder come from?**       | Determines model hydration and cache inheritance                                                         |
| **Which terminal method is being called?** | Determines whether the path goes through `get()`, direct `find()`, write helpers, or atomic passthroughs |
| **Is `_isAggregation` relevant here?**     | Only `get()`-based routes preserve builder aggregation behavior                                          |

That rule is not just conceptual. It matches the exact construction and dispatch logic in the code. `Model.query()` injects collection + model + cache, `Collection.table()` injects only a collection, and `Mongo.table()` routes through a raw collection before creating the builder. After that, `get()`, `paginate()`, `chunk()`, `lazy()`, `chunkById()`, and the atomic passthroughs each take their own runtime route.     

#### **10.2 The one-line summary**

`QueryBuilder` does not “talk to MongoDB” on its own. It captures query state, selects one of several execution routes, and then hands the real work to `Collection`, cursors, and ultimately the driver command layer.  