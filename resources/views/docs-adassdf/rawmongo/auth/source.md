---
title: Source Truth
description: CHAPTER 10 — Source Truth: What the Comments Imply vs What the Code Guarantees
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/source
category: Source Truth
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Exists**

`auth.js` is small enough that it is tempting to document it from comments and headings alone. That would be a mistake.

This module contains several places where the comments are helpful, but the **executable behavior is narrower, more specific, or slightly different from what a casual reading might suggest**. For RawMongo documentation, the correct rule is:

> **Executable code wins over commentary.**

That matters especially in this file because `ScramSHA256` sits on the connection bootstrap boundary, and adjacent files add more auth-related names that can be confused with one another: `Connection.handshake()` invokes SCRAM during socket startup, `Db.authenticate()` is a compatibility stub that throws, and the package root exports an unrelated JWT middleware symbol named `authenticate` (`auth.js:22-117`; `pool.js:89-121`; `db.js:223-231`; `index.js:37-42`).

This chapter therefore documents the **source-truth reading** of the module: what is safe to say, what is unsafe to overstate, and which phrases future maintainers should avoid.

---

### **2. The Core Rule for This Module**

#### **2.1 What to trust first**

When documenting `auth.js`, trust this order:

| Priority | Source                          | Why                                                           |
| -------- | ------------------------------- | ------------------------------------------------------------- |
| 1        | Executable statements           | They define runtime behavior                                  |
| 2        | Thrown errors                   | They define visible failure behavior                          |
| 3        | Command documents built in code | They define the real protocol contract                        |
| 4        | Comments                        | Useful context, but not authoritative when narrower than code |
| 5        | High-level section names        | Helpful for navigation, but not proof of full behavior        |

That rule is especially important for:

* final server-signature verification
* auth enablement in the normal `MongoClient` path
* the meaning of “authenticate” elsewhere in the package
* whether auth happens during connection bootstrap or later (`auth.js:90-117`; `mongo_client.js:47-67`; `pool.js:108-118`; `db.js:225-226`; `index.js:40-42`)

#### **2.2 What this module actually proves**

✅ Confirmed from code:

* `ScramSHA256` is a **Node-only** class using `node:crypto` and `node:buffer` (`auth.js:5-6`)
* it generates one Base64 nonce in the constructor (`auth.js:13-15`)
* it performs SCRAM over `connection.command(...)` (`auth.js:22-117`)
* it is called from `Connection.handshake()` only when `this.options.auth` is truthy (`pool.js:108-119`)
* normal application code reaches that path through `MongoClient.connect()` when **both** URL username and password are truthy (`mongo_client.js:47-67`)

Anything broader than that should be stated carefully.

---

### **3. Comment-to-Code Audit Matrix**

This is the most important table in the chapter.

| Source area                                      | What the comment or heading suggests                  | What the code actually guarantees                                                                                                                                                     | Documentation-safe wording                                                                        |
| ------------------------------------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `auth.js` class header                           | “Pure Node.js implementation using built-in crypto.”  | Confirmed. Imports are only `node:crypto` and `node:buffer`.                                                                                                                          | “Node-only SCRAM worker implemented with built-in crypto primitives.”                             |
| Step 1 payload comment                           | “Binary payload”                                      | The command field is assigned a **Base64 string**, produced by converting a Buffer to `.toString('base64')` (`auth.js:33-38`).                                                        | “Base64-encoded SCRAM payload string.”                                                            |
| `res1.done` comment                              | “Should not happen for SCRAM, but handled for safety” | The branch is real. If `res1.done` is true, `execute(...)` returns immediately (`auth.js:43-44`).                                                                                     | “Includes an early-success branch if the first reply already completes the conversation.”         |
| Step 4 heading                                   | “Verify Server Signature (Mutual Auth)”               | Verification is **conditional**, not absolute. It compares only when `parsedFinal.v` exists (`auth.js:112-116`).                                                                      | “Performs optional server-signature comparison when `v=` is present in the parsed final payload.” |
| Final-payload comment                            | “Server might send `v=signature`”                     | `finalPayload` is populated only from `res2.payload`; later `res3.payload` is not re-parsed in this file (`auth.js:94-116`).                                                          | “Parses final verification data from `res2.payload` in the current implementation.”               |
| Pool handshake comment                           | “Performs authentication if needed”                   | “Needed” means `this.options.auth` is truthy (`pool.js:108-119`). In the default client path, that only happens when both username and password are truthy (`mongo_client.js:47-67`). | “Bootstrap auth runs only when pool auth was configured.”                                         |
| `Db.authenticate()` comments                     | “Deprecated / compat”                                 | The method is not functional. It always throws with a connection-string guidance message (`db.js:223-227`).                                                                           | “Unsupported compatibility stub; modern auth is connection-string and handshake based.”           |
| Package-root “Authentication & Security” section | Suggests package-level auth exports                   | The exported `authenticate` there is JWT middleware, not MongoDB connection auth (`index.js:37-42`).                                                                                  | “Package root exports JWT auth middleware separately from MongoDB connection authentication.”     |

> **Warning**
> The single biggest documentation trap in this module is writing “RawMongo always verifies the server’s final SCRAM signature.” The code does **not** prove that statement as written.

---

### **4. The Most Important Source-Truth Corrections**

#### **4.1 “Binary payload” does not mean the command field is a Buffer**

In Step 1, the code builds:

```js picker
payload: new Buffer.from(clientFirstMessage).toString('base64')
```

Whatever the historical intent of the comment, the actual command document field is the result of `.toString('base64')`, which is a Base64 string representation, not a raw Buffer object in the command document (`auth.js:33-38`).

##### **Correct documentation phrasing**

Use:

* “Base64-encoded SCRAM payload”
* “Base64 string payload”
* “encoded client-first message”

Avoid:

* “raw binary payload”
* “passes a Buffer directly as the payload field”

#### **4.2 The early-return branch is real, even if the comment downplays it**

This line matters:

```js picker
if (res1.done) return;
```

The comment says this “should not happen for SCRAM,” but the executable behavior is clear: the method **does** accept that branch and returns successfully if the first reply already marks the exchange done (`auth.js:43-44`).

##### **Correct documentation phrasing**

Use:

* “Includes an early-completion path”
* “Returns immediately if the first reply is already done”

Avoid:

* “Always performs at least two SCRAM round-trips”

Because the current code does not guarantee that.

#### **4.3 The file computes a server signature, but comparison is conditional**

The code always computes:

* `serverKey`
* `serverSignature`

But the actual failure check is:

```js picker
if (parsedFinal.v && parsedFinal.v !== serverSignature.toString('base64')) {
  throw new Error('Server signature verification failed');
}
```

That means comparison is enforced **only when `parsedFinal.v` exists** (`auth.js:68-75`, `auth.js:112-116`).

##### **Correct documentation phrasing**

Use:

* “Computes the expected server signature and compares it when the parsed final payload includes `v=`.”
* “Mutual-auth verification is conditional in this implementation.”

Avoid:

* “Always requires a final signature”
* “Always validates the last server message”

#### **4.4 The third SCRAM reply is acknowledged, not fully re-parsed here**

If `res2.done` is false, the code sends a final empty `saslContinue` with `Buffer.alloc(0)`. It checks `res3.ok` and `res3.done`, but it does **not** assign `res3.payload` back into `finalPayload` before the optional `v=` comparison (`auth.js:100-116`).

##### **Correct documentation phrasing**

Use:

* “The optional verification parse is driven by `res2.payload` in the current implementation.”
* “The third response is used to finalize completion, not re-parse final verification data.”

Avoid:

* “The module parses the last server reply for signature verification”

That is broader than the actual code.

---

### **5. Adjacent Auth Names That Must Not Be Collapsed**

#### **5.1 `ScramSHA256` vs `Db.authenticate()`**

These are not two ways to do the same thing.

`ScramSHA256.execute(...)` is the real connection-auth worker (`auth.js:22-117`).
`Db.authenticate()` is a compatibility stub that always throws:

```js picker
authenticate() is not supported. Provide auth credentials in connection string.
```

(`db.js:225-226`)

##### **Documentation-safe wording**

* “Database-level `authenticate()` is unsupported in this driver shape.”
* “Authentication occurs at connection handshake time.”

Avoid:

* “Use either `Db.authenticate()` or URI credentials”

Because the source does not support that.

#### **5.2 `ScramSHA256` vs package-root `authenticate`**

At the package root, `index.js` exports:

```js picker
export { authenticate } from '../jwt/middleware/auth.js';
```

That export lives under the “Authentication & Security” section, but it is **JWT middleware**, not MongoDB SCRAM login (`index.js:37-42`).

##### **Documentation-safe wording**

* “Package-root `authenticate` is a JWT/web middleware export.”
* “MongoDB connection auth is internal to `core/auth.js` and the connection bootstrap path.”

Avoid:

* “RawMongo exports `authenticate` for database login”

That would be incorrect.

---

### **6. What the Client and Pool Layers Actually Add**

#### **6.1 “Authentication if needed” has a narrower meaning than it sounds**

`Connection.handshake()` says it sends `hello` and performs auth if needed. In code, that means:

1. send `hello`
2. require `response.ok`
3. update framing limits when `maxMessageSizeBytes` is present
4. run SCRAM only when `this.options.auth` is truthy (`pool.js:89-121`)

In the ordinary app path, `MongoClient.connect()` sets:

```js picker
auth: (username && password) ? { username, password } : null
```

(`mongo_client.js:59-67`)

That means auth bootstrap is skipped when either credential is missing or falsy.

##### **Correct documentation phrasing**

Use:

* “Pool auth is enabled only when both URI username and password are present and truthy.”
* “Handshake auth is conditional on configured pool credentials.”

Avoid:

* “If a username is present, RawMongo authenticates”
* “URI parsing always enables SCRAM when credentials are partially present”

#### **6.2 ORM setup happens after pool bootstrap, not before**

`MongoClient.connect()` waits for:

```js picker
await this.s.pool.connect();
```

and only then runs:

* `Model.setClient(this)`
* `Mongo.setClient(this)`
* default DB assignment (`mongo_client.js:74-87`)

That means failed pool bootstrap, including failed handshake auth, prevents partial ORM global setup.

##### **Correct documentation phrasing**

Use:

* “Global ORM wiring occurs only after successful pool connection.”
* “Auth/bootstrap failure prevents later ORM client wiring.”

Avoid:

* “Connecting the client immediately configures the ORM before network bootstrap”

---

### **7. Recommended Wording for Future Documentation**

#### **7.1 Safe phrases**

| Good phrase                                                                     | Why it is safe                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| “Performs a SCRAM-SHA-256 handshake over `connection.command(...)`.”            | Matches `execute(...)` directly                               |
| “Defaults the auth database to `admin` when `db` is falsy.”                     | Matches <code>db &#124;&#124; 'admin'</code>                  |
| “Called from `Connection.handshake()` after `hello` succeeds.”                  | Matches pool bootstrap order                                  |
| “Conditional server-signature comparison when `v=` is present.”                 | Matches final verification branch                             |
| “Connection-string credentials are the supported application-facing auth path.” | Matches `MongoClient.connect()` plus `Db.authenticate()` stub |
#### **7.2 Risky phrases**

| Risky phrase                                           | Why it is unsafe                                  |
| ------------------------------------------------------ | ------------------------------------------------- |
| “Always verifies the final server signature”           | Too broad for current code                        |
| “Uses a binary payload Buffer in SCRAM commands”       | The command field is Base64-encoded text          |
| “`authenticate()` is deprecated but available”         | In `Db`, it throws rather than authenticating     |
| “Package-root `authenticate` handles DB login”         | It is JWT middleware, not SCRAM                   |
| “One auth handshake always means exactly two commands” | Early return and third-continue branch both exist |

---

### **8. Maintainer Review Checklist for Future Edits**

When editing comments or docs around `auth.js`, re-check these points first:

| Check                                                                    | Why                                                  |
| ------------------------------------------------------------------------ | ---------------------------------------------------- |
| Does the doc overstate server-signature verification?                    | Current code verifies conditionally                  |
| Does the doc describe the payload as Buffer rather than Base64?          | Step 1 and Step 2 payload fields are encoded strings |
| Does the doc imply `Db.authenticate()` works?                            | It does not                                          |
| Does the doc confuse JWT `authenticate` with MongoDB auth?               | Package-root naming makes that easy                  |
| Does the doc imply auth runs whenever any credential is present?         | `MongoClient` requires both username and password    |
| Does the doc imply ORM globals are configured before successful connect? | They are configured after pool bootstrap             |

> **Tip**
> When in doubt, document the narrowest statement the code proves. That keeps the docs stable even if comments are optimistic or historical.

---

### **9. Summary**

The reliable way to document `src/rawmongo/core/auth.js` is to treat it as a **small, explicit SCRAM worker** and to resist broad claims that the code does not prove.

The source truth is:

* `ScramSHA256` is Node-only and crypto-based (`auth.js:5-15`)
* it builds Base64-encoded SCRAM payload fields (`auth.js:33-38`, `auth.js:79-83`)
* it has a real early-return branch on `res1.done` (`auth.js:43-44`)
* it computes a server signature but compares it only when parsed `v=` data exists (`auth.js:112-116`)
* it is invoked from `Connection.handshake()` after `hello` (`pool.js:89-121`)
* normal client bootstrap only enables auth when both URI username and password are truthy (`mongo_client.js:47-67`)
* `Db.authenticate()` is unsupported and throws (`db.js:223-227`)
* package-root `authenticate` is a JWT middleware export, not MongoDB login (`index.js:37-42`)

That is the most accurate language base for every future chapter, README excerpt, or API summary built around this module.
