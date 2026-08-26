---
title: Recipes 
description: CHAPTER 5 — Recipes & Real-World Integration Patterns
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/recipes
category: Real-World
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Why These Recipes Matter**

`auth.js` is a low-level infrastructure module, so the most useful examples are not “business logic” examples. They are integration patterns: letting `MongoClient` feed credentials into the driver stack, calling `ScramSHA256` directly in custom transports, making handshake tests deterministic, and asserting failure behavior without inventing APIs that the code does not expose. The module is Node-only, uses `node:crypto` and `node:buffer`, generates one nonce per instance, and performs a fixed SCRAM-SHA-256 exchange through `execute(connection, credentials)`. In normal application code, the higher-level entry point is `MongoClient.connect()`, which parses URL credentials and `authSource` before building pool auth settings.

The recipes below stay inside that real contract.

| Goal                                | Recommended path                                               | Why                                               |
| ----------------------------------- | -------------------------------------------------------------- | ------------------------------------------------- |
| Ordinary application authentication | `MongoClient.connect()`                                        | URL-driven credentials and auth database handling |
| Non-default auth database           | `authSource` in URL or `credentials.db` directly               | Matches the code’s actual defaulting rules        |
| Custom transport or protocol tests  | `new ScramSHA256().execute(connection, credentials)`           | The module only needs `connection.command(...)`   |
| Deterministic low-level tests       | Override `auth.nonce` after construction                       | Makes outgoing SCRAM messages reproducible        |
| Command-shape inspection            | Fake `connection.command(...)` and capture docs                | Lets you verify what `auth.js` actually sends     |
| Failure-path coverage               | Return controlled `ok`, `done`, `errmsg`, and `payload` values | The module throws step-specific errors            |

> **Note**
> These recipes intentionally center on driver infrastructure. `auth.js` does not expose CRUD helpers, model APIs, sessions, or change streams by itself.

---

### **2. Recipe 1 — Let `MongoClient` Drive SCRAM From the Connection URL**

#### **Scenario**

You are building a normal application and want RawMongo to handle authentication during `connect()`.

#### **Code**

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient(
  'mongodb://app_user:secret@127.0.0.1:27017/app?authSource=admin'
);

await client.connect();

const db = client.db();
console.log(db.databaseName); // "app"

await client.close();
```

#### **Explanation**

This is the normal application path. `MongoClient.connect()` parses the MongoDB URL, decodes `username` and `password`, reads `authSource`, and builds the pool options with `auth: (username && password) ? { username, password } : null`. That means URL credentials are the supported way to reach auth bootstrap in ordinary app code, while `auth.js` remains the lower-level SCRAM implementation underneath that flow.

#### **Gotchas**

> **Warning**
> In the normal `MongoClient` path, authentication is configured only when **both** username and password are truthy. A URL with only a username does not produce `{ username, password }` pool auth settings.

If you omit `authSource`, the URL path falls back to `'admin'`. That matches the low-level auth module’s own `$db: db || 'admin'` fallback, so the default is consistent across both layers.

#### **Best Practices**

Be explicit in production URLs:

```js picker
mongodb://app_user:secret@127.0.0.1:27017/app?authSource=admin
```

That avoids hidden fallback behavior and makes your intended auth database obvious during debugging and deployment reviews.

---

### **3. Recipe 2 — Authenticate Against a Non-`admin` Auth Database**

#### **Scenario**

Your MongoDB user lives in a different auth database, such as `users`.

#### **Code**

##### **Application path**

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient(
  'mongodb://app_user:secret@127.0.0.1:27017/app?authSource=users'
);

await client.connect();
await client.close();
```

##### **Direct low-level path**

```js picker
import { ScramSHA256 } from '#rawmongo';

const auth = new ScramSHA256();

await auth.execute(connection, {
  username: 'app_user',
  password: 'secret',
  db: 'users'
});
```

#### **Explanation**

At the client layer, `MongoClient.connect()` reads `authSource` from the URL and uses `'admin'` only when the query parameter is absent. At the auth layer, the actual SCRAM commands send `$db: db || 'admin'`. So both layers support a non-admin auth database, but both also use plain JavaScript fallback rules when the value is falsy.

#### **Gotchas**

An empty string is not treated as a meaningful database name here. Because the code uses `db || 'admin'`, values like `''`, `null`, `undefined`, and `false` all resolve to `'admin'`.

#### **Best Practices**

Always pass a real, non-empty auth database name when you do not want `admin`:

```js picker
db: 'users'
```

That is safer than relying on truthiness semantics.

---

### **4. Recipe 3 — Call `ScramSHA256` Directly With a Custom `connection.command(...)` Adapter**

#### **Scenario**

You are writing driver-level tests or building a custom transport wrapper that already knows how to send MongoDB command documents.

#### **Code**

```js picker
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from '#rawmongo';

const auth = new ScramSHA256();
auth.nonce = 'fixed-client-nonce';

const connection = {
  async command(doc) {
    if (doc.saslStart === 1) {
      const payload = Buffer.from(
        `r=${auth.nonce}-server,s=${Buffer.from('demo-salt').toString('base64')},i=15000`
      ).toString('base64');

      return {
        ok: 1,
        done: false,
        conversationId: 1,
        payload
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

console.log('Authentication completed');
```

#### **Explanation**

This recipe shows the true contract of `auth.js`: the module does not open sockets, allocate pools, or own connection teardown. It only expects an object with `async command(doc)` that returns MongoDB-style reply documents containing fields such as `ok`, `done`, `conversationId`, `payload`, and `errmsg` when relevant.

#### **Gotchas**

`execute(...)` resolves with `undefined` on success. It does **not** return a token, authenticated wrapper, session, or result object. Success is simply “no exception was thrown.”

#### **Best Practices**

Keep connection ownership outside the auth module. Treat `ScramSHA256` as a handshake worker, not as a connection manager.

---

### **5. Recipe 4 — Make Low-Level Tests Deterministic by Overriding the Nonce**

#### **Scenario**

You want reproducible SCRAM messages in tests instead of a random Base64 nonce every run.

#### **Code**

```js picker
import { ScramSHA256 } from '#rawmongo';

const auth = new ScramSHA256();

// Override after construction in tests.
auth.nonce = 'fixed-client-nonce';

console.log(auth.nonce);
```

#### **Explanation**

The constructor generates one Base64 nonce with `crypto.randomBytes(24).toString('base64')`, and `execute(...)` then uses `this.nonce` as-is when building `n=${username},r=${this.nonce}`. Because the method does not regenerate the nonce, overriding the field after construction is enough to make the outgoing SCRAM messages deterministic in tests.

#### **Gotchas**

Reusing the same `ScramSHA256` instance means reusing the same nonce value, because the class stores that nonce on the instance and does not replace it during `execute(...)`.

#### **Best Practices**

Use a fresh `ScramSHA256` per handshake in production-facing code. Reserve nonce overrides for fixtures, tests, and protocol debugging.

---

### **6. Recipe 5 — Capture the Exact Commands Sent by `auth.js`**

#### **Scenario**

You want to confirm the literal MongoDB command shapes sent during the handshake.

#### **Code**

```js picker
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from '#rawmongo';

const auth = new ScramSHA256();
auth.nonce = 'fixed-client-nonce';

const seen = [];

const connection = {
  async command(doc) {
    seen.push(doc);

    if (doc.saslStart === 1) {
      return {
        ok: 1,
        done: false,
        conversationId: 7,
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

#### **Explanation**

The first command is always `saslStart` with:

* `mechanism: 'SCRAM-SHA-256'`
* a Base64-encoded payload
* `autoAuthorize: 1`
* `$db: db || 'admin'`

The next command is `saslContinue` with `conversationId`, another Base64 payload, and the same `$db` fallback logic. Those shapes are hard-coded in the module and are ideal assertion points for low-level tests.

#### **Gotchas**

> **Note**
> The handshake may send **two** commands or **three**. If `res2.done` is false, `auth.js` sends one more `saslContinue` with `Buffer.alloc(0)` as the payload.

#### **Best Practices**

When testing protocol flow, assert the structural fields (`saslStart`, `mechanism`, `conversationId`, `$db`) before asserting the proof bytes. That keeps tests stable while still checking the real module contract.

---

### **7. Recipe 6 — Assert the Nonce-Continuity Failure Path**

#### **Scenario**

You want to confirm that the module rejects a server nonce that does not continue the client nonce.

#### **Code**

```js picker
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from '#rawmongo';

const auth = new ScramSHA256();
auth.nonce = 'client-nonce';

const connection = {
  async command(doc) {
    if (doc.saslStart === 1) {
      return {
        ok: 1,
        done: false,
        conversationId: 1,
        payload: Buffer.from(
          `r=wrong-prefix,s=${Buffer.from('demo-salt').toString('base64')},i=15000`
        ).toString('base64')
      };
    }

    throw new Error('Unexpected command');
  }
};

try {
  await auth.execute(connection, {
    username: 'alice',
    password: 'secret',
    db: 'admin'
  });
} catch (err) {
  console.error(err.message);
  // Server nonce does not match client nonce (MITM attack?)
}
```

#### **Explanation**

After decoding the server-first payload, `auth.js` explicitly checks:

```js picker
if (!serverNonce.startsWith(this.nonce)) {
  throw new Error('Server nonce does not match client nonce (MITM attack?)');
}
```

That is a real, visible failure gate in the implementation and should be tested directly if you maintain or extend the driver.

#### **Gotchas**

This check runs only after the server-first payload has already been Base64-decoded and parsed. So malformed payloads may fail earlier or differently than a clean-but-wrong nonce test case.

#### **Best Practices**

Keep the exact thrown message in your low-level assertions when you want to protect against regressions in auth safety checks.

---

### **8. Recipe 7 — Surface Step-Specific Server Failures Clearly**

#### **Scenario**

You want separate coverage for failures in step 1, step 2, or finalize.

#### **Code**

```js picker
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from '#rawmongo';

async function run(stage) {
  const auth = new ScramSHA256();
  auth.nonce = 'client-nonce';

  const connection = {
    async command(doc) {
      if (stage === 'step1') {
        return { ok: 0, errmsg: 'bad credentials' };
      }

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

      if (stage === 'step2') {
        return { ok: 0, errmsg: 'continue failed' };
      }

      return { ok: 1, done: true };
    }
  };

  try {
    await auth.execute(connection, {
      username: 'alice',
      password: 'secret',
      db: 'admin'
    });
  } catch (err) {
    console.error(stage, '->', err.message);
  }
}

await run('step1');
await run('step2');
```

#### **Explanation**

The module throws distinct stage-prefixed errors:

* `Auth Step 1 Failed: ${res1.errmsg}`
* `Auth Step 2 Failed: ${res2.errmsg}`
* `Auth Finalize Failed: ${res3.errmsg}`
* `Auth Handshake failed to complete.`

Those exact strings are part of the visible runtime behavior and are worth preserving in tests and low-level logging.

#### **Gotchas**

If your fake transport does not provide `errmsg`, the thrown message still keeps the stage prefix, but the detail portion may be missing or less useful. The module does not normalize reply objects before reading them.

#### **Best Practices**

Log the stage and server `errmsg`, but never log raw credentials or fully expanded connection URLs in production auth diagnostics.

---

### **9. Recipe 8 — Exercise the Three-Step Finalize Path**

#### **Scenario**

You want to test the branch where the second SCRAM response is not yet complete.

#### **Code**

```js picker
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from '#rawmongo';

const auth = new ScramSHA256();
auth.nonce = 'client-nonce';

const seen = [];

const connection = {
  async command(doc) {
    seen.push(doc);

    if (doc.saslStart === 1) {
      return {
        ok: 1,
        done: false,
        conversationId: 99,
        payload: Buffer.from(
          `r=${auth.nonce}-server,s=${Buffer.from('demo-salt').toString('base64')},i=15000`
        ).toString('base64')
      };
    }

    // Second round-trip says the conversation is not finished yet.
    if (doc.saslContinue === 1 && seen.length === 2) {
      return {
        ok: 1,
        done: false,
        conversationId: 99,
        payload: ''
      };
    }

    // Third round-trip completes the conversation.
    if (doc.saslContinue === 1 && seen.length === 3) {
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

console.log(seen.length); // 3
console.dir(seen[2], { depth: null });
```

#### **Explanation**

When `res2.done` is false, `auth.js` sends another `saslContinue` with:

```js picker
payload: Buffer.alloc(0)
```

and expects `res3.ok !== 0` plus `res3.done === true`. This is the module’s finalize/acknowledgement branch and it should be covered if you maintain transport-level tests.

#### **Gotchas**

> **Warning**
> The module parses `finalPayload` only from `res2.payload`, not from `res3.payload`. It then performs the optional `v=` server-signature comparison only against that parsed `finalPayload`. So if a later response carried the final signature, this implementation would not re-parse it there.

#### **Best Practices**

Treat this behavior as an implementation detail to pin with regression tests, not as a stable extension contract that outside code should rely on.

---

### **10. Recipe 9 — Test Conditional Server-Signature Verification**

#### **Scenario**

You want to verify the exact conditions under which `auth.js` enforces server-signature comparison.

#### **Code**

```js picker
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from '#rawmongo';

const auth = new ScramSHA256();
auth.nonce = 'client-nonce';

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
      // This payload includes v=..., so auth.js will compare it.
      return {
        ok: 1,
        done: true,
        payload: Buffer.from('v=definitely-not-the-right-signature').toString('base64')
      };
    }

    throw new Error('Unexpected command');
  }
};

try {
  await auth.execute(connection, {
    username: 'alice',
    password: 'secret',
    db: 'admin'
  });
} catch (err) {
  console.error(err.message);
  // Server signature verification failed
}
```

#### **Explanation**

`auth.js` always computes `serverSignature`, but it only throws a mismatch error when the parsed final payload contains `v=` and that value differs from `serverSignature.toString('base64')`. If `v` is absent, the code does not throw here. That is the actual behavior implemented in the file.

#### **Gotchas**

This is not a configurable policy. There is no option to force a `v=` field or to change how verification is applied. The behavior is fixed in the code path of `execute(...)`.

#### **Best Practices**

When writing maintenance tests, include both cases:

* final payload without `v=...`
* final payload with a wrong `v=...`

That gives you coverage for the conditional verification branch instead of assuming stricter behavior than the module currently implements.

---

### **11. Summary**

These recipes show the module the way the source actually behaves:

* ordinary applications should prefer `MongoClient.connect()` with URL credentials
* non-default auth databases should be set explicitly
* direct `ScramSHA256` usage is appropriate for custom transports and low-level tests
* deterministic tests can override `nonce`
* command-shape assertions are straightforward with a fake `connection.command(...)`
* the module has distinct failure stages
* finalization may involve a third `saslContinue`
* server-signature verification is conditional and tied to `res2.payload` parsing in this implementation
