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

**Module name:** `Rawnode Redis Client`

**Module path:** `src/redis/client.js`

**Source code:**

```js
'use strict';

// src/redis/client.js

import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';

import { RedisConnection } from './core/connection.js';
// import { encodeCommand } from './utils/encoders.js';
import { encodeCommand, encodePublish, encodePublishBuffer } from './utils/encoders.js';

import { KeyMutationChain } from './skins/fluent/chain.js';
import { PubSubManager } from './core/pubsub.js';
import { FastQueue } from './utils/queue.js'; // <--- IMPORT THIS
// ... existing imports
import { ScriptManager } from './utils/scripts.js'; // <--- Import
import { TransactionChain } from './skins/fluent/transaction.js'; // <--- Import
import { StreamManager } from './utils/streams.js'; // <--- Import
import { JsonStringifyPool } from './utils/json-stringify-pool.js';

// Prebuilt RESP2: *3\r\n$6\r\nCLIENT\r\n$5\r\nREPLY\r\n$3\r\nOFF\r\n
// Using a single Buffer avoids extra encode work on reconnect.
const CMD_CLIENT_REPLY_OFF = Buffer.from('*3\r\n$6\r\nCLIENT\r\n$5\r\nREPLY\r\n$3\r\nOFF\r\n');



export class RawNodeRedis extends EventEmitter {
   constructor(options = {}) {
    super();
    this.options = options;
    this.connection = new RedisConnection(options);



        // Optional publish-only connection (absurd throughput mode).
    // Uses CLIENT REPLY OFF (by default) to avoid reply traffic + any pendingQueue pressure.
    const pub = (options.publisher && typeof options.publisher === 'object') ? options.publisher : null;

    this._publisherEnabled = !!(pub && pub.enabled);
    this._publisherUseForPublish = !!(pub && pub.useForPublish);
    this._publisherReplyOff = pub ? (pub.replyOff !== false) : true;

    this.publisher = null;
    if (this._publisherEnabled) {
      

            const pubOpts = { ...options };
      if (pub && pub.maxOfflineQueue != null) pubOpts.maxOfflineQueue = pub.maxOfflineQueue;

      // Publisher socket is intentionally write-only: no replies, no RESP parser, no allocations for parsing.
      // (Still drains any bytes defensively.)
      pubOpts.writeOnly = (pub && pub.writeOnly === false) ? false : true;

      this.publisher = new RedisConnection(pubOpts);

    }


    // REPLACE ARRAY WITH FAST QUEUE
    this.pendingQueue = new FastQueue();


	// Initialize Script Manager
    this.scripts = new ScriptManager(this); // <--- Add this
	this.streams = new StreamManager(this); // <--- Add this


      // Optional worker-thread JSON stringify for publishJSON() (huge payloads won’t block the event loop)
    const json = (options.json && typeof options.json === 'object') ? options.json : null;
    const js = (json && typeof json.stringify === 'object') ? json.stringify : null;

    this._jsonStringifyEnabled = !!(js && js.enabled);
    this._jsonStringifyMode = (js && js.mode) || 'auto'; // 'auto' | 'always' | 'never'

    // Auto-heuristics (cheap): decide when to offload WITHOUT actually stringifying.
    this._jsonStringifyThresholdBytes = Math.max(0, (js && js.thresholdBytes) || (64 * 1024));
    this._jsonStringifyArrayThreshold = Math.max(64, (js && js.arrayThreshold) || 4096);
    this._jsonStringifyObjectKeyThreshold = Math.max(16, (js && js.objectKeyThreshold) || 1024);

    // Pool tuning
    this._jsonStringifyWorkers = js && js.workers;
    this._jsonStringifyMaxInFlight = Math.max(128, (js && js.maxInFlight) || 4096);

    // 'sync' preserves behavior under pressure; 'reject' makes it “never block” (but can fail publishes).
    this._jsonStringifyOverflow = (js && js.overflow) || 'sync';

    this._jsonStringifyPool = null;

    this.pubsub = new PubSubManager(options, (event, ...args) => {
      this.emit(event, ...args);
    });

    this._init();
  }


    /**
   * Explicit connect() is useful for lazyConnect/autoConnect:false clients.
   */
  connect() {
    // this.connection.connect();
        // Default behavior preserved: auto-connect unless explicitly disabled.
    if (this.options.autoConnect !== false && this.options.lazyConnect !== true) {
      this.connection.connect();
    }

    return this;
  }



  /**
   * Starts a new Transaction block.
   * @returns {TransactionChain}
   */
  multi() {
    return new TransactionChain(this);
  }
  _init() {
    this.connection.on('ready', () => this.emit('ready'));
    this.connection.on('reconnecting', (info) => this.emit('reconnecting', info));
    this.connection.on('end', () => this.emit('end'));

        const hardFail = (err) => {
      this._rejectAllPending(err);
      if (this.listenerCount('error') > 0) this.emit('error', err);
    };

    this.connection.on('error', hardFail);


        // Optional publisher socket (fire-and-forget publish path)
    if (this.publisher) {
      this.publisher.on('ready', () => {
        if (this._publisherReplyOff) {
          // Must be first thing we write on a new connection.
          this.publisher.write(CMD_CLIENT_REPLY_OFF);
        }
        this.emit('publisher:ready');
      });

      this.publisher.on('reconnecting', (info) => this.emit('publisher:reconnecting', info));
      this.publisher.on('end', () => this.emit('publisher:end'));
      this.publisher.on('disconnect', ({ hadError }) => this.emit('publisher:disconnect', { hadError }));

      // Do NOT reject main pendingQueue on publisher errors (publisher has no pendingQueue by design)
      this.publisher.on('error', (err) => {
        if (this.listenerCount('publisher:error') > 0) this.emit('publisher:error', err);
        else if (this.listenerCount('error') > 0) this.emit('error', err);
      });

      this.publisher.connect();
    }


    // New: if the socket drops, in-flight commands cannot be trusted (reject them).
    this.connection.on('disconnect', ({ hadError }) => {
      const err = new Error(`Redis connection lost${hadError ? ' (hadError=true)' : ''}`);
      err.code = 'REDIS_DISCONNECT';
      hardFail(err);
    });


   

    this.connection.on('response', (results) => {
      results.forEach((result) => {
        // FastQueue.shift() is O(1)
        const promiseHandler = this.pendingQueue.shift();

        if (!promiseHandler) return;

        if (result instanceof Error) {
          promiseHandler.reject(result);
        } else {
          promiseHandler.resolve(result);
        }
      });
    });

    // this.connection.connect();
        // Default behavior preserved: auto-connect unless explicitly disabled.
    if (this.options.autoConnect !== false && this.options.lazyConnect !== true) {
      this.connection.connect();
    }

  }

    _rejectAllPending(err) {
    // Drain and reject everything currently awaiting replies
    let node = this.pendingQueue.head;
    while (node) {
      node.value.reject(err);
      node = node.next;
    }
    this.pendingQueue.clear();
  }

    _getJsonStringifyPool() {
    let pool = this._jsonStringifyPool;
    if (pool) return pool;

    pool = new JsonStringifyPool({
      workers: this._jsonStringifyWorkers,
      maxInFlight: this._jsonStringifyMaxInFlight,
      overflow: this._jsonStringifyOverflow,
    });

    this._jsonStringifyPool = pool;
    return pool;
  }

  _countOwnKeysUpTo(obj, limit) {
    let n = 0;
    for (const k in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, k)) {
        n++;
        if (n >= limit) return n;
      }
    }
    return n;
  }

  _shouldOffloadJsonStringify(value) {
    const mode = this._jsonStringifyMode;
    if (mode === 'never') return false;
    if (mode === 'always') return true;

    // auto mode heuristics
    if (value == null) return false;

    const t = typeof value;

    if (t === 'string') {
      return Buffer.byteLength(value, 'utf8') >= this._jsonStringifyThresholdBytes;
    }
    if (t === 'number' || t === 'boolean') return false;

    // Buffers / TypedArrays / ArrayBuffers: JSON.stringify can be massive
    if (Buffer.isBuffer(value)) {
      return value.byteLength >= this._jsonStringifyThresholdBytes;
    }
    if (value instanceof ArrayBuffer) {
      return value.byteLength >= this._jsonStringifyThresholdBytes;
    }
    if (ArrayBuffer.isView(value)) {
      return value.byteLength >= this._jsonStringifyThresholdBytes;
    }

    if (Array.isArray(value)) {
      return value.length >= this._jsonStringifyArrayThreshold;
    }

    // Plain objects: stop counting early
    if (t === 'object') {
      return this._countOwnKeysUpTo(value, this._jsonStringifyObjectKeyThreshold) >= this._jsonStringifyObjectKeyThreshold;
    }

    // symbol/function/etc.
    return false;
  }


 _sendEncoded(parts) {
  return new Promise((resolve, reject) => {
    this.pendingQueue.push({ resolve, reject });
    this.connection.write(parts);
  });
}

sendCommand(args) {
  let encoded;
  try {
    // Encode FIRST so we never enqueue a pending resolver for a command that can’t be encoded.
    encoded = encodeCommand(args);
  } catch (err) {
    return Promise.reject(err);
  }

  return this._sendEncoded(encoded);
}


  /**
   * Ultra-fast pipeline: encodes many commands, queues N promise handlers,
   * and writes ONE big scatter/gather buffer list.
   *
   * Usage:
   *   const p = client.pipeline();
   *   p.add(['SET','a','1']).add(['GET','a']);
   *   const [ok, val] = await p.exec();
   */
  pipeline() {
    const client = this;
    return {
      _cmds: [],
      add(cmd) {
        this._cmds.push(cmd);
        return this;
      },
      clear() {
        this._cmds.length = 0;
        return this;
      },
      exec() {
        if (this._cmds.length === 0) return Promise.resolve([]);

        // Encode all first so we fail fast without enqueuing handlers
        const encodedList = new Array(this._cmds.length);
        let totalParts = 0;

        try {
          for (let i = 0; i < this._cmds.length; i++) {
            const enc = encodeCommand(this._cmds[i]);
            encodedList[i] = enc;
            totalParts += enc.length;
          }
        } catch (err) {
          return Promise.reject(err);
        }

        const flatParts = new Array(totalParts);
        const promises = new Array(this._cmds.length);

        let p = 0;
        for (let i = 0; i < encodedList.length; i++) {
          const parts = encodedList[i];

          promises[i] = new Promise((resolve, reject) => {
            client.pendingQueue.push({ resolve, reject });
          });

          for (let j = 0; j < parts.length; j++) {
            flatParts[p++] = parts[j];
          }
        }

        // Single write call (scatter/gather), connection does cork/writev batching
        client.connection.write(flatParts);

        // reset pipeline
        this._cmds.length = 0;

        return Promise.all(promises);
      }
    };
  }


  

  // ... (Rest of the class: chain, subscribe, publish, quit remain unchanged) ...
  chain(key) {
    return new KeyMutationChain(this, key);
  }

   subscribe(channels, handler) {
    return this.pubsub.subscribe(channels, handler);
  }

  unsubscribe(channels) {
    return this.pubsub.unsubscribe(channels);
  }

  psubscribe(patterns, handler) {
    return this.pubsub.psubscribe(patterns, handler);
  }

  punsubscribe(patterns) {
    return this.pubsub.punsubscribe(patterns);
  }

  subscribeJSON(channels, handler) {
    return this.pubsub.subscribeJSON(channels, handler);
  }

  psubscribeJSON(patterns, handler) {
    return this.pubsub.psubscribeJSON(patterns, handler);
  }

  /**
   * Fire-and-forget publish on a dedicated publisher socket (if enabled).
   * Returns boolean from socket batching (true = not backpressured).
   *
   * IMPORTANT: This is only safe on a dedicated connection because the main connection
   * must keep strict reply alignment with pendingQueue.
   */
  publishFast(channel, message) {
    if (!this.publisher) {
      throw new Error('publishFast() requires options.publisher.enabled = true');
    }

    const parts = Buffer.isBuffer(message)
      ? encodePublishBuffer(channel, message)
      : encodePublish(channel, message);

    return this.publisher.write(parts);
  }

  publish(channel, message) {
    // Optional: route publish() through publisher socket for maximum throughput.
    // With CLIENT REPLY OFF, Redis will not send subscriber count replies, so we return -1 (unknown).
    if (this._publisherUseForPublish && this.publisher) {
      try {
        this.publishFast(channel, message);
        return Promise.resolve(-1);
      } catch (err) {
        return Promise.reject(err);
      }
    }

    let parts;
    try {
      parts = Buffer.isBuffer(message)
        ? encodePublishBuffer(channel, message)
        : encodePublish(channel, message);
    } catch (err) {
      return Promise.reject(err);
    }

    return this._sendEncoded(parts);
  }

   /**
   * Fastest path: you already have JSON as a string or UTF-8 Buffer.
   * Zero stringify work. Zero worker overhead.
   */
 publishJSONRaw(channel, json) {
  return this.publish(channel, json);
}


  /**
   * JSON publish with optional worker-thread stringify for huge payloads.
   *
   * Enable via:
   *   createClient({ json: { stringify: { enabled: true, ... } } })
   *
   * Per-call override:
   *   publishJSON('ch', obj, { offload: true })  // force worker
   *   publishJSON('ch', obj, { offload: false }) // force main thread
   */
 async publishJSON(channel, value, opts = {}) {
  const { disableOffload = false, thresholdBytes = this._jsonStringifyThresholdBytes } = opts || {};

  // If stringify offload is disabled or not available, sync stringify
  if (!this._jsonStringifyEnabled || disableOffload || !this._jsonStringifyPool) {
    const message = JSON.stringify(value);
    if (message === undefined) throw new TypeError('publishJSON(): value is not JSON-serializable');
    return this.publish(channel, message);
  }

  // If small enough, do sync stringify (faster than worker overhead)
  if (!this._shouldOffloadJsonStringify(value, thresholdBytes)) {
    const message = JSON.stringify(value);
    if (message === undefined) throw new TypeError('publishJSON(): value is not JSON-serializable');
    return this.publish(channel, message);
  }

  // Large payload: offload to worker threads
  try {
    const buf = await this._jsonStringifyPool.stringifyToBuffer(value);
    // Buffer payload => hits encodePublishBuffer() => maximum throughput
    return this.publish(channel, buf);
  } catch (err) {
    // If worker fails for any reason, fallback to sync stringify
    const message = JSON.stringify(value);
    if (message === undefined) throw new TypeError('publishJSON(): value is not JSON-serializable');
    return this.publish(channel, message);
  }
}


  async quit() {
    try {
      await this.sendCommand(['QUIT']);
    } finally {
      if (this.publisher) {
        this.publisher.disconnect();
        this.publisher = null;
      }

      this.connection.disconnect();
      this.pubsub.disconnect();

      if (this._jsonStringifyPool) {
        try { this._jsonStringifyPool.destroy(); } catch {}
        this._jsonStringifyPool = null;
      }
    }
  }



}

```

Optional supporting files may be provided to resolve imports. Use them only for integration accuracy. Do not expand scope into full-package documentation unless the target module requires a narrow integration explanation.

```
```
