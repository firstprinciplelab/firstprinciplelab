---
title: Production Cheat Sheet
description: Master Production Cheat Sheet and Copy/Paste Reference
section: rawmongo-validator
docPath: rawmongo/validator
category: RawMongo Validator
sourceFile: src/rawmongo/driver/validator.js
# tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is the compact, operator-ready reference for `Validator`. It condenses the full documentation set into source-aligned cards that can be pasted into team docs, PR templates, migration notes, and incident runbooks.

`Validator` is exported from RawMongo’s package root, implemented as a static ORM utility in `validator.js`, and automatically reached by the `Model` instance validation/save path. It is **not** automatically used by raw collection APIs, `Mongo.collection(...)`, `QueryBuilder` writes, migration tooling, GridFS, change streams, or server-side collection validation commands.     

---

### **1. The One-Screen Mental Model**

```text picker
Validator.validate(doc, schema)
  |
  +-- schema falsy?
  |     |
  |     +-- yes -> return original doc reference
  |
  +-- schema truthy?
        |
        +-- shallow clone: { ...doc }
        +-- for each schema field:
              normalize rule
              apply default if value === undefined
              check required
              skip optional undefined/null
              check supported type
              check enum
              check numeric min/max
              check string regex
        |
        +-- return validated shallow clone
```

That is the whole direct validator lifecycle. No client, db, collection, session, transaction, event emitter, async hook, or cleanup handle participates in this file-level path. 

---

### **2. Import Card**

#### **2.1 Package-root import**

```js picker
import { Validator, Model, ObjectId } from '#rawmongo';
```

`index.js` re-exports `Validator` from `./orm/validator.js` and also exports `Model`, `Mongo`, `QueryBuilder`, driver classes, migration tooling, BSON types, and `GridFSBucket`. 

#### **2.2 Direct static API**

```js picker
const validated = Validator.validate(input, schema);
```

This is the safest direct usage style. Although the service provider binds both `'Validator'` and `'mongo.validator'`, the validator source itself defines static methods only and no custom constructor behavior.  

---

### **3. Direct API Card**

#### **3.1 Signature**

```js picker
Validator.validate(doc, schema)
```

| Part          | Meaning                                                                  |
| ------------- | ------------------------------------------------------------------------ |
| `doc`         | Plain object to validate                                                 |
| `schema`      | Field-to-rule map; falsy means full bypass                               |
| Returns       | Original `doc` when schema is falsy, otherwise a validated shallow clone |
| Throws        | Plain `Error` on first validator failure                                 |
| Async?        | No                                                                       |
| Emits events? | No                                                                       |
| Performs I/O? | No                                                                       |

The method returns immediately for falsy schemas, shallow-clones for truthy schemas, loops over `Object.entries(schema)`, applies defaults, validates configured fields, and returns the validated document. 

#### **3.2 Minimal direct example**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  email: { type: String, required: true },
  role: { type: String, enum: ['admin', 'user'], default: 'user' },
};

const out = Validator.validate(
  { email: 'ada@example.com' },
  schema
);

console.log(out);
// { email: 'ada@example.com', role: 'user' }
```

---

### **4. Model Lifecycle Card**

#### **4.1 Validator-aware model path**

```text picker
Model.create(...)
  -> new ModelSubclass(...)
  -> instance.save(...)
  -> instance.validate()
  -> Validator.validate(this._doc, this.constructor.schema)
  -> insert/update
```

`Model.create()` constructs an instance and calls `save()`. `save()` calls `this.validate()` before insert/update. The instance `validate()` method reads `this.constructor.schema` and, when truthy, replaces `this._doc` with `Validator.validate(...)`. 

#### **4.2 Minimal model example**

```js picker
import { Model } from '#rawmongo';

class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
      role: { type: String, default: 'user' },
    };
  }
}

const user = await User.create({
  email: 'ada@example.com',
});

console.log(user.toJSON().role); // 'user'
```

#### **4.3 Save semantics**

| Case                                | Behavior                                                                                   |
| ----------------------------------- | ------------------------------------------------------------------------------------------ |
| New document without `_id`          | `save()` validates, then calls `insertOne(doc, options)`                                   |
| Existing document with `_id`        | `save()` validates, builds `$set` from every key except `_id`, then calls `updateOne(...)` |
| Only `_id` present on update        | No update command is sent                                                                  |
| Successful insert with `insertedId` | `doc._id` and `this._id` are updated                                                       |
| Return value                        | `this`, so `save()` is chain-friendly after `await`                                        |

These behaviors are implemented in the `Model.save()` instance path. 

---

### **5. Raw Bypass Card**

Not every RawMongo write is validator-aware.

| API path                             | Calls `Validator` automatically? | What to do when validation is needed              |
| ------------------------------------ | -------------------------------- | ------------------------------------------------- |
| `model.save()`                       | ✅ Yes                            | Use for full-document validated lifecycle writes  |
| `Model.create(...)`                  | ✅ Yes                            | Use for validated creates                         |
| `Model.insertOne(...)`               | ❌ No                             | Preflight with `Validator.validate(...)` manually |
| `Model.updateOne(...)`               | ❌ No                             | Validate patches manually when needed             |
| `Model.native()`                     | ❌ No                             | Treat as raw collection access                    |
| `Mongo.collection(...)`              | ❌ No                             | Treat as raw collection access                    |
| `QueryBuilder.insert/update/delete`  | ❌ No                             | Treat as raw builder writes                       |
| `Collection.insertOne/updateOne/...` | ❌ No                             | Treat as raw driver commands                      |

`Mongo` returns `client.db(dbName).collection(collectionName)` directly, `Collection` methods build and execute MongoDB-style commands, and `QueryBuilder` write methods call collection methods without inserting a validator step.   

#### **5.1 Manual preflight for raw writes**

```js picker
import { Validator } from '#rawmongo';

const patch = Validator.validate(
  { role: nextRole },
  {
    role: { type: String, enum: ['admin', 'user'] },
  }
);

await User.updateOne(
  { _id: userId },
  { $set: patch }
);
```

This pattern keeps validation explicit while preserving raw update semantics.  

---

### **6. Schema Authoring Card**

#### **6.1 Approved production style**

```js picker
import { ObjectId } from '#rawmongo';

const USER_SCHEMA = {
  name: { type: String, required: true },
  email: { type: String, required: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  age: { type: Number, min: 13 },
  role: { type: String, enum: ['admin', 'user'], default: 'user' },
  active: { type: Boolean, default: true },
  teamId: { type: ObjectId },
  tags: { type: Array, default: () => [] },
  createdAt: { type: Date, default: () => new Date() },
};
```

This style is flat, explicit, and uses only type descriptors `_checkType()` actually enforces: `String`, `Number`, `Boolean`, `Date`, `Array`, and `ObjectId`. 

#### **6.2 Unsafe-to-safe rewrite table**

| Unsafe or misleading                      | Why                                      | Safe rewrite                                            |
| ----------------------------------------- | ---------------------------------------- | ------------------------------------------------------- |
| `{ status: { enum: ['draft', 'live'] } }` | Can normalize to `{ type: Object }`      | `{ status: { type: String, enum: ['draft', 'live'] } }` |
| `{ age: { min: 13 } }`                    | `min` can be lost during normalization   | `{ age: { type: Number, min: 13 } }`                    |
| `{ email: { match: /@/ } }`               | `match` can be lost during normalization | `{ email: { type: String, match: /@/ } }`               |
| `{ active: { default: false } }`          | Falsy default alone is unsafe            | `{ active: { type: Boolean, default: false } }`         |
| `{ retries: { default: 0 } }`             | Falsy default alone is unsafe            | `{ retries: { type: Number, default: 0 } }`             |
| `{ tags: [String] }`                      | Does not enforce array-of-string         | `{ tags: { type: Array } }`                             |
| `{ profile: { email: String } }`          | Not recursive validation                 | Validate `profile` separately                           |

`_normalizeRule()` converts functions and arrays to `{ type: rule }`, and it converts plain objects with no truthy `type`, no truthy `required`, and no truthy `default` to `{ type: Object }`. `_checkType()` does not enforce `Object`. 

---

### **7. Rule Semantics Card**

| Rule       | Activation condition                                                | Exact meaning                                                  |
| ---------- | ------------------------------------------------------------------- | -------------------------------------------------------------- |
| `default`  | Field value is exactly `undefined` and `rule.default !== undefined` | Assigns literal default or calls default function with no args |
| `required` | `rule.required` is truthy                                           | Rejects `undefined`, `null`, and `''`                          |
| `type`     | `rule.type` is truthy and value is not `undefined`/`null`           | Enforces only supported descriptors                            |
| `enum`     | `rule.enum` is truthy                                               | Uses `rule.enum.includes(value)`                               |
| `min`      | Value is a number and `rule.min !== undefined`                      | Requires `value >= rule.min`                                   |
| `max`      | Value is a number and `rule.max !== undefined`                      | Requires `value <= rule.max`                                   |
| `match`    | `rule.match` is truthy and value is a string                        | Uses `rule.match.test(value)`                                  |

The rule order is default, required, optional null/undefined skip, type, enum, numeric min/max, then regex match. 

---

### **8. Value Behavior Card**

| Input value | Default applied?   | Required passes?                      | Later checks run when not required? |
| ----------- | ------------------ | ------------------------------------- | ----------------------------------- |
| `undefined` | Yes, if configured | No if still `undefined` after default | No if still `undefined`             |
| `null`      | No                 | No                                    | No                                  |
| `''`        | No                 | No                                    | Yes                                 |
| `false`     | No                 | Yes                                   | Yes                                 |
| `0`         | No                 | Yes                                   | Yes                                 |
| `[]`        | No                 | Yes                                   | Yes                                 |
| `{}`        | No                 | Yes                                   | Yes                                 |

This follows directly from the default check, required check, and optional `undefined`/`null` short-circuit in `validate()`. 

> **Warning**
>
> `NaN` passes the `Number` type check because `typeof NaN === 'number'`; the validator source does not add `Number.isFinite(...)`. Add an application-level numeric sanity check if `NaN` must be rejected. 

---

### **9. Type Descriptor Card**

#### **9.1 Enforced descriptors**

| Descriptor | Check                        |
| ---------- | ---------------------------- |
| `String`   | `typeof value === 'string'`  |
| `Number`   | `typeof value === 'number'`  |
| `Boolean`  | `typeof value === 'boolean'` |
| `Date`     | `value instanceof Date`      |
| `Array`    | `Array.isArray(value)`       |
| `ObjectId` | `ObjectId.isValid(value)`    |

#### **9.2 Not enforced by `_checkType()`**

| Descriptor                    | Actual behavior |
| ----------------------------- | --------------- |
| `Object`                      | No type failure |
| custom constructor            | No type failure |
| `[String]`                    | No type failure |
| arbitrary truthy `type` value | No type failure |

The helper has branches for only the six enforced descriptors and no generic fallback branch. 

---

### **10. Error Message Card**

`Validator` throws plain `Error` instances. It does not produce custom error classes or aggregate multiple errors. The first failure throws. 

| Failure  | Message                                                        |
| -------- | -------------------------------------------------------------- |
| Required | `Validation Error: Field '<field>' is required.`               |
| Enum     | `Validation Error: Field '<field>' must be one of [<values>].` |
| Min      | `Validation Error: '<field>' must be >= <min>`                 |
| Max      | `Validation Error: '<field>' must be <= <max>`                 |
| Match    | `Validation Error: '<field>' format is invalid.`               |
| String   | `Validation Error: '<field>' must be a String.`                |
| Number   | `Validation Error: '<field>' must be a Number.`                |
| Boolean  | `Validation Error: '<field>' must be a Boolean.`               |
| Date     | `Validation Error: '<field>' must be a Date.`                  |
| Array    | `Validation Error: '<field>' must be an Array.`                |
| ObjectId | `Validation Error: '<field>' must be a valid ObjectId.`        |

#### **10.1 Error wrapper**

```js picker
function validateOrReport(doc, schema) {
  try {
    return {
      ok: true,
      data: Validator.validate(doc, schema),
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      data: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
```

---

### **11. Security Boundary Card**

`Validator` is not a strict sanitizer.

| Security expectation                 | Actual source behavior                               |
| ------------------------------------ | ---------------------------------------------------- |
| Strip unknown fields                 | ❌ No; extra keys are preserved                       |
| Recursively validate nested input    | ❌ No                                                 |
| Block MongoDB update operators       | ❌ No; raw update objects must be reviewed separately |
| Sanitize HTML or strings             | ❌ No                                                 |
| Coerce values                        | ❌ No                                                 |
| Validate configured top-level fields | ✅ Yes                                                |
| Apply configured defaults            | ✅ Yes                                                |

The validator shallow-clones the full document and iterates schema entries. It does not loop over input keys to remove unknown fields. When used through `Model.save()`, inserts write the whole validated `_doc`, and updates build `$set` from all keys except `_id`.  

#### **11.1 Safe allowlist pattern**

```js picker
const allowed = {
  email: req.body.email,
  role: req.body.role,
};

const validated = Validator.validate(allowed, {
  email: { type: String, required: true },
  role: { type: String, enum: ['admin', 'user'], default: 'user' },
});
```

---

### **12. Transactions and Sessions Card**

`Validator` is session-agnostic. Transactions affect the write command after validation, not the validation rules themselves. `Model.save(options)` forwards options to collection writes, and `MongoClient.executeCommand(...)` injects `lsid`, `txnNumber`, `autocommit`, and `startTransaction` when an active session is present. `ClientSession.withTransaction(...)` wraps start, commit, and abort behavior.    

```js picker
const session = client.startSession();

await session.withTransaction(async (s) => {
  const user = new User({ email: 'ada@example.com' });
  await user.save({ session: s });
});

session.endSession();
```

Execution order:

```text picker
new User(...)
  -> user.save({ session })
  -> user.validate()
  -> Validator.validate(...)
  -> collection insert/update with { session }
  -> command execution receives session metadata
```

---

### **13. Server Validate Command Card**

Do not confuse ORM document validation with MongoDB collection validation commands.

| API                                       | Meaning                                         |
| ----------------------------------------- | ----------------------------------------------- |
| `user.validate()`                         | ORM document validation through `Validator`     |
| `Validator.validate(doc, schema)`         | Direct ORM validation                           |
| `User.validate(options)` static           | Collection/server `validate` command            |
| `Collection.validate(options)`            | Collection/server `validate` command            |
| `Admin.validateCollection(name, options)` | Database/admin helper for collection validation |

Static `Model.validate(options)` forwards to `this._collection().validate(options)`, `Collection.validate(...)` builds a `{ validate: collectionName, ...options }` command, and `Admin.validateCollection(...)` executes a similar command against the parent database.   

```js picker
const user = new User({ email: 'ada@example.com' });

user.validate();       // ORM document validation
await User.validate(); // server collection validation command
```

---

### **14. Tooling and Storage Boundary Card**

| Module         | Validator relationship                                       |
| -------------- | ------------------------------------------------------------ |
| `Schema`       | Migration/index helper; not model validation                 |
| `Migrator`     | Uses raw `Mongo.table('migrations')` paths                   |
| `GridFSBucket` | Stores file metadata/chunks through raw collections          |
| `ChangeStream` | Observes persisted database changes, not validation activity |
| `observer`     | Internal event emitter; `Validator` does not emit into it    |

`Schema` builds indexes through `Mongo.collection(...)`, `Migrator` records migrations through `Mongo.table(...)`, `GridFSBucket` writes files/chunks through raw collections, `ChangeStream` extends `EventEmitter` for database changes, and the global `observer` is a separate `EventEmitter` utility.     

---

### **15. Copy/Paste PR Checklist**

```text picker
RawMongo Validator PR checklist:

Schema:
[ ] Schema is flat and top-level.
[ ] enum/min/max/match rules include explicit supported type.
[ ] Falsy defaults include explicit supported type.
[ ] Array/object defaults use factory functions.
[ ] Nested data is validated separately.
[ ] Unknown fields are intentionally allowed or stripped before validation.

Write path:
[ ] Full-document writes use model.save() or Model.create().
[ ] Raw writes are documented as raw.
[ ] User-controlled raw patches are preflighted with Validator.validate(...).
[ ] user.validate() is not confused with User.validate(options).

Testing:
[ ] Direct Validator.validate tests exist.
[ ] model.validate or save lifecycle tests exist.
[ ] Raw bypass tests exist for intentional raw paths.
[ ] Error-message expectations are covered where surfaced to users.
```

This checklist mirrors the source separation between direct validation, model instance validation/save, raw collection paths, and server-side validation commands.   

---

### **16. Copy/Paste Team Policy**

```text picker
RawMongo validation policy:

1. Validator.validate(doc, schema) is the direct document validation API.

2. Model instance save/create paths are validator-aware:
   - model.validate()
   - model.save()
   - Model.create(...)

3. Raw paths do not validate automatically:
   - Model.native()
   - static Model insert/update/delete helpers
   - Mongo.collection(...)
   - QueryBuilder writes
   - Collection CRUD

4. Schemas must use flat, explicit rule objects with supported type values.

5. Unknown fields are not stripped by Validator. Application boundary code must
   allowlist or sanitize input when strict input control is needed.

6. Collection.validate(...), static Model.validate(...), and
   Admin.validateCollection(...) are server/storage validation commands, not
   ORM document validation.

7. Transactions do not change validator behavior. Validation happens before the
   write command receives session/transaction metadata.
```

---

### **17. Copy/Paste Incident Triage**

```text picker
Validator incident triage:

1. Did this code path call Validator.validate(...), model.validate(), save(), or create()?
   - If no, investigate raw-write bypass or server validate command confusion.

2. Did the error start with "Validation Error:"?
   - If yes, investigate schema rule failure.

3. Did a default fail to appear?
   - Check: schema truthy?
   - Check: write path validator-aware?
   - Check: field was exactly undefined?
   - Check: default declared in schema, not Model.defaults?

4. Did bad data persist despite schema?
   - Search for Model.insertOne/updateOne, Model.native, Mongo.collection,
     QueryBuilder writes, or Collection writes.

5. Did save fail after validation passed?
   - Investigate client bootstrap, session/transaction, or command execution.
```

---

### **18. Copy/Paste Regression Fixtures**

#### **18.1 Safe fixture**

```js picker
export const safeUserSchema = {
  email: { type: String, required: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  role: { type: String, enum: ['admin', 'user'], default: 'user' },
  active: { type: Boolean, default: true },
  tags: { type: Array, default: () => [] },
  createdAt: { type: Date, default: () => new Date() },
};
```

#### **18.2 Unsafe fixture**

```js picker
export const unsafeSchemaExamples = {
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

The unsafe examples are useful in tests and code reviews because they encode the current normalization traps. 

---

### **19. Final Operator Summary**

The most reliable production rule is:

```text picker
Use Validator for explicit, shallow, top-level document validation.
Use Model.save()/Model.create() when validation should be part of persistence.
Use raw APIs only when raw behavior is intentional.
```

Everything else flows from that boundary.

`Validator` is small, synchronous, and predictable when schemas are flat and explicit. It is not recursive, not strict by default, not a sanitizer, not a database service, and not globally applied across RawMongo. That separation is intentional: RawMongo gives you both a validator-aware ORM lane and raw driver-style lanes, and production code should choose between them deliberately. 