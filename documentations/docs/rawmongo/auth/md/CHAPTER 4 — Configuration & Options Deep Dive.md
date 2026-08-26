# **RawMongo — Auth (`src/rawmongo/core/auth.js`) Documentation**

## **CHAPTER 4 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Scope**

`auth.js` has a very small configuration surface. That is intentional. `ScramSHA256` does not expose a constructor options object, does not negotiate mechanisms, and does not accept tuning flags for hashing, retries, logging, or transport. Almost everything about the handshake is fixed in code. The only real inputs are the `connection` object and the `credentials` object passed to `execute(...)`. In normal RawMongo usage, those values are assembled upstream by `MongoClient.connect()` and `Connection.handshake()`, not by end-user application code importing `auth.js` directly.

> **Note**
> This chapter focuses on what can be configured, what is hard-coded, how defaults are computed, and how upstream RawMongo configuration reaches this module.

---

# **2. What Is Actually Configurable?**

The practical answer is: **very little**.

| Surface               | Configurable? | Where it comes from                      | Notes                                                  |   |          |
| --------------------- | ------------- | ---------------------------------------- | ------------------------------------------------------ | - | -------- |
| Client nonce          | Indirectly    | Generated in constructor                 | Can be overridden manually after construction in tests |   |          |
| Username              | Yes           | `credentials.username`                   | No normalization or escaping in this file              |   |          |
| Password              | Yes           | `credentials.password`                   | Passed directly into PBKDF2                            |   |          |
| Auth database         | Yes           | `credentials.db`                         | Falls back with `db                                    |   | 'admin'` |
| Connection transport  | Yes           | `connection.command(...)` implementation | Must be supplied by caller                             |   |          |
| SCRAM mechanism       | No            | Hard-coded                               | Always `SCRAM-SHA-256`                                 |   |          |
| PBKDF2 digest         | No            | Hard-coded                               | Always `sha256`                                        |   |          |
| PBKDF2 output length  | No            | Hard-coded                               | Always `32`                                            |   |          |
| `autoAuthorize`       | No            | Hard-coded                               | Always `1`                                             |   |          |
| Channel-binding field | No            | Hard-coded                               | Always `c=biws`                                        |   |          |
| Retry policy          | No            | Not implemented                          | Caller must handle retries elsewhere                   |   |          |
| TLS / sockets         | No            | Upstream connection layer                | Not configured in `auth.js`                            |   |          |

This file therefore behaves more like a **fixed protocol implementation** than a general-purpose auth framework.

---

# **3. Direct Input Surface**

## **3.1 Constructor**

### **Signature**

```js
const auth = new ScramSHA256();
```

### **Constructor options**

None.

### **What happens**

The constructor immediately generates a Base64 nonce from 24 random bytes:

```js
this.nonce = crypto.randomBytes(24).toString('base64');
```

That nonce becomes part of the SCRAM conversation for that instance.

## **3.2 `execute(connection, credentials)`**

### **Signature**

```js
await auth.execute(connection, credentials);
```

### **Input table**

| Parameter              | Type     | Required        | Meaning               | Defaulting |   |          |
| ---------------------- | -------- | --------------- | --------------------- | ---------- | - | -------- |
| `connection`           | `object` | Yes             | Raw transport wrapper | No default |   |          |
| `credentials`          | `object` | Yes             | Auth input object     | No default |   |          |
| `credentials.username` | `string` | Yes in practice | MongoDB username      | No default |   |          |
| `credentials.password` | `string` | Yes in practice | MongoDB password      | No default |   |          |
| `credentials.db`       | `string` | No              | Auth database name    | `db        |   | 'admin'` |

The method destructures `const { username, password, db } = credentials;` and uses those values directly. There is no extra validation layer inside `auth.js`.

> **Warning**
> `db || 'admin'` is a plain JavaScript truthiness fallback. `undefined`, `null`, `''`, `0`, and `false` all become `"admin"`.

---

# **4. Credentials Object Deep Dive**

## **4.1 Options table**

| Option     | Type     |   Default | Meaning                  | Notes                                             |   |          |
| ---------- | -------- | --------: | ------------------------ | ------------------------------------------------- | - | -------- |
| `username` | `string` |      none | SCRAM username           | Embedded directly into `n=${username},r=${nonce}` |   |          |
| `password` | `string` |      none | Password used for PBKDF2 | Passed directly into `_hi(...)`                   |   |          |
| `db`       | `string` | `"admin"` | Authentication database  | Computed via `db                                  |   | 'admin'` |

## **4.2 What the code does not do**

This module does **not**:

* validate missing username/password before building messages
* escape reserved SCRAM username characters
* apply SASLprep or password normalization
* reject malformed-but-truthy values early
* distinguish between “missing db” and “falsy db”

Those are important operational facts, because they affect how carefully callers should prepare credentials before invoking the module.

---

# **5. Connection Contract Deep Dive**

`auth.js` is transport-agnostic. It only assumes a command-capable connection object.

## **5.1 Minimum required shape**

```js
const connection = {
  async command(doc) {
    // send MongoDB command and return server reply
  }
};
```

## **5.2 Reply fields consumed by `auth.js`**

| Reply field      | Used in step            | Required?       | Purpose                                |
| ---------------- | ----------------------- | --------------- | -------------------------------------- |
| `ok`             | All server replies      | Yes             | Numeric success indicator              |
| `done`           | `res1`, `res2`, `res3`  | Yes             | Indicates SASL conversation completion |
| `payload`        | `res1`, optional `res2` | Usually         | Carries Base64 SCRAM payloads          |
| `conversationId` | `res1`, `res2`          | Yes after start | Required for `saslContinue`            |
| `errmsg`         | Failure cases           | On failure      | Used in thrown error messages          |

## **5.3 Important contract details**

| Behavior                                               | Practical requirement                                                              |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Failure checks use `res.ok === 0`                      | Return MongoDB-style numeric `ok`, not just booleans                               |
| `payload` is decoded with `Buffer.from(..., 'base64')` | Return Base64 payload strings in MongoDB reply shape                               |
| Final verification reads only `res2.payload`           | If a later reply carries `v=...`, this method does not re-parse that later payload |

This module does not normalize replies before consuming them. It trusts the transport layer to return MongoDB-shaped command results.

---

# **6. Effective Defaults and Hard-Coded Settings**

Most “options” in this module are really fixed implementation choices.

| Setting                      | Effective value                | Configurable?   | Where defined              |   |          |
| ---------------------------- | ------------------------------ | --------------- | -------------------------- | - | -------- |
| Mechanism                    | `SCRAM-SHA-256`                | No              | `saslStart.mechanism`      |   |          |
| Nonce bytes                  | `24`                           | No              | constructor                |   |          |
| Nonce encoding               | Base64                         | No              | constructor                |   |          |
| Auth DB fallback             | `"admin"`                      | Yes, indirectly | `db                        |   | 'admin'` |
| `autoAuthorize`              | `1`                            | No              | `saslStart.autoAuthorize`  |   |          |
| PBKDF2 digest                | `sha256`                       | No              | `_hi(...)`                 |   |          |
| PBKDF2 length                | `32`                           | No              | `_hi(...)`                 |   |          |
| HMAC digest                  | `sha256`                       | No              | `_hmac(...)`               |   |          |
| Hash digest                  | `sha256`                       | No              | `_h(...)`                  |   |          |
| Channel-binding field        | `c=biws`                       | No              | client-final message       |   |          |
| Third-step payload           | `Buffer.alloc(0)`              | No              | final acknowledgement step |   |          |
| Final server-signature check | Conditional on `parsedFinal.v` | No              | fixed code path            |   |          |

### **Meaning of those defaults**

* This file supports **one** MongoDB auth mechanism.
* The cryptographic primitive set is fixed.
* The auth database can change, but the mechanism and message structure cannot.
* The final verification policy is code-driven, not option-driven.

> **Warning**
> There is no configuration flag to force strict parsing, strict final-signature presence, alternate mechanisms, alternate digests, or alternate PBKDF2 length.

---

# **7. How Upstream RawMongo Configuration Feeds This Module**

In normal application use, `auth.js` is fed by `MongoClient` and `ConnectionPool`.

## **7.1 `MongoClient.connect()`**

`MongoClient.connect()` does four auth-relevant things:

| Step                           | Code behavior                                                                   |   |          |
| ------------------------------ | ------------------------------------------------------------------------------- | - | -------- |
| Parse URL                      | `new URL(this.url)`                                                             |   |          |
| Decode credentials             | `decodeURIComponent(parsed.username)` and `decodeURIComponent(parsed.password)` |   |          |
| Compute auth source            | `parsed.searchParams.get('authSource')                                          |   | 'admin'` |
| Decide whether auth is enabled | `auth: (username && password) ? { username, password } : null`                  |   |          |

That means RawMongo only passes credentials into the pool when **both** username and password are truthy.

## **7.2 `Connection.handshake()`**

The connection layer then creates a fresh auth worker during bootstrap:

```js
if (this.options.auth) {
  const auth = new ScramSHA256();
  const db = this.options.authSource || 'admin';

  await auth.execute(this, {
    username: this.options.auth.username,
    password: this.options.auth.password,
    db: db
  });
}
```

This is the normal path that application code reaches through `client.connect()`. It also means RawMongo uses a fresh nonce per connection handshake, because it creates a fresh `ScramSHA256` instance there.

## **7.3 Package-root visibility**

`src/rawmongo/index.js` exports `MongoClient`, `Db`, `Collection`, `Admin`, ORM helpers, migrations, and GridFS types, but it does **not** export `ScramSHA256` or `core/auth.js` from the package root. So direct imports from `auth.js` are an internal-path choice, not the main package API path.

---

# **8. Effective Precedence Rules**

## **8.1 Auth database precedence**

| Usage path                                 | Final auth DB used |
| ------------------------------------------ | ------------------ |
| Direct `execute(..., { db: 'users' })`     | `'users'`          |
| Direct `execute(..., { db: '' })`          | `'admin'`          |
| `MongoClient` URL with `?authSource=users` | `'users'`          |
| `MongoClient` URL without `authSource`     | `'admin'`          |
| Handshake receives falsy `authSource`      | `'admin'`          |

This happens because the pool layer computes `this.options.authSource || 'admin'`, and `auth.js` also computes `$db: db || 'admin'`. The same fallback appears twice in the stack.

## **8.2 Credential enablement precedence in normal app usage**

| URL state                         | Pool auth setting        |
| --------------------------------- | ------------------------ |
| Username and password both truthy | `{ username, password }` |
| Username missing                  | `null`                   |
| Password missing                  | `null`                   |
| Username empty string             | `null`                   |
| Password empty string             | `null`                   |

So this URL:

```txt
mongodb://app_user@127.0.0.1:27017/app
```

does **not** configure SCRAM auth in RawMongo’s normal bootstrap path, because `password` is falsy and the pool receives `auth: null`.

---

# **9. Recommended Configuration Profiles**

This module is too small to have a large “preset” matrix, but a few patterns are useful.

| Profile                      | Recommended input                                                   | Why                                         |
| ---------------------------- | ------------------------------------------------------------------- | ------------------------------------------- |
| Direct internal/test use     | Explicit `username`, `password`, and `db`                           | Avoid implicit fallback confusion           |
| Standard application use     | Use `MongoClient` URI with both credentials present                 | Lets pool/handshake own nonce and lifecycle |
| Explicit auth DB             | Set `db` or `authSource` deliberately                               | Prevent accidental fallback to `"admin"`    |
| Deterministic test fixtures  | Override `auth.nonce` after construction                            | Makes handshake payloads reproducible       |
| Custom transport integration | Implement `connection.command(...)` returning MongoDB-style replies | Matches what `auth.js` actually consumes    |

## **9.1 “Safe/admin” recommendation**

When the server expects admin-based auth, prefer being explicit:

```txt
mongodb://app_user:secret@127.0.0.1:27017/app?authSource=admin
```

Even though `admin` is already the fallback, explicit configuration reduces ambiguity and makes intent obvious in production configs.

## **9.2 What not to rely on**

Do not rely on:

* empty strings as meaningful values for `db`
* partial credentials in the URI
* runtime flags to switch mechanism or hash algorithm
* `auth.js` to configure TLS, retries, or timeouts

Those behaviors are not implemented here.

---

# **10. Runnable Examples**

## **10.1 Direct low-level configuration**

```js
import { ScramSHA256 } from './src/rawmongo/core/auth.js';

const auth = new ScramSHA256();

await auth.execute(connection, {
  username: 'app_user',
  password: 'secret',
  db: 'admin'
});
```

### **Why this is the safest direct call**

* no implicit `db` fallback
* no dependency on URL parsing
* no ambiguity about auth database

## **10.2 Standard application configuration through `MongoClient`**

```js
import MongoClient from './src/rawmongo/index.js';

const client = new MongoClient(
  'mongodb://app_user:secret@127.0.0.1:27017/app?authSource=users'
);

await client.connect();
```

### **What happens upstream**

* URL credentials are decoded
* `authSource=users` is passed into the pool
* `Connection.handshake()` creates `new ScramSHA256()`
* `auth.execute(...)` runs with `db: 'users'`

## **10.3 Missing password means no pool auth bootstrap**

```js
import MongoClient from './src/rawmongo/index.js';

const client = new MongoClient(
  'mongodb://app_user@127.0.0.1:27017/app'
);

await client.connect();
```

### **What this means**

RawMongo parses the username, but because `password` is falsy, it sets `auth: null` in the pool options. This means the connection bootstrap does not run `ScramSHA256.execute(...)` on that path.

## **10.4 Deterministic nonce for internal tests**

```js
import { ScramSHA256 } from './src/rawmongo/core/auth.js';

const auth = new ScramSHA256();
auth.nonce = 'fixed-client-nonce';

// Useful when you want reproducible client-first messages in tests.
```

---

# **11. Non-Obvious Rules and Gotchas**

| Gotcha                                                           | Why it happens                          | Safer approach                                    |          |                           |
| ---------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------- | -------- | ------------------------- |
| Empty `db` becomes `"admin"`                                     | Uses `db                                |                                                   | 'admin'` | Always pass a real string |
| Partial credentials disable auth bootstrap in `MongoClient` flow | Pool auth uses `(username && password)` | Supply both fields explicitly                     |          |                           |
| Username is inserted directly into SCRAM payload                 | No escaping logic in file               | Pre-sanitize at caller boundary                   |          |                           |
| Transport settings cannot be configured here                     | Sockets/TLS live in pool layer          | Configure them through `MongoClient` / pool       |          |                           |
| `execute(...)` trusts reply shape                                | No response normalization layer         | Make custom transports return Mongo-style replies |          |                           |
| Final signature check is not option-driven                       | Fixed code path                         | Do not assume strict-policy toggles exist         |          |                           |

The most important configuration mistake is treating this file like a flexible auth library. It is not. It is a narrow SCRAM-SHA-256 implementation with a small, explicit input surface.

---

# **12. Summary**

`auth.js` has only a few effective inputs: a `connection`, a `credentials` object, and a constructor-generated nonce. Everything else is either computed upstream or fixed in code. The auth database defaults through plain truthiness, `MongoClient.connect()` only enables pool auth when both username and password are present, and `Connection.handshake()` is the normal place where RawMongo instantiates and runs `ScramSHA256`. For most users, the practical configuration surface is therefore the MongoDB URI and `authSource`, not the class itself.

Reply: “Begin Chapter 5” to continue.
