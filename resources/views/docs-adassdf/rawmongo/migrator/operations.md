---
title:Manual Repository Operations
description: CHAPTER 16 — Manual Repository Operations, Native Escape Hatches & Recovery Controls
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category:Manual Repository Operations
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents the safe ways to inspect, repair, and harden the `migrations` repository **outside** the normal `Migrator.run()` path. These workflows do not add new `Migrator` APIs. They use adjacent RawMongo APIs that the module already depends on: `Mongo.table(...)`, `Mongo.collection(...)`, `Collection`, and `Db`. The central rule stays the same: the shipped migrator treats the `migrations` collection as a filename repository, reads applied filenames with `pluck('migration')`, and records success with `{ migration, batch: 1, ran_at: new Date() }`. 

### **1. Why Manual Repository Control Exists**

Manual repository operations are useful when the database and migration history drift apart.

Common examples:

| Situation                                                    | Manual operation needed                                                 |
| ------------------------------------------------------------ | ----------------------------------------------------------------------- |
| A migration’s `up()` completed, but repository insert failed | Backfill one repository row after verifying actual DB state             |
| A repository row was inserted incorrectly                    | Delete or correct the repository row                                    |
| A file was renamed accidentally                              | Decide whether to restore the old filename or repair repository history |
| Duplicate rows exist for one filename                        | Deduplicate before adding a unique index                                |
| A migration folder was pointed at the wrong DB               | Inspect repo rows and effective database wiring                         |
| CI needs a resettable migration environment                  | Drop the disposable test DB or clear the repo collection                |

> **Warning**
> Manual repository edits change what `Migrator.run()` thinks is pending. They do **not** automatically change collections, indexes, or documents created by prior migration code.

---

### **2. Repository Access Levels**

RawMongo gives you several ways to access the same `migrations` collection. Pick the narrowest one that matches the job.

| Access level                  | Example                                | Best for                                       | Notes                                                          |
| ----------------------------- | -------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------- |
| Same path as `Migrator`       | `Mongo.table('migrations')`            | Pending-state checks, simple row reads/writes  | Uses the same global `Mongo` facade path as base `run()`       |
| Raw collection through facade | `Mongo.collection('migrations')`       | Indexes, raw reads, `deleteOne`, `listIndexes` | `Mongo` returns a driver `Collection`                          |
| Client-bound collection       | `client.db().collection('migrations')` | Avoiding implicit global DB ambiguity          | Uses the connected client’s default DB unless a name is passed |
| Database-level command path   | `client.db().createIndex(...)`         | Repository bootstrap and hardening             | Uses `Db` index/collection helpers                             |

`Mongo.table(name)` resolves through `new Mongo(name).table()`. The `Mongo` constructor itself resolves a client from `options.client || Mongo._client || Model._client`, resolves the database from `options.dbName || Mongo._dbName || Model._dbName || "test"`, and returns a driver `Collection` rather than a normal `Mongo` instance. 

> **Tip**
> Use `Mongo.table('migrations')` when you want to mirror base `Migrator.run()` exactly. Use `client.db().collection('migrations')` when you want explicit client-bound maintenance code.

---

### **3. Read-Only Repository Inspection**

### **3.1 List applied migration filenames**

This exactly mirrors the read path inside `Migrator.run()`.

```js picker
import { MongoClient, Mongo } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const applied = await Mongo.table('migrations').pluck('migration');

console.log(applied);

await client.close();
```

`Migrator.run()` uses the same `Mongo.table('migrations').pluck('migration')` call before calculating pending files. 

### **3.2 List full repository rows**

Use this when you need `batch`, `ran_at`, or `_id`.

```js picker
const rows = await Mongo.table('migrations')
  .orderBy('migration', 'asc')
  .get();

for (const row of rows) {
  console.log(row.migration, row.batch, row.ran_at, row._id);
}
```

Because no model class is attached to `Mongo.table('migrations')`, `QueryBuilder.get()` returns plain documents rather than hydrated model instances. The builder supports sorting, limiting, and write operations through mutable builder state. 

### **3.3 Count repository rows**

```js picker
const count = await Mongo.table('migrations').count();
console.log(`Migration repository rows: ${count}`);
```

This counts matching documents using the builder’s current filter.

### **3.4 Compare repository state with filesystem state**

This reproduces the shipped pending calculation.

```js picker
import fs from 'node:fs';
import path from 'node:path';
import { MongoClient, Mongo } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrationsPath = path.resolve('./database/migrations');

if (!fs.existsSync(migrationsPath)) {
  fs.mkdirSync(migrationsPath, { recursive: true });
}

const ran = await Mongo.table('migrations').pluck('migration');

const files = fs.readdirSync(migrationsPath)
  .filter((file) => file.endsWith('.js'))
  .sort();

const pending = files.filter((file) => !ran.includes(file));

console.log({ ran, files, pending });

await client.close();
```

The source performs the same `.endsWith('.js')`, `.sort()`, and `files.filter(f => !ran.includes(f))` sequence. 

---

### **4. Manual Repository Writes**

Manual writes should be rare. They are appropriate only after you confirm the real database state.

### **4.1 Backfill a missing repository row**

Use this when a migration’s effects are already present, but the repository row is missing.

```js picker
import { MongoClient, Mongo } from '#rawmongo';

const file = '20260101090000_add_email_index.js';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

// Confirm the actual migration effect first.
// Example: expected index exists.
const indexes = await Mongo.collection('users').listIndexes();
const hasEmailIndex = indexes.some((idx) => idx.name === 'email_1');

if (!hasEmailIndex) {
  throw new Error(`Refusing to backfill ${file}: expected index is missing`);
}

await Mongo.table('migrations').insert({
  migration: file,
  batch: 1,
  ran_at: new Date()
});

await client.close();
```

The row shape matches the base migrator’s inserted document exactly: `migration`, `batch: 1`, and `ran_at: new Date()`. 

> **Warning**
> Backfilling a repository row tells `Migrator` to skip that file later. Only do it after verifying the migration’s actual intended effect.

### **4.2 Make one migration pending again**

Delete the repository row for a filename when you want `run()` to consider it pending again.

```js picker
import { MongoClient, Mongo } from '#rawmongo';

const file = '20260101090000_add_email_index.js';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const result = await Mongo.table('migrations')
  .where('migration', file)
  .delete();

console.log(`Deleted repository rows: ${result.deletedCount}`);

await client.close();
```

`QueryBuilder.delete()` delegates to `collection.deleteMany(this._filter)`, so this deletes **all** rows matching the filter, not only one duplicate. 

> **Warning**
> The next `Migrator.run()` will execute every pending file, not only the filename you edited. Recompute the full pending list before rerunning.

### **4.3 Correct a repository row typo**

If the repository row has the wrong filename but the database state is correct, update the row directly.

```js picker
const result = await Mongo.table('migrations')
  .where('migration', '20260101090000_add_emial_index.js')
  .update({
    migration: '20260101090000_add_email_index.js'
  });

console.log({
  matchedCount: result.matchedCount,
  modifiedCount: result.modifiedCount
});
```

`QueryBuilder.update(data)` delegates to `collection.updateMany(this._filter, { $set: data })`, so it updates every row matching the current builder filter. 

> **Tip**
> Use `Mongo.collection('migrations').updateOne(...)` instead when you need one-row precision.

---

### **5. Raw Collection Escape Hatch**

The fluent builder is convenient, but raw collection access is safer when you need explicit options, one-row writes, or index operations.

### **5.1 Get the raw repository collection through `Mongo`**

```js picker
const repo = Mongo.collection('migrations');

const rows = await repo.find({}).toArray();
const indexes = await repo.listIndexes();
```

`Mongo.collection(name)` returns the same underlying collection factory path as `new Mongo(name)`, while `Collection.listIndexes()` delegates to database-level index listing.  

### **5.2 Get the raw repository collection from a specific client**

```js picker
const repo = client.db().collection('migrations');
```

`MongoClient.db(dbName)` returns a `Db`; when `dbName` is omitted, it uses the database from the parsed connection-string pathname or `"test"`. `Db.collection(name)` returns a `Collection`.  

### **5.3 Delete exactly one row by `_id`**

```js picker
const repo = client.db().collection('migrations');

const row = await repo.findOne({
  migration: '20260101090000_add_email_index.js'
});

if (row) {
  const result = await repo.deleteOne({ _id: row._id });
  console.log(result.deletedCount);
}
```

Use raw `deleteOne` when deleting one duplicate row is safer than deleting all rows for the filename. The collection delete helpers return normalized RawMongo result objects with `acknowledged` and `deletedCount`. 

---

### **6. Deduplicate and Harden the Repository**

The shipped `ensureRepoExists()` method is empty. It does not create the repository collection and does not add a unique index on `migration`. 

### **6.1 Detect duplicates**

```js picker
const repo = Mongo.collection('migrations');
const rows = await repo.find({}).toArray();

const groups = new Map();

for (const row of rows) {
  const key = row.migration;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(row);
}

for (const [migration, group] of groups) {
  if (group.length > 1) {
    console.log(`Duplicate migration row: ${migration}`, group.map((r) => r._id));
  }
}
```

### **6.2 Remove duplicate rows while keeping one**

This example keeps the oldest `ran_at` row when that field is available.

```js picker
const repo = Mongo.collection('migrations');
const rows = await repo.find({}).toArray();

const groups = new Map();

for (const row of rows) {
  if (!groups.has(row.migration)) groups.set(row.migration, []);
  groups.get(row.migration).push(row);
}

for (const [migration, group] of groups) {
  if (group.length <= 1) continue;

  group.sort((a, b) => {
    const aTime = a.ran_at ? new Date(a.ran_at).getTime() : 0;
    const bTime = b.ran_at ? new Date(b.ran_at).getTime() : 0;
    return aTime - bTime;
  });

  const [keep, ...duplicates] = group;

  console.log(`Keeping ${migration}:`, keep._id);

  for (const duplicate of duplicates) {
    const result = await repo.deleteOne({ _id: duplicate._id });
    console.log(`Deleted duplicate ${duplicate._id}:`, result.deletedCount);
  }
}
```

> **Warning**
> Deduplication is a maintenance operation. Do it only after taking a backup or in a controlled maintenance window.

### **6.3 Add a unique index on `migration`**

After duplicates are removed, create a unique index.

```js picker
const repo = Mongo.collection('migrations');

const indexes = await repo.listIndexes();
const hasMigrationIndex = indexes.some((idx) => idx.name === 'migration_1');

if (!hasMigrationIndex) {
  await repo.createIndex({ migration: 1 }, { unique: true });
}
```

`Collection.createIndex(...)` delegates to `Db.createIndex(...)`, and `Db.createIndexes(...)` generates an index name from the key spec when no name is supplied. For `{ migration: 1 }`, that generated name is `migration_1`.  

---

### **7. Result Shapes for Manual Operations**

RawMongo does not always return untouched server command replies. Several collection helpers normalize results into driver-like shapes.

| Operation            | API                                     | Return shape                                                               | Notes                                      |
| -------------------- | --------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------ |
| Insert one row       | `Collection.insertOne(doc)`             | `{ acknowledged, insertedId }`                                             | Delegates to `insertMany([doc])`           |
| Insert many rows     | `Collection.insertMany(docs)`           | `{ acknowledged, insertedCount, insertedIds }`                             | Adds `_id` to docs when missing            |
| Update many rows     | `Collection.updateMany(filter, update)` | `{ acknowledged, modifiedCount, upsertedId, upsertedCount, matchedCount }` | Used by `QueryBuilder.update(...)`         |
| Delete one row       | `Collection.deleteOne(filter)`          | `{ acknowledged, deletedCount }`                                           | `limit: 1`                                 |
| Delete many rows     | `Collection.deleteMany(filter)`         | `{ acknowledged, deletedCount }`                                           | `limit: 0`                                 |
| Query-builder insert | `QueryBuilder.insert(data)`             | Collection insert result                                                   | Object → `insertOne`; array → `insertMany` |
| Query-builder update | `QueryBuilder.update(data)`             | Collection update-many result                                              | Applies `$set` to current filter           |
| Query-builder delete | `QueryBuilder.delete()`                 | Collection delete-many result                                              | Deletes all rows matching current filter   |

These shapes are implemented in `Collection` and `QueryBuilder`; they are RawMongo helper results, not a guarantee that the raw server command response is returned unchanged.    

---

### **8. Validate Actual Migration Effects**

Repository rows are bookkeeping. They do not prove that the expected collection, index, or data state exists.

### **8.1 Check collection existence**

```js picker
const db = client.db();
const collections = await db.collections();

const names = collections.map((collection) => collection.collectionName);

if (!names.includes('sessions')) {
  throw new Error('Expected sessions collection to exist');
}
```

`Db.collections()` runs a `listCollections` command and maps each result to a `Collection` instance. 

### **8.2 Check index existence**

```js picker
const indexes = await Mongo.collection('sessions').listIndexes();

const hasTTLIndex = indexes.some((idx) => {
  return idx.key?.expires_at === 1 && idx.expireAfterSeconds === 0;
});

if (!hasTTLIndex) {
  throw new Error('Expected TTL index on sessions.expires_at');
}
```

The included example migration creates a `sessions` TTL-style index on `expires_at` with `expireAfterSeconds: 0`. 

### **8.3 Check repository and effect together**

```js picker
const file = '20251218201938_create_sessions_table.js';

const applied = await Mongo.table('migrations')
  .where('migration', file)
  .exists();

const indexes = await Mongo.collection('sessions').listIndexes();

const hasIndex = indexes.some((idx) => {
  return idx.key?.expires_at === 1 && idx.expireAfterSeconds === 0;
});

console.log({
  repositoryApplied: applied,
  ttlIndexExists: hasIndex
});
```

This is the safest inspection pattern: verify the repository row and the real database side effect.

---

### **9. Reset Patterns for Test Environments**

### **9.1 Drop the entire disposable test database**

```js picker
const client = new MongoClient('mongodb://127.0.0.1:27017/rawmongo_test');
await client.connect();

await client.db().dropDatabase();

const migrator = new Migrator(client);
await migrator.run();

await client.close();
```

`Db.dropDatabase()` sends `{ dropDatabase: 1 }`. This is appropriate for disposable databases, not production recovery. 

### **9.2 Clear only the migration repository**

```js picker
const result = await Mongo.collection('migrations').deleteMany({});
console.log(`Deleted repository rows: ${result.deletedCount}`);
```

This makes all existing migration files appear pending again, but it does **not** undo their prior database effects.

> **Warning**
> Clearing only `migrations` is usually unsafe unless the rest of the database has also been reset or every migration is repeatable.

---

### **10. Choosing Builder vs Collection vs Db**

| Need                                  | Use                                               | Why                                                 |
| ------------------------------------- | ------------------------------------------------- | --------------------------------------------------- |
| Mirror `Migrator.run()` pending logic | `Mongo.table('migrations')`                       | Same facade and query-builder path as base migrator |
| Read full rows with fluent filters    | `Mongo.table('migrations').where(...).get()`      | Compact and readable                                |
| Delete exactly one duplicate row      | `Mongo.collection('migrations').deleteOne(...)`   | Avoids builder `delete()` deleting every match      |
| Create/list/drop indexes              | `Mongo.collection('migrations')` or `client.db()` | Index helpers live on collection/database layers    |
| Bind maintenance to a specific client | `client.db().collection('migrations')`            | Avoids accidental global `Mongo` drift              |
| Drop a disposable database            | `client.db().dropDatabase()`                      | Database lifecycle operation                        |

> **Tip**
> For maintenance scripts, prefer raw `Collection` or `Db` APIs when you need precision. Use `QueryBuilder` when you want to reproduce the migrator’s own simple repository behavior.

---

### **11. Operations to Avoid**

| Operation                                                   | Why to avoid it                                                |
| ----------------------------------------------------------- | -------------------------------------------------------------- |
| Updating repository rows without verifying DB state         | Can make `Migrator` skip files whose effects are missing       |
| Deleting repository rows in production to “try again”       | Can rerun non-idempotent migrations                            |
| Creating a unique index before checking duplicates          | Index creation may fail if duplicate rows already exist        |
| Using `QueryBuilder.delete()` without a narrow `where(...)` | It delegates to `deleteMany` with the current filter           |
| Clearing `migrations` without resetting the database        | Every file becomes pending again while old side effects remain |
| Editing migration files in place after they ran             | The repository identity is the filename, not file contents     |

---

### **12. Maintenance Script Template**

This script performs a conservative repository audit without changing state.

```js picker
import fs from 'node:fs';
import path from 'node:path';
import { MongoClient, Mongo } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URL);
await client.connect();

try {
  const migrationsPath = path.resolve('./database/migrations');

  if (!fs.existsSync(migrationsPath)) {
    throw new Error(`Migration path does not exist: ${migrationsPath}`);
  }

  const files = fs.readdirSync(migrationsPath)
    .filter((file) => file.endsWith('.js'))
    .sort();

  const rows = await Mongo.table('migrations')
    .orderBy('migration', 'asc')
    .get();

  const applied = rows.map((row) => row.migration);
  const pending = files.filter((file) => !applied.includes(file));
  const missingFiles = applied.filter((name) => !files.includes(name));

  const duplicates = new Map();

  for (const row of rows) {
    const list = duplicates.get(row.migration) || [];
    list.push(row);
    duplicates.set(row.migration, list);
  }

  const duplicateNames = [...duplicates.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([name]) => name);

  const repoIndexes = await Mongo.collection('migrations').listIndexes();

  console.log({
    migrationsPath,
    fileCount: files.length,
    appliedCount: applied.length,
    pending,
    missingFiles,
    duplicateNames,
    repoIndexes: repoIndexes.map((idx) => idx.name)
  });
} finally {
  await client.close();
}
```

This script uses the same core file and repository logic as `Migrator.run()`, but keeps all output read-only. 

---

### **13. Chapter Summary**

Manual repository operations are powerful because they edit the exact state that `Migrator.run()` uses to decide what is pending. The safe pattern is:

1. inspect repository rows through `Mongo.table('migrations')`,
2. inspect real database effects through `Mongo.collection(...)` or `client.db()`,
3. repair repository rows only after the actual database state is known,
4. use raw `Collection` / `Db` APIs for precise one-row deletes and index hardening,
5. keep `QueryBuilder` operations narrow because its write helpers target all documents matching the current filter.

The key source-level truth remains unchanged: `Migrator` is filename-driven. If a filename is present in the `migrations` collection, the base runner treats it as applied; if not, and the file exists in the scanned `.js` folder, it is pending. 


