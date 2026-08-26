---
title: Reference Appendix & Compatibility Notes
description: CHAPTER 8 — Reference Appendix & Compatibility Notes
section: rawmongo-admin
docPath: 1.x/rawmongo/admin/reference
category: Reference
# chapter: 1
sourceFile: src/rawmongo/driver/admin.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Purpose of This Appendix**

This chapter is the compact, source-grounded reference appendix for `driver/admin.js`. It collects the exact method map, target-database rules, option-forwarding behavior, visible error strings, ownership boundaries, and adjacent APIs that matter when you need a fast, reliable answer without re-reading the full chapter set.

The key source-level takeaway remains unchanged:

* `Admin` is a **public driver helper**
* most methods route to the **`admin`** database
* `validateCollection()` is the **explicit exception**
* the real execution path lives in `Db`, `MongoClient.executeCommand()`, and `ClientSession`

---

### **2. Module Identity**

#### **2.1 File and layer**

| Property      | Value                                                                 |
| ------------- | --------------------------------------------------------------------- |
| File          | `src/rawmongo/driver/admin.js`                                        |
| Layer         | Driver-facing administrative helper                                   |
| Primary role  | Send server/admin commands through an existing `Db` and `MongoClient` |
| Runtime style | Thin façade over the lower driver command pipeline                    |

#### **2.2 Public export status**

`Admin` is exported from `driver/admin.js` and re-exported from the package root alongside `MongoClient`, `Db`, and `Collection`. That makes it part of the public driver surface, not a file-private helper. The intended construction path is `db.admin()`, which returns `new Admin(this)`, but direct construction is also public because the class itself is exported.

#### **✅ Confirmed**

* `Admin` is a public export
* `db.admin()` returns an `Admin` instance
* the package root re-exports `Admin`

---

### **3. Exact Public Signatures**

| API                             | Signature                                                | Returns           | Stable? |
| ------------------------------- | -------------------------------------------------------- | ----------------- | ------- |
| `new Admin(db)`                 | `constructor(db)`                                        | `Admin` instance  | Public  |
| `admin.command(...)`            | `async command(command, options = {})`                   | `Promise<Object>` | Public  |
| `admin.buildInfo(...)`          | `async buildInfo(options = {})`                          | `Promise<Object>` | Public  |
| `admin.serverStatus(...)`       | `async serverStatus(options = {})`                       | `Promise<Object>` | Public  |
| `admin.ping(...)`               | `async ping(options = {})`                               | `Promise<Object>` | Public  |
| `admin.listDatabases(...)`      | `async listDatabases(options = {})`                      | `Promise<Object>` | Public  |
| `admin.replSetGetStatus(...)`   | `async replSetGetStatus(options = {})`                   | `Promise<Object>` | Public  |
| `admin.validateCollection(...)` | `async validateCollection(collectionName, options = {})` | `Promise<Object>` | Public  |

#### **3.1 Return-shape rule**

Every public operational method returns the raw command reply object from the lower driver path. `Admin` does **not** wrap replies in custom result classes, and it does **not** return `this` for chaining.

> **Note**
> `ping()` is not a boolean helper.
> `listDatabases()` is not just an array helper.
> `serverStatus()` is not normalized.
> All of them return raw replies.

---

### **4. Command Mapping Appendix**

#### **4.1 Public command matrix**

| Method                              | Exact base command               | Target DB              | Reply shape | Notes               |
| ----------------------------------- | -------------------------------- | ---------------------- | ----------- | ------------------- |
| `command(command, options)`         | caller-supplied object           | `'admin'`              | raw reply   | admin escape hatch  |
| `buildInfo(options)`                | `{ buildInfo: 1 }`               | `'admin'`              | raw reply   | fixed wrapper       |
| `serverStatus(options)`             | `{ serverStatus: 1 }`            | `'admin'`              | raw reply   | fixed wrapper       |
| `ping(options)`                     | `{ ping: 1 }`                    | `'admin'`              | raw reply   | fixed wrapper       |
| `listDatabases(options)`            | `{ listDatabases: 1 }`           | `'admin'`              | raw reply   | fixed wrapper       |
| `replSetGetStatus(options)`         | `{ replSetGetStatus: 1 }`        | `'admin'`              | raw reply   | fixed wrapper       |
| `validateCollection(name, options)` | `{ validate: name, ...options }` | `this.db.databaseName` | raw reply   | db-scoped exception |

#### **4.2 Most important exception**

`validateCollection()` does **not** call `this.command(...)`. It builds its own command document and executes it against `this.db.databaseName`, not forced `'admin'`.

#### **✅ Confirmed**

`validateCollection()` is the only public method in `admin.js` whose target database is determined by the parent `Db` object rather than the hard-coded `'admin'` database.

> **Warning**
> The file header comment says admin commands are always executed against `'admin'`, but the executable implementation of `validateCollection()` is an explicit exception. Follow the runtime code.

---

### **5. Target Database Decision Table**

| Starting point                      | Call                                | Effective target DB     |
| ----------------------------------- | ----------------------------------- | ----------------------- |
| `client.db("app").admin()`          | `admin.ping()`                      | `'admin'`               |
| `client.db("app").admin()`          | `admin.listDatabases()`             | `'admin'`               |
| `client.db("app").admin()`          | `admin.validateCollection("users")` | `'app'`                 |
| `client.db().admin()`               | `admin.validateCollection("users")` | URL DB name or `'test'` |
| `db.command({ validate: "users" })` | db-scoped command                   | `db.databaseName`       |
| `db.executeDbAdminCommand({...})`   | admin helper                        | `'admin'`               |

#### **5.1 Why `client.db()` defaults matter**

`MongoClient.db(dbName)` uses:

* the explicit `dbName` argument when provided
* otherwise, the database name parsed from the connection string path
* otherwise, `"test"`

That default behavior matters most for `validateCollection()`, because validation is parent-db scoped in this module.

> **Tip**
> If validation target matters, create the helper from an explicit database name:
> `client.db("app").admin()`.

---

### **6. Option Forwarding Appendix**

#### **6.1 Normal methods**

For `command()`, `buildInfo()`, `serverStatus()`, `ping()`, `listDatabases()`, and `replSetGetStatus()`:

* `options` default to `{}`
* `options` are passed unchanged to `MongoClient.executeCommand(...)`
* `options` are **not** merged into the command body by `Admin`

#### **6.2 `validateCollection()`**

`validateCollection()` is different:

```js picker
const cmd = {
  validate: collectionName,
  ...options
};

return this.db.client.executeCommand(this.db.databaseName, cmd, options);
```

That means:

* `options` are merged into the command body
* the same `options` are also passed as execution options
* `options.validate` overrides `collectionName` because the spread comes later

#### **6.3 Practical option matrix**

| Method family                  | `options` stay separate from command body? | `options.session` recognized? | Can `options` override command fields?                           |
| ------------------------------ | ------------------------------------------ | ----------------------------- | ---------------------------------------------------------------- |
| `command()` and fixed wrappers | Yes                                        | Yes, via client layer         | Only if the caller put those fields in the command object itself |
| `validateCollection()`         | No                                         | Yes, via client layer         | Yes                                                              |

> **Warning**
> `validateCollection()` is the easiest `Admin` method to misuse if you assume a clean separation between command payload and execution-only options.

---

### **7. Session & Transaction Appendix**

`Admin` does not implement session logic directly. It relies on `MongoClient.executeCommand()` and `ClientSession`.

#### **7.1 What the client layer adds**

For every command, the client layer builds:

```js picker
{ ...command, $db: dbName }
```

If `options.session` exists, it also attaches:

* `lsid`
* `txnNumber` when `session.inTransaction === true`
* `autocommit: false` when `session.inTransaction === true`
* `startTransaction: true` for the first transactional command only

#### **7.2 Session state owned elsewhere**

`ClientSession` owns:

* `inTransaction`
* `txnNumber`
* `isStartingTransaction`
* `hasEnded`
* `clusterTime`
* `operationTime`

It also owns transaction lifecycle methods:

* `startTransaction()`
* `commitTransaction()`
* `abortTransaction()`
* `withTransaction()`
* `endSession()`

#### **7.3 Important state mutation**

On the first command in a transaction, `MongoClient.executeCommand()` flips:

```js picker
session.isStartingTransaction = false
```

So while `Admin` does not mutate the `options` object, a referenced session object can be mutated indirectly during command execution.

#### **✅ Confirmed**

* session propagation exists
* transaction framing exists
* `Admin` does not own the session lifecycle

#### **⚠️ Needs verification at deployment level**

The code proves that session and transaction metadata are attached mechanically. It does **not** prove that every admin command is legal inside a MongoDB transaction on every deployment.

---

### **8. Visible Error Strings Appendix**

`Admin` itself does not define custom error classes or custom error messages. The visible messages come from lower layers.

#### **8.1 Errors visible from `MongoClient.executeCommand()`**

| Error text                                           | Source                         | Meaning                        |
| ---------------------------------------------------- | ------------------------------ | ------------------------------ |
| `Client must be connected before running operations` | `MongoClient.executeCommand()` | client has no initialized pool |

#### **8.2 Errors visible from `ClientSession`**

| Error text                        | Source                                       | Meaning                                          |
| --------------------------------- | -------------------------------------------- | ------------------------------------------------ |
| `Transaction already in progress` | `startTransaction()`                         | transaction started twice                        |
| `Session has ended`               | `startTransaction()`                         | transaction attempted after session end          |
| `No transaction in progress`      | `commitTransaction()` / `abortTransaction()` | transaction control called outside a transaction |

#### **8.3 Best-effort teardown behavior**

`endSession()` sends `endSessions` with `{ session: null }` and intentionally swallows teardown errors with `.catch(() => {})`.

> **Note**
> No visible end-session error does **not** mean the session-cleanup command succeeded. It means the implementation intentionally treats teardown as best effort.

---

### **9. Ownership & Cleanup Appendix**

#### **9.1 Ownership table**

| Concern                                 | Owned by                                             | `Admin` responsibility |
| --------------------------------------- | ---------------------------------------------------- | ---------------------- |
| Stored database reference               | `Admin`                                              | yes                    |
| Connection pool                         | `MongoClient`                                        | no                     |
| Per-command connection checkout/release | `MongoClient.executeCommand()`                       | no                     |
| Session lifecycle                       | `ClientSession`                                      | no                     |
| Transaction lifecycle                   | `ClientSession`                                      | no                     |
| Network transport                       | pool / connection / protocol layers                  | no                     |
| Resource shutdown                       | `MongoClient.close()` / `ClientSession.endSession()` | no                     |

### **9.2 Practical meaning**

`Admin` has no `close()` method because it owns nothing closeable. The only persistent state on the class is the stored `Db` reference.

#### **✅ Confirmed**

* `Admin` is lightweight
* `Admin` is not an `EventEmitter`
* `Admin` does not cache connections
* `Admin` does not manage teardown

---

### **10. Runtime & Compatibility Appendix**

#### **10.1 Runtime assumptions**

Although `admin.js` itself is small, its real execution path depends on the broader RawMongo driver stack:

* `MongoClient` extends `EventEmitter`
* the pool layer uses Node networking primitives
* connection and protocol handling live below the driver helper layer

That makes `Admin` a server-side driver helper in practice, not a standalone browser-oriented utility.

#### **10.2 Compatibility notes**

| Topic                                    | Status                         | Notes                                                |
| ---------------------------------------- | ------------------------------ | ---------------------------------------------------- |
| Public API                               | ✅ Confirmed                    | exported directly and re-exported at package root    |
| Event emitter support on `Admin`         | ✅ Confirmed: none              | `Admin` itself emits no events                       |
| Raw reply passthrough                    | ✅ Confirmed                    | replies are not normalized                           |
| Session-aware command dispatch           | ✅ Confirmed                    | handled in client layer                              |
| Transaction-aware command framing        | ✅ Confirmed                    | handled in client layer                              |
| Command legality across deployments      | ⚠️ Needs verification          | depends on server topology/privileges                |
| Standalone helper without driver runtime | ⚠️ Not supported by code shape | depends on `Db`, `MongoClient`, pool, protocol stack |

---

### **11. Adjacent APIs You May Need Instead**

`Admin` is not always the best adjacent API for every admin-like task.

#### **11.1 Use `Db.command()` when**

* the command is naturally database-scoped
* you want exact separation between command body and execution options
* you want to validate a collection without `validateCollection()`’s option-merging behavior

```js picker
await db.command({ validate: "users" }, { session });
```

#### **11.2 Use `Collection.validate()` when**

* you already hold a `Collection`
* the operation is naturally collection-scoped
* you want the validation call expressed at the collection layer

```js picker
await db.collection("users").validate();
```

#### **11.3 Treat `Db.executeDbAdminCommand()` as secondary**

`Db.executeDbAdminCommand()` exists, but the source labels it as an internal/legacy helper. It is useful for understanding the stack, not the primary public abstraction you should prefer over `db.admin()`.

> **Tip**
> The best default choices are:
>
> * `db.admin()` for readable server/admin helpers
> * `db.command()` for arbitrary db-scoped commands
> * `collection.validate()` for collection-scoped validation

---

### **12. Final At-a-Glance Checklist**

#### **✅ Confirmed**

* `Admin` is publicly exported
* `db.admin()` returns `new Admin(this)`
* most methods execute against `'admin'`
* `validateCollection()` executes against `this.db.databaseName`
* wrapper methods return raw replies
* `Admin` owns no resources requiring cleanup
* session metadata is attached in the client layer
* transaction framing is attached in the client layer

#### **⚠️ Needs verification**

* whether a given admin command is legal on a specific MongoDB deployment
* whether a given admin command is appropriate inside a transaction on that deployment

#### **🧪 Optional design guidance**

* prefer `Db.command()` when payload/options separation matters
* prefer explicit `client.db("name")` before validation to avoid accidental default-db targeting

---

### **13. Closing Summary**

`driver/admin.js` is intentionally small, and that simplicity is part of its design value. It gives RawMongo a readable public surface for administrative commands without re-implementing transport, pooling, or session logic. The appendix view of the module is straightforward:

* one stored `Db` reference
* one core admin command escape hatch
* five fixed admin wrappers
* one deliberate validation exception
* all real execution behavior inherited from the client/session stack

That is the stable mental shortcut to carry forward whenever you revisit this file.
