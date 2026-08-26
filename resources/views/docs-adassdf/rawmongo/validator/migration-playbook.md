---
title: Migration Playbook
description: Migration Playbook for Existing Models and Write Paths
section: rawmongo-validator
docPath: rawmongo/validator
category: RawMongo Validator
sourceFile: src/rawmongo/driver/validator.js
tags: [rawmongo, validator, schema, conformance]
---


RawMongo does not provide a package-wide switch that suddenly makes every document path schema-aware. In the source, document validation is explicit and narrow: it happens when you call `Validator.validate(doc, schema)` directly, when a model instance runs `validate()`, and when `save()` or `Model.create()` reaches that instance validation step. By contrast, many other entry points remain deliberately raw: static `Model` collection helpers, `QueryBuilder` write methods, `Mongo.collection(...)`, raw `Collection` CRUD, and collection/admin `validate` commands do not invoke `Validator` for you. A successful migration therefore means changing **entry points and schema shapes**, not just adding a schema object.       

### **1. What this migration chapter is for**

This chapter exists for teams with an existing RawMongo codebase that already writes documents and now wants `Validator` to become a reliable part of production behavior. The hard part is usually not writing a schema. The hard part is deciding which writes should become full-document validated saves, which writes should stay raw, how to rewrite unsafe schema forms into source-safe ones, and how to deal with old documents that were created before validation existed.  

> **Note**
>
> A good migration is selective. Some paths should move to `save()` or `create()`. Some should stay raw on purpose.

### **2. First inventory: which paths are validator-aware today?**

Before changing code, identify which write and read paths you already use. That inventory determines how much of your application is currently outside validator coverage. The matrix below reflects the actual source behavior.      

| Existing path                                                                                   | Validation runs automatically? | Migration meaning                  |
| ----------------------------------------------------------------------------------------------- | ------------------------------ | ---------------------------------- |
| `Validator.validate(doc, schema)`                                                               | Yes                            | Already explicit and safe          |
| `model.validate()`                                                                              | Yes                            | Good pre-save checkpoint           |
| `model.save()`                                                                                  | Yes                            | Full validated write path          |
| `Model.create(...)`                                                                             | Yes                            | Full validated create path         |
| `Model.insertOne/updateOne/...` static                                                          | No                             | Raw pass-through                   |
| `Model.native()`                                                                                | No                             | Raw collection escape hatch        |
| `Model.query().insert()/update()/delete()`                                                      | No                             | Raw builder write path             |
| `Mongo.collection(...)` / `new Mongo(...)`                                                      | No                             | Raw collection factory             |
| `Model.findById()/query().get()/query().first()`                                                | No re-validation               | Hydration only                     |
| `Collection.validate(...)` / `Model.validate(options)` static / `Admin.validateCollection(...)` | No ORM validation              | Server/storage validation commands |

A simple migration audit usually starts by searching your codebase for these call sites:

```js picker
.save(
.create(
.updateOne(
.updateMany(
.insertOne(
.insertMany(
.native(
.query().update(
.query().insert(
Mongo.collection(
new Mongo(
```

Search results from that list divide your application into three buckets:

1. already validator-aware
2. raw by design
3. raw by accident

### **3. Rewrite schemas into the forms `Validator` actually enforces**

This is the highest-value migration step. `Validator` is strongest when rules are flat, explicit, and use supported built-in `type` values. The implementation normalizes constructor shorthand and array shorthand, but plain-object rules without a truthy `type`, truthy `required`, or truthy `default` can collapse to `{ type: Object }`, which means intent such as enum-only, min-only, match-only, or falsy-default-only rules can be lost. `Model.defaults` also does not participate in instance validation; `model.validate()` reads `this.constructor.schema` only.  

#### **3.1 Safe rewrite table**

| Existing rule                             | Why it is unsafe                     | Source-safe rewrite                                     |
| ----------------------------------------- | ------------------------------------ | ------------------------------------------------------- |
| `{ status: { enum: ['draft', 'live'] } }` | enum-only object can normalize away  | `{ status: { type: String, enum: ['draft', 'live'] } }` |
| `{ age: { min: 13 } }`                    | min-only object can normalize away   | `{ age: { type: Number, min: 13 } }`                    |
| `{ email: { match: /@/ } }`               | match-only object can normalize away | `{ email: { type: String, match: /@/ } }`               |
| `{ active: { default: false } }`          | falsy default alone is unsafe        | `{ active: { type: Boolean, default: false } }`         |
| `{ retries: { default: 0 } }`             | same truthiness problem              | `{ retries: { type: Number, default: 0 } }`             |
| `{ tags: [String] }`                      | does not enforce array-of-string     | `{ tags: { type: Array } }`                             |
| `{ profile: { email: String } }`          | not recursive nested validation      | validate `profile` separately                           |

#### **3.2 Recommended migration target**

```js picker
class User extends Model {
  static get schema() {
    return {
      name: { type: String, required: true },
      email: { type: String, required: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
      age: { type: Number, min: 13 },
      role: { type: String, enum: ['admin', 'user'], default: 'user' },
      active: { type: Boolean, default: true },
      tags: { type: Array, default: () => [] },
    };
  }
}
```

That shape stays inside the module’s most predictable path: flat rules, supported types, safe defaults, and no nested-schema assumptions. 

> **Warning**
>
> Do not migrate defaults into `Model.defaults` and expect the validator to pick them up. That property exists on `Model`, but instance validation does not read it. 

### **4. Choose a write-path policy before touching business logic**

A migration becomes much easier when every write path falls into one of two clear categories:

1. **full-document, validator-aware writes**
2. **raw or partial writes with optional manual preflight validation**

That separation follows the source. `save()` validates the model document first, then performs insert or update. Raw static helpers and builder writes call collection methods directly.  

#### **4.1 Use `save()` / `create()` for full-document lifecycle writes**

This is the best migration target for create forms, full edit forms, and model-centric workflows.

```js picker
const user = new User({
  name: 'Ada',
  email: 'ada@example.com'
});

await user.save();        // validate -> defaults -> insert/update
// or:
await User.create({
  name: 'Ada',
  email: 'ada@example.com'
});
```

Because `save()` begins with `this.validate()`, schema defaults and rule checks are part of the write lifecycle.  

#### **4.2 Keep raw patch paths raw when that is the real requirement**

If a code path is intentionally a narrow patch, do not force it through full model save semantics unless you actually want that. Instead, validate the patch explicitly and keep the write raw.

```js picker
import { Validator } from '#rawmongo';

const patch = Validator.validate(
  { role: 'admin' },
  { role: { type: String, enum: ['admin', 'user'] } }
);

await User.updateOne(
  { _id: userId },
  { $set: patch }
);
```

This pattern preserves validator semantics where needed, without pretending that static `Model.updateOne(...)` or builder updates are validator-aware on their own.   

#### **4.3 Do not assume query-builder writes become validated because they mention models**

`Model.query()` passes the model class into `QueryBuilder`, but builder writes such as `insert`, `update`, `delete`, `increment`, and `decrement` still call raw collection methods. Model class presence affects hydration on reads, not validator execution on writes.  

### **5. Existing data: old documents do not re-validate just because you added a schema**

This is one of the most important migration facts. Read paths such as `Model.findById(...)`, hydrated lookup helpers, and `QueryBuilder.get()/first()/lazy()` can return model instances, but that is hydration, not validation. Those documents are wrapped in model objects without automatically rerunning `Validator`. That means adding a schema today does **not** backfill defaults or reject old bad documents already in the database.  

#### **5.1 Safe backfill pattern**

```js picker
for await (const user of User.query().lazy()) {
  user.validate();   // applies defaults / throws on invalid documents
  await user.save(); // persists normalized document
}
```

This works because `QueryBuilder.lazy()` yields model instances when a model class is present, and instance `validate()` replaces `this._doc` with the validator’s result before `save()` writes it.   

#### **5.2 When not to use full resave backfills**

If the goal is only to enforce a small patch on a subset of fields, use explicit `Validator.validate(...)` on that patch and keep the write raw. Full `save()` on existing models builds a `$set` from every key except `_id`, which is the right behavior for normalization backfills but not always for tiny operational patches. 

### **6. Transactional migrations: validation stays the same, write semantics change later**

If your existing code already uses sessions or transactions, validator migration is straightforward. `Validator` itself is session-agnostic. The source shows that sessions matter only when the later write command is executed. `save(options)` forwards `options` into `insertOne`/`updateOne`, `MongoClient.executeCommand(...)` injects `lsid` and transaction fields when `options.session` exists, and `ClientSession.withTransaction(...)` manages begin/commit/abort.    

```js picker
const session = client.startSession();

await session.withTransaction(async (s) => {
  const user = new User({ name: 'Ada', email: 'ada@example.com' });
  await user.save({ session: s });
});
```

So the migration rule is simple: keep validation on the model path, pass the session into the write, and let the driver layer handle transaction metadata.   

### **7. Bootstrap and container migration**

A validator migration is easier when bootstrap is consistent.

#### **7.1 Plain driver bootstrap**

`MongoClient.connect()` auto-wires `Model` and `Mongo`, then sets the default model/database name from the connection URL path or falls back to `'test'`. That means model-backed validation and saves usually do not need a separate `Model.setClient(...)` call when your app already connects through `MongoClient`.  

```js picker
const client = new MongoClient('mongodb://127.0.0.1:27017/app');
await client.connect();

// After connect():
// - Model.setClient(this)
// - Mongo.setClient(this)
// - default db name set for both abstractions
```

#### **7.2 Container/provider bootstrap**

If your application uses the service provider, the important binding is the `Validator` class binding. The provider also binds `mongo.validator` as `new Validator(manager.db())`, but the validator source defines only static methods and no constructor logic. For migration work, prefer the class/static API rather than treating `mongo.validator` as proof of an instance-oriented validator service.  

```js picker
const ValidatorClass = app.resolve('Validator');
const validated = ValidatorClass.validate(doc, schema);
```

### **8. Keep these operational carve-outs intentionally raw**

A mature migration plan also includes the places where you should **not** try to force `Validator` into the workflow.

Tooling paths such as `Schema.create/table/drop` and `Migrator.run()` operate through raw collection and builder APIs. GridFS writes metadata and chunk documents directly through raw collections. Change streams observe persisted database changes, not pre-write validation. Collection/admin `validate` commands are storage/server validation operations, not ORM schema validation. None of these surfaces automatically become validator-aware because a model schema exists elsewhere in the application.      

| Surface                          | Keep raw? | Reason                          |
| -------------------------------- | --------- | ------------------------------- |
| `Schema` / `Migrator`            | Yes       | migration/index tooling         |
| `GridFSBucket`                   | Yes       | storage/chunk metadata layer    |
| `ChangeStream` / `watch()`       | Yes       | observes persisted changes only |
| static `Model.validate(options)` | Yes       | collection validate command     |
| `Collection.validate(...)`       | Yes       | server/storage validation       |
| `Admin.validateCollection(...)`  | Yes       | admin/db validation command     |

### **9. A practical before-and-after migration**

#### **9.1 Before**

```js picker
class User extends Model {
  static get defaults() {
    return { role: 'user' };
  }

  static get schema() {
    return {
      status: { enum: ['active', 'disabled'] },
      age: { min: 13 },
      tags: [String],
    };
  }
}

// Somewhere else:
await User.updateOne({ _id: id }, { $set: payload });
```

Problems in that version:

* `Model.defaults` does not feed the validator path.
* `status` and `age` rules are unsafe because they lack explicit supported `type`.
* `[String]` does not enforce array-of-string.
* static `updateOne(...)` is raw and does not invoke `Validator`.  

#### **9.2 After**

```js picker
class User extends Model {
  static get schema() {
    return {
      status: { type: String, enum: ['active', 'disabled'], default: 'active' },
      age: { type: Number, min: 13 },
      tags: { type: Array, default: () => [] },
      role: { type: String, default: 'user' },
    };
  }
}

// Full-document path:
const user = await User.findById(id);
user.set('status', 'disabled');
await user.save();

// Narrow raw patch path:
const patch = Validator.validate(
  { status: 'disabled' },
  { status: { type: String, enum: ['active', 'disabled'] } }
);

await User.updateOne({ _id: id }, { $set: patch });
```

This version makes the rules explicit, keeps defaults where the validator actually reads them, and separates validated full saves from deliberate raw patches.  

### **10. Final migration checklist**

Use this checklist when you are ready to cut over.

| Question                                                                                                        | Ready state        |
| --------------------------------------------------------------------------------------------------------------- | ------------------ |
| Have all validator-dependent rules been rewritten with explicit supported `type` values?                        | Yes                |
| Are falsy defaults (`false`, `0`, `''`) declared inside explicit typed rules?                                   | Yes                |
| Have full-document writes moved to `save()` / `create()` where appropriate?                                     | Yes                |
| Have raw partial updates been left raw or given explicit preflight validation?                                  | Yes                |
| Have you audited code that assumes hydrated reads re-run validation?                                            | Yes                |
| Do old documents need a backfill pass through `validate()` + `save()`?                                          | Decided explicitly |
| Are `user.validate()` and `User.validate(options)` clearly distinguished in code review and tests?              | Yes                |
| Is bootstrap consistent through `MongoClient.connect()` or the service provider?                                | Yes                |
| Are migrations, GridFS, and storage/admin validate commands intentionally excluded from validator expectations? | Yes                |

### **11. Chapter summary**

A successful `Validator` migration is not “add a schema and hope.” It is a controlled refactor with four deliberate moves:

1. rewrite schema rules into the shapes the source actually enforces
2. move full-document writes onto `save()` / `create()`
3. keep raw paths raw unless you explicitly preflight them with `Validator.validate(...)`
4. decide what to do about old documents that were never validated in the first place

Used that way, RawMongo’s validator becomes predictable, testable, and operationally safe without taking away the raw driver paths that the rest of the package intentionally preserves.  