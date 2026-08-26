---
title: Testing
description: CHAPTER 9 — Testing, Verification, and Safe Refactoring
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/testing
category: Testing
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---
*(Production-Grade, Enterprise-Level Documentation)*
---

### **1. Why This Chapter Matters**

`QueryBuilder` is easy to read, but it is not a trivial façade. It keeps mutable state on the instance, chooses between `find()` and `aggregate()` inside `get()`, can optionally intercept reads through a cache adapter, and can optionally hydrate arrays into model instances. It also has separate execution paths for `paginate()`, `chunk()`, `lazy()`, and `chunkById()`, which means chains that look similar are not always behaviorally equivalent.   

That makes testing part of the public usability story for this module. Good tests for `QueryBuilder` should lock down three things:

1. the builder’s **state transitions**
2. the builder’s **execution route selection**
3. the builder’s **integration context** when created from `Collection`, `Model`, `Mongo`, or provider wiring     

---

### **2. What You Should Lock Down in Tests**

#### **2.1 Core contract matrix**

| Contract area        | What should remain true                                                                                                     | Why it matters                                              |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Constructor state    | New builders start with empty `_filter`, `_options`, `_pipeline`, `_isAggregation = false`, `_cacheTTL = 0`                 | Nearly every later behavior depends on these defaults       |
| Filter parsing       | `where()`, `orWhere()`, `whereIn()`, `whereBetween()`, and `_id` auto-casting behave exactly as implemented                 | Filter shape changes execution results directly             |
| Projection mutation  | `select()`, `project()`, `value()`, and `pluck()` mutate projection state                                                   | Reusing a builder after scalar helpers can surprise callers |
| Aggregation switches | `join()`, `leftJoin()`, and `inRandomOrder()` change execution mode                                                         | Only some terminal methods honor those changes              |
| Execution split      | `get()` can aggregate; `paginate()`, `chunk()`, and `lazy()` are direct `find()` paths; `chunkById()` loops through `get()` | This is the single biggest source of behavioral mismatches  |
| Write semantics      | `update()`, `delete()`, `increment()`, and `decrement()` are many-document helpers                                          | `limit(1)` does not make them single-document writes        |
| Atomic overloads     | `findOneAndUpdate()` and `findOneAndDelete()` use narrow option-detection rules                                             | Shorter calls can be misinterpreted                         |
| Debug helpers        | `dump()` logs state; `dd()` terminates the process                                                                          | Debugging helpers should not surprise production code       |

All of these behaviors are directly visible in `builder.js`, especially the constructor, filter-building methods, retrieval methods, write helpers, pagination/chunking helpers, passthrough helpers, and debugging methods.       

> **Note**
> In production code, underscore-prefixed fields are internal. In regression tests, they are still useful when you intentionally want to pin the current implementation shape.

---

#### **2.2 High-priority regression cases**

| Behavior worth pinning                                                      | Why it is high risk                                                                                                        |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `orWhere()` can replace the entire `_filter` with an `$or` wrapper          | Later `where()` calls then combine against a different filter shape                                                        |
| `_id` casting is not uniform across all methods                             | `find(id)` uses `ObjectId.isValid()`, but `where('_id', value)` and `whereIn('_id', values)` use 24-character string rules |
| `leftJoin()` is only an alias                                               | It does not introduce distinct outer-join behavior                                                                         |
| `join()` ignores `operator`                                                 | Signature looks richer than the actual implementation                                                                      |
| `inRandomOrder()` snapshots its sample size from the current limit or `100` | Calling `limit()` later does not rewrite the existing `$sample` stage                                                      |
| `count()` only uses `_filter`                                               | It ignores pipeline, limit, skip, projection, and cache state                                                              |
| `paginate()`, `chunk()`, and `lazy()` bypass `get()`                        | They ignore cache interception and aggregation-mode execution                                                              |
| `value()`, `pluck()`, `first()`, and `exists()` mutate the builder          | Reusing the same builder afterward is dangerous                                                                            |
| `findOneAndUpdate()` 2-argument overload detection is narrow                | Some option objects are interpreted as updates instead of options                                                          |
| `QueryBuilder.explain()` references `this.build()`                          | That method is not visible in the shown class                                                                              |

These are the cases most likely to break silently during refactors because they are all “looks reasonable at call-site, behaves differently at runtime” behaviors.       

---

### **3. A Practical Test Strategy**

#### **3.1 Start with public-behavior tests**

The safest first layer is to test **what comes back** and **which collection method was used**, instead of asserting every internal field immediately.

Because the constructor simply stores the provided `collection` object and later calls methods such as `find()`, `aggregate()`, `insertOne()`, `insertMany()`, `findOneAndUpdate()`, and `findOneAndDelete()`, you can unit-test the builder with a small stub collection that only implements the methods needed for the path you are exercising.   

##### **Example — verify `get()` chooses `find()` in normal mode**

```js picker
import assert from 'node:assert/strict';
import { QueryBuilder } from '#rawmongo';

const calls = [];

const fakeCollection = {
  collectionName: 'users',
  find(filter, options) {
    calls.push({ type: 'find', filter, options });
    return {
      async toArray() {
        return [{ _id: 1, name: 'Ava' }];
      }
    };
  },
  aggregate() {
    throw new Error('aggregate() should not be called in this test');
  }
};

const q = new QueryBuilder(fakeCollection);
const rows = await q.where('active', true).limit(1).get();

assert.equal(calls.length, 1);
assert.equal(calls[0].type, 'find');
assert.deepEqual(rows, [{ _id: 1, name: 'Ava' }]);
```

##### **Example — verify `join()` flips the builder into aggregation execution**

```js picker
import assert from 'node:assert/strict';
import { QueryBuilder } from '#rawmongo';

const calls = [];

const fakeCollection = {
  collectionName: 'users',
  find() {
    throw new Error('find() should not be called in aggregation mode');
  },
  aggregate(pipeline) {
    calls.push({ type: 'aggregate', pipeline });
    return {
      async toArray() {
        return [{ _id: 1, profiles: [] }];
      }
    };
  }
};

const q = new QueryBuilder(fakeCollection);
await q.join('profiles', '_id', '=', 'userId').limit(5).get();

assert.equal(calls.length, 1);
assert.equal(calls[0].type, 'aggregate');
```

> **Tip**
> For builder tests, a stub collection is often enough. You do not need a live MongoDB process to verify route selection, state mutation, or overload interpretation.

---

#### **3.2 Add implementation-pinning tests only where the exact shape matters**

Some behaviors are subtle enough that checking internal state is justified.

##### **Example — pin `orWhere()` filter rewriting**

```js picker
import assert from 'node:assert/strict';
import { QueryBuilder } from '#rawmongo';

const q = new QueryBuilder({ collectionName: 'users' });

q.where('role', 'admin').orWhere('role', 'manager');

assert.deepEqual(q._filter, {
  $or: [
    { role: 'admin' },
    { role: 'manager' }
  ]
});
```

##### **Example — pin random-sample size snapshot**

```js picker
import assert from 'node:assert/strict';
import { QueryBuilder } from '#rawmongo';

const q = new QueryBuilder({ collectionName: 'users' });

q.limit(5).inRandomOrder();
assert.deepEqual(q._pipeline, [{ $sample: { size: 5 } }]);
```

These tests are intentionally implementation-aware. They are appropriate when your project depends on the current builder semantics and you want upgrade-time regressions to fail loudly. The underlying logic comes directly from the `orWhere()`, `inRandomOrder()`, and related builder methods.  

> **Warning**
> Internal-state tests are valuable, but they are also tighter to the current implementation. Use them for regression protection, not as your only test layer.

---

### **4. Integration Tests That Actually Matter**

#### **4.1 Entry-path integration matrix**

| Entry path                    | What to verify                                                                   |
| ----------------------------- | -------------------------------------------------------------------------------- |
| `collection.table()`          | Returns a builder over a raw collection, with plain-document behavior            |
| `Model.query()`               | Injects collection + model class + cache engine                                  |
| `Mongo.table(name)`           | Produces a builder over a collection returned by `new Mongo(name)`               |
| `MongoClient.connect()`       | Wires `Model` and `Mongo` automatically and sets the default DB name             |
| `MongoServiceProvider.boot()` | Wires the model cache when a `cache` binding exists; optionally connects eagerly |

These are not optional niceties. They are the surrounding contracts that determine how the same `QueryBuilder` class behaves in different parts of the stack. `Collection.table()` returns `new QueryBuilder(this)`, `Model.query()` returns `new QueryBuilder(this._collection(), this, this._cacheEngine())`, `Mongo.table(name)` delegates through `new Mongo(name).table()`, and `MongoClient.connect()` auto-configures both `Model` and `Mongo`. The provider then binds the `QueryBuilder` class and wires model cache at boot time when available.     

---

#### **4.2 Model-backed builder tests**

When a builder originates from `Model.query()`, the most useful tests are:

| Test                                                       | Why                                            |
| ---------------------------------------------------------- | ---------------------------------------------- |
| `get()` returns hydrated model instances                   | Confirms `modelClass` injection is working     |
| `get()` prefers `_hydrateMany()` when present              | Confirms the fast hydration path               |
| `cache()` + configured cache adapter use `getOrFetch(...)` | Confirms model cache inheritance               |
| `Model.clearCaches()` isolates tests cleanly               | Prevents collection-handle reuse between cases |

Those behaviors are all visible in `Model._cacheEngine()`, `Model._collection()`, `Model.clearCaches()`, `Model.query()`, and `QueryBuilder.get()`.   

##### **Example — use `Model.clearCaches()` in test setup**

```js picker
class User extends Model {}

beforeEach(() => {
  User.clearCaches();
});
```

That is especially useful when swapping clients, changing DB names, or running isolation-heavy integration tests because `Model._collection()` caches the resolved collection handle per subclass. 

---

#### **4.3 Provider and boot-order tests**

`MongoServiceProvider` is worth testing because it changes how builders are created indirectly:

* it binds `QueryBuilder` as a container singleton returning the class itself
* it resolves `cache` and calls `Model.setCache(cache)` during boot
* it can skip eager connection when `eagerConnect` is false
* it closes the manager during teardown 

##### **What to verify**

| Provider scenario              | Expected result                                        |
| ------------------------------ | ------------------------------------------------------ |
| register phase                 | `'QueryBuilder'` resolves to the class                 |
| boot with cache bound          | model-originated builders can inherit the cache engine |
| boot with `eagerConnect=false` | no immediate connection attempt                        |
| teardown                       | shared manager is closed                               |

> **Note**
> Provider tests belong one level above the builder itself, but they are still builder-relevant because they change whether `Model.query()` is cache-aware and whether the surrounding runtime is already connected.

---

### **5. Safe Refactoring Guide**

A common migration path is to start with raw collection code and gradually adopt the builder. That is safe, but only if you preserve behavior deliberately.

#### **5.1 Safe migrations**

| Existing raw pattern                                     | Builder replacement                                              | Safe when...                                                         |
| -------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------- |
| `collection.find(filter, options).toArray()`             | `collection.table()...get()`                                     | you do not need session-specific or driver-only options on that path |
| `collection.find(filter).sort(...).limit(...).toArray()` | `collection.table().where(filter).orderBy(...).limit(...).get()` | you are comfortable with builder mutation semantics                  |
| `collection.updateMany(filter, { $set: data })`          | `collection.table().where(filter).update(data)`                  | you explicitly want many-document behavior                           |
| `collection.deleteMany(filter)`                          | `collection.table().where(filter).delete()`                      | same many-document behavior is intended                              |
| `collection.findOneAndUpdate(filter, update, options)`   | `builder.findOneAndUpdate(filter, update, options)`              | you use the explicit 3-argument form                                 |

The builder’s write helpers are thin wrappers over collection behavior, so they are good refactor targets when the lower-level call already matches the builder’s semantics.  

---

#### **5.2 Refactors you should treat carefully**

| Existing raw pattern                                         | Why the builder is not a drop-in replacement                                                  |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `collection.aggregate([{ $sample: { size: n } }]).toArray()` | `inRandomOrder()` snapshots size from the current limit or defaults to `100`                  |
| `collection.pluck('a.b', filter)`                            | builder `pluck()` does not do dotted-path traversal on plain documents                        |
| `collection.explain(...).find(...)` / `aggregate(...)`       | `QueryBuilder.explain()` references `this.build()` in the shown file                          |
| driver calls with `options.session`                          | most builder helpers do not accept an explicit options object for session/transaction control |
| exact `findOneAndUpdate()` option shapes in 2-arg form       | builder overload detection is intentionally narrow                                            |

These boundaries come straight from the builder and collection code. `Collection.explain()` exposes explicit explain helpers, while `QueryBuilder.explain()` references a `build()` method not visible in the shown class. The driver layer also handles session injection in `executeCommand(...)`, which is another signal that explicit transactional control belongs below the builder layer.    

> **Warning**
> A successful fluent refactor is not “replace every collection call with builder syntax.” It is “replace only the calls whose semantics actually match the builder.”

---

### **6. Upgrade Checklist for This Module**

Before upgrading or refactoring around `QueryBuilder`, keep this checklist in your test suite.

| Keep a test for...                                             | Because...                                                         |
| -------------------------------------------------------------- | ------------------------------------------------------------------ |
| `first()` leaving `limit(1)` on the builder                    | later reads can become unintentionally constrained                 |
| `value()` and `pluck()` mutating projection                    | later reads can become unintentionally projected                   |
| `count()` ignoring pipeline and option state                   | it is not a synonym for “count what `get()` would return”          |
| `paginate()` / `chunk()` / `lazy()` staying on direct `find()` | aggregation mode and cache should not silently start applying      |
| `chunkById()` using `get()` and mutating `_id` state           | it is the one large-result helper that preserves `get()` semantics |
| `leftJoin()` staying an alias of `join()`                      | callers may assume SQL-like differences otherwise                  |
| `findOneAndUpdate()` option detection                          | short forms can break silently during refactors                    |
| `dd()` exiting the process                                     | this is intentional and should stay obvious                        |
| cache key structure staying state-based                        | repeated cached reads depend on serialized query identity          |
| `_id` auto-casting staying method-specific                     | callers may already rely on the current inconsistency              |

All of these are current, observable implementation details of the module. They are exactly the kind of behavior that tends to drift if someone “cleans up” the code without realizing that applications already depend on it.     

---

### **7. Recommended Testing Order**

For teams adopting this module in production, this order is usually the least risky:

| Order | What to test first                                          | Why                                                 |
| ----- | ----------------------------------------------------------- | --------------------------------------------------- |
| 1     | `Collection.table()` + `get()`                              | simplest fluent path                                |
| 2     | filter and projection mutation                              | most common source of accidental builder reuse bugs |
| 3     | `join()` / `inRandomOrder()` route selection                | confirms aggregation-mode expectations              |
| 4     | `paginate()` / `chunk()` / `lazy()` divergence from `get()` | prevents incorrect assumptions about equivalence    |
| 5     | write helpers                                               | confirms many-document semantics                    |
| 6     | atomic passthroughs                                         | confirms overload safety                            |
| 7     | `Model.query()` hydration and cache inheritance             | confirms ORM integration                            |
| 8     | provider boot and cache wiring                              | confirms framework integration                      |

That order starts with the public path most teams actually adopt first, then progressively tests the more subtle behaviors. The source code strongly supports this sequencing because the builder itself is small, but the surrounding integration layers add meaningful runtime differences.   

---

### **8. Chapter Summary**

`QueryBuilder` is safest to use when it is also easy to verify.

The main testing and refactoring rules are:

* test **routes**, not just chain syntax
* keep separate tests for `get()`-based execution and `find()`-based helpers
* treat model-backed builders as a distinct integration surface
* keep regression coverage around the module’s most surprising current behaviors
* refactor from raw collection code only when the builder’s semantics actually match the old call

That is the right way to keep the module predictable over time: not by assuming its fluency makes it simple, but by pinning the exact contracts the code currently implements.