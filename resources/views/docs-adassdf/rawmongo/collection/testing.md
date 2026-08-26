---
title: Testing
description: CHAPTER 16 — Testing, Verification & Contract-Safe Mocking
section: rawmongo-collection
docPath: rawmongo-collection
category: Testing
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
This chapter explains how to test `Collection` without accidentally testing unrelated RawMongo layers. Because `Collection` is mostly a command-shaping and wrapper-factory layer, the safest tests focus on four things: emitted command shape, return normalization, input mutation, and lifecycle ownership. A `Collection` handle only stores `db`, `collectionName`, and `options`; its `execute()` method forwards to `db.client.executeCommand(...)`; `find()` / `aggregate()` return cursor objects; `watch()` returns a `ChangeStream`; and `table()` returns a `QueryBuilder`. 

---

### **1. What Should Be Tested at the `Collection` Layer**

#### **1.1 Test the module at its real boundary**

`Collection` should be tested as a collection-scoped adapter, not as a full MongoDB server simulation.

| Test target             | Why it belongs here                                                   |
| ----------------------- | --------------------------------------------------------------------- |
| Command shape           | Many methods build command objects directly                           |
| Delegation target       | Several methods forward into `Db` or `MongoClient`                    |
| Normalized return shape | Write helpers reshape raw replies                                     |
| Input mutation          | `insertMany()` assigns `_id` in place                                 |
| Wrapper type creation   | `find()`, `aggregate()`, `watch()`, `table()` return adjacent objects |
| Option-routing behavior | Some options are consumed, some are merged, some are ignored          |
| Compatibility shims     | Legacy methods should keep their current mappings                     |

Avoid trying to test server-side MongoDB behavior here. That belongs in integration tests. At the unit level, the goal is to prove that `Collection` emits or delegates exactly what the source says it emits or delegates. 

---

### **2. Minimal Test Harness**

The simplest unit-test harness is a fake `Db` with a fake `client.executeCommand()` recorder.

```js picker
import assert from "node:assert/strict";
import { Collection } from "#rawmongo";

function createHarness(reply = { ok: 1 }) {
  const calls = [];

  const client = {
    async executeCommand(dbName, command, options = {}) {
      calls.push({ dbName, command, options });
      return typeof reply === "function"
        ? reply({ dbName, command, options, calls })
        : reply;
    }
  };

  const db = {
    client,
    databaseName: "app"
  };

  const collection = new Collection(db, "users");

  return { collection, db, client, calls };
}
```

This harness is enough for methods that ultimately call `collection.execute()` or `client.executeCommand()` directly. It is also useful for checking whether an option is placed inside the command body or the execution-options bag.

> **Tip**
> Keep command-shape tests small. One test should prove one behavior: command body, execution options, return normalization, or mutation.

---

### **3. Command Shape Tests**

#### **3.1 `distinct()` merges options into the command body**

```js picker
const { collection, calls } = createHarness({
  ok: 1,
  values: ["admin", "user"]
});

const values = await collection.distinct(
  "role",
  { active: true },
  { maxTimeMS: 1000 }
);

assert.deepEqual(values, ["admin", "user"]);

assert.deepEqual(calls[0], {
  dbName: "app",
  command: {
    distinct: "users",
    key: "role",
    query: { active: true },
    maxTimeMS: 1000
  },
  options: {}
});
```

`distinct()` builds `{ distinct, key, query, ...options }` and returns `res.values || []`, so this test verifies both command shape and value extraction. 

#### **3.2 `countDocuments()` returns `res.n`**

```js picker
const { collection, calls } = createHarness({
  ok: 1,
  n: 42
});

const count = await collection.countDocuments(
  { active: true },
  { limit: 1 }
);

assert.equal(count, 42);

assert.deepEqual(calls[0].command, {
  count: "users",
  query: { active: true },
  limit: 1
});
```

This also confirms that `exists()` can be tested as a thin boolean wrapper over `countDocuments(filter, { limit: 1 })`. 

#### **3.3 `estimatedDocumentCount()` is an empty-filter count path**

```js picker
const { collection, calls } = createHarness({
  ok: 1,
  n: 5
});

const count = await collection.estimatedDocumentCount();

assert.equal(count, 5);
assert.deepEqual(calls[0].command, {
  count: "users",
  query: {}
});
```

This test intentionally protects the runtime behavior over the comment. The method calls `countDocuments({}, options)`. 

---

### **4. Insert Mutation and Normalization Tests**

#### **4.1 `insertMany()` assigns `_id` in place**

```js picker
const docs = [{ email: "a@example.com" }, { email: "b@example.com" }];

const { collection, calls } = createHarness({
  ok: 1,
  n: 2
});

const result = await collection.insertMany(docs, { ordered: false });

assert.ok(docs[0]._id);
assert.ok(docs[1]._id);

assert.deepEqual(calls[0].command, {
  insert: "users",
  ordered: false
});

assert.equal(calls[0].options.identifier, "documents");
assert.equal(calls[0].options.documents, docs);

assert.deepEqual(result, {
  acknowledged: true,
  insertedCount: 2,
  insertedIds: {
    0: docs[0]._id,
    1: docs[1]._id
  }
});
```

This verifies three important contracts at once:

* missing `_id` values are assigned directly onto input documents
* only `ordered` is placed in the command body
* documents are sent through the execution-options payload as `{ documents, identifier: "documents" }` 

#### **4.2 `insertOne()` delegates to `insertMany()`**

```js picker
const doc = { email: "single@example.com" };

const { collection } = createHarness({
  ok: 1,
  n: 1
});

const result = await collection.insertOne(doc);

assert.ok(doc._id);
assert.deepEqual(result, {
  acknowledged: true,
  insertedId: doc._id
});
```

This protects the current wrapper contract: `insertOne()` does not have its own command path. It delegates to `insertMany([doc], options)` and returns `{ acknowledged, insertedId }`. 

---

### **5. Write Normalization Tests**

#### **5.1 `updateOne()` uses the shared update core**

```js picker
const { collection, calls } = createHarness({
  ok: 1,
  n: 1,
  nModified: 1
});

const result = await collection.updateOne(
  { email: "a@example.com" },
  { $set: { active: true } },
  { upsert: true }
);

assert.deepEqual(calls[0].command, {
  update: "users",
  updates: [
    {
      q: { email: "a@example.com" },
      u: { $set: { active: true } },
      upsert: true,
      multi: false
    }
  ],
  ordered: true
});

assert.deepEqual(result, {
  acknowledged: true,
  modifiedCount: 1,
  upsertedId: null,
  upsertedCount: 0,
  matchedCount: 1
});
```

`updateOne()`, `updateMany()`, and `replaceOne()` all route through `_update()`, so tests should verify the public wrappers rather than calling the internal method directly.

#### **5.2 `deleteMany()` uses `limit: 0`**

```js picker
const { collection, calls } = createHarness({
  ok: 1,
  n: 3
});

const result = await collection.deleteMany({ disabled: true });

assert.deepEqual(calls[0].command, {
  delete: "users",
  deletes: [
    {
      q: { disabled: true },
      limit: 0
    }
  ],
  ordered: true
});

assert.deepEqual(result, {
  acknowledged: true,
  deletedCount: 3
});
```

This protects the shared delete-core behavior without relying on `_delete()` as a stable public method.

---

### **6. Atomic Helper Tests**

#### **6.1 `findOneAndUpdate()` default return mode**

```js picker
const rawReply = {
  ok: 1,
  value: { _id: "u1", email: "a@example.com", active: true }
};

const { collection, calls } = createHarness(rawReply);

const doc = await collection.findOneAndUpdate(
  { email: "a@example.com" },
  { $set: { active: true } },
  {
    returnDocument: "after",
    projection: { email: 1, active: 1 }
  }
);

assert.deepEqual(doc, rawReply.value);

assert.deepEqual(calls[0].command, {
  findAndModify: "users",
  query: { email: "a@example.com" },
  update: { $set: { active: true } },
  new: true,
  upsert: false,
  sort: undefined,
  fields: { email: 1, active: 1 }
});
```

The method maps `returnDocument: "after"` to `new: true`, maps `projection` to `fields`, and returns `res.value` unless metadata mode is requested. 

#### **6.2 `includeResultMetadata` returns the raw result**

```js picker
const rawReply = {
  ok: 1,
  value: { _id: "u1" },
  lastErrorObject: { updatedExisting: true }
};

const { collection } = createHarness(rawReply);

const result = await collection.findOneAndUpdate(
  { _id: "u1" },
  { $set: { active: false } },
  { includeResultMetadata: true }
);

assert.equal(result, rawReply);
```

Use the same pattern for `findOneAndDelete()`, while remembering that `findOneAndDelete()` does not contain the same explicit `ok === 0` guard as `findOneAndUpdate()` in this file. 

---

### **7. Wrapper Factory Tests**

#### **7.1 `find()` and `aggregate()` should not execute immediately**

```js picker
const { collection, calls } = createHarness();

const cursor = collection.find({ active: true });
const aggregation = collection.aggregate([{ $match: { active: true } }]);

assert.equal(calls.length, 0);
assert.equal(typeof cursor.toArray, "function");
assert.equal(typeof aggregation.toArray, "function");
```

`find()` and `aggregate()` allocate cursor objects. The cursor layer performs lazy execution later, when the cursor is consumed. 

#### **7.2 `table()` returns a `QueryBuilder`**

```js picker
const { collection } = createHarness();

const builder = collection.table();

assert.equal(builder.collection, collection);
assert.equal(builder.modelClass, null);
```

`Collection.table()` constructs `new QueryBuilder(this)`, and the builder constructor defaults `modelClass` to `null`. That is the testable distinction between collection-created builders and model-created builders. 

#### **7.3 `watch()` returns an inactive `ChangeStream` wrapper**

```js picker
const { collection, calls } = createHarness();

const stream = collection.watch();

assert.equal(calls.length, 0);
assert.equal(stream.parent, collection);
assert.equal(stream.cursor, null);
assert.equal(stream.isClosed, false);
```

The stream becomes active later through iterator consumption or the first `"change"` listener. The `ChangeStream` constructor stores `parent`, `pipeline`, `options`, initializes `cursor` to `null`, and stores `resumeToken` from `resumeAfter || startAfter || null`. 

---

### **8. Convenience Helper Tests**

#### **8.1 `upsert()` wraps payloads in `$set`**

```js picker
const { collection, calls } = createHarness({
  ok: 1,
  n: 1,
  nModified: 1
});

await collection.upsert(
  { email: "a@example.com" },
  { active: true }
);

assert.deepEqual(calls[0].command.updates[0], {
  q: { email: "a@example.com" },
  u: { $set: { active: true } },
  upsert: true,
  multi: false
});
```

This test prevents accidental broadening of `upsert()` into a raw update passthrough. The current helper is a `$set` upsert convenience method. 

#### **8.2 `latest()` and `oldest()` are `_id`-based**

These helpers return cursor chains and materialize arrays, so a pure unit test can check the modifiers with a cursor spy, or an integration-style test can insert known `_id` values and assert order.

The behavior to protect is:

```js picker
latest(limit) => find().sort({ _id: -1 }).limit(limit).toArray()
oldest(limit) => find().sort({ _id: 1 }).limit(limit).toArray()
```

That behavior is visible in the helper definitions. 

#### **8.3 `chunk()` early stop only applies to full batches**

```js picker
const calls = [];

await collection.chunk(2, async (batch) => {
  calls.push(batch);
  return false;
});
```

For a true test, use a cursor stub or integration collection with at least two documents. The contract to protect is that `false` closes the cursor and returns only when a full batch reaches `size`; the final partial batch is still passed to the callback without a second stop check. 

---

### **9. Legacy Bulk Contract Tests**

#### **9.1 Empty builder return shape**

```js picker
const { collection } = createHarness();

const bulk = collection.initializeOrderedBulkOp();
const result = await bulk.execute();

assert.deepEqual(result, {
  ok: 1,
  nInserted: 0,
  nUpserted: 0,
  nMatched: 0,
  nModified: 0,
  nRemoved: 0
});
```

The empty legacy builder has a special legacy-shaped return object.

#### **9.2 Non-empty builder funnels into `bulkWrite()`**

```js picker
const { collection } = createHarness({ ok: 1, n: 1 });

let seenOps = null;
let seenOptions = null;

collection.bulkWrite = async (ops, options) => {
  seenOps = ops;
  seenOptions = options;
  return { ok: 1 };
};

const bulk = collection.initializeUnorderedBulkOp();

bulk.insert({ email: "a@example.com" });
bulk.find({ email: "b@example.com" }).upsert().updateOne({
  $set: { active: true }
});

const result = await bulk.execute();

assert.deepEqual(result, { ok: 1 });
assert.equal(seenOptions.ordered, false);

assert.deepEqual(seenOps[0], {
  insertOne: {
    document: { email: "a@example.com" }
  }
});

assert.deepEqual(seenOps[1], {
  updateOne: {
    filter: { email: "b@example.com" },
    update: { $set: { active: true } },
    upsert: true
  }
});
```

`LegacyBulkFind._addOp()` queues `{ [type]: { filter, ...payload, ...options } }`, and `LegacyBulkBuilder.execute()` delegates non-empty queues into `collection.bulkWrite(...)`. 

---

### **10. Tests That Should Be Integration Tests**

Some behaviors should be verified against a real MongoDB-compatible server, not a fake client.

| Behavior                  | Why unit tests are not enough                                                  |
| ------------------------- | ------------------------------------------------------------------------------ |
| Actual index creation     | Server validates index specs and options                                       |
| Atlas Search helpers      | Feature availability depends on deployment                                     |
| Change streams            | Require server support and deployment topology                                 |
| Sharding helpers          | Require sharded/admin-capable deployment                                       |
| `mapReduce()`             | Server-side feature behavior is deployment-dependent                           |
| Transactions              | Session and transaction behavior crosses client, session, server, and topology |
| Cursor `getMore` behavior | Requires realistic cursor ids and batches                                      |
| `killCursors` cleanup     | Requires server cursor lifecycle                                               |

A unit test can prove that `Collection` builds `{ createSearchIndexes, indexes }`, but only an integration test can prove the connected deployment accepts that command. A unit test can prove that `watch()` creates a `ChangeStream`, but only an integration test can prove the stream receives changes.

---

### **11. Contract Regression Checklist**

Use this checklist before changing `collection.js`.

| Contract                                                              | Regression test                                             |
| --------------------------------------------------------------------- | ----------------------------------------------------------- |
| `Collection` constructor stores only context                          | construct and inspect `db`, `collectionName`, `options`     |
| `execute()` forwards command and options                              | fake `client.executeCommand()` recorder                     |
| `find()` / `aggregate()` are lazy factories                           | assert no execute call until cursor consumption             |
| `insertMany()` mutates missing `_id`                                  | inspect original document objects after call                |
| `insertOne()` delegates to `insertMany()`                             | assert normalized `{ acknowledged, insertedId }`            |
| `bulkWrite()` remains sequential                                      | stub helper methods and assert call order                   |
| `_update()` wrappers normalize counts                                 | test `updateOne()`, `updateMany()`, `replaceOne()`          |
| `_delete()` wrappers normalize counts                                 | test `deleteOne()`, `deleteMany()`, `remove()`              |
| `estimatedDocumentCount()` delegates to empty count                   | assert emitted `{ count, query: {} }`                       |
| `upsert()` wraps with `$set`                                          | assert update document exactly                              |
| `latest()` / `oldest()` sort by `_id`                                 | assert cursor modifiers or integration order                |
| `table()` returns raw builder                                         | assert `modelClass === null`                                |
| legacy bulk builders funnel to `bulkWrite()`                          | stub `bulkWrite()` and inspect ops                          |
| `drop(options)` delegates into current `Db.dropCollection()` behavior | verify DB fake receives only what current contract supports |

---

### **12. Recommended Test Layout**

A practical test suite for this module can be organized like this:

```text
collection.test.js
  construction/
    constructor.test.js
    execute.test.js

  reads/
    find-lazy.test.js
    find-one.test.js
    distinct-count.test.js

  writes/
    insert.test.js
    update-delete.test.js
    bulk-write.test.js
    find-and-modify.test.js

  management/
    indexes.test.js
    search-indexes.test.js
    stats.test.js
    rename-drop.test.js

  helpers/
    convenience-helpers.test.js
    query-builder-bridge.test.js
    legacy-bulk.test.js

  integration/
    cursor-getmore.integration.test.js
    change-stream.integration.test.js
    transaction.integration.test.js
```

This split mirrors the implementation boundaries in the file and keeps unit tests focused on `Collection` rather than on the full RawMongo stack.

---

### **13. Summary**

Testing `Collection` well means testing it as the layer it actually is: a lightweight namespace handle, command shaper, wrapper factory, and compatibility adapter. The best unit tests use fake clients and fake DB objects to verify command shape, option routing, return normalization, mutation, and delegation. The best integration tests focus on server-dependent features such as cursors, change streams, Atlas Search, sharding, map-reduce, and transactions. The most valuable regression tests protect the behaviors that are easiest to accidentally “clean up” incorrectly: `insertMany()` mutating `_id`, `estimatedDocumentCount()` delegating to `countDocuments({})`, `bulkWrite()` being sequential, `upsert()` forcing `$set`, `table()` returning a raw builder, and legacy bulk builders funneling back into `bulkWrite()`.
