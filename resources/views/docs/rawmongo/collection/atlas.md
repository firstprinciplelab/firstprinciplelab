---
title: Command Shape Atlas 
description: CHAPTER 15 — Command Shape Atlas & Result Normalization Map
section: rawmongo-collection
docPath: rawmongo-collection
category: Command Shape Atlas 
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter answers one very specific question: **what does each `Collection` method actually emit or delegate?** In RawMongo, `Collection` is a mix of direct command builders, factories that return wrappers, and pass-throughs into `Db`, `MongoClient`, `ChangeStream`, and `QueryBuilder`. The exact command shape often lives one layer lower than the public method name suggests, so this atlas is intended as the code-truth reference for wrapper authors, maintainers, and anyone debugging mismatches between helper behavior and raw server replies.

### **1. Reading the Atlas**

#### **1.1 Four command categories**

| Category                  | Meaning                                                                            | Examples                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Direct command builder    | `Collection` constructs the command document itself                                | `distinct`, `countDocuments`, `insertMany`, `_update`, `_delete`, `findOneAndUpdate`        |
| Delegated command builder | `Collection` forwards to `Db`, which builds the command                            | `createIndex`, `createIndexes`, `dropIndex`, `dropIndexes`, `listIndexes`, `rename`, `drop` |
| Wrapper factory           | `Collection` returns an object that emits commands later                           | `find`, `aggregate`, `watch`, `table`, `query`                                              |
| Compatibility adapter     | Public method funnels into another helper rather than owning its own command shape | `insertOne`, `findOneAndReplace`, `count`, legacy bulk initializers                         |

That split is explicit in code. `find()`, `aggregate()`, `watch()`, and `table()` return other objects immediately; `execute()` forwards straight to the client; and many helpers either build commands in place or delegate into `Db` to do it there.

#### **1.2 The final wire command is not always the local command**

When a method uses `execute()` or `db.command()`, the command shown in `Collection` or `Db` is **not yet** the final wire command. `MongoClient.executeCommand()` adds `$db`, and when `options.session` is passed in the third-argument execution-options bag, it also adds `lsid` and transaction fields such as `txnNumber`, `autocommit`, and `startTransaction`. That means “collection command shape” and “wire command shape” are related but not always identical.

---

### **2. Handle, Wrapper, and Factory Atlas**

#### **2.1 Handle construction and access**

| Public call                    | Actual behavior                                                   | Immediate I/O? |
| ------------------------------ | ----------------------------------------------------------------- | -------------- |
| `db.collection(name, options)` | `new Collection(this, name, options)`                             | No             |
| `new Mongo(name, options)`     | `client.db(dbName).collection(collectionName)`                    | No             |
| `Model.native()`               | returns cached `client.db(dbName).collection(colName)`            | No             |
| `collection.table()`           | `new QueryBuilder(this)`                                          | No             |
| `collection.query()`           | alias for `table()`                                               | No             |
| `Model.query()`                | `new QueryBuilder(this._collection(), this, this._cacheEngine())` | No             |

All of these are wrapper or handle factories, not immediate command emitters. The important difference is semantic context: `Collection.table()` creates a raw-document builder because `QueryBuilder` defaults `modelClass = null`, while `Model.query()` passes the model class and cache engine into the same builder class. `Mongo` is also only a factory; it returns the same raw `Collection` type you would get from `Db.collection()`.

#### **2.2 Read wrappers**

| Public call                               | Actual constructor                                     | Immediate I/O? | Later emitter            |
| ----------------------------------------- | ------------------------------------------------------ | -------------- | ------------------------ |
| `collection.find(filter, options)`        | `new FindCursor(client, ns, filter, options)`          | No             | cursor initializes later |
| `collection.aggregate(pipeline, options)` | `new AggregationCursor(client, ns, pipeline, options)` | No             | cursor initializes later |
| `collection.watch(pipeline, options)`     | `new ChangeStream(this, pipeline, options)`            | No             | stream initializes later |

`watch()` is especially important here: it does not issue an aggregation command itself. It allocates a `ChangeStream`, and the `ChangeStream` later builds a `$changeStream` pipeline and, for collection scope, delegates back into `parent.aggregate(finalPipeline, this.options)`. Attaching the first `"change"` listener is enough to auto-start the stream when no cursor exists yet.

---

### **3. Direct Read Command Shapes**

#### **3.1 `distinct()`**

```js picker
{
  distinct: this.collectionName,
  key,
  query: filter,
  ...options
}
```

Return value: `res.values || []`.
This is a direct command wrapper with blind option merging into the command body.

#### **3.2 `countDocuments()`**

```js picker
{
  count: this.collectionName,
  query: filter,
  ...options
}
```

Return value: `res.n`.
Like `distinct()`, this is a direct command wrapper with blind `...options` merge behavior.

#### **3.3 `estimatedDocumentCount()`**

```js picker
return this.countDocuments({}, options);
```

There is no separate metadata estimator command here. The helper is just an empty-filter count path in the current implementation.

#### **3.4 `findOne()`**

`findOne()` does not build its own command. It creates `this.find(filter, options).limit(1)`, reads one result with `next()`, closes the cursor, and returns that value. So its effective command shape is inherited from `FindCursor`, not defined inside `Collection` itself.

---

### **4. Insert and Bulk Command Shapes**

#### **4.1 `insertOne()` is a wrapper over `insertMany()`**

```js picker
const res = await this.insertMany([doc], options);
return {
  acknowledged: res.acknowledged,
  insertedId: res.insertedIds[0]
};
```

There is no separate single-document insert command path. `insertOne()` inherits every behavior from `insertMany()`, including `_id` mutation on missing ids.

#### **4.2 `insertMany()`**

##### **Local command**

```js picker
{
  insert: this.collectionName,
  ordered: options.ordered ?? true
}
```

##### **Execution payload**

```js picker
this.execute(cmd, {
  documents: preparedDocs,
  identifier: "documents"
})
```

##### **Local preprocessing**

```js picker
if (doc._id === undefined || doc._id === null) {
  doc._id = new ObjectId();
}
```

##### **Normalized return**

```js picker
{
  acknowledged: true,
  insertedCount: res.n,
  insertedIds: { 0: _id0, 1: _id1, ... }
}
```

This method is one of the clearest examples of RawMongo separating command fields from a special execution payload. The command only includes `insert` and `ordered`; the actual documents are passed through the execution options bag used by the client layer. The input documents are also mutated in place when `_id` is missing.

#### **4.3 `bulkWrite()`**

`bulkWrite()` emits **no single bulk command**. Instead, it loops over the operations array and dispatches to helper methods one by one:

* `insertOne(op.insertOne.document)`
* `updateOne(filter, update, opts)`
* `updateMany(filter, update, opts)`
* `deleteOne(filter, opts)`
* `deleteMany(filter, opts)`
* `replaceOne(filter, replacement, opts)`

Its top-level result object is accumulated in memory and returned after the loop completes. The loop stops on the first error only when `ordered` is truthy. `upsertedCount` is initialized, but this implementation never increments it directly.

> **Warning**
> The method name looks like a bulk command surface, but the code proves it is a sequential adapter over the regular collection helpers, not a wire-level bulk execution primitive.

---

### **5. Update, Delete, and Atomic Command Shapes**

#### **5.1 Shared update core: `_update()`**

##### **Emitted command**

```js picker
{
  update: this.collectionName,
  updates: [
    {
      q: filter,
      u: update,
      upsert: options.upsert || false,
      multi: options.multi || false
    }
  ],
  ordered: options.ordered ?? true
}
```

##### **Used by**

* `updateOne()` with `multi: false`
* `updateMany()` with `multi: true`
* `replaceOne()` with `multi: false`

##### **Normalized return**

```js picker
{
  acknowledged: true,
  modifiedCount: res.nModified,
  upsertedId: res.upserted?.[0]?._id ?? null,
  upsertedCount: res.upserted ? res.upserted.length : 0,
  matchedCount: res.n
}
```

This is the whole write core for the public update family. `replaceOne()` is not a distinct command path; it just feeds a replacement document into the same `_update()` core.

#### **5.2 Shared delete core: `_delete()`**

##### **Emitted command**

```js picker
{
  delete: this.collectionName,
  deletes: [
    {
      q: filter,
      limit: options.limit
    }
  ],
  ordered: options.ordered ?? true
}
```

##### **Used by**

* `deleteOne()` with `limit: 1`
* `deleteMany()` with `limit: 0`
* `remove()` with `limit = options.justOne ? 1 : 0`

##### **Normalized return**

```js picker
{
  acknowledged: true,
  deletedCount: res.n
}
```

`remove()` is therefore only a deprecated compatibility shim over the same delete core, not a separate legacy wire path.

#### **5.3 `findOneAndDelete()`**

##### **Emitted command**

```js picker
{
  findAndModify: this.collectionName,
  query: filter,
  remove: true,
  sort,
  fields: projection,
  ...extraOptions
}
```

##### **Return mode**

* default: `res.value`
* metadata mode: raw `res` when `includeResultMetadata` is truthy

This method uses `client.executeCommand(this.dbName, cmd)` directly rather than `this.execute(cmd, options)`. That difference matters because extra options are merged into the command body rather than passed in the third-argument execution-options bag.

#### **5.4 `findOneAndUpdate()` and `findOneAndReplace()`**

##### **Emitted command**

```js picker
{
  findAndModify: this.collectionName,
  query: filter,
  update,
  new: returnDocument === "after",
  upsert: !!upsert,
  sort,
  fields: projection,
  ...otherOptions
}
```

##### **Return mode**

* default: `res.value`
* metadata mode: raw `res` when `includeResultMetadata` is truthy

##### **Wrapper equivalence**

```js picker
findOneAndReplace(filter, replacement, options) {
  return this.findOneAndUpdate(filter, replacement, options);
}
```

So `findOneAndReplace()` is not an independent command builder. It is a strict alias over the `findOneAndUpdate()` command path.

---

### **6. Delegated Index Command Shapes**

`Collection` does not build most index commands itself. It delegates into `Db`, and the real command shape lives there.

#### **6.1 `createIndex()`**

##### **Collection layer**

```js picker
return this.db.createIndex(this.collectionName, keys, options);
```

##### **Db layer**

```js picker
return this.createIndexes(collectionName, [{ key: indexSpec, ...options }]);
```

So `createIndex()` is really a one-spec wrapper over `createIndexes()`, and the `options` object becomes part of the single index spec rather than top-level command fields.

#### **6.2 `createIndexes()`**

##### **Collection layer**

```js picker
return this.db.createIndexes(this.collectionName, indexSpecs, options);
```

##### **Db layer command**

```js picker
const indexes = indexSpecs.map(spec => {
  if (!spec.name) {
    spec.name = Object.entries(spec.key)
      .map(([k, v]) => `${k}_${v}`)
      .join('_');
  }
  return spec;
});

{
  createIndexes: collectionName,
  indexes,
  ...options
}
```

The important internal detail is that unnamed specs are mutated in place by the DB helper before the command is emitted.

#### **6.3 `dropIndex()`, `dropIndexes()`, `listIndexes()`, `indexInformation()`**

##### **Db-level command shapes**

```js picker
// dropIndex
{
  dropIndexes: collectionName,
  index: indexName,
  ...options
}

// dropIndexes
dropIndex(collectionName, '*', options)

// listIndexes
{
  listIndexes: collectionName,
  ...options
}
```

`listIndexes()` returns `res.cursor?.firstBatch || []`, and `indexInformation()` transforms that array into a `{ [name]: Object.entries(idx.key) }` map. That means both collection helpers inherit the DB layer’s “first batch only” behavior rather than walking `getMore`.

#### **6.4 Direct index modifiers in `Collection`**

These two methods bypass `Db` and build `collMod` directly:

```js picker
// hideIndex
{
  collMod: this.collectionName,
  index: { name: indexName, hidden: true }
}

// unhideIndex
{
  collMod: this.collectionName,
  index: { name: indexName, hidden: false }
}
```

They are pure direct command wrappers at the collection layer.

---

### **7. Atlas Search, Stats, Validation, and Admin Passthrough Shapes**

#### **7.1 Atlas Search helpers**

| Method                                | Emitted form                                                          | Return mapping                            |
| ------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------- |
| `createSearchIndex(description)`      | wrapper over `createSearchIndexes([description])`                     | first created name                        |
| `createSearchIndexes(descriptions)`   | `{ createSearchIndexes: this.collectionName, indexes: descriptions }` | `res.indexesCreated.map(idx => idx.name)` |
| `dropSearchIndex(name)`               | `{ dropSearchIndex: this.collectionName, name }`                      | raw                                       |
| `updateSearchIndex(name, definition)` | `{ updateSearchIndex: this.collectionName, name, definition }`        | raw                                       |
| `listSearchIndexes(options)`          | aggregation stage `[ { $listSearchIndexes: options } ]`               | materialized array                        |

`listSearchIndexes()` is especially worth noticing: its `options` object is not aggregate execution metadata. It becomes the payload of the `$listSearchIndexes` aggregation stage itself.

#### **7.2 Stats and maintenance**

##### **Direct command builders**

```js picker
// stats
{ collStats: this.collectionName, scale: options.scale || 1 }

// validate
{ validate: this.collectionName, ...options }

// mapReduce
{
  mapReduce: this.collectionName,
  map: map.toString(),
  reduce: reduce.toString(),
  ...options
}

// reIndex
{ reIndex: this.collectionName, ...options }
```

##### **Derived helpers**

* `dataSize()` returns `stats().size || 0`
* `storageSize()` returns `stats().storageSize || 0`
* `totalIndexSize()` returns `stats().totalIndexSize || 0`
* `totalSize()` adds `storageSize` and `totalIndexSize`
* `isCapped()` returns `!!stats.capped`

These methods are command-shape light, but they are important for normalization: most of them are convenience extractors over one `collStats` result rather than separate server features.

#### **7.3 Rename, drop, and sharding helpers**

##### **Collection layer**

```js picker
rename(newName, options) => this.db.renameCollection(this.collectionName, newName, options)
drop(options)           => this.db.dropCollection(this.collectionName, options)
```

##### **Db layer**

```js picker
// renameCollection
{
  renameCollection: `${this.databaseName}.${fromCollection}`,
  to: `${this.databaseName}.${toCollection}`,
  dropTarget: options.dropTarget || false,
  ...options
}
// executed against 'admin'

// dropCollection
{ drop: name }
```

That means `Collection.drop(options)` accepts an options object that the current `Db.dropCollection(name)` implementation simply ignores. It also means `rename()` is an admin-database passthrough, not a command run against the collection’s own database context.

##### **Admin passthroughs built directly in `Collection`**

```js picker
// getShardVersion
{ getShardVersion: `${this.dbName}.${this.collectionName}` } // admin db

// analyzeShardKey
{ analyzeShardKey: `${this.dbName}.${this.collectionName}`, key } // admin db

// configureQueryAnalyzer
{ configureQueryAnalyzer: `${this.dbName}.${this.collectionName}`, ...options } // admin db
```

And `latencyStats(options)` is not an admin command at all; it is:

```js picker
this.aggregate([{ $collStats: { latencyStats: options } }]).toArray()
```

So its `options` object is stage payload, not command execution metadata.

---

### **8. Legacy and Convenience Wrapper Equivalences**

#### **8.1 Raw/legacy method mapping**

| Public method                       | Actual mapping                                                                                |
| ----------------------------------- | --------------------------------------------------------------------------------------------- |
| `count(filter, options)`            | empty filter → `estimatedDocumentCount(options)`; otherwise `countDocuments(filter, options)` |
| `findAndModify(options)`            | direct raw command `{ findAndModify: this.collectionName, ...options }`                       |
| `findById(id, options)`             | casts valid string ids to `ObjectId`, then `findOne({ _id }, options)`                        |
| `findBy(field, value, options)`     | `findOne({ [field]: value }, options)`                                                        |
| `findAllBy(field, value, options)`  | `find({ [field]: value }, options).toArray()`                                                 |
| `findByEmail(email, options)`       | `findOne({ email }, options)`                                                                 |
| `findByUsername(username, options)` | `findOne({ username }, options)`                                                              |
| `exists(filter)`                    | `countDocuments(filter, { limit: 1 }) > 0`                                                    |
| `pluck(field, filter)`              | `find(filter).project({ [field]: 1 }).toArray()` then dotted-path extraction                  |
| `random(size)`                      | `aggregate([{ $sample: { size } }]).toArray()`                                                |
| `upsert(filter, update, options)`   | `updateOne(filter, { $set: update }, { ...options, upsert: true })`                           |
| `latest(limit)`                     | `find().sort({ _id: -1 }).limit(limit).toArray()`                                             |
| `oldest(limit)`                     | `find().sort({ _id: 1 }).limit(limit).toArray()`                                              |
| `chunk(size, callback)`             | iterates `find()`, buffers into arrays, closes early only on `false` from a full batch        |

These helpers are best understood as semantic shortcuts, not as distinct protocol features. The bottom half of `Collection` is full of “translate this call into a smaller set of primitives” wrappers like these.

#### **8.2 Legacy bulk mapping**

##### **Initializers**

```js picker
initializeOrderedBulkOp()   => new LegacyBulkBuilder(this, true)
initializeUnorderedBulkOp() => new LegacyBulkBuilder(this, false)
```

##### **Builder execution**

```js picker
if (this.operations.length === 0) {
  return {
    ok: 1,
    nInserted: 0,
    nUpserted: 0,
    nMatched: 0,
    nModified: 0,
    nRemoved: 0
  };
}

return this.collection.bulkWrite(this.operations, {
  ordered: this.ordered,
  ...options
});
```

##### **Queued op shape**

`LegacyBulkFind._addOp()` pushes payloads shaped like:

```js picker
{
  [type]: {
    filter: this.filter,
    ...payload,
    ...this.options
  }
}
```

So the legacy builder’s true execution engine is still the regular `bulkWrite()` method, and its queued update/delete operations are shaped specifically to match that bulk adapter’s `filter`-based operation format.

---

### **9. Result Normalization Map**

#### **9.1 Methods that return raw server replies**

These methods return raw command results or delegated raw results:

* `execute()`
* `createIndex()` / `createIndexes()` / `dropIndex()` / `dropIndexes()`
* `hideIndex()` / `unhideIndex()`
* `dropSearchIndex()` / `updateSearchIndex()`
* `stats()`
* `validate()`
* `mapReduce()`
* `reIndex()`
* `rename()` / `renameCollection()`
* `drop()`
* `findAndModify()`
* `getShardVersion()` / `analyzeShardKey()` / `configureQueryAnalyzer()`
* `findOneAndUpdate()` / `findOneAndDelete()` only when `includeResultMetadata` is truthy

The easiest rule is this: if the method is presented as a management/admin/raw helper and no explicit normalization object is built afterward, it is probably returning the raw reply.

#### **9.2 Methods that return normalized objects**

| Method                                          | Normalized return                                                          |
| ----------------------------------------------- | -------------------------------------------------------------------------- |
| `insertOne()`                                   | `{ acknowledged, insertedId }`                                             |
| `insertMany()`                                  | `{ acknowledged, insertedCount, insertedIds }`                             |
| `updateOne()` / `updateMany()` / `replaceOne()` | `{ acknowledged, modifiedCount, upsertedId, upsertedCount, matchedCount }` |
| `deleteOne()` / `deleteMany()` / `remove()`     | `{ acknowledged, deletedCount }`                                           |
| `bulkWrite()`                                   | in-memory aggregate result object                                          |

This is the primary normalization layer in `Collection`. It is not trying to expose raw wire responses for these write families unless you drop into a lower-level method yourself.

#### **9.3 Methods that return extracted values**

These are not raw replies and not normalized write objects; they are extracted convenience values:

* `distinct()` → array of values
* `countDocuments()` / `estimatedDocumentCount()` / `count()` → number
* `exists()` → boolean
* `dataSize()` / `storageSize()` / `totalIndexSize()` / `totalSize()` → number
* `isCapped()` → boolean
* `createSearchIndex()` / `createSearchIndexes()` → names only
* `getShardDistribution()` → shard object or `"Collection is not sharded."`

These methods are intentionally opinionated about the return value and discard most of the raw reply shape.

---

### **10. Summary**

`Collection` is easiest to understand when you stop reading method names as protocol-level truth and start reading them as one of four patterns: direct command builder, delegated command builder, wrapper factory, or compatibility adapter. That lens explains nearly every “why does this behave like that?” moment in the file. It explains why `insertOne()` is really `insertMany([doc])`, why `replaceOne()` is just `_update()`, why `drop()` ignores its options in the current snapshot, why `table()` returns a raw-document `QueryBuilder`, why `Mongo.collection()` still gives you the same `Collection` type, and why the legacy bulk API ultimately lands back in `bulkWrite()`. Once those mappings are clear, the rest of the module becomes much easier to reason about and much safer to extend. 
