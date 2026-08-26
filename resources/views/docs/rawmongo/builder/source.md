---
title: Source-Proven Limitations
description: HAPTER 10 — Source-Proven Limitations, Known Defects, and Consumer Hardening Guide
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/source
category: Source-Proven Limitations
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---
*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Exists**

By this point, the public API is clear. What matters now is the other half of production use:

**Which behaviors in `QueryBuilder` are safe to lean on, which ones are merely sharp edges, and which ones are genuine defects in the shown source?**

That distinction matters because `QueryBuilder` is intentionally thin. It delegates heavily to `Collection`, inherits important behavior from `Model`, and leaves some capabilities to lower layers entirely. In practice, that means the safest way to consume the builder is not “use only builder methods,” but “use the builder where its semantics are explicit, and drop to adjacent layers when they are better fits.”   

---

### **2. Risk Taxonomy for This Module**

| Category                   | Meaning in this chapter                                                                                              | Typical example                                                                                     |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| ✅ **Confirmed defect**     | The shown implementation directly contains a broken or internally inconsistent path                                  | `QueryBuilder.explain()` references `this.build()` even though this class does not define `build()` |
| ✅ **Confirmed limitation** | The behavior is working as coded, but narrower than the method names or surrounding fluency might suggest            | aggregation `get()` does not forward all stored native options                                      |
| ✅ **Confirmed sharp edge** | The behavior is deliberate or at least explicit in code, but easy to misuse in real applications                     | `first()` mutates the builder with `limit(1)`                                                       |
| ⚠️ **Needs verification**  | The code strongly suggests a problem, but runtime safety still depends on surrounding implementations not shown here | callers relying on `QueryBuilder.explain()` without patching                                        |

That taxonomy is important because not every surprising behavior is a bug. Some are simply part of the module’s contract as currently written. 

---

### **3. Confirmed Defects in the Shown Source**

#### **3.1 `QueryBuilder.explain()` is not self-contained as written**

`QueryBuilder.explain()` immediately does this:

```js picker
const { filter, options } = this.build();
```

But the shown `QueryBuilder` class does not define `build()`. That means the method, as shown, has an unresolved dependency inside its own class body. The method also does not actually use `filter` after destructuring it; it continues to read from `this._filter` and `this._options`. 

By contrast, `Collection.explain()` is implemented explicitly and returns an object exposing `find`, `aggregate`, and `count` explain helpers, and `Model.explain()` simply delegates to `this._collection().explain(verbosity)`. Those two lower-layer surfaces are complete in the code provided.  

> **Warning**
> In the shown source, the builder-level explain path should be treated as broken until the missing `build()` dependency is added or replaced.

##### **Safer alternatives**

```js picker
// Collection-level explain
const plan = await User.native()
  .explain('queryPlanner')
  .find({ active: true });

// Model-level explain passthrough
const plan = await User.explain('queryPlanner').find({ active: true });
```

Those alternatives are grounded in actual collection/model code, not in a partially wired builder method.  

---

#### **3.2 The builder’s explain surface is weaker than the collection explain surface**

This is separate from the missing `build()` issue.

Even if `build()` existed, `QueryBuilder.explain()` only tries to explain the builder’s current `find()` or aggregation state. `Collection.explain()` is broader and explicitly supports explaining `find`, `aggregate`, and `count` operations through one returned helper object. That makes the lower-level surface more complete for explain workflows in the current codebase.  

> **Note**
> This is not a crash defect by itself. It is a capability gap, but it matters because users may assume the higher-level builder surface is the richer one. In this case, it is not.

---

### **4. Confirmed Limitations in the Builder Execution Model**

#### **4.1 Aggregation `get()` does not forward all stored native modifiers**

The builder exposes `hint()`, `collation()`, `comment()`, `maxTimeMS()`, and `readConcern()`, each of which writes into `_options`. In normal mode, `get()` passes the full `_options` object into `collection.find(this._filter, this._options).toArray()`. But in aggregation mode, `get()` does not pass `_options` into `collection.aggregate(...)`. Instead, it only rewrites four fields into pipeline stages:

* `sort`
* `skip`
* `limit`
* `projection` 

That means a chain like this:

```js picker
User.query()
  .join('profiles', '_id', '=', 'userId')
  .comment('report')
  .maxTimeMS(2000)
  .get();
```

records those modifiers, but the shown aggregation `get()` path does not forward them to `aggregate(...)`. 

> **Warning**
> The builder API lets you record native modifiers uniformly, but the current `get()` implementation does not apply them uniformly across normal and aggregation reads.

##### **Consumer guidance**

Use raw `Collection.aggregate(pipeline, options)` or `Model.aggregate(pipeline, options)` when aggregation-specific options must be passed through exactly. `Model.aggregate(...)` delegates directly to the collection.  

---

#### **4.2 `paginate()`, `chunk()`, and `lazy()` are not just alternate views of `get()`**

All three methods bypass `get()` and create direct `find()` cursors or `find(...).toArray()` flows themselves. Because of that, they do **not** inherit the builder’s cache interception logic, and they do **not** honor `_pipeline` / `_isAggregation` by switching into `aggregate()`. They also hydrate with `new this.modelClass(doc)` directly when model context exists, instead of using the `_hydrateMany()` fast path used by `get()`.  

`chunkById()` is the exception. It repeatedly calls `get()`, so it *does* preserve cache interception, aggregation execution, and the model bulk-hydration fast path where available. 

> **Warning**
> A builder chain with `join()` or `inRandomOrder()` is only aggregation-aware on `get()`-based routes. `paginate()`, `chunk()`, and `lazy()` remain direct `find()` paths.

##### **Consumer guidance**

* Use `get()`, `first()`, `find()`, `value()`, `pluck()`, `exists()`, or `chunkById()` when your chain depends on builder-driven aggregation behavior.
* Use `paginate()`, `chunk()`, or `lazy()` only when their direct `find()` semantics are actually what you want. 

---

#### **4.3 Atomic metadata can be wrapped as a model instance**

`QueryBuilder.findOneAndUpdate(...)` and `QueryBuilder.findOneAndDelete(...)` both do the same final step:

```js picker
if (result && this.modelClass) {
    return new this.modelClass(result);
}
```

The underlying `Collection.findOneAndUpdate(...)` and `Collection.findOneAndDelete(...)` can return either `res.value` by default or the full command response when `includeResultMetadata` is requested. The builder does not special-case the metadata path. So in model context, a truthy metadata object can be wrapped into `new this.modelClass(result)` just as if it were a plain document.  

> **Warning**
> If you need `includeResultMetadata`, prefer the lower-level collection or model raw pass-through, not the builder-level atomic convenience wrapper.

##### **Safer alternatives**

```js picker
// Raw result metadata
const res = await User.findOneAndUpdate(
  { email: 'a@example.com' },
  { $set: { active: true } },
  { includeResultMetadata: true, returnDocument: 'after' }
);

// Hydrated document only
const doc = await User.findOneAndUpdateModel(
  { email: 'a@example.com' },
  { $set: { active: true } },
  { returnDocument: 'after' }
);
```

Those alternatives are directly provided by `Model` and align more cleanly with either raw metadata or hydrated-document intent. 

---

### **5. Confirmed Sharp Edges That Are Easy to Misuse**

#### **5.1 `leftJoin()` is only an alias, and `join()` ignores `operator`**

`join(table, localField, operator = "=", foreignField)` always appends a `$lookup` stage with `from`, `localField`, `foreignField || localField`, and `as: table`. The `operator` argument is accepted but never read. `leftJoin(...)` simply returns `this.join(...)` with no additional logic. 

That means the names are more expressive than the runtime behavior:

* there is no SQL-style operator planning
* there is no separate outer-join-specific implementation
* `leftJoin()` is naming sugar only

> **Note**
> This is not broken code. It is just much narrower than the method names may initially suggest.

---

#### **5.2 Mutating terminal helpers are easy to reuse accidentally**

These helpers mutate builder state before executing:

* `first()` sets `limit(1)`
* `find(id)` adds an `_id` filter and then calls `first()`
* `value(column)` adds projection and calls `first()`
* `pluck(column)` adds projection and calls `get()`
* `exists()` calls `first()`
* `chunkById()` adds ascending `_id` sort, a limit, and repeated `_id > lastId` filters over time 

Because the builder does not clone or reset itself after execution, those mutations remain on the instance for later calls.

> **Warning**
> Reusing a builder after a scalar helper or `chunkById()` should be treated as unsafe unless the persisted state is intentional.

##### **Safer pattern**

```js picker
const email = await User.query().where('active', true).value('email');
const rows  = await User.query().where('active', true).get();
```

Create a fresh builder per distinct terminal intent.

---

#### **5.3 `_id` auto-casting is method-specific, not uniform**

The builder has three different `_id` conversion rules:

* `find(id)` uses `ObjectId.isValid(id)` before casting
* `where('_id', value)` casts any string with length `24`
* `whereIn('_id', values)` and `whereNotIn('_id', values)` cast array members whose string length is `24` 

That means the same textual `_id` value can be treated differently depending on which method you called.

> **Note**
> This is a compatibility hazard more than a correctness guarantee. Consumers should not assume one universal `_id` coercion policy across the builder.

---

#### **5.4 `count()` and `exists()` answer different questions**

`count()` always calls `collection.countDocuments(this._filter)`. It ignores projection, skip, limit, sort, `_pipeline`, `_isAggregation`, and cache settings. `exists()`, by contrast, uses `first()`, which means it flows through `get()` and therefore *does* inherit aggregation mode and cache interception when configured. 

So these two expressions are not equivalent:

```js picker
await q.count() > 0
await q.exists()
```

They may even execute against different underlying query styles when aggregation mode is enabled.

---

#### **5.5 `inRandomOrder()` snapshots sample size at call time**

`inRandomOrder()` pushes:

```js picker
{ $sample: { size: this._options.limit || 100 } }
```

into the pipeline at the moment the method is called. If no limit has been set yet, the sample size defaults to `100`. A later call to `limit(5)` does not rewrite the already-created `$sample` stage. 

> **Tip**
> Call `limit(n)` before `inRandomOrder()` when exact sample size matters.

If exact random sample semantics are the whole goal, `Collection.random(size)` and `Model.random(size)` are clearer alternatives because they directly build `$sample: { size }`.  

---

#### **5.6 Plain-document `pluck()` is weaker than collection `pluck()`**

`QueryBuilder.pluck(column)` uses `doc.get(column)` when the returned object exposes `get()`, otherwise it uses direct property access with `doc[column]`. By contrast, `Collection.pluck(field, filter)` explicitly traverses dotted paths with `field.split(".").reduce(...)`.  

That means a plain-document builder call like:

```js picker
await collection.table().pluck('profile.email');
```

is not equivalent to:

```js picker
await collection.pluck('profile.email');
```

> **Tip**
> Use `Collection.pluck()` or `Model.pluck()` when dotted-path extraction on raw documents is a requirement. Use builder `pluck()` when you want fluent filtering and can rely on flat fields or model getters.

---

### **6. Cache Identity and Cache-Safety Notes**

#### **6.1 What the cache key includes**

The builder’s `_generateCacheKey()` hashes only this signature:

* `collection.collectionName`
* `_filter`
* `_options`
* `_pipeline` 

It does **not** serialize:

* `_cacheTTL`
* `modelClass`
* `cacheEngine`

So the cache key is state-based, but it is specifically based on collection name + query state, not on every builder property.

#### **6.2 Practical consequence**

Changing only the TTL with `cache(60)` vs `cache(300)` does not change the key. That does not necessarily mean the cache behavior is wrong, because final expiry behavior is delegated to `cacheEngine.getOrFetch(...)`. But it does mean TTL is an execution policy, not part of query identity as the builder defines it. 

> **Note**
> This is a design choice in the shown implementation, not necessarily a defect. It only becomes risky when callers assume TTL changes imply distinct cache keys.

---

### **7. Consumer Hardening Playbook**

#### **7.1 Use the right layer for the job**

| Need                                | Prefer                                                                  | Why                                                                   |
| ----------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| explain plans                       | `Collection.explain()` or `Model.explain()`                             | builder explain is incomplete as shown                                |
| exact aggregation options           | raw `Collection.aggregate(pipeline, options)` or `Model.aggregate(...)` | aggregation `get()` does not forward all stored native modifiers      |
| dotted-path pluck on raw docs       | `Collection.pluck()` / `Model.pluck()`                                  | builder pluck does not traverse dotted paths on plain docs            |
| exact random sample size            | `Collection.random(size)` / `Model.random(size)`                        | builder `inRandomOrder()` snapshots from current limit or `100`       |
| raw metadata from atomic operations | collection/model raw atomic helpers                                     | builder may wrap metadata as a model                                  |
| session / transaction control       | lower driver layer or `Model.native()`                                  | most builder helpers do not accept explicit options for that use case |

These are not style preferences. They follow directly from how the builder delegates to the collection and from which capabilities remain better exposed in adjacent layers.   

---

#### **7.2 Keep builders short-lived**

`QueryBuilder` has no clone method and no reset method in the shown class. The safest application pattern is:

* create a builder
* finish one terminal operation
* discard it

This is especially important after `first()`, `find()`, `value()`, `pluck()`, `exists()`, and `chunkById()`, all of which leave mutated state behind. 

---

#### **7.3 Prefer explicit atomic overloads**

Because `findOneAndUpdate(arg1, arg2, arg3)` and `findOneAndDelete(arg1, arg2)` use narrow option-shape checks, the safest call forms are the explicit ones:

```js picker
await builder.findOneAndUpdate(filter, update, options);
await builder.findOneAndDelete(filter, options);
```

That avoids accidental interpretation of an options object as an update document or vice versa. 

---

#### **7.4 Treat `dd()` as a local-only emergency tool**

`dd()` simply calls `dump()` and then `process.exit(1)`. Combined with the `node:crypto` import used for cache-key hashing, this reinforces that the module is Node/server-oriented and that `dd()` is a process-killing debug shortcut, not a logging helper for live services. 

> **Warning**
> In production code, use `dump()` or external logging. Reserve `dd()` for disposable local debugging.

---

### **8. Maintainer Change-Risk Matrix**

This section is for anyone evolving the module itself.

| Behavior                                                     | Why changing it is risky                                                  | Safer evolution path                                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| mutating terminal helpers                                    | existing callers may already rely on state carry-forward                  | add non-mutating alternatives instead of silently changing current methods                |
| method-specific `_id` coercion                               | callers may depend on current casting behavior                            | add explicit coercion helpers, then deprecate inconsistent behavior deliberately          |
| `leftJoin()` as alias                                        | callers may depend on current `$lookup`-only semantics                    | introduce a new method for richer join behavior instead of changing `leftJoin()` silently |
| `paginate()` / `chunk()` / `lazy()` as direct `find()` paths | changing them to honor aggregation or cache would alter runtime semantics | add new helpers rather than repurposing existing ones                                     |
| metadata wrapping in builder atomics                         | some code may already be depending on current truthy-wrap behavior        | special-case metadata only behind an opt-in or a new helper                               |
| cache-key signature                                          | cache reuse depends on current identity rules                             | version cache namespaces or add explicit cache-key strategies                             |

The important principle is simple: many of this module’s sharp edges are already part of its observable contract. Cleaning them up without a migration path would still be a breaking change.  

---

### **9. Chapter Summary**

`QueryBuilder` is usable and productive, but its safest usage depends on recognizing three categories clearly:

* **one real defect in the shown source**: `QueryBuilder.explain()` is incomplete because it references a missing `build()` method
* **several confirmed limitations**: aggregation `get()` drops some stored native modifiers, and non-`get()` terminals bypass cache and aggregation execution
* **several confirmed sharp edges**: mutating terminal helpers, method-specific `_id` coercion, metadata wrapping in model-backed atomics, dotted-path differences, and snapshot-style random sampling   

The practical result is straightforward: use the builder where its contract is narrow and explicit, and drop to `Collection`, `Model`, or `Model.native()` when you need exact driver semantics, richer explain support, session-aware operations, or raw metadata handling. That is not a workaround. It is the intended consequence of RawMongo’s layered design.   