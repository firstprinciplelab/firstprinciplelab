---
title:  Behavioral Invariants
description: CHAPTER 10 — Behavioral Invariants, Regression Tests, and Upgrade Checklist
section: rawmongo-model
docPath: rawmongo/model
category:  Behavioral Invariants
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter treats `model.js` as a maintenance contract. Earlier chapters explained how to use `Model`; this one identifies the behaviors that future edits would silently change if they drifted. The most important ones are the client auto-wiring path from `MongoClient.connect()`, per-subclass collection caching, document-centric `save()` and `delete()` semantics, raw-vs-hydrated overloads, mutable `QueryBuilder` state, and the split between pipeline-aware and find-based executors.    

### **1. Why This Chapter Matters**

A module like `Model` can look stable while still changing user-visible behavior in subtle ways.

Examples:

* a refactor to `save()` can change write payload shape
* a helper rename can break accessor resolution caching
* a change to builder execution can make aggregation-backed relations start or stop working with `paginate()`
* a cache-key tweak can change cross-request behavior without touching any public method names

For that reason, the best long-term documentation for `Model` is not only an API list, but also a set of source-backed invariants and regression checks.  

---

### **2. Model-Layer Invariants**

The table below describes behaviors that are directly encoded in `model.js`. Changing any row is a behavioral change, not a cosmetic refactor.   

| Invariant                          | Current behavior                                                                                                   | Why it matters                                                          |                                                             |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | ----------------------------------------------------------- |
| model instance source of truth     | `_doc` stores the live document; `_id` is only a mirror                                                            | instance methods and serialization all work from `_doc`                 |                                                             |
| constructor behavior               | constructor stores the input object directly and auto-registers the subclass once for morph resolution             | input mutation and polymorphic registry state begin immediately         |                                                             |
| client wiring                      | `Model` does not connect by itself; it expects a configured client                                                 | all collection access depends on prior client setup                     |                                                             |
| collection handle cache            | `_collection()` caches the resolved collection per subclass using epoch, client, db name, and collection name      | hot-path collection resolution is intentionally reused                  |                                                             |
| cache invalidation                 | `setClient()` bumps a global epoch instead of eagerly clearing every subclass cache                                | client swaps invalidate lazily                                          |                                                             |
| query factory                      | `query()` always injects the resolved collection, the receiving model class, and the current cache engine          | hydrated builder behavior depends on this exact constructor call        |                                                             |
| instance validation                | `save()` always calls instance `validate()` first                                                                  | schema-backed instance writes remain the only automatic validation path |                                                             |
| update write shape                 | `save()` on an existing truthy `_id` builds one `$set` from every enumerable non-`_id` field                       | update semantics are broad and document-shaped, not diff-shaped         |                                                             |
| insert write shape                 | `save()` inserts the current `_doc` and syncs `_id` only when `insertedId` is returned                             | insert completion mutates local state                                   |                                                             |
| delete semantics                   | `delete()` returns early for falsy `_id` and does not clear local state after deletion                             | deleted instances remain local snapshots                                |                                                             |
| accessors / mutators               | `get()` and `set()` use cached `getXAttribute` / `setXAttribute` lookups; mutator return values are ignored        | mutators must write into `_doc` themselves                              |                                                             |
| serialization order                | `toJSON()` shallow-clones `_doc`, applies `appends`, then removes `hidden` fields                                  | output shape depends on that exact order                                |                                                             |
| `toObject()`                       | alias of `toJSON()`                                                                                                | no deep-clone or alternate shape exists                                 |                                                             |
| `hasOne()`                         | direct alias of `hasMany()`                                                                                        | it is a query starter, not a singular fetch                             |                                                             |
| `belongsTo()` missing key behavior | falsy local foreign key returns a builder constrained to `_id = null`                                              | relation absence still returns a builder                                |                                                             |
| `morphTo()` resolution             | registry lookup first, dynamic fallback model second                                                               | polymorphic behavior depends on registration state                      |                                                             |
| raw escape hatch                   | `native()` returns the same resolved RawMongo `Collection` handle                                                  | it is not a different driver or adapter                                 |                                                             |
| universal find overload            | `find(string                                                                                                       | ObjectId)`uses ORM lookup mode;`find(object)` returns a raw cursor      | return type depends on argument type, not method name alone |
| hydrated helper boundary           | hydration happens only in explicit helpers such as `findById()`, `findBy()`, `latest()`, `random()`, and `chunk()` | not all reads become models automatically                               |                                                             |

> **Warning**
> The update path in `save()` is one of the most breaking-prone contracts in the file. Any change from “broad `$set` of all enumerable non-`_id` fields” to dirty tracking, replacement semantics, or `$unset` generation would require doc updates across the persistence, recipes, troubleshooting, and migration guidance sections. 

---

### **3. QueryBuilder Invariants That `Model` Depends On**

`Model` is only half of the ORM story. The static builder entry points and most relationship helpers rely on `QueryBuilder` behavior staying consistent. The following invariants are especially important.  

| Invariant                                | Current behavior                                                                                            | Why it matters                                                               |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| builder mutability                       | fluent methods mutate `_filter`, `_options`, `_pipeline`, and `_isAggregation` on the same builder instance | reused builders carry old state forward                                      |
| builder cache usage                      | `.cache(seconds)` only stores a TTL; caching happens inside `get()`                                         | query caching is opt-in per execution chain                                  |
| cache key shape                          | cache key includes collection name, filter, options, and pipeline                                           | cache scope follows query state, not model state                             |
| aggregation mode                         | `join()`, `leftJoin()`, and `inRandomOrder()` switch the builder into aggregation mode                      | executor choice matters after that point                                     |
| pipeline-aware executor                  | `get()` honors aggregation mode and runs aggregation pipelines                                              | joined / sampled queries work correctly only through specific read paths     |
| pipeline-ignorant executors              | `paginate()`, `chunk()`, and `lazy()` use `collection.find(...)`                                            | aggregation-backed builders are not uniformly supported by every read helper |
| builder write ops                        | `update()`, `delete()`, `increment()`, and `decrement()` all operate from `_filter` only                    | they do not preserve aggregation pipeline semantics                          |
| `chunkById()` behavior                   | mutates the builder in place, forces ascending `_id`, and repeatedly adds `_id > lastId`                    | it should be treated as a consuming traversal helper                         |
| builder `latest()` / `oldest()` defaults | default column is `createdAt`                                                                               | differs from static `Model.latest()` / `oldest()` expectations               |
| builder atomic helpers                   | `findOneAndUpdate()` / `findOneAndDelete()` hydrate any truthy result when `modelClass` exists              | metadata envelopes can be wrapped as models                                  |
| debug halt                               | `dd()` calls `dump()` and then exits the process                                                            | unsafe in server request paths                                               |
| builder explain                          | `explain()` calls `this.build()` even though `build()` is not defined in the current file                   | builder-level explain is presently broken                                    |

> **Note**
> A large part of `Model`’s “surprising” behavior is really inherited behavior from `QueryBuilder`. Most of the relation caveats are builder execution caveats in disguise.   

---

### **4. Cross-Layer Guarantees `Model` Relies On**

The module also depends on behavior from adjacent driver layers. These are not defined inside `model.js`, but they shape the runtime contract of `Model` directly.   

| Dependency                 | Current behavior                                                                                             | Effect on `Model`                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `MongoClient.connect()`    | automatically calls `Model.setClient(this)` and derives a default DB name from the URI path                  | most normal apps do not need manual `Model.setClient(...)` calls               |
| `MongoClient.db()`         | falls back to the URI database name, then `"test"`                                                           | `Model._resolveDbName()` can safely allow `undefined`                          |
| `executeCommand()`         | injects `lsid` and transaction fields only when `options.session` is present                                 | session-aware behavior exists only when lower layers forward session options   |
| `Collection.execute()`     | routes collection commands to `client.executeCommand(dbName, command, options)`                              | model static proxies inherit collection-level command behavior                 |
| collection insert helpers  | `insertOne()` delegates to `insertMany()`, and `insertMany()` assigns `_id` onto input docs when missing     | instance insert paths mutate input docs before success is fully known          |
| collection read helpers    | `findOne()` explicitly limits, reads one result, and closes the cursor                                       | raw `findOne()` from `Model` remains a plain one-shot document helper          |
| `estimatedDocumentCount()` | currently delegates to `countDocuments({}, options)`                                                         | the name does not imply distinct implementation behavior here                  |
| connection handshake       | connection layer performs `hello`, optional SCRAM auth, and updates message-size limits from server response | `Model` inherits a concrete connection bootstrap path                          |
| inbound safety             | pool/connection layer enforces message-length checks and inbound backpressure thresholds                     | driver stability assumptions under load are not abstract; they are implemented |

> **Tip**
> When a `Model` behavior looks odd, inspect one layer lower before assuming the ORM is wrong. A large number of “model issues” are really collection or builder semantics reaching the model surface by design.  

---

### **5. What the Source Does *Not* Guarantee**

This table is just as important as the invariant tables above. These are not missing from the docs by accident; they are genuinely absent from the current implementation.   

| Non-guarantee                                                   | What that means in practice                                             |
| --------------------------------------------------------------- | ----------------------------------------------------------------------- |
| no dirty tracking                                               | `save()` does not compute changed-field diffs                           |
| no `$unset` synthesis                                           | removing a field locally does not remove it from storage automatically  |
| no post-delete tombstone state                                  | `delete()` does not clear `_doc`, `_id`, or mark an instance as deleted |
| no deep serialization clone                                     | `toJSON()` and `toObject()` return shallow copies only                  |
| no guarded / fillable protection                                | `fill()` and constructor input accept arbitrary enumerable keys         |
| no eager loading system                                         | relations are query starters, not auto-loaded graph objects             |
| no singular `hasOne()` fetch behavior                           | caller must still execute `.first()` or equivalent                      |
| no guaranteed real class in polymorphic fallback                | unresolved morph types produce a dynamic generic subclass               |
| no builder immutability                                         | reusing one builder object across diverging paths is unsafe             |
| no database-aware cache key                                     | cache signature is query-based, not db-aware                            |
| no uniform pipeline support across all builder executors        | aggregation-backed builders are safe only on selected read methods      |
| no safe builder-level explain path                              | current builder `explain()` is not reliable                             |
| no guarantee hydrated atomic wrappers only wrap plain documents | result envelopes can be wrapped when lower layers return metadata       |
| no promise that raw/static writes apply schema validation       | validation is an instance-write concern only                            |
| no evidence of a hook/event system on `Model` itself            | change observation uses change streams, not ORM lifecycle hooks         |

> **Warning**
> The two easiest assumptions to get wrong are “`save()` behaves like a diff engine” and “every relation helper returns loaded models.” The code does neither.  

---

### **6. Regression Test Matrix**

This matrix is designed for maintainers. If a future edit changes one of these outcomes, the docs should be updated because the module contract changed.

| Scenario                      | Regression expectation                                                                      | Why it should stay pinned                     |
| ----------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------- |
| auto-wiring after connect     | connecting a `MongoClient` makes `Model` usable without separate manual client registration | quick-start behavior depends on it            |
| collection cache invalidation | changing the active client causes the next collection resolution to refresh lazily          | cache safety depends on epoch invalidation    |
| broad save update             | saving an existing model sends `$set` for all enumerable non-`_id` fields                   | many write recipes and caveats depend on it   |
| insert id sync                | successful insert writes the returned `insertedId` into `_doc._id` and `_id`                | instance identity depends on it               |
| delete local snapshot         | calling `delete()` does not clear local instance state                                      | post-delete instance behavior is documented   |
| `find()` overload             | string/ObjectId argument hydrates; object argument returns raw cursor                       | return-type expectations depend on it         |
| `hasOne()` aliasing           | `hasOne()` still returns a builder instead of fetching a single row                         | relation semantics depend on it               |
| serialization order           | appended fields are added before hidden fields are removed                                  | output-shape rules depend on this sequence    |
| shallow output clone          | nested objects inside `toJSON()` output remain shared references                            | security and mutation guidance depend on it   |
| polymorphic fallback          | missing registry entry creates or reuses a dynamic fallback model                           | morph behavior depends on this exact fallback |
| builder aggregation mismatch  | `get()` honors aggregation mode while `paginate()` / `chunk()` / `lazy()` do not            | through-relations and joins depend on it      |
| builder mutability            | reusing the same builder carries previous filters/options forward                           | query-composition guidance depends on it      |
| `chunkById()` statefulness    | `chunkById()` mutates the builder and advances by `_id`                                     | long-scan recipes depend on it                |
| cache-key scope               | db name is not part of the generated query cache key                                        | multi-db cache guidance depends on it         |
| hydrated atomic wrapper trap  | metadata-style atomic results can still be wrapped into model instances                     | atomic helper guidance depends on it          |
| builder explain failure       | current builder-level `explain()` remains non-working until implementation changes          | users should not be told it is safe           |

---

### **7. Copy/Paste Regression Snippets**

These are minimal tests that pin the most fragile behaviors without requiring a full application framework.

#### **7.1 Pin the `find()` overload boundary**

```js picker
import assert from "node:assert/strict";
import { Model } from "#rawmongo";

class User extends Model {}

let rawFindArgs = null;
User._collection = () => ({
  find(filter, options) {
    rawFindArgs = { filter, options };
    return "RAW_CURSOR";
  }
});

User.query = () => ({
  find(id) {
    return { hydratedLookup: id };
  }
});

assert.deepEqual(User.find("abc123"), { hydratedLookup: "abc123" });
assert.equal(User.find({ role: "admin" }), "RAW_CURSOR");
assert.deepEqual(rawFindArgs, { filter: { role: "admin" }, options: undefined });
```

##### **What this protects**

* string/ObjectId path remains ORM mode
* object path remains driver/cursor mode

---

#### **7.2 Pin broad `$set` save semantics**

```js picker
import assert from "node:assert/strict";
import { Model } from "#rawmongo";

class User extends Model {}

let captured = null;
User._collection = () => ({
  async updateOne(filter, update, options) {
    captured = { filter, update, options };
  },
  async insertOne(doc) {
    return { insertedId: "new-id" };
  }
});

const user = new User({ _id: 7, email: "ada@example.com", role: "admin" });
await user.save({ trace: true });

assert.deepEqual(captured, {
  filter: { _id: 7 },
  update: { $set: { email: "ada@example.com", role: "admin" } },
  options: { trace: true }
});
```

##### **What this protects**

* validation happens before write path selection
* update uses one `$set` document
* `_id` is not included in `$set`

---

#### **7.3 Pin `toJSON()` order and shallow cloning**

```js picker
import assert from "node:assert/strict";
import { Model } from "#rawmongo";

class User extends Model {
  static hidden = ["password", "full_name"];
  static appends = ["full_name"];

  getFullNameAttribute() {
    return "Ada Lovelace";
  }
}

const nested = { city: "London" };
const user = new User({
  password: "secret",
  profile: nested
});

const output = user.toJSON();

assert.equal(output.password, undefined);
assert.equal(output.full_name, undefined); // appended, then hidden
assert.equal(output.profile, nested);      // shallow clone, same nested reference
```

##### **What this protects**

* append-then-hide order stays unchanged
* serialization remains shallow

---

#### **7.4 Pin `hasOne()` alias behavior**

```js picker
import assert from "node:assert/strict";
import { Model } from "#rawmongo";

class User extends Model {}
class Profile extends Model {
  static query() {
    return {
      where(field, value) {
        return { field, value };
      }
    };
  }
}

const user = new User({ _id: 42 });
const relation = user.hasOne(Profile);

assert.deepEqual(relation, {
  field: "user_id",
  value: 42
});
```

##### **What this protects**

* `hasOne()` remains a naming alias over `hasMany()`
* no hidden singular-fetch behavior is introduced

---

### **8. Upgrade Checklist for Maintainers**

Before merging changes to `model.js`, `builder.js`, or the adjacent driver methods it depends on, walk through this checklist.

| Proposed change                        | What to verify before release                                                                              |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| changing `save()`                      | confirm whether broad `$set` semantics, `_id` handling, and no-op update behavior still match the docs     |
| changing `find()`                      | confirm the ID-vs-filter overload boundary and return types still match all examples                       |
| changing relation helpers              | confirm default key inference, `hasOne()` aliasing, and `morphTo()` fallback behavior still match the docs |
| changing `toJSON()`                    | confirm shallow cloning, append order, and hidden-field removal order remain intentionally documented      |
| changing collection caching            | confirm epoch invalidation and cache identity rules still hold                                             |
| changing builder cache logic           | confirm cache-key composition and multi-db guidance remain accurate                                        |
| changing builder execution             | confirm which methods honor aggregation mode and which do not                                              |
| changing atomic helper return shapes   | confirm hydrated wrapper guidance still applies                                                            |
| changing `MongoClient.connect()`       | confirm quick-start examples and auto-wiring assumptions remain valid                                      |
| changing package exports               | confirm `Model` is still publicly exported from the package entrypoint                                     |
| changing lower-level option forwarding | confirm static proxy guidance still reflects actual collection behavior                                    |
| fixing builder explain                 | update docs immediately, because this chapter currently treats builder-level explain as non-working        |

> **Tip**
> The most valuable release note is often not “what method changed,” but “what assumption stopped being true.” For `Model`, assumptions matter more than method count because so much behavior is inherited from adjacent modules.   

---

### **9. Release-Risk Hotspots**

These are the source areas most likely to create undocumented breaking changes.

#### **9.1 Persistence hotspot**

Any edit to:

* instance `validate()`
* `save()`
* `delete()`

can break validation timing, write payload shape, or local-state expectations. 

#### **9.2 Query semantics hotspot**

Any edit to:

* universal `find()`
* builder aggregation mode
* `paginate()`
* `chunk()`
* `lazy()`
* `chunkById()`

can change what comes back, how it is executed, or whether a pipeline is preserved.  

#### **9.3 Serialization hotspot**

Any edit to:

* `_attributeMeta()`
* `get()`
* `set()`
* `toJSON()`

can affect accessors, mutators, output shape, shallow copy semantics, or security guidance around hidden fields.  

#### **9.4 Polymorphism hotspot**

Any edit to:

* constructor auto-registration
* `register()` / `registerAs()`
* `morphTo()`
* `clearCaches({ global: true })`

can change how polymorphic relations resolve in boot, test, and fallback scenarios.   

---

### **10. Closing Summary**

By Chapter 10, the useful question is no longer “what methods exist?” but “which expectations are safe to build on?”

For the current `model.js`, the safest expectations are:

* `Model` is a thin public ORM surface exported from RawMongo
* normal applications rely on `MongoClient.connect()` to wire the client and default database automatically
* collection resolution is cached per subclass and invalidated lazily
* instance `save()` is validated, broad, and document-centric
* instance `delete()` is small and non-destructive to local state
* relation helpers mostly create queries rather than fetch data
* hydration is explicit and selective
* `QueryBuilder` is mutable and not uniformly pipeline-aware across every executor
* serialization is convention-based and shallow
* raw collection behavior is always close by, because `Model` delegates heavily instead of hiding the driver

That is the most important maintenance lens for this module: treat behavior as a set of testable invariants, and document any change to those invariants as a real contract change.

