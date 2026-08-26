---
title: RawMongo Migrator
description: Migration execution, state machine, idempotency, CLI operation, multi-database strategy, and governance for RawMongo.
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: RawMongo Migrator
route: /docs/1.x/rawmongo/migrator
---


**RawMongo Migrator** is the migration runner for RawMongo. It gives RawNode applications a clean, predictable way to apply MongoDB collection and index changes from timestamped migration files, while keeping migration logic in version-controlled JavaScript classes.

Use it when your database structure must evolve safely across teams, deployments, environments, and releases.

```js picker
// database/migrations/20260427090000_create_users_collection.js
import { Schema } from '#rawmongo';

export default class CreateUsersCollection {
  async up() {
    await Schema.create('users', (collection) => {
      collection.index('email', { unique: true });
      collection.index('created_at');
      collection.string('role').index();
    });
  }

  async down() {
    await Schema.drop('users');
  }
}
```

```js picker
// scripts/migrate.js
import { Mongo, Migrator } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });

const migrator = new Migrator(Mongo.client());
await migrator.run();

await Mongo.close();
```

RawMongo Migrator is built for a practical MongoDB reality: most application schema work is collection lifecycle, indexes, TTL indexes, uniqueness, search-oriented fields, audit collections, session collections, editor/document collections, and migration history. It gives those changes a repeatable deployment workflow instead of leaving them as one-off scripts.

---

### Definition

**Migrator** is a RawMongo class that discovers JavaScript migration files from `database/migrations`, checks which files have already run, executes pending migration classes in sorted order, and records completed migrations in a MongoDB `migrations` collection.

The current Migrator implementation performs these steps:

```txt picker
1. Ensure migration repository access.
2. Read the list of already-ran migration filenames from Mongo.table('migrations').pluck('migration').
3. Ensure ./database/migrations exists.
4. Read all .js files from the migration directory.
5. Sort migration files alphabetically.
6. Filter out already-ran files.
7. Dynamically import each pending migration.
8. Instantiate its default export.
9. Execute instance.up().
10. Insert a migration record with migration, batch, and ran_at.
```

Because migration files are sorted alphabetically, timestamp prefixes become the ordering system:

```txt picker
database/migrations/
├── 20260427090000_create_users_collection.js
├── 20260427090500_create_sessions_collection.js
└── 20260427091000_create_editor_documents_collection.js
```

---

### Why RawMongo Migrator

RawMongo Migrator is built for teams that want MongoDB database changes to be **repeatable, reviewable, deployable, and framework-native**.

#### Strongest selling points

| Capability | What it gives you |
|---|---|
| **Version-controlled database changes** | Store collection/index changes beside application code. |
| **Timestamped execution order** | Run migrations predictably through filename sorting. |
| **Pending-only execution** | Already-ran migration files are skipped through the `migrations` collection. |
| **Laravel-inspired migration classes** | Use simple `up()` and optional `down()` methods. |
| **Schema facade integration** | Create collections and indexes with `Schema.create()`, `Schema.table()`, and `Schema.drop()`. |
| **MongoDB-native index options** | Create unique, compound, TTL, sparse, partial, and named indexes through RawMongo collection indexes. |
| **RawNode container access** | Resolve `mongo.migrator` and `mongo.schema` inside framework commands, jobs, or providers. |
| **Deploy-friendly workflow** | Run migrations in CI/CD, release scripts, containers, or administrative commands. |
| **No dependency stack** | Built using RawMongo primitives and Node.js platform APIs. |
| **Clear migration history** | Store `migration`, `batch`, and `ran_at` in MongoDB for auditability. |

---

### The shortest useful example

#### Create a migration file

```js picker
// database/migrations/20260427090000_create_sessions_collection.js
import { Schema } from '#rawmongo';

export default class CreateSessionsCollection {
  async up() {
    await Schema.create('sessions', (collection) => {
      collection.index('expires_at', { expireAfterSeconds: 0 });
      collection.index('user_id');
    });
  }

  async down() {
    await Schema.drop('sessions');
  }
}
```

#### Run pending migrations

```js picker
import { Mongo, Migrator } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });

const migrator = new Migrator(Mongo.client());
await migrator.run();

await Mongo.close();
```

#### Resolve from RawNode

```js picker
export default class MigrateCommand {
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

---

### Migration file anatomy

A RawMongo migration is an ESM module that default-exports a class.

```js picker
import { Schema } from '#rawmongo';

export default class CreateOrdersCollection {
  async up() {
    await Schema.create('orders', (collection) => {
      collection.index('user_id');
      collection.index({ status: 1, created_at: -1 });
      collection.index('checkout_id', { unique: true });
    });
  }

  async down() {
    await Schema.drop('orders');
  }
}
```

#### `up()`

`up()` applies the migration. The current Migrator calls `up()` for each pending file.

```js picker
async up() {
  await Schema.create('users', (collection) => {
    collection.index('email', { unique: true });
  });
}
```

#### `down()`

`down()` describes how the migration could be reversed. The current migration file convention supports writing it, but the current `Migrator` API does not yet execute rollback/down flows directly.

```js picker
async down() {
  await Schema.drop('users');
}
```

Keep `down()` methods in your files anyway. They make migrations easier to understand, audit, and extend when rollback tooling is added.

---

### Access patterns

#### Standalone script

```js picker
import { Mongo, Migrator } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, {
  dbName: process.env.MONGO_DB || 'app',
});

await new Migrator(Mongo.client()).run();
```

#### RawNode command

```js picker
export class MigrateCommand {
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

#### RawNode service usage

```js picker
const schema = app.resolve('mongo.schema');
const migrator = app.resolve('mongo.migrator');
```

The service provider exposes both schema and migrator helpers so framework commands can stay small and clean.

---

### Schema integration

RawMongo Migrator is designed to work with the `Schema` facade.

#### Create or update indexes

```js picker
await Schema.create('users', (collection) => {
  collection.index('email', { unique: true });
  collection.index({ role: 1, active: 1 });
});
```

#### Modify an existing collection

```js picker
await Schema.table('users', (collection) => {
  collection.index('deleted_at');
  collection.index({ tenant_id: 1, email: 1 }, { unique: true });
});
```

#### Drop a collection

```js picker
await Schema.drop('temporary_imports');
```

#### Use field-style shorthand

```js picker
await Schema.create('profiles', (collection) => {
  collection.string('username').unique();
  collection.string('display_name').index();
});
```

The `string()` shorthand does not create a SQL-style column. MongoDB is document-based, so the shorthand exists to make index definitions expressive.

---

### Production use cases

#### Application collections

```js picker
await Schema.create('users', (collection) => {
  collection.index('email', { unique: true });
  collection.index('created_at');
});
```

#### Session expiration

```js picker
await Schema.create('sessions', (collection) => {
  collection.index('expires_at', { expireAfterSeconds: 0 });
});
```

#### Multi-tenant uniqueness

```js picker
await Schema.table('users', (collection) => {
  collection.index(
    { tenant_id: 1, email: 1 },
    { unique: true, name: 'tenant_email_unique' }
  );
});
```

#### Soft-delete-aware uniqueness

```js picker
await Schema.table('users', (collection) => {
  collection.index(
    { email: 1 },
    {
      unique: true,
      partialFilterExpression: { deleted_at: { $exists: false } },
      name: 'active_email_unique',
    }
  );
});
```

#### Audit and event collections

```js picker
await Schema.create('audit_logs', (collection) => {
  collection.index('actor_id');
  collection.index('action');
  collection.index('created_at');
  collection.index({ resource_type: 1, resource_id: 1 });
});
```

---

### Current implementation boundaries

RawMongo Migrator is intentionally lightweight in the current source.

| Area | Current behavior |
|---|---|
| Migration discovery | Reads `.js` files from `./database/migrations`. |
| Ordering | Sorts filenames alphabetically. |
| Pending detection | Uses the `migrations` collection and compares filenames. |
| Execution | Runs each pending migration class’s `up()` method. |
| Recording | Inserts `{ migration, batch: 1, ran_at }` into `migrations`. |
| Rollback | Not implemented in the current `Migrator` API. Keep `down()` methods for future tooling. |
| Filesystem access | Uses Node.js filesystem checks/reads during migration execution. Run migrations in CLI/deployment workflows, not request hot paths. |

This makes the current Migrator excellent for simple production migration execution and a strong foundation for future `rollback`, `status`, `fresh`, `reset`, `batch`, and `make:migration` commands.

---

### Recommended production workflow

1. Create timestamped migration files in `database/migrations`.
2. Keep each migration focused on one collection or one logical change.
3. Use `Schema.create()` for new collections and first indexes.
4. Use `Schema.table()` for additional indexes on existing collections.
5. Use explicit index names for critical production indexes.
6. Run migrations during deployment, before serving new traffic that depends on them.
7. Review migration logs in CI/CD.
8. Do not run migrations automatically inside request handlers.
9. Keep `down()` methods for documentation and future rollback tooling.
10. Back up production data before destructive migrations.

---

### Best practices

#### Prefer index names for production-critical indexes

```js picker
collection.index(
  { tenant_id: 1, email: 1 },
  { unique: true, name: 'tenant_email_unique' }
);
```

#### Keep destructive migrations explicit

```js picker
export default class DropLegacyImportsCollection {
  async up() {
    if (process.env.APP_ENV === 'production') {
      throw new Error('Refusing to drop legacy_imports automatically in production.');
    }

    await Schema.drop('legacy_imports');
  }
}
```

#### Avoid request-time migrations

Migrations may read files, create indexes, and modify database metadata. Run them in administrative contexts:

```txt picker
CI/CD pipeline
Docker entrypoint
RawNode console command
Release script
Maintenance job
```

#### Make index changes observable

```js picker
collection.index(
  { created_at: -1 },
  { name: 'created_at_desc' }
);
```

Named indexes make server diagnostics, explain plans, and production incident review easier.

---

### Where it fits in RawMongo

```txt picker
MongoClient
  └─ Db
      └─ Collection
          └─ createIndex / drop / commands

Schema
  └─ Blueprint
      └─ index definitions

Migrator
  ├─ discovers migration files
  ├─ executes migration.up()
  └─ records migration history
```

RawMongo Migrator is the deployment workflow. RawMongo Schema is the collection/index definition helper. RawMongo Collection is the low-level command executor.

---

### Next steps

- Read the [Main Features](/docs/1.x/rawmongo/migrator/features) page.
- Pair Migrator with [RawMongo Schema](/docs/1.x/rawmongo/schema).
- Use [RawMongo Collection](/docs/1.x/rawmongo/collection) when a migration needs raw collection commands.
- Use [RawMongo Admin](/docs/1.x/rawmongo/admin) for server diagnostics before and after deployments.
