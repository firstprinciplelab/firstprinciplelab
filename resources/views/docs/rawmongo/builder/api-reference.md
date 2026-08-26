---
title: API Reference
description: CHAPTER 3 — API Reference: Execution, Pagination, Writes, Atomic Operations, and Debugging
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/api-reference
category: API Reference
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter documents the **terminal and execution-oriented side** of `QueryBuilder`: how reads are executed, when caching is applied, how hydration works, which helpers mutate builder state, how write helpers delegate to `Collection`, how pagination/chunking/lazy iteration behave, how atomic passthroughs resolve overloads, and what the built-in debugging helpers actually do.   

`QueryBuilder` is created either from `Collection.table()` / `Collection.query()` or from `Model.query()`. That origin matters here because model-created builders can hydrate results and can participate in model-level cache flows, while collection-created builders stay document-oriented.  

---

### **2. Execution Surface Overview**

#### **2.1 Member map covered in this chapter**

| Member                             | Kind            | Purpose                             | Returns                 | Notes                                   |
| ---------------------------------- | --------------- | ----------------------------------- | ----------------------- | --------------------------------------- |
| `get()`                            | async method    | Execute the current builder query   | `Promise<Array>`        | Cache-aware; may hydrate                |
| `first()`                          | async method    | Return the first result or `null`   | `Promise<any \| null>`  | Mutates builder via `limit(1)`          |
| `firstOrFail()`                    | async method    | Return first result or throw        | `Promise<any>`          | Throws `Error("DocumentNotFound")`      |
| `find(id)`                         | async method    | Add `_id` filter and fetch one      | `Promise<any \| null>`  | Uses `ObjectId.isValid()`               |
| `value(column)`                    | async method    | Return one field from the first row | `Promise<any \| null>`  | Mutates projection and limit            |
| `pluck(column)`                    | async method    | Return one field from all rows      | `Promise<Array>`        | Mutates projection                      |
| `count()`                          | async method    | Count matching documents            | `Promise<number>`       | Ignores pipeline and most options       |
| `exists()`                         | async method    | Check whether a result exists       | `Promise<boolean>`      | Uses `first()`                          |
| `doesntExist()`                    | async method    | Negated existence check             | `Promise<boolean>`      | Uses `exists()`                         |
| `insert(data)`                     | async method    | Insert one or many documents        | `Promise<object>`       | Delegates to `insertOne` / `insertMany` |
| `update(data)`                     | async method    | `$set` many documents               | `Promise<object>`       | Uses current `_filter`                  |
| `delete()`                         | async method    | Delete many documents               | `Promise<object>`       | Uses current `_filter`                  |
| `increment(column, amount = 1)`    | async method    | `$inc` many documents               | `Promise<object>`       | Uses `updateMany()`                     |
| `decrement(column, amount = 1)`    | async method    | Negative increment alias            | `Promise<object>`       | Calls `increment(column, -amount)`      |
| `paginate(perPage = 15, page = 1)` | async method    | Page through `find()` results       | `Promise<{data, meta}>` | Does not use `get()`                    |
| `chunk(count, callback)`           | async method    | Iterate result batches              | `Promise<void>`         | Uses `find()` cursor directly           |
| `lazy()`                           | async generator | Stream one item at a time           | `AsyncGenerator<any>`   | Uses `find()` cursor directly           |
| `chunkById(count, callback)`       | async method    | Window through results by `_id`     | `Promise<void>`         | Mutates builder heavily                 |
| `findOneAndUpdate(...)`            | async method    | Atomic update passthrough           | `Promise<any>`          | Overload-sensitive                      |
| `findOneAndDelete(...)`            | async method    | Atomic delete passthrough           | `Promise<any>`          | Overload-sensitive                      |
| `dump()`                           | method          | Print current builder state         | `void`                  | Console output only                     |
| `dd()`                             | method          | Dump and terminate process          | never returns normally  | Calls `process.exit(1)`                 |

  

#### **2.2 High-value execution matrix**

| Method          | Uses `get()` internally? | Uses cache path? | Honors aggregation pipeline? | Hydration style                               | Mutates builder?                                     |
| --------------- | ------------------------ | ---------------- | ---------------------------- | --------------------------------------------- | ---------------------------------------------------- |
| `get()`         | —                        | Yes              | Yes                          | `_hydrateMany()` or `new Model(doc)` fallback | No reset/cleanup of builder state                    |
| `first()`       | Yes                      | Yes              | Yes                          | Inherited from `get()`                        | **Yes** (`limit(1)`)                                 |
| `firstOrFail()` | Yes                      | Yes              | Yes                          | Inherited from `get()`                        | **Yes** through `first()`                            |
| `find(id)`      | Yes                      | Yes              | Yes                          | Inherited from `get()`                        | **Yes** (`where("_id", ...)`, then `limit(1)`)       |
| `value(column)` | Yes                      | Yes              | Yes                          | Getter/property extraction after hydration    | **Yes** (`select()`, `limit(1)`)                     |
| `pluck(column)` | Yes                      | Yes              | Yes                          | Getter/property extraction after hydration    | **Yes** (`select()`)                                 |
| `count()`       | No                       | No               | **No**                       | None                                          | No                                                   |
| `exists()`      | Yes                      | Yes              | Yes                          | Inherited from `get()`                        | **Yes** through `first()`                            |
| `doesntExist()` | Yes                      | Yes              | Yes                          | Inherited from `get()`                        | **Yes** through `exists()`                           |
| `paginate()`    | No                       | No               | **No**                       | `new this.modelClass(doc)` only               | No permanent skip/limit mutation                     |
| `chunk()`       | No                       | No               | **No**                       | `new this.modelClass(doc)` only               | No                                                   |
| `lazy()`        | No                       | No               | **No**                       | `new this.modelClass(doc)` only               | No                                                   |
| `chunkById()`   | Yes                      | Yes              | Yes                          | Inherited from `get()`                        | **Yes** (`orderBy`, `limit`, advancing `_id` filter) |

This matrix is the practical core of the module’s behavior. The most important surprise is that `paginate()`, `chunk()`, and `lazy()` always use `collection.find(...)` directly, so they do **not** honor `_isAggregation` or `_pipeline`, while `chunkById()` does because it runs through `get()`.  

> **Warning**
> `count()`, `paginate()`, `chunk()`, and `lazy()` are not “execution aliases” for `get()`. They are separate implementations with different behavior. Do not assume cache, aggregation, or hydration semantics are shared automatically.  

---

### **3. Read Execution API**

### **3.1 `get()`**

#### **Signature**

```js picker
await builder.get()
```

#### **What it does**

`get()` is the primary read executor.

It builds a `performQuery()` function and then runs one of two database paths:

* **Normal mode:** `collection.find(this._filter, this._options).toArray()`
* **Aggregation mode:** starts with `[{ $match: this._filter }, ...this._pipeline]`, then appends `$sort`, `$skip`, `$limit`, and `$project` stages from `_options`, and finally runs `collection.aggregate(pipeline).toArray()` 

#### **Cache interception**

If both conditions are true:

* `_cacheTTL > 0`
* `cacheEngine` is present

then `get()` generates a cache key and calls:

```js picker
cacheEngine.getOrFetch(key, performQuery, this._cacheTTL)
```

Otherwise it executes the query directly. The builder code proves the expected cache adapter contract, but does not define the cache engine type in this file. 

#### **Hydration behavior**

After raw results are loaded:

* if `modelClass` exists and the result is an array:

  * use `modelClass._hydrateMany(rawResults)` when that method exists
  * otherwise fall back to `rawResults.map((doc) => new modelClass(doc))`
* otherwise return raw results unchanged 

#### **Return value**

`get()` returns an array. The array contents depend on builder origin:

| Builder origin                            | Return contents                                       |
| ----------------------------------------- | ----------------------------------------------------- |
| `Collection.table()`                      | Plain documents                                       |
| `Model.query()`                           | Hydrated model instances when `modelClass` is present |
| Aggregation builder without model context | Plain aggregation result documents                    |
| Aggregation builder with model context    | Hydrated instances if the result is still an array    |

`Collection.table()` constructs `new QueryBuilder(this)`, while `Model.query()` constructs `new QueryBuilder(this._collection(), this, this._cacheEngine())`.  

#### **Side effects and state changes**

`get()` does not reset `_filter`, `_options`, `_pipeline`, or `_cacheTTL`. It executes against the current accumulated builder state and leaves that state in place afterward. 

#### **Errors**

`get()` does not add custom error wrapping. Errors from:

* `collection.find(...)`
* `collection.aggregate(...)`
* `cacheEngine.getOrFetch(...)`

propagate as-is. 

#### **Resource lifecycle**

`get()` materializes the full result set with `.toArray()`. It does not return a cursor. For large datasets, prefer `chunk()` or `lazy()` rather than `get()`. 

##### **Example — raw documents**

```js picker
const docs = await collection
  .table()
  .where('status', 'active')
  .orderBy('createdAt', 'desc')
  .limit(20)
  .get();
```

##### **Example — model hydration**

```js picker
const users = await User
  .query()
  .where('status', 'active')
  .cache(60)
  .get();
```

> **Tip**
> Cache only affects code paths that actually call `get()`. That includes `first()`, `find()`, `value()`, `pluck()`, `exists()`, and `chunkById()`, but not `paginate()`, `chunk()`, or `lazy()`.  

---

### **3.2 `first()`**

#### **Signature**

```js picker
await builder.first()
```

#### **Behavior**

`first()` calls `this.limit(1)`, then `await this.get()`, then returns `results[0] || null`. 

#### **State mutation**

This method **mutates the builder** by setting `limit(1)`. That limit remains on the builder unless you later change it. 

#### **Return value**

* first document/model instance if one exists
* `null` otherwise

##### **Example**

```js picker
const admin = await collection
  .table()
  .where('role', 'admin')
  .first();
```

> **Warning**
> Reusing the same builder after `first()` means you are reusing a builder that now has `limit = 1`. 

---

### **3.3 `firstOrFail()`**

#### **Signature**

```js picker
await builder.firstOrFail()
```

#### **Behavior**

Runs `first()`. If the returned value is falsy, it throws:

```js picker
new Error("DocumentNotFound")
```

Otherwise it returns the document/model. 

##### **Example**

```js picker
try {
  const user = await User.query().where('email', 'a@example.com').firstOrFail();
} catch (err) {
  if (err.message === 'DocumentNotFound') {
    console.error('No matching user');
  }
}
```

---

### **3.4 `find(id)`**

#### **Signature**

```js picker
await builder.find(id)
```

#### **Behavior**

`find(id)` is a convenience wrapper for `_id` lookup on the current builder. It:

1. casts string input to `ObjectId` only when `ObjectId.isValid(id)` is true
2. appends `where("_id", _id)`
3. executes `first()` 

#### **Important consequences**

* it **combines** the `_id` lookup with any pre-existing builder filters
* it **mutates** the builder with both `_id` filtering and `limit(1)`

##### **Example**

```js picker
const doc = await collection
  .table()
  .where('active', true)
  .find('65f2e4d4c8d9b31d9f1c5a10');
```

That does **not** mean “find by id only.” It means “find by id within the current filter state.” 

---

### **3.5 `value(column)`**

#### **Signature**

```js picker
await builder.value(column)
```

#### **Behavior**

`value()`:

1. calls `select(column)`
2. calls `first()`
3. returns `null` if no row exists
4. otherwise returns:

   * `doc.get(column)` when the result object exposes a `get()` method
   * `doc[column]` otherwise 

#### **State mutation**

This method mutates the builder through both projection and limit state. 

#### **Important nuance**

For plain documents, `value("a.b")` uses `doc["a.b"]`, not deep-path traversal. This builder method does not implement dotted-path extraction itself. Hydrated models may behave differently only if their own `get()` implementation supports dotted paths. The builder code does not guarantee that behavior. 

##### **Example**

```js picker
const email = await User
  .query()
  .where('username', 'anna')
  .value('email');
```

---

### **3.6 `pluck(column)`**

#### **Signature**

```js picker
await builder.pluck(column)
```

#### **Behavior**

`pluck()`:

1. calls `select(column)`
2. calls `get()`
3. returns `[]` when there are no rows
4. otherwise decides once whether `docs[0].get` exists
5. extracts each value with either `d.get(column)` or `d[column]` 

#### **State mutation**

This method mutates projection state through `select(column)`. 

#### **Return value**

Always an array.

##### **Example**

```js picker
const emails = await collection
  .table()
  .where('newsletter', true)
  .pluck('email');
```

> **Note**
> `Collection.pluck(field, filter)` elsewhere in RawMongo performs dotted-path traversal on plain documents. `QueryBuilder.pluck(column)` does not; it uses direct property access unless the hydrated object exposes `get()`.  

---

### **3.7 `count()`, `exists()`, and `doesntExist()`**

#### **Signatures**

```js picker
await builder.count()
await builder.exists()
await builder.doesntExist()
```

#### **`count()` behavior**

`count()` runs:

```js picker
this.collection.countDocuments(this._filter)
```

and returns that number. It does **not** call `get()`. It does **not** use cache. It does **not** honor `_pipeline`, `_isAggregation`, `skip`, `limit`, `sort`, or projection state. It counts by `_filter` only. 

#### **`exists()` behavior**

`exists()` runs `first()` and converts the result to boolean with `!!doc`. That means it inherits:

* cache behavior
* aggregation behavior
* hydration behavior
* the `limit(1)` mutation from `first()` 

#### **`doesntExist()` behavior**

`doesntExist()` simply negates `exists()`. 

> **Warning**
> `count()` and `exists()` are not interchangeable. `count()` ignores pipeline state and builder options; `exists()` runs the full read path and mutates the builder via `first()`. 

---

### **4. Write Helper API**

These methods are thin builder conveniences over collection writes. They do not validate models, do not use cache, and do not hydrate write results.

### **4.1 `insert(data)`**

#### **Signature**

```js picker
await builder.insert(data)
```

#### **Behavior**

* if `data` is an array, delegates to `collection.insertMany(data)`
* otherwise delegates to `collection.insertOne(data)` 

#### **Return value**

The result shape comes from `Collection`:

| Path               | Result shape                                         |
| ------------------ | ---------------------------------------------------- |
| `insertOne(doc)`   | `{ acknowledged, insertedId }`                       |
| `insertMany(docs)` | `{ acknowledged: true, insertedCount, insertedIds }` |

The underlying `Collection.insertMany()` assigns `_id` to documents that do not already have one, which means `insert()` can mutate the inserted document objects by delegation. 

#### **Important note**

`insert()` ignores the builder’s current `_filter`, `_options`, and `_pipeline`. It is not a filtered insert operation. 

---

### **4.2 `update(data)`**

#### **Signature**

```js picker
await builder.update(data)
```

#### **Behavior**

Runs:

```js picker
this.collection.updateMany(this._filter, { $set: data })
```

and returns the collection result unchanged. 

#### **Return value**

The delegated `Collection.updateMany()` result is normalized as:

```js picker
{
  acknowledged: true,
  modifiedCount,
  upsertedId,
  upsertedCount,
  matchedCount
}
```



#### **Important note**

* uses current `_filter`
* ignores `_pipeline`
* ignores `limit`, `skip`, `sort`, and projection state
* always uses `$set`
* always updates **many** documents, not one 

---

### **4.3 `delete()`**

#### **Signature**

```js picker
await builder.delete()
```

#### **Behavior**

Runs:

```js picker
this.collection.deleteMany(this._filter)
```

and returns the normalized delete result. 

#### **Return value**

```js picker
{
  acknowledged: true,
  deletedCount
}
```



#### **Important note**

This is always a **many-delete** helper. Builder `limit()` state has no effect on it. 

---

### **4.4 `increment(column, amount = 1)` and `decrement(column, amount = 1)`**

#### **Signatures**

```js picker
await builder.increment(column, amount = 1)
await builder.decrement(column, amount = 1)
```

#### **Behavior**

`increment()` runs:

```js picker
this.collection.updateMany(this._filter, { $inc: { [column]: amount } })
```

`decrement()` calls `increment(column, -amount)`. 

#### **Important note**

These are **many-document** helpers. They are not atomic single-document helpers. Any existing `limit()`, `take()`, or sort state on the builder is ignored. 

##### **Example**

```js picker
await collection
  .table()
  .where('status', 'pending')
  .increment('retries', 1);
```

---

### **5. Pagination, Chunking, and Lazy Iteration**

### **5.1 `paginate(perPage = 15, page = 1)`**

#### **Signature**

```js picker
await builder.paginate(perPage = 15, page = 1)
```

#### **Behavior**

`paginate()` performs two operations:

1. `total = await this.collection.countDocuments(this._filter)`
2. executes `collection.find(this._filter, { ...this._options, skip, limit: perPage }).toArray()`

It then hydrates results with `new this.modelClass(doc)` when `modelClass` exists, otherwise returns raw documents. Finally it returns:

```js picker
{
  data,
  meta: {
    total,
    per_page,
    current_page,
    last_page,
    from,
    to
  }
}
```



#### **Return shape**

| Key                 | Meaning                                  |
| ------------------- | ---------------------------------------- |
| `data`              | Current page rows                        |
| `meta.total`        | Count of matching documents by `_filter` |
| `meta.per_page`     | Requested page size                      |
| `meta.current_page` | Requested page number                    |
| `meta.last_page`    | `Math.ceil(total / perPage)`             |
| `meta.from`         | `skip + 1`                               |
| `meta.to`           | `skip + data.length`                     |



#### **Important truths**

* it does **not** use `get()`
* it does **not** use cache
* it does **not** honor `_isAggregation` / `_pipeline`
* it does preserve `_options` by spreading them into `find(...)`, while overriding `skip` and `limit`
* it does **not** use `_hydrateMany()`; it always hydrates page rows with `new this.modelClass(doc)` when model context exists 

> **Warning**
> `paginate()` is a `find()`-only helper. If you called `join()` or `inRandomOrder()` earlier, `paginate()` still runs `collection.find(...)`, not `collection.aggregate(...)`. 

> **Note**
> `meta.from` is computed as `skip + 1` even when `data.length === 0`, and `meta.last_page` is `0` when `total === 0`. Those values follow the code exactly. 

---

### **5.2 `chunk(count, callback)`**

#### **Signature**

```js picker
await builder.chunk(count, async (batch) => { ... })
```

#### **Behavior**

`chunk()` creates a `find()` cursor directly:

```js picker
const cursor = this.collection.find(this._filter, this._options);
```

Then it iterates with `for await...of`, accumulating batch arrays. Each batch element is either:

* `new this.modelClass(doc)` when `modelClass` exists
* raw `doc` otherwise 

When a batch reaches `count`, the callback runs. If the callback returns `false`, `chunk()` closes the cursor and stops early. After iteration completes, any remaining partial batch is delivered once. 

#### **Important truths**

* no cache path
* no aggregation path
* no `_hydrateMany()` fast path
* direct cursor consumption
* explicit `cursor.close()` only on early stop (`callback(...) === false`) 

##### **Example**

```js picker
await User
  .query()
  .where('active', true)
  .chunk(500, async (batch) => {
    console.log('processing', batch.length);
  });
```

---

### **5.3 `lazy()`**

#### **Signature**

```js picker
for await (const item of builder.lazy()) {
  // ...
}
```

#### **Behavior**

`lazy()` is an async generator. It creates a `find()` cursor and yields one row at a time, hydrating each row with `new this.modelClass(doc)` when model context exists. 

#### **Important truths**

* no cache path
* no aggregation path
* no `_hydrateMany()` fast path
* no builder-level event interface; this module supports lazy iteration through an async generator, not through emitted events 

##### **Example**

```js picker
for await (const user of User.query().where('active', true).lazy()) {
  console.log(user);
}
```

> **Tip**
> Use `lazy()` when you want low-memory consumption and sequential processing. Use `get()` when you need a fully materialized array.  

---

### **5.4 `chunkById(count, callback)`**

#### **Signature**

```js picker
await builder.chunkById(count, async (results) => { ... })
```

#### **Behavior**

`chunkById()` is the only large-result helper in this file that runs through `get()`. It:

1. sets `orderBy("_id", "asc")`
2. sets `limit(count)`
3. loops until empty results
4. after each batch, stores `lastId = results[results.length - 1]._id`
5. on the next iteration, adds `where("_id", ">", lastId)` and re-executes `get()` 

#### **Important truths**

Because it uses `get()`, `chunkById()` **does** inherit:

* cache interception
* aggregation behavior
* `_hydrateMany()` hydration path when available  

#### **State mutation**

This method is intentionally stateful and mutates the builder by adding:

* ascending `_id` sort
* a limit
* an advancing `_id > lastId` filter across iterations 

#### **Important caveat**

`chunkById()` assumes the returned last item exposes an `_id` property. That works for raw documents and for RawMongo `Model` instances that mirror `_id`, but it is still a real assumption in the code. 

##### **Example**

```js picker
await collection
  .table()
  .where('archived', false)
  .chunkById(1000, async (rows) => {
    console.log('batch', rows.length);
  });
```

> **Warning**
> `chunkById()` is not a non-mutating helper. Reusing the same builder afterward means reusing a builder that already contains sort, limit, and a progressed `_id` boundary. 

---

### **6. Atomic Passthrough API**

These helpers delegate to `Collection.findOneAndUpdate()` and `Collection.findOneAndDelete()`. The builder adds overload resolution and optional one-document hydration, but it does not normalize atomic result shapes beyond that. 

### **6.1 `findOneAndUpdate(arg1, arg2, arg3)`**

#### **Supported call patterns**

| Call shape                                  | Behavior                                                          |
| ------------------------------------------- | ----------------------------------------------------------------- |
| `findOneAndUpdate(filter, update, options)` | Direct delegation                                                 |
| `findOneAndUpdate(update, options)`         | Uses current builder `_filter` **only when** options are detected |
| `findOneAndUpdate(filter, update)`          | Delegates with empty options `{}`                                 |
| `findOneAndUpdate(update)`                  | Uses current builder `_filter` with empty options `{}`            |

The method decides whether the 2-argument form is “update + options” by checking whether `arg2.returnDocument`, `arg2.upsert`, `arg2.sort`, or `arg2.projection` is truthy. 

#### **Hydration behavior**

If the delegated result is truthy and `modelClass` exists, the builder returns:

```js picker
new this.modelClass(result)
```

Otherwise it returns the delegated result unchanged. 

#### **Underlying collection return behavior**

`Collection.findOneAndUpdate()` returns:

* `res.value` by default
* full command metadata object only when `includeResultMetadata` is truthy 

> **Warning**
> In model context, `findOneAndUpdate()` will wrap **whatever** the collection returned in `new this.modelClass(result)`. If you pass `includeResultMetadata: true`, that means the metadata object—not just `res.value`—can be wrapped into a model instance. The builder does not special-case that path.  

> **Warning**
> The 2-argument options detection is narrow. An options object that only contains fields outside `returnDocument`, `upsert`, `sort`, or `projection` will not be recognized as an options object by this overload check. 

##### **Example — explicit filter**

```js picker
const updated = await collection
  .table()
  .findOneAndUpdate(
    { email: 'a@example.com' },
    { $set: { active: true } },
    { returnDocument: 'after' }
  );
```

##### **Example — current builder filter**

```js picker
const updated = await User
  .query()
  .where('email', 'a@example.com')
  .findOneAndUpdate(
    { $set: { active: true } },
    { returnDocument: 'after' }
  );
```

---

### **6.2 `findOneAndDelete(arg1, arg2)`**

#### **Supported call patterns**

| Call shape                          | Behavior                                                          |
| ----------------------------------- | ----------------------------------------------------------------- |
| `findOneAndDelete(filter, options)` | Direct delegation                                                 |
| `findOneAndDelete(options)`         | Uses current builder `_filter` **only when** options are detected |
| `findOneAndDelete()`                | Uses current builder `_filter` if non-empty                       |
| `findOneAndDelete(filter)`          | Treated as explicit filter when no builder filter exists          |

Options detection for the single-argument form checks only whether `arg1.sort`, `arg1.projection`, or `arg1.maxTimeMS` is truthy. 

#### **Hydration behavior**

Same as update passthrough: truthy result + `modelClass` means `new this.modelClass(result)`. 

#### **Underlying collection return behavior**

`Collection.findOneAndDelete()` returns:

* `res.value` by default
* full command metadata when `includeResultMetadata` is truthy 

> **Warning**
> The same metadata-wrapping caveat applies here: in model context, `includeResultMetadata: true` can lead to the full findAndModify response object being wrapped as a model instance.  

##### **Example — current builder filter**

```js picker
const removed = await User
  .query()
  .where('email', 'stale@example.com')
  .findOneAndDelete();
```

---

### **7. Debugging and Important Internal Machinery**

### **7.1 `dump()`**

#### **Behavior**

`dump()` prints the builder state to stdout:

* `--- Query Builder Dump ---`
* `Filter: ...`
* `Pipeline: ...` only when `_isAggregation` is true
* `Options: ...` 

This is useful for verifying the accumulated state before execution.

##### **Example**

```js picker
collection
  .table()
  .where('status', 'active')
  .orderBy('createdAt', 'desc')
  .dump();
```

---

### **7.2 `dd()`**

#### **Behavior**

`dd()` calls `dump()` and then immediately exits the process with:

```js picker
process.exit(1)
```

This is a hard-stop Node/server debug helper, not a logging convenience for long-running application flows. 

> **Warning**
> Do not call `dd()` in request handlers, worker loops, or production services unless you intentionally want the process to terminate. 

---

### **7.3 `_generateCacheKey()`**

##### **Important internal machinery — not part of the stable API**

This underscore-prefixed helper generates a SHA-1 cache key from:

```js picker
{
  col: this.collection.collectionName,
  filter: this._filter,
  opts: this._options,
  pipe: this._pipeline
}
```

and prefixes the digest with `"qry:"`. 

#### **Why it matters**

It explains why two builder states with the same collection name, filter, options, and pipeline produce the same cache key.

#### **What it does not include**

The signature does not explicitly include `_cacheTTL`. It also does not store `_isAggregation` separately; only `pipe` is serialized. That is an internal implementation detail, not a public guarantee. 

---

### **8. Examples**

### **8.1 Cache-aware read with model hydration**

```js picker
import { MongoClient, Model } from '#rawmongo';

await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

class User extends Model {}

const users = await User
  .query()
  .where('role', 'admin')
  .cache(30)
  .latest()
  .get();

console.log(users);
```

This path can use the injected model cache engine and hydrated results because `Model.query()` passes both the model class and cache engine into the builder.  

---

### **8.2 Page through raw documents**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const page = await client
  .db()
  .collection('users')
  .table()
  .where('active', true)
  .orderBy('createdAt', 'desc')
  .paginate(10, 2);

console.log(page.meta);
console.log(page.data);

await client.close();
```

This stays in collection/document mode because the builder comes from `Collection.table()`.  

---

### **8.3 Large-result streaming with `lazy()`**

```js picker
for await (const user of User.query().where('active', true).lazy()) {
  console.log(user._id);
}
```

This uses a `find()` cursor directly and yields one item at a time. It does not use cache and does not honor aggregation pipeline state. 

---

### **8.4 Atomic update using current builder filter**

```js picker
const user = await User
  .query()
  .where('email', 'a@example.com')
  .findOneAndUpdate(
    { $set: { lastSeenAt: new Date() } },
    { returnDocument: 'after' }
  );

console.log(user);
```

This works because the 2-argument overload treats the second argument as options when `returnDocument` is truthy, and then uses the current builder `_filter`. 

---

### **9. Gotchas and Behavioral Notes**

| Situation                                | What actually happens                                     | Why it matters                                           |
| ---------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------- |
| `first()`                                | Sets `limit(1)` permanently on the builder                | Reusing the builder can surprise you                     |
| `find(id)`                               | Adds `_id` to the existing filter                         | It is not a “reset and fetch by id” helper               |
| `value()` / `pluck()`                    | Mutate projection state with `select()`                   | Later reads may still be projected                       |
| `count()`                                | Counts by `_filter` only                                  | `sort`, `limit`, projection, and pipeline are ignored    |
| `paginate()`                             | Always uses `find()`                                      | It ignores aggregation mode and cache                    |
| `chunk()` / `lazy()`                     | Always use `find()`                                       | They ignore `_pipeline` and `_isAggregation`             |
| `chunkById()`                            | Uses `get()` repeatedly                                   | It honors cache/aggregation but mutates builder state    |
| `update()` / `delete()` / `increment()`  | Use `updateMany()` / `deleteMany()`                       | `limit(1)` does not make them single-document operations |
| `insert()`                               | Delegates to collection insert helpers                    | Underlying insert path may assign `_id` onto input docs  |
| `findOneAndUpdate()`                     | Detects options by a few truthy keys                      | Some valid option shapes are not recognized              |
| `findOneAndDelete()`                     | Detects options by `sort`, `projection`, `maxTimeMS` only | Overload inference is intentionally narrow               |
| `includeResultMetadata` in model context | Metadata object can be wrapped as a model                 | Builder does not special-case atomic metadata responses  |
| `dd()`                                   | Calls `process.exit(1)`                                   | It terminates the Node process                           |

    

---

### **10. Chapter Summary**

This chapter covered the **execution contract** of `QueryBuilder`.

The key points are:

* `get()` is the central read path and the only method in this file that combines **normal/aggregation execution**, **optional cache interception**, and **fast-path model hydration** in one place. 
* Several convenience methods inherit `get()` behavior, but others do not. In particular, `paginate()`, `chunk()`, and `lazy()` are separate `find()`-only implementations with their own hydration and no cache path. 
* Write helpers are thin delegations over `Collection` methods and therefore inherit collection-level result shapes and side effects, including potential `_id` assignment during insert delegation.  
* The atomic passthrough helpers are convenient, but their overload resolution is intentionally narrow and their model wrapping logic can also wrap command metadata objects when `includeResultMetadata` is requested.   
* The builder remains aggressively mutable all the way through its terminal helpers, and that mutability is part of the design, not an accident.  

The next chapter should move from API execution details into **configuration depth, recipes, performance guidance, debugging patterns, and operational safety** centered on this module.