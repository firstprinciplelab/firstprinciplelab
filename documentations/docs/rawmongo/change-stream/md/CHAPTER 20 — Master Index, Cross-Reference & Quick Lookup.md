# **RawMongo — driver/change_stream.js Documentation**

## **CHAPTER 20 — Master Index, Cross-Reference & Quick Lookup**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is the searchable master index for the `driver/change_stream.js` documentation set. It consolidates the module’s export surface, entry points, options, events, lifecycle phases, integration boundaries, error sources, anti-patterns, and testing checkpoints into one lookup-oriented reference.

`ChangeStream` itself remains a narrow driver-layer class: it extends `EventEmitter`, stores the watched `parent`, `pipeline`, `options`, `cursor`, `isClosed`, and `resumeToken`, lazy-initializes an aggregation cursor, supports pull and evented consumption, updates `resumeToken` from `change._id`, and closes explicitly through `close()`. 

---

# **2. Top-Level Module Index**

| Item                               | Location                  | Role                                                   |
| ---------------------------------- | ------------------------- | ------------------------------------------------------ |
| `ChangeStream`                     | `driver/change_stream.js` | File-level public class export                         |
| `EventEmitter`                     | `node:events`             | Base class for stream events                           |
| dynamic `AggregationCursor` import | `./cursor.js`             | Used for database and cluster watch scopes             |
| package root export                | `index.js`                | Does **not** re-export `ChangeStream` in this snapshot |

The package root exports core driver classes, ORM utilities, BSON types, tooling, and GridFS, but it does not include `ChangeStream` as a named export. Normal application acquisition therefore happens through `.watch(...)` entry points or direct file import.  

---

# **3. Public API Index**

| API                        | Kind                  | Signature / Shape                                       | Notes                                                |
| -------------------------- | --------------------- | ------------------------------------------------------- | ---------------------------------------------------- |
| `ChangeStream`             | class                 | `new ChangeStream(parent, pipeline = [], options = {})` | Lazy stream wrapper                                  |
| `next()`                   | async method          | `Promise<change \| null>`                               | Initializes lazily; updates `resumeToken` from `_id` |
| `hasNext()`                | async method          | `Promise<boolean>`                                      | Initializes lazily; delegates to cursor              |
| `[Symbol.asyncIterator]()` | async generator       | `for await (const change of stream)`                    | Pull-based consumption                               |
| `close()`                  | async method          | `Promise<void>`                                         | Sets `isClosed`, closes cursor, emits `close`        |
| `_initCursor()`            | internal async method | `Promise<void>`                                         | Scope routing and cursor creation                    |
| `_streamEvents()`          | internal async method | `Promise<void>`                                         | Event-mode loop                                      |

Only `next()`, `hasNext()`, async iteration, event usage, and `close()` should be treated as the practical public stream surface. `_initCursor()` and `_streamEvents()` are visible methods, but they are implementation machinery. 

---

# **4. Instance Field Index**

| Field         | Initial value        | Mutated by                  | Meaning                              |   |       |          |                             |
| ------------- | -------------------- | --------------------------- | ------------------------------------ | - | ----- | -------- | --------------------------- |
| `parent`      | constructor argument | not reassigned by this file | Watched scope object                 |   |       |          |                             |
| `pipeline`    | constructor argument | not reassigned by this file | User pipeline, stored by reference   |   |       |          |                             |
| `options`     | constructor argument | not reassigned by this file | User options, stored by reference    |   |       |          |                             |
| `cursor`      | `null`               | `_initCursor()`             | Underlying aggregation cursor handle |   |       |          |                             |
| `isClosed`    | `false`              | `close()`                   | Explicit stream-close flag           |   |       |          |                             |
| `resumeToken` | `options.resumeAfter |                             | options.startAfter                   |   | null` | `next()` | In-memory resume checkpoint |

The constructor stores `pipeline` and `options` directly. Because initialization is lazy, treat both as immutable after construction unless you intentionally want later mutation to affect startup. 

---

# **5. Watch Entry Point Index**

| Entry point                                | Module                    | Scope                 | Runtime route                                 |
| ------------------------------------------ | ------------------------- | --------------------- | --------------------------------------------- |
| `collection.watch(pipeline, options)`      | `driver/collection.js`    | Collection            | `new ChangeStream(this, pipeline, options)`   |
| `db.watch(pipeline, options)`              | `driver/db.js`            | Database              | `new ChangeStream(this, pipeline, options)`   |
| `client.watch(pipeline, options)`          | `driver/mongo_client.js`  | Cluster               | `new ChangeStream(this, pipeline, options)`   |
| `Model.watch(pipeline, options)`           | `orm/model.js`            | Model → collection    | `this._collection().watch(pipeline, options)` |
| `Mongo.collection(name).watch(...)`        | `orm/mongo.js`            | Factory → collection  | `Mongo` returns raw `Collection`              |
| `manager.db().collection(name).watch(...)` | `MongoServiceProvider.js` | Provider → collection | Manager returns driver handles                |

`Collection.watch`, `Db.watch`, and `MongoClient.watch` directly construct `ChangeStream`. `Model.watch` delegates to the resolved raw collection, and `Mongo` is a factory that returns raw driver objects rather than a separate wrapper instance.      

---

# **6. Scope Routing Index**

`ChangeStream._initCursor()` chooses scope by inspecting the shape of `parent`.

| Scope      | Detector                               | Cursor path                                                                                               | Important behavior                    |
| ---------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Collection | `parent.collectionName && parent.db`   | `parent.aggregate(finalPipeline, this.options)`                                                           | Uses collection aggregation directly  |
| Database   | `parent.databaseName && parent.client` | `new AggregationCursor(parent.client, \`${databaseName}.1`, finalPipeline, { ...options, aggregate: 1 })` | Forces aggregate command field to `1` |
| Cluster    | `parent.connect`                       | `new AggregationCursor(parent, 'admin.1', finalPipeline, { ...options, aggregate: 1 })`                   | Adds `allChangesForCluster = true`    |

The routing is duck-typed, not `instanceof`-based. Cluster watch is also separately documented in `MongoClient.watch(...)` as requiring admin privileges.  

---

# **7. Option Index**

| Option            | Read directly by `ChangeStream`? | Default / behavior                                                       |
| ----------------- | -------------------------------: | ------------------------------------------------------------------------ |
| `fullDocument`    |                              Yes | `$changeStream.fullDocument`; defaults to `'default'` when falsy         |
| `resumeAfter`     |                              Yes | Seeds `resumeToken`; later written as `$changeStream.resumeAfter`        |
| `startAfter`      |                              Yes | Also seeds `resumeToken`; not preserved distinctly                       |
| `batchSize`       |                               No | Forwarded to cursor; cursor defaults aggregate/getMore batches to `1000` |
| `session`         |                               No | Forwarded to cursor/client execution context                             |
| `noCursorTimeout` |                               No | Cursor strips it from aggregate command body                             |
| other keys        |                               No | Forwarded downstream without validation in this file                     |

The most important option caveat is `startAfter`: in this implementation it is folded into the same `resumeToken` path as `resumeAfter`, and `_initCursor()` always emits that token as `$changeStream.resumeAfter`.  

---

# **8. Event Index**

| Event    | Payload                     | Emitted by                    | When                                             |
| -------- | --------------------------- | ----------------------------- | ------------------------------------------------ |
| `change` | raw decoded change document | `_streamEvents()`             | For each truthy change returned by `next()`      |
| `error`  | `Error`                     | `_streamEvents()` catch block | Runtime loop failure while stream is still open  |
| `close`  | none                        | `close()`                     | After `isClosed = true` and cursor close attempt |

The constructor also uses EventEmitter’s internal `newListener` event to auto-start event mode when a `change` listener is added. That hook is implementation machinery; user-facing event handling should rely on `change`, `error`, and `close`. 

---

# **9. Lifecycle Index**

| Phase            | Trigger                                | State / side effect                                      |
| ---------------- | -------------------------------------- | -------------------------------------------------------- |
| Construction     | `new ChangeStream(...)`                | Stores fields, sets `cursor = null`, seeds `resumeToken` |
| Event auto-start | first `change` listener                | Calls `_initCursor().then(() => _streamEvents())`        |
| Pull startup     | `next()`, `hasNext()`, async iteration | Calls `_initCursor()` if `cursor` is null                |
| Cursor creation  | `_initCursor()`                        | Prepends `$changeStream`, selects scope, creates cursor  |
| Consumption      | `next()` / `_streamEvents()`           | Reads cursor docs and updates `resumeToken` from `_id`   |
| Exhaustion       | underlying cursor returns no more docs | Pull loops stop; stream `isClosed` remains unchanged     |
| Explicit close   | `close()`                              | Sets `isClosed = true`, closes cursor, emits `close`     |

Cursor exhaustion is not stream closure. Only `ChangeStream.close()` sets the stream-level `isClosed` flag and emits the stream-level `close` event.  

---

# **10. Command Path Index**

| Step                               | Owner                           | Behavior                                                                           |
| ---------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------- |
| `$changeStream` stage construction | `ChangeStream`                  | Prepends stage, applies `fullDocument`, `resumeAfter`, and cluster flag            |
| Aggregate cursor creation          | `ChangeStream` / `Collection`   | Collection delegates to `aggregate`; db/client create `AggregationCursor` directly |
| Aggregate command building         | `AggregationCursor`             | Builds `{ aggregate, pipeline, cursor: { batchSize }, ...cmdOptions }`             |
| Command execution                  | `MongoClient.executeCommand()`  | Injects `$db`, session fields, transaction fields                                  |
| Socket transport                   | `ConnectionPool` / `Connection` | Acquires connection, sends command, releases connection                            |
| Wire decode                        | `WireProtocol`                  | Parses OP_MSG and returns cursor batches                                           |
| Per-document decode                | `AbstractCursor.next()`         | Deserializes lazy buffers/iovecs on demand                                         |

The stream does not open sockets, authenticate, serialize OP_MSG frames, or decode BSON itself. Those responsibilities belong to lower layers.     

---

# **11. Session and Transaction Index**

| Concern           | Owner                          | Source-proven behavior                                                     |
| ----------------- | ------------------------------ | -------------------------------------------------------------------------- |
| Session creation  | `MongoClient.startSession()`   | Returns `ClientSession`                                                    |
| Session id        | `ClientSession`                | `id = { id: new BSON.UUID() }`                                             |
| Transaction state | `ClientSession`                | Tracks `inTransaction`, `txnNumber`, `isStartingTransaction`, `hasEnded`   |
| Command injection | `MongoClient.executeCommand()` | Adds `lsid`, `txnNumber`, `autocommit`, `startTransaction` when applicable |
| Stream behavior   | `ChangeStream`                 | Only forwards `options`; does not manage sessions                          |

`ChangeStream` is session-aware only through option forwarding. It does not start, commit, abort, or end sessions.   

---

# **12. Error Message Index**

| Exact / effective message                                          | Source                                       | Meaning                                                         |
| ------------------------------------------------------------------ | -------------------------------------------- | --------------------------------------------------------------- |
| `Client must be connected before running operations`               | `MongoClient.executeCommand()`               | Stream reached command execution before the client pool existed |
| `Database client not set. Call Model.setClient(client).`           | `Model._resolveClient()`                     | `Model.watch()` attempted before model client wiring            |
| `Mongo: Client not connected. Call Mongo.setClient(client) first.` | `Mongo` constructor                          | Factory collection route attempted before client wiring         |
| `Mongo: Client not connected.`                                     | `Mongo.db(name)`                             | Factory db route attempted before client wiring                 |
| `Transaction already in progress`                                  | `ClientSession.startTransaction()`           | Transaction misuse                                              |
| `Session has ended`                                                | `ClientSession.startTransaction()`           | Session lifecycle misuse                                        |
| `No transaction in progress`                                       | `commitTransaction()` / `abortTransaction()` | Transaction state misuse                                        |
| `new Error(response.errmsg)`                                       | cursor layer                                 | Server returned `ok: 0` for aggregate/getMore                   |

Most errors that `ChangeStream` users see come from acquisition, cursor, client, or session layers rather than from custom error logic inside `change_stream.js`.     

---

# **13. Observability Index**

| Signal                   | Where to observe it                        | Notes                                             |
| ------------------------ | ------------------------------------------ | ------------------------------------------------- |
| Change documents         | `stream.on('change')` or iterator loop     | Raw decoded change documents                      |
| Runtime errors           | `stream.on('error')`                       | Event mode only; loop-time failures               |
| Stream shutdown          | `stream.on('close')`                       | Emitted by `close()`                              |
| Current checkpoint       | `stream.resumeToken`                       | In-memory only                                    |
| Startup state            | `stream.cursor === null`                   | `null` means lazy initialization has not happened |
| Stream close flag        | `stream.isClosed`                          | Set only by `close()`                             |
| Client-level pool events | `client.on('error')`, `client.on('close')` | `MongoClient` forwards pool events                |

RawMongo defines a singleton `observer` EventEmitter, but `change_stream.js` does not import it or emit through it. Stream observability is local to the stream’s own events and adjacent client/pool events.   

---

# **14. Performance Index**

| Topic            | Source-proven behavior                                      | Practical rule                                         |
| ---------------- | ----------------------------------------------------------- | ------------------------------------------------------ |
| Constructor cost | Stores fields only                                          | Cheap to create                                        |
| Startup cost     | First consumption initializes cursor                        | Force startup with `hasNext()` when diagnostics matter |
| Batch size       | Cursor defaults aggregate/getMore to `1000`                 | Tune `batchSize` for memory vs round trips             |
| Lazy BSON decode | Cursor paths pass `lazyDocuments: true`                     | Decode cost is paid when documents are consumed        |
| Batch memory     | Cursor clears consumed batch array                          | Prefer incremental reads                               |
| Event mode       | Emits after each `next()`; does not await listener promises | Use for lightweight handlers                           |
| Iterator mode    | Consumer-paced loop                                         | Prefer for backpressure and slow handlers              |

The cursor layer owns batch state, lazy document handling, `getMore`, and cursor cleanup; `ChangeStream` itself adds only stream orchestration and resume-token mutation.   

---

# **15. Security Index**

| Risk                  | Module behavior                           | Required caller action                                      |
| --------------------- | ----------------------------------------- | ----------------------------------------------------------- |
| Payload leakage       | Returns/emits raw change documents        | Log minimal fields only                                     |
| Resume-token exposure | Stores token in memory                    | Persist securely and avoid casual logs                      |
| Pipeline injection    | Forwards user pipeline without validation | Build pipelines from trusted code                           |
| Over-broad scope      | Cluster watch sets `allChangesForCluster` | Prefer collection/db scope unless cluster scope is required |
| Credential exposure   | `ChangeStream` does not handle URLs       | Use redacted provider settings when available               |
| Session confusion     | Session lifecycle is external             | Close stream separately from ending session                 |

`ChangeStream` is not a redaction layer, sanitizer, policy engine, or checkpoint store. It is a raw stream wrapper over server-supplied change documents.   

---

# **16. Anti-Pattern Index**

| Anti-pattern                               | Why it is wrong                                              | Safer pattern                                |
| ------------------------------------------ | ------------------------------------------------------------ | -------------------------------------------- |
| Importing `ChangeStream` from package root | Not root-exported in this snapshot                           | Use `.watch(...)` or direct file import      |
| Mixing event mode and iterator mode        | Both drain the same `this.cursor`                            | Use one consumption mode per stream          |
| Treating `startAfter` as distinct          | It is folded into `resumeToken` and emitted as `resumeAfter` | Use `resumeAfter` explicitly                 |
| Mutating options after construction        | Stored by reference; startup is lazy                         | Freeze or treat options as immutable         |
| Ending session instead of closing stream   | Session and stream lifecycles are separate                   | `await stream.close(); session.endSession()` |
| Expecting observer integration             | `observer` is unused here                                    | Subscribe to stream events                   |
| Closing client only                        | Stream `isClosed` remains false                              | Close stream before client/manager           |

Each anti-pattern maps directly to a source-visible behavior in `change_stream.js` or an adjacent acquisition/lifecycle layer.    

---

# **17. Recipe Index**

| Recipe                  | Best entry point                          | Key API                                    |
| ----------------------- | ----------------------------------------- | ------------------------------------------ |
| Watch one collection    | `collection.watch(...)`                   | `for await...of`, `resumeToken`, `close()` |
| Watch one database      | `db.watch(...)`                           | db-scoped `_initCursor()` path             |
| Watch whole cluster     | `client.watch(...)`                       | `allChangesForCluster` path                |
| ORM-centered watch      | `Model.watch(...)`                        | `_collection().watch(...)`                 |
| Factory watch           | `Mongo.collection(name).watch(...)`       | raw `Collection` return                    |
| Provider-managed worker | `manager.db().collection(...).watch(...)` | `manager.ready()`, `manager.close()`       |
| Session-aware stream    | `collection.watch([], { session })`       | session forwarding                         |
| Durable resume          | `resumeAfter: savedToken`                 | external checkpoint store                  |
| Evented listener        | `stream.on('change')`                     | auto-start hook                            |
| Pull-mode worker        | `for await (const change of stream)`      | consumer-paced backpressure                |

These recipes all resolve to the same `ChangeStream` class. Acquisition changes the parent and scope; it does not create a different stream abstraction.       

---

# **18. Testing Index**

| Test                         | Layer       | What to verify                                      |   |            |   |       |
| ---------------------------- | ----------- | --------------------------------------------------- | - | ---------- | - | ----- |
| Lazy constructor             | Unit        | `cursor === null`, no aggregate call                |   |            |   |       |
| Resume seed                  | Unit        | `resumeAfter                                        |   | startAfter |   | null` |
| Pipeline injection           | Unit        | `$changeStream` prepended                           |   |            |   |       |
| Collection branch            | Unit        | calls `parent.aggregate(...)`                       |   |            |   |       |
| Event auto-start             | Unit        | first `change` listener starts stream               |   |            |   |       |
| Runtime error emission       | Unit        | `_streamEvents()` emits `error` while open          |   |            |   |       |
| Explicit close               | Unit        | sets `isClosed`, calls cursor close, emits `close`  |   |            |   |       |
| Exhaustion vs closure        | Unit        | exhaustion does not set stream `isClosed`           |   |            |   |       |
| Connected client requirement | Integration | unconnected client errors at command execution      |   |            |   |       |
| Session injection            | Integration | `executeCommand()` adds `lsid` / transaction fields |   |            |   |       |
| Package root export          | Integration | root omits `ChangeStream`                           |   |            |   |       |
| Provider acquisition         | Integration | manager returns normal driver handles               |   |            |   |       |

The best test strategy is layered: unit-test stream orchestration with fake parents and fake cursors, then integration-test cursor command construction, client connection requirements, session injection, and provider wiring separately.      

---

# **19. File Cross-Reference Index**

| File                      | Relationship to `ChangeStream`                                 |
| ------------------------- | -------------------------------------------------------------- |
| `driver/change_stream.js` | Defines `ChangeStream`                                         |
| `driver/collection.js`    | Collection watch entry point and aggregation path              |
| `driver/db.js`            | Database watch entry point and db-level aggregation pattern    |
| `driver/mongo_client.js`  | Cluster watch entry point, connection, session injection       |
| `driver/cursor.js`        | Aggregation cursor, batches, lazy decode, getMore, killCursors |
| `driver/session.js`       | Session and transaction state                                  |
| `core/pool.js`            | Connection pool and socket lifecycle                           |
| `core/protocol.js`        | OP_MSG encode/decode and lazy batch materialization            |
| `core/auth.js`            | SCRAM-SHA-256 auth during connection handshake                 |
| `orm/model.js`            | `Model.watch()` delegation                                     |
| `orm/mongo.js`            | Factory returning raw `Collection` / `Db`                      |
| `MongoServiceProvider.js` | Manager-based acquisition and redacted settings                |
| `utils/observer.js`       | Exists but unused by `ChangeStream`                            |
| `index.js`                | Package root export list; omits `ChangeStream`                 |

This is the practical source map for debugging and maintenance. Start with `change_stream.js`, then move downward into cursor/client/pool/protocol when execution fails, or upward into model/factory/provider code when acquisition fails.              

---

# **20. One-Screen Operational Summary**

```js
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

This template follows the actual implementation: connect first, acquire the stream through a collection, consume through one mode, persist `resumeToken` externally, and close the stream before the client.   

---

# **21. Final Lookup Rules**

| Need                            | Look here first                          |
| ------------------------------- | ---------------------------------------- |
| Stream object behavior          | `change_stream.js`                       |
| Collection watch bugs           | `collection.js`, then `cursor.js`        |
| Database watch command shape    | `change_stream.js`, `db.js`, `cursor.js` |
| Cluster watch privileges        | `mongo_client.js`, `change_stream.js`    |
| Resume-token behavior           | `change_stream.js`                       |
| Batch size and lazy BSON decode | `cursor.js`, `protocol.js`               |
| Connection failures             | `mongo_client.js`, `pool.js`             |
| Authentication failures         | `pool.js`, `auth.js`                     |
| Session / transaction behavior  | `session.js`, `mongo_client.js`          |
| ORM watch failures              | `model.js`                               |
| Factory watch failures          | `mongo.js`                               |
| Provider-managed lifecycle      | `MongoServiceProvider.js`                |
| Missing root export             | `index.js`                               |
| Missing global observer events  | `observer.js`, `change_stream.js`        |

---

# **22. Summary**

This master index captures the full source-derived contract of `ChangeStream`: a lazy, cursor-backed, event-capable, async-iterable stream wrapper with in-memory resume-token tracking and explicit closure. Its public use is intentionally small, while its runtime crosses clearly defined adjacent layers: collection/db/client acquisition, aggregation cursor execution, session-aware command injection, connection pooling, protocol decoding, and optional ORM/factory/provider access. The safest way to use it remains simple: choose the narrowest watch scope, consume through one mode, persist checkpoints externally, and close the stream explicitly.   

Reply: “Begin Chapter 21” to continue.
