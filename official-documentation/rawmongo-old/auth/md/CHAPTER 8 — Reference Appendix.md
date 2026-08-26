# **RawMongo — Auth (`src/rawmongo/core/auth.js`) Documentation**

## **CHAPTER 8 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Appendix Scope**

This appendix is the compact reference layer for `src/rawmongo/core/auth.js`: exact exports, command shapes, hard-coded values, visible error strings, integration boundaries, and adjacent APIs that affect how the module should be understood in the wider RawMongo stack. Everything below is derived directly from `auth.js` and the immediate callers in `pool.js`, `mongo_client.js`, `index.js`, and one adjacent compatibility stub in `db.js` (`auth.js`:12-164; `pool.js`:54-122, 597-698; `mongo_client.js`:36-89, 128-170; `index.js`:17-71; `db.js`:223-231).

> **Note**
> ✅ Confirmed: `ScramSHA256` is a real file-level export, but it is **not** re-exported from `src/rawmongo/index.js`. The supported app-facing entry point remains `MongoClient` (`auth.js`:12-164; `index.js`:17-20, 64-71).

---

# **2. Stable-Surface Snapshot**

## **2.1 Export and stability table**

| Surface                                       | Type                             | Present? | Stable?            | Why                                           |
| --------------------------------------------- | -------------------------------- | -------- | ------------------ | --------------------------------------------- |
| `ScramSHA256`                                 | class export from `core/auth.js` | ✅        | ⚠️ Internal-facing | Exported from file, but not from package root |
| `new ScramSHA256()`                           | constructor                      | ✅        | ⚠️ Internal-facing | Used by `Connection.handshake()`              |
| `execute(connection, credentials)`            | async method                     | ✅        | ⚠️ Internal-facing | Real operational entry point                  |
| `_hi`, `_hmac`, `_h`, `_xor`, `_parsePayload` | instance methods                 | ✅        | ❌ Not stable API   | Implementation machinery                      |

This is visible in the class body of `auth.js`, where the constructor, `execute(...)`, and underscore-prefixed helpers are all defined on the exported class (`auth.js`:12-164). The package root exports `MongoClient`, `Db`, `Collection`, `Admin`, ORM helpers, sessions, migrations, utility types, and `GridFSBucket`, but not `ScramSHA256` (`index.js`:17-65, 70-71).

## **2.2 Return-value snapshot**

| Call                                 | Return shape              |
| ------------------------------------ | ------------------------- |
| `new ScramSHA256()`                  | instance of `ScramSHA256` |
| `await auth.execute(...)`            | `Promise<void>`           |
| `_hi(...)`                           | `Promise<Buffer>`         |
| `_hmac(...)`, `_h(...)`, `_xor(...)` | `Buffer`                  |
| `_parsePayload(...)`                 | plain object              |

`execute(...)` does not return a token, session, wrapper, or chainable `this`; success is just a resolved promise (`auth.js`:22-118).

---

# **3. Exact Command Shapes**

## **3.1 Commands emitted by `auth.js`**

| Phase              | Command document                                                                                           | Source            |
| ------------------ | ---------------------------------------------------------------------------------------------------------- | ----------------- |
| Step 1             | `{ saslStart: 1, mechanism: 'SCRAM-SHA-256', payload: <base64>, autoAuthorize: 1, $db: db \|\| 'admin' }`  | `auth.js`:33-39   |
| Step 2             | `{ saslContinue: 1, conversationId: res1.conversationId, payload: <base64>, $db: db \|\| 'admin' }`        | `auth.js`:79-84   |
| Optional final ack | `{ saslContinue: 1, conversationId: res2.conversationId, payload: Buffer.alloc(0), $db: db \|\| 'admin' }` | `auth.js`:101-107 |

## **3.2 Handshake command emitted before auth**

`auth.js` does not send `hello`. That happens in `Connection.handshake()` before any SCRAM work starts:

```js
const helloCmd = {
  hello: 1,
  $db: 'admin',
  client: {
    driver: { name: 'rawnode-rawmongo', version: '1.0.0' },
    os: { type: process.platform, architecture: process.arch }
  }
};
```

If `response.ok` is falsy, the connection throws `Handshake failed`; only then, if `this.options.auth` exists, it constructs `new ScramSHA256()` and calls `auth.execute(...)` (`pool.js`:89-121).

> **Tip**
> The practical sequence is `hello` first, SCRAM second, ordinary commands later. `MongoClient.executeCommand(...)` runs only after a pooled connection has already been acquired (`pool.js`:89-121; `mongo_client.js`:128-160).

---

# **4. Error Catalog**

## **4.1 Exact strings thrown by `auth.js`**

| Condition                                              | Exact thrown text                                         | Source            |
| ------------------------------------------------------ | --------------------------------------------------------- | ----------------- |
| First SCRAM reply has `ok === 0`                       | `Auth Step 1 Failed: ${res1.errmsg}`                      | `auth.js`:43      |
| Returned server nonce does not start with client nonce | `Server nonce does not match client nonce (MITM attack?)` | `auth.js`:57-59   |
| Second SCRAM reply has `ok === 0`                      | `Auth Step 2 Failed: ${res2.errmsg}`                      | `auth.js`:88      |
| Final acknowledgement reply has `ok === 0`             | `Auth Finalize Failed: ${res3.errmsg}`                    | `auth.js`:108     |
| Final acknowledgement reply still not done             | `Auth Handshake failed to complete.`                      | `auth.js`:109     |
| Final parsed `v=` does not match computed signature    | `Server signature verification failed`                    | `auth.js`:114-116 |

## **4.2 Related surrounding errors**

| Owner                                   | Exact thrown text                                                                 | Source            |
| --------------------------------------- | --------------------------------------------------------------------------------- | ----------------- |
| `Connection.handshake()`                | `Handshake failed`                                                                | `pool.js`:100-101 |
| `Connection.command()` when destroyed   | `Connection destroyed`                                                            | `pool.js`:129-130 |
| `ConnectionPool.acquire()` when closed  | `Pool is closed`                                                                  | `pool.js`:628-629 |
| `ConnectionPool.acquire()` wait timeout | `Connection pool wait queue timeout`                                              | `pool.js`:647-659 |
| `Db.authenticate()` compatibility stub  | `authenticate() is not supported. Provide auth credentials in connection string.` | `db.js`:223-227   |

> **Warning**
> `Db.authenticate()` is explicitly stubbed as unsupported because this driver authenticates at connection-handshake time, not via a later per-database authenticate call (`db.js`:223-227).

---

# **5. Fixed Values and Computed Defaults**

## **5.1 Hard-coded implementation values**

| Setting                | Value in code     | Source            |
| ---------------------- | ----------------- | ----------------- |
| SCRAM mechanism        | `SCRAM-SHA-256`   | `auth.js`:34-36   |
| Nonce bytes            | `24`              | `auth.js`:13-15   |
| Nonce encoding         | Base64            | `auth.js`:14      |
| Channel-binding field  | `c=biws`          | `auth.js`:70      |
| PBKDF2 digest          | `sha256`          | `auth.js`:125-131 |
| PBKDF2 output length   | `32`              | `auth.js`:127     |
| HMAC digest            | `sha256`          | `auth.js`:135-137 |
| Hash digest            | `sha256`          | `auth.js`:139-142 |
| Step-1 `autoAuthorize` | `1`               | `auth.js`:37      |
| Final ack payload      | `Buffer.alloc(0)` | `auth.js`:101-106 |

## **5.2 Defaulting rules that matter**

| Input                                  | Effective behavior                                                             | Source                                     |
| -------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------ |
| `credentials.db` falsy                 | `$db` becomes `'admin'`                                                        | `auth.js`:38, 83, 106                      |
| URI without `authSource`               | `authSource` becomes `'admin'`                                                 | `mongo_client.js`:51-54                    |
| URI without both username and password | Pool auth becomes `null`                                                       | `mongo_client.js`:65-67                    |
| Pool without explicit min/max          | `minPoolSize` defaults to at least `1`; `maxPoolSize` defaults to at least min | `mongo_client.js`:53-54; `pool.js`:604-608 |

Because `auth.js` uses `db || 'admin'`, values like `undefined`, `null`, `''`, `0`, and `false` all collapse to `'admin'` in this implementation (`auth.js`:33-39, 79-84, 101-107).

---

# **6. Integration Map**

## **6.1 Who creates `ScramSHA256`?**

| Layer                                | What it does                                                                                    | Source                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------------- | ----------------------- |
| `MongoClient.connect()`              | Parses URL, extracts credentials and `authSource`, creates `ConnectionPool`                     | `mongo_client.js`:36-74 |
| `ConnectionPool._createConnection()` | Builds a `Connection` and passes `auth` + `authSource` into it                                  | `pool.js`:670-689       |
| `Connection.connect()`               | Opens TCP/TLS socket and triggers `handshake()`                                                 | `pool.js`:54-83         |
| `Connection.handshake()`             | Sends `hello`, then constructs `new ScramSHA256()` and runs `execute(...)` if credentials exist | `pool.js`:89-121        |

## **6.2 Where auth stops mattering**

Once a socket is authenticated and ready, later operations go through `MongoClient.executeCommand(...)`, which acquires a pooled connection, injects `$db`, and optionally adds session/transaction fields such as `lsid`, `txnNumber`, `autocommit`, and `startTransaction` (`mongo_client.js`:128-160). In other words, auth is a **bootstrap concern**, not a per-command concern.

---

# **7. Ownership Matrix**

## **7.1 What `auth.js` owns**

| Concern                                            | Owned by `auth.js`? | Source                           |
| -------------------------------------------------- | ------------------- | -------------------------------- |
| Nonce generation                                   | Yes                 | `auth.js`:13-15                  |
| Client-first / client-final SCRAM payload assembly | Yes                 | `auth.js`:30-39, 70-84           |
| Challenge parsing                                  | Yes                 | `auth.js`:50-55, 154-163         |
| Proof/signature derivation                         | Yes                 | `auth.js`:64-77, 124-152         |
| Visible auth-stage failures                        | Yes                 | `auth.js`:43, 57-59, 88, 108-116 |

## **7.2 What `auth.js` does not own**

| Concern                       | Actual owner                   | Source                         |
| ----------------------------- | ------------------------------ | ------------------------------ |
| Socket open/close             | `Connection`                   | `pool.js`:54-83, 567-590       |
| Pool warm-up and reuse        | `ConnectionPool`               | `pool.js`:619-698              |
| Pending request tracking      | `Connection`                   | `pool.js`:48, 129-157, 239-254 |
| Session/transaction injection | `MongoClient.executeCommand()` | `mongo_client.js`:128-160      |
| Package-root export surface   | `index.js`                     | `index.js`:17-71               |

> **Note**
> ✅ Confirmed: `auth.js` emits no events of its own and exposes no cleanup method. Cleanup on auth failure is handled by the connection layer’s `destroy(...)`, which rejects pending requests, clears inbound buffers, destroys the socket, and emits `close` (`pool.js`:567-590).

---

# **8. Behavioral Edge Cases Worth Remembering**

| Edge case                        | What the code does                                    | Source                         |
| -------------------------------- | ----------------------------------------------------- | ------------------------------ |
| `res1.done` is already true      | Returns immediately from `execute(...)`               | `auth.js`:43-44                |
| Final payload absent on `res2`   | `finalPayload` stays empty string                     | `auth.js`:94-98                |
| `res2.done === false`            | Sends one extra empty `saslContinue`                  | `auth.js`:100-109              |
| `res3.payload` exists            | Not parsed into `finalPayload` in this implementation | inferred from `auth.js`:94-116 |
| Parsed final payload has no `v=` | No signature mismatch error is thrown                 | `auth.js`:114-116              |
| Reusing one instance             | Reuses the same constructor-generated nonce           | `auth.js`:13-15, 30            |

The most important subtlety is the final-signature path: `serverSignature` is always computed, but comparison only happens if `parsedFinal.v` exists, and `parsedFinal` is built from `res2.payload`, not from a later `res3.payload` (`auth.js`:75, 94-116).

---

# **9. Minimal Sanity Harness**

This is the smallest direct-use harness that matches the real contract of `auth.js`:

```js
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from './src/rawmongo/core/auth.js';

const auth = new ScramSHA256();
auth.nonce = 'fixed-client-nonce';

const connection = {
  async command(doc) {
    if (doc.saslStart === 1) {
      return {
        ok: 1,
        done: false,
        conversationId: 1,
        payload: Buffer.from(
          `r=${auth.nonce}-server,s=${Buffer.from('demo-salt').toString('base64')},i=15000`
        ).toString('base64')
      };
    }

    if (doc.saslContinue === 1) {
      return { ok: 1, done: true };
    }

    throw new Error('Unexpected command');
  }
};

await auth.execute(connection, {
  username: 'alice',
  password: 'secret',
  db: 'admin'
});
```

This works because the method contract is only `execute(connection, credentials)` and the transport boundary is only `connection.command(...)` (`auth.js`:22-118).

---

# **10. Glossary**

| Term             | Meaning in this module                                                                              |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| client nonce     | The Base64 nonce generated in the constructor and stored on `this.nonce`                            |
| server nonce     | The parsed `r` value from the server-first SCRAM payload                                            |
| auth database    | The database name sent as `$db`; defaults to `'admin'` when falsy                                   |
| client proof     | XOR of `clientKey` and `clientSignature`, sent in the second SCRAM payload                          |
| server signature | HMAC computed from `serverKey` and `authMessage`, optionally checked against `v=`                   |
| conversationId   | MongoDB SASL conversation identifier returned by the server and echoed back in `saslContinue`       |
| handshake        | The wider connection bootstrap in `pool.js` that sends `hello` and then, if needed, runs SCRAM auth |

---

# **11. Final Appendix Summary**

`auth.js` is a small, explicit SCRAM-SHA-256 worker. It owns nonce generation, SCRAM message construction, challenge parsing, proof derivation, and auth-stage error decisions. It does **not** own sockets, pooling, sessions, or the package-root public surface. In the real RawMongo stack, `MongoClient.connect()` parses credentials, `Connection.handshake()` sends `hello`, and only then does `ScramSHA256.execute(...)` authenticate the socket before later command execution begins (`mongo_client.js`:36-74; `pool.js`:89-121; `index.js`:17-71; `auth.js`:12-164).

Reply: “Begin Chapter 9” to continue.
