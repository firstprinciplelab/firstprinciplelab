---
title: Production Patterns
description: CHAPTER 7 — Production Patterns, Anti-Patterns, and Operational Guidance
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: Production Patterns
tags: [rawmongo, db, database]
---
*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter consolidates the practical rules for using `Db` in real applications. The API surface was documented in the previous chapters. Here, the focus is on how `Db` fits into the wider RawMongo stack, which patterns are safe in production, which behaviors are easy to misread, and how to operate the module without depending on accidental implementation details.

### **1. Where `Db` Fits in the RawMongo Stack**

`Db` is the database-scoped layer between the connection-owning client and the collection-owning CRUD layer.

```text picker
MongoClient
   │
   ├── owns pool, connection lifecycle, sessions, cluster watch
   │
   ▼
Db
   │
   ├── owns database name only
   ├── routes database commands
   ├── creates Collection wrappers
   ├── creates Admin helper
   ├── opens database aggregate cursors
   └── opens database change streams
   │
   ▼
Collection / Admin / AggregationCursor / ChangeStream
```

#### **1.1 Choose the right object for the job**

| Object        | Use it for                                                                                                           | Do not use it for                                    |
| ------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `MongoClient` | `connect()`, `close()`, `startSession()`, cluster-wide `watch()`, choosing a database                                | Collection CRUD or database command ergonomics       |
| `Db`          | Database-level commands, listing collections, creating collection wrappers, db-wide `watch()`, db-wide `aggregate()` | Client lifecycle, pool control, document CRUD        |
| `Collection`  | CRUD, collection-scoped aggregation, collection-scoped change streams                                                | Database-wide commands or server-wide admin commands |
| `Admin`       | Commands that should run on the `admin` database                                                                     | General application CRUD or collection access        |
| `Mongo`       | Higher-level shell-like shortcuts that return raw driver objects                                                     | Replacing the underlying client lifecycle            |
| `Model`       | ORM-style usage above the raw driver                                                                                 | Raw command escape hatches                           |

> Note
> `MongoClient.connect()` also auto-wires the shared `Model` and `Mongo` singletons. That means higher-level code can later call `Mongo.db(name)` and receive a real `Db` instance without manually re-passing the client.

#### **1.2 The most important boundary**

`Db` is cheap to create and cheap to pass around.

These calls are local only:

```js picker
const db = client.db('app');
const users = db.collection('users');
const admin = db.admin();
const auditDb = db.getSiblingDB('audit');
```

No server work happens until you call a command-bearing method or start consuming a returned cursor or change stream.

### **2. Production Recipes**

The examples below are intentionally end-to-end and favor the safest current patterns.

#### **2.1 Reuse one connected client across multiple databases**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const appDb = client.db();                 // "app" after connect()
const auditDb = appDb.getSiblingDB('audit');

console.log(appDb.getName());   // "app"
console.log(auditDb.getName()); // "audit"

await client.close();
```

Use this when one process needs multiple databases on the same deployment. `getSiblingDB()` does not mutate the original `Db`.

---

#### **2.2 Use raw `db.command()` when execution options matter**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const db = client.db();
const session = client.startSession();

try {
  const reply = await db.command({ create: 'audit_log' }, { session });
  console.log(reply);
} finally {
  session.endSession();
  await client.close();
}
```

This is the safest pattern when you need `session` or other execution options to stay out of the command document.

> Warning
> Many convenience methods on `Db` merge `options` into the command document instead of passing them separately.

---

#### **2.3 Rename a collection safely with explicit admin execution**

```js picker
const currentDb = db.getName();
const session = client.startSession();

try {
  await db.executeDbAdminCommand({
    renameCollection: `${currentDb}.events`,
    to: `${currentDb}.events_archive`,
    dropTarget: true
  }, { session });
} finally {
  session.endSession();
}
```

This is safer than `db.renameCollection(..., { session })`, because `renameCollection()` does not expose a separate execution-options path.

---

#### **2.4 Discover raw metadata, then create only the wrappers you need**

```js picker
const infos = await db.getCollectionInfos(
  {},
  { nameOnly: false }
);

const names = infos
  .filter(info => info.name.startsWith('tenant_'))
  .map(info => info.name);

const tenantCollections = names.map(name => db.collection(name));

console.log(names);
```

Use `getCollectionInfos()` when metadata matters. Use `collections()` only when wrapper objects are all you want.

---

#### **2.5 Create a view, then access it through a normal collection wrapper**

```js picker
await db.createView(
  'active_users_view',
  'users',
  [{ $match: { active: true } }]
);

const viewHandle = db.collection('active_users_view');
const first = await viewHandle.findOne({});

console.log(first);
```

`createView()` is an immediate command. `collection()` is still only a local wrapper factory.

---

#### **2.6 Stream a database-level aggregation instead of materializing everything**

```js picker
const cursor = db
  .aggregate([{ $currentOp: {} }], { batchSize: 50 })
  .comment('inspect-current-ops');

try {
  for await (const doc of cursor) {
    console.log(doc);
  }
} finally {
  await cursor.close();
}
```

Use this pattern for diagnostics or large result sets. It keeps memory usage lower than `toArray()`.

---

#### **2.7 Watch the entire database and persist the latest resume token**

```js picker
const stream = db.watch();
let savedToken = null;

try {
  for await (const change of stream) {
    savedToken = stream.resumeToken;
    console.log(change);

    // Example stop condition
    break;
  }
} finally {
  await stream.close();
}

// Later:
const resumed = db.watch([], { resumeAfter: savedToken });

try {
  const nextChange = await resumed.next();
  console.log(nextChange);
} finally {
  await resumed.close();
}
```

The current implementation updates `resumeToken` from each consumed change document’s `_id`.

---

#### **2.8 Use `db.admin()` when you want an admin helper, not a database switch**

```js picker
const admin = db.admin();
const pong = await admin.ping();

console.log(pong.ok); // 1
```

Use `db.getSiblingDB('admin')` only when you explicitly want another `Db` instance.

---

#### **2.9 Drop from higher-level `Mongo` usage into a real `Db`**

```js picker
import { MongoClient, Mongo } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

// connect() wires Mongo.setClient(...) and Mongo.setDbName(...)
const adminDb = Mongo.db('admin');
const result = await adminDb.command({ ping: 1 });

console.log(result.ok);

await client.close();
```

This is the clean bridge when you are already using RawMongo’s higher-level layer but need a raw database command.

---

#### **2.10 Shut down in the correct order**

```js picker
const stream = db.watch();
const cursor = db.aggregate([{ $currentOp: {} }]);

try {
  // application work...
} finally {
  await stream.close();
  await cursor.close();
  await client.close();
}
```

This avoids leaving long-lived cursor state open longer than needed.

### **3. Anti-Patterns and Non-Obvious Behaviors**

These are the most common misreads of the current implementation.

| Looks reasonable                                                                  | What actually happens                                           | Safer pattern                                                                      |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `client.db('app', options)`                                                       | The second argument is ignored                                  | Use `new Db(client, 'app', options)` only if you truly need constructor-time state |
| `db.collection('users')` creates the collection                                   | It only creates a local `Collection` wrapper                    | Use `db.createCollection('users')` or a raw `create` command                       |
| `db.admin()` returns a `Db` for `admin`                                           | It returns an `Admin` helper                                    | Use `db.getSiblingDB('admin')` when you need a `Db`                                |
| `db.createCollection('x', { session })` passes a session                          | `session` is merged into the command document                   | Use `db.command({ create: 'x' }, { session })`                                     |
| `db.stats({ session })` passes a session                                          | `stats()` only reads `options.scale`                            | Use `db.command({ dbStats: 1, scale: n }, { session })`                            |
| `db.renameCollection(..., { session })` is session-aware                          | `options` is merged into the admin command document             | Use `executeDbAdminCommand()`                                                      |
| `db.logout()` disconnects the client                                              | It only returns `{ ok: 1 }`                                     | Use `client.close()`                                                               |
| `db.authenticate()` re-authenticates                                              | It always throws                                                | Put credentials in the connection string                                           |
| `db.collections()` returns metadata                                               | It returns `Collection` wrappers only                           | Use `getCollectionInfos()` for metadata                                            |
| `db.watch()` can be safely consumed both by events and iteration at the same time | Both modes share one underlying cursor                          | Pick one mode per stream                                                           |
| `cursor.isClosed()` is a reliable method on returned aggregation cursors          | The boolean instance property shadows the prototype method name | Inspect `cursor.isClosed` as a property                                            |

> Warning
> The `Db` constructor stores `readPreference`, `readConcern`, and `writeConcern`, but this file does not automatically inject those values into outgoing commands.

### **4. Module-Wide Performance Guidance**

#### **4.1 What is cheap**

These operations are low-cost local wrapper allocations:

* `client.db(name)`
* `db.collection(name)`
* `db.admin()`
* `db.getSiblingDB(name)`
* `db.watch(...)` before consumption
* `db.aggregate(...)` before consumption

This makes it reasonable to construct wrappers close to where they are used.

#### **4.2 What costs a round trip**

Every immediate command helper costs one command round trip.

Examples:

* `db.command(...)`
* `db.createCollection(...)`
* `db.dropDatabase()`
* `db.getCollectionInfos()`
* `db.listIndexes(...)`
* `db.addUser(...)`

Returned cursors and change streams are different: they cost nothing at creation time, and cost I/O only when consumed.

#### **4.3 Practical optimization rules**

| Situation                         | Better choice                                     | Why                                                           |
| --------------------------------- | ------------------------------------------------- | ------------------------------------------------------------- |
| Creating several indexes          | `createIndexes()`                                 | One command instead of multiple `createIndex()` calls         |
| Large aggregation results         | `for await...of`                                  | Lower memory use than `toArray()`                             |
| Need names only                   | `getCollectionNames()`                            | Cleaner than pulling raw metadata yourself                    |
| Already have raw collection info  | Reuse it directly                                 | Avoid an extra `getCollectionNames()` call                    |
| Need metadata plus later wrappers | `getCollectionInfos()` then `db.collection(name)` | Avoid calling both `collections()` and `getCollectionInfos()` |
| Long-lived monitoring             | One explicit `ChangeStream` per scope             | Avoid duplicated watchers and duplicate server work           |

#### **4.4 Concurrency and pooling are client concerns, not `Db` concerns**

`Db` has no pool settings of its own. Through `MongoClient.connect()`, pool sizing comes from:

* connection-string query params such as `minPoolSize` and `maxPoolSize`
* or `MongoClient` constructor options with the same meanings

Under load, the visible failure from the pool layer can be:

```text picker
Connection pool wait queue timeout
```

If you see that error while using `Db`, the fix is at the client/pool level or in application concurrency, not in `Db` itself.

### **5. Module-Wide Troubleshooting Matrix**

| Symptom                                                                     | Likely cause                                                | How to confirm                                                            | Fix                                                                        |
| --------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `client.db()` returned `"test"` instead of the URI path database            | `db()` was called before `connect()` parsed the URI         | Compare `client.db().getName()` before and after `await client.connect()` | Connect first, or pass an explicit database name                           |
| `Client must be connected before running operations`                        | The underlying client pool was never created                | Check whether `await client.connect()` ran                                | Connect before using `Db` methods                                          |
| `Connection pool wait queue timeout`                                        | Pool exhaustion under concurrency                           | Check concurrent workload and client pool sizing                          | Increase pool size or reduce concurrent long-held operations               |
| A `session` option seemed ignored                                           | A convenience helper merged it into the command document    | Reproduce with `db.command(...)` and compare behavior                     | Use `command()` or `executeDbAdminCommand()` when execution options matter |
| `db.collection('users')` succeeded but no collection appeared on the server | `collection()` is wrapper creation only                     | Inspect the method behavior; no command is sent                           | Use `createCollection()` or a write operation                              |
| `db.admin()` did not let you call `getName()`                               | It returned `Admin`, not `Db`                               | Check `admin.constructor.name`                                            | Use `getSiblingDB('admin')` for a `Db`                                     |
| `logout()` did not disconnect anything                                      | `logout()` is a compatibility stub                          | Call `await db.logout()` and then verify the client still works           | Use `client.close()`                                                       |
| `authenticate()` always throws                                              | It is intentionally unsupported                             | Inspect the thrown message                                                | Supply auth credentials in the connection string                           |
| `printShardingStatus()` and `commandHelp()` do not return data              | Both are warning-only shell helpers                         | Observe `console.warn(...)` output                                        | Use real commands or inspect the relevant database directly                |
| `collections()` gave you wrappers, not metadata                             | That is the defined behavior                                | Log one returned value and inspect its type                               | Use `getCollectionInfos()`                                                 |
| `listIndexes()` or `indexInformation()` appears incomplete                  | `listIndexes()` returns only `cursor.firstBatch`            | Compare with a lower-level manual flow if needed                          | Use a lower-level command/cursor path when full iteration matters          |
| `db.watch()` produced no change events                                      | No `'change'` listener was attached, or nothing consumed it | Check whether you used event mode or iterator mode                        | Add a `'change'` listener or call `next()` / iterate                       |
| `cursor.isClosed()` fails on an aggregation cursor                          | The method name is shadowed by the instance property        | Inspect `typeof cursor.isClosed`                                          | Read `cursor.isClosed` as a property                                       |

### **6. Security, Safety, and Runtime Assumptions**

#### **6.1 Credentials and authentication**

Authentication is expected during client connection setup.

That means:

* credentials belong in the MongoDB URI
* `db.authenticate()` is not part of the supported flow
* `db.logout()` does not revoke credentials or close sockets

> Warning
> `addUser()` places the provided password directly into the command document as `pwd`. Do not log raw command objects that contain credentials.

#### **6.2 Raw command surfaces are powerful and unsanitized**

`Db` forwards user-supplied objects directly into commands in many places:

* `command()`
* `executeDbAdminCommand()`
* `createView()`
* `createIndexes()`
* `addUser()`
* profiling and logging helpers
* aggregation pipelines
* change stream pipelines

Validate any user-provided fields before building those inputs.

#### **6.3 Server-only runtime assumptions**

`Db` depends on driver-side components that are clearly server/runtime oriented:

* pooled network connections
* sessions
* Node `EventEmitter`
* long-lived cursor and change-stream objects

This module should be treated as server-side infrastructure, not as browser-side code.

#### **6.4 Compatibility helpers are not operational helpers**

The following members exist mainly for compatibility or shell parity:

* `authenticate()`
* `logout()`
* `printShardingStatus()`
* `commandHelp()`

Do not build production control flows around them.

### **7. Confirmed Invariants and Non-Stable Details**

#### **7.1 Confirmed invariants**

| Behavior                                                                                                  | Status      | Why it matters                                                     |
| --------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------ |
| `Db` itself has no `close()` and no resource cleanup step                                                 | ✅ Confirmed | Client, cursor, and stream ownership stay elsewhere                |
| Repeated calls to `collection()`, `admin()`, and `getSiblingDB()` create fresh wrappers                   | ✅ Confirmed | Do not rely on object identity caching                             |
| `collections()`, `getCollectionInfos()`, and `getCollectionNames()` intentionally return different shapes | ✅ Confirmed | Pick the one that matches your downstream code                     |
| `aggregate()` and `watch()` are lazy                                                                      | ✅ Confirmed | Construction is cheap; failure happens on consumption              |
| `createIndexes()` mutates missing `name` fields onto original spec objects                                | ✅ Confirmed | Clone reusable spec objects first                                  |
| Many convenience helpers merge `options` into the command document                                        | ✅ Confirmed | Use low-level command paths for exact execution semantics          |
| `connect()` auto-wires `Model` and `Mongo`                                                                | ✅ Confirmed | Higher-level modules can later resolve back to real driver objects |

#### **7.2 Current implementation details to treat carefully**

| Detail                                                                           | Status                           | Guidance                                                                            |
| -------------------------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------- |
| Database-level aggregation and watch use a synthetic namespace ending in `.1`    | ⚠️ Current implementation detail | Safe to understand; avoid hard-coding against it                                    |
| `ChangeStream` normalizes `startAfter` into `resumeAfter` in the prepended stage | ⚠️ Current implementation detail | Use the documented public option names, but avoid assuming exact internal rewriting |
| `cursor.isClosed()` is shadowed by `cursor.isClosed`                             | ⚠️ Current implementation detail | Read the property, not the method                                                   |
| `printShardingStatus()` and `commandHelp()` only warn                            | 🧪 Compatibility behavior        | Do not treat them as data APIs                                                      |

### **8. Recommended Production Checklist**

Before shipping code that depends on `Db`, verify these points:

* the `MongoClient` is connected before any `Db` command path runs
* raw execution options such as `session` only go through methods that truly forward them separately
* change streams and aggregation cursors are explicitly closed
* credentials are supplied during connection setup, not through `authenticate()`
* collection metadata and collection wrappers are not confused with each other
* reusable index spec objects are cloned before `createIndexes()`
* shell-compatibility helpers are not used as operational dependencies
* pool sizing is tuned at `MongoClient` creation time, not by trying to configure `Db`