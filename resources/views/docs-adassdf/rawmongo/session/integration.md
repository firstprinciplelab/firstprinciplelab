---
title: Integration
description: CHAPTER 10 — Integration with ORM, QueryBuilder, Mongo Facade, and Framework Tooling
section: rawmongo-session
docPath: rawmongo/session
category: Integration
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter summary**

`ClientSession` is a driver-layer object, but most real RawMongo applications touch it through higher layers such as `Mongo`, `Model`, `QueryBuilder`, migrations, or a service provider. This chapter explains exactly how those layers connect to the session system, where session forwarding stays intact, and where it becomes unreliable or disappears entirely.

The core rule does not change:

> **A RawMongo driver session starts on `MongoClient`, not on `Model`, `Mongo`, `QueryBuilder`, `Schema`, or `Migrator`.**

What changes at higher levels is how much of that session survives the path you choose.

---

### **2. Integration map**

| Layer                  | Proven relationship to `ClientSession`                        | Recommended use with sessions                                             |
| ---------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `MongoClient`          | Owns `startSession()` and command execution                   | Start sessions here                                                       |
| `Mongo`                | Returns a raw driver `Collection`                             | Safe when you choose session-safe `Collection` methods                    |
| `Model`                | Resolves and caches a raw `Collection`; `native()` exposes it | Use `native()` for transaction-critical work                              |
| `QueryBuilder`         | Wraps a `Collection` and stores internal `_options`           | Fine for ordinary reads; not a stable session API                         |
| `Schema`               | Uses `Mongo.collection(...)` internally                       | Not designed as a session surface                                         |
| `Migrator`             | Uses `Mongo.table(...)` internally                            | Not session-oriented by default                                           |
| `MongoServiceProvider` | Binds client and helper classes into the app container        | Useful for obtaining the client, but it does not become a session manager |

---

### **3. `MongoClient` remains the source of truth**

#### **3.1 Auto-wiring after `connect()`**

In `mongo_client.js:76-87`, `MongoClient.connect()` does more than open the pool. It also:

* calls `Model.setClient(this)`,
* calls `Mongo.setClient(this)`,
* derives a default database name from the connection string,
* assigns that default DB to both `Model` and `Mongo`.

That means once the client is connected, the ORM and the `Mongo` facade resolve against the same underlying driver client and default database.

#### **3.2 Session creation still lives on the client**

Even after that auto-wiring, driver sessions still begin only here:

```js picker
const session = client.startSession();
```

That behavior is explicit in `mongo_client.js:106-113`.

#### **3.3 Package-root `session` is a different subsystem**

In `index.js:44-53`, RawMongo exports a package-root `session` plus `SessionManager`, `MemoryStore`, `NativeStore`, and `MongoStore`. That is the application/session-store subsystem, not `ClientSession`.

> **Warning**
> For MongoDB driver sessions and transactions, use `MongoClient.startSession()`.
> Do not import the package-root `session` export and expect it to behave like `ClientSession`.

---

### **4. `Mongo` facade integration**

#### **4.1 What `Mongo` actually returns**

`mongo.js:26-38` shows that `new Mongo(collectionName, options)` returns:

```js picker
client.db(dbName).collection(collectionName)
```

So `Mongo` is not a separate driver abstraction. It is a convenience factory for a raw driver `Collection`.

That means session behavior through `Mongo` is exactly the same as session behavior through `Collection`.

#### **4.2 What that means in practice**

These are equivalent in session terms:

```js picker
const usersA = client.db("app").collection("users");
const usersB = Mongo.collection("users", { dbName: "app", client });
```

If one path preserves `{ session }`, the other does too. If one path loses it, the other loses it too.

#### **4.3 Good `Mongo`-level session pattern**

```js picker
import { MongoClient, Mongo } from "./src/rawmongo/index.js";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const users = Mongo.collection("users");
const session = client.startSession();

try {
  const docs = await users.find({ active: true }, { session }).toArray();
  console.log(docs);
} finally {
  session.endSession();
  await client.close();
}
```

This works because `Mongo.collection(...)` returns a raw `Collection`, and `Collection.find(filter, options)` builds a cursor with the passed options.

#### **4.4 Better `Mongo`-level write pattern for transactions**

Because `Mongo.collection(...)` returns a `Collection`, the safest transaction-critical write pattern is still the low-level command path:

```js picker
const users = Mongo.collection("users");
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await users.execute(
      {
        insert: "users",
        documents: [{ email: "ada@example.com", active: true }],
        ordered: true
      },
      { session }
    );
  });
} finally {
  session.endSession();
  await client.close();
}
```

> **Tip**
> `Mongo` is a good facade when you want shell-like collection access without giving up the ability to drop to raw `Collection.execute(...)`.

---

### **5. `Model` integration**

#### **5.1 How `Model` reaches the driver**

`model.js:184-185` shows:

```js picker
static query() {
    return new QueryBuilder(this._collection(), this, this._cacheEngine());
}
```

and `model.js:160-161` shows:

```js picker
static native() {
    return this._collection();
}
```

The important point is that `Model` ultimately resolves to a raw driver `Collection`. The ORM does not have its own driver-session type.

#### **5.2 The key escape hatch: `Model.native()`**

`Model.native()` is the cleanest high-level bridge back to the driver. It gives you the raw `Collection` handle that the model class already uses.

That makes it the preferred way to combine model-centric code with driver sessions.

#### **5.3 Why `Model.create()` / `save()` / `delete()` are not the safest transaction paths**

`model.js:233-280` shows the flow:

* `Model.create(attributes, options)` creates an instance and calls `instance.save(options)`.
* `save(options)` calls either:

  * `col.updateOne({ _id }, { $set: set }, options)`, or
  * `col.insertOne(doc, options)`.
* `delete(options)` calls `col.deleteOne({ _id: id }, options)`.

Those are convenient APIs, but in this codebase they route through `Collection.updateOne`, `insertOne`, and `deleteOne`, which are not the strongest session-preserving paths for transaction-critical work.

> **Warning**
> Passing `{ session }` into `Model.create()`, `model.save()`, or `model.delete()` does not upgrade those methods into the safest transaction path available in RawMongo.

#### **5.4 Recommended model-aware transaction pattern**

Use the model class for structure and hydration, but use the raw native collection for the actual session-bound command dispatch.

```js picker
import { MongoClient, Model } from "./src/rawmongo/index.js";

class User extends Model {}

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const session = client.startSession();

try {
  const users = User.native();

  const user = await session.withTransaction(async (session) => {
    await users.execute(
      {
        insert: users.collectionName,
        documents: [{ email: "ada@example.com", active: true }],
        ordered: true
      },
      { session }
    );

    const raw = await users.findOne({ email: "ada@example.com" }, { session });
    return raw ? new User(raw) : null;
  });

  console.log(user ? user.toJSON() : null);
} finally {
  session.endSession();
  await client.close();
}
```

#### **5.5 When `Model` still fits well**

`Model` remains a good fit for:

* validation and defaults,
* instance methods and accessors,
* response shaping through `toJSON()`,
* ordinary non-transactional CRUD,
* converting raw documents back into model instances after a driver-level transaction.

That split is often the most maintainable approach in this codebase:

> **Use `Model` for domain behavior. Use `native()` for session-critical transport behavior.**

---

### **6. `QueryBuilder` integration**

#### **6.1 What `QueryBuilder` stores**

In `builder.js:18-28`, the builder stores:

* `this.collection`
* `this.modelClass`
* `this._filter`
* `this._options`
* `this._pipeline`
* `this._isAggregation`

That means the builder is collection-backed, not client-backed.

#### **6.2 There is no public `.session()` builder API**

The visible `QueryBuilder` source exposes modifiers like:

* `project`
* `hint`
* `collation`
* `comment`
* `maxTimeMS`
* `readConcern`

but no public `session(...)` method appears in `builder.js`.

That matters because session support through the builder is not part of its documented stable surface.

#### **6.3 Non-aggregation reads preserve internal `_options`**

In `builder.js:85-98`, ordinary `get()` eventually does:

```js picker
return await this.collection.find(this._filter, this._options).toArray();
```

and in `builder.js:491-515`, `chunk()` and `lazy()` do the same with `this.collection.find(this._filter, this._options)`.

So the builder’s normal read path does carry `_options` forward to `Collection.find(...)`.

##### **Practical implication**

A custom internal extension could theoretically thread a session into `_options`, and the non-aggregation cursor-based builder read path would carry it. But that is **not** a public API that RawMongo documents or guarantees.

> **Warning**
> Reaching into `builder._options.session` is an internal hack, not a stable contract.

#### **6.4 Aggregation reads do not forward `_options` in `get()`**

This is the single most important builder/session detail.

In `builder.js:88-95`, the aggregation branch of `get()` does:

```js picker
return await this.collection.aggregate(pipeline).toArray();
```

Notice that it does **not** pass `this._options` into `aggregate(...)`.

That means even if an internal extension placed a session into `_options`, the builder’s aggregation `get()` path would still drop it.

#### **6.5 Builder write methods are not session-oriented**

In `builder.js:437-447`, the builder’s write helpers are:

```js picker
insert(data)   -> collection.insertOne / insertMany
update(data)   -> collection.updateMany
delete()       -> collection.deleteMany
```

No execution options are accepted there.

Similarly:

* `increment()` and `decrement()` call `collection.updateMany(...)`,
* `count()` calls `collection.countDocuments(this._filter)` in `builder.js:163-165`,
* `findOneAndUpdate()` / `findOneAndDelete()` pass through to collection helpers rather than to a dedicated builder-session API.

#### **6.6 QueryBuilder guidance table**

| QueryBuilder usage                     | Session guidance                                    |
| -------------------------------------- | --------------------------------------------------- |
| `get()` on ordinary find-style queries | fine for normal reads; not a documented session API |
| `lazy()` / `chunk()`                   | same as above                                       |
| `get()` on aggregation queries         | options are not forwarded in the shown path         |
| `insert()` / `update()` / `delete()`   | not suitable for transaction-critical session work  |
| `count()`                              | not suitable when session preservation matters      |
| `findOneAndUpdate()` passthrough       | inherits collection-level session limitations       |

#### **6.7 Recommended role for QueryBuilder**

Use `QueryBuilder` for:

* expressive non-transactional reads,
* cached reads,
* model hydration on query results,
* chunking / lazy iteration outside transaction-critical flows.

Do not treat it as the primary abstraction for driver transactions.

---

### **7. `Schema`, `Migrator`, and service-provider integration**

#### **7.1 `Schema`**

`schema.js:21-30` and `35-39` show that `Schema.create(...)` and `Schema.table(...)` build a blueprint and execute it. Then `Blueprint.build()` in `schema.js:88-99` resolves a collection via:

```js picker
const col = Mongo.collection(this.collectionName);
await col.createIndex(idx.key, idx.options);
```

This API is tooling-oriented. It does not expose a driver-session parameter.

##### **Guidance**

Use `Schema` for deployment and index-management workflows, not as a driver-session facade.

---

#### **7.2 `Migrator`**

`migrator.js:15-60` shows that the built-in migration flow:

* reads applied migrations with `Mongo.table('migrations').pluck('migration')`,
* runs `instance.up()`,
* records the migration with `Mongo.table('migrations').insert(...)`.

Nothing in that flow creates or forwards a `ClientSession`.

##### **Guidance**

Treat the built-in migration bookkeeping path as non-session-oriented by default.

---

#### **7.3 `MongoServiceProvider`**

In `MongoServiceProvider.js:449-509`, the provider registers container bindings for:

* `mongo`
* `mongoClient`
* `db`
* `MongoClient`
* `Model`
* `QueryBuilder`
* `Collection`
* `Admin`
* `Validator`
* `Schema`
* `Migrator`
* `Mongo`

In `MongoServiceProvider.js:546-552`, teardown closes the manager.

##### **What that means**

The provider is an application integration layer for obtaining the client and RawMongo primitives. It is not, by itself, a driver-session lifecycle manager.

##### **Practical rule**

If you are using the provider, resolve the connected client from the container, then start sessions on that client:

```js picker
const client = app.resolve("mongoClient");
const session = client.startSession();
```

Session ownership still belongs to your request/job/service code.

---

### **8. High-level patterns to use and avoid**

#### **Recommended patterns**

| Goal                                               | Recommended path                                   |
| -------------------------------------------------- | -------------------------------------------------- |
| transaction-critical write from model-centric code | `Model.native().execute(command, { session })`     |
| session-bound read through facade                  | `Mongo.collection(name).find(filter, { session })` |
| session-bound admin / db command                   | `client.db(...).command(cmd, { session })`         |
| domain rehydration after raw transaction work      | `new User(rawDoc)`                                 |

#### **Patterns to avoid when session correctness matters**

| Pattern                                                             | Why to avoid it                                                            |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `User.create(attrs, { session })`                                   | delegates to `insertOne` / `updateOne` path                                |
| `user.save({ session })`                                            | same issue                                                                 |
| `user.delete({ session })`                                          | delegates to `deleteOne`                                                   |
| `Mongo.table("users").insert(...)`                                  | builder write path exposes no session options                              |
| `Mongo.table("users").update(...)`                                  | builder write path exposes no session options                              |
| `Mongo.table("users").delete()`                                     | builder write path exposes no session options                              |
| `Mongo.table("users").count()`                                      | builder count path delegates to `countDocuments()` without session options |
| `Schema.create(...)` / `Schema.table(...)` as a transaction wrapper | tooling API, not a session API                                             |
| relying on provider teardown to close your sessions                 | provider closes the manager; session lifecycle is still caller-owned       |

---

### **9. A safe application-layer pattern**

This is the cleanest way to combine RawMongo’s higher layers with driver sessions:

1. Resolve or inject the connected `MongoClient`.
2. Start the session on that client.
3. Use `Model.native()` or `Mongo.collection()` for the operations that must preserve the session.
4. Rehydrate models afterward if needed.
5. End the session explicitly.

#### **Example**

```js picker
import { MongoClient, Model } from "./src/rawmongo/index.js";

class Order extends Model {}

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const session = client.startSession();

try {
  const orders = Order.native();

  const created = await session.withTransaction(async (session) => {
    await orders.execute(
      {
        insert: orders.collectionName,
        documents: [{ number: "A-1001", status: "open" }],
        ordered: true
      },
      { session }
    );

    const raw = await orders.findOne({ number: "A-1001" }, { session });
    return raw ? new Order(raw) : null;
  });

  console.log(created ? created.toJSON() : null);
} finally {
  session.endSession();
  await client.close();
}
```

This pattern respects the real structure of the codebase:

* `MongoClient` owns the session,
* `Model` provides the collection escape hatch,
* raw `Collection` methods handle the session-bound transport path,
* model hydration remains available after the command work completes.

---

### **10. Final guidance**

The simplest way to reason about `ClientSession` above the driver layer is this:

> **Higher layers in RawMongo are excellent for ergonomics, but they do not replace the driver as the authority for session semantics.**

Use each layer for what the code proves it does best:

* `MongoClient` — session creation and command execution
* `Mongo` — shell-like access to raw collections
* `Model` — domain behavior plus `native()` escape hatch
* `QueryBuilder` — expressive non-transactional reads
* `Schema` / `Migrator` — tooling workflows
* `MongoServiceProvider` — app/container integration

When a workflow must be **session-correct**, start on the client and stay on a session-preserving driver path for the actual command dispatch.

