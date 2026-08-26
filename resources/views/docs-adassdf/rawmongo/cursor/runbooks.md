---
title: Operational Runbooks
description: CHAPTER 17 — Operational Runbooks, Incident Diagnostics & Safe Recovery
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Operational Runbooks
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Introduction**

This chapter turns the cursor implementation into operational guidance: what to inspect when cursor-based code stalls, leaks memory, returns unexpected results, or behaves differently under sessions, transactions, change streams, ORM access, or helper wrappers.

`cursor.js` itself is a compact state machine. It stores local cursor state, lazily executes the initial command, fetches additional batches with `getMore`, lazily decodes BSON documents, and closes server cursors with a best-effort `killCursors` command. It delegates actual command execution to `MongoClient.executeCommand(...)`, which owns pool acquisition, `$db` injection, session/transaction injection, and connection release.  

---

### **2. Operational Mental Model**

#### **2.1 What you can inspect safely**

A RawMongo cursor instance exposes enough local state to diagnose many issues, even though those fields should not be treated as stable public API for application logic.

| Field / method      | Diagnostic use                          | Stable application contract? |
| ------------------- | --------------------------------------- | ---------------------------- |
| `executed`          | Whether `_initialize()` has already run | ❌ Internal                   |
| `id`                | Current server cursor ID                | ❌ Internal                   |
| `batch`             | Current local batch                     | ❌ Internal                   |
| `_batchIndex`       | Offset inside current batch             | ❌ Internal                   |
| `isClosed`          | Current boolean closed flag             | ⚠️ Source-visible field      |
| `objsLeftInBatch()` | Remaining local batch count             | ✅ Public-ish helper          |
| `isExhausted()`     | Closed and no local docs remain         | ✅ Public-ish helper          |

The implementation directly mutates `id`, `batch`, `_batchIndex`, `isClosed`, and `executed` during initialization, `getMore`, `close()`, and `rewind()`. `objsLeftInBatch()` is just local arithmetic over `batch.length - _batchIndex`, and `isExhausted()` combines `isClosed` with that local remainder check. 

#### **2.2 What you cannot inspect from `cursor.js` alone**

`cursor.js` does not expose:

* server-side cursor statistics
* connection pool occupancy
* built-in cursor logs
* built-in command tracing
* cursor lifecycle events such as `open`, `data`, `end`, or `error`

For connection-level behavior, inspect or instrument `MongoClient.executeCommand(...)`, because that is where RawMongo checks for a connected pool, acquires a connection, executes the command, and releases the connection in `finally`. 

---

### **3. Runbook: Cursor Appears to Hang or Stall**

#### **3.1 Symptom**

A loop like this appears to stop making progress:

```js picker
for await (const doc of cursor) {
  await handle(doc);
}
```

or:

```js picker
while (await cursor.hasNext()) {
  const doc = await cursor.next();
  await handle(doc);
}
```

#### **3.2 Likely causes**

| Cause                               | Why it can happen                                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `hasNext()` is performing I/O       | It can call `_getMore()` when the local batch is empty and the server cursor ID is live                                   |
| `next()` is waiting on `_getMore()` | `next()` fetches another batch when local data is exhausted                                                               |
| User callback is slow               | `forEach(fn)` and normal async loops are sequential unless the user adds concurrency                                      |
| Server query is slow                | `_initialize()` and `_getMore()` both depend on `client.executeCommand(...)`                                              |
| Tailable cursor shape is waiting    | `tailable()` sets `options.tailable` and may set `awaitData`, but server-side behavior depends on collection/server setup |

`hasNext()` initializes lazily and may call `_getMore()`; `_getMore()` issues a `getMore` command with `batchSize: this.options.batchSize || 1000`, then replaces the local batch. 

#### **3.3 Diagnostic snippet**

```js picker
console.log({
  executed: cursor.executed,
  id: cursor.id?.toString?.(),
  isClosed: cursor.isClosed,
  localRemaining: cursor.objsLeftInBatch(),
});
```

#### **3.4 Recovery**

| Situation                                         | Recovery                                                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| You intentionally want to stop                    | `await cursor.close()`                                                                                   |
| Your handler is slow                              | move expensive work outside the cursor hot path or add controlled worker concurrency outside this module |
| Batch boundaries are too frequent                 | use a positive `batchSize(n)`                                                                            |
| Cursor was partially consumed and should be rerun | create a fresh cursor or use `clone()` before execution; avoid `rewind()` on a live cursor               |

> **Warning**
> `rewind()` resets only local state. It does not send `killCursors`, while `close()` does attempt `killCursors` for a live cursor ID. 

---

### **4. Runbook: Memory Growth During Reads**

#### **4.1 Symptom**

The process memory grows while reading results.

#### **4.2 Likely causes**

| Cause                                     | How to confirm                            | Fix                                    |
| ----------------------------------------- | ----------------------------------------- | -------------------------------------- |
| `toArray()` is used on a large result set | The code awaits `cursor.toArray()`        | Use async iteration or manual `next()` |
| Callback stores documents elsewhere       | Inspect arrays/maps built inside the loop | Process and discard documents          |
| Projection is missing                     | Large full documents are returned         | Use `project()` on `FindCursor`        |
| Batch size is too large for document size | Local batch contains large documents      | Lower `batchSize()`                    |

`toArray()` iterates the cursor and pushes every yielded document into an array, so it intentionally materializes all remaining results. `next()` clears the local `batch` once it consumes the last entry in that batch, which helps local retention only when callers do not accumulate results elsewhere. 

#### **4.3 Safer pattern**

```js picker
const cursor = collection
  .find({ active: true })
  .project({ email: 1, _id: 0 })
  .batchSize(250);

try {
  for await (const doc of cursor) {
    await processEmail(doc.email);
  }
} finally {
  await cursor.close();
}
```

This pattern stays aligned with the cursor’s natural design: lazy execution, one local batch at a time, and explicit cleanup on early exit.

---

### **5. Runbook: Unexpected Query Shape or Ignored Modifiers**

#### **5.1 Symptom**

A cursor chain appears correct, but the server receives a command shape that does not match the fluent calls.

Example:

```js picker
collection.find({}, { limit: 100 }).limit(5);
```

The effective command uses `limit: 100`, not `limit: 5`.

#### **5.2 Why this happens**

`FindCursor._buildFindCommand()` builds:

```js picker
{
  find: collName,
  filter: this.filter,
  ...this.modifiers,
  ...commandOptions
}
```

`commandOptions` comes from `this.options` after stripping `session`, and it is spread **after** `this.modifiers`. Therefore, raw constructor option keys can override fluent modifier values on key collisions. 

#### **5.3 Diagnostic checklist**

Check `options` for raw keys that overlap with generated command fields:

| Raw option key | Possible collision                          |
| -------------- | ------------------------------------------- |
| `filter`       | overrides constructor filter                |
| `limit`        | overrides `.limit()`                        |
| `skip`         | overrides `.skip()`                         |
| `sort`         | overrides `.sort()`                         |
| `projection`   | overrides `.project()`                      |
| `aggregate`    | overrides aggregate target                  |
| `pipeline`     | overrides aggregation pipeline              |
| `cursor`       | overrides generated aggregate cursor object |

#### **5.4 Recovery**

Prefer chain methods for normal cursor configuration:

```js picker
const cursor = collection
  .find({ active: true })
  .sort({ createdAt: -1 })
  .limit(25)
  .project({ email: 1 });
```

Use raw overlapping option keys only when intentionally overriding command fields for an internal integration pattern.

---

### **6. Runbook: Transaction or Session Behavior Looks Inconsistent**

#### **6.1 Symptom**

Cursor iteration behaves as expected inside a session or transaction, but `count()` or `size()` behaves differently.

#### **6.2 Source-backed cause**

The main cursor read path passes execution options into `client.executeCommand(...)`. That lets `MongoClient.executeCommand()` inspect `options.session` and inject `lsid`, `txnNumber`, `autocommit`, and `startTransaction` when appropriate. 

`FindCursor.count()` is different: it builds a standalone `count` command, spreads `this.options` into that command body, and calls `this.client.executeCommand(dbName, cmd)` without the third execution-options argument. `size()` is `count(true)`, so it inherits the same path. 

#### **6.3 Operational rule**

| Operation                                | Session handling posture                                             |
| ---------------------------------------- | -------------------------------------------------------------------- |
| `next()` / `hasNext()` / async iteration | ✅ Goes through cursor execution options                              |
| `_getMore()`                             | ✅ Goes through cursor execution options                              |
| `count()` / `size()`                     | ⚠️ Separate helper path                                              |
| `close()`                                | ⚠️ Sends `killCursors` without forwarding separate execution options |

#### **6.4 Recovery**

For session-sensitive code, prefer explicit command paths or verify behavior with tests before relying on `count()` / `size()` as transaction-equivalent to iteration.

```js picker
const session = client.startSession();
session.startTransaction();

try {
  const cursor = collection.find({ status: 'pending' }, { session });

  for await (const doc of cursor) {
    await handle(doc);
  }

  await session.commitTransaction();
} catch (err) {
  await session.abortTransaction();
  throw err;
}
```

---

### **7. Runbook: Change Stream Emits Errors or Stops**

#### **7.1 Symptom**

A `ChangeStream` emits `error`, stops emitting `change`, or closes unexpectedly.

#### **7.2 What the wrapper does**

`ChangeStream` creates an underlying `AggregationCursor` based on parent scope. For collection scope, it delegates to `parent.aggregate(...)`. For database and cluster scope, it manually creates an `AggregationCursor` with `aggregate: 1`, using either `${databaseName}.1` or `admin.1`. It updates `resumeToken` from each change document’s `_id`, emits `change` while streaming, emits `error` if `_streamEvents()` catches a failure, and closes the underlying cursor in `close()`.  

#### **7.3 Diagnostic checklist**

| Check                                      | Why                                                         |
| ------------------------------------------ | ----------------------------------------------------------- |
| Is `stream.isClosed` true?                 | `_streamEvents()` returns early if closed                   |
| Does `stream.resumeToken` exist?           | `next()` updates it when a change has `_id`                 |
| Is the parent a collection, DB, or client? | `_initCursor()` chooses different cursor construction paths |
| Was `close()` called?                      | `close()` closes the underlying cursor and emits `close`    |
| Did an error listener exist?               | `_streamEvents()` emits `error` when not closed             |

#### **7.4 Recovery**

Use `resumeAfter` or `startAfter` through options when restarting a stream from a known token. The constructor initializes `resumeToken` from those fields, and `_initCursor()` writes that token into the `$changeStream` stage when present. 

```js picker
const stream = collection.watch([], {
  resumeAfter: lastKnownResumeToken,
});

stream.on('change', (change) => {
  lastKnownResumeToken = change._id;
});

stream.on('error', async (err) => {
  await stream.close();
  throw err;
});
```

> **Note**
> Plain `FindCursor` and `AggregationCursor` are not the documented event-delivery layer. `ChangeStream` is the wrapper that emits `change`, `error`, and `close`. 

---

### **8. Runbook: `explain()` Fails on Cursor Paths**

#### **8.1 Symptom**

Calls like these fail:

```js picker
await collection.explain().find({ active: true });
await collection.explain().aggregate([{ $match: {} }]);
```

#### **8.2 Source-backed cause**

`Collection.explain()` constructs a cursor and calls `cursor.explain(verbosity)` for `find()` and `aggregate()`. Its `count()` explain path is different: it builds a standalone `{ explain: cmd, verbosity }` command and executes it directly. 

In the reviewed `cursor.js` surface, the visible cursor methods include traversal, lifecycle, modifiers, `count()`, `size()`, and builders, but no visible `explain()` implementation.  

#### **8.3 Recovery options**

| Option                                                 | When to use                                                 |
| ------------------------------------------------------ | ----------------------------------------------------------- |
| Patch cursor-level `explain()`                         | If the intended public contract is `cursor.explain(...)`    |
| Patch `Collection.explain()` wrappers                  | If explain should be command-level rather than cursor-level |
| Use direct `db.command(...)` / collection execute path | If you need a reliable immediate workaround                 |

> **⚠️ Needs verification**
> Do not document cursor-level `explain()` as confirmed until it is implemented in `cursor.js` or proven elsewhere in the loaded runtime.

---

### **9. Runbook: Cursor Cleanup on Application Shutdown**

#### **9.1 What `close()` does and does not do**

`cursor.close()`:

* sets `this.isClosed = true`
* sends `killCursors` when a live server cursor ID exists
* ignores errors from that cleanup command

It does not close the client or pool. `MongoClient.close()` closes the pool if present.  

#### **9.2 Recommended shutdown pattern**

```js picker
const openCursors = new Set();

function track(cursor) {
  openCursors.add(cursor);
  return cursor;
}

async function shutdown(client) {
  for (const cursor of openCursors) {
    try {
      await cursor.close();
    } catch {
      // cursor.close() already swallows killCursors errors,
      // but this protects custom wrapper failures.
    }
  }

  await client.close();
}
```

#### **9.3 When this matters**

Use explicit tracking for:

* long-running background scans
* manually managed change streams
* file/download jobs that can be canceled
* application-level worker shutdown

RawMongo’s helper methods such as `findOne()` and `chunk()` own the temporary cursor lifecycle internally; explicit tracking is mainly needed for live cursors returned to your code. `Collection.findOne()` creates, reads, and closes a cursor, while `Collection.chunk()` closes on early callback stop.  

---

### **10. Runbook: Connection or Pool Errors During Cursor Use**

#### **10.1 Symptom**

A cursor read throws:

```text
Client must be connected before running operations
```

#### **10.2 Source-backed cause**

`MongoClient.executeCommand()` throws exactly that error if `this.s.pool` is absent. Cursor reads call `executeCommand(...)` during `_initialize()` and `_getMore()`, so disconnected clients surface through cursor consumption, not cursor construction.  

#### **10.3 Recovery**

Confirm the client was connected before cursor consumption:

```js picker
const client = await new MongoClient(url).connect();
const cursor = client.db('app').collection('users').find({});

for await (const doc of cursor) {
  console.log(doc);
}
```

Also remember that the top-level package exports `MongoClient`, `Db`, `Collection`, `Admin`, `Model`, `Mongo`, `QueryBuilder`, and other helpers, but not `FindCursor` or `AggregationCursor` as visible top-level exports in this source snapshot. That reinforces the normal operational path: connect a client, resolve a DB/collection, then obtain cursors through collection methods. 

---

### **11. Incident Triage Matrix**

| Incident                     | First thing to inspect                | Likely source-level explanation                                    | Corrective action                                     |
| ---------------------------- | ------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------- |
| Cursor seems stuck           | `executed`, `id`, `objsLeftInBatch()` | `hasNext()` / `next()` may be in `_getMore()`                      | time command path; tune batch size; close if stopping |
| Memory grows                 | use of `toArray()`                    | `toArray()` accumulates all results                                | use async iteration                                   |
| Modifier ignored             | raw `options` keys                    | options spread after modifiers                                     | remove overlapping option keys                        |
| Count differs from iteration | `count()` vs `next()` path            | `count()` is standalone command                                    | treat as separate command                             |
| Stream emits error           | `ChangeStream` listener path          | `_streamEvents()` emits `error` on failure                         | close and recreate with resume token                  |
| `explain().find()` fails     | `typeof cursor.explain`               | wrapper expects method not visible in cursor file                  | patch or use direct command explain                   |
| Cursor leaks on early break  | missing `finally`                     | plain cursor does not auto-close                                   | wrap in `try/finally`                                 |
| Rewind causes leak risk      | use of `rewind()` after execution     | local reset only, no `killCursors`                                 | prefer clone/fresh cursor                             |
| Closed cursor reused         | reads after `close()`                 | current implementation does not strongly guard pre-execution close | treat closed cursor as dead                           |

---

### **12. Safe Observability Wrapper**

Because `cursor.js` has no built-in cursor telemetry hooks, the safest application-level approach is to wrap cursor consumption, not cursor internals.

```js picker
async function consumeCursor(cursor, onDoc, label = 'cursor') {
  const started = Date.now();
  let count = 0;

  try {
    for await (const doc of cursor) {
      count++;
      await onDoc(doc);
    }

    return { label, count, ms: Date.now() - started };
  } finally {
    await cursor.close();
  }
}
```

Use it like this:

```js picker
const result = await consumeCursor(
  collection.find({ active: true }).batchSize(250),
  async (doc) => {
    await handle(doc);
  },
  'active-users'
);

console.log(result);
```

This wrapper respects the module’s real lifecycle: the cursor is consumed through async iteration, and cleanup is explicit in `finally`.

---

### **13. Summary**

Operationally, `cursor.js` should be handled as a lazy, stateful result-consumption engine with explicit cleanup requirements.

The most useful production runbooks are:

* inspect local cursor state for stalls
* avoid `toArray()` for large result sets
* check raw option collisions when modifiers appear ignored
* treat `count()` / `size()` as standalone commands
* use `ChangeStream` for evented change delivery
* keep cursor-level `explain()` marked as a compatibility seam until implemented or verified
* close cursors explicitly on early exit
* close the `MongoClient` separately from cursor cleanup

The important boundary is unchanged: `cursor.js` owns cursor state and traversal; `MongoClient.executeCommand()` owns transport, session injection, and pool release; higher-level wrappers such as `Collection.findOne()`, `Collection.chunk()`, and `ChangeStream` decide when cursor lifecycle is hidden from the caller.    
