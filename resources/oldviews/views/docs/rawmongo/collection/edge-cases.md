---
title: Edge-Case Catalog 
description: CHAPTER 19 — Edge-Case Catalog & Behavioral Footguns
section: rawmongo-collection
docPath: rawmongo-collection
category: Edge-Case Catalog 
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
This chapter is a concentrated catalog of behaviors that can surprise production users, test authors, and maintainers. These are not theoretical warnings; they are consequences of the actual implementation patterns already documented: `Collection` is a lightweight command/wrapper layer, options are not routed uniformly, some helpers normalize results, some helpers delegate into `Db`, and several compatibility APIs intentionally preserve old-style shapes.  

---

### **1. Why These Edge Cases Exist**

`Collection` has a broad API surface, but it is not implemented as one uniform abstraction. It mixes:

| Implementation style    | Examples                                                                          |
| ----------------------- | --------------------------------------------------------------------------------- |
| Direct command builders | `distinct`, `countDocuments`, `insertMany`, `_update`, `_delete`, `findAndModify` |
| Wrapper factories       | `find`, `aggregate`, `watch`, `table`, `query`                                    |
| Delegation into `Db`    | `createIndexes`, `listIndexes`, `rename`, `drop`                                  |
| Compatibility adapters  | `remove`, `count`, legacy bulk builders                                           |
| Convenience helpers     | `upsert`, `latest`, `oldest`, `pluck`, `chunk`                                    |

That design keeps the file pragmatic and expressive, but it also means method names are not always enough. The safe approach is to know which implementation family a method belongs to before relying on its behavior in production.

---

### **2. Edge Cases by Risk Level**

#### **2.1 High-impact edge cases**

| Edge case                                                         | Why it matters                                                                   | Safer pattern                                                 |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `bulkWrite()` is sequential                                       | It is not one server-side bulk operation                                         | Use it only as a mixed-operation convenience adapter          |
| Session routing is uneven                                         | `{ session }` only works when it reaches `executeCommand()` as execution options | Use `execute(command, { session })` or cursor-backed reads    |
| `insertMany()` mutates docs                                       | Missing `_id` is assigned onto original input objects                            | Clone inputs if mutation is not acceptable                    |
| `drop(options)` accepts ignored options                           | Delegated `Db.dropCollection(name)` only emits `{ drop: name }`                  | Treat it as plain drop only                                   |
| `Collection.table()` is not model-aware                           | Builder has `modelClass = null`                                                  | Use `Model.query()` for hydrated results                      |
| `watch()` auto-starts on first `"change"` listener                | Listener registration can begin server work                                      | Use iterator mode for explicit startup control                |
| `explain().find()` depends on missing cursor API in this snapshot | Cursor `.explain()` is not visible in the provided cursor implementation         | Use explicit raw explain commands or verified runtime support |

These are the edge cases most likely to affect correctness, resource usage, or production behavior. The session boundary is especially important because `MongoClient.executeCommand()` is the only visible layer that injects `lsid` and transaction fields, and it does so only when `options.session` is present in the third-argument execution options. 

#### **2.2 Medium-impact edge cases**

| Edge case                                                    | Why it matters                                       | Safer pattern                                     |
| ------------------------------------------------------------ | ---------------------------------------------------- | ------------------------------------------------- |
| `estimatedDocumentCount()` delegates to `countDocuments({})` | It is not a distinct metadata estimator here         | Treat it as an empty-filter count helper          |
| `latest()` / `oldest()` sort by `_id`                        | They do not use `createdAt`                          | Sort explicitly when timestamp semantics matter   |
| `upsert()` always wraps `$set`                               | It is not a generic update passthrough               | Use `updateOne(..., updateDoc, { upsert: true })` |
| `listIndexes()` is first-batch-only through `Db`             | It may not exhaust unusually large index lists       | Use a lower-level paged command path if needed    |
| `createIndexes()` can mutate specs                           | Unnamed index specs receive generated names in place | Pass fresh spec objects when mutation matters     |
| `chunk()` lacks `try/finally` cleanup                        | Callback errors can bypass explicit close            | Use manual cursor loops for strict cleanup        |

#### **2.3 Low-impact but easy-to-misread edge cases**

| Edge case                                                    | What to remember                                           |
| ------------------------------------------------------------ | ---------------------------------------------------------- |
| `Mongo.collection(name)` returns a raw `Collection`          | It is a factory shortcut, not a wrapper                    |
| `Model.native()` returns a raw `Collection`                  | It is the ORM escape hatch                                 |
| `count()` is a legacy alias                                  | It is not a separate modern count API                      |
| `remove()` is deprecated                                     | Prefer `deleteOne()` / `deleteMany()`                      |
| `findOneAndReplace()` delegates to `findOneAndUpdate()`      | There is no separate replacement-specific validation layer |
| Legacy bulk builders are reachable but not top-level exports | Depend on initializer methods, not class internals         |

`Mongo` is especially easy to misread: its constructor resolves a client and database, then returns `client.db(dbName).collection(collectionName)`. Static `Mongo.collection(name)` is therefore a shell-style shortcut to the same raw driver collection type. 

---

### **3. Option-Routing Footguns**

#### **3.1 Same option object, different destination**

The most common source of surprises is that `options` do not have one global meaning across `Collection`.

| Destination               | Meaning                                                  | Examples                                                          |
| ------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------- |
| Execution-options bag     | Reaches `MongoClient.executeCommand()` as third argument | `execute()`, cursor-backed `find()` / `aggregate()`               |
| Command body              | Spread directly into the MongoDB command document        | `distinct()`, `countDocuments()`, `validate()`, `findAndModify()` |
| Selective consumption     | Only a few known keys are read; the rest are ignored     | `insertMany()`, `_update()`, `_delete()`, `stats()`               |
| Aggregation stage payload | Used inside a pipeline stage                             | `listSearchIndexes()`, `latencyStats()`                           |

> **Warning**
> Do not assume `{ session }`, `{ writeConcern }`, `{ comment }`, or any other option is handled the same way across every helper.

#### **3.2 Command-body merge can override built fields**

Any method that spreads `...options` or `...otherOptions` into the command body can be intentionally or accidentally overwritten by conflicting keys.

##### **Example**

```js picker
await users.countDocuments(
  { active: true },
  {
    query: { role: "admin" }
  }
);
```

Because `countDocuments()` builds `{ count, query: filter, ...options }`, the `options.query` value can override the `filter` argument. The safer pattern is to keep command-shaping options separate from filter-like keys.

#### **3.3 `session` is the key option-routing trap**

This looks natural:

```js picker
await users.updateOne(
  { email },
  { $set: { active: true } },
  { session }
);
```

But the shared update path does not preserve arbitrary caller options into the `executeCommand()` execution-options bag. In this snapshot, session-safe usage is clearest through:

```js picker
await users.execute(command, { session });
```

or cursor-backed reads:

```js picker
const cursor = users.find(filter, { session });
```

`MongoClient.executeCommand()` is the layer that injects `lsid`, `txnNumber`, `autocommit`, and `startTransaction`, so the options bag must reach that layer intact. 

---

### **4. Return-Shape Footguns**

#### **4.1 “Raw” and “normalized” are mixed in the same class**

| Method family                                        | Return style                                                 |
| ---------------------------------------------------- | ------------------------------------------------------------ |
| `insertOne`, `insertMany`, update/delete helpers     | normalized objects                                           |
| `find`, `aggregate`                                  | cursor objects                                               |
| `findOneAndUpdate`, `findOneAndDelete`               | document by default, raw result with `includeResultMetadata` |
| `stats`, `validate`, `mapReduce`, admin helpers      | raw command results                                          |
| `distinct`, `countDocuments`, `exists`, size helpers | extracted values                                             |
| Atlas Search create helpers                          | names only                                                   |

This is intentional. Do not write wrapper code that assumes every collection method returns a raw MongoDB command reply.

#### **4.2 `findOneAndUpdate()` and `findOneAndDelete()` are not identical**

Both are `findAndModify`-style helpers, but they are not implemented with perfectly identical error handling. `findOneAndUpdate()` explicitly checks for a falsy result or `ok === 0` and throws `Error(res.errmsg)`. `findOneAndDelete()` returns `res.value` or raw metadata without the same explicit `ok === 0` check in `Collection`. Keep error handling at the call site broad enough for both direct helper errors and lower-layer command errors.

#### **4.3 Legacy bulk builders have two result shapes**

An empty `LegacyBulkBuilder.execute()` returns a legacy count object:

```js picker
{
  ok: 1,
  nInserted: 0,
  nUpserted: 0,
  nMatched: 0,
  nModified: 0,
  nRemoved: 0
}
```

A non-empty builder delegates into `collection.bulkWrite(...)`, so it returns the normal `bulkWrite()` result shape instead. That is a compatibility behavior, not a single stable schema for every call. 

---

### **5. Resource-Lifecycle Footguns**

#### **5.1 `find()` and `aggregate()` are caller-owned**

```js picker
const cursor = users.find({ active: true });

try {
  for await (const doc of cursor) {
    // work
  }
} finally {
  await cursor.close();
}
```

That is the safest general pattern. `findOne()` owns its temporary cursor on the normal success path, but raw cursors returned from `find()` and `aggregate()` belong to the caller.

#### **5.2 `ChangeStream` starts in two different ways**

`watch()` returns an inactive wrapper, but the stream can start by either:

1. iterator consumption
2. attaching the first `"change"` listener

The constructor wires a `newListener` hook that calls `_initCursor()` and starts streaming when a `"change"` listener is added. That makes event-mode convenient, but it also means listener registration is an operational action, not just metadata. 

#### **5.3 `chunk()` is convenient, not defensive**

`chunk(size, callback)` is useful for simple batch scans, but:

* it does not wrap the cursor in `try/finally`
* it only closes early when `callback(batch)` returns `false` from a full batch
* it still sends the final partial batch to the callback

Use a manual cursor loop if callback failure must always trigger cleanup.

---

### **6. Layer-Crossing Footguns**

#### **6.1 `Collection.table()` and `Model.query()` share syntax, not semantics**

`Collection.table()` constructs a `QueryBuilder` with no model class:

```js picker
new QueryBuilder(this)
```

`Model.query()` constructs a `QueryBuilder` with the model class and cache engine:

```js picker
new QueryBuilder(this._collection(), this, this._cacheEngine())
```

The builder constructor stores `collection`, `modelClass`, and `cacheEngine`, defaulting `modelClass` and `cache` to `null`. So the same fluent method chain can return raw documents through `Collection.table()` and hydrated model instances through `Model.query()`.  

#### **6.2 `Model.native()` and `Mongo.collection()` are raw escape hatches**

`Model.native()` returns the model’s cached raw collection handle. `Mongo.collection(name)` returns a raw collection from shared client/db state. Both are useful, but neither applies model validation or hydration by itself.  

#### **6.3 Model pass-throughs do not always hydrate**

Some `Model` static helpers forward directly into the raw collection. Other model helpers intentionally hydrate. For example, the model code exposes hydrated variants such as `findOneAndUpdateModel()` and `findOneAndDeleteModel()`, which call raw collection methods first and then hydrate one document. That distinction means “called from a Model class” does not automatically mean “returns a Model instance.” 

---

### **7. Data-Model Footguns**

#### **7.1 Valid string ids are cast in `findById()`**

`findById(id)` converts valid string ids into `ObjectId`. This is convenient for normal MongoDB `_id` values, but it is not exact string matching.

##### **Avoid when**

```js picker
await users.findById("507f1f77bcf86cd799439011");
```

is supposed to match the literal string `_id`.

##### **Use instead**

```js picker
await users.findOne({ _id: "507f1f77bcf86cd799439011" });
```

#### **7.2 `_id` mutation can leak into caller state**

```js picker
const doc = { email: "a@example.com" };

await users.insertOne(doc);

console.log(doc._id); // now exists
```

This is expected behavior in this module. Clone first if the original object must remain unchanged.

#### **7.3 `latest()` and `oldest()` do not know your schema**

These helpers sort by `_id`. They do not inspect fields like `createdAt`, `updatedAt`, `timestamp`, or application-defined version keys.

##### **Use explicit sorting**

```js picker
const docs = await users
  .find({})
  .sort({ createdAt: -1 })
  .limit(20)
  .toArray();
```

---

### **8. Deployment Footguns**

#### **8.1 Server feature availability is not detected locally**

`Collection` exposes helpers for features that may require specific MongoDB deployment support or privileges:

* change streams
* Atlas Search index commands
* sharding analysis/query analyzer commands
* `mapReduce`
* admin-level rename and shard commands

The module does not preflight deployment support. Unsupported commands fail at runtime through the server response or lower execution path.

#### **8.2 `mapReduce()` stringifies functions**

`mapReduce(map, reduce, options)` sends `map.toString()` and `reduce.toString()` in the command body. This is a privileged execution surface and should not be fed user-authored functions.

#### **8.3 Pool wait behavior lives below `Collection`**

`Collection` does not manage pool wait queues. The pool acquisition path reuses available connections, creates new ones up to `maxPoolSize`, and then waits with a timeout if all connections are in use. If production operations begin failing with pool wait timeouts, the fix is not inside `Collection`; it is in workload shape, pool sizing, or query latency. 

---

### **9. Defensive Coding Patterns**

#### **9.1 Clone documents before insert when mutation is unwanted**

```js picker
const safeDoc = { ...input };

const result = await users.insertOne(safeDoc);
```

For nested objects, use an application-appropriate deep clone.

#### **9.2 Keep options allowlisted**

```js picker
function safeFindOptions(input = {}) {
  const options = {};

  if (Number.isInteger(input.limit)) options.limit = input.limit;
  if (Number.isInteger(input.skip)) options.skip = input.skip;
  if (input.projection && typeof input.projection === "object") {
    options.projection = input.projection;
  }

  return options;
}

const cursor = users.find(filter, safeFindOptions(req.query));
```

Do not pass arbitrary request objects into blind-merge command helpers.

#### **9.3 Prefer explicit update semantics**

```js picker
await users.updateOne(
  { email },
  {
    $set: { active: true },
    $inc: { loginCount: 1 }
  },
  { upsert: true }
);
```

Use this instead of `upsert()` when you need anything beyond `$set`.

#### **9.4 Prefer manual cursor control for critical background jobs**

```js picker
const cursor = users.find(filter).batchSize(500);

try {
  for await (const doc of cursor) {
    await processDoc(doc);
  }
} finally {
  await cursor.close();
}
```

This is safer than relying on convenience helpers when cleanup and memory bounds matter.

---

### **10. Edge-Case Checklist Before Shipping**

| Question                                        | Check                                                                  |
| ----------------------------------------------- | ---------------------------------------------------------------------- |
| Are you expecting one server-side bulk command? | Do not use `bulkWrite()` for that assumption.                          |
| Are you passing `{ session }`?                  | Confirm it reaches execution options, not the command body.            |
| Are inserted input docs reused later?           | Account for `_id` mutation.                                            |
| Are you using `latest()` / `oldest()`?          | Confirm `_id` order is the intended order.                             |
| Are you using `Collection.table()`?             | Confirm raw documents are acceptable.                                  |
| Are you using `Model` pass-throughs?            | Confirm whether that helper hydrates or returns raw collection output. |
| Are you using `watch()` event mode?             | Remember the first `"change"` listener starts streaming.               |
| Are you using `chunk()`?                        | Use manual cursor loops when callback errors require cleanup.          |
| Are you using admin/search/sharding helpers?    | Verify deployment support and privileges.                              |
| Are you relying on `explain().find()`?          | Verify cursor `.explain()` exists in your runtime build.               |

---

### **11. Summary**

The safest way to use `Collection` is to treat it as a compact but mixed-behavior command layer. Its edge cases are predictable once you classify each method as a direct command builder, wrapper factory, delegated DB operation, compatibility adapter, or convenience helper. The highest-risk mistakes are assuming uniform option/session propagation, assuming `bulkWrite()` is server-side bulk execution, assuming collection-created builders hydrate models, and assuming convenience method names encode your application semantics. The module is powerful and production-usable, but it rewards explicit code: explicit filters, explicit projections, explicit cursor cleanup, explicit update operators, explicit session-routing paths, and explicit layer choice.
