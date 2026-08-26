---
title: Operational Runbook
description: CHAPTER 17 — Operational Runbook for Auth Failures and Safe Diagnostics
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/operatinal-runbook
category: Operational Runbook 
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Chapter Scope**

This chapter is an operational runbook for diagnosing authentication and bootstrap failures around `src/rawmongo/core/auth.js`.

It does **not** add new API, new configuration flags, or new runtime behavior. It describes how to safely reason about failures in the current source code:

```text picker
MongoClient.connect()
  -> ConnectionPool.connect()
    -> Connection.connect()
      -> Connection.handshake()
        -> hello
        -> ScramSHA256.execute()
```

The key operational fact is that `auth.js` has no logger, no events, no retry system, and no cleanup owner. Its visible outputs are:

* commands sent through `connection.command(...)`
* resolved `Promise<void>` on success
* thrown errors on failure

That is the complete diagnostic surface of the auth worker itself (`auth.js`:22-117).

> **Warning**
> Never log raw MongoDB URLs, raw passwords, SCRAM payloads from production, or full credential objects. `auth.js` itself does not redact anything; safe diagnostics must happen in caller code.

---

### **2. What Counts as an “Auth Failure” in RawMongo**

Not every connection failure is an auth failure.

RawMongo bootstrap has multiple phases:

| Phase                  | Owner                          | Example failure                  | Is it `auth.js`? |
| ---------------------- | ------------------------------ | -------------------------------- | ---------------: |
| URL parsing            | `MongoClient.connect()`        | invalid URL                      |               No |
| socket open            | `Connection.connect()`         | network refused / TLS failure    |               No |
| server hello           | `Connection.handshake()`       | `Handshake failed`               |               No |
| SCRAM step 1           | `ScramSHA256.execute()`        | `Auth Step 1 Failed: ...`        |              Yes |
| SCRAM nonce validation | `ScramSHA256.execute()`        | `Server nonce does not match...` |              Yes |
| SCRAM proof step       | `ScramSHA256.execute()`        | `Auth Step 2 Failed: ...`        |              Yes |
| SCRAM finalize         | `ScramSHA256.execute()`        | `Auth Finalize Failed: ...`      |              Yes |
| post-connect commands  | `MongoClient.executeCommand()` | command rejected by server       |       Usually no |

The auth module starts only after `hello` succeeds and only when `this.options.auth` exists in `Connection.handshake()` (`pool.js`:89-121).

---

### **3. First Triage Decision Tree**

Use this decision tree before changing code.

```text picker
Did MongoClient.connect() reject?
  |
  +-- No
  |    |
  |    +-- Later command failed?
  |          -> Diagnose command permissions, database name, session, transaction, or command shape.
  |             The SCRAM bootstrap already completed.
  |
  +-- Yes
       |
       +-- Error starts with "Auth Step"?
       |     -> SCRAM conversation failure from auth.js.
       |
       +-- Error is "Server nonce does not match client nonce (MITM attack?)"?
       |     -> Server-first payload nonce did not continue client nonce.
       |
       +-- Error is "Handshake failed"?
       |     -> hello failed before SCRAM started.
       |
       +-- Error is network/TLS/socket-shaped?
             -> socket open or transport failed before auth completed.
```

> **Tip**
> Start with the thrown error string. `auth.js` uses clear stage-prefixed errors, so the message usually tells you whether the failure happened before, during, or after SCRAM.

---

### **4. Safe Diagnostic Data to Collect**

#### **4.1 Safe vs unsafe diagnostic fields**

| Data                     |           Safe to log? | Notes                                                 |
| ------------------------ | ---------------------: | ----------------------------------------------------- |
| host                     |            Usually yes | Avoid if hostnames are sensitive in your environment  |
| port                     |                    Yes | Useful for routing/debugging                          |
| auth database name       |            Usually yes | Example: `admin`, `users`                             |
| whether username exists  |                    Yes | Log as boolean, not the username itself when possible |
| whether password exists  |                    Yes | Log as boolean only                                   |
| username                 |    ⚠️ Avoid by default | May be sensitive                                      |
| password                 |                ❌ Never | Secret                                                |
| raw MongoDB URI          |                ❌ Never | Often contains password                               |
| SCRAM client proof       |                ❌ Avoid | Derived credential material                           |
| SCRAM server payload     | ⚠️ Avoid in production | May expose protocol details                           |
| exact auth error message |                    Yes | Useful and usually safe                               |

#### **4.2 Safe URL redaction helper**

Use a helper like this when debugging application-level connection setup.

```js
export function redactMongoUrl(input) {
  const parsed = new URL(input);

  if (parsed.username) {
    parsed.username = '<redacted-user>';
  }

  if (parsed.password) {
    parsed.password = '<redacted-password>';
  }

  return parsed.toString();
}
```

Example:

```js
console.log(redactMongoUrl(
  'mongodb://app_user:secret@127.0.0.1:27017/app?authSource=admin'
));

// mongodb://%3Credacted-user%3E:%3Credacted-password%3E@127.0.0.1:27017/app?authSource=admin
```

If you want cleaner display output for logs, avoid reconstructing the URL with credentials at all:

```js
export function summarizeMongoUrl(input) {
  const parsed = new URL(input);

  return {
    protocol: parsed.protocol,
    host: parsed.hostname || 'localhost',
    port: parsed.port || '27017',
    database: parsed.pathname.length > 1 ? parsed.pathname.slice(1) : null,
    authSource: parsed.searchParams.get('authSource') || 'admin',
    hasUsername: Boolean(parsed.username),
    hasPassword: Boolean(parsed.password)
  };
}
```

This matches the fields `MongoClient.connect()` actually derives before creating the pool (`mongo_client.js`:40-68).

---

### **5. Startup Failure Runbook**

#### **5.1 Step 1 — Confirm whether auth was enabled**

In the normal client path, RawMongo enables pool auth only when both decoded username and decoded password are truthy:

```js
auth: (username && password) ? { username, password } : null
```

(`mongo_client.js`:65-67)

##### **Check**

```js
const info = summarizeMongoUrl(process.env.MONGO_URL);

console.log({
  authSource: info.authSource,
  hasUsername: info.hasUsername,
  hasPassword: info.hasPassword
});
```

##### **Interpretation**

| `hasUsername` | `hasPassword` | Meaning                               |
| ------------: | ------------: | ------------------------------------- |
|        `true` |        `true` | RawMongo will configure pool auth     |
|        `true` |       `false` | RawMongo will not configure pool auth |
|       `false` |        `true` | RawMongo will not configure pool auth |
|       `false` |       `false` | RawMongo will not configure pool auth |

> **Warning**
> A username alone is not enough in the current `MongoClient.connect()` path.

---

#### **5.2 Step 2 — Confirm the auth database**

`MongoClient.connect()` defaults `authSource` to `'admin'`, and `auth.js` also falls back to `$db: db || 'admin'` for every SCRAM command (`mongo_client.js`:51-54; `auth.js`:33-39, 79-84, 101-107).

##### **Check**

Confirm whether your connection string explicitly sets:

```txt
?authSource=admin
```

or another database:

```txt
?authSource=users
```

##### **Interpretation**

| URL                                             | Effective auth DB |
| ----------------------------------------------- | ----------------- |
| `mongodb://user:pass@host/app`                  | `admin`           |
| `mongodb://user:pass@host/app?authSource=admin` | `admin`           |
| `mongodb://user:pass@host/app?authSource=users` | `users`           |

For production clarity, prefer explicit `authSource`.

---

#### **5.3 Step 3 — Classify the thrown error**

Use the exact message.

| Error                                                     | Meaning                                         | Next action                                               |
| --------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------- |
| `Handshake failed`                                        | `hello` failed before SCRAM                     | Check server reachability, wire protocol, server response |
| `Auth Step 1 Failed: ...`                                 | server rejected `saslStart`                     | Check credentials and auth database                       |
| `Server nonce does not match client nonce (MITM attack?)` | server-first `r=` did not continue client nonce | Inspect transport/proxy/server payload correctness        |
| `Auth Step 2 Failed: ...`                                 | server rejected proof-bearing continue          | Check password/auth DB mismatch first                     |
| `Auth Finalize Failed: ...`                               | final SASL acknowledgement failed               | Inspect multi-step SASL response behavior                 |
| `Auth Handshake failed to complete.`                      | final response still not done                   | Inspect server conversation completion                    |
| `Server signature verification failed`                    | returned `v=` did not match computed signature  | Inspect server payload integrity                          |

These messages are thrown directly by `auth.js` (`auth.js`:43, 57-59, 88, 108-116).

---

#### **5.4 Step 4 — Avoid assuming `connect()` rolled back**

A failed `MongoClient.connect()` can leave partial client state behind because `this.s.parsedUrl` and `this.s.pool` are assigned before `await this.s.pool.connect()` resolves (`mongo_client.js`:40-74).

##### **Operational rule**

After a rejected `connect()`:

```js
try {
  await client.connect();
} catch (error) {
  // Treat this client as partially initialized.
  // Prefer constructing a fresh MongoClient for a retry path.
  console.error(error.message);
}
```

> **Note**
> Current source does not contain a rollback block that clears `this.s.pool` on failed pool warm-up.

---

### **6. Runtime Failure Runbook After Successful Connect**

If `client.connect()` succeeds, SCRAM auth already completed for the connections created during bootstrap or acquisition. Later failures usually belong to command execution, database selection, sessions, transactions, or permissions.

#### **6.1 Post-connect command path**

After connect, commands go through:

```js
MongoClient.executeCommand(dbName, command, options)
```

which:

1. acquires a pooled connection
2. adds `$db`
3. optionally injects session/transaction fields
4. calls `conn.command(finalCommand, options)`
5. releases the connection (`mongo_client.js`:128-160)

#### **6.2 How to classify post-connect failures**

| Symptom                                            | Likely layer                     |
| -------------------------------------------------- | -------------------------------- |
| command says collection/db not found               | command/database layer           |
| command says unauthorized after successful connect | server-side role/privilege issue |
| transaction fields look wrong                      | session/transaction layer        |
| wait queue timeout                                 | pool saturation                  |
| connection destroyed                               | socket/pool lifecycle            |

> **Tip**
> Do not re-run or directly call `ScramSHA256` to fix a later command failure. In RawMongo’s architecture, auth is a connection-bootstrap concern, not a per-command repair step.

---

### **7. Pool Saturation Can Look Like Auth Trouble**

When pool acquisition cannot get an idle connection and cannot create a new one because `inUse.size >= maxPoolSize`, the pool enters a polling wait queue and rejects after 5000ms:

```txt
Connection pool wait queue timeout
```

(`pool.js`:647-659)

This is not an auth error.

#### **7.1 How to distinguish**

| Error                                | Auth-related? | Why                                  |
| ------------------------------------ | ------------: | ------------------------------------ |
| `Auth Step 1 Failed: ...`            |           Yes | thrown by `auth.js`                  |
| `Auth Step 2 Failed: ...`            |           Yes | thrown by `auth.js`                  |
| `Connection pool wait queue timeout` |            No | thrown by `ConnectionPool.acquire()` |
| `Pool is closed`                     |            No | thrown by `ConnectionPool.acquire()` |
| `Connection destroyed`               |            No | thrown by `Connection.command()`     |

#### **7.2 Operational response**

For pool saturation:

* inspect long-running operations
* check whether commands are released correctly
* increase pool size if appropriate
* avoid repeated connect/close cycles
* review warm-up tracking behavior if maintaining the driver

Do not rotate credentials just because of a pool wait timeout.

---

### **8. Direct Auth Probe for Driver Maintainers**

This probe isolates `auth.js` from sockets and pools.

It is useful when you need to confirm whether a failure is in SCRAM logic or in transport/bootstrap code.

```js
import { Buffer } from 'node:buffer';
import { ScramSHA256 } from './src/rawmongo/core/auth.js';

export async function probeScramAuth() {
  const auth = new ScramSHA256();
  auth.nonce = 'probe-client-nonce';

  const commands = [];

  const connection = {
    async command(doc) {
      commands.push(doc);

      if (doc.saslStart === 1) {
        const serverFirstMessage = [
          `r=${auth.nonce}-server`,
          `s=${Buffer.from('probe-salt').toString('base64')}`,
          'i=15000'
        ].join(',');

        return {
          ok: 1,
          done: false,
          conversationId: 1,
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
    username: 'probe-user',
    password: 'probe-password',
    db: 'admin'
  });

  return commands.map((cmd) => ({
    saslStart: cmd.saslStart,
    saslContinue: cmd.saslContinue,
    mechanism: cmd.mechanism,
    conversationId: cmd.conversationId,
    db: cmd.$db,
    payloadType: Buffer.isBuffer(cmd.payload) ? 'Buffer' : typeof cmd.payload
  }));
}
```

Expected high-level result:

```js
[
  {
    saslStart: 1,
    saslContinue: undefined,
    mechanism: 'SCRAM-SHA-256',
    conversationId: undefined,
    db: 'admin',
    payloadType: 'string'
  },
  {
    saslStart: undefined,
    saslContinue: 1,
    mechanism: undefined,
    conversationId: 1,
    db: 'admin',
    payloadType: 'string'
  }
]
```

> **Warning**
> Use fake credentials for probes. Do not print real SCRAM payloads from production credentials.

---

### **9. Error-Specific Playbooks**

#### **9.1 `Auth Step 1 Failed: ...`**

##### **What it means**

The first server reply to `saslStart` had:

```js
res1.ok === 0
```

(`auth.js`:41-44)

##### **Most likely causes**

| Cause                                       | How to confirm safely                    |
| ------------------------------------------- | ---------------------------------------- |
| wrong username/password                     | verify secret source without printing it |
| wrong auth database                         | confirm `authSource`                     |
| server does not accept configured mechanism | inspect server config outside RawMongo   |
| custom test transport returned failure      | inspect fake `res1`                      |

##### **Fix**

Use a complete URI credential pair and explicit `authSource`.

---

#### **9.2 `Server nonce does not match client nonce (MITM attack?)`**

##### **What it means**

The parsed server nonce did not start with `this.nonce` (`auth.js`:53-59).

##### **Most likely causes**

| Cause                          | How to confirm safely                         |
| ------------------------------ | --------------------------------------------- |
| malformed server-first payload | inspect sanitized payload shape in test only  |
| fake transport bug             | verify generated `r=` begins with fixed nonce |
| proxy or transport corruption  | inspect lower-level transport                 |
| unexpected server behavior     | compare with a known-good connection path     |

##### **Fix**

For tests, make sure server nonce is shaped like:

```txt
r=<clientNonce><serverSuffix>
```

Example:

```txt
r=fixed-client-nonce-server
```

---

#### **9.3 `Auth Step 2 Failed: ...`**

##### **What it means**

The server rejected the proof-bearing `saslContinue` (`auth.js`:79-88).

##### **Most likely causes**

| Cause                                     | Why                                                   |
| ----------------------------------------- | ----------------------------------------------------- |
| wrong password                            | proof will not validate                               |
| wrong auth database                       | password derivation may be for the wrong user context |
| malformed salt/iterations in fake reply   | proof calculation becomes invalid                     |
| custom transport changed payload encoding | server receives wrong proof message                   |

##### **Fix**

Start by confirming `authSource`, then confirm secret source, then isolate with a fake connection fixture.

---

#### **9.4 `Server signature verification failed`**

##### **What it means**

`parsedFinal.v` existed and did not equal the computed `serverSignature.toString('base64')` (`auth.js`:112-116).

##### **Most likely causes**

| Cause                                   | How to confirm                                               |
| --------------------------------------- | ------------------------------------------------------------ |
| fake final payload contains wrong `v=`  | inspect test fixture                                         |
| server payload mismatch                 | inspect transport integrity                                  |
| auth message mismatch                   | verify client-first, server-first, client-final bare strings |
| implementation change in crypto helpers | run conformance tests                                        |

##### **Fix**

For tests, either omit `v=` when testing current optional behavior, or compute the expected signature from the exact auth message.

---

### **10. Safe Recovery Patterns**

#### **10.1 Application-level recovery**

For an application, prefer this pattern after failed connect:

```js
import MongoClient from './src/rawmongo/index.js';

export async function connectFresh(url, options = {}) {
  const client = new MongoClient(url, options);

  try {
    await client.connect();
    return client;
  } catch (error) {
    try {
      await client.close();
    } catch {
      // Ignore cleanup failure here; report the original connect failure.
    }

    throw error;
  }
}
```

##### **Why**

The current client can retain partial state after failed `connect()`. Creating a fresh client for retries keeps application code simple.

#### **10.2 Maintainer-level recovery**

For driver maintainers, a better long-term fix is not “retry blindly.” It is to make lifecycle ownership explicit:

| Improvement                       | Benefit                       |
| --------------------------------- | ----------------------------- |
| track warm-up connections         | makes close/reuse reliable    |
| cleanup on warm-up failure        | avoids orphaned sockets       |
| define failed-connect state model | avoids ambiguous client reuse |
| align pool event emissions        | improves observability        |

Those hardening targets come from the current pool and client lifecycle (`pool.js`:619-698; `mongo_client.js`:59-89, 115-119).

---

### **11. Operational Checklist**

Use this checklist for production incidents.

#### **11.1 Before changing credentials**

| Check                                             | Why                                               |
| ------------------------------------------------- | ------------------------------------------------- |
| Did `connect()` fail or did a later command fail? | Separates auth from command authorization         |
| Does the error start with `Auth`?                 | Confirms `auth.js` involvement                    |
| Are both username and password present?           | RawMongo requires both to enable pool auth        |
| Is `authSource` explicit?                         | Avoids accidental `admin` fallback                |
| Is the pool saturated?                            | Avoids mislabeling wait timeouts as auth failures |
| Are raw URLs being logged?                        | Prevents credential exposure                      |

#### **11.2 Before changing code**

| Check                                                              | Why                                          |
| ------------------------------------------------------------------ | -------------------------------------------- |
| Can the error be reproduced with a fake `connection.command(...)`? | Isolates auth logic                          |
| Does the failure happen before or after `hello`?                   | Identifies owner module                      |
| Does the failure involve `res2.done === false`?                    | Exercises finalize branch                    |
| Is `v=` present in the final parsed payload?                       | Determines whether signature comparison runs |
| Are warm-up connections tracked?                                   | Important for lifecycle fixes                |

---

### **12. Summary**

Operationally, `auth.js` should be treated as a small, sharp diagnostic surface:

* if the thrown message comes from `auth.js`, classify the exact SCRAM stage
* if the failure is `Handshake failed`, debug `hello` and transport before SCRAM
* if the failure is a wait queue timeout, debug pool saturation, not credentials
* if `connect()` rejects, treat the client as partially initialized under the current source
* if logs are needed, log credential presence and auth database, never raw secrets or raw URLs

The safest production path remains:

```text picker
explicit URI credentials
+ explicit authSource
+ MongoClient.connect()
+ pooled connection reuse
+ no direct production logging of SCRAM payloads
```

That keeps `ScramSHA256` where the code intends it to be: a connection-bootstrap worker, not an application-facing auth service.
