---
title: Query Planning Boundaries
description: CHAPTER 20 — Index-Aware Usage, Query Planning Boundaries, and Diagnostics
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/query-planning
category: Query Planning Boundaries
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---
*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Exists**

`QueryBuilder` lets application code express filters, projections, ordering, limits, and a few native modifiers fluently. That can make code cleaner, but it does **not** make the builder responsible for index creation, query-plan selection, collection statistics, or low-level command diagnostics.

This chapter documents the exact boundary:

* what `QueryBuilder` can express
* what it stores in `_options`
* which terminal paths actually forward those options
* when index and diagnostic work must drop to `Collection`, `Db`, or `Model.native()`
* why `explain()` deserves special caution in the current source snapshot

The safest mental model is this: **`QueryBuilder` can shape a query, but index design and query diagnostics live below it.**

---

### **2. What QueryBuilder Can Influence**

`QueryBuilder` can influence the shape of a read through these state buckets:

| Query concern         | Builder methods                                            | Stored in             | Used by                                                            |
| --------------------- | ---------------------------------------------------------- | --------------------- | ------------------------------------------------------------------ |
| Predicate shape       | `where`, `orWhere`, `whereIn`, `whereBetween`, etc.        | `_filter`             | `get()`, `count()`, `paginate()`, `chunk()`, `lazy()`, writes      |
| Projection            | `select`, `addSelect`, `project`                           | `_options.projection` | normal `find()` path; aggregation `get()` as `$project`            |
| Sort                  | `orderBy`, `latest`, `oldest`                              | `_options.sort`       | normal `find()` path; aggregation `get()` as `$sort`               |
| Offset                | `skip`, `offset`                                           | `_options.skip`       | normal `find()` path; aggregation `get()` as `$skip`               |
| Limit                 | `take`, `limit`, `first`, `find`, `value`                  | `_options.limit`      | normal `find()` path; aggregation `get()` as `$limit`              |
| Native read modifiers | `hint`, `collation`, `comment`, `maxTimeMS`, `readConcern` | `_options.*`          | normal `find()` path; not uniformly applied in aggregation `get()` |
| Aggregation stages    | `join`, `leftJoin`, `inRandomOrder`                        | `_pipeline`           | `get()` only                                                       |
| Cache policy          | `cache(seconds)`                                           | `_cacheTTL`           | `get()` only                                                       |

The source shows `hint()`, `collation()`, `comment()`, `maxTimeMS()`, and `readConcern()` storing values on `_options`, and `get()` forwarding the full `_options` object only in the normal `find()` path. In aggregation mode, `get()` builds a pipeline and only converts sort, skip, limit, and projection into stages. 

> **Warning**
> Do not assume every builder option is applied on every terminal path. `get()` normal mode, `get()` aggregation mode, `paginate()`, `chunk()`, and `lazy()` are different execution routes.

---

### **3. What QueryBuilder Does Not Do**

`QueryBuilder` does **not** create indexes.

It does **not** expose methods such as:

* `createIndex`
* `createIndexes`
* `dropIndex`
* `listIndexes`
* `indexInformation`
* `hideIndex`
* `unhideIndex`
* `reIndex`

Those methods live on `Collection` or lower driver-facing modules, not on `QueryBuilder`. The `Collection` source exposes index management methods such as `createIndex`, `createIndexes`, `dropIndex`, `dropIndexes`, `listIndexes`, and `indexInformation`. 

#### **3.1 Correct index-management surface**

Use `Model.native()` or a raw `Collection` when defining or inspecting indexes:

```js picker
await User.native().createIndex({ email: 1 }, { unique: true });

const indexes = await User.native().listIndexes();
console.log(indexes);
```

Or from a connected client:

```js picker
const users = client.db().collection('users');

await users.createIndex({ active: 1, createdAt: -1 });
const indexes = await users.listIndexes();
```

> **Tip**
> Use `QueryBuilder` to express reads and writes. Use `Collection` / `Model.native()` to manage indexes.

---

### **4. Native Modifiers: What They Actually Mean**

#### **4.1 `hint(indexSpec)`**

##### **Signature**

```js picker
builder.hint(indexSpec)
```

##### **Builder behavior**

Stores:

```js picker
_options.hint = indexSpec;
```

##### **Where it applies**

| Terminal path       |                       Applies? | Reason                                                                      |
| ------------------- | -----------------------------: | --------------------------------------------------------------------------- |
| normal `get()`      |                            Yes | full `_options` is passed to `collection.find(...)`                         |
| `paginate()`        |         Yes for the page query | spreads `_options` into `find(...)`; count call does not receive `_options` |
| `chunk()`           |                            Yes | uses `collection.find(_filter, _options)`                                   |
| `lazy()`            |                            Yes | uses `collection.find(_filter, _options)`                                   |
| aggregation `get()` | No, not as an aggregate option | `get()` does not pass `_options` to `aggregate(...)`                        |
| `count()`           |                             No | only calls `countDocuments(_filter)`                                        |
| writes              |                             No | write helpers ignore `_options`                                             |

> **Warning**
> `hint()` on a builder does not affect `count()`, write helpers, or aggregation-mode `get()` in the shown implementation.

---

#### **4.2 `collation(spec)`**

##### **Signature**

```js picker
builder.collation(spec)
```

##### **Builder behavior**

Stores:

```js picker
_options.collation = spec;
```

##### **Practical consequence**

This can affect normal `find()`-based builder routes that forward `_options`, but not aggregation-mode `get()` as currently implemented.

```js picker
const users = await User
  .query()
  .where('name', 'ava')
  .collation({ locale: 'en', strength: 2 })
  .get();
```

This records collation and sends it through the normal `find()` route when `_isAggregation` is false.

---

#### **4.3 `comment(text)`**

##### **Signature**

```js picker
builder.comment(text)
```

##### **Builder behavior**

Stores:

```js picker
_options.comment = text;
```

##### **Use case**

This is useful only on routes that forward `_options` to the underlying cursor/command path. It is stored in cache-key state as part of `_options`, but aggregation-mode `get()` does not pass it as an aggregate option.

```js picker
const rows = await User
  .query()
  .where('active', true)
  .comment('active-user-admin-list')
  .get();
```

> **Note**
> Since `_options` is part of the builder cache-key signature, two otherwise identical cached queries with different comments can produce different cache keys, even though aggregation-mode `get()` does not forward comment as an aggregation command option.

---

#### **4.4 `maxTimeMS(ms)`**

##### **Signature**

```js picker
builder.maxTimeMS(ms)
```

##### **Builder behavior**

Stores:

```js picker
_options.maxTimeMS = ms;
```

##### **Where it is safest**

Use it on normal `find()`-based builder reads:

```js picker
const rows = await User
  .query()
  .where('active', true)
  .maxTimeMS(2000)
  .get();
```

Avoid assuming it affects aggregation-mode `get()` unless the builder implementation is changed to pass aggregate options through.

---

#### **4.5 `readConcern(level)`**

##### **Signature**

```js picker
builder.readConcern(level)
```

##### **Builder behavior**

Stores:

```js picker
_options.readConcern = { level };
```

##### **Important detail**

Unlike cursor-level `readConcern(level)`, which accepts either a string or object in `cursor.js`, builder `readConcern(level)` always wraps the input as `{ level }`. 

```js picker
builder.readConcern('majority');

// stores:
{
  readConcern: {
    level: 'majority'
  }
}
```

> **Note**
> This method records read concern for routes that forward `_options`. It is not a transaction/session API.

---

### **5. Diagnostic Boundaries**

#### **5.1 `QueryBuilder.explain()` status**

`QueryBuilder.explain()` exists, but the shown implementation is not self-contained:

```js picker
const { filter, options } = this.build();
```

The visible `QueryBuilder` class does not define `build()`. That means builder-level explain is not reliable in this source snapshot. 

It also attempts to call cursor-level `explain()`:

```js picker
this.collection.aggregate(pipeline, options).explain(verbosity)
this.collection.find(this._filter, this._options).explain(verbosity)
```

The shown cursor source includes cursor execution, iteration, modifiers, and command builders, but the retrieved cursor implementation does not show an `explain()` method. 

> **Warning**
> Treat `QueryBuilder.explain()` as ⚠️ **Needs verification / incomplete** in the current source. It references a missing builder method and depends on cursor explain support not visible in the shown cursor class.

---

#### **5.2 Collection-level explain also needs scrutiny**

`Collection.explain()` returns helper methods for `find`, `aggregate`, and `count`. The `count` helper builds an explicit `explain` command, while the `find` and `aggregate` helpers call `cursor.explain(verbosity)`. 

That means:

| Explain path                          |    Source-complete in retrieved code? | Reason                                                 |
| ------------------------------------- | ------------------------------------: | ------------------------------------------------------ |
| `Collection.explain().count(...)`     |                                   Yes | builds `execute({ explain: cmd, verbosity })` directly |
| `Collection.explain().find(...)`      |                 ⚠️ Needs verification | calls `cursor.explain(...)`                            |
| `Collection.explain().aggregate(...)` |                 ⚠️ Needs verification | calls `cursor.explain(...)`                            |
| `QueryBuilder.explain()`              | ⚠️ Needs verification / likely broken | calls missing `this.build()` and then cursor explain   |

##### **Safer count explain**

```js picker
const result = await User
  .native()
  .explain('queryPlanner')
  .count({ active: true });
```

##### **For find/aggregate explain**

Use the available API only after verifying cursor-level `explain()` exists in your current build, or issue a raw command through the lower driver layer if you need a guaranteed explain command path.

> **Note**
> This chapter intentionally documents the source snapshot as shown. If a later RawMongo version adds `AbstractCursor.explain()`, then collection-level `find` and `aggregate` explain helpers would become valid through that added method.

---

### **6. Index-Aware Read Patterns**

These examples do not claim that the builder creates or selects indexes automatically. They show how to express query state clearly so the lower driver and database can receive the intended filter/options shape.

#### **6.1 Filter + projection + sort**

```js picker
const rows = await User
  .query()
  .where('active', true)
  .select('email', 'createdAt')
  .orderBy('createdAt', 'desc')
  .limit(50)
  .get();
```

##### **Builder state**

```js picker
{
  _filter: {
    active: true
  },
  _options: {
    projection: {
      email: 1,
      createdAt: 1
    },
    sort: {
      createdAt: -1
    },
    limit: 50
  }
}
```

##### **Normal route**

```js picker
collection.find(_filter, _options).toArray();
```

This is the most straightforward path for index-aware application reads because the builder forwards the full `_options` object into `find()` when not in aggregation mode.

---

#### **6.2 Hinting a normal read**

```js picker
const rows = await User
  .query()
  .where('active', true)
  .hint({ active: 1, createdAt: -1 })
  .orderBy('createdAt', 'desc')
  .limit(50)
  .get();
```

##### **Normal route**

```js picker
collection.find(
  { active: true },
  {
    hint: { active: 1, createdAt: -1 },
    sort: { createdAt: -1 },
    limit: 50
  }
).toArray();
```

This is source-supported on the normal read path because `get()` passes `_options` into `collection.find(...)`. 

---

#### **6.3 Hinting does not carry into aggregation `get()`**

```js picker
const rows = await User
  .query()
  .join('profiles', '_id', '=', 'user_id')
  .hint({ active: 1 })
  .where('active', true)
  .get();
```

##### **Aggregation route**

The builder creates a pipeline:

```js picker
[
  { $match: { active: true } },
  { $lookup: { /* ... */ } }
]
```

Then it calls:

```js picker
collection.aggregate(pipeline).toArray();
```

The recorded hint remains in `_options`, but the current aggregation `get()` path does not pass it as an aggregate option. 

> **Warning**
> For aggregation-specific option control, use raw `Collection.aggregate(pipeline, options)` or `Model.native().aggregate(...)`.

---

### **7. Pagination and Count Diagnostics**

#### **7.1 `paginate()` performs two separate operations**

`paginate(perPage, page)` performs:

1. `collection.countDocuments(_filter)`
2. `collection.find(_filter, { ..._options, skip, limit: perPage }).toArray()`

That means any native modifier in `_options` is applied to the page `find()` call, but not to the count call.

```js picker
const page = await User
  .query()
  .where('active', true)
  .hint({ active: 1 })
  .paginate(25, 2);
```

Conceptually:

```js picker
const total = await collection.countDocuments({ active: true });

const data = await collection.find(
  { active: true },
  {
    hint: { active: 1 },
    skip: 25,
    limit: 25
  }
).toArray();
```

> **Note**
> If you need custom count options, this builder `paginate()` method does not expose a count-options parameter.

---

#### **7.2 `count()` is simpler than `paginate()` count**

`count()` runs only:

```js picker
collection.countDocuments(this._filter)
```

It ignores `_options`, `_pipeline`, `_isAggregation`, cache state, projection, skip, and limit.

```js picker
const total = await User
  .query()
  .where('active', true)
  .hint({ active: 1 })
  .count();
```

The `hint()` is recorded but not used by `count()`.

> **Warning**
> Do not use builder `count()` when you need count options such as hint-like behavior. Use `Model.native().countDocuments(filter, options)` instead.

---

### **8. Aggregation Diagnostics and `$lookup` Pipelines**

#### **8.1 Builder aggregation is intentionally narrow**

The builder can enter aggregation mode through:

* `join()`
* `leftJoin()`
* `inRandomOrder()`

`join()` and `leftJoin()` only add `$lookup`; `leftJoin()` is simply an alias. `inRandomOrder()` only adds `$sample`.

The builder does not expose arbitrary pipeline methods such as:

* `match()`
* `group()`
* `unwind()`
* `addFields()`
* `facet()`
* `lookup()` with `let` and nested pipeline
* aggregate options passthrough

So the diagnostic and optimization story for rich aggregation belongs below `QueryBuilder`.

#### **8.2 Use raw aggregation for rich pipelines**

```js picker
const cursor = User.native().aggregate(
  [
    { $match: { active: true } },
    {
      $lookup: {
        from: 'profiles',
        localField: '_id',
        foreignField: 'user_id',
        as: 'profiles'
      }
    },
    { $unwind: '$profiles' },
    { $project: { email: 1, 'profiles.avatar': 1 } }
  ],
  {
    maxTimeMS: 2000,
    comment: 'active-users-with-profiles'
  }
);

const rows = await cursor.toArray();
```

This path preserves full pipeline and option control because it bypasses the builder’s limited aggregation helper set.

---

### **9. Operational Recipes**

#### **9.1 Create an index, then use the builder with matching filter shape**

```js picker
await User.native().createIndex({ active: 1, createdAt: -1 });

const rows = await User
  .query()
  .where('active', true)
  .orderBy('createdAt', 'desc')
  .limit(50)
  .get();
```

`createIndex()` is collection-level. The builder only expresses the read.

---

#### **9.2 Use a hint on a plain find-backed builder query**

```js picker
const rows = await User
  .query()
  .where('active', true)
  .hint({ active: 1, createdAt: -1 })
  .orderBy('createdAt', 'desc')
  .limit(50)
  .get();
```

This is valid for non-aggregation `get()` because `_options` is forwarded into `collection.find(...)`.

---

#### **9.3 Avoid hinting a builder aggregation query**

```js picker
// Avoid assuming this hint affects the aggregate command.
const rows = await User
  .query()
  .join('profiles', '_id', '=', 'user_id')
  .hint({ active: 1 })
  .get();
```

Use this instead when aggregation options matter:

```js picker
const rows = await User.native()
  .aggregate(
    [
      { $match: { active: true } },
      {
        $lookup: {
          from: 'profiles',
          localField: '_id',
          foreignField: 'user_id',
          as: 'profiles'
        }
      }
    ],
    {
      hint: { active: 1 },
      comment: 'users-profiles-aggregation'
    }
  )
  .toArray();
```

---

#### **9.4 Inspect collection indexes outside the builder**

```js picker
const indexes = await User.native().listIndexes();
console.log(indexes);
```

The builder has no index listing method.

---

#### **9.5 Use `comment()` for normal read traceability**

```js picker
const rows = await User
  .query()
  .where('active', true)
  .comment('admin-users-active-list')
  .maxTimeMS(2000)
  .get();
```

This records comment and max-time state in `_options` and forwards it on normal `find()` execution.

---

### **10. Troubleshooting Matrix**

| Symptom                                                                             | Likely cause                                                                                       | How to confirm                                                      | Fix                                                           |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------- |
| `hint()` appears ignored on a query with `join()`                                   | Aggregation `get()` does not pass `_options` into `aggregate()`                                    | Inspect whether `_isAggregation` is true                            | Use raw `aggregate(pipeline, options)`                        |
| `hint()` appears ignored on `count()`                                               | Builder `count()` only calls `countDocuments(_filter)`                                             | Check method body or call `dump()` before count                     | Use `Model.native().countDocuments(filter, options)`          |
| `paginate()` count differs from expected option-aware count                         | `paginate()` count call does not receive `_options`                                                | Compare count operation vs page `find()` options                    | Build a custom pagination helper using raw collection methods |
| `explain()` fails on builder                                                        | Builder `explain()` calls missing `build()`                                                        | Look for `build()` in `builder.js`                                  | Avoid builder explain in this source snapshot                 |
| `Collection.explain().find()` fails                                                 | Cursor-level `explain()` is not visible in retrieved cursor source                                 | Inspect `cursor.js` in your installed version                       | Use raw command explain or add cursor explain support         |
| Aggregation modifier such as `comment()` changes cache key but not command behavior | `_options` is serialized into cache key, but aggregation `get()` does not pass it to `aggregate()` | Compare cache key inputs and aggregation call path                  | Use raw aggregation for command-level options                 |
| `maxTimeMS()` works on plain read but not aggregation builder read                  | Same aggregation option-forwarding limitation                                                      | Check whether `join()` / `inRandomOrder()` enabled aggregation mode | Use `Model.native().aggregate(pipeline, { maxTimeMS })`       |
| Index management method missing on builder                                          | Builder does not implement index APIs                                                              | Check `QueryBuilder` public methods                                 | Use `Collection` / `Model.native()`                           |

---

### **11. Defensive Guidelines**

#### **11.1 Keep diagnostic paths lower-level**

Use builder chains for application queries. Use lower layers for diagnostics:

```js picker
// Application read
const rows = await User.query().where('active', true).get();

// Diagnostic / index work
const indexes = await User.native().listIndexes();
```

This avoids mixing high-level fluency with low-level operational concerns.

---

#### **11.2 Do not hide aggregation diagnostics behind builder helpers**

If a query’s performance depends on aggregation stages, build the aggregation explicitly:

```js picker
const pipeline = [
  { $match: { active: true } },
  { $lookup: { from: 'profiles', localField: '_id', foreignField: 'user_id', as: 'profiles' } }
];

const rows = await User.native().aggregate(pipeline, {
  comment: 'users-with-profiles',
  maxTimeMS: 2000
}).toArray();
```

That gives the lower driver layer the full pipeline and full options object.

---

#### **11.3 Treat `dump()` as the builder diagnostic, not a query-plan diagnostic**

`dump()` prints builder state:

* filter
* pipeline, only when aggregation mode is enabled
* options

It does **not** ask MongoDB for a query plan.

```js picker
User
  .query()
  .where('active', true)
  .hint({ active: 1 })
  .dump();
```

Use it to verify what the builder has recorded before execution.

---

### **12. What a Future Builder Improvement Could Add**

🧪 **Design notes, not current API**

The current builder source does not implement these, but they would be natural extension points if RawMongo chooses to expand diagnostics later:

| Possible addition           | Why it would help                                                                |
| --------------------------- | -------------------------------------------------------------------------------- |
| `build()`                   | Makes `explain()` and tests able to inspect final filter/options/pipeline safely |
| `aggregateOptions(options)` | Lets aggregation-mode `get()` forward command-level options                      |
| `countOptions(options)`     | Lets `count()` use options without replacing the current simple method           |
| `clone()`                   | Allows diagnostic variants without mutating the original builder                 |
| `toPipeline()`              | Exposes final aggregation pipeline without executing                             |
| `toFindCommand()`           | Exposes final find command shape for tests and logging                           |
| cursor-level `explain()`    | Makes `Collection.explain().find()` and builder explain routes viable            |

> **Note**
> These are not documented as existing APIs. They are listed only to clarify the current boundary and the smallest source-compatible directions for future evolution.

---

### **13. Chapter Summary**

`QueryBuilder` supports index-aware query *expression*, but not index management or complete query diagnostics.

The core rules are:

* use `hint()`, `collation()`, `comment()`, `maxTimeMS()`, and `readConcern()` only with awareness of the terminal path
* normal `get()` forwards `_options` to `find()`
* aggregation `get()` only translates sort, skip, limit, and projection into pipeline stages
* `count()` ignores `_options`
* `paginate()` uses `_options` for the page query but not for the count query
* index creation and inspection belong to `Collection` / `Model.native()`
* builder-level `explain()` is not reliable in the shown source because it calls missing `build()`
* collection-level `find` / `aggregate` explain also depends on cursor-level explain support, which is not visible in the retrieved cursor source

For production use, keep the split clear: **build queries with `QueryBuilder`; manage indexes and perform deep diagnostics with the driver-facing collection layer.**