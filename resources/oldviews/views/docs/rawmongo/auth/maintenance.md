---
title: Maintenance Guide
description: CHAPTER 9 — Maintenance Guide, Naming Boundaries, and Regression Checklist
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/maintenance
category: Maintenance Guide
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Chapter Scope**

This chapter is for maintainers. It explains which parts of the current authentication behavior are safe to refactor, which parts are effectively contract-level behavior because other modules depend on them, and where RawMongo uses similar authentication names for different things. That distinction matters here because the real MongoDB login path is `ScramSHA256.execute(...)`, but RawMongo also exposes a package-root `authenticate` symbol from JWT middleware and keeps a `Db.authenticate()` compatibility stub that always throws. Those are three different surfaces with three different meanings (`auth.js`:12-164; `index.js`:40-42; `db.js`:223-227).

---

### **2. Authentication Names in RawMongo Are Easy to Confuse**

#### **2.1 Name boundary table**

| Surface                                        | Location                    | What it actually does                                               | Stable?                                                              |
| ---------------------------------------------- | --------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `ScramSHA256.execute(connection, credentials)` | `src/rawmongo/core/auth.js` | Runs MongoDB SCRAM-SHA-256 handshake over `connection.command(...)` | ⚠️ Internal driver-facing                                            |
| `Db.authenticate()`                            | `src/rawmongo/driver/db.js` | Throws and tells callers to use connection-string credentials       | ⚠️ Compatibility stub                                                |
| `authenticate`                                 | `src/rawmongo/index.js`     | Re-export of JWT middleware auth helper                             | ✅ Package-root export, but unrelated to MongoDB connection handshake |

The distinction is explicit in code. `auth.js` exports `ScramSHA256`, whose `execute(...)` method performs `saslStart`, `saslContinue`, proof derivation, and optional signature verification (`auth.js`:22-117). By contrast, `Db.authenticate()` throws `authenticate() is not supported. Provide auth credentials in connection string.` (`db.js`:225-226). Separately, the package root exports `authenticate` from `../jwt/middleware/auth.js`, which is a web/security middleware export, not a database login API (`index.js`:40-42).

> **Warning**
> Do not document package-root `authenticate` as if it were a MongoDB driver login method. In the current codebase, it is not.

#### **2.2 Why this matters for maintainers**

Changing any one of these names affects documentation clarity, upgrade safety, and user expectations. The current layout tells a consistent story:

* connection authentication happens during socket bootstrap
* JWT middleware authentication is a separate package concern
* database-level `authenticate()` is intentionally unsupported in this driver shape

That story is visible across `mongo_client.js`, `pool.js`, `auth.js`, `db.js`, and `index.js` (`mongo_client.js`:36-89; `pool.js`:89-121; `db.js`:223-227; `index.js`:17-42).

---

### **3. What Is Safe to Refactor vs What Is Behaviorally Sensitive**

#### **3.1 Low-risk internal refactors**

These areas are internal enough that you can usually refactor them without changing the driver contract, as long as input/output behavior stays the same.

| Area                                                                             | Why it is lower risk                                          | Keep this unchanged                             |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------- |
| Local variable names inside `execute(...)`                                       | Not externally visible                                        | Final command documents and thrown errors       |
| Helper implementation structure in `_hi`, `_hmac`, `_h`, `_xor`, `_parsePayload` | Helper names are internal-style and not package-root exported | Digest choices, returned types, parsing results |
| Comment wording                                                                  | Documentation-only                                            | Real command flow                               |

The helper methods are underscore-prefixed and exist to support `execute(...)`, not to define a separate public subsystem (`auth.js`:124-163).

#### **3.2 Medium-risk refactors**

These look local, but they directly shape SCRAM messages or reply interpretation.

| Area                          | Why it is sensitive                             | Current behavior to preserve                                                |
| ----------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------- |
| Client-first payload assembly | Affects server challenge parsing and nonce flow | `n,,${clientFirstMessageBare}` with `n=${username},r=${nonce}`              |
| Auth-message construction     | Drives proof and server-signature derivation    | `${clientFirstMessageBare},${serverFirstMessage},${clientFinalMessageBare}` |
| `$db` fallback logic          | Affects which database authenticates the user   | <code>db &#124;&#124; 'admin'</code>                                        |
| Final payload handling        | Affects mutual-auth verification behavior       | Parse `res2.payload`, optionally send third `saslContinue`                  |
Those behaviors are directly encoded in `auth.js` (`auth.js`:30-39, 70-84, 94-116).

#### **3.3 High-risk refactors**

These change how the rest of RawMongo reaches auth or interprets auth success.

| Area                                      | Why it is high risk                                           | Dependent code    |
| ----------------------------------------- | ------------------------------------------------------------- | ----------------- |
| `Connection.handshake()` order            | Auth currently runs only after `hello` succeeds               | `pool.js`         |
| `MongoClient.connect()` credential gating | Auth only turns on when both username and password are truthy | `mongo_client.js` |
| Package-root export surface               | `ScramSHA256` is intentionally absent from `index.js`         | `index.js`        |
| `Db.authenticate()` semantics             | Currently a hard error that points users to URI credentials   | `db.js`           |
| ORM setup order in `connect()`            | ORM globals are set only after pool bootstrap succeeds        | `mongo_client.js` |

These are not “just local refactors.” They affect connection startup, docs, and package API semantics (`mongo_client.js`:47-89; `pool.js`:89-121; `index.js`:17-71; `db.js`:223-227).

---

### **4. Behavioral Invariants Worth Preserving**

#### **4.1 Invariant table**

| Invariant                                                         | Where enforced now                                 | Why it matters                                          |
| ----------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------- |
| `hello` happens before SCRAM auth                                 | `Connection.handshake()`                           | Keeps connection bootstrap ordered and predictable      |
| One fresh `ScramSHA256` per connection handshake                  | `new ScramSHA256()` inside `handshake()`           | Keeps nonce lifetime aligned to one physical connection |
| Connection-string auth, not db-level login, is the supported path | `MongoClient.connect()` + `Db.authenticate()` stub | Matches the driver’s bootstrap design                   |
| `execute(...)` returns no auth object                             | `auth.js`                                          | Success is promise resolution only                      |
| `auth.js` does not own cleanup                                    | `Connection.destroy()` owns socket/request cleanup | Avoids hidden resource ownership                        |
| Auth database defaults to `admin`                                 | URL parsing and SCRAM commands                     | Keeps default path consistent across layers             |
| `ScramSHA256` is not package-root exported                        | `index.js`                                         | Preserves internal-vs-public boundary                   |

#### **4.2 Why each invariant exists**

##### **`hello` first, auth second**

`Connection.handshake()` sends `hello`, checks `response.ok`, updates `_maxMessageSizeBytes` from the server reply when available, and only then performs authentication when `this.options.auth` exists (`pool.js`:89-121). If you move auth before `hello`, you are not just refactoring; you are changing the startup protocol sequence.

##### **Fresh auth instance per socket**

`handshake()` constructs `const auth = new ScramSHA256();` each time a connection authenticates (`pool.js`:109-118). That matters because the class stores `this.nonce` in the constructor and does not regenerate it during `execute(...)` (`auth.js`:13-15, 22-23). Reusing one instance across unrelated handshakes would change current nonce lifetime semantics.

##### **Connection-string credentials are the supported model**

`MongoClient.connect()` parses URL credentials, reads `authSource`, and passes `auth: (username && password) ? { username, password } : null` into the pool (`mongo_client.js`:47-68). `Db.authenticate()` then explicitly throws and tells callers to provide auth credentials in the connection string (`db.js`:223-227). That is a coherent design choice, not an accident.

##### **No resource ownership in `auth.js`**

`auth.js` only builds commands and awaits replies (`auth.js`:22-117). Socket teardown, pending-request rejection, and buffer cleanup live in `Connection.destroy()` (`pool.js`:567-590). Keeping those responsibilities separate makes the auth worker disposable and testable.

##### **ORM setup only after successful pool bootstrap**

`MongoClient.connect()` waits for `await this.s.pool.connect();` and only after that calls `Model.setClient(this)`, `Mongo.setClient(this)`, and sets the default DB name (`mongo_client.js`:74-87). That means failed handshake/auth does not partially configure the ORM. Moving these lines earlier would change failure semantics for the whole higher-level stack.

> **Important**
> One of the easiest ways to accidentally change observable behavior is to move code in `MongoClient.connect()` without noticing that auth bootstrap currently finishes before ORM globals are wired.

---

### **5. Safe Extension Patterns**

#### **5.1 Tightening server-signature verification**

✅ Confirmed current behavior: `auth.js` computes `serverSignature`, parses `finalPayload` from `res2.payload`, optionally sends a third empty `saslContinue`, and only throws when `parsedFinal.v` exists and does not match the computed signature (`auth.js`:94-116).

If you want stricter mutual-auth enforcement, the smallest safe change surface is still inside `auth.js`, but it is a **behavior change**, not a neutral refactor. At minimum, you would need to decide all of the following:

| Decision point                               | Current behavior                         | Stricter alternative                  |
| -------------------------------------------- | ---------------------------------------- | ------------------------------------- |
| Is `v=` mandatory?                           | No                                       | Require `v=` to exist                 |
| Which payload is authoritative?              | `res2.payload` only                      | Parse later payloads too when present |
| What should happen on missing final payload? | Accept success if conversation completes | Throw explicit verification error     |

Because this changes runtime acceptance criteria, it must be documented as a security/compatibility change, not just a cleanup.

#### **5.2 Adding another auth mechanism**

Current code supports exactly one mechanism: `SCRAM-SHA-256` (`auth.js`:33-36). The current client path has no mechanism option in the URI parsing layer, and `Connection.handshake()` always constructs the same auth class (`mongo_client.js`:51-68; `pool.js`:108-118).

If you add another mechanism, there are at least three places to touch:

| File              | Why it must change                                         |
| ----------------- | ---------------------------------------------------------- |
| `auth.js`         | New mechanism implementation or selector                   |
| `pool.js`         | Handshake needs to choose which auth worker to instantiate |
| `mongo_client.js` | Caller-facing configuration must be plumbed in somehow     |

Without all three, you would only have a partial implementation.

#### **5.3 Adding stronger input validation**

The current code destructures `username`, `password`, and `db` and immediately interpolates `username` into the client-first message (`auth.js`:22-31). There is no module-local validation layer before payload construction or PBKDF2 derivation.

A validation change is generally safer than a mechanism change, but you still need to choose whether validation belongs in:

* `MongoClient.connect()` while parsing the URI
* `Connection.handshake()` before constructing the auth worker
* `ScramSHA256.execute(...)` before building the SCRAM messages

The narrowest and most local place is `execute(...)`, but adding new thrown errors there changes the method contract.

#### **5.4 Adding telemetry or observability**

`auth.js` does not emit events of its own. Its visible outputs are command side effects and thrown errors (`auth.js`:22-117). If you need observability, the least invasive pattern is to instrument around the transport boundary or connection/bootstrap layer, not to make `ScramSHA256` itself stateful or event-driven.

A safe rule here is:

> Add observations around `connection.command(...)` or around `Connection.handshake()` before adding new state, listeners, or emitters inside `auth.js`.

That preserves the class’s current role as a small per-handshake worker.

---

### **6. Regression Checklist**

#### **6.1 Minimum checks after any auth-related change**

| Change area                         | Minimum regression checks                                                          |
| ----------------------------------- | ---------------------------------------------------------------------------------- |
| `auth.js` payload logic             | Verify `saslStart` shape, `saslContinue` shape, and `$db` fallback                 |
| Nonce or proof generation           | Verify nonce mismatch still throws and happy-path auth still succeeds              |
| Final verification logic            | Verify both 2-step and 3-step SCRAM conversations                                  |
| `MongoClient.connect()` parsing     | Verify both credentials are still required to enable pool auth                     |
| `Connection.handshake()` sequencing | Verify `hello` still runs before auth                                              |
| Export surface                      | Verify `index.js` still does not expose `ScramSHA256` unless intentionally changed |
| Legacy db auth methods              | Verify `Db.authenticate()` still throws the documented compatibility error         |
| Connect-time startup order          | Verify ORM setup still happens only after successful `pool.connect()`              |

#### **6.2 Suggested test matrix**

These are the highest-value scenarios to pin if you maintain this module.

| Scenario                                                  | Expected result                               | Why it matters                              |
| --------------------------------------------------------- | --------------------------------------------- | ------------------------------------------- |
| Step 1 success, step 2 success, `done: true`              | `execute(...)` resolves                       | Normal happy path                           |
| Step 1 success, step 2 `done: false`, step 3 `done: true` | `execute(...)` resolves                       | Covers finalize branch                      |
| `res1.ok === 0`                                           | Throws `Auth Step 1 Failed: ...`              | Protects first failure gate                 |
| Returned nonce does not start with client nonce           | Throws MITM-style nonce error                 | Protects nonce continuity check             |
| `res2.ok === 0`                                           | Throws `Auth Step 2 Failed: ...`              | Protects proof-step failure gate            |
| `res3.ok === 0`                                           | Throws `Auth Finalize Failed: ...`            | Protects final ack gate                     |
| `res3.done === false`                                     | Throws `Auth Handshake failed to complete.`   | Protects incomplete conversation branch     |
| Final payload contains wrong `v=`                         | Throws `Server signature verification failed` | Protects conditional mutual-auth branch     |
| `db` omitted or falsy                                     | `$db` becomes `'admin'`                       | Protects current defaulting behavior        |
| URI has username only or password only                    | Pool auth remains `null`                      | Protects current client bootstrap semantics |

The current error texts and branch conditions are all visible in `auth.js` and `mongo_client.js` (`auth.js`:43-44, 57-59, 88, 100-116; `mongo_client.js`:47-68).

> **Tip**
> For auth-module tests, a fake `connection.command(...)` object is usually enough. You do not need a real socket to verify most of the state machine in `execute(...)`.

---

### **7. Maintainer Harness**

This is a compact harness for regression work. It is not part of RawMongo’s API; it is a safe way to test `auth.js` behavior in isolation.

```js picker
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from '#rawmongo';

export async function runAuthCase({
  firstReply,
  secondReply,
  thirdReply,
  credentials = { username: 'alice', password: 'secret', db: 'admin' }
} = {}) {
  const auth = new ScramSHA256();
  auth.nonce = 'fixed-client-nonce';

  const sent = [];
  let continueCount = 0;

  const connection = {
    async command(doc) {
      sent.push(doc);

      if (doc.saslStart === 1) {
        if (firstReply) return firstReply;

        const serverFirstMessage = [
          `r=${auth.nonce}-server`,
          `s=${Buffer.from('demo-salt').toString('base64')}`,
          'i=15000'
        ].join(',');

        return {
          ok: 1,
          done: false,
          conversationId: 1,
          payload: Buffer.from(serverFirstMessage).toString('base64')
        };
      }

      if (doc.saslContinue === 1) {
        continueCount += 1;

        if (continueCount === 1 && secondReply) return secondReply;
        if (continueCount === 2 && thirdReply) return thirdReply;

        return { ok: 1, done: true };
      }

      throw new Error('Unexpected command');
    }
  };

  try {
    await auth.execute(connection, credentials);
    return { ok: true, sent };
  } catch (error) {
    return { ok: false, error, sent };
  }
}
```

##### **Why this harness fits the real code**

* it uses one fresh `ScramSHA256` instance per run
* it overrides `nonce` only for deterministic testing
* it exercises the real `execute(connection, credentials)` contract
* it captures the exact SCRAM commands the module emits

That matches how the module is written in `auth.js` (`auth.js`:12-117).

---

### **8. What Not to Change Accidentally**

#### **8.1 Quick guardrail table**

| Do not change accidentally                                     | Why                                                                    |
| -------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `auth: (username && password) ? { username, password } : null` | It controls whether auth runs at all in normal client bootstrap        |
| `new ScramSHA256()` inside `handshake()`                       | It gives each physical connection a fresh nonce-bearing auth worker    |
| `await this.s.pool.connect()` before ORM wiring                | It prevents half-initialized global ORM state on failed connect/auth   |
| `Db.authenticate()` throwing behavior                          | It tells users the supported auth entry point is the connection string |
| Package-root export list                                       | It currently keeps `ScramSHA256` internal and avoids naming confusion  |

Each one of these is small in code but large in external effect (`mongo_client.js`:59-87; `pool.js`:108-118; `db.js`:225-226; `index.js`:17-42).

---

### **9. Summary**

The main maintenance lesson of `auth.js` is that its small size is deceptive. The file itself is compact, but it sits on a sensitive boundary shared by `MongoClient.connect()`, `Connection.handshake()`, `Db.authenticate()`, and the package-root export surface. The safest way to work on it is to preserve the current invariants:

* `hello` before SCRAM
* one auth instance per connection handshake
* connection-string credentials as the supported entry point
* no resource ownership in `auth.js`
* package-root separation between JWT `authenticate` and database login internals

Once those boundaries are clear, the module becomes straightforward to extend and much harder to accidentally break.
