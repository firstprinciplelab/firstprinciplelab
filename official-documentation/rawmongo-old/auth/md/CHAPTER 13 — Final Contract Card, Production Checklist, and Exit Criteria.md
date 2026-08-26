# **RawMongo — Auth (`src/rawmongo/core/auth.js`) Documentation**

## **CHAPTER 13 — Final Contract Card, Production Checklist, and Exit Criteria**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. One-Page Final View**

`src/rawmongo/core/auth.js` is a **low-level, Node-only SCRAM-SHA-256 handshake worker**. It exports one class, `ScramSHA256`, generates one nonce per instance, sends `saslStart` and `saslContinue` commands through `connection.command(...)`, derives the SCRAM proof with PBKDF2/HMAC/SHA-256, and resolves with no return value on success. It does not open sockets, does not manage the pool, does not own cleanup, and is not re-exported from the package root. In normal RawMongo usage, `MongoClient.connect()` parses URI credentials, `Connection.handshake()` sends `hello`, and that handshake then constructs `new ScramSHA256()` and calls `execute(...)` when credentials exist. (`auth.js`:12-164; `pool.js`:54-121; `mongo_client.js`:36-89; `index.js`:14-71)

> **Note**
> This chapter is the compressed decision sheet for the whole module. It answers: what can you rely on, what should you avoid, and what is the safest supported usage path?

---

# **2. Final Module Contract Card**

## **2.1 Export surface**

| Export        | Type  | Purpose                                                                     | Stable?            |
| ------------- | ----- | --------------------------------------------------------------------------- | ------------------ |
| `ScramSHA256` | class | Perform one SCRAM-SHA-256 authentication conversation over a raw connection | ⚠️ Internal-facing |

`auth.js` exports `ScramSHA256`, but `src/rawmongo/index.js` does not re-export it. The package root instead exports higher-level driver types plus a separate JWT-oriented `authenticate` symbol from `../jwt/middleware/auth.js`. (`auth.js`:12-164; `index.js`:17-42)

## **2.2 Call contract**

| Item                      | Real contract                                        |   |          |
| ------------------------- | ---------------------------------------------------- | - | -------- |
| Constructor               | `new ScramSHA256()`                                  |   |          |
| Main method               | `await auth.execute(connection, credentials)`        |   |          |
| `connection` requirement  | must provide `command(doc, options?)`-style behavior |   |          |
| `credentials` shape       | `{ username, password, db }`                         |   |          |
| Success return            | `Promise<void>`                                      |   |          |
| Persistent instance state | `nonce` only                                         |   |          |
| Default auth DB           | `db                                                  |   | 'admin'` |

The constructor sets `this.nonce = crypto.randomBytes(24).toString('base64')`, and `execute(...)` destructures `{ username, password, db }` directly. (`auth.js`:13-23)

## **2.3 Runtime assumptions**

| Assumption        | Confirmed? | Evidence                                                         |
| ----------------- | ---------- | ---------------------------------------------------------------- |
| Node.js runtime   | ✅          | imports `node:crypto` and `node:buffer`                          |
| Browser-ready     | ❌          | no browser path exists in this file                              |
| Socket ownership  | ❌          | sockets are opened in `Connection.connect()`                     |
| Pool ownership    | ❌          | pool lifecycle lives in `ConnectionPool`                         |
| Session awareness | ❌          | sessions are injected later by `MongoClient.executeCommand(...)` |

(`auth.js`:5-6, 22-164; `pool.js`:54-83, 619-698; `mongo_client.js`:128-160)

---

# **3. What the Module Guarantees**

## **3.1 Confirmed guarantees**

| Guarantee                 | What the code proves                                                         |   |          |
| ------------------------- | ---------------------------------------------------------------------------- | - | -------- |
| Fixed mechanism           | always sends `SCRAM-SHA-256`                                                 |   |          |
| One nonce per instance    | nonce is created in the constructor and reused by that instance              |   |          |
| Default auth DB           | every SCRAM command uses `$db: db                                            |   | 'admin'` |
| Nonce continuity check    | throws if the returned server nonce does not start with the client nonce     |   |          |
| Step-specific auth errors | throws distinct step-1, step-2, finalize, and signature-verification errors  |   |          |
| No resource ownership     | no `connect()`, `close()`, `destroy()`, or event API exists on `ScramSHA256` |   |          |

(`auth.js`:13-15, 33-39, 57-59, 79-117)

## **3.2 Exact thrown errors**

| Condition            | Exact message                                             |
| -------------------- | --------------------------------------------------------- |
| first reply failed   | `Auth Step 1 Failed: ${res1.errmsg}`                      |
| nonce mismatch       | `Server nonce does not match client nonce (MITM attack?)` |
| second reply failed  | `Auth Step 2 Failed: ${res2.errmsg}`                      |
| final ack failed     | `Auth Finalize Failed: ${res3.errmsg}`                    |
| final ack incomplete | `Auth Handshake failed to complete.`                      |
| signature mismatch   | `Server signature verification failed`                    |

(`auth.js`:43, 57-59, 88, 108-116)

---

# **4. What the Module Does *Not* Guarantee**

This is the most important section to keep accurate.

## **4.1 Non-guarantees table**

| Not guaranteed                                               | Why                                                  |
| ------------------------------------------------------------ | ---------------------------------------------------- |
| package-root export stability                                | `index.js` does not export `ScramSHA256`             |
| alternate auth mechanisms                                    | no mechanism selector exists                         |
| transport security                                           | TLS lives in `pool.js`, not `auth.js`                |
| strict final-signature presence                              | comparison only runs when parsed `v=` exists         |
| parsing of a later `res3.payload` for signature verification | `finalPayload` is filled only from `res2.payload`    |
| input validation for username/password/db                    | `execute(...)` destructures and uses values directly |
| db-level re-authentication later                             | `Db.authenticate()` is stubbed to throw              |

(`index.js`:17-42; `auth.js`:22-23, 33-39, 94-116; `pool.js`:69-72; `db.js`:223-227)

> **Warning**
> The current implementation computes `serverSignature`, but it only compares that value when `parsedFinal.v` exists, and `parsedFinal` is built from `finalPayload` derived from `res2.payload`. That is narrower than “always verifies the final server reply.” (`auth.js`:90-116)

---

# **5. Supported Usage Paths**

## **5.1 Best-supported application path**

The intended application-facing path is:

```js
import MongoClient from './src/rawmongo/index.js';

const client = new MongoClient(
  'mongodb://app_user:secret@127.0.0.1:27017/app?authSource=admin'
);

await client.connect();
```

This path is supported because `MongoClient.connect()` parses the URI, extracts `username`, `password`, and `authSource`, creates the pool, waits for `pool.connect()`, and only then wires `Model` and `Mongo` globals. (`mongo_client.js`:36-89)

## **5.2 Valid internal path**

Direct use of `ScramSHA256` is appropriate for:

* low-level driver tests
* custom `connection.command(...)` adapters
* protocol debugging
* internal driver extension work

That is safe because `execute(...)` depends only on a command-capable connection object and the credential object. (`auth.js`:22-117)

## **5.3 Unsupported or misleading paths**

| Path                                          | Why it is wrong for this module                                      |
| --------------------------------------------- | -------------------------------------------------------------------- |
| `Db.authenticate()`                           | always throws and tells callers to use connection-string credentials |
| package-root `authenticate` for MongoDB login | that export is JWT middleware, not SCRAM login                       |
| using `auth.js` as a socket manager           | sockets are owned by `Connection`                                    |
| treating auth as a per-command concern        | auth runs during handshake, before ordinary commands                 |

(`db.js`:223-227; `index.js`:37-42; `pool.js`:54-121)

---

# **6. Production Checklist**

## **6.1 Adoption checklist**

| Check                                                                  | Why it matters                                 | Status guidance                      |
| ---------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------ |
| Use `MongoClient.connect()` in apps                                    | keeps auth on the supported bootstrap path     | ✅ Recommended                        |
| Provide both username and password in the URI                          | pool auth is enabled only when both are truthy | ✅ Required for normal bootstrap auth |
| Set `authSource` explicitly when not using `admin`                     | avoids truthiness fallback surprises           | ✅ Recommended                        |
| Reuse one connected client                                             | avoids repeated socket + auth bootstrap cost   | ✅ Recommended                        |
| Let `Connection.handshake()` create a fresh auth worker per connection | keeps nonce lifetime aligned with one socket   | ✅ Recommended                        |
| Do not import `ScramSHA256` from package root                          | it is not exported there                       | ✅ Respect internal boundary          |
| Do not rely on `Db.authenticate()`                                     | it is a throwing compatibility stub            | ✅ Avoid                              |

Evidence:

* `MongoClient.connect()` gates pool auth with `(username && password) ? { username, password } : null` and defaults `authSource` to `'admin'`. (`mongo_client.js`:47-68)
* `Connection.handshake()` creates `new ScramSHA256()` and calls `execute(...)` only when `this.options.auth` exists. (`pool.js`:89-119)
* `Db.authenticate()` throws. (`db.js`:223-227)

## **6.2 Operational checklist**

| Operation                      | Owner                                             |
| ------------------------------ | ------------------------------------------------- |
| parse URI credentials          | `MongoClient.connect()`                           |
| create and warm pool           | `ConnectionPool.connect()`                        |
| open socket / send `hello`     | `Connection.connect()` / `Connection.handshake()` |
| authenticate socket            | `ScramSHA256.execute(...)`                        |
| run later commands             | `MongoClient.executeCommand(...)`                 |
| inject sessions / transactions | `MongoClient.executeCommand(...)`                 |
| destroy failed connections     | `Connection.destroy()`                            |
| close entire pool              | `ConnectionPool.close()`                          |

(`mongo_client.js`:36-89, 128-160; `pool.js`:54-121, 619-698)

---

# **7. Final “Do / Don’t” Table**

| Do                                                                 | Don’t                                         |
| ------------------------------------------------------------------ | --------------------------------------------- |
| document this file as internal connection/bootstrap infrastructure | document it as a package-root public API      |
| say it performs SCRAM-SHA-256 over `connection.command(...)`       | say it opens sockets or manages transport     |
| say it defaults `$db` to `admin` when `db` is falsy                | imply empty-string `db` is preserved          |
| say signature verification is conditional in this implementation   | say it always verifies the final server reply |
| say app code should use `MongoClient.connect()`                    | tell users to call `Db.authenticate()`        |
| distinguish JWT `authenticate` from MongoDB SCRAM auth             | merge both into one “authentication API”      |

(`auth.js`:22-39, 90-116; `mongo_client.js`:36-89; `db.js`:223-227; `index.js`:37-42)

---

# **8. Exit Criteria for This Module’s Documentation**

The documentation for `auth.js` is complete and accurate when all of the following are true:

| Exit criterion                                                                                                               | Covered? |
| ---------------------------------------------------------------------------------------------------------------------------- | -------- |
| module purpose and stack position are clear                                                                                  | ✅        |
| when to use vs not use it is explicit                                                                                        | ✅        |
| lifecycle and handshake flow are documented                                                                                  | ✅        |
| public export and internal helpers are distinguished                                                                         | ✅        |
| configuration/defaults are explained                                                                                         | ✅        |
| recipes exist for real usage and testing                                                                                     | ✅        |
| performance and troubleshooting are covered                                                                                  | ✅        |
| security caveats are accurately narrowed to what the code proves                                                             | ✅        |
| compatibility/runtime assumptions are explicit                                                                               | ✅        |
| FAQ and appendix exist                                                                                                       | ✅        |
| integration boundaries with `MongoClient`, `Db`, `Collection`, `Admin`, `ClientSession`, `Model`, and `Mongo` are documented | ✅        |

All of those conclusions are supported by the source modules reviewed in these chapters: `auth.js`, `pool.js`, `mongo_client.js`, `db.js`, `collection.js`, `admin.js`, `session.js`, `mongo.js`, `model.js`, and `index.js`. (`auth.js`:12-164; `pool.js`:54-121, 619-698; `mongo_client.js`:36-89, 128-170; `db.js`:118-124, 223-227; `collection.js`:22-35; `admin.js`:10-25; `session.js`:16-109; `mongo.js`:15-74; `model.js`:82-116; `index.js`:17-71)

---

# **9. Final Summary**

The safest final description of RawMongo’s auth module is:

`src/rawmongo/core/auth.js` provides a **single, focused SCRAM-SHA-256 authenticator** for the raw connection layer. It is **Node-only**, **internal-facing**, and **stateless except for its nonce**. It is integrated into the driver through `Connection.handshake()`, reached by applications through `MongoClient.connect()`, and then left behind once an authenticated pooled connection is ready for ordinary commands. Sessions, transactions, CRUD, admin commands, and ORM access all happen later on top of that authenticated connection, not inside the auth module itself. (`auth.js`:12-164; `pool.js`:89-121; `mongo_client.js`:36-89, 128-160; `session.js`:39-109)

Reply: “Begin Chapter 14” to continue.
