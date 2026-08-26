---
title: RawMongo Schema
description: Schema declarations, setup, migration workflow, native escape hatches, invariants, and quality gates for RawMongo.
route: /docs/1.x/rawmongo/schema
section: rawmongo-schema
docPath: rawmongo/schema
category: RawMongo Schema
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---


**RawMongo Schema** is the migration-friendly collection and index definition layer for RawMongo. It gives RawNode applications a clean, Laravel-inspired way to describe MongoDB collection setup, indexes, uniqueness, TTL behavior, and production query foundations in version-controlled JavaScript.

Use it when you want MongoDB structure to be **repeatable, reviewable, deployable, and easy to understand**.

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

RawMongo Schema is built around one practical idea:

> MongoDB applications do not need SQL-style table declarations to be productive. They need reliable collection lifecycle helpers and first-class index definitions.

RawMongo Schema gives you exactly that.

---

### Definition

**Schema** is a RawMongo facade for defining MongoDB collection setup and indexes from migrations, scripts, commands, providers, or deployment tooling.

The current Schema API exposes:

```txt picker
Schema.create(collectionName, callback)
Schema.table(collectionName, callback)
Schema.drop(collectionName)
```

Inside `create()` and `table()`, RawMongo gives your callback a **Blueprint** object. The Blueprint collects index definitions and applies them to the target collection.

```txt picker
collection.index(columns, options)
collection.unique(columns)
collection.string(column).index()
collection.string(column).unique()
```

This is intentionally simple, fast, and MongoDB-native. It does not try to force MongoDB into a relational schema model. Instead, it gives your team a consistent, expressive way to define the database structures that matter most in MongoDB: collections and indexes.

---

### Why RawMongo Schema

RawMongo Schema is designed for teams that want MongoDB structure to feel like framework code, not manual shell commands.

| Capability | What it gives you |
|---|---|
| **Laravel-inspired syntax** | Use `Schema.create()`, `Schema.table()`, and `Schema.drop()` in migration classes. |
| **MongoDB-native indexes** | Pass native MongoDB index keys and options directly to `createIndex()`. |
| **Production query foundations** | Define indexes before high-traffic queries depend on them. |
| **Version-controlled database changes** | Store collection/index decisions beside application code. |
| **Migration integration** | Use Schema inside RawMongo migration `up()` and `down()` methods. |
| **Fluent Blueprint API** | Use `index()`, `unique()`, and `string(...).index()` shorthand. |
| **Safe drop behavior** | `Schema.drop()` ignores missing collection errors and rethrows real failures. |
| **No dependency stack** | Built on RawMongo and primitive Node.js module patterns. |
| **RawNode container-ready** | Resolve it through `app.resolve('mongo.schema')` in framework code. |
| **Clean team workflow** | Review index changes in pull requests instead of relying on manual database edits. |

---

### The shortest useful example

```js picker
import { Schema } from '#rawmongo';

await Schema.create('posts', (collection) => {
  collection.index('slug', { unique: true });
  collection.index({ published: 1, created_at: -1 });
  collection.index('author_id');
});
```

This creates indexes for:

```txt picker
slug                       unique lookup
published + created_at     feed queries
author_id                  author detail pages
```

Then your application queries can safely depend on those indexes:

```js picker
const posts = await Mongo.db('app').posts
  .find({ published: true })
  .sort({ created_at: -1 })
  .limit(20)
  .toArray();
```

---

### Three ways to use Schema

#### 1. In migration files

This is the recommended production pattern.

```js picker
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

#### 2. In standalone setup scripts

```js picker
import { Mongo, Schema } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });

await Schema.create('audit_logs', (collection) => {
  collection.index('actor_id');
  collection.index('created_at');
  collection.index({ action: 1, created_at: -1 });
});

await Mongo.close();
```

#### 3. In RawNode commands or providers

```js picker
export default class EnsureSearchIndexesCommand {
  constructor(app) {
    this.app = app;
  }

  async handle() {
    const mongo = this.app.resolve('mongo');
    await mongo.ready();

    const schema = this.app.resolve('mongo.schema');

    await schema.table('articles', (collection) => {
      collection.index('slug', { unique: true });
      collection.index({ status: 1, published_at: -1 });
    });
  }
}
```

---

### What Schema is best at

RawMongo Schema is strongest for these production needs:

```txt picker
Collection setup
Index creation
Unique constraints
TTL cleanup indexes
Compound indexes
Named indexes
Sparse indexes
Partial indexes
Migration-friendly database changes
Repeatable deployment scripts
```

Examples:

```js picker
await Schema.create('users', (collection) => {
  collection.index('email', { unique: true });
  collection.index({ role: 1, active: 1 });
  collection.index('deleted_at', { sparse: true });
});
```

```js picker
await Schema.create('sessions', (collection) => {
  collection.index('expires_at', { expireAfterSeconds: 0 });
});
```

```js picker
await Schema.table('orders', (collection) => {
  collection.index({ user_id: 1, created_at: -1 }, { name: 'orders_user_created_idx' });
  collection.index({ status: 1, created_at: -1 }, { name: 'orders_status_created_idx' });
});
```

---

### `Schema.create()`

`Schema.create(collectionName, callback)` creates a Blueprint, lets you define indexes, and applies them.

```js picker
await Schema.create('users', (collection) => {
  collection.index('email', { unique: true });
  collection.index('created_at');
});
```

In the current implementation, collection creation is MongoDB-lazy: the collection is materialized when an index or write operation is applied. If no indexes are defined, no database command is sent.

This keeps the API lightweight and lets MongoDB do what MongoDB does best: create collections naturally when they are first used.

---

### `Schema.table()`

`Schema.table(collectionName, callback)` modifies an existing collection by applying additional Blueprint definitions.

```js picker
await Schema.table('users', (collection) => {
  collection.index('last_login_at');
  collection.index({ active: 1, role: 1 });
});
```

Use `table()` when the collection already exists and you want to add or adjust indexes in a later migration.

---

### `Schema.drop()`

`Schema.drop(collectionName)` drops a collection through RawMongo collection access.

```js picker
await Schema.drop('temporary_imports');
```

The current implementation ignores MongoDB “namespace not found” errors so rollback-style cleanup can be safely re-run when a collection is already missing. Other errors are rethrown.

---

### Blueprint index API

#### Simple index

```js picker
collection.index('email');
```

Equivalent index key:

```js picker
{ email: 1 }
```

#### Compound index

```js picker
collection.index({ user_id: 1, created_at: -1 });
```

#### Unique index

```js picker
collection.unique('email');
```

Equivalent:

```js picker
collection.index('email', { unique: true });
```

#### Laravel-like shorthand

```js picker
collection.string('email').unique();
collection.string('role').index();
```

In MongoDB, `string()` does not create a physical column. It is a fluent developer-experience helper that allows readable chained index declarations.

---

### Production index recipes

#### User identities

```js picker
await Schema.create('users', (collection) => {
  collection.index('email', { unique: true });
  collection.index('username', { unique: true, sparse: true });
  collection.index({ active: 1, role: 1 });
});
```

#### Sessions with TTL cleanup

```js picker
await Schema.create('sessions', (collection) => {
  collection.index('expires_at', { expireAfterSeconds: 0 });
  collection.index('user_id');
});
```

#### Audit logs

```js picker
await Schema.create('audit_logs', (collection) => {
  collection.index('actor_id');
  collection.index('action');
  collection.index('created_at');
  collection.index({ actor_id: 1, created_at: -1 });
});
```

#### Orders and checkout

```js picker
await Schema.create('orders', (collection) => {
  collection.index('user_id');
  collection.index('status');
  collection.index({ user_id: 1, created_at: -1 });
  collection.index({ status: 1, created_at: -1 });
});
```

#### Soft deletes

```js picker
await Schema.table('posts', (collection) => {
  collection.index('deleted_at', { sparse: true });
  collection.index({ published: 1, deleted_at: 1, created_at: -1 });
});
```

---

### How Schema fits into RawMongo

```txt picker
Migration file
  └─ Schema.create() / Schema.table() / Schema.drop()
      └─ Blueprint
          └─ Mongo.collection(collectionName)
              └─ Collection.createIndex() / Collection.drop()
                  └─ MongoDB command execution
```

Schema is not a separate database abstraction. It is a small, expressive layer on top of RawMongo’s collection API.

That means your index definitions stay close to native MongoDB behavior while still reading like framework code.

---

### Recommended production workflow

```txt picker
1. Identify the query pattern.
2. Add or update a migration file.
3. Define indexes through Schema.create() or Schema.table().
4. Review the migration in source control.
5. Run migrations in staging.
6. Validate query performance with explain plans.
7. Deploy and run migrations once per environment.
8. Monitor slow queries and index usage.
```

Example query-first design:

```js picker
// Query pattern
await db.orders
  .find({ user_id: userId })
  .sort({ created_at: -1 })
  .limit(20)
  .toArray();
```

Matching schema migration:

```js picker
await Schema.table('orders', (collection) => {
  collection.index({ user_id: 1, created_at: -1 });
});
```

---

### Schema vs Model schema

RawMongo has two different “schema” concepts:

| Concept | Purpose |
|---|---|
| **RawMongo Schema facade** | Collection/index lifecycle in migrations. |
| **Model `static schema`** | Application-level document validation/defaults. |

They complement each other.

```js picker
// Migration-level structure
await Schema.create('users', (collection) => {
  collection.index('email', { unique: true });
});
```

```js picker
// Model-level validation
class User extends Model {
  static get collectionName() {
    return 'users';
  }

  static get schema() {
    return {
      email: { type: String, required: true },
      active: { type: Boolean, default: true },
    };
  }
}
```

Use both: Schema for database structure, Model schema for document validation.

---

### Current implementation boundaries

The current RawMongo Schema implementation is intentionally focused.

| Boundary | Current behavior |
|---|---|
| Explicit collection creation without indexes | Not currently issued; MongoDB lazy creation applies when indexes/writes happen. |
| Rollback runner | `down()` can be written in migration files, but Schema only provides helpers; rollback execution belongs to Migrator tooling. |
| Column definitions | `string()` is a chainable index shorthand, not a MongoDB column declaration. |
| Validation | Use RawMongo Model schema / Validator for document validation. |
| Index failure handling | Blueprint logs failed index attempts and continues. |

This keeps Schema small, predictable, and aligned with MongoDB’s document model.

---

### When to use RawMongo Schema

Use Schema when you need database-level repeatability:

```txt picker
Create collections during setup
Add indexes before new features ship
Add unique constraints safely
Add TTL cleanup for sessions/jobs/tokens
Add compound indexes for production queries
Drop temporary or obsolete collections
Keep database changes in source control
```

Use direct collection/admin commands when you need lower-level control:

```js picker
await Mongo.db('app').runCommand({ collMod: 'users', validator: { /* ... */ } });
await Mongo.rawDb('app').collection('users').createIndex({ email: 1 }, { unique: true });
```

RawMongo lets you mix both patterns.

---

### Summary

RawMongo Schema gives RawNode applications a clean, practical, production-ready way to define MongoDB collections and indexes.

It is:

```txt picker
Laravel-inspired
MongoDB-native
Migration-friendly
Index-focused
Production-oriented
Simple enough to audit
Powerful enough for real systems
```

Use it to make database changes part of your application architecture — not something hidden in manual shell commands.
