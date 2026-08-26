---
title: Production Readiness Runbook
description: CHAPTER 18 — Production Readiness Runbook & Incident Response
section: rawmongo-change-stream
docPath: rawmongo/change-stream
category: Production Readiness Runbook
sourceFile: src/rawmongo/driver/change-stream.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter is a production runbook for operating `ChangeStream` in real services. It does not introduce new APIs. It converts the source-proven behavior of `driver/change_stream.js` into startup, runtime, shutdown, incident-response, and deployment checklists.

The key facts remain unchanged: `ChangeStream` is lazy, stores its watched `parent`, `pipeline`, `options`, `cursor`, `isClosed`, and `resumeToken`, initializes an aggregation cursor only on first use, supports pull and evented consumption, and closes explicitly through `close()`. 

---

### **2. Production Readiness Model**

A production change-stream worker has five separate lifecycle concerns:

| Concern                       | Owner                                            | Source-proven behavior                                                                                                        |
| ----------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Connection                    | `MongoClient` / provider manager                 | Commands require a connected pool; otherwise `executeCommand()` throws `Client must be connected before running operations`.  |
| Stream object                 | `ChangeStream`                                   | Constructed lazily; stores parent, pipeline, options, cursor, close flag, and resume token.                                   |
| Cursor execution              | `AggregationCursor` / `AbstractCursor`           | Builds aggregate / `getMore`, stores batches, decodes lazily, and issues best-effort `killCursors` on close.                  |
| Session / transaction context | `ClientSession` + `MongoClient.executeCommand()` | Session state lives outside the stream; command injection happens in `executeCommand()`.                                      |
| Application shutdown          | Caller                                           | Only `ChangeStream.close()` sets stream-level `isClosed` and emits stream `close`.                                            |

> **Warning**
> Do not collapse these concerns into one “database is connected” check. A connected client, an open stream, a live cursor, an active session, and a running worker are distinct states in this implementation.

---

### **3. Startup Runbook**

#### **3.1 Raw driver startup**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const stream = client
  .db('app')
  .collection('users')
  .watch([], {
    fullDocument: 'updateLookup',
    batchSize: 100
  });

try {
  await stream.hasNext(); // force lazy startup under your own try/catch
} catch (err) {
  await stream.close();
  await client.close();
  throw err;
}
```

This sequence aligns with the source. `MongoClient.connect()` creates the pool and auto-wires ORM/factory globals; `ChangeStream` itself does not contact MongoDB until `hasNext()`, `next()`, async iteration, or a `change` listener forces `_initCursor()`.  

#### **3.2 Provider-managed startup**

```js picker
const mongo = app.resolve('mongo');

await mongo.ready();

const stream = mongo
  .db()
  .collection('users')
  .watch([], { batchSize: 100 });
```

`RawMongoManager.ready()` aliases `connect()`, and `db()` returns a standard driver `Db` handle. The provider does not create a special change-stream service; stream creation still happens through normal `.watch(...)` surfaces. 

#### **3.3 Startup checklist**

| Step                  | Check                                                         | Why                                                        |
| --------------------- | ------------------------------------------------------------- | ---------------------------------------------------------- |
| Connect first         | `await client.connect()` or `await manager.ready()`           | Command execution requires `this.s.pool`.                  |
| Choose scope          | collection, db, or client                                     | Scope changes cursor namespace and cluster privileges.     |
| Set options once      | prepare `fullDocument`, `batchSize`, `resumeAfter`, `session` | `options` is stored by reference and startup is lazy.      |
| Force init if needed  | `await stream.hasNext()`                                      | Converts lazy startup into an explicit awaited operation.  |
| Register errors early | `stream.on('error', ...)` before event mode                   | `_streamEvents()` emits runtime errors while open.         |

> **Tip**
> In evented workers, an explicit startup probe with `hasNext()` can make initialization failures easier to handle than relying only on the constructor’s `newListener` auto-start hook.

---

### **4. Runtime Monitoring Runbook**

#### **4.1 Stream-level signals**

These fields are visible on the instance and useful for diagnostics:

```js picker
console.log({
  started: !!stream.cursor,
  closed: stream.isClosed,
  resumeToken: stream.resumeToken
});
```

| Signal                   | Meaning                                    | Source basis                                                         |
| ------------------------ | ------------------------------------------ | -------------------------------------------------------------------- |
| `stream.cursor === null` | Lazy initialization has not happened yet   | Constructor sets `cursor = null`; `_initCursor()` assigns it later.  |
| `stream.isClosed`        | Stream was explicitly closed               | Only `close()` sets it to `true`.                                    |
| `stream.resumeToken`     | Seed token or latest consumed change `_id` | Constructor seeds it; `next()` updates it from `change._id`.         |

#### **4.2 Cursor-level signals**

When a cursor exists, these debug-only fields may help:

```js picker
console.log({
  cursorId: stream.cursor?.id?.toString?.(),
  executed: stream.cursor?.executed,
  cursorClosed: stream.cursor?.isClosed,
  buffered: stream.cursor
    ? stream.cursor.batch.length - stream.cursor._batchIndex
    : 0
});
```

The cursor layer stores `id`, `batch`, `_batchIndex`, `isClosed`, and `executed`, then clears consumed batches to help garbage collection. Treat these as internal diagnostics, not stable public API. 

#### **4.3 Event monitoring**

```js picker
stream.on('change', (change) => {
  console.log({
    operationType: change.operationType,
    ns: change.ns,
    resumeToken: stream.resumeToken
  });
});

stream.on('error', (err) => {
  console.error('change stream runtime error:', err);
});

stream.on('close', () => {
  console.log('change stream closed');
});
```

`change` is emitted by `_streamEvents()` for each truthy change document, `error` is emitted by `_streamEvents()` when a loop-time failure occurs while the stream is open, and `close` is emitted by `close()`. 

> **Warning**
> `ChangeStream` does not redact change payloads. Log only fields your application is allowed to expose.

---

### **5. Incident Response Matrix**

| Incident                                             | Likely source                                                             | How to confirm                                                           | Immediate response                                                                               |
| ---------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `Client must be connected before running operations` | Client command path                                                       | Error text comes from `MongoClient.executeCommand()` when no pool exists | Connect first; in provider code call `await manager.ready()`.                                    |
| Stream never starts                                  | Event mode not triggered or no pull call made                             | `stream.cursor === null`                                                 | Attach a `change` listener or call `next()` / `hasNext()` / async iteration.                     |
| Event mode starts but no `change` events arrive      | Cursor has no current data or `hasNext()` returns false                   | Inspect `stream.cursor`, cursor `id`, and buffered docs                  | Confirm server-side activity and scope; keep stream open if expected.                            |
| Error event contains server message                  | Aggregate or `getMore` returned `ok: 0`                                   | Cursor throws `new Error(response.errmsg)`                               | Check privileges, pipeline, namespace scope, and options.                                        |
| Resume restarts from wrong place                     | Token was not persisted externally or `startAfter` semantics were assumed | Inspect stored checkpoint and `stream.resumeToken`                       | Persist `resumeToken` after successful processing; use `resumeAfter` to match runtime behavior.  |
| Memory pressure increases                            | Large batches, slow handlers, or backlog                                  | Inspect buffered docs and handler throughput                             | Reduce `batchSize`; prefer pull mode for backpressure.                                           |
| Cluster watch fails                                  | Privilege or scope issue                                                  | Confirm code uses `client.watch(...)`                                    | Prefer collection/db scope or use an appropriately privileged client.                            |
| Process shutdown leaves stream state unclear         | Client/manager closed without stream close                                | `stream.isClosed` remains false                                          | Call `await stream.close()` before closing client or manager.                                    |

---

### **6. Resume Token Operations Runbook**

#### **6.1 Persist after successful processing**

```js picker
for await (const change of stream) {
  await handleChange(change);

  // Persist only after the handler succeeds.
  await saveResumeToken(stream.resumeToken);
}
```

`ChangeStream.next()` updates `resumeToken` from `change._id` when `_id` exists. The module does not persist that value anywhere. 

#### **6.2 Resume from a saved token**

```js picker
const stream = collection.watch([], {
  resumeAfter: await loadResumeToken(),
  fullDocument: 'updateLookup'
});
```

The constructor seeds `resumeToken` from `options.resumeAfter || options.startAfter || null`, and `_initCursor()` writes that value into `$changeStream.resumeAfter`. 

> **Warning**
> `startAfter` is not preserved as a separate wire-level field in this implementation. It is folded into `resumeToken` and sent as `resumeAfter`. 

---

### **7. Shutdown Runbook**

#### **7.1 Raw driver shutdown**

```js picker
try {
  for await (const change of stream) {
    await handleChange(change);
  }
} finally {
  await stream.close();
  await client.close();
}
```

`ChangeStream.close()` sets `isClosed = true`, awaits cursor close when a cursor exists, and emits `close`. `MongoClient.close()` closes the pool. These are separate lifecycle actions.  

#### **7.2 Session-aware shutdown**

```js picker
const session = client.startSession();
const stream = collection.watch([], { session });

try {
  for await (const change of stream) {
    await handleChange(change);
  }
} finally {
  await stream.close();
  session.endSession();
  await client.close();
}
```

`ClientSession.endSession()` marks the session ended and sends `endSessions` separately; it is not stream shutdown.  

#### **7.3 Provider shutdown**

```js picker
const mongo = app.resolve('mongo');
await mongo.ready();

const stream = mongo.db().collection('users').watch();

try {
  for await (const change of stream) {
    await handleChange(change);
  }
} finally {
  await stream.close();
  await mongo.close();
}
```

`RawMongoManager.close()` closes its managed client and clears cached handles, but it does not replace `ChangeStream.close()` because the stream owns its own `isClosed` flag and `close` event.  

---

### **8. Deployment Hardening Checklist**

| Area                | Requirement                                                 | Source-aligned reason                                                                                  |
| ------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Connection timing   | Connect before first stream consumption                     | `executeCommand()` requires a pool.                                                                    |
| Scope selection     | Prefer collection/db scope unless cluster scope is required | Cluster watch sets `allChangesForCluster` and uses `admin.1`; client comment notes admin privileges.   |
| Option immutability | Do not mutate `pipeline` / `options` after construction     | They are stored directly and read during lazy initialization.                                          |
| Consumption style   | Use either event mode or iterator mode per instance         | Both drain the same `this.cursor`.                                                                     |
| Error handling      | Attach `error` listener in event mode                       | `_streamEvents()` emits `error` while open.                                                            |
| Backpressure        | Prefer `for await...of` for slower handlers                 | Iterator mode is consumer-paced; event mode emits after each `next()`.                                 |
| Resume durability   | Store `resumeToken` outside the stream                      | Module tracks token only in memory.                                                                    |
| Shutdown            | Close stream before client/session/manager                  | Stream closure is its own lifecycle step.                                                              |
| Observability       | Use stream events, not global observer                      | `observer` exists but `change_stream.js` does not import or emit to it.                                |

---

### **9. Final Production Template**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const stream = client
  .db('app')
  .collection('users')
  .watch([], {
    fullDocument: 'updateLookup',
    batchSize: 100,
    resumeAfter: await loadResumeToken()
  });

try {
  for await (const change of stream) {
    await handleChange(change);
    await saveResumeToken(stream.resumeToken);
  }
} finally {
  await stream.close();
  await client.close();
}
```

This template reflects the implementation precisely: connection is established before command execution, stream startup remains lazy, async iteration consumes one shared cursor, `resumeToken` is updated from change `_id`, checkpoint persistence is external, and shutdown is explicit.   

---

### **10. Summary**

A production-ready `ChangeStream` worker should be operated as a small, explicit lifecycle machine: connect first, choose the narrowest watch scope, construct the stream with immutable inputs, force startup when deterministic diagnostics matter, consume through one mode, persist resume tokens externally, and close the stream before shutting down sessions, clients, or provider managers. The module does not hide these responsibilities; it exposes a narrow, predictable stream layer over RawMongo’s cursor and command stack.   
