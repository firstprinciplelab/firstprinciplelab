---
title: Edge Cases
description: CHAPTER 8 — Edge Cases, Cross-Module Interactions, and Advanced Scenarios
section: rawmongo-model
docPath: rawmongo/model
category: Edge Cases
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter focuses on behaviors that only become obvious when `Model` is read together with `MongoClient`, `QueryBuilder`, `Collection`, `ChangeStream`, and `Validator`. These are not separate APIs bolted on afterward; they are the mechanisms that make `Model` work in real applications. The codebase exports `Model` as part of RawMongo’s public ORM surface, but many of its most important behaviors come from how those adjacent modules interact at runtime.   

### **1. Why This Chapter Exists**

Earlier chapters documented the public surface. This chapter answers a different question:

**What actually happens when the public surface meets the rest of RawMongo?**

That matters in four places especially:

* client and database binding
* query-builder state and caching
* raw-vs-hydrated boundaries
* option/session propagation across lower layers

Those are the places where correct code can still surprise you if you only read the `Model` method names and not the implementation underneath them.   

---

### **2. How `Model` Becomes “Connected”**

#### **2.1 Normal application flow**

In the happy path, `MongoClient.connect()` does three ORM-facing things automatically:

1. it calls `Model.setClient(this)`
2. it calls `Mongo.setClient(this)`
3. it derives a default database name from the connection-string path and writes it to `Model._dbName` and `Mongo.setDbName(...)`

That means a normal app can connect once and immediately use model subclasses without calling `Model.setClient(...)` manually.  

```js picker
import { MongoClient, Model } from "#rawmongo";

class User extends Model {}

await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const user = await User.first();
```

#### **2.2 Manual wiring behavior**

`Model` itself does not know how to connect. It only knows how to resolve a client later via:

```js picker
this._client || Model._client
```

and it throws:

```txt
Database client not set. Call Model.setClient(client).
```

when no client is available. `_resolveDbName()` simply returns `this._dbName`, and the source comment explicitly says that `undefined` is allowed because `MongoClient.db(undefined)` falls back to the URL database name or `"test"`. 

> **Note**
> If you manually call `Model.setClient(client)` but never set a db name, collection resolution can still work because the lower `MongoClient.db(dbName)` helper falls back to the database from the connection string, or `"test"` when none was provided.  

#### **2.3 Global client swaps invalidate collection caches lazily**

`Model.setClient(client)` does not walk every subclass and clear its cached collection handle. Instead, it increments `Model._clientEpoch`. Then `_collection()` checks whether the cached handle still matches the current epoch, client, db name, and collection name; if not, it resolves a new one. That is a lightweight, lazy invalidation strategy rather than an eager global reset. ✅ Confirmed.  

---

### **3. Collection Resolution, Cache Scope, and Cross-Database Behavior**

`_collection()` caches a resolved `Collection` handle per subclass, keyed by four values:

* current epoch
* current client object
* current db name
* current collection name

That means two model subclasses pointing at the same collection name but different `_dbName` values do **not** share the same resolved collection handle inside `Model`. The cache is narrower than “one class, one collection forever.”  

#### **3.1 Practical result**

| Situation                                               | What `Model` does                 |
| ------------------------------------------------------- | --------------------------------- |
| same subclass, same client, same db, same collection    | reuses cached `Collection`        |
| same subclass, new client                               | invalidates via epoch mismatch    |
| same subclass, same client, different `_dbName`         | resolves a different `Collection` |
| same subclass, same client, overridden `collectionName` | resolves a different `Collection` |
| no client                                               | throws immediately                |

Those outcomes come directly from `_collection()` and `_resolveClient()`.  

#### **3.2 `native()` is an escape hatch, not a different driver**

`native()` simply returns `_collection()`. It does not switch to the official MongoDB Node driver or bypass RawMongo’s own `Collection` implementation. That matters because all the lower-layer option-forwarding limitations still apply when you drop from `Model` to `native()`. 

---

### **4. Query Cache Keys and Multi-Database Collision Risk**

`Model.query()` injects the model’s current cache engine into `QueryBuilder`. The builder only uses that cache when `.cache(seconds)` is called, and the key is generated from this signature:

```js picker
{
  col: this.collection.collectionName,
  filter: this._filter,
  opts: this._options,
  pipe: this._pipeline,
}
```

Notice what is **not** included there: the database name.  

#### **4.1 Why that matters**

By inspection of `_generateCacheKey()` and the separate db-resolution flow, two queries can hash to the same cache key when all of the following are true:

* they share the same cache engine
* they target collections with the same collection name
* they have the same filter/options/pipeline
* but they run against different databases

That is a real cross-database collision risk in shared-cache deployments. ⚠️ This is an inference from the code, not a separate explicit warning in comments, but it follows directly from the cache signature and database-binding logic.   

#### **4.2 Safer pattern**

```js picker
// Separate cache engine per database, or namespace at the cache layer.
Model.setCache(appCacheForPrimaryDb);
AuditLog.setCache(appCacheForAuditDb);
```

> **Warning**
> `Model.setCache(...)` only stores the cache object. RawMongo does not automatically namespace keys by database for you.  

---

### **5. Aggregation Builders vs Find-Based Helpers**

This is one of the most important advanced behaviors in the ORM layer.

Some `QueryBuilder` methods honor aggregation mode by routing through `get()`. Others ignore aggregation mode entirely and call `collection.find(...)`, `countDocuments(...)`, `updateMany(...)`, or `deleteMany(...)` directly. That difference matters for joins, through-relations, and random-order queries.   

#### **5.1 What turns a builder into aggregation mode**

These confirmed paths set `_isAggregation = true`:

* `join(...)`
* `leftJoin(...)` via `join(...)`
* `inRandomOrder()`
* `Model.hasManyThrough(...)` which manually flips the related builder into aggregation mode and pushes a `$lookup` pipeline

That means not every fluent chain is a normal find query anymore.  

#### **5.2 Builder methods that honor aggregation mode**

| Method family                | Why it works                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------- |
| `get()`                      | explicitly checks `_isAggregation` and runs `collection.aggregate(pipeline)` |
| `first()` / `firstOrFail()`  | both flow through `get()`                                                    |
| `find(id)`                   | adds `_id` filter and then calls `first()`                                   |
| `value()`                    | uses `select(...)` + `first()`                                               |
| `pluck()`                    | uses `select(...)` + `get()`                                                 |
| `exists()` / `doesntExist()` | use `first()`                                                                |

These methods remain semantically consistent on aggregation-backed builders because they ultimately depend on `get()` or `first()`, both of which respect `_isAggregation`.   

#### **5.3 Builder methods that ignore aggregation mode**

| Method family                                           | What it does instead                                                                     |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `paginate()`                                            | calls `collection.countDocuments(this._filter)` and `collection.find(this._filter, ...)` |
| `chunk()`                                               | iterates `collection.find(this._filter, this._options)`                                  |
| `lazy()`                                                | iterates `collection.find(this._filter, this._options)`                                  |
| `count()`                                               | calls `collection.countDocuments(this._filter)`                                          |
| `update()` / `delete()` / `increment()` / `decrement()` | write against `this._filter` only                                                        |
| `findOneAndUpdate()` / `findOneAndDelete()`             | call collection atomic helpers with the filter, not the pipeline                         |

That means an aggregation-backed builder can silently “fall back” to plain filter-based behavior depending on which retrieval method you choose. ✅ Confirmed.   

> **Warning**
> `paginate()`, `chunk()`, and `lazy()` are not safe generic executors for `join(...)`, `inRandomOrder()`, or `hasManyThrough(...)`. They do not carry the aggregation pipeline forward.  

#### **5.4 Safe pattern for aggregation-backed queries**

```js picker
const rows = await User
  .query()
  .join("roles", "role_id", "=", "_id")
  .select("email")
  .get(); // safe: get() honors aggregation mode
```

And avoid this pattern:

```js picker
const page = await User
  .query()
  .join("roles", "role_id", "=", "_id")
  .paginate(); // not pipeline-aware in current implementation
```

---

### **6. Builder Mutability Is Part of the API Contract**

`QueryBuilder` is mutable. Methods such as `where()`, `orderBy()`, `limit()`, `select()`, `cache()`, and `chunkById()` all change the same builder instance in place. There is no immutable-clone behavior here.   

#### **6.1 `chunkById()` is especially stateful**

`chunkById()` does all of the following on the current builder:

* forces ascending `_id` ordering
* sets a limit
* repeatedly appends `_id > lastId`
* reuses the same builder until iteration ends

That is efficient enough for its purpose, but it means you should treat the builder as consumed afterward. 

```js picker
const base = User.query().where("active", true);

await base.chunkById(100, async (rows) => {
  // ...
});

// At this point, `base` has been mutated.
```

> **Tip**
> Build a fresh query for each `chunkById()` run instead of reusing the same builder later for unrelated reads. 

---

### **7. Atomic Helper Result-Shape Traps**

Raw collection atomic helpers can return either:

* a document-like value, or
* a metadata envelope when `includeResultMetadata` is requested

The ORM wrappers do not inspect that shape deeply. They simply wrap whatever came back.   

#### **7.1 Collection-layer behavior**

`Collection.findOneAndDelete(...)` explicitly returns:

* `res` when `includeResultMetadata` is truthy
* `res.value` otherwise

The `findOneAndUpdate(...)` path is built in the same style, using `returnDocument`, `projection`, `sort`, `upsert`, and `includeResultMetadata` as collection-level concerns.  

#### **7.2 Builder- and model-level consequence**

The builder passthrough does this:

```js picker
if (result && this.modelClass) {
  return new this.modelClass(result);
}
```

And `Model.findOneAndUpdateModel(...)` / `Model.findOneAndDeleteModel(...)` do the same thing through `_hydrateOne(doc)`. So if the lower layer returns a metadata envelope, the ORM wrapper can turn that envelope into a model instance. ✅ Confirmed.  

> **Warning**
> Use the raw atomic helpers when you need metadata:
>
> ```js picker
> const res = await User.findOneAndUpdate(filter, update, {
>   includeResultMetadata: true,
>   returnDocument: "after",
> });
> ```
>
> Do **not** use the hydrated variants for that case.  

---

### **8. Polymorphic Registry Lifecycle After Global Cache Clears**

`Model` has two different polymorphic behaviors:

1. **explicit registration** through `register()` / `registerAs()`
2. **opportunistic auto-registration** in the constructor, which adds the subclass name to the shared registry the first time an instance is created

Separately, `clearCaches({ global: true })` clears `Model._registry` and `Model._dynamicMorphModels`.  

#### **8.1 The subtle edge case**

By inspection of the constructor and `clearCaches({ global: true })`, the global clear empties the shared maps but does **not** reset the per-class `kRegistered` sentinel that blocks repeated auto-registration. In practice, that means a class that was already auto-registered once may not automatically repopulate the registry after a global clear unless you register it again explicitly. ⚠️ This is an inference from the current implementation, but it follows directly from the code paths shown.  

#### **8.2 Safe reset pattern**

```js picker
Model.clearCaches({ global: true });

Model.register(User);
Model.register(Post);
Model.register(Comment);
```

That is the safest test/hot-reload reset pattern in the current codebase.  

---

### **9. ID Casting and Overload Boundaries**

RawMongo is helpful about `_id` casting, but only in certain places.

#### **9.1 Where casting does happen**

`QueryBuilder.where(...)` auto-casts a 24-character string to `ObjectId` **only when the field name is `_id`**. `whereIn(...)` and `whereNotIn(...)` do the same for arrays of `_id` values. `QueryBuilder.find(id)` also converts valid string ObjectIds before querying.   

#### **9.2 Where casting does not happen**

Instance `save()` and `delete()` use the `_id` already stored in `_doc` as-is:

* update path uses `const _id = doc._id`
* delete path uses `const id = this._doc?._id`

There is no extra cast step there. So a model carrying string `_id` values will persist and delete by string unless you normalized them earlier.  

#### **9.3 `Model.find(...)` is overloaded narrowly**

The overload is:

* string or `ObjectId` → ORM lookup mode
* everything else → raw cursor mode

That means a custom numeric `_id` does **not** enter the ORM lookup overload:

```js picker
const cursor = User.find(123); // raw cursor mode, not hydrated find-by-id mode
```

That behavior comes directly from the `typeof arg === "string" || arg instanceof ObjectId` check. ✅ Confirmed.  

---

### **10. Transactions, Sessions, and Option-Forwarding Reality**

This is the highest-value cross-module caveat in the current `Model` implementation.

`MongoClient.executeCommand(...)` only injects `lsid`, `txnNumber`, `autocommit`, and `startTransaction` when `options.session` is present. That part is wired correctly at the client level. 

The problem is lower in the stack: several collection helpers do **not** forward the original user `options` object into `executeCommand(...)` or even `execute(...)` in a driver-equivalent way.

#### **10.1 Confirmed examples**

| Path                           | What the model layer does                | What the collection layer actually forwards                                                              |
| ------------------------------ | ---------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| instance insert via `save()`   | `col.insertOne(doc, options)`            | `insertMany()` ultimately calls `execute(cmd, { documents, identifier })`, not the original user options |
| instance update via `save()`   | `col.updateOne(filter, update, options)` | `_update()` builds a command from `upsert`, `multi`, `ordered` and then calls `execute(cmd)`             |
| instance delete via `delete()` | `col.deleteOne(filter, options)`         | `_delete()` builds a command from `limit` and `ordered` and then calls `execute(cmd)`                    |
| raw `findOneAndDelete()`       | passes options to collection helper      | helper calls `client.executeCommand(this.dbName, cmd)` without the original `options` object             |

These are source-level forwarding gaps, not just documentation omissions.    

#### **10.2 Practical consequence**

Signatures such as `save(options)`, `updateOne(filter, update, options)`, and `deleteOne(filter, options)` look broadly driver-compatible, but the lower layers only honor a narrower subset in current code:

* insert: mainly `ordered`
* update: mainly `upsert`, `multi`, `ordered`
* delete: mainly `limit`, `ordered`
* atomic helpers: command fields are merged, but execution options such as session are not routed in the same way

> **Warning**
> Treat transaction/session-aware writes as **needing verification per code path** in the current implementation. The client can inject session fields, but only if the session survives all the way down to `executeCommand(..., options)`.   

---

### **11. Change Streams from a Model Class**

`Model.watch(pipeline, options)` is just a pass-through to the resolved collection’s `watch(...)`, which returns a raw `ChangeStream`. `Model` itself does not emit lifecycle events such as “saved” or “deleted.” Live observation is collection-level, not ORM-instance-level. 

#### **11.1 Confirmed change-stream behaviors**

| Behavior                   | Runtime truth                                            |
| -------------------------- | -------------------------------------------------------- |
| scope from `Model.watch()` | collection-scoped                                        |
| consumption modes          | event-emitter mode and async-iterator mode               |
| auto-start in event mode   | starts when a `"change"` listener is attached            |
| resume tracking            | `next()` updates `resumeToken` from `change._id`         |
| close behavior             | `close()` closes cursor when present and emits `"close"` |

These behaviors come directly from `ChangeStream` itself.  

#### **11.2 `startAfter` is folded into resume behavior**

The constructor stores:

```js picker
options.resumeAfter || options.startAfter || null
```

into a single `resumeToken` slot, and `_initCursor()` later writes that token to `$changeStream.resumeAfter`. So `startAfter` is not preserved as a separate semantic track in the current implementation. ✅ Confirmed.  

#### **11.3 Scope changes below the model layer**

At lower levels, `ChangeStream` changes namespace behavior depending on the parent:

* collection parent → collection aggregate
* `Db` parent → database-level aggregation on `${dbName}.1`
* `MongoClient` parent → cluster watch on `admin.1` with `allChangesForCluster = true`

That is useful context when you move from `Model.watch()` to `Db.watch()` or `MongoClient.watch()`.  

---

### **12. Advanced Recipes**

#### **12.1 Safe polymorphic reset in tests**

```js picker
Model.clearCaches({ global: true });

Model.register(User);
Model.register(Post);
Model.register(Comment);
```

#### **12.2 Cache safely across multiple databases**

```js picker
PrimaryUser.setCache(primaryDbCache);
ArchiveUser.setCache(archiveDbCache);
```

#### **12.3 Use aggregation builders only with pipeline-aware executors**

```js picker
const rows = await User
  .query()
  .join("roles", "role_id", "=", "_id")
  .select("email")
  .get(); // good
```

#### **12.4 Request atomic metadata without hydration**

```js picker
const res = await User.findOneAndDelete(
  { email: "ada@example.com" },
  { includeResultMetadata: true }
);

// res is raw metadata, not a model
```

#### **12.5 Avoid accidental cursor mode with custom numeric ids**

```js picker
// Raw cursor mode:
const cursor = Invoice.find(123);

// Explicit document lookup filter:
const doc = await Invoice.findOne({ _id: 123 });
```

---

### **13. Summary**

The `Model` class is small on its own, but its real behavior is defined by its neighbors:

* `MongoClient.connect()` is what normally makes it usable
* `_collection()` caching depends on epoch, client, db, and collection identity
* query caching is collection-scoped, not database-scoped
* some builder executors honor aggregation mode and some do not
* atomic helper hydration is shape-blind
* polymorphic auto-registration is convenient but not a full reset mechanism
* `_id` casting is selective, not universal
* session-aware execution depends on lower-layer option forwarding
* `watch()` gives you collection change streams, not model hooks

Those are the source-verified boundaries that matter most when `Model` moves from demos into production code.   


