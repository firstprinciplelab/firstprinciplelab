---
title: Extension Seams
description: CHAPTER 15 — Extension Seams, Safe Customization Patterns & Maintainer Playbook
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Extension Seams
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Introduction**

This chapter focuses on the safest ways to build **on top of** `src/rawmongo/driver/cursor.js` without turning internal behavior into accidental public contract.

That distinction matters because, in this source snapshot, RawMongo’s top-level package barrel exports `MongoClient`, `Db`, `Collection`, `Admin`, `Model`, `Mongo`, `QueryBuilder`, `Validator`, and `GridFSBucket`, but it does **not** visibly re-export `FindCursor` or `AggregationCursor`. In normal application code, cursor behavior is therefore reached through `Collection`, `Db`, `Model`, `Mongo`, and `ChangeStream`, not through a top-level cursor export. 

It also matters because `cursor.js` has a very specific internal design: `AbstractCursor` owns lazy execution, batching, async iteration, and lazy BSON decode, while `FindCursor` and `AggregationCursor` only add command-shaping behavior on top. That makes some forms of extension safe, and others brittle.  

---

### **2. Where Extension Is Safe vs Risky**

#### **2.1 Extension seam map**

| Goal                                 | Best seam                                                 | Why it is safe                                            | Riskier alternative                                                |
| ------------------------------------ | --------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------ |
| Add a convenience read helper        | Wrap `Collection.find()` / `aggregate()`                  | stable entry points already return the right cursor types | subclassing `AbstractCursor` directly                              |
| Add a one-shot helper                | Copy the `findOne()` ownership pattern                    | helper creates cursor, consumes it, closes it             | returning a partially consumed cursor                              |
| Add batched processing               | Copy the `chunk()` ownership pattern                      | wrapper owns early-close logic explicitly                 | assuming loop exit cleans up automatically                         |
| Add evented database-change handling | Use `ChangeStream`                                        | already wraps `AggregationCursor` and emits events        | inventing cursor lifecycle events on plain cursors                 |
| Add DB-level aggregate helpers       | Reuse `Db.aggregate()`                                    | already handles the `aggregate: 1` override pattern       | hand-rolling DB-level aggregate commands in application code       |
| Add raw access from ORM code         | Use `Model.find(filter)` or `Model.native()` style access | RawMongo already supports driver-mode pass-throughs       | duplicating collection resolution logic                            |
| Add shell-like raw access            | Use `Mongo.collection()` / `new Mongo()`                  | returns raw `Collection` directly                         | exposing internal cursor constructors as first-class shell helpers |

These seams are visible in the adjacent modules: `Collection.find()` and `Collection.aggregate()` construct cursors, `Collection.findOne()` owns a temporary cursor, `Collection.chunk()` owns early-stop cleanup, `Db.aggregate()` reuses `AggregationCursor`, `ChangeStream` wraps `AggregationCursor`, `Model.find(filter)` delegates to raw collection `find()`, and `Mongo` returns a raw `Collection`.    

---

### **3. Prefer Composition Over Cursor Subclassing**

#### **3.1 Why direct subclassing is brittle in this file**

`AbstractCursor._initialize()` does not use a generic polymorphic builder contract. It starts from `this.initCommand`, then hard-switches to `_buildFindCommand()` only when the instance is a `FindCursor`, or `_buildAggCommand()` only when it is an `AggregationCursor`. That means builder selection is tied to explicit `instanceof` checks, not to a broader public subclass extension point. 

##### **Practical consequence**

If you create a brand-new custom cursor subclass and expect it to “just work” as a first-class cursor type, you are depending on internal mechanics that were not designed as a public plugin API.

#### **3.2 Safer composition model**

Instead of creating new cursor classes, build helpers that do one of these:

* construct a normal `FindCursor` or `AggregationCursor` through `Collection` / `Db`
* fully own traversal and cleanup inside the helper
* or return the raw cursor unchanged and document that the caller owns lifecycle

That approach matches how RawMongo’s own wrappers are written. `Collection.findOne()` creates a cursor, reads one result, and closes it. `Collection.chunk()` consumes a cursor internally and closes it on early stop. `ChangeStream` wraps an `AggregationCursor` instead of modifying cursor internals directly.  

> **Tip**
> Treat `cursor.js` as a traversal engine to compose around, not as a subclass framework to extend freely.

---

### **4. Source-Backed Customization Patterns**

#### **4.1 Pattern A — Helper owns the cursor completely**

This is the safest wrapper style when your helper should return a final value instead of a live cursor.

```js picker
async function firstMatching(collection, filter, options = {}) {
  const cursor = collection.find(filter, options).limit(1);

  try {
    return await cursor.next();
  } finally {
    await cursor.close();
  }
}
```

##### **Why this pattern is source-aligned**

It mirrors `Collection.findOne()`, which creates a cursor, applies `limit(1)`, reads `next()`, then closes the cursor before returning.  

---

#### **4.2 Pattern B — Helper returns a raw cursor unchanged**

Use this when the caller should keep full control over traversal, batching, and cleanup.

```js picker
function recentUsers(collection) {
  return collection
    .find({ active: true })
    .sort({ _id: -1 })
    .limit(50);
}
```

##### **Why this pattern is source-aligned**

`Collection.find()` and `Collection.aggregate()` are already the standard raw entry points that construct `FindCursor` and `AggregationCursor` directly. 

---

#### **4.3 Pattern C — Helper owns batched traversal**

This is the right model when your wrapper accepts a callback and does not return a cursor.

```js picker
async function processInBatches(collection, size, callback) {
  const cursor = collection.find();
  let batch = [];

  for await (const doc of cursor) {
    batch.push(doc);
    if (batch.length === size) {
      const result = await callback(batch);
      if (result === false) {
        await cursor.close();
        return;
      }
      batch = [];
    }
  }

  if (batch.length) {
    await callback(batch);
  }
}
```

##### **Why this pattern is source-aligned**

It follows the same ownership and early-close structure used by `Collection.chunk()`.  

---

#### **4.4 Pattern D — Upgrade to `ChangeStream` instead of inventing cursor events**

If your extension goal is “emit changes,” the supported abstraction is `ChangeStream`, not plain cursors.

```js picker
const stream = collection.watch();

stream.on('change', (change) => {
  console.log(change);
});
```

##### **Why this pattern is source-aligned**

`ChangeStream` extends `EventEmitter`, initializes an underlying `AggregationCursor`, forwards iterator methods, tracks `resumeToken`, emits `change`, emits `error`, and emits `close`. Plain cursor classes inherit from `EventEmitter`, but the source-backed event delivery abstraction is `ChangeStream`.  

---

### **5. Maintainable Seams Already Used by RawMongo**

#### **5.1 DB-level aggregate reuse is already a first-class pattern**

`Db.aggregate()` creates an `AggregationCursor` with namespace `${databaseName}.1` and `{ ...options, aggregate: 1 }`. `ChangeStream` uses the same override pattern for DB-level and cluster-level watch setup. That means the module already relies on **composition plus option override**, not on special extra cursor subclasses for each scope.  

#### **5.2 ORM driver-mode pass-through is already a first-class pattern**

`Model.find(arg, options)` is explicitly dual-mode:

* string / `ObjectId` → ORM query path
* filter object → raw driver `FindCursor`

That means RawMongo already treats “raw cursor access from the model layer” as a supported composition pattern, not as an escape hatch hack.  

#### **5.3 `Mongo` is already a collection factory, not a competing cursor API**

`Mongo` returns `client.db(dbName).collection(collectionName)`. It is a shell-like access seam into the same raw `Collection` API that builds `FindCursor` and `AggregationCursor`. 

---

### **6. What Changes Maintainers Must Preserve**

#### **6.1 Preserve the lazy execution boundary**

`next()` and `hasNext()` lazily trigger `_initialize()`, and `_initialize()` builds the command only on first consumption. That behavior is central to how the cursor layer works and should not be broken by convenience patches. 

#### **6.2 Preserve the lazy BSON decode boundary**

`next()` performs BSON deserialization only when a document is actually consumed, and it supports both raw `Buffer` entries and iovec-backed lazy document views. That decode boundary is part of the performance design of this file. 

#### **6.3 Preserve session forwarding through `executeCommand()`**

`_initialize()` and `_getMore()` pass execution options into `client.executeCommand(...)`, and `MongoClient.executeCommand()` is the layer that injects `$db`, `lsid`, `txnNumber`, `autocommit`, and `startTransaction` when `options.session` exists. `ClientSession.startTransaction()` and transaction helpers are designed around that execution-options path.   

#### **6.4 Preserve the aggregate override order if DB-level/cluster-level reuse must continue**

`AggregationCursor._buildAggCommand()` spreads `...cmdOptions` after the generated `aggregate` and `cursor` fields, and `Db.aggregate()` / `ChangeStream` rely on that to override the target with `aggregate: 1`. Changing that spread order would alter working integration behavior outside `cursor.js` itself.   

#### **6.5 Preserve wrapper-owned cleanup behavior**

`findOne()` owns its temporary cursor lifecycle, `chunk()` owns its callback-loop lifecycle, and `ChangeStream.close()` owns underlying cursor closure. These patterns are consistent and should remain consistent if new helpers are added.   

---

### **7. What Should Stay Internal**

#### **7.1 Internal-state surfaces that should not become public contract**

| Internal detail                           | Why it should stay internal                 |
| ----------------------------------------- | ------------------------------------------- |
| `batch` / `_batchIndex`                   | local traversal state only                  |
| `_bsonSlab` / `_bsonSlabOffset`           | scratch allocation optimization             |
| `__iovec === 1`                           | protocol-to-cursor lazy BSON marker         |
| `initCommand`                             | internal command escape hatch               |
| namespace tricks like `.1` or `'admin.1'` | integration technique, not primary user API |

These fields and shapes are visible in the implementation, but they are not stable end-user contracts. They exist to support lazy BSON decode, DB-level aggregate reuse, and internal command selection.   

#### **7.2 One compatibility seam that should still not be documented as guaranteed**

`Collection.explain(verbosity)` and `QueryBuilder.explain(verbosity)` both build a cursor and then call `cursor.explain(verbosity)`, but the reviewed `cursor.js` surface in this snapshot does not visibly define `explain()` on `AbstractCursor`, `FindCursor`, or `AggregationCursor`. Until that is verified or implemented explicitly, extensions should not build new public features that assume cursor-level `explain()` is guaranteed.  

> **Warning**
> This is the clearest cross-module seam where wrapper expectations currently outrun what `cursor.js` itself visibly proves.

---

### **8. Safe Checklist for Extension Authors**

#### **8.1 Application/helper authors**

| Do this                                                         | Avoid this                                                 |
| --------------------------------------------------------------- | ---------------------------------------------------------- |
| wrap `Collection.find()` / `aggregate()`                        | subclass `AbstractCursor` directly                         |
| own cleanup if your helper stops early                          | assume loop exit cleans up automatically                   |
| use `ChangeStream` for events                                   | invent event semantics on plain cursors                    |
| use `Db.aggregate()` for DB-scoped aggregate helpers            | rebuild the `aggregate: 1` trick in app code unnecessarily |
| use `Model.find(filter)` or `Mongo.collection()` for raw access | duplicate client/db/collection resolution logic            |

#### **8.2 Maintainers patching `cursor.js`**

| Preserve                               | Why                                        |
| -------------------------------------- | ------------------------------------------ |
| lazy initialization in `_initialize()` | core cursor contract                       |
| lazy decode in `next()`                | core performance contract                  |
| execute-options session forwarding     | transaction/session correctness            |
| aggregate override compatibility       | DB-level aggregate and change-stream reuse |
| wrapper-owned close patterns           | predictable resource ownership             |

---

### **9. Summary**

The safest way to extend `src/rawmongo/driver/cursor.js` is **not** to treat it as a generic subclass framework. The safer and more source-aligned approach is:

* compose around `Collection.find()` and `Collection.aggregate()`
* own cursor lifecycle explicitly when a helper consumes the cursor internally
* use `ChangeStream` when the problem is event delivery
* reuse `Db.aggregate()` for DB-level aggregate helpers
* treat ORM raw-driver paths and `Mongo` as official gateways back into the same cursor engine
* keep internal batching/decode structures internal
* and avoid promising cursor-level `explain()` until that contract is explicit in `cursor.js` itself.      

That is the maintainable extension story the current RawMongo source actually supports.