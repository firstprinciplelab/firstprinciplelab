---
title: Method Semantics Ledger 
description: CHAPTER 14 — Method Semantics Ledger & Wrapper Call Map
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Method Semantics Ledger 
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Introduction**

This chapter is the compact “how each method actually behaves” reference for `cursor.js`.

Instead of re-explaining the whole module, it focuses on four practical questions:

1. Does the method trigger I/O?
2. Does it consume cursor results?
3. Does it mutate cursor state or only future command state?
4. Is it a raw cursor method, or is it usually reached through a wrapper such as `Collection`, `Db`, `Model`, `Mongo`, or `ChangeStream`?    

A second reason this chapter matters is packaging: in the shown `src/rawmongo/index.js` barrel, RawMongo exports `MongoClient`, `Db`, `Collection`, `Admin`, `Model`, `Mongo`, `QueryBuilder`, `Validator`, and `GridFSBucket`, but it does not visibly export `FindCursor` or `AggregationCursor`. In practice, most users reach cursor behavior through collection/database/model entry points, not through a top-level cursor import. 

---

### **2. Shared Cursor Method Ledger (`AbstractCursor`)**

#### **2.1 Core traversal methods**

| Method                     | Chainable? | Can trigger I/O? | Consumes results? | Mutates local cursor state? | Notes                                   |
| -------------------------- | ---------- | ---------------- | ----------------- | --------------------------- | --------------------------------------- |
| `[Symbol.asyncIterator]()` | n/a        | Yes              | Yes               | Yes                         | loops through `hasNext()` and `next()`  |
| `toArray()`                | No         | Yes              | Yes               | Yes                         | materializes all remaining results      |
| `forEach(fn)`              | No         | Yes              | Yes               | Yes                         | sequential, awaits callback             |
| `map(fn)`                  | Yes        | No               | No                | Yes                         | stores one transform in `_transform`    |
| `next()`                   | No         | Yes              | Yes               | Yes                         | lazy init, `getMore`, decode, transform |
| `hasNext()`                | No         | Yes              | Indirectly        | Yes                         | may fetch next batch                    |
| `close()`                  | No         | Yes              | No                | Yes                         | best-effort `killCursors`               |
| `rewind()`                 | Yes        | No               | No                | Yes                         | resets local state only                 |

This behavior is directly visible in `AbstractCursor`: async iteration uses `hasNext()` and `next()`, `toArray()` pushes every iterated item into an array, `forEach(fn)` awaits the callback for each iterated item, `map(fn)` sets `_transform`, `next()` initializes lazily and deserializes only when a document is read, `hasNext()` can call `_getMore()`, `close()` sets the closed flag and may issue `killCursors`, and `rewind()` resets local execution fields without doing network cleanup.   

#### **2.2 What each shared method *really* changes**

##### **`map(fn)`**

`map(fn)` does not create a new cursor. It mutates the current cursor by storing one transform function in `_transform`, and `next()` applies that transform after BSON deserialization. A later `map()` call overwrites the earlier one.  

##### **`next()`**

`next()` is the true hot path. It can initialize the cursor, fetch more data, clear a consumed batch, deserialize raw BSON `Buffer` values, coalesce iovec-backed BSON, and finally apply `_transform` before returning the value. It returns `null` on exhaustion.  

##### **`hasNext()`**

`hasNext()` is not a cheap status probe. If the local batch is empty and the cursor still has a live server cursor ID, it can issue `_getMore()`. That makes it part of the networked execution path, not just a local array-length check. 

##### **`close()`**

`close()` changes local state first by setting `isClosed = true`, then attempts `killCursors` only if a live cursor ID still exists. Errors in that cleanup command are ignored. 

##### **`rewind()`**

`rewind()` resets `executed`, `id`, `batch`, and `_batchIndex`, but it does not call `killCursors`. That means it is a local reset, not a full server-cursor teardown. 

> **Warning**
> `isClosed()` and `isClosed` still collide in this source snapshot: the instance stores `this.isClosed`, and the class also defines `isClosed()`. Treat `cursor.isClosed` as the reliable state shape, not `cursor.isClosed()` as a stable callable API. 

---

### **3. Shared Option Writers vs Shared Status Helpers**

#### **3.1 Option writers**

| Method                 | Writes into              | Affects first command? | Affects `getMore` body directly? | Notes                                       |
| ---------------------- | ------------------------ | ---------------------- | -------------------------------- | ------------------------------------------- |
| `batchSize(n)`         | `options.batchSize`      | Yes                    | Yes                              | used by `getMore` and aggregate cursor spec |
| `maxTimeMS(ms)`        | `options.maxTimeMS`      | Yes                    | No explicit `getMore` field here | passed into initial command                 |
| `comment(text)`        | `options.comment`        | Yes                    | No explicit `getMore` field here | passed into initial command                 |
| `collation(spec)`      | `options.collation`      | Yes                    | No explicit `getMore` field here | passed into initial command                 |
| `hint(spec)`           | `options.hint`           | Yes                    | No explicit `getMore` field here | passed into initial command                 |
| `readConcern(level)`   | `options.readConcern`    | Yes                    | No explicit `getMore` field here | string becomes `{ level }`                  |
| `readPref(mode, tags)` | `options.readPreference` | Yes                    | No explicit `getMore` field here | stored as `{ mode, tags }`                  |

All of these methods mutate `this.options` and return `this`. The builders then spread those options into the initial command, while `_getMore()` explicitly uses only `batchSize` in the command body it constructs. 

#### **3.2 Status helpers**

| Method                    | Meaning                                                      | Network I/O? |
| ------------------------- | ------------------------------------------------------------ | ------------ |
| `isClosed()` / `isClosed` | closed-state flag                                            | No           |
| `isExhausted()`           | `isClosed` plus no unread docs in local batch                | No           |
| `objsLeftInBatch()`       | remaining unread docs in current local batch                 | No           |
| `itcount()`               | consumes remaining cursor and counts truthy `next()` returns | Yes          |

`isExhausted()` and `objsLeftInBatch()` are local-state helpers only. `itcount()` is not a metadata lookup; it repeatedly calls `next()`, so it consumes the cursor and inherits all the I/O and transform behavior of `next()`. 

> **Warning**
> Because `itcount()` increments while `await this.next()` is truthy, a transform that returns `0`, `false`, `''`, or `null` can make the count stop early. 

---

### **4. `FindCursor` Method Ledger**

#### **4.1 Constructor and clone**

| Method                                            | What it stores                                                      | Deep or shallow? | Notes                      |
| ------------------------------------------------- | ------------------------------------------------------------------- | ---------------- | -------------------------- |
| `constructor(client, namespace, filter, options)` | `filter`, `options`, empty `modifiers`                              | by reference     | lazy, no command sent      |
| `clone()`                                         | same `filter`, shallow-copied `options`, shallow-copied `modifiers` | shallow          | `_transform` is not copied |

`FindCursor` adds `filter` and `modifiers` on top of `AbstractCursor`. `clone()` makes a fresh `FindCursor`, copies `options`, and copies `modifiers`, but it does not copy `_transform`. 

#### **4.2 Find-only modifiers**

| Method                | Stores into                                   | Command impact                                |
| --------------------- | --------------------------------------------- | --------------------------------------------- |
| `limit(num)`          | `modifiers.limit`                             | initial `find`, and `count(true)` when truthy |
| `sort(spec)`          | `modifiers.sort`                              | initial `find` only                           |
| `skip(num)`           | `modifiers.skip`                              | initial `find`, and `count(true)` when truthy |
| `project(spec)`       | `modifiers.projection`                        | initial `find` only                           |
| `allowDiskUse(bool)`  | `modifiers.allowDiskUse`                      | initial `find` only                           |
| `min(bounds)`         | `modifiers.min`                               | initial `find` only                           |
| `max(bounds)`         | `modifiers.max`                               | initial `find` only                           |
| `returnKey(bool)`     | `modifiers.returnKey`                         | initial `find` only                           |
| `showRecordId(bool)`  | `modifiers.showRecordId`                      | initial `find` only                           |
| `tailable(awaitData)` | `options.tailable`, maybe `options.awaitData` | initial `find` path through options           |

These methods are all chainable. `limit`, `sort`, `skip`, `projection`, and the other find-specific settings live in `modifiers`, except `tailable()`, which mutates `options` instead.  

#### **4.3 `count()` and `size()`**

`count(applySkipLimit = false)` builds a standalone `count` command from `count`, `query`, and `...this.options`, then conditionally adds `limit` and `skip` when `applySkipLimit` is truthy and those modifier values are truthy. `size()` is exactly `count(true)`. Neither method reads buffered cursor documents.  

#### **4.4 `_buildFindCommand()`**

The find builder strips `session` from `options` and returns:

```js picker
{
  find: collName,
  filter: this.filter,
  ...this.modifiers,
  ...commandOptions
}
```

That means raw option keys are spread after modifiers and can override modifier-generated values when keys overlap. 

---

### **5. `AggregationCursor` Method Ledger**

#### **5.1 Constructor, clone, and modifier**

| Method                                                        | Behavior                                              |
| ------------------------------------------------------------- | ----------------------------------------------------- |
| `constructor(client, namespace, pipeline = [], options = {})` | stores pipeline by reference                          |
| `clone()`                                                     | shallow-copies `pipeline` array and `options`         |
| `allowDiskUse(bool)`                                          | writes into `options.allowDiskUse` and returns `this` |

`AggregationCursor` is intentionally lightweight: pipeline storage, shallow clone support, and one aggregate-specific modifier. 

#### **5.2 `_buildAggCommand()`**

The aggregate builder strips `session` and `noCursorTimeout`, then builds:

```js picker
{
  aggregate: collName,
  pipeline: this.pipeline,
  cursor: { batchSize: cmdOptions.batchSize || 1000 },
  ...cmdOptions
}
```

This makes two things true:

* aggregate options are mostly option-driven rather than modifier-driven
* raw option keys such as `aggregate` or `cursor` can override earlier generated fields because `...cmdOptions` is spread last 

> **Note**
> That late spread is not theoretical. `Db.aggregate()` and `ChangeStream` rely on it for DB-level and cluster-level aggregate flows that override the generated aggregate target with `aggregate: 1`.  

---

### **6. Wrapper Call Map**

#### **6.1 Raw driver entry points**

| Wrapper API              | Returns             | Lifecycle owner |
| ------------------------ | ------------------- | --------------- |
| `Collection.find()`      | `FindCursor`        | caller          |
| `Collection.aggregate()` | `AggregationCursor` | caller          |
| `Collection.findOne()`   | document or `null`  | wrapper         |
| `Db.aggregate()`         | `AggregationCursor` | caller          |
| `Db.watch()`             | `ChangeStream`      | caller          |
| `MongoClient.watch()`    | `ChangeStream`      | caller          |

`Collection.find()` and `Collection.aggregate()` are the main explicit cursor constructors. `Collection.findOne()` builds a cursor, reads one value with `next()`, then closes it before returning. `Db.aggregate()` reuses `AggregationCursor` with namespace `.1` and `aggregate: 1`. `Db.watch()` and `MongoClient.watch()` return `ChangeStream`, not raw cursors.   

#### **6.2 ORM and shell-style access**

| Wrapper API                                  | Returns          | Cursor relation                            |
| -------------------------------------------- | ---------------- | ------------------------------------------ |
| `Model.native()`                             | raw `Collection` | direct escape hatch to raw cursor APIs     |
| `Model.find(filter)`                         | raw `FindCursor` | filter-object path delegates to collection |
| `Mongo.collection(name)` / `new Mongo(name)` | raw `Collection` | indirect gateway to cursor APIs            |

`Model.native()` returns the cached raw `Collection`, and `Mongo` is effectively a collection factory that resolves `client.db(dbName).collection(collectionName)`. That means both APIs lead back into the same raw cursor engine described in `cursor.js`.  

#### **6.3 `ChangeStream` as the cursor wrapper**

`ChangeStream` initializes an underlying `AggregationCursor` based on parent type, delegates `next()`, `hasNext()`, and async iteration to that cursor, tracks `resumeToken`, emits `change` and `error` during streaming, and emits `close` when closed. It is the official evented wrapper over cursor behavior.  

---

### **7. Cross-Module Seam to Keep Visible**

`Collection.explain(verbosity)` creates a cursor and then calls `cursor.explain(verbosity)` for both `find()` and `aggregate()`, while `count()` explain is executed as a standalone command. In the reviewed `cursor.js` surface here, `explain()` is not visibly implemented on `AbstractCursor`, `FindCursor`, or `AggregationCursor`. That remains a compatibility seam to verify across the wider codebase before documenting cursor-level `explain()` as guaranteed.  

---

### **8. Quick Decision Grid**

| Need                                              | Best path                                       |
| ------------------------------------------------- | ----------------------------------------------- |
| Stream query results lazily                       | `Collection.find()` or `Collection.aggregate()` |
| Get one document safely                           | `Collection.findOne()`                          |
| Work from a model but drop to raw driver behavior | `Model.native()`                                |
| Use shell-like raw collection access              | `Mongo.collection()` / `new Mongo()`            |
| Watch change events                               | `watch()` / `ChangeStream`                      |
| Count using cursor filter shape                   | `FindCursor.count()` / `size()`                 |
| Re-run same query shape                           | `clone()` or create a fresh cursor              |

That grid follows directly from the exported package surface, the collection/database constructors, the model escape hatch, the Mongo collection factory, and the dedicated change-stream wrapper.      

---

### **9. Summary**

This chapter reduces `cursor.js` to its most actionable method-level truths:

* `next()` and `hasNext()` are real execution methods, not passive accessors.
* `toArray()` and `forEach()` consume the remaining cursor.
* `map(fn)` mutates the current cursor by installing one transform.
* shared option writers mutate `options`; find-only modifiers mostly mutate `modifiers`.
* `count()` and `size()` are standalone helper commands, not reflections of buffered state.
* `Model.native()` and `Mongo` are access paths back into the same cursor engine.
* `ChangeStream` is the wrapper that adds event delivery around an underlying `AggregationCursor`.
* cursor-level `explain()` is still the one visible cross-module seam that needs explicit verification in this source snapshot.      
