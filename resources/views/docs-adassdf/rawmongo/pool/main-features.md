---
title:  Main Features
description: Production reference for RawMongo ConnectionPool and Connection internals, covering TCP/TLS sockets, handshake, authentication, min/max pool sizing, LIFO reuse, command dispatch, OP_MSG correlation, zero-copy reads, backpressure, shutdown, tuning, and enterprise hardening.
version: 1.x
category: RawMongo
canonical: /docs/1.x/rawmongo/pool/features
---

**Production reference for `src/rawmongo/core/pool.js`, the RawMongo connection-pooling layer responsible for authenticated MongoDB socket lifecycle, pooled command dispatch, zero-copy inbound reads, bounded response draining, and backpressure-aware transport behavior.**

---

### Feature Map

```txt picker
ConnectionPool
├── identity
│   ├── extends EventEmitter
│   ├── stores options
│   ├── host / port
│   ├── tls
│   ├── minPoolSize
│   ├── maxPoolSize
│   ├── available[]
│   ├── inUse Set
│   ├── connectionId counter
│   └── closed flag
│
├── lifecycle
│   ├── constructor(options)
│   ├── connect()
│   ├── acquire()
│   ├── release(conn)
│   ├── _createConnection()
│   └── close()
│
├── sizing
│   ├── minPoolSize / minSize
│   ├── maxPoolSize / maxSize
│   ├── min defaults to 1
│   ├── max defaults to 10
│   └── max is clamped to at least min
│
├── reuse strategy
│   ├── idle connections in available[]
│   ├── active connections in inUse
│   ├── LIFO pop for hot idle reuse
│   ├── create new connection until maxPoolSize
│   └── wait queue timeout when saturated
│
└── Connection
    ├── extends EventEmitter
    ├── TCP/TLS socket owner
    ├── hello handshake
    ├── SCRAM-SHA-256 auth handoff
    ├── request id correlation
    ├── pendingRequests Map
    ├── zero-copy chunk queue
    ├── reader interface for WireProtocol
    ├── max message size safety
    ├── inbound high/low watermarks
    ├── bounded drain loop
    ├── socket pause/resume
    └── destroy/error cleanup
```

---

### 1. Pool Identity

`ConnectionPool` is the exported pool class from RawMongo’s core transport layer.

```js
import { ConnectionPool } from '#rawmongo';
```

Most applications interact with it indirectly through `MongoClient`:

```js
import { MongoClient } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 2,
  maxPoolSize: 20,
});

await client.connect();
```

Internally, `MongoClient.connect()` creates the pool after parsing the MongoDB URI, credentials, pool size, TLS flag, and `authSource`.

```txt picker
MongoClient.connect()
  └── new ConnectionPool({ host, port, minSize, maxSize, tls, auth, authSource })
```

---

### 2. ConnectionPool Constructor

The pool constructor normalizes host, port, TLS, min size, and max size.

```js
const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  minPoolSize: 1,
  maxPoolSize: 10,
  tls: false,
});
```

Supported size names:

```txt picker
minPoolSize
minSize
maxPoolSize
maxSize
```

The current defaults are:

```txt picker
host:        localhost
port:        27017
minPoolSize: 1
maxPoolSize: 10
tls:         false
```

`maxPoolSize` is always clamped so it cannot be lower than `minPoolSize`.

---

### 3. Pool State

A pool maintains two connection groups:

```js
this.available = [];      // idle connections
this.inUse = new Set();   // checked-out connections
```

It also tracks:

```js
this.connectionId = 0;
this.closed = false;
```

This gives RawMongo a simple, fast, low-allocation pool state model.

---

### 4. Warm Startup

`pool.connect()` creates `minPoolSize` connections in parallel:

```js
await pool.connect();
```

Conceptually:

```txt picker
for i in minPoolSize:
  create connection
  open socket
  run hello
  authenticate if needed
  return a ready connection; hardening should place startup connections into available[]
```

In production, this avoids the first-request penalty of socket establishment and authentication.

---

### 5. Acquiring Connections

`acquire()` returns a ready connection.

```js
const conn = await pool.acquire();
```

The decision flow is:

```txt picker
1. If pool is closed:
     throw "Pool is closed"

2. If available stack has idle connections:
     pop the newest idle connection
     add it to inUse
     return it

3. If active connection count is below maxPoolSize:
     create a new connection
     add it to inUse
     return it

4. Otherwise:
     wait for a released connection
     timeout if none becomes available
```

This gives RawMongo a predictable concurrency ceiling and prevents unlimited socket creation under burst traffic.

---

### 6. Releasing Connections

Always release a connection after using it:

```js
const conn = await pool.acquire();

try {
  return await conn.command({ ping: 1, $db: 'admin' });
} finally {
  pool.release(conn);
}
```

`release(conn)` removes the connection from `inUse` and pushes it back into `available` if it is still healthy and the pool is not closed.

```txt picker
healthy released connection → reusable idle socket
destroyed connection        → removed from pool
closed pool                 → not returned to available stack
```

`MongoClient.executeCommand()` already uses this pattern internally, so normal application operations are safe:

```txt picker
acquire connection
try command
finally release connection
```

---

### 7. LIFO Hot Connection Reuse

RawMongo uses LIFO reuse for idle connections:

```txt picker
available.push(conn)  // release
available.pop()       // acquire
```

This is intentional. The most recently used socket is likely to be the warmest socket.

Benefits:

```txt picker
lower cold-socket reuse
better CPU/cache locality
simple O(1) acquire/release operations
fewer allocations
predictable behavior
```

---

### 8. Saturation Behavior

When every connection is busy and the pool has reached `maxPoolSize`, `acquire()` waits for a released connection.

The current implementation uses:

```txt picker
check interval: 10ms
wait timeout:   5000ms
```

If no connection becomes available before the timeout, RawMongo rejects with:

```txt picker
Connection pool wait queue timeout
```

Production meaning:

```txt picker
A wait queue timeout usually means one of these is true:
  • pool is too small for current concurrency
  • MongoDB queries are too slow
  • indexes are missing
  • transactions are holding sockets too long
  • application code is running long operations
  • MongoDB server is overloaded
```

Do not fix every wait timeout by blindly increasing `maxPoolSize`. First inspect query latency, index usage, transaction duration, and MongoDB server health.

---

### 9. Creating a Connection

`_createConnection()` creates one `Connection` with the pool’s host, port, TLS, credentials, and auth source.

```txt picker
ConnectionPool._createConnection()
  ├── assign connection id
  ├── pass host/port/tls
  ├── pass auth credentials
  ├── pass authSource
  ├── attach close cleanup
  ├── await conn.connect()
  └── return ready connection
```

When a connection closes, the pool removes it from both active and idle tracking.

---

### 10. Connection Identity

`Connection` is the internal socket wrapper.

It tracks:

```js
this.id
this.host
this.port
this.tls
this.socket
this.pendingRequests
this.isReady
this.isDestroyed
```

It also tracks inbound buffering state:

```js
this._chunks
this._chunkHead
this._chunkOffset
this._bufferedBytes
this._headerScratch
```

And safety/performance thresholds:

```js
this._maxMessageSizeBytes
this._maxMessagesPerTick
this._inboundHighWaterMark
this._inboundLowWaterMark
```

---

### 11. TCP/TLS Socket Creation

Each connection opens either a TCP socket or TLS socket.

```txt picker
tls: true  → tls.connect(...)
tls: false → net.connect(...)
```

After socket creation, RawMongo configures:

```txt picker
setKeepAlive(true, 30000)
setNoDelay(true)
```

`keepAlive` helps maintain long-lived production sockets. `noDelay` disables Nagle’s algorithm, favoring lower-latency command dispatch.

---

### 12. Hello Handshake

Every connection performs a `hello` handshake before it is marked ready.

```js
const helloCmd = {
  hello: 1,
  $db: 'admin',
  client: {
    driver: { name: 'rawnode-rawmongo', version: '1.0.0' },
    os: { type: process.platform, architecture: process.arch },
  },
};
```

Handshake responsibilities:

```txt picker
verify server response
confirm command path works
publish RawMongo driver metadata
read server maxMessageSizeBytes
prepare for optional authentication
```

If the handshake fails, the connection is destroyed and never enters the pool.

---

### 13. Authentication Handoff

When pool options include credentials, `Connection.handshake()` invokes SCRAM-SHA-256 authentication.

```js
const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  auth: {
    username: 'rawnode_app',
    password: process.env.DB_PASSWORD,
  },
  authSource: 'admin',
});
```

The authentication flow is delegated to `ScramSHA256`:

```txt picker
hello
  ↓
SCRAM client-first message
  ↓
server challenge
  ↓
PBKDF2-HMAC-SHA-256 proof
  ↓
server signature verification
  ↓
connection ready
```

This means each pooled socket is authenticated before application commands use it.

---

### 14. Command Dispatch

`Connection.command(doc, options)` sends one BSON command over the socket and returns a promise.

```js
const result = await conn.command({
  ping: 1,
  $db: 'admin',
});
```

Internally:

```txt picker
1. create requestId
2. encode command as OP_MSG
3. store pending promise by requestId
4. write buffer to socket
5. wait for responseTo to match requestId
6. resolve or reject pending promise
```

This is how RawMongo turns MongoDB protocol replies into JavaScript promises.

---

### 15. Pending Request Map

Each `Connection` stores inflight operations in a `Map`:

```js
this.pendingRequests = new Map();
```

Each pending request stores:

```txt picker
resolve
reject
lazyDocuments
```

`lazyDocuments` is important for cursor workloads. Cursor paths can opt into lazy BSON document materialization so large batches do not need to become full JS objects immediately.

---

### 16. Wire Protocol Integration

The pool uses `WireProtocol` for MongoDB OP_MSG encoding and decoding.

```txt picker
Connection.command()
  └── protocol.encode(command, options)

Connection._drainIncoming()
  └── protocol.decodeFromReader(connection, msgLength)
```

The connection itself implements a reader interface:

```txt picker
peekInt32LE()
readInt32LE()
readUInt32LE()
readUInt8()
readBytes(n)
skip(n)
skipCString(maxBytes)
```

That lets the protocol decoder parse messages directly from the chunk queue without forcing every socket read into one giant buffer.

---

### 17. Zero-Copy Chunk Queue

Instead of doing this on every packet:

```js
buffer = Buffer.concat([buffer, chunk]);
```

RawMongo stores chunks as a queue:

```txt picker
_chunks[]        incoming Buffer pieces
_chunkHead      current chunk index
_chunkOffset    current byte offset
_bufferedBytes  readable bytes remaining
```

Common case:

```txt picker
requested bytes are fully inside current chunk
  → return subarray
  → no copy
```

Straddled case:

```txt picker
requested bytes span multiple chunks
  → return iovec parts
  → coalesce only if BSON deserialize needs contiguous bytes
```

This design reduces memory churn in high-throughput and large-cursor workloads.

---

### 18. Message Framing Safety

Before decoding a message, RawMongo checks the message length.

```txt picker
msgLength must be at least 16 bytes
msgLength must be <= maxMessageSizeBytes
buffered bytes must contain the full message
```

If a message length is invalid, the connection destroys itself.

This protects against:

```txt picker
protocol desynchronization
corrupted socket data
malformed server responses
memory abuse through impossible message sizes
```

---

### 19. Bounded Response Draining

`_drainIncoming()` processes up to `_maxMessagesPerTick` messages before yielding.

Default:

```txt picker
maxMessagesPerTick: 256
```

When there is more work after the budget:

```js
setImmediate(() => this._drainIncoming());
```

This is one of RawMongo Pool’s most important event-loop protections. It allows a busy MongoDB connection to process many responses without starving HTTP, WebSocket, timers, or other application work.

---

### 20. Inbound Backpressure

Each connection tracks buffered inbound bytes.

Defaults:

```txt picker
inboundHighWaterMark: 16 MB
inboundLowWaterMark:   8 MB
```

Behavior:

```txt picker
if buffered >= high watermark:
  socket.pause()

if buffered <= low watermark:
  socket.resume()
```

This prevents unbounded buffering when MongoDB sends data faster than JavaScript can process it.

---

### 21. Lazy Cursor Batch Materialization

When a pending request is not marked as lazy, RawMongo eagerly materializes cursor batches before resolving the command:

```txt picker
non-lazy request → materializeCursorBatches(msg)
lazy request     → return raw/lazy batch structures
```

Cursor code paths can opt into lazy parsing through execution options, reducing CPU and memory pressure when large batches are consumed incrementally.

---

### 22. Error Handling

Connection errors are handled aggressively:

```txt picker
socket error
  → emit error
  → destroy connection
  → reject pending requests
  → remove socket references
  → emit close
```

Socket close and timeout also destroy the connection.

When a connection is destroyed:

```txt picker
all pending promises are rejected
inbound buffers are released
socket is destroyed
connection emits close
pool removes it from tracking
```

This avoids hanging promises and stale socket references.

---

### 23. Pool Close

`ConnectionPool.close()` is the production shutdown method.

```js
await pool.close();
```

It does this:

```txt picker
closed = true
destroy every idle connection
destroy every in-use connection
clear available[]
clear inUse Set
```

After a pool is closed, new `acquire()` calls throw:

```txt picker
Pool is closed
```

---

### 24. MongoClient Integration

Application operations normally flow through `MongoClient.executeCommand()`.

```txt picker
MongoClient.executeCommand()
  ├── pool.acquire()
  ├── build final command
  ├── inject $db
  ├── inject $readPreference when needed
  ├── inject lsid when session exists
  ├── inject transaction metadata when active
  ├── conn.command(finalCommand, options)
  └── pool.release(conn) in finally
```

This means pool connections are returned even when a command throws.

---

### 25. Production Configuration Recipes

#### Local development

```js
const client = new MongoClient('mongodb://127.0.0.1:27017/rawnode', {
  minPoolSize: 1,
  maxPoolSize: 5,
});
```

#### Production API server

```js
const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 2,
  maxPoolSize: 25,
  tls: true,
});
```

#### High-concurrency worker

```js
const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 5,
  maxPoolSize: 50,
  tls: true,
});
```

#### Memory-sensitive service

```js
const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 1,
  maxPoolSize: 10,
});
```

Then keep queries efficient through indexes, projections, pagination, and cursor streaming rather than relying only on pool size.

---

### 26. Backpressure Recipes

#### Prefer cursor iteration for large results

```js
const cursor = client
  .db('app')
  .collection('events')
  .find({ type: 'audit' })
  .batchSize(500);

for await (const event of cursor) {
  await processEvent(event);
}
```

This keeps application memory steadier than pulling everything into an array.

#### Avoid unlimited `toArray()` on huge collections

```js
// Avoid on large unbounded collections.
const all = await db.events.find({}).toArray();
```

Use filters, limits, projection, pagination, chunking, or streaming instead.

---

### 27. Performance Guidance

#### Keep the pool shared

Create one client per application worker, not one client per request.

```txt picker
Good:
  process worker → one MongoClient → one ConnectionPool

Bad:
  every HTTP request → new MongoClient → new pool → new sockets
```

#### Size the pool to concurrency, not ambition

The pool should match real workload pressure. Measure:

```txt picker
MongoDB command latency
pool wait timeouts
API p95/p99 latency
MongoDB connection count
CPU usage
memory usage
transaction duration
```

#### Fix slow queries first

A larger pool cannot compensate for missing indexes, unbounded scans, or long transactions.

---

### 28. Security Guidance

#### Use TLS in production

```js
const client = new MongoClient(process.env.MONGO_URI, {
  tls: true,
});
```

#### Use least-privilege database users

Your RawMongo app user should only have the permissions it needs.

```txt picker
application service → readWrite on app database
admin diagnostics   → limited admin role only when needed
migration runner    → elevated index/create/drop permissions if required
```

#### Keep credentials out of source code

Use environment variables or RawNode config providers.

```js
const client = new MongoClient(process.env.MONGO_URI);
```

#### Use `authSource` explicitly

```txt picker
mongodb://rawnode_app:secret@mongo.local:27017/app?authSource=admin
```

---

### 29. Observability Guidance

Track these pool-adjacent metrics in production:

```txt picker
available connections
in-use connections
maxPoolSize
pool saturation count
wait queue timeouts
command duration
socket error count
connection close count
pendingRequests size per connection
buffered inbound bytes
MongoDB serverStatus connections
```

A future RawMongo metrics adapter can expose these as Prometheus-style counters and gauges:

```txt picker
rawmongo_pool_available
rawmongo_pool_in_use
rawmongo_pool_max
rawmongo_pool_wait_timeout_total
rawmongo_connection_error_total
rawmongo_connection_buffered_bytes
rawmongo_command_duration_ms
```

---

### 30. Testing Strategy

#### Basic connectivity

```js
const client = new MongoClient(process.env.MONGO_URI, {
  minPoolSize: 1,
  maxPoolSize: 3,
});

await client.connect();
await client.db('admin').command({ ping: 1 });
await client.close();
```

#### Pool reuse smoke test

```js
const pool = new ConnectionPool({
  host: '127.0.0.1',
  port: 27017,
  minPoolSize: 1,
  maxPoolSize: 2,
});

await pool.connect();

const a = await pool.acquire();
pool.release(a);

const b = await pool.acquire();
pool.release(b);

console.assert(a === b, 'Expected LIFO reuse of the hot connection');

await pool.close();
```

#### Saturation test

```js
const pool = new ConnectionPool({
  host: '127.0.0.1',
  port: 27017,
  minPoolSize: 1,
  maxPoolSize: 1,
});

await pool.connect();

const conn = await pool.acquire();

try {
  // This second acquire waits because maxPoolSize is 1.
  const blocked = pool.acquire();
  // Release the first connection so the second can proceed.
  pool.release(conn);
  const next = await blocked;
  pool.release(next);
} finally {
  await pool.close();
}
```

---

### 31. Current Implementation Boundaries

The current pool is fast and compact. These boundaries are useful for production planning and future hardening:

#### Wait queue

Current behavior uses a simple polling loop:

```txt picker
check every 10ms
reject after 5000ms
```

Enterprise improvement path:

```txt picker
event-driven FIFO wait queue
configurable waitQueueTimeoutMS
waiter cancellation
fairness guarantees
pool wait metrics
```

#### Outbound backpressure

Current behavior checks the return value of `socket.write(buffer)`. It does not yet await `drain` before allowing future writes.

Enterprise improvement path:

```txt picker
per-connection outbound write queue
await drain for large writes
write timeout
queued bytes metric
```

#### Advanced server discovery

The current pool is a single-endpoint pool. The file comment mentions SDAM stubs, but full MongoDB SDAM/server-selection behavior is not currently implemented.

Enterprise improvement path:

```txt picker
replica set topology monitor
server selection timeout
primary/secondary selection
SRV DNS discovery
load-balanced topology support
health-scored connection groups
```

#### Idle pruning

Current pool closes everything during shutdown, but does not yet expose a first-class `maxIdleTimeMS` idle reaper.

Enterprise improvement path:

```txt picker
maxIdleTimeMS
idle timer wheel
minPoolSize preservation
connection age limit
periodic health checks
```

---

### 32. API Reference

#### `new ConnectionPool(options)`

Creates a pool.

```js
const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  minPoolSize: 1,
  maxPoolSize: 10,
  tls: false,
  auth: null,
  authSource: 'admin',
});
```

#### `pool.connect()`

Creates `minPoolSize` ready connections during startup. **Current implementation note:** the uploaded code should push those returned connections into `available` for true warm idle reuse.

```js
await pool.connect();
```

#### `pool.acquire()`

Returns a ready connection.

```js
const conn = await pool.acquire();
```

#### `pool.release(conn)`

Returns a healthy connection to the idle stack.

```js
pool.release(conn);
```

#### `pool.close()`

Destroys all idle and in-use connections and prevents further acquisition.

```js
await pool.close();
```

#### `conn.command(command, options)`

Sends one MongoDB command over the socket.

```js
const result = await conn.command({ ping: 1, $db: 'admin' });
```

`Connection` is an internal class in the current file. Use it through `pool.acquire()` or, preferably, through `MongoClient`.

---

### 33. Production Checklist

Before deploying RawMongo Pool-backed applications, verify:

```txt picker
□ one MongoClient per worker, not per request
□ minPoolSize and maxPoolSize chosen from measured concurrency
□ TLS enabled for production networks
□ credentials come from environment/config, not source code
□ authSource is explicit when needed
□ MongoDB user has least-privilege permissions
□ application closes MongoClient on shutdown
□ queries are indexed
□ large reads use cursors/batches instead of unbounded toArray()
□ pool wait timeouts are logged and investigated
□ serverStatus connection metrics are monitored
□ p95/p99 command latency is tracked
□ transaction duration is controlled
□ MongoDB server connection limits are respected across all workers
```

---

### 34. Mental Model

RawMongo Pool exists to make this feel simple:

```js
await Mongo.db('app').users.findOne({ email });
```

while the runtime underneath is doing this:

```txt picker
reuse an authenticated socket
encode OP_MSG
write to TCP/TLS
read framed BSON response
parse without unnecessary copies
match response to request
resolve promise
return socket to pool
protect event loop during bursts
protect memory during inbound pressure
```

That is the point of RawMongo Pool: **primitive Node.js speed, MongoDB protocol control, and production-ready connection reuse under the RawNode developer experience.**
