---
title: Subclass Blueprints
description: CHAPTER 12 — Subclass Blueprints and Copy/Paste Implementation Templates
section: rawmongo-model
docPath: rawmongo/model
category: Subclass Blueprints
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---


*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter turns `model.js` into practical subclass templates. The goal is not to invent a framework style that the code does not support. It is to show the model shapes that the base class actually understands: `schema`, `collectionName`, `hidden`, `appends`, accessor/mutator naming, relation wrappers, polymorphic registration, query caching through `QueryBuilder`, and raw escape hatches through `native()`. `MongoClient.connect()` also matters here, because it is what normally wires the client and default database into `Model` before any subclass is used.   

### **1. What a `Model` Subclass Can Actually Customize**

The safest way to subclass `Model` is to stick to the hooks and conventions the file really reads.

| Subclass feature                         | Kind                       | Read by                                            | Runtime effect                                                     | Stable?                                            |
| ---------------------------------------- | -------------------------- | -------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------- |
| `static get schema()`                    | getter                     | instance `validate()`                              | enables `Validator.validate(this._doc, schema)` before `save()`    | ✅                                                  |
| `static get collectionName()`            | getter                     | `_collection()`                                    | controls which collection handle the class resolves                | ✅                                                  |
| `static hidden = [...]`                  | convention                 | `toJSON()`                                         | removes top-level fields from serialized output                    | ✅                                                  |
| `static appends = [...]`                 | convention                 | `toJSON()`                                         | adds computed fields via `get(field)` during serialization         | ✅                                                  |
| `getXAttribute()`                        | instance method convention | `get()`                                            | computed read path for a field                                     | ✅                                                  |
| `setXAttribute(value)`                   | instance method convention | `set()`                                            | custom write path for a field                                      | ✅                                                  |
| semantic relation methods like `posts()` | normal instance methods    | your own code                                      | wrap `hasMany()`, `belongsTo()`, etc. into named relation starters | ✅                                                  |
| `static setCache(cache)`                 | inherited static method    | `query()`                                          | injects a cache engine into new `QueryBuilder` instances           | ✅                                                  |
| `static register()` / `registerAs()`     | inherited static method    | `morphTo()` resolution                             | stabilizes polymorphic lookups                                     | ✅                                                  |
| `static get defaults()`                  | getter                     | **not** used by `save()` / `create()` in this file | no effect on instance persistence path shown here                  | ⚠️ Public-looking but inert here                   |
| `static _dbName`                         | internal property          | `_resolveDbName()`                                 | influences collection resolution when present                      | ❌ Internal, not documented as a stable public hook |

The key point is that `create()` and `save()` call instance `validate()`, and `validate()` reads `schema`, not `defaults`. So subclass defaults that actually apply during instance persistence must live inside `schema` rules handled by `Validator`, not in `static get defaults()`.  

---

### **2. Blueprint A — The Smallest Useful Model**

Use this pattern when you only want a collection-scoped class with hydrated reads, instance save/delete, and no extra customization.

```js picker
import { Model } from "#rawmongo";

class User extends Model {}
```

That class already gets:

* default collection name `"users"`
* `create()`, `save()`, `delete()`
* `query()`, `where()`, `select()`, `orderBy()`, `first()`
* raw collection escape via `native()`
* hydrated helpers such as `findById()`, `findBy()`, `latest()`, and `random()`  

A minimal model is a good fit when the class name already maps cleanly to the target collection and you do not need schema validation or serialization customization yet. `User` is a safe example because the built-in naming rule is simple lowercase-plus-`s`. More complex names do not get smart pluralization. 

---

### **3. Blueprint B — A Schema-Backed Model**

Use this pattern when instance writes should validate and apply schema defaults before persistence.

```js picker
class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
      first_name: String,
      last_name: String,
      role: { type: String, default: "user" },
      active: { type: Boolean, default: true },
    };
  }
}
```

```js picker
const user = await User.create({
  email: "ada@example.com",
  first_name: "Ada",
  last_name: "Lovelace",
});
```

`save()` always calls instance `validate()` first, and `validate()` replaces `_doc` with `Validator.validate(this._doc, schema)` when `schema` is present. That is the only built-in automatic validation path in `model.js`. Raw static writes and builder writes do not go through this path. 

This is the right subclass shape for request-driven create/update flows where you want defaults and schema checks without writing a separate validation layer around every `save()`. It is not the right shape for set-based maintenance jobs or operator-heavy writes, because those paths are better served by raw update helpers. 

> **Warning**
> `static get defaults()` is not a substitute here. In the current file, instance persistence uses `schema`, not `defaults`.  

---

### **4. Blueprint C — A Model With an Explicit Collection Name**

Use this when the class name and collection name should not follow the built-in lowercase-plus-`s` rule.

```js picker
class BlogPost extends Model {
  static get collectionName() {
    return "blog_posts";
  }
}
```

That override is often worth doing early for multi-word model names. By default, `collectionName` is `this.name.toLowerCase() + "s"`, so `BlogPost` becomes `blogposts`, not `blog_posts`. The override above is the stable way to make the mapping explicit. 

This also improves polymorphic safety when you later use `morphTo()`. Explicit registration can point the type string to your real class with its custom `collectionName`, while the fallback dynamic morph model only infers `type.toLowerCase() + "s"`. 

---

### **5. Blueprint D — Computed Output and Write-Time Mutation**

This is the most “ORM-like” subclass pattern supported directly by `model.js`.

```js picker
class User extends Model {
  static hidden = ["password"];
  static appends = ["full_name"];

  getFullNameAttribute() {
    const first = this._doc.first_name ?? "";
    const last = this._doc.last_name ?? "";
    return `${first} ${last}`.trim();
  }

  setPasswordAttribute(value) {
    this._doc.password = String(value);
  }
}
```

```js picker
const user = new User({
  first_name: "Ada",
  last_name: "Lovelace",
});

user.set("password", "secret");
console.log(user.get("full_name"));
console.log(user.toJSON());
```

The base class resolves accessors and mutators by building `get${Studly}Attribute` / `set${Studly}Attribute` names and caching that lookup per subclass. `get()` calls the accessor when present; `set()` calls the mutator when present. Importantly, the mutator return value is ignored, so a setter must write into `this._doc` itself.  

`toJSON()` then shallow-clones `_doc`, computes each field listed in `appends` by calling `get(field)`, and finally deletes any field listed in `hidden`. That makes this a clean API-boundary serialization pattern, not a storage rule. The hidden field still exists in `_doc` unless your own code removes it. 

> **Warning**
> `toJSON()` is shallow. Nested objects and arrays are still shared references in the serialized output. 

> **Warning**
> If you add or change accessor methods dynamically in tests or hot-reload flows, clear the subclass caches afterward. Accessor/mutator metadata is cached per class. `clearCaches()` clears the per-class accessor cache. 

---

### **6. Blueprint E — Semantic Relation Methods on the Subclass**

The most maintainable way to use relationships in application code is to wrap the base relation helpers in named methods on your subclass.

```js picker
class User extends Model {
  posts() {
    return this.hasMany(Post, "author_id");
  }

  profile() {
    return this.hasOne(Profile, "user_id");
  }

  roles() {
    return this.belongsToMany(Role, "role_ids");
  }
}

class Post extends Model {
  author() {
    return this.belongsTo(User, "author_id");
  }
}
```

```js picker
const user = await User.findById(userId);
const posts = await user.posts().orderBy("_id", "desc").get();

const post = await Post.findById(postId);
const author = await post.author().first();
```

This pattern matches what the base class actually returns. `hasMany()`, `hasOne()`, `belongsTo()`, `belongsToMany()`, `belongsToManyInverse()`, and `hasManyThrough()` all return `QueryBuilder` instances, not loaded relation values. The wrapper methods above make that explicit while still giving your domain code readable names. 

Two details matter here. First, `hasOne()` is only an alias to `hasMany()` in the current file, so a `profile()` method should still call `.first()` when you want one model. Second, relation default keys are class-name based and intentionally simple, so explicit foreign keys are usually safer in long-lived schemas. 

---

### **7. Blueprint F — Polymorphic Models With Explicit Registration**

Use this pattern when stored documents contain `{ something_id, something_type }` pairs.

```js picker
class Post extends Model {}
class Video extends Model {}

class Comment extends Model {
  commentable() {
    return this.morphTo("commentable");
  }
}

Model.register(Post);
Model.register(Video);
```

```js picker
const comment = await Comment.findById(commentId);
const parent = await comment.commentable();
```

`morphTo(name)` first checks the shared registry through `Model.resolve(type)`. If there is no registered class, it creates or reuses a fallback dynamic subclass whose `collectionName` is `type.toLowerCase() + "s"`, and then it executes `Related.query().find(id)`. Explicit registration is therefore the stable path when the related model uses a custom `collectionName` or when you want the real subclass rather than a generic fallback class.  

For the inverse side, `morphMany(RelatedModel, name)` always writes the type filter using `this.constructor.name`, not a registered alias. So the stored polymorphic type string should stay aligned with the class name unless you are prepared to manage that mismatch yourself. 

---

### **8. Blueprint G — Cache-Aware Query Models**

A subclass can participate in query caching without changing its instance logic.

```js picker
class Report extends Model {}

Report.setCache(cache);

const rows = await Report
  .where("status", "ready")
  .cache(60)
  .get();
```

This works because `Model.query()` constructs `new QueryBuilder(this._collection(), this, this._cacheEngine())`, and `QueryBuilder.cache(seconds)` only sets a TTL flag. The actual cache interception happens in `get()`: when `_cacheTTL > 0` and `cacheEngine` exists, the builder calls `cacheEngine.getOrFetch(key, performQuery, ttl)`.   

The cache engine interface is therefore not hypothetical; it must provide `getOrFetch`. Also, the generated key is based on collection name, filter, options, and pipeline. That makes this a good fit for repeated read queries within one database context, but it also means the built-in key generation is collection-scoped rather than db-aware. 

> **Tip**
> Keep cache configuration out of the subclass body itself. Use `setCache()` during application boot or module initialization so the model definition stays declarative. 

---

### **9. Blueprint H — A Model-Centric API With Raw Escape Hatches**

One of the strongest patterns in `model.js` is to keep a model-centric interface for common reads and instance persistence, while dropping to the raw collection only for operations the model wrapper intentionally keeps thin.

```js picker
class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
      role: { type: String, default: "user" },
    };
  }
}
```

```js picker
const user = await User.create({ email: "ada@example.com" });

await User.native().createIndex({ email: 1 }, { unique: true });

const rawDoc = await User.findOne({ email: "ada@example.com" });
const hydrated = await User.findByEmail("ada@example.com");
```

This is a good production pattern because `native()` returns the resolved RawMongo `Collection`, while static model helpers continue to expose a mix of hydrated and raw entry points. `findOne()` stays raw; `findByEmail()` hydrates; `native()` lets you use collection signatures that the model layer narrows or hides.  

The important mental model is that `native()` is an escape hatch to the same RawMongo collection layer, not a different driver. So it broadens method access, but it does not change lower-level behavior. 

---

### **10. Blueprint I — A Normal Application Boot Sequence**

Most subclass code should assume the client is configured elsewhere, not inside the subclass file.

```js picker
import { MongoClient, Model } from "#rawmongo";

class User extends Model {}
class Post extends Model {}

await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

Model.register(User);
Model.register(Post);
```

That is the natural boot pattern because `MongoClient.connect()` already calls `Model.setClient(this)` and writes a default database name derived from the URI path onto `Model._dbName`. In a typical application, subclasses should stay declarative and let the boot sequence provide connectivity, cache engines, and polymorphic registration.  

---

### **11. What Not to Encode Directly in a Subclass**

Some things are readable from the source but should still be treated as non-stable internals rather than subclass design points.

| Tempting idea                                                       | Why not                                                                                                   | Better approach                                                                                                         |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| setting `static _dbName` directly on subclasses as a public pattern | `_resolveDbName()` reads it, but the file does not define a public setter or document it as a stable hook | let `MongoClient.connect()` establish the default DB, or treat custom `_dbName` usage as an internal integration detail |
| overriding `_collection()`                                          | it is core internal machinery for cache identity and collection resolution                                | override `collectionName`, use `setClient()`, or use `native()`                                                         |
| returning a transformed value from `setXAttribute()`                | `set()` ignores mutator return values                                                                     | write into `this._doc` inside the mutator                                                                               |
| expecting `defaults` to populate saved documents                    | instance persistence does not read `defaults`                                                             | place defaults in `schema` rules                                                                                        |
| using `hidden` as a write-time protection layer                     | `hidden` only affects `toJSON()` / `toObject()`                                                           | explicitly whitelist inputs and raw write payloads                                                                      |
| treating relation methods as loaded properties                      | relation helpers return builders                                                                          | define named relation methods that return builders, then execute them deliberately                                      |

Those boundaries are visible in the current file and are exactly the kind of details that keep subclasses predictable over time.   

---

### **12. A Copy/Paste Starting Point for Most Real Models**

For most application models, this is the best all-around starting template:

```js picker
import { Model } from "#rawmongo";

export class User extends Model {
  static get collectionName() {
    return "users";
  }

  static get schema() {
    return {
      email: { type: String, required: true },
      first_name: String,
      last_name: String,
      role: { type: String, default: "user" },
      password: String,
      role_ids: Array,
    };
  }

  static hidden = ["password"];
  static appends = ["full_name"];

  getFullNameAttribute() {
    const first = this._doc.first_name ?? "";
    const last = this._doc.last_name ?? "";
    return `${first} ${last}`.trim();
  }

  setPasswordAttribute(value) {
    this._doc.password = String(value);
  }

  posts() {
    return this.hasMany(Post, "author_id");
  }

  roles() {
    return this.belongsToMany(Role, "role_ids");
  }
}
```

This template stays within the confirmed feature set:

* explicit collection naming
* schema-backed instance validation
* output-only hidden/appended fields
* accessor/mutator conventions
* semantic relation wrappers that still return builders   

---

### **13. Subclass Design Checklist**

Before finalizing a model subclass, ask these questions:

| Question                                                   | Recommended answer path                                                       |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Does the class name map cleanly to the desired collection? | If not, override `collectionName` explicitly                                  |
| Do instance writes need defaults or validation?            | Put them in `schema`                                                          |
| Do API responses need computed fields or redaction?        | Use `appends`, `hidden`, and `toJSON()`                                       |
| Do you need semantic relation names in app code?           | Wrap base relation helpers in named instance methods                          |
| Will this model participate in polymorphism?               | Register it explicitly at boot                                                |
| Will this model use query caching?                         | Configure cache with `setCache()` and opt in per query with `.cache(seconds)` |
| Do you need raw collection methods sometimes?              | Use `native()` rather than stretching the subclass interface                  |

That checklist aligns with what the base class really supports and avoids forcing unsupported ORM expectations onto the module.  

---

### **14. Summary**

`Model` subclasses work best when they stay declarative and convention-driven. The code supports a clear set of customization points:

* `schema` for instance-write validation
* `collectionName` for stable collection mapping
* `hidden` and `appends` for serialization
* accessor/mutator method names for computed reads and custom writes
* named wrapper methods for relation builders
* explicit registration for polymorphic targets
* `setCache()` plus builder `.cache()` for query caching
* `native()` for raw collection escape hatches

That is the real subclass surface of `model.js`: narrow enough to stay predictable, but broad enough to support clean application models without inventing a heavier ORM layer than the source actually provides.   



