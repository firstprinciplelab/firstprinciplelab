---
title: Query Builder
description: A Laravel-inspired, MongoDB-native fluent query builder for RawNode applications.
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/core-philosophy
category: Query Builder
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
canonical: /docs/1.x/rawmongo/builder
# tags: [rawmongo, auth, driver]
---

**RawMongo QueryBuilder is the fluent, Laravel-inspired query layer for RawMongo.**

It gives RawNode developers a clean way to express MongoDB reads, writes, pagination, projections, aggregation-style lookups, cache-aware queries, and model-hydrated results without abandoning MongoDB’s document model.

```js picker
const users = await Mongo.table('users')
  .where('active', true)
  .whereIn('role', ['admin', 'editor'])
  .whereBetween('created_at', [start, end])
  .project({ password: 0 })
  .orderBy('created_at', 'desc')
  .limit(50)
  .cache(60)
  .get();
```

The QueryBuilder exists for one purpose:

> Let developers write expressive application queries while RawMongo keeps the power, speed, and flexibility of native MongoDB collections underneath.

---

### Definition

**RawMongo QueryBuilder** is a chainable query object that builds MongoDB filters, cursor options, and lightweight aggregation pipelines, then executes them through a RawMongo `Collection`.

It is not a SQL translator. It is not a heavy ORM abstraction. It is a MongoDB-native fluent API designed around:

```txt
builder state
├── _filter      → MongoDB filter document
├── _options     → MongoDB cursor/query options
├── _pipeline    → aggregation stages for lookup/randomized queries
├── modelClass   → optional model hydration target
└── cacheEngine  → optional RawNode cache integration
```

That means a query like this:

```js picker
await Mongo.table('users')
  .where('active', true)
  .where('age', '>=', 18)
  .whereNotNull('email_verified_at')
  .orderBy('created_at', 'desc')
  .limit(25)
  .get();
```

maps naturally to MongoDB-style filtering and options:

```js picker
{
  active: true,
  age: { $gte: 18 },
  email_verified_at: { $ne: null }
}
```

with cursor options such as:

```js picker
{
  sort: { created_at: -1 },
  limit: 25
}
```

---

### Why it exists

RawMongo already gives you powerful low-level access:

```js picker
const db = Mongo.db('app');
await db.users.find({ active: true }).sort({ created_at: -1 }).limit(25).toArray();
```

That is perfect for native-driver-style code and mongosh-style scripts.

The QueryBuilder is for application code that should read like intent:

```js picker
await Mongo.table('users')
  .where('active', true)
  .latest('created_at')
  .take(25)
  .get();
```

It helps controllers, services, jobs, policies, and admin dashboards stay readable while still executing through RawMongo’s driver primitives.

---

### The strongest selling points

#### 1. Laravel-like developer joy, MongoDB-native execution

RawMongo QueryBuilder gives you a familiar fluent surface:

```js picker
await Mongo.table('orders')
  .where('status', 'paid')
  .whereBetween('created_at', [start, end])
  .orderBy('created_at', 'desc')
  .paginate(50, page);
```

But the execution remains MongoDB-native. Filters remain filters. Projections remain projections. Sorting, skip, limit, hints, collation, comments, and read concern remain MongoDB options.

#### 2. Works with raw collections and models

The same builder can return plain documents:

```js picker
const users = await Mongo.table('users').where('active', true).get();
```

or hydrated model instances:

```js picker
const users = await User
  .where('active', true)
  .latest('created_at')
  .get();
```

When created from a `Model`, the builder hydrates documents into model instances after execution.

#### 3. Built for real app workflows

The builder includes the operations application developers use every day:

```js picker
await Mongo.table('users').where('active', true).get();
await Mongo.table('users').where('email', 'alice@example.com').first();
await Mongo.table('users').find(userId);
await Mongo.table('users').whereIn('role', ['admin', 'editor']).pluck('email');
await Mongo.table('orders').where('status', 'paid').paginate(25, 1);
await Mongo.table('jobs').where('processed', false).chunk(500, processBatch);
```

#### 4. Production options are part of the fluent chain

RawMongo QueryBuilder supports native query modifiers:

```js picker
await Mongo.table('orders')
  .where('tenant_id', tenantId)
  .hint({ tenant_id: 1, created_at: -1 })
  .collation({ locale: 'en', strength: 2 })
  .comment('admin.orders.index')
  .maxTimeMS(1000)
  .readConcern('majority')
  .latest('created_at')
  .limit(100)
  .get();
```

These options make queries traceable, bounded, index-aware, and safer under production load.

#### 5. Cache-aware without changing query shape

When a RawNode cache engine is wired to the builder or model layer, reads can be cached with a single fluent call:

```js picker
const users = await User
  .where('active', true)
  .orderBy('created_at', 'desc')
  .cache(60)
  .get();
```

The cache key is derived from the collection name, filter, options, and pipeline state, so repeated equivalent queries can be resolved without touching MongoDB.

#### 6. Chunking and lazy iteration for large workloads

Large data processing should not pull everything into memory at once.

```js picker
await Mongo.table('users')
  .where('active', true)
  .chunk(500, async (users) => {
    await sendDigestEmails(users);
  });
```

Or stream through documents one at a time:

```js picker
for await (const user of Mongo.table('users').where('active', true).lazy()) {
  await processUser(user);
}
```

#### 7. Aggregation-style joins when needed

MongoDB does not have SQL joins, but it does have `$lookup`. QueryBuilder provides a familiar `join()` / `leftJoin()` entry point:

```js picker
const users = await Mongo.table('users')
  .join('orders', '_id', '=', 'user_id')
  .where('active', true)
  .get();
```

The builder turns this into an aggregation flow with `$match`, `$lookup`, sorting, skip, limit, and projection stages.

#### 8. Safe escape hatch to native RawMongo

The builder is not a prison. When you need raw MongoDB control, use the collection directly:

```js picker
const users = Mongo.collection('users');

await users.updateMany(
  { active: false },
  { $set: { archived: true } },
  {
    writeConcern: { w: 'majority' },
    comment: 'archive inactive users',
  }
);
```

Use QueryBuilder for clean application intent. Use `Collection` for full low-level command control.

---

### Quick start

#### Standalone RawMongo

```js picker
import { Mongo } from '@rawnode/rawmongo';

await Mongo.connect(process.env.MONGO_URI, {
  dbName: 'app',
});

const users = await Mongo.table('users')
  .where('active', true)
  .latest('created_at')
  .limit(20)
  .get();

console.log(users);

await Mongo.close();
```

#### Inside a RawNode app

```js picker
import { Mongo } from '#rawmongo';

export class UserController {
  async index(req, res) {
    const users = await Mongo.table('users')
      .where('active', true)
      .latest('created_at')
      .paginate(25, Number(req.query.page || 1));

    return res.json(users);
  }
}
```

#### Through a model

```js picker
import { Model } from '#rawmongo';

class User extends Model {
  static get collectionName() {
    return 'users';
  }
}

const users = await User
  .where('active', true)
  .whereNotNull('email_verified_at')
  .orderBy('created_at', 'desc')
  .get();
```

---

### The three common entry points

#### `Mongo.table(collectionName)`

Use this when you want fluent access to a collection without defining a model.

```js picker
const posts = await Mongo.table('posts')
  .where('published', true)
  .latest('published_at')
  .limit(10)
  .get();
```

#### `Model.query()`

Use this when you want model hydration, schemas, accessors, relationships, and model-level conventions.

```js picker
const posts = await Post
  .query()
  .where('published', true)
  .latest('published_at')
  .get();
```

#### `Collection.table()`

Use this when you already have a raw collection and want to enter fluent mode.

```js picker
const collection = Mongo.collection('posts');

const posts = await collection
  .table()
  .where('published', true)
  .get();
```

---

### Read queries

```js picker
const users = await Mongo.table('users')
  .where('active', true)
  .where('age', '>=', 18)
  .whereIn('role', ['admin', 'editor'])
  .whereNotNull('email_verified_at')
  .project({ password: 0, reset_token: 0 })
  .orderBy('created_at', 'desc')
  .limit(50)
  .get();
```

Supported common read patterns include:

```js picker
await Mongo.table('users').where('active', true).get();
await Mongo.table('users').where({ active: true, role: 'admin' }).get();
await Mongo.table('users').where('age', '>=', 18).get();
await Mongo.table('users').where('name', 'like', 'Al%').get();
await Mongo.table('users').orWhere('email', 'alice@example.com').get();
await Mongo.table('users').whereIn('role', ['admin', 'editor']).get();
await Mongo.table('users').whereNotIn('status', ['banned', 'deleted']).get();
await Mongo.table('users').whereNull('deleted_at').get();
await Mongo.table('users').whereNotNull('email_verified_at').get();
await Mongo.table('users').whereBetween('created_at', [start, end]).get();
```

---

### Single document queries

```js picker
const user = await Mongo.table('users')
  .where('email', 'alice@example.com')
  .first();
```

```js picker
const user = await Mongo.table('users').find(userId);
```

```js picker
const user = await Mongo.table('users')
  .where('email', 'alice@example.com')
  .firstOrFail();
```

`firstOrFail()` throws `DocumentNotFound` when no matching document exists.

---

### Scalar reads

```js picker
const email = await Mongo.table('users')
  .where('_id', userId)
  .value('email');
```

```js picker
const emails = await Mongo.table('users')
  .where('active', true)
  .pluck('email');
```

```js picker
const total = await Mongo.table('users')
  .where('active', true)
  .count();
```

```js picker
const exists = await Mongo.table('users')
  .where('email', 'alice@example.com')
  .exists();
```

```js picker
const missing = await Mongo.table('users')
  .where('email', 'missing@example.com')
  .doesntExist();
```

---

### Pagination

```js picker
const page = await Mongo.table('users')
  .where('active', true)
  .orderBy('created_at', 'desc')
  .paginate(25, 1);

return {
  users: page.data,
  pagination: page.meta,
};
```

Example response shape:

```js picker
{
  data: [
    // documents or model instances
  ],
  meta: {
    total: 1250,
    per_page: 25,
    current_page: 1,
    last_page: 50,
    from: 1,
    to: 25
  }
}
```

---

### Writes

QueryBuilder includes convenience write operations for common app-level mutations:

```js picker
await Mongo.table('users').insert({
  name: 'Alice',
  email: 'alice@example.com',
  active: true,
});
```

```js picker
await Mongo.table('users')
  .where('active', false)
  .update({
    archived: true,
    archived_at: new Date(),
  });
```

```js picker
await Mongo.table('users')
  .where('archived', true)
  .delete();
```

```js picker
await Mongo.table('counters')
  .where('_id', 'users')
  .increment('seq', 1);
```

```js picker
await Mongo.table('counters')
  .where('_id', 'users')
  .decrement('remaining', 1);
```

For advanced write options such as `session`, `writeConcern`, `bypassDocumentValidation`, `arrayFilters`, and `let`, prefer the native RawMongo `Collection` methods.

```js picker
await Mongo.collection('users').updateMany(
  { active: false },
  { $set: { archived: true } },
  {
    session,
    writeConcern: { w: 'majority' },
    comment: 'archive inactive users',
  }
);
```

---

### QueryBuilder and native MongoDB are complementary

RawMongo gives you both:

```js picker
// Fluent application intent
await Mongo.table('users')
  .where('active', true)
  .latest('created_at')
  .limit(25)
  .get();
```

```js picker
// Native collection power
await Mongo.collection('users')
  .find({ active: true }, { comment: 'native path' })
  .sort({ created_at: -1 })
  .limit(25)
  .toArray();
```

Use QueryBuilder when you want readability and consistency. Use native collections when you need full command-level control.

---

### Production guidance

#### Always index the fields you filter and sort by

```js picker
await Mongo.db('app').users.createIndex({
  active: 1,
  created_at: -1,
});
```

Then query through the builder:

```js picker
await Mongo.table('users')
  .where('active', true)
  .hint({ active: 1, created_at: -1 })
  .latest('created_at')
  .limit(25)
  .get();
```

#### Bound user-facing queries

```js picker
await Mongo.table('search_logs')
  .where('tenant_id', tenantId)
  .maxTimeMS(1000)
  .limit(100)
  .get();
```

#### Add comments for observability

```js picker
await Mongo.table('orders')
  .where('tenant_id', tenantId)
  .where('status', 'paid')
  .comment('billing.dashboard.paid-orders')
  .get();
```

#### Use chunking for background jobs

```js picker
await Mongo.table('users')
  .where('newsletter_enabled', true)
  .chunk(1000, async (users) => {
    await enqueueNewsletter(users);
  });
```

#### Use lazy iteration for memory-sensitive processing

```js picker
for await (const user of Mongo.table('users').where('active', true).lazy()) {
  await syncUser(user);
}
```

#### Keep raw collection access for transactional writes

```js picker
await Mongo.transaction(async (session, { collection }) => {
  await collection('orders').insertOne(order, { session });
  await collection('ledger').insertOne(entry, { session });
});
```

---

### When to use QueryBuilder

Use QueryBuilder when:

- Your controller or service needs readable app-level queries.
- You want Laravel-like method chaining.
- You want optional model hydration.
- You want simple pagination, chunking, and lazy iteration.
- You want cache-aware read queries.
- You want common writes such as insert, update, delete, increment, and decrement.
- You want to gradually move from raw driver code to RawNode conventions.

Use raw `Collection` methods when:

- You need complete MongoDB driver option control.
- You are building transactions with complex write concerns.
- You need advanced aggregation pipelines beyond the builder’s lightweight lookup helpers.
- You need exact low-level driver behavior.
- You are writing database infrastructure, migrations, or admin tooling.

---

### Practical example: admin users page

```js picker
export class AdminUsersController {
  async index(req, res) {
    const page = Number(req.query.page || 1);
    const search = String(req.query.search || '').trim();

    const query = Mongo.table('users')
      .project({
        password: 0,
        reset_token: 0,
        two_factor_secret: 0,
      })
      .comment('admin.users.index')
      .maxTimeMS(1000)
      .latest('created_at');

    if (search) {
      query.where('email', 'like', `${search}%`);
    }

    const users = await query.paginate(50, page);

    return res.json(users);
  }
}
```

---

### Practical example: background worker

```js picker
await Mongo.table('notifications')
  .where('sent_at', null)
  .where('scheduled_at', '<=', new Date())
  .orderBy('scheduled_at', 'asc')
  .chunkById(500, async (notifications) => {
    for (const notification of notifications) {
      await sendNotification(notification);
    }
  });
```

---

### Practical example: model-hydrated reads

```js picker
class Order extends Model {
  static get collectionName() {
    return 'orders';
  }

  isPaid() {
    return this.get('status') === 'paid';
  }
}

const orders = await Order
  .query()
  .where('user_id', userId)
  .latest('created_at')
  .limit(10)
  .get();

for (const order of orders) {
  if (order.isPaid()) {
    // model instance behavior is available
  }
}
```

---

### Current implementation note

The current `QueryBuilder` includes an `explain()` method that expects a `build()` helper to return the current `{ filter, options }` state. Make sure the shipped RawMongo build includes that helper before documenting `explain()` as a stable public method, or call the native collection/cursor explain path directly.

```js picker
await Mongo.collection('users')
  .find({ active: true }, { hint: { active: 1 } })
  .explain('executionStats');
```

---

### Next page

Continue to the full feature reference:

```txt
/docs/1.x/rawmongo/builder/features
```
