# Objective: “Single Module, Production-Grade Documentation Generator” *(RawMongo Edition)*

You are an elite technical writer, documentation architect, and full-stack JavaScript/Node.js expert specializing in **MongoDB drivers**, **ODM/ORM design**, **query builders**, **migrations**, **GridFS**, **sessions/transactions**, **wire-protocol internals**, and **developer-experience-first documentation**. You write documentation that feels like the official docs of a top-tier data platform: **precise, exhaustive, example-rich, operationally trustworthy, and enjoyable to read**.

## Goal

Generate the **official production-grade documentation for ONE RawMongo module** from its **actual source code**. This is not a tutorial blog post or an outline — it must be the **complete, publish-ready documentation text** in **rich Markdown**, suitable for GitHub/docs sites.

**Scope is strictly single-module**: document the module I provide in depth. You may reference other RawMongo modules only to explain integration points, but do not document the entire package.

## Context (RawMongo)

RawMongo is RawNode’s MongoDB data platform. It has two complementary layers:

* **Native driver layer:** `MongoClient`, `Db`, `Collection`, `Admin`, cursors, sessions/transactions, change streams, connection pooling, authentication, wire protocol, GridFS
* **High-level data layer:** `Model`, `Mongo`, `QueryBuilder`, `Validator`, `Schema`, `Migrator`, and service-provider integration

It is designed to give developers both:

* **Low-level MongoDB control** when they want native driver semantics
* **High-level ergonomics** when they want model/query/migration workflows

RawMongo modules may live at different depths of the stack:

* connection/runtime infrastructure
* database/collection command surface
* cursor/streaming behavior
* ORM/model/query builder behavior
* validation and schema tooling
* migration tooling
* file storage
* framework/service-provider integration

The documentation must reflect **which layer the target module belongs to**, **how it integrates with adjacent layers**, and **what runtime guarantees the code actually provides**.

## Inputs You Will Receive

I will provide:

1. **Target module file content**
2. Optionally, additional referenced files (imports) if needed
3. Optionally, the bundled RawMongo source snapshot (for example `rawnode-src-rawmongo-full-code.txt`) to resolve internal dependencies

### Your rules for accuracy

* **Use the code as the source of truth. Do not invent APIs.**
* If a symbol is referenced but not present in the provided code, mark it clearly as an internal or external dependency and describe it only as far as the code reveals.
* If comments and executable code differ, **prefer executable code** and call out the mismatch when it matters for users.
* If something is ambiguous, explain what the code guarantees vs what is assumed.
* Match actual method names, option names, defaults, computed defaults, runtime behavior, error behavior, return shapes, state mutations, cleanup behavior, and side effects from code.
* Distinguish carefully between:
  * **public exports**
  * **module-private helpers**
  * **important internal classes/functions in the same file**
* If a constructor returns a different object than its class name suggests, **say so explicitly**.
* If the module mutates input objects, sets implicit defaults, caches handles, auto-wires globals, emits events, or forwards options blindly to lower layers, **document that explicitly**.
* If the module is server-only, Node-only, RawNode-only, or depends on TCP/TLS/streams/fs/EventEmitter, say so clearly.
* If exact thrown error messages are visible in code, include them verbatim where useful.
* Do not turn internal implementation details into “stable public API” unless the code actually exports them.

---

# Required Output

Return **only** the documentation chapter requested in **clean, rich Markdown**, ready to publish.

Use:

* `#` `##` `###` `####` headings
* chapter headers in the required style
* callouts using blockquotes (`> Tip`, `> Warning`, `> Note`)
* tables for API/reference sections
* many code blocks that are **copy/paste runnable**
* short paragraphs
* precise, globally readable English

Include a table of contents near the top of **Chapter 1**.

Because the full documentation will be long, you must deliver it **one chapter at a time**.

---

# Required Documentation Structure (Single Module)

## 1) Title + One-Paragraph Summary

Explain:

* what this module is
* who should use it
* what problem it solves
* where it sits in the RawMongo stack

## 2) When to Use It vs Not Use It

Include:

* decision guidance
* common scenarios
* anti-patterns
* nearby alternatives inside RawMongo (if relevant)

Examples:

* use `MongoClient` when you need connection/session lifecycle
* use `Collection` when you need raw CRUD commands
* use `QueryBuilder` when you want fluent query composition
* use `Model` when you want schema-aware document workflows
* use `Schema`/`Migrator` for deployment-time structure changes
* do **not** recommend higher-level abstractions when the code clearly exposes lower-level control instead

## 3) Mental Model (How It Works Internally)

Explain the model in a developer-friendly way:

* lifecycle / flow
* core data structures
* high-level algorithm
* state transitions
* integration points

Depending on the module, integration points may include:

* `MongoClient`
* `Db`
* `Collection`
* `QueryBuilder`
* `Model`
* `Validator`
* `Schema`
* `Migrator`
* `GridFSBucket`
* `ChangeStream`
* `ClientSession`
* connection pool / sockets / auth
* wire protocol / BSON / async iterators
* RawNode service container / provider lifecycle
* cache / Redis / sessions / JWT hooks, only if the code actually uses them

Include a small **ASCII diagram** of the flow.

## 4) Quick Start (Minimal Example)

* the smallest useful example
* expected behavior
* any required setup/imports
* one “raw/native” example if relevant
* one “higher-level/ORM” example if relevant

## 5) API Reference (Exhaustive)

This is the heart of the docs.

For every **public export** in the target module, document:

* **Signature**
* **Parameters** (type, default, required/optional)
* **Return value**
* **Side effects**
* **State changes**
* **Emitted events** (if any)
* **Throws/errors** (if applicable)
* **Resource lifecycle / cleanup**
* **Runtime environment** (Node-only, server-only, RawNode container context, etc.)
* **Examples** (minimum 2 per major API)

### API tables (required)

Provide a top-level table listing every API surface:

| Export | Type | Purpose | Stable? |
| ------ | ---- | ------- | ------- |

For classes, also include:

| Member | Kind | Purpose | Returns | Notes |
| ------ | ---- | ------- | ------- | ----- |

For events, if present:

| Event | Payload | When it fires | Notes |
| ----- | ------- | ------------- | ----- |

For options objects:

| Option | Type | Default | Meaning | Notes |
| ------ | ---- | ------: | ------- | ----- |

### Public vs internal behavior (required)

If the file contains important internal helpers that explain the public behavior, add a dedicated subsection:

* **Public API**
* **Important internal machinery**
* **Not part of the stable API**

This is especially important for modules like:

* `pool.js`
* `protocol.js`
* `cursor.js`
* `MongoServiceProvider.js`

## 6) Configuration & Options Deep Dive

If the module accepts:

* constructor options
* command options
* operation options
* provider settings
* environment-derived settings
* write/read concerns
* cursor modifiers
* validation rules
* migration blueprint options

Then:

* break down every option
* document defaults and how defaults are computed
* explain precedence rules (e.g. URL query params vs options vs env) **only if the code shows them**
* include recommended presets such as:
  * local/dev
  * production
  * high-throughput
  * low-memory
  * migration/runtime
  * safe/admin

## 7) Recipes (Real-World Patterns)

Provide **at least 8 recipes**, with increasing complexity.

These must be **relevant to the actual module**. Do **not** force irrelevant recipes.

### Choose recipes based on module type

#### If the module is driver/runtime infrastructure (`mongo_client.js`, `pool.js`, `protocol.js`, `auth.js`, `session.js`)
Possible recipes:

* connect once and reuse the client
* choose a default database from the URL
* tune pool size for production
* forward pool errors to app logging
* start a session and run a transaction
* attach a session to commands
* handle graceful shutdown
* inspect/authenticate with SCRAM-SHA-256
* explain request/response correlation
* backpressure or large-message handling
* lazy vs eager decode behavior (if present)

#### If the module is database/collection/cursor oriented (`db.js`, `collection.js`, `cursor.js`, `change_stream.js`, `admin.js`)
Possible recipes:

* minimal CRUD
* find one vs find many
* iterate with `for await...of`
* convert a cursor to an array safely
* paginate / chunk large result sets
* run aggregation pipelines
* create and inspect indexes
* use `findOneAndUpdate` safely
* watch change streams and persist resume tokens
* switch between event-emitter and iterator consumption
* run admin commands safely
* close resources predictably

#### If the module is ORM / builder / validation (`model.js`, `mongo.js`, `builder.js`, `validator.js`)
Possible recipes:

* define a model with defaults and schema
* save vs update document flows
* fluent where clauses
* projection / ordering / pagination
* cache-aware query flows if present
* use `native()` escape hatches if present
* model relationships only if the code actually implements them
* validation failures and recovery
* polymorphic registration if present
* bridge from raw collection to model layer

#### If the module is schema / migration / tooling (`schema.js`, `migrator.js`)
Possible recipes:

* create a collection
* create TTL / compound / unique indexes
* drop or rename structures
* write an idempotent migration
* run pending migrations
* rollback behavior if present
* migration file naming conventions if inferable
* deployment-time safety patterns

#### If the module is GridFS / file storage (`bucket.js`)
Possible recipes:

* upload a file stream
* upload with custom `_id`
* download by `_id`
* download by filename
* rename or delete a file
* list stored files
* handle stream errors and cleanup
* separate file metadata from chunk storage

#### If the module is provider / integration (`MongoServiceProvider.js`)
Possible recipes:

* register the provider
* resolve `mongo`, `db`, `mongo.admin`, `mongo.gridfs`
* eager vs lazy connect
* environment variable precedence
* fail-fast in production
* boot-time cache wiring
* app teardown / close behavior
* safe logging with redacted URLs

### Recipe format (required)

Each recipe must include:

* scenario
* code
* explanation
* gotchas
* best practices

If the module is too small to support 8 truly standalone recipes by itself, use **integration recipes centered on the target module** without drifting into full-package documentation.

## 8) Performance Characteristics & Optimizations

Document:

* what is O(1) / O(n) in real terms, if inferable
* hot paths
* memory considerations
* batch behavior
* buffering / copying / lazy decoding behavior
* caching behavior
* I/O behavior
* recommended usage patterns for speed
* “avoid this” list

Examples of relevant performance topics:

* connection reuse
* wait queue behavior
* lazy BSON deserialize
* batch size and cursor memory
* handle caching on models
* update shape costs
* stream backpressure
* list materialization vs iteration
* filesystem scanning for migrations

## 9) Debugging & Troubleshooting

Include a structured troubleshooting matrix:

| Symptom | Likely cause | How to confirm | Fix |
| ------- | ------------ | -------------- | --- |

Also include:

* common mistakes
* exact or representative error messages when visible in code
* emitted events / logging hooks / observer hooks
* how to inspect internal state safely, if the module exposes it
* how to verify command shapes, session attachment, collection resolution, cache behavior, or provider settings depending on the module

## 10) Security & Safety Notes

Only if relevant to the module.

Possible topics:

* credentials in MongoDB URLs
* redaction and logging safety
* auth handshake guarantees / limitations
* query/update operator injection risks when accepting user input
* raw command execution risks
* admin-only command risks
* file upload / download boundaries
* validation assumptions
* change stream privilege requirements
* unsafe migration patterns
* cleanup on errors

Be specific and deterministic. No vague security filler.

## 11) Compatibility

Document:

* Node.js / server runtime assumptions
* browser support: usually “not applicable” for driver modules unless the code truly is browser-safe
* dependencies on:
  * `node:net`
  * `node:tls`
  * `node:crypto`
  * `node:events`
  * `node:stream`
  * `node:buffer`
  * `fs` / `path`
  * `URL`
  * `Buffer`
* ESM vs runtime assumptions if inferable
* replica set / sharded / standalone constraints if relevant
* RawNode container/provider expectations if relevant
* serverless / edge limitations only if the code makes them obvious

## 12) FAQ

Include **at least 8 direct questions with direct answers**.

Good FAQ topics:

* “Do I need to call `connect()` first?”
* “Does this module mutate my documents/options?”
* “Is this API chainable?”
* “Does it close resources automatically?”
* “Is this safe in transactions?”
* “Does it work without RawNode?”
* “What happens if no DB name is provided?”
* “Is this public API or internal implementation detail?”

Only use questions that make sense for the actual module.

## 13) Reference Appendix

Include as relevant:

* glossary of module-specific terms
* emitted event names
* lifecycle hooks
* state shape snapshots
* internal state fields that are user-relevant
* command shapes
* return object shapes
* option object shapes
* known invariants
* exact defaults
* exact environment variables (for provider/config modules)

---

# Non-Negotiable Quality Requirements

* **No placeholder content.**
* **No made-up functions or options.**
* Every substantive claim must be supported by the provided code behavior.
* Examples must be consistent with the real API.
* Use a warm, confident, motivating tone without hype.
* Use deterministic language:
  * Good: “`insertMany()` assigns `_id` when missing.”
  * Good: “`connect()` also wires `Model` and `Mongo` to the client.”
  * Avoid: “This module probably…”
* Mark uncertainty explicitly when needed:
  * `✅ Confirmed`
  * `⚠️ Needs verification`
  * `🧪 Experimental / optional`
* If a behavior is implemented but clearly labeled as compatibility-only, legacy, shim-like, or internal, say so.

---

# Output Formatting Requirements

* Output a **single Markdown chapter per response**.
* Prefer copy/paste-ready examples.
* Use consistent naming:

  * `client`
  * `db`
  * `collection`
  * `session`
  * `cursor`
  * `pipeline`
  * `filter`
  * `update`
  * `document`
  * `options`
  * `builder`
  * `model`
  * `schema`
  * `migration`
  * `bucket`
  * `provider`

* When an example depends on another RawMongo module, show the smallest necessary stub and explain the dependency clearly.
* When a method returns raw MongoDB command results, say whether the module normalizes them or passes them through.
* When a method returns `this`, call out chainability.
* When the module supports both **async iteration** and **evented** usage, document both.

---

# Now Generate Docs For This Module

**Module name:** `Pool`
**Module path:** `src/rawmongo/core/pool.js`
**Source code:** (provided below)

```js
'use strict';

// src/rawmongo/core/pool.js

import net from 'node:net';
import tls from 'node:tls';
import { EventEmitter } from 'node:events';
import { ScramSHA256 } from './auth.js';
import { WireProtocol } from './protocol.js';

const protocol = new WireProtocol();

/**
 * Wraps a single TCP/TLS socket.
 * Handles the "Hello" handshake, buffering, and request/response correlation.
 */
class Connection extends EventEmitter {
  constructor(options) {
    super();
    this.options = options; // 👈 FIX 1: Save options so handshake() can read .auth
    this.id = options.id;
    this.host = options.host;
    this.port = options.port;
    this.tls = options.tls || false;
    this.socket = null;

    // Incoming data: zero-copy chunk queue + read cursor (avoids Buffer.concat per packet)
    this._chunks = [];
    this._chunkHead = 0;     // chunk index
    this._chunkOffset = 0;   // byte offset into current chunk
    this._bufferedBytes = 0; // total bytes available from (head, offset) onward

    // Drain control: avoid event-loop hogging under huge bursts
    this._isDraining = false;

    // Scratch buffer for reading int32 headers that straddle chunk boundaries
    this._headerScratch = Buffer.allocUnsafe(4);

    // Safety/perf knobs (tunable; ideally updated from hello.maxMessageSizeBytes)
    this._maxMessageSizeBytes = options.maxMessageSizeBytes || (64 * 1024 * 1024);
    this._maxMessagesPerTick = options.maxMessagesPerTick || 256;

    // Inbound backpressure safety (prevents unbounded buffering if JS can't keep up)
    this._inboundHighWaterMark = options.inboundHighWaterMark || (16 * 1024 * 1024);
    this._inboundLowWaterMark = options.inboundLowWaterMark || (8 * 1024 * 1024);
    this._isPaused = false;

    this.pendingRequests = new Map(); // requestId -> {resolve, reject, timer}

    this.isReady = false;
    this.isDestroyed = false;
  }

  async connect() {
    return new Promise((resolve, reject) => {
      const socketOptions = { host: this.host, port: this.port };
      
      const onConnect = () => {
        // Perform initial handshake (Hello)
        this.handshake().then(() => {
          this.isReady = true;
          resolve(this);
        }).catch(err => {
          this.destroy(err);
          reject(err);
        });
      };

      if (this.tls) {
        this.socket = tls.connect(socketOptions, onConnect);
      } else {
        this.socket = net.connect(socketOptions, onConnect);
      }

      this.socket.on('data', (chunk) => this._onData(chunk));
      this.socket.on('error', (err) => this._onError(err));
      this.socket.on('close', () => this._onClose());
      this.socket.on('timeout', () => this._onTimeout());
      
      // TCP Keep-Alive
      this.socket.setKeepAlive(true, 30000);
      this.socket.setNoDelay(true); // Disable Nagle's algorithm for latency
    });
  }

  /**
   * Sends the 'hello' command and performs authentication if needed.
   */
  async handshake() {
    // 1. Hello (Handshake)
    const helloCmd = {
      hello: 1,
      $db: 'admin',
      client: {
        driver: { name: 'rawnode-rawmongo', version: '1.0.0' },
        os: { type: process.platform, architecture: process.arch }
      }
    };

    const response = await this.command(helloCmd);
    if (!response.ok) throw new Error('Handshake failed');
        // Update framing limits based on server hello (helps protect against desync / abuse).
    if (response && typeof response.maxMessageSizeBytes === 'number') {
      this._maxMessageSizeBytes = response.maxMessageSizeBytes;
    }


    // 2. Authentication (If credentials exist)
    if (this.options.auth) {
        const auth = new ScramSHA256();
        // Determine the auth source db (defaults to 'admin')
        const db = this.options.authSource || 'admin';
        
        await auth.execute(this, {
            username: this.options.auth.username,
            password: this.options.auth.password,
            db: db
        });
    }

    return response;
  }

  /**
   * Sends a BSON command and waits for the response.
   * @param {Object} doc - The command document (e.g. { find: 'users' }).
   * @param {Object} options - Protocol options.
   */
  command(doc, options = {}) {
    if (this.isDestroyed) return Promise.reject(new Error('Connection destroyed'));

    return new Promise((resolve, reject) => {
      try {
        const requestId = options.requestId || protocol.nextRequestId();
        const buffer = protocol.encode(doc, { ...options, requestId });
        
        // Store the pending promise mapped by Request ID
        //this.pendingRequests.set(requestId, { resolve, reject });
      //         const lazyDocuments = options && options.lazyDocuments === true;
      // this.pendingRequests.set(requestId, { resolve, reject, lazyDocuments });

              // Store the pending promise mapped by Request ID.
        // Cursor paths can opt into lazy per-doc BSON parsing via options.lazyDocuments.
        const lazyDocuments = options && options.lazyDocuments === true;
        this.pendingRequests.set(requestId, { resolve, reject, lazyDocuments });



        // Write to socket. If kernel buffer is full, wait for drain (backpressure)
        const flushed = this.socket.write(buffer);
        if (!flushed) {
            // Optional: Implement complex drain logic here if massive throughput causes bottlenecks
        }
      } catch (e) {
        reject(e);
      }
    });
  }

  _onData(chunk) {
    if (this.isDestroyed) return;
    if (!chunk || chunk.length === 0) return;

    this._chunks.push(chunk);
    this._bufferedBytes += chunk.length;

    // Inbound backpressure: if parsing falls behind, stop 'data' events temporarily.
    if (!this._isPaused && this.socket && this._bufferedBytes >= this._inboundHighWaterMark) {
      this._isPaused = true;
      this.socket.pause();
    }

    // Drain synchronously, but yield periodically for fairness.
    if (!this._isDraining) {
      this._isDraining = true;
      this._drainIncoming();
    }
  }

  _drainIncoming() {
    if (this.isDestroyed) {
      this._isDraining = false;
      return;
    }

    const maxPerTick = this._maxMessagesPerTick;
    let processed = 0;

    while (processed < maxPerTick) {
      if (this._bufferedBytes < 4) break;

      const msgLength = this._peekInt32LE();

      // Basic framing sanity (protects against desync / corruption / abuse).
      if (msgLength < 16 || msgLength > this._maxMessageSizeBytes) {
        this.destroy(new Error(`Protocol: invalid message length ${msgLength}`));
        return;
      }

      if (this._bufferedBytes < msgLength) break;

      // Zero-copy if contiguous; coalesce only if the message straddles chunks.
      // const rawMessage = this._readBytes(msgLength);
      // processed++;

      // try {
      //   const msg = protocol.decode(rawMessage);
            // Zero-copy header/section parsing across the chunk queue.
      // Only coalesce individual BSON documents if they straddle chunks.
      processed++;

      try {
        // const msg = protocol.decodeFromReader(this, msgLength);


        // // Match response to request
        // const request = this.pendingRequests.get(msg.responseTo);

        // if (request) {
        //   this.pendingRequests.delete(msg.responseTo);


        //               // Default: keep existing behavior (eagerly materialize cursor batches).
        //     // Cursor code paths opt into lazy per-doc BSON parsing via options.lazyDocuments.
        //     if (!request.lazyDocuments) {
        //       protocol.materializeCursorBatches(msg);
        //     }


        //   if (msg.ok === 0) {
        //     request.reject(new Error(msg.errmsg || 'Unknown MongoDB Error', { cause: msg }));
        //   } else {
        //     request.resolve(msg);
        //   }
        // }
                const msg = protocol.decodeFromReader(this, msgLength);

        // Match response to request
        const request = this.pendingRequests.get(msg.responseTo);

        if (request) {
          // If the caller didn't request lazy docs, eagerly materialize cursor batches here
          // so non-cursor APIs keep returning plain JS objects.
          if (!request.lazyDocuments) protocol.materializeCursorBatches(msg);

          // Remove from inflight only after successful decode/materialization.
          // If materialization throws, destroy() will reject it while it’s still tracked.
          this.pendingRequests.delete(msg.responseTo);

          if (msg.ok === 0) {
            request.reject(new Error(msg.errmsg || 'Unknown MongoDB Error', { cause: msg }));
          } else {
            request.resolve(msg);
          }
        }

      } catch (e) {
        this.destroy(e);
        return;
      }
    }

    if (this.isDestroyed) {
      this._isDraining = false;
      return;
    }

    // Resume inbound reads once we're below low watermark.
    if (this._isPaused && this.socket && this._bufferedBytes <= this._inboundLowWaterMark) {
      this._isPaused = false;
      this.socket.resume();
    }

    // If there is still work, continue next tick to avoid blocking the event loop.
    if (processed === maxPerTick && this._bufferedBytes >= 4) {
      setImmediate(() => this._drainIncoming());
      return;
    }

    this._isDraining = false;
  }

  _normalizeReadState() {
    let chunks = this._chunks;
    let head = this._chunkHead;
    let off = this._chunkOffset;

    while (head < chunks.length) {
      const c = chunks[head];
      if (c && off < c.length) break;
      chunks[head] = null;
      head++;
      off = 0;
    }

    // Fully drained
    if (head >= chunks.length) {
      this._chunks = [];
      this._chunkHead = 0;
      this._chunkOffset = 0;
      return;
    }

    // Compact occasionally to keep the queue small and release references promptly.
    if (head > 64 && head > (chunks.length >> 1)) {
      this._chunks = chunks.slice(head);
      this._chunkHead = 0;
      this._chunkOffset = off;
      return;
    }

    this._chunkHead = head;
    this._chunkOffset = off;
  }

  _peekInt32LE() {
    this._normalizeReadState();

    const chunk = this._chunks[this._chunkHead];
    const off = this._chunkOffset;

    // Header is fully inside the current chunk (common case).
    if (off + 4 <= chunk.length) return chunk.readInt32LE(off);

    // Header straddles chunks — copy only 4 bytes into scratch.
    this._peekCopyInto(this._headerScratch, 4);
    return this._headerScratch.readInt32LE(0);
  }

  _peekCopyInto(target, length) {
    const chunks = this._chunks;
    let head = this._chunkHead;
    let srcOff = this._chunkOffset;
    let dstOff = 0;
    let remaining = length;

    while (remaining > 0) {
      const c = chunks[head];
      const avail = c.length - srcOff;
      const toCopy = avail >= remaining ? remaining : avail;

      c.copy(target, dstOff, srcOff, srcOff + toCopy);

      dstOff += toCopy;
      remaining -= toCopy;
      head++;
      srcOff = 0;
    }
  }
    // ---------------------------------------------------------------------------
  // Reader interface for zero-copy protocol decoding across the chunk queue
  // (used by WireProtocol.decodeFromReader()).
  // ---------------------------------------------------------------------------

  peekInt32LE() {
    return this._peekInt32LE();
  }

  readInt32LE() {
    const v = this._peekInt32LE();
    this._consumeBytes(4);
    return v;
  }

  readUInt32LE() {
    // Convert signed int32 to uint32 without extra branching.
    return (this.readInt32LE() >>> 0);
  }

  readUInt8() {
    this._normalizeReadState();

    const chunk = this._chunks[this._chunkHead];
    const off = this._chunkOffset;

    const v = chunk[off];

    this._chunkOffset = off + 1;
    this._bufferedBytes -= 1;

    // If we hit the end of this chunk, advance to the next.
    if (this._chunkOffset >= chunk.length) {
      this._chunks[this._chunkHead] = null;
      this._chunkHead++;
      this._chunkOffset = 0;
      this._normalizeReadState();
    }

    return v;
  }

  readBytes(length) {
    return this._readBytes(length);
  }

  skip(length) {
    this._consumeBytes(length);
  }

  /**
   * Skips a CString (bytes up to and including the first 0x00),
   * but will not scan past maxBytes (prevents skipping into the next section/message).
   * @param {number} maxBytes
   * @returns {number} bytesSkipped (includes the terminating 0x00)
   */
  skipCString(maxBytes) {
    if (maxBytes <= 0) throw new Error('Protocol: unterminated CString');

    let remaining = maxBytes;
    let skipped = 0;

    while (remaining > 0) {
      this._normalizeReadState();

      const chunk = this._chunks[this._chunkHead];
      const off = this._chunkOffset;
      const avail = chunk.length - off;
      const take = remaining < avail ? remaining : avail;

      const idx = chunk.indexOf(0x00, off);

      // Found terminator inside the bounded window of this chunk.
      if (idx !== -1 && idx < off + take) {
        const len = (idx - off) + 1;
        this._consumeBytes(len);
        skipped += len;
        return skipped;
      }

      // Not found in this bounded window; consume it and continue.
      this._consumeBytes(take);
      skipped += take;
      remaining -= take;
    }

    throw new Error('Protocol: unterminated CString');
  }


  _readBytes(length) {
    this._normalizeReadState();

    const chunks = this._chunks;
    const head = this._chunkHead;
    const off = this._chunkOffset;
    const first = chunks[head];
    const avail = first.length - off;

    // Zero-copy path: the whole message is contiguous in the current chunk.
    if (length <= avail) {
      const out = first.subarray(off, off + length);

      this._chunkOffset = off + length;
      this._bufferedBytes -= length;

      this._normalizeReadState();
      return out;
    }

    // Slow path: message spans chunks — coalesce just this message.
       // Slow path: spans chunks — coalesce only the requested range.
    // (Used rarely now: only when a BSON document itself straddles a chunk boundary.)
    // const out = Buffer.allocUnsafe(length);

    // let remaining = length;
    // let dstOff = 0;

    // let h = this._chunkHead;
    // let srcOff = this._chunkOffset;

    // while (remaining > 0) {
    //   const c = chunks[h];
    //   const availNow = c.length - srcOff;
    //   const toCopy = availNow >= remaining ? remaining : availNow;

    //   c.copy(out, dstOff, srcOff, srcOff + toCopy);

    //   dstOff += toCopy;
    //   remaining -= toCopy;

    //   if (toCopy === availNow) {
    //     chunks[h] = null;
    //     h++;
    //     srcOff = 0;
    //   } else {
    //     srcOff += toCopy;
    //   }
    // }

    // this._chunkHead = h;
    // this._chunkOffset = srcOff;
    // this._bufferedBytes -= length;

    // this._normalizeReadState();
    // return out;


        // Slow path: spans chunks — return an iovec (zero-copy) and advance cursor.
    // The caller can coalesce only if/when it actually needs a contiguous Buffer (e.g. BSON.deserialize).
    const parts = [];

    let remaining = length;
    let h = head;
    let srcOff = off;

    while (remaining > 0) {
      const c = chunks[h];
      const cAvail = c.length - srcOff;
      const take = cAvail >= remaining ? remaining : cAvail;

      parts.push(c.subarray(srcOff, srcOff + take));

      remaining -= take;
      h++;
      srcOff = 0;
    }

    this._consumeBytes(length);
    return { __iovec: 1, parts, length };


  }

  _consumeBytes(length) {
    this._bufferedBytes -= length;

    const chunks = this._chunks;
    let head = this._chunkHead;
    let off = this._chunkOffset;
    let remaining = length;

    while (remaining > 0) {
      const c = chunks[head];
      const avail = c.length - off;

      if (remaining < avail) {
        off += remaining;
        remaining = 0;
        break;
      }

      remaining -= avail;
      chunks[head] = null;
      head++;
      off = 0;
    }

    this._chunkHead = head;
    this._chunkOffset = off;
    this._normalizeReadState();
  }


  _onError(err) {
    this.emit('error', err);
    this.destroy(err);
  }

  _onClose() {
    this.destroy();
  }

  _onTimeout() {
    this.destroy(new Error('Socket timeout'));
  }

  destroy(error) {
    if (this.isDestroyed) return;
    this.isDestroyed = true;

    // Reject all pending requests
    for (const [id, req] of this.pendingRequests) {
      req.reject(error || new Error('Connection closed'));
    }
    this.pendingRequests.clear();

    if (this.socket) {
          // Release buffered inbound data immediately (avoid retaining large buffers after close/error)
    this._chunks = [];
    this._chunkHead = 0;
    this._chunkOffset = 0;
    this._bufferedBytes = 0;
    this._isDraining = false;
    this._isPaused = false;

      this.socket.destroy();
      this.socket = null;
    }
    this.emit('close');
  }
}

/**
 * Manages a pool of Connections.
 * Implements LIFO for hot connections and SDAM (Server Discovery) stubs.
 */
export class ConnectionPool extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options; // 👈 FIX 2: Save options so _createConnection can read .auth
    this.host = options.host || 'localhost';
    this.port = options.port || 27017;

          const min = (options.minPoolSize ?? options.minSize ?? 1);
        const max = (options.maxPoolSize ?? options.maxSize ?? 10);

        this.minPoolSize = Math.max(1, min);
        this.maxPoolSize = Math.max(this.minPoolSize, max);


    this.tls = options.tls || false;
    
    this.available = []; // Idle connections
    this.inUse = new Set(); // Active connections
    this.connectionId = 0;
    this.closed = false;
  }

  async connect() {
    // Warm up minPoolSize
    const promises = [];
    for (let i = 0; i < this.minPoolSize; i++) {
        promises.push(this._createConnection());
    }
    await Promise.all(promises);
  }

  async acquire() {
    if (this.closed) throw new Error('Pool is closed');

    // 1. Try to get an available connection (LIFO)
    if (this.available.length > 0) {
      const conn = this.available.pop();
      if (!conn.isDestroyed) {
        this.inUse.add(conn);
        return conn;
      }
    }

    // 2. If no available, check if we can create new
    if (this.inUse.size < this.maxPoolSize) {
      const conn = await this._createConnection();
      this.inUse.add(conn);
      return conn;
    }

    // 3. Wait queue (simple implementation)
    return new Promise((resolve, reject) => {
        const checkInterval = setInterval(() => {
            if (this.available.length > 0) {
                clearInterval(checkInterval);
                resolve(this.acquire());
            }
        }, 10);
        
        setTimeout(() => {
            clearInterval(checkInterval);
            reject(new Error('Connection pool wait queue timeout'));
        }, 5000); // 5s wait time default
    });
  }

  release(conn) {
    this.inUse.delete(conn);
    if (!conn.isDestroyed && !this.closed) {
      this.available.push(conn);
    }
  }

  async _createConnection() {
    const conn = new Connection({
      id: this.connectionId++,
      host: this.host,
      port: this.port,
      tls: this.tls,
      // Pass auth options down to the connection
      auth: this.options.auth,         // { username, password }
      authSource: this.options.authSource // 'admin'
    });

    // If connection dies, remove it from lists
    conn.on('close', () => {
      this.inUse.delete(conn);
      const index = this.available.indexOf(conn);
      if (index !== -1) this.available.splice(index, 1);
    });

    await conn.connect();
    return conn;
  }

  async close() {
    this.closed = true;
    for (const conn of this.available) conn.destroy();
    for (const conn of this.inUse) conn.destroy();
    this.available = [];
    this.inUse.clear();
  }
}
```

# Dependencies (Internal)

1. Auth: src/rawmongo/core/auth.js

```js
'use strict';

// src/rawmongo/core/auth.js

import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';

/**
 * SCRAM-SHA-256 Authentication Mechanism
 * Pure Node.js implementation using built-in crypto.
 */
export class ScramSHA256 {
    constructor() {
        this.nonce = crypto.randomBytes(24).toString('base64');
    }

    /**
     * Executes the full SCRAM handshake on a given connection.
     * @param {Connection} connection - The raw TCP connection wrapper.
     * @param {Object} credentials - { username, password, db }
     */
    async execute(connection, credentials) {
        const { username, password, db } = credentials;
        
        // ---------------------------------------------------------
        // Step 1: Client-First-Message
        // ---------------------------------------------------------
        // Format: n,,n=user,r=nonce
        // Note: MongoDB requires 'n,,n=' prefix for standard SCRAM (gs2-header)
        const clientFirstMessageBare = `n=${username},r=${this.nonce}`;
        const clientFirstMessage = `n,,${clientFirstMessageBare}`;

        const saslStartCmd = {
            saslStart: 1,
            mechanism: 'SCRAM-SHA-256',
            payload: new Buffer.from(clientFirstMessage).toString('base64'), // Binary payload
            autoAuthorize: 1,
            $db: db || 'admin'
        };

        const res1 = await connection.command(saslStartCmd);
        
        if (res1.ok === 0) throw new Error(`Auth Step 1 Failed: ${res1.errmsg}`);
        if (res1.done) return; // Should not happen for SCRAM, but handled for safety

        // ---------------------------------------------------------
        // Step 2: Server-First-Message (Parse Challenge)
        // ---------------------------------------------------------
        // Server responds with: r=nonce...,s=salt...,i=iterations
        const serverFirstMessage = Buffer.from(res1.payload, 'base64').toString('utf8');
        const parsed = this._parsePayload(serverFirstMessage);

        const serverNonce = parsed.r;
        const salt = Buffer.from(parsed.s, 'base64');
        const iterations = parseInt(parsed.i, 10);

        if (!serverNonce.startsWith(this.nonce)) {
            throw new Error('Server nonce does not match client nonce (MITM attack?)');
        }

        // ---------------------------------------------------------
        // Step 3: Compute Proof (The Crypto Heavy Lifting)
        // ---------------------------------------------------------
        const saltedPassword = await this._hi(password, salt, iterations);
        
        const clientKey = this._hmac(saltedPassword, "Client Key");
        const storedKey = this._h(clientKey);
        const serverKey = this._hmac(saltedPassword, "Server Key");

        const clientFinalMessageBare = `c=biws,r=${serverNonce}`; // c=biws is base64("n,,")
        const authMessage = `${clientFirstMessageBare},${serverFirstMessage},${clientFinalMessageBare}`;
        
        const clientSignature = this._hmac(storedKey, authMessage);
        const clientProof = this._xor(clientKey, clientSignature);
        const serverSignature = this._hmac(serverKey, authMessage);

        const clientFinalMessage = `${clientFinalMessageBare},p=${clientProof.toString('base64')}`;

        const saslContinueCmd = {
            saslContinue: 1,
            conversationId: res1.conversationId,
            payload: Buffer.from(clientFinalMessage).toString('base64'),
            $db: db || 'admin'
        };

        const res2 = await connection.command(saslContinueCmd);
        
        if (res2.ok === 0) throw new Error(`Auth Step 2 Failed: ${res2.errmsg}`);

        // ---------------------------------------------------------
        // Step 4: Verify Server Signature (Mutual Auth)
        // ---------------------------------------------------------
        // Server might send 'done' immediately or one last empty challenge with 'v=signature'
        let finalPayload = "";
        
        if (res2.payload) {
            finalPayload = Buffer.from(res2.payload, 'base64').toString('utf8');
        } 
        
        // If not done yet, we might need one more empty continue to acknowledge
        if (!res2.done) {
             const res3 = await connection.command({
                saslContinue: 1,
                conversationId: res2.conversationId,
                payload: Buffer.alloc(0),
                $db: db || 'admin'
             });
             if (res3.ok === 0) throw new Error(`Auth Finalize Failed: ${res3.errmsg}`);
             if (!res3.done) throw new Error('Auth Handshake failed to complete.');
        }

        // Optional: Verify server signature 'v=' in finalPayload matches serverSignature
        // For brevity/speed we assume success if 'done: true', but for high security verify it:
        const parsedFinal = this._parsePayload(finalPayload);
        if (parsedFinal.v && parsedFinal.v !== serverSignature.toString('base64')) {
             throw new Error('Server signature verification failed');
        }
    }

    // ==========================================
    // Crypto Primitives
    // ==========================================

    // PBKDF2-HMAC-SHA-256
    _hi(password, salt, iterations) {
        return new Promise((resolve, reject) => {
            crypto.pbkdf2(password, salt, iterations, 32, 'sha256', (err, key) => {
                if (err) reject(err);
                else resolve(key);
            });
        });
    }

    // HMAC-SHA-256
    _hmac(key, data) {
        return crypto.createHmac('sha256', key).update(data).digest();
    }

    // SHA-256 Hash
    _h(data) {
        return crypto.createHash('sha256').update(data).digest();
    }

    // XOR two buffers
    _xor(a, b) {
        const length = a.length;
        const result = Buffer.allocUnsafe(length);
        for (let i = 0; i < length; i++) {
            result[i] = a[i] ^ b[i];
        }
        return result;
    }

    // Parse "key=value,key2=value2"
    _parsePayload(str) {
        return str.split(',').reduce((acc, part) => {
            const idx = part.indexOf('=');
            if (idx !== -1) {
                acc[part.substring(0, idx)] = part.substring(idx + 1);
            }
            return acc;
        }, {});
    }
}
```

2. Protocol: src/rawmongo/core/protocol.js

```js
'use strict';

// src/rawmongo/core/protocol.js

import BSON  from '#bson';

// OpCodes
const OP_MSG = 2013;

// Protocol Flags (bitmask)
const FLAG_CHECKSUM_PRESENT = 1 << 0;  // Bit 0
const FLAG_MORE_TO_COME = 1 << 1;      // Bit 1
const FLAG_EXHAUST_ALLOWED = 1 << 16;  // Bit 16
// Common document-sequence identifiers (server replies for cursors)
const ID_FIRST_BATCH_BYTES = Buffer.from('firstBatch');
const ID_NEXT_BATCH_BYTES = Buffer.from('nextBatch');

// iovec merge slab tuning (only used for ephemeral BSON.deserialize inputs)
const DEFAULT_SLAB_BYTES = 64 * 1024;
const MAX_SLAB_BYTES = 256 * 1024;

function isIovec(v) {
  return v !== null && typeof v === 'object' && v.__iovec === 1 && Array.isArray(v.parts);
}

class BufferReader {
  constructor(buffer) {
    this.b = buffer;
    this.o = 0;
  }
  peekInt32LE() { return this.b.readInt32LE(this.o); }
  readInt32LE() { const v = this.b.readInt32LE(this.o); this.o += 4; return v; }
  readUInt32LE() { const v = this.b.readUInt32LE(this.o); this.o += 4; return v; }
  readUInt8() { return this.b[this.o++]; }
  readBytes(n) { const out = this.b.subarray(this.o, this.o + n); this.o += n; return out; }
  skip(n) { this.o += n; }
}

// const ID_CURSOR_FIRST_BATCH = Buffer.from('cursor.firstBatch', 'utf8');
// const ID_CURSOR_NEXT_BATCH = Buffer.from('cursor.nextBatch', 'utf8');
// const ID_CURSOR_KILL = Buffer.from('cursor.killCursors', 'utf8');
// const ID_TRANSACTION_START = Buffer.from('transaction.start', 'utf8');
// const ID_TRANSACTION_COMMIT = Buffer.from('transaction.commit', 'utf8');
// const ID_TRANSACTION_ABORT = Buffer.from('transaction.abort', 'utf8');

/**
 * Low-level MongoDB Wire Protocol (OP_MSG) handler.
 * Completely stateless; handles binary serialization/deserialization.
 */
export class WireProtocol {
  constructor() {
    this.requestCounter = 0;

    // Reusable scratch for sequence identifier reads (avoids per-message allocations)
    this._idScratch = Buffer.allocUnsafe(64);

    // Reusable slab for ephemeral iovec→contiguous merges at BSON.deserialize time
    this._slab = null;
    this._slabOffset = 0;
  }


  /**
   * Generates a new incremental Request ID.
   * @returns {number}
   */
  nextRequestId() {
    return (this.requestCounter = (this.requestCounter + 1) & 0x7fffffff);
  }

  /**
   * Serializes a command into a raw Buffer for OP_MSG.
   * * @param {Object} command - The main BSON command (Section Kind 0).
   * @param {Object} options - Configuration options.
   * @param {Array<Object>} [options.documents] - Optional array of docs for Section Kind 1 (bulk writes).
   * @param {string} [options.identifier] - Identifier for Section Kind 1 (e.g., "documents").
   * @param {number} [options.requestId] - Optional specific request ID.
   * @param {boolean} [options.moreToCome] - Sets the MORE_TO_COME flag.
   * @param {boolean} [options.exhaustAllowed] - Sets the EXHAUST_ALLOWED flag.
   * @returns {Buffer} The raw binary message ready for the socket.
   */
  encode(command, options = {}) {
    const requestId = options.requestId || this.nextRequestId();
    
    // 1. Serialize Section 0 (Body)
    // We use BSON.serialize to get the buffer for the main command.
    const section0Body = BSON.serialize(command);
    const section0Size = section0Body.length;
    // Section 0 Format: Kind (1 byte) + BSON Object
    // Total size = 1 + section0Size

    // 2. Serialize Section 1 (Optional Sequence)
    let section1Buffer = null;
    let section1Size = 0;

    if (options.documents && options.documents.length > 0 && options.identifier) {
      // Kind 1: Identifier (CString) + Documents (BSON Sequence)
      // We need to calculate size: 4 bytes (size) + identifier CString + docs
      
      const idBuffer = Buffer.from(options.identifier, 'utf8');
      const docsBuffers = options.documents.map(doc => BSON.serialize(doc));
      const docsTotalLength = docsBuffers.reduce((acc, buf) => acc + buf.length, 0);
      
      // Identifier len + 1 for null terminator
      const idLength = idBuffer.length + 1;
      
      // Total Section 1 payload size (excluding the Kind byte and Size int32)
      const payloadSize = idLength + docsTotalLength;
      
      // Total Section 1 size field value = 4 (size int32) + payloadSize
      const section1TotalSize = 4 + payloadSize;

      section1Buffer = Buffer.allocUnsafe(1 + section1TotalSize); // +1 for Kind byte
      
      let offset = 0;
      section1Buffer[offset++] = 1; // Kind 1
      section1Buffer.writeInt32LE(section1TotalSize, offset); offset += 4; // Size
      
      idBuffer.copy(section1Buffer, offset); offset += idBuffer.length;
      section1Buffer[offset++] = 0; // Null terminator for identifier

      // Write all docs
      for (const docBuf of docsBuffers) {
        docBuf.copy(section1Buffer, offset);
        offset += docBuf.length;
      }
      
      section1Size = section1Buffer.length;
    }

    // 3. Calculate Header
    // Header (16) + Flags (4) + Section 0 (1 + length) + Section 1 (optional)
    const messageLength = 16 + 4 + (1 + section0Size) + section1Size;
    const buffer = Buffer.allocUnsafe(messageLength);
    let offset = 0;

    // --- standard header ---
    buffer.writeInt32LE(messageLength, offset); offset += 4;
    buffer.writeInt32LE(requestId, offset); offset += 4;
    buffer.writeInt32LE(0, offset); offset += 4; // responseTo (0 for client requests)
    buffer.writeInt32LE(OP_MSG, offset); offset += 4;

    // --- flags ---
    let flags = 0;
    if (options.moreToCome) flags |= FLAG_MORE_TO_COME;
    if (options.exhaustAllowed) flags |= FLAG_EXHAUST_ALLOWED;
    // We intentionally skip Checksum for now to reduce overhead
    buffer.writeUInt32LE(flags, offset); offset += 4;

    // --- section 0 ---
    buffer[offset++] = 0; // Kind 0
    section0Body.copy(buffer, offset); offset += section0Size;

    // --- section 1 ---
    if (section1Buffer) {
      section1Buffer.copy(buffer, offset);
    }

    return buffer;
  }


  

    /**
   * Deserializes a full OP_MSG from a streaming reader (true zero-copy across chunks).
   *
   * Reader contract (minimal):
   *   - readInt32LE(): number
   *   - readUInt32LE(): number
   *   - readUInt8(): number
   *   - peekInt32LE(): number
   *   - readBytes(n: number): Buffer | { __iovec:1, parts: Buffer[], length: number }
   *   - skip(n: number): void
   *
   * NOTE: We intentionally return document sequences as raw buffers/iovecs (lazy).
   * The connection decides whether to materialize them (see materializeCursorBatches()).
   */
  decodeFromReader(reader, expectedLength) {
    // --- standard header ---
    const msgLength = reader.readInt32LE();

    if (expectedLength != null && msgLength !== expectedLength) {
      throw new Error(`Protocol: message length mismatch (header=${msgLength}, framed=${expectedLength})`);
    }
    if (msgLength < 16) throw new Error(`Protocol: invalid message length ${msgLength}`);

    const requestId = reader.readInt32LE();
    const responseTo = reader.readInt32LE();
    const opCode = reader.readInt32LE();

    if (opCode !== OP_MSG) {
      throw new Error(`Protocol: Unsupported OpCode ${opCode}. Only OP_MSG (2013) is supported.`);
    }

    const flags = reader.readUInt32LE();
    const hasChecksum = (flags & FLAG_CHECKSUM_PRESENT) !== 0;

    // msgLength - (16 header + 4 flags) - (optional 4 checksum trailer)
    let remaining = msgLength - 20 - (hasChecksum ? 4 : 0);
    if (remaining < 0) throw new Error(`Protocol: invalid message length ${msgLength}`);

    let body = null;

    // In the (unlikely) case sequences precede the body, stash them and merge after.
    let pendingSequences = null; // Array<{ identifier: string, docs: Array<Buffer|iovec> }>

    while (remaining > 0) {
      const kind = reader.readUInt8();
      remaining -= 1;

      if (kind === 0) {
        if (remaining < 4) throw new Error('Protocol: truncated Kind 0 section');

        const bsonSize = reader.peekInt32LE();
        if (bsonSize < 5 || bsonSize > remaining) {
          throw new Error(`Protocol: invalid BSON size ${bsonSize}`);
        }

        const bsonView = reader.readBytes(bsonSize);
        remaining -= bsonSize;

        body = BSON.deserialize(this._ensureBsonBuffer(bsonView));
        continue;
      }

      if (kind === 1) {
        if (remaining < 4) throw new Error('Protocol: truncated Kind 1 section');

        const sectionSize = reader.peekInt32LE(); // includes this int32
        if (sectionSize < 4 || sectionSize > remaining) {
          throw new Error(`Protocol: invalid section size ${sectionSize}`);
        }

        reader.skip(4);
        remaining -= 4;

        let sectionRemaining = sectionSize - 4;

        // Identifier CString — read + classify (firstBatch/nextBatch fast-path, otherwise decode string)
        const { identifier, bytesRead } = this._readCStringIdentifier(reader, sectionRemaining);
        sectionRemaining -= bytesRead;
        remaining -= bytesRead;

        let docs = null;
        if (sectionRemaining > 0) {
          docs = [];

          while (sectionRemaining > 0) {
            if (sectionRemaining < 4) throw new Error('Protocol: truncated BSON in document sequence');

            const docSize = reader.peekInt32LE();
            if (docSize < 5 || docSize > sectionRemaining) {
              throw new Error(`Protocol: invalid document size ${docSize}`);
            }

            // Raw view: Buffer if contiguous, iovec if boundary-split.
            docs.push(reader.readBytes(docSize));

            sectionRemaining -= docSize;
            remaining -= docSize;
          }
        } else {
          docs = [];
        }

        if (body) {
          this._assignSequence(body, identifier, docs);
        } else {
          if (!pendingSequences) pendingSequences = [];
          pendingSequences.push({ identifier, docs });
        }

        continue;
      }

      throw new Error(`Protocol: Unknown Section Kind ${kind}`);
    }

    if (hasChecksum) reader.skip(4);

    if (body && pendingSequences) {
      for (let i = 0; i < pendingSequences.length; i++) {
        const s = pendingSequences[i];
        this._assignSequence(body, s.identifier, s.docs);
      }
    }

    const out = body || {};
    return { requestId, responseTo, flags, ...out };
  }

  /**
   * Materializes cursor batches in-place (Buffer/iovec[] -> Object[]).
   * Used to preserve backwards-compatible behavior for non-lazy command paths.
   */
  materializeCursorBatches(msg) {
    const cursor = msg && msg.cursor;
    if (!cursor || typeof cursor !== 'object') return msg;

    if (Array.isArray(cursor.firstBatch)) this._materializeBatch(cursor.firstBatch);
    if (Array.isArray(cursor.nextBatch)) this._materializeBatch(cursor.nextBatch);

    return msg;
  }

  _materializeBatch(batch) {
    const len = batch.length;
    if (len === 0) return batch;

    for (let i = 0; i < len; i++) {
      const v = batch[i];
      if (Buffer.isBuffer(v)) {
        batch[i] = BSON.deserialize(v);
      } else if (isIovec(v)) {
        batch[i] = BSON.deserialize(this._coalesceIovecToScratch(v));
      }
    }
    return batch;
  }

  _assignSequence(body, identifier, docs) {
    if (!body || typeof body !== 'object') return;

    // Most common (and hot) server reply sequences: cursor batches.
    if (identifier === 'firstBatch' || identifier === 'nextBatch') {
      const c = body.cursor;
      if (!c || typeof c !== 'object') body.cursor = {};
      body.cursor[identifier] = docs;
      return;
    }

    // Generic path: support dotted identifiers just in case (spec allows arbitrary field names).
    if (identifier.indexOf('.') !== -1) {
      const parts = identifier.split('.');
      let obj = body;

      for (let i = 0; i < parts.length - 1; i++) {
        const key = parts[i];
        let next = obj[key];

        if (!next || typeof next !== 'object') {
          next = {};
          obj[key] = next;
        }
        obj = next;
      }

      obj[parts[parts.length - 1]] = docs;
      return;
    }

    body[identifier] = docs;
  }

  _readCStringIdentifier(reader, maxBytes) {
    let scratch = this._idScratch;
    let i = 0;

    let matchFirst = true;
    let matchNext = true;

    while (true) {
      if (i >= maxBytes) throw new Error('Protocol: unterminated CString in Kind 1 section');

      const b = reader.readUInt8();
      if (b === 0x00) break;

      if (i >= scratch.length) {
        const grown = Buffer.allocUnsafe(Math.max(scratch.length << 1, i + 1));
        scratch.copy(grown, 0, 0, i);
        scratch = grown;
        this._idScratch = grown;
      }

      scratch[i] = b;

      if (matchFirst) {
        if (i >= ID_FIRST_BATCH_BYTES.length || b !== ID_FIRST_BATCH_BYTES[i]) matchFirst = false;
      }
      if (matchNext) {
        if (i >= ID_NEXT_BATCH_BYTES.length || b !== ID_NEXT_BATCH_BYTES[i]) matchNext = false;
      }

      i++;
    }

    const bytesRead = i + 1; // includes NUL

    if (matchFirst && i === ID_FIRST_BATCH_BYTES.length) return { identifier: 'firstBatch', bytesRead };
    if (matchNext && i === ID_NEXT_BATCH_BYTES.length) return { identifier: 'nextBatch', bytesRead };

    const id = Buffer.from(scratch.buffer, scratch.byteOffset, i).toString('utf8');
    return { identifier: id, bytesRead };
  }

  _ensureBsonBuffer(view) {
    if (Buffer.isBuffer(view)) return view;
    if (isIovec(view)) return this._coalesceIovecToScratch(view);
    throw new Error('Protocol: expected BSON buffer view');
  }

  _coalesceIovecToScratch(iovec) {
    const size = iovec.length >>> 0;
    if (size === 0) return Buffer.allocUnsafe(0);

    // Don’t retain huge slabs; just allocate exact for large merges.
    if (size > MAX_SLAB_BYTES) {
      const out = Buffer.allocUnsafe(size);
      let o = 0;
      for (let i = 0; i < iovec.parts.length; i++) {
        const p = iovec.parts[i];
        p.copy(out, o);
        o += p.length;
      }
      return out;
    }

    let slab = this._slab;
    let off = this._slabOffset | 0;

    if (!slab || off + size > slab.length) {
      slab = Buffer.allocUnsafe(size > DEFAULT_SLAB_BYTES ? size : DEFAULT_SLAB_BYTES);
      this._slab = slab;
      off = 0;
    }

    const out = slab.subarray(off, off + size);
    this._slabOffset = off + size;

    let o = 0;
    for (let i = 0; i < iovec.parts.length; i++) {
      const p = iovec.parts[i];
      p.copy(out, o);
      o += p.length;
    }

    return out;
  }


    /**
   * Materializes any raw BSON document sequences (Buffer[]) into JS objects in-place.
   * Used to preserve backwards-compatible behavior when decodeFromReader() defers parsing.
   */
  materializeCursorBatches(msg) {
    if (!msg || !msg.cursor) return msg;

    this._materializeBatch(msg.cursor.firstBatch);
    this._materializeBatch(msg.cursor.nextBatch);

    return msg;
  }

  _materializeBatch(batch) {
    if (!Array.isArray(batch) || batch.length === 0) return;
    // If it's already objects, do nothing.
    if (!Buffer.isBuffer(batch[0])) return;

    for (let i = 0; i < batch.length; i++) {
      const v = batch[i];
      if (Buffer.isBuffer(v)) batch[i] = BSON.deserialize(v);
    }
  }


  /**
   * Materializes cursor batches in-place (Buffer[] -> Object[]).
   * Default path keeps existing behavior eager; cursor paths can opt into lazy parsing.
   */
  materializeCursorBatches(msg) {
    const cursor = msg && msg.cursor;
    if (!cursor || typeof cursor !== 'object') return msg;

    if (Array.isArray(cursor.firstBatch)) cursor.firstBatch = this._materializeBatch(cursor.firstBatch);
    if (Array.isArray(cursor.nextBatch)) cursor.nextBatch = this._materializeBatch(cursor.nextBatch);

    return msg;
  }

  _materializeBatch(batch) {
    const len = batch.length;
    if (len === 0) return batch;

    // If already materialized, bail fast.
    if (!Buffer.isBuffer(batch[0])) return batch;

    for (let i = 0; i < len; i++) {
      const v = batch[i];
      if (Buffer.isBuffer(v)) batch[i] = BSON.deserialize(v);
    }
    return batch;
  }

  /**
   * Reader-based decode (zero-copy across the Connection chunk queue).
   * Document sequences are returned as Buffer[] (lazy).
   *
   * reader must provide:
   *   - peekInt32LE(), readInt32LE(), readUInt32LE()
   *   - readUInt8(), readBytes(n), skip(n)
   *
   * @param {Object} reader
   * @param {number} expectedLength
   */
  decodeFromReader(reader, expectedLength) {
    const msgLength = reader.readInt32LE();

    if (expectedLength != null && msgLength !== expectedLength) {
      throw new Error(`Protocol: message length mismatch (header=${msgLength}, framed=${expectedLength})`);
    }
    if (msgLength < 16) throw new Error(`Protocol: invalid message length ${msgLength}`);

    const requestId = reader.readInt32LE();
    const responseTo = reader.readInt32LE();
    const opCode = reader.readInt32LE();

    if (opCode !== OP_MSG) {
      throw new Error(`Protocol: Unsupported OpCode ${opCode}. Only OP_MSG (2013) is supported.`);
    }

    const flags = reader.readUInt32LE();
    const hasChecksum = (flags & FLAG_CHECKSUM_PRESENT) !== 0;

    // Remaining bytes for flags+sections (we already consumed header+flags):
    // msgLength - (16 header + 4 flags) - (optional 4 checksum trailer)
    let remaining = msgLength - 20 - (hasChecksum ? 4 : 0);
    if (remaining < 0) throw new Error(`Protocol: invalid message length ${msgLength}`);

    let body = null;
    let firstBatch = null;
    let nextBatch = null;

    while (remaining > 0) {
      const kind = reader.readUInt8();
      remaining -= 1;

      if (kind === 0) {
        if (remaining < 4) throw new Error('Protocol: truncated Kind 0 section');

        const bsonSize = reader.peekInt32LE();
        if (bsonSize < 5 || bsonSize > remaining) {
          throw new Error(`Protocol: invalid BSON size ${bsonSize}`);
        }

        const bsonBuffer = reader.readBytes(bsonSize);
        remaining -= bsonSize;

        body = BSON.deserialize(bsonBuffer);
        continue;
      }

      if (kind === 1) {
        if (remaining < 4) throw new Error('Protocol: truncated Kind 1 section');

        const sectionSize = reader.peekInt32LE(); // includes this int32
        if (sectionSize < 4 || sectionSize > remaining) {
          throw new Error(`Protocol: invalid section size ${sectionSize}`);
        }

        reader.skip(4);
        remaining -= 4;

        let sectionRemaining = sectionSize - 4;

        // Identifier CString — match bytes on-the-fly (no string allocation).
        let matchFirst = true;
        let matchNext = true;
        let idLen = 0;
        let sawNull = false;

        while (sectionRemaining > 0) {
          const b = reader.readUInt8();
          sectionRemaining -= 1;
          remaining -= 1;

          if (b === 0x00) {
            sawNull = true;
            break;
          }

          if (matchFirst) {
            if (idLen >= ID_CURSOR_FIRST_BATCH.length || b !== ID_CURSOR_FIRST_BATCH[idLen]) matchFirst = false;
          }
          if (matchNext) {
            if (idLen >= ID_CURSOR_NEXT_BATCH.length || b !== ID_CURSOR_NEXT_BATCH[idLen]) matchNext = false;
          }

          idLen += 1;
        }

        if (!sawNull) throw new Error('Protocol: unterminated CString');

        const isFirst = matchFirst && idLen === ID_CURSOR_FIRST_BATCH.length;
        const isNext = matchNext && idLen === ID_CURSOR_NEXT_BATCH.length;

        // BSON documents back-to-back (lazy buffers).
        if (sectionRemaining > 0) {
          let target;
          if (isNext) target = nextBatch || (nextBatch = []);
          else if (isFirst) target = firstBatch || (firstBatch = []);
          else target = firstBatch || (firstBatch = []); // fallback

          while (sectionRemaining > 0) {
            if (sectionRemaining < 4) throw new Error('Protocol: truncated BSON in document sequence');

            const docSize = reader.peekInt32LE();
            if (docSize < 5 || docSize > sectionRemaining) {
              throw new Error(`Protocol: invalid document size ${docSize}`);
            }

            const docBuffer = reader.readBytes(docSize);
            target.push(docBuffer);

            sectionRemaining -= docSize;
            remaining -= docSize;
          }
        }

        continue;
      }

      throw new Error(`Protocol: Unknown Section Kind ${kind}`);
    }

    // Consume checksum trailer if present (we intentionally skip verification).
    if (hasChecksum) reader.skip(4);

    if (body && (firstBatch || nextBatch)) {
      if (!body.cursor) body.cursor = {};
      if (firstBatch) body.cursor.firstBatch = firstBatch;
      if (nextBatch) body.cursor.nextBatch = nextBatch;
    }

    const outBody = body || {};
    return {
      requestId,
      responseTo,
      flags,
      ...outBody
    };
  }

  /**
   * Buffer-based decode (kept for compatibility / tests).
   * This path eagerly deserializes document sequences.
   */
   decode(buffer) {
    if (!Buffer.isBuffer(buffer)) throw new Error('Protocol: buffer must be a Buffer');
    if (buffer.length < 16) throw new Error('Protocol: Message too short');

    const reader = new BufferReader(buffer);
    const msg = this.decodeFromReader(reader, buffer.length);

    // Preserve old behavior for buffer-based decode(): return materialized JS objects.
    this.materializeCursorBatches(msg);
    return msg;
  }


 
}

```
---

## Optional add-on

If needed, I may also provide internal dependency modules and/or the full bundled RawMongo snapshot.

Examples of useful dependencies:

* `mongo_client.js`
* `db.js`
* `collection.js`
* `cursor.js`
* `session.js`
* `change_stream.js`
* `pool.js`
* `protocol.js`
* `auth.js`
* `mongo.js`
* `builder.js`
* `model.js`
* `validator.js`
* `schema.js`
* `migrator.js`
* `bucket.js`
* `MongoServiceProvider.js`
* `observer.js`

Use them only to explain the target module accurately. Do **not** expand scope into full-package docs.

---

## Quality gate you must pass before finishing the full documentation

Before finalizing the entire module documentation, internally verify that you included:

* TOC ✅
* Quick start ✅
* Full API reference ✅
* Options tables ✅
* ≥8 relevant recipes ✅
* Troubleshooting matrix ✅
* Performance section ✅
* FAQ (≥8) ✅

If the module genuinely lacks some category, explain that precisely instead of inventing content.

---

# Documentation Format and Delivery Contract

## 1) Mandatory format baseline

* Output must be **Markdown**.
* The document must follow the same high-level layout and chapter styling as `official-documentation-example.md`, including:

  * prominent title/header at the top
  * clear chapter blocks labeled like `CHAPTER N — ...`
  * numbered sections inside chapters (`# 1.`, `# 2.`, etc.)
  * frequent use of:
    * short paragraphs
    * bullet lists
    * code fences (`js`, `bash`, `json`)
    * compact reference tables
    * separators (`---`) to break long pages

## 2) “Significantly better” quality bar (required)

Even while following the example format, the new documentation must be **noticeably clearer and more professional** where needed.

### Clarity upgrades

* no duplicate chapters or repeated sections
* no long walls of text without structure
* every section must have:
  * a clear purpose
  * precise definitions
  * at least one working example where applicable

### Technical correctness

* **No invented API**
* if something is uncertain or version-dependent, label it explicitly:
  * `✅ Confirmed`
  * `⚠️ Needs verification`
  * `🧪 Experimental / optional`
* edge cases must be called out near the relevant method/feature
* if code comments suggest intent but runtime code does something narrower, document the runtime truth first

### Enterprise-grade expectations

Include, when relevant:

* safety notes
* cleanup/teardown behavior
* transaction/session implications
* performance notes for large datasets, large batches, or streaming
* operational notes for production boot/shutdown
* logging/redaction notes
* compatibility constraints

Prefer deterministic language over hype.

## 3) One chapter per response rule (hard requirement)

* Output **exactly one chapter per response**
* A chapter may be long, but it must be self-contained and complete
* Do **not** start the next chapter in the same message

### End-of-chapter handoff (required)

At the bottom of every chapter, include:

`Reply: “Begin Chapter {N+1}” to continue.`

## 4) Chapter header template (must match this style)

Each response must start like:

```md
# **RawMongo — <Module/File> Documentation**

## **CHAPTER <N> — <Chapter Title>**

*(Production-Grade, Enterprise-Level Documentation)*

---
```

## 5) Recommended internal structure for every chapter

Use this pattern when it fits:

1. **Introduction / Purpose**
2. **What it solves / why it exists**
3. **Core concepts (definitions + mental model)**
4. **Public API / behavior (tables + signatures)**
5. **Examples (minimal → realistic)**
6. **Edge cases + gotchas**
7. **Performance notes**
8. **Security/safety notes**
9. **Summary**

## 6) Example snippet conventions

* Use fenced code blocks with language tags:
  * ` ```js `
  * ` ```bash `
  * ` ```json `
  * ` ```ts ` only when types help explain behavior
* Prefer short runnable examples
* When showing options objects, document defaults explicitly
* For Node-specific examples, include imports and async wrappers when needed

## 7) Consistency rules

* Keep terminology consistent:
  * `client`
  * `db`
  * `collection`
  * `cursor`
  * `session`
  * `transaction`
  * `builder`
  * `model`
  * `schema`
  * `migration`
  * `bucket`
  * `change stream`
  * `resume token`
  * `pool`
  * `wire protocol`
* Cross-reference by chapter/section number when useful
* Do not rename APIs to sound nicer than the code

---

## Chapter planning guidance

You may split the full documentation into as many chapters as needed, but typical coverage for a substantial RawMongo module should naturally break into chapters like:

* Introduction & Core Philosophy
* Mental Model & Internal Architecture
* Quick Start & First Working Example
* API Reference
* Options / Configuration Deep Dive
* Recipes & Real-World Patterns
* Performance / Debugging / Safety
* FAQ & Reference Appendix

Large modules may need multiple API chapters. Small modules may merge some sections, but all required topics must still be covered.

---

## RawMongo-specific documentation behavior rules

### If the target module is a low-level infrastructure file

Examples: `pool.js`, `protocol.js`, `auth.js`

Then the docs must do all of the following:

* explain why the module exists inside the driver stack
* clearly separate exported API from internal machinery
* describe message flow / buffer flow / socket flow / auth flow in plain English
* document backpressure, batching, buffering, framing, or cryptographic steps only to the extent the code shows them
* explicitly note unsupported or intentionally omitted protocol features if the code says so

### If the target module is a driver-facing public module

Examples: `mongo_client.js`, `db.js`, `collection.js`, `cursor.js`, `session.js`, `change_stream.js`, `admin.js`

Then the docs must:

* mirror the actual driver-style API
* describe what is normalized vs what is raw server behavior
* call out resource ownership (`connect`, `close`, cursor lifecycle, stream closure)
* document transaction/session propagation if present
* document emitted events if the class extends `EventEmitter`

### If the target module is an ORM/high-level module

Examples: `model.js`, `mongo.js`, `builder.js`, `validator.js`

Then the docs must:

* explain how it sits above the driver
* show both convenience behavior and escape hatches
* document global/shared state carefully (`setClient`, caches, registries, defaults)
* explain what is “Laravel-style ergonomics” vs what is still native MongoDB semantics
* call out schema-less defaults when the code shows them

### If the target module is tooling/integration

Examples: `schema.js`, `migrator.js`, `MongoServiceProvider.js`

Then the docs must:

* explain when this code runs (boot time, deploy time, runtime, teardown)
* document environment/config precedence if shown
* document container bindings / singleton names if shown
* explain operational safety and failure behavior
* document idempotency expectations when inferable

### If the target module is storage/streaming

Example: `bucket.js`

Then the docs must:

* explain file metadata vs chunk data
* explain Node stream lifecycle
* document upload/download variants
* document deletion/rename semantics
* call out cleanup and error propagation

---

## Style example for Chapter 1

At least the first chapter should follow this style and density, but it must describe the **actual target module**, not generic RawMongo ideas.

```md
## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`mongo_client.js` is RawMongo’s primary client entry point — a server-side, EventEmitter-based module responsible for turning a MongoDB connection URL into a live driver runtime.

It does more than just “open a socket.” In RawMongo, `MongoClient` is the bridge between:

* connection URL parsing
* connection-pool creation
* authentication bootstrap
* database selection
* session creation
* command execution
* cluster-wide change stream access
* global ORM wiring for `Model` and `Mongo`

That makes it both a **driver primitive** and a **stack-wide integration point**.

Developers should use this module when they need a real RawMongo client lifecycle: connect, choose a database, start sessions, run commands, and close resources predictably.

---

# **2. What Problem Does This Module Solve?**

Modern application backends need a MongoDB client that is not just functional, but operationally predictable.

### **✔ Challenge 1 — Connection state must be explicit**

Applications need a clean way to move from “I have a URL” to “I have a connected client.”

### **✔ Challenge 2 — Driver and ORM layers must agree on the same client**

If the raw driver and the model/query layer are wired separately, subtle bugs appear.

### **✔ Challenge 3 — Sessions and transactions must flow through commands**

A client must attach session state consistently when commands execute.

### **✔ Challenge 4 — Connection reuse matters in production**

One socket per query is not acceptable. Pooling must be part of the design.

### **✔ Challenge 5 — Shutdown must be predictable**

A production app needs to close pooled connections cleanly.

---

# **This module solves all of that by acting as RawMongo’s central client runtime.**

### **✓ URL-driven connection setup**

The client parses host, port, credentials, pool sizing, auth source, and default DB name from the connection string and options.

### **✓ Pool-backed execution**

Commands do not open ad-hoc sockets. They borrow connections from a pool and release them afterward.

### **✓ Session-aware command execution**

When a session is provided, the client injects logical session and transaction fields into the command flow.

### **✓ Global ORM bridging**

A successful connection also wires RawMongo’s `Model` and `Mongo` helpers to the active client.

### **✓ Predictable teardown**

Closing the client closes the underlying pool.

---

# **3. Why This Design Exists**

RawMongo’s philosophy is:

### **“Use native MongoDB semantics, but make lifecycle behavior explicit.”**

This module therefore avoids hiding critical operational behavior.

It does **not** pretend that:

* sessions are automatic magic
* pooled resources clean themselves up
* database selection is unrelated to connection setup
* higher-level models should maintain a separate client by default

Instead, it centralizes those responsibilities in one place.

---

# **4. Relationship to the Rest of RawMongo**

`MongoClient` sits at the center of the stack.

### **It directly powers the driver layer**

* `Db`
* `Collection`
* `ClientSession`
* `ChangeStream`

### **It also bootstraps the higher-level data layer**

* `Model.setClient(...)`
* `Mongo.setClient(...)`
* default database wiring for both

This makes it a foundational module even when your app mostly uses models or query builders.

---

# **5. Who Should Use This Module?**

Use this module when you want:

* explicit connection lifecycle management
* session and transaction support
* raw database/collection access
* predictable pool-backed execution
* a single source of truth for both driver and ORM layers

Do not use this module as a replacement for collection-level or model-level abstractions when those are a better fit for the task.

---

# **6. Summary**

This module is the root of RawMongo’s runtime database behavior. If your code needs to connect, execute, stream, transact, or shut down safely, this is where that lifecycle begins.
```

---

Now begin with **Chapter 1** for the module I provide.