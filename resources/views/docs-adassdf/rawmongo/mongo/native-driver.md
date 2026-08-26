---
title: Native Driver
description: CHAPTER 19 — Native Driver and Mongosh Migration Guide
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Native Driver
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

This chapter explains how to migrate native MongoDB-driver-style and mongosh-style code into RawMongo’s `Mongo` facade without assuming more compatibility than the source proves.

`Mongo` is intentionally shell-like in shape, but it is not a complete native driver clone. It is a small RawMongo entrypoint that resolves a client and database name, then returns RawMongo’s own downstream objects:

* `Collection`
* `Db`
* raw `QueryBuilder`

That distinction matters during migration. Many familiar patterns map cleanly. Some require a different RawMongo entrypoint. A few should not be migrated directly because the current implementation has different option-forwarding, result-shaping, or lifecycle behavior.

> **Warning**
>
> Treat `Mongo` as a **RawMongo facade with driver-like ergonomics**, not as a guaranteed drop-in replacement for every native driver or mongosh edge case.

---

### **2. Migration Posture**

#### **2.1 What migrates cleanly**

These concepts map naturally into RawMongo:

| Native / mongosh concept | RawMongo path                                          |
| ------------------------ | ------------------------------------------------------ |
| connected client         | `MongoClient.connect()`                                |
| database handle          | `Mongo.db(name)`                                       |
| collection handle        | `Mongo.get(name)` or `Mongo.collection(name, options)` |
| db command               | `Mongo.db(name).command(command)`                      |
| collection CRUD          | returned `Collection` methods                          |
| collection change stream | `Mongo.get(name).watch()`                              |
| db change stream         | `Mongo.db(name).watch()`                               |
| index creation           | `Mongo.get(name).createIndex(...)`                     |
| fluent application query | `Mongo.table(name)`                                    |

#### **2.2 What does not migrate as a direct assumption**

Do not assume these native-driver expectations automatically hold:

| Assumption                                                        | RawMongo reality                                                      |
| ----------------------------------------------------------------- | --------------------------------------------------------------------- |
| every options object is forwarded exactly like the native driver  | not true; `mongo.js` consumes only `client` and `dbName`              |
| `Mongo.collection(name, options)` means native collection options | not true; it is a context-resolution options object                   |
| `Mongo.table(...)` is native driver behavior                      | no; it is RawMongo’s `QueryBuilder`                                   |
| `bulkWrite()` is a single native bulk command                     | no; current `Collection.bulkWrite()` loops sequentially               |
| `estimatedDocumentCount()` is metadata-only                       | no; current implementation delegates to `countDocuments({}, options)` |
| raw writes run schema validation                                  | no; use `Model` for validation/defaults                               |
| `new Mongo(name)` returns a wrapper instance                      | no; it returns a `Collection`                                         |

---

### **3. Migrating Client and Database Setup**

#### **3.1 Native-style setup**

A native driver application often starts with a client and then selects a database and collection.

```js picker
const client = await MongoClient.connect(url);
const db = client.db("app");
const users = db.collection("users");
```

#### **3.2 RawMongo setup**

In RawMongo, use `MongoClient.connect()` first. That wires both `Mongo` and `Model`.

```js picker
import { MongoClient, Mongo } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const users = Mongo.get("users");
```

#### **3.3 Explicit database equivalent**

If the database name should be explicit at the call site, use one of these:

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "app"
});
```

or:

```js picker
const users = Mongo.db("app").collection("users");
```

#### **3.4 Choosing between the two explicit forms**

| Use this                                               | When                                                              |
| ------------------------------------------------------ | ----------------------------------------------------------------- |
| `Mongo.collection("users", { client, dbName: "app" })` | you want one collection with explicit context                     |
| `Mongo.db("app").collection("users")`                  | you want a real `Db` first, then one or more db-scoped operations |

> **Tip**
>
> If you are migrating code that already has `db.collection(...)`, `Mongo.db(name).collection(...)` is often the closest structural match.

---

### **4. Migrating Collection Acquisition**

#### **4.1 Native driver**

```js picker
const users = client.db("app").collection("users");
```

#### **4.2 RawMongo after shared bootstrap**

```js picker
const users = Mongo.get("users");
```

#### **4.3 RawMongo with explicit context**

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "app"
});
```

#### **4.4 RawMongo with explicit `Db`**

```js picker
const db = Mongo.db("app");
const users = db.collection("users");
```

#### **4.5 Important options distinction**

This native-style idea:

```js picker
client.db("app").collection("users", collectionOptions);
```

does **not** map to:

```js picker
Mongo.collection("users", collectionOptions);
```

because `Mongo.collection(...)` passes the object into the `Mongo` constructor, where only these fields are read:

```js picker
{
  client,
  dbName
}
```

To pass options to `Db.collection(name, options)`, use:

```js picker
const users = Mongo
  .db("app")
  .collection("users", collectionOptions);
```

> **Warning**
>
> `Mongo.collection(name, options)` and `Db.collection(name, options)` have different option meanings.

---

### **5. Migrating Basic CRUD**

Once `Mongo` returns a `Collection`, CRUD code usually looks similar.

#### **5.1 Find one**

##### **Native-style**

```js picker
const user = await users.findOne({ email });
```

##### **RawMongo**

```js picker
const user = await Mongo
  .get("users")
  .findOne({ email });
```

#### **5.2 Find many**

##### **Native-style**

```js picker
const rows = await users.find({ active: true }).toArray();
```

##### **RawMongo**

```js picker
const rows = await Mongo
  .get("users")
  .find({ active: true })
  .toArray();
```

#### **5.3 Insert one**

##### **Native-style**

```js picker
const result = await users.insertOne(doc);
```

##### **RawMongo**

```js picker
const result = await Mongo
  .get("users")
  .insertOne(doc);
```

##### **RawMongo caveat**

RawMongo assigns `_id` onto the input document if `_id` is missing. This happens inside `insertMany()`, and `insertOne()` delegates to `insertMany([doc])`.

```js picker
const doc = { email: "alice@example.com" };

await Mongo.get("users").insertOne(doc);

console.log(doc._id); // assigned in place
```

#### **5.4 Update**

```js picker
const result = await Mongo
  .get("users")
  .updateOne(
    { email },
    { $set: { active: true } }
  );
```

RawMongo normalizes update results into a small result object with fields such as:

* `acknowledged`
* `modifiedCount`
* `upsertedId`
* `upsertedCount`
* `matchedCount`

#### **5.5 Delete**

```js picker
const result = await Mongo
  .get("users")
  .deleteOne({ email });

console.log(result.deletedCount);
```

RawMongo normalizes delete results into:

```js picker
{
  acknowledged: true,
  deletedCount: Number
}
```

---

### **6. Migrating Fluent Query Code**

Native driver code usually uses cursor methods directly. RawMongo also supports that, but `Mongo.table(name)` adds a RawMongo-only fluent layer.

#### **6.1 Cursor-style migration**

```js picker
const rows = await Mongo
  .get("users")
  .find({ active: true })
  .sort({ _id: -1 })
  .limit(10)
  .toArray();
```

Use this when you want direct collection/cursor semantics.

#### **6.2 RawMongo fluent migration**

```js picker
const rows = await Mongo
  .table("users")
  .where("active", true)
  .orderBy("_id", "desc")
  .limit(10)
  .get();
```

#### **6.3 What `Mongo.table(...)` adds**

`Mongo.table(name)` returns a `QueryBuilder`, not a native driver cursor. It gives you helpers such as:

* `where(...)`
* `orWhere(...)`
* `whereIn(...)`
* `select(...)`
* `orderBy(...)`
* `first()`
* `paginate(...)`
* `chunk(...)`
* `insert(...)`
* `update(...)`
* `delete(...)`

#### **6.4 What `Mongo.table(...)` does not add**

It does not add model behavior by default:

```js picker
const row = await Mongo.table("users").first();
```

`row` is a plain document.

For model instances, use:

```js picker
const user = await User.query().first();
```

> **Tip**
>
> Migrate to `Mongo.table(...)` when you want RawMongo’s fluent query style. Stay on `Mongo.get(...).find(...)` when you want the closest driver-like path.

---

### **7. Migrating Mongosh-Style Code**

`Mongo` provides shell-like shortcuts, but JavaScript property-style collection access is not implemented in `mongo.js`.

#### **7.1 Mongosh-like collection access**

##### **mongosh**

```js picker
db.users.findOne({ email: "alice@example.com" });
```

##### **RawMongo**

```js picker
await Mongo
  .get("users")
  .findOne({ email: "alice@example.com" });
```

or:

```js picker
await Mongo
  .db("app")
  .collection("users")
  .findOne({ email: "alice@example.com" });
```

#### **7.2 Mongosh-like database command**

##### **mongosh**

```js picker
db.runCommand({ ping: 1 });
```

##### **RawMongo**

```js picker
await Mongo
  .db("app")
  .command({ ping: 1 });
```

`Db.runCommand(...)` is also available as an alias-style method on the `Db` surface.

#### **7.3 Mongosh-like collection helpers**

##### **mongosh**

```js picker
db.users.countDocuments({ active: true });
```

##### **RawMongo**

```js picker
await Mongo
  .get("users")
  .countDocuments({ active: true });
```

#### **7.4 What not to migrate literally**

Do not write:

```js picker
Mongo.users.findOne({});
```

No property proxy is defined in `mongo.js`. Use `Mongo.get("users")` or `Mongo.collection("users", ...)`.

---

### **8. Migrating Database Commands and Admin Work**

#### **8.1 Database commands**

##### **Native-style**

```js picker
await db.command({ ping: 1 });
```

##### **RawMongo**

```js picker
await Mongo
  .db("app")
  .command({ ping: 1 });
```

#### **8.2 Admin helper**

```js picker
const admin = Mongo.db("app").admin();

await admin.ping();
await admin.serverStatus();
await admin.listDatabases();
```

#### **8.3 Important admin nuance**

Most `Admin` methods execute against the `admin` database through `Admin.command(...)`.

`validateCollection(collectionName, options)` is different in the current code: it executes against the parent `Db` instance’s database name.

```js picker
await Mongo
  .db("app")
  .admin()
  .validateCollection("users");
```

That validation command targets `"app"`, not always `"admin"`.

---

### **9. Migrating Index Management**

#### **9.1 Create one index**

##### **Native-style**

```js picker
await users.createIndex({ email: 1 }, { unique: true });
```

##### **RawMongo**

```js picker
await Mongo
  .get("users")
  .createIndex({ email: 1 }, { unique: true });
```

#### **9.2 Create multiple indexes**

```js picker
const specs = [
  { key: { email: 1 }, unique: true },
  { key: { createdAt: -1 } }
];

await Mongo
  .get("users")
  .createIndexes(specs);
```

#### **9.3 Input mutation caveat**

RawMongo’s index creation path may add `name` onto specs that do not already have a name.

```js picker
const specs = [
  { key: { email: 1 }, unique: true }
];

await Mongo.get("users").createIndexes(specs);

console.log(specs[0].name); // may now be "email_1"
```

> **Warning**
>
> If your migration assumes index spec objects are immutable, clone them before calling `createIndexes(...)`.

---

### **10. Migrating Change Streams**

#### **10.1 Collection-level watch**

##### **Native-style**

```js picker
const stream = users.watch();
```

##### **RawMongo**

```js picker
const stream = Mongo
  .get("users")
  .watch();

stream.on("change", (change) => {
  console.log(change);
});

stream.on("error", (err) => {
  console.error(err);
});
```

#### **10.2 Database-level watch**

```js picker
const stream = Mongo
  .db("app")
  .watch();

for await (const change of stream) {
  console.log(change);
}
```

#### **10.3 Cluster-level watch**

Cluster-level watch is not exposed through `Mongo`. Use the connected client:

```js picker
const client = await new MongoClient(url).connect();

const stream = client.watch();
```

#### **10.4 Resume options**

The `ChangeStream` constructor seeds its in-memory `resumeToken` from:

* `resumeAfter`
* `startAfter`

when either option is present.

Persist resume tokens in your application if you need restart-safe resumption.

---

### **11. Migrating Sessions and Transactions**

#### **11.1 Native driver expectation**

Native-driver code often passes `{ session }` into collection methods:

```js picker
await users.insertOne(doc, { session });
```

#### **11.2 RawMongo safe transaction path**

In the current RawMongo codebase, the proven session-injection path is `executeCommand(..., options)` when `options.session` is passed as execute options.

The safest transaction-sensitive raw path is therefore:

```js picker
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await Mongo.db("app").command({
      insert: "users",
      documents: [{ email: "alice@example.com" }]
    }, { session });
  });
} finally {
  session.endSession();
}
```

#### **11.3 Why not blindly migrate collection method sessions**

Some collection methods accept an `options` object, but the current implementation does not always forward that object as the third argument to `client.executeCommand(...)`.

That matters because transaction fields are injected only when `options.session` reaches `executeCommand(...)` as execute options.

> **Warning**
>
> Do not assume every native-driver `{ session }` call migrates one-for-one into RawMongo collection helpers.

#### **11.4 Builder session caveat**

`QueryBuilder` does not define a public `.session(...)` method.

So this migration is not supported by the current builder API:

```js picker
Mongo.table("users").session(session);
```

Use explicit `Db.command(..., { session })` for transaction-sensitive command flows.

---

### **12. Migrating Bulk Writes**

#### **12.1 Native-style expectation**

Native driver `bulkWrite()` is usually understood as a bulk operation with structured bulk behavior.

```js picker
await users.bulkWrite(operations, { ordered: false });
```

#### **12.2 RawMongo current behavior**

RawMongo’s current `Collection.bulkWrite()` loops through operations and awaits each one sequentially.

That means:

* it is not a single server-side bulk command
* `ordered: false` continues after errors
* unordered errors are not returned as a structured bulk error report
* `upsertedCount` is initialized but not incremented in the current code

#### **12.3 Migration guidance**

For homogeneous operations, prefer direct helpers:

```js picker
await Mongo.get("logs").insertMany(batch, {
  ordered: false
});
```

```js picker
await Mongo.get("users").updateMany(
  { active: false },
  { $set: { reviewed: true } }
);
```

Use `bulkWrite()` when mixed-operation convenience is more important than native-driver-style bulk execution semantics.

---

### **13. Migrating Result Expectations**

RawMongo often returns normalized result objects. Review tests that assert exact native-driver shapes.

#### **13.1 Insert result**

```js picker
const result = await Mongo.get("users").insertOne(doc);

console.log(result);
```

Shape:

```js picker
{
  acknowledged: true,
  insertedId: doc._id
}
```

#### **13.2 Insert many result**

```js picker
const result = await Mongo.get("users").insertMany(docs);
```

Shape:

```js picker
{
  acknowledged: true,
  insertedCount: docs.length,
  insertedIds: {
    0: docs[0]._id,
    1: docs[1]._id
  }
}
```

#### **13.3 Update result**

```js picker
const result = await Mongo.get("users").updateOne(filter, update);
```

Shape includes:

```js picker
{
  acknowledged: true,
  modifiedCount,
  upsertedId,
  upsertedCount,
  matchedCount
}
```

#### **13.4 Delete result**

```js picker
const result = await Mongo.get("users").deleteOne(filter);
```

Shape:

```js picker
{
  acknowledged: true,
  deletedCount
}
```

#### **13.5 Find-and-modify result**

By default:

```js picker
const doc = await Mongo.get("users").findOneAndUpdate(
  filter,
  update,
  { returnDocument: "after" }
);
```

returns the returned document value.

With metadata:

```js picker
const result = await Mongo.get("users").findOneAndUpdate(
  filter,
  update,
  {
    returnDocument: "after",
    includeResultMetadata: true
  }
);
```

returns the full command response.

> **Tip**
>
> When migrating tests, assert RawMongo’s actual result shape instead of assuming exact native driver result parity.

---

### **14. Migrating Native Driver Options**

#### **14.1 Options that belong on `Mongo.collection(...)`**

Only these are consumed by `mongo.js`:

```js picker
{
  client,
  dbName
}
```

#### **14.2 Options that belong on returned objects**

Operation options belong on the actual downstream method:

```js picker
await Mongo
  .get("users")
  .find({ active: true }, { projection: { email: 1 } });
```

```js picker
await Mongo
  .db("app")
  .command({ ping: 1 }, options);
```

#### **14.3 Options that belong on `Db.collection(...)`**

Collection-construction options belong here:

```js picker
const users = Mongo
  .db("app")
  .collection("users", collectionOptions);
```

not here:

```js picker
Mongo.collection("users", collectionOptions);
```

#### **14.4 Options that belong on model-aware querying**

Model cache behavior belongs on the model-backed builder path:

```js picker
await User
  .query()
  .cache(60)
  .get();
```

not the raw `Mongo.table(...)` path, which has no cache engine by default.

---

### **15. Migrating to Model-Aware Code**

Native driver code is raw by default. RawMongo offers raw access through `Mongo`, but it also has `Model`.

#### **15.1 Stay raw when migrating infrastructure code**

```js picker
await Mongo.get("events").insertMany(batch);
await Mongo.get("users").createIndex({ email: 1 });
```

Good for:

* ingestion
* operational scripts
* migrations
* indexes
* raw admin work

#### **15.2 Move to `Model` for application-domain behavior**

```js picker
const user = await User.create(payload);
const found = await User.query().where("email", email).first();
```

Good for:

* validation
* defaults
* hydrated model instances
* model-aware cache behavior
* model-centric collection caching

#### **15.3 Raw escape hatch from a model**

```js picker
const users = User.native();

await users.createIndex({ email: 1 }, { unique: true });
```

Use `native()` when the model class is the natural entrypoint but the operation is genuinely raw.

---

### **16. Migration Anti-Patterns**

| Anti-pattern                                             | Problem                                              | Better migration                                               |
| -------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------- |
| `Mongo.collection("users", nativeCollectionOptions)`     | options are interpreted as context overrides         | `Mongo.db("app").collection("users", nativeCollectionOptions)` |
| `Mongo.users.findOne(...)`                               | no property proxy exists                             | `Mongo.get("users").findOne(...)`                              |
| `Mongo.table("users").cache(60)` expecting cache         | raw builder has no cache engine                      | `User.query().cache(60)`                                       |
| raw `Mongo` writes expecting validation                  | `Mongo` bypasses `Model` and `Validator`             | `User.create(...)` / `save()`                                  |
| `Mongo.setDbName(tenant)` in request flow                | shared class-wide mutation                           | `Mongo.collection(name, { client, dbName: tenant })`           |
| native `{ session }` copied onto every collection helper | not every helper forwards session as execute options | `Mongo.db(name).command(cmd, { session })`                     |
| `bulkWrite()` assumed native-bulk-equivalent             | current implementation is sequential                 | use `insertMany`, `updateMany`, or explicit commands           |

---

### **17. Migration Checklist**

Before replacing native-driver or mongosh-style code with `Mongo`, verify:

| Check        | Question                                                             |
| ------------ | -------------------------------------------------------------------- |
| Bootstrap    | Is `MongoClient.connect()` called before shared `Mongo` access?      |
| Context      | Does this call need explicit `{ client, dbName }`?                   |
| Options      | Are these context options, collection options, or operation options? |
| Result shape | Do tests expect native-driver result shapes or RawMongo shapes?      |
| Validation   | Should this path use `Model` instead of raw `Mongo`?                 |
| Transactions | Does `{ session }` reach `executeCommand(...)` as execute options?   |
| Performance  | Is this relying on native bulk behavior or streaming behavior?       |
| Builder      | Is `Mongo.table(...)` intended to return raw documents?              |
| Admin        | Is the target database explicit for db/admin commands?               |

---

### **18. Chapter Summary**

Migrating to RawMongo’s `Mongo` facade is straightforward when the migration keeps the layers separate:

* `MongoClient` owns connection lifecycle
* `Mongo` resolves raw access by collection or db name
* returned `Collection` objects own CRUD, indexes, and collection watch
* returned `Db` objects own commands and admin bridges
* `Mongo.table(...)` is a RawMongo fluent raw-query feature, not native driver behavior
* `Model` owns validation, defaults, hydration, and model-aware caching

The safe migration strategy is to replace native driver code by intent, not by surface resemblance. Use `Mongo.get(...)` for raw collection work, `Mongo.db(...)` for database work, `Mongo.collection(..., { client, dbName })` for explicit context, and `Model` when application data rules matter.


