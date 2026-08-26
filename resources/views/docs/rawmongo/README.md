# RawMongo

**A production-grade, zero-dependency, native MongoDB driver + mongosh-style shell facade + Laravel-inspired ORM for RawNode.**

📘 **[View Official Documentation](http://localhost:3000/docs/1.x/rawmongo)**

RawMongo is the database layer for RawNode. It is designed for developers who want the low-level control and migration familiarity of the MongoDB Native Node.js Driver, the expressive feel of `mongosh`, and the productivity of a fluent ORM/query-builder — without pulling in a large dependency stack.

RawMongo gives you three database access styles from one module:

```js
// 1. mongosh-style shell access
const db = Mongo.db('app');
await db.users.find({ active: true }).sort({ created_at: -1 }).limit(20).toArray();

// 2. native-driver-style access
const users = Mongo.rawDb('app').collection('users');
await users.findOne({ email: 'alice@example.com' });

// 3. RawNode fluent access
await Mongo.table('users').where('active', true).orderBy('created_at', 'desc').limit(20).get();
```

---

## Table of Contents

- [Why RawMongo](#why-rawmongo)
- [Installation](#installation)
- [Requirements](#requirements)
- [Quick Start](#quick-start)
- [Import Patterns](#import-patterns)
- [The Three Access Modes](#the-three-access-modes)
- [mongosh-Style API](#mongosh-style-api)
- [Native Driver Compatibility](#native-driver-compatibility)
- [CRUD](#crud)
- [Cursors](#cursors)
- [Aggregation](#aggregation)
- [Indexes](#indexes)
- [Bulk Writes](#bulk-writes)
- [Production Options](#production-options)
- [Sessions and Transactions](#sessions-and-transactions)
- [Change Streams](#change-streams)
- [GridFS](#gridfs)
- [Models and ORM](#models-and-orm)
- [Query Builder](#query-builder)
- [Schema and Migrations](#schema-and-migrations)
- [RawNode Framework Integration](#rawnode-framework-integration)
- [Health Checks and Admin Commands](#health-checks-and-admin-commands)
- [Migration from MongoDB Native Node.js Driver](#migration-from-mongodb-native-nodejs-driver)
- [Security and Production Guidance](#security-and-production-guidance)
- [API Reference](#api-reference)
- [Compatibility Notes](#compatibility-notes)
- [FAQ](#faq)

---

## Why RawMongo

RawMongo is built for teams that want MongoDB access to feel fast, familiar, and framework-native.

**RawMongo is:**

- **Native-driver inspired** — `MongoClient`, `Db`, `Collection`, `Cursor`, `ClientSession`, `ChangeStream`, and `GridFSBucket` follow the same mental model developers already know.
- **mongosh-like** — `Mongo.db('app').users.find(...)` works through a shell-style database proxy.
- **Framework-ready** — integrates with RawNode providers, dependency injection, cache, models, migrations, sessions, auth, and GridFS.
- **ESM-first** — built for modern Node.js with `import` / `export`.
- **Non-blocking by design** — async APIs, cursor iteration, streams for GridFS, and no synchronous filesystem/database work in hot paths.
- **Low-dependency** — built from primitive Node.js modules plus RawNode’s internal primitives.
- **Migration-friendly** — developers moving from the official MongoDB Node.js driver can keep the same database/collection/cursor workflow.

---

## Installation

For a standalone package:

```bash
npm install @rawnode/rawmongo
```

For the RawNode framework monorepo, RawMongo is usually available through RawNode’s package exports/import aliases:

```js
import { Mongo, MongoClient, Model, Schema, ObjectId } from '#rawmongo';
```

For a standalone npm package, use:

```js
import { Mongo, MongoClient, Model, Schema, ObjectId } from '@rawnode/rawmongo';
```

> Replace `@rawnode/rawmongo` with the final published package name if your npm package is published under a different scope.

---

## Requirements

- Modern Node.js with ESM support.
- MongoDB server or compatible deployment.
- For transactions and change streams, use a MongoDB topology that supports them, such as a replica set or sharded cluster.
- For Atlas Search helper methods, use a MongoDB Atlas deployment that supports Atlas Search commands.

---

## Quick Start

```js
import { Mongo } from '@rawnode/rawmongo';

await Mongo.connect(process.env.MONGO_URI, {
  dbName: 'rawnode',
  maxPoolSize: 20,
});

const db = Mongo.db('rawnode');

await db.users.insertOne({
  name: 'Alice',
  email: 'alice@example.com',
  active: true,
  created_at: new Date(),
});

const users = await db.users
  .find({ active: true })
  .sort({ created_at: -1 })
  .limit(10)
  .toArray();

console.log(users);

await Mongo.close();
```

---

## Import Patterns

### Standalone npm package

```js
import {
  Mongo,
  MongoClient,
  Model,
  QueryBuilder,
  Collection,
  Admin,
  Validator,
  Schema,
  Migrator,
  ObjectId,
  Decimal128,
  Long,
  Timestamp,
  Double,
  Int32,
  MinKey,
  MaxKey,
  UUID,
  Binary,
  GridFSBucket,
} from '@rawnode/rawmongo';
```

### RawNode framework project

```js
import { Mongo, Model, ObjectId } from '#rawmongo';
```

### Default export

```js
import MongoClient from '@rawnode/rawmongo';

const client = new MongoClient(process.env.MONGO_URI);
await client.connect();
```

---

## The Three Access Modes

### 1. mongosh-style

Use this when you want shell-like ergonomics in apps, scripts, seeders, admin tools, and console commands.

```js
const db = Mongo.db('app');

await db.users.insertOne({ name: 'Alice' });
await db.users.find({ active: true }).toArray();
await db.orders.aggregate([{ $match: { status: 'paid' } }]).toArray();
```

### 2. Native-driver-style

Use this when migrating from the MongoDB Native Node.js Driver or when you want explicit `client.db().collection()` code.

```js
const client = Mongo.client();
const db = client.db('app');
const users = db.collection('users');

await users.insertOne({ name: 'Alice' });
```

Or through the facade:

```js
const users = Mongo.rawDb('app').collection('users');
await users.findOne({ email: 'alice@example.com' });
```

### 3. RawNode fluent style

Use this when you want Laravel-like query builder ergonomics.

```js
const users = await Mongo.table('users')
  .where('active', true)
  .orderBy('created_at', 'desc')
  .limit(25)
  .get();
```

---

## mongosh-Style API

`Mongo.db(name)` returns a shell-style database proxy. Unknown property names are treated as collection names.

```js
const db = Mongo.db('rawnode');

await db.users.insertOne({ name: 'Alice' });
await db.posts.find({ published: true }).toArray();
await db.audit_logs.countDocuments({ type: 'login' });
```

### Dynamic collection access

```js
await db.users.findOne({ email: 'alice@example.com' });
await db.sessions.deleteMany({ expires_at: { $lt: new Date() } });
```

### Special collection names

Use `getCollection()` when the collection name contains a dash, space, dot, or collides with a database method.

```js
await db.getCollection('blog-posts').findOne({ slug: 'hello' });
await db.getCollection('analytics.events').insertOne({ type: 'page_view' });
await db.getCollection('stats').find({}).toArray();
```

Real `Db` methods win over dynamic collection names:

```js
await db.stats();                         // database stats
await db.getCollection('stats').find({}); // collection named "stats"
```

### Switch databases

```js
const db = Mongo.use('app');
await db.users.findOne({});

const admin = db.getSiblingDB('admin');
await admin.runCommand({ ping: 1 });
```

### Database commands

```js
await db.runCommand({ ping: 1 });
await db.command({ dbStats: 1 });
await Mongo.command({ ping: 1 }, { dbName: 'app' });
```

---

## Native Driver Compatibility

RawMongo keeps the native-driver mental model:

```js
import { MongoClient } from '@rawnode/rawmongo';

const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 2,
  maxPoolSize: 20,
});

await client.connect();

const db = client.db('app');
const users = db.collection('users');

await users.insertOne({ name: 'Alice' });

const result = await users
  .find({ active: true })
  .sort({ created_at: -1 })
  .limit(10)
  .toArray();

await client.close();
```

For migration work, this means most application code can keep the same shape:

```diff
- import { MongoClient, ObjectId } from 'mongodb';
+ import { MongoClient, ObjectId } from '@rawnode/rawmongo';
```

RawMongo is not trying to force every developer into the ORM. Use raw collections whenever that is the cleanest approach.

---

## CRUD

### Insert

```js
const db = Mongo.db('app');

const one = await db.users.insertOne({
  name: 'Alice',
  email: 'alice@example.com',
  created_at: new Date(),
});

const many = await db.users.insertMany([
  { name: 'Bob', active: true },
  { name: 'Charlie', active: false },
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
  { user_id: user._id, bio: 'RawNode developer', updated_at: new Date() },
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

## Cursors

RawMongo cursors are async iterable and expose common cursor operations.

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

## Aggregation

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

Database-level aggregation is available through `db.aggregate()` for command-style pipelines such as `$currentOp`.

```js
const currentOps = await Mongo.db('admin')
  .aggregate([{ $currentOp: {} }])
  .toArray();
```

---

## Indexes

### Collection indexes

```js
await db.users.createIndex({ email: 1 }, { unique: true });

await db.users.createIndexes([
  { key: { role: 1, active: 1 }, name: 'role_active_idx' },
  { key: { created_at: -1 }, name: 'created_at_desc_idx' },
]);

const indexes = await db.users.listIndexes();
await db.users.dropIndex('role_active_idx');
```

### Hide and unhide indexes

```js
await db.users.hideIndex('role_active_idx');
await db.users.unhideIndex('role_active_idx');
```

### Atlas Search indexes

Atlas Search helper methods are available when the connected deployment supports the related server commands.

```js
await db.products.createSearchIndex({
  name: 'products_search',
  definition: {
    mappings: {
      dynamic: true,
    },
  },
});

const searchIndexes = await db.products.listSearchIndexes();
await db.products.updateSearchIndex('products_search', { mappings: { dynamic: true } });
await db.products.dropSearchIndex('products_search');
```

---

## Bulk Writes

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

### Legacy bulk builder

```js
const bulk = db.users.initializeOrderedBulkOp();

bulk.insert({ name: 'A' });

bulk
  .find({ email: 'b@example.com' })
  .upsert()
  .updateOne({ $set: { name: 'B' } });

bulk
  .find({ inactive: true })
  .remove();

await bulk.execute();
```

---

## Production Options

RawMongo separates MongoDB command fields from driver/protocol execution options. This matters for production parity because `session`, `readPreference`, and bulk document sequences should not be blindly embedded into command documents.

Common options include:

```js
await db.users.updateMany(
  { active: false },
  { $set: { archived: true } },
  {
    session,
    writeConcern: { w: 'majority' },
    comment: 'archive inactive users',
    collation: { locale: 'en', strength: 2 },
    hint: { active: 1 },
  }
);
```

Read operations can carry read-side options:

```js
const count = await db.users.countDocuments(
  { active: true },
  {
    session,
    readConcern: { level: 'majority' },
    readPreference: 'primaryPreferred',
    maxTimeMS: 1000,
    comment: 'count active users',
  }
);
```

Write operations can carry write-side options:

```js
await db.users.insertMany(
  [{ name: 'Alice' }, { name: 'Bob' }],
  {
    session,
    ordered: false,
    writeConcern: { w: 'majority' },
    bypassDocumentValidation: true,
    comment: 'seed users',
  }
);
```

---

## Sessions and Transactions

### Manual session

```js
const session = Mongo.startSession();

try {
  await db.users.insertOne({ name: 'Session User' }, { session });
  await db.audit_logs.insertOne({ action: 'user_created' }, { session });
} finally {
  await session.endSession();
}
```

### `withSession`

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

### Transaction helper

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

---

## Change Streams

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

---

## GridFS

RawMongo includes `GridFSBucket` for large-file storage using MongoDB GridFS-style collections.

### Upload

```js
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Mongo } from '@rawnode/rawmongo';

const bucket = Mongo.gridfs({ bucketName: 'uploads' });

const upload = bucket.openUploadStream('avatar.png', {
  metadata: {
    user_id: Mongo.objectId(),
    contentType: 'image/png',
  },
});

await pipeline(createReadStream('./avatar.png'), upload);
console.log('uploaded file id:', upload.id);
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

## Models and ORM

RawMongo models provide a lightweight ORM layer for applications that want structured models, validation, fluent queries, accessors/mutators, relationships, and collection-level escape hatches.

```js
import { Model, Mongo } from '@rawnode/rawmongo';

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

await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });

const user = await User.create({
  name: 'Alice',
  email: 'alice@example.com',
});

const activeUsers = await User
  .where('active', true)
  .orderBy('created_at', 'desc')
  .get();
```

### Model basics

```js
const user = new User({ name: 'Alice', email: 'alice@example.com' });
await user.save();

user.set('role', 'admin');
await user.save();

await user.delete();
```

### Raw collection escape hatch

```js
const collection = User.native();
await collection.createIndex({ email: 1 }, { unique: true });
```

### JSON serialization

```js
return user.toJSON();
return user.toObject();
```

### Relationships

```js
class Post extends Model {
  static get collectionName() {
    return 'posts';
  }
}

const user = await User.find(id);
const posts = await user.hasMany(Post, 'user_id').latest('created_at').get();
```

Supported relationship patterns include:

- `hasMany`
- `hasOne`
- `belongsTo`
- `belongsToMany`
- `belongsToManyInverse`
- `hasManyThrough`
- `morphMany`
- `morphTo`

---

## Query Builder

RawMongo’s `QueryBuilder` provides Laravel-like fluent methods over MongoDB collections.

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

### Cache-aware queries

When a RawNode cache instance is wired to models, the query builder can cache expensive reads.

```js
const users = await User
  .where('active', true)
  .orderBy('created_at', 'desc')
  .cache(60)
  .get();
```

---

## Schema and Migrations

RawMongo supports migration-style schema helpers for collection creation and indexing.

```js
import { Schema } from '@rawnode/rawmongo';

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

Example TTL index:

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

In RawNode applications, the service provider exposes schema and migrator helpers through the container:

```js
const schema = app.resolve('mongo.schema');
const migrator = app.resolve('mongo.migrator');
```

---

## RawNode Framework Integration

When used inside RawNode, `RawMongoServiceProvider` configures the client, database, static facades, models, cache wiring, schema, migrator, admin helper, GridFS, BSON types, and application helpers.

Example service usage:

```js
export class UserController {
  async index(req, res) {
    const db = Mongo.db();

    const users = await db.users
      .find({ active: true })
      .sort({ created_at: -1 })
      .limit(25)
      .toArray();

    return res.json({ users });
  }
}
```

Container helpers typically include:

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

The provider can connect eagerly at boot or lazily when `mongo.ready()` / `mongo.connect()` is called, depending on configuration.

---

## Health Checks and Admin Commands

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

## Migration from MongoDB Native Node.js Driver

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
import { MongoClient, ObjectId } from '@rawnode/rawmongo';

const client = new MongoClient(process.env.MONGO_URI);
await client.connect();

const db = client.db('app');
const users = db.collection('users');

await users.insertOne({ name: 'Alice' });
```

### Optional RawMongo facade

```js
import { Mongo } from '@rawnode/rawmongo';

await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });

await Mongo.db('app').users.insertOne({ name: 'Alice' });
```

Migration strategy:

1. Replace imports.
2. Keep `MongoClient → db() → collection()` code unchanged where possible.
3. Move scripts and admin tasks to `Mongo.db('app').collectionName` shell style.
4. Adopt `Model` and `Mongo.table()` gradually for application-level developer joy.

---

## Security and Production Guidance

### Use environment variables

```bash
MONGO_URI=mongodb://user:password@localhost:27017/app?authSource=admin
MONGO_DB=app
MONGO_MIN_POOL_SIZE=2
MONGO_MAX_POOL_SIZE=20
```

Never hard-code production credentials in source files.

### Use bounded pool sizes

Tune pools for your process count and workload:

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

### Close gracefully

```js
process.once('SIGTERM', async () => {
  await Mongo.close();
  process.exit(0);
});
```

### Avoid unbounded reads

Prefer limits, projections, batch sizes, and streaming iteration:

```js
for await (const user of db.users.find({}, { projection: { email: 1 } }).batchSize(1000)) {
  // process user
}
```

### Treat feature-specific methods as server-dependent

Transactions, change streams, Atlas Search, and admin commands depend on server topology, permissions, and deployment capabilities.

---

## API Reference

### `Mongo` facade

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

### `Db`

```txt
db.collection(name, options)
db.createCollection(name, options)
db.dropCollection(name)
db.renameCollection(from, to, options)
db.collections(options)
db.dropDatabase()
db.stats(options)
db.command(command, options)
db.runCommand(command, options)
db.admin()
db.getMongo()
db.getName()
db.getCollection(name)
db.getSiblingDB(name)
db.createView(name, source, pipeline, options)
db.getCollectionInfos(filter, options)
db.getCollectionNames()
db.listCommands()
db.getProfilingStatus()
db.setProfilingLevel(level, options)
db.watch(pipeline, options)
db.aggregate(pipeline, options)
```

### `Collection`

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
collection.findByEmail(email, options)
collection.findByUsername(username, options)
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

### `QueryBuilder`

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
builder.join(table, localField, operator, foreignField)
builder.leftJoin(table, localField, operator, foreignField)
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

### `Model`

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

## Compatibility Notes

RawMongo aims for practical migration compatibility with the MongoDB Native Node.js Driver and productive shell-style usage. The compatibility target is application-level parity for common production workloads: connection, databases, collections, commands, CRUD, cursors, aggregation, indexes, sessions, transactions, change streams, GridFS, BSON types, and model/query-builder patterns.

Some behavior depends on MongoDB server version, deployment topology, permissions, and feature availability. Examples include transactions, change streams, profiler commands, replica set status, Atlas Search commands, and advanced server administration.

When exact low-level native-driver behavior matters, use:

```js
const client = Mongo.client();
const db = Mongo.rawDb('app');
const collection = db.collection('users');
```

When developer ergonomics matter, use:

```js
const db = Mongo.db('app');
await db.users.find({ active: true }).toArray();
```

---

## FAQ

### Is RawMongo a replacement for the official MongoDB Node.js driver?

RawMongo is designed as a RawNode-native MongoDB driver and compatibility layer. It preserves the familiar `MongoClient → Db → Collection → Cursor` workflow while adding shell-like and framework-friendly APIs.

### Is `Mongo.db('app').users` safe?

Yes. The shell proxy checks real `Db` methods first and only treats unknown properties as collection names. Use `db.getCollection('name')` for collection names that collide with actual database methods.

### How do I access a collection named `stats`?

```js
await db.getCollection('stats').find({}).toArray();
```

`db.stats()` calls the database stats method.

### Does RawMongo support transactions?

Yes, through `Mongo.startSession()`, `Mongo.withSession()`, and `Mongo.transaction()`, assuming the MongoDB deployment supports transactions.

### Does RawMongo support change streams?

Yes. Use collection, database, or cluster-level `watch()` depending on the scope you need.

### Does RawMongo force me to use models?

No. Models are optional. You can use native-style collections, shell-style collections, query builder, models, or all of them together.

### How do I close connections during shutdown?

```js
await Mongo.close();
```

In RawNode, the service provider can also manage teardown.

---

## License

Use the license selected by the RawNode/RawMongo package.

---

## Maintainers

RawMongo is maintained as part of the RawNode ecosystem.
