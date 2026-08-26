---
title: CI Conformance Suite
description: CI Conformance Suite, Golden Fixtures, and Team Enforcement
section: rawmongo-validator
docPath: rawmongo/validator
category: RawMongo Validator
sourceFile: src/rawmongo/driver/validator.js
tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
This chapter gives teams a concrete CI strategy for keeping `Validator` behavior stable over time. It focuses on **source-level conformance tests**: small tests that lock down the exact behavior proven by `validator.js`, then wider tests that confirm the `Model` integration path still invokes validation before persistence.

`Validator` is a static, synchronous utility. It returns the original document when `schema` is falsy, shallow-clones when `schema` is truthy, applies defaults only for `undefined`, checks `required`, skips optional `undefined`/`null`, enforces a narrow built-in type set, and throws on the first failure. The model layer calls it through `model.validate()` and `model.save()`, while raw collection, `Mongo`, and builder write paths do not automatically call it.    

---

### **1. Purpose of a Conformance Suite**

A conformance suite is different from normal application tests.

Normal tests ask:

> “Does this feature work?”

Conformance tests ask:

> “Did RawMongo’s validator contract change?”

For this module, the most important contract areas are:

| Contract area           | Why it matters                                         |
| ----------------------- | ------------------------------------------------------ |
| Return identity         | `validate(doc, null)` returns the same object          |
| Shallow clone behavior  | `validate(doc, schema)` returns a new top-level object |
| Default timing          | Defaults apply before required                         |
| Missing-value semantics | `undefined`, `null`, and `''` behave differently       |
| Normalization behavior  | Some schema shapes are intentionally unsafe            |
| Type enforcement        | Only six built-in descriptors are enforced             |
| Error strings           | Operational code may surface `err.message`             |
| Model integration       | `save()` validates before insert/update                |
| Raw bypasses            | Static/raw write APIs must stay clearly non-validating |

These behaviors are directly visible in the validator implementation and the model lifecycle.  

> **Policy**
>
> Treat changes to these tests as compatibility-sensitive. A failing conformance test may reveal a useful fix, but it still means the documented runtime contract changed.

---

### **2. Recommended Test Layout**

A practical repository layout:

```text picker
tests/
  rawmongo/
    validator/
      validator.identity.test.js
      validator.defaults-required.test.js
      validator.normalization.test.js
      validator.types.test.js
      validator.errors.test.js
      validator.security-boundary.test.js
    model/
      model.validator-lifecycle.test.js
      model.raw-bypass.test.js
    fixtures/
      user.schema.js
      unsafe.schema.js
```

This split keeps pure validator semantics separate from `Model` lifecycle and raw-driver behavior.

| Folder       | Purpose                                                        |
| ------------ | -------------------------------------------------------------- |
| `validator/` | No database, no client, direct `Validator.validate(...)` tests |
| `model/`     | Tests `model.validate()`, `save()`, and raw bypass boundaries  |
| `fixtures/`  | Shared schemas and documents used across tests                 |

---

### **3. Direct Validator Identity Tests**

These tests lock down the two return modes.

#### **3.1 Falsy schema returns the original object**

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

const input = { name: 'Ada' };

const output = Validator.validate(input, null);

assert.equal(output, input);
```

This is source-proven by the first branch in `validate(...)`: `if (!schema) return doc`. 

#### **3.2 Truthy schema returns a shallow clone**

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

const nested = { city: 'Denver' };
const input = { name: 'Ada', profile: nested };

const output = Validator.validate(input, {
  name: { type: String },
});

assert.notEqual(output, input);
assert.equal(output.profile, nested);
```

The top-level object changes because `validatedDoc` is created with `{ ...doc }`. Nested references remain shared because there is no deep clone. 

---

### **4. Defaults and Required Tests**

Defaults and required checks are the most common production edge cases.

#### **4.1 Default applies only for `undefined`**

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

const schema = {
  role: { type: String, default: 'user' },
};

assert.equal(Validator.validate({}, schema).role, 'user');
assert.equal(Validator.validate({ role: undefined }, schema).role, 'user');
assert.equal(Validator.validate({ role: null }, schema).role, null);
assert.equal(Validator.validate({ role: '' }, schema).role, '');
```

The source checks `value === undefined && rule.default !== undefined`; no other missing-like value triggers defaulting. 

#### **4.2 Default runs before required**

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

const schema = {
  role: { type: String, required: true, default: 'user' },
};

const output = Validator.validate({}, schema);

assert.equal(output.role, 'user');
```

The default block appears before the required block, so a valid default can satisfy a required field. 

#### **4.3 Required rejects exactly `undefined`, `null`, and `''`**

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

const schema = {
  value: { required: true },
};

assert.throws(() => Validator.validate({}, schema), /Field 'value' is required/);
assert.throws(() => Validator.validate({ value: null }, schema), /Field 'value' is required/);
assert.throws(() => Validator.validate({ value: '' }, schema), /Field 'value' is required/);

assert.doesNotThrow(() => Validator.validate({ value: false }, schema));
assert.doesNotThrow(() => Validator.validate({ value: 0 }, schema));
assert.doesNotThrow(() => Validator.validate({ value: [] }, schema));
```

This matches the exact condition in the source: `value === undefined || value === null || value === ''`. 

---

### **5. Normalization Regression Tests**

Normalization is where many schemas become surprising. These tests protect the documented behavior of `_normalizeRule(...)`.

#### **5.1 Constructor shorthand is supported**

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

assert.deepEqual(Validator._normalizeRule(String), { type: String });
assert.deepEqual(Validator._normalizeRule(Number), { type: Number });
assert.deepEqual(Validator._normalizeRule(Boolean), { type: Boolean });
```

Function rules become `{ type: rule }`. 

#### **5.2 Enum-only, min-only, and match-only rules are unsafe**

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

assert.deepEqual(
  Validator._normalizeRule({ enum: ['draft', 'live'] }),
  { type: Object }
);

assert.deepEqual(
  Validator._normalizeRule({ min: 13 }),
  { type: Object }
);

assert.deepEqual(
  Validator._normalizeRule({ match: /@/ }),
  { type: Object }
);
```

Plain object rules with no truthy `type`, no truthy `required`, and no truthy `default` normalize to `{ type: Object }`. 

#### **5.3 Falsy defaults need explicit type**

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

assert.deepEqual(
  Validator._normalizeRule({ default: false }),
  { type: Object }
);

const output = Validator.validate({}, {
  active: { type: Boolean, default: false },
});

assert.equal(output.active, false);
```

This protects the most common falsy-default trap: `default: false` is safe only when paired with an explicit supported `type`. 

> **Note**
>
> `_normalizeRule()` is internal machinery. These tests are white-box tests for compatibility, not a recommendation to use `_normalizeRule()` as an application API.

---

### **6. Type-System Tests**

`_checkType(...)` enforces exactly six built-in descriptors.

#### **6.1 Supported descriptors reject invalid values**

```js picker
import assert from 'node:assert/strict';
import { Validator, ObjectId } from '#rawmongo';

assert.throws(
  () => Validator.validate({ x: 123 }, { x: { type: String } }),
  /must be a String/
);

assert.throws(
  () => Validator.validate({ x: '123' }, { x: { type: Number } }),
  /must be a Number/
);

assert.throws(
  () => Validator.validate({ x: 'true' }, { x: { type: Boolean } }),
  /must be a Boolean/
);

assert.throws(
  () => Validator.validate({ x: '2026-01-01' }, { x: { type: Date } }),
  /must be a Date/
);

assert.throws(
  () => Validator.validate({ x: 'not-array' }, { x: { type: Array } }),
  /must be an Array/
);

assert.throws(
  () => Validator.validate({ x: 'not-object-id' }, { x: { type: ObjectId } }),
  /must be a valid ObjectId/
);
```

The validator has explicit branches for `String`, `Number`, `Boolean`, `Date`, `Array`, and `ObjectId`. 

#### **6.2 Unsupported descriptors do not throw by type**

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

class CustomType {}

assert.doesNotThrow(() => {
  Validator.validate({ x: 'anything' }, { x: { type: Object } });
});

assert.doesNotThrow(() => {
  Validator.validate({ x: 'anything' }, { x: { type: CustomType } });
});

assert.doesNotThrow(() => {
  Validator.validate({ x: 'anything' }, { x: { type: [String] } });
});
```

There is no fallback `else` branch in `_checkType(...)`, so unsupported descriptors do not produce validator type failures. 

---

### **7. Error Message Conformance Tests**

Validator-generated failures are plain `Error` objects. Since applications often surface `err.message`, CI should lock down the exact visible messages.

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

assert.throws(
  () => Validator.validate({}, { name: { required: true } }),
  {
    message: "Validation Error: Field 'name' is required.",
  }
);

assert.throws(
  () => Validator.validate({ age: 10 }, { age: { type: Number, min: 13 } }),
  {
    message: "Validation Error: 'age' must be >= 13",
  }
);

assert.throws(
  () => Validator.validate({ age: 130 }, { age: { type: Number, max: 120 } }),
  {
    message: "Validation Error: 'age' must be <= 120",
  }
);

assert.throws(
  () => Validator.validate({ email: 'bad' }, { email: { type: String, match: /@/ } }),
  {
    message: "Validation Error: 'email' format is invalid.",
  }
);
```

Those messages are constructed directly in the validator’s required, min, max, and regex branches. 

---

### **8. Security-Boundary Tests**

These tests prevent teams from accidentally treating `Validator` as a strict sanitizer.

#### **8.1 Unknown fields are preserved**

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

const output = Validator.validate(
  {
    email: 'ada@example.com',
    isAdmin: true,
  },
  {
    email: { type: String, required: true },
  }
);

assert.equal(output.isAdmin, true);
```

`Validator` iterates schema entries, not document entries, and starts from a shallow clone of the full document. Extra fields are preserved. 

#### **8.2 Boundary allowlist test**

A team-level test can enforce application policy:

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

function allowlistedUserInput(body) {
  return {
    email: body.email,
    role: body.role,
  };
}

const requestBody = {
  email: 'ada@example.com',
  role: 'user',
  isAdmin: true,
};

const validated = Validator.validate(
  allowlistedUserInput(requestBody),
  {
    email: { type: String, required: true },
    role: { type: String, enum: ['admin', 'user'], default: 'user' },
  }
);

assert.equal(validated.isAdmin, undefined);
```

This test is not testing RawMongo internals. It enforces the application rule that allowlisting happens before validation.

---

### **9. Model Lifecycle Tests Without a Real Database**

You can test that `Model.save()` validates before writing by using a small fake collection/client. The source shows `save()` calls `this.validate()` first, then resolves a collection and inserts or updates. 

#### **9.1 Fake client harness**

```js picker
import assert from 'node:assert/strict';
import { Model } from '#rawmongo';

function makeFakeClient(collection) {
  return {
    db() {
      return {
        collection() {
          return collection;
        },
      };
    },
  };
}
```

#### **9.2 `save()` applies defaults before insert**

```js picker
import assert from 'node:assert/strict';
import { Model } from '#rawmongo';

class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
      role: { type: String, default: 'user' },
    };
  }

  static get collectionName() {
    return 'users';
  }
}

let inserted = null;

const fakeCollection = {
  async insertOne(doc) {
    inserted = { ...doc };
    return { insertedId: 'fake-id' };
  },
};

User.setClient(makeFakeClient(fakeCollection));

const user = new User({ email: 'ada@example.com' });
await user.save();

assert.equal(inserted.role, 'user');
assert.equal(user._id, 'fake-id');
```

This confirms that the model path routes through `Validator` before persistence and that insert results can update the model `_id`. 

#### **9.3 Invalid model never reaches insert**

```js picker
import assert from 'node:assert/strict';

let insertCalled = false;

const fakeCollection = {
  async insertOne() {
    insertCalled = true;
    return { insertedId: 'fake-id' };
  },
};

User.setClient(makeFakeClient(fakeCollection));

const user = new User({ email: '' });

await assert.rejects(
  async () => user.save(),
  /Field 'email' is required/
);

assert.equal(insertCalled, false);
```

Because `save()` calls validation before resolving the write operation, a validator failure prevents the insert/update stage. 

---

### **10. Raw-Bypass Tests**

Raw-bypass tests are important because they make team expectations explicit. These tests should not fail because raw paths bypass validation; they should document that the bypass is intentional.

#### **10.1 Static `Model.insertOne(...)` is raw**

```js picker
import assert from 'node:assert/strict';

let inserted = null;

const fakeCollection = {
  async insertOne(doc) {
    inserted = doc;
    return { insertedId: 'raw-id' };
  },
};

User.setClient(makeFakeClient(fakeCollection));

await User.insertOne({ email: '', role: 'not-in-schema-defaulted' });

assert.deepEqual(inserted, {
  email: '',
  role: 'not-in-schema-defaulted',
});
```

Static native-driver pass-through helpers forward to the collection and do not call instance validation. 

#### **10.2 `Mongo.collection(...)` is raw**

```js picker
import assert from 'node:assert/strict';
import { Mongo } from '#rawmongo';

let inserted = null;

const fakeCollection = {
  async insertOne(doc) {
    inserted = doc;
    return { insertedId: 'raw-id' };
  },
};

const fakeClient = makeFakeClient(fakeCollection);

Mongo.setClient(fakeClient);
Mongo.setDbName('test');

const users = Mongo.collection('users');
await users.insertOne({ anything: true });

assert.deepEqual(inserted, { anything: true });
```

The `Mongo` constructor returns `client.db(dbName).collection(collectionName)` directly, making it a raw collection factory. 

---

### **11. Transactional Conformance Test**

Transactions do not change validator behavior. A test can prove the application’s expected order: validate first, then pass `{ session }` into the write.

```js picker
import assert from 'node:assert/strict';

let receivedOptions = null;

const fakeCollection = {
  async insertOne(doc, options) {
    receivedOptions = options;
    return { insertedId: 'tx-id' };
  },
};

User.setClient(makeFakeClient(fakeCollection));

const session = { id: { id: 'fake-session' } };

const user = new User({ email: 'ada@example.com' });
await user.save({ session });

assert.equal(receivedOptions.session, session);
```

`Validator` has no session parameter. `Model.save(options)` forwards options into collection writes after validation, and the driver later injects session and transaction metadata in `MongoClient.executeCommand(...)` when an actual `ClientSession` is used.    

---

### **12. CI Gate Script**

A minimal `package.json` style gate could look like this:

```json picker
{
  "scripts": {
    "test:rawmongo:validator": "node --test tests/rawmongo/validator/*.test.js",
    "test:rawmongo:model": "node --test tests/rawmongo/model/*.test.js",
    "test:rawmongo": "npm run test:rawmongo:validator && npm run test:rawmongo:model"
  }
}
```

This keeps the validator suite fast and database-free by default. Real database integration tests can be separate because most validator behavior is pure and synchronous. 

---

### **13. Pull Request Enforcement Rules**

A team can use the following PR rules:

| If a PR changes...                                       | Required tests                        |
| -------------------------------------------------------- | ------------------------------------- |
| `validator.js`                                           | Full validator conformance suite      |
| `model.js` validation or save path                       | Model lifecycle tests                 |
| `mongo.js`, `builder.js`, or `collection.js` write paths | Raw-bypass tests                      |
| `MongoClient` session execution                          | Transaction/session propagation tests |
| Service-provider bindings                                | Container import/static API tests     |

The package root exports `Validator`, `Model`, `Mongo`, `QueryBuilder`, `Schema`, `Migrator`, BSON types, and `GridFSBucket`, while the service provider binds `Validator` as a class and also exposes `mongo.validator` as an instance-shaped helper. That makes import and provider compatibility worth testing separately when those surfaces change.  

#### **13.1 Example PR checklist**

```text picker
Validator PR checklist:

[ ] Direct Validator.validate tests pass
[ ] Error message snapshots pass
[ ] Normalization edge cases are unchanged or intentionally migrated
[ ] Model.save validation-before-write test passes
[ ] Raw bypass tests still document non-validating paths
[ ] Documentation updated if behavior changed
```

---

### **14. Golden Fixtures**

Use fixtures for schemas that appear across tests.

#### **14.1 `fixtures/user.schema.js`**

```js picker
export const userSchema = {
  email: { type: String, required: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  role: { type: String, enum: ['admin', 'user'], default: 'user' },
  active: { type: Boolean, default: true },
  tags: { type: Array, default: () => [] },
  createdAt: { type: Date, default: () => new Date() },
};
```

#### **14.2 `fixtures/unsafe.schema.js`**

```js picker
export const unsafeSchema = {
  status: { enum: ['draft', 'live'] },
  age: { min: 13 },
  email: { match: /@/ },
  active: { default: false },
  tags: [String],
  profile: {
    email: String,
  },
};
```

Keeping unsafe fixtures is useful. They prevent future maintainers from forgetting the current normalization behavior. 

---

### **15. Conformance Profile Labels**

For large organizations, label tests by conformance profile.

| Label                      | Meaning                                                 |
| -------------------------- | ------------------------------------------------------- |
| `VALIDATOR_DIRECT`         | Pure `Validator.validate(...)` behavior                 |
| `VALIDATOR_NORMALIZATION`  | `_normalizeRule()` compatibility                        |
| `VALIDATOR_TYPES`          | `_checkType()` compatibility                            |
| `MODEL_VALIDATED_WRITE`    | `save()` / `create()` invokes validation                |
| `RAW_BYPASS_EXPECTED`      | Raw write path intentionally does not validate          |
| `SERVER_VALIDATE_COMMAND`  | Collection/admin `validate` command, not ORM validation |
| `SESSION_AFTER_VALIDATION` | Session affects write execution, not validation rules   |

These labels also help incident response. They map test failures to the same layers used in production runbooks.

---

### **16. Chapter Summary**

A strong RawMongo `Validator` CI suite should be small, fast, and strict.

It should lock down:

1. direct validator identity and shallow-clone behavior
2. defaults, required checks, and null/undefined semantics
3. normalization edge cases
4. the exact supported type system
5. validator-generated error messages
6. preservation of unknown fields
7. model `save()` / `create()` validation before persistence
8. raw paths that intentionally bypass validation
9. session forwarding after validation

That test suite gives teams confidence to refactor RawMongo internals without accidentally changing the validator contract. It also makes future behavior changes explicit: if a conformance test needs to change, the documentation, migration notes, and rollout plan should change with it.