---
title: RawMongo Schema Main Features
description: Complete production reference for RawMongo Schema, including Schema.create, Schema.table, Schema.drop, Blueprint indexes, unique indexes, TTL indexes, migration usage, and production guidance.
route: /docs/1.x/rawmongo/schema/features
---


This page is the production reference for **RawMongo Schema**, implemented in `src/rawmongo/migration/schema.js`.

RawMongo Schema gives RawNode applications a lightweight, Laravel-inspired API for MongoDB collection and index lifecycle work. It is designed for migrations, setup scripts, deployment automation, and framework commands.

```js picker
import { Schema } from '#rawmongo';

await Schema.create('users', (collection) => {
  collection.index('email', { unique: true });
  collection.index({ active: 1, created_at: -1 });
});
```

---

### Feature map

| Feature | Current API / behavior |
|---|---|
| Create collection/index blueprint | `Schema.create(collectionName, callback)` |
| Modify existing collection/index blueprint | `Schema.table(collectionName, callback)` |
| Drop collection | `Schema.drop(collectionName)` |
| Blueprint simple index | `collection.index('field')` |
| Blueprint compound index | `collection.index({ fieldA: 1, fieldB: -1 })` |
| Blueprint index options | `collection.index(keys, options)` |
| Blueprint unique shortcut | `collection.unique(columns)` |
| Laravel-like string shortcut | `collection.string(column).index()` |
| Laravel-like unique string shortcut | `collection.string(column).unique()` |
| Execution engine | `Mongo.collection(collectionName).createIndex(...)` |
| Drop engine | `Mongo.collection(collectionName).drop()` |
| Missing collection drop behavior | Ignores `ns not found` style errors |
| Current no-index create behavior | No database command is sent if no indexes are defined |
| Typical usage location | RawMongo migration `up()` / `down()` methods |
| RawNode container binding | `app.resolve('mongo.schema')` |

---

### 1. Core purpose

RawMongo Schema exists to make MongoDB database structure easy to manage as code.

It focuses on the parts of MongoDB structure that matter most in production:

```txt picker
collections
indexes
unique constraints
TTL cleanup
compound query paths
safe drops
migration-readable setup
```

It does not force MongoDB into SQL-style column declarations. MongoDB documents are flexible by design, so RawMongo Schema keeps the database-level API focused on collection lifecycle and indexing.

---

### 2. Architecture

```txt picker
Schema facade
  ├─ Schema.create(name, callback)
  ├─ Schema.table(name, callback)
  └─ Schema.drop(name)

Blueprint
  ├─ index(columns, options)
  ├─ unique(columns)
  ├─ string(column).index()
  ├─ string(column).unique()
  └─ build()

RawMongo execution
  ├─ Mongo.collection(name)
  ├─ Collection.createIndex(key, options)
  └─ Collection.drop()
```

The facade gives application developers a clean API. The Blueprint collects definitions. RawMongo Collection executes the actual MongoDB commands.

---

### 3. `Schema.create()`

#### Signature

```js picker
Schema.create(collectionName, callback)
```

#### Purpose

Use `Schema.create()` to describe a new collection and the indexes that should exist when that collection is introduced.

```js picker
await Schema.create('users', (collection) => {
  collection.index('email', { unique: true });
  collection.index('created_at');
});
```

#### Behavior

The current implementation:

```txt picker
1. Creates a Blueprint for the collection name.
2. Executes the callback with the Blueprint.
3. Calls blueprint.build().
4. The Blueprint creates each collected index through Mongo.collection(...).createIndex(...).
```

#### Important current behavior

If the callback defines no indexes, `blueprint.build()` returns immediately and no MongoDB command is sent.

```js picker
await Schema.create('empty_collection', () => {
  // no index definitions
});
```

In the current implementation, this does not explicitly call `createCollection`. MongoDB will still create the collection lazily when an index or document write is eventually performed.

#### Production recommendation

For production migrations, define at least one useful index when creating application collections.

```js picker
await Schema.create('audit_logs', (collection) => {
  collection.index('created_at');
});
```

For collections that intentionally have no indexes, use a direct RawMongo database command if you need explicit creation:

```js picker
await Mongo.rawDb('app').createCollection('some_collection');
```

---

### 4. `Schema.table()`

#### Signature

```js picker
Schema.table(collectionName, callback)
```

#### Purpose

Use `Schema.table()` to modify an existing collection, usually by adding indexes in later migrations.

```js picker
await Schema.table('users', (collection) => {
  collection.index('last_login_at');
  collection.index({ active: 1, role: 1 });
});
```

#### Best use cases

```txt picker
Add a new index for a new feature
Add a compound index for a production query
Add a TTL index after introducing expiration fields
Add a named index for operational clarity
Add unique constraints after cleaning existing duplicates
```

#### Example: adding a new query path

Application query:

```js picker
await Mongo.db('app').orders
  .find({ user_id: userId, status: 'paid' })
  .sort({ created_at: -1 })
  .limit(20)
  .toArray();
```

Migration:

```js picker
await Schema.table('orders', (collection) => {
  collection.index(
    { user_id: 1, status: 1, created_at: -1 },
    { name: 'orders_user_status_created_idx' }
  );
});
```

---

### 5. `Schema.drop()`

#### Signature

```js picker
Schema.drop(collectionName)
```

#### Purpose

Drop a collection through RawMongo’s collection API.

```js picker
await Schema.drop('temporary_imports');
```

#### Behavior

The current implementation:

```txt picker
1. Resolves Mongo.collection(collectionName).
2. Calls collection.drop().
3. Ignores errors whose message includes "ns not found".
4. Rethrows all other errors.
```

#### Why this matters

This makes cleanup code easier to write safely.

```js picker
export default class DropTemporaryImportsCollection {
  async up() {
    await Schema.drop('temporary_imports');
  }

  async down() {
    await Schema.create('temporary_imports', (collection) => {
      collection.index('created_at');
    });
  }
}
```

If the collection is already gone, the migration does not fail just because the namespace is missing.

---

### 6. Blueprint

A Blueprint is the object passed to `Schema.create()` and `Schema.table()` callbacks.

```js picker
await Schema.create('users', (collection) => {
  // collection is a Blueprint
});
```

The current Blueprint stores index definitions in memory, then applies them during `build()`.

```txt picker
Blueprint
  ├─ collectionName
  └─ indexes[]
      ├─ key
      └─ options
```

---

### 7. `Blueprint.index()`

#### Signature

```js picker
collection.index(columns, options = {})
```

#### Simple string index

```js picker
collection.index('email');
```

String columns are normalized to ascending MongoDB index keys:

```js picker
{ email: 1 }
```

#### Compound index

```js picker
collection.index({ user_id: 1, created_at: -1 });
```

#### Index with options

```js picker
collection.index('email', { unique: true });
```

```js picker
collection.index(
  { user_id: 1, created_at: -1 },
  { name: 'user_created_desc_idx' }
);
```

#### Native MongoDB index options

Because `options` is passed to RawMongo Collection’s `createIndex()`, you can use MongoDB-style index options that your deployment supports.

Common examples:

```js picker
collection.index('email', { unique: true });
collection.index('username', { unique: true, sparse: true });
collection.index('expires_at', { expireAfterSeconds: 0 });
collection.index({ status: 1 }, { partialFilterExpression: { archived: false } });
collection.index({ created_at: -1 }, { name: 'created_desc_idx' });
```

---

### 8. `Blueprint.unique()`

#### Signature

```js picker
collection.unique(columns)
```

#### Purpose

Create a unique index.

```js picker
collection.unique('email');
```

Equivalent:

```js picker
collection.index('email', { unique: true });
```

#### Compound unique index

```js picker
collection.unique({ tenant_id: 1, slug: 1 });
```

Equivalent:

```js picker
collection.index({ tenant_id: 1, slug: 1 }, { unique: true });
```

#### Production note

Unique indexes fail if existing data violates the uniqueness rule. Before adding a unique index to a live collection, clean duplicates first.

Recommended workflow:

```txt picker
1. Query for duplicate candidates.
2. Clean or merge duplicates.
3. Add unique index through Schema.table().
4. Deploy application code that depends on uniqueness.
```

---

### 9. `Blueprint.string()`

#### Signature

```js picker
collection.string(column)
```

#### Purpose

`string()` is a Laravel-style readability helper.

```js picker
collection.string('email').unique();
collection.string('role').index();
```

In SQL frameworks, `string('email')` often declares a column. In RawMongo Schema, it does **not** declare a physical column. MongoDB documents are flexible. The current `string()` method returns a chainable object with:

```txt picker
.index()
.unique()
```

#### Recommended usage

Use `string()` when it improves migration readability:

```js picker
await Schema.create('users', (collection) => {
  collection.string('email').unique();
  collection.string('username').unique();
  collection.string('role').index();
});
```

Use `index()` directly for compound, TTL, partial, sparse, or named indexes:

```js picker
collection.index({ tenant_id: 1, email: 1 }, { unique: true });
```

---

### 10. Index execution behavior

The current Blueprint `build()` method applies each index in sequence:

```txt picker
for each index:
  try createIndex(key, options)
  log success
  catch error and warn
```

#### Implication

If one index fails, the Blueprint warns and continues attempting the remaining indexes.

This is useful during development, but production teams should still monitor migration logs carefully.

#### Production recommendation

Treat index warnings as deployment signals. A failed index can mean:

```txt picker
duplicate values blocking a unique index
unsupported index option for the server version
permission problems
invalid index key
collection naming mistake
resource pressure during index build
```

For critical deployments, run migrations in staging first and capture logs in CI/CD or deployment output.

---

### 11. Migration integration

RawMongo Schema is designed to be used inside RawMongo migration classes.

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

#### Create migration naming convention

```txt picker
database/migrations/20260427090000_create_users_collection.js
database/migrations/20260427090500_create_sessions_collection.js
database/migrations/20260427091000_add_indexes_to_orders_collection.js
```

The Migrator sorts migration filenames alphabetically, so timestamp prefixes create the execution order.

---

### 12. RawNode container usage

In RawNode framework projects, the RawMongo provider can expose Schema through the application container.

```js picker
const schema = app.resolve('mongo.schema');
```

Example command:

```js picker
export default class EnsureUserIndexesCommand {
  constructor(app) {
    this.app = app;
  }

  async handle() {
    const mongo = this.app.resolve('mongo');
    await mongo.ready();

    const schema = this.app.resolve('mongo.schema');

    await schema.table('users', (collection) => {
      collection.index('email', { unique: true });
      collection.index({ active: 1, created_at: -1 });
    });
  }
}
```

---

### 13. Standalone usage

Schema can also be used outside the RawNode framework if RawMongo is connected.

```js picker
import { Mongo, Schema } from '@rawnode/rawmongo';

await Mongo.connect(process.env.MONGO_URI, {
  dbName: 'app',
});

await Schema.create('jobs', (collection) => {
  collection.index('queue');
  collection.index('available_at');
  collection.index({ queue: 1, available_at: 1 });
});

await Mongo.close();
```

---

### 14. Production index patterns

#### Unique email index

```js picker
await Schema.create('users', (collection) => {
  collection.index('email', { unique: true });
});
```

Use for login identity and account lookup.

#### Tenant-scoped uniqueness

```js picker
await Schema.create('projects', (collection) => {
  collection.index(
    { tenant_id: 1, slug: 1 },
    { unique: true, name: 'tenant_slug_unique' }
  );
});
```

Use when the same slug can exist across tenants, but not inside the same tenant.

#### TTL sessions

```js picker
await Schema.create('sessions', (collection) => {
  collection.index('expires_at', { expireAfterSeconds: 0 });
});
```

Use for automatic expiration cleanup.

#### Queue jobs

```js picker
await Schema.create('jobs', (collection) => {
  collection.index({ queue: 1, available_at: 1 });
  collection.index({ reserved_at: 1 });
  collection.index({ failed_at: 1 });
});
```

Use for queue polling and operational cleanup.

#### Audit logs

```js picker
await Schema.create('audit_logs', (collection) => {
  collection.index('actor_id');
  collection.index('subject_id');
  collection.index('action');
  collection.index('created_at');
  collection.index({ actor_id: 1, created_at: -1 });
});
```

Use for compliance, traceability, and admin screens.

#### Soft-deleted documents

```js picker
await Schema.table('posts', (collection) => {
  collection.index({ deleted_at: 1 }, { sparse: true });
  collection.index({ published: 1, deleted_at: 1, created_at: -1 });
});
```

Use for queries that normally exclude deleted records.

#### Partial active-user index

```js picker
await Schema.table('users', (collection) => {
  collection.index(
    { email: 1 },
    {
      name: 'active_user_email_idx',
      partialFilterExpression: { active: true },
    }
  );
});
```

Use when only a subset of documents should participate in an index.

---

### 15. Query-first schema design

The best index migrations start from actual application query patterns.

#### Query

```js picker
await db.articles
  .find({ status: 'published', category: 'engineering' })
  .sort({ published_at: -1 })
  .limit(20)
  .toArray();
```

#### Schema

```js picker
await Schema.table('articles', (collection) => {
  collection.index(
    { status: 1, category: 1, published_at: -1 },
    { name: 'articles_status_category_published_idx' }
  );
});
```

#### Query

```js picker
await db.comments
  .find({ post_id: postId })
  .sort({ created_at: -1 })
  .limit(50)
  .toArray();
```

#### Schema

```js picker
await Schema.table('comments', (collection) => {
  collection.index({ post_id: 1, created_at: -1 });
});
```

---

### 16. Schema and Model validation

RawMongo Schema and RawMongo Model schema solve different problems.

#### Database-level Schema

```js picker
await Schema.create('users', (collection) => {
  collection.index('email', { unique: true });
});
```

This affects MongoDB collection/index structure.

#### Model-level schema

```js picker
class User extends Model {
  static get collectionName() {
    return 'users';
  }

  static get schema() {
    return {
      email: { type: String, required: true },
      active: { type: Boolean, default: true },
      created_at: { type: Date, default: () => new Date() },
    };
  }
}
```

This affects application-level validation and defaults before saving documents.

Use both together for production systems.

---

### 17. Schema and Collection API

Schema delegates actual database work to RawMongo Collection methods.

```js picker
const col = Mongo.collection(collectionName);
await col.createIndex(idx.key, idx.options);
```

That means Schema definitions stay compatible with RawMongo Collection behavior.

For lower-level operations, use Collection directly:

```js picker
await Mongo.collection('users').createIndex(
  { email: 1 },
  { unique: true, name: 'email_unique' }
);
```

Schema is the migration-friendly version of that same operation.

---

### 18. Safe index deployment checklist

Before adding indexes in production:

```txt picker
Confirm the query pattern.
Check current collection size.
Check existing indexes.
Clean duplicates before unique indexes.
Use named indexes for critical paths.
Deploy to staging first.
Watch migration output for index warnings.
Validate query plans after deployment.
Monitor slow query logs.
Avoid adding many heavyweight indexes at once on large collections.
```

Example duplicate check before unique index:

```js picker
const duplicates = await Mongo.db('app').users.aggregate([
  { $group: { _id: '$email', count: { $sum: 1 } } },
  { $match: { count: { $gt: 1 } } },
]).toArray();

if (duplicates.length) {
  throw new Error('Cannot add unique email index until duplicates are resolved.');
}

await Schema.table('users', (collection) => {
  collection.index('email', { unique: true });
});
```

---

### 19. Security guidance

Schema itself does not authenticate or authorize users. It performs database structure operations through the connected RawMongo client.

Production guidance:

```txt picker
Run migrations with a database user that has only the permissions required.
Do not expose Schema operations to public HTTP endpoints.
Do not accept arbitrary collection names from untrusted input.
Keep migration files in source control.
Review all drop operations carefully.
Use environment-specific credentials.
Keep production migration output in logs.
```

Unsafe pattern:

```js picker
// Do not do this in a public endpoint.
await Schema.drop(req.params.collection);
```

Safer pattern:

```js picker
const allowed = new Set(['temporary_imports', 'staging_snapshots']);

if (!allowed.has(name)) {
  throw new Error('Collection is not allowed for this operation.');
}

await Schema.drop(name);
```

---

### 20. Performance guidance

Schema operations are not request hot-path operations. They are usually deployment-time or bootstrapping-time operations.

Best practices:

```txt picker
Do not run migrations on every HTTP request.
Do not build large production indexes during peak traffic unless planned.
Run schema migrations once per deploy or through an administrative command.
Keep index definitions intentional; every index has write and storage cost.
Use compound indexes that match real query shapes.
Avoid redundant indexes where a compound index already covers the same prefix.
```

Example redundant pattern:

```js picker
collection.index('user_id');
collection.index({ user_id: 1, created_at: -1 });
```

The single-field `user_id` index may be unnecessary if the compound index covers your query workload. Validate with real query plans.

---

### 21. Observability guidance

During migrations, capture:

```txt picker
which migration ran
which collection was modified
which indexes were created
which indexes failed
how long migration execution took
whether unique index failures occurred
whether drop operations occurred
```

The current Blueprint logs successful index creation and warns on failed index creation. Production command wrappers can add higher-level timing and structured logs.

```js picker
const startedAt = performance.now();

await Schema.table('orders', (collection) => {
  collection.index({ user_id: 1, created_at: -1 });
});

logger.info('schema:indexes:orders', {
  elapsedMs: performance.now() - startedAt,
});
```

---

### 22. Error handling

#### Index creation errors

Blueprint catches index creation errors and logs a warning.

Possible causes:

```txt picker
Duplicate data for a unique index
Unsupported index option
Invalid key specification
Permission issue
Server/resource pressure
Collection name issue
```

#### Drop errors

`Schema.drop()` ignores missing namespace errors and rethrows other errors.

Possible rethrown errors:

```txt picker
Permission denied
Connection failure
Invalid collection name
Server command error
```

#### Recommended deployment policy

For production-critical migrations, wrap migration execution and fail the deploy when warnings or errors indicate a broken database state.

---

### 23. Testing strategy

#### Unit-style migration checks

You can test that migration classes call Schema correctly by using a test database.

```js picker
import { Mongo, Schema } from '#rawmongo';
import CreateUsersCollection from '../database/migrations/20260427090000_create_users_collection.js';

await Mongo.connect(process.env.TEST_MONGO_URI, { dbName: 'rawnode_test' });

await new CreateUsersCollection().up();

const indexes = await Mongo.db('rawnode_test').users.listIndexes();
console.log(indexes);

await new CreateUsersCollection().down();
await Mongo.close();
```

#### Integration checks

Test these things:

```txt picker
Expected indexes exist.
Unique indexes reject duplicates.
TTL indexes are defined with correct options.
Drop operations remove expected collections.
Migration up methods run without warnings.
Down methods are safe to call in development/test workflows.
```

---

### 24. Common mistakes

#### Mistake: treating `string()` as a field declaration

```js picker
collection.string('email');
```

Current behavior: this does not create a column or validate a field. It returns a chainable helper for `.index()` or `.unique()`.

Correct:

```js picker
collection.string('email').unique();
```

Use Model schema for validation:

```js picker
class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
    };
  }
}
```

#### Mistake: adding unique indexes before cleaning data

```js picker
collection.index('email', { unique: true });
```

This can fail if duplicate email values already exist.

#### Mistake: running migrations in request handlers

```js picker
// Avoid this.
router.get('/setup', async () => {
  await Schema.create('users', ...);
});
```

Run schema work through migrations, scripts, deployment jobs, or protected administrative commands.

#### Mistake: too many indexes

Every index has write overhead and storage cost. Define indexes for real query patterns.

---

### 25. API reference

#### `Schema.create(collectionName, callback)`

Create a Blueprint for a collection and build its index definitions.

```js picker
await Schema.create('users', (collection) => {
  collection.index('email', { unique: true });
});
```

#### `Schema.table(collectionName, callback)`

Create a Blueprint for an existing collection and build additional index definitions.

```js picker
await Schema.table('users', (collection) => {
  collection.index('last_login_at');
});
```

#### `Schema.drop(collectionName)`

Drop a collection, ignoring missing namespace errors.

```js picker
await Schema.drop('users');
```

#### `Blueprint.index(columns, options = {})`

Add an index definition.

```js picker
collection.index('email');
collection.index({ user_id: 1, created_at: -1 });
collection.index('email', { unique: true });
```

#### `Blueprint.unique(columns)`

Add a unique index definition.

```js picker
collection.unique('email');
collection.unique({ tenant_id: 1, slug: 1 });
```

#### `Blueprint.string(column)`

Return a Laravel-style chainable helper.

```js picker
collection.string('email').unique();
collection.string('role').index();
```

---

### 26. Production recipes

#### Full users migration

```js picker
import { Schema } from '#rawmongo';

export default class CreateUsersCollection {
  async up() {
    await Schema.create('users', (collection) => {
      collection.string('email').unique();
      collection.string('username').unique();
      collection.string('role').index();
      collection.index({ active: 1, created_at: -1 });
      collection.index('deleted_at', { sparse: true });
    });
  }

  async down() {
    await Schema.drop('users');
  }
}
```

#### Full posts migration

```js picker
import { Schema } from '#rawmongo';

export default class CreatePostsCollection {
  async up() {
    await Schema.create('posts', (collection) => {
      collection.index('slug', { unique: true });
      collection.index('author_id');
      collection.index({ published: 1, created_at: -1 });
      collection.index({ author_id: 1, created_at: -1 });
      collection.index('deleted_at', { sparse: true });
    });
  }

  async down() {
    await Schema.drop('posts');
  }
}
```

#### Full sessions migration

```js picker
import { Schema } from '#rawmongo';

export default class CreateSessionsCollection {
  async up() {
    await Schema.create('sessions', (collection) => {
      collection.index('expires_at', { expireAfterSeconds: 0 });
      collection.index('user_id');
      collection.index('session_id', { unique: true });
    });
  }

  async down() {
    await Schema.drop('sessions');
  }
}
```

#### Full editor documents migration

```js picker
import { Schema } from '#rawmongo';

export default class CreateEditorDocumentsCollection {
  async up() {
    await Schema.create('editor_documents', (collection) => {
      collection.index('updated_at');
      collection.index('title');
      collection.index('meta.slug');
      collection.index({ status: 1, updated_at: -1 });
    });
  }

  async down() {
    await Schema.drop('editor_documents');
  }
}
```

---

### 27. Current implementation boundaries and roadmap

#### Current boundaries

| Area | Current state |
|---|---|
| Explicit `createCollection` support | Not currently called by `Schema.create()`. |
| Field types | `string()` is an index shorthand, not a field declaration. |
| Drop-if-exists | Implemented through `Schema.drop()` ignoring `ns not found`. |
| Index failure behavior | Warnings are logged; remaining indexes continue. |
| Rollback execution | Migration files may define `down()`, but rollback runner behavior is separate from Schema. |
| Validation | Handled by `Model.schema` and `Validator`, not Schema. |

#### Potential future additions

```txt picker
Schema.create(name, options, callback)
Schema.dropIfExists(name)
Schema.hasCollection(name)
Schema.hasIndex(name, indexName)
Blueprint.dropIndex(name)
Blueprint.renameIndex(oldName, newName)
Blueprint.createCollectionOptions(options)
Strict migration failure mode for index warnings
Structured logger injection
```

These would extend Schema while keeping the current API clean and backward-compatible.

---

### 28. Final checklist

Before shipping a RawMongo Schema migration:

```txt picker
The migration filename has a timestamp prefix.
The migration default-exports a class.
The up() method defines the intended Schema operations.
The down() method is safe for development/test rollback workflows.
Unique indexes have been checked against existing data.
TTL indexes target Date fields.
Compound indexes match actual query filters and sort order.
Index names are used for critical production paths.
The migration has been tested against staging data.
Migration logs are captured during deployment.
```

---

### Summary

RawMongo Schema is the production-facing database structure helper for RawMongo.

It is intentionally focused on what MongoDB applications need most:

```txt picker
collections
indexes
unique constraints
TTL cleanup
compound query paths
migration readability
safe lifecycle operations
```

Use Schema to make MongoDB structure part of your RawNode application architecture: committed, reviewed, repeatable, and production-ready.
