---
title: Migration Playbooks 
description: CHAPTER 19 — Migration Playbooks & Compatibility Refactors
section: rawmongo-admin
docPath: 1.x/rawmongo/admin/migration-playbooks
category: Migration Playbooks
chapter: 1
sourceFile: src/rawmongo/driver/admin.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Purpose of This Chapter**

This chapter shows how to migrate code **to** and **from** `Admin` without changing runtime behavior accidentally. That matters because `Admin` is public, root-exported, and intentionally thin: the class stores a `Db` reference, routes `command()` to the `'admin'` database, exposes fixed wrappers, and treats `validateCollection()` as a db-scoped exception. The package root re-exports `Admin`, and `Db.admin()` returns `new Admin(this)`, so both direct imports and factory-based usage are valid public entry points.

Migration work around this module is usually about **scope preservation**:

```text picker
server-level command     -> Admin
database-level command   -> Db.command()
collection-level command -> Collection
shared execution         -> MongoClient.executeCommand()
```

The safest migration rule is simple: change syntax only when the target database, command body, option forwarding, and raw reply behavior stay the same.

---

### **2. Migration Invariants**

Before rewriting any call site, keep these invariants fixed.

| Invariant                                                                  | Source-backed behavior                                                                                                                                                  |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Admin.command(command, options)` targets `'admin'`                        | It calls `this.db.client.executeCommand('admin', command, options)` directly.                                                                                           |
| Fixed wrappers are only named shortcuts                                    | `buildInfo()`, `serverStatus()`, `ping()`, `listDatabases()`, and `replSetGetStatus()` each call `command()` with a fixed command document.                             |
| `validateCollection()` is the exception                                    | It builds `{ validate: collectionName, ...options }` and executes against `this.db.databaseName`.                                                                       |
| `Db.command()` is database-scoped                                          | It calls `this.client.executeCommand(this.databaseName, command, options)`.                                                                                             |
| `Collection.validate()` is collection-scoped                               | It builds `{ validate: this.collectionName, ...options }` and executes through the collection’s parent database context.                                                |
| `executeCommand()` adds `$db`, session fields, and releases the connection | The client builds `finalCommand = { ...command, $db: dbName }`, injects session/transaction metadata, returns the raw result, and releases the connection in `finally`. |

> **Warning**
> Do not migrate based only on method names. Migrate based on the target database and command shape.

---

### **3. Playbook 1 — Replace Raw Admin Commands with Named `Admin` Wrappers**

#### **Before**

```js picker
const reply = await client
  .db("app")
  .admin()
  .command({ ping: 1 });
```

#### **After**

```js picker
const reply = await client
  .db("app")
  .admin()
  .ping();
```

#### **Why this migration is safe**

`ping()` is implemented as `return this.command({ ping: 1 }, options)`, and `command()` sends the command to `'admin'`. The result stays raw; only readability changes.

##### **Safe wrapper replacements**

| Raw call                                 | Preferred wrapper          |
| ---------------------------------------- | -------------------------- |
| `admin.command({ buildInfo: 1 })`        | `admin.buildInfo()`        |
| `admin.command({ serverStatus: 1 })`     | `admin.serverStatus()`     |
| `admin.command({ ping: 1 })`             | `admin.ping()`             |
| `admin.command({ listDatabases: 1 })`    | `admin.listDatabases()`    |
| `admin.command({ replSetGetStatus: 1 })` | `admin.replSetGetStatus()` |

> **Tip**
> This is the cleanest migration category because target database, command document, options forwarding, and return shape all remain equivalent.

---

### **4. Playbook 2 — Replace `Db.executeDbAdminCommand()` with `db.admin().command()`**

`Db.executeDbAdminCommand()` exists, but the source labels it as an internal/legacy helper. Its behavior is simple: it calls `this.client.executeCommand('admin', command, options)`. `Admin.command()` calls the same target database through the same client command path.

#### **Before**

```js picker
const result = await db.executeDbAdminCommand(
  { ping: 1 },
  { session }
);
```

#### **After**

```js picker
const result = await db.admin().command(
  { ping: 1 },
  { session }
);
```

#### **Why this migration is safe**

Both paths route to `'admin'`, both pass `options` to the client layer, and both return the raw result from `executeCommand()`. The `Admin` form is clearer because `db.admin()` is the public factory for the `Admin` helper.

> **Note**
> This migration does not change session behavior. Session metadata is attached below both call sites by `MongoClient.executeCommand()`.

---

### **5. Playbook 3 — Do Not Migrate Database-Scoped Commands to `Admin`**

Not every raw command belongs on `Admin`. `Db.command()` targets `this.databaseName`, while `Admin.command()` targets `'admin'`. Rewriting one into the other changes the database that receives the command.

#### **Unsafe migration**

```js picker
// Before: db-scoped
await db.command({ listCollections: 1 });

// After: NOT equivalent
await db.admin().command({ listCollections: 1 });
```

#### **Why this is unsafe**

The first call sends `{ listCollections: 1 }` to `db.databaseName`. The second sends the same command body to `'admin'`. That is a semantic change, not a cleanup.

#### **Keep this instead**

```js picker
await db.command({ listCollections: 1 });
```

or, when RawMongo already has a higher-level helper:

```js picker
const collections = await db.collections();
```

`Db.collections()` uses a db-scoped command and maps returned collection info into `Collection` instances.

> **Warning**
> A command document alone is not enough to determine equivalence. The target database is part of the behavior.

---

### **6. Playbook 4 — Migrate Validation Carefully**

Validation is the most dangerous migration area because there are three nearby APIs:

1. `admin.validateCollection(name, options)`
2. `db.command({ validate: name }, options)`
3. `collection.validate(options)`

They are similar, but not identical.

#### **6.1 From `admin.validateCollection()` to `Db.command()`**

##### **Before**

```js picker
await db.admin().validateCollection("users", {
  full: true,
  session
});
```

##### **After**

```js picker
await db.command(
  { validate: "users", full: true },
  { session }
);
```

##### **Why this migration may be better**

`Admin.validateCollection()` merges every key from `options` into the command body and also passes the same `options` object to the execution layer. `Db.command()` keeps command payload and execution options separate.

#### **6.2 From `admin.validateCollection()` to `collection.validate()`**

##### **Before**

```js picker
await db.admin().validateCollection("users", { full: true });
```

##### **After**

```js picker
await db.collection("users").validate({ full: true });
```

##### **Why this migration is often clearer**

`Collection.validate()` builds `{ validate: this.collectionName, ...options }` and executes through the collection’s database context. That matches collection-scoped intent more directly than reaching through `Admin`.

#### **6.3 What not to preserve by accident**

This behavior is real:

```js picker
await db.admin().validateCollection("users", {
  validate: "orders"
});
```

The outgoing command validates `"orders"` because the spread comes after `validate: collectionName`.

Do **not** preserve that behavior unless a test proves the application depends on it. A safer migration strips `validate` from the options bag:

```js picker
const { validate, session, ...commandFields } = options;

await db.command(
  { validate: "users", ...commandFields },
  session ? { session } : {}
);
```

> **Tip**
> Treat `Admin.validateCollection()` migrations as behavioral changes unless you explicitly verify target database, command body, and option separation.

---

### **7. Playbook 5 — Replace Direct `executeCommand('admin', ...)` in Application Code**

`MongoClient.executeCommand()` is the shared execution seam. It adds `$db`, session metadata, transaction fields, and connection cleanup. It is important machinery, but application code is usually clearer when it uses `Admin`, `Db`, or `Collection` public surfaces instead.

#### **Before**

```js picker
const result = await client.executeCommand("admin", { serverStatus: 1 });
```

#### **After**

```js picker
const result = await client.db("app").admin().serverStatus();
```

#### **When this is safe**

This is safe when:

* the original target db was exactly `'admin'`
* the command body matches one of the fixed wrappers
* the caller expects a raw reply
* options forwarding stays equivalent

`serverStatus()` is a direct wrapper for `{ serverStatus: 1 }`, and `command()` sends to `'admin'`.

#### **When not to do it**

Do not replace direct `executeCommand(dbName, command, options)` with `Admin` if `dbName` is not `'admin'`. In that case, use `Db.command()` or `Collection` helpers instead.

---

### **8. Playbook 6 — Preserve Session Semantics During Refactors**

Session behavior does not live in `Admin`, but `Admin` calls can trigger it because `options` are forwarded to `executeCommand()`. When `options.session` is present, the client injects `lsid`; if the session is in a transaction, it also injects `txnNumber`, `autocommit: false`, and first-command `startTransaction: true`, then clears `session.isStartingTransaction`.

#### **Before**

```js picker
await db.executeDbAdminCommand({ ping: 1 }, { session });
```

#### **After**

```js picker
await db.admin().ping({ session });
```

#### **Why this is safe**

Both paths ultimately call `executeCommand('admin', ..., { session })`, so session injection remains in the same lower layer.

#### **Refactor test**

```js picker
const session = client.startSession();
session.startTransaction();

await db.admin().ping({ session });
await db.admin().serverStatus({ session });
```

The first command in the transaction receives `startTransaction: true`; the second does not, because the client clears `session.isStartingTransaction` after first use.

> **Warning**
> A migration that drops `{ session }` changes behavior even if the command body and target database stay the same.

---

### **9. Playbook 7 — Preserve Raw Reply Expectations**

`Admin` methods return raw replies. `MongoClient.executeCommand()` returns the result from `conn.command(finalCommand, options)`, and `Admin` does not normalize it.

#### **Unsafe migration**

```js picker
// Before
const reply = await admin.ping();

// After: changes return contract
const ok = (await admin.ping()).ok === 1;
return ok;
```

That transformation may be useful, but it is no longer a pure RawMongo API migration. It changes the application-level contract from raw object to boolean.

#### **Safe wrapper migration**

```js picker
async function pingRaw(client) {
  return client.db("app").admin().ping();
}

async function pingHealth(client) {
  const reply = await pingRaw(client);
  return { ok: reply?.ok === 1 };
}
```

Keep raw driver wrappers and normalized application outputs separate.

---

### **10. Compatibility Table: Common Refactors**

| Refactor                                                                              | Safe?               | Reason                                                                              |
| ------------------------------------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------- |
| `admin.command({ ping: 1 })` → `admin.ping()`                                         | ✅ Yes               | Same command, same target, same raw return.                                         |
| `db.executeDbAdminCommand(cmd, opts)` → `db.admin().command(cmd, opts)`               | ✅ Usually           | Both target `'admin'`; the old helper is marked internal/legacy.                    |
| `db.command(cmd)` → `db.admin().command(cmd)`                                         | ❌ Usually no        | Changes target from `db.databaseName` to `'admin'`.                                 |
| `client.executeCommand("admin", { listDatabases: 1 })` → `db.admin().listDatabases()` | ✅ Yes               | Same target and command body.                                                       |
| `admin.validateCollection(name, opts)` → `db.command({ validate: name }, opts)`       | ⚠️ Review           | Better option separation, but command body may differ if `opts` had command fields. |
| `admin.validateCollection(name, opts)` → `collection.validate(opts)`                  | ⚠️ Review           | Scope is clearer, but `opts.validate` override behavior may differ by intent.       |
| `admin.ping()` → custom `{ ok: reply.ok === 1 }` helper                               | ⚠️ App-layer change | Useful normalization, but not the same return contract.                             |
| Removing `{ session }` during a cleanup                                               | ❌ No                | Drops session/transaction metadata injection.                                       |

---

### **11. Automated Migration Checks**

A simple static review can catch the riskiest rewrites.

#### **11.1 Flag database-scoped commands moved to `Admin`**

Search for diffs where this pattern appears:

```diff picker
- db.command(command, options)
+ db.admin().command(command, options)
```

This is not a safe mechanical refactor because it changes the target database from `db.databaseName` to `'admin'`.

#### **11.2 Flag broad options passed to `validateCollection()`**

Search for:

```js picker
validateCollection(name, options)
validateCollection(name, req.body)
validateCollection(name, config)
```

The broader the second argument, the higher the risk, because `validateCollection()` spreads all option keys into the command body.

#### **11.3 Flag removed sessions**

Search for changes like:

```diff picker
- await admin.ping({ session });
+ await admin.ping();
```

That removes `lsid` injection and any transaction metadata attached by `executeCommand()`.

#### **11.4 Flag changed return shapes**

Search for wrapper functions that used to return raw replies and now return booleans, arrays, or summaries. That can be good application design, but it should be reviewed as an API-level change because `Admin` itself returns raw replies.

---

### **12. Migration Test Template**

Use this test structure when migrating admin-related code.

```js picker
import assert from "node:assert/strict";

function fakeDb(databaseName = "app") {
  const calls = [];

  return {
    calls,
    db: {
      databaseName,
      client: {
        async executeCommand(dbName, command, options) {
          calls.push({ dbName, command, options });
          return { ok: 1 };
        }
      }
    }
  };
}

const { db, calls } = fakeDb("app");
const admin = db.admin ? db.admin() : null;
```

For direct `Admin` testing:

```js picker
import { Admin } from "./src/rawmongo/index.js";

const { db, calls } = fakeDb("app");
const admin = new Admin(db);

await admin.ping({ comment: "health" });

assert.deepEqual(calls[0], {
  dbName: "admin",
  command: { ping: 1 },
  options: { comment: "health" }
});
```

For validation:

```js picker
await admin.validateCollection("users", { full: true });

assert.deepEqual(calls[0], {
  dbName: "app",
  command: { validate: "users", full: true },
  options: { full: true }
});
```

These tests lock the two most important migration facts: standard wrappers target `'admin'`, while `validateCollection()` targets the parent database.

---

### **13. Release Notes Template for Admin Migrations**

When a release changes application code around `Admin`, the release note should state the scope clearly.

```md
### RawMongo Admin command refactor

- Replaced `db.executeDbAdminCommand({ ping: 1 })` with `db.admin().ping()`.
- Target database remains `admin`.
- Return shape remains the raw command reply.
- Session options are still forwarded unchanged.
- No change to validation behavior.
```

For validation migrations, be more explicit:

```md
### Collection validation refactor

- Replaced `db.admin().validateCollection("users", options)` with
  `db.command({ validate: "users", ...commandFields }, executionOptions)`.
- Validation still targets the `app` database.
- Command-body fields and execution options are now separated.
- `options.validate` no longer overrides the collection name.
```

That last line is important: removing the override behavior may be exactly the right cleanup, but it is still a behavior change from the implementation of `Admin.validateCollection()`.

---

### **14. Summary**

Most migrations involving `driver/admin.js` are safe when they preserve four things:

1. target database
2. command document
3. options/session forwarding
4. raw reply shape

`Admin` makes server-level one-shot commands easier to read, but it does not replace `Db.command()` for database-scoped operations or `Collection.validate()` for collection-scoped validation. The safest migration path is to use `Admin` where the source already models server-level intent, keep db-scoped commands on `Db`, keep collection-scoped operations on `Collection`, and treat `validateCollection()` as the special case that always deserves review.
