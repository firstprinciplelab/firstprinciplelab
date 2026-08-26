---
title: Annotated Source Walkthrough
description: CHAPTER 8 — Annotated Source Walkthrough & Change-Impact Guide
section: rawmongo-validator
docPath: rawmongo/validator
category: Annotated Source Walkthrough
sourceFile: src/rawmongo/driver/validator.js
# tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Why This Chapter Exists**

The earlier chapters documented `Validator` as a user-facing module. This chapter documents it as a **source-level contract**.

That matters because `Validator` is small enough that every user-visible behavior comes almost directly from a handful of lines: the module import and `ObjectId` extraction, the `validate()` loop, `_normalizeRule()`, and `_checkType()`. Outside the file itself, only four adjacent integration points materially affect how the validator is reached: the `Model` instance validation/save path, the package-root re-export, `MongoClient.connect()` auto-wiring, and the service-provider container bindings.

> **Note**
>
> This is the chapter to read before changing `validator.js`, subclassing `Model` in a large codebase, or deciding whether a proposed refactor is actually a breaking change.

---

### **2. Source Map**

#### **2.1 Files that define actual `Validator` behavior**

| File                                               | Why it matters                                                                                                 | Stable/public impact |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------- |
| `src/rawmongo/orm/validator.js`                    | Primary implementation of validation, defaults, normalization, and built-in type checks                        | **Highest**          |
| `src/rawmongo/orm/model.js`                        | Calls `Validator.validate(...)` during instance `save()` and stores the validated result back into `this._doc` | **High**             |
| `src/rawmongo/index.js`                            | Re-exports `Validator` from the package root                                                                   | **High**             |
| `src/rawmongo/driver/mongo_client.js`              | `connect()` auto-wires `Model` and `Mongo`, which makes model-backed validation usable after connection        | **Medium**           |
| `src/foundation/providers/MongoServiceProvider.js` | Registers both `Validator` and `mongo.validator` in the application container                                  | **Medium**           |

The main behavioral contract lives in `validator.js`. The other four files matter because they determine how application code imports the class, how models invoke it, and how framework/bootstrap code exposes it to the container or auto-configures it during connect.

#### **2.2 Dependency graph**

```text picker
index.js
   |
   +--> exports Validator
            |
            v
      validator.js
            |
            +--> used by Model.validate()
                    |
                    v
               Model.save()
            |
            +--> reachable after MongoClient.connect()
            |
            +--> bound into app container by MongoServiceProvider
```

This graph is narrow on purpose. `Validator` is not tied into sessions, transactions, change streams, events, or driver command execution. Its meaningful lifecycle is: **import -> validate -> return or throw**.

---

### **3. Annotated Walkthrough of `validator.js`**

#### **3.1 Module prelude**

At the top of the file, `validator.js` imports `BSON` from `#bson` and destructures `ObjectId` once at module scope. No client, db, config, environment variable, cache, or event dependency appears in this file. That is why direct `Validator.validate(...)` usage has no database bootstrap requirement.

##### **What this proves**

| Source lines          | Proven behavior                                  |
| --------------------- | ------------------------------------------------ |
| `validator.js:5-7`    | Only BSON is imported directly                   |
| `validator.js:9-105`  | The file exports one class, `Validator`          |
| `validator.js:16-104` | All validation behavior is synchronous and local |

#### **3.2 `validate(doc, schema)` — the whole runtime pipeline**

The method begins with an immediate schema bypass:

```js picker
if (!schema) return doc;
```

That one line is a real contract. It means falsy schemas do **not** clone, do **not** normalize, and do **not** validate. Identity is preserved on that path. When a schema is present, the validator creates a shallow clone with `{ ...doc }`, then iterates `Object.entries(schema)` and performs the field pipeline in a fixed order: normalize rule, apply default, enforce required, skip remaining checks for `undefined`/`null`, then run type, enum, numeric bounds, and regex checks.

##### **Per-step walkthrough**

| Lines   | Stage              | What happens                                                     | User-visible consequence                                |
| ------- | ------------------ | ---------------------------------------------------------------- | ------------------------------------------------------- |
| `16-17` | Schema gate        | Returns original `doc` when schema is falsy                      | No validation, no clone, same reference                 |
| `19`    | Clone              | `validatedDoc = { ...doc }`                                      | Top-level object changes identity                       |
| `21-23` | Rule normalization | `_normalizeRule(rules)` per field                                | Shorthand and fallback semantics apply every call       |
| `27-31` | Defaulting         | Default only when `value === undefined`                          | `null`, `false`, `0`, `''` do not trigger defaults      |
| `33-36` | Required           | Rejects `undefined`, `null`, `''` when `rule.required` is truthy | Empty string counts as missing                          |
| `38-39` | Short-circuit      | Optional `undefined`/`null` skips later checks                   | Optional `null` can pass                                |
| `41-44` | Type check         | `_checkType(...)` only when `rule.type` is truthy                | No type enforcement if type is absent or unsupported    |
| `46-49` | Enum               | Uses `.includes(value)`                                          | Enum definitions must behave like arrays                |
| `51-55` | Min/max            | Runs only when `typeof value === 'number'`                       | Not a length/date/object-size validator                 |
| `57-60` | Regex              | Runs only when `rule.match` is truthy and value is a string      | Regex state comes from the supplied `RegExp`            |
| `63`    | Return             | Returns the validated clone                                      | Defaults and preserved extra fields come back in result |

##### **Operational reading**

The safest way to read the method is:

```text picker
falsy schema -> return input as-is
truthy schema -> shallow clone -> per-field checks -> first failure throws
```

There is no accumulation of multiple errors, no post-processing phase, no cleanup phase, and no catch/rewrite layer inside the method itself.

#### **3.3 `_normalizeRule(rule)` — where most surprises come from**

`_normalizeRule()` is only twelve lines long, but it explains almost every “why did this schema behave that way?” question. It has three outcomes:

1. function or array -> `{ type: rule }`
2. object with no truthy `type`, no truthy `required`, and no truthy `default` -> `{ type: Object }`
3. otherwise -> original rule object unchanged

##### **Annotated normalization table**

| Authoring form                     | Normalized result    | Source-level implication                              |
| ---------------------------------- | -------------------- | ----------------------------------------------------- |
| `name: String`                     | `{ type: String }`   | Good shorthand                                        |
| `age: Number`                      | `{ type: Number }`   | Good shorthand                                        |
| `tags: [String]`                   | `{ type: [String] }` | Looks expressive, but is not enforced later           |
| `{ type: String, required: true }` | unchanged            | Best explicit form                                    |
| `{ enum: ['draft', 'live'] }`      | `{ type: Object }`   | Enum intent is effectively discarded                  |
| `{ min: 0 }`                       | `{ type: Object }`   | Min intent is effectively discarded                   |
| `{ default: false }`               | `{ type: Object }`   | Falsy default does not protect the rule from fallback |
| `{ nested: String }`               | `{ type: Object }`   | Not recursive nested validation                       |

> **Warning**
>
> The fallback test is based on **truthiness**, not property existence. That is why falsy defaults such as `false`, `0`, or `''` are unsafe unless you also supply an explicit supported `type`.

#### **3.4 `_checkType(field, value, type)` — narrow by design**

`_checkType()` enforces exactly six descriptors:

* `String`
* `Number`
* `Boolean`
* `Date`
* `Array`
* `ObjectId`

There is no final `else` and no generic constructor check. Anything outside those six branches falls through with no type error from this method.

##### **Exact enforcement map**

| Descriptor | Check used                   | Result                                |
| ---------- | ---------------------------- | ------------------------------------- |
| `String`   | `typeof value !== 'string'`  | Throws on non-string                  |
| `Number`   | `typeof value !== 'number'`  | Throws on non-number                  |
| `Boolean`  | `typeof value !== 'boolean'` | Throws on non-boolean                 |
| `Date`     | `!(value instanceof Date)`   | Throws on non-`Date` instance         |
| `Array`    | `!Array.isArray(value)`      | Throws on non-array                   |
| `ObjectId` | `!ObjectId.isValid(value)`   | Throws on invalid ObjectId-like value |

##### **What is *not* enforced**

| Descriptor             | What actually happens             |
| ---------------------- | --------------------------------- |
| `Object`               | No type error from `_checkType()` |
| Custom constructor     | No type error from `_checkType()` |
| `[String]`             | No type error from `_checkType()` |
| Any other truthy value | No type error from `_checkType()` |

This is one of the module’s most important non-obvious contracts: **unsupported type descriptors are not rejected as schema errors; they simply do not produce validator type failures**.

---

### **4. Integration Contracts Outside `validator.js`**

#### **4.1 Model instance validation is a separate contract**

`Model` has an **instance** method named `validate()` that reads `this.constructor.schema` and, when present, replaces `this._doc` with the return value of `Validator.validate(this._doc, schema)`. Then `save()` immediately calls that instance validator before any collection insert/update logic begins.

##### **What this means in practice**

| Source lines       | Contract                                                                              |
| ------------------ | ------------------------------------------------------------------------------------- |
| `model.js:221-227` | Model instance validation is schema-driven and mutates internal `_doc` by replacement |
| `model.js:239-273` | Validation always runs before instance save writes                                    |
| `model.js:247-269` | Insert/update uses the validated `_doc`                                               |

##### **Important distinction**

This is not the only `validate` in `Model`. Much later in the file, `Model` also defines a **static** method:

```js picker
static async validate(options) {
    return this._collection().validate(options);
}
```

That static method is a collection-management pass-through, not ORM document validation. So `User.validate()` and `user.validate()` do **not** mean the same thing in this module family.

> **Warning**
>
> `instance.validate()` means “run RawMongo ORM schema validation on this model’s `_doc`.”
>
> `static validate(options)` means “run the collection `validate` command through the driver-facing collection API.”

#### **4.2 `Model.schema` and `Model.defaults` do not play the same role**

By default, `Model.schema` returns `null`, making models schemaless unless subclasses override it. `Model.defaults` also returns `null`, but the instance validation path does **not** read it. The instance method only reads `this.constructor.schema` before calling `Validator.validate(...)`.

That gives you a hard source-level rule:

```text picker
schema drives Validator
defaults property on Model does not
```

#### **4.3 Package-root export contract**

`index.js` re-exports `Validator` from `./orm/validator.js` as part of RawMongo’s ORM surface. That is the stable package-level import point documented across the earlier chapters.

```js picker
export { Model } from './orm/model.js';
export { Mongo } from './orm/mongo.js';
export { QueryBuilder } from './orm/builder.js';
export { Validator } from './orm/validator.js';
```

Removing or renaming that export would be a package-entry breaking change even if `validator.js` itself stayed identical.

#### **4.4 Connection bootstrap contract**

`MongoClient.connect()` auto-wires the ORM by calling `Model.setClient(this)` and `Mongo.setClient(this)`, then sets the default db name for both abstractions based on the connection URL path. That is why a normal `MongoClient.connect()` call makes `Model.save()` usable without a separate `Model.setClient(...)` step in application bootstrap.

##### **Why this matters to `Validator`**

Direct `Validator.validate(...)` does not need a client at all. But model-backed validation frequently occurs inside `save()`, and that save path later resolves collections through the model’s configured client. So this auto-wiring is not part of the validator’s own logic, but it is part of the normal “validated model save” experience.

#### **4.5 Service-provider binding contract**

`RawMongoServiceProvider.register()` exposes two relevant bindings:

```js picker
this.app.singleton('mongo.validator', () => new Validator(manager.db()));
this.app.singleton('Validator', () => Validator);
```

The second binding exposes the class itself. The first binding constructs an instance with `manager.db()`. Since `validator.js` defines no constructor logic and no instance methods, that instance-shaped binding is best understood as a compatibility convenience, not a signal that the validator is database-aware or stateful.

---

### **5. Breaking-Change Matrix**

This section answers the maintainer question: **if I edit this line, what do I break?**

| Change candidate                                                            | Source area                       | Why it is breaking                                                                      |
| --------------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------------------------------------------- |
| Make falsy-schema path return a clone instead of the original doc           | `validator.js:17`                 | Changes identity semantics for schemaless validation                                    |
| Replace shallow clone with deep clone                                       | `validator.js:19`                 | Changes nested reference behavior and runtime cost                                      |
| Apply defaults for `null` or all falsy values                               | `validator.js:28-31`              | Changes long-standing defaulting rules                                                  |
| Stop treating `''` as missing for required fields                           | `validator.js:34-35`              | Changes required-string behavior                                                        |
| Remove the null/undefined short-circuit                                     | `validator.js:38-39`              | Optional `null` values would begin failing later checks                                 |
| Change `_normalizeRule()` fallback from truthiness-based to existence-based | `validator.js:72-75`              | Changes how many current schemas normalize, including some “accidentally accepted” ones |
| Add enforcement for `Object` or custom constructors                         | `validator.js:79-104`             | Existing schemas that silently passed would start throwing                              |
| Remove package-root export                                                  | `index.js:25-28`                  | Breaks imports from `#rawmongo` / package entry                                         |
| Stop auto-wiring `Model` in `MongoClient.connect()`                         | `mongo_client.js:79-87`           | Breaks normal model bootstrap expectations                                              |
| Remove `mongo.validator` binding                                            | `MongoServiceProvider.js:478-491` | Breaks container consumers depending on that legacy helper                              |

> **Tip**
>
> The most dangerous edits are usually the ones that look like “obvious correctness fixes,” especially around `_normalizeRule()` and `_checkType()`. They may improve behavior, but they still change the currently documented contract.

---

### **6. Maintainer Review Checklist**

Before changing `Validator`, verify each item below.

#### **6.1 Behavior checklist**

| Question                                                                    | Why it matters                                    |
| --------------------------------------------------------------------------- | ------------------------------------------------- |
| Does the change alter schema-falsy identity behavior?                       | Users may rely on `validate(doc, null) === doc`   |
| Does the change alter shallow-vs-deep clone semantics?                      | Nested object sharing is part of current behavior |
| Does the change affect defaults for `undefined` only?                       | This is a core documented rule                    |
| Does the change alter required handling for empty string?                   | Many forms rely on that check                     |
| Does the change alter optional `null` acceptance?                           | Current skip behavior is source-proven            |
| Does the change alter normalization of enum-only/min-only/match-only rules? | This is the sharpest compatibility edge           |
| Does the change expand or narrow supported type descriptors?                | Type acceptance is currently very narrow          |

#### **6.2 Integration checklist**

| Question                                                                          | Why it matters                                           |
| --------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Does model instance `validate()` still replace `_doc` with the validator result?  | Defaults only reach persistence through that replacement |
| Does `save()` still validate before collection writes?                            | This preserves the ORM lifecycle contract                |
| Does the package root still export `Validator`?                                   | Import compatibility                                     |
| Does `MongoClient.connect()` still auto-wire `Model` and `Mongo`?                 | Bootstrap compatibility                                  |
| Does the service provider still expose `Validator`/`mongo.validator` as expected? | Framework/container compatibility                        |

---

### **7. Final Source-Level Conclusions**

The source supports a very specific interpretation of RawMongo’s validator layer:

1. `Validator` itself is a **small static utility**, not a database service.
2. The true public contract is mostly encoded in about ninety lines of code inside `validator.js`.
3. The model layer depends on it through **instance** validation before `save()`, while `Model.validate()` as a **static** method means something entirely different.
4. The package root, `MongoClient.connect()`, and the service provider each add a small but real integration contract around importing, bootstrapping, and container access.
5. Many future “fixes” would be **breaking changes**, especially around normalization, defaulting, and unsupported type descriptors.