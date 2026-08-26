---
title: Exhaustive API Reference
description: CHAPTER 2 — Exhaustive API Reference
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/exhaustive-api
category: Exhaustive API
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Chapter Scope**

This chapter documents the full API surface of `src/rawmongo/core/auth.js` as implemented in code. The file exports one class, `ScramSHA256`, and that class contains one operational method, `execute(connection, credentials)`, plus several underscore-prefixed helper methods that explain how the SCRAM proof is derived. The public export is small, but the runtime contract is strict: Node.js only, a connection object with `command(...)`, MongoDB-style command replies, and credentials that are passed through with very little normalization.

> **Warning**
> The class is exported from this file, but it behaves like a low-level driver primitive. The helper methods are callable in JavaScript, yet they should be treated as internal machinery rather than stable extension points.

---

### **2. Top-Level Export Surface**

| Export        | Type  | Purpose                                                                   | Stable?                          |
| ------------- | ----- | ------------------------------------------------------------------------- | -------------------------------- |
| `ScramSHA256` | Class | Performs a SCRAM-SHA-256 SASL conversation over `connection.command(...)` | ⚠️ Internal driver-facing export |

This module exports nothing else.

---

### **3. `ScramSHA256` Class**

#### **3.1 Signature**

```js picker
export class ScramSHA256 {
  constructor()
  async execute(connection, credentials)
  _hi(password, salt, iterations)
  _hmac(key, data)
  _h(data)
  _xor(a, b)
  _parsePayload(str)
}
```

#### **3.2 What the class owns**

A `ScramSHA256` instance owns exactly one piece of persistent state:

| State   | Type     | Set when    | Meaning                                                    |
| ------- | -------- | ----------- | ---------------------------------------------------------- |
| `nonce` | `string` | constructor | Base64-encoded client nonce used in the SCRAM conversation |

That state is created once in the constructor and then reused by every call to `execute(...)` on the same instance.

> **Note**
> ✅ Confirmed: `execute(...)` does **not** regenerate the nonce. Reusing the same instance means reusing the same client nonce. RawMongo’s own connection layer avoids this by constructing a fresh `ScramSHA256` per handshake.

#### **3.3 Runtime environment**

| Requirement          | Status   | Notes                                     |
| -------------------- | -------- | ----------------------------------------- |
| Node.js runtime      | Required | Uses `node:crypto` and `node:buffer`      |
| Browser support      | No       | No browser path exists in this file       |
| TCP/TLS ownership    | None     | This class does not open or close sockets |
| Compatible transport | Required | Needs `connection.command(doc)`           |

---

### **4. Constructor Reference**

#### **4.1 `new ScramSHA256()`**

##### **Signature**

```js picker
const auth = new ScramSHA256();
```

##### **Parameters**

This constructor accepts no parameters.

##### **Return value**

A new `ScramSHA256` instance.

##### **Side effects**

On construction, the class generates a random nonce:

```js picker
this.nonce = crypto.randomBytes(24).toString('base64');
```

That means:

* 24 random bytes are requested from Node’s crypto subsystem
* the nonce is stored as a Base64 string
* the constructor immediately initializes instance state

##### **State changes**

| Change           | Description                                    |
| ---------------- | ---------------------------------------------- |
| `this.nonce` set | A fresh Base64 nonce is stored on the instance |

##### **Emitted events**

This constructor emits no events.

##### **Throws / errors**

This file does not wrap constructor errors. If Node’s crypto layer throws while generating random bytes, that failure propagates to the caller.

##### **Cleanup / lifecycle**

The constructor allocates no sockets, streams, timers, or handles that require explicit cleanup.

##### **Examples**

##### **Example 1 — Create an auth object**

```js picker
import { ScramSHA256 } from './src/rawmongo/core/auth.js';

const auth = new ScramSHA256();

console.log(auth.nonce);
console.log(typeof auth.nonce); // "string"
```

###### **Example 2 — Force a deterministic nonce in tests**

```js picker
import { ScramSHA256 } from './src/rawmongo/core/auth.js';

const auth = new ScramSHA256();

// Override after construction for deterministic fixtures/tests.
auth.nonce = 'fixed-client-nonce';

console.log(auth.nonce); // fixed-client-nonce
```

> **Tip**
> Overriding `nonce` is useful in low-level tests because it makes the generated SCRAM messages reproducible.

---

### **5. Public Operational API**

#### **5.1 `await execute(connection, credentials)`**

##### **Signature**

```js picker
await auth.execute(connection, credentials);
```

##### **Parameters**

| Parameter     | Type     | Required | Meaning                                      | Notes                                          |
| ------------- | -------- | -------- | -------------------------------------------- | ---------------------------------------------- |
| `connection`  | `object` | Yes      | Transport wrapper used to send SASL commands | Must provide `async command(doc)`              |
| `credentials` | `object` | Yes      | Authentication input                         | Destructured into `{ username, password, db }` |

##### **Credentials object**

| Option     | Type     |   Default | Meaning                 | Notes                                           |
| ---------- | -------- | --------: | ----------------------- | ----------------------------------------------- |
| `username` | `string` |      none | MongoDB username        | Inserted directly into the client-first message |
| `password` | `string` |      none | MongoDB password        | Passed directly to PBKDF2                       |
| `db`       | `string` | `"admin"` | Authentication database | Uses <code>db &#124;&#124; 'admin'</code>, so any falsy value falls back to `"admin"` |

> **Warning**
> `db || 'admin'` means `undefined`, `null`, `''`, `0`, and `false` all resolve to `"admin"`.

##### **Expected connection contract**

`execute(...)` assumes a connection object shaped like this:

```js picker
const connection = {
  async command(doc) {
    // send doc to MongoDB and return a reply document
  }
};
```

### **Expected reply fields**

| Reply field      | Used by                | Purpose                                                         |
| ---------------- | ---------------------- | --------------------------------------------------------------- |
| `ok`             | all reply steps        | Numeric success indicator; this code checks `=== 0` for failure |
| `done`           | `res1`, `res2`, `res3` | Indicates whether the SASL conversation has finished            |
| `payload`        | `res1`, `res2`         | Base64-encoded SCRAM server payload                             |
| `conversationId` | `res1`, `res2`         | Passed into subsequent `saslContinue` commands                  |
| `errmsg`         | failure paths          | Appended to thrown error messages                               |

> **Important**
> The implementation compares `ok` with the numeric value `0`. A custom transport should return MongoDB-style numeric `ok` values (`1` / `0`), not booleans.

---

### **5.2 Return value**

`execute(...)` returns:

```js picker
Promise<void>
```

On success it resolves with `undefined`. It does **not** return:

* an authenticated wrapper
* a token
* a session object
* a server signature
* a modified credentials object

Authentication success is represented by the absence of an exception.

---

#### **5.3 What `execute(...)` does**

##### **Step 1 — Build and send `saslStart`**

It constructs these values:

```js picker
const clientFirstMessageBare = `n=${username},r=${this.nonce}`;
const clientFirstMessage = `n,,${clientFirstMessageBare}`;
```

Then it sends:

```js picker
{
  saslStart: 1,
  mechanism: 'SCRAM-SHA-256',
  payload: Buffer.from(clientFirstMessage).toString('base64'),
  autoAuthorize: 1,
  $db: db || 'admin'
}
```

##### **Step 2 — Parse the server challenge**

It decodes the server payload and extracts:

* `r` → server nonce
* `s` → Base64 salt
* `i` → iteration count

The parsing logic expects comma-separated `key=value` segments.

##### **Step 3 — Derive the proof**

It computes:

* `saltedPassword` with PBKDF2-HMAC-SHA-256
* `clientKey`
* `storedKey`
* `serverKey`
* `clientSignature`
* `clientProof`
* `serverSignature`

Then it builds:

```js picker
const clientFinalMessageBare = `c=biws,r=${serverNonce}`;
const clientFinalMessage = `${clientFinalMessageBare},p=${clientProof.toString('base64')}`;
```

And sends:

```js picker
{
  saslContinue: 1,
  conversationId: res1.conversationId,
  payload: Buffer.from(clientFinalMessage).toString('base64'),
  $db: db || 'admin'
}
```

##### **Step 4 — Optionally finalize**

If `res2.done` is false, it sends one final acknowledgement command:

```js picker
{
  saslContinue: 1,
  conversationId: res2.conversationId,
  payload: Buffer.alloc(0),
  $db: db || 'admin'
}
```

##### **Step 5 — Optionally verify server signature**

The class parses `res2.payload` and, only when that parsed payload includes `v=...`, compares it against the computed `serverSignature`.

---

#### **5.4 Side effects**

| Side effect                                              | Happens? | Notes                                                          |
| -------------------------------------------------------- | -------- | -------------------------------------------------------------- |
| Sends network commands through `connection.command(...)` | Yes      | 2 or 3 commands                                                |
| Mutates `this.nonce`                                     | No       | Reads only                                                     |
| Mutates `credentials`                                    | No       | Destructures only                                              |
| Writes to `connection` properties directly               | No       | Only calls `command(...)`                                      |
| Allocates Buffers                                        | Yes      | For encoded payloads, salt, XOR output, empty finalize payload |
| Performs crypto work                                     | Yes      | PBKDF2, HMAC, SHA-256                                          |

---

#### **5.5 State changes**

| Operation      | Instance state change | Notes                     |
| -------------- | --------------------- | ------------------------- |
| Constructor    | `nonce` initialized   | Persistent across calls   |
| `execute(...)` | None                  | Uses local variables only |

> **Note**
> ✅ Confirmed: the SCRAM conversation state is not stored on the instance after `execute(...)` completes.

---

#### **5.6 Emitted events**

| Event | Payload | When it fires              | Notes                                                                         |
| ----- | ------- | -------------------------- | ----------------------------------------------------------------------------- |
| None  | —       | This class emits no events | Any surrounding connection object may emit events, but `ScramSHA256` does not |

---

#### **5.7 Throws / error behavior**

These are the explicit errors thrown by this file.

| Condition                                            | Exact error text                                          |
| ---------------------------------------------------- | --------------------------------------------------------- |
| `res1.ok === 0`                                      | `Auth Step 1 Failed: ${res1.errmsg}`                      |
| server nonce does not start with client nonce        | `Server nonce does not match client nonce (MITM attack?)` |
| `res2.ok === 0`                                      | `Auth Step 2 Failed: ${res2.errmsg}`                      |
| `res3.ok === 0`                                      | `Auth Finalize Failed: ${res3.errmsg}`                    |
| final acknowledgement still not complete             | `Auth Handshake failed to complete.`                      |
| parsed `v=` does not match computed server signature | `Server signature verification failed`                    |

Additional failures can also bubble from underlying operations because the method performs no broad error wrapping around:

* `connection.command(...)`
* `Buffer.from(...)`
* `parseInt(...)` consumers later in crypto
* `crypto.pbkdf2(...)`
* `crypto.createHmac(...)`
* `crypto.createHash(...)`

##### **Practical meaning**

* malformed `credentials` are not validated early
* malformed server payloads are not normalized into custom RawMongo errors
* transport errors propagate as-is unless the caller catches them

---

#### **5.8 Cleanup / resource lifecycle**

`execute(...)` performs no cleanup because it owns no long-lived resources.

It does **not**:

* close the connection
* destroy the socket
* clear timers
* register listeners
* retain pending state after completion

The caller remains responsible for connection lifecycle before and after authentication.

---

#### **5.9 Runtime assumptions and limitations**

##### **Confirmed behavior**

* fixed mechanism: `SCRAM-SHA-256`
* fixed PBKDF2 length: `32`
* fixed digest: `sha256`
* fixed `autoAuthorize: 1`
* fixed channel binding marker: `c=biws`
* fixed default auth database fallback: `"admin"`

##### **No built-in support for**

* mechanism negotiation
* SCRAM-SHA-1
* retries
* timeouts
* logging hooks
* metrics hooks
* SASLprep or credential normalization
* username escaping for SCRAM reserved characters
* transport encryption

> **Warning**
> The username is interpolated directly into `n=${username},r=${nonce}`. This file does not escape the username before building the SCRAM message.

---

#### **5.10 Important edge cases**

##### **Early success on `res1.done`**

If the first reply returns `done: true`, the method returns immediately:

```js picker
if (res1.done) return;
```

That means no proof derivation and no server-signature verification occur in that path.

##### **Final signature verification is conditional**

The server signature is checked only when `parsedFinal.v` exists. If the parsed final payload does not contain `v`, the method does not throw.

##### **Third response payload is not parsed**

If a third `saslContinue` happens, the code verifies only:

* `res3.ok !== 0`
* `res3.done === true`

It does **not** parse `res3.payload` into `finalPayload`. In other words, only `res2.payload` participates in the optional `v=` comparison.

This is an important implementation detail for anyone extending the driver.

---

#### **5.11 Examples**

##### **Example 1 — Successful low-level handshake against a fake transport**

This example is runnable and exercises the expected `connection.command(...)` contract without needing a real server.

```js picker
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from './src/rawmongo/core/auth.js';

const auth = new ScramSHA256();
auth.nonce = 'fixed-client-nonce';

const fakeConnection = {
  async command(cmd) {
    if (cmd.saslStart === 1) {
      const serverFirstMessage = [
        `r=${auth.nonce}-server`,
        `s=${Buffer.from('demo-salt').toString('base64')}`,
        'i=15000'
      ].join(',');

      return {
        ok: 1,
        done: false,
        conversationId: 42,
        payload: Buffer.from(serverFirstMessage).toString('base64')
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

console.log('Authentication completed');
```

##### **Example 2 — Catch a nonce mismatch**

```js picker
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from './src/rawmongo/core/auth.js';

const auth = new ScramSHA256();
auth.nonce = 'client-nonce';

const badConnection = {
  async command(cmd) {
    if (cmd.saslStart === 1) {
      const serverFirstMessage = [
        'r=wrong-server-nonce',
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

    throw new Error('Unexpected command');
  }
};

try {
  await auth.execute(badConnection, {
    username: 'alice',
    password: 'secret',
    db: 'admin'
  });
} catch (err) {
  console.error(err.message);
  // Server nonce does not match client nonce (MITM attack?)
}
```

##### **Example 3 — Wrap it in a reusable internal helper**

```js picker
import { ScramSHA256 } from './src/rawmongo/core/auth.js';

export async function authenticateConnection(connection, authConfig) {
  const auth = new ScramSHA256();

  await auth.execute(connection, {
    username: authConfig.username,
    password: authConfig.password,
    db: authConfig.db || 'admin'
  });

  return connection;
}
```

---

### **6. Important Internal Machinery**

The following methods are part of the exported class and can technically be called, but their underscore naming and usage pattern show that they exist to support `execute(...)`, not to define a separate stable public API.

#### **6.1 Internal member table**

| Member                            | Kind   | Purpose                               | Returns           | Notes                |
| --------------------------------- | ------ | ------------------------------------- | ----------------- | -------------------- |
| `_hi(password, salt, iterations)` | method | PBKDF2-HMAC-SHA-256 key derivation    | `Promise<Buffer>` | 32-byte output       |
| `_hmac(key, data)`                | method | HMAC-SHA-256 digest                   | `Buffer`          | Synchronous          |
| `_h(data)`                        | method | SHA-256 digest                        | `Buffer`          | Synchronous          |
| `_xor(a, b)`                      | method | XOR two buffers                       | `Buffer`          | Uses `a.length` only |
| `_parsePayload(str)`              | method | Parse `key=value,key2=value2` strings | `Object`          | Plain object result  |

---

#### **6.2 `_hi(password, salt, iterations)`**

##### **Signature**

```js picker
const derived = await auth._hi(password, salt, iterations);
```

##### **What it does**

Wraps Node’s callback-based `crypto.pbkdf2(...)` in a promise:

* password: caller-provided password
* salt: server-provided salt buffer
* iterations: parsed iteration count
* output length: `32`
* digest: `'sha256'`

##### **Return value**

A `Promise` that resolves to a `Buffer`.

##### **Behavior notes**

* no input validation is added here
* any `crypto.pbkdf2(...)` error rejects the promise
* the output length is hard-coded to 32 bytes

---

#### **6.3 `_hmac(key, data)`**

##### **Signature**

```js picker
const digest = auth._hmac(key, data);
```

##### **What it does**

Runs:

```js picker
crypto.createHmac('sha256', key).update(data).digest();
```

##### **Return value**

A `Buffer`.

##### **Behavior notes**

* synchronous
* fixed algorithm: SHA-256
* no extra wrapping or normalization

---

#### **6.4 `_h(data)`**

##### **Signature**

```js picker
const digest = auth._h(data);
```

##### **What it does**

Runs:

```js picker
crypto.createHash('sha256').update(data).digest();
```

### **Return value**

A `Buffer`.

---

#### **6.5 `_xor(a, b)`**

##### **Signature**

```js picker
const out = auth._xor(a, b);
```

##### **What it does**

Allocates a result buffer with `Buffer.allocUnsafe(a.length)` and fills it byte-by-byte:

```js picker
result[i] = a[i] ^ b[i];
```

##### **Return value**

A `Buffer` of length `a.length`.

##### **Behavior notes**

* the method does not validate equal buffer lengths
* it assumes the caller passes compatible inputs
* in this file, it is used for `clientKey XOR clientSignature`

---

#### **6.6 `_parsePayload(str)`**

##### **Signature**

```js picker
const parsed = auth._parsePayload(str);
```

##### **What it does**

Parses a SCRAM payload like:

```txt
r=nonce,s=base64salt,i=15000
```

Implementation behavior:

* splits on commas
* finds the first `=`
* uses the substring before `=` as the key
* uses the substring after `=` as the value
* ignores segments with no `=`

##### **Return value**

A plain JavaScript object.

##### **Behavior notes**

* empty string returns an empty object
* duplicate keys are overwritten by later entries
* values may still contain `=` characters because only the first `=` is treated as the separator

###### **Illustration**

```js picker
import { ScramSHA256 } from './src/rawmongo/core/auth.js';

const auth = new ScramSHA256();

console.log(auth._parsePayload('r=abc,s=ZGVtbw==,i=15000'));
// { r: 'abc', s: 'ZGVtbw==', i: '15000' }
```

> **Note**
> This helper is useful to understand the implementation, but it should not be treated as a general-purpose parser API.

---

### **7. Public API vs Internal Boundary**

#### **7.1 Public API**

The file’s exported API surface is:

* `ScramSHA256`

That is the unit RawMongo’s connection layer constructs and executes.

#### **7.2 Important internal machinery**

The methods below are critical to understanding behavior but are not stable surface area:

* `_hi(...)`
* `_hmac(...)`
* `_h(...)`
* `_xor(...)`
* `_parsePayload(...)`

#### **7.3 Not part of the stable API**

These behaviors should be considered implementation detail rather than long-term contract:

* exact helper method names
* the fact that final verification reads only `res2.payload`
* the use of `db || 'admin'` instead of stricter defaulting
* the direct username interpolation behavior
* the lack of internal input validation

---

### **8. Configuration and Fixed Behavior Deep Dive**

This module has very little configuration. Most of its behavior is hard-coded.

#### **8.1 Effective configuration table**

| Setting                     | Value in code             | Configurable?  |          |     |
| --------------------------- | ------------------------- | -------------- | -------- | --- |
| mechanism                   | `SCRAM-SHA-256`           | No             |          |     |
| client nonce bytes          | `24`                      | No             |          |     |
| nonce encoding              | Base64                    | No             |          |     |
| PBKDF2 digest               | `sha256`                  | No             |          |     |
| PBKDF2 output length        | `32`                      | No             |          |     |
| `autoAuthorize`             | `1`                       | No             |          |     |
| final channel-binding field | `c=biws`                  | No             |          |     |
| auth database               | `credentials.db           |                | 'admin'` | Yes |
| connection transport        | `connection.command(...)` | Yes, by caller |          |     |

#### **8.2 What callers can actually influence**

Callers control only:

* the connection implementation
* `username`
* `password`
* `db`

Everything else is fixed by source code.

#### **8.3 Recommended usage pattern**

For internal correctness and predictable nonce handling:

```js picker
const auth = new ScramSHA256();
await auth.execute(connection, credentials);
```

Use a fresh instance per authentication attempt.

---

### **9. Chapter Summary**

`auth.js` exposes a single low-level class, `ScramSHA256`, whose practical public contract is simple: construct it, call `execute(...)`, and handle success or thrown errors. Internally, the implementation is intentionally narrow: fixed SCRAM-SHA-256, fixed crypto primitives, a single stored nonce, no event system, no cleanup responsibilities, and very little input normalization. That makes it straightforward to reason about, but it also means callers must respect the transport contract and should not assume convenience behaviors that the code does not implement.
