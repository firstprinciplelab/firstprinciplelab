---
title: Error Handling
description: CHAPTER 19 — Error Handling, Failure Modes, and Recovery Playbooks
section: rawmongo-model
docPath: rawmongo/model
category: Error Handling
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---


*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents how failures surface through `model.js`: what the module throws directly, what it forwards from adjacent layers, which methods silently no-op, which return raw result objects instead of throwing, and how application code should recover safely.

`Model` does not implement a centralized error system. It relies on ordinary JavaScript exceptions, returned result objects from `Collection`, and lower-layer cursor/change-stream behavior. That means reliable production handling depends on knowing which path you are on: instance persistence, builder execution, relation lookup, raw static proxy, change stream, or collection management command.

---

### **1. Error-Handling Mental Model**

`Model` has three broad failure surfaces:

```text picker
Model-level guards
  ├─ missing client
  ├─ invalid model registration
  └─ no-op guards for missing ids

Validator errors
  └─ instance validate() during save()

Delegated lower-layer failures
  ├─ Collection command errors
  ├─ QueryBuilder execution errors
  ├─ Cursor / stream errors
  ├─ MongoClient / pool / protocol errors
  └─ server-side command failures
```

The important difference is that some failures are thrown immediately by `model.js`, while others come from lower modules after a command is attempted.

| Failure category               | Where it originates                              | How it surfaces                                                   |
| ------------------------------ | ------------------------------------------------ | ----------------------------------------------------------------- |
| no configured client           | `Model._resolveClient()`                         | throws `Error`                                                    |
| invalid registration arguments | `register()` / `registerAs()`                    | throws `Error`                                                    |
| schema validation failure      | `Validator.validate()` via instance `validate()` | throws `Error`                                                    |
| missing `_id` on `delete()`    | `Model.delete()`                                 | silent return                                                     |
| missing morph id/type          | `morphTo()`                                      | returns `null`                                                    |
| raw write command failure      | `Collection` / lower command execution           | throws from delegated call                                        |
| atomic helper command failure  | `Collection` / lower command execution           | throws from delegated call or returns raw metadata depending path |
| change stream failure          | `ChangeStream` event loop or iterator            | emits `"error"` in event mode or throws through iteration         |
| debug halt                     | `QueryBuilder.dd()`                              | exits process                                                     |

> **Warning**
> Do not assume every unsuccessful operation throws. Several model methods return `null`, return early, or return raw result objects that must be inspected.

---

### **2. Errors Thrown Directly by `model.js`**

Only a small number of errors are created directly inside `model.js`.

| Trigger                                                                   | Exact message                                                |
| ------------------------------------------------------------------------- | ------------------------------------------------------------ |
| collection access before client setup                                     | `Database client not set. Call Model.setClient(client).`     |
| `Model.register(modelClass)` with a truthy model class but no usable name | `Model.register(modelClass): modelClass.name is required`    |
| `Model.registerAs(name, modelClass)` with missing `name`                  | `Model.registerAs(name, modelClass): name is required`       |
| `Model.registerAs(name, modelClass)` with missing model class             | `Model.registerAs(name, modelClass): modelClass is required` |

#### **2.1 Missing client**

This happens when a model tries to resolve its collection before a client is configured.

```js picker
class User extends Model {}

await User.first();
// Error: Database client not set. Call Model.setClient(client).
```

##### **Recovery**

Connect the client before using model collection APIs:

```js picker
await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const user = await User.first();
```

Or wire manually when integrating with custom boot code:

```js picker
Model.setClient(client);
```

#### **2.2 Invalid polymorphic registration**

```js picker
Model.registerAs("", User);
// Error: Model.registerAs(name, modelClass): name is required
```

##### **Recovery**

Register concrete model classes during boot:

```js picker
Model.register(User);
Model.register(Post);
Model.registerAs("Article", Post);
```

> **Note**
> `Model.register(null)` returns the input without throwing. The error case applies when a model class is provided but does not have the required name.

---

### **3. Validation Failures**

Instance `save()` calls `validate()` before deciding whether to insert or update. If `schema` is defined, `validate()` delegates to `Validator.validate(this._doc, schema)`.

#### **3.1 Typical validation error messages**

Representative messages from the validator include:

```text picker
Validation Error: Field 'email' is required.
Validation Error: 'age' must be a Number.
Validation Error: Field 'role' must be one of [admin, user].
Validation Error: 'email' format is invalid.
```

#### **3.2 Validation failure flow**

```text picker
user.save()
  ├─ user.validate()
  │    └─ Validator.validate(...)
  │         └─ throws on invalid data
  └─ insert/update is not reached
```

#### **3.3 Example**

```js picker
class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
      role: { type: String, enum: ["user", "admin"] },
    };
  }
}

try {
  await User.create({ role: "owner" });
} catch (err) {
  console.error(err.message);
}
```

#### **3.4 Recovery strategy**

Treat validation errors as application/input errors.

```js picker
try {
  const user = await User.create(input);
  return user.toJSON();
} catch (err) {
  if (String(err.message).startsWith("Validation Error:")) {
    return {
      ok: false,
      error: err.message,
    };
  }

  throw err;
}
```

> **Warning**
> Raw static writes such as `insertOne()`, `updateOne()`, `updateMany()`, and `native()` do not call instance validation. Validation error handling only applies automatically to instance `save()` and helpers that call it, such as `create()`.

---

### **4. Non-Throwing Failure or Absence Paths**

Some methods intentionally return no value or `null` instead of throwing.

#### **4.1 `delete()` with missing or falsy `_id`**

```js picker
const user = new User({ email: "ada@example.com" });

await user.delete(); // no-op
```

Behavior:

* reads `this._doc?._id`
* if falsy, returns immediately
* does not throw
* does not call the database

##### **Risk**

A caller may believe a delete happened when no command was sent.

##### **Safer wrapper**

```js picker
async function deletePersisted(model) {
  if (!model._doc?._id) {
    throw new Error("Cannot delete a model without _id.");
  }

  await model.delete();
}
```

#### **4.2 `morphTo()` with missing id or type**

```js picker
const parent = await comment.morphTo("commentable");
```

If either of these is missing or falsy:

```js picker
commentable_id
commentable_type
```

then `morphTo()` returns `null`.

##### **Recovery**

Handle absence explicitly:

```js picker
const parent = await comment.morphTo("commentable");

if (!parent) {
  return null;
}
```

#### **4.3 `belongsTo()` with missing foreign key**

`belongsTo()` does not return `null` when the local foreign key is missing. It returns a builder constrained to `_id = null`.

```js picker
const author = await post.belongsTo(User, "author_id").first();
```

If `post._doc.author_id` is falsy, the resulting query is effectively looking for `_id: null`.

##### **Practical handling**

```js picker
if (!post.get("author_id")) {
  return null;
}

return post.belongsTo(User, "author_id").first();
```

#### **4.4 Hydrated lookups returning `null`**

These are normal absence results, not errors:

```js picker
await User.findById(id);          // User | null
await User.findBy("email", val);  // User | null
await User.query().first();       // User | null
await comment.morphTo("target");  // Model | null
```

Always handle the `null` case.

---

### **5. Raw Write Result Handling**

Raw write helpers usually return result objects. They do not convert every unsuccessful write into an exception.

#### **5.1 Static raw write examples**

```js picker
const result = await User.updateOne(
  { email: "missing@example.com" },
  { $set: { role: "admin" } }
);
```

A command can succeed while matching zero documents.

Typical normalized update result shape:

```js picker
{
  acknowledged: true,
  modifiedCount,
  upsertedId,
  upsertedCount,
  matchedCount
}
```

#### **5.2 Check matched and modified counts**

```js picker
const result = await User.updateOne(
  { _id: id },
  { $set: { role: "admin" } }
);

if (result.matchedCount === 0) {
  throw new Error("User not found.");
}

if (result.modifiedCount === 0) {
  // The document may already have had the requested value.
}
```

#### **5.3 Delete result handling**

Typical normalized delete result shape:

```js picker
{
  acknowledged: true,
  deletedCount
}
```

Example:

```js picker
const result = await User.deleteOne({ _id: id });

if (result.deletedCount === 0) {
  throw new Error("User not found or already deleted.");
}
```

#### **5.4 Instance `save()` does not inspect update counts**

When `save()` updates an existing model, it calls `updateOne(...)` but ignores the returned result object.

That means:

```js picker
await user.save();
```

does not tell you whether the underlying document was matched or modified.

##### **Safer pattern when match confirmation matters**

```js picker
const result = await User.updateOne(
  { _id: user._id },
  { $set: user.toObject() }
);

if (result.matchedCount === 0) {
  throw new Error("User no longer exists.");
}
```

> **Warning**
> Do not use `save()` when you must prove that the stored document existed and was modified. Use a raw update helper and inspect the result.

---

### **6. Insert Failure and Local Mutation**

The collection insert path can assign `_id` to input documents before command success is fully known.

#### **6.1 Why this matters**

This can happen:

```js picker
const user = new User({ email: "duplicate@example.com" });

try {
  await user.save();
} catch (err) {
  console.error(err.message);
}

console.log(user._doc._id); // may now be populated
console.log(user._id);      // may not be synchronized unless insert result completed
```

#### **6.2 Risk**

After a failed insert, local state may look partly persisted because `_doc._id` exists.

A later `save()` may take the update branch because `doc._id` is now truthy.

#### **6.3 Recovery pattern**

Discard failed insert instances when persistence fails.

```js picker
try {
  return await User.create(attrs);
} catch (err) {
  // Do not reuse the failed instance for retry unless you deliberately reset id state.
  throw err;
}
```

For controlled retries, rebuild the model from clean input:

```js picker
async function createUserWithRetry(attrs) {
  try {
    return await User.create(attrs);
  } catch (err) {
    const fresh = { ...attrs };
    delete fresh._id;
    return User.create(fresh);
  }
}
```

> **Warning**
> Retrying blindly after write failures can create duplicate or inconsistent writes depending on the failure point. Only retry when the operation is idempotent or your application has a unique key strategy.

---

### **7. Atomic Helper Failure and Metadata Handling**

Atomic helpers have two families:

| Method family                                                 | Return behavior                                                    |
| ------------------------------------------------------------- | ------------------------------------------------------------------ |
| raw `findOneAndUpdate()`, `findOneAndDelete()`                | raw document/value by default, or metadata envelope when requested |
| hydrated `findOneAndUpdateModel()`, `findOneAndDeleteModel()` | wraps returned document-like value into a model                    |

#### **7.1 Use raw helpers for metadata**

```js picker
const result = await User.findOneAndUpdate(
  { email: "ada@example.com" },
  { $set: { role: "admin" } },
  {
    returnDocument: "after",
    includeResultMetadata: true,
  }
);
```

Then inspect the metadata according to the lower-layer result shape.

#### **7.2 Avoid hydrated helpers for metadata**

```js picker
const user = await User.findOneAndUpdateModel(
  filter,
  update,
  { includeResultMetadata: true }
);
```

This can wrap the metadata envelope as if it were a document.

##### **Safe rule**

| Need                             | Use             |
| -------------------------------- | --------------- |
| updated/deleted model only       | hydrated helper |
| exact command metadata           | raw helper      |
| result counts / command envelope | raw helper      |

---

### **8. QueryBuilder Execution Failures**

`Model.query()` returns a `QueryBuilder`, so builder errors are part of model usage.

#### **8.1 `firstOrFail()`**

`firstOrFail()` throws when no document is found.

```js picker
try {
  const user = await User.where("email", email).firstOrFail();
} catch (err) {
  // handle missing model
}
```

Use this only when absence should be exceptional.

#### **8.2 Broken builder-level `explain()`**

The current builder-level `explain()` path references a missing builder method. Treat it as unsupported in the current implementation.

Avoid:

```js picker
await User.where("role", "admin").explain();
```

Use lower-level explain paths that are actually wired, such as the model/collection count explain path documented earlier.

#### **8.3 `dd()` exits the process**

`dd()` is not an exception. It calls `dump()` and then terminates the process.

```js picker
User.where("role", "admin").dd();
```

##### **Rule**

Never call `dd()` in server runtime code, tests that must continue, or library code.

Use `dump()` or controlled logging instead.

---

### **9. Aggregation-Mode Failure by Wrong Executor**

Aggregation-backed builders can silently execute the wrong logical operation if you choose an executor that ignores the pipeline.

Aggregation-backed paths include:

* `join()`
* `leftJoin()`
* `inRandomOrder()`
* `hasManyThrough()`

#### **9.1 Safe executors**

```js picker
await builder.get();
await builder.first();
```

These preserve aggregation mode.

#### **9.2 Unsafe executors for aggregation semantics**

```js picker
await builder.paginate();
await builder.chunk(100, callback);
for await (const row of builder.lazy()) {}
await builder.update(update);
await builder.delete();
```

These use find/count/write paths based on `_filter`, not the aggregation pipeline.

#### **9.3 Recovery pattern**

When a query uses aggregation mode, keep execution simple:

```js picker
const rows = await user
  .hasManyThrough(Session, Membership)
  .get();
```

Do not refactor that into pagination or chunking unless the underlying builder implementation changes to support aggregation-aware pagination/chunking.

---

### **10. Change Stream Errors**

`Model.watch()` returns a raw `ChangeStream`.

#### **10.1 Event mode**

```js picker
const stream = User.watch();

stream.on("change", (change) => {
  console.log(change);
});

stream.on("error", (err) => {
  console.error("Change stream error:", err);
});

stream.on("close", () => {
  console.log("Change stream closed.");
});
```

In event mode, the stream emits `"error"` when the internal loop catches an error while open.

#### **10.2 Async iterator mode**

```js picker
const stream = User.watch();

try {
  for await (const change of stream) {
    console.log(change);
  }
} catch (err) {
  console.error("Change stream iteration failed:", err);
} finally {
  await stream.close();
}
```

In iterator mode, handle errors with `try/catch/finally`.

#### **10.3 Recovery strategy**

A safe recovery loop should:

1. close the failed stream if needed
2. create a fresh stream
3. avoid reusing stale builders or cursors after reconnects
4. preserve resume tokens only if your application has verified the current `ChangeStream` resume behavior is sufficient

> **Warning**
> In the current implementation, `startAfter` is folded into the same internal resume-token path as `resumeAfter`. Verify resume behavior before relying on precise change-stream recovery semantics.

---

### **11. Client, Pool, and Command Failures**

`Model` delegates command execution to lower layers. Failures such as connection closure, server command errors, authentication failures, or protocol errors surface from those lower layers.

#### **11.1 What `Model` does not do**

`Model` does not:

* reconnect automatically
* retry failed writes
* reset static state after client close
* close cursors or change streams
* inspect server error codes
* normalize every command error into a RawMongo-specific error class

#### **11.2 Recovery pattern after reconnect**

If the client has been replaced:

```js picker
Model.setClient(newClient);
```

Then rebuild:

* query builders
* raw cursors
* change streams
* any long-lived collection handles captured outside model methods

Do not reuse:

```js picker
const oldBuilder = User.where("active", true);
```

after a client swap.

Create a fresh one:

```js picker
const freshBuilder = User.where("active", true);
```

---

### **12. Destructive Command Failure Handling**

Static helpers such as these are destructive or operational:

```js picker
await User.drop();
await User.renameCollection("archived_users", true);
await User.dropIndex("email_unique");
await User.dropIndexes();
```

#### **12.1 Safe pattern**

Wrap them in explicit operational code:

```js picker
async function dropUserCollectionForTestOnly() {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("Refusing to drop users outside test environment.");
  }

  return User.drop();
}
```

#### **12.2 Verify command results when available**

Because these helpers often return raw command replies, inspect them according to the command you executed.

```js picker
const result = await User.dropIndex("email_unique");
console.log(result);
```

> **Warning**
> Do not expose destructive static helpers to request input or user-controlled parameters.

---

### **13. Safe Error Wrapping Patterns**

`Model` does not define custom error classes, so applications often wrap errors at their service boundary.

#### **13.1 Create flow wrapper**

```js picker
async function createUser(attrs) {
  try {
    return await User.create(attrs);
  } catch (err) {
    if (String(err.message).startsWith("Validation Error:")) {
      return {
        ok: false,
        type: "validation",
        message: err.message,
      };
    }

    throw err;
  }
}
```

#### **13.2 Update with existence check**

```js picker
async function updateUserRole(id, role) {
  const result = await User.updateOne(
    { _id: id },
    { $set: { role } }
  );

  if (result.matchedCount === 0) {
    return {
      ok: false,
      type: "not_found",
    };
  }

  return {
    ok: true,
    modified: result.modifiedCount,
  };
}
```

#### **13.3 Delete with explicit no-op detection**

```js picker
async function deleteUserById(id) {
  const result = await User.deleteOne({ _id: id });

  if (result.deletedCount === 0) {
    return {
      ok: false,
      type: "not_found",
    };
  }

  return { ok: true };
}
```

#### **13.4 Safe relation absence**

```js picker
async function getAuthor(post) {
  const authorId = post.get("author_id");

  if (!authorId) {
    return null;
  }

  return post.belongsTo(User, "author_id").first();
}
```

---

### **14. Troubleshooting Matrix**

| Symptom                                                  | Likely cause                                         | How to confirm                              | Fix                                                              |
| -------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------- |
| `Database client not set. Call Model.setClient(client).` | model used before client wiring                      | inspect boot order                          | call `MongoClient.connect()` before using models                 |
| validation error before insert/update                    | `schema` rejected input                              | inspect `err.message`                       | normalize/whitelist input before `create()` or `save()`          |
| `delete()` did nothing                                   | model has no truthy `_id`                            | inspect `model._doc._id`                    | use `deleteOne({ _id })` or require id before calling `delete()` |
| `save()` did not report missing document                 | update result is ignored                             | compare with raw `updateOne()` result       | use raw update and inspect `matchedCount`                        |
| failed insert left `_doc._id` populated                  | collection insert assigned id before failure         | inspect instance after catch                | discard failed instance or rebuild cleanly                       |
| hydrated atomic helper returned weird model fields       | metadata envelope was hydrated                       | inspect options for `includeResultMetadata` | use raw atomic helper                                            |
| `hasManyThrough().paginate()` returns wrong data         | executor ignored aggregation pipeline                | compare with `.get()`                       | avoid non-pipeline-aware executors                               |
| change stream stopped                                    | stream error or closed cursor                        | listen for `"error"` / `"close"`            | close and recreate stream                                        |
| old query fails after reconnect                          | builder/cursor/stream captured old collection/client | inspect creation timing                     | rebuild after client swap                                        |
| `dd()` killed the process                                | debug helper calls `process.exit(1)`                 | check code path                             | replace with `dump()` or logger                                  |

---

### **15. Failure-Mode Checklist**

Before calling a model method in production code, ask:

| Question                                                                | Why it matters                                      |
| ----------------------------------------------------------------------- | --------------------------------------------------- |
| Can this method throw synchronously before DB I/O?                      | missing client and invalid registration can         |
| Can this method return `null` instead of throwing?                      | hydrated reads and `morphTo()` can                  |
| Can this method silently no-op?                                         | `delete()` with falsy `_id` can                     |
| Does this method return a raw result object?                            | raw writes require count inspection                 |
| Does this method validate input?                                        | only instance `save()` path validates automatically |
| Does this method mutate local state before success is certain?          | insert paths can mutate `_id`                       |
| Does this method depend on a live cursor or stream?                     | caller may need cleanup                             |
| Does this method preserve aggregation mode?                             | only selected builder executors do                  |
| Does this method use a cached builder/collection from before reconnect? | rebuild after client swaps                          |

---

### **16. Final Error-Handling Guidance**

The safest application strategy is:

```text picker
treat validation errors as input errors
treat null results as normal absence
inspect raw write result counts
discard failed insert instances
avoid hydrated atomic helpers when metadata is requested
close streams in finally blocks
rebuild builders/cursors after reconnect
wrap destructive helpers in trusted operational code
```

`Model` intentionally stays small. It does not hide every lower-layer failure behind a custom exception hierarchy, and it does not automatically retry, reconnect, or infer business semantics from raw result objects. That design keeps the module predictable, but it requires application code to handle absence, validation, write results, and stream lifecycle explicitly.


