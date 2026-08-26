---
title: Public API Reference
description: CHAPTER 2 — Public API Reference: Constructor, Static Methods, and State Resolution
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Public API Reference
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

This chapter documents the complete public API of `Mongo` as implemented in `src/rawmongo/orm/mongo.js`. The module exports one public symbol, `Mongo`, but that symbol behaves more like a factory facade than a traditional class. Its constructor returns a raw `Collection`, its static helpers expose collection/db/query-builder shortcuts, and its only persistent state is two class-level fields used for client and database-name resolution.

> **Warning**
>
> `Mongo` is public API.
> `Mongo._client` and `Mongo._dbName` exist on the class, but they are implementation state, not a documented stable configuration contract.

---

### **2. Export and Member Inventory**

#### **2.1 Top-Level Export Table**

| Export  | Type                      | Purpose                                                                                                   | Stable?                |
| ------- | ------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------- |
| `Mongo` | Class-like factory facade | Resolve a raw collection, raw db handle, or query-builder entrypoint from shared or explicit client state | ✅ Confirmed public API |

#### **2.2 Public Member Table**

| Member        | Signature                                 | Returns        | Mutates State?       | Stable? |
| ------------- | ----------------------------------------- | -------------- | -------------------- | ------- |
| `constructor` | `new Mongo(collectionName, options = {})` | `Collection`   | No                   | ✅       |
| `setClient`   | `Mongo.setClient(client)`                 | `undefined`    | Yes, `Mongo._client` | ✅       |
| `setDbName`   | `Mongo.setDbName(name)`                   | `undefined`    | Yes, `Mongo._dbName` | ✅       |
| `collection`  | `Mongo.collection(name, options = {})`    | `Collection`   | No                   | ✅       |
| `get`         | `Mongo.get(name)`                         | `Collection`   | No                   | ✅       |
| `db`          | `Mongo.db(name)`                          | `Db`           | No                   | ✅       |
| `table`       | `Mongo.table(name)`                       | `QueryBuilder` | No                   | ✅       |

#### **2.3 Event Table**

`Mongo` is not `EventEmitter`-based and does not define an event surface.

| Event | Payload | When it fires | Notes                       |
| ----- | ------- | ------------- | --------------------------- |
| None  | —       | Never         | This module emits no events |

---

### **3. Options Deep Dive**

Only two per-call options are consumed by the constructor path.

| Option   | Type   | Default Resolution                                   | Meaning                                       | Notes                                                        |
| -------- | ------ | ---------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------ |
| `client` | object | `Mongo._client`, then `Model._client`                | Explicit client override for this call        | Must provide a `.db()` method compatible with RawMongo usage |
| `dbName` | string | `Mongo._dbName`, then `Model._dbName`, then `"test"` | Explicit database-name override for this call | Used only by constructor / `Mongo.collection()` path         |

#### **3.1 What the options object does not do**

The constructor does **not** forward arbitrary `options` into `Db.collection(name, options)`. Only `options.client` and `options.dbName` are read.

That means code like this:

```js picker
Mongo.collection("users", {
  readPreference: "secondary",
  writeConcern: { w: "majority" }
});
```

does **not** forward those extra fields into the returned collection construction path inside `mongo.js`.

> **Warning**
>
> In this module, the `options` object is a **context-resolution object**, not a generic collection-options bag.

---

### **4. Public API**

#### **4.1 `new Mongo(collectionName, options = {})`**

##### **Signature**

```js picker
new Mongo(collectionName, options = {})
```

##### **Purpose**

Resolve a client, resolve a database name, and immediately return a raw collection handle.

##### **Parameters**

| Parameter        | Type   | Required | Default | Meaning                    | Notes                               |
| ---------------- | ------ | -------- | ------- | -------------------------- | ----------------------------------- |
| `collectionName` | string | Yes      | —       | Target collection name     | No validation is performed here     |
| `options`        | object | No       | `{}`    | Per-call context overrides | Only `client` and `dbName` are used |

##### **Return Value**

Returns a raw `Collection` from:

```js picker
client.db(dbName).collection(collectionName)
```

This is the defining behavior of the module.

> **Warning**
>
> The constructor does **not** return a `Mongo` instance.
> After `new Mongo("users")`, the resulting value is a `Collection`.

##### **Client Resolution Order**

```txt
options.client
|| Mongo._client
|| Model._client
```

If nothing resolves, it throws:

```txt
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

##### **Database Resolution Order**

```txt
options.dbName
|| Mongo._dbName
|| Model._dbName
|| "test"
```

##### **Side Effects**

None.

##### **State Changes**

None on successful resolution. It reads shared static state but does not mutate it.

##### **Throws / Errors**

| Condition                                            | Error                                                                       |
| ---------------------------------------------------- | --------------------------------------------------------------------------- |
| No client resolved from options, `Mongo`, or `Model` | `Error("Mongo: Client not connected. Call Mongo.setClient(client) first.")` |

##### **Emitted Events**

None.

##### **Cleanup / Resource Lifecycle**

None. The constructor does not connect, close, cache, or dispose resources.

##### **Runtime Assumptions**

* Expects a compatible client object with a `.db()` method
* Most normal usage assumes a connected RawMongo `MongoClient`
* Server-side / driver-oriented usage is the intended integration path

##### **Examples**

###### **Basic usage after shared client wiring**

```js picker
const users = new Mongo("users");
const doc = await users.findOne({ email: "a@example.com" });
```

###### **Per-call client and database override**

```js picker
const audit = new Mongo("audit_logs", {
  client,
  dbName: "admin"
});

await audit.insertOne({ action: "login" });
```

###### **Equivalent underlying operation**

```js picker
const users = new Mongo("users");

// Equivalent to:
const sameUsers = client.db("my_db").collection("users");
```

##### **Important Notes**

* No instance methods of `Mongo` remain available after construction, because the return value is a `Collection`
* Extra `options` keys are ignored by this module
* Fallback logic is **truthiness-based**, not strict `undefined` checks

That last point matters:

```js picker
Mongo.setDbName("");
```

stores `""`, but later resolution treats it as falsy and falls back to `Model._dbName` or `"test"`.

---

#### **4.2 `Mongo.setClient(client)`**

##### **Signature**

```js picker
Mongo.setClient(client)
```

##### **Purpose**

Set the class-wide default client used by later constructor and static shortcut calls.

##### **Parameters**

| Parameter | Type   | Required | Meaning               | Notes                           |
| --------- | ------ | -------- | --------------------- | ------------------------------- |
| `client`  | object | Yes      | Shared default client | No validation is performed here |

##### **Return Value**

Returns `undefined`.

##### **Side Effects**

Stores the provided value on:

```js picker
Mongo._client
```

##### **State Changes**

Yes. This mutates process-wide class state for future `Mongo` calls.

##### **Throws / Errors**

None in this method itself.

##### **Emitted Events**

None.

##### **Cleanup / Resource Lifecycle**

None. This does not connect the client, verify it, or close any previously stored client.

##### **Runtime Assumptions**

The stored object should be compatible with later calls to:

```js picker
client.db(...)
```

##### **Example**

```js picker
Mongo.setClient(client);

const users = Mongo.collection("users");
```

##### **Important Notes**

* This does **not** update `Model._client`
* `Mongo` can still fall back to `Model._client` later if `Mongo._client` is absent or falsy
* Setting `null` effectively clears the usable value for future truthy fallback resolution

---

#### **4.3 `Mongo.setDbName(name)`**

##### **Signature**

```js picker
Mongo.setDbName(name)
```

##### **Purpose**

Set the class-wide default database name used by later collection-resolution calls.

##### **Parameters**

| Parameter | Type   | Required | Meaning                      | Notes                           |
| --------- | ------ | -------- | ---------------------------- | ------------------------------- |
| `name`    | string | Yes      | Shared default database name | No validation is performed here |

##### **Return Value**

Returns `undefined`.

##### **Side Effects**

Stores the provided value on:

```js picker
Mongo._dbName
```

##### **State Changes**

Yes. This mutates class-wide database-name fallback state.

##### **Throws / Errors**

None in this method itself.

##### **Emitted Events**

None.

##### **Cleanup / Resource Lifecycle**

None.

##### **Runtime Assumptions**

The stored value should be a database name acceptable to the client’s `db(name)` method.

##### **Example**

```js picker
Mongo.setDbName("app");

const users = Mongo.collection("users");
```

##### **Important Notes**

* This does **not** update `Model._dbName`
* Constructor and `Mongo.collection()` use this value before checking `Model._dbName`
* Falsy values such as `""` are later ignored by the fallback chain

---

#### **4.4 `Mongo.collection(name, options = {})`**

##### **Signature**

```js picker
Mongo.collection(name, options = {})
```

##### **Purpose**

Convenience alias for:

```js picker
new Mongo(name, options)
```

##### **Parameters**

| Parameter | Type   | Required | Default | Meaning                    | Notes                     |
| --------- | ------ | -------- | ------- | -------------------------- | ------------------------- |
| `name`    | string | Yes      | —       | Collection name            | Passed straight through   |
| `options` | object | No       | `{}`    | Per-call context overrides | Same rules as constructor |

##### **Return Value**

Returns a raw `Collection`.

##### **Side Effects**

None.

##### **State Changes**

None.

##### **Throws / Errors**

Exactly the same constructor-path error if no client resolves:

```txt
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

##### **Emitted Events**

None.

##### **Cleanup / Resource Lifecycle**

None.

##### **Runtime Assumptions**

Same as the constructor path.

##### **Example**

```js picker
const users = Mongo.collection("users");
const allUsers = await users.find({}).toArray();
```

##### **With explicit override**

```js picker
const logs = Mongo.collection("logs", {
  client,
  dbName: "admin"
});
```

##### **Important Notes**

* This is the best static entrypoint when you need a per-call `client` or `dbName`
* Extra option fields are ignored by this module
* This method is the clearest alternative to using `new`

---

#### **4.5 `Mongo.get(name)`**

##### **Signature**

```js picker
Mongo.get(name)
```

##### **Purpose**

Mongosh-style alias for collection access.

##### **Parameters**

| Parameter | Type   | Required | Meaning         | Notes                         |
| --------- | ------ | -------- | --------------- | ----------------------------- |
| `name`    | string | Yes      | Collection name | No per-call options supported |

##### **Return Value**

Returns a raw `Collection`.

##### **Side Effects**

None.

##### **State Changes**

None.

##### **Throws / Errors**

Same constructor-path error if no client resolves:

```txt
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

##### **Emitted Events**

None.

##### **Cleanup / Resource Lifecycle**

None.

##### **Runtime Assumptions**

Requires usable shared client state via `Mongo._client` or `Model._client`.

##### **Example**

```js picker
const users = Mongo.get("users");
const count = await users.countDocuments({});
```

##### **Important Notes**

* `Mongo.get(name)` does **not** accept an `options` object
* Use `Mongo.collection(name, options)` when you need per-call overrides
* Behavior is otherwise the same as `new Mongo(name)`

---

#### **4.6 `Mongo.db(name)`**

##### **Signature**

```js picker
Mongo.db(name)
```

##### **Purpose**

Return a raw `Db` handle for an explicit database.

##### **Parameters**

| Parameter | Type   | Required | Meaning       | Notes                      |
| --------- | ------ | -------- | ------------- | -------------------------- |
| `name`    | string | Expected | Database name | No module-level validation |

##### **Return Value**

Returns:

```js picker
client.db(name)
```

which is a `Db` instance when the stored client is RawMongo’s `MongoClient`.

##### **Client Resolution Order**

```txt
Mongo._client
|| Model._client
```

##### **Side Effects**

None.

##### **State Changes**

None.

##### **Throws / Errors**

If no client resolves, it throws:

```txt
Mongo: Client not connected.
```

##### **Emitted Events**

None.

##### **Cleanup / Resource Lifecycle**

None.

##### **Runtime Assumptions**

Requires a usable client with `.db(name)`.

##### **Example**

```js picker
const adminDb = Mongo.db("admin");
const result = await adminDb.command({ ping: 1 });
```

##### **Important Notes**

* This method does **not** read `Mongo._dbName`
* It exists for **explicit db selection**
* If `name` is omitted, the behavior is delegated to the client’s own `db()` implementation. With RawMongo `MongoClient`, that means the connection-string database or `"test"` is used

> **Tip**
>
> Use `Mongo.db("admin")` for database-level commands.
> Use `Mongo.collection("users")` or `new Mongo("users")` for collection-level operations.

---

#### **4.7 `Mongo.table(name)`**

##### **Signature**

```js picker
Mongo.table(name)
```

##### **Purpose**

Start a fluent `QueryBuilder` flow from a raw collection name.

##### **Implementation Shape**

This method effectively does:

```js picker
new Mongo(name).table()
```

and `Collection.table()` returns:

```js picker
new QueryBuilder(collection)
```

##### **Parameters**

| Parameter | Type   | Required | Meaning         | Notes                         |
| --------- | ------ | -------- | --------------- | ----------------------------- |
| `name`    | string | Yes      | Collection name | No per-call options supported |

##### **Return Value**

Returns a `QueryBuilder`.

##### **Side Effects**

None.

##### **State Changes**

None.

##### **Throws / Errors**

If no client resolves during `new Mongo(name)`, it throws the constructor-path error:

```txt
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

##### **Emitted Events**

None.

##### **Cleanup / Resource Lifecycle**

None in `Mongo` itself.

##### **Runtime Assumptions**

Requires collection resolution to succeed first.

##### **Example**

```js picker
const user = await Mongo
  .table("users")
  .where("email", "a@example.com")
  .first();
```

##### **Important Notes**

* This path is **collection-backed**, not model-backed
* The resulting builder is created with the collection only
* Because no model class is attached in this path, builder reads return raw documents rather than model instances

```js picker
const rows = await Mongo.table("users").where("active", true).get();
```

`rows` is an array of raw documents, not hydrated `Model` subclasses.

> **Warning**
>
> `Mongo.table(name)` does not accept `{ client, dbName }`.
> If you need per-call overrides, start with `Mongo.collection(name, options)` and then call `.table()` on the returned collection.

Example:

```js picker
const builder = Mongo
  .collection("users", { client, dbName: "tenant_a" })
  .table();
```

---

### **5. State Resolution and Precedence**

#### **5.1 Resolution Matrix**

| Entry Path                        | Client Resolution                                    | DB Resolution                                                   | Return Type    |
| --------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------- | -------------- |
| `new Mongo(name, options)`        | `options.client` → `Mongo._client` → `Model._client` | `options.dbName` → `Mongo._dbName` → `Model._dbName` → `"test"` | `Collection`   |
| `Mongo.collection(name, options)` | Same as constructor                                  | Same as constructor                                             | `Collection`   |
| `Mongo.get(name)`                 | `Mongo._client` → `Model._client`                    | `Mongo._dbName` → `Model._dbName` → `"test"`                    | `Collection`   |
| `Mongo.db(name)`                  | `Mongo._client` → `Model._client`                    | Explicit `name` passed to client                                | `Db`           |
| `Mongo.table(name)`               | Same as `Mongo.get(name)` via constructor path       | Same as constructor path                                        | `QueryBuilder` |

#### **5.2 Truthiness-Based Fallbacks**

The module uses `||`, not explicit `undefined` checks.

That means:

* `null` is treated as absent
* `""` is treated as absent
* any other falsy value is treated as absent

This matters most for `dbName` and `client` overrides.

```js picker
Mongo.collection("users", { dbName: "" });
```

does **not** use the empty string. It falls through to `Mongo._dbName`, `Model._dbName`, or `"test"`.

#### **5.3 Cross-Module Fallback to `Model`**

`Mongo` can function even when only `Model` has been wired.

Example:

```js picker
Model.setClient(client);
Model._dbName = "app";

const users = Mongo.get("users");
```

This works because `Mongo` explicitly falls back to `Model._client` and `Model._dbName`.

> **Note**
>
> The reverse is not automatic.
> Calling `Mongo.setClient(client)` does not update `Model._client`.

---

### **6. Return-Type Semantics**

#### **6.1 `Collection` return paths**

These entrypoints return a raw driver `Collection`:

* `new Mongo(name, options)`
* `Mongo.collection(name, options)`
* `Mongo.get(name)`

This module does not wrap, normalize, or post-process that collection object.

#### **6.2 `Db` return path**

This entrypoint returns a raw driver `Db`:

* `Mongo.db(name)`

Use it for database-level commands and collection access off a specific db handle.

#### **6.3 `QueryBuilder` return path**

This entrypoint returns a `QueryBuilder`:

* `Mongo.table(name)`

Because the builder is created from a raw collection only, it is **not model-aware by default**. Reads such as `.get()` and `.first()` therefore return raw documents rather than model instances.

---

### **7. Public API vs Internal Machinery**

#### **7.1 Public API**

The stable documented surface is:

* `Mongo`
* `new Mongo(collectionName, options = {})`
* `Mongo.setClient(client)`
* `Mongo.setDbName(name)`
* `Mongo.collection(name, options = {})`
* `Mongo.get(name)`
* `Mongo.db(name)`
* `Mongo.table(name)`

#### **7.2 Important Internal Machinery**

These behaviors are real and important, even though they are implementation-oriented:

* `Mongo` stores shared state in static fields
* constructor resolution falls back to `Model._client` and `Model._dbName`
* constructor returns a `Collection`, not a `Mongo` instance
* `Mongo.table(name)` depends on `Collection.table()`
* fallback logic is truthiness-based

#### **7.3 Not Part of the Stable API**

The following exist but should not be treated as public contract points for application design:

| Symbol          | Role                            | Stable? |
| --------------- | ------------------------------- | ------- |
| `Mongo._client` | Internal shared client storage  | No      |
| `Mongo._dbName` | Internal shared db-name storage | No      |

Accessing them directly may work, but the supported API is `setClient()` and `setDbName()`.

---

### **8. Practical Guidance**

#### **8.1 Best entrypoint by use case**

| You need to…                                 | Use                                                   |
| -------------------------------------------- | ----------------------------------------------------- |
| Get a raw collection with explicit overrides | `Mongo.collection(name, { client, dbName })`          |
| Get a raw collection from shared state       | `Mongo.get(name)` or `new Mongo(name)`                |
| Start a raw fluent builder                   | `Mongo.table(name)`                                   |
| Run database-level commands                  | `Mongo.db(name)`                                      |
| Configure shared defaults once               | `Mongo.setClient(client)` and `Mongo.setDbName(name)` |

#### **8.2 Safest default pattern**

```js picker
const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

// After connect(), Mongo is already wired by the client in this codebase.
const users = Mongo.get("users");
```

#### **8.3 Safest override pattern**

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "tenant_a"
});
```

This is safer than `Mongo.get("users")` when a call site must not depend on shared global state.

---

### **9. Chapter Summary**

`Mongo` exposes a deliberately small API surface, but each method has distinct return semantics:

* constructor / `collection()` / `get()` → raw `Collection`
* `db()` → raw `Db`
* `table()` → raw `QueryBuilder`

The module’s behavior is governed by two shared state slots and one fallback bridge into `Model`. The most important API facts are these:

1. the constructor is a factory in disguise
2. only `client` and `dbName` are consumed as options
3. `Mongo.table()` is raw-builder access, not model-aware querying
4. shared state is mutable and global to the class


