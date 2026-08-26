# **RawMongo — driver/change_stream.js Documentation**

## **CHAPTER 5 — FAQ & Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter closes the module documentation with two things developers actually need in day-to-day work: direct answers to the most common `ChangeStream` questions, and a compact appendix you can use as a fast reference while coding or debugging. Every answer below is grounded in the `change_stream.js` implementation and the adjacent RawMongo modules it composes with. `ChangeStream` is a driver-layer, `EventEmitter`-based wrapper that supports both evented and async-iterator consumption, stores only a small amount of instance state, and defers real work to the underlying cursor path until first use.

---

# **2. FAQ**

### **Q1. Do I need to call `connect()` first?**

Yes, for real execution. Constructing or obtaining a `ChangeStream` is lazy and does not contact MongoDB immediately, but once the stream actually initializes its cursor, command execution still depends on a connected client. In RawMongo, `MongoClient.executeCommand(...)` throws `Client must be connected before running operations` when no pool has been created yet.

> **Note**
> This is why `new ChangeStream(...)` can succeed even when the first `next()`, `hasNext()`, async iteration, or auto-started event loop later fails.

---

### **Q2. Is `ChangeStream` exported from the RawMongo package root?**

Not in the provided snapshot. `src/rawmongo/index.js` exports `MongoClient`, `Db`, `Collection`, `Admin`, ORM utilities, BSON types, and `GridFSBucket`, but it does not re-export `ChangeStream`. In practice, you get a `ChangeStream` from `.watch(...)` entry points or by importing the file directly.

---

### **Q3. Does the constructor open a cursor immediately?**

No. The constructor only stores `parent`, `pipeline`, `options`, `cursor`, `isClosed`, and `resumeToken`, then attaches a `newListener` hook so the first `'change'` listener can auto-start the stream. Real cursor creation happens later in `_initCursor()`.

---

### **Q4. What starts the stream?**

Any of these can start it:

* `await stream.next()`
* `await stream.hasNext()`
* `for await (const change of stream)`
* attaching the first `'change'` listener

That last case works because the constructor listens for EventEmitter’s `newListener` event and calls `_initCursor().then(() => this._streamEvents())` when the event name is exactly `'change'` and no cursor exists yet.

---

### **Q5. What does this module default automatically?**

Two defaults are explicit in `change_stream.js`:

* `resumeToken` starts as `options.resumeAfter || options.startAfter || null`
* `$changeStream.fullDocument` defaults to `'default'`

No validation layer exists here, and most other options are simply forwarded downstream.

---

### **Q6. Does `startAfter` stay distinct from `resumeAfter`?**

No. In this implementation, both are collapsed into one instance field: `this.resumeToken`. During cursor initialization, that value is always written to `$changeStream.resumeAfter`. There is no separate wire-level `startAfter` path in this file.

> **Warning**
> If your application depends on a strict semantic difference between `startAfter` and `resumeAfter`, test against this implementation specifically rather than assuming parity with other MongoDB drivers.

---

### **Q7. Does `ChangeStream` clone my `pipeline` or `options`?**

No. The constructor stores both by reference on the instance. `_initCursor()` later builds a separate `finalPipeline` array that prepends the `$changeStream` stage, so the inserted first stage is not written back into `this.pipeline`, but the stored input references themselves are not cloned by the constructor.

A practical consequence follows from that: if you mutate the original `pipeline` or `options` object before the first lazy initialization, the stream will observe those changes when `_initCursor()` finally runs. That is an implementation consequence of reference storage plus deferred startup.

---

### **Q8. What watch scopes does this file support?**

Three scopes are supported, chosen by duck-typing the `parent` object:

* collection scope: `parent.collectionName && parent.db`
* database scope: `parent.databaseName && parent.client`
* cluster scope: `parent.connect`

Collection scope uses `parent.aggregate(...)`. Database scope constructs an `AggregationCursor` with namespace `${databaseName}.1` and forces `aggregate: 1`. Cluster scope sets `allChangesForCluster = true` and uses `admin.1` with `aggregate: 1`.

---

### **Q9. Is cluster-wide watch special?**

Yes. Cluster-wide watch is the `MongoClient.watch(...)` path. It constructs `new ChangeStream(this, pipeline, options)`, and the `ChangeStream` client-scope branch injects `allChangesForCluster = true` before building an `AggregationCursor` over `admin.1`. The adjacent `MongoClient.watch(...)` comment also states that this route requires admin privileges.

---

### **Q10. Does this module persist resume tokens for me?**

No. It tracks resume state only in memory. `next()` copies `change._id` into `this.resumeToken` when `_id` exists, but there is no storage layer, collection write, file checkpoint, or cache integration in `change_stream.js` itself.

---

### **Q11. Can I use `ChangeStream` through a model?**

Yes. `Model.watch(pipeline, options)` delegates directly to `this._collection().watch(pipeline, options)`, so the model path is just a higher-level route to the same collection-based change-stream behavior. `Model.native()` also gives you the raw collection as an escape hatch. That said, model watch still depends on the model layer having a client wired in; otherwise `_resolveClient()` throws `Database client not set. Call Model.setClient(client).`

---

### **Q12. Can I mix evented usage and async iteration on the same instance?**

You technically can call both kinds of APIs because they share the same public object, but the implementation does not coordinate them. Both paths consume the same `this.cursor`, and there is no guard against mixed consumption. In practice, that means reads can interleave in surprising ways. Use one consumption style per stream instance.

---

### **Q13. What does `close()` actually guarantee?**

`close()` sets `isClosed = true`, asks the underlying cursor to close if one exists, and emits `close`. It is explicit stream shutdown, but it is not chainable and it does not return a payload beyond `Promise<void>`.

---

### **Q14. What is returned by `next()`?**

`next()` returns the raw decoded change document from the underlying cursor path, or `null` when no change is available. `ChangeStream` does not wrap the document in a custom result envelope; its only document-level addition is updating `resumeToken` from `change._id`.

---

# **3. Reference Appendix**

## **3.1 Glossary**

The terms below are the ones that matter most for this module’s actual runtime behavior. They reflect the implementation, not generic MongoDB-driver vocabulary.

| Term             | Meaning in this module                                                                                                 |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `parent`         | The watched scope object supplied to the constructor; effectively a `MongoClient`, `Db`, or `Collection`-shaped object |
| `pipeline`       | The user-supplied aggregation stages stored on the instance                                                            |
| `options`        | The user-supplied options object stored on the instance and largely forwarded downstream                               |
| `cursor`         | The underlying aggregation cursor handle; `null` until lazy initialization                                             |
| `resume token`   | The in-memory token stored on `stream.resumeToken`, initially from options and later from each change document’s `_id` |
| event mode       | Consumption via `stream.on('change', handler)`                                                                         |
| iterator mode    | Consumption via `await stream.next()`, `await stream.hasNext()`, or `for await...of`                                   |
| `finalPipeline`  | The internal array created by `_initCursor()` that prepends the `$changeStream` stage to the stored pipeline           |
| collection scope | The branch where `parent.aggregate(finalPipeline, options)` is used                                                    |
| database scope   | The branch where an `AggregationCursor` is created for `${databaseName}.1` with `aggregate: 1`                         |
| cluster scope    | The branch where `allChangesForCluster = true` and `admin.1` are used                                                  |

---

## **3.2 Emitted Events**

These are the user-relevant emitted events from `ChangeStream`. The internal `newListener` hook is implementation machinery and is not the stable event contract you should build application behavior around.

| Event    | Payload             | When it fires                                            | Notes                                           |
| -------- | ------------------- | -------------------------------------------------------- | ----------------------------------------------- |
| `change` | raw change document | Each truthy document produced inside `_streamEvents()`   | Event mode only                                 |
| `error`  | `Error`             | `_streamEvents()` catches while the stream is still open | Not emitted after `isClosed` is already `true`  |
| `close`  | none                | `close()` is called                                      | Emitted even if no cursor had ever been created |

---

## **3.3 Lifecycle Hooks and Execution Phases**

`ChangeStream` has a short but important lifecycle. The table below is the practical sequence to keep in mind while debugging or reasoning about resource ownership.

| Phase               | What happens                                                                                          |
| ------------------- | ----------------------------------------------------------------------------------------------------- |
| Construction        | Inputs are stored, `cursor = null`, `isClosed = false`, `resumeToken` is seeded                       |
| Listener wiring     | A `newListener` hook is installed so the first `'change'` listener can auto-start the stream          |
| Lazy initialization | `_initCursor()` chooses scope, prepends `$changeStream`, and creates or obtains the underlying cursor |
| Consumption         | `next()`, `hasNext()`, async iteration, or `_streamEvents()` drain the same cursor                    |
| Resume tracking     | Each consumed change with `_id` updates `stream.resumeToken`                                          |
| Closure             | `close()` marks the stream closed, closes the cursor if present, and emits `close`                    |

---

## **3.4 Instance State Snapshot**

The implementation exposes a compact, readable state shape. This is useful for debugging because the key fields are all directly visible on the instance.

```js
{
  parent: /* MongoClient | Db | Collection */,
  pipeline: [/* user stages */],
  options: { /* user options */ },
  cursor: null,          // later: underlying cursor handle
  isClosed: false,       // later: true after close()
  resumeToken: null      // or options.resumeAfter / options.startAfter / latest change._id
}
```

> **Tip**
> When a stream “does nothing,” the first thing to inspect is whether `cursor` is still `null`. That immediately tells you lazy initialization never happened yet.

---

## **3.5 Public API vs Important Internal Machinery**

This split matters for production documentation. `ChangeStream` exposes a very small public API, but a few internal methods explain almost all observable behavior.

### **Public API**

| Surface                                       | Stability          | Purpose                                   |
| --------------------------------------------- | ------------------ | ----------------------------------------- |
| `new ChangeStream(parent, pipeline, options)` | Public file export | Create a lazy change-stream wrapper       |
| `next()`                                      | Public             | Pull the next change document             |
| `hasNext()`                                   | Public             | Check whether another change is available |
| `[Symbol.asyncIterator]()`                    | Public             | Support `for await...of`                  |
| `close()`                                     | Public             | Shut down the stream explicitly           |

### **Important internal machinery**

| Surface            | Why it matters                                                                 |
| ------------------ | ------------------------------------------------------------------------------ |
| `_initCursor()`    | Explains scope routing, lazy startup, default insertion, and option forwarding |
| `_streamEvents()`  | Explains event mode, error emission, and push-style consumption                |
| `newListener` hook | Explains why adding a `'change'` listener auto-starts the stream               |

### **Not part of the stable API**

| Detail                                                        | Why not treat it as stable?                                               |
| ------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Duck-typed parent detection                                   | It is implementation logic, not a formal type contract                    |
| Direct field inspection (`cursor`, `resumeToken`, `isClosed`) | Useful for debugging, but not documented as encapsulated API              |
| The exact `${databaseName}.1` / `admin.1` namespace trick     | Important runtime truth, but still internal cursor-construction machinery |

---

## **3.6 Command and Pipeline Shapes**

The actual command path depends on scope, but the first stage logic is consistent: `_initCursor()` creates a new `finalPipeline` array whose first element is `$changeStream`, with `fullDocument` defaulting to `'default'` and `resumeAfter` added when `resumeToken` exists.

### **Shared first stage**

```js
[
  {
    $changeStream: {
      fullDocument: options.fullDocument || 'default',
      // resumeAfter added only when resumeToken exists
    }
  },
  ...pipeline
]
```

### **Collection scope**

Collection scope delegates directly to the parent collection’s aggregation path:

```js
this.cursor = this.parent.aggregate(finalPipeline, this.options);
```

That is the simplest branch in the file.

### **Database scope**

Database scope dynamically imports `AggregationCursor` and constructs it over `${databaseName}.1` while forcing `aggregate: 1`:

```js
this.cursor = new AggregationCursor(
  this.parent.client,
  `${this.parent.databaseName}.1`,
  finalPipeline,
  {
    ...this.options,
    aggregate: 1
  }
);
```

The code comment mentions `const ns = \`${this.parent.databaseName}.$cmd``, but that local variable is not used by the executable path. The runtime truth is the `${databaseName}.1` constructor call shown above.

### **Cluster scope**

Cluster-wide watch modifies the first stage before creating the cursor:

```js
finalPipeline[0].$changeStream.allChangesForCluster = true;

this.cursor = new AggregationCursor(
  this.parent,
  'admin.1',
  finalPipeline,
  {
    ...this.options,
    aggregate: 1
  }
);
```

This is the exact cluster-watch behavior implemented by the file.

---

## **3.7 Option Object Shape**

`ChangeStream` itself reads only a few option keys directly. Most keys are forwarded. The table below reflects what the code actually proves, not a larger assumed compatibility surface.

| Option         | Type   |           Default | Used directly here? | Meaning in this module                                                                                      |
| -------------- | ------ | ----------------: | ------------------: | ----------------------------------------------------------------------------------------------------------- |
| `fullDocument` | any    |       `'default'` |                 Yes | Written into `$changeStream.fullDocument`                                                                   |
| `resumeAfter`  | any    |            `null` |                 Yes | Seeds `resumeToken`, then becomes `$changeStream.resumeAfter`                                               |
| `startAfter`   | any    |            `null` |                 Yes | Also seeds `resumeToken`; not preserved separately                                                          |
| `batchSize`    | number | none in this file |                  No | Forwarded to `AggregationCursor`, whose aggregate command defaults `cursor.batchSize` to `1000` when absent |
| `session`      | object | none in this file |                  No | Forwarded to lower layers                                                                                   |
| other keys     | any    |              none |                  No | Forwarded without validation                                                                                |

> **Warning**
> “Forwarded without validation” means typo detection is not a responsibility of this file.

---

## **3.8 Return Shapes**

`ChangeStream` is intentionally thin. Its return shapes are simple and mostly inherited from the underlying cursor path.

| API                        | Return shape                | Notes                                 |
| -------------------------- | --------------------------- | ------------------------------------- |
| `next()`                   | `Promise<document \| null>` | Raw decoded change document or `null` |
| `hasNext()`                | `Promise<boolean>`          | Boolean cursor availability           |
| `[Symbol.asyncIterator]()` | async iterator of documents | Yields the same raw change documents  |
| `close()`                  | `Promise<void>`             | Explicit shutdown, no payload         |

The module does not normalize change documents into a custom wrapper. Its document-level behavior is limited to copying `_id` into `resumeToken` when present.

---

## **3.9 Known Invariants and Exact Defaults**

These are the most reliable “always true unless the code changes” facts for this module in the provided snapshot.

| Invariant / default                      | Value                                                                   |   |                    |   |       |
| ---------------------------------------- | ----------------------------------------------------------------------- | - | ------------------ | - | ----- |
| `cursor` before first initialization     | `null`                                                                  |   |                    |   |       |
| `isClosed` after construction            | `false`                                                                 |   |                    |   |       |
| `resumeToken` seed                       | `options.resumeAfter                                                    |   | options.startAfter |   | null` |
| `$changeStream.fullDocument` default     | `'default'`                                                             |   |                    |   |       |
| auto-start event                         | First `'change'` listener only                                          |   |                    |   |       |
| cluster-scope extra flag                 | `allChangesForCluster = true`                                           |   |                    |   |       |
| db/client forced aggregate command field | `aggregate: 1`                                                          |   |                    |   |       |
| package-root export of `ChangeStream`    | Not present in this snapshot                                            |   |                    |   |       |
| `close()` emits `close`                  | Always, after setting `isClosed` and attempting cursor close if present |   |                    |   |       |

---

## **3.10 Integration Map**

`ChangeStream` is not a standalone world. The integration points that matter are the entry points that construct it and the adjacent layers that forward work into it or out of it.

| Adjacent module                   | Relationship                                                                                                     |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `MongoClient`                     | Cluster-wide `.watch(...)` returns `new ChangeStream(this, pipeline, options)`                                   |
| `Db`                              | Database-level `.watch(...)` returns `new ChangeStream(this, pipeline, options)`                                 |
| `Collection`                      | Collection scope is recognized by `ChangeStream` through `collectionName && db` and uses `parent.aggregate(...)` |
| `Model`                           | `Model.watch(...)` delegates to the model’s resolved raw collection                                              |
| `AggregationCursor`               | Used directly for database and cluster scopes                                                                    |
| `MongoClient.executeCommand(...)` | Eventually receives forwarded execution context such as `session`                                                |

---

## **3.11 Short Diagnostic Checklist**

When a stream behaves unexpectedly, these are the fastest implementation-grounded checks to make first.

1. Is the client actually connected?
2. Is `stream.cursor` still `null`?
3. Did you attach a `'change'` listener, or are you expecting event mode without one?
4. Did you accidentally mix iterator reads and event mode on one instance?
5. Are you assuming `startAfter` stays distinct from `resumeAfter`?
6. Are you expecting package-root export access that does not exist here?
7. Did you persist `resumeToken` yourself, or are you relying on in-memory state only?
8. Are you using cluster-wide watch without the necessary privileges?

---

# **4. Summary**

`ChangeStream` stays predictable because it stays small. It does not connect, persist checkpoints, validate option shapes, or invent its own document wrapper. It stores a handful of fields, lazily creates an underlying cursor, supports two consumption styles, updates `resumeToken` from `_id`, and closes explicitly when asked. That narrow scope is the module’s strength, and it is the reason the surrounding driver and model integration points remain easy to reason about.

Reply: “Begin Chapter 6” to continue.
