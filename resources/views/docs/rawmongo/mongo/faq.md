---
title: FAQ
description: CHAPTER 8 — FAQ, Edge Cases, and Decision Guide
section: rawmongo-mongo
docPath: rawmongo/mongo
category: FAQ
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

This chapter answers the questions that usually matter after the first working integration: what `Mongo` really returns, when it falls back to `Model`, what is and is not cached, which shortcuts are safe to use in multi-database code, and where the raw `Mongo` path differs from the model-aware path.

`Mongo` looks simple because it is simple. The confusing parts are almost all about **return type**, **shared state**, and **which downstream object you are actually using** after the handoff.

> **Warning**
>
> Most surprises with this module happen when code treats `Mongo` like a long-lived wrapper. It is not. It is a thin resolver that hands you a `Collection`, `Db`, or `QueryBuilder` entrypoint.

---

### **2. Fast Answers**

| Question                                                                        | Answer                                                                                       |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Does `new Mongo("users")` return a `Mongo` instance?                            | No. It returns a raw `Collection`.                                                           |
| Is `Mongo.get("users")` different from `new Mongo("users")`?                    | No meaningful runtime difference. It is a shortcut.                                          |
| Does `Mongo.collection("users", options)` forward arbitrary collection options? | No. In `mongo.js`, only `client` and `dbName` are consumed.                                  |
| Does `Mongo.table("users")` return model instances?                             | No. It returns a raw `QueryBuilder` path that yields plain documents by default.             |
| Does `MongoClient.connect()` configure `Mongo` automatically?                   | Yes. It wires both `Mongo` and `Model` to the connected client and sets the default db name. |
| Does `Mongo` cache collection handles?                                          | No.                                                                                          |
| Does raw `Mongo` access run model validation or defaults?                       | No.                                                                                          |
| Does `Mongo.db(name)` use `Mongo._dbName` automatically?                        | No. It is for explicit database selection.                                                   |
| Should multi-tenant code use `Mongo.setDbName()` globally?                      | Usually no. Prefer per-call overrides.                                                       |
| Is `Mongo.table(...).cache(60)` effective by default?                           | No. The raw builder path does not inject a cache engine.                                     |

---

### **3. Detailed FAQ**

#### **3.1 Is `new Mongo("users")` actually a `Mongo` instance?**

No.

The constructor returns:

```js picker
client.db(dbName).collection(collectionName)
```

So this:

```js picker
const users = new Mongo("users");
```

gives you a raw `Collection`, not a persistent `Mongo` wrapper object.

##### **Why this matters**

You should call collection methods on the returned value:

```js picker
await users.findOne({ email: "a@example.com" });
await users.insertOne({ email: "a@example.com" });
```

You should **not** expect instance methods or stored state on `users` from the `Mongo` class itself.

---

#### **3.2 What is the difference between `new Mongo()`, `Mongo.get()`, and `Mongo.collection()`?**

They all resolve a collection, but they are not identical in ergonomics.

| Entry point                                     | What it returns | Best use                       |
| ----------------------------------------------- | --------------- | ------------------------------ |
| `new Mongo("users")`                            | `Collection`    | direct constructor-style usage |
| `Mongo.get("users")`                            | `Collection`    | shortest shared-state shortcut |
| `Mongo.collection("users", { client, dbName })` | `Collection`    | explicit per-call overrides    |

##### **Important distinction**

`Mongo.get(name)` does **not** accept an options object.

If you need a specific client or database for one call, use:

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "tenant_a"
});
```

not:

```js picker
Mongo.get("users");
```

---

#### **3.3 Do I need to call `Mongo.setClient()` manually?**

Usually no.

The normal bootstrap path is:

```js picker
const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
```

After `connect()`:

* `Model.setClient(this)` has been called
* `Mongo.setClient(this)` has been called
* the default db name has been computed from the URL path or `"test"`
* both `Model` and `Mongo` have been wired to that database name

##### **When manual wiring is reasonable**

Manual `Mongo.setClient(client)` and `Mongo.setDbName(name)` are reasonable in:

* tests
* custom bootstrap code
* isolated scripts
* nonstandard runtime composition

##### **What manual wiring does not do**

`Mongo.setClient(client)` configures `Mongo`. It does **not** automatically configure `Model`.

---

#### **3.4 Can `Mongo` work if only `Model` was configured?**

Yes, but only in one direction.

`Mongo` falls back to:

* `Model._client`
* `Model._dbName`

when its own shared defaults are absent.

That means code like this can work:

```js picker
Model.setClient(client);
Model._dbName = "app";

const users = Mongo.get("users");
```

##### **But the reverse is not true**

`Model` does **not** fall back to `Mongo._client` or `Mongo._dbName`.

So this is not enough for model queries:

```js picker
Mongo.setClient(client);
Mongo.setDbName("app");
```

if `Model` has not been configured too.

> **Tip**
>
> If your app uses both raw collection access and model-aware querying, prefer `MongoClient.connect()` as the single bootstrap path.

---

#### **3.5 Does raw `Mongo` access run validation, defaults, or model hooks?**

No.

That is one of the biggest practical differences between:

* `Mongo.get("users")`
* `Mongo.table("users")`

and:

* `User.create(...)`
* `user.save()`
* `User.query()`

##### **Raw `Mongo` path**

```js picker
await Mongo.get("users").insertOne(doc);
await Mongo.table("users").update({ active: false });
```

This path works directly on the raw driver layer.

##### **Model path**

```js picker
const user = new User(attributes);
await user.save();
```

This path runs model logic such as validation and defaults through `Validator.validate(...)` when a schema exists.

##### **Rule of thumb**

Use `Mongo` when you want raw driver behavior.

Use `Model` when you want model-level behavior.

---

#### **3.6 Does `Mongo.table("users")` return raw documents or model instances?**

Raw documents.

`Mongo.table(name)` becomes:

```js picker
new Mongo(name).table()
```

and `Collection.table()` returns:

```js picker
new QueryBuilder(collection)
```

That builder receives no `modelClass` and no cache engine on the raw `Mongo` path.

##### **Result**

```js picker
const row = await Mongo.table("users").where("active", true).first();
```

`row` is a plain document.

##### **Compare with model-aware querying**

```js picker
const user = await User.query().where("active", true).first();
```

That builder is created with the model class, so results are hydrated into `User` instances.

---

#### **3.7 Does `Mongo.table(...).cache(60)` actually cache the query?**

Not by default.

The builder has a `cache(seconds)` method, but caching only runs when both of these are true:

1. `_cacheTTL > 0`
2. `cacheEngine` exists

The raw `Mongo.table(...)` path creates:

```js picker
new QueryBuilder(collection)
```

so `cacheEngine` is `null`.

##### **Meaning**

This code sets a TTL:

```js picker
await Mongo.table("users").cache(60).get();
```

but it still performs the live query because no cache engine was injected.

##### **Use the model path when caching matters**

```js picker
await User.query().cache(60).get();
```

That path can receive a cache engine through `Model._cache` / subclass cache wiring.

---

#### **3.8 Does `Mongo` cache collection handles?**

No.

Each call such as:

```js picker
Mongo.get("users");
new Mongo("users");
Mongo.collection("users", { client, dbName });
```

resolves through:

```js picker
client.db(...).collection(...)
```

again.

##### **Why that matters**

This is fine for normal code, but in hot loops you should hoist the handle:

```js picker
const users = Mongo.get("users");

for (const id of ids) {
  await users.findOne({ _id: id });
}
```

instead of repeatedly resolving the same collection inside the loop.

##### **Contrast with `Model`**

`Model._collection()` caches the resolved collection handle per subclass and invalidates that cache with `Model._clientEpoch`.

So model-centric hot paths can benefit from collection-handle caching in a way raw `Mongo` calls do not.

---

#### **3.9 Does `Mongo.collection(name, options)` pass arbitrary options into collection construction?**

No, not from `mongo.js`.

This options object is a context-resolution object, not a generic collection-options bag.

##### **Consumed fields**

* `options.client`
* `options.dbName`

##### **Not consumed by `mongo.js`**

Fields like:

* `readPreference`
* `writeConcern`
* `session`
* `comment`

are not interpreted by `Mongo.collection(...)` itself.

##### **Correct mental model**

This:

```js picker
Mongo.collection("users", { client, dbName: "app" });
```

selects **which runtime context** to use.

It does not configure downstream CRUD operations. Operation-level options still belong on the actual collection or query method calls.

---

#### **3.10 What exact errors do I get if no client is configured?**

There are two important cases.

#### **A. Constructor / collection path**

These all fail through the constructor path:

* `new Mongo("users")`
* `Mongo.get("users")`
* `Mongo.collection("users")`
* `Mongo.table("users")`

Error:

```txt
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

#### **B. `Mongo.db(name)` path**

This one has a shorter message:

```txt
Mongo: Client not connected.
```

##### **Why this distinction matters**

If you are debugging a startup problem, the exact error text tells you which entrypoint failed.

---

#### **3.11 Does `Mongo.db(name)` use the shared default db name automatically?**

Not in the same way the constructor path does.

`Mongo.db(name)` resolves only the client and then calls:

```js picker
client.db(name)
```

It does **not** read `Mongo._dbName` or `Model._dbName` in `mongo.js`.

##### **What it is for**

Use it for explicit database access:

```js picker
const adminDb = Mongo.db("admin");
await adminDb.command({ ping: 1 });
```

##### **If `name` is omitted**

The final behavior depends on the client implementation. With RawMongo’s `MongoClient.db(dbName)`, an omitted or falsy db name falls back to the URL path or `"test"`.

But the public intent of `Mongo.db(name)` is still **explicit database selection**.

---

#### **3.12 What is the safest pattern for multi-tenant or multi-database code?**

Prefer per-call overrides.

##### **Recommended**

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "tenant_b"
});
```

##### **Builder variant**

```js picker
const results = await Mongo
  .collection("users", { client, dbName: "tenant_b" })
  .table()
  .where("active", true)
  .get();
```

##### **Usually avoid**

```js picker
Mongo.setDbName("tenant_b");
```

in request-scoped or tenant-scoped flows, because it mutates class-wide shared state for later calls.

> **Warning**
>
> `Mongo.setClient()` and `Mongo.setDbName()` are global to the class, not scoped to one request or one tenant.

---

#### **3.13 What happens if `dbName` is an empty string?**

It falls through the fallback chain.

The constructor uses `||`-style resolution, not strict `undefined` checks.

So this:

```js picker
Mongo.collection("users", { dbName: "" });
```

does not “force” an empty db name. It behaves like “no usable db name was provided,” and falls back to:

1. `Mongo._dbName`
2. `Model._dbName`
3. `"test"`

##### **Same rule for `client`**

Falsy client values do not count as an explicit usable client.

---

#### **3.14 Are all `QueryBuilder` helpers aggregation-aware when used through `Mongo.table()`?**

No.

This is an important current-implementation edge case.

##### **Aggregation-aware path**

Methods like `join(...)` and `inRandomOrder()` set `_isAggregation = true`.

Then `get()` builds an aggregation pipeline and runs:

```js picker
collection.aggregate(pipeline).toArray()
```

##### **But not every helper uses that path**

Some helpers still use direct `find()` or `countDocuments()` calls, including:

* `count()`
* `paginate()`
* `chunk()`
* `lazy()`

##### **Practical consequence**

These are not equivalent in the current implementation:

```js picker
await Mongo
  .table("orders")
  .join("users", "user_id", "=", "_id")
  .get();
```

```js picker
await Mongo
  .table("orders")
  .join("users", "user_id", "=", "_id")
  .paginate(20, 1);
```

The first uses aggregation. The second uses the direct `find()` path.

> **Warning**
>
> When using `join(...)` or `inRandomOrder()`, prefer `get()` or explicit raw `aggregate()` cursor flows if you need predictable aggregation behavior.

---

#### **3.15 Is `Mongo.table(...).first()` the leanest single-document read path?**

No.

It is convenient, but the leanest raw path is usually:

```js picker
await Mongo.get("users").findOne({ email: "a@example.com" });
```

##### **Why**

`QueryBuilder.first()` does:

1. `this.limit(1)`
2. `this.get()`
3. return first result or `null`

So it is builder-based and ultimately array-oriented.

##### **When to use `first()` anyway**

Use it when you are already composing a fluent builder query and value readability more than absolute minimal overhead.

---

#### **3.16 Are insert inputs ever mutated when I use raw `Mongo`?**

Yes, through the returned raw `Collection`.

`insertOne()` delegates to `insertMany([doc])`, and `insertMany()` assigns a new `_id` to input documents whose `_id` is `undefined` or `null`.

##### **Example**

```js picker
const doc = { email: "alice@example.com" };
await Mongo.get("users").insertOne(doc);

console.log(doc._id); // now populated
```

##### **Why this matters**

Do not treat the original input object as immutable after a raw insert through this collection layer.

---

#### **3.17 Should I use `Mongo` or `Model` for new application code?**

It depends on what you need.

| Need                                                   | Prefer             |
| ------------------------------------------------------ | ------------------ |
| Raw collection operations by collection name           | `Mongo`            |
| Model validation/defaults                              | `Model`            |
| Hydrated model instances                               | `Model`            |
| Model-aware cache participation                        | `Model`            |
| Simple scripts and admin utilities                     | `Mongo`            |
| Hot model-centric paths with cached collection handles | `Model`            |
| Explicit one-off access to a named collection          | `Mongo`            |
| Fluent raw querying without hydration                  | `Mongo.table(...)` |

##### **Simple rule**

If the collection name is the main fact, start with `Mongo`.

If the model class is the main fact, start with `Model`.

---

#### **3.18 Is it safe to use `Mongo._client` and `Mongo._dbName` directly?**

Treat them as internal implementation state, not as stable public API.

##### **Supported public configuration**

```js picker
Mongo.setClient(client);
Mongo.setDbName("app");
```

##### **Why not direct field mutation**

Direct mutation may work today, but the public interface is the setter pair. Documentation and application code should not depend on internal field access when a public method already exists.

---

#### **3.19 Does `Mongo` own connection lifecycle or cleanup?**

No.

`Mongo` does not connect, close, or dispose runtime resources. That responsibility belongs to `MongoClient`.

##### **Correct lifecycle**

```js picker
const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const users = Mongo.get("users");
  await users.findOne({});
} finally {
  await client.close();
}
```

##### **Incorrect expectation**

There is no `Mongo.close()` and no collection-lifecycle cleanup owned by this module.

---

#### **3.20 Can I use `Mongo` in browser-style environments?**

Not as the normal intended runtime.

`mongo.js` itself is small, but the surrounding RawMongo driver stack is server-side Node-oriented and depends on Node runtime features in adjacent modules such as events, crypto, sockets, and pooling.

##### **Practical guidance**

Treat `Mongo` as part of a **server-side Node runtime** unless you have built a separate compatible environment around the driver stack.

---

### **4. Decision Guide**

#### **4.1 Choose the right entrypoint**

| You want to…                               | Use this                                        | Why                                     |
| ------------------------------------------ | ----------------------------------------------- | --------------------------------------- |
| get a raw collection quickly               | `Mongo.get("users")`                            | shortest shared-state collection access |
| get a raw collection with explicit context | `Mongo.collection("users", { client, dbName })` | avoids global mutation                  |
| run a database command                     | `Mongo.db("admin")`                             | explicit db-level handle                |
| build fluent raw queries                   | `Mongo.table("users")`                          | raw `QueryBuilder` path                 |
| get hydrated model instances               | `User.query()`                                  | builder has model class                 |
| get the raw model collection               | `User.native()`                                 | model-centric raw escape hatch          |

#### **4.2 Prefer this in hot or sensitive code**

```js picker
const users = Mongo.get("users");
```

instead of resolving the same collection repeatedly.

#### **4.3 Prefer this in tenant-scoped code**

```js picker
Mongo.collection("users", { client, dbName: tenantDb });
```

instead of mutating shared class-wide defaults.

---

### **5. Exact Message Reference**

| Situation                                                           | Error text                                                         |
| ------------------------------------------------------------------- | ------------------------------------------------------------------ |
| constructor / `get()` / `collection()` / `table()` without a client | `Mongo: Client not connected. Call Mongo.setClient(client) first.` |
| `db()` without a client                                             | `Mongo: Client not connected.`                                     |
| model query path without a model client                             | `Database client not set. Call Model.setClient(client).`           |

---

### **6. Chapter Summary**

The most important FAQ answers are these:

* `Mongo` is a thin resolver, not a long-lived wrapper
* `new Mongo("users")` returns a raw `Collection`
* `Mongo.table("users")` returns a raw builder that yields plain documents by default
* `Mongo` can fall back to `Model` state, but `Model` does not fall back to `Mongo`
* per-call overrides are safer than shared setters in multi-database code
* raw `Mongo` access bypasses model validation, defaults, hydration, and cache integration
* not every builder helper is aggregation-aware once `join(...)` or `inRandomOrder()` is involved

That is the core operating model of the module.


