---
title: RawMongo Model
description: A lightweight, MongoDB-native, Laravel-inspired model layer for RawNode applications.
section: rawmongo-model
docPath: rawmongo/model
category: RawMongo Model
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
canonical: /docs/1.x/rawmongo/model
---


**RawMongo Model is the application-facing ORM layer for RawMongo.**

It gives RawNode applications a clean way to represent MongoDB documents as expressive JavaScript classes, while keeping the full power of RawMongo collections, cursors, queries, commands, indexes, change streams, and native driver-style escape hatches immediately available.

```js picker
import { Model, Mongo } from '#rawmongo';

class User extends Model {
  static get collectionName() {
    return 'users';
  }

  static get schema() {
    return {
      name: { type: String, required: true },
      email: { type: String, required: true, match: /^[^@]+@[^@]+$/ },
      role: { type: String, default: 'user', enum: ['user', 'admin', 'editor'] },
      active: { type: Boolean, default: true },
      created_at: { type: Date, default: () => new Date() },
    };
  }

  static hidden = ['password'];
  static appends = ['display_name'];

  getDisplayNameAttribute() {
    return `${this.get('name')} <${this.get('email')}>`;
  }

  setEmailAttribute(value) {
    this._doc.email = String(value).trim().toLowerCase();
  }
}

await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });

const user = await User.create({
  name: 'Alice',
  email: 'Alice@Example.com',
});

const activeUsers = await User
  .where('active', true)
  .orderBy('created_at', 'desc')
  .limit(25)
  .get();
```

RawMongo Model exists for one purpose:

> Give developers a joyful model layer without hiding MongoDB or weakening the native driver mental model.

---

### Definition

**RawMongo Model** is a lightweight document model class built on top of RawMongo `Collection` and `QueryBuilder`.

A model represents one MongoDB document and provides:

```txt picker
RawMongo Model
├── model classes        → User, Post, Order, Session, Invoice
├── document instances   → new User({...})
├── validation           → schema rules and defaults before save()
├── query builder        → User.where(...).get()
├── hydration            → raw documents → model instances
├── accessors/mutators   → getXAttribute() / setXAttribute()
├── serialization        → toJSON(), toObject(), hidden, appends
├── relationships        → hasMany, belongsTo, morphTo, etc.
└── native escape hatch   → User.native(), User.insertOne(), User.aggregate(), etc.
```

It is not a SQL-style ORM forced onto MongoDB. It is a MongoDB-native document model with RawNode/Laravel-like ergonomics.

---

### Why it exists

RawMongo already gives you three powerful access modes:

```js picker
// mongosh-style
const db = Mongo.db('app');
await db.users.find({ active: true }).toArray();

// native-driver-style
const users = Mongo.rawDb('app').collection('users');
await users.findOne({ email });

// RawNode fluent style
await Mongo.table('users').where('active', true).get();
```

`Model` adds the application structure on top:

```js picker
const user = await User.find(userId);

user.set('last_login_at', new Date());
await user.save();

return user.toJSON();
```

That makes domain code easier to read, test, serialize, validate, and evolve.

---

### The strongest selling points

#### 1. Model classes without losing MongoDB

RawMongo Model gives you clean application classes:

```js picker
class Post extends Model {
  static get collectionName() {
    return 'posts';
  }
}
```

But you can still drop to the raw collection instantly:

```js picker
await Post.native().createIndex({ slug: 1 }, { unique: true });
await Post.aggregate([{ $match: { published: true } }]).toArray();
```

The model layer is expressive, but it is not a cage.

---

#### 2. Laravel-like querying with MongoDB-native execution

```js picker
const users = await User
  .where('active', true)
  .whereIn('role', ['admin', 'editor'])
  .orderBy('created_at', 'desc')
  .limit(50)
  .get();
```

When a query starts from a model, the `QueryBuilder` hydrates results into model instances:

```js picker
for (const user of users) {
  console.log(user instanceof User); // true
}
```

You get fluent application code while the underlying execution remains a RawMongo collection query.

---

#### 3. Validation and defaults at the model boundary

Models can define schema rules that are applied before `save()`:

```js picker
class Product extends Model {
  static get collectionName() {
    return 'products';
  }

  static get schema() {
    return {
      name: { type: String, required: true },
      price: { type: Number, min: 0 },
      status: { type: String, enum: ['draft', 'active', 'archived'], default: 'draft' },
      created_at: { type: Date, default: () => new Date() },
    };
  }
}

const product = await Product.create({
  name: 'RawNode Hoodie',
  price: 49,
});
```

If a required field is missing, a type is wrong, an enum is invalid, or a value fails a min/max/match rule, validation fails before the write is sent.

---

#### 4. Accessors and mutators for clean domain logic

Use Laravel-style accessor and mutator conventions:

```js picker
class User extends Model {
  getDisplayNameAttribute() {
    return `${this.get('name')} <${this.get('email')}>`;
  }

  setEmailAttribute(value) {
    this._doc.email = String(value).trim().toLowerCase();
  }
}

const user = new User({ name: 'Alice' });
user.set('email', 'Alice@Example.com');

console.log(user.get('email'));        // alice@example.com
console.log(user.get('display_name')); // Alice <alice@example.com>
```

`Model` caches accessor/mutator metadata per subclass, so repeated attribute access avoids repeated method-name discovery.

---

#### 5. API-safe serialization

Models can hide sensitive fields and append computed fields:

```js picker
class User extends Model {
  static hidden = ['password', 'remember_token'];
  static appends = ['display_name'];

  getDisplayNameAttribute() {
    return `${this.get('name')} <${this.get('email')}>`;
  }
}

return user.toJSON();
```

Output:

```js picker
{
  _id: '...',
  name: 'Alice',
  email: 'alice@example.com',
  display_name: 'Alice <alice@example.com>'
}
```

This keeps controllers clean and prevents accidental exposure of internal fields.

---

#### 6. Relationship helpers that fit documents

RawMongo Model supports common relationship patterns:

```js picker
const user = await User.find(userId);

const posts = await user
  .hasMany(Post, 'user_id')
  .latest('created_at')
  .get();

const profile = await user
  .hasOne(Profile, 'user_id')
  .first();
```

Supported relationship helpers include:

```txt picker
hasMany
hasOne
belongsTo
belongsToMany
belongsToManyInverse
hasManyThrough
morphMany
morphTo
```

These helpers return `QueryBuilder` instances, so you can continue chaining filters, projections, ordering, limits, pagination, caching, and chunking.

---

#### 7. Polymorphic relations with an explicit registry

Polymorphic relations can resolve target model classes through the shared registry:

```js picker
Model.register(User);
Model.register(Post);

class Activity extends Model {
  static get collectionName() {
    return 'activities';
  }
}

const activity = await Activity.find(activityId);
const subject = await activity.morphTo('subject');
```

A document like this:

```js picker
{
  subject_id: ObjectId('...'),
  subject_type: 'Post'
}
```

can resolve to the registered `Post` model. When a model is not registered, RawMongo can fall back to a dynamic model using a simple collection-name inference.

For production systems, register polymorphic models explicitly so custom `collectionName` overrides are always respected.

---

#### 8. Native driver compatibility at the model level

RawMongo Model exposes native collection operations directly:

```js picker
await User.insertOne({ name: 'Alice' });
await User.insertMany([{ name: 'A' }, { name: 'B' }]);
await User.updateMany({ active: false }, { $set: { archived: true } });
await User.deleteMany({ archived: true });
await User.aggregate([{ $match: { active: true } }]).toArray();
```

This is useful for teams migrating from the MongoDB Native Node.js Driver: you can gradually introduce models without rewriting every operation into ORM-style code.

---

#### 9. Indexes, search indexes, diagnostics, and management from the model

Model classes can manage their underlying collections:

```js picker
await User.createIndex({ email: 1 }, { unique: true });
await User.listIndexes();
await User.stats();
await User.dataSize();
await User.validate();
```

For Atlas Search-capable deployments:

```js picker
await Product.createSearchIndex({
  name: 'products_search',
  definition: {
    mappings: {
      dynamic: true,
    },
  },
});
```

That makes operational code easier to read because the model class acts as the collection’s application-level identity.

---

#### 10. Cache-aware models

When the RawMongo service provider wires a RawNode cache instance, `Model.query()` passes that cache engine into the `QueryBuilder`:

```js picker
const users = await User
  .where('active', true)
  .orderBy('created_at', 'desc')
  .cache(60)
  .get();
```

This keeps expensive reads cacheable without moving cache code into controllers.

---

### Quick start

#### 1. Define a model

```js picker
// app/Models/User.js
import { Model } from '#rawmongo';

export class User extends Model {
  static get collectionName() {
    return 'users';
  }

  static get schema() {
    return {
      name: { type: String, required: true },
      email: { type: String, required: true },
      password: { type: String, required: true },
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

---

#### 2. Create and save documents

```js picker
const user = await User.create({
  name: 'Alice',
  email: 'alice@example.com',
  password: hashedPassword,
});
```

Or manually:

```js picker
const user = new User({
  name: 'Alice',
  email: 'alice@example.com',
  password: hashedPassword,
});

await user.save();
```

---

#### 3. Query hydrated models

```js picker
const user = await User.find(userId);

const users = await User
  .where('active', true)
  .whereIn('role', ['admin', 'editor'])
  .orderBy('created_at', 'desc')
  .get();
```

---

#### 4. Update an instance

```js picker
const user = await User.find(userId);

user.set('last_login_at', new Date());
user.set('active', true);

await user.save();
```

---

#### 5. Delete an instance

```js picker
const user = await User.find(userId);

if (user) {
  await user.delete();
}
```

---

#### 6. Serialize for APIs

```js picker
return res.json({
  user: user.toJSON(),
});
```

---

### Model access patterns

#### Hydrated ORM reads

Use these when you want model instances:

```js picker
await User.find(id);
await User.findById(id);
await User.findBy('email', 'alice@example.com');
await User.findByEmail('alice@example.com');
await User.where('active', true).get();
await User.query().first();
```

#### Raw driver reads

Use these when you want raw collection behavior:

```js picker
const cursor = User.find({ active: true });
const raw = await User.findOne({ email: 'alice@example.com' });
const docs = await User.aggregate([{ $match: { active: true } }]).toArray();
```

#### Native collection escape hatch

Use this when you need direct collection control:

```js picker
const collection = User.native();

await collection.createIndex({ email: 1 }, { unique: true });
await collection.watch([], { fullDocument: 'updateLookup' });
```

---

### Production example: model in a controller

```js picker
import { User } from '#models/User.js';

export class UserController {
  async index(req, res) {
    const page = Number(req.query.page || 1);

    const users = await User
      .where('active', true)
      .orderBy('created_at', 'desc')
      .paginate(25, page);

    return res.json(users);
  }

  async store(req, res) {
    const user = await User.create({
      name: req.body.name,
      email: req.body.email,
      password: req.body.password_hash,
    });

    return res.status(201).json({
      user: user.toJSON(),
    });
  }

  async show(req, res) {
    const user = await User.find(req.params.id);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.json({ user: user.toJSON() });
  }
}
```

---

### Production example: model in a job

```js picker
await User
  .where('active', true)
  .whereNotNull('email_verified_at')
  .chunk(500, async (users) => {
    for (const user of users) {
      await sendDigest(user);
    }
  });
```

Chunking keeps memory usage bounded when processing large collections.

---

### Production example: relationships

```js picker
class User extends Model {
  static get collectionName() {
    return 'users';
  }
}

class Post extends Model {
  static get collectionName() {
    return 'posts';
  }
}

const user = await User.find(userId);

const posts = await user
  .hasMany(Post, 'user_id')
  .where('published', true)
  .latest('created_at')
  .get();
```

Because relationship helpers return builders, they remain composable.

---

### Production positioning

RawMongo Model is designed for:

- RawNode MVC applications.
- API controllers that need clean serialization.
- Admin dashboards and back-office tools.
- Jobs, queues, and scheduled tasks.
- Domain-specific data objects.
- Teams migrating from raw MongoDB driver code to a structured framework style.
- Applications that need both ORM-style productivity and native MongoDB escape hatches.

It is especially useful when your team wants application code to look like this:

```js picker
const user = await User.find(id);
await user.hasMany(Post).where('published', true).get();
return user.toJSON();
```

without giving up this:

```js picker
await User.native().aggregate(pipeline).toArray();
await User.native().watch();
await User.native().bulkWrite(operations, options);
```

---

### Current implementation boundaries

The current model layer is intentionally lightweight and transparent.

- `save()` validates and writes the current document state. It does not currently implement dirty-field tracking.
- `static get defaults()` exists as a model hook, but current automatic default application is performed through `schema` field rules.
- Relationship helpers return query builders. For single-record relationships such as `hasOne()` and `belongsTo()`, call `.first()`.
- `User.find(id)` returns a hydrated model, while `User.find(filter)` returns a raw cursor.
- `User.findOne(filter)` is a raw collection pass-through. Use `User.where(...).first()`, `User.findById()`, or `User.findBy(...)` when you want hydrated models.

These boundaries keep RawMongo Model fast, predictable, and migration-friendly.

---

### The RawMongo Model promise

```txt picker
Use Model when you want application structure.
Use QueryBuilder when you want fluent queries.
Use Collection when you want native MongoDB control.
Use Mongo when you want shell-style or driver-style access.
```

RawMongo Model does not replace MongoDB. It makes MongoDB feel framework-native inside RawNode.