---
title: Mental Model
description: CHAPTER 1 — Introduction, Scope, and Mental Model
section: rawmongo-validator
docPath: rawmongo/validator
category: Mental Model
sourceFile: src/rawmongo/driver/validator.js
tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **Table of Contents**

1. [What `Validator` is](#1-what-validator-is)
2. [Public surface and stability](#2-public-surface-and-stability)
3. [When to use it vs not use it](#3-when-to-use-it-vs-not-use-it)
4. [Mental model and lifecycle](#4-mental-model-and-lifecycle)
5. [Quick start](#5-quick-start)
6. [Key constraints you must know](#6-key-constraints-you-must-know)

---

### **1. What `Validator` is**

`Validator` is RawMongo’s small, synchronous ORM-layer validation utility. It validates a plain document against a schema definition, applies default values, enforces a limited set of built-in checks, and returns the validated document. It is exported from RawMongo’s top-level package entry and is invoked by `Model.validate()`, which `Model.save()` calls before persistence when a model defines a schema.   

This module sits above the raw driver surface. In the code shown, `Model.save()` routes through `Validator`, while `Collection` write methods and `QueryBuilder` write methods go straight to insert/update/delete behavior without calling this module. That makes `Validator` part of RawMongo’s higher-level model lifecycle, not part of the driver command path.   

> **Note**
>
> `Validator` is stateless and synchronous. It opens no resources, emits no events, and performs no I/O. Its job is purely to inspect data and either return a document or throw an `Error`. 

---

### **2. Public surface and stability**

The module file exports exactly one public symbol: `Validator`. The class exposes one intended public entry point and two underscore-prefixed helper methods that explain the runtime behavior but should not be treated as stable public API. 

#### **2.1 Export table**

| Export      | Type                   | Purpose                                                 | Stable?     |
| ----------- | ---------------------- | ------------------------------------------------------- | ----------- |
| `Validator` | Class (static utility) | Validate a document against a schema and apply defaults | ✅ Confirmed |

#### **2.2 Class member table**

| Member                           | Kind          | Purpose                           | Returns                                      | Notes                                 |
| -------------------------------- | ------------- | --------------------------------- | -------------------------------------------- | ------------------------------------- |
| `validate(doc, schema)`          | Static method | Main validation entry point       | Original document or validated shallow clone | Throws synchronous `Error` on failure |
| `_normalizeRule(rule)`           | Static helper | Normalizes shorthand schema rules | Rule object                                  | Important internal machinery          |
| `_checkType(field, value, type)` | Static helper | Enforces supported built-in types | `void`                                       | Important internal machinery          |

#### **2.3 Public API vs internal machinery**

##### **Public API**

Use `Validator.validate(doc, schema)` directly when you want manual validation outside the `Model` lifecycle. This is the only behavior this file clearly presents as user-facing. 

##### **Important internal machinery**

`_normalizeRule()` explains why shorthand rules work and why some rule shapes do not behave like full nested schemas. `_checkType()` explains the exact type system this module supports: `String`, `Number`, `Boolean`, `Date`, `Array`, and BSON `ObjectId`. Anything outside that set is not enforced by this file. 

##### **Not part of the stable API**

The class defines no constructor behavior and no instance methods. Although JavaScript allows `new Validator()`, this file does not define any instance-based validation workflow. That matters because `MongoServiceProvider` currently registers `mongo.validator` by constructing `new Validator(manager.db())`, but the `Validator` source itself does not consume constructor arguments or expose instance behavior. Treat the documented API as static, not database-bound.  

---

### **3. When to use it vs not use it**

#### **3.1 Use it when**

| Scenario                                            | Guidance                                                                                                 |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| You want simple field validation for a plain object | Call `Validator.validate(doc, schema)` directly                                                          |
| You want defaults applied before a model save       | Define `static get schema()` on a `Model`; `save()` will call `validate()` first                         |
| You want flat, explicit rules                       | This file works best with direct field rules such as `String`, `Number`, `{ type: String, enum: [...] }` |
| You want predictable sync failures                  | This module throws normal `Error` objects with clear string messages                                     |

#### **3.2 Do not use it when**

| Scenario                                             | Why this module is the wrong fit                                       |
| ---------------------------------------------------- | ---------------------------------------------------------------------- |
| You need recursive nested-object validation          | The file does not recurse into nested schema objects                   |
| You need array element validation such as `[String]` | Array shorthand is normalized, but element types are not enforced here |
| You need coercion or casting                         | Values are checked, not transformed                                    |
| You need custom async validators or hooks            | No async pipeline exists in this file                                  |
| You need unknown fields removed or rejected          | Extra document fields are preserved                                    |
| You need a DB-aware validator service object         | The class is static and stateless                                      |

Use `Model` when you want validation automatically integrated into the save lifecycle. Use `Collection`, `Mongo`, or `QueryBuilder` when you want raw write behavior without this ORM validation path.   

> **Warning**
>
> `Validator` is intentionally small. It is not a full schema engine, not an ODM-style casting layer, and not a recursive validation framework. The safe mental model is: **explicit field checks on a shallow document**. 

---

### **4. Mental model and lifecycle**

#### **4.1 Core mental model**

`Validator` runs a simple per-field pipeline over the schema entries:

```text picker
document + schema
        |
        +--> no schema? ----------> return original input as-is
        |
        v
shallow clone document
        |
        v
for each schema field:
  normalize rule
  read current value
  apply default if value === undefined
  check required
  if value is undefined/null -> skip remaining checks
  check type
  check enum
  check numeric min/max
  check regex match
        |
        v
return validated clone
```

That is the whole validator. There is no hidden state, no deferred execution, and no post-processing phase. 

#### **4.2 What changes, and what does not**

When a schema is present, `validate()` creates `validatedDoc` with a shallow spread (`{ ...doc }`), so top-level fields are copied into a new object before defaults are applied. That means the original top-level object is not mutated by `Validator.validate()`. When no schema is provided, the method returns the original input reference immediately. 

Unknown fields are left alone because the loop iterates over `Object.entries(schema)`, not over document keys. Fields that are in the document but not in the schema survive unchanged in the returned object. 

#### **4.3 Model lifecycle integration**

Inside the ORM, `Model.validate()` reads `this.constructor.schema` and, if present, replaces `this._doc` with the return value of `Validator.validate(...)`. `Model.save()` calls `this.validate()` before deciding whether to insert or update. That makes `Validator` the normalization-and-check step immediately before model persistence. 

```text picker
Model.save()
   |
   v
instance.validate()
   |
   v
Validator.validate(this._doc, this.constructor.schema)
   |
   v
this._doc = validated clone
   |
   v
insertOne(...) or updateOne(...)
```

#### **4.4 Supported validation primitives**

The file supports exactly these built-in checks:

* required
* default
* type: `String`, `Number`, `Boolean`, `Date`, `Array`, `ObjectId`
* enum
* numeric `min` / `max`
* string `match` via `RegExp.test(...)`

There is no recursion, no custom validator callback, no sanitizer, and no transformation step. 

---

### **5. Quick start**

#### **5.1 Direct use**

```js picker
import { Validator, ObjectId } from '#rawmongo';

const schema = {
  name: { type: String, required: true },
  age: { type: Number, min: 13, max: 120 },
  role: { type: String, enum: ['admin', 'user'], default: 'user' },
  teamId: ObjectId,
  createdAt: { type: Date, default: () => new Date() },
};

const input = {
  name: 'Ada',
  age: 19,
  teamId: new ObjectId(),
  extra: true,
};

const output = Validator.validate(input, schema);

console.log(output.role);     // 'user'
console.log(output.extra);    // true
console.log(input.role);      // undefined (top-level input object unchanged)
```

This example uses only rule shapes the module clearly supports. Defaults are applied only when a field is strictly `undefined`; extra fields survive; failures throw immediately.  

##### **Failure example**

```js picker
import { Validator } from '#rawmongo';

Validator.validate(
  { age: 10 },
  { age: { type: Number, min: 13 } }
);

// Throws:
// Error("Validation Error: 'age' must be >= 13")
```

The file throws plain `Error` objects with explicit messages such as required, type, enum, min/max, and invalid format errors. 

#### **5.2 Model-backed use**

```js picker
import { Model, ObjectId } from '#rawmongo';

class User extends Model {
  static get schema() {
    return {
      name: { type: String, required: true },
      age: { type: Number, min: 13 },
      role: { type: String, enum: ['admin', 'user'], default: 'user' },
      teamId: ObjectId,
    };
  }
}

// Assume Model.setClient(client) has already been called during app bootstrap.
const user = new User({ name: 'Ada', age: 19 });
await user.save();

console.log(user.toJSON().role); // 'user'
```

`Model.save()` calls `validate()` first, and `Model.validate()` replaces the model’s internal document with the return value from `Validator.validate(...)`. That is how defaults applied by `Validator` become part of the saved model document. 

> **Tip**
>
> The most reliable schema style in this implementation is the fully explicit form:
>
> ```js picker
> {
>   field: { type: String, required: true, default: 'x', enum: ['x', 'y'] }
> }
> ```
>
> It makes the runtime behavior much easier to reason about than shorthand-like patterns that look recursive or expressive but are not actually implemented by this file. 

---

### **6. Key constraints you must know**

The table below captures the module’s most important runtime truths.

| Behavior                        | What the code actually does                                                            |
| ------------------------------- | -------------------------------------------------------------------------------------- |
| No schema                       | Returns the original input immediately                                                 |
| Schema present                  | Returns a new shallow clone with validated/defaulted top-level fields                  |
| Defaults                        | Applied only when the field value is exactly `undefined`                               |
| Required                        | Fails on `undefined`, `null`, or empty string `''`                                     |
| Extra fields                    | Preserved; not stripped                                                                |
| Type enforcement                | Limited to `String`, `Number`, `Boolean`, `Date`, `Array`, `ObjectId`                  |
| Nested object definitions       | Not recursively validated                                                              |
| Array shorthand like `[String]` | Accepted by rule normalization, but element types are not enforced                     |
| Custom constructors             | Syntactically accepted as `type`, but not enforced unless they match a built-in branch |
| Events / cleanup / resources    | None                                                                                   |

All of these behaviors follow directly from the implementation in `validate()`, `_normalizeRule()`, and `_checkType()`. 

> **Warning**
>
> `_normalizeRule()` uses truthiness checks, not property-existence checks. In practice, that means rule objects without a truthy `type`, truthy `required`, or truthy `default` are converted to `{ type: Object }`. Because `_checkType()` does not enforce `Object`, rule shapes such as:
>
> ```js picker
> { status: { enum: ['draft', 'live'] } }
> { age: { min: 0 } }
> { profile: { email: String } }
> ```
>
> do **not** behave like full enum-only, min-only, or nested-object schemas in this file. The safe form is to include an explicit supported `type` whenever you want `enum`, `min`, `max`, or `match` to matter. 

#### **6.1 Chapter summary**

`Validator` is best understood as a small rule executor, not a general-purpose schema engine. It is strongest when used for explicit, flat field validation and default application, especially inside the `Model.save()` path. It is not the right abstraction for recursive schemas, custom validation graphs, coercion, or rich data-shaping workflows.  


