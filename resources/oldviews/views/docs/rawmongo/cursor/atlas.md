---
title: Command Shape Atlas
description: CHAPTER 10 — Command Shape Atlas, Option Propagation & Wrapper-Generated Paths
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Command Shape Atlas
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Introduction**

This chapter answers a very specific production question:

**When a RawMongo cursor method is called, what command object is actually built, which state bucket is mutated, and which adjacent wrapper generated that cursor in the first place?**

That matters because `cursor.js` is only one layer in the path. In normal use, callers usually enter through `Collection`, `Db`, `ChangeStream`, or `QueryBuilder`, and those wrappers decide whether they return a live cursor, execute a standalone command, or expect a cursor-only method such as `explain(...)` to exist. The top-level `src/rawmongo/index.js` snapshot exports `MongoClient`, `Db`, `Collection`, and `Admin`, but it does **not** visibly re-export `FindCursor` or `AggregationCursor`, so the practical construction path is through those higher-level driver objects rather than a top-level cursor import. 

---

### **2. How Cursors Are Actually Obtained**

#### **2.1 Consumer entry-point matrix**

| Entry point                               | Returned object           | What it really does                                                             |
| ----------------------------------------- | ------------------------- | ------------------------------------------------------------------------------- |
| `collection.find(filter, options)`        | `FindCursor`              | constructs a live cursor object only                                            |
| `collection.findOne(filter, options)`     | single document or `null` | internally builds `FindCursor`, applies `limit(1)`, reads `next()`, then closes |
| `collection.aggregate(pipeline, options)` | `AggregationCursor`       | constructs an aggregation cursor                                                |
| `collection.watch(pipeline, options)`     | `ChangeStream`            | returns a wrapper that internally owns an `AggregationCursor`                   |
| `db.watch(pipeline, options)`             | `ChangeStream`            | same wrapper, DB scope                                                          |
| `db.aggregate(pipeline, options)`         | `AggregationCursor`       | constructs DB-level aggregation cursor with `aggregate: 1`                      |
| `client.watch(pipeline, options)`         | `ChangeStream`            | cluster-scope stream wrapper                                                    |

These construction paths are explicit in the adjacent modules. `Collection.find()` returns `new FindCursor(...)`, `Collection.aggregate()` returns `new AggregationCursor(...)`, `Collection.findOne()` builds a cursor and disposes it itself, `Collection.watch()` returns `new ChangeStream(...)`, and `Db.aggregate()` uses a namespace ending in `.1` plus `{ ...options, aggregate: 1 }` to reuse `AggregationCursor` for database-scoped pipelines. `MongoClient.watch()` returns `new ChangeStream(this, pipeline, options)`. 

> **Note**
> That packaging shape is why most application code should think of `cursor.js` as an implementation module behind `Collection` and `Db`, even though `cursor.js` defines the concrete cursor classes.

---

### **3. The Shared Cursor Execution Pipeline**

#### **3.1 Local state created before any command runs**

A fresh `AbstractCursor` stores `client`, `namespace`, `initCommand`, `options`, `id`, `batch`, `_batchIndex`, `isClosed`, `executed`, `_transform`, `_bsonSlab`, and `_bsonSlabOffset`. It also provides the async iterator, `toArray()`, `forEach()`, and `map(fn)`. None of that performs network I/O by itself.

#### **3.2 First consumption path**

On first use, `next()` or `hasNext()` calls `_initialize()`. `_initialize()` sets `executed = true`, derives the database name from `namespace`, chooses `_buildFindCommand()` for `FindCursor` or `_buildAggCommand()` for `AggregationCursor`, rebuilds execute options with `lazyDocuments: true`, calls `client.executeCommand(dbName, cmd, execOptions)`, then copies `response.cursor.id`, `firstBatch`, and `_batchIndex = 0` into local state. If the cursor ID is missing or stringifies to `'0'`, the cursor marks itself closed.

#### **3.3 Subsequent consumption path**

Once a local batch is exhausted, `hasNext()` can call `_getMore()`. `_getMore()` builds `{ getMore, collection, batchSize }`, again forces `lazyDocuments: true`, replaces the local batch with `nextBatch || []`, resets `_batchIndex`, and closes the cursor when the returned cursor ID stringifies to `'0'`. `next()` then lazily deserializes a `Buffer` or iovec-backed document and applies `_transform` if one was installed with `map(fn)`.

#### **3.4 Cleanup and reset path**

`close()` marks the cursor closed immediately and sends `killCursors` only when the current cursor ID is live; cleanup errors are ignored. `rewind()` throws `Error('Cursor is closed')` when already closed, otherwise resets only local state: `executed`, `id`, `batch`, and `_batchIndex`. Shared modifier writers such as `batchSize()`, `comment()`, `hint()`, `readConcern()`, and `readPref()` all mutate `this.options` directly.

---

### **4. Cursor-Owned Commands: Exact Builder Atlas**

#### **4.1 Shared command family**

`cursor.js` itself directly authors four command families:

| Command family      | Built in              | Trigger                                       |
| ------------------- | --------------------- | --------------------------------------------- |
| initial `find`      | `_buildFindCommand()` | first consumption of `FindCursor`             |
| initial `aggregate` | `_buildAggCommand()`  | first consumption of `AggregationCursor`      |
| `getMore`           | `_getMore()`          | local batch exhausted while cursor still live |
| `killCursors`       | `close()`             | explicit close with live cursor ID            |

That separation is visible in the cursor source and matters because not every helper method reuses the same execution path. `FindCursor.count()` is a separate standalone command path, not part of `_initialize()` / `_getMore()`.

#### **4.2 Effective `find` command**

`FindCursor._buildFindCommand()` strips `session` from `this.options` and returns:

```js picker
{
  find: collName,
  filter: this.filter,
  ...this.modifiers,
  ...commandOptions
}
```

That means raw constructor option keys are spread **after** cursor modifiers, so overlapping option keys win over modifier-generated fields.

#### **4.3 Effective `aggregate` command**

`AggregationCursor._buildAggCommand()` strips `session` and `noCursorTimeout`, then returns:

```js picker
{
  aggregate: collName,
  pipeline: this.pipeline,
  cursor: { batchSize: cmdOptions.batchSize || 1000 },
  ...cmdOptions
}
```

Again, raw option keys are spread last, so an incoming `aggregate`, `pipeline`, or `cursor` key can override earlier generated fields.

#### **4.4 Effective `getMore` command**

The `getMore` path is not builder-specific. `_getMore()` always builds:

```js picker
{
  getMore: this.id,
  collection: collName,
  batchSize: this.options.batchSize || 1000
}
```

and passes execute options with `lazyDocuments: true`. That means shared options such as `comment`, `collation`, or `hint` are not added as explicit `getMore` command fields by this file, even though they still remain present in the execute-options object passed to `executeCommand(...)`.

---

### **5. Option Propagation Matrix**

The most important implementation fact in `cursor.js` is that configuration is split across **three different storage buckets**:

* `this.options`
* `this.modifiers` on `FindCursor`
* direct constructor state such as `filter` or `pipeline`

That is why not every method affects every command path the same way.

#### **5.1 Shared option writers**

| Method                 | Stored in                | Initial `find`               | Initial `aggregate`                             | `getMore` body                 | `FindCursor.count()`       |
| ---------------------- | ------------------------ | ---------------------------- | ----------------------------------------------- | ------------------------------ | -------------------------- |
| `batchSize(n)`         | `options.batchSize`      | yes, via `...commandOptions` | yes, via `cursor.batchSize` and `...cmdOptions` | yes                            | yes, via `...this.options` |
| `maxTimeMS(ms)`        | `options.maxTimeMS`      | yes                          | yes                                             | no explicit field in this file | yes                        |
| `comment(text)`        | `options.comment`        | yes                          | yes                                             | no explicit field in this file | yes                        |
| `collation(spec)`      | `options.collation`      | yes                          | yes                                             | no explicit field in this file | yes                        |
| `hint(spec)`           | `options.hint`           | yes                          | yes                                             | no explicit field in this file | yes                        |
| `readConcern(level)`   | `options.readConcern`    | yes                          | yes                                             | no explicit field in this file | yes                        |
| `readPref(mode, tags)` | `options.readPreference` | yes                          | yes                                             | no explicit field in this file | yes                        |

The table above is a direct consequence of the shared modifier writers mutating `this.options`, the builders spreading `this.options` into initial command documents, `_getMore()` only hardcoding `batchSize`, and `FindCursor.count()` spreading `...this.options` into the standalone `count` command.

#### **5.2 Find-only modifiers**

| Method               | Stored in                | Initial `find` | `getMore` body | `count(true)` / `size()`  |
| -------------------- | ------------------------ | -------------- | -------------- | ------------------------- |
| `limit(num)`         | `modifiers.limit`        | yes            | no             | yes, but only when truthy |
| `sort(spec)`         | `modifiers.sort`         | yes            | no             | no                        |
| `skip(num)`          | `modifiers.skip`         | yes            | no             | yes, but only when truthy |
| `project(spec)`      | `modifiers.projection`   | yes            | no             | no                        |
| `allowDiskUse(bool)` | `modifiers.allowDiskUse` | yes            | no             | no                        |
| `min(bounds)`        | `modifiers.min`          | yes            | no             | no                        |
| `max(bounds)`        | `modifiers.max`          | yes            | no             | no                        |
| `returnKey(bool)`    | `modifiers.returnKey`    | yes            | no             | no                        |
| `showRecordId(bool)` | `modifiers.showRecordId` | yes            | no             | no                        |

Those behaviors are all explicit in `FindCursor`. `limit`, `sort`, `skip`, `project`, `allowDiskUse`, `min`, `max`, `returnKey`, and `showRecordId` only mutate `this.modifiers`; `count(true)` copies only `limit` and `skip`, and only when those values are truthy.

#### **5.3 Special-case options**

| Method / option                          | Stored in                                          | Important behavior                                                                                                                     |
| ---------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `tailable(awaitData = true)`             | `options.tailable`, optionally `options.awaitData` | affects initial `find` and standalone `count()` via `...this.options`; not added explicitly to `getMore` body                          |
| `session`                                | `options.session`                                  | stripped from initial `find` and `aggregate` command documents, but passed through execute options on `_initialize()` and `_getMore()` |
| `noCursorTimeout` on `AggregationCursor` | `options.noCursorTimeout`                          | explicitly stripped from `_buildAggCommand()`                                                                                          |

These are the three most important exceptions to “method writes directly into the command document.” `session` is handled by the client execution layer, `noCursorTimeout` is removed on the aggregate builder path, and `tailable()` writes into `options`, not into `FindCursor.modifiers`.

---

### **6. Wrapper-Generated Commands Outside the Cursor Core**

`cursor.js` is not the only place queries can turn into commands. Several adjacent wrappers either build their own standalone commands or expect cursor-level methods that are not visibly implemented in `cursor.js`. That distinction is important in audits. 

#### **6.1 Collection-level count helpers**

`Collection.countDocuments(filter, options)` builds a direct `count` command on the collection and returns `res.n`. `estimatedDocumentCount(options)` is only a convenience wrapper that calls `countDocuments({}, options)`. Those helpers do **not** use `FindCursor.count()`. 

#### **6.2 `Collection.findOne()` is not a separate wire path**

`Collection.findOne()` simply creates `this.find(filter, options).limit(1)`, awaits `cursor.next()`, then awaits `cursor.close()`. So this convenience helper still runs through the same cursor initialization and BSON-deserialization path as ordinary `FindCursor` consumption. 

#### **6.3 `Collection.explain()` builds three different explain paths**

`Collection.explain(verbosity)` returns an object with three methods:

* `.find(filter, options)` → builds a cursor, then calls `cursor.explain(verbosity)`
* `.aggregate(pipeline, options)` → builds a cursor, then calls `cursor.explain(verbosity)`
* `.count(filter, options)` → wraps a count command in `{ explain: cmd, verbosity }` and sends it directly

That means only the count-explain path is fully proven inside `collection.js`; the cursor-level `explain(...)` path remains an adjacent expectation. 

#### **6.4 `QueryBuilder.explain()` depends on the same cursor-level expectation**

`QueryBuilder.explain()` calls either `this.collection.aggregate(...).explain(verbosity)` or `this.collection.find(...).explain(verbosity)`. In this source snapshot, that is another visible dependency on cursor-level `explain(...)` that `cursor.js` itself does not visibly define.

> **Warning**
> Cursor-level `explain()` should still be treated as `⚠️ Needs verification` for this module snapshot. The expectation clearly exists in `Collection` and `QueryBuilder`, but the reviewed `cursor.js` export surface does not visibly implement it. 

---

### **7. Transport-Layer Injection vs Cursor-Layer Building**

`cursor.js` builds command documents, but `MongoClient.executeCommand()` is the layer that adds transport-scoped metadata and resource handling. `executeCommand()` throws when the pool is absent, acquires a pool connection, injects `$db`, injects `lsid` and transaction fields when `options.session` exists, calls `conn.command(finalCommand, options)`, and releases the connection in a `finally` block. 

That division of labor explains a major behavior split:

* `_initialize()` and `_getMore()` pass `{ ...this.options, lazyDocuments: true }` into `executeCommand(...)`, so `session` can be translated by the client layer into `lsid`, `txnNumber`, `autocommit`, and `startTransaction` when appropriate. 
* `FindCursor.count()` and `close()` do **not** pass a separate execute-options object. They call `executeCommand(dbName, cmd)` directly, which is why those helper paths are not execution-equivalent to the main iteration path.

---

### **8. Database and Change-Stream Override Paths**

#### **8.1 DB-level aggregate**

`Db.aggregate()` is intentionally implemented as:

```js picker
const ns = `${this.databaseName}.1`;
return new AggregationCursor(this.client, ns, pipeline, { ...options, aggregate: 1 });
```

That only works because `_buildAggCommand()` later spreads `...cmdOptions` after `aggregate: collName`, allowing `aggregate: 1` to override the namespace-derived suffix. 

#### **8.2 Change-stream bootstrap**

`ChangeStream` prepends a `$changeStream` stage, reuses collection aggregation directly for collection scope, manually constructs `AggregationCursor(this.parent.client, \`${db}.1`, ...)`for DB scope, and uses`AggregationCursor(this.parent, 'admin.1', ...)`plus`allChangesForCluster = true`for cluster scope. It stores`resumeToken`, updates that token on each `next()`, exposes async iteration, emits `change`and`error`from`_streamEvents()`, and emits `close`from`close()`.

This is the strongest source-backed evidence that `AggregationCursor` is intentionally reused as a general aggregate cursor engine, not just a collection-local helper.

---

### **9. Worked Command Snapshots**

The following examples are not hypothetical APIs. They are the actual command shapes `cursor.js` and adjacent wrappers build from source.

#### **9.1 Standard find cursor**

```js picker
collection
  .find({ active: true }, { batchSize: 200, comment: 'scan' })
  .sort({ createdAt: -1 })
  .limit(10)
  .project({ email: 1, _id: 0 });
```

Effective initial command:

```js picker
{
  find: 'users',
  filter: { active: true },
  sort: { createdAt: -1 },
  limit: 10,
  projection: { email: 1, _id: 0 },
  batchSize: 200,
  comment: 'scan'
}
```

That comes directly from `FindCursor.modifiers` plus `_buildFindCommand()`’s final spread order.

#### **9.2 Standard aggregation cursor**

```js picker
collection
  .aggregate(pipeline, { batchSize: 500 })
  .allowDiskUse(true);
```

Effective initial command:

```js picker
{
  aggregate: 'orders',
  pipeline,
  cursor: { batchSize: 500 },
  batchSize: 500,
  allowDiskUse: true
}
```

That is the exact structure `_buildAggCommand()` produces when `batchSize` and `allowDiskUse` are present in `options`.

#### **9.3 Cursor `getMore`**

```js picker
{
  getMore: this.id,
  collection: collName,
  batchSize: this.options.batchSize || 1000
}
```

This is the only explicit `getMore` shape in `cursor.js`. Other shared options are not added to that command body here.

#### **9.4 Standalone cursor count**

```js picker
{
  count: collName,
  query: this.filter,
  ...this.options,
  // and maybe limit / skip when applySkipLimit is true
}
```

`FindCursor.size()` is exactly `count(true)`. It does not inspect already-buffered cursor documents.

---

### **10. Summary**

This chapter reduces the module to its real command atlas:

* `Collection.find()` and `Collection.aggregate()` are the normal entry points into `FindCursor` and `AggregationCursor`. `Collection.findOne()` is just a temporary-cursor helper. 
* `cursor.js` itself authors the initial `find`, initial `aggregate`, `getMore`, and `killCursors` command families.
* Shared modifier writers go into `this.options`; find-specific modifiers go into `this.modifiers`; constructor data such as `filter` and `pipeline` stay separate.
* Raw option keys are spread late enough to override generated builder fields on both `FindCursor` and `AggregationCursor`.
* `FindCursor.count()` and `size()` are standalone helper-command paths, not extensions of `_initialize()` / `_getMore()`.
* `Db.aggregate()` and `ChangeStream` both rely on `AggregationCursor`’s override-friendly builder shape, especially `aggregate: 1` and namespace suffixes like `.1` or `admin.1`. 
* Cursor-level `explain()` remains the only visible compatibility seam that adjacent code expects but this module snapshot does not visibly define. 

This chapter gives you the exact “what command gets built where” view of `cursor.js`. The next chapter can narrow the focus further into **audit findings, likely bugs, and patch-priority recommendations** for this module.