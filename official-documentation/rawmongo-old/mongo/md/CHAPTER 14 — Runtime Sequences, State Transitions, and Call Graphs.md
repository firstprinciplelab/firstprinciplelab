# **RawMongo — Mongo (`src/rawmongo/orm/mongo.js`) Documentation**

## **CHAPTER 14 — Runtime Sequences, State Transitions, and Call Graphs**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Summary**

This chapter documents `Mongo` at the execution-path level. Earlier chapters covered the public API, options, recipes, and downstream surfaces. This chapter answers a different question:

> “What exactly happens, in order, when application code calls `Mongo`?”

That matters because `Mongo` is unusually thin. Most behavior is not hidden inside the class. It is spread across a short resolution step in `mongo.js`, then an immediate handoff into `MongoClient`, `Db`, `Collection`, `QueryBuilder`, or `ChangeStream` depending on the path chosen (`mongo.js:17–19, 26–38, 61–90`).

> **✅ Confirmed**
>
> The highest-value way to understand `Mongo` is as a set of **runtime sequences**:
>
> * bootstrap sequence
> * collection-resolution sequence
> * explicit-override sequence
> * raw-builder sequence
> * db/admin sequence
> * watch/change-stream sequence

---

# **2. Why Sequence-Level Understanding Matters**

`Mongo` is not a large abstraction with deep internal state. Its local state is only:

| State slot | Lives on | Purpose                       |
| ---------- | -------- | ----------------------------- |
| `_client`  | `Mongo`  | shared client fallback        |
| `_dbName`  | `Mongo`  | shared database-name fallback |

Those are defined as static fields on the class (`mongo.js:17–19`). The constructor then performs only three core steps:

1. resolve `client`
2. resolve `dbName`
3. return `client.db(dbName).collection(collectionName)`

That entire flow is implemented in `mongo.js:26–38`.

So the most useful documentation is not “what hidden subsystem does `Mongo` maintain?” It is “what object do I get next, and what state changed on the way there?”

---

# **3. Sequence A — Application Bootstrap Through `MongoClient.connect()`**

## **3.1 The sequence**

This is the standard app-start path:

```js
import { MongoClient, Mongo } from "./index.js";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const users = Mongo.get("users");
```

## **3.2 Exact runtime flow**

```text
new MongoClient(url)
    |
    v
MongoClient.connect()
    |
    |-- parse URL
    |-- create ConnectionPool
    |-- await pool.connect()
    |-- Model.setClient(this)
    |-- Mongo.setClient(this)
    |-- defaultDb = parsed.pathname.substring(1) || "test"
    |-- Model._dbName = defaultDb
    |-- Mongo.setDbName(defaultDb)
    v
returns connected MongoClient
    |
    v
Mongo.get("users")
    |
    v
new Mongo("users")
    |
    |-- client = Mongo._client || Model._client
    |-- dbName = Mongo._dbName || Model._dbName || "test"
    v
client.db(dbName).collection("users")
```

## **3.3 What actually mutates in this sequence**

| Object                 | Mutation                                                                                                        |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| `MongoClient` instance | `this.s.parsedUrl`, `this.s.pool` are set (`mongo_client.js:30–33, 40–41, 59–68`)                               |
| `Model` class          | `Model._client` is set via `Model.setClient(this)` and `Model._clientEpoch` is bumped (`model.js:16–24, 43–47`) |
| `Mongo` class          | `Mongo._client` and `Mongo._dbName` are set (`mongo.js:17–19, 45–50`)                                           |
| `Model` class          | `Model._dbName` is assigned directly in `connect()` (`mongo_client.js:83–87`)                                   |

## **3.4 Why this sequence is the preferred default**

This is the only bootstrap path that wires both the raw `Mongo` path and the model path in one place (`mongo_client.js:79–89`). It also ensures that later collection resolution through `Mongo` and later model resolution through `Model` start from the same client and default database.

> **Tip**
>
> If a codebase uses both `Mongo` and `Model`, treat `MongoClient.connect()` as the canonical runtime initializer.

---

# **4. Sequence B — Shared-State Raw Collection Read**

## **4.1 The code**

```js
const user = await Mongo.get("users").findOne({ email: "alice@example.com" });
```

## **4.2 Exact runtime flow**

```text
Mongo.get("users")
    |
    v
new Mongo("users")
    |
    |-- resolve client from Mongo._client || Model._client
    |-- resolve dbName from Mongo._dbName || Model._dbName || "test"
    v
client.db(dbName)
    |
    v
new Db(client, dbName)
    |
    v
db.collection("users")
    |
    v
new Collection(db, "users")
    |
    v
findOne(filter)
    |
    |-- find(filter, options)
    |-- new FindCursor(client, "db.users", filter, options)
    |-- limit(1)
    |-- next()
    |-- close()
    v
document or null
```

The `Mongo` part is `mongo.js:69–70` plus constructor logic in `mongo.js:26–38`. The `Db.collection()` handoff is `db.js:42–44`. The `Collection.findOne()` flow is `collection.js:41–49`.

## **4.3 What mutates here**

Very little mutates in the `Mongo` layer.

| Layer                | Mutation                                                  |
| -------------------- | --------------------------------------------------------- |
| `Mongo`              | none during `get()` itself                                |
| `Db`                 | new object allocated                                      |
| `Collection`         | new object allocated                                      |
| `FindCursor`         | internal cursor state evolves during `next()` / `close()` |
| application document | no mutation from `findOne()`                              |

## **4.4 Why this matters**

This sequence proves an important boundary:

* `Mongo` resolves
* `Collection` reads
* `FindCursor` executes

That is why debugging `findOne()` behavior belongs in the collection/cursor path, not in `mongo.js`.

---

# **5. Sequence C — Explicit Override Insert Path**

## **5.1 The code**

```js
const users = Mongo.collection("users", {
  client,
  dbName: "tenant_a"
});

const doc = { email: "alice@example.com" };
const result = await users.insertOne(doc);
```

## **5.2 Exact runtime flow**

```text
Mongo.collection("users", { client, dbName: "tenant_a" })
    |
    v
new Mongo("users", options)
    |
    |-- client = options.client
    |-- dbName = options.dbName
    v
client.db("tenant_a").collection("users")
    |
    v
Collection.insertOne(doc)
    |
    v
Collection.insertMany([doc], options)
    |
    |-- if doc._id is undefined/null, assign new ObjectId()
    |-- build insert command
    |-- execute command against db
    |-- build insertedIds map
    v
{ acknowledged, insertedId }
```

The constructor precedence is in `mongo.js:26–38`. The alias is `mongo.js:61–63`. Insert behavior is implemented in `collection.js:91–126`.

## **5.3 What mutates here**

| Object                       | Mutation                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------- |
| `Mongo` class                | none                                                                                     |
| `doc` input object           | `_id` is assigned in place if missing (`collection.js:99–105`)                           |
| collection command execution | insert command is sent with `ordered: options.ordered ?? true` (`collection.js:107–115`) |

## **5.4 Why the explicit-override path is operationally important**

This sequence bypasses `Mongo._client` and `Mongo._dbName` completely because `options.client` and `options.dbName` win first (`mongo.js:28, 34`). That makes it the safest call-local path in tests, tenant routing, scripts, and isolated jobs.

> **Warning**
>
> This sequence also shows that `Mongo.collection(name, options)` is a **context override**, not an operation-options channel. Only `client` and `dbName` are consumed by `mongo.js` itself (`mongo.js:23–24, 26–38`).

---

# **6. Sequence D — Raw Fluent Query Path Through `Mongo.table()`**

## **6.1 The code**

```js
const user = await Mongo
  .table("users")
  .where("_id", "507f1f77bcf86cd799439011")
  .first();
```

## **6.2 Exact runtime flow**

```text
Mongo.table("users")
    |
    v
new Mongo("users")
    |
    v
Collection.table()
    |
    v
new QueryBuilder(collection, null, null)
    |
    v
where("_id", "507f1f77bcf86cd799439011")
    |
    |-- auto-cast 24-char "_id" string to ObjectId
    |-- mutate builder._filter
    v
first()
    |
    |-- limit(1)  // mutates builder._options.limit
    |-- get()
    |-- performQuery()
    |-- collection.find(builder._filter, builder._options).toArray()
    v
raw document or null
```

The `Mongo.table()` handoff is `mongo.js:87–90`. `Collection.table()` is `collection.js:555–556`. The raw `QueryBuilder` constructor shape is `builder.js:18–29`. `_id` casting in `where()` is `builder.js:236–239, 271–273`. `first()` is `builder.js:122–126`. `get()` is `builder.js:85–118`.

## **6.3 What mutates here**

| Object         | Mutation                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------- |
| `QueryBuilder` | `_filter` is changed by `where()` (`builder.js:271–273`)                                          |
| `QueryBuilder` | `_options.limit` is changed by `first()` through `limit(1)` (`builder.js:122–126, 429–430`)       |
| `QueryBuilder` | no `modelClass` is attached on this path (`builder.js:18–29`)                                     |
| result shape   | raw docs are returned because hydration only runs when `modelClass` exists (`builder.js:110–118`) |

## **6.4 Why this sequence matters**

This is the clearest proof that `Mongo.table()` is **not** the model query path. It creates a builder from a collection only (`collection.js:555–556`), so the builder stays raw unless some other code path constructs it with a model class.

> **Note**
>
> The builder is mutable. `where()`, `orderBy()`, `limit()`, `join()`, and similar calls all accumulate state on the same builder instance (`builder.js:23–29, 271–273, 395–430`).

---

# **7. Sequence E — Explicit Database and Admin Command Path**

## **7.1 The code**

```js
const admin = Mongo.db("app").admin();
const ping = await admin.ping();
```

## **7.2 Exact runtime flow**

```text
Mongo.db("app")
    |
    |-- client = Mongo._client || Model._client
    v
client.db("app")
    |
    v
new Db(client, "app")
    |
    v
db.admin()
    |
    v
new Admin(db)
    |
    v
admin.ping()
    |
    v
admin.command({ ping: 1 })
    |
    v
db.client.executeCommand("admin", { ping: 1 }, options)
```

`Mongo.db()` is `mongo.js:77–80`. `MongoClient.db()` is `mongo_client.js:97–104`. `Db.admin()` is `db.js:134–136`. `Admin.ping()` and `Admin.command()` are `admin.js:23–25, 48–50`.

## **7.3 What mutates here**

| Object            | Mutation                      |
| ----------------- | ----------------------------- |
| `Mongo`           | none                          |
| `Db`              | new object allocated          |
| `Admin`           | new object allocated          |
| command execution | no `Mongo`-level state change |

## **7.4 Important nuance**

`Admin.command()` always executes against `"admin"` (`admin.js:23–25`), but `Admin.validateCollection()` is an exception in the current implementation because it executes against `this.db.databaseName` instead of forcing `"admin"` (`admin.js:71–95`).

That nuance is part of the downstream `Admin` surface unlocked by `Mongo.db(...)`, not a `Mongo` behavior itself.

---

# **8. Sequence F — Collection Watch / Change Stream Path**

## **8.1 The code**

```js
const stream = Mongo.get("users").watch();

stream.on("change", (change) => {
  console.log(change);
});
```

## **8.2 Exact runtime flow**

```text
Mongo.get("users")
    |
    v
Collection.watch()
    |
    v
new ChangeStream(collection, pipeline, options)
    |
    |-- store parent, pipeline, options
    |-- set resumeToken from resumeAfter/startAfter if provided
    |-- register "newListener" hook
    v
stream.on("change", ...)
    |
    |-- triggers "newListener"
    |-- _initCursor()
    |-- parent is Collection, so use parent.aggregate(...)
    |-- _streamEvents()
    |-- loop: hasNext() -> next() -> emit("change", change)
    v
live event stream
```

The collection watch entrypoint is `collection.js:83–85`. Change-stream construction and auto-start behavior are implemented in `change_stream.js:19–33`. Collection-parent cursor setup is `change_stream.js:42–55`. Resume-token updates happen in `change_stream.js:93–100`.

## **8.3 What mutates here**

| Object         | Mutation                                                                             |
| -------------- | ------------------------------------------------------------------------------------ |
| `ChangeStream` | `cursor` becomes initialized lazily (`change_stream.js:39–55`)                       |
| `ChangeStream` | `resumeToken` is updated from each observed change `_id` (`change_stream.js:96–100`) |
| `ChangeStream` | `isClosed` flips on `close()` (`change_stream.js:131–135`)                           |

## **8.4 Why this sequence matters**

This is the best example of `Mongo` acting as a bridge to a non-CRUD subsystem. `Mongo` does not know anything about watch loops or resume tokens. It only gets you to `Collection.watch()`, and that method constructs the `ChangeStream`.

> **Tip**
>
> When debugging watch behavior, inspect `Collection.watch()` and `ChangeStream`, not `Mongo`.

---

# **9. Sequence G — Model-Aware Contrast Path**

## **9.1 The code**

```js
const rawRows = await Mongo.table("users").where("active", true).get();
const hydratedRows = await User.query().where("active", true).get();
```

## **9.2 Side-by-side flow**

### **Raw `Mongo.table()` path**

```text
Mongo.table("users")
    -> new Mongo("users")
    -> Collection.table()
    -> new QueryBuilder(collection, null, null)
    -> get()
    -> collection.find(...).toArray()
    -> raw documents
```

### **Model path**

```text
User.query()
    -> User._collection()
    -> cached or newly resolved collection
    -> new QueryBuilder(collection, User, cacheEngine)
    -> get()
    -> collection.find(...).toArray()
    -> hydrate via new User(doc) or User._hydrateMany(...)
```

The raw path is `mongo.js:87–90`, `collection.js:555–560`, and `builder.js:18–29, 85–118`. The model path is `model.js:126–154, 184–186`.

## **9.3 What mutates differently**

| Concern               | `Mongo.table()` path | `User.query()` path                         |   |               |
| --------------------- | -------------------- | ------------------------------------------- | - | ------------- |
| builder `modelClass`  | `null`               | `User`                                      |   |               |
| builder `cacheEngine` | `null`               | `User._cache                                |   | Model._cache` |
| collection caching    | none in `Mongo`      | per-subclass cache in `Model._collection()` |   |               |
| read result           | raw docs             | hydrated model instances                    |   |               |

## **9.4 Why this contrast belongs in a `Mongo` document**

Because many incorrect assumptions about `Mongo` come from mentally replacing it with `Model`. This sequence proves that they diverge immediately at builder construction time.

---

# **10. State-Transition Ledger**

This table summarizes the important state changes across the most common execution paths.

| Sequence                                     | State that can change                                                                                     | State that does not change                            |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `MongoClient.connect()`                      | `MongoClient.s`, `Model._client`, `Model._clientEpoch`, `Model._dbName`, `Mongo._client`, `Mongo._dbName` | no collection or builder state yet                    |
| `Mongo.get(name)`                            | none on `Mongo` itself                                                                                    | `Mongo._client` / `_dbName` are only read             |
| `Mongo.collection(name, { client, dbName })` | none on `Mongo` itself                                                                                    | shared defaults remain untouched                      |
| `Collection.insertOne()` via `Mongo`         | input doc `_id` may be assigned                                                                           | `Mongo` class state unchanged                         |
| `Mongo.table(...).where(...).first()`        | builder `_filter`, builder `_options.limit`                                                               | `Mongo` class state unchanged                         |
| `Mongo.db(name).admin().ping()`              | no `Mongo` state change                                                                                   | just downstream object creation and command execution |
| `Mongo.get(...).watch()`                     | `ChangeStream.cursor`, `resumeToken`, `isClosed`                                                          | `Mongo` class state unchanged                         |
| `User.query()`                               | model collection cache may be populated or reused                                                         | `Mongo` class state unchanged                         |

---

# **11. Practical Review Rules**

These source-backed rules are the safest way to reason about `Mongo` in reviews and production debugging.

## **11.1 Rule 1 — Identify the handoff point first**

Ask: “What object do we have after this line?”

```js
const users = Mongo.get("users");
```

After that line, the relevant surface is `Collection`, not `Mongo`.

## **11.2 Rule 2 — Track mutable state on the returned object**

A few examples:

* builder filters and limits mutate the builder (`builder.js:23–29, 271–273, 429–430`)
* insert helpers may mutate input docs with `_id` (`collection.js:99–105`)
* change streams mutate `resumeToken` and `isClosed` (`change_stream.js:26, 96–100, 131–135`)

## **11.3 Rule 3 — Shared `Mongo` state changes only through setters or bootstrap**

`Mongo` shared defaults move only when:

* `Mongo.setClient(client)` is called (`mongo.js:45–47`)
* `Mongo.setDbName(name)` is called (`mongo.js:49–50`)
* `MongoClient.connect()` wires them (`mongo_client.js:79–87`)

That makes shared-state debugging much easier than in modules with more hidden mutation.

## **11.4 Rule 4 — Model-aware behavior starts outside `Mongo`**

Hydration, model cache participation, and per-class collection caching begin in `Model`, not in `Mongo` (`model.js:43–47, 126–162, 184–186`).

---

# **12. Chapter Summary**

At runtime, `Mongo` behaves like a dispatcher with extremely short local execution:

* **bootstrap** sets shared client/db state
* **collection paths** hand off into `Db` and `Collection`
* **builder paths** hand off into a raw `QueryBuilder`
* **db paths** hand off into `Db` and then optionally `Admin`
* **watch paths** hand off into `ChangeStream`
* **model-aware behavior** begins only when code uses `Model`

That sequence-level view is the cleanest, most accurate mental model for `src/rawmongo/orm/mongo.js`. It keeps the module small in your head, and it tells you exactly where to look next when behavior becomes richer than simple collection resolution.

Reply: “Begin Chapter 15” to continue.
