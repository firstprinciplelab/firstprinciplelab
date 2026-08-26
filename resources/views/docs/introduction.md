---
title: Core Philosophies
description: CHAPTER 1 — Introduction & Core Philosophy
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Core Philosophy
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **Table of Contents**

1. [Introduction](#1-introduction)
2. [What This Module Actually Is](#2-what-this-module-actually-is)
3. [Public Surface Snapshot](#3-public-surface-snapshot)
4. [When to Use It vs Not Use It](#4-when-to-use-it-vs-not-use-it)
5. [Mental Model & Internal Flow](#5-mental-model--internal-flow)
6. [Quick Start](#6-quick-start)
7. [Confirmed Behaviors & Early Gotchas](#7-confirmed-behaviors--early-gotchas)
8. [Summary](#8-summary)

---

### **1. Introduction**

`Mongo` is RawMongo’s collection-name-based raw-access facade in the ORM layer. It looks like a class, but its constructor immediately resolves a `client`, resolves a database name, and returns `client.db(dbName).collection(collectionName)`. In this codebase, that means `new Mongo('users')` gives you a driver `Collection`, not a long-lived `Mongo` wrapper object. It exists to provide shell-like, low-friction access to raw collection operations from the higher-level side of RawMongo, while still sharing the same client wiring used by `Model`.

> **Warning**
>
> The single most important fact about this module is structural, not stylistic: **`new Mongo(...)` does not return a `Mongo` instance. It returns a `Collection`.** Treating it like a stateful wrapper will lead to incorrect assumptions about lifecycle, methods, and cleanup.

RawMongo also re-exports `Mongo` from its ORM section in `src/rawmongo/index.js`, so it is a first-class public API, not an internal helper.

---

### **2. What This Module Actually Is**

RawMongo has two adjacent access styles:

* **model-oriented access** through `Model`
* **raw collection-oriented access** through `Mongo`

`Mongo` is the lighter of the two. It does not define schema hooks, validation, hydration, registries, or model-aware caching. It simply resolves a collection handle quickly and returns it. Its static shortcuts add shell-like ergonomics:

* `Mongo.collection(name, options)` → raw `Collection`
* `Mongo.get(name)` → raw `Collection`
* `Mongo.db(name)` → raw `Db`
* `Mongo.table(name)` → `QueryBuilder` seeded from a raw `Collection`

This makes `Mongo` a bridge module:

* it lives in the **ORM/high-level directory**
* but it deliberately hands you **driver-facing objects**
* and it can reuse `Model._client` / `Model._dbName` when the ORM layer has already been wired

That design is intentional. `Mongo` is not trying to outgrow the driver. It is trying to make the driver easy to reach.

---

### **3. Public Surface Snapshot**

The module exports one public symbol: `Mongo`. Its entire public behavior is defined by one constructor and five static methods. There are no emitted events and no instance methods that remain available after construction, because the constructor returns a different object immediately.

#### **3.1 Top-Level Export Table**

| Export  | Type               | Purpose                                                                                                 | Stable?         |
| ------- | ------------------ | ------------------------------------------------------------------------------------------------------- | --------------- |
| `Mongo` | Class-like factory | Resolves a raw collection, raw db, or raw query-builder entrypoint from shared or explicit client state | ✅ Public export |

#### **3.2 Member Snapshot**

| Member                                      | Kind          | Purpose                                                | Returns        | Notes                                  |
| ------------------------------------------- | ------------- | ------------------------------------------------------ | -------------- | -------------------------------------- |
| `constructor(collectionName, options = {})` | constructor   | Resolve client + db and return a raw collection handle | `Collection`   | Does **not** return a `Mongo` instance |
| `setClient(client)`                         | static method | Store shared client for future calls                   | `void`         | Mutates `Mongo._client`                |
| `setDbName(name)`                           | static method | Store shared default db name                           | `void`         | Mutates `Mongo._dbName`                |
| `collection(name, options = {})`            | static method | Alias for constructor                                  | `Collection`   | Accepts `client` and `dbName` options  |
| `get(name)`                                 | static method | Mongosh-style collection access                        | `Collection`   | No options parameter                   |
| `db(name)`                                  | static method | Access a specific database                             | `Db`           | Requires connected client              |
| `table(name)`                               | static method | Start a fluent query-builder flow                      | `QueryBuilder` | Uses `Collection.table()`              |

#### **3.3 Proven Constructor Options**

Only two constructor options are proved by code:

| Option   | Type   |                                              Default | Meaning                                | Notes                                     |
| -------- | ------ | ---------------------------------------------------: | -------------------------------------- | ----------------------------------------- |
| `client` | object |                `Mongo._client`, then `Model._client` | Explicit client to use for this call   | Constructor and `Mongo.collection()` only |
| `dbName` | string | `Mongo._dbName`, then `Model._dbName`, then `"test"` | Explicit database to use for this call | Constructor and `Mongo.collection()` only |

---

### **4. When to Use It vs Not Use It**

#### **4.1 Use `Mongo` when you want raw collection semantics**

Use this module when your code needs:

* a collection by **name**, not by model class
* raw CRUD access without model hydration
* shell-like ergonomics from application code
* a quick bridge into `QueryBuilder` with `Mongo.table(name)`
* reuse of globally wired client/db state after `MongoClient.connect()`

Typical examples:

```js picker
const users = Mongo.collection("users");
const stats = await users.countDocuments({});
```

```js picker
const report = await Mongo.table("orders").where("status", "paid").first();
```

#### **4.2 Do not use `Mongo` when the problem is really about connection lifecycle**

`Mongo` does not connect, authenticate, pool, or close anything. That work belongs to `MongoClient`. `Mongo` only consumes an already-available client reference, whether supplied explicitly or stored statically. If you need connect/close/session/transaction ownership, start with `MongoClient`, not `Mongo`.

#### **4.3 Do not use `Mongo` when you already have a model class**

If your access path is model-centric, `Model.native()` gives you the raw `Collection` for that model, and `Model.query()` gives you a model-aware `QueryBuilder` that passes the model class and cache engine into the builder. `Mongo` is the collection-name-based sibling, not the model-aware entrypoint.

> **Tip**
>
> Reach for `Mongo` when the collection name is the primary fact. Reach for `Model` when the model class is the primary fact.

#### **4.4 Do not use `Mongo` for deployment-time structure work**

This module is for runtime collection access. If your task is collection creation, indexing, or migration execution, those concerns live in `Schema` and `Migrator`, which are separate public exports in RawMongo’s main index.

---

### **5. Mental Model & Internal Flow**

#### **5.1 Shared state first, raw handle second**

`Mongo` carries exactly two static configuration fields:

* `Mongo._client`
* `Mongo._dbName`

The constructor then uses a strict fallback chain.

##### **Client resolution order**

1. `options.client`
2. `Mongo._client`
3. `Model._client`

If none is present, it throws:

```txt picker
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

##### **Database resolution order**

1. `options.dbName`
2. `Mongo._dbName`
3. `Model._dbName`
4. `"test"`

So the module’s core idea is:

> “Resolve shared runtime context if present; otherwise accept an explicit override; then hand back the raw driver surface.”

#### **5.2 The constructor return path**

Once `client` and `dbName` are resolved, the constructor executes:

```js picker
return client.db(dbName).collection(collectionName);
```

In RawMongo, `client.db(name)` returns a `Db`, and `Db.collection(name, options)` returns `new Collection(this, name, options)`. So although `mongo.js` imports `Collection`, it does not instantiate it directly; the returned object comes through the normal driver path.

#### **5.3 `Mongo.table(name)` is a raw-builder entrypoint**

`Mongo.table(name)` does not create a special ORM builder. It does:

1. `new Mongo(name)` → raw `Collection`
2. `.table()` on that `Collection`
3. `Collection.table()` returns `new QueryBuilder(this)`

`QueryBuilder` itself defaults `modelClass = null` and `cache = null` when only a collection is provided, which means this path is **not model-hydrated by default**.

By contrast, `Model.query()` builds `new QueryBuilder(this._collection(), this, this._cacheEngine())`, which is explicitly model-aware.

#### **5.4 Auto-wiring from `MongoClient.connect()`**

A major integration point is `MongoClient.connect()`. After opening the pool, it does all of the following:

* `Model.setClient(this)`
* `Mongo.setClient(this)`
* compute the default db name from the connection-string path or `"test"`
* assign that db name to both `Model._dbName` and `Mongo`

That means the most common happy path is:

1. connect the client once
2. let `MongoClient` wire `Mongo`
3. call `new Mongo("users")` or `Mongo.collection("users")`
4. receive a raw `Collection` immediately

#### **5.5 ASCII flow diagram**

```text
MongoClient.connect()
        |
        |-- Model.setClient(client)
        |-- Mongo.setClient(client)
        |-- Model._dbName = parsed pathname || "test"
        |-- Mongo.setDbName(parsed pathname || "test")
        v
Mongo.collection("users")
        |
        |-- resolve client:
        |     options.client
        |  || Mongo._client
        |  || Model._client
        |
        |-- resolve dbName:
        |     options.dbName
        |  || Mongo._dbName
        |  || Model._dbName
        |  || "test"
        v
client.db(dbName)
        v
Db.collection("users")
        v
Collection
```

That is the whole module: **shared state lookup + raw handle handoff**.

---

### **6. Quick Start**

> **Note**
>
> The examples below use direct source-style imports because this chapter documents the source module itself. RawMongo’s main `index.js` also re-exports `Mongo` from the ORM section.

#### **6.1 Fastest normal path: connect once, then use `Mongo`**

```js picker
import { MongoClient, Mongo } from "#rawmongo";


const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const users = new Mongo("users"); // returns Collection
await users.insertOne({ name: "Alice" });

const alice = await users.findOne({ name: "Alice" });
console.log(alice);
```

**Expected behavior**

* `MongoClient.connect()` wires both `Model` and `Mongo` to the same client.
* The URL path `/app` becomes the default database name.
* `users` is a raw `Collection`, so methods like `insertOne()` and `findOne()` come from `Collection`, not from `Mongo`.

#### **6.2 Explicit override path: bypass shared static defaults**

```js picker
import { Mongo } from "#rawmongo";

// Assume `client` is already a compatible RawMongo client.
const audit = Mongo.collection("audit_logs", {
  client,
  dbName: "admin"
});

const docs = await audit.find({}).toArray();
console.log(docs.length);
```

**Expected behavior**

* `Mongo.collection(name, options)` is just an alias for the constructor.
* The explicit `client` and `dbName` override the shared static values for this call only.

#### **6.3 Builder path: start fluent querying without a model class**

```js picker
import { Mongo } from "#rawmongo";

const user = await Mongo
  .table("users")
  .where("email", "alice@example.com")
  .first();

console.log(user);
```

**Expected behavior**

* `Mongo.table("users")` first resolves a raw `Collection`.
* `Collection.table()` returns `new QueryBuilder(this)`.
* Because this path does not attach a model class, the builder is raw-collection-oriented rather than model-aware.

#### **6.4 Model-adjacent raw escape hatch**

If the collection already belongs to a model class, use the model’s own raw escape hatch instead of reconstructing the collection name manually:

```js picker
const usersCollection = User.native();
const recentUsers = await User.query().orderBy("_id", "desc").first();
```

That preserves the model’s collection resolution path and its model-aware builder setup.

---

### **7. Confirmed Behaviors & Early Gotchas**

#### **7.1 `Mongo.get(name)` is not the same as `Mongo.collection(name, options)`**

`Mongo.get(name)` accepts only the collection name. It does not provide an options object, so you cannot pass an explicit `client` or `dbName` through that shortcut. If you need per-call overrides, use the constructor or `Mongo.collection(name, options)` instead.

#### **7.2 `Mongo.db(name)` is explicit-db access, not default-db access**

`Mongo.db(name)` always calls `client.db(name)`. It does not use `Mongo._dbName` as a fallback, and it throws `"Mongo: Client not connected."` if no client has been wired yet.

#### **7.3 This module owns no resources**

There is no `connect()`, no `close()`, no cursor cleanup, and no event surface here. Resource ownership belongs to:

* `MongoClient` for connection lifecycle
* `Collection` for collection operations
* `QueryBuilder` for fluent query composition

#### **7.4 Shared state is global to the class**

`Mongo.setClient()` and `Mongo.setDbName()` mutate static fields. In practice, that makes them shared process-level defaults for future calls through this class. That is convenient, but it also means tests and multi-tenant bootstraps should be deliberate about who sets them and when.

#### **7.5 This is ORM-located, not ORM-heavy**

The file sits in `src/rawmongo/orm`, but it does not perform validation, defaults application, model hydration, or registry lookups. Those responsibilities remain in `Model` and related ORM pieces. `Mongo` is intentionally thinner than its directory location might suggest.

#### **7.6 Runtime compatibility**

`mongo.js` itself does not import Node built-ins, but the default client path in RawMongo goes through `MongoClient`, which is backed by Node-oriented driver infrastructure. So the module is light in isolation, but typical real-world usage still follows RawMongo’s server-side driver runtime.

---

### **8. Summary**

`Mongo` is RawMongo’s thinnest raw-access bridge: a public ORM-layer export that resolves shared client/db state and hands back driver-facing objects immediately. Use it when you want collection-name-based raw access with shell-like ergonomics. Do not use it as a connection manager, a schema-aware model layer, or a stateful wrapper. The constructor-return behavior is the defining fact: **`Mongo` is a factory disguised as a class.**


