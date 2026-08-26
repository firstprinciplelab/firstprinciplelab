---
title:  Main Features
description: Enterprise-level reference for RawMongo's MongoDB connection authentication layer, including SCRAM-SHA-256, authSource, TLS, pool authentication, provider configuration, production checklists, and troubleshooting.
slug: rawmongo/auth/features
section: RawMongo
category: RawMongo
version: 1.x
---


Canonical docs route:

```txt picker
 http://localhost:3000/docs/1.x/rawmongo/auth/features
```


RawMongo Auth is the low-level MongoDB connection authentication subsystem used by RawMongo.

It is responsible for proving RawMongo's identity to MongoDB during connection setup. Once authentication succeeds, the authenticated connection becomes part of RawMongo's pool and can be used by native-driver-style code, mongosh-style access, RawNode query builders, models, migrations, admin commands, transactions, change streams, and GridFS.

This page documents the production features of RawMongo Auth.

---

### 1. Clear scope

RawMongo Auth is **database connection authentication**.

It answers:

```txt picker
 Can this RawMongo connection authenticate to MongoDB?
```

It does **not** answer:

```txt picker
 Is this HTTP user logged in?
Can this user access this route?
Does this user have an application role?
Should this JWT be accepted?
Should this session be persisted?
```

Those are handled by RawNode application authentication modules such as sessions, JWT, guards, middleware, gates, and policies.

RawMongo Auth authenticates this:

```js
const client = new MongoClient(process.env.MONGO_URI);
await client.connect();
```

Not this:

```js
await auth.attempt({ email, password });
```

---

### 2. SCRAM-SHA-256 support

RawMongo Auth currently implements **SCRAM-SHA-256** through the internal `ScramSHA256` class.

SCRAM-SHA-256 is used during the MongoDB SASL authentication flow. RawMongo sends SASL commands over the same RawMongo command path used by the connection layer.

High-level flow:

```txt picker
 Client nonce generated
Client first message built
saslStart sent
Server challenge parsed
Salt + iteration count extracted
Salted password derived
Client proof computed
saslContinue sent
Server final signature verified when present
Connection authenticated
```

The mechanism uses:

```txt picker
 random nonce generation
PBKDF2-HMAC-SHA-256
HMAC-SHA-256
SHA-256
client proof generation
server signature verification
```

#### Why this matters

The password itself is not sent directly to MongoDB as a plain command field. RawMongo computes a proof based on SCRAM challenge data and sends the proof through the SASL exchange.

---

### 3. Pure Node.js implementation

RawMongo Auth uses primitive Node.js modules:

```js
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
```

No external authentication package is required.

That keeps the authentication layer aligned with RawNode's design principles:

```txt picker
 zero dependency
ESM-first
primitive Node.js
explicit async flow
minimal abstraction overhead
```

---

### 4. URI-based credentials

RawMongo reads credentials from the MongoDB connection string.

```txt picker
 mongodb://username:password@host:port/database?authSource=admin
```

Example:

```bash
MONGO_URI=mongodb://app_user:strong_password@127.0.0.1:27017/app?authSource=admin
```

Standalone usage:

```js
import { MongoClient } from '@rawnode/rawmongo';

const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 2,
  maxPoolSize: 20,
});

await client.connect();
```

Facade usage:

```js
import { Mongo } from '@rawnode/rawmongo';

await Mongo.connect(process.env.MONGO_URI, {
  dbName: 'app',
  minPoolSize: 2,
  maxPoolSize: 20,
});
```

#### Username and password extraction

When `MongoClient.connect()` runs, it parses the URL and extracts:

```txt picker
 hostname
port
username
password
authSource
minPoolSize
maxPoolSize
```

If both username and password exist, RawMongo passes them to the pool as authentication credentials.

---

### 5. `authSource` support

`authSource` tells MongoDB where the user credential record exists.

This is common in production because the application may use the `app` database while authenticating the user from `admin`.

```txt picker
 mongodb://app_user:strong_password@db.internal:27017/app?authSource=admin
```

If the user was created in the application database, use that database as the source:

```txt picker
 mongodb://app_user:strong_password@db.internal:27017/app?authSource=app
```

If `authSource` is omitted, RawMongo defaults to:

```txt picker
 admin
```

#### Practical rule

Use this rule during deployment:

```txt picker
 The database path selects the default app database.
authSource selects the database that stores the user's credentials.
```

Example:

```txt picker
 mongodb://app_user:secret@db.internal:27017/app?authSource=admin
                         └──── app db ─────┘ └ auth db ┘
```

---

### 6. Connection pool authentication

RawMongo authentication is pool-aware.

Every connection created by `ConnectionPool` receives authentication options:

```txt picker
 auth: { username, password }
authSource: 'admin'
```

Then each connection performs:

```txt picker
 connect socket
run hello
authenticate if credentials exist
mark ready
```

This ensures RawMongo does not hand unauthenticated connections to database operations.

#### Why per-connection authentication matters

MongoDB authentication is tied to a connection. If the pool creates additional sockets under load, those sockets must authenticate too.

RawMongo's pool design supports this because authentication runs inside connection creation, not as a one-time global flag.

---

### 7. Handshake before authentication

RawMongo sends `hello` before authentication.

The handshake identifies the RawMongo driver and reads important server information. It also allows RawMongo to apply server-provided message limits, such as `maxMessageSizeBytes`, before normal command traffic begins.

Connection setup flow:

```txt picker
 TCP/TLS socket opens
hello command sent to admin database
hello response validated
message size limit updated when server provides it
SCRAM-SHA-256 authentication runs when credentials exist
connection becomes ready
```

This order keeps RawMongo aligned with a clean driver lifecycle: discover server capabilities first, authenticate second, operate third.

---

### 8. TLS-ready transport

RawMongo's connection layer supports TCP and TLS sockets.

Standalone example:

```js
const client = new MongoClient(process.env.MONGO_URI, {
  tls: true,
  minPoolSize: 2,
  maxPoolSize: 20,
});

await client.connect();
```

Facade example:

```js
await Mongo.connect(process.env.MONGO_URI, {
  dbName: 'app',
  tls: true,
});
```

Framework config example:

```js
export default {
  default: 'mongodb',

  connections: {
    mongodb: {
      url: process.env.MONGO_URI,
      database: process.env.MONGO_DB || 'app',
      tls: process.env.MONGO_TLS === 'true',
    },
  },
};
```

#### Production guidance

Use TLS when:

```txt picker
 MongoDB is not on localhost
MongoDB is managed by a cloud provider
traffic crosses hosts, containers, regions, or networks
credentials are transmitted over any network you do not fully control
compliance requires encrypted transport
```

---

### 9. RawNode Service Provider integration

In a RawNode framework app, `RawMongoServiceProvider` normalizes configuration and environment variables into a final MongoDB URL and client configuration.

Typical environment variables:

```bash
MONGO_URI=mongodb://app_user:strong_password@db.internal:27017/app?authSource=admin
MONGO_DB=app
MONGO_USER=app_user
MONGO_PASSWORD=strong_password
MONGO_AUTH_SOURCE=admin
MONGO_TLS=true
MONGO_MIN_POOL_SIZE=2
MONGO_MAX_POOL_SIZE=20
MONGO_EAGER_CONNECT=true
MONGO_READY_TIMEOUT_MS=15000
MONGO_SHUTDOWN_TIMEOUT_MS=5000
MONGO_FAIL_FAST=true
```

Typical config:

```js
// config/database.js
export default {
  default: 'mongodb',

  connections: {
    mongodb: {
      url: process.env.MONGO_URI,
      database: process.env.MONGO_DB || 'app',
      user: process.env.MONGO_USER,
      password: process.env.MONGO_PASSWORD,
      authSource: process.env.MONGO_AUTH_SOURCE || 'admin',
      minPoolSize: Number(process.env.MONGO_MIN_POOL_SIZE || 2),
      maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE || 20),
      tls: process.env.MONGO_TLS === 'true',
      eagerConnect: true,
      failFast: true,
    },
  },
};
```

#### Container access

After the provider registers, your app can resolve:

```js
const mongo = app.resolve('mongo');
const client = app.resolve('mongoClient');
const db = app.resolve('db');
```

Ensure the connection is ready:

```js
await mongo.ready();
await db.command({ ping: 1 });
```

---

### 10. Eager and lazy connection modes

RawNode provider configuration can connect eagerly during boot or lazily when the Mongo manager is first used.

#### Eager connection

Use this when the application cannot run without MongoDB.

```bash
MONGO_EAGER_CONNECT=true
MONGO_FAIL_FAST=true
```

This is recommended for most production APIs where MongoDB is a required dependency.

#### Lazy connection

Use this when MongoDB is optional for some app paths or when startup should not immediately open database sockets.

```bash
MONGO_EAGER_CONNECT=false
```

Then explicitly connect when needed:

```js
await app.resolve('mongo').ready();
```

---

### 11. Fail-fast production behavior

When MongoDB is required, production should fail loudly instead of silently serving broken routes.

Recommended production stance:

```bash
MONGO_FAIL_FAST=true
MONGO_READY_TIMEOUT_MS=15000
```

Then at boot:

```js
const mongo = app.resolve('mongo');
await mongo.ready();
```

If authentication fails, the failure happens early and clearly.

---

### 12. Redacted connection settings

Production logs must not expose credentials.

RawNode's RawMongo provider keeps a redacted URL in the normalized settings object for safe diagnostics.

Good logging shape:

```txt picker
 [RawMongo] connect (mongodb://app_user:***@db.internal:27017/app?authSource=admin)
```

Bad logging shape:

```txt picker
 mongodb://app_user:actual_password@db.internal:27017/app?authSource=admin
```

Do not log full database URLs in production.

---

### 13. Authenticated health checks

A health check should prove that:

```txt picker
 client can connect
credentials are accepted
pool can acquire a connection
server accepts commands
```

Recommended health check:

```js
import { Mongo } from '#rawmongo';

export async function rawmongoHealth() {
  const started = Date.now();

  try {
    await Mongo.ping({ comment: 'healthcheck:rawmongo-auth' });

    return {
      ok: true,
      service: 'rawmongo',
      auth: 'ok',
      latencyMs: Date.now() - started,
    };
  } catch (error) {
    return {
      ok: false,
      service: 'rawmongo',
      auth: 'failed',
      message: error.message,
      latencyMs: Date.now() - started,
    };
  }
}
```

Framework route example:

```js
router.get('/health/database', async (req, res) => {
  const health = await rawmongoHealth();
  return res.status(health.ok ? 200 : 503).json(health);
});
```

---

### 14. Least-privilege database users

RawMongo Auth verifies identity. MongoDB authorization decides what that identity may do.

Use least-privilege users for production apps.

Example application role goals:

```txt picker
 read/write only the application database
no cluster admin permissions
no user management permissions
no broad admin commands unless specifically needed
separate migration/admin user from runtime app user
```

Example connection split:

```bash
# Runtime app user
MONGO_URI=mongodb://app_runtime:runtime_password@db.internal:27017/app?authSource=admin

# Migration user, used only by deploy/migrate tasks
MONGO_MIGRATION_URI=mongodb://app_migrator:migration_password@db.internal:27017/app?authSource=admin
```

Runtime code:

```js
await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });
```

Migration script:

```js
const migratorClient = new MongoClient(process.env.MONGO_MIGRATION_URI);
await migratorClient.connect();
```

---

### 15. Password handling

#### Use environment variables or a secret manager

```bash
MONGO_USER=app_user
MONGO_PASSWORD=strong_password
MONGO_AUTH_SOURCE=admin
```

Never commit credentials into source control.

#### Percent-encode special characters

Connection strings require URL encoding.

```js
const username = encodeURIComponent(process.env.MONGO_USER);
const password = encodeURIComponent(process.env.MONGO_PASSWORD);

const uri = `mongodb://${username}:${password}@db.internal:27017/app?authSource=admin`;
```

This matters for characters like:

```txt picker
 @ : / ? # [ ] & = % + space
```

#### Rotate credentials safely

A practical rotation plan:

```txt picker
 1. Create new MongoDB user or update password.
2. Deploy new secret to application environment.
3. Restart RawNode workers so new pools authenticate with new credentials.
4. Verify health checks.
5. Remove old credential after all workers have moved.
```

---

### 16. Authentication with the mongosh-like facade

Once RawMongo is authenticated, the shell-like API works the same way as unauthenticated local development.

```js
import { Mongo } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });

const db = Mongo.db('app');

await db.users.insertOne({
  email: 'alice@example.com',
  created_at: new Date(),
});

const user = await db.users.findOne({ email: 'alice@example.com' });
```

Authentication is not repeated in this code. It already happened when the client/pool created authenticated connections.

---

### 17. Authentication with native-driver-style usage

RawMongo keeps the familiar native-driver mental model.

```js
import { MongoClient } from '@rawnode/rawmongo';

const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 2,
  maxPoolSize: 20,
  tls: true,
});

await client.connect();

const db = client.db('app');
const users = db.collection('users');

await users.insertOne({ name: 'Alice' });

await client.close();
```

This is useful for migrations from the official MongoDB Node.js driver because the application shape remains familiar.

---

### 18. Authentication with transactions and sessions

Sessions and transactions run after a client has authenticated.

```js
await Mongo.transaction(async (session, { db }) => {
  await db.users.insertOne(
    { email: 'tx@example.com', created_at: new Date() },
    { session }
  );

  await db.audit_logs.insertOne(
    { type: 'user_created', at: new Date() },
    { session }
  );
}, {
  dbName: 'app',
  transactionOptions: {
    writeConcern: { w: 'majority' },
  },
});
```

Authentication proves the connection identity. Sessions and transactions then add MongoDB logical session metadata to commands.

---

### 19. Authentication errors

RawMongo Auth intentionally fails clearly.

Common errors:

| Error | Meaning | Common cause |
|---|---|---|
| `Auth Step 1 Failed` | MongoDB rejected the initial SCRAM start | wrong username, auth source, mechanism, or permissions |
| `Auth Step 2 Failed` | MongoDB rejected the client proof | wrong password or challenge mismatch |
| `Auth Finalize Failed` | Final SASL continuation failed | server rejected the final step |
| `Auth Handshake failed to complete` | SASL flow did not reach completion | server/protocol mismatch or connection issue |
| `Server nonce does not match client nonce` | Server challenge did not include the expected client nonce | corrupted response, protocol issue, or potential interception |
| `Server signature verification failed` | Server proof did not match expected signature | invalid handshake or server verification failure |
| `Handshake failed` | Initial `hello` failed | server unavailable, unsupported server response, network failure |
| `Connection pool wait queue timeout` | Pool could not provide a connection quickly enough | pool too small, slow operations, unavailable server |
| `Client must be connected before running operations` | Operation was attempted before `connect()` / `ready()` | missing boot, failed connect, lazy connection not awaited |

---

### 20. Troubleshooting checklist

#### Authentication fails immediately

Check:

```txt picker
 [ ] Username is correct.
[ ] Password is correct.
[ ] Password is URL-encoded.
[ ] authSource matches the user creation database.
[ ] MongoDB user has permissions on the target database.
[ ] TLS setting matches the server deployment.
[ ] Host and port are correct.
[ ] The app is using the environment you think it is using.
```

#### Works locally but not in production

Check:

```txt picker
 [ ] Production MONGO_URI exists.
[ ] Production secret injection is working.
[ ] Production password is not being interpreted by the shell.
[ ] TLS is enabled when the production server requires it.
[ ] Firewall/security group allows database traffic.
[ ] MongoDB user allows access from the production network.
[ ] authSource is not accidentally defaulting to admin when the user exists in app.
```

#### Pool timeouts under load

Check:

```txt picker
 [ ] maxPoolSize is high enough for concurrency.
[ ] Application is not holding cursors open too long.
[ ] Long queries have indexes.
[ ] User-facing queries use maxTimeMS.
[ ] Shutdown/restart is not leaking connections.
[ ] MongoDB itself has capacity.
```

#### Operations fail after startup

Check:

```txt picker
 [ ] Client is still connected.
[ ] Pool was not closed by teardown.
[ ] MongoDB did not restart or rotate credentials mid-process.
[ ] Network did not drop idle connections.
[ ] App health checks include authenticated command execution.
```

---

### 21. Production patterns

#### Pattern A — single app database

```bash
MONGO_URI=mongodb://app_user:secret@db.internal:27017/app?authSource=admin
MONGO_DB=app
```

```js
await Mongo.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB });
```

Best for most applications.

---

#### Pattern B — multiple databases, one authenticated user

```js
await Mongo.connect(process.env.MONGO_URI, { dbName: 'app' });

const appDb = Mongo.db('app');
const analyticsDb = Mongo.db('analytics');

await appDb.users.findOne({ email });
await analyticsDb.events.insertOne({ type: 'login', at: new Date() });
```

The MongoDB user must have permissions for each database used.

---

#### Pattern C — separate runtime and migration credentials

Runtime:

```bash
MONGO_URI=mongodb://app_runtime:secret@db.internal:27017/app?authSource=admin
```

Migration:

```bash
MONGO_MIGRATION_URI=mongodb://app_migrator:secret@db.internal:27017/app?authSource=admin
```

This prevents your web process from needing elevated schema/index-management privileges.

---

#### Pattern D — lazy connection for optional MongoDB usage

```bash
MONGO_EAGER_CONNECT=false
```

```js
export async function reportJob(app) {
  const mongo = app.resolve('mongo');
  await mongo.ready();

  const db = mongo.db();
  return db.collection('reports').find({ status: 'queued' }).toArray();
}
```

Best when MongoDB is only used by certain jobs or optional modules.

---

### 22. Secure deployment checklist

Use this checklist before shipping:

```txt picker
 Credentials
[ ] Stored in env/secrets, not source.
[ ] Passwords are URL-encoded in MongoDB URI.
[ ] Connection URL is redacted in logs.
[ ] Rotation plan exists.

MongoDB user
[ ] Uses least privilege.
[ ] Runtime user is separate from migration/admin user.
[ ] authSource is explicit.
[ ] Permissions are tested in staging.

Transport
[ ] TLS enabled for remote deployments.
[ ] Hostname and network rules are locked down.
[ ] No public unauthenticated MongoDB endpoints.

RawMongo runtime
[ ] minPoolSize/maxPoolSize are bounded.
[ ] eagerConnect/failFast configured for production needs.
[ ] readyTimeoutMs is reasonable.
[ ] shutdownTimeoutMs is configured.
[ ] health checks run an authenticated command.

Operations
[ ] Queries are indexed.
[ ] Long queries use maxTimeMS.
[ ] Metrics/logging track connection and auth failures.
[ ] Graceful shutdown calls Mongo.close() or provider teardown.
```

---

### 23. API surface

#### `MongoClient`

```js
const client = new MongoClient(uri, options);
await client.connect();
const db = client.db('app');
await client.close();
```

Auth-relevant behavior:

```txt picker
 parses username/password from URI
parses authSource from URI query
passes credentials to ConnectionPool
passes TLS and pool options
connects pool
wires Model and Mongo facade after connection
```

---

#### `Mongo.connect()`

```js
await Mongo.connect(process.env.MONGO_URI, {
  dbName: 'app',
  minPoolSize: 2,
  maxPoolSize: 20,
  tls: true,
});
```

Auth-relevant behavior:

```txt picker
 creates MongoClient
awaits client.connect()
wires static Mongo facade
sets default database name
```

---

#### `ConnectionPool`

Auth-relevant behavior:

```txt picker
 keeps auth options
creates Connection instances
passes auth/authSource into every connection
warms minPoolSize
creates additional connections up to maxPoolSize
closes connections during teardown
```

---

#### `Connection.handshake()`

Auth-relevant behavior:

```txt picker
 runs hello
updates message-size safety limits
runs ScramSHA256 when auth options exist
marks connection ready only after handshake succeeds
```

---

#### `ScramSHA256`

Internal mechanism class.

Auth-relevant behavior:

```txt picker
 generates nonce
sends saslStart
parses server challenge
checks server nonce prefix
uses async PBKDF2-HMAC-SHA-256
computes client proof
sends saslContinue
validates server signature when provided
throws clear errors on failure
```

---

### 24. Compatibility notes

RawMongo Auth currently focuses on the SCRAM-SHA-256 mechanism used by the RawMongo connection layer.

Feature boundaries:

| Area | Current position |
|---|---|
| SCRAM-SHA-256 | Implemented. |
| Username/password URI auth | Supported. |
| `authSource` | Supported. |
| TLS sockets | Supported through client/pool options. |
| Per-connection pool authentication | Supported. |
| SCRAM-SHA-1 | Not part of the current core auth implementation. |
| X.509 client certificate auth | Not part of the current core auth implementation. |
| Kerberos/GSSAPI | Not part of the current core auth implementation. |
| LDAP / PLAIN / OIDC | Not part of the current core auth implementation. |
| Application user auth | Separate RawNode Auth/JWT/session concern. |

When adding new mechanisms, keep the same interface shape:

```txt picker
 mechanism.execute(connection, credentials)
```

That lets the pool continue treating authentication as a connection-handshake concern.

---

### 25. Recommended docs wording for teams

Use this short explanation in internal project docs:

```txt picker
 RawMongo Auth authenticates RawMongo connections to MongoDB.
It uses SCRAM-SHA-256 over RawMongo's native wire protocol and runs during connection setup.
It is separate from application login, JWT, sessions, guards, and user authorization.
Credentials are configured through MongoDB URLs, environment variables, or RawNode's database config.
```

---

### 26. Minimal production example

```js
import { Mongo } from '#rawmongo';

export async function bootDatabase() {
  await Mongo.connect(process.env.MONGO_URI, {
    dbName: process.env.MONGO_DB || 'app',
    minPoolSize: Number(process.env.MONGO_MIN_POOL_SIZE || 2),
    maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE || 20),
    tls: process.env.MONGO_TLS === 'true',
  });

  await Mongo.ping({ comment: 'boot:rawmongo-auth' });
}

export async function closeDatabase() {
  await Mongo.close();
}
```

Graceful shutdown:

```js
process.once('SIGTERM', async () => {
  await closeDatabase();
  process.exit(0);
});

process.once('SIGINT', async () => {
  await closeDatabase();
  process.exit(0);
});
```

---

### 27. Summary

RawMongo Auth gives RawMongo a production-ready database authentication foundation:

```txt picker
 SCRAM-SHA-256
pure Node.js crypto
native MongoDB SASL command flow
per-connection pool authentication
authSource-aware configuration
TLS-ready sockets
framework provider integration
redacted production settings
authenticated health checks
clear troubleshooting path
```

It keeps database authentication close to the wire, close to the pool, and close to the framework — exactly where a high-performance RawNode MongoDB driver needs it.
