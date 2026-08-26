---
title: Stability Boundaries
description: CHAPTER 11 — Stability Boundaries, Upgrade Risk & Contract-Test Matrix
section: rawmongo-change-stream
docPath: rawmongo/change-stream
category: Stability Boundaries
sourceFile: src/rawmongo/driver/change-stream.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Why This Chapter Exists**

By this point, the public API of `ChangeStream` is already documented. What remains most useful for long-term maintenance is a clear line between what application code can safely depend on and what is merely today’s implementation detail. That distinction matters here because `ChangeStream` is small, but it sits on top of `Collection`, `Db`, `MongoClient`, the cursor layer, the session layer, and several higher-level acquisition paths like `Model`, `Mongo`, and the service provider.       

This chapter defines three things:

1. the **stable contract** the current code clearly exposes,
2. the **important internal machinery** you may inspect but should not treat as a promise,
3. a **contract-test matrix** maintainers can run after refactors so the module’s real behavior does not drift silently.   

---

### **2. Stable Contract: What Application Code Can Rely On**

The following behaviors are confirmed directly by the source and are the safest parts of the module to treat as public contract.

| Contract surface | Confirmed behavior                                                                                     | Why it is stable enough to document                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| File export      | `change_stream.js` exports `ChangeStream`                                                              | It is an explicit file-level export                                        |
| Construction     | Constructor is lazy; no cursor is opened immediately                                                   | The constructor only stores fields and wires the listener hook             |
| Consumption      | `next()`, `hasNext()`, async iteration, and event mode are all supported                               | These are explicit public methods and observable behavior                  |
| Events           | `change`, `error`, `close` are emitted as part of stream use                                           | Emission is part of the user-visible contract                              |
| Resume tracking  | `resumeToken` is seeded from options and updated from `change._id`                                     | This is explicit stream state mutation                                     |
| Shutdown         | `close()` marks the stream closed, closes the cursor if present, and emits `close`                     | This is explicit lifecycle behavior                                        |
| Acquisition      | `Collection.watch`, `Db.watch`, `MongoClient.watch`, and `Model.watch` are valid routes to this stream | These are explicit adjacent APIs returning or delegating to `ChangeStream` |

All of those behaviors are visible in the implementation and are appropriate to treat as the module’s stable public surface. `Collection.watch(...)`, `Db.watch(...)`, and `MongoClient.watch(...)` each construct `new ChangeStream(...)`, while `Model.watch(...)` delegates to the resolved raw collection’s `.watch(...)`.     

> **Note**
> The package root shown in `src/rawmongo/index.js` does **not** export `ChangeStream` in this snapshot. The stable acquisition pattern is therefore “obtain a stream from an adjacent `.watch(...)` surface” rather than “import `ChangeStream` from `#rawmongo`.”  

---

### **3. Important Internal Machinery**

These details explain how the module works, and they are useful for debugging, auditing, and writing regression tests. They are real behaviors, but they are not as safe to treat as long-term public API.

#### **3.1 Scope detection is duck-typed**

`_initCursor()` selects behavior by checking the runtime shape of `parent`:

* collection-like: `collectionName && db`
* db-like: `databaseName && client`
* client-like: `connect`

That means stream scope is inferred by property presence, not by explicit class checks. This is useful to know when testing or debugging mocked parents, but it is still implementation machinery. 

#### **3.2 DB and cluster watch use the `.1` namespace trick**

Database watch constructs `AggregationCursor(this.parent.client, \`${db}.1`, finalPipeline, { ...options, aggregate: 1 })`. Cluster watch constructs `AggregationCursor(this.parent, 'admin.1', finalPipeline, { ...options, aggregate: 1 })`and also sets`allChangesForCluster = true`. That implementation depends on `AggregationCursor._buildAggCommand()`spreading`...cmdOptions`after`aggregate: collName`, which allows `aggregate: 1` to override the namespace-derived collection token. This behavior is real and important, but it should be treated as implementation detail rather than external API.  

#### **3.3 Event auto-start is implemented through `newListener`**

The stream starts automatically when the first `'change'` listener is attached and no cursor exists yet. That auto-start is wired via EventEmitter’s `newListener` event inside the constructor. Application code can observe the behavior, but the specific implementation hook should still be treated as internal machinery. 

#### **3.4 `startAfter` is collapsed into the same runtime path as `resumeAfter`**

The constructor seeds `resumeToken` with `options.resumeAfter || options.startAfter || null`. `_initCursor()` then writes `resumeToken` back into `$changeStream.resumeAfter`. That means there is no separate wire-level `startAfter` path in this implementation. This is one of the most important code-level quirks to document explicitly. 

> **Warning**
> If a future refactor preserves `startAfter` distinctly, that would be a behavioral change worth calling out prominently in release notes, because the current implementation does not preserve that distinction. 

---

### **4. What Is Explicitly *Not* Part of the Stable API**

The next table is the practical “do not couple to this unless you are writing internal tests” list.

| Internal detail                                                 | Current behavior                            | Why not to treat it as stable                                 |
| --------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------- |
| `cursor`, `isClosed`, `resumeToken` as directly writable fields | Exposed as instance fields                  | Useful for diagnostics, but not encapsulated public API       |
| `_initCursor()` and `_streamEvents()`                           | Visible methods on the class                | Internal control flow, not intended as user entry points      |
| namespace `.1` behavior                                         | Used for db and cluster watch               | Mechanical implementation detail                              |
| shared cursor between event mode and iterator mode              | Both modes drain the same underlying cursor | Observable, but not guarded by a formal coordination contract |
| internal listener strategy                                      | `newListener` auto-start hook               | Implementation detail of event-mode startup                   |

These internals are still worth testing in maintainers’ regression suites, but they should not be documented as the stable surface developers should build against.  

> **Tip**
> For application code, the safe rule is simple: treat the stream like an opaque object with `next()`, `hasNext()`, async iteration, events, `resumeToken`, and `close()`.

---

### **5. Cross-Module Change Impact Matrix**

The stream’s behavior depends on several neighboring modules. The table below shows where a refactor elsewhere can change `ChangeStream` behavior without touching `change_stream.js` directly.

| Adjacent module                        | Current dependency from `ChangeStream`                                                               | What would break if changed carelessly                                                           | Regression to run                                                                   |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `Collection`                           | collection watch constructs `ChangeStream`; collection scope uses `aggregate(...)`                   | Collection watch could stop returning a real stream; collection-scope aggregate path could drift | Verify `collection.watch()` still returns a functional stream                       |
| `Db`                                   | db watch constructs `ChangeStream`; db identity drives db-scope execution                            | DB watch could stop matching `databaseName && client`; db-level aggregate shape could drift      | Verify db watch still reaches aggregate with `aggregate: 1` semantics               |
| `MongoClient`                          | client watch constructs `ChangeStream`; executeCommand injects `$db`, `lsid`, and transaction fields | Session-aware change streams and cluster watch could silently change behavior                    | Verify session forwarding and cluster-watch startup                                 |
| `AggregationCursor` / `AbstractCursor` | aggregate/getMore/killCursors logic, batch behavior, lazy BSON decode                                | Scope-specific command shape, batching, lazy decode, and close semantics could drift             | Verify first aggregate, getMore, and close commands                                 |
| `ClientSession`                        | session object shape and transaction flags are injected downstream                                   | Session-enabled streams could break or change command metadata                                   | Verify `lsid`, `txnNumber`, `autocommit`, `startTransaction` injection still occurs |
| `Model`                                | `Model.watch()` delegates to raw collection watch                                                    | ORM acquisition route could diverge from raw-driver behavior                                     | Verify `Model.watch()` returns the same stream behavior as raw collection watch     |
| `Mongo`                                | factory returns raw `Collection` or `Db`                                                             | Factory-based stream acquisition could change if constructor stops returning driver objects      | Verify `Mongo.collection(...).watch()` still works                                  |
| `MongoServiceProvider`                 | binds manager/client/db helpers, not a special stream service                                        | Container-based acquisition surface could drift or gain hidden abstraction                       | Verify manager/client/db watch routes still return ordinary `ChangeStream` objects  |

Every row above is directly supported by the current code. `MongoClient.connect()` auto-wires `Model` and `Mongo`; `Mongo` returns raw driver objects; `RawMongoServiceProvider` binds manager/client/db helpers but does not bind a standalone `ChangeStream` service.        

---

### **6. Contract-Test Matrix**

For maintainers, these are the highest-value contract tests to keep around.

#### **6.1 Core stream behavior**

| Test                  | What to verify                                                     | Source basis                                            |
| --------------------- | ------------------------------------------------------------------ | ------------------------------------------------------- |
| Lazy construction     | `cursor === null` immediately after construction                   | constructor stores fields only                          |
| Pull consumption      | `next()` initializes lazily and returns raw decoded change docs    | `next()` delegates to cursor then updates `resumeToken` |
| Resume mutation       | `resumeToken` becomes `change._id` when present                    | explicit assignment in `next()`                         |
| Event startup         | first `'change'` listener starts streaming                         | constructor `newListener` hook                          |
| Explicit close        | `close()` sets `isClosed`, closes cursor if present, emits `close` | explicit method body                                    |
| Exhaustion vs closure | stream exhaustion does not itself set stream `isClosed = true`     | only `close()` sets stream flag                         |

Those are the most important behavioral invariants of the module itself. 

#### **6.2 Scope-specific behavior**

| Test                  | What to verify                                                                                    | Source basis                         |
| --------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Collection scope      | collection-like parent routes through `parent.aggregate(...)`                                     | collection branch in `_initCursor()` |
| Database scope        | db-like parent constructs `AggregationCursor` with namespace `${db}.1` and `aggregate: 1`         | db branch in `_initCursor()`         |
| Cluster scope         | client-like parent sets `allChangesForCluster = true` and uses `admin.1`                          | client branch in `_initCursor()`     |
| Package root omission | `ChangeStream` is absent from root `index.js` exports                                             | visible root export list             |
| Model route           | `Model.watch(...)` delegates to raw collection watch                                              | model method body                    |
| Factory route         | `Mongo.collection(name)` returns raw `Collection`, so `.watch()` comes from the driver collection | `Mongo` constructor return behavior  |

These tests make sure acquisition surfaces remain aligned even when the module graph changes.    

#### **6.3 Execution-context behavior**

| Test                 | What to verify                                                                                     | Source basis                                                 |
| -------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Session forwarding   | `session` is not serialized into the aggregate body, but still reaches command execution           | cursor builder strips session; client executes with options  |
| Transaction metadata | active sessions cause `lsid`, `txnNumber`, `autocommit`, and possibly `startTransaction` injection | `MongoClient.executeCommand(...)` plus `ClientSession` flags |
| Batch defaults       | aggregate cursor and getMore default `batchSize` to `1000` when absent                             | cursor builder and `_getMore()`                              |
| Lazy BSON decode     | cursor requests `lazyDocuments: true` and deserializes documents on demand                         | cursor init/getMore and `next()`                             |

These tests prove the stream still behaves correctly when lower-level driver mechanics evolve.   

---

### **7. Example Contract Tests**

The following examples are intentionally small and focus on behavior that should not drift.

#### **7.1 Construction stays lazy**

```js picker
import assert from 'node:assert/strict';
import { ChangeStream } from '#rawmongo';

const fakeCollection = {
  collectionName: 'users',
  db: {},
  aggregate() {
    throw new Error('aggregate should not run during construction');
  }
};

const stream = new ChangeStream(fakeCollection);

assert.equal(stream.cursor, null);
assert.equal(stream.isClosed, false);
assert.equal(stream.resumeToken, null);
```

This test matches the constructor’s explicit field initialization. 

#### **7.2 Resume token updates from the consumed change**

```js picker
import assert from 'node:assert/strict';
import { ChangeStream } from '#rawmongo';

const fakeCollection = {
  collectionName: 'users',
  db: {},
  aggregate() {
    return {
      async next() { return { _id: 'token-1', operationType: 'insert' }; },
      async hasNext() { return true; },
      async close() {}
    };
  }
};

const stream = new ChangeStream(fakeCollection);

const change = await stream.next();

assert.equal(change._id, 'token-1');
assert.equal(stream.resumeToken, 'token-1');
```

That is the exact `next()` mutation path in the file. 

#### **7.3 Package root still omits `ChangeStream`**

```js picker
import assert from 'node:assert/strict';
import * as RawMongo from './index.js';

assert.equal('ChangeStream' in RawMongo, false);
```

This is a useful guard because application acquisition patterns depend on it in the current snapshot. 

---

### **8. Release Checklist for Maintainers**

Before shipping a change that touches this area, verify the following:

1. **Constructor semantics did not change.** It should still be lazy, still seed `resumeToken` the same way, and still not open a cursor immediately. 
2. **Collection/db/client watch entry points still align.** `Collection.watch`, `Db.watch`, and `MongoClient.watch` should still construct compatible streams.   
3. **If `startAfter` semantics change, document it loudly.** The current implementation collapses it into `resumeAfter` behavior. 
4. **If cursor command construction changes, rerun db/client watch tests.** The `.1` namespace and `aggregate: 1` override are implementation-sensitive.  
5. **If session injection changes, retest session-enabled streams.** Stream behavior here depends on `MongoClient.executeCommand(...)`, not on `ChangeStream` itself.  
6. **If ORM/factory/provider wiring changes, verify acquisition surfaces still return ordinary streams.** `Model.watch`, `Mongo.collection(...).watch()`, and manager/client/db routes should not silently become different abstractions.   
7. **If package-root exports change, update the docs.** Root-exporting `ChangeStream` would expand the public surface area materially. 

> **Warning**
> Also verify that global observer behavior did not silently change. RawMongo does define a singleton `observer` `EventEmitter`, but `change_stream.js` does not import or emit to it today. If a future refactor introduces observer integration, that is a real behavioral expansion and should be documented.  

---

### **9. Final Decision Rules**

For application developers, the long-term decision rules are simple:

* obtain streams from adjacent `.watch(...)` APIs,
* choose the narrowest scope that solves the problem,
* treat `ChangeStream` as a lazy, cursor-backed stream object,
* persist resume tokens outside the stream,
* close the stream explicitly before tearing down the client, session, or manager,
* avoid depending on internal namespace tricks, root-export omissions, or constructor internals unless you are writing internal regression tests.      

For maintainers, the rule is equally simple: **preserve the external stream contract, even if internal cursor or acquisition machinery evolves.** That is the safest way to let RawMongo improve internally without destabilizing application code. 