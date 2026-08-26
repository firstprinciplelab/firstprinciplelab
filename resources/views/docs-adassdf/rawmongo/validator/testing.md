---
title: Testing
description: CHAPTER 9 — Testing, Adoption, and Rollout Guide
section: rawmongo-validator
docPath: rawmongo/validator
category:  Testing
sourceFile: src/rawmongo/driver/validator.js
# tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. What This Chapter Covers**

This chapter is about using `Validator` safely in a real codebase: how to test it at the right level, how to introduce it into existing models without unnecessary breakage, and how to avoid the most common adoption mistakes. The source supports three distinct layers: direct `Validator.validate(doc, schema)` usage, model-instance validation through `instance.validate()`, and model persistence through `save()`. RawMongo also re-exports `Validator` from the package root and exposes it through the service provider container.    

> **Warning**
>
> `Model` has two different `validate` entry points with different meanings:
>
> * `user.validate()` runs ORM document validation through `Validator`
> * `User.validate(options)` runs the collection-level validate command through the raw collection layer
>
> They are not interchangeable.  

---

### **2. Testing Surface Map**

The most reliable way to adopt `Validator` is to test each layer separately instead of jumping straight into `save()`.

| Goal                                                                       | Best entry point                     | Needs DB client? | What it proves                                                                     |
| -------------------------------------------------------------------------- | ------------------------------------ | ---------------- | ---------------------------------------------------------------------------------- |
| Prove defaults, required, enum, min/max, regex, and normalization behavior | `Validator.validate(doc, schema)`    | No               | Pure validator semantics                                                           |
| Prove model schema integration without persistence                         | `instance.validate()`                | No               | `Model` passes `this.constructor.schema` into `Validator` and replaces `this._doc` |
| Prove full ORM write lifecycle                                             | `instance.save()`                    | Yes              | Validation happens before insert/update                                            |
| Prove collection validate command behavior                                 | `Model.validate(options)` static     | Yes              | Collection-level management path, not ORM document validation                      |
| Prove package/container access                                             | package export or container bindings | Depends on path  | Import/bootstrap conventions                                                       |

This split comes directly from the implementation: `validator.js` is synchronous and local; `Model.validate()` instance method delegates into `Validator`; `Model.save()` calls `this.validate()` first; and a separate static `Model.validate(options)` forwards to `_collection().validate(options)`.   

---

### **3. Direct Validator Tests Come First**

Because `validator.js` has no client lookup, no DB lookup, and no evented lifecycle, direct tests are the fastest and safest place to lock down behavior. The file imports BSON for `ObjectId`, then performs pure synchronous validation and returns either the original document or a validated shallow clone. 

#### **3.1 Minimal unit test**

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

const schema = {
  name: { type: String, required: true },
  role: { type: String, default: 'user' },
};

const out = Validator.validate({ name: 'Ada' }, schema);

assert.equal(out.name, 'Ada');
assert.equal(out.role, 'user');
```

This is the best place to test:

* required behavior
* default behavior
* enum membership
* numeric bounds
* regex matching
* type enforcement
* normalization edge cases

#### **3.2 Test the source order, not your assumptions**

The validator applies defaults before required, then skips later checks only for `undefined` and `null`. That ordering is a core contract and should be tested directly. 

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

const schema = {
  role: { type: String, required: true, default: 'user' },
};

const out = Validator.validate({}, schema);

assert.equal(out.role, 'user');
```

#### **3.3 Keep regression tests for sharp edges**

A few behaviors are easy to forget and worth pinning with tests.

##### **Falsy schema is full bypass**

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

const input = { a: 1 };
const out = Validator.validate(input, null);

assert.equal(out, input); // same reference
```

##### **Falsy defaults need explicit `type`**

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

const schema = {
  active: { type: Boolean, default: false },
  retries: { type: Number, default: 0 },
};

const out = Validator.validate({}, schema);

assert.equal(out.active, false);
assert.equal(out.retries, 0);
```

##### **Unsafe enum-only rule shape**

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

const unsafe = {
  status: { enum: ['draft', 'live'] },
};

const safe = {
  status: { type: String, enum: ['draft', 'live'] },
};

assert.throws(
  () => Validator.validate({ status: 'bad' }, safe),
  /must be one of/
);

// Keep this as a source-compatibility regression test if needed:
// unsafe normalization does not behave like a full enum rule.
```

That last case is important because `_normalizeRule()` rewrites plain object rules without a truthy `type`, truthy `required`, or truthy `default` into `{ type: Object }`. 

---

### **4. Testing Model Integration Without Touching the Database**

`Model` provides an instance `validate()` method that reads `this.constructor.schema` and replaces `this._doc` with the return value of `Validator.validate(...)`. That means you can test model/schema integration without a client as long as you stop before `save()`. 

#### **4.1 Model-schema integration test**

```js picker
import assert from 'node:assert/strict';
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
user.validate();

assert.equal(user._doc.name, 'Ada');
assert.equal(user._doc.role, 'user');
```

> **Note**
>
> `user._doc` is internal model state, not a stable public API. It is still useful in white-box tests because the source clearly shows `validate()` replacing it. 

#### **4.2 Why this matters**

This layer proves three things at once:

1. your model actually exposes a truthy `schema`
2. `Model.validate()` is wiring that schema into `Validator`
3. defaults applied by `Validator` become part of the model’s internal document before persistence

That is a better first checkpoint than going straight to `save()`. 

---

### **5. Full Integration Tests with `save()`**

`save()` is the right place to test the complete lifecycle, but it is not the right place to debug schema semantics first. The method calls `this.validate()` before it resolves the collection and performs insert/update work. That means `save()` mixes two different concerns: validation and persistence. 

#### **5.1 Integration test pattern**

```js picker
import assert from 'node:assert/strict';
import { MongoClient, Model } from '#rawmongo';

class User extends Model {
  static get schema() {
    return {
      name: { type: String, required: true },
      role: { type: String, default: 'user' },
    };
  }
}

const client = new MongoClient('mongodb://127.0.0.1:27017/rawmongo_test');

try {
  await client.connect();

  const user = new User({ name: 'Ada' });
  await user.save();

  assert.ok(user._id);
  assert.equal(user._doc.role, 'user');
} finally {
  await client.close();
}
```

#### **5.2 Why no extra `Model.setClient(...)` call is needed here**

`MongoClient.connect()` auto-wires the ORM by calling `Model.setClient(this)` and `Mongo.setClient(this)`, then sets the default DB name from the connection string path or `'test'`. That is the normal bootstrap path for model-backed saves. 

#### **5.3 When to stop using `save()` as your first test**

If a test failure could be:

* a bad schema
* a missing client
* a bad connection string
* a collection-resolution problem
* an insert/update issue

then `save()` is too high-level for the first debugging pass. In that case, split the test:

1. `Validator.validate(...)`
2. `instance.validate()`
3. `instance.save()`

That sequence mirrors the actual layering in the code.   

---

### **6. The `validate()` Naming Collision You Must Handle Carefully**

This is the most important adoption nuance outside `validator.js` itself.

#### **6.1 Two real APIs**

| Call                     | Meaning                                             | Requires client? |
| ------------------------ | --------------------------------------------------- | ---------------- |
| `user.validate()`        | ORM document validation through `Validator`         | No               |
| `User.validate(options)` | Collection validate command through `_collection()` | Yes              |

The instance path is part of the model validation lifecycle. The static path belongs to the collection-management surface of `Model`. It forwards to the raw collection object.  

#### **6.2 Safe testing style**

```js picker
const user = new User({ name: 'Ada' });
user.validate();        // document validation

// Different API entirely:
await User.validate();  // collection validate command
```

> **Warning**
>
> Do not name helper functions or wrappers in a way that hides the difference between these two paths. In large codebases, that confusion creates the wrong tests and the wrong runtime expectations.

---

### **7. Cache and Test Isolation Controls**

The `Model` class includes a few source-visible controls that matter in tests and dynamic setups.

#### **7.1 `Model.clearCaches(options = {})`**

`clearCaches()` clears the per-class collection and attribute-metadata caches. When called with `{ global: true }`, it also clears the model registry and dynamic morph-model cache. 

```js picker
import { Model } from '#rawmongo';

Model.clearCaches({ global: true });
```

This is useful when tests:

* swap clients
* change database names
* create temporary model subclasses
* rely on a clean class-level state between runs

#### **7.2 `Model.setClient(client)` bumps the epoch**

`Model.setClient(client)` updates `_client` and increments `Model._clientEpoch`. Since `_collection()` caches resolved collection handles against that epoch, changing the client invalidates old handles cleanly. 

That makes this a valid test-reset strategy:

```js picker
Model.setClient(freshClient);
Model.clearCaches();
```

#### **7.3 `Model.native()` is the raw collection escape hatch**

`Model.native()` simply returns `this._collection()`. It is the source-level public escape hatch when you want raw collection behavior rather than model convenience methods. 

```js picker
const users = User.native();
await users.insertOne({ name: 'Ada' });
```

That is especially useful when you want a write path that does **not** go through `Model.save()` and therefore does **not** automatically invoke `Validator`.

---

### **8. Rollout Strategy for Existing Codebases**

The safest adoption pattern is incremental.

#### **8.1 Stage 1 — Stay schemaless until semantics are settled**

By default, `Model.schema` is `null`. That means models remain schemaless until you explicitly opt in. `Model.defaults` also defaults to `null`, but it is not part of the validator path. 

```js picker
class EventLog extends Model {
  static get schema() {
    return null;
  }
}
```

This is the lowest-risk starting point for an existing model.

#### **8.2 Stage 2 — Prove the rules with direct validator tests**

Before putting a schema into `save()`, write direct tests against `Validator.validate(...)` for:

* required fields
* defaults
* allowed enums
* numeric bounds
* regexes
* edge cases around `null`, `''`, and falsy defaults

That keeps rollout failures inside a fast, deterministic unit-test boundary. 

#### **8.3 Stage 3 — Move defaults into the schema, not into `Model.defaults`**

If a value should be introduced by validator behavior, put it in a field rule as `default`. The instance validation path reads `this.constructor.schema`, not `this.constructor.defaults`.  

#### **8.4 Stage 4 — Adopt `save()` only after bootstrap is stable**

Once the schema rules behave correctly in isolation, move to `save()` and let `MongoClient.connect()` provide the normal ORM bootstrap by wiring `Model` and `Mongo`. 

#### **8.5 Stage 5 — Keep raw escapes for hot or special paths**

Not every write path should go through model validation. When you need raw collection behavior, use:

* `Model.native()`
* `Mongo.collection(...)`
* `new Mongo(name, options)`

Those paths are driver-facing and collection-oriented rather than validator-oriented. `Mongo` in particular returns `client.db(dbName).collection(collectionName)` directly.  

---

### **9. Safe Rewrite Table for Existing Schemas**

When adopting `Validator`, many “looks reasonable” schema shapes should be rewritten into the explicit form the file actually enforces.

| Existing shape                            | Why it is risky                                 | Safe rewrite                                            |
| ----------------------------------------- | ----------------------------------------------- | ------------------------------------------------------- |
| `{ status: { enum: ['draft', 'live'] } }` | May normalize to `{ type: Object }`             | `{ status: { type: String, enum: ['draft', 'live'] } }` |
| `{ age: { min: 13 } }`                    | May normalize to `{ type: Object }`             | `{ age: { type: Number, min: 13 } }`                    |
| `{ email: { match: /@/ } }`               | May normalize to `{ type: Object }`             | `{ email: { type: String, match: /@/ } }`               |
| `{ active: { default: false } }`          | Falsy default is unsafe without explicit `type` | `{ active: { type: Boolean, default: false } }`         |
| `{ retries: { default: 0 } }`             | Same normalization issue                        | `{ retries: { type: Number, default: 0 } }`             |
| `{ tags: [String] }`                      | Does not enforce array-ness or element types    | `{ tags: { type: Array } }`                             |
| `{ profile: { email: String } }`          | Not recursive validation                        | Validate `profile` separately                           |

Every rewrite above follows from `_normalizeRule()` and `_checkType()`. 

---

### **10. Package Import and Container Usage**

RawMongo exposes `Validator` in two main ways that matter for adoption.

#### **10.1 Package export**

`index.js` re-exports `Validator` from the package root alongside `Model`, `Mongo`, and `QueryBuilder`. That is the clearest source-level import path. 

```js picker
import { Validator } from '#rawmongo';
```

#### **10.2 Service-provider bindings**

The service provider registers:

* `'Validator'` as the class itself
* `'mongo.validator'` as `new Validator(manager.db())`

It also binds `'mongo'`, `'db'`, `'mongo.admin'`, `'mongo.schema'`, `'mongo.migrator'`, and `'mongo.gridfs'`. 

```js picker
const ValidatorClass = app.resolve('Validator');
const out = ValidatorClass.validate(doc, schema);
```

> **Note**
>
> Because `validator.js` itself only defines static methods and no constructor behavior, the safest source-level contract remains the class/static API. The `'mongo.validator'` instance binding is compatibility-oriented container plumbing, not proof of a DB-aware validator instance API.  

---

### **11. Recommended Adoption Checklist**

Use this checklist when introducing `Validator` into a production codebase.

| Check                                                                                            | Recommended state |
| ------------------------------------------------------------------------------------------------ | ----------------- |
| Direct validator tests exist for every schema                                                    | Yes               |
| Every rule using `enum`, `min/max`, `match`, or falsy `default` has an explicit supported `type` | Yes               |
| `Model.defaults` is not being relied on for validator behavior                                   | Yes               |
| `instance.validate()` and `Model.validate(options)` are not being confused                       | Yes               |
| Model integration tests cover `instance.validate()` before `save()`                              | Yes               |
| `MongoClient.connect()` is the normal bootstrap path for model saves                             | Yes               |
| Cache-sensitive tests call `clearCaches()` when needed                                           | Yes               |
| Hot paths that do not need validation use raw collection escapes                                 | Yes               |

---

### **12. Chapter Summary**

The best way to adopt `Validator` is in layers.

Start with direct `Validator.validate(...)` tests because that path is pure, synchronous, and independent of client/bootstrap concerns. Then prove model wiring with `instance.validate()`, where `Model` passes `this.constructor.schema` into `Validator` and replaces `this._doc`. Only after that should you move to `save()`, which mixes validation with persistence and depends on client setup. `MongoClient.connect()` provides the normal auto-wiring path for that last step.   

The two biggest rollout mistakes are also clear from the source:

1. writing schema rules that rely on expressive shapes the file does not actually implement
2. confusing `user.validate()` with `User.validate(options)`

If you keep schemas flat, explicit, and tested at the right layer, `Validator` is straightforward to introduce and easy to keep stable over time.  