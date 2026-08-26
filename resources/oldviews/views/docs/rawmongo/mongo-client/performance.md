---
title: Performance Characteristics
description: CHAPTER 5 — Performance Characteristics and Optimization Guidance
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Performance Characteristics
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`MongoClient` performance in RawMongo is shaped less by the class shell itself and more by the runtime it coordinates: `connect()` builds a pool and wires shared ORM state, `executeCommand()` acquires and releases one connection per operation, cursor paths use lazy document decoding, and change streams can become long-lived consumers. One important implementation detail also stands out in the current code: `ConnectionPool.connect()` eagerly creates `minPoolSize` connections, but the shown warm-up path does not visibly place those returned connections into the reusable idle pool. ✅ Confirmed current code path.    

### **1. Practical Performance Model**

For this module, the main cost centers are easy to group.

| Workload shape        | Primary code path                                                 | Main cost driver                                        | What you control                                       |
| --------------------- | ----------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------ |
| Startup               | `client.connect()` → `pool.connect()`                             | number of created connections, handshake, auth, TLS     | `minPoolSize`, credentials, TLS usage                  |
| Steady-state commands | `executeCommand()` → `acquire()` → `conn.command()` → `release()` | pool saturation, network RTT, server latency            | `maxPoolSize`, command concurrency, cleanup discipline |
| Large reads           | cursor initialization + `next()` / `getMore()`                    | batch size, BSON materialization, full-array collection | iteration strategy, `batchSize`                        |
| Long-lived streams    | `watch()` → `ChangeStream`                                        | watch scope, consumer speed, explicit closure           | cluster vs DB vs collection scope, close behavior      |
| Model-heavy hot paths | `connect()` + `Model._collection()`                               | cache invalidation vs cache hits                        | connect once, avoid frequent client swapping           |

At the code level, hot-path operations are mostly constant-time on local state: pool reuse is a `pop()` from `available`, release is a `push()` back into `available`, and model collection-handle lookup becomes a direct cache hit after the first resolution. The expensive parts are connection creation, handshake/auth, server round trips, and accidental materialization of large result sets.  

---

### **2. The Command Hot Path**

Every normal driver operation ultimately runs through one pattern:

```text picker
application code
   -> client.executeCommand(dbName, command, options)
      -> pool.acquire()
      -> conn.command(finalCommand, options)
      -> pool.release(conn)
```

That flow is visible in `MongoClient.executeCommand()`: it throws when no pool exists, acquires a connection, injects `$db`, optionally injects session and transaction fields, executes the command, and releases the connection in `finally`. This means one command uses one pooled connection at a time, and connection reuse is central to throughput. 

#### **2.1 What this means in production**

A single command does not keep a permanent socket for itself. Instead:

* low concurrency benefits from reusing idle connections quickly
* high concurrency is limited by the pool’s creation ceiling
* saturation falls into a polling wait queue instead of an unbounded queue

That is why `maxPoolSize` acts as a real concurrency boundary in the current implementation, not just a recommendation. 

---

### **3. Pool Sizing, Concurrency, and the Warm-Up Quirk**

#### **3.1 Confirmed pool behavior**

`ConnectionPool` normalizes pool sizes with:

* `minPoolSize = Math.max(1, min)`
* `maxPoolSize = Math.max(minPoolSize, max)`

`acquire()` then follows three branches:

1. reuse the newest idle connection with `available.pop()`
2. create a new connection if `inUse.size < maxPoolSize`
3. poll every 10 ms until an idle connection appears, then reject after 5000 ms with `"Connection pool wait queue timeout"` 

#### **3.2 Confirmed warm-up behavior**

`ConnectionPool.connect()` eagerly calls `_createConnection()` `minPoolSize` times and awaits them all. However, the shown `_createConnection()` implementation returns the connection after `await conn.connect()` and does **not** add it to `available` or `inUse`. ✅ Confirmed current code path. That means increasing `minPoolSize` definitely increases startup work, but the provided code does not show those pre-created connections becoming reusable idle connections through the normal pool arrays/sets. 

> **Warning**
> In the current code, `minPoolSize` is not just a startup hint. It increases connection creation work during `connect()`, yet the provided implementation does not visibly insert those warmed connections into the idle pool.

#### **3.3 Throughput implications**

Because `available` is LIFO, the pool prefers recently used idle connections. That is normally good for “hot” sockets and lower per-request overhead. But once all reusable tracked connections are busy and `maxPoolSize` has been reached, the system falls back to the 10 ms polling wait queue. Under bursty workloads, that means apparent latency can jump sharply once the pool is saturated. 

#### **3.4 Recommended sizing pattern**

Use a conservative minimum and a deliberate maximum.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://db.example:27017/app",
  {
    minPoolSize: 1,
    maxPoolSize: 24,
    tls: true
  }
).connect();
```

Use a higher `maxPoolSize` only when you truly have more simultaneous in-flight operations. In this codebase, increasing it changes the number of connections the pool is willing to create concurrently; it does not make any single command faster.  

---

### **4. Socket, Buffering, and Wire-Level Efficiency**

`MongoClient` itself does not expose these knobs directly, but the pool and connection layer define the module’s real transport behavior.

#### **4.1 Connection-side optimizations visible in code**

Each `Connection`:

* uses `net.connect()` or `tls.connect()`
* performs a `hello` handshake before becoming ready
* optionally runs SCRAM-SHA-256 authentication
* enables TCP keep-alive with a 30-second delay
* disables Nagle’s algorithm via `setNoDelay(true)` 

Those choices favor low-latency command exchange and persistent socket reuse over conservative packet coalescing. That is exactly what you want for an application client, but it also means connection creation is meaningful work and should not happen more often than necessary. 

#### **4.2 Confirmed internal defaults that affect observed behavior**

These are **implementation details**, not public `MongoClient` options, but they materially affect runtime behavior:

| Internal behavior               | Current default / value                             |
| ------------------------------- | --------------------------------------------------- |
| initial max message size guard  | `64 * 1024 * 1024` bytes until updated from `hello` |
| max messages processed per tick | `256`                                               |
| inbound high watermark          | `16 * 1024 * 1024` bytes                            |
| inbound low watermark           | `8 * 1024 * 1024` bytes                             |
| socket keep-alive delay         | `30000` ms                                          |
| pool wait timeout               | `5000` ms                                           |
| wait-queue polling interval     | `10` ms                                             |

The connection also updates `_maxMessageSizeBytes` from the server’s `hello` response when available. ✅ Confirmed.  

#### **4.3 Zero-copy read path**

The connection reader keeps inbound data in a chunk queue instead of repeatedly concatenating buffers. When a requested range spans chunks, it returns an iovec-style structure `{ __iovec: 1, parts, length }` and defers coalescing until a consumer truly needs contiguous bytes, such as BSON deserialization. That reduces copying pressure in the protocol path. 

#### **4.4 Cleanup on failure**

When a connection is destroyed, it:

* rejects every pending request
* clears `pendingRequests`
* releases buffered inbound state
* destroys the socket
* emits `close`

That is important for both memory health and tail-latency recovery after network failures. Buffered inbound data is not retained after close/error in the current implementation. 

---

### **5. Cursor Memory Behavior and Iteration Strategy**

The best MongoClient optimization for large result sets is often not pool-related at all. It is **how you consume cursors**.

#### **5.1 Lazy document materialization**

`AbstractCursor.next()` does not assume documents are already plain objects. If a batch entry is a `Buffer`, it deserializes it on demand. If it is an iovec view, it first coalesces just that document and then deserializes it. This means cursor consumers pay BSON materialization cost per returned document, not necessarily for the whole batch up front. 

#### **5.2 Batch release for GC friendliness**

After a batch is fully consumed, `AbstractCursor.next()` replaces the batch with `[]` and resets `_batchIndex` to `0`. The code comment explicitly says this is to help garbage collection on huge batches. ✅ Confirmed. 

#### **5.3 Default batch sizing in the shown cursor paths**

Two visible defaults matter:

* `AggregationCursor._buildAggCommand()` uses `cursor: { batchSize: cmdOptions.batchSize || 1000 }`
* `_getMore()` uses `batchSize: this.options.batchSize || 1000`  

That means the cursor layer already has a meaningful default batch size, but you can still reduce memory spikes by setting a smaller `batchSize` when the documents are large or when you want smoother incremental processing.

#### **5.4 Recommended consumption pattern**

Prefer async iteration over eager array materialization for large workloads.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/admin").connect();

try {
  const cursor = client.db("admin").aggregate(
    [{ $currentOp: {} }],
    { batchSize: 100 }
  );

  for await (const doc of cursor) {
    console.log(doc);
  }
} finally {
  await client.close();
}
```

This stays aligned with the lazy decode path and avoids forcing the entire result set into one application array. `Db.aggregate()` returns an `AggregationCursor` over `${databaseName}.1`, and the cursor path supports async iteration directly.   

> **Tip**
> `toArray()` is convenient, but it is the wrong default for large or unbounded result sets. The cursor implementation explicitly supports `for await...of` and incremental consumption. 

---

### **6. Change Streams: Scope, Consumption Mode, and Cost**

`MongoClient.watch()` creates a `ChangeStream`, but the heavy behavior is in `change_stream.js`.

#### **6.1 Evented mode is active, not passive**

The `ChangeStream` constructor listens for `"newListener"`, and when the first `"change"` listener is added it immediately initializes the underlying cursor and starts `_streamEvents()`. So attaching a `"change"` listener is a real activation step, not just subscription metadata. 

#### **6.2 Iterator mode is lazy**

If you do not attach a `"change"` listener, iterator calls such as `next()`, `hasNext()`, and `for await...of` initialize the cursor lazily when first used. That makes iterator mode easier to control in backpressure-sensitive consumers. `resumeToken` is updated from `change._id` after each delivered change. 

#### **6.3 Scope matters**

When the parent is a `MongoClient`, `_initCursor()` forces:

* `$changeStream.allChangesForCluster = true`
* namespace `admin.1`

By scope alone, this is the broadest watch form shown in the provided code. If you only need one database or one collection, `db.watch(...)` or `collection.watch(...)` is the more targeted path.  

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();
const stream = client.db("app").watch();

stream.on("change", (change) => {
  console.log(change._id);
});

// later
await stream.close();
await client.close();
```

#### **6.4 Performance guidance for streams**

Use evented mode for continuously running observers. Use iterator mode when you need checkpointing, controlled pacing, or explicit stop conditions. In both cases, call `close()` explicitly; the stream closes its underlying cursor if present and emits `"close"`. 

---

### **7. ORM Bridge, Cache Invalidation, and Hot Collection Resolution**

`MongoClient.connect()` is also a performance-sensitive cross-layer operation because it rewires shared higher-level state.

After the pool connects, `MongoClient.connect()` calls `Model.setClient(this)` and `Mongo.setClient(this)`, then sets the default DB on both layers. `Model.setClient()` bumps `Model._clientEpoch`, and `Model._collection()` caches the resolved `Collection` per subclass using the active client, db name, collection name, and epoch. That cache exists specifically to avoid repeated `db()/collection()` resolution in hot paths.  

The practical consequence is simple:

* **connect once and reuse** for model-heavy applications
* avoid frequent client swaps when performance matters
* treat repeated `connect()` calls as cache-invalidating events, not cheap no-ops

A cache hit here does not eliminate network work, but it does remove repeated handle-resolution overhead from ORM-heavy code paths. 

---

### **8. Resource Teardown and Steady-State Health**

Performance is not only about speed. It is also about whether the process stays healthy over time.

#### **8.1 What `client.close()` does**

`MongoClient.close()` only checks `this.s.pool` and delegates to `pool.close()`. The pool then marks itself closed, destroys all tracked `available` and `inUse` connections, empties `available`, and clears `inUse`.  

#### **8.2 What `client.close()` does not visibly do**

In the shown code, `client.close()` does **not**:

* end sessions
* close change streams
* close cursors
* unwind `Model` / `Mongo` shared wiring

Those have separate lifecycle methods. `ClientSession.endSession()` is fire-and-forget, and `ChangeStream.close()` / cursor `close()` are separate resource-ownership paths.   

#### **8.3 Graceful shutdown pattern**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();
const session = client.startSession();
const stream = client.db("app").watch();

try {
  // app work
} finally {
  await stream.close();
  session.endSession();   // fire-and-forget by design
  await client.close();
}
```

This order matches the code’s ownership model more closely than relying on `client.close()` alone.   

---

### **9. Optimization Checklist**

| Goal                 | Prefer                                                        | Avoid                                        |
| -------------------- | ------------------------------------------------------------- | -------------------------------------------- |
| lower startup cost   | `minPoolSize` as small as practical                           | large minimums without a measured need       |
| better concurrency   | tune `maxPoolSize` to simultaneous in-flight work             | assuming more pool size always helps         |
| lower read memory    | async iteration + explicit `batchSize`                        | `toArray()` on huge result sets              |
| efficient watchers   | DB/collection watch for narrow scope                          | cluster watch for single-namespace needs     |
| faster ORM hot paths | one connected client reused across the app                    | repeated client swaps that invalidate caches |
| healthier shutdown   | explicit stream/cursor/session cleanup, then `client.close()` | assuming `client.close()` closes everything  |

> **Note**
> The current code already includes several performance-oriented internals—LIFO idle reuse, zero-copy chunk handling, lazy BSON decode, and collection-handle caching—but those benefits are easiest to realize when application code also stays incremental and explicit about resource ownership.    

---

### **10. Summary**

`MongoClient` performance in RawMongo is primarily a story about **pool behavior, decode strategy, watch scope, and lifecycle discipline**.

The strongest code-backed takeaways are:

* every command depends on pooled acquire/execute/release flow
* pool saturation falls into a 10 ms polling wait queue with a 5-second timeout
* cursor paths are optimized for lazy per-document decode and batch release
* `client.watch()` is the broadest change-stream scope shown in the code
* model-heavy code benefits from collection-handle caching, but client swaps invalidate it
* startup cost grows with `minPoolSize`, and the current warm-up path does not visibly insert those pre-created connections into the reusable idle pool     

That last point is especially important: in this implementation, the fastest `MongoClient` usage pattern is not “warm everything aggressively.” It is **connect once, size carefully, iterate incrementally, scope watchers narrowly, and close non-client resources explicitly**.

