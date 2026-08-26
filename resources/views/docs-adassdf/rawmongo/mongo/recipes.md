---
title: Recipes & Real-World Patterns
description: CHAPTER 6 — Recipes & Real-World Patterns
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Recipes & Real-World Patterns
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

This chapter turns the module into working patterns. Because `Mongo` is intentionally thin, the recipes are centered on the real objects it hands back: `Collection`, `Db`, and `QueryBuilder`. That is the actual design of the module: `Mongo` is publicly exported, but `new Mongo(...)` immediately resolves a client and database name, then returns `client.db(dbName).collection(collectionName)`. The static helpers are just shortcuts around that same handoff path.

> **Warning**
>
> Every recipe in this chapter assumes the most important structural fact from earlier chapters: **`Mongo` does not remain a wrapper instance after construction.** It resolves context and hands you a downstream object immediately.

---

### **2. Quick Recipe Selection**

Use the smallest entrypoint that matches the job.

| Need                                            | Use                                             | Returns                    |
| ----------------------------------------------- | ----------------------------------------------- | -------------------------- |
| Raw collection from shared runtime state        | `Mongo.get("users")`                            | `Collection`               |
| Raw collection with explicit client/db override | `Mongo.collection("users", { client, dbName })` | `Collection`               |
| Explicit database handle                        | `Mongo.db("admin")`                             | `Db`                       |
| Fluent raw querying                             | `Mongo.table("users")`                          | `QueryBuilder`             |
| Hydrated, model-aware querying                  | `User.query()`                                  | model-aware `QueryBuilder` |

That mapping is not stylistic sugar. It is the concrete return behavior implemented by `mongo.js`, `collection.js`, and `model.js`. `Mongo.table(name)` becomes `new Mongo(name).table()`, `Collection.table()` returns `new QueryBuilder(this)`, and `Model.query()` constructs `new QueryBuilder(this._collection(), this, this._cacheEngine())`.

---

### **3. Recipe 1 — Connect Once, Then Reuse `Mongo.get()`**

##### **Scenario**

You want the normal application bootstrap path: connect once, let RawMongo wire the shared state, and then access raw collections by name with minimal ceremony.

##### **Code**

```js picker
import { MongoClient, Mongo } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const users = Mongo.get("users");

await users.insertOne({ email: "alice@example.com", active: true });

const doc = await users.findOne({ email: "alice@example.com" });
console.log(doc);

await client.close();
```

##### **Explanation**

This is the intended happy path. `MongoClient.connect()` wires both `Model` and `Mongo` to the connected client, computes the default database name from the URL path or `"test"`, and stores that shared state before returning the client. After that, `Mongo.get(name)` is just `new Mongo(name)`, and the constructor resolves the shared client/db context and returns a raw collection handle immediately.

##### **Gotchas**

If no client has been resolved yet, the constructor path throws the exact error:

```txt
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

That error comes from the `new Mongo(...)` path itself, so `Mongo.get(name)` fails the same way when shared state has not been initialized first.

##### **Best practices**

Use this pattern for the main application runtime. It keeps `Mongo` and `Model` aligned and leaves shutdown where it belongs: on the client, not on `Mongo`. `close()` lives on `MongoClient`, and `Mongo` owns no teardown path of its own.

---

### **4. Recipe 2 — Override `client` and `dbName` Per Call**

##### **Scenario**

You need a specific database or client for one call site, such as a tenant-specific job, a test case, or an admin script, without mutating the global defaults for the whole process.

##### **Code**

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "tenant_a"
});

const first = await users.findOne({ active: true });
console.log(first);
```

##### **Code — Fluent Builder Variant**

```js picker
const first = await Mongo
  .collection("users", { client, dbName: "tenant_a" })
  .table()
  .where("active", true)
  .first();
```

##### **Explanation**

Per-call overrides win first. The constructor resolves `options.client` before `Mongo._client` and `Model._client`, and it resolves `options.dbName` before `Mongo._dbName`, `Model._dbName`, and finally `"test"`. `Mongo.collection(name, options)` is just an alias for `new Mongo(name, options)`, so it is the cleanest explicit-override entrypoint in the public API.

##### **Gotchas**

`Mongo.get(name)` and `Mongo.table(name)` do **not** accept an options object. If you want a custom client/db and also want the builder, the supported public pattern is:

```js picker
Mongo.collection(name, { client, dbName }).table()
```

That works because `Mongo.collection(...)` returns a raw `Collection`, and `Collection.table()` returns `new QueryBuilder(this)`.

##### **Best practices**

Prefer per-call overrides over `Mongo.setClient()` / `Mongo.setDbName()` when isolation matters. Shared class state is convenient for app bootstrap, but explicit overrides are safer for tests, maintenance jobs, and multi-tenant flows.

---

### **5. Recipe 3 — Do Minimal Raw CRUD on a Named Collection**

##### **Scenario**

You know the collection name and want straight driver-style CRUD without model hydration.

##### **Code**

```js picker
const users = Mongo.get("users");

const input = { email: "alice@example.com", active: true };

const insertResult = await users.insertOne(input);
console.log(insertResult.insertedId);
console.log(input._id); // same value, assigned in place if missing

const found = await users.findOne({ email: "alice@example.com" });
console.log(found);

const updateResult = await users.updateOne(
  { email: "alice@example.com" },
  { $set: { active: false } }
);
console.log(updateResult);

const deleteResult = await users.deleteOne({ email: "alice@example.com" });
console.log(deleteResult.deletedCount);
```

##### **Explanation**

Once you hold `users`, you are on the raw `Collection` path. `findOne()` creates a cursor, limits it to one result, reads the next document, and closes the cursor. `insertOne()` delegates to `insertMany()`, and `insertMany()` assigns `_id` to any input document where `_id` is `undefined` or `null`. `updateOne()` and `deleteOne()` normalize their results into count-based objects instead of returning the raw command response shape directly.

##### **Gotchas**

The `_id` assignment is **input-mutating**. If you pass an object without `_id`, that same object will come back from the call with `_id` attached. That behavior is implemented inside `insertMany()` and therefore also affects `insertOne()`.

A second practical detail: the collection methods return normalized summaries, not raw server replies, for the basic write helpers:

* `insertOne()` → `{ acknowledged, insertedId }`
* `updateOne()` / `updateMany()` → `{ acknowledged, modifiedCount, upsertedId, upsertedCount, matchedCount }`
* `deleteOne()` / `deleteMany()` → `{ acknowledged, deletedCount }`

##### **Best practices**

Treat the returned collection exactly like a driver-facing collection handle. Keep business-level shape conversion above this layer unless you intentionally want raw collection semantics.

---

### **6. Recipe 4 — Build Fluent Raw Queries with `Mongo.table()`**

##### **Scenario**

You want Laravel-style fluent filters and ordering, but you still want raw documents instead of model instances.

##### **Code**

```js picker
const user = await Mongo
  .table("users")
  .where("_id", "507f1f77bcf86cd799439011")
  .where("active", true)
  .orderBy("createdAt", "desc")
  .first();

console.log(user);
```

##### **Explanation**

`Mongo.table(name)` first resolves a raw collection and then calls `.table()` on that collection. `Collection.table()` returns `new QueryBuilder(this)`, and that constructor defaults `modelClass = null` and `cache = null`. As a result, `get()`, `first()`, and other read helpers return **raw documents** on this path, not hydrated `Model` instances. On `_id`, `where()` auto-casts a 24-character string to `ObjectId`, which is useful for direct string input in raw builder flows.

##### **Gotchas**

`Mongo.table("users")` is not a model shortcut. It is a collection-backed raw builder. If you need hydrated results, relationship helpers, or model cache participation, `User.query()` is the correct entrypoint instead.

Also note that `first()` sets `limit(1)` on the current builder instance before running the query. Treat builders as disposable query objects, not as immutable query blueprints.

##### **Best practices**

Use `Mongo.table()` for:

* collection-name-driven querying
* quick admin/reporting code
* raw document pipelines
* scripts where model hydration would be overhead without benefit

---

### **7. Recipe 5 — Paginate with Exact RawMongo Metadata**

##### **Scenario**

You need classic page-based pagination from the raw builder path.

##### **Code**

```js picker
const page = await Mongo
  .table("users")
  .where("active", true)
  .orderBy("_id", "desc")
  .paginate(20, 2);

console.log(page.data);
console.log(page.meta);
```

##### **Explanation**

`paginate(perPage, page)` counts the current filter, calculates `skip`, runs `find()` with the existing options plus the computed `skip` and `limit`, and then returns:

```js picker
{
  data,
  meta: {
    total,
    per_page,
    current_page,
    last_page,
    from,
    to
  }
}
```

Those key names are not inferred here; they are the exact keys the builder returns in the current implementation.

##### **Gotchas**

The metadata keys are **snake_case**, not camelCase. Also, `from` is computed as `skip + 1`, which means an empty first page yields:

```js picker
{ from: 1, to: 0 }
```

That is code-accurate, even if your application would prefer a different empty-page convention.

##### **Best practices**

Always add a stable `orderBy(...)` before paginating. The pagination helper does not invent an ordering for you, so stable pages are your responsibility at the call site.

---

### **8. Recipe 6 — Do Join-Like Lookups with `$lookup`**

##### **Scenario**

You want a SQL-style “join” feel while staying inside RawMongo’s fluent builder.

##### **Code**

```js picker
const rows = await Mongo
  .table("orders")
  .where("status", "paid")
  .join("users", "user_id", "=", "_id")
  .get();

console.log(rows[0].users); // joined documents live here
```

##### **Explanation**

`join(table, localField, operator = "=", foreignField)` switches the builder into aggregation mode and appends a `$lookup` stage. The joined rows are stored under a field named exactly after `table` because the builder emits:

```js picker
as: table
```

`leftJoin()` is currently just an alias for `join()`. Results still come back as raw documents on the `Mongo.table(...)` path because there is no `modelClass` attached to this builder instance.

##### **Gotchas**

The `operator` parameter is accepted for fluent ergonomics, but the implementation does **not** inspect it. The real lookup behavior is driven only by `from`, `localField`, and `foreignField || localField`. In other words, this is a `$lookup` convenience helper, not a generic operator-driven join engine.

##### **Best practices**

Use this for reporting, dashboards, and admin reads. For write-heavy or latency-sensitive paths, keep in mind that `$lookup` is still an aggregation-stage join and should be used deliberately.

---

### **9. Recipe 7 — Process Large Result Sets in Batches**

##### **Scenario**

You want to process many documents without materializing the entire result set into memory at once.

##### **Code — Filtered Builder Batch Processing**

```js picker
await Mongo
  .table("events")
  .where("processed", false)
  .orderBy("_id", "asc")
  .chunk(500, async (batch) => {
    for (const doc of batch) {
      // process doc
    }

    // stop early if needed
    // return false;
  });
```

##### **Code — Full Collection Batch Processing**

```js picker
await Mongo.get("events").chunk(500, async (batch) => {
  console.log("batch size:", batch.length);
});
```

##### **Explanation**

RawMongo exposes batching at both levels. `Collection.chunk(size, callback)` iterates `this.find()` and accumulates batches until the requested size is reached. `QueryBuilder.chunk(count, callback)` does the same but respects the builder’s current filter and options. On a raw `Mongo.table(...)` builder, the batch contains plain documents; on a model-aware builder, it would hydrate through `modelClass`. In both implementations, returning `false` stops iteration early and closes the cursor. That makes these helpers better suited to backfills, exports, and maintenance jobs than `toArray()` on very large result sets.

##### **Gotchas**

Choose the layer intentionally:

* `Mongo.get("events").chunk(...)` ignores builder-style filters because it operates on the collection directly.
* `Mongo.table("events").chunk(...)` respects the current builder filter/options, but it is still a raw-document path unless a model class was attached elsewhere.

##### **Best practices**

Use `chunk()` when the total dataset may be large or unbounded. Use `paginate()` when the job is user-facing page navigation instead of background-style processing.

---

### **10. Recipe 8 — Run Database-Level Commands with `Mongo.db()`**

##### **Scenario**

You need database-scoped operations such as `ping`, administrative commands, or explicit collection access off a chosen `Db`.

##### **Code**

```js picker
const adminDb = Mongo.db("admin");
const ping = await adminDb.command({ ping: 1 });

console.log(ping);
```

##### **Code — Explicit DB Then Collection**

```js picker
const appDb = Mongo.db("app");
const users = appDb.collection("users");

const activeCount = await users.countDocuments({ active: true });
console.log(activeCount);
```

##### **Explanation**

`Mongo.db(name)` resolves the shared client and returns `client.db(name)`. In RawMongo, that gives you a `Db` instance. From there, `Db.command()` forwards database-level commands through `client.executeCommand(this.databaseName, command, options)`, and `Db.collection(name)` returns a raw `Collection`. This is the right path when the unit of work is the database itself rather than a single collection-name shortcut.

##### **Gotchas**

`Mongo.db(name)` throws the shorter error:

```txt
Mongo: Client not connected.
```

when no client is available. It also does **not** use `Mongo._dbName` as a fallback parameter in this method body; this entrypoint is for explicit database selection.

##### **Best practices**

Prefer explicit db names here, especially for admin tasks. That keeps operational code obvious and avoids accidental work against the wrong logical database.

---

### **11. Recipe 9 — Bridge from Raw Collection Names to the Model Layer**

##### **Scenario**

You want to stay close to `Mongo` for some call sites, but use `Model` when hydration and model-level conveniences are more valuable.

##### **Code**

```js picker
import { MongoClient, Mongo, Model } from "#rawmongo";

class User extends Model {}

await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const rawDoc = await Mongo.table("users").where("active", true).first();
const hydratedUser = await User.query().where("active", true).first();
const rawCollection = User.native();

console.log(rawDoc instanceof User);       // false
console.log(hydratedUser instanceof User); // true
console.log(rawCollection.collectionName); // "users"
```

##### **Explanation**

This is the clean boundary between the two layers. `Model._collection()` caches the resolved raw collection per subclass, `native()` returns that cached collection directly, and `Model.query()` constructs a builder with three inputs:

```js picker
new QueryBuilder(this._collection(), this, this._cacheEngine())
```

That is why `User.query()` can hydrate results and participate in model-level cache flows, while `Mongo.table("users")` remains a collection-backed raw builder. `Model.setClient()` also bumps `Model._clientEpoch`, which is how model collection caches are invalidated cleanly when the client changes.

##### **Gotchas**

Setting only `Mongo.setClient(client)` does not automatically make model queries work. `Model` resolves its own client state, so `User.query()` still depends on `Model._client` / subclass client wiring. The safest bootstrap remains `MongoClient.connect()`, because it wires both `Model` and `Mongo` together and sets the default db for each layer in one place.

##### **Best practices**

Use `Mongo` when the collection name is the primary fact. Use `Model` when the model class is the primary fact. That keeps the call site honest about whether it expects raw documents or hydrated instances.

---

### **12. Recipe 10 — Use `Mongo` in Migration-Style Tooling**

##### **Scenario**

You want to use the same raw collection-name entrypoint in deploy-time tooling or migration bookkeeping.

##### **Code**

```js picker
import { MongoClient, Mongo } from "#rawmongo";

await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const ran = await Mongo.table("migrations").pluck("migration");

if (!ran.includes("20251218201938_create_sessions_table.js")) {
  await Mongo.table("migrations").insert({
    migration: "20251218201938_create_sessions_table.js",
    batch: 1,
    ran_at: new Date()
  });
}
```

##### **Explanation**

This is not hypothetical. RawMongo’s `Migrator.run()` already uses `Mongo.table("migrations").pluck("migration")` to read applied migration names and `Mongo.table("migrations").insert(...)` to record completed migrations. That makes `Mongo` a good fit for collection-name-based tooling where a full model layer would be unnecessary overhead. `MongoClient.connect()` is still the easiest way to ensure the shared `Mongo` state exists before those calls execute.

##### **Gotchas**

In the current `Migrator` implementation, `batch` is hard-coded to `1`, and the constructor stores `this.db = client.db("test")`, but the actual bookkeeping in `run()` uses `Mongo.table(...)`, which depends on shared `Mongo` configuration instead. In practice, the migration bookkeeping path assumes `Mongo` has already been wired correctly before `run()` is called.

##### **Best practices**

For tooling code, prefer explicit bootstrapping and keep the migration bookkeeping document shape stable. In this codebase, the observed fields are:

* `migration`
* `batch`
* `ran_at`

---

### **13. Closing Notes**

These recipes deliberately stayed close to what `Mongo` actually owns:

* shared client/db resolution
* collection-name-based access
* raw builder entrypoints
* explicit database handles
* clean bridges into `Model` and tooling flows

Transaction orchestration is intentionally not the focus of this chapter because that responsibility lives one layer lower, in `MongoClient.executeCommand()`, where session fields such as `lsid`, `txnNumber`, `autocommit`, and `startTransaction` are injected when `options.session` is present. `Mongo` itself is the facade into collections and builders, not the owner of session lifecycle. That division is important when choosing the right abstraction for the job.


