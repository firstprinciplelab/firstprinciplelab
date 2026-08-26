---
title: Relationships
description: CHAPTER 4 — Relationships, Polymorphism, and Query/Collection Integration
section: rawmongo-model
docPath: rawmongo/model
category: Relationships
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter covers the part of `Model` that makes it feel ORM-like in day-to-day application code: relation helpers, polymorphic lookups, fluent query chaining from model instances, and the large static proxy surface that forwards straight to the underlying `Collection`. The most important rule is simple: **most relationship methods do not fetch data themselves**. They return a `QueryBuilder` already scoped to the relation, and you choose how to execute it.

### **1. Relationship Mental Model**

`Model` relation helpers are instance methods. They start from the current model instance and return a query already filtered for the related collection.

```text picker
loaded model instance
        │
        ├─ hasMany(...) / belongsTo(...) / belongsToMany(...)
        │        │
        │        └─ returns QueryBuilder
        │                 │
        │                 ├─ get() / first() / find(id)
        │                 ├─ where(...) / orderBy(...) / select(...)
        │                 ├─ paginate() / chunk() / lazy()   [with caveats]
        │                 └─ update() / delete()             [with caveats]
        │
        └─ morphTo(...)
                 │
                 └─ resolves target model class and executes lookup
```

#### **What this means in practice**

* `user.hasMany(Post)` is **not** an array.
* `post.belongsTo(User)` is **not** a loaded user.
* `await comment.morphTo("commentable")` **does** execute a lookup and returns a related model or `null`.

> **Note**
> There is no eager loading API in `model.js`. Relations are query starters, not preloaded graph objects.

---

### **2. Default Key Inference Rules**

When you omit key names, `Model` infers them from **class names**, not from `collectionName`.

| Relation helper                             | Default key formula                          | Example with `User`                  | Example with `BlogPost` |
| ------------------------------------------- | -------------------------------------------- | ------------------------------------ | ----------------------- |
| `hasMany(RelatedModel)`                     | `${this.constructor.name.toLowerCase()}_id`  | `user_id`                            | `blogpost_id`           |
| `hasOne(RelatedModel)`                      | same as `hasMany()`                          | `user_id`                            | `blogpost_id`           |
| `belongsTo(RelatedModel)`                   | `${RelatedModel.name.toLowerCase()}_id`      | `user_id`                            | `blogpost_id`           |
| `belongsToMany(RelatedModel)`               | `${RelatedModel.name.toLowerCase()}_ids`     | `role_ids`                           | `tag_ids`               |
| `belongsToManyInverse(RelatedModel)`        | `${this.constructor.name.toLowerCase()}_ids` | `user_ids`                           | `blogpost_ids`          |
| `hasManyThrough(..., ..., firstKey?)`       | `${this.constructor.name.toLowerCase()}_id`  | `user_id`                            | `blogpost_id`           |
| `hasManyThrough(..., ..., ..., secondKey?)` | `${IntermediateModel.name.toLowerCase()}_id` | `membership_id`                      | `comment_id`            |
| `morphMany(RelatedModel, name)`             | `${name}_id` and `${name}_type`              | `commentable_id`, `commentable_type` | same                    |
| `morphTo(name)`                             | `${name}_id` and `${name}_type`              | `commentable_id`, `commentable_type` | same                    |

> **Warning**
> `collectionName` does **not** change default foreign-key inference. A model with `collectionName = "app_users"` still defaults to `user_id`, not `app_user_id`.

> **Warning**
> Class-name lowering is very simple. `BlogPost` becomes `blogpost_id`, not `blog_post_id`.

---

### **3. Relationship API Reference**

| Member                                                                   | Kind           | Purpose                           | Returns                  | Executes query immediately? |
| ------------------------------------------------------------------------ | -------------- | --------------------------------- | ------------------------ | --------------------------- |
| `hasMany(RelatedModel, foreignKey?, localKey?)`                          | instance       | child relation                    | `QueryBuilder`           | No                          |
| `hasOne(RelatedModel, foreignKey?, localKey?)`                           | instance       | single-child relation starter     | `QueryBuilder`           | No                          |
| `belongsTo(RelatedModel, foreignKey?, ownerKey?)`                        | instance       | parent relation                   | `QueryBuilder`           | No                          |
| `belongsToMany(RelatedModel, foreignKey?, relatedKey?)`                  | instance       | direct array-of-ids relation      | `QueryBuilder`           | No                          |
| `belongsToManyInverse(RelatedModel, foreignKey?)`                        | instance       | inverse array-membership relation | `QueryBuilder`           | No                          |
| `hasManyThrough(RelatedModel, IntermediateModel, firstKey?, secondKey?)` | instance       | through relation via aggregation  | `QueryBuilder`           | No                          |
| `morphMany(RelatedModel, name)`                                          | instance       | polymorphic child relation        | `QueryBuilder`           | No                          |
| `morphTo(name)`                                                          | instance async | polymorphic parent resolution     | `Promise<Model \| null>` | Yes                         |

---

### **4. One-to-Many and One-to-One**

#### **4.1 `hasMany(RelatedModel, foreignKey = null, localKey = "_id")`**

##### **What it does**

Creates a related query filtered by:

```js picker
{ [foreignKey]: this._doc[localKey] }
```

If `foreignKey` is omitted, it defaults to the current model class name lowercased plus `_id`.

##### **Signature**

```js picker
instance.hasMany(RelatedModel, foreignKey = null, localKey = "_id")
```

| Aspect              | Details                                                                   |
| ------------------- | ------------------------------------------------------------------------- |
| Parameters          | `RelatedModel`, optional `foreignKey`, optional `localKey`                |
| Returns             | `QueryBuilder` bound to `RelatedModel`                                    |
| Side effects        | none                                                                      |
| State changes       | none                                                                      |
| Hydration           | yes, when the builder is executed with `get()`, `first()`, `find()`, etc. |
| Runtime environment | requires the related model to have a resolvable collection/client         |

```js picker
class User extends Model {}
class Post extends Model {}

const user = await User.findById(userId);
const posts = await user.hasMany(Post).orderBy("_id", "desc").get();
```

##### **Important behavior**

* No null/missing guard is applied.
* Whatever value is currently in `this._doc[localKey]` is used as-is.
* Further query refinement happens on the returned builder.

```js picker
const published = await user
  .hasMany(Post, "author_id")
  .where("status", "published")
  .get();
```

---

#### **4.2 `hasOne(RelatedModel, foreignKey = null, localKey = "_id")`**

##### **What it does**

Delegates directly to `hasMany(...)`.

##### **What that means**

`hasOne()` does **not** automatically limit to one document. It returns the same `QueryBuilder` shape as `hasMany()`.

```js picker
const profile = await user.hasOne(Profile).first();
```

> **Warning**
> Treat `hasOne()` as a naming convenience only. Use `.first()`, `.firstOrFail()`, or `.limit(1)` yourself.

---

### **5. Parent and Many-to-Many Relations**

#### **5.1 `belongsTo(RelatedModel, foreignKey = null, ownerKey = "_id")`**

##### **What it does**

Builds a parent query using the local foreign key value.

If `foreignKey` is omitted, it defaults to `RelatedModel.name.toLowerCase() + "_id"`.

##### **Signature**

```js picker
instance.belongsTo(RelatedModel, foreignKey = null, ownerKey = "_id")
```

##### **Runtime behavior**

```js picker
const idToFind = this._doc[foreignKey];
const builder = RelatedModel.query();

if (!idToFind) return builder.where("_id", null);
return builder.where(ownerKey, idToFind);
```

##### **Why this matters**

* Missing or falsy foreign keys do **not** return `null`.
* They return a builder seeded with `{ _id: null }`.
* When `ownerKey === "_id"` and the value is a 24-character string, `QueryBuilder.where()` auto-casts it to `ObjectId`.

```js picker
class Post extends Model {}
class User extends Model {}

const post = await Post.findById(postId);
const author = await post.belongsTo(User).first();
```

> **Note**
> Auto-casting only happens when the compared field is literally `_id`. If you use a custom `ownerKey`, the value is not cast by the builder’s `_id` shortcut.

---

#### **5.2 `belongsToMany(RelatedModel, foreignKey = null, relatedKey = "_id")`**

##### **What it does**

Assumes the current document stores an array of related identifiers and translates that into a `whereIn()` query.

##### **Signature**

```js picker
instance.belongsToMany(RelatedModel, foreignKey = null, relatedKey = "_id")
```

##### **Runtime behavior**

* default `foreignKey` = `RelatedModel.name.toLowerCase() + "_ids"`
* local ids = `this._doc[foreignKey] || []`
* query = `RelatedModel.query().whereIn(relatedKey, ids)`

```js picker
class User extends Model {}
class Role extends Model {}

const user = await User.findById(userId);
const roles = await user.belongsToMany(Role).get();
```

##### **Important behavior**

* Missing arrays become `[]`.
* When `relatedKey === "_id"`, 24-character string ids are auto-cast inside `whereIn()`.

```js picker
const adminNames = await user
  .belongsToMany(Role, "role_ids")
  .pluck("name");
```

---

#### **5.3 `belongsToManyInverse(RelatedModel, foreignKey = null)`**

##### **What it does**

Queries the related collection for documents whose array field contains the current model id.

##### **Signature**

```js picker
instance.belongsToManyInverse(RelatedModel, foreignKey = null)
```

##### **Default key**

`this.constructor.name.toLowerCase() + "_ids"`

##### **Runtime behavior**

```js picker
return RelatedModel.query().where(foreignKey, this._doc._id);
```

This relies on standard MongoDB array-equality semantics: querying an array field by a scalar matches documents where the array contains that scalar.

```js picker
class User extends Model {}
class Team extends Model {}

const user = await User.findById(userId);
const teams = await user.belongsToManyInverse(Team, "member_ids").get();
```

> **Warning**
> No `_id` casting happens here unless your current model instance already stores `_doc._id` in the exact type used in the related array field.

---

### **6. Through Relations**

#### **6.1 `hasManyThrough(RelatedModel, IntermediateModel, firstKey = null, secondKey = null)`**

This is the most implementation-specific relation helper in the file.

##### **What it assumes**

It assumes this shape:

```text picker
current model (_id)
   │
   └─ IntermediateModel[firstKey] = current._id
            │
            └─ RelatedModel[secondKey] = IntermediateModel._id
```

##### **Default keys**

* `firstKey` defaults to `this.constructor.name.toLowerCase() + "_id"`
* `secondKey` defaults to `IntermediateModel.name.toLowerCase() + "_id"`

##### **Pipeline it builds**

The method creates a `RelatedModel.query()` builder, switches it into aggregation mode, and appends:

```js picker
[
  {
    $lookup: {
      from: IntermediateModel.collectionName,
      localField: secondKey,
      foreignField: "_id",
      as: "__intermediate_doc",
    },
  },
  { $match: { [`__intermediate_doc.${firstKey}`]: this._doc._id } },
  { $project: { __intermediate_doc: 0 } }
]
```

##### **Example shape**

```text picker
User._id  <- Membership.user_id
Session.membership_id -> Membership._id
```

```js picker
class User extends Model {}
class Membership extends Model {}
class Session extends Model {}

const user = await User.findById(userId);
const sessions = await user.hasManyThrough(Session, Membership).get();
```

#### **6.2 Why this relation needs extra care**

`hasManyThrough()` returns a normal `QueryBuilder`, but it is an **aggregation-backed** builder. That matters because only some builder methods honor the aggregation pipeline.

##### **Safe read-style methods on a through relation**

| Method family                                                  | Pipeline honored? | Hydrates models? |
| -------------------------------------------------------------- | ----------------- | ---------------- |
| `get()`                                                        | Yes               | Yes              |
| `first()`                                                      | Yes               | Yes              |
| `find(id)`                                                     | Yes               | Yes              |
| `exists()` / `doesntExist()`                                   | Yes               | Yes              |
| `value()` / `pluck()`                                          | Yes               | Yes              |
| `orderBy()` / `limit()` / `skip()` / `select()` before `get()` | Yes               | Yes              |

##### **Methods that ignore the through pipeline**

| Method family                                           | Behavior on aggregation builders                    |
| ------------------------------------------------------- | --------------------------------------------------- |
| `count()`                                               | counts only `this._filter`, not the pipeline        |
| `paginate()`                                            | uses `collection.find(...)`, not aggregation        |
| `chunk()`                                               | uses `collection.find(...)`, not aggregation        |
| `lazy()`                                                | uses `collection.find(...)`, not aggregation        |
| `update()` / `delete()` / `increment()` / `decrement()` | write against `this._filter`, not the pipeline      |
| `findOneAndUpdate()` / `findOneAndDelete()`             | operate on collection/filter only, not the pipeline |

> **Warning**
> Treat `hasManyThrough()` as a **read-oriented aggregation relation**. Do not use builder write methods, `count()`, `paginate()`, `chunk()`, or `lazy()` on it if you expect through-join semantics.

> **Warning**
> The `$lookup` uses `IntermediateModel.collectionName` only. It does not support cross-database relation resolution.

---

### **7. Polymorphic Relations**

#### **7.1 `morphMany(RelatedModel, name)`**

##### **What it does**

Builds a related query filtered by both the id and type fields:

```js picker
return RelatedModel
  .query()
  .where(`${name}_id`, this._doc._id)
  .where(`${name}_type`, this.constructor.name);
```

##### **Example**

```js picker
class Post extends Model {}
class Comment extends Model {}

const post = await Post.findById(postId);
const comments = await post.morphMany(Comment, "commentable").get();
```

This expects comment documents shaped like:

```js picker
{
  commentable_id: post._id,
  commentable_type: "Post"
}
```

> **Warning**
> `morphMany()` uses `this.constructor.name` as the type string. It does **not** consult `Model.registerAs(...)`. If your stored type uses an alias, this helper will not automatically match it.

---

#### **7.2 `morphTo(name)`**

##### **What it does**

Resolves a polymorphic parent from `${name}_id` and `${name}_type`.

##### **Signature**

```js picker
await instance.morphTo(name)
```

##### **Resolution flow**

```text picker
read `${name}_id` and `${name}_type`
        │
        ├─ if either is falsy -> return null
        │
        ├─ Model.resolve(type)
        │      └─ if found -> use registered model class
        │
        └─ else create/reuse dynamic fallback model
               collectionName = type.toLowerCase() + "s"
               _dbName copied from current model class if present
               cached in Model._dynamicMorphModels
```

The final lookup is:

```js picker
return Related.query().find(id);
```

That means a 24-character string id is auto-cast by `QueryBuilder.find()`.

##### **Example**

```js picker
Model.register(Post);
Model.register(Video);

const comment = await Comment.findById(commentId);
const parent = await comment.morphTo("commentable");
```

#### **7.3 Why explicit registration is better**

If the target model was never registered and never instantiated before the first `morphTo()` call, the helper falls back to a generated class.

That fallback class:

* only overrides `collectionName`
* reuses the current DB context when `_dbName` is defined
* does **not** have your custom schema, accessors, relation methods, or app-specific static helpers
* is a generic internal subclass, not your real app model class

> **Tip**
> Call `Model.register(YourModel)` or `Model.registerAs(alias, YourModel)` during application boot for predictable polymorphic resolution.

> **Warning**
> The fallback collection rule is the same simple rule used elsewhere: `type.toLowerCase() + "s"`. A stored type of `BlogPost` maps to `blogposts`, not `blog_posts`.

---

### **8. QueryBuilder Integration from Model Relations**

Every non-polymorphic relation helper returns a `QueryBuilder` created through `RelatedModel.query()`. That means relation queries inherit three important things automatically:

1. the related model’s resolved collection
2. the related model class for hydration
3. the related model’s cache engine, if one is configured

#### **8.1 Common builder methods you can chain on relations**

| Category            | Examples                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------- |
| filtering           | `where`, `orWhere`, `whereIn`, `whereNotIn`, `whereNull`, `whereNotNull`, `whereBetween` |
| projection          | `select`, `addSelect`, `project`                                                         |
| ordering/windowing  | `orderBy`, `latest`, `oldest`, `skip`, `offset`, `take`, `limit`                         |
| reads               | `get`, `first`, `firstOrFail`, `find`, `value`, `pluck`, `exists`, `doesntExist`         |
| batching/streaming  | `paginate`, `chunk`, `lazy`, `chunkById`                                                 |
| writes              | `update`, `delete`, `increment`, `decrement`, `findOneAndUpdate`, `findOneAndDelete`     |
| cache / diagnostics | `cache`, `dump`, `dd`, `explain`                                                         |

#### **8.2 Hydration behavior on relation builders**

Because `Model.query()` passes the related model class into `QueryBuilder`, read results are usually hydrated.

| Builder call                                          | Return shape                  |
| ----------------------------------------------------- | ----------------------------- |
| `await user.hasMany(Post).get()`                      | `Post[]`                      |
| `await post.belongsTo(User).first()`                  | `User \| null`                |
| `await user.belongsToMany(Role).find(roleId)`         | `Role \| null`                |
| `await user.hasMany(Post).paginate()`                 | `{ data: Post[], meta: ... }` |
| `for await (const post of user.hasMany(Post).lazy())` | `Post` instances              |

#### **8.3 Important differences from static model helpers**

There are two easy-to-miss differences:

##### **`builder.latest()` is not `Model.latest()`**

* `Model.latest(limit)` sorts by `_id` through the collection helper.
* `QueryBuilder.latest(column = "createdAt")` sorts by `createdAt` unless you specify a column.

```js picker
await User.latest(5);                    // static helper, _id order
await user.hasMany(Post).latest().get(); // builder helper, createdAt order
await user.hasMany(Post).latest("_id").get();
```

##### **`builder.find(id)` stays inside the relation scope**

This is often useful:

```js picker
const post = await user.hasMany(Post).find(postId);
```

That query keeps the relation filter and adds `_id = postId`.

#### **8.4 Query cache support**

Relation builders can use `.cache(seconds)` because `RelatedModel.query()` injects the current cache engine.

```js picker
const posts = await user
  .hasMany(Post)
  .where("status", "published")
  .cache(60)
  .get();
```

> **Note**
> The builder expects a cache engine with a `getOrFetch(key, fn, ttl)` method. `Model` only stores and forwards the cache object; it does not validate the interface.

#### **8.5 Builder diagnostics caveat**

> **Warning**
> `QueryBuilder.explain()` currently calls `this.build()`, but `builder.js` does not define a `build()` method. In the current implementation, builder-level `explain()` is broken.

For explain-style work, use the lower-level collection-facing path instead:

```js picker
const explain = await User.explain("queryPlanner").find({ role: "admin" });
```

---

### **9. Static Collection Proxy Surface**

Beyond relations and hydrated helpers, `Model` exposes a large static proxy surface over the underlying `Collection`. These methods do **not** use instance validation, do **not** mutate model instance state, and usually do **not** hydrate results unless the method name explicitly says so.

#### **9.1 Proxy groups**

| Group                      | Methods                                                                                                                                                                       | Typical return behavior                                          |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| raw CRUD                   | `insertOne`, `insertMany`, `find`, `findOne`, `updateOne`, `updateMany`, `replaceOne`, `deleteOne`, `deleteMany`, `findOneAndUpdate`, `findOneAndReplace`, `findOneAndDelete` | raw cursor, raw document, or raw normalized write result         |
| hydrated convenience reads | `findById`, `findBy`, `findAllBy`, `findByEmail`, `findByUsername`, `random`, `latest`, `oldest`, `chunk`, `findOneAndUpdateModel`, `findOneAndDeleteModel`                   | hydrated model instances or arrays                               |
| indexes                    | `createIndex`, `createIndexes`, `dropIndex`, `dropIndexes`, `getIndexes`, `listIndexes`, `reIndex`, `hideIndex`, `unhideIndex`                                                | collection/db command results or raw index arrays                |
| distinct / stream / bulk   | `distinct`, `watch`, `bulkWrite`                                                                                                                                              | array values, raw `ChangeStream`, normalized bulk result         |
| stats / diagnostics        | `stats`, `dataSize`, `storageSize`, `totalIndexSize`, `totalSize`, `isCapped`, `latencyStats`, `explain`                                                                      | raw stats objects, numeric helpers, arrays, or explain wrapper   |
| management                 | `validate`, `renameCollection`, `drop`, `mapReduce`                                                                                                                           | raw command results                                              |
| sharding                   | `getShardDistribution`, `getShardVersion`, `analyzeShardKey`, `configureQueryAnalyzer`                                                                                        | raw admin results or shard info                                  |
| legacy                     | `count`, `remove`, `findAndModify`                                                                                                                                            | legacy-style raw results                                         |
| Atlas Search               | `createSearchIndex`, `createSearchIndexes`, `dropSearchIndex`, `updateSearchIndex`, `listSearchIndexes`                                                                       | string, string array, raw command result, or raw index documents |

#### **9.2 Notable return shapes**

| Method                                                              | Returns                                     | Notes                                                |   |                                |
| ------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------- | - | ------------------------------ |
| `watch(...)`                                                        | `ChangeStream`                              | raw change stream, not model-aware                   |   |                                |
| `distinct(...)`                                                     | `any[]`                                     | returns `res.values                                  |   | []` from the collection helper |
| `bulkWrite(...)`                                                    | normalized counts object                    | assembled by the collection layer                    |   |                                |
| `dataSize()` / `storageSize()` / `totalIndexSize()` / `totalSize()` | numbers                                     | derived from `stats()`                               |   |                                |
| `latencyStats()`                                                    | array                                       | built via `$collStats` aggregation                   |   |                                |
| `createSearchIndex(description)`                                    | `string`                                    | created Atlas Search index name                      |   |                                |
| `createSearchIndexes(descriptions)`                                 | `string[]`                                  | created Atlas Search index names                     |   |                                |
| `listSearchIndexes(options)`                                        | `any[]`                                     | array of raw search index docs                       |   |                                |
| `getShardDistribution()`                                            | shard map or `"Collection is not sharded."` | collection helper behavior                           |   |                                |
| `validate(options)`                                                 | raw validate command result                 | this is collection validation, not schema validation |   |                                |

> **Warning**
> `Model.validate(options)` as a **static** method is unrelated to instance `validate()`.
>
> * instance `validate()` = ORM schema validation via `Validator`
> * static `Model.validate(options)` = MongoDB collection `validate` command

#### **9.3 When to use the proxy surface**

Use the static proxy methods when you want model-class scoping by collection name but do **not** want the instance layer.

```js picker
await User.createIndex({ email: 1 }, { unique: true });

const stats = await User.stats();

const stream = User.watch();
```

Use `native()` when you want the same collection handle directly:

```js picker
const collection = User.native();
const indexes = await collection.listIndexes();
```

---

### **10. Recipes**

#### **10.1 Get a user’s posts**

```js picker
class User extends Model {}
class Post extends Model {}

const user = await User.findById(userId);

const posts = await user
  .hasMany(Post)
  .where("status", "published")
  .orderBy("_id", "desc")
  .get();
```

#### **10.2 Resolve a post’s author**

```js picker
class Post extends Model {}
class User extends Model {}

const post = await Post.findById(postId);
const author = await post.belongsTo(User).first();
```

#### **10.3 Load roles from an id array on the current model**

```js picker
class User extends Model {}
class Role extends Model {}

const user = await User.findById(userId);
const roles = await user.belongsToMany(Role, "role_ids").get();
```

#### **10.4 Inverse array-membership query**

```js picker
class User extends Model {}
class Team extends Model {}

const user = await User.findById(userId);

// Team docs contain member_ids: [userId1, userId2, ...]
const teams = await user.belongsToManyInverse(Team, "member_ids").get();
```

#### **10.5 Safe `hasOne()` usage**

```js picker
class User extends Model {}
class Profile extends Model {}

const user = await User.findById(userId);
const profile = await user.hasOne(Profile, "user_id").first();
```

#### **10.6 Polymorphic parent resolution with explicit registration**

```js picker
Model.register(Post);
Model.register(Video);

class Comment extends Model {}

const comment = await Comment.findById(commentId);
const parent = await comment.morphTo("commentable");
```

#### **10.7 Through relation read**

```js picker
class User extends Model {}
class Membership extends Model {}
class Session extends Model {}

const user = await User.findById(userId);
const sessions = await user.hasManyThrough(Session, Membership).get();
```

#### **10.8 Relation-scoped lookup by id**

```js picker
class User extends Model {}
class Post extends Model {}

const user = await User.findById(userId);
const post = await user.hasMany(Post).find(postId);

// Returns the post only if it belongs to this user.
```

---

### **11. High-Value Pitfalls**

| Symptom                                                        | Likely cause                                           | How to confirm                                        | Fix                                                                 |
| -------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------- | ------------------------------------------------------------------- |
| `hasOne()` gives a builder instead of a model                  | it delegates to `hasMany()`                            | inspect the returned value                            | call `.first()` or `.firstOrFail()`                                 |
| polymorphic lookup returns a generic model                     | target class was not registered/resolved               | `parent.constructor.name` is not your app model class | register target models at boot                                      |
| relation key default is wrong                                  | key inference uses lowercased class names only         | compare expected key to actual generated one          | pass key names explicitly                                           |
| `morphMany()` does not match stored polymorphic type           | stored type uses alias, helper uses `constructor.name` | inspect `${name}_type` in stored docs                 | keep stored type aligned with class name or avoid helper assumption |
| `hasManyThrough().count()` is wrong                            | aggregation pipeline is ignored by `count()`           | compare with `get().length` on small data             | treat through relation as read-only aggregation builder             |
| `hasManyThrough().update()` affects the wrong set of documents | write methods ignore aggregation pipeline              | inspect builder internals and filter                  | do not use write methods on through builders                        |
| relation `.latest()` sorts by the wrong field                  | builder default is `createdAt`, not `_id`              | inspect generated sort                                | pass `.latest("_id")` explicitly                                    |
| builder `.explain()` throws                                    | `QueryBuilder.explain()` calls missing `build()`       | run it once                                           | use collection/model explain helpers instead                        |

---

### **12. Summary**

`Model` relations are lightweight query starters, not a full relation-loading framework. The design is consistent:

* most relation helpers return a `QueryBuilder`
* `morphTo()` is the only relation helper that performs a lookup immediately
* default keys are based on lowercased class names
* hydration happens when relation builders execute read paths
* aggregation-backed relations like `hasManyThrough()` need special care
* the static proxy surface is intentionally thin and usually preserves raw collection behavior

The next chapter should go deeper into the static proxy APIs themselves: raw CRUD, index management, change streams, stats, Atlas Search helpers, sharding helpers, and the exact return behavior of each group.


