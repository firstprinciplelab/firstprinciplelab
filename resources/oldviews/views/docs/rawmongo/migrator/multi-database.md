---
title: Multi-Database
description: CHAPTER 19 — Multi-Database, Multi-Tenant & Monorepo Migration Patterns
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: Multi-Database
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`Migrator` can be used in multi-database and monorepo projects, but it does not provide a first-class multi-tenant orchestration layer. The shipped module runs one migration folder against the database selected by RawMongo’s global `Mongo` wiring. That means multi-database workflows must be explicit: connect the correct client, set the correct database binding, choose the correct `migrationsPath`, run one target at a time, and avoid filename collisions across folders that share the same repository collection.

---

### **1. What “Multi-Target” Means for This Module**

`Migrator` has no formal concept of:

* tenants,
* workspaces,
* deployment groups,
* modules,
* packages,
* environments,
* database aliases,
* migration namespaces.

It only knows:

```text picker
one migrationsPath
one global Mongo repository path
one migrations collection
one filename-based pending set
one serial loop
```

That makes multi-target usage possible, but only through external orchestration.

### **1.1 The core invariant**

For each target database, the runner effectively performs:

```text picker
target database
  └─ migrations collection
       └─ filenames already applied

target folder
  └─ top-level .js migration files

pending = files not present in targetDatabase.migrations.migration
```

So a multi-database system is just many repetitions of the same single-database run.

---

### **2. Decision Matrix**

| Scenario                                | Safe pattern                                                | Main risk                                            |
| --------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------- |
| One app, one DB, one migration folder   | Standard `new Migrator(client).run()`                       | Low                                                  |
| One app, one DB, many migration folders | Run folders sequentially; keep basenames globally unique    | Filename collisions                                  |
| One app, many DBs, one shared folder    | Connect or bind each DB explicitly; run one DB at a time    | Global `Mongo` state drift                           |
| Many tenants, one DB per tenant         | Loop tenants with explicit DB binding                       | Accidentally writing repository rows to the wrong DB |
| Many packages in a monorepo             | Give each package a folder and unique filename prefix       | Same basename across packages                        |
| CI matrix with disposable DBs           | Use isolated DB names and drop each DB before run           | Tests sharing global RawMongo state                  |
| Provider-managed app                    | Use `manager.client()` and explicit `connect()` / `ready()` | Provider helper mismatch around `mongo.migrator`     |

> **Warning**
> The module does not namespace repository rows by folder. If multiple folders target the same database, repository identity is still only the basename stored in `migration`.

---

### **3. Single Database, Multiple Migration Folders**

Use this when a monorepo has several packages but they all deploy into the same database.

```text picker
packages/
  core/database/migrations/
    20260101090000_core_create_users.js

  billing/database/migrations/
    20260101100000_billing_create_invoices.js

  analytics/database/migrations/
    20260101110000_analytics_create_events.js
```

Run each folder sequentially:

```js picker
import path from 'node:path';
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app_main');
await client.connect();

try {
  const folders = [
    './packages/core/database/migrations',
    './packages/billing/database/migrations',
    './packages/analytics/database/migrations'
  ];

  for (const folder of folders) {
    const migrator = new Migrator(client);
    migrator.migrationsPath = path.resolve(folder);

    await migrator.run();
  }
} finally {
  await client.close();
}
```

#### **Why this works**

Each `Migrator` instance scans a different folder, but all repository rows land in the same target database’s `migrations` collection.

#### **Critical filename rule**

Because the repository row stores only:

```js picker
{
  migration: file,
  batch: 1,
  ran_at: new Date()
}
```

these two files collide if they target the same database:

```text picker
packages/core/database/migrations/20260101090000_init.js
packages/billing/database/migrations/20260101090000_init.js
```

Use unique basenames:

```text picker
20260101090000_core_init.js
20260101090000_billing_init.js
```

> **Tip**
> In monorepos, prefix migration names with the package or domain name after the timestamp. That keeps lexical ordering and repository identity clear.

---

### **4. Multiple Databases, One Migration Folder**

Use this when several databases must receive the same schema changes.

```text picker
database/
  migrations/
    20260101090000_create_users.js
    20260101100000_add_email_index.js
```

A conservative loop creates one client per target database and runs the same folder against each database.

```js picker
import path from 'node:path';
import { MongoClient, Migrator } from '#rawmongo';

const databases = [
  'tenant_alpha',
  'tenant_beta',
  'tenant_gamma'
];

for (const dbName of databases) {
  const client = new MongoClient(`mongodb://127.0.0.1:27017/${dbName}`);
  await client.connect();

  try {
    const migrator = new Migrator(client);
    migrator.migrationsPath = path.resolve('./database/migrations');

    console.log(`Running migrations for ${dbName}`);
    await migrator.run();
  } finally {
    await client.close();
  }
}
```

#### **Why this is safer than reusing one global connection**

`MongoClient.connect()` wires global `Mongo` and `Model` state. A simple one-client-at-a-time loop keeps the active global binding aligned with the currently running target.

> **Warning**
> Avoid running these target databases in parallel in the same process unless you replace the base repository path with a client-bound migrator. The base `run()` path uses shared global `Mongo` state.

---

### **5. Multiple Databases with One Shared Client**

If one `MongoClient` is connected to a server and you want to run migrations across several database names, you must update the global DB name before each run because base `Migrator.run()` uses `Mongo.table('migrations')`.

```js picker
import path from 'node:path';
import { MongoClient, Mongo, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/admin');
await client.connect();

try {
  const targets = ['tenant_alpha', 'tenant_beta', 'tenant_gamma'];

  for (const dbName of targets) {
    Mongo.setClient(client);
    Mongo.setDbName(dbName);

    const migrator = new Migrator(client);
    migrator.migrationsPath = path.resolve('./database/migrations');

    console.log(`Running migrations for ${dbName}`);
    await migrator.run();
  }
} finally {
  await client.close();
}
```

#### **Operational constraints**

This pattern is acceptable only when:

* runs are sequential,
* no other code in the process is using `Mongo` concurrently,
* every migration file also uses the same `Mongo` facade path,
* you understand that global DB state changes between iterations.

> **Warning**
> Do not use this pattern inside a long-lived app process that may also serve requests. Changing `Mongo.setDbName(...)` changes shared global state.

---

### **6. Safer Client-Bound Multi-Database Runner**

For stronger isolation, use a `Migrator` subclass whose repository access is bound to the target database explicitly.

```js picker
import fs from 'node:fs';
import path from 'node:path';
import { MongoClient, Migrator } from '#rawmongo';

class DbBoundMigrator extends Migrator {
  constructor(client, dbName) {
    super(client);
    this.targetDbName = dbName;
  }

  repo() {
    return this.client.db(this.targetDbName).collection('migrations');
  }

  async ensureRepoExists() {
    await this.repo().createIndex({ migration: 1 }, { unique: true });
  }

  async run() {
    await this.ensureRepoExists();

    const ran = await this.repo().pluck('migration');

    if (!fs.existsSync(this.migrationsPath)) {
      fs.mkdirSync(this.migrationsPath, { recursive: true });
    }

    const files = fs.readdirSync(this.migrationsPath)
      .filter((file) => file.endsWith('.js'))
      .sort();

    const pending = files.filter((file) => !ran.includes(file));

    if (pending.length === 0) {
      console.log('Nothing to migrate.');
      return;
    }

    console.log(`Found ${pending.length} pending migrations.`);

    for (const file of pending) {
      console.log(`Migrating: ${file}`);

      const mod = await import(path.join(this.migrationsPath, file));
      const MigrationClass = mod.default;
      const instance = new MigrationClass();

      await instance.up();

      await this.repo().insertOne({
        migration: file,
        batch: 1,
        ran_at: new Date()
      });

      console.log(`Migrated:  ${file}`);
    }
  }
}
```

Use it sequentially:

```js picker
const client = new MongoClient('mongodb://127.0.0.1:27017/admin');
await client.connect();

try {
  for (const dbName of ['tenant_alpha', 'tenant_beta', 'tenant_gamma']) {
    const migrator = new DbBoundMigrator(client, dbName);
    migrator.migrationsPath = path.resolve('./database/migrations');

    await migrator.run();
  }
} finally {
  await client.close();
}
```

#### **What this improves**

| Concern               | Base `Migrator`      | `DbBoundMigrator`                    |
| --------------------- | -------------------- | ------------------------------------ |
| Repository DB binding | Global `Mongo` state | Explicit `dbName`                    |
| Repository hardening  | No-op by default     | Unique index in `ensureRepoExists()` |
| Multi-target clarity  | External convention  | Constructor-level target name        |

#### **What this does not solve**

Migration files that import and use `Mongo` or `Schema` still follow global `Mongo` wiring. To make the entire migration fully DB-bound, the migration body must also use explicit client/database access or an injected convention you define.

> **Warning**
> Binding the repository explicitly is only half of the problem. The migration’s `up()` method must also mutate the same target database.

---

### **7. Tenant-Specific Migration Files**

Some systems need both shared migrations and tenant-specific migrations.

One safe folder layout is:

```text picker
database/
  migrations/
    shared/
      20260101090000_shared_create_users.js
      20260101100000_shared_add_email_index.js

    tenants/
      alpha/
        20260101110000_alpha_seed_plan.js

      beta/
        20260101110000_beta_seed_plan.js
```

Run shared first, then tenant-specific:

```js picker
import path from 'node:path';
import { MongoClient, Mongo, Migrator } from '#rawmongo';

const tenants = [
  {
    db: 'tenant_alpha',
    folder: './database/migrations/tenants/alpha'
  },
  {
    db: 'tenant_beta',
    folder: './database/migrations/tenants/beta'
  }
];

for (const tenant of tenants) {
  const client = new MongoClient(`mongodb://127.0.0.1:27017/${tenant.db}`);
  await client.connect();

  try {
    const shared = new Migrator(client);
    shared.migrationsPath = path.resolve('./database/migrations/shared');
    await shared.run();

    const specific = new Migrator(client);
    specific.migrationsPath = path.resolve(tenant.folder);
    await specific.run();
  } finally {
    await client.close();
  }
}
```

#### **Important naming rule**

Even though shared and tenant-specific files live in different folders, each tenant database stores all applied names in one `migrations` collection. Avoid duplicate basenames between shared and tenant-specific folders.

Good:

```text picker
20260101110000_alpha_seed_plan.js
20260101110000_beta_seed_plan.js
```

Risky:

```text picker
20260101110000_seed_plan.js
```

---

### **8. Environment-Specific Migrations**

Environment-specific migrations are usually a warning sign. A migration history should generally describe the database schema, not a deployment environment.

Still, some safe cases exist:

| Case                               |                   Reasonable? | Example                                 |
| ---------------------------------- | ----------------------------: | --------------------------------------- |
| Test-only fixture setup            |                           Yes | Seed fake users in a disposable DB      |
| Development-only sample data       |              Yes, if isolated | Local demo records                      |
| Production-only schema change      |                    Usually no | Schema should not diverge silently      |
| Environment-specific indexes       |                    Usually no | App behavior may diverge by environment |
| One-time data repair in production | Use a named forward migration | Keep it explicit and auditable          |

#### **Safer layout**

```text picker
database/
  migrations/
    20260101090000_create_users.js

test/
  fixtures/
    migrations/
      20260101000000_seed_test_users.js
```

Run test fixtures only in disposable test databases:

```js picker
const migrator = new Migrator(client);
migrator.migrationsPath = path.resolve('./test/fixtures/migrations');

await migrator.run();
```

> **Warning**
> Do not point production at development or test migration folders. `Migrator` executes pending `.js` files as trusted code.

---

### **9. Monorepo Governance Rules**

For large repositories, enforce rules before migration files reach deployment.

### **9.1 Basename uniqueness check**

Because repository identity is filename-only, enforce basename uniqueness across every migration folder that targets the same database.

```js picker
import fs from 'node:fs';
import path from 'node:path';

const folders = [
  './packages/core/database/migrations',
  './packages/billing/database/migrations',
  './packages/analytics/database/migrations'
];

const seen = new Map();

for (const folder of folders) {
  const absolute = path.resolve(folder);

  if (!fs.existsSync(absolute)) continue;

  const files = fs.readdirSync(absolute)
    .filter((file) => file.endsWith('.js'));

  for (const file of files) {
    const previous = seen.get(file);

    if (previous) {
      throw new Error(
        `Duplicate migration basename: ${file}\n` +
        `- ${previous}\n` +
        `- ${absolute}`
      );
    }

    seen.set(file, absolute);
  }
}

console.log('Migration basenames are unique.');
```

### **9.2 Filename format check**

The runner does not parse timestamps, but your repository can enforce a convention.

```js picker
const validName = /^\d{14}_[a-z0-9_]+\.js$/;

for (const file of seen.keys()) {
  if (!validName.test(file)) {
    throw new Error(`Invalid migration filename: ${file}`);
  }
}
```

Good:

```text picker
20260101090000_billing_create_invoices.js
```

Bad:

```text picker
create_invoices.js
2026-01-01-create-invoices.js
migration.js
```

### **9.3 Root-folder hygiene check**

The runner treats every top-level `.js` file in the migration folder as executable migration code. Do not put helpers there.

Preferred:

```text picker
database/
  migrations/
    20260101090000_create_users.js

  migration_helpers/
    index-definitions.js
```

Risky:

```text picker
database/
  migrations/
    20260101090000_create_users.js
    index-definitions.js
```

---

### **10. Multi-Target Status Report**

A read-only status script can preview pending migrations for many databases.

```js picker
import fs from 'node:fs';
import path from 'node:path';
import { MongoClient, Mongo } from '#rawmongo';

const migrationsPath = path.resolve('./database/migrations');

function filesForFolder(folder) {
  if (!fs.existsSync(folder)) return [];

  return fs.readdirSync(folder)
    .filter((file) => file.endsWith('.js'))
    .sort();
}

const files = filesForFolder(migrationsPath);

const targets = [
  'tenant_alpha',
  'tenant_beta',
  'tenant_gamma'
];

for (const dbName of targets) {
  const client = new MongoClient(`mongodb://127.0.0.1:27017/${dbName}`);
  await client.connect();

  try {
    const applied = await Mongo.table('migrations').pluck('migration');
    const pending = files.filter((file) => !applied.includes(file));

    console.log({
      database: dbName,
      files: files.length,
      applied: applied.length,
      pending
    });
  } finally {
    await client.close();
  }
}
```

#### **What this report means**

For each database:

* `files` is the count of local `.js` migration files,
* `applied` is the count of repository filenames,
* `pending` is the exact set the base migrator would try to run.

#### **What it does not mean**

It does not prove:

* indexes exist,
* collections exist,
* data backfills completed,
* repository rows match real database effects.

Those checks require application-specific verification.

---

### **11. Avoiding Global-State Drift**

RawMongo’s base `Migrator` depends on global `Mongo` wiring. This is manageable in simple scripts and risky in long-lived multi-target processes.

### **11.1 Safe enough**

```js picker
for (const dbName of dbNames) {
  const client = new MongoClient(`mongodb://127.0.0.1:27017/${dbName}`);
  await client.connect();

  try {
    await new Migrator(client).run();
  } finally {
    await client.close();
  }
}
```

Each loop iteration connects, wires globals, runs, and closes.

### **11.2 Risky**

```js picker
await Promise.all(dbNames.map(async (dbName) => {
  Mongo.setDbName(dbName);
  await new Migrator(sharedClient).run();
}));
```

This mutates shared global DB state concurrently. The base migrator is not designed for that.

### **11.3 Safer alternative**

Run targets sequentially, or use isolated worker processes where each process handles exactly one database target.

```bash
MONGO_URL="mongodb://127.0.0.1:27017/tenant_alpha" node scripts/rawmongo-migrate.js run
MONGO_URL="mongodb://127.0.0.1:27017/tenant_beta" node scripts/rawmongo-migrate.js run
MONGO_URL="mongodb://127.0.0.1:27017/tenant_gamma" node scripts/rawmongo-migrate.js run
```

> **Tip**
> The simplest isolation boundary is a separate process per target database.

---

### **12. Recommended Naming Schemes**

### **12.1 Single app**

```text picker
20260101090000_create_users.js
20260101100000_add_email_index.js
```

### **12.2 Monorepo package prefix**

```text picker
20260101090000_core_create_users.js
20260101100000_billing_create_invoices.js
20260101110000_analytics_create_events.js
```

### **12.3 Tenant-specific prefix**

```text picker
20260101090000_shared_create_users.js
20260101100000_alpha_seed_plan.js
20260101100000_beta_seed_plan.js
```

### **12.4 Repair migration**

```text picker
20260102090000_repair_user_status_backfill.js
```

Use a new forward migration for repairs instead of editing an already applied migration file.

---

### **13. Multi-Target Anti-Patterns**

| Anti-pattern                                                                           | Why it is unsafe                                                        |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Running many tenant migrations concurrently in one process with `Mongo.setDbName(...)` | Global DB state is shared                                               |
| Reusing the same basename in multiple folders for one database                         | Repository identity is basename-only                                    |
| Treating folder path as part of migration identity                                     | The repository does not store folder path                               |
| Running migrations from every app instance at startup                                  | No cross-process lock is built in                                       |
| Mixing tenant-specific migration files into a shared folder without naming discipline  | Easy to run tenant-only changes against all tenants                     |
| Editing old shared migrations after some tenants already ran them                      | Applied state is filename-only; edits are not detected                  |
| Assuming `migrator.db` controls repository writes                                      | Base `run()` uses `Mongo.table('migrations')`                           |
| Using provider `mongo.migrator` without verifying or patching constructor alignment    | The helper passes a `Db`, while `Migrator` expects a client-like object |

---

### **14. Multi-Target Deployment Checklist**

| Check                                                                 | Good answer                                    |
| --------------------------------------------------------------------- | ---------------------------------------------- |
| Is each target database run isolated or sequential?                   | Yes                                            |
| Does each run connect or bind the intended DB before `run()`?         | Yes                                            |
| Is `migrationsPath` set explicitly for each folder?                   | Yes                                            |
| Are basenames unique across all folders sharing one DB?               | Yes                                            |
| Are shared migrations run before tenant-specific migrations?          | Yes, when tenant files depend on shared schema |
| Are test/dev fixture migrations isolated from production folders?     | Yes                                            |
| Does the deployment avoid mutating global `Mongo` state concurrently? | Yes                                            |
| Does the repository have a unique index on `migration` where needed?  | Yes                                            |
| Are actual DB effects verified for critical migrations?               | Yes                                            |
| Are repairs written as new forward migrations?                        | Yes                                            |

---

### **15. Chapter Summary**

`Migrator` can support multi-database, multi-tenant, and monorepo workflows, but only when the surrounding orchestration is explicit. The module itself remains single-target: one folder, one repository collection, one filename-based pending set, and one serial run loop.

The safest multi-target posture is:

* run one target database at a time,
* prefer separate processes or separate connected clients for isolation,
* set `migrationsPath` deliberately,
* keep migration basenames globally unique per repository collection,
* avoid concurrent mutation of global `Mongo` state,
* and verify real database effects separately from repository rows.


