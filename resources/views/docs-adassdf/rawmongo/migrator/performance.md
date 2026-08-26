---
title: Performance Characteristics
description: CHAPTER 5 — Performance Characteristics, Observability & Troubleshooting
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: erformance Characteristics
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`Migrator` is small, but its runtime behavior is very specific. It performs one repository read, one synchronous filesystem scan, a filename-based pending diff, and then a strictly serial execute-and-record loop. Most real-world runtime cost usually comes from the code inside each migration’s `up()` method, but the runner itself has a few important scaling and failure characteristics that matter in production.

### **1. Performance Model at a Glance**

#### **1.1 End-to-end cost profile**

| Phase                                  | Exact behavior                                                                                                                      | Scaling shape                                 | Main cost driver                   |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------- |
| Client connect *(typical caller path)* | `MongoClient.connect()` parses the URL, warms `minPoolSize` connections, performs handshake/auth, and wires `Mongo`/`Model` globals | Startup cost grows with prewarmed connections | Network handshake + auth           |
| Repository read                        | `Mongo.table('migrations').pluck('migration')` reads applied filenames through `find(...).toArray()`                                | Grows with applied migration row count        | Network + memory                   |
| Folder setup                           | `existsSync`, optional `mkdirSync`, `readdirSync`                                                                                   | Grows with file count                         | Filesystem I/O                     |
| File ordering                          | `.filter(...).sort()`                                                                                                               | `O(F log F)`                                  | CPU + filename comparisons         |
| Pending diff                           | `files.filter(f => !ran.includes(f))`                                                                                               | `O(F × R)` worst case                         | JavaScript array membership checks |
| Migration execution                    | `import(...)`, `new`, `await up()`                                                                                                  | One migration at a time                       | Whatever `up()` does               |
| Repository write                       | One `insert` after each successful `up()`                                                                                           | One write per successful migration            | Network round trip                 |
| `Schema`-based index work              | `Blueprint.build()` loops `await createIndex(...)`                                                                                  | One command per index                         | Index build time                   |

#### **1.2 Symbols used in this chapter**

| Symbol | Meaning                                                        |
| ------ | -------------------------------------------------------------- |
| `F`    | Number of `.js` files in the migration folder                  |
| `R`    | Number of rows already stored in the `migrations` repository   |
| `P`    | Number of pending migrations                                   |
| `I`    | Number of indexes created by one migration when using `Schema` |

> **Note**
> Even when there is nothing to migrate, the runner still performs the repository read and the directory scan before it can print `Nothing to migrate.`

---

### **2. Confirmed Performance Characteristics**

#### **2.1 Serial by design**

`run()` uses a plain `for...of` loop and awaits each migration before moving to the next one. There is no built-in parallel execution of pending files.

That gives you predictable ordering, but it also means:

* one slow migration delays all later migrations,
* increasing connection-pool size does **not** make the main loop parallel,
* most throughput tuning only matters if code inside `up()` creates its own concurrency.

#### **2.2 The applied migration list is fully materialized**

The repository read path is:

```js picker
Mongo.table('migrations').pluck('migration')
```

That flows through the query builder’s `get()` path, which calls `find(...).toArray()`. The runner therefore pulls the full applied set into memory before it computes `pending`.

This is usually fine for ordinary migration histories, but it is not a streaming design.

#### **2.3 The pending diff is array-based, not set-based**

Pending files are computed like this:

```js picker
const pending = files.filter(f => !ran.includes(f));
```

That is simple and correct, but it means membership checks are performed against a plain array. With very large `files` and `ran` lists, the diff step grows with both counts.

> **Tip**
> In practice, the migration body usually dominates runtime long before this diff becomes the bottleneck. Still, the runner’s own diff step is not optimized for very large migration histories.

#### **2.4 Repository reads are always fresh**

The query builder supports caching, but `Migrator` does not use it here. Every `run()` performs a fresh repository query and a fresh filesystem scan.

That is good for correctness during deployment, but it means repeated calls in the same process do not reuse an in-memory applied list.

#### **2.5 Filesystem access is synchronous**

The runner uses:

* `fs.existsSync(...)`
* `fs.mkdirSync(...)`
* `fs.readdirSync(...)`

So startup work blocks the event loop briefly while the migration directory is checked and scanned.

This is usually acceptable for deployment or startup scripts. It is a poor fit for latency-sensitive request paths.

#### **2.6 The projection is small, but not fully minimized**

`pluck('migration')` uses `select('migration')`, which sets a projection for the requested field. The builder does **not** explicitly disable `_id`.

So the repository scan is reasonably narrow, but the projection is not the smallest possible shape the module could request.

#### **2.7 There is no transaction envelope around the run**

`run()` does not start a session or transaction. It executes:

1. `up()`
2. repository `insert(...)`

as separate steps.

That keeps the runner simple, but it also means:

* a partially completed `up()` can leave side effects behind,
* a successful `up()` followed by a failed repository insert leaves the file still pending,
* reruns must be handled carefully.

#### **2.8 `Schema` index work is serial and warning-tolerant**

When a migration uses `Schema.create()` or `Schema.table()`, `Blueprint.build()` loops through indexes one by one and awaits each `createIndex(...)`.

Important consequences:

* index creation is serial,
* successful indexes are logged,
* failed indexes are caught and downgraded to `console.warn(...)`,
* the migration may still be recorded as applied if nothing else throws.

> **Warning**
> `Schema` is convenient, but it is not fail-fast for index creation in this codebase.

#### **2.9 Pool settings matter mostly inside `up()`**

`MongoClient.connect()` warms the connection pool using:

* `minPoolSize` from the URL query string or options, default `1`
* `maxPoolSize` from the URL query string or options, default `10`

The pool also has a simple wait queue with a 5-second timeout.

For the runner itself:

* low `minPoolSize` is usually best for one-shot scripts,
* high `maxPoolSize` only helps if your migration code fans out concurrent operations.

---

### **3. Optimization Guidance**

#### **3.1 What actually helps**

| Guidance                                                                                  | Why it helps                                                                    | When it matters                                   | Stable?     |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------- | ----------- |
| Keep `ensureRepoExists()` cheap and idempotent                                            | It runs before every migration pass                                             | Always, if you override it                        | ✅ Confirmed |
| Keep `minPoolSize` low for one-shot migration scripts                                     | `connect()` eagerly warms the minimum pool size                                 | Scripts that do not need parallel DB work         | ✅ Confirmed |
| Raise `maxPoolSize` only if `up()` uses concurrency                                       | The runner loop itself stays serial                                             | Migrations that use `Promise.all(...)` or similar | ✅ Confirmed |
| Keep top-level code in migration files light                                              | `import(...)` executes module code before `up()` runs                           | Every pending migration                           | ✅ Confirmed |
| Prefer direct `Mongo.collection(...).createIndex()` when failure must abort the migration | Direct index creation does not inherit `Schema`’s warning-and-continue behavior | Critical indexes                                  | ✅ Confirmed |
| Keep migration folders explicit and local                                                 | The runner synchronously scans exactly one folder                               | Slow disks, network mounts, monorepos             | ✅ Confirmed |
| Close the client in `finally`                                                             | Prevents lingering pool resources after the run                                 | Every wrapper script                              | ✅ Confirmed |
| Expect startup cost to rise with migration history length                                 | Repository read and diff both grow with history size                            | Long-lived projects                               | ✅ Confirmed |

#### **3.2 What usually does not help**

| Change                                                 | Why it usually has little effect                              |
| ------------------------------------------------------ | ------------------------------------------------------------- |
| Increasing `maxPoolSize` for the default serial runner | `run()` itself still awaits one migration at a time           |
| Adding a repository index only for speed               | The initial repository read still has to walk the applied set |
| Reordering code around `console.log(...)`              | Logging is not the dominant cost in normal migration runs     |

#### **3.3 Practical tuning guidance**

##### **Use pool size to match migration style**

If `up()` performs only one command at a time, keep the pool conservative:

```js picker
const client = new MongoClient(
  'mongodb://127.0.0.1:27017/my_app?minPoolSize=1&maxPoolSize=5'
);
```

If `up()` intentionally performs concurrent operations, a larger `maxPoolSize` may reduce wait-queue pressure:

```js picker
const client = new MongoClient(
  'mongodb://127.0.0.1:27017/my_app?minPoolSize=1&maxPoolSize=20'
);
```

##### **Do not hide critical DDL failures behind `Schema` warnings**

For convenience-driven migrations:

```js picker
await Schema.table('users', (table) => {
  table.index('email', { unique: true });
});
```

For fail-fast migrations:

```js picker
await Mongo.collection('users').createIndex(
  { email: 1 },
  { unique: true }
);
```

> **Tip**
> The biggest migration-time wins usually come from making `up()` smaller, more targeted, and more predictable—not from micro-optimizing the runner loop.

---

### **4. Built-in Observability and Debug Surfaces**

#### **4.1 Console output you can rely on**

| Source                     | Exact output shape                            | When it appears                            | Notes                          |
| -------------------------- | --------------------------------------------- | ------------------------------------------ | ------------------------------ |
| `Migrator.run()`           | `Nothing to migrate.`                         | No pending files                           | Early successful exit          |
| `Migrator.run()`           | `Found ${pending.length} pending migrations.` | Pending files exist                        | Printed once before execution  |
| `Migrator.run()`           | `Migrating: ${file}`                          | Before each migration                      | Useful failure boundary        |
| `Migrator.run()`           | `Migrated:  ${file}`                          | After `up()` and repository insert succeed | Success marker                 |
| `Schema.Blueprint.build()` | `  └─ Indexed ${collectionName}: ...`         | Successful index creation                  | Printed per index              |
| `Schema.Blueprint.build()` | `  ⚠️ Failed index on ${collectionName}: ...` | Index creation error                       | Warning only; does not rethrow |

#### **4.2 What does not exist**

`Migrator` does **not** provide:

* custom emitted events,
* progress callbacks,
* structured result objects,
* built-in metrics,
* built-in dry-run reporting.

If you need structured observability, wrap `run()` externally or subclass it.

#### **4.3 Public and internal debug surfaces**

| Surface                                               | Stable?                   | Use                                                         |
| ----------------------------------------------------- | ------------------------- | ----------------------------------------------------------- |
| `migrator.migrationsPath`                             | ✅ Public instance field   | Confirm which folder is being scanned                       |
| `Mongo.table('migrations').pluck('migration')`        | ✅ Public                  | Inspect applied filenames                                   |
| `Mongo.collection('migrations').listIndexes()`        | ✅ Public                  | Confirm repository index state                              |
| `QueryBuilder.dump()`                                 | ✅ Public                  | Print filter, pipeline, and options for manual repo queries |
| `client.on('error', ...)` / `client.on('close', ...)` | ✅ Public on `MongoClient` | Surface transport/pool failures                             |
| `Mongo._client` / `Mongo._dbName`                     | ⚠️ Internal               | Debug-only inspection of global wiring                      |

#### **4.4 Minimal instrumentation snippet**

```js picker
import fs from 'node:fs';
import { Mongo } from '#rawmongo';

client.on('error', (err) => console.error('[mongo error]', err));
client.on('close', () => console.error('[mongo close]'));

console.log('migrationsPath =', migrator.migrationsPath);
console.log('Mongo._dbName =', Mongo._dbName); // internal, debug only

const repoQuery = Mongo.table('migrations');
repoQuery.select('migration').dump();

console.log(
  'files =',
  fs.readdirSync(migrator.migrationsPath).filter((f) => f.endsWith('.js')).sort()
);

console.log(
  'applied =',
  await Mongo.table('migrations').pluck('migration')
);

console.log(
  'repoIndexes =',
  await Mongo.collection('migrations').listIndexes()
);
```

> **Warning**
> `Mongo._client` and `Mongo._dbName` are useful for debugging, but they are shared internal state. Treat them as inspection aids, not as part of your application contract.

---

### **5. Troubleshooting Matrix**

| Symptom                                                            | Likely cause                                                                       | How to confirm                                                                                                | Fix                                                                                                             |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `Nothing to migrate.` appears, but you expected work               | Wrong folder, no `.js` files, or filenames are already recorded                    | Print `migrator.migrationsPath`, list folder contents, inspect `Mongo.table('migrations').pluck('migration')` | Point to the correct folder, add valid `.js` files, or remove an incorrect repo row only if rerun is safe       |
| `Mongo: Client not connected. Call Mongo.setClient(client) first.` | Global `Mongo` wiring is missing                                                   | Check whether `await client.connect()` ran; optionally inspect `!!Mongo._client`                              | Use `await client.connect()` or manually call `Mongo.setClient(client)`                                         |
| `Client must be connected before running operations`               | A client object exists, but the pool was never connected or was closed too early   | Check script order; look for missing `connect()` or premature `close()`                                       | Connect before `run()`, close only after it finishes                                                            |
| Migrations run against the wrong database                          | Global `Mongo` DB name differs from what you expected                              | Inspect `Mongo._dbName` *(debug only)* and compare repository rows in candidate databases                     | Fix the connection string DB name or call `Mongo.setDbName(...)` before `run()`                                 |
| A migration is marked applied, but the collection does not exist   | `Schema.create()` did not actually create anything because no indexes were defined | Inspect the migration file; look for `Schema.create()` with no `index()` or `unique()` calls                  | Use explicit collection creation through the driver, or ensure the migration performs real DDL work             |
| A migration is marked applied, but an expected index is missing    | `Schema` caught `createIndex` failure and only logged a warning                    | Look for `⚠️ Failed index on ...` in logs; inspect `listIndexes()` on the target collection                   | Switch to direct `createIndex()` or throw on failure, then repair repository state and rerun if safe            |
| The run stops right after `Migrating: <file>`                      | Import failed, default export is wrong, constructor failed, or `up()` threw        | Manually import the file, inspect `module.default`, and verify `instance.up` exists                           | Export a default class with `up()`, or fix the exception thrown inside `up()`                                   |
| A file reruns unexpectedly                                         | The filename changed, the repo row is missing, or you are looking at the wrong DB  | Compare the current basename with the stored `migration` value                                                | Keep filenames stable after release, restore the correct repo row, or rerun only if the migration is repeatable |
| A file in a second migration folder is skipped unexpectedly        | Repository identity is filename-only, so two folders share the same basename       | Compare basenames across folders and the `migrations` collection                                              | Use globally unique basenames across all folders targeting one database                                         |
| `Connection pool wait queue timeout`                               | Migration code is issuing more concurrent DB work than the pool can serve          | Inspect `up()` for `Promise.all(...)` or similar fan-out; review `maxPoolSize`                                | Reduce concurrency or raise `maxPoolSize`                                                                       |
| The script finishes work but the Node process stays alive          | The client pool is still open                                                      | Look for a missing `await client.close()`                                                                     | Close the client in a `finally` block                                                                           |
| Database state changed, but the file is still pending              | `up()` succeeded, but repository insert failed afterward                           | Compare actual database state with the absence of a `migrations` row                                          | Either backfill the repo row manually or revert state and rerun safely                                          |

#### **5.1 One especially important false-success path**

This sequence is possible today:

1. a migration uses `Schema` for index creation,
2. `createIndex(...)` fails,
3. `Schema` logs a warning and continues,
4. `up()` resolves,
5. `Migrator` inserts the repository row,
6. the migration is now recorded as applied.

That is why index-sensitive migrations should be written to fail hard when index creation is non-optional.

---

### **6. Safe Recovery Playbooks**

#### **6.1 `up()` failed before the repository row was inserted**

This is the simplest failure to reason about, but it still may leave partial side effects.

Use this sequence:

1. inspect the actual target state,
2. decide whether the migration is safely repeatable,
3. either clean up manually or make the migration idempotent,
4. rerun the migrator.

Good checks include:

```js picker
await Mongo.collection('users').listIndexes();
await Mongo.table('migrations').pluck('migration');
```

#### **6.2 The database changed, but the file is still pending**

This means the side effects may already exist while the repository row does not.

Only backfill the repo if the live database already matches the intended end state:

```js picker
await Mongo.table('migrations').insert({
  migration: '20260101090000_add_email_index.js',
  batch: 1,
  ran_at: new Date()
});
```

> **Warning**
> Do not insert a repository row blindly. First confirm that the actual database state matches what the migration was supposed to do.

#### **6.3 `Schema` warned, but the migration was still recorded**

Use this sequence:

1. inspect logs for `⚠️ Failed index on ...`,
2. inspect the target collection’s indexes,
3. fix the migration so the critical failure throws,
4. remove the repository row only if rerun is safe,
5. rerun.

This is usually the safest path:

```js picker
await Mongo.collection('users').createIndex(
  { email: 1 },
  { unique: true }
);
```

#### **6.4 The wrong database was targeted**

Stop before rerunning anything.

Then:

1. inspect `Mongo._dbName` *(debug only)*,
2. inspect the `migrations` collection in the DB you expected,
3. inspect the same collection in the DB the runner actually used,
4. correct the connection string or `Mongo.setDbName(...)`,
5. rerun only after you understand which state is authoritative.

#### **6.5 Edited migration file, but the next retry still looks wrong**

⚠️ **Needs verification**

The runner imports each file by path and does not add any cache-busting specifier. If your runtime caches modules by import specifier, retrying in the same process may not reload an edited file the way you expect.

The safest operational response is simple: restart the process before rerunning an edited migration file.

---

### **7. Chapter Summary**

`Migrator` is lightweight, but not trivial. Its own overhead is dominated by four things: repository read, filesystem scan, array-based pending diff, and one serial execute-and-record cycle per pending file. Most of the heavy lifting usually lives inside `up()`, especially when migrations build indexes or perform data changes.

Operationally, the most important facts are these:

* the runner is serial,
* repository state is fully materialized before diffing,
* there is no transaction envelope,
* `Schema` index failures can degrade to warnings,
* observability is mostly console-based,
* troubleshooting is usually about path selection, global `Mongo` wiring, database selection, and partial-success recovery.

# **RawMongo — Migrator Documentation**

### **CHAPTER 5 — Performance Characteristics, Observability & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

`Migrator` is small, but its runtime behavior is very specific. It performs one repository read, one synchronous filesystem scan, a filename-based pending diff, and then a strictly serial execute-and-record loop. Most real-world runtime cost usually comes from the code inside each migration’s `up()` method, but the runner itself has a few important scaling and failure characteristics that matter in production.

### **1. Performance Model at a Glance**

#### **1.1 End-to-end cost profile**

| Phase                                  | Exact behavior                                                                                                                      | Scaling shape                                 | Main cost driver                   |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------- |
| Client connect *(typical caller path)* | `MongoClient.connect()` parses the URL, warms `minPoolSize` connections, performs handshake/auth, and wires `Mongo`/`Model` globals | Startup cost grows with prewarmed connections | Network handshake + auth           |
| Repository read                        | `Mongo.table('migrations').pluck('migration')` reads applied filenames through `find(...).toArray()`                                | Grows with applied migration row count        | Network + memory                   |
| Folder setup                           | `existsSync`, optional `mkdirSync`, `readdirSync`                                                                                   | Grows with file count                         | Filesystem I/O                     |
| File ordering                          | `.filter(...).sort()`                                                                                                               | `O(F log F)`                                  | CPU + filename comparisons         |
| Pending diff                           | `files.filter(f => !ran.includes(f))`                                                                                               | `O(F × R)` worst case                         | JavaScript array membership checks |
| Migration execution                    | `import(...)`, `new`, `await up()`                                                                                                  | One migration at a time                       | Whatever `up()` does               |
| Repository write                       | One `insert` after each successful `up()`                                                                                           | One write per successful migration            | Network round trip                 |
| `Schema`-based index work              | `Blueprint.build()` loops `await createIndex(...)`                                                                                  | One command per index                         | Index build time                   |

#### **1.2 Symbols used in this chapter**

| Symbol | Meaning                                                        |
| ------ | -------------------------------------------------------------- |
| `F`    | Number of `.js` files in the migration folder                  |
| `R`    | Number of rows already stored in the `migrations` repository   |
| `P`    | Number of pending migrations                                   |
| `I`    | Number of indexes created by one migration when using `Schema` |

> **Note**
> Even when there is nothing to migrate, the runner still performs the repository read and the directory scan before it can print `Nothing to migrate.`

---

### **2. Confirmed Performance Characteristics**

#### **2.1 Serial by design**

`run()` uses a plain `for...of` loop and awaits each migration before moving to the next one. There is no built-in parallel execution of pending files.

That gives you predictable ordering, but it also means:

* one slow migration delays all later migrations,
* increasing connection-pool size does **not** make the main loop parallel,
* most throughput tuning only matters if code inside `up()` creates its own concurrency.

#### **2.2 The applied migration list is fully materialized**

The repository read path is:

```js picker
Mongo.table('migrations').pluck('migration')
```

That flows through the query builder’s `get()` path, which calls `find(...).toArray()`. The runner therefore pulls the full applied set into memory before it computes `pending`.

This is usually fine for ordinary migration histories, but it is not a streaming design.

#### **2.3 The pending diff is array-based, not set-based**

Pending files are computed like this:

```js picker
const pending = files.filter(f => !ran.includes(f));
```

That is simple and correct, but it means membership checks are performed against a plain array. With very large `files` and `ran` lists, the diff step grows with both counts.

> **Tip**
> In practice, the migration body usually dominates runtime long before this diff becomes the bottleneck. Still, the runner’s own diff step is not optimized for very large migration histories.

#### **2.4 Repository reads are always fresh**

The query builder supports caching, but `Migrator` does not use it here. Every `run()` performs a fresh repository query and a fresh filesystem scan.

That is good for correctness during deployment, but it means repeated calls in the same process do not reuse an in-memory applied list.

#### **2.5 Filesystem access is synchronous**

The runner uses:

* `fs.existsSync(...)`
* `fs.mkdirSync(...)`
* `fs.readdirSync(...)`

So startup work blocks the event loop briefly while the migration directory is checked and scanned.

This is usually acceptable for deployment or startup scripts. It is a poor fit for latency-sensitive request paths.

#### **2.6 The projection is small, but not fully minimized**

`pluck('migration')` uses `select('migration')`, which sets a projection for the requested field. The builder does **not** explicitly disable `_id`.

So the repository scan is reasonably narrow, but the projection is not the smallest possible shape the module could request.

#### **2.7 There is no transaction envelope around the run**

`run()` does not start a session or transaction. It executes:

1. `up()`
2. repository `insert(...)`

as separate steps.

That keeps the runner simple, but it also means:

* a partially completed `up()` can leave side effects behind,
* a successful `up()` followed by a failed repository insert leaves the file still pending,
* reruns must be handled carefully.

#### **2.8 `Schema` index work is serial and warning-tolerant**

When a migration uses `Schema.create()` or `Schema.table()`, `Blueprint.build()` loops through indexes one by one and awaits each `createIndex(...)`.

Important consequences:

* index creation is serial,
* successful indexes are logged,
* failed indexes are caught and downgraded to `console.warn(...)`,
* the migration may still be recorded as applied if nothing else throws.

> **Warning**
> `Schema` is convenient, but it is not fail-fast for index creation in this codebase.

#### **2.9 Pool settings matter mostly inside `up()`**

`MongoClient.connect()` warms the connection pool using:

* `minPoolSize` from the URL query string or options, default `1`
* `maxPoolSize` from the URL query string or options, default `10`

The pool also has a simple wait queue with a 5-second timeout.

For the runner itself:

* low `minPoolSize` is usually best for one-shot scripts,
* high `maxPoolSize` only helps if your migration code fans out concurrent operations.

---

### **3. Optimization Guidance**

#### **3.1 What actually helps**

| Guidance                                                                                  | Why it helps                                                                    | When it matters                                   | Stable?     |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------- | ----------- |
| Keep `ensureRepoExists()` cheap and idempotent                                            | It runs before every migration pass                                             | Always, if you override it                        | ✅ Confirmed |
| Keep `minPoolSize` low for one-shot migration scripts                                     | `connect()` eagerly warms the minimum pool size                                 | Scripts that do not need parallel DB work         | ✅ Confirmed |
| Raise `maxPoolSize` only if `up()` uses concurrency                                       | The runner loop itself stays serial                                             | Migrations that use `Promise.all(...)` or similar | ✅ Confirmed |
| Keep top-level code in migration files light                                              | `import(...)` executes module code before `up()` runs                           | Every pending migration                           | ✅ Confirmed |
| Prefer direct `Mongo.collection(...).createIndex()` when failure must abort the migration | Direct index creation does not inherit `Schema`’s warning-and-continue behavior | Critical indexes                                  | ✅ Confirmed |
| Keep migration folders explicit and local                                                 | The runner synchronously scans exactly one folder                               | Slow disks, network mounts, monorepos             | ✅ Confirmed |
| Close the client in `finally`                                                             | Prevents lingering pool resources after the run                                 | Every wrapper script                              | ✅ Confirmed |
| Expect startup cost to rise with migration history length                                 | Repository read and diff both grow with history size                            | Long-lived projects                               | ✅ Confirmed |

#### **3.2 What usually does not help**

| Change                                                 | Why it usually has little effect                              |
| ------------------------------------------------------ | ------------------------------------------------------------- |
| Increasing `maxPoolSize` for the default serial runner | `run()` itself still awaits one migration at a time           |
| Adding a repository index only for speed               | The initial repository read still has to walk the applied set |
| Reordering code around `console.log(...)`              | Logging is not the dominant cost in normal migration runs     |

#### **3.3 Practical tuning guidance**

##### **Use pool size to match migration style**

If `up()` performs only one command at a time, keep the pool conservative:

```js picker
const client = new MongoClient(
  'mongodb://127.0.0.1:27017/my_app?minPoolSize=1&maxPoolSize=5'
);
```

If `up()` intentionally performs concurrent operations, a larger `maxPoolSize` may reduce wait-queue pressure:

```js picker
const client = new MongoClient(
  'mongodb://127.0.0.1:27017/my_app?minPoolSize=1&maxPoolSize=20'
);
```

##### **Do not hide critical DDL failures behind `Schema` warnings**

For convenience-driven migrations:

```js picker
await Schema.table('users', (table) => {
  table.index('email', { unique: true });
});
```

For fail-fast migrations:

```js picker
await Mongo.collection('users').createIndex(
  { email: 1 },
  { unique: true }
);
```

> **Tip**
> The biggest migration-time wins usually come from making `up()` smaller, more targeted, and more predictable—not from micro-optimizing the runner loop.

---

### **4. Built-in Observability and Debug Surfaces**

#### **4.1 Console output you can rely on**

| Source                     | Exact output shape                            | When it appears                            | Notes                          |
| -------------------------- | --------------------------------------------- | ------------------------------------------ | ------------------------------ |
| `Migrator.run()`           | `Nothing to migrate.`                         | No pending files                           | Early successful exit          |
| `Migrator.run()`           | `Found ${pending.length} pending migrations.` | Pending files exist                        | Printed once before execution  |
| `Migrator.run()`           | `Migrating: ${file}`                          | Before each migration                      | Useful failure boundary        |
| `Migrator.run()`           | `Migrated:  ${file}`                          | After `up()` and repository insert succeed | Success marker                 |
| `Schema.Blueprint.build()` | `  └─ Indexed ${collectionName}: ...`         | Successful index creation                  | Printed per index              |
| `Schema.Blueprint.build()` | `  ⚠️ Failed index on ${collectionName}: ...` | Index creation error                       | Warning only; does not rethrow |

#### **4.2 What does not exist**

`Migrator` does **not** provide:

* custom emitted events,
* progress callbacks,
* structured result objects,
* built-in metrics,
* built-in dry-run reporting.

If you need structured observability, wrap `run()` externally or subclass it.

#### **4.3 Public and internal debug surfaces**

| Surface                                               | Stable?                   | Use                                                         |
| ----------------------------------------------------- | ------------------------- | ----------------------------------------------------------- |
| `migrator.migrationsPath`                             | ✅ Public instance field   | Confirm which folder is being scanned                       |
| `Mongo.table('migrations').pluck('migration')`        | ✅ Public                  | Inspect applied filenames                                   |
| `Mongo.collection('migrations').listIndexes()`        | ✅ Public                  | Confirm repository index state                              |
| `QueryBuilder.dump()`                                 | ✅ Public                  | Print filter, pipeline, and options for manual repo queries |
| `client.on('error', ...)` / `client.on('close', ...)` | ✅ Public on `MongoClient` | Surface transport/pool failures                             |
| `Mongo._client` / `Mongo._dbName`                     | ⚠️ Internal               | Debug-only inspection of global wiring                      |

#### **4.4 Minimal instrumentation snippet**

```js picker
import fs from 'node:fs';
import { Mongo } from '#rawmongo';

client.on('error', (err) => console.error('[mongo error]', err));
client.on('close', () => console.error('[mongo close]'));

console.log('migrationsPath =', migrator.migrationsPath);
console.log('Mongo._dbName =', Mongo._dbName); // internal, debug only

const repoQuery = Mongo.table('migrations');
repoQuery.select('migration').dump();

console.log(
  'files =',
  fs.readdirSync(migrator.migrationsPath).filter((f) => f.endsWith('.js')).sort()
);

console.log(
  'applied =',
  await Mongo.table('migrations').pluck('migration')
);

console.log(
  'repoIndexes =',
  await Mongo.collection('migrations').listIndexes()
);
```

> **Warning**
> `Mongo._client` and `Mongo._dbName` are useful for debugging, but they are shared internal state. Treat them as inspection aids, not as part of your application contract.

---

### **5. Troubleshooting Matrix**

| Symptom                                                            | Likely cause                                                                       | How to confirm                                                                                                | Fix                                                                                                             |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `Nothing to migrate.` appears, but you expected work               | Wrong folder, no `.js` files, or filenames are already recorded                    | Print `migrator.migrationsPath`, list folder contents, inspect `Mongo.table('migrations').pluck('migration')` | Point to the correct folder, add valid `.js` files, or remove an incorrect repo row only if rerun is safe       |
| `Mongo: Client not connected. Call Mongo.setClient(client) first.` | Global `Mongo` wiring is missing                                                   | Check whether `await client.connect()` ran; optionally inspect `!!Mongo._client`                              | Use `await client.connect()` or manually call `Mongo.setClient(client)`                                         |
| `Client must be connected before running operations`               | A client object exists, but the pool was never connected or was closed too early   | Check script order; look for missing `connect()` or premature `close()`                                       | Connect before `run()`, close only after it finishes                                                            |
| Migrations run against the wrong database                          | Global `Mongo` DB name differs from what you expected                              | Inspect `Mongo._dbName` *(debug only)* and compare repository rows in candidate databases                     | Fix the connection string DB name or call `Mongo.setDbName(...)` before `run()`                                 |
| A migration is marked applied, but the collection does not exist   | `Schema.create()` did not actually create anything because no indexes were defined | Inspect the migration file; look for `Schema.create()` with no `index()` or `unique()` calls                  | Use explicit collection creation through the driver, or ensure the migration performs real DDL work             |
| A migration is marked applied, but an expected index is missing    | `Schema` caught `createIndex` failure and only logged a warning                    | Look for `⚠️ Failed index on ...` in logs; inspect `listIndexes()` on the target collection                   | Switch to direct `createIndex()` or throw on failure, then repair repository state and rerun if safe            |
| The run stops right after `Migrating: <file>`                      | Import failed, default export is wrong, constructor failed, or `up()` threw        | Manually import the file, inspect `module.default`, and verify `instance.up` exists                           | Export a default class with `up()`, or fix the exception thrown inside `up()`                                   |
| A file reruns unexpectedly                                         | The filename changed, the repo row is missing, or you are looking at the wrong DB  | Compare the current basename with the stored `migration` value                                                | Keep filenames stable after release, restore the correct repo row, or rerun only if the migration is repeatable |
| A file in a second migration folder is skipped unexpectedly        | Repository identity is filename-only, so two folders share the same basename       | Compare basenames across folders and the `migrations` collection                                              | Use globally unique basenames across all folders targeting one database                                         |
| `Connection pool wait queue timeout`                               | Migration code is issuing more concurrent DB work than the pool can serve          | Inspect `up()` for `Promise.all(...)` or similar fan-out; review `maxPoolSize`                                | Reduce concurrency or raise `maxPoolSize`                                                                       |
| The script finishes work but the Node process stays alive          | The client pool is still open                                                      | Look for a missing `await client.close()`                                                                     | Close the client in a `finally` block                                                                           |
| Database state changed, but the file is still pending              | `up()` succeeded, but repository insert failed afterward                           | Compare actual database state with the absence of a `migrations` row                                          | Either backfill the repo row manually or revert state and rerun safely                                          |

#### **5.1 One especially important false-success path**

This sequence is possible today:

1. a migration uses `Schema` for index creation,
2. `createIndex(...)` fails,
3. `Schema` logs a warning and continues,
4. `up()` resolves,
5. `Migrator` inserts the repository row,
6. the migration is now recorded as applied.

That is why index-sensitive migrations should be written to fail hard when index creation is non-optional.

---

### **6. Safe Recovery Playbooks**

#### **6.1 `up()` failed before the repository row was inserted**

This is the simplest failure to reason about, but it still may leave partial side effects.

Use this sequence:

1. inspect the actual target state,
2. decide whether the migration is safely repeatable,
3. either clean up manually or make the migration idempotent,
4. rerun the migrator.

Good checks include:

```js picker
await Mongo.collection('users').listIndexes();
await Mongo.table('migrations').pluck('migration');
```

#### **6.2 The database changed, but the file is still pending**

This means the side effects may already exist while the repository row does not.

Only backfill the repo if the live database already matches the intended end state:

```js picker
await Mongo.table('migrations').insert({
  migration: '20260101090000_add_email_index.js',
  batch: 1,
  ran_at: new Date()
});
```

> **Warning**
> Do not insert a repository row blindly. First confirm that the actual database state matches what the migration was supposed to do.

#### **6.3 `Schema` warned, but the migration was still recorded**

Use this sequence:

1. inspect logs for `⚠️ Failed index on ...`,
2. inspect the target collection’s indexes,
3. fix the migration so the critical failure throws,
4. remove the repository row only if rerun is safe,
5. rerun.

This is usually the safest path:

```js picker
await Mongo.collection('users').createIndex(
  { email: 1 },
  { unique: true }
);
```

#### **6.4 The wrong database was targeted**

Stop before rerunning anything.

Then:

1. inspect `Mongo._dbName` *(debug only)*,
2. inspect the `migrations` collection in the DB you expected,
3. inspect the same collection in the DB the runner actually used,
4. correct the connection string or `Mongo.setDbName(...)`,
5. rerun only after you understand which state is authoritative.

#### **6.5 Edited migration file, but the next retry still looks wrong**

⚠️ **Needs verification**

The runner imports each file by path and does not add any cache-busting specifier. If your runtime caches modules by import specifier, retrying in the same process may not reload an edited file the way you expect.

The safest operational response is simple: restart the process before rerunning an edited migration file.

---

### **7. Chapter Summary**

`Migrator` is lightweight, but not trivial. Its own overhead is dominated by four things: repository read, filesystem scan, array-based pending diff, and one serial execute-and-record cycle per pending file. Most of the heavy lifting usually lives inside `up()`, especially when migrations build indexes or perform data changes.

Operationally, the most important facts are these:

* the runner is serial,
* repository state is fully materialized before diffing,
* there is no transaction envelope,
* `Schema` index failures can degrade to warnings,
* observability is mostly console-based,
* troubleshooting is usually about path selection, global `Mongo` wiring, database selection, and partial-success recovery.

Reply: “Begin Chapter 6” to continue.
