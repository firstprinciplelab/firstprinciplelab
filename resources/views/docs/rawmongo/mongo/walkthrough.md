---
title: Source Walkthrough
description: CHAPTER 20 — Source Walkthrough, Contract Ledger, and Maintainer Notes
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Source Walkthrough
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

This chapter walks through `src/rawmongo/orm/mongo.js` as a source file rather than as a user-facing feature. It identifies every executable section, explains what each part proves, and separates stable public contract from implementation details.

The whole module is small enough to summarize precisely:

```js picker
export class Mongo {
    static _client = null;
    static _dbName = null;

    constructor(collectionName, options = {}) {
        const client = options.client || Mongo._client || Model._client;
        if (!client) {
            throw new Error("Mongo: Client not connected. Call Mongo.setClient(client) first.");
        }

        const dbName = options.dbName || Mongo._dbName || Model._dbName || "test";

        return client.db(dbName).collection(collectionName);
    }

    static setClient(client) { ... }
    static setDbName(name) { ... }
    static collection(name, options = {}) { ... }
    static get(name) { ... }
    static db(name) { ... }
    static table(name) { ... }
}
```

That is the module’s contract in its most compact form: **resolve context, return a downstream object.**

---

### **2. File-Level Source Map**

| Source region               | Purpose                                             | Public contract?             |
| --------------------------- | --------------------------------------------------- | ---------------------------- |
| `'use strict'`              | Strict-mode directive                               | No                           |
| `import { Collection } ...` | Imported but not directly instantiated in this file | No                           |
| `import { Model } ...`      | Fallback source for client/db context               | Important integration detail |
| class comment               | Intent and usage example                            | Not executable contract      |
| `static _client = null`     | Shared client slot                                  | Internal state               |
| `static _dbName = null`     | Shared db-name slot                                 | Internal state               |
| `constructor(...)`          | Main collection resolver                            | Yes                          |
| `setClient(client)`         | Shared client setter                                | Yes                          |
| `setDbName(name)`           | Shared db-name setter                               | Yes                          |
| `collection(name, options)` | Constructor alias with options                      | Yes                          |
| `get(name)`                 | Constructor alias without options                   | Yes                          |
| `db(name)`                  | Explicit database access                            | Yes                          |
| `table(name)`               | Raw query-builder shortcut                          | Yes                          |

> **✅ Confirmed**
>
> Every public behavior in `mongo.js` is reachable through the exported `Mongo` class. There are no hidden helper functions, private symbols, event emitters, registries, decorators, or side-channel observers in this file.

---

### **3. Imports and Dependency Roles**

#### **3.1 `Collection` import**

```js picker
import { Collection } from "#rawmongo";
```

`Collection` is imported, but `mongo.js` does not call:

```js picker
new Collection(...)
```

The constructor returns:

```js picker
client.db(dbName).collection(collectionName);
```

That means the real collection-construction path goes through:

```text
Mongo
  -> client.db(dbName)
  -> Db.collection(collectionName)
  -> Collection
```

##### **Documentation implication**

Official docs should say:

> `Mongo` returns a raw `Collection` through the normal `client.db(...).collection(...)` path.

They should not say:

> `Mongo` directly constructs `Collection`.

---

#### **3.2 `Model` import**

```js picker
import { Model } from "#rawmongo";
```

`Model` is used only as a fallback source for:

* `Model._client`
* `Model._dbName`

It is not used for hydration, validation, schema lookup, relationships, or caching inside `mongo.js`.

##### **Documentation implication**

`Mongo` integrates with `Model` only for shared runtime context. It does not become model-aware just because it imports `Model`.

> **Warning**
>
> The presence of the `Model` import does not mean raw `Mongo` reads hydrate model instances.

---

### **4. Static State Contract**

#### **4.1 `_client`**

```js picker
static _client = null;
```

##### **What it proves**

`Mongo` has a class-wide client slot initialized to `null`.

##### **How it is set**

```js picker
Mongo.setClient(client);
```

or indirectly through `MongoClient.connect()`.

##### **How it is read**

The constructor reads it after `options.client` and before `Model._client`.

`Mongo.db(name)` reads it before `Model._client`.

##### **Stable public API?**

The field exists, but application code should treat it as internal state. The stable public setter is:

```js picker
Mongo.setClient(client);
```

---

#### **4.2 `_dbName`**

```js picker
static _dbName = null;
```

##### **What it proves**

`Mongo` has a class-wide database-name slot initialized to `null`.

##### **How it is set**

```js picker
Mongo.setDbName(name);
```

or indirectly through `MongoClient.connect()`.

##### **How it is read**

The constructor reads it after `options.dbName` and before `Model._dbName`.

##### **Stable public API?**

The field exists, but application code should use:

```js picker
Mongo.setDbName(name);
```

rather than direct field mutation.

---

### **5. Constructor Walkthrough**

#### **5.1 Signature**

```js picker
constructor(collectionName, options = {})
```

#### **5.2 Confirmed option fields**

Only these fields are read:

```js picker
options.client
options.dbName
```

No other fields are consumed by `mongo.js`.

---

#### **5.3 Client resolution**

```js picker
const client = options.client || Mongo._client || Model._client;
```

##### **Resolution order**

```text
options.client
→ Mongo._client
→ Model._client
```

##### **Failure behavior**

If the resolved value is falsy:

```js picker
throw new Error("Mongo: Client not connected. Call Mongo.setClient(client) first.");
```

##### **Important detail**

The fallback is truthiness-based. A falsy `options.client` does not count as an explicit usable client.

---

#### **5.4 Database-name resolution**

```js picker
const dbName = options.dbName || Mongo._dbName || Model._dbName || "test";
```

##### **Resolution order**

```text
options.dbName
→ Mongo._dbName
→ Model._dbName
→ "test"
```

##### **Important detail**

This is also truthiness-based. An empty string falls through.

```js picker
Mongo.collection("users", { dbName: "" });
```

does not force an empty database name. It falls through to the next available value or `"test"`.

---

#### **5.5 Return statement**

```js picker
return client.db(dbName).collection(collectionName);
```

##### **What it proves**

The constructor returns a downstream `Collection`.

##### **What it does not do**

The constructor does not:

* store `collectionName`
* assign instance fields
* return `this`
* validate `collectionName`
* validate `dbName`
* validate the client shape before calling `.db(...)`
* connect the client
* close anything
* cache the returned collection
* forward arbitrary `options` into `Db.collection(...)`

> **Warning**
>
> `new Mongo("users")` is a constructor call syntactically, but a collection factory operationally.

---

### **6. Static Method Walkthrough**

#### **6.1 `Mongo.setClient(client)`**

```js picker
static setClient(client) {
    Mongo._client = client;
}
```

##### **Contract**

Sets the class-wide default client.

##### **Return value**

`undefined`.

##### **Side effects**

Mutates:

```js picker
Mongo._client
```

##### **Does not**

* connect the client
* validate the client
* close a previous client
* update `Model._client`
* bump `Model._clientEpoch`

##### **Maintainer note**

Changing this method to validate or connect the client would be behavior-changing. Current code treats it as a plain assignment.

---

#### **6.2 `Mongo.setDbName(name)`**

```js picker
static setDbName(name) {
    Mongo._dbName = name;
}
```

##### **Contract**

Sets the class-wide default database name.

##### **Return value**

`undefined`.

##### **Side effects**

Mutates:

```js picker
Mongo._dbName
```

##### **Does not**

* verify that the database exists
* update `Model._dbName`
* normalize empty strings
* prevent falsy values from being stored

##### **Maintainer note**

A falsy value can be stored, but later constructor resolution will ignore it because the fallback chain uses `||`.

---

#### **6.3 `Mongo.collection(name, options = {})`**

```js picker
static collection(name, options = {}) {
    return new Mongo(name, options);
}
```

##### **Contract**

Returns a raw `Collection` through the constructor path.

##### **Why this method matters**

This is the clean static entrypoint for explicit per-call context:

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "tenant_a"
});
```

##### **Documentation correction**

The inline comment says it is an alias for `new Mongo(name)`, but the code forwards `options`. The precise description is:

> Alias for `new Mongo(name, options)`.

---

#### **6.4 `Mongo.get(name)`**

```js picker
static get(name) {
    return new Mongo(name);
}
```

##### **Contract**

Returns a raw `Collection` through the constructor path, without per-call options.

##### **Best use**

Use it when shared client/db state is already correct:

```js picker
const users = Mongo.get("users");
```

##### **Limitation**

There is no options argument. This is not the explicit-override entrypoint.

---

#### **6.5 `Mongo.db(name)`**

```js picker
static db(name) {
    const client = Mongo._client || Model._client;
    if (!client) throw new Error("Mongo: Client not connected.");
    return client.db(name);
}
```

##### **Contract**

Returns a raw `Db` from the resolved client.

##### **Client resolution**

```text
Mongo._client
→ Model._client
```

##### **Database-name behavior**

`Mongo.db(name)` does not read:

* `Mongo._dbName`
* `Model._dbName`

It passes the provided `name` directly into `client.db(name)`.

##### **Failure behavior**

If no client resolves, it throws:

```txt
Mongo: Client not connected.
```

##### **Best use**

Use it for explicit database work:

```js picker
const adminDb = Mongo.db("admin");
await adminDb.command({ ping: 1 });
```

---

#### **6.6 `Mongo.table(name)`**

```js picker
static table(name) {
    return new Mongo(name).table();
}
```

##### **Contract**

Returns a raw `QueryBuilder`.

##### **Runtime sequence**

```text
Mongo.table(name)
  -> new Mongo(name)
  -> Collection
  -> Collection.table()
  -> QueryBuilder(collection)
```

##### **What it does not do**

It does not pass:

* a model class
* a cache engine
* per-call `{ client, dbName }` overrides

##### **Override pattern**

When explicit context is needed:

```js picker
const query = Mongo
  .collection("users", { client, dbName: "tenant_a" })
  .table();
```

---

### **7. Complete Contract Ledger**

#### **7.1 Public API ledger**

| API                               | Stable behavior                         | Return type    | Throws directly?                        |
| --------------------------------- | --------------------------------------- | -------------- | --------------------------------------- |
| `new Mongo(name, options)`        | resolves context and returns collection | `Collection`   | yes, missing client                     |
| `Mongo.setClient(client)`         | assigns `Mongo._client`                 | `undefined`    | no                                      |
| `Mongo.setDbName(name)`           | assigns `Mongo._dbName`                 | `undefined`    | no                                      |
| `Mongo.collection(name, options)` | constructor alias with options          | `Collection`   | yes, missing client                     |
| `Mongo.get(name)`                 | constructor alias without options       | `Collection`   | yes, missing client                     |
| `Mongo.db(name)`                  | explicit db handle                      | `Db`           | yes, missing client                     |
| `Mongo.table(name)`               | raw builder shortcut                    | `QueryBuilder` | yes, missing client through constructor |

#### **7.2 Internal state ledger**

| State           | Set by                               | Read by             | Publicly documented as stable field? |
| --------------- | ------------------------------------ | ------------------- | ------------------------------------ |
| `Mongo._client` | `setClient`, `MongoClient.connect()` | constructor, `db()` | No                                   |
| `Mongo._dbName` | `setDbName`, `MongoClient.connect()` | constructor         | No                                   |

#### **7.3 External dependency ledger**

| Dependency            | Used for                       | If missing or changed                               |
| --------------------- | ------------------------------ | --------------------------------------------------- |
| `Model._client`       | fallback client                | constructor and `db()` may fail sooner              |
| `Model._dbName`       | fallback db name               | constructor may fall back to `"test"`               |
| `client.db(name)`     | downstream db creation         | all successful paths depend on it                   |
| `Db.collection(name)` | downstream collection creation | constructor / `get()` / `collection()` depend on it |
| `Collection.table()`  | builder creation               | `Mongo.table()` depends on it                       |

---

### **8. Minimal Contract Tests for Maintainers**

These tests describe the module’s intended behavior without requiring a real MongoDB server.

#### **8.1 Constructor returns the collection from `client.db(...).collection(...)`**

```js picker
import assert from "node:assert/strict";
import { Mongo } from "#rawmongo";

const fakeCollection = { kind: "collection" };

const fakeClient = {
  db(dbName) {
    assert.equal(dbName, "app");

    return {
      collection(collectionName) {
        assert.equal(collectionName, "users");
        return fakeCollection;
      }
    };
  }
};

const users = Mongo.collection("users", {
  client: fakeClient,
  dbName: "app"
});

assert.equal(users, fakeCollection);
```

#### **8.2 Missing client throws the constructor error**

```js picker
import assert from "node:assert/strict";
import { Mongo } from "#rawmongo";

Mongo.setClient(null);
Mongo.setDbName(null);

assert.throws(
  () => Mongo.get("users"),
  /Mongo: Client not connected\. Call Mongo\.setClient\(client\) first\./
);
```

#### **8.3 `Mongo.db(name)` throws the shorter error**

```js picker
import assert from "node:assert/strict";
import { Mongo } from "#rawmongo";

Mongo.setClient(null);

assert.throws(
  () => Mongo.db("admin"),
  /Mongo: Client not connected\./
);
```

#### **8.4 `Mongo.table(name)` calls `.table()` on the returned collection**

```js picker
import assert from "node:assert/strict";
import { Mongo } from "#rawmongo";

const fakeBuilder = { kind: "builder" };

const fakeClient = {
  db() {
    return {
      collection() {
        return {
          table() {
            return fakeBuilder;
          }
        };
      }
    };
  }
};

Mongo.setClient(fakeClient);
Mongo.setDbName("app");

assert.equal(Mongo.table("users"), fakeBuilder);

Mongo.setClient(null);
Mongo.setDbName(null);
```

> **Tip**
>
> These tests intentionally verify `Mongo` as a resolver. CRUD behavior belongs in `Collection` tests.

---

### **9. Refactoring Boundaries**

#### **9.1 Safe internal refactors**

These can usually be changed if the outward contract remains identical:

| Refactor                                          | Safe if                                        |
| ------------------------------------------------- | ---------------------------------------------- |
| remove unused `Collection` import                 | no public behavior changes                     |
| extract client/db resolution into private helpers | error strings and fallback order stay the same |
| add comments or JSDoc                             | no runtime change                              |
| centralize error creation                         | exact messages remain stable                   |
| add tests around fallback behavior                | no runtime change                              |

#### **9.2 Behavior-changing refactors**

These would change the public contract:

| Change                                                                                | Why it is breaking                                           |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| constructor returns `this`                                                            | existing callers expect a `Collection`                       |
| `Mongo.get(name)` starts accepting options but changes existing behavior              | can alter overload expectations                              |
| constructor forwards all `options` to `Db.collection(...)`                            | changes meaning of current context options                   |
| `Mongo.db(name)` starts using `Mongo._dbName` when `name` is absent inside `mongo.js` | changes explicit-db semantics                                |
| setters start validating or connecting clients                                        | changes simple assignment behavior                           |
| `Mongo.table(name)` becomes model-aware                                               | changes raw result shape                                     |
| fallback to `Model` is removed                                                        | existing integrations relying on shared model state may fail |

> **Warning**
>
> The constructor returning a `Collection` is not a minor implementation detail. It is the core public behavior.

---

### **10. Documentation Boundaries for Future Chapters or API Docs**

#### **10.1 Statements that are safe**

These are directly supported by the source:

* `Mongo` is publicly exported.
* `Mongo` stores `_client` and `_dbName` as static state.
* `Mongo.setClient(client)` assigns the shared client.
* `Mongo.setDbName(name)` assigns the shared db name.
* `new Mongo(name, options)` returns `client.db(dbName).collection(name)`.
* `Mongo.collection(name, options)` forwards to `new Mongo(name, options)`.
* `Mongo.get(name)` forwards to `new Mongo(name)`.
* `Mongo.db(name)` returns `client.db(name)`.
* `Mongo.table(name)` returns `new Mongo(name).table()`.

#### **10.2 Statements that need qualification**

These are partially true but easy to overstate:

| Statement                               | Qualification                                                                                 |
| --------------------------------------- | --------------------------------------------------------------------------------------------- |
| “`Mongo` mimics the native driver.”     | It exposes driver-like raw access, but full native-driver parity is not proven by `mongo.js`. |
| “`Mongo.collection()` accepts options.” | Only `client` and `dbName` are consumed by `mongo.js`.                                        |
| “`Mongo.table()` supports cache.”       | The raw builder has no cache engine by default.                                               |
| “`Mongo` integrates with `Model`.”      | Only for fallback client/db context in this file.                                             |
| “`Mongo` is ORM-layer API.”             | It lives in the ORM directory, but returns raw driver-facing objects.                         |

#### **10.3 Statements to avoid**

Avoid these unless the source changes:

* “`Mongo` manages connections.”
* “`Mongo` closes resources.”
* “`Mongo` validates documents.”
* “`Mongo.table()` returns model instances.”
* “`Mongo.collection()` forwards arbitrary native collection options.”
* “`Mongo` emits events.”
* “`Mongo` has request-scoped state.”

---

### **11. Source-Accurate Naming Rules**

Use consistent names in code comments, docs, and examples.

| Concept                             | Preferred term        | Avoid                |
| ----------------------------------- | --------------------- | -------------------- |
| `Mongo` class                       | raw-access facade     | full driver clone    |
| constructor result                  | raw `Collection`      | `Mongo` instance     |
| `options.client` / `options.dbName` | context overrides     | collection options   |
| `Mongo._client` / `_dbName`         | internal static state | public config object |
| `Mongo.table(name)`                 | raw builder path      | model query path     |
| `Mongo.db(name)`                    | explicit db handle    | default db shortcut  |

---

### **12. Maintainer Checklist Before Changing `mongo.js`**

Before modifying the module, answer these questions.

#### **12.1 Constructor behavior**

* Does `new Mongo(name)` still return a `Collection`?
* Is the missing-client error string unchanged?
* Is the client fallback order unchanged?
* Is the db-name fallback order unchanged?
* Does the fallback still end at `"test"`?

#### **12.2 Static method behavior**

* Does `collection(name, options)` still forward options?
* Does `get(name)` remain a no-options shortcut?
* Does `db(name)` still return `client.db(name)`?
* Does `table(name)` still return the collection’s `.table()` result?

#### **12.3 Shared state behavior**

* Are setters still simple assignments?
* Are `_client` and `_dbName` still class-wide, not instance state?
* Does `MongoClient.connect()` still wire this module if the surrounding client code changed?

#### **12.4 Documentation update triggers**

Update the docs if any of these change:

* constructor return type
* error messages
* fallback order
* option consumption
* static method signatures
* direct integration with `Model`
* introduction of events or logging
* introduction of real instance state

---

### **13. Final Source Truth Summary**

The source file has one job and does it directly.

```text
Mongo
  stores:
    _client
    _dbName

  resolves:
    client
    dbName

  returns:
    Collection
    Db
    QueryBuilder
```

Everything else belongs to the returned object.

That source truth is what makes the module useful and safe to document: there are no hidden subsystems in `mongo.js`. There is only class-level context resolution and immediate delegation.

---

### **14. Chapter Summary**

Chapter 20 distilled `mongo.js` into its executable contract:

* `Collection` is imported but not directly constructed here
* `Model` is used only for fallback runtime context
* `_client` and `_dbName` are internal static state
* the constructor returns `client.db(dbName).collection(collectionName)`
* `setClient()` and `setDbName()` are simple assignments
* `collection()` is the explicit override alias
* `get()` is the no-options collection shortcut
* `db()` is the explicit database shortcut
* `table()` is the raw builder shortcut
* no validation, connection management, cleanup, eventing, or model hydration happens inside this module

This chapter should be used as the maintainer-facing checklist for future edits. Any change that alters these points changes the actual public behavior of `src/rawmongo/orm/mongo.js`.


