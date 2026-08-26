---
title: Compatibility Evolution
description:  Compatibility Evolution, Versioning Strategy, and Future-Safe Extension Design
section: rawmongo-validator
docPath: rawmongo/validator
category: RawMongo Validator
sourceFile: src/rawmongo/driver/validator.js
# tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter explains how to evolve `Validator` safely without breaking applications that already depend on its current behavior.

The important constraint is that `Validator` is small, but its behavior is highly observable. A consumer can detect whether `validate(doc, null)` returns the same object, whether a truthy schema produces a shallow clone, whether defaults apply only for `undefined`, whether optional `null` skips later checks, whether `_normalizeRule()` rewrites certain objects to `{ type: Object }`, and whether `_checkType()` enforces only six built-in descriptors. Those details are not hidden implementation noise; they are part of the runtime contract because they directly affect user documents and model saves. 

The model layer reinforces that contract by calling `Validator.validate(...)` inside instance `validate()`, then running instance validation at the start of `save()`. Static model helpers, `Mongo.collection(...)`, `QueryBuilder` writes, and raw collection methods do not automatically call `Validator`, so changing validator behavior affects the model-save path but not RawMongo’s raw paths unless consumers opt into validation manually.    

---

### **1. Compatibility Philosophy**

`Validator` should be treated as a **source-level contract module**.

Even though its implementation is short, applications may rely on:

* exact thrown error messages
* pass-through behavior for falsy schemas
* shallow-clone behavior for truthy schemas
* defaults applying only to `undefined`
* optional `null` acceptance
* extra field preservation
* limited type enforcement
* non-validating behavior of raw write paths

Changing those behaviors may improve correctness in one sense, but it can still be a breaking change for existing applications.  

> **Compatibility rule**
>
> Do not classify a change as “safe” merely because it makes the validator stricter or more expressive. If existing documents that used to pass now fail, or existing returned shapes change, it is compatibility-sensitive.

---

### **2. Stable Contract vs Internal Machinery**

#### **2.1 Stability classification**

| Surface                                             | Classification          | Compatibility guidance                                            |
| --------------------------------------------------- | ----------------------- | ----------------------------------------------------------------- |
| `Validator` export from package root                | Public                  | Preserve import compatibility                                     |
| `Validator.validate(doc, schema)`                   | Public                  | Treat behavior changes as release-noteworthy                      |
| `model.validate()` instance                         | Public ORM path         | Preserve delegation into `Validator` when schema exists           |
| `model.save(options)` validation-before-write order | Public ORM lifecycle    | Preserve validation before insert/update                          |
| `Model.create(attributes, options)`                 | Public ORM lifecycle    | Preserve create → save → validate behavior                        |
| `_normalizeRule(rule)`                              | Internal but observable | White-box tests may depend on it; change carefully                |
| `_checkType(field, value, type)`                    | Internal but observable | Type behavior is externally visible through `validate()`          |
| `this._doc` replacement in `model.validate()`       | Internal state mutation | Important for persistence behavior and white-box tests            |
| `mongo.validator` provider binding                  | Compatibility plumbing  | Do not present as a DB-aware instance API                         |
| Raw model/static/builder/collection write paths     | Public raw behavior     | Preserve non-validating nature unless adding explicit opt-in APIs |

The package root exports `Validator`, `Model`, `Mongo`, and `QueryBuilder`; the service provider also binds `Validator` as a class and `mongo.validator` as an instance-shaped helper. However, `validator.js` itself defines static methods only, so compatibility should be anchored on the class/static API rather than a stateful instance model.   

#### **2.2 Internal does not mean harmless**

`_normalizeRule()` and `_checkType()` are underscore-prefixed, so they should not be treated as the public API. But because `validate()` calls them, their behavior leaks into public outcomes. For example, changing `_checkType()` to enforce `Object` would affect schemas that currently normalize to `{ type: Object }` and pass without object-type checking. 

> **Warning**
>
> Internal helper changes can still be breaking if they alter the result of `Validator.validate(...)`.

---

### **3. Breaking-Change Categories**

#### **3.1 High-risk validator changes**

| Change                                                           | Why it is breaking                                                    |
| ---------------------------------------------------------------- | --------------------------------------------------------------------- |
| Make falsy schemas clone instead of returning the original input | Changes identity semantics                                            |
| Deep-clone documents when a schema is present                    | Changes nested reference behavior and performance                     |
| Apply defaults to `null` or `''`                                 | Changes defaulting semantics                                          |
| Stop treating `''` as missing for `required`                     | Changes required-string behavior                                      |
| Remove optional `null` short-circuit                             | Optional nullable fields may begin failing type/enum/match            |
| Enforce `Object` in `_checkType()`                               | Existing nested-looking or fallback rules may start failing           |
| Enforce custom constructors                                      | Existing unsupported descriptors may start failing                    |
| Make `[String]` enforce array-of-string                          | Existing data accepted by array-literal descriptors may start failing |
| Strip unknown fields                                             | Returned document shape changes                                       |
| Aggregate all errors instead of first failure                    | Error timing and shape change                                         |
| Make validation async                                            | Public API changes from sync throw/return to Promise                  |
| Change exact error strings                                       | Tests and API error mapping may break                                 |

Each item conflicts with behavior visible in `validate()`, `_normalizeRule()`, or `_checkType()`. 

#### **3.2 High-risk integration changes**

| Change                                                            | Why it is breaking                                      |
| ----------------------------------------------------------------- | ------------------------------------------------------- |
| Stop `save()` from calling `validate()` first                     | Model writes would no longer be automatically validated |
| Make static `Model.insertOne(...)` validate                       | Raw pass-through behavior changes                       |
| Make `QueryBuilder.update(...)` validate                          | Fluent raw write behavior changes                       |
| Make `Mongo.collection(...)` return a validating wrapper          | Native-driver-style behavior changes                    |
| Remove `Validator` from the package root export                   | Import path breaks                                      |
| Remove provider `Validator` binding                               | Container users break                                   |
| Treat static `Model.validate(options)` as ORM document validation | Collection command semantics break                      |

The source defines model instance validation separately from static collection helpers, raw `Mongo` factory behavior, builder writes, and collection/server validation commands.     

---

### **4. Additive Changes That Are Usually Safer**

Some improvements can be added without changing current behavior, as long as they are opt-in and clearly named.

#### **4.1 Safer additive patterns**

| Desired capability             | Safer shape                                                 | Why                                                |
| ------------------------------ | ----------------------------------------------------------- | -------------------------------------------------- |
| Strict unknown-field rejection | New explicit option or separate helper                      | Does not change current default preservation       |
| Recursive nested validation    | New opt-in rule form or new method                          | Does not reinterpret existing nested-looking rules |
| Array element validation       | New explicit option/rule syntax                             | Does not change `[String]` retroactively           |
| Custom validators              | New explicit rule property with defined sync/async behavior | Avoids surprising existing rules                   |
| Error aggregation              | New method such as a collector API                          | Keeps `validate()` first-error behavior            |
| Schema compilation/cache       | New internal optimization only if results remain identical  | Does not alter semantics                           |
| Coercion/casting               | New explicit transform/cast layer                           | Keeps current check-not-transform behavior         |

> **Design rule**
>
> Add new behavior behind new names or explicit options. Do not silently reinterpret existing schema shapes.

#### **4.2 Example: future strict mode as opt-in**

The current validator preserves unknown fields because it clones the whole document and loops over schema entries. A future strict mode should therefore not become the default. It would need to be explicit, because changing default behavior would remove fields from returned documents and model saves.  

```js picker
// Hypothetical future design only.
// Not implemented in current source.
Validator.validateStrict(doc, schema);
```

This kind of separate entry point would be safer than changing `Validator.validate(...)`.

#### **4.3 Example: future array element validation as opt-in**

Currently, `[String]` becomes `{ type: [String] }`, and `_checkType()` does not enforce array-literal descriptors. A future change that makes `[String]` mean “array of strings” would be breaking if enabled silently. 

A safer future direction would require a new explicit shape, such as a clearly named option or a separate validator path. This documentation does not claim such an API exists today.

---

### **5. Versioning Guidance**

This section describes how to classify validator changes in release planning. It does not assert a package-wide semantic-versioning policy; it is a practical compatibility guide based on the current source.

#### **5.1 Patch-level candidate changes**

| Change type              | Patch-safe only if                                               |
| ------------------------ | ---------------------------------------------------------------- |
| Documentation correction | It matches the source and does not imply new behavior            |
| Internal refactor        | All conformance tests produce identical outputs/errors           |
| Performance optimization | Return identity, error timing, and side effects remain identical |
| Test addition            | It documents current behavior                                    |
| Provider/logging cleanup | Public bindings and lifecycle remain compatible                  |

#### **5.2 Minor-level candidate changes**

| Change type                    | Requirement                                   |
| ------------------------------ | --------------------------------------------- |
| New explicit validation helper | Must not change `Validator.validate(...)`     |
| New opt-in option              | Must default to current behavior              |
| New diagnostics utility        | Must not alter validation results             |
| New schema authoring helper    | Must compile to current supported rule shapes |
| New provider binding           | Must not replace existing bindings            |

#### **5.3 Major-level candidate changes**

| Change type                                  | Why major-level                            |
| -------------------------------------------- | ------------------------------------------ |
| Changing default normalization semantics     | Existing schemas may pass/fail differently |
| Adding default strict unknown-field behavior | Returned document shapes change            |
| Making validation async                      | Public call pattern changes                |
| Enforcing new type descriptors by default    | Existing documents may fail                |
| Reinterpreting `[String]`                    | Existing schemas change meaning            |
| Changing model raw pass-throughs to validate | Raw write semantics change                 |

---

### **6. Migration Notes for Future Maintainers**

When a compatibility-sensitive change is unavoidable, ship it with migration notes that answer the following questions.

#### **6.1 Required migration-note fields**

| Field                 | Why it matters                                                 |
| --------------------- | -------------------------------------------------------------- |
| Old behavior          | Consumers need to recognize affected code                      |
| New behavior          | Consumers need the exact new rule                              |
| Affected entry points | Direct `Validator`, `model.save()`, raw writes, provider, etc. |
| Failure mode          | Error message, returned shape, or persistence difference       |
| Safe rewrite          | Concrete code transformation                                   |
| Rollback strategy     | How to temporarily preserve old behavior                       |
| Test updates          | Which conformance tests must change                            |
| Raw path impact       | Whether non-validating paths remain non-validating             |

#### **6.2 Example migration note: hypothetical `Object` enforcement**

```md picker
### Change: `type: Object` is now enforced

Old behavior:
- `{ type: Object }` did not produce a type error.
- Nested-looking rules often normalized to `{ type: Object }` and passed flexibly.

New behavior:
- `{ type: Object }` now requires non-null plain object values.

Affected:
- `Validator.validate(...)`
- `model.validate()`
- `model.save()`
- `Model.create()`

Safe rewrite:
- For flexible fields, remove the `type` rule or use a new explicit flexible marker.
- For nested validation, validate nested objects separately or opt into the new recursive API if available.
```

This exact change is **not** present in the current code. It is shown as a migration-note pattern for future maintainers. Current `_checkType()` does not enforce `Object`. 

---

### **7. Compatibility Test Matrix**

Every release that touches `Validator`, `Model`, `Mongo`, `QueryBuilder`, `Collection`, or provider bindings should run a compatibility test matrix.

#### **7.1 Direct validator tests**

| Test                                          | Expected current result |
| --------------------------------------------- | ----------------------- |
| `Validator.validate(doc, null) === doc`       | `true`                  |
| `Validator.validate(doc, {}) !== doc`         | `true`                  |
| Default applies for `undefined`               | yes                     |
| Default does not apply for `null`             | yes                     |
| Required rejects `''`                         | yes                     |
| Optional `null` skips type checks             | yes                     |
| Unknown fields survive                        | yes                     |
| First error throws immediately                | yes                     |
| `Object` descriptor is not enforced           | yes                     |
| `[String]` is not enforced as array-of-string | yes                     |

These expectations come directly from `validator.js`. 

#### **7.2 Model lifecycle tests**

| Test                                                    | Expected current result |
| ------------------------------------------------------- | ----------------------- |
| `model.validate()` calls `Validator` when schema exists | yes                     |
| `model.validate()` does nothing when schema is falsy    | yes                     |
| `save()` validates before insert/update                 | yes                     |
| `create()` calls `save()`                               | yes                     |
| `save()` returns `this`                                 | yes                     |
| update save excludes `_id` from `$set`                  | yes                     |
| `Model.defaults` is not read by validator path          | yes                     |

These expectations come from the model instance lifecycle. 

#### **7.3 Raw-boundary tests**

| Test                                              | Expected current result |
| ------------------------------------------------- | ----------------------- |
| `Model.insertOne(...)` bypasses validator         | yes                     |
| `Model.updateOne(...)` bypasses validator         | yes                     |
| `Model.native()` returns raw collection path      | yes                     |
| `Mongo.collection(...)` returns raw collection    | yes                     |
| `QueryBuilder.update(...)` bypasses validator     | yes                     |
| `Collection.validate(...)` is server command      | yes                     |
| `Admin.validateCollection(...)` is server command | yes                     |

These expectations are proven by static model pass-throughs, the `Mongo` factory, builder write methods, collection CRUD/validate commands, and admin validate command behavior.     

---

### **8. Extension Design Guidelines**

#### **8.1 Preserve the current default lane**

The current lane is:

```text picker
flat schema
  -> shallow clone
  -> per-field normalization
  -> default for undefined only
  -> required
  -> optional null/undefined skip
  -> limited built-in type checks
  -> enum/min/max/match
  -> first failure throws
```

Any extension should preserve that lane unless the release explicitly declares a breaking change. 

#### **8.2 Prefer new helpers over overloaded behavior**

Avoid overloading existing shapes like this:

```js picker
// Risky future direction if introduced silently:
tags: [String]
```

Because the current source already accepts array-literal rules but does not enforce them. Reusing that shape for new semantics would retroactively change existing schemas. 

Prefer explicit future forms that cannot be confused with current behavior.

#### **8.3 Keep raw APIs raw**

RawMongo intentionally exposes both ORM and raw layers. The raw layer is not a bug; it is part of the package design.

```text picker
ORM validated:
  model.save()
  Model.create()

Raw:
  Model.native()
  Mongo.collection()
  QueryBuilder writes
  Collection CRUD
```

Changing raw APIs to validate automatically would collapse a useful boundary and break code that deliberately uses driver-like behavior.    

#### **8.4 Keep server validation command names distinct**

Do not blur these APIs:

```js picker
user.validate();       // ORM document validation
await User.validate(); // collection/server validate command
```

Static `Model.validate(options)`, `Collection.validate(options)`, and `Admin.validateCollection(...)` are command-level validation surfaces, not document rule execution.   

---

### **9. Deprecation Strategy**

If a current behavior needs to be replaced, prefer a deprecation path instead of an immediate semantic switch.

#### **9.1 Recommended deprecation stages**

| Stage   | Action                                                                  |
| ------- | ----------------------------------------------------------------------- |
| Stage 1 | Document the sharp edge clearly                                         |
| Stage 2 | Add an explicit safer API or opt-in mode                                |
| Stage 3 | Add tests for both old and new behavior                                 |
| Stage 4 | Emit optional diagnostics outside the validator hot path, if applicable |
| Stage 5 | Announce future default change                                          |
| Stage 6 | Change default only in a major compatibility release                    |

#### **9.2 Good candidates for staged deprecation**

| Current behavior                                       | Why it may need careful evolution           |
| ------------------------------------------------------ | ------------------------------------------- |
| `[String]` accepted but unenforced                     | Looks like array element validation         |
| `{ enum: [...] }` normalizing to `{ type: Object }`    | Looks like enum validation                  |
| `{ default: false }` normalizing to `{ type: Object }` | Looks like a valid default rule             |
| `Object` not being enforced                            | Looks like object validation                |
| Unknown fields preserved                               | Can surprise users expecting strict schemas |

These behaviors are source-proven and documented, so changing them should follow a staged path. 

---

### **10. Maintainer Checklist Before Releasing Validator Changes**

Use this checklist before merging or releasing any change that touches validator behavior.

| Question                                                           | Required answer                   |
| ------------------------------------------------------------------ | --------------------------------- |
| Does `Validator.validate(doc, null)` still return the same object? | Verified or intentionally changed |
| Does a truthy schema still shallow-clone?                          | Verified or intentionally changed |
| Do defaults still apply only to `undefined`?                       | Verified or intentionally changed |
| Does `required` still reject `undefined`, `null`, and `''`?        | Verified or intentionally changed |
| Does optional `null` still skip later checks?                      | Verified or intentionally changed |
| Are exact error messages unchanged?                                | Verified or intentionally changed |
| Are unsupported type descriptors still handled as intended?        | Verified or intentionally changed |
| Does `model.save()` still validate before write?                   | Verified                          |
| Are raw write paths still raw?                                     | Verified                          |
| Are migration notes written for changed behavior?                  | Required if changed               |
| Are examples updated to avoid unsafe schema shapes?                | Required                          |
| Are provider and package-root exports intact?                      | Verified                          |

The package root and service provider are part of the practical consumption surface, so import/container compatibility should be verified alongside validator semantics.  

---

### **11. Chapter Summary**

`Validator` is easy to change but not easy to change safely.

The durable compatibility model is:

```text picker
Public:
  Validator.validate(...)
  model.validate()
  model.save()
  Model.create()
  package-root Validator export

Observable internals:
  _normalizeRule(...)
  _checkType(...)
  this._doc replacement during model validation

Raw boundaries:
  Model.native()
  static Model write helpers
  QueryBuilder writes
  Mongo.collection(...)
  Collection CRUD
  Collection/Admin validate commands
```

Future evolution should preserve today’s default behavior unless a release deliberately chooses a breaking change. New functionality should be opt-in, named clearly, and tested against the conformance suite. The highest-risk areas are normalization, defaulting, unknown-field handling, unsupported type descriptors, and the boundary between validated model saves and raw driver-style operations. 