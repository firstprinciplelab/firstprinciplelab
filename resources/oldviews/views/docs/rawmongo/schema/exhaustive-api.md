---
title: Exhaustive API Reference
description: CHAPTER 4 — Exhaustive API Reference
section: rawmongo-schema
docPath: rawmongo/schema
category: Exhaustive API Reference
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents the complete public surface of `schema.js`, then explains the callback-local `Blueprint` machinery that makes the public API work. `Schema` exports only one public symbol, but its runtime behavior depends heavily on the internal object passed into `create()` and `table()` callbacks.

### **1. API Surface Overview**

#### **Top-level exports**

| Export   | Type                                | Purpose                                                       | Stable?  |
| -------- | ----------------------------------- | ------------------------------------------------------------- | -------- |
| `Schema` | Exported class (static-only facade) | Define indexes and drop collections in migration/tooling code | ✅ Public |

> **Note**
> `Schema` is effectively a **static-only utility class** in this file. It defines no instance state and no instance methods. Using `new Schema()` is unnecessary.

#### **Public class members**

| Member                                    | Kind                  | Purpose                                                                              | Returns         | Notes                                                          |
| ----------------------------------------- | --------------------- | ------------------------------------------------------------------------------------ | --------------- | -------------------------------------------------------------- |
| `Schema.create(collectionName, callback)` | `static async` method | Queue index declarations and apply them for a “create” workflow                      | `Promise<void>` | Does **not** explicitly call `createCollection()`              |
| `Schema.table(collectionName, callback)`  | `static async` method | Queue index declarations and apply them for an “update existing collection” workflow | `Promise<void>` | Runtime behavior is the same as `create()`                     |
| `Schema.drop(collectionName)`             | `static async` method | Drop a collection, ignoring missing-namespace errors                                 | `Promise<void>` | Suppresses only errors whose message contains `"ns not found"` |

#### **Events**

| Event | Payload | When it fires | Notes                                                 |
| ----- | ------- | ------------- | ----------------------------------------------------- |
| None  | —       | —             | `Schema` is not an `EventEmitter` and emits no events |

---

### **2. Public API**

#### **`Schema.create(collectionName, callback)`**

##### **Signature**

```js picker
static async create(collectionName, callback)
```

##### **Purpose**

Use `Schema.create()` when migration code is provisioning a collection’s structure for the first time and needs to declare one or more indexes through the callback-local builder object.

Despite the method name, this function does **not** explicitly create a collection via `Db.createCollection()` or a raw `create` command. Its real work is:

1. create a `Blueprint`
2. invoke the callback
3. run `blueprint.build()`

If no indexes are queued, the method becomes a no-op.

##### **Parameters**

| Parameter        | Type       | Required? | Default | Meaning                              | Notes                                                                            |
| ---------------- | ---------- | --------- | ------- | ------------------------------------ | -------------------------------------------------------------------------------- |
| `collectionName` | `string`   | Yes       | —       | Target collection name               | Passed to the internal `Blueprint`, then to `Mongo.collection(...)` during build |
| `callback`       | `function` | No        | —       | Receives the internal builder object | If provided, it must be callable; returned values are ignored                    |

##### **Return value**

`Promise<void>`

The promise resolves when `blueprint.build()` completes. It does **not** return:

* the created collection
* created index names
* raw `createIndex()` results
* a summary of successes/failures

##### **Side effects**

`Schema.create()` may:

* invoke your callback **synchronously**
* create a temporary internal `Blueprint`
* call `Mongo.collection(collectionName)` during build
* call `createIndex(...)` once per queued definition
* write success messages to `console.log(...)`
* write per-index failure messages to `console.warn(...)`

##### **State changes**

Inside the module, the only temporary state is the short-lived `Blueprint` instance and its in-memory `indexes` array.

Outside the module, successful execution may change database state by creating indexes and, depending on lower-layer behavior, materializing the target collection.

> **Warning**
> The file itself does **not** prove explicit collection creation. There is no `createCollection()` call here.

##### **Error behavior**

`Schema.create()` can reject or behave non-obviously in these ways:

| Situation                                                | Behavior                                                                                              |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `callback` throws synchronously                          | The method rejects immediately                                                                        |
| `callback` is truthy but not callable                    | JavaScript throws a `TypeError` when `callback(blueprint)` is attempted                               |
| No client is configured and at least one index is queued | `Mongo.collection(...)` can throw: `Mongo: Client not connected. Call Mongo.setClient(client) first.` |
| A specific `createIndex(...)` call fails                 | The error is caught, a warning is logged, and the loop continues                                      |
| No indexes are queued                                    | `build()` returns immediately and the method resolves successfully                                    |
| `callback` is `async`                                    | Its returned promise is ignored; `build()` is **not** delayed for it                                  |

> **Warning**
> `create()` is **best-effort** for index creation, not fail-fast. One failed index does not abort later queued indexes.

##### **Cleanup / resource lifecycle**

`Schema.create()` does not retain handles, listeners, or cached objects after completion. The caller still owns the lifecycle of the connected `MongoClient`.

##### **Runtime environment**

`Schema.create()` is intended for RawMongo server/runtime code with a connected client already wired into `Mongo` or `Model`. The method itself has no browser-only APIs, but it is only useful when backed by a live RawMongo database client.

##### **Example 1 — create a collection-shaped structure with a unique index**

```js picker
import { MongoClient, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  await Schema.create('users', (table) => {
    table.unique('email');
    table.index({ created_at: -1 });
  });
} finally {
  await client.close();
}
```

##### **Example 2 — create a TTL index**

```js picker
import { MongoClient, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  await Schema.create('sessions', (table) => {
    table.index('expires_at', { expireAfterSeconds: 0 });
  });
} finally {
  await client.close();
}
```

---

#### **`Schema.table(collectionName, callback)`**

##### **Signature**

```js picker
static async table(collectionName, callback)
```

##### **Purpose**

Use `Schema.table()` when the collection already exists conceptually and you want to add or adjust structure by declaring indexes in the callback.

At runtime, `table()` and `create()` are effectively the same method shape:

1. create a `Blueprint`
2. invoke the callback
3. call `await blueprint.build()`

The difference is **semantic intent**, not execution behavior.

##### **Parameters**

| Parameter        | Type       | Required? | Default | Meaning                              | Notes                                                              |
| ---------------- | ---------- | --------- | ------- | ------------------------------------ | ------------------------------------------------------------------ |
| `collectionName` | `string`   | Yes       | —       | Target collection name               | Used when resolving the collection through `Mongo.collection(...)` |
| `callback`       | `function` | No        | —       | Receives the internal builder object | Should be synchronous                                              |

##### **Return value**

`Promise<void>`

The method resolves after queued index definitions have been processed sequentially. It does not return index metadata or raw driver results.

##### **Side effects**

`Schema.table()` may:

* run your callback immediately and synchronously
* create indexes one at a time in declaration order
* log successful index creation attempts to `console.log(...)`
* warn on individual index failures without failing the whole method

##### **State changes**

No `Schema` class state is mutated. The only persistent effects are external database changes caused by successful index creation.

##### **Error behavior**

The error model is the same as `Schema.create()`:

| Situation                          | Behavior                              |
| ---------------------------------- | ------------------------------------- |
| Callback throws                    | Method rejects                        |
| Client is not configured           | Collection resolution can throw       |
| An individual index creation fails | Warning is logged; loop continues     |
| Callback is `async`                | Returned promise is ignored           |
| Callback queues nothing            | Method resolves without database work |

> **Note**
> Because `table()` and `create()` share the same implementation shape, choose between them based on readability of the migration step, not on runtime behavior.

##### **Cleanup / resource lifecycle**

Like `create()`, `table()` allocates only temporary in-memory objects and keeps no long-lived resources.

##### **Runtime environment**

Same as `create()`: server-side RawMongo code with a previously configured client and database context.

##### **Example 1 — add a named compound index**

```js picker
import { MongoClient, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  await Schema.table('orders', (table) => {
    table.index(
      { tenant_id: 1, created_at: -1 },
      { name: 'tenant_created_at_desc' }
    );
  });
} finally {
  await client.close();
}
```

##### **Example 2 — use the shorthand helper for one-field indexes**

```js picker
import { MongoClient, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  await Schema.table('users', (table) => {
    table
      .string('role').index()
      .string('username').unique();
  });
} finally {
  await client.close();
}
```

> **Warning**
> Keep the callback synchronous. This is unsafe:
>
> ```js picker
> await Schema.table('users', async (table) => {
>   await Promise.resolve();
>   table.unique('email');
> });
> ```
>
> The returned promise is ignored, so `build()` may run before `table.unique('email')` executes.

---

#### **`Schema.drop(collectionName)`**

##### **Signature**

```js picker
static async drop(collectionName)
```

##### **Purpose**

Drop a collection by name in migration rollback or cleanup code.

This method directly delegates to:

```js picker
await Mongo.collection(collectionName).drop();
```

with one special-case rule: missing-namespace errors are ignored when the error message contains `"ns not found"`.

##### **Parameters**

| Parameter        | Type     | Required? | Default | Meaning            | Notes                                      |
| ---------------- | -------- | --------- | ------- | ------------------ | ------------------------------------------ |
| `collectionName` | `string` | Yes       | —       | Collection to drop | Passed directly to `Mongo.collection(...)` |

##### **Return value**

`Promise<void>`

The promise resolves when the drop succeeds or when a missing-namespace error is intentionally ignored.

##### **Side effects**

Successful execution removes the collection from the database. Unlike `create()` and `table()`, this method does not log success or failure messages.

##### **State changes**

No module-local state is changed. External database state may change by dropping the target collection.

##### **Error behavior**

| Situation                                                                        | Behavior                                   |
| -------------------------------------------------------------------------------- | ------------------------------------------ |
| Collection does not exist and the thrown error message contains `"ns not found"` | Error is swallowed and the method resolves |
| Collection resolution fails because no client is configured                      | Method rejects with lower-layer error      |
| Any other drop error occurs                                                      | Error is rethrown                          |

> **Warning**
> Missing-namespace tolerance is based on `e.message.includes('ns not found')`, not on a structured error code.

##### **Cleanup / resource lifecycle**

No cleanup API is needed. `drop()` uses a short-lived collection handle and then resolves or rejects.

##### **Runtime environment**

Same RawMongo runtime assumptions as the other methods: a connected client must already be available through `Mongo` or `Model`.

##### **Example 1 — rollback a migration safely**

```js picker
import { MongoClient, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  await Schema.drop('sessions');
} finally {
  await client.close();
}
```

##### **Example 2 — clean up temporary collections**

```js picker
import { MongoClient, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  for (const name of ['tmp_users', 'tmp_orders', 'tmp_events']) {
    await Schema.drop(name);
  }
} finally {
  await client.close();
}
```

---

### **3. Important Internal Machinery**

`Schema` exports only one public class, but normal usage depends on the callback-local object created by `new Blueprint(collectionName)`. That class is internal, not exported, and should not be imported as a public dependency. Still, its behavior is essential because it defines what you can do inside `Schema.create()` and `Schema.table()` callbacks.

#### **Internal callback surface**

| Member                          | Kind           | Purpose                                                      | Returns         | Notes                                            |
| ------------------------------- | -------------- | ------------------------------------------------------------ | --------------- | ------------------------------------------------ |
| `new Blueprint(collectionName)` | Constructor    | Stores the target collection name and initializes `indexes`  | `Blueprint`     | Internal only                                    |
| `index(columns, options = {})`  | Method         | Queue a normalized index definition                          | `this`          | Chainable                                        |
| `unique(columns)`               | Method         | Queue a unique index definition                              | `this`          | Shorthand for `index(columns, { unique: true })` |
| `string(column)`                | Method         | Return a helper for one-field `.index()` or `.unique()`      | Helper object   | Not a real field-definition API                  |
| `build()`                       | `async` method | Resolve the collection and apply queued indexes sequentially | `Promise<void>` | Logs success, warns failures, continues          |

---

#### **`Blueprint.index(columns, options = {})`**

##### **Signature**

```js picker
index(columns, options = {})
```

##### **Behavior**

This method appends a queued definition to `this.indexes`:

```js picker
{ key, options }
```

It normalizes the `columns` argument like this:

* string input such as `"email"` becomes `{ email: 1 }`
* non-string input is used as-is

##### **Parameters**

| Parameter | Type                                | Required? | Default | Meaning                                     | Notes                                    |
| --------- | ----------------------------------- | --------- | ------- | ------------------------------------------- | ---------------------------------------- |
| `columns` | usually `string` or object key spec | Yes       | —       | Index key definition                        | No explicit validation is performed here |
| `options` | object                              | No        | `{}`    | Index-spec fields to associate with the key | Stored for later use by `build()`        |

##### **Return value**

Returns `this`, which makes the method chainable.

##### **Operational detail that matters**

The current call chain is:

```text
Blueprint.index(...)
  -> Collection.createIndex(key, options)
  -> Db.createIndex(collectionName, key, options)
  -> Db.createIndexes(collectionName, [{ key, ...options }])
```

That means `options` behave as **index specification fields**, not as a separate command-options channel from `Schema`.

Confirmed examples from the codebase and dependency chain include:

| Option field         | Type      | Default                                  | Meaning                                      | Notes                                                          |
| -------------------- | --------- | ---------------------------------------- | -------------------------------------------- | -------------------------------------------------------------- |
| `unique`             | `boolean` | absent                                   | Make the index unique                        | Added automatically by `unique()`                              |
| `name`               | `string`  | auto-generated below `Schema` if missing | Explicit index name                          | `Db.createIndexes()` generates a name from the key when absent |
| `expireAfterSeconds` | `number`  | absent                                   | TTL index setting                            | Forwarded unchanged                                            |
| Any other property   | any       | absent                                   | Forwarded as part of the index specification | No whitelist or validation in `schema.js`                      |

> **Warning**
> Because `Schema` uses `createIndex(...)`, this surface is best for **index spec fields**. It does not expose a dedicated per-call command-options object.

##### **Example**

```js picker
await Schema.table('users', (table) => {
  table.index(
    { tenant_id: 1, email: 1 },
    { name: 'tenant_email_idx', unique: true }
  );
});
```

---

#### **`Blueprint.unique(columns)`**

##### **Signature**

```js picker
unique(columns)
```

##### **Behavior**

This is a thin convenience wrapper:

```js picker
return this.index(columns, { unique: true });
```

It is equivalent to calling `index(columns, { unique: true })`.

##### **Parameters**

| Parameter | Type                                | Required? | Meaning                     | Notes                                 |
| --------- | ----------------------------------- | --------- | --------------------------- | ------------------------------------- |
| `columns` | usually `string` or object key spec | Yes       | Unique index key definition | Same normalization rules as `index()` |

##### **Return value**

Returns `this`, so it remains chainable.

##### **Example**

```js picker
await Schema.table('users', (table) => {
  table.unique('email').unique({ tenant_id: 1, username: 1 });
});
```

---

#### **`Blueprint.string(column)`**

##### **Signature**

```js picker
string(column)
```

##### **Behavior**

This method does **not** create a field or collection column. It returns a tiny helper object:

* `index: () => this.index(column)`
* `unique: () => this.unique(column)`

This helper exists only for shorthand callback syntax.

##### **Parameters**

| Parameter | Type     | Required? | Meaning                                        | Notes                      |
| --------- | -------- | --------- | ---------------------------------------------- | -------------------------- |
| `column`  | `string` | Yes       | Field name to use for a one-field index helper | No validation in this file |

##### **Return value**

A plain object with two methods:

| Helper member | Kind     | Returns     | Meaning                                    |
| ------------- | -------- | ----------- | ------------------------------------------ |
| `.index()`    | Function | `Blueprint` | Queue a standard one-field ascending index |
| `.unique()`   | Function | `Blueprint` | Queue a one-field unique index             |

> **Note**
> Despite the comment saying “proxy,” this is a plain object literal, not a JavaScript `Proxy`.

##### **Example**

```js picker
await Schema.table('users', (table) => {
  table
    .string('role').index()
    .string('email').unique();
});
```

---

#### **`Blueprint.build()`**

##### **Signature**

```js picker
async build()
```

##### **Behavior**

`build()` is where actual database work begins.

Algorithm:

1. if `this.indexes.length === 0`, return immediately
2. resolve the collection with `Mongo.collection(this.collectionName)`
3. loop over queued definitions in order
4. for each definition, call `await col.createIndex(idx.key, idx.options)`
5. log success or warn on failure
6. continue until all queued definitions have been processed

##### **Return value**

`Promise<void>`

##### **Console side effects**

Success path:

```text
  └─ Indexed <collectionName>: <JSON stringified key>
```

Failure path:

```text
  ⚠️ Failed index on <collectionName>: <error message>
```

##### **Important behavior**

| Behavior                                 | Meaning                                           |
| ---------------------------------------- | ------------------------------------------------- |
| Empty queue short-circuits               | No collection lookup or index I/O occurs          |
| Execution order is preserved             | Indexes are attempted in declaration order        |
| Errors are per-index                     | A failed index does not stop later queued indexes |
| Collection lookup happens once per build | After the empty-queue check                       |

> **Warning**
> The internal comment says indexes are applied “in batch,” but the implementation is a sequential `for...of` loop, not a single multi-index command.

---

### **4. Not Part of the Stable API**

The following behaviors are real and useful to understand, but should not be treated as stable public API contracts:

#### **`Blueprint` as an importable class**

`Blueprint` is not exported. The callback receives it indirectly, but external code should not rely on importing or constructing it.

#### **The exact shape of the `string()` helper**

The helper currently returns a plain object with `index()` and `unique()` closures. That shape is an implementation detail.

#### **Console message formatting**

The success and warning messages are visible behavior, but they are not a structured logging API.

#### **Comment-level wording that exceeds executable guarantees**

Two examples:

* `Schema.create()` is described as “Create a collection,” but the file does not explicitly call `createCollection()`
* `Blueprint` says it applies definitions “in batch,” but it actually loops sequentially

Executable code is the source of truth.

---

### **5. Summary**

`schema.js` exports one public surface—`Schema`—but that surface is best understood as a thin static facade over an internal builder. The public methods are small and predictable:

* `create()` and `table()` allocate a `Blueprint`, invoke a synchronous callback, and best-effort apply queued indexes
* `drop()` delegates directly to collection drop logic and suppresses only missing-namespace errors

For practical use, the most important API facts are these: `Schema` is static-only, callbacks should be synchronous, index failures are warned rather than thrown from the build loop, `create()` does not explicitly create collections, and the callback’s `index`/`unique`/`string(...).index()` helpers are operationally important even though their class is internal.


