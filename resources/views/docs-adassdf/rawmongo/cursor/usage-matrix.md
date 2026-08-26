---
title: Canonical Quick Reference 
description: CHAPTER 13 — Canonical Quick Reference & Safe Usage Matrix
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Canonical Quick Reference 
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Introduction**

This final chapter is the pocket reference for `src/rawmongo/driver/cursor.js`: where cursor behavior is reached from the rest of RawMongo, which abstractions return raw cursors vs wrap them, which rules are safe to rely on, and which sharp edges should remain visible in code review. In this source snapshot, the top-level package barrel exports `MongoClient`, `Db`, `Collection`, `Admin`, `Model`, `Mongo`, `QueryBuilder`, `Validator`, and `GridFSBucket`, but it does **not** visibly export `FindCursor` or `AggregationCursor`; practical access therefore comes through `Collection`, `Db`, `Model.native()`, `Mongo`, `ChangeStream`, and GridFS helpers rather than a top-level cursor export.

---

### **2. Fast Access Matrix**

| Surface                                                         | What you get                       | When to use it                      | Who owns cleanup             |
| --------------------------------------------------------------- | ---------------------------------- | ----------------------------------- | ---------------------------- |
| `collection.find(filter, options)`                              | `FindCursor`                       | raw query traversal                 | caller                       |
| `collection.aggregate(pipeline, options)`                       | `AggregationCursor`                | raw aggregation traversal           | caller                       |
| `collection.findOne(filter, options)`                           | one document or `null`             | one-document lookup                 | helper                       |
| `db.aggregate(pipeline, options)`                               | `AggregationCursor`                | DB-level aggregate                  | caller                       |
| `collection.watch(...)` / `db.watch(...)` / `client.watch(...)` | `ChangeStream`                     | evented change delivery             | caller closes stream         |
| `Model.native()`                                                | raw `Collection`                   | ORM escape hatch back to raw driver | caller after collection call |
| `Model.find(filter)`                                            | `FindCursor`                       | model class, raw driver mode        | caller                       |
| `new Mongo(name)` / `Mongo.collection(name)`                    | raw `Collection`                   | shell-like access to raw driver     | caller after collection call |
| `GridFSBucket.find(...)`                                        | `FindCursor`                       | file metadata listing               | caller                       |
| `GridFSBucket.openDownloadStream*()`                            | stream wrapper over hidden cursors | file download                       | wrapper / stream             |

These mappings are explicit in the driver, ORM, GridFS, and package-barrel source: `Collection.find()` and `Collection.aggregate()` construct raw cursor classes; `Collection.findOne()` creates a temporary cursor and closes it; `Db.aggregate()` reuses `AggregationCursor`; `ChangeStream` wraps an underlying aggregation cursor; `Model.native()` returns the cached raw `Collection`; `Model.find(filter)` routes to raw driver mode; `Mongo` returns a raw `Collection`; and GridFS download helpers create and consume cursors internally.

> **Tip**
> If you need database changes as events, use `ChangeStream`. If you need ordinary query results, use a plain cursor. If you need exactly one document, use `findOne()` rather than manually owning a one-shot cursor path.

---

### **3. Source-Proven Rules You Can Rely On**

#### **3.1 Cursor construction is lazy**

Creating a `FindCursor` or `AggregationCursor` does not run a command immediately. The first command runs only when the cursor is consumed through `next()`, `hasNext()`, async iteration, `toArray()`, or `forEach()`. `Collection.find()` and `Collection.aggregate()` only construct the cursor object; `_initialize()` is the first true execution boundary.

#### **3.2 `next()` is the real decode boundary**

`next()` lazily initializes on first use, fetches more batches when needed, returns `null` on exhaustion, deserializes `Buffer` or iovec-backed documents only when consumed, and applies the one stored transform from `map(fn)` just before returning the value.

#### **3.3 `hasNext()` is not local-only**

`hasNext()` initializes lazily, returns `true` if the current local batch still has unread items, and otherwise can trigger `_getMore()` when a live server cursor ID still exists. Treat it as a potential I/O method, not as a pure in-memory check.

#### **3.4 `count()` and `size()` are separate commands**

`FindCursor.count()` builds and executes a standalone `count` command, and `size()` is exactly `count(true)`. They are not derived from already-buffered cursor documents. That matters in both performance expectations and session/transaction reasoning.

#### **3.5 `ChangeStream` is the evented abstraction**

`ChangeStream` supports both async iteration and EventEmitter-style delivery, initializes an underlying `AggregationCursor` based on collection, DB, or client scope, updates `resumeToken`, emits `change`, emits `error`, and emits `close`. This is the supported evented path; plain cursors are traversal primitives, not the documented event-delivery abstraction.

#### **3.6 `Model.native()` and `Mongo` are real raw-driver escape hatches**

`Model.native()` returns the raw cached `Collection`, and `Mongo` effectively returns `client.db(dbName).collection(collectionName)`. Those are not alternate cursor engines; they route back into the same `Collection.find()` / `Collection.aggregate()` cursor paths documented in this module.

#### **3.7 GridFS is a hidden cursor consumer**

`GridFSBucket.openDownloadStream()` verifies file metadata and then iterates chunk documents with a hidden cursor. `openDownloadStreamByName()` uses a temporary `fileCursor` to resolve the selected revision, closes it, then opens the chunk cursor. So `cursor.js` is also part of RawMongo’s file-download path, even when the application never touches a cursor object directly.

---

### **4. Rules You Must *Not* Assume**

| Assumption                                                       | Actual source-backed reality                                                                                                                                                                                                                  |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FindCursor` / `AggregationCursor` are top-level package exports | The shown top-level barrel exports `MongoClient`, `Db`, `Collection`, `Admin`, ORM classes, BSON types, and `GridFSBucket`, but not the cursor classes themselves.                                                                            |
| `cursor.isClosed()` is a reliable method call                    | The instance stores `this.isClosed = false` and also defines `isClosed() { return this.isClosed; }`, so the field shadows the method on normal instances.                                                                                     |
| `close()` is fully terminal before first use                     | `next()` and `hasNext()` initialize before they consult the local closed state, so a never-executed cursor can still initialize later in this snapshot if reused incorrectly.                                                                 |
| `rewind()` cleans up a live server cursor                        | `rewind()` resets only local state (`executed`, `id`, `batch`, `_batchIndex`) and does not send `killCursors`.                                                                                                                                |
| `clone()` fully preserves behavior                               | `FindCursor.clone()` copies options and modifiers, and `AggregationCursor.clone()` copies options and the pipeline array, but `_transform` from `map(fn)` is not copied in this implementation.                                               |
| `itcount()` counts documents regardless of transforms            | `itcount()` increments while `await this.next()` is truthy, so falsy transformed values can stop the count early.                                                                                                                             |
| `noCursorTimeout` survives aggregate builder shaping             | `_buildAggCommand()` explicitly strips `noCursorTimeout` from aggregation options in this file.                                                                                                                                               |
| Cursor-level `explain()` is confirmed here                       | `Collection.explain()` and model/query-builder explain helpers delegate to `cursor.explain(...)`, but the reviewed `cursor.js` surface does not visibly define `explain()`. Treat that as a compatibility seam that still needs verification. |

> **Warning**
> The `explain()` seam is the one remaining cross-module uncertainty that should stay explicitly marked until verified across the wider codebase.

---

### **5. Shortest Safe Patterns**

#### **5.1 Raw streaming from a collection**

```js picker
const cursor = db.collection('users').find({ active: true }).batchSize(250);

try {
  for await (const doc of cursor) {
    console.log(doc.email);
  }
} finally {
  await cursor.close();
}
```

Use this when you want bounded-memory traversal and explicit early-exit cleanup. The pattern matches the module’s lazy initialization, async iteration, and best-effort close semantics.

---

#### **5.2 Evented change delivery**

```js picker
const stream = db.collection('users').watch();

stream.on('change', (change) => {
  console.log(change);
});

stream.on('error', (err) => {
  console.error(err);
});

stream.on('close', () => {
  console.log('closed');
});
```

Use this when you want emitted change events and resume-token tracking rather than ordinary query traversal. That is exactly what `ChangeStream` adds on top of `AggregationCursor`.

---

#### **5.3 ORM escape hatch back to raw cursors**

```js picker
class User extends Model {}

const emails = await User
  .native()
  .find({ active: true })
  .project({ email: 1, _id: 0 })
  .map(doc => doc.email)
  .toArray();

console.log(emails);
```

Use this when you want model-level ergonomics for collection resolution but raw driver cursor behavior for traversal and projection. `Model.native()` returns the raw `Collection` directly.

---

#### **5.4 Shell-like raw collection access**

```js picker
const users = Mongo.collection('users');
const docs = await users.find({ role: 'admin' }).limit(5).toArray();
console.log(docs);
```

Use this when you want a collection handle without going through model classes. `Mongo` is a raw collection factory, not a second cursor abstraction.

---

### **6. Final Conformance Checklist**

| Check                               | Pass condition                                                              |
| ----------------------------------- | --------------------------------------------------------------------------- |
| Need raw query traversal            | use `Collection.find()` / `Collection.aggregate()`                          |
| Need one document                   | use `findOne()`                                                             |
| Need evented change delivery        | use `watch()` / `ChangeStream`                                              |
| Need raw driver access from a model | use `Model.native()`                                                        |
| Need shell-like raw access          | use `Mongo.collection()` / `new Mongo()`                                    |
| Need safe early stop                | wrap cursor use in `try/finally` and `await cursor.close()`                 |
| Need repeatable reruns              | use a fresh cursor or `clone()`, not `rewind()` on a live cursor            |
| Need exact count semantics          | remember `count()` / `size()` are standalone commands                       |
| Reviewing aggregate options         | do not assume `noCursorTimeout` survives builder shaping                    |
| Reviewing explain paths             | verify cursor-level `explain()` support before documenting it as guaranteed |

The checklist above is consistent with the driver, ORM, watch, and GridFS integrations shown across the source snapshot, including the explicit collection/database constructors, model escape hatches, hidden GridFS cursor use, and the still-open `explain()` compatibility seam.

---

### **7. Closing Summary**

`src/rawmongo/driver/cursor.js` is best treated as RawMongo’s **canonical result-traversal engine**:

* plain cursors for normal query and aggregation results
* `ChangeStream` for evented watch behavior
* `Model.native()` and `Mongo` as raw-driver access gates
* GridFS and helper methods as hidden cursor consumers
* explicit cleanup whenever traversal may stop early
* caution around a small number of source-visible sharp edges, especially `isClosed`, `rewind()`, standalone `count()` / `size()`, and cursor-level `explain()` expectations

That is the shortest accurate way to hold the whole module in your head after reading the full documentation set.