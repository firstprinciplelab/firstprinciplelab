---
title: Hydration
description: CHAPTER 15 — Hydration, Accessors, Serialization, and Instance Lifecycle After a Query
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/hydration
category: Hydration
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---
*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Exists**

Most chapters about `QueryBuilder` focus on how to *build* a query. This chapter focuses on the other half of real application work:

**What do you actually get back after a builder query runs, and what can you safely do with that result afterward?**

That matters because a model-backed builder does not just return “some object.” It returns instances created through `Model`’s constructor, accessor system, serialization rules, and instance CRUD methods. Those instance behaviors can change how `value()`, `pluck()`, `toJSON()`, `save()`, `delete()`, and even polymorphic registration behave after a query succeeds.

---

### **2. Return Shapes After Execution**

#### **2.1 Result-type matrix**

| Builder origin + terminal                                                      | Returned value                          | Hydrated into model instances? | Getter-aware scalar extraction? |
| ------------------------------------------------------------------------------ | --------------------------------------- | -----------------------------: | ------------------------------: |
| `collection.table().get()`                                                     | `Array<plain document>`                 |                             No |                              No |
| `Model.query().get()`                                                          | `Array<Model>`                          |                            Yes |                             n/a |
| `collection.table().first()`                                                   | plain document or `null`                |                             No |                              No |
| `Model.query().first()`                                                        | model instance or `null`                |                            Yes |                             n/a |
| `collection.table().find(id)`                                                  | plain document or `null`                |                             No |                              No |
| `Model.query().find(id)`                                                       | model instance or `null`                |                            Yes |                             n/a |
| `collection.table().paginate()`                                                | `{ data: Array<plain document>, meta }` |                             No |                              No |
| `Model.query().paginate()`                                                     | `{ data: Array<Model>, meta }`          |                            Yes |                             n/a |
| `collection.table().chunk()` / `lazy()`                                        | plain documents                         |                             No |                              No |
| `Model.query().chunk()` / `lazy()`                                             | model instances                         |                            Yes |                             n/a |
| `collection.table().value('x')`                                                | scalar or `null`                        |                             No |                              No |
| `Model.query().value('x')`                                                     | scalar or `null`                        |                Indirectly, yes |                             Yes |
| `collection.table().pluck('x')`                                                | `Array<any>`                            |                             No |                              No |
| `Model.query().pluck('x')`                                                     | `Array<any>`                            |                Indirectly, yes |                             Yes |
| `Model.query().findOneAndUpdate(...)` via builder                              | model instance or wrapped result        |                            Yes |                             n/a |
| builder write helpers (`insert`, `update`, `delete`, `increment`, `decrement`) | collection write result                 |                             No |                              No |

The key point is simple: **hydration depends on how the builder was created**, not on the method name alone. `Model.query()` injects the model class into `QueryBuilder`, while `Collection.table()` does not.

---

### **3. How Hydration Actually Happens**

#### **3.1 `get()` is the main hydration path**

When `QueryBuilder.get()` finishes loading raw results, it checks:

1. whether `modelClass` exists
2. whether the raw result is an array

If both are true, it hydrates with this preference order:

1. `modelClass._hydrateMany(rawResults)` if that method exists
2. `rawResults.map((doc) => new modelClass(doc))`

Because `Model` implements `_hydrateMany(docs)`, model-backed `get()` calls use the bulk hydration path.

#### **3.2 Other terminals do not all hydrate the same way**

| Method                                 | Hydration path                                             |
| -------------------------------------- | ---------------------------------------------------------- |
| `get()`                                | prefers `_hydrateMany()`                                   |
| `first()` / `find()` / `firstOrFail()` | use `get()` first, so same hydration path                  |
| `paginate()`                           | `results.map(d => new this.modelClass(d))`                 |
| `chunk()`                              | `new this.modelClass(doc)` per document                    |
| `lazy()`                               | `new this.modelClass(doc)` per document                    |
| `chunkById()`                          | uses `get()` repeatedly, so same hydration path as `get()` |
| builder atomics                        | `new this.modelClass(result)` when truthy                  |

So hydration exists across several paths, but it is not implemented uniformly.

> **Note**
> `paginate()`, `chunk()`, and `lazy()` hydrate models, but they do not use `Model._hydrateMany()`.

---

#### **3.3 Cache comes before hydration**

For cache-aware reads, `get()` does this in order:

1. build `performQuery()`
2. optionally run `cacheEngine.getOrFetch(key, performQuery, ttl)`
3. receive `rawResults`
4. hydrate `rawResults` into models

That means the builder’s cache path stores and retrieves **raw query results**, not already-hydrated model instances.

##### **Why that matters**

* hydration still runs after a cache hit
* model constructor side effects still happen after a cache hit
* accessor behavior still belongs to the model layer, not to the cache layer

> **Tip**
> Think of builder caching as caching database output, not caching live model objects.

---

#### **3.4 What hydration does *not* do**

Hydration in this codebase is intentionally lightweight.

When a builder creates `new Model(doc)` or calls `_hydrateMany(docs)`, it does **not** automatically:

* validate the document
* apply schema defaults
* run `toJSON()` transforms
* remove hidden fields
* append computed fields
* clone the document deeply

That is because `Model`’s constructor only stores the incoming data and mirrors `_id`. Validation and default application happen later through `validate()` inside `save()`.

> **Warning**
> A builder-backed read returns stored data **as-is**. It does not re-run schema validation on the way out.

---

### **4. What a Builder-Returned Model Instance Actually Contains**

#### **4.1 Constructor behavior**

`Model`’s constructor does two direct things:

```js picker
this._doc = data;
this._id = data?._id ?? null;
```

So a hydrated model instance is fundamentally a wrapper around the raw document object.

##### **Practical meaning**

* `_doc` is the backing state
* `_id` is a mirror, not a separate source of truth
* if `_doc._id` is missing, `_id` becomes `null`

That matters later for `save()` and `delete()`.

---

#### **4.2 Opportunistic polymorphic registration**

The constructor also auto-registers the model class once for polymorphic lookups:

* only for real subclasses, not the base `Model`
* keyed by class name
* only the first time that class is instantiated

That means a successful builder hydration can also prime the model registry used by polymorphic relations like `morphTo()`.

> **Note**
> Query results can affect the polymorphic registry indirectly because model construction performs opportunistic registration.

---

### **5. Accessors, Mutators, and Scalar Helpers**

#### **5.1 Instance accessors on hydrated results**

Hydrated model instances support:

* `get(key)`
* `set(key, value)`
* `fill(attributes)`
* `toJSON()`
* `toObject()`
* `save()`
* `delete()`

`get(key)` checks for an accessor method named like:

```js picker
getFullNameAttribute()
```

for the field `full_name`.

`set(key, value)` checks for a mutator method named like:

```js picker
setPasswordAttribute()
```

for the field `password`.

The lookup metadata for these accessors and mutators is cached per subclass.

##### **Example**

```js picker
class User extends Model {
  getFullNameAttribute() {
    return `${this._doc.first_name} ${this._doc.last_name}`;
  }
}

const user = await User.query().first();
console.log(user.get('full_name'));
```

---

#### **5.2 `value()` and `pluck()` are getter-aware on model-backed builders**

Builder `value(column)` and `pluck(column)` do something important:

* if the returned item exposes `get()`, they use `doc.get(column)`
* otherwise they use direct property access `doc[column]`

That means model-backed builders can apply accessors during scalar extraction.

##### **Example**

```js picker
class User extends Model {
  getDisplayNameAttribute() {
    return this._doc.nickname || this._doc.name;
  }
}

const names = await User.query().pluck('display_name');
```

This is accessor-aware because the builder sees model instances and calls `get('display_name')`.

---

#### **5.3 But projection still controls what raw data is available**

`value(column)` and `pluck(column)` both call `select(column)` first. That means they narrow the projection before execution.

This creates an important operational constraint:

* the accessor may run
* but it only has access to whatever fields survived projection

##### **Example**

```js picker
class User extends Model {
  getFullNameAttribute() {
    return `${this._doc.first_name} ${this._doc.last_name}`;
  }
}

const fullName = await User.query().value('full_name');
```

The code allows the accessor to run, but the builder also projected only `full_name`. If the backing fields `first_name` and `last_name` were not loaded, the accessor only sees what is present in `_doc`.

> **Warning**
> Getter-aware `value()` and `pluck()` are not magic. Projection still matters.

##### **Safer pattern for accessor-backed virtuals**

```js picker
const user = await User
  .query()
  .select('first_name', 'last_name')
  .first();

const fullName = user?.get('full_name');
```

---

#### **5.4 Raw collection builders do not get this accessor path**

When the builder came from `Collection.table()` or `Mongo.table(name)`, results are plain documents, so `value()` and `pluck()` fall back to direct property lookup.

That is why builder `pluck('profile.email')` behaves differently depending on whether the builder is model-backed and whether the result object exposes `get()`.

---

### **6. Serialization After a Query**

#### **6.1 `toJSON()` behavior**

A hydrated model does **not** automatically serialize itself when returned from the builder. Serialization only happens when you explicitly call `toJSON()` or `toObject()`.

`toJSON()` behaves like this:

1. read `this.constructor.appends || []`
2. read `this.constructor.hidden || []`
3. if both arrays are empty, return a shallow clone of `_doc`
4. otherwise:

   * start with a shallow clone of `_doc`
   * append computed fields via `this.get(field)`
   * remove hidden fields

##### **Example**

```js picker
class User extends Model {
  static appends = ['display_name'];
  static hidden = ['password'];

  getDisplayNameAttribute() {
    return this._doc.nickname || this._doc.name;
  }
}

const user = await User.query().first();
console.log(user.toJSON());
```

##### **What this means**

* appends are serialization-time additions, not hydration-time additions
* hidden fields are serialization-time removals, not query-time projection rules
* `_doc` itself still contains the original loaded fields unless you changed it

---

#### **6.2 `toObject()` is just an alias**

`toObject()` simply returns `this.toJSON()`.

Use it when you want a plain object semantically, but there is no different implementation path.

---

#### **6.3 Raw documents do not get model serialization rules**

If you ran:

```js picker
const row = await collection.table().first();
```

then `row` is just a document. There is no `toJSON()` behavior from `Model`, no appends, and no hidden-field trimming beyond whatever projection you explicitly asked for.

> **Tip**
> Hidden/appended behavior belongs to model instances, not to builder reads in general.

---

### **7. Saving and Deleting Builder-Returned Models**

#### **7.1 `save()` decides update vs insert using `_id` presence**

This is one of the most important downstream behaviors after hydration.

`Model.save()` does this:

1. `validate()`
2. get collection with `_getCollection()`
3. if `doc._id` exists:

   * build a `$set` object from every field except `_id`
   * call `updateOne({ _id }, { $set: set }, options)`
4. otherwise:

   * call `insertOne(doc, options)`
   * copy `insertedId` back onto `_doc._id` and `_id`

There is no separate “loaded from database” flag. The decision is entirely based on whether `_doc._id` exists.

> **Warning**
> A hydrated model without `_id` is treated as a new record on `save()`.

---

#### **7.2 Why projection and aggregation shape matter for later saves**

Because the model constructor sets `_id` from `data?._id ?? null`, any read path that removes `_id` changes future instance CRUD behavior.

##### **Examples of risky reads**

```js picker
const user = await User
  .query()
  .project({ name: 1, _id: 0 })
  .first();
```

or any aggregation result that does not include `_id`.

In those cases:

* `user._id` becomes `null`
* `user.save()` follows the insert path
* `user.delete()` becomes a no-op because it returns early when no `_id` exists

This is a direct consequence of the constructor and instance CRUD implementation.

> **Warning**
> Do not call `save()` or `delete()` on partially projected or aggregation-shaped models unless you are certain `_id` is present and meaningful.

---

#### **7.3 `delete()` is `_id`-only**

`Model.delete()`:

1. reads `const id = this._doc?._id`
2. returns immediately if no id exists
3. otherwise calls `deleteOne({ _id: id }, options)`

There is no fallback deletion rule based on other fields.

That makes `_id` preservation just as important for instance deletion as for instance save.

---

#### **7.4 Validation happens on write, not on read**

A builder-returned model can be modified and saved:

```js picker
const user = await User.query().first();
user.set('name', 'Ava');
await user.save();
```

On `save()`, validation runs through `validate()`, which in turn calls `Validator.validate(...)` only when `schema` exists.

So the safe mental model is:

* query-time hydration = lightweight wrapping
* save-time persistence = validation + update/insert decision

---

### **8. Practical Recipes**

#### **8.1 Read hydrated models and use accessors**

```js picker
class User extends Model {
  getDisplayNameAttribute() {
    return this._doc.nickname || this._doc.name;
  }
}

const users = await User.query().where('active', true).get();

for (const user of users) {
  console.log(user.get('display_name'));
}
```

Use this when computed fields belong in your domain model, not in ad hoc query code.

---

#### **8.2 Serialize a builder-returned model for an API response**

```js picker
class User extends Model {
  static hidden = ['password'];
  static appends = ['display_name'];

  getDisplayNameAttribute() {
    return this._doc.nickname || this._doc.name;
  }
}

const user = await User.query().first();
return user?.toJSON();
```

Use this when you want response-oriented shaping after a hydrated read.

---

#### **8.3 Modify and save a hydrated model**

```js picker
const user = await User.query().where('email', 'a@example.com').first();

user.set('active', true);
await user.save();
```

This uses builder hydration for the read, then instance CRUD for the write.

---

#### **8.4 Avoid accessor starvation in `value()`**

```js picker
const user = await User
  .query()
  .select('first_name', 'last_name')
  .first();

const fullName = user?.get('full_name');
```

Prefer this over `value('full_name')` when the accessor depends on backing fields.

---

#### **8.5 Safe projected read that will not be saved later**

```js picker
const summary = await User
  .query()
  .project({ name: 1, email: 1, _id: 0 })
  .first();

console.log(summary?.toJSON?.() ?? summary);
```

Use projection like this for read-only summaries, not for models you plan to persist later.

---

### **9. Operator’s Checklist for Builder-Returned Models**

| Question                                                           | Safe answer                                        |
| ------------------------------------------------------------------ | -------------------------------------------------- |
| Does hydration validate data?                                      | No                                                 |
| Do defaults get applied on reads?                                  | No                                                 |
| Are hidden fields removed automatically?                           | No, only during `toJSON()` / `toObject()`          |
| Are appends added automatically?                                   | No, only during `toJSON()` / `toObject()`          |
| Can `value()` / `pluck()` use accessors?                           | Yes, on model-backed builders                      |
| Does projection still matter for accessors?                        | Yes                                                |
| Can a projected model without `_id` be safely saved?               | No                                                 |
| Can a projected model without `_id` be deleted?                    | No                                                 |
| Are cache hits returned as live model instances from cache?        | No, raw results are hydrated after cache retrieval |
| Can hydrated query results auto-register models for morph lookups? | Yes, via the constructor                           |

---

### **10. Chapter Summary**

A model-backed `QueryBuilder` result is not just “data from MongoDB.” It is a `Model` instance with real downstream behavior:

* hydration wraps raw documents but does **not** validate or normalize them
* accessor and mutator logic becomes available immediately
* `value()` and `pluck()` can become getter-aware on model-backed builders
* serialization rules only apply when you call `toJSON()` or `toObject()`
* instance `save()` and `delete()` depend entirely on whether `_id` is present
* projection and aggregation shape can therefore change later instance lifecycle behavior in important ways

That is the safest way to think about builder-backed models in RawMongo: they are lightweight hydrated wrappers first, and only become validated persistence objects again when you explicitly use instance write APIs.