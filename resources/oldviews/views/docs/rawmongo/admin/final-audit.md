---
title: Final Audit
description: CHAPTER 13 — Final Audit, Decision Checklist & Closing Summary
section: rawmongo-admin
docPath: 1.x/rawmongo/admin/final-audit
category: Final Audit
chapter: 1
sourceFile: src/rawmongo/driver/admin.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. The One-Page Truth About `driver/admin.js`**

`Admin` is a public RawMongo driver helper, exported both from `driver/admin.js` and from the package root. Its actual runtime shape is deliberately small: it stores a `Db` reference, routes `command()` to `this.db.client.executeCommand('admin', ...)`, exposes five fixed server-level wrappers, and includes one deliberate exception, `validateCollection()`, which executes against `this.db.databaseName` instead of forced `'admin'`. The class does not manage authentication, pooling, retries, redaction, events, or cleanup by itself. Those behaviors live in adjacent layers such as `Db`, `MongoClient.executeCommand()`, and `ClientSession`.

That means the safest final mental model is:

```text picker
Admin = readable command façade
Db     = database-scoped command hub
Client = execution / pooling / session machinery
Session = transaction + teardown state
```

Everything in the module makes more sense once you keep those ownership boundaries separate.

---

### **2. Canonical Decision Matrix**

Use this table as the final “which API should I reach for?” reference.

| You need to…                                                                       | Preferred API                                                                                     | Why                                                                              |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| run a readable server-level one-shot command                                       | `db.admin().ping()` / `buildInfo()` / `serverStatus()` / `listDatabases()` / `replSetGetStatus()` | These are the fixed public wrappers on `Admin`                                   |
| run an arbitrary command on the current database                                   | `db.command(command, options)` or `db.runCommand(command, options)`                               | `Db.command()` is db-scoped, and `runCommand()` is its alias                     |
| validate a specific collection from a collection handle                            | `collection.validate(options)`                                                                    | Keeps collection and database scope explicit                                     |
| validate a collection with strict separation between payload and execution options | `db.command({ validate: name }, options)`                                                         | Avoids `Admin.validateCollection()` merging `...options` into the command body   |
| run collection-level admin-context helpers                                         | `collection.getShardVersion()`, `analyzeShardKey()`, `configureQueryAnalyzer()`                   | These already compute the full namespace and execute on `'admin'` directly       |
| access raw driver surfaces from the ORM side                                       | `Model.native()` or `Mongo.db(name)`                                                              | These are the supported ORM escape hatches into raw `Collection` or `Db` objects |

> **Tip**
> Scope wins over naming. A task feeling “administrative” does not automatically make `Admin` the best API.

---

### **3. Source-Proven Invariants**

These are the rules the code actually enforces.

| Invariant                                                                                                 | Status      | Why it matters                                                                      |
| --------------------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------- |
| `Admin` is public API                                                                                     | ✅ Confirmed | Exported from the package root                                                      |
| `db.admin()` returns `new Admin(this)`                                                                    | ✅ Confirmed | Factory path is on `Db`, not on `MongoClient`                                       |
| `Admin.command()` always targets `'admin'`                                                                | ✅ Confirmed | Hard-coded in the method body                                                       |
| `buildInfo()`, `serverStatus()`, `ping()`, `listDatabases()`, and `replSetGetStatus()` are fixed wrappers | ✅ Confirmed | Each delegates to `command()` with a fixed command document                         |
| `validateCollection()` is db-scoped, not admin-scoped                                                     | ✅ Confirmed | It calls `executeCommand(this.db.databaseName, ...)`                                |
| `validateCollection()` merges `...options` into the command body                                          | ✅ Confirmed | That can blur payload vs execution options                                          |
| Raw replies are returned unchanged                                                                        | ✅ Confirmed | `Admin` forwards into `executeCommand()`, which returns the command result directly |
| Session fields are injected below `Admin`                                                                 | ✅ Confirmed | `MongoClient.executeCommand()` adds `$db`, `lsid`, and transaction fields           |
| Transaction state mutation happens below `Admin`                                                          | ✅ Confirmed | First transactional command flips `session.isStartingTransaction` to `false`        |
| `Admin` owns no resources that need closing                                                               | ✅ Confirmed | Cleanup belongs to `MongoClient.close()` and `ClientSession.endSession()`           |

---

### **4. What Teams Should Lock In As Policy**

#### **4.1 Safe default policy**

A simple, stable team policy looks like this:

* use `Admin` only for clear server-level helpers
* use `Db.command()` for arbitrary db-scoped commands
* use `Collection.validate()` for normal collection validation
* treat `admin.command()` as an internal escape hatch, not a user-input boundary
* normalize raw replies before they leave your service boundary

#### **4.2 Validation policy**

For validation specifically, prefer:

```js picker
await db.command({ validate: "users" }, { session });
```

or:

```js picker
await db.collection("users").validate({ full: true });
```

over:

```js picker
await db.admin().validateCollection("users", { session, full: true });
```

The first two choices keep scope and option handling clearer. The third is public and valid, but it is also the one path that merges `options` into the command body before forwarding the same `options` object to `executeCommand()`.

> **Warning**
> `options.validate` overrides the `collectionName` argument inside `Admin.validateCollection()` because of the spread order in the implementation.

---

### **5. Final Review Checklist for This Module**

Before approving changes to `driver/admin.js`, verify all of the following.

| Check                                                                                          | Why                                                                                                                     |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `Admin` is still exported at the package root                                                  | Keeps the public contract intact                                                                                        |
| `db.admin()` still returns an `Admin` instance                                                 | Preserves the documented factory path                                                                                   |
| fixed wrappers still target `'admin'`                                                          | Core module behavior depends on it                                                                                      |
| `validateCollection()` semantics were not changed accidentally                                 | It is the file’s main exception and sharp edge                                                                          |
| `MongoClient.executeCommand()` still adds `$db` and releases the connection in `finally`       | `Admin` depends on this for correct execution and cleanup                                                               |
| session framing still injects `lsid`, transaction fields, and first-command `startTransaction` | Transaction-aware behavior depends on it                                                                                |
| `endSession()` remains explicit and best-effort                                                | `Admin` does not own session teardown                                                                                   |
| adjacent APIs still exist where they should                                                    | `Db.command()`, `Collection.validate()`, `Model.native()`, and `Mongo.db()` are part of the practical integration story |

---

### **6. Closing Summary**

`driver/admin.js` is one of RawMongo’s clearest examples of a good thin wrapper.

It does **not** try to be a second client, a policy engine, or a general-purpose admin framework. It gives you:

* one public `Admin` class
* one `db.admin()` factory
* a small set of readable server-level wrappers
* a single db-scoped validation exception
* full reuse of the shared `MongoClient` and `ClientSession` machinery underneath

The final decision rule is simple:

> Use `Admin` when your intent is explicitly **server-level**.
> Use `Db` when your intent is **database-level**.
> Use `Collection` when your intent is **collection-level**.
> Drop into `Model.native()` or `Mongo.db()` only when you intentionally need the raw driver surface from ORM code.

That is the stable, source-backed contract of RawMongo’s `driver/admin.js`.
