---
title: Production Governance
description: Production Governance, Review Standards, and Operational Policy
section: rawmongo-validator
docPath: rawmongo/validator
category: RawMongo Validator
sourceFile: src/rawmongo/driver/validator.js
# tags: [rawmongo, validator, schema, conformance]
---

This chapter turns the `Validator` module into a production governance model: how teams should review schemas, decide which write paths must be validated, prevent accidental bypasses, and manage future changes without breaking application behavior.

`Validator` itself is intentionally small. It validates a plain document against a schema, applies defaults, returns the validated object, or throws a plain `Error`. It has no database connection, no async lifecycle, no events, and no cleanup handles. Its main automatic integration point is the `Model` instance path: `model.save()` calls `model.validate()`, and `model.validate()` delegates to `Validator.validate(this._doc, this.constructor.schema)`.  

---

### **1. Governance Principle: Validation Is an Explicit Boundary**

RawMongo does not apply `Validator` globally. Validation is explicit and path-dependent.

```text picker
Validated paths:
  Validator.validate(...)
  model.validate()
  model.save()
  Model.create(...)

Raw paths:
  Model.native()
  Model.insertOne/updateOne/deleteOne/...
  QueryBuilder writes
  Mongo.collection(...)
  Collection CRUD
  Collection.validate(...)
  Admin.validateCollection(...)
```

This follows directly from the source: `Validator` is exported from the package root, model instance validation calls it, `save()` runs instance validation before insert/update, while `Mongo` returns raw collection handles and driver `Collection` methods execute commands directly.     

> **Policy**
>
> A codebase should treat validation as a deliberate application boundary, not as a background guarantee.

---

### **2. Schema Review Standard**

Every schema used with `Validator` should pass a small review checklist before it becomes production behavior.

#### **2.1 Required review checks**

| Review item               | Required standard                                                                   | Why                                                             |
| ------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Explicit supported `type` | Every field with `enum`, `min`, `max`, `match`, or falsy `default` must include one | Avoids `_normalizeRule()` fallback surprises                    |
| Flat field rules          | Rules should target top-level document properties                                   | `Validator` does not recursively traverse nested schema objects |
| Safe defaults             | Arrays and objects should use factory defaults                                      | Avoids shared mutable references                                |
| Falsy defaults            | `false`, `0`, and `''` must be paired with explicit `type`                          | Truthiness-based normalization can otherwise discard intent     |
| Array fields              | Use `{ type: Array }`, not `[String]`                                               | Array-literal descriptors are not enforced                      |
| Custom types              | Do not rely on custom constructors in `type`                                        | `_checkType()` only enforces the built-in branches              |
| Unknown fields            | Decide whether extra fields are acceptable                                          | `Validator` preserves unknown keys                              |

These standards follow from `_normalizeRule()`, which rewrites functions and arrays to `{ type: rule }` and rewrites some plain objects to `{ type: Object }`, and from `_checkType()`, which only enforces `String`, `Number`, `Boolean`, `Date`, `Array`, and `ObjectId`. 

#### **2.2 Approved schema shape**

```js picker
const USER_SCHEMA = {
  name: { type: String, required: true },
  email: { type: String, required: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  age: { type: Number, min: 13 },
  role: { type: String, enum: ['admin', 'user'], default: 'user' },
  active: { type: Boolean, default: true },
  tags: { type: Array, default: () => [] },
  createdAt: { type: Date, default: () => new Date() },
};
```

This shape stays inside the implementation’s reliable path: flat rules, explicit supported types, factory defaults for mutable values, and no nested-schema assumptions. 

#### **2.3 Rejected schema shapes**

```js picker
const unsafeSchema = {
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

Each of these can mislead maintainers. Enum-only, min-only, match-only, and falsy-default-only objects can be normalized into `{ type: Object }`; `[String]` does not enforce array element types; and nested object rules are not recursively validated. 

---

### **3. Write-Path Review Standard**

Schema review is not enough. Reviewers must also inspect the write path.

#### **3.1 Validated write paths**

Use these when the application expects schema defaults and validation to run automatically.

| Path                                | Validation behavior                                                   |
| ----------------------------------- | --------------------------------------------------------------------- |
| `model.validate()`                  | Runs `Validator.validate(...)` if the model class has a truthy schema |
| `model.save(options)`               | Calls `this.validate()` before insert/update                          |
| `Model.create(attributes, options)` | Constructs an instance, then calls `save(options)`                    |

The source shows `Model.create()` creating an instance and calling `save()`, and `save()` running `this.validate()` before using the collection for insert/update. 

```js picker
class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
      role: { type: String, default: 'user' },
    };
  }
}

await User.create({ email: 'ada@example.com' });
```

#### **3.2 Raw write paths**

Use these only when bypassing `Validator` is intentional.

| Path                                 | Governance rule                                                                   |
| ------------------------------------ | --------------------------------------------------------------------------------- |
| `Model.insertOne(...)`               | Require explicit preflight validation when writing user-controlled full documents |
| `Model.updateOne(...)`               | Allow for targeted patches, but do not assume model schema runs                   |
| `Model.native()`                     | Treat as raw driver access                                                        |
| `Mongo.collection(...)`              | Treat as raw collection access                                                    |
| `QueryBuilder.insert/update/delete`  | Treat as raw builder writes                                                       |
| `Collection.insertOne/updateOne/...` | Treat as raw driver commands                                                      |

`Mongo` returns `client.db(dbName).collection(collectionName)`, `Collection` implements command-oriented CRUD directly, and `QueryBuilder` write methods call collection methods without inserting a validator step.   

#### **3.3 Required raw-write annotation**

For code review, raw writes should make their intent clear.

```js picker
// Raw patch path: intentionally bypasses full Model.save() validation.
// Patch shape is validated explicitly before update.
const patch = Validator.validate(
  { role: nextRole },
  { role: { type: String, enum: ['admin', 'user'] } }
);

await User.updateOne({ _id: userId }, { $set: patch });
```

This pattern keeps validation explicit while preserving raw update behavior.  

---

### **4. Error-Handling Policy**

`Validator` throws plain `Error` instances and stops at the first failure. It does not return structured error objects, collect multiple errors, or use custom error subclasses. 

#### **4.1 Application boundary wrapper**

Use a boundary wrapper when exposing validator failures to APIs or UI layers.

```js picker
function validateForRequest(doc, schema) {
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

#### **4.2 Error classification**

| Error source                                             | Recommended classification        |
| -------------------------------------------------------- | --------------------------------- |
| `Validation Error: Field 'x' is required.`               | User/data validation failure      |
| `Validation Error: 'x' must be a String.`                | User/data validation failure      |
| `Validation Error: Field 'x' must be one of [...]`       | User/data validation failure      |
| Generic `TypeError` from malformed `enum` or `match`     | Developer/schema-definition bug   |
| `Database client not set. Call Model.setClient(client).` | Bootstrap/configuration failure   |
| Server error from raw collection command                 | Database/driver operation failure |

`Validator` directly emits the validation messages; the missing-client error belongs to `Model._resolveClient()`, and raw collection/admin errors come from command execution paths outside the validator.   

> **Policy**
>
> Treat malformed schemas as deployment bugs, not user input failures.

---

### **5. Security Review Policy**

`Validator` is useful for field checks, but it is not a complete input-security layer.

#### **5.1 What `Validator` does**

`Validator` can enforce required fields, defaults, supported built-in types, enums, numeric min/max, and regex matches. It checks configured schema fields and returns a shallow clone when a schema is present. 

#### **5.2 What `Validator` does not do**

| Missing behavior           | Security implication                                                   |
| -------------------------- | ---------------------------------------------------------------------- |
| No unknown-field stripping | Extra keys may pass through and later be saved                         |
| No recursive validation    | Nested user input is not deeply protected                              |
| No operator sanitization   | Raw update objects still need application-level review                 |
| No custom async validators | Database-backed uniqueness or authorization checks must live elsewhere |
| No coercion                | Inputs must be normalized before validation if needed                  |
| No event/audit hook        | Log validation failures outside the module                             |

These are not implementation gaps in the documentation; they are source-visible boundaries. The validator loops over schema entries, preserves the rest of the document, and emits no events or observer notifications.  

#### **5.3 Safe boundary pattern**

```js picker
const allowedInput = {
  email: req.body.email,
  role: req.body.role,
};

const validated = Validator.validate(allowedInput, {
  email: { type: String, required: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  role: { type: String, enum: ['admin', 'user'], default: 'user' },
});
```

This pattern uses a manual allowlist before validation, because `Validator` itself does not remove unknown input fields. 

---

### **6. Transaction and Session Policy**

Transactions do not change validation semantics.

`Validator` does not accept a session, inspect transaction state, or call the client. Sessions enter later, when `save(options)` forwards options to collection writes and `MongoClient.executeCommand(...)` injects session and transaction metadata.    

#### **6.1 Approved pattern**

```js picker
const session = client.startSession();

await session.withTransaction(async (s) => {
  const user = new User({ email: 'ada@example.com' });
  await user.save({ session: s });
});

session.endSession();
```

This gives the correct ordering:

```text picker
construct model
  -> validate document
  -> apply defaults
  -> write through collection with session option
  -> driver injects lsid / transaction metadata
```

#### **6.2 Governance rule**

| Requirement                           | Correct path                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------------- |
| Validated transactional insert/update | `model.save({ session })`                                                        |
| Raw transactional patch               | Raw update with `{ session }`, plus explicit `Validator.validate(...)` if needed |
| Transaction-dependent validation rule | Implement outside `Validator` before/after the validator pass                    |

---

### **7. Observability Policy**

The validator has no built-in event stream. It does not emit to `observer`, even though RawMongo has an internal `observer` singleton based on `EventEmitter`.  

#### **7.1 Recommended logging wrapper**

```js picker
function validateWithLogging(doc, schema, label = 'document') {
  try {
    return Validator.validate(doc, schema);
  } catch (err) {
    console.warn(`[validation failed] ${label}:`, err.message);
    throw err;
  }
}
```

#### **7.2 Recommended model wrapper**

```js picker
async function saveWithValidationLog(model, label = model.constructor.name) {
  try {
    return await model.save();
  } catch (err) {
    console.warn(`[save failed] ${label}:`, err.message);
    throw err;
  }
}
```

This reflects the actual observability surface: return values and thrown errors.  

---

### **8. Change-Control Policy for Maintainers**

Small edits to `validator.js` can become breaking changes. The module’s behavior is compact, so consumers may depend on exact edge cases.

#### **8.1 Breaking-change candidates**

| Proposed change                              | Why it is breaking                                                   |
| -------------------------------------------- | -------------------------------------------------------------------- |
| Clone when schema is falsy                   | Changes identity behavior of `Validator.validate(doc, null)`         |
| Deep clone instead of shallow clone          | Changes nested object/reference behavior                             |
| Apply defaults to `null`                     | Changes missing-value semantics                                      |
| Stop treating `''` as missing for `required` | Changes required string behavior                                     |
| Enforce `Object` type                        | Existing schemas normalized to `{ type: Object }` may start throwing |
| Enforce `[String]` as array-of-string        | Existing data may begin failing                                      |
| Aggregate all errors                         | Changes throw timing and error shape                                 |
| Add async validators                         | Changes sync API assumptions                                         |
| Make unknown fields strict by default        | Changes returned document shape                                      |

Each item conflicts with current source-visible behavior in `validate()`, `_normalizeRule()`, or `_checkType()`. 

#### **8.2 Required maintainer tests**

Before changing `Validator`, keep regression coverage for:

```js picker
Validator.validate(doc, null) === doc;
Validator.validate(doc, {}) !== doc;

Validator.validate({}, {
  active: { type: Boolean, default: false },
}).active === false;

Validator.validate({ x: null }, {
  x: { type: String },
}).x === null;
```

Also test that unsupported type descriptors still behave according to the intended release contract. `_checkType()` currently only enforces the six built-in descriptors documented earlier. 

---

### **9. Code Review Checklist**

Use this checklist during pull requests.

#### **9.1 Schema PR checklist**

| Question                                                                | Required answer |
| ----------------------------------------------------------------------- | --------------- |
| Is the schema flat?                                                     | Yes             |
| Are `enum`, `min`, `max`, and `match` paired with explicit `type`?      | Yes             |
| Are falsy defaults paired with explicit `type`?                         | Yes             |
| Are mutable defaults factories?                                         | Yes             |
| Are nested objects validated separately?                                | Yes             |
| Are unknown fields intentionally allowed or stripped before validation? | Decided         |
| Are direct validator tests included?                                    | Yes             |

#### **9.2 Write-path PR checklist**

| Question                                                    | Required answer                                    |
| ----------------------------------------------------------- | -------------------------------------------------- |
| Should this write run model validation?                     | If yes, use `save()` / `create()`                  |
| Is this a raw patch?                                        | If yes, document that it bypasses model validation |
| Is user-controlled data going into raw writes?              | Validate or allowlist explicitly                   |
| Is a transaction involved?                                  | Pass `{ session }` to the write path               |
| Is `User.validate()` being confused with `user.validate()`? | No                                                 |

#### **9.3 Runtime PR checklist**

| Question                                                                                | Required answer |
| --------------------------------------------------------------------------------------- | --------------- |
| Is client bootstrap handled before model saves?                                         | Yes             |
| Does code rely on `MongoClient.connect()` auto-wiring `Model` and `Mongo`?              | Understood      |
| Does code use `mongo.validator` as though it were instance-based?                       | No              |
| Are raw admin/collection `validate` commands clearly distinguished from ORM validation? | Yes             |

`MongoClient.connect()` wires `Model` and `Mongo` to the connected client and default database, while the service provider binds both the `Validator` class and a `mongo.validator` instance-shaped helper. The validator source itself still defines static methods only.   

---

### **10. Production Policy Template**

Teams can adopt the following short policy for RawMongo validation.

```text picker
RawMongo validation policy:

1. All full-document model writes that require validation must use Model.create()
   or model.save().

2. Raw collection, Mongo, QueryBuilder, or static Model writes are considered
   non-validating unless they explicitly call Validator.validate(...) first.

3. All schemas must use flat, explicit rule objects with supported type values.

4. Unknown fields are not stripped by Validator. Boundary code must allowlist
   or sanitize user input before validation when strict input control is needed.

5. Validator errors are synchronous plain Error instances. Application code must
   catch and translate them at request or job boundaries.

6. Server-side collection validate commands are not ORM document validation.
```

This policy exactly matches the implementation boundaries across `validator.js`, `model.js`, `mongo.js`, `builder.js`, `collection.js`, and `admin.js`.      

---

### **11. Chapter Summary**

Production use of `Validator` depends less on memorizing every edge case and more on enforcing a few consistent policies:

1. Treat validation as explicit, not global.
2. Keep schemas flat and typed.
3. Use `save()` / `create()` for validated full-document writes.
4. Treat raw writes as raw unless validation is called manually.
5. Catch synchronous `Error` failures at application boundaries.
6. Do not confuse ORM validation with MongoDB collection/server validation commands.
7. Treat changes to normalization, defaulting, and type enforcement as compatibility-sensitive.

Those policies map directly to the source and keep RawMongo applications predictable under review, migration, incident response, and long-term maintenance.