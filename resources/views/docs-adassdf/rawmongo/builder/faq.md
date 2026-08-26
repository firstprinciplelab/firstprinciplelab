---
title: FAQ & Reference Appendix
description: CHAPTER 5 — FAQ & Reference Appendix
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/faq
category: FAQ & Reference Appendix
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


### **1. Purpose of This Chapter**

This chapter closes the `QueryBuilder` documentation with two things developers actually need in day-to-day use: direct answers to the most common design and runtime questions, and a compact appendix of defaults, state shapes, return shapes, option shapes, invariants, and stability boundaries.

The short version is that `QueryBuilder` is a **public, fluent, mutable ORM-layer builder**. It becomes more powerful when created from `Model.query()`, stays closer to raw collection behavior when created from `Collection.table()`, and remains intentionally thin over the underlying driver-facing `Collection`.

---

### **2. FAQ**

##### **Q1. Is `QueryBuilder` part of RawMongo’s public API?**

Yes. `QueryBuilder` is exported from `src/rawmongo/orm/builder.js` and re-exported from `src/rawmongo/index.js`. It is not a hidden helper.

Use it when you want fluent query composition at the ORM layer instead of writing directly against `Collection.find()`, `Collection.aggregate()`, and separate option objects.

---

##### **Q2. How should I normally create a builder?**

There are three realistic entry points:

| Entry path           | Typical use                          | Result style                                           |
| -------------------- | ------------------------------------ | ------------------------------------------------------ |
| `collection.table()` | Fluent queries over a raw collection | Plain documents                                        |
| `collection.query()` | Alias of `table()`                   | Plain documents                                        |
| `Model.query()`      | Fluent queries with model context    | Hydrated model instances, optional cache participation |

Manual construction with `new QueryBuilder(collection, modelClass, cache)` is technically possible because the class is public, but the intended paths are `Collection.table()` and `Model.query()`.

> **Tip**
> Start from `Model.query()` when you want hydrated results. Start from `collection.table()` when you want the lightest possible read path.

---

##### **Q3. Does a builder reset itself after execution?**

No.

`QueryBuilder` is **stateful and mutable**. Calling `get()` does not clear `_filter`, `_options`, `_pipeline`, `_isAggregation`, or `_cacheTTL`. Methods such as `first()`, `find()`, `value()`, `pluck()`, and `chunkById()` also mutate state before executing.

That means builder reuse is only safe when you intentionally want the accumulated state to carry forward.

> **Warning**
> Treat a builder like a mutable execution plan, not an immutable query snapshot.

---

##### **Q4. Which methods actually use the cache path?**

Only methods that eventually go through `get()`, and only when both conditions are true:

1. `_cacheTTL > 0`
2. `cacheEngine` exists and exposes `getOrFetch(key, fetcher, ttl)`

That includes:

| Cache-aware when configured | Not cache-aware            |
| --------------------------- | -------------------------- |
| `get()`                     | `count()`                  |
| `first()`                   | `paginate()`               |
| `firstOrFail()`             | `chunk()`                  |
| `find()`                    | `lazy()`                   |
| `value()`                   | write helpers              |
| `pluck()`                   | direct atomic passthroughs |
| `exists()`                  |                            |
| `doesntExist()`             |                            |
| `chunkById()`               |                            |

`cache()` only sets `_cacheTTL`. It does not fetch anything by itself.

---

##### **Q5. Do `paginate()`, `chunk()`, and `lazy()` honor aggregation mode?**

No.

This is one of the most important behavioral splits in the module:

* `get()` can use either `find()` or `aggregate()`
* `paginate()`, `chunk()`, and `lazy()` always use `collection.find(...)` directly

So if you previously called `join()`, `leftJoin()`, or `inRandomOrder()`, that aggregation state affects `get()`-based helpers, but it does **not** affect `paginate()`, `chunk()`, or `lazy()`.

---

##### **Q6. What exactly do `join()` and `leftJoin()` mean here?**

They are MongoDB-flavored aggregation helpers, not SQL join planners.

`join()` enables aggregation mode and appends a `$lookup` stage. `leftJoin()` is only an alias that calls `join()` internally. There is no distinct outer-join-specific implementation in this file.

Also, the `operator` argument is accepted but ignored.

> **Note**
> The `as` field of the generated `$lookup` stage is always the table name string you passed in.

---

##### **Q7. Does `count()` respect `limit()`, `skip()`, projection, or pipeline state?**

No.

`count()` only calls:

```js picker
this.collection.countDocuments(this._filter)
```

So it ignores:

* `skip`
* `limit`
* `sort`
* projection
* `_pipeline`
* `_isAggregation`
* cache state

Use `count()` only when “count by current filter” is exactly what you want.

---

##### **Q8. Are `update()`, `delete()`, `increment()`, and `decrement()` single-document helpers?**

No.

These are many-document helpers:

| Method                      | Actual collection call                                     |
| --------------------------- | ---------------------------------------------------------- |
| `update(data)`              | `updateMany(this._filter, { $set: data })`                 |
| `delete()`                  | `deleteMany(this._filter)`                                 |
| `increment(column, amount)` | `updateMany(this._filter, { $inc: { [column]: amount } })` |
| `decrement(column, amount)` | `increment(column, -amount)`                               |

A previous `limit(1)` does not convert them into one-document operations.

> **Warning**
> If you need one-document atomic behavior, use `findOneAndUpdate()` / `findOneAndDelete()` explicitly.

---

##### **Q9. How does `_id` casting work?**

It works, but not uniformly.

| Method family               | `_id` casting rule                              |
| --------------------------- | ----------------------------------------------- |
| `find(id)`                  | Uses `ObjectId.isValid(id)`                     |
| `where('_id', ...)`         | Casts any string with length `24`               |
| `whereIn('_id', values)`    | Casts array members whose string length is `24` |
| `whereNotIn('_id', values)` | Same as `whereIn()`                             |

So the builder’s `_id` auto-casting is **inconsistent by method**.

> **Note**
> `where('_id', ...)` is length-based, not validity-based.

---

##### **Q10. Do `value()` and `pluck()` support dotted paths?**

Not on plain documents.

`QueryBuilder.value(column)` and `QueryBuilder.pluck(column)` do one of two things:

* use `doc.get(column)` when the result object exposes a `get()` method
* otherwise use direct property access with `doc[column]`

That means plain-document use does **not** do dotted-path traversal such as `"profile.email"`.

If you need dotted-path extraction on raw documents, RawMongo’s lower-level `Collection.pluck(field, filter)` does implement `field.split(".").reduce(...)`.

---

##### **Q11. Is `explain()` safe to use in the current implementation?**

⚠️ **Needs verification**

As written, `QueryBuilder.explain()` calls:

```js picker
const { filter, options } = this.build();
```

But this class does not define `build()` anywhere in the file.

That means `explain()` should be treated as broken or incomplete until the surrounding code changes. Do not rely on it in production without patching or verifying a newer implementation.

---

##### **Q12. How do the atomic passthrough overloads decide whether to use the current builder filter?**

They use narrow heuristic checks.

For `findOneAndUpdate(arg1, arg2, arg3)`:

* 3 arguments: always uses `(filter, update, options)`
* 2 arguments: treats `arg2` as an options object only when one of these is truthy:

  * `returnDocument`
  * `upsert`
  * `sort`
  * `projection`
* otherwise it treats the 2-argument form as `(filter, update)`

For `findOneAndDelete(arg1, arg2)`:

* 2 arguments: always uses `(filter, options)`
* 1 argument: treats `arg1` as options only when one of these is truthy:

  * `sort`
  * `projection`
  * `maxTimeMS`

> **Tip**
> When correctness matters more than brevity, always pass the fully explicit form:
>
> ```js picker
> await builder.findOneAndUpdate(filter, update, options);
> await builder.findOneAndDelete(filter, options);
> ```

---

##### **Q13. Can the atomic passthroughs return metadata instead of a document?**

Yes, indirectly.

The underlying `Collection.findOneAndUpdate()` and `Collection.findOneAndDelete()` can return the full command result when `includeResultMetadata` is requested.

`QueryBuilder` does not special-case that. In model context, if the returned value is truthy, the builder wraps it with `new this.modelClass(result)`.

So a metadata object can be wrapped as a model instance if you request metadata and the builder was created through `Model.query()`.

> **Warning**
> This is a real edge case. The builder assumes “truthy return value + model context” means “hydrate it”.

---

##### **Q14. What happens if I call `Model.query()` before wiring a client?**

The failure comes from `Model`, not from `QueryBuilder`.

If no client has been set, `Model._resolveClient()` throws:

```js picker
Database client not set. Call Model.setClient(client).
```

So the correct setup order is:

```js picker
Model.setClient(client);
const builder = User.query();
```

---

##### **Q15. Does this module emit events, or support evented consumption?**

It does not emit events.

This file does **not** extend `EventEmitter`, and it does not publish builder-level lifecycle events.

Its streaming-style interfaces are:

* `lazy()` for async iteration
* `chunk(count, callback)` for callback-driven batching
* `chunkById(count, callback)` for repeated `get()`-based windows

So the module supports async iteration patterns, but not evented builder semantics.

---

##### **Q16. Is `QueryBuilder` browser-safe?**

Not as written.

Two details make the current module clearly Node-oriented:

* it imports `createHash` from `node:crypto`
* `dd()` calls `process.exit(1)`

That makes this a server-side / Node-runtime module in practical terms.

---

### **3. Reference Appendix**

#### **3.1 Export and module identity**

| Item                           | Value                                 |
| ------------------------------ | ------------------------------------- |
| Module file                    | `src/rawmongo/orm/builder.js`         |
| Public export                  | `QueryBuilder`                        |
| Re-exported from package index | Yes                                   |
| Layer                          | ORM / high-level fluent query builder |
| Primary dependency             | RawMongo `Collection`                 |
| Optional dependencies          | model class, cache adapter            |
| Emits events                   | No                                    |
| Browser-oriented               | No                                    |
| Runtime bias                   | Node / server runtime                 |

##### **Top-level export table**

| Export         | Type  | Purpose                                                | Stable?  |
| -------------- | ----- | ------------------------------------------------------ | -------- |
| `QueryBuilder` | Class | Stateful fluent query construction over a `Collection` | ✅ Public |

---

#### **3.2 Construction paths**

| Construction path    | Code path                                                         | Hydration behavior      | Cache behavior                     |
| -------------------- | ----------------------------------------------------------------- | ----------------------- | ---------------------------------- |
| `collection.table()` | `new QueryBuilder(this)`                                          | Plain documents         | None unless manually injected      |
| `collection.query()` | Alias of `table()`                                                | Plain documents         | Same as `table()`                  |
| `Model.query()`      | `new QueryBuilder(this._collection(), this, this._cacheEngine())` | Model hydration enabled | Uses model cache engine if present |
| Manual construction  | `new QueryBuilder(collection, modelClass, cache)`                 | Depends on args         | Depends on args                    |

---

#### **3.3 Exact defaults**

| Concern                       | Default                           |
| ----------------------------- | --------------------------------- |
| `modelClass`                  | `null`                            |
| `cacheEngine`                 | `null`                            |
| `_filter`                     | `{}`                              |
| `_options`                    | `{}`                              |
| `_pipeline`                   | `[]`                              |
| `_isAggregation`              | `false`                           |
| `_cacheTTL`                   | `0`                               |
| `explain()` verbosity         | `"queryPlanner"`                  |
| `latest()` column             | `"createdAt"`                     |
| `oldest()` column             | `"createdAt"`                     |
| `inRandomOrder()` sample size | current `_options.limit` or `100` |
| `paginate()` page size        | `15`                              |
| `paginate()` page             | `1`                               |
| `increment()` amount          | `1`                               |
| `decrement()` amount          | `1`                               |

---

#### **3.4 Internal state snapshot**

| Field            | Meaning                                                       | User-relevant? | Stable?             |
| ---------------- | ------------------------------------------------------------- | -------------- | ------------------- |
| `collection`     | Driver collection used for execution                          | Yes            | ✅ Publicly relevant |
| `modelClass`     | Optional hydration target                                     | Yes            | ✅ Publicly relevant |
| `cacheEngine`    | Optional cache adapter                                        | Yes            | ✅ Publicly relevant |
| `_filter`        | Current MongoDB filter document                               | Yes            | ⚠️ Internal         |
| `_options`       | Current find/projection/sort/skip/limit/native modifier state | Yes            | ⚠️ Internal         |
| `_pipeline`      | Aggregation stages added by builder helpers                   | Yes            | ⚠️ Internal         |
| `_isAggregation` | Whether `get()` uses aggregation mode                         | Yes            | ⚠️ Internal         |
| `_cacheTTL`      | Enables cache-aware reads when positive                       | Yes            | ⚠️ Internal         |

> **Note**
> These underscore-prefixed fields are documented because they explain observable behavior, not because they should be treated as a stable external contract.

---

#### **3.5 Option shapes recognized by this module**

| Surface                                       | Keys the builder itself reads                                                                     | Default | Notes                                                                         |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------- |
| `_options`                                    | `projection`, `hint`, `collation`, `comment`, `maxTimeMS`, `readConcern`, `sort`, `skip`, `limit` | unset   | Aggregation `get()` only translates `sort`, `skip`, `limit`, and `projection` |
| `cacheEngine` contract                        | `getOrFetch(key, fetcher, ttl)`                                                                   | none    | Required for `cache()` to affect reads                                        |
| `findOneAndUpdate()` 2-arg overload detection | `returnDocument`, `upsert`, `sort`, `projection`                                                  | none    | Any truthy match makes the builder use current `_filter`                      |
| `findOneAndDelete()` 1-arg overload detection | `sort`, `projection`, `maxTimeMS`                                                                 | none    | Any truthy match makes the builder treat the argument as options              |

---

#### **3.6 Execution shape quick map**

| Path                   | Effective operation                                                                          |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| Normal read            | `collection.find(_filter, _options).toArray()`                                               |
| Aggregation read       | `collection.aggregate([{ $match: _filter }, ..._pipeline, ...translated stages]).toArray()`  |
| Cached read            | `cacheEngine.getOrFetch(cacheKey, performQuery, _cacheTTL)`                                  |
| Count                  | `collection.countDocuments(_filter)`                                                         |
| Pagination             | `countDocuments(_filter)` + `find(_filter, { ..._options, skip, limit: perPage }).toArray()` |
| Chunking               | `collection.find(_filter, _options)` cursor with callback batches                            |
| Lazy iteration         | `collection.find(_filter, _options)` cursor as async generator                               |
| Stable `_id` windowing | repeated `get()` calls with ascending `_id` order and advancing `_id > lastId` filter        |

---

#### **3.7 Return shape quick reference**

| Method                        | Return shape                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------- |
| `get()`                       | `Array<document>` or `Array<model>`                                              |
| `first()`                     | `document \| model \| null`                                                      |
| `firstOrFail()`               | `document \| model`, or throws                                                   |
| `find(id)`                    | `document \| model \| null`                                                      |
| `value(column)`               | scalar value or `null`                                                           |
| `pluck(column)`               | `Array<any>`                                                                     |
| `count()`                     | `number`                                                                         |
| `exists()`                    | `boolean`                                                                        |
| `doesntExist()`               | `boolean`                                                                        |
| `insert(doc)`                 | `{ acknowledged, insertedId }`                                                   |
| `insert([docs])`              | `{ acknowledged: true, insertedCount, insertedIds }`                             |
| `update()`                    | `{ acknowledged: true, modifiedCount, upsertedId, upsertedCount, matchedCount }` |
| `increment()` / `decrement()` | same normalized update result as `updateMany()`                                  |
| `delete()`                    | `{ acknowledged: true, deletedCount }`                                           |
| `paginate()`                  | `{ data, meta }`                                                                 |
| `findOneAndUpdate()`          | collection return value, or `new modelClass(result)`                             |
| `findOneAndDelete()`          | collection return value, or `new modelClass(result)`                             |

---

#### **3.8 Exact visible error messages and hard stops**

| Surface                              | Behavior                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `explain()` with no collection       | throws `Error("QueryBuilder: Collection not set.")`                                               |
| `firstOrFail()` with no result       | throws `Error("DocumentNotFound")`                                                                |
| `Model.query()` with no wired client | throws `Error("Database client not set. Call Model.setClient(client).")` from `Model` integration |
| `dd()`                               | prints builder state, then terminates the process with `process.exit(1)`                          |

---

#### **3.9 Events and lifecycle hooks**

##### **Events**

| Event | Payload | When it fires | Notes                       |
| ----- | ------- | ------------- | --------------------------- |
| —     | —       | —             | This module emits no events |

##### **Lifecycle hooks**

| Hook type               | Present? | Notes                                                    |
| ----------------------- | -------- | -------------------------------------------------------- |
| Builder lifecycle hooks | No       | No hook registry or middleware layer exists in this file |
| Batch callback          | Yes      | `chunk()` and `chunkById()` accept callbacks             |
| Async iteration         | Yes      | `lazy()` yields documents/models one at a time           |

---

#### **3.10 Public API boundaries**

| Category                         | Members                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Public API**                   | constructor, `project`, `hint`, `collation`, `comment`, `maxTimeMS`, `readConcern`, `explain`, `cache`, `get`, `first`, `firstOrFail`, `find`, `value`, `pluck`, `count`, `exists`, `doesntExist`, `select`, `addSelect`, `where`, `orWhere`, `whereIn`, `whereNotIn`, `whereNull`, `whereNotNull`, `whereBetween`, `join`, `leftJoin`, `orderBy`, `latest`, `oldest`, `inRandomOrder`, `skip`, `offset`, `take`, `limit`, `insert`, `update`, `delete`, `increment`, `decrement`, `paginate`, `chunk`, `lazy`, `chunkById`, `findOneAndUpdate`, `findOneAndDelete`, `dump`, `dd` |
| **Important internal machinery** | `_applyOpInto`, `_applyOp`, `_whereInto`, `_generateCacheKey`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Not part of the stable API**   | underscore-prefixed fields, cache key signature format, internal mutation layout of `_filter`, `_options`, `_pipeline`                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

> **Note**
> Public methods are part of the observable API. Internal underscore-prefixed helpers explain that API, but are not documented as stable extension points.

---

#### **3.11 Known invariants and caveats**

| Invariant / caveat                                                                            | Status                                           |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Builder state is retained after execution                                                     | ✅ Confirmed                                      |
| `leftJoin()` is only an alias for `join()`                                                    | ✅ Confirmed                                      |
| `join()` ignores its `operator` argument                                                      | ✅ Confirmed                                      |
| Aggregation `get()` only translates `sort`, `skip`, `limit`, and `projection` from `_options` | ✅ Confirmed                                      |
| `paginate()`, `chunk()`, and `lazy()` use direct `find()` paths                               | ✅ Confirmed                                      |
| `chunkById()` is the only large-result helper that repeatedly uses `get()`                    | ✅ Confirmed                                      |
| `count()` only sees `_filter`                                                                 | ✅ Confirmed                                      |
| `value()` and `pluck()` mutate projection state                                               | ✅ Confirmed                                      |
| `_id` auto-casting rules differ by method                                                     | ✅ Confirmed                                      |
| `inRandomOrder()` snapshots sample size at call time                                          | ✅ Confirmed                                      |
| `explain()` references missing `build()`                                                      | ⚠️ Needs verification / likely broken as written |
| `dd()` hard-exits the process                                                                 | ✅ Confirmed                                      |

---

#### **3.12 Glossary**

| Term                 | Meaning in this module                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| **builder**          | The mutable `QueryBuilder` instance                                                             |
| **filter**           | The MongoDB query document stored in `_filter`                                                  |
| **options**          | Find-related modifiers stored in `_options`                                                     |
| **pipeline**         | Aggregation stages accumulated in `_pipeline`                                                   |
| **aggregation mode** | The `_isAggregation` branch that makes `get()` call `aggregate()` instead of `find()`           |
| **hydration**        | Converting plain result documents into model instances                                          |
| **cache TTL**        | The `_cacheTTL` number passed to `cacheEngine.getOrFetch(...)`                                  |
| **current filter**   | Whatever `_filter` contains at the moment a terminal helper runs                                |
| **terminal helper**  | A method that executes work, such as `get()`, `paginate()`, `update()`, or `findOneAndDelete()` |

---

#### **3.13 Environment variables**

This module reads **no environment variables** directly.

Any environment-sensitive behavior comes from the surrounding RawMongo runtime, the configured client, or external cache infrastructure, not from `src/rawmongo/orm/builder.js` itself.

---

### **4. Final Summary**

`QueryBuilder` succeeds when it is used for what it actually is: a **mutable fluent façade over a real `Collection`**. It is not a separate query engine, not an immutable query object, and not a full abstraction over every driver behavior. Its strengths are chainable filters, projections, ordering, model-aware reads, cache-aware `get()` paths, and a compact set of convenience helpers. Its most important caveats are equally clear: state persists, aggregation is only honored on `get()`-based paths, several helpers are intentionally mutating, write helpers are many-document by default, and `explain()` currently deserves caution.

With those boundaries understood, the module is straightforward to use and easy to reason about.
