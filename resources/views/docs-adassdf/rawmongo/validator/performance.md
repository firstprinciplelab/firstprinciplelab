---
title: Performance & Optimization
description: CHAPTER 5 — Performance Characteristics and Optimization Guidance
section: rawmongo-validator
docPath: rawmongo/validator
category: Performance Characteristics
sourceFile: src/rawmongo/driver/validator.js
# tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Performance Summary**

`Validator` is a small, synchronous, CPU-only validation layer.

It does not perform I/O, open resources, emit events, schedule async work, or retain internal state between calls. Its runtime cost comes from four places:

1. whether validation is bypassed entirely because `schema` is falsy
2. the shallow top-level clone of `doc` when a schema is present
3. the per-field validation loop over `Object.entries(schema)`
4. the specific rule operations you choose, such as `enum`, `match`, `ObjectId`, or default factories

That makes `Validator` predictable, but not free. On hot paths, the cost is dominated by the size of the top-level document, the number of schema fields, and the complexity of the checks attached to those fields.

> **Note**
>
> `Validator` does **not** cache normalized rules, compile schemas, or memoize previous results. Every call starts fresh.

---

### **2. Runtime Model**

#### **2.1 High-level execution flow**

```text picker
Validator.validate(doc, schema)
        |
        +--> schema falsy? ---- yes ---> return original doc
        |
        no
        |
        v
validatedDoc = { ...doc }      // shallow top-level clone
        |
        v
for each [field, rules] in Object.entries(schema):
    rule = _normalizeRule(rules)
    value = validatedDoc[field]

    if value === undefined and rule.default !== undefined:
        apply default

    if rule.required and value is undefined/null/'':
        throw Error

    if value is undefined or null:
        continue

    if rule.type:
        _checkType(...)

    if rule.enum:
        enum.includes(value)

    if typeof value === 'number':
        min/max checks

    if rule.match and typeof value === 'string':
        regex.test(value)

return validatedDoc
```

#### **2.2 Fast path vs normal path**

| Path                         | Work performed                                        | Relative cost                                                |
| ---------------------------- | ----------------------------------------------------- | ------------------------------------------------------------ |
| `schema` is falsy            | One falsy check, then return original `doc` reference | Fastest possible path                                        |
| `schema` is `{}`             | Shallow clone of `doc`, then zero field validations   | Cheap, but not free                                          |
| Normal successful validation | Shallow clone + schema entry iteration + rule checks  | Typical cost                                                 |
| First failing validation     | Work up to the first failing rule, then throw `Error` | Stops traversal early, but exception creation still has cost |

> **Important**
>
> Validation failures short-circuit at the first error. There is no “collect all errors” pass.

---

### **3. Cost Model**

#### **3.1 Big-picture complexity**

There is no single fixed complexity number because the method does two separate passes over different inputs:

* it shallow-clones the **document**
* it iterates the **schema**

A practical way to reason about cost is:

```text picker
total cost ≈ top-level document clone
           + per-schema-field rule work
           + optional enum/regex/default-function work
```

#### **3.2 What drives runtime**

| Cost driver             | What the code does                                       | Why it matters                                                    |
| ----------------------- | -------------------------------------------------------- | ----------------------------------------------------------------- |
| Top-level document size | `{ ...doc }` copies top-level enumerable own properties  | Large documents cost more even if few schema fields are validated |
| Schema size             | `Object.entries(schema)` loops every schema field        | More fields means more normalization and checks                   |
| Rule shape              | `_normalizeRule(...)` runs for every field on every call | Some rule styles create extra transient objects                   |
| Default factories       | Calls `rule.default()` with no arguments when needed     | Heavy default functions directly add CPU time                     |
| Enum checks             | Uses `rule.enum.includes(value)`                         | Membership is linear in enum length                               |
| Regex checks            | Uses `rule.match.test(value)`                            | Runtime depends on pattern and input length                       |
| ObjectId checks         | Uses `ObjectId.isValid(value)`                           | More work than primitive `typeof` checks                          |
| Error path              | Throws a new `Error(...)`                                | Exceptions allocate and unwind the stack                          |

#### **3.3 Cost by rule type**

| Rule / behavior                       | Check used                    | Typical cost profile  | Notes                                     |
| ------------------------------------- | ----------------------------- | --------------------- | ----------------------------------------- |
| `required`                            | direct comparisons            | Very low              | Rejects `undefined`, `null`, and `''`     |
| `type: String` / `Number` / `Boolean` | `typeof`                      | Very low              | Primitive checks                          |
| `type: Date`                          | `instanceof Date`             | Low                   | Instance check only                       |
| `type: Array`                         | `Array.isArray(value)`        | Low                   | Array presence only                       |
| `type: ObjectId`                      | `ObjectId.isValid(value)`     | Moderate              | Depends on BSON implementation            |
| `enum`                                | `.includes(value)`            | Linear in enum length | Large enums are noticeably more expensive |
| `min` / `max`                         | numeric comparison            | Very low              | Runs only when value is a number          |
| `match`                               | `RegExp.test(value)`          | Pattern-dependent     | Complex regexes can dominate runtime      |
| `default` literal                     | direct assignment             | Very low              | But arrays/objects may be shared          |
| `default` factory                     | function call + returned work | User-defined          | Keep factories cheap                      |

---

### **4. Allocation and Memory Behavior**

#### **4.1 What gets allocated**

When a schema is present, `Validator` allocates at least:

* one shallow cloned result object
* one `Object.entries(schema)` array
* one entry pair array per schema field from `Object.entries(...)`
* any temporary rule objects returned by `_normalizeRule(...)`
* any values returned by default factory functions
* an `Error` object on failure

#### **4.2 What does *not* get allocated**

`Validator` does **not** allocate:

* a deep clone of the document
* a compiled schema cache
* a validation plan cache
* event payloads
* background tasks
* cleanup handles

#### **4.3 Shallow clone implications**

The clone is shallow.

That gives `Validator` an important performance property: nested objects and arrays are **not** recursively copied. Large nested payloads are therefore cheaper than a deep-clone-based validator would be.

But the semantic trade-off remains:

```js picker
import { Validator } from '#rawmongo';

const schema = {
  name: { type: String, required: true },
};

const input = {
  name: 'Ada',
  profile: { city: 'Denver' },
};

const output = Validator.validate(input, schema);

console.log(output === input); // false
console.log(output.profile === input.profile); // true
```

So the validator avoids deep-copy cost, but nested references remain shared.

> **Warning**
>
> Do not mistake shallow cloning for isolation of nested state.

---

### **5. Hot-Path Observations**

#### **5.1 No internal schema compilation**

Every validation call re-runs:

* `Object.entries(schema)`
* `_normalizeRule(...)` for each field
* all configured checks

There is no one-time “compile schema” step.

That means schema authoring style matters more on hot paths than it would in a compiled validator.

#### **5.2 Explicit rule objects reduce transient normalization work**

This is an important implementation detail.

`_normalizeRule(rule)` behaves differently depending on rule shape:

* `String` becomes a new `{ type: String }` object on every call
* `[String]` becomes a new `{ type: [String] }` object on every call
* plain object fallback can become a new `{ type: Object }` object on every call
* fully explicit rule objects are returned as-is

##### **Implication**

This schema:

```js picker
const schema = {
  name: String,
  age: Number,
};
```

is valid shorthand, but it creates transient normalized rule objects on every validation call.

This schema:

```js picker
const schema = {
  name: { type: String },
  age: { type: Number },
};
```

avoids those per-call normalization allocations and is also more predictable when you later add `enum`, `default`, or `match`.

> **Tip**
>
> For hot code paths, fully explicit rule objects are the best combination of correctness and low transient allocation.

#### **5.3 Field order controls traversal order**

Validation loops through:

```js picker
Object.entries(schema)
```

That means the schema’s entry order determines which fields are checked first.

In practical terms:

* cheap checks placed early can fail faster
* high-probability invalid fields placed early can fail faster
* expensive regex or enum checks placed later can reduce wasted work when earlier fields already fail

##### **Example**

```js picker
const schema = {
  email: { type: String, required: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  status: { type: String, enum: ['active', 'disabled'] },
  bio: { type: String },
  tags: { type: Array, default: () => [] },
};
```

If `email` is frequently missing or malformed, putting it first makes rejection happen earlier.

#### **5.4 Exceptions are for invalid cases, not hot-loop control flow**

Because `Validator` throws on the first failure, invalid input causes exception allocation and stack unwinding.

That is correct behavior for request validation, model save validation, and other boundary checks.

It is a poor fit for tight inner loops where invalid data is the common case.

---

### **6. Model Integration Cost**

`Validator` itself is synchronous and local, but inside the ORM it is part of a larger `Model.save()` path.

`Model.save()` does this first:

```js picker
this.validate();
```

And `Model.validate()` does this:

```js picker
this._doc = Validator.validate(this._doc, this.constructor.schema);
```

That means every model save with a truthy `schema` pays the validator cost before persistence.

#### **6.1 Why this matters**

For a model-backed save, you are paying for:

1. validation
2. top-level document clone
3. full schema scan
4. then insert/update work

On update saves, `Model.save()` also builds a `$set` object by iterating over all document keys except `_id`.

So for large documents, a full update save can involve:

* top-level validation clone
* full schema iteration
* full document-to-`$set` iteration

#### **6.2 Practical guidance**

Use `Model.save()` when you want:

* schema defaults
* schema validation
* model lifecycle convenience

Use lower-level collection APIs when you intentionally do **not** want this validator cost on a hot partial-write path.

> **Note**
>
> That is not a flaw in `Validator`. It is the expected trade-off of using the ORM validation layer.

---

### **7. Optimization Guidance**

#### **7.1 Reuse schema objects instead of rebuilding them**

If your application recreates schema objects for every validation, that cost is outside the validator but still part of the real hot path.

A better pattern is to keep one stable schema object and return it from the model class.

##### **Preferred pattern**

```js picker
import { Model } from '#rawmongo';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const USER_SCHEMA = {
  email: { type: String, required: true, match: EMAIL_RE },
  role: { type: String, default: 'user', enum: ['admin', 'user'] },
  age: { type: Number, min: 13 },
  tags: { type: Array, default: () => [] },
};

class User extends Model {
  static get schema() {
    return USER_SCHEMA;
  }
}
```

##### **Less efficient pattern**

```js picker
class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
      role: { type: String, default: 'user', enum: ['admin', 'user'] },
      age: { type: Number, min: 13 },
      tags: { type: Array, default: () => [] },
    };
  }
}
```

The second version rebuilds the schema object and regex at every access.

#### **7.2 Prefer explicit supported `type` values**

This is both a correctness and performance recommendation.

Explicit rule objects:

* avoid extra normalization allocations
* avoid fallback-to-`Object` surprises
* make `enum`, `min/max`, and `match` behave predictably

##### **Preferred**

```js picker
const schema = {
  status: { type: String, enum: ['draft', 'live'] },
  age: { type: Number, min: 13 },
  email: { type: String, match: /@/ },
};
```

##### **Avoid**

```js picker
const schema = {
  status: { enum: ['draft', 'live'] },
  age: { min: 13 },
  email: { match: /@/ },
};
```

#### **7.3 Keep default factories cheap**

Default factories run every time the field is `undefined`.

Good defaults:

```js picker
const schema = {
  createdAt: { type: Date, default: () => new Date() },
  tags: { type: Array, default: () => [] },
};
```

Potentially expensive defaults:

```js picker
const schema = {
  payload: {
    type: String,
    default: () => JSON.stringify(buildHugeObject()),
  },
};
```

The validator will execute that work synchronously in the hot path.

#### **7.4 Reuse regex objects**

Regex compilation should happen once in schema setup, not on every schema access or validation call.

##### **Preferred**

```js picker
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const schema = {
  email: { type: String, match: EMAIL_RE },
};
```

##### **Avoid in hot paths**

```js picker
const schema = {
  email: { type: String, match: new RegExp('^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$') },
};
```

Also prefer patterns that are simple and safe. `Validator` does not protect you from pathological regex cost.

#### **7.5 Keep enums small when possible**

`enum` uses array membership:

```js picker
rule.enum.includes(value)
```

That is simple and fine for short, human-scale enums.

For large membership sets, this becomes a linear scan on every validated value. If you have a very large allowed-value set, this module is not optimized for that shape.

#### **7.6 Avoid duplicate validation**

A common app-level waste pattern is validating manually and then calling a model save that validates again.

##### **Duplicate work**

```js picker
import { Validator } from '#rawmongo';

const validated = Validator.validate(input, schema);

const user = new User(validated);
await user.save(); // save() validates again
```

##### **Choose one boundary**

Either:

* let `User.save()` perform validation, or
* validate directly and use a lower-level write path if that is the intended architecture

This is one of the biggest easy wins in codebases that mix direct-validator usage with model saves.

#### **7.7 Keep schemas flat**

Flat schemas are not only the most correct fit for this implementation; they are also the most efficient.

Nested-looking schema objects are not recursively traversed, so they do not buy you structured validation. They only add confusion.

If nested data must be checked, validate it in separate targeted passes.

---

### **8. Performance Anti-Patterns**

#### **8.1 Shorthand-heavy schemas on a hot path**

```js picker
const schema = {
  name: String,
  age: Number,
  tags: [String],
};
```

Problems:

* constructor shorthand allocates normalized rule objects every call
* `[String]` is not enforced as element validation
* the schema looks richer than the implementation actually is

#### **8.2 Literal array/object defaults to avoid factory calls**

```js picker
const schema = {
  tags: { type: Array, default: [] },
};
```

This may look like a micro-optimization, but it introduces shared mutable state risk. The tiny saved allocation is not worth the semantic hazard.

#### **8.3 Rebuilding regexes or schemas per request**

```js picker
function makeSchema() {
  return {
    email: {
      type: String,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
  };
}
```

This creates extra app-level allocation pressure for no validator benefit.

#### **8.4 Using validation exceptions as normal branching logic**

If a loop expects many failures, using thrown exceptions as the normal path becomes expensive and noisy.

`Validator` is best used at boundaries where invalid data is exceptional or at least uncommon.

---

### **9. What You Can and Cannot Optimize**

#### **9.1 Good optimization targets**

| Target                                        | Why it helps                               |
| --------------------------------------------- | ------------------------------------------ |
| Reusing schema objects                        | Avoids app-level rebuilds                  |
| Using explicit rule objects                   | Avoids transient normalization allocations |
| Reusing regex instances                       | Avoids repeated regex construction         |
| Keeping enums short                           | Reduces linear membership cost             |
| Keeping default factories cheap               | Reduces synchronous CPU time               |
| Ordering likely-failing fields early          | Improves fail-fast behavior                |
| Avoiding duplicate validation before `save()` | Removes repeated full validation work      |

#### **9.2 Things this module does not let you optimize internally**

| Desired optimization                    | Why it is not available                                      |
| --------------------------------------- | ------------------------------------------------------------ |
| Compiled schemas                        | No compile/cache phase exists                                |
| Deep partial validation                 | Validator always works from the full passed `doc` and schema |
| Array element validators                | Not implemented                                              |
| Recursive nested schema validation      | Not implemented                                              |
| Error aggregation                       | Stops at first failure                                       |
| In-place mutation of the original input | The schema-present path always creates a shallow clone       |

---

### **10. Practical Performance Checklist**

Use this checklist when `Validator` is on a hot path.

| Check                                                                                       | Recommended answer |
| ------------------------------------------------------------------------------------------- | ------------------ |
| Is the schema reused rather than rebuilt?                                                   | Yes                |
| Are rule objects fully explicit?                                                            | Yes                |
| Are regexes defined once and reused?                                                        | Yes                |
| Are default factories cheap and necessary?                                                  | Yes                |
| Are array/object defaults factory-based?                                                    | Yes                |
| Are enums short and stable?                                                                 | Yes                |
| Are frequently failing fields near the top of the schema?                                   | Yes                |
| Are you avoiding manual validation immediately before `Model.save()`?                       | Yes                |
| Are you using `Model.save()` only when you actually want validation/defaults?               | Yes                |
| Are you keeping nested validation in separate passes instead of pretending it is recursive? | Yes                |

---

### **11. Chapter Summary**

`Validator` is performant in the sense that it is simple, synchronous, local, and free of hidden async work or persistent internal machinery. But it still has real cost:

* a shallow top-level clone when a schema is present
* a full schema entry walk on every call
* per-rule work such as enum scans, regex tests, default factories, and `ObjectId` checks
* thrown exceptions on failure
* repeated execution before every `Model.save()` when a model defines a schema

The most effective optimizations are not exotic. They are structural:

* reuse schema objects
* use fully explicit rule objects
* keep schemas flat
* keep regexes and default factories cheap
* avoid duplicate validation
* use the ORM validation path only when you actually want the validator’s behavior

Used that way, `Validator` stays predictable and efficient for the kind of shallow document validation it was written to provide.