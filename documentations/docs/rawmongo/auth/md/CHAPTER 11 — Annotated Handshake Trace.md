# **RawMongo — Auth (`src/rawmongo/core/auth.js`) Documentation**

## **CHAPTER 11 — Annotated Handshake Trace**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Why This Chapter Exists**

Earlier chapters explained what `ScramSHA256` does, where it sits in the RawMongo stack, and how to configure it. This chapter shows the same module from a different angle: an exact, value-by-value walkthrough of one authentication exchange.

That matters because `auth.js` is a protocol worker, not a broad service object. The clearest way to understand it is to watch inputs turn into SCRAM messages, then see how that authenticated connection is reused by the driver afterward.

The real call path in RawMongo is:

```text
MongoClient.connect()
  -> ConnectionPool.connect()
    -> Connection.connect()
      -> Connection.handshake()
        -> hello
        -> ScramSHA256.execute()
```

That order is hard-coded in `mongo_client.js` and `pool.js`: `MongoClient.connect()` parses URI credentials and passes them into the pool, while `Connection.handshake()` sends `hello` first and only then creates `new ScramSHA256()` if auth is configured (`mongo_client.js:36-89`; `pool.js:89-121`).

---

# **2. The Trace Setup**

To make the flow reproducible, this chapter uses a **deterministic example** instead of a random runtime nonce.

## **2.1 Fixed trace inputs**

| Input        | Value used here             | Why                                                                   |
| ------------ | --------------------------- | --------------------------------------------------------------------- |
| `username`   | `alice`                     | Simple trace identity                                                 |
| `password`   | `secret`                    | Simple trace password                                                 |
| `db`         | `admin`                     | Matches the module fallback path                                      |
| `nonce`      | `fixed-client-nonce`        | Replaces the constructor’s random value so the trace is deterministic |
| server salt  | `demo-salt`                 | Encoded to Base64 for the server-first SCRAM message                  |
| iterations   | `15000`                     | Example SCRAM iteration count                                         |
| server nonce | `fixed-client-nonce-server` | Starts with the client nonce, so the module accepts it                |

In the real code, the nonce is generated with:

```js
this.nonce = crypto.randomBytes(24).toString('base64');
```

(`auth.js:13-15`)

For the trace below, imagine a test fixture that does this immediately after construction:

```js
const auth = new ScramSHA256();
auth.nonce = 'fixed-client-nonce';
```

That does not change the module’s logic. It only makes the outputs stable enough to inspect.

---

# **3. What Happens Before `auth.js` Runs**

`ScramSHA256` does not parse connection strings or open sockets.

That work happens one layer up.

## **3.1 URI parsing and auth enablement**

`MongoClient.connect()`:

* parses the URL
* extracts `username` and `password`
* reads `authSource`
* creates a `ConnectionPool`
* only enables pool auth when **both** `username` and `password` are truthy (`mongo_client.js:40-68`)

The critical code path is:

```js
const username = decodeURIComponent(parsed.username);
const password = decodeURIComponent(parsed.password);
const authSource = parsed.searchParams.get('authSource') || 'admin';

this.s.pool = new ConnectionPool({
  host,
  port,
  minSize: minPoolSize,
  maxSize: maxPoolSize,
  tls: this.options.tls || parsed.protocol === 'mongodb+srv:',
  auth: (username && password) ? { username, password } : null,
  authSource: authSource
});
```

(`mongo_client.js:40-68`)

## **3.2 Socket bootstrap and `hello`**

When a physical connection opens, `Connection.connect()` immediately runs `handshake()`. That handshake sends `hello`, checks `response.ok`, optionally updates `_maxMessageSizeBytes`, and only then authenticates if `this.options.auth` exists (`pool.js:47-83`, `pool.js:89-121`).

The relevant part is:

```js
const response = await this.command(helloCmd);
if (!response.ok) throw new Error('Handshake failed');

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

(`pool.js:100-121`)

So the auth trace below begins **after**:

1. a TCP or TLS socket exists
2. `hello` has succeeded
3. `Connection.handshake()` has decided credentials are present

---

# **4. Step 1 Trace — Client First Message**

Inside `execute(connection, credentials)`, the first thing RawMongo does is destructure the credential input (`auth.js:22-23`):

```js
const { username, password, db } = credentials;
```

## **4.1 Exact strings created by the code**

The file builds these two strings:

```js
const clientFirstMessageBare = `n=${username},r=${this.nonce}`;
const clientFirstMessage = `n,,${clientFirstMessageBare}`;
```

(`auth.js:30-31`)

With the fixed trace values, that becomes:

```txt
clientFirstMessageBare = n=alice,r=fixed-client-nonce
clientFirstMessage     = n,,n=alice,r=fixed-client-nonce
```

## **4.2 Base64 payload actually sent**

The module then encodes `clientFirstMessage` with:

```js
payload: new Buffer.from(clientFirstMessage).toString('base64')
```

(`auth.js:33-39`)

For the fixed trace values, that payload becomes:

```txt
biwsbj1hbGljZSxyPWZpeGVkLWNsaWVudC1ub25jZQ==
```

## **4.3 Exact command shape**

So the first command sent through `connection.command(...)` is:

```js
{
  saslStart: 1,
  mechanism: 'SCRAM-SHA-256',
  payload: 'biwsbj1hbGljZSxyPWZpeGVkLWNsaWVudC1ub25jZQ==',
  autoAuthorize: 1,
  $db: 'admin'
}
```

That shape comes directly from `auth.js` (`auth.js:33-39`).

## **4.4 First failure gate**

After sending the command, the method immediately checks:

```js
if (res1.ok === 0) throw new Error(`Auth Step 1 Failed: ${res1.errmsg}`);
if (res1.done) return;
```

(`auth.js:41-44`)

So Step 1 has exactly three outcomes:

| Outcome                                  | Code path                       |
| ---------------------------------------- | ------------------------------- |
| server rejected the start                | throw `Auth Step 1 Failed: ...` |
| server says conversation is already done | resolve early                   |
| normal SCRAM flow continues              | parse server-first message      |

---

# **5. Step 2 Trace — Server First Message**

The module expects the server to reply with a Base64-encoded SCRAM challenge payload that decodes into something shaped like:

```txt
r=<combined nonce>,s=<base64 salt>,i=<iterations>
```

That expectation is explicit in the code comments and parse logic (`auth.js:46-55`).

## **5.1 Fixed server-first message for the trace**

Using the fixed example values:

* server nonce: `fixed-client-nonce-server`
* salt bytes: `demo-salt`
* salt Base64: `ZGVtby1zYWx0`
* iterations: `15000`

the decoded server-first message is:

```txt
r=fixed-client-nonce-server,s=ZGVtby1zYWx0,i=15000
```

## **5.2 What `_parsePayload(...)` returns**

The parser is:

```js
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

(`auth.js:154-163`)

So that message becomes the plain object:

```js
{
  r: 'fixed-client-nonce-server',
  s: 'ZGVtby1zYWx0',
  i: '15000'
}
```

## **5.3 Values extracted by the module**

The file then does:

```js
const serverNonce = parsed.r;
const salt = Buffer.from(parsed.s, 'base64');
const iterations = parseInt(parsed.i, 10);
```

(`auth.js:53-55`)

For the trace, that gives:

| Variable      | Value                         |
| ------------- | ----------------------------- |
| `serverNonce` | `fixed-client-nonce-server`   |
| `salt`        | Buffer containing `demo-salt` |
| `iterations`  | `15000`                       |

## **5.4 Nonce continuity check**

Before computing anything sensitive, the module enforces:

```js
if (!serverNonce.startsWith(this.nonce)) {
  throw new Error('Server nonce does not match client nonce (MITM attack?)');
}
```

(`auth.js:57-59`)

With this trace:

```txt
serverNonce = fixed-client-nonce-server
clientNonce = fixed-client-nonce
```

the check passes, because the server nonce starts with the original client nonce.

---

# **6. Step 3 Trace — Proof Derivation**

This is the core of the module.

## **6.1 The exact derivation sequence**

`auth.js` performs these steps (`auth.js:64-77`, `auth.js:124-151`):

```js
const saltedPassword = await this._hi(password, salt, iterations);

const clientKey = this._hmac(saltedPassword, "Client Key");
const storedKey = this._h(clientKey);
const serverKey = this._hmac(saltedPassword, "Server Key");

const clientFinalMessageBare = `c=biws,r=${serverNonce}`;
const authMessage = `${clientFirstMessageBare},${serverFirstMessage},${clientFinalMessageBare}`;

const clientSignature = this._hmac(storedKey, authMessage);
const clientProof = this._xor(clientKey, clientSignature);
const serverSignature = this._hmac(serverKey, authMessage);

const clientFinalMessage = `${clientFinalMessageBare},p=${clientProof.toString('base64')}`;
```

## **6.2 What each value means in the trace**

| Name                                 | Meaning                                             | Trace value                                                                                                          |
| ------------------------------------ | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `clientFinalMessageBare`             | channel binding + accepted server nonce             | `c=biws,r=fixed-client-nonce-server`                                                                                 |
| `authMessage`                        | concatenation of the three SCRAM message components | `n=alice,r=fixed-client-nonce,r=fixed-client-nonce-server,s=ZGVtby1zYWx0,i=15000,c=biws,r=fixed-client-nonce-server` |
| `clientProof.toString('base64')`     | Base64 proof sent to the server                     | `LnD4O/s/UV2qGZjOhZQ0VLOMBYt81/DDO4iOwgQoEfY=`                                                                       |
| `serverSignature.toString('base64')` | expected server signature                           | `bS9I+eQLUezdWcIG01H11pgk2KHED//30wyYOceHS8c=`                                                                       |

Those last two values are deterministic outputs of the exact `auth.js` algorithm using the fixed trace inputs above.

## **6.3 Exact final client message**

For the fixed trace inputs, the client-final message becomes:

```txt
c=biws,r=fixed-client-nonce-server,p=LnD4O/s/UV2qGZjOhZQ0VLOMBYt81/DDO4iOwgQoEfY=
```

And the Base64-encoded payload actually sent in the second SCRAM command is:

```txt
Yz1iaXdzLHI9Zml4ZWQtY2xpZW50LW5vbmNlLXNlcnZlcixwPUxuRDRPL3MvVVYycUdaak9oWlEwVkxPTUJZdDgxL0RETzRpT3dnUW9FZlk9
```

---

# **7. Step 4 Trace — `saslContinue` and Final Verification**

Once the proof is ready, RawMongo sends the second SCRAM command:

```js
{
  saslContinue: 1,
  conversationId: res1.conversationId,
  payload: Buffer.from(clientFinalMessage).toString('base64'),
  $db: db || 'admin'
}
```

(`auth.js:79-84`)

## **7.1 Exact second command in the fixed trace**

```js
{
  saslContinue: 1,
  conversationId: <from res1>,
  payload: 'Yz1iaXdzLHI9Zml4ZWQtY2xpZW50LW5vbmNlLXNlcnZlcixwPUxuRDRPL3MvVVYycUdaak9oWlEwVkxPTUJZdDgxL0RETzRpT3dnUW9FZlk9',
  $db: 'admin'
}
```

## **7.2 Second failure gate**

Immediately afterward:

```js
if (res2.ok === 0) throw new Error(`Auth Step 2 Failed: ${res2.errmsg}`);
```

(`auth.js:86-88`)

So once again, the reply either fails fast or continues into the final verification stage.

## **7.3 Final payload parsing**

The code initializes:

```js
let finalPayload = "";
if (res2.payload) {
  finalPayload = Buffer.from(res2.payload, 'base64').toString('utf8');
}
```

(`auth.js:94-98`)

If the server returned the expected final SCRAM signature in `res2.payload`, the decoded string would look like:

```txt
v=bS9I+eQLUezdWcIG01H11pgk2KHED//30wyYOceHS8c=
```

That is the expected `v=` value for this fixed trace.

## **7.4 Optional third round-trip**

If `res2.done` is false, RawMongo sends one more acknowledgement command:

```js
{
  saslContinue: 1,
  conversationId: res2.conversationId,
  payload: Buffer.alloc(0),
  $db: db || 'admin'
}
```

(`auth.js:100-107`)

And then checks:

```js
if (res3.ok === 0) throw new Error(`Auth Finalize Failed: ${res3.errmsg}`);
if (!res3.done) throw new Error('Auth Handshake failed to complete.');
```

(`auth.js:108-109`)

## **7.5 Conditional server-signature comparison**

The last check is:

```js
const parsedFinal = this._parsePayload(finalPayload);
if (parsedFinal.v && parsedFinal.v !== serverSignature.toString('base64')) {
  throw new Error('Server signature verification failed');
}
```

(`auth.js:114-116`)

The important runtime truth is:

* `serverSignature` is always computed
* comparison only happens if `parsedFinal.v` exists
* `parsedFinal` is built from `finalPayload`
* `finalPayload` is filled only from `res2.payload` in this implementation

So the fixed trace succeeds if either:

1. `parsedFinal.v` matches the computed server signature, or
2. there is no `v=` field present and the conversation otherwise completes successfully

---

# **8. Full Trace in One Compact View**

Here is the same deterministic example as a compact end-to-end sequence.

## **8.1 Input side**

```txt
username = alice
password = secret
db       = admin
nonce    = fixed-client-nonce
```

## **8.2 Step 1 output**

```txt
clientFirstMessageBare = n=alice,r=fixed-client-nonce
clientFirstMessage     = n,,n=alice,r=fixed-client-nonce
payload(base64)        = biwsbj1hbGljZSxyPWZpeGVkLWNsaWVudC1ub25jZQ==
```

## **8.3 Server-first input**

```txt
serverFirstMessage = r=fixed-client-nonce-server,s=ZGVtby1zYWx0,i=15000
```

## **8.4 Step 3 output**

```txt
clientFinalMessageBare = c=biws,r=fixed-client-nonce-server
authMessage            = n=alice,r=fixed-client-nonce,r=fixed-client-nonce-server,s=ZGVtby1zYWx0,i=15000,c=biws,r=fixed-client-nonce-server
clientProof(base64)    = LnD4O/s/UV2qGZjOhZQ0VLOMBYt81/DDO4iOwgQoEfY=
serverSignature(base64)= bS9I+eQLUezdWcIG01H11pgk2KHED//30wyYOceHS8c=
```

## **8.5 Step 4 output**

```txt
clientFinalMessage     = c=biws,r=fixed-client-nonce-server,p=LnD4O/s/UV2qGZjOhZQ0VLOMBYt81/DDO4iOwgQoEfY=
payload(base64)        = Yz1iaXdzLHI9Zml4ZWQtY2xpZW50LW5vbmNlLXNlcnZlcixwPUxuRDRPL3MvVVYycUdaak9oWlEwVkxPTUJZdDgxL0RETzRpT3dnUW9FZlk9
serverFinal(v=...)     = v=bS9I+eQLUezdWcIG01H11pgk2KHED//30wyYOceHS8c=
```

This compact sequence is exactly what `auth.js` is designed to produce, just with a fixed nonce and fixed challenge values so the intermediate results are visible.

---

# **9. What Survives After Auth**

This is an important architectural boundary.

`ScramSHA256.execute(...)` does **not** return:

* a session
* a wrapped connection
* a token
* a reusable auth state object

It resolves `Promise<void>` and leaves the already-open `Connection` instance authenticated and ready (`auth.js:22-117`; `pool.js:89-121`).

In RawMongo’s normal path:

1. `Connection.handshake()` finishes
2. the connection becomes `isReady = true`
3. the pool can reuse that socket for later commands (`pool.js:54-83`, `pool.js:121-158`)

So the real “surviving object” is not the auth worker. It is the authenticated connection.

---

# **10. What Later Commands Look Like**

Once the connection has passed `hello` and SCRAM auth, the driver no longer routes ordinary operations through `auth.js`.

Instead, `MongoClient.executeCommand(...)`:

* acquires a pooled connection
* injects `$db`
* optionally injects session fields
* sends the final command through `conn.command(...)`
* releases the connection afterward (`mongo_client.js:128-161`)

## **10.1 Command shape after auth**

The normal post-auth path is:

```js
const finalCommand = { ...command, $db: dbName };
```

(`mongo_client.js:134-135`)

If a session is active, it additionally injects:

```js
finalCommand.lsid = { id: session.id };
finalCommand.txnNumber = new BSON.Long(session.txnNumber);
finalCommand.autocommit = false;
finalCommand.startTransaction = true; // first statement only
```

when the transaction state calls for it (`mongo_client.js:137-155`; `session.js:16-50`).

That means auth and transactional command execution are separated cleanly:

| Phase                                 | Owner                                              |
| ------------------------------------- | -------------------------------------------------- |
| connection bootstrap + SCRAM          | `Connection.handshake()` + `ScramSHA256.execute()` |
| ordinary db/collection/admin commands | `MongoClient.executeCommand()`                     |
| session state                         | `ClientSession`                                    |

---

# **11. One Final Boundary to Remember**

Although RawMongo’s package root exports an `authenticate` symbol, that export comes from JWT middleware, not from `core/auth.js` (`index.js:37-42`).

Likewise, `Db.authenticate()` is not a second valid way to run this trace. It is a compatibility stub that throws:

```txt
authenticate() is not supported. Provide auth credentials in connection string.
```

(`db.js:223-227`)

So the trace in this chapter is the real MongoDB login path:

```text
URI credentials -> MongoClient.connect() -> Connection.handshake() -> ScramSHA256.execute()
```

not package-root JWT middleware and not `Db.authenticate()`.

---

# **12. Summary**

The most useful way to think about `auth.js` is as a deterministic string-and-buffer transformer attached to a command transport:

1. it turns `{ username, password, db }` plus a nonce into `saslStart`
2. it parses the server-first SCRAM challenge
3. it derives proof material with PBKDF2 + HMAC + SHA-256
4. it sends `saslContinue`
5. it optionally acknowledges one final server message
6. it conditionally checks the returned `v=` signature
7. it returns nothing except success or failure

Everything around it is supplied by adjacent driver layers:

* URI parsing and credential gating come from `MongoClient.connect()` (`mongo_client.js:40-68`)
* `hello` and socket ownership come from `Connection.handshake()` and `Connection.connect()` (`pool.js:47-121`)
* later `$db`, `lsid`, and transaction fields come from `MongoClient.executeCommand()` (`mongo_client.js:128-161`)

That is the full annotated handshake path the source code proves.

Reply: “Begin Chapter 12” to continue.
