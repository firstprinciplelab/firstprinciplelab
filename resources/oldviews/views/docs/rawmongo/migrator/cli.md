---
title: CLI
description: CHAPTER 18 — Building Thin CLI Wrappers Around Migrator
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: CLI
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`Migrator` does **not** ship with a command-line interface. The module exports a class, and the caller is responsible for constructing a client, connecting it, creating the migrator, optionally setting `migrationsPath`, running it, and closing the client. This chapter shows how to build small, source-accurate CLI wrappers **around** the existing API without inventing new `Migrator` behavior.

---

### **1. What This Chapter Covers**

This chapter documents userland wrapper patterns for:

* running migrations from a script,
* checking pending migrations without executing them,
* inspecting applied migration rows,
* verifying repository/index hardening,
* safely exiting with useful process codes,
* avoiding wrapper designs that imply unsupported `Migrator` features.

> **Warning**
> These examples are **not built-in RawMongo commands**. They are application scripts that use RawMongo’s exported APIs.

---

### **2. CLI Boundary: Built-In vs Userland**

| Capability                        | Built into `Migrator`? |          Safe userland wrapper? | Notes                                                                    |
| --------------------------------- | ---------------------: | ------------------------------: | ------------------------------------------------------------------------ |
| Run all pending migrations        | ✅ Yes, through `run()` |                           ✅ Yes | Wrapper can call `await migrator.run()`                                  |
| Preview pending files             |                   ❌ No |                           ✅ Yes | Wrapper can reproduce the same file/repo diff                            |
| Show applied rows                 |                   ❌ No |                           ✅ Yes | Wrapper can query `Mongo.table('migrations')`                            |
| Set migration folder from CLI arg |     ❌ No formal option |                           ✅ Yes | Wrapper can assign `migrator.migrationsPath`                             |
| Roll back migrations              |                   ❌ No |                  ⚠️ Manual only | Wrapper must import files and call `down()` itself                       |
| Real batches                      |                   ❌ No |       ⚠️ Requires fork/subclass | Base rows always use `batch: 1`                                          |
| Locking                           |                   ❌ No |        ⚠️ External pattern only | Wrapper can implement a separate lock collection                         |
| Checksums                         |                   ❌ No | ⚠️ Requires repository redesign | Not compatible with base filename-only contract unless planned carefully |

The safest CLI design is thin: expose what `Migrator` actually does, and make everything else explicitly read-only, manual, or application-defined.

---

### **3. Recommended Script Layout**

A simple project can place migration scripts under:

```text picker
scripts/
  rawmongo-migrate.js

database/
  migrations/
    20260101090000_create_users.js
    20260101100000_add_email_index.js
```

The wrapper should use environment variables or your application config to build the MongoDB URL. `Migrator` itself does not parse environment variables.

```bash
MONGO_URL="mongodb://127.0.0.1:27017/my_app" node scripts/rawmongo-migrate.js run
MONGO_URL="mongodb://127.0.0.1:27017/my_app" node scripts/rawmongo-migrate.js status
MONGO_URL="mongodb://127.0.0.1:27017/my_app" node scripts/rawmongo-migrate.js history
```

---

### **4. Minimal `run` Script**

This is the smallest useful CLI wrapper.

```js picker
// scripts/migrate-run.js
import path from 'node:path';
import { MongoClient, Migrator } from '#rawmongo';

const url = process.env.MONGO_URL;

if (!url) {
  throw new Error('MONGO_URL is required');
}

const client = new MongoClient(url);

try {
  await client.connect();

  const migrator = new Migrator(client);
  migrator.migrationsPath = path.resolve('./database/migrations');

  await migrator.run();
} finally {
  await client.close();
}
```

Run it:

```bash
MONGO_URL="mongodb://127.0.0.1:27017/my_app" node scripts/migrate-run.js
```

#### **Why this wrapper is source-accurate**

It preserves the base module’s real lifecycle:

1. create `MongoClient`,
2. connect it,
3. construct `Migrator` with the client,
4. optionally assign `migrationsPath`,
5. call `run()`,
6. close the client outside the migrator.

> **Tip**
> Keep migration execution in a dedicated script or deployment step. Do not hide it inside request handling.

---

### **5. Multi-Command Wrapper**

The following wrapper supports three conservative commands:

| Command   | Behavior                                       |
| --------- | ---------------------------------------------- |
| `run`     | Runs base `Migrator.run()`                     |
| `status`  | Prints files, applied names, and pending names |
| `history` | Prints repository rows                         |

It does **not** implement rollback, real batches, locking, or checksums.

```js picker
// scripts/rawmongo-migrate.js
import fs from 'node:fs';
import path from 'node:path';
import { MongoClient, Mongo, Migrator } from '#rawmongo';

const command = process.argv[2] || 'run';
const migrationsPath = path.resolve(process.argv[3] || './database/migrations');
const url = process.env.MONGO_URL;

if (!url) {
  console.error('MONGO_URL is required');
  process.exitCode = 1;
  process.exit();
}

const client = new MongoClient(url);

function readMigrationFiles(dir) {
  if (!fs.existsSync(dir)) return [];

  return fs.readdirSync(dir)
    .filter((file) => file.endsWith('.js'))
    .sort();
}

async function getAppliedNames() {
  return Mongo.table('migrations').pluck('migration');
}

async function status() {
  const files = readMigrationFiles(migrationsPath);
  const applied = await getAppliedNames();
  const pending = files.filter((file) => !applied.includes(file));

  console.log('Migration path:', migrationsPath);
  console.log('Files:', files.length);
  console.log('Applied:', applied.length);
  console.log('Pending:', pending.length);

  if (pending.length > 0) {
    console.log('\nPending files:');
    for (const file of pending) {
      console.log(`- ${file}`);
    }
  }
}

async function history() {
  const rows = await Mongo.table('migrations')
    .orderBy('migration', 'asc')
    .get();

  if (rows.length === 0) {
    console.log('No migration rows found.');
    return;
  }

  for (const row of rows) {
    console.log(`${row.migration} | batch=${row.batch} | ran_at=${row.ran_at}`);
  }
}

async function run() {
  const migrator = new Migrator(client);
  migrator.migrationsPath = migrationsPath;

  await migrator.run();
}

try {
  await client.connect();

  if (command === 'run') {
    await run();
  } else if (command === 'status') {
    await status();
  } else if (command === 'history') {
    await history();
  } else {
    console.error(`Unknown command: ${command}`);
    console.error('Usage: node scripts/rawmongo-migrate.js [run|status|history] [migrationsPath]');
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await client.close();
}
```

#### **Example usage**

```bash
MONGO_URL="mongodb://127.0.0.1:27017/my_app" node scripts/rawmongo-migrate.js status
```

```bash
MONGO_URL="mongodb://127.0.0.1:27017/my_app" node scripts/rawmongo-migrate.js run
```

```bash
MONGO_URL="mongodb://127.0.0.1:27017/my_app" node scripts/rawmongo-migrate.js history
```

> **Note**
> The `status` command above is intentionally read-only. Unlike `Migrator.run()`, it does not create the migration directory if it is missing.

---

### **6. Source-Accurate `status` Logic**

A status command should use the same pending calculation as `Migrator.run()`:

```js picker
const applied = await Mongo.table('migrations').pluck('migration');

const files = fs.readdirSync(migrationsPath)
  .filter((file) => file.endsWith('.js'))
  .sort();

const pending = files.filter((file) => !applied.includes(file));
```

That reproduces the base contract:

* repository identity is filename-only,
* only `.js` files are considered,
* order is lexical,
* pending means “file exists but filename is absent from repository history.”

#### **What `status` cannot prove**

A status command cannot prove that applied migrations actually produced their intended effects. It only compares filenames against repository rows.

For stronger verification, inspect real database state:

```js picker
const indexes = await Mongo.collection('users').listIndexes();
console.log(indexes);
```

---

### **7. Exit-Code Strategy**

A CLI wrapper should return non-zero on errors so CI/CD can stop safely.

| Situation                                   | Recommended exit code | Reason                      |
| ------------------------------------------- | --------------------: | --------------------------- |
| Migrations completed successfully           |                   `0` | Deployment may continue     |
| No pending migrations                       |                   `0` | This is a successful no-op  |
| Missing `MONGO_URL`                         |              non-zero | Configuration error         |
| Unknown command                             |              non-zero | Operator/script error       |
| Migration import/constructor/`up()` failure |              non-zero | `Migrator.run()` rejected   |
| Repository query failure                    |              non-zero | State cannot be trusted     |
| History/status command succeeds             |                   `0` | Read-only command completed |

`Migrator.run()` itself does not set process exit codes. The wrapper owns that behavior.

```js picker
try {
  await migrator.run();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
```

---

### **8. CI/CD Integration Pattern**

A deployment pipeline can use the wrapper as a gate:

```bash
set -e

MONGO_URL="$PROD_MONGO_URL" node scripts/rawmongo-migrate.js status
MONGO_URL="$PROD_MONGO_URL" node scripts/rawmongo-migrate.js run
MONGO_URL="$PROD_MONGO_URL" node scripts/rawmongo-migrate.js history
```

#### **Safer production posture**

For production, prefer:

1. run migrations in a single dedicated job,
2. block application rollout if the job fails,
3. do not run the same migration job from every app instance,
4. inspect critical indexes after migration if they matter to correctness.

> **Warning**
> A process-level CLI wrapper does not automatically add cross-process locking. If two deployment jobs run at the same time, base `Migrator` still has no built-in coordination.

---

### **9. Optional Repository Hardening Command**

A wrapper may provide an explicit hardening command that creates a unique index on `migrations.migration`.

This is not part of `Migrator` itself, but it uses public collection APIs.

```js picker
async function ensureRepositoryIndex() {
  const repo = Mongo.collection('migrations');
  const indexes = await repo.listIndexes();

  const hasMigrationIndex = indexes.some((index) => {
    return index.name === 'migration_1';
  });

  if (hasMigrationIndex) {
    console.log('Repository index migration_1 already exists.');
    return;
  }

  await repo.createIndex({ migration: 1 }, { unique: true });
  console.log('Created unique index on migrations.migration.');
}
```

Add it to the command switch:

```js picker
if (command === 'ensure-repo-index') {
  await ensureRepositoryIndex();
}
```

#### **Precondition**

Check for duplicate repository rows before creating the unique index. If duplicates already exist, index creation may fail.

```js picker
async function findDuplicateMigrationRows() {
  const rows = await Mongo.collection('migrations').find({}).toArray();
  const groups = new Map();

  for (const row of rows) {
    const list = groups.get(row.migration) || [];
    list.push(row);
    groups.set(row.migration, list);
  }

  return [...groups.entries()]
    .filter(([, rows]) => rows.length > 1)
    .map(([migration, rows]) => ({ migration, count: rows.length }));
}
```

> **Warning**
> Do not make a hardening command silently delete duplicates. Report them and let an operator decide how to repair the repository.

---

### **10. Optional `verify` Command Pattern**

A generic `verify` command can check repository hygiene without knowing application-specific collection/index expectations.

```js picker
async function verifyRepository() {
  const files = readMigrationFiles(migrationsPath);
  const rows = await Mongo.table('migrations').get();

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

  console.log('Migration path:', migrationsPath);
  console.log('Repository rows:', rows.length);
  console.log('Pending files:', pending.length);
  console.log('Rows whose files are missing:', missingFiles.length);
  console.log('Duplicate migration names:', duplicateNames.length);

  if (pending.length) {
    console.log('\nPending:');
    pending.forEach((file) => console.log(`- ${file}`));
  }

  if (missingFiles.length) {
    console.log('\nRepository rows with no matching file:');
    missingFiles.forEach((file) => console.log(`- ${file}`));
  }

  if (duplicateNames.length) {
    console.log('\nDuplicate migration rows:');
    duplicateNames.forEach((file) => console.log(`- ${file}`));
  }

  if (duplicateNames.length > 0) {
    process.exitCode = 1;
  }
}
```

#### **What this verifies**

* repository rows can be read,
* migration folder can be scanned,
* pending state can be computed,
* duplicate repository names are visible,
* repository rows referencing missing files are visible.

#### **What this does not verify**

It does not verify application-specific effects such as:

* `users.email` index exists,
* `sessions.expires_at` TTL index exists,
* backfilled fields are complete,
* old collections were dropped.

Those checks belong in project-specific verification scripts.

---

### **11. Avoid Building a Fake Rollback CLI**

A rollback command may be tempting:

```bash
node scripts/rawmongo-migrate.js rollback
```

But base `Migrator` has no rollback mechanism. It never calls `down()`, never computes batches, and never stores meaningful batch numbers beyond `batch: 1`.

#### **Unsafe assumptions to avoid**

| Assumption                              | Why it is wrong                           |
| --------------------------------------- | ----------------------------------------- |
| “Rollback last batch”                   | Base rows always use `batch: 1`           |
| “Every migration has `down()`”          | The runner does not require it            |
| “Calling `down()` restores data safely” | Some migrations are lossy or irreversible |
| “Repository row deletion is rollback”   | It only changes pending detection         |

#### **Safer alternative**

If a release needs to reverse a bad migration, prefer one of these:

| Need                       | Safer pattern                                                       |
| -------------------------- | ------------------------------------------------------------------- |
| Undo a schema/index change | Write a new forward migration                                       |
| Repair bad data            | Write a targeted correction migration                               |
| Manually call `down()`     | Do it in an operator-reviewed script that names one file explicitly |
| Remove a repository row    | Do it only after verifying actual database state                    |

> **Warning**
> A CLI wrapper should not imply rollback support that the module does not provide.

---

### **12. Avoid Running CLI Wrappers From Every App Instance**

A common mistake is to place migration execution inside application startup for every running instance.

```js picker
// Risky in horizontally scaled apps
await new Migrator(client).run();
startHttpServer();
```

This can cause concurrent migrator runs when multiple instances start together.

#### **Safer deployment model**

```text picker
deploy job:
  node scripts/rawmongo-migrate.js run

then:
  start or roll application instances
```

#### **Why this matters**

Base `Migrator` reads applied filenames once, computes pending files, and then executes that list. It does not claim a migration before running it and does not lock the repository.

---

### **13. Wrapper Design Checklist**

Before adding a CLI wrapper to a RawMongo project, verify:

| Check                                                                  | Good answer |
| ---------------------------------------------------------------------- | ----------- |
| Does the wrapper connect the client before calling `run()`?            | Yes         |
| Does it close the client in `finally`?                                 | Yes         |
| Does it pass a real `MongoClient` into `new Migrator(client)`?         | Yes         |
| Does it set `migrationsPath` explicitly when needed?                   | Yes         |
| Does `status` use the same filename diff as base `run()`?              | Yes         |
| Does it avoid pretending rollback exists?                              | Yes         |
| Does it return non-zero on failure?                                    | Yes         |
| Does production run it as one dedicated job per target DB?             | Yes         |
| Does repository hardening check duplicates first?                      | Yes         |
| Does verification distinguish repository state from actual DB effects? | Yes         |

---

### **14. Chapter Summary**

A good RawMongo migration CLI should be a thin operational shell around the real `Migrator` contract. Let `Migrator.run()` do what it actually does: scan one folder, run pending `.js` files in lexical order, and record successful filenames in `migrations`. Put everything else in clearly labeled wrapper commands: `status` for read-only pending checks, `history` for repository inspection, `verify` for repository hygiene, and optional hardening for repository indexes.

The main rule is simple: do not make the CLI imply features the module does not have. There is no built-in rollback, no real batch system, no checksum validation, and no lock. A wrapper can help operators run the module safely, but it should not hide those boundaries.


