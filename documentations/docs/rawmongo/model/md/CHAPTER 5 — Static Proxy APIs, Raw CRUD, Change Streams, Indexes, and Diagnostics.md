# **RawMongo — Model / model.js Documentation**

## **CHAPTER 5 — Static Proxy APIs, Raw CRUD, Change Streams, Indexes, and Diagnostics**

*(Production-Grade, Enterprise-Level Documentation)*

---

`model.js` exposes a large **static proxy surface** over the resolved raw `Collection`. Most of these methods add **no model-specific behavior** beyond collection resolution. That is the central rule for this chapter: when you call `User.updateOne(...)`, `User.createIndex(...)`, or `User.watch(...)`, you are usually getting **collection-layer behavior**, not a separate ORM abstraction.

# **1. What This Static Surface Is For**

Use the static `Model` methods when you want to operate on the model’s collection **without** constructing an instance and **without** starting from `QueryBuilder`.

Typical examples:

* `User.updateOne(...)`
* `User.createIndex(...)`
* `User.watch(...)`
* `User.stats()`
* `User.findOneAndUpdate(...)`

These methods all begin with the same dependency:

```js
this._collection()
```

That means they require a client to already be configured through `Model.setClient(client)` or, in normal app flow, via `MongoClient.connect()`.

> **Warning**
> If no client is set, static proxy methods fail during collection resolution with:
> `Database client not set. Call Model.setClient(client).`

## **When to use this surface vs not use it**

| Use this static surface when you want…                                | Prefer something else when you want…                      |
| --------------------------------------------------------------------- | --------------------------------------------------------- |
| collection-scoped CRUD without model instances                        | instance validation + persistence via `save()`            |
| change streams, indexes, stats, admin-style collection commands       | relation-scoped or fluent ORM reads via `query()`         |
| raw cursors, raw command replies, or low-normalization helper results | hydrated models everywhere                                |
| a model-named entry point like `User.createIndex(...)`                | the full underlying `Collection` signature via `native()` |

> **Tip**
> `native()` is the escape hatch when `Model` narrows a collection signature, such as `listIndexes(options)` or `dropIndex(name, options)`.
> It does **not** bypass collection-layer behavior bugs or limitations, because it returns the same RawMongo `Collection` implementation.

---

# **2. Behavior Matrix: Raw, Normalized, and Hydrated**

The static surface falls into four buckets.

| Bucket                     | Methods                                                                                                                                                                                                                                                                                     | Returns                                                         | Hydrates models? | Notes                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------- | ----------------------------------------------- |
| raw handles                | `find(filterObject)`, `aggregate()`, `watch()`, `native()`                                                                                                                                                                                                                                  | `FindCursor`, `AggregationCursor`, `ChangeStream`, `Collection` | No               | caller manages lifecycle                        |
| raw command replies        | `createIndex`, `createIndexes`, `dropIndex`, `dropIndexes`, `hideIndex`, `unhideIndex`, `reIndex`, `stats`, `validate`, `renameCollection`, `drop`, `mapReduce`, sharding helpers, legacy `findAndModify`                                                                                   | raw reply objects                                               | No               | reply shape is mostly external MongoDB behavior |
| library-normalized results | `insertOne`, `insertMany`, `updateOne`, `updateMany`, `replaceOne`, `deleteOne`, `deleteMany`, `distinct`, `countDocuments`, `count`, `bulkWrite`, `dataSize`, `storageSize`, `totalIndexSize`, `totalSize`, `isCapped`, `createSearchIndex`, `createSearchIndexes`, `getShardDistribution` | objects, arrays, numbers, booleans, names                       | No               | RawMongo constructs these shapes                |
| hydrated exceptions        | `find(idStringOrObjectId)`, `findById`, `findBy`, `findAllBy`, `findByEmail`, `findByUsername`, `random`, `latest`, `oldest`, `findOneAndUpdateModel`, `findOneAndDeleteModel`, `chunk`                                                                                                     | model instance(s) or hydrated batches                           | Yes              | covered in earlier chapters                     |

> **Note**
> `Model.find(...)` is overloaded.
>
> * `User.find("6650...")` → hydrated model lookup
> * `User.find({ role: "admin" })` → raw `FindCursor`

---

# **3. Raw CRUD and Collection-Scoped Utility Reads**

## **3.1 Read APIs**

| Method                   | Signature                               | Returns                                       | Cleanup / lifecycle                                   | Notes                                               |   |     |
| ------------------------ | --------------------------------------- | --------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------- | - | --- |
| `find`                   | `Model.find(arg, options)`              | hydrated model lookup **or** raw `FindCursor` | caller manages cursor when raw cursor path is used    | overloaded by argument type                         |   |     |
| `findOne`                | `Model.findOne(filter, options)`        | raw document or `null`                        | internal cursor is created, limited to 1, then closed | not hydrated                                        |   |     |
| `aggregate`              | `Model.aggregate(pipeline, options)`    | raw `AggregationCursor`                       | caller manages cursor                                 | not hydrated                                        |   |     |
| `countDocuments`         | `Model.countDocuments(filter, options)` | `number`                                      | none                                                  | uses collection count command                       |   |     |
| `estimatedDocumentCount` | `Model.estimatedDocumentCount(options)` | `number`                                      | none                                                  | in this implementation it is **not** metadata-based |   |     |
| `distinct`               | `Model.distinct(key, filter, options)`  | `any[]`                                       | none                                                  | returns `res.values                                 |   | []` |
| `exists`                 | `Model.exists(filter)`                  | `boolean`                                     | none                                                  | uses `countDocuments(..., { limit: 1 })`            |   |     |
| `pluck`                  | `Model.pluck(field, filter)`            | `any[]`                                       | internal cursor fully consumed                        | supports dotted field extraction in JS              |   |     |

### **`find(arg, options)` is the main overloaded entry point**

This method has two very different modes.

#### **ID mode**

```js
const user = await User.find("6650d8d7d1b15c7fb8b52411");
```

When `arg` is:

* a `string`, or
* a BSON `ObjectId`

`Model.find(...)` delegates to `this.query().find(arg)` and returns a **hydrated model or `null`**.

#### **Filter mode**

```js
const cursor = User.find({ role: "admin" });
const docs = await cursor.toArray();
```

When `arg` is an object filter, `Model.find(...)` returns the raw `FindCursor`.

> **Warning**
> The overload only special-cases **string** and **ObjectId** values.
> `User.find(123)` is **not** treated as an `_id` lookup. It falls through to raw cursor mode with `123` as the filter.

> **Tip**
> If you want a raw cursor lookup by `_id`, pass an explicit filter object:
>
> ```js
> const cursor = User.find({ _id: new ObjectId(id) });
> ```

### **`findOne(filter, options)` stays raw**

```js
const doc = await User.findOne({ email: "ada@example.com" });
```

This returns a plain document, not a `User` instance.

Internally it does:

1. `find(filter, options)`
2. `.limit(1)`
3. `cursor.next()`
4. `cursor.close()`

That makes `findOne()` a safe one-shot raw read helper, but not a hydration helper.

### **`aggregate(pipeline, options)` stays raw**

```js
const cursor = User.aggregate([
  { $match: { role: "admin" } },
  { $group: { _id: "$role", count: { $sum: 1 } } }
]);

const rows = await cursor.toArray();
```

This returns a raw `AggregationCursor`.

### **`estimatedDocumentCount()` is not metadata-based here**

> **Warning**
> Despite its name and comment, `estimatedDocumentCount()` currently delegates to:
>
> ```js
> countDocuments({}, options)
> ```
>
> So in this implementation it behaves like an empty-filter count command, not a separate metadata estimate path.

### **`pluck(field, filter)` behavior**

`pluck()` projects the requested field, consumes the cursor into an array, and then maps the field in JavaScript.

```js
const emails = await User.pluck("email", { role: "admin" });
const cities = await User.pluck("profile.address.city", { active: true });
```

Confirmed behavior:

* dotted paths are supported during the JS mapping step
* missing values become `undefined`
* the result is **not** hydrated

---

## **3.2 Write APIs**

| Method       | Signature                                        | Returns                                                                    | Input mutation                 | Notes                                   |
| ------------ | ------------------------------------------------ | -------------------------------------------------------------------------- | ------------------------------ | --------------------------------------- |
| `insertOne`  | `Model.insertOne(doc, options)`                  | `{ acknowledged, insertedId }`                                             | may assign `_id` onto `doc`    | normalized helper                       |
| `insertMany` | `Model.insertMany(docs, options)`                | `{ acknowledged, insertedCount, insertedIds }`                             | may assign `_id` onto each doc | normalized helper                       |
| `updateOne`  | `Model.updateOne(filter, update, options)`       | `{ acknowledged, modifiedCount, upsertedId, upsertedCount, matchedCount }` | none                           | normalized helper                       |
| `updateMany` | `Model.updateMany(filter, update, options)`      | same shape as `updateOne`                                                  | none                           | normalized helper                       |
| `replaceOne` | `Model.replaceOne(filter, replacement, options)` | same shape as `updateOne`                                                  | none                           | replacement is sent through update path |
| `deleteOne`  | `Model.deleteOne(filter, options)`               | `{ acknowledged, deletedCount }`                                           | none                           | normalized helper                       |
| `deleteMany` | `Model.deleteMany(filter, options)`              | `{ acknowledged, deletedCount }`                                           | none                           | normalized helper                       |

### **Insert behavior**

`insertOne()` delegates to `insertMany([doc], options)`.

`insertMany()` mutates input documents before the command runs:

```js
if (doc._id === undefined || doc._id === null) {
  doc._id = new ObjectId();
}
```

So this is true for both static insert helpers:

```js
const doc = { email: "ada@example.com" };
const result = await User.insertOne(doc);

console.log(doc._id); // now populated
```

> **Warning**
> `_id` assignment happens before command success is confirmed. A failed insert can still leave your input document mutated.

### **Update and replace behavior**

`updateOne()`, `updateMany()`, and `replaceOne()` all use the same internal `_update(...)` helper.

Confirmed normalized result shape:

```js
{
  acknowledged: true,
  modifiedCount,
  upsertedId,
  upsertedCount,
  matchedCount
}
```

What matters most is the options reality.

#### **Actually honored update options**

| Option               | Honored?         | Notes                                      |
| -------------------- | ---------------- | ------------------------------------------ |
| `upsert`             | Yes              | passed into the update entry               |
| `ordered`            | Yes              | controls command `ordered`, default `true` |
| `multi`              | internal only    | set by `updateOne` / `updateMany`          |
| other update options | No at this layer | not forwarded into the update entry        |

> **Warning**
> This update path does **not** forward collection-level options such as array filters, collation, hint, or session in the normal execution path.

### **Delete behavior**

`deleteOne()` and `deleteMany()` normalize to:

```js
{
  acknowledged: true,
  deletedCount
}
```

`remove(filter, options)` is the legacy wrapper:

* `options.justOne === true` → delete limit `1`
* otherwise → delete limit `0`

Like update, delete only uses a narrow option subset.

#### **Actually honored delete options**

| Option               | Honored?               | Notes                               |
| -------------------- | ---------------------- | ----------------------------------- |
| `ordered`            | Yes                    | default `true`                      |
| `justOne`            | legacy `remove()` only | translated to delete limit          |
| other delete options | No at this layer       | not forwarded into the delete entry |

---

## **3.3 Atomic helpers**

| Method                  | Signature                                               | Default return             | Optional metadata return                              | Notes                      |
| ----------------------- | ------------------------------------------------------- | -------------------------- | ----------------------------------------------------- | -------------------------- |
| `findOneAndUpdate`      | `Model.findOneAndUpdate(filter, update, options)`       | raw matched document/value | full raw reply when `includeResultMetadata` is truthy | not hydrated               |
| `findOneAndReplace`     | `Model.findOneAndReplace(filter, replacement, options)` | raw matched document/value | same                                                  | delegates to update helper |
| `findOneAndDelete`      | `Model.findOneAndDelete(filter, options)`               | raw matched document/value | full raw reply when `includeResultMetadata` is truthy | not hydrated               |
| `findOneAndUpdateModel` | `Model.findOneAndUpdateModel(filter, update, options)`  | hydrated model or `null`   | **do not use for metadata**                           | hydrates returned value    |
| `findOneAndDeleteModel` | `Model.findOneAndDeleteModel(filter, options)`          | hydrated model or `null`   | **do not use for metadata**                           | hydrates returned value    |

### **Atomic helper options actually implemented**

| Option                  | Used by                                       | Behavior                                                    |
| ----------------------- | --------------------------------------------- | ----------------------------------------------------------- |
| `returnDocument`        | update / replace                              | `"after"` sets `new: true`; any other value leaves it false |
| `projection`            | all atomic helpers                            | sent as `fields`                                            |
| `sort`                  | all atomic helpers                            | sent as `sort`                                              |
| `upsert`                | update / replace                              | boolean-cast and sent                                       |
| `includeResultMetadata` | all atomic helpers                            | when truthy, return the full raw command reply              |
| extra fields            | all atomic helpers                            | merged into the command object as-is                        |
| `session`               | appears accepted, but not properly propagated | **not** routed through `executeCommand(..., options)`       |

```js
const beforeOrAfterDoc = await User.findOneAndUpdate(
  { email: "ada@example.com" },
  { $set: { role: "admin" } },
  { returnDocument: "after" }
);

const rawReply = await User.findOneAndUpdate(
  { email: "ada@example.com" },
  { $set: { role: "admin" } },
  { includeResultMetadata: true, returnDocument: "after" }
);
```

> **Warning**
> The hydrated variants simply wrap whatever document-like value comes back. If you ask for `includeResultMetadata`, the hydrated helper can end up wrapping the metadata envelope instead of a real document.

---

## **3.4 `bulkWrite(operations, options = {})`**

This is one of the most important static helpers to understand correctly.

`Model.bulkWrite(...)` is **not** a single server bulk command in this implementation. It is a **sequential client-side loop** over supported operation descriptors.

### **Supported operation descriptors**

| Descriptor   | Required fields         | Supported? | Notes                                       |
| ------------ | ----------------------- | ---------- | ------------------------------------------- |
| `insertOne`  | `document`              | Yes        | document may be mutated with `_id`          |
| `updateOne`  | `filter`, `update`      | Yes        | extra fields forwarded to `updateOne` path  |
| `updateMany` | `filter`, `update`      | Yes        | extra fields forwarded to `updateMany` path |
| `deleteOne`  | `filter`                | Yes        | extra fields forwarded to `deleteOne` path  |
| `deleteMany` | `filter`                | Yes        | extra fields forwarded to `deleteMany` path |
| `replaceOne` | `filter`, `replacement` | Yes        | extra fields forwarded to `replaceOne` path |

### **Returned result shape**

```js
{
  insertedCount,
  matchedCount,
  modifiedCount,
  deletedCount,
  upsertedCount,
  upsertedIds,
  insertedIds
}
```

### **Important confirmed behaviors**

* operations execute one-by-one in JavaScript
* `ordered: true` throws on the first failing operation
* `ordered: false` continues after failures
* failed operations are **not** collected into a detailed error report
* `insertedIds` and `upsertedIds` are keyed by **operation index**
* `upsertedCount` is initialized but never incremented in the current code

```js
const result = await User.bulkWrite(
  [
    { insertOne: { document: { email: "a@example.com" } } },
    {
      updateOne: {
        filter: { email: "b@example.com" },
        update: { $set: { role: "admin" } },
        upsert: true
      }
    }
  ],
  { ordered: false }
);
```

> **Warning**
> `bulkWrite()` is convenience, not a performance bulk primitive. It performs multiple collection operations serially.

---

# **4. Change Streams via `watch()`**

## **4.1 API**

| Member                     | Kind          | Purpose                                | Returns            | Notes                             |
| -------------------------- | ------------- | -------------------------------------- | ------------------ | --------------------------------- |
| `watch(pipeline, options)` | static method | open a collection-scoped change stream | raw `ChangeStream` | not hydrated, lazy initialization |

`Model.watch()` delegates to `Collection.watch()`, which returns a `ChangeStream` instance from `change_stream.js`.

`Model.watch()` is **collection-scoped**. For DB-scoped or cluster-scoped watching, the integration points live in the lower driver modules (`Db.watch()` and `MongoClient.watch()`), not in `model.js`.

## **4.2 Consumption modes**

The returned `ChangeStream` supports two confirmed usage styles:

1. **Event emitter mode**
2. **Async iterator mode**

### **Event emitter mode**

```js
const stream = User.watch();

stream.on("change", (change) => {
  console.log(change);
});

stream.on("error", (err) => {
  console.error(err);
});
```

### **Async iterator mode**

```js
const stream = User.watch();

try {
  for await (const change of stream) {
    console.log(change);
    break;
  }
} finally {
  await stream.close();
}
```

## **4.3 Change stream lifecycle**

| Behavior                 | Runtime truth                                              |
| ------------------------ | ---------------------------------------------------------- |
| cursor initialization    | lazy                                                       |
| auto-start in event mode | starts when a `"change"` listener is attached              |
| iterator start           | starts on first `next()`, `hasNext()`, or async iteration  |
| resume token tracking    | `resumeToken` is updated from each change document’s `_id` |
| cleanup                  | caller should call `close()`                               |
| close side effect        | emits `"close"`                                            |

## **4.4 Explicitly consumed options**

| Option         |     Default | Meaning                                     | Notes                                                                  |
| -------------- | ----------: | ------------------------------------------- | ---------------------------------------------------------------------- |
| `fullDocument` | `"default"` | value for `$changeStream.fullDocument`      | explicitly consumed                                                    |
| `resumeAfter`  |      `null` | resume token                                | explicitly consumed                                                    |
| `startAfter`   |      `null` | accepted at construction                    | internally stored into `resumeToken`, then later used as `resumeAfter` |
| other options  |   unchanged | passed to the underlying aggregation cursor | external behavior depends on lower cursor/command layer                |

> **Warning**
> `startAfter` is not preserved distinctly. In the current implementation it is folded into the same internal `resumeToken` slot and later applied as `$changeStream.resumeAfter`.

## **4.5 Emitted events**

| Event    | Payload         | When it fires                              | Notes                                         |
| -------- | --------------- | ------------------------------------------ | --------------------------------------------- |
| `change` | change document | each change received in event mode         | attaching this listener auto-starts streaming |
| `error`  | `Error`         | streaming loop throws while stream is open | event mode only                               |
| `close`  | none            | `close()` is called                        | emitted even if no cursor was initialized yet |

---

# **5. Index Management and Atlas Search Helpers**

## **5.1 Standard index helpers**

| Method          | Signature                                  | Returns                           | Notes                              |
| --------------- | ------------------------------------------ | --------------------------------- | ---------------------------------- |
| `createIndex`   | `Model.createIndex(keySpec, options)`      | raw `createIndexes` command reply | single-index convenience wrapper   |
| `createIndexes` | `Model.createIndexes(indexSpecs, options)` | raw `createIndexes` command reply | missing names are auto-generated   |
| `dropIndex`     | `Model.dropIndex(indexName)`               | raw `dropIndexes` command reply   | model layer exposes no options arg |
| `dropIndexes`   | `Model.dropIndexes(options)`               | raw `dropIndexes("*")` reply      | drops all indexes                  |
| `listIndexes`   | `Model.listIndexes()`                      | `any[]`                           | returns first batch only           |
| `getIndexes`    | `Model.getIndexes()`                       | `any[]`                           | alias of `listIndexes()`           |
| `reIndex`       | `Model.reIndex()`                          | raw command reply                 | model layer exposes no options arg |
| `hideIndex`     | `Model.hideIndex(indexName)`               | raw `collMod` reply               | hides from planner                 |
| `unhideIndex`   | `Model.unhideIndex(indexName)`             | raw `collMod` reply               | unhides                            |

### **`createIndex()` vs `createIndexes()`**

`createIndex(keySpec, options)` is not implemented as a separate low-level command. It delegates into database-level `createIndexes(...)` with a single spec:

```js
{ key: keySpec, ...options }
```

That means:

* `createIndex()` options become **fields on the single index spec**
* `createIndex()` does **not** expose separate top-level `createIndexes` command options

`createIndexes(indexSpecs, options)` does expose top-level command options separately.

### **Auto-generated names mutate the input specs**

`Db.createIndexes()` fills in missing `spec.name` values in-place.

```js
const specs = [{ key: { email: 1 }, unique: true }];
await User.createIndexes(specs);

console.log(specs[0].name); // now populated
```

> **Warning**
> `createIndexes()` mutates the objects inside your `indexSpecs` array by assigning generated names when missing.

### **`listIndexes()` and `getIndexes()`**

Both return the same thing: `res.cursor?.firstBatch || []`.

That means these helpers do **not** expose a cursor for index listing; they return the first batch as an array.

## **5.2 Atlas Search helpers**

| Method                | Signature                                   | Returns           | Notes                                   |
| --------------------- | ------------------------------------------- | ----------------- | --------------------------------------- |
| `createSearchIndex`   | `Model.createSearchIndex(description)`      | `string`          | first created index name                |
| `createSearchIndexes` | `Model.createSearchIndexes(descriptions)`   | `string[]`        | names only                              |
| `dropSearchIndex`     | `Model.dropSearchIndex(name)`               | raw command reply | no normalization                        |
| `updateSearchIndex`   | `Model.updateSearchIndex(name, definition)` | raw command reply | no normalization                        |
| `listSearchIndexes`   | `Model.listSearchIndexes(options = {})`     | `any[]`           | raw docs via `$listSearchIndexes` stage |

```js
const createdName = await User.createSearchIndex({
  name: "email_search",
  definition: {
    mappings: {
      dynamic: false,
      fields: {
        email: { type: "string" }
      }
    }
  }
});

const indexes = await User.listSearchIndexes();
```

> **Note**
> Atlas Search support is an external MongoDB deployment capability. `model.js` issues the relevant commands and stages directly; it does not feature-detect or polyfill them.

---

# **6. Stats, Size Helpers, Validation, Management, and Explain**

## **6.1 Stats and derived size helpers**

| Method           | Signature                     | Returns               | Notes                               |   |    |
| ---------------- | ----------------------------- | --------------------- | ----------------------------------- | - | -- |
| `stats`          | `Model.stats(options)`        | raw `collStats` reply | only `scale` is explicitly consumed |   |    |
| `dataSize`       | `Model.dataSize()`            | `number`              | `stats().size                       |   | 0` |
| `storageSize`    | `Model.storageSize()`         | `number`              | `stats().storageSize                |   | 0` |
| `totalIndexSize` | `Model.totalIndexSize()`      | `number`              | `stats().totalIndexSize             |   | 0` |
| `totalSize`      | `Model.totalSize()`           | `number`              | `storageSize + totalIndexSize`      |   |    |
| `isCapped`       | `Model.isCapped()`            | `boolean`             | `!!stats().capped`                  |   |    |
| `latencyStats`   | `Model.latencyStats(options)` | `any[]`               | aggregation with `$collStats`       |   |    |

### **`stats(options)` option handling**

At the collection layer, `stats(options)` builds:

```js
{ collStats: this.collectionName, scale: options.scale || 1 }
```

So only `scale` is explicitly used, and a falsey `scale` value like `0` becomes `1`.

## **6.2 Management helpers**

| Method             | Signature                                     | Returns                | Notes                                                    |
| ------------------ | --------------------------------------------- | ---------------------- | -------------------------------------------------------- |
| `validate`         | `Model.validate(options)`                     | raw command reply      | collection validation command, not ORM schema validation |
| `renameCollection` | `Model.renameCollection(newName, dropTarget)` | raw admin rename reply | model layer only exposes boolean `dropTarget`            |
| `drop`             | `Model.drop()`                                | raw drop reply         | collection drop                                          |
| `mapReduce`        | `Model.mapReduce(map, reduce, options)`       | raw command reply      | functions are stringified with `.toString()`             |

### **`validate()` is not the same as instance validation**

> **Warning**
> These are different APIs:
>
> * `instance.validate()` → schema validation through `Validator`
> * `Model.validate(options)` → raw MongoDB `validate` command on the collection

### **`renameCollection(newName, dropTarget)`**

This eventually runs the rename command against the **admin** database through the lower DB helper.

`Model.renameCollection(...)` is narrower than the collection-level `rename(newName, options)` helper:

* model layer: `newName`, `dropTarget`
* collection layer: `newName`, full `options` object

If you need the wider signature, use `native()`.

### **`mapReduce(map, reduce, options)`**

`mapReduce()` stringifies the two function arguments:

```js
map: map.toString()
reduce: reduce.toString()
```

That is the only transformation performed here.

> **Warning**
> `mapReduce()` exposes raw command-level behavior. This module does not sandbox or validate the function source.

## **6.3 `explain(verbosity)`**

`Model.explain(verbosity)` returns a helper object with three methods:

| Helper method                  | Intended purpose       |
| ------------------------------ | ---------------------- |
| `find(filter, options)`        | explain a find         |
| `aggregate(pipeline, options)` | explain an aggregation |
| `count(filter, options)`       | explain a count        |

### **Current implementation status**

* `count(...)` builds an explicit explain command and is wired end-to-end
* `find(...)` and `aggregate(...)` call `cursor.explain(...)`
* the current cursor classes do **not** implement `explain()`

> **Warning**
> In the current source, `Model.explain(...).find(...)` and `Model.explain(...).aggregate(...)` are broken because the returned cursors do not expose an `explain()` method.

```js
const countPlan = await User.explain("executionStats").count({ role: "admin" });
```

For now, treat `count()` as the only explain path that is fully wired in this module.

---

# **7. Sharding Helpers and Legacy Methods**

## **7.1 Sharding helpers**

| Method                   | Signature                               | Returns                         | Notes                                                                |
| ------------------------ | --------------------------------------- | ------------------------------- | -------------------------------------------------------------------- |
| `getShardDistribution`   | `Model.getShardDistribution()`          | shard map **or** string message | returns `"Collection is not sharded."` when `stats.shards` is absent |
| `getShardVersion`        | `Model.getShardVersion()`               | raw admin command reply         | no normalization                                                     |
| `analyzeShardKey`        | `Model.analyzeShardKey(key)`            | raw admin command reply         | no normalization                                                     |
| `configureQueryAnalyzer` | `Model.configureQueryAnalyzer(options)` | raw admin command reply         | no normalization                                                     |

```js
const distribution = await User.getShardDistribution();

if (typeof distribution === "string") {
  console.log(distribution);
} else {
  console.log(distribution);
}
```

> **Note**
> These are direct admin-style command helpers. Deployment support, privileges, and exact reply shape are external MongoDB concerns; `model.js` does not normalize them.

## **7.2 Legacy methods**

| Method          | Signature                       | Returns                          | Notes                                             |
| --------------- | ------------------------------- | -------------------------------- | ------------------------------------------------- |
| `count`         | `Model.count(filter, options)`  | `number`                         | empty filter routes to `estimatedDocumentCount()` |
| `remove`        | `Model.remove(filter, options)` | `{ acknowledged, deletedCount }` | `options.justOne` controls single vs many         |
| `findAndModify` | `Model.findAndModify(options)`  | raw full command reply           | throws if `res.ok === 0`                          |

### **`count()` behavior**

`count(filter, options)` is legacy sugar:

* empty filter → `estimatedDocumentCount(options)`
* non-empty filter → `countDocuments(filter, options)`

Because `estimatedDocumentCount()` itself is just `countDocuments({}, options)` here, both paths are count-command-based in practice.

### **`findAndModify(options)` behavior**

This is the rawest atomic helper in the module. It sends:

```js
{ findAndModify: this.collectionName, ...options }
```

and returns the full reply object.

That differs from `findOneAndUpdate()` / `findOneAndDelete()`, which default to unwrapping `res.value`.

---

# **8. Options Deep Dive: What Is Really Forwarded**

This is the most operationally important part of the static proxy surface.

## **8.1 Option-forwarding reality**

| API family                                                                                                      | Session propagation                    | Actually honored options                                                                                 | Important caveat                                                                            |
| --------------------------------------------------------------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `find`, `findOne`, `aggregate`, `watch`                                                                         | Yes, through cursor execution options  | cursor/aggregation options stored on cursor                                                              | these are the best-wired paths                                                              |
| `insertOne`, `insertMany`                                                                                       | No normal session propagation          | `ordered`                                                                                                | documents payload is passed separately; user options are not forwarded as execution options |
| `updateOne`, `updateMany`, `replaceOne`                                                                         | No normal session propagation          | `upsert`, `ordered`                                                                                      | most update-specific options are ignored                                                    |
| `deleteOne`, `deleteMany`, `remove`                                                                             | No normal session propagation          | `ordered`, plus `justOne` for `remove`                                                                   | most delete-specific options are ignored                                                    |
| `findOneAndUpdate`, `findOneAndReplace`, `findOneAndDelete`                                                     | No normal session propagation          | `returnDocument`, `projection`, `sort`, `upsert`, `includeResultMetadata`, plus raw extra command fields | `session` ends up merged into the command object instead of execution options               |
| `countDocuments`, `estimatedDocumentCount`, `distinct`, `stats`, `validate`, most index/search/sharding helpers | No normal session propagation          | method-specific command fields only                                                                      | options are typically merged into command bodies, not execution options                     |
| `bulkWrite`                                                                                                     | inherits underlying method limitations | top-level `ordered`, plus per-op fields                                                                  | still sequential client-side                                                                |

> **Warning**
> A method accepting `options` in its signature does **not** mean those options are forwarded in a driver-equivalent way.

## **8.2 Practical implication**

If you need:

* true transaction/session propagation,
* exact update/delete option coverage,
* or exact command-level parity,

you should verify the lower-layer behavior before treating these static helpers as drop-in replacements for the official MongoDB Node driver semantics.

> **Note**
> `native()` helps when the `Model` method omits part of the collection signature.
> It does **not** fix collection-layer forwarding limitations because it returns the same RawMongo `Collection` implementation.

---

# **9. Recipes**

## **9.1 Force a raw `_id` cursor query**

```js
import BSON from "#bson";
const { ObjectId } = BSON;

const cursor = User.find({ _id: new ObjectId(id) });
const docs = await cursor.toArray();
```

## **9.2 Use the hydrated `_id` overload**

```js
const user = await User.find(id); // User | null
```

## **9.3 Get atomic update metadata**

```js
const reply = await User.findOneAndUpdate(
  { email: "ada@example.com" },
  { $set: { role: "admin" } },
  { includeResultMetadata: true, returnDocument: "after" }
);
```

## **9.4 Create a unique index and inspect the raw reply**

```js
const reply = await User.createIndex(
  { email: 1 },
  { unique: true, name: "email_unique" }
);

console.log(reply);
```

## **9.5 Watch a model collection with events**

```js
const stream = User.watch();

stream.on("change", (change) => {
  console.log("change", change);
});

stream.on("error", (err) => {
  console.error("stream error", err);
});
```

## **9.6 Watch a model collection with async iteration**

```js
const stream = User.watch();

try {
  for await (const change of stream) {
    console.log(change);
    break;
  }
} finally {
  await stream.close();
}
```

## **9.7 List Atlas Search indexes**

```js
const indexes = await User.listSearchIndexes();
console.log(indexes);
```

## **9.8 Inspect collection size information**

```js
const stats = await User.stats({ scale: 1024 });
const totalSize = await User.totalSize();
const isCapped = await User.isCapped();
```

## **9.9 Run a legacy-style bulk write**

```js
const result = await User.bulkWrite(
  [
    { insertOne: { document: { email: "a@example.com" } } },
    { deleteMany: { filter: { inactive: true } } }
  ],
  { ordered: false }
);

console.log(result);
```

## **9.10 Use the one explain path that is currently wired**

```js
const plan = await User.explain("executionStats").count({ role: "admin" });
console.log(plan);
```

---

# **10. Troubleshooting Matrix**

| Symptom                                                             | Likely cause                                                   | How to confirm                              | Fix                                                               |
| ------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------- | ----------------------------------------------------------------- |
| `User.find(id)` returned a model instead of a cursor                | `find()` overload entered ID mode                              | check the type of the argument you passed   | pass an explicit filter object for raw cursor mode                |
| `User.findOne(...)` returned a plain object                         | `findOne()` is raw, not hydrated                               | inspect `instanceof User`                   | use `findById`, `findBy`, or `query().first()` for hydration      |
| `User.estimatedDocumentCount()` behaves like a normal count         | this implementation delegates to `countDocuments({}, options)` | compare behavior with `countDocuments({})`  | treat it as an empty-filter count in RawMongo                     |
| `bulkWrite()` is much slower than expected                          | it is a sequential client-side loop                            | inspect the source or benchmark many ops    | use it for convenience, not throughput                            |
| `bulkWrite().upsertedCount` stays `0`                               | current implementation never increments it                     | inspect the returned object after an upsert | rely on `upsertedIds` selectively, not `upsertedCount`            |
| `User.explain().find(...)` throws                                   | cursor classes do not implement `explain()`                    | try the call once                           | use `explain().count(...)` only, or inspect lower layers          |
| `createIndexes()` changed my spec objects                           | missing names are added in-place                               | log the array before and after              | clone specs before passing if mutation matters                    |
| `session` seems ignored on updates/deletes/atomic helpers           | options are not propagated through the normal execution path   | trace the collection helper used            | verify option forwarding carefully before relying on transactions |
| `watch({ startAfter })` did not behave distinctly from resume-after | `startAfter` is folded into the internal resume token slot     | inspect the change stream constructor logic | treat `startAfter` as resume-after in current behavior            |
| `listIndexes(options)` is not available on the model class          | `Model.listIndexes()` narrows the collection signature         | compare model vs collection methods         | use `User.native().listIndexes(options)`                          |

---

# **11. Summary**

The static side of `Model` is powerful because it gives you a collection-scoped entry point for raw CRUD, change streams, indexes, diagnostics, and admin-style helpers. It is also easy to misuse if you assume it behaves like a full ORM or like the official MongoDB driver everywhere.

The safest mental model is:

* most static methods are **thin collection proxies**
* some return raw handles you must manage yourself
* some normalize results into small helper objects
* a smaller set hydrates models explicitly
* option forwarding is uneven and sometimes narrower than the signature suggests
* `watch()` is a raw `ChangeStream`, not a model-event system
* index, search, stats, and sharding helpers mostly preserve raw command semantics

The next chapter should move from the static surface into **recipes, performance guidance, debugging patterns, common mistakes, and operational recommendations** for using `Model` safely in production code.

Reply: “Begin Chapter 6” to continue.
