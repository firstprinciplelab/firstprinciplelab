---
title: Recipes & Real-World Patterns
description: CHAPTER 4 — Recipes & Real-World Patterns
section: rawmongo-validator
docPath: rawmongo/validator
category: Recipes & Real-World Patterns
sourceFile: src/rawmongo/driver/validator.js
# tags: [rawmongo, validator, schema, conformance]
---


*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter turns the `Validator` runtime rules into concrete, production-friendly patterns.

The module is small, synchronous, and stateless. That means most real-world usage falls into two buckets:

1. direct validation of plain documents
2. automatic validation through `Model.save()`

The recipes below stay tightly grounded in what the code actually supports: flat field validation, default application, a narrow built-in type system, and model-save integration.

> **Note**
>
> These recipes intentionally avoid pretending that `Validator` is a full ODM schema engine. It is not recursive, does not cast values, does not strip unknown fields, and does not validate array element types.

#### **1.1 Recipe map**

| Recipe | Focus                                                 |
| ------ | ----------------------------------------------------- |
| 1      | Minimal flat schema with required fields and defaults |
| 2      | Optional nullable fields                              |
| 3      | Safe enum validation                                  |
| 4      | Numeric guardrails with `min` / `max`                 |
| 5      | Regex-backed string validation                        |
| 6      | `ObjectId` reference fields                           |
| 7      | Arrays with safe defaults                             |
| 8      | Model-backed validation on `save()`                   |
| 9      | Handling validation failures cleanly                  |
| 10     | Intentional schemaless pass-through                   |
| 11     | Validating nested data in stages                      |
| 12     | Safe falsy defaults (`false`, `0`, `''`)              |

---

### **2. Recipe 1 — Minimal Flat Schema with Required Fields and Defaults**

#### **Scenario**

You want a small schema that:

* requires a name
* applies a default role
* keeps unknown fields untouched

#### **Code**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  name: { type: String, required: true },
  role: { type: String, default: 'user' },
};

const input = {
  name: 'Ada',
  active: true,
};

const output = Validator.validate(input, schema);

console.log(output);
// { name: 'Ada', active: true, role: 'user' }

console.log(input);
// { name: 'Ada', active: true }
```

#### **Explanation**

This is the most natural way to use `Validator`.

It works well because:

* the schema is flat
* every important rule has an explicit `type`
* the default applies only when `role` is `undefined`
* extra fields such as `active` are preserved

#### **Gotchas**

* `required` rejects `undefined`, `null`, and `''`
* defaults do **not** apply when a field is already `null`, `false`, `0`, or `''`
* the returned object is a **shallow clone**, not a deep clone

#### **Best practices**

Use explicit rule objects even when shorthand would work. This keeps future additions like `enum`, `match`, or `min` predictable.

---

### **3. Recipe 2 — Optional Fields That May Be `null`**

#### **Scenario**

You want a field that is optional and may intentionally be `null`.

#### **Code**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  nickname: { type: String },
  bio: { type: String },
};

console.log(
  Validator.validate(
    { nickname: null, bio: 'Hello' },
    schema
  )
);
// { nickname: null, bio: 'Hello' }
```

#### **Explanation**

When a field is **not required**, `Validator` skips later checks for `undefined` and `null`.

That means `null` is a valid way to represent “present, but intentionally empty” for optional fields.

#### **Gotchas**

This skip only applies to `undefined` and `null`.

It does **not** apply to `''`.

```js picker
import { Validator } from '#rawmongo';

const schema = {
  email: { type: String, match: /@/ },
};

Validator.validate({ email: '' }, schema);
// String check passes, regex check runs, and this will fail
```

#### **Best practices**

Use `null` intentionally. If your application treats `null` as invalid, enforce that outside this module or mark the field `required`.

---

### **4. Recipe 3 — Safe Enum Validation**

#### **Scenario**

You want to restrict a field to a known list of values.

#### **Code**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  status: {
    type: String,
    enum: ['draft', 'review', 'published'],
    default: 'draft',
  },
};

console.log(Validator.validate({}, schema));
// { status: 'draft' }

console.log(
  Validator.validate({ status: 'review' }, schema)
);
// { status: 'review' }
```

#### **Explanation**

This is the safe enum pattern:

* explicit `type: String`
* explicit `enum: [...]`
* optional default that is also inside the enum

#### **Gotchas**

Do **not** rely on this shape:

```js picker
const unsafeSchema = {
  status: { enum: ['draft', 'review', 'published'] },
};
```

That looks reasonable, but in this implementation plain object rules without a truthy `type`, truthy `required`, or truthy `default` are normalized to `{ type: Object }`. That means your `enum` intent can be lost.

#### **Best practices**

Always pair `enum` with an explicit supported `type`.

---

### **5. Recipe 4 — Numeric Guardrails with `min` and `max`**

#### **Scenario**

You want to enforce a numeric range, such as age, score, or quantity.

#### **Code**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  age: {
    type: Number,
    min: 13,
    max: 120,
  },
};

console.log(
  Validator.validate({ age: 19 }, schema)
);
// { age: 19 }
```

#### **Explanation**

`min` and `max` run only when the field value is a JavaScript number.

This is a good fit for simple guardrails.

#### **Gotchas**

Do **not** rely on this shape:

```js picker
const unsafeSchema = {
  age: { min: 13 },
};
```

In this implementation, that rule shape is not safe because normalization can convert it into `{ type: Object }`.

Also note this edge case:

```js picker
import { Validator } from '#rawmongo';

const schema = { score: { type: Number, min: 0 } };

console.log(Validator.validate({ score: NaN }, schema));
// { score: NaN }
```

`NaN` is still a JavaScript number, and comparisons like `NaN < 0` are false, so this module does not reject it.

#### **Best practices**

Use `type: Number` together with `min` / `max`, and sanitize suspicious numeric input before validation if `NaN` is possible.

---

### **6. Recipe 5 — Regex-Backed String Validation**

#### **Scenario**

You want to validate a simple string format, such as email or username.

#### **Code**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  email: {
    type: String,
    match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    required: true,
  },
};

console.log(
  Validator.validate({ email: 'ada@example.com' }, schema)
);
// { email: 'ada@example.com' }
```

#### **Explanation**

`match` runs only when:

* `rule.match` is truthy
* the value is a string

This makes it a small but useful format guard.

#### **Gotchas**

Do **not** rely on:

```js picker
const unsafeSchema = {
  email: { match: /@/ },
};
```

That can be normalized away because there is no explicit supported `type`.

Also avoid global regexes when possible:

```js picker
const risky = /@/g;
```

Because `RegExp.test(...)` can carry internal state with global or sticky regexes.

#### **Best practices**

Use non-global regexes and always pair `match` with `type: String`.

---

### **7. Recipe 6 — Reference Fields with `ObjectId`**

#### **Scenario**

You want to validate a document reference such as `ownerId`, `teamId`, or `postId`.

#### **Code**

```js picker
import { Validator, ObjectId } from '#rawmongo';

const schema = {
  ownerId: { type: ObjectId, required: true },
};

console.log(
  Validator.validate(
    { ownerId: '507f1f77bcf86cd799439011' },
    schema
  )
);
// { ownerId: '507f1f77bcf86cd799439011' }
```

#### **Explanation**

This validator does not require an actual `ObjectId` instance. It uses `ObjectId.isValid(value)`, so valid string representations can pass.

That is convenient when incoming data has not yet been converted.

#### **Gotchas**

This module validates **ObjectId validity**, not “must be an `ObjectId` instance”.

If your application requires real BSON instances before persistence, do that conversion elsewhere.

#### **Best practices**

Use `type: ObjectId` for lightweight ID-shape validation, then normalize the value in a separate step if your persistence layer expects actual BSON objects.

---

### **8. Recipe 7 — Arrays with Safe Defaults**

#### **Scenario**

You want a field that must be an array and defaults to an empty array.

#### **Code**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  tags: {
    type: Array,
    default: () => [],
  },
};

const a = Validator.validate({}, schema);
const b = Validator.validate({}, schema);

console.log(a); // { tags: [] }
console.log(b); // { tags: [] }
console.log(a.tags === b.tags); // false
```

#### **Explanation**

This is the safe pattern because:

* `type: Array` actually enforces array-ness
* `default: () => []` creates a fresh array each time

#### **Gotchas**

This does **not** validate element types:

```js picker
import { Validator } from '#rawmongo';

const schema = {
  tags: { type: Array },
};

console.log(
  Validator.validate({ tags: [1, false, 'x'] }, schema)
);
// passes
```

Also avoid this shorthand:

```js picker
const unsafeSchema = {
  tags: [String],
};
```

In this implementation, `[String]` becomes `{ type: [String] }`, but `_checkType(...)` does not enforce that descriptor.

Also avoid literal array defaults:

```js picker
const riskySchema = {
  tags: { type: Array, default: [] },
};
```

That can reuse the same array reference across validations.

#### **Best practices**

Use `type: Array` for array presence only, and validate array contents separately when needed.

---

### **9. Recipe 8 — Model-Backed Validation on `save()`**

#### **Scenario**

You want validation and defaults to happen automatically during model persistence.

#### **Code**

```js picker
import { Model } from '#rawmongo';

class User extends Model {
  static get schema() {
    return {
      name: { type: String, required: true },
      role: { type: String, default: 'user' },
      age: { type: Number, min: 13 },
    };
  }
}

async function run() {
  // Assumes your app has already called Model.setClient(client) somewhere.
  const user = new User({ name: 'Ada', age: 19 });

  await user.save();

  console.log(user.toJSON ? user.toJSON() : user);
}
```

#### **Explanation**

`Model.save()` calls `this.validate()` first.

`Model.validate()` reads `this.constructor.schema` and replaces `this._doc` with the result of `Validator.validate(...)`.

That means:

* defaults from the schema become part of the model document
* validation failures happen before insert/update
* a successful save persists the validated document shape

#### **Gotchas**

`Model.defaults` is **not** part of this validation path.

If you define:

```js picker
static get defaults() {
  return { role: 'user' };
}
```

that does not make `Validator` apply those values.

Defaults must live inside `schema` rules.

Also, `save()` still depends on the `Model` client lifecycle being configured elsewhere.

#### **Best practices**

If the value should exist before persistence, put it in `schema` as `default`, not in `Model.defaults`.

---

### **10. Recipe 9 — Catch Validation Failures Cleanly**

#### **Scenario**

You want to surface validation errors without crashing the rest of the request flow.

#### **Code**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  name: { type: String, required: true },
  age: { type: Number, min: 13 },
};

try {
  Validator.validate({ name: '', age: 10 }, schema);
} catch (err) {
  console.error(err.message);
  // Validation Error: Field 'name' is required.
}
```

#### **Explanation**

`Validator` throws plain `Error` objects synchronously.

It does not return structured error collections and does not accumulate multiple failures. The first failing rule throws immediately.

#### **Gotchas**

Because validation stops on the first failure, you will not get a full list of all problems in one pass.

Also, malformed rule definitions can trigger underlying JavaScript errors instead of neat validator messages.

#### **Best practices**

Wrap validation at your app boundary and expose the error message in a controlled way. Do not assume every thrown error came from the exact same rule shape unless your schema is trusted.

---

### **11. Recipe 10 — Intentional Schemaless Pass-Through**

#### **Scenario**

You want to skip validation entirely for a flexible or log-like document shape.

#### **Code**

```js picker
import { Validator } from '#rawmongo';

const doc = {
  kind: 'event',
  payload: { anything: true },
};

const output = Validator.validate(doc, null);

console.log(output === doc); // true
console.log(output);
// { kind: 'event', payload: { anything: true } }
```

#### **Explanation**

If `schema` is falsy, `Validator.validate(...)` returns the original input reference immediately.

This is a true pass-through mode.

#### **Gotchas**

This is not the same as validating against `{}`.

```js picker
import { Validator } from '#rawmongo';

const doc = { a: 1 };

console.log(Validator.validate(doc, null) === doc); // true
console.log(Validator.validate(doc, {}) === doc);   // false
```

An empty object schema still causes a shallow clone.

#### **Best practices**

Use a falsy schema only when you truly want no validation and no top-level cloning.

---

### **12. Recipe 11 — Validate Nested Data in Stages**

#### **Scenario**

You have nested data such as `profile`, but the validator is flat and non-recursive.

#### **Code**

```js picker
import { Validator } from '#rawmongo';

const userSchema = {
  name: { type: String, required: true },
};

const profileSchema = {
  email: { type: String, required: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  bio: { type: String },
};

const input = {
  name: 'Ada',
  profile: {
    email: 'ada@example.com',
    bio: 'Hello',
  },
};

const validatedUser = Validator.validate(input, userSchema);
validatedUser.profile = Validator.validate(validatedUser.profile, profileSchema);

console.log(validatedUser);
```

#### **Explanation**

This is the safest way to deal with nested data using the current implementation:

1. validate the top-level document
2. separately validate nested objects you care about

#### **Gotchas**

Do **not** assume this works:

```js picker
const unsafeSchema = {
  profile: {
    email: { type: String, required: true },
  },
};
```

That nested-looking rule does not trigger recursive validation in this module.

#### **Best practices**

Flatten keys or validate nested objects in separate passes. Treat nested schema objects as unsupported by this file.

---

### **13. Recipe 12 — Safe Falsy Defaults**

#### **Scenario**

You want defaults like `false`, `0`, or `''`, and you want them to actually survive rule normalization.

#### **Code**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  active: { type: Boolean, default: false },
  retries: { type: Number, default: 0 },
  note: { type: String, default: '' },
};

console.log(Validator.validate({}, schema));
// { active: false, retries: 0, note: '' }
```

#### **Explanation**

This works because the rule has an explicit `type`.

That matters in this implementation because `_normalizeRule(...)` checks truthiness, not property existence.

#### **Gotchas**

These shapes are unsafe:

```js picker
const unsafeSchema = {
  active: { default: false },
  retries: { default: 0 },
  note: { default: '' },
};
```

Because falsy defaults do not count as truthy `default` during normalization, those rules can be converted into `{ type: Object }`.

#### **Best practices**

Whenever you use a falsy default, include an explicit supported `type`.

---

### **14. Recommended Recipe Baseline for Production**

If you only keep one validator style in a real codebase, use this one:

```js picker
import { Validator, ObjectId } from '#rawmongo';

const schema = {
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

This schema stays inside the module’s strongest path:

* flat
* explicit
* supported built-in types only
* safe defaults
* no nested-object assumptions
* no array element-type assumptions

> **Tip**
>
> The closer your schema looks to “one field, one explicit rule object,” the more predictable this validator becomes.

---

### **15. Chapter Summary**

The strongest `Validator` recipes all share the same traits:

* flat schemas
* explicit supported `type` values
* factory defaults for arrays and objects
* separate handling for nested data
* model integration through `static get schema()`

The weakest patterns are the ones that look expressive but are not actually implemented here:

* nested object schemas
* `[String]` array shorthand as element validation
* enum-only, min-only, or match-only object rules
* falsy defaults without explicit `type`

In production, treat `Validator` as a **small, synchronous rule engine for shallow documents**. Used that way, it is reliable and easy to reason about.


