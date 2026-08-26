---
title: Authentication Flow
description: CHAPTER 1 — Introduction, Scope, and Authentication Flow
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/introduction
category: Authentication Flow
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **Table of Contents**

1. [Introduction](#1-introduction)
2. [What Problem This Module Solves](#2-what-problem-this-module-solves)
3. [When to Use It vs Not Use It](#3-when-to-use-it-vs-not-use-it)
4. [Where It Sits in the RawMongo Stack](#4-where-it-sits-in-the-rawmongo-stack)
5. [Mental Model: How the Handshake Works](#5-mental-model-how-the-handshake-works)
6. [Public API at a Glance](#6-public-api-at-a-glance)
7. [Quick Start](#7-quick-start)
8. [Important Behaviors and Non-Goals](#8-important-behaviors-and-non-goals)
9. [Summary](#9-summary)

---

### **1. Introduction**

`Auth` in RawMongo is the low-level SCRAM authentication module used during connection bootstrap. Its single export, `ScramSHA256`, performs a MongoDB SCRAM-SHA-256 SASL conversation over a raw `connection.command(...)` transport, deriving the client proof from the server’s salt and iteration count, and finishing the authentication exchange before the connection is considered ready. This module belongs to RawMongo’s **core driver infrastructure**, not the higher-level CRUD or ORM surface. In normal application code, you typically reach it indirectly through `MongoClient.connect()`, not by importing it yourself.   

`ScramSHA256` is also **Node-only**. The file imports `node:crypto` and `node:buffer`, and its real integration path lives inside the connection/pool layer that uses TCP/TLS sockets. It is therefore a server-side authentication primitive, not a browser utility and not a top-level package API exported from `src/rawmongo/index.js`.   

> **Warning**
> `ScramSHA256` is exported from `src/rawmongo/core/auth.js`, but it is **not** re-exported from RawMongo’s package root. Treat it as an internal driver module unless you are deliberately extending or testing RawMongo’s connection stack.  

---


### **2. What Problem This Module Solves**

A MongoDB socket is not useful just because it can send commands. It also needs to prove identity to the server using the server’s configured authentication mechanism.

This file solves that exact problem for RawMongo’s core connection layer:

#### **Challenge 1 — the driver needs an actual SASL conversation**

A connection must send `saslStart`, parse the server challenge, compute the SCRAM proof, and continue the conversation with the correct `conversationId`. This module does all of that. 

#### **Challenge 2 — password processing must be cryptographically correct**

The implementation derives a salted password with PBKDF2-HMAC-SHA-256, then computes client and server keys/signatures using HMAC-SHA-256 and SHA-256, finally XORing the client key and client signature to build the SCRAM proof. 

#### **Challenge 3 — the connection layer needs a tiny, transport-agnostic auth unit**

`ScramSHA256` does not open sockets, manage pools, or own connection lifecycle. It only requires a compatible `connection` object with `command(...)`, which keeps the authentication logic separate from socket management.  

#### **Challenge 4 — RawMongo needs one concrete mechanism today**

The mechanism name is hard-coded to `SCRAM-SHA-256`. There is no negotiation layer in this file and no alternate mechanism implementation here. That makes the module narrow, deterministic, and easy to reason about. 

---

### **3. When to Use It vs Not Use It**

| Scenario                                                                                    | Use `ScramSHA256`? | Better choice                       |
| ------------------------------------------------------------------------------------------- | -----------------: | ----------------------------------- |
| You are debugging or extending RawMongo’s internal connection bootstrap                     |                Yes | `ScramSHA256` directly              |
| You are writing tests for driver-level authentication flow                                  |                Yes | `ScramSHA256` directly              |
| You have a raw connection-like object with `command()` and want RawMongo’s exact SCRAM flow |                Yes | `ScramSHA256` directly              |
| You want to connect an application to MongoDB                                               |                 No | `MongoClient.connect()`             |
| You want CRUD, aggregation, indexes, or transactions                                        |                 No | `Db`, `Collection`, `ClientSession` |
| You want fluent query composition or model workflows                                        |                 No | `QueryBuilder`, `Model`, `Mongo`    |

For almost all application code, the correct entry point is `MongoClient`. `MongoClient.connect()` parses credentials from the URI, passes them into `ConnectionPool`, and each raw connection then runs `handshake()`, which creates a `ScramSHA256` instance and calls `execute(...)` when credentials are present.  

> **Tip**
> Use this module when you are working on **driver internals**. Use `MongoClient` when you are building an **application**.  

---


### **4. Where It Sits in the RawMongo Stack**

`Auth` lives below `MongoClient`, `Db`, and `Collection`, and far below the ORM layer. Its job starts only after the raw connection can speak MongoDB wire protocol commands.

The real stack position is:

```text picker
MongoClient.connect()
  -> ConnectionPool.connect()
    -> Connection.connect()
      -> Connection.handshake()
        -> hello
        -> ScramSHA256.execute()
```

That placement matters.

`MongoClient.connect()` extracts `username`, `password`, and `authSource` from the URL and creates a `ConnectionPool` with those auth settings. The pool passes them into each `Connection`. During `Connection.handshake()`, the connection sends `hello`, then instantiates `ScramSHA256` and runs the SCRAM exchange against the configured auth database.  

This means `Auth` is:

* a **core infrastructure module**
* invoked during **connection bootstrap**
* not a query-time helper
* not part of the package’s public “app-facing” entry surface  

---



### **5. Mental Model: How the Handshake Works**

#### **5.1 The module’s state is intentionally tiny**

A `ScramSHA256` instance stores exactly one piece of instance state:

| State   | Where it lives | Meaning                                               |
| ------- | -------------- | ----------------------------------------------------- |
| `nonce` | `this.nonce`   | Base64 client nonce generated once in the constructor |

Everything else in the handshake is local per `execute(...)` call: the server challenge, salt, iteration count, conversation id, derived keys, and final payload. 

This matters because the class is **stateful**, but only lightly so. The nonce is generated in the constructor, not in `execute(...)`. In RawMongo’s own integration path, `Connection.handshake()` creates a fresh `ScramSHA256` instance per authentication attempt, which keeps nonce lifetime aligned with one connection bootstrap.  

#### **5.2 End-to-end flow**

```text picker
client nonce generated
        |
        v
saslStart
  - mechanism: SCRAM-SHA-256
  - payload: "n,,n=<username>,r=<nonce>" (base64)
  - $db: credentials.db || "admin"
        |
        v
server-first-message
  - parse r, s, i
  - verify server nonce starts with client nonce
        |
        v
derive proof
  - saltedPassword = PBKDF2(password, salt, iterations, 32, sha256)
  - clientKey      = HMAC(saltedPassword, "Client Key")
  - storedKey      = SHA256(clientKey)
  - serverKey      = HMAC(saltedPassword, "Server Key")
  - clientProof    = XOR(clientKey, HMAC(storedKey, authMessage))
        |
        v
saslContinue
  - payload: "c=biws,r=<serverNonce>,p=<clientProof>" (base64)
        |
        v
optional final continue
  - only when res2.done === false
        |
        v
optional server-signature compare
  - only if parsed final payload contains v=
```

All transport happens through `connection.command(...)`. The auth module does not know about sockets, pooled ownership, or command scheduling beyond that boundary. 

#### **5.3 The command shapes used by this file**

##### **First command**

```json picker
{
  "saslStart": 1,
  "mechanism": "SCRAM-SHA-256",
  "payload": "<base64 client-first-message>",
  "autoAuthorize": 1,
  "$db": "admin"
}
```

##### **Second command**

```json picker
{
  "saslContinue": 1,
  "conversationId": "<from res1>",
  "payload": "<base64 client-final-message>",
  "$db": "admin"
}
```

##### **Possible third command**

```js picker
{
  "saslContinue": 1,
  "conversationId": "<from res2>",
  "payload": "<empty buffer>",
  "$db": "admin"
}
```

Those shapes are hard-coded in the file. The only configurable database value is `credentials.db`, which defaults to `"admin"`. 

#### **5.4 Integration points**

| Integration point        | Role                                                 |
| ------------------------ | ---------------------------------------------------- |
| `MongoClient.connect()`  | extracts credentials and auth source from the URI    |
| `ConnectionPool`         | carries auth settings into each raw connection       |
| `Connection.handshake()` | performs `hello`, then calls `ScramSHA256.execute()` |
| `connection.command()`   | actual transport boundary used by this module        |

`Auth` does not talk to `Db`, `Collection`, `Model`, `Mongo`, or `QueryBuilder` directly. Its scope is much lower in the stack.  

---


### **6. Public API at a Glance**

The file exports one class. Internally, that class contains several helper methods that explain its behavior, but those helpers are best treated as implementation detail.

#### **6.1 Top-level export table**

| Export        | Type  | Purpose                                                                          | Stable?                                                               |
| ------------- | ----- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `ScramSHA256` | Class | Performs a SCRAM-SHA-256 authentication handshake over `connection.command(...)` | ⚠️ Internal core export; not re-exported from `src/rawmongo/index.js` |

The class is exported from the file itself, but RawMongo’s package root does not export it.  

#### **6.2 Member table**

| Member                             | Kind            | Purpose                               | Returns           | Notes                                |
| ---------------------------------- | --------------- | ------------------------------------- | ----------------- | ------------------------------------ |
| `constructor()`                    | constructor     | Generates the client nonce            | `ScramSHA256`     | Nonce is generated once per instance |
| `execute(connection, credentials)` | async method    | Runs the full SCRAM conversation      | `Promise<void>`   | Sends 2 or 3 commands                |
| `_hi(password, salt, iterations)`  | internal method | PBKDF2-HMAC-SHA-256 derivation        | `Promise<Buffer>` | Uses async `crypto.pbkdf2`           |
| `_hmac(key, data)`                 | internal method | HMAC-SHA-256 digest                   | `Buffer`          | Internal                             |
| `_h(data)`                         | internal method | SHA-256 digest                        | `Buffer`          | Internal                             |
| `_xor(a, b)`                       | internal method | XORs two buffers                      | `Buffer`          | Assumes compatible lengths           |
| `_parsePayload(str)`               | internal method | Parses SCRAM `key=value,...` payloads | `Object`          | Internal                             |

#### **6.3 Credentials object**

| Option     | Type     |   Default | Meaning                         | Notes                                                |
| ---------- | -------- | --------: | ------------------------------- | ---------------------------------------------------- |
| `username` | `string` |      none | SCRAM username                  | Inserted directly into the client-first message      |
| `password` | `string` |      none | Password used for PBKDF2        | Passed directly into `_hi(...)`                      |
| `db`       | `string` | `"admin"` | Authentication database (`$db`) | RawMongo’s connection layer passes `authSource` here |

#### **6.4 Expected connection contract**

| Member         | Required | Meaning                                               |
| -------------- | -------: | ----------------------------------------------------- |
| `command(doc)` |      Yes | Sends a command and resolves to a server reply object |

The reply objects consumed by `execute(...)` are expected to contain some or all of: `ok`, `done`, `payload`, `conversationId`, and `errmsg`. This module does not validate that contract up front; it uses those fields as they are returned. 

#### **6.5 Public API vs internal machinery**

##### **Public API**

`ScramSHA256` is the only export from this file. 

##### **Important internal machinery**

The cryptographic helpers and `_parsePayload(...)` are central to how the handshake works, but they are internal methods, not a documented stable extension surface. 

##### **Not part of the stable API**

The typical supported integration path is `MongoClient.connect() -> Connection.handshake()`, not direct imports from `src/rawmongo/core/auth.js`.   

---

### **7. Quick Start**

#### **7.1 Direct internal usage**

This is the smallest useful example of the module contract. It uses a fake `connection` object to demonstrate how `execute(...)` is called.

```js picker
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from '#rawmongo';

const auth = new ScramSHA256();

// Fixed nonce only to make this example deterministic.
auth.nonce = 'fixedClientNonce';

const fakeConnection = {
  async command(cmd) {
    if (cmd.saslStart === 1) {
      return {
        ok: 1,
        done: false,
        conversationId: 1,
        payload: Buffer.from(
          `r=${auth.nonce}server,s=${Buffer.from('demo-salt').toString('base64')},i=15000`
        ).toString('base64')
      };
    }

    if (cmd.saslContinue === 1) {
      return {
        ok: 1,
        done: true
      };
    }

    throw new Error('Unexpected command');
  }
};

await auth.execute(fakeConnection, {
  username: 'alice',
  password: 'secret',
  db: 'admin'
});

console.log('SCRAM flow completed');
```

Expected behavior:

* `execute(...)` resolves successfully
* it does **not** return an auth token or connection wrapper
* the caller retains ownership of the connection object
* success is represented by **no thrown error**

That behavior matches the source: `execute(...)` performs side effects over the supplied connection and returns `undefined` on success. 

#### **7.2 Normal application usage**

In real application code, let `MongoClient` drive the authentication flow for you.

```js picker
import {MongoClient} from '#rawmongo';

const client = new MongoClient(
  'mongodb://app_user:secret@127.0.0.1:27017/app?authSource=admin'
);

await client.connect();

const result = await client.db().command({ ping: 1 });
console.log(result.ok);

await client.close();
```

What happens behind the scenes:

1. `MongoClient.connect()` parses the URI credentials and auth source.
2. It builds a `ConnectionPool` with those auth settings.
3. Each raw connection performs `hello`.
4. If auth is configured, `Connection.handshake()` creates `ScramSHA256` and runs `execute(...)`.  

> **Note**
> For production code, this second example is the supported path. Directly importing `ScramSHA256` is most appropriate for driver work, targeted tests, or custom transport integrations.  

---

### **8. Important Behaviors and Non-Goals**

#### **8.1 Fixed mechanism**

✅ Confirmed: this file implements only `SCRAM-SHA-256`. There is no mechanism switch, fallback, or negotiation logic here. 

#### **8.2 Default auth database**

✅ Confirmed: if `credentials.db` is missing, the module sends `$db: 'admin'` for both `saslStart` and `saslContinue`. 

#### **8.3 Node-only runtime**

✅ Confirmed: the file depends on `node:crypto` and `node:buffer`. In RawMongo, it is used from the TCP/TLS connection stack, not from browser code.  

#### **8.4 Resource ownership**

✅ Confirmed: this module owns **no** sockets, pools, timers, streams, or cleanup lifecycle. It only sends commands through the supplied connection. Connection teardown remains the caller’s responsibility.  

#### **8.5 Nonce verification**

✅ Confirmed: the server nonce is accepted only if it starts with the client nonce; otherwise `execute(...)` throws `"Server nonce does not match client nonce (MITM attack?)"`. 

#### **8.6 Mutual-auth verification is conditional**

✅ Confirmed: the code always computes `serverSignature`, but it only compares that value when `parsedFinal.v` exists. If there is no `v=` field in the parsed final payload, the method accepts success based on the server responses alone. 

> **Important implementation note**
> The code reads `finalPayload` only from `res2.payload`. If `res2.done` is false, it sends a third `saslContinue`, but it does **not** assign `res3.payload` into `finalPayload` before performing the optional `v=` comparison. So if the server sends the final signature only in that third response, the handshake can complete without verifying that third payload’s signature. This is a runtime truth from the code and is worth knowing before modifying or relying on strict mutual-auth behavior. 

## **8.7 Transport security is outside this file**

✅ Confirmed: this module base64-encodes SCRAM payloads, but it does not provide transport confidentiality by itself. In RawMongo, transport security comes from the connection layer, which can use `tls.connect(...)` when configured.  

---

### **9. Summary**

`Auth` is RawMongo’s focused SCRAM-SHA-256 handshake implementation: small state surface, explicit command flow, fixed mechanism, and no ownership beyond the supplied connection. It exists to let the connection layer move from “socket that can speak MongoDB” to “socket authenticated for further use.” For everyday application work, let `MongoClient.connect()` reach this module for you. For driver maintenance, testing, or protocol-level customization, `ScramSHA256` is the exact unit to study first.   
