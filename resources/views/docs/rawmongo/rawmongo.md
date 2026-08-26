---
title: RawMongo
description: Landing-page overview for RawMongo: strongest selling points, positioning, and usage-first examples.
version: 1.x
category: Database
slug: rawmongo
---

# RawMongo

> Production-grade MongoDB for RawNode: native-driver familiarity, mongosh-style ergonomics, and Laravel-like developer joy in one framework-native database layer.

RawMongo is the RawNode database layer for MongoDB applications. It gives teams a practical migration path from the MongoDB Native Node.js Driver, an expressive shell-like API for scripts and services, and a fluent application API for controllers, models, migrations, and production workloads.

Canonical docs route:

```txt
http://localhost:3000/docs/1.x/rawmongo
```

## What RawMongo Is

RawMongo is a **RawNode-native MongoDB driver, shell facade, and ORM/query-builder layer**.

It is designed around three goals:

1. **Keep MongoDB familiar** for developers coming from the official MongoDB Node.js driver.
2. **Make MongoDB joyful** with `mongosh`-style `db.users.find(...)` syntax inside real applications.
3. **Make MongoDB framework-native** with RawNode service providers, dependency injection, migrations, cache-aware queries, models, sessions, transactions, GridFS, and admin helpers.

In one sentence:

> RawMongo lets you write MongoDB code the way you already know, the way the shell feels, or the way a modern MVC framework should feel.

## The Three Access Modes

RawMongo gives you three clean access styles from the same module.

### 1. mongosh-style shell access

Use this for scripts, seeders, admin commands, controllers, and services where you want maximum readability.

```js
import { Mongo } from '#rawmongo';

const db = Mongo.db('app');

await db.users.insertOne({
  name: 'Alice',
  email: 'alice@example.com',
  active: true,
  created_at: new Date(),
});

const users = await db.users
  .find({ active: true })
  .sort({ created_at: -1 })
  .limit(20)
  .toArray();
```

### 2. Native-driver-style access

Use this when migrating from the MongoDB Native Node.js Driver or when you want explicit `client.db().collection()` code.

```js
import { Mongo } from '#rawmongo';

const client = Mongo.client();
const db = client.db('app');
const users = db.collection('users');

await users.insertOne({ name: 'Alice' });

const user = await users.findOne({
  email: 'alice@example.com',
});
```

Or use the RawMongo facade while keeping the same driver mental model:

```js
const users = Mongo.rawDb('app').collection('users');
await users.findOne({ email: 'alice@example.com' });
```

### 3. RawNode fluent access

Use this when you want Laravel-like query ergonomics inside RawNode apps.

```js
const users = await Mongo.table('users')
  .where('active', true)
  .orderBy('created_at', 'desc')
  .limit(25)
  .get();
```

## Why Teams Choose RawMongo

RawMongo is built for teams that need MongoDB to be fast, readable, production-safe, and easy to adopt.

### Familiar migration path

Existing MongoDB driver users can keep the same workflow:

```txt
MongoClient → Db → Collection → Cursor
```

That means most production code can migrate gradually instead of being rewritten around a completely different database abstraction.

### Shell-like developer joy

The shell proxy makes application code feel like `mongosh`:

```js
const db = Mongo.db('commerce');

await db.orders.insertOne(order);
await db.orders.find({ status: 'paid' }).toArray();
await db.orders.aggregate(pipeline).toArray();
```

Real database methods still win over collection names:

```js
await db.stats(); // database stats method
await db.getCollection('stats').find({}).toArray(); // collection named "stats"
```

### RawNode-native integration

Inside RawNode, RawMongo can be resolved from the application container:

```js
const mongo = app.resolve('mongo');
const db = app.resolve('db');
const client = app.resolve('mongoClient');
const schema = app.resolve('mongo.schema');
const migrator = app.resolve('mongo.migrator');
const bucket = app.resolve('mongo.gridfs');
```

The provider also wires the static `Mongo` facade and `Model` layer so application code can use `Mongo.db()`, `Mongo.collection()`, `Mongo.table()`, and model queries after RawNode boots.

### Production option propagation

RawMongo keeps production options where they belong. Driver/protocol options such as `session` and `readPreference` are passed through execution paths, while command options such as `writeConcern`, `readConcern`, `comment`, `collation`, `hint`, and `bypassDocumentValidation` are applied to the correct command documents.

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

### Sessions and transactions

RawMongo supports manual sessions, scoped sessions, and transaction helpers.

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

### Change streams for real-time systems

RawMongo exposes change streams through collection, database, and cluster-level watchers.

```js
const stream = db.users.watch(
  [{ $match: { operationType: { $in: ['insert', 'update', 'delete'] } } }],
  { fullDocument: 'updateLookup' }
);

stream.on('change', (change) => {
  console.log('User changed:', change);
});
```

Async iteration is also supported:

```js
for await (const change of db.users.watch([], { fullDocument: 'updateLookup' })) {
  console.log(change);
}
```

### GridFS for large files

RawMongo includes GridFS-style storage through `GridFSBucket`.

```js
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';

const bucket = Mongo.gridfs({ bucketName: 'uploads' });

const upload = bucket.openUploadStream('avatar.png', {
  metadata: {
    user_id: Mongo.objectId(),
    contentType: 'image/png',
  },
});

await pipeline(createReadStream('./avatar.png'), upload);
```

### Models when you want structure

RawMongo models are optional. Use them when you want validation, defaults, model methods, relationships, and a cleaner application layer.

```js
import { Model } from '#rawmongo';

export class User extends Model {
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
}

const users = await User
  .where('active', true)
  .orderBy('created_at', 'desc')
  .cache(60)
  .get();
```

### Migrations and schema helpers

RawMongo supports migration-style collection and index setup.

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

## Production Quick Start

```js
import { Mongo } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, {
  dbName: process.env.MONGO_DB || 'app',
  minPoolSize: 2,
  maxPoolSize: 20,
});

const db = Mongo.db();

await db.users.createIndex({ email: 1 }, { unique: true });

const user = await db.users.findOne(
  { email: 'alice@example.com' },
  {
    readConcern: { level: 'majority' },
    maxTimeMS: 1000,
    comment: 'load user by email',
  }
);

await Mongo.close();
```

## Recommended Usage by Situation

| Situation | Recommended API |
|---|---|
| Migrating from MongoDB Native Node.js Driver | `MongoClient`, `Mongo.rawDb()`, `db.collection()` |
| Writing scripts, seeders, admin commands, or readable app services | `Mongo.db('app').users` |
| Writing MVC application code | `Mongo.table()`, `Model`, or `Mongo.db()` |
| Need exact collection names with dashes/dots/collisions | `db.getCollection('collection-name')` |
| Need transactions | `Mongo.startSession()`, `Mongo.withSession()`, `Mongo.transaction()` |
| Need real-time database notifications | `collection.watch()`, `db.watch()`, `Mongo.watch()` |
| Need large-file storage | `Mongo.gridfs()` |
| Need migrations | `Schema`, `Migrator`, `mongo.schema`, `mongo.migrator` |

## Enterprise Positioning

RawMongo is not only a data-access utility. It is a production database layer for RawNode applications.

It gives teams:

- A familiar migration path from existing MongoDB driver code.
- Shell-like readability for operational and application workflows.
- Framework-native dependency injection and lifecycle management.
- Production-aware option propagation for reads, writes, sessions, and transactions.
- Optional ORM structure without forcing models on every workload.
- Built-in schema/migration helpers for predictable deployments.
- Admin and health-check helpers for operational readiness.
- GridFS support for large-file workflows.
- Change streams for real-time systems.
- BSON helpers exposed through the RawMongo facade and RawNode container.

## The RawMongo Promise

RawMongo is designed so developers do not have to choose between control and productivity.

Use the native-driver style when you need exactness.
Use the shell style when you want clarity.
Use the RawNode fluent style when you want framework joy.

All three are first-class.
