---
title: Main Features
description: Complete production reference for the RawMongo Model ORM layer.
canonical: /docs/1.x/rawmongo/model/features
---


This page documents the production-facing feature set of `src/rawmongo/orm/model.js`.

RawMongo Model is the lightweight ORM/document model layer for RawMongo. It wraps MongoDB documents in JavaScript classes, adds validation and serialization, integrates with the RawMongo QueryBuilder, supports relationship helpers, and exposes raw collection operations when an application needs native MongoDB behavior.

---

### Feature summary

```txt picker
RawMongo Model
├── Global wiring
│   ├── Model.setClient(client)
│   ├── Model.setCache(cache)
│   ├── Model.register(ModelClass)
│   ├── Model.registerAs(name, ModelClass)
│   └── Model.resolve(name)
│
├── Model definition
│   ├── static collectionName
│   ├── static schema
│   ├── static hidden
│   ├── static appends
│   └── accessors / mutators
│
├── Query builder integration
│   ├── query()
│   ├── where(...)
│   ├── select(...)
│   ├── orderBy(...)
│   └── first()
│
├── Instance lifecycle
│   ├── new Model(data)
│   ├── validate()
│   ├── save(options)
│   ├── delete(options)
│   ├── get(key)
│   ├── set(key, value)
│   ├── fill(attributes)
│   ├── toJSON()
│   └── toObject()
│
├── Hydrated static helpers
│   ├── create(attributes, options)
│   ├── find(id)
│   ├── findById(id)
│   ├── findBy(field, value)
│   ├── findAllBy(field, value)
│   ├── findByEmail(email)
│   ├── findByUsername(username)
│   ├── random(size)
│   ├── latest(limit)
│   ├── oldest(limit)
│   └── chunk(size, callback)
│
├── Relationships
│   ├── hasMany(...)
│   ├── hasOne(...)
│   ├── belongsTo(...)
│   ├── belongsToMany(...)
│   ├── belongsToManyInverse(...)
│   ├── hasManyThrough(...)
│   ├── morphMany(...)
│   └── morphTo(...)
│
├── Native collection pass-throughs
│   ├── native()
│   ├── insertOne(...)
│   ├── insertMany(...)
│   ├── find(filter)
│   ├── findOne(...)
│   ├── aggregate(...)
│   ├── updateOne(...)
│   ├── updateMany(...)
│   ├── replaceOne(...)
│   ├── deleteOne(...)
│   ├── deleteMany(...)
│   ├── bulkWrite(...)
│   ├── watch(...)
│   └── distinct(...)
│
├── Indexes and search indexes
│   ├── createIndex(...)
│   ├── createIndexes(...)
│   ├── dropIndex(...)
│   ├── dropIndexes(...)
│   ├── getIndexes()
│   ├── listIndexes()
│   ├── reIndex()
│   ├── hideIndex(...)
│   ├── unhideIndex(...)
│   ├── createSearchIndex(...)
│   ├── createSearchIndexes(...)
│   ├── updateSearchIndex(...)
│   ├── dropSearchIndex(...)
│   └── listSearchIndexes(...)
│
├── Diagnostics and management
│   ├── stats(...)
│   ├── dataSize()
│   ├── storageSize()
│   ├── totalIndexSize()
│   ├── totalSize()
│   ├── isCapped()
│   ├── latencyStats(...)
│   ├── validate(...)
│   ├── renameCollection(...)
│   ├── drop()
│   ├── mapReduce(...)
│   └── explain(...)
│
└── Sharding helpers
    ├── getShardDistribution()
    ├── getShardVersion()
    ├── analyzeShardKey(key)
    └── configureQueryAnalyzer(options)
```

---

### 1. Entry points

#### `Model`

Define application models by extending `Model`:

```js picker
import { Model } from '#rawmongo';

export class User extends Model {
  static get collectionName() {
    return 'users';
  }
}
```

The default collection name is the lowercase class name with `s` appended:

```txt picker
User    → users
Post    → posts
Invoice → invoices
```

For production applications, explicitly define `collectionName` so collection naming is stable and intentional.

---

#### `Model.setClient(client)`

`Model.setClient()` wires a RawMongo client into the global model layer:

```js picker
import { MongoClient, Model } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URI);
await client.connect();

Model.setClient(client);
```

In a RawNode application, the RawMongo service provider normally wires this automatically.

When the client changes, the model layer increments an internal client epoch so cached collection handles are invalidated safely.

---

#### `Model.setCache(cache)`

`Model.setCache()` wires a RawNode cache engine into model-created query builders:

```js picker
Model.setCache(app.resolve('cache'));

const users = await User
  .where('active', true)
  .cache(60)
  .get();
```

`Model.query()` passes the cache engine into `QueryBuilder` so query-level caching remains close to the data layer.

---

#### `User.native()`

Use `native()` to access the raw RawMongo collection behind the model:

```js picker
const collection = User.native();

await collection.createIndex({ email: 1 }, { unique: true });
await collection.find({ active: true }).toArray();
```

This is the recommended escape hatch when a feature should remain collection-native.

---

### 2. Defining a production model

A production model usually defines:

- `collectionName`
- `schema`
- `hidden`
- `appends`
- accessors
- mutators
- domain methods

```js picker
import { Model } from '#rawmongo';

export class User extends Model {
  static get collectionName() {
    return 'users';
  }

  static get schema() {
    return {
      name: { type: String, required: true },
      email: { type: String, required: true, match: /^[^@]+@[^@]+$/ },
      password: { type: String, required: true },
      role: { type: String, default: 'user', enum: ['user', 'admin', 'editor'] },
      active: { type: Boolean, default: true },
      created_at: { type: Date, default: () => new Date() },
      updated_at: { type: Date, default: () => new Date() },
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

  isAdmin() {
    return this.get('role') === 'admin';
  }
}
```

---

### 3. Schema validation

`save()` calls `validate()` before writing the document.

```js picker
class Product extends Model {
  static get collectionName() {
    return 'products';
  }

  static get schema() {
    return {
      name: { type: String, required: true },
      price: { type: Number, min: 0 },
      sku: { type: String, match: /^[A-Z0-9-]+$/ },
      status: { type: String, enum: ['draft', 'active', 'archived'], default: 'draft' },
      tags: Array,
      owner_id: ObjectId,
    };
  }
}
```

#### Supported validation concepts

```txt picker
required     → field must be present and non-empty
type         → String, Number, Boolean, Date, Array, ObjectId
default      → value or function applied when field is undefined
enum         → value must be one of the allowed values
min / max    → numeric boundaries
match        → string regular expression validation
```

#### Shorthand type rules

```js picker
static get schema() {
  return {
    name: String,
    age: Number,
    active: Boolean,
    tags: Array,
  };
}
```

#### Default values

Defaults are applied only when the field is strictly `undefined`:

```js picker
static get schema() {
  return {
    role: { type: String, default: 'user' },
    created_at: { type: Date, default: () => new Date() },
  };
}
```

#### Production guidance

Use schema validation for application-level guarantees. Continue using MongoDB collection validators and indexes for database-level enforcement when the guarantee must hold across every client, script, or service.

---

### 4. Creating documents

#### `User.create(attributes, options)`

```js picker
const user = await User.create({
  name: 'Alice',
  email: 'alice@example.com',
  password: hashedPassword,
});
```

`create()` constructs a model instance, calls `save()`, then returns the model.

Options are passed through to the underlying collection operation:

```js picker
const session = Mongo.startSession();

await User.create(
  { name: 'Alice', email: 'alice@example.com' },
  { session, writeConcern: { w: 'majority' } }
);
```

---

### 5. Saving documents

#### Insert path

If the document has no `_id`, `save()` inserts it:

```js picker
const user = new User({
  name: 'Alice',
  email: 'alice@example.com',
});

await user.save();

console.log(user._id);
```

After a successful insert, the model mirrors the inserted id onto both `user._doc._id` and `user._id`.

---

#### Update path

If the document already has `_id`, `save()` updates the document by `_id`:

```js picker
const user = await User.find(userId);

user.set('name', 'Alice Updated');
await user.save();
```

The update path excludes `_id` from `$set` because MongoDB document ids are immutable.

#### Current behavior

`save()` writes the current document state. It does not currently track dirty fields. For partial/atomic updates, use query or collection update methods:

```js picker
await User.updateOne(
  { _id: userId },
  { $set: { last_login_at: new Date() } }
);
```

---

### 6. Deleting documents

```js picker
const user = await User.find(userId);

if (user) {
  await user.delete();
}
```

`delete()` removes the document by `_id`. If the model has no `_id`, it returns without sending a delete command.

---

### 7. Attribute accessors and mutators

#### `get(key)`

```js picker
const value = user.get('email');
```

If a method named `getEmailAttribute()` exists, RawMongo calls it:

```js picker
getEmailAttribute(value) {
  return String(value).toLowerCase();
}
```

#### `set(key, value)`

```js picker
user.set('email', 'Alice@Example.com');
```

If a method named `setEmailAttribute(value)` exists, RawMongo calls it:

```js picker
setEmailAttribute(value) {
  this._doc.email = String(value).trim().toLowerCase();
}
```

#### `fill(attributes)`

```js picker
user.fill({
  name: req.body.name,
  email: req.body.email,
});

await user.save();
```

`fill()` is mutator-aware, so every assigned field runs through `set()`.

---

### 8. Serialization

#### `toJSON()`

```js picker
const payload = user.toJSON();
```

`toJSON()` returns a shallow plain object copy of the model document.

#### `toObject()`

```js picker
const data = user.toObject();
```

`toObject()` is an alias for `toJSON()`.

---

#### Hidden fields

```js picker
class User extends Model {
  static hidden = ['password', 'remember_token'];
}
```

Hidden fields are deleted from serialized output.

---

#### Appended fields

```js picker
class User extends Model {
  static appends = ['display_name'];

  getDisplayNameAttribute() {
    return `${this.get('name')} <${this.get('email')}>`;
  }
}
```

Appended fields are computed with `get(field)` and included in serialized output.

---

### 9. QueryBuilder integration

#### `User.query()`

```js picker
const users = await User.query()
  .where('active', true)
  .orderBy('created_at', 'desc')
  .limit(25)
  .get();
```

`query()` creates a `QueryBuilder` bound to the model’s collection and model class. Because the model class is passed into the builder, result documents are hydrated into model instances.

---

#### Shortcut methods

```js picker
await User.where('active', true).get();
await User.select('name', 'email').get();
await User.orderBy('created_at', 'desc').get();
await User.first();
```

These methods delegate to `User.query()`.

---

#### `User.find(id)`

```js picker
const user = await User.find('662a44d9f130000000000001');
```

When called with a string id or `ObjectId`, `find()` uses the QueryBuilder and returns a hydrated model instance or `null`.

---

#### `User.find(filter)`

```js picker
const cursor = User.find({ active: true });
const rawDocs = await cursor.toArray();
```

When called with an object filter, `find()` behaves like a raw collection find and returns a cursor.

This dual behavior gives you both ORM-style lookup and native-driver-style cursor access.

---

### 10. Hydrated lookup helpers

Use these helpers when you want hydrated model instances from common lookup patterns.

#### `findById(id)`

```js picker
const user = await User.findById(userId);
```

#### `findBy(field, value)`

```js picker
const user = await User.findBy('email', 'alice@example.com');
```

#### `findAllBy(field, value)`

```js picker
const admins = await User.findAllBy('role', 'admin');
```

#### Convenience field lookups

```js picker
const byEmail = await User.findByEmail('alice@example.com');
const byUsername = await User.findByUsername('alice');
```

---

### 11. Raw driver pass-throughs

Model classes expose raw collection operations for migration compatibility and advanced workflows.

#### Inserts

```js picker
await User.insertOne({ name: 'Alice' });
await User.insertMany([{ name: 'A' }, { name: 'B' }]);
```

#### Reads

```js picker
const raw = await User.findOne({ email: 'alice@example.com' });
const count = await User.countDocuments({ active: true });
const estimated = await User.estimatedDocumentCount();
const roles = await User.distinct('role', { active: true });
```

#### Aggregation

```js picker
const report = await User.aggregate([
  { $match: { active: true } },
  { $group: { _id: '$role', count: { $sum: 1 } } },
]).toArray();
```

#### Updates

```js picker
await User.updateOne(
  { email: 'alice@example.com' },
  { $set: { active: true } }
);

await User.updateMany(
  { active: false },
  { $set: { archived: true } }
);

await User.replaceOne(
  { _id: userId },
  replacementDocument
);
```

#### Deletes

```js picker
await User.deleteOne({ _id: userId });
await User.deleteMany({ archived: true });
```

#### Atomic helpers

```js picker
const updatedRaw = await User.findOneAndUpdate(
  { email: 'alice@example.com' },
  { $set: { verified: true } },
  { returnDocument: 'after' }
);

const updatedModel = await User.findOneAndUpdateModel(
  { email: 'alice@example.com' },
  { $set: { verified: true } },
  { returnDocument: 'after' }
);
```

Use the `Model`-suffixed variants when you want hydration from atomic operations.

---

### 12. Important hydration distinction

The model layer intentionally preserves native collection behavior for many static pass-throughs.

```txt picker
Hydrated:
- User.find(id)
- User.findById(id)
- User.findBy(field, value)
- User.findAllBy(field, value)
- User.findByEmail(email)
- User.findByUsername(username)
- User.where(...).get()
- User.query().first()
- User.random(size)
- User.latest(limit)
- User.oldest(limit)
- User.findOneAndUpdateModel(...)
- User.findOneAndDeleteModel(...)

Raw/native:
- User.find(filter)
- User.findOne(filter)
- User.aggregate(pipeline)
- User.insertOne(...)
- User.insertMany(...)
- User.updateOne(...)
- User.updateMany(...)
- User.deleteOne(...)
- User.deleteMany(...)
- User.findOneAndUpdate(...)
- User.findOneAndDelete(...)
```

This split is deliberate: it keeps migration code predictable while still offering model hydration where application code expects it.

---

### 13. Relationships

Relationship helpers are instance methods and return `QueryBuilder` objects unless otherwise noted.

#### `hasMany(RelatedModel, foreignKey, localKey)`

```js picker
const posts = await user
  .hasMany(Post, 'user_id')
  .where('published', true)
  .latest('created_at')
  .get();
```

Defaults:

```txt picker
foreignKey = current model name lowercased + '_id'
localKey   = '_id'
```

For `User`, the default foreign key is `user_id`.

---

#### `hasOne(RelatedModel, foreignKey, localKey)`

```js picker
const profile = await user
  .hasOne(Profile, 'user_id')
  .first();
```

Current behavior: `hasOne()` returns the same builder shape as `hasMany()`. Call `.first()` to retrieve a single related model.

---

#### `belongsTo(RelatedModel, foreignKey, ownerKey)`

```js picker
const post = await Post.find(postId);
const author = await post.belongsTo(User, 'user_id').first();
```

Defaults:

```txt picker
foreignKey = related model name lowercased + '_id'
ownerKey   = '_id'
```

For `User`, the default foreign key is `user_id`.

---

#### `belongsToMany(RelatedModel, foreignKey, relatedKey)`

Use this when the current document stores an array of related ids.

```js picker
const roles = await user.belongsToMany(Role, 'role_ids').get();
```

Example document:

```js picker
{
  _id: ObjectId('...'),
  role_ids: [ObjectId('...'), ObjectId('...')]
}
```

---

#### `belongsToManyInverse(RelatedModel, foreignKey)`

Use this when the related documents store an array containing this model’s id.

```js picker
const groups = await user.belongsToManyInverse(Group, 'user_ids').get();
```

Example related document:

```js picker
{
  _id: ObjectId('...'),
  user_ids: [ObjectId('currentUserId')]
}
```

---

#### `hasManyThrough(RelatedModel, IntermediateModel, firstKey, secondKey)`

`hasManyThrough()` creates an aggregation-style builder using `$lookup`.

```js picker
const comments = await country
  .hasManyThrough(Comment, User, 'country_id', 'user_id')
  .get();
```

Use this for relationship graphs where a target collection is reached through an intermediate collection.

---

#### `morphMany(RelatedModel, name)`

```js picker
const comments = await post
  .morphMany(Comment, 'commentable')
  .latest('created_at')
  .get();
```

This queries fields named:

```txt picker
commentable_id
commentable_type
```

The type is the current model class name.

---

#### `morphTo(name)`

```js picker
const subject = await activity.morphTo('subject');
```

This reads:

```txt picker
subject_id
subject_type
```

Then resolves the model through the shared model registry when possible.

Register polymorphic models explicitly:

```js picker
Model.register(User);
Model.register(Post);
Model.registerAs('Article', Post);
```

If the model is not registered, RawMongo can fall back to a dynamic model using simple collection-name inference.

---

### 14. Polymorphic model registry

#### `Model.register(ModelClass)`

```js picker
Model.register(User);
```

Registers the model by its class name.

#### `Model.registerAs(name, ModelClass)`

```js picker
Model.registerAs('AccountOwner', User);
```

Registers the model under a custom type name.

#### `Model.resolve(name)`

```js picker
const Related = Model.resolve('User');
```

Returns the registered model class or `null`.

Production guidance: always register polymorphic models during application boot when polymorphic documents use custom type names or custom collection names.

---

### 15. Index helpers

Model classes can create and manage indexes on their backing collections.

```js picker
await User.createIndex({ email: 1 }, { unique: true });

await User.createIndexes([
  { key: { role: 1, active: 1 }, name: 'role_active_idx' },
  { key: { created_at: -1 }, name: 'created_at_desc_idx' },
]);

const indexes = await User.listIndexes();
```

#### Available index methods

```txt picker
createIndex(keySpec, options)
createIndexes(indexSpecs, options)
dropIndex(indexName)
dropIndexes(options)
getIndexes()
listIndexes()
reIndex()
hideIndex(indexName)
unhideIndex(indexName)
```

#### Production pattern

Define critical indexes in migrations when they are required for deployment safety. Use model-level index helpers for scripts, maintenance commands, diagnostics, and one-off operational tasks.

---

### 16. Atlas Search index helpers

For deployments that support Atlas Search commands, models expose search index helpers:

```js picker
await Product.createSearchIndex({
  name: 'products_search',
  definition: {
    mappings: {
      dynamic: true,
    },
  },
});

const indexes = await Product.listSearchIndexes();

await Product.updateSearchIndex('products_search', {
  mappings: {
    dynamic: false,
    fields: {
      name: { type: 'string' },
    },
  },
});

await Product.dropSearchIndex('products_search');
```

Available methods:

```txt picker
createSearchIndex(description)
createSearchIndexes(descriptions)
updateSearchIndex(name, definition)
dropSearchIndex(name)
listSearchIndexes(options)
```

---

### 17. Change streams

Models expose collection-level change streams:

```js picker
const stream = User.watch(
  [{ $match: { operationType: { $in: ['insert', 'update', 'delete'] } } }],
  { fullDocument: 'updateLookup' }
);

stream.on('change', (change) => {
  console.log('User changed:', change);
});
```

Async iterator style:

```js picker
for await (const change of User.watch([], { fullDocument: 'updateLookup' })) {
  console.log(change);
}
```

Use model-level `watch()` when the stream is semantically tied to one model’s collection.

---

### 18. Bulk writes

```js picker
await User.bulkWrite(
  [
    {
      insertOne: {
        document: {
          name: 'Alice',
          email: 'alice@example.com',
        },
      },
    },
    {
      updateOne: {
        filter: { email: 'bob@example.com' },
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
    comment: 'user maintenance batch',
  }
);
```

Bulk writes are ideal for administrative jobs, imports, backfills, and maintenance operations.

---

### 19. Diagnostics and statistics

Models can expose collection diagnostics:

```js picker
const stats = await User.stats();
const dataSize = await User.dataSize();
const storageSize = await User.storageSize();
const indexSize = await User.totalIndexSize();
const totalSize = await User.totalSize();
const capped = await User.isCapped();
const latency = await User.latencyStats();
```

Use these helpers in admin dashboards, operational scripts, or health tooling.

---

### 20. Collection management

```js picker
await User.validate();
await User.renameCollection('app_users_archive', false);
await User.drop();
```

#### Safety guidance

- Avoid destructive model-level management methods in request handlers.
- Restrict them to migrations, console commands, deployment tooling, and privileged admin scripts.
- Wrap destructive commands in environment checks.
- Log who ran the command and when.

---

### 21. Sharding helpers

For sharded deployments, models provide helper methods:

```js picker
await User.getShardDistribution();
await User.getShardVersion();
await User.analyzeShardKey({ tenant_id: 1, _id: 1 });
await User.configureQueryAnalyzer({ mode: 'full', samplesPerSecond: 100 });
```

These methods are pass-throughs to collection/admin behavior and should be used with appropriate database privileges.

---

### 22. Legacy and deprecated helpers

RawMongo Model keeps a few legacy helpers for compatibility:

```js picker
await User.count({ active: true });
await User.remove({ archived: true });
await User.findAndModify({ query, update, new: true });
```

Prefer modern methods in new code:

```js picker
await User.countDocuments({ active: true });
await User.deleteMany({ archived: true });
await User.findOneAndUpdate(query, update, { returnDocument: 'after' });
```

---

### 23. Batch processing

#### `chunk(size, callback)`

```js picker
await User.chunk(500, async (users) => {
  for (const user of users) {
    await processUser(user);
  }
});
```

Model-level `chunk()` hydrates each batch into model instances before passing it to the callback.

#### QueryBuilder chunking

For filtered chunking, use the builder:

```js picker
await User
  .where('active', true)
  .chunk(500, async (users) => {
    await processUsers(users);
  });
```

#### Lazy iteration

```js picker
for await (const user of User.where('active', true).lazy()) {
  await processUser(user);
}
```

Use chunking and lazy iteration for exports, backfills, maintenance jobs, and high-volume workflows.

---

### 24. Random, latest, oldest

```js picker
const randomUsers = await User.random(10);
const newestUsers = await User.latest(20);
const oldestUsers = await User.oldest(20);
```

These helpers hydrate results into model instances.

---

### 25. Existence and pluck helpers

```js picker
const exists = await User.exists({ email: 'alice@example.com' });
const emails = await User.pluck('email', { active: true });
```

`pluck()` returns plain values, not models.

---

### 26. Transactions and sessions

Model write methods accept options that are forwarded to the underlying collection.

```js picker
await Mongo.transaction(async (session) => {
  const user = await User.create(
    {
      name: 'Alice',
      email: 'alice@example.com',
    },
    { session }
  );

  await AuditLog.insertOne(
    {
      user_id: user._id,
      action: 'user.created',
      created_at: new Date(),
    },
    { session }
  );
});
```

Use sessions for multi-document consistency requirements.

---

### 27. RawNode service-provider integration

In a RawNode application, the RawMongo service provider wires the model layer automatically:

```txt picker
Mongo.setApplication(app)
Mongo.setClient(manager.client(), { dbName })
Model.setCache(cache) when cache is available
```

The provider also exposes RawMongo primitives through the container:

```txt picker
mongo
mongoClient
db
mongo.admin
mongo.validator
mongo.schema
mongo.migrator
mongo.gridfs
MongoClient
Model
QueryBuilder
Collection
Admin
Validator
Schema
Migrator
Mongo
ObjectId
GridFSBucket
```

That means controllers and services can use either imports or container-resolved dependencies.

---

### 28. Recommended folder convention

```txt picker
app/
└── Models/
    ├── User.js
    ├── Post.js
    ├── Comment.js
    ├── Role.js
    └── Activity.js
```

Example:

```js picker
// app/Models/Post.js
import { Model } from '#rawmongo';

export class Post extends Model {
  static get collectionName() {
    return 'posts';
  }

  static get schema() {
    return {
      user_id: ObjectId,
      title: { type: String, required: true },
      slug: { type: String, required: true },
      published: { type: Boolean, default: false },
      created_at: { type: Date, default: () => new Date() },
    };
  }
}
```

---

### 29. Production recipes

#### User registration

```js picker
const user = await User.create({
  name: input.name,
  email: input.email,
  password: await hash.make(input.password),
});

return user.toJSON();
```

---

#### Paginated admin table

```js picker
const users = await User
  .where('tenant_id', tenantId)
  .where('active', true)
  .orderBy('created_at', 'desc')
  .paginate(50, page);
```

---

#### Safe profile update

```js picker
const user = await User.find(req.user._id);

user.fill({
  name: req.body.name,
  email: req.body.email,
});

await user.save();

return res.json({ user: user.toJSON() });
```

---

#### Audit with transaction

```js picker
await Mongo.transaction(async (session) => {
  const user = await User.find(userId);

  user.set('role', 'admin');
  await user.save({ session });

  await AuditLog.insertOne(
    {
      user_id: user._id,
      action: 'role.promoted',
      created_at: new Date(),
    },
    { session }
  );
});
```

---

#### Relationship-backed feed

```js picker
const user = await User.find(userId);

const posts = await user
  .hasMany(Post, 'user_id')
  .where('published', true)
  .latest('created_at')
  .limit(20)
  .get();
```

---

#### Operational index check

```js picker
const indexes = await User.listIndexes();

if (!indexes.some((index) => index.name === 'email_1')) {
  await User.createIndex({ email: 1 }, { unique: true });
}
```

---

### 30. Performance guidance

- Prefer `User.query()` / `User.where()` when you need hydrated models.
- Prefer `User.native()` / raw collection methods when you need maximum control or raw cursor behavior.
- Use `select()` / `project()` to avoid pulling unnecessary fields.
- Use indexes for every high-traffic filter/sort path.
- Use `chunk()` or `lazy()` for large datasets.
- Use `cache(seconds)` for expensive read paths when data freshness allows it.
- Pass `maxTimeMS`, `hint`, `comment`, and `readConcern` through the QueryBuilder for production visibility and query control.
- Avoid `toArray()` on unbounded production queries.

---

### 31. Security guidance

- Use `hidden` for sensitive fields such as passwords, tokens, internal flags, and security metadata.
- Hash secrets before assigning them to a model.
- Validate user-controlled data before `save()`.
- Use allow-listed request fields with `fill()`; do not blindly mass-assign entire request bodies.
- Use database indexes and unique constraints for critical guarantees such as unique email addresses.
- Keep destructive methods such as `drop()` and `renameCollection()` out of normal request handlers.

Example safe fill pattern:

```js picker
user.fill({
  name: req.body.name,
  email: req.body.email,
});
```

Avoid:

```js picker
user.fill(req.body); // may include fields you did not intend to update
```

---

### 32. Testing strategy

#### Unit test model methods without the database

```js picker
const user = new User({
  name: 'Alice',
  email: 'Alice@Example.com',
  password: 'secret',
});

user.set('email', user.get('email'));

assert.equal(user.get('email'), 'alice@example.com');
```

#### Test validation

```js picker
assert.throws(() => {
  const user = new User({ email: 'alice@example.com' });
  user.validate();
});
```

#### Test serialization

```js picker
const json = user.toJSON();
assert.equal(json.password, undefined);
assert.equal(json.display_name, 'Alice <alice@example.com>');
```

#### Integration test database behavior

```js picker
await User.createIndex({ email: 1 }, { unique: true });
const user = await User.create({ name: 'Alice', email: 'alice@example.com' });
const found = await User.find(user._id);

assert.equal(found.get('email'), 'alice@example.com');
```

---

### 33. API reference

#### Static model methods

```txt picker
setClient(client)
setCache(cache)
register(modelClass, name?)
registerAs(name, modelClass)
resolve(name)
native()
clearCaches(options?)
query()
where(...args)
select(...args)
orderBy(...args)
first()
create(attributes, options?)
find(arg, options?)
findOne(filter, options?)
findById(id, options?)
findBy(field, value, options?)
findAllBy(field, value, options?)
findByEmail(email, options?)
findByUsername(username, options?)
exists(filter?)
pluck(field, filter?)
random(size?)
latest(limit?)
oldest(limit?)
chunk(size, callback)
insertOne(doc, options?)
insertMany(docs, options?)
estimatedDocumentCount(options?)
countDocuments(filter, options?)
aggregate(pipeline, options?)
updateOne(filter, update, options?)
updateMany(filter, update, options?)
replaceOne(filter, replacement, options?)
findOneAndUpdate(filter, update, options?)
findOneAndReplace(filter, replacement, options?)
findOneAndDelete(filter, options?)
findOneAndUpdateModel(filter, update, options?)
findOneAndDeleteModel(filter, options?)
deleteOne(filter, options?)
deleteMany(filter, options?)
bulkWrite(operations, options?)
distinct(key, filter, options?)
watch(pipeline, options?)
```

#### Instance methods

```txt picker
validate()
save(options?)
delete(options?)
get(key)
set(key, value)
fill(attributes)
toJSON()
toObject()
hasMany(RelatedModel, foreignKey?, localKey?)
hasOne(RelatedModel, foreignKey?, localKey?)
belongsTo(RelatedModel, foreignKey?, ownerKey?)
belongsToMany(RelatedModel, foreignKey?, relatedKey?)
belongsToManyInverse(RelatedModel, foreignKey?)
hasManyThrough(RelatedModel, IntermediateModel, firstKey?, secondKey?)
morphMany(RelatedModel, name)
morphTo(name)
```

#### Index and diagnostics methods

```txt picker
createIndex(keySpec, options?)
createIndexes(indexSpecs, options?)
dropIndex(indexName)
dropIndexes(options?)
getIndexes()
listIndexes()
reIndex()
hideIndex(indexName)
unhideIndex(indexName)
createSearchIndex(description)
createSearchIndexes(descriptions)
updateSearchIndex(name, definition)
dropSearchIndex(name)
listSearchIndexes(options?)
stats(options?)
dataSize()
storageSize()
totalIndexSize()
totalSize()
isCapped()
latencyStats(options?)
validate(options?)
renameCollection(newName, dropTarget?)
drop()
mapReduce(map, reduce, options?)
explain(verbosity?)
getShardDistribution()
getShardVersion()
analyzeShardKey(key)
configureQueryAnalyzer(options)
```

---

### 34. Compatibility notes

RawMongo Model deliberately supports both ORM-style and native-style usage.

```js picker
// ORM style: hydrated model
const user = await User.find(id);

// Native style: raw cursor
const cursor = User.find({ active: true });

// Raw collection escape hatch
const collection = User.native();
```

This lets teams migrate gradually:

```txt picker
old native-driver code → raw collection pass-throughs
new application code   → models and query builder
advanced MongoDB code  → User.native() / User.aggregate()
```

---

### 35. Recommended production checklist

Before deploying a model-heavy RawNode application:

- Define explicit `collectionName` for every production model.
- Define `schema` rules for required application invariants.
- Add `hidden` for secrets and sensitive fields.
- Add indexes through migrations or model-level operational scripts.
- Use `User.where(...).get()` when you need model instances.
- Use `User.findOne(...)` only when raw documents are acceptable.
- Use `chunk()` / `lazy()` for large jobs.
- Use sessions/transactions for multi-document consistency.
- Register polymorphic models during boot.
- Keep destructive collection methods behind privileged commands.
- Add `comment()` or operation comments to production-critical queries where supported.

---

### 36. Summary

RawMongo Model gives RawNode applications a clean domain layer while preserving MongoDB’s document-native power.

```txt picker
Model gives structure.
QueryBuilder gives fluent reads and writes.
Collection gives native MongoDB control.
Mongo gives shell-style and driver-style access.
```

Use all four together to build fast, expressive, production-grade MongoDB applications in RawNode.
