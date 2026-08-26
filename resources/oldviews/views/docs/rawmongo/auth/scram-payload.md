---
title: SCRAM 
description: CHAPTER 19 — SCRAM Payload Grammar, Encoding, and Buffer Semantics
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/scram-payload
category: SCRAM
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Scope**

This chapter documents the exact SCRAM payload grammar that `src/rawmongo/core/auth.js` constructs and parses.

The module’s behavior is string-heavy: it builds SCRAM messages as JavaScript strings, converts those strings into Base64 command payloads, decodes Base64 server replies back into strings, and parses comma-separated `key=value` fields. Understanding those string and Buffer boundaries is essential for custom transports, protocol tests, security review, and future maintenance.

The core source facts are:

* `clientFirstMessageBare` is built as `n=${username},r=${this.nonce}` (`auth.js`:30).
* `clientFirstMessage` is built as `n,,${clientFirstMessageBare}` (`auth.js`:31).
* the first command payload is `new Buffer.from(clientFirstMessage).toString('base64')` (`auth.js`:36).
* `serverFirstMessage` is decoded from `res1.payload` using Base64 then UTF-8 (`auth.js`:50).
* `clientFinalMessageBare` is built as `c=biws,r=${serverNonce}` (`auth.js`:70).
* `clientFinalMessage` appends `p=<base64 proof>` (`auth.js`:77).
* the second command payload is `Buffer.from(clientFinalMessage).toString('base64')` (`auth.js`:82).
* `_parsePayload(...)` splits SCRAM payload strings by comma and then by the first equals sign (`auth.js`:154-163).

> **Note**
> This chapter documents the grammar that this file actually implements. It does not claim full SCRAM parser coverage beyond what the source code proves.

---

### **2. Payloads in This Implementation**

The SCRAM conversation in `auth.js` uses up to four logical payloads.

| Payload              | Direction       | Built or parsed by             | Required in current flow?           |
| -------------------- | --------------- | ------------------------------ | ----------------------------------- |
| client-first message | client → server | built by `auth.js`             | Yes                                 |
| server-first message | server → client | parsed by `auth.js`            | Yes after normal `saslStart`        |
| client-final message | client → server | built by `auth.js`             | Yes after server-first              |
| server-final message | server → client | optionally parsed by `auth.js` | Only when present in `res2.payload` |

The third physical command, when needed, is not a new SCRAM proof payload. It is an empty acknowledgement command using `Buffer.alloc(0)` (`auth.js`:100-107).

---

### **3. Encoding Layers**

#### **3.1 Outgoing payload encoding**

For outgoing SCRAM messages, the code uses this pattern:

```js picker
Buffer.from(message).toString('base64')
```

or, in the first command:

```js picker
new Buffer.from(message).toString('base64')
```

So the actual command field is a **Base64 string**, not a raw message string.

#### **3.2 Incoming payload decoding**

For incoming SCRAM messages, the code uses:

```js picker
Buffer.from(payload, 'base64').toString('utf8')
```

That converts a Base64 server payload into a UTF-8 SCRAM string.

#### **3.3 Encoding table**

| Stage                 | Internal value                     | Command / reply field        | Encoding                |
| --------------------- | ---------------------------------- | ---------------------------- | ----------------------- |
| client-first          | `n,,n=<username>,r=<nonce>`        | `saslStart.payload`          | Base64 string           |
| server-first          | Base64 from server                 | `res1.payload`               | decoded as UTF-8 string |
| client-final          | `c=biws,r=<serverNonce>,p=<proof>` | `saslContinue.payload`       | Base64 string           |
| optional server-final | Base64 from server                 | `res2.payload`               | decoded as UTF-8 string |
| final acknowledgement | empty Buffer                       | third `saslContinue.payload` | `Buffer.alloc(0)`       |

> **Warning**
> Do not describe the first two SCRAM command payloads as raw binary Buffers. In the command documents, the first and second payloads are Base64 strings. The optional third acknowledgement uses an actual empty Buffer (`auth.js`:36, `auth.js`:82, `auth.js`:105).

---

### **4. Client-First Message Grammar**

#### **4.1 Source construction**

The first message is built in two pieces:

```js picker
const clientFirstMessageBare = `n=${username},r=${this.nonce}`;
const clientFirstMessage = `n,,${clientFirstMessageBare}`;
```

(`auth.js`:30-31)

#### **4.2 Grammar**

```text
client-first-message-bare = "n=" username "," "r=" clientNonce
client-first-message      = "n,," client-first-message-bare
```

#### **4.3 Example**

Given:

```js picker
username = 'alice'
nonce = 'fixed-client-nonce'
```

RawMongo builds:

```text
clientFirstMessageBare = n=alice,r=fixed-client-nonce
clientFirstMessage     = n,,n=alice,r=fixed-client-nonce
```

The Base64 payload becomes:

```text
biwsbj1hbGljZSxyPWZpeGVkLWNsaWVudC1ub25jZQ==
```

#### **4.4 Command shape**

```js picker
{
  saslStart: 1,
  mechanism: 'SCRAM-SHA-256',
  payload: 'biwsbj1hbGljZSxyPWZpeGVkLWNsaWVudC1ub25jZQ==',
  autoAuthorize: 1,
  $db: 'admin'
}
```

#### **4.5 Important limitation**

The username is inserted directly into the SCRAM field:

```js picker
`n=${username},r=${this.nonce}`
```

There is no escaping, quoting, or normalization layer inside `auth.js` (`auth.js`:30).

> **Warning**
> If future support is needed for usernames containing SCRAM-reserved delimiters such as commas, that must be implemented explicitly. The current code does not provide that behavior.

---

### **5. Server-First Message Grammar**

#### **5.1 Expected server shape**

The code comment and parser expect the server-first payload to decode into:

```text
r=<serverNonce>,s=<base64Salt>,i=<iterations>
```

(`auth.js`:49-55)

#### **5.2 Grammar**

```text
server-first-message = field *( "," field )

field = key "=" value
```

The fields consumed by `auth.js` are:

| Field | Meaning         | Used as                         |
| ----- | --------------- | ------------------------------- |
| `r`   | server nonce    | `serverNonce`                   |
| `s`   | Base64 salt     | decoded into `salt` Buffer      |
| `i`   | iteration count | parsed with `parseInt(..., 10)` |

#### **5.3 Example**

```text
r=fixed-client-nonce-server,s=ZGVtby1zYWx0,i=15000
```

This becomes:

```js picker
{
  r: 'fixed-client-nonce-server',
  s: 'ZGVtby1zYWx0',
  i: '15000'
}
```

Then the code derives:

```js picker
const serverNonce = parsed.r;
const salt = Buffer.from(parsed.s, 'base64');
const iterations = parseInt(parsed.i, 10);
```

(`auth.js`:53-55)

#### **5.4 Nonce invariant**

The server nonce must begin with the client nonce:

```js picker
if (!serverNonce.startsWith(this.nonce)) {
  throw new Error('Server nonce does not match client nonce (MITM attack?)');
}
```

(`auth.js`:57-59)

So this passes:

```text
client nonce: fixed-client-nonce
server nonce: fixed-client-nonce-server
```

This fails:

```text
client nonce: fixed-client-nonce
server nonce: other-server-nonce
```

---

### **6. Client-Final Message Grammar**

#### **6.1 Source construction**

The client-final bare message is:

```js picker
const clientFinalMessageBare = `c=biws,r=${serverNonce}`;
```

(`auth.js`:70)

The final message with proof is:

```js picker
const clientFinalMessage = `${clientFinalMessageBare},p=${clientProof.toString('base64')}`;
```

(`auth.js`:77)

#### **6.2 Grammar**

```text
client-final-message-bare = "c=biws,r=" serverNonce
client-final-message      = client-final-message-bare "," "p=" base64ClientProof
```

#### **6.3 Example**

Given:

```text
serverNonce = fixed-client-nonce-server
clientProof = LnD4O/s/UV2qGZjOhZQ0VLOMBYt81/DDO4iOwgQoEfY=
```

the client-final message becomes:

```text
c=biws,r=fixed-client-nonce-server,p=LnD4O/s/UV2qGZjOhZQ0VLOMBYt81/DDO4iOwgQoEfY=
```

The command payload is the Base64 encoding of that full string.

#### **6.4 Command shape**

```js picker
{
  saslContinue: 1,
  conversationId: res1.conversationId,
  payload: Buffer.from(clientFinalMessage).toString('base64'),
  $db: db || 'admin'
}
```

(`auth.js`:79-84)

---

### **7. Auth Message Construction**

The proof and server signature both depend on `authMessage`.

#### **7.1 Source construction**

```js picker
const authMessage = `${clientFirstMessageBare},${serverFirstMessage},${clientFinalMessageBare}`;
```

(`auth.js`:71)

#### **7.2 Grammar**

```text
auth-message =
  client-first-message-bare ","
  server-first-message ","
  client-final-message-bare
```

#### **7.3 Example**

```text
n=alice,r=fixed-client-nonce,
r=fixed-client-nonce-server,s=ZGVtby1zYWx0,i=15000,
c=biws,r=fixed-client-nonce-server
```

As one line:

```text
n=alice,r=fixed-client-nonce,r=fixed-client-nonce-server,s=ZGVtby1zYWx0,i=15000,c=biws,r=fixed-client-nonce-server
```

#### **7.4 Why this matters**

The auth message is used for both:

```js picker
const clientSignature = this._hmac(storedKey, authMessage);
const serverSignature = this._hmac(serverKey, authMessage);
```

(`auth.js`:73-75)

So even small changes in:

* username formatting
* nonce text
* server-first payload text
* `c=biws`
* comma placement

change the derived proof and expected server signature.

---

### **8. Server-Final Message Grammar**

#### **8.1 Source behavior**

The final payload is initialized as an empty string:

```js picker
let finalPayload = "";
```

Then populated only when `res2.payload` exists:

```js picker
if (res2.payload) {
  finalPayload = Buffer.from(res2.payload, 'base64').toString('utf8');
}
```

(`auth.js`:94-98)

Then parsed:

```js picker
const parsedFinal = this._parsePayload(finalPayload);
```

(`auth.js`:114)

#### **8.2 Expected optional field**

The only final field this file checks is:

| Field | Meaning          | Behavior                                              |
| ----- | ---------------- | ----------------------------------------------------- |
| `v`   | server signature | compared with computed `serverSignature` when present |

#### **8.3 Example**

A server-final payload may decode to:

```text
v=bS9I+eQLUezdWcIG01H11pgk2KHED//30wyYOceHS8c=
```

The parser returns:

```js picker
{
  v: 'bS9I+eQLUezdWcIG01H11pgk2KHED//30wyYOceHS8c='
}
```

The comparison is:

```js picker
if (parsedFinal.v && parsedFinal.v !== serverSignature.toString('base64')) {
  throw new Error('Server signature verification failed');
}
```

(`auth.js`:115-116)

#### **8.4 Current limitation**

If `res2.done` is false, the code sends a third `saslContinue`, but it does not decode `res3.payload` into `finalPayload` before parsing (`auth.js`:100-116).

So the current implementation’s verification input is:

```text
res2.payload only
```

not:

```text
last payload from whichever response completed the SASL conversation
```

---

### **9. `_parsePayload(...)` Grammar and Limits**

#### **9.1 Source implementation**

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

(`auth.js`:155-163)

#### **9.2 Parser behavior table**

| Input                  | Output behavior                      |
| ---------------------- | ------------------------------------ |
| `r=abc,s=def,i=15000`  | `{ r: 'abc', s: 'def', i: '15000' }` |
| `s=ZGVtbw==`           | preserves `==` after first equals    |
| `r=abc,broken,s=def`   | ignores `broken`                     |
| `r=one,r=two`          | final value wins: `{ r: 'two' }`     |
| empty string           | `{}` with one ignored segment        |
| value containing comma | not supported as one value           |

#### **9.3 What the parser is good at**

The parser handles SCRAM-style payloads with simple comma-separated key/value fields. It also correctly preserves equals signs inside Base64 values because it splits only at the first equals sign.

Example:

```js picker
auth._parsePayload('s=ZGVtbw==,i=15000');
```

returns:

```js picker
{
  s: 'ZGVtbw==',
  i: '15000'
}
```

#### **9.4 What the parser does not do**

The parser does not:

* validate required fields
* reject duplicate keys
* reject unknown fields
* support escaping commas inside values
* normalize key casing
* distinguish malformed values from missing values
* enforce numeric `i`
* enforce Base64 validity for `s` or `v`

Those checks are either absent or happen later only as side effects of using the parsed values.

> **Warning**
> `_parsePayload(...)` is implementation machinery. Do not document it as a stable general-purpose parser API.

---

### **10. Buffer Semantics**

#### **10.1 Buffers created by the module**

| Buffer                         | Source                                | Purpose                                            |
| ------------------------------ | ------------------------------------- | -------------------------------------------------- |
| nonce bytes                    | `crypto.randomBytes(24)`              | random client nonce before Base64 conversion       |
| first outgoing payload source  | `new Buffer.from(clientFirstMessage)` | convert client-first string to bytes before Base64 |
| server-first decode            | `Buffer.from(res1.payload, 'base64')` | decode server challenge                            |
| salt                           | `Buffer.from(parsed.s, 'base64')`     | PBKDF2 salt                                        |
| second outgoing payload source | `Buffer.from(clientFinalMessage)`     | convert client-final string to bytes before Base64 |
| final decode                   | `Buffer.from(res2.payload, 'base64')` | decode optional server-final message               |
| empty final ack                | `Buffer.alloc(0)`                     | optional third `saslContinue` payload              |
| XOR output                     | `Buffer.allocUnsafe(a.length)`        | stores `clientKey XOR clientSignature`             |

#### **10.2 `Buffer.allocUnsafe(...)` use**

The XOR helper uses:

```js picker
const result = Buffer.allocUnsafe(length);
for (let i = 0; i < length; i++) {
  result[i] = a[i] ^ b[i];
}
return result;
```

(`auth.js`:145-151)

Because every byte is assigned before return, the unsafe allocation is overwritten in the current loop.

#### **10.3 Length assumption in `_xor(...)`**

`_xor(a, b)` uses `a.length` and indexes into `b[i]` without validating that both buffers have equal length (`auth.js`:145-151).

In the current SCRAM flow, both inputs are SHA-256-sized outputs, so they are expected to be compatible. But `_xor(...)` itself does not enforce that as a standalone helper.

---

### **11. Custom Transport Requirements**

A custom `connection.command(...)` implementation must respect the payload encoding expected by this file.

#### **11.1 Required reply shape for `saslStart`**

```js picker
{
  ok: 1,
  done: false,
  conversationId: 1,
  payload: Buffer.from(
    'r=<clientNonce><serverSuffix>,s=<base64Salt>,i=<iterations>'
  ).toString('base64')
}
```

#### **11.2 Required reply shape for successful second step**

Two-step success:

```js picker
{
  ok: 1,
  done: true,
  payload: Buffer.from('v=<base64ServerSignature>').toString('base64')
}
```

or, under the current conditional verification behavior:

```js picker
{
  ok: 1,
  done: true
}
```

Three-step success:

```js picker
{
  ok: 1,
  done: false,
  conversationId: 1,
  payload: ''
}
```

followed by:

```js picker
{
  ok: 1,
  done: true
}
```

#### **11.3 Transport mistakes to avoid**

| Mistake                                                      | Effect                                                  |
| ------------------------------------------------------------ | ------------------------------------------------------- |
| returning decoded server-first text instead of Base64        | `Buffer.from(..., 'base64')` decodes the wrong bytes    |
| omitting `conversationId` after `saslStart`                  | second command sends `undefined` conversation id        |
| returning boolean `ok: false` instead of numeric `ok: 0`     | explicit `ok === 0` checks may not catch it as intended |
| returning server nonce that does not start with client nonce | nonce mismatch error                                    |
| returning invalid or missing `s` / `i` values                | crypto derivation may fail or behave unpredictably      |
| putting final signature only in `res3.payload`               | current code does not parse `res3.payload` for `v=`     |

---

### **12. Safe Test Fixture for Payload Grammar**

This fixture focuses only on payload grammar, not socket behavior.

```js picker
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from './src/rawmongo/core/auth.js';

const auth = new ScramSHA256();
auth.nonce = 'fixed-client-nonce';

const sent = [];

const connection = {
  async command(cmd) {
    sent.push(cmd);

    if (cmd.saslStart === 1) {
      const serverFirst = [
        `r=${auth.nonce}-server`,
        `s=${Buffer.from('demo-salt').toString('base64')}`,
        'i=15000'
      ].join(',');

      return {
        ok: 1,
        done: false,
        conversationId: 123,
        payload: Buffer.from(serverFirst).toString('base64')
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

const clientFirst = Buffer.from(sent[0].payload, 'base64').toString('utf8');
const clientFinal = Buffer.from(sent[1].payload, 'base64').toString('utf8');

console.log(clientFirst);
// n,,n=alice,r=fixed-client-nonce

console.log(clientFinal);
// c=biws,r=fixed-client-nonce-server,p=<base64 proof>
```

This fixture is useful because it proves:

* outgoing command payloads are Base64 strings
* the decoded client-first message includes `n,,`
* the decoded client-final message includes `c=biws`
* the server nonce is echoed into the final message
* the proof is appended as `p=<base64>`

---

### **13. Maintainer Checklist for Payload Changes**

Before changing any message-building or parsing code, check the following:

| Check                                                                                 | Why                                            |
| ------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Does `clientFirstMessageBare` still feed `authMessage`?                               | proof derivation depends on it                 |
| Does `serverFirstMessage` preserve the exact decoded text?                            | proof derivation uses it directly              |
| Does `clientFinalMessageBare` still use the same server nonce?                        | proof and server signature depend on it        |
| Are command payloads still Base64 strings where expected?                             | transport compatibility                        |
| Is `$db` fallback still intentional?                                                  | auth database behavior                         |
| Does `_parsePayload(...)` still preserve `=` inside Base64 values?                    | salts and signatures often contain `=` padding |
| Is final `v=` verification behavior intentionally preserved or intentionally changed? | security contract clarity                      |
| Are custom transport tests updated?                                                   | transport adapters rely on exact shapes        |

---

### **14. Summary**

`auth.js` is a compact SCRAM implementation, but its correctness depends on exact message grammar and encoding boundaries.

The source-proven rules are:

* client-first is `n,,n=<username>,r=<nonce>`
* server-first is parsed as comma-separated `r`, `s`, and `i`
* client-final is `c=biws,r=<serverNonce>,p=<base64Proof>`
* outgoing first and second payloads are Base64 strings
* incoming server payloads are decoded from Base64 into UTF-8 strings
* final acknowledgement, when needed, uses `Buffer.alloc(0)`
* `_parsePayload(...)` is simple and delimiter-based
* server-signature verification is conditional on parsed `v=`

Those rules are the wire-level heart of this module. Any future refactor should preserve them deliberately, test them directly, or document the behavior change clearly.
