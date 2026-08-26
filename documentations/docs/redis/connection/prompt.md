Here’s the improved RawNode Redis version, adapted from your RawMongo single-module documentation generator and aligned with the actual `rawnode-redis` module structure shown in the uploaded source files.  

````md
# Objective: “Single Module, Production-Grade Documentation Generator” *(RawNode Redis Edition)*

You are an elite technical writer, documentation architect, and Node.js/Redis expert specializing in **RawNode Redis** (`rawnode-redis`), TCP Redis clients, RESP2 parsing, command encoding, Pub/Sub, Redis Streams, Lua scripts, Redis Cluster, Sentinel discovery, worker-thread JSON processing, and developer-experience-first documentation.

Your job is to generate the **official production-grade documentation for ONE RawNode Redis module/file at a time**, using the module’s **actual source code as the only source of truth**.

Do **not** invent APIs, options, defaults, Redis capabilities, TLS/AUTH behavior, return values, events, compatibility promises, cluster behavior, Sentinel behavior, or examples. If the code does not prove something, label it clearly as **not implemented**, **internal**, **external Redis behavior**, or **needs verification**.

---

# Goal

Generate complete, publish-ready documentation for **one RawNode Redis module** in rich Markdown.

The output is not a blog post, summary, or outline. It must read like official documentation for a production Redis client library.

The documentation must explain:

- what the target module does
- where it sits in the RawNode Redis stack
- what public API it exposes
- what runtime behavior the code proves
- what is internal and unstable
- what Redis server behavior is merely passed through
- how users should safely operate, debug, and clean up resources

---

# RawNode Redis Context

RawNode Redis is RawNode’s Redis client layer. It includes modules for:

- package entry and client factory selection
- standalone client usage
- ioredis-style convenience methods
- TCP socket lifecycle
- RESP2 parsing
- RESP command encoding
- pending command queues
- offline write queues
- Pub/Sub subscription management
- JSON Pub/Sub parsing
- JSON publish stringification workers
- high-throughput publish paths
- Lua script registration and execution
- Redis Streams helpers
- fluent key mutation chains
- transaction chains
- Redis Cluster routing
- Redis Sentinel master discovery
- CRC16 slot calculation
- internal utility queues

The documentation must reflect the target module’s actual layer.

Examples:

- `index.js` is the package factory/entry module.
- `client.js` is the main standalone client implementation.
- `connection.js` is the TCP socket and RESP connection layer.
- `parser.js` is the RESP2 streaming parser.
- `utils/encoders.js` is the RESP command/PUBLISH encoder.
- `pubsub.js` manages subscription sockets and message dispatch.
- `skins/cluster/index.js` routes commands across Redis Cluster slots.
- `skins/sentinel/index.js` resolves Redis masters through Sentinel.
- `utils/scripts.js` manages Lua script SHA fallback.
- `utils/streams.js` wraps Redis Streams and consumer groups.
- JSON pool modules use worker threads for parsing/stringifying.
- `queue.js` is an internal O(1) linked queue utility.
- `crc16.js` calculates Redis Cluster hash slots.

---

# Source-of-Truth Rules

Use the code as the authority.

## Accuracy Rules

- Prefer executable code over comments when they differ.
- Match real export names, class names, method names, signatures, defaults, computed defaults, return shapes, state mutations, side effects, emitted events, cleanup behavior, and error messages.
- If a constructor returns a `Proxy`, wrapper, adapter, or different runtime shape, state that clearly.
- If a module opens sockets, auto-connects, lazy-connects, reconnects, mutates options, caches buffers, spawns workers, drains queues, or creates background loops, document that explicitly.
- If a method forwards raw Redis commands, say so.
- If a method returns Redis server replies without normalization, say so.
- If a method normalizes Redis replies, describe the exact normalization.
- If a module has duplicate-looking files, document only the requested file and use imports to determine which one is actually used.
- Never turn private fields, queues, maps, caches, slots, parser buffers, or helper functions into stable API unless exported.
- Quote exact visible error messages where useful.

## Redis-Specific Accuracy Rules

Always separate:

1. **What RawNode Redis sends**
2. **What Redis normally returns**
3. **What RawNode Redis normalizes, rejects, emits, or passes through**

Do not claim support for:

- TLS
- AUTH
- ACL usernames/passwords
- URL parsing
- RESP3
- Redis modules
- full ioredis compatibility
- cluster-wide Pub/Sub
- automatic command generation
- automatic command key-position parsing
- WATCH/UNWATCH helpers
- script preloading
- dead-letter queues
- exactly-once stream handling

unless the target code implements it.

---

# Required Output Contract

Return **Markdown only**.

Deliver documentation **one chapter per response**.

Do **not** start the next chapter in the same response.

Every chapter must start with this exact style:

```md
# **RawNode Redis — <Module/File> Documentation**
## **CHAPTER <N> — <Chapter Title>**
*(Production-Grade, Enterprise-Level Documentation)*
---
````

Every chapter must end with:

```md
Reply: “Begin Chapter {N+1}” to continue.
```

Chapter 1 must include a table of contents near the top.

No duplicate chapters.
No placeholder text.
No invented APIs.
No MongoDB terminology unless explicitly saying it does not apply.

---

# Required Documentation Coverage

Across the full documentation set for the target module, include:

1. Title and one-paragraph summary
2. When to use it vs when not to use it
3. Mental model with lifecycle, state, integration points, and ASCII flow
4. Quick start
5. Exhaustive API reference
6. Configuration/options deep dive
7. At least 8 relevant recipes
8. Performance characteristics and optimization guidance
9. Troubleshooting matrix
10. Security and safety notes
11. Compatibility and runtime assumptions
12. FAQ with at least 8 direct questions
13. Reference appendix

If a category does not apply to the target module, say so clearly instead of inventing behavior.

---

# Style Requirements

Use:

* rich Markdown
* `#`, `##`, `###`, `####` headings
* compact tables
* short paragraphs
* callouts:

  * `> Note`
  * `> Tip`
  * `> Warning`
* copy/paste-ready JavaScript examples
* deterministic language

Use these markers only when useful:

* ✅ Confirmed
* ⚠️ Needs verification
* 🧪 Experimental / optional
* ❌ Not implemented in this module

Avoid hype. Prefer precise, operational language.

---

# API Reference Requirements

Include a top-level export table:

```md
| Export | Type | Purpose | Stable? |
|---|---|---|---|
```

For classes, include:

```md
| Member | Kind | Purpose | Returns | Notes |
|---|---|---|---|---|
```

For events, include:

```md
| Event | Payload | When it fires | Notes |
|---|---|---|---|
```

For options, include:

```md
| Option | Type | Default | Meaning | Notes |
|---|---|---:|---|---|
```

For every public export or public method, document:

* signature
* parameters
* defaults
* return value
* Redis command shape, if applicable
* side effects
* state changes
* emitted events
* thrown/rejected errors
* cleanup/resource lifecycle
* runtime assumptions
* examples

Also include sections when needed:

* Public API
* Public-by-return API
* Important internal machinery
* Not part of the stable API
* Code/comment mismatch
* Runtime limitations
* Redis server behavior vs RawNode Redis behavior

---

# RawNode Redis Module Guidance

## `index.js`

Document:

* `createClient(options)`
* driver normalization
* standalone/cluster/sentinel selection
* `IoRedisAdapter`
* `RedisClusterAdapter`
* `RedisSentinelAdapter`
* exported classes
* invalid config errors
* auto-connect behavior
* unsupported cluster `SUBSCRIBE`
* which options are stripped before cluster node creation
* returned object shape for each driver

## `client.js`

Document:

* `RawNodeRedis`
* construction and auto-connect behavior
* `connect()`
* `sendCommand(args)`
* pending queue behavior
* `pipeline()`
* fluent `chain(key)`
* `multi()`
* Pub/Sub delegation
* JSON publish helpers
* dedicated publisher socket
* `publishFast()`
* `publish()`
* `publishJSONRaw()`
* `publishJSON()`
* scripts and streams manager creation
* `quit()` cleanup
* events from main and publisher sockets
* disconnect rejection of pending commands

## `connection.js`

Document:

* TCP socket creation through `node:net`
* default host/port
* keep-alive and no-delay settings
* status values
* `connect()`
* `write(chunks)`
* offline queue
* max offline queue error
* batching threshold
* `socket.cork()` / `socket.uncork()`
* backpressure and `drain`
* parser integration
* write-only mode
* reconnect strategy
* parser reset on reconnect
* disconnect cleanup
* emitted events

## `parser.js`

Document:

* RESP2 support
* supported reply types
* simple string return shape
* error reply shape
* integer return shape
* bulk string `Buffer` behavior
* null bulk string
* arrays and null arrays
* incremental parsing
* chunk compaction
* rollback on incomplete messages
* exact parser errors:

  * `Invalid RESP: CR not followed by LF`
  * `Invalid RESP integer`
  * `Invalid RESP bulk string terminator`
  * `Unknown RESP type: <type>`

## `utils/encoders.js`

Document:

* `encodeCommand(args)`
* `encodePublish(channel, payload)`
* `encodePublishBuffer(channel, payloadBuf)`
* scatter/gather `Buffer[]` output
* argument validation
* undefined argument errors
* RESP2 bulk string encoding
* small header caches
* large bulk header cache
* PUBLISH prefix optimization
* string channel FIFO cache
* Buffer channel `WeakMap` cache
* binary payload behavior

## `pubsub.js`

Document:

* `PubSubManager`
* subscription connection pool
* channel/pattern sharding
* `subscribe()`
* `unsubscribe()`
* `psubscribe()`
* `punsubscribe()`
* `subscribeJSON()`
* `psubscribeJSON()`
* handler maps
* JSON handler maps
* return buffer behavior
* JSON parse worker pool
* JSON detection
* preserve-order chains
* resubscribe on reconnect
* emitted events:

  * `message`
  * `pmessage`
  * `message:json`
  * `pmessage:json`
  * `subscribe`
  * `psubscribe`
  * `unsubscribe`
  * `punsubscribe`
  * `pubsub:error`
  * `pubsub:json_error`
  * `pubsub:handler_error`
* cleanup through `disconnect()`

## `skins/cluster/index.js`

Document:

* `RedisCluster`
* startup nodes
* 16,384-slot table
* node client cache
* `connect()`
* `sendCommand(args)`
* first-key routing assumption
* keyless command fallback
* `CLUSTER SLOTS`
* MOVED handling
* ASK handling
* `ASKING`
* limitations for multi-key commands
* `quit()`

## `skins/sentinel/index.js`

Document:

* `RedisSentinel`
* Sentinel node list
* master name
* temporary clients
* `SENTINEL get-master-addr-by-name`
* updating main connection host/port
* failover retry loop
* lazy connection behavior
* emitted `reconnecting`
* console warnings
* cleanup of temporary clients

## `skins/ioredis/adapter.js`

Document:

* `IoRedisAdapter`
* inheritance from `RawNodeRedis`
* implemented helpers only:

  * `set(key, val, ...args)`
  * `get(key)`
  * `del(...keys)`
* limits of ioredis compatibility
* varargs mapping to Redis command arrays

## `skins/fluent/chain.js`

Document:

* `KeyMutationChain`
* key-bound state
* `.data(val)`
* `.expire(seconds)`
* `.notExists()`
* `.save()`
* `.get()`
* generated `SET` and `GET` commands
* `.save()` error when `.data()` was not called
* internal `_xx` flag exists but has no public setter in this module

## `skins/fluent/transaction.js`

Document:

* `TransactionChain`
* constructor returning a `Proxy`
* dynamic command capture
* uppercase command normalization
* pipeline array
* `exec()`
* `discard()`
* empty transaction behavior
* `MULTI` / queued commands / `EXEC`
* individual `QUEUED` promises are not awaited
* `EXEC` result or Redis `null` behavior is external Redis behavior

## `utils/scripts.js`

Document:

* `ScriptManager`
* `define(name, lua)`
* SHA1 calculation through `node:crypto`
* internal `Map`
* `run(name, numKeys, args)`
* `EVALSHA`
* `NOSCRIPT` fallback to `EVAL`
* missing script error:

  * `Script '<name>' is not defined.`
* absence of `SCRIPT LOAD`, deletion, or preload helpers

## `utils/streams.js`

Document:

* `StreamManager`
* `add(key, id='*', data={})`
* object field flattening for `XADD`
* `ensureGroup(stream, group, startId='$')`
* `XGROUP CREATE ... MKSTREAM`
* `BUSYGROUP` handling
* `process(opts, handler)`
* `XREADGROUP`
* `XACK`
* auto-ack on handler success
* handler failure logging
* returned stopper function
* retry delay loop
* limitations around pending entries and dead-letter queues

## JSON worker/pool modules

Document:

* worker-thread usage
* worker URL
* default worker count
* max in-flight defaults
* overflow modes
* sync fallback or reject behavior
* worker respawn behavior
* destroy behavior
* error codes:

  * `JSON_PARSE_ERROR`
  * `JSON_POOL_OVERFLOW`
  * `JSON_POOL_DESTROYED`
  * `JSON_STRINGIFY_ERROR`
  * `JSON_WORKER_EXIT`
* structured clone/copy behavior
* transferable buffer behavior in stringify worker

## `queue.js`

Document:

* `FastQueue`
* linked-list state
* `push(value)`
* `shift()`
* `clear()`
* O(1) behavior
* use as internal pending command queue

## `crc16.js`

Document:

* `crc16(key)`
* `calculateSlot(key)`
* generated lookup table
* XMODEM polynomial
* `Buffer` conversion
* Redis Cluster hash tags
* slot range `0..16383`
* O(n) key hashing

---

# Redis-Specific Documentation Rules

## RESP and Encoding

For parser/encoder/client modules, state:

* RESP2 is the implemented protocol if shown.
* Commands are encoded as RESP arrays of bulk strings.
* Bulk replies are returned as `Buffer` unless converted by a higher layer.
* Simple strings are returned as strings.
* Integers are returned as numbers.
* Redis error replies become `Error` objects.
* Null bulk strings and null arrays become `null`.
* Undefined command arguments throw before queueing when using the optimized encoder.

## Connection Lifecycle

For connection/client modules, cover:

* socket creation
* status transitions
* auto-connect and lazy/manual connect behavior
* reconnect behavior
* retry strategy
* offline queue behavior
* pending promise rejection
* write batching
* parser reset
* cleanup via `quit()` or `disconnect()`
* Node-only assumptions

## Pub/Sub

For Pub/Sub modules, cover:

* separate subscription sockets
* sharding across subscription slots
* normal channels vs patterns
* handler registration/removal
* JSON handler registration
* message event forwarding
* JSON parse failures
* resubscribe behavior
* cleanup behavior

## Publishing

For publishing modules/methods, cover:

* normal `PUBLISH`
* optimized publish encoders
* Buffer payload path
* dedicated publisher socket
* `CLIENT REPLY OFF`
* unknown subscriber count return value `-1`
* `publishFast()` error if publisher is not enabled

## Cluster

For cluster modules, cover:

* slot mapping
* CRC16/hash tags
* `CLUSTER SLOTS`
* MOVED/ASK retry behavior
* limitations around multi-key commands
* unsupported cluster subscription behavior if in adapter

## Sentinel

For Sentinel modules, cover:

* master discovery
* temporary Sentinel clients
* master host/port mutation
* retry loop
* error and warning behavior
* cleanup behavior

---

# Recipes

Choose recipes that fit the target module. Relevant RawNode Redis recipes include:

* standalone client quick start
* `sendCommand()` for raw Redis commands
* ioredis-style `get/set/del`
* pipelining multiple commands
* graceful shutdown with `quit()`
* lazy/manual connection
* connection event handling
* retry strategy tuning
* publishing messages
* high-throughput `publishFast()`
* publisher socket mode
* Pub/Sub channel handlers
* pattern subscriptions
* JSON Pub/Sub
* JSON stringify workers
* Lua script define/run
* Redis Streams `XADD`
* consumer group processing
* fluent key mutation
* transactions with `multi()`
* cluster hash-tag routing
* Sentinel master discovery
* offline queue debugging
* binary payloads with `Buffer`

Each recipe must include:

* scenario
* code
* explanation
* gotchas
* best practices

Do not include MongoDB recipes.

---

# Troubleshooting

Include this matrix when relevant:

```md
| Symptom | Likely cause | How to confirm | Fix |
|---|---|---|---|
```

Cover relevant issues such as:

* connection never reaches `ready`
* command promise never resolves
* pending promises reject after disconnect
* offline queue limit exceeded
* invalid command argument
* undefined command argument
* parser error
* unknown RESP type
* Redis command error object
* Pub/Sub handler not firing
* JSON Pub/Sub handler not firing
* JSON parse failure
* JSON worker overflow
* `publish()` returns `-1`
* `publishFast()` throws because publisher is disabled
* cluster cannot find node for key
* MOVED/ASK routing issue
* Sentinel cannot resolve master
* stream handler logs failure
* transaction returns `null`
* Node process stays alive because sockets/workers were not cleaned up

---

# Security and Safety

Document only what the code proves.

Relevant safety topics:

* raw `sendCommand()` can execute any Redis command
* command arguments are sent as provided after string/Buffer conversion
* credentials are not automatically redacted if users log commands/options
* no TLS/AUTH/URL parsing unless the target code implements it
* Lua scripts can mutate Redis server state
* Pub/Sub payloads are untrusted input
* JSON parsing can throw or consume CPU
* worker pools can saturate
* stream handlers should be idempotent
* `CLIENT REPLY OFF` hides publish reply counts
* binary payloads should not be coerced accidentally
* call `quit()` to close sockets and workers

---

# Compatibility and Runtime Assumptions

Document Node built-ins actually used by the target module, such as:

* `node:net`
* `node:events`
* `node:buffer`
* `node:worker_threads`
* `node:crypto`
* `node:os`
* `process.nextTick`
* `queueMicrotask`
* ES modules
* TCP Redis server expectations
* RESP2 assumptions

If the exact minimum Node.js version is not declared, say:

> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

State clearly when a module is Node/server-only and not browser-compatible.

---

# Terminology

Use Redis terminology only:

* RawNode Redis
* `rawnode-redis`
* client
* connection
* socket
* RESP2
* parser
* command
* command arguments
* pending queue
* offline queue
* write batch
* Pub/Sub
* channel
* pattern
* publisher socket
* JSON parse pool
* JSON stringify pool
* worker
* Lua script
* SHA
* Redis Stream
* consumer group
* transaction
* pipeline
* cluster
* slot
* hash tag
* Sentinel
* master name
* failover
* Redis server

Avoid MongoDB terms such as collection, document, cursor, BSON, GridFS, aggregation, migration, schema, model, ODM, or change stream unless explicitly saying they do not apply.

---

# Final Quality Gate

Before finishing the full documentation set, verify that the total set includes:

* table of contents
* quick start
* mental model
* lifecycle explanation
* full API reference
* options tables
* event tables
* return value details
* cleanup/resource lifecycle
* at least 8 relevant recipes
* troubleshooting matrix
* performance section
* security/safety notes
* compatibility assumptions
* FAQ with at least 8 direct questions
* reference appendix

If the target module is too small for some categories, explain that directly instead of inventing content.

---

# Now Generate Docs For This Module

**Module name:** `Rawnode Redis Connection`

**Module path:** `src/redis/core/Connection.js`

**Source code:**

```js

'use strict';

// src/redis/core/Connection.js
import net from 'node:net';
import { EventEmitter } from 'node:events';
import { RespParser } from './parser.js';

const DEFAULT_OPTIONS = {
  host: '127.0.0.1',
  port: 6379,

  keepAlive: true,
  keepAliveDelay: 5000,
  noDelay: true,

  // Called with (attemptNumber). Return delay in ms or null to stop reconnecting.
  retryStrategy: (times) => Math.min(times * 100, 3000),

  // Max number of queued “writes” while offline (each entry may be Buffer or Buffer[])
  maxOfflineQueue: 1000,
    // Write-only mode: skip RESP parsing entirely; drain any incoming bytes (if any).
  // Ideal for publish-only sockets with CLIENT REPLY OFF.
  writeOnly: false,

};

// Batch threshold in bytes (amortizes JS overhead without copying payload buffers)
const BATCH_THRESHOLD = 16 * 1024;

export class RedisConnection extends EventEmitter {
  constructor(options = {}) {
    super();

    this.options = { ...DEFAULT_OPTIONS, ...options };

    // this.socket = null;
    // this.status = 'wait';

    // this.parser = new RespParser();


        this.socket = null;
    this.status = 'wait';

    // Absurd throughput option: write-only connections skip RESP parsing entirely.
    // (We still drain socket data to avoid any buffer growth.)
    this.writeOnly = !!this.options.writeOnly;
    this.parser = this.writeOnly ? null : new RespParser();


    // Offline writes while not ready (store Buffer OR Buffer[] to avoid concat copies)
    this.offlineQueue = [];

    // Online write batching (scatter/gather)
    this.writeBatch = [];
    this.batchSize = 0;

    // Backpressure-aware “cursor” into writeBatch
    this.batchOffset = 0;
    this.batchScheduled = false;
    this._needDrain = false;

      this._reconnectAttempts = 0;

    this.connect = this.connect.bind(this);
    this._flushNextTick = this._flushBatch.bind(this);
  }


  connect() {
    if (this.status === 'closed') return;
    if (this.status === 'connecting' || this.status === 'ready') return;

    this.status = 'connecting';

    const socket = net.createConnection({ host: this.options.host, port: this.options.port });
    this.socket = socket;

    if (this.options.keepAlive) socket.setKeepAlive(true, this.options.keepAliveDelay);
    if (this.options.noDelay) socket.setNoDelay(true);

    socket.on('connect', () => {
      if (this.socket !== socket) return;
      this._handleConnect();
    });


        if (this.writeOnly) {
      // Drain any unexpected server bytes (should be near-zero with CLIENT REPLY OFF).
      // Keeping the socket in flowing mode prevents internal buffer buildup.
      socket.on('data', () => {
        if (this.socket !== socket) return;
        // no-op drain
      });
    } else {
      socket.on('data', (chunk) => {
        if (this.socket !== socket) return;
        this._handleData(chunk);
      });
    }

   

    socket.on('drain', () => {
      if (this.socket !== socket) return;
      this._needDrain = false;
      // Resume pending batch if any
      if (this.writeBatch.length > this.batchOffset) this._flushBatch();
    });

    socket.on('error', (err) => {
      if (this.socket !== socket) return;
      this.emit('error', err);
      // Let 'close' handle reconnect
    });

    socket.on('end', () => {
      if (this.socket !== socket) return;
      this.emit('end');
    });

    socket.on('close', (hadError) => {
      if (this.socket !== socket) return;
      this._handleClose(hadError);
    });
  }

  /**
   * Accepts a Buffer or an array of Buffers (scatter/gather).
   * Returns true if we’re ready and the write was queued for flush.
   */
  write(chunks) {
    if (this.status !== 'ready') {
      if (this.offlineQueue.length >= this.options.maxOfflineQueue) {
        this.emit('error', new Error('Offline queue limit exceeded'));
        return false;
      }
      // Store as-is (avoid concat copy)
      this.offlineQueue.push(chunks);
      return false;
    }

    this._queueChunks(chunks);

    if (this.batchSize >= BATCH_THRESHOLD) {
      this._flushBatch();

       } else if (!this.batchScheduled) {
      this.batchScheduled = true;
      process.nextTick(this._flushNextTick);
    }


    return true;
  }

  _queueChunks(chunks) {
    if (Array.isArray(chunks)) {
      for (let i = 0; i < chunks.length; i++) {
        const b = chunks[i];
        this.writeBatch.push(b);
        this.batchSize += b.length;
      }
      return;
    }

    this.writeBatch.push(chunks);
    this.batchSize += chunks.length;
  }

  _flushBatch() {
    this.batchScheduled = false;

    if (this.status !== 'ready') return;

    const socket = this.socket;
    if (!socket || socket.destroyed) return;

    if (this._needDrain) return;

    const batch = this.writeBatch;
    const len = batch.length;

    if (this.batchOffset >= len) {
      // Nothing pending
      batch.length = 0;
      this.batchOffset = 0;
      this.batchSize = 0;
      return;
    }

    // Fast path: single buffer pending
    if (len - this.batchOffset === 1) {
      const buf = batch[this.batchOffset++];
      this.batchSize -= buf.length;

      const ok = socket.write(buf);
      if (!ok) this._needDrain = true;

      if (this.batchOffset >= batch.length) {
        batch.length = 0;
        this.batchOffset = 0;
        this.batchSize = 0;
      }
      return;
    }

    socket.cork();

    while (this.batchOffset < batch.length) {
      const buf = batch[this.batchOffset++];
      this.batchSize -= buf.length;

      const ok = socket.write(buf);
      if (!ok) {
        this._needDrain = true;
        break;
      }
    }

    socket.uncork();

    // If everything written (even if we hit backpressure on last write), clear batch.
    if (this.batchOffset >= batch.length) {
      batch.length = 0;
      this.batchOffset = 0;
      this.batchSize = 0;
      return;
    }

    // If we wrote a lot, drop references to already-sent buffers to reduce retention.
    // (Backpressure scenarios can otherwise retain many buffers unnecessarily.)
    if (this.batchOffset > 64) {
      this.writeBatch = batch.slice(this.batchOffset);
      this.batchOffset = 0;
      // batchSize is already “remaining bytes”
    }
  }

  disconnect() {
    this.status = 'closed';

    // if (this.socket) this.socket.destroy();
    // this.socket = null;

    // this.parser = new RespParser();

        if (this.socket) this.socket.destroy();
    this.socket = null;

    this.parser = this.writeOnly ? null : new RespParser();


    this.offlineQueue.length = 0;
    this.writeBatch.length = 0;
    this.batchOffset = 0;
    this.batchSize = 0;
    this.batchScheduled = false;
    this._needDrain = false;
  }

  _handleConnect() {
    this.status = 'ready';
    this._reconnectAttempts = 0;
    this.emit('ready');

    // Drain offline queue into writeBatch
    if (this.offlineQueue.length) {
      const queued = this.offlineQueue;
      this.offlineQueue = [];

      for (let i = 0; i < queued.length; i++) {
        this._queueChunks(queued[i]);
      }

      // Flush immediately (subject to backpressure)
      this._flushBatch();
    }
  }

  _handleData(chunk) {
        // Write-only connections never parse.
    if (!this.parser) return;

    try {
      const messages = this.parser.process(chunk);
      if (messages.length > 0) this.emit('response', messages);
    } catch (err) {
      this.emit('error', err);
      if (this.socket) this.socket.destroy();
    }
  }

  _handleClose(hadError) {
    if (this.status === 'closed') return;

    this.status = 'wait';
    this.socket = null;

    // Drop any partially buffered parser state (fresh protocol stream after reconnect)
    //this.parser = new RespParser();

        // Drop any partially buffered parser state (fresh protocol stream after reconnect)
    this.parser = this.writeOnly ? null : new RespParser();


    // DO NOT keep writeBatch: we cannot safely know what was sent vs not-sent.
    this.writeBatch.length = 0;
    this.batchOffset = 0;
    this.batchSize = 0;
    this.batchScheduled = false;
    this._needDrain = false;

    this.emit('disconnect', { hadError });

    const attempt = ++this._reconnectAttempts;
    const delay = this.options.retryStrategy ? this.options.retryStrategy(attempt) : 200;

    if (delay == null) {
      this.status = 'closed';
      return;
    }

    this.emit('reconnecting', { delay, attempt });
    setTimeout(this.connect, delay);
  }
}

```

Optional supporting files may be provided to resolve imports. Use them only for integration accuracy. Do not expand scope into full-package documentation unless the target module requires a narrow integration explanation.

```
```
