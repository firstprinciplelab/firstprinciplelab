---
title: Consumer Contract
description: CHAPTER 12 — Consumer Contract, Stability Matrix, and Final Production Checklist
section: rawmongo-validator
docPath: rawmongo/validator
category: Consumer Contract
sourceFile: src/rawmongo/driver/validator.js
# tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter reduces the entire module to the parts a consumer can safely build around. At source level, the validator contract rests on three anchors: RawMongo re-exports `Validator` from the package root, `validator.js` implements it as a static utility centered on `validate(doc, schema)`, and the ORM reaches it only through `Model` instance validation/save rather than through every write API.   

That distinction matters in production. A great deal of RawMongo remains intentionally raw: static `Model` collection pass-throughs, `Mongo.collection(...)`, `QueryBuilder` writes, and collection/admin `validate` commands do not become schema-validation APIs just because the package also exports `Validator`.     

---

### **2. The Actual Consumer Contract**

The source clearly presents one direct public validator surface and one ORM-integrated validator path.

#### **2.1 Contract table**

| Surface                                   | What it actually does                                                               | Treat as validator API? |
| ----------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------- |
| `Validator.validate(doc, schema)`         | Validates a plain document, applies defaults, returns result or throws              | ✅ Yes                   |
| `model.validate()` instance               | Reads `this.constructor.schema`, then assigns `this._doc = Validator.validate(...)` | ✅ Yes                   |
| `model.save(options)`                     | Runs instance validation first, then raw insert/update                              | ✅ Yes                   |
| `Model.create(attributes, options)`       | Constructs an instance, then calls `save(options)`                                  | ✅ Yes                   |
| `Model.validate(options)` static          | Forwards to collection `validate` command                                           | ❌ No                    |
| `Collection.validate(options)`            | Runs MongoDB `validate` command                                                     | ❌ No                    |
| `Admin.validateCollection(name, options)` | Runs database validation command for a collection                                   | ❌ No                    |

The table above is derived directly from `validator.js`, `model.js`, `collection.js`, and `admin.js`.    

> **Warning**
>
> `user.validate()` and `User.validate()` are different APIs with different purposes. The instance method is ORM document validation. The static method is a raw collection-management command passthrough.  

---

### **3. Source-Proven Invariants You Can Safely Depend On**

These are the strongest, most useful rules in the file-level contract.

#### **3.1 Invariant matrix**

| Invariant                                                                                              | Why it is safe to depend on                     |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| Falsy `schema` bypasses validation and returns the original input reference                            | Implemented directly at the top of `validate()` |
| Truthy `schema` causes a new shallow top-level clone                                                   | Implemented via `{ ...doc }`                    |
| Validation iterates schema keys, not document keys                                                     | Extra document fields survive                   |
| Defaults apply only when the current value is exactly `undefined`                                      | Explicit equality check                         |
| `required` rejects `undefined`, `null`, and `''`                                                       | Explicit required branch                        |
| Optional `undefined` and `null` skip later checks                                                      | Early `continue` branch                         |
| Built-in type enforcement is limited to `String`, `Number`, `Boolean`, `Date`, `Array`, and `ObjectId` | `_checkType()` contains only those branches     |
| First failure throws immediately                                                                       | No aggregation structure exists                 |
| The validator opens no resources and performs no I/O                                                   | The file is synchronous and local               |
| `Model.save()` validates before writing                                                                | `save()` starts with `this.validate()`          |

All of these behaviors are visible in `validator.js` and the `Model` instance lifecycle.  

#### **3.2 Why wrappers and tests should lock these in**

If you write helper libraries, schemas, or regression tests around RawMongo, these are the rules worth pinning:

* identity behavior for falsy schemas
* shallow-clone behavior for truthy schemas
* default-before-required execution order
* optional-`null` skip behavior
* first-error-wins semantics
* pre-write validation in `save()` and `create()`

Those are the most source-stable expectations consumers can rely on without pretending the module is more expressive than it is.  

---

### **4. Assumptions You Should *Not* Make**

This module becomes predictable only when you avoid assumptions the source does not support.

#### **4.1 Unsafe assumption table**

| Assumption                                                       | Reality                                                                                      | Safer pattern                                              |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Nested schema objects are recursively validated                  | They are normalized, not traversed                                                           | Validate nested objects separately                         |
| Dot-path keys like `'profile.email'` are resolved                | Keys are treated literally at top level                                                      | Flatten keys yourself or validate child objects separately |
| `[String]` means “array of strings”                              | Array-literal descriptors are not enforced by `_checkType()`                                 | Use `{ type: Array }` and validate elements elsewhere      |
| Custom constructors in `type` are enforced                       | Unsupported descriptors silently fall through                                                | Add explicit external validation                           |
| `Model.defaults` feeds validator defaults                        | Instance validation reads `schema`, not `defaults`                                           | Put defaults inside field rules                            |
| Hydrated model reads are re-validated                            | Builder/model hydration wraps docs; it does not call `Validator`                             | Validate explicitly before writes if needed                |
| Static `Model.updateOne(...)` validates                          | Static raw helpers forward to the collection                                                 | Validate manually or use instance `save()`                 |
| `Mongo.collection(...)` or `new Mongo(...)` validates            | `Mongo` returns a raw collection handle                                                      | Pre-validate manually if needed                            |
| `mongo.validator` means a DB-aware validator instance API exists | The service provider constructs an instance, but `validator.js` defines only static behavior | Treat the class/static API as the real contract            |
| `Validator` emits observer/events                                | The package has an internal `observer`, but `validator.js` does not use it                   | Observe results and thrown errors directly                 |

These behaviors come from `validator.js`, `model.js`, `builder.js`, `mongo.js`, `collection.js`, the global observer utility, and the service provider bindings.       

> **Tip**
>
> The safest schema style remains: one top-level field, one explicit rule object, one explicit supported `type`. 

---

### **5. Stability Matrix**

This section does **not** claim a package-wide semantic-versioning promise. It classifies what the source itself presents as public, what it exposes as integration behavior, and what consumers should treat as internal.

#### **5.1 Surface classification**

| Surface                                                          | Status                    | Consumer guidance                                                           |
| ---------------------------------------------------------------- | ------------------------- | --------------------------------------------------------------------------- |
| `Validator` export from package root                             | ✅ Confirmed               | Safe import surface for application code                                    |
| `Validator.validate(doc, schema)`                                | ✅ Confirmed               | Primary direct API                                                          |
| `model.validate()` instance                                      | ✅ Confirmed               | Stable enough to treat as ORM validation path                               |
| `model.save()` / `Model.create()` validation sequencing          | ✅ Confirmed               | Safe lifecycle contract                                                     |
| `Model.schema` hook                                              | ✅ Confirmed               | Supported way to opt models into validation                                 |
| `_normalizeRule()` / `_checkType()`                              | ⚠️ Internal               | Useful for understanding behavior; do not build public app APIs around them |
| `this._doc` replacement in `model.validate()`                    | ⚠️ Internal but important | Fine for white-box tests; do not expose as app contract                     |
| `mongo.validator` container binding                              | ⚠️ Integration plumbing   | Compatibility-oriented, not proof of an instance API                        |
| Raw static `Model` pass-throughs, `Mongo`, `QueryBuilder` writes | ✅ Confirmed raw behavior  | Treat as non-validating by default                                          |
| Internal observer singleton                                      | ⚠️ Separate utility       | Not part of validator’s contract                                            |

This classification is grounded in the package export file, validator implementation, model lifecycle, raw collection factories/builders, provider bindings, and the internal observer file.       

---

### **6. Recommended Usage Lanes**

In production, the module is easiest to reason about when you choose one of three lanes deliberately.

#### **6.1 Lane A — Direct validation at application boundaries**

Use this when you want schema/default behavior without involving model persistence.

```js picker
import { Validator } from '#rawmongo';

const userSchema = {
  email: { type: String, required: true },
  role: { type: String, default: 'user' },
};

const validated = Validator.validate(input, userSchema);
```

This is the narrowest and most explicit validator path. It requires no database client and no model wiring.  

#### **6.2 Lane B — Model-backed validated writes**

Use this when you want defaults and validation to be part of the model save lifecycle.

```js picker
import { MongoClient, Model } from '#rawmongo';

class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
      role: { type: String, default: 'user' },
    };
  }
}

const client = new MongoClient('mongodb://127.0.0.1:27017/app');
await client.connect();

const user = await User.create({ email: 'ada@example.com' });
```

`Model.create()` calls `save()`, and `save()` runs instance validation first. `MongoClient.connect()` auto-wires `Model` and `Mongo`, which is the normal bootstrap path for model-backed saves.  

#### **6.3 Lane C — Raw writes with explicit preflight validation**

Use this when you want raw collection operations but still want the validator’s rule pass beforehand.

```js picker
import { Validator } from '#rawmongo';

const doc = Validator.validate(input, User.schema);
await User.native().insertOne(doc);
```

This keeps validation explicit and keeps the write path raw. That matters because `Model.native()`, raw static `Model` helpers, `Mongo.collection(...)`, and `QueryBuilder` writes do not inject validator behavior for you.    

> **Note**
>
> Lane B is for full-document model lifecycle writes. Lane C is for deliberate raw operations. Mixing them casually is the fastest route to “why was this write validated and that one wasn’t?” bugs.  

---

### **7. Final Production Checklist**

Use this as the one-page operating checklist for `Validator`.

#### **7.1 Schema checklist**

| Check                                                                                                        | Recommended answer |
| ------------------------------------------------------------------------------------------------------------ | ------------------ |
| Are rules flat and top-level?                                                                                | Yes                |
| Does every rule using `enum`, `min/max`, `match`, or a falsy `default` include an explicit supported `type`? | Yes                |
| Are array/object defaults factory-based?                                                                     | Yes                |
| Is `null` acceptance intentional for optional fields?                                                        | Yes                |
| Are extra fields acceptable, or will you strip them elsewhere?                                               | Decided explicitly |

#### **7.2 Lifecycle checklist**

| Check                                                                   | Recommended answer                                                        |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Do you need validation without persistence?                             | Use `Validator.validate(...)`                                             |
| Do you need validation tied to full-document model saves?               | Use `save()` / `create()`                                                 |
| Do you need a raw partial update path?                                  | Use raw collection/builder/static helpers and validate manually if needed |
| Are you avoiding duplicate validation before `save()`?                  | Yes                                                                       |
| Are you distinguishing `user.validate()` from `User.validate(options)`? | Yes                                                                       |

#### **7.3 Testing checklist**

| Check                                                                  | Recommended answer |
| ---------------------------------------------------------------------- | ------------------ |
| Are direct validator semantics tested separately from database writes? | Yes                |
| Are normalization edge cases covered?                                  | Yes                |
| Are falsy defaults covered with explicit `type` rules?                 | Yes                |
| Are model integration tests proving `validate()` before `save()`?      | Yes                |
| Are raw write paths tested as intentionally non-validating?            | Yes                |

These checklists are the shortest route to a predictable production rollout because they mirror the real file boundaries: validator, model lifecycle, and raw driver/tooling surfaces.     

---

### **8. Closing Summary**

At source level, `Validator` is best understood as a **small, synchronous, shallow rule executor** with one direct public entry point and one main ORM integration path. It is not a recursive schema engine, not a universal policy layer across all RawMongo writes, and not a database-aware service object just because a provider can bind an instance-shaped wrapper around it.  

The most durable mental model is:

```text picker
Direct contract:
  Validator.validate(doc, schema)

ORM contract:
  model.validate()
  model.save()
  Model.create()

Raw/non-validating by default:
  static Model collection helpers
  QueryBuilder writes
  Mongo.collection(...)
  Collection/Admin validate commands
```

That model matches the code, stays accurate under real application pressure, and gives consumers a safe boundary between validated document workflows and raw driver workflows. 