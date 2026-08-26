---
title: Recipes
description: CHAPTER 5 — Recipes & Real-World Patterns
section: rawmongo-collection
docPath: rawmongo-collection
category: Recipes
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---
*(Production-Grade, Enterprise-Level Documentation)*

---
This chapter turns the `Collection` API into concrete usage patterns. The recipes stay centered on `Collection`, but they use adjacent modules such as `FindCursor`, `ChangeStream`, `QueryBuilder`, and `MongoClient` where the collection code itself routes into them. All examples assume you already have a connected `MongoClient`, a `Db`, and a `Collection` handle named `users`.

### **1. Recipe Conventions**

Throughout this chapter, `users` means an existing `Collection` instance for a `users` collection.

```js picker
// Assumed setup for the recipes below:
const users = client.db().collection("users");
```

When a recipe needs lower-level control, it uses the collection exactly the way the code does internally: cursor-producing reads through `find()` / `aggregate()`, direct command execution through `execute()`, atomic write helpers through `findOneAndUpdate()` / `findOneAndDelete()`, or the fluent bridge through `table()` / `query()`. 

---

### **2. Recipe 1 — Minimal CRUD on a Single Collection Handle**

##### **Scenario**

You want the smallest possible collection-scoped workflow: insert one document, read it back, update it, and delete it.

##### **Code**

```js picker
const input = { email: "ada@example.com", active: true };

const insertResult = await users.insertOne(input);

const found = await users.findById(insertResult.insertedId);

const updateResult = await users.updateOne(
  { _id: insertResult.insertedId },
  { $set: { active: false } }
);

const deleteResult = await users.deleteOne({
  _id: insertResult.insertedId
});

console.log({
  assignedIdOnInputDoc: input._id,
  insertedId: insertResult.insertedId,
  found,
  updateResult,
  deleteResult
});
```

##### **Explanation**

`insertOne()` is a convenience wrapper over `insertMany([doc], options)`, and `insertMany()` assigns a new `ObjectId` directly onto any input document whose `_id` is `undefined` or `null`. `findById()` casts valid string ids to `ObjectId` before delegating to `findOne()`. `updateOne()` and `deleteOne()` both return normalized result objects rather than raw server replies. 

##### **Gotchas**

The original `input` object is mutated because `_id` is assigned in place. Also, `updateOne()` / `deleteOne()` return RawMongo-normalized shapes such as `modifiedCount`, `matchedCount`, or `deletedCount`, not the full raw MongoDB command document. 

##### **Best practices**

Use this pattern when you want collection-level control without ORM hydration. Keep the original input object only if you are comfortable with `_id` mutation. If you want the inserted id, reading `insertResult.insertedId` is the stable path. 

---

### **3. Recipe 2 — Read One vs Read Many vs Stream Large Result Sets**

##### **Scenario**

You need to choose between `findOne()`, bounded `toArray()` reads, and streaming-style async iteration.

##### **Code**

```js picker
const oneUser = await users.findOne({ email: "ada@example.com" });

const firstTenAdmins = await users
  .find({ role: "admin" })
  .sort({ _id: -1 })
  .limit(10)
  .toArray();

const cursor = users
  .find({ active: true })
  .batchSize(200)
  .comment("scan:active-users");

for await (const doc of cursor) {
  console.log(doc.email);
}

await cursor.close();
```

##### **Explanation**

`findOne()` creates a temporary cursor with `.limit(1)`, reads one result, closes the cursor, and returns that document or `null`. By contrast, `find()` returns a lazy `FindCursor`. `toArray()` materializes the cursor by iterating through it, while async iteration uses the cursor’s built-in `[Symbol.asyncIterator]()` implementation. Cursor execution is deferred until consumption begins, and `next()` performs lazy initialization plus `getMore` when needed. 

##### **Gotchas**

A cursor returned by `find()` is caller-owned. Unlike `findOne()`, it is not auto-closed for you. Also, `toArray()` collects every remaining document into memory, so it is only appropriate for bounded result sets. `batchSize()` mutates the cursor’s options object and affects later `getMore` behavior. 

##### **Best practices**

Use `findOne()` for true single-document lookups. Use `toArray()` for small and known-bounded reads. Use `for await...of` plus explicit `close()` when scanning larger collections or when you may stop early. 

---

### **4. Recipe 3 — Use the Convenience Helper Layer**

##### **Scenario**

You want quick collection-native shortcuts for common lookups and value extraction without switching to a model layer.

##### **Code**

```js picker
const user = await users.findByEmail("ada@example.com");

const usernameExists = await users.exists({ username: "ada" });

const emails = await users.pluck("profile.email", { active: true });

const sampled = await users.random(3);

const newest = await users.latest(5);

const upsertResult = await users.upsert(
  { email: "grace@example.com" },
  { active: true, role: "admin" }
);

console.log({
  user,
  usernameExists,
  emails,
  sampled,
  newest,
  upsertResult
});
```

##### **Explanation**

The helper layer is intentionally thin. `findByEmail()` routes to `findOne({ email })`, `exists()` calls `countDocuments(filter, { limit: 1 })`, `pluck()` runs `find(filter).project({ [field]: 1 }).toArray()` and then resolves dotted paths with `field.split(".").reduce(...)`, `random()` uses an aggregation pipeline with `$sample`, and `upsert()` wraps your payload inside `$set` before forcing `upsert: true` through `updateOne()`. `latest()` and `oldest()` sort by `_id`, not by `createdAt`. 

##### **Gotchas**

`random(size)` always returns an array, even when `size === 1`. `latest()` / `oldest()` are `_id`-based helpers, so they only reflect insertion-order-like semantics implied by `ObjectId`, not an application timestamp field. `upsert()` is not a raw update operator escape hatch; it always becomes a `$set`-style upsert. 

##### **Best practices**

Use these helpers when you want concise collection-native code. Switch back to explicit `find()`, `aggregate()`, or `updateOne()` when you need exact projection, sorting, update operators, or pipeline control. 

---

### **5. Recipe 4 — Process a Large Collection in Batches with `chunk()`**

##### **Scenario**

You need to walk a large collection in application-managed batches and optionally stop early.

##### **Code**

```js picker
let processed = 0;

await users.chunk(500, async (batch) => {
  processed += batch.length;

  for (const doc of batch) {
    // do work
  }

  if (processed >= 2000) {
    return false; // stop early
  }
});

console.log({ processed });
```

##### **Explanation**

`chunk(size, callback)` creates a cursor via `this.find()`, accumulates documents into an array, and invokes `callback(batch)` each time the batch reaches the requested size. If the callback returns `false` inside that full-batch branch, the method closes the cursor and returns early. Any trailing partial batch is still passed to the callback once iteration finishes. The method relies on the cursor’s async iterator implementation underneath. 

##### **Gotchas**

The early-stop check exists only in the full-batch branch. The final partial batch is still delivered to the callback, but there is no second stop-check after that callback. Also, `chunk()` does not use `try/finally`, so if your callback throws, the error propagates and there is no explicit cursor-close path inside this method. 

##### **Best practices**

Keep the callback idempotent and failure-aware. If the work can throw, consider catching inside the callback or switching to a manual `find()` loop where you own cursor cleanup more explicitly. 

---

### **6. Recipe 5 — Apply Mixed Writes with `bulkWrite()`**

##### **Scenario**

You want one collection-scoped entry point for mixed inserts, updates, replacements, and deletes.

##### **Code**

```js picker
const result = await users.bulkWrite(
  [
    { insertOne: { document: { email: "a@example.com" } } },
    {
      updateOne: {
        filter: { email: "b@example.com" },
        update: { $set: { active: true } },
        upsert: true
      }
    },
    { deleteMany: { filter: { disabled: true } } }
  ],
  { ordered: false }
);

console.log(result);
```

##### **Explanation**

In RawMongo, `bulkWrite()` is a JavaScript loop over the operation array. Each supported entry dispatches to the corresponding collection helper: `insertOne`, `updateOne`, `updateMany`, `deleteOne`, `deleteMany`, or `replaceOne`. The top-level `ordered` flag controls whether the loop rethrows on the first error or continues. This is a compatibility-oriented convenience wrapper, not a single server-side bulk wire command. 

##### **Gotchas**

This implementation is sequential. It is useful for API convenience, but it does not provide the semantics or performance profile of a true server-side bulk executor. Also, `upsertedCount` is initialized in the result object but never incremented here, even though `upsertedIds` may be populated. 

##### **Best practices**

Use `bulkWrite()` when you want a mixed-operation adapter with one collection entry point. Avoid assuming official-driver bulk semantics, especially around throughput, batching, and summary counters. 

---

### **7. Recipe 6 — Use `findOneAndUpdate()` Safely for After-Image Reads**

##### **Scenario**

You need an atomic update and want the updated document back.

##### **Code**

```js picker
const updated = await users.findOneAndUpdate(
  { email: "ada@example.com" },
  { $set: { role: "admin" } },
  {
    returnDocument: "after",
    projection: { email: 1, role: 1, _id: 1 }
  }
);

console.log(updated);
```

##### **Optional raw-metadata variant**

```js picker
const raw = await users.findOneAndUpdate(
  { email: "ada@example.com" },
  { $set: { lastLoginAt: new Date() } },
  {
    returnDocument: "after",
    includeResultMetadata: true
  }
);

console.log(raw);
```

##### **Explanation**

`findOneAndUpdate()` builds a `findAndModify` command, maps `returnDocument: "after"` to `new: true`, forwards `projection` as `fields`, forwards `sort`, coerces `upsert` with `!!upsert`, and returns `res.value` unless `includeResultMetadata` is truthy, in which case it returns the full raw command result. `findOneAndReplace()` is just a delegation layer over the same path. 

##### **Gotchas**

Extra option keys are assigned onto the command after the core fields are built, so conflicting keys can overwrite the earlier command shape. Also, `findOneAndDelete()` follows a similar `findAndModify` pattern but does **not** contain the same explicit `ok === 0` guard that `findOneAndUpdate()` does in this file. 

##### **Best practices**

Set `returnDocument: "after"` whenever you truly need the after-image, because the default path is effectively the before-image. Use `includeResultMetadata` only when you need raw command-level detail. 

---

### **8. Recipe 7 — Create, Inspect, Hide, and Unhide Indexes**

##### **Scenario**

You want to manage ordinary collection indexes directly from the collection handle.

##### **Code**

```js picker
await users.createIndexes([
  { key: { email: 1 }, unique: true },
  { key: { role: 1, _id: -1 } }
]);

const indexes = await users.listIndexes();
const info = await users.indexInformation();

await users.hideIndex("email_1");
await users.unhideIndex("email_1");

console.log({ indexes, info });
```

##### **Explanation**

`createIndex()` and `createIndexes()` delegate through `Db`, while `hideIndex()` and `unhideIndex()` issue direct `collMod` commands with `index: { name, hidden: true|false }`. `listIndexes()` and `indexInformation()` remain collection-scoped management helpers, and `getIndexes()` is only an alias for `listIndexes()`. 

##### **Gotchas**

`hideIndex()` and `unhideIndex()` require the exact index name, not the key pattern. If you are unsure of the generated name, inspect it first with `listIndexes()` or `indexInformation()`. 

##### **Best practices**

Inspect first, then modify. This is especially important when index names were auto-generated elsewhere or when compound index names are long and easy to mistype. 

---

### **9. Recipe 8 — Manage Atlas Search Indexes from the Collection Layer**

##### **Scenario**

You want the collection to own the lifecycle of Atlas Search indexes as well.

##### **Code**

```js picker
const created = await users.createSearchIndex({
  name: "users_email_search",
  definition: {
    mappings: {
      dynamic: false,
      fields: {
        email: { type: "string" }
      }
    }
  }
});

const list = await users.listSearchIndexes({ name: created });

await users.updateSearchIndex(created, {
  mappings: {
    dynamic: false,
    fields: {
      email: { type: "string" },
      role: { type: "string" }
    }
  }
});

await users.dropSearchIndex(created);

console.log({ created, list });
```

##### **Explanation**

`createSearchIndex()` wraps `createSearchIndexes([description])` and returns the first created name. `createSearchIndexes()` returns only the created index names, not the raw command result. `dropSearchIndex()` and `updateSearchIndex()` issue direct collection commands, while `listSearchIndexes()` uses an aggregation pipeline containing `$listSearchIndexes` and materializes the results with `.toArray()`. The code does not feature-detect support before issuing those commands. 

##### **Gotchas**

`listSearchIndexes(options)` treats `options` as the `$listSearchIndexes` stage payload, not as aggregate execution options. Also, because `createSearchIndexes()` maps `res.indexesCreated` to names, you do not get the raw reply shape back from that helper. 

##### **Best practices**

Treat the returned value from `createSearchIndex()` / `createSearchIndexes()` as an index-name list, and use `listSearchIndexes()` when you need to inspect definitions or status-like details later. 

---

### **10. Recipe 9 — Switch into Fluent Query Mode with `table()` / `query()`**

##### **Scenario**

You want Laravel-style fluent filters and pagination while still staying rooted in the same `Collection`.

##### **Code**

```js picker
const page = await users
  .table()
  .where("active", true)
  .orderBy("_id", "desc")
  .paginate(25, 2);

console.log(page.meta);

for await (const doc of users.query().where("active", true).lazy()) {
  console.log(doc.email);
  break;
}
```

##### **Explanation**

`table()` returns `new QueryBuilder(this)`, and `query()` is just an alias. The `QueryBuilder` constructor defaults `modelClass` to `null`, so builder results obtained from a `Collection` remain raw documents rather than model instances. The builder’s `where()` mutates the builder filter, `orderBy()` builds `_options.sort`, `paginate()` computes `total` via `collection.countDocuments(this._filter)` and then runs `collection.find(this._filter, { ...this._options, skip, limit }).toArray()`, and `lazy()` yields documents from the underlying collection cursor one at a time. 

##### **Gotchas**

This bridge does not change the layer you are on. `Collection.table()` does not inject a model class, so you do not get ORM hydration by default from this path. Pagination is also two-step: one count query plus one `find(...).toArray()` query. 

##### **Best practices**

Use `table()` / `query()` when you want fluent filters, ordering, pagination, or lazy iteration without promoting the collection into a `Model`. Stay on the plain `Collection` methods when you want the most explicit driver-style control. 

---

### **11. Recipe 10 — Watch Changes with Either Async Iteration or Events**

##### **Scenario**

You need real-time collection changes and want to choose between iterator style and event-emitter style.

##### **Code — async iterator mode**

```js picker
const stream = users.watch(
  [{ $match: { operationType: "insert" } }],
  { fullDocument: "updateLookup" }
);

for await (const change of stream) {
  console.log("resume token:", stream.resumeToken);
  console.log(change.fullDocument);
  break;
}

await stream.close();
```

##### **Code — evented mode**

```js picker
const stream = users.watch();

stream.on("change", (change) => {
  console.log("changed:", change);
});

stream.on("error", (err) => {
  console.error(err);
});

stream.on("close", () => {
  console.log("stream closed");
});

// later
await stream.close();
```

##### **Explanation**

`Collection.watch()` returns a `ChangeStream`. The stream constructor stores `resumeAfter || startAfter || null` into `resumeToken`, builds a `$changeStream` pipeline with `fullDocument: options.fullDocument || "default"`, and for collection-scoped watches it delegates to `this.parent.aggregate(finalPipeline, this.options)`. The stream supports both `next()` / async iteration and evented consumption. In iterator mode, every change with an `_id` updates `resumeToken`. In evented mode, adding the first `"change"` listener auto-starts the underlying stream loop. `close()` closes the underlying cursor if present and emits `"close"`. 

##### **Gotchas**

`startAfter` is folded into the same `resumeToken` field and then written back into the emitted pipeline as `resumeAfter`. Also, adding a `"change"` listener is not passive here; it triggers `_initCursor().then(() => this._streamEvents())` when no cursor exists yet. 

##### **Best practices**

Pick one consumption style per stream to keep control flow simple. Persist `stream.resumeToken` or the latest `change._id` after each processed event if you plan to resume later. Always call `close()`. 

---

### **12. Recipe 11 — Use `execute()` for Exact Session-Aware Commands**

##### **Scenario**

You need a command path where the execution options bag stays separate from the command body, especially for `session` handling.

##### **Code**

```js picker
const session = client.startSession();

const countResult = await users.execute(
  {
    count: "users",
    query: { active: true }
  },
  {
    session
  }
);

const cursor = users.find({ active: true }, { session }).batchSize(100);

for await (const doc of cursor) {
  console.log(doc.email);
  break;
}

await cursor.close();
```

##### **Explanation**

`Collection.execute(command, options)` calls `db.client.executeCommand(dbName, command, options)` directly. At the `MongoClient` layer, `executeCommand()` injects `$db` and, when `options.session` is present, injects `lsid` and transaction fields such as `txnNumber`, `autocommit`, and `startTransaction`. Cursor-backed paths preserve that execution-options flow too: `find()` creates a `FindCursor`, and the cursor’s `_initialize()` / `_getMore()` call `client.executeCommand(dbName, cmd, execOptions)` with the cursor options bag. 

##### **Gotchas**

Not every collection helper preserves the same separation between command body and execution options. For example, `countDocuments()` blind-spreads `options` into the command body, and `findOneAndUpdate()` assigns extra option keys directly onto the `findAndModify` command before calling `client.executeCommand(this.dbName, cmd)` with no third-argument options bag. Passing `{ session }` into those helpers is therefore not uniformly equivalent to the exact `execute()` or cursor path. 

##### **Best practices**

When session attachment must be exact, prefer `execute()` or cursor-backed read paths such as `find()`, `aggregate()`, and `watch()`. Use higher-level direct helpers only when their option-routing behavior matches your needs. 

---

### **13. Recipe 12 — Use the Legacy Bulk Compatibility Builder Carefully**

##### **Scenario**

You are porting legacy bulk-style code and want `initializeOrderedBulkOp()` / `initializeUnorderedBulkOp()` behavior.

##### **Code**

```js picker
const bulk = users.initializeOrderedBulkOp();

bulk.insert({ email: "a@example.com" });

bulk
  .find({ email: "b@example.com" })
  .upsert()
  .updateOne({ $set: { active: true } });

bulk
  .find({ disabled: true })
  .remove();

const result = await bulk.execute();

console.log(result);
```

##### **Explanation**

`initializeOrderedBulkOp()` and `initializeUnorderedBulkOp()` return a `LegacyBulkBuilder`. That builder accumulates operations and, when non-empty, delegates to `collection.bulkWrite(this.operations, { ordered: this.ordered, ...options })`. `LegacyBulkFind` stores state like `upsert`, `hint`, `collation`, and `arrayFilters` and writes those values into the queued operation payload before returning control to the builder. 

##### **Gotchas**

`LegacyBulkBuilder.execute()` is shape-inconsistent by design here: an empty builder returns a legacy count object, but a non-empty builder returns the `bulkWrite()` result shape. Also, `hint`, `collation`, and `arrayFilters` are stored on the queued op payloads, but the current `_update()` and `_delete()` helpers do not consume those fields when they build their commands. Only `upsert` is clearly honored later through the shared update path. 

##### **Best practices**

Treat the legacy bulk API as a compatibility bridge, not as the preferred modern write surface. For new code, reach for `bulkWrite()` directly when its limitations are acceptable, or call the regular collection helpers explicitly when you need precise behavior. 

---

### **14. Summary**

`Collection` supports far more than plain CRUD, and the most effective way to use it is to choose the right layer for the job:

* plain helpers like `insertOne()`, `findById()`, `exists()`, and `upsert()` for concise document work
* cursor-backed reads for controlled iteration and predictable resource ownership
* `chunk()` or the builder bridge for app-level batching and pagination
* `findOneAndUpdate()` when you need atomic read-modify-return flows
* direct index and search helpers for collection-local operational work
* `watch()` when the collection becomes a change source
* `execute()` when option routing, especially `session`, must be exact
* legacy bulk builders only for compatibility-oriented migrations

Those are all real behaviors visible in the code, and the boundaries between them are what make `Collection` practical: it stays lightweight, but it can still hand you cursors, change streams, query builders, direct commands, and compatibility adapters when needed. 

