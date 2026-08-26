---
title: Cryptographic 
description: CHAPTER 20 — Cryptographic Derivation Details and Helper Method Contracts
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/cryptographic-derivation
category: Cryptographic
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Scope**

This chapter documents the cryptographic helper methods inside `src/rawmongo/core/auth.js` and how they fit into the SCRAM-SHA-256 proof derivation sequence.

The goal is not to teach SCRAM generally. The goal is to document exactly what this RawMongo module does:

* derive a salted password with PBKDF2-HMAC-SHA-256
* compute HMAC-SHA-256 client/server keys
* hash the client key with SHA-256
* XOR two digest buffers to produce the client proof
* compare the computed server signature only when a parsed `v=` value exists

The relevant code lives entirely inside `ScramSHA256.execute(...)` and the helper methods `_hi(...)`, `_hmac(...)`, `_h(...)`, `_xor(...)`, and `_parsePayload(...)` (`auth.js`:64-117, `auth.js`:124-163).

> **Warning**
> These helpers are methods on an exported class, but their underscore names and usage pattern mark them as implementation machinery. They should not be documented as stable public utility APIs.

---

### **2. Cryptographic Flow at a Glance**

Inside `execute(...)`, the cryptographic section begins after the server-first SCRAM payload has been decoded, parsed, and nonce-checked.

#### **2.1 Source-level sequence**

```js picker
const saltedPassword = await this._hi(password, salt, iterations);

const clientKey = this._hmac(saltedPassword, "Client Key");
const storedKey = this._h(clientKey);
const serverKey = this._hmac(saltedPassword, "Server Key");

const clientFinalMessageBare = `c=biws,r=${serverNonce}`;
const authMessage = `${clientFirstMessageBare},${serverFirstMessage},${clientFinalMessageBare}`;

const clientSignature = this._hmac(storedKey, authMessage);
const clientProof = this._xor(clientKey, clientSignature);
const serverSignature = this._hmac(serverKey, authMessage);
```

This is the full proof/signature derivation path in the file (`auth.js`:64-75).

#### **2.2 Dependency diagram**

```text
password + salt + iterations
        |
        v
_hi(...)
        |
        v
saltedPassword
   |                    |
   v                    v
_hmac("Client Key")     _hmac("Server Key")
   |                    |
   v                    v
clientKey              serverKey
   |                    |
   v                    v
_h(clientKey)           _hmac(serverKey, authMessage)
   |                    |
   v                    v
storedKey              serverSignature
   |
   v
_hmac(storedKey, authMessage)
   |
   v
clientSignature
   |
   v
_xor(clientKey, clientSignature)
   |
   v
clientProof
```

#### **2.3 What is sent vs what is only computed**

| Value             |        Sent to server? | Purpose                                   |
| ----------------- | ---------------------: | ----------------------------------------- |
| `saltedPassword`  |                     No | intermediate derived secret               |
| `clientKey`       |                     No | intermediate proof material               |
| `storedKey`       |                     No | intermediate signature material           |
| `serverKey`       |                     No | intermediate server verification material |
| `clientSignature` |                     No | intermediate proof material               |
| `clientProof`     | Yes, as Base64 in `p=` | proves password knowledge                 |
| `serverSignature` |                     No | compared against `v=` when present        |

Only the Base64-encoded `clientProof` becomes part of the outgoing client-final SCRAM message (`auth.js`:77-84).

---

### **3. Helper Method Reference**

#### **3.1 Helper overview**

| Helper                            | Kind              | Algorithm / behavior               | Return type       | Async? |
| --------------------------------- | ----------------- | ---------------------------------- | ----------------- | ------ |
| `_hi(password, salt, iterations)` | derivation helper | PBKDF2 with SHA-256, length `32`   | `Promise<Buffer>` | Yes    |
| `_hmac(key, data)`                | digest helper     | HMAC-SHA-256                       | `Buffer`          | No     |
| `_h(data)`                        | digest helper     | SHA-256 hash                       | `Buffer`          | No     |
| `_xor(a, b)`                      | buffer helper     | bytewise XOR using `a.length`      | `Buffer`          | No     |
| `_parsePayload(str)`              | parser helper     | comma-separated `key=value` parser | object            | No     |

All helpers are instance methods on `ScramSHA256` (`auth.js`:124-163).

---

### **4. `_hi(password, salt, iterations)`**

#### **4.1 Signature**

```js picker
const saltedPassword = await auth._hi(password, salt, iterations);
```

#### **4.2 Source behavior**

The helper wraps Node’s callback-based `crypto.pbkdf2(...)` in a `Promise`:

```js picker
crypto.pbkdf2(password, salt, iterations, 32, 'sha256', (err, derivedKey) => {
  if (err) reject(err);
  else resolve(derivedKey);
});
```

(`auth.js`:124-131)

#### **4.3 Parameter table**

| Parameter    | Expected type                                 | Source of value                      |
| ------------ | --------------------------------------------- | ------------------------------------ |
| `password`   | string or Node-accepted PBKDF2 password input | `credentials.password`               |
| `salt`       | `Buffer`                                      | decoded from parsed server field `s` |
| `iterations` | number                                        | `parseInt(parsed.i, 10)`             |

#### **4.4 Fixed settings**

| Setting     | Value                               |
| ----------- | ----------------------------------- |
| key length  | `32`                                |
| digest      | `'sha256'`                          |
| async style | Promise wrapper around callback API |

#### **4.5 Return value**

A `Promise<Buffer>` resolving to the derived key.

#### **4.6 Error behavior**

The helper does not wrap or rename PBKDF2 errors. If `crypto.pbkdf2(...)` calls back with `err`, the promise rejects with that original error (`auth.js`:125-130).

#### **4.7 Important notes**

* There is no module-local validation for `iterations`.
* There is no module-local validation for `salt`.
* There is no module-local password normalization step before PBKDF2.
* The helper output length is fixed to 32 bytes.

> **Note**
> `_hi(...)` is the only async cryptographic helper in this file. Every later digest/XOR step runs synchronously after the derived key resolves.

---

### **5. `_hmac(key, data)`**

#### **5.1 Signature**

```js picker
const digest = auth._hmac(key, data);
```

#### **5.2 Source behavior**

The helper computes:

```js picker
crypto.createHmac('sha256', key).update(data).digest();
```

(`auth.js`:134-137)

#### **5.3 Parameter table**

| Parameter | Expected role | Examples in this module                       |
| --------- | ------------- | --------------------------------------------- |
| `key`     | HMAC key      | `saltedPassword`, `storedKey`, `serverKey`    |
| `data`    | HMAC input    | `"Client Key"`, `"Server Key"`, `authMessage` |

#### **5.4 Return value**

A `Buffer` containing the HMAC-SHA-256 digest.

#### **5.5 Uses inside `execute(...)`**

| Call                                  | Purpose                  |
| ------------------------------------- | ------------------------ |
| `_hmac(saltedPassword, "Client Key")` | derive `clientKey`       |
| `_hmac(saltedPassword, "Server Key")` | derive `serverKey`       |
| `_hmac(storedKey, authMessage)`       | derive `clientSignature` |
| `_hmac(serverKey, authMessage)`       | derive `serverSignature` |

#### **5.6 Error behavior**

The helper does not catch errors from `crypto.createHmac(...)`, `.update(...)`, or `.digest()`. Any thrown error propagates to the caller.

---

### **6. `_h(data)`**

#### **6.1 Signature**

```js picker
const digest = auth._h(data);
```

#### **6.2 Source behavior**

The helper computes:

```js picker
crypto.createHash('sha256').update(data).digest();
```

(`auth.js`:139-142)

#### **6.3 Return value**

A `Buffer` containing the SHA-256 digest of `data`.

#### **6.4 Use inside `execute(...)`**

The file uses `_h(...)` once:

```js picker
const storedKey = this._h(clientKey);
```

(`auth.js`:67)

So the only confirmed purpose of `_h(...)` in this module is deriving `storedKey` from `clientKey`.

#### **6.5 Error behavior**

The helper does not catch errors from `crypto.createHash(...)`, `.update(...)`, or `.digest()`. Any thrown error propagates to the caller.

---

### **7. `_xor(a, b)`**

#### **7.1 Signature**

```js picker
const result = auth._xor(a, b);
```

#### **7.2 Source behavior**

```js picker
const length = a.length;
const result = Buffer.allocUnsafe(length);

for (let i = 0; i < length; i++) {
  result[i] = a[i] ^ b[i];
}

return result;
```

(`auth.js`:145-151)

#### **7.3 Parameter table**

| Parameter | Expected type                                          | Current source use |
| --------- | ------------------------------------------------------ | ------------------ |
| `a`       | `Buffer`-like object with `length` and numeric indexes | `clientKey`        |
| `b`       | `Buffer`-like object with numeric indexes              | `clientSignature`  |

#### **7.4 Return value**

A `Buffer` with length `a.length`.

#### **7.5 Use inside `execute(...)`**

The file uses `_xor(...)` once:

```js picker
const clientProof = this._xor(clientKey, clientSignature);
```

(`auth.js`:74)

#### **7.6 Important constraints**

`_xor(...)` does **not** validate that:

* `a` is a Buffer
* `b` is a Buffer
* `a.length === b.length`
* either input is non-empty

In the current SCRAM flow, `clientKey` and `clientSignature` are both SHA-256-sized Buffers, so they are expected to be compatible. But the helper itself does not enforce that.

#### **7.7 `Buffer.allocUnsafe(...)` note**

The helper uses `Buffer.allocUnsafe(length)`, then writes every index from `0` to `length - 1`. In the current loop, the returned buffer is fully assigned before return (`auth.js`:145-151).

> **Warning**
> `_xor(...)` is safe only under the module’s expected digest-buffer inputs. Do not treat it as a general-purpose validated XOR utility.

---

### **8. `_parsePayload(str)` in the Crypto Path**

Although `_parsePayload(...)` is not cryptographic, the crypto path depends on its output.

#### **8.1 Signature**

```js picker
const parsed = auth._parsePayload(str);
```

#### **8.2 Source behavior**

```js picker
return str.split(',').reduce((acc, part) => {
  const idx = part.indexOf('=');
  if (idx !== -1) {
    acc[part.substring(0, idx)] = part.substring(idx + 1);
  }
  return acc;
}, {});
```

(`auth.js`:155-163)

#### **8.3 Crypto-relevant parsed fields**

| Field | Used for                                   |
| ----- | ------------------------------------------ |
| `r`   | `serverNonce` and `clientFinalMessageBare` |
| `s`   | PBKDF2 salt                                |
| `i`   | PBKDF2 iteration count                     |
| `v`   | optional server-signature comparison       |

#### **8.4 Why parsing affects proof bytes**

The exact decoded `serverFirstMessage` string is included in `authMessage`:

```js picker
const authMessage = `${clientFirstMessageBare},${serverFirstMessage},${clientFinalMessageBare}`;
```

(`auth.js`:71)

So the raw server-first text affects the proof and server signature directly. The parsed fields determine the salt, iteration count, and server nonce, but the original `serverFirstMessage` string is also preserved as part of `authMessage`.

---

### **9. Data Type Boundaries**

#### **9.1 Type flow table**

| Value                    | Type in current code          | Notes                                |
| ------------------------ | ----------------------------- | ------------------------------------ |
| `username`               | destructured from credentials | interpolated directly into string    |
| `password`               | destructured from credentials | passed directly into PBKDF2          |
| `this.nonce`             | string                        | Base64 output from random bytes      |
| `clientFirstMessageBare` | string                        | included in `authMessage`            |
| `clientFirstMessage`     | string                        | Base64-encoded for command payload   |
| `res1.payload`           | expected Base64 string        | decoded into UTF-8                   |
| `serverFirstMessage`     | string                        | parsed and included in `authMessage` |
| `parsed.s`               | string                        | Base64 salt                          |
| `salt`                   | Buffer                        | PBKDF2 input                         |
| `iterations`             | number from `parseInt`        | PBKDF2 input                         |
| `saltedPassword`         | Buffer                        | HMAC key                             |
| `clientKey`              | Buffer                        | hashed and XORed                     |
| `storedKey`              | Buffer                        | HMAC key                             |
| `serverKey`              | Buffer                        | HMAC key                             |
| `authMessage`            | string                        | HMAC input                           |
| `clientProof`            | Buffer                        | encoded into `p=`                    |
| `serverSignature`        | Buffer                        | compared to parsed `v=`              |

#### **9.2 Important conversion points**

| Conversion                            | Code behavior                                          |
| ------------------------------------- | ------------------------------------------------------ |
| random bytes → nonce string           | `crypto.randomBytes(24).toString('base64')`            |
| client-first string → command payload | `Buffer.from(...).toString('base64')`                  |
| server-first payload → string         | `Buffer.from(..., 'base64').toString('utf8')`          |
| salt string → salt Buffer             | `Buffer.from(parsed.s, 'base64')`                      |
| proof Buffer → proof field            | `clientProof.toString('base64')`                       |
| client-final string → command payload | `Buffer.from(...).toString('base64')`                  |
| server-final payload → string         | `Buffer.from(res2.payload, 'base64').toString('utf8')` |

---

### **10. Error Propagation Model**

#### **10.1 Explicit auth errors**

The crypto path sits between explicit protocol checks:

| Check                  | Error                                                     |
| ---------------------- | --------------------------------------------------------- |
| bad first reply        | `Auth Step 1 Failed: ${res1.errmsg}`                      |
| nonce mismatch         | `Server nonce does not match client nonce (MITM attack?)` |
| bad second reply       | `Auth Step 2 Failed: ${res2.errmsg}`                      |
| bad final reply        | `Auth Finalize Failed: ${res3.errmsg}`                    |
| final reply incomplete | `Auth Handshake failed to complete.`                      |
| wrong `v=`             | `Server signature verification failed`                    |

These are explicit `throw new Error(...)` statements in `execute(...)` (`auth.js`:43, `auth.js`:57-59, `auth.js`:88, `auth.js`:108-116).

#### **10.2 Implicit crypto/data errors**

Other failures can propagate without RawMongo-specific wrapping.

| Operation                         | Possible source of propagated error                             |
| --------------------------------- | --------------------------------------------------------------- |
| `_hi(...)`                        | `crypto.pbkdf2(...)` callback error                             |
| `_hmac(...)`                      | invalid key/data accepted or rejected by Node crypto            |
| `_h(...)`                         | invalid data accepted or rejected by Node crypto                |
| `Buffer.from(parsed.s, 'base64')` | malformed input handling follows Node Buffer behavior           |
| `parseInt(parsed.i, 10)`          | may produce `NaN`; later PBKDF2 behavior depends on Node crypto |

The module does not pre-validate the server-first payload beyond nonce continuity after parsing.

> **Important**
> The file’s explicit errors are protocol-stage errors. It does not normalize every possible malformed input or crypto-layer failure into a RawMongo-specific error class.

---

### **11. Maintenance Guidance for Crypto Helpers**

#### **11.1 Changes that preserve behavior**

These refactors can preserve behavior if done carefully:

| Refactor                                               | Preserve                                |
| ------------------------------------------------------ | --------------------------------------- |
| replace `new Buffer.from(...)` with `Buffer.from(...)` | same Base64 output                      |
| rename local variables                                 | same command payloads and digest inputs |
| extract proof derivation into a private function       | same sequence and return values         |
| add comments around `_xor(...)`                        | no runtime change                       |

#### **11.2 Changes that alter behavior**

These are behavior changes and should be documented as such:

| Change                                       | Why it changes behavior                |
| -------------------------------------------- | -------------------------------------- |
| changing PBKDF2 length from `32`             | changes derived keys and proofs        |
| changing digest from `sha256`                | changes every derived value            |
| changing `clientFirstMessageBare` formatting | changes `authMessage`                  |
| escaping or normalizing username             | changes client-first message           |
| changing `c=biws`                            | changes client-final message and proof |
| requiring `v=` to exist                      | changes accepted server-final behavior |
| parsing `res3.payload` for `v=`              | changes final verification behavior    |
| validating missing `s` / `i` before PBKDF2   | introduces new failure behavior        |

#### **11.3 Regression checks after any crypto-path change**

| Check                                                                | Why                                |                              |                                 |
| -------------------------------------------------------------------- | ---------------------------------- | ---------------------------- | ------------------------------- |
| decoded first payload is still `n,,n=<username>,r=<nonce>`           | protects client-first grammar      |                              |                                 |
| decoded second payload still starts with `c=biws,r=<serverNonce>,p=` | protects client-final grammar      |                              |                                 |
| nonce mismatch still throws exact error                              | protects security check            |                              |                                 |
| wrong `v=` still throws exact error                                  | protects conditional verification  |                              |                                 |
| missing `v=` still behaves as intentionally documented               | protects current or updated policy |                              |                                 |
| `db                                                                  |                                    | 'admin'` remains intentional | protects auth database behavior |

---

### **12. Deterministic Derivation Fixture**

This fixture is useful for checking that command-shape and proof generation still work after a refactor. It does not require a real MongoDB server.

```js picker
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from '#rawmongo';

const auth = new ScramSHA256();
auth.nonce = 'fixed-client-nonce';

const commands = [];

const connection = {
  async command(cmd) {
    commands.push(cmd);

    if (cmd.saslStart === 1) {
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

    if (cmd.saslContinue === 1) {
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

const clientFirst = Buffer.from(commands[0].payload, 'base64').toString('utf8');
const clientFinal = Buffer.from(commands[1].payload, 'base64').toString('utf8');

console.log(clientFirst);
// n,,n=alice,r=fixed-client-nonce

console.log(clientFinal);
// c=biws,r=fixed-client-nonce-server,p=<base64 proof>
```

#### **12.1 What this fixture confirms**

| Check                   | Confirmed behavior                             |
| ----------------------- | ---------------------------------------------- |
| deterministic nonce     | test-controlled `auth.nonce` is used           |
| first payload grammar   | `n,,n=alice,r=fixed-client-nonce`              |
| server nonce acceptance | server nonce starts with client nonce          |
| proof field emission    | second payload contains `p=`                   |
| success return          | `execute(...)` resolves with no returned value |

---

### **13. Security Review Notes**

#### **13.1 What the current crypto path does well**

| Behavior                               | Why it matters                                                       |
| -------------------------------------- | -------------------------------------------------------------------- |
| random nonce per new instance          | prevents deterministic runtime nonce under normal integration        |
| server nonce prefix check              | detects a server-first nonce that does not continue the client nonce |
| PBKDF2-HMAC-SHA-256 derivation         | derives proof material from password and server salt                 |
| server signature calculation           | allows comparison when `v=` is provided                              |
| no credential logging inside `auth.js` | the file itself does not print secrets                               |

#### **13.2 What reviewers should not overstate**

| Overstatement                     | More accurate source-truth phrasing                                                 |
| --------------------------------- | ----------------------------------------------------------------------------------- |
| “always verifies server identity” | “compares `v=` when present in the parsed final payload”                            |
| “fully validates SCRAM payloads”  | “parses required fields and relies on later operations for malformed input effects” |
| “has complete input sanitization” | “uses username/password/db directly”                                                |
| “owns secure transport”           | “runs over whatever `connection.command(...)` transport is supplied”                |

---

### **14. Summary**

The cryptographic core of `auth.js` is compact and deterministic:

1. `_hi(...)` derives `saltedPassword` with PBKDF2-HMAC-SHA-256, length `32`.
2. `_hmac(...)` derives client/server keys and signatures with HMAC-SHA-256.
3. `_h(...)` hashes `clientKey` to produce `storedKey`.
4. `_xor(...)` produces the client proof from `clientKey` and `clientSignature`.
5. `clientProof` is sent as Base64 in `p=...`.
6. `serverSignature` is compared only when parsed final payload data includes `v=...`.

The most important maintenance rule is that tiny string or digest changes are not tiny behavior changes. In this module, the exact strings, commas, encodings, salt, iteration count, and channel-binding field all feed into the final proof. Preserve them deliberately, test them directly, and document any intentional change as a protocol-level behavior change.
