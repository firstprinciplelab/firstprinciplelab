---
title: Deployment Profiles
description: CHAPTER 18 — Deployment Profiles, Runtime Assumptions, and Operational Playbooks
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: Deployment Profiles
tags: [rawmongo, db, database]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`Db` is safe to use in several deployment styles, but its responsibilities stay narrow in every one of them. It does not own sockets, sessions, credentials, pool sizing, logging, retries, validation, or shutdown. Those concerns live in `MongoClient`, returned cursor/stream objects, or application code. This chapter documents how to place `Db` correctly in production applications, maintenance scripts, tests, and higher-level RawMongo usage.

### **1. Runtime Assumptions**

`Db` belongs to the server-side RawMongo driver layer.

#### **1.1 Confirmed runtime shape**

| Assumption                                 | Status                         | Evidence from module integration                                                                          |
| ------------------------------------------ | ------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Server-side JavaScript runtime             | ✅ Confirmed                    | Uses `MongoClient`, pooled network connections, cursor objects, and `EventEmitter`-based adjacent modules |
| ESM module style                           | ✅ Confirmed                    | Adjacent files use `import` / `export` syntax                                                             |
| Connected client required for network work | ✅ Confirmed                    | All command paths ultimately call `MongoClient.executeCommand()`                                          |
| Browser runtime support                    | ⚠️ Not shown                   | Nothing in `Db` demonstrates browser-safe transport behavior                                              |
| Worker/runtime portability                 | ⚠️ Depends on adjacent modules | `Db` itself is lightweight, but the client/pool/protocol stack is Node/server-oriented                    |
| Built-in retry policy                      | ❌ Not implemented in `Db`      | `Db` delegates once to the client/cursor path                                                             |
| Built-in validation/sanitization           | ❌ Not implemented in `Db`      | Commands, names, options, and pipelines are caller-owned                                                  |

> Warning
> Treat `Db` as backend infrastructure. Do not expose it directly to browser code or untrusted request bodies.

### **2. Deployment Profiles**

#### **2.1 Long-running application server**

This is the most natural deployment profile for `Db`.

```text picker
process start
   │
   ▼
create one MongoClient
   │
   ▼
await client.connect()
   │
   ▼
create Db wrappers as needed
   │
   ▼
run requests/jobs
   │
   ▼
close streams/cursors
   │
   ▼
await client.close()
```

##### **Recommended pattern**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient(process.env.MONGO_URL).connect();

export function db(name = 'app') {
  return client.db(name);
}

export async function shutdownMongo() {
  await client.close();
}
```

##### **Why this fits `Db`**

| Behavior                         | Impact                                                                   |
| -------------------------------- | ------------------------------------------------------------------------ |
| `Db` creation is local and cheap | You can create wrappers near use sites                                   |
| `MongoClient` owns the pool      | Keep one client per deployment target rather than one client per request |
| `Db` has no `close()`            | Shutdown belongs to client/cursor/stream objects                         |

---

#### **2.2 Request/response handler**

Inside a request handler, prefer reusing an existing client and creating lightweight `Db` or `Collection` wrappers as needed.

##### **Good pattern**

```js picker
async function handleRequest(req) {
  const appDb = client.db('app');
  const users = appDb.collection('users');

  return users.findOne({ email: req.email });
}
```

##### **Avoid**

```js picker
async function handleRequest(req) {
  const client = await new MongoClient(process.env.MONGO_URL).connect();
  const result = await client.db('app').command({ ping: 1 });
  await client.close();
  return result;
}
```

Opening and closing a client per request works against the pool model. `Db` is cheap; the client is the expensive object.

---

#### **2.3 Background worker**

Background workers often use cursors, long-running aggregation, or change streams. In that profile, resource cleanup matters more than wrapper creation.

```js picker
const db = client.db('app');
const stream = db.watch();

try {
  for await (const change of stream) {
    await processChange(change);
  }
} finally {
  await stream.close();
}
```

##### **Worker checklist**

| Check                                         | Reason                                                   |
| --------------------------------------------- | -------------------------------------------------------- |
| close every `ChangeStream`                    | `db.watch()` becomes long-lived after consumption starts |
| close every active `AggregationCursor`        | `db.aggregate()` may own a server cursor after execution |
| keep client ownership outside the worker loop | one client can serve many jobs                           |
| use bounded concurrency                       | `Db` does not throttle pool usage                        |

---

#### **2.4 Maintenance script**

For one-off scripts, a single connected client and explicit `try/finally` is enough.

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient(process.env.MONGO_URL).connect();

try {
  const db = client.db('app');

  await db.createIndexes('users', [
    { key: { email: 1 }, name: 'email_1' },
    { key: { createdAt: -1 }, name: 'createdAt_-1' }
  ]);
} finally {
  await client.close();
}
```

##### **Script guidance**

* Use `db.command()` when exact execution options matter.
* Use convenience helpers when their command shape is exactly what you want.
* Clone reusable index specs before `createIndexes()` if mutation matters.

---

#### **2.5 Test suite / unit-test profile**

`Db` can be tested without a live server by passing a fake client that implements the methods `Db` actually calls.

##### **Minimal fake client**

```js picker
import { Db } from '#rawmongo';

const calls = [];

const fakeClient = {
  db(name) {
    return new Db(this, name);
  },

  async executeCommand(dbName, command, options = {}) {
    calls.push({ dbName, command, options });
    return { ok: 1, cursor: { firstBatch: [] } };
  }
};

const db = new Db(fakeClient, 'app');

await db.command({ ping: 1 });

console.log(calls);
```

##### **Why this works**

`Db` depends on a small runtime contract:

| Required fake-client capability            | Needed by                                                         |
| ------------------------------------------ | ----------------------------------------------------------------- |
| `executeCommand(dbName, command, options)` | command helpers                                                   |
| `db(name)`                                 | `getSiblingDB()`                                                  |
| optional `startSession()`                  | only when your test exercises session patterns through the client |

`Db` does not require a real pool for local wrapper tests.

### **3. Configuration Ownership**

`Db` stores constructor-time options, but it does not own deployment configuration.

#### **3.1 Configuration boundary table**

| Configuration area         | Owned by                                         | `Db` role                                                        |
| -------------------------- | ------------------------------------------------ | ---------------------------------------------------------------- |
| URI parsing                | `MongoClient`                                    | receives selected database name                                  |
| authentication credentials | `MongoClient` / connection setup                 | no runtime auth through `Db`                                     |
| TLS                        | `MongoClient` / pool                             | no TLS option on `Db`                                            |
| pool size                  | `MongoClient` / `ConnectionPool`                 | no pool knobs                                                    |
| sessions                   | `MongoClient` / `ClientSession`                  | can receive sessions only through correct execution-option paths |
| transactions               | `ClientSession` + `MongoClient.executeCommand()` | no transaction state on `Db`                                     |
| read/write concerns        | stored if direct constructor used                | not auto-injected by `db.js`                                     |
| validation                 | application code                                 | no validation layer                                              |
| logging/redaction          | application code                                 | no logger abstraction                                            |

#### **3.2 What constructor options are good for**

Direct `new Db(client, name, options)` stores metadata:

```js picker
const db = new Db(client, 'app', {
  readPreference: 'secondary',
  readConcern: { level: 'majority' }
});
```

This is useful only when your application wants those values available on the instance.

> Warning
> In this file, stored constructor options are not automatically applied to all outgoing commands.

### **4. Environment Variable Pattern**

`Db` does not read environment variables. The application should resolve environment configuration before constructing the client.

```js picker
const uri = process.env.MONGO_URL;

if (!uri) {
  throw new Error('MONGO_URL is required');
}

const client = await new MongoClient(uri).connect();
const db = client.db();
```

##### **Safe logging**

```js picker
console.log({
  event: 'mongo.connected',
  db: db.getName()
});
```

Avoid logging the URI because it may contain credentials.

### **5. Graceful Shutdown Playbook**

Because `Db` owns no resources directly, graceful shutdown means closing the resources created around it.

#### **5.1 Shutdown order**

```text picker
stop accepting new work
   │
   ▼
close change streams
   │
   ▼
close active cursors
   │
   ▼
end sessions still owned by the app
   │
   ▼
close MongoClient
```

#### **5.2 Example**

```js picker
const activeStreams = new Set();
const activeCursors = new Set();

function watchDatabase(db) {
  const stream = db.watch();
  activeStreams.add(stream);

  stream.on('close', () => {
    activeStreams.delete(stream);
  });

  return stream;
}

function aggregateDatabase(db, pipeline) {
  const cursor = db.aggregate(pipeline);
  activeCursors.add(cursor);
  return cursor;
}

async function shutdown(client) {
  for (const stream of activeStreams) {
    await stream.close();
  }

  for (const cursor of activeCursors) {
    await cursor.close();
  }

  await client.close();
}
```

> Note
> `AbstractCursor.close()` catches and ignores `killCursors` cleanup errors. A clean local close does not prove the server accepted the cleanup command.

### **6. Observability Playbook**

`Db` has no logging hooks and emits no events. Observe the adjacent objects.

#### **6.1 Client-level transport observation**

```js picker
client.on('error', (err) => {
  console.error('mongo client error:', err.message);
});

client.on('close', () => {
  console.log('mongo client closed');
});
```

#### **6.2 Change-stream observation**

```js picker
const stream = db.watch();

stream.on('error', (err) => {
  console.error('change stream error:', err.message);
});

stream.on('close', () => {
  console.log('change stream closed');
});

stream.on('change', (change) => {
  console.log('change received:', change._id);
});
```

#### **6.3 Command-level safe logging**

Log command names, not full command documents.

```js picker
function commandName(command) {
  return Object.keys(command)[0];
}

async function loggedCommand(db, command, options) {
  console.log({
    event: 'db.command.start',
    db: db.getName(),
    command: commandName(command)
  });

  return db.command(command, options);
}
```

##### **Avoid logging full inputs for**

| Method                    | Why                                           |
| ------------------------- | --------------------------------------------- |
| `addUser()`               | contains password as `pwd`                    |
| `command()`               | arbitrary sensitive fields                    |
| `executeDbAdminCommand()` | arbitrary admin command fields                |
| `watch()`                 | resume tokens and pipeline contents           |
| `aggregate()`             | pipeline contents may reveal application data |

### **7. Deployment-Safe Session Pattern**

Sessions belong to the client and must be passed only through APIs that preserve true execution options.

#### **7.1 Safe pattern**

```js picker
const session = client.startSession();

try {
  await db.command({ ping: 1 }, { session });
} finally {
  session.endSession();
}
```

#### **7.2 Unsafe helper pattern**

```js picker
await db.createCollection('events', { session });
```

That puts `session` into the command document.

#### **7.3 Admin session pattern**

```js picker
const session = client.startSession();

try {
  await db.executeDbAdminCommand({
    getParameter: 1,
    logComponentVerbosity: 1
  }, { session });
} finally {
  session.endSession();
}
```

### **8. Deployment-Safe Change Stream Pattern**

A database-wide change stream is powerful and should be explicitly scoped and cleaned up.

```js picker
const stream = db.watch([
  { $match: { operationType: 'insert' } }
]);

try {
  for await (const change of stream) {
    await handleInsert(change);
  }
} finally {
  await stream.close();
}
```

#### **8.1 Prefer narrower scope when possible**

| Need                       | Better API                    |
| -------------------------- | ----------------------------- |
| watch one collection       | `db.collection(name).watch()` |
| watch one database         | `db.watch()`                  |
| watch the whole deployment | `client.watch()`              |

Use the narrowest scope that matches the application requirement.

### **9. Deployment-Safe Metadata Pattern**

Avoid repeated metadata round trips when one call can serve several needs.

#### **9.1 Less efficient**

```js picker
const names = await db.getCollectionNames();
const infos = await db.getCollectionInfos();
```

#### **9.2 Better**

```js picker
const infos = await db.getCollectionInfos({}, { nameOnly: true });
const names = infos.map(info => info.name);
```

#### **9.3 Wrapper creation from metadata**

```js picker
const tenantCollections = infos
  .filter(info => info.name.startsWith('tenant_'))
  .map(info => db.collection(info.name));
```

This avoids calling both `collections()` and `getCollectionInfos()` when you only need one metadata command.

### **10. Deployment-Safe Index Pattern**

`createIndexes()` is efficient, but mutates missing names onto spec objects.

#### **10.1 Safe reusable specs**

```js picker
const baseSpecs = [
  { key: { email: 1 } },
  { key: { createdAt: -1 } }
];

await db.createIndexes(
  'users',
  baseSpecs.map(spec => ({ ...spec }))
);
```

#### **10.2 Explicit names avoid generated-name mutation logic**

```js picker
await db.createIndexes('users', [
  { key: { email: 1 }, name: 'email_1' },
  { key: { createdAt: -1 }, name: 'createdAt_-1' }
]);
```

### **11. Operational Anti-Patterns**

| Anti-pattern                                  | Why it is unsafe or inefficient           | Better pattern                               |
| --------------------------------------------- | ----------------------------------------- | -------------------------------------------- |
| Creating a new `MongoClient` per request      | defeats pool reuse                        | one long-lived client                        |
| Treating `Db` as resource-owning              | `Db` has no `close()` and owns no sockets | close cursors, streams, and client           |
| Exposing `db.command(req.body)`               | arbitrary command execution               | allowlisted operations                       |
| Passing untrusted objects as helper `options` | options can reshape commands              | build allowlisted options                    |
| Using `db.logout()` for security              | no real logout occurs                     | close client / rotate credentials externally |
| Using `db.authenticate()` for runtime auth    | always throws                             | put credentials in URI                       |
| Calling `toArray()` on large cursor results   | materializes everything                   | async iteration                              |
| Leaving `db.watch()` open                     | long-lived cursor/resource                | explicit `close()`                           |
| Depending on `collections()` for metadata     | metadata is discarded                     | `getCollectionInfos()`                       |

### **12. Deployment Troubleshooting Matrix**

| Symptom                                                                               | Likely deployment issue                                     | How to confirm                                 | Fix                                             |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------- |
| frequent `Connection pool wait queue timeout`                                         | too much concurrent command work or too-small pool          | check concurrency and client `maxPoolSize`     | limit concurrency or increase pool size         |
| shutdown hangs or leaves work active                                                  | streams/cursors not closed before client shutdown           | track active `ChangeStream` / cursor instances | close streams and cursors first                 |
| commands fail after startup with `Client must be connected before running operations` | `client.connect()` did not complete before `Db` use         | inspect startup ordering                       | await connect before exporting active use paths |
| commands fail after shutdown with `Pool is closed`                                    | code used a `Db` after `client.close()`                     | inspect lifecycle ordering                     | stop work before closing client                 |
| wrong default database name                                                           | `client.db()` called before connect or URI path not present | log `db.getName()` after connect               | pass explicit database name or connect first    |
| session not applied                                                                   | helper merged `session` into command document               | reproduce with `db.command(cmd, { session })`  | use true execution-option methods               |
| memory spike during aggregation                                                       | `toArray()` on large results                                | compare with async iteration                   | use `for await` and batch sizing                |
| unexpected admin command effect                                                       | `executeDbAdminCommand()` accepts arbitrary command object  | audit call sites                               | restrict admin command builders                 |
| password appeared in logs                                                             | raw `addUser()` data logged                                 | search logs for `pwd` / username               | redact before logging                           |

### **13. Deployment Checklist**

Before deploying code that uses `Db`, verify:

| Check                                                                                                       | Status                                |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| one connected `MongoClient` is reused per deployment target                                                 | ✅ Recommended                         |
| `client.connect()` completes before `Db` command paths are used                                             | ✅ Required                            |
| `client.close()` is called during shutdown                                                                  | ✅ Required for pool cleanup           |
| active change streams are closed explicitly                                                                 | ✅ Required for clean stream lifecycle |
| active aggregation cursors are closed or exhausted                                                          | ✅ Recommended                         |
| sessions are created from the client and ended explicitly                                                   | ✅ Required when used                  |
| session-aware work uses `command()`, `runCommand()`, `executeDbAdminCommand()`, `aggregate()`, or `watch()` | ✅ Required for correct option routing |
| raw command endpoints are not exposed to untrusted input                                                    | ✅ Required for security               |
| helper options are allowlisted when user-influenced                                                         | ✅ Required for safety                 |
| large result sets use async iteration instead of `toArray()`                                                | ✅ Recommended                         |
| index specs are cloned when mutation is undesirable                                                         | ✅ Recommended                         |
| logs avoid connection strings, passwords, full command docs, and resume tokens                              | ✅ Required for secret safety          |

### **14. Confirmed Implementation Notes**

| Behavior                                                              | Status      | Why it matters                                                                  |
| --------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------- |
| `Db` is lightweight and owns no network resources                     | ✅ Confirmed | Safe to create wrappers freely                                                  |
| `MongoClient` owns connection lifecycle and pool configuration        | ✅ Confirmed | Deployment config belongs at the client layer                                   |
| `Db` does not read environment variables                              | ✅ Confirmed | Application startup owns configuration resolution                               |
| `Db` has no logging hooks or events                                   | ✅ Confirmed | Observe `MongoClient` and `ChangeStream` instead                                |
| `Db` has no built-in retry, validation, sanitization, or redaction    | ✅ Confirmed | Application code owns safety boundaries                                         |
| `db.watch()` and `db.aggregate()` create lazy resource-owning objects | ✅ Confirmed | Close returned streams/cursors after use                                        |
| `createIndexes()` may mutate caller-owned specs                       | ✅ Confirmed | Clone reusable specs or provide explicit names                                  |
| Helper `options` often become command document fields                 | ✅ Confirmed | Use raw command paths for exact execution semantics                             |
| `authenticate()` and `logout()` are not deployment auth controls      | ✅ Confirmed | Use connection-string credentials and `client.close()`                          |
| Default database resolution is owned by `MongoClient.db()`            | ✅ Confirmed | Call after connect or pass explicit names for deterministic deployment behavior |


