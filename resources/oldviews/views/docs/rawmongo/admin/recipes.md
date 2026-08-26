---
title: Recipes & Real-World Usage Patterns
description: CHAPTER 5 — Recipes & Real-World Usage Patterns
section: rawmongo-admin
docPath: 1.x/rawmongo/admin/recipes
category: Recipes
# chapter: 1
sourceFile: src/rawmongo/driver/admin.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter turns the `Admin` API into concrete operational patterns. `Admin` is public in two ways: you can obtain it from `db.admin()`, and it is also re-exported from the RawMongo package root. In both cases, the object is thin by design: it stores a `Db` reference and delegates command execution to the client layer. It does not normalize replies, and it does not own resources that need to be closed. A connected `MongoClient` is still required, because the underlying `executeCommand()` path throws `"Client must be connected before running operations"` when no pool is available.

All recipes below follow the same source-proven rules:

* `buildInfo()`, `serverStatus()`, `ping()`, `listDatabases()`, and `replSetGetStatus()` route to the `'admin'` database through `command()`.
* `validateCollection()` is the exception: it executes against `this.db.databaseName`, not forced `'admin'`, and it merges `options` into the command body before forwarding the same `options` object to the client layer.
* Session attachment is handled by `MongoClient.executeCommand()`, which adds `$db`, `lsid`, and transactional fields when a session is present.

> **Note**
> Every code sample here receives raw MongoDB command replies. `Admin` does not reshape them into driver-specific result classes.

---

### **2. Recipe 1 — Get an `Admin` Helper from a `Db`**

#### **Scenario**

You already have a connected `MongoClient`, and you want the normal, intended entry point for administrative commands.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const db = client.db("app");
  const admin = db.admin();

  console.log(admin);
} finally {
  await client.close();
}
```

#### **Explanation**

`db.admin()` returns `new Admin(this)`. It does **not** switch you into a separate `Db` object for the `admin` database. The `Admin` instance simply keeps a reference to the `Db` that created it, which is why later methods can access both `this.db.client` and `this.db.databaseName`.

> **Gotcha**
> You still need to connect the client first. `Admin` does not open the pool lazily, and the client command path throws `"Client must be connected before running operations"` if the pool is missing.

> **Best practice**
> Prefer `db.admin()` in application code. It keeps the relationship between the `Db` and the `Admin` helper obvious.

---

### **3. Recipe 2 — Construct `Admin` Directly from the Root Export**

#### **Scenario**

You want to wire `Admin` explicitly, for example in tests, dependency injection code, or a thin operational wrapper.

#### **Code**

```js picker
import { MongoClient, Admin } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const db = client.db("app");
  const admin = new Admin(db);

  console.log(admin.db === db); // true
} finally {
  await client.close();
}
```

#### **Explanation**

`Admin` is re-exported from the package root, so direct construction is part of the public surface. The constructor stores the `Db` reference exactly as provided; it does not clone or reinterpret it.

> **Gotcha**
> Direct construction does not add any behavior beyond what `db.admin()` already gives you.

> **Best practice**
> Use direct construction only when explicit object wiring improves clarity. For most app code, `db.admin()` remains the cleaner entry point.

---

### **4. Recipe 3 — Run a Liveness Check with `ping()`**

#### **Scenario**

You want a simple admin-path health probe that exercises the normal command pipeline.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const admin = client.db("app").admin();
  const reply = await admin.ping();

  console.log(reply);
} finally {
  await client.close();
}
```

#### **Explanation**

`ping()` is a thin wrapper for `this.command({ ping: 1 }, options)`, and `command()` sends that document to `executeCommand('admin', ...)`. The client layer then adds `$db: 'admin'`, acquires a pooled connection, sends the command, and releases the connection afterward.

> **Gotcha**
> `ping()` returns the raw server reply, not a boolean health flag. Your application decides how to interpret the reply object.

> **Best practice**
> Centralize health interpretation in one place in your app instead of scattering reply-shape assumptions across handlers.

---

### **5. Recipe 4 — Capture Build Metadata at Startup**

#### **Scenario**

You want a driver-native way to collect build metadata once the service has connected.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const admin = client.db("app").admin();
  const buildInfo = await admin.buildInfo();

  console.dir(buildInfo, { depth: null });
} finally {
  await client.close();
}
```

#### **Explanation**

`buildInfo()` is just a wrapper over `command({ buildInfo: 1 })`, so it follows the same admin-database execution path as `ping()`. No reply normalization happens in `admin.js`.

> **Gotcha**
> The wrapper improves readability, not semantics. The result is still whatever the server returned.

> **Best practice**
> Record build metadata during startup or diagnostics, not inside hot per-request paths.

---

### **6. Recipe 5 — Capture a Raw `serverStatus()` Snapshot**

#### **Scenario**

You need a full operational snapshot for diagnostics or support tooling.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const admin = client.db("app").admin();
  const status = await admin.serverStatus();

  console.dir(status, { depth: null });
} finally {
  await client.close();
}
```

#### **Explanation**

`serverStatus()` is a fixed wrapper around `{ serverStatus: 1 }` and routes through the same `command()` method as the other admin helpers. The client layer is responsible for actual dispatch and cleanup. `Admin` itself only builds the command and delegates it.

> **Gotcha**
> `Admin` does not filter or redact the reply object for you.

> **Best practice**
> Treat the reply as operational data. Log or expose it only through code paths that already have the right access controls.

---

### **7. Recipe 6 — List Databases Without Leaving the Driver Layer**

#### **Scenario**

You want a server-level database listing through the `Admin` helper instead of assembling an admin command manually.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const admin = client.db("app").admin();
  const reply = await admin.listDatabases();

  console.dir(reply, { depth: null });
} finally {
  await client.close();
}
```

#### **Explanation**

`listDatabases()` sends `{ listDatabases: 1 }` through `command()`, which forces the `'admin'` database target. RawMongo does not extract a `databases` array or reshape the result into a different abstraction at this layer.

> **Gotcha**
> The helper returns the raw command reply object, not a curated list structure.

> **Best practice**
> Normalize the reply in your own operational service layer when you need a stable internal shape for UI or API output.

---

### **8. Recipe 7 — Use `command()` as the Escape Hatch**

#### **Scenario**

You want the admin-database routing behavior, but you want to supply the command document yourself.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const admin = client.db("app").admin();
  const reply = await admin.command({ ping: 1 });

  console.log(reply);
} finally {
  await client.close();
}
```

#### **Explanation**

`command()` is the core primitive of the module. It sends your command object directly to `this.db.client.executeCommand('admin', command, options)`. That makes it the right escape hatch whenever the fixed wrappers are too narrow for your use case.

> **Gotcha**
> `command()` does not validate, sanitize, or allowlist command names. It is intentionally thin.

> **Best practice**
> Keep raw admin commands in a small operational module of your own, so privileged behavior stays easy to audit.

---

### **9. Recipe 8 — Query Replica Set Status When the Deployment Supports It**

#### **Scenario**

You want the built-in wrapper for replica-set status rather than issuing the command manually.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const admin = client.db("app").admin();
  const reply = await admin.replSetGetStatus();

  console.dir(reply, { depth: null });
} finally {
  await client.close();
}
```

#### **Explanation**

`replSetGetStatus()` is just another fixed wrapper that delegates to `command({ replSetGetStatus: 1 })`. The class does not inspect topology before sending it. It always forwards the command and leaves acceptance or rejection to the server side.

> **Gotcha**
> There is no local “replica-set only” guard in `Admin`. Errors from unsupported topologies or insufficient privileges will come from the server path, not from a pre-check in this file.

> **Best practice**
> Wrap this call in your own deployment-aware diagnostics code if your environments vary between standalone, replica set, and sharded setups.

---

### **10. Recipe 9 — Validate a Collection on the Current `Db` Context**

#### **Scenario**

You want to validate a collection, and you need the real runtime behavior of `validateCollection()` rather than assuming it behaves like the other admin wrappers.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const admin = client.db("app").admin();
  const reply = await admin.validateCollection("users");

  console.dir(reply, { depth: null });
} finally {
  await client.close();
}
```

#### **Explanation**

This is the most important special case in the whole module. `validateCollection()` does **not** go through `command()`. It builds a command object with:

```js picker
{ validate: collectionName, ...options }
```

and then calls:

```js picker
this.db.client.executeCommand(this.db.databaseName, cmd, options)
```

So the target database is the parent `Db` name (`"app"` in this example), not forced `'admin'`.

> **Gotcha**
> `options.validate` overrides the `collectionName` argument because the spread comes after `validate: collectionName`. That precedence is part of the implementation, not an edge-case guess.

> **Best practice**
> Make the parent database explicit before validation. `client.db("app").admin()` is clearer than relying on `client.db()` defaults, which fall back to the URL database or `"test"` when no database name is supplied.

---

### **11. Recipe 10 — Prefer `Db.command()` When You Need Clean Separation for Validation**

#### **Scenario**

You want to validate a collection on the current database, but you do **not** want execution options mixed into the command body.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db("app");
const session = client.startSession();

try {
  const reply = await db.command(
    { validate: "users" },
    { session }
  );

  console.dir(reply, { depth: null });
} finally {
  session.endSession();
  await client.close();
}
```

#### **Explanation**

`Db.command()` forwards `this.client.executeCommand(this.databaseName, command, options)` without first spreading `options` into the command document. That makes it the cleaner choice when you need a db-scoped validation command and a strict payload/options boundary. By contrast, `Admin.validateCollection()` merges `options` into the command body and then also passes `options` to `executeCommand()`.

> **Gotcha**
> `session.endSession()` is fire-and-forget. It marks the session ended and issues `endSessions` with `.catch(() => {})`, so teardown errors are intentionally swallowed in `ClientSession`.

> **Best practice**
> Reach for `Db.command()` when the validation command is database-scoped and the execution options bag needs to stay clean.

---

### **12. Recipe 11 — Attach a Session to an Admin Call**

#### **Scenario**

You want the admin command to participate in the same session-aware execution pipeline as the rest of the driver.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const session = client.startSession();

try {
  const admin = client.db("app").admin();
  const reply = await admin.ping({ session });

  console.log(reply);
} finally {
  session.endSession();
  await client.close();
}
```

#### **Explanation**

`startSession()` returns a `ClientSession`, and `executeCommand()` looks for `options.session`. When present, it injects `lsid`. If that session is already in a transaction, it also injects `txnNumber`, `autocommit: false`, and `startTransaction: true` on the first transactional command. `Admin` itself does not do any of that work; it simply forwards the `options` object to the client layer.

> **Gotcha**
> `Admin` does not decide whether a particular admin command is legal inside a transaction. The code only proves mechanical session propagation, not server-side legality checks.

> **Best practice**
> Use session-backed admin calls only when you intentionally need session semantics, and clean up both the session and the client explicitly.

---

### **13. Summary**

The `Admin` module is small, but it supports a useful range of operational patterns once you understand its boundaries:

* use `db.admin()` for the normal path
* use the root `Admin` export when explicit construction helps
* treat wrapper methods as readable shortcuts over raw commands
* remember that replies are raw passthroughs
* remember that `validateCollection()` is the one method that is **not** forced to the `'admin'` database
* use `Db.command()` instead of `validateCollection()` when command-body and execution-option separation matters
* attach sessions deliberately, because session propagation happens below `Admin`, in the client execution layer

This chapter gives you a production-safe way to *use* `Admin`. The next chapter should focus on how to operate it under load, diagnose failures, and avoid the most common mistakes.