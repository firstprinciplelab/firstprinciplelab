---
title: Cache Semantics,
description: CHAPTER 16 — Cache Semantics, Query Identity, and Consistency Boundaries
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/cache-semantics
category: API Reference
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---
*(Production-Grade, Enterprise-Level Documentation)*

---


### **1. Why This Chapter Exists**

`QueryBuilder` includes a small but important cache hook. It is not a full cache subsystem, and it does not define eviction, invalidation, serialization policy, distributed locking, stampede protection, or cache storage. Instead, the builder accepts an injected cache engine, records a TTL through `cache(seconds)`, and lets `get()` optionally wrap the database read with `cacheEngine.getOrFetch(...)`. 

That design is powerful because it keeps query caching close to query construction. It is also easy to misuse if you assume the builder invalidates cached reads after writes, includes every runtime detail in the cache key, or caches hydrated model instances. The source code proves a narrower contract.

---

### **2. Cache Surface Summary**

#### **2.1 Public cache-related API**

| Surface                       | Type                    | Purpose                                       | Stable?             |
| ----------------------------- | ----------------------- | --------------------------------------------- | ------------------- |
| `cache(seconds)`              | `QueryBuilder` method   | Sets `_cacheTTL` and returns `this`           | ✅ Public            |
| constructor `cache` parameter | constructor arg         | Injects cache adapter as `this.cacheEngine`   | ✅ Publicly relevant |
| `Model.setCache(cache)`       | `Model` static method   | Sets model-level cache engine                 | ✅ Public            |
| `Model._cacheEngine()`        | internal model helper   | Resolves subclass cache or global model cache | ⚠️ Internal         |
| `_generateCacheKey()`         | internal builder helper | Builds deterministic-ish query cache key      | ⚠️ Internal         |

`QueryBuilder` stores the cache adapter in `this.cacheEngine` during construction, initializes `_cacheTTL` to `0`, and exposes `cache(seconds)` as the only builder method that changes cache state. 

---

### **3. Where the Cache Engine Comes From**

#### **3.1 Manual construction**

The constructor accepts a third argument:

```js picker
new QueryBuilder(collection, modelClass = null, cache = null)
```

That value is stored directly:

```js picker
this.cacheEngine = cache;
```

So manual construction can make even a non-model builder cache-aware, as long as the supplied cache adapter exposes the method the builder expects. 

---

#### **3.2 Model-created builders**

Most cache-aware builders are created indirectly through `Model.query()`:

```js picker
static query() {
    return new QueryBuilder(this._collection(), this, this._cacheEngine());
}
```

`Model._cacheEngine()` returns:

```js picker
this._cache || Model._cache
```

That means a model subclass can use its own cache engine if one is present, otherwise it falls back to the global `Model._cache`. 

##### **Practical meaning**

```js picker
Model.setCache(cache);

class User extends Model {}

const users = await User
  .query()
  .where('active', true)
  .cache(60)
  .get();
```

The builder receives the model cache engine at construction time. `cache(60)` only activates it for later `get()`-based execution.

---

#### **3.3 Provider-wired cache**

`MongoServiceProvider` can wire cache support during boot. If the app container has a `cache` binding, the provider resolves it and calls:

```js picker
Model.setCache(cache);
```

The provider also binds `QueryBuilder` into the container as the class/type, not as a preconfigured query instance. 

> **Note**
> Provider cache wiring affects future `Model.query()` builders. It does not automatically inject a cache engine into every raw `collection.table()` builder.

---

### **4. Cache Activation Rules**

#### **4.1 Exact condition**

Inside `get()`, caching is used only when both of these are true:

```js picker
this._cacheTTL > 0 && this.cacheEngine
```

When that condition passes, the builder calls:

```js picker
const key = this._generateCacheKey();
rawResults = await this.cacheEngine.getOrFetch(
  key,
  performQuery,
  this._cacheTTL
);
```

Otherwise, it executes `performQuery()` directly. 

#### **4.2 What `cache(seconds)` actually does**

```js picker
cache(seconds) {
    this._cacheTTL = seconds;
    return this;
}
```

That is the entire method. It does not fetch, store, clear, or validate anything by itself. 

#### **4.3 TTL behavior**

| Call                 | Stored `_cacheTTL` |                               Cache path used by `get()`? |
| -------------------- | -----------------: | --------------------------------------------------------: |
| no `cache(...)` call |                `0` |                                                        No |
| `cache(0)`           |                `0` |                                                        No |
| `cache(-1)`          |               `-1` |                                                        No |
| `cache(60)`          |               `60` |                              Yes, if `cacheEngine` exists |
| `cache("60")`        |             `"60"` | JavaScript comparison may pass; no type validation exists |

> **Warning**
> The builder does not validate that TTL is a positive number. The only gate is `_cacheTTL > 0`.

---

### **5. Required Cache Adapter Contract**

The builder proves exactly one required cache-adapter method:

```js picker
getOrFetch(key, fetcher, ttl)
```

#### **5.1 Expected adapter behavior**

| Argument  | Meaning                                                  |
| --------- | -------------------------------------------------------- |
| `key`     | Query identity string generated by `_generateCacheKey()` |
| `fetcher` | Async function that performs the actual DB read          |
| `ttl`     | The value passed to `cache(seconds)`                     |

The builder does not define what the cache adapter stores, how expiry is calculated, whether stale values are allowed, whether the fetcher is de-duplicated, or whether errors are cached. Those behaviors belong to the injected cache engine.

#### **5.2 Minimal compatible adapter**

```js picker
class MemoryQueryCache {
  constructor() {
    this.items = new Map();
  }

  async getOrFetch(key, fetcher, ttlSeconds) {
    const now = Date.now();
    const hit = this.items.get(key);

    if (hit && hit.expiresAt > now) {
      return hit.value;
    }

    const value = await fetcher();
    this.items.set(key, {
      value,
      expiresAt: now + ttlSeconds * 1000,
    });

    return value;
  }
}
```

This adapter matches the method shape the builder expects. It is intentionally simple and does not attempt distributed locking, cross-process invalidation, or persistence.

---

### **6. Which Methods Use the Cache Path**

#### **6.1 Cache-aware methods**

A method is cache-aware only if it calls `get()`.

| Method          | Cache-aware? | Why                                       |
| --------------- | -----------: | ----------------------------------------- |
| `get()`         |          Yes | It contains the cache interception branch |
| `first()`       |          Yes | Calls `get()` after setting limit         |
| `firstOrFail()` |          Yes | Calls `first()`                           |
| `find(id)`      |          Yes | Calls `where("_id", ...).first()`         |
| `value(column)` |          Yes | Calls `select(column).first()`            |
| `pluck(column)` |          Yes | Calls `get()`                             |
| `exists()`      |          Yes | Calls `first()`                           |
| `doesntExist()` |          Yes | Calls `exists()`                          |
| `chunkById()`   |          Yes | Repeatedly calls `get()`                  |

`first()`, `find()`, `value()`, `pluck()`, `exists()`, and `chunkById()` are cache-aware, but they also mutate the builder before or during execution. 

---

#### **6.2 Methods that bypass cache**

| Method                        | Cache-aware? | Actual route                                         |
| ----------------------------- | -----------: | ---------------------------------------------------- |
| `count()`                     |           No | `collection.countDocuments(this._filter)`            |
| `paginate()`                  |           No | `countDocuments(...)` + direct `find(...).toArray()` |
| `chunk()`                     |           No | direct `find(...)` cursor                            |
| `lazy()`                      |           No | direct `find(...)` cursor                            |
| `insert()`                    |           No | collection insert helper                             |
| `update()`                    |           No | `updateMany(...)`                                    |
| `delete()`                    |           No | `deleteMany(...)`                                    |
| `increment()` / `decrement()` |           No | `updateMany(...)`                                    |
| `findOneAndUpdate()`          |           No | collection atomic helper                             |
| `findOneAndDelete()`          |           No | collection atomic helper                             |

`paginate()`, `chunk()`, and `lazy()` use direct `find()` paths, not `get()`, so they do not inherit cache interception.  

> **Warning**
> `cache(seconds)` does not affect `paginate()`, `chunk()`, `lazy()`, `count()`, or write helpers.

---

### **7. Cache Key Generation**

#### **7.1 Exact key construction**

The internal `_generateCacheKey()` method serializes this object:

```js picker
{
  col: this.collection.collectionName,
  filter: this._filter,
  opts: this._options,
  pipe: this._pipeline,
}
```

It then computes a SHA-1 digest and prefixes the result with `"qry:"`:

```js picker
return "qry:" + createHash("sha1").update(signature).digest("hex");
```

The builder imports `createHash` from `node:crypto`, which also reinforces that this module is Node-oriented. 

#### **7.2 Included in the key**

| State                | Included? | Source field                |
| -------------------- | --------: | --------------------------- |
| collection name      |       Yes | `collection.collectionName` |
| filter               |       Yes | `_filter`                   |
| options              |       Yes | `_options`                  |
| aggregation pipeline |       Yes | `_pipeline`                 |

#### **7.3 Not included in the key**

| State                  |         Included? | Consequence                                                |
| ---------------------- | ----------------: | ---------------------------------------------------------- |
| `_cacheTTL`            |                No | Changing TTL alone does not produce a different key        |
| `modelClass`           |                No | Same query state can share a key regardless of model class |
| `cacheEngine` identity |                No | Same query state uses the same key across cache engines    |
| `_isAggregation`       |   No direct field | Pipeline is included, but the boolean itself is not        |
| database name          | No explicit field | Key uses `collection.collectionName`, not db name          |
| client identity        |                No | Key does not distinguish different connected clients       |

> **Warning**
> If a shared cache engine is used across multiple databases or clients with the same collection name and same query state, the builder’s cache key does not explicitly separate those contexts. That is an inference from the key signature, not an additional feature.

---

### **8. Query Identity Gotchas**

#### **8.1 TTL is not part of query identity**

These two chains generate the same key if all other query state is equal:

```js picker
User.query().where('active', true).cache(60).get();
User.query().where('active', true).cache(300).get();
```

The TTL changes the value passed to `getOrFetch(...)`; it does not change the cache key.

#### **8.2 Options can affect the key even when not applied**

This matters most in aggregation mode.

`get()` in aggregation mode only converts these `_options` fields into pipeline stages:

* `sort`
* `skip`
* `limit`
* `projection`

But `_generateCacheKey()` serializes the entire `_options` object. That means a recorded option such as `comment()` or `maxTimeMS()` can change the cache key even though the aggregation `get()` path does not forward it to `aggregate(...)`. 

##### **Example**

```js picker
const a = User
  .query()
  .join('profiles', '_id', '=', 'userId')
  .comment('a')
  .cache(60);

const b = User
  .query()
  .join('profiles', '_id', '=', 'userId')
  .comment('b')
  .cache(60);
```

The comments are recorded in `_options`, so they affect cache identity. In the shown aggregation `get()` path, however, they are not forwarded into `collection.aggregate(...)`.

> **Note**
> This is source-proven behavior. It may be useful for cache separation, but it should not be mistaken for command-level aggregation option forwarding.

---

#### **8.3 Serialized object order matters**

🧪 **Implementation inference**

The key is based on `JSON.stringify(...)` over live JavaScript objects. In JavaScript, object property insertion order can affect JSON output. Therefore, two semantically equivalent filters may produce different cache keys if their object key order differs.

```js picker
User.query().where({ a: 1, b: 2 }).cache(60).get();
User.query().where({ b: 2, a: 1 }).cache(60).get();
```

The builder does not canonicalize filter keys before hashing.

> **Tip**
> Build cached queries consistently when you care about cache hit rate.

---

### **9. Cache and Hydration Ordering**

#### **9.1 Raw results are cached before hydration**

The `get()` method assigns `rawResults` from either `cacheEngine.getOrFetch(...)` or `performQuery()`. Only after that does it hydrate through `modelClass._hydrateMany(...)` or `new modelClass(doc)`. 

```text
get()
  -> performQuery() or cacheEngine.getOrFetch(...)
  -> rawResults
  -> optional model hydration
  -> return documents/models
```

#### **9.2 Practical consequences**

| Consequence                        | Meaning                                                                          |
| ---------------------------------- | -------------------------------------------------------------------------------- |
| cache stores query output          | The builder caches raw database results, not live model instances                |
| hydration still runs on cache hit  | Constructors, accessors, and model instance behavior remain model-layer concerns |
| cache adapter stays model-agnostic | The cache engine does not need to know about `Model`                             |
| object identity is not preserved   | Cache hits hydrate fresh instances through the builder path                      |

> **Note**
> The code does not prove the cache engine’s internal storage format. It only proves that the value returned from `getOrFetch(...)` is treated as raw results and hydrated afterward.

---

### **10. Cache Consistency and Invalidation Boundaries**

#### **10.1 The builder does not invalidate cache after writes**

The write helpers do not call `_generateCacheKey()`, `cacheEngine`, or any invalidation method. They delegate directly:

| Method         | Route                                              |
| -------------- | -------------------------------------------------- |
| `insert(data)` | `insertOne` or `insertMany`                        |
| `update(data)` | `updateMany(this._filter, { $set: data })`         |
| `delete()`     | `deleteMany(this._filter)`                         |
| `increment()`  | `updateMany(this._filter, { $inc: ... })`          |
| `decrement()`  | negative `increment()`                             |
| atomic helpers | collection `findOneAndUpdate` / `findOneAndDelete` |

The builder source shows cache interception only in `get()`. It does not define automatic invalidation after any write path.  

> **Warning**
> Cached reads can become stale after writes unless the injected cache engine or application code handles invalidation externally.

---

#### **10.2 There is no tag or collection-level invalidation API in this module**

`QueryBuilder` does not expose:

* `forget()`
* `invalidate()`
* `flush()`
* cache tags
* collection-level cache namespaces
* model-level automatic cache clearing

Any of those behaviors would have to come from the cache engine or application-level conventions. The builder itself only knows how to generate a query key and call `getOrFetch(...)`.

---

#### **10.3 Writes and cache are intentionally decoupled**

This decoupling keeps the builder small and avoids making assumptions about the cache backend. It also means consistency policy belongs above this module.

##### **Example application pattern**

```js picker
await User.query()
  .where('email', 'a@example.com')
  .update({ active: false });

// Application-owned cache policy.
// Exact API depends on your cache engine.
await cache.deleteByPrefix?.('qry:');
```

The second line is not a RawMongo builder API. It is an application convention.

---

### **11. Cache Safety Patterns**

#### **11.1 Best fit: read-mostly, short TTL queries**

```js picker
const users = await User
  .query()
  .where('role', 'admin')
  .where('active', true)
  .cache(30)
  .get();
```

Use this pattern when a stale value for a short period is acceptable.

---

#### **11.2 Best fit: deterministic reference data**

```js picker
const countries = await Country
  .query()
  .orderBy('name')
  .cache(3600)
  .get();
```

This is safer when the data changes rarely and eventual consistency is acceptable.

---

#### **11.3 Risky: frequently mutated user-specific data**

```js picker
const cart = await Cart
  .query()
  .where('user_id', user._id)
  .cache(300)
  .first();
```

This can be risky if the cart changes often and no invalidation layer exists.

---

#### **11.4 Risky: security-sensitive authorization reads**

```js picker
const permissions = await Permission
  .query()
  .where('user_id', user._id)
  .cache(600)
  .get();
```

The builder does not know when permissions change. Use short TTLs, explicit invalidation, or no cache for authorization-critical reads.

> **Warning**
> Do not rely on query-builder cache for strong authorization freshness unless your surrounding system enforces invalidation.

---

### **12. Testing Cache Behavior**

#### **12.1 Minimal fake cache**

```js picker
class SpyCache {
  constructor() {
    this.calls = [];
  }

  async getOrFetch(key, fetcher, ttl) {
    this.calls.push({ key, ttl });
    return fetcher();
  }
}
```

#### **12.2 Verify cache activation**

```js picker
import assert from 'node:assert/strict';
import { QueryBuilder } from './src/rawmongo/orm/builder.js';

const cache = new SpyCache();

const collection = {
  collectionName: 'users',
  find(filter, options) {
    return {
      async toArray() {
        return [{ name: 'Ava' }];
      },
    };
  },
};

const rows = await new QueryBuilder(collection, null, cache)
  .where('active', true)
  .cache(60)
  .get();

assert.equal(cache.calls.length, 1);
assert.equal(cache.calls[0].ttl, 60);
assert.deepEqual(rows, [{ name: 'Ava' }]);
```

This verifies the builder-side contract without requiring a real cache backend.

---

#### **12.3 Verify cache bypass**

```js picker
const cache = new SpyCache();

await new QueryBuilder(collection, null, cache)
  .where('active', true)
  .get();

assert.equal(cache.calls.length, 0);
```

Because `cache(seconds)` was not called, `_cacheTTL` remains `0`, and `get()` bypasses `getOrFetch(...)`.

---

### **13. Operational Checklist**

| Question                                           | Correct answer                                       |
| -------------------------------------------------- | ---------------------------------------------------- |
| Does `cache(seconds)` fetch immediately?           | No                                                   |
| Does caching work without a cache engine?          | No                                                   |
| Does caching work when TTL is `0` or negative?     | No                                                   |
| Which method contains cache interception?          | `get()`                                              |
| Do `paginate()`, `chunk()`, or `lazy()` use cache? | No                                                   |
| Are cached values hydrated model instances?        | No; hydration happens after raw results are returned |
| Does the cache key include TTL?                    | No                                                   |
| Does the cache key include database name?          | No explicit field                                    |
| Does the builder invalidate cache after writes?    | No                                                   |
| Does the builder validate TTL type?                | No                                                   |
| Is `_generateCacheKey()` public API?               | No                                                   |

---

### **14. Chapter Summary**

`QueryBuilder` caching is deliberately small:

* `cache(seconds)` only sets `_cacheTTL`
* `get()` is the only method that performs cache interception
* the cache adapter must provide `getOrFetch(key, fetcher, ttl)`
* cache keys are based on collection name, filter, options, and pipeline
* TTL, model class, cache engine identity, db name, and client identity are not explicitly included
* raw results are cached before model hydration
* writes do not invalidate cached reads
* consistency policy belongs to the cache engine or the application layer

That is the safest mental model: **RawMongo’s builder cache is a read-through optimization hook, not a complete consistency framework.**