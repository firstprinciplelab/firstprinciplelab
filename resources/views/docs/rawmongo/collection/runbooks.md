---
title: Production Runbooks
description: CHAPTER 17 — Production Runbooks: Startup, Backfills, Streams, Shutdown & Incident Response
section: rawmongo-collection
docPath: rawmongo-collection
category: Production Runbooks
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


This chapter turns the `Collection` contract into production runbooks. The focus is operational: how to start safely, scan safely, watch safely, write safely, shut down cleanly, and diagnose incidents without assuming behavior that the code does not provide. `Collection` itself is lightweight: it stores `db`, `collectionName`, and `options`; exposes `client` and `dbName`; and forwards `execute()` into `db.client.executeCommand(...)`. The lifecycle-heavy work lives in `MongoClient`, cursors, and change streams. 

---

### **1. Operational Mental Model**

#### **1.1 Production ownership map**

| Concern                 | Owned by                                  | `Collection` role                                                    |
| ----------------------- | ----------------------------------------- | -------------------------------------------------------------------- |
| Connection startup      | `MongoClient.connect()`                   | uses the connected client through `db`                               |
| Connection shutdown     | `MongoClient.close()` / pool close        | no direct ownership                                                  |
| Command execution       | `MongoClient.executeCommand()`            | shapes or delegates command documents                                |
| Cursor lifecycle        | `FindCursor` / `AggregationCursor`        | creates cursors through `find()` / `aggregate()`                     |
| Change-stream lifecycle | `ChangeStream`                            | creates stream through `watch()`                                     |
| Fluent read composition | `QueryBuilder`                            | creates builder through `table()` / `query()`                        |
| ORM/global wiring       | `MongoClient.connect()`, `Mongo`, `Model` | consumed indirectly through `Mongo.collection()` or `Model.native()` |

`MongoClient.connect()` parses the URL, builds a `ConnectionPool`, forwards pool `error` and `close` events to the client, connects the pool, and wires `Model` and `Mongo` to the connected client and default database. `MongoClient.close()` closes the pool when present.  

> **Note**
> A `Collection` handle does not become “connected” by itself. It depends on the parent `Db` and client. If the client has no pool, command execution throws `"Client must be connected before running operations"`. 

---

### **2. Startup Runbook**

#### **2.1 Goal**

Start the driver once, create collection handles after the client is ready, and keep raw collection access explicit.

#### **2.2 Recommended startup sequence**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://127.0.0.1:27017/app"
).connect();

const db = client.db();
const users = db.collection("users");
```

#### **2.3 Why this is the safe sequence**

`MongoClient.connect()` is where the URL is parsed, the pool is constructed, credentials are extracted, TLS is configured, the pool is connected, and the `Model` / `Mongo` global facades are wired. `Db.collection(name, options)` only constructs `new Collection(this, name, options)`, so it should be treated as a lightweight handle factory after the client is usable.  

#### **2.4 Startup checklist**

| Check                                            | Why                                              |
| ------------------------------------------------ | ------------------------------------------------ |
| `await client.connect()` completed               | commands need `this.s.pool`                      |
| expected database selected                       | `client.db()` defaults from URL path or `"test"` |
| collection handle created from the intended `Db` | `collection.dbName` forwards `db.databaseName`   |
| global `Mongo` / `Model` usage is intentional    | connect auto-wires those facades                 |
| credentials and URL are not logged raw           | URL contains parsed username/password support    |

> **Tip**
> For reusable application services, pass `db` or `collection` explicitly. Use `Mongo.collection(name)` mainly where shell-style global access is intentional; its constructor returns `client.db(dbName).collection(collectionName)`. 

---

### **3. Graceful Shutdown Runbook**

#### **3.1 Goal**

Stop accepting new work, close long-lived cursors and streams, then close the client pool.

#### **3.2 Recommended shutdown sequence**

```js picker
const openResources = new Set();

function track(resource) {
  openResources.add(resource);
  return resource;
}

async function closeTrackedResources() {
  for (const resource of openResources) {
    if (resource && typeof resource.close === "function") {
      await resource.close().catch(() => {});
    }
  }

  openResources.clear();
}

// example tracked resources
const cursor = track(users.find({ active: true }));
const stream = track(users.watch());

// shutdown
await closeTrackedResources();
await client.close();
```

#### **3.3 Why this matters**

Cursors created by `find()` and `aggregate()` are caller-owned. The cursor `close()` method marks the cursor closed and sends `killCursors` when it still has a live cursor id. `ChangeStream.close()` marks the stream closed, closes the underlying cursor if present, and emits `"close"`. `MongoClient.close()` then delegates to the pool close path.   

#### **3.4 Shutdown checklist**

| Step | Action                                                       |
| ---- | ------------------------------------------------------------ |
| 1    | Stop scheduling new collection work                          |
| 2    | Close active `ChangeStream` instances                        |
| 3    | Close active cursors from `find()` / `aggregate()`           |
| 4    | Let in-flight direct writes finish or fail                   |
| 5    | Call `client.close()`                                        |
| 6    | Do not reuse existing collection handles after pool shutdown |

> **Warning**
> `Collection` does not maintain a registry of open cursors or streams. Track those resources in application code if you need deterministic shutdown.

---

### **4. Large Backfill Runbook**

#### **4.1 Goal**

Scan a collection without loading the full result set into memory and without relying on convenience helpers that call `.toArray()`.

#### **4.2 Recommended cursor pattern**

```js picker
const cursor = users
  .find({ active: true })
  .batchSize(500)
  .comment("backfill:active-users:v1");

let processed = 0;

try {
  for await (const user of cursor) {
    // Perform idempotent work here.
    processed += 1;
  }
} finally {
  await cursor.close();
}

console.log({ processed });
```

#### **4.3 Why this is the right primitive**

`find()` returns a `FindCursor`, not an array. The cursor implements async iteration and `toArray()`, but `toArray()` accumulates every document into a local array. The cursor initializes lazily, fetches more batches with `getMore`, and `batchSize(n)` writes to cursor options used by later getMore calls.  

#### **4.4 Avoid during backfills**

| Avoid                                         | Reason                                                   |
| --------------------------------------------- | -------------------------------------------------------- |
| `find(...).toArray()` on large sets           | materializes all remaining docs                          |
| `findAllBy()`                                 | always calls `.toArray()`                                |
| `pluck()` for huge matches                    | calls `.toArray()` before mapping                        |
| `latest()` / `oldest()` for traversal         | sorts and materializes arrays                            |
| `random()` for large scans                    | aggregation `$sample` + `.toArray()`                     |
| `bulkWrite()` as a performance bulk primitive | sequential helper loop, not one server-side bulk command |

The helper methods at the bottom of `Collection` intentionally favor convenience: `findAllBy()` materializes, `pluck()` materializes after projection, `random()` materializes aggregation output, and `latest()` / `oldest()` sort by `_id` and call `.toArray()`. 

---

### **5. Batch Processing Runbook**

#### **5.1 Goal**

Process documents in application batches with a simple callback API.

#### **5.2 Built-in `chunk()` pattern**

```js picker
await users.chunk(1000, async (batch) => {
  for (const doc of batch) {
    // process each doc
  }

  // Return false to stop early on a full batch.
  return true;
});
```

#### **5.3 What `chunk()` actually guarantees**

`chunk(size, callback)` creates `this.find()`, collects documents into arrays, calls `callback(batch)` when the batch reaches `size`, and closes the cursor only when that callback returns `false` on a full batch. After iteration finishes, a final partial batch is passed to the callback if one exists. 

#### **5.4 Safer manual variant**

Use this version when callback errors must always close the cursor.

```js picker
const cursor = users.find({}).batchSize(1000);
let batch = [];

try {
  for await (const doc of cursor) {
    batch.push(doc);

    if (batch.length === 1000) {
      await processBatch(batch);
      batch = [];
    }
  }

  if (batch.length > 0) {
    await processBatch(batch);
  }
} finally {
  await cursor.close();
}
```

> **Warning**
> The built-in `chunk()` helper does not use `try/finally`. Use a manual cursor loop when cleanup on callback failure must be strict. 

---

### **6. Change Stream Runbook**

#### **6.1 Goal**

Watch collection changes while controlling stream startup, resume-token storage, and shutdown.

#### **6.2 Iterator-mode pattern**

```js picker
const stream = users.watch(
  [{ $match: { operationType: "insert" } }],
  { fullDocument: "updateLookup" }
);

try {
  for await (const change of stream) {
    // Persist after successful processing.
    const resumeToken = stream.resumeToken;

    await handleChange(change);
    await saveResumeToken(resumeToken);
  }
} finally {
  await stream.close();
}
```

#### **6.3 Event-mode pattern**

```js picker
const stream = users.watch();

stream.on("change", async (change) => {
  await handleChange(change);
  await saveResumeToken(stream.resumeToken);
});

stream.on("error", (err) => {
  console.error("change stream error", err);
});

stream.on("close", () => {
  console.log("change stream closed");
});
```

#### **6.4 What the code proves**

`Collection.watch()` returns `new ChangeStream(this, pipeline, options)`. The `ChangeStream` constructor stores `resumeToken = options.resumeAfter || options.startAfter || null`, registers a `newListener` hook that starts streaming when the first `"change"` listener is added, and initializes the underlying cursor by building a `$changeStream` pipeline. For collection-scoped streams, `_initCursor()` delegates back to `parent.aggregate(finalPipeline, this.options)`. `next()` updates `resumeToken` from `change._id`; `close()` closes the cursor if present and emits `"close"`.  

#### **6.5 Operational warnings**

| Warning                                          | Why                                            |
| ------------------------------------------------ | ---------------------------------------------- |
| first `"change"` listener auto-starts the stream | constructor hooks `newListener`                |
| `startAfter` is collapsed into `resumeToken`     | later emitted as `resumeAfter`                 |
| stream must be closed explicitly                 | `Collection` does not track it                 |
| server support is not feature-detected here      | unsupported deployments fail at runtime        |
| full-document mode can increase payload size     | `fullDocument` is written into `$changeStream` |

---

### **7. Write Runbook**

#### **7.1 Goal**

Use collection write helpers with their actual normalization, mutation, and batching semantics.

#### **7.2 Insert pattern**

```js picker
const doc = { email: "ada@example.com" };

const result = await users.insertOne(doc);

console.log({
  idOnOriginalObject: doc._id,
  insertedId: result.insertedId
});
```

`insertOne()` delegates to `insertMany([doc], options)`, and `insertMany()` assigns a new `ObjectId` directly onto documents whose `_id` is `undefined` or `null`. 

#### **7.3 Update pattern**

```js picker
const result = await users.updateOne(
  { email: "ada@example.com" },
  { $set: { active: true } },
  { upsert: true }
);

console.log({
  matched: result.matchedCount,
  modified: result.modifiedCount,
  upsertedId: result.upsertedId
});
```

`updateOne()`, `updateMany()`, and `replaceOne()` all route through the shared update command builder and return normalized count fields. 

#### **7.4 Mixed write pattern**

```js picker
const result = await users.bulkWrite(
  [
    { insertOne: { document: { email: "a@example.com" } } },
    {
      updateOne: {
        filter: { email: "b@example.com" },
        update: { $set: { active: true } },
        upsert: true
      }
    }
  ],
  { ordered: false }
);
```

`bulkWrite()` is a sequential loop over helper calls. Top-level `ordered` controls whether the loop rethrows the first operation error or continues after catching it. 

> **Warning**
> Do not use `bulkWrite()` here as a guarantee of wire-level bulk performance. Use it as a mixed-operation convenience adapter.

---

### **8. Index and Management Runbook**

#### **8.1 Goal**

Manage collection-level metadata while remembering which helpers delegate into `Db`.

#### **8.2 Index creation**

```js picker
const specs = [
  { key: { email: 1 }, unique: true },
  { key: { role: 1, _id: -1 } }
];

await users.createIndexes(specs);

console.log(specs);
// specs may now include generated `name` fields
```

`Collection.createIndexes()` delegates to `Db.createIndexes()`. That DB helper generates `spec.name` when missing and mutates the original spec object in place. 

#### **8.3 Index inspection**

```js picker
const indexes = await users.listIndexes();
const info = await users.indexInformation();

console.log({ indexes, info });
```

`Db.listIndexes()` returns `res.cursor?.firstBatch || []`, and `Db.indexInformation()` transforms index documents into a name-to-key-entry map. That means the collection-level helpers inherit the same first-batch-only behavior. 

#### **8.4 Rename and drop**

```js picker
await users.rename("users_archive", { dropTarget: false });
await db.collection("users_archive").drop();
```

`Collection.rename()` delegates to `Db.renameCollection()`, which runs an admin command. `Collection.drop(options)` delegates to `Db.dropCollection(name)`, and the current DB helper emits only `{ drop: name }`. 

> **Warning**
> `drop(options)` accepts an options object at the `Collection` level, but the delegated `Db.dropCollection(name)` implementation shown here does not use it. 

---

### **9. Session-Sensitive Runbook**

#### **9.1 Goal**

Avoid assuming uniform session propagation across all collection helpers.

#### **9.2 Preferred exact-routing pattern**

```js picker
const session = client.startSession();

try {
  const result = await users.execute(
    {
      count: users.collectionName,
      query: { active: true }
    },
    {
      session
    }
  );

  console.log(result);
} finally {
  session.endSession();
}
```

#### **9.3 Why this path is clearer**

`Collection.execute(command, options)` forwards the command and options bag to `MongoClient.executeCommand(...)`. That client method injects session and transaction metadata only when `options.session` is present in the third-argument execution options. Many direct collection helpers instead merge options into the command body or consume only selected options. 

#### **9.4 Verification warning**

`ClientSession.id` is initialized as `{ id: new BSON.UUID() }`, while `MongoClient.executeCommand()` injects `lsid` as `{ id: session.id }`. That visible nested-shape issue means transaction-heavy usage should be verified against the actual runtime and server before being treated as fully stable in this snapshot. 

> **⚠️ Needs verification**
> Sessions and transactions are present in the source, but this `Collection` snapshot does not provide uniform helper-level session propagation, and the session-id shape deserves runtime verification.

---

### **10. Incident Response Runbook**

#### **10.1 Symptom: command fails before reaching the server**

##### **Likely cause**

Client is not connected, or the pool is closed.

##### **What to check**

```js picker
console.log({
  dbName: users.dbName,
  collectionName: users.collectionName
});
```

Then test a minimal command:

```js picker
await users.execute({ ping: 1 });
```

##### **Code-proven facts**

`MongoClient.executeCommand()` throws `"Client must be connected before running operations"` when `this.s.pool` is missing. The connection pool close path destroys available and in-use connections, clears arrays, and marks the pool closed.  

#### **10.2 Symptom: memory rises during reads**

##### **Likely cause**

A helper materializes too much data through `.toArray()`.

##### **Confirm**

Search call sites for:

```js picker
.toArray()
findAllBy(...)
pluck(...)
latest(...)
oldest(...)
random(...)
```

##### **Fix**

Use cursor streaming:

```js picker
const cursor = users.find(filter).batchSize(250);

try {
  for await (const doc of cursor) {
    await processDoc(doc);
  }
} finally {
  await cursor.close();
}
```

#### **10.3 Symptom: change stream starts unexpectedly**

##### **Likely cause**

A `"change"` listener was attached.

##### **Why**

`ChangeStream` starts streaming automatically when a new listener for `"change"` is added and no cursor exists yet. 

##### **Fix**

Use iterator mode when you need explicit pull-based startup:

```js picker
const stream = users.watch();

try {
  const first = await stream.next();
  await handleChange(first);
} finally {
  await stream.close();
}
```

#### **10.4 Symptom: `bulkWrite()` performance is lower than expected**

##### **Likely cause**

The method is not a single bulk command.

##### **Why**

The implementation loops through operations and dispatches to `insertOne`, `updateOne`, `updateMany`, `deleteOne`, `deleteMany`, or `replaceOne` one at a time. 

##### **Fix**

Treat it as a convenience adapter. For performance-sensitive workflows, design around explicit batches and measured command counts.

---

### **11. Production Readiness Checklist**

| Area           | Required check                                                   |
| -------------- | ---------------------------------------------------------------- |
| Startup        | client connected before collection use                           |
| Shutdown       | active cursors and streams tracked and closed                    |
| Reads          | large scans use async iteration, not `.toArray()`                |
| Batches        | manual cursor loop used when strict cleanup matters              |
| Change streams | resume token stored after successful processing                  |
| Inserts        | callers tolerate `_id` mutation or clone docs first              |
| Bulk writes    | teams understand sequential dispatch                             |
| Indexes        | unnamed specs may be mutated                                     |
| Drop/rename    | delegated `Db` behavior understood                               |
| Sessions       | exact routing verified before transaction-heavy use              |
| Debugging      | `dump()` preferred over process-ending `dd()` from builder paths |

---

### **12. Summary**

Production usage of `Collection` is straightforward once you respect the ownership boundaries. Start with `MongoClient.connect()`, create collection handles from the intended `Db`, stream large reads through cursors, close long-lived cursors and change streams explicitly, use write helpers with their real normalization and mutation behavior, and reserve `execute()` for command paths where exact option routing matters. The biggest operational traps are all visible in code: convenience helpers that materialize arrays, `bulkWrite()` being sequential, `watch()` auto-starting on the first `"change"` listener, `drop(options)` inheriting a DB helper that ignores options, and sessions requiring extra verification in this snapshot.    

