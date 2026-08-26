---
title: Persistence Lifecycle
description: CHAPTER 3 — Validation, Persistence Lifecycle, and Hydration Boundaries
section: rawmongo-model
docPath: rawmongo/model
category: Persistence Lifecycle
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---


*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter explains what actually happens when a `Model` instance is validated, inserted, updated, deleted, serialized, or hydrated back from the database. The focus here is runtime truth: which paths mutate `_doc`, which paths hydrate model instances, which paths stay raw, and which convenience APIs do **not** do what a full ORM might normally do.   

### **1. Persistence Lifecycle at a Glance**

At runtime, `Model` persistence is very small and explicit:

```text picker
new User(data)
   │
   ├─ constructor stores _doc by reference
   ├─ _id mirror = data?._id ?? null
   ▼
user.save(options)
   │
   ├─ validate()
   │   └─ if schema exists: _doc = Validator.validate(_doc, schema)
   │
   ├─ if _doc._id is truthy
   │   └─ updateOne({ _id }, { $set: all enumerable non-_id fields }, options)
   │
   └─ else
       └─ insertOne(_doc, options) → on success sync _doc._id and this._id
```

`create(attributes, options)` is only a thin wrapper around `new this(attributes)` plus `await instance.save(options)`. `delete(options)` is similarly small: it reads `this._doc._id`, returns early if that value is falsy, and otherwise calls `deleteOne({ _id: id }, options)`. 

| Step          | Method                         | What it does                                                          | Returns             | Chainable?     |
| ------------- | ------------------------------ | --------------------------------------------------------------------- | ------------------- | -------------- |
| construct     | `new Model(data)`              | wraps input document in `_doc`                                        | instance            | not applicable |
| validate      | `instance.validate()`          | applies schema validation/defaults if `schema` exists                 | `void`              | no             |
| create        | `Model.create(attrs, options)` | instantiate + save                                                    | `Promise<instance>` | no             |
| insert/update | `instance.save(options)`       | insert when `_id` is absent/truthy-false, update when `_id` is truthy | `Promise<this>`     | yes            |
| delete        | `instance.delete(options)`     | delete by current `_doc._id`                                          | `Promise<void>`     | no             |

The table above is the full persistence lifecycle implemented by `model.js`; there are no hooks, dirty-state trackers, optimistic locks, automatic timestamps, or post-write refreshes layered on top. 

---

### **2. Validation Mechanics**

#### **2.1 What `instance.validate()` really does**

Instance validation is optional and schema-driven. `validate()` reads `this.constructor.schema`, and only when that value is truthy does it replace `this._doc` with `Validator.validate(this._doc, schema)`. If no schema exists, `validate()` does nothing. `Model.defaults` exists as a static getter on the class, but the instance validation and persistence flow do not read it. Defaults that actually apply during `save()` come from `rule.default` inside `schema`. ✅ Confirmed.   

> **Note**
> Because `Validator.validate()` returns the original `doc` unchanged when no schema is provided, `_doc` stays on its original constructor input reference in the schemaless path. When a schema is present, `Validator.validate()` creates a **shallow clone** and `Model.validate()` swaps `_doc` to that clone. Nested objects and arrays are therefore still shared by reference.  

#### **2.2 Supported validation rules**

`Validator` is intentionally small. It supports defaults, required checks, type checks for a fixed set of constructors, enum checks, numeric min/max, and string regex matching. It does **not** coerce values and does **not** remove unknown fields.  

| Rule / behavior                          | Supported? | Runtime behavior                                        |
| ---------------------------------------- | ---------- | ------------------------------------------------------- |
| `default`                                | ✅          | applies only when current value is strictly `undefined` |
| `required`                               | ✅          | fails on `undefined`, `null`, or empty string           |
| `type: String`                           | ✅          | requires `typeof value === "string"`                    |
| `type: Number`                           | ✅          | requires `typeof value === "number"`                    |
| `type: Boolean`                          | ✅          | requires `typeof value === "boolean"`                   |
| `type: Date`                             | ✅          | requires `value instanceof Date`                        |
| `type: Array`                            | ✅          | requires `Array.isArray(value)`                         |
| `type: ObjectId`                         | ✅          | requires `ObjectId.isValid(value)`                      |
| `enum`                                   | ✅          | requires `rule.enum.includes(value)`                    |
| `min` / `max`                            | ✅          | only evaluated for numeric values                       |
| `match`                                  | ✅          | only evaluated for string values                        |
| extra fields not in schema               | ✅ kept     | preserved in output; not stripped                       |
| type coercion / casting                  | ❌          | no automatic conversion                                 |
| recursive nested schema validation       | ❌          | not implemented                                         |
| array element validation like `[String]` | ❌          | not implemented                                         |

These behaviors come directly from `Validator.validate()`, `_normalizeRule()`, and `_checkType()`.  

#### **2.3 Important validator limitations**

There are three limitations that matter in real applications.

First, `_normalizeRule()` rewrites shorthand function and array rules into `{ type: rule }`, but `_checkType()` only understands a fixed set of scalar constructors plus `Array` and `ObjectId`. That means array shorthand such as `[String]` is **not** element validation; it becomes a `type` value the validator never interprets deeply.  

Second, a rule object that lacks `type`, `required`, and `default` is rewritten to `{ type: Object }`. Since `_checkType()` has no `Object` branch, such a rule is not recursively validated. In practice, nested rule objects are treated as flexible objects rather than true nested schemas. ✅ Confirmed.  

Third, because that normalization returns a **new** `{ type: Object }` object, any original `enum`, `min`, `max`, or `match` properties on such a rule object are not evaluated afterward. If you want those constraints enforced, the rule must survive normalization as a detailed rule object.  

#### **2.4 Exact validation error shapes**

Representative thrown messages are stable enough to document because they are built from string literals in `validator.js`:

* `Validation Error: Field 'email' is required.`
* `Validation Error: 'age' must be a Number.`
* `Validation Error: Field 'role' must be one of [admin, user].`
* `Validation Error: 'email' format is invalid.`  

```js picker
class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
      role: { type: String, default: "user", enum: ["user", "admin"] },
      age: { type: Number, min: 13 },
    };
  }
}

const user = new User({ email: "ada@example.com" });
user.validate();

console.log(user.toObject());
// { email: "ada@example.com", role: "user" }
```

That example works because `validate()` delegates to `Validator.validate()`, which applies the default only when `role` is `undefined`.  

---

### **3. Insert Flow — `create()` and `save()` Without `_id`**

#### **3.1 Insert lifecycle**

Insert behavior is split across `Model.save()` and `Collection.insertOne()` / `insertMany()`.

`Model.create()` allocates the instance and immediately calls `save()`. On the insert branch, `save()` calls `col.insertOne(doc, options)` and, only if the returned result contains `insertedId`, it writes that value into both `doc._id` and `this._id`. The method then returns the same instance. 

At the collection layer, `insertOne()` delegates to `insertMany([doc], options)`. `insertMany()` mutates each input document before the command is executed: when `_id` is `undefined` or `null`, it assigns a new `ObjectId()` directly onto the input object. It then returns a normalized insert result with `acknowledged`, `insertedCount`, and `insertedIds`. 

| Method                                 | Insert condition        | DB call                                      | Return value                  |
| -------------------------------------- | ----------------------- | -------------------------------------------- | ----------------------------- |
| `Model.create(attrs, options)`         | always                  | `new this(attrs)` + `instance.save(options)` | `Promise<instance>`           |
| `instance.save(options)`               | when `doc._id` is falsy | `Collection.insertOne(doc, options)`         | `Promise<this>`               |
| `Collection.insertOne(doc, options)`   | always                  | `insertMany([doc], options)`                 | normalized insert result      |
| `Collection.insertMany(docs, options)` | always                  | insert command                               | normalized bulk insert result |

The insert path is a convenience wrapper, not a document reload. After insertion, the model instance continues to hold the same `_doc` object, now with `_id` present.  

#### **3.2 Insert options**

`save(options = {})` and `create(attributes = {}, options = {})` both accept an `options` object. That object is forwarded by `Model.save()` into `Collection.insertOne(doc, options)` on the insert branch. At the collection layer, the insert command currently consumes `ordered: options.ordered ?? true`. Other properties are not interpreted by `Model` itself.  

| Option    | Type     | Default | Meaning                            | Notes                                                                                  |
| --------- | -------- | ------: | ---------------------------------- | -------------------------------------------------------------------------------------- |
| `options` | `object` |    `{}` | pass-through insert options object | current insert command builder explicitly uses `ordered`; see transaction caveat in §9 |

```js picker
const user = await User.create(
  { email: "ada@example.com" },
  { ordered: true }
);

console.log(user instanceof User); // true
console.log(user._id);             // inserted ObjectId
```

That instance is the same object created before persistence; `create()` does not fetch a fresh document from the database afterward. 

#### **3.3 Insert edge case: `_id` mutation happens before success is known**

> **Warning**
> `Collection.insertMany()` assigns `_id` onto input documents **before** it checks whether the server command succeeded. Because `Model.save()` passes `this._doc` straight into `insertOne()`, a failed insert can still leave `instance._doc._id` populated even though `instance._id` is only synchronized after a successful `insertedId` response. In that state, a later `save()` call may take the update branch. ✅ Confirmed.  

This is not typical ORM behavior, but it is exactly what the current code does.

---

### **4. Update Flow — `save()` With `_id`**

#### **4.1 Update branch behavior**

When `doc && doc._id` is truthy, `save()` does **not** diff changes. It constructs a new `set` object by iterating all enumerable keys in `_doc`, skipping only `_id`, and sends a single `updateOne({ _id }, { $set: set }, options)` call. If there are no non-`_id` enumerable fields, it sends no update at all. 

This means the update path is a broad, whole-document-style `$set` wrapper rather than a dirty-field tracker. The method does not compute inserts, unsets, version checks, or field-level patches. It also ignores the returned `matchedCount`, `modifiedCount`, and `upsertedId`; it always resolves to `this` unless the collection layer throws.  

| Update behavior        | Runtime truth                                                |
| ---------------------- | ------------------------------------------------------------ |
| dirty tracking         | not implemented                                              |
| `$unset` generation    | not implemented                                              |
| `_id` updates          | never sent                                                   |
| no-op update avoidance | yes, but only when `_doc` has no enumerable non-`_id` fields |
| result inspection      | not performed                                                |
| return value           | `Promise<this>`                                              |

```js picker
const user = await User.findById("6650d8d7d1b15c7fb8b52411");
user.set("role", "admin");
await user.save();
```

The saved payload is not “changed fields only.” It is `$set` with every enumerable non-`_id` field currently present in `user._doc`.  

#### **4.2 What update does not do**

Deleting a property from `_doc` and calling `save()` does not generate `$unset`. Hiding a property with `hidden` also does not remove it from persistence, because `hidden` is only applied by `toJSON()`. Appended accessors are similarly serialization-only unless a mutator or direct `_doc` write stores a real field.  

```js picker
const user = new User({ _id, email: "ada@example.com", password: "secret" });
delete user._doc.password;
await user.save(); // no automatic $unset
```

For true partial updates or field removals, the stable escape hatch is the raw collection-facing API such as `Model.updateOne(...)`, not instance `save()`. Those raw methods bypass ORM validation and hydration and pass through collection-level results.  

#### **4.3 Falsy `_id` values are treated as missing**

`save()` checks `if (doc && doc._id)` rather than `if (doc._id != null)`. That means falsy `_id` values such as `0`, `""`, or `false` are treated as “missing” and will send the insert branch rather than the update branch. This is a real runtime rule in the current implementation. 

---

### **5. Delete Flow — `delete()`**

`delete(options = {})` is even smaller than `save()`. It reads `const id = this._doc?._id;`, returns early when that value is falsy, and otherwise calls `deleteOne({ _id: id }, options)`. It does not return the delete result, does not clear the local document, and does not mark the instance as deleted. 

| Behavior                        | Runtime truth                                |
| ------------------------------- | -------------------------------------------- |
| missing/falsy `_id`             | method returns early                         |
| DB call                         | `Collection.deleteOne({ _id: id }, options)` |
| return type                     | `Promise<void>`                              |
| local `_doc` cleared afterward  | no                                           |
| local `_id` cleared afterward   | no                                           |
| delete result exposed to caller | no                                           |

```js picker
const user = await User.findById(id);

await user.delete();

console.log(user._id);          // still present locally
console.log(user.toObject());   // still serializes local data
```

This behavior is intentional in the current code: the model instance remains a wrapper around its previous `_doc` snapshot even after deletion.  

> **Warning**
> `delete()` uses the same truthiness test as `save()`. If `_doc._id` is a falsy-but-valid custom identifier, the delete path returns without touching the database. 

---

### **6. Mutation Semantics Before Persistence**

#### **6.1 `_doc` is the source of truth**

`Model` does not proxy arbitrary properties onto the instance. The live document is `this._doc`. The constructor stores the incoming object directly, `get()` reads from `_doc`, `set()` writes to `_doc`, `fill()` loops through enumerable keys and calls `set()`, and `save()` persists `_doc`.  

| API               | What it reads/writes                              | Return value    |
| ----------------- | ------------------------------------------------- | --------------- |
| `get(key)`        | accessor result or `_doc[key]`                    | field value     |
| `set(key, value)` | mutator or `_doc[key] = value`                    | `this`          |
| `fill(attrs)`     | repeated `set()` calls                            | `this`          |
| `save()`          | persists current `_doc`                           | `Promise<this>` |
| `toJSON()`        | shallow clone of `_doc` plus appends/minus hidden | plain object    |

#### **6.2 Accessors, mutators, and persistence**

Accessor methods such as `getFullNameAttribute()` only affect reads through `get()` and derived serialization through `toJSON()` appends. Mutator methods such as `setPasswordAttribute(value)` affect persistence only when they mutate `_doc` themselves, because `set()` ignores mutator return values.  

```js picker
class User extends Model {
  static hidden = ["password"];
  static appends = ["full_name"];

  getFullNameAttribute() {
    return `${this._doc.first_name} ${this._doc.last_name}`.trim();
  }

  setPasswordAttribute(value) {
    this._doc.password = String(value);
  }
}
```

In that example, `hidden` and `appends` shape serialization only. `save()` still persists the actual contents of `_doc`.  

#### **6.3 `_id` synchronization rules**

The `_id` mirror is synchronized in three places that matter:

1. constructor initialization from `data?._id ?? null`
2. `set("_id", value)` after writing `_doc._id`
3. successful insert completion inside `save()` when `insertedId` is present.   

Direct writes like `model._doc._id = someId` bypass that mirror logic. When you need the mirror kept in sync, use `set("_id", someId)` or let insert completion assign it. 

---

### **7. Hydration Boundaries**

One of the most important rules in `Model` is that hydration is **selective**, not universal.

#### **7.1 Hydrated read paths**

Hydration happens when `Model` or `QueryBuilder` explicitly chooses it:

* `QueryBuilder.get()` hydrates result arrays with `modelClass._hydrateMany()` when available
* `QueryBuilder.first()` and `find(id)` therefore return model instances
* `paginate()`, `chunk()`, and `lazy()` also hydrate when `modelClass` exists
* `Model.findById()`, `findBy()`, `findAllBy()`, `latest()`, `oldest()`, `random()`, and `chunk()` all hydrate by calling `_hydrateOne()` / `_hydrateMany()`.   

#### **7.2 Raw paths stay raw**

Raw collection-facing methods remain raw:

* `Model.find(filterObject)` returns a raw `FindCursor`
* `Model.findOne(filter)` returns a raw document
* `Model.insertOne`, `insertMany`, `updateOne`, `updateMany`, `replaceOne`, `deleteOne`, `deleteMany`, `aggregate`, and many management helpers pass through collection-level behavior and results.  

| API                                              | Return shape                                   |
| ------------------------------------------------ | ---------------------------------------------- |
| `User.query().get()`                             | hydrated `User[]`                              |
| `User.query().first()`                           | hydrated `User \| null`                        |
| `User.query().find(id)`                          | hydrated `User \| null`                        |
| `User.query().paginate()`                        | hydrated `data` array inside pagination object |
| `for await (const model of User.query().lazy())` | hydrated model instances                       |
| `User.find({ active: true })`                    | raw `FindCursor`                               |
| `User.findOne({ active: true })`                 | raw document                                   |
| `User.updateOne(...)`                            | raw normalized update result                   |
| `User.findOneAndUpdate(...)`                     | raw document or raw metadata envelope          |
| `User.findOneAndUpdateModel(...)`                | hydrated model instance or `null`              |

Those boundaries are deliberate and visible in the code; `Model` does not try to normalize every driver operation into a model instance.   

#### **7.3 ID casting is not uniform**

There is also an important split in `_id` handling.

`QueryBuilder.find(id)` casts valid 24-character string ObjectIds into `new ObjectId(id)` before querying. `Collection.findById(id)` does the same. But `save()` and `delete()` do **not** cast the model’s `_doc._id`; they use whatever value is currently stored there.   

That means lookup helpers are friendlier than persistence helpers:

```js picker
await User.findById("6650d8d7d1b15c7fb8b52411"); // casts string ObjectId

const user = new User({ _id: "6650d8d7d1b15c7fb8b52411" });
await user.save();   // uses string as-is in update filter
await user.delete(); // uses string as-is in delete filter
```

This difference matters if your collection stores BSON `ObjectId` values but your model instance is carrying a string.   

#### **7.4 Atomic helper caveat**

`Model.findOneAndUpdateModel()` and `Model.findOneAndDeleteModel()` simply call the raw collection atomic helper and then `_hydrateOne(doc)`. If the underlying collection call is asked to return `includeResultMetadata`, the collection returns the full metadata envelope rather than `res.value`; the hydrated model helper will then wrap that envelope as if it were a document. The same caveat applies to builder-level `findOneAndUpdate()` / `findOneAndDelete()` when a `modelClass` is attached. ⚠️ Use the raw variants when you need metadata.   

---

### **8. Raw Write Paths Bypass ORM Validation**

Instance `save()` is the only automatic validation path in this module’s persistence flow. Raw static pass-throughs like `Model.insertOne(...)`, `updateOne(...)`, `deleteOne(...)`, and builder write helpers like `query().insert(...)`, `query().update(...)`, `query().delete(...)`, `increment(...)`, and `decrement(...)` operate directly on the collection layer and do **not** call `Validator.validate()`.   

```js picker
// No model validation here:
await User.insertOne({ email: null });

// No model validation here either:
await User.query().where("status", "draft").update({ status: "published" });
```

Use those APIs when you want raw MongoDB semantics. Use instance `save()` when you want schema validation/default application.   

---

### **9. Transaction / Session Caveat on Current Write Paths**

> **Warning**
> `save(options)` and `delete(options)` accept an options object, but the current insert/update/delete collection implementations do not propagate arbitrary operation options into `executeCommand()`. `MongoClient.executeCommand()` only injects logical session and transaction fields when `options.session` is present. Because `Collection.insertMany()` calls `execute()` with only the document payload, and `_update()` / `_delete()` call `execute()` without the original options object, session-based transaction propagation is **not wired through these write paths** in the current implementation. The same applies to collection-level `findOneAndUpdate()` / `findOneAndDelete()`, which call `client.executeCommand()` without forwarding the provided options object. ✅ Confirmed.     

This is one of the most operationally important details in the module. The signatures *look* transaction-friendly, but the current low-level forwarding does not complete that path for writes.

---

### **10. Practical Guidance**

| Goal                                                       | Preferred API                        | Why                                                                        |
| ---------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------- |
| validate + apply schema defaults + insert/update one model | `instance.save()`                    | only ORM write path with automatic validation                              |
| create a model instance and persist it                     | `Model.create()`                     | smallest validated create flow                                             |
| partial updates / `$unset` / fine-grained operators        | raw `Model.updateOne()` / `native()` | instance `save()` always builds `$set`                                     |
| atomic update with metadata                                | raw `findOneAndUpdate()`             | hydrated helper can wrap metadata as a model                               |
| serialize for API output                                   | `toJSON()` / `toObject()`            | respects `hidden` and `appends`                                            |
| batch or set-based writes                                  | `QueryBuilder.update()` / `delete()` | raw collection semantics, no validation                                    |
| transaction-bound writes                                   | verify or use lower layer carefully  | current `save()`/`delete()` write paths do not forward session state fully |

All of those choices are visible in the current source; none are inferred from comments or external docs.    

---

### **11. Summary**

`Model` persistence is intentionally lightweight:

* validation is schema-based and shallow
* `create()` is just constructor + `save()`
* `save()` inserts when `_id` is falsy and updates with a broad `$set` when `_id` is truthy
* `delete()` deletes by current `_doc._id` and leaves local state intact
* hydration happens only on explicitly hydrated paths
* raw pass-throughs and builder writes bypass ORM validation
* current write-path option forwarding has a real transaction/session caveat

The next chapter should build on this by covering relationships, polymorphic resolution, hydrated query integration with `QueryBuilder`, and the large collection-level proxy surface that `Model` exposes.


