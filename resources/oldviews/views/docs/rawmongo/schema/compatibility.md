---
title: Compatibility
description: CHAPTER 10 — Compatibility, Runtime Assumptions, and Deployment Constraints
section: rawmongo-schema
docPath: rawmongo/schema
category: Compatibility
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`schema.js` is small, but its real compatibility envelope is defined by the surrounding RawMongo stack. In practice, `Schema` assumes a modern Node-based runtime, a connected RawMongo `MongoClient`, a MongoDB server that speaks the command/protocol features used by this driver, and—when used through `Migrator`—local filesystem access plus ESM-compatible migration files. This chapter separates what the code clearly supports from what is only partially implemented or not shown.

### **1. Compatibility Snapshot**

#### **Environment and platform matrix**

| Surface                                      | Status                      | What the code proves                                                                                                                       | Practical meaning                                                             |
| -------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Node.js server or CLI runtime                | ✅ Confirmed                 | The stack uses `node:events`, `node:net`, `node:tls`, `node:crypto`, `node:buffer`, `fs`, `path`, `process`, `URL`, and dynamic `import()` | This is the primary target runtime                                            |
| Browser runtime                              | ❌ Not compatible as written | RawMongo’s connection and migration layers depend on TCP/TLS sockets and Node filesystem APIs                                              | `Schema` is not a browser-facing module                                       |
| Edge/worker runtime without Node socket APIs | ❌ Not compatible as written | The driver path requires `net`/`tls` sockets                                                                                               | Edge-style runtimes without Node networking cannot run this stack directly    |
| ESM module system                            | ✅ Confirmed                 | All files use `import` / `export`; `Migrator` uses dynamic `import()`                                                                      | A working ESM loader is assumed                                               |
| CommonJS-only runtime                        | ⚠️ Needs adaptation         | No `require()` / `module.exports` entrypoint is shown for this module graph                                                                | Direct use in a CJS-only environment is not proven                            |
| Modern MongoDB command/protocol path         | ✅ Required by code          | The driver handshakes with `hello` and only decodes `OP_MSG` (`2013`)                                                                      | The server must support that command/protocol path                            |
| Legacy MongoDB wire/protocol fallback        | ❌ Not shown                 | There is no fallback to older opcodes or legacy handshake flow                                                                             | Older server compatibility is not established                                 |
| SCRAM-SHA-256 authentication                 | ✅ Confirmed                 | The visible auth implementation is `ScramSHA256` only                                                                                      | Credentialed connections rely on SCRAM-SHA-256                                |
| Alternate auth mechanisms                    | ⚠️ Needs verification       | No other auth mechanism implementation is visible                                                                                          | Non-SCRAM-SHA-256 auth is not documented by this code                         |
| Single-endpoint connection URI               | ✅ Confirmed                 | `MongoClient.connect()` extracts one `hostname` and one `port` from the parsed URL                                                         | The fully proven path is one host, one port                                   |
| Multi-host seed list / topology discovery    | ⚠️ Needs verification       | No visible parsing of multiple hosts or topology discovery logic                                                                           | Replica-set seed-list behavior is not proven here                             |
| `mongodb+srv:` full SRV/TXT semantics        | ⚠️ Needs verification       | The scheme toggles TLS, but no DNS SRV/TXT lookup logic is shown                                                                           | Treat `mongodb+srv:` support as partial in this snapshot                      |
| RawNode package-root import path             | ✅ Confirmed assumption      | `index.js` re-exports `Schema` and imports other RawNode modules and `#bson`                                                               | The public entrypoint assumes the broader project/package layout is available |

> **Warning**
> `Schema` itself looks simple, but the runtime contract is inherited from the full RawMongo driver stack. Compatibility questions usually come from that lower layer, not from `schema.js` alone.

---

### **2. JavaScript and Node Runtime Assumptions**

The supplied source expects a relatively modern JavaScript runtime with Node-specific capabilities.

#### **Language/runtime feature assumptions**

| Feature                             | Where it appears                        | Why it matters                                                        |
| ----------------------------------- | --------------------------------------- | --------------------------------------------------------------------- |
| ESM syntax                          | All visible modules                     | The source is authored as ES modules, not CommonJS                    |
| Dynamic `import()`                  | `Migrator.run()`                        | Migration files are loaded through ESM import at runtime              |
| Static class fields                 | `Mongo`, `Model`                        | Shared defaults such as `_client` and `_dbName` are stored on classes |
| `node:` builtin specifiers          | `mongo_client.js`, `pool.js`, `auth.js` | The code expects Node’s builtin module namespace                      |
| `URL` parsing                       | `MongoClient.connect()`                 | Connection strings are parsed with the WHATWG `URL` API               |
| `process.platform` / `process.arch` | Handshake metadata in `pool.js`         | Runtime process metadata is included in the `hello` client document   |
| `Buffer` APIs                       | `auth.js`, `protocol.js`, `pool.js`     | BSON/protocol/auth paths assume Node buffer semantics                 |
| EventEmitter                        | `MongoClient`, pool/connection layers   | Connection errors and close events are emitted through Node events    |

#### **What the code does not specify**

| Item                         | Status                | Meaning                                                                      |
| ---------------------------- | --------------------- | ---------------------------------------------------------------------------- |
| Exact Node version floor     | ⚠️ Needs verification | No `engines` field or version constraint is shown in the supplied source set |
| Transpilation target         | ⚠️ Needs verification | No Babel/TypeScript/transpile layer is shown                                 |
| CommonJS compatibility layer | ❌ Not shown           | The visible source is ESM-first                                              |

> **Note**
> The safest assumption is **modern Node with native ESM support**. The code does not advertise a broader runtime matrix.

---

### **3. Server-Only Shape of the Module**

`Schema` is a tooling/admin surface that depends on a server-side database client. The module itself does not import `fs` or `net`, but its execution path always reaches code that does.

#### **Direct `Schema` usage vs `Schema` through `Migrator`**

| Usage path                                  | Requires sockets        | Requires filesystem | Requires ESM | Notes                                                                         |
| ------------------------------------------- | ----------------------- | ------------------- | ------------ | ----------------------------------------------------------------------------- |
| `Schema` called directly from a Node script | Yes                     | No                  | Yes          | You need a connected `MongoClient`, but not the migration runner              |
| `Schema` called through `Migrator`          | Yes                     | Yes                 | Yes          | Migration discovery uses `fs`, `path`, and dynamic `import()`                 |
| Package-root import of RawMongo             | Yes, for actual DB work | Not always          | Yes          | The public root module also imports other project modules outside `schema.js` |

#### **Why this matters operationally**

A browser bundle might be able to parse `schema.js` itself, but it cannot run the real path that `Schema` depends on:

* the client connects through Node TCP/TLS sockets
* authentication uses Node crypto/buffer primitives
* migration loading uses filesystem access

So the correct mental model is not “utility library that happens to talk to MongoDB.” It is “server-side RawMongo tooling surface.”

---

### **4. Packaging and Import-Resolution Assumptions**

The public API for `Schema` is the RawMongo package/root entrypoint, not the internal file path.

#### **Public import path**

```js picker
import { MongoClient, Schema } from '#rawmongo';
```

That is the stable public shape exposed by `index.js`.

#### **Why root import has a wider dependency surface**

`index.js` does more than re-export `Schema`. It also imports or re-exports:

* `#bson`
* cache modules
* redis modules
* jwt/auth modules
* session modules
* GridFS exports
* the core driver and ORM stack

That means a root-level import assumes the broader RawNode package layout resolves correctly, even if your immediate code only uses `Schema`.

#### **Import-path compatibility table**

| Import style                              | Status       | Assumptions                                                                            |
| ----------------------------------------- | ------------ | -------------------------------------------------------------------------------------- |
| Package/root export of `Schema`           | ✅ Public     | Full RawNode/RawMongo module graph resolves                                            |
| Internal file-path import of `schema.js`  | ⚠️ Internal  | Narrower dependency surface, but not the documented stable public API                  |
| Root import without `#bson` alias support | ❌ Not proven | `index.js`, `protocol.js`, and `mongo_client.js` depend on `#bson` resolving correctly |

#### **Important packaging assumption**

The `#bson` import is a package-import alias, not a relative file path. That means runtime/package configuration must exist to resolve it. That configuration is not shown in the supplied files, so it is a **required packaging assumption**.

> **Warning**
> If you import through the public root entrypoint, you are depending on the entire exported package graph, not just `schema.js`.

---

### **5. MongoDB Server and Protocol Compatibility**

`Schema` delegates index/drop work to `Collection`, `Db`, and `MongoClient`, so server compatibility is really driver compatibility.

#### **What the lower layer requires**

| Capability              | Status      | Evidence in code                                                              | Meaning for `Schema`                                                            |
| ----------------------- | ----------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `hello` handshake       | ✅ Confirmed | `Connection.handshake()` sends `{ hello: 1, $db: 'admin', ... }`              | Server must support `hello`                                                     |
| `OP_MSG` protocol       | ✅ Confirmed | `WireProtocol.decodeFromReader()` throws for anything except opcode `2013`    | The server must speak `OP_MSG`                                                  |
| `createIndexes` command | ✅ Confirmed | `Db.createIndexes()` issues `{ createIndexes: collectionName, indexes: ... }` | Index creation depends on this command path                                     |
| `listIndexes` command   | ✅ Confirmed | `Db.listIndexes()` issues `{ listIndexes: collectionName }`                   | Post-run verification uses this command                                         |
| `drop` command          | ✅ Confirmed | `Db.dropCollection()` issues `{ drop: name }`                                 | `Schema.drop()` depends on server-side `drop` behavior                          |
| SCRAM-SHA-256 auth      | ✅ Confirmed | `ScramSHA256.execute()` is the visible auth implementation                    | Authenticated `Schema` work depends on this mechanism when credentials are used |
| Legacy auth fallback    | ❌ Not shown | No alternate mechanism selection is implemented here                          | Compatibility with other auth mechanisms is not proven                          |
| Legacy opcode fallback  | ❌ Not shown | No alternate wire-protocol decoder path is visible                            | Older server/proxy compatibility is not established                             |

#### **Operational implication**

The code is clearly designed for a modern command-driven MongoDB conversation. It is not a “best effort against every server generation” implementation.

#### **A small but real compatibility nuance**

`Schema.drop()` ignores missing collections only when the thrown message includes:

```text picker
ns not found
```

That means its rollback-friendly behavior depends on lower-layer error text containing that substring.

| Behavior                                  | Compatibility implication                                                                           |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Message-based missing-namespace detection | If lower layers return different wording, `Schema.drop()` may rethrow instead of silently returning |
| No code-based error discrimination        | The module does not use a structured server error code at this layer                                |

> **Warning**
> The missing-collection tolerance in `Schema.drop()` is compatible with the current visible error-string assumption, not with a formally typed error contract.

---

### **6. Connection-String and Topology Assumptions**

`Schema` does not parse connection strings itself, but its real-world compatibility depends on what `MongoClient.connect()` supports.

#### **What `MongoClient.connect()` clearly does**

It parses the URI with `new URL(this.url)` and extracts:

* one `hostname`
* one `port` or a default of `27017`
* `username`
* `password`
* `authSource`
* `minPoolSize`
* `maxPoolSize`
* whether TLS should be enabled

#### **Proven connection shapes**

| Connection shape                                                   | Status      | What the code proves                                |
| ------------------------------------------------------------------ | ----------- | --------------------------------------------------- |
| `mongodb://127.0.0.1:27017/app`                                    | ✅ Confirmed | Host, port, and default DB path are parsed directly |
| `mongodb://user:pass@127.0.0.1:27017/app?authSource=admin`         | ✅ Confirmed | Username, password, and `authSource` are extracted  |
| `mongodb://127.0.0.1:27017/app?minPoolSize=1&maxPoolSize=10`       | ✅ Confirmed | Pool sizes are read from query params               |
| `mongodb://127.0.0.1:27017/app` with `{ tls: true }` client option | ✅ Confirmed | Explicit TLS option is passed into the pool         |

#### **Partially implemented or not-shown connection shapes**

| Connection shape                                             | Status                | Why                                                                                     |
| ------------------------------------------------------------ | --------------------- | --------------------------------------------------------------------------------------- |
| `mongodb+srv://cluster.example.com/app`                      | ⚠️ Needs verification | The scheme turns on TLS, but no DNS SRV/TXT lookup logic is visible                     |
| Multi-host seed-list URI such as `mongodb://host1,host2/app` | ⚠️ Needs verification | The code extracts a single `hostname` and a single `port`; no host-list parser is shown |
| Replica-set / topology discovery features                    | ⚠️ Needs verification | No topology manager or replica-set selection logic is visible in the supplied files     |
| Unix domain socket URIs                                      | ⚠️ Needs verification | The visible connect path expects host/port sockets                                      |
| Advanced TLS configuration (custom CA/cert/key handling)     | ⚠️ Needs verification | The pool toggles TLS, but no richer TLS option mapping is shown here                    |

#### **Most conservative deployment guidance**

The narrowest, fully proven path is a standard single-endpoint `mongodb://host:port/db` URI.

> **Tip**
> Use a conventional single-host `mongodb://` URI unless you have separately validated more advanced connection-topology behavior in your own environment.

---

### **7. Architectural Assumptions Inside RawMongo**

`Schema` is not a per-client or per-request object. It always resolves work through shared RawMongo state.

#### **Shared-state assumption**

`Schema.build()` calls:

```js picker
Mongo.collection(this.collectionName)
```

without passing `{ client, dbName }`.

That means the effective client and database come from shared defaults:

| Resource      | Resolution order used by `Schema`            |
| ------------- | -------------------------------------------- |
| Client        | `Mongo._client` → `Model._client`            |
| Database name | `Mongo._dbName` → `Model._dbName` → `"test"` |

#### **What this architecture fits best**

| Application shape                             | Fit           | Why                                                                          |
| --------------------------------------------- | ------------- | ---------------------------------------------------------------------------- |
| One connected client per process              | ✅ Good fit    | Shared defaults stay predictable                                             |
| One active default database per process       | ✅ Good fit    | `Schema` naturally follows the configured default DB                         |
| Multi-client same-process routing             | ⚠️ Needs care | `Schema` has no per-call client override                                     |
| Multi-tenant same-process DB switching        | ⚠️ Needs care | `Schema` has no per-call `dbName` override                                   |
| Request-by-request retargeting of schema work | ❌ Poor fit    | Global mutable defaults are the wrong abstraction for isolated request scope |

#### **Practical meaning**

`Schema` is most compatible with:

* migration scripts
* deployment-time tooling
* controlled admin/setup tasks
* application startup tasks in a single-client process

It is least compatible with architectures that need strict per-request isolation of client and database context.

> **Warning**
> Compatibility here is not just about “can it run.” It is also about whether the module’s global-state model matches your application shape.

---

### **8. Migration-Runner Assumptions**

When `Schema` is used through `Migrator`, additional compatibility rules apply.

#### **`Migrator` runtime contract**

| Requirement                               | Status                              | What the code expects                                                               |
| ----------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------- |
| Local filesystem access                   | ✅ Confirmed                         | `fs.existsSync`, `fs.mkdirSync`, `fs.readdirSync` are used                          |
| Working directory-relative migration path | ✅ Confirmed                         | Migrations live under `./database/migrations` relative to process working directory |
| `.js` migration files                     | ✅ Confirmed                         | Only files ending in `.js` are loaded                                               |
| ESM-compatible dynamic import             | ✅ Confirmed                         | Each file is loaded with `await import(...)`                                        |
| Default export class                      | ✅ Confirmed                         | `const MigrationClass = module.default; const instance = new MigrationClass();`     |
| `up()` method                             | ✅ Confirmed                         | `await instance.up()` is called                                                     |
| `down()` execution                        | ❌ Not implemented in current runner | `run()` never calls `down()`                                                        |
| Rollback orchestration                    | ❌ Not implemented in current runner | This snapshot provides forward migration only                                       |

#### **Implication for migration-file authoring**

A migration file compatible with this runner should look like this:

```js picker
export default class AddUserIndexes {
  async up() {
    // schema work
  }
}
```

Anything outside that shape may work only if it still satisfies the dynamic-import plus `default`-export expectation.

> **Note**
> `Schema` itself does not require filesystem access. This compatibility constraint belongs to the `Migrator` integration path.

---

### **9. Deployment Constraints and Safe Defaults**

The code suggests a small set of defaults that are the most portable and least surprising.

#### **Recommended deployment baseline**

| Check                                                                        | Why it matters                                               |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Use a modern Node ESM runtime                                                | The visible source is ESM-first and Node-specific            |
| Prefer a standard `mongodb://host:port/db` URI                               | This is the clearest fully proven connection path            |
| Connect the client before any `Schema` call                                  | `Schema` depends on shared `Mongo` client state              |
| Set the intended DB in the URI path or with `Mongo.setDbName(...)`           | Otherwise the fallback database can be `"test"`              |
| Keep `Schema` callbacks synchronous                                          | The callback is invoked but not awaited                      |
| Import through the public root only when the full package graph is available | `index.js` depends on additional RawNode modules and `#bson` |
| Verify indexes after critical migrations                                     | `Schema` is best-effort during per-index creation            |

#### **Minimum proven runtime shape**

```js picker
import { MongoClient, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  await Schema.table('users', (table) => {
    table.index('email', { unique: true, name: 'email_unique' });
  });
} finally {
  await client.close();
}
```

This example fits every compatibility assumption proven by the code:

* Node ESM runtime
* single-host `mongodb://` URI
* connected `MongoClient`
* shared default DB from URI path
* synchronous `Schema` callback

---

### **10. Summary**

`schema.js` is compatible with a **specific** environment, not a broad one:

* modern Node runtime
* ESM loader
* live RawMongo client
* command-capable MongoDB server using `hello` and `OP_MSG`
* SCRAM-SHA-256 when auth is used
* single-process shared client/DB defaults
* local filesystem access when `Migrator` is involved

The most important constraints are not hidden inside `Schema` itself. They come from the surrounding stack:

* package-root imports assume the broader RawNode module graph and `#bson` alias resolution
* connection handling is clearly single-endpoint in the visible code
* `mongodb+srv:` is only partially evidenced
* multi-client/per-request isolation is a poor match because `Schema` always resolves through shared global state
* migration execution assumes ESM `.js` files with a default-export class and an `up()` method

Used in that intended environment, `Schema` is a clean deployment-time facade. Outside that environment, compatibility should be treated as something to validate explicitly rather than assume.


