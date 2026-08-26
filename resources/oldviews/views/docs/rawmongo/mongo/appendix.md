---
title: Reference Appendix
description: CHAPTER 9 — Reference Appendix, Compatibility, and Exact Behavior Index
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Reference Appendix
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

This chapter is the compact reference appendix for `Mongo`. It gathers the exact signatures, return types, defaults, fallbacks, error strings, integration dependencies, runtime assumptions, and stable-vs-internal contract boundaries into one place. Use it as the “what exactly happens?” chapter when reviewing code, debugging bootstrap issues, or deciding whether a call site should use `Mongo`, `Collection`, `QueryBuilder`, or `Model`.

> **✅ Confirmed**
>
> The module is intentionally small. Almost every important behavior can be reduced to:
>
> 1. resolve `client`
> 2. resolve `dbName`
> 3. hand off to a downstream object

---

### **2. Module Metadata Appendix**

| Item                           | Value                                                                |
| ------------------------------ | -------------------------------------------------------------------- |
| Source file                    | `src/rawmongo/orm/mongo.js`                                          |
| Public export name             | `Mongo`                                                              |
| Re-exported from package index | Yes                                                                  |
| Module layer                   | ORM-facing convenience facade with raw-driver handoff                |
| Primary job                    | Resolve collection/db access from shared or explicit runtime context |
| Owns connection lifecycle?     | No                                                                   |
| Owns collection cache?         | No                                                                   |
| Owns model hydration?          | No                                                                   |
| Owns validation/defaults?      | No                                                                   |
| Emits events?                  | No                                                                   |

#### **2.1 What the file actually imports**

| Dependency                | Imported symbol | How `mongo.js` uses it                                                                                    |
| ------------------------- | --------------- | --------------------------------------------------------------------------------------------------------- |
| `../driver/collection.js` | `Collection`    | Type/comment-level reference only in this file; `mongo.js` does **not** directly instantiate `Collection` |
| `./model.js`              | `Model`         | Fallback source for shared client and database name                                                       |

> **Note**
>
> Even though `Collection` is imported in `mongo.js`, the constructor does not call `new Collection(...)`. It delegates through `client.db(dbName).collection(collectionName)` instead.

---

### **3. Exact Signature Appendix**

#### **3.1 Public export table**

| Export  | Type                      | Purpose                                                      | Stable?      |
| ------- | ------------------------- | ------------------------------------------------------------ | ------------ |
| `Mongo` | class-like factory facade | Resolve raw collection/db access and raw builder entrypoints | ✅ Public API |

#### **3.2 Method signature table**

| Member        | Exact signature                           | Returns        | Primary effect                                                                |
| ------------- | ----------------------------------------- | -------------- | ----------------------------------------------------------------------------- |
| `constructor` | `new Mongo(collectionName, options = {})` | `Collection`   | resolves client/db and returns `client.db(dbName).collection(collectionName)` |
| `setClient`   | `Mongo.setClient(client)`                 | `undefined`    | stores class-wide default client                                              |
| `setDbName`   | `Mongo.setDbName(name)`                   | `undefined`    | stores class-wide default db name                                             |
| `collection`  | `Mongo.collection(name, options = {})`    | `Collection`   | alias for constructor path                                                    |
| `get`         | `Mongo.get(name)`                         | `Collection`   | alias for constructor path without options                                    |
| `db`          | `Mongo.db(name)`                          | `Db`           | returns `client.db(name)`                                                     |
| `table`       | `Mongo.table(name)`                       | `QueryBuilder` | returns `new Mongo(name).table()`                                             |

#### **3.3 Exact constructor options**

| Option   | Type   | Used by                      | Meaning                         |
| -------- | ------ | ---------------------------- | ------------------------------- |
| `client` | object | constructor / `collection()` | per-call client override        |
| `dbName` | string | constructor / `collection()` | per-call database-name override |

#### **3.4 What is not part of the constructor contract**

These are **not** consumed by `mongo.js` itself:

* read preference
* write concern
* session
* comment
* CRUD method options in general

Those belong on the returned `Collection`, `Db`, or `QueryBuilder` calls instead.

---

### **4. Return-Type and Ownership Matrix**

#### **4.1 What each entrypoint returns**

| Call                                 | Immediate return type | Owning downstream module               |
| ------------------------------------ | --------------------- | -------------------------------------- |
| `new Mongo("users")`                 | `Collection`          | `collection.js`                        |
| `Mongo.get("users")`                 | `Collection`          | `collection.js`                        |
| `Mongo.collection("users", { ... })` | `Collection`          | `collection.js`                        |
| `Mongo.db("admin")`                  | `Db`                  | `db.js`                                |
| `Mongo.table("users")`               | `QueryBuilder`        | `builder.js`, via `Collection.table()` |

#### **4.2 What each returned object is responsible for**

| Object         | Responsibility                                                                  |
| -------------- | ------------------------------------------------------------------------------- |
| `Mongo`        | shared client/db resolution only                                                |
| `Db`           | database-level commands and collection access                                   |
| `Collection`   | CRUD, aggregation, helper reads, change streams, collection utilities           |
| `QueryBuilder` | fluent filters, projections, ordering, pagination, batching, raw-builder writes |
| `Model`        | model hydration, validation/defaults path, model-centric collection caching     |

#### **4.3 Equivalent expressions**

```js picker
Mongo.collection("users", opts)
// equivalent to
new Mongo("users", opts)
```

```js picker
Mongo.get("users")
// equivalent to
new Mongo("users")
```

```js picker
Mongo.table("users")
// equivalent to
new Mongo("users").table()
```

```js picker
Mongo.db("admin")
// equivalent in current behavior to
(Mongo._client || Model._client).db("admin")
```

> **Warning**
>
> These equivalences are behavioral, not stylistic promises about internal refactoring forever. The supported public API remains the `Mongo` methods themselves.

---

### **5. State, Defaults, and Precedence Appendix**

#### **5.1 Class-level state**

| Field           | Initial value | Public setter             | Stable public API? |
| --------------- | ------------- | ------------------------- | ------------------ |
| `Mongo._client` | `null`        | `Mongo.setClient(client)` | No                 |
| `Mongo._dbName` | `null`        | `Mongo.setDbName(name)`   | No                 |

#### **5.2 Resolution precedence**

##### **Client resolution**

```txt
options.client
→ Mongo._client
→ Model._client
```

##### **Database-name resolution**

```txt
options.dbName
→ Mongo._dbName
→ Model._dbName
→ "test"
```

#### **5.3 `Mongo.db(name)` resolution rule**

`Mongo.db(name)` resolves only the client from:

```txt
Mongo._client
→ Model._client
```

and then delegates directly to:

```js picker
client.db(name)
```

It does **not** read `Mongo._dbName` inside `mongo.js`.

#### **5.4 Truthiness rule**

Fallbacks are truthiness-based, not strict `undefined` checks.

That means these values are treated as “keep falling through”:

* `undefined`
* `null`
* `""`
* other falsy values

##### **Example**

```js picker
Mongo.collection("users", { dbName: "" });
```

does not force an empty-string database name. It falls through to shared defaults or `"test"`.

---

### **6. Exact Error Appendix**

| Situation                                                     | Exact error text                                                   |
| ------------------------------------------------------------- | ------------------------------------------------------------------ |
| constructor path without any resolved client                  | `Mongo: Client not connected. Call Mongo.setClient(client) first.` |
| `Mongo.get(name)` without any resolved client                 | `Mongo: Client not connected. Call Mongo.setClient(client) first.` |
| `Mongo.collection(name, options)` without any resolved client | `Mongo: Client not connected. Call Mongo.setClient(client) first.` |
| `Mongo.table(name)` without any resolved client               | `Mongo: Client not connected. Call Mongo.setClient(client) first.` |
| `Mongo.db(name)` without any resolved client                  | `Mongo: Client not connected.`                                     |

> **Tip**
>
> The error text tells you which path failed:
>
> * constructor-style collection access gives the longer message
> * explicit db access gives the shorter message

---

### **7. Cross-Module Integration Appendix**

#### **7.1 Automatic wiring path**

The standard bootstrap integration is:

```js picker
const client = await new MongoClient(url).connect();
```

After that call succeeds, RawMongo does all of the following:

* `Model.setClient(this)`
* `Mongo.setClient(this)`
* compute default db from the URL path or `"test"`
* assign `Model._dbName = defaultDb`
* call `Mongo.setDbName(defaultDb)`

That is the cleanest way to keep the raw `Mongo` path and the model path aligned.

#### **7.2 One-way fallback rule**

`Mongo` can reuse `Model` state.

`Model` does **not** reuse `Mongo` state.

| Direction                                             | Supported? |
| ----------------------------------------------------- | ---------- |
| `Mongo` fallback to `Model._client` / `Model._dbName` | Yes        |
| `Model` fallback to `Mongo._client` / `Mongo._dbName` | No         |

#### **7.3 Builder construction difference**

| Entry path             | Builder constructor shape                   | Result shape by default  |
| ---------------------- | ------------------------------------------- | ------------------------ |
| `Mongo.table("users")` | `new QueryBuilder(collection)`              | raw documents            |
| `User.query()`         | `new QueryBuilder(collection, User, cache)` | hydrated model instances |

#### **7.4 Collection caching difference**

| Path                                    | Collection-handle caching                       |
| --------------------------------------- | ----------------------------------------------- |
| `Mongo.get(...)` / `new Mongo(...)`     | No                                              |
| `Model._collection()` / `User.native()` | Yes, per subclass with epoch-based invalidation |

---

### **8. Compatibility and Runtime Appendix**

#### **8.1 Runtime assumptions**

| Area                    | Current assumption                                         |
| ----------------------- | ---------------------------------------------------------- |
| Module syntax           | ESM-style `import` / `export`                              |
| Primary runtime         | server-side Node-style environment                         |
| Expected client shape   | object with `.db(name)`                                    |
| Normal downstream stack | RawMongo `MongoClient`, `Db`, `Collection`, `QueryBuilder` |
| Browser-first target    | No evidence of that in the surrounding stack               |

#### **8.2 Why the runtime is effectively server-side**

`mongo.js` itself is lightweight, but the surrounding RawMongo stack depends on server-oriented modules and Node runtime features in adjacent files, including connection pooling, sessions, `node:events`, and `node:crypto`.

So the safe compatibility statement is:

> **✅ Confirmed**
>
> `Mongo` is best understood as part of a server-side Node-oriented module family.

#### **8.3 Default database behavior**

There are two related defaults to remember:

| Path                                               | Default db behavior                                                                                       |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| constructor / `Mongo.collection()` / `Mongo.get()` | resolves to `options.dbName` or shared defaults or `"test"`                                               |
| `Mongo.db(name)`                                   | passes `name` into `client.db(name)`; client implementation may fall back internally if `name` is omitted |

---

### **9. Stable Contract vs Internal Machinery**

#### **9.1 Stable public contract**

These are the supported public entrypoints:

* `Mongo`
* `new Mongo(collectionName, options = {})`
* `Mongo.setClient(client)`
* `Mongo.setDbName(name)`
* `Mongo.collection(name, options = {})`
* `Mongo.get(name)`
* `Mongo.db(name)`
* `Mongo.table(name)`

#### **9.2 Important internal machinery**

These explain behavior but should not be treated as separate public APIs:

* fallback into `Model._client`
* fallback into `Model._dbName`
* truthiness-based precedence
* delegation through `client.db(...).collection(...)`
* raw-builder creation through `Collection.table()`

#### **9.3 Not part of the stable public API**

| Symbol          | Role                         | Treat as public? |
| --------------- | ---------------------------- | ---------------- |
| `Mongo._client` | internal shared client slot  | No               |
| `Mongo._dbName` | internal shared db-name slot | No               |

> **Warning**
>
> Application code should prefer `setClient()` and `setDbName()` over direct field mutation.

---

### **10. Behavior Index: What `Mongo` Does Not Do**

| Concern                   | Does `Mongo` own it? | Where it actually lives                |
| ------------------------- | -------------------- | -------------------------------------- |
| connecting sockets        | No                   | `MongoClient.connect()`                |
| closing runtime resources | No                   | `MongoClient.close()`                  |
| pooling                   | No                   | pool / client layer                    |
| sessions / transactions   | No                   | client / session layer                 |
| validation                | No                   | `Model` + `Validator` path             |
| defaults application      | No                   | model path                             |
| model hydration           | No                   | `QueryBuilder` when given `modelClass` |
| cache injection           | No                   | model-backed builder path              |
| collection-handle caching | No                   | `Model._collection()`                  |
| collection CRUD           | No                   | `Collection`                           |
| db commands               | No                   | `Db`                                   |

This table is the quickest way to decide whether a surprise belongs to `mongo.js` or to an adjacent layer.

---

### **11. Code Review Checklist**

Use this checklist when reviewing call sites that use `Mongo`.

| Question                                  | Good sign                                  | Risk sign                                        |
| ----------------------------------------- | ------------------------------------------ | ------------------------------------------------ |
| Is the client already wired?              | bootstrap through `MongoClient.connect()`  | `Mongo.get(...)` before connection               |
| Is the code tenant-scoped?                | per-call `{ client, dbName }` override     | global `setDbName()` inside request flow         |
| Does the code expect raw docs?            | `Mongo.table(...)` or raw `Collection` use | assuming model hydration from raw builder        |
| Does the code expect validation/defaults? | model path used                            | raw `Mongo` inserts/updates used                 |
| Is the call in a hot loop?                | collection handle hoisted once             | repeated `Mongo.get(...)` in each iteration      |
| Is caching expected?                      | model-backed builder with cache engine     | `Mongo.table(...).cache(...)`                    |
| Is db-level work explicit?                | `Mongo.db("admin")` with named db          | ambiguous shared-default reliance for admin code |

---

### **12. Minimal Reference Examples**

#### **12.1 Shared bootstrap**

```js picker
import { MongoClient, Mongo } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const users = Mongo.get("users");
const one = await users.findOne({ email: "a@example.com" });

await client.close();
```

#### **12.2 Explicit per-call override**

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "tenant_a"
});
```

#### **12.3 Raw builder**

```js picker
const docs = await Mongo
  .table("users")
  .where("active", true)
  .orderBy("_id", "desc")
  .get();
```

#### **12.4 Explicit db handle**

```js picker
const adminDb = Mongo.db("admin");
const ping = await adminDb.command({ ping: 1 });
```

#### **12.5 Model-aware alternative**

```js picker
const docs = await User.query().where("active", true).get();
```

---

### **13. Chapter Summary**

This appendix reduces `Mongo` to its exact source-backed contract:

* one public class-like facade
* two shared state slots
* one constructor that returns a raw `Collection`
* one explicit `Db` path
* one raw `QueryBuilder` shortcut
* one fallback bridge into `Model`
* no ownership of connections, caching, validation, hydration, or cleanup

That is the whole module. The rest of the behavior comes from the downstream object it returns and from the bootstrap context that made that return path possible.


