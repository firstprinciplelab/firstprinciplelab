---
title:  Recipes
description: CHAPTER 3 — Recipes & Real-World Usage Patterns
section: rawmongo-change-stream
docPath: rawmongo/change-stream
category:  Recipes
sourceFile: src/rawmongo/driver/change-stream.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter turns the `ChangeStream` implementation into practical patterns you can use in application code. The focus here is not on re-listing the API from Chapter 2, but on showing how the real runtime behaves when you consume a stream, switch scopes, persist resume tokens, forward sessions, and shut everything down cleanly. All of the recipes below are grounded in the actual `ChangeStream`, `MongoClient`, `Db`, `Model`, and cursor code paths. 

---

### **2. Shared Setup Used Below**

The following setup is assumed for most of the raw-driver recipes in this chapter:

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const db = client.db('app');
const users = db.collection('users');
```

All recipes assume a connected client. That matters because command execution throws `Client must be connected before running operations` when the pool has not been created yet. A successful `connect()` call also wires the higher-level `Model` and `Mongo` layers to the same client and default database. 

> **Note**
> `ChangeStream` always prepends its own `$changeStream` stage and defaults `fullDocument` to `'default'` when you do not provide it. If you do not specify `batchSize`, the aggregation cursor path defaults to batches of `1000` for both the initial aggregate cursor and later `getMore` calls. 

---

### **3. Recipe 1 — Consume Changes with `for await...of`**

###### **Scenario**

You want the simplest pull-based pattern: read changes one at a time, process each change in order, and keep your own backpressure by awaiting inside the loop.

###### **Code**

```js picker
const stream = users.watch([], {
  fullDocument: 'updateLookup',
  batchSize: 200
});

try {
  for await (const change of stream) {
    console.log(change.operationType);
    console.log('resume token:', stream.resumeToken);
  }
} finally {
  await stream.close();
}
```

###### **Explanation**

Async iteration is a first-class consumption mode in this module. `ChangeStream` lazy-initializes the cursor on first use, then its async iterator repeatedly calls `hasNext()` and `next()`. On collection-shaped parents, initialization delegates to `parent.aggregate(finalPipeline, this.options)`, so collection scope is just a thin streaming wrapper over the collection aggregation path. Each successful `next()` also copies `change._id` into `stream.resumeToken` when that field exists.

> **Gotcha**
> `for await...of` is pull mode. It does not emit `change` events for you; event delivery lives in the separate `_streamEvents()` loop.

> **Best practice**
> Always close the stream in `finally`. `ChangeStream.close()` sets `isClosed`, closes the cursor when present, and emits `close`; the cursor close path then sends a best-effort `killCursors` command when it has a live server cursor id. 

---

### **4. Recipe 2 — Use Event Mode and Let the Stream Auto-Start**

###### **Scenario**

You want push-style delivery with `stream.on('change', handler)` and you do not want to call `next()` manually.

###### **Code**

```js picker
const stream = users.watch([], {
  fullDocument: 'updateLookup'
});

stream.on('error', (err) => {
  console.error('change stream error:', err);
});

stream.on('close', () => {
  console.log('stream closed');
});

stream.on('change', (change) => {
  console.log('change received:', change.operationType);
});
```

###### **Explanation**

The constructor listens to EventEmitter’s `newListener` event. When the event name is exactly `'change'` and no cursor exists yet, the stream runs `_initCursor()` and then starts `_streamEvents()`. That loop repeatedly waits for `hasNext()`, fetches the next document, emits `change` for truthy results, and emits `error` only if the stream is still open when a failure occurs.

> **Gotcha**
> Adding only `error` or `close` listeners does not start the stream. Auto-start is keyed specifically to the first `'change'` listener.

> **Best practice**
> Attach an `error` listener before attaching the `change` listener in long-running production code, so startup and runtime failures have an explicit sink.

---

### **5. Recipe 3 — Persist the Resume Token Yourself**

###### **Scenario**

You want to resume after a restart, so you need a durable checkpoint outside the `ChangeStream` instance.

###### **Code**

```js picker
let savedResumeToken = null;

const stream = users.watch([], {
  fullDocument: 'updateLookup'
});

try {
  for await (const change of stream) {
    // 1. Process the change
    console.log('processing', change.operationType);

    // 2. Persist the latest token after successful handling
    savedResumeToken = stream.resumeToken;
    console.log('saved token:', savedResumeToken);
  }
} finally {
  await stream.close();
}
```

###### **Explanation**

This module tracks the resume token only in memory. The constructor seeds `resumeToken` from `options.resumeAfter` or `options.startAfter`, and `next()` replaces it with `change._id` whenever the returned change document has that field. No file, collection, cache, or checkpoint store is built into `ChangeStream` itself.

> **Gotcha**
> If `next()` returns `null`, or if the returned document lacks `_id`, `resumeToken` is not updated.

> **Best practice**
> Persist the token only after your application has successfully handled the change, not before, so your checkpoint reflects completed work rather than merely observed work.

---

### **6. Recipe 4 — Resume from a Previously Saved Token**

###### **Scenario**

Your process restarted and you want the next stream to continue from the last saved checkpoint.

###### **Code**

```js picker
const savedResumeToken = loadTokenFromYourStore(); // your own storage layer

const stream = users.watch([], {
  resumeAfter: savedResumeToken,
  fullDocument: 'updateLookup'
});

try {
  const change = await stream.next();
  console.log(change);
} finally {
  await stream.close();
}
```

###### **Explanation**

At startup, `_initCursor()` writes `this.resumeToken` into `$changeStream.resumeAfter`. The constructor sets that `resumeToken` from either `options.resumeAfter` or `options.startAfter`, so both inputs flow through the same field in this implementation.

> **Warning**
> `startAfter` is not preserved as a separate wire-level field here. In this codebase, both `resumeAfter` and `startAfter` become `this.resumeToken`, and `_initCursor()` always writes that value to `$changeStream.resumeAfter`.

> **Best practice**
> Prefer `resumeAfter` in application code when you want your code to match the exact runtime behavior of this module.

---

### **7. Recipe 5 — Watch an Entire Database**

###### **Scenario**

You want one stream that can see changes from many collections inside the same database.

###### **Code**

```js picker
const stream = db.watch([
  { $match: { operationType: 'insert' } }
], {
  batchSize: 100
});

try {
  for await (const change of stream) {
    console.log(change.ns, change.operationType);
  }
} finally {
  await stream.close();
}
```

###### **Explanation**

`Db.watch()` returns `new ChangeStream(this, pipeline, options)`. For db-shaped parents, `ChangeStream._initCursor()` dynamically imports `AggregationCursor` and creates it with namespace `${databaseName}.1` plus `{ ...options, aggregate: 1 }`. That is the concrete database-level aggregate path used by this module. 

> **Gotcha**
> The code comment mentions `const ns = \`${this.parent.databaseName}.$cmd``, but the executable path does not use that local variable. The actual runtime path constructs `${databaseName}.1`and overrides`aggregate`to`1`. Prefer the executable code over the comment.

> **Best practice**
> Use database scope when you need one watcher for several collections in the same database, but not for the whole cluster. It is a narrower operational surface than cluster-wide watch. 

---

### **8. Recipe 6 — Watch the Entire Cluster**

###### **Scenario**

You need cluster-wide visibility, such as infrastructure monitoring or cross-database auditing.

###### **Code**

```js picker
const stream = client.watch([
  { $match: { operationType: 'delete' } }
], {
  batchSize: 100
});

try {
  for await (const change of stream) {
    console.log(change.ns, change.operationType);
  }
} finally {
  await stream.close();
}
```

###### **Explanation**

`MongoClient.watch()` returns `new ChangeStream(this, pipeline, options)`. In the client-shaped branch, `ChangeStream._initCursor()` sets `$changeStream.allChangesForCluster = true` and creates an `AggregationCursor` against `admin.1`. The `MongoClient.watch()` comment explicitly marks this path as requiring admin privileges. 

> **Gotcha**
> Cluster scope is broader than database or collection scope, and the code comments treat it as an admin-level operation. Do not assume ordinary application privileges are enough. 

> **Best practice**
> Reserve cluster-wide watch for operational tooling, platform services, or explicitly privileged code paths. Prefer collection or database scope for ordinary application features. 

---

### **9. Recipe 7 — Watch Through a `Model` and Drop to the Raw Collection When Needed**

###### **Scenario**

You mostly work in the ORM layer but still want real change-stream behavior.

###### **Code**

```js picker
import { MongoClient, Model } from '#rawmongo';

class User extends Model {}

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const stream = User.watch([], {
  fullDocument: 'updateLookup'
});

try {
  const change = await stream.next();
  console.log(change);

  // Escape hatch when you want the raw collection explicitly
  const rawUsers = User.native();
  console.log(rawUsers.collectionName);
} finally {
  await stream.close();
  await client.close();
}
```

###### **Explanation**

A connected `MongoClient` automatically calls `Model.setClient(this)` and writes the default database name during `connect()`. `Model.watch()` then delegates directly to `this._collection().watch(pipeline, options)`. Internally, `_collection()` caches the resolved raw `Collection` handle per model subclass, and `native()` returns that cached collection as a public escape hatch. 

> **Gotcha**
> If no client has been wired into the model layer, `_resolveClient()` throws `Database client not set. Call Model.setClient(client).`

> **Best practice**
> Use `Model.watch()` when you want model-centered ergonomics, and `Model.native()` when you want to be explicit about dropping down to the raw driver collection without changing the underlying collection target.

---

### **10. Recipe 8 — Forward a Session Through the Change-Stream Path**

###### **Scenario**

You want the stream to execute with a session-aware command context.

###### **Code**

```js picker
const session = client.startSession();

const stream = db.watch([], {
  session,
  batchSize: 50,
  fullDocument: 'default'
});

try {
  const firstChange = await stream.next();
  console.log(firstChange);
} finally {
  await stream.close();
}
```

###### **Explanation**

`ChangeStream` does not inject session or transaction fields itself. It forwards `options` into the aggregation cursor path. `AggregationCursor._buildAggCommand()` removes `session` from the command body, `AbstractCursor._initialize()` passes execution options into `client.executeCommand(...)`, and `MongoClient.executeCommand()` is where `lsid`, `txnNumber`, `autocommit`, and `startTransaction` are injected when `options.session` is present and active. 

> **Gotcha**
> ✅ Confirmed: RawMongo forwards the session through the cursor and command-execution layers. `ChangeStream` itself is not a transaction manager and does not own session lifecycle. 

> **Best practice**
> Treat `session` as an execution-context option owned by the surrounding client/session code. Test your exact server-side combination explicitly when you depend on session-sensitive behavior. 

---

### **11. Recipe 9 — Shut Down Predictably on Process Exit**

###### **Scenario**

Your process listens for shutdown signals and you want stream cleanup to be explicit and observable.

###### **Code**

```js picker
const stream = client.watch([], {
  batchSize: 100
});

stream.on('change', (change) => {
  console.log(change.operationType);
});

stream.on('close', () => {
  console.log('change stream closed');
});

process.once('SIGINT', async () => {
  await stream.close();
  await client.close();
});
```

###### **Explanation**

`ChangeStream.close()` sets `isClosed = true`, closes the cursor if present, and emits `close`. The cursor cleanup path then sends `killCursors` when it has a live cursor id and ignores cleanup errors. Separately, `MongoClient.close()` closes the pool if it exists. That gives you a clear, layered shutdown path: close the stream first, then close the client. 

> **Gotcha**
> Closing only the client does not replace the semantic value of closing the stream itself. The stream’s own `isClosed` flag and `close` event are part of the `ChangeStream` contract.

> **Best practice**
> In long-lived services, close streams before closing the client so stream-specific listeners and cleanup logic run in a predictable order. 

---

### **12. Summary**

The practical patterns in this module are all variations on the same small runtime: a lazy `EventEmitter` wrapper over an aggregation cursor, with explicit scope routing, explicit cleanup, and in-memory resume-token tracking. The recipes above show the safest way to use those behaviors: choose the narrowest watch scope that fits, persist resume tokens outside the stream, forward sessions intentionally, and close both the stream and the client predictably. Those are the habits that align with the code as it actually runs. 