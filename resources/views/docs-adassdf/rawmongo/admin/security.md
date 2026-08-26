---
title: Security Boundaries
description: CHAPTER 10 — Security Boundaries, Anti-Patterns & Verification Strategy
section: rawmongo-admin
docPath: 1.x/rawmongo/admin/security
category: Security
chapter: 1
sourceFile: src/rawmongo/driver/admin.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Why This Chapter Matters**

`Admin` is intentionally small. It is publicly exported from the RawMongo package root, `db.admin()` returns an `Admin` instance, and the class itself mostly just forwards commands into the shared client pipeline. That simplicity is useful, but it also means the real safety boundaries are easy to misunderstand unless you separate three concerns clearly:

1. **who is authenticated**
2. **where a command is routed**
3. **which layer owns cleanup, sessions, and policy**

This chapter documents those boundaries directly from code, then shows the safest ways to verify them in tests without inventing behavior or assuming “driver magic” that is not actually present in RawMongo. The main theme is simple:

**`Admin` is a transport façade, not an authorization system, not a redaction layer, and not a resource manager.**

---

### **2. The Security Boundary in Plain English**

#### **2.1 What `Admin` does**

At the `admin.js` layer, the class does three things:

* stores a `Db` reference
* routes `command()` to `this.db.client.executeCommand('admin', ...)`
* exposes one special case, `validateCollection()`, that executes against `this.db.databaseName` instead of forced `'admin'`

#### **2.2 What `Admin` does not do**

`Admin` does **not**:

* parse credentials
* choose an auth source
* perform SCRAM authentication
* enforce an allowlist of admin commands
* redact replies
* own the pool
* close sessions
* emit events of its own

#### **Responsibility map**

| Concern                                 | Implemented in                                   | `Admin` role            |
| --------------------------------------- | ------------------------------------------------ | ----------------------- |
| Credential parsing and auth source      | `MongoClient.connect()`                          | None                    |
| SCRAM authentication                    | `core/auth.js`                                   | None                    |
| Command routing to `'admin'`            | `Admin.command()`                                | Direct                  |
| Database-scoped validation exception    | `Admin.validateCollection()`                     | Direct                  |
| Session and transaction field injection | `MongoClient.executeCommand()` + `ClientSession` | Forwards `options` only |
| Client shutdown                         | `MongoClient.close()`                            | None                    |
| Session teardown                        | `ClientSession.endSession()`                     | None                    |

The table above is the source-backed runtime boundary: `Admin` routes commands, but the identity, session framing, and cleanup behavior all live below or beside it in the client/session stack. RawMongo’s package root makes `Admin` public, but the public export status does not turn it into a policy layer. 

> **Warning**
> Treat `Admin` as a privileged driver helper. The code proves routing behavior; it does not add application-level safety checks around that routing. 

---

### **3. Authentication, Identity & Privilege**

#### **3.1 Authentication happens during `connect()`**

`MongoClient.connect()` parses the connection string, extracts `username`, `password`, and `authSource`, defaults `authSource` to `'admin'`, creates the `ConnectionPool`, and passes the credentials plus `authSource` into that pool. None of that logic appears in `admin.js`; it happens before an `Admin` helper is even useful.

That means the identity used by `Admin` commands is inherited from the already-connected client. There is no code path in `Admin.command()` or the fixed wrappers that changes credentials, switches auth source, or performs re-authentication on a per-command basis. `Admin` only forwards `command` and `options` into `executeCommand()`. 

#### **3.2 SCRAM verification lives below the driver helper layer**

The SCRAM-SHA-256 implementation builds `saslStart` and `saslContinue` commands with `$db: db || 'admin'`, verifies that the server nonce begins with the client nonce, and optionally verifies the final server signature before completing. That is the real authentication mechanism visible in the codebase. `Admin` sits above it and never touches this handshake directly.

#### **3.3 Adjacent API evidence: auth is not an `Admin` concern**

The neighboring `Db` API makes the same architectural choice explicit: `authenticate()` throws the exact message:

```text picker
authenticate() is not supported. Provide auth credentials in connection string.
```

and `logout()` simply returns `{ ok: 1 }`. That reinforces the connect-time authentication model rather than a per-command authentication model.

> **✅ Confirmed**
> In RawMongo, the authentication boundary is the connected `MongoClient` plus the SCRAM handshake path, not the `Admin` helper.

> **Tip**
> Least-privilege access for `Admin` is achieved by the credentials and roles attached to the connection string, not by anything in `admin.js` itself. That is an operational inference directly supported by the absence of auth logic in `Admin` and the presence of auth logic in `connect()` and `core/auth.js`. 

---

### **4. The Sharp Edge: `validateCollection()`**

`Admin.validateCollection()` is the method most likely to surprise a careful reader of the class comment. The file header says admin commands are always executed against `'admin'`, but this method does **not** follow that rule in code. Instead, it builds:

```js picker
const cmd = {
  validate: collectionName,
  ...options
};
```

and sends that command to `this.db.databaseName`. 

That creates two important properties:

* the target database is the parent `Db`, not forced `'admin'`
* `options` are merged into the command body before the same `options` object is also passed to `executeCommand()`

#### **4.1 Cleaner adjacent alternatives**

| API                                       | Target DB              | Command body shape                         | Payload/options separation           |
| ----------------------------------------- | ---------------------- | ------------------------------------------ | ------------------------------------ |
| `admin.validateCollection(name, options)` | `this.db.databaseName` | `{ validate: name, ...options }`           | No                                   |
| `db.command({ validate: name }, options)` | `db.databaseName`      | caller-supplied command                    | Yes                                  |
| `collection.validate(options)`            | `db.databaseName`      | `{ validate: collectionName, ...options }` | No, but collection scope is explicit |

This comparison is why `Db.command()` is the cleaner escape hatch when you need a database-scoped validation command with strict separation between command fields and execution options, while `Collection.validate()` is the clearest option when you already have a collection handle. 

#### **4.2 What can go wrong**

Because the spread order is `validate: collectionName, ...options`, an `options.validate` key overrides the method’s first argument. That is not a hypothetical; it is the exact precedence encoded in source. And because `options` are also passed as execution options, execution-only fields are not kept separate from the command body in this method. 

> **Warning**
> `validateCollection()` is the one `Admin` method where a broad options bag is materially riskier than it is on the fixed wrappers. The method is public, but it is not “clean-room separated” the way `db.command(command, options)` is. 

---

### **5. Anti-Patterns to Avoid**

#### **5.1 Exposing `admin.command()` directly to untrusted input**

`admin.command()` forwards the caller’s command object straight to `this.db.client.executeCommand('admin', command, options)`. There is no local schema validation, no allowlist, and no redaction pass. In application code, that makes it a privileged escape hatch, not a safe user-input boundary. 

A safer pattern is to wrap the specific admin commands your application actually needs, then keep raw `command()` usage inside trusted internal code.

---

#### **5.2 Assuming every `Admin` method targets `'admin'`**

Most do. `validateCollection()` does not. If you build operational code on the assumption that every `Admin` method goes to the admin database, you will eventually validate the wrong namespace or misunderstand why a validation command behaved differently from `ping()` or `serverStatus()`. 

A safer pattern is to make the parent database explicit whenever validation matters:

```js picker
const admin = client.db("app").admin();
await admin.validateCollection("users");
```

That keeps the effective target database obvious because `MongoClient.db()` otherwise falls back to the URL pathname database or `'test'` when no explicit name is provided. 

---

#### **5.3 Treating raw replies as if RawMongo normalized them**

`Admin` returns whatever `executeCommand()` returns, and `executeCommand()` returns whatever `conn.command(...)` returned. There is no `AdminResult`, no typed wrapper, and no normalization layer in `admin.js`. 

A safer pattern is to normalize reply shapes at your own service boundary before logging them, returning them from an API, or using them in monitoring dashboards.

---

#### **5.4 Building application code on `Db.executeDbAdminCommand()`**

`Db.executeDbAdminCommand()` exists, but the file labels it **Internal/Legacy helper**. That is an explanatory integration point, not the main public abstraction you should reach for first. The cleaner public choices are `db.admin()` for readable admin helpers and `db.command()` for arbitrary db-scoped commands.

---

#### **5.5 Forgetting who owns cleanup**

`Admin` has no `close()` method because it owns no pool, no cursor, and no session. Client shutdown happens through `MongoClient.close()`. Session cleanup happens through `ClientSession.endSession()`, which is best-effort and explicitly swallows teardown errors via `.catch(() => {})`. 

A safer pattern is:

* end sessions you create
* close the client you connected
* never wait for `Admin` to do cleanup on your behalf

---

### **6. Verification Strategy**

One advantage of `Admin` being thin is that it is easy to verify.

The constructor only stores `db`, and the operational methods mostly forward to `executeCommand()`. That means you can unit-test a large share of `Admin` behavior without a real MongoDB server, then reserve a much smaller number of integration tests for the shared `MongoClient.executeCommand()` path. 

#### **6.1 Verify fixed routing with a fake client**

This checks that `ping()` is routed to `'admin'` and that `options` are forwarded unchanged.

```js picker
import assert from "node:assert/strict";
import { Admin } from "#rawmongo";

let seen;

const fakeDb = {
  databaseName: "app",
  client: {
    async executeCommand(dbName, command, options) {
      seen = { dbName, command, options };
      return { ok: 1 };
    }
  }
};

const admin = new Admin(fakeDb);

await admin.ping({ comment: "healthcheck" });

assert.equal(seen.dbName, "admin");
assert.deepEqual(seen.command, { ping: 1 });
assert.deepEqual(seen.options, { comment: "healthcheck" });
```

This test is grounded directly in the implementation of `ping()` and `command()`. 

### **6.2 Verify the validation exception explicitly**

This checks the one behavior that differs from the rest of the class.

```js picker
import assert from "node:assert/strict";
import { Admin } from "#rawmongo";

let seen;

const fakeDb = {
  databaseName: "app",
  client: {
    async executeCommand(dbName, command, options) {
      seen = { dbName, command, options };
      return { ok: 1 };
    }
  }
};

const admin = new Admin(fakeDb);

await admin.validateCollection("users", { full: true });

assert.equal(seen.dbName, "app");
assert.deepEqual(seen.command, { validate: "users", full: true });
assert.deepEqual(seen.options, { full: true });
```

A second negative test should confirm the spread-order edge case:

```js picker
await admin.validateCollection("users", { validate: "override" });
assert.equal(seen.command.validate, "override");
```

That override is not an interpretation; it follows directly from `{ validate: collectionName, ...options }`. 

### **6.3 Verify session injection with a stubbed pool**

`Admin` does not inject session fields itself; `MongoClient.executeCommand()` does. Because that method is also thin, you can test it with an internal pool stub.

```js picker
import assert from "node:assert/strict";
import { MongoClient } from "#rawmongo";

const client = new MongoClient("mongodb://127.0.0.1:27017/app");

const captured = [];

client.s.pool = {
  async acquire() {
    return {
      async command(cmd) {
        captured.push(cmd);
        return { ok: 1 };
      }
    };
  },
  release() {}
};

const admin = client.db("app").admin();
const session = client.startSession();

session.startTransaction();

await admin.ping({ session });
await admin.ping({ session });

assert.equal(captured[0].$db, "admin");
assert.ok("lsid" in captured[0]);
assert.ok("txnNumber" in captured[0]);
assert.equal(captured[0].autocommit, false);
assert.equal(captured[0].startTransaction, true);

// First-command-only behavior
assert.equal(captured[1].startTransaction, undefined);

session.endSession();
```

This test is intentionally aimed at implementation verification, not at stable public API design. The use of `client.s.pool` is test-only because `executeCommand()` itself is documented as an internal method used by `Db` and `Collection`. Still, it is a precise way to confirm the real behavior in source.

> **Note**
> If you snapshot the exact `lsid` payload shape, follow the implementation rather than assumptions: `ClientSession` creates `session.id = { id: new BSON.UUID() }`, and `executeCommand()` then sets `finalCommand.lsid = { id: session.id }`.

---

### **7. Deployment Checklist**

| Check                                                                                    | Why it matters                                                               |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Use least-privilege credentials in the connection string                                 | `Admin` inherits the client’s identity; it does not restrict commands itself |
| Make the parent `Db` explicit before `validateCollection()`                              | validation is db-scoped in this implementation                               |
| Prefer `db.command()` or `collection.validate()` when payload/options separation matters | `Admin.validateCollection()` merges `options` into the command body          |
| Normalize and redact replies outside `Admin`                                             | replies are raw passthroughs                                                 |
| Connect before first use                                                                 | `executeCommand()` throws if the client has no pool                          |
| End sessions and close the client explicitly                                             | `Admin` owns no cleanup                                                      |

Each item above is a direct consequence of the source structure in `admin.js`, `db.js`, `collection.js`, `mongo_client.js`, and `session.js`. 

---

### **8. Summary**

The safest way to use `driver/admin.js` is to keep its role narrow in your mental model.

`Admin` is:

* a public helper
* a readable façade for admin-database commands
* a thin router into the shared client/session machinery

`Admin` is **not**:

* an authentication layer
* a policy boundary
* a reply-normalization layer
* a cleanup owner

The most important production rule in this chapter is also the simplest one:

**Use `Admin` for clear server-level intent, but keep trust, privilege, payload validation, redaction, and resource lifecycle in the layers that actually own them.**
