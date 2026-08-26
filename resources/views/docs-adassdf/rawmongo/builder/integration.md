---
title: Integration 
description: CHAPTER 6 — Integration Points, Global Wiring, Escape Hatches, and Extension Boundaries
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/introduction
category: Integration Points
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


### **1. Purpose of This Chapter**

The previous chapters documented what `QueryBuilder` can do once you already have one. This chapter documents the more important operational question:

**Where does a `QueryBuilder` actually come from inside RawMongo, and what context does it inherit when it is created?**

That question matters because `QueryBuilder` itself does **not** resolve a client, a database name, or a collection name. Its constructor only accepts an already-resolved `collection`, an optional `modelClass`, and an optional `cache` adapter, then initializes its own mutable state (`_filter`, `_options`, `_pipeline`, `_isAggregation`, `_cacheTTL`). In other words, the surrounding RawMongo modules determine whether a builder is plain-document oriented, model-hydrating, cache-aware, shell-like, or provider-wired.
*Source references: `builder.js` 12–29.*

---

### **2. The Real Integration Map**

#### **2.1 Builder entry surfaces**

| Entry surface                                          | Actual construction path                                          | What the builder receives                          | Typical result style                |
| ------------------------------------------------------ | ----------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------- |
| `collection.table()`                                   | `new QueryBuilder(this)`                                          | raw `Collection` only                              | plain documents                     |
| `collection.query()`                                   | `this.table()`                                                    | raw `Collection` only                              | plain documents                     |
| `Model.query()`                                        | `new QueryBuilder(this._collection(), this, this._cacheEngine())` | `Collection` + model class + optional cache engine | hydrated model instances on `get()` |
| `Model.where()` / `select()` / `orderBy()` / `first()` | each calls `this.query()` first                                   | fresh builder per call                             | hydrated model path                 |
| `Mongo.table(name)`                                    | `new Mongo(name).table()`                                         | raw `Collection` only                              | plain documents                     |

This is the key integration truth for the entire module: **`QueryBuilder` is not self-configuring. It is dependency-injected by adjacent RawMongo layers.**

> **Tip**
> When you want hydration and model-level cache inheritance, start from `Model.query()`.
> When you want the lightest path and plain documents, start from `collection.table()` or `Mongo.table(name)`.

*Source references: `collection.js` 555–560; `model.js` 184–202; `mongo.js` 83–90.*

---

#### **2.2 Why origin matters**

| Origin               | `modelClass` present? | `cacheEngine` present? |                   Hydration fast path available? | Usual use case              |
| -------------------- | --------------------: | ---------------------: | -----------------------------------------------: | --------------------------- |
| `collection.table()` |                    No |                     No |                                               No | raw collection-fluent reads |
| `Mongo.table(name)`  |                    No |                     No |                                               No | shell-like / tooling usage  |
| `Model.query()`      |                   Yes |     Yes, if configured | Yes, because `get()` checks for `_hydrateMany()` | application ORM reads       |

A builder created from `Model.query()` is not just “the same builder with nicer syntax.” It is created with materially different dependencies.

*Source references: `builder.js` 18–29, 85–118; `model.js` 110–112, 184–202, 504–513.*

---

### **3. Entry Paths in Detail**

### **3.1 `Collection.table()` and `Collection.query()`**

The collection-facing integration is deliberately minimal:

```js picker
table() {
    return new QueryBuilder(this);
}

query() {
    return this.table();
}
```

That means a collection-created builder has:

* a real driver-facing `Collection`
* no model hydrator
* no cache adapter unless you manually construct a builder yourself

This is the cleanest fluent path when you want query-builder ergonomics without adopting model semantics.

##### **Example**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const rows = await client
  .db()
  .collection('users')
  .table()
  .where('active', true)
  .latest()
  .limit(10)
  .get();

console.log(rows); // plain documents
await client.close();
```

*Source references: `collection.js` 555–560.*

---

### **3.2 `Model.query()` and model convenience wrappers**

`Model.query()` is the high-level entry point:

```js picker
static query() {
    return new QueryBuilder(this._collection(), this, this._cacheEngine());
}
```

That one line is the bridge between the ORM layer and the builder layer.

It gives the builder three important things:

1. the subclass-specific collection handle from `this._collection()`
2. the model class itself, so `get()` can hydrate
3. the current cache engine from `this._cacheEngine()`

RawMongo also defines convenience wrappers such as `Model.where()`, `Model.select()`, `Model.orderBy()`, and `Model.first()`. Each one calls `this.query()` first, which means each call starts from a **fresh builder instance** rather than reusing shared mutable builder state.

##### **Example**

```js picker
import { MongoClient, Model } from '#rawmongo';

await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

class User extends Model {}

const admins = User.where('role', 'admin');
const actives = User.where('active', true);

console.log(admins === actives); // false
```

That “fresh builder per convenience call” design is especially valuable because `QueryBuilder` itself is intentionally mutable.

> **Note**
> `Model.query()` works even when the model is otherwise schemaless. In `Model`, both `schema` and `defaults` return `null` by default, so builder usage does not depend on validation rules existing.

*Source references: `model.js` 91–103, 110–162, 184–202.*

---

### **3.3 `Mongo.table(name)` and the shell-like path**

`Mongo.table(name)` is a different style of integration:

```js picker
static table(name) {
    return new Mongo(name).table();
}
```

The important detail is that `new Mongo(name)` does **not** return a `Mongo` instance in the usual class-wrapper sense. Its constructor returns a raw driver `Collection` directly:

```js picker
return client.db(dbName).collection(collectionName);
```

So the real flow is:

```text
Mongo.table('users')
  -> new Mongo('users')
  -> raw Collection
  -> Collection.table()
  -> new QueryBuilder(collection)
```

That makes `Mongo.table(name)` a fluent, mongosh-like builder entry point over plain collections, not a model-aware path.

##### **Example**

```js picker
import { MongoClient, Mongo } from '#rawmongo';

await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const rows = await Mongo
  .table('users')
  .where('active', true)
  .pluck('email');

console.log(rows);
```

> **Warning**
> `new Mongo('users')` returns a `Collection`, not a long-lived `Mongo` wrapper object. Treat that behavior as intentional and documentable, because the constructor code makes it explicit.

*Source references: `mongo.js` 21–39, 57–90.*

---

### **4. Global Wiring and Boot Order**

`QueryBuilder` does not know how to connect to MongoDB. It depends on other modules to make the runtime usable first.

The most important integration point is `MongoClient.connect()`.

#### **4.1 What `MongoClient.connect()` wires automatically**

After creating and connecting the pool, `MongoClient.connect()` does this:

```js picker
Model.setClient(this);
Mongo.setClient(this);

const defaultDb = parsed.pathname.length > 1 ? parsed.pathname.substring(1) : 'test';

Model._dbName = defaultDb;
Mongo.setDbName(defaultDb);
```

That means a successful driver connection becomes the shared source of truth for both:

* the ORM path (`Model.query()`)
* the shell-like path (`Mongo.table()`)

##### **Flow**

```text
MongoClient.connect(url)
        │
        ├─ pool.connect()
        ├─ Model.setClient(client)
        ├─ Mongo.setClient(client)
        ├─ Model._dbName = dbFromUriOrTest
        └─ Mongo.setDbName(dbFromUriOrTest)
                    │
                    ├─ User.query() can resolve Collection
                    ├─ Mongo.table('users') can resolve Collection
                    └─ collection.table() works from any collection handle
```

##### **Practical consequence**

Once you have called:

```js picker
await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
```

you can immediately use all of these without passing a client into the builder manually:

```js picker
await User.query().get();
await Mongo.table('users').get();
await client.db().collection('users').table().get();
```

*Source references: `mongo_client.js` 36–89.*

---

#### **4.2 What happens when boot order is wrong**

Two exact error paths matter here:

| Path used too early                                          | Error                                                              |
| ------------------------------------------------------------ | ------------------------------------------------------------------ |
| `Model.query()` before a client is wired                     | `Database client not set. Call Model.setClient(client).`           |
| `Mongo.table()` / `new Mongo(name)` before a client is wired | `Mongo: Client not connected. Call Mongo.setClient(client) first.` |

These messages come from the model and mongo layers, not from `QueryBuilder` itself.

> **Warning**
> If you skip `MongoClient.connect()` and also do not call `Model.setClient(...)` / `Mongo.setClient(...)` manually, the builder layer has no client resolution path.

*Source references: `model.js` 114–117; `mongo.js` 26–31, 77–80.*

---

### **5. Model-Side Shared State, Caching, and Hot Paths**

The model layer contributes more runtime behavior to `QueryBuilder` than any other adjacent module.

#### **5.1 Cache inheritance**

`Model._cacheEngine()` returns:

```js picker
this._cache || Model._cache
```

That means model-created builders inherit either:

* a subclass-specific cache set on that model, or
* the global model cache

Because `Model.query()` passes `this._cacheEngine()` into the builder constructor, cache-aware builder reads only happen naturally on the model path unless you manually inject a cache adapter yourself.

#### **5.2 Collection-handle caching**

`Model._collection()` caches the resolved collection handle per subclass using:

* `Model._clientEpoch`
* `client`
* `dbName`
* `colName`

If the cached entry still matches, it returns the cached collection. Otherwise it resolves a fresh one with:

```js picker
client.db(dbName).collection(colName)
```

This is a hot-path optimization for repeated builder creation from the same model subclass.

#### **5.3 Cache invalidation on client changes**

`Model.setClient(client)` increments `Model._clientEpoch`. That invalidates future `_collection()` cache reuse across subclasses without needing to scan every model class.

#### **5.4 Raw collection escape hatch**

`Model.native()` returns `this._collection()` directly.

That is the most direct model-to-driver escape hatch in the codebase. It is useful when you want to start from a model-defined collection name and client/db context, but then drop below `QueryBuilder`.

##### **Example**

```js picker
import { MongoClient, Model } from '#rawmongo';

await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

class User extends Model {}

const collection = User.native();
const raw = await collection.find({ active: true }).toArray();

console.log(raw);
```

> **Tip**
> `Model.native()` is often a better escape hatch than reconstructing a collection name manually, because it reuses the same client and database resolution path as `Model.query()`.

> **Note**
> Existing builders keep their own `collection` reference from construction time. So `Model.clearCaches()` affects future collection resolution, not the already-stored `collection` property on a builder you already created.

*Source references: `model.js` 51–59, 110–162, 168–186.*

---

#### **5.5 Hydration fast path**

`QueryBuilder.get()` checks whether the injected model class has `_hydrateMany()` and uses it when available. `Model` does implement `_hydrateMany(docs)`, which builds a pre-sized array and hydrates each document into `new this(docs[i])`.

That means the model path is not just “hydrated eventually.” The builder explicitly looks for a model-level bulk hydration helper.

*Source references: `builder.js` 85–118; `model.js` 504–513.*

---

### **6. Mongo-Side Escape Hatches and Tooling Usage**

`Mongo` and `QueryBuilder` integrate in two different ways: user-facing shell-style access and internal package tooling.

#### **6.1 Shell-style access**

`Mongo.collection(name)` and `Mongo.get(name)` return raw collections.
`Mongo.db(name)` returns a `Db`.
`Mongo.table(name)` is the fluent-builder shortcut.

That gives RawMongo a ladder of abstraction:

| Need                           | Best surface                                  |
| ------------------------------ | --------------------------------------------- |
| exact native collection API    | `Mongo.collection(name)` or `new Mongo(name)` |
| exact database API             | `Mongo.db(name)`                              |
| fluent builder over plain docs | `Mongo.table(name)`                           |
| model-aware fluent builder     | `Model.query()`                               |

*Source references: `mongo.js` 21–90.*

---

#### **6.2 Tooling already uses `QueryBuilder` indirectly**

RawMongo’s `Migrator` already uses the builder through `Mongo.table('migrations')`:

* it calls `.pluck('migration')` to discover previously-run migration files
* it calls `.insert(...)` to record completed migrations

So `QueryBuilder` is not only an application-layer convenience. RawMongo’s own operational tooling consumes it too.

##### **Example from package-level behavior**

```js picker
const ran = await Mongo.table('migrations').pluck('migration');

await Mongo.table('migrations').insert({
  migration: file,
  batch: 1,
  ran_at: new Date()
});
```

This is a useful clue about intended scope: the builder is light enough to show up in runtime tooling, not just end-user model code.

*Source references: `migrator.js` 15–57.*

---

### **7. RawNode Service-Provider Integration**

`QueryBuilder` also participates in the RawNode service-container lifecycle through `MongoServiceProvider`.

#### **7.1 What gets registered**

During `register()`, the provider binds the class itself:

```js picker
this.app.singleton('QueryBuilder', () => QueryBuilder);
```

That means container resolution gives you the **class**, not a ready-to-run builder instance.

##### **Practical meaning**

```js picker
const QueryBuilder = app.resolve('QueryBuilder'); // class/type
```

You still need a collection to construct an instance manually. For day-to-day usage, `User.query()` and `collection.table()` remain the preferred entry points.

#### **7.2 Cache wiring happens at boot time**

During `boot()`, the provider checks whether a `cache` binding exists and, if it does, resolves it and calls:

```js picker
Model.setCache(cache);
```

That is the package-level bridge between RawNode container cache infrastructure and model-originated `QueryBuilder` instances.

#### **7.3 Eager vs lazy connection affects builder readiness**

If `settings.eagerConnect` is false, the provider logs that Mongo will connect lazily and returns early from `boot()`. In that mode, builder usage still depends on a later `mongo.ready()` or `mongo.connect()` call eventually causing `MongoClient.connect()` to run and wire `Model` / `Mongo`.

> **Warning**
> Provider registration alone does not make `User.query()` usable. The client still has to be connected at some point so `Model.setClient(...)` and `Mongo.setClient(...)` happen.

#### **7.4 Teardown**

During `teardown()`, the provider resolves `mongo` and calls `manager.close()`. That matters operationally because any builder work should be complete before application shutdown closes the shared client.

*Source references: `MongoServiceProvider.js` 485–555.*

---

### **8. Practical Integration Patterns**

### **8.1 One connection, three builder styles**

```js picker
import { MongoClient, Model, Mongo } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

class User extends Model {}

const hydrated = await User.query().where('active', true).get();
const plain = await client.db().collection('users').table().where('active', true).get();
const shellStyle = await Mongo.table('users').where('active', true).get();

console.log(hydrated[0] instanceof User); // true
console.log(Array.isArray(plain));        // true
console.log(Array.isArray(shellStyle));   // true

await client.close();
```

Use this pattern when you want one connected runtime and different abstraction levels in different parts of the same app.

---

### **8.2 Fresh builder boundaries from model wrappers**

```js picker
class User extends Model {}

const q1 = User.where('role', 'admin');
const q2 = User.where('active', true);

// Each wrapper starts from this.query(), so they are separate builders.
console.log(q1 === q2); // false
```

Use this when you want to avoid accidental reuse of a previously mutated builder.

---

### **8.3 Prefer `Model.native()` for raw escape hatches**

```js picker
class User extends Model {}

const collection = User.native();

const count = await collection.countDocuments({ active: true });
const rows = await collection.find({ active: true }).toArray();
```

Use this when the model defines the right collection context, but you need raw collection APIs or cursor behavior.

---

### **8.4 Provider-wired cache on model queries**

```js picker
// App boot has already registered MongoServiceProvider
await app.resolve('mongo').ready();

// If the app container exposes a 'cache' binding,
// provider boot wires it through Model.setCache(cache).
const users = await User.query().cache(60).get();
```

This pattern only helps model-originated builders, because the provider wires cache into `Model`, not into every raw collection builder automatically.

---

### **8.5 Shell-style builder in operational scripts**

```js picker
import { MongoClient, Mongo } from '#rawmongo';

await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const pending = await Mongo.table('jobs')
  .where('status', 'pending')
  .orderBy('_id', 'asc')
  .limit(100)
  .get();

console.log(pending);
```

This is a good fit for scripts, maintenance commands, and migration-like tasks where model hydration would add cost but little value.

---

### **9. Public API vs Internal Extension Boundaries**

#### **9.1 Public integration points**

| Surface                                  | Status                                    | Why it matters                               |
| ---------------------------------------- | ----------------------------------------- | -------------------------------------------- |
| `QueryBuilder` export                    | ✅ Public                                  | the builder class itself                     |
| `Collection.table()` / `query()`         | ✅ Public                                  | raw collection-to-builder entry              |
| `Model.query()` and convenience wrappers | ✅ Public                                  | model-aware builder entry                    |
| `Model.native()`                         | ✅ Public                                  | raw collection escape hatch                  |
| `Mongo.table()`                          | ✅ Public                                  | shell-like builder entry                     |
| `MongoClient.connect()` auto-wiring      | ✅ Publicly observable behavior            | makes model/mongo paths usable after connect |
| provider binding `'QueryBuilder'`        | ✅ Public within RawNode container context | exposes the class/type                       |

#### **9.2 Important internal machinery**

| Internal detail                             | Why it explains real behavior                  |
| ------------------------------------------- | ---------------------------------------------- |
| `Model._clientEpoch`                        | invalidates cached collection handles          |
| `Model._collection()` cache tuple           | explains hot-path reuse                        |
| `Model._cacheEngine()`                      | explains cache inheritance precedence          |
| `Model._dbName` direct write during connect | explains default-db propagation                |
| `QueryBuilder.cacheEngine` / `_cacheTTL`    | explain why only some builders are cache-aware |
| `QueryBuilder._generateCacheKey()`          | explains deterministic cache identity          |
| `Mongo` constructor returning `Collection`  | explains shell-style shortcuts                 |

#### **9.3 Not part of the stable extension API**

Do **not** treat these as stable extension points unless you control the codebase closely:

* writing directly to builder underscore fields
* depending on the exact SHA-1 cache-key signature format
* depending on `Model._dbName` as a user-facing configuration API
* assuming provider boot order without actually waiting for readiness
* relying on `Mongo` constructor return behavior for metaprogramming tricks beyond the documented shell-style usage

> **Note**
> Some of these internals are deliberately visible because adjacent RawMongo modules use them. That does not automatically make them stable public customization hooks.

---

### **10. Chapter Summary**

This chapter documented the real operational shape of `QueryBuilder`.

The most important takeaways are:

* `QueryBuilder` is created by adjacent modules; it does not bootstrap itself.
* `Collection.table()` gives you a plain builder over a raw collection.
* `Model.query()` gives you a builder with hydration and cache inheritance.
* `Mongo.table(name)` gives you a shell-like builder over plain documents because `new Mongo(name)` returns a raw `Collection`.
* `MongoClient.connect()` is the main global wiring point for `Model` and `Mongo`.
* `MongoServiceProvider` integrates the builder into the RawNode container and can wire model cache support during boot.
* the safest escape hatches are `Model.native()` and raw collection access, not direct mutation of builder internals.

That closes the integration story for this module: `QueryBuilder` is small by design, and RawMongo’s surrounding layers are what make it feel high-level or low-level in practice.