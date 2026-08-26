---
title: Security
description: CHAPTER 9 — Security, Safety, and Operational Guardrails
section: rawmongo-schema
docPath: rawmongo/schema
category: Security
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`schema.js` is a thin command facade. It does not implement its own authentication layer, policy system, validation engine, dry-run mode, or rollback coordinator. That simplicity is useful, but it also means the real safety boundary sits outside `Schema`: in the connected `MongoClient`, the shared global `Mongo` state, the permissions of the database user, and the trustworthiness of the migration code that calls it.

### **1. Security Posture of This Module**

`Schema` should be treated as an **administrative helper**, not a policy-enforcing layer.

#### **What `Schema` does and does not enforce**

| Area                             | Enforced by `Schema`? | Actual behavior                                                                   |
| -------------------------------- | --------------------- | --------------------------------------------------------------------------------- |
| Authentication                   | No                    | Inherited from the connected `MongoClient`                                        |
| Authorization                    | No                    | Success or failure comes from the server and the connected account                |
| Collection existence checks      | No                    | `create()` / `table()` just build indexes; `drop()` attempts the drop directly    |
| Input validation                 | No                    | `collectionName`, key specs, and options are forwarded with minimal normalization |
| Safe targeting of the correct DB | No                    | Inherited from shared `Mongo` / `Model` client and DB state                       |
| Transaction/session binding      | No                    | `Schema` exposes no session parameter                                             |
| Partial-failure prevention       | No                    | `build()` warns on failed indexes and continues                                   |
| Migration sandboxing             | No                    | `Migrator` dynamically imports and executes migration files                       |

> **Warning**
> `Schema` is a convenience layer for privileged operations. It is not a safety rail around them.

---

### **2. Destructive and Privileged Capabilities**

Even though the file is small, it can trigger meaningful database changes.

#### **Capability map**

| Surface                         | Underlying action                                                   | Operational impact                                                                                    | Built-in guardrails                                          |
| ------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `Schema.create(name, callback)` | Sequential `createIndex(...)` calls for queued definitions          | Can add indexes and possibly materialize a collection indirectly through lower layers/server behavior | None inside `Schema` beyond per-index warning logs           |
| `Schema.table(name, callback)`  | Same as `create()`                                                  | Can change collection indexing on an existing namespace                                               | None inside `Schema` beyond per-index warning logs           |
| `Schema.drop(name)`             | `Mongo.collection(name).drop()`                                     | Can remove an entire collection                                                                       | Only swallows errors whose message contains `"ns not found"` |
| `Migrator.run()`                | Dynamically imports migration files and calls `await instance.up()` | Executes arbitrary migration code and then records the migration                                      | No sandbox or signature check                                |

#### **Important operational consequence**

A migration file is not limited to `Schema`. Once `Migrator` imports a file and instantiates its default export, that code can call any other RawMongo surface it imports.

> **Warning**
> Treat the migration directory as trusted executable code, not as data.

---

### **3. Trust Boundary: Migration Files Are Executed Code**

The migration runner is filesystem-driven and code-executing:

* it resolves `./database/migrations`
* reads `.js` files
* sorts them
* dynamically imports each one
* instantiates the default export
* calls `await instance.up()`

That means security for migration execution is mostly about **who can write files into that directory**.

#### **Practical implications**

| Risk area                 | Why it exists                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------ |
| Arbitrary code execution  | Migration files are imported and executed directly                                               |
| File tampering risk       | Any writable deployment path to `./database/migrations` becomes part of the trust boundary       |
| Over-broad privilege use  | Migration code runs using the connected database account                                         |
| Cross-module side effects | Migration files can call `Schema`, raw `Collection`, `Db`, `Mongo`, or anything else they import |

#### **Safer deployment posture**

| Recommendation                                                                     | Why it follows from the code                                    |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Restrict write access to the migrations directory                                  | Files in that directory are executable at runtime               |
| Review migration files like application code                                       | They are not declarative metadata; they are imported JavaScript |
| Use a dedicated migration credential when possible                                 | Migration code can create indexes and drop collections          |
| Run migrations in controlled deploy steps, not from arbitrary user-triggered paths | The runner is operationally powerful                            |

---

### **4. Credentials, Authentication, and Transport**

`Schema` itself accepts no credentials. It relies entirely on the already-connected `MongoClient`.

#### **How credentials actually enter the system**

`MongoClient.connect()`:

* parses the URL with `new URL(this.url)`
* extracts `username` and `password`
* reads `authSource` from query params, defaulting to `"admin"`
* passes credentials to the connection pool
* performs SCRAM-SHA-256 when credentials are present

#### **Credential and transport behavior**

| Surface                 | Actual code behavior                                                                     | Security implication                                                 |
| ----------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Username/password       | Read from the connection string URL                                                      | The URI is sensitive if it embeds credentials                        |
| `authSource`            | Query param, default `"admin"`                                                           | Authentication DB is implicit unless you set it                      |
| Authentication method   | SCRAM-SHA-256 in the pool/auth layer                                                     | `Schema` inherits the authenticated identity; it does not choose one |
| TLS                     | Enabled when `options.tls` is truthy or protocol is `mongodb+srv:`                       | Plain `mongodb://` without `tls` stays on the non-TLS socket path    |
| Legacy `authenticate()` | Throws `authenticate() is not supported. Provide auth credentials in connection string.` | Credentials are expected at connect time, not later                  |

#### **Auth-layer failure signals that can surface below `Schema`**

When authentication fails, lower layers can throw messages such as:

* `Auth Step 1 Failed: ...`
* `Auth Step 2 Failed: ...`
* `Auth Finalize Failed: ...`
* `Auth Handshake failed to complete.`
* `Server nonce does not match client nonce (MITM attack?)`
* `Server signature verification failed`

Those are not produced by `Schema` itself, but they are part of the security behavior of the stack `Schema` depends on.

> **Tip**
> Keep credentials in the connection string or other secret-managed configuration, and avoid printing the URI in logs. `Schema` does not redact it because `Schema` never sees it directly.

---

### **5. Targeting Safety: Shared Global Client and Database State**

This is the single most important operational safety issue for `Schema`.

`Schema.build()` does:

```js picker
const col = Mongo.collection(this.collectionName);
```

It does **not** pass `{ client, dbName }`.

That means `Schema` always resolves its target through the current shared `Mongo` state.

#### **Actual resolution order**

Inside `Mongo`:

| Resource      | Resolution order used by `Schema`            |
| ------------- | -------------------------------------------- |
| Client        | `Mongo._client` → `Model._client`            |
| Database name | `Mongo._dbName` → `Model._dbName` → `"test"` |

#### **Why this matters**

`MongoClient.connect()` mutates shared global ORM state:

* `Model.setClient(this)`
* `Mongo.setClient(this)`
* `Model._dbName = defaultDb`
* `Mongo.setDbName(defaultDb)`

So the connected client and default database are **process-level defaults**, not values carried inside a `Schema` instance.

#### **Targeting risk matrix**

| Risk                      | Why it exists                                                      | Consequence                                                      |
| ------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------- |
| Wrong database            | Fallback DB is `"test"` if no DB path/global DB name is set        | Indexes or drops can land in the wrong DB                        |
| Wrong client/cluster      | `MongoClient.connect()` overwrites shared `Mongo`/`Model` defaults | Later `Schema` calls can target a different client than expected |
| Cross-script interference | `Mongo.setDbName(...)` is global                                   | One script can retarget later schema work                        |
| Multi-client ambiguity    | `Schema` has no per-call client override                           | You cannot isolate one call without changing global state first  |

> **Warning**
> The last client to call `MongoClient.connect()` becomes the default client for later `Schema` calls unless you deliberately reset shared state.

#### **Migration runner nuance**

`Migrator` sets:

```js picker
this.db = client.db('test');
```

but `run()` does **not** use `this.db` for migration bookkeeping. It calls:

```js picker
await Mongo.table('migrations').pluck('migration');
await Mongo.table('migrations').insert(...)
```

So migration tracking also follows the shared global `Mongo` target, not the constructor field on `Migrator`.

#### **Safer pattern**

```js picker
import { MongoClient, Mongo, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://user:pass@127.0.0.1:27017/app', {
  tls: true
});

try {
  await client.connect();
  Mongo.setDbName('app');

  await Schema.table('users', (table) => {
    table.index('email', { unique: true, name: 'email_unique' });
  });
} finally {
  await client.close();
}
```

This does not make `Schema` per-call scoped, but it does make the active target explicit before the schema step runs.

---

### **6. Input Handling and Validation Boundaries**

`Schema` performs almost no protective validation.

#### **What is normalized**

Only one normalization rule exists inside `Blueprint.index()`:

* string input such as `'email'` becomes `{ email: 1 }`

Everything else is passed through with minimal handling.

#### **Validation boundary table**

| Input            | What `Schema` does                                   | What it does **not** do                                        |
| ---------------- | ---------------------------------------------------- | -------------------------------------------------------------- |
| `collectionName` | Passes it into `Mongo.collection(name)` or `.drop()` | Does not validate naming policy or environment safety          |
| `columns` string | Converts it to an ascending one-field key spec       | Does not validate that the field is appropriate or intended    |
| `columns` object | Stores and forwards it as the key spec               | Does not sanitize or deep-validate the structure               |
| `options` object | Stores and forwards it                               | Does not whitelist allowed fields                              |
| Callback         | Invokes it directly if truthy                        | Does not sandbox it, await it, or protect against side effects |

#### **Two safety consequences**

##### **1. Do not feed user-controlled input into `Schema`**

Because key specs and option objects are forwarded almost unchanged, `Schema` should not be driven from untrusted input.

##### **2. Do not mutate queued objects later**

`Blueprint.index()` stores references:

```js picker
this.indexes.push({ key, options });
```

So later mutation changes what `build()` will actually send.

```js picker
const key = { created_at: -1 };
const options = { name: 'created_at_desc' };

table.index(key, options);

// Later mutation changes the queued definition
key.tenant_id = 1;
options.unique = true;
```

> **Warning**
> Treat key specs and option objects as immutable once you pass them to `table.index(...)`.

#### **What `Schema` is not**

| Misread                                                     | Reality                                                   |
| ----------------------------------------------------------- | --------------------------------------------------------- |
| `string('field')` defines a field                           | No, it only returns a helper for `.index()` / `.unique()` |
| `Schema` validates document shape                           | No, document validation belongs elsewhere                 |
| `Schema` protects you from unsafe collection names or specs | No, it assumes the caller is trusted                      |

---

### **7. Logging and Information Disclosure**

`Schema` logs only two things during index creation:

#### **Success path**

```text picker
└─ Indexed <collection>: <JSON key>
```

#### **Failure path**

```text picker
⚠️ Failed index on <collection>: <error message>
```

#### **What this exposes**

| Logged surface  | Exposure level         | Notes                                                |
| --------------- | ---------------------- | ---------------------------------------------------- |
| Collection name | Visible                | Included in both success and failure output          |
| Index key spec  | Visible                | Serialized with `JSON.stringify(idx.key)` on success |
| Error message   | Visible                | Whatever `e.message` contains on failure             |
| Credentials     | Not logged by `Schema` | `Schema` never receives them directly                |
| Document values | Not logged by `Schema` | This module manages indexes and drops, not documents |

#### **Why this still matters**

Even though `Schema` does not log secrets directly, logs can still reveal:

* internal collection names
* field names used for indexing
* server-side error messages
* environment-specific namespace details

> **Tip**
> If field names or namespace names are sensitive in your environment, treat `Schema` logs as operational data and route them accordingly.

#### **No redaction layer**

There is no structured logger, no masking function, and no redaction pass in `schema.js`. What gets written to `console.log(...)` and `console.warn(...)` is the final output from this module.

---

### **8. Partial Success, Non-Atomic Execution, and Rollback Boundaries**

This is the module’s biggest safety tradeoff.

#### **Per-index failure is non-fatal to the build loop**

`Blueprint.build()` wraps each `createIndex(...)` call in its own `try/catch`:

* success logs and continues
* failure warns and continues

That means a single `Schema.table(...)` can leave the collection in a **partially applied** state.

#### **Non-atomic behavior matrix**

| Behavior                                      | Confirmed effect                                            | Safety consequence                                                                            |
| --------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Per-index warning and continue                | Later queued indexes still run                              | You can end up with some indexes created and others missing                                   |
| No session parameter on `Schema`              | You cannot attach `options.session` from this API           | `Schema` does not provide a path to bind the whole operation set to a caller-supplied session |
| No transaction API on `Schema`                | `create()` / `table()` / `drop()` are command wrappers only | There is no atomic “all-or-nothing” contract at this layer                                    |
| `Schema.drop()` ignores only `"ns not found"` | Other failures still reject                                 | Rollback code is tolerant only for one narrow case                                            |
| No verification step                          | `Schema` resolves `void`                                    | Success must be checked separately if correctness matters                                     |

#### **Interaction with `Migrator`**

`Migrator.run()` records a migration **after** `await instance.up()` resolves.

So if `instance.up()` uses `Schema`, and `Schema.build()` only warns on one failed index, `up()` can still resolve. In that case, `Migrator` can still insert the migration filename into the `migrations` collection.

> **Warning**
> A recorded migration does not, by itself, prove that every index declared inside it was created successfully.

#### **Safer operational pattern**

```js picker
import { Mongo, Schema } from '#rawmongo';

await Schema.table('users', (table) => {
  table.index('email', { unique: true, name: 'email_unique' });
});

const indexes = await Mongo.collection('users').listIndexes();
const names = indexes.map(i => i.name);

if (!names.includes('email_unique')) {
  throw new Error('Migration verification failed: email_unique was not created');
}
```

This is the simplest reliable way to turn `Schema`’s best-effort behavior into a stricter migration contract.

---

### **9. Hardening Checklist**

#### **Deployment and runtime guardrails**

| Control                                  | Why it matters for `Schema`                                             | Recommended practice                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Explicit database target                 | `Schema` inherits shared `Mongo` DB state and can fall back to `"test"` | Put the DB in the URI path and/or call `Mongo.setDbName(...)` explicitly |
| Dedicated migration credentials          | Migration files can create indexes and drop collections                 | Use a DB user with only the privileges required for migration work       |
| TLS where appropriate                    | Plain `mongodb://` without `tls` uses the non-TLS socket path           | Set `options.tls: true` or use an appropriate secure connection mode     |
| Trusted migration directory              | `Migrator` dynamically imports `.js` files from disk                    | Restrict write access and review migration files as code                 |
| Synchronous callbacks                    | `Schema` does not await the callback                                    | Precompute values before entering the callback                           |
| Explicit index names                     | Otherwise lower layers auto-generate names                              | Use `name` for operationally important indexes                           |
| Post-run verification                    | `Schema` resolves even after warned index failures                      | Check `listIndexes()` in important migrations                            |
| Avoid user-driven schema specs           | `Schema` does not sanitize or validate admin inputs                     | Keep collection names, keys, and options under application control       |
| Immutable key/options objects            | `Blueprint` stores references                                           | Do not mutate queued objects after `table.index(...)`                    |
| Explicit collection creation when needed | `Schema.create()` does not call `createCollection()`                    | Use `db.createCollection(...)` first when materialization itself matters |

---

### **10. Summary**

`schema.js` is secure only to the extent that the rest of its environment is secure. The module itself is intentionally small and therefore intentionally trusting:

* it trusts the connected client
* it trusts the shared global `Mongo` target
* it trusts the callback code
* it trusts the migration files it imports
* it trusts the caller to verify results when partial success would be unsafe

The main risks are not hidden implementation bugs; they are **scope and targeting risks**:

* wrong database because of shared global state
* over-broad authority because migration code is executable
* silent partial index application because failures are warned and skipped
* destructive collection removal through `drop()`
* no built-in validation or session scoping at the `Schema` layer

Used with explicit DB targeting, trusted migration code, least-privilege credentials, and post-run verification, `Schema` is a practical tooling layer. Used casually, it is easy to aim at the wrong namespace or accept a partially applied migration as “successful.”


