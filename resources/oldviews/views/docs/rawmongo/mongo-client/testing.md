---
title: Testing
description: CHAPTER 12 — Testing, Service-Provider Integration, and Maintenance Workflows
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Testing
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`MongoClient` is unusually testable for a driver entry point because its constructor is cheap, its real side effects are concentrated in `connect()`, and most driver-facing execution funnels through one method: `executeCommand()`. In the same codebase, the RawNode `MongoServiceProvider` wraps that client in a manager that constructs early, connects lazily or eagerly depending on settings, exposes redacted configuration, and tears down cached handles on close. Taken together, those choices make `MongoClient` workable in unit tests, integration tests, and framework-managed application lifecycles without inventing extra abstractions on top of the source code.

### **1. What makes `MongoClient` test-friendly**

The constructor does not parse the URL, open sockets, or touch global helper state. It only stores `url`, `options`, and `s = { parsedUrl: null, pool: null }`. The first hard side-effect boundary is `connect()`, which parses the URL, creates the `ConnectionPool`, awaits pool warm-up, and then wires `Model` and `Mongo` to the connected client and default database. `db()`, `startSession()`, and `watch()` are wrapper factories; they create `Db`, `ClientSession`, and `ChangeStream` objects without performing network I/O on their own. That split is the main reason the module can be tested in layers instead of forcing every test through a live socket path.

Just as important, `Db.command()` forwards directly into `client.executeCommand(...)`, and `Collection.execute()` does the same for collection-scoped operations. So, for driver-level tests, the command bridge is the narrowest seam that still covers most normal database activity. That does not make `executeCommand()` the nicest application API, but it does make it the cleanest execution choke point in this module’s implementation.

#### **1.1 Minimal no-network test shape**

```js picker
import { MongoClient } from "#rawmongo";

const client = new MongoClient("mongodb://localhost:27017/app", {
  minPoolSize: 2,
  maxPoolSize: 5,
});

console.assert(client.url.includes("mongodb://"));
console.assert(client.options.maxPoolSize === 5);

// No connect() yet, so no pool exists.
console.assert(client.s.pool === null);

// Explicit DB selection is wrapper-only.
const db = client.db("test_db");
console.assert(db.databaseName === "test_db");

// Session creation is local wrapper construction.
const session = client.startSession();
console.assert(session.inTransaction === false);

// Change stream creation is lazy wrapper construction.
const stream = client.watch();
console.assert(stream.isClosed === false);
```

> **Note**
> If you call `client.db()` without a name before `connect()`, the fallback database is `"test"`, because `parsedUrl` is still `null` until `connect()` runs.

---

### **2. Integration tests with a real server**

Once you move from constructor-level tests to integration tests, `connect()` becomes the real boundary to exercise. It parses credentials and query-string options, builds the pool, wires pool event relays, awaits `pool.connect()`, and then sets the shared `Model` / `Mongo` defaults from the URI path. After that, `executeCommand()` becomes the runtime bridge that acquires a pooled connection, injects `$db`, and, when a session is present, injects `lsid`, `txnNumber`, `autocommit`, and the first-command `startTransaction` flag before calling `conn.command(...)` and releasing the connection in `finally`.

For transaction-aware integration tests, `ClientSession.withTransaction()` is the most direct way to drive the session state machine defined in `session.js`. `startTransaction()` flips local transaction flags, `commitTransaction()` and `abortTransaction()` delegate back into `client.executeCommand("admin", ...)`, and `endSession()` is best-effort and fire-and-forget. For resource cleanup, the source-defined ownership model is still explicit: close change streams with `stream.close()`, end sessions with `session.endSession()`, and close the client with `await client.close()`. `ChangeStream.close()` closes its underlying cursor if present, while `MongoClient.close()` only closes the pool.

#### **2.1 Real integration-test pattern**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app_test?authSource=admin"
).connect();

const session = client.startSession();
const stream = client.db("app_test").watch();

try {
  await session.withTransaction(async (session) => {
    await client.db("app_test").command(
      {
        update: "users",
        updates: [
          {
            q: { email: "a@example.com" },
            u: { $set: { active: true } },
            multi: false,
            upsert: true
          }
        ]
      },
      { session }
    );
  });
} finally {
  await stream.close();
  session.endSession();
  await client.close();
}
```

> **Warning**
> In this codebase, transaction-sensitive tests are safest when they use `db.command(...)` or `client.executeCommand(...)`, because those paths visibly preserve `options.session` all the way into the command bridge.

---

### **3. Resetting shared helper state between test suites**

`MongoClient.connect()` does not just connect the instance. It also mutates shared helper state by calling `Model.setClient(this)`, `Mongo.setClient(this)`, assigning `Model._dbName`, and calling `Mongo.setDbName(defaultDb)`. That means tests that rely on `Model` or `Mongo` globals can bleed state across suites unless you isolate them deliberately.

The model layer gives you two useful clues about how that shared state works. `Model.setClient()` bumps `Model._clientEpoch`, and `Model._collection()` caches a resolved collection handle using the epoch, the client, the db name, and the collection name. `Model.native()` returns that cached raw collection, and `Model.clearCaches()` clears per-class caches and can optionally clear global registries when called with `{ global: true }`. Those behaviors make `clearCaches()` the only explicit reset hook shown in the helper layer itself.

`Mongo` is similar in spirit but simpler: it stores `_client` and `_dbName` as shared static state, resolves the effective client from `options.client || Mongo._client || Model._client`, resolves the db from `options.dbName || Mongo._dbName || Model._dbName || "test"`, and returns `client.db(dbName).collection(collectionName)` directly. So the safest test isolation pattern is not “trust the globals”; it is either “connect once per isolated test runtime” or “pass explicit `{ client, dbName }` options when using `Mongo` as a raw factory.”

#### **3.1 Practical reset pattern**

```js picker
import { MongoClient, Model, Mongo } from "#rawmongo";

class User extends Model {}

let client;

beforeEach(async () => {
  client = await new MongoClient("mongodb://localhost:27017/test_suite").connect();
});

afterEach(async () => {
  User.clearCaches({ global: true });
  await client.close();
});

// Prefer explicit factory resolution when test isolation matters
const users = Mongo.collection("users", {
  client,
  dbName: "test_suite"
});
```

> **Tip**
> `Model.clearCaches({ global: true })` is the code-backed reset hook you actually have. It clears per-class caches and, optionally, the shared model registries. That is much more reliable than assuming a closed client automatically unwires model-level helpers.

---

### **4. Framework integration through `MongoServiceProvider`**

RawNode’s `RawMongoManager` shows one concrete way the codebase expects `MongoClient` to live inside an application container. The manager constructs `new MongoClient(settings.url, { minPoolSize, maxPoolSize, tls })` immediately, but delays the actual network work until `connect()` or `ready()` is called. It also caches `Db`, `Admin`, `Schema`, `Migrator`, and `GridFSBucket` handles on demand, exposing them through `client()`, `db()`, `admin()`, `schema()`, `migrator()`, and `gridfs()`. That means the framework layer treats client construction as cheap and real connection as a separate lifecycle event, which aligns exactly with `MongoClient`’s own constructor/connect split.

The same manager also guards connection and shutdown. `connect()` returns the existing client if already connected, reuses an in-flight promise if a connection attempt is already running, and wraps the underlying `client.connect()` in a timeout labeled with the redacted URL. `close()` waits for any in-flight connect attempt, then closes the client with a shutdown timeout and clears cached `Db`, `Admin`, `Schema`, `Migrator`, and `GridFSBucket` handles in `finally`. That is not behavior built into `MongoClient` itself; it is an adjacent integration layer that adds orchestration around the core driver instance.

#### **4.1 What the provider actually registers**

`RawMongoServiceProvider.register()` binds the manager under `'mongo'`, exposes a safe `'mongo.settings'` object with the URL replaced by `settings.redactedUrl`, keeps the legacy `'mongoClient'` and `'db'` shortcuts, and also exposes helper singletons such as `'mongo.admin'`, `'mongo.schema'`, `'mongo.migrator'`, and `'mongo.gridfs'`. It additionally binds raw class/type singletons including `MongoClient`, `Model`, `Collection`, `Admin`, `Validator`, `Schema`, `Migrator`, `Mongo`, and BSON types. Those are real container bindings shown in the provider source, not inferred conventions.

#### **4.2 Boot and teardown behavior**

During `boot()`, the provider tries to wire a cache into `Model` when the application container has a `'cache'` binding. After that, it checks `settings.eagerConnect`. If eager connect is disabled, it logs that Mongo will connect lazily via `mongo.ready()` or `mongo.connect()` and returns. If eager connect is enabled, it awaits `manager.connect()`, logs the redacted URL plus database and pool range on success, and only rethrows on failure when `settings.failFast` is truthy. During `teardown()`, it resolves the manager and calls `await manager.close()`. This is the clearest source-backed answer to “how should MongoClient be integrated into a framework lifecycle in this codebase?”

#### **4.3 Provider-style application usage**

```js picker
// Somewhere in application code after provider registration
const mongo = app.resolve("mongo");
await mongo.ready();

const db = app.resolve("db");
const settings = app.resolve("mongo.settings"); // redacted URL view

const users = db.collection("users");
console.log(settings.url); // safe, redacted form from the provider
console.log(await users.countDocuments({}));
```

> **Note**
> The provider’s redacted settings view is an adjacent safety feature. `MongoClient` itself stores the original URL verbatim in `client.url`; the provider is the part that deliberately exposes a sanitized URL to the container.

---

### **5. Maintenance rules that matter over time**

For transaction-sensitive service code, prefer the `Db.command(...)` or `MongoClient.executeCommand(...)` paths inside `withTransaction(...)`. `Db.command()` forwards the caller’s `options` directly into `executeCommand(...)`, which is where session metadata is injected. By contrast, `Collection.insertMany()` calls `execute()` with only `{ documents, identifier }`, and `_update()` constructs its command and then calls `this.execute(cmd)` without forwarding the original caller options object. That is a concrete behavior difference in the current source, and it matters for long-lived test suites and services that want predictable transaction propagation.

For watch-based services, default to `db.watch(...)` or `collection.watch(...)` unless full cluster scope is truly intended. `client.watch()` always creates a `ChangeStream` whose parent is the client, and the change-stream implementation turns that into `allChangesForCluster = true` on `admin.1`. Database watch uses `${databaseName}.1`, and collection watch delegates to the collection’s own aggregation path. That scope difference is exactly why client-level watch should be treated as the broadest maintenance choice, not the normal one.

Finally, keep internal state inspection separate from normal application design. The module clearly stores `parsedUrl` and `pool` inside `client.s`, and those fields are mutated by the constructor, `connect()`, and `close()`. They are useful for tests and debugging, but the public lifecycle still runs through `connect()`, `db()`, `startSession()`, `watch()`, and `close()`. That distinction is especially important when the framework layer already provides a higher-level manager around the client, because the provider resets cached handles on close while `MongoClient.close()` itself only closes the pool.

---

### **6. Recommended workflow by project type**

For a small script or direct integration test, construct one `MongoClient`, call `await connect()`, use explicit `Db` or command-level APIs where transaction behavior matters, then close streams, end sessions, and close the client. That stays closest to the core driver source. For a full RawNode app, let `RawMongoServiceProvider` own the orchestration and resolve `mongo`, `db`, and `mongo.settings` from the container instead of rebuilding your own lifecycle wrapper. For model-heavy tests, clear model caches between suites and prefer explicit `client` / `dbName` options when using `Mongo` in isolation-sensitive code paths.

In other words, the maintainable split is:

* **Core driver lifecycle**: `MongoClient`
* **Scoped database work**: `Db`
* **Transaction state**: `ClientSession`
* **Shared ORM/raw helper defaults**: `Model` and `Mongo`
* **Framework orchestration**: `RawMongoManager` / `MongoServiceProvider`


