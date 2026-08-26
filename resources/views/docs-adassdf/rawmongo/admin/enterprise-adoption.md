---
title: Enterprise Adoption Guide 
description: CHAPTER 12 — Enterprise Adoption Guide & Team Conventions
section: rawmongo-admin
docPath: 1.x/rawmongo/admin/enterprise-adoption
category: Enterprise Adoption Guide 
# chapter: 1
sourceFile: src/rawmongo/driver/admin.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Why This Chapter Exists**

`Admin` is public and intentionally small. RawMongo exports it from the package root, `Db.admin()` returns `new Admin(this)`, and the class mostly forwards into `MongoClient.executeCommand(...)` rather than implementing a separate runtime of its own. That is exactly why teams should standardize *how* they use it: not every administrative-looking task belongs on `Admin`, not every validation path should go through `Admin.validateCollection()`, and not every raw reply should leave your service boundary unchanged.

The goal of this chapter is simple: give your team a consistent, source-backed way to decide when to use `Admin`, when to prefer adjacent APIs, and how to wrap the module so application code stays readable and predictable over time.

---

### **2. The Golden Path for Application Teams**

The best long-term pattern is to treat `Admin` as a **readable façade**, not as the one place where all privileged or operational behavior must live. RawMongo already distributes command routing by scope: `Admin` handles explicit server-level helpers, `Db.command()` stays database-scoped, `Db.runCommand()` is just an alias for `command()`, `Collection.validate()` stays collection-scoped, and several collection-level helpers already call the admin database directly with fully qualified namespaces when that fits the operation better.

#### **Recommended default surface**

| Need                                                    | Preferred API                                                                   | Why                                                                  |
| ------------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Server liveness / build / status / database listing     | `db.admin().ping()`, `buildInfo()`, `serverStatus()`, `listDatabases()`         | Fixed wrappers already exist and route to `'admin'`                  |
| Arbitrary database-scoped command                       | `db.command(command, options)` or `db.runCommand(command, options)`             | Targets `db.databaseName` directly                                   |
| Collection validation                                   | `collection.validate(options)`                                                  | Keeps collection and database scope explicit                         |
| Validation with strict payload/options separation       | `db.command({ validate: name }, options)`                                       | Avoids `Admin.validateCollection()` option-merging behavior          |
| Collection-scoped sharding or query-analyzer admin work | `collection.getShardVersion()`, `analyzeShardKey()`, `configureQueryAnalyzer()` | These helpers already compute the namespace and call `'admin'`       |
| Db-level admin-context utilities                        | `db.renameCollection()`, `db.getLogComponents()`, `db.setLogLevel()`            | These already live on `Db` and already target `'admin'` where needed |

That recommendation table follows the source directly: the fixed `Admin` wrappers all go through `command()` and therefore target `'admin'`; `Db.command()` calls `executeCommand(this.databaseName, ...)`; `runCommand()` aliases `command()`; `Collection.validate()` executes on the parent database; collection sharding helpers call `executeCommand("admin", ...)`; and `Db` itself already contains admin-context helpers such as `renameCollection()`, `getLogComponents()`, and `setLogLevel()` instead of routing everything through `Admin`.

> **Tip**
> Standardize by **scope**, not by class name. A method being “admin-like” does not automatically mean it belongs on `Admin`.

---

### **3. Team Convention #1 — Prefer a Small Internal Admin Service**

Because `Admin` returns raw replies and delegates execution into the shared client path, most production applications benefit from one internal wrapper that does three things consistently:

1. chooses the right RawMongo surface
2. normalizes raw command replies into your app’s own shape
3. keeps session ownership and cleanup outside route handlers or controllers

#### **Example: internal operational wrapper**

```js picker
import { MongoClient } from "#rawmongo";

export class MongoAdminService {
  constructor(client) {
    this.client = client;
  }

  admin(dbName) {
    return this.client.db(dbName).admin();
  }

  async health(dbName) {
    const reply = await this.admin(dbName).ping();
    return { ok: reply?.ok === 1 };
  }

  async metadata(dbName) {
    const admin = this.admin(dbName);

    const [buildInfo, serverStatus] = await Promise.all([
      admin.buildInfo(),
      admin.serverStatus(),
    ]);

    return { buildInfo, serverStatus };
  }

  async listDatabases(dbName = "admin") {
    const reply = await this.admin(dbName).listDatabases();
    return reply?.databases || [];
  }
}
```

This pattern does **not** change RawMongo’s behavior. It simply gives your application a consistent place to interpret the raw replies that `Admin` returns. That is useful because `Admin` itself does not normalize those results; it forwards to `executeCommand()`, and `executeCommand()` returns the result from `conn.command(...)` unchanged after attaching `$db` and any session metadata needed for the call.

> **Warning**
> Keep `admin.command()` behind trusted internal code. In source, it is a direct escape hatch to `executeCommand('admin', ...)`, not a policy layer or validation layer.

---

### **4. Team Convention #2 — Do Not Make `Admin.validateCollection()` Your Default Validation Path**

`Admin.validateCollection()` is public, but it is also the biggest source of confusion in the module. It builds `{ validate: collectionName, ...options }` and executes that command against `this.db.databaseName`, not forced `'admin'`. That means it behaves differently from the other `Admin` wrappers, and it also means an `options.validate` key overrides the first method argument because of the spread order.

For team-wide application code, the safer defaults are:

* `collection.validate(options)` when you already have a collection handle
* `db.command({ validate: name }, options)` when you need strict separation between command-body fields and execution options

#### **Preferred validation wrapper**

```js picker
export async function validateCollection(client, dbName, collectionName, options = {}) {
  const db = client.db(dbName);

  return db.command(
    { validate: collectionName },
    options
  );
}
```

#### **Collection-scoped variant**

```js picker
export async function validateUsersCollection(client) {
  return client
    .db("app")
    .collection("users")
    .validate({ full: true });
}
```

These patterns match the real runtime more cleanly than forcing everything through `Admin`. `Collection.validate()` uses the collection name on the current database context, and `Db.command()` preserves the boundary between the command payload and the separate `options` object. `Admin.validateCollection()` does not preserve that boundary because it merges `...options` into the command body before also forwarding the same `options` object to `executeCommand()`.

> **Note**
> Reserve `admin.validateCollection()` for simple operational scripts where that exact behavior is acceptable and obvious.

---

### **5. Team Convention #3 — Let `Db` and `Collection` Own Their Own Admin-Context Helpers**

A common design mistake is to force every privileged call through `Admin`. RawMongo does not do that itself.

`Db` already owns some admin-context functionality directly: `renameCollection()` sends its command to `'admin'`, and `getLogComponents()` plus `setLogLevel()` also call `executeCommand('admin', ...)` from `Db` instead of from `Admin`. `Collection` does something similar for namespace-specific helpers such as `getShardVersion()`, `analyzeShardKey()`, and `configureQueryAnalyzer()`, which compute the full namespace and then call the admin database directly.

#### **Practical application rule**

Use the most local public surface that already models the job:

* `db.renameCollection(...)`
* `db.getLogComponents()`
* `db.setLogLevel(...)`
* `collection.getShardVersion()`
* `collection.analyzeShardKey(...)`
* `collection.configureQueryAnalyzer(...)`

That rule follows the shape of the driver itself. It keeps your code closer to the natural scope of the operation and avoids unnecessary indirection through a general-purpose admin façade.

---

### **6. Team Convention #4 — Use the ORM Escape Hatches Deliberately**

RawMongo’s `MongoClient.connect()` auto-links both `Model` and `Mongo` to the connected client and sets a default database name from the connection string path or `'test'`. That makes the ORM layer convenient, but it also means teams should be explicit about when they are dropping from ORM code into raw driver behavior.

Two public escape hatches matter most:

* `Mongo.db(name)` returns a raw `Db` instance
* `Model.native()` returns the raw cached driver `Collection` handle

#### **Example: bridging ORM code into driver/admin workflows**

```js picker
import { Mongo } from "#rawmongo";
import { User } from "#models/User.js";

// Raw Db access from the ORM side
const adminDb = Mongo.db("admin");
const pingReply = await adminDb.command({ ping: 1 });

// Raw Collection access from a model
const users = User.native();
const validationReply = await users.validate({ full: true });
```

This pattern is source-consistent. `Mongo.db(name)` returns `client.db(name)`, and `Model.native()` returns the model’s resolved raw collection handle. It is a good fit when your project uses models day-to-day but still needs occasional driver-level diagnostics or collection-level operational helpers.

> **Tip**
> Keep ORM escape-hatch usage in one place per subsystem. That makes it obvious where your code stops using model semantics and starts using raw driver semantics.

---

### **7. Code Review Checklist for `Admin`-Related Changes**

A compact review checklist keeps this module easy to use safely.

| Review question                                                 | Good sign                                                                                        | Red flag                                                   |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Is the chosen surface the right scope?                          | `Admin` for server helpers, `Db` for db-scoped commands, `Collection` for collection-scoped work | Everything routed through `admin.command()`                |
| Is the target database explicit where needed?                   | `client.db("app")...` before validation or db-scoped work                                        | relying on implicit URL db or `'test'` defaults            |
| Are raw replies normalized before leaving the service boundary? | internal wrapper converts raw replies into app-specific shapes                                   | route/controller returns raw admin replies directly        |
| Is `Admin.validateCollection()` being used intentionally?       | simple script, no broad `options` bag                                                            | mixed execution options and command-body fields            |
| Are internal helpers being avoided in app code?                 | public APIs like `db.admin()` and `db.command()`                                                 | `executeDbAdminCommand()` or direct internal command seams |
| Is session ownership clear?                                     | caller creates session, passes it deliberately, ends it explicitly                               | session created ad hoc and never ended                     |

Each row above is grounded in the driver shape: `Admin` is public and thin, `Db.command()` and `runCommand()` are db-scoped, the client injects session metadata and owns connection release, `ClientSession.endSession()` is explicit and best-effort, and `Db.executeDbAdminCommand()` is labeled internal/legacy in the source.

---

### **8. Stability Map for Team Standards**

#### **Public API your team can standardize on**

| Surface                            | Status      | Why                                        |
| ---------------------------------- | ----------- | ------------------------------------------ |
| `Admin` export                     | ✅ Confirmed | package root exports it                    |
| `db.admin()`                       | ✅ Confirmed | official factory returns `new Admin(this)` |
| fixed `Admin` wrappers             | ✅ Confirmed | implemented directly in `admin.js`         |
| `db.command()` / `db.runCommand()` | ✅ Confirmed | public db-scoped command path              |
| `collection.validate()`            | ✅ Confirmed | public collection-scoped validation        |
| `Model.native()` / `Mongo.db()`    | ✅ Confirmed | public ORM escape hatches                  |

These are all ordinary exported or public methods in the codebase and are appropriate places to build team conventions around.

#### **Important internal machinery your team should understand but not treat as the main API**

| Surface                        | Status                            | Why                                                                   |
| ------------------------------ | --------------------------------- | --------------------------------------------------------------------- |
| `MongoClient.executeCommand()` | Not the main public contract here | internal seam that adds `$db`, session fields, and connection release |
| `Db.executeDbAdminCommand()`   | Internal / legacy                 | source labels it that way explicitly                                  |

Those internal seams matter for understanding behavior, but they are not the cleanest application-level surfaces to standardize on. `executeCommand()` is where session and transaction fields are attached, and `executeDbAdminCommand()` exists mainly as an adjacent helper, not as the preferred façade for ordinary app code.

#### **Comment-level guidance that should not override runtime truth**

⚠️ **Needs care during reviews:** the header comment in `admin.js` says commands are always executed against `'admin'`, but `validateCollection()` is an explicit exception in executable code. Team conventions should follow the executed line, not the older comment text.

---

### **9. Final Guidance**

For most teams, the best long-term standard is this:

* use `db.admin()` for readable server-level one-shot commands
* use `db.command()` or `db.runCommand()` for database-scoped commands
* use `collection.validate()` for routine collection validation
* use ORM escape hatches only when you intentionally need raw driver semantics
* keep raw `admin.command()` behind internal wrappers, not at user-input boundaries

That guidance matches the real structure of RawMongo: `Admin` is public and useful, but it is only one node in a larger driver surface that already models database, collection, session, and ORM escape-hatch behavior in more specific places.