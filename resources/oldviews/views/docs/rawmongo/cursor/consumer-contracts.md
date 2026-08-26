---
title: Formal Consumer Contracts
description: CHAPTER 20 — Formal Consumer Contracts, Support Tiers & Stability Boundaries
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Formal Consumer Contracts
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Introduction**

This chapter defines the practical support contract for `src/rawmongo/driver/cursor.js`: which behaviors are safe for application code, which behaviors are intended for RawMongo internals, and which source-visible details should remain unstable even though they are observable.

The distinction matters because RawMongo exposes cursor behavior through several layers. The top-level package barrel visibly exports `MongoClient`, `Db`, `Collection`, `Admin`, `Model`, `Mongo`, `QueryBuilder`, `Validator`, BSON utilities, and `GridFSBucket`, but it does **not** visibly re-export `FindCursor` or `AggregationCursor`. Normal consumers therefore reach cursor behavior through `Collection`, `Db`, ORM escape hatches, `Mongo`, `ChangeStream`, or GridFS helpers rather than through top-level cursor imports. 

---

### **2. Contract Tier Model**

#### **2.1 Stability tiers**

| Tier                                       | Meaning                                                      | Examples                                                                |
| ------------------------------------------ | ------------------------------------------------------------ | ----------------------------------------------------------------------- |
| **Tier 1 — Public consumer contract**      | Safe to document for application developers                  | `collection.find()`, async iteration, `next()`, `toArray()`, `close()`  |
| **Tier 2 — Public but sharp-edged**        | Usable, but must be documented with caveats                  | `count()`, `size()`, `rewind()`, `map(fn)`, raw option overrides        |
| **Tier 3 — Internal integration contract** | RawMongo modules rely on it, but application code should not | `aggregate: 1` override for DB/cluster aggregation                      |
| **Tier 4 — Implementation detail**         | Observable in code, not stable API                           | `batch`, `_batchIndex`, `_bsonSlab`, `__iovec`                          |
| **Tier 5 — Compatibility seam / defect**   | Current behavior should not be promoted as a stable contract | `isClosed` field/method collision, cursor-level `explain()` uncertainty |

This tier model follows the source layout: `Collection` and `Db` construct cursors, `cursor.js` owns cursor traversal and command shaping, `MongoClient.executeCommand()` owns transport/session injection, and `ChangeStream` wraps an aggregation cursor for evented delivery.    

---

### **3. Tier 1 — Public Consumer Contract**

#### **3.1 Supported construction paths**

Application code should normally obtain cursor behavior through these APIs:

| API                                       | Contract                               | Notes                         |
| ----------------------------------------- | -------------------------------------- | ----------------------------- |
| `Collection.find(filter, options)`        | returns a `FindCursor`                 | caller owns lifecycle         |
| `Collection.aggregate(pipeline, options)` | returns an `AggregationCursor`         | caller owns lifecycle         |
| `Db.aggregate(pipeline, options)`         | returns an `AggregationCursor`         | DB-level aggregate path       |
| `GridFSBucket.find(filter, options)`      | returns a file metadata `FindCursor`   | delegates to files collection |
| `Model.native().find(...)`                | returns raw collection cursor behavior | ORM escape hatch              |
| `Mongo.collection(name).find(...)`        | returns raw collection cursor behavior | shell-like collection access  |

`Collection.find()` constructs `new FindCursor(...)`, `Collection.aggregate()` constructs `new AggregationCursor(...)`, `Collection.findOne()` creates and closes a temporary cursor internally, and `Collection.watch()` returns `ChangeStream` instead of a plain cursor. 

#### **3.2 Supported consumption paths**

| Consumption API         | Contract                                                                            |
| ----------------------- | ----------------------------------------------------------------------------------- |
| `for await...of cursor` | consumes cursor lazily through `hasNext()` and `next()`                             |
| `cursor.next()`         | returns the next value, or `null` on exhaustion                                     |
| `cursor.hasNext()`      | returns whether another value is available, but may perform I/O                     |
| `cursor.toArray()`      | consumes all remaining values into an array                                         |
| `cursor.forEach(fn)`    | sequentially awaits `fn(doc)` for every remaining value                             |
| `cursor.close()`        | closes local cursor state and best-effort sends `killCursors` when a live ID exists |

`AbstractCursor` implements async iteration, `toArray()`, `forEach(fn)`, `map(fn)`, `next()`, BSON/iovec lazy decode, `hasNext()`, and lifecycle helpers. 

#### **3.3 Supported option writers**

The shared option writers are public cursor conveniences:

```js picker
cursor
  .batchSize(250)
  .maxTimeMS(1000)
  .comment('report-scan')
  .collation({ locale: 'en' })
  .hint({ createdAt: 1 })
  .readConcern('majority')
  .readPref('primary');
```

These methods mutate `this.options` and return `this`. Their exact server acceptance still depends on the command being executed, but the cursor-level behavior is source-visible and chainable. 

---

### **4. Tier 2 — Public but Sharp-Edged Contract**

#### **4.1 `map(fn)`**

`map(fn)` is public and chainable, but it is a **single transform slot**, not a transform pipeline. It stores `fn` in `_transform`, and `next()` applies that transform after lazy BSON deserialization. A later `map()` call overwrites the earlier transform. 

```js picker
const emails = await users
  .find({ active: true })
  .project({ email: 1, _id: 0 })
  .map(doc => doc.email)
  .toArray();
```

> **Warning**
> Do not assume `map()` composes multiple transforms.

#### **4.2 `count()` and `size()`**

`FindCursor.count()` is public, but it is a separate command path. It builds a standalone `count` command from `count`, `query`, and `...this.options`; `size()` is exactly `count(true)`. Neither method counts already-buffered cursor documents. 

```js picker
const cursor = users.find({ active: true }).skip(20).limit(10);

const totalMatching = await cursor.count();
const currentPageSize = await cursor.size();
```

> **Warning**
> The main iteration path passes execution options into `MongoClient.executeCommand(...)`, where session and transaction metadata are injected. `count()` calls `executeCommand(dbName, cmd)` without the same third-argument execution-options flow in this snapshot.  

#### **4.3 `rewind()`**

`rewind()` is public, but it resets local cursor state only. It does not send `killCursors`. That makes it unsafe as a general “rerun this cursor” tool after execution has already started. 

Preferred:

```js picker
const base = users.find({ active: true }).sort({ createdAt: -1 });

const page1 = await base.clone().limit(10).toArray();
const page2 = await base.clone().skip(10).limit(10).toArray();
```

#### **4.4 Raw option overrides**

Find and aggregate builders spread raw options late. `FindCursor._buildFindCommand()` spreads `...this.modifiers` and then `...commandOptions`; `AggregationCursor._buildAggCommand()` creates generated fields and then spreads `...cmdOptions`. This is powerful, but it allows constructor option keys to override generated fields and fluent modifiers. 

```js picker
collection.find({}, { limit: 100 }).limit(5);
// Effective command uses limit: 100 because options spread after modifiers.
```

> **Tip**
> Use fluent methods for ordinary configuration. Use overlapping raw command keys only when intentionally exercising a low-level override.

---

### **5. Tier 3 — Internal Integration Contract**

#### **5.1 Aggregate target override**

`Db.aggregate()` and `ChangeStream` rely on `AggregationCursor` accepting command-target overrides such as `aggregate: 1`. The source shows `ChangeStream` manually constructing `AggregationCursor` instances for DB-level and cluster-level watch paths using namespaces such as `${databaseName}.1` and `admin.1`, with `{ ...options, aggregate: 1 }`. 

This is an internal RawMongo contract:

```text
Db / ChangeStream
  └── AggregationCursor(namespace ending in .1)
        └── options.aggregate = 1
              └── _buildAggCommand() late spread makes aggregate: 1 win
```

#### **5.2 Why this should not be promoted as ordinary user API**

Application code should prefer:

```js picker
db.aggregate(pipeline, options);
client.watch(pipeline, options);
db.watch(pipeline, options);
collection.watch(pipeline, options);
```

rather than manually constructing aggregation cursors with namespace tricks. The `.1` and `admin.1` patterns are integration mechanisms used by RawMongo internals, not an ergonomic public construction API.  

---

### **6. Tier 4 — Implementation Details**

#### **6.1 Local traversal fields**

These fields are visible on cursor instances but should not be used as stable application logic:

| Field                           | Current purpose                        |
| ------------------------------- | -------------------------------------- |
| `id`                            | server cursor ID                       |
| `batch`                         | current local batch                    |
| `_batchIndex`                   | offset inside current local batch      |
| `executed`                      | whether `_initialize()` ran            |
| `_transform`                    | internal transform from `map(fn)`      |
| `_bsonSlab` / `_bsonSlabOffset` | scratch buffer state for iovec merging |

The constructor initializes these fields directly, and `next()`, `_initialize()`, `_getMore()`, `close()`, and `rewind()` mutate them as the cursor moves through its lifecycle. 

#### **6.2 Lazy BSON marker shape**

`next()` treats a document as lazy raw BSON when it is a `Buffer`, or when it is an iovec marker object with `__iovec === 1`. That marker shape is an internal protocol-to-cursor boundary, not a public document format. 

Do not write application code like this:

```js picker
if (doc.__iovec === 1) {
  // Do not depend on this marker in application code.
}
```

The cursor owns that decode boundary.

---

### **7. Tier 5 — Compatibility Seams and Defects**

#### **7.1 `isClosed` shape**

The constructor assigns `this.isClosed = false`, while the class also defines an `isClosed()` method. In normal JavaScript instance lookup, the instance field shadows the prototype method. Therefore, `cursor.isClosed` is the source-visible runtime state, while `cursor.isClosed()` should not be promoted as reliable in this snapshot. 

```js picker
// Safer in this snapshot:
if (cursor.isClosed) {
  return;
}
```

#### **7.2 Pre-execution `close()` reuse**

`next()` and `hasNext()` initialize before they meaningfully enforce closed-state behavior. Because `close()` sets the local closed flag but does not prevent `_initialize()` from being called later on a never-executed cursor, application code should treat closed cursors as terminal by convention, even where the file does not fully enforce that. 

```js picker
await cursor.close();

// Do not reuse this cursor.
```

#### **7.3 Cursor-level `explain()`**

Adjacent wrappers expect cursor-level `explain(...)` in some paths, but the reviewed `cursor.js` surface does not visibly define it. This should remain marked `⚠️ Needs verification` until implemented or proven elsewhere in the runtime. 

---

### **8. Formal Support Matrix**

#### **8.1 Supported for application code**

| Behavior                              | Supported?            | Notes                                |
| ------------------------------------- | --------------------- | ------------------------------------ |
| `collection.find()`                   | ✅ Yes                 | normal `FindCursor` entry            |
| `collection.aggregate()`              | ✅ Yes                 | normal `AggregationCursor` entry     |
| `db.aggregate()`                      | ✅ Yes                 | DB-level wrapper                     |
| async iteration                       | ✅ Yes                 | built into `AbstractCursor`          |
| `next()` / `hasNext()`                | ✅ Yes                 | may perform I/O                      |
| `toArray()` / `forEach()`             | ✅ Yes                 | consume remaining cursor             |
| `close()`                             | ✅ Yes                 | explicit cleanup                     |
| `map(fn)`                             | ✅ Yes, with caveat    | single transform slot                |
| `count()` / `size()`                  | ✅ Yes, with caveat    | standalone command path              |
| `rewind()`                            | ⚠️ Use carefully      | local reset only                     |
| direct use of `batch` / `_batchIndex` | ❌ No                  | implementation detail                |
| direct use of iovec marker shape      | ❌ No                  | implementation detail                |
| manual namespace override tricks      | ❌ No                  | internal integration pattern         |
| cursor-level `explain()`              | ⚠️ Needs verification | wrapper expectation, not proven here |

---

### **9. Consumer Compliance Profiles**

#### **9.1 Safe application profile**

A safe application uses cursors like this:

```js picker
const cursor = collection
  .find({ active: true })
  .project({ email: 1, _id: 0 })
  .batchSize(250);

try {
  for await (const doc of cursor) {
    await handle(doc);
  }
} finally {
  await cursor.close();
}
```

This profile relies only on Tier 1 and Tier 2 documented behavior: collection construction, fluent modifiers, async iteration, and explicit cleanup.

#### **9.2 Safe wrapper profile**

A safe wrapper either returns the cursor untouched:

```js picker
function recentUsers(collection) {
  return collection.find({ active: true }).sort({ createdAt: -1 });
}
```

or owns the cursor completely:

```js picker
async function firstUser(collection, filter) {
  const cursor = collection.find(filter).limit(1);

  try {
    return await cursor.next();
  } finally {
    await cursor.close();
  }
}
```

This mirrors RawMongo’s own `findOne()` pattern, where the collection helper creates a cursor, reads one result, closes it, and returns the document. 

#### **9.3 Safe maintainer profile**

A safe maintainer preserves:

* lazy first execution
* lazy BSON decode
* `getMore` batch replacement
* `Collection.find()` and `Collection.aggregate()` construction
* `Db.aggregate()` and `ChangeStream` aggregate override compatibility
* session injection through `MongoClient.executeCommand(...)`
* wrapper-owned cleanup in helper methods

`MongoClient.executeCommand()` is the layer that adds `$db`, handles session/transaction fields when `options.session` exists, executes against a pooled connection, and releases that connection in `finally`. 

---

### **10. Contract Breach Examples**

#### **10.1 Application breach: using internal state as logic**

```js picker
if (cursor.batch.length === 0) {
  // Incorrect: this only describes local batch state.
}
```

Use `hasNext()` instead, knowing it may perform I/O.

#### **10.2 Wrapper breach: hiding a cursor but not closing it**

```js picker
async function badFirst(collection, filter) {
  const cursor = collection.find(filter).limit(1);
  return cursor.next(); // Missing close.
}
```

Correct:

```js picker
async function goodFirst(collection, filter) {
  const cursor = collection.find(filter).limit(1);

  try {
    return await cursor.next();
  } finally {
    await cursor.close();
  }
}
```

#### **10.3 Maintainer breach: changing aggregate spread order casually**

Changing `_buildAggCommand()` so raw `aggregate: 1` no longer overrides the generated aggregate target can break `Db.aggregate()` and `ChangeStream` DB/cluster watch setup. The source shows those wrappers depend on `AggregationCursor` with `aggregate: 1`. 

---

### **11. Review Checklist for Contract Safety**

| Question                                                                                                       | Required answer                                          |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Does this code use only `Collection`, `Db`, `Model.native()`, `Mongo`, `ChangeStream`, or GridFS public paths? | Prefer yes                                               |
| Does this code close cursors it owns?                                                                          | Must be yes                                              |
| Does this code break early from iteration?                                                                     | Add `finally { await cursor.close(); }`                  |
| Does this code inspect `batch`, `_batchIndex`, or iovec markers?                                               | Should be no                                             |
| Does this code rely on `cursor.isClosed()` being callable?                                                     | Should be no in this snapshot                            |
| Does this code call cursor-level `explain()`?                                                                  | Verify runtime support first                             |
| Does this patch change aggregate option spread order?                                                          | Must test `Db.aggregate()` and `ChangeStream`            |
| Does this patch change execution options?                                                                      | Must test session and transaction behavior               |
| Does this patch change `count()` / `size()`?                                                                   | Must test both standalone and session-sensitive behavior |

---

### **12. Summary**

The stable consumer contract for `cursor.js` is intentionally narrow:

* get cursors from `Collection`, `Db`, `Model.native()`, `Mongo`, or GridFS helpers
* consume them with async iteration, `next()`, `hasNext()`, `toArray()`, or `forEach()`
* configure them with documented fluent methods
* close them explicitly when traversal may stop early
* use `ChangeStream` for evented change delivery
* treat direct local state, namespace tricks, iovec markers, and aggregate override mechanics as internal

The support boundary is just as important as the API surface. `cursor.js` is safe and predictable when used as RawMongo’s result-traversal engine. It becomes fragile when application code depends on its private batching fields, accidental closed-state shape, or internal command-override tricks.