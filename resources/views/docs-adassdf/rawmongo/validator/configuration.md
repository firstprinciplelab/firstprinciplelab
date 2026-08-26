---
title: Configuration
description: CHAPTER 3 — Configuration, Defaults, and Safe Schema Authoring
section: rawmongo-validator
docPath: rawmongo/validator
category: Configuration,
sourceFile: src/rawmongo/driver/validator.js
tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. What counts as “configuration” for `Validator`**

`Validator` has a very small configuration surface.

It does **not** have constructor options, environment-based behavior, or provider-level runtime flags. The only behavior it actually honors comes from the **schema object** passed into `Validator.validate(doc, schema)`, or from `Model.schema` when validation is reached through `Model.save()`.

#### **1.1 Configuration surface table**

| Surface                                                | Where defined          | Read by `Validator`? | Actual effect                                                                    |
| ------------------------------------------------------ | ---------------------- | -------------------- | -------------------------------------------------------------------------------- |
| `schema` argument to `Validator.validate(doc, schema)` | Call site              | Yes                  | Controls defaults and validation rules                                           |
| `static get schema()` on a `Model` subclass            | Model class            | Yes, indirectly      | `Model.validate()` passes it into `Validator.validate(...)`                      |
| `static get defaults()` on a `Model` subclass          | Model class            | No                   | Declared on `Model`, but not used by `Validator` or the `save()` validation path |
| `new Validator(...)` constructor arguments             | Anywhere               | No                   | The class defines no custom constructor logic                                    |
| Service-provider registration of `mongo.validator`     | `MongoServiceProvider` | No behavioral change | Registers an instance, but the validator logic itself is static and stateless    |
| Environment variables                                  | Process environment    | No                   | No environment-derived validator behavior exists in this file                    |

> **Note**
>
> In practical terms, the validator’s configuration is the schema definition itself. Nothing else changes how rules are interpreted.

---

### **2. Schema container semantics**

Before field-level rules matter, it is important to understand how the **schema container** changes runtime behavior.

#### **2.1 `null`, `undefined`, empty object, and populated object**

| Schema value                             | Validation runs?       | Return identity          | Notes                                  |
| ---------------------------------------- | ---------------------- | ------------------------ | -------------------------------------- |
| `null` / `undefined` / other falsy value | No                     | Original `doc` reference | Completely bypasses cloning and checks |
| `{}`                                     | Yes, but with no rules | New shallow clone        | Useful only if you want a shallow copy |
| Populated object                         | Yes                    | New shallow clone        | Rules are applied per top-level field  |

##### **Example**

```js picker
import { Validator } from '#rawmongo';

const doc = { name: 'Ada' };

const a = Validator.validate(doc, null);
const b = Validator.validate(doc, {});
const c = Validator.validate(doc, { name: String });

console.log(a === doc); // true
console.log(b === doc); // false
console.log(c === doc); // false
```

#### **2.2 Top-level field lookup only**

Rules are applied by direct property lookup:

```js picker
const value = validatedDoc[field];
```

That means schema keys are treated as **literal top-level keys**.

##### **What this means**

| Schema key               | Reads from document as    | Supported?       |
| ------------------------ | ------------------------- | ---------------- |
| `name`                   | `doc.name`                | Yes              |
| `_id`                    | `doc._id`                 | Yes              |
| `profile.email`          | `doc['profile.email']`    | Literal key only |
| Nested object definition | Not traversed recursively | No               |

##### **Example: dot-paths are not resolved**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  'profile.email': { type: String, required: true },
};

Validator.validate(
  { profile: { email: 'ada@example.com' } },
  schema
);

// Throws because it looks for doc['profile.email'], not doc.profile.email
```

> **Warning**
>
> `Validator` is a **flat top-level validator**. It does not walk nested paths and does not recursively validate nested subdocuments.

---

### **3. Rule options deep dive**

Each schema entry is normalized into a rule object, then evaluated field by field.

#### **3.1 Rule option semantics table**

| Option     | Enabled when                                                | Exact behavior                              | Important notes                           |
| ---------- | ----------------------------------------------------------- | ------------------------------------------- | ----------------------------------------- |
| `type`     | `rule.type` is truthy                                       | Calls `_checkType(field, value, rule.type)` | Only a small built-in set is enforced     |
| `required` | `rule.required` is truthy                                   | Rejects `undefined`, `null`, and `''`       | Any truthy value enables it               |
| `default`  | `rule.default !== undefined` and field value is `undefined` | Writes default into returned document       | Functions are called with no arguments    |
| `enum`     | `rule.enum` is truthy                                       | Requires `rule.enum.includes(value)`        | Intended for arrays; not schema-validated |
| `min`      | `rule.min !== undefined` and `typeof value === 'number'`    | Requires `value >= rule.min`                | Numbers only                              |
| `max`      | `rule.max !== undefined` and `typeof value === 'number'`    | Requires `value <= rule.max`                | Numbers only                              |
| `match`    | `rule.match` is truthy and `typeof value === 'string'`      | Requires `rule.match.test(value)`           | Intended for `RegExp`                     |

#### **3.2 `type`**

`type` is the main structural guard, but only a limited set of descriptors are enforced.

##### **Supported built-in type descriptors**

| Descriptor | Actual check                 |
| ---------- | ---------------------------- |
| `String`   | `typeof value === 'string'`  |
| `Number`   | `typeof value === 'number'`  |
| `Boolean`  | `typeof value === 'boolean'` |
| `Date`     | `value instanceof Date`      |
| `Array`    | `Array.isArray(value)`       |
| `ObjectId` | `ObjectId.isValid(value)`    |

##### **Not enforced by `_checkType(...)`**

| Descriptor form                            | Result              |
| ------------------------------------------ | ------------------- |
| `Object`                                   | No type enforcement |
| Custom constructor                         | No type enforcement |
| `[String]` or any array literal descriptor | No type enforcement |
| Any other truthy value                     | No type enforcement |

##### **Safe usage**

```js picker
const schema = {
  name: { type: String, required: true },
  age: { type: Number, min: 13 },
  active: { type: Boolean, default: true },
  createdAt: { type: Date, default: () => new Date() },
  tags: { type: Array, default: () => [] },
};
```

> **Tip**
>
> If you want type enforcement, always use one of the explicitly supported built-ins.

#### **3.3 `required`**

A field is considered missing when its value is:

* `undefined`
* `null`
* `''` (empty string)

Everything else counts as present, including `0`, `false`, `[]`, `{}`, and `NaN`.

##### **Example**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  name: { type: String, required: true },
};

Validator.validate({ name: '' }, schema);
// Throws: Validation Error: Field 'name' is required.
```

##### **Important behavior**

| Value       | Required check passes? |
| ----------- | ---------------------- |
| `undefined` | No                     |
| `null`      | No                     |
| `''`        | No                     |
| `false`     | Yes                    |
| `0`         | Yes                    |
| `[]`        | Yes                    |
| `{}`        | Yes                    |

#### **3.4 `default`**

Defaults are applied only when the field value is **strictly `undefined`**.

They are **not** applied for:

* `null`
* `''`
* `0`
* `false`

##### **Literal default**

```js picker
const schema = {
  role: { type: String, default: 'user' },
};
```

##### **Factory default**

```js picker
const schema = {
  createdAt: { type: Date, default: () => new Date() },
  tags: { type: Array, default: () => [] },
};
```

##### **What the code actually does**

* If the field is `undefined`, the default is used.
* If `default` is a function, it is called with **no arguments**.
* The returned value is written into the validated document immediately.
* The defaulted value then continues through `required`, `type`, `enum`, `min/max`, and `match`.

##### **Default factory cautions**

| Pattern               | Behavior                                                           |
| --------------------- | ------------------------------------------------------------------ |
| `default: () => []`   | Fresh array per validation call                                    |
| `default: []`         | Same array reference reused every time that rule object is reused  |
| `default: () => ({})` | Fresh object per validation call                                   |
| `default: {}`         | Same object reference reused every time that rule object is reused |

> **Warning**
>
> Use factory defaults for arrays and objects. Literal object and array defaults can become shared mutable state.

#### **3.5 `enum`**

`enum` is checked with:

```js picker
rule.enum.includes(value)
```

This is value membership validation only. There is no coercion, no case normalization, and no schema-level protection against malformed enum definitions.

##### **Recommended pattern**

```js picker
const schema = {
  role: { type: String, enum: ['admin', 'user'], default: 'user' },
};
```

##### **Important notes**

| Case                                                  | Result                                 |
| ----------------------------------------------------- | -------------------------------------- |
| `enum` with explicit `type`                           | Predictable                            |
| `enum` without explicit `type` in a plain object rule | Unsafe due to rule normalization       |
| `enum: []`                                            | Rejects every non-nullish value        |
| Non-array `enum` value                                | May throw underlying JavaScript errors |

#### **3.6 `min` / `max`**

`min` and `max` are numeric bounds only.

They run only when:

```js picker
typeof value === 'number'
```

They do **not** validate:

* string length
* array length
* date ranges
* object sizes

##### **Recommended pattern**

```js picker
const schema = {
  age: { type: Number, min: 13, max: 120 },
};
```

##### **Unsafe-looking pattern**

```js picker
const schema = {
  age: { min: 13 },
};
```

That looks reasonable, but it is not safe in this implementation because object-rule normalization can discard `min` when there is no truthy `type`, `required`, or `default`.

#### **3.7 `match`**

`match` runs only for string values and calls:

```js picker
rule.match.test(value)
```

This is intended for `RegExp`.

##### **Recommended pattern**

```js picker
const schema = {
  email: {
    type: String,
    match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  },
};
```

##### **Important notes**

| Case                                                   | Result                                             |
| ------------------------------------------------------ | -------------------------------------------------- |
| `match` with `type: String`                            | Predictable                                        |
| `match` without explicit `type` in a plain object rule | Unsafe due to normalization                        |
| `match` with a non-RegExp truthy value                 | May throw underlying errors                        |
| Global or sticky regex (`/g`, `/y`)                    | `RegExp.test()` state may carry across validations |

> **Tip**
>
> Prefer non-global regexes for schema matching.

---

### **4. Rule normalization: the most important configuration rule**

Before validation starts, each schema entry passes through `_normalizeRule(rule)`.

This is where the validator becomes either predictable or surprising.

#### **4.1 Supported shorthand forms**

| Authoring form     | Normalized form      | Safe? |
| ------------------ | -------------------- | ----- |
| `name: String`     | `{ type: String }`   | Yes   |
| `age: Number`      | `{ type: Number }`   | Yes   |
| `active: Boolean`  | `{ type: Boolean }`  | Yes   |
| `createdAt: Date`  | `{ type: Date }`     | Yes   |
| `tags: Array`      | `{ type: Array }`    | Yes   |
| `teamId: ObjectId` | `{ type: ObjectId }` | Yes   |

#### **4.2 Array shorthand is not element validation**

Any array literal rule is normalized to:

```js picker
{ type: thatArray }
```

But `_checkType(...)` only enforces the **`Array` constructor**, not array literals.

##### **Examples**

| Authoring form   | Normalized form      | What actually happens                      |
| ---------------- | -------------------- | ------------------------------------------ |
| `tags: [String]` | `{ type: [String] }` | No array-ness check; no element-type check |
| `tags: []`       | `{ type: [] }`       | No array-ness check                        |

##### **Rewrite it as**

```js picker
const schema = {
  tags: { type: Array, default: () => [] },
};
```

#### **4.3 Plain object fallback to `{ type: Object }`**

If a rule is a plain object and **does not have a truthy** `type`, `required`, or `default`, `_normalizeRule(...)` rewrites it to:

```js picker
{ type: Object }
```

That is critical, because `_checkType(...)` does **not** enforce `Object`.

##### **This affects more than nested objects**

| Rule you wrote                | Normalized result  | Why it matters                             |
| ----------------------------- | ------------------ | ------------------------------------------ |
| `{ enum: ['draft', 'live'] }` | `{ type: Object }` | `enum` is lost                             |
| `{ min: 0 }`                  | `{ type: Object }` | `min` is lost                              |
| `{ max: 10 }`                 | `{ type: Object }` | `max` is lost                              |
| `{ match: /x/ }`              | `{ type: Object }` | `match` is lost                            |
| `{ default: false }`          | `{ type: Object }` | `default` is lost because `false` is falsy |
| `{ default: 0 }`              | `{ type: Object }` | `default` is lost because `0` is falsy     |
| `{ default: '' }`             | `{ type: Object }` | `default` is lost because `''` is falsy    |
| `{ profile: String }`         | `{ type: Object }` | Nested schema intent is lost               |

> **Warning**
>
> The validator does **not** check whether those properties exist. It checks whether `type`, `required`, and `default` are **truthy**.

#### **4.4 Safe rewrite table**

| Unsafe-looking form                       | Problem                                  | Safe rewrite                                            |
| ----------------------------------------- | ---------------------------------------- | ------------------------------------------------------- |
| `{ status: { enum: ['draft', 'live'] } }` | `enum` can be discarded by normalization | `{ status: { type: String, enum: ['draft', 'live'] } }` |
| `{ age: { min: 13 } }`                    | `min` can be discarded                   | `{ age: { type: Number, min: 13 } }`                    |
| `{ email: { match: /@/ } }`               | `match` can be discarded                 | `{ email: { type: String, match: /@/ } }`               |
| `{ active: { default: false } }`          | Falsy default can be discarded           | `{ active: { type: Boolean, default: false } }`         |
| `{ count: { default: 0 } }`               | Falsy default can be discarded           | `{ count: { type: Number, default: 0 } }`               |
| `{ tags: [String] }`                      | Array descriptor not enforced            | `{ tags: { type: Array } }`                             |
| `{ profile: { email: String } }`          | Nested schema not supported              | Validate `profile` separately or flatten the schema     |

---

### **5. Validation order and option precedence**

The validator runs options in a fixed order.

#### **5.1 Actual execution order**

1. Normalize the rule
2. Read the current field value
3. Apply `default` if the value is `undefined`
4. Check `required`
5. Skip remaining checks if the value is `undefined` or `null`
6. Check `type`
7. Check `enum`
8. Check numeric `min` / `max`
9. Check string `match`

#### **5.2 Why this order matters**

##### **Defaults happen before required**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  role: { type: String, required: true, default: 'user' },
};

console.log(Validator.validate({}, schema));
// { role: 'user' }
```

##### **A default can still fail**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  role: { type: String, required: true, default: '' },
};

Validator.validate({}, schema);
// Throws because '' still fails required
```

##### **`null` bypasses later checks when not required**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  email: { type: String, match: /@/ },
};

console.log(Validator.validate({ email: null }, schema));
// { email: null }
```

##### **Empty string does not bypass later checks**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  email: { type: String, match: /@/ },
};

Validator.validate({ email: '' }, schema);
// Type passes, regex runs, and validation fails
```

#### **5.3 Behavior matrix**

| Input value | Default applied?   | Required may fail?                  | Later checks run?       |
| ----------- | ------------------ | ----------------------------------- | ----------------------- |
| `undefined` | Yes, if configured | Yes, after default if still missing | No if still `undefined` |
| `null`      | No                 | Yes if required                     | No if not required      |
| `''`        | No                 | Yes if required                     | Yes if not required     |
| `0`         | No                 | No                                  | Yes                     |
| `false`     | No                 | No                                  | Yes                     |

---

### **6. Recommended schema authoring patterns**

`Validator` is strongest when schemas are flat, explicit, and built from supported rule shapes.

#### **6.1 Pattern: flat explicit write schema**

This is the safest general-purpose pattern.

```js picker
import { Validator, ObjectId } from '#rawmongo';

const userSchema = {
  name: { type: String, required: true },
  email: { type: String, required: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  age: { type: Number, min: 13 },
  role: { type: String, enum: ['admin', 'user'], default: 'user' },
  active: { type: Boolean, default: true },
  teamId: { type: ObjectId },
  createdAt: { type: Date, default: () => new Date() },
};
```

#### **6.2 Pattern: optional nullable field**

Because `null` skips later checks when the field is not required, nullable optional fields work naturally.

```js picker
const schema = {
  nickname: { type: String },
};

Validator.validate({ nickname: null }, schema);
// Passes
```

Use this only when `null` is intentionally acceptable.

#### **6.3 Pattern: insert-time timestamps**

Factory defaults are the right pattern for timestamps.

```js picker
const schema = {
  createdAt: { type: Date, default: () => new Date() },
  updatedAt: { type: Date, default: () => new Date() },
};
```

#### **6.4 Pattern: reference field**

Use `ObjectId` when you want BSON validity-based ID checks.

```js picker
import { Validator, ObjectId } from '#rawmongo';

const schema = {
  ownerId: { type: ObjectId, required: true },
};
```

#### **6.5 Pattern: array presence only**

The validator can confirm that a field is an array, but not what the array contains.

```js picker
const schema = {
  tags: { type: Array, default: () => [] },
};
```

If you need element-level validation, do it outside this module.

#### **6.6 Pattern: model-backed validation**

Use `Model.schema` when you want validation to happen automatically on `save()`.

```js picker
import { Model } from '#rawmongo';

class User extends Model {
  static get schema() {
    return {
      name: { type: String, required: true },
      role: { type: String, default: 'user' },
      createdAt: { type: Date, default: () => new Date() },
    };
  }
}
```

#### **6.7 Pattern: intentionally schemaless model**

If you do not want validator behavior, return `null` from `schema` or leave the default `Model.schema` in place.

```js picker
import { Model } from '#rawmongo';

class EventLog extends Model {
  static get schema() {
    return null;
  }
}
```

That bypasses validation entirely.

---

### **7. Configuration forms that `Validator` does not support**

This chapter is as much about what **not** to configure as what to configure.

#### **7.1 Unsupported or misleading forms**

| Need                                      | Does `Validator` support it? | What the code actually does                               |
| ----------------------------------------- | ---------------------------- | --------------------------------------------------------- |
| Nested object validation                  | No                           | Nested-looking object rules are normalized, not traversed |
| Dot-path validation                       | No                           | Keys are treated literally                                |
| Array element validation                  | No                           | `[String]` is not enforced                                |
| Custom validator callbacks                | No                           | No hook exists                                            |
| Async validation                          | No                           | Everything is synchronous                                 |
| Coercion / casting                        | No                           | Values are checked, not transformed                       |
| Unknown-field stripping                   | No                           | Extra fields are preserved                                |
| Strict object shape validation            | No                           | Only configured top-level keys are inspected              |
| Custom type enforcement for user classes  | No                           | Unsupported `type` descriptors silently pass              |
| Model-level defaults via `Model.defaults` | No                           | `Model.validate()` only reads `this.constructor.schema`   |

#### **7.2 Example: `Model.defaults` is not part of validator behavior**

The `Model` class defines:

```js picker
static get defaults() {
  return null;
}
```

But the validation path is:

```js picker
const schema = this.constructor.schema;
this._doc = Validator.validate(this._doc, schema);
```

That means defaults come from **schema rules**, not from `Model.defaults`.

> **Note**
>
> If you want automatic values during validation, put them in `schema` as `default`, not in `Model.defaults`.

---

### **8. Built-in presets: none**

`Validator` does not provide named presets, environment modes, or configuration profiles.

There is no:

* dev mode
* production mode
* strict mode
* safe mode
* cast mode
* recursive mode

#### **8.1 Safe production baseline**

Although there are no built-in presets, this is the safest authoring baseline for real applications:

| Recommendation                                 | Why                                                       |
| ---------------------------------------------- | --------------------------------------------------------- |
| Use explicit rule objects with explicit `type` | Avoids normalization surprises                            |
| Keep schemas flat                              | Nested validation is not implemented                      |
| Use factory defaults for arrays/objects        | Avoid shared mutable references                           |
| Pair `enum` with explicit `type`               | Prevents enum-only rules from being discarded             |
| Pair `match` with `type: String`               | Makes string intent explicit                              |
| Pair `min` / `max` with `type: Number`         | Prevents rule loss and clarifies semantics                |
| Use `type: Array`, not `[String]`              | The validator only enforces array-ness, not element types |
| Treat `null` acceptance as intentional         | Optional `null` bypasses later checks                     |

---

### **9. Chapter summary**

The validator’s configuration model is intentionally small, but it has sharp edges.

The most important rules to remember are:

1. The real configuration surface is the **schema object**.
2. Validation is **flat and top-level only**.
3. The safest schema style is **explicit rule objects with explicit supported types**.
4. `default`, `required`, `enum`, `min/max`, and `match` all depend on **normalization behavior**.
5. `Model.defaults` is **not** part of the validator path.
6. Nested objects, dot-paths, array element schemas, and custom validator hooks are **not implemented**.

If you author schemas with those constraints in mind, `Validator` stays predictable and useful.


