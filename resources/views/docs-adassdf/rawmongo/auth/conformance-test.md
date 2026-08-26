---
title: Conformance Test Blueprint
description: CHAPTER 16 — Conformance Test Blueprint and Driver-Level Test Fixtures
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/conformance-test
category: Conformance Test Blueprint
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Scope**

This chapter provides a source-grounded conformance test blueprint for `src/rawmongo/core/auth.js`.

The goal is not to introduce a new testing framework or a new RawMongo API. The goal is to define the minimum behaviors that should be pinned by tests so future changes do not accidentally alter the SCRAM handshake contract, error messages, defaulting behavior, or connection-bootstrap integration.

`auth.js` is especially easy to test in isolation because `ScramSHA256.execute(...)` only needs:

```js picker
await auth.execute(connection, credentials);
```

where `connection` is any object with a compatible `command(...)` method. That makes fake transport tests reliable, fast, and precise.

> **Warning**
> These fixtures are maintainer examples. They are not public RawMongo APIs. Direct imports from `src/rawmongo/core/auth.js` remain internal-facing.

---

### **2. What a Conformance Test Should Protect**

#### **2.1 Required behavior groups**

| Group                | Behavior to pin                                       | Why                                                 |
| -------------------- | ----------------------------------------------------- | --------------------------------------------------- |
| Construction         | nonce is generated once per instance                  | protects nonce lifetime semantics                   |
| Command shape        | `saslStart` and `saslContinue` documents match source | protects wire-level compatibility                   |
| Defaults             | falsy `db` falls back to `"admin"`                    | protects auth database behavior                     |
| Failure gates        | exact thrown messages stay intentional                | protects diagnostics                                |
| Proof flow           | second command includes client proof payload          | protects SCRAM derivation path                      |
| Finalization         | optional third `saslContinue` branch works            | protects multi-step SASL flow                       |
| Signature check      | wrong `v=` throws, missing `v=` does not              | protects current conditional verification semantics |
| Integration boundary | auth remains connection-bootstrap-only                | protects layering                                   |

#### **2.2 What not to over-test**

Avoid tests that lock down irrelevant implementation details, such as:

* local variable names
* comments
* exact stack traces
* private call ordering inside `_hmac(...)` / `_h(...)` beyond visible outputs
* package-root availability of `ScramSHA256` unless intentionally testing export boundaries

Test the behavior RawMongo actually relies on.

---

### **3. Minimal Test Harness**

The following helper isolates `ScramSHA256` with a fake `connection.command(...)`.

It captures every command sent by the auth module and lets each test control the server replies.

```js picker
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';

import { ScramSHA256 } from '#rawmongo';

function makeServerFirstPayload(auth, {
  serverNonce = `${auth.nonce}-server`,
  salt = 'demo-salt',
  iterations = 15000
} = {}) {
  const serverFirstMessage = [
    `r=${serverNonce}`,
    `s=${Buffer.from(salt).toString('base64')}`,
    `i=${iterations}`
  ].join(',');

  return Buffer.from(serverFirstMessage).toString('base64');
}

async function runAuthFixture({
  credentials = { username: 'alice', password: 'secret', db: 'admin' },
  nonce = 'fixed-client-nonce',
  firstReply,
  secondReply,
  thirdReply
} = {}) {
  const auth = new ScramSHA256();
  auth.nonce = nonce;

  const sent = [];
  let continueCount = 0;

  const connection = {
    async command(doc) {
      sent.push(doc);

      if (doc.saslStart === 1) {
        if (firstReply) return firstReply(auth, sent);

        return {
          ok: 1,
          done: false,
          conversationId: 1,
          payload: makeServerFirstPayload(auth)
        };
      }

      if (doc.saslContinue === 1) {
        continueCount += 1;

        if (continueCount === 1 && secondReply) {
          return secondReply(auth, sent);
        }

        if (continueCount === 2 && thirdReply) {
          return thirdReply(auth, sent);
        }

        return {
          ok: 1,
          done: true
        };
      }

      throw new Error('Unexpected command');
    }
  };

  await auth.execute(connection, credentials);

  return { auth, sent };
}
```

#### **3.1 Why this harness matches the source**

| Fixture behavior                                         | Source behavior it mirrors                          |
| -------------------------------------------------------- | --------------------------------------------------- |
| fake object exposes `command(...)`                       | `execute(...)` only calls `connection.command(...)` |
| nonce is overridden after construction                   | constructor nonce is mutable instance state         |
| first reply supplies `payload`, `done`, `conversationId` | fields consumed by `execute(...)`                   |
| second and third replies are controllable                | matches two-step and three-step SASL branches       |
| commands are captured in `sent`                          | allows direct assertion of command documents        |

> **Tip**
> Use fixed nonce values in tests. Otherwise, command payload assertions become noisy because the constructor uses random bytes.

---

### **4. Construction and Nonce Tests**

#### **4.1 Constructor creates nonce state**

```js picker
test('ScramSHA256 constructor creates a string nonce', () => {
  const auth = new ScramSHA256();

  assert.equal(typeof auth.nonce, 'string');
  assert.ok(auth.nonce.length > 0);
});
```

#### **4.2 `execute(...)` does not regenerate the nonce**

```js picker
test('execute does not regenerate nonce', async () => {
  const auth = new ScramSHA256();
  auth.nonce = 'fixed-client-nonce';

  const connection = {
    async command(doc) {
      if (doc.saslStart === 1) {
        return {
          ok: 1,
          done: false,
          conversationId: 1,
          payload: makeServerFirstPayload(auth)
        };
      }

      return { ok: 1, done: true };
    }
  };

  await auth.execute(connection, {
    username: 'alice',
    password: 'secret',
    db: 'admin'
  });

  assert.equal(auth.nonce, 'fixed-client-nonce');
});
```

##### **Why this matters**

RawMongo’s connection layer creates a fresh `ScramSHA256` per connection handshake. That pattern depends on nonce state being instance-scoped, not regenerated inside `execute(...)`.

---

### **5. Command Shape Tests**

#### **5.1 `saslStart` command shape**

```js picker
test('sends saslStart with SCRAM-SHA-256 and base64 payload', async () => {
  const { sent } = await runAuthFixture();

  assert.equal(sent[0].saslStart, 1);
  assert.equal(sent[0].mechanism, 'SCRAM-SHA-256');
  assert.equal(sent[0].autoAuthorize, 1);
  assert.equal(sent[0].$db, 'admin');
  assert.equal(typeof sent[0].payload, 'string');

  const decoded = Buffer.from(sent[0].payload, 'base64').toString('utf8');
  assert.equal(decoded, 'n,,n=alice,r=fixed-client-nonce');
});
```

#### **5.2 `saslContinue` command shape**

```js picker
test('sends saslContinue with conversationId and proof payload', async () => {
  const { sent } = await runAuthFixture();

  assert.equal(sent.length, 2);
  assert.equal(sent[1].saslContinue, 1);
  assert.equal(sent[1].conversationId, 1);
  assert.equal(sent[1].$db, 'admin');
  assert.equal(typeof sent[1].payload, 'string');

  const decoded = Buffer.from(sent[1].payload, 'base64').toString('utf8');

  assert.ok(decoded.startsWith('c=biws,r=fixed-client-nonce-server,p='));
});
```

#### **5.3 Auth database fallback**

```js picker
test('falls back to admin when credentials.db is falsy', async () => {
  const { sent } = await runAuthFixture({
    credentials: {
      username: 'alice',
      password: 'secret',
      db: ''
    }
  });

  assert.equal(sent[0].$db, 'admin');
  assert.equal(sent[1].$db, 'admin');
});
```

#### **5.4 Explicit auth database**

```js picker
test('uses explicit credentials.db when provided', async () => {
  const { sent } = await runAuthFixture({
    credentials: {
      username: 'alice',
      password: 'secret',
      db: 'users'
    }
  });

  assert.equal(sent[0].$db, 'users');
  assert.equal(sent[1].$db, 'users');
});
```

---

### **6. Failure Gate Tests**

#### **6.1 Step 1 failure**

```js picker
test('throws exact step 1 failure message', async () => {
  await assert.rejects(
    () => runAuthFixture({
      firstReply() {
        return {
          ok: 0,
          errmsg: 'bad credentials'
        };
      }
    }),
    /Auth Step 1 Failed: bad credentials/
  );
});
```

#### **6.2 Nonce mismatch**

```js picker
test('throws when server nonce does not start with client nonce', async () => {
  await assert.rejects(
    () => runAuthFixture({
      firstReply(auth) {
        return {
          ok: 1,
          done: false,
          conversationId: 1,
          payload: makeServerFirstPayload(auth, {
            serverNonce: 'wrong-server-nonce'
          })
        };
      }
    }),
    /Server nonce does not match client nonce \(MITM attack\?\)/
  );
});
```

#### **6.3 Step 2 failure**

```js picker
test('throws exact step 2 failure message', async () => {
  await assert.rejects(
    () => runAuthFixture({
      secondReply() {
        return {
          ok: 0,
          errmsg: 'continue failed'
        };
      }
    }),
    /Auth Step 2 Failed: continue failed/
  );
});
```

#### **6.4 Final acknowledgement failure**

```js picker
test('throws exact finalize failure message', async () => {
  await assert.rejects(
    () => runAuthFixture({
      secondReply() {
        return {
          ok: 1,
          done: false,
          conversationId: 1,
          payload: ''
        };
      },
      thirdReply() {
        return {
          ok: 0,
          errmsg: 'final failed'
        };
      }
    }),
    /Auth Finalize Failed: final failed/
  );
});
```

#### **6.5 Final acknowledgement incomplete**

```js picker
test('throws when final acknowledgement is still not done', async () => {
  await assert.rejects(
    () => runAuthFixture({
      secondReply() {
        return {
          ok: 1,
          done: false,
          conversationId: 1,
          payload: ''
        };
      },
      thirdReply() {
        return {
          ok: 1,
          done: false
        };
      }
    }),
    /Auth Handshake failed to complete\./
  );
});
```

---

### **7. Early-Return and Finalization Tests**

#### **7.1 `res1.done` early return**

```js picker
test('returns early when first reply is already done', async () => {
  const { sent } = await runAuthFixture({
    firstReply() {
      return {
        ok: 1,
        done: true
      };
    }
  });

  assert.equal(sent.length, 1);
  assert.equal(sent[0].saslStart, 1);
});
```

##### **Why this test matters**

The code explicitly accepts an early-complete first response. A test should pin that behavior so future documentation and implementation stay aligned.

#### **7.2 Three-step finalize path sends empty Buffer payload**

```js picker
test('sends empty payload on third finalize command', async () => {
  const { sent } = await runAuthFixture({
    secondReply() {
      return {
        ok: 1,
        done: false,
        conversationId: 1,
        payload: ''
      };
    },
    thirdReply() {
      return {
        ok: 1,
        done: true
      };
    }
  });

  assert.equal(sent.length, 3);
  assert.equal(sent[2].saslContinue, 1);
  assert.equal(sent[2].conversationId, 1);
  assert.ok(Buffer.isBuffer(sent[2].payload));
  assert.equal(sent[2].payload.length, 0);
});
```

---

### **8. Server Signature Tests**

#### **8.1 Wrong `v=` throws**

```js picker
test('throws when final v signature is present and wrong', async () => {
  await assert.rejects(
    () => runAuthFixture({
      secondReply() {
        return {
          ok: 1,
          done: true,
          payload: Buffer.from('v=wrong-signature').toString('base64')
        };
      }
    }),
    /Server signature verification failed/
  );
});
```

#### **8.2 Missing `v=` does not throw when conversation completes**

```js picker
test('does not require v signature when final payload has no v field', async () => {
  await assert.doesNotReject(
    () => runAuthFixture({
      secondReply() {
        return {
          ok: 1,
          done: true,
          payload: Buffer.from('e=server-note').toString('base64')
        };
      }
    })
  );
});
```

#### **8.3 Empty final payload does not throw when conversation completes**

```js picker
test('does not throw on empty final payload when done is true', async () => {
  await assert.doesNotReject(
    () => runAuthFixture({
      secondReply() {
        return {
          ok: 1,
          done: true
        };
      }
    })
  );
});
```

##### **Why these tests matter**

These tests intentionally pin the current implementation’s narrower behavior:

* the server signature is computed
* the comparison is conditional
* absence of `v=` is accepted when the conversation otherwise completes

If maintainers later choose stricter mutual-auth enforcement, these tests should change together with the documentation.

---

### **9. Parser Helper Tests**

The helper `_parsePayload(...)` is internal-style, but it is central to the module’s behavior. A small test set can catch accidental parser changes.

#### **9.1 Parses ordinary SCRAM payload**

```js picker
test('_parsePayload parses comma-separated key value pairs', () => {
  const auth = new ScramSHA256();

  const parsed = auth._parsePayload('r=nonce,s=ZGVtbw==,i=15000');

  assert.deepEqual(parsed, {
    r: 'nonce',
    s: 'ZGVtbw==',
    i: '15000'
  });
});
```

#### **9.2 Preserves value text after first `=`**

```js picker
test('_parsePayload preserves equals signs inside values', () => {
  const auth = new ScramSHA256();

  const parsed = auth._parsePayload('s=ZGVtbw==,i=15000');

  assert.equal(parsed.s, 'ZGVtbw==');
  assert.equal(parsed.i, '15000');
});
```

#### **9.3 Ignores malformed segments without `=`**

```js picker
test('_parsePayload ignores segments without equals sign', () => {
  const auth = new ScramSHA256();

  const parsed = auth._parsePayload('r=nonce,malformed,s=abc');

  assert.deepEqual(parsed, {
    r: 'nonce',
    s: 'abc'
  });
});
```

> **Note**
> These tests should be treated as implementation conformance tests, not as evidence that `_parsePayload(...)` is a public general-purpose parser.

---

### **10. Integration Boundary Tests**

These tests are not about SCRAM math. They protect RawMongo’s layering decisions.

#### **10.1 `ScramSHA256` is not package-root exported**

```js picker
test('package root does not expose ScramSHA256', async () => {
  const root = await import('../src/rawmongo/index.js');

  assert.equal(Object.prototype.hasOwnProperty.call(root, 'ScramSHA256'), false);
});
```

#### **10.2 `Db.authenticate()` remains unsupported**

```js picker
test('Db.authenticate throws unsupported message', async () => {
  const { Db } = await import('../src/rawmongo/driver/db.js');

  const fakeClient = {};
  const db = new Db(fakeClient, 'app');

  await assert.rejects(
    () => db.authenticate(),
    /authenticate\(\) is not supported\. Provide auth credentials in connection string\./
  );
});
```

#### **10.3 Package-root `authenticate` is not SCRAM auth**

```js picker
test('package root authenticate is separate from core ScramSHA256', async () => {
  const root = await import('../src/rawmongo/index.js');
  const authModule = await import('#rawmongo');

  assert.equal(typeof root.authenticate, 'function');
  assert.equal(typeof authModule.ScramSHA256, 'function');
  assert.notEqual(root.authenticate, authModule.ScramSHA256);
});
```

##### **Why this matters**

RawMongo has multiple auth-related names. These tests make sure documentation and exports do not accidentally merge:

* MongoDB SCRAM connection auth
* unsupported `Db.authenticate()` compatibility method
* package-root JWT middleware `authenticate`

---

### **11. Pool Bootstrap Tests to Pair With Auth Tests**

These tests belong near `pool.js` / `mongo_client.js`, not necessarily inside an `auth.js` unit test file. They protect the integration path that calls `ScramSHA256`.

#### **11.1 Handshake order**

A bootstrap test should prove:

```text
hello -> SCRAM
```

not the reverse.

##### **Expected observation**

| Step                                      | Expected command |
| ----------------------------------------- | ---------------- |
| first command during connection handshake | `hello`          |
| later auth command when credentials exist | `saslStart`      |

#### **11.2 Auth disabled without complete credentials**

A `MongoClient.connect()`-level test should prove that auth settings are only configured when both username and password are truthy.

| URI credential state | Expected pool auth       |
| -------------------- | ------------------------ |
| username + password  | `{ username, password }` |
| username only        | `null`                   |
| password only        | `null`                   |
| neither              | `null`                   |

#### **11.3 ORM wiring only after successful pool connect**

A client-level test should prove:

* failed pool bootstrap does not call `Model.setClient(...)`
* failed pool bootstrap does not call `Mongo.setClient(...)`
* successful pool bootstrap does call both

That protects the startup ordering documented in earlier chapters.

---

### **12. Test Naming Conventions**

Use test names that describe observable behavior, not implementation speculation.

#### **12.1 Good names**

| Good test name                                                   | Why                                |
| ---------------------------------------------------------------- | ---------------------------------- |
| `sends saslStart with SCRAM-SHA-256 and base64 payload`          | names visible command shape        |
| `throws when server nonce does not start with client nonce`      | names exact failure condition      |
| `does not require v signature when final payload has no v field` | names current conditional behavior |
| `returns early when first reply is already done`                 | names visible branch               |
| `falls back to admin when credentials.db is falsy`               | names defaulting rule              |

#### **12.2 Avoid names like**

| Weak name                 | Problem                                                       |
| ------------------------- | ------------------------------------------------------------- |
| `auth works`              | too broad                                                     |
| `secure handshake`        | overstates what the test proves                               |
| `validates server always` | inaccurate for current conditional `v=` behavior              |
| `binary payload test`     | command payload is Base64 text in current code                |
| `public auth export`      | misleading because package root does not export `ScramSHA256` |

---

### **13. Acceptance Criteria for the Test Suite**

A minimum conformance suite for this module should pass all of these:

| Area                   | Required checks                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| constructor            | nonce exists and is string-like                                                            |
| first command          | `saslStart`, `SCRAM-SHA-256`, Base64 payload, `$db`                                        |
| second command         | `saslContinue`, `conversationId`, proof payload                                            |
| defaulting             | explicit db and fallback db                                                                |
| failure gates          | all exact visible auth error strings                                                       |
| finalization           | two-step, three-step, incomplete final ack                                                 |
| signature behavior     | wrong `v=`, missing `v=`, empty final payload                                              |
| parser                 | key/value parsing, `=` inside value, malformed segment skip                                |
| integration boundaries | not package-root exported, `Db.authenticate()` throws, JWT `authenticate` remains separate |

> **Tip**
> These tests are intentionally small. Most of them require no real MongoDB server and no real socket, because the module’s public operational boundary is `connection.command(...)`.

---

### **14. Summary**

A strong test strategy for `auth.js` does not need to simulate all of MongoDB. It needs to protect the exact contract this file owns:

* constructor nonce state
* fixed SCRAM-SHA-256 command shapes
* `db || 'admin'` fallback
* proof-bearing `saslContinue`
* explicit failure messages
* optional third-finalize command
* conditional `v=` server-signature comparison
* internal-vs-public export boundaries

With those behaviors pinned, maintainers can safely refactor internals, strengthen lifecycle handling in `pool.js`, and adjust documentation without losing track of what `ScramSHA256` actually guarantees.
