---
title: Exhaustive API Reference
description: CHAPTER 2 — Exhaustive API Reference & Validation Rule Semantics
section: rawmongo-validator
docPath: rawmongo/validator
category: Exhaustive API Reference
sourceFile: src/rawmongo/driver/validator.js
# tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. API Reference Overview**

This chapter documents the exact API surface of `src/rawmongo/orm/validator.js`, including the only intended public entry point, the helper methods that explain its runtime behavior, and the real rule shapes the implementation actually enforces. `Validator` is also re-exported from RawMongo’s package entry.  

#### **1.1 Top-level export table**

| Export      | Type                   | Purpose                                                            | Stable?     |
| ----------- | ---------------------- | ------------------------------------------------------------------ | ----------- |
| `Validator` | Class (static utility) | Validate a document against a schema definition and apply defaults | ✅ Confirmed |

#### **1.2 Class member table**

| Member                           | Kind          | Purpose                           | Returns                                 | Notes                        |
| -------------------------------- | ------------- | --------------------------------- | --------------------------------------- | ---------------------------- |
| `validate(doc, schema)`          | Static method | Main validation entry point       | `doc` or validated shallow clone        | Public API                   |
| `_normalizeRule(rule)`           | Static helper | Normalizes shorthand rule shapes  | Normalized rule object or original rule | Important internal machinery |
| `_checkType(field, value, type)` | Static helper | Enforces supported built-in types | `void`                                  | Important internal machinery |

#### **1.3 Event table**

| Event | Payload | When it fires | Notes                       |
| ----- | ------- | ------------- | --------------------------- |
| None  | —       | Never         | `Validator` emits no events |

#### **1.4 Public API**

The public API for this module is `Validator.validate(doc, schema)`. It is synchronous, non-chainable, returns plain JavaScript objects, and throws plain `Error` instances on validation failure. 

#### **1.5 Important internal machinery**

`_normalizeRule(rule)` and `_checkType(field, value, type)` are the internal helpers that make shorthand rules work and define the module’s actual type system. They are useful to understand, but they should not be treated as stable extension points. 

#### **1.6 Not part of the stable API**

Constructing `new Validator()` is unnecessary for normal use. This file defines no custom constructor and no instance methods. Elsewhere, RawMongo’s service provider creates `new Validator(manager.db())`, but the class itself does not consume constructor arguments or expose instance behavior here. Treat that as compatibility plumbing, not as the recommended usage pattern.  

> **Note**
>
> The safest consumer contract is: **import `Validator`, then call `Validator.validate(...)` directly**.

---

### **2. `Validator.validate(doc, schema)`**

#### **2.1 Signature**

```js picker
Validator.validate(doc, schema)
```

This method validates a document against a schema definition, applies defaults, and returns the result. If `schema` is falsy, it returns the original `doc` immediately without cloning or validating anything. 

#### **2.2 Parameters**

| Parameter | Type     | Required       | Meaning                     | Notes                                                       |
| --------- | -------- | -------------- | --------------------------- | ----------------------------------------------------------- |
| `doc`     | `Object` | Yes            | Source document to validate | The module does not separately validate the parameter shape |
| `schema`  | `Object` | No in practice | Field-to-rule map           | Falsy values bypass validation entirely                     |

#### **2.3 Return value**

| Case                                      | Return value       | Identity semantics              |
| ----------------------------------------- | ------------------ | ------------------------------- |
| `schema` is falsy                         | Original `doc`     | Same reference                  |
| `schema` is present and validation passes | Validated document | New **shallow** top-level clone |

The clone is created with `{ ...doc }`, so top-level mutation is avoided when a schema is present, but nested objects and arrays already inside `doc` remain shared by reference. 

#### **2.4 Side effects, state changes, and lifecycle**

| Aspect                       | Actual behavior                      |
| ---------------------------- | ------------------------------------ |
| Top-level input mutation     | Not mutated when a schema is present |
| Nested object/array identity | Shared, because cloning is shallow   |
| Defaults                     | Written into the returned object     |
| Unknown fields               | Preserved                            |
| Emitted events               | None                                 |
| Resource lifecycle           | None                                 |
| Cleanup required             | None                                 |
| Chainability                 | None; returns a document, not `this` |

#### **2.5 Validation contract**

The method runs the following pipeline for each schema field, in order. 

1. Normalize the rule with `_normalizeRule(...)`.
2. Read the current field value from the cloned document.
3. Apply `default` only when the current value is exactly `undefined`.
4. Enforce `required`.
5. If the value is `undefined` or `null` and not required, stop processing that field.
6. Enforce `type`.
7. Enforce `enum`.
8. Enforce numeric `min` / `max`.
9. Enforce string `match`.

> **Important**
>
> Defaults are applied **before** `required`, and defaulted values still go through the remaining checks. A bad default can still fail type, enum, min/max, match, or even required if it resolves to `null` or `''`. 

#### **2.6 Throws / errors**

`validate()` throws plain `Error` objects. It does not wrap or subclass them. Visible validator-generated messages are documented in [Section 7](#7-exact-errors-and-important-edge-cases). 

#### **2.7 Runtime environment**

This module is pure synchronous logic. It performs no I/O and uses no sockets, streams, timers, or event emitters. Its only direct dependency in this file is the package’s BSON alias, from which it reads `ObjectId`. 

#### **2.8 Examples**

##### **Example 1 — direct validation with defaults and extra fields preserved**

```js picker
import { Validator, ObjectId } from '#rawmongo';

const schema = {
  name: { type: String, required: true },
  role: { type: String, default: 'user', enum: ['admin', 'user'] },
  age: { type: Number, min: 13 },
  teamId: { type: ObjectId },
};

const input = {
  name: 'Ada',
  age: 19,
  teamId: '507f1f77bcf86cd799439011',
  extra: true,
};

const output = Validator.validate(input, schema);

console.log(output);
// {
//   name: 'Ada',
//   age: 19,
//   teamId: '507f1f77bcf86cd799439011',
//   extra: true,
//   role: 'user'
// }

console.log(input.role);   // undefined
console.log(output.extra); // true
```

##### **Example 2 — no schema means pass-through by reference**

```js picker
import { Validator } from '#rawmongo';

const input = { a: 1 };
const output = Validator.validate(input, null);

console.log(output === input); // true
```

##### **Example 3 — model integration**

`Model.validate()` assigns the return value of `Validator.validate(...)` back into `this._doc`, and `Model.save()` calls `this.validate()` before insert or update. That means model saves inherit the same defaulting and validation rules documented here. 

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

// Assuming Model.setClient(client) has already been called somewhere in app setup:
const user = new User({ name: 'Ada' });
await user.save();

console.log(user.toJSON().role); // 'user'
```

---

### **3. Validation Rule Object Deep Dive**

The schema is a plain object whose values are interpreted as validation rules. The implementation supports constructor shorthand, array shorthand, and object rules, but not all of those shapes behave equally well. The table below reflects what the code actually reads. 

#### **3.1 Rule options table**

| Option     | Type                         |         Default | Meaning                                        | Notes                                           |
| ---------- | ---------------------------- | --------------: | ---------------------------------------------- | ----------------------------------------------- |
| `type`     | Constructor or other value   |         Omitted | Type descriptor                                | Only certain built-ins are enforced             |
| `required` | Truthy / falsy value         | Falsy / omitted | Field must not be `undefined`, `null`, or `''` | Empty string counts as missing                  |
| `default`  | Any value or function        |         Omitted | Default used when field is `undefined`         | Functions are called with no arguments          |
| `enum`     | Array-like in intended usage |         Omitted | Allowed values                                 | Checked with `.includes(...)`                   |
| `min`      | Number                       |         Omitted | Numeric lower bound                            | Only evaluated when `typeof value === 'number'` |
| `max`      | Number                       |         Omitted | Numeric upper bound                            | Only evaluated when `typeof value === 'number'` |
| `match`    | `RegExp` in intended usage   |         Omitted | String pattern check                           | Checked with `.test(...)`                       |

#### **3.2 Safe rule shapes**

These are the most reliable rule shapes for this implementation:

```js picker
const schema = {
  name: { type: String, required: true },
  age: { type: Number, min: 13, max: 120 },
  role: { type: String, enum: ['admin', 'user'], default: 'user' },
  active: { type: Boolean, default: true },
  createdAt: { type: Date, default: () => new Date() },
  tags: { type: Array, default: () => [] },
};
```

> **Tip**
>
> Use a **factory function** for object and array defaults:
>
> ```js picker
> { type: Array, default: () => [] }
> { type: Object, default: () => ({}) }
> ```
>
> A literal object or array default is assigned directly and can be shared across multiple validations. 

#### **3.3 Execution-order consequences**

A few behaviors fall directly out of the execution order. 

| Scenario                                                | Actual result                                                                      |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Missing required field with valid default               | Passes after default is applied                                                    |
| Missing field with `default: null` and `required: true` | Fails required                                                                     |
| Field value is `null` and not required                  | Type/enum/min/max/match are skipped                                                |
| Field value is `''` and not required                    | Type/enum/min/max/match still run, because only `undefined` and `null` are skipped |
| Field value is `false`, `0`, or `''`                    | Default is **not** applied, because only `undefined` triggers defaulting           |

##### **Example — default satisfies required**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  role: { type: String, required: true, default: 'user' },
};

console.log(Validator.validate({}, schema));
// { role: 'user' }
```

##### **Example — literal array default is shared**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  tags: { type: Array, default: [] },
};

const a = Validator.validate({}, schema);
const b = Validator.validate({}, schema);

console.log(a.tags === b.tags); // true
```

---

### **4. `_normalizeRule(rule)` — Important Internal Machinery**

`_normalizeRule(rule)` is called for every schema entry before validation begins. It is the reason constructor shorthand works, but it is also the source of several important edge cases. 

#### **4.1 Signature**

```js picker
Validator._normalizeRule(rule)
```

#### **4.2 Normalization table**

| Input rule shape                   | Normalized result    | Practical meaning                        |
| ---------------------------------- | -------------------- | ---------------------------------------- |
| `String`                           | `{ type: String }`   | Good shorthand                           |
| `Number`                           | `{ type: Number }`   | Good shorthand                           |
| `Boolean`                          | `{ type: Boolean }`  | Good shorthand                           |
| `Date`                             | `{ type: Date }`     | Good shorthand                           |
| `Array`                            | `{ type: Array }`    | Good shorthand                           |
| `ObjectId`                         | `{ type: ObjectId }` | Good shorthand                           |
| `[String]`                         | `{ type: [String] }` | Normalized, but **not enforced** later   |
| `{ type: String, required: true }` | Unchanged            | Good explicit rule                       |
| `{ email: String }`                | `{ type: Object }`   | Not recursive validation                 |
| `{ enum: ['draft', 'live'] }`      | `{ type: Object }`   | Enum-only rule becomes unsafe/no-op-ish  |
| `{ min: 0 }`                       | `{ type: Object }`   | Min-only rule becomes unsafe/no-op-ish   |
| `{ match: /x/ }`                   | `{ type: Object }`   | Match-only rule becomes unsafe/no-op-ish |

#### **4.3 Why this happens**

The helper uses truthiness checks:

```js picker
if (typeof rule === 'object' && rule !== null && !rule.type && !rule.required && !rule.default) {
  return { type: Object };
}
```

That means it does **not** check whether the properties merely exist. It checks whether `type`, `required`, and `default` are truthy. As a result, rule objects that omit a truthy `type` and only contain things like `enum`, `min`, `match`, or falsy defaults are reinterpreted as `{ type: Object }`. 

> **Warning**
>
> This module does **not** implement recursive nested-object validation. A nested object-looking rule is normalized to `{ type: Object }`, and `Object` is not one of the types enforced by `_checkType(...)`. In practice, nested object definitions become flexible pass-through fields unless other checks happen to fail first. 

#### **4.4 Array shorthand caveat**

Array shorthand is especially important:

```js picker
import { Validator } from '#rawmongo';

const schema = { tags: [String] };

console.log(Validator.validate({ tags: 'not-an-array' }, schema));
// { tags: 'not-an-array' }
```

That passes in this implementation because `[String]` becomes `{ type: [String] }`, and `_checkType(...)` has no branch for that descriptor. It does **not** enforce array-ness, and it does **not** enforce element types. 

---

### **5. `_checkType(field, value, type)` — Important Internal Machinery**

`_checkType(...)` enforces the real type system of this module. It is narrow by design: only six branches are implemented. Everything else falls through with no type error. 

#### **5.1 Signature**

```js picker
Validator._checkType(field, value, type)
```

#### **5.2 Supported built-in type descriptors**

| `type` value | Check performed              | Failure message pattern               |
| ------------ | ---------------------------- | ------------------------------------- |
| `String`     | `typeof value === 'string'`  | `'<field>' must be a String.`         |
| `Number`     | `typeof value === 'number'`  | `'<field>' must be a Number.`         |
| `Boolean`    | `typeof value === 'boolean'` | `'<field>' must be a Boolean.`        |
| `Date`       | `value instanceof Date`      | `'<field>' must be a Date.`           |
| `Array`      | `Array.isArray(value)`       | `'<field>' must be an Array.`         |
| `ObjectId`   | `ObjectId.isValid(value)`    | `'<field>' must be a valid ObjectId.` |

#### **5.3 Unsupported or non-enforced descriptors**

These descriptors are **not** enforced by `_checkType(...)` in this file:

| Descriptor example                         | Actual behavior            |
| ------------------------------------------ | -------------------------- |
| `Object`                                   | No type error is generated |
| Custom constructor like `UserId`           | No type error is generated |
| Array shorthand descriptor like `[String]` | No type error is generated |
| Any other unrecognized value               | No type error is generated |

> **Note**
>
> `ObjectId` validation is **validity-based**, not instance-based. The helper accepts any value for which `ObjectId.isValid(value)` returns true. 

##### **Example — `Date` must be an actual `Date` instance**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  createdAt: { type: Date },
};

Validator.validate(
  { createdAt: '2026-03-26T00:00:00.000Z' },
  schema
);

// Throws: Error("Validation Error: 'createdAt' must be a Date.")
```

##### **Example — use `type: Array`, not `[String]`, when you need array-ness**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  tags: { type: Array },
};

Validator.validate(
  { tags: 'not-an-array' },
  schema
);

// Throws: Error("Validation Error: 'tags' must be an Array.")
```

---

### **6. Integration Points**

`Validator` is re-exported from RawMongo’s package entry, so applications can import it without reaching into the module’s internal file path. 

Inside the higher-level ORM, `Model.validate()` reads `this.constructor.schema` and assigns `this._doc = Validator.validate(this._doc, schema)`. `Model.save()` then calls `this.validate()` before insert or update. That makes `Validator` the document-checking step in the model save lifecycle when a model defines a schema. 

A separate compatibility quirk exists in the service provider: it registers `'mongo.validator'` as `new Validator(manager.db())`. Because `Validator` itself defines no instance methods or constructor logic in this file, consumers should still prefer the static API documented above. 

---

### **7. Exact Errors and Important Edge Cases**

#### **7.1 Exact validator-generated errors**

These are the visible `Error` messages generated directly by this module. 

| Condition                | Error message pattern                                          |
| ------------------------ | -------------------------------------------------------------- |
| Required check fails     | `Validation Error: Field '<field>' is required.`               |
| Enum check fails         | `Validation Error: Field '<field>' must be one of [<values>].` |
| Numeric min fails        | `Validation Error: '<field>' must be >= <min>`                 |
| Numeric max fails        | `Validation Error: '<field>' must be <= <max>`                 |
| String regex check fails | `Validation Error: '<field>' format is invalid.`               |
| String type check fails  | `Validation Error: '<field>' must be a String.`                |
| Number type check fails  | `Validation Error: '<field>' must be a Number.`                |
| Boolean type check fails | `Validation Error: '<field>' must be a Boolean.`               |
| Date type check fails    | `Validation Error: '<field>' must be a Date.`                  |
| Array type check fails   | `Validation Error: '<field>' must be an Array.`                |
| ObjectId check fails     | `Validation Error: '<field>' must be a valid ObjectId.`        |

#### **7.2 Important edge cases**

The following behaviors are not bugs in this documentation. They are the direct result of the implementation. 

| Edge case                                                                | Actual behavior                                                       | Safer pattern                                             |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------- | --------------------------------------------------------- |
| Falsy `schema`                                                           | Validation is skipped and the original document reference is returned | Pass a real schema object when you need cloning or checks |
| `default` with `null`, `0`, `false`, or `''` already present in document | Default is **not** applied                                            | Remember: only `undefined` triggers defaults              |
| `required` on empty string                                               | `''` is treated as missing                                            | Use this intentionally for string presence checks         |
| Unknown fields                                                           | Preserved unchanged                                                   | Strip extras elsewhere if your app needs that             |
| Nested objects in schema                                                 | Not recursively validated                                             | Flatten rules or validate nested data separately          |
| `[String]` shorthand                                                     | Does not enforce array-ness or item types                             | Use `{ type: Array }` for basic array checks              |
| Custom constructors in `type`                                            | No enforcement unless helper has a branch                             | Write separate custom validation outside this module      |
| Literal object/array defaults                                            | Same reference can be reused across validations                       | Use `default: () => ({})` or `default: () => []`          |
| `match` with global/sticky regex                                         | `RegExp.test(...)` state can leak between calls                       | Prefer non-global regexes for schema matching             |
| `NaN` with `type: Number`                                                | Passes type check, and min/max do not reject it                       | Pre-check or sanitize numeric input before validation     |

> **Warning**
>
> The module does **not** validate the schema definition itself. Bad `enum` or `match` values can throw underlying JavaScript errors instead of neat validator errors, because the code calls `.includes(...)`, `.join(...)`, and `.test(...)` directly. 

---

### **8. Summary**

`Validator` has one real public contract: `Validator.validate(doc, schema)`. It is synchronous, shallow, explicit, and reliable when you use flat rule objects with supported built-in types. It becomes much less predictable when you rely on nested-object schemas, array shorthand like `[String]`, or custom constructors in `type`. The safest production style is: **always use explicit rule objects with an explicit supported `type`**. 


