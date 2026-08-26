---
title: Formal Semantics
description: CHAPTER 14 — Formal Semantics, Truth Tables, and Conformance Profiles
section: rawmongo-validator
docPath: rawmongo/validator
category:  Formal Semantics
sourceFile: src/rawmongo/driver/validator.js
# tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Purpose of This Chapter**

This chapter rewrites the `Validator` contract as a set of formal behavior tables. Earlier chapters explained the module narratively; this one answers narrower questions such as:

* What exactly happens for `undefined`, `null`, `''`, `0`, and `false`?
* Which rule shapes are normalized safely, and which ones are not?
* Which write paths preserve validator semantics, and which bypass them?
* Which failures are true validator errors, and which are ordinary JavaScript or model/bootstrap errors?

The answers here come directly from `validator.js` and the `Model` instance lifecycle that invokes it. The surrounding raw collection, admin, session, and factory APIs are included only where they materially change whether validation runs at all.    

---

### **2. Formal Evaluation Pipeline**

The validator’s runtime can be expressed as this fixed sequence:

```text picker
validate(doc, schema)
  ├─ if schema is falsy -> return original doc
  ├─ validatedDoc = { ...doc }   // shallow clone
  └─ for each schema field
       ├─ normalize rule
       ├─ read current value
       ├─ apply default if value === undefined
       ├─ enforce required
       ├─ if value === undefined || value === null -> continue
       ├─ enforce type
       ├─ enforce enum
       ├─ enforce numeric min/max
       └─ enforce string regex match
```

This order is not a documentation abstraction; it is the literal control flow in `Validator.validate(...)`. The `Model` instance path simply inserts this pipeline before insert/update work by calling `this.validate()` at the top of `save()`.  

> **Important**
>
> Defaults happen **before** `required`, and optional `undefined`/`null` values stop the rest of the field pipeline.

---

### **3. Field-Value Truth Tables**

The tables below describe what happens for common incoming values.

#### **3.1 Defaulting, required, and later-check behavior**

This matrix is derived directly from the `default`, `required`, and null/undefined short-circuit branches in `validate(...)`. 

| Incoming field value | Default applied?                     | Can `required` fail? | Later checks run?                                             | Typical outcome                                                   |
| -------------------- | ------------------------------------ | -------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------- |
| `undefined`          | Yes, if `rule.default !== undefined` | Yes                  | Only if a default produced a non-`undefined`/non-`null` value | Missing field may be filled or may fail                           |
| `null`               | No                                   | Yes                  | No, when not required                                         | Optional `null` passes through untouched                          |
| `''`                 | No                                   | Yes                  | Yes, when not required                                        | Empty string is special for `required`, but not for short-circuit |
| `false`              | No                                   | No                   | Yes                                                           | Useful for boolean fields                                         |
| `0`                  | No                                   | No                   | Yes                                                           | Useful for numeric fields                                         |
| `[]`                 | No                                   | No                   | Yes                                                           | Array type check may still run                                    |
| `{}`                 | No                                   | No                   | Yes                                                           | No built-in object-type enforcement exists                        |
| `NaN`                | No                                   | No                   | Yes                                                           | See Section 3.3                                                   |

#### **3.2 Required-field outcomes**

This table isolates the exact required rule:

```js picker
if (rule.required && (value === undefined || value === null || value === ''))
```

That is the full condition. 

| Value at required check time | Required passes? |
| ---------------------------- | ---------------- |
| `undefined`                  | No               |
| `null`                       | No               |
| `''`                         | No               |
| `false`                      | Yes              |
| `0`                          | Yes              |
| `[]`                         | Yes              |
| `{}`                         | Yes              |
| `NaN`                        | Yes              |

#### **3.3 Numeric special case: `NaN`**

⚠️ **Inference from the source and JavaScript semantics**

The validator treats `Number` as `typeof value === 'number'`, and min/max checks are ordinary `<` / `>` comparisons gated by `typeof value === 'number'`. From that, `NaN` passes the `Number` type branch and does not fail min/max checks, because `NaN < x` and `NaN > x` are both false in JavaScript. The source does not add a `Number.isFinite(...)` guard. 

| Rule                        | Value `NaN`               | Outcome             |
| --------------------------- | ------------------------- | ------------------- |
| `{ type: Number }`          | `typeof NaN === 'number'` | Passes type check   |
| `{ type: Number, min: 0 }`  | comparison branch runs    | Does not fail `min` |
| `{ type: Number, max: 10 }` | comparison branch runs    | Does not fail `max` |

> **Warning**
>
> If your application treats `NaN` as invalid input, reject or normalize it before calling `Validator`.

---

### **4. Rule Applicability Matrix**

The validator does not run every rule for every value. Each rule has a narrow activation condition. The matrix below is a direct restatement of the branches in `validate(...)`. 

| Rule          | Activation condition                                      | Notes                                                 |
| ------------- | --------------------------------------------------------- | ----------------------------------------------------- |
| `default`     | `value === undefined && rule.default !== undefined`       | Functions are called with no arguments                |
| `required`    | `rule.required` is truthy                                 | Empty string counts as missing                        |
| `type`        | `rule.type` is truthy and value is not `undefined`/`null` | Enforcement is limited to built-ins in `_checkType()` |
| `enum`        | `rule.enum` is truthy and value is not `undefined`/`null` | Uses `.includes(value)` directly                      |
| `min` / `max` | `typeof value === 'number'`                               | Not a string-length or date-range validator           |
| `match`       | `rule.match` is truthy and `typeof value === 'string'`    | Uses `.test(value)` directly                          |

#### **4.1 Consequence table**

| Rule combination               | Practical result             |
| ------------------------------ | ---------------------------- |
| `default + required`           | Default can satisfy required |
| `required + ''`                | Fails immediately            |
| optional field + `null`        | Later checks do not run      |
| optional field + `''`          | Later checks still run       |
| `min/max` without number value | Min/max branch is skipped    |
| `match` with non-string value  | Regex branch is skipped      |

---

### **5. Rule Normalization Canonical Forms**

Most sharp edges in this module come from `_normalizeRule(rule)`. That helper is short, but it is decisive: constructor shorthand and array shorthand become `{ type: rule }`, while many plain-object rule shapes collapse to `{ type: Object }`. 

#### **5.1 Canonicalization table**

| Authoring form                       | Normalized result    | Source-safe? | Why                               |
| ------------------------------------ | -------------------- | ------------ | --------------------------------- |
| `name: String`                       | `{ type: String }`   | ✅            | Supported shorthand               |
| `age: Number`                        | `{ type: Number }`   | ✅            | Supported shorthand               |
| `active: Boolean`                    | `{ type: Boolean }`  | ✅            | Supported shorthand               |
| `createdAt: Date`                    | `{ type: Date }`     | ✅            | Supported shorthand               |
| `tags: Array`                        | `{ type: Array }`    | ✅            | Basic array-type enforcement only |
| `ownerId: ObjectId`                  | `{ type: ObjectId }` | ✅            | Validity-based ObjectId check     |
| `tags: [String]`                     | `{ type: [String] }` | ⚠️           | Not enforced as array-of-string   |
| `{ type: String, enum: ['a', 'b'] }` | unchanged            | ✅            | Recommended explicit form         |
| `{ enum: ['a', 'b'] }`               | `{ type: Object }`   | ❌            | Enum intent is lost               |
| `{ min: 0 }`                         | `{ type: Object }`   | ❌            | Numeric intent is lost            |
| `{ match: /@/ }`                     | `{ type: Object }`   | ❌            | Regex intent is lost              |
| `{ default: false }`                 | `{ type: Object }`   | ❌            | Falsy default alone is not enough |
| `{ nested: String }`                 | `{ type: Object }`   | ❌            | Not recursive validation          |

#### **5.2 The truthiness rule**

The fallback branch is based on **truthiness**, not on the presence of properties. That is why these three rules are unsafe unless paired with an explicit supported `type`:

```js picker
{ default: false }
{ default: 0 }
{ default: '' }
```

All three can normalize to `{ type: Object }` instead of behaving as intended. 

> **Tip**
>
> Whenever a rule uses `enum`, `min`, `max`, `match`, or a falsy `default`, include an explicit supported `type`.

---

### **6. Type-System Conformance Matrix**

`_checkType(field, value, type)` enforces exactly six descriptors and silently ignores all others. This is one of the strongest contracts in the file. 

#### **6.1 Supported descriptors**

| Descriptor | Check used                   | Pass condition                            |
| ---------- | ---------------------------- | ----------------------------------------- |
| `String`   | `typeof value === 'string'`  | JavaScript string                         |
| `Number`   | `typeof value === 'number'`  | JavaScript number                         |
| `Boolean`  | `typeof value === 'boolean'` | JavaScript boolean                        |
| `Date`     | `value instanceof Date`      | Actual `Date` instance                    |
| `Array`    | `Array.isArray(value)`       | Actual array                              |
| `ObjectId` | `ObjectId.isValid(value)`    | Any value accepted by BSON validity check |

#### **6.2 Unsupported descriptors**

| Descriptor form                          | Validator behavior        |
| ---------------------------------------- | ------------------------- |
| `Object`                                 | No type error is produced |
| custom constructor                       | No type error is produced |
| array-literal descriptor like `[String]` | No type error is produced |
| arbitrary truthy value in `type`         | No type error is produced |

#### **6.3 Formal examples**

| Rule                 | Input value                                        | Result                   |
| -------------------- | -------------------------------------------------- | ------------------------ |
| `{ type: Date }`     | `'2026-01-01'`                                     | Fails                    |
| `{ type: Array }`    | `'x'`                                              | Fails                    |
| `{ type: ObjectId }` | some value not accepted by `ObjectId.isValid(...)` | Fails                    |
| `{ type: Object }`   | anything                                           | No built-in type failure |
| `{ type: [String] }` | anything                                           | No built-in type failure |

---

### **7. Identity, Mutation, and Persistence Matrix**

The validator is not in-place on the schema-present path, but it is also not deeply immutable. The table below combines `validator.js` and the `Model` instance lifecycle.  

| Operation                         | Top-level identity                         | Nested identity                               | Validator involved? | Notes                           |
| --------------------------------- | ------------------------------------------ | --------------------------------------------- | ------------------- | ------------------------------- |
| `Validator.validate(doc, null)`   | same object                                | same nested refs                              | No                  | Full bypass                     |
| `Validator.validate(doc, schema)` | new top-level object                       | shared nested refs                            | Yes                 | Shallow clone only              |
| `model.validate()` instance       | replaces `this._doc`                       | nested refs from returned object still shared | Yes                 | Reads `this.constructor.schema` |
| `model.save()` insert path        | uses validated `this._doc`                 | same nested refs inside doc                   | Yes                 | Then raw `insertOne`            |
| `model.save()` update path        | uses validated `this._doc` to build `$set` | same nested refs inside doc values            | Yes                 | Excludes `_id` from `$set`      |
| `Model.create(...)`               | new instance then validated save           | n/a                                           | Yes                 | Convenience path                |
| `Model.insertOne(...)` static     | raw collection insert                      | raw                                           | No                  | No model validation             |
| `Model.updateOne(...)` static     | raw collection update                      | raw                                           | No                  | No model validation             |
| `QueryBuilder.update(...)`        | raw collection update                      | raw                                           | No                  | Builder write bypass            |

#### **7.1 Update no-op detail**

On the model update path, `save()` builds a `$set` object from every key in `doc` except `_id`. If nothing except `_id` exists, it skips the raw update call entirely. That behavior belongs to `Model.save()`, not to `Validator`, but it affects how validated documents are persisted. 

---

### **8. Invocation-Path Conformance Matrix**

This table is the shortest formal answer to “which API paths preserve validator semantics?” It combines the ORM path, raw collection path, and server-side validation command path.      

| Entry point                               | Document-rule validation? | Server/storage validate command? | Hydrates models?                               |
| ----------------------------------------- | ------------------------- | -------------------------------- | ---------------------------------------------- |
| `Validator.validate(doc, schema)`         | ✅                         | No                               | No                                             |
| `model.validate()` instance               | ✅                         | No                               | n/a                                            |
| `model.save()`                            | ✅                         | No                               | n/a                                            |
| `Model.create(...)`                       | ✅                         | No                               | n/a                                            |
| `Model.validate(options)` static          | No                        | ✅                                | No                                             |
| `Collection.validate(options)`            | No                        | ✅                                | No                                             |
| `Admin.validateCollection(name, options)` | No                        | ✅                                | No                                             |
| `Model.query().get()/first()`             | No                        | No                               | Yes                                            |
| `Model.updateOne(...)` static             | No                        | No                               | No                                             |
| `Mongo.collection(name)` writes           | No                        | No                               | No                                             |
| `QueryBuilder.update()/insert()/delete()` | No                        | No                               | Optional hydration only on read-return helpers |

> **Warning**
>
> A hydrated model returned by a query builder is not the same thing as a validated model document. Hydration wraps documents; it does not rerun `Validator`.

---

### **9. Error-Origin Matrix**

Not every thrown error around this module is a validator rule failure. The table below distinguishes validator-generated errors from adjacent-layer errors.    

| Error origin                 | Example trigger                                 | Error style                                              |
| ---------------------------- | ----------------------------------------------- | -------------------------------------------------------- |
| validator `required` branch  | required field missing                          | `Validation Error: Field 'x' is required.`               |
| validator type branch        | wrong supported built-in type                   | `Validation Error: 'x' must be a ...`                    |
| validator enum branch        | value not in enum                               | `Validation Error: Field 'x' must be one of [...]`       |
| validator min/max branch     | number out of bounds                            | `Validation Error: 'x' must be >= ...` / `<= ...`        |
| validator regex branch       | string fails regex                              | `Validation Error: 'x' format is invalid.`               |
| malformed schema rule        | non-array `enum`, non-RegExp `match`, etc.      | ordinary JavaScript runtime error may escape             |
| model bootstrap/wiring       | `save()` without configured client              | `Database client not set. Call Model.setClient(client).` |
| raw collection/admin command | server rejects validate command or CRUD command | driver/server error, not validator-formatted             |

#### **9.1 Exact validator-formatted failures**

The validator produces plain `Error` objects, not custom subclasses or error collections. That means `err.message` is the stable user-facing detail, while `instanceof` checks beyond `Error` are not part of the source contract. 

---

### **10. Transaction and Session Conformance**

The validator itself has no session parameter and no transaction-aware branches. Session behavior appears only after validation, when the write command is executed. `Model.save(options)` forwards its `options`, `MongoClient.executeCommand(...)` injects `lsid` and transaction fields when `options.session` is present, and `ClientSession.withTransaction(...)` manages begin/commit/abort around the write phase.    

| Phase                                                | Session affects it? |
| ---------------------------------------------------- | ------------------- |
| `Validator.validate(...)`                            | No                  |
| `model.validate()` instance                          | No                  |
| `model.save({ session })` pre-write validation       | No                  |
| insert/update command emitted by `save({ session })` | Yes                 |
| transaction begin/commit/abort                       | Yes                 |

This gives a clean rule: **validation semantics do not change inside a transaction; only the later command-execution semantics do.**  

---

### **11. Practical Conformance Profiles**

These are not new APIs. They are safe operating subsets derived from the source.

#### **11.1 Profile A — Flat explicit schema profile**

Use this when you want the strongest predictability:

```js picker
const schema = {
  name: { type: String, required: true },
  age: { type: Number, min: 13 },
  role: { type: String, enum: ['admin', 'user'], default: 'user' },
  active: { type: Boolean, default: true },
  tags: { type: Array, default: () => [] },
};
```

This profile avoids every known normalization trap: no nested object rules, no enum-only objects, no `[String]`, and no falsy defaults without explicit type. 

#### **11.2 Profile B — Nullable optional profile**

Use this when `null` is a meaningful application value:

```js picker
const schema = {
  nickname: { type: String },
  bio: { type: String },
};
```

In this profile, optional `null` values are intentionally accepted because the validator short-circuits later checks for `undefined` and `null`. 

#### **11.3 Profile C — Raw-write preflight profile**

Use this when you want raw write APIs but still want source-compatible validation first:

```js picker
const patch = Validator.validate(input, {
  role: { type: String, enum: ['admin', 'user'] }
});

await User.native().updateOne({ _id }, { $set: patch });
```

This preserves the validator semantics explicitly while still choosing a raw update path instead of the full `save()` lifecycle.   

---

### **12. Final Formal Summary**

The source proves a compact but strict contract:

* `Validator` is a synchronous, shallow, top-level rule executor. 
* A falsy schema is full pass-through by reference. 
* A truthy schema means shallow clone, per-field normalization, defaulting, validation, and first-error-wins semantics. 
* Only `String`, `Number`, `Boolean`, `Date`, `Array`, and `ObjectId` are actually enforced as built-in types. 
* `Model.save()` and `Model.create()` preserve validator semantics; many other RawMongo paths deliberately do not.    
* Transaction/session state modifies the later command path, not the validator’s rule semantics.  

That is the safe, formal reading of the module.