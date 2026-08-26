---
title: Core Operating Model
description: CHAPTER 1 — Introduction & Core Operating Model
section: rawmongo-change-stream
docPath: rawmongo/change-stream
category: Core Operating Model
sourceFile: src/rawmongo/driver/change-stream.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


##### **Table of Contents**

1. [Introduction](#1-introduction)
2. [When to Use It vs Not Use It](#2-when-to-use-it-vs-not-use-it)
3. [Export Surface at a Glance](#3-export-surface-at-a-glance)
4. [Mental Model](#4-mental-model)
5. [Quick Start](#5-quick-start)
6. [Events, State, and Resource Ownership](#6-events-state-and-resource-ownership)
7. [Early Edge Cases That Matter](#7-early-edge-cases-that-matter)
8. [Summary](#8-summary)

---

### **1. Introduction**

`change_stream.js` defines RawMongo’s driver-facing `ChangeStream` class: an `EventEmitter`-based wrapper that can consume MongoDB change stream output in two modes — evented (`stream.on('change', ...)`) and pull-based (`await stream.next()` / `for await...of`). It sits in RawMongo’s native driver layer and exists to turn a `MongoClient`, `Db`, or `Collection` watch target into a lazily initialized aggregation cursor that tracks an in-memory resume token as changes are read. The runtime stores the watched parent, user pipeline, forwarded options, an underlying cursor handle, a close flag, and a current resume token. 

What this module does **not** do is equally important. It does not create connections, authenticate, persist resume tokens, or normalize change documents into a custom wrapper. `next()` returns the underlying cursor result directly, and the only state it updates on each change is `this.resumeToken = change._id` when `_id` exists. BSON decoding and cursor lifecycle behavior come from the cursor layer underneath it. 

In the provided snapshot, `ChangeStream` is a public export of its own driver file, but it is **not** re-exported from `src/rawmongo/index.js`. In normal application code, you therefore reach it through adjacent `.watch()` entry points rather than a package-root named export. The snapshot explicitly shows `MongoClient.watch(...)` returning `new ChangeStream(...)`, and `Model.watch(...)` delegating to the collection watch path. 

---

### **2. When to Use It vs Not Use It**

Use this module when you need a live stream of database changes and you want one of these properties: collection/database/cluster watch scope, lazy cursor startup, evented consumption, async-iterator consumption, or in-memory resume-token tracking tied to the documents you have already consumed. The class is specifically designed around those responsibilities. 

Do not use this module when a normal query or aggregation is enough, when you need a durable resume-token store built into the stream itself, or when you expect the package root in this snapshot to expose `ChangeStream` directly. Also do not assume this class preserves MongoDB’s `startAfter` option as a separate wire-level setting; at runtime, `startAfter` is only used to seed `resumeToken`, and initialization always writes that token into `$changeStream.resumeAfter`. That is the implemented behavior. 

| Use `ChangeStream` when...                                      | Prefer something else when...                              |
| --------------------------------------------------------------- | ---------------------------------------------------------- |
| You need continuous change notifications.                       | You only need one-time reads.                              |
| You want `stream.on('change')` semantics.                       | You want standard query cursors only.                      |
| You want `await stream.next()` or `for await...of`.             | You need a materialized array immediately.                 |
| You need cluster-level watch via `MongoClient.watch()`.         | You are not watching changes at all.                       |
| You want the stream to track the latest `_id` as `resumeToken`. | You need durable resume-token persistence managed for you. |

> **Note**
> In this codebase, `ChangeStream` is best understood as a streaming wrapper over an aggregation cursor, not as a separate transport or topology subsystem.

---

### **3. Export Surface at a Glance**

Only one symbol is exported from `src/rawmongo/driver/change_stream.js`: `ChangeStream`. That export is public at the file level. The package root shown in `src/rawmongo/index.js` does not re-export it. 

| Export         | Type  | Purpose                                                   | Stable?                    |
| -------------- | ----- | --------------------------------------------------------- | -------------------------- |
| `ChangeStream` | Class | Dual-mode wrapper over a change-stream aggregation cursor | ✅ File-level public export |

Common neighboring entry points shown in the codebase:

| Entry Point                            | What it returns            | Scope            |
| -------------------------------------- | -------------------------- | ---------------- |
| `MongoClient.watch(pipeline, options)` | `ChangeStream`             | Cluster-wide     |
| `Model.watch(pipeline, options)`       | Delegated collection watch | Model collection |

`MongoClient.watch(...)` directly constructs `ChangeStream`, while `Model.watch(...)` delegates to the underlying collection watch path. 

---

### **4. Mental Model**

#### **4.1 The runtime state**

The class keeps a very small amount of mutable state:

| Field         |                                           Initial Value | Meaning                                       |
| ------------- | ------------------------------------------------------: | --------------------------------------------- |
| `parent`      |                                    constructor argument | The watched scope object                      |
| `pipeline`    |                                    constructor argument | User pipeline stages, stored by reference     |
| `options`     |                                    constructor argument | User options, stored by reference             |
| `cursor`      |                                                  `null` | Underlying aggregation cursor, created lazily |
| `isClosed`    |                                                 `false` | Manual stream-close flag                      |
| `resumeToken` | `options.resumeAfter \|\| options.startAfter \|\| null` | Seed token, then last seen change `_id`       |

The constructor does **not** clone `pipeline` or `options`; it stores the provided references. During initialization, it builds a separate `finalPipeline` array that prepends the `$changeStream` stage, so the injected first stage is not written back into `this.pipeline`. 

#### **4.2 Scope detection is duck-typed**

`ChangeStream` does not use `instanceof` checks. It decides scope by looking for specific properties on `parent`:

* collection scope: `parent.collectionName && parent.db`
* database scope: `parent.databaseName && parent.client`
* client scope: `parent.connect`

That means the behavior is determined by the runtime shape of `parent`, not by an explicit class check. 

#### **4.3 How initialization really works**

Initialization is lazy. The stream does not build the cursor in the constructor. It builds it only when one of these happens:

* `next()` is called
* `hasNext()` is called
* async iteration starts
* the first `change` listener is added

When event mode is used, the constructor listens to EventEmitter’s `newListener` event and auto-starts streaming as soon as a `change` listener is registered and no cursor exists yet. 

#### **4.4 What gets sent to MongoDB**

Initialization always prepends:

```js picker
{ $changeStream: { fullDocument: this.options.fullDocument || 'default' } }
```

If `resumeToken` exists, that token is assigned to `$changeStream.resumeAfter`. For cluster-wide watch, the code also sets `$changeStream.allChangesForCluster = true`. 

For database and cluster scopes, the module dynamically imports `AggregationCursor` and constructs it with a namespace ending in `.1`, while forcing `aggregate: 1` through the options object. This works because `AggregationCursor._buildAggCommand()` spreads `cmdOptions` **after** setting `aggregate: collName`, so the numeric `1` overrides the namespace-derived collection token in the final aggregate command. 

#### **4.5 Session and transaction propagation**

`ChangeStream` itself does not inject `lsid`, transaction number, or autocommit flags. It simply forwards options into the aggregate cursor path. The cursor layer passes execution options into `client.executeCommand(...)`, strips `session` out of the command body, and `MongoClient.executeCommand(...)` is where session and transaction fields are finally injected into the command sent over the wire. 

#### **4.6 Consumption modes**

The same underlying cursor powers both public consumption styles:

* **pull mode**: `next()`, `hasNext()`, and `for await...of`
* **event mode**: `_streamEvents()` emits `change` events until closed or exhausted

Iterator mode does not emit `change` events for you. Event mode does not wrap results in an iterator-specific envelope. Both paths consume the same cursor documents. 

#### **4.7 Raw behavior vs normalized behavior**

This module does almost no document-level normalization. The cursor layer decodes BSON into plain JavaScript documents, and `ChangeStream.next()` returns that document directly. `ChangeStream` adds one driver-level behavior on top: it copies `change._id` into `this.resumeToken` when present. 

#### **4.8 ASCII flow**

```text
parent (MongoClient | Db | Collection)
        │
        │ constructor stores parent/pipeline/options
        ▼
 ChangeStream
   cursor = null
   isClosed = false
   resumeToken = resumeAfter || startAfter || null
        │
        ├─ first change listener added ───────┐
        ├─ next() / hasNext() / async iter ───┴──► _initCursor()
        │                                        │
        │                                        ├─ prepend $changeStream stage
        │                                        ├─ apply resumeAfter from resumeToken
        │                                        ├─ choose scope by parent shape
        │                                        └─ create / obtain AggregationCursor
        ▼
underlying cursor
        │
        ├─ next() ─────────► returns decoded change doc
        │                    updates resumeToken from change._id
        │
        └─ _streamEvents() ─► emit 'change' / 'error'
                              until closed or exhausted
```

---

### **5. Quick Start**

#### **5.1 Raw driver example — iterate changes with `for await...of`**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const users = client.db('app').collection('users');
const stream = users.watch([], { fullDocument: 'updateLookup' });

try {
  for await (const change of stream) {
    console.log(change.operationType, change.fullDocument);
  }
} finally {
  await stream.close();
  await client.close();
}
```

This is the simplest mental model: create a watched scope, start pulling documents, and close the stream explicitly when you are done. The stream lazily initializes its cursor on first consumption, not at construction time. 

#### **5.2 Evented example — start streaming when a `change` listener is attached**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const stream = client.watch([], { fullDocument: 'updateLookup' });

stream.on('change', (change) => {
  console.log('cluster change:', change._id, change.operationType);
});

stream.on('error', (err) => {
  console.error('stream error:', err);
});

process.once('SIGINT', async () => {
  await stream.close();
  await client.close();
});
```

In event mode, adding the first `change` listener is enough to trigger cursor initialization and event pumping. Cluster watch uses `MongoClient.watch(...)`, which constructs `ChangeStream` directly, and the cluster initialization path injects `allChangesForCluster: true`. 

#### **5.3 Higher-level example — model-centered watch**

```js picker
import { MongoClient, Model } from '#rawmongo';


class User extends Model {}

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const stream = User.watch([], { fullDocument: 'updateLookup' });

stream.on('change', (change) => {
  console.log('user model change:', change.operationType);
});
```

This works because `MongoClient.connect()` auto-wires `Model` to the connected client and default database, and `Model.watch(...)` delegates to the underlying collection watch path. 

> **Tip**
> If you want your code to be portable across raw-driver and model-layer usage, treat the stream object the same way in both places: consume it, read `resumeToken`, and close it explicitly.

---

### **6. Events, State, and Resource Ownership**

#### **6.1 Emitted events**

| Event    | Payload                     | When it fires                                        | Notes                                      |
| -------- | --------------------------- | ---------------------------------------------------- | ------------------------------------------ |
| `change` | Raw decoded change document | Each truthy document read inside `_streamEvents()`   | Event mode only                            |
| `error`  | `Error`                     | `_streamEvents()` catches while stream is still open | Not emitted after `isClosed` is `true`     |
| `close`  | None                        | `close()` is called                                  | Emitted even if no cursor had been created |

Those are the user-relevant emitted events. The constructor also uses EventEmitter’s `newListener` internally to auto-start the stream, but that hook is implementation machinery, not the stable event contract you should build application logic around. 

#### **6.2 Resource ownership**

`ChangeStream.close()` owns the shutdown of the underlying cursor handle if one exists. It sets `isClosed = true`, awaits `cursor.close()`, and then emits `close`. The cursor layer’s `close()` implementation sends `killCursors` when a live server cursor id exists and swallows errors from that cleanup path, so close is best-effort at the wire level but explicit at the API level. 

#### **6.3 Resume-token ownership**

The class owns only **in-memory** resume-token tracking. It seeds `resumeToken` from constructor options and replaces it with each consumed change document’s `_id`. No persistence, checkpoint file, collection write, or cache integration exists in this module. 

---

### **7. Early Edge Cases That Matter**

> **Warning**
> `startAfter` is not preserved as a distinct wire-level option in this implementation. The constructor folds `startAfter` into `resumeToken`, and `_initCursor()` always writes that token to `$changeStream.resumeAfter`. If you rely on exact `startAfter` semantics, document and test that explicitly in your application. This is the runtime truth in the provided code. 

The constructor stores `pipeline` and `options` by reference. That means the stream object itself does not clone your inputs. At initialization time it does create a new `finalPipeline` array, so the internal `$changeStream` stage is built separately from `this.pipeline`. 

Error handling differs by consumption mode. Event mode catches inside `_streamEvents()` and emits `error` while the stream is open. Pull mode does not wrap `next()` in a catch block, so iterator consumers should expect rejected awaits when the cursor layer throws. 

A final packaging caveat: in this snapshot, `ChangeStream` is not exported from `src/rawmongo/index.js`. Direct imports from the file or adjacent `.watch()` entry points are the safe documented access paths here. 

---

### **8. Summary**

`ChangeStream` is RawMongo’s driver-layer bridge between a watched scope and a live aggregation cursor. Its responsibilities are narrow and clear: choose scope from the parent object, prepend the `$changeStream` stage, forward options into the cursor path, support both iterator and event-emitter consumption, track the latest resume token in memory, and close the underlying cursor explicitly. It does not connect, authenticate, persist tokens, or reshape change documents. Those boundaries are what make the module predictable. 