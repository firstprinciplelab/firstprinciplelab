---
title: Relationship Integration
description: CHAPTER 13 — Relationship Integration: How `Model` Builds and Uses `QueryBuilder`
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/relationship
category: Relationship Integration
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---
*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Exists**

`QueryBuilder` is not only something developers call directly. In RawMongo, it is also the execution surface behind several `Model` relationship helpers. That matters because those helpers do **not** all behave the same way:

* most of them return a **lazy `QueryBuilder`**
* one of them, `morphTo()`, performs an **immediate lookup**
* one of them, `hasManyThrough()`, bypasses the builder’s public relation-style helpers and writes directly to builder internals

This chapter documents exactly how relationship helpers compose `QueryBuilder`, what defaults they infer, what they return, and which behaviors are easy to misunderstand in production code.

---

### **2. Relationship Overview**

#### **2.1 Return-type matrix**

| Relationship helper                                                                  | Returns                  | Builder-backed? | Executes immediately? | Default key inference                                                                                                |
| ------------------------------------------------------------------------------------ | ------------------------ | --------------: | --------------------: | -------------------------------------------------------------------------------------------------------------------- |
| `hasMany(RelatedModel, foreignKey = null, localKey = "_id")`                         | `QueryBuilder`           |             Yes |                    No | `foreignKey = this.constructor.name.toLowerCase() + "_id"`                                                           |
| `hasOne(RelatedModel, foreignKey = null, localKey = "_id")`                          | `QueryBuilder`           |             Yes |                    No | same as `hasMany()`                                                                                                  |
| `belongsTo(RelatedModel, foreignKey = null, ownerKey = "_id")`                       | `QueryBuilder`           |             Yes |                    No | `foreignKey = RelatedModel.name.toLowerCase() + "_id"`                                                               |
| `belongsToMany(RelatedModel, foreignKey = null, relatedKey = "_id")`                 | `QueryBuilder`           |             Yes |                    No | `foreignKey = RelatedModel.name.toLowerCase() + "_ids"`                                                              |
| `belongsToManyInverse(RelatedModel, foreignKey = null)`                              | `QueryBuilder`           |             Yes |                    No | `foreignKey = this.constructor.name.toLowerCase() + "_ids"`                                                          |
| `hasManyThrough(RelatedModel, IntermediateModel, firstKey = null, secondKey = null)` | `QueryBuilder`           |             Yes |                    No | `firstKey = this.constructor.name.toLowerCase() + "_id"`, `secondKey = IntermediateModel.name.toLowerCase() + "_id"` |
| `morphMany(RelatedModel, name)`                                                      | `QueryBuilder`           |             Yes |                    No | uses `${name}_id` and `${name}_type`                                                                                 |
| `morphTo(name)`                                                                      | `Promise<Model \| null>` |      Indirectly |                   Yes | uses `${name}_id` and `${name}_type`                                                                                 |

#### **2.2 The key integration truth**

Every relationship helper that returns a builder starts from `RelatedModel.query()`. That means the returned builder is not a plain `Collection.table()` builder. It is a **model-backed builder** with:

* a resolved related-model collection
* the related model class for hydration
* the related model cache engine, if one exists

So relationship queries inherit the same `QueryBuilder` advantages and caveats as any other `Model.query()` call.

> **Note**
> A relationship helper returning a `QueryBuilder` does **not** fetch anything by itself. Nothing is executed until you call a terminal helper like `get()`, `first()`, `paginate()`, `count()`, `exists()`, or an atomic/write helper.

---

### **3. Lazy vs Immediate Relationship Behavior**

#### **3.1 Lazy relationship builders**

These methods are lazy and chainable:

* `hasMany()`
* `hasOne()`
* `belongsTo()`
* `belongsToMany()`
* `belongsToManyInverse()`
* `hasManyThrough()`
* `morphMany()`

That means you can do this:

```js picker
const posts = await user
  .hasMany(Post)
  .where('published', true)
  .latest()
  .take(10)
  .get();
```

The relation method only seeds the builder. Everything after that is normal `QueryBuilder` chaining.

#### **3.2 Immediate relationship lookup**

`morphTo(name)` is different. It is `async` and ends with:

```js picker
return Related.query().find(id);
```

So `morphTo()` does **not** return a builder you can keep chaining. It resolves and returns the related model instance, or `null`.

```js picker
const owner = await comment.morphTo('commentable');
```

> **Warning**
> You cannot do `comment.morphTo('commentable').where(...)`. `morphTo()` is already a lookup operation, not a builder factory.

---

### **4. Relationship-by-Relationship Reference**

### **4.1 `hasMany(RelatedModel, foreignKey = null, localKey = "_id")`**

#### **What it does**

`hasMany()` returns:

```js picker
RelatedModel.query().where(foreignKey, this._doc[localKey])
```

If `foreignKey` is omitted, it is inferred from the current model class name:

```js picker
this.constructor.name.toLowerCase() + "_id"
```

#### **What it returns**

A **model-backed `QueryBuilder`** for the related model.

#### **Practical example**

```js picker
const posts = await user
  .hasMany(Post)
  .latest()
  .get();
```

If `user` is a `User`, the default foreign key is `user_id`.

#### **Important behavior**

`hasMany()` does not guard against a missing local value. It uses `this._doc[localKey]` as-is.

> **Note**
> If `this._doc[localKey]` is `undefined`, the builder still gets seeded with that value. There is no special empty-relation short-circuit in `hasMany()`.

---

### **4.2 `hasOne(RelatedModel, foreignKey = null, localKey = "_id")`**

#### **What it does**

`hasOne()` simply calls `hasMany()` and returns its result.

That means it does **not** automatically limit the relation to one row.

#### **Practical example**

```js picker
const profile = await user
  .hasOne(Profile)
  .first();
```

#### **Important behavior**

Because `hasOne()` returns a normal builder, you still need to choose the terminal helper yourself.

> **Warning**
> `hasOne()` does not call `first()` internally. If you want one model or `null`, call `first()` or `firstOrFail()` explicitly.

---

### **4.3 `belongsTo(RelatedModel, foreignKey = null, ownerKey = "_id")`**

#### **What it does**

`belongsTo()`:

1. infers `foreignKey` from the related model name when omitted
2. reads `idToFind = this._doc[foreignKey]`
3. creates `const builder = RelatedModel.query()`
4. if `idToFind` is falsy, returns `builder.where("_id", null)`
5. otherwise returns `builder.where(ownerKey, idToFind)`

#### **Practical example**

```js picker
const author = await post
  .belongsTo(User)
  .first();
```

If `RelatedModel` is `User`, the default foreign key is `user_id`.

#### **Important caveats**

##### **Falsy foreign keys short-circuit to `_id: null`**

The missing-key path is hardcoded as:

```js picker
builder.where("_id", null)
```

not:

```js picker
builder.where(ownerKey, null)
```

So even when `ownerKey` is custom, the “missing relation” case still uses `_id`.

##### **It still returns a builder**

Even when the foreign key is missing, the method returns a builder, not `null`. The emptiness only appears when you execute it.

```js picker
const author = await post.belongsTo(User).first(); // null when no FK
```

> **Note**
> This design keeps the relation chainable, but it also means the “no related key” case is represented as a deliberately empty builder, not as an immediate `null`.

---

### **4.4 `belongsToMany(RelatedModel, foreignKey = null, relatedKey = "_id")`**

#### **What it does**

`belongsToMany()` infers the array field name as:

```js picker
RelatedModel.name.toLowerCase() + "_ids"
```

then reads:

```js picker
const ids = this._doc[foreignKey] || EMPTY_ARRAY;
```

and returns:

```js picker
RelatedModel.query().whereIn(relatedKey, ids)
```

#### **Practical example**

```js picker
const roles = await user
  .belongsToMany(Role)
  .pluck('name');
```

If `RelatedModel` is `Role`, the default foreign key is `role_ids`.

#### **Important behavior**

When `relatedKey === "_id"`, the builder’s normal `whereIn()` `_id` casting rules apply. That means 24-character strings can be converted into `ObjectId` values by the builder.

> **Note**
> Missing relation arrays become `[]`, so the returned builder represents an empty relation through `whereIn(..., [])`, not through a special null-return path.

---

### **4.5 `belongsToManyInverse(RelatedModel, foreignKey = null)`**

#### **What it does**

This is the inverse array-membership relation.

It infers the related field as:

```js picker
this.constructor.name.toLowerCase() + "_ids"
```

then returns:

```js picker
RelatedModel.query().where(foreignKey, this._doc._id)
```

#### **Practical example**

```js picker
const users = await role
  .belongsToManyInverse(User)
  .get();
```

If the current model is `Role`, the default foreign key becomes `role_ids`.

#### **Important behavior**

This relation relies on MongoDB’s normal scalar-against-array matching behavior. It does **not** use `whereIn()`.

> **Note**
> This is a nice example of a relationship helper leaning directly on the builder’s ordinary equality semantics instead of inventing separate array-relation logic.

---

### **4.6 `hasManyThrough(RelatedModel, IntermediateModel, firstKey = null, secondKey = null)`**

#### **What it does**

This is the most implementation-heavy relationship helper in the file.

It starts with:

```js picker
const builder = RelatedModel.query();
```

Then it mutates builder internals directly:

```js picker
builder._isAggregation = true;
builder._pipeline.push(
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
);
```

#### **Default keys**

* `firstKey = this.constructor.name.toLowerCase() + "_id"`
* `secondKey = IntermediateModel.name.toLowerCase() + "_id"`

#### **Practical example**

```js picker
const permissions = await user
  .hasManyThrough(Permission, Role)
  .where('active', true)
  .get();
```

#### **Why this relation is special**

##### **It uses builder internals directly**

This helper does not compose through public builder methods like `join()`. It writes to:

* `builder._isAggregation`
* `builder._pipeline`

That is an internal integration point between `Model` and `QueryBuilder`, not a public extension pattern for application code.

##### **Extra `where()` calls happen before the relation pipeline**

This is the biggest operational caveat.

`QueryBuilder.get()` builds aggregation pipelines as:

```js picker
[{ $match: this._filter }, ...this._pipeline]
```

So if you do this:

```js picker
user.hasManyThrough(Permission, Role).where('active', true).get();
```

the `where('active', true)` condition becomes the **prepended** `$match`, which runs before the relation’s `$lookup`.

That is correct for fields on the related model documents themselves.

But it means conditions that rely on `__intermediate_doc` are **not** safe to add with normal builder `where()` calls after the relation is created, because `__intermediate_doc` does not exist until after the `$lookup`.

> **Warning**
> For `hasManyThrough()`, chain `where()` only for fields that exist on the related model documents before the `$lookup`. When you need extra post-lookup filtering, drop to a raw aggregation path instead of depending on builder internals.

---

### **4.7 `morphMany(RelatedModel, name)`**

#### **What it does**

`morphMany()` returns:

```js picker
RelatedModel.query()
  .where(`${name}_id`, this._doc._id)
  .where(`${name}_type`, this.constructor.name)
```

#### **Practical example**

```js picker
const comments = await post
  .morphMany(Comment, 'commentable')
  .latest()
  .get();
```

That seeds the builder with:

* `commentable_id = post._id`
* `commentable_type = "Post"` when the class is `Post`

#### **Important behavior**

The type discriminator is:

```js picker
this.constructor.name
```

not a registry alias.

> **Warning**
> `morphMany()` does not consult `Model.registerAs(...)` aliases when generating the type value. It uses the runtime class name string.

That matters if your stored polymorphic type values do not match your model class names exactly.

---

### **4.8 `morphTo(name)`**

#### **What it does**

`morphTo()` reads:

* `id = this._doc[`${name}_id`]`
* `type = this._doc[`${name}_type`]`

If either value is missing, it returns `null`.

Otherwise it tries to resolve a related model in two stages:

##### **Stage 1 — explicit registry lookup**

```js picker
let Related = Model.resolve(type);
```

##### **Stage 2 — dynamic fallback model**

If no registered model is found, it creates or reuses a dynamic model class whose collection name is:

```js picker
type.toLowerCase() + "s"
```

That dynamic class is cached in `Model._dynamicMorphModels` by:

```js picker
`${dbName ?? ""}\u0000${collectionName}`
```

If the current model has a `_dbName`, that db context is copied onto the dynamic model.

Finally, `morphTo()` returns:

```js picker
Related.query().find(id)
```

#### **Practical example**

```js picker
const owner = await comment.morphTo('commentable');
```

#### **Important behavior**

##### **It returns a hydrated related model or `null`**

Because it ends with `Related.query().find(id)`, the result follows the normal model-backed builder lookup path.

##### **Registry quality matters**

`Model.resolve(type)` only succeeds when the type string has been registered.

Models are auto-registered opportunistically in the `Model` constructor, and there are also explicit helpers:

* `Model.register(ModelClass)`
* `Model.registerAs(name, ModelClass)`

If no registry entry exists, `morphTo()` falls back to a generated dynamic model that only knows the inferred collection name.

> **Warning**
> When polymorphic targets use custom `collectionName` values, explicit registration is safer than relying on fallback dynamic models.

##### **Fallback dynamic models are collection-oriented, not feature-complete replicas**

The dynamic fallback model preserves collection resolution, but it does not automatically inherit your app’s custom model class methods, schema overrides, hidden fields, appends, or other class-specific behavior.

> **Tip**
> For predictable polymorphic resolution, register models up front:
>
> ```js picker
> Model.register(User);
> Model.register(Post);
> ```

---

### **5. Important Internal Machinery**

#### **5.1 Public API**

The relationship helpers themselves live on `Model` instances, not on `QueryBuilder`:

* `hasMany`
* `hasOne`
* `belongsTo`
* `belongsToMany`
* `belongsToManyInverse`
* `hasManyThrough`
* `morphMany`
* `morphTo`

But most of them are builder factories because they all start from `RelatedModel.query()`.

#### **5.2 Important integration machinery**

| Mechanism                                                            | Why it matters                                                                                |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `RelatedModel.query()`                                               | relation builders are model-backed, hydrated, and cache-capable                               |
| `Model.resolve(type)`                                                | first resolution path for `morphTo()`                                                         |
| `Model._registry`                                                    | stores explicit and auto-registered morph types                                               |
| `Model._dynamicMorphModels`                                          | caches fallback morph target classes                                                          |
| direct `_isAggregation` / `_pipeline` mutation in `hasManyThrough()` | proves that some model relations depend on builder internals, not just public builder methods |

#### **5.3 Not part of the stable external API**

Application code should **not** copy the `hasManyThrough()` pattern of mutating:

* `builder._isAggregation`
* `builder._pipeline`

That pattern exists because RawMongo’s own model layer is integrated tightly with its builder layer. It is not a recommended general consumer extension surface.

---

### **6. Practical Recipes**

#### **6.1 Fetch many related models**

```js picker
const posts = await user
  .hasMany(Post)
  .where('published', true)
  .latest()
  .take(10)
  .get();
```

Use this when the relation is naturally plural and you want normal builder chaining.

---

#### **6.2 Fetch one related model from `hasOne()`**

```js picker
const profile = await user
  .hasOne(Profile)
  .first();
```

Use `first()` or `firstOrFail()` because `hasOne()` itself only returns a builder.

---

#### **6.3 Safe `belongsTo()` lookup**

```js picker
const author = await post
  .belongsTo(User)
  .first();
```

This returns `null` when the foreign key is missing or no matching related model exists.

---

#### **6.4 Array-based many-to-many lookup**

```js picker
const roles = await user
  .belongsToMany(Role)
  .pluck('name');
```

This is a good fit when the source document stores an array like `role_ids`.

---

#### **6.5 Inverse array-membership lookup**

```js picker
const users = await role
  .belongsToManyInverse(User)
  .get();
```

Use this when the related collection stores arrays that contain the current model’s `_id`.

---

#### **6.6 Through relation with related-model filtering**

```js picker
const permissions = await user
  .hasManyThrough(Permission, Role)
  .where('active', true)
  .get();
```

This is safe when `active` belongs to `Permission` documents themselves.

---

#### **6.7 Polymorphic “many” relation**

```js picker
const comments = await post
  .morphMany(Comment, 'commentable')
  .latest()
  .get();
```

This matches `commentable_id` and `commentable_type`.

---

#### **6.8 Polymorphic target resolution**

```js picker
Model.register(Post);
Model.register(Video);

const owner = await comment.morphTo('commentable');
```

This is the most predictable way to make sure polymorphic lookup returns the real target model class.

---

### **7. Consumer Guidance**

#### **7.1 Treat relation builders like normal `Model.query()` builders**

That means all the normal builder caveats still apply:

* `first()` mutates limit state
* `value()` and `pluck()` mutate projection state
* `paginate()`, `chunk()`, and `lazy()` are direct `find()` paths
* `get()` is the main route that preserves builder-driven aggregation mode and cache interception

#### **7.2 Use fresh relation builders for distinct terminal intents**

This is safer:

```js picker
const profile = await user.hasOne(Profile).first();
const profileCount = await user.hasOne(Profile).count();
```

than reusing the exact same relation builder instance after a mutating terminal helper.

#### **7.3 Register polymorphic models explicitly when collection names matter**

If your model class overrides `collectionName`, relying on `morphTo()` fallback model generation can produce different behavior than resolving the real model class from the registry.

---

### **8. Chapter Summary**

`QueryBuilder` is not only a public fluent API. It is also the runtime substrate behind RawMongo relationship helpers.

The most important takeaways are:

* almost every relationship helper returns a **model-backed `QueryBuilder`**
* `hasOne()` is only naming sugar over `hasMany()` and still needs `first()`
* `belongsTo()` represents missing keys as an empty builder, not an immediate `null`
* `hasManyThrough()` is implemented through direct builder-internal aggregation wiring
* `morphMany()` stores the discriminator as the current class name
* `morphTo()` is an immediate lookup that depends heavily on model registration quality

Understanding those integration points makes the builder easier to use correctly, because many “model relationship” behaviors in RawMongo are actually builder behaviors in disguise.