---
title: Contract Tests
description: CHAPTER 15 — Contract Tests, Conformance Suite & Upgrade Safeguards
section: rawmongo-admin
docPath: 1.x/rawmongo/admin/contract-tests
category: Contract Tests
chapter: 1
sourceFile: src/rawmongo/driver/admin.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Why This Chapter Exists**

By this point, the public API and runtime behavior of `driver/admin.js` are clear. The next practical question is what should be treated as the **executable contract** of the module: the set of behaviors that should be locked down in tests so future refactors do not silently change public semantics. That matters here because `Admin` is publicly exported from the package root, `Db.admin()` is the intended factory, and nearly all runtime behavior is implemented as thin routing over `MongoClient.executeCommand(...)`. Small edits can therefore change real public behavior even when the file still looks “simple.”

This chapter treats `admin.js` as a contract surface, not just as a source file. The goal is to show which behaviors should never change silently, which neighboring modules those tests protect, and which implementation details should **not** be over-constrained in CI.

---

### **2. What Counts as the Contract**

The public contract of this module is smaller than the surrounding driver stack, but it is still specific enough to test directly.

| Contract surface     | What should stay stable                                                                                 | Why it matters                          |
| -------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Root export          | `Admin` remains exported from the package root                                                          | import stability for users              |
| Factory path         | `Db.admin()` returns `new Admin(this)`                                                                  | idiomatic construction path             |
| Core routing         | `Admin.command()` targets `'admin'`                                                                     | defines admin-database semantics        |
| Fixed wrappers       | `buildInfo()`, `serverStatus()`, `ping()`, `listDatabases()`, `replSetGetStatus()` remain thin wrappers | readable public API                     |
| Validation exception | `validateCollection()` targets `this.db.databaseName` and merges `...options` into the command body     | main behavioral exception in the module |
| Result handling      | `Admin` returns raw command replies                                                                     | callers may rely on passthrough shape   |

That table is not based on comments alone. It comes directly from the exported surface in `index.js`, the `Db.admin()` factory, the `Admin` method bodies, and the fact that `executeCommand()` returns the underlying command result after adding `$db` and any session/transaction metadata.

> **Warning**
> Do not treat the comments as the primary contract when they disagree with the executable code. `admin.js` says commands are always executed against `'admin'`, but `validateCollection()` is the deliberate runtime exception. `db.js` also contains a stale comment above `admin()` that says it returns a `Db` instance for the `'admin'` database, while the method actually returns an `Admin` instance. The tests should lock the runtime behavior, not the comment wording.

---

### **3. Recommended Conformance Tests**

#### **3.1 Factory and export tests**

The first contract to lock down is construction. `Admin` is public at the package root, and `Db.admin()` is the intended factory. A small regression here would break every higher-level usage pattern in the docs.

```js picker
import test from "node:test";
import assert from "node:assert/strict";
import { Admin, MongoClient } from "#rawmongo";

test("Db.admin() returns an Admin bound to the same Db", () => {
  const client = new MongoClient("mongodb://127.0.0.1:27017/app");
  const db = client.db("app");
  const admin = db.admin();

  assert.ok(admin instanceof Admin);
  assert.equal(admin.db, db);
});
```

This test protects two source-level guarantees: `Admin` must stay exported, and `Db.admin()` must keep returning `new Admin(this)` instead of some other wrapper or a second `Db` object.

---

#### **3.2 Fixed routing tests**

Every fixed wrapper in `Admin` is just a readable shortcut over `command()`, and `command()` always routes to `'admin'`. Those wrappers should therefore be tested as a family, not as unrelated methods.

```js picker
import test from "node:test";
import assert from "node:assert/strict";
import { Admin } from "#rawmongo";

test("fixed Admin wrappers route to the admin database", async () => {
  const calls = [];

  const db = {
    databaseName: "app",
    client: {
      async executeCommand(dbName, command, options) {
        calls.push({ dbName, command, options });
        return { ok: 1 };
      }
    }
  };

  const admin = new Admin(db);

  await admin.buildInfo();
  await admin.serverStatus();
  await admin.ping();
  await admin.listDatabases();
  await admin.replSetGetStatus();

  assert.deepEqual(calls, [
    { dbName: "admin", command: { buildInfo: 1 }, options: {} },
    { dbName: "admin", command: { serverStatus: 1 }, options: {} },
    { dbName: "admin", command: { ping: 1 }, options: {} },
    { dbName: "admin", command: { listDatabases: 1 }, options: {} },
    { dbName: "admin", command: { replSetGetStatus: 1 }, options: {} },
  ]);
});
```

This is the cleanest unit-level regression guard for the wrapper family because the file itself proves those exact command bodies and that exact target database.

---

#### **3.3 `validateCollection()` must be tested separately**

`validateCollection()` is the one public method that breaks the normal `Admin` routing pattern. It does **not** call `command()`. Instead it builds a local command object, spreads `...options` into it, and executes that command against `this.db.databaseName`. That is the sharp edge most likely to be “cleaned up” incorrectly during a refactor, so it deserves its own dedicated test block.

```js picker
import test from "node:test";
import assert from "node:assert/strict";
import { Admin } from "#rawmongo";

test("validateCollection targets the parent Db name, not 'admin'", async () => {
  const calls = [];

  const db = {
    databaseName: "app",
    client: {
      async executeCommand(dbName, command, options) {
        calls.push({ dbName, command, options });
        return { ok: 1 };
      }
    }
  };

  const admin = new Admin(db);
  await admin.validateCollection("users", { full: true });

  assert.deepEqual(calls[0], {
    dbName: "app",
    command: { validate: "users", full: true },
    options: { full: true }
  });
});
```

A second test should lock the spread-order behavior explicitly:

```js picker
test("validateCollection allows options.validate to override the first argument", async () => {
  let seen;

  const db = {
    databaseName: "app",
    client: {
      async executeCommand(dbName, command, options) {
        seen = { dbName, command, options };
        return { ok: 1 };
      }
    }
  };

  const admin = new Admin(db);
  await admin.validateCollection("users", { validate: "shadowed", full: true });

  assert.equal(seen.dbName, "app");
  assert.deepEqual(seen.command, { validate: "shadowed", full: true });
});
```

These tests are not overreaching. They assert exactly what the method body does today: db-scoped routing and merged options, including the override behavior created by `{ validate: collectionName, ...options }`.

> **Tip**
> Write validation tests with an explicit database name such as `client.db("app")`. `MongoClient.db()` otherwise falls back to the database in the connection string path or `"test"`, which can make a correct validation test look wrong if the setup is implicit.

---

### **4. Execution-Seam Tests**

The next layer to lock down is not `Admin` itself, but the shared execution seam it depends on: `MongoClient.executeCommand()`. This method is where `$db`, session metadata, transaction fields, connection acquisition, and connection release actually happen. `Admin` only routes into it.

#### **4.1 Connected-client requirement**

The exact error string is part of the observable behavior of every `Admin` method, because they all end up in `executeCommand()`.

```js picker
import test from "node:test";
import assert from "node:assert/strict";
import { MongoClient } from "#rawmongo";

test("Admin operations require a connected client", async () => {
  const client = new MongoClient("mongodb://127.0.0.1:27017/app");

  await assert.rejects(
    () => client.db("app").admin().ping(),
    /Client must be connected before running operations/
  );
});
```

---

#### **4.2 `$db` injection and connection release**

A good seam test should verify both the outgoing command shape and the cleanup guarantee in `finally`. This is one of the few places where it is reasonable to stub the client’s internal pool directly, because the goal is to test `executeCommand()` itself. The method is explicitly documented in source as an internal method used by `Db` and `Collection`, so this should live in a focused integration-style test file, not be treated as the main public testing surface.

```js picker
import test from "node:test";
import assert from "node:assert/strict";
import { MongoClient } from "#rawmongo";

test("executeCommand injects $db and releases the acquired connection", async () => {
  const sent = [];
  let released = false;

  const client = new MongoClient("mongodb://127.0.0.1:27017/app");

  client.s.pool = {
    async acquire() {
      return {
        async command(doc) {
          sent.push(doc);
          return { ok: 1 };
        }
      };
    },
    release() {
      released = true;
    }
  };

  await client.db("app").admin().ping();

  assert.deepEqual(sent[0], { ping: 1, $db: "admin" });
  assert.equal(released, true);
});
```

A companion failure-path test is worth keeping too:

```js picker
test("connection release still happens when the command throws", async () => {
  let released = false;

  const client = new MongoClient("mongodb://127.0.0.1:27017/app");

  client.s.pool = {
    async acquire() {
      return {
        async command() {
          throw new Error("boom");
        }
      };
    },
    release() {
      released = true;
    }
  };

  await assert.rejects(() => client.db("app").admin().ping(), /boom/);
  assert.equal(released, true);
});
```

The source basis for this is direct: `executeCommand()` always acquires a connection, builds `finalCommand = { ...command, $db: dbName }`, and then releases the connection in `finally` regardless of success or failure.

---

#### **4.3 Session and transaction framing**

`Admin` does not implement session logic, but public `Admin` calls can still mutate transaction state indirectly because `executeCommand()` handles session injection and clears `session.isStartingTransaction` after the first transactional command. That is worth testing once at the seam layer.

```js picker
import test from "node:test";
import assert from "node:assert/strict";
import { MongoClient } from "#rawmongo";

test("first transactional Admin command gets startTransaction, later ones do not", async () => {
  const sent = [];
  const client = new MongoClient("mongodb://127.0.0.1:27017/app");

  client.s.pool = {
    async acquire() {
      return {
        async command(doc) {
          sent.push(doc);
          return { ok: 1 };
        }
      };
    },
    release() {}
  };

  const session = client.startSession();
  session.startTransaction();

  const admin = client.db("app").admin();

  await admin.ping({ session });
  await admin.serverStatus({ session });

  assert.equal(sent[0].$db, "admin");
  assert.ok("lsid" in sent[0]);
  assert.ok("txnNumber" in sent[0]);
  assert.equal(sent[0].autocommit, false);
  assert.equal(sent[0].startTransaction, true);

  assert.equal(sent[1].$db, "admin");
  assert.ok("lsid" in sent[1]);
  assert.ok("txnNumber" in sent[1]);
  assert.equal(sent[1].autocommit, false);
  assert.equal(sent[1].startTransaction, undefined);
});
```

This test protects the exact interaction between `ClientSession.startTransaction()` and `MongoClient.executeCommand()`: startTransaction sets `inTransaction`, increments `txnNumber`, and sets `isStartingTransaction = true`, while the first command carries `startTransaction: true` and clears that flag afterward.

---

### **5. Cross-Module Regression Guards**

`Admin` does not exist in isolation. Several adjacent APIs help explain what should and should not be treated as a change to the `Admin` contract.

#### **5.1 Keep `Db.command()` and `Db.runCommand()` database-scoped**

`Db.command()` calls `executeCommand(this.databaseName, ...)`, and `runCommand()` is just an alias to `command()`. If a refactor accidentally routes those through `'admin'`, it would not just break `Db`; it would also make the difference between `Admin` and `Db` meaningless.

#### **5.2 Keep `Collection.validate()` as the clearer adjacent validation API**

`Collection.validate()` builds `{ validate: this.collectionName, ...options }` and executes it through the collection’s current database context. That is the most natural adjacent API for collection-scoped validation, and it is an important comparison point for `Admin.validateCollection()`. If both APIs changed at once, you could easily miss a routing regression in the `Admin` method.

#### **5.3 Do not assume `Admin` is the only path to `'admin'`**

`Db.getLogComponents()` and `Db.setLogLevel()` call `executeCommand('admin', ...)` directly from `Db`, and collection-level helpers such as `getShardVersion()`, `analyzeShardKey()`, and `configureQueryAnalyzer()` also call `'admin'` directly from `Collection`. That means a good compatibility suite should verify the routing matrix of the wider driver, not just the methods on `Admin` itself.

#### **5.4 Keep `Db.executeDbAdminCommand()` secondary**

`Db.executeDbAdminCommand()` exists, but the file labels it “Internal/Legacy helper.” That is a strong signal that your primary public regression tests should target `db.admin()` and `Admin`, not this helper.

---

### **6. What Not to Over-Constrain**

The best conformance suites are strict about behavior and relaxed about irrelevant implementation details.

#### **Do not lock comment text**

The comments in `admin.js` and `db.js` already lag behind the runtime in a couple of places. Test the executable semantics, not the prose above them.

#### **Do not snapshot private pool structure as public API**

Using `client.s.pool` is fine for focused seam tests of `executeCommand()`, but it is still an internal structure. Keep those tests small and purpose-built. The public contract is the observable behavior of commands, not the shape of `this.s`.

#### **Do not treat every admin-context operation as part of `Admin`**

Some admin-database traffic belongs on `Db` or `Collection` because that is the natural scope of the operation. A change there is not automatically a change to the `Admin` public contract, though it may still belong in the broader RawMongo compatibility suite.

---

### **7. CI Strategy for Safe Refactors**

A practical CI layout for this module usually works best in three layers.

| Layer                            | Purpose                                 | Typical tests                                                                         |
| -------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------- |
| Fast unit tests                  | Lock the `Admin` surface directly       | export, factory, wrapper routing, validation exception                                |
| Seam tests                       | Lock shared execution semantics once    | `$db`, connection release, session injection, first-transaction flag                  |
| Cross-module compatibility tests | Protect neighboring routing assumptions | `Db.runCommand()`, `Collection.validate()`, direct admin helpers on `Db`/`Collection` |

That split maps cleanly to the source layout: `index.js` and `db.js` define the public construction path, `admin.js` defines the wrapper contract, `mongo_client.js` defines the execution seam, and `session.js` plus `collection.js` define the most important neighboring behaviors.

A good release checklist for changes in this area is short:

* did any method’s target database change?
* did `validateCollection()` stop merging `...options` into the command body?
* did raw results stop passing through unchanged?
* did first-command transaction framing change?
* did a db-scoped adjacent API unexpectedly become admin-scoped, or vice versa?

> **✅ Confirmed**
> These are real observable contracts in the current source.
> **⚠️ Needs care during refactors**
> Comments and helper placement can change without changing semantics, so the test suite should target behavior, not file aesthetics.

---

### **8. Summary**

The right way to protect `driver/admin.js` is not to over-test every line. It is to lock the few public behaviors that actually matter:

* `Admin` stays publicly exported
* `Db.admin()` stays the primary factory
* wrapper methods keep routing to `'admin'`
* `validateCollection()` remains the explicit db-scoped exception
* `Admin` continues returning raw command replies
* session and transaction framing continue to happen below `Admin`, in `MongoClient.executeCommand()` and `ClientSession`

That gives you a compact, durable conformance suite: strict where the module is public, careful where the module depends on shared internals, and explicit about the one place where the implementation intentionally breaks its own top-level comment.
