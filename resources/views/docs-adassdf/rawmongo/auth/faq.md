---
title: Frequently Asked Questions
description: CHAPTER 7 — Frequently Asked Questions
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/fad
category: Frequently Asked Questions
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter answers the questions most likely to come up when you are deciding whether to use `auth.js` directly, extending RawMongo’s connection stack, or debugging SCRAM bootstrap behavior. Every answer below is grounded in the source file itself plus the immediate integration points that invoke it: [`auth.js`](sandbox:/mnt/data/auth.js), [`mongo_client.js`](sandbox:/mnt/data/mongo_client.js), [`pool.js`](sandbox:/mnt/data/pool.js), and [`index.js`](sandbox:/mnt/data/index.js).

---

### **2. FAQ**

##### **Q1 — Is `ScramSHA256` part of RawMongo’s package-root public API?**

No. RawMongo’s package root exports `MongoClient`, `Db`, `Collection`, `Admin`, ORM helpers, migrations, utility types, and `GridFSBucket`, but it does **not** re-export `ScramSHA256`. Directly importing `src/rawmongo/core/auth.js` is therefore an internal-path dependency, not the package-root public surface. (`index.js` lines 17–71)

##### **Q2 — What is the normal way this module gets used in an application?**

In normal application code, you use `MongoClient.connect()`, not `ScramSHA256` directly. `MongoClient.connect()` parses the URL, extracts `username`, `password`, and `authSource`, passes them into `ConnectionPool`, and then `Connection.handshake()` creates a fresh `ScramSHA256` instance and calls `auth.execute(...)` when credentials are present. (`mongo_client.js` lines 36–68; `pool.js` lines 89–119)

##### **Q3 — Can I call `ScramSHA256.execute(...)` directly anyway?**

Yes. The class itself does not require `MongoClient`, `Db`, or any RawNode provider lifecycle. Its direct contract is simply `execute(connection, credentials)`, where `credentials` is `{ username, password, db }`. (`auth.js` lines 18–23)

##### **Q4 — What does the `connection` object actually need to provide?**

It needs to provide a `command(...)` method that returns MongoDB-style reply documents. `execute(...)` calls `connection.command(...)` for the initial `saslStart`, the proof-bearing `saslContinue`, and an optional final `saslContinue`, and then reads fields such as `ok`, `done`, `payload`, `conversationId`, and `errmsg` directly from those replies. (`auth.js` lines 33–44, 79–88, 100–109)

##### **Q5 — What does `execute(...)` return on success? Is it chainable?**

It resolves with no meaningful value. There is no returned token, no wrapped authenticated connection, and no chainable `this`. In practice, success is represented by the returned promise resolving without an exception. (`auth.js` lines 22–118)

##### **Q6 — Which authentication mechanism does this file implement?**

Only `SCRAM-SHA-256`. The mechanism string is hard-coded in the `saslStart` command, and all crypto helpers in the file are SHA-256-based: PBKDF2-HMAC-SHA-256, HMAC-SHA-256, and SHA-256 hashing. There is no mechanism switch and no negotiation path in this file. (`auth.js` lines 33–39, 124–141)

##### **Q7 — What happens if no authentication database is provided?**

The module falls back to `"admin"`. In `auth.js`, every SCRAM command uses `$db: db || 'admin'`. In the standard RawMongo path, `MongoClient.connect()` also defaults `authSource` to `'admin'`, and `Connection.handshake()` passes that value into `auth.execute(...)`. (`auth.js` lines 33–39, 79–84, 102–107; `mongo_client.js` lines 51–68; `pool.js` lines 109–118)

##### **Q8 — Does `ScramSHA256` mutate my credentials object?**

No. The method destructures `const { username, password, db } = credentials;` and then uses those values locally. The input object is not modified by this file. (`auth.js` lines 22–23)

##### **Q9 — Does the class generate a fresh nonce every time I call `execute(...)`?**

No. The nonce is generated once in the constructor and stored on the instance as `this.nonce`. If you reuse the same `ScramSHA256` instance for multiple calls, you reuse that same nonce. RawMongo avoids that by constructing a fresh `ScramSHA256` inside each connection handshake. (`auth.js` lines 13–15, 30–31; `pool.js` lines 109–118)

##### **Q10 — Is reusing one `ScramSHA256` instance across multiple handshakes the intended pattern?**

Not in RawMongo’s own integration path. The pool creates a new auth instance inside `Connection.handshake()` for each connection bootstrap, which keeps nonce lifetime aligned to a single handshake. The code does not forbid reuse, but the built-in integration path clearly prefers one instance per connection authentication attempt. (`pool.js` lines 108–118; `auth.js` lines 13–15)

##### **Q11 — Does the module always verify the server signature?**

No. It always computes `serverSignature`, but it only compares that value when the parsed final payload contains `v=`. Also, `finalPayload` is populated only from `res2.payload`; if a third SASL round happens, `res3.payload` is not re-parsed for this comparison in the current implementation. (`auth.js` lines 75, 94–116)

> **Warning**
> The code’s mutual-auth check is real, but conditional. The stable fact to document is the executable behavior: verify `v=` when present in the parsed final payload from `res2.payload`, not “always verify the last server reply.”

##### **Q12 — What exact errors can this file throw on its own?**

These are the explicit error strings visible in the implementation:

| Condition                              | Exact thrown text                                         |
| -------------------------------------- | --------------------------------------------------------- |
| First SCRAM step failed                | `Auth Step 1 Failed: ${res1.errmsg}`                      |
| Server nonce mismatch                  | `Server nonce does not match client nonce (MITM attack?)` |
| Second SCRAM step failed               | `Auth Step 2 Failed: ${res2.errmsg}`                      |
| Final acknowledgement failed           | `Auth Finalize Failed: ${res3.errmsg}`                    |
| Final acknowledgement still incomplete | `Auth Handshake failed to complete.`                      |
| Server signature mismatch              | `Server signature verification failed`                    |

In addition, lower-level failures from `connection.command(...)`, `crypto.pbkdf2(...)`, `createHmac(...)`, or `createHash(...)` can bubble upward because this file does not wrap every underlying exception. (`auth.js` lines 41–59, 86–116, 125–141)

##### **Q13 — Does this module own socket setup, teardown, or pooled resource cleanup?**

No. Socket ownership lives in `Connection` inside `pool.js`. That class opens the TCP or TLS socket in `connect()`, performs the `hello` handshake, calls `auth.execute(...)`, marks the connection ready, and destroys the connection if handshake setup fails. `ScramSHA256` itself has no `connect()`, `close()`, `destroy()`, or event API. (`pool.js` lines 17–25, 54–83, 89–121; `auth.js` lines 12–164)

##### **Q14 — Does `auth.js` work without RawNode, and is it browser-safe?**

It can work without RawNode, but it is not browser-oriented. The file itself imports only `node:crypto` and `node:buffer`, and its public method only requires a compatible `connection.command(...)` object. However, the normal RawMongo runtime path also depends on `node:net` and `node:tls` in `pool.js`, which makes the full built-in integration server-side and Node-based. (`auth.js` lines 5–6, 18–23; `pool.js` lines 5–8, 54–83)

##### **Q15 — Does this file normalize raw server replies into a nicer result shape?**

No. It consumes raw reply fields directly. The logic checks `ok`, `done`, `payload`, `conversationId`, and `errmsg` exactly as returned by the transport layer. That means custom transports need to mirror MongoDB-style reply shape closely if they want to interoperate with `execute(...)`. (`auth.js` lines 41–59, 86–116)

##### **Q16 — Does this file escape usernames or normalize passwords before SCRAM derivation?**

No extra normalization is shown in the code. The username is interpolated directly into `n=${username},r=${this.nonce}`, and the password is passed directly into `_hi(...)`, which wraps `crypto.pbkdf2(...)`. There is no additional escaping or preprocessing layer in this file. (`auth.js` lines 23, 30–31, 64, 125–131)

##### **Q17 — Does this file support `SCRAM-SHA-1` or mechanism negotiation?**

No code for that exists here. The only mechanism name emitted is `SCRAM-SHA-256`, and every helper hard-codes SHA-256. If alternate mechanisms are needed, they would have to be implemented outside this file or added to it explicitly. (`auth.js` lines 33–39, 124–141)

---

### **3. Practical Takeaway**

The consistent pattern across all of these questions is simple:

* `auth.js` is a **narrow, low-level SCRAM worker**
* RawMongo’s normal entry point is still **`MongoClient.connect()`**
* the class expects a **raw command-capable connection**
* it is **Node-oriented**, **non-chainable**, and **resource-neutral**
* several behaviors are deliberately fixed in code: **SCRAM-SHA-256 only**, **`admin` fallback**, and **per-instance nonce state**

That makes it straightforward to audit and test, but it also means callers should not expect convenience abstractions that the code never implements.

---

### **4. Summary**

By Chapter 7, the most important distinction should be clear: `ScramSHA256` is exportable from its file, but in the actual RawMongo stack it behaves like internal driver infrastructure. Use it directly when you are extending or testing the connection/auth path. Use `MongoClient.connect()` when you want the supported application-facing flow.