---
title: Mental Model
description: CHAPTER 3 — Mental Model, Lifecycle, and Internal Architecture
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/mental-model
category: Mental Model
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Matters**

`auth.js` is small, but it sits on a critical boundary: it is the point where a raw MongoDB socket becomes an authenticated connection that the rest of RawMongo can safely reuse. The exported class, `ScramSHA256`, does not behave like an application-facing auth service. It behaves like a per-connection handshake worker that is created during socket startup, runs a SCRAM-SHA-256 exchange through `connection.command(...)`, and then disappears from the normal runtime path. That design is visible directly in `auth.js`, `pool.js`, and `mongo_client.js`. `auth.js` stores only a nonce on the instance, `pool.js` creates a fresh `ScramSHA256` during `Connection.handshake()`, and `mongo_client.js` feeds credentials into the pool during `connect()`. `index.js` does not re-export `ScramSHA256`, which reinforces that this module is internal infrastructure rather than package-root public API. `auth.js` lines 12–164; `pool.js` lines 86–122, 670–689; `mongo_client.js` lines 36–75; `index.js` lines 14–70.    

> **Note**
> Chapter 2 documented the callable API. This chapter explains the runtime model: when this module runs, what state it owns, what it depends on, and what guarantees it actually provides.

---

### **2. Where Authentication Sits in the RawMongo Stack**

Authentication is not initiated by `Db`, `Collection`, sessions, or queries. It starts much earlier, during connection bootstrap.

`MongoClient.connect()` parses the MongoDB URL, extracts `username`, `password`, and `authSource`, and constructs a `ConnectionPool` with those values. `ConnectionPool.connect()` warms the minimum pool size by creating physical `Connection` objects. Each `Connection.connect()` opens a TCP or TLS socket, then immediately runs `handshake()`. Inside `handshake()`, RawMongo sends `hello`, and only after that succeeds does it construct `new ScramSHA256()` and call `auth.execute(...)` when credentials are present. `mongo_client.js` lines 36–75; `pool.js` lines 54–122, 619–689.  

#### **2.1 End-to-end lifecycle**

```text picker
MongoClient.connect()
  -> parse URL
  -> extract username/password/authSource
  -> create ConnectionPool({ auth, authSource, minSize, maxSize, tls })
  -> pool.connect()
       -> _createConnection()
            -> new Connection(...)
            -> conn.connect()
                 -> open TCP/TLS socket
                 -> conn.handshake()
                      -> command({ hello: 1, $db: 'admin', client: ... })
                      -> if auth exists:
                           new ScramSHA256()
                           -> auth.execute(conn, { username, password, db: authSource || 'admin' })
                 -> connection becomes ready
```

This has two important consequences:

1. Authentication is **per physical socket**, not per command.
2. Session and transaction fields are attached later, after a ready connection has already been acquired from the pool. `mongo_client.js` lines 128–160; `pool.js` lines 89–122.  

#### **2.2 What runs before and after auth**

| Stage             | Module                               | What happens                                                          | Does `auth.js` participate? |
| ----------------- | ------------------------------------ | --------------------------------------------------------------------- | --------------------------- |
| URL parsing       | `mongo_client.js`                    | Reads host, port, credentials, auth source, pool sizes                | Indirectly                  |
| Pool warm-up      | `pool.js`                            | Creates minimum number of connections                                 | Indirectly                  |
| Socket open       | `pool.js` / `Connection`             | Opens TCP or TLS socket                                               | No                          |
| `hello` handshake | `pool.js` / `Connection.handshake()` | Sends `hello: 1` to admin DB                                          | No                          |
| SCRAM auth        | `auth.js`                            | Runs `saslStart` / `saslContinue` flow                                | Yes                         |
| Query execution   | `mongo_client.js`                    | Acquires ready connection, injects `$db`, session, transaction fields | No                          |

> **Tip**
> If a connection cannot authenticate, it never becomes a reusable pool entry. The failure happens during `conn.connect()` / `handshake()`, before the pool can use that socket for application commands. `pool.js` lines 58–66, 688–689. 

---

### **3. Core State Model**

The auth class is intentionally small. It stores one persistent field and keeps everything else local to a single `execute(...)` call.

#### **3.1 Persistent instance state**

| Field   | Type     | Created when | Used for           | Lifetime                 |
| ------- | -------- | ------------ | ------------------ | ------------------------ |
| `nonce` | `string` | constructor  | Client SCRAM nonce | Entire instance lifetime |

The constructor generates the nonce with `crypto.randomBytes(24).toString('base64')`. `auth.js` lines 12–15. 

#### **3.2 Per-execution transient state**

| Value                                   | Source                              | Purpose                         |
| --------------------------------------- | ----------------------------------- | ------------------------------- |
| `clientFirstMessageBare`                | local string                        | SCRAM client-first bare payload |
| `clientFirstMessage`                    | local string                        | GS2 header + bare payload       |
| `res1`                                  | `connection.command(...)`           | reply to `saslStart`            |
| `serverFirstMessage`                    | decoded `res1.payload`              | challenge string                |
| `parsed`                                | `_parsePayload(serverFirstMessage)` | extracts `r`, `s`, `i`          |
| `serverNonce`                           | `parsed.r`                          | must start with client nonce    |
| `salt`                                  | `Buffer.from(parsed.s, 'base64')`   | PBKDF2 input                    |
| `iterations`                            | `parseInt(parsed.i, 10)`            | PBKDF2 iteration count          |
| `saltedPassword`                        | `_hi(...)`                          | derived SCRAM password          |
| `clientKey` / `storedKey` / `serverKey` | HMAC / hash output                  | proof and signature derivation  |
| `clientProof`                           | `_xor(clientKey, clientSignature)`  | sent in final client message    |
| `serverSignature`                       | HMAC output                         | optionally compared with `v=`   |
| `res2` / optional `res3`                | `connection.command(...)`           | reply to later SASL steps       |

All of those are local variables inside `execute(...)`. The method does not cache them on the instance, and it does not mutate the caller’s credentials object. `auth.js` lines 22–117. 

#### **3.3 Why the small state surface matters**

Because RawMongo creates a fresh `ScramSHA256` inside `Connection.handshake()`, the nonce lifetime naturally aligns with one connection bootstrap. That keeps the auth object disposable and prevents later query execution from depending on retained handshake state. `pool.js` lines 108–118. 

> **Note**
> ✅ Confirmed: the auth instance does not track sockets, request IDs, timers, events, or pool membership. Those responsibilities stay in `Connection` and `ConnectionPool`. `pool.js` lines 17–52, 597–699. 

---

### **4. The SCRAM Flow, Step by Step**

#### **4.1 Step 0 — Instance creation**

The class constructor generates a Base64 nonce immediately:

```js picker
const auth = new ScramSHA256();
```

That nonce is the anchor for the later server nonce validation. `auth.js` lines 12–15. 

#### **4.2 Step 1 — Build and send `saslStart`**

The client-first message is assembled in two layers:

```js picker
const clientFirstMessageBare = `n=${username},r=${this.nonce}`;
const clientFirstMessage = `n,,${clientFirstMessageBare}`;
```

Then RawMongo sends:

```js picker
{
  saslStart: 1,
  mechanism: 'SCRAM-SHA-256',
  payload: Buffer.from(clientFirstMessage).toString('base64'),
  autoAuthorize: 1,
  $db: db || 'admin'
}
```

If `res1.ok === 0`, it throws `Auth Step 1 Failed: ${res1.errmsg}`. If `res1.done` is already true, the method returns early. `auth.js` lines 22–44. 

#### **4.3 Step 2 — Parse the server challenge**

The server reply payload is decoded from Base64 to UTF-8, then parsed with `_parsePayload(...)`.

Expected fields:

* `r` → combined server nonce
* `s` → Base64 salt
* `i` → iteration count

After parsing, the module enforces one critical invariant:

```js picker
if (!serverNonce.startsWith(this.nonce)) {
  throw new Error('Server nonce does not match client nonce (MITM attack?)');
}
```

That is the module’s explicit nonce continuity check. `auth.js` lines 46–59, 155–163. 

#### **4.4 Step 3 — Derive the proof**

The “crypto heavy lifting” is compact but explicit:

1. `saltedPassword = PBKDF2(password, salt, iterations, 32, 'sha256')`
2. `clientKey = HMAC(saltedPassword, "Client Key")`
3. `storedKey = SHA256(clientKey)`
4. `serverKey = HMAC(saltedPassword, "Server Key")`
5. `clientSignature = HMAC(storedKey, authMessage)`
6. `clientProof = XOR(clientKey, clientSignature)`
7. `serverSignature = HMAC(serverKey, authMessage)`

The channel-binding field is fixed as `c=biws`, and the auth message is:

```js picker
`${clientFirstMessageBare},${serverFirstMessage},${clientFinalMessageBare}`
```

No mechanism negotiation or alternate digest path exists in this file. `auth.js` lines 61–84, 124–152. 

#### **4.5 Step 4 — Send `saslContinue`**

The client-final bare payload is:

```js picker
const clientFinalMessageBare = `c=biws,r=${serverNonce}`;
```

The sent proof-bearing message is:

```js picker
const clientFinalMessage = `${clientFinalMessageBare},p=${clientProof.toString('base64')}`;
```

And the command is:

```js picker
{
  saslContinue: 1,
  conversationId: res1.conversationId,
  payload: Buffer.from(clientFinalMessage).toString('base64'),
  $db: db || 'admin'
}
```

If `res2.ok === 0`, RawMongo throws `Auth Step 2 Failed: ${res2.errmsg}`. `auth.js` lines 70–88. 

#### **4.6 Step 5 — Optional final acknowledgement**

If `res2.done` is false, the module sends one more `saslContinue` with an empty payload:

```js picker
{
  saslContinue: 1,
  conversationId: res2.conversationId,
  payload: Buffer.alloc(0),
  $db: db || 'admin'
}
```

If that final response fails, it throws `Auth Finalize Failed: ${res3.errmsg}`. If the conversation is still not done, it throws `Auth Handshake failed to complete.` `auth.js` lines 90–110. 

#### **4.7 Step 6 — Optional server-signature verification**

The method computes `serverSignature` earlier, but comparison is conditional:

```js picker
const parsedFinal = this._parsePayload(finalPayload);
if (parsedFinal.v && parsedFinal.v !== serverSignature.toString('base64')) {
  throw new Error('Server signature verification failed');
}
```

So the code verifies the server signature **only when `parsedFinal.v` exists**. `auth.js` lines 112–117. 

> **Warning**
> `finalPayload` is populated only from `res2.payload`. If a third SASL round-trip occurs, the code checks `res3.ok` and `res3.done`, but it does **not** decode `res3.payload` before the optional `v=` comparison. That is an important implementation fact for maintainers. `auth.js` lines 94–117. 

---

### **5. Command and Payload Shapes**

#### **5.1 Command sequence table**

| Phase        | Command        | Required fields set by this module                                  | Notes                           |
| ------------ | -------------- | ------------------------------------------------------------------- | ------------------------------- |
| Initial auth | `saslStart`    | `saslStart`, `mechanism`, `payload`, `autoAuthorize`, `$db`         | Uses `SCRAM-SHA-256` only       |
| Proof step   | `saslContinue` | `saslContinue`, `conversationId`, `payload`, `$db`                  | Sends client proof              |
| Final ack    | `saslContinue` | `saslContinue`, `conversationId`, `payload: Buffer.alloc(0)`, `$db` | Only when `res2.done === false` |

`auth.js` lines 33–39, 79–84, 102–107.  

#### **5.2 Parsed payload model**

The parsing helper is intentionally simple:

```js picker
_parsePayload(str) {
  return str.split(',').reduce((acc, part) => {
    const idx = part.indexOf('=');
    if (idx !== -1) {
      acc[part.substring(0, idx)] = part.substring(idx + 1);
    }
    return acc;
  }, {});
}
```

That means:

* payloads are assumed to be comma-separated
* only the first `=` splits key from value
* duplicate keys are overwritten by later entries
* segments without `=` are ignored

This is sufficient for the SCRAM payloads used here, but it is not a generalized schema-aware parser. `auth.js` lines 154–163. 

#### **5.3 Credentials flow**

| Source                   | Transformation                        | Final field             |          |                                    |
| ------------------------ | ------------------------------------- | ----------------------- | -------- | ---------------------------------- |
| MongoDB URL username     | `decodeURIComponent(parsed.username)` | `options.auth.username` |          |                                    |
| MongoDB URL password     | `decodeURIComponent(parsed.password)` | `options.auth.password` |          |                                    |
| `authSource` query param | defaults to `'admin'`                 | `options.authSource`    |          |                                    |
| `Connection.handshake()` | `this.options.authSource              |                         | 'admin'` | `db` passed to `auth.execute(...)` |
| `auth.execute(...)`      | `db                                   |                         | 'admin'` | `$db` in SCRAM commands            |

This two-layer defaulting means the auth database falls back to `admin` even when omitted. `mongo_client.js` lines 47–68; `pool.js` lines 108–118; `auth.js` lines 33–39, 79–84, 102–107.   

---

### **6. Ownership Boundaries**

A good mental model is to treat `ScramSHA256` as a **pure handshake worker with transport callbacks**.

#### **6.1 What this module owns**

| Owned by `auth.js`       | Description                                   |
| ------------------------ | --------------------------------------------- |
| Nonce generation         | Creates one Base64 client nonce per instance  |
| SCRAM message assembly   | Builds client-first and client-final messages |
| Challenge parsing        | Reads `r`, `s`, `i`, and optionally `v`       |
| Cryptographic derivation | PBKDF2, HMAC, SHA-256, XOR                    |
| Auth failure decisions   | Throws on step failures and mismatches        |

`auth.js` lines 12–117, 124–163. 

#### **6.2 What this module does not own**

| Not owned by `auth.js`            | Actual owner                               |
| --------------------------------- | ------------------------------------------ |
| Socket creation / TCP / TLS       | `Connection.connect()` in `pool.js`        |
| `hello` command                   | `Connection.handshake()` in `pool.js`      |
| Request ID correlation            | `Connection.command()` / `pendingRequests` |
| Inbound buffering and decode      | `Connection` + `WireProtocol`              |
| Pool lifecycle                    | `ConnectionPool`                           |
| Session and transaction injection | `MongoClient.executeCommand()`             |
| Package-root export surface       | `index.js`                                 |

`pool.js` lines 54–150, 597–699; `mongo_client.js` lines 128–160; `index.js` lines 14–70.   

> **Warning**
> Because `ScramSHA256` is not exported from `src/rawmongo/index.js`, importing it directly means you are depending on an internal module path rather than the package-root public surface. `index.js` lines 17–70. 

---

### **7. State Transitions and Failure Gates**

#### **7.1 Transition map**

```text picker
new ScramSHA256()
  -> nonce ready
  -> send saslStart
  -> parse server-first payload
  -> verify nonce prefix
  -> derive proof + server signature
  -> send saslContinue
  -> maybe send final empty continue
  -> maybe compare server signature
  -> success (Promise resolves)
```

#### **7.2 Failure gates**

| Transition point           | Condition                             | Result                                                    |
| -------------------------- | ------------------------------------- | --------------------------------------------------------- |
| After `saslStart`          | `res1.ok === 0`                       | `Auth Step 1 Failed: ...`                                 |
| After challenge parse      | `!serverNonce.startsWith(this.nonce)` | `Server nonce does not match client nonce (MITM attack?)` |
| After proof continue       | `res2.ok === 0`                       | `Auth Step 2 Failed: ...`                                 |
| After final ack            | `res3.ok === 0`                       | `Auth Finalize Failed: ...`                               |
| After final ack            | `!res3.done`                          | `Auth Handshake failed to complete.`                      |
| Optional mutual auth check | `parsedFinal.v !== serverSignature`   | `Server signature verification failed`                    |

`auth.js` lines 41–44, 57–59, 86–88, 101–109, 114–116. 

#### **7.3 Early-return branch**

There is one unusual but explicit branch:

```js picker
if (res1.done) return;
```

The comment says this “should not happen for SCRAM,” but the code still accepts it for safety. So the state machine includes an early-success path immediately after `saslStart`. `auth.js` line 44. 

---

### **8. Practical Implications for Real RawMongo Usage**

#### **8.1 Authentication happens during `connect()`, not first query**

Because the pool warms connections inside `MongoClient.connect()`, auth failures surface during connection startup rather than only when a later CRUD command runs. `mongo_client.js` lines 59–75; `pool.js` lines 619–625, 670–689.  

#### **8.2 Pool size affects how many auth handshakes happen at startup**

`ConnectionPool.connect()` creates `minPoolSize` connections immediately. If that value is greater than `1`, multiple sockets may authenticate during startup. `mongo_client.js` lines 52–68; `pool.js` lines 619–625.  

#### **8.3 Sessions and transactions are separate from auth**

Sessions are attached later in `MongoClient.executeCommand()`, where RawMongo injects `lsid`, `txnNumber`, `autocommit`, and `startTransaction` as needed. That logic is downstream of pool acquisition, so auth is not repeated per session or transaction. `mongo_client.js` lines 128–160. 

#### **8.4 The runtime is Node-only**

This file imports `node:crypto` and `node:buffer`, and its real integration path is through socket-based connection code in `pool.js`. That makes it a server-side driver primitive, not a browser API. `auth.js` lines 5–6; `pool.js` lines 5–9, 54–73.  

---

### **9. Instrumented Examples**

#### **9.1 Observe the exact command flow with a fake connection**

This example does not prove the cryptographic correctness of a real server exchange. It demonstrates the lifecycle shape: one `saslStart`, then one `saslContinue`, with success represented by a resolved promise.

```js picker
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from './src/rawmongo/core/auth.js';

const auth = new ScramSHA256();
auth.nonce = 'fixed-client-nonce';

const seen = [];

const connection = {
  async command(doc) {
    seen.push(doc);

    if (doc.saslStart === 1) {
      const serverFirstMessage = [
        `r=${auth.nonce}-server`,
        `s=${Buffer.from('demo-salt').toString('base64')}`,
        'i=15000'
      ].join(',');

      return {
        ok: 1,
        done: false,
        conversationId: 7,
        payload: Buffer.from(serverFirstMessage).toString('base64')
      };
    }

    if (doc.saslContinue === 1) {
      return {
        ok: 1,
        done: true
      };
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

##### **What this shows**

* the auth object depends only on `connection.command(...)`
* the nonce is embedded into the client-first message
* `conversationId` flows from the first reply into the second command
* success resolves to `undefined`

#### **9.2 Understand how RawMongo reaches `auth.js` in production**

This is the real supported path for applications:

```js picker
import MongoClient from './src/rawmongo/index.js';

const client = new MongoClient(
  'mongodb://app_user:secret@127.0.0.1:27017/app?authSource=admin&minPoolSize=2'
);

await client.connect();

// At this point, the pool has already created its minimum connections,
// each connection has already run hello,
// and each authenticated socket is already ready for reuse.

await client.close();
```

##### **What this shows**

* auth is configured from the URL
* pool warm-up can trigger more than one auth handshake
* authentication occurs before ordinary commands are executed

`mongo_client.js` lines 36–75; `pool.js` lines 619–689.  

---

### **10. Summary**

The right mental model for `auth.js` is:

* **one auth worker per connection bootstrap**
* **one persistent field (`nonce`) per auth instance**
* **all SCRAM state local to a single `execute(...)` call**
* **transport delegated entirely to `connection.command(...)`**
* **socket, buffering, pooling, and session logic owned elsewhere**

That makes `ScramSHA256` small, explicit, and easy to audit. It also means the module should be understood as an internal connection-stage primitive, not as a general-purpose app auth abstraction. `auth.js` lines 12–164; `pool.js` lines 89–122, 670–689; `index.js` lines 17–70.   