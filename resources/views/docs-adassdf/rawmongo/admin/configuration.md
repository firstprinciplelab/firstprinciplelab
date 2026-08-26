---
title: Configuration
description: CHAPTER 4 — Configuration, Option Forwarding & Command Shapes
section: rawmongo-admin
docPath: 1.x/rawmongo/admin/configuration
category: Configuration
# chapter: 1
sourceFile: src/rawmongo/driver/admin.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Matters**

`Admin` has almost no standalone configuration of its own. The class stores one `Db` reference and then delegates nearly everything to `db.client.executeCommand(...)`. That means most “options” behavior is really inherited behavior from the surrounding `Db`, `MongoClient`, and `ClientSession` layers, not logic implemented locally in `admin.js`. The only major exception is `validateCollection()`, which builds its own command document and routes to `this.db.databaseName` instead of `'admin'`. 

This chapter documents the exact forwarding rules, default values, precedence, and edge cases that the code actually implements.

---

### **2. What This Module Actually Accepts**

#### **2.1 Construction context**

`Admin` does **not** define an `AdminOptions` object, environment-derived settings, or named configuration presets. Construction is just:

* a `Db` instance passed to `new Admin(db)`
* or, more commonly, `db.admin()`, which returns `new Admin(this)` 

`Admin` is also re-exported from the package root, so callers can import it directly if they want to construct it themselves. 

| Surface         | Input         | Default | Runtime effect            |
| --------------- | ------------- | ------- | ------------------------- |
| `new Admin(db)` | `db: Db`      | none    | Stores `db` on `this.db`  |
| `db.admin()`    | none          | n/a     | Returns `new Admin(this)` |
| package export  | `Admin` class | n/a     | Public root-level export  |

> **Note**
> `db.admin()` does **not** create a second `Db` object bound to the `admin` database. The executable code returns an `Admin` instance wrapping the original `Db`. One nearby comment still says “Return a Db instance for the 'admin' database,” but the code returns `Admin`. The code is the runtime truth. 

#### **2.2 Which `Db` state `Admin` actually uses**

Although `Db` stores `options`, `readPreference`, `readConcern`, and `writeConcern`, `admin.js` does not read those fields directly. The only `Db` fields used by `Admin` are:

| `Db` field       | Used by `Admin`? | Where                                  |
| ---------------- | ---------------- | -------------------------------------- |
| `client`         | Yes              | `command()` and `validateCollection()` |
| `databaseName`   | Yes              | `validateCollection()` only            |
| `options`        | No               | Not referenced in `admin.js`           |
| `readPreference` | No               | Not referenced in `admin.js`           |
| `readConcern`    | No               | Not referenced in `admin.js`           |
| `writeConcern`   | No               | Not referenced in `admin.js`           |

That distinction matters because `Admin` is thinner than `Db` looks at first glance: it is a command-routing helper, not a second configuration layer. 

---

### **3. Per-Method Option Behavior**

Every public async method in `admin.js` uses `options = {}` as its only explicit default. The file does not define any typed options schema or local validation rules. Most methods simply forward `options` unchanged to `MongoClient.executeCommand()`. `validateCollection()` is the only method that also spreads `options` into the command body itself. 

| Method family                                                                          | Default | Target DB              | How `options` are handled                                    | Return shape      |
| -------------------------------------------------------------------------------------- | ------- | ---------------------- | ------------------------------------------------------------ | ----------------- |
| `command(command, options)`                                                            | `{}`    | `'admin'`              | Forwarded unchanged to client layer                          | Raw command reply |
| `buildInfo()` / `serverStatus()` / `ping()` / `listDatabases()` / `replSetGetStatus()` | `{}`    | `'admin'`              | Forwarded unchanged through `command()`                      | Raw command reply |
| `validateCollection(collectionName, options)`                                          | `{}`    | `this.db.databaseName` | Spread into command body **and** passed as execution options | Raw command reply |

#### **3.1 Mutation behavior**

`Admin` does not mutate the original `options` object in place. For ordinary admin commands it just passes the object through. For `validateCollection()` it creates a new `cmd` object with `{ validate: collectionName, ...options }`. The later client layer also creates a fresh `finalCommand` object before adding `$db` and session metadata. 

The practical consequence is:

* your original `command` object is not rewritten by `executeCommand()`
* your original `options` object is not rewritten by `admin.js`
* a referenced `session` object **can** be mutated indirectly by the client layer during transactional command execution 

---

### **4. Database Target Resolution & Command Shaping**

#### **4.1 The normal rule**

For `command()` and all fixed wrappers, `Admin` always calls `executeCommand('admin', ...)`. That hard-codes the target database as `'admin'`. 

#### **4.2 The exception**

`validateCollection()` does **not** use `'admin'`. It calls:

* `this.db.client.executeCommand(...)`
* with `this.db.databaseName` as the target database name 

That means the target database for validation depends entirely on how the parent `Db` was created.

#### **4.3 Where `this.db.databaseName` comes from**

`MongoClient.db(dbName)` uses:

1. the explicit `dbName` argument when provided
2. otherwise, the path portion of the connection URL when present
3. otherwise, `"test"` 

So these two calls do **not** imply the same validation target:

```js picker
const adminA = client.db("app").admin(); // validateCollection targets "app"
const adminB = client.db().admin();      // validateCollection targets URL DB or "test"
```

That behavior is a direct consequence of `MongoClient.db()` and `Admin.validateCollection()`, not a documentation inference. 

#### **4.4 Command-shape reference**

The following table summarizes the exact routing pattern shown in code:

| Call                                         | DB name passed to `executeCommand()` | Base command before client injection | Client-layer additions                     |
| -------------------------------------------- | ------------------------------------ | ------------------------------------ | ------------------------------------------ |
| `admin.ping()`                               | `'admin'`                            | `{ ping: 1 }`                        | `$db`, optional session/transaction fields |
| `admin.command({ buildInfo: 1 })`            | `'admin'`                            | caller-supplied command              | `$db`, optional session/transaction fields |
| `admin.validateCollection("users", options)` | `this.db.databaseName`               | `{ validate: "users", ...options }`  | `$db`, optional session/transaction fields |

The “client-layer additions” come from `MongoClient.executeCommand()`, which builds `finalCommand = { ...command, $db: dbName }` and then conditionally injects session and transaction metadata. 

> **Warning**
> The top file comment says admin commands are always executed against `'admin'`, but the executable implementation of `validateCollection()` is an explicit exception. Documenting the runtime behavior here is intentional. 

---

### **5. Session & Transaction Option Semantics**

`admin.js` itself does not understand sessions. It merely forwards `options` to the client layer. The visible session logic lives in two adjacent places:

* `MongoClient.startSession(options = {})`
* `MongoClient.executeCommand(dbName, command, options = {})`
* `ClientSession` transaction state methods and fields 

#### **5.1 What `options.session` triggers**

When `options.session` is present, `executeCommand()`:

1. clones the command into `finalCommand`
2. adds `$db`
3. injects `lsid`
4. injects transaction fields if the session is currently in a transaction 

| Condition                                | Client-layer effect                                      |
| ---------------------------------------- | -------------------------------------------------------- |
| every command                            | adds `$db`                                               |
| `options.session` present                | adds `lsid`                                              |
| `session.inTransaction === true`         | adds `txnNumber` and `autocommit: false`                 |
| `session.isStartingTransaction === true` | adds `startTransaction: true` once, then resets the flag |

#### **5.2 Exact session state source**

`ClientSession` constructs `session.id` as:

* `{ id: new BSON.UUID() }`

and initializes:

* `inTransaction = false`
* `txnNumber = 0`
* `isStartingTransaction = false`
* `hasEnded = false` 

Then `executeCommand()` injects:

* `finalCommand.lsid = { id: session.id }` 

#### **✅ Confirmed runtime detail**

Because `session.id` is already an object shaped like `{ id: UUID }`, the literal code path shown here wraps that value again when building `lsid`. This documentation follows the executed code exactly, even if the nearby comment in `session.js` describes the session ID in a flatter way. 

### **5.3 Transaction state mutation**

`ClientSession.startTransaction()` sets:

* `inTransaction = true`
* `isStartingTransaction = true`
* increments `txnNumber`
* stores `txnOptions` 

Then the **first** transactional command sent through `executeCommand()` flips:

* `session.isStartingTransaction = false` 

So even though `Admin` does not mutate your options bag, the referenced session object is mutable state.

> **Warning**
> A session-backed admin call can change `session.isStartingTransaction` as part of normal transaction framing. That mutation happens in `executeCommand()`, not in `admin.js`. 

#### **5.4 Connect-first requirement**

If the client has not been connected, `executeCommand()` throws the exact message:

```text picker
Client must be connected before running operations
```

That requirement applies to all `Admin` methods because they all delegate to the same command path. 

#### **5.5 Resource lifecycle around a command**

For each command, the client:

* acquires a pooled connection
* sends the command
* releases the connection in `finally` 

`Admin` itself owns no connection resources and exposes no `close()` method.

---

### **6. `validateCollection()` Option Semantics: The Important Exception**

`validateCollection()` is the only method in this module where option forwarding is not “execution options only.” Its implementation is effectively:

* create a new command from `collectionName` plus every key in `options`
* send that command to `this.db.databaseName`
* also pass the same `options` object as execution options 

That creates three concrete edge cases.

#### **6.1 `options.validate` overrides `collectionName`**

Because the spread happens after `validate: collectionName`, any `validate` key inside `options` wins. The method argument is not protected against override. 

#### **6.2 Execution-only keys are not kept separate**

Any key in `options` becomes part of the outgoing command document **before** the client later adds `$db` and session metadata. This includes `session` if you pass one. 

#### **6.3 There is no typed validation-options schema here**

✅ **Confirmed**: `admin.js` does not define a validated options shape for `validateCollection()`. It simply spreads user-provided keys into the command body. That means the code proves generic forwarding behavior, not a stable list of supported validation sub-options. 

#### **6.4 Safer alternative when you need clean separation**

When you want a database-scoped validation command **and** a clear separation between command-body fields and execution options, `Db.command()` is the cleaner adjacent API:

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const session = client.startSession();

try {
  const db = client.db("app");

  const result = await db.command(
    { validate: "users" },
    { session }
  );

  console.log(result);
} finally {
  session.endSession();
  await client.close();
}
```

`Db.command()` sends the command to `this.databaseName` and forwards `options` separately, without first merging `options` into the command document. 

> **Tip**
> Use `admin.validateCollection(name)` when you want the helper exactly as implemented. Use `db.command({ validate: name }, { session })` when you need a cleaner payload/options boundary. 

---

### **7. Practical Calling Patterns**

This module does **not** define named admin presets like “safe,” “dev,” or “production.” The code only supports usage patterns built from:

* the parent `Db`
* per-call `options`
* the surrounding `MongoClient` and `ClientSession` runtime 

#### **7.1 Use fixed wrappers for routine server checks**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const admin = client.db().admin();

  const ping = await admin.ping();
  const build = await admin.buildInfo();

  console.log({ ping, build });
} finally {
  await client.close();
}
```

Why this is the cleanest path:

* `ping()` and `buildInfo()` are explicit wrappers
* the target DB is always `'admin'`
* replies are returned raw, without local normalization 

#### **7.2 Use `command()` for an explicit admin escape hatch**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const admin = client.db("app").admin();
  const result = await admin.command({ ping: 1 });

  console.log(result);
} finally {
  await client.close();
}
```

Use this when you want the admin-database routing but not one of the fixed wrappers. The command body you pass is cloned later by `executeCommand()` before `$db` and session metadata are attached. 

#### **7.3 Attach a session only when you actually need session semantics**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const session = client.startSession();

try {
  const admin = client.db("app").admin();
  const result = await admin.ping({ session });

  console.log(result);
} finally {
  session.endSession();
  await client.close();
}
```

This works because `options.session` is recognized in the client layer, not in `Admin` itself. `ClientSession.endSession()` is fire-and-forget and ignores teardown errors internally via `.catch(() => {})`. 

#### **7.4 Make the parent DB explicit before validation**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const admin = client.db("app").admin();
  const result = await admin.validateCollection("users");

  console.log(result);
} finally {
  await client.close();
}
```

This keeps the validation target obvious. It matters because `validateCollection()` does **not** route to `'admin'`; it routes to the parent `Db` name. 

---

### **8. Summary**

`driver/admin.js` does not expose a rich configuration surface. Its real behavior comes from forwarding:

* the constructor stores a `Db`
* most methods forward `options` unchanged to `executeCommand('admin', ...)`
* `validateCollection()` is the special case that targets `this.db.databaseName` and merges `options` into the command body first 

The most important operational rules are:

* there is no standalone `AdminOptions` schema
* the only explicit method default is `options = {}`
* `MongoClient.executeCommand()` adds `$db`, session metadata, and transaction fields
* a connected client is required
* the session object can be mutated during the first transactional command
* `Db.command()` is the cleaner alternative when you want database-scoped validation with clean separation between command payload and execution options
