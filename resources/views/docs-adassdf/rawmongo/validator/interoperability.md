---
title: Interoperability
description: CHAPTER 10 — Interoperability & Validator-Aware vs Raw Operations
section: rawmongo-validator
docPath: rawmongo/validator
category: Interoperability
sourceFile: src/rawmongo/driver/validator.js
# tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Why this chapter matters**

`Validator` is exported beside `Model`, `Mongo`, and `QueryBuilder`, but RawMongo does **not** treat validation as a package-wide automatic behavior. In the source, automatic schema validation happens on a narrow ORM path: direct `Validator.validate(...)`, `Model` instance `validate()`, and `Model` instance `save()` / static `create()` when the model has a truthy `schema`. Many other entry points either bypass `Validator` entirely or only **hydrate** model instances without validating them. Understanding that boundary is the difference between a validated write path and a raw driver-style write path.

> **Warning**
>
> In RawMongo, “model-like” does **not** automatically mean “validated.” Validation is entry-point-specific, not global. `Validator` awareness must be chosen by the path you use.

---

### **2. At-a-glance execution matrix**

| Entry point                                                           | What it does                                                                       | Calls `Validator` automatically? | Notes                                          |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------- | ---------------------------------------------- |
| `Validator.validate(doc, schema)`                                     | Validates a plain document and applies defaults                                    | ✅ Yes                            | Direct validation API                          |
| `instance.validate()`                                                 | Reads `this.constructor.schema` and replaces `this._doc` with the validated result | ✅ Yes                            | ORM document validation                        |
| `instance.save()`                                                     | Calls `this.validate()` before insert/update                                       | ✅ Yes                            | Full validated ORM save path                   |
| `Model.create(attributes)`                                            | Instantiates a model and then calls `save()`                                       | ✅ Yes                            | Validated create path                          |
| `Model.insertOne(...)`, `updateOne(...)`, `deleteOne(...)`, etc.      | Static raw collection pass-throughs                                                | ❌ No                             | Driver-style behavior                          |
| `Model.native()`                                                      | Returns the raw driver `Collection`                                                | ❌ No                             | Explicit escape hatch                          |
| `Model.query()` / `QueryBuilder`                                      | Fluent query and write API                                                         | ❌ No                             | Reads may hydrate; writes stay raw             |
| `new Mongo(name)` / `Mongo.collection(name)` / `Mongo.get(name)`      | Returns a raw driver `Collection`                                                  | ❌ No                             | Factory around `client.db().collection()`      |
| `Collection.insertOne(...)`, `updateOne(...)`, `deleteOne(...)`, etc. | Raw driver collection operations                                                   | ❌ No                             | No schema validation layer                     |
| `Collection.validate(options)`                                        | Sends MongoDB’s collection `validate` command                                      | ❌ No                             | Storage validation command, not ORM validation |
| `Model.validate(options)` **static**                                  | Forwards to collection `validate`                                                  | ❌ No                             | Different API than `instance.validate()`       |
| `Admin.validateCollection(name, options)`                             | Runs the database `validate` command for a collection                              | ❌ No                             | Admin/database validation command              |

This split is visible directly in the implementation of the package exports, the `Model` instance validation/save path, the static raw pass-throughs, the `Mongo` factory, the `QueryBuilder` write methods, and the driver `Collection` APIs.

---

### **3. The only automatic validation pipeline**

The automatic pipeline is short and explicit:

```text picker
attributes/document
      |
      v
new ModelSubclass(data)
      |
      v
instance.save()
      |
      v
instance.validate()
      |
      v
Validator.validate(this._doc, this.constructor.schema)
      |
      v
this._doc replaced with validated result
      |
      v
raw collection insertOne(...) or updateOne(...)
```

The source proves each step:

* `Model.create(attributes)` constructs an instance and awaits `instance.save(...)`
* `save()` begins with `this.validate()`
* `validate()` reads `this.constructor.schema`
* if `schema` is truthy, it assigns `this._doc = Validator.validate(this._doc, schema)`

#### **3.1 The schema hook that drives it**

`Model.schema` defaults to `null`, so models are schemaless unless a subclass overrides it. `Model.defaults` also defaults to `null`, but the instance validation path does **not** read that property; it reads `schema` only. That means validator defaults must live inside schema rules, not in `Model.defaults`.

##### **Minimal validated model path**

```js picker
import { Model } from '#rawmongo';

class User extends Model {
  static get schema() {
    return {
      name: { type: String, required: true },
      role: { type: String, default: 'user' },
    };
  }
}

const user = new User({ name: 'Ada' });
await user.save();
```

In that path, `role` is applied by `Validator`, because `save()` triggers `instance.validate()` first.

---

### **4. Raw paths that bypass `Validator`**

The most important interoperability fact is this: **many writes in RawMongo are intentionally raw**.

#### **4.1 Static `Model` pass-throughs are raw**

`Model` exposes a long list of static methods that forward directly to `_collection()` without calling `instance.validate()` or `Validator.validate(...)`. That includes `insertOne`, `insertMany`, `findOne`, `countDocuments`, `aggregate`, `updateOne`, `updateMany`, `replaceOne`, `findOneAndUpdate`, `findOneAndReplace`, `deleteOne`, `deleteMany`, and `findOneAndDelete`. These are explicitly labeled in the source as native-driver pass-throughs or raw atomic helpers.

##### **Example: raw bypass through `Model.updateOne()`**

```js picker
await User.updateOne(
  { _id: userId },
  { $set: { role: 'admin' } }
);
```

That update goes straight to the underlying collection method. It does **not** run model instance validation first.

#### **4.2 `Model.native()` is the explicit escape hatch**

`Model.native()` returns the raw driver `Collection` for that model class. It exists as a public escape hatch, not as a validator-aware API.

```js picker
const users = User.native();
await users.insertOne({ anything: true });
```

That is a deliberate bypass of the ORM validation path.

#### **4.3 `Mongo` is a raw collection factory**

`new Mongo(collectionName, options)` resolves a client and database, then **returns** `client.db(dbName).collection(collectionName)`. `Mongo.collection(...)` and `Mongo.get(...)` are aliases for that same raw collection behavior, and `Mongo.table(name)` simply takes that collection and calls `.table()` to get a `QueryBuilder`. No part of this factory injects `Validator`.

```js picker
const users = Mongo.collection('users');
await users.insertOne({ name: 'Ada' });
```

This is raw driver collection usage by design.

#### **4.4 Driver `Collection` methods are raw CRUD**

The driver collection implements native-style CRUD and command methods such as `insertOne`, `insertMany`, `updateOne`, `updateMany`, `replaceOne`, `deleteOne`, and `deleteMany`. These build and execute MongoDB commands directly; they are not schema-aware ORM operations.

---

### **5. `QueryBuilder` can hydrate models without validating them**

This is the second major interoperability boundary.

`Model.query()` constructs a `QueryBuilder` with the model’s raw collection handle and the model class. `QueryBuilder.get()` runs the underlying collection query and then hydrates results into model instances using `_hydrateMany(...)` or `new MC(doc)` when `modelClass` exists. That is **hydration**, not schema validation. No `validate()` call appears in that read path.

#### **5.1 Reads**

```js picker
const user = await User.query()
  .where('_id', id)
  .first();
```

This can return a hydrated `User` instance, but the returned document was not re-validated during hydration. It was wrapped, not passed through `Validator.validate(...)`.

#### **5.2 Builder writes**

`QueryBuilder.insert`, `update`, `delete`, `increment`, and `decrement` go straight to collection methods. They never call `Validator`.

```js picker
await User.query()
  .where('active', false)
  .update({ role: 'archived' });
```

That is a raw builder-driven update, not a validated model save.

#### **5.3 Atomic passthrough helpers**

`QueryBuilder.findOneAndUpdate(...)` and `findOneAndDelete(...)` call the underlying collection methods and, if `modelClass` exists, wrap the returned document in `new this.modelClass(result)`. Again, that is hydration only; no validator call appears in those methods.

> **Note**
>
> “Hydrated model instance” and “validated model document” are different states in RawMongo. The source only guarantees validation on the explicit validator-aware path.

---

### **6. Name collisions: `validate` does not always mean the same thing**

RawMongo uses the word `validate` in multiple layers, and they are not equivalent.

| API                                       | Meaning                                                                 | Validator-aware? |
| ----------------------------------------- | ----------------------------------------------------------------------- | ---------------- |
| `instance.validate()`                     | ORM document validation using `Validator` and `this.constructor.schema` | ✅ Yes            |
| `Collection.validate(options)`            | MongoDB collection `validate` command                                   | ❌ No             |
| `Model.validate(options)` **static**      | Forwards to `Collection.validate(options)`                              | ❌ No             |
| `Admin.validateCollection(name, options)` | Database/admin validate command for a collection                        | ❌ No             |

The source makes this distinction explicit: instance `validate()` assigns `this._doc = Validator.validate(...)`, while static `Model.validate(options)` returns `this._collection().validate(options)`, and `Collection.validate(options)` builds a MongoDB `validate` command. `Admin.validateCollection(...)` does the same at the admin/database helper layer.

> **Warning**
>
> `user.validate()` and `User.validate()` are different APIs with different purposes.

---

### **7. Decision guide**

#### **7.1 Choose the validator-aware path when**

| Need                                               | Preferred path                                           | Why                                                       |
| -------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------- |
| Full-document schema validation before persistence | `new Model(data)` → `save()`                             | Runs `Validator` automatically                            |
| Schema defaults applied before write               | `save()` or `create()`                                   | Instance validation rewrites `_doc` with defaults         |
| Manual validation outside models                   | `Validator.validate(doc, schema)`                        | Smallest explicit validation surface                      |
| Preflight validation before using a raw write API  | `Validator.validate(...)` then `insertOne` / `updateOne` | Lets you keep raw writes but still validate intentionally |

These are the only paths where schema defaults and validation rules are guaranteed to run by source-defined behavior.

#### **7.2 Choose the raw path when**

| Need                                               | Preferred path                                                                                   | Why                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Driver-faithful CRUD without ORM validation        | `Mongo.collection(...)` or `Model.native()`                                                      | Returns raw collection behavior                                     |
| Partial updates without full-document validation   | `Model.updateOne(...)`, `QueryBuilder.update(...)`, or `Collection.updateOne(...)`               | Avoids model save semantics                                         |
| Bulk or utility-style write helpers                | `Collection.bulkWrite(...)`, builder write ops, raw collection methods                           | No validator layer is inserted                                      |
| Storage diagnostics or collection integrity checks | `Collection.validate(...)`, `Model.validate(options)` static, or `Admin.validateCollection(...)` | These are database validation commands, not ORM document validation |

These paths are useful precisely because they do **not** force the validator into every operation.

---

### **8. Practical interoperability recipes**

#### **8.1 Validated ORM write**

```js picker
import { Model } from '#rawmongo';

class User extends Model {
  static get schema() {
    return {
      name: { type: String, required: true },
      role: { type: String, default: 'user' },
    };
  }
}

const user = new User({ name: 'Ada' });
await user.save();
```

This uses the automatic validation pipeline: `save()` → `validate()` → `Validator.validate(...)`.

#### **8.2 Manual validation, then raw insert**

```js picker
import { Validator } from '#rawmongo';

const doc = Validator.validate(
  { name: 'Ada' },
  User.schema
);

await User.insertOne(doc);
```

This is the correct pattern when you want raw `insertOne(...)` behavior but still want the schema/default pass performed explicitly first. `User.insertOne(...)` alone does not validate for you.

#### **8.3 Intentional partial-update bypass**

```js picker
await User.updateOne(
  { _id: userId },
  { $set: { lastLoginAt: new Date() } }
);
```

This is useful when you want a narrow raw update and do **not** want a full-document ORM validation/save cycle. The method is a direct collection pass-through.

#### **8.4 Hydrated read without re-validation**

```js picker
const user = await User.query()
  .where('_id', userId)
  .first();
```

This may return a `User` instance, but it got there by query hydration, not by `Validator.validate(...)`. Reads through `QueryBuilder` hydrate model instances when `modelClass` is present.

#### **8.5 Raw collection access through `Mongo`**

```js picker
const users = Mongo.collection('users');
await users.insertOne({ name: 'Ada' });
```

That path returns the raw driver `Collection` immediately. It is not schema-aware by itself.

---

### **9. Bootstrap does not change the boundary**

`MongoClient.connect()` auto-wires `Model` and `Mongo` to the connected client and sets the default database name. That makes model saves and `Mongo.collection(...)` convenient after connection, but it does **not** change which methods actually invoke `Validator`. Auto-wiring solves client/db setup, not validation semantics.

```text picker
MongoClient.connect()
   |
   +--> Model.setClient(this)
   +--> Mongo.setClient(this)
   +--> Model._dbName = defaultDb
   +--> Mongo.setDbName(defaultDb)
```

After that setup:

* `user.save()` is still validator-aware
* `User.updateOne(...)` is still raw
* `Mongo.collection('users')` is still raw
* `User.query().first()` can still hydrate without validating

---

### **10. Final operational rule**

The cleanest mental model is:

```text picker
Validator-aware:
  Validator.validate(...)
  instance.validate()
  instance.save()
  Model.create(...)

Raw / bypass:
  Model.native()
  Model.insertOne/updateOne/...
  QueryBuilder writes
  Mongo.collection()/get()/new Mongo()
  Collection CRUD
  Collection.validate / Model.validate(options) static / Admin.validateCollection
```

RawMongo gives you both layers on purpose. Use the validator-aware path when you want schema defaults and document checks. Use the raw path when you want direct driver behavior, partial updates, administrative commands, or collection-level operations without ORM mediation.
