---
title:  Main Features
description: Complete production reference for RawMongo Migrator, including migration discovery, pending execution, migration history, Schema integration, deployment workflows, safety practices, and roadmap boundaries.
route: /docs/1.x/rawmongo/migrator/features
---

This page is the production reference for **RawMongo Migrator**, implemented in `src/rawmongo/migration/migrator.js` and designed to work with `src/rawmongo/migration/schema.js`.

RawMongo Migrator gives RawNode applications a repeatable database-change workflow for MongoDB collections and indexes. It discovers timestamped JavaScript migration files, skips files that have already run, executes pending `up()` methods, and records migration history in MongoDB.

```js picker
import { Mongo, Migrator } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });

const migrator = new Migrator(Mongo.client());
await migrator.run();

await Mongo.close();
```

---

### Feature map

| Feature | Current API / behavior |
|---|---|
| Create runner | `new Migrator(client)` |
| Run pending migrations | `migrator.run()` |
| Repository hook | `migrator.ensureRepoExists()` |
| Default migrations path | `./database/migrations` |
| File format | `.js` ESM modules with default-exported migration classes |
| Execution method | `instance.up()` |
| History collection | `migrations` |
| History fields | `migration`, `batch`, `ran_at` |
| Pending detection | `Mongo.table('migrations').pluck('migration')` |
| Ordering | Alphabetical filename sort |
| Schema integration | `Schema.create()`, `Schema.table()`, `Schema.drop()` |
| Blueprint indexes | `index()`, `unique()`, `string().index()`, `string().unique()` |
| RawNode container | `app.resolve('mongo.migrator')`, `app.resolve('mongo.schema')` |

---

### 1. Core purpose

RawMongo Migrator solves one operational problem:

> How do we apply MongoDB collection/index changes consistently across local development, staging, production, and distributed teams?

Without migrations, teams often apply indexes and collection changes manually. That creates drift between environments. RawMongo Migrator turns those changes into committed code.

```txt picker
Manual database change       → repeatable migration file
One-off index command        → Schema.table(...)
Untracked collection setup   → Schema.create(...)
Environment drift            → migrations history collection
```

---

### 2. Migration runner lifecycle

The current `run()` method follows a simple deterministic lifecycle.

```txt picker
migrator.run()
  ├─ ensureRepoExists()
  ├─ read ran migrations from Mongo.table('migrations').pluck('migration')
  ├─ ensure database/migrations directory exists
  ├─ read .js migration files
  ├─ sort filenames alphabetically
  ├─ filter pending files
  ├─ import each pending file
  ├─ instantiate default export
  ├─ await instance.up()
  ├─ record migration in migrations collection
  └─ log completion
```

This gives predictable execution because timestamped files sort in the intended order.

```txt picker
20260427090000_create_users_collection.js
20260427090500_create_sessions_collection.js
20260427091000_create_orders_collection.js
```

---

### 3. Constructor

#### `new Migrator(client)`

```js picker
const migrator = new Migrator(Mongo.client());
```

The current constructor accepts a client-like object and initializes:

```txt picker
this.client
this.db
this.migrationsPath = path.resolve('./database/migrations')
```

#### Recommended standalone usage

```js picker
import { Mongo, Migrator } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });

const migrator = new Migrator(Mongo.client());
await migrator.run();
```

#### Recommended RawNode usage

```js picker
const mongo = app.resolve('mongo');
await mongo.ready();

const migrator = app.resolve('mongo.migrator');
await migrator.run();
```

The RawNode service provider exposes `mongo.migrator` and `mongo.schema` for framework commands, jobs, and administrative workflows.

---

### 4. Running pending migrations

#### `migrator.run()`

Runs every pending migration file.

```js picker
await migrator.run();
```

A migration is considered pending when its filename is not already present in the `migration` field of the `migrations` collection.

#### Current history record

After a migration succeeds, the Migrator records:

```js picker
{
  migration: file,
  batch: 1,
  ran_at: new Date(),
}
```

#### Current no-op behavior

If no pending files exist, the runner logs:

```txt picker
Nothing to migrate.
```

---

### 5. Migration directory

The default path is:

```txt picker
./database/migrations
```

The current runner creates this folder if it does not exist.

#### Recommended layout

```txt picker
database/
└── migrations/
    ├── 20260427090000_create_users_collection.js
    ├── 20260427090500_create_sessions_collection.js
    ├── 20260427091000_create_orders_collection.js
    └── 20260427091500_add_order_reporting_indexes.js
```

#### Filename convention

Use this pattern:

```txt picker
YYYYMMDDHHMMSS_descriptive_name.js
```

Examples:

```txt picker
20260427090000_create_users_collection.js
20260427090500_add_users_tenant_email_unique_index.js
20260427091000_create_audit_logs_collection.js
20260427091500_create_sessions_ttl_index.js
```

---

### 6. Migration class contract

Each migration file should default-export a class.

```js picker
import { Schema } from '#rawmongo';

export default class CreateUsersCollection {
  async up() {
    await Schema.create('users', (collection) => {
      collection.index('email', { unique: true });
      collection.index('created_at');
    });
  }

  async down() {
    await Schema.drop('users');
  }
}
```

#### Required: `up()`

The current Migrator calls `await instance.up()`.

```js picker
async up() {
  await Schema.create('users', (collection) => {
    collection.index('email', { unique: true });
  });
}
```

#### Optional but recommended: `down()`

The current Migrator does not call `down()`. Still include it as documentation and future rollback support.

```js picker
async down() {
  await Schema.drop('users');
}
```

---

### 7. Schema facade integration

RawMongo Schema provides Laravel-inspired collection/index declarations for migrations.

#### `Schema.create(collectionName, callback)`

Creates a blueprint and applies index definitions.

```js picker
await Schema.create('users', (collection) => {
  collection.index('email', { unique: true });
  collection.index('created_at');
});
```

MongoDB creates collections lazily when needed, so `Schema.create()` focuses on applying indexes and making collection setup explicit.

#### `Schema.table(collectionName, callback)`

Modifies an existing collection by applying additional indexes.

```js picker
await Schema.table('users', (collection) => {
  collection.index('last_login_at');
  collection.index({ role: 1, active: 1 });
});
```

#### `Schema.drop(collectionName)`

Drops a collection and ignores missing-namespace errors.

```js picker
await Schema.drop('temporary_imports');
```

---

### 8. Blueprint features

The current `Blueprint` collects index definitions and applies them during `build()`.

#### `index(columns, options)`

```js picker
collection.index('email');
collection.index({ status: 1, created_at: -1 });
collection.index('expires_at', { expireAfterSeconds: 0 });
```

String columns are normalized into ascending index keys:

```js picker
collection.index('email');

// Equivalent to:
collection.index({ email: 1 });
```

#### `unique(columns)`

```js picker
collection.unique('email');
collection.unique({ tenant_id: 1, slug: 1 });
```

#### `string(column).index()`

```js picker
collection.string('role').index();
```

This is a migration-authoring shorthand. It does not create a SQL-style column because MongoDB stores document fields dynamically.

#### `string(column).unique()`

```js picker
collection.string('username').unique();
```

---

### 9. Index recipes

#### Unique email

```js picker
await Schema.table('users', (collection) => {
  collection.index('email', {
    unique: true,
    name: 'users_email_unique',
  });
});
```

#### Compound tenant index

```js picker
await Schema.table('users', (collection) => {
  collection.index(
    { tenant_id: 1, email: 1 },
    { unique: true, name: 'tenant_email_unique' }
  );
});
```

#### TTL index

```js picker
await Schema.create('sessions', (collection) => {
  collection.index('expires_at', {
    expireAfterSeconds: 0,
    name: 'sessions_expire_at_ttl',
  });
});
```

#### Partial index

```js picker
await Schema.table('users', (collection) => {
  collection.index(
    { email: 1 },
    {
      unique: true,
      name: 'active_email_unique',
      partialFilterExpression: {
        deleted_at: { $exists: false },
      },
    }
  );
});
```

#### Sparse index

```js picker
await Schema.table('profiles', (collection) => {
  collection.index('phone', {
    sparse: true,
    name: 'profiles_phone_sparse',
  });
});
```

#### Text index

```js picker
await Schema.table('articles', (collection) => {
  collection.index(
    { title: 'text', body: 'text' },
    { name: 'articles_text_search' }
  );
});
```

---

### 10. Production migration examples

#### Users collection

```js picker
import { Schema } from '#rawmongo';

export default class CreateUsersCollection {
  async up() {
    await Schema.create('users', (collection) => {
      collection.index('email', { unique: true, name: 'users_email_unique' });
      collection.index('created_at', { name: 'users_created_at_idx' });
      collection.index({ role: 1, active: 1 }, { name: 'users_role_active_idx' });
    });
  }

  async down() {
    await Schema.drop('users');
  }
}
```

#### Sessions collection

```js picker
import { Schema } from '#rawmongo';

export default class CreateSessionsCollection {
  async up() {
    await Schema.create('sessions', (collection) => {
      collection.index('expires_at', {
        expireAfterSeconds: 0,
        name: 'sessions_expires_at_ttl',
      });
      collection.index('user_id', { name: 'sessions_user_id_idx' });
    });
  }

  async down() {
    await Schema.drop('sessions');
  }
}
```

#### Orders collection

```js picker
import { Schema } from '#rawmongo';

export default class CreateOrdersCollection {
  async up() {
    await Schema.create('orders', (collection) => {
      collection.index('user_id', { name: 'orders_user_id_idx' });
      collection.index('status', { name: 'orders_status_idx' });
      collection.index({ status: 1, created_at: -1 }, { name: 'orders_status_created_idx' });
      collection.index('checkout_id', { unique: true, name: 'orders_checkout_id_unique' });
    });
  }

  async down() {
    await Schema.drop('orders');
  }
}
```

#### Audit logs

```js picker
import { Schema } from '#rawmongo';

export default class CreateAuditLogsCollection {
  async up() {
    await Schema.create('audit_logs', (collection) => {
      collection.index('actor_id', { name: 'audit_actor_idx' });
      collection.index('action', { name: 'audit_action_idx' });
      collection.index('created_at', { name: 'audit_created_at_idx' });
      collection.index(
        { resource_type: 1, resource_id: 1 },
        { name: 'audit_resource_idx' }
      );
    });
  }

  async down() {
    await Schema.drop('audit_logs');
  }
}
```

---

### 11. Running from a deployment script

```js picker
// scripts/migrate.js
import { Mongo, Migrator } from '#rawmongo';

async function main() {
  await Mongo.connect(process.env.MONGO_URI, {
    dbName: process.env.MONGO_DB || 'app',
    minPoolSize: 1,
    maxPoolSize: 5,
  });

  try {
    const migrator = new Migrator(Mongo.client());
    await migrator.run();
  } finally {
    await Mongo.close();
  }
}

main().catch((error) => {
  console.error('[migrate] failed:', error);
  process.exitCode = 1;
});
```

Use this in CI/CD:

```bash
node scripts/migrate.js
```

---

### 12. Running from a RawNode command

```js picker
export class MigrateCommand {
  static signature = 'mongo:migrate';
  static description = 'Run pending RawMongo migrations';

  constructor(app) {
    this.app = app;
  }

  async handle() {
    const mongo = this.app.resolve('mongo');
    await mongo.ready();

    const migrator = this.app.resolve('mongo.migrator');
    await migrator.run();
  }
}
```

#### With environment safety

```js picker
export class ProductionSafeMigrateCommand {
  constructor(app) {
    this.app = app;
  }

  async handle({ force = false } = {}) {
    const env = process.env.APP_ENV || process.env.NODE_ENV || 'development';

    if (env === 'production' && force !== true) {
      throw new Error('Use --force to run migrations in production.');
    }

    const mongo = this.app.resolve('mongo');
    await mongo.ready();

    await this.app.resolve('mongo.migrator').run();
  }
}
```

---

### 13. Migration history collection

The Migrator stores completed migration filenames in the `migrations` collection.

#### Current history fields

```txt picker
migration  string/date-stamped filename
batch      number, currently simplified to 1
ran_at     Date
```

Example:

```js picker
{
  migration: '20260427090000_create_users_collection.js',
  batch: 1,
  ran_at: ISODate('2026-04-27T09:00:00.000Z')
}
```

#### Query migration history

```js picker
const ran = await Mongo.table('migrations')
  .orderBy('ran_at', 'desc')
  .get();
```

#### Recommended repository index

The current `ensureRepoExists()` is intentionally minimal. For production, a future hardening patch should create a unique index on `migration`.

```js picker
await Mongo.collection('migrations').createIndex(
  { migration: 1 },
  { unique: true, name: 'migrations_migration_unique' }
);
```

---

### 14. Safety rules

#### Keep migrations idempotent where possible

Index creation is naturally safer than destructive data changes. Prefer declarative collection/index changes.

```js picker
await Schema.table('users', (collection) => {
  collection.index('email', { unique: true, name: 'users_email_unique' });
});
```

#### Guard destructive changes

```js picker
export default class DropLegacyCollection {
  async up() {
    const env = process.env.APP_ENV || process.env.NODE_ENV || 'development';

    if (env === 'production') {
      throw new Error('Refusing to drop legacy_collection automatically in production.');
    }

    await Schema.drop('legacy_collection');
  }
}
```

#### Avoid request-path migrations

The current migrator reads migration files from disk and may create indexes. Run it from CLI/deployment workflows, not inside HTTP controllers or middleware.

Recommended contexts:

```txt picker
Release command
CI/CD job
Docker/Kubernetes init step
Manual administrative command
Maintenance task
```

Avoid:

```txt picker
Route handler
Controller action
Middleware
WebSocket event handler
Per-request service constructor
```

---

### 15. Error handling

#### Fail deployment on migration error

```js picker
try {
  await migrator.run();
} catch (error) {
  console.error('[migrations] failed:', error);
  process.exitCode = 1;
}
```

#### Keep migration logs readable

```js picker
export default class AddReportingIndexes {
  async up() {
    console.log('[migration] adding reporting indexes');

    await Schema.table('orders', (collection) => {
      collection.index({ status: 1, created_at: -1 }, { name: 'orders_reporting_idx' });
    });
  }
}
```

#### Avoid swallowing critical errors

The `Schema` blueprint currently logs failed index creation warnings inside `build()`. For critical production indexes, prefer verifying after migration:

```js picker
const indexes = await Mongo.collection('users').listIndexes();
const names = indexes.map((index) => index.name);

if (!names.includes('users_email_unique')) {
  throw new Error('Expected users_email_unique index was not created.');
}
```

---

### 16. Production runbook

#### Before running migrations

- Confirm the target `MONGO_URI` and database name.
- Back up production data before destructive changes.
- Review every migration file included in the release.
- Confirm index names and uniqueness constraints.
- Confirm migration file timestamps are correctly ordered.
- Confirm no migration depends on a collection/index created later.

#### During migration execution

- Run migrations once per deployment wave.
- Run from an administrative process, not from app request traffic.
- Capture logs.
- Fail deployment on thrown errors.
- Avoid running multiple migration processes concurrently unless repository locking is added.

#### After migrations

- Check migration history.
- Verify critical indexes exist.
- Verify application health checks.
- Run smoke tests for endpoints that depend on new collections/indexes.

---

### 17. Observability patterns

#### Log pending migrations

The current runner logs pending counts and file names. In future hardening, expose structured hooks for:

```txt picker
migration:started
migration:succeeded
migration:failed
migration:skipped
migration:repository:ready
```

#### Add command-level timing

```js picker
const startedAt = performance.now();
await migrator.run();
console.log(`Migrations completed in ${Math.round(performance.now() - startedAt)}ms`);
```

#### Record deploy metadata

A production extension could record:

```js picker
{
  migration: file,
  batch,
  ran_at: new Date(),
  app_version: process.env.APP_VERSION,
  node_id: process.env.NODE_ID,
  commit_sha: process.env.GIT_SHA,
}
```

---

### 18. Security guidance

#### Protect credentials

Use environment variables or RawNode config. Never hard-code production credentials in migration files.

```bash
MONGO_URI=mongodb://user:password@db.example.com:27017/app?authSource=admin
MONGO_DB=app
```

#### Limit database privileges

The migration runner should use credentials with permission to create/drop collections and create indexes only when needed.

For normal application runtime, consider separate lower-privilege credentials.

#### Review destructive migrations

Destructive changes include:

```txt picker
Schema.drop(...)
collection.drop(...)
deleteMany(...)
renameCollection(...)
collMod changes
large updateMany(...)
```

Require manual review for these changes in production.

---

### 19. Performance guidance

#### Index builds can be expensive

Creating indexes on large collections can consume CPU, memory, disk, and replication bandwidth. Schedule heavy index migrations carefully.

```js picker
await Schema.table('orders', (collection) => {
  collection.index({ status: 1, created_at: -1 }, { name: 'orders_status_created_idx' });
});
```

#### Keep migrations focused

Prefer multiple small migrations over one large unclear file.

```txt picker
Good:
20260427090000_create_orders_collection.js
20260427090500_add_orders_reporting_indexes.js
20260427091000_add_orders_ttl_archive_index.js

Avoid:
20260427090000_massive_everything_migration.js
```

#### Do not perform unbounded data rewrites casually

If a migration must update many documents, use chunked patterns and deployment windows.

```js picker
let processed = 0;

await Mongo.table('users')
  .whereNull('normalized_email')
  .chunkById(500, async (users) => {
    for (const user of users) {
      await Mongo.collection('users').updateOne(
        { _id: user._id },
        { $set: { normalized_email: user.email?.toLowerCase?.() || null } }
      );
      processed++;
    }
  });

console.log('normalized users:', processed);
```

---

### 20. Current implementation notes

#### Implemented now

```txt picker
Migrator.constructor(client)
Migrator.run()
Migrator.ensureRepoExists()
Schema.create(collectionName, callback)
Schema.table(collectionName, callback)
Schema.drop(collectionName)
Blueprint.index(columns, options)
Blueprint.unique(columns)
Blueprint.string(column).index()
Blueprint.string(column).unique()
```

#### Current boundaries

| Boundary | Meaning |
|---|---|
| No rollback runner yet | `down()` is a convention, not currently executed by `Migrator.run()`. |
| Batch is simplified | Completed migration records currently use `batch: 1`. |
| Repository setup is minimal | `ensureRepoExists()` does not currently create a unique index. |
| Filesystem work happens during migration execution | Run migrations in CLI/deployment contexts, not hot request paths. |
| No distributed lock yet | Avoid concurrent migration runners until repository locking is added. |

---

### 21. Recommended future hardening

The current Migrator is a strong foundation. For a fully enterprise migration subsystem, add:

| Feature | Why it matters |
|---|---|
| `status()` | Show ran and pending migrations. |
| `rollback(steps)` | Execute `down()` for recent migrations. |
| `fresh()` | Drop and rerun development databases. |
| `reset()` | Roll back all migrations. |
| Batch calculation | Group migrations per deployment run. |
| Repository unique index | Prevent duplicate migration records. |
| Migration lock | Prevent concurrent migration runners. |
| `make:migration` CLI | Generate timestamped migration files. |
| Async filesystem APIs | Keep the runner aligned with RawNode non-blocking philosophy. |
| Structured events | Emit metrics/logging for migration observability. |

---

### 22. API reference

#### `Migrator`

```txt picker
new Migrator(client)
```

Creates a migration runner.

```txt picker
migrator.run()
```

Runs all pending migrations.

```txt picker
migrator.ensureRepoExists()
```

Repository initialization hook. The current implementation is intentionally minimal.

#### `Schema`

```txt picker
Schema.create(collectionName, callback)
```

Creates a blueprint and applies index definitions.

```txt picker
Schema.table(collectionName, callback)
```

Applies index definitions to an existing collection.

```txt picker
Schema.drop(collectionName)
```

Drops a collection and ignores missing namespace errors.

#### `Blueprint`

```txt picker
blueprint.index(columns, options)
blueprint.unique(columns)
blueprint.string(column).index()
blueprint.string(column).unique()
```

Collects index definitions and applies them through RawMongo collection index creation.

---

### 23. Practical checklist

Use this checklist before publishing a migration:

```txt picker
[ ] File name starts with YYYYMMDDHHMMSS.
[ ] File default-exports a class.
[ ] Class has an async up() method.
[ ] Class has a documented down() method where practical.
[ ] Critical indexes have explicit names.
[ ] Destructive operations are guarded.
[ ] Large collection indexes are planned for an appropriate deployment window.
[ ] Migration has been tested locally.
[ ] Migration has been tested against staging data.
[ ] Production credentials and database names are verified.
```

---

### 24. Summary

RawMongo Migrator gives RawNode teams a disciplined way to evolve MongoDB-backed applications.

It is currently focused on the most important production path:

```txt picker
Discover pending migrations → run up() → record history
```

Paired with `Schema`, it gives you a clean, Laravel-inspired way to manage MongoDB collection and index changes while staying RawNode-native, ESM-first, and deployment-friendly.
