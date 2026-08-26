---
title:Production Integration Checklist
description: CHAPTER 16 — Production Integration Checklist and Operational Runbooks
section: rawmongo-mongo
docPath: rawmongo/mongo
category:Production Integration Checklist
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

This chapter turns the previous source-level details into production operating guidance. It is written for teams adopting `Mongo` in real applications, test suites, scripts, migrations, and maintenance tooling.

The core rule remains unchanged:

> `Mongo` resolves runtime context and returns downstream objects.
> It does not own the runtime, validate documents, hydrate models, cache collection handles, or close resources.

In practical terms, production-safe usage means choosing the right entrypoint, avoiding unsafe shared-state mutation, and knowing which adjacent module owns the behavior you are debugging.

---

### **2. Production Readiness Checklist**

Use this checklist before introducing `Mongo` into an application path.

#### **2.1 Bootstrap and lifecycle**

| Check                                                | Required standard                                      | Why it matters                                                                              |
| ---------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Client is connected before use                       | `await new MongoClient(url).connect()`                 | `Mongo.get(...)`, `Mongo.collection(...)`, and `Mongo.table(...)` require a resolved client |
| `MongoClient.connect()` is preferred for app startup | Use the client bootstrap path, not only manual setters | It wires both `Model` and `Mongo`                                                           |
| Shutdown is handled by the client                    | `await client.close()`                                 | `Mongo` has no `close()` method                                                             |
| Raw `Mongo` calls are not made before bootstrap      | Avoid module-load-time collection resolution           | constructor path throws if no client resolves                                               |

##### **Recommended startup shape**

```js picker
import { MongoClient, Mongo } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const users = Mongo.get("users");
  await users.findOne({});
} finally {
  await client.close();
}
```

> **✅ Confirmed**
>
> `MongoClient.connect()` calls `Model.setClient(this)`, `Mongo.setClient(this)`, computes the default database name from the URL path or `"test"`, stores it on `Model`, and calls `Mongo.setDbName(defaultDb)`.

---

#### **2.2 Context selection**

| Check                                                             | Required standard                            | Why it matters                          |
| ----------------------------------------------------------------- | -------------------------------------------- | --------------------------------------- |
| Tenant-specific access uses per-call overrides                    | `Mongo.collection(name, { client, dbName })` | Avoids mutating shared class state      |
| Request-scoped code does not call `Mongo.setDbName(...)`          | Use explicit context instead                 | setters mutate class-wide defaults      |
| `Mongo.get(name)` is used only when shared defaults are correct   | No per-call override exists on `get()`       | prevents accidental wrong-db access     |
| `Mongo.table(name)` is used only when shared defaults are correct | Or use `Mongo.collection(...).table()`       | `Mongo.table()` has no options argument |

##### **Safe tenant-scoped pattern**

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: tenantDbName
});

const doc = await users.findOne({ email });
```

##### **Safe tenant-scoped builder pattern**

```js picker
const rows = await Mongo
  .collection("users", { client, dbName: tenantDbName })
  .table()
  .where("active", true)
  .get();
```

> **Warning**
>
> `Mongo.setClient()` and `Mongo.setDbName()` are configuration setters for shared class state. They are not request-scoped routing tools.

---

#### **2.3 Result-shape expectations**

| Check                                            | Required standard                             | Why it matters                        |
| ------------------------------------------------ | --------------------------------------------- | ------------------------------------- |
| Raw collection reads expect plain documents      | `Mongo.get(...)` returns `Collection`         | no model hydration                    |
| Raw builder reads expect plain documents         | `Mongo.table(...)` returns raw `QueryBuilder` | no `modelClass` is attached           |
| Hydrated reads use `Model.query()`               | `User.query()`                                | builder receives model class          |
| Raw model collection access uses `User.native()` | model-centric raw escape hatch                | preserves model collection resolution |

##### **Correct distinction**

```js picker
const rawUser = await Mongo
  .table("users")
  .where("email", email)
  .first();

const hydratedUser = await User
  .query()
  .where("email", email)
  .first();
```

`rawUser` is a plain document.
`hydratedUser` is a model instance when `User` extends `Model`.

---

#### **2.4 Validation and write safety**

| Check                                            | Required standard                     | Why it matters                             |
| ------------------------------------------------ | ------------------------------------- | ------------------------------------------ |
| Validation-sensitive writes use `Model`          | `User.create(...)` / `user.save()`    | raw `Mongo` writes bypass model validation |
| Raw writes are used intentionally                | `Mongo.get(...).insertOne(...)`       | direct collection behavior                 |
| Insert input mutation is acceptable              | `_id` may be assigned onto input docs | `insertOne()` delegates to `insertMany()`  |
| Builder updates are understood as `$set` updates | `Mongo.table(...).update(data)`       | builder wraps `data` in `$set`             |

##### **Raw write**

```js picker
await Mongo.get("users").insertOne({
  email: "alice@example.com"
});
```

##### **Model-aware write**

```js picker
await User.create({
  email: "alice@example.com"
});
```

> **Warning**
>
> Do not use raw `Mongo` writes for application paths that require schema validation, default application, or model lifecycle behavior.

---

#### **2.5 Performance**

| Check                                        | Required standard                           | Why it matters                             |
| -------------------------------------------- | ------------------------------------------- | ------------------------------------------ |
| Hot loops hoist collection handles           | `const users = Mongo.get("users")` once     | `Mongo` does not cache collection handles  |
| Large reads avoid eager arrays               | use cursor iteration or `chunk()`           | `get()` and `toArray()` materialize arrays |
| Single raw reads prefer `findOne()`          | `Mongo.get(...).findOne(...)`               | leaner than builder `first()`              |
| Bulk inserts use `insertMany()`              | not sequential `bulkWrite()` when avoidable | current `bulkWrite()` loops operations     |
| Aggregation streaming uses raw `aggregate()` | not only builder `.join(...).get()`         | builder `get()` materializes arrays        |

##### **Hot-loop pattern**

```js picker
const users = Mongo.get("users");

for (const id of ids) {
  await users.findOne({ _id: id });
}
```

##### **Large-scan pattern**

```js picker
const cursor = Mongo.get("events")
  .find({ processed: false })
  .batchSize(500);

for await (const event of cursor) {
  // process event
}
```

---

#### **2.6 Transactions and sessions**

| Check                                                                 | Required standard                                  | Why it matters                                                  |
| --------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------- |
| Sessions are created from `MongoClient`                               | `client.startSession()`                            | `Mongo` has no session API                                      |
| Transaction-sensitive raw commands use `Db.command(..., { session })` | proven execute-options path                        | session injection happens in `executeCommand(...)`              |
| Collection convenience writes are not assumed transaction-aware       | verify option propagation before relying on it     | several methods do not pass original options as execute options |
| Builder has no public session setter                                  | do not assume `Mongo.table(...)` is session-scoped | no `.session(...)` method is defined                            |

##### **Transaction-aware command pattern**

```js picker
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await Mongo.db("app").command({
      insert: "audit_logs",
      documents: [
        { action: "login", at: new Date() }
      ]
    }, { session });
  });
} finally {
  session.endSession();
}
```

> **Warning**
>
> For strict transaction behavior in the current codebase, prefer `Db.command(..., { session })` over assuming every collection convenience method forwards session options correctly.

---

### **3. Operational Runbooks**

#### **3.1 Runbook: `Mongo: Client not connected. Call Mongo.setClient(client) first.`**

##### **Symptom**

A call such as this fails:

```js picker
Mongo.get("users");
Mongo.collection("users");
Mongo.table("users");
```

with:

```txt
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

##### **Likely cause**

No client resolved through:

```txt
options.client
→ Mongo._client
→ Model._client
```

##### **Confirm**

Check whether the call runs before:

```js picker
await new MongoClient(url).connect();
```

or before explicit manual wiring:

```js picker
Mongo.setClient(client);
```

##### **Fix**

Prefer full bootstrap:

```js picker
const client = await new MongoClient(url).connect();
```

or use an explicit per-call client:

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "app"
});
```

---

#### **3.2 Runbook: `Mongo: Client not connected.` from `Mongo.db(...)`**

##### **Symptom**

This fails:

```js picker
Mongo.db("admin");
```

with:

```txt
Mongo: Client not connected.
```

##### **Likely cause**

`Mongo.db(name)` resolves only:

```txt
Mongo._client
→ Model._client
```

and neither value exists.

##### **Fix**

Connect first:

```js picker
const client = await new MongoClient(url).connect();
const adminDb = Mongo.db("admin");
```

or set the client explicitly:

```js picker
Mongo.setClient(client);
const adminDb = Mongo.db("admin");
```

---

#### **3.3 Runbook: Query is hitting the wrong database**

##### **Symptom**

A collection operation succeeds, but the document appears in the wrong database.

##### **Likely cause**

The call used shared state:

```js picker
Mongo.get("users");
Mongo.table("users");
```

and the current `Mongo._dbName` / `Model._dbName` was not what the caller expected.

##### **Confirm**

Inspect the returned collection:

```js picker
const users = Mongo.get("users");

console.log(users.dbName);
console.log(users.collectionName);
```

##### **Fix**

Use explicit per-call database selection:

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "expected_database"
});
```

or use an explicit `Db`:

```js picker
const users = Mongo.db("expected_database").collection("users");
```

> **Tip**
>
> In multi-database code, prefer explicit context over shared defaults.

---

#### **3.4 Runbook: `Mongo.table(...)` returns plain objects instead of model instances**

##### **Symptom**

This returns plain documents:

```js picker
const users = await Mongo.table("users").get();
```

##### **Likely cause**

This is expected. `Mongo.table(name)` creates a raw `QueryBuilder` from a collection only. No model class is attached.

##### **Fix**

Use the model-aware path:

```js picker
const users = await User.query().get();
```

or keep the raw path and treat results as plain documents.

---

#### **3.5 Runbook: `.cache(60)` does not cache raw builder queries**

##### **Symptom**

This still queries the database:

```js picker
await Mongo.table("users").cache(60).get();
```

##### **Likely cause**

The raw builder path has `cacheEngine = null`. The builder cache branch only runs when `_cacheTTL > 0` and `cacheEngine` exists.

##### **Fix**

Use a model-backed builder when cache integration is required:

```js picker
await User.query().cache(60).get();
```

or call the raw collection path directly and manage caching outside `Mongo`.

---

#### **3.6 Runbook: Large reads use too much memory**

##### **Symptom**

A call like this becomes memory-heavy:

```js picker
await Mongo.table("events").where("processed", false).get();
```

or:

```js picker
await Mongo.get("events").find({ processed: false }).toArray();
```

##### **Likely cause**

The code materializes all matching results into an array.

##### **Fix**

Use cursor iteration:

```js picker
const cursor = Mongo.get("events").find({ processed: false });

for await (const event of cursor) {
  // process one event
}
```

or batch processing:

```js picker
await Mongo
  .table("events")
  .where("processed", false)
  .chunk(500, async (batch) => {
    // process batch
  });
```

---

#### **3.7 Runbook: `join(...).paginate(...)` does not behave like `join(...).get()`**

##### **Symptom**

This uses aggregation-style lookup behavior:

```js picker
await Mongo
  .table("orders")
  .join("users", "user_id", "=", "_id")
  .get();
```

but this does not preserve the same aggregation behavior:

```js picker
await Mongo
  .table("orders")
  .join("users", "user_id", "=", "_id")
  .paginate(20, 1);
```

##### **Likely cause**

`join()` sets aggregation mode, but not every retrieval helper honors that mode. `get()` builds an aggregation pipeline; `paginate()` uses `countDocuments()` and `find()`.

##### **Fix**

Use `get()` for small aggregation results, or use raw `Collection.aggregate()` for explicit aggregate pagination/streaming control.

---

#### **3.8 Runbook: `bulkWrite()` is slower than expected**

##### **Symptom**

A large `bulkWrite()` takes longer than a native bulk operation would be expected to take.

##### **Likely cause**

Current `Collection.bulkWrite()` is a sequential convenience loop over individual operations, not a single server-side bulk command.

##### **Fix**

Prefer narrower collection methods when possible:

```js picker
await Mongo.get("logs").insertMany(batch, { ordered: false });
```

or:

```js picker
await Mongo.get("users").updateMany(
  { active: false },
  { $set: { reviewed: true } }
);
```

Use `bulkWrite()` when mixed-operation convenience matters more than maximum throughput.

---

#### **3.9 Runbook: Tests leak database/client state between cases**

##### **Symptom**

A test passes or fails depending on execution order.

##### **Likely cause**

A previous test called:

```js picker
Mongo.setClient(client);
Mongo.setDbName("some_db");
```

and did not clear those class-wide defaults.

##### **Fix**

Prefer per-call overrides in unit tests:

```js picker
const users = Mongo.collection("users", {
  client: fakeClient,
  dbName: "test_db"
});
```

When setters are used, reset them after the test:

```js picker
Mongo.setClient(null);
Mongo.setDbName(null);
```

> **Warning**
>
> Also account for `Model._client` and `Model._dbName`, because `Mongo` can fall back to `Model` state.

---

### **4. Release and Code Review Gates**

Use these gates before merging code that introduces or modifies `Mongo` usage.

#### **4.1 Entry-point gate**

| Question                                   | Acceptable answer                                                |
| ------------------------------------------ | ---------------------------------------------------------------- |
| Does the code need a raw collection?       | `Mongo.get(...)` or `Mongo.collection(...)`                      |
| Does it need explicit db context?          | `Mongo.collection(name, { client, dbName })` or `Mongo.db(name)` |
| Does it need fluent raw querying?          | `Mongo.table(...)`                                               |
| Does it need model behavior?               | `Model`, not `Mongo`                                             |
| Does it need connection/session ownership? | `MongoClient`, not `Mongo`                                       |

#### **4.2 Shared-state gate**

| Question                     | Safe pattern                                                       |
| ---------------------------- | ------------------------------------------------------------------ |
| Is this code app bootstrap?  | shared setters are acceptable through `MongoClient.connect()`      |
| Is this code request-scoped? | use per-call overrides                                             |
| Is this code tenant-scoped?  | use per-call overrides                                             |
| Is this code a test?         | prefer fake clients through options and reset shared state if used |

#### **4.3 Data-safety gate**

| Question                            | Safe pattern                                        |
| ----------------------------------- | --------------------------------------------------- |
| Does the write require validation?  | use `Model.create()` / `save()`                     |
| Is input mutation acceptable?       | raw `insertOne()` / `insertMany()` may assign `_id` |
| Are update operators intentional?   | raw collection updates accept raw update documents  |
| Is builder `update(data)` intended? | it wraps `data` in `$set`                           |

#### **4.4 Performance gate**

| Question                        | Safe pattern                          |
| ------------------------------- | ------------------------------------- |
| Is this in a loop?              | hoist the collection                  |
| Can result size be large?       | use cursor iteration or `chunk()`     |
| Is this a single-document read? | prefer raw `findOne()`                |
| Is this a large insert batch?   | prefer `insertMany()`                 |
| Is this aggregation large?      | prefer raw `aggregate()` cursor usage |

---

### **5. Production Usage Profiles**

#### **5.1 Application runtime profile**

Use this profile for ordinary server code.

```js picker
const client = await new MongoClient(url).connect();

const users = Mongo.get("users");
const user = await users.findOne({ email });
```

**Best for**

* simple raw collection access
* one configured database
* shared app-wide runtime

**Avoid**

* tenant-specific mutation through `Mongo.setDbName(...)`
* validation-sensitive raw writes

---

#### **5.2 Multi-tenant profile**

Use this profile when the database varies per tenant or request.

```js picker
function usersForTenant(client, tenantDbName) {
  return Mongo.collection("users", {
    client,
    dbName: tenantDbName
  });
}

const users = usersForTenant(client, tenantDbName);
const doc = await users.findOne({ email });
```

**Best for**

* tenant isolation
* explicit db routing
* tests and scripts that must not rely on global state

**Avoid**

```js picker
Mongo.setDbName(tenantDbName);
```

inside tenant-scoped code.

---

#### **5.3 Admin script profile**

Use this profile when the task is database-scoped or operational.

```js picker
const client = await new MongoClient(url).connect();

try {
  const db = Mongo.db("app");

  await db.command({ ping: 1 });

  const admin = db.admin();
  const status = await admin.serverStatus();

  console.log(status);
} finally {
  await client.close();
}
```

**Best for**

* db commands
* server/admin helper calls
* explicit operational scripts

**Avoid**

* relying on implicit shared default db names for destructive admin actions

---

#### **5.4 Migration/tooling profile**

Use this profile when the collection name is known and model behavior is unnecessary.

```js picker
const ran = await Mongo
  .table("migrations")
  .pluck("migration");

await Mongo
  .table("migrations")
  .insert({
    migration: "example_migration.js",
    batch: 1,
    ran_at: new Date()
  });
```

**Best for**

* migration bookkeeping
* deploy-time metadata
* raw collection tooling

**Avoid**

* assuming `Mongo.table(...)` has model validation or cache integration

---

#### **5.5 Model-heavy application profile**

Use `Mongo` sparingly and prefer model entrypoints.

```js picker
const user = await User.query()
  .where("email", email)
  .first();

const users = User.native();
await users.createIndex({ email: 1 }, { unique: true });
```

**Best for**

* domain model logic
* validation/defaults
* hydrated model instances
* model collection caching

**Use `Mongo` only when**

* there is no model class
* collection-name raw access is genuinely clearer
* operational tooling is outside the domain model

---

### **6. Security and Safety Review**

#### **6.1 Credential handling**

`Mongo` does not parse connection URLs and does not log credentials. Connection parsing belongs to `MongoClient.connect()`. Any logging of URLs, options, clients, or commands must be handled by application-level logging policy.

##### **Safe rule**

Do not log raw connection strings.

---

#### **6.2 Operator injection**

Raw `Mongo` access accepts raw filters and update documents.

```js picker
await Mongo.get("users").findOne(userProvidedFilter);
await Mongo.get("users").updateOne(filter, userProvidedUpdate);
```

This is powerful but means application code must validate or constrain user-provided objects before passing them into raw collection methods.

##### **Safer pattern**

Build filters from known fields:

```js picker
await Mongo.get("users").findOne({
  email: String(input.email)
});
```

instead of accepting arbitrary filter objects from untrusted input.

---

#### **6.3 Raw command risk**

`Mongo.db(name).command(...)` is intentionally powerful.

```js picker
await Mongo.db("admin").command(command);
```

Only use it with trusted command shapes. Keep admin scripts explicit about target database names and avoid passing untrusted command objects.

---

#### **6.4 Shared-state risk**

The shared state is small but important:

```js picker
Mongo._client
Mongo._dbName
```

The public setters mutate those shared values:

```js picker
Mongo.setClient(client);
Mongo.setDbName(name);
```

In production review, treat setter usage as a bootstrap-level operation unless there is a strong reason otherwise.

---

### **7. Final Adoption Matrix**

| Scenario                  | Recommended entrypoint                                        | Notes                          |
| ------------------------- | ------------------------------------------------------------- | ------------------------------ |
| Standard app raw read     | `Mongo.get("users")`                                          | after `MongoClient.connect()`  |
| Standard app raw write    | `Mongo.get("users")`                                          | raw write, no model validation |
| Explicit tenant db        | `Mongo.collection("users", { client, dbName })`               | safest scoped route            |
| Fluent raw report         | `Mongo.table("orders")`                                       | returns plain docs             |
| Validation-required write | `User.create(...)`                                            | use model layer                |
| Hydrated read             | `User.query()`                                                | use model-aware builder        |
| Collection index work     | `Mongo.get("users").createIndex(...)`                         | raw collection                 |
| DB command                | `Mongo.db("app").command(...)`                                | explicit database              |
| Admin helper              | `Mongo.db("app").admin()`                                     | downstream `Admin`             |
| Session-owned work        | `MongoClient.startSession()` + `Db.command(..., { session })` | `Mongo` does not own sessions  |
| Runtime shutdown          | `client.close()`                                              | never `Mongo.close()`          |

---

### **8. Chapter Summary**

A production-safe `Mongo` integration is mostly about discipline:

* bootstrap with `MongoClient.connect()`
* use shared shortcuts only when shared defaults are correct
* use `Mongo.collection(name, { client, dbName })` for scoped context
* use `Model` when validation, defaults, hydration, or model cache behavior matters
* hoist collection handles in hot paths
* avoid array materialization for large reads
* do not assume raw builder caching or model hydration
* use explicit `Db.command(..., { session })` for transaction-sensitive raw command flows
* treat shared setters as bootstrap tools, not request-routing tools

`Mongo` is production-friendly because it is small and predictable. The safe operating model is to let it do exactly what the source proves: resolve context, return the correct downstream object, and get out of the way.


