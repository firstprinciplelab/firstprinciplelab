# **RawMongo — Mongo (`src/rawmongo/orm/mongo.js`) Documentation**

## **CHAPTER 10 — Testing, Team Conventions, and Safe Refactoring Boundaries**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Summary**

`Mongo` is small enough that teams often treat it as “obvious,” then accidentally rely on the wrong things. This chapter defines the practical contract:

* what application code can safely depend on
* how to test the module without over-mocking the whole driver stack
* which patterns are stable public behavior
* which details are only current implementation machinery

Because `mongo.js` is mostly a resolver and handoff layer, the safest team habits are the ones that keep that boundary clear.

> **Warning**
>
> The biggest long-term mistake with this module is building code around its class shape instead of its runtime behavior.
> Publicly, `Mongo` is a facade. Operationally, it is a resolver that returns downstream objects immediately.

---

# **2. What Application Code Can Safely Depend On**

These are the behaviors that real application code should be able to treat as the module contract.

## **2.1 Stable behavior table**

| Behavior                                                                         | Safe to depend on? | Why                                                     |
| -------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------- |
| `new Mongo(name)` returns a raw `Collection`                                     | Yes                | This is the defining public behavior of the constructor |
| `Mongo.collection(name, options)` is the explicit-override collection entrypoint | Yes                | Public static API                                       |
| `Mongo.get(name)` is the short collection shortcut                               | Yes                | Public static API                                       |
| `Mongo.db(name)` returns a raw `Db`                                              | Yes                | Public static API                                       |
| `Mongo.table(name)` returns a raw `QueryBuilder` path                            | Yes                | Public static API                                       |
| constructor path resolves `client` and `dbName` before handoff                   | Yes                | Central module behavior                                 |
| constructor path throws when no client is resolved                               | Yes                | Visible runtime behavior                                |
| `MongoClient.connect()` wires `Mongo` automatically                              | Yes                | Source-level integration contract                       |
| raw `Mongo` access bypasses model validation/hydration                           | Yes                | Result of the actual returned object and builder shape  |

## **2.2 What to code against**

Write application code as though `Mongo` were one of these three factories:

* **collection factory**
* **database factory**
* **raw builder factory**

That keeps your code aligned with the real return types.

### **Good**

```js
const users = Mongo.get("users");
await users.findOne({ email: "a@example.com" });
```

```js
const adminDb = Mongo.db("admin");
await adminDb.command({ ping: 1 });
```

```js
const rows = await Mongo.table("users").where("active", true).get();
```

### **Bad assumption**

```js
const mongo = new Mongo("users");
// expecting mongo to be a long-lived wrapper with its own instance API
```

That is not how the constructor behaves.

---

# **3. Team Conventions for Application Code**

A team that uses `Mongo` consistently usually needs only a few rules.

## **3.1 Bootstrap once through `MongoClient.connect()`**

### **Preferred application pattern**

```js
import { MongoClient, Mongo } from "./index.js";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const users = Mongo.get("users");
const doc = await users.findOne({ email: "a@example.com" });

await client.close();
```

### **Why this is the best default**

`MongoClient.connect()` already does the cross-layer wiring:

* stores the connected client on `Model`
* stores the connected client on `Mongo`
* computes the default database name from the URL path or `"test"`
* stores that default on both layers

That avoids split configuration between raw and model code.

> **Tip**
>
> If a codebase uses both `Mongo` and `Model`, make `MongoClient.connect()` the only normal bootstrap path.

---

## **3.2 Use per-call overrides for scoped work**

### **Preferred pattern for tenant-scoped or script-scoped access**

```js
const users = Mongo.collection("users", {
  client,
  dbName: "tenant_a"
});
```

### **Why**

This keeps the scope local to the call site.

### **Avoid for request-scoped work**

```js
Mongo.setDbName("tenant_a");
```

That mutates shared class-wide state for later calls.

> **Warning**
>
> `Mongo.setClient()` and `Mongo.setDbName()` are class-wide shared state, not request-scoped configuration.

---

## **3.3 Choose the raw path or model path on purpose**

### **Use `Mongo` when**

* the collection name is the main fact
* you want raw documents
* you want direct collection/database access
* you do not need model validation or hydration

### **Use `Model` when**

* the model class is the main fact
* you need validation/defaults
* you need hydrated instances
* you want model-level cache integration
* you want model-owned collection caching

### **Example**

```js
const rawDoc = await Mongo.table("users").where("active", true).first();
const hydrated = await User.query().where("active", true).first();
```

Those two paths should not be treated as interchangeable.

---

## **3.4 Hoist handles in repeated code**

### **Better**

```js
const users = Mongo.get("users");

for (const id of ids) {
  await users.findOne({ _id: id });
}
```

### **Worse**

```js
for (const id of ids) {
  await Mongo.get("users").findOne({ _id: id });
}
```

`Mongo` does not cache collection handles. Re-resolving the same collection repeatedly is unnecessary work.

---

# **4. Testing Patterns**

The module is easy to test if you test the right layer.

## **4.1 What each API needs from a test double**

| API under test                               | Minimal required fake shape                                  |
| -------------------------------------------- | ------------------------------------------------------------ |
| `new Mongo(name, { client, dbName })`        | `client.db(name).collection(name)`                           |
| `Mongo.collection(name, { client, dbName })` | same as constructor path                                     |
| `Mongo.get(name)`                            | shared-state client with `.db(name).collection(name)`        |
| `Mongo.db(name)`                             | shared-state client with `.db(name)`                         |
| `Mongo.table(name)`                          | shared-state client whose returned collection has `.table()` |

That is the key simplification: `Mongo` itself does not need a full real driver for basic unit tests.

---

## **4.2 Unit-test the constructor path with a tiny fake client**

```js
import assert from "node:assert/strict";
import { Mongo } from "./orm/mongo.js";

const fakeClient = {
  db(dbName) {
    return {
      collection(collectionName) {
        return { dbName, collectionName, kind: "collection" };
      }
    };
  }
};

const users = Mongo.collection("users", {
  client: fakeClient,
  dbName: "app"
});

assert.equal(users.kind, "collection");
assert.equal(users.dbName, "app");
assert.equal(users.collectionName, "users");
```

### **Why this is enough**

For the constructor path, `mongo.js` only needs to call:

```js
client.db(dbName).collection(collectionName)
```

A tiny fake is enough to verify that behavior.

---

## **4.3 Unit-test `Mongo.db(name)` separately**

```js
import assert from "node:assert/strict";
import { Mongo } from "./orm/mongo.js";

const fakeDb = { kind: "db" };
const fakeClient = {
  db(name) {
    return { ...fakeDb, databaseName: name };
  }
};

Mongo.setClient(fakeClient);

const adminDb = Mongo.db("admin");

assert.equal(adminDb.kind, "db");
assert.equal(adminDb.databaseName, "admin");

// test cleanup
Mongo.setClient(null);
Mongo.setDbName(null);
```

### **Why test this separately**

`Mongo.db(name)` has its own path and its own shorter missing-client error message.

---

## **4.4 Unit-test `Mongo.table(name)` with a collection fake that exposes `.table()`**

```js
import assert from "node:assert/strict";
import { Mongo } from "./orm/mongo.js";

const fakeBuilder = { kind: "builder" };

const fakeClient = {
  db(dbName) {
    return {
      collection(collectionName) {
        return {
          dbName,
          collectionName,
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

const builder = Mongo.table("users");

assert.equal(builder, fakeBuilder);

// test cleanup
Mongo.setClient(null);
Mongo.setDbName(null);
```

### **Why this is the correct fake**

`Mongo.table(name)` does not build the builder itself. It resolves a collection first, then calls `.table()` on that returned collection.

---

## **4.5 Integration-test the real runtime with `MongoClient`**

Unit tests are enough for resolution behavior. Use integration tests for real CRUD, cursor, and builder semantics.

```js
import assert from "node:assert/strict";
import { MongoClient, Mongo } from "./index.js";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_test").connect();

try {
  const users = Mongo.get("users");

  await users.insertOne({ email: "integration@example.com", active: true });

  const doc = await users.findOne({ email: "integration@example.com" });

  assert.equal(doc.email, "integration@example.com");
  assert.equal(doc.active, true);
} finally {
  await client.close();
}
```

### **Use integration tests for**

* real collection CRUD
* builder result shape
* `_id` mutation behavior on inserts
* database-command flows
* interaction with the actual pool/client stack

---

## **4.6 Keep shared-state tests isolated**

Because `Mongo` uses class-wide state, tests should avoid leaking configuration between cases.

### **Safer patterns**

* prefer per-call `{ client, dbName }` overrides when possible
* keep `Mongo.setClient(...)` / `Mongo.setDbName(...)` setup local to one test
* clear those shared values after the test when you used them directly

### **Extra caution when mixing `Model` and `Mongo` in the same test process**

`Mongo` can fall back to `Model._client` and `Model._dbName`.

That means a test may appear to “work” even when `Mongo` itself was not wired directly, because the model layer is still configured.

> **Warning**
>
> If a test is supposed to prove `Mongo` wiring specifically, do not let `Model` state accidentally satisfy the fallback path.

---

# **5. Safe Refactoring Boundaries for Maintainers**

This section is for teams maintaining RawMongo itself, or wrapping it internally.

## **5.1 Behaviors that should be treated as contract-level**

Changing any of these would be behavior-changing, even if method names stayed the same.

| Behavior                                                                 | Why it matters                               |
| ------------------------------------------------------------------------ | -------------------------------------------- |
| constructor returns a `Collection` instead of `this`                     | central public identity of the module        |
| `Mongo.collection(name, options)` accepts per-call `client` and `dbName` | primary explicit-override path               |
| `Mongo.get(name)` has no options argument                                | current shortcut semantics                   |
| `Mongo.db(name)` returns explicit-db access                              | important distinction from constructor path  |
| `Mongo.table(name)` is raw-builder access                                | callers rely on raw, not hydrated, semantics |
| missing-client errors use visible strings                                | externally observable behavior               |
| constructor path falls back to `"test"` when no db name resolves         | visible default behavior                     |

## **5.2 Behaviors that are important but better treated as implementation detail**

These exist today, but application code should avoid coupling to them directly.

| Detail                                               | Current status                                                           |   |                                                      |
| ---------------------------------------------------- | ------------------------------------------------------------------------ | - | ---------------------------------------------------- |
| direct access to `Mongo._client`                     | internal storage detail                                                  |   |                                                      |
| direct access to `Mongo._dbName`                     | internal storage detail                                                  |   |                                                      |
| fallback through `Model._client` and `Model._dbName` | important integration detail, but not a good app-level dependency target |   |                                                      |
| truthiness-based fallback via `                      |                                                                          | ` | current behavior; changing it would alter edge cases |
| imported `Collection` symbol in `mongo.js`           | not the actual construction path                                         |   |                                                      |

> **Note**
>
> A refactor may change *how* `Mongo` gets its downstream object, but it should not change *what* the public API returns.

---

## **5.3 Refactors that are usually safe**

These can be changed internally without changing the module’s public role, as long as outward behavior stays the same.

* reorganizing comments and section layout
* changing internal helper structure
* removing unused imports
* tightening internal naming
* changing how setters store values, as long as later resolution behaves the same
* changing the internal way `Mongo.table(name)` reaches a `QueryBuilder`, as long as it still yields the same raw-builder semantics

---

## **5.4 Refactors that are behavior-changing**

These would alter real runtime expectations.

* making the constructor return `this`
* making `Mongo.table(name)` model-aware by default
* making `Mongo.db(name)` silently use `Mongo._dbName` instead of explicit-db semantics
* forwarding arbitrary constructor option keys into downstream collection creation
* removing the current missing-client error behavior
* changing raw `Mongo` access to run validation or hydration automatically

> **Warning**
>
> These are not “just internal cleanups.” They would materially change how callers reason about the module.

---

# **6. Anti-Patterns and Better Replacements**

## **6.1 Common anti-pattern table**

| Anti-pattern                                                    | Why it is risky                                             | Better replacement                                                              |
| --------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `Mongo.setDbName(tenantDb)` inside request handling             | mutates shared process-wide state                           | `Mongo.collection(name, { client, dbName: tenantDb })`                          |
| assuming `Mongo.table("users")` returns model instances         | raw builder path has no model class                         | `User.query()`                                                                  |
| using raw `Mongo` writes where validation/defaults are required | bypasses model path                                         | `User.create()` / `user.save()`                                                 |
| repeatedly calling `Mongo.get("users")` in a hot loop           | unnecessary repeated handle resolution                      | hoist the collection once                                                       |
| relying on `Mongo.table(...).cache(...)` for caching            | raw builder has no injected cache engine                    | use a model-backed builder when caching matters                                 |
| matching only one missing-client error string everywhere        | `db()` has a different message from constructor-style paths | assert by path, not assumption                                                  |
| testing `Mongo` only through a fully real driver stack          | harder to isolate resolution behavior                       | use tiny fake clients for unit tests and real client only for integration tests |

---

## **6.2 “Looks fine, but is wrong” examples**

### **Wrong mental model**

```js
const mongo = new Mongo("users");
mongo.setDbName("admin");
```

Why it is wrong:

* `mongo` is not a `Mongo` instance
* the returned value is a collection

### **Correct**

```js
Mongo.setDbName("admin");
const users = Mongo.get("users");
```

or, better for scoped access:

```js
const users = Mongo.collection("users", {
  client,
  dbName: "admin"
});
```

---

### **Wrong tool for validation-sensitive writes**

```js
await Mongo.get("users").insertOne(payload);
```

Why it is wrong for that job:

* no model validation
* no model defaults application

### **Correct when model behavior is required**

```js
await User.create(payload);
```

---

### **Wrong assumption about builder result shape**

```js
const user = await Mongo.table("users").where("active", true).first();
console.log(user instanceof User); // do not assume this
```

### **Correct expectation**

```js
const rawUser = await Mongo.table("users").where("active", true).first();
const hydratedUser = await User.query().where("active", true).first();
```

---

# **7. Recommended Team Standard**

A compact team standard for this module can be as simple as this:

## **7.1 Suggested policy**

1. bootstrap through `MongoClient.connect()`
2. use `Mongo.get(name)` for ordinary raw collection access
3. use `Mongo.collection(name, { client, dbName })` for scoped overrides
4. use `Mongo.db(name)` only for explicitly database-level work
5. use `Mongo.table(name)` only when raw fluent querying is actually desired
6. switch to `Model` immediately when validation, hydration, or model cache behavior matters

## **7.2 Why this works**

It aligns call sites with the real module boundaries and avoids the most common confusion points:

* shared state misuse
* accidental raw writes
* incorrect builder expectations
* over-coupling to implementation details

---

# **8. Final Chapter Summary**

`Mongo` is easy to maintain and easy to test precisely because it is narrow. The safest way to use it as a team is to preserve that narrowness in your conventions:

* treat it as a resolver, not a wrapper
* test resolution behavior with tiny fakes
* test CRUD and builder semantics with real integration tests
* use explicit per-call overrides when scope matters
* reserve model paths for model behavior
* do not build application logic around internal static fields or accidental fallback behavior

That keeps `Mongo` useful for what it actually is: a small, predictable raw-access facade over the deeper RawMongo stack.

Reply: “Begin Chapter 11” to continue.
