---
title: Operational Runbooks
description: CHAPTER 17 — Operational Runbooks and Incident Response
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Operational Runbooks
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter turns the `MongoClient` source behavior into practical production runbooks. It is not a replacement for the API reference or troubleshooting matrix. Instead, it answers a different operational question:

> **When something is failing in production, what should you inspect first, what state proves the failure mode, and what recovery action matches the code?**

`MongoClient` concentrates the most important operational boundaries in a small set of methods: `connect()`, `db()`, `startSession()`, `executeCommand()`, `watch()`, and `close()`. The pool, session, change-stream, `Model`, `Mongo`, and provider layers then add their own state around that root runtime.  

---

### **1. Incident Triage Model**

The fastest way to triage a RawMongo incident is to locate which lifecycle boundary failed.

```text picker
startup failure
  -> connect()
  -> URL / auth / TLS / pool warm-up / helper wiring

operation failure
  -> executeCommand()
  -> pool exists? pool closed? pool saturated? command failed?

transaction failure
  -> ClientSession
  -> local flags + command bridge injection

watch failure
  -> ChangeStream
  -> activated? correct scope? cursor open? stream closed?

helper drift
  -> Model / Mongo globals
  -> wrong client? wrong db? stale cache? closed pool?
```

That model maps directly to the code: `connect()` parses and builds the pool, `executeCommand()` acquires and releases connections, `ClientSession` owns transaction flags, `ChangeStream` initializes lazily, and `Model` / `Mongo` resolve through shared client/default-database state.     

---

### **2. Safe Inspection Helpers**

Use these helpers as **read-only probes**. They inspect visible state from the current implementation; they do not mutate the client.

```js picker
export function inspectMongoClient(client) {
  return {
    hasClient: !!client,
    hasParsedUrl: !!client?.s?.parsedUrl,
    parsedPathname: client?.s?.parsedUrl?.pathname ?? null,
    defaultDbFromParsedUrl:
      client?.s?.parsedUrl?.pathname?.length > 1
        ? client.s.parsedUrl.pathname.slice(1)
        : "test",
    hasPool: !!client?.s?.pool,
    poolClosed: client?.s?.pool?.closed ?? null,
    idleConnections: client?.s?.pool?.available?.length ?? null,
    inUseConnections: client?.s?.pool?.inUse?.size ?? null,
    maxPoolSize: client?.s?.pool?.maxPoolSize ?? null,
    minPoolSize: client?.s?.pool?.minPoolSize ?? null,
  };
}

export function inspectSession(session) {
  return {
    hasSession: !!session,
    hasEnded: session?.hasEnded ?? null,
    inTransaction: session?.inTransaction ?? null,
    isStartingTransaction: session?.isStartingTransaction ?? null,
    txnNumber: session?.txnNumber ?? null,
    hasClusterTime: !!session?.clusterTime,
    hasOperationTime: !!session?.operationTime,
  };
}

export function inspectChangeStream(stream) {
  return {
    hasStream: !!stream,
    isClosed: stream?.isClosed ?? null,
    hasCursor: !!stream?.cursor,
    resumeToken: stream?.resumeToken ?? null,
    parentType: stream?.parent?.collectionName
      ? "collection"
      : stream?.parent?.databaseName
        ? "db"
        : stream?.parent?.connect
          ? "client"
          : "unknown",
  };
}
```

These fields are code-visible today: `MongoClient` stores `s.parsedUrl` and `s.pool`; the pool stores `closed`, `available`, `inUse`, and pool-size fields; `ClientSession` stores transaction flags; and `ChangeStream` stores `cursor`, `isClosed`, and `resumeToken`.    

> **Warning**
> These probes are for diagnostics. `client.s`, pool arrays, `Model._client`, and `Mongo._client` are implementation details, not stable public extension points.

---

### **3. Runbook Index**

| Incident                               | Primary proof                                        | First recovery action                                         |
| -------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------- |
| Startup fails                          | `connect()` rejects                                  | inspect URL/auth/TLS/pool settings; do not proceed to helpers |
| Operation says client is not connected | `client.s.pool === null`                             | call and await `connect()` before operations                  |
| Operation says pool is closed          | `client.s.pool.closed === true`                      | stop using that client; create or rewire a live runtime       |
| Pool wait queue timeout                | `inUse.size >= maxPoolSize` and no idle connections  | reduce concurrency or raise pool maximum deliberately         |
| Transaction state error                | session flags conflict with method call              | start a fresh session or correct transaction boundaries       |
| Change stream does nothing             | `stream.cursor === null` and no activation path used | attach `"change"` listener or consume with iterator APIs      |
| Change stream is too broad             | parent type is `client`                              | use `db.watch()` or `collection.watch()` instead              |
| Wrong database / helper drift          | global `Model` / `Mongo` defaults point elsewhere    | use explicit client/db handles or reset helper caches         |
| Shutdown appears incomplete            | streams/sessions/helper caches still exist           | close stream, end session, clear caches, then close pool      |

---

### **4. Runbook A — Startup / `connect()` Failure**

#### **Signal**

The failure happens before any collection or model operation succeeds:

```js picker
try {
  await client.connect();
} catch (err) {
  console.error("Mongo startup failed:", err);
}
```

#### **Code-backed cause area**

`connect()` does all startup work in one method:

1. parses `this.url`,
2. extracts host, port, username, password, `authSource`, `minPoolSize`, and `maxPoolSize`,
3. constructs `ConnectionPool`,
4. wires pool `"error"` and `"close"` relays,
5. awaits `pool.connect()`,
6. wires `Model` and `Mongo`,
7. sets the default DB from the URI path or `"test"`. 

#### **Immediate checks**

```js picker
function redactMongoUrl(raw) {
  try {
    const url = new URL(raw);
    if (url.username) url.username = "***";
    if (url.password) url.password = "***";
    return url.toString();
  } catch {
    return "<invalid-url>";
  }
}

console.log({
  url: redactMongoUrl(client.url),
  options: {
    minPoolSize: client.options?.minPoolSize,
    maxPoolSize: client.options?.maxPoolSize,
    tls: client.options?.tls,
  },
});
```

#### **Recovery**

Use a startup-only recovery decision:

| Finding                          | Action                                                           |
| -------------------------------- | ---------------------------------------------------------------- |
| URL is malformed                 | fix the connection string before retrying                        |
| wrong DB default                 | put the intended DB in the URI path                              |
| auth source mismatch             | use `?authSource=...` in the URI                                 |
| TLS mismatch                     | set constructor `{ tls: true }` when the deployment requires TLS |
| pool size too aggressive         | lower startup minimum; the pool warms its configured minimum     |
| provider app should keep booting | use provider-level lazy connect or `failFast=false`              |

> **Warning**
> The raw client stores `client.url` verbatim. Do not log it without redaction when credentials are embedded.

---

### **5. Runbook B — “Client Must Be Connected” vs “Pool Is Closed”**

These two failures look similar from application code, but they prove different states.

#### **State 1 — Never connected**

`executeCommand()` throws `"Client must be connected before running operations"` when no pool exists. 

```js picker
const state = inspectMongoClient(client);

if (!state.hasPool) {
  console.error("Client exists, but connect() has not created a pool yet.");
}
```

##### **Recovery**

Call and await `connect()` before running operations:

```js picker
await client.connect();
await client.db().command({ ping: 1 });
```

#### **State 2 — Previously connected, now closed**

The pool’s `close()` method marks the pool closed, destroys tracked connections, empties `available`, and clears `inUse`. Later `acquire()` calls fail through the pool path, not through the “no pool” path. 

```js picker
const state = inspectMongoClient(client);

if (state.hasPool && state.poolClosed) {
  console.error("Client still has a pool reference, but the pool is closed.");
}
```

##### **Recovery**

Do not keep using helper layers that still point at the closed client. In a direct application, create and connect a fresh client or ensure your lifecycle owner reconnects cleanly. In a provider-managed application, prefer the manager’s `ready()` / `connect()` path instead of manually reusing a closed raw client.

> **Warning**
> `MongoClient.close()` does not clear `Model` / `Mongo` helper globals. A helper can still resolve and then fail on the next operation because the underlying pool is closed.  

---

### **6. Runbook C — Pool Saturation / Wait Queue Timeout**

#### **Signal**

Operations fail with:

```text picker
Connection pool wait queue timeout
```

#### **Code-backed cause area**

`ConnectionPool.acquire()` tries:

1. reuse an idle connection with `available.pop()`,
2. create a new connection if `inUse.size < maxPoolSize`,
3. otherwise poll every 10 ms and reject after 5000 ms with `"Connection pool wait queue timeout"`. 

#### **Immediate probe**

```js picker
const state = inspectMongoClient(client);

console.log({
  idleConnections: state.idleConnections,
  inUseConnections: state.inUseConnections,
  maxPoolSize: state.maxPoolSize,
  poolClosed: state.poolClosed,
});
```

#### **Interpretation**

| Probe result                                                  | Meaning                                                           |
| ------------------------------------------------------------- | ----------------------------------------------------------------- |
| `poolClosed === true`                                         | not saturation; the pool is shut down                             |
| `inUseConnections < maxPoolSize`                              | connection creation or command execution may be failing elsewhere |
| `inUseConnections >= maxPoolSize` and `idleConnections === 0` | likely pool saturation                                            |
| many long-lived streams/cursors                               | operations may be holding resources longer than expected          |

#### **Recovery**

* Reduce concurrent in-flight operations.
* Increase `maxPoolSize` only when the database and app can support more concurrent sockets.
* Prefer incremental cursor consumption over eager `toArray()` for large reads.
* Close streams and cursors explicitly when the operation is finished.
* Avoid creating one client per request; reuse one connected runtime.

> **Tip**
> `maxPoolSize` controls how many in-use connections the pool can create before the wait queue path is used. It does not make one command faster.

---

### **7. Runbook D — Transaction Failure**

#### **Signal**

You see one of these exact session-state errors:

```text picker
Transaction already in progress
Session has ended
No transaction in progress
```

#### **Code-backed cause area**

`ClientSession` owns local transaction flags. `startTransaction()` refuses nested starts and ended sessions, then sets `inTransaction`, `isStartingTransaction`, increments `txnNumber`, and stores `txnOptions`. `commitTransaction()` and `abortTransaction()` both require an active transaction and delegate command execution back through `client.executeCommand("admin", ...)`. 

#### **Immediate probe**

```js picker
console.log(inspectSession(session));
```

#### **Interpretation**

| Probe result                                              | Likely cause                                                     |
| --------------------------------------------------------- | ---------------------------------------------------------------- |
| `hasEnded === true`                                       | the session was ended and should not be reused                   |
| `inTransaction === true` before `startTransaction()`      | nested transaction start                                         |
| `inTransaction === false` before commit/abort             | commit/abort called outside an active transaction                |
| `isStartingTransaction === true` after no command has run | transaction was started but no first command has consumed it yet |

#### **Recovery**

Use a fresh session when state is ambiguous:

```js picker
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await client.db("app").command({
      insert: "events",
      documents: [{ type: "transaction-started" }]
    }, { session });
  });
} finally {
  session.endSession();
}
```

#### **Transaction-safe path**

For transaction-critical work, prefer `db.command(..., { session })` or `client.executeCommand(..., { session })`. That is where the source visibly injects `lsid`, `txnNumber`, `autocommit`, and first-command `startTransaction`. 

> **Warning**
> `endSession()` is fire-and-forget: it marks `hasEnded = true`, sends `endSessions`, passes `{ session: null }`, and suppresses errors with `.catch(() => {})`. Treat it as local cleanup, not as a confirmed server acknowledgement. 

---

### **8. Runbook E — Change Stream Does Nothing**

#### **Signal**

A stream object exists, but no changes are emitted or read.

```js picker
const stream = client.db("app").watch();
console.log(inspectChangeStream(stream));
```

#### **Code-backed cause area**

`ChangeStream` is lazy. It initializes the underlying cursor when:

* a `"change"` listener is added, or
* `next()`, `hasNext()`, or async iteration is used.

The constructor sets `cursor = null`, `isClosed = false`, and seeds `resumeToken` from `options.resumeAfter || options.startAfter || null`. 

#### **Immediate checks**

```js picker
const state = inspectChangeStream(stream);

if (!state.hasCursor && !state.isClosed) {
  console.log("Stream exists but has not been activated yet.");
}
```

#### **Activate intentionally**

Evented mode:

```js picker
stream.on("change", (change) => {
  console.log(change);
});

stream.on("error", (err) => {
  console.error("change stream error:", err);
});
```

Iterator mode:

```js picker
for await (const change of stream) {
  console.log(change);
  break;
}
```

#### **Recovery**

| Finding                                             | Action                                                                          |
| --------------------------------------------------- | ------------------------------------------------------------------------------- |
| `hasCursor === false`                               | attach a `"change"` listener or call iterator APIs                              |
| `isClosed === true`                                 | create a new stream                                                             |
| parent type is `client` but only DB scope is needed | switch to `client.db("name").watch()`                                           |
| resume needed                                       | pass `resumeAfter` on the next stream and persist `change._id` after processing |

`ChangeStream.next()` updates `resumeToken` from `change._id`, and `close()` marks the stream closed, closes the cursor if present, and emits `"close"`.  

---

### **9. Runbook F — Change Stream Is Too Broad or Requires Unexpected Privileges**

#### **Signal**

A watcher sees more namespaces than expected, or the server rejects the watch due to permissions.

#### **Code-backed cause area**

When the parent is `MongoClient`, `ChangeStream._initCursor()` sets `allChangesForCluster = true` and creates an aggregation cursor against `admin.1`. The `MongoClient.watch()` comment also says it watches the entire cluster and requires admin privileges.  

#### **Immediate probe**

```js picker
console.log(inspectChangeStream(stream).parentType);
```

#### **Recovery**

Use the narrowest parent that matches the job:

```js picker
// Collection scope
const collectionStream = client.db("app").collection("users").watch();

// Database scope
const dbStream = client.db("app").watch();

// Cluster scope
const clusterStream = client.watch();
```

> **Warning**
> `client.watch()` is not a shorthand for database watch. It is the cluster-wide path in the current implementation.

---

### **10. Runbook G — Wrong Database or Helper Drift**

#### **Signal**

Operations run against `"test"` or a different database than expected. `Model` or `Mongo` helpers appear to use a different client than the explicit code path.

#### **Code-backed cause area**

`MongoClient.db()` uses the parsed URI path after `connect()`, otherwise `"test"`. `connect()` also wires `Model` and `Mongo` by calling `Model.setClient(this)`, `Mongo.setClient(this)`, assigning `Model._dbName`, and calling `Mongo.setDbName(defaultDb)`. 

`Mongo` resolves its client from `options.client || Mongo._client || Model._client`, resolves the DB from `options.dbName || Mongo._dbName || Model._dbName || "test"`, and returns `client.db(dbName).collection(collectionName)` directly. 

`Model` resolves the client from subclass or global state, allows an undefined DB name so `MongoClient.db(undefined)` can resolve it, and caches collection handles by client epoch, client, DB name, and collection name. 

#### **Immediate checks**

```js picker
console.log({
  client: inspectMongoClient(client),
  mongoDefaults: {
    hasMongoClient: !!Mongo._client,
    mongoDbName: Mongo._dbName ?? null,
  },
  modelDefaults: {
    hasModelClient: !!Model._client,
    modelDbName: Model._dbName ?? null,
    modelEpoch: Model._clientEpoch,
  },
});
```

#### **Recovery**

| Situation                            | Recovery                                                     |
| ------------------------------------ | ------------------------------------------------------------ |
| `db()` was called before `connect()` | pass an explicit DB name or call `connect()` first           |
| wrong global helper client           | use explicit `client.db(...).collection(...)`                |
| wrong `Mongo` database               | pass `Mongo.collection("users", { client, dbName })`         |
| model cache confusion                | call `Model.clearCaches({ global: true })` where appropriate |
| multi-client app                     | avoid shared `Model` / `Mongo` defaults for isolated paths   |

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "app"
});
```

> **Tip**
> In multi-client deployments, explicit handles are the safest incident-recovery path because they bypass shared helper default resolution.

---

### **11. Runbook H — Shutdown Does Not Fully Drain Resources**

#### **Signal**

The process still has activity after `await client.close()`, or helper calls continue to resolve after shutdown.

#### **Code-backed cause area**

`MongoClient.close()` only checks `this.s.pool` and delegates to `pool.close()`. The pool marks itself closed, destroys tracked idle and in-use connections, empties `available`, and clears `inUse`. It does not end sessions, close change streams, clear `Model` caches, or clear `Mongo` defaults.  

#### **Correct shutdown sequence**

```js picker
try {
  // application work
} finally {
  if (stream) await stream.close();
  if (session) session.endSession();
  if (Model?.clearCaches) Model.clearCaches({ global: true });
  await client.close();
}
```

#### **Interpretation**

| Resource        | Owner                            | Cleanup method           |
| --------------- | -------------------------------- | ------------------------ |
| change stream   | `ChangeStream`                   | `await stream.close()`   |
| session         | `ClientSession`                  | `session.endSession()`   |
| model caches    | `Model`                          | `Model.clearCaches(...)` |
| provider caches | `RawMongoManager`                | `await manager.close()`  |
| socket pool     | `MongoClient` / `ConnectionPool` | `await client.close()`   |

In provider-managed apps, the manager’s `close()` waits for any in-flight connect attempt, wraps `client.close()` in a timeout, then clears its cached `Db`, `Admin`, `Schema`, `Migrator`, and `GridFSBucket` handles. 

---

### **12. Runbook I — Provider Boot or Teardown Incident**

#### **Signal**

A RawNode app either fails during boot or logs that Mongo will connect lazily.

#### **Code-backed cause area**

`RawMongoServiceProvider.boot()` resolves the manager and settings, optionally wires cache into `Model`, and then branches on `settings.eagerConnect`. When eager connection is disabled, it logs that Mongo will connect lazily via `mongo.ready()` or `mongo.connect()`. When eager connection is enabled, it awaits `manager.connect()`, logs the redacted URL, DB, and pool range on success, and rethrows only when `settings.failFast` is truthy. 

The provider’s `teardown()` resolves `'mongo'` and calls `manager.close()`, catching close failures and logging a warning. 

#### **Immediate checks**

| Question                                     | Check                                             |
| -------------------------------------------- | ------------------------------------------------- |
| Should boot connect immediately?             | `settings.eagerConnect`                           |
| Should boot fail hard on connection failure? | `settings.failFast`                               |
| Is the URL safe to log?                      | use `settings.redactedUrl` / `mongo.settings.url` |
| Did provider close manager-owned handles?    | manager `close()` resets cached handles           |

#### **Recovery**

* If lazy mode is expected, call `await app.resolve("mongo").ready()` before first DB use.
* If boot should stop on Mongo failure, enable fail-fast behavior in provider settings.
* If logs expose secrets, read `mongo.settings` instead of raw `client.url`.
* If shutdown failed, retry provider teardown or call `manager.close()` directly from the owning lifecycle layer.

---

### **13. Incident Notes Template**

Use this template when recording a RawMongo incident.

````md
## RawMongo Incident Note

### Impact
- Affected service:
- Affected database:
- Affected operation:

### Boundary
- [ ] connect()
- [ ] executeCommand()
- [ ] ConnectionPool.acquire()
- [ ] ClientSession
- [ ] ChangeStream
- [ ] Model / Mongo helper resolution
- [ ] MongoServiceProvider / RawMongoManager

### Observed error
```text picker
paste exact error here
````

### Runtime state

```js picker
inspectMongoClient(client)
inspectSession(session)
inspectChangeStream(stream)
```

### Recovery applied

* [ ] connected client
* [ ] replaced closed client
* [ ] reduced concurrency
* [ ] raised maxPoolSize
* [ ] switched watch scope
* [ ] ended session
* [ ] closed stream
* [ ] cleared model caches
* [ ] used provider manager close/ready path

### Follow-up

* Prevent repeated connect/close loops:
* Add explicit DB name:
* Replace shared helper with explicit client:
* Add shutdown sequence:

````

---

### **14. Final Runbook Rule**

The safest incident-response rule for this module is:

```text picker
Find the owner first, then recover at that layer.
````

That means:

* startup failures belong to `connect()` or the provider manager,
* operation failures belong to `executeCommand()` and the pool,
* transaction failures belong to `ClientSession`,
* stream failures belong to `ChangeStream`,
* helper drift belongs to `Model` / `Mongo`,
* shutdown issues belong to the resource owner, not only to `MongoClient.close()`.

`MongoClient` is the root runtime coordinator, but it is not the owner of every object it creates or wires. Production recovery is safest when each resource is inspected and cleaned up at the same layer where the source code defines its lifecycle.


