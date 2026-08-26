---
title: Reference Appendix
description: CHAPTER 10 — Reference Appendix & Quick Lookup
section: rawmongo-collection
docPath: rawmongo-collection
category: Reference Appendix 
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---
*(Production-Grade, Enterprise-Level Documentation)*

---


This appendix condenses the module into one fast lookup chapter: what `Collection` is, how it is reached, what every public member returns, which methods are raw vs normalized vs cursor-backed, and which behaviors should be treated as compatibility shims rather than modern stable driver surface. `Collection` is exported from the package root, created directly by `Db.collection(name, options)`, returned by `Mongo` as a raw driver collection handle, bridged into `QueryBuilder` by `table()` / `query()`, and bridged into `ChangeStream` by `watch()`.     

### **1. Module Identity Card**

| Field                | Value                                                             | Notes                                               |
| -------------------- | ----------------------------------------------------------------- | --------------------------------------------------- |
| Module path          | `src/rawmongo/driver/collection.js`                               | Core driver-layer module                            |
| Public export        | `Collection`                                                      | Exported from package index                         |
| Layer                | Driver / collection handle                                        | Below `Model`, above raw command transport          |
| Created by           | `Db.collection(name, options)`                                    | Lightweight object construction                     |
| Also returned by     | `new Mongo(name, options)` / `Mongo.collection(name)`             | Raw collection factory                              |
| Bridges to           | `FindCursor`, `AggregationCursor`, `ChangeStream`, `QueryBuilder` | Read, watch, and fluent-query integration           |
| Owns connections?    | No                                                                | Transport ownership stays with `MongoClient` / pool |
| Primary stored state | `db`, `collectionName`, `options`                                 | Minimal handle state                                |

The constructor only stores `db`, `collectionName`, and `options`; `client` and `dbName` are getters; `execute()` forwards command execution to `db.client.executeCommand(...)`. 

---

### **2. Return-Type Legend**

Use this shorthand when reading the appendix.

| Tag              | Meaning                                     |
| ---------------- | ------------------------------------------- |
| `doc`            | one plain document or `null`                |
| `docs[]`         | array of plain documents                    |
| `cursor`         | `FindCursor` or `AggregationCursor`         |
| `stream`         | `ChangeStream`                              |
| `builder`        | `QueryBuilder`                              |
| `raw`            | raw command result                          |
| `num`            | number                                      |
| `bool`           | boolean                                     |
| `str`            | string                                      |
| `str[]`          | array of strings                            |
| `obj`            | normalized result object                    |
| `helper`         | plain helper object returned by `explain()` |
| `legacy-builder` | `LegacyBulkBuilder` compatibility object    |

> **Note**
> `Collection` mixes return styles on purpose. Some methods return cursors, some return normalized results, some return raw command replies, and some return convenience booleans, arrays, or names.   

---

### **3. Public API Index**

#### **3.1 Core handle and read surface**

| Member                            | Kind        | Returns       | Purpose                                         | Main chapter |
| --------------------------------- | ----------- | ------------- | ----------------------------------------------- | ------------ |
| `constructor(db, name, options)`  | constructor | instance      | create collection handle                        | 2            |
| `client`                          | getter      | `MongoClient` | expose parent client                            | 2            |
| `dbName`                          | getter      | `string`      | expose parent DB name                           | 2            |
| `execute(command, options)`       | method      | `raw`         | collection-scoped command execution             | 2 / 4        |
| `find(filter, options)`           | method      | `cursor`      | lazy find cursor                                | 2            |
| `findOne(filter, options)`        | method      | `doc`         | single-document read via temporary cursor       | 2            |
| `aggregate(pipeline, options)`    | method      | `cursor`      | lazy aggregation cursor                         | 2            |
| `distinct(key, filter, options)`  | method      | `Array`       | distinct values                                 | 2            |
| `countDocuments(filter, options)` | method      | `num`         | count with filter                               | 2            |
| `estimatedDocumentCount(options)` | method      | `num`         | empty-filter count alias in this implementation | 2 / 4        |
| `watch(pipeline, options)`        | method      | `stream`      | collection-scoped change stream                 | 2            |

#### **3.2 Inserts, writes, and atomic operations**

| Member                                            | Kind   | Returns        | Purpose                     | Main chapter |
| ------------------------------------------------- | ------ | -------------- | --------------------------- | ------------ |
| `insertOne(doc, options)`                         | method | `obj`          | one-document insert         | 2            |
| `insertMany(docs, options)`                       | method | `obj`          | many-document insert        | 2            |
| `bulkWrite(operations, options)`                  | method | `obj`          | mixed write adapter         | 2 / 6        |
| `updateOne(filter, update, options)`              | method | `obj`          | single update               | 2            |
| `updateMany(filter, update, options)`             | method | `obj`          | multi update                | 2            |
| `replaceOne(filter, replacement, options)`        | method | `obj`          | single replacement          | 2            |
| `deleteOne(filter, options)`                      | method | `obj`          | single delete               | 2            |
| `deleteMany(filter, options)`                     | method | `obj`          | multi delete                | 2            |
| `remove(filter, options)`                         | method | `obj`          | deprecated delete alias     | 2            |
| `findOneAndUpdate(filter, update, options)`       | method | `doc` or `raw` | atomic update + return      | 2            |
| `findOneAndReplace(filter, replacement, options)` | method | `doc` or `raw` | atomic replacement + return | 2            |
| `findOneAndDelete(filter, options)`               | method | `doc` or `raw` | atomic delete + return      | 2            |

#### **3.3 Indexes, Atlas Search, stats, management, sharding**

| Member                                  | Kind   | Returns                            | Purpose                          | Main chapter |
| --------------------------------------- | ------ | ---------------------------------- | -------------------------------- | ------------ |
| `createIndex(keys, options)`            | method | `raw`                              | create one index                 | 3            |
| `createIndexes(indexSpecs, options)`    | method | `raw`                              | create many indexes              | 3            |
| `dropIndex(indexName, options)`         | method | `raw`                              | drop one index                   | 3            |
| `hideIndex(indexName)`                  | method | `raw`                              | hide planner usage of an index   | 3            |
| `unhideIndex(indexName)`                | method | `raw`                              | unhide index                     | 3            |
| `dropIndexes(options)`                  | method | `raw`                              | drop all indexes                 | 3            |
| `listIndexes(options)`                  | method | `Array`                            | first-batch index list           | 3            |
| `indexInformation(options)`             | method | `Object`                           | simplified index map             | 3            |
| `getIndexes()`                          | method | `Array`                            | alias for `listIndexes()`        | 3            |
| `reIndex(options)`                      | method | `raw`                              | run `reIndex`                    | 3            |
| `createSearchIndex(description)`        | method | `str`                              | create one Atlas Search index    | 3            |
| `createSearchIndexes(descriptions)`     | method | `str[]`                            | create many Atlas Search indexes | 3            |
| `dropSearchIndex(name)`                 | method | `raw`                              | drop Atlas Search index          | 3            |
| `updateSearchIndex(name, definition)`   | method | `raw`                              | update Atlas Search index        | 3            |
| `listSearchIndexes(options)`            | method | `docs[]`                           | list Atlas Search indexes        | 3            |
| `stats(options)`                        | method | `raw`                              | collection stats                 | 3            |
| `dataSize()`                            | method | `num`                              | `stats().size` helper            | 3            |
| `storageSize()`                         | method | `num`                              | `stats().storageSize` helper     | 3            |
| `totalIndexSize()`                      | method | `num`                              | `stats().totalIndexSize` helper  | 3            |
| `totalSize()`                           | method | `num`                              | storage + index bytes            | 3            |
| `isCapped(options)`                     | method | `bool`                             | capped-collection check          | 3            |
| `rename(newName, options)`              | method | `raw`                              | rename collection                | 3            |
| `renameCollection(newName, dropTarget)` | method | `raw`                              | positional rename alias          | 3            |
| `drop(options)`                         | method | `raw`                              | drop collection                  | 3            |
| `validate(options)`                     | method | `raw`                              | run `validate`                   | 3            |
| `mapReduce(map, reduce, options)`       | method | `raw`                              | run `mapReduce`                  | 3            |
| `explain(verbosity)`                    | method | `helper`                           | explain helper object            | 3            |
| `getShardDistribution()`                | method | `string` or `raw`-like shard stats | sharding summary helper          | 3            |
| `getShardVersion()`                     | method | `raw`                              | admin passthrough                | 3            |
| `analyzeShardKey(key)`                  | method | `raw`                              | admin passthrough                | 3            |
| `configureQueryAnalyzer(options)`       | method | `raw`                              | admin passthrough                | 3            |
| `latencyStats(options)`                 | method | `docs[]`                           | `$collStats.latencyStats` helper | 3            |

#### **3.4 Builder bridge, raw/legacy helpers, convenience helpers**

| Member                              | Kind   | Returns         | Purpose                          | Main chapter |
| ----------------------------------- | ------ | --------------- | -------------------------------- | ------------ |
| `table()`                           | method | `builder`       | `QueryBuilder` bridge            | 3            |
| `query()`                           | method | `builder`       | alias for `table()`              | 3            |
| `count(filter, options)`            | method | `num`           | legacy count alias               | 3            |
| `findAndModify(options)`            | method | `raw`           | raw `findAndModify` escape hatch | 3            |
| `findById(id, options)`             | method | `doc`           | lookup by `_id`                  | 3            |
| `findBy(field, value, options)`     | method | `doc`           | one-by-field helper              | 3            |
| `findAllBy(field, value, options)`  | method | `docs[]`        | many-by-field helper             | 3            |
| `findByEmail(email, options)`       | method | `doc`           | email shortcut                   | 3            |
| `findByUsername(username, options)` | method | `doc`           | username shortcut                | 3            |
| `exists(filter)`                    | method | `bool`          | presence helper                  | 3            |
| `pluck(field, filter)`              | method | `Array`         | extract one field                | 3            |
| `random(size)`                      | method | `docs[]`        | `$sample` helper                 | 3            |
| `upsert(filter, update, options)`   | method | `obj`           | `$set` upsert helper             | 3            |
| `latest(limit)`                     | method | `docs[]`        | sort by `_id` descending         | 3            |
| `oldest(limit)`                     | method | `docs[]`        | sort by `_id` ascending          | 3            |
| `chunk(size, callback)`             | method | `Promise<void>` | iterate in application batches   | 3 / 5        |

#### **3.5 Public compatibility entry points to internal builders**

| Member                        | Kind   | Returns          | Purpose                       | Main chapter |
| ----------------------------- | ------ | ---------------- | ----------------------------- | ------------ |
| `initializeOrderedBulkOp()`   | method | `legacy-builder` | legacy ordered bulk adapter   | 3            |
| `initializeUnorderedBulkOp()` | method | `legacy-builder` | legacy unordered bulk adapter | 3            |

The public surface above is all visible directly in `collection.js`; index methods delegate into `Db`, `table()` / `query()` construct `QueryBuilder`, `watch()` constructs `ChangeStream`, and `Mongo` can also hand back the same raw `Collection` type from a client/database pair.     

---

### **4. Normalized Return Shapes Cheat Sheet**

#### **4.1 Write result objects**

| Method                                          | Confirmed return shape                                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `insertOne()`                                   | `{ acknowledged, insertedId }`                                                                          |
| `insertMany()`                                  | `{ acknowledged, insertedCount, insertedIds }`                                                          |
| `updateOne()` / `updateMany()` / `replaceOne()` | `{ acknowledged, modifiedCount, upsertedId, upsertedCount, matchedCount }`                              |
| `deleteOne()` / `deleteMany()` / `remove()`     | `{ acknowledged, deletedCount }`                                                                        |
| `bulkWrite()`                                   | `{ insertedCount, matchedCount, modifiedCount, deletedCount, upsertedCount, upsertedIds, insertedIds }` |

`insertOne()` delegates to `insertMany([doc], options)`; `insertMany()` assigns missing `_id` values in place; `update*` and `replaceOne()` normalize through `_update()`; `delete*` and `remove()` normalize through `_delete()`; and `bulkWrite()` is a sequential adapter over those helpers.   

#### **4.2 Atomic helper return modes**

| Method                | Default return               | Metadata mode                                    |
| --------------------- | ---------------------------- | ------------------------------------------------ |
| `findOneAndUpdate()`  | `res.value`                  | raw `res` when `includeResultMetadata` is truthy |
| `findOneAndReplace()` | same as `findOneAndUpdate()` | same                                             |
| `findOneAndDelete()`  | `res.value`                  | raw `res` when `includeResultMetadata` is truthy |

The update/replace path explicitly checks `res.ok === 0`; the delete path does not perform the same explicit guard in this file.  

#### **4.3 Convenience return styles**

| Method                                                    | Returns                                       |
| --------------------------------------------------------- | --------------------------------------------- |
| `find()`, `aggregate()`                                   | cursor objects                                |
| `watch()`                                                 | `ChangeStream`                                |
| `table()`, `query()`                                      | `QueryBuilder`                                |
| `countDocuments()`, `estimatedDocumentCount()`, `count()` | number                                        |
| `exists()`                                                | boolean                                       |
| `createSearchIndex()`                                     | one created index name                        |
| `createSearchIndexes()`                                   | array of created index names                  |
| `getShardDistribution()`                                  | shard stats or `"Collection is not sharded."` |

These mixed return styles are part of the actual module contract and are not normalized into a single driver-wide wrapper type.  

---

### **5. Command & Delegation Map**

#### **5.1 Direct command builders inside `Collection`**

| Method family                               | Emitted path                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------ |
| `distinct()`                                | `execute({ distinct, key, query, ...options })`                                      |
| `countDocuments()`                          | `execute({ count, query, ...options })`                                              |
| `insertMany()`                              | `execute({ insert, ordered }, { documents, identifier: "documents" })`               |
| `_update()`                                 | `execute({ update, updates: [...], ordered })`                                       |
| `_delete()`                                 | `execute({ delete, deletes: [...], ordered })`                                       |
| `findOneAndUpdate()` / `findOneAndDelete()` | `client.executeCommand(dbName, { findAndModify, ... })`                              |
| `validate()`                                | `execute({ validate, ...options })`                                                  |
| `mapReduce()`                               | `execute({ mapReduce, map: map.toString(), reduce: reduce.toString(), ...options })` |
| `findAndModify()`                           | `execute({ findAndModify, ...options })`                                             |
| `reIndex()`                                 | `execute({ reIndex, ...options })`                                                   |

#### **5.2 Cursor and wrapper factories**

| Method        | Factory path                                           |
| ------------- | ------------------------------------------------------ |
| `find()`      | `new FindCursor(client, ns, filter, options)`          |
| `aggregate()` | `new AggregationCursor(client, ns, pipeline, options)` |
| `watch()`     | `new ChangeStream(this, pipeline, options)`            |
| `table()`     | `new QueryBuilder(this)`                               |
| `query()`     | alias for `table()`                                    |

#### **5.3 Delegation into `Db`**

| Method               | Delegates to                                            |
| -------------------- | ------------------------------------------------------- |
| `createIndex()`      | `db.createIndex(collectionName, keys, options)`         |
| `createIndexes()`    | `db.createIndexes(collectionName, specs, options)`      |
| `dropIndex()`        | `db.dropIndex(collectionName, indexName, options)`      |
| `dropIndexes()`      | `db.dropIndexes(collectionName, options)`               |
| `listIndexes()`      | `db.listIndexes(collectionName, options)`               |
| `indexInformation()` | `db.indexInformation(collectionName, options)`          |
| `rename()`           | `db.renameCollection(collectionName, newName, options)` |
| `drop()`             | `db.dropCollection(collectionName, options)`            |

`Db.createIndex()` routes through `createIndexes()`, `Db.createIndexes()` generates a missing `name` directly on the original spec object, and `Db.listIndexes()` returns only `res.cursor?.firstBatch || []`.   

---

### **6. Cross-Module Integration Map**

#### **6.1 How other RawMongo modules reach `Collection`**

| Module         | Integration point                                             | Result                                                 |
| -------------- | ------------------------------------------------------------- | ------------------------------------------------------ |
| `index.js`     | package export                                                | `Collection` is a first-class public export            |
| `Db`           | `db.collection(name, options)`                                | returns `new Collection(this, name, options)`          |
| `Mongo`        | constructor and `Mongo.collection(name)`                      | returns `client.db(dbName).collection(collectionName)` |
| `Model`        | `_collection()` cache + static pass-throughs                  | model layer delegates raw work into `Collection`       |
| `QueryBuilder` | created by `Collection.table()` / `query()`                   | fluent read/write wrapper over the same collection     |
| `ChangeStream` | created by `Collection.watch()`                               | collection-scoped watch behavior over aggregation      |
| `MongoClient`  | executes commands for `Collection.execute()` and many helpers | transport/session layer                                |

The key practical point is that `Collection` is the shared raw driver handle used both directly and indirectly by the ORM-style modules. `Mongo` returns it, `Model` caches and delegates to it, and `QueryBuilder` wraps it.    

#### **6.2 Important integration differences**

| Entry point                      | What you get                                 |
| -------------------------------- | -------------------------------------------- |
| `db.collection("users")`         | raw `Collection`                             |
| `Mongo.collection("users")`      | raw `Collection`                             |
| `UserModel.native()`             | raw `Collection`                             |
| `db.collection("users").table()` | `QueryBuilder` with `modelClass = null`      |
| `UserModel.query()`              | `QueryBuilder` with `modelClass = UserModel` |

That difference is why `Collection.latest()` sorts by `_id`, while `QueryBuilder.latest()` defaults to ordering by `createdAt`. They are adjacent APIs, but not identical ones.   

---

### **7. Stability Map**

#### **7.1 Stable public surface**

These are the intended public entry points of the module:

* the exported `Collection` class
* its public instance methods
* its public getters `client` and `dbName`

That includes both modern helpers and compatibility shims, but not all of them should be treated as equally future-facing API design.  

#### **7.2 Public but compatibility-oriented surface**

| Member                                                      | Why it is compatibility-oriented            |
| ----------------------------------------------------------- | ------------------------------------------- |
| `remove()`                                                  | explicitly deprecated in the source comment |
| `count()`                                                   | legacy alias layer                          |
| `findAndModify()`                                           | raw shell-style escape hatch                |
| `initializeOrderedBulkOp()` / `initializeUnorderedBulkOp()` | legacy bulk compatibility entry points      |

#### **7.3 Important internal machinery**

| Symbol                             | Why it matters                                  | Stable?                       |
| ---------------------------------- | ----------------------------------------------- | ----------------------------- |
| `_update(filter, update, options)` | shared implementation for update helpers        | Not part of stable API        |
| `_delete(filter, options)`         | shared implementation for delete helpers        | Not part of stable API        |
| `LegacyBulkBuilder`                | returned indirectly by public bulk init methods | Internal / compatibility-only |
| `LegacyBulkFind`                   | returned by `LegacyBulkBuilder.find(query)`     | Internal / compatibility-only |

The legacy builder types are reachable through public methods, but they are not exported as top-level package symbols. 

---

### **8. Appendix of Known Behavioral Divergences**

These are the fastest “remember this” notes for the module.

| Behavior                                     | Runtime truth                                                                                                              |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `estimatedDocumentCount()`                   | delegates to `countDocuments({}, options)`                                                                                 |
| `bulkWrite()`                                | sequential helper loop, not one server-side bulk command                                                                   |
| `createIndexes()`                            | delegated DB helper may mutate unnamed spec objects by generating `name`                                                   |
| `listIndexes()`                              | DB helper returns only `cursor.firstBatch`                                                                                 |
| `drop(options)`                              | accepts `options`, but delegated `Db.dropCollection(name)` ignores them in the current implementation                      |
| `table()` / `query()`                        | return a raw `QueryBuilder(this)`, not a model-aware repository                                                            |
| `Collection.latest()` / `oldest()`           | sort by `_id`, not `createdAt`                                                                                             |
| `Collection.upsert()`                        | always wraps your payload inside `$set`                                                                                    |
| `watch({ startAfter })`                      | `ChangeStream` folds `startAfter` into `resumeToken`, then writes it back as `resumeAfter`                                 |
| `explain().find()` / `explain().aggregate()` | call `cursor.explain(...)`, which is not visible in the provided cursor implementation                                     |
| session handling                             | exact propagation is uneven across helpers, and the visible `ClientSession.id` / `lsid` shape should be treated cautiously |

These are all code-level observations from the provided source, not guesses.        

---

### **9. Quick Navigation by Need**

| You need to…                              | Use this first                                              | Why                             |
| ----------------------------------------- | ----------------------------------------------------------- | ------------------------------- |
| read many docs lazily                     | `find()`                                                    | cursor-backed, lazy execution   |
| run aggregation lazily                    | `aggregate()`                                               | aggregation cursor              |
| watch collection changes                  | `watch()`                                                   | `ChangeStream` wrapper          |
| do one insert and get the id              | `insertOne()`                                               | normalized result               |
| do one atomic update and get the doc back | `findOneAndUpdate(..., { returnDocument: "after" })`        | one-command read-modify-return  |
| manage indexes                            | `createIndex()` / `createIndexes()` / `listIndexes()`       | driver-style collection helpers |
| start a fluent chain                      | `table()` / `query()`                                       | `QueryBuilder` bridge           |
| use raw-ish collection commands           | `execute()` or `findAndModify()`                            | lowest ceremony                 |
| port old bulk code                        | `initializeOrderedBulkOp()` / `initializeUnorderedBulkOp()` | legacy adapter                  |
| get a raw collection from the ORM side    | `Mongo.collection(name)` or `Model.native()`                | same driver handle              |

---

### **10. Closing Summary**

This appendix is the compact mental map for the whole module.

`Collection` is the **raw collection handle** of RawMongo. It is exported publicly, built by `Db`, reused by `Mongo`, wrapped by `QueryBuilder`, delegated to by `Model`, and watched through `ChangeStream`. Its public surface is broad, but its behavior follows a simple pattern: reads are often cursor-based, writes are often normalized, management helpers are a mix of raw and delegated command wrappers, and several compatibility methods intentionally preserve shell-style or legacy-driver semantics. The fastest way to use the module well is to remember which methods return cursors, which return normalized objects, which return raw replies, and which are only thin compatibility shims over the modern core.    
