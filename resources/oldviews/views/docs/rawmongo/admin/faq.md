---
title: Frequently Asked Questions
description: CHAPTER 7 — Frequently Asked Questions
section: rawmongo-admin
docPath: 1.x/rawmongo/admin/faq
category: FAQ
# chapter: 1
sourceFile: src/rawmongo/driver/admin.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter answers the practical questions that come up once you start using `Admin` in real code: whether it is public, how it is created, what database it really targets, what it returns, how sessions behave, and where the sharp edges are. Every answer below is grounded in the source code of `admin.js` and the small set of driver modules that define its runtime behavior.

---

### **2. Frequently Asked Questions**

#### **Q1 — Is `Admin` public API, or just an internal helper?**

`Admin` is public API. The class is exported directly from `driver/admin.js`, and the package root re-exports it alongside `MongoClient`, `Db`, and `Collection`. That makes it part of the supported driver-facing surface, not a file-private helper.

---

#### **Q2 — Do I need to call `connect()` before using `Admin`?**

Yes. `Admin` delegates to `MongoClient.executeCommand()`, and that method throws the exact error `"Client must be connected before running operations"` when the client has no initialized pool. In practice, that means `await client.connect()` must succeed before `db.admin()` or `new Admin(db)` is used for live operations.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const admin = client.db("app").admin();

const reply = await admin.ping();
console.log(reply);
```

---

#### **Q3 — Does `db.admin()` return a `Db` for the `admin` database?**

No. The executable code returns `new Admin(this)`, not a new `Db("admin")`. There is a nearby stale comment that says “Return a Db instance for the 'admin' database,” but the runtime implementation returns an `Admin` wrapper bound to the current `Db`. The code, not the comment, is the source of truth.

```js picker
const db = client.db("app");
const admin = db.admin();

// admin is an Admin instance bound to db, not a second Db object
```

> **Note**
> This distinction matters because `validateCollection()` later uses `this.db.databaseName`, so the originating `Db` still matters.

---

#### **Q4 — Are all `Admin` methods executed against the `'admin'` database?**

Most of them are. `command()` hard-codes `'admin'`, and the fixed wrappers `buildInfo()`, `serverStatus()`, `ping()`, `listDatabases()`, and `replSetGetStatus()` all delegate through that method. So their target database is always `'admin'`.

---

#### **Q5 — Does `validateCollection()` also run against `'admin'`?**

No. This is the module’s main exception. `validateCollection()` builds its own command object and calls `this.db.client.executeCommand(this.db.databaseName, cmd, options)`, which means it targets the parent `Db` name, not `'admin'`.

> **Warning**
> The file header comment says admin commands are always executed against `'admin'`, but `validateCollection()` is an explicit runtime exception. Follow the implementation, not the comment.

---

#### **Q6 — Can `options` override `collectionName` in `validateCollection()`?**

Yes. The method constructs:

```js picker
const cmd = {
  validate: collectionName,
  ...options
};
```

Because the spread comes after `validate: collectionName`, an `options.validate` field overrides the method’s first argument. That precedence is directly encoded in the implementation.

---

#### **Q7 — Does `Admin` mutate my commands or options?**

For ordinary admin methods, not directly. `command()` forwards your `command` object and `options` object to the client layer without rewriting them in `admin.js`. Then `MongoClient.executeCommand()` creates a separate `finalCommand = { ...command, $db: dbName }`, so the outbound command is cloned before `$db` and session metadata are attached.

There are two important caveats:

1. `validateCollection()` creates a **new** `cmd` object by spreading `options` into the command body.
2. If you pass a session that is starting a transaction, `executeCommand()` mutates `session.isStartingTransaction` to `false` after attaching `startTransaction: true` to the first transactional command.

So the short answer is:

* command objects are cloned downstream, not rewritten in place
* `options` are not rewritten by `admin.js`
* a referenced `session` object **can** change as part of transaction framing

---

#### **Q8 — Does `Admin` normalize server replies into custom result objects?**

No. `Admin` returns raw command replies. At the `Admin` layer, methods just return the value from `executeCommand()`, and `MongoClient.executeCommand()` itself returns the result from `conn.command(finalCommand, options)` without wrapping it in a custom result class.

That means:

* `ping()` does not return a boolean
* `listDatabases()` does not return only an array
* `serverStatus()` does not get reshaped

You receive the raw MongoDB reply object.

---

#### **Q9 — Is this API chainable?**

No. `Admin` methods are async methods that return `Promise<Object>`-style command replies, not `this`. The constructor returns an `Admin` instance in the normal class sense, but the operational methods do not support fluent chaining.

---

#### **Q10 — Does `Admin` support sessions and transactions?**

✅ **Confirmed:** session propagation is implemented. If you pass `options.session`, `MongoClient.executeCommand()` injects `lsid`. If that session is in a transaction, it also injects `txnNumber`, `autocommit: false`, and `startTransaction: true` for the first transactional command.

⚠️ **Needs verification at deployment level:** `Admin` does **not** check whether a given admin command is valid inside a transaction. The code proves mechanical session and transaction attachment, but server-side legality depends on MongoDB behavior outside this module.

```js picker
const session = client.startSession();

try {
  const admin = client.db("app").admin();
  const reply = await admin.ping({ session });
  console.log(reply);
} finally {
  session.endSession();
}
```

---

#### **Q11 — Does `Admin` automatically close resources for me?**

No. `Admin` has no `close()` method and does not own sockets, pools, or sessions. Pool shutdown happens through `MongoClient.close()`, and session teardown happens through `ClientSession.endSession()`. `endSession()` is best-effort: it sends `endSessions` and explicitly ignores any resulting error with `.catch(() => {})`.

---

#### **Q12 — What happens if I do not provide a database name?**

`MongoClient.db(dbName)` uses the explicit `dbName` when present. If you omit it, it falls back to the database name in the connection URL path, or `"test"` when no path is present. That matters most for `validateCollection()`, because validation runs against `this.db.databaseName`. The other `Admin` wrappers still target `'admin'`.

```js picker
const adminA = client.db("app").admin(); // validateCollection targets "app"
const adminB = client.db().admin();      // validateCollection targets URL DB or "test"
```

---

#### **Q13 — What should I use instead of `validateCollection()` when I want clean separation between command fields and execution options?**

Use `Db.command()` directly. `Db.command()` sends `this.client.executeCommand(this.databaseName, command, options)` without first merging `options` into the command body. That makes it the cleaner alternative when you want a database-scoped validate command plus execution-only options such as `{ session }`.

```js picker
const db = client.db("app");
const session = client.startSession();

try {
  const result = await db.command(
    { validate: "users" },
    { session }
  );

  console.log(result);
} finally {
  session.endSession();
}
```

---

#### **Q14 — Does `Admin` emit events?**

No. `Admin` does not extend `EventEmitter`, and `admin.js` defines no event names. If you need operational event hooks, they exist on `MongoClient`, which extends `EventEmitter` and forwards pool `"error"` and `"close"` events.

---

#### **Q15 — Can I use `Admin` without RawNode’s service container or provider system?**

Yes. Nothing in `admin.js` depends on a RawNode provider, container binding, or boot hook. `Admin` is exported from the package root and can be used directly in normal driver code. That said, it still depends on the broader RawMongo driver runtime, especially `MongoClient`, and that runtime is server-side in practice because it uses Node’s `EventEmitter` and the connection/pool stack behind it.

---

### **3. Closing Guidance**

The fastest way to stay out of trouble with `Admin` is to remember four rules:

* treat it as a **thin command façade**, not a separate subsystem
* assume most methods target `'admin'`, except `validateCollection()`
* expect **raw replies**, not normalized result objects
* keep resource ownership with the **client** and **session** layers, not with `Admin` itself

That gives you the right mental model for both everyday use and production diagnostics.