---
title: RawMongo Pool
description: Production-grade TCP/TLS MongoDB connection pool for RawMongo, powering low-latency command execution, authenticated socket reuse, zero-copy response parsing, and event-loop-friendly database throughput.
version: 1.x
canonical: /docs/1.x/rawmongo/pool
---


**RawMongo Pool is the low-level connection engine behind RawMongo’s speed, stability, and production database throughput.**

It owns the live MongoDB socket pool, warms up connections, performs the `hello` handshake, authenticates sockets, reuses hot connections, dispatches OP_MSG commands, correlates responses by request id, and protects the event loop with bounded parsing and inbound backpressure.

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 2,
  maxPoolSize: 30,
  tls: true,
});

await client.connect();

const users = client.db('app').collection('users');

const activeUsers = await users
  .find({ active: true })
  .sort({ created_at: -1 })
  .limit(25)
  .toArray();

await client.close();
```

Most RawMongo applications never need to instantiate the pool directly. `MongoClient` creates and owns it automatically. But understanding the pool matters because it is the layer that determines connection reuse, concurrency behavior, command latency, socket backpressure, and shutdown correctness.

---

### View Official Documentation

You are reading the official RawNode documentation page for:

```txt picker
http://localhost:3000/docs/1.x/rawmongo/pool
```

Related RawMongo pages:

```txt picker
/docs/1.x/rawmongo
/docs/1.x/rawmongo/mongo-client
/docs/1.x/rawmongo/protocol
/docs/1.x/rawmongo/auth
/docs/1.x/rawmongo/db
/docs/1.x/rawmongo/collection
/docs/1.x/rawmongo/cursor
/docs/1.x/rawmongo/change-stream
/docs/1.x/rawmongo/admin
```

---

### What RawMongo Pool Is

**RawMongo Pool is the connection manager and socket runtime for RawMongo.**

It is responsible for this path:

```txt picker
Application query
  ↓
MongoClient.executeCommand(dbName, command, options)
  ↓
ConnectionPool.acquire()
  ↓
Connection.command(finalCommand, protocolOptions)
  ↓
WireProtocol.encode()
  ↓
TCP/TLS socket.write()
  ↓
MongoDB server
  ↓
TCP/TLS socket data
  ↓
zero-copy chunk queue
  ↓
WireProtocol.decodeFromReader()
  ↓
responseTo request correlation
  ↓
Promise resolution
  ↓
ConnectionPool.release(connection)
```

The pool is not a query builder, collection API, ORM, or shell facade. It is the **transport foundation** below all of them.

```txt picker
Mongo facade      → shell-like / framework-friendly API
Model             → ORM and document model API
Collection        → document-level commands
Db                → database-level commands
MongoClient       → client lifecycle and command execution
ConnectionPool    → socket reuse and protocol transport
Connection        → one TCP/TLS socket + request correlation
WireProtocol      → OP_MSG binary encoding/decoding
```

---

### Strongest Selling Points

#### 1. Built directly on primitive Node.js networking

RawMongo Pool uses Node’s native TCP/TLS socket primitives instead of wrapping a large dependency stack.

```txt picker
node:net
node:tls
node:events
Buffer
setImmediate
```

That gives RawMongo direct control over socket creation, backpressure, protocol framing, request correlation, and connection lifecycle.

---

#### 2. Warm pool startup

The pool warms up `minPoolSize` connections during `connect()`.

```js picker
const client = new MongoClient('mongodb://localhost:27017/app', {
  minPoolSize: 4,
  maxPoolSize: 40,
});

await client.connect();
```

This means production applications can boot through the connection/authentication path before serving real traffic. **Implementation note:** in the current uploaded `pool.js`, `connect()` creates `minPoolSize` connections but should store the returned connections in `available` to make warm idle reuse fully effective. Treat that as a recommended hardening patch before publicly claiming true idle warmup behavior.

---

#### 3. Hot connection reuse with LIFO behavior

RawMongo keeps idle connections in an available stack and reuses the most recently released connection first.

```txt picker
release(conn) → available.push(conn)
acquire()     → available.pop()
```

This is a practical high-throughput design: recently used sockets are more likely to stay warm in CPU caches, kernel state, and MongoDB server-side connection state.

---

#### 4. TCP and TLS support

Each connection can open either a plain TCP socket or a TLS socket:

```js picker
const client = new MongoClient(process.env.MONGO_URI, {
  tls: true,
});
```

Use TLS in production, especially for remote MongoDB instances, managed database providers, container networks with untrusted hops, or any environment where credentials and documents must not travel in clear text.

---

#### 5. MongoDB `hello` handshake built in

Every socket performs a `hello` command before it becomes ready:

```txt picker
socket connect
  ↓
hello command
  ↓
server capability response
  ↓
message size safety update
  ↓
optional authentication
  ↓
connection ready
```

The handshake also updates the connection’s maximum message-size limit when MongoDB reports `maxMessageSizeBytes`.

---

#### 6. SCRAM-SHA-256 authentication handoff

When credentials are present, the connection performs SCRAM-SHA-256 authentication during handshake.

```js picker
const client = new MongoClient('mongodb://user:pass@localhost:27017/app?authSource=admin');
await client.connect();
```

The pool passes credentials and `authSource` into each socket so every connection is authenticated before it enters the available pool.

---

#### 7. Request/response correlation

Each command gets a protocol request id. The connection stores a pending promise by request id and resolves the correct operation when MongoDB replies.

```txt picker
command()
  ├── requestId = protocol.nextRequestId()
  ├── pendingRequests.set(requestId, { resolve, reject })
  ├── socket.write(OP_MSG)
  └── later: responseTo → pendingRequests.get(responseTo)
```

This is the core of concurrent command execution on a socket: responses are matched to the operation that sent them.

---

#### 8. Zero-copy inbound buffer design

RawMongo Pool does not concatenate every incoming packet into a new buffer. Instead, each connection stores socket chunks in a queue:

```txt picker
_chunks[]
_chunkHead
_chunkOffset
_bufferedBytes
```

The protocol reader can read across the chunk queue and only coalesces when a specific BSON document actually needs contiguous bytes. This reduces allocation pressure under large result sets and high-throughput workloads.

---

#### 9. Event-loop-friendly parsing

The connection drains inbound messages with a per-tick budget:

```js picker
maxMessagesPerTick: 256
```

When the socket receives a huge burst of responses, RawMongo processes a bounded number of messages and then yields with `setImmediate()`. That protects the event loop from being monopolized by a single busy MongoDB socket.

---

#### 10. Inbound backpressure safety

Each connection tracks buffered inbound bytes and pauses the socket when JavaScript falls behind.

```txt picker
buffered bytes >= inboundHighWaterMark → socket.pause()
buffered bytes <= inboundLowWaterMark  → socket.resume()
```

This prevents unbounded memory growth during response bursts, slow consumers, or extremely large result flows.

---

### Quick Start

#### Preferred usage through MongoClient

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient('mongodb://localhost:27017/rawnode', {
  minPoolSize: 2,
  maxPoolSize: 20,
  tls: false,
});

await client.connect();

const result = await client.db('rawnode').collection('users').insertOne({
  name: 'Alice',
  created_at: new Date(),
});

console.log(result.insertedId);

await client.close();
```

In this flow:

```txt picker
MongoClient.connect()
  ├── parses URI
  ├── creates ConnectionPool
  ├── warms minPoolSize sockets
  ├── performs hello/auth on each socket
  └── wires Mongo + Model facade state
```

---

#### Direct pool usage for advanced tooling

Direct pool usage is usually reserved for driver tests, diagnostics, benchmarks, or low-level RawMongo internals.

```js picker
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: '127.0.0.1',
  port: 27017,
  minPoolSize: 1,
  maxPoolSize: 5,
  tls: false,
});

await pool.connect();

const conn = await pool.acquire();

try {
  const result = await conn.command({
    ping: 1,
    $db: 'admin',
  });

  console.log(result);
} finally {
  pool.release(conn);
}

await pool.close();
```

Production application code should normally prefer `MongoClient`, `Mongo`, `Db`, or `Collection` instead of calling `conn.command()` directly.

---

### Pool Configuration

The current pool accepts these core options:

```js picker
const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,

  minPoolSize: 2,
  maxPoolSize: 30,

  // aliases also supported internally
  minSize: 2,
  maxSize: 30,

  tls: true,

  auth: {
    username: 'rawnode_app',
    password: process.env.DB_PASSWORD,
  },

  authSource: 'admin',
});
```

Connection-level safety/performance knobs are also read when a connection is constructed:

```js picker
{
  maxMessageSizeBytes: 64 * 1024 * 1024,
  maxMessagesPerTick: 256,
  inboundHighWaterMark: 16 * 1024 * 1024,
  inboundLowWaterMark: 8 * 1024 * 1024,
}
```

These defaults are designed to protect memory and event-loop fairness while still allowing high-throughput MongoDB responses.

---

### Recommended Pool Sizing

Start conservative, then measure.

```txt picker
Small API service:       minPoolSize 1–2,  maxPoolSize 10–20
Medium production app:   minPoolSize 2–5,  maxPoolSize 20–50
High-throughput worker:  minPoolSize 5–10, maxPoolSize 50+
```

The correct size depends on:

```txt picker
request concurrency
average MongoDB latency
number of Node.js workers
transaction usage
change stream usage
MongoDB server connection limits
query/index quality
```

A larger pool does not automatically mean faster performance. Too many sockets can increase server pressure, memory usage, context switching, and lock contention. The best production pool is the smallest pool that keeps throughput stable under peak concurrency.

---

### Production Usage Pattern

#### Boot once, reuse everywhere

```js picker
const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 2,
  maxPoolSize: 25,
  tls: process.env.DB_TLS === 'true',
});

await client.connect();

export { client };
```

#### Do not create a client per request

Avoid this:

```js picker
// Avoid this pattern in production.
export async function handler(req, res) {
  const client = new MongoClient(process.env.MONGO_URI);
  await client.connect();
  const user = await client.db('app').collection('users').findOne({});
  await client.close();
  return res.json(user);
}
```

Use this instead:

```js picker
// Good: one client, shared pool.
export class UserController {
  async show(req, res) {
    const user = await req.app
      .resolve('mongoClient')
      .db('app')
      .collection('users')
      .findOne({ _id: req.params.id });

    return res.json({ user });
  }
}
```

---

### Shutdown Pattern

Always close the client/pool on application shutdown:

```js picker
process.once('SIGTERM', async () => {
  await client.close();
  process.exit(0);
});

process.once('SIGINT', async () => {
  await client.close();
  process.exit(0);
});
```

`ConnectionPool.close()` marks the pool closed, destroys idle connections, destroys in-use connections, clears the available list, and clears the in-use set.

---

### Current Implementation Boundaries

RawMongo Pool is intentionally compact and fast. The current implementation includes the core production mechanics, and the following boundaries are useful to know:

```txt picker
Implemented:
  ✓ TCP/TLS sockets
  ✓ keep-alive
  ✓ no-delay sockets
  ✓ hello handshake
  ✓ SCRAM-SHA-256 auth handoff
  ✓ min/max pool size
  ✓ LIFO idle reuse on released/acquired connections
  ✓ request/response correlation
  ✓ zero-copy chunk queue reads
  ✓ inbound backpressure
  ✓ bounded per-tick response draining
  ✓ graceful close

Current boundaries:
  • wait queue currently uses a simple polling interval and 5s timeout
  • outbound socket backpressure detects write pressure but does not yet await drain
  • advanced SDAM/server selection is not fully implemented
  • single endpoint connection model is used by the current pool
  • idle connection pruning and max idle time are not yet first-class pool options
```

These boundaries do not reduce the value of the pool; they define where the next enterprise hardening pass can make it even stronger.

---

### When To Read This Page

Read this page when you need to understand:

```txt picker
why RawMongo is fast
how MongoDB sockets are reused
how commands are sent over the wire
how response bursts are parsed safely
how minPoolSize/maxPoolSize affect production behavior
how to tune RawMongo for high-concurrency APIs
how to close RawMongo cleanly during shutdown
```

For application query syntax, read the `Mongo`, `Db`, `Collection`, `Cursor`, `Model`, and `QueryBuilder` pages. For connection lifecycle, read `MongoClient`. For authentication, read `RawMongo Auth`. For binary protocol details, read `RawMongo Protocol`.
