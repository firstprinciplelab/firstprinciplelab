---
title: Public API Reference
description: CHAPTER 3 — Public API Reference: Indexes, Search, Management, Builder Bridge & Legacy Helpers
section: rawmongo-collection
docPath: rawmongo-collection
category: Public API Reference
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter covers the remaining `Collection` surface beyond core CRUD: standard index management, Atlas Search helpers, collection statistics, validation and maintenance commands, sharding/admin passthroughs, the `QueryBuilder` bridge, legacy bulk adapters, and convenience methods such as `findById`, `pluck`, `random`, and `chunk`. This part of the class is intentionally mixed: some methods delegate to `Db`, some return raw command replies, some normalize values into numbers/booleans/arrays, and some expose compatibility objects that are publicly reachable but not top-level exports.

### **1. Scope of This Chapter**

#### **Covered member groups**

| Group                        | Members                                                                                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Standard indexes             | `createIndex`, `createIndexes`, `dropIndex`, `hideIndex`, `unhideIndex`, `dropIndexes`, `listIndexes`, `indexInformation`, `getIndexes`, `reIndex`      |
| Atlas Search helpers         | `createSearchIndex`, `createSearchIndexes`, `dropSearchIndex`, `updateSearchIndex`, `listSearchIndexes`                                                 |
| Stats and maintenance        | `stats`, `dataSize`, `storageSize`, `totalIndexSize`, `totalSize`, `isCapped`, `rename`, `renameCollection`, `drop`, `validate`, `mapReduce`, `explain` |
| Sharding/admin passthroughs  | `getShardDistribution`, `getShardVersion`, `analyzeShardKey`, `configureQueryAnalyzer`, `latencyStats`                                                  |
| Builder bridge               | `table`, `query`                                                                                                                                        |
| Legacy/raw helpers           | `count`, `findAndModify`                                                                                                                                |
| Convenience helpers          | `findById`, `findBy`, `findAllBy`, `findByEmail`, `findByUsername`, `exists`, `pluck`, `random`, `upsert`, `latest`, `oldest`, `chunk`                  |
| Important internal machinery | `LegacyBulkBuilder`, `LegacyBulkFind` via `initializeOrderedBulkOp` and `initializeUnorderedBulkOp`                                                     |

---

### **2. Public API — Standard Index Management**

#### **2.1 Index methods**

| Member             | Signature                                 | Purpose                     | Returns                            | Notes                                            |
| ------------------ | ----------------------------------------- | --------------------------- | ---------------------------------- | ------------------------------------------------ |
| `createIndex`      | `createIndex(keys, options = {})`         | Create one index            | Raw `createIndexes` command result | Delegates to `Db.createIndex()`                  |
| `createIndexes`    | `createIndexes(indexSpecs, options = {})` | Create many indexes         | Raw `createIndexes` command result | Delegates to `Db.createIndexes()`                |
| `dropIndex`        | `dropIndex(indexName, options = {})`      | Drop one named index        | Raw `dropIndexes` command result   | Delegates to `Db.dropIndex()`                    |
| `hideIndex`        | `hideIndex(indexName)`                    | Mark index hidden           | Raw `collMod` result               | Direct command, no `options` parameter           |
| `unhideIndex`      | `unhideIndex(indexName)`                  | Mark index visible again    | Raw `collMod` result               | Direct command, no `options` parameter           |
| `dropIndexes`      | `dropIndexes(options = {})`               | Drop all indexes            | Raw `dropIndexes` command result   | Delegates to `Db.dropIndexes()` which uses `'*'` |
| `listIndexes`      | `listIndexes(options = {})`               | List collection indexes     | `Array`                            | Returns <code>cursor.firstBatch &#124;&#124; []</code> |
| `getIndexes`       | `getIndexes()`                            | Alias for `listIndexes()`   | `Array`                            | Exact alias                                      |
| `indexInformation` | `indexInformation(options = {})`          | Return simplified index map | `Object`                           | Maps `name -> Object.entries(idx.key)`           |
| `reIndex`          | `reIndex(options = {})`                   | Run `reIndex` command       | Raw command result                 | Direct command wrapper                           |
#### **2.2 Confirmed behavior**

##### **`createIndex(keys, options = {})`**

`createIndex()` does not build its own command. It delegates to `Db.createIndex()`, and that method wraps the request into a one-element `indexes` array:

```js picker
[{ key: keys, ...options }]
```

The resulting command is still `createIndexes`, not a separate `createIndex` wire command. The return value is the raw result of that `createIndexes` command.

##### **`createIndexes(indexSpecs, options = {})`**

`createIndexes()` delegates to `Db.createIndexes()`. That method has two important behaviors:

1. It generates `spec.name` when missing.
2. It mutates the original spec objects while doing so.

The name-generation rule is deterministic:

```js picker
Object.entries(spec.key)
  .map(([k, v]) => `${k}_${v}`)
  .join('_')
```

So a spec like:

```js picker
{ key: { email: 1, createdAt: -1 } }
```

receives the generated name:

```js picker
email_1_createdAt_-1
```

> **Warning**
> `createIndexes()` mutates any input spec object that does not already contain `name`.

##### **`listIndexes(options = {})`**

`listIndexes()` returns only `res.cursor?.firstBatch || []`. It does not iterate `getMore`. For very large index lists, this implementation only exposes the first batch.

##### **`indexInformation(options = {})`**

`indexInformation()` is a convenience transform built on top of `listIndexes()`:

```js picker
{
  [indexName]: Object.entries(index.key)
}
```

Example shape:

```js picker
{
  _id_: [["_id", 1]],
  email_1: [["email", 1]]
}
```

It is not the raw server reply.

##### **`hideIndex()` / `unhideIndex()`**

These methods run `collMod` directly:

```js picker
{
  collMod: this.collectionName,
  index: { name: indexName, hidden: true | false }
}
```

They do not accept an `options` object, and they do not delegate through `Db`.

#### **2.3 Example**

```js picker
const users = db.collection("users");

await users.createIndexes([
  { key: { email: 1 }, unique: true },
  { key: { role: 1, createdAt: -1 } }
]);

const indexes = await users.listIndexes();
const info = await users.indexInformation();

await users.hideIndex("email_1");
await users.unhideIndex("email_1");

console.log({ indexes, info });
```

---

### **3. Public API — Atlas Search Index Helpers**

These methods shape Atlas Search-related commands, but the module does not feature-detect support. Unsupported deployments fail at runtime through the server response path.

#### **3.1 Search index methods**

| Member                | Signature                             | Purpose                           | Returns               | Notes                                                  |
| --------------------- | ------------------------------------- | --------------------------------- | --------------------- | ------------------------------------------------------ |
| `createSearchIndex`   | `createSearchIndex(description)`      | Create one search index           | `string \| undefined` | Returns the first element from `createSearchIndexes()` |
| `createSearchIndexes` | `createSearchIndexes(descriptions)`   | Create many search indexes        | `string[]`            | Returns names only, not raw result                     |
| `dropSearchIndex`     | `dropSearchIndex(name)`               | Drop a search index               | raw command result    | Direct `execute()`                                     |
| `updateSearchIndex`   | `updateSearchIndex(name, definition)` | Replace a search index definition | raw command result    | Direct `execute()`                                     |
| `listSearchIndexes`   | `listSearchIndexes(options = {})`     | List search indexes               | `Array`               | Uses aggregation + `toArray()`                         |

#### **3.2 Confirmed behavior**

##### **`createSearchIndex(description)`**

This method is just:

```js picker
const result = await this.createSearchIndexes([description]);
return result[0];
```

So it returns the first created name, and if the underlying array is empty, it returns `undefined`.

##### **`createSearchIndexes(descriptions)`**

The command shape is:

```js picker
{
  createSearchIndexes: this.collectionName,
  indexes: descriptions
}
```

The method then returns:

```js picker
res.indexesCreated.map(idx => idx.name)
```

That means:

* the raw command result is not returned
* only names are returned
* the code assumes `res.indexesCreated` is an array

##### **`listSearchIndexes(options = {})`**

This method does **not** pass `options` as aggregate command options. Instead, it builds a pipeline stage:

```js picker
[{ $listSearchIndexes: options }]
```

and fully materializes the result with `.toArray()`.

> **Note**
> `listSearchIndexes()` is cursor-backed and exhausts the aggregation result. `listIndexes()` is not; it returns only the first batch from the index-list command.

---

### **4. Public API — Stats, Maintenance, Explain & Sharding**

#### **4.1 Stats, size, rename, and drop**

| Member             | Signature                                       | Purpose                      | Returns                  | Notes                                                   |
| ------------------ | ----------------------------------------------- | ---------------------------- | ------------------------ | ------------------------------------------------------- |
| `stats`            | `stats(options = {})`                           | Run `collStats`              | Raw `collStats` result   | Only uses <code>options.scale &#124;&#124; 1</code>     |
| `dataSize`         | `dataSize()`                                    | Return logical size          | `number`                 | Returns <code>res.size &#124;&#124; 0</code>            |
| `storageSize`      | `storageSize()`                                 | Return storage size          | `number`                 | Returns <code>res.storageSize &#124;&#124; 0</code>     |
| `totalIndexSize`   | `totalIndexSize()`                              | Return all index bytes       | `number`                 | Returns <code>res.totalIndexSize &#124;&#124; 0</code>  |
| `totalSize`        | `totalSize()`                                   | Return storage + index bytes | `number`                 | Adds `storageSize` and `totalIndexSize`                 |
| `isCapped`         | `isCapped(options = {})`                        | Check capped status          | `boolean`                | Uses `stats(options)`                                   |
| `rename`           | `rename(newName, options = {})`                 | Rename collection            | Raw admin command result | Delegates to `Db.renameCollection()`                    |
| `renameCollection` | `renameCollection(newName, dropTarget = false)` | Positional rename alias      | Raw admin command result | Calls `rename(newName, { dropTarget })`                 |
| `drop`             | `drop(options = {})`                            | Drop collection              | Raw command result       | Delegates to `Db.dropCollection()`                      |

##### **Confirmed behavior notes**

###### **`stats(options = {})`**

The emitted command is:

```js picker
{ collStats: this.collectionName, scale: options.scale || 1 }
```

Only `scale` is used. Other keys in `options` are ignored by this method.

> **Warning**
> Because the code uses `options.scale || 1`, a falsy `scale` such as `0` becomes `1`.

###### **Size helpers**

`dataSize()`, `storageSize()`, `totalIndexSize()`, and `totalSize()` are shell-style helpers layered over `stats()`. They do not accept their own options and fall back to `0` when the relevant field is missing.

###### **`rename()` / `renameCollection()`**

`rename()` delegates to `Db.renameCollection()`, which runs the command against the `admin` database. `renameCollection(newName, dropTarget)` is just a positional alias around `rename()`.

###### **`drop(options = {})`**

`Collection.drop()` forwards `options` to `Db.dropCollection(this.collectionName, options)`, but `Db.dropCollection()` currently only accepts `name` and emits:

```js picker
{ drop: name }
```

> **Warning**
> In the current implementation, `Collection.drop(options)` accepts `options` but they do not affect the emitted command.

#### **4.2 Validation, map-reduce, and explain**

| Member      | Signature                              | Purpose                      | Returns            | Notes                                                 |
| ----------- | -------------------------------------- | ---------------------------- | ------------------ | ----------------------------------------------------- |
| `validate`  | `validate(options = {})`               | Run `validate` command       | raw command result | Merges options directly into command                  |
| `mapReduce` | `mapReduce(map, reduce, options = {})` | Run `mapReduce`              | raw command result | `map` and `reduce` are stringified with `.toString()` |
| `explain`   | `explain(verbosity = "queryPlanner")`  | Return explain helper object | helper object      | Not a cursor and not a class instance                 |

##### **`mapReduce(map, reduce, options = {})`**

The command shape is:

```js picker
{
  mapReduce: this.collectionName,
  map: map.toString(),
  reduce: reduce.toString(),
  ...options
}
```

The method does not inspect or validate the contents beyond calling `.toString()`.

##### **`explain(verbosity = "queryPlanner")`**

`explain()` returns a plain object with three async methods:

| Helper member | Signature                      | Returns                             | Status                |
| ------------- | ------------------------------ | ----------------------------------- | --------------------- |
| `find`        | `find(filter, options)`        | whatever `cursor.explain()` returns | ⚠️ Needs verification |
| `aggregate`   | `aggregate(pipeline, options)` | whatever `cursor.explain()` returns | ⚠️ Needs verification |
| `count`       | `count(filter, options)`       | raw explain result                  | ✅ Confirmed           |

The confirmed `count` path emits:

```js picker
self.execute({
  explain: {
    count: self.collectionName,
    query: filter,
    ...options
  },
  verbosity
})
```

> **Warning**
> `explain().find()` and `explain().aggregate()` call `cursor.explain(verbosity)`, but no `explain()` method is present in the provided cursor implementation. Treat those two paths as incomplete until the cursor module proves otherwise.

#### **4.3 Sharding and query-analysis passthroughs**

| Member                   | Signature                         | Purpose                             | Returns            | Notes                |
| ------------------------ | --------------------------------- | ----------------------------------- | ------------------ | -------------------- |
| `getShardDistribution`   | `getShardDistribution()`          | Return shard stats or message       | `string \| any`    | Uses `stats()`       |
| `getShardVersion`        | `getShardVersion()`               | Run admin `getShardVersion`         | raw command result | Direct admin command |
| `analyzeShardKey`        | `analyzeShardKey(key)`            | Run admin `analyzeShardKey`         | raw command result | Direct admin command |
| `configureQueryAnalyzer` | `configureQueryAnalyzer(options)` | Run admin `configureQueryAnalyzer`  | raw command result | Direct admin command |
| `latencyStats`           | `latencyStats(options = {})`      | Aggregate `$collStats.latencyStats` | `Array`            | Returns `.toArray()` |

##### **Confirmed behavior notes**

###### **`getShardDistribution()`**

This method is a convenience wrapper over `stats()`:

* if `stats.shards` is missing, it returns the exact string
  `"Collection is not sharded."`
* otherwise, it returns `stats.shards` as-is

###### **Admin command namespace**

`getShardVersion()`, `analyzeShardKey()`, and `configureQueryAnalyzer()` all target the `admin` database and use the namespace string:

```js picker
`${this.dbName}.${this.collectionName}`
```

There is no local result normalization.

###### **`latencyStats(options = {})`**

This is implemented as:

```js picker
this.aggregate([{ $collStats: { latencyStats: options } }]).toArray()
```

So the return value is an array of aggregation documents, not a single extracted object.

#### **4.4 Example**

```js picker
const users = db.collection("users");

const stats = await users.stats({ scale: 1024 });
const capped = await users.isCapped();
const explainedCount = await users.explain("executionStats").count({ active: true });

console.log({ stats, capped, explainedCount });
```

---

### **5. Public API — Builder Bridge**

`Collection` exposes a direct bridge into the ORM-style builder layer, but it does not become model-aware just because a builder is returned.

#### **5.1 Builder entry points**

| Member  | Signature | Purpose                                     | Returns        | Notes                    |
| ------- | --------- | ------------------------------------------- | -------------- | ------------------------ |
| `table` | `table()` | Create a `QueryBuilder` for this collection | `QueryBuilder` | `new QueryBuilder(this)` |
| `query` | `query()` | Alias for `table()`                         | `QueryBuilder` | Exact alias              |

#### **5.2 Confirmed behavior**

`table()` constructs:

```js picker
new QueryBuilder(this)
```

The `QueryBuilder` constructor defaults `modelClass` to `null` and `cache` to `null`. That means a builder obtained from a `Collection` returns raw documents and raw values unless another layer injects a model class.

> **Note**
> `Collection.table()` is a fluent-query bridge, not an ORM hydration switch.

#### **5.3 Example**

```js picker
const emails = await db
  .collection("users")
  .table()
  .where("active", true)
  .pluck("email");

console.log(emails);
```

---

### **6. Public API — Legacy/Raw Helpers and Convenience Methods**

#### **6.1 Legacy/raw helpers**

| Member          | Signature                          | Purpose                             | Returns            | Notes                                             |
| --------------- | ---------------------------------- | ----------------------------------- | ------------------ | ------------------------------------------------- |
| `count`         | `count(filter = {}, options = {})` | Legacy count alias                  | `number`           | Empty filter routes to `estimatedDocumentCount()` |
| `findAndModify` | `findAndModify(options = {})`      | Raw `findAndModify` command wrapper | raw command result | Throws on `res.ok === 0`                          |

##### **`count(filter = {}, options = {})`**

Behavior is:

* if `Object.keys(filter).length === 0`, call `estimatedDocumentCount(options)`
* otherwise call `countDocuments(filter, options)`

Because `estimatedDocumentCount()` itself delegates to `countDocuments({}, options)`, this legacy alias does **not** provide a distinct metadata-only fast path in the current implementation.

##### **`findAndModify(options = {})`**

This is the raw command-shaped escape hatch:

```js picker
{
  findAndModify: this.collectionName,
  ...options
}
```

It returns the raw server result and explicitly throws `new Error(res.errmsg)` when `res.ok === 0`.

> **Note**
> `findAndModify()` is lower-level than `findOneAndUpdate()`, `findOneAndReplace()`, and `findOneAndDelete()`. It accepts one raw options object instead of typed method parameters.

#### **6.2 Finder shortcuts and data helpers**

| Member           | Signature                                | Purpose                          | Returns                  | Notes                                               |
| ---------------- | ---------------------------------------- | -------------------------------- | ------------------------ | --------------------------------------------------- |
| `findById`       | `findById(id, options = {})`             | Find by `_id`                    | document or `null`       | Valid string ids are cast with `ObjectId.isValid()` |
| `findBy`         | `findBy(field, value, options = {})`     | Find one by field                | document or `null`       | Uses `findOne()`                                    |
| `findAllBy`      | `findAllBy(field, value, options = {})`  | Find many by field               | `Array`                  | Uses `find().toArray()`                             |
| `findByEmail`    | `findByEmail(email, options = {})`       | Email shortcut                   | document or `null`       | Hard-coded field name                               |
| `findByUsername` | `findByUsername(username, options = {})` | Username shortcut                | document or `null`       | Hard-coded field name                               |
| `exists`         | `exists(filter = {})`                    | Check presence                   | `boolean`                | Uses `countDocuments(filter, { limit: 1 })`         |
| `pluck`          | `pluck(field, filter = {})`              | Extract one field from many docs | `Array`                  | Supports dotted paths                               |
| `random`         | `random(size = 1)`                       | Sample documents                 | `Array`                  | Uses `$sample`                                      |
| `upsert`         | `upsert(filter, update, options = {})`   | Convenience single-doc upsert    | normalized update result | Wraps `update` inside `$set`                        |
| `latest`         | `latest(limit = 1)`                      | Latest docs by `_id` descending  | `Array`                  | Always returns array                                |
| `oldest`         | `oldest(limit = 1)`                      | Oldest docs by `_id` ascending   | `Array`                  | Always returns array                                |
| `chunk`          | `chunk(size, callback)`                  | Iterate collection in batches    | `Promise<void>`          | Uses async iteration over `find()`                  |

#### **6.3 Confirmed behavior notes**

##### **`findById(id, options = {})`**

If `id` is a string and `ObjectId.isValid(id)` is true, it is converted to `new ObjectId(id)`. Otherwise it is used as-is.

##### **`pluck(field, filter = {})`**

Implementation flow:

1. run `find(filter)`
2. apply `.project({ [field]: 1 })`
3. materialize with `.toArray()`
4. return `results.map(...)`

Nested extraction is handled by:

```js picker
field.split(".").reduce((obj, key) => obj?.[key], doc)
```

So missing nested paths return `undefined` for that element.

##### **`random(size = 1)`**

Returns an array from:

```js picker
aggregate([{ $sample: { size } }]).toArray()
```

Even when `size === 1`, the method still returns an array.

##### **`upsert(filter, update, options = {})`**

This helper always wraps the provided object in `$set`:

```js picker
updateOne(filter, { $set: update }, { ...options, upsert: true })
```

It is therefore a convenience method for `$set`-style upserts, not a generic raw update operator passthrough.

##### **`latest()` / `oldest()`**

These methods sort by `_id`, not by `createdAt` or any other timestamp field.

##### **`chunk(size, callback)`**

`chunk()` scans the collection with `this.find()` and groups documents into arrays of `size`. For each full batch:

* it awaits `callback(batch)`
* if the callback returns `false`, it closes the cursor and stops early

At the end of iteration, if a partial batch remains, it is also passed to `callback(batch)`.

> **Warning**
> The final partial batch does **not** honor `false` as a stop signal, because there is no follow-up loop after that callback.

> **Warning**
> `chunk()` does not use `try/finally`. If `callback()` throws, the error propagates and there is no explicit cursor close in that path.

#### **6.4 Example**

```js picker
const users = db.collection("users");

const ada = await users.findByEmail("ada@example.com");
const exists = await users.exists({ username: "ada" });
const emails = await users.pluck("profile.email", { active: true });
const newestTwo = await users.latest(2);

let seen = 0;
await users.chunk(500, async (batch) => {
  seen += batch.length;
  console.log("processed", seen);

  if (seen >= 1000) {
    return false; // stops early on a full batch
  }
});

console.log({ ada, exists, emails, newestTwo });
```

---

### **7. Important Internal Machinery — Legacy Bulk Adapters**

These classes are not exported at the top level, but they are publicly reachable because `initializeOrderedBulkOp()` and `initializeUnorderedBulkOp()` return them.

#### **7.1 Public entry points**

| Member                      | Signature                     | Purpose                           | Returns             | Stable?                                                       |
| --------------------------- | ----------------------------- | --------------------------------- | ------------------- | ------------------------------------------------------------- |
| `initializeOrderedBulkOp`   | `initializeOrderedBulkOp()`   | Create compatibility bulk builder | `LegacyBulkBuilder` | Public entry point; returned type is not top-level stable API |
| `initializeUnorderedBulkOp` | `initializeUnorderedBulkOp()` | Create compatibility bulk builder | `LegacyBulkBuilder` | Public entry point; returned type is not top-level stable API |

#### **7.2 `LegacyBulkBuilder`**

##### **What it is**

A compatibility builder that accumulates operations and eventually delegates to `collection.bulkWrite(...)`.

##### **Member reference**

| Member                             | Kind        | Purpose                                   | Returns          | Notes                                         |
| ---------------------------------- | ----------- | ----------------------------------------- | ---------------- | --------------------------------------------- |
| `constructor(collection, ordered)` | constructor | Store collection and default ordered mode | instance         | Internal                                      |
| `insert(doc)`                      | method      | Queue insert operation                    | `this`           | Chainable                                     |
| `find(query)`                      | method      | Start a fluent bulk find operation        | `LegacyBulkFind` | Does not execute immediately                  |
| `execute(options = {})`            | method      | Run queued ops                            | object           | Return shape depends on whether any ops exist |

##### **`execute(options = {})` return behavior**

If there are **no** queued operations, it returns this legacy-shaped object:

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

If there **are** queued operations, it returns:

```js picker
this.collection.bulkWrite(this.operations, {
  ordered: this.ordered,
  ...options
})
```

That means the non-empty return shape is the `bulkWrite()` result object, not the legacy object above.

> **Warning**
> `LegacyBulkBuilder.execute()` has inconsistent return shapes: empty builders return a legacy count object, non-empty builders return `Collection.bulkWrite()` output.

##### **Ordered mode override**

Although `initializeOrderedBulkOp()` and `initializeUnorderedBulkOp()` choose the initial `ordered` value, `execute(options)` spreads `...options` after `ordered: this.ordered`. If `options.ordered` is provided, it overrides the builder’s default.

#### **7.3 `LegacyBulkFind`**

##### **What it is**

A fluent helper returned by `LegacyBulkBuilder.find(query)` that stores per-operation modifiers before committing a final action.

##### **Member reference**

| Member                         | Kind        | Purpose                                  | Returns             | Notes                    |
| ------------------------------ | ----------- | ---------------------------------------- | ------------------- | ------------------------ |
| `constructor(builder, filter)` | constructor | Store builder, filter, and local options | instance            | Internal                 |
| `upsert()`                     | method      | Mark next update/replace as upsert       | `this`              | Stored in `this.options` |
| `hint(hintSpec)`               | method      | Store hint modifier                      | `this`              | Stored in `this.options` |
| `collation(spec)`              | method      | Store collation modifier                 | `this`              | Stored in `this.options` |
| `arrayFilters(filters)`        | method      | Store array filters modifier             | `this`              | Stored in `this.options` |
| `update(updateMods)`           | method      | Queue `updateMany`                       | `LegacyBulkBuilder` | Commits queued op        |
| `updateOne(updateMods)`        | method      | Queue `updateOne`                        | `LegacyBulkBuilder` | Commits queued op        |
| `replaceOne(replacement)`      | method      | Queue `replaceOne`                       | `LegacyBulkBuilder` | Commits queued op        |
| `remove()`                     | method      | Queue `deleteMany`                       | `LegacyBulkBuilder` | Commits queued op        |
| `removeOne()`                  | method      | Queue `deleteOne`                        | `LegacyBulkBuilder` | Commits queued op        |
| `_addOp(type, payload)`        | method      | Internal queue helper                    | `LegacyBulkBuilder` | Not part of stable API   |

##### **Important compatibility caveat**

`LegacyBulkFind` exposes `hint()`, `collation()`, and `arrayFilters()`, and those values are copied into the queued operation payload. However, the current `Collection` write helpers do not consume those fields in `_update()` or `_delete()`.

> **Warning**
> In the current implementation, `hint`, `collation`, and `arrayFilters` are stored on legacy bulk operations but are not applied to the emitted update/delete commands. `upsert` is the only one of these modifiers that is clearly consumed by the shared update path.

#### **7.4 Example**

```js picker
const bulk = db.collection("users").initializeOrderedBulkOp();

bulk.insert({ email: "a@example.com" });

bulk
  .find({ email: "b@example.com" })
  .upsert()
  .updateOne({ $set: { active: true } });

const result = await bulk.execute();

console.log(result);
```

---

### **8. Confirmed Behavior Notes & Caveats**

| Behavior                                            | What the code does                                                                  | Impact                                                         |      |                                               |
| --------------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------- | ---- | --------------------------------------------- |
| `createIndexes()` mutates specs                     | Adds `spec.name` directly on the original spec object when missing                  | Callers should not assume specs remain untouched               |      |                                               |
| `listIndexes()` is first-batch only                 | Returns `res.cursor?.firstBatch                                                     |                                                                | []`  | Very large index lists are not paginated here |
| `createSearchIndexes()` returns names only          | Maps `res.indexesCreated` to names                                                  | Raw server reply is discarded                                  |      |                                               |
| `stats()` only honors `scale`                       | Emits `{ collStats, scale: options.scale                                            |                                                                | 1 }` | Other stats options are ignored here          |
| `drop(options)` accepts unused options              | Delegates to `Db.dropCollection(name)` which ignores the second argument            | Drop options currently have no effect                          |      |                                               |
| `explain().find()` / `.aggregate()` are incomplete  | Depend on `cursor.explain()` that is not present in the provided cursor code        | Treat as ⚠️ Needs verification                                 |      |                                               |
| `table()` / `query()` are raw-builder bridges       | Construct `new QueryBuilder(this)` with no model class                              | Results are not model-hydrated                                 |      |                                               |
| Legacy bulk modifier support is partial             | `hint`, `collation`, `arrayFilters` are queued but not consumed by write helpers    | Compatibility surface is broader than actual execution support |      |                                               |
| `LegacyBulkBuilder.execute()` is shape-inconsistent | Empty builder returns legacy counts; non-empty builder returns `bulkWrite()` result | Callers should not assume one stable result schema             |      |                                               |
| `chunk()` stop signal is partial                    | `false` stops early only on full batches                                            | Final partial batch does not use `false` as a stop contract    |      |                                               |
| `chunk()` has no `try/finally` cleanup              | Callback errors propagate without explicit cursor close                             | Error paths are less cleanup-safe than early-stop paths        |      |                                               |

---

### **9. Summary**

The second half of `Collection` is broad and intentionally pragmatic. Standard index helpers mostly delegate through `Db`, Atlas Search helpers shape specialized commands and return either raw results or index-name arrays, stats and maintenance helpers are mostly thin wrappers over `collStats`, admin commands, and `findAndModify`, and the builder bridge gives you fluent querying without automatic model hydration. The most important implementation details to remember are the mutation of unnamed index specs, the first-batch-only behavior of `listIndexes()`, the raw nature of many admin/maintenance methods, the incomplete `explain()` cursor paths, the partial compatibility of legacy bulk modifiers, and the fact that convenience methods such as `upsert()`, `latest()`, and `chunk()` intentionally trade breadth for simplicity.
