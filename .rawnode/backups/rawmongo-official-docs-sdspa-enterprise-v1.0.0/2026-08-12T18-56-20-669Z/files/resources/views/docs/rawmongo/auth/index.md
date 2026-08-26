---
title: Auth
description: Production-grade MongoDB connection authentication for RawMongo, powered by SCRAM-SHA-256, RawMongo's native wire protocol, and RawNode's zero-dependency runtime.
# slug: rawmongo/auth
section: rawmongo-auth
category: RawMongo
docPath: 1.x/rawmongo/auth/introduction
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---


**RawMongo Auth is the database connection authentication layer for RawMongo.**

Canonical docs route:

```txt picker
http://localhost:3000/docs/1.x/rawmongo/auth
```

It authenticates RawMongo clients against MongoDB during the connection handshake, before your application runs queries, commands, migrations, transactions, change streams, GridFS operations, or shell-like `Mongo.db('app').users` calls.

It is designed for production teams that want MongoDB authentication to be:

- **native to MongoDB** — built around the MongoDB SASL/SCRAM handshake.
- **zero external dependency** — implemented with primitive Node.js modules such as `node:crypto`, `node:net`, `node:tls`, and RawMongo's BSON/wire-protocol layer.
- **pool-aware** — every authenticated connection is established through RawMongo's connection pool.
- **non-blocking where it matters** — password derivation uses asynchronous `crypto.pbkdf2`, and network I/O flows through sockets, promises, and pooled connections.
- **framework-ready** — credentials can come from RawNode configuration, environment variables, or a full MongoDB connection string.
- **migration-friendly** — developers migrating from the MongoDB Native Node.js Driver can keep the familiar `MongoClient → connect() → db() → collection()` workflow.

> **Important:** RawMongo Auth is **not** application login, user sessions, JWT, OAuth, or role-based route authorization. It authenticates RawMongo itself to MongoDB. For application/user authentication, use RawNode Auth, JWT, sessions, guards, policies, or middleware.

---

### The fastest way to understand it

RawMongo Auth answers one question:

> **Can this RawMongo connection prove to MongoDB that it is allowed to use this database?**

A typical authenticated connection looks like this:

```bash
MONGO_URI=mongodb://app_user:strong_password@127.0.0.1:27017/app?authSource=admin
MONGO_DB=app
MONGO_MIN_POOL_SIZE=2
MONGO_MAX_POOL_SIZE=20
MONGO_TLS=false
```

Then in your app:

```js
import { Mongo } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, {
  dbName: process.env.MONGO_DB || 'app',
  minPoolSize: 2,
  maxPoolSize: 20,
});

const db = Mongo.db('app');

await db.users.insertOne({
  name: 'Alice',
  email: 'alice@example.com',
  created_at: new Date(),
});

await Mongo.close();
```

After authentication succeeds, every RawMongo access style works normally:

```js
// mongosh-style
await Mongo.db('app').users.find({ active: true }).toArray();

// native-driver-style
await Mongo.client().db('app').collection('users').findOne({ email });

// RawNode fluent style
await Mongo.table('users').where('active', true).limit(25).get();
```

---

### Why RawMongo Auth matters

MongoDB authentication is usually hidden behind a large driver. RawMongo makes it part of the same high-performance primitive stack that powers the rest of the framework.

RawMongo Auth sits directly on top of:

```txt picker
MongoClient
  ↓ parses URI credentials + authSource
ConnectionPool
  ↓ creates authenticated TCP/TLS connections
Connection.handshake()
  ↓ sends hello, applies server limits, authenticates if credentials exist
ScramSHA256
  ↓ saslStart → proof computation → saslContinue → server verification
WireProtocol
  ↓ OP_MSG BSON command encoding/decoding
MongoDB Server
```

That gives RawMongo a simple production story:

1. Create a client.
2. Open a socket.
3. Run `hello`.
4. Authenticate through SCRAM-SHA-256 when credentials are present.
5. Mark the connection ready.
6. Reuse the authenticated connection through the pool.

No framework magic. No hidden npm dependency chain. No separate authentication runtime.

---

### Core definition

**RawMongo Auth** is the internal RawMongo subsystem that performs MongoDB connection authentication by using the MongoDB SASL command flow and the SCRAM-SHA-256 mechanism.

In practical terms, it means this connection string:

```txt picker
mongodb://app_user:strong_password@db.internal:27017/app?authSource=admin
```

is parsed by `MongoClient`, passed into `ConnectionPool`, applied during `Connection.handshake()`, and authenticated by `ScramSHA256` before the connection becomes usable.

---

### What it gives you

#### 1. Native MongoDB authentication flow

RawMongo Auth uses MongoDB's SASL command flow:

```txt picker
saslStart
  → server challenge
  → client proof
saslContinue
  → server verification
  → authenticated connection
```

The implemented mechanism is **SCRAM-SHA-256**.

---

#### 2. Pure Node.js cryptography

RawMongo Auth uses Node's built-in crypto primitives:

```txt picker
random nonce generation
PBKDF2-HMAC-SHA-256
HMAC-SHA-256
SHA-256
constant buffer XOR for client proof generation
```

The password is never sent as plain text to MongoDB during the SCRAM exchange. RawMongo computes a proof from the password-derived key, challenge salt, iteration count, nonce data, and authentication message.

---

#### 3. Pool-aware authentication

RawMongo authenticates connections at the socket/pool layer.

That means a connection is only considered ready after:

```txt picker
TCP/TLS connection established
hello command succeeds
server message limits are applied
SCRAM authentication succeeds, when credentials exist
```

This matters in production because pooled connections must be safe before they are handed to application queries.

---

#### 4. `authSource` support

RawMongo supports the common MongoDB pattern where the application uses one database but authenticates against another database.

Example: use the `app` database, authenticate against `admin`:

```txt picker
mongodb://app_user:strong_password@127.0.0.1:27017/app?authSource=admin
```

Example: authenticate against the same database:

```txt picker
mongodb://app_user:strong_password@127.0.0.1:27017/app?authSource=app
```

If no `authSource` is provided, RawMongo defaults to `admin`.

---

#### 5. TLS-ready transport

RawMongo's pool can create either TCP or TLS sockets.

```js
await Mongo.connect(process.env.MONGO_URI, {
  tls: true,
  minPoolSize: 2,
  maxPoolSize: 20,
});
```

In production, use TLS for remote MongoDB deployments, managed database services, cross-host traffic, and any environment where credentials or database traffic might cross an untrusted network.

---

#### 6. RawNode configuration integration

Inside a RawNode app, `RawMongoServiceProvider` normalizes MongoDB settings from environment variables and configuration, builds the final MongoDB URL, redacts credentials for safe logging, creates the client early, and connects eagerly or lazily depending on configuration.

Typical environment variables:

```bash
MONGO_URL=mongodb://127.0.0.1:27017/app
MONGO_URI=mongodb://app_user:strong_password@127.0.0.1:27017/app?authSource=admin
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

---

### Production usage

#### Standalone RawMongo

```js
import { MongoClient } from '@rawnode/rawmongo';

const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 2,
  maxPoolSize: 20,
  tls: process.env.MONGO_TLS === 'true',
});

await client.connect();

const db = client.db('app');
const user = await db.collection('users').findOne({ email });

await client.close();
```

#### RawMongo facade

```js
import { Mongo } from '@rawnode/rawmongo';

await Mongo.connect(process.env.MONGO_URI, {
  dbName: 'app',
  minPoolSize: 2,
  maxPoolSize: 20,
});

const db = Mongo.db('app');

await db.audit_logs.insertOne({
  type: 'auth-check',
  at: new Date(),
});
```

#### RawNode framework provider

```js
// config/database.js
export default {
  default: 'mongodb',

  connections: {
    mongodb: {
      url: process.env.MONGO_URI,
      database: process.env.MONGO_DB || 'app',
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

Then anywhere in your app:

```js
const mongo = app.resolve('mongo');
await mongo.ready();

const db = app.resolve('db');
const users = await db.collection('users').find({ active: true }).toArray();
```

---

### The selling points

#### Built for serious production systems

RawMongo Auth is not a convenience wrapper around another driver. It is part of RawMongo's own connection, pool, and wire-protocol stack.

That gives you control over:

```txt picker
connection creation
socket type
pool sizing
auth source
handshake lifecycle
command execution
connection teardown
error propagation
```

---

#### Fast path after authentication

Authentication happens when a connection is created. After a connection is authenticated and placed into the pool, application operations can use that connection without repeating the SCRAM exchange for every query.

This is the correct production shape:

```txt picker
Authenticate connection once
Reuse safely through pool
Run many operations
Close gracefully
```

---

#### Honest security boundary

RawMongo Auth protects the database connection. It does not claim to solve every security problem in your application.

You should still use:

```txt picker
least-privilege MongoDB users
TLS for remote connections
secret rotation
environment-based credentials
redacted logs
bounded pools
application authorization
query validation
backup and audit policies
```

---

### Common connection strings

#### Local development without authentication

```txt picker
mongodb://127.0.0.1:27017/app
```

#### Authenticated local development

```txt picker
mongodb://app_user:strong_password@127.0.0.1:27017/app?authSource=admin
```

#### Authenticated production with explicit TLS option

```js
await Mongo.connect(process.env.MONGO_URI, {
  dbName: 'app',
  tls: true,
  minPoolSize: 4,
  maxPoolSize: 40,
});
```

#### Passwords with special characters

Percent-encode usernames and passwords in MongoDB URLs.

```js
const username = encodeURIComponent(process.env.MONGO_USER);
const password = encodeURIComponent(process.env.MONGO_PASSWORD);

const uri = `mongodb://${username}:${password}@db.internal:27017/app?authSource=admin`;

await Mongo.connect(uri, { dbName: 'app' });
```

---

### Authentication lifecycle

```txt picker
1. MongoClient receives URI
2. URI is parsed
3. username/password/authSource are extracted
4. ConnectionPool is created with auth options
5. Connection opens TCP/TLS socket
6. Connection sends hello
7. Server hello response is validated
8. Server max message size is applied
9. If credentials exist, SCRAM-SHA-256 starts
10. Client sends saslStart
11. Server returns salt, nonce, iteration count
12. Client derives salted password asynchronously
13. Client sends proof through saslContinue
14. Server final signature is verified when provided
15. Connection becomes ready
16. Pool returns authenticated connections to operations
```

---

### Best-practice production checklist

Before deploying RawMongo Auth in production, verify:

```txt picker
[ ] Credentials are not hard-coded in source code.
[ ] MongoDB URL is provided through environment/config/secrets.
[ ] Passwords with special characters are percent-encoded.
[ ] authSource matches where the MongoDB user was created.
[ ] TLS is enabled for remote database traffic.
[ ] Pool sizes are bounded for your process count.
[ ] Production boot fails fast when the database is required.
[ ] Connection URLs are redacted in logs.
[ ] App user has least-privilege database roles.
[ ] Health checks run through authenticated commands.
[ ] Shutdown closes the RawMongo client gracefully.
```

---

### What to read next

- **RawMongo Auth Main Features** — deep feature reference for SCRAM, connection strings, provider config, TLS, pooling, errors, troubleshooting, and deployment patterns.
- **RawMongo Overview** — main RawMongo database layer introduction.
- **RawMongo Admin** — server diagnostics, health checks, database inventory, and admin commands.
- **RawMongo Sessions / Transactions** — transaction-aware database operations.
- **RawNode Auth** — application-level user authentication, guards, sessions, and authorization.
