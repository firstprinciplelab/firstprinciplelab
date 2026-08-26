---
title: RawMongo Main Features
description: A complete feature guide for RawMongo: shell-style access, native-driver compatibility, CRUD, cursors, aggregation, indexes, transactions, change streams, GridFS, models, query builder, migrations, and production options.
order: 2
---

# RawMongo Main Features

RawMongo combines a native MongoDB driver surface, a mongosh-like shell facade, and a RawNode-friendly model/query-builder layer.

This page documents the main features that matter in production applications.

```js
import { Mongo } from '#rawmongo';

const db = Mongo.db('app');

const users = await db.users
  .find({ active: true }, { projection: { password: 0 }, maxTimeMS: 1000 })
  .sort({ created_at: -1 })
  .limit(25)
  .toArray();
```

---

## Feature map

| Feature | RawMongo API | What it gives you |
|---|---|---|
| Shell-style database access | `Mongo.db('app').users` | mongosh-like collection access in real apps |
| Native-driver compatibility | `MongoClient`, `Db`, `Collection`, `Cursor` | familiar migration path from the native driver |
| Raw collection access | `Mongo.collection('users')` | direct collection operations |
| Raw database access | `Mongo.rawDb('app')` | unproxied database handle |
| Fluent queries | `Mongo.table('users')` | Laravel-like query readability |
| Models | `class User extends Model` | validation, serialization, relationships, model methods |
| Migrations | `Schema.create(...)` | collection and index lifecycle management |
| Sessions | `Mongo.withSession(...)` | consistent scoped operations |
| Transactions | `Mongo.transaction(...)` | multi-write consistency when supported by topology |
| Change streams | `collection.watch(...)` | real-time database events |
| GridFS | `Mongo.gridfs(...)` | large-file storage and streaming |
| Admin helpers | `Mongo.admin()` | health checks and server diagnostics |
| BSON helpers | `Mongo.objectId()`, `Mongo.Decimal128` | typed MongoDB values |

---

## 1. Three access modes

RawMongo intentionally supports three database styles.

### mongosh-style

Use this for the cleanest day-to-day database syntax.

```js
const db = Mongo.db('app');

await db.users.insertOne({ name: 'Alice' });
await db.users.find({ active: true }).toArray();
await db.orders.aggregate([{ $match: { status: 'paid' } }]).toArray();
```

### Native-driver-style

Use this when migrating from the MongoDB Native Node.js Driver or when you want explicit database and collection handles.

```js
const client = Mongo.client();
const db = client.db('app');
const users = db.collection('users');

await users.insertOne({ name: 'Alice' });
```

Or through the RawMongo facade:

```js
const users = Mongo.rawDb('app').collection('users');
await users.findOne({ email: 'alice@example.com' });
```

### RawNode fluent style

Use this when you want readable query-builder syntax.

```js
const users = await Mongo.table('users')
  .where('active', true)
  .whereIn('role', ['admin', 'editor'])
  .orderBy('created_at', 'desc')
  .limit(25)
  .get();
```

---

## 2. Connection lifecycle

### Standalone connection

```js
import { Mongo } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, {
  dbName: 'app',
  minPoolSize: 2,
  maxPoolSize: 20,
});

const db = Mongo.db('app');
await db.users.findOne({});

await Mongo.close();
```

### Native client connection

```js
import { MongoClient } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 2,
  maxPoolSize: 20,
});

await client.connect();

const users = client.db('app').collection('users');
await users.findOne({});

await client.close();
```

### RawNode provider connection

Inside RawNode, the provider can expose a manager and static facade wiring:

```js
const mongo = app.resolve('mongo');
await mongo.ready();

const db = Mongo.db();
await db.users.findOne({});
```

---

## 3. mongosh-style API

`Mongo.db(name)` returns a shell-style database proxy. Unknown properties become collection names.

```js
const db = Mongo.db('rawnode');

await db.users.findOne({ email: 'alice@example.com' });
await db.posts.find({ published: true }).toArray();
await db.audit_logs.countDocuments({ type: 'login' });
```

### Special collection names

Use `getCollection()` when a collection name contains a dash, space, dot, or collides with a real database method.

```js
await db.getCollection('blog-posts').findOne({ slug: 'hello' });
await db.getCollection('analytics.events').insertOne({ type: 'page_view' });
await db.getCollection('stats').find({}).toArray();
```

Real database methods take priority:

```js
await db.stats();                         // database stats
await db.getCollection('stats').find({}); // collection named "stats"
```

### Switch databases

```js
const db = Mongo.use('app');
await db.users.findOne({});

const adminDb = db.getSiblingDB('admin');
await adminDb.runCommand({ ping: 1 });
```

### Database commands

```js
await db.runCommand({ ping: 1 });
await db.command({ dbStats: 1 });
await Mongo.command({ ping: 1 }, { dbName: 'app' });
```

---

## 4. CRUD

### Insert

```js
const db = Mongo.db('app');

const one = await db.users.insertOne({
  name: 'Alice',
  email: 'alice@example.com',
  active: true,
  created_at: new Date(),
});

const many = await db.users.insertMany([
  { name: 'Bob', active: true, created_at: new Date() },
  { name: 'Charlie', active: false, created_at: new Date() },
]);
```

### Find

```js
const user = await db.users.findOne({ email: 'alice@example.com' });

const users = await db.users
  .find({ active: true })
  .project({ password: 0 })
  .sort({ created_at: -1 })
  .limit(25)
  .toArray();
```

### Update

```js
await db.users.updateOne(
  { email: 'alice@example.com' },
  { $set: { verified: true, verified_at: new Date() } }
);

await db.users.updateMany(
  { active: false },
  { $set: { archived: true, archived_at: new Date() } }
);
```

### Replace

```js
await db.profiles.replaceOne(
  { user_id: user._id },
  {
    user_id: user._id,
    bio: 'RawNode developer',
    updated_at: new Date(),
  },
  { upsert: true }
);
```

### Delete

```js
await db.users.deleteOne({ email: 'old@example.com' });
await db.sessions.deleteMany({ expires_at: { $lt: new Date() } });
```

### Atomic find-and-modify helpers

```js
const updated = await db.users.findOneAndUpdate(
  { email: 'alice@example.com' },
  { $set: { verified: true } },
  {
    returnDocument: 'after',
    projection: { password: 0 },
    comment: 'admin verification',
  }
);

const removed = await db.invites.findOneAndDelete(
  { email: 'alice@example.com' },
  { sort: { created_at: -1 } }
);
```

---

## 5. Cursors

RawMongo cursors are async iterable and support common cursor operations.

```js
const cursor = db.users
  .find({ active: true })
  .sort({ created_at: -1 })
  .batchSize(500)
  .comment('active-user-export');

for await (const user of cursor) {
  console.log(user.email);
}
```

### Convert to array

```js
const users = await db.users.find({ active: true }).toArray();
```

### forEach

```js
await db.users.find({ active: true }).forEach(async (user) => {
  console.log(user.email);
});
```

### map

```js
const emails = await db.users
  .find({ active: true })
  .map((user) => user.email)
  .toArray();
```

### Count from cursor

```js
const count = await db.users.find({ active: true }).count();
```

---

## 6. Aggregation

```js
const summary = await db.orders.aggregate([
  { $match: { status: 'paid' } },
  {
    $group: {
      _id: '$currency',
      total: { $sum: '$amount' },
      count: { $sum: 1 },
    },
  },
  { $sort: { total: -1 } },
]).allowDiskUse(true).toArray();
```

Database-level aggregation can be used for command-style pipelines such as operational diagnostics when supported by the server.

---

## 7. Indexes

Create indexes before scaling reads.

```js
await db.users.createIndex({ email: 1 }, { unique: true });

await db.orders.createIndexes([
  {
    key: { user_id: 1, created_at: -1 },
    name: 'user_orders_by_created_at',
  },
  {
    key: { status: 1 },
    name: 'orders_by_status',
  },
]);
```

Inspect and manage indexes:

```js
const indexes = await db.users.listIndexes();

await db.users.hideIndex('orders_by_status');
await db.users.unhideIndex('orders_by_status');
await db.users.dropIndex('orders_by_status');
```

---

## 8. Bulk writes

```js
await db.users.bulkWrite(
  [
    {
      insertOne: {
        document: {
          name: 'New User',
          email: 'new@example.com',
          created_at: new Date(),
        },
      },
    },
    {
      updateOne: {
        filter: { email: 'alice@example.com' },
        update: { $set: { active: true } },
        upsert: true,
      },
    },
    {
      deleteMany: {
        filter: { archived: true },
      },
    },
  ],
  {
    ordered: false,
    writeConcern: { w: 'majority' },
    comment: 'bulk user maintenance',
  }
);
```

---

## 9. Production options

RawMongo keeps production options close to the operation that needs them.

### Read options

```js
const users = await db.users
  .find(
    { active: true },
    {
      projection: { password: 0 },
      readConcern: { level: 'majority' },
      maxTimeMS: 1000,
      comment: 'active users page',
    }
  )
  .hint({ active: 1, created_at: -1 })
  .toArray();
```

### Write options

```js
await db.orders.insertOne(order, {
  writeConcern: { w: 'majority' },
  bypassDocumentValidation: false,
  comment: 'checkout order insert',
});
```

### Update options

```js
await db.users.updateMany(
  { 'roles.name': 'editor' },
  { $set: { 'roles.$[role].active': true } },
  {
    arrayFilters: [{ 'role.name': 'editor' }],
    collation: { locale: 'en', strength: 2 },
    writeConcern: { w: 'majority' },
    comment: 'activate editor roles',
  }
);
```

---

## 10. Sessions

```js
const session = Mongo.startSession();

try {
  await db.users.insertOne(
    { name: 'Session User', created_at: new Date() },
    { session }
  );

  await db.audit_logs.insertOne(
    { action: 'user_created', created_at: new Date() },
    { session }
  );
} finally {
  await session.endSession();
}
```

Or let RawMongo manage session cleanup:

```js
await Mongo.withSession(async (session, { db, collection }) => {
  await db.users.insertOne(
    { name: 'Alice', created_at: new Date() },
    { session }
  );

  await collection('audit_logs').insertOne(
    { action: 'user_created', created_at: new Date() },
    { session }
  );
});
```

---

## 11. Transactions

```js
await Mongo.transaction(async (session, { db }) => {
  await db.accounts.updateOne(
    { _id: fromId },
    { $inc: { balance: -100 } },
    { session }
  );

  await db.accounts.updateOne(
    { _id: toId },
    { $inc: { balance: 100 } },
    { session }
  );

  await db.ledger.insertOne(
    {
      from_id: fromId,
      to_id: toId,
      amount: 100,
      created_at: new Date(),
    },
    { session }
  );
}, {
  dbName: 'banking',
  transactionOptions: {
    readConcern: { level: 'snapshot' },
    writeConcern: { w: 'majority' },
  },
});
```

> [!NOTE]
> Transactions depend on MongoDB deployment topology and server support.

---

## 12. Change streams

### Collection-level watch

```js
const stream = db.users.watch(
  [{ $match: { operationType: { $in: ['insert', 'update', 'delete'] } } }],
  { fullDocument: 'updateLookup' }
);

stream.on('change', (change) => {
  console.log('User changed:', change);
});

stream.on('error', (err) => {
  console.error('Change stream error:', err);
});
```

### Async iteration

```js
for await (const change of db.users.watch([], { fullDocument: 'updateLookup' })) {
  console.log(change);
}
```

### Database-level and cluster-level watch

```js
const dbStream = Mongo.db('app').watch([], { fullDocument: 'updateLookup' });
const clusterStream = Mongo.watch([], { fullDocument: 'updateLookup' });
```

> [!NOTE]
> Change streams depend on MongoDB deployment topology and server support.

---

## 13. GridFS

RawMongo includes `GridFSBucket` for large-file storage using MongoDB GridFS-style collections.

### Upload

```js
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Mongo } from '#rawmongo';

const bucket = Mongo.gridfs({ bucketName: 'uploads' });

const upload = bucket.openUploadStream('avatar.png', {
  metadata: {
    user_id: Mongo.objectId(),
    contentType: 'image/png',
  },
});

await pipeline(createReadStream('./avatar.png'), upload);
```

### Download

```js
const download = bucket.openDownloadStream(fileId);
await pipeline(download, responseStream);
```

### Custom bucket

```js
const bucket = Mongo.gridfs({
  bucketName: 'media',
  chunkSize: 512 * 1024,
});
```

---

## 14. Models and ORM

RawMongo models provide structured application models without forcing you to give up raw collections.

```js
import { Model } from '#rawmongo';

class User extends Model {
  static get collectionName() {
    return 'users';
  }

  static get schema() {
    return {
      name: { type: String, required: true },
      email: { type: String, required: true },
      role: { type: String, default: 'user' },
      active: { type: Boolean, default: true },
      created_at: { type: Date, default: () => new Date() },
    };
  }

  static hidden = ['password'];
  static appends = ['display_name'];

  getDisplayNameAttribute() {
    return `${this.get('name')} <${this.get('email')}>`;
  }
}
```

Create and query models:

```js
const user = await User.create({
  name: 'Alice',
  email: 'alice@example.com',
});

const activeUsers = await User
  .where('active', true)
  .orderBy('created_at', 'desc')
  .get();
```

Model instances support normal document-style workflows:

```js
const user = new User({ name: 'Alice', email: 'alice@example.com' });
await user.save();

user.set('role', 'admin');
await user.save();

await user.delete();
```

Use the raw collection escape hatch whenever needed:

```js
const collection = User.native();
await collection.createIndex({ email: 1 }, { unique: true });
```

---

## 15. Relationships

Supported model relationship patterns include:

- `hasMany`
- `hasOne`
- `belongsTo`
- `belongsToMany`
- `belongsToManyInverse`
- `hasManyThrough`
- `morphMany`
- `morphTo`

Example:

```js
class Post extends Model {
  static get collectionName() {
    return 'posts';
  }
}

const user = await User.find(id);
const posts = await user.hasMany(Post, 'user_id').latest('created_at').get();
```

---

## 16. Query builder

`Mongo.table(name)` creates a RawMongo query builder for readable, Laravel-like application queries.

```js
const users = await Mongo.table('users')
  .where('active', true)
  .whereIn('role', ['admin', 'editor'])
  .whereBetween('created_at', [start, end])
  .project({ password: 0 })
  .orderBy('created_at', 'desc')
  .limit(50)
  .get();
```

### Common filters

```js
await Mongo.table('users').where('active', true).get();
await Mongo.table('users').whereIn('role', ['admin', 'editor']).get();
await Mongo.table('users').whereNotIn('role', ['banned']).get();
await Mongo.table('users').whereNull('deleted_at').get();
await Mongo.table('users').whereNotNull('email_verified_at').get();
await Mongo.table('users').whereBetween('age', [18, 65]).get();
```

### Ordering and limits

```js
await Mongo.table('posts').latest('created_at').limit(10).get();
await Mongo.table('posts').oldest('created_at').skip(20).take(10).get();
await Mongo.table('posts').inRandomOrder().limit(5).get();
```

### Writes

```js
await Mongo.table('users').insert({ name: 'Alice' });
await Mongo.table('users').where('active', false).update({ archived: true });
await Mongo.table('users').where('archived', true).delete();
await Mongo.table('counters').where('_id', 'users').increment('seq', 1);
```

### Pagination

```js
const page = await Mongo.table('users')
  .where('active', true)
  .orderBy('created_at', 'desc')
  .paginate(25, 1);

console.log(page.data);
console.log(page.meta);
```

### Chunking and lazy iteration

```js
await Mongo.table('users').where('active', true).chunk(500, async (users) => {
  // process each batch
});

for await (const user of Mongo.table('users').where('active', true).lazy()) {
  // process one document at a time
}
```

---

## 17. Schema and migrations

RawMongo supports migration-style schema helpers for collection creation and indexing.

```js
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

TTL index example:

```js
export default class CreateSessionsCollection {
  async up() {
    await Schema.create('sessions', (collection) => {
      collection.index('expires_at', { expireAfterSeconds: 0 });
    });
  }

  async down() {
    await Schema.drop('sessions');
  }
}
```

Inside RawNode applications:

```js
const schema = app.resolve('mongo.schema');
const migrator = app.resolve('mongo.migrator');
```

---

## 18. RawNode framework integration

RawMongo integrates through RawNode’s service-provider and container system.

```js
app.resolve('mongo');          // RawMongo manager
app.resolve('mongoClient');    // MongoClient instance
app.resolve('db');             // default Db instance
app.resolve('mongo.admin');    // Admin helper
app.resolve('mongo.schema');   // Schema helper
app.resolve('mongo.migrator'); // Migrator helper
app.resolve('mongo.gridfs');   // GridFSBucket instance
app.resolve('ObjectId');       // BSON ObjectId
```

Controller example:

```js
import { Mongo } from '#rawmongo';

export class UserController {
  async index(req, res) {
    const users = await Mongo.db()
      .users
      .find({ active: true })
      .sort({ created_at: -1 })
      .limit(25)
      .toArray();

    return res.json({ users });
  }
}
```

The provider can connect eagerly at boot or lazily when `mongo.ready()` / `mongo.connect()` is called, depending on configuration.

---

## 19. Health checks and admin commands

Facade helpers:

```js
await Mongo.ping();
await Mongo.serverStatus();
await Mongo.listDatabases();
```

Admin helper:

```js
const admin = Mongo.admin();

await admin.ping();
await admin.buildInfo();
await admin.serverStatus();
await admin.listDatabases();
await admin.replSetGetStatus();
```

Database diagnostics:

```js
const db = Mongo.db('app');

await db.stats();
await db.listCommands();
await db.getProfilingStatus();
await db.setProfilingLevel(1, { slowms: 100 });
await db.getCollectionNames();
await db.getCollectionInfos();
```

---

## 20. Migration from MongoDB Native Node.js Driver

RawMongo is designed to make migration straightforward.

### Before

```js
import { MongoClient, ObjectId } from 'mongodb';

const client = new MongoClient(process.env.MONGO_URI);
await client.connect();

const db = client.db('app');
const users = db.collection('users');

await users.insertOne({ name: 'Alice' });
```

### After

```js
import { MongoClient, ObjectId } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URI);
await client.connect();

const db = client.db('app');
const users = db.collection('users');

await users.insertOne({ name: 'Alice' });
```

### Optional RawMongo facade

```js
import { Mongo } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });

await Mongo.db('app').users.insertOne({ name: 'Alice' });
```

Recommended migration path:

1. Replace imports first.
2. Keep `MongoClient → db() → collection()` code unchanged where possible.
3. Move scripts, seeders, and admin tools to `Mongo.db('app').collectionName` shell style.
4. Adopt `Model` and `Mongo.table()` gradually for application-level developer joy.

---

## 21. Production guidance

### Use environment variables

```bash
MONGO_URI=mongodb://user:password@localhost:27017/app?authSource=admin
MONGO_DB=app
MONGO_MIN_POOL_SIZE=2
MONGO_MAX_POOL_SIZE=20
```

Never hard-code production credentials in source files.

### Use bounded pool sizes

```js
await Mongo.connect(process.env.MONGO_URI, {
  dbName: 'app',
  minPoolSize: 2,
  maxPoolSize: 20,
});
```

### Use indexes before scaling reads

```js
await Mongo.db('app').users.createIndex({ email: 1 }, { unique: true });
await Mongo.db('app').orders.createIndex({ user_id: 1, created_at: -1 });
```

### Use `maxTimeMS` for user-facing queries

```js
await db.users.find({ active: true }, { maxTimeMS: 1000 }).toArray();
```

### Use write concerns intentionally

```js
await db.orders.insertOne(order, {
  writeConcern: { w: 'majority' },
  comment: 'checkout order insert',
});
```

### Avoid unbounded reads

Prefer limits, projections, batch sizes, and streaming iteration.

```js
for await (const user of db.users.find({}, { projection: { email: 1 } }).batchSize(1000)) {
  // process user
}
```

### Close gracefully

```js
process.once('SIGTERM', async () => {
  await Mongo.close();
  process.exit(0);
});
```

### Treat feature-specific methods as server-dependent

Transactions, change streams, Atlas Search, and admin commands depend on server topology, permissions, and deployment capabilities.

---

## 22. API quick reference

### Mongo facade

```txt
Mongo.connect(uri, options)
Mongo.close(options)
Mongo.disconnect(options)
Mongo.setClient(client, options)
Mongo.setDbName(name)
Mongo.configure(options)
Mongo.client(options)
Mongo.getClient(options)
Mongo.hasClient()

Mongo.db(name, options)
Mongo.getDB(name, options)
Mongo.use(name, options)
Mongo.shell(name, options)
Mongo.rawDb(name, options)
Mongo.unwrapDb(db)

Mongo.collection(name, options)
Mongo.getCollection(name, options)
Mongo.get(name, options)
Mongo.table(name, options)
Mongo.query(name, options)
Mongo.withCollection(name, callback, options)

Mongo.command(command, options)
Mongo.runCommand(command, options)
Mongo.admin(options)
Mongo.gridfs(options)
Mongo.watch(pipeline, options)
Mongo.ping(options)
Mongo.stats(options)
Mongo.listCollections(options)
Mongo.getCollectionNames(options)
Mongo.listDatabases(options)
Mongo.serverStatus(options)

Mongo.startSession(options)
Mongo.withSession(callback, options)
Mongo.transaction(callback, options)
Mongo.withTransaction(callback, options)

Mongo.objectId(value)
Mongo.id(value)
Mongo.isObjectId(value)
Mongo.types()
Mongo.help()
```

### Collection

```txt
collection.find(filter, options)
collection.findOne(filter, options)
collection.aggregate(pipeline, options)
collection.distinct(key, filter, options)
collection.countDocuments(filter, options)
collection.estimatedDocumentCount(options)
collection.watch(pipeline, options)

collection.insertOne(doc, options)
collection.insertMany(docs, options)
collection.bulkWrite(operations, options)

collection.updateOne(filter, update, options)
collection.updateMany(filter, update, options)
collection.replaceOne(filter, replacement, options)
collection.deleteOne(filter, options)
collection.deleteMany(filter, options)
collection.findOneAndUpdate(filter, update, options)
collection.findOneAndDelete(filter, options)
collection.findAndModify(options)

collection.createIndex(keys, options)
collection.createIndexes(indexSpecs, options)
collection.dropIndex(indexName, options)
collection.dropIndexes(options)
collection.listIndexes(options)
collection.indexInformation(options)
collection.hideIndex(indexName)
collection.unhideIndex(indexName)

collection.findById(id, options)
collection.findBy(field, value, options)
collection.findAllBy(field, value, options)
collection.exists(filter)
collection.pluck(field, filter)
collection.random(size)
collection.upsert(filter, update, options)
collection.latest(limit)
collection.oldest(limit)
collection.chunk(size, callback)
collection.table()
collection.query()
```

### QueryBuilder

```txt
builder.where(...)
builder.whereIn(column, values)
builder.whereNotIn(column, values)
builder.whereNull(column)
builder.whereNotNull(column)
builder.whereBetween(column, [min, max])
builder.project(spec)
builder.hint(indexSpec)
builder.collation(spec)
builder.comment(text)
builder.maxTimeMS(ms)
builder.readConcern(level)
builder.explain(verbosity)
builder.cache(seconds)
builder.orderBy(column, direction)
builder.latest(column)
builder.oldest(column)
builder.inRandomOrder()
builder.skip(value)
builder.offset(value)
builder.take(value)
builder.limit(value)
builder.get()
builder.first()
builder.find(id)
builder.insert(data)
builder.update(data)
builder.delete()
builder.increment(column, amount)
builder.decrement(column, amount)
builder.paginate(perPage, page)
builder.chunk(count, callback)
builder.lazy()
builder.chunkById(count, callback)
```

### Model

```txt
Model.setClient(client)
Model.setCache(cache)
Model.register(modelClass, name)
Model.registerAs(name, modelClass)
Model.resolve(name)
Model.native()
Model.clearCaches(options)
Model.query()
Model.where(...)
Model.select(...)
Model.orderBy(...)
Model.first()
Model.create(attributes, options)

model.save(options)
model.delete(options)
model.get(key)
model.set(key, value)
model.fill(attributes)
model.toJSON()
model.toObject()
model.hasMany(RelatedModel, foreignKey, localKey)
model.hasOne(RelatedModel, foreignKey, localKey)
model.belongsTo(RelatedModel, foreignKey, ownerKey)
model.belongsToMany(RelatedModel, foreignKey, relatedKey)
model.hasManyThrough(RelatedModel, IntermediateModel, firstKey, secondKey)
model.morphMany(RelatedModel, name)
model.morphTo(name)
```

---

## 23. Summary

RawMongo’s main strength is that it gives developers multiple levels of control without splitting the database experience into separate tools.

Use raw native-style access when migrating from an existing MongoDB driver codebase or when performing low-level operations that should remain explicit.

Use shell-style access when you want speed, clarity, and `mongosh`-like ergonomics in controllers, console commands, seeders, admin scripts, and internal tools.

Use query builder and models when you want application structure, expressive filtering, validation, serialization, relationships, and RawNode developer joy.

Use schema, migrations, indexes, GridFS, sessions, transactions, and change streams when building production systems.

RawMongo is powerful because these layers are not competing abstractions. They are coordinated access modes over the same database foundation.

