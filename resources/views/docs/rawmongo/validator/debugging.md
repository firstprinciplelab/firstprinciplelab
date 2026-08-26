---
title: Debugging
description: CHAPTER 6 — Debugging, Troubleshooting, Safety, and Compatibility
section: rawmongo-validator
docPath: rawmongo/validator
category:  Debugging
sourceFile: src/rawmongo/driver/validator.js
# tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


### **1. Debugging Mental Model**

The fastest way to debug `Validator` is to separate **pure validation failures** from **model/database integration failures**.

At the file level, `Validator.validate(doc, schema)` is a synchronous, stateless utility. It either returns the original document immediately when `schema` is falsy, or it shallow-clones the document and runs checks in this order: default application, required, null/undefined short-circuit, type, enum, numeric min/max, and regex match (`validator.js:16-63`). 

Inside the ORM, `Model.validate()` reads `this.constructor.schema` and replaces `this._doc` with the return value from `Validator.validate(...)`. Then `Model.save()` calls `this.validate()` **before** it resolves the collection or performs insert/update work (`model.js:221-245`). That means validation errors happen before any database write path begins. 

A different class of failure appears only when you go through `Model.save()`: collection resolution eventually calls `Model._resolveClient()`, which throws `Database client not set. Call Model.setClient(client).` if no client has been wired (`model.js:114-117`). A connected `MongoClient` fixes that automatically because `connect()` calls `Model.setClient(this)` and assigns the default model database name (`mongo_client.js:76-89`).  

> **Tip**
>
> When a model save fails, first ask: **did validation fail before DB access, or did collection/client setup fail after validation?** That single split removes most ambiguity.

---

### **2. Troubleshooting Matrix**

| Symptom                                                                           | Likely cause                                                                                                                                    | How to confirm                                                                                                | Fix                                                                                                                                                 |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Validation appears to do nothing                                                  | `schema` is falsy, so `validate()` returns the original `doc` immediately                                                                       | Log the schema or inspect `this.constructor.schema`; the default `Model.schema` is `null`                     | Pass a real schema object or override `static get schema()` on the model (`validator.js:16-17`; `model.js:82-84`)                                   |
| A default is not applied                                                          | Defaults run only when the current value is exactly `undefined`                                                                                 | Log the incoming value; `null`, `false`, `0`, and `''` do not trigger defaults                                | Normalize missing values to `undefined`, or set the value earlier (`validator.js:27-31`)                                                            |
| `Validation Error: Field 'x' is required.` even though the field exists           | The value is `undefined`, `null`, or `''`; required treats empty string as missing                                                              | Print the actual runtime value after any defaulting                                                           | Supply a non-empty value, remove `required`, or change the default (`validator.js:33-35`)                                                           |
| `enum`, `min`, or `match` seems ignored                                           | `_normalizeRule()` converted the rule object to `{ type: Object }` because it had no truthy `type`, truthy `required`, or truthy `default`      | Inspect `Validator._normalizeRule(rule)` in a test; an enum-only or min-only object will reveal the issue     | Always use an explicit supported `type` such as `{ type: String, enum: [...] }` or `{ type: Number, min: 0 }` (`validator.js:66-76`)                |
| `[String]` accepts non-array values                                               | Array shorthand becomes `{ type: [String] }`, but `_checkType()` only enforces the `Array` constructor, not array-literal descriptors           | Reproduce with `Validator.validate({ tags: 'x' }, { tags: [String] })`                                        | Use `{ type: Array }` for array-ness and validate elements separately (`validator.js:66-76`, `79-103`)                                              |
| A custom constructor in `type` has no effect                                      | `_checkType()` only handles `String`, `Number`, `Boolean`, `Date`, `Array`, and `ObjectId`                                                      | Test with an invalid value and observe that no type error is thrown                                           | Add custom validation outside this module, or use a supported built-in descriptor (`validator.js:79-103`)                                           |
| `null` passes when you expected a type error                                      | Non-required `null` and `undefined` short-circuit the remaining checks                                                                          | Validate a doc with `null` and see that validation continues to the next field                                | Mark the field `required` or reject `null` before validation (`validator.js:38-39`)                                                                 |
| `NaN` passes a `Number` rule                                                      | `typeof NaN === 'number'`, and the min/max comparisons do not reject it; this follows from the implementation                                   | Check with `Number.isNaN(value)` before validation                                                            | Pre-sanitize numeric inputs or add a custom `Number.isFinite` check before calling `Validator` (`validator.js:51-55`, inference from JS semantics)  |
| Regex checks behave inconsistently across repeated validations                    | `validate()` calls `rule.match.test(value)` directly; global/sticky regex state can carry across calls                                          | Inspect `rule.match.flags` and `rule.match.lastIndex` during repeated tests                                   | Prefer non-global regexes for schema matching (`validator.js:57-59`, inference from JS semantics)                                                   |
| Extra fields still appear in saved data                                           | `Validator` preserves unknown keys, and `Model.save()` writes the whole document except `_id` on update or inserts the whole document on insert | Compare input vs validated output, then inspect the update/insert path                                        | Strip or whitelist fields before validation/save if you need strict schemas (`validator.js:19-63`; `model.js:247-269`)                              |
| `Database client not set. Call Model.setClient(client).` during `save()`          | You are using the model path without a configured client                                                                                        | The error text comes from `Model._resolveClient()`                                                            | Connect a `MongoClient` first, or manually call `Model.setClient(client)` (`model.js:114-117`; `mongo_client.js:79-87`)                             |
| A schema mistake throws a generic `TypeError` instead of a clean validation error | The code assumes `enum` supports `.includes()` and `.join()`, and `match` supports `.test()`                                                    | Inspect the stack trace; it will point into the validator loop rather than a clean `Validation Error:` branch | Keep schema definitions explicit and trusted; use arrays for `enum` and `RegExp` for `match` (`validator.js:46-59`)                                 |

---

### **3. Exact Errors You Will Actually See**

The validator throws plain `Error` objects. These are the exact validator-generated messages visible in the source. 

| Condition            | Exact message                                                  |
| -------------------- | -------------------------------------------------------------- |
| Required check fails | `Validation Error: Field '<field>' is required.`               |
| Enum check fails     | `Validation Error: Field '<field>' must be one of [<values>].` |
| Numeric min fails    | `Validation Error: '<field>' must be >= <min>`                 |
| Numeric max fails    | `Validation Error: '<field>' must be <= <max>`                 |
| Regex check fails    | `Validation Error: '<field>' format is invalid.`               |
| String type fails    | `Validation Error: '<field>' must be a String.`                |
| Number type fails    | `Validation Error: '<field>' must be a Number.`                |
| Boolean type fails   | `Validation Error: '<field>' must be a Boolean.`               |
| Date type fails      | `Validation Error: '<field>' must be a Date.`                  |
| Array type fails     | `Validation Error: '<field>' must be an Array.`                |
| ObjectId check fails | `Validation Error: '<field>' must be a valid ObjectId.`        |

A second, non-validator error often shows up when the validator is reached through `Model.save()` without a configured client:

| Condition                     | Exact message                                            |
| ----------------------------- | -------------------------------------------------------- |
| Model save path has no client | `Database client not set. Call Model.setClient(client).` |

That message belongs to the model layer, not the validator itself. It is thrown by `Model._resolveClient()` during collection resolution (`model.js:114-117`). 

> **Note**
>
> `Validator` stops at the **first** failing field/rule. It does not aggregate multiple validation errors into one result object (`validator.js:21-60`). 

---

### **4. Common Debugging Workflows**

#### **4.1 Isolate the schema without touching the database**

Because `Validator.validate()` is a pure synchronous utility with no collection or client access, it is the best place to reproduce schema failures in isolation (`validator.js:16-63`). 

```js picker
import { Validator } from '#rawmongo';

const schema = {
  email: { type: String, required: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  age: { type: Number, min: 13 },
};

const doc = { email: '', age: 10 };

try {
  const out = Validator.validate(doc, schema);
  console.log('validated:', out);
} catch (err) {
  console.error('message:', err.message);
  console.dir({ doc, schema }, { depth: null });
}
```

This eliminates client wiring, collection resolution, and insert/update behavior from the debugging loop.

#### **4.2 Prove how a rule is being normalized**

Most “why is this rule ignored?” bugs come from `_normalizeRule()`, not `_checkType()`. Functions and arrays become `{ type: rule }`, while plain objects without a truthy `type`, `required`, or `default` become `{ type: Object }` (`validator.js:66-76`). 

```js picker
import { Validator } from '#rawmongo';

console.log(Validator._normalizeRule(String));
// { type: [Function: String] }

console.log(Validator._normalizeRule([String]));
// { type: [ [Function: String] ] }

console.log(Validator._normalizeRule({ enum: ['draft', 'live'] }));
// { type: [Function: Object] }

console.log(Validator._normalizeRule({ default: false }));
// { type: [Function: Object] }
```

> **Warning**
>
> `_normalizeRule()` is important internal machinery, not stable public API. It is useful for tests and debugging, but it should not become a long-term application dependency. 

#### **4.3 Separate validation errors from model/client errors**

`Model.save()` runs `this.validate()` first, then resolves the collection, then performs insert/update (`model.js:239-269`). So there are two clean checkpoints: call `model.validate()` to test only the schema path, then call `save()` to test the persistence path. 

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

const user = new User({ name: '' });

try {
  user.validate(); // schema-only checkpoint
} catch (err) {
  console.error('validation failed:', err.message);
}

// Only try save() after validation is clean and a client is configured.
```

For debugging only, inspecting `user._doc` before and after `user.validate()` is informative because `Model.validate()` replaces `_doc` with the validator’s returned object (`model.js:221-226`). Treat `_doc` as internal model state, not as stable API. 

#### **4.4 There are no events, logging hooks, or observer hooks here**

`validator.js` imports BSON, defines a class with static methods, and throws synchronous errors. It does not extend `EventEmitter`, emit events, register observers, or call any logger (`validator.js:5-104`). 

That means the reliable debugging surface is:

* `try/catch`
* the thrown `Error.message`
* direct inspection of `doc`, `schema`, and the returned validated object
* optional inspection of `model._doc` when debugging model integration

---

### **5. Security & Safety Notes**

#### **5.1 `Validator` is not a strict schema firewall**

✅ Confirmed: the validator iterates **schema fields**, not document fields, and returns a shallow clone of the full document (`validator.js:19-63`). That means unknown keys are preserved. When used through `Model.save()`, those keys are still written: update saves put every key except `_id` into `$set`, and insert saves insert the whole `doc` (`model.js:247-269`).  

This matters operationally: do not treat `Validator` as a full allowlist sanitizer for raw user input.

#### **5.2 No coercion or casting**

✅ Confirmed: type checks are strict runtime checks such as `typeof value === 'string'`, `value instanceof Date`, `Array.isArray(value)`, and `ObjectId.isValid(value)` (`validator.js:79-103`). The module does not convert `"42"` into `42`, or ISO strings into `Date` objects. 

That is safer than silent casting, but it means input normalization belongs in your app layer.

#### **5.3 Default functions execute inline**

✅ Confirmed: when a field is `undefined` and `rule.default` is defined, the validator calls `rule.default()` immediately if it is a function (`validator.js:27-31`). There is no wrapper, no sandbox, and no catch/rewrite step. 

Keep default factories:

* pure
* cheap
* deterministic
* free of I/O and side effects

#### **5.4 Schema definitions must be trusted application code**

⚠️ Needs verification at the broader package level, but at the file level the validator assumes `enum` and `match` are well-formed. It calls `.includes()`, `.join()`, and `.test()` directly (`validator.js:46-59`). If those fields are malformed, generic JavaScript errors can escape instead of clean validation messages. 

A safe rule of thumb is to treat schemas as code you control, not user-provided data.

#### **5.5 `ObjectId` is validity-based, not instance-based**

✅ Confirmed: the ObjectId branch uses `ObjectId.isValid(value)` (`validator.js:100-102`). A valid string representation can pass even when it is not an actual BSON `ObjectId` instance. 

Use an additional normalization step if your application requires concrete BSON instances before persistence.

---

### **6. Compatibility & Runtime Assumptions**

#### **6.1 Compatibility table**

| Topic                                           | Status                                   | What the code proves                                                                                                                        |
| ----------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Top-level package export                        | ✅ Confirmed                              | `Validator` is re-exported from `src/rawmongo/index.js` (`index.js:23-29`)                                                                  |
| Module syntax                                   | ✅ Confirmed                              | The file uses ESM `import` / `export` syntax (`validator.js:5-9`)                                                                           |
| Direct DB dependency for `Validator.validate()` | ✅ Confirmed                              | None in this file; validation is synchronous and local (`validator.js:16-104`)                                                              |
| `Model.save()` dependency                       | ✅ Confirmed                              | Saving through `Model` requires a configured client or `_resolveClient()` throws (`model.js:114-117`, `239-269`)                            |
| Auto-wiring through `MongoClient.connect()`     | ✅ Confirmed                              | `connect()` calls `Model.setClient(this)` and sets the default model DB name (`mongo_client.js:79-87`)                                      |
| Node built-ins used directly by `validator.js`  | ✅ Confirmed: none visible                | The file imports only `#bson` and uses plain language/runtime features (`validator.js:5-104`)                                               |
| Browser support                                 | ⚠️ Needs verification                    | The file itself has no visible Node builtin dependency, but end-to-end support depends on the package environment and resolution of `#bson` |
| Transactions / sessions                         | Not applicable to direct `Validator` use | This module does not take session or transaction options                                                                                    |

#### **6.2 Practical compatibility guidance**

You can use `Validator.validate(doc, schema)` without connecting to MongoDB first, because the method itself touches no client, db, collection, session, or network path (`validator.js:16-104`). 

You cannot assume the same for `Model.save()`. That path reaches collection resolution after validation, and it requires the model layer to have a client set (`model.js:239-245`; `114-117`). In a normal RawMongo setup, `MongoClient.connect()` performs that wiring for you (`mongo_client.js:79-87`).   

> **Note**
>
> Direct validator usage is the most portable path. Model-backed usage depends on the wider RawMongo runtime.

---

### **7. Chapter Summary**

For debugging, the key facts are simple:

* `Validator.validate()` is a synchronous, stateless, schema-driven utility. 
* `Model.save()` runs validation **before** DB access, so validation failures and client/setup failures are different phases. 
* Most surprising validator behavior comes from `_normalizeRule()` and from the exact short-circuit rules around `undefined`, `null`, and `''`. 
* The module is not a strict sanitizer: extra fields survive validation and can still be saved through the model path.  
* The direct validator path has no visible client or I/O dependency; the model save path does.  