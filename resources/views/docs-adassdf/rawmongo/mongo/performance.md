---
title: Performance
description: CHAPTER 7 — Performance, Troubleshooting, and Operational Safety
section: rawmongo-mongo
docPath: rawmongo/mongo
category: CPerformance
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

`Mongo` is intentionally small, so most real performance characteristics come from the objects it returns:

* `Collection`
* `Db`
* `QueryBuilder`

The facade itself does only a small amount of local work: resolve a `client`, resolve a `dbName`, and return `client.db(dbName).collection(collectionName)`. That means the performance story is mostly about:

1. how often you resolve handles
2. whether you use raw collection reads or builder reads
3. whether your code materializes large arrays
4. whether you rely on helper paths that add hydration, caching, or aggregation semantics

> **✅ Confirmed**
>
> `Mongo` itself does not connect sockets, own a pool, or cache collection handles. It is a lightweight resolver and handoff layer.

---

### **2. The Performance Shape of `Mongo` Itself**

#### **2.1 What the facade does locally**

Calling any of these is cheap in local CPU terms:

```js picker
Mongo.get("users");
Mongo.collection("users", { client, dbName: "app" });
new Mongo("users");
Mongo.db("admin");
Mongo.table("users");
```

The facade does not issue network I/O by itself when it resolves a collection or database handle. It performs class-state lookup, optional fallback to `Model`, then returns downstream driver objects.

#### **2.2 What it does *not* cache**

A subtle but important cost difference exists between the `Mongo` path and the `Model` path.

* `Mongo` resolves a collection each time through `client.db(...).collection(...)`
* RawMongo’s `Db.collection(...)` returns a new `Collection`
* `Model._collection()` caches a resolved collection handle per subclass and invalidates that cache with `Model._clientEpoch`

So this:

```js picker
for (const id of ids) {
  const users = Mongo.get("users");
  await users.findOne({ _id: id });
}
```

re-resolves a `Db` and `Collection` each iteration.

Whereas this:

```js picker
const users = Mongo.get("users");

for (const id of ids) {
  await users.findOne({ _id: id });
}
```

avoids repeated handle construction.

> **Tip**
>
> In hot loops, hoist the `Collection` handle once.

#### **2.3 Best mental model**

Think of `Mongo` as:

* **cheap to call**
* **stateless per request**
* **not a collection-handle cache**
* **not a query-result cache**
* **not a connection manager**

That makes it simple, but it also means repeated convenience calls are your responsibility to optimize.

---

### **3. Entry-Point Performance Profile**

| Entry path                                      | Local overhead                  | Query execution style                            | Memory profile                      | Best use                  |
| ----------------------------------------------- | ------------------------------- | ------------------------------------------------ | ----------------------------------- | ------------------------- |
| `Mongo.get("users")`                            | very low                        | none until a collection method runs              | none by itself                      | raw handle reuse          |
| `Mongo.collection("users", { client, dbName })` | very low                        | none until use                                   | none by itself                      | isolated per-call context |
| `Mongo.db("admin")`                             | very low                        | none until db method runs                        | none by itself                      | db-level commands         |
| `Mongo.table("users")`                          | low                             | builder `get()` / `first()` / `paginate()` paths | often array-materializing           | fluent raw queries        |
| `User.native()`                                 | low after cache warm-up         | raw collection methods                           | none by itself                      | model-centric hot paths   |
| `User.query()`                                  | higher than raw `Mongo.table()` | builder + hydration + optional cache             | array-materializing on many helpers | model-aware reads         |

#### **3.1 Practical consequence**

When the job is “fetch one raw document fast,” the leanest path is usually:

```js picker
await Mongo.get("users").findOne({ email: "a@example.com" });
```

not:

```js picker
await Mongo.table("users").where("email", "a@example.com").first();
```

The second path is still valid, but it adds builder setup and, in current implementation, `first()` goes through `limit(1)` + `get()`.

---

### **4. Read Performance: Raw Collection vs Raw Builder**

#### **4.1 Fast single-document reads**

##### **Prefer**

```js picker
const user = await Mongo.get("users").findOne({ email: "a@example.com" });
```

##### **Why**

`Collection.findOne()` runs a `find(...).limit(1)`, reads the next result, and closes the cursor. That is a direct single-document path.

##### **Be more careful with**

```js picker
const user = await Mongo.table("users").where("email", "a@example.com").first();
```

On the builder path, `first()` mutates the builder with `limit(1)` and then delegates to `get()`. `get()` materializes results through `toArray()` on either `find()` or `aggregate()`.

> **Warning**
>
> `Mongo.table(...).first()` is convenient, but it is not the leanest available single-document read path.

#### **4.2 Full-result materialization**

These helpers materialize result arrays and therefore scale memory use with result size:

* `QueryBuilder.get()`
* `QueryBuilder.paginate()`
* `Collection.pluck()`
* `Collection.random()`
* `Collection.latest()`
* `Collection.oldest()`
* any raw cursor `.toArray()` flow

For moderate result sizes, that is fine. For large collections or backfills, prefer iteration or batching.

#### **4.3 Low-memory scan patterns**

##### **Raw cursor iteration**

```js picker
const cursor = Mongo.get("events")
  .find({ processed: false })
  .batchSize(500);

for await (const doc of cursor) {
  // process doc
}
```

##### **Collection batching**

```js picker
await Mongo.get("events").chunk(500, async (batch) => {
  for (const doc of batch) {
    // process doc
  }
});
```

##### **Builder batching**

```js picker
await Mongo
  .table("events")
  .where("processed", false)
  .chunk(500, async (batch) => {
    for (const doc of batch) {
      // process doc
    }
  });
```

##### **Why these help**

RawMongo cursor iteration avoids building one giant array. Internally, cursor batches are consumed incrementally, and the cursor implementation clears consumed batch arrays to help garbage collection.

---

### **5. Builder-Specific Performance Caveats**

#### **5.1 `Mongo.table()` is raw, not hydrated**

`Mongo.table(name)` returns `new QueryBuilder(collection)` with no `modelClass` and no cache engine. That has two direct consequences:

* reads return **raw documents**
* `.cache(...)` has no effect by default on this path

##### **Example**

```js picker
await Mongo.table("users").cache(60).get();
```

This sets a TTL on the builder, but there is no injected cache engine on the raw `Mongo.table()` path, so the query still executes live.

> **Warning**
>
> `cache()` is only effective when the builder has a real cache engine.
> `Mongo.table(...)` does not inject one.

##### **Use this instead when caching matters**

```js picker
class User extends Model {}

const docs = await User.query().cache(60).get();
```

That path can use `Model._cache` / subclass cache wiring.

#### **5.2 Aggregation helpers switch execution mode**

These methods flip the builder into aggregation mode:

* `join(...)`
* `leftJoin(...)`
* `inRandomOrder()`

When `_isAggregation` is true, `get()` builds a pipeline and runs `aggregate(...).toArray()`.

##### **Implication**

Aggregation builder reads are convenient, but they still materialize arrays.

##### **Better pattern for large aggregate workloads**

```js picker
const cursor = Mongo.get("orders").aggregate([
  { $match: { status: "paid" } },
  {
    $lookup: {
      from: "users",
      localField: "user_id",
      foreignField: "_id",
      as: "users"
    }
  }
], { batchSize: 250 });

for await (const row of cursor) {
  // process row
}
```

That gives you explicit cursor control and lower peak memory than `Mongo.table(...).join(...).get()` for large result sets.

#### **5.3 Aggregation helper consistency is limited**

This is one of the most important implementation caveats in the current code.

Builder aggregation state is honored by:

* `get()`
* `first()` (because it calls `get()`)
* `pluck()` / `value()` indirectly through `get()`

But some other builder helpers use raw `find()` / `countDocuments()` directly and therefore **do not apply the aggregation pipeline**:

* `count()`
* `paginate()`
* `chunk()`
* `lazy()`

> **Warning**
>
> If you use `join(...)` or `inRandomOrder()`, do not assume every builder retrieval helper preserves that aggregation state.

##### **Example of a mismatch**

```js picker
const rows = await Mongo
  .table("orders")
  .join("users", "user_id", "=", "_id")
  .get(); // aggregation path
```

but:

```js picker
const page = await Mongo
  .table("orders")
  .join("users", "user_id", "=", "_id")
  .paginate(20, 1); // find() path, not aggregation path
```

These are not equivalent in the current implementation.

#### **5.4 `inRandomOrder()` depends on call order**

`inRandomOrder()` pushes:

```js picker
{ $sample: { size: this._options.limit || 100 } }
```

So these are different:

```js picker
await Mongo.table("users").limit(10).inRandomOrder().get();
```

```js picker
await Mongo.table("users").inRandomOrder().limit(10).get();
```

The first samples 10. The second samples 100, then applies limit 10 later.

> **Tip**
>
> When using `inRandomOrder()`, set `limit()` first if you want the sample size to match your requested limit.

---

### **6. Write Performance**

#### **6.1 `insertMany()` is the most efficient bulk insert path in this module family**

```js picker
await Mongo.get("logs").insertMany(batch, { ordered: false });
```

Why it is preferred:

* one insert command
* `_id` is assigned once per missing document
* returned shape is normalized and small

##### **Input mutation note**

`insertMany()` mutates input documents that are missing `_id` by assigning a new `ObjectId`.

That is useful, but it also means you should not treat the original `docs` array as immutable after the call.

#### **6.2 Current `bulkWrite()` is convenience-first, not throughput-first**

RawMongo’s current `Collection.bulkWrite()` loops through operations and awaits them one by one.

That means:

* it is **not** a single-wire batched bulk command
* it is **not** parallel
* `ordered: false` changes error behavior, not execution style

##### **Use with care**

```js picker
await Mongo.get("users").bulkWrite([
  { insertOne: { document: { email: "a@example.com" } } },
  { updateOne: { filter: { email: "b@example.com" }, update: { $set: { active: true } } } }
], { ordered: false });
```

##### **When speed matters more than mixed-op convenience**

Prefer narrower fast paths when possible:

* many inserts → `insertMany(...)`
* one set-based update → `updateMany(...)`
* one filtered delete → `deleteMany(...)`

#### **6.3 Builder writes are thin pass-throughs**

Builder write helpers are simple and predictable:

* `insert(data)` → `insertOne` / `insertMany`
* `update(data)` → `updateMany(this._filter, { $set: data })`
* `delete()` → `deleteMany(this._filter)`
* `increment()` / `decrement()` → `$inc`

That makes them easy to reason about, but not magically more efficient than calling the underlying collection methods directly.

---

### **7. Counting, Pagination, and Helper Costs**

#### **7.1 `estimatedDocumentCount()` is not a separate fast metadata path here**

The code comment says it uses metadata, but the current implementation is:

```js picker
return this.countDocuments({}, options);
```

So, in this codebase, `estimatedDocumentCount()` and an empty-filter count collapse to the same collection count command path.

> **Warning**
>
> Document the runtime truth here, not the comment’s intention.

#### **7.2 `paginate()` performs two database operations**

`QueryBuilder.paginate(perPage, page)` does:

1. `countDocuments(this._filter)`
2. `find(this._filter, { ...options, skip, limit }).toArray()`

So it gives you good metadata, but the cost is at least two operations plus result materialization.

##### **Good fit**

* user-facing page navigation
* admin screens
* list endpoints where `total` matters

##### **Poor fit**

* giant exports
* background backfills
* infinite-processing jobs

Use cursor iteration or chunking for those.

#### **7.3 Collection convenience helpers also materialize**

These are simple but eager:

```js picker
await Mongo.get("users").pluck("email");
await Mongo.get("users").latest(100);
await Mongo.get("users").random(50);
```

Each returns an array in memory.

---

### **8. Confirmed Optimization Guidance**

#### **8.1 Do this**

##### **Reuse the handle**

```js picker
const users = Mongo.get("users");
```

##### **Use raw `findOne()` for lean single-doc reads**

```js picker
await users.findOne({ _id });
```

##### **Use cursors or `chunk()` for large result sets**

```js picker
for await (const doc of users.find({}).batchSize(500)) {
  // process
}
```

##### **Use `insertMany()` for bulk inserts**

```js picker
await users.insertMany(batch, { ordered: false });
```

##### **Use `Model.native()` or `Model.query()` in model-centric hot paths**

```js picker
const users = User.native();
```

#### **8.2 Avoid this**

##### **Avoid repeated handle resolution in tight loops**

```js picker
for (const id of ids) {
  await Mongo.get("users").findOne({ _id: id });
}
```

##### **Avoid `Mongo.table(...).first()` when raw `findOne()` is enough**

```js picker
await Mongo.table("users").where("_id", id).first();
```

##### **Avoid `bulkWrite()` for large homogeneous batches when a direct bulk path exists**

```js picker
await users.bulkWrite(insertHeavyOps);
```

##### **Avoid array-materializing helpers for very large collections**

```js picker
await users.find({}).toArray();
await Mongo.table("events").get();
```

##### **Avoid aggregation builder helpers when you need streaming**

```js picker
await Mongo.table("orders").join("users", "user_id", "=", "_id").get();
```

Use raw `aggregate()` cursor iteration instead.

---

### **9. Troubleshooting Matrix**

| Symptom                                                                      | Likely cause                                                                     | How to confirm                                                                 | Fix                                                                                         |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `Mongo: Client not connected. Call Mongo.setClient(client) first.`           | No client resolved through `options.client`, `Mongo._client`, or `Model._client` | Reproduce with `Mongo.get("users")` before `connect()`                         | Bootstrap through `await new MongoClient(url).connect()` or pass `{ client }` explicitly    |
| `Mongo: Client not connected.` from `Mongo.db(...)`                          | Shared client state missing                                                      | Call `Mongo.db("admin")` before client wiring                                  | Connect first or call `Mongo.setClient(client)`                                             |
| Repeated raw calls feel slower in hot loops                                  | `Mongo` does not cache collection handles                                        | Inspect call site for repeated `Mongo.get("users")` / `new Mongo("users")`     | Hoist the collection once, or use `User.native()` for model-centric code                    |
| `Mongo.table(...).cache(60)` still hits the database                         | Raw builder has no injected cache engine                                         | Compare `Mongo.table(...).cache(60).get()` with `User.query().cache(60).get()` | Use the model-backed builder when cache behavior is required                                |
| `estimatedDocumentCount()` is not faster or different                        | Current implementation delegates to `countDocuments({}, options)`                | Read the collection helper path                                                | Treat it as the same path in current RawMongo                                               |
| `bulkWrite()` is slower than expected                                        | Current implementation loops operations sequentially                             | Inspect workload shape: many ops, mixed op types, high latency                 | Prefer `insertMany()`, `updateMany()`, or `deleteMany()` when possible                      |
| `join(...).paginate(...)` or `join(...).chunk(...)` gives unexpected results | Aggregation pipeline is not applied by every builder retrieval helper            | Compare `.get()` with `.paginate()` on the same builder                        | Use `get()` for small aggregate reads, or raw `aggregate()` cursor iteration for large ones |
| `inRandomOrder()` returns different sizes depending on call order            | `$sample.size` uses the current `limit` or defaults to `100`                     | Compare `limit(10).inRandomOrder()` vs `inRandomOrder().limit(10)`             | Set `limit()` before `inRandomOrder()` when sample size matters                             |
| Single-document reads through the builder feel heavier than expected         | Builder `first()` goes through `get()`                                           | Compare `findOne()` vs `first()` in a profiler or log path                     | Use `Collection.findOne()` for the hottest raw single-doc reads                             |

---

### **10. Debugging Guidance**

#### **10.1 Start at the right layer**

`Mongo` itself has no event surface and very little internal state. Debugging is usually easier if you inspect the object it returned:

* `Collection` for CRUD issues
* `Db` for database-command issues
* `QueryBuilder` for fluent-query issues
* `MongoClient` for connection, pooling, and shared wiring issues

#### **10.2 Safe sanity checks**

##### **Check which database a raw collection is bound to**

```js picker
const users = Mongo.get("users");
console.log(users.dbName);
console.log(users.collectionName);
```

##### **Check whether you are on a raw or model-aware builder path**

```js picker
const rawBuilder = Mongo.table("users");
const modelBuilder = User.query();

console.log(rawBuilder.modelClass);   // null
console.log(modelBuilder.modelClass); // User
```

##### **Check whether a model path is caching the handle**

If you are on a model path, repeated `User.native()` or `User.query()` calls reuse `Model._collection()` caching logic. If you are on the raw `Mongo` path, they do not.

#### **10.3 Prefer explicit code when profiling**

When investigating latency, simplify the call site first:

```js picker
// Profile this
await Mongo.get("users").findOne({ _id });

// before profiling this
await Mongo.table("users").where("_id", id).first();
```

That makes it easier to identify whether the cost is:

* handle resolution
* builder setup
* array materialization
* hydration
* network I/O

---

### **11. Security and Safety Notes**

#### **11.1 `Mongo` bypasses model validation and defaults**

This is the most important safety note for the module.

Using:

```js picker
await Mongo.get("users").insertOne(doc);
await Mongo.table("users").update({ active: false });
```

does **not** run `Model.validate()` or schema/default handling.

If your application relies on model-level validation, use model flows such as:

```js picker
await User.create(attributes);
await user.save();
```

not raw `Mongo` access.

#### **11.2 Shared class state is global**

`Mongo.setClient()` and `Mongo.setDbName()` mutate class-wide state. In multi-tenant, test, or request-scoped code, that can route later calls to the wrong runtime if you treat it like a local override.

##### **Safer per-call alternative**

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "tenant_a"
});
```

#### **11.3 Raw db access can execute powerful commands**

`Mongo.db(name)` returns a raw `Db`. If the underlying client has privileges, that path can be used for administrative or destructive commands.

Use it intentionally, and keep admin scripts explicit about target database names.

#### **11.4 No log redaction happens here**

`mongo.js` itself does not log anything and does not redact anything. If your surrounding application logs URLs, client objects, or command payloads, redaction must happen outside this module.

---

### **12. Compatibility and Runtime Assumptions**

#### **12.1 Server-side runtime assumption**

`mongo.js` itself is small and does not import Node built-ins directly, but the surrounding driver stack does. Returned objects eventually rely on driver modules that use server-side Node infrastructure such as `node:events`, `node:crypto`, and connection-pool/socket logic.

In normal use, this is a **server-side Node module family**.

#### **12.2 Compatible client shape**

For `Mongo` to work correctly, the resolved `client` must support:

```js picker
client.db(name)
```

and the returned `Db` must support:

```js picker
db.collection(name)
```

That is automatically satisfied when the client is RawMongo’s own `MongoClient`.

#### **12.3 Package-level export stability**

`Mongo` is re-exported from RawMongo’s main package index, so this is a supported top-level API surface, not a private helper.

---

### **13. Final Takeaways**

`Mongo` is fast because it is small. But its biggest performance strengths come with equally important constraints:

* it does not cache collection handles
* it does not inject a cache engine into the raw builder path
* it does not validate documents
* it does not hide the cost of array materialization
* it does not normalize every builder helper into one consistent aggregation-aware behavior

That is a good tradeoff for a raw-access facade. You get predictable semantics, low ceremony, and direct access to driver objects. The cost is that **you must choose the right path deliberately**:

* raw `Collection` for the leanest direct operations
* raw cursor iteration for large scans
* `Model.native()` / `Model.query()` when model caching or hydration matters
* explicit per-call overrides when shared global state would be unsafe


