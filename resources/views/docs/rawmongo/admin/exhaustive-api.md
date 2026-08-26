---
title: Exhausive API
description: CHAPTER 2 — Exhaustive API Reference
section: rawmongo-admin
docPath: 1.x/rawmongo/admin/exhaustive-api
category: Exhausive API
# chapter: 1
sourceFile: src/rawmongo/driver/admin.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Export Surface**

`admin.js` exposes one public class, `Admin`. It is also re-exported from the package entrypoint, so it is part of RawMongo’s public driver surface rather than a private helper. The class itself stores a single `Db` reference and does not define any additional module-level constants, helper functions, or event APIs. 

| Export  | Type  | Purpose                                                                                  | Stable?       |
| ------- | ----- | ---------------------------------------------------------------------------------------- | ------------- |
| `Admin` | Class | Run server-level administrative commands through an existing `Db`/`MongoClient` pipeline | Public export |

The public member surface is small and fully visible in the file. There are no hidden prototype methods, no inheritance hierarchy in this module, and no event names declared here.

| Member                                             | Kind         | Purpose                                       | Returns           | Notes                                         |
| -------------------------------------------------- | ------------ | --------------------------------------------- | ----------------- | --------------------------------------------- |
| `constructor(db)`                                  | constructor  | Bind an `Admin` helper to a `Db` instance     | `Admin`           | Stores the same `db` reference on `this.db`   |
| `command(command, options = {})`                   | async method | Execute an arbitrary admin-database command   | `Promise<Object>` | Targets `'admin'`                             |
| `buildInfo(options = {})`                          | async method | Execute `{ buildInfo: 1 }`                    | `Promise<Object>` | Raw reply passthrough                         |
| `serverStatus(options = {})`                       | async method | Execute `{ serverStatus: 1 }`                 | `Promise<Object>` | Raw reply passthrough                         |
| `ping(options = {})`                               | async method | Execute `{ ping: 1 }`                         | `Promise<Object>` | Raw reply passthrough                         |
| `listDatabases(options = {})`                      | async method | Execute `{ listDatabases: 1 }`                | `Promise<Object>` | Raw reply passthrough                         |
| `replSetGetStatus(options = {})`                   | async method | Execute `{ replSetGetStatus: 1 }`             | `Promise<Object>` | Raw reply passthrough                         |
| `validateCollection(collectionName, options = {})` | async method | Execute a validation command for a collection | `Promise<Object>` | Targets `this.db.databaseName`, not `'admin'` |

| Event | Payload | When it fires | Notes                                               |
| ----- | ------- | ------------- | --------------------------------------------------- |
| None  | —       | Never         | `Admin` does not extend `EventEmitter` in this file |

> **Note**
> The absence of events is not an omission in the docs; the class simply does not implement any event layer in source.

---

### **2. `new Admin(db)`**

#### **Signature**

```js picker
new Admin(db)
```

The constructor accepts one argument, `db`, documented in source as a `Db` instance, and stores it directly as `this.db`. It does not clone the input, validate its shape, or derive a new database handle. That direct reference is why later methods can use both `this.db.client` and `this.db.databaseName`.

#### **Parameters**

| Parameter | Type | Required | Default | Meaning                                          | Notes                            |
| --------- | ---- | -------- | ------- | ------------------------------------------------ | -------------------------------- |
| `db`      | `Db` | Yes      | None    | Parent database context used to reach the client | Stored by reference as `this.db` |

#### **Return value**

The constructor returns a normal `Admin` instance. Unlike some RawMongo ORM helpers, it does not return a different object type.

#### **Side effects and state changes**

The only state mutation is:

```js picker
this.db = db
```

No connection is opened, no command is sent, and no session state is touched during construction.

#### **How you normally obtain it**

The intended entrypoint is `db.admin()`, which returns `new Admin(this)`. There is also an adjacent internal/legacy helper `db.executeDbAdminCommand(...)`, but `db.admin()` is the clearer public abstraction. One nearby `Db` comment still says “Return a Db instance for the 'admin' database,” but the executable code returns an `Admin` instance instead. The executable code is the runtime truth.

#### **Examples**

##### **Example 1 — Idiomatic construction via `db.admin()`**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const db = client.db("app");
  const admin = db.admin();

  console.log(admin instanceof Object); // true
} finally {
  await client.close();
}
```

##### **Example 2 — Direct construction from the exported class**

```js picker
import { MongoClient, Admin } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const db = client.db("app");
  const admin = new Admin(db);

  console.log(admin.db === db); // true
} finally {
  await client.close();
}
```

> **Tip**
> Direct construction is public and valid because `Admin` is exported, but `db.admin()` is usually easier to read in application code. 

---

### **3. `admin.command(command, options = {})`**

#### **Signature**

```js picker
await admin.command(command, options = {})
```

This is the core primitive of the module. It forwards the command to:

```js picker
this.db.client.executeCommand('admin', command, options)
```

That means every call is routed to the `admin` database, regardless of the `Db` instance’s own `databaseName`.

#### **Parameters**

| Parameter | Type     | Required | Default | Meaning                                   | Notes                    |
| --------- | -------- | -------- | ------- | ----------------------------------------- | ------------------------ |
| `command` | `Object` | Yes      | None    | Command document to send                  | No validation in `Admin` |
| `options` | `Object` | No       | `{}`    | Execution options forwarded to the client | Forwarded unchanged      |

#### **Return value**

Returns `Promise<Object>` with the raw result from the lower command pipeline. `Admin` does not normalize the reply into a typed result object. 

#### **What happens under the hood**

`MongoClient.executeCommand()` is where the real work happens. It throws `"Client must be connected before running operations"` if the client has no pool, acquires a pooled connection, shallow-clones the command into `finalCommand`, appends `$db`, injects session and transaction metadata when `options.session` is present, calls `conn.command(...)`, and releases the connection in a `finally` block. `Admin` inherits all of that behavior automatically. 

#### **Session and transaction implications**

If you pass `options.session`, the client injects `lsid`. If that session is in a transaction, the client also injects `txnNumber` and `autocommit: false`, and resets `session.isStartingTransaction` after the first command that carries `startTransaction: true`. That mutation happens on the session object, not on the `Admin` instance. 

#### **Throws / propagated errors**

`Admin.command()` does not define its own custom errors. In practice, it can propagate:

* `"Client must be connected before running operations"` when used before `connect()`
* transport / connection / server command failures from the underlying client and socket path

#### **Examples**

##### **Example 1 — Raw admin command**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const admin = client.db("app").admin();
  const reply = await admin.command({ ping: 1 });

  console.log(reply); // Raw server reply
} finally {
  await client.close();
}
```

##### **Example 2 — Raw admin command with a session**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const session = client.startSession();

try {
  const admin = client.db("app").admin();
  const reply = await admin.command({ buildInfo: 1 }, { session });

  console.log(reply);
} finally {
  session.endSession();
  await client.close();
}
```

> **Warning**
> `command()` is intentionally thin. It does not restrict command names, sanitize payloads, or distinguish safe vs privileged operations. It is a direct admin-command escape hatch.

---

### **4. Fixed Command Wrapper Methods**

Five methods in `Admin` are simple wrappers over `command()`. Each creates a fixed command document and forwards the same `options` object. There is no extra validation, no result reshaping, and no difference in resource ownership compared with `command()`.

| Method                      | Exact command sent        | Target DB | Return shape      |
| --------------------------- | ------------------------- | --------- | ----------------- |
| `buildInfo(options)`        | `{ buildInfo: 1 }`        | `'admin'` | Raw command reply |
| `serverStatus(options)`     | `{ serverStatus: 1 }`     | `'admin'` | Raw command reply |
| `ping(options)`             | `{ ping: 1 }`             | `'admin'` | Raw command reply |
| `listDatabases(options)`    | `{ listDatabases: 1 }`    | `'admin'` | Raw command reply |
| `replSetGetStatus(options)` | `{ replSetGetStatus: 1 }` | `'admin'` | Raw command reply |

#### **Signatures**

```js picker
await admin.buildInfo(options = {})
await admin.serverStatus(options = {})
await admin.ping(options = {})
await admin.listDatabases(options = {})
await admin.replSetGetStatus(options = {})
```

#### **Behavioral notes**

`listDatabases()` returns the raw reply object, not just the `databases` array. `ping()` returns the raw server response object, not a boolean. The same rule applies to every wrapper in this family: RawMongo does not normalize the command response in `admin.js`.

`replSetGetStatus()` does not perform topology checks in code. It always sends the command. Whether the server accepts that command depends on the connected MongoDB deployment, not on logic in this file. The method itself is just a wrapper.

#### **Examples**

##### **Example 1 — Liveness and build metadata**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const admin = client.db("app").admin();

  const ping = await admin.ping();
  const build = await admin.buildInfo();

  console.log("ping:", ping);
  console.log("build:", build);
} finally {
  await client.close();
}
```

##### **Example 2 — Operational inspection**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const admin = client.db("app").admin();

  const status = await admin.serverStatus();
  const dbs = await admin.listDatabases();

  console.log("serverStatus keys:", Object.keys(status));
  console.log("listDatabases reply:", dbs);

  // Only call if your deployment supports it
  // const repl = await admin.replSetGetStatus();
} finally {
  await client.close();
}
```

> **Note**
> These wrappers are readability helpers, not semantic wrappers. They exist so your code can say `admin.ping()` instead of `admin.command({ ping: 1 })`.

---

### **5. `admin.validateCollection(collectionName, options = {})`**

#### **Signature**

```js picker
await admin.validateCollection(collectionName, options = {})
```

This is the only method in the file that does **not** call `this.command(...)`. Instead it builds a command document locally and calls:

```js picker
this.db.client.executeCommand(this.db.databaseName, cmd, options)
```

So the command targets the parent database name, not `'admin'`. That is the runtime behavior, even though the file comment near the top says admin commands are always executed against `'admin'`.

#### **Parameters**

| Parameter        | Type     | Required | Default | Meaning                                                        | Notes                 |
| ---------------- | -------- | -------- | ------- | -------------------------------------------------------------- | --------------------- |
| `collectionName` | `string` | Yes      | None    | Intended collection name for the validate command              | Not runtime-validated |
| `options`        | `Object` | No       | `{}`    | Merged into the command **and** forwarded as execution options | See gotchas below     |

#### **Exact implementation**

```js picker
const cmd = {
  validate: collectionName,
  ...options
};

return this.db.client.executeCommand(this.db.databaseName, cmd, options);
```

This implementation creates two important differences from every other method in the class.

#### **✅ Confirmed behavior**

##### **A. It is database-scoped, not admin-scoped**

The target database is `this.db.databaseName`. That means `client.db("app").admin().validateCollection("users")` validates in `app`, not in `admin`.

##### **B. `options` can override `collectionName`**

Because the spread comes **after** `validate: collectionName`, any `options.validate` value replaces the method’s first argument in the outgoing command.

##### **C. Execution options leak into the command body**

Because `options` is both spread into `cmd` and passed as the third argument to `executeCommand()`, execution-layer options such as `session` are mirrored into the command document as ordinary fields. That broader forwarding pattern is unique to `validateCollection()` in this file.

#### **Why this matters**

For plain validation calls, the method is straightforward. But if you need strict separation between:

* command-body fields, and
* execution-only options

then `Db.command()` is the cleaner adjacent API. `Db.command()` forwards the command document and options separately without spreading `options` into the command body.

#### **Examples**

##### **Example 1 — Direct validation through `Admin`**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const admin = client.db("app").admin();
  const reply = await admin.validateCollection("users");

  console.log(reply); // Raw validate reply for app.users
} finally {
  await client.close();
}
```

##### **Example 2 — Safer split when you need execution options**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const session = client.startSession();

try {
  const db = client.db("app");

  // Uses Db.command() so execution options stay in the options bag
  const reply = await db.command({ validate: "users" }, { session });

  console.log(reply);
} finally {
  session.endSession();
  await client.close();
}
```

> **Warning**
> Avoid passing `validate` inside `options` when calling `validateCollection()`. In this implementation, that overrides the `collectionName` argument because of the spread order.

> **Warning**
> Avoid assuming `validateCollection()` preserves a clean boundary between command fields and execution options. It does not.

---

### **6. Options Deep Dive**

`admin.js` does not define a dedicated options schema. Every method simply defaults `options` to `{}`. The meaning of a given option comes from lower layers or the MongoDB server, not from local validation code in this file.

| Option                     | Type            | Default | Meaning                                             | Notes                                                     |
| -------------------------- | --------------- | ------: | --------------------------------------------------- | --------------------------------------------------------- |
| `options`                  | `Object`        |    `{}` | Generic execution options bag                       | All public methods accept it                              |
| `options.session`          | `ClientSession` |  absent | Session forwarded to `MongoClient.executeCommand()` | Causes `lsid` injection; transaction fields if active     |
| `options.validate`         | Any             |  absent | Command-body override in `validateCollection()`     | Can replace `collectionName` due to spread order          |
| Any other key in `options` | Any             |  absent | Forwarded downstream                                | For `validateCollection()`, also merged into command body |

#### **Precedence and forwarding rules**

For `command()` and the fixed wrapper methods:

```js picker
admin.method(options) -> executeCommand('admin', command, options)
```

So `options` remain execution options only.

For `validateCollection()`:

```js picker
cmd = { validate: collectionName, ...options }
executeCommand(this.db.databaseName, cmd, options)
```

So `options` affect both the command body and the execution layer.

#### **Session-specific note**

When `options.session` is present, `MongoClient.executeCommand()` injects `lsid`. If that session is currently in a transaction, it also injects transactional metadata and may flip `session.isStartingTransaction` to `false` after the first transactional command. 

---

### **7. Public API vs Internal Machinery**

#### **Public API**

The stable public surface from this module is the exported `Admin` class and its instance methods. The class is also re-exported at the RawMongo package root. 

#### **Important internal machinery**

`Admin` relies on two adjacent driver behaviors:

1. `Db.admin()` creates the helper with `new Admin(this)`.
2. `MongoClient.executeCommand()` performs the actual command dispatch, including `$db` injection, connection acquisition/release, and session/transaction attachment. 

Those integration points explain nearly all runtime behavior of `Admin`, even though they are not implemented inside `admin.js` itself. 

#### **Not part of the stable API of `admin.js`**

`Db.executeDbAdminCommand()` is marked in source as an internal/legacy helper. It is useful for understanding the stack, but it is not the main public abstraction this module wants callers to use. Likewise, `MongoClient.executeCommand()` is documented in source as an internal method used by `Db` and `Collection`; `Admin` depends on it, but it is not exported from `admin.js`. 

---

### **8. Summary**

`driver/admin.js` is a deliberately thin public wrapper. Its main value is not hidden logic; it is precise routing and readable intent. `command()` and the fixed wrappers all target `'admin'`, return raw replies, and inherit pooling/session behavior from `MongoClient.executeCommand()`. `validateCollection()` is the one exception: it targets the parent database and merges `options` into the command body, which makes it more flexible but also easier to misuse. 

The key operational rule for this module is simple:

**Use the wrapper methods when you want readable admin commands. Use `command()` when you need a raw admin escape hatch. Use `Db.command()` instead of `validateCollection()` when you need strict separation between command fields and execution options.**

