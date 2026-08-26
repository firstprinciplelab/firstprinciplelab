---
title:Shell-Style Parity
description: CHAPTER 14 — Shell-Style Parity, Compatibility Gaps, and Migration Notes
section: rawmongo-db
docPath: 1.x/rawmongo/db
category:Shell-Style Parity
tags: [rawmongo, db, database]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`Db` intentionally exposes several mongosh-style convenience methods, but this module does **not** try to be a full shell runtime. Some helpers are true aliases with real behavior, some are thin driver conveniences, and some are explicit compatibility stubs. This chapter separates those categories so application code can use the shell-like surface safely without assuming shell-only features exist.

### **1. What “Shell-Style” Means in This Module**

In `db.js`, shell-style support appears in three forms:

| Category                          | What it looks like                                            | Example                            |
| --------------------------------- | ------------------------------------------------------------- | ---------------------------------- |
| Real alias                        | Same idea, same behavior shape                                | `runCommand()` → `command()`       |
| Real helper with driver semantics | Shell-like name, but returned object is RawMongo driver state | `getMongo()` returns `MongoClient` |
| Compatibility stub                | Shell-like method name, but no real shell implementation      | `printShardingStatus()`            |

The important boundary is this:

> `Db` provides shell-like ergonomics where they map cleanly to driver behavior.
> It does **not** embed shell formatting, interactive docs, re-auth flows, or shell process state.

### **2. Shell-Facing Members on `Db`**

#### **2.1 Real shell-style aliases and accessors**

These methods are genuine, usable parts of the `Db` API.

| Method                         | Exact behavior                       | I/O now?                    | Return type       |
| ------------------------------ | ------------------------------------ | --------------------------- | ----------------- |
| `getMongo()`                   | returns `this.client`                | No                          | `MongoClient`     |
| `getName()`                    | returns `this.databaseName`          | No                          | `string`          |
| `getCollection(name)`          | alias of `collection(name)`          | No                          | `Collection`      |
| `getSiblingDB(name)`           | returns `this.client.db(name)`       | No                          | `Db`              |
| `runCommand(command, options)` | alias of `command(command, options)` | Maybe, depending on command | `Promise<object>` |

##### **What these are good for**

* shell-style readability
* migrating code from mongosh-like patterns
* explicit naming when you want the meaning to be obvious in code review

##### **Example**

```js picker
const dbName = db.getName();
const users = db.getCollection('users');
const auditDb = db.getSiblingDB('audit');

const pong = await db.runCommand({ ping: 1 });
console.log(dbName, pong.ok);
```

#### **2.2 Shell-style helper with a different return type than some users expect**

`admin()` is the main method in this category.

| Method       | Actual return value | Common mistaken assumption     |
| ------------ | ------------------- | ------------------------------ |
| `db.admin()` | `Admin`             | another `Db` targeting `admin` |

##### **Exact behavior**

```js picker
admin() {
  return new Admin(this);
}
```

That means:

* `db.admin()` is a helper factory
* `db.getSiblingDB('admin')` is the method that returns another `Db`

##### **Correct comparison**

```js picker
const adminHelper = db.admin();           // Admin
const adminDb = db.getSiblingDB('admin'); // Db
```

> Warning
> A nearby comment in `db.js` says “Return a Db instance for the 'admin' database.” The executable code returns `Admin`. The code is authoritative.

### **3. Compatibility Grade by Method**

This is the shortest reliable matrix for shell-like `Db` behavior.

| Method                  | Compatibility grade   | Source-proven meaning                         |
| ----------------------- | --------------------- | --------------------------------------------- |
| `getMongo()`            | ✅ Real helper         | returns the underlying RawMongo `MongoClient` |
| `getName()`             | ✅ Real helper         | returns the current db name                   |
| `getCollection(name)`   | ✅ Real alias          | same as `collection(name)`                    |
| `getSiblingDB(name)`    | ✅ Real helper         | creates another `Db` through the same client  |
| `runCommand()`          | ✅ Real alias          | same as `command()`                           |
| `admin()`               | ✅ Real helper         | returns `Admin`, not `Db`                     |
| `addUser()`             | ✅ Real helper         | sends `createUser` to the current db          |
| `removeUser()`          | ✅ Real helper         | sends `dropUser` to the current db            |
| `authenticate()`        | ❌ Unsupported         | always throws                                 |
| `logout()`              | 🧪 Compatibility stub | returns `{ ok: 1 }`, no auth-state change     |
| `printShardingStatus()` | 🧪 Compatibility stub | only warns                                    |
| `commandHelp()`         | 🧪 Compatibility stub | only warns                                    |

### **4. Methods That Look Like Shell Features but Behave Like Driver Calls**

These methods are real, but they are still driver-layer operations, not shell runtime features.

#### **4.1 `getMongo()` returns a driver client**

`getMongo()` does not return an interactive shell connection object. It returns the actual RawMongo `MongoClient` instance stored on the `Db`.

##### **Practical result**

From `db.getMongo()`, you can call driver-level APIs such as:

* `startSession()`
* `close()`
* `db(name)`
* `watch()`

##### **Example**

```js picker
const client = db.getMongo();
const session = client.startSession();

try {
  await db.command({ ping: 1 }, { session });
} finally {
  session.endSession();
}
```

#### **4.2 `getCollection()` does not create a collection on the server**

Like `collection()`, it is wrapper creation only.

```js picker
const users = db.getCollection('users'); // no server call yet
```

If you want server-side creation, use:

```js picker
await db.createCollection('users');
```

#### **4.3 `getSiblingDB()` does not mutate the current `Db`**

It returns a fresh `Db` and leaves the current one unchanged.

```js picker
const appDb = client.db('app');
const auditDb = appDb.getSiblingDB('audit');

console.log(appDb.getName());   // "app"
console.log(auditDb.getName()); // "audit"
```

##### **Important implementation detail**

Because it delegates to `client.db(name)`, constructor-time `Db` options on the current instance are not preserved.

#### **4.4 `runCommand()` is only a naming alias**

It does not add shell semantics. It is literally:

```js picker
async runCommand(command, options = {}) {
  return this.command(command, options);
}
```

So all of `command()`’s execution rules apply unchanged.

### **5. Shell-Compatible Names with Driver-Layer Differences**

These are the places most likely to surprise users migrating from mongosh or from assumptions about the official driver.

#### **5.1 `admin()` is a helper, not a database switch**

This is the most important difference.

| Expression                 | Type    | Best use                                  |
| -------------------------- | ------- | ----------------------------------------- |
| `db.admin()`               | `Admin` | admin helper methods and admin commands   |
| `db.getSiblingDB('admin')` | `Db`    | raw commands against the `admin` database |

##### **Example**

```js picker
const admin = db.admin();
const adminDb = db.getSiblingDB('admin');

await admin.ping();
await adminDb.command({ ping: 1 });
```

Both are valid, but they are different APIs.

---

#### **5.2 `addUser()` and `removeUser()` are command wrappers, not auth-session controls**

These helpers build and send user-management commands. They do **not** alter current connection authentication state.

##### **`addUser()` shape**

```js picker
{
  createUser: username,
  pwd: password,
  roles: options.roles || ['readWrite'],
  ...options
}
```

##### **`removeUser()` shape**

```js picker
{
  dropUser: username,
  ...options
}
```

##### **What they are for**

* creating users
* dropping users

##### **What they are not for**

* authenticating the current client
* switching auth identity at runtime
* logging out the current connection

---

#### **5.3 `logout()` is not a disconnect**

The current implementation is:

```js picker
async logout() {
  return { ok: 1 };
}
```

That means:

* no socket closes
* no client shutdown
* no auth-state mutation in driver state
* no server command is sent from `db.js`

Use this instead when you actually want to disconnect:

```js picker
await db.getMongo().close();
```

---

#### **5.4 `authenticate()` is intentionally unsupported**

The implementation is a hard throw:

```js picker
throw new Error('authenticate() is not supported. Provide auth credentials in connection string.');
```

This is a compatibility boundary, not an incomplete auth feature.

> Warning
> Do not build code that retries auth through `Db.authenticate()`. RawMongo expects authentication during client connection setup.

### **6. Explicit Stubs and Warning-Only Helpers**

Two methods are present for shell familiarity, but they do not perform the underlying shell task.

#### **6.1 `printShardingStatus()`**

Exact behavior:

```js picker
console.warn("RawMongo: printShardingStatus() is a shell-only helper. Use getSiblingDB('config') to inspect sharding.");
```

##### **What it does not do**

* does not inspect config metadata automatically
* does not query the cluster
* does not return a sharding report
* does not format server data

##### **What to do instead**

Use real driver calls against the relevant database.

```js picker
const configDb = db.getSiblingDB('config');
const collections = await configDb.getCollectionInfos();
console.log(collections);
```

---

#### **6.2 `commandHelp(command)`**

Exact behavior:

```js picker
console.warn("RawMongo: commandHelp() is a shell-only documentation helper.");
```

##### **What it does not do**

* does not fetch server help
* does not inspect command metadata
* does not use the `command` argument
* does not return documentation text

##### **What to do instead**

Use `listCommands()` when you need actual command discovery data from the server:

```js picker
const commands = await db.listCommands();
console.log(commands);
```

### **7. Migration Guide from Shell-Like Code to Production-Safe RawMongo Code**

This section turns shell-shaped habits into source-safe application patterns.

#### **7.1 “I want another database”**

##### **Shell-shaped style**

```js picker
const otherDb = db.getSiblingDB('analytics');
```

##### **Production-safe meaning**

This is already a safe RawMongo pattern. It returns a fresh `Db`.

##### **What not to assume**

Do not assume the new `Db` preserves constructor-time options from the old one.

---

#### **7.2 “I want to run an arbitrary command”**

##### **Shell-shaped style**

```js picker
await db.runCommand({ ping: 1 });
```

##### **Production-safe preferred form when execution semantics matter**

```js picker
await db.command({ ping: 1 }, { session });
```

Use `runCommand()` for readability. Use `command()` when you want to make the low-level nature explicit.

---

#### **7.3 “I want to switch to admin”**

##### **Shell-shaped assumption that is wrong here**

```js picker
const adminDb = db.admin(); // not a Db
```

##### **Correct RawMongo choices**

```js picker
const adminHelper = db.admin();           // Admin
const adminDb = db.getSiblingDB('admin'); // Db
```

Choose based on whether you want helper methods or another database wrapper.

---

#### **7.4 “I want to authenticate now”**

##### **Shell-shaped expectation**

```js picker
await db.authenticate(...)
```

##### **RawMongo-supported path**

Put credentials in the connection string and connect through `MongoClient`.

```js picker
const client = await new MongoClient(
  'mongodb://user:pass@127.0.0.1:27017/app'
).connect();
```

---

#### **7.5 “I want to log out”**

##### **Shell-shaped expectation**

```js picker
await db.logout();
```

##### **RawMongo-supported path when you actually want shutdown**

```js picker
await client.close();
```

---

#### **7.6 “I want help for a command”**

##### **Shell-shaped expectation**

```js picker
db.commandHelp('aggregate');
```

##### **RawMongo-supported alternatives**

* inspect server command metadata with `listCommands()`
* use raw commands deliberately
* use application documentation rather than relying on a shell doc helper

---

#### **7.7 “I want sharding status”**

##### **Shell-shaped expectation**

```js picker
db.printShardingStatus();
```

##### **RawMongo-supported approach**

Inspect the relevant DB and collections directly.

```js picker
const configDb = db.getSiblingDB('config');
const names = await configDb.getCollectionNames();
console.log(names);
```

### **8. Adjacent `Mongo` Facade: Shell-Like but Not `Db`**

RawMongo also exposes a higher-level shell-like facade in `mongo.js`. This is relevant because users often mix `Mongo` and `Db`.

#### **8.1 `Mongo.db(name)` returns a real `Db`**

```js picker
const adminDb = Mongo.db('admin');
```

This is a true route back into `Db`.

#### **8.2 `new Mongo('users')` returns a `Collection`, not a `Mongo` instance**

The constructor resolves a client and db name, then returns:

```js picker
client.db(dbName).collection(collectionName)
```

##### **Practical consequence**

`Mongo` behaves like a shell-style collection factory, not a long-lived wrapper object.

> Note
> This is adjacent-module behavior, but it matters when shell-like code crosses from `Mongo` into `Db`.

### **9. Troubleshooting Matrix for Shell-Like Usage**

| Symptom                                                             | Likely cause                            | How to confirm                                 | Fix                                                                            |
| ------------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------ |
| `db.admin().getName()` is not available                             | `db.admin()` returned `Admin`, not `Db` | Check `constructor.name`                       | Use `db.getSiblingDB('admin')` when you need a `Db`                            |
| `db.authenticate()` always throws                                   | It is explicitly unsupported            | Check the exact thrown message                 | Supply auth in the connection string                                           |
| `db.logout()` did not disconnect anything                           | It is a compatibility stub              | Verify the client still works after calling it | Use `client.close()`                                                           |
| `db.printShardingStatus()` returned nothing useful                  | It only warns                           | Observe the warning text                       | Inspect the `config` database directly                                         |
| `db.commandHelp('x')` did not return help                           | It only warns and ignores the argument  | Try any argument and observe the same behavior | Use `listCommands()` or external docs                                          |
| `db.getCollection('users')` did not create the collection           | It only creates a wrapper               | No server call is made                         | Use `createCollection()`                                                       |
| `db.getSiblingDB()` did not preserve settings from the current `Db` | It delegates to `client.db(name)`       | Compare properties like `readPreference`       | Construct a new `Db` manually only if you truly need constructor-time metadata |

### **10. Confirmed Implementation Notes**

| Behavior                                                                                                                   | Status      | Why it matters                                                                |
| -------------------------------------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------- |
| `getMongo()`, `getName()`, `getCollection()`, `getSiblingDB()`, and `runCommand()` are real shell-style helpers or aliases | ✅ Confirmed | They are safe to use as normal public API                                     |
| `admin()` returns `Admin`, not `Db`                                                                                        | ✅ Confirmed | This is the main shell-parity difference to remember                          |
| `addUser()` and `removeUser()` are real current-db command wrappers                                                        | ✅ Confirmed | They manage users, not current auth state                                     |
| `authenticate()` always throws `authenticate() is not supported. Provide auth credentials in connection string.`           | ✅ Confirmed | No runtime re-auth flow exists through `Db`                                   |
| `logout()` always returns `{ ok: 1 }` and does not disconnect the client                                                   | ✅ Confirmed | Use `client.close()` for real shutdown                                        |
| `printShardingStatus()` and `commandHelp()` only call `console.warn(...)`                                                  | ✅ Confirmed | They are compatibility stubs, not operational helpers                         |
| `Mongo.db(name)` returns a real `Db`, while `new Mongo(collectionName)` returns a `Collection`                             | ✅ Confirmed | Shell-like code may land on different driver objects depending on entry point |

Reply: “Begin Chapter 15” to continue.
