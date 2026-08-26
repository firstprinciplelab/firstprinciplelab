---
title: Known Limitations
description: CHAPTER 17 — Known Limitations, Safe Extension Points, and Future-Proof Usage
section: rawmongo-model
docPath: rawmongo/model
category: Known Limitations
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents the boundaries of `model.js`: what the module intentionally supports, what it does not currently implement, which extension points are safe to build on, and which internal seams should be avoided unless you are maintaining RawMongo itself.

The goal is to make production usage predictable. `Model` is useful because it stays thin: it wraps documents, creates model-aware query builders, delegates to `Collection`, and exposes relation/query helpers without trying to become a full Active Record framework.

---

### **1. The Core Boundary**

`Model` should be understood as:

```text picker
document wrapper
+ schema-validation entry point
+ model-aware query factory
+ relationship query starter
+ collection proxy
```

It should **not** be treated as:

```text picker
full lifecycle ORM
+ change tracker
+ eager-loading engine
+ guarded assignment system
+ transaction manager
+ deep schema mapper
```

That boundary affects almost every production decision.

| Area          | What `Model` provides                            | What it does not provide                            |
| ------------- | ------------------------------------------------ | --------------------------------------------------- |
| persistence   | `save()`, `create()`, `delete()`                 | dirty tracking, optimistic locking, hooks           |
| validation    | schema-based instance validation via `Validator` | deep nested schema walking, unknown-field stripping |
| querying      | model-aware `QueryBuilder` entry points          | immutable builders, automatic query planning        |
| relations     | relation query starters                          | eager loading, loaded relation properties           |
| serialization | `toJSON()`, `toObject()`, `hidden`, `appends`    | deep cloning, nested redaction                      |
| raw access    | static collection proxies and `native()`         | full official-driver parity guarantees              |
| runtime state | client/cache/registry pointers                   | connection ownership, shutdown ownership            |

> **Warning**
> Most surprises happen when application code assumes `Model` provides one of the features in the right-hand column.

---

### **2. Safe Extension Points**

These are the extension points that match the current source design and are safe to use in application code.

#### **2.1 Override `collectionName`**

Use this whenever the default lowercase-plus-`s` naming rule is too simple.

```js picker
class BlogPost extends Model {
  static get collectionName() {
    return "blog_posts";
  }
}
```

##### **Why this is safe**

`_collection()` reads `this.collectionName` when resolving the collection. This is the stable public hook for collection naming.

---

#### **2.2 Define `schema`**

Use `schema` when instance `save()` should validate and apply schema-level defaults.

```js picker
class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
      role: { type: String, default: "user" },
      active: { type: Boolean, default: true },
    };
  }
}
```

##### **Why this is safe**

Instance `validate()` reads `this.constructor.schema` and delegates to `Validator.validate(...)`.

> **Warning**
> `static get defaults()` exists, but `model.js` does not use it during `create()` or `save()`.

---

#### **2.3 Use `hidden` and `appends` for output shaping**

```js picker
class User extends Model {
  static hidden = ["password"];
  static appends = ["full_name"];

  getFullNameAttribute() {
    return `${this._doc.first_name ?? ""} ${this._doc.last_name ?? ""}`.trim();
  }
}
```

##### **Why this is safe**

`toJSON()` explicitly reads `this.constructor.hidden` and `this.constructor.appends`.

##### **Boundary**

These are serialization rules only. They do not protect storage, raw reads, or `_doc`.

---

#### **2.4 Add accessor and mutator methods**

```js picker
class User extends Model {
  getDisplayNameAttribute() {
    return this._doc.display_name ?? this._doc.email;
  }

  setPasswordAttribute(value) {
    this._doc.password = String(value);
  }
}
```

##### **Why this is safe**

`get(key)` looks for `getXAttribute()`, and `set(key, value)` looks for `setXAttribute(value)`.

##### **Important detail**

Mutators must write into `this._doc`. Their return value is ignored.

---

#### **2.5 Add semantic relation wrapper methods**

```js picker
class User extends Model {
  posts() {
    return this.hasMany(Post, "author_id");
  }

  profile() {
    return this.hasOne(Profile, "user_id");
  }
}
```

##### **Why this is safe**

The base relation helpers already return builders. Named wrappers make application code clearer without changing the underlying relation semantics.

---

#### **2.6 Use boot-time polymorphic registration**

```js picker
Model.register(User);
Model.register(Post);
Model.register(Comment);
```

or:

```js picker
Model.registerAs("Article", Post);
```

##### **Why this is safe**

`morphTo()` resolves type strings through the registry before falling back to a generated model class.

> **Tip**
> Explicit registration is safer than relying on constructor auto-registration, especially in tests, hot reload, and custom `collectionName` scenarios.

---

#### **2.7 Configure cache through `setCache()`**

```js picker
Model.setCache(cache);

const users = await User
  .where("active", true)
  .cache(60)
  .get();
```

##### **Why this is safe**

`Model.query()` passes the resolved cache engine into `QueryBuilder`.

##### **Boundary**

`setCache()` does not cache by itself. Query caching only happens when a builder uses `.cache(seconds)`.

---

#### **2.8 Use `native()` for lower-level access**

```js picker
const collection = User.native();

await collection.createIndex({ email: 1 }, { unique: true });
```

##### **Why this is safe**

`native()` returns the same resolved RawMongo `Collection` that the model class uses internally.

##### **Boundary**

`native()` is not a different driver. It does not bypass lower collection-layer behavior.

---

### **3. Extension Points to Avoid in Application Code**

These are implementation seams, not stable application-level APIs.

| Avoid                                                             | Why                                                                              |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| overriding `_collection()`                                        | it owns collection cache identity and invalidation behavior                      |
| overriding `_resolveClient()`                                     | it owns the client guard and subclass/global client lookup                       |
| writing directly to `_registry`                                   | use `register()` / `registerAs()` instead                                        |
| writing directly to `_dynamicMorphModels`                         | internal fallback-model cache                                                    |
| relying on `kCollectionCache`, `kAttrMetaCache`, or `kRegistered` | symbol-backed implementation details                                             |
| patching `_hydrateOne()` / `_hydrateMany()`                       | changes return types across many helpers                                         |
| using `_getCollectionOLD()`                                       | deprecated compatibility shim                                                    |
| using `_dbName` as a general public API                           | readable by the implementation, but no stable public setter exists in `model.js` |

> **Warning**
> Direct internal mutation can appear to work until cache invalidation, hot reload, test resets, or client swaps expose stale state.

---

### **4. Known Persistence Limitations**

#### **4.1 No dirty tracking**

`save()` does not track changed fields.

When `_doc._id` is truthy, `save()` builds:

```js picker
{
  $set: {
    // every enumerable non-_id field currently in _doc
  }
}
```

##### **Practical effect**

This is convenient:

```js picker
user.set("role", "admin");
await user.save();
```

But it is not minimal. It writes every current non-`_id` field, not only `role`.

#### **4.2 No `$unset` generation**

This does not remove the field in storage:

```js picker
delete user._doc.reset_token;
await user.save();
```

Use raw updates instead:

```js picker
await User.updateOne(
  { _id: user._id },
  { $unset: { reset_token: "" } }
);
```

#### **4.3 No optimistic locking**

There is no built-in version field, compare-and-swap behavior, or automatic conflict detection.

For conflict-aware writes, use explicit filters:

```js picker
await User.updateOne(
  { _id: userId, version: expectedVersion },
  {
    $set: { name: nextName },
    $inc: { version: 1 },
  }
);
```

#### **4.4 No automatic timestamps**

`Model` does not automatically create or update fields such as:

* `createdAt`
* `updatedAt`
* `deletedAt`

Add those fields yourself through application code or raw update operators.

#### **4.5 No soft delete layer**

`delete()` calls collection deletion by `_id`. It does not set a tombstone field, mark the instance, or preserve storage state.

If your app needs soft deletes, implement them as explicit updates:

```js picker
await User.updateOne(
  { _id: userId },
  { $set: { deletedAt: new Date() } }
);
```

---

### **5. Known Validation Limitations**

`Model` delegates instance validation to `Validator`, and that validator is intentionally small.

#### **5.1 Unknown fields are preserved**

A schema does not strip undeclared fields.

```js picker
class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
    };
  }
}

const user = await User.create({
  email: "ada@example.com",
  unexpected: true,
});
```

The `unexpected` field is not removed by the model layer.

#### **5.2 No deep nested schema system**

Nested objects are not a full recursive schema-mapping system.

If you need strict nested validation, validate nested structures separately before assigning them to the model.

#### **5.3 No type coercion**

The validator checks values. It does not convert them.

For example:

```js picker
{ age: "42" }
```

is not converted into:

```js picker
{ age: 42 }
```

You must normalize inputs yourself before creating or saving a model.

#### **5.4 No guarded assignment**

This is allowed at the model layer:

```js picker
user.fill(req.body);
```

But it is unsafe unless `req.body` has already been whitelisted.

A safer pattern:

```js picker
user.fill({
  email: req.body.email,
  first_name: req.body.first_name,
  last_name: req.body.last_name,
});
```

---

### **6. Known QueryBuilder Limitations That Affect `Model`**

Because `Model.query()` returns `QueryBuilder`, builder limitations become model limitations.

#### **6.1 Builders are mutable**

This is risky:

```js picker
const base = User.where("active", true);

const admins = await base.where("role", "admin").get();
const editors = await base.where("role", "editor").get();
```

The second query inherits mutations from the first.

Use fresh builders:

```js picker
const admins = await User.where("active", true).where("role", "admin").get();
const editors = await User.where("active", true).where("role", "editor").get();
```

#### **6.2 Aggregation mode is not honored by every executor**

Aggregation-backed builders are created by paths such as:

* `join()`
* `leftJoin()`
* `inRandomOrder()`
* `hasManyThrough()`

Use:

```js picker
await builder.get();
await builder.first();
```

Avoid expecting these to preserve the aggregation pipeline:

```js picker
await builder.paginate();
await builder.chunk(100, callback);
for await (const row of builder.lazy()) {}
await builder.update(...);
await builder.delete();
```

#### **6.3 Builder-level `explain()` is not reliable**

The current builder-level explain path references a missing builder method. Use lower-level inspection paths instead when needed.

#### **6.4 Cache keys are not database-aware**

Query cache keys include collection name, filter, options, and pipeline. They do not include database name.

Use separate cache engines or external namespacing when multiple databases share collection names.

---

### **7. Known Relationship Limitations**

#### **7.1 Relations are not loaded properties**

This is not how relation helpers work:

```js picker
const posts = user.posts;
```

Use builder-returning methods:

```js picker
const posts = await user.hasMany(Post, "author_id").get();
```

or named wrappers:

```js picker
const posts = await user.posts().get();
```

#### **7.2 `hasOne()` does not fetch one model**

`hasOne()` delegates to `hasMany()` and returns a builder.

Use:

```js picker
const profile = await user.hasOne(Profile, "user_id").first();
```

#### **7.3 Default keys are simple**

Default keys are built from lowercased class names.

Examples:

| Class      | Default key form |
| ---------- | ---------------- |
| `User`     | `user_id`        |
| `BlogPost` | `blogpost_id`    |
| `APIKey`   | `apikey_id`      |

Use explicit keys in production schemas.

#### **7.4 Polymorphic fallback is generic**

When `morphTo()` cannot resolve a registered model class, it builds a dynamic fallback model.

That fallback does not include:

* your custom schema
* your accessors
* your hidden/appended fields
* your app-specific methods
* your custom relation wrappers

Register real classes explicitly when those features matter.

---

### **8. Known Static Proxy Limitations**

Static model methods often forward directly to `Collection`. They are convenient, but not a complete independent abstraction.

#### **8.1 Raw writes bypass validation**

These do not call model validation:

```js picker
await User.insertOne({ email: null });
await User.updateOne({ _id }, { $set: { email: null } });
await User.deleteMany({ inactive: true });
```

Use instance `save()` when automatic model validation is required.

#### **8.2 Return shapes vary intentionally**

Some static helpers hydrate. Others stay raw.

| Method                   | Return style                 |
| ------------------------ | ---------------------------- |
| `findById()`             | hydrated model or `null`     |
| `findBy()`               | hydrated model or `null`     |
| `findAllBy()`            | hydrated model array         |
| `findOne()`              | raw document or `null`       |
| `find(filterObject)`     | raw cursor                   |
| `find(stringOrObjectId)` | hydrated lookup              |
| `aggregate()`            | raw aggregation cursor       |
| `watch()`                | raw change stream            |
| `updateOne()`            | raw/normalized update result |

Do not assume static model methods all behave the same.

#### **8.3 Some model wrappers expose narrower signatures**

When a static model method is too narrow, use:

```js picker
User.native()
```

Example:

```js picker
await User.native().dropIndex("email_unique", { maxTimeMS: 1000 });
```

---

### **9. Safe Custom Patterns**

#### **9.1 Add domain methods that use public APIs**

Good:

```js picker
class User extends Model {
  async promoteToAdmin() {
    this.set("role", "admin");
    return this.save();
  }

  posts() {
    return this.hasMany(Post, "author_id");
  }
}
```

This stays on public instance APIs.

#### **9.2 Add static query helpers that return builders**

Good:

```js picker
class User extends Model {
  static active() {
    return this.where("active", true);
  }

  static admins() {
    return this.where("role", "admin");
  }
}
```

Usage:

```js picker
const admins = await User.admins().orderBy("_id", "desc").get();
```

#### **9.3 Add static raw-operation helpers deliberately**

Good:

```js picker
class User extends Model {
  static markInactiveBefore(date) {
    return this.updateMany(
      { last_seen_at: { $lt: date } },
      { $set: { active: false } }
    );
  }
}
```

This is clear because it returns the raw update result and does not pretend to validate model instances.

#### **9.4 Add serialization helpers outside `toJSON()` when needed**

If nested redaction is required, keep it explicit:

```js picker
class User extends Model {
  toPublicJSON() {
    const output = structuredClone(this.toJSON());

    if (output.profile) {
      delete output.profile.internal_notes;
    }

    return output;
  }
}
```

`toJSON()` remains the base RawMongo serialization behavior; `toPublicJSON()` is your application boundary.

---

### **10. Unsafe Custom Patterns**

#### **10.1 Do not override `save()` casually**

This is risky:

```js picker
class User extends Model {
  async save(options = {}) {
    // custom persistence logic
  }
}
```

Why:

* callers expect validation timing
* insert/update branching may change
* `_id` synchronization may break
* return value may stop being `this`
* raw option forwarding may change

Better:

```js picker
class User extends Model {
  async saveWithAudit(options = {}) {
    await this.save(options);
    await AuditLog.create({ user_id: this._id, action: "saved" });
    return this;
  }
}
```

#### **10.2 Do not override `_collection()` for tenant routing**

This is tempting in multi-tenant apps, but dangerous because `_collection()` owns cache identity.

Risky:

```js picker
class User extends Model {
  static _collection() {
    // custom tenant routing
  }
}
```

Better:

* use separate app/runtime contexts
* use explicit collection names
* centralize any internal `_dbName` technique in boot code
* add tests if you must rely on internals

#### **10.3 Do not use `hidden` as security enforcement**

This only affects serialization:

```js picker
static hidden = ["password"];
```

It does not block:

```js picker
user._doc.password;
await User.findOne(...);
await User.native().findOne(...);
```

Treat it as output formatting, not data protection.

#### **10.4 Do not use `fill()` with untrusted input**

Risky:

```js picker
user.fill(req.body);
```

Better:

```js picker
user.fill({
  email: req.body.email,
  display_name: req.body.display_name,
});
```

---

### **11. Future-Proofing Checklist**

Use this checklist before building application abstractions on top of `Model`.

| Question                                       | Safe answer                                            |
| ---------------------------------------------- | ------------------------------------------------------ |
| Am I using a documented public method or hook? | Prefer non-underscore APIs                             |
| Does this depend on raw document shape?        | Use `_doc` carefully and document assumptions          |
| Does this depend on collection resolution?     | Prefer `collectionName`, `setClient()`, and `native()` |
| Does this need validation?                     | Use instance `save()` or validate separately           |
| Does this need precise operators?              | Use static raw update helpers                          |
| Does this need loaded relations?               | Execute relation builders explicitly                   |
| Does this need nested output redaction?        | Add an application-specific serializer                 |
| Does this cross databases?                     | Namespace cache and test collection resolution         |
| Does this patch methods dynamically?           | Clear subclass caches afterward                        |
| Does this need transaction/session behavior?   | Verify the exact lower-layer option-forwarding path    |

---

### **12. Known-Limitations Matrix**

| Limitation                         | Impact                                               | Safe workaround                                               |
| ---------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------- |
| no dirty tracking                  | `save()` updates broad field set                     | raw update operators                                          |
| no `$unset` generation             | deleted local keys are not removed in storage        | `$unset` through `updateOne()`                                |
| no eager loading                   | relations are not preloaded                          | execute relation builders manually                            |
| no guarded assignment              | unsafe mass assignment possible                      | whitelist input                                               |
| shallow serialization              | nested output can share references                   | deep-clone for mutable payloads                               |
| simple key inference               | multi-word class names produce simple lowercase keys | pass explicit relation keys                                   |
| generic polymorphic fallback       | missing real model behavior                          | explicit `Model.register(...)`                                |
| uneven raw/hydrated static returns | confusing call-site behavior                         | choose explicit helper names                                  |
| mutable builders                   | state leakage across chains                          | create fresh builders                                         |
| aggregation executor mismatch      | pipelines ignored by some methods                    | use `get()` / `first()` on aggregation builders               |
| cache key omits db name            | cross-db cache collision                             | namespace cache                                               |
| no model lifecycle events          | no `beforeSave` / `afterSave` hooks                  | use explicit service code or `watch()` for collection changes |

---

### **13. Practical Rule Set**

For production code, these rules keep `Model` predictable:

1. Use `schema` for instance validation, not `defaults`.
2. Use `collectionName` for collection mapping, not custom `_collection()` overrides.
3. Use `save()` for simple validated document persistence.
4. Use raw update helpers for precise operators.
5. Use relation helpers as builders, not loaded values.
6. Use `toJSON()` only at output boundaries.
7. Use `native()` when the model wrapper is too narrow.
8. Register polymorphic model classes during boot.
9. Create fresh builders per query.
10. Namespace cache in multi-database deployments.

---

### **14. Summary**

`Model` is intentionally extensible, but the safe extension surface is narrow and clear:

* subclass hooks: `schema`, `collectionName`, `hidden`, `appends`
* conventions: `getXAttribute()`, `setXAttribute()`
* public inherited methods: `query()`, `where()`, `create()`, `save()`, `delete()`, relation helpers, static proxies, `native()`
* boot configuration: `setClient()`, `setCache()`, `register()`, `registerAs()`

The unsafe surface is everything that bypasses those contracts: underscore methods, symbol-backed caches, direct registry mutation, casual persistence overrides, and assumptions that `Model` implements a full ORM feature set.

Use `Model` as a precise hybrid layer: high-level where the source actually supports high-level behavior, raw where MongoDB semantics matter, and explicit everywhere else.


