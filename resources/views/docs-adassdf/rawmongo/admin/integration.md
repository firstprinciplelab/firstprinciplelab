---
title: Integration Points, Adjacent APIs & Non-Stable Internals
description: CHAPTER 9 — Integration Points, Adjacent APIs & Non-Stable Internals
section: rawmongo-admin
docPath: 1.x/rawmongo/admin/integration
category: Integration
chapter: 1
sourceFile: src/rawmongo/driver/admin.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Exists**

`Admin` is public, but it is not the only place where RawMongo expresses administrative behavior. The package root exports `Admin` alongside `MongoClient`, `Db`, and `Collection`, and the class itself is intentionally tiny: constructor, one generic `command()` method, five fixed wrappers, and the `validateCollection()` special case. In practice, serious usage almost always involves adjacent driver surfaces such as `Db.command()`, `Collection.validate()`, `MongoClient.watch()`, and the shared `executeCommand()` pipeline below them.

This chapter documents those boundaries directly from code, so you can choose the right entry point instead of treating `Admin` as the home for every “admin-ish” task in RawMongo.

---

### **2. Where `Admin` Sits in the Driver Graph**

The actual object graph is straightforward:

```text picker
MongoClient
  ├─ db(name) ───────────────► Db
  │                             ├─ admin() ─────────────► Admin
  │                             ├─ command()/runCommand()
  │                             ├─ watch()/aggregate()
  │                             ├─ getLogComponents()/setLogLevel()
  │                             └─ collection(name) ───► Collection
  │                                                       ├─ validate()
  │                                                       ├─ watch()
  │                                                       └─ sharding admin helpers
  ├─ watch() ─────────────────► ChangeStream (cluster-wide)
  └─ startSession() ──────────► ClientSession
```

`db.admin()` returns `new Admin(this)`, `Db.command()` targets `this.databaseName`, `Collection.execute()` also targets `this.db.databaseName`, and `MongoClient.watch()` produces a `ChangeStream` rather than an `Admin` helper. Those are distinct public paths with different scopes, even though many of them eventually converge on `MongoClient.executeCommand()`.

> **Tip**
> Think in terms of **scope first**: server, database, collection, or stream. Once scope is clear, the right RawMongo entry point is usually obvious.

---

### **3. Choosing the Right Adjacent API**

The most useful way to understand `Admin` is by contrast.

| Job                                       | Best entry point                                                                  | Why                                                        |
| ----------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Fixed server metadata or liveness command | `db.admin()` / `admin.ping()` / `admin.serverStatus()`                            | Clear server-level intent                                  |
| Arbitrary database-scoped command         | `db.command()` or `db.runCommand()`                                               | Targets the current database directly                      |
| Collection validation                     | `collection.validate()`                                                           | Makes collection scope explicit                            |
| Collection sharding/query-analyzer helper | `collection.getShardVersion()` / `analyzeShardKey()` / `configureQueryAnalyzer()` | Already issues admin-targeted commands with full namespace |
| Continuous change monitoring              | `client.watch()` / `db.watch()` / `collection.watch()`                            | Returns a `ChangeStream`, not a one-shot command reply     |
| Db-level diagnostics that must hit admin  | `db.getLogComponents()` / `db.setLogLevel()` / `db.renameCollection()`            | These already execute against `'admin'` outside `Admin`    |

That matrix is not conceptual guesswork. It comes directly from the source: `Admin.command()` hard-codes `'admin'`; `Db.command()` uses `this.databaseName`; `Db.runCommand()` is an alias for `command()`; `Collection.validate()` builds `{ validate: this.collectionName, ...options }` and executes on the current database; collection sharding helpers call `client.executeCommand("admin", ...)`; and the three `watch()` entry points all build `ChangeStream` instances rather than command replies.

---

### **4. `Admin` vs `Db`: Same Client, Different Scope**

`Db` is the closest neighboring API to `Admin`, but it is not just a factory for it. `Db.command()` forwards commands to the current database, `admin()` returns `new Admin(this)`, and `executeDbAdminCommand()` exists as a separate helper explicitly labeled “Internal/Legacy.” That label matters: it tells you the public abstraction is `db.admin()`, not the lower helper.

That same file also shows an important design boundary: some admin-context operations live on `Db`, not on `Admin`. `renameCollection()` directly calls `this.client.executeCommand('admin', cmd)`, and the diagnostics helpers `getLogComponents()` and `setLogLevel()` also call `executeCommand('admin', ...)` from `Db` itself. In other words, RawMongo does **not** funnel every admin-database operation through the `Admin` class. `Admin` is a convenience façade, not the exclusive owner of all admin-database traffic.

#### **Practical rule**

Use `Admin` when you want readable server-command helpers. Use `Db` when the operation is primarily database-scoped, already lives on `Db`, or needs db-local semantics such as `command()`, `runCommand()`, `watch()`, or `aggregate()`.

> **Warning**
> `Db.executeDbAdminCommand()` is visible, but the file itself labels it internal/legacy. Application code should prefer `db.admin()` unless there is a very specific reason not to.

---

### **5. `Admin` vs `Collection`: Validation and Collection-Level Admin Work**

`Collection` already exposes a cleaner validation path than `Admin.validateCollection()` when you have a collection handle in hand. `Collection.validate()` builds `{ validate: this.collectionName, ...options }` and sends it through `Collection.execute()`, which targets `this.db.databaseName`. That keeps the scope explicit: you are validating a specific collection on its parent database, not performing a vaguely “admin-like” action from the `Admin` helper.

That distinction matters because `Admin.validateCollection()` is the unusual method in `admin.js`: it lives on `Admin`, but it does **not** force the `'admin'` database. Instead it builds `{ validate: collectionName, ...options }` and calls `this.db.client.executeCommand(this.db.databaseName, cmd, options)`. Functionally, that makes it much closer to `Collection.validate()` or `Db.command({ validate: ... })` than to `admin.ping()` or `admin.serverStatus()`.

`Collection` also owns several collection-scoped helpers that still hit the admin database directly: `getShardVersion()`, `analyzeShardKey()`, and `configureQueryAnalyzer()` all call `this.client.executeCommand("admin", ...)` and build fully qualified namespace strings from `dbName` and `collectionName`. This is another reminder that admin-database usage in RawMongo is distributed by scope, not centralized exclusively inside `Admin`.

#### **Practical rule**

If you already have a `Collection`, prefer:

```js picker
await collection.validate();
```

over:

```js picker
await collection.db.admin().validateCollection(collection.collectionName);
```

The first form matches the actual scope more clearly and aligns with how `Collection` already models other collection-local operations.

---

### **6. `Admin` vs Streaming APIs**

`Admin` is strictly request/response. In `admin.js`, every operational method is an async method returning a single command reply, and the class defines no event surface, no iterator protocol, and no streaming lifecycle. `ChangeStream`, by contrast, extends `EventEmitter`, supports both `.on('change', ...)` and async iteration, and exposes `close()` as part of its runtime contract.

RawMongo gives you three distinct streaming scopes:

* `Collection.watch()` returns `new ChangeStream(this, ...)`
* `Db.watch()` returns `new ChangeStream(this, ...)`
* `MongoClient.watch()` returns `new ChangeStream(this, ...)` for cluster-wide scope

The `ChangeStream` implementation then decides how to initialize the underlying cursor. For collection parents it uses collection aggregation; for `Db` parents it builds an `AggregationCursor` against `${databaseName}.1`; and for `MongoClient` parents it sets `allChangesForCluster = true` and uses `'admin.1'`. That exact `'admin.1'` detail is useful for understanding the implementation, but it belongs to `ChangeStream` internals, not to the public API contract of `Admin`.

#### **Use the right abstraction**

```js picker
const admin = db.admin();
const status = await admin.serverStatus(); // one reply

const stream = client.watch();
stream.on("change", change => {
  console.log(change); // ongoing stream
});
```

Those are different tools for different workloads. `Admin` is not a streaming interface, and `watch()` is not a command wrapper.

---

### **7. Shared Internal Machinery Behind All of This**

The most important internal dependency behind `Admin` is `MongoClient.executeCommand()`. That method acquires a pooled connection, clones the command into `finalCommand`, appends `$db`, injects session and transaction metadata when `options.session` is present, calls `conn.command(finalCommand, options)`, and releases the connection in a `finally` block. `Admin`, `Db`, and `Collection` all rely on that same pipeline instead of implementing transport logic separately.

`ClientSession` also uses that same admin-command pathway for transaction control and teardown. `commitTransaction()` and `abortTransaction()` both call `executeCommand("admin", ...)`, and `endSession()` sends `endSessions` to `"admin"` with `{ session: null }`. So when you pass `{ session }` through an `Admin` call, you are participating in the same session-aware machinery that already powers transaction lifecycle methods elsewhere in the driver.

> **Note**
> This is why `Admin` stays small. The “real” execution semantics—pooling, `$db`, `lsid`, transaction fields, connection release—are shared infrastructure, not logic duplicated in `admin.js`.

---

### **8. ORM Escape Hatches: How Higher Layers Reach Driver-Level Admin Work**

The ORM layer does not introduce its own `Admin` wrapper in the files inspected here. Instead, `MongoClient.connect()` auto-wires `Model` and `Mongo` to the connected client and also sets a default database name from the connection string path or `'test'`. That means ORM code is expected to descend into driver-level `Db` or `Collection` surfaces when it needs lower-level behavior.

The two main escape hatches are explicit in code:

* `Mongo.db(name)` returns a `Db` instance
* `Model.native()` returns the cached raw driver `Collection` handle

That gives ORM consumers direct access to the same adjacent APIs discussed above:

```js picker
const adminDb = Mongo.db("admin");
await adminDb.command({ ping: 1 });

const users = User.native();
await users.validate();
```

The first example drops to a raw `Db`; the second drops to a raw `Collection`. In the inspected ORM files, that is the supported route into admin-adjacent driver features, rather than a separate ORM-specific `Admin` façade.

---

### **9. Stable Surface vs Important Internals**

#### **Public and stable enough to document as API**

| Surface                                                | Why it matters                                     |
| ------------------------------------------------------ | -------------------------------------------------- |
| `Admin` export and `db.admin()`                        | Official public admin façade                       |
| `db.command()` / `db.runCommand()`                     | Public db-scoped command path                      |
| `collection.validate()`                                | Public collection-scoped validation                |
| `client.watch()` / `db.watch()` / `collection.watch()` | Public streaming/change-monitoring entry points    |
| `Mongo.db(name)` / `Model.native()`                    | Public ORM escape hatches into raw driver surfaces |

Those are all directly exported or exposed as ordinary public methods in the files inspected here.

#### **Important internal machinery, but not the main public abstraction for this module**

| Internal detail                                    | Why to know it                                 | Why not to couple to it                                                         |
| -------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------- |
| `MongoClient.executeCommand()`                     | Explains `$db`, session injection, and cleanup | It is explicitly described as an internal method used by `Db` and `Collection`  |
| `Db.executeDbAdminCommand()`                       | Explains old admin dispatch path               | The file labels it internal/legacy                                              |
| `ChangeStream` namespace details like `'admin.1'`  | Explains cluster watch behavior                | That is an implementation detail of streaming setup, not an `Admin` API promise |
| Comment debate inside `Admin.validateCollection()` | Explains why validation behaves differently    | Comments are not the stable contract; the executed code is                      |

That distinction is the safest way to read the source: public methods define the module contract; internal helpers and implementation comments explain behavior but should not be treated as promises RawMongo can never change.

> **Warning**
> The `validateCollection()` comment block is explanatory, not normative. The stable fact is the executed line: it calls `executeCommand(this.db.databaseName, cmd, options)`.

---

### **10. Summary**

`Admin` is best understood as one public node in a larger administrative graph, not as the sole center of it. `Db` owns db-scoped commands and several admin-context utilities, `Collection` owns collection-local validation and some admin-database sharding helpers, `MongoClient` owns cluster-wide streaming and shared command execution, `ClientSession` sends its own admin commands for transaction control, and the ORM layer reaches all of this by exposing raw `Db` and `Collection` escape hatches.

The practical takeaway is simple:

* choose `Admin` for readable server-level one-shot commands
* choose `Db` when the scope is database-level
* choose `Collection` when the scope is collection-level
* choose `watch()` when the workload is continuous rather than one-shot
* treat `executeCommand()`, `executeDbAdminCommand()`, and raw namespace details as explanatory internals rather than the stable public contract of `driver/admin.js`
