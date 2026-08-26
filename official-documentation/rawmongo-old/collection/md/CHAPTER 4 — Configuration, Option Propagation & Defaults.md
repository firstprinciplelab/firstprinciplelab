# **RawMongo — Collection / `src/rawmongo/driver/collection.js` Documentation**

## **CHAPTER 4 — Configuration, Option Propagation & Defaults**

*(Production-Grade, Enterprise-Level Documentation)*

---

`Collection` does not expose one central, validated configuration schema. Instead, each method has its own option-handling strategy. Some methods pass options as true execution metadata, some merge them directly into the BSON command body, some consume only a small named subset and drop the rest, and some treat the options object as an aggregation-stage payload rather than command options. For this module, understanding **where an option goes** is more important than understanding its name.

# **1. The Option Model in `Collection`**

## **1.1 There are five distinct option strategies**

```text
caller options
    │
    ├─ stored only
    │    └─ constructor(db, name, options)
    │
    ├─ execution options
    │    └─ execute(), find(), aggregate(), watch()
    │
    ├─ blind command merge
    │    └─ distinct(), countDocuments(), validate(), mapReduce(), findAndModify(), ...
    │
    ├─ selective consume / drop
    │    └─ insertMany(), updateOne(), deleteOne(), bulkWrite(), stats(), drop()
    │
    └─ stage payload
         └─ listSearchIndexes(), latencyStats()
```

## **1.2 Strategy matrix**

| Strategy                   | Methods                                                                                                                                                                          | What the code does                                                                                                         |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Stored only                | `constructor(db, name, options)`                                                                                                                                                 | Saves `options` on `this.options`, but normal collection methods do not read it                                            |
| Separate execution options | `execute()`, `find()`, `aggregate()`, `watch()` through cursor/change-stream layers                                                                                              | Keeps command body separate from the third-argument execution options bag                                                  |
| Blind command merge        | `distinct()`, `countDocuments()`, `validate()`, `mapReduce()`, `reIndex()`, `findAndModify()`, `findOneAndUpdate()`, `findOneAndDelete()`, several delegated management commands | Spreads option keys directly into the command body                                                                         |
| Selective consume / drop   | `insertOne()`, `insertMany()`, `bulkWrite()`, `updateOne()`, `updateMany()`, `replaceOne()`, `deleteOne()`, `deleteMany()`, `remove()`, `stats()`, `drop()`                      | Reads only specific option keys; all others are ignored or lost                                                            |
| Stage payload              | `listSearchIndexes()`, `latencyStats()`                                                                                                                                          | Uses the options object as the body of `$listSearchIndexes` or `$collStats.latencyStats`, not as aggregate command options |

> **Warning**
> This module does **not** implement one consistent “driver options” layer. The same option name can behave differently depending on the method family.

---

# **2. Precedence, Mutation & Session Rules**

## **2.1 Rules that matter most**

| Rule                                                             | Confirmed behavior                                                                                                                                     |                      |                                                                                                     |   |                        |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------- | --------------------------------------------------------------------------------------------------- | - | ---------------------- |
| Collection-handle options do not cascade                         | `db.collection(name, options)` stores `options`, but regular collection methods do not use `this.options` as operation defaults                        |                      |                                                                                                     |   |                        |
| Cursor options are stored by reference                           | `find()` and `aggregate()` pass the original `options` object into the cursor constructor without cloning                                              |                      |                                                                                                     |   |                        |
| Cursor chain methods mutate the same options object              | Methods like `batchSize()`, `comment()`, `hint()`, `readConcern()`, `readPref()`, and `tailable()` write directly into `this.options`                  |                      |                                                                                                     |   |                        |
| `find()` has two configuration paths                             | Some settings live in `cursor.modifiers`, others live in `cursor.options`                                                                              |                      |                                                                                                     |   |                        |
| In `find()`, initial `options` can override chained modifiers    | `_buildFindCommand()` spreads `...this.modifiers` first and `...commandOptions` second                                                                 |                      |                                                                                                     |   |                        |
| Session injection only happens through the execution-options bag | `MongoClient.executeCommand(db, command, options)` injects `lsid` and transaction metadata only when `options.session` is passed as the third argument |                      |                                                                                                     |   |                        |
| Blind-spread methods do not validate keys                        | Extra option keys can overwrite previously assembled command fields                                                                                    |                      |                                                                                                     |   |                        |
| `??` and `                                                       |                                                                                                                                                        | ` defaults are mixed | `ordered` uses `??`, while values like `scale`, some `batchSize` defaults, and `fullDocument` use ` |   | `-style fallback logic |

## **2.2 Mutable options example**

```js
const opts = {};

const cursor = db
  .collection("users")
  .find({ active: true }, opts)
  .batchSize(200)
  .comment("audit:users:active");

console.log(opts);
// { batchSize: 200, comment: "audit:users:active" }
```

That mutation happens because the cursor stores `options` by reference and the cursor modifier methods write back into that object.

## **2.3 Session rule: the most important operational caveat**

`Collection` only preserves clean session handling when the method ultimately passes `options` as the third argument to `MongoClient.executeCommand()`.

That is true for:

* `execute(command, options)`
* cursor-backed read paths such as `find()`, `findOne()`, `aggregate()`, and collection-scoped `watch()`

That is **not** uniformly true for many direct helpers, because they either:

* merge `options` into the command body, or
* ignore user options entirely, or
* consume only a few specific keys

> **Warning**
> Passing `{ session }` into a method that blind-spreads `options` into the command body does **not** trigger logical-session injection at the `MongoClient` layer.

## **2.4 The escape hatch: `execute()`**

When exact option routing matters, `execute()` is the collection-level escape hatch.

```js
const session = client.startSession();

const count = await db.collection("users").execute(
  { count: "users", query: { active: true } },
  { session }
);
```

This path keeps the command document and the execution-options bag separate.

---

# **3. Stored Handle Options vs Per-Operation Options**

## **3.1 Collection constructor options**

### **Signature**

```js
const users = db.collection("users", options);
```

### **Observed behavior**

| Aspect                                                          | Behavior                      |
| --------------------------------------------------------------- | ----------------------------- |
| Storage                                                         | Saved as `collection.options` |
| Cloning                                                         | No clone is made              |
| Automatic defaults for later methods                            | None                          |
| Used by `find()`, `insertOne()`, `updateOne()`, `table()`, etc. | No                            |

> **Note**
> Mutating the original object after `db.collection(name, options)` changes `collection.options`, but regular methods still do not consume it automatically.

## **3.2 Builder bridge does not inherit collection handle options**

`table()` and `query()` do not read `collection.options`. They simply return:

```js
new QueryBuilder(this)
```

So collection-handle options do not become builder defaults.

---

# **4. Read Options Deep Dive**

# **4.1 `find()` and `findOne()`**

`find(filter, options)` returns a `FindCursor`. `findOne(filter, options)` creates a `FindCursor`, applies `.limit(1)`, reads one document, and closes the cursor.

## **Supported `find()` option surfaces**

### **Modifier-backed fields**

These are set by dedicated cursor methods and live in `cursor.modifiers`.

| Option / field | How to set it                                                  | Default | Emitted as     | Notes                                                            |
| -------------- | -------------------------------------------------------------- | ------- | -------------- | ---------------------------------------------------------------- |
| `limit`        | `.limit(n)` or initial `options.limit`                         | absent  | `limit`        | Initial `options.limit` overrides `.limit()` if both are present |
| `sort`         | `.sort(spec)` or initial `options.sort`                        | absent  | `sort`         | Same override rule                                               |
| `skip`         | `.skip(n)` or initial `options.skip`                           | absent  | `skip`         | Same override rule                                               |
| `projection`   | `.project(spec)` or initial `options.projection`               | absent  | `projection`   | Same override rule                                               |
| `allowDiskUse` | `.allowDiskUse(bool)` or initial `options.allowDiskUse`        | absent  | `allowDiskUse` | Same override rule                                               |
| `min`          | `.min(bounds)` or initial `options.min`                        | absent  | `min`          | Same override rule                                               |
| `max`          | `.max(bounds)` or initial `options.max`                        | absent  | `max`          | Same override rule                                               |
| `returnKey`    | `.returnKey(bool = true)` or initial `options.returnKey`       | absent  | `returnKey`    | Same override rule                                               |
| `showRecordId` | `.showRecordId(bool = true)` or initial `options.showRecordId` | absent  | `showRecordId` | Same override rule                                               |

### **Option-backed fields**

These live in `cursor.options`.

| Option            | How to set it                                                  | Default                                                | Where it goes                             | Notes                                                      |   |                                            |
| ----------------- | -------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------- | ---------------------------------------------------------- | - | ------------------------------------------ |
| `batchSize`       | initial `options.batchSize` or `.batchSize(n)`                 | absent on initial `find`; `getMore` fallback is `1000` | command body and later `getMore` requests | `getMore` uses `this.options.batchSize                     |   | 1000`, so falsy values fall back to `1000` |
| `maxTimeMS`       | initial `options.maxTimeMS` or `.maxTimeMS(ms)`                | absent                                                 | command body                              | No local validation                                        |   |                                            |
| `comment`         | initial `options.comment` or `.comment(text)`                  | absent                                                 | command body                              | No local validation                                        |   |                                            |
| `collation`       | initial `options.collation` or `.collation(spec)`              | absent                                                 | command body                              | No local validation                                        |   |                                            |
| `hint`            | initial `options.hint` or `.hint(spec)`                        | absent                                                 | command body                              | No local validation                                        |   |                                            |
| `readConcern`     | initial `options.readConcern` or `.readConcern(levelOrObject)` | absent                                                 | command body                              | String form is wrapped as `{ level }` by the cursor helper |   |                                            |
| `readPreference`  | initial `options.readPreference` or `.readPref(mode, tags)`    | absent                                                 | command body                              | Cursor helper writes `{ mode, tags }`                      |   |                                            |
| `tailable`        | initial `options.tailable` or `.tailable(...)`                 | absent                                                 | command body                              | `.tailable()` forces `tailable = true`                     |   |                                            |
| `awaitData`       | initial `options.awaitData` or `.tailable(true)`               | absent                                                 | command body                              | `.tailable()` enables it by default                        |   |                                            |
| `session`         | initial `options.session` only                                 | absent                                                 | execution-options bag, not command body   | Explicitly stripped from the built command                 |   |                                            |
| `noCursorTimeout` | initial `options.noCursorTimeout` only                         | absent                                                 | command body                              | No dedicated helper method                                 |   |                                            |

## **Important precedence rule in `find()`**

The emitted command is assembled like this:

```js
{
  find: collName,
  filter: this.filter,
  ...this.modifiers,
  ...commandOptions
}
```

That means **initial `options` win over chained modifier methods** for overlapping keys.

### **Example**

```js
const cursor = db
  .collection("users")
  .find({}, { limit: 50 })
  .limit(1);

const docs = await cursor.toArray();
// the emitted command uses limit: 50, not limit: 1
```

> **Warning**
> This is unusual if you expect chain methods to always win.

## **`findOne()` option caveat**

`findOne()` always calls `.limit(1)`, but because `options` are still spread after modifiers, an initial `options.limit` can override the emitted command limit. The method still returns only one document because it reads a single result and then closes the cursor.

---

# **4.2 `aggregate()`**

`aggregate(pipeline, options)` returns an `AggregationCursor`.

## **Supported aggregation options**

| Option            | How to set it                                                  | Default                                                    | Where it goes                                                                | Notes                                                                                                    |   |       |
| ----------------- | -------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | - | ----- |
| `batchSize`       | initial `options.batchSize` or `.batchSize(n)`                 | internally generated `cursor.batchSize` defaults to `1000` | `cursor.batchSize`, and also top-level `batchSize` when present in `options` | The generated cursor doc uses `cmdOptions.batchSize                                                      |   | 1000` |
| `allowDiskUse`    | initial `options.allowDiskUse` or `.allowDiskUse(bool)`        | absent                                                     | command body                                                                 | Stored on `cursor.options`                                                                               |   |       |
| `maxTimeMS`       | initial `options.maxTimeMS` or `.maxTimeMS(ms)`                | absent                                                     | command body                                                                 | No local validation                                                                                      |   |       |
| `comment`         | initial `options.comment` or `.comment(text)`                  | absent                                                     | command body                                                                 | No local validation                                                                                      |   |       |
| `collation`       | initial `options.collation` or `.collation(spec)`              | absent                                                     | command body                                                                 | No local validation                                                                                      |   |       |
| `hint`            | initial `options.hint` or `.hint(spec)`                        | absent                                                     | command body                                                                 | No local validation                                                                                      |   |       |
| `readConcern`     | initial `options.readConcern` or `.readConcern(levelOrObject)` | absent                                                     | command body                                                                 | String helper form wraps to `{ level }`                                                                  |   |       |
| `readPreference`  | initial `options.readPreference` or `.readPref(mode, tags)`    | absent                                                     | command body                                                                 | Cursor helper writes `{ mode, tags }`                                                                    |   |       |
| `session`         | initial `options.session` only                                 | absent                                                     | execution-options bag                                                        | Explicitly stripped from the built command                                                               |   |       |
| `noCursorTimeout` | initial `options.noCursorTimeout` only                         | absent                                                     | removed from the built command                                               | No direct handling is visible in `Collection`, `AggregationCursor`, or `MongoClient` beyond that removal |   |       |

## **Two important aggregation quirks**

### **1. The cursor document is prebuilt, but `options.cursor` can overwrite it**

The command builder starts with:

```js
cursor: { batchSize: cmdOptions.batchSize || 1000 }
```

and then spreads `...cmdOptions` afterward. If the caller passes `options.cursor`, that object overwrites the internally generated cursor document.

### **2. `batchSize` can appear twice**

When `options.batchSize` is present, the implementation emits:

* `cursor.batchSize`
* top-level `batchSize`

That is the exact code path.

> **Note**
> This chapter documents emitted shapes, not server-side validation or normalization.

---

# **4.3 `watch()`**

`watch(pipeline = [], options = {})` returns a `ChangeStream` that, at collection scope, ultimately uses `collection.aggregate(finalPipeline, this.options)`.

## **Collection-scoped watch options**

| Option                                  | Default     | Actual behavior                                                                     |   |            |
| --------------------------------------- | ----------- | ----------------------------------------------------------------------------------- | - | ---------- |
| `fullDocument`                          | `"default"` | Used in the initial `$changeStream` stage as `fullDocument: options.fullDocument    |   | "default"` |
| `resumeAfter`                           | none        | Stored into `changeStream.resumeToken`, then written to `$changeStream.resumeAfter` |   |            |
| `startAfter`                            | none        | Also stored into `resumeToken`, then still written to `$changeStream.resumeAfter`   |   |            |
| `session` and aggregation-style options | none        | Inherit collection `aggregate()` option-routing behavior                            |   |            |
| event-listener timing                   | none        | Adding the first `"change"` listener auto-starts the stream if no cursor exists yet |   |            |

## **The `startAfter` quirk**

The constructor stores:

```js
this.resumeToken = options.resumeAfter || options.startAfter || null;
```

Later, `_initCursor()` always writes:

```js
finalPipeline[0].$changeStream.resumeAfter = this.resumeToken;
```

So a supplied `startAfter` token is **rewritten into `resumeAfter`** in the emitted pipeline.

> **Warning**
> If both `resumeAfter` and `startAfter` are provided, `resumeAfter` wins because of `options.resumeAfter || options.startAfter || null`.

---

# **4.4 Direct read commands**

These methods do not use cursor execution options. They build a command object directly.

| Method                            | Option behavior                                                                                                | Default behavior                                              |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `distinct(key, filter, options)`  | `{ distinct, key, query: filter, ...options }`                                                                 | Unknown keys are blindly merged into the command body         |
| `countDocuments(filter, options)` | `{ count, query: filter, ...options }`                                                                         | Unknown keys are blindly merged into the command body         |
| `estimatedDocumentCount(options)` | forwards to `countDocuments({}, options)`                                                                      | Comment says metadata; runtime path is still `countDocuments` |
| `count(filter, options)`          | empty filter calls `estimatedDocumentCount(options)`; non-empty filter calls `countDocuments(filter, options)` | No separate estimator implementation is visible               |

> **Warning**
> Because the spread happens last, an `options.query` value overrides the `filter` argument in `countDocuments()` and `distinct()`.

---

# **5. Write & Atomic Operation Options**

# **5.1 Insert helpers**

## **`insertOne()` and `insertMany()`**

| Method                      | Consumed options                               | Defaults               | What is ignored         |
| --------------------------- | ---------------------------------------------- | ---------------------- | ----------------------- |
| `insertOne(doc, options)`   | whatever `insertMany([doc], options)` consumes | same as `insertMany()` | same as `insertMany()`  |
| `insertMany(docs, options)` | `ordered` only                                 | `ordered ?? true`      | every other user option |

## **Confirmed insert behavior**

* Missing `_id` values are assigned in place on the original document objects.
* The command is built as:

```js
{ insert: this.collectionName, ordered: options.ordered ?? true }
```

* The actual documents are sent separately through `execute(cmd, { documents, identifier: "documents" })`.
* User options other than `ordered` are **not** merged into that execution-options bag.

> **Warning**
> `insertMany()` does **not** forward `session`, `comment`, `writeConcern`, or any other extra option from the caller. Only `ordered` is locally consumed.

### **Recommended insert pattern**

```js
await db.collection("users").insertMany(batch, {
  ordered: false
});
```

Use this when you explicitly want the insert command to carry `ordered: false`.

---

# **5.2 `bulkWrite()`**

`bulkWrite(operations, options = {})` is a sequential JavaScript loop over the collection helpers, not a single wire-level bulk command.

## **Top-level bulk options**

| Option    | Default | Actual role                                               |
| --------- | ------- | --------------------------------------------------------- |
| `ordered` | `true`  | Controls whether the loop stops on the first thrown error |

All other top-level bulk options are ignored by this implementation.

## **Per-operation option forwarding**

| Operation shape            | Forwarding behavior                                                                    |
| -------------------------- | -------------------------------------------------------------------------------------- |
| `insertOne`                | only `document` is used; no per-op options are forwarded                               |
| `updateOne` / `updateMany` | `filter`, `update`, and remaining fields are passed to the corresponding update helper |
| `replaceOne`               | `filter`, `replacement`, and remaining fields are passed to `replaceOne()`             |
| `deleteOne` / `deleteMany` | `filter` and remaining fields are passed to the corresponding delete helper            |

## **Important `ordered` distinction**

There are **two** order concepts here:

1. **Top-level `bulkWrite(..., { ordered })`**
   Controls whether the JavaScript loop stops on thrown errors.

2. **Per-operation `ordered` passed down into helpers**
   Affects the individual update/delete command shape where that helper supports it.

These are not the same thing.

> **Warning**
> `bulkWrite()` initializes `upsertedCount`, but this implementation never increments it. `upsertedIds` may be populated while `upsertedCount` remains `0`.

---

# **5.3 Update and delete helpers**

## **Update helpers**

| Method                                     | Consumed options    | Defaults | Ignored options |                           |                 |
| ------------------------------------------ | ------------------- | -------- | --------------- | ------------------------- | --------------- |
| `updateOne(filter, update, options)`       | `upsert`, `ordered` | `upsert  |                 | false`, `ordered ?? true` | everything else |
| `updateMany(filter, update, options)`      | `upsert`, `ordered` | same     | everything else |                           |                 |
| `replaceOne(filter, replacement, options)` | `upsert`, `ordered` | same     | everything else |                           |                 |

Internally, wrappers inject `multi: false` or `multi: true` before calling `_update()`.

### **Shared update command**

```js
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

## **Delete helpers**

| Method                        | Consumed options     | Defaults                                   | Ignored options |
| ----------------------------- | -------------------- | ------------------------------------------ | --------------- |
| `deleteOne(filter, options)`  | `ordered`            | `ordered ?? true`                          | everything else |
| `deleteMany(filter, options)` | `ordered`            | `ordered ?? true`                          | everything else |
| `remove(filter, options)`     | `justOne`, `ordered` | `justOne` falsy => many; `ordered ?? true` | everything else |

### **Shared delete command**

```js
{
  delete: this.collectionName,
  deletes: [{ q: filter, limit }],
  ordered: options.ordered ?? true
}
```

> **Warning**
> Options recorded by legacy bulk helpers such as `hint`, `collation`, and `arrayFilters` do **not** flow through `_update()` or `_delete()` in this implementation.

---

# **5.4 Atomic `findAndModify`-style helpers**

## **`findOneAndUpdate()` / `findOneAndReplace()`**

| Option                  | Default                                            | Effect                                                                  |
| ----------------------- | -------------------------------------------------- | ----------------------------------------------------------------------- |
| `returnDocument`        | anything other than `"after"` => before-image mode | maps to `new: returnDocument === "after"`                               |
| `projection`            | absent                                             | mapped to `fields`                                                      |
| `sort`                  | absent                                             | copied to `sort`                                                        |
| `upsert`                | falsy                                              | coerced with `!!upsert`                                                 |
| `includeResultMetadata` | falsy                                              | when truthy, returns the full raw command result instead of `res.value` |
| all other keys          | none                                               | added into the command with `Object.assign(cmd, otherOptions)`          |

### **Blind-override behavior**

Because `Object.assign()` runs after the core fields are set, extra keys can overwrite those fields.

```js
await users.findOneAndUpdate(
  { email: "a@example.com" },
  { $set: { active: true } },
  {
    returnDocument: "after",
    new: false
  }
);
```

In that example, `new: false` wins because it is assigned last.

## **`findOneAndDelete()`**

| Option                  | Default | Effect                                         |
| ----------------------- | ------- | ---------------------------------------------- |
| `projection`            | absent  | mapped to `fields`                             |
| `sort`                  | absent  | copied to `sort`                               |
| `includeResultMetadata` | falsy   | when truthy, returns the raw result            |
| all other keys          | none    | merged into the command body after core fields |

The same write-last override rule applies here.

> **Warning**
> These methods call `client.executeCommand(this.dbName, cmd)` without a third execution-options bag. If you pass `session` here, it becomes a command field, not a logical-session injection trigger.

### **Recommended atomic-update pattern**

```js
const doc = await db.collection("users").findOneAndUpdate(
  { email: "ada@example.com" },
  { $set: { role: "admin" } },
  {
    returnDocument: "after",
    projection: { email: 1, role: 1 }
  }
);
```

### **Raw-metadata variant**

```js
const result = await db.collection("users").findOneAndDelete(
  { email: "old@example.com" },
  { includeResultMetadata: true }
);
```

---

# **5.5 Convenience helper option forwarding**

| Helper                              | Option behavior                                                   |
| ----------------------------------- | ----------------------------------------------------------------- |
| `findById(id, options)`             | passes `options` into `findOne()`                                 |
| `findBy(field, value, options)`     | passes `options` into `findOne()`                                 |
| `findAllBy(field, value, options)`  | passes `options` into `find()`                                    |
| `findByEmail(email, options)`       | passes `options` into `findOne()`                                 |
| `findByUsername(username, options)` | passes `options` into `findOne()`                                 |
| `upsert(filter, update, options)`   | wraps your update as `{ $set: update }` and forces `upsert: true` |
| `exists(filter)`                    | internally calls `countDocuments(filter, { limit: 1 })`           |

> **Note**
> `upsert()` is a `$set` helper, not a generic raw-update passthrough.

---

# **5.6 Legacy bulk option behavior**

## **Builder-level defaults**

| Entry point                   | Default ordered mode |
| ----------------------------- | -------------------- |
| `initializeOrderedBulkOp()`   | `true`               |
| `initializeUnorderedBulkOp()` | `false`              |

## **`LegacyBulkFind` modifiers**

| Modifier         | Stored on the queued op | Actually consumed later?                            |
| ---------------- | ----------------------- | --------------------------------------------------- |
| `upsert()`       | Yes                     | Yes, through the update helper path                 |
| `hint()`         | Yes                     | No visible consumption in `_update()` / `_delete()` |
| `collation()`    | Yes                     | No visible consumption in `_update()` / `_delete()` |
| `arrayFilters()` | Yes                     | No visible consumption in `_update()` / `_delete()` |

## **`LegacyBulkBuilder.execute(options)`**

`execute(options)` calls:

```js
this.collection.bulkWrite(this.operations, {
  ordered: this.ordered,
  ...options
})
```

So `options.ordered` overrides the builder’s default if you supply it.

> **Warning**
> The legacy bulk API advertises more option surface than the underlying collection write helpers actually consume.

---

# **6. Index, Search, Stats & Admin Options**

# **6.1 Standard index helpers**

## **`createIndex(keys, options = {})`**

This is a spec-builder wrapper over `Db.createIndex()`, which itself delegates to `createIndexes()` with:

```js
[{ key: keys, ...options }]
```

So for `createIndex()`, the `options` object becomes part of the **single index spec**, not the top-level command.

## **`createIndexes(indexSpecs, options = {})`**

Here the model changes:

* `indexSpecs` remain the array of individual specs
* `options` become **top-level command fields**

### **Important behavior**

If a spec has no `name`, `Db.createIndexes()` generates one and mutates the original spec object in place.

## **Index option summary**

| Method                               | Option routing                                                           | Notes                                            |
| ------------------------------------ | ------------------------------------------------------------------------ | ------------------------------------------------ |
| `createIndex(keys, options)`         | `options` become fields on the single spec object                        | spec-level configuration path                    |
| `createIndexes(indexSpecs, options)` | `options` become top-level `createIndexes` command fields                | unnamed specs are mutated with generated `name`  |
| `dropIndex(indexName, options)`      | `options` are merged into the `dropIndexes` command                      | delegated to `Db`                                |
| `dropIndexes(options)`               | `options` are merged into a `dropIndexes` command that uses `index: "*"` | delegated to `Db`                                |
| `listIndexes(options)`               | `options` are merged into the `listIndexes` command                      | returns only `cursor.firstBatch`                 |
| `indexInformation(options)`          | same as `listIndexes(options)`                                           | then transforms the result into a simplified map |

> **Warning**
> Because `Db` uses `{ createIndexes, indexes, ...options }` and similar shapes, top-level option keys can overwrite assembled command fields if you deliberately pass conflicting names.

---

# **6.2 Atlas Search helpers**

| Method                                | Option behavior                                                                     |
| ------------------------------------- | ----------------------------------------------------------------------------------- |
| `createSearchIndex(description)`      | no options object; wraps `createSearchIndexes([description])`                       |
| `createSearchIndexes(descriptions)`   | descriptions are used directly as `indexes`                                         |
| `dropSearchIndex(name)`               | no options object                                                                   |
| `updateSearchIndex(name, definition)` | no options object                                                                   |
| `listSearchIndexes(options)`          | `options` become the payload of `$listSearchIndexes`, not aggregate command options |

## **`listSearchIndexes()` caveat**

```js
return this.aggregate([{ $listSearchIndexes: options }]).toArray();
```

This means:

* `options` are **stage payload**
* you cannot pass aggregate execution options such as `session` or `batchSize` through this method

---

# **6.3 Stats, validation, maintenance & admin helpers**

## **Option routing summary**

| Method                                          | Option handling                                                                       | Default / caveat                     |   |                      |
| ----------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------ | - | -------------------- |
| `stats(options)`                                | only uses `options.scale`                                                             | `scale: options.scale                |   | 1`, so `0`becomes`1` |
| `isCapped(options)`                             | passes `options` to `stats(options)`                                                  | inherits the same scale behavior     |   |                      |
| `validate(options)`                             | `{ validate: collName, ...options }`                                                  | blind command merge                  |   |                      |
| `mapReduce(map, reduce, options)`               | `{ mapReduce: collName, map: map.toString(), reduce: reduce.toString(), ...options }` | blind command merge                  |   |                      |
| `reIndex(options)`                              | `{ reIndex: collName, ...options }`                                                   | blind command merge                  |   |                      |
| `rename(newName, options)`                      | delegated to `Db.renameCollection()`                                                  | `dropTarget` default is `false`      |   |                      |
| `renameCollection(newName, dropTarget = false)` | positional wrapper over `rename(newName, { dropTarget })`                             | stable convenience alias             |   |                      |
| `drop(options)`                                 | accepts `options` but delegated `Db.dropCollection()` ignores them                    | options have no effect here          |   |                      |
| `configureQueryAnalyzer(options)`               | `{ configureQueryAnalyzer: fullNamespace, ...options }`                               | blind command merge                  |   |                      |
| `latencyStats(options)`                         | `[{ $collStats: { latencyStats: options } }]`                                         | stage payload, not aggregate options |   |                      |
| `analyzeShardKey(key)`                          | no options object                                                                     | key only                             |   |                      |
| `getShardVersion()`                             | no options object                                                                     | no command-body options              |   |                      |

> **Warning**
> `drop(options)` looks configurable, but the current `Db.dropCollection(name)` implementation ignores the second argument.

## **`rename()` and `dropTarget`**

`rename()` delegates to `Db.renameCollection()`, which builds:

```js
{
  renameCollection: `${db}.${from}`,
  to: `${db}.${to}`,
  dropTarget: options.dropTarget || false,
  ...options
}
```

So `dropTarget` defaults to `false`, and later spread keys can overwrite earlier ones.

### **Recommended rename pattern**

```js
await db.collection("users").rename("users_archive", {
  dropTarget: false
});
```

---

# **6.4 `explain()` option behavior**

`explain(verbosity = "queryPlanner")` returns a helper object, not a cursor.

| Helper                                   | Option handling                                                                       | Status                                                                                                    |
| ---------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `explain().find(filter, options)`        | creates a `FindCursor` with `options`, then calls `cursor.explain(verbosity)`         | ⚠️ Needs verification because no cursor `explain()` implementation is visible in the provided cursor file |
| `explain().aggregate(pipeline, options)` | creates an `AggregationCursor` with `options`, then calls `cursor.explain(verbosity)` | ⚠️ Needs verification for the same reason                                                                 |
| `explain().count(filter, options)`       | builds `{ explain: { count, query, ...options }, verbosity }`                         | ✅ Confirmed                                                                                               |

---

# **7. Recommended Option Presets**

`Collection` does not have preset objects built into the codebase, but some operation-level combinations are clearly aligned with how this implementation behaves.

## **7.1 Preset table**

| Preset                      | Use when                                                            | Suggested pattern                                                               |
| --------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Local/dev inspection        | You want readable, bounded read commands                            | `find(filter, { batchSize: 50, maxTimeMS: 2000, comment: "dev:..." })`          |
| Low-memory scan             | You want controlled cursor batches                                  | `find({}, { batchSize: 100 }).hint({ _id: 1 })` with async iteration            |
| Large aggregation           | You want explicit aggregation tuning                                | `aggregate(pipeline, { allowDiskUse: true, batchSize: 250, maxTimeMS: 10000 })` |
| High-throughput insert      | You want best-effort batching without stop-on-first-error semantics | `insertMany(batch, { ordered: false })`                                         |
| Atomic after-image          | You want the updated document back                                  | `findOneAndUpdate(filter, update, { returnDocument: "after" })`                 |
| Safe admin rename           | You want explicit collision behavior                                | `rename(newName, { dropTarget: false })`                                        |
| Session-aware exact command | You need clean `session` routing                                    | `execute(command, { session })`                                                 |

## **7.2 Examples**

### **Development read preset**

```js
const cursor = db.collection("users").find(
  { active: true },
  {
    batchSize: 50,
    maxTimeMS: 2000,
    comment: "dev:users:active"
  }
);

const docs = await cursor.toArray();
```

### **Session-aware custom command preset**

```js
const session = client.startSession();

const result = await db.collection("users").execute(
  {
    count: "users",
    query: { active: true }
  },
  {
    session
  }
);
```

### **Large aggregation preset**

```js
const cursor = db.collection("users").aggregate(
  [
    { $match: { active: true } },
    { $group: { _id: "$role", total: { $sum: 1 } } }
  ],
  {
    allowDiskUse: true,
    batchSize: 250,
    maxTimeMS: 10000
  }
);

const rows = await cursor.toArray();
```

### **High-throughput insert preset**

```js
await db.collection("users").insertMany(batch, {
  ordered: false
});
```

---

# **8. Misconfigurations to Avoid**

| Expectation                                                                | Actual behavior                                                                                       |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| “Collection constructor options become defaults for later operations.”     | They are only stored on `collection.options`.                                                         |
| “Passing `{ session }` into any helper starts a session-aware command.”    | Only paths that pass `options` as the third argument to `executeCommand()` trigger session injection. |
| “`insertMany()` forwards all write options.”                               | It only consumes `ordered`.                                                                           |
| “`bulkWrite()` is a single server-side bulk command.”                      | It is a sequential loop over helper methods.                                                          |
| “Legacy bulk `hint`, `collation`, and `arrayFilters` are fully supported.” | They are recorded on queued ops but not consumed by `_update()` / `_delete()`.                        |
| “`listSearchIndexes(options)` lets me set aggregate options.”              | Its `options` object becomes the `$listSearchIndexes` stage payload.                                  |
| “`latencyStats(options)` lets me set aggregate options.”                   | Its `options` object becomes the `$collStats.latencyStats` stage payload.                             |
| “`drop(options)` forwards those options.”                                  | The current delegated implementation ignores them.                                                    |
| “`find()` chain modifiers always win over initial options.”                | Initial `options` win for overlapping keys because they are spread later.                             |
| “`startAfter` stays `startAfter` in `watch()`.”                            | It is converted into `resumeAfter` in the emitted `$changeStream` stage.                              |

> **Warning**
> Do not pass untrusted option objects into methods that blind-spread `...options` into the command body. This module does not sanitize those objects for you.

---

# **9. Summary**

`Collection` is configurable, but not through one uniform options schema. The real model is: **each method family has its own option-routing contract**. Cursor-backed reads are the cleanest path because they keep execution metadata separate and preserve session injection. Direct helpers split into two camps: some blindly merge options into the command body, while others consume a short whitelist and silently ignore the rest. Management helpers add a third pattern where “options” sometimes mean top-level command fields and sometimes mean aggregation-stage payloads. When exact behavior matters, the safest rule is simple: use the highest-level helper only when its option handling matches your needs, and drop to `collection.execute()` when you need precise control over the command body versus execution options.

Reply: “Begin Chapter 5” to continue.
