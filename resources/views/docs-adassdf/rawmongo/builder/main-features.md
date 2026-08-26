---
title: RawMongo QueryBuilder Main Features
description: Complete feature reference for the RawMongo QueryBuilder API.
canonical: /docs/1.x/rawmongo/builder/features
---

This page documents the production-facing feature set of `src/rawmongo/orm/builder.js`.

RawMongo QueryBuilder is a lightweight fluent layer over RawMongo collections. It builds MongoDB filters, cursor options, and small aggregation pipelines, then executes them through the collection. It can return plain JavaScript documents or hydrated RawMongo model instances, depending on how the builder was created.

---

### Feature summary

```txt picker
RawMongo QueryBuilder
├── Entry points
│   ├── Mongo.table('users')
│   ├── User.query()
│   └── collection.table()
│
├── Read operations
│   ├── get()
│   ├── first()
│   ├── firstOrFail()
│   ├── find(id)
│   ├── value(column)
│   ├── pluck(column)
│   ├── count()
│   ├── exists()
│   └── doesntExist()
│
├── Filters
│   ├── where(column, value)
│   ├── where(column, operator, value)
│   ├── where(object)
│   ├── orWhere(...)
│   ├── whereIn(...)
│   ├── whereNotIn(...)
│   ├── whereNull(...)
│   ├── whereNotNull(...)
│   └── whereBetween(...)
│
├── Projection and options
│   ├── select(...)
│   ├── addSelect(...)
│   ├── project(spec)
│   ├── hint(spec)
│   ├── collation(spec)
│   ├── comment(text)
│   ├── maxTimeMS(ms)
│   ├── readConcern(level)
│   └── cache(seconds)
│
├── Ordering and limits
│   ├── orderBy(column, direction)
│   ├── latest(column)
│   ├── oldest(column)
│   ├── inRandomOrder()
│   ├── skip(value)
│   ├── offset(value)
│   ├── take(value)
│   └── limit(value)
│
├── Aggregation helpers
│   ├── join(table, localField, operator, foreignField)
│   └── leftJoin(table, localField, operator, foreignField)
│
├── Writes
│   ├── insert(data)
│   ├── update(data)
│   ├── delete()
│   ├── increment(column, amount)
│   └── decrement(column, amount)
│
├── Batch processing
│   ├── paginate(perPage, page)
│   ├── chunk(count, callback)
│   ├── lazy()
│   └── chunkById(count, callback)
│
├── Atomic passthroughs
│   ├── findOneAndUpdate(...)
│   └── findOneAndDelete(...)
│
└── Debugging
    ├── dump()
    ├── dd()
    └── _generateCacheKey()
```

---

### 1. Entry points

#### `Mongo.table(collectionName)`

Use `Mongo.table()` when you want fluent queries against a collection without defining a model.

```js
const users = await Mongo.table('users')
  .where('active', true)
  .orderBy('created_at', 'desc')
  .limit(20)
  .get();
```

This is the most direct RawMongo QueryBuilder entry point.

---

#### `Model.query()`

Use `Model.query()` when you want model hydration and model conventions.

```js
class User extends Model {
  static get collectionName() {
    return 'users';
  }
}

const users = await User
  .query()
  .where('active', true)
  .orderBy('created_at', 'desc')
  .get();
```

When a builder has a `modelClass`, `get()`, `first()`, `find()`, `pluck()`, `paginate()`, `chunk()`, and `lazy()` return hydrated model instances where appropriate.

---

#### `collection.table()`

Use `collection.table()` when you already have a collection handle.

```js
const users = Mongo.collection('users');

const active = await users
  .table()
  .where('active', true)
  .get();
```

This is useful when a service receives a collection instance but wants fluent query composition.

---

### 2. Query state

A QueryBuilder instance holds four major pieces of state:

```js
this._filter = {};
this._options = {};
this._pipeline = [];
this._isAggregation = false;
```

#### `_filter`

The MongoDB filter document.

```js
builder.where('active', true);
```

produces:

```js
{ active: true }
```

#### `_options`

Cursor and operation options.

```js
builder.orderBy('created_at', 'desc').limit(25);
```

produces:

```js
{
  sort: { created_at: -1 },
  limit: 25
}
```

#### `_pipeline`

Aggregation stages used by features such as `join()` and `inRandomOrder()`.

```js
builder.join('orders', '_id', '=', 'user_id');
```

adds:

```js
{
  $lookup: {
    from: 'orders',
    localField: '_id',
    foreignField: 'user_id',
    as: 'orders'
  }
}
```

#### `_isAggregation`

When `true`, `get()` executes through `collection.aggregate(...)` rather than `collection.find(...)`.

---

### 3. Basic reads

#### `get()`

Executes the query and returns all results.

```js
const users = await Mongo.table('users')
  .where('active', true)
  .get();
```

For normal queries, `get()` calls:

```js
collection.find(filter, options).toArray()
```

For aggregation-style queries, it builds a pipeline beginning with `$match`, appends builder pipeline stages, then appends sort, skip, limit, and project stages where configured.

```js
const rows = await Mongo.table('users')
  .join('orders', '_id', '=', 'user_id')
  .where('active', true)
  .latest('created_at')
  .limit(50)
  .get();
```

#### Hydration behavior

When the builder has a model class:

```js
const users = await User.where('active', true).get();
```

the raw documents are hydrated into model instances.

If the model has `_hydrateMany()`, the builder uses that fast path. Otherwise, it falls back to:

```js
rawResults.map((doc) => new ModelClass(doc))
```

---

#### `first()`

Limits the query to one document and returns the first result or `null`.

```js
const user = await Mongo.table('users')
  .where('email', 'alice@example.com')
  .first();
```

Implementation note: `first()` calls `limit(1)` on the builder instance. Use a separate builder instance if you need to reuse the original query later without the limit.

---

#### `firstOrFail()`

Returns the first result or throws `DocumentNotFound`.

```js
const user = await Mongo.table('users')
  .where('email', 'alice@example.com')
  .firstOrFail();
```

Use this in controller/service code when absence should be treated as an application error.

---

#### `find(id)`

Finds a document by `_id`.

```js
const user = await Mongo.table('users').find(id);
```

If the id is a valid 24-character ObjectId string, the builder casts it to `ObjectId`.

```js
await Mongo.table('users').find('662a44d9f130000000000001');
```

---

#### `value(column)`

Returns a single column from the first matching document.

```js
const email = await Mongo.table('users')
  .where('_id', userId)
  .value('email');
```

If the result is a model instance, `value()` uses `doc.get(column)`. Otherwise, it reads `doc[column]`.

---

#### `pluck(column)`

Returns a single column from all matching documents.

```js
const emails = await Mongo.table('users')
  .where('active', true)
  .pluck('email');
```

Like `value()`, it supports model instances through `get(column)` when available.

---

#### `count()`

Counts matching documents using the current filter.

```js
const total = await Mongo.table('users')
  .where('active', true)
  .count();
```

`count()` does not apply sort, skip, or limit. It counts the filter.

---

#### `exists()`

Returns `true` when at least one matching document exists.

```js
const exists = await Mongo.table('users')
  .where('email', 'alice@example.com')
  .exists();
```

---

#### `doesntExist()`

Returns `true` when no matching document exists.

```js
const available = await Mongo.table('users')
  .where('email', 'alice@example.com')
  .doesntExist();
```

---

### 4. Projection

#### `select(...columns)`

Adds inclusion projection fields.

```js
const users = await Mongo.table('users')
  .select('name', 'email', 'role')
  .get();
```

You can also pass arrays:

```js
await Mongo.table('users')
  .select(['name', 'email'])
  .get();
```

The builder stores this as:

```js
{
  projection: {
    name: 1,
    email: 1
  }
}
```

---

#### `addSelect(...columns)`

Alias for `select()`.

```js
await Mongo.table('users')
  .select('name')
  .addSelect('email')
  .get();
```

---

#### `project(spec)`

Sets a projection document directly.

```js
const users = await Mongo.table('users')
  .project({
    password: 0,
    reset_token: 0,
  })
  .get();
```

Use `project()` when you want full MongoDB projection control.

---

### 5. Where clauses

#### `where(column, value)`

```js
await Mongo.table('users')
  .where('active', true)
  .get();
```

Equivalent filter:

```js
{ active: true }
```

---

#### `where(column, operator, value)`

Supported operators:

```txt picker
=      exact match
!=     not equal
<>     not equal
>      greater than
>=     greater than or equal
<      less than
<=     less than or equal
like   case-insensitive regex with % wildcard
```

Examples:

```js
await Mongo.table('users').where('age', '>=', 18).get();
await Mongo.table('orders').where('amount', '>', 100).get();
await Mongo.table('users').where('status', '!=', 'banned').get();
await Mongo.table('users').where('name', 'like', 'Al%').get();
```

The `like` operator converts `%` into `.*` and wraps the result in a case-insensitive regular expression.

```js
where('name', 'like', 'Al%')
```

roughly becomes:

```js
{
  name: { $regex: /^Al.*$/i }
}
```

Production note: regex queries can be expensive. Use anchored patterns and indexes where possible.

---

#### `where(object)`

Pass multiple exact-match fields at once.

```js
await Mongo.table('users')
  .where({
    active: true,
    role: 'admin',
  })
  .get();
```

---

#### `_id` auto-casting

When `column` is `_id` and `value` is a 24-character string, the builder casts it to `ObjectId`.

```js
await Mongo.table('users')
  .where('_id', '662a44d9f130000000000001')
  .first();
```

This makes app-level code more forgiving without forcing callers to manually construct `ObjectId` for common lookups.

---

#### `orWhere(...)`

Adds an `$or` condition.

```js
const users = await Mongo.table('users')
  .where('active', true)
  .orWhere('role', 'admin')
  .get();
```

If the builder already has filter conditions, `orWhere()` wraps the previous filter and the new condition into an `$or` array.

---

#### `whereIn(column, values)`

```js
await Mongo.table('users')
  .whereIn('role', ['admin', 'editor'])
  .get();
```

Equivalent filter:

```js
{
  role: { $in: ['admin', 'editor'] }
}
```

For `_id` arrays, 24-character string values are cast to `ObjectId`.

---

#### `whereNotIn(column, values)`

```js
await Mongo.table('users')
  .whereNotIn('status', ['banned', 'deleted'])
  .get();
```

Equivalent filter:

```js
{
  status: { $nin: ['banned', 'deleted'] }
}
```

For `_id` arrays, 24-character string values are cast to `ObjectId`.

---

#### `whereNull(column)`

```js
await Mongo.table('users')
  .whereNull('deleted_at')
  .get();
```

Equivalent filter:

```js
{ deleted_at: null }
```

---

#### `whereNotNull(column)`

```js
await Mongo.table('users')
  .whereNotNull('email_verified_at')
  .get();
```

Equivalent filter:

```js
{ email_verified_at: { $ne: null } }
```

---

#### `whereBetween(column, [min, max])`

```js
await Mongo.table('orders')
  .whereBetween('created_at', [start, end])
  .get();
```

Equivalent filter:

```js
{
  created_at: { $gte: start, $lte: end }
}
```

---

### 6. Native query modifiers

#### `hint(indexSpec)`

Use a specific index.

```js
await Mongo.table('orders')
  .where('tenant_id', tenantId)
  .hint({ tenant_id: 1, created_at: -1 })
  .latest('created_at')
  .get();
```

Use `hint()` when you want predictable query plans in production.

---

#### `collation(spec)`

Use MongoDB collation for string comparison and sorting.

```js
await Mongo.table('users')
  .where('name', 'like', 'alice%')
  .collation({ locale: 'en', strength: 2 })
  .get();
```

---

#### `comment(text)`

Attach a comment to the query for logs, profiling, and observability.

```js
await Mongo.table('orders')
  .where('tenant_id', tenantId)
  .comment('billing.dashboard.orders')
  .get();
```

Use comments consistently for dashboards, jobs, and high-value query paths.

---

#### `maxTimeMS(ms)`

Set a query execution time limit.

```js
await Mongo.table('search_logs')
  .where('tenant_id', tenantId)
  .maxTimeMS(1000)
  .get();
```

This is especially useful for user-facing search and admin dashboards.

---

#### `readConcern(level)`

Set read concern.

```js
await Mongo.table('orders')
  .where('status', 'paid')
  .readConcern('majority')
  .get();
```

The builder stores this as:

```js
{
  readConcern: { level: 'majority' }
}
```

---

#### `cache(seconds)`

Enable cache-aware query execution when a cache engine is available.

```js
const users = await User
  .where('active', true)
  .latest('created_at')
  .cache(60)
  .get();
```

The builder generates a cache key from:

```txt picker
collection name
filter
options
pipeline
```

and hashes the signature with SHA-1 under a `qry:` prefix.

```txt picker
qry:<sha1>
```

Cache only works when the builder has a cache engine. Model-created builders can receive the globally wired RawNode cache engine.

---

### 7. Ordering, limit, and offset

#### `orderBy(column, direction)`

```js
await Mongo.table('posts')
  .orderBy('created_at', 'desc')
  .get();
```

Accepted descending values:

```js
'desc'
-1
```

Everything else resolves to ascending.

```js
await Mongo.table('posts').orderBy('title', 'asc').get();
```

---

#### `latest(column = 'createdAt')`

Shortcut for descending sort.

```js
await Mongo.table('posts')
  .latest('published_at')
  .limit(10)
  .get();
```

Default field:

```js
createdAt
```

If your schema uses snake case, pass the field explicitly:

```js
latest('created_at')
```

---

#### `oldest(column = 'createdAt')`

Shortcut for ascending sort.

```js
await Mongo.table('posts')
  .oldest('published_at')
  .limit(10)
  .get();
```

---

#### `skip(value)` / `offset(value)`

```js
await Mongo.table('posts')
  .skip(50)
  .limit(25)
  .get();
```

`offset()` is an alias:

```js
await Mongo.table('posts')
  .offset(50)
  .take(25)
  .get();
```

---

#### `take(value)` / `limit(value)`

```js
await Mongo.table('posts')
  .take(10)
  .get();
```

`limit()` is an alias:

```js
await Mongo.table('posts')
  .limit(10)
  .get();
```

---

#### `inRandomOrder()`

Uses an aggregation `$sample` stage.

```js
await Mongo.table('products')
  .inRandomOrder()
  .limit(5)
  .get();
```

The sample size is based on the current builder limit or `100` if no limit has been set.

Production note: random sampling can be expensive on large collections. Use it carefully for user-facing endpoints.

---

### 8. Aggregation-style joins

#### `join(table, localField, operator = '=', foreignField)`

Adds a `$lookup` stage.

```js
const users = await Mongo.table('users')
  .join('orders', '_id', '=', 'user_id')
  .where('active', true)
  .get();
```

Result shape:

```js
{
  _id: ObjectId(...),
  name: 'Alice',
  orders: [
    // matching documents from the orders collection
  ]
}
```

The `as` field is the table/collection name.

---

#### `leftJoin(table, localField, operator, foreignField)`

Alias for `join()`.

```js
await Mongo.table('users')
  .leftJoin('profiles', '_id', '=', 'user_id')
  .get();
```

MongoDB `$lookup` behaves like a left outer join: documents are preserved even when the lookup array is empty.

---

### 9. Writes

#### `insert(data)`

Insert one document or many documents.

```js
await Mongo.table('users').insert({
  name: 'Alice',
  email: 'alice@example.com',
});
```

```js
await Mongo.table('users').insert([
  { name: 'Alice' },
  { name: 'Bob' },
]);
```

Array input delegates to `insertMany()`. Object input delegates to `insertOne()`.

---

#### `update(data)`

Updates all documents matching the current filter using `$set`.

```js
await Mongo.table('users')
  .where('active', false)
  .update({
    archived: true,
    archived_at: new Date(),
  });
```

Equivalent update:

```js
collection.updateMany(filter, {
  $set: data
});
```

---

#### `delete()`

Deletes all documents matching the current filter.

```js
await Mongo.table('sessions')
  .where('expires_at', '<=', new Date())
  .delete();
```

Equivalent operation:

```js
collection.deleteMany(filter)
```

---

#### `increment(column, amount = 1)`

Increments a numeric field.

```js
await Mongo.table('counters')
  .where('_id', 'users')
  .increment('seq');
```

```js
await Mongo.table('counters')
  .where('_id', 'users')
  .increment('seq', 10);
```

Equivalent update:

```js
{
  $inc: {
    seq: 10
  }
}
```

---

#### `decrement(column, amount = 1)`

Decrements a numeric field.

```js
await Mongo.table('inventory')
  .where('_id', productId)
  .decrement('stock');
```

`decrement(column, amount)` delegates to `increment(column, -amount)`.

---

#### Advanced write options

The current QueryBuilder write helpers are intentionally simple. For options such as `session`, `writeConcern`, `comment`, `arrayFilters`, `bypassDocumentValidation`, and `let`, use the raw collection:

```js
await Mongo.collection('users').updateMany(
  { active: false },
  { $set: { archived: true } },
  {
    session,
    writeConcern: { w: 'majority' },
    comment: 'users.archive-inactive',
  }
);
```

This keeps QueryBuilder clean while preserving full native-driver-style control through `Collection`.

---

### 10. Pagination and batch processing

#### `paginate(perPage = 15, page = 1)`

```js
const result = await Mongo.table('users')
  .where('active', true)
  .latest('created_at')
  .paginate(25, 2);
```

Response shape:

```js
{
  data: [
    // page documents
  ],
  meta: {
    total: 1250,
    per_page: 25,
    current_page: 2,
    last_page: 50,
    from: 26,
    to: 50
  }
}
```

When a model class is attached, `data` contains hydrated model instances.

Production note: offset pagination with high page numbers can become expensive. For high-volume feeds or exports, prefer `chunkById()` or cursor-based designs.

---

#### `chunk(count, callback)`

Processes records in batches.

```js
await Mongo.table('users')
  .where('active', true)
  .chunk(500, async (users) => {
    await syncUsers(users);
  });
```

Return `false` from the callback to stop processing early.

```js
await Mongo.table('users')
  .where('active', true)
  .chunk(500, async (users) => {
    if (shouldStop(users)) return false;
  });
```

The builder internally uses cursor async iteration.

---

#### `lazy()`

Returns an async generator.

```js
for await (const user of Mongo.table('users').where('active', true).lazy()) {
  await processUser(user);
}
```

This is ideal for memory-sensitive background work.

---

#### `chunkById(count, callback)`

Processes documents in `_id` order.

```js
await Mongo.table('users')
  .where('active', true)
  .chunkById(1000, async (users) => {
    await processUsers(users);
  });
```

Return `false` from the callback to stop early.

```js
await Mongo.table('users')
  .where('active', true)
  .chunkById(1000, async (users) => {
    await processUsers(users);
    if (shouldStop()) return false;
  });
```

Implementation note: `chunkById()` modifies the builder by applying `_id` ordering and limit. Use a fresh builder instance for this operation.

---

### 11. Atomic passthrough operations

#### `findOneAndUpdate(...)`

QueryBuilder provides a hydrated passthrough to `collection.findOneAndUpdate()`.

```js
const user = await Mongo.table('users')
  .where('email', 'alice@example.com')
  .findOneAndUpdate(
    { $set: { verified: true } },
    { returnDocument: 'after' }
  );
```

It also supports native-style explicit filter/update/options:

```js
const user = await Mongo.table('users')
  .findOneAndUpdate(
    { email: 'alice@example.com' },
    { $set: { verified: true } },
    { returnDocument: 'after' }
  );
```

If a model class is attached and the operation returns a document, the builder hydrates it into a model instance.

---

#### `findOneAndDelete(...)`

QueryBuilder provides a hydrated passthrough to `collection.findOneAndDelete()`.

```js
const deleted = await Mongo.table('users')
  .where('email', 'alice@example.com')
  .findOneAndDelete();
```

With options:

```js
const deleted = await Mongo.table('pending_invites')
  .where('email', 'alice@example.com')
  .findOneAndDelete({
    sort: { created_at: -1 },
    projection: { token: 0 },
  });
```

If a model class is attached and the operation returns a document, the builder hydrates it into a model instance.

---

### 12. Debugging

#### `dump()`

Prints the current builder state.

```js
Mongo.table('users')
  .where('active', true)
  .latest('created_at')
  .limit(10)
  .dump();
```

Output includes:

```txt picker
--- Query Builder Dump ---
Filter: ...
Pipeline: ...
Options: ...
```

Pipeline is printed only when aggregation mode is active.

---

#### `dd()`

Dumps the query state and exits the process.

```js
Mongo.table('users')
  .where('active', true)
  .dd();
```

Use this in local development only. Do not call `dd()` in production code.

---

#### `_generateCacheKey()`

Internal helper that builds a stable cache key for the query state.

The signature includes:

```js
{
  col: this.collection.collectionName,
  filter: this._filter,
  opts: this._options,
  pipe: this._pipeline
}
```

The signature is JSON-stringified, hashed with SHA-1, and prefixed with:

```txt picker
qry:
```

This is how `cache(seconds)` identifies equivalent query states.

---

### 13. Cache-aware queries

#### Basic usage

```js
const users = await User
  .where('active', true)
  .latest('created_at')
  .cache(60)
  .get();
```

#### How it works

When `cache(seconds)` is set and the builder has a cache engine:

1. The builder generates a query cache key.
2. The cache engine checks for an existing value.
3. If a value exists, it is returned.
4. If not, the database query runs.
5. The result is cached for the requested TTL.
6. Model hydration still occurs after retrieval.

#### Best use cases

Use `cache()` for:

- dashboard read queries,
- navigation counters,
- expensive admin filters,
- relatively stable landing-page data,
- frequently repeated relationship queries.

Avoid `cache()` for:

- highly volatile writes,
- real-time feeds,
- security-sensitive authorization decisions unless invalidation is strict,
- queries that include non-deterministic values unless those values are intentional parts of the key.

---

### 14. Model integration

#### Model-created builders

Models create QueryBuilder instances with the model class attached.

```js
const users = await User
  .query()
  .where('active', true)
  .get();
```

#### Static model shortcuts

Depending on your `Model` API surface, static shortcuts can expose builder methods directly:

```js
const users = await User
  .where('active', true)
  .orderBy('created_at', 'desc')
  .get();
```

#### Hydration

When the builder is model-aware:

```js
const user = await User.where('email', 'alice@example.com').first();
```

`user` is a `User` model instance, not only a plain object.

This enables:

```js
user.get('email');
user.set('last_seen_at', new Date());
await user.save();
```

---

### 15. Native collection escape hatch

QueryBuilder is deliberately small and readable. RawMongo collections remain available for full native-style power.

```js
const users = Mongo.collection('users');

await users.updateMany(
  { active: false },
  { $set: { archived: true } },
  {
    writeConcern: { w: 'majority' },
    comment: 'users.archive',
  }
);
```

Use this escape hatch for:

- transactions,
- complex aggregation pipelines,
- full write option propagation,
- array filters,
- advanced update operators,
- bulk writes,
- exact native-driver migration behavior.

---

### 16. Production recipes

#### User directory with search

```js
export async function listUsers({ page = 1, search = '', tenantId }) {
  const query = Mongo.table('users')
    .where('tenant_id', tenantId)
    .project({
      password: 0,
      reset_token: 0,
      two_factor_secret: 0,
    })
    .comment('users.directory')
    .maxTimeMS(1000)
    .latest('created_at');

  if (search) {
    query.where('email', 'like', `${search}%`);
  }

  return query.paginate(50, page);
}
```

---

#### Admin dashboard cards

```js
const [activeUsers, paidOrders, failedJobs] = await Promise.all([
  Mongo.table('users')
    .where('active', true)
    .cache(30)
    .count(),

  Mongo.table('orders')
    .where('status', 'paid')
    .whereBetween('created_at', [start, end])
    .cache(30)
    .count(),

  Mongo.table('jobs')
    .where('status', 'failed')
    .cache(10)
    .count(),
]);
```

---

#### Background email batch

```js
await Mongo.table('users')
  .where('newsletter_enabled', true)
  .whereNotNull('email_verified_at')
  .orderBy('_id', 'asc')
  .chunkById(1000, async (users) => {
    await enqueueNewsletterBatch(users);
  });
```

---

#### Product recommendations

```js
const products = await Mongo.table('products')
  .where('published', true)
  .whereIn('category_id', categoryIds)
  .inRandomOrder()
  .limit(8)
  .get();
```

Production note: random sampling can be expensive at scale. Prefer precomputed recommendation sets for high-traffic endpoints.

---

#### Joined report

```js
const users = await Mongo.table('users')
  .where('tenant_id', tenantId)
  .join('orders', '_id', '=', 'user_id')
  .project({
    name: 1,
    email: 1,
    orders: 1,
  })
  .latest('created_at')
  .limit(100)
  .get();
```

For complex reporting, use raw aggregation directly:

```js
await Mongo.collection('users')
  .aggregate([
    { $match: { tenant_id: tenantId } },
    { $lookup: { from: 'orders', localField: '_id', foreignField: 'user_id', as: 'orders' } },
    { $unwind: '$orders' },
    { $group: { _id: '$_id', total: { $sum: '$orders.amount' } } },
  ])
  .toArray();
```

---

### 17. Performance guidance

#### Prefer indexed filters

Good:

```js
await Mongo.table('orders')
  .where('tenant_id', tenantId)
  .where('status', 'paid')
  .latest('created_at')
  .limit(50)
  .get();
```

Index:

```js
await Mongo.db('app').orders.createIndex({
  tenant_id: 1,
  status: 1,
  created_at: -1,
});
```

#### Use `hint()` on critical paths

```js
await Mongo.table('orders')
  .where('tenant_id', tenantId)
  .where('status', 'paid')
  .hint({ tenant_id: 1, status: 1, created_at: -1 })
  .latest('created_at')
  .limit(50)
  .get();
```

#### Use `maxTimeMS()`

```js
await Mongo.table('audit_logs')
  .where('tenant_id', tenantId)
  .maxTimeMS(1500)
  .limit(500)
  .get();
```

#### Avoid deep offset pagination for huge data

This can become expensive:

```js
await Mongo.table('events')
  .skip(500000)
  .limit(100)
  .get();
```

Prefer `_id`-based chunking or cursor-based paging for high-volume data:

```js
await Mongo.table('events')
  .where('_id', '>', lastSeenId)
  .orderBy('_id', 'asc')
  .limit(100)
  .get();
```

#### Use `chunk()` and `lazy()` for exports

```js
for await (const user of Mongo.table('users').lazy()) {
  await writeCsvRow(user);
}
```

---

### 18. Safety and correctness

#### Do not reuse mutated builders casually

Some methods mutate the builder state:

```js
const query = Mongo.table('users').where('active', true);

const first = await query.first(); // applies limit(1)
const all = await query.get();     // still limited unless reset/new builder
```

Prefer fresh builders:

```js
const first = await Mongo.table('users').where('active', true).first();
const all = await Mongo.table('users').where('active', true).get();
```

#### Be careful with `delete()`

This deletes every matching document.

```js
await Mongo.table('users')
  .where('archived', true)
  .delete();
```

Always validate filters before destructive operations.

#### Be careful with broad `update()`

This updates every matching document using `$set`.

```js
await Mongo.table('users')
  .where('active', false)
  .update({ archived: true });
```

For complex updates, use the collection directly.

#### Use comments for operational traceability

```js
await Mongo.table('orders')
  .where('tenant_id', tenantId)
  .comment('orders.cleanup.expired')
  .delete();
```

---

### 19. Current implementation notes

#### `explain()`

The current `QueryBuilder` includes `explain(verbosity = 'queryPlanner')`, but it expects a `build()` helper. If your current shipped source does not include `build()`, add/restore it before relying on `builder.explain()`.

Suggested behavior for `build()`:

```js
build() {
  return {
    filter: this._filter,
    options: this._options,
    pipeline: this._pipeline,
    isAggregation: this._isAggregation,
  };
}
```

Until that helper is present, use raw collection explain:

```js
await Mongo.collection('users')
  .find({ active: true }, { hint: { active: 1 } })
  .explain('executionStats');
```

#### Convenience writes do not currently accept operation options

The builder’s current `insert()`, `update()`, `delete()`, `increment()`, and `decrement()` are convenience methods. They do not expose a full options parameter.

Use collection methods for advanced options:

```js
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

#### `chunkById()` mutates builder state

`chunkById()` applies `_id` ordering, limit, and additional `_id > lastId` filters during processing. Use it as a terminal operation on a fresh builder.

---

### 20. API reference

#### Construction

```txt picker
new QueryBuilder(collection, modelClass = null, cache = null)
```

#### Projection

```txt picker
project(spec)
select(...columns)
addSelect(...columns)
```

#### Native modifiers

```txt picker
hint(indexSpec)
collation(spec)
comment(text)
maxTimeMS(ms)
readConcern(level)
cache(seconds)
```

#### Reads

```txt picker
get()
first()
firstOrFail()
find(id)
value(column)
pluck(column)
count()
exists()
doesntExist()
```

#### Filters

```txt picker
where(column, value)
where(column, operator, value)
where(object)
orWhere(column, value)
orWhere(column, operator, value)
whereIn(column, values)
whereNotIn(column, values)
whereNull(column)
whereNotNull(column)
whereBetween(column, [min, max])
```

#### Joins

```txt picker
join(table, localField, operator = '=', foreignField)
leftJoin(table, localField, operator, foreignField)
```

#### Ordering and pagination

```txt picker
orderBy(column, direction = 'asc')
latest(column = 'createdAt')
oldest(column = 'createdAt')
inRandomOrder()
skip(value)
offset(value)
take(value)
limit(value)
paginate(perPage = 15, page = 1)
```

#### Writes

```txt picker
insert(data)
update(data)
delete()
increment(column, amount = 1)
decrement(column, amount = 1)
```

#### Batch processing

```txt picker
chunk(count, callback)
lazy()
chunkById(count, callback)
```

#### Atomic passthroughs

```txt picker
findOneAndUpdate(arg1, arg2, arg3)
findOneAndDelete(arg1, arg2)
```

#### Debugging

```txt picker
dump()
dd()
_generateCacheKey()
```

---

### 21. Recommended documentation placement

```txt picker
resources/docs/1.x/rawmongo/builder.md
resources/docs/1.x/rawmongo/builder/features.md
```

The overview page should live at:

```txt picker
/docs/1.x/rawmongo/builder
```

The feature reference should live at:

```txt picker
/docs/1.x/rawmongo/builder/features
```

---

### 22. Best-practice checklist

Before using QueryBuilder in production:

- Create indexes for common filters and sorts.
- Use `maxTimeMS()` for user-facing expensive queries.
- Use `comment()` for dashboard, job, and report queries.
- Use `project()` or `select()` to avoid returning sensitive fields.
- Use `cache()` only with a correctly wired cache engine and clear invalidation strategy.
- Use `chunk()`, `lazy()`, or `chunkById()` for large background jobs.
- Use native `Collection` methods when you need sessions, transactions, write concern, array filters, bulk writes, or full aggregation power.
- Avoid reusing builder instances after terminal methods that mutate state, such as `first()` and `chunkById()`.
- Avoid broad `update()` and `delete()` without strict filters.
- Treat `like` regex queries carefully and index/search-design accordingly.
