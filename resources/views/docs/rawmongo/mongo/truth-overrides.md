---
title: Code-Truth Overrides
description: CHAPTER 15 — Code-Truth Overrides, Comment Drift, and Confirmed Caveats
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Code-Truth Overrides
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

This chapter documents the places where the **executable code** is more precise than the surrounding comments, high-level claims, or intuitive reading of the API. That matters for `Mongo` because the module is deliberately thin: a small wording mistake can make the whole abstraction sound heavier, broader, or more driver-parity-complete than the source actually proves.

This is not a second API reference. It is a **source-truth correction layer** for maintainers and documentation writers.

> **✅ Confirmed**
>
> The safest way to document `Mongo` is:
>
> * trust runtime behavior first
> * treat broad parity claims carefully
> * document current caveats explicitly when code and comments diverge

---

### **2. Why This Chapter Exists**

The project rules for this documentation set are strict:

* prefer executable code over comments when they differ
* do not invent parity, defaults, or guarantees
* do not present aspirational comments as stable public contract

`mongo.js` and the adjacent driver/ORM files are generally clear, but there are several places where the **commentary is broader than the runtime**, or where the **current implementation has an edge case that official docs should not hide**.

---

### **3. Code-Truth Override Matrix**

| Area                       | Comment / intuitive reading                                                                     | Executable truth                                                                                 | Documentation implication                                                                |      |                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ---- | ----------------------------------------------------- |
| `Mongo` identity           | “True native driver replica” (`mongo.js:10–15`)                                                 | The file proves a collection/db/query-builder facade, not full parity with every driver behavior | Document it as a **raw-access facade**, not as a blanket driver clone                    |      |                                                       |
| `Mongo.collection()`       | Comment says alias for `new Mongo(name)` (`mongo.js:57–63`)                                     | Implementation is `new Mongo(name, options)`                                                     | Docs should explicitly mention **per-call `{ client, dbName }` overrides**               |      |                                                       |
| Constructor path           | `mongo.js` imports `Collection` (`mongo.js:6`)                                                  | Constructor returns `client.db(dbName).collection(collectionName)` (`mongo.js:26–38`)            | Do not describe the constructor as directly instantiating `Collection`                   |      |                                                       |
| `estimatedDocumentCount()` | Comment says metadata-based count (`collection.js:78–80`)                                       | Implementation delegates to `countDocuments({}, options)`                                        | Docs must describe the **actual delegation**, not the comment                            |      |                                                       |
| `QueryBuilder.explain()`   | Looks like a working helper (`builder.js:65–73`)                                                | Calls `this.build()`, but no `build()` method exists in the class                                | Docs should mark `explain()` as a **current implementation caveat**                      |      |                                                       |
| `join()` / `leftJoin()`    | Signature suggests operator-aware joins (`builder.js:374–389`)                                  | `operator` is accepted but unused; `leftJoin()` is just `join()`                                 | Docs should describe this as a **`$lookup` helper**, not a general join engine           |      |                                                       |
| `inRandomOrder()`          | Looks order-agnostic (`builder.js:409–412`)                                                     | Sample size uses current `this._options.limit                                                    |                                                                                          | 100` | Docs should warn that **call order affects behavior** |
| Admin helper               | Class comment says admin commands always run on `'admin'` (`admin.js:5–9`)                      | `validateCollection()` runs on `this.db.databaseName` (`admin.js:71–95`)                         | Docs must call out this special case                                                     |      |                                                       |
| DB change streams          | `ChangeStream` comments say `Db.aggregate()` should ideally be added (`change_stream.js:60–64`) | `Db.aggregate()` already exists (`db.js:243–247`)                                                | Treat the comment as stale; document current behavior from code                          |      |                                                       |
| `bulkWrite()`              | Name suggests server-style bulk command (`collection.js:129–178`)                               | Implementation loops and awaits each op one by one                                               | Docs should describe it as a **client-side convenience loop**, not a single bulk wire op |      |                                                       |

---

### **4. `Mongo`-Layer Corrections**

#### **4.1 `Mongo` should be documented as a facade, not as a full driver-replica guarantee**

The top-level comment in `mongo.js` says:

* “The True Native Driver Replica”
* “It strictly mimics the MongoDB Node.js Driver API and mongosh behavior” (`mongo.js:10–15`)

The executable code proves something narrower and more precise:

* shared client/db resolution (`mongo.js:17–19, 26–35`)
* raw collection handoff (`mongo.js:36–38`)
* static shortcuts to collection, db, and builder entrypoints (`mongo.js:61–90`)

That is still powerful, but it is not the same as proving complete parity with all native driver edge cases.

> **Recommended wording**
>
> “`Mongo` is a collection-name-based raw-access facade that returns real RawMongo driver objects and shell-like shortcuts.”

> **Avoid wording like**
>
> “`Mongo` is a complete native-driver drop-in replacement.”

---

#### **4.2 `Mongo.collection(name, options)` is more capable than its inline comment suggests**

The comment says:

```js picker
Alias for `new Mongo(name)`.
```

but the implementation is:

```js picker
static collection(name, options = {}) {
    return new Mongo(name, options);
}
```

So the official docs should say:

* `Mongo.collection(name, options)` is the **explicit per-call override entrypoint**
* it accepts the same context overrides as the constructor
* those overrides are currently only `client` and `dbName` (`mongo.js:21–24, 26–38, 61–63`)

This matters because `Mongo.get(name)` and `Mongo.table(name)` do **not** expose that options channel directly.

---

#### **4.3 The constructor does not instantiate `Collection` directly**

`mongo.js` imports `Collection` (`mongo.js:6`), but the constructor body does not call `new Collection(...)`. It returns:

```js picker
client.db(dbName).collection(collectionName)
```

(`mongo.js:36–38`)

That means the real creation path is:

```text
Mongo
  -> MongoClient.db(...)
  -> Db.collection(...)
  -> new Collection(...)
```

with `Db.collection(name, options = {})` implemented in `db.js:42–43`.

This is an internal detail, but it matters for accurate docs:

* the `Mongo` constructor is a **handoff**
* the concrete collection object comes through the driver path
* extra `options` keys are **not** forwarded into `Db.collection(name, options)` from `mongo.js`

> **Warning**
>
> The constructor’s `options` object is for **context resolution**, not for arbitrary collection-construction options.

---

### **5. Collection-Layer Corrections Unlocked by `Mongo`**

#### **5.1 `estimatedDocumentCount()` is not metadata-only in the current code**

The comment says:

```js picker
// Uses collection metadata rather than a query
```

but the implementation is:

```js picker
return this.countDocuments({}, options);
```

(`collection.js:78–80`)

That means official docs should not describe this as a distinct metadata-only fast path. In the current implementation, it follows the same count-command route as an empty-filter `countDocuments()` call.

##### **Safe documentation wording**

“`estimatedDocumentCount()` currently delegates to `countDocuments({}, options)` in this codebase.”

---

#### **5.2 `bulkWrite()` is a sequential convenience loop, not a single bulk wire command**

`Collection.bulkWrite()` initializes a result accumulator and then iterates:

```js picker
for (let i = 0; i < operations.length; i++) {
  ...
  await this.insertOne(...)
  await this.updateOne(...)
  await this.deleteOne(...)
}
```

(`collection.js:129–178`)

That proves several important things:

* operations are executed **one at a time**
* they are **awaited sequentially**
* `ordered: false` changes error handling, not execution style
* there is no single command body representing the entire bulk batch in this method

##### **Additional caveat: `upsertedCount` never increments**

The result object starts with:

```js picker
upsertedCount: 0
```

but inside the operation loop, the code only writes `upsertedIds[i] = res.upsertedId` and never increments `upsertedCount` (`collection.js:130–137, 149–155, 168–173`).

So the official docs should not claim that `bulkWrite()` currently reports an accurate running `upsertedCount`.

##### **Additional caveat: unordered mode swallows per-op errors**

When `ordered` is false, caught errors are ignored and the loop continues (`collection.js:174–176`). The current implementation does not build a structured bulk error report.

> **Recommended wording**
>
> “`bulkWrite()` is a convenience aggregator over the existing collection write helpers. It is sequential in the current implementation.”

---

#### **5.3 `findOneAndReplace()` is an alias, not a distinct replacement implementation**

The method is:

```js picker
async findOneAndReplace(filter, replacement, options = {}) {
    return this.findOneAndUpdate(filter, replacement, options);
}
```

(`collection.js:227–228`)

That means there is no separate replacement-specific command-construction logic in this file. The official docs should avoid implying a deeply separate implementation path.

##### **Safe wording**

“`findOneAndReplace()` currently delegates to `findOneAndUpdate()` with the replacement document.”

---

#### **5.4 `createIndexes()` mutates input specs when names are missing**

`Db.createIndexes()` maps each spec and does:

```js picker
if (!spec.name) {
  spec.name = ...
}
```

(`db.js:155–163`)

That means the input `indexSpecs` array is not treated as immutable. This is worth documenting because many callers expect configuration arrays to remain unchanged.

##### **Example implication**

```js picker
const specs = [{ key: { email: 1 }, unique: true }];
await Mongo.get("users").createIndexes(specs);

console.log(specs[0].name); // now populated
```

> **Warning**
>
> The current implementation may add `name` fields directly onto the provided index spec objects.

---

### **6. QueryBuilder Corrections Unlocked by `Mongo.table()`**

#### **6.1 `QueryBuilder.explain()` currently references a missing method**

`builder.js` defines:

```js picker
async explain(verbosity = "queryPlanner") {
    if (!this.collection) throw new Error("QueryBuilder: Collection not set.");
    const { filter, options } = this.build();
    ...
}
```

(`builder.js:65–73`)

But there is no `build()` method anywhere else in the class. No prototype patch or secondary class file adds one in this codebase.

So, as written, `explain()` will attempt to call a missing method before its normal explain logic can run.

> **⚠️ Current implementation caveat**
>
> Official docs should not present `QueryBuilder.explain()` as a fully proven working feature without noting that the method body currently depends on a nonexistent `build()` helper.

---

#### **6.2 `join()` accepts an `operator` parameter but does not use it**

The signature is:

```js picker
join(table, localField, operator = "=", foreignField)
```

but the implementation only uses:

* `table`
* `localField`
* `foreignField || localField`

and builds a `$lookup` stage (`builder.js:374–383`).

`leftJoin()` is just:

```js picker
return this.join(table, localField, operator, foreignField);
```

(`builder.js:387–389`)

That means:

* `operator` is currently ignored
* `leftJoin()` is not a different execution mode
* the feature is best described as a **simple `$lookup` helper**

##### **Recommended wording**

“`join()` / `leftJoin()` currently add a `$lookup` stage. The `operator` argument is accepted for API shape but is not interpreted by the implementation.”

---

#### **6.3 Aggregation mode is only partially honored across builder helpers**

When `_isAggregation` is true, `get()` uses:

```js picker
this.collection.aggregate(pipeline).toArray()
```

(`builder.js:85–98`)

But several other retrieval helpers do **not** use the aggregation path:

* `count()` → `this.collection.countDocuments(this._filter)` (`builder.js:163–165`)
* `paginate()` → `this.collection.find(...).toArray()` (`builder.js:462–489`)
* `chunk()` → `this.collection.find(...)` (`builder.js:491–509`)
* `lazy()` → `this.collection.find(...)` (`builder.js:511–516`)

So official docs should not imply that turning on aggregation mode through `join()` or `inRandomOrder()` automatically affects every retrieval helper consistently.

> **Warning**
>
> Aggregation state is currently strongest on `get()`, `first()`, `pluck()`, and `value()` via `get()`. It is not uniformly applied by every helper in the builder.

---

#### **6.4 `inRandomOrder()` depends on current limit state**

The method is:

```js picker
this._pipeline.push({ $sample: { size: this._options.limit || 100 } });
```

(`builder.js:409–412`)

That means these are not equivalent:

```js picker
Mongo.table("users").limit(10).inRandomOrder().get();
Mongo.table("users").inRandomOrder().limit(10).get();
```

In the first case, `$sample.size` becomes `10`.
In the second case, `$sample.size` becomes `100`, and the later `limit(10)` affects the post-sample pipeline state.

##### **Safe documentation wording**

“`inRandomOrder()` samples `this._options.limit || 100` at the moment it is called, so call order matters.”

---

### **7. Db / Admin / ChangeStream Comment Drift**

#### **7.1 `Admin.validateCollection()` breaks the class’s “always admin DB” simplification**

The class header says:

> “Commands are always executed against the 'admin' database.” (`admin.js:5–9`)

That is true for `Admin.command()` itself (`admin.js:23–25`), but `validateCollection()` explicitly executes against:

```js picker
this.db.databaseName
```

(`admin.js:71–95`)

So the correct documentation is:

* **most** `Admin` helpers execute on `admin`
* `validateCollection()` is the important special case
* it runs against the **parent `Db` instance’s database name**

---

#### **7.2 `ChangeStream` contains stale commentary about `Db.aggregate()`**

Inside the Db-parent branch, `change_stream.js` says:

* “Ideally, Db.aggregate() should be added” (`change_stream.js:60–64`)

But `Db.aggregate()` already exists in `db.js:243–247`.

The actual runtime still manually constructs an `AggregationCursor` in the Db watch path (`change_stream.js:71–75`), so the code works from that manual branch, but the comment is stale.

##### **Documentation implication**

Docs should describe the current execution path, not the stale comment:

* collection parent → `parent.aggregate(...)`
* db parent → manual `AggregationCursor(..., aggregate: 1)`
* client parent → manual cluster-wide `AggregationCursor(..., aggregate: 1)`

---

### **8. Safe Documentation Wording to Prefer**

#### **8.1 Prefer these phrases**

| Prefer                                                   | Why                                                                          |
| -------------------------------------------------------- | ---------------------------------------------------------------------------- |
| “raw-access facade”                                      | accurately describes `Mongo`’s role                                          |
| “collection-name-based entrypoint”                       | matches constructor and static shortcut behavior                             |
| “returns a raw `Collection` / `Db` / raw `QueryBuilder`” | matches actual return types                                                  |
| “per-call context overrides”                             | matches `client` / `dbName` semantics                                        |
| “current implementation”                                 | appropriate for caveats such as `bulkWrite()` and `estimatedDocumentCount()` |
| “simple `$lookup` helper”                                | more accurate than “SQL-like join engine”                                    |

#### **8.2 Avoid these phrases**

| Avoid                                                                | Why                                                  |
| -------------------------------------------------------------------- | ---------------------------------------------------- |
| “strict full driver parity”                                          | broader than the source proves                       |
| “metadata-based estimated count”                                     | current implementation delegates to `countDocuments` |
| “bulkWrite sends one true bulk command”                              | current implementation loops sequentially            |
| “`leftJoin()` implements left-join semantics distinct from `join()`” | it is just an alias                                  |
| “all `Admin` commands always run on `admin`”                         | `validateCollection()` does not                      |
| “builder aggregation mode affects every retrieval helper uniformly”  | the code proves otherwise                            |

---

### **9. Stable Contract vs Current Caveat**

#### **9.1 Safe long-term contract points**

These are stable enough to document plainly:

* `new Mongo(name)` returns a raw `Collection`
* `Mongo.collection(name, options)` is the explicit collection resolver
* `Mongo.get(name)` is the no-options shortcut
* `Mongo.db(name)` returns a raw `Db`
* `Mongo.table(name)` returns a raw `QueryBuilder`
* `Mongo` stores shared client/db defaults and falls back to `Model` state

#### **9.2 Current caveat zones**

These should be documented with more care:

* `QueryBuilder.explain()`
* `Collection.bulkWrite()`
* `Collection.estimatedDocumentCount()`
* `join()` / `leftJoin()` wording
* `inRandomOrder()` call-order sensitivity
* `Admin.validateCollection()` database targeting
* stale inline commentary in `ChangeStream`

> **Tip**
>
> When writing future docs or examples, distinguish between:
>
> * **public API shape**
> * **current implementation caveat**
> * **internal stale comment**

That keeps the documentation honest without turning every caveat into a breaking-change claim.

---

### **10. Chapter Summary**

The most important source-truth corrections for `Mongo` and its immediate downstream surfaces are:

* `Mongo` is best documented as a **raw-access facade**, not as a blanket native-driver clone
* `Mongo.collection(name, options)` is more precise than its inline comment suggests
* `Mongo` does **not** directly instantiate `Collection`; it hands off through `Db`
* `estimatedDocumentCount()` currently delegates to `countDocuments({}, options)`
* `bulkWrite()` is a sequential convenience loop, and its `upsertedCount` accumulator is never incremented
* `QueryBuilder.explain()` currently depends on a missing `build()` method
* `join()` ignores `operator`, and `leftJoin()` is an alias
* aggregation mode in `QueryBuilder` is partial, not universal
* `Admin.validateCollection()` runs on the parent database, not always on `admin`
* the `ChangeStream` comment about adding `Db.aggregate()` is stale because `Db.aggregate()` already exists

That is the level of precision production-grade documentation should preserve.


