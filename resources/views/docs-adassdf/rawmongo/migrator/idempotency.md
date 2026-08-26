---
title: Idempotency
description: CHAPTER 17 — Idempotency, Concurrency & Failure-Safe Migration Design
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: Idempotency
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter focuses on the safest way to write and operate RawMongo migrations under the shipped `Migrator` behavior. The module runs pending files serially inside one process, but it does not provide cross-process locking, transactions, rollback orchestration, checksums, or automatic repository hardening. Safe production usage therefore depends on authoring migrations that tolerate retries and on running only one migrator per target database unless you add external coordination.

### **1. Source-Proven Safety Boundaries**

`Migrator.run()` has a deterministic sequence:

```text picker
read applied filenames
scan .js files
compute pending filenames
for each pending file:
  import file
  instantiate default export
  await up()
  insert repository row
```

The key safety boundaries follow directly from that order.

| Boundary                          | Confirmed behavior                               | Safety implication                                                                             |
| --------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Execution inside one `run()` call | Serial `for...of` loop with `await`              | One process does not run multiple pending files in parallel                                    |
| Repository read timing            | Applied filenames are read once before the loop  | A second process can change repository state after this process has already computed `pending` |
| Success marker timing             | Repository row is inserted after `up()` resolves | Failed or partially failed migrations remain pending                                           |
| Failure handling                  | No internal `try/catch` around each file         | First uncaught failure rejects `run()` and stops later files                                   |
| Repository uniqueness             | No unique index created by default               | Duplicate rows are possible unless you harden the repository                                   |
| Transaction use                   | No session or transaction started by `Migrator`  | Migration side effects and repository insert are not atomic together                           |

> **Warning**
> The shipped module is serial, but it is not globally coordinated. “Serial” only means one `run()` loop executes one file at a time inside one JavaScript process.

---

### **2. Idempotency Means “Safe to Retry After Partial Progress”**

A migration is idempotent enough for this runner when rerunning `up()` after partial progress does not corrupt state, duplicate data, or fail unnecessarily.

This matters because this sequence can happen:

```text picker
up() creates an index
up() updates documents
repository insert fails
next run still sees the file as pending
up() runs again
```

The runner cannot know whether the prior `up()` already changed the database. It only knows whether the filename is present in `migrations`.

### **2.1 Good idempotency targets**

| Migration type         | Safe retry strategy                                                                                                    |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Create index           | Check existing indexes first, or rely on a deterministic `createIndex` that can be repeated safely in your environment |
| Backfill missing field | Filter only documents where the field is missing or null                                                               |
| Insert seed/config row | Use a stable key and update/upsert behavior when available                                                             |
| Rename or copy data    | Guard with source/target field checks                                                                                  |
| Drop object            | Treat missing object as already complete only if that is acceptable                                                    |
| Repository repair      | Verify actual DB state before inserting or deleting repository rows                                                    |

---

### **3. Idempotent Index Migration**

Use direct `Mongo.collection(...)` when an index is critical and failure should abort the run. Guarding with `listIndexes()` makes the migration explicit and easy to retry.

```js picker
import { Mongo } from '#rawmongo';

export default class AddUsersEmailIndex {
  async up() {
    const users = Mongo.collection('users');
    const indexes = await users.listIndexes();

    const exists = indexes.some((index) => {
      return index.name === 'email_1';
    });

    if (exists) return;

    await users.createIndex(
      { email: 1 },
      { unique: true }
    );
  }

  async down() {
    const users = Mongo.collection('users');
    const indexes = await users.listIndexes();

    const exists = indexes.some((index) => {
      return index.name === 'email_1';
    });

    if (!exists) return;

    await users.dropIndex('email_1');
  }
}
```

#### **Why this fits `Migrator`**

* `up()` can be called again without blindly redoing work.
* Critical index failure is not hidden behind `Schema`’s warning-only behavior.
* `down()` is still manual, but it is safe to call in a controlled recovery workflow.

> **Note**
> `Migrator.run()` does not call `down()`. The `down()` method is included only for manual rollback tooling or operator-run scripts.

---

### **4. Idempotent Backfill Migration**

For data backfills, avoid unbounded updates that rewrite already-migrated documents. Filter only the records that still need the change.

```js picker
import { Mongo } from '#rawmongo';

export default class BackfillUserStatus {
  async up() {
    await Mongo.table('users')
      .whereNull('status')
      .update({ status: 'active' });
  }
}
```

#### **Why this fits `Migrator`**

The builder’s `update(data)` path applies `$set` to every document matching the current filter. A narrow filter such as `whereNull('status')` keeps the migration repeatable: once documents are updated, they no longer match the retry filter.

#### **Less safe version**

```js picker
await Mongo.table('users').update({ status: 'active' });
```

That updates every document matched by the current builder filter. With the default empty filter, that means every document in the collection.

> **Warning**
> A retry-safe backfill should usually have a filter that gets smaller after each successful pass.

---

### **5. Idempotent Collection Cleanup**

For cleanup migrations, treat “already gone” as success only when that is truly safe for the operation.

```js picker
import { Schema } from '#rawmongo';

export default class DropLegacySessions {
  async up() {
    await Schema.drop('legacy_sessions');
  }
}
```

`Schema.drop(collectionName)` catches an error whose message includes `ns not found` and returns. Other errors are rethrown. That makes it useful for cleanup where a missing collection should not block a retry.

> **Warning**
> Do not use tolerant cleanup as a substitute for understanding whether the collection is safe to remove. The code tolerates a missing namespace; it does not validate business safety.

---

### **6. Concurrency Risk Model**

`Migrator` does not lock the repository or claim a migration before running it. It reads all applied filenames once, computes `pending`, and then executes that list.

That means two processes can race:

```text picker
Process A reads ran = []
Process B reads ran = []
Process A runs 20260101000000_init.js
Process B runs 20260101000000_init.js
Process A inserts repository row
Process B inserts repository row or fails if a unique index exists
```

### **6.1 What serial execution does protect**

| Risk                                                            | Protected by base `Migrator`? | Why                                 |
| --------------------------------------------------------------- | ----------------------------: | ----------------------------------- |
| Two files running at once in the same `run()` call              |                           Yes | Single `for...of` loop with `await` |
| Later file running after earlier file fails in the same process |                           Yes | Failure rejects and stops the loop  |
| Two separate processes running the same file                    |                            No | No lock or claim step               |
| Duplicate repository rows                                       |                            No | No unique index by default          |
| Repository row and migration effects being atomic together      |                            No | No transaction envelope             |

### **6.2 Practical rule**

Run only one migrator process per target database unless you add a lock, a unique repository index, and retry-aware migration bodies.

---

### **7. Repository Hardening for Safer Concurrency**

The lowest-risk hardening step is a unique index on `migrations.migration`.

```js picker
import { Mongo, Migrator } from '#rawmongo';

class IndexedMigrator extends Migrator {
  async ensureRepoExists() {
    await Mongo.collection('migrations').createIndex(
      { migration: 1 },
      { unique: true }
    );
  }
}
```

#### **What this improves**

| Concern                     | Effect                                          |
| --------------------------- | ----------------------------------------------- |
| Duplicate repository rows   | Prevents duplicates after the index exists      |
| Accidental double-recording | Second insert for the same filename should fail |
| Repository hygiene          | Makes filename uniqueness enforceable           |

#### **What this does not solve**

| Concern                    | Still unsolved                                                                   |
| -------------------------- | -------------------------------------------------------------------------------- |
| Double execution of `up()` | Another process may already be running the same file before either insert occurs |
| Atomic migration + record  | `up()` and repository insert still happen separately                             |
| Safe retry                 | Migration body still needs to be idempotent                                      |

> **Warning**
> A unique index protects the repository record. It does not stop two processes from executing the same migration body before the first one records success.

---

### **8. Optional External Lock Pattern**

The base module does not include a lock. If your deployment environment can accidentally launch multiple migrators, add coordination outside `Migrator`.

The example below is an application-level pattern, not a built-in RawMongo API.

```js picker
import { MongoClient, Mongo, Migrator } from '#rawmongo';

async function acquireMigrationLock(owner) {
  const locks = Mongo.collection('migration_locks');

  try {
    await locks.createIndex({ name: 1 }, { unique: true });
  } catch {
    // Existing index or index race can be handled by the insert path below.
  }

  await locks.insertOne({
    name: 'rawmongo:migrator',
    owner,
    acquired_at: new Date()
  });
}

async function releaseMigrationLock(owner) {
  await Mongo.collection('migration_locks').deleteOne({
    name: 'rawmongo:migrator',
    owner
  });
}

const owner = `${process.pid}:${Date.now()}`;
const client = new MongoClient(process.env.MONGO_URL);

await client.connect();

try {
  await acquireMigrationLock(owner);

  const migrator = new Migrator(client);
  await migrator.run();
} finally {
  await releaseMigrationLock(owner);
  await client.close();
}
```

#### **Important limitations**

This pattern is intentionally simple. It does not implement:

* lease expiration,
* heartbeat renewal,
* stale-lock takeover,
* crash-safe cleanup,
* transaction-backed lock release.

It is useful as a deployment guard when the environment is already well controlled. It is not a distributed lock framework.

> **Tip**
> Even with a lock, keep migrations idempotent. Locks reduce concurrency risk; they do not remove partial-failure risk.

---

### **9. Failure-Safe Migration Authoring Checklist**

Use this checklist before committing a migration file.

| Check                                                                      | Good answer                                     |
| -------------------------------------------------------------------------- | ----------------------------------------------- |
| Does the file default-export a constructible class?                        | Yes                                             |
| Does all database mutation happen inside `up()`?                           | Yes                                             |
| Can `up()` run twice without corrupting state?                             | Yes, or the deployment runbook explains why not |
| Does the migration narrow updates with filters?                            | Yes                                             |
| Are critical indexes created through fail-fast direct collection calls?    | Yes                                             |
| Does the migration avoid depending on constructor arguments?               | Yes                                             |
| Does the file name stay stable after release?                              | Yes                                             |
| Is the basename unique across all migration folders targeting the same DB? | Yes                                             |
| Is any manual `down()` safe and honest about data loss?                    | Yes, or omitted deliberately                    |

---

### **10. Partial-Failure Playbooks**

### **10.1 `up()` failed before completing**

Symptoms:

```text picker
Migrating: 20260101090000_backfill_user_status.js
```

No `Migrated:` line appears.

Likely state:

* the repository row was not inserted,
* some side effects may or may not exist,
* later files did not run.

Safe response:

1. inspect the target collection or indexes,
2. make the migration repeatable if needed,
3. rerun `Migrator`.

Do **not** insert a repository row unless the intended final state is already present.

### **10.2 `up()` completed, but repository insert failed**

Symptoms:

* migration side effects are visible,
* file is still pending on the next run.

Likely state:

* the database may match the intended target state,
* the `migrations` collection does not contain the filename.

Safe response:

```js picker
const file = '20260101090000_add_email_index.js';

const indexes = await Mongo.collection('users').listIndexes();
const hasIndex = indexes.some((idx) => idx.name === 'email_1');

if (!hasIndex) {
  throw new Error('Refusing to backfill repository row: index is missing');
}

await Mongo.table('migrations').insert({
  migration: file,
  batch: 1,
  ran_at: new Date()
});
```

### **10.3 Repository row exists, but effect is missing**

Symptoms:

* `Migrator.run()` skips the file,
* expected collection/index/data state is absent.

Likely state:

* the repository is ahead of the actual database.

Safe response:

1. identify why the effect is missing,
2. apply the missing effect manually or write a new forward migration,
3. avoid editing old applied files in place.

> **Warning**
> Deleting the repository row and rerunning the old file may be unsafe if later migrations already depend on the current state.

---

### **11. Anti-Patterns for This Runner**

| Anti-pattern                                                    | Why it is unsafe with shipped `Migrator`                       |
| --------------------------------------------------------------- | -------------------------------------------------------------- |
| Assuming “serial” means “cluster-safe”                          | Serial execution is only local to one process                  |
| Running migrators from every app instance on startup            | No built-in lock prevents duplicate execution                  |
| Writing migrations that fail if work is already done            | Partial failures can cause retries                             |
| Marking rows manually before verifying DB state                 | The runner will skip files whose effects may be missing        |
| Clearing the entire `migrations` collection in production       | Every file becomes pending again                               |
| Renaming files to force reruns                                  | Filename is identity; renames confuse history                  |
| Using `Schema` for critical indexes without checking logs/state | `Schema` warns on index failure and continues                  |
| Mixing hard-coded DB targets inside migration bodies            | Repository and side effects can drift into different databases |

---

### **12. Recommended Production Pattern**

A conservative production migration job should look like this:

```js picker
import path from 'node:path';
import { MongoClient, Mongo, Migrator } from '#rawmongo';

class ProductionMigrator extends Migrator {
  async ensureRepoExists() {
    await Mongo.collection('migrations').createIndex(
      { migration: 1 },
      { unique: true }
    );
  }
}

const client = new MongoClient(process.env.MONGO_URL);

try {
  await client.connect();

  const migrator = new ProductionMigrator(client);
  migrator.migrationsPath = path.resolve('./database/migrations');

  await migrator.run();
} finally {
  await client.close();
}
```

#### **Operational assumptions**

This pattern assumes:

* one migration job per target database,
* stable migration filenames,
* idempotent migration bodies,
* explicit repository uniqueness,
* caller-owned connection shutdown.

It does not pretend to provide:

* rollback orchestration,
* cluster-wide locking,
* migration checksums,
* atomic migration + repository writes.

---

### **13. Chapter Summary**

`Migrator` is predictable because it is simple, but safe operation depends on respecting its boundaries. It runs one pending file at a time in one process, records success after `up()`, and uses filename membership in the `migrations` collection as the only applied-state signal. It does not coordinate multiple processes, does not wrap migrations in transactions, and does not verify that a repository row matches actual database state.

The safest production posture is:

* write retry-tolerant `up()` methods,
* run one migrator per target database,
* add a unique index on `migrations.migration`,
* avoid provider or startup patterns that launch concurrent runs,
* and repair repository rows only after verifying real database effects.


