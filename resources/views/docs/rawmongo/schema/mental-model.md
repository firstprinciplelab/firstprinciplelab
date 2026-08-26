---
title: Mental Model, Lifecycle, and State
description: CHAPTER 3 — Mental Model, Lifecycle, and State
section: rawmongo-schema
docPath: rawmongo/schema
category: Mental Model, Lifecycle, and State
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter explains how `Schema` actually runs: where it sits in the RawMongo stack, what state exists during a call, when database I/O begins, how errors move through the module, and which parts are true public API versus internal machinery.

### **1. Position in the RawMongo Stack**

`schema.js` is a **tooling / migration facade**, not a database primitive and not a document-schema system. It sits above RawMongo’s collection layer and below migration classes or deploy-time scripts.

| Layer            | Component                                    | Role in the flow                                                    | Owned state                             |
| ---------------- | -------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------- |
| Caller           | Migration class, setup script, or admin task | Calls `Schema.create()`, `Schema.table()`, or `Schema.drop()`       | Application-owned                       |
| Facade           | `Schema`                                     | Public entry point; constructs a `Blueprint` or delegates `drop()`  | No per-call persistent state            |
| Internal builder | `Blueprint`                                  | Records queued index definitions, then replays them                 | Per-call `collectionName` and `indexes` |
| ORM bridge       | `Mongo`                                      | Resolves the target collection handle from shared client / DB state | Shared global `_client` and `_dbName`   |
| Driver layer     | `Collection`, `Db`                           | Executes `createIndex()` / `drop()` commands                        | Driver-owned                            |
| Observability    | `console.log`, `console.warn`                | Emits success and failure messages during index creation            | Process-global console                  |

#### **Public API**

| Export                                    | Type                | Purpose                                                        | Stable?  |
| ----------------------------------------- | ------------------- | -------------------------------------------------------------- | -------- |
| `Schema.create(collectionName, callback)` | Static async method | Queue index declarations, then apply them                      | ✅ Public |
| `Schema.table(collectionName, callback)`  | Static async method | Same runtime flow as `create()`, used for existing collections | ✅ Public |
| `Schema.drop(collectionName)`             | Static async method | Drop a collection, ignoring missing-namespace errors           | ✅ Public |

#### **Important internal machinery**

| Symbol               | Kind            | Purpose                                                         | Stable?     |
| -------------------- | --------------- | --------------------------------------------------------------- | ----------- |
| `Blueprint`          | Internal class  | Per-call queue of index definitions                             | ⚠️ Internal |
| `Blueprint.index()`  | Internal method | Append a normalized index spec                                  | ⚠️ Internal |
| `Blueprint.unique()` | Internal method | Shorthand for `index(..., { unique: true })`                    | ⚠️ Internal |
| `Blueprint.string()` | Internal helper | Returns a tiny helper for `.index()` / `.unique()` on one field | ⚠️ Internal |
| `Blueprint.build()`  | Internal method | Replays queued indexes sequentially                             | ⚠️ Internal |

#### **Not part of the stable API**

| Internal surface                 | What it really is                           | Why it should not be treated as public |
| -------------------------------- | ------------------------------------------- | -------------------------------------- |
| `new Blueprint(...)`             | Implementation detail                       | Not exported                           |
| Return value of `string(column)` | Plain object with two closures              | Helper shape is not guaranteed         |
| Console message format           | Direct `console.log` / `console.warn` calls | Not a structured logging contract      |

> **Note**
> `Schema` is a command-style facade. Its methods do work and resolve; they do not return rich result objects from lower layers.

---

### **2. The Core Mental Model**

The simplest correct mental model is:

#### **`Schema` is a one-shot recorder plus replayer**

During the callback, nothing in `Schema` talks to MongoDB. The callback only records definitions into a temporary `Blueprint`. Actual driver I/O begins later, inside `Blueprint.build()`.

```js picker
await Schema.table('users', (table) => {
  table.unique('email');
  table.index({ created_at: -1 });
  table.string('role').index();
});
```

In that example, the callback phase only queues three index definitions. The database work starts **after** the callback returns.

#### **Why this design exists**

This split keeps migration code concise:

1. declare what should exist
2. let `Schema` apply it

That gives migration files a declarative shape without introducing a full schema engine.

> **✅ Confirmed**
> `Schema.create()` and `Schema.table()` run the same algorithm: create a `Blueprint`, invoke the callback, then call `build()`.

> **⚠️ Needs verification**
> A comment in `Schema.create()` says indexing “auto-creates the collection.” The module itself does **not** call `createCollection()`. Actual collection materialization is delegated to lower layers and server behavior.

---

### **3. State Model**

`schema.js` has very little state, but the state it does have matters.

#### **3.1 State holders**

| Holder                                     | Scope                 | Initial value        | Mutated by                                                            | Lifetime                         |
| ------------------------------------------ | --------------------- | -------------------- | --------------------------------------------------------------------- | -------------------------------- |
| `Schema` class                             | Module-global         | Static methods only  | Not used for per-call state                                           | Entire process lifetime          |
| `Blueprint.collectionName`                 | Per invocation        | Constructor argument | Not mutated after construction                                        | Until method resolves or rejects |
| `Blueprint.indexes`                        | Per invocation        | `[]`                 | `index()`, `unique()`, `string(...).index()`, `string(...).unique()`  | Until method resolves or rejects |
| `string(column)` helper object             | Expression-local      | New object literal   | Not mutated by module                                                 | Usually one chained expression   |
| `Mongo._client` / `Mongo._dbName`          | Shared external state | Set elsewhere        | `Mongo.setClient()`, `Mongo.setDbName()`                              | Entire process lifetime          |
| `Model._client` / `Model._dbName` fallback | Shared external state | Set elsewhere        | `Model.setClient(...)`, direct assignment to `_dbName` in `connect()` | Entire process lifetime          |

#### **3.2 What is actually stored in `Blueprint.indexes`**

Each queued index is stored as:

```js picker
{ key, options }
```

where:

* `key` is either:

  * `{ [field]: 1 }` when `columns` was a string
  * the original object passed in when `columns` was already an object
* `options` is the original options object reference passed to `index()`, or a fresh `{ unique: true }` object created by `unique()`

#### **3.3 Ordering is preserved**

`Blueprint.indexes` is append-only. Definitions are replayed in the same order they were declared.

That means this:

```js picker
await Schema.table('users', (table) => {
  table.index('email');
  table.unique('username');
  table.index({ created_at: -1 });
});
```

will attempt index creation in exactly that order.

#### **3.4 Inputs are not cloned**

This is a subtle but important detail: object-form keys and explicit `options` are stored by reference, not deep-cloned.

```js picker
await Schema.table('users', (table) => {
  const key = { created_at: -1 };
  const options = { sparse: true };

  table.index(key, options);

  key.tenant_id = 1;
  options.unique = true;
});
```

By the time `build()` runs, the queued definition reflects the mutated objects.

> **Warning**
> Treat object-form keys and options as immutable once you pass them to `table.index(...)`.

#### **3.5 `string()` is a helper, not a field-definition system**

`string(column)` does not create a MongoDB field. It returns a tiny helper object that closes over the current `Blueprint`.

```js picker
const helper = table.string('role');
```

That helper exposes only:

* `helper.index()`
* `helper.unique()`

Both delegate back to the underlying `Blueprint`.

> **✅ Confirmed**
> Despite the comment saying “proxy,” `string()` returns a plain object literal, not a JavaScript `Proxy`.

Because `Blueprint.index()` returns `this`, control returns to the underlying `Blueprint` after calling the helper:

```js picker
await Schema.table('users', (table) => {
  table
    .string('role').index()
    .string('email').unique();
});
```

That works because:

1. `string('role')` returns the helper object
2. `.index()` calls `Blueprint.index('role')`
3. `Blueprint.index()` returns the `Blueprint`
4. `.string('email')` is then called on that `Blueprint`

---

### **4. Lifecycle of `create()` and `table()`**

`create()` and `table()` have the same runtime lifecycle.

#### **4.1 Phase table**

| Phase                     | What happens                                              | Database I/O?                           | Failure behavior                                  |
| ------------------------- | --------------------------------------------------------- | --------------------------------------- | ------------------------------------------------- |
| Entry                     | `Schema.create()` or `Schema.table()` is called           | No                                      | Caller errors only                                |
| Blueprint creation        | `new Blueprint(collectionName)`                           | No                                      | None inside module                                |
| Callback phase            | Callback receives the `Blueprint`                         | No, unless user code does unrelated I/O | Synchronous callback errors propagate immediately |
| Queue phase               | `indexes.push(...)` records each declaration              | No                                      | No built-in validation                            |
| Build start               | `await blueprint.build()`                                 | Possibly                                | May fail while resolving collection               |
| Empty-queue short-circuit | `build()` returns immediately when `indexes.length === 0` | No                                      | No error                                          |
| Execution loop            | Each queued index is applied sequentially                 | Yes                                     | Per-index failures are warned and ignored         |
| Completion                | Method resolves                                           | No further I/O                          | Resolves `undefined`                              |

#### **4.2 Detailed call flow**

```text picker
Schema.create(name, callback) / Schema.table(name, callback)
    |
    v
new Blueprint(name)
    |
    v
callback(blueprint)              // synchronous declaration phase
    |
    +--> blueprint.index(...)
    +--> blueprint.unique(...)
    +--> blueprint.string(...).index()
    +--> blueprint.string(...).unique()
    |
    v
await blueprint.build()
    |
    +--> if indexes.length === 0: return
    |
    +--> const col = Mongo.collection(name)
    |
    +--> for each queued index, in order:
            await col.createIndex(key, options)
            success -> console.log(...)
            failure -> console.warn(...), continue
    |
    v
resolve undefined
```

#### **4.3 Important lifecycle facts**

##### **No driver work happens during queueing**

`index()`, `unique()`, and `string(...).index()/unique()` only mutate `Blueprint.indexes`.

##### **`create()` does not explicitly create a collection**

If the callback is omitted, or if it queues nothing, `build()` returns immediately and no collection call happens from this module.

```js picker
await Schema.create('users');
await Schema.create('users', () => {});
```

Both are effectively no-ops inside `schema.js`.

##### **Callback exceptions abort the lifecycle**

`Schema` does not wrap the callback in `try/catch`.

```js picker
await Schema.table('users', (table) => {
  throw new Error('stop here');
});
```

In that case, `build()` is never reached.

##### **Async callbacks are outside the intended lifecycle**

The callback is invoked, but not awaited:

```js picker
if (callback) callback(blueprint);
await blueprint.build();
```

So this pattern is unsafe:

```js picker
await Schema.table('users', async (table) => {
  await Promise.resolve();
  table.unique('email');
});
```

The returned promise is ignored, and `build()` may run before the queued definition exists.

> **Warning**
> Keep `Schema` callbacks synchronous. Rejected promises from an `async` callback are not part of `Schema`’s awaited control flow.

##### **Per-index failures do not fail the whole build**

Inside the loop, each `createIndex(...)` call is individually wrapped in `try/catch`. A failed index logs a warning and the next queued index still runs.

That makes `build()` **best-effort**, not fail-fast.

#### **4.4 Return model**

All three public methods are command-oriented:

| Method               | Explicit return? | Practical result                |
| -------------------- | ---------------- | ------------------------------- |
| `Schema.create(...)` | No               | Resolves `undefined` or rejects |
| `Schema.table(...)`  | No               | Resolves `undefined` or rejects |
| `Schema.drop(...)`   | No               | Resolves `undefined` or rejects |

Lower-level return values from `createIndex()` and `drop()` are discarded.

---

### **5. Deep Call Chain: From `Schema` to Driver Command**

The module looks small because most real work happens below it.

#### **5.1 Index creation path**

```text picker
Schema.table(...) / Schema.create(...)
    |
    v
Blueprint.build()
    |
    v
Mongo.collection(collectionName)
    |
    v
Collection.createIndex(key, options)
    |
    v
Db.createIndex(collectionName, key, options)
    |
    v
Db.createIndexes(collectionName, [{ key, ...options }])
    |
    v
Db.command({
  createIndexes: collectionName,
  indexes: [spec]
})
```

#### **5.2 What this means in practice**

##### **The “batch” is client-side, not one multi-index command**

`Blueprint` collects multiple definitions first, but it does **not** send them as a single `createIndexes` command containing all specs. Instead, it loops and calls `createIndex(...)` once per queued item.

> **✅ Confirmed**
> Although the `Blueprint` comment mentions applying indexes “in batch,” the implementation performs sequential per-index execution.

##### **Index names are generated below `Schema`**

At the `Db` layer, if a spec has no `name`, a name is generated from the key shape, such as:

* `email_1`
* `created_at_-1`

`Schema` does not expose that generated name to the caller.

##### **Connection and database resolution happen outside `Schema`**

`Mongo.collection(name)` resolves the client and database using:

1. `options.client` or `Mongo._client` or `Model._client`
2. `options.dbName` or `Mongo._dbName` or `Model._dbName` or `"test"`

That means `Schema` depends on previously configured shared state rather than carrying connection context itself.

#### **5.3 Typical bootstrapping path**

The standard path is:

```text picker
new MongoClient(url)
    |
    v
await client.connect()
    |
    +--> Model.setClient(this)
    +--> Mongo.setClient(this)
    +--> Model._dbName = defaultDbFromUrl
    +--> Mongo.setDbName(defaultDbFromUrl)
    |
    v
Schema.table(...) / Schema.create(...) / Schema.drop(...)
```

This is why `Schema` can be used without accepting a `client` argument directly.

---

### **6. Lifecycle of `drop()`**

`drop()` is structurally different from `create()` and `table()`.

#### **6.1 Flow**

```text picker
Schema.drop(collectionName)
    |
    v
Mongo.collection(collectionName).drop()
    |
    +--> success -> resolve undefined
    |
    +--> error.message includes "ns not found"
    |        |
    |        +--> ignore and resolve undefined
    |
    +--> any other error
             |
             +--> rethrow
```

#### **6.2 Characteristics of `drop()`**

| Characteristic                | Behavior                                                |
| ----------------------------- | ------------------------------------------------------- |
| Uses `Blueprint`?             | No                                                      |
| Deferred execution?           | No                                                      |
| Logging on success?           | No                                                      |
| Missing collection tolerated? | Yes, but only when `e.message.includes('ns not found')` |
| Other errors tolerated?       | No                                                      |
| Return value surfaced?        | No                                                      |

`drop()` is therefore a direct command with one exception rule.

> **Warning**
> Missing-namespace detection is based on a message substring, not on a structured error code.

---

### **7. Integration Points and Ownership Boundaries**

`Schema` intentionally owns very little. That makes it easy to reason about, but it also means many operational concerns are somebody else’s responsibility.

#### **7.1 Integration map**

| Integration point       | How `Schema` uses it                                        | What `Schema` does **not** own                                           |
| ----------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------ |
| `Mongo`                 | Resolves a collection handle                                | Client lifecycle, DB selection policy                                    |
| `Model` fallback        | May indirectly supply `_client` / `_dbName` through `Mongo` | Model registration, schema defaults, validation                          |
| `Collection`            | Executes `createIndex()` and `drop()`                       | CRUD semantics, result shaping                                           |
| `Db`                    | Turns calls into commands                                   | Explicit collection creation, index listing, rename, raw command control |
| `MongoClient.connect()` | Usually wires global state automatically                    | Long-lived connection management after setup                             |
| `Migrator.run()`        | Common caller of migration `up()` methods                   | Rollback orchestration in this code snapshot                             |
| `console`               | Emits visibility during index creation                      | Structured logs, log sinks, redaction                                    |

#### **7.2 Resource ownership**

| Concern                              | Owned by `Schema`? | Actual behavior                               |
| ------------------------------------ | ------------------ | --------------------------------------------- |
| Connection pool                      | No                 | Managed by `MongoClient` / pool               |
| Session / transaction state          | No                 | Not accepted or propagated by `Schema`        |
| Database name per call               | No                 | Inherited from shared `Mongo` / `Model` state |
| Collection handle caching            | No                 | Delegated below `Schema`                      |
| Cleanup hooks                        | No                 | Temporary objects simply become unreachable   |
| Event emission                       | No                 | `Schema` is not an `EventEmitter`             |
| Explicit collection creation options | No                 | No `createCollection(...)` call in this file  |

`Schema` creates temporary objects, delegates work, and then gets out of the way.

---

### **8. Practical Rules for Reasoning About the Module**

| Rule                                                 | Why it is correct                                                 |
| ---------------------------------------------------- | ----------------------------------------------------------------- |
| Treat the callback as a declaration phase            | Only `Blueprint.indexes` is mutated there                         |
| Treat `build()` as the first execution phase         | That is where collection resolution and index I/O begin           |
| Assume `create()` and `table()` are semantic aliases | Their implementations are the same                                |
| Treat `drop()` as immediate, not deferred            | It goes straight to `Mongo.collection(...).drop()`                |
| Assume queued order is preserved                     | Definitions are stored with `push()` and replayed with `for...of` |
| Do not assume fail-fast index creation               | Per-index errors are warned and then ignored                      |
| Keep keys and options immutable after queueing       | They are stored by reference                                      |
| Do not expect driver result objects back             | Public methods discard lower-level return values                  |

---

### **9. Summary**

`schema.js` is a thin, stateless public facade wrapped around a short-lived internal queue. Its runtime model is simple and deterministic:

1. create a `Blueprint`
2. record index declarations in order
3. resolve a collection through shared `Mongo` state
4. replay queued index creations one by one
5. swallow only missing-namespace errors during `drop()`

That design keeps migration code compact, but it also explains the module’s limits: no explicit collection creation, no per-call connection context, no result objects, no event stream, and no fail-fast guarantee for index builds.


