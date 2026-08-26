---
title: Configuration
description: CHAPTER 5 — Configuration, Defaults, Precedence, and Integration Contracts
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Configuration
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

`Mongo` has a very small configuration surface. That is intentional. This module does not manage pooling, auth, TLS, sessions, or model validation. It only resolves two pieces of runtime context — a `client` and a `dbName` — and then hands back a raw `Collection`, raw `Db`, or raw `QueryBuilder` entrypoint depending on which API you call. The important part of configuration is therefore **where those two values come from**, **which call path consumes them**, and **which adjacent module is actually responsible for the rest of the runtime**.【mongo.js†L17-L19】【mongo.js†L26-L39】【mongo.js†L45-L50】【mongo.js†L77-L90】

> **✅ Confirmed**
>
> `Mongo` itself stores only two shared defaults:
>
> * `Mongo._client`
> * `Mongo._dbName`【mongo.js†L17-L19】

---

### **2. What Is Actually Configurable**

The module accepts only a narrow set of configuration inputs.

#### **2.1 Configuration Surface Table**

| Surface          | Where it is set                                                | Default             | Used by                                                 | Notes                                   |
| ---------------- | -------------------------------------------------------------- | ------------------- | ------------------------------------------------------- | --------------------------------------- |
| `Mongo._client`  | `Mongo.setClient(client)`                                      | `null`              | constructor, `collection()`, `get()`, `db()`, `table()` | Shared class-wide default               |
| `Mongo._dbName`  | `Mongo.setDbName(name)`                                        | `null`              | constructor, `collection()`, `get()`, `table()`         | Shared class-wide default               |
| `options.client` | `new Mongo(name, options)` / `Mongo.collection(name, options)` | none                | constructor path only                                   | Per-call override                       |
| `options.dbName` | `new Mongo(name, options)` / `Mongo.collection(name, options)` | none                | constructor path only                                   | Per-call override                       |
| explicit `name`  | `Mongo.db(name)`                                               | none inside `Mongo` | `db()` path only                                        | Delegated directly to `client.db(name)` |

Everything else belongs to other layers. `Mongo` does not accept pool settings, auth configuration, read preference, write concern, validation rules, cache engines, or environment-derived options. Those concerns live in `MongoClient`, `Db`, `Collection`, `QueryBuilder`, or `Model`, not in `mongo.js`.【mongo.js†L26-L39】【mongo.js†L45-L50】【mongo_client.js†L36-L68】【builder.js†L18-L29】【model.js†L57-L58】

#### **2.2 What the constructor options object really means**

The constructor comment says `options` is `{ dbName, client }`, and that is exactly how the code behaves. The module reads only `options.client` and `options.dbName`, then calls `client.db(dbName).collection(collectionName)`. No other option fields are consumed or forwarded from `mongo.js` itself.【mongo.js†L21-L24】【mongo.js†L26-L39】

> **Warning**
>
> In this module, `options` is a **context-resolution object**, not a generic operation-options bag. Passing unrelated fields such as `readPreference`, `writeConcern`, or `session` into `new Mongo(name, options)` does not make `mongo.js` apply them.【mongo.js†L26-L39】

---

### **3. Shared State: `setClient()` and `setDbName()`**

#### **3.1 `Mongo.setClient(client)`**

`setClient(client)` stores the provided object on `Mongo._client` and returns `undefined`. It does not connect the client, validate its shape, close any previous client, or synchronize with `Model`. The only thing it does is mutate class-wide state for later resolution. A later `new Mongo("users")` will then try `options.client`, then `Mongo._client`, then `Model._client`.【mongo.js†L28-L31】【mongo.js†L45-L47】

```js picker
Mongo.setClient(client);

const users = Mongo.get("users");
```

#### **3.2 `Mongo.setDbName(name)`**

`setDbName(name)` stores the provided value on `Mongo._dbName` and returns `undefined`. It does not verify that the database exists. It only changes the class-wide fallback used by the constructor path. A later `new Mongo("users")` will then resolve `options.dbName`, then `Mongo._dbName`, then `Model._dbName`, then `"test"`.【mongo.js†L34-L35】【mongo.js†L49-L50】

```js picker
Mongo.setDbName("app");

const users = Mongo.get("users");
```

#### **3.3 These values are process-wide for the class**

Because both are static fields, they are shared across future calls through the `Mongo` class. That is convenient in normal app bootstrap and risky in tests, multi-tenant code, or any path that needs call-local isolation. The code provides no scoping or rollback helper for these shared defaults. If you need isolation, prefer per-call overrides instead of mutating the class. 【mongo.js†L17-L19】【mongo.js†L45-L50】

---

### **4. Per-Call Overrides and Precedence**

#### **4.1 Constructor precedence**

The constructor resolves its inputs in a strict order.

##### **Client precedence**

```txt
options.client
→ Mongo._client
→ Model._client
```

##### **Database precedence**

```txt
options.dbName
→ Mongo._dbName
→ Model._dbName
→ "test"
```

If no client resolves, the constructor throws:

```txt
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

That is the entire precedence contract for `new Mongo(name, options)` and, by alias, `Mongo.collection(name, options)`.【mongo.js†L26-L35】【mongo.js†L61-L63】

#### **4.2 Best override entrypoint**

When you need a one-off client or database selection, the best entrypoint is:

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "tenant_a"
});
```

That pattern keeps the override local to one call site and avoids mutating shared class state. `Mongo.get(name)` and `Mongo.table(name)` do not accept an options object, so they are not the right entrypoints for per-call overrides. 【mongo.js†L61-L70】【mongo.js†L87-L90】

#### **4.3 Raw-builder override pattern**

`Mongo.table(name)` has no options parameter, but you can still start a builder with explicit context by composing two real APIs:

```js picker
const builder = Mongo
  .collection("users", { client, dbName: "tenant_a" })
  .table();
```

That works because `Mongo.collection(...)` returns a raw `Collection`, and `Collection.table()` returns `new QueryBuilder(this)`.【mongo.js†L61-L63】【collection.js†L555-L560】

---

### **5. Defaults and Computed Defaults**

#### **5.1 `Mongo` computes a concrete database name early**

A subtle but important trait of `Mongo` is that its constructor always collapses the database name to a concrete value before calling `client.db(dbName)`. If `options.dbName`, `Mongo._dbName`, and `Model._dbName` are all absent or falsy, `mongo.js` chooses `"test"` itself. That means the constructor path does **not** rely on the client implementation to invent a default database name. 【mongo.js†L34-L38】

#### **5.2 `Mongo.db(name)` is different**

`Mongo.db(name)` does not use `Mongo._dbName` or `Model._dbName`. It only resolves the client and then delegates directly to `client.db(name)`. If no client resolves, it throws the shorter error:

```txt
Mongo: Client not connected.
```

If `name` is omitted, the fallback behavior depends on the client implementation. With RawMongo’s `MongoClient.db(dbName)`, an omitted or falsy `dbName` falls back to the URL path or `"test"`. 【mongo.js†L77-L80】【mongo_client.js†L97-L103】

```js picker
const db = Mongo.db("admin");
```

#### **5.3 `MongoClient.connect()` precomputes and wires the default db**

RawMongo’s normal bootstrap path is `MongoClient.connect()`. On success, that method:

1. calls `Model.setClient(this)`
2. calls `Mongo.setClient(this)`
3. computes `defaultDb` from the URL path or `"test"`
4. assigns `Model._dbName = defaultDb`
5. calls `Mongo.setDbName(defaultDb)`【mongo_client.js†L79-L89】

That is why the simplest and safest app bootstrap is:

```js picker
const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const users = Mongo.get("users");
```

After `connect()`, both the raw `Mongo` path and the model path agree on the same default client and default database. 【mongo_client.js†L79-L89】

---

### **6. Truthiness-Based Fallback Rules**

The module uses `||`-based fallback, not explicit `undefined` checks. That matters.

#### **6.1 What counts as “not set”**

For both `client` and `dbName`, these values are treated as absent by the constructor path:

* `undefined`
* `null`
* `""`
* any other falsy value

So this code:

```js picker
Mongo.collection("users", { dbName: "" });
```

does **not** use the empty string. It falls through to `Mongo._dbName`, then `Model._dbName`, then `"test"`. The same principle applies to `options.client`.【mongo.js†L28-L35】

#### **6.2 Why this matters in production code**

This behavior is usually harmless, but it matters in tests and multi-tenant code where a caller may intend to “clear” a value explicitly. In `Mongo`, falsy values do not mean “use exactly this falsy value.” They mean “keep falling through the precedence chain.”【mongo.js†L28-L35】

> **Warning**
>
> The fallback logic is intentionally simple, but it is not a strict tri-state configuration system.

---

### **7. Integration Contracts with `MongoClient` and `Model`**

#### **7.1 Automatic wiring from `MongoClient`**

The primary integration contract is with `MongoClient.connect()`. That method auto-wires `Model` and `Mongo` together and computes the shared default database name from the connection string path. This is the intended “single source of truth” bootstrap path for the whole stack. 【mongo_client.js†L79-L89】

#### **7.2 One-way fallback into `Model`**

`Mongo` can fall back to `Model._client` and `Model._dbName` when its own shared defaults are absent. That means `Mongo` can become usable even if only the model layer has been wired. The reverse is not true. `Model._resolveClient()` only checks `this._client || Model._client`, and `Model._resolveDbName()` returns `this._dbName`; it does not consult `Mongo._client` or `Mongo._dbName`.【mongo.js†L28-L35】【model.js†L114-L123】

#### **7.3 `Model.setClient()` has cache invalidation; `Mongo.setClient()` does not**

This is one of the most important integration details.

`Model.setClient(client)` increments `Model._clientEpoch`, and `Model._collection()` uses that epoch plus client/db/collection-name matching to invalidate cached collection handles per subclass. `Mongo.setClient(client)` does not do anything similar, because `Mongo` does not cache collection handles at its own layer. 【model.js†L51-L55】【model.js†L126-L153】

That means:

* changing the model client through `Model.setClient(...)` invalidates model collection caches
* changing only the raw `Mongo` client through `Mongo.setClient(...)` does not affect model caches or model client state

#### **7.4 `Model.query()` and `Mongo.table()` are configured differently**

`Collection.table()` returns `new QueryBuilder(this)`, so the builder created from `Mongo.table(name)` is collection-backed only. `QueryBuilder` then defaults `modelClass = null` and `cache = null`, and its `get()` method hydrates only when `modelClass` is present. By contrast, `Model.query()` creates `new QueryBuilder(this._collection(), this, this._cacheEngine())`, which is model-aware and optionally cache-aware. 【collection.js†L555-L560】【builder.js†L18-L29】【builder.js†L85-L118】【model.js†L184-L185】

This is configuration by constructor shape, not by a later toggle.

| Entry path             | QueryBuilder receives       | Default read shape        |
| ---------------------- | --------------------------- | ------------------------- |
| `Mongo.table("users")` | `(collection, null, null)`  | raw documents             |
| `User.query()`         | `(collection, User, cache)` | hydrated `User` instances |

---

### **8. What This Module Does *Not* Configure**

It is just as important to understand what `Mongo` leaves alone.

#### **8.1 Upstream runtime concerns**

These do **not** belong to `mongo.js`:

* connection URL parsing
* auth source selection
* min/max pool size
* TLS enablement
* pool connect/close lifecycle

Those are configured in `MongoClient.connect()`, not here. 【mongo_client.js†L40-L68】【mongo_client.js†L115-L118】

#### **8.2 Downstream operation concerns**

These are configured later, on other objects:

* query modifiers such as `hint`, `collation`, `comment`, `maxTimeMS`, and `readConcern` on `QueryBuilder`
* CRUD operation options on `Collection`
* model caching and hydration on `Model`
* validation and defaults on `Validator` / `Model` schema paths【builder.js†L31-L79】【collection.js†L13-L30】【builder.js†L85-L118】【model.js†L110-L112】【model.js†L184-L185】

#### **8.3 No environment variables, observer hooks, or event surface**

`Mongo` itself defines no environment-derived settings, no observer integration, and no emitted events. It is not `EventEmitter`-based. Its job ends after resolving context and returning the downstream object. 【mongo.js†L17-L19】【mongo.js†L26-L39】

---

### **9. Recommended Configuration Patterns**

These are usage patterns grounded in the code, not extra built-in presets.

#### **9.1 Standard application bootstrap**

Use this when the app has one primary MongoDB runtime.

```js picker
import { MongoClient, Mongo } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const users = Mongo.get("users");
```

Why this is the safest path:

* it wires `Model` and `Mongo` together
* it chooses the default database from the URL path or `"test"`
* it avoids split-brain configuration between the raw and model layers【index.js†L17-L28】【mongo_client.js†L79-L89】

#### **9.2 Per-call override for tests or multi-tenant paths**

Use this when shared static state would be too broad.

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "tenant_b"
});
```

This keeps the override local, which is safer than mutating `Mongo._client` or `Mongo._dbName` for the whole process. 【mongo.js†L61-L63】

#### **9.3 Raw-builder with explicit context**

Use this when you want the fluent builder but still need isolated context.

```js picker
const results = await Mongo
  .collection("users", { client, dbName: "tenant_b" })
  .table()
  .where("active", true)
  .get();
```

This remains raw-document querying because the builder is still created from a raw `Collection`, not from a model class. 【collection.js†L555-L560】【builder.js†L18-L29】【builder.js†L112-L118】

#### **9.4 Keep `Model` and `Mongo` aligned when both are used**

If the app uses both raw collection access and model-aware querying, bootstrap through `MongoClient.connect()` instead of manually calling only `Mongo.setClient(...)`. That ensures both paths share the same client and default database, and it preserves model cache invalidation behavior. 【mongo_client.js†L79-L89】【model.js†L51-L55】【model.js†L126-L153】

---

### **10. Known Invariants**

| Invariant                                                                   | Proof                                                                                                           |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `Mongo` stores exactly two shared defaults                                  | `static _client`, `static _dbName`【mongo.js†L17-L19】                                                            |
| Constructor returns a raw collection handle                                 | `return client.db(dbName).collection(collectionName)`【mongo.js†L36-L38】                                         |
| Missing client on constructor path throws a specific error                  | `"Mongo: Client not connected. Call Mongo.setClient(client) first."`【mongo.js†L28-L31】                          |
| `Mongo.db(name)` has its own shorter missing-client error                   | `"Mongo: Client not connected."`【mongo.js†L77-L80】                                                              |
| `Mongo.table(name)` is just collection resolution plus `Collection.table()` | `return new Mongo(name).table()` and `return new QueryBuilder(this)`【mongo.js†L87-L90】【collection.js†L555-L560】 |
| Raw-builder reads hydrate only when `modelClass` exists                     | `if (this.modelClass && Array.isArray(rawResults)) ...`【builder.js†L110-L118】                                   |
| `Model.query()` is model-aware and cache-aware by constructor shape         | `new QueryBuilder(this._collection(), this, this._cacheEngine())`【model.js†L184-L185】                           |
| `Mongo` is publicly exported from the package surface                       | `export { Mongo } from './orm/mongo.js'`【index.js†L25-L28】                                                      |

---

### **11. Chapter Summary**

The configuration story for `Mongo` is intentionally narrow:

* shared defaults live on `Mongo._client` and `Mongo._dbName`
* per-call overrides exist only for `client` and `dbName`
* `MongoClient.connect()` is the canonical auto-wiring path
* `Mongo` can fall back to `Model` state, but `Model` does not fall back to `Mongo`
* `Mongo.table()` configures a raw builder, not a model-aware builder
* everything else — pooling, auth, validation, hydration, caching, CRUD options — belongs to adjacent modules, not this one【mongo.js†L17-L19】【mongo.js†L26-L39】【mongo_client.js†L79-L89】【model.js†L114-L123】【collection.js†L555-L560】【builder.js†L18-L29】【builder.js†L110-L118】

