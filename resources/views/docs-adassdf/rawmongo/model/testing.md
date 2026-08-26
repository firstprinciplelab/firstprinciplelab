---
title: Testing
description: CHAPTER 13 — Testing, Mocking, and Verification Strategies
section: rawmongo-model
docPath: rawmongo/model
category: Testing
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`model.js` is easiest to test correctly when you stop treating it as a single isolated class. The source makes it clear that real behavior is split across `Model`, `QueryBuilder`, `Collection`, `Validator`, and `MongoClient`: `Model.query()` constructs a `QueryBuilder`, most static helpers delegate to `_collection()`, instance `save()` and `delete()` delegate to collection writes, and normal application boot relies on `MongoClient.connect()` to auto-wire the ORM client and default database. That means good tests should be layered, not one-size-fits-all.   

### **1. Testing Strategy by Layer**

The most reliable test suite for `Model` usually has three layers.

| Test layer             | Keep real                                                       | Fake / stub                                | Best for                                                                       |
| ---------------------- | --------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------ |
| pure unit tests        | `Model` subclass, instance methods                              | `_collection()`, sometimes `query()`       | `save()`, `delete()`, `toJSON()`, `get()`, `set()`, relation wrapper methods   |
| builder contract tests | real `QueryBuilder`                                             | fake `Collection` with predictable methods | query mutation, cache behavior, aggregation-vs-find executor behavior          |
| integration tests      | real `MongoClient`, `Db`, `Collection`, `Model`, `QueryBuilder` | as little as possible                      | boot wiring, real hydration, cross-layer behavior, option forwarding realities |

That split matches the code structure: `Model` owns document wrapping and delegation, `QueryBuilder` owns fluent state, `Collection` owns actual command shaping, and `MongoClient.connect()` owns automatic ORM setup.   

> **Tip**
> When a behavior crosses a layer boundary, test it one layer higher than the mutation actually happens. For example, test `save()` through a model instance, not by only unit-testing `Collection.insertOne()`.

---

### **2. Best Seams to Mock**

#### **2.1 Mock `Subclass._collection()` for most model-unit tests**

This is the cleanest seam in the file. Instance methods call `_getCollection()`, which delegates to `this.constructor._collection()`, and most static helpers also forward through `_collection()`. That makes `_collection()` the narrowest place to replace the database with a stub.  

```js picker
class User extends Model {}

let calls = [];

User._collection = () => ({
  async insertOne(doc, options) {
    calls.push(["insertOne", doc, options]);
    return { insertedId: "u1" };
  },
  async updateOne(filter, update, options) {
    calls.push(["updateOne", filter, update, options]);
    return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
  },
  async deleteOne(filter, options) {
    calls.push(["deleteOne", filter, options]);
    return { acknowledged: true, deletedCount: 1 };
  },
});
```

That seam is ideal for:

* instance `save()` and `delete()`
* static pass-throughs like `updateOne()` or `watch()`
* hydrated static helpers like `findById()` when you want to stub collection return values

#### **2.2 Mock `Subclass.query()` when you only care about overload routing**

`Model.find(arg, options)` has a strict overload split:

* `string` or `ObjectId` → `this.query().find(arg)`
* everything else → `this._collection().find(arg || {}, options)` 

That means the easiest unit test for the overload boundary is often:

```js picker
User.query = () => ({
  find(id) {
    return { hydratedLookup: id };
  },
});

User._collection = () => ({
  find(filter, options) {
    return { rawCursor: true, filter, options };
  },
});
```

This lets you verify routing without needing a real builder or real collection.

#### **2.3 Use a real `QueryBuilder` when testing query semantics**

If the behavior under test is builder mutation or execution choice, do not mock the builder away. `Model.query()` constructs `new QueryBuilder(this._collection(), this, this._cacheEngine())`, so builder semantics belong in builder-aware tests, not in shallow model stubs.  

A fake collection object is enough:

```js picker
const fakeCollection = {
  collectionName: "users",
  findCalls: [],
  aggregateCalls: [],
  find(filter, options) {
    this.findCalls.push({ filter, options });
    return { toArray: async () => [{ email: "a@example.com" }] };
  },
  aggregate(pipeline) {
    this.aggregateCalls.push({ pipeline });
    return { toArray: async () => [{ email: "a@example.com" }] };
  },
};
```

That is the right level for testing:

* `get()` vs aggregation mode
* `paginate()` / `chunk()` / `lazy()` behavior
* cache key generation
* builder mutability
* `chunkById()` state changes

---

### **3. Unit Tests for Instance Behavior**

#### **3.1 Constructor and local state**

The constructor stores the input document directly in `_doc`, mirrors `_id`, and opportunistically auto-registers the subclass name for polymorphic resolution. 

```js picker
class User extends Model {}

const raw = { _id: 7, email: "ada@example.com" };
const user = new User(raw);

console.assert(user._doc === raw);
console.assert(user._id === 7);
console.assert(Model.resolve("User") === User);
```

This is a good pure unit test because no DB access is involved.

#### **3.2 Validation-before-save**

Instance `save()` always calls `validate()` first, and `validate()` only does work when `schema` is defined. It replaces `_doc` with `Validator.validate(...)` output. 

```js picker
class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
      role: { type: String, default: "user" },
    };
  }
}

User._collection = () => ({
  async insertOne(doc) {
    return { insertedId: "u1" };
  },
});

const user = new User({ email: "ada@example.com" });
await user.save();

console.assert(user._doc.role === "user");
console.assert(user._id === "u1");
```

#### **3.3 Update-path tests**

`save()` on an existing truthy `_id` builds one `$set` from every enumerable non-`_id` field and skips the write only when there are no such fields. 

```js picker
let captured = null;

User._collection = () => ({
  async updateOne(filter, update, options) {
    captured = { filter, update, options };
  },
});

const user = new User({ _id: 42, email: "ada@example.com", role: "admin" });
await user.save({ trace: true });

console.assert(JSON.stringify(captured) === JSON.stringify({
  filter: { _id: 42 },
  update: { $set: { email: "ada@example.com", role: "admin" } },
  options: { trace: true },
}));
```

#### **3.4 Delete-path tests**

`delete()` returns early when `_doc._id` is falsy and does not clear local state after deletion. 

```js picker
let deleted = null;

User._collection = () => ({
  async deleteOne(filter, options) {
    deleted = { filter, options };
  },
});

const user = new User({ _id: 9, email: "ada@example.com" });
await user.delete({ audit: true });

console.assert(JSON.stringify(deleted) === JSON.stringify({
  filter: { _id: 9 },
  options: { audit: true },
}));
console.assert(user._id === 9);
console.assert(user._doc.email === "ada@example.com");
```

---

### **4. Unit Tests for Accessors, Mutators, and Serialization**

`get()` and `set()` use cached accessor/mutator lookup metadata, `fill()` is just repeated `set()`, and `toJSON()` shallow-clones `_doc`, appends computed fields, then removes hidden fields.  

```js picker
class User extends Model {
  static hidden = ["password", "full_name"];
  static appends = ["full_name"];

  getFullNameAttribute() {
    return `${this._doc.first_name} ${this._doc.last_name}`.trim();
  }

  setPasswordAttribute(value) {
    this._doc.password = `hashed:${value}`;
  }
}

const user = new User({
  first_name: "Ada",
  last_name: "Lovelace",
});

user.set("password", "secret");

const json = user.toJSON();

console.assert(user._doc.password === "hashed:secret");
console.assert(json.password === undefined);
console.assert(json.full_name === undefined); // appended, then hidden
```

This test pins two important runtime truths:

* mutators must write into `_doc` themselves
* `hidden` removal happens after `appends` are computed.  

> **Warning**
> Because `toJSON()` is shallow, nested objects in the serialized output still share references with `_doc`. Test that explicitly if your API code mutates serialized payloads. 

---

### **5. Unit Tests for Relationship Wrappers**

Relations are mostly builder factories, not fetches. `hasOne()` is a direct alias to `hasMany()`, `belongsTo()` returns a builder constrained to `_id = null` when the foreign key is falsy, and `hasManyThrough()` explicitly mutates a related builder into aggregation mode. 

```js picker
class Profile extends Model {
  static query() {
    return {
      where(field, value) {
        return { field, value };
      },
    };
  }
}

class User extends Model {}

const user = new User({ _id: 5 });
const rel = user.hasOne(Profile);

console.assert(JSON.stringify(rel) === JSON.stringify({
  field: "user_id",
  value: 5,
}));
```

This is the right style for unit-testing semantic wrapper methods like:

```js picker
profile() {
  return this.hasOne(Profile, "user_id");
}
```

You are verifying relation construction, not relation loading.

---

### **6. Builder-Focused Tests That Start From `Model`**

`Model.query()` always passes the resolved collection, current model class, and cache engine into a new `QueryBuilder`. That makes builder behavior part of the effective `Model` contract. 

#### **6.1 Cache-aware read tests**

`QueryBuilder.cache(seconds)` only sets a TTL flag; actual caching happens in `get()`, and `_generateCacheKey()` hashes collection name, filter, options, and pipeline.  

```js picker
const cache = {
  calls: [],
  async getOrFetch(key, fn, ttl) {
    this.calls.push({ key, ttl });
    return fn();
  },
};

class User extends Model {}
User.setCache(cache);
User._collection = () => ({
  collectionName: "users",
  find(filter, options) {
    return { toArray: async () => [{ email: "a@example.com" }] };
  },
});

await User.where("email", "a@example.com").cache(60).get();

console.assert(cache.calls.length === 1);
console.assert(cache.calls[0].ttl === 60);
```

#### **6.2 Aggregation-vs-find executor tests**

`join()` and `inRandomOrder()` set `_isAggregation = true`, but only selected executors honor that state. `get()` does; `paginate()`, `chunk()`, and `lazy()` use `collection.find(...)` instead.   

That behavior should be pinned with contract tests because it is easy to break silently.

#### **6.3 `chunkById()` tests**

`chunkById()` mutates the builder in place by forcing `_id` ordering, setting a limit, and repeatedly appending `_id > lastId`. Reuse-after-call is therefore unsafe and should be tested or avoided. 

---

### **7. Integration Tests With a Real Client**

Use real-client integration tests for behaviors that rely on `MongoClient.connect()`, real collection resolution, and cross-layer interaction.

#### **7.1 Boot wiring**

`MongoClient.connect()` auto-calls `Model.setClient(this)` and writes a default db name derived from the URI path into `Model._dbName`. The `db(dbName)` helper also falls back to the URI database name, then `"test"`. 

A real integration test should verify:

* models work immediately after `connect()`
* no manual `Model.setClient(...)` is required
* collection resolution uses the expected default DB

#### **7.2 Raw-vs-hydrated behavior**

A real integration test should pin the overload boundary:

```js picker
const model = await User.find(idString);
const cursor = User.find({ _id: idStringOrObjectId });
```

The first path is ORM mode; the second is raw cursor mode. 

#### **7.3 Collection-layer behavior that model tests inherit**

Some behaviors are actually collection semantics and should be integration-tested at least once:

* `insertOne()` delegates to `insertMany()` and missing `_id` values are assigned on the input docs before the command completes
* `findOne()` uses a cursor, limits to one, reads, and closes it
* `estimatedDocumentCount()` currently delegates to `countDocuments({}, options)` 

Those are not “just collection details”; they directly affect `Model.save()`, `Model.findOne()`, and count-style helpers.

---

### **8. Test Reset and Isolation Checklist**

`Model` caches both resolved collection handles and accessor metadata, and it also maintains shared morph registries. `clearCaches()` resets per-class caches and, with `{ global: true }`, clears the shared morph registry and dynamic fallback-model cache. 

Use this checklist between tests when needed:

| Reset need                                   | What to do                                        |
| -------------------------------------------- | ------------------------------------------------- |
| swapped stubbed `_collection()` behavior     | `YourModel.clearCaches()`                         |
| changed accessor/mutator methods dynamically | `YourModel.clearCaches()`                         |
| reset polymorphic registry                   | `Model.clearCaches({ global: true })`             |
| need explicit morph registrations again      | call `Model.register(...)` after the global clear |

> **Warning**
> A global cache clear empties the shared morph maps, but it does not automatically re-register your classes for you. Re-register them explicitly in test setup. 

---

### **9. Testing Anti-Patterns**

| Anti-pattern                                             | Why it is weak                                                                    | Better approach                                                 |
| -------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| mocking every method on the model subclass               | you stop testing real delegation paths                                            | stub `_collection()` or `query()` at the seam you actually need |
| only unit-testing `save()` with no schema subclass       | misses validation-before-write behavior                                           | include at least one schema-backed save test                    |
| testing relation helpers as if they return loaded models | relation helpers mostly return builders                                           | assert builder construction, then separately test execution     |
| reusing one builder across multiple expectations         | builder is mutable                                                                | create a fresh builder per assertion                            |
| calling `dd()` in tests                                  | it exits the process                                                              | use `dump()` or inspect internal state directly                 |
| assuming integration tests are unnecessary               | many behaviors come from `MongoClient`, `QueryBuilder`, and `Collection` together | keep at least a small real-client integration suite             |

`dd()` is especially unsafe in tests because it literally calls `process.exit(1)`. 

---

### **10. Verification Matrix**

| Behavior to verify                     | Best test level       | Why                                       |
| -------------------------------------- | --------------------- | ----------------------------------------- |
| `save()` broad `$set` semantics        | model unit test       | behavior lives in `model.js`              |
| schema defaults on instance writes     | model unit test       | `validate()` + `Validator` path           |
| `_id` sync after insert                | model unit test       | model-layer local state update            |
| `find()` overload routing              | model unit test       | pure dispatch logic                       |
| `toJSON()` appends-then-hidden order   | model unit test       | serialization contract                    |
| relation wrappers                      | model unit test       | mostly query-construction logic           |
| builder cache key / cache calls        | builder contract test | behavior lives in `QueryBuilder`          |
| aggregation executor mismatch          | builder contract test | behavior lives in `QueryBuilder`          |
| auto-wiring after `connect()`          | integration test      | behavior lives in `MongoClient` + `Model` |
| collection option-forwarding realities | integration test      | behavior depends on lower driver path     |

---

### **11. Summary**

The best tests for `model.js` are not generic ORM tests. They should follow the module’s actual shape:

* stub `_collection()` for most model-unit tests
* stub `query()` only when you want to test routing rather than query semantics
* keep a real `QueryBuilder` when builder behavior matters
* keep a real `MongoClient.connect()` path for boot and integration coverage
* clear caches deliberately between tests that mutate class-level state
* treat relations as builder factories, not loaded properties
* pin the raw-vs-hydrated boundaries explicitly

That strategy matches the source exactly: `Model` is a thin, stateful coordination layer whose correctness depends on deliberate delegation, not on hiding the rest of RawMongo.   


