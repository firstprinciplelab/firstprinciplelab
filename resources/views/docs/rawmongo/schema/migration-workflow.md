---
title: Migration Workflow Integration
description: HAPTER 16 — Migration Workflow Integration and Deployment Runbooks
section: rawmongo-schema
docPath: rawmongo/schema
category: Migration Workflow Integration
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents how `Schema` behaves when used inside RawMongo migration workflows. It does **not** document `Migrator` as a separate full module; it documents the operational boundary where `Schema` meets migration files, deployment scripts, migration tracking, and post-run verification.

`Schema` is often most useful in migrations because it provides a compact index-definition DSL. The migration workflow around it, however, is intentionally simple and has important limits: migration files are executable JavaScript, only `up()` is run by the provided runner, migration state is tracked by filename, and `Schema` index creation is best-effort unless you add explicit verification.

---

### **1. Migration Workflow Overview**

A RawMongo migration that uses `Schema` usually has three moving parts:

| Part           | Source role                 | Responsibility                                                          |
| -------------- | --------------------------- | ----------------------------------------------------------------------- |
| Migration file | User-authored `.js` file    | Calls `Schema.create()`, `Schema.table()`, or `Schema.drop()`           |
| `Schema`       | Thin migration/index facade | Queues and applies index definitions, or drops a collection             |
| `Migrator`     | Migration runner            | Discovers pending files, imports them, calls `up()`, records completion |

The important boundary is this:

```text picker
Migrator discovers and executes migration files.
Schema performs collection/index/drop work inside those files.
```

`Schema` does not know which migration file invoked it, and `Migrator` does not inspect which indexes `Schema` created.

---

### **2. Current Migration Runner Flow**

The provided `Migrator.run()` implementation follows a fixed forward-only workflow.

#### **Execution sequence**

```text picker
new Migrator(client).run()
    |
    v
ensureRepoExists()
    |
    v
Mongo.table('migrations').pluck('migration')
    |
    v
read ./database/migrations
    |
    v
filter *.js files
    |
    v
sort files alphabetically
    |
    v
pending = files not already recorded
    |
    v
for each pending file:
    dynamic import(file)
    instantiate module.default
    await instance.up()
    insert migration record
```

#### **Workflow table**

| Step                 | Behavior                                              | Schema-specific implication                                               |
| -------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------- |
| Repository check     | Calls `ensureRepoExists()`                            | Current implementation does not explicitly create a repository collection |
| Ran migration lookup | Uses `Mongo.table('migrations').pluck('migration')`   | Migration tracking uses active shared `Mongo` state                       |
| File discovery       | Reads `./database/migrations`                         | Migration path is process-working-directory relative                      |
| File filtering       | Only files ending in `.js` are considered             | Non-`.js` migration files are ignored                                     |
| Ordering             | Files are sorted alphabetically                       | Timestamp prefixes control execution order                                |
| Import               | Uses dynamic `import(...)`                            | Migration files must be ESM-compatible                                    |
| Instantiation        | Uses `new module.default()`                           | Migration file must default-export a constructable class/function         |
| Execution            | Calls `await instance.up()`                           | Only `up()` is executed by the current runner                             |
| Recording            | Inserts `{ migration, batch: 1, ran_at: new Date() }` | Completion is filename-based and simplified to batch `1`                  |

> **Warning**
> `Migrator.run()` does **not** call `down()`. A `down()` method may exist for convention or future tooling, but rollback execution is not implemented in the provided runner.

---

### **3. What a Compatible Migration File Looks Like**

A migration file that works with the current runner should:

* be a `.js` file
* live under `./database/migrations`
* default-export a constructable class
* define an `async up()` method
* optionally define `async down()`, even though the current runner does not call it

#### **Minimal compatible migration**

```js picker
import { Schema } from '#rawmongo';

export default class AddUserIndexes {
  async up() {
    await Schema.table('users', (table) => {
      table.index('email', {
        unique: true,
        name: 'email_unique'
      });
    });
  }

  async down() {
    await Schema.drop('users');
  }
}
```

#### **Why this shape works**

The runner performs:

```js picker
const module = await import(path.join(this.migrationsPath, file));
const MigrationClass = module.default;
const instance = new MigrationClass();

await instance.up();
```

So the default export must be something that can be constructed with `new`, and the resulting instance must expose `up()`.

---

### **4. The Bundled Sessions Migration Pattern**

The provided sessions migration shows the intended `Schema` style:

```js picker
import { Schema } from '#rawmongo';

export default class CreateSessionsTable {
  async up() {
    await Schema.create('sessions', (collection) => {
      collection.index('expires_at', { expireAfterSeconds: 0 });
    });
  }

  async down() {
    await Schema.drop('sessions');
  }
}
```

#### **What this migration actually does**

| Line of intent                                              | Runtime behavior                                                        |
| ----------------------------------------------------------- | ----------------------------------------------------------------------- |
| `Schema.create('sessions', callback)`                       | Creates a `Blueprint`, invokes the callback, then builds queued indexes |
| `collection.index('expires_at', { expireAfterSeconds: 0 })` | Queues `{ expires_at: 1 }` with `{ expireAfterSeconds: 0 }`             |
| `Blueprint.build()`                                         | Calls `Mongo.collection('sessions').createIndex(...)`                   |
| `Schema.drop('sessions')`                                   | Drops the collection, ignoring only `"ns not found"` errors             |

#### **Important naming note**

The callback parameter is named `collection` in the bundled file, but the actual object is an internal `Blueprint`.

A less misleading name is:

```js picker
await Schema.create('sessions', (table) => {
  table.index('expires_at', { expireAfterSeconds: 0 });
});
```

> **Tip**
> Use `table` as the callback parameter name. It makes it clearer that the object is a schema/index declaration builder, not a raw collection handle.

---

### **5. Migration State and the Active Database**

Both `Schema` and the current `Migrator` rely on shared `Mongo` state.

#### **Two separate things use `Mongo`**

| Operation                              | Uses                               |
| -------------------------------------- | ---------------------------------- |
| Migration repository lookup and insert | `Mongo.table('migrations')`        |
| Schema index/drop work                 | `Mongo.collection(collectionName)` |

That means both the migration tracking collection and the target schema collections follow the same active `Mongo` client/database resolution.

#### **Practical consequence**

If the active database is wrong, both of these can land in the wrong place:

* the `migrations` tracking collection
* the collections modified by `Schema`

#### **Recommended deployment setup**

```js picker
import { MongoClient, Mongo, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  // Optional but explicit:
  Mongo.setDbName('app');

  await new Migrator(client).run();
} finally {
  await client.close();
}
```

#### **Why the explicit DB assignment can help**

`MongoClient.connect()` already sets the default DB from the URI path, or `"test"` when the URI has no database path. Calling `Mongo.setDbName('app')` before migration execution makes the active target obvious in the script.

> **Warning**
> `Migrator` stores `this.db = client.db('test')` in its constructor, but `run()` uses `Mongo.table('migrations')` for migration tracking. The active shared `Mongo` target is what matters during `run()`.

---

### **6. Deployment Runbook: Forward Migrations with Verification**

Because `Schema` warns and continues on individual index failures, deployment scripts should verify critical indexes after migration execution.

#### **Recommended forward-only runbook**

```js picker
import { MongoClient, Mongo, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  await new Migrator(client).run();

  const usersIndexes = await Mongo.collection('users').listIndexes();
  const usersIndexNames = new Set(usersIndexes.map((idx) => idx.name));

  if (!usersIndexNames.has('email_unique')) {
    throw new Error('Post-migration verification failed: missing users.email_unique');
  }
} finally {
  await client.close();
}
```

#### **Why verification belongs outside bare `Schema`**

`Schema` does not return:

* index names
* raw command results
* a success/failure summary
* a list of failed definitions

So deployment correctness must be checked through lower-level collection inspection when correctness matters.

> **Tip**
> Verification can live inside each migration’s `up()` method or in a deployment script after `Migrator.run()`. Inside `up()` is stricter because a verification failure prevents the migration from being recorded.

---

### **7. Stronger Pattern: Verify Inside `up()`**

The safest migration pattern is to verify inside `up()`. That way, if verification fails, `up()` throws and the current `Migrator` does not insert the migration record.

#### **Strict migration example**

```js picker
import { Mongo, Schema } from '#rawmongo';

export default class AddUserIndexes {
  async up() {
    await Schema.table('users', (table) => {
      table.index('email', {
        unique: true,
        name: 'email_unique'
      });

      table.index({ created_at: -1 }, {
        name: 'created_at_desc'
      });
    });

    const indexes = await Mongo.collection('users').listIndexes();
    const names = new Set(indexes.map((idx) => idx.name));

    for (const required of ['email_unique', 'created_at_desc']) {
      if (!names.has(required)) {
        throw new Error(`Migration verification failed: missing index ${required}`);
      }
    }
  }

  async down() {
    await Schema.drop('users');
  }
}
```

#### **Why this is better**

| Without verification                      | With verification inside `up()`                |
| ----------------------------------------- | ---------------------------------------------- |
| `Schema` may warn and continue            | Missing required indexes throw                 |
| `up()` can resolve despite a failed index | `up()` rejects when verification fails         |
| `Migrator` may record partial success     | `Migrator` records only after verified success |

---

### **8. File Naming and Ordering**

The current migration runner sorts migration filenames alphabetically.

That means timestamp-style names are not just convention; they define execution order.

#### **Recommended naming pattern**

```text picker
YYYYMMDDHHMMSS_description.js
```

Example:

```text picker
20251218201938_create_sessions_table.js
20251218203000_add_user_email_index.js
20251218204500_add_order_created_at_index.js
```

#### **Why this works**

Alphabetical ordering preserves chronological ordering when the timestamp uses fixed-width year, month, day, hour, minute, and second components.

#### **What to avoid**

| Avoid                                                              | Why                                              |
| ------------------------------------------------------------------ | ------------------------------------------------ |
| `1_create_users.js`, `2_create_orders.js`, `10_create_sessions.js` | Alphabetical order can put `10...` before `2...` |
| Renaming already-run migration files                               | Migration tracking is filename-based             |
| Reusing the same timestamp for unrelated files                     | Ordering becomes harder to reason about          |
| Non-`.js` extensions                                               | The runner ignores them                          |

> **Warning**
> If a migration file is renamed after it has been recorded, the runner may treat the renamed file as a new pending migration because tracking is based on filename strings.

---

### **9. What `ensureRepoExists()` Currently Guarantees**

The current `ensureRepoExists()` method exists but does not perform explicit database setup.

Its comment says the migration repository is skipped for explicit creation because Mongo handles lazy creation.

#### **Current behavior**

```text picker
ensureRepoExists()
    |
    v
returns without creating a collection or index
```

#### **Operational implication**

The first real migration-repository operation happens here:

```js picker
Mongo.table('migrations').pluck('migration')
```

Then completed migrations are inserted with:

```js picker
Mongo.table('migrations').insert({
  migration: file,
  batch: 1,
  ran_at: new Date()
});
```

#### **If repository structure matters**

Use lower-level APIs or a separate setup step. `Schema` is not automatically called to create an index on the `migrations` collection.

Example:

```js picker
await Schema.table('migrations', (table) => {
  table.index('migration', {
    unique: true,
    name: 'migration_unique'
  });
});
```

> **Warning**
> The example above is a user-authored hardening step. It is not performed by the provided `Migrator` implementation.

---

### **10. Batch Semantics in the Current Runner**

The current runner records every completed migration with:

```js picker
batch: 1
```

There is no visible logic for incrementing batches.

#### **Meaning**

| Field       | Current behavior                        |
| ----------- | --------------------------------------- |
| `migration` | Filename string                         |
| `batch`     | Always `1`                              |
| `ran_at`    | New JavaScript `Date` at recording time |

#### **Operational consequence**

The `batch` field exists, but the provided code does not implement multi-batch rollback or batch numbering.

> **Note**
> Do not infer Laravel-style rollback batches from the presence of `batch: 1`. The current code uses a simplified constant.

---

### **11. Failure Behavior Across the Whole Workflow**

`Schema` and `Migrator` have different failure behaviors, and the combination matters.

#### **Failure matrix**

| Failure location                       | Behavior                               | Migration recorded?                   |
| -------------------------------------- | -------------------------------------- | ------------------------------------- |
| Migration file import fails            | `run()` rejects                        | No                                    |
| `new MigrationClass()` fails           | `run()` rejects                        | No                                    |
| `instance.up()` throws                 | `run()` rejects                        | No                                    |
| `Schema.build()` has one failed index  | `Schema` warns and continues           | Yes, if `up()` otherwise resolves     |
| Verification inside `up()` throws      | `run()` rejects                        | No                                    |
| Recording insert fails                 | `run()` rejects after `up()` completed | No successful record from that insert |
| `Schema.drop()` inside unused `down()` | Not called by current `run()`          | Not applicable                        |

#### **Key operational rule**

A migration file should throw from `up()` if its required end state is not achieved.

`Schema` alone does not guarantee that.

---

### **12. CI and Review Checklist for Schema Migrations**

These checks do not require adding new RawMongo APIs. They are review rules around the current behavior.

#### **Migration file review checklist**

| Check                                           | Why                                          |
| ----------------------------------------------- | -------------------------------------------- |
| File lives in `./database/migrations`           | That is the runner’s hardcoded path          |
| File ends with `.js`                            | Other extensions are ignored                 |
| Filename has sortable timestamp prefix          | Runner sorts alphabetically                  |
| Default export is constructable                 | Runner calls `new module.default()`          |
| `up()` exists and is async-safe                 | Runner calls `await instance.up()`           |
| `Schema` callback is synchronous                | `Schema` does not await the callback         |
| Important indexes use explicit `name`           | Verification becomes deterministic           |
| Critical migrations verify with `listIndexes()` | Prevents partial success from being recorded |
| Migration does not rely on automatic `down()`   | Current runner does not call rollback logic  |
| DB target is explicit in the run script         | Prevents accidental fallback to `"test"`     |

#### **Callback review checklist**

| Pattern                                               | Status                              |
| ----------------------------------------------------- | ----------------------------------- |
| `table.index('field')`                                | ✅ Good for simple ascending indexes |
| `table.index({ field: -1 }, { name: '...' })`         | ✅ Good for descending/named indexes |
| `table.index('field', { unique: true, name: '...' })` | ✅ Good for named unique indexes     |
| `table.unique('field', { name: '...' })`              | ❌ Extra argument is not consumed    |
| `table.string('field').unique({ name: '...' })`       | ❌ Extra argument is not consumed    |
| `async (table) => { await ... }`                      | ❌ Callback promise is ignored       |

---

### **13. Recommended Deployment Script Template**

This is the cleanest deploy-time wrapper around the current behavior.

```js picker
import { MongoClient, Mongo, Migrator } from '#rawmongo';

const url = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/app';
const dbName = process.env.MONGO_DB || 'app';

const client = new MongoClient(url);

try {
  await client.connect();
  Mongo.setDbName(dbName);

  console.log(`Running RawMongo migrations against database: ${dbName}`);

  await new Migrator(client).run();

  console.log('RawMongo migrations completed.');
} finally {
  await client.close();
}
```

#### **What this template intentionally does**

| Choice                             | Reason                                                  |
| ---------------------------------- | ------------------------------------------------------- |
| Connects before running migrations | Required for `Mongo.table(...)` and `Schema`            |
| Sets DB explicitly                 | Avoids relying only on URI parsing or `"test"` fallback |
| Uses one client                    | Avoids repeated connection/pool setup                   |
| Closes in `finally`                | Cleans up the connection pool                           |

> **Warning**
> Avoid printing full MongoDB URLs if they contain credentials. The template logs only the database name.

---

### **14. Summary**

`Schema` works well in RawMongo migrations when the surrounding workflow respects what the code actually does:

* migration files are executable ESM `.js` files
* the runner sorts filenames alphabetically
* the runner calls only `up()`
* migration records are filename-based
* `batch` is currently always `1`
* migration tracking uses shared `Mongo` state
* `Schema` uses the same shared `Mongo` state
* `Schema` index creation is best-effort unless the migration verifies results

The strongest production workflow is therefore:

```text picker
connect client
    ->
set intended DB explicitly
    ->
run pending migrations
    ->
verify critical schema state
    ->
close client
```

For critical indexes, put verification inside `up()` so that a missing index prevents the migration from being recorded. That is the most reliable way to combine the readability of `Schema` with the operational strictness expected from production migrations.

