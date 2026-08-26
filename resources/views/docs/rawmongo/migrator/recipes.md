---
title: Recipes
description: CHAPTER 4 — Recipes, Deployment Patterns & Manual Workflows*
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: Recipes
---
*(Production-Grade, Enterprise-Level Documentation)*

---


This chapter turns the module’s behavior into practical, copy/paste-ready workflows. Every recipe below is based on behavior that the code actually implements today. When a pattern goes beyond the formal `Migrator` API, it is labeled clearly.

### **1. Recipe Indexss**

| #  | Recipe                                                            | Stability                    | Best for                                          |
| --- | ----------------------------------------------------------------- | ---------------------------- | ------------------------------------------------- |
| 1  | Run migrations in a dedicated deployment script                   | ✅ Confirmed                 | CI/CD, release hooks, one-shot deploy steps       |
| 2  | Use a non-default migration folder                                | ✅ Confirmed                 | Monorepos, modular apps, package-local migrations |
| 3  | Force migrations to run against a specific database               | ✅ Confirmed                 | Multi-DB apps, tenant-specific runs               |
| 4  | Preview pending migrations without executing them                 | ⚠️ Manual workflow           | Dry-run style inspection                          |
| 5  | Inspect applied migration history                                 | ✅ Confirmed                 | Auditing, debugging, deploy verification          |
| 6  | Protect the repository with a unique index                        | ⚠️ Extension hook            | Hardening against duplicate migration records     |
| 7  | Re-run exactly one migration file                                 | ⚠️ Manual workflow           | Repairing a bad repository record or safe rerun   |
| 8  | Reset a test database and rebuild from migrations                 | ✅ Confirmed                 | Integration tests, fixture rebuilds               |
| 9  | Run multiple migration folders in sequence                        | ⚠️ Manual workflow           | Multi-module systems                              |
| 10 | Choose between `Schema` and direct `Mongo` inside migration files | ✅ Confirmed                 | Index migrations and failure semantics            |
| 11 | Manually roll back one migration file                             | 🧪 Not built into `Migrator` | Emergency/manual rollback workflows               |

#### **Stability legend**

* ✅ **Confirmed** — uses the exported API exactly as implemented
* ⚠️ **Extension hook / manual workflow** — uses exposed behavior, but not a dedicated high-level API
* 🧪 **Not built into `Migrator`** — possible with the current code, but outside the official runner flow

---

### **2. Recipe 1 — Run Migrations in a Dedicated Deployment Script**

Use this when migrations are a standalone deploy step rather than part of a long-lived app process.

```js picker
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');

try {
  await client.connect();

  const migrator = new Migrator(client);
  await migrator.run();
} finally {
  await client.close();
}
```

#### **Why this pattern works**

* `MongoClient.connect()` wires the global `Mongo` facade automatically.
* `Migrator.run()` can then resolve `Mongo.table('migrations')`.
* The script exits cleanly after migration work is complete.

> **Tip**
> This is the simplest production-safe shape when migrations run in CI/CD, a release job, or a one-time deployment hook.

> **Warning**
> The module itself does not coordinate concurrent runners. Run one migrator process per target database at a time.

---

### **3. Recipe 2 — Use a Non-Default Migration Folder**

By default, `Migrator` resolves its folder to `./database/migrations` at construction time. Override `migrationsPath` when your migrations live elsewhere.

```js picker
import path from 'node:path';
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrator = new Migrator(client);
migrator.migrationsPath = path.resolve('./packages/billing/database/migrations');

await migrator.run();
await client.close();
```

#### **Use this when**

* you keep migrations near each module/package,
* you are in a monorepo,
* you want separate folders for app domains.

#### **Important details**

* `run()` scans only the folder stored in `migrationsPath`
* only top-level files ending in `.js` are considered
* the directory is created automatically if it does not exist

> **Note**
> Changing `migrationsPath` changes file discovery only. It does **not** change the repository collection name or the target database.

---

### **4. Recipe 3 — Force Migrations to Run Against a Specific Database**

Because `run()` uses `Mongo.table('migrations')`, the effective target database comes from the global `Mongo`/`Model` wiring, not from `migrator.db`.

```js picker
import { MongoClient, Mongo, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017');
await client.connect();

// Override the database used by Mongo.table(...)
Mongo.setClient(client);
Mongo.setDbName('tenant_alpha');

const migrator = new Migrator(client);
await migrator.run();

await client.close();
```

#### **Why this matters**

The constructor does this:

```js picker
this.db = client.db('test');
```

But `run()` does this:

```js picker
Mongo.table('migrations')
```

So the real migration target is whichever DB name `Mongo` resolves at runtime.

#### **Use this when**

* the connection URL does not include a database name,
* you want to point the runner at a different DB without changing the URL,
* you need a per-tenant or per-environment override.

> **Warning**
> Reassigning `migrator.db` will not redirect `run()`. Use `Mongo.setDbName(...)` or a connection string with the correct default DB.

---

### **5. Recipe 4 — Preview Pending Migrations Without Executing Them**

`Migrator` has no built-in dry-run mode, but you can reproduce its pending-file calculation directly.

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
  .filter((f) => f.endsWith('.js'))
  .sort();

const pending = files.filter((f) => !ran.includes(f));

console.log('Applied:', ran);
console.log('Pending:', pending);

await client.close();
```

#### **What this mirrors exactly**

This script follows the same logic that `run()` uses for:

* repository lookup,
* folder creation,
* `.js` filtering,
* lexical sorting,
* pending calculation.

#### **Use this when**

* you want a deploy preview,
* you are debugging “why is this file pending?”,
* you want to verify migration ordering before execution.

> **Tip**
> Because pending detection is filename-based, renamed files will appear pending even if their contents are old.

---

### **6. Recipe 5 — Inspect Applied Migration History**

The migration repository is just a MongoDB collection. You can read it directly through the query builder.

```js picker
import { MongoClient, Mongo } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const rows = await Mongo.table('migrations')
  .orderBy('ran_at', 'desc')
  .get();

for (const row of rows) {
  console.log(`${row.migration} | batch=${row.batch} | ran_at=${row.ran_at}`);
}

await client.close();
```

#### **Useful variants**

Get only filenames:

```js picker
const names = await Mongo.table('migrations').pluck('migration');
console.log(names);
```

Count repository rows:

```js picker
const count = await Mongo.table('migrations').count();
console.log(count);
```

#### **Use this when**

* you want to verify what actually ran,
* you need to inspect `batch` and `ran_at`,
* you are auditing deploy state after a migration run.

> **Note**
> In the current implementation, every inserted row uses `batch: 1`. The field exists, but it is not a real batch counter.

---

### **7. Recipe 6 — Protect the Repository with a Unique Index**

`ensureRepoExists()` is empty by default, but it is the natural place to harden the `migrations` repository.

```js picker
import { MongoClient, Mongo, Migrator } from '#rawmongo';

class SafeMigrator extends Migrator {
  async ensureRepoExists() {
    await Mongo.collection('migrations').createIndex(
      { migration: 1 },
      { unique: true }
    );
  }
}

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrator = new SafeMigrator(client);
await migrator.run();

await client.close();
```

#### **Why this helps**

It protects the repository from duplicate rows for the same filename.

#### **What happens on failure**

Because `run()` awaits `ensureRepoExists()` before anything else:

* a repository/index error stops the migration run immediately,
* pending files are not executed after that failure.

#### **Use this when**

* multiple deploy paths might touch the same repository,
* you want stronger protection around migration history,
* you treat filename uniqueness as a hard invariant.

> **Warning**
> If duplicate rows already exist, creating a unique index may fail before any pending migrations run.

---

### **8. Recipe 7 — Re-Run Exactly One Migration File**

Since pending detection is based only on the presence of a filename in the `migrations` collection, you can make one file pending again by deleting its repository row.

```js picker
import { MongoClient, Mongo, Migrator } from '#rawmongo';

const file = '20260101090000_add_sessions_index.js';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

await Mongo.table('migrations')
  .where('migration', file)
  .delete();

const migrator = new Migrator(client);
await migrator.run();

await client.close();
```

#### **Why this works**

`run()` computes:

```js picker
const pending = files.filter(f => !ran.includes(f));
```

So once the filename is removed from `ran`, the file becomes pending again.

#### **Use this when**

* the repository record is wrong,
* the migration is safe to run again,
* you are recovering from a prior bookkeeping issue.

> **Warning**
> `run()` will execute **all** currently pending files, not just the one you removed. If later files are also pending, they will run too.

> **Warning**
> Only do this when the migration’s `up()` logic is safe to repeat, or after resetting the database state appropriately.

---

### **9. Recipe 8 — Reset a Test Database and Rebuild from Migrations**

This is a clean testing pattern when you want the whole schema rebuilt from migration files.

```js picker
import path from 'node:path';
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/rawmongo_test');
await client.connect();

await client.db().dropDatabase();

const migrator = new Migrator(client);
migrator.migrationsPath = path.resolve('./test/fixtures/migrations');

await migrator.run();
await client.close();
```

#### **Why this works**

Dropping the database removes:

* application collections,
* the `migrations` repository collection,
* all previously recorded migration rows.

That makes every migration file pending again.

#### **Use this when**

* running integration tests,
* rebuilding disposable environments,
* verifying that migrations can bootstrap an empty database from scratch.

> **Tip**
> Put test migrations in a dedicated folder so you do not accidentally run application migrations against disposable test databases unless that is intentional.

---

### **10. Recipe 9 — Run Multiple Migration Folders in Sequence**

`Migrator` handles one folder at a time. If your application has multiple migration roots, run them sequentially.

```js picker
import path from 'node:path';
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const folders = [
  path.resolve('./database/migrations/core'),
  path.resolve('./database/migrations/billing'),
  path.resolve('./database/migrations/analytics')
];

for (const folder of folders) {
  const migrator = new Migrator(client);
  migrator.migrationsPath = folder;
  await migrator.run();
}

await client.close();
```

#### **Use this when**

* different modules own their own migration directories,
* you want ordered domain-by-domain execution,
* you are composing multiple packages into one app.

#### **Critical naming rule**

The repository tracks only the filename, not the folder path. That means this is unsafe:

```text
core/20260101000000_init.js
billing/20260101000000_init.js
```

In the same database, both files have the same logical identity from the repository’s point of view.

> **Warning**
> If two folders contain the same filename, the second one may be skipped after the first is recorded.

> **Tip**
> Use globally unique filenames across all migration folders that share one target database.

---

### **11. Recipe 10 — Choose Between `Schema` and Direct `Mongo` Inside Migration Files**

This is the most important migration-authoring choice around `Migrator`, because it changes failure behavior.

#### **10A. Concise index-oriented migration with `Schema`**

```js picker
import { Schema } from '#rawmongo';

export default class CreateSessionsTable {
  async up() {
    await Schema.create('sessions', (table) => {
      table.index('expires_at', { expireAfterSeconds: 0 });
    });
  }

  async down() {
    await Schema.drop('sessions');
  }
}
```

#### **What `Schema` gives you**

* concise migration file syntax,
* index-building helpers,
* Laravel-like `create()` / `table()` structure.

#### **Important `Schema` behavior in this codebase**

`Schema.create()` and `Schema.table()` build indexes through `Blueprint.build()`. That has two important consequences:

1. `Schema.create()` does **not** explicitly call `createCollection()`
2. index creation errors are caught and logged with `console.warn(...)`, not rethrown

#### **What that means operationally**

If your migration only uses `Schema.create()` or `Schema.table()`:

* index creation may auto-create the collection if indexes are actually built,
* but a failed index creation may only log a warning,
* so `Migrator.run()` may still record the migration as applied unless some other part of `up()` throws.

> **Warning**
> If your callback adds no indexes, `Schema.create()` does not explicitly create the collection in the current implementation.

#### **10B. Fail hard on index errors with direct `Mongo`**

Use direct collection/index APIs when a failed index must stop the migration run.

```js picker
import { Mongo } from '#rawmongo';

export default class AddUniqueEmailIndex {
  async up() {
    await Mongo.collection('users').createIndex(
      { email: 1 },
      { unique: true }
    );
  }
}
```

#### **Why this is stricter**

The direct driver-style path does not add the warning-and-continue behavior that `Schema` uses in `Blueprint.build()`.

#### **Use direct `Mongo` when**

* index creation must abort the migration on failure,
* you want raw collection/index semantics,
* you do not want index errors downgraded to warnings.

---

### **12. Recipe 11 — Manually Roll Back One Migration File**

`Migrator` has no built-in rollback command. If a migration file defines `down()`, you can call it manually.

```js picker
import path from 'node:path';
import { MongoClient, Mongo } from '#rawmongo';

const file = '20260101090000_create_users.js';
const migrationsPath = path.resolve('./database/migrations');

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const mod = await import(path.join(migrationsPath, file));
const Migration = mod.default;
const instance = new Migration();

if (typeof instance.down !== 'function') {
  throw new Error(`${file} does not implement down()`);
}

await instance.down();

await Mongo.table('migrations')
  .where('migration', file)
  .delete();

await client.close();
```

#### **What this does**

* loads the migration file manually,
* constructs the default-exported class,
* calls `down()`,
* removes the filename from the repository.

#### **Use this when**

* you need a one-off rollback,
* the migration file actually implements `down()`,
* you understand that this is outside the official `Migrator` API.

> **Warning**
> This is a manual workflow, not a built-in `Migrator` command.

> **Warning**
> The runner itself never calls `down()`. A migration file may define it, but rollback orchestration is your responsibility.

---

### **13. Practical Authoring Rules for Migration Files**

These rules fall directly out of the module’s execution model.

#### **Use lexically sortable filenames**

Good:

```text
20260101090000_create_users.js
20260101100000_add_email_index.js
20260102120000_seed_roles.js
```

Less predictable across teams:

```text
create_users.js
add_index.js
migration_final.js
```

#### **Keep filenames stable after they run**

Because the repository key is the filename:

* editing a file in place does **not** make it pending again
* renaming a file **does** make it look new

#### **Prefer idempotent or safely repeatable `up()` logic**

This is especially important because:

* success recording happens after `up()`
* there is no automatic rollback
* there is no transaction wrapper in `Migrator`

#### **Use one runner at a time per database**

The module does not implement locking or coordination.

---

### **14. Chapter Summary**

`Migrator` is small, but it supports a useful set of repeatable workflows once you understand its real control surfaces:

* use `MongoClient.connect()` to wire the runtime correctly,
* override `migrationsPath` when folder layout differs,
* preview pending files manually when you need a dry-run-like check,
* harden the repository through `ensureRepoExists()`,
* remember that the repository key is the filename only,
* choose `Schema` for convenience or direct `Mongo` calls for stricter failure propagation,
* treat rollback as a manual workflow unless you build higher-level tooling around it.

