---
title: Design Patterns
description: CHAPTER 9 — Design Patterns, Anti-Patterns, and End-to-End Usage Strategies
section: rawmongo-model
docPath: rawmongo/model
category: Design Patterns
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter turns the `Model` API into architectural guidance. Earlier chapters documented what each method does. Here, the focus is different: **which combinations of methods make sense together, which ones do not, and how to structure application code so that `Model` remains predictable under load and during maintenance**.

The central theme is simple:

> **`Model` is strongest when you use it as a selective convenience layer, not as a universal abstraction over MongoDB.**

That conclusion comes directly from the code already covered:

* instance writes are validated but broad
* fluent reads are ergonomic and usually hydrated
* relation helpers are query starters
* static proxy methods mostly preserve collection behavior
* some lower-level write options are narrower than their signatures suggest

---

### **1. The Five Practical Ways to Use `Model`**

In real applications, `Model` naturally falls into five usage styles.

| Style                            | Primary API                                                | Best for                                                      | Main tradeoff                                              |
| -------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------- |
| instance-centric persistence     | `new Model()`, `fill()`, `save()`, `delete()`              | simple CRUD on one document                                   | update path is broad `$set`, not diff-aware                |
| fluent hydrated reads            | `Model.query()` and builder shortcuts                      | list/detail screens, relation traversal, app-layer read logic | hydration costs more than raw data reads                   |
| relation-scoped reads            | `hasMany()`, `belongsTo()`, `belongsToMany()`, `morphTo()` | navigating document relationships                             | relations are mostly query starters, not loaded properties |
| collection-scoped raw operations | static CRUD/index/stats/watch helpers                      | operational commands, partial writes, lower-level control     | less ORM behavior, less validation                         |
| escape-hatch mode                | `native()`                                                 | full access to RawMongo `Collection` methods                  | still inherits lower collection-layer behavior             |

A healthy codebase usually uses **more than one** of these styles. Problems start when one style is forced onto every use case.

---

### **2. Recommended Architectural Split**

A practical division of responsibility for `Model` looks like this:

#### **2.1 Use instance methods for simple document workflows**

Use `create()`, `fill()`, `save()`, `delete()`, `toJSON()` when the workflow is:

* centered on one document
* validation matters
* a broad `$set` update is acceptable
* relation traversal happens after loading the model

```js picker
class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
      name: String,
      role: { type: String, default: "user" },
    };
  }
}

const user = await User.create({
  email: "ada@example.com",
  name: "Ada",
});

user.fill({ role: "admin" });
await user.save();
```

#### **2.2 Use query builders for application reads**

Use `query()`, `where()`, `select()`, `orderBy()`, `first()`, `get()`, `paginate()`, `lazy()` when the workflow is read-heavy and you want:

* fluent composition
* hydration into model instances
* optional query caching
* relation-scoped querying

```js picker
const admins = await User
  .where("role", "admin")
  .orderBy("_id", "desc")
  .get();
```

#### **2.3 Use static/raw methods for precision writes and operational calls**

Use static `updateOne()`, `updateMany()`, `deleteOne()`, `createIndex()`, `stats()`, `watch()`, `bulkWrite()` when you want:

* direct control over write shape
* partial updates with operators
* collection management
* observability or diagnostics

```js picker
await User.updateOne(
  { _id: userId },
  { $unset: { reset_token: "" } }
);
```

> **Tip**
> This split keeps instance logic easy and read logic expressive, while reserving low-level control for the operations that actually need it.

---

### **3. Design Pattern: Thin Model, Rich Query Usage**

The code in `model.js` favors a “thin model” style more than a heavy Active Record style.

#### **Why**

`Model` gives you:

* validation hooks
* serialization hooks
* relation starters
* convenience lookups

But it does **not** give you:

* hooks/events
* dirty tracking
* automatic eager loading
* guarded/fillable protection
* sophisticated state transitions

That means the most stable pattern is:

* keep subclass logic focused on schema, naming, serialization, and small helpers
* keep larger read/query logic in fluent queries or service-layer code

##### **Good fit**

```js picker
class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
      first_name: String,
      last_name: String,
      password: String,
    };
  }

  static hidden = ["password"];
  static appends = ["full_name"];

  getFullNameAttribute() {
    return `${this._doc.first_name ?? ""} ${this._doc.last_name ?? ""}`.trim();
  }
}

const users = await User
  .where("active", true)
  .orderBy("_id", "desc")
  .get();
```

##### **Poor fit**

Trying to turn the model class into a full lifecycle engine with assumptions the file does not implement, such as implicit dirty tracking or relation autoloading.

---

### **4. Design Pattern: Validate on Instance Writes, Not on Raw Bulk Paths**

The codebase makes a sharp distinction between:

* instance `save()` which calls instance `validate()`
* raw/static/query writes which do **not** call `Validator.validate()`

That suggests a clean strategy.

#### **Use instance writes when input originates from the application edge**

Examples:

* creating a user from an API request
* editing profile settings
* saving a small form-backed document

```js picker
const user = new User({
  email: req.body.email,
  first_name: req.body.first_name,
  last_name: req.body.last_name,
});

await user.save();
```

#### **Use raw or builder writes when the input is already trusted and structured**

Examples:

* maintenance scripts
* batch state transitions
* cleanup jobs
* operator-based writes

```js picker
await User
  .where("status", "pending")
  .update({ $set: { status: "processing" } });
```

> **Warning**
> Do not assume builder or static raw writes will validate schema or apply defaults. They bypass that layer entirely.

---

### **5. Design Pattern: Serialize at the Boundary**

`hidden` and `appends` are serialization features. They are not storage rules and not query rules. That leads to a strong boundary pattern:

#### **Recommended**

* use `_doc`, `get()`, `set()`, and relation helpers internally
* use `toJSON()` or `toObject()` when returning data to an API/view boundary

```js picker
const user = await User.findById(id);

return user ? user.toJSON() : null;
```

#### **Why**

This centralizes:

* redaction of hidden fields
* inclusion of appended fields
* output shape normalization

#### **What not to do**

Using `toJSON()` as if it were a persistence preparation step.

```js picker
// Not a save pipeline:
const payload = user.toJSON();
await User.updateOne({ _id: user._id }, { $set: payload });
```

That path can accidentally mix serialization-only behavior with write behavior.

> **Warning**
> `toJSON()` is shallow. Nested objects are still shared references unless you deep-clone afterward.

---

### **6. Anti-Pattern: Treating `hasOne()` as a Loaded Relation**

`hasOne()` is only a naming convenience in this implementation. It delegates directly to `hasMany()` and returns a `QueryBuilder`.

#### **Bad assumption**

```js picker
const profile = user.hasOne(Profile);
console.log(profile.bio); // wrong expectation
```

#### **Correct usage**

```js picker
const profile = await user.hasOne(Profile).first();
```

#### **Why this matters architecturally**

It means relation helpers should be treated like **query factories**, not object properties. That keeps your mental model aligned with the actual code.

---

### **7. Anti-Pattern: Using `save()` for Fine-Grained Update Semantics**

Instance `save()` updates by building a `$set` document from every enumerable non-`_id` field in `_doc`.

That is convenient, but it is the wrong abstraction for:

* `$unset`
* highly selective writes
* operator-based numeric updates
* write-payload minimization
* conflict-aware partial updates

#### **Bad fit**

```js picker
delete user._doc.reset_token;
await user.save(); // does not generate $unset
```

#### **Better fit**

```js picker
await User.updateOne(
  { _id: user._id },
  { $unset: { reset_token: "" } }
);
```

#### **Rule of thumb**

* **document rewrite feel** → `save()`
* **operator-precise write** → static raw method or query builder write

---

### **8. Anti-Pattern: Reusing a Mutable Builder Across Divergent Paths**

`QueryBuilder` is mutable. That means one builder object should usually represent one query lifecycle.

#### **Bad pattern**

```js picker
const base = User.query().where("active", true);

const latest = await base.orderBy("_id", "desc").get();
const firstTen = await base.limit(10).get();
```

`base` has already been mutated by the first chain.

#### **Better pattern**

```js picker
const latest = await User
  .query()
  .where("active", true)
  .orderBy("_id", "desc")
  .get();

const firstTen = await User
  .query()
  .where("active", true)
  .limit(10)
  .get();
```

#### **Why**

This avoids accidental carryover of:

* filters
* ordering
* projection
* cache settings
* pagination/limit state

---

### **9. Design Pattern: Prefer Explicit Relation Keys in Long-Lived Schemas**

The built-in key inference is intentionally simple:

* lowercase class name
* `_id` / `_ids`
* no snake_case transformation
* no use of `collectionName`

That is fine for small codebases, but in long-lived production schemas explicit keys are usually safer.

#### **Prefer this**

```js picker
const posts = await user
  .hasMany(Post, "author_id")
  .get();
```

over this:

```js picker
const posts = await user.hasMany(Post).get();
```

#### **Why**

Explicit keys are more stable when:

* class names change
* collection names differ from class names
* multiple services rely on the same schema
* polymorphic conventions evolve over time

> **Tip**
> In greenfield prototypes, defaults are convenient. In mature schemas, explicit keys reduce surprise.

---

### **10. Design Pattern: Explicit Polymorphic Registration at Boot**

The constructor does opportunistic auto-registration for subclasses, but that should be treated as a convenience, not the primary pattern.

#### **Recommended boot pattern**

```js picker
Model.register(User);
Model.register(Post);
Model.register(Comment);
Model.register(Video);
```

#### **Why**

It makes `morphTo()` deterministic:

* before any instance has been created
* after test resets
* when models override `collectionName`
* when fallback generic models would be undesirable

#### **When to use `registerAs()`**

Use it when stored type strings are aliases rather than class names.

```js picker
Model.registerAs("Article", Post);
```

> **Warning**
> `morphMany()` still writes/queries type using `this.constructor.name`, not the alias registry. Keep stored type conventions consistent.

---

### **11. End-to-End Pattern: Safe Create → Read → Serialize Flow**

This is the clearest “happy path” for `Model`.

#### **Step 1: whitelist input**

```js picker
const attrs = {
  email: req.body.email,
  first_name: req.body.first_name,
  last_name: req.body.last_name,
};
```

#### **Step 2: validated create**

```js picker
const user = await User.create(attrs);
```

#### **Step 3: hydrated read or relation traversal**

```js picker
const posts = await user
  .hasMany(Post, "author_id")
  .orderBy("_id", "desc")
  .get();
```

#### **Step 4: serialize at the response edge**

```js picker
return {
  user: user.toJSON(),
  posts: posts.map(p => p.toJSON()),
};
```

#### **Why this pattern works well**

It aligns with the actual code:

* validation happens once on instance persistence
* reads use hydrated builders intentionally
* relations remain explicit query chains
* serialization happens only at the output boundary

---

### **12. End-to-End Pattern: Operational Maintenance Flow**

This is where static proxy methods are a better fit than instance logic.

#### **Example: clean up stale tokens and inspect impact**

```js picker
const before = await User.countDocuments({ reset_token: { $ne: null } });

await User.updateMany(
  { reset_token_expires_at: { $lt: new Date() } },
  { $unset: { reset_token: "", reset_token_expires_at: "" } }
);

const after = await User.countDocuments({ reset_token: { $ne: null } });

console.log({ before, after });
```

#### **Why not use instance models here**

Because this is:

* set-based
* operator-driven
* not form-backed
* not about one document at a time

This is the exact territory where the collection-facing static surface is stronger.

---

### **13. End-to-End Pattern: Live Observation Flow**

`Model` does not emit lifecycle hooks, so live observation should be built around `watch()`.

```js picker
const stream = User.watch();

stream.on("change", (change) => {
  console.log("User collection changed:", change);
});

stream.on("error", (err) => {
  console.error("User stream error:", err);
});
```

#### **When this is appropriate**

* diagnostics
* audit pipelines
* reactive background workers
* sync systems

#### **When it is not**

As a substitute for in-process model hooks such as “afterSave,” because those hooks do not exist in `model.js`.

---

### **14. Choosing Between Similar APIs**

A recurring problem in application code is selecting the wrong method because the names look close. This table is designed to reduce that mistake.

| Goal                             | Prefer                                          | Avoid when…                                        | Reason                                      |
| -------------------------------- | ----------------------------------------------- | -------------------------------------------------- | ------------------------------------------- |
| one hydrated model by id         | `findById(id)` or `find(idStringOrObjectId)`    | `findOne({ _id: id })` if you want hydration       | raw `findOne()` stays raw                   |
| raw cursor                       | `find(filterObject)`                            | `find(idString)`                                   | string overload enters hydrated lookup mode |
| one raw doc                      | `findOne(filter)`                               | `first()` when you do not need hydration           | raw path is simpler                         |
| broad validated save             | instance `save()`                               | raw update helpers when validation/defaults matter | only instance path validates                |
| partial/update-operator write    | `updateOne()` / `updateMany()`                  | instance `save()`                                  | `save()` only builds broad `$set`           |
| one relation result              | relation helper + `.first()`                    | bare `hasOne()`                                    | relation methods return builders            |
| response output                  | `toJSON()` / `toObject()`                       | raw `_doc` if hidden/appends matter                | serialization rules live there              |
| metadata from atomic op          | raw `findOneAndUpdate()` / `findOneAndDelete()` | hydrated model variants                            | hydrated variants can wrap envelopes        |
| cross-document maintenance job   | static raw methods / builder writes             | per-instance `save()` loops                        | set-based paths are clearer and cheaper     |
| lower-level collection signature | `native()`                                      | model-narrowed wrappers                            | model class omits some collection arguments |

---

### **15. Anti-Pattern Matrix**

| Anti-pattern                                                            | Why it is risky                                  | Better alternative                           |
| ----------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------- |
| passing `req.body` directly into `fill()` or `create()`                 | no guarded/fillable protection                   | explicit field whitelist                     |
| assuming `save()` removes deleted local fields                          | no `$unset` generation                           | raw update operator                          |
| assuming relation helpers return loaded models                          | most return builders                             | execute with `get()` / `first()`             |
| sharing one builder across multiple branches                            | builder is mutable                               | create fresh builders                        |
| relying on auto-registration only for polymorphism                      | resets and aliases become fragile                | explicit boot-time registration              |
| using hydrated atomic helpers with metadata requests                    | envelope may be wrapped as a model               | use raw atomic helper                        |
| using `paginate()` / `lazy()` on aggregation-backed relations           | pipeline may be ignored                          | use `get()` / `first()` on those builders    |
| using `toJSON()` as a storage representation                            | serialization rules are output-oriented          | keep write documents explicit                |
| using `bulkWrite()` as if it were a true high-throughput bulk primitive | current implementation is sequential client-side | reserve it for convenience                   |
| assuming static/raw writes apply schema rules                           | they bypass validation                           | validate separately or use instance `save()` |

---

### **16. Advanced Recipes**

#### **16.1 Hydrated detail page with related records**

```js picker
const user = await User.findById(userId);

if (!user) {
  return null;
}

const posts = await user
  .hasMany(Post, "author_id")
  .orderBy("_id", "desc")
  .get();

return {
  user: user.toJSON(),
  posts: posts.map(post => post.toJSON()),
};
```

#### **16.2 Safe status transition with precise operator update**

```js picker
await Order.updateOne(
  { _id: orderId, status: "pending" },
  { $set: { status: "paid" } }
);
```

#### **16.3 Relation-scoped lookup by id**

```js picker
const post = await user
  .hasMany(Post, "author_id")
  .find(postId);
```

This keeps the relation filter and `_id` lookup together.

#### **16.4 Polymorphic parent resolution with explicit setup**

```js picker
Model.register(Post);
Model.register(Video);

const comment = await Comment.findById(commentId);
const parent = await comment?.morphTo("commentable");
```

#### **16.5 Serialize partial models carefully**

```js picker
const users = await User
  .query()
  .select("email", "first_name", "last_name")
  .get();

const payload = users.map(u => u.toJSON());
```

Only serialize partial models when the appended fields and hidden-field rules still make sense with the selected columns.

#### **16.6 Use raw static helper for cheap existence check**

```js picker
const hasAdmins = await User.exists({ role: "admin" });
```

Prefer this over a hydrated first-read when you only need a boolean.

#### **16.7 Use `native()` for narrowed signatures**

```js picker
const indexes = await User.native().listIndexes({ maxTimeMS: 1000 });
```

#### **16.8 Test reset with explicit registry rebuild**

```js picker
Model.clearCaches({ global: true });

Model.register(User);
Model.register(Post);
Model.register(Comment);
```

---

### **17. Decision Checklist**

When deciding how to implement a feature with `Model`, this checklist matches the real code well.

#### **Choose instance `save()` when all of these are true**

* one document is the focus
* schema validation/defaults should apply
* a broad `$set` update is acceptable
* lifecycle hooks are not required

#### **Choose a query builder when all of these are true**

* you are reading, filtering, sorting, or traversing relations
* hydrated models are useful afterward
* mutable query state is acceptable
* the builder is not an aggregation-backed case that later needs `paginate()`/`lazy()`

#### **Choose static/raw methods when all of these are true**

* you need direct operators or maintenance-style writes
* validation is either unnecessary or already handled elsewhere
* you want collection management or diagnostics
* raw return shapes are acceptable

#### **Choose `native()` when all of these are true**

* the model wrapper narrows a method signature you need
* you still want the resolved RawMongo collection
* you understand that lower-layer behavior stays the same

---

### **18. Summary**

The most reliable way to use `Model` is to assign each part of the API a clear role:

* **instance methods** for simple validated document workflows
* **query builders** for expressive hydrated reads
* **relation helpers** as query starters
* **static/raw methods** for precise writes and collection operations
* **`native()`** for method-surface escape hatches

The anti-patterns are just the inverse of that:

* do not expect `save()` to behave like a diff engine
* do not expect relations to preload themselves
* do not expect builder objects to be immutable
* do not expect serialization rules to behave like storage rules
* do not expect all low-level options to be forwarded uniformly

That design is consistent with the actual source and is the safest basis for production usage.


