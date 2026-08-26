---
title: Configuration
description: CHAPTER 4 — Configuration, Recipes, Performance, Troubleshooting, and Operational Safety
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/configuration
category: Configuration
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---

 *(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter turns the raw API surface of `QueryBuilder` into operational guidance: how builder state is configured, which options really apply on each execution path, how to use the module safely in production-shaped code, and how to diagnose the most common mismatches between fluent intent and runtime behavior.

The central rule is simple: `QueryBuilder` is **configured by mutation**, not by passing one immutable options object. It accumulates state in `_filter`, `_options`, `_pipeline`, `_isAggregation`, and `_cacheTTL`, then later executes against the underlying `Collection`. When created through `Model.query()`, it also gains a model class and an optional cache engine; when created through `Collection.table()`, it stays plain-document oriented.

---

### **2. Configuration & Options Deep Dive**

#### **2.1 There is no standalone configuration object**

`QueryBuilder` does not expose a single public `options` constructor argument for end-user query behavior. Instead, configuration is spread across chain methods such as `where()`, `select()`, `orderBy()`, `join()`, `skip()`, `limit()`, `cache()`, `hint()`, and `comment()`. Those methods update internal state and return `this`, so the effective configuration is simply “whatever the builder looks like at execution time.”

> **Note**
> This is why builder reuse matters so much. A builder is not a snapshot. It is a mutable query object.

---

#### **2.2 Builder state map**

| Concern               | Methods that set it                                                                                           | Default | Stored in             | Merge / replace rule                                                             | Applied by                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------- | ------: | --------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Filter                | `where`, `orWhere`, `whereIn`, `whereNotIn`, `whereNull`, `whereNotNull`, `whereBetween`, `find`, `chunkById` |    `{}` | `_filter`             | Mixed: some calls overwrite, some merge, `orWhere()` can rewrite the whole shape | `get`, `count`, `paginate`, `chunk`, `lazy`, writes, atomic current-filter overloads             |
| Projection            | `project`, `select`, `addSelect`, `value`, `pluck`                                                            |   unset | `_options.projection` | `project()` replaces; `select()`/`addSelect()` merge include flags               | `get`, `paginate`, `chunk`, `lazy`; aggregation `get()` turns it into `$project`                 |
| Native find modifiers | `hint`, `collation`, `comment`, `maxTimeMS`, `readConcern`                                                    |   unset | `_options.*`          | Last call wins per field                                                         | `get()` normal mode, `paginate`, `chunk`, `lazy`; **not fully forwarded by aggregation `get()`** |
| Sort                  | `orderBy`, `latest`, `oldest`, `chunkById`                                                                    |   unset | `_options.sort`       | Merges by key; later same-field writes win                                       | `get`, `paginate`, `chunk`, `lazy`; aggregation `get()` turns it into `$sort`                    |
| Skip                  | `skip`, `offset`                                                                                              |   unset | `_options.skip`       | Last call wins                                                                   | `get`, `paginate`, `chunk`, `lazy`; aggregation `get()` turns it into `$skip`                    |
| Limit                 | `take`, `limit`, `first`, `find`, `value`, `chunkById`                                                        |   unset | `_options.limit`      | Last call wins                                                                   | `get`, `paginate`, `chunk`, `lazy`; aggregation `get()` turns it into `$limit`                   |
| Aggregation pipeline  | `join`, `leftJoin`, `inRandomOrder`                                                                           |    `[]` | `_pipeline`           | Appends stages                                                                   | `get()` and helpers that call `get()`                                                            |
| Aggregation switch    | `join`, `leftJoin`, `inRandomOrder`                                                                           | `false` | `_isAggregation`      | Once enabled, remains enabled on that builder                                    | `get()` and helpers that call `get()`                                                            |
| Cache TTL             | `cache`                                                                                                       |     `0` | `_cacheTTL`           | Last call wins                                                                   | `get()` and helpers that call `get()`                                                            |

That matrix reflects the actual runtime split in the code: `get()` is the only place that combines cache interception, optional aggregation execution, and model hydration; `paginate()`, `chunk()`, and `lazy()` are separate `find()`-based implementations; `count()` only uses `_filter`; and write helpers ignore projection, skip, limit, and pipeline state.

---

#### **2.3 Precedence and overwrite rules**

##### **Projection precedence**

| Pattern                                | Result                                            |
| -------------------------------------- | ------------------------------------------------- |
| `project({ ... })`                     | Replaces the whole projection document            |
| `select('a')` then `select('b')`       | Produces `{ a: 1, b: 1 }`                         |
| `select('a')` then `project({ b: 1 })` | Final projection is only `{ b: 1 }`               |
| `value('x')` / `pluck('x')`            | Mutate projection via `select()` before executing |

##### **Filter precedence**

| Pattern                                               | Result                                        |
| ----------------------------------------------------- | --------------------------------------------- |
| `where('age', 18)` then `where('age', 21)`            | Equality is overwritten                       |
| `where('age', '>=', 18)` then `where('age', '<', 65)` | Range operators merge into one object         |
| `where('age', 18)` then `where('age', '>', 10)`       | Later operator object replaces earlier scalar |
| `orWhere(...)` after existing filter                  | May wrap the entire prior filter in `$or`     |

##### **Sort / skip / limit precedence**

These are simple mutable slots. Last write wins for `skip`, `limit`, and any repeated sort key. `paginate()` does not mutate the builder’s stored skip/limit values permanently; it creates a spread of `_options` and overrides `skip` and `limit` for that call only.

> **Warning**
> `first()`, `find()`, `value()`, `pluck()`, `exists()`, and `chunkById()` are not read-only helpers. They change builder state before they execute. Reusing the same builder after them is a common source of bugs.

---

#### **2.4 Option forwarding rules**

##### **Normal `get()` path**

In non-aggregation mode, `get()` passes the current filter and the full `_options` object into `collection.find(...).toArray()`. That means projection, sort, skip, limit, and native modifiers such as `hint`, `collation`, `comment`, `maxTimeMS`, and `readConcern` remain available on this path.

##### **Aggregation `get()` path**

In aggregation mode, `get()` starts with:

```js picker
[{ $match: this._filter }, ...this._pipeline]
```

Then it conditionally appends `$sort`, `$skip`, `$limit`, and `$project` from `_options`. It does **not** pass the full `_options` object into `collection.aggregate()`. So `hint()`, `collation()`, `comment()`, `maxTimeMS()`, and `readConcern()` are recorded on the builder, but this method does not forward them on the aggregation read path.

##### **`paginate()`, `chunk()`, and `lazy()`**

All three use `collection.find(...)` directly, not `get()`. So they inherit `_filter` and `_options`, but they do **not** use cache interception, and they do **not** honor `_pipeline` / `_isAggregation`. `paginate()` also performs a separate `countDocuments(this._filter)` first.

##### **`count()`**

`count()` ignores `_options`, `_pipeline`, and `_isAggregation`. It simply calls `collection.countDocuments(this._filter)`.

---

#### **2.5 Practical usage profiles**

*(These are usage patterns, not built-in presets.)*

| Profile                        | Recommended shape                           | Why                                                   |
| ------------------------------ | ------------------------------------------- | ----------------------------------------------------- |
| Hydrated application read      | `Model.query() ... get()`                   | Uses model hydration and can use a model cache engine |
| Plain document read            | `collection.table() ... get()`              | Avoids model instantiation overhead                   |
| Low-memory scan                | `...lazy()` or `...chunk()`                 | Avoids `toArray()` over the whole result set          |
| Stable bulk walk               | `...chunkById()` on a fresh builder         | Avoids manual skip loops and advances by `_id`        |
| Aggregation-flavored read      | `join()` / `inRandomOrder()` + `get()`      | Those helpers only affect `get()`-based paths         |
| Precise single-document atomic | `findOneAndUpdate(filter, update, options)` | Avoids overload ambiguity                             |

These usage profiles follow directly from how builders are created, how `get()` hydrates, and which execution helpers do or do not go through `get()`.

---

### **3. Recipes (Real-World Patterns)**

#### **Recipe 1 — Start from a raw collection for plain documents**

**Scenario:** You want a fluent query, but you do not want model hydration.

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const collection = client.db().collection('users');

const rows = await collection
  .table()
  .where('active', true)
  .where('age', '>=', 18)
  .orderBy('createdAt', 'desc')
  .limit(20)
  .get();

console.log(rows);
await client.close();
```

This produces plain JavaScript documents because `Collection.table()` creates `new QueryBuilder(this)` without a model class.

> **Gotcha**
> `rows` are not model instances, so `value()` / `pluck()` fall back to direct property access rather than model getters.

> **Best practice**
> Use this path for scripts, dashboards, exports, or internal tools where hydration is unnecessary.

---

#### **Recipe 2 — Start from a model when you want hydrated results**

**Scenario:** You want query-builder ergonomics and model instances back.

```js picker
import { MongoClient, Model } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
Model.setClient(client);

class User extends Model {}

const admins = await User
  .query()
  .where({ role: 'admin', active: true })
  .latest()
  .take(5)
  .get();

console.log(admins[0] instanceof User); // true
await client.close();
```

`Model.query()` injects the collection, the model class, and the model cache engine into the builder, and `get()` prefers `_hydrateMany()` when available.

> **Gotcha**
> `paginate()`, `chunk()`, and `lazy()` hydrate with `new this.modelClass(doc)` directly, not `_hydrateMany()`.

> **Best practice**
> Use `Model.query()` for app-facing reads where instance methods, accessors, or model semantics matter.

---

#### **Recipe 3 — Cache a hot read path**

**Scenario:** The same read runs frequently and you already have a compatible cache adapter.

```js picker
import { MongoClient, Model } from '#rawmongo';

class MemoryCache {
  constructor() {
    this.store = new Map();
  }

  async getOrFetch(key, fetcher, ttlSeconds) {
    const hit = this.store.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit.value;

    const value = await fetcher();
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
    return value;
  }
}

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
Model.setClient(client);
Model.setCache(new MemoryCache());

class User extends Model {}

const users = await User
  .query()
  .where('role', 'admin')
  .cache(60)
  .get();

await client.close();
```

The builder cache path activates only when `_cacheTTL > 0` **and** `cacheEngine` exists. The cache key is derived from collection name, filter, options, and pipeline state, hashed with SHA-1.

> **Gotcha**
> `cache()` does nothing for `paginate()`, `chunk()`, or `lazy()` because those methods do not call `get()`.

> **Best practice**
> Cache only reads that are already correct without caching. The cache layer here is an optimization wrapper, not a different query API.

---

#### **Recipe 4 — Read a single scalar with `value()` and a flat list with `pluck()`**

**Scenario:** You need one column or one field list, not full documents.

```js picker
const email = await User
  .query()
  .where('username', 'anna')
  .value('email');

const roles = await User
  .query()
  .where('active', true)
  .pluck('role');

console.log(email, roles);
```

`value()` adds projection and `limit(1)` before executing. `pluck()` adds projection and then maps each result through either `doc.get(column)` or direct property access.

> **Gotcha**
> On plain documents, `QueryBuilder.pluck('a.b')` does not implement dotted-path traversal. If you need dotted-path extraction on plain documents, `Collection.pluck()` does that with `field.split(".").reduce(...)`.

> **Best practice**
> Start from a fresh builder for scalar helpers, because they mutate projection state.

---

#### **Recipe 5 — Build page responses for an API or admin UI**

**Scenario:** You want page data plus total-count metadata.

```js picker
const page = await User
  .query()
  .where('active', true)
  .orderBy('createdAt', 'desc')
  .paginate(25, 2);

console.log(page.meta);
console.log(page.data);
```

`paginate()` returns `{ data, meta }`, where `meta` includes `total`, `per_page`, `current_page`, `last_page`, `from`, and `to`. It performs one `countDocuments()` call and one `find(...).toArray()` call.。

> **Gotcha**
> `paginate()` is a `find()`-only path. If you called `join()` or `inRandomOrder()` before it, the pipeline state is ignored.

> **Best practice**
> Use `paginate()` for page-oriented UIs. Use `chunk()` / `lazy()` for large background traversals.

---

#### **Recipe 6 — Stream large result sets with `lazy()`**

**Scenario:** You want sequential processing with low memory pressure.

```js picker
for await (const user of User
  .query()
  .where('active', true)
  .select('_id', 'email')
  .lazy()) {
  console.log(user._id, user.email);
}
```

`lazy()` creates a `find()` cursor and yields one item at a time, hydrating each item when the builder has a model class.

> **Gotcha**
> `lazy()` does not go through `get()`, so cache and aggregation pipeline state are ignored.

> **Best practice**
> Prefer `lazy()` for exports, maintenance tasks, and one-pass transformations where you do not need all results in memory at once.

---

#### **Recipe 7 — Process fixed-size batches with `chunk()`**

**Scenario:** You want batch-level processing and an easy early-stop signal.

```js picker
await User
  .query()
  .where('status', 'pending')
  .chunk(500, async (batch) => {
    console.log('processing batch of', batch.length);

    const shouldStop = false;
    if (shouldStop) return false;
  });
```

`chunk()` collects results into arrays of the requested size and passes each batch to the callback. Returning `false` closes the cursor and stops iteration early.

> **Gotcha**
> Like `lazy()`, this is a direct `find()` path. Cache and aggregation pipeline state do not apply here.

> **Best practice**
> Use `chunk()` when work is naturally batch-shaped, such as sending grouped jobs, writing CSV blocks, or applying controlled-rate updates.

---

#### **Recipe 8 — Walk a collection stably with `chunkById()`**

**Scenario:** You want repeatable, `_id`-ordered batch traversal.

```js picker
await User
  .query()
  .where('archived', false)
  .chunkById(1000, async (rows) => {
    console.log('batch', rows.length, 'first _id =', rows[0]._id);
  });
```

`chunkById()` forces ascending `_id` sort, applies a limit, and then keeps advancing the filter with `where("_id", ">", lastId)` between batches. Unlike `chunk()` and `lazy()`, it uses `get()` internally, so cache and aggregation behavior still apply here.

> **Gotcha**
> This mutates the builder heavily. Do not reuse the same builder for unrelated work after `chunkById()`.

> **Best practice**
> Create a fresh builder just for the traversal. That keeps the `_id` progression local to one workflow.

---

#### **Recipe 9 — Run an atomic update with an explicit filter**

**Scenario:** You want a single-document update with predictable overload behavior.

```js picker
const updated = await User
  .query()
  .findOneAndUpdate(
    { email: 'a@example.com' },
    { $set: { active: true } },
    { returnDocument: 'after' }
  );

console.log(updated);
```

This is the least ambiguous way to call the passthrough. The builder delegates to `Collection.findOneAndUpdate()`, and in model context it wraps a truthy result with `new this.modelClass(result)`. The underlying collection method returns `res.value` by default, or full command metadata when `includeResultMetadata` is true.

> **Gotcha**
> The builder’s 2-argument overload detection only looks for a narrow set of truthy option keys.

> **Best practice**
> When correctness matters more than brevity, always pass `(filter, update, options)` explicitly.

---

### **4. Performance Characteristics & Optimization Guidance**

#### **4.1 Real cost model**

| Operation                        |        Round trips | Materialization       | Main cost shape                                                  |
| -------------------------------- | -----------------: | --------------------- | ---------------------------------------------------------------- |
| `get()`                          |                  1 | Full result array     | Query + `toArray()` + optional hydration                         |
| `first()` / `find()` / `value()` |                  1 | Up to 1 row           | Same as `get()`, but builder mutates limit/projection first      |
| `paginate()`                     |                  2 | One page array        | `countDocuments()` + page `find()`                               |
| `chunk()`                        | 1 streaming cursor | One batch at a time   | Cursor iteration + batch arrays                                  |
| `lazy()`                         | 1 streaming cursor | One item at a time    | Cursor iteration only                                            |
| `chunkById()`                    |               Many | One batch at a time   | Repeated `get()` calls with advancing `_id` filters              |
| `pluck()`                        |                  1 | Full result array     | `get()` + O(n) field extraction                                  |
| Cache key generation             |               0 DB | Serialized state only | `JSON.stringify` + SHA-1 over collection/filter/options/pipeline |

Those costs come directly from the implementation: `get()` and `paginate()` materialize arrays, `chunk()` and `lazy()` iterate cursors, and `_generateCacheKey()` hashes serialized query state.

#### **4.2 Fast paths already present in the code**

`get()` uses a hydration fast path when the model class exposes `_hydrateMany()`. `Model` does provide `_hydrateMany()`, so model-originated builders can hydrate arrays without the builder manually constructing each instance in a separate callback branch. `Model` also caches resolved collection handles per subclass, which reduces repeated `db().collection()` resolution in hot paths.

The `_id` array handling in `whereIn()` and `whereNotIn()` also avoids allocating a new array unless it detects at least one 24-character string that needs casting. That is a small but real micro-optimization in a hot builder path.

#### **4.3 Optimization guidance**

| Goal                         | Prefer                               | Avoid                                        |
| ---------------------------- | ------------------------------------ | -------------------------------------------- |
| Lowest memory for big scans  | `lazy()` or `chunk()`                | `get()` on very large result sets            |
| Stable bulk traversal        | `chunkById()`                        | Manual skip/offset loops for long walks      |
| Plain fastest app-side reads | `collection.table()`                 | Model hydration when you do not need it      |
| Rich app objects             | `Model.query()`                      | Manually wrapping plain documents everywhere |
| Predictable atomic behavior  | Explicit `(filter, update, options)` | Ambiguous 2-argument atomic calls            |
| Random sample size control   | `limit(n).inRandomOrder()`           | Calling `limit()` after `inRandomOrder()`    |

##### **Avoid these patterns**

Do not use `count()` as if it were “count after pagination” or “count after aggregation.” It only sees `_filter`. Do not expect `paginate()`, `chunk()`, or `lazy()` to respect `join()` / `inRandomOrder()`. Do not keep reusing a builder after `first()`, `value()`, `pluck()`, or `chunkById()` unless that mutation is intentional.

---

### **5. Debugging & Troubleshooting**

#### **5.1 First debugging moves**

When a builder behaves strangely, inspect the builder state before execution:

```js picker
const builder = User.query()
  .where('status', 'active')
  .latest()
  .limit(10);

builder.dump();
const rows = await builder.get();
```

`dump()` prints the current filter, the pipeline when aggregation is enabled, and the options object. `dd()` does the same thing and then terminates the process with `process.exit(1)`.

> **Warning**
> `dd()` is a hard stop. Use it only in disposable debugging sessions, not inside a live service.

#### **5.2 Troubleshooting matrix**

| Symptom                                                              | Likely cause                                                                            | How to confirm                                                                     | Fix                                                                        |                       |                                         |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------- | --------------------------------------- |
| `explain()` fails at runtime                                         | `QueryBuilder.explain()` calls `this.build()`, but this class does not define `build()` | Read the method body or call it in isolation                                       | Use collection-level explain helpers or patch the builder                  |                       |                                         |
| `paginate()` ignores `join()` / `inRandomOrder()`                    | `paginate()` uses `collection.find(...)`, not `get()`                                   | `dump()` shows `_isAggregation = true`, but page data is from normal find behavior | Use `get()`-based reads for those cases                                    |                       |                                         |
| `hint()` / `comment()` / `readConcern()` seem ignored after `join()` | Aggregation `get()` only translates sort/skip/limit/projection                          | Inspect the aggregation `get()` path                                               | Use raw collection aggregation when you need aggregation options forwarded |                       |                                         |
| A later read unexpectedly returns only one row                       | `first()` or `find()` left `limit(1)` on the builder                                    | `dump()` shows `limit: 1`                                                          | Create a fresh builder or reset the limit                                  |                       |                                         |
| `pluck('a.b')` returns `undefined` on plain docs                     | `QueryBuilder.pluck()` uses direct property access unless a getter exists               | Compare with `Collection.pluck()` behavior                                         | Use `Collection.pluck()` or model getters for dotted paths                 |                       |                                         |
| `count()` does not match the rows you just paged                     | `count()` uses only `_filter`                                                           | Compare `count()` vs `paginate().meta.total` vs actual row count                   | Use the count that matches your execution path                             |                       |                                         |
| `cache()` seems to do nothing                                        | No cache engine, TTL is not positive, or you used `paginate()` / `chunk()` / `lazy()`   | Check builder origin and execution method                                          | Use `Model.setCache(...)`, `cache(ttl)`, and a `get()`-based read          |                       |                                         |
| `dd()` kills the app                                                 | That is exactly what `process.exit(1)` does                                             | Reproduce once in a safe environment                                               | Replace `dd()` with `dump()`                                               |                       |                                         |
| Atomic helper updates the wrong document or ignores options          | Overload inference is narrow                                                            | Switch to the explicit 3-argument form                                             | Always pass `(filter, update, options)` when ambiguity matters             |                       |                                         |
| `leftJoin()` behaves exactly like `join()`                           | It is only an alias                                                                     | Compare both method bodies                                                         | Treat it as naming sugar, not distinct join semantics                      |                       |                                         |
| Random sample size is wrong                                          | `inRandomOrder()` snapshots `this._options.limit                                        |                                                                                    | 100` at call time                                                          | `dump()` the pipeline | Call `limit()` before `inRandomOrder()` |

All of those entries are derived directly from the builder’s execution branches, overload checks, and debug helpers, plus the related collection helpers used underneath them.

---

### **6. Security, Safety, and Compatibility**

#### **6.1 Security and safety notes**

##### **User input is not sanitized by this module**

`QueryBuilder` is a fluent wrapper, not a validation or policy layer. `where()` writes filters, `update()` writes `$set`, `increment()` writes `$inc`, `join()` builds `$lookup`, and the atomic passthroughs forward directly into collection helpers. If you accept field names, operators, table names, or update shapes from untrusted input, this file does not sanitize them for you.

##### **`like` is regex-backed, not escaped text matching**

The `"like"` operator converts `%` into `.*` and constructs a case-insensitive `RegExp`. That is convenient, but it is not an escaped literal search layer. Treat user-supplied patterns carefully.

##### **Many write helpers are truly multi-document**

`update()`, `delete()`, `increment()`, and `decrement()` all delegate to `updateMany()` / `deleteMany()` semantics. A previous `limit(1)` on the builder does not turn them into one-document operations.

##### **Debug helpers can leak or terminate**

`dump()` logs filter, pipeline, and options to stdout. `dd()` logs and then exits the process. Do not use them around secrets or in live request flows.

##### **The cache key is not a security boundary**

The cache key is a SHA-1 hash over serialized query state. That makes it deterministic for cache lookup, not confidential or tamper-proof for security purposes.

---

#### **6.2 Compatibility and runtime assumptions**

| Topic                 | What the code shows                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Runtime               | Practical Node/server runtime assumption                                                                                  |
| Why Node-oriented     | Uses `node:crypto` and `process.exit(1)`                                                                                  |
| Module style          | ES module `import` syntax                                                                                                 |
| BSON dependency       | Imports `#bson` and uses `ObjectId`                                                                                       |
| Collection dependency | Expects a RawMongo `Collection`-like object with `find`, `aggregate`, `countDocuments`, write helpers, and atomic helpers |
| Model dependency      | Optional; builder can run without it                                                                                      |
| Cache dependency      | Optional; must expose `getOrFetch(key, fetcher, ttl)`                                                                     |
| Events                | None emitted by this module                                                                                               |
| Async iteration       | Supported through `lazy()` and callback-driven `chunk()` rather than EventEmitter patterns                                |

These assumptions come directly from the imports, debug helpers, constructor contract, `Model.query()` integration, and the cursor-based implementations of `chunk()` / `lazy()`.

> **Note**
> This file does not expose a builder-level session or transaction API. When session control matters, use the lower-level driver layer deliberately.

---

### **7. Chapter Summary**

`QueryBuilder` is most effective when you treat it as a **mutable execution plan**: chain methods shape internal state, then a terminal method chooses one of several distinct execution paths. The most important practical distinctions are these:

* `get()` is the richest path: normal or aggregation execution, optional caching, optional model hydration.
* `paginate()`, `chunk()`, and `lazy()` are direct `find()` paths with different tradeoffs.
* several “read helpers” are mutating helpers, not pure readers.
* write helpers are thin and intentionally multi-document where named that way.
* debugging is easy with `dump()`, but `dd()` is intentionally destructive.
* safe production use depends on choosing the right path for memory, correctness, and ambiguity tolerance.

The final chapter should close the module with a direct **FAQ** and a compact **reference appendix**: defaults, state snapshots, invariants, option shapes, and quick-answer operational facts.