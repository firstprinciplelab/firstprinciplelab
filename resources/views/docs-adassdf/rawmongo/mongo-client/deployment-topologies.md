---
title: Deployment Topologies
description: CHAPTER 16 — Deployment Topologies and Lifecycle Ownership Patterns
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Deployment Topologies
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter explains how to place `MongoClient` into real application shapes without confusing ownership boundaries. The key question is not only “how do I connect?” It is also:

> **Who owns this client, who may use it, and who is responsible for closing it?**

That matters because `MongoClient` creates the pool, exposes the command bridge, creates sessions, creates cluster-wide change streams, and rewires shared `Model` / `Mongo` defaults during `connect()`.

---

### **1. Ownership Model**

RawMongo works best when each runtime has one clear owner.

| Ownership style                 | Who creates the client?                         | Who calls `connect()`?           | Who calls `close()`?              | Best for                                  |
| ------------------------------- | ----------------------------------------------- | -------------------------------- | --------------------------------- | ----------------------------------------- |
| Direct client ownership         | Application startup code                        | Application startup code         | Application shutdown code         | scripts, services, tests                  |
| Provider-managed ownership      | `RawMongoManager` inside `MongoServiceProvider` | provider boot or `mongo.ready()` | provider teardown / manager close | RawNode apps                              |
| Borrowed client usage           | caller passes a client in                       | caller already did               | caller owns close                 | libraries, helpers, reusable modules      |
| Explicit multi-client ownership | application creates multiple clients            | application connects each        | application closes each           | tenant isolation, separate DBs            |
| Worker ownership                | worker process creates one client               | worker startup                   | worker shutdown                   | queues, migrations, change-stream workers |

> **Warning**
> The code does not make `close()` a global cleanup operation. `MongoClient.close()` closes the pool only. Sessions, change streams, cursors, model caches, and provider-managed caches have their own ownership rules.

---

### **2. Topology 1 — Direct Client Ownership**

Use this when the application itself owns the MongoDB lifecycle.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app?minPoolSize=1&maxPoolSize=10"
).connect();

try {
  const users = client.db().collection("users");
  const count = await users.countDocuments({});
  console.log(count);
} finally {
  await client.close();
}
```

#### **What this topology proves**

`MongoClient` is the lifecycle root:

```text
new MongoClient(...)
    -> await connect()
        -> create pool
        -> wire Model + Mongo
    -> use db()/collection()/sessions/watch()
    -> await close()
        -> close pool
```

#### **Use it when**

* you are writing a script,
* you are building a small service without a provider/container,
* you want direct control over startup and shutdown,
* you need explicit access to `startSession()`, `db()`, `watch()`, or `executeCommand()`.

#### **Avoid it when**

* your framework already has a provider lifecycle,
* multiple modules might accidentally create their own clients,
* you need centralized redacted settings, boot policy, or shutdown timeouts.

---

### **3. Topology 2 — Borrowed Client Usage**

Reusable modules should usually **borrow** a client rather than create their own.

```js picker
// user_repository.js
export function userRepository({ client, dbName = "app" }) {
  const users = client.db(dbName).collection("users");

  return {
    findByEmail(email) {
      return users.findOne({ email });
    },

    countAll() {
      return users.countDocuments({});
    }
  };
}
```

Usage:

```js picker
import { MongoClient } from "#rawmongo";
import { userRepository } from "./user_repository.js";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

try {
  const users = userRepository({ client, dbName: "app" });
  console.log(await users.findByEmail("a@example.com"));
} finally {
  await client.close();
}
```

#### **Ownership rule**

The repository **must not** call `connect()` or `close()` because it did not create the runtime. It only receives a usable client and builds scoped handles from it.

```text
Application owns client lifecycle
Repository borrows client
Repository does not close client
```

> **Tip**
> Borrowed-client modules are the safest shape for shared packages, test helpers, and libraries because they avoid hidden connection creation.

---

### **4. Topology 3 — Provider-Managed RawNode Application**

RawNode’s `MongoServiceProvider` wraps `MongoClient` in a manager. The manager constructs `MongoClient` early, connects later, caches higher-level handles, exposes redacted settings, and clears its cached handles on close.

Application code should resolve the provider-bound manager instead of constructing extra clients.

```js picker
const mongo = app.resolve("mongo");

await mongo.ready();

const db = app.resolve("db");
const users = db.collection("users");

console.log(await users.countDocuments({}));
```

#### **Provider-managed ownership**

```text
MongoServiceProvider.register()
    -> creates RawMongoManager
    -> RawMongoManager creates MongoClient

MongoServiceProvider.boot()
    -> connects eagerly if configured
    -> otherwise leaves connection lazy

Application code
    -> await mongo.ready()
    -> use db / mongoClient / mongo.schema / mongo.gridfs

MongoServiceProvider.teardown()
    -> manager.close()
    -> client.close()
    -> manager cache reset
```

#### **What the provider adds around `MongoClient`**

| Feature                                                            | Provided by `MongoClient` itself? | Provided by `MongoServiceProvider` / manager? |
| ------------------------------------------------------------------ | --------------------------------- | --------------------------------------------- |
| URL parsing and pool creation                                      | ✅ Yes                             | Uses client                                   |
| Shared `Model` / `Mongo` wiring                                    | ✅ Yes, in `connect()`             | Triggered through client connect              |
| `_connected` state                                                 | ❌ No                              | ✅ Yes                                         |
| in-flight connect promise reuse                                    | ❌ No                              | ✅ Yes                                         |
| connect timeout wrapper                                            | ❌ No                              | ✅ Yes                                         |
| shutdown timeout wrapper                                           | ❌ No                              | ✅ Yes                                         |
| redacted settings exposure                                         | ❌ No                              | ✅ Yes                                         |
| cached `Db`, `Admin`, `Schema`, `Migrator`, `GridFSBucket` handles | ❌ No                              | ✅ Yes                                         |
| clearing manager-owned cached handles on close                     | ❌ No                              | ✅ Yes                                         |

> **Note**
> The provider does not replace `MongoClient`; it orchestrates it.

---

### **5. Provider Settings That Affect the Client**

The provider’s settings normalizer builds a final Mongo URL and forwards only the supported client options into `new MongoClient(...)`:

```js picker
new MongoClient(settings.url, {
  minPoolSize: settings.minPoolSize,
  maxPoolSize: settings.maxPoolSize,
  tls: settings.tls,
});
```

That means provider settings can influence the client, but the final raw client still follows the `MongoClient.connect()` rules documented earlier.

#### **Provider-managed environment inputs**

| Setting area     | Environment names observed in provider                                           | Notes                                              |
| ---------------- | -------------------------------------------------------------------------------- | -------------------------------------------------- |
| URL              | `MONGO_URL`, `MONGO_URI`, `MONGODB_URI`, `MONGODB_URL`, `DB_URI`, `DATABASE_URL` | URL is authoritative when present                  |
| Host             | `MONGO_HOST`, `MONGODB_HOST`, `DB_HOST`                                          | Used when URL is not provided                      |
| Port             | `MONGO_PORT`, `MONGODB_PORT`, `DB_PORT`                                          | Defaults to `27017` through provider normalization |
| Database         | `MONGO_DATABASE`, `MONGODB_DATABASE`, `DB_NAME`                                  | Also inferred from final URL path                  |
| Username         | `MONGO_USER`, `MONGODB_USER`, `DB_USER`                                          | Inserted into normalized URL when missing          |
| Password         | `MONGO_PASSWORD`, `MONGODB_PASSWORD`, `DB_PASSWORD`                              | Inserted into normalized URL when missing          |
| Auth source      | `MONGO_AUTH_SOURCE`, `MONGODB_AUTH_SOURCE`                                       | Added to URL query if not already present          |
| Pool minimum     | `MONGO_MIN_POOL_SIZE`, `DB_MIN_POOL_SIZE`                                        | Normalized to at least `1` by provider             |
| Pool maximum     | `MONGO_MAX_POOL_SIZE`, `DB_MAX_POOL_SIZE`                                        | Normalized to be at least minimum                  |
| TLS              | `MONGO_TLS`, `MONGODB_TLS`                                                       | Forwarded as `options.tls`                         |
| Eager connect    | `MONGO_EAGER_CONNECT`                                                            | Provider boot behavior, not raw client behavior    |
| Ready timeout    | `MONGO_READY_TIMEOUT_MS`                                                         | Provider wrapper behavior                          |
| Shutdown timeout | `MONGO_SHUTDOWN_TIMEOUT_MS`                                                      | Provider wrapper behavior                          |
| Fail fast        | `MONGO_FAIL_FAST`                                                                | Provider boot behavior                             |

> **Warning**
> Do not confuse provider settings with raw `MongoClient` constructor options. The raw client code consumes only `minPoolSize`, `maxPoolSize`, and `tls` from its constructor options. Other provider settings are converted into the final URL or used by the provider layer itself.

---

### **6. Topology 4 — Explicit Multi-Client Runtime**

Use multiple `MongoClient` instances only when isolation is intentional.

```js picker
import { MongoClient } from "#rawmongo";

const appClient = await new MongoClient(
  "mongodb://localhost:27017/app"
).connect();

const auditClient = await new MongoClient(
  "mongodb://localhost:27017/audit"
).connect();

try {
  const users = appClient.db("app").collection("users");
  const audit = auditClient.db("audit").collection("entries");

  await users.insertOne({ email: "a@example.com" });
  await audit.insertOne({ event: "user-created", email: "a@example.com" });
} finally {
  await auditClient.close();
  await appClient.close();
}
```

#### **Important caveat**

Each successful `connect()` rewires shared `Model` and `Mongo` defaults. That means this topology is safe when you keep using explicit client handles:

```js picker
appClient.db("app").collection("users");
auditClient.db("audit").collection("entries");
```

It is riskier when code also relies on global helpers:

```js picker
Mongo.collection("users");
User.native();
```

Those helpers resolve from shared static state that the last successful `connect()` may have changed.

> **Rule**
> In multi-client applications, use explicit `client.db(...).collection(...)` handles unless shared helper behavior is deliberately part of the design.

---

### **7. Topology 5 — Change-Stream Worker**

A change-stream worker is usually a long-running process. It should own one client, own the stream, and close both explicitly.

Prefer narrow scope first:

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app"
).connect();

const stream = client.db("app").watch([], {
  fullDocument: "default"
});

try {
  for await (const change of stream) {
    console.log(change.operationType, change._id);

    // Store change._id after successful processing if checkpointing externally.
    break;
  }
} finally {
  await stream.close();
  await client.close();
}
```

Use `client.watch()` only when cluster-wide visibility is intentional:

```js picker
const clusterStream = client.watch([], {
  fullDocument: "updateLookup"
});
```

#### **Why this topology needs explicit cleanup**

`ChangeStream.close()` owns stream cleanup. `MongoClient.close()` owns pool cleanup. They are separate methods because they are separate resources.

```text
ChangeStream.close()
    -> close cursor if initialized
    -> mark stream closed
    -> emit close

MongoClient.close()
    -> close pool if present
```

> **Warning**
> Closing the client is not a substitute for intentionally closing a long-lived stream.

---

### **8. Topology 6 — Transactional Worker**

A transactional worker should keep session ownership close to the operation.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app"
).connect();

const db = client.db("app");
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await db.command({
      update: "jobs",
      updates: [
        {
          q: { status: "queued" },
          u: { $set: { status: "running" } },
          multi: false,
          upsert: false
        }
      ]
    }, { session });

    await db.command({
      insert: "job_events",
      documents: [
        { type: "job-started" }
      ]
    }, { session });
  });
} finally {
  session.endSession();
  await client.close();
}
```

#### **Why command-level operations are recommended here**

`MongoClient.executeCommand()` is where session and transaction metadata are visibly injected. `Db.command()` forwards the caller’s options directly into that bridge.

For transaction-critical code, this is more explicit than relying on collection convenience methods whose option-forwarding behavior varies by method in the current implementation.

---

### **9. Topology 7 — Test Runtime**

A test suite should isolate three things:

1. the connected client,
2. the selected database name,
3. shared model/helper caches.

```js picker
import { MongoClient, Model, Mongo } from "#rawmongo";

class User extends Model {}

let client;

beforeEach(async () => {
  client = await new MongoClient(
    "mongodb://localhost:27017/rawmongo_test"
  ).connect();
});

afterEach(async () => {
  User.clearCaches({ global: true });
  await client.close();
});

test("creates a user", async () => {
  const users = Mongo.collection("users", {
    client,
    dbName: "rawmongo_test"
  });

  await users.insertOne({ email: "test@example.com" });

  const found = await users.findOne({ email: "test@example.com" });
  expect(found.email).toBe("test@example.com");
});
```

#### **Testing rule**

Use explicit `{ client, dbName }` when calling `Mongo.collection(...)` in isolation-sensitive tests. That avoids accidental dependence on whichever client was most recently wired globally.

> **Note**
> `Model.clearCaches({ global: true })` is the source-backed reset hook in the model layer. `client.close()` does not clear model caches by itself.

---

### **10. Runtime Ownership Anti-Patterns**

| Anti-pattern                                                                | Why it is risky                                                          | Safer shape                                                 |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Creating a new `MongoClient` inside every request handler                   | Repeated pool creation and repeated global helper rewiring               | Create one client at startup and reuse it                   |
| Letting repositories call `close()` on a borrowed client                    | The repository does not own the runtime                                  | The owner closes the client during shutdown                 |
| Using `Mongo.collection(...)` in multi-client code without explicit options | Shared helper state can point to a different connected client            | Pass `{ client, dbName }` or use `client.db(...)`           |
| Using `client.watch()` by default                                           | Client-level watch is cluster-wide                                       | Use `db.watch()` or `collection.watch()` first              |
| Assuming provider settings are raw client options                           | Provider normalizes settings and forwards only a subset to `MongoClient` | Distinguish provider policy from raw client behavior        |
| Treating `client.close()` as full application cleanup                       | It closes the pool only                                                  | Close streams, end sessions, clear caches where appropriate |

---

### **11. Deployment Checklist by Topology**

#### **Direct `MongoClient`**

* Create the client once.
* Call `await connect()` before operations.
* Put the intended database in the URI path.
* Close streams before closing the client.
* End sessions explicitly.
* Call `await client.close()` during shutdown.

#### **Provider-managed app**

* Resolve `mongo` from the container.
* Use `await mongo.ready()` when lazy connection is enabled.
* Use `app.resolve("db")` only after the provider has registered.
* Read `mongo.settings` for redacted settings, not raw `client.url`.
* Let provider teardown call `manager.close()`.

#### **Multi-client app**

* Keep explicit references to each client.
* Use explicit database names.
* Avoid global `Model` / `Mongo` helpers unless you intentionally rewire them.
* Close every client you create.

#### **Change-stream worker**

* Prefer collection or database watch first.
* Store resume tokens only after successful processing.
* Close the stream explicitly.
* Then close the client.

#### **Test suite**

* Use a dedicated test database.
* Use explicit client/db options for helper factories.
* Clear model caches when using models.
* Close the client after each isolated runtime.

---

### **12. Final Deployment Rule**

The safest deployment rule is:

```text
The code that creates the MongoClient owns connect() and close().
Every other layer should borrow it, scope it, or wrap it — not secretly replace it.
```

That rule matches the implementation:

* `MongoClient` owns the pool.
* `Db` scopes commands to a database.
* `Mongo` is a convenience collection factory.
* `Model` is a cached ORM layer over the same client.
* `MongoServiceProvider` is an orchestration wrapper around the client, not a different driver.

Use that ownership boundary consistently, and RawMongo’s layers compose cleanly.


