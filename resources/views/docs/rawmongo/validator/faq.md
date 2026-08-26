---
title: FAQ & Reference Appendix
description: CHAPTER 7 — FAQ & Reference Appendix
section: rawmongo-validator
docPath: rawmongo/validator
category: FAQ & Reference Appendix
sourceFile: src/rawmongo/driver/validator.js
# tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


### **1. FAQ**

This chapter closes the documentation set with the remaining operator-facing questions and a compact appendix you can keep nearby while authoring schemas or debugging model saves. The answers below stay anchored to the actual `validator.js` implementation and only pull in adjacent modules where they directly change how `Validator` is reached or wired.   

#### **Q1. Can I use `Validator` without connecting a MongoDB client first?**

Yes.

`Validator.validate(doc, schema)` is a synchronous utility inside `validator.js`. It performs no client lookup, no db lookup, and no I/O. A client is only required when you reach validation through `Model.save()`, because the model save path validates first and then resolves the collection through the model’s configured client. RawMongo’s `MongoClient.connect()` helps by auto-wiring `Model.setClient(this)` and the default model database name.   

#### **Q2. Should I instantiate `new Validator()`?**

Not for normal use.

The file defines a class with static methods only: `validate`, `_normalizeRule`, and `_checkType`. There is no constructor logic and no instance method API in `validator.js`. RawMongo’s service provider does register `mongo.validator` as `new Validator(manager.db())`, but the module itself does not consume that constructor argument. The stable file-level API remains the static class interface, and RawMongo also exports the class itself from `index.js`.   

#### **Q3. Does `validate()` mutate the original document?**

It depends on whether a schema is present.

If `schema` is falsy, `validate()` returns the original `doc` reference immediately. If `schema` is truthy, the method creates `validatedDoc = { ...doc }`, validates that shallow clone, applies defaults to the clone, and returns it. That means top-level mutation of the original input is avoided on the schema-present path, but nested objects and arrays remain shared references because the clone is shallow. When called through `Model.validate()`, the model then replaces `this._doc` with the returned validated object.  

#### **Q4. Does `required` run before or after `default`?**

After.

The execution order is: normalize the rule, read the field value, apply `default` when the value is exactly `undefined`, then run the `required` check. This is why a default can satisfy a required field, and also why a bad default such as `''` or `null` can still fail the required rule. 

#### **Q5. Why did my default not apply?**

Because defaults only run when the current value is strictly `undefined`.

`null`, `false`, `0`, and `''` do not trigger defaulting. This is one of the most important runtime rules in the file. If your application wants those values treated as “missing,” normalize them before validation or use a different data-shaping step upstream. 

#### **Q6. Why do `enum`, `min`, or `match` sometimes seem ignored?**

Because `_normalizeRule()` can rewrite plain object rules into `{ type: Object }`.

If a rule is an object and does not have a truthy `type`, truthy `required`, or truthy `default`, the validator normalizes it to `{ type: Object }`. Since `_checkType()` does not enforce `Object`, rule shapes like `{ enum: [...] }`, `{ min: 0 }`, `{ match: /.../ }`, or `{ default: false }` do not behave like full validation rules in this implementation. The safe pattern is to always include an explicit supported `type`.  

#### **Q7. Do nested schemas or dot-paths work?**

Not as recursive schema validation.

`Validator` reads each field with direct top-level property access: `validatedDoc[field]`. From that implementation, the reliable mental model is “top-level literal keys only.” Nested-looking rule objects are normalized rather than traversed recursively, and a key like `'profile.email'` would be treated as the literal property name `'profile.email'`, not as a path walker. 

> **Warning**
>
> If you need nested validation, validate nested objects in separate passes or flatten the schema shape yourself.

#### **Q8. Does `[String]` validate an array of strings?**

No.

Array-literal shorthand is normalized to `{ type: [String] }`, but `_checkType()` only has a branch for the `Array` constructor, not for array-literal descriptors. In practice, `[String]` does not enforce array-ness and does not enforce element types. Use `{ type: Array }` when you need a basic array check, then validate elements separately outside this module.  

#### **Q9. Are unknown fields stripped out?**

No.

The validator iterates over schema entries, not document entries, and it starts from a shallow clone of the full document. Fields that are not mentioned in the schema remain in the returned object. When you save through `Model.save()`, inserts send the whole document and updates build a `$set` from every key except `_id`, so those extra fields can still be persisted.  

#### **Q10. Does `Model.defaults` do anything in the validator path?**

No.

`Model` defines `static get defaults() { return null; }`, but `Model.validate()` reads only `this.constructor.schema` and then calls `Validator.validate(this._doc, schema)`. So defaults for this module live in schema rules, not in `Model.defaults`.  

#### **Q11. What types are actually enforced by `_checkType()`?**

Exactly these six built-ins:

* `String`
* `Number`
* `Boolean`
* `Date`
* `Array`
* `ObjectId`

Everything else falls through without a type error in this file, including `Object`, custom constructors, and array-literal descriptors like `[String]`. `ObjectId` is validity-based because the check uses `ObjectId.isValid(value)`, so a valid string can pass even if it is not a BSON `ObjectId` instance. 

#### **Q12. Can I collect all validation errors in one pass?**

No.

`Validator` throws immediately on the first failing rule. There is no error aggregation object, no error array, and no multi-pass reporting mode in this module. If you need full-form error collection, that logic has to be built on top of this validator or replaced with a different validation layer. 

#### **Q13. Is `null` considered valid for optional fields?**

Yes.

If a field is not required and the runtime value is `undefined` or `null`, the validator skips the remaining checks for that field. That means `null` is accepted for optional fields unless your application rejects it earlier or makes the field required. Empty string is different: `''` is treated as missing for `required`, but otherwise does not trigger the same null/undefined short-circuit. 

#### **Q14. What is the fastest safe way to debug a schema problem?**

Call `Validator.validate(doc, schema)` directly in isolation first.

That lets you separate pure rule behavior from model wiring, collection resolution, and client setup. Only once the direct validator path is clean should you move the same schema back into `Model.save()`. This is especially useful because model saves can also fail later with `Database client not set. Call Model.setClient(client).`, which is a model wiring problem, not a validator rule problem.   

---

### **2. Reference Appendix**

#### **2.1 Public export index**

RawMongo re-exports `Validator` from the package root, and the implementation file defines one class with one intended public entry point.  

| Export      | Kind                   | Purpose                                                 | Stable?     |
| ----------- | ---------------------- | ------------------------------------------------------- | ----------- |
| `Validator` | Class (static utility) | Validate a document against a schema and apply defaults | ✅ Confirmed |

#### **2.2 Class member quick reference**

The helper methods below are real and explain behavior, but only `validate()` should be treated as the stable public surface. 

| Member           | Signature                                  | Returns                          | Stable?     | Notes                                     |
| ---------------- | ------------------------------------------ | -------------------------------- | ----------- | ----------------------------------------- |
| `validate`       | `Validator.validate(doc, schema)`          | `doc` or validated shallow clone | ✅ Public    | Throws `Error` on first failure           |
| `_normalizeRule` | `Validator._normalizeRule(rule)`           | Normalized rule object           | ⚠️ Internal | Explains shorthand and several edge cases |
| `_checkType`     | `Validator._checkType(field, value, type)` | `void`                           | ⚠️ Internal | Enforces the limited built-in type set    |

#### **2.3 Supported validation rule keys**

These are the rule properties the implementation actually reads during validation. 

| Rule key   | Meaning               | Exact runtime behavior                            |
| ---------- | --------------------- | ------------------------------------------------- |
| `type`     | Type descriptor       | Passed into `_checkType()` when truthy            |
| `required` | Presence rule         | Rejects `undefined`, `null`, and `''` when truthy |
| `default`  | Default value/factory | Applied only when current value is `undefined`    |
| `enum`     | Allowed values        | Uses `.includes(value)`                           |
| `min`      | Numeric lower bound   | Checked only when `typeof value === 'number'`     |
| `max`      | Numeric upper bound   | Checked only when `typeof value === 'number'`     |
| `match`    | String regex          | Uses `.test(value)` when value is a string        |

#### **2.4 Supported type descriptors**

Only the rows below are actively enforced in `_checkType()`. 

| Descriptor | Check used                   | Failure message                       |
| ---------- | ---------------------------- | ------------------------------------- |
| `String`   | `typeof value === 'string'`  | `'<field>' must be a String.`         |
| `Number`   | `typeof value === 'number'`  | `'<field>' must be a Number.`         |
| `Boolean`  | `typeof value === 'boolean'` | `'<field>' must be a Boolean.`        |
| `Date`     | `value instanceof Date`      | `'<field>' must be a Date.`           |
| `Array`    | `Array.isArray(value)`       | `'<field>' must be an Array.`         |
| `ObjectId` | `ObjectId.isValid(value)`    | `'<field>' must be a valid ObjectId.` |

#### **2.5 Normalization cheat sheet**

This table is the fastest way to predict whether a schema shape is safe. It comes directly from `_normalizeRule()`. 

| Authoring form                  | Normalized result    | Safe? | Notes                                                |
| ------------------------------- | -------------------- | ----- | ---------------------------------------------------- |
| `name: String`                  | `{ type: String }`   | ✅     | Good shorthand                                       |
| `age: Number`                   | `{ type: Number }`   | ✅     | Good shorthand                                       |
| `tags: Array`                   | `{ type: Array }`    | ✅     | Basic array check only                               |
| `teamId: ObjectId`              | `{ type: ObjectId }` | ✅     | Validity-based ObjectId check                        |
| `tags: [String]`                | `{ type: [String] }` | ⚠️    | Not enforced as array-of-string                      |
| `{ type: String, enum: [...] }` | unchanged            | ✅     | Recommended pattern                                  |
| `{ enum: [...] }`               | `{ type: Object }`   | ❌     | `enum` intent is effectively lost                    |
| `{ min: 0 }`                    | `{ type: Object }`   | ❌     | `min` intent is effectively lost                     |
| `{ match: /x/ }`                | `{ type: Object }`   | ❌     | `match` intent is effectively lost                   |
| `{ default: false }`            | `{ type: Object }`   | ❌     | Falsy defaults do not protect the rule from fallback |
| `{ nested: String }`            | `{ type: Object }`   | ❌     | Not recursive nested validation                      |

#### **2.6 Execution order**

Validation uses this fixed per-field sequence. That order explains several behaviors that look surprising until you read the file. 

```text picker
normalize rule
-> read current value
-> apply default if value === undefined
-> required check
-> if value is undefined/null, stop processing that field
-> type check
-> enum check
-> numeric min/max
-> string regex match
```

#### **2.7 Return-shape and identity matrix**

`validate()` has two distinct return modes. 

| Situation                                | Return value       | Identity                    |
| ---------------------------------------- | ------------------ | --------------------------- |
| `schema` is falsy                        | Original `doc`     | Same reference              |
| `schema` is truthy and validation passes | Validated document | New shallow top-level clone |

> **Note**
>
> “Shallow clone” means nested objects and arrays are still shared references.

#### **2.8 Exact validator-generated errors**

These are the visible `Error` messages emitted directly by the validator source.  

| Condition              | Exact message                                                  |
| ---------------------- | -------------------------------------------------------------- |
| Required field missing | `Validation Error: Field '<field>' is required.`               |
| Enum mismatch          | `Validation Error: Field '<field>' must be one of [<values>].` |
| Numeric min failure    | `Validation Error: '<field>' must be >= <min>`                 |
| Numeric max failure    | `Validation Error: '<field>' must be <= <max>`                 |
| Regex failure          | `Validation Error: '<field>' format is invalid.`               |
| String type failure    | `Validation Error: '<field>' must be a String.`                |
| Number type failure    | `Validation Error: '<field>' must be a Number.`                |
| Boolean type failure   | `Validation Error: '<field>' must be a Boolean.`               |
| Date type failure      | `Validation Error: '<field>' must be a Date.`                  |
| Array type failure     | `Validation Error: '<field>' must be an Array.`                |
| ObjectId failure       | `Validation Error: '<field>' must be a valid ObjectId.`        |

#### **2.9 Integration map**

`Validator` is a higher-level ORM utility, not a driver command layer. These are the proven integration points around it.    

```text picker
Direct use:
document + schema
   |
   v
Validator.validate(...)
   |
   v
validated document or thrown Error

Model path:
model instance
   |
   v
Model.validate()
   |
   v
Validator.validate(this._doc, this.constructor.schema)
   |
   v
this._doc replaced with validated result
   |
   v
Model.save() continues to collection write

Bootstrap path:
MongoClient.connect()
   |
   v
Model.setClient(this) + default DB wiring

Container path:
index.js exports Validator
MongoServiceProvider binds:
  - 'Validator'       -> class
  - 'mongo.validator' -> new Validator(manager.db())
```

#### **2.10 What this module does *not* provide**

These are not omissions in the documentation. They are behaviors the file simply does not implement.  

| Capability                         | Status          |
| ---------------------------------- | --------------- |
| Recursive nested-object validation | Not implemented |
| Dot-path traversal                 | Not implemented |
| Array element validation           | Not implemented |
| Custom validator callbacks         | Not implemented |
| Async validation                   | Not implemented |
| Type coercion / casting            | Not implemented |
| Unknown-field stripping            | Not implemented |
| Error aggregation                  | Not implemented |
| Event emission                     | Not implemented |
| Resource lifecycle / cleanup hooks | Not implemented |

#### **2.11 Known invariants**

These are the safest “always true” rules to remember when authoring schemas. 

| Invariant                                                 | Status      |
| --------------------------------------------------------- | ----------- |
| A falsy schema bypasses validation entirely               | ✅ Confirmed |
| A truthy schema causes a shallow top-level clone          | ✅ Confirmed |
| Defaults run only for `undefined`                         | ✅ Confirmed |
| `required` rejects `undefined`, `null`, and `''`          | ✅ Confirmed |
| `null` skips later checks for optional fields             | ✅ Confirmed |
| Extra fields survive validation                           | ✅ Confirmed |
| First failure throws immediately                          | ✅ Confirmed |
| The safest schema style is explicit `{ type: ... }` rules | ✅ Confirmed |

#### **2.12 Source file map**

These are the files that materially define or modify documented `Validator` behavior.     

| File                                               | Why it matters                                                 |
| -------------------------------------------------- | -------------------------------------------------------------- |
| `src/rawmongo/orm/validator.js`                    | Primary implementation and all rule semantics                  |
| `src/rawmongo/orm/model.js`                        | Shows how model validation and save integrate with `Validator` |
| `src/rawmongo/index.js`                            | Re-exports `Validator` from the package root                   |
| `src/rawmongo/driver/mongo_client.js`              | Auto-wires the model layer during client connect               |
| `src/foundation/providers/MongoServiceProvider.js` | Container bindings for `Validator` and `mongo.validator`       |

---

### **3. Final Notes**

`Validator` is at its best when you use it as a small, explicit, flat-schema rule engine. The more your schema looks like “one top-level field, one explicit supported rule object,” the more predictable the runtime becomes. Most confusion around this module comes from assuming it is recursive, strict, or ODM-like in ways the file does not implement. The source proves a narrower but dependable contract.