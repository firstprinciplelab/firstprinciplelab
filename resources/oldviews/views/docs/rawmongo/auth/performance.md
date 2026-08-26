---
title:  Performance
description: CHAPTER 6 — Performance, Debugging, Security, and Compatibility
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/performance
category: Performance
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Scope**

This chapter covers the operational side of `auth.js`: what the SCRAM handshake costs, how that cost shows up in real RawMongo usage, how to debug failures deterministically, what safety guarantees the module actually enforces, and which runtimes it can run in. The core implementation is small, but it sits directly on the connection bootstrap path, so its performance and failure behavior matter disproportionately during startup and pool churn.

---

### **2. Performance Characteristics & Optimization**

#### **2.1 What the module actually does per handshake**

A single `ScramSHA256` instance stores only one persistent field, `nonce`, generated from 24 random bytes and Base64-encoded in the constructor. The real work happens inside `execute(...)`, which builds SCRAM payloads, decodes server payloads, derives the salted password, computes proof/signature material, and sends two or three commands through `connection.command(...)`.

##### **Per-handshake work summary**

| Operation           | Cost shape               | Where it happens                    | Notes                                                      |
| ------------------- | ------------------------ | ----------------------------------- | ---------------------------------------------------------- |
| Nonce generation    | O(1)                     | constructor                         | `randomBytes(24)` + Base64                                 |
| First SCRAM parse   | O(k) by payload length   | `_parsePayload(serverFirstMessage)` | Comma-split + reduce                                       |
| Crypto derivation   | fixed-cost per handshake | `_hi`, `_hmac`, `_h`, `_xor`        | 1 PBKDF2, 4 HMACs, 1 SHA-256, 1 XOR loop                   |
| Network round-trips | 2 or 3 auth commands     | `connection.command(...)`           | `saslStart`, `saslContinue`, optional final `saslContinue` |
| Final parse         | O(k) by payload length   | `_parsePayload(finalPayload)`       | Only when `res2.payload` exists                            |

The exact crypto sequence in code is:

* `saltedPassword = _hi(password, salt, iterations)`
* `clientKey = _hmac(saltedPassword, "Client Key")`
* `storedKey = _h(clientKey)`
* `serverKey = _hmac(saltedPassword, "Server Key")`
* `clientSignature = _hmac(storedKey, authMessage)`
* `clientProof = _xor(clientKey, clientSignature)`
* `serverSignature = _hmac(serverKey, authMessage)`

> **Note**
> In this SCRAM-SHA-256 flow, `_xor(...)` runs over 32-byte digest buffers, so although `_xor` is technically O(n), the buffer length is fixed by the SHA-256 digest size in this implementation.

#### **2.2 What this means in real RawMongo usage**

`auth.js` is not on the steady-state per-command path. In RawMongo’s normal lifecycle, authentication happens during `Connection.handshake()`: first `hello` is sent, then `new ScramSHA256()` is created, and `auth.execute(...)` runs only when credentials exist. That means auth cost is paid **per new physical socket**, not per reused pooled command connection.

This matters because `ConnectionPool.connect()` eagerly warms `minPoolSize` connections, and `MongoClient.connect()` waits for that pool warm-up to finish before resolving. So startup time scales with how many initial sockets you create and authenticate during connect-time warm-up.

#### **2.3 Amortization: why connection reuse matters**

The pool keeps idle connections in `available`, active ones in `inUse`, reuses idle connections in LIFO order, and releases acquired connections back to `available` when commands finish. That means the most effective auth optimization is not micro-optimizing HMAC calls; it is avoiding unnecessary socket churn so already-authenticated connections keep getting reused.

##### **Practical effect**

| Pattern                                  | Auth cost impact                                   |
| ---------------------------------------- | -------------------------------------------------- |
| Reuse one `MongoClient` for app lifetime | Auth cost amortized over long-lived sockets        |
| Frequent connect/close cycles            | Repeats `hello` + SCRAM for fresh sockets          |
| Larger warm pool at startup              | More upfront auth work before `connect()` resolves |
| Pool saturation                          | Can push requests into wait-queue polling          |

#### **2.4 Wait-queue behavior under load**

When no idle connection exists and `inUse.size` has already reached `maxPoolSize`, `ConnectionPool.acquire()` falls back to a simple polling wait queue: it checks every 10ms for an available connection and rejects after 5000ms with `Connection pool wait queue timeout`. This is not inside `auth.js`, but it strongly affects how auth-related startup churn feels under concurrency because repeated socket creation and slow handshakes increase the chance of pool saturation.

#### **2.5 Memory profile**

`ScramSHA256` itself retains almost no long-lived state. Only `nonce` survives after construction; derived keys, decoded payloads, and proof buffers are all local to one `execute(...)` call and are not cached on the instance after completion.

On the transport side, RawMongo’s `Connection` implementation is already optimized around a zero-copy chunk queue, per-tick drain limits, and inbound high/low watermarks. So auth does not add its own buffering layer; it rides on top of the connection’s existing message pipeline.

#### **2.6 Optimization guidance**

##### **Recommended patterns**

| Recommendation                                       | Why it helps                                                                                |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Reuse a single `MongoClient`                         | Prevents repeated socket bootstrap and repeated SCRAM work                                  |
| Set `minPoolSize` intentionally                      | Lower values reduce connect-time warm-up cost; higher values reduce later cold-acquire cost |
| Set `maxPoolSize` high enough for concurrency        | Avoids falling into the 10ms polling wait queue                                             |
| Let the pool create a fresh `ScramSHA256` per socket | Preserves one nonce per handshake, which is how RawMongo integrates it                      |
| Debug with a fake `connection.command(...)` first    | Lets you isolate auth logic from socket/protocol issues                                     |

##### **Avoid this**

| Anti-pattern                                                   | Why it is costly or risky                                     |
| -------------------------------------------------------------- | ------------------------------------------------------------- |
| Creating and closing clients repeatedly                        | Repeats `hello` + auth on fresh sockets                       |
| Treating auth as a per-command concern                         | It is per-socket in the normal RawMongo flow                  |
| Reusing one `ScramSHA256` instance across unrelated handshakes | The constructor-generated nonce is persistent on the instance |
| Running with an undersized pool under burst load               | Increases wait-queue time and connection churn                |

The nonce reuse point is real because `ScramSHA256` generates `this.nonce` only in the constructor, and `execute(...)` does not regenerate it. RawMongo’s own `Connection.handshake()` avoids that problem by creating a new auth instance for each connection bootstrap.

---

### **3. Debugging & Troubleshooting**

#### **3.1 What to inspect first**

The fastest way to debug auth problems is to separate three layers:

1. **Caller inputs** — `username`, `password`, and `db`
2. **SCRAM exchange** — decoded `serverFirstMessage`, `serverNonce`, `salt`, `iterations`, final `v=...`
3. **Connection lifecycle** — whether the problem is auth itself, socket churn, or pool saturation

`auth.js` itself does not extend `EventEmitter` and emits no auth-specific events; its failure surface is primarily thrown errors. In the normal client path, the decisive code path is `MongoClient.connect()` → `ConnectionPool.connect()` → `Connection.handshake()` → `auth.execute(...)`.

#### **3.2 Troubleshooting matrix**

| Symptom                                                   | Likely cause                                                                        | How to confirm                                                                | Fix                                                             |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `Auth Step 1 Failed: ...`                                 | First SCRAM command reply had `ok === 0`                                            | Catch the thrown error and inspect the first server reply / `errmsg`          | Verify username, password, and auth database input              |
| `Server nonce does not match client nonce (MITM attack?)` | Parsed `r` does not start with the client nonce                                     | Log the decoded `serverFirstMessage` and compare `parsed.r` with `auth.nonce` | Inspect transport/proxy behavior and the returned SCRAM payload |
| `Auth Step 2 Failed: ...`                                 | The proof-bearing `saslContinue` reply had `ok === 0`                               | Catch the thrown error after the second round-trip                            | Re-check password and auth database selection                   |
| `Auth Finalize Failed: ...`                               | Third `saslContinue` reply had `ok === 0`                                           | Confirm that `res2.done === false` and inspect the third reply                | Inspect final handshake reply and server behavior               |
| `Auth Handshake failed to complete.`                      | Third reply still had `done === false`                                              | Instrument `res2.done` and `res3.done`                                        | Investigate incomplete SCRAM conversation flow                  |
| `Server signature verification failed`                    | Final `v=` value did not match computed `serverSignature`                           | Decode the final payload and compare `parsedFinal.v`                          | Inspect server payload integrity and transport correctness      |
| `Connection pool wait queue timeout`                      | Pool was saturated and `acquire()` timed out after polling                          | Check concurrency, long-held operations, and pool size                        | Increase pool size or reduce socket churn / command hold time   |
| “Auth seems skipped” in normal client usage               | `MongoClient.connect()` only passes auth when both username and password are truthy | Inspect parsed URL credentials and the constructed `auth` object              | Supply both credentials explicitly in the MongoDB URL           |

All of those rows come directly from visible code paths: the exact auth error strings are thrown in `auth.js`, the pool timeout is thrown in `ConnectionPool.acquire()`, and the client only enables pool auth when `(username && password)` is truthy.

#### **3.3 Common mistakes**

##### **Mistake 1 — assuming partial URI credentials still enable auth**

They do not in the normal `MongoClient` path. The pool receives `auth: null` unless both decoded `username` and decoded `password` are truthy.

##### **Mistake 2 — assuming empty `db` is preserved**

It is not. `auth.js` uses `db || 'admin'`, so falsy values fall back to `"admin"`.

##### **Mistake 3 — assuming server-signature verification always reads the final server reply**

It does not. The implementation only parses `finalPayload` from `res2.payload`; if a third auth round happens, `res3.payload` is not re-parsed for the optional `v=` comparison in this file.

#### **3.4 Useful debug snippet**

This is the smallest deterministic way to inspect the exact documents `auth.js` sends without involving real sockets:

```js picker
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from '#rawmongo';

const auth = new ScramSHA256();
auth.nonce = 'debug-nonce';

const seen = [];

const connection = {
  async command(doc) {
    seen.push(doc);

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

console.dir(seen, { depth: null });
```

This works because `execute(...)` only depends on `connection.command(...)` and caller-supplied credentials; it does not require a RawNode container or a `MongoClient` instance when used directly.

---

### **4. Security & Safety Notes**

#### **4.1 What the module does protect against**

The file includes an explicit nonce-continuity check:

```js picker
if (!serverNonce.startsWith(this.nonce)) {
  throw new Error('Server nonce does not match client nonce (MITM attack?)');
}
```

So it does verify that the returned SCRAM nonce continues the client nonce, and it can also compare a returned `v=` value against the computed server signature when that field is present in the parsed final payload.

#### **4.2 What the module does not guarantee**

The module does **not** force a server-signature field to exist. Verification happens only when `parsedFinal.v` exists, and the parsed final payload comes only from `res2.payload` in this implementation. That means the code’s mutual-auth enforcement is real but conditional, not absolute.

> **Warning**
> Treat the actual code path as the contract: conditional `v=` verification, not a guaranteed mandatory final-signature check in every server reply pattern.

#### **4.3 Credentials and logging**

In the normal application path, `MongoClient.connect()` parses credentials from the MongoDB URL and decodes them with `decodeURIComponent`. `auth.js` itself does not perform redaction or logging. So if you log raw URLs or raw credentials before connection bootstrap, that exposure is entirely on the caller side.

#### **4.4 Cleanup on errors**

`auth.js` does not own socket cleanup, but the surrounding connection layer does reject all pending requests, clear buffered inbound data, destroy the socket, and mark the connection destroyed on failure. That is relevant because auth failures during normal bootstrap unwind through `Connection.connect()` / `handshake()` and do not leave the failed socket in a reusable state.

#### **4.5 Stable security boundaries**

| Topic                        | What the code proves                                                    |
| ---------------------------- | ----------------------------------------------------------------------- |
| Transport security           | Outside `auth.js`; handled by the connection layer using `net` or `tls` |
| Credential parsing           | Done upstream by `MongoClient.connect()`                                |
| Auth database fallback       | Falsy `db` becomes `"admin"`                                            |
| Nonce continuity check       | Enforced                                                                |
| Final server-signature check | Conditional                                                             |
| Redaction/logging hooks      | Not provided by `auth.js`                                               |

Those boundaries are visible in the imports and integration points: `auth.js` imports only `node:crypto` and `node:buffer`, while the normal runtime transport lives in `pool.js` via `node:net` and `node:tls`.

---

### **5. Compatibility & Runtime Assumptions**

#### **5.1 Node-only runtime**

`auth.js` imports `node:crypto` and `node:buffer`, and RawMongo’s normal connection path depends on `node:net`, `node:tls`, and `node:events`. That makes this module server-side and Node-specific, not browser-safe and not edge-runtime-safe in the ordinary RawMongo integration path.

#### **5.2 ESM-style module shape**

The file uses ESM import/export syntax (`import ... from`, `export class ...`). Any runtime consuming it directly needs ESM support or compatible transpilation/bundling behavior.

#### **5.3 Package-root compatibility**

`ScramSHA256` is exported from `src/rawmongo/core/auth.js`, but it is **not** re-exported from `src/rawmongo/index.js`. So package-root consumers should not assume a stable top-level `ScramSHA256` export exists.

#### **5.4 RawNode / container assumptions**

Direct use of `ScramSHA256` does not require the RawNode service container. The file does not import providers, configuration containers, or framework bindings. Its only hard dependency is a connection-like object with `command(...)`.

#### **5.5 Topology assumptions**

`auth.js` authenticates a single connection after `hello`; it does not contain topology-management logic for replica sets, sharding, or SDAM beyond being called from the connection bootstrap path. In other words, topology behavior belongs to adjacent driver layers, not to this auth worker itself.

---

### **6. Summary**

`auth.js` is operationally small but strategically important. Its hot cost is fixed per handshake: one PBKDF2, four HMACs, one SHA-256 hash, one XOR loop, and two or three SCRAM commands. In real RawMongo usage, that cost is amortized when pooled sockets are reused and becomes visible again when you create new sockets, warm large pools, or saturate the pool and fall into the wait queue. Debugging is straightforward because the module throws explicit stage-specific errors and depends only on `connection.command(...)`; security-wise it enforces nonce continuity and conditional server-signature verification, but not more than the code literally shows. Compatibility-wise, it is Node-only, ESM-style, and internal to the core driver stack rather than a package-root public API.