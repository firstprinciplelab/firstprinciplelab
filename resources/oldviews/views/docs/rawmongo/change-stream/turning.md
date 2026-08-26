---
title: Operational Tuning
description: CHAPTER 4 — Operational Tuning, Performance, Troubleshooting, Safety & Compatibility
section: rawmongo-change-stream
docPath: rawmongo/change-stream
category: Operational Tuning
sourceFile: src/rawmongo/driver/change-stream.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


### **1. Purpose of This Chapter**

This chapter explains how `ChangeStream` behaves in production, not just how to call it. The focus is on option tuning, steady-state performance, visible failure modes, debugging signals, cleanup guarantees, privilege boundaries, and runtime assumptions. The goal is to document what the code actually does once a stream is live. `ChangeStream` is lazy, keeps only a small amount of local state, and delegates most heavy work to the aggregation cursor and command-execution layers.

---

### **2. Configuration & Options Deep Dive**

#### **2.1 What the stream reads directly**

`ChangeStream` stores `pipeline` and `options` by reference in the constructor, does not validate them, and does not clone them before saving them on the instance. When initialization eventually happens, it prepends a `$changeStream` stage, defaults `fullDocument` to `'default'`, and copies `resumeToken` into `$changeStream.resumeAfter` if that token is present. The constructor seeds `resumeToken` from `options.resumeAfter || options.startAfter || null`.

> **Warning**
> `startAfter` is not preserved as a distinct wire-level setting in this implementation. It is collapsed into `resumeToken` and then written back out as `resumeAfter`.

#### **2.2 What gets forwarded downstream**

Collection scope calls `Collection.aggregate(finalPipeline, this.options)` directly. Database scope builds an `AggregationCursor` over `${databaseName}.1` with `{ ...options, aggregate: 1 }`. Cluster scope sets `allChangesForCluster = true` and uses `admin.1` with the same aggregate override. That means most operational options are not interpreted by `ChangeStream` itself; they are forwarded into the cursor/command path.

#### **2.3 Effective option behavior**

| Option / input | Actual behavior in this module                                                                                                              | Operational impact                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `fullDocument` | Written to `$changeStream.fullDocument`; defaults to `'default'` when falsy.                                                                | Controls what the stream asks the server to return.                                              |
| `resumeAfter`  | Seeds `resumeToken`, then becomes `$changeStream.resumeAfter`.                                                                              | Resume point is applied lazily at cursor init time.                                              |
| `startAfter`   | Also seeds `resumeToken`, then follows the same `resumeAfter` path.                                                                         | No separate `startAfter` execution path exists here.                                             |
| `batchSize`    | Not consumed by `ChangeStream` directly; used by `AggregationCursor` for both aggregate cursor creation and `getMore`, with default `1000`. | Main tuning lever for memory vs round trips.                                                     |
| `session`      | Forwarded through the cursor layer, then injected into commands by `MongoClient.executeCommand(...)`.                                       | Enables session/transaction context propagation without `ChangeStream` owning session lifecycle. |
| Other keys     | Forwarded into aggregate command/options without validation in this file.                                                                   | Useful, but typo protection and semantic validation are not provided here.                       |

#### **2.4 Practical tuning profiles**

| Goal                          | Suggested approach                                                                                           | Why                                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Local / development           | Omit most options and rely on defaults.                                                                      | The module already defaults `fullDocument` to `'default'` and cursor batching to `1000`.          |
| Low-memory operation          | Set a smaller `batchSize`, prefer async iteration, and avoid richer payload modes unless needed.             | Smaller batches reduce live buffered documents; iterator mode gives tighter consumer-side pacing. |
| Higher-throughput consumption | Set `batchSize` deliberately and use iterator mode or very fast event listeners.                             | The cursor layer batches aggressively, and event mode does not await async listener work.         |
| Least-privilege monitoring    | Prefer `collection.watch(...)` or `db.watch(...)` over `client.watch(...)` unless cluster scope is required. | Cluster watch is annotated as admin-privileged; narrower scope reduces operational blast radius.  |

> **Note**
> Because `options` and `pipeline` are stored by reference and initialization is lazy, mutating them before first consumption changes what `_initCursor()` will see. Treat both as immutable once you construct the stream. That conclusion follows directly from the constructor assignment plus deferred initialization.

---

### **3. Performance Characteristics & Optimization Guidance**

#### **3.1 Cost model in real terms**

The constructor is effectively constant-time userland work: it stores references, initializes a few fields, and registers one `newListener` hook. No network call happens there. `_initCursor()` is also one-time per stream because it returns early when `this.cursor` already exists; its main local cost is building `finalPipeline` via array spread, which is linear in the number of pipeline stages.

After initialization, `ChangeStream.next()` itself does very little: it delegates to the cursor, copies `_id` into `resumeToken` when present, and returns the decoded change document. The expensive parts live beneath it — aggregate initialization, `getMore`, lazy BSON decode, and network round trips.

#### **3.2 Batch behavior and memory**

`AggregationCursor._buildAggCommand()` sends `cursor: { batchSize: cmdOptions.batchSize || 1000 }`, and `_getMore()` also defaults `batchSize` to `1000` when none is provided. The cursor stores the current batch in memory, advances `_batchIndex` as documents are consumed, and explicitly clears `this.batch` once the current batch has been fully read. That is the main memory story for this module.

##### **What this means operationally**

| Choice                 | Effect                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| Larger `batchSize`     | Fewer round trips, more live buffered documents                                            |
| Smaller `batchSize`    | More round trips, lower batch memory footprint                                             |
| Long-lived idle stream | Small local state in `ChangeStream`, but cursor/server resources remain owned until closed |
| Exhausted batch        | Cursor clears local batch array to help GC                                                 |

These effects follow directly from the cursor’s batch allocation, `getMore`, and batch-clearing logic.

#### **3.3 Lazy decode behavior**

The cursor layer sets `lazyDocuments: true` during both `_initialize()` and `_getMore()`. As a result, documents may arrive as raw `Buffer` instances or iovec-like views and are deserialized only when `next()` actually hands that document to the caller. This defers decode work and avoids eagerly materializing every buffered document up front.

> **Tip**
> This makes streaming consumption a better fit than eager materialization. `ChangeStream` itself does not expose a `toArray()` convenience wrapper, and the underlying cursor path is clearly optimized for incremental reads.

#### **3.4 Backpressure: iterator mode vs event mode**

Async iteration is naturally backpressure-aware because the consumer decides when to await the next document. Event mode is different: `_streamEvents()` loops while the stream is open and `hasNext()` is true, then immediately emits `change` for each document it reads. There is no code here that waits for an async listener promise to settle before reading the next change.

That leads to a practical rule:

| Consumption mode            | Backpressure characteristic                             | Best fit                                                   |
| --------------------------- | ------------------------------------------------------- | ---------------------------------------------------------- |
| `for await...of` / `next()` | Consumer-paced                                          | Slow handlers, bounded concurrency, predictable throughput |
| `stream.on('change')`       | Push-style; no async-listener coordination in this file | Fast handlers, lightweight fan-out, simple event wiring    |

> **Warning**
> By inspection of the implementation, both modes consume the same underlying `this.cursor`. Mixing iterator reads and evented reads on the same `ChangeStream` instance will interleave consumption from a shared cursor. The code does not guard against that.

#### **3.5 Avoid these patterns**

| Pattern                                             | Why it is costly or risky                                        |
| --------------------------------------------------- | ---------------------------------------------------------------- |
| Leaving streams open indefinitely without `close()` | Cursor and server resources remain live until explicitly closed. |
| Very large batches with slow handlers               | More buffered documents are kept in memory at once.              |
| Heavy async work directly inside event handlers     | Event mode does not coordinate listener promises.                |
| Mutating `options` or `pipeline` after construction | Initialization is lazy and reads the stored references later.    |

---

### **4. Debugging & Troubleshooting**

#### **4.1 Safe state inspection**

The implementation exposes enough instance state to debug a live stream without patching RawMongo. These fields are useful for diagnostics, but they should be treated as runtime internals rather than a stable long-term API.

```js picker
console.log({
  started: !!stream.cursor,
  closed: stream.isClosed,
  resumeToken: stream.resumeToken,
  cursorId: stream.cursor?.id?.toString?.(),
  bufferedDocs: stream.cursor
    ? stream.cursor.batch.length - stream.cursor._batchIndex
    : 0
});
```

What those fields mean:

| Field                                 | Meaning                                                | Confirmed by code |
| ------------------------------------- | ------------------------------------------------------ | ----------------- |
| `stream.cursor`                       | `null` before lazy init; cursor instance after startup |                   |
| `stream.isClosed`                     | Manual close flag for the stream                       |                   |
| `stream.resumeToken`                  | Seed token or latest consumed change `_id`             |                   |
| `stream.cursor.id`                    | Server cursor id once initialized                      |                   |
| `stream.cursor.batch` / `_batchIndex` | Current buffered batch and read position               |                   |

#### **4.2 Visible errors in this path**

There are two important error surfaces you can rely on from the code:

First, command execution throws a hard error when the client has never connected: `"Client must be connected before running operations"`. Second, the cursor layer throws `new Error(response.errmsg)` whenever aggregate or `getMore` returns `ok: 0`, so stream consumers will see the server-provided `errmsg` text either as a rejected promise or an emitted `error` event in event mode.

#### **4.3 Troubleshooting matrix**

| Symptom                                                      | Likely cause                                                                            | How to confirm                                                                                                                    | Fix                                                                                             |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `Client must be connected before running operations`         | The client was never connected, or pool setup failed earlier.                           | The error text comes directly from `MongoClient.executeCommand(...)`; `client.s.pool` will still be unset.                        | Call `await client.connect()` before creating/consuming streams.                                |
| Evented stream never starts                                  | No `change` listener was attached, so the auto-start hook never ran.                    | `stream.cursor` stays `null`; auto-start is keyed to `newListener` for `'change'` only.                                           | Attach a `change` listener, or use `await stream.next()` / `for await...of`.                    |
| Resuming with `startAfter` behaves like `resumeAfter`        | This implementation collapses both into `resumeToken`.                                  | Inspect `stream.resumeToken` or the constructor/init code.                                                                        | Use `resumeAfter` explicitly and test your resume semantics against this implementation.        |
| `error` event or rejected `next()` contains a server message | Aggregate or `getMore` returned `ok: 0`.                                                | The cursor throws `Error(response.errmsg)` in both initialization and `getMore`.                                                  | Check the pipeline, privileges, scope, and forwarded options.                                   |
| Memory climbs while processing changes                       | Batches are larger than the consumer can comfortably drain, or event handlers are slow. | Inspect `stream.cursor.batch.length - stream.cursor._batchIndex`; watch whether it stays high.                                    | Reduce `batchSize`, prefer iterator mode, or move handler work behind a queue.                  |
| `close` fires even though no server cursor ever existed      | The stream was closed before lazy initialization.                                       | `stream.cursor === null` and `stream.isClosed === true`.                                                                          | Usually no action needed; this is valid behavior.                                               |
| Cluster-wide watch fails on permissions                      | `MongoClient.watch(...)` is the admin-privileged path.                                  | Confirm you used `client.watch(...)`; the code comment marks it as requiring admin privileges.                                    | Use `db.watch(...)` or `collection.watch(...)` when possible, or grant the required privileges. |
| Importing `ChangeStream` from package root does not work     | `index.js` does not re-export it in this snapshot.                                      | `index.js` exports `MongoClient`, `Db`, `Collection`, `Admin`, ORM types, BSON types, and `GridFSBucket`, but not `ChangeStream`. | Import from the file directly or obtain the stream through `.watch(...)`.                       |

---

### **5. Security & Safety Notes**

#### **5.1 Use the narrowest watch scope you can**

Cluster-wide watch is explicitly annotated in `MongoClient.watch(...)` as a path for cluster-wide changes that requires admin privileges. Database and collection watch routes exist separately, and both simply return `new ChangeStream(...)` on a narrower parent object. In practice, this makes least-privilege scope selection the first safety choice for this module.

#### **5.2 Treat payload logging as application-sensitive**

`ChangeStream.next()` returns the decoded change document directly, and event mode emits that same raw change document through the `change` event. The stream also stores the latest `_id` as `resumeToken`. Because this module does not redact or normalize those values, any logging or forwarding policy is entirely the caller’s responsibility.

#### **5.3 Cleanup is explicit and best-effort**

`ChangeStream.close()` sets `isClosed`, asks the cursor to close, and emits `close`. The cursor’s own `close()` then attempts `killCursors` and deliberately ignores errors during that cleanup attempt. That is operationally useful for shutdown robustness, but it also means cleanup failures are silent at the cursor layer.

#### **5.4 Session ownership stays outside the stream**

The stream can participate in session-aware command execution because `session` is forwarded and later injected into command documents by `MongoClient.executeCommand(...)`. But `ChangeStream` does not start, end, or otherwise manage sessions itself. Session lifecycle remains a client/session concern.

---

### **6. Compatibility & Runtime Assumptions**

#### **6.1 Runtime environment**

✅ **Confirmed:** this module is written for a Node-style runtime. It imports `EventEmitter` from `node:events`, uses dynamic `import('./cursor.js')`, and relies on dependencies whose code uses `Buffer` and BSON deserialization. No browser-specific adaptation appears in the provided source.

⚠️ **Needs verification:** a browser or edge bundle is not shown in the provided code. Based on the imports and dependencies, treat `ChangeStream` as server-side / Node-targeted unless you provide your own compatible packaging layer.

#### **6.2 Module system expectations**

✅ **Confirmed:** the source uses ESM-style `import` / `export` syntax throughout. A runtime or build step must support that syntax.

#### **6.3 Integration points**

The intended public acquisition paths are:

| Entry point             | Scope      |
| ----------------------- | ---------- |
| `collection.watch(...)` | Collection |
| `db.watch(...)`         | Database   |
| `client.watch(...)`     | Cluster    |

Those paths all construct `ChangeStream` explicitly. The package root export file does not include a `ChangeStream` export in this snapshot.

#### **6.4 Session / transaction propagation compatibility**

✅ **Confirmed:** when a session is present in forwarded options, `MongoClient.executeCommand(...)` injects `lsid`, `txnNumber`, `autocommit`, and `startTransaction` fields as needed. That means the stream path is session-aware through composition, even though `ChangeStream` itself does not implement session logic.

---

### **7. Summary**

Operationally, `ChangeStream` is small and predictable: it defers startup, forwards most options to the cursor layer, tracks only a few pieces of local state, and relies on `AggregationCursor` for batching, lazy decode, `getMore`, and cursor teardown. That makes the main production choices straightforward: set `batchSize` intentionally, choose iterator mode when you need consumer-paced throughput, keep scope as narrow as possible, treat payload logging carefully, and always close the stream explicitly.