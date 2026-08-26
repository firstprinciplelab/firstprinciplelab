---
title: Deployment Configuration Patterns
description: CHAPTER 18 — Deployment Configuration Patterns and Environment Contracts
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/deployment-configuration
category: Deployment Configuration Patterns
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Scope**

This chapter documents how RawMongo authentication should be configured in deployed applications.

`auth.js` itself does not read environment variables, parse `.env` files, resolve secrets, or accept deployment profiles. It receives already-extracted credentials from the connection layer. The deployable configuration surface is therefore mostly the `MongoClient` connection string and a small constructor `options` object consumed by `mongo_client.js`.

The source-proven path is:

```text picker
application config
  -> MongoClient(url, options)
    -> MongoClient.connect()
      -> URL parsing
      -> ConnectionPool({ auth, authSource, tls, minSize, maxSize })
        -> Connection.handshake()
          -> hello
          -> ScramSHA256.execute(connection, { username, password, db })
```

The important source facts are:

* `MongoClient.connect()` parses the URL with `new URL(this.url)` (`mongo_client.js`:40).
* It decodes URL username and password with `decodeURIComponent(...)` (`mongo_client.js`:47-49).
* It reads `authSource` from query parameters and defaults to `"admin"` (`mongo_client.js`:51-52).
* It enables pool auth only when both username and password are truthy (`mongo_client.js`:65-67).
* It passes `authSource` into the pool, and `Connection.handshake()` passes that database name into `ScramSHA256.execute(...)` (`pool.js`:108-119).
* `auth.js` still applies its own `$db: db || 'admin'` fallback in every SCRAM command (`auth.js`:33-39, `auth.js`:79-84, `auth.js`:101-107).

> **Note**
> This chapter is about deployment configuration around `auth.js`, not about adding new auth APIs.

---

### **2. What RawMongo Reads From the Connection URL**

#### **2.1 URL fields consumed by `MongoClient.connect()`**

| URL component | Example                     | RawMongo behavior                              | Source                                            |
| ------------- | --------------------------- | ---------------------------------------------- | ------------------------------------------------- |
| protocol      | `mongodb:` / `mongodb+srv:` | used to infer TLS for `mongodb+srv:`           | `mongo_client.js`:64                              |
| hostname      | `db.example.com`            | becomes pool `host`; fallback is `"localhost"` | `mongo_client.js`:43-45                           |
| port          | `27017`                     | parsed as integer; fallback is `27017`         | `mongo_client.js`:43-45                           |
| username      | `app_user`                  | decoded with `decodeURIComponent(...)`         | `mongo_client.js`:47-49                           |
| password      | `secret`                    | decoded with `decodeURIComponent(...)`         | `mongo_client.js`:47-49                           |
| pathname      | `/app`                      | used later as default database name            | `mongo_client.js`:83-87, `mongo_client.js`:97-103 |
| `authSource`  | `?authSource=admin`         | defaults to `"admin"`                          | `mongo_client.js`:51-52                           |
| `minPoolSize` | `?minPoolSize=2`            | parsed, then falls back to options or `1`      | `mongo_client.js`:53                              |
| `maxPoolSize` | `?maxPoolSize=10`           | parsed, then falls back to options or `10`     | `mongo_client.js`:54                              |

#### **2.2 URL fields not shown in current auth path**

The current `mongo_client.js` auth path does **not** show parsing for:

* `authMechanism`
* `replicaSet`
* `readPreference`
* `retryWrites`
* `tls=true` query parameter
* TLS certificate files
* SRV DNS record resolution
* SCRAM-SHA-1 fallback
* mechanism negotiation

That means those features should not be documented as supported by `auth.js` or by the visible connection bootstrap code unless implemented elsewhere.

> **Warning**
> `parsed.protocol === 'mongodb+srv:'` sets `tls: true`, but the visible code does not implement SRV DNS discovery. Do not document full MongoDB SRV behavior from this file alone (`mongo_client.js`:64).

---

### **3. Deployment Contract for Credentials**

#### **3.1 Required credential shape**

The effective credential object passed to `ScramSHA256.execute(...)` is:

```js
{
  username: this.options.auth.username,
  password: this.options.auth.password,
  db: this.options.authSource || 'admin'
}
```

from `Connection.handshake()` (`pool.js`:108-119).

That means RawMongo’s deployed auth configuration must ultimately provide:

| Field      | Required for SCRAM bootstrap? | Source of value  |
| ---------- | ----------------------------: | ---------------- |
| `username` |                           Yes | URL username     |
| `password` |                           Yes | URL password     |
| `db`       |       No; defaults to `admin` | URL `authSource` |

#### **3.2 Both username and password must be present**

The pool receives credentials only when this expression is truthy:

```js
auth: (username && password) ? { username, password } : null
```

(`mongo_client.js`:65-67)

##### **Effective behavior**

| URL credentials                  | Pool auth configured? |
| -------------------------------- | --------------------: |
| username and password            |                   Yes |
| username only                    |                    No |
| password only                    |                    No |
| neither                          |                    No |
| empty username or empty password |                    No |

> **Warning**
> A partially configured secret can make RawMongo skip SCRAM bootstrap entirely in the normal `MongoClient` path.

---

### **4. Recommended Connection String Patterns**

#### **4.1 Basic authenticated deployment**

```js
import MongoClient from '#rawmongo';

const client = new MongoClient(
  'mongodb://app_user:secret@db.example.com:27017/app?authSource=admin'
);

await client.connect();
```

##### **What this configures**

| Setting              | Effective value        |
| -------------------- | ---------------------- |
| host                 | `db.example.com`       |
| port                 | `27017`                |
| default app database | `app`                  |
| auth database        | `admin`                |
| auth mechanism       | `SCRAM-SHA-256`        |
| pool min size        | `1` unless overridden  |
| pool max size        | `10` unless overridden |

#### **4.2 Non-admin auth database**

```js
const client = new MongoClient(
  'mongodb://app_user:secret@db.example.com:27017/app?authSource=users'
);

await client.connect();
```

This sends SCRAM commands with `$db: 'users'` through the `credentials.db` value passed into `auth.execute(...)`, unless a later layer changes that value. The direct auth module fallback remains `$db: db || 'admin'` (`auth.js`:33-39, `auth.js`:79-84, `auth.js`:101-107).

#### **4.3 Explicit pool sizing in the URI**

```js
const client = new MongoClient(
  'mongodb://app_user:secret@db.example.com:27017/app?authSource=admin&minPoolSize=2&maxPoolSize=20'
);

await client.connect();
```

`MongoClient.connect()` parses those query parameters with `parseInt(...)` and falls back to constructor options or defaults when parsing yields a falsy value (`mongo_client.js`:53-54).

> **Important**
> The current pool warm-up implementation has lifecycle details documented in Chapter 14. Source-wise, `ConnectionPool.connect()` calls `_createConnection()` `minPoolSize` times, but the audited code does not insert those warm-up connections into `available` or `inUse` (`pool.js`:619-625, `pool.js`:670-698).

---

### **5. Constructor Options That Affect Auth Bootstrap Indirectly**

`auth.js` has no options object. `MongoClient` has an `options` object, and a few options affect the connection layer around auth.

#### **5.1 Options table**

| Option        | Type         | Default behavior                       | Effect on auth path                             | Source                                  |                                        |                                       |
| ------------- | ------------ | -------------------------------------- | ----------------------------------------------- | --------------------------------------- | -------------------------------------- | ------------------------------------- |
| `tls`         | truthy/falsy | `this.options.tls                      |                                                 | parsed.protocol === 'mongodb+srv:'`     | controls TCP vs TLS socket before auth | `mongo_client.js`:64, `pool.js`:54-72 |
| `minPoolSize` | number       | fallback after URL query; default `1`  | controls startup connection creation count      | `mongo_client.js`:53, `pool.js`:619-625 |                                        |                                       |
| `maxPoolSize` | number       | fallback after URL query; default `10` | controls max concurrent tracked active capacity | `mongo_client.js`:54, `pool.js`:628-660 |                                        |                                       |

#### **5.2 TLS example**

```js
const client = new MongoClient(
  'mongodb://app_user:secret@db.example.com:27017/app?authSource=admin',
  {
    tls: true
  }
);

await client.connect();
```

If `tls` is truthy, `Connection.connect()` uses `tls.connect(...)`; otherwise it uses `net.createConnection(...)` (`pool.js`:54-72).

> **Note**
> TLS setup is outside `auth.js`. `ScramSHA256` receives only a `connection.command(...)` transport and does not know whether the underlying socket is TCP or TLS.

---

### **6. Environment Variable Pattern**

RawMongo does not define environment variable names. Applications can still use environment variables to build the URL before constructing `MongoClient`.

#### **6.1 Simple environment pattern**

```js
import MongoClient from '#rawmongo';

const url = process.env.MONGO_URL;

if (!url) {
  throw new Error('MONGO_URL is required');
}

const client = new MongoClient(url);
await client.connect();
```

This is application code, not a RawMongo built-in feature.

#### **6.2 Safer structured environment pattern**

When composing a URL from separate secret fields, encode credentials explicitly because `MongoClient.connect()` decodes them with `decodeURIComponent(...)` (`mongo_client.js`:47-49).

```js
import MongoClient from '#rawmongo';

function buildMongoUrlFromEnv(env = process.env) {
  const username = encodeURIComponent(env.MONGO_USERNAME || '');
  const password = encodeURIComponent(env.MONGO_PASSWORD || '');
  const host = env.MONGO_HOST || 'localhost';
  const port = env.MONGO_PORT || '27017';
  const database = env.MONGO_DATABASE || 'app';
  const authSource = encodeURIComponent(env.MONGO_AUTH_SOURCE || 'admin');

  if (!username || !password) {
    throw new Error('MONGO_USERNAME and MONGO_PASSWORD are required');
  }

  return `mongodb://${username}:${password}@${host}:${port}/${database}?authSource=${authSource}`;
}

const client = new MongoClient(buildMongoUrlFromEnv());
await client.connect();
```

##### **Why this pattern fits RawMongo**

| Pattern choice                                 | Reason                                               |
| ---------------------------------------------- | ---------------------------------------------------- |
| credentials are URL-encoded                    | RawMongo decodes them during `connect()`             |
| both username and password are required        | RawMongo only enables pool auth when both are truthy |
| `authSource` is explicit                       | avoids implicit fallback to `admin`                  |
| URL is built before `MongoClient` construction | RawMongo accepts a URL string                        |

> **Warning**
> Do not print the generated URL in production logs. It contains credentials.

---

### **7. Safe Secret Handling Guidance**

#### **7.1 What RawMongo does not do**

The current auth/bootstrap code does not:

* redact secrets
* validate secret strength
* load secrets from a vault
* rotate credentials
* mask connection strings in thrown errors
* provide a logging hook
* zero memory buffers containing derived key material

The password is passed from URL parsing into pool options, then into `auth.execute(...)`, then into `_hi(...)` for PBKDF2 (`mongo_client.js`:47-67; `pool.js`:108-119; `auth.js`:22-24, `auth.js`:64, `auth.js`:124-131).

#### **7.2 Application responsibilities**

| Responsibility     | Recommended approach                                              |
| ------------------ | ----------------------------------------------------------------- |
| secret source      | use deployment secret storage outside RawMongo                    |
| URL construction   | encode username/password with `encodeURIComponent(...)`           |
| logging            | log booleans like `hasUsername`, not raw values                   |
| rotation           | create a new client with new credentials and close the old client |
| incident debugging | classify error strings without dumping SCRAM payloads             |

#### **7.3 Redacted configuration summary**

```js
function summarizeMongoConfig(url) {
  const parsed = new URL(url);

  return {
    protocol: parsed.protocol,
    host: parsed.hostname || 'localhost',
    port: parsed.port || '27017',
    database: parsed.pathname.length > 1 ? parsed.pathname.slice(1) : 'test',
    authSource: parsed.searchParams.get('authSource') || 'admin',
    hasUsername: Boolean(parsed.username),
    hasPassword: Boolean(parsed.password),
    minPoolSize: parsed.searchParams.get('minPoolSize') || null,
    maxPoolSize: parsed.searchParams.get('maxPoolSize') || null
  };
}
```

This summary mirrors fields `MongoClient.connect()` actually consumes, without exposing the credential values.

---

### **8. Deployment Matrix**

#### **8.1 Common deployments**

| Deployment style                | Suggested URL shape                                                     | Notes                                                  |
| ------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------ |
| local development, no auth      | `mongodb://localhost:27017/app`                                         | pool auth is `null` because no credentials are present |
| local development, auth         | `mongodb://user:pass@localhost:27017/app?authSource=admin`              | normal SCRAM path                                      |
| app user stored outside `admin` | `mongodb://user:pass@host:27017/app?authSource=users`                   | explicit non-admin auth DB                             |
| TLS socket                      | `mongodb://user:pass@host:27017/app?authSource=admin` + `{ tls: true }` | TLS is configured before SCRAM                         |
| URI-driven pool sizing          | `...?minPoolSize=2&maxPoolSize=20`                                      | parsed in `MongoClient.connect()`                      |
| constructor-driven pool sizing  | URL plus `{ minPoolSize: 2, maxPoolSize: 20 }`                          | used when URL query values are falsy                   |

#### **8.2 Unsupported or unproven deployment assumptions**

| Assumption                                         | Source-safe answer                 |
| -------------------------------------------------- | ---------------------------------- |
| `authMechanism=SCRAM-SHA-1` works                  | Not shown                          |
| `authMechanism` selection works                    | Not shown                          |
| SRV DNS discovery is implemented                   | Not shown                          |
| TLS query parameters are parsed                    | Not shown                          |
| credential rotation happens inside one live pool   | Not shown                          |
| `Db.authenticate()` can log in after connect       | False; it throws                   |
| package-root `authenticate` performs MongoDB login | False; it is JWT middleware export |

---

### **9. Pool Sizing and Auth Cost in Deployments**

Authentication cost is paid when a physical connection is created and handshaken, not for every ordinary command.

#### **9.1 What affects auth frequency**

| Setting / behavior                            | Effect                                                                         |
| --------------------------------------------- | ------------------------------------------------------------------------------ |
| creating a new `MongoClient`                  | creates a new pool and new connection bootstrap path                           |
| `minPoolSize`                                 | controls how many `_createConnection()` calls happen during `pool.connect()`   |
| `maxPoolSize`                                 | controls how many checked-out connections can exist before wait queue behavior |
| repeated `client.close()` and new `connect()` | repeats socket open, `hello`, and SCRAM                                        |
| reusing one connected client                  | amortizes authentication over pooled sockets                                   |

The relevant source path is `MongoClient.connect()` creating the pool, `ConnectionPool.connect()` creating initial connections, and `Connection.handshake()` running SCRAM when configured (`mongo_client.js`:59-74; `pool.js`:89-121, `pool.js`:619-625).

#### **9.2 Practical deployment guidance**

| Goal                                  | Configuration approach                                      |
| ------------------------------------- | ----------------------------------------------------------- |
| low startup cost                      | keep `minPoolSize` modest                                   |
| fewer cold acquisitions after startup | raise `minPoolSize`, after lifecycle behavior is understood |
| more concurrent operations            | raise `maxPoolSize`                                         |
| less repeated auth work               | reuse the client instead of reconnecting                    |
| clearer failure diagnosis             | use explicit `authSource`                                   |

> **Warning**
> Because current warm-up bookkeeping has audited gaps, deployment guidance around `minPoolSize` should be paired with the pool lifecycle notes from Chapter 14 until that implementation is hardened.

---

### **10. Graceful Startup and Shutdown Pattern**

#### **10.1 Startup**

```js
import MongoClient from '#rawmongo';

export async function startMongo() {
  const url = process.env.MONGO_URL;

  if (!url) {
    throw new Error('MONGO_URL is required');
  }

  const client = new MongoClient(url, {
    tls: process.env.MONGO_TLS === 'true'
  });

  await client.connect();

  return client;
}
```

#### **10.2 Shutdown**

```js
export async function stopMongo(client) {
  if (!client) return;
  await client.close();
}
```

`MongoClient.close()` delegates to `this.s.pool.close()` when a pool exists (`mongo_client.js`:115-119). `ConnectionPool.close()` marks the pool closed, destroys tracked available and in-use connections, clears arrays/sets, and returns (`pool.js`:692-698).

#### **10.3 Failed startup cleanup**

Because `MongoClient.connect()` can leave partial state when `pool.connect()` rejects, application startup code can defensively close the client before rethrowing.

```js
export async function startMongoFresh(url, options = {}) {
  const client = new MongoClient(url, options);

  try {
    await client.connect();
    return client;
  } catch (error) {
    try {
      await client.close();
    } catch {
      // Preserve the original startup failure.
    }

    throw error;
  }
}
```

This pattern does not change RawMongo internals; it simply treats a failed connect as a partially initialized client state, which is the safest reading of the current code.

---

### **11. Deployment Review Checklist**

Before deploying a RawMongo application that uses authenticated MongoDB access, verify:

| Check                                                                      | Expected answer                                     |
| -------------------------------------------------------------------------- | --------------------------------------------------- |
| Is the app using `MongoClient.connect()` rather than direct `ScramSHA256`? | Yes                                                 |
| Are username and password both present?                                    | Yes                                                 |
| Is `authSource` explicit?                                                  | Prefer yes                                          |
| Are credentials URL-encoded if composed manually?                          | Yes                                                 |
| Are raw URLs excluded from logs?                                           | Yes                                                 |
| Is TLS configured where the deployment requires it?                        | Yes, through constructor `tls` or protocol behavior |
| Is pool sizing intentional?                                                | Yes                                                 |
| Is the client reused rather than recreated per request?                    | Yes                                                 |
| Is shutdown calling `client.close()`?                                      | Yes                                                 |
| Is failed startup treated as partial initialization?                       | Yes, unless internals are hardened                  |

---

### **12. Summary**

Deployment configuration for RawMongo authentication is intentionally URL-centered:

* credentials come from the connection string
* `authSource` controls the authentication database
* both username and password must be truthy for SCRAM bootstrap to run
* TLS and pool sizing are configured around the auth module, not inside it
* `ScramSHA256` remains a low-level worker reached through `Connection.handshake()`
* `Db.authenticate()` is not a supported deployment-time login step

The safest production pattern is therefore:

```text picker
explicit encoded credentials
+ explicit authSource
+ intentional TLS setting
+ intentional pool sizing
+ one long-lived MongoClient
+ graceful close on shutdown
+ no raw secret logging
```

That pattern matches the source code without inventing additional configuration behavior.
