---
title: Performance
description: CHAPTER 6 — Production Patterns, Performance, Troubleshooting, Security, Compatibility, and FAQ
section: rawmongo-model
docPath: rawmongo/model
category: Performance
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter turns the raw API surface into day-to-day operational guidance. It focuses on how to use `Model` safely in real applications, how to avoid the expensive or misleading paths, how to debug unexpected behavior, and which boundaries matter most for security and runtime compatibility.

### **1. Production Recipes**

These recipes are chosen for the parts of `Model` that are most likely to matter in long-running services: large scans, API output, polymorphism, cache behavior, test isolation, and raw escape hatches.

#### **1.1 Stream large result sets with `lazy()`**

Use `lazy()` when you want hydrated models without materializing the whole result set into memory.

```js picker
for await (const user of User.query().where("active", true).lazy()) {
  await processUser(user);
}
```

##### **Why this exists**

`query().get()` always resolves the full result set into an array. `lazy()` keeps the work cursor-based.

##### **When to use it**

* large one-pass jobs
* exports
* background processing
* migration-style reads

> **Warning**
> `lazy()` is only reliable for normal find-based builders. On aggregation-backed builders such as `hasManyThrough()`, `join()`, or `inRandomOrder()`, `lazy()` ignores the pipeline.

---

#### **1.2 Process documents in batches with `chunk()`**

Use `chunk()` when you want bounded arrays instead of one giant array.

```js picker
await User.query().where("archived", false).chunk(500, async (batch) => {
  for (const user of batch) {
    await syncUser(user);
  }
});
```

Return `false` from the callback to stop early.

```js picker
await User.query().chunk(100, async (batch) => {
  if (batch.some(u => u.get("email") === "stop@example.com")) {
    return false;
  }
});
```

##### **Why this exists**

It gives you batch control without forcing manual cursor management.

> **Note**
> Like `lazy()`, builder `chunk()` is find-based and does not honor aggregation pipelines.

---

#### **1.3 Walk a collection in `_id` order with `chunkById()`**

Use `chunkById()` when you want predictable forward progress through a large collection.

```js picker
await User.query().where("status", "pending").chunkById(1000, async (batch) => {
  for (const user of batch) {
    await processPendingUser(user);
  }
});
```

##### **Why this exists**

It avoids large `skip()` values and keeps paging anchored on `_id`.

##### **Important behavior**

* it mutates the builder in place
* it adds `_id > lastId` repeatedly
* it keeps the builder ordered ascending by `_id`

> **Tip**
> Build a fresh query for each `chunkById()` run. Do not keep reusing the same builder instance afterward.

---

#### **1.4 Use static `pluck()` and `exists()` for cheaper reads**

When you do not need model instances or accessors, the static helpers are cheaper than the builder equivalents.

```js picker
const emails = await User.pluck("email", { active: true });
const hasAdmins = await User.exists({ role: "admin" });
```

##### **Why this exists**

* `Model.pluck()` projects raw docs and maps the field directly
* `Model.exists()` uses `countDocuments(..., { limit: 1 })`
* builder `.pluck()` and `.exists()` go through hydration-oriented flows

##### **Use builder versions only when you need**

* relation scoping
* accessor-based values
* fluent query composition already in progress

---

#### **1.5 Register polymorphic models explicitly at boot**

Do this once during startup:

```js picker
Model.register(User);
Model.register(Post);
Model.register(Comment);
```

Or with an explicit alias:

```js picker
Model.registerAs("Article", Post);
```

##### **Why this exists**

`morphTo()` falls back to a dynamically generated model when no registered class is found. That fallback only knows the inferred `collectionName`; it does not know your real schema, custom accessors, or app-specific helpers.

---

#### **1.6 Serialize models safely for APIs**

```js picker
class User extends Model {
  static hidden = ["password", "reset_token"];
  static appends = ["full_name"];

  getFullNameAttribute() {
    return `${this._doc.first_name ?? ""} ${this._doc.last_name ?? ""}`.trim();
  }
}

const payload = user.toJSON();
```

##### **Why this exists**

`toJSON()` is the public serialization boundary for:

* removing top-level hidden fields
* adding computed appended fields
* returning a plain object shape

> **Warning**
> `toJSON()` is only a **shallow** clone. Nested objects and arrays are still shared references.

If you need an isolated deep copy before modification, clone again yourself:

```js picker
const payload = structuredClone(user.toJSON());
```

---

#### **1.7 Drop to `native()` when the model surface is too narrow**

Use the raw `Collection` when the static `Model` helper omits part of a method signature.

```js picker
const indexes = await User.native().listIndexes({ maxTimeMS: 1000 });
```

Another example:

```js picker
await User.native().dropIndex("email_unique", { maxTimeMS: 1000 });
```

##### **Why this exists**

`Model` intentionally narrows some collection methods. `native()` gives you the resolved RawMongo `Collection` directly.

> **Note**
> `native()` does not switch to the official MongoDB Node driver. It returns RawMongo’s own `Collection` implementation.

---

#### **1.8 Clear caches in tests or hot-reload scenarios**

```js picker
User.clearCaches();
Model.clearCaches({ global: true });
```

##### **Why this exists**

`Model` caches:

* resolved collection handles
* accessor/mutator lookup metadata
* morph registry state
* dynamic fallback morph classes

Use it when:

* patching accessors dynamically in tests
* swapping clients between test cases
* resetting global polymorphic registration state

> **Warning**
> `clearCaches({ global: true })` clears the shared registry maps, but it does **not** reset the internal class registration sentinel. Re-register your morph models explicitly after a global clear.

---

#### **1.9 Use the raw atomic helper when you need metadata**

```js picker
const res = await User.findOneAndUpdate(
  { email: "ada@example.com" },
  { $set: { role: "admin" } },
  {
    returnDocument: "after",
    includeResultMetadata: true
  }
);

const updatedDoc = res.value;
```

##### **Why this exists**

The hydrated helpers are convenient for document-shaped results, but they are the wrong tool when you want the full command reply envelope.

---

#### **1.10 Enable query caching intentionally**

```js picker
Model.setCache(cache);

const admins = await User
  .where("role", "admin")
  .cache(60)
  .get();
```

##### **What the cache engine must provide**

`QueryBuilder` expects:

```js picker
cache.getOrFetch(key, fetchFn, ttlSeconds)
```

##### **Why this exists**

Caching is opt-in on each builder via `.cache(seconds)`.

> **Warning**
> The generated query cache key includes:
>
> * collection name
> * filter
> * options
> * pipeline
>
> It does **not** include the database name. If multiple databases share the same cache engine and the same collection names, identical queries can collide.

---

### **2. Performance Characteristics and Optimization Guidance**

This section explains where `Model` is optimized and where it intentionally trades convenience for extra work.

#### **2.1 Fast paths already built into the module**

| Mechanism                                  | What it optimizes                          | Why it matters                                             |
| ------------------------------------------ | ------------------------------------------ | ---------------------------------------------------------- |
| collection-handle cache                    | repeated `db().collection()` resolution    | avoids rebuilding collection handles on hot paths          |
| client epoch invalidation                  | client swaps                               | clears collection-handle cache without scanning subclasses |
| accessor/mutator metadata cache            | repeated `get()` / `set()` name resolution | avoids repeated string building and prototype checks       |
| `_hydrateMany()` preallocated output array | model hydration                            | cheaper than repeated `push()` on large result sets        |
| `save()` update loop uses `for...in`       | large doc updates                          | avoids allocating `Object.keys()` arrays                   |

These optimizations are real, but they do not change the cost profile of the higher-level convenience APIs.

---

#### **2.2 Where the expensive work really is**

| Pattern                                                | What happens                                        | Cost profile                          | Better choice when needed                                      |
| ------------------------------------------------------ | --------------------------------------------------- | ------------------------------------- | -------------------------------------------------------------- |
| `query().get()`                                        | fetch all results and hydrate all docs              | memory grows with result size         | `lazy()` or `chunk()` for large scans                          |
| `paginate()`                                           | `countDocuments()` + page query + hydration         | two queries per page                  | use only when you actually need pagination metadata            |
| instance `save()` on existing doc                      | builds `$set` from every enumerable non-`_id` field | network payload scales with doc width | use raw update operators for partial writes                    |
| builder `.pluck()` / `.value()`                        | projection + hydrated model path                    | more work than raw pluck              | use static `Model.pluck()` when accessors are unnecessary      |
| builder `.exists()`                                    | fetches first document                              | more work than boolean count path     | use static `Model.exists()` when relation scope is unnecessary |
| `bulkWrite()`                                          | sequential client-side loop over operations         | convenience, not throughput           | use it for ergonomics, not high-volume write batching          |
| `hasManyThrough().paginate()` / `.chunk()` / `.lazy()` | pipeline is ignored                                 | wrong semantics and wasted work       | use `get()` / `first()` on through relations                   |
| query caching across DBs                               | cache key ignores db name                           | possible stale/wrong hits             | use separate cache namespaces or separate cache engines        |

---

#### **2.3 Choose the right read shape**

##### **Use hydrated paths when you need model behavior**

Examples:

* accessors
* mutators later in the workflow
* `toJSON()` / `hidden` / `appends`
* relationship chaining from results

##### **Use raw or lightly normalized paths when you only need data**

Examples:

* `Model.pluck(...)`
* `Model.exists(...)`
* `Model.findOne(...)`
* `Model.aggregate(...)`
* `Model.native()`

The biggest performance mistake with `Model` is using hydrated paths everywhere even when plain data is enough.

---

#### **2.4 Projection can reduce payload, but it also creates partial models**

```js picker
const users = await User.query().select("email").get();
```

This is efficient over the wire, but each result is still a `User` instance wrapping a partial document.

##### **Why this matters**

If you later call:

```js picker
user.toJSON();
user.get("full_name");
```

the output may be incomplete because the underlying fields were never fetched.

> **Tip**
> Projection is best when the later code path truly works with partial models or plain values.

---

#### **2.5 `save()` is convenient, not diff-aware**

On updates, instance `save()`:

1. validates the current `_doc`
2. walks all enumerable fields except `_id`
3. sends one `$set` document with all of them

That means it does **not**:

* track dirty fields
* generate `$unset`
* optimize write payloads down to changed fields only

Use instance `save()` for simple model persistence. Use raw update operators for precise, smaller writes.

---

#### **2.6 Builder mutability matters for correctness and performance**

`QueryBuilder` is mutable. Methods such as:

* `where()`
* `orderBy()`
* `limit()`
* `cache()`
* `chunkById()`

all change the current builder object.

```js picker
const base = User.query().where("active", true);

const a = await base.orderBy("_id", "desc").get();
const b = await base.limit(10).get(); // same builder, now with previous sort still applied
```

> **Tip**
> Treat builders as short-lived. Build them, use them, and discard them.

---

### **3. Debugging and Safe Inspection**

This section covers the built-in inspection tools that already exist in the code.

#### **3.1 Inspect a query with `dump()`**

```js picker
User
  .where("role", "admin")
  .orderBy("_id", "desc")
  .dump();
```

##### **What it prints**

* current filter
* pipeline, if aggregation mode is enabled
* options

This is the safest built-in way to inspect how a builder has been assembled.

---

#### **3.2 Use `dd()` only in CLI or throwaway debugging**

```js picker
User.where("role", "admin").dd();
```

`dd()` calls `dump()` and then `process.exit(1)`.

> **Warning**
> Do not use `dd()` in a long-running server process.

---

#### **3.3 Confirm raw vs hydrated return types explicitly**

```js picker
const rawDoc = await User.findOne({ email: "ada@example.com" });
const model = await User.findByEmail("ada@example.com");

console.log(rawDoc instanceof User); // false
console.log(model instanceof User);  // true
```

This is often the fastest way to confirm you are on the expected path.

---

#### **3.4 Inspect live writes with `watch()`**

```js picker
const stream = User.watch();

stream.on("change", (change) => {
  console.log(change);
});
```

Use this when debugging collection-level activity, not model lifecycle hooks.

##### **Why this matters**

`Model` itself does not emit save/delete/update hooks. `watch()` is the built-in observability mechanism for live collection changes.

---

#### **3.5 Re-register polymorphic models after a global cache reset**

```js picker
Model.clearCaches({ global: true });

Model.register(User);
Model.register(Post);
Model.register(Comment);
```

This avoids confusing `morphTo()` failures in tests and hot-reload flows.

---

#### **3.6 Use the raw collection to isolate whether the problem is ORM or collection layer**

```js picker
const col = User.native();

const raw = await col.findOne({ email: "ada@example.com" });
const viaModel = await User.findOne({ email: "ada@example.com" });
```

If both behave the same, the issue is below the model layer. If the model path differs, inspect hydration, accessors, serialization, or overload selection.

---

### **4. Troubleshooting Matrix**

| Symptom                                                                     | Likely cause                                                   | How to confirm                                                    | Fix                                                                       |
| --------------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `findOne()` returned a plain object                                         | `findOne()` is raw, not hydrated                               | check `instanceof YourModel`                                      | use `findById`, `findBy`, `query().first()`, or `findOneAndUpdateModel()` |
| `hasOne()` returned a builder                                               | `hasOne()` delegates to `hasMany()`                            | inspect the returned value                                        | call `.first()` or `.firstOrFail()`                                       |
| `save()` did not remove a field you deleted locally                         | `save()` never generates `$unset`                              | inspect the generated behavior and persisted doc                  | use raw update operators with `$unset`                                    |
| `delete()` succeeded but the local instance still has data                  | `delete()` does not clear `_doc` or `_id`                      | inspect `user.toObject()` after delete                            | discard the instance or clear fields yourself                             |
| `morphTo()` returned a generic fallback model                               | target class was not registered                                | inspect `result.constructor.name` and available methods           | register target models explicitly at boot                                 |
| polymorphic lookups broke after `clearCaches({ global: true })`             | registry was cleared but classes were not re-registered        | inspect `Model.resolve("TypeName")`                               | call `Model.register(...)` again                                          |
| `latest()` sorted differently than expected                                 | static and builder helpers use different defaults              | compare `User.latest(5)` vs `User.query().latest().get()`         | use explicit sort columns when clarity matters                            |
| `like` queries match too broadly                                            | regex metacharacters are not escaped                           | search with input containing `.`, `+`, `(`, `[` or similar        | escape user input yourself or avoid `like` for untrusted text             |
| `builder.explain()` failed                                                  | `QueryBuilder.explain()` references a missing `build()` method | run it once                                                       | use `Model.explain().count(...)` or raw lower-level inspection instead    |
| `Model.explain().find()` or `.aggregate()` failed                           | cursors do not implement `explain()`                           | run the helper once                                               | use the count explain path only, or inspect lower driver layers           |
| `bulkWrite()` is slower than expected                                       | it is a sequential convenience loop                            | benchmark several hundred ops                                     | use it for ergonomics, not maximum throughput                             |
| appended fields look wrong after `select()`                                 | projection excluded fields the accessor depends on             | inspect `_doc` inside the model instance                          | select the dependency fields too, or avoid partial models there           |
| nested fields were not hidden in API output                                 | `hidden` only removes top-level keys by exact name             | inspect `toJSON()` output                                         | perform your own nested redaction after serialization                     |
| changing a nested property on `toObject()` changed model state              | `toJSON()` / `toObject()` are shallow clones                   | compare nested object references                                  | deep-clone before mutating the serialized object                          |
| query cache returned unexpected data across databases                       | cache key does not include db name                             | compare db name, collection name, filter, and shared cache engine | use separate cache engines or external key namespacing                    |
| transaction/session behavior seems missing on `save()` or raw write helpers | write options are not fully forwarded through the lower layer  | inspect the specific collection/helper path                       | verify transaction support carefully before relying on it                 |

---

### **5. Security and Safety Notes**

These are the highest-value safety boundaries in `model.js`.

#### **5.1 There is no guarded or fillable mass-assignment layer**

`constructor(data)` stores the incoming document directly, and `fill(attributes)` writes every enumerable key through `set()`.

```js picker
user.fill(req.body);
```

This can assign:

* `_id`
* role flags
* internal fields
* any extra field not blocked by your own code

> **Warning**
> Do not pass unfiltered request bodies directly into `new Model(...)`, `Model.create(...)`, or `fill(...)`.

A safer pattern is explicit whitelisting:

```js picker
const attrs = {
  email: req.body.email,
  first_name: req.body.first_name,
  last_name: req.body.last_name,
};

const user = await User.create(attrs);
```

---

#### **5.2 Schema validation does not strip unknown fields**

Even when `schema` exists, `Validator.validate()` preserves fields that are not declared in the schema.

##### **What schema currently protects**

* required checks
* selected type checks
* enum checks
* numeric min/max
* string regex match
* defaults for `undefined` values

##### **What schema does not do**

* remove unknown keys
* deep-validate nested objects
* coerce values
* enforce array element types
* protect against mass assignment by itself

---

#### **5.3 `hidden` and `appends` are serialization rules, not storage rules**

These only affect `toJSON()` / `toObject()`.

They do **not**:

* prevent a field from being saved
* remove a field from `_doc`
* redact nested structures deeply
* protect raw collection reads

> **Warning**
> A hidden field is still present in `_doc` unless your own code removes it.

---

#### **5.4 Serialization is shallow**

`toJSON()` begins with:

```js picker
const output = { ...this._doc };
```

That means nested objects and arrays are shared references.

##### **Why this matters**

* post-serialization mutation can mutate model state
* shallow redaction is not enough for sensitive nested data
* you should deep-clone before editing nested structures for API output

---

#### **5.5 `like` uses regex construction without escaping user input**

Builder `where("field", "like", value)` translates `%` into `.*` and builds a `RegExp`, but it does not escape other regex metacharacters.

```js picker
User.query().where("email", "like", userInput);
```

If `userInput` contains regex characters, the query meaning changes.

> **Safer pattern**
> Escape user input yourself before turning it into a regex-style query, or use exact matches when possible.

---

#### **5.6 Raw command helpers trust what you pass them**

Methods such as:

* `mapReduce()`
* `findAndModify()`
* search index helpers
* sharding helpers
* raw update/delete methods

all forward command content with little or no sanitization.

Use them only with validated application-side input.

---

#### **5.7 `morphTo()` fallback trusts the stored type string**

If no registered class is found, `morphTo()` creates a fallback model whose collection name is:

```js picker
type.toLowerCase() + "s"
```

If the stored polymorphic type is untrusted or inconsistent, that can send the lookup to an unexpected collection.

> **Best practice**
> Register the real model classes explicitly and validate stored morph type values.

---

#### **5.8 `dd()` terminates the process**

This is a safety note, not just a debugging note.

`dd()` ends with:

```js picker
process.exit(1);
```

Never expose that path in a request/response flow.

---

### **6. Compatibility and Runtime Assumptions**

This section documents the assumptions the module makes about its environment.

#### **6.1 Runtime assumptions**

| Area             | Assumption                                                                           | Why it matters                                                             |
| ---------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| module format    | ESM-style `import` / `export` usage                                                  | the source is written as ES modules                                        |
| runtime          | Node-style server runtime                                                            | `QueryBuilder` imports `node:crypto`, debug `dd()` calls `process.exit(1)` |
| BSON layer       | `#bson` is available                                                                 | `ObjectId` casting and validation depend on it                             |
| RawMongo stack   | designed for RawMongo `MongoClient`, `Db`, `Collection`, `QueryBuilder`, `Validator` | helper behavior and return shapes follow RawMongo’s own modules            |
| client wiring    | a client must already be set                                                         | collection resolution fails otherwise                                      |
| database binding | `_dbName` may be undefined unless set externally                                     | model lookup relies on current client/db resolution rules                  |
| browser support  | not implied                                                                          | code assumes server-side modules and process behavior                      |

> **Note**
> The most common happy path is still:
>
> 1. create a `MongoClient`
> 2. call `connect()`
> 3. let that wire `Model.setClient(...)` and the default db name for you

---

#### **6.2 Semantic assumptions**

| Behavior                    | Assumption                                           | Effect                                               |
| --------------------------- | ---------------------------------------------------- | ---------------------------------------------------- |
| collection naming           | lowercased class name plus `"s"` unless overridden   | `User -> users`, `BlogPost -> blogposts`             |
| relation default keys       | lowercased class names, not `collectionName`         | `BlogPost -> blogpost_id`                            |
| polymorphic type            | class name string unless you manage aliases yourself | `morphMany()` uses `constructor.name`                |
| builder state               | mutable                                              | do not share one builder across divergent code paths |
| validation model            | shallow, schema-light                                | do not treat it as a full ORM schema system          |
| transaction/session support | incomplete on current write paths                    | verify before relying on it in critical flows        |

---

### **7. FAQ**

#### **7.1 Does `Model` connect to MongoDB by itself?**

No. `Model` needs a client that has already been set. In normal RawMongo usage, `MongoClient.connect()` wires that automatically.

---

#### **7.2 Does `static get defaults()` actually apply during `create()` or `save()`?**

No. In the current implementation, `defaults` exists on the class but is not consumed by the instance persistence path. Defaults that really apply come from `schema` rules handled by `Validator`.

---

#### **7.3 Does `findOne()` return a model instance?**

No. `findOne()` returns a raw document. Use `findById()`, `findBy()`, `query().first()`, or another hydrated helper when you need a model instance.

---

#### **7.4 Does `hasOne()` fetch one related model automatically?**

No. It returns a `QueryBuilder`, just like `hasMany()`. Call `.first()` yourself.

---

#### **7.5 Does `save()` only write changed fields?**

No. On updates, it sends a `$set` document containing every enumerable non-`_id` field currently present in `_doc`.

---

#### **7.6 Does `schema` remove unknown fields?**

No. Unknown fields are preserved. The validator checks declared schema fields, but it does not strip extras.

---

#### **7.7 Can I safely pass `req.body` straight into `Model.create()` or `fill()`?**

Not by default. There is no built-in guarded/fillable layer. You should whitelist fields first.

---

#### **7.8 Are hidden fields really protected from being saved or read?**

No. `hidden` only affects `toJSON()` / `toObject()` output. It does not change `_doc`, block persistence, or redact raw collection results.

---

#### **7.9 Can I rely on `save()` and `delete()` for transaction/session-aware writes?**

Not safely without verifying the exact lower-layer path. The current write helpers accept options, but write-path option forwarding is incomplete.

---

#### **7.10 Why does `User.latest(5)` behave differently from `User.query().latest().get()`?**

Because they are different APIs:

* static `Model.latest(limit)` sorts by `_id`
* builder `latest(column = "createdAt")` sorts by `createdAt` unless you pass another column explicitly

---

#### **7.11 Can I use query caching across multiple databases with one shared cache engine?**

Only with care. The built-in cache key uses the collection name, filter, options, and pipeline, but not the database name. Shared cache engines can therefore collide across databases with the same collection names.

---

#### **7.12 Can I rely on `morphTo()` without explicit registration?**

It can work, but the fallback model is generic. You should register polymorphic targets explicitly if you need the real model class, custom collection names, schema behavior, or app-specific methods.

---

#### **7.13 Does `toObject()` deep-clone the document?**

No. It is just an alias for `toJSON()`, and `toJSON()` is shallow.

---

#### **7.14 Is `bulkWrite()` a true high-performance bulk command wrapper?**

No. It is a sequential convenience loop over supported operation descriptors.

---

### **8. Closing Guidance**

`Model` works best when you treat it as a pragmatic hybrid:

* use instances for simple validated persistence
* use query builders for fluent hydrated reads
* use static helpers for collection-scoped operations
* use `native()` for narrower or lower-level needs
* whitelist input yourself
* prefer explicit polymorphic registration
* reserve convenience APIs for the paths they were actually designed for

That mindset matches the code closely and avoids most production surprises.


