---
title: Incident Response
description: Incident Response, Audit Runbooks, and Production Playbooks
section: rawmongo-validator
docPath: rawmongo/validator
category: RawMongo Validator
sourceFile: src/rawmongo/driver/validator.js
# tags: [rawmongo, validator, schema, conformance]
---
This chapter is a production operations guide for teams running RawMongo `Validator` in real applications. It explains how to investigate validator incidents, distinguish schema failures from raw-write bypasses, audit existing code paths, and respond safely when validation behavior changes after deployment.

`Validator` itself is synchronous and local: it takes `doc` and `schema`, optionally shallow-clones the document, applies defaults, checks configured rules, and throws on the first failure. It has no database lifecycle, no async hooks, no events, and no cleanup handles. Its main automatic persistence integration is through `Model.save()`, which calls `this.validate()` before insert/update.  

---

### **1. Incident Classification**

When something goes wrong around validation, first classify the incident by layer.

| Incident type               | Typical symptom                                                          | Primary file/layer                                            |
| --------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------- |
| Schema-rule failure         | `Validation Error: ...`                                                  | `validator.js`                                                |
| Schema-shape bug            | Rule appears ignored or throws generic JS error                          | `validator.js` normalization/checking                         |
| Model lifecycle failure     | `save()` fails before or after validation                                | `model.js`                                                    |
| Bootstrap failure           | `Database client not set. Call Model.setClient(client).`                 | `Model._resolveClient()` / client setup                       |
| Raw-write bypass            | Data was written without validation                                      | static `Model` helpers, `Mongo`, `Collection`, `QueryBuilder` |
| Database validate confusion | `Model.validate()` expected ORM validation but ran collection validation | static model/collection/admin command layer                   |
| Transaction/write failure   | Validation passed, command failed later                                  | session/client/collection layer                               |

This separation follows the source boundaries: direct validation happens in `validator.js`; model instance validation and save sequencing happen in `model.js`; raw collection behavior lives in `Mongo`, `Collection`, and `QueryBuilder`; server-side validate commands live on `Collection.validate(...)`, static `Model.validate(...)`, and `Admin.validateCollection(...)`.      

> **First rule**
>
> Do not start by changing the schema. First prove whether the failing path actually calls `Validator`.

---

### **2. Triage Flow**

Use this flow when an incident mentions “validation,” “defaults,” “schema,” or “bad data.”

```text picker
Start
 |
 v
Was the failing code path Validator.validate(...), model.validate(), save(), or create()?
 |
 +-- no --> Raw-write bypass or server validate command confusion
 |
 +-- yes
      |
      v
Did the thrown error start with "Validation Error:"?
      |
      +-- yes --> validator rule failure
      |
      +-- no
           |
           v
      Is it "Database client not set..."?
           |
           +-- yes --> model/client bootstrap failure after validation phase
           |
           +-- no --> malformed schema, driver/server error, or app wrapper error
```

This triage works because `Validator` throws plain `Error` objects with `Validation Error:` messages for its own rule failures, while the model client error is thrown by `_resolveClient()` and raw command failures originate outside the validator.  

---

### **3. Runbook: Required Field Suddenly Fails**

#### **3.1 Symptom**

A deployment starts throwing:

```text picker
Validation Error: Field 'email' is required.
```

#### **3.2 Source-level cause**

The required rule fails when the runtime value is:

* `undefined`
* `null`
* `''`

Defaults run before required, but only when the original value is exactly `undefined`. 

#### **3.3 Confirm**

Reproduce the exact document and schema outside the database:

```js picker
import { Validator } from '#rawmongo';

try {
  Validator.validate(docFromRequest, User.schema);
} catch (err) {
  console.error(err.message);
  console.dir({ docFromRequest, schema: User.schema }, { depth: null });
}
```

#### **3.4 Fix options**

| Cause                             | Fix                                                                 |
| --------------------------------- | ------------------------------------------------------------------- |
| Field missing                     | Provide the field or add a schema default                           |
| Field is `''`                     | Normalize empty string before validation or remove `required`       |
| Field is `null`                   | Decide whether `null` should be accepted; if yes, remove `required` |
| Bad default such as `default: ''` | Use a non-empty default or drop `required`                          |

#### **3.5 Safe schema example**

```js picker
const schema = {
  email: { type: String, required: true },
  role: { type: String, required: true, default: 'user' },
};
```

---

### **4. Runbook: Defaults Are Missing in Saved Documents**

#### **4.1 Symptom**

A field expected from `default` is absent after `save()`.

#### **4.2 Most likely causes**

| Cause                                             | Why it happens                                                                                                                  |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| The write path was raw                            | Static `Model.insertOne(...)`, `Mongo.collection(...)`, `Collection.insertOne(...)`, and builder writes do not call `Validator` |
| The model has no truthy `schema`                  | `Model.schema` defaults to `null`                                                                                               |
| The field value was `null`, `false`, `0`, or `''` | Defaults apply only for `undefined`                                                                                             |
| The default was declared in `Model.defaults`      | `model.validate()` reads `this.constructor.schema`, not `defaults`                                                              |
| The rule normalized incorrectly                   | Falsy-default-only rules can collapse to `{ type: Object }`                                                                     |

The defaulting behavior lives in `validator.js`, while model instance validation reads only `schema` and assigns the returned document back into `_doc`.  

#### **4.3 Confirm path**

```js picker
const user = new User({ email: 'ada@example.com' });

user.validate();

console.log(user.toJSON());
```

If the default appears after `user.validate()` but not in the database, investigate persistence. If it does not appear after `user.validate()`, investigate the schema and input value.

#### **4.4 Fix**

Use `schema`, not `defaults`:

```js picker
class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
      role: { type: String, default: 'user' },
      active: { type: Boolean, default: false },
      tags: { type: Array, default: () => [] },
    };
  }
}
```

---

### **5. Runbook: Enum, Min, or Match Appears Ignored**

#### **5.1 Symptom**

Invalid data passes validation:

```js picker
Validator.validate(
  { status: 'bad' },
  { status: { enum: ['draft', 'live'] } }
);
```

#### **5.2 Source-level cause**

`_normalizeRule()` rewrites plain object rules that lack a truthy `type`, truthy `required`, and truthy `default` into `{ type: Object }`. Because `_checkType()` does not enforce `Object`, enum-only, min-only, and match-only rule objects can lose their intended checks. 

#### **5.3 Confirm**

```js picker
console.log(Validator._normalizeRule({ enum: ['draft', 'live'] }));
// { type: Object }
```

`_normalizeRule()` is internal machinery, but it is useful for incident diagnosis.

#### **5.4 Fix**

Always include an explicit supported `type`:

```js picker
const schema = {
  status: { type: String, enum: ['draft', 'live'] },
  age: { type: Number, min: 13 },
  email: { type: String, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
};
```

---

### **6. Runbook: Bad Data Was Written Despite a Model Schema**

#### **6.1 Symptom**

A model has `static get schema()`, but production data contains invalid fields.

#### **6.2 Most likely cause**

The write did not use the validator-aware path.

Validated paths:

```text picker
new Model(data).save()
Model.create(data)
model.validate()
Validator.validate(doc, schema)
```

Raw paths:

```text picker
Model.insertOne(...)
Model.updateOne(...)
Model.native()
Mongo.collection(...)
Collection.insertOne/updateOne(...)
QueryBuilder.insert/update/delete
```

`Model.save()` calls instance validation before writing, but static model pass-throughs and raw collection/builder operations go straight to the collection layer.    

#### **6.3 Confirm**

Search for raw write calls near the affected collection:

```js picker
User.insertOne(...)
User.updateOne(...)
User.native()
Mongo.collection('users')
Mongo.table('users').insert(...)
Mongo.table('users').update(...)
```

#### **6.4 Fix options**

##### **Full-document validated write**

```js picker
const user = new User(payload);
await user.save();
```

##### **Raw patch with explicit preflight**

```js picker
const patch = Validator.validate(payload, {
  role: { type: String, enum: ['admin', 'user'] },
});

await User.updateOne({ _id: userId }, { $set: patch });
```

> **Policy**
>
> Raw writes are allowed, but they must be intentional and reviewed as non-validating unless they call `Validator.validate(...)` explicitly.

---

### **7. Runbook: `Model.validate()` Did Not Run ORM Validation**

#### **7.1 Symptom**

A developer calls:

```js picker
await User.validate();
```

and expects document schema validation.

#### **7.2 Source-level cause**

There are two different `validate` APIs:

| API                             | Meaning                                   |
| ------------------------------- | ----------------------------------------- |
| `user.validate()`               | ORM document validation using `Validator` |
| `User.validate(options)` static | Collection/server validate command        |

The instance method reads `this.constructor.schema` and calls `Validator.validate(...)`. The static method forwards to `this._collection().validate(options)`, which runs the MongoDB collection `validate` command through `Collection.validate(...)`.  

#### **7.3 Fix**

Use an instance for document validation:

```js picker
const user = new User(payload);
user.validate();
```

Use static `validate()` only when you intentionally want server-side collection validation:

```js picker
await User.validate({ full: true });
```

---

### **8. Runbook: Validation Passes, Transaction Fails Later**

#### **8.1 Symptom**

A model validates successfully, but `save({ session })` fails during a transaction.

#### **8.2 Source-level cause**

`Validator` does not inspect sessions or transactions. It runs before the write command. `Model.save(options)` forwards options into collection writes after validation, and `MongoClient.executeCommand(...)` injects session/transaction fields such as `lsid`, `txnNumber`, `autocommit`, and `startTransaction` when `options.session` is present and active.    

#### **8.3 Confirm**

Split the phases:

```js picker
const user = new User(payload);

// Phase 1: validator only
user.validate();

// Phase 2: transactional write
await session.withTransaction(async (s) => {
  await user.save({ session: s });
});
```

If phase 1 passes and phase 2 fails, investigate session, command execution, server state, transaction support, or collection write behavior—not the validator.

#### **8.4 Safe pattern**

```js picker
await session.withTransaction(async (s) => {
  const user = new User(payload);
  await user.save({ session: s });
});
```

---

### **9. Runbook: Unknown Fields Leaked Into Persistence**

#### **9.1 Symptom**

A request body contains extra fields, and those fields appear in the database.

#### **9.2 Source-level cause**

`Validator` loops over schema entries, not document keys. It starts from a shallow clone of the full input document and preserves unknown fields. `Model.save()` then writes the validated `_doc`: inserts send the whole document, and updates build `$set` from every key except `_id`.  

#### **9.3 Confirm**

```js picker
const input = {
  email: 'ada@example.com',
  isAdmin: true,
};

const out = Validator.validate(input, {
  email: { type: String, required: true },
});

console.log(out.isAdmin); // true
```

#### **9.4 Fix**

Allowlist before validation:

```js picker
const allowed = {
  email: req.body.email,
  role: req.body.role,
};

const validated = Validator.validate(allowed, User.schema);
await User.create(validated);
```

> **Security note**
>
> `Validator` is a rule checker and default applier. It is not a strict input sanitizer.

---

### **10. Runbook: Existing Documents Fail After Schema Rollout**

#### **10.1 Symptom**

A schema was added to an existing model, and old documents now fail when saved.

#### **10.2 Source-level cause**

Reads and hydration do not revalidate old documents automatically. `QueryBuilder` can hydrate model instances on reads, but validation happens only when `model.validate()` or `model.save()` is called.  

#### **10.3 Confirm**

```js picker
const user = await User.findById(id);

// Existing hydrated model, not validated yet.
try {
  user.validate();
} catch (err) {
  console.error(err.message);
}
```

#### **10.4 Backfill strategy**

```js picker
for await (const user of User.query().lazy()) {
  try {
    user.validate();
    await user.save();
  } catch (err) {
    console.warn('Backfill skipped:', user._id, err.message);
  }
}
```

Use this only when a full normalized resave is acceptable. For small patches, preflight the patch and use a raw update instead.

---

### **11. Audit Playbook: Find Validator Bypasses**

Use this audit when you need to prove validator coverage before a release.

#### **11.1 Search patterns**

```text picker
.insertOne(
.insertMany(
.updateOne(
.updateMany(
.replaceOne(
.findOneAndUpdate(
.bulkWrite(
.native(
Mongo.collection(
Mongo.table(
.query().insert(
.query().update(
```

#### **11.2 Classification table**

| Pattern                          | Default classification | Action                           |
| -------------------------------- | ---------------------- | -------------------------------- |
| `await user.save()`              | Validated              | Confirm model has truthy schema  |
| `await User.create(...)`         | Validated              | Confirm schema and defaults      |
| `await User.insertOne(...)`      | Raw                    | Add preflight or document bypass |
| `await User.updateOne(...)`      | Raw                    | Add patch validation if needed   |
| `User.native()`                  | Raw                    | Review carefully                 |
| `Mongo.collection(...)`          | Raw                    | Review carefully                 |
| `Mongo.table(...).insert/update` | Raw                    | Review builder path              |
| `Collection.validate(...)`       | Server command         | Do not treat as ORM validation   |

Static model pass-throughs, `Mongo`, `QueryBuilder`, and `Collection` are intentionally raw by default.    

#### **11.3 Required audit outcome**

Every write should end in one of these labels:

```text picker
VALIDATED_BY_MODEL_SAVE
VALIDATED_BY_MODEL_CREATE
VALIDATED_BY_EXPLICIT_VALIDATOR_PREFLIGHT
INTENTIONALLY_RAW
BUG_RAW_BYPASS
```

---

### **12. Observability Playbook**

`Validator` does not emit to RawMongo’s internal `observer` singleton, even though the package includes a global `EventEmitter` for internal driver monitoring/logging. The validator’s observable outputs are return values and thrown errors.  

#### **12.1 Request-boundary wrapper**

```js picker
function validateInput(label, doc, schema) {
  try {
    return Validator.validate(doc, schema);
  } catch (err) {
    console.warn(`[validation failed] ${label}:`, err.message);
    throw err;
  }
}
```

#### **12.2 Model-save wrapper**

```js picker
async function saveModel(label, model, options = {}) {
  try {
    return await model.save(options);
  } catch (err) {
    console.warn(`[model save failed] ${label}:`, err.message);
    throw err;
  }
}
```

#### **12.3 Recommended log fields**

| Field             | Meaning                                            |
| ----------------- | -------------------------------------------------- |
| `model`           | Model class name                                   |
| `operation`       | `validate`, `save`, `create`, `raw-update`, etc.   |
| `validated`       | `true` / `false`                                   |
| `schemaVersion`   | App-defined schema version if your team tracks one |
| `errorMessage`    | `err.message`                                      |
| `rawBypassReason` | Required for intentionally raw writes              |

---

### **13. Emergency Rollback Playbook**

Use this when a validator rollout starts blocking production traffic.

#### **13.1 Immediate safe actions**

| Action                                                                           | Risk      |
| -------------------------------------------------------------------------------- | --------- |
| Temporarily route affected writes through explicit preflight and narrower schema | Low       |
| Remove only the newly added failing rule                                         | Medium    |
| Make the affected field optional                                                 | Medium    |
| Set `schema` to `null` for the model                                             | High      |
| Switch all writes to raw APIs                                                    | Very high |

#### **13.2 Safer rollback pattern**

Instead of disabling the whole schema, isolate the failing rule:

```js picker
class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },

      // Temporarily relaxed during incident:
      // age: { type: Number, min: 13 },
      age: { type: Number },
    };
  }
}
```

#### **13.3 High-risk rollback**

```js picker
class User extends Model {
  static get schema() {
    return null;
  }
}
```

This disables validation entirely because `Validator.validate(doc, null)` returns the original document without checking or cloning. Use only with an explicit incident note and follow-up migration plan. 

---

### **14. Post-Incident Review Template**

After any validator incident, capture these facts.

```text picker
Incident:
  Title:
  Date:
  Affected model/collection:
  Affected write path:

Classification:
  [ ] Schema-rule failure
  [ ] Schema-shape bug
  [ ] Raw-write bypass
  [ ] Bootstrap/client failure
  [ ] Server validate command confusion
  [ ] Transaction/write failure
  [ ] Unknown-field leak

Root cause:
  ...

Source behavior involved:
  ...

Fix:
  ...

Regression tests added:
  [ ] Direct Validator.validate test
  [ ] model.validate test
  [ ] save/create integration test
  [ ] raw bypass audit test
  [ ] transaction/session test if relevant

Follow-up:
  ...
```

This keeps future fixes anchored in the actual source boundaries instead of broad assumptions about “validation.”  

---

### **15. Regression Test Pack**

Every production schema should have a small test pack that proves source-level behavior.

#### **15.1 Direct validator test**

```js picker
import assert from 'node:assert/strict';
import { Validator } from '#rawmongo';

const schema = {
  email: { type: String, required: true },
  role: { type: String, enum: ['admin', 'user'], default: 'user' },
};

const out = Validator.validate({ email: 'ada@example.com' }, schema);

assert.equal(out.role, 'user');
```

#### **15.2 Unknown-field behavior test**

```js picker
const out = Validator.validate(
  { email: 'ada@example.com', extra: true },
  { email: { type: String, required: true } }
);

assert.equal(out.extra, true);
```

#### **15.3 Raw-bypass test**

```js picker
// This test should document team policy, not pretend RawMongo validates raw paths.
const rawPathIsNonValidating = true;
assert.equal(rawPathIsNonValidating, true);
```

#### **15.4 Model lifecycle test**

```js picker
const user = new User({ email: 'ada@example.com' });
user.validate();

assert.equal(user.toJSON().role, 'user');
```

---

### **16. Chapter Summary**

Production incidents around `Validator` usually come from one of five places:

1. the exact rule semantics in `validator.js`
2. schema-shape normalization surprises
3. assuming raw writes validate automatically
4. confusing ORM validation with MongoDB collection validation commands
5. forgetting that sessions, transactions, change streams, migrations, and GridFS live outside the validator path

The best operational response is layered:

```text picker
Reproduce directly with Validator.validate(...)
then test model.validate()
then test save()/create()
then audit raw write paths
then inspect client/session/database command behavior
```

That order mirrors the source. It prevents wasted debugging, keeps fixes small, and helps teams preserve the useful separation between validated ORM workflows and intentional raw driver workflows. 