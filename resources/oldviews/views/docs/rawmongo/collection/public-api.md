---
title: Public API Reference
description: CHAPTER 2 — Public API Reference: Construction, Reads, Writes & Atomic Operationstions
section: rawmongo-collection
docPath: rawmongo-collection
category: Public API Reference
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents the confirmed public API surface for `Collection` that covers instance construction, collection identity, cursor-producing reads, materialized reads, core write helpers, and the atomic `findAndModify`-style methods. It also separates stable public methods from important internal machinery that is visible in code but should not be treated as stable API. 

### **1. Public Members Covered in This Chapter**

The following members are implemented directly in `collection.js` and are the scope of this chapter. The table is derived from the exported class body, with `_update` and `_delete` called out explicitly as important internals rather than stable public surface.

| Member                                                 | Kind            | Purpose                                                        | Returns                  | Stable?                    |
| ------------------------------------------------------ | --------------- | -------------------------------------------------------------- | ------------------------ | -------------------------- |
| `constructor(db, name, options = {})`                  | constructor     | Create a collection handle bound to a `Db` and collection name | `Collection` instance    | ✅ Confirmed                |
| `client`                                               | getter          | Expose `db.client`                                             | `MongoClient`            | ✅ Confirmed                |
| `dbName`                                               | getter          | Expose `db.databaseName`                                       | `string`                 | ✅ Confirmed                |
| `execute(command, options = {})`                       | method          | Run a command in this collection’s database context            | raw command result       | ✅ Confirmed                |
| `find(filter = {}, options = {})`                      | method          | Create a `FindCursor`                                          | `FindCursor`             | ✅ Confirmed                |
| `findOne(filter = {}, options = {})`                   | method          | Read one document through a temporary cursor                   | document or `null`       | ✅ Confirmed                |
| `aggregate(pipeline, options = {})`                    | method          | Create an `AggregationCursor`                                  | `AggregationCursor`      | ✅ Confirmed                |
| `distinct(key, filter = {}, options = {})`             | method          | Run `distinct`                                                 | `Array`                  | ✅ Confirmed                |
| `countDocuments(filter = {}, options = {})`            | method          | Run `count` with `query`                                       | `number`                 | ✅ Confirmed                |
| `estimatedDocumentCount(options = {})`                 | method          | Delegate to `countDocuments({}, options)`                      | `number`                 | ✅ Confirmed                |
| `watch(pipeline = [], options = {})`                   | method          | Open a collection-scoped change stream                         | `ChangeStream`           | ✅ Confirmed                |
| `insertOne(doc, options = {})`                         | method          | Insert one document                                            | normalized result object | ✅ Confirmed                |
| `insertMany(docs, options = {})`                       | method          | Insert many documents                                          | normalized result object | ✅ Confirmed                |
| `bulkWrite(operations, options = {})`                  | method          | Sequential bulk adapter over other helpers                     | normalized result object | ✅ Confirmed                |
| `updateOne(filter, update, options = {})`              | method          | Single-document update                                         | normalized result object | ✅ Confirmed                |
| `updateMany(filter, update, options = {})`             | method          | Multi-document update                                          | normalized result object | ✅ Confirmed                |
| `replaceOne(filter, replacement, options = {})`        | method          | Single-document replacement                                    | normalized result object | ✅ Confirmed                |
| `deleteOne(filter, options = {})`                      | method          | Delete one document                                            | normalized result object | ✅ Confirmed                |
| `deleteMany(filter, options = {})`                     | method          | Delete many documents                                          | normalized result object | ✅ Confirmed                |
| `remove(filter, options = {})`                         | method          | Deprecated delete alias                                        | normalized result object | ✅ Confirmed / deprecated   |
| `findOneAndUpdate(filter, update, options = {})`       | method          | Atomic update + return document/metadata                       | document or raw result   | ✅ Confirmed                |
| `findOneAndReplace(filter, replacement, options = {})` | method          | Atomic replacement via `findOneAndUpdate`                      | document or raw result   | ✅ Confirmed                |
| `findOneAndDelete(filter, options = {})`               | method          | Atomic delete + return document/metadata                       | document or raw result   | ✅ Confirmed                |
| `_update(filter, update, options)`                     | internal method | Shared update command builder                                  | normalized result object | Not part of the stable API |
| `_delete(filter, options)`                             | internal method | Shared delete command builder                                  | normalized result object | Not part of the stable API |

---

### **2. Construction, Identity & Command Context**

#### **2.1 Constructor**

##### **Signature**

```js picker
new Collection(db, name, options = {})
```

##### **What it does**

The constructor stores three values on the instance:

* `db`
* `collectionName`
* `options`

It does not connect, validate the collection name, or perform any network work. In normal usage, `Db.collection(name, options)` is the factory, and that method simply returns `new Collection(this, name, options)`. 

##### **Parameters**

| Parameter | Type     | Default | Meaning                  | Notes                                                              |
| --------- | -------- | ------- | ------------------------ | ------------------------------------------------------------------ |
| `db`      | `Db`     | none    | Parent database handle   | Required                                                           |
| `name`    | `string` | none    | Collection name          | Stored as `collectionName`                                         |
| `options` | `object` | `{}`    | Handle-level options bag | Stored, but not automatically applied by most methods in this file |

##### **State changes**

The instance state created here is minimal. This class does not maintain connection state, cache state, or mutable operation history.

#### **2.2 Identity getters**

##### **Signatures**

```js picker
collection.client
collection.dbName
```

##### **Behavior**

`client` returns `this.db.client`.
`dbName` returns `this.db.databaseName`.

These are convenience accessors so the rest of the class can build commands without repeating `this.db...` everywhere.

#### **2.3 Command execution helper**

##### **Signature**

```js picker
await collection.execute(command, options = {})
```

##### **Behavior**

`execute()` is a thin convenience wrapper:

```js picker
return this.db.client.executeCommand(this.db.databaseName, command, options);
```

It exists so collection helpers can issue database-scoped commands without repeating the database name. It does not add collection-name injection, return-shape normalization, or validation on its own. Those behaviors are decided by the calling method.

> **Note**
> `MongoClient.executeCommand()` is the layer that injects `$db`, and when `options.session` is present, it also injects `lsid`, `txnNumber`, `autocommit`, and `startTransaction` fields. That behavior matters later in this chapter when discussing session propagation. 

---

### **3. Cursor-Producing Read API**

#### **3.1 `find(filter = {}, options = {})`**

##### **Signature**

```js picker
collection.find(filter = {}, options = {})
```

##### **Returns**

A `FindCursor` bound to the namespace `${dbName}.${collectionName}`. The cursor is lazy: it does not execute until consumption begins through methods like `next()`, `hasNext()`, `toArray()`, `forEach()`, or async iteration. 

##### **Why it exists**

This is the primary collection read entry point when you want cursor control rather than eager materialization. It lets the caller decide batching, projection, sorting, iteration style, and cleanup timing. 

##### **Relevant cursor capabilities at the collection boundary**

The returned `FindCursor` supports a broad set of chainable modifiers and helpers, including `limit`, `sort`, `skip`, `project`, `allowDiskUse`, `min`, `max`, `returnKey`, `showRecordId`, `tailable`, `batchSize`, `maxTimeMS`, `comment`, `collation`, `hint`, `readConcern`, `readPref`, `count`, `size`, `toArray`, `forEach`, `map`, async iteration, and explicit `close()`. 

##### **Returned-cursor modifier table**

| Modifier / helper            | Kind      | Effect                          | Chainable? |
| ---------------------------- | --------- | ------------------------------- | ---------- |
| `limit(num)`                 | find-only | sets `limit` modifier           | Yes        |
| `sort(spec)`                 | find-only | sets `sort` modifier            | Yes        |
| `skip(num)`                  | find-only | sets `skip` modifier            | Yes        |
| `project(spec)`              | find-only | sets projection                 | Yes        |
| `tailable(awaitData = true)` | find-only | enables tailable cursor         | Yes        |
| `allowDiskUse(bool)`         | find-only | adds `allowDiskUse` modifier    | Yes        |
| `batchSize(n)`               | shared    | sets batch size                 | Yes        |
| `maxTimeMS(ms)`              | shared    | sets max server time            | Yes        |
| `comment(text)`              | shared    | attaches comment                | Yes        |
| `collation(spec)`            | shared    | sets collation                  | Yes        |
| `hint(spec)`                 | shared    | sets hint                       | Yes        |
| `readConcern(level)`         | shared    | sets read concern               | Yes        |
| `readPref(mode, tags)`       | shared    | sets read preference            | Yes        |
| `toArray()`                  | shared    | materializes all results        | No         |
| `forEach(fn)`                | shared    | iterates all results            | No         |
| `close()`                    | shared    | sends `killCursors` when needed | No         |

##### **Lifecycle**

The caller owns the returned cursor. `AbstractCursor.close()` will issue `killCursors` when there is a live cursor id, and `next()` returns `null` when exhausted. 

#### **3.2 `aggregate(pipeline, options = {})`**

##### **Signature**

```js picker
collection.aggregate(pipeline, options = {})
```

##### **Returns**

An `AggregationCursor` bound to the same namespace. Like `find()`, it is lazy and only executes on first consumption. Its command builder emits:

```js picker
{
  aggregate: collName,
  pipeline,
  cursor: { batchSize: cmdOptions.batchSize || 1000 },
  ...cmdOptions
}
```

with `session` and `noCursorTimeout` excluded from the command document itself. 

##### **Relevant cursor capabilities**

`AggregationCursor` exposes `allowDiskUse(bool)`, `clone()`, shared cursor helpers such as `batchSize`, `maxTimeMS`, `comment`, `collation`, async iteration, `toArray()`, and explicit `close()`. 

#### **3.3 `watch(pipeline = [], options = {})`**

##### **Signature**

```js picker
collection.watch(pipeline = [], options = {})
```

##### **Returns**

A collection-scoped `ChangeStream`. At collection scope, `ChangeStream._initCursor()` creates a pipeline beginning with `$changeStream` and then delegates back to `this.parent.aggregate(finalPipeline, this.options)`. That means collection watch is implemented on top of the aggregation path. 

##### **Supported consumption modes**

The returned `ChangeStream` supports both:

* async iteration: `await stream.next()` or `for await (const change of stream)`
* evented use: `stream.on("change", handler)`

It updates `resumeToken` when a change with `_id` is received, and `close()` emits `close`. 

##### **Observed `watch()` options**

| Option         | Type     | Default     | Meaning                            | Notes                             |
| -------------- | -------- | ----------- | ---------------------------------- | --------------------------------- |
| `fullDocument` | `string` | `"default"` | `$changeStream.fullDocument` value | Applied inside `_initCursor()`    |
| `resumeAfter`  | any      | none        | seed `resumeToken`                 | Used before first cursor creation |
| `startAfter`   | any      | none        | alternate resume seed              | Used before first cursor creation |

##### **Events emitted by the returned `ChangeStream`**

| Event    | Payload         | When it fires                          | Notes                                              |
| -------- | --------------- | -------------------------------------- | -------------------------------------------------- |
| `change` | change document | during `_streamEvents()` loop          | only after a `"change"` listener causes auto-start |
| `error`  | `Error`         | streaming loop throws while still open | emitted only if not already closed                 |
| `close`  | none            | `close()` is called                    | emitted after underlying cursor close attempt      |

> **Warning**
> `Collection` itself does not emit these events. They belong to the `ChangeStream` returned by `watch()`. 

##### **Example**

```js picker
const stream = users.watch(
  [{ $match: { operationType: "insert" } }],
  { fullDocument: "updateLookup" }
);

stream.on("change", (change) => {
  console.log("inserted:", change.fullDocument);
});

// later
await stream.close();
```

---

### **4. Materialized Reads & Count Helpers**

#### **4.1 `findOne(filter = {}, options = {})`**

##### **Signature**

```js picker
await collection.findOne(filter = {}, options = {})
```

##### **Behavior**

`findOne()` creates a temporary cursor via `find(filter, options).limit(1)`, reads one value with `next()`, closes the cursor, and returns the result. When the cursor is exhausted, `next()` returns `null`, so `findOne()` also returns `null` in that case. 

##### **Cleanup behavior**

On the normal success path, the temporary cursor is closed before the method returns. The implementation does not use `try/finally`, so cleanup on a thrown `next()` error is not guaranteed by this code.

#### **4.2 `distinct(key, filter = {}, options = {})`**

##### **Signature**

```js picker
await collection.distinct(key, filter = {}, options = {})
```

##### **Behavior**

Builds a `distinct` command with:

```js picker
{
  distinct: this.collectionName,
  key,
  query: filter,
  ...options
}
```

and returns `res.values || []`. It does not normalize errors beyond whatever `execute()` / lower layers do.

#### **4.3 `countDocuments(filter = {}, options = {})`**

##### **Signature**

```js picker
await collection.countDocuments(filter = {}, options = {})
```

##### **Behavior**

Builds a `count` command with `query: filter` and returns `res.n`. This is a direct command wrapper, not a cursor count helper.

#### **4.4 `estimatedDocumentCount(options = {})`**

##### **Signature**

```js picker
await collection.estimatedDocumentCount(options = {})
```

##### **Behavior**

Despite the in-code comment saying it uses collection metadata, the implementation simply returns:

```js picker
this.countDocuments({}, options)
```

That means the runtime behavior is an empty-filter `countDocuments()` call, not a separate metadata estimator.

> **Warning**
> Document the runtime truth here, not the comment: `estimatedDocumentCount()` delegates to `countDocuments({}, options)`.

##### **Example**

```js picker
const one = await users.findOne({ email: "ada@example.com" });
const emails = await users.distinct("email", { active: true });
const total = await users.countDocuments({ role: "admin" });
const approx = await users.estimatedDocumentCount();
```

---

### **5. Insert API & Sequential Bulk Operations**

#### **5.1 Insert member reference**

These insert helpers exist to normalize missing `_id` values and return compact result objects rather than raw MongoDB command replies. `insertOne()` is a wrapper over `insertMany([doc], options)`. `bulkWrite()` is a JavaScript loop over the individual helpers, not a single bulk wire command.

| Member       | Signature                             | Returns                                                                                                 | Key behavior                              |
| ------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `insertOne`  | `insertOne(doc, options = {})`        | `{ acknowledged, insertedId }`                                                                          | delegates to `insertMany([doc], options)` |
| `insertMany` | `insertMany(docs, options = {})`      | `{ acknowledged, insertedCount, insertedIds }`                                                          | assigns `_id` when missing                |
| `bulkWrite`  | `bulkWrite(operations, options = {})` | `{ insertedCount, matchedCount, modifiedCount, deletedCount, upsertedCount, upsertedIds, insertedIds }` | sequential dispatcher over helper methods |

#### **5.2 `insertOne(doc, options = {})`**

##### **Behavior**

`insertOne()` calls `insertMany([doc], options)` and returns:

```js picker
{
  acknowledged: res.acknowledged,
  insertedId: res.insertedIds[0]
}
```

It does not return `insertedCount`.

#### **5.3 `insertMany(docs, options = {})`**

##### **Behavior**

For each input document, if `_id` is `undefined` or `null`, the method assigns a new `ObjectId()` directly onto the original object. It then builds an `insert` command with `ordered: options.ordered ?? true`, executes it via `this.execute(cmd, { documents: preparedDocs, identifier: "documents" })`, throws `new Error(res.errmsg)` when `res.ok === 0`, and returns a normalized shape keyed by input index.

##### **Observed options**

| Option    | Type      | Default | Meaning                               | Notes                                          |
| --------- | --------- | ------- | ------------------------------------- | ---------------------------------------------- |
| `ordered` | `boolean` | `true`  | order behavior for the insert command | only explicitly consumed option in this method |

##### **Side effects**

The input document objects may be mutated because `_id` is assigned in place. The `Collection` instance itself is not mutated.

##### **Errors**

This method explicitly throws `Error(res.errmsg)` when the server reply has `ok === 0`.

##### **Normalized return shape**

```js picker
{
  acknowledged: true,
  insertedCount: res.n,
  insertedIds: {
    0: <_id of first doc>,
    1: <_id of second doc>,
    ...
  }
}
```

#### **5.4 `bulkWrite(operations, options = {})`**

##### **Behavior**

`bulkWrite()` initializes an accumulator object, reads `const ordered = options.ordered ?? true`, then iterates `operations` sequentially in JavaScript. Each supported operation dispatches to the collection helper for that operation:

* `insertOne`
* `updateOne`
* `updateMany`
* `deleteOne`
* `deleteMany`
* `replaceOne`

If an operation throws and `ordered` is `true`, the error is rethrown immediately. If `ordered` is `false`, the error is swallowed and processing continues.

##### **Observed options**

| Option    | Type      | Default | Meaning                         | Notes                                    |
| --------- | --------- | ------- | ------------------------------- | ---------------------------------------- |
| `ordered` | `boolean` | `true`  | stop on first error or continue | only top-level bulk option consumed here |

##### **Important confirmed behavior**

* This is **not** one server-side bulk command. It is a sequential adapter implemented as a loop.
* `insertedIds` and `upsertedIds` are keyed by operation index, not by document `_id`.
* `upsertedCount` is initialized, but this implementation never increments it, so it remains `0` even when `upsertedIds` is populated.
* The `insertOne` branch forwards only `op.insertOne.document` and does not pass any additional per-op options.

> **Warning**
> Treat `bulkWrite()` here as a convenience compatibility layer, not as a driver-equivalent bulk execution primitive.

##### **Example**

```js picker
const result = await users.bulkWrite(
  [
    { insertOne: { document: { email: "a@example.com" } } },
    { updateOne: { filter: { email: "b@example.com" }, update: { $set: { active: true } }, upsert: true } },
    { deleteMany: { filter: { banned: true } } }
  ],
  { ordered: false }
);

console.log(result);
```

---

### **6. Update & Delete API**

#### **6.1 Update member reference**

The three public update helpers are thin wrappers over `_update(filter, update, options)` with different `multi` values. No separate replacement validation layer exists here; `replaceOne()` is just another `_update()` call with `multi: false`.

| Member       | Signature                                       | Returns                  | Underlying path                  |
| ------------ | ----------------------------------------------- | ------------------------ | -------------------------------- |
| `updateOne`  | `updateOne(filter, update, options = {})`       | normalized result object | `_update(..., { multi: false })` |
| `updateMany` | `updateMany(filter, update, options = {})`      | normalized result object | `_update(..., { multi: true })`  |
| `replaceOne` | `replaceOne(filter, replacement, options = {})` | normalized result object | `_update(..., { multi: false })` |

#### **6.2 Shared update behavior**

##### **Internal command shape**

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

##### **Normalized return shape**

```js picker
{
  acknowledged: true,
  modifiedCount: res.nModified,
  upsertedId: res.upserted?.[0]?._id ?? null,
  upsertedCount: res.upserted ? res.upserted.length : 0,
  matchedCount: res.n
}
```

Both are confirmed directly in `_update()`.

##### **Observed options**

| Option    | Type      | Default  | Meaning                | Notes                                         |
| --------- | --------- | -------- | ---------------------- | --------------------------------------------- |
| `upsert`  | `boolean` | `false`  | request upsert         | consumed by `_update()`                       |
| `ordered` | `boolean` | `true`   | ordered update command | consumed by `_update()`                       |
| `multi`   | `boolean` | internal | one vs many            | set by wrapper, not usually passed by callers |

##### **Errors**

`_update()` does **not** explicitly check `res.ok`. It assumes an update-style result object and returns normalized counts from `res`. This differs from `insertMany()` and `findOneAndUpdate()`, which do explicit `ok` checks.

#### **6.3 Delete member reference**

The public delete helpers are thin wrappers over `_delete(filter, options)` with different `limit` values. `remove()` is the deprecated alias and maps `options.justOne` into the same internal delete path.

| Member       | Signature                          | Returns                          | Underlying path                                    |
| ------------ | ---------------------------------- | -------------------------------- | -------------------------------------------------- |
| `deleteOne`  | `deleteOne(filter, options = {})`  | `{ acknowledged, deletedCount }` | `_delete(..., { limit: 1 })`                       |
| `deleteMany` | `deleteMany(filter, options = {})` | `{ acknowledged, deletedCount }` | `_delete(..., { limit: 0 })`                       |
| `remove`     | `remove(filter, options = {})`     | `{ acknowledged, deletedCount }` | `_delete(..., { limit: options.justOne ? 1 : 0 })` |

##### **Observed `remove()` options**

| Option    | Type      | Default | Meaning                    | Notes                               |
| --------- | --------- | ------- | -------------------------- | ----------------------------------- |
| `justOne` | `boolean` | falsy   | delete one instead of many | compatibility-only, deprecated path |

##### **Internal delete command shape**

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

##### **Normalized return shape**

```js picker
{
  acknowledged: true,
  deletedCount: res.n
}
```

These behaviors are confirmed in `_delete()`.

##### **Errors**

Like `_update()`, `_delete()` does not explicitly check `res.ok`.

##### **Example**

```js picker
await users.updateOne(
  { email: "ada@example.com" },
  { $set: { role: "admin" } },
  { upsert: true }
);

await users.deleteMany({ disabled: true });

// deprecated alias
await users.remove({ temporary: true }, { justOne: false });
```

---

### **7. Atomic `findAndModify`-Style Helpers**

#### **7.1 Member reference**

These methods exist for single-document atomic read-modify-return and read-delete-return flows. The implementation uses the `findAndModify` command directly. `findOneAndReplace()` is only a delegation layer over `findOneAndUpdate()`.

| Member              | Signature                                              | Returns                | Notes                             |
| ------------------- | ------------------------------------------------------ | ---------------------- | --------------------------------- |
| `findOneAndUpdate`  | `findOneAndUpdate(filter, update, options = {})`       | document or raw result | explicit `ok` check               |
| `findOneAndReplace` | `findOneAndReplace(filter, replacement, options = {})` | document or raw result | delegates to `findOneAndUpdate()` |
| `findOneAndDelete`  | `findOneAndDelete(filter, options = {})`               | document or raw result | no explicit `ok` check            |

#### **7.2 `findOneAndUpdate(filter, update, options = {})`**

##### **Command shape**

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

It is then executed as:

```js picker
this.client.executeCommand(this.dbName, cmd)
```

and the method throws `Error(res.errmsg)` when `!res` or `res.ok === 0`. When `includeResultMetadata` is truthy, it returns the raw command result; otherwise it returns `res.value`.

##### **Observed options**

| Option                  | Type      | Default                                            | Meaning                                 | Notes                                |
| ----------------------- | --------- | -------------------------------------------------- | --------------------------------------- | ------------------------------------ |
| `returnDocument`        | `string`  | anything except `"after"` => before-image behavior | `"after"` sets `new: true`              | maps directly to `findAndModify.new` |
| `projection`            | `object`  | none                                               | fields to return                        | written to `fields`                  |
| `sort`                  | `object`  | none                                               | sort when multiple docs match           | passed through                       |
| `upsert`                | `boolean` | `false`                                            | create document if none matches         | coerced with `!!upsert`              |
| `includeResultMetadata` | `boolean` | falsy                                              | return raw reply instead of `res.value` | local branching only                 |
| `...otherOptions`       | any       | none                                               | merged onto command document            | no filtering beyond destructuring    |

##### **Return modes**

| `includeResultMetadata` | Return value               |
| ----------------------- | -------------------------- |
| falsy                   | `res.value`                |
| truthy                  | raw `findAndModify` result |

#### **7.3 `findOneAndReplace(filter, replacement, options = {})`**

##### **Behavior**

This method is a direct delegate:

```js picker
return this.findOneAndUpdate(filter, replacement, options);
```

It does not introduce separate validation or a separate command builder. Its return modes, option handling, and error behavior are therefore the same as `findOneAndUpdate()`.

#### **7.4 `findOneAndDelete(filter, options = {})`**

##### **Command shape**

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

It executes with `this.client.executeCommand(this.dbName, cmd)` and returns raw metadata only when `includeResultMetadata` is truthy; otherwise it returns `res.value`. Unlike `findOneAndUpdate()`, this method does **not** explicitly check `res.ok === 0` before returning.

##### **Observed options**

| Option                  | Type      | Default | Meaning                                 | Notes                              |
| ----------------------- | --------- | ------- | --------------------------------------- | ---------------------------------- |
| `projection`            | `object`  | none    | fields to return                        | written to `fields`                |
| `sort`                  | `object`  | none    | sort when multiple docs match           | passed through                     |
| `includeResultMetadata` | `boolean` | falsy   | return raw reply instead of `res.value` | local branching only               |
| `...extraOptions`       | any       | none    | merged onto command document            | no `session` forwarding layer here |

> **Warning**
> `findOneAndUpdate()` explicitly throws on `ok === 0`. `findOneAndDelete()` does not do that check in this file. That difference is real and user-visible.

##### **Example**

```js picker
const before = await users.findOneAndUpdate(
  { email: "ada@example.com" },
  { $set: { lastLoginAt: new Date() } }
);

const after = await users.findOneAndUpdate(
  { email: "ada@example.com" },
  { $set: { role: "admin" } },
  { returnDocument: "after" }
);

const metadata = await users.findOneAndDelete(
  { email: "old@example.com" },
  { includeResultMetadata: true }
);

console.log({ before, after, metadata });
```

---

### **8. Important Internal Machinery (Not Part of the Stable API)**

#### **8.1 `_update(filter, update, options)`**

This method is the shared implementation for `updateOne()`, `updateMany()`, and `replaceOne()`. It builds the update command, extracts `upsertedId` from the first element of `res.upserted`, and normalizes the return object. It is not exported separately and should not be treated as stable public API.

#### **8.2 `_delete(filter, options)`**

This method is the shared implementation for `deleteOne()`, `deleteMany()`, and `remove()`. It builds the delete command and normalizes the return object to `{ acknowledged: true, deletedCount: res.n }`. It is internal machinery, not stable API.

> **Note**
> These internal methods matter for understanding behavior, but callers should use the public wrappers so future refactors do not break application code.

---

### **9. Confirmed Operational Caveats for This API Slice**

#### **9.1 Session / transaction propagation is not uniform**

This is one of the most important correctness details in the file.

* `MongoClient.executeCommand()` only injects `lsid` and transaction fields when `options.session` is supplied as the third argument. 
* Cursor-based reads are consistent with that model: `AbstractCursor._initialize()` and `_getMore()` call `client.executeCommand(dbName, cmd, execOptions)`, and the cursor command builders exclude `session` from the command body itself. 
* Many direct `Collection` helpers do not follow that pattern. `countDocuments()` and `distinct()` spread `options` into the command object and then call `this.execute(cmd)` with no execution options. `findOneAndUpdate()` and `findOneAndDelete()` merge extra options into the command and then call `client.executeCommand(this.dbName, cmd)` with no third-argument options bag. `insertMany()`, `_update()`, and `_delete()` only consume a few named options and do not forward the rest as execution options.

**Practical result:** cursor paths are session-aware by construction; many direct helpers are not uniformly session-aware in this implementation. 

#### **9.2 `findOne()` closes only on the success path**

`findOne()` does close its temporary cursor before returning on the normal path, but it does not use `try/finally`. If `cursor.next()` throws, that close call is skipped by the code shown.

#### **9.3 `bulkWrite()` is sequential and under-counts upserts**

The method loops through operations one by one and never increments `upsertedCount`, even though it records `upsertedIds`. This is a confirmed implementation detail, not speculation.

#### **9.4 `estimatedDocumentCount()` is just `countDocuments({})` here**

This is already important enough to repeat: do not assume a metadata-only estimator from this method in RawMongo’s current implementation.

#### **9.5 Update/delete helpers do not explicitly validate `res.ok`**

`insertMany()` and `findOneAndUpdate()` contain explicit `ok === 0` checks. `_update()`, `_delete()`, `countDocuments()`, and `findOneAndDelete()` do not. That difference matters when you are designing error handling around these methods.

---

### **10. Summary**

This chapter covered the most commonly used half of `Collection`: handle construction, context accessors, lazy cursor creation, materialized reads, inserts, sequential bulk operations, direct update/delete helpers, and the atomic `findAndModify` wrappers. The key architectural pattern is consistent: `Collection` is mostly a thin command-shaping layer over `Db` and `MongoClient`, with lazy cursor execution delegated to `FindCursor` / `AggregationCursor` and change-stream behavior delegated to `ChangeStream`. The most important caveats in this slice are the in-place `_id` mutation in `insertMany()`, the sequential implementation of `bulkWrite()`, the lack of uniform `session` forwarding across direct helpers, and the behavioral differences between `findOneAndUpdate()` and `findOneAndDelete()` on server error handling. 
