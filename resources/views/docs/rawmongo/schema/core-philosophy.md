---
title: Introduction & Core Philosophy
description: CHAPTER 1 — Introduction & Core Philosophy
section: rawmongo-schema
docPath: rawmongo/schema
category: Introduction & Core Philosophy
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`schema.js` is RawMongo’s migration/tooling facade for collection-level structure changes. In actual runtime terms, it exposes a single public class, `Schema`, with three static entry points—`create()`, `table()`, and `drop()`—and delegates real work to `Mongo.collection(...)`. It is designed for deploy-time or administrative code that needs a terse, Laravel-style way to define indexes and drop collections, not for document validation, model rules, or rich MongoDB DDL management.  

### **Table of Contents**

1. Introduction
2. What this module solves
3. When to use it vs not use it
4. Relationship to the rest of RawMongo
5. Mental model and internal flow
6. Runtime guarantees, limits, and edge cases
7. Summary

---

### **1. Introduction**

`Schema` sits in RawMongo’s **tooling / migration layer**. Its job is narrow: provide a small callback-driven facade for declaring indexes, then apply those declarations against a MongoDB collection through RawMongo’s `Mongo` helper. The module exports `Schema`; its internal `Blueprint` helper is not exported. 

This is not a document-schema system. In RawMongo, document-shape validation belongs to `Validator` and model-level `schema` definitions; `Schema` is instead about **collection structure operations**, specifically index creation and collection dropping.  

##### **Public surface at a glance**

| Surface                       | Type                               | Purpose                                                 | Stable?     |
| ----------------------------- | ---------------------------------- | ------------------------------------------------------- | ----------- |
| `Schema`                      | Exported class with static methods | Migration-time facade for `create`, `table`, and `drop` | ✅ Public    |
| `Blueprint`                   | Internal class                     | Collects index definitions inside callbacks             | ⚠️ Internal |
| `string(column)` return value | Internal helper object             | Shorthand for `.index()` / `.unique()` on one field     | ⚠️ Internal |

> **Warning**
> `Schema` is a **static-only** module in this file. It does not store a `db` or `client` instance and does not define instance methods. Any operational context comes indirectly from `Mongo.collection(...)`.  

---

### **2. What This Module Solves**

Migration code often needs to express a few collection-level operations clearly and repeatedly:

* add one or more indexes
* add a unique index
* add a TTL index
* drop a collection during rollback

This module solves that by turning those tasks into a small callback DSL:

```js picker
await Schema.create('sessions', (table) => {
  table.index('expires_at', { expireAfterSeconds: 0 });
});
```

That exact pattern is used by the bundled sessions migration, where `up()` creates a TTL index on `expires_at` and `down()` drops the collection. 

##### **Why this exists**

RawMongo already exposes raw collection APIs, but those are lower-level. `Schema` gives migration files a shorter, more readable shape for structure changes while still delegating to native collection behavior underneath. It is ergonomic, but intentionally thin.  

##### **What it does not try to solve**

`Schema` does **not** implement:

* document validation
* field definitions in the SQL sense
* explicit `createCollection(...)` with MongoDB collection options
* rename operations
* index inspection or reconciliation
* idempotency checks inside the module itself

Those capabilities live elsewhere or are absent from this file. `Schema` stays intentionally narrow. 

---

### **3. When to Use It vs Not Use It**

#### **Use `Schema` when...**

| Scenario                                                             | Why `Schema` fits                                                        |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| You are writing a migration `up()` / `down()` pair                   | The callback style keeps index definitions compact                       |
| You need a unique or TTL index in migration code                     | `table.index(...)` and `table.unique(...)` map directly to that workflow |
| You want rollback code to tolerate a missing collection              | `Schema.drop()` suppresses `"ns not found"` errors                       |
| You want Laravel-style readability without hiding MongoDB completely | The API is terse, but still clearly collection/index-oriented            |

#### **Do not use `Schema` when...**

| Scenario                                                       | Better choice                                       | Why                                                                    |
| -------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------- |
| You need guaranteed explicit collection creation with options  | `Db.createCollection(...)` or raw command APIs      | `Schema.create()` does not call `createCollection(...)` in this file   |
| You need document validation/defaults                          | `Validator` or model-level schema hooks             | `Schema` is not a validation layer                                     |
| You need full raw driver control and return shapes             | `Collection` / `Db`                                 | `Schema` intentionally hides per-operation details                     |
| You need runtime querying                                      | `Mongo.table(...)`, `Collection`, or `QueryBuilder` | `Schema` is migration/tooling oriented                                 |
| You think `string('field')` creates a MongoDB field definition | Do not use `Schema` for that                        | In this file, `string()` is only a shorthand helper for index chaining |

> **Warning**
> `string(column)` is **not** a field-definition feature here. It returns a tiny helper object so you can write `table.string('role').index()` or `.unique()`. By itself, it does nothing to the collection. 

##### **A critical runtime truth**

`Schema.create()` sounds like “create collection,” but the runtime code only creates a `Blueprint`, invokes the callback, and then calls `build()`. If no indexes were registered, `build()` returns immediately and no collection call is made from this module. ✅ Confirmed. 

##### **A comment/runtime mismatch worth knowing**

The comment says indexing “auto-creates the collection.” The module itself does not prove or enforce that; it simply calls `createIndex(...)` on the resolved collection. Whether that produces a physical collection is delegated to the underlying collection/server behavior, not implemented here. ⚠️ Needs verification. 

---

### **4. Relationship to the Rest of RawMongo**

`Schema` is re-exported from RawMongo’s top-level index, so it is part of the public package surface. 

Its real dependency chain is:

* `Schema` calls `Mongo.collection(collectionName)`
* `Mongo.collection(...)` resolves a raw collection by using `options.client || Mongo._client || Model._client`
* the database name resolves from `options.dbName || Mongo._dbName || Model._dbName || "test"`

That means `Schema` is not self-contained. It relies on RawMongo’s global client/database wiring. 

##### **Typical setup path**

The standard way that wiring gets established is `MongoClient.connect()`. In this codebase, `connect()` automatically calls `Model.setClient(this)` and `Mongo.setClient(this)`, then sets the default database name from the MongoDB URL path (falling back to `"test"`). That is why `Schema` can later operate without taking a `client` or `dbName` argument of its own. 

##### **Where `Schema` is meant to show up**

The bundled migration example uses `Schema` inside `up()` / `down()` methods:

```js picker
export default class CreateSessionsTable {
  async up() {
    await Schema.create('sessions', (collection) => {
      collection.index('expires_at', { expireAfterSeconds: 0 });
    });
  }

  async down() {
    await Schema.drop('sessions');
  }
}
```

That is the clearest statement of intended usage in the provided code. 

---

### **5. Mental Model (How It Works Internally)**

`Schema` is best understood as a **two-step migration facade**:

1. collect index intents in memory
2. replay them sequentially against a collection

It does not maintain persistent state across calls. Each call creates a new internal `Blueprint` instance, uses it briefly, and discards it. 

#### **Public API**

* `Schema.create(collectionName, callback)`
* `Schema.table(collectionName, callback)`
* `Schema.drop(collectionName)`

#### **Important internal machinery**

* `Blueprint.index(columns, options = {})`
* `Blueprint.unique(columns)`
* `Blueprint.string(column)`
* `Blueprint.build()`

#### **Not part of the stable API**

* the `Blueprint` class itself
* the plain object returned by `string(column)`

##### **ASCII flow**

```text picker
Schema.create(name, callback) / Schema.table(name, callback)
    |
    v
new Blueprint(name)
    |
    v
callback(blueprint)
    |
    +--> blueprint.index(...)
    +--> blueprint.unique(...)
    +--> blueprint.string(...).index() / .unique()
    |
    v
blueprint.build()
    |
    +--> if no indexes: return
    |
    +--> col = Mongo.collection(name)
    |
    +--> for each queued index:
            await col.createIndex(key, options)
            success -> console.log(...)
            failure -> console.warn(...) and continue

Schema.drop(name)
    |
    v
await Mongo.collection(name).drop()
    |
    +--> ignore only errors whose message contains "ns not found"
```

##### **How index definitions are normalized**

When `Blueprint.index()` receives a string such as `"email"`, it converts that to `{ email: 1 }`. If it receives an object, it forwards that object shape as the key specification. 

##### **What `unique()` really does**

`unique(columns)` is not special driver logic. It is just a shorthand that calls `index(columns, { unique: true })`. 

##### **What `create()` and `table()` really differ on**

At runtime, they do not differ in behavior. Both instantiate `Blueprint`, run the callback if provided, and call `build()`. The distinction is semantic: `create()` reads like first-time structure setup; `table()` reads like modifying an existing collection. ✅ Confirmed. 

---

### **6. Runtime Guarantees, Limits, and Edge Cases**

#### **6.1 Guaranteed by this file**

##### **Sequential application**

Indexes are applied one at a time in a `for...of` loop. There is no batch `createIndexes(...)` call in this module. 

##### **Missing-namespace tolerance on drop**

`Schema.drop()` suppresses only errors whose message includes `"ns not found"`. Everything else is rethrown. 

##### **Console visibility**

Successful index creation logs to `console.log`. Failed index creation logs to `console.warn`. That is part of the module’s observable behavior. 

#### **6.2 Important limitations**

##### **No explicit collection creation**

There is no call to `Db.createCollection(...)`, `db.createCollection(...)`, or a raw `create` command here. `Schema.create()` is therefore not a guaranteed “materialize collection now” API. ✅ Confirmed. 

##### **No per-call client or database override**

`Schema` methods accept `collectionName` and `callback`; they do not accept `client`, `dbName`, `session`, or operation options at the `Schema` level. Resolution happens indirectly through `Mongo.collection(...)`.  

##### **No in-module idempotency logic**

The module does not inspect existing indexes or deduplicate queued definitions. Re-running the same declarations simply reissues `createIndex(...)` calls and relies on downstream behavior. 

##### **Index failures do not fail the whole build loop**

Inside `build()`, `createIndex(...)` errors are caught, warned, and then the loop continues. A caller can therefore observe a completed `Schema.create()` / `Schema.table()` even when one or more indexes failed internally. That is operationally important for migrations. 

> **Warning**
> If you need fail-fast migration behavior for index creation, this file does not provide it. You would need to work at a lower level or change the implementation. 

#### **6.3 Connection and default-database behavior**

If RawMongo has not been wired with a client yet, `Mongo.collection(...)` throws:

```text picker
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

Also, if no database name has been configured, `Mongo` falls back to `"test"`. Both of those behaviors matter to `Schema`, because it inherits them instead of defining its own connection policy. 

> **Note**
> Operationally, `Schema` belongs in server-side migration/runtime code. The file itself imports no Node built-ins, but it is only useful when backed by a live RawMongo client and collection layer.  

---

### **7. Summary**

`schema.js` is a deliberately small migration facade. It gives RawMongo a readable callback style for defining indexes and dropping collections, but it does not attempt to be a full schema-management system. The core idea is simple: collect index definitions in an internal `Blueprint`, replay them through `Mongo.collection(...)`, and keep rollback tolerant when a namespace is already missing. Its biggest design tradeoff is also its biggest operational fact: concise migration ergonomics are provided by a very thin layer, so connection setup, database selection, fail-fast behavior, and true collection creation semantics are mostly delegated elsewhere in the stack.   

