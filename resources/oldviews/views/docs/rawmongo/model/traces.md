---
title: Execution Traces
description: CHAPTER 11 — Execution Traces, Object Ownership, and Internal Call Graphs
section: rawmongo-model
docPath: rawmongo/model
category: Execution Traces
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter explains `Model` by following real execution paths through the code. Instead of describing methods one by one, it shows which object owns each part of the workflow, what gets mutated, which layer performs the actual database work, and where behavior changes from hydrated ORM mode to raw collection mode.

### **1. Ownership Map**

The easiest way to reason about `Model` is to separate **who owns state** from **who performs I/O**.

| Layer                              | Primary state                                                      | Main responsibility                                                     | Performs DB I/O directly?         |
| ---------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------- | --------------------------------- |
| `Model` instance                   | `_doc`, `_id`                                                      | document wrapper, instance validation, serialization, relation starters | Indirectly, through `Collection`  |
| `Model` class                      | `_client`, `_cache`, `_dbName`, collection cache, morph registries | wiring, caching, query entry points, static proxies                     | Indirectly, through `Collection`  |
| `QueryBuilder`                     | `_filter`, `_options`, `_pipeline`, `_isAggregation`, `_cacheTTL`  | fluent query construction and selected read/write execution             | Yes, through `Collection` methods |
| `Collection`                       | `db`, `collectionName`, `options`                                  | command shaping, cursors, normalized result helpers                     | Yes                               |
| `FindCursor` / `AggregationCursor` | namespace, query/pipeline, cursor state                            | raw streaming and cursor-based reads                                    | Yes                               |
| `ChangeStream`                     | parent, pipeline, resume token, event state                        | live change consumption                                                 | Yes                               |
| `Validator`                        | no persistent state                                                | schema validation/default application                                   | No                                |
| `MongoClient`                      | pool, parsed URL, connection/session state                         | connections, command execution, session/txn injection                   | Yes                               |

#### **Key design consequence**

`Model` is not a standalone ORM engine. It is a thin coordination layer above:

* `Validator` for schema checks
* `QueryBuilder` for fluent reads
* `Collection` for real command execution
* `MongoClient` for connection/session behavior

---

### **2. Boot Flow and First Query**

#### **2.1 Normal application startup**

The happy-path boot sequence is:

```text picker
new MongoClient(uri)
        │
        └─ connect()
             │
             ├─ open pool / perform handshake
             ├─ Model.setClient(this)
             ├─ Mongo.setClient(this)
             ├─ derive default DB from URI path or "test"
             ├─ Model._dbName = defaultDb
             └─ Mongo.setDbName(defaultDb)
```

#### **2.2 First model query after connect**

A simple query like:

```js picker
const user = await User.first();
```

expands conceptually to:

```text picker
User.first()
  └─ User.query()
       ├─ User._collection()
       │    ├─ User._resolveClient()
       │    ├─ User._resolveDbName()
       │    ├─ client.db(dbName)
       │    ├─ db.collection(User.collectionName)
       │    └─ cache collection handle on User
       └─ new QueryBuilder(collection, User, cacheEngine)
            └─ first()
                 ├─ limit(1)
                 ├─ get()
                 │    └─ collection.find(filter, options).toArray()
                 └─ hydrate first result into User
```

#### **2.3 Why the collection cache matters**

`Db.collection(name)` always creates a new `Collection` instance. `Model._collection()` avoids doing that repeatedly by caching the resolved collection handle per subclass.

That cache is reused only when all of these still match:

* current client epoch
* current client object
* current db name
* current collection name

> **Tip**
> This is why `User.query()` is cheap to call repeatedly after connection setup. The hot-path work is mostly builder allocation, not database-handle reconstruction.

---

### **3. Create Flow Trace**

#### **3.1 Full call graph for `Model.create()`**

```js picker
const user = await User.create({ email: "ada@example.com" });
```

Runtime flow:

```text picker
User.create(attributes, options)
  ├─ new User(attributes)
  │    ├─ this._doc = attributes
  │    ├─ this._id = attributes?._id ?? null
  │    └─ maybe auto-register User for morph resolution
  └─ instance.save(options)
       ├─ instance.validate()
       │    └─ Validator.validate(this._doc, User.schema)?
       ├─ col = this._getCollection()
       ├─ doc = this._doc
       ├─ if doc._id is falsy
       │    └─ col.insertOne(doc, options)
       │         └─ col.insertMany([doc], options)
       │              ├─ assign ObjectId to doc._id if missing
       │              ├─ build insert command
       │              ├─ execute command
       │              └─ return normalized insert result
       ├─ if insertedId exists
       │    ├─ doc._id = insertedId
       │    └─ this._id = insertedId
       └─ return same instance
```

#### **3.2 Ownership and mutation during create**

| Step                          | What gets mutated                                                      |
| ----------------------------- | ---------------------------------------------------------------------- |
| constructor                   | the instance gets `_doc` and `_id`                                     |
| validation with schema        | `_doc` may be replaced with validator output                           |
| collection insert preparation | input document may receive `_id` before command success is fully known |
| successful save completion    | instance `_id` mirror is synchronized                                  |

#### **3.3 Important nuance**

There are **two `_id` sync points** on the insert path:

1. `Collection.insertMany()` may assign `_id` directly onto the original document before execution
2. `Model.save()` later syncs `this._id` from `insertedId` when the insert result returns

That means local object mutation starts lower in the stack before the model-layer success sync finishes.

> **Warning**
> A failed insert can still leave `_doc._id` populated, because the collection layer assigns missing `_id` values before checking server success.

---

### **4. Update Flow Trace**

#### **4.1 Full call graph for updating an existing model**

```js picker
user.set("role", "admin");
await user.save();
```

Runtime flow:

```text picker
instance.save(options)
  ├─ validate()
  ├─ col = this._getCollection()
  ├─ doc = this._doc
  ├─ if doc._id is truthy
  │    ├─ _id = doc._id
  │    ├─ build set = all enumerable fields except "_id"
  │    ├─ if any non-_id field exists
  │    │    └─ col.updateOne({ _id }, { $set: set }, options)
  │    │         └─ Collection._update(...)
  │    │              ├─ build update command
  │    │              ├─ execute command
  │    │              └─ return normalized update result
  │    └─ ignore returned counts/result details
  └─ return same instance
```

#### **4.2 What the model layer guarantees here**

| Behavior          | Current rule                     |
| ----------------- | -------------------------------- |
| validation timing | happens before write             |
| update shape      | always `$set`, never replacement |
| `_id` handling    | excluded from `$set`             |
| result handling   | ignored except for thrown errors |
| return value      | always `this` on success         |

#### **4.3 What the model layer does not do here**

* no dirty tracking
* no `$unset`
* no writeback from database
* no refresh of local state from returned document
* no check that `matchedCount` is non-zero
* no optimistic locking/version check

> **Tip**
> Think of instance `save()` as “persist the current document snapshot” rather than “synchronize only changed fields.”

---

### **5. Delete Flow Trace**

#### **5.1 Full call graph**

```js picker
await user.delete();
```

Runtime flow:

```text picker
instance.delete(options)
  ├─ id = this._doc?._id
  ├─ if !id -> return
  ├─ col = this._getCollection()
  └─ col.deleteOne({ _id: id }, options)
       └─ Collection._delete(...)
            ├─ build delete command
            ├─ execute command
            └─ return normalized delete result
```

#### **5.2 Post-delete ownership**

The model instance remains unchanged locally:

* `_doc` is still present
* `_id` is still present
* `toJSON()` still serializes the local snapshot

The delete operation removes the stored document, not the wrapper object.

> **Warning**
> `delete()` is a storage-side action only. It does not invalidate or blank the model instance after success.

---

### **6. Hydrated Read Traces**

#### **6.1 Static hydrated helper path**

```js picker
const user = await User.findById(id);
```

Runtime flow:

```text picker
User.findById(id)
  ├─ User._collection().findById(id, options)
  │    ├─ cast 24-char string id to ObjectId
  │    └─ findOne({ _id }, options)
  └─ User._hydrateOne(doc)
       └─ new User(doc)
```

#### **6.2 Builder-based hydrated path**

```js picker
const user = await User.where("email", "ada@example.com").first();
```

Runtime flow:

```text picker
User.where(...)
  └─ User.query().where(...)
       └─ builder.first()
            ├─ limit(1)
            ├─ get()
            │    └─ collection.find(filter, options).toArray()
            └─ hydrate first result into User
```

#### **6.3 Overloaded `find()` path**

##### **Hydrated mode**

```js picker
const user = await User.find("6650d8d7d1b15c7fb8b52411");
```

Flow:

```text picker
User.find(stringId)
  └─ User.query().find(id)
       ├─ cast valid ObjectId string
       ├─ where("_id", castId)
       └─ first()
```

##### **Raw cursor mode**

```js picker
const cursor = User.find({ role: "admin" });
```

Flow:

```text picker
User.find(filterObject)
  └─ User._collection().find(filterObject, options)
       └─ new FindCursor(...)
```

#### **6.4 Ownership difference**

| API                                                      | Who owns the result                       |
| -------------------------------------------------------- | ----------------------------------------- |
| `findById`, `findBy`, `query().first()`, `query().get()` | model layer owns hydration                |
| `find(filterObject)`, `findOne(filter)`, `aggregate()`   | collection/cursor layer owns result shape |

---

### **7. Relation Query Traces**

#### **7.1 `hasMany()`**

```js picker
const posts = await user.hasMany(Post, "author_id").get();
```

Flow:

```text picker
user.hasMany(Post, "author_id")
  └─ Post.query().where("author_id", user._doc._id)
       └─ builder.get()
```

The relation helper itself does not query. It only seeds the related builder.

#### **7.2 `belongsTo()`**

```js picker
const author = await post.belongsTo(User, "author_id").first();
```

Flow:

```text picker
post.belongsTo(User, "author_id")
  ├─ idToFind = post._doc.author_id
  ├─ builder = User.query()
  ├─ if !idToFind -> builder.where("_id", null)
  └─ else -> builder.where(ownerKey, idToFind)
```

The absence case is still a builder, not `null`.

#### **7.3 `belongsToMany()`**

```js picker
const roles = await user.belongsToMany(Role, "role_ids").get();
```

Flow:

```text picker
user.belongsToMany(Role, "role_ids")
  ├─ ids = user._doc.role_ids || []
  └─ Role.query().whereIn("_id", ids)
```

#### **7.4 `hasManyThrough()`**

```js picker
const sessions = await user.hasManyThrough(Session, Membership).get();
```

Flow:

```text picker
user.hasManyThrough(Session, Membership)
  ├─ builder = Session.query()
  ├─ builder._isAggregation = true
  └─ builder._pipeline.push(
       $lookup(...Membership.collectionName...),
       $match(...user._doc._id...),
       $project(...)
     )
```

This is important because the relation result is now an **aggregation-backed builder**, not a plain find-based builder.

---

### **8. Aggregation Mode vs Find Mode**

This is one of the most important internal execution splits.

#### **8.1 How aggregation mode starts**

These paths explicitly set aggregation state:

* `join(...)`
* `leftJoin(...)`
* `inRandomOrder()`
* `hasManyThrough(...)`

#### **8.2 `get()` on an aggregation-backed builder**

```text picker
builder.get()
  ├─ performQuery()
  ├─ if _isAggregation
  │    ├─ pipeline = [{ $match: _filter }, ..._pipeline]
  │    ├─ append $sort / $skip / $limit / $project from _options
  │    └─ collection.aggregate(pipeline).toArray()
  └─ hydrate if modelClass exists
```

#### **8.3 `paginate()` on an aggregation-backed builder**

```text picker
builder.paginate()
  ├─ collection.countDocuments(_filter)
  ├─ collection.find(_filter, { ..._options, skip, limit }).toArray()
  └─ hydrate results if modelClass exists
```

That means aggregation mode is **not preserved** here.

#### **8.4 Same builder, different executor, different semantics**

| Builder state       | Executor                | Actual backend path                           |
| ------------------- | ----------------------- | --------------------------------------------- |
| normal find builder | `get()`                 | `find(...).toArray()`                         |
| aggregation builder | `get()`                 | `aggregate(pipeline).toArray()`               |
| aggregation builder | `paginate()`            | `countDocuments()` + `find()`                 |
| aggregation builder | `chunk()`               | `find()` cursor                               |
| aggregation builder | `lazy()`                | `find()` cursor                               |
| aggregation builder | `update()` / `delete()` | `updateMany(_filter)` / `deleteMany(_filter)` |

> **Warning**
> The builder object can hold an aggregation pipeline while some executor methods still ignore that pipeline entirely.

---

### **9. Polymorphic Resolution Trace**

#### **9.1 `morphTo()` call graph**

```js picker
const parent = await comment.morphTo("commentable");
```

Runtime flow:

```text picker
comment.morphTo("commentable")
  ├─ id   = _doc.commentable_id
  ├─ type = _doc.commentable_type
  ├─ if !id or !type -> return null
  ├─ Related = Model.resolve(type)
  ├─ if not found:
  │    ├─ collectionName = type.toLowerCase() + "s"
  │    ├─ cacheKey = `${dbName}\0${collectionName}`
  │    ├─ try Model._dynamicMorphModels.get(cacheKey)
  │    └─ else create fallback subclass with custom collectionName
  └─ return Related.query().find(id)
```

#### **9.2 Ownership during morph resolution**

| State                                  | Owner                       |
| -------------------------------------- | --------------------------- |
| explicit type registry                 | `Model._registry`           |
| fallback model cache                   | `Model._dynamicMorphModels` |
| “already auto-registered” flag         | subclass symbol slot        |
| same-db propagation for fallback class | fallback class `_dbName`    |

#### **9.3 Why fallback models feel different**

A fallback dynamic morph class only knows:

* its inferred `collectionName`
* inherited `Model` behavior
* copied `_dbName` when available

It does **not** automatically know your real subclass schema, appends, hidden fields, or app-specific static helpers.

---

### **10. Change Stream Trace from a Model Class**

#### **10.1 Call graph**

```js picker
const stream = User.watch();
```

Runtime flow:

```text picker
User.watch(pipeline, options)
  └─ User._collection().watch(pipeline, options)
       └─ new ChangeStream(collection, pipeline, options)
```

The stream is lazy. Real cursor setup happens later.

#### **10.2 When the underlying cursor starts**

##### **Event mode**

```text picker
stream.on("change", listener)
  ├─ if not started
  │    ├─ _initCursor()
  │    │    └─ parent.aggregate([{ $changeStream: ... }, ...pipeline], options)
  │    └─ _startEventLoop()
  └─ receive changes and emit "change"
```

##### **Async iterator mode**

```text picker
for await (const change of stream)
  ├─ next()
  │    ├─ _initCursor() if needed
  │    ├─ cursor.next()
  │    └─ update resumeToken from change._id
  └─ caller manages loop and close()
```

#### **10.3 Ownership in watch mode**

| Concern                  | Owner                                    |
| ------------------------ | ---------------------------------------- |
| change-stream pipeline   | `ChangeStream`                           |
| resume token             | `ChangeStream`                           |
| actual command execution | underlying collection aggregation cursor |
| model hydration          | none                                     |

`Model.watch()` is a collection-level live feed, not an ORM lifecycle event bus.

---

### **11. Static Proxy Call Chains**

Many static model methods are just thin forwarding wrappers.

#### **11.1 Example: index creation**

```js picker
await User.createIndex({ email: 1 }, { unique: true });
```

Flow:

```text picker
User.createIndex(...)
  └─ User._collection().createIndex(...)
       └─ db.createIndex(collectionName, keySpec, options)
            └─ database-level command execution
```

#### **11.2 Example: stats**

```js picker
const stats = await User.stats();
```

Flow:

```text picker
User.stats()
  └─ User._collection().stats(options)
       └─ execute({ collStats: collectionName, scale })
```

#### **11.3 Example: raw atomic update**

```js picker
const doc = await User.findOneAndUpdate(filter, update, options);
```

Flow:

```text picker
User.findOneAndUpdate(...)
  └─ User._collection().findOneAndUpdate(...)
       ├─ build findAndModify command
       ├─ client.executeCommand(dbName, cmd)
       └─ return res.value or full res metadata envelope
```

The model layer does not add validation or normalization beyond what the collection helper already does.

---

### **12. What Mutates What**

This table is the quickest way to understand side effects.

| Operation                     | Mutates model instance?           | Mutates input docs?                            | Mutates builder? | Mutates class/global state?                       |
| ----------------------------- | --------------------------------- | ---------------------------------------------- | ---------------- | ------------------------------------------------- |
| `new Model(data)`             | Yes                               | no extra mutation yet, but stores by reference | No               | maybe auto-registers subclass                     |
| `validate()` with schema      | Yes, `_doc` may be replaced       | validator output may be cloned                 | No               | No                                                |
| `set(key, value)`             | Yes                               | writes into `_doc`                             | No               | No                                                |
| `fill(attrs)`                 | Yes                               | writes into `_doc`                             | No               | No                                                |
| `save()` insert path          | Yes, `_id` mirror sync            | collection layer may assign `_id` to `_doc`    | No               | No                                                |
| `save()` update path          | No new local doc fields by itself | No                                             | No               | No                                                |
| `delete()`                    | No local cleanup                  | No                                             | No               | No                                                |
| `query().where(...)`          | No                                | No                                             | Yes              | No                                                |
| `query().cache(...)`          | No                                | No                                             | Yes              | No                                                |
| `query().chunkById(...)`      | No                                | No                                             | Yes, heavily     | No                                                |
| `setClient()`                 | No                                | No                                             | No               | Yes, `_client` and global epoch                   |
| `setCache()`                  | No                                | No                                             | No               | Yes, `_cache`                                     |
| `clearCaches()`               | No                                | No                                             | No               | Yes, cache slots and optionally global registries |
| `register()` / `registerAs()` | No                                | No                                             | No               | Yes, morph registry                               |

---

### **13. Object Lifetime Summary**

#### **13.1 Model instance lifetime**

A model instance is long-lived relative to one DB call. It can be:

* created before any DB access
* mutated repeatedly via `set()` and `fill()`
* saved multiple times
* serialized multiple times
* still usable locally after `delete()`

#### **13.2 Builder lifetime**

A builder is short-lived and stateful. It should usually be:

1. created
2. configured
3. executed
4. discarded

#### **13.3 Collection lifetime**

From the model layer’s point of view, the resolved `Collection` is effectively reusable and cached until client/db/collection identity changes.

#### **13.4 Cursor and stream lifetime**

Raw cursors and change streams are lifecycle-managed objects:

* raw `FindCursor` and `AggregationCursor` belong to the caller
* `findOne()` consumes and closes its internal cursor
* `watch()` returns a stream the caller should close

---

### **14. Practical Reading of the Codebase**

When debugging a `Model` issue, follow this sequence.

#### **14.1 If the problem is about document shape**

Inspect:

* `constructor`
* `validate()`
* `set()`
* `fill()`
* `toJSON()`

#### **14.2 If the problem is about returned type**

Inspect:

* static helper used
* whether the path goes through `QueryBuilder`
* whether the method is a raw collection proxy
* whether `find()` used ID mode or filter mode

#### **14.3 If the problem is about missing pipeline behavior**

Inspect:

* whether `_isAggregation` was set
* which builder executor ran afterward
* whether that executor uses `get()` or uses `find()`/`countDocuments()` directly

#### **14.4 If the problem is about polymorphic behavior**

Inspect:

* `Model.resolve(type)`
* `Model._registry`
* whether a fallback dynamic model was created
* whether a global cache clear happened without explicit re-registration

#### **14.5 If the problem is about transactions or write options**

Inspect one layer below `Model`:

* `Collection` helper used
* whether it forwards `options` into `executeCommand(...)`
* whether the option becomes a command field or execution option

---

### **15. Summary**

`Model` becomes much easier to trust once you follow its real call chains:

* connection state starts in `MongoClient`
* collection handles are resolved and cached at the model class level
* model instances own document state
* query builders own query state
* collections own command construction
* cursors and change streams own streaming lifecycles
* hydration only happens on selected paths
* relation helpers mostly manufacture builders
* aggregation behavior depends on the executor, not only on the builder state
* static model proxies are usually thin wrappers over collection methods

That is the core internal map of the module: **state is split deliberately, and execution crosses layers in predictable but very explicit ways.**


