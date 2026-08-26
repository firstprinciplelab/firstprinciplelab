---
title: Annotated Execution Traces
description: CHAPTER 9 — Annotated Execution Traces & End-to-End Scenarios
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Annotated Execution Traces
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Introduction**

This chapter documents `cursor.js` by following real call paths through the adjacent RawMongo driver and ORM layers.

Earlier chapters described the cursor API, option flow, performance, and integration contracts in the abstract. This chapter is more concrete: it shows what actually happens when higher-level code calls `Collection.findOne()`, `Collection.chunk()`, `Db.aggregate()`, `ChangeStream`, `QueryBuilder.explain()`, or session-aware iteration. It also clarifies one important packaging detail: the shown top-level `src/rawmongo/index.js` barrel exports `MongoClient`, `Db`, `Collection`, and `Admin`, but it does **not** visibly re-export `FindCursor` or `AggregationCursor`, so the normal construction path is through driver objects rather than direct top-level cursor imports.

---

### **2. Trace 1 — `Collection.findOne()` Is a Temporary-Cursor Helper**

`Collection.findOne(filter, options)` is not a separate low-level wire path in this source snapshot. It creates a normal `FindCursor`, applies `limit(1)`, reads one document with `next()`, then closes that cursor before returning the result. That means `findOne()` is a convenience wrapper layered directly on top of the same cursor machinery documented in `cursor.js`.

#### **2.1 Source-proven sequence**

```text picker
Collection.findOne(filter, options)
    └── this.find(filter, options)
            └── new FindCursor(...)
                    └── .limit(1)
                            └── await cursor.next()
                                    └── lazy _initialize()
                                    └── firstBatch read
                            └── await cursor.close()
                                    └── best-effort killCursors
    └── return result
```

#### **2.2 Why this matters**

This has two practical consequences.

First, `findOne()` inherits the cursor engine’s lazy first execution. No `find` command is sent until `cursor.next()` actually runs. `next()` calls `_initialize()` on first use, reads `firstBatch`, deserializes the current document lazily if needed, and returns either the document or `null` on exhaustion.

Second, `findOne()` owns its temporary cursor lifecycle. It always calls `cursor.close()` after reading the first result, and `close()` marks the cursor closed immediately and then sends a best-effort `killCursors` command only when a live server cursor ID still exists. Cleanup errors are swallowed.

> **Note**
> This is the cleanest “one-document” path in RawMongo because the helper, not the caller, owns cursor disposal.

---

### **3. Trace 2 — Plain `find()` From Construction to `getMore()`**

`Collection.find(filter, options)` returns `new FindCursor(this.db.client, \`${dbName}.${collectionName}`, filter, options)`. At that point the cursor is only state; no command has run yet. The actual network path begins only when the caller starts consuming it.

#### **3.1 Cursor construction state**

A fresh `AbstractCursor` starts with:

| Field         | Initial value |
| ------------- | ------------- |
| `id`          | `null`        |
| `batch`       | `[]`          |
| `_batchIndex` | `0`           |
| `isClosed`    | `false`       |
| `executed`    | `false`       |
| `_transform`  | `null`        |

This is the baseline for both `FindCursor` and `AggregationCursor`.

#### **3.2 First read**

On the first `next()` or `hasNext()` call, `_initialize()` runs once, derives the database name from `namespace`, chooses `_buildFindCommand()` for `FindCursor`, rebuilds execution options with `lazyDocuments: true`, and calls `client.executeCommand(dbName, cmd, execOptions)`. It then stores `response.cursor.id`, `firstBatch`, and `_batchIndex = 0`, and marks the cursor closed if the returned cursor ID is missing or stringifies to `'0'`.

For `FindCursor`, `_buildFindCommand()` returns:

```js picker
{
  find: collName,
  filter: this.filter,
  ...this.modifiers,
  ...commandOptions
}
```

where `commandOptions` is `this.options` without `session`.

#### **3.3 Subsequent reads**

When local batch data is exhausted, `hasNext()` and `next()` may call `_getMore()`. `_getMore()` builds:

```js picker
{
  getMore: this.id,
  collection: collName,
  batchSize: this.options.batchSize || 1000
}
```

and again forces `lazyDocuments: true` through execute options. It replaces the local batch with `nextBatch || []`, resets `_batchIndex`, and closes the cursor when the returned cursor ID stringifies to `'0'`.

#### **3.4 What the hot path really looks like**

```text picker
Collection.find(...)
    └── FindCursor created
            └── next() / hasNext()
                    └── _initialize()
                            └── build find command
                            └── executeCommand(..., { ...options, lazyDocuments: true })
                            └── store firstBatch
                    └── next()
                            └── consume local doc
                            └── BSON.deserialize(...) only when read
                    └── hasNext() / next()
                            └── _getMore() when local batch is empty
```

That is why this module is efficient for incremental reads: it delays both the first network round trip and the BSON materialization work until consumption actually happens.

---

### **4. Trace 3 — Early-Stop Ownership in `chunk()`**

`cursor.js` itself does not auto-close a cursor when the consumer stops early. The intended higher-level pattern is visible in `Collection.chunk(size, callback)` and `QueryBuilder.chunk(count, callback)`.

`Collection.chunk()` opens `this.find()`, accumulates documents into `batch`, and when the callback returns `false`, it explicitly calls `await cursor.close()` and returns early.

`QueryBuilder.chunk()` mirrors that behavior, but hydrates documents into model instances when `modelClass` exists before invoking the callback. If the callback returns `false`, it also closes the cursor explicitly.

#### **4.1 Why this pattern is the canonical one**

This is the clearest source-backed answer to “who owns cleanup if iteration stops before exhaustion?”:

* plain cursor returned to caller → caller owns cleanup
* helper that stops early internally → helper should call `cursor.close()`

That is exactly how RawMongo’s own collection and query-builder helpers are written.

> **Tip**
> If you build your own helper on top of `FindCursor` or `AggregationCursor`, copy this pattern rather than relying on loop exit to clean up.

---

### **5. Trace 4 — Database-Level Aggregation via `Db.aggregate()`**

`Db.aggregate(pipeline, options)` does not create a special database-aggregate cursor class. It reuses `AggregationCursor` directly by constructing the namespace as `${this.databaseName}.1` and injecting `{ ...options, aggregate: 1 }`.

#### **5.1 Why that works**

`AggregationCursor._buildAggCommand()` derives `collName` from the namespace suffix, strips `session` and `noCursorTimeout`, and returns:

```js picker
{
  aggregate: collName,
  pipeline: this.pipeline,
  cursor: { batchSize: cmdOptions.batchSize || 1000 },
  ...cmdOptions
}
```

Because `...cmdOptions` is spread **after** the generated `aggregate` field, the raw option `aggregate: 1` overrides the namespace-derived collection-like value. That is the mechanism that lets a database-scoped aggregate reuse the same cursor type as a collection-scoped aggregate.

#### **5.2 Practical meaning**

This is not just an internal curiosity. It proves that `AggregationCursor` is intentionally flexible enough to support:

* collection-level `aggregate()`
* database-level `Db.aggregate()`
* database-level `ChangeStream`
* cluster-level `ChangeStream`

all through the same command-builder class, using different namespaces and late option overrides.

---

### **6. Trace 5 — `ChangeStream` Is the Evented Wrapper Around `AggregationCursor`**

`ChangeStream` is where RawMongo turns cursor traversal into evented change delivery.

The constructor stores `parent`, `pipeline`, `options`, `cursor`, `isClosed`, and `resumeToken`, and automatically starts streaming when a `'change'` listener is added and no underlying cursor exists yet.

#### **6.1 Scope-specific bootstrap**

`ChangeStream._initCursor()` always prepends a `$changeStream` stage and then chooses one of three cursor setup paths:

| Parent type   | Underlying cursor setup                                                                                                                |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `Collection`  | `this.parent.aggregate(finalPipeline, this.options)`                                                                                   |
| `Db`          | manual `new AggregationCursor(this.parent.client, \`${db}.1`, finalPipeline, { ...options, aggregate: 1 })`                            |
| `MongoClient` | manual `new AggregationCursor(this.parent, 'admin.1', finalPipeline, { ...options, aggregate: 1 })` plus `allChangesForCluster = true` |

This is fully visible in the source.

#### **6.2 Consumption and event delivery**

Once initialized:

* `next()` forwards to `this.cursor.next()` and updates `resumeToken` from `change._id`
* `hasNext()` forwards to the underlying cursor
* async iteration delegates to the same `next()` / `hasNext()` pair
* `_streamEvents()` emits `'change'` for each change and `'error'` on failure when not closed
* `close()` marks the stream closed, closes the underlying cursor if present, and emits `'close'`

#### **6.3 Why this chapter matters**

This is the cleanest source-backed boundary between:

* **plain cursors** for result traversal
* **change streams** for event delivery and resume-token tracking

If you want `change`, `error`, and `close`, the supported abstraction is `ChangeStream`, not `FindCursor` or `AggregationCursor`.

---

### **7. Trace 6 — Transaction-Aware Iteration Lives in `executeCommand()`**

`MongoClient.startSession()` returns `new ClientSession(this, options)`. A `ClientSession` starts a transaction by setting `inTransaction = true`, `isStartingTransaction = true`, and incrementing `txnNumber`. `commitTransaction()` and `abortTransaction()` then delegate back to `client.executeCommand(..., { session: this })`.

#### **7.1 How cursors participate**

The main cursor execution path is session-aware because `_initialize()` and `_getMore()` pass execution options like `{ ...this.options, lazyDocuments: true }` into `client.executeCommand(...)`. If `this.options.session` is present, that session is available to the client layer.

`MongoClient.executeCommand()` is where RawMongo injects wire-level session and transaction fields:

* `$db`
* `lsid`
* `txnNumber`
* `autocommit: false`
* `startTransaction: true` on the first transactional command

It acquires a pooled connection, builds `finalCommand`, injects session metadata when `options.session` exists, executes the command, and releases the connection in a `finally` block.

#### **7.2 Important caveat**

`FindCursor.count()` does **not** follow that same execution-options path. It builds a standalone `count` command and calls `this.client.executeCommand(dbName, cmd)` directly, without passing a third `execOptions` argument. `close()` also sends `killCursors` without a separate execute-options object. That means the main iteration path is transaction/session-aware by delegation, but `count()` and `close()` are adjacent helper commands, not identical extensions of iteration behavior.

> **Warning**
> For session-sensitive code, treat `next()` / `hasNext()` / async iteration as one path, and `count()` / `size()` / `close()` as related but not execution-equivalent helper paths.

---

### **8. Trace 7 — ORM Escape Hatch Back to Raw Cursors**

`Model.native()` returns the cached raw driver `Collection` instance resolved by `Model._collection()`, which in turn uses `client.db(dbName).collection(colName)`. That means the ORM layer can drop directly back into the exact same `Collection.find()` / `Collection.aggregate()` paths described above. 

So this flow is source-true:

```text picker
Model.native()
    └── Collection
            ├── find(...)      -> FindCursor
            └── aggregate(...) -> AggregationCursor
```

This matters because it proves the cursor layer is not isolated from the ORM layer. It is the raw driver path underneath the ORM convenience APIs. 

---

### **9. Trace 8 — The `explain()` Compatibility Seam**

This is the one place where adjacent code clearly expects more than `cursor.js` visibly proves.

`Collection.explain(verbosity)` returns an object whose `find()` and `aggregate()` methods create a cursor and then call `cursor.explain(verbosity)`. Its `count()` path, by contrast, does **not** depend on cursor-level `explain()`; it wraps the count command in `{ explain: cmd, verbosity }` and executes it directly.

`QueryBuilder.explain(verbosity)` also assumes cursor-level `explain()` exists. In aggregation mode it calls `this.collection.aggregate(pipeline, options).explain(verbosity)`. In normal mode it calls `this.collection.find(this._filter, this._options).explain(verbosity)`. 

But in the reviewed `cursor.js` file, the visible public and inherited methods include async iteration, `toArray()`, `forEach()`, `map()`, `next()`, `hasNext()`, `close()`, `rewind()`, shared option writers, `FindCursor.count()`, `FindCursor.size()`, and the command builders—there is no visible `explain()` implementation on `AbstractCursor`, `FindCursor`, or `AggregationCursor`.

#### **9.1 Documentation rule here**

> **⚠️ Needs verification**
> This documentation set should not present cursor-level `explain()` as confirmed from `cursor.js` itself in this source snapshot. It is an adjacent-module expectation from `Collection` and `QueryBuilder`, and it should be verified against a broader code review before being documented as a guaranteed cursor method.

That is the correct source-grounded posture.

---

### **10. End-to-End Ownership Matrix**

| Scenario                    | Object returned to caller | Who owns cleanup?    | Source-backed behavior                      |
| --------------------------- | ------------------------- | -------------------- | ------------------------------------------- |
| `collection.find(...)`      | `FindCursor`              | caller               | plain cursor                                |
| `collection.aggregate(...)` | `AggregationCursor`       | caller               | plain cursor                                |
| `db.aggregate(...)`         | `AggregationCursor`       | caller               | DB-level via `aggregate: 1`                 |
| `collection.findOne(...)`   | one document              | helper               | temporary cursor created, read, closed      |
| `collection.chunk(...)`     | no cursor returned        | helper               | closes cursor on early `false`              |
| `builder.chunk(...)`        | no cursor returned        | helper               | closes cursor on early `false`              |
| `collection.watch(...)`     | `ChangeStream`            | caller closes stream | stream closes underlying cursor             |
| `db.watch(...)`             | `ChangeStream`            | caller closes stream | stream wraps DB-level aggregate cursor      |
| `client.watch(...)`         | `ChangeStream`            | caller closes stream | stream wraps cluster-level aggregate cursor |

This is the simplest way to reason about ownership in real applications.

---

### **11. Summary**

This chapter turns the cursor module from an API surface into a set of real execution traces:

* `Collection.findOne()` is a temporary-cursor helper.
* Plain `find()` is lazy until the first `next()` or `hasNext()`.
* `chunk()` helpers show the intended early-close ownership pattern.
* `Db.aggregate()` works by reusing `AggregationCursor` with `aggregate: 1`.
* `ChangeStream` is the evented wrapper around `AggregationCursor`, with per-scope bootstrap logic and resume-token tracking.
* Session and transaction metadata are injected by `MongoClient.executeCommand()`, not authored by the cursor itself.
* `Model.native()` is the ORM escape hatch back into raw driver collections and therefore back into raw cursors.
* Cursor-level `explain()` remains a real compatibility seam that should stay marked `⚠️ Needs verification` until confirmed outside `cursor.js`.

That completes the end-to-end runtime picture for `src/rawmongo/driver/cursor.js`.
