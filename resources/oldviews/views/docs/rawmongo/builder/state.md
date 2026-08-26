---
title: State 
description: CHAPTER 7 — State Transition Atlas, Non-Equivalent Chains, and Anti-Patterns
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/state
category: State Transition Atlas
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


### **1. Purpose of This Chapter**

The earlier chapters described the builder method-by-method. This chapter answers a different question:

**What does the builder actually become as you chain methods, and which chains that look similar are not equivalent at runtime?**

That matters because `QueryBuilder` is a mutable object with several distinct terminal paths. Some helpers run through `get()`, some bypass it entirely, some mutate state before executing, and some overloads infer intent from a very small set of option keys.

This chapter is the practical “state atlas” for using the module safely in real code.

---

### **2. The Builder as a State Machine**

#### **2.1 Core mutable state**

Every `QueryBuilder` instance starts with the same internal shape:

| Field            |           Initial value | What it controls                                |
| ---------------- | ----------------------: | ----------------------------------------------- |
| `collection`     |                required | actual execution target                         |
| `modelClass`     |   `null` or model class | result hydration                                |
| `cacheEngine`    | `null` or cache adapter | cache interception                              |
| `_filter`        |                    `{}` | query predicate                                 |
| `_options`       |                    `{}` | projection, sort, skip, limit, native modifiers |
| `_pipeline`      |                    `[]` | aggregation stages added by builder helpers     |
| `_isAggregation` |                 `false` | whether `get()` uses `aggregate()`              |
| `_cacheTTL`      |                     `0` | whether `get()` consults cache                  |

> **Note**
> These underscore-prefixed fields are implementation details, but they explain every observable behavior in the module.

#### **2.2 Execution routes**

```text picker
fresh builder
   │
   ├─ mutate _filter      via where/orWhere/whereIn/whereBetween/...
   ├─ mutate _options     via select/project/orderBy/skip/limit/...
   ├─ mutate _pipeline    via join/leftJoin/inRandomOrder
   ├─ mutate _cacheTTL    via cache
   │
   ├─ get / first / firstOrFail / find / value / pluck / exists / doesntExist / chunkById
   │      └─ optional cache -> find() OR aggregate() -> optional hydration
   │
   ├─ paginate / chunk / lazy
   │      └─ direct find() path
   │
   ├─ count
   │      └─ countDocuments(_filter)
   │
   ├─ insert / update / delete / increment / decrement
   │      └─ direct write helpers
   │
   └─ findOneAndUpdate / findOneAndDelete
          └─ overload resolution -> collection atomic helper
```

The important point is not just that these routes are different. It is that **the same builder state can lead to different database behavior depending on which terminal method you choose**.

---

### **3. State Walkthroughs**

### **3.1 Plain collection read**

#### **Code**

```js picker
const rows = await collection
  .table()
  .where('active', true)
  .orderBy('createdAt', 'desc')
  .limit(10)
  .get();
```

#### **State transitions**

| Step                           | `_filter`                                    | `_options`                               | `_pipeline` | `_isAggregation` |
| ------------------------------ | -------------------------------------------- | ---------------------------------------- | ----------- | ---------------- |
| new builder                    | `{}`                                         | `{}`                                     | `[]`        | `false`          |
| `where('active', true)`        | `{ active: true }`                           | `{}`                                     | `[]`        | `false`          |
| `orderBy('createdAt', 'desc')` | unchanged                                    | `{ sort: { createdAt: -1 } }`            | `[]`        | `false`          |
| `limit(10)`                    | unchanged                                    | `{ sort: { createdAt: -1 }, limit: 10 }` | `[]`        | `false`          |
| `get()`                        | executes `find(_filter, _options).toArray()` | unchanged after execution                | unchanged   | `false`          |

#### **Outcome**

* no cache unless one was manually injected at construction
* no hydration
* returns plain documents
* builder state remains on the instance after execution

This is the lightest fluent path in the module.

---

### **3.2 Model read with cache and hydration**

#### **Code**

```js picker
const rows = await User
  .query()
  .where('active', true)
  .cache(60)
  .get();
```

#### **State transitions**

| Step                    | Important effect                                                                                    |
| ----------------------- | --------------------------------------------------------------------------------------------------- |
| `User.query()`          | builder is created with `collection`, `modelClass`, and `cacheEngine`                               |
| `where('active', true)` | `_filter` becomes `{ active: true }`                                                                |
| `cache(60)`             | `_cacheTTL` becomes `60`                                                                            |
| `get()`                 | uses `cacheEngine.getOrFetch(...)` if the cache engine exists and TTL is positive                   |
| post-fetch              | hydrates with `modelClass._hydrateMany(rawResults)` when available, otherwise `new modelClass(doc)` |

#### **Outcome**

This chain is different from the plain collection path in three ways:

1. it can consult cache
2. it can hydrate
3. it inherits its collection and cache context from `Model.query()`, not from manual builder wiring

> **Tip**
> If you want cache-aware reads without manually constructing a builder, the model path is the intended route.

---

### **3.3 Same chain, different terminal method**

This is the most important non-equivalence in the module.

#### **Base chain**

```js picker
const base = User
  .query()
  .where('active', true)
  .join('profiles', '_id', '=', 'userId')
  .orderBy('createdAt', 'desc');
```

At this point, the builder has:

* `_filter = { active: true }`
* `_pipeline = [ { $lookup: ... } ]`
* `_isAggregation = true`
* `_options.sort = { createdAt: -1 }`

#### **Terminal comparison**

| Terminal method   | Actual DB behavior                                                                  | Honors `$lookup`? |        Uses cache? | Hydration path                               |
| ----------------- | ----------------------------------------------------------------------------------- | ----------------: | -----------------: | -------------------------------------------- |
| `get()`           | `aggregate([{ $match }, ...pipeline, { $sort }]).toArray()`                         |               Yes | Yes, if configured | `_hydrateMany()` fast path when model-backed |
| `first()`         | `limit(1)` then same `get()` path                                                   |               Yes |                Yes | same as `get()`                              |
| `exists()`        | `first()` then boolean cast                                                         |               Yes |                Yes | same as `get()`                              |
| `paginate(10, 1)` | `countDocuments(_filter)` + `find(_filter, { ..._options, skip, limit }).toArray()` |            **No** |             **No** | `new modelClass(doc)` only                   |
| `chunk(100, fn)`  | `find(_filter, _options)` cursor                                                    |            **No** |             **No** | `new modelClass(doc)` only                   |
| `lazy()`          | `find(_filter, _options)` cursor                                                    |            **No** |             **No** | `new modelClass(doc)` only                   |

#### **Why this matters**

A chain that contains `join()` or `inRandomOrder()` only becomes aggregation-aware on `get()`-based paths. Choosing `paginate()`, `chunk()`, or `lazy()` does **not** preserve that pipeline behavior.

> **Warning**
> `join()` + `paginate()` is not “aggregation pagination.” It is a count plus a normal `find()`.

---

### **3.4 Method order changes the query**

#### **Case A — `limit()` before `inRandomOrder()`**

```js picker
const rows = await collection
  .table()
  .limit(5)
  .inRandomOrder()
  .get();
```

##### **Effective aggregation**

```js picker
[
  { $match: ... },
  { $sample: { size: 5 } },
  { $limit: 5 }
]
```

The sample size is captured from the current `_options.limit` when `inRandomOrder()` runs.

#### **Case B — `limit()` after `inRandomOrder()`**

```js picker
const rows = await collection
  .table()
  .inRandomOrder()
  .limit(5)
  .get();
```

##### **Effective aggregation**

```js picker
[
  { $match: ... },
  { $sample: { size: 100 } },
  { $limit: 5 }
]
```

#### **Result**

Both chains return at most five rows, but they do **not** sample from the same population. In the second case, `$sample` was already created with the default size `100`.

> **Tip**
> When random sample size matters, call `limit(n)` before `inRandomOrder()`.

---

### **3.5 Reuse contamination: terminal helpers that change state**

`QueryBuilder` has no clone method and no automatic state reset. Some terminal helpers mutate the builder before running.

#### **Example: `value()` contaminates projection and limit**

```js picker
const q = User.query().where('active', true);

const email = await q.value('email');
const rows = await q.get();
```

##### **What happens**

1. `value('email')` calls `select('email')`
2. `value()` then calls `first()`
3. `first()` sets `limit(1)`
4. later `q.get()` still sees:

   * projection limited to `email`
   * limit still set to `1`

#### **Example: `exists()` also contaminates limit**

```js picker
const q = User.query().where('active', true);

const hasAny = await q.exists();
const rows = await q.get();
```

`exists()` delegates to `first()`, so the later `get()` still carries `limit(1)`.

#### **Safer pattern**

```js picker
const email = await User.query().where('active', true).value('email');
const rows  = await User.query().where('active', true).get();
```

> **Warning**
> Treat `first()`, `find()`, `value()`, `pluck()`, and `chunkById()` as stateful helpers, not read-only inspectors.

---

### **3.6 `orWhere()` reshapes the filter**

`orWhere()` is not just “append one more condition.” It can replace the whole filter object.

#### **Case A — empty builder**

```js picker
const q = collection.table().orWhere('role', 'admin');
```

##### **Filter shape**

```js picker
{
  $or: [
    { role: 'admin' }
  ]
}
```

#### **Case B — existing normal filter**

```js picker
const q = collection
  .table()
  .where('role', 'admin')
  .orWhere('role', 'manager');
```

##### **Filter shape**

```js picker
{
  $or: [
    { role: 'admin' },
    { role: 'manager' }
  ]
}
```

#### **Case C — add a normal `where()` after that**

```js picker
const q = collection
  .table()
  .where('role', 'admin')
  .orWhere('role', 'manager')
  .where('active', true);
```

##### **Filter shape**

```js picker
{
  $or: [
    { role: 'admin' },
    { role: 'manager' }
  ],
  active: true
}
```

That final shape means:

* `(role = admin OR role = manager)`
* `AND active = true`

> **Note**
> This behavior is correct for MongoDB filter documents, but it is important to understand because `orWhere()` can replace the builder’s entire `_filter` object.

---

### **3.7 `count()` and `exists()` are different queries**

These helpers are easy to read as equivalents, but they are not.

#### **Code**

```js picker
const q = collection
  .table()
  .join('profiles', '_id', '=', 'userId');
```

#### **Comparison**

| Helper     | Actual behavior                           |      Pipeline-aware? |        Mutates builder? |
| ---------- | ----------------------------------------- | -------------------: | ----------------------: |
| `count()`  | `countDocuments(_filter)`                 |                   No |                      No |
| `exists()` | `first()` -> `get()` -> aggregate or find | Yes, on `get()` path | Yes, through `limit(1)` |

#### **Practical meaning**

* `count()` ignores the aggregation pipeline
* `exists()` honors the aggregation pipeline
* `exists()` leaves `limit(1)` behind on the builder

So even though both sound like “presence checks,” they are materially different operations.

---

### **3.8 Atomic overload trap**

The atomic passthroughs are convenient, but `findOneAndUpdate()` uses very narrow option detection in the 2-argument form.

#### **Safe explicit form**

```js picker
await builder.findOneAndUpdate(
  { email: 'a@example.com' },
  { $set: { active: true } },
  { includeResultMetadata: true, returnDocument: 'after' }
);
```

This is explicit and unambiguous.

#### **Convenient current-filter form that works**

```js picker
await User
  .query()
  .where('email', 'a@example.com')
  .findOneAndUpdate(
    { $set: { active: true } },
    { returnDocument: 'after' }
  );
```

This works because `returnDocument` is one of the keys the builder recognizes as “this second argument is options.”

#### **Trap form**

```js picker
await User
  .query()
  .where('email', 'a@example.com')
  .findOneAndUpdate(
    { $set: { active: true } },
    { includeResultMetadata: true }
  );
```

#### **How the builder interprets that call**

Because the builder only checks `returnDocument`, `upsert`, `sort`, and `projection`, the second argument above is **not** recognized as options.

So the builder treats the call as:

```js picker
collection.findOneAndUpdate(
  { $set: { active: true } },   // interpreted as filter
  { includeResultMetadata: true }, // interpreted as update
  {}
)
```

That is almost certainly not what the caller intended.

> **Warning**
> When using atomic passthroughs, the shortest call is not always the safest call.

#### **Best practice**

Use the fully explicit overload whenever options matter:

```js picker
await builder.findOneAndUpdate(filter, update, options);
await builder.findOneAndDelete(filter, options);
```

---

### **3.9 Cache identity is state-based, not intent-based**

The builder’s cache key is generated from this serialized signature:

```js picker
{
  col: this.collection.collectionName,
  filter: this._filter,
  opts: this._options,
  pipe: this._pipeline,
}
```

Then it is hashed as `qry:<sha1>`.

#### **What this means**

| Change                          | Changes cache key? | Why                            |
| ------------------------------- | -----------------: | ------------------------------ |
| different filter                |                Yes | `filter` is serialized         |
| different projection/sort/limit |                Yes | `opts` is serialized           |
| different aggregation pipeline  |                Yes | `pipe` is serialized           |
| different TTL only              |                 No | `_cacheTTL` is not serialized  |
| different model class only      |                 No | `modelClass` is not serialized |
| different collection name       |                Yes | `col` is serialized            |

#### **Important consequences**

##### **TTL does not namespace the cache key**

Changing:

```js picker
.cache(60)
```

to:

```js picker
.cache(300)
```

does not change the key. Whether a cache entry is refreshed anyway depends on the injected cache engine’s `getOrFetch(...)` implementation.

##### **Logically equivalent filters may still hash differently**

🧪 **Implementation inference**

Because the signature is built from raw `JSON.stringify(...)` over live objects, semantically equivalent filters can still hash differently if their property insertion order differs.

That is not necessarily a bug, but it is a real consequence of the current implementation.

> **Note**
> The cache stores raw query results before hydration. That keeps the cache layer independent from model instance construction.

---

### **4. Anti-Pattern Catalog**

| Anti-pattern                                                                          | Why it is risky                                                          | Safer pattern                                               |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Reusing a builder after `first()`, `value()`, `pluck()`, `exists()`, or `chunkById()` | those helpers mutate projection, limit, or `_id` progression state       | create a fresh builder for each distinct terminal read      |
| Using `join()` and then calling `paginate()`, `chunk()`, or `lazy()`                  | those helpers bypass the builder’s aggregation execution path            | use `get()`-based paths when the pipeline must apply        |
| Calling `inRandomOrder()` before `limit()`                                            | `$sample.size` is frozen at call time                                    | call `limit()` first                                        |
| Assuming `count()` means “count after join / pagination / limit”                      | `count()` only uses `_filter`                                            | use the count that matches your actual execution path       |
| Assuming `limit(1)` makes `update()` or `delete()` single-document                    | write helpers use `updateMany()` / `deleteMany()`                        | use atomic single-document helpers explicitly               |
| Using short atomic overloads with unusual option objects                              | `findOneAndUpdate()` only recognizes a few keys as options in 2-arg mode | prefer explicit `(filter, update, options)`                 |
| Treating `cache(ttl)` as a cache namespace                                            | TTL does not change the key                                              | treat TTL as expiry policy, not identity                    |
| Calling `dd()` in service code                                                        | it calls `process.exit(1)`                                               | use `dump()` instead                                        |
| Trusting `explain()` without patching                                                 | the method references `this.build()` which is not defined in the class   | use lower-level explain behavior until the builder is fixed |
| Expecting dotted-path `pluck()` on plain documents                                    | builder uses `doc[column]` unless a getter exists                        | use model getters or lower-level `Collection.pluck()`       |

---

### **5. Operator’s Checklist**

Use this checklist when writing production code against the builder:

1. **Choose the entry path intentionally.**
   Use `Model.query()` for hydration and cache inheritance. Use `collection.table()` for plain-document speed and simplicity.

2. **Treat terminal helpers as execution choices, not aliases.**
   `get()`, `paginate()`, `chunk()`, `lazy()`, `count()`, and atomic passthroughs are different routes.

3. **Assume builder reuse is unsafe unless you have inspected the state.**
   When in doubt, use a fresh builder.

4. **Prefer explicit atomic overloads when options are involved.**
   Brevity is not worth overload ambiguity.

5. **Use `dump()` before debugging with live data.**
   Reserve `dd()` for disposable local debugging only.

---

### **6. Chapter Summary**

`QueryBuilder` becomes much easier to use once you stop thinking of it as a bag of chainable methods and start thinking of it as a **mutable execution state** with several distinct terminal routes.

The most important truths from this chapter are:

* similar-looking chains are often **not equivalent**
* terminal helper choice matters as much as filter construction
* builder reuse can silently carry projection, limit, pipeline, and cache-related state forward
* `join()` and `inRandomOrder()` only matter on `get()`-based execution paths
* atomic convenience overloads are useful, but the explicit forms are safer
* cache identity is derived from serialized state, not from human intent

Those are the behaviors that matter most in real applications, tests, operational scripts, and maintenance tooling.

**Source anchors used in this chapter:** `builder.js` 18–29, 65–118, 122–173, 180–199, 206–607; `model.js` 110–112, 126–186, 504–513; `collection.js` 252–269, 555–560, 567–590.
