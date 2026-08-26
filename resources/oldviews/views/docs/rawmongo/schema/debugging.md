---
title: Debugging
description: CHAPTER 8 — Debugging, Diagnostics, and Troubleshooting Matrix
section: rawmongo-schema
docPath: rawmongo/schema
category: Debugging
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`schema.js` is small, but its failure surface spans several layers: the `Schema` facade, the internal `Blueprint`, `Mongo` client/DB resolution, the raw `Collection` and `Db` index commands, and finally the connection pool and wire protocol. This chapter shows how to debug that full path without guessing, starting from the signals `Schema` already exposes and then moving down to lower layers only when needed.

### **1. What You Can Observe Directly**

`Schema` does not emit structured events, does not return rich result objects, and does not expose a debug API. Its built-in observability is limited but clear.

#### **Built-in visibility**

| Surface                                           | What you get                               | Notes                                                                               |
| ------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------- |
| `console.log(...)` in `Blueprint.build()`         | Success line for each index that completed | Format: `└─ Indexed <collection>: <JSON key>`                                       |
| `console.warn(...)` in `Blueprint.build()`        | Warning line for each index that failed    | Format: `⚠️ Failed index on <collection>: <message>`                                |
| `Schema.create()` / `Schema.table()` return value | `Promise<void>` only                       | No summary object                                                                   |
| `Schema.drop()` return value                      | `Promise<void>` only                       | Missing namespace may be swallowed                                                  |
| `MongoClient` events                              | `error`, `close`                           | Forwarded from the connection pool                                                  |
| Global `observer` module                          | Nothing for `Schema`                       | The standalone `observer` exists, but this code path does not wire `Schema` into it |

> **Note**
> `Schema` itself is not an `EventEmitter`. There is no `Schema.on(...)`, no progress callback, and no event payload for per-index status.

#### **What success really means**

A resolved `await Schema.table(...)` means:

* the callback finished
* `build()` finished iterating
* any successful indexes were created
* any failed indexes were logged as warnings and skipped over

It does **not** prove that every declared index was created successfully.

> **Warning**
> This is the most important debugging fact in the file: `Schema` is **best-effort** during index creation, not fail-fast.

---

### **2. Fast Diagnostic Workflow**

When a schema step behaves unexpectedly, use this order.

#### **Step 1 — Separate connection problems from schema problems**

Run a minimal command that bypasses `Schema`:

```js picker
console.log(await client.db('admin').command({ ping: 1 }));
```

If `ping` fails, the problem is below `Schema` and usually involves connection bootstrap, auth, pooling, or the protocol path.

#### **Step 2 — Confirm which database `Schema` is really targeting**

Check the collection handle that `Schema` would resolve:

```js picker
import { Mongo } from '#rawmongo';

const users = Mongo.collection('users');
console.log({
  db: users.dbName,
  collection: users.collectionName
});
```

This is the fastest stable way to see where `Schema` is pointing at runtime.

#### **Step 3 — Inspect actual index state**

```js picker
const users = Mongo.collection('users');

console.dir(await users.listIndexes(), { depth: null });
console.dir(await users.indexInformation(), { depth: null });
```

This is the most important post-run confirmation step, because `Schema` does not return index metadata.

#### **Step 4 — Only then inspect internal state**

For deeper debugging, inspect shared `Mongo` and pool internals read-only:

```js picker
console.dir({
  mongoClientSet: Boolean(Mongo._client),
  mongoDbName: Mongo._dbName,
  hasPool: Boolean(client.s.pool),
  poolClosed: client.s.pool?.closed,
  minPoolSize: client.s.pool?.minPoolSize,
  maxPoolSize: client.s.pool?.maxPoolSize,
  available: client.s.pool?.available.length,
  inUse: client.s.pool?.inUse.size
}, { depth: null });
```

> **Warning**
> `Mongo._client`, `Mongo._dbName`, and `client.s.pool` are useful for debugging, but they are internal state, not stable public API.

---

### **3. Troubleshooting Matrix**

#### **Symptom → Cause → Confirmation → Fix**

| Symptom                                                                                                                                                                                                                       | Likely cause                                                                                                       | How to confirm                                                                                             | Fix                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `Mongo: Client not connected. Call Mongo.setClient(client) first.`                                                                                                                                                            | `Schema` reached `Mongo.collection(...)` before RawMongo had a configured client                                   | Check whether `await client.connect()` ran; internal check: `Boolean(Mongo._client)`                       | Connect first with `await client.connect()` or manually call `Mongo.setClient(client)`                      |
| `Client must be connected before running operations`                                                                                                                                                                          | A lower layer tried to execute a command before the client pool existed                                            | Check `Boolean(client.s.pool)`                                                                             | Create and connect a new `MongoClient` before running `Schema`                                              |
| `Pool is closed`                                                                                                                                                                                                              | The client was already closed and then reused                                                                      | Inspect `client.s.pool?.closed`                                                                            | Do not reuse a closed client; create/connect a fresh one                                                    |
| Indexes appear in the wrong database, or unexpectedly in `test`                                                                                                                                                               | No DB path was present in the URI, or `Mongo.setDbName(...)` was not set the way you expected                      | `console.log(Mongo.collection('users').dbName)`; internal check: `Mongo._dbName`                           | Put the DB name in the connection URI path or call `Mongo.setDbName('your_db')` after connect               |
| `Schema.create()` resolves, but nothing seems to have been created                                                                                                                                                            | No indexes were queued; `build()` returned immediately                                                             | Inspect the callback and verify it actually calls `index()`, `unique()`, or `string(...).index()/unique()` | Add at least one index, or explicitly create the collection with `db.createCollection(...)` before indexing |
| `Schema.create()` resolves, migration completes, but one or more indexes are missing                                                                                                                                          | `Blueprint.build()` catches per-index failures, warns, and continues                                               | Check logs for `⚠️ Failed index on <collection>:` and inspect `await listIndexes()`                        | Verify indexes after the run, or switch to raw `createIndex()` / `createIndexes()` for fail-fast behavior   |
| A migration is recorded as run, but the expected index is not present                                                                                                                                                         | `Schema` warned and continued, so `up()` still resolved and `Migrator` recorded the migration                      | Check migration logs and `await Mongo.collection(name).listIndexes()`                                      | Add explicit verification inside `up()`, or use lower-level fail-fast index calls                           |
| Extra index options such as `name` or `expireAfterSeconds` seem ignored when using `unique()` or `string(...).unique()`                                                                                                       | Those helpers do not accept an options object; they are thin wrappers only                                         | Check whether the code uses `table.unique(...)` or `table.string(...).unique()` with extra arguments       | Use `table.index(columns, { unique: true, name: '...', expireAfterSeconds: ... })` instead                  |
| The callback seems to “miss” computed values or behaves inconsistently                                                                                                                                                        | The callback was `async`, but `Schema.create()` / `table()` do not await it                                        | Look for `async (table) => { ... }` or `await` inside the callback                                         | Precompute values before the `Schema` call and keep the callback synchronous                                |
| `Schema.drop()` still throws even when the collection is already gone                                                                                                                                                         | Only errors whose message contains `ns not found` are swallowed; other errors are rethrown                         | Log `e.message` in your caller                                                                             | Catch and handle the specific failure yourself, or fix the underlying auth/connectivity/permission issue    |
| `Connection pool wait queue timeout`                                                                                                                                                                                          | Pool saturation: too much concurrent work, too small `maxPoolSize`, or long-running operations holding connections | Inspect `client.s.pool?.inUse.size`, `available.length`, and `maxPoolSize`                                 | Reduce concurrent load, reuse one connected client, or increase pool size through URI/options               |
| `Socket timeout`                                                                                                                                                                                                              | The underlying socket timed out                                                                                    | Attach `client.on('error', ...)` and `client.on('close', ...)` listeners; inspect logs                     | Reconnect and inspect server/network conditions                                                             |
| `Connection closed` or `Connection destroyed`                                                                                                                                                                                 | The connection died while a request was in flight or before it was sent                                            | Watch client `error` and `close` events; inspect pool state                                                | Reconnect, then retest with a simple `ping` command                                                         |
| `Protocol: invalid message length ...`, `Protocol: truncated Kind 0 section`, `Protocol: Unsupported OpCode 2013...`, or similar protocol errors                                                                              | The failure is below `Schema`, in framing, decoding, or protocol handling                                          | Capture the exact error text and reproduce with `db.command({ ping: 1 })`                                  | Treat this as a driver/connection/server-path issue, not a `Schema` DSL issue                               |
| `Auth Step 1 Failed: ...`, `Auth Step 2 Failed: ...`, `Auth Finalize Failed: ...`, `Auth Handshake failed to complete.`, `Server signature verification failed`, or `Server nonce does not match client nonce (MITM attack?)` | Authentication handshake failure or credential/config mismatch                                                     | Recheck the URI, username, password, and `authSource`; test connectivity separately                        | Put credentials in the connection string and use the correct `authSource`                                   |
| `authenticate() is not supported. Provide auth credentials in connection string.`                                                                                                                                             | A lower-level legacy-style auth method was called                                                                  | Inspect the failing code path                                                                              | Do not call `authenticate()`; provide credentials in the URI instead                                        |
| The created index name is not what you expected                                                                                                                                                                               | No explicit `name` was provided, so `Db.createIndexes()` auto-generated one from the key spec                      | Inspect `await listIndexes()`                                                                              | Supply `name` explicitly in `table.index(..., { name: '...' })`                                             |
| An index spec unexpectedly changes before build time                                                                                                                                                                          | The key/options object was mutated after being queued; `Blueprint.index()` stores references                       | Search for later mutation of the same object                                                               | Treat key and option objects as immutable after passing them to `table.index(...)`                          |

---

### **4. Copy/Paste Diagnostic Snippets**

#### **4.1 Attach client lifecycle hooks**

`Schema` has no events, but the connected `MongoClient` does forward pool `error` and `close` events.

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

client.on('error', (err) => {
  console.error('RawMongo client error:', err.message);
});

client.on('close', () => {
  console.warn('RawMongo client closed');
});
```

This is the safest built-in event visibility you have while schema work is running.

---

#### **4.2 Inspect the exact collection target that `Schema` would use**

```js picker
import { Mongo } from '#rawmongo';

const users = Mongo.collection('users');

console.log({
  db: users.dbName,
  collection: users.collectionName
});
```

This confirms the effective target database and collection without depending on `Schema` internals.

---

#### **4.3 Verify actual indexes after a schema run**

```js picker
import { Mongo } from '#rawmongo';

const users = Mongo.collection('users');

console.dir(await users.listIndexes(), { depth: null });
console.dir(await users.indexInformation(), { depth: null });
```

Use this after any migration or startup script that relies on `Schema`.

> **Tip**
> `listIndexes()` is the stronger diagnostic tool because it shows the actual returned index documents, not just the simplified name-to-key map.

---

#### **4.4 Bypass `Schema` to reproduce an index failure directly**

When you need fail-fast confirmation, skip the `Blueprint.build()` warn-and-continue layer.

```js picker
import { Mongo } from '#rawmongo';

await Mongo.collection('users').createIndex(
  { email: 1 },
  { unique: true, name: 'email_unique' }
);
```

If this throws directly, the problem is the index command or lower layers, not the `Schema` callback DSL.

---

#### **4.5 Internal snapshot for deep debugging**

This is useful when you suspect bootstrap or pool-state problems.

```js picker
import { Mongo } from '#rawmongo';

console.dir({
  mongoClientSet: Boolean(Mongo._client),
  mongoDbName: Mongo._dbName,
  hasPool: Boolean(client.s.pool),
  poolClosed: client.s.pool?.closed,
  minPoolSize: client.s.pool?.minPoolSize,
  maxPoolSize: client.s.pool?.maxPoolSize,
  available: client.s.pool?.available.length,
  inUse: client.s.pool?.inUse.size
}, { depth: null });
```

> **Warning**
> This is a debug aid only. Do not build production logic around these internal fields.

---

### **5. Common Mistakes That Look Like Bugs**

#### **Mistake matrix**

| Mistake                                                            | Why it happens                                                           | Correct usage                                                                         |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Treating the callback argument as a raw `Collection`               | The parameter is an internal `Blueprint`, not a collection driver object | Use only `index()`, `unique()`, or `string(...).index()/unique()` inside the callback |
| Assuming `string('field')` creates a field definition              | In this module it is only a shorthand helper for index chaining          | Use it only when you immediately chain `.index()` or `.unique()`                      |
| Expecting `Schema.create()` to explicitly materialize a collection | The file does not call `createCollection()`                              | Use `db.createCollection(...)` first when deterministic collection creation matters   |
| Assuming `unique()` accepts extra option fields                    | It always uses `{ unique: true }` internally                             | Use `index(..., { unique: true, name: '...' })`                                       |
| Mutating `key` or `options` objects after `table.index(...)`       | `Blueprint` stores object references, not deep clones                    | Treat those objects as immutable after queueing                                       |
| Assuming “no thrown error” means “all indexes succeeded”           | Per-index failures are warned and skipped                                | Always verify with `listIndexes()` when correctness matters                           |
| Assuming `Schema.drop()` ignores all drop failures                 | It only ignores messages containing `ns not found`                       | Catch and handle other failures in the caller                                         |
| Using `Schema` on the hot request path                             | Index creation is sequential and can add latency directly                | Run schema changes during migrations, deploy steps, or setup scripts                  |

---

### **6. Public vs Internal Inspection Surfaces**

It is useful to separate what is safe to rely on from what is only useful during debugging.

#### **Stable public surfaces for diagnostics**

| Surface                                               | Use it for                                       |
| ----------------------------------------------------- | ------------------------------------------------ |
| `client.on('error', ...)` / `client.on('close', ...)` | Connection lifecycle visibility                  |
| `client.db('admin').command({ ping: 1 })`             | Basic connectivity check                         |
| `Mongo.collection(name)`                              | Reproducing the exact collection resolution path |
| `collection.dbName` / `collection.collectionName`     | Confirming target namespace                      |
| `collection.listIndexes()`                            | Inspecting real index state                      |
| `collection.indexInformation()`                       | Quick index summary                              |
| `collection.createIndex(...)` / `createIndexes(...)`  | Fail-fast reproduction outside `Schema`          |

#### **Internal, debug-only surfaces**

| Surface                             | Why it helps                                                  | Why it is not stable                 |
| ----------------------------------- | ------------------------------------------------------------- | ------------------------------------ |
| `Mongo._client`                     | Confirms whether shared client state is set                   | Internal static field                |
| `Mongo._dbName`                     | Shows the current RawMongo default DB for `Schema` resolution | Internal static field                |
| `client.s.pool`                     | Shows whether a pool exists and whether it is closed          | Internal client state bag            |
| `client.s.pool.available` / `inUse` | Useful for pool contention debugging                          | Internal pool implementation details |
| `Blueprint` object shape            | Explains callback behavior                                    | Internal class, not exported         |

> **Note**
> Use public surfaces first. Drop to internal state only when you are already debugging a confirmed bootstrap or pool problem.

---

### **7. Summary**

The safest way to troubleshoot `schema.js` is to work from the outside in:

1. confirm the client is connected
2. confirm the exact database/collection target
3. inspect the resulting indexes
4. only then inspect internal `Mongo` or pool state

The most important failure pattern to remember is that `Schema` logs per-index failures and keeps going. That makes migration code concise, but it also means a resolved `Schema.create()` or `Schema.table()` is not a sufficient correctness signal by itself. In production, the most reliable pattern is to pair `Schema` with explicit post-run verification through `listIndexes()` whenever missing indexes would matter operationally.


