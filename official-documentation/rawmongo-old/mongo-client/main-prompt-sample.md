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

**Module name:** `MongoClient`
**Module path:** `src/rawmongo/driver/mongo_client.js`
**Source code:** (provided below)

```js

'use strict';

// src/rawmongo/driver/mongo_client.js

import { EventEmitter } from "node:events";
import { ConnectionPool } from "../core/pool.js";
import { Db } from "./db.js";
import { ClientSession } from "./session.js";
import BSON  from "#bson";
import { ChangeStream } from "./change_stream.js";

// 👇 NEW: Import Model and Mongo to auto-configure them
import { Model } from "../orm/model.js";
import { Mongo } from "../orm/mongo.js";

/**
 * The main entry point for the driver.
 * Mimics the official MongoClient API.
 */
export class MongoClient extends EventEmitter {
    /**
     * @param {string} url - Connection string (e.g., 'mongodb://user:pass@localhost:27017')
     * @param {Object} options - Configuration options
     */
    constructor(url, options = {}) {
        super();
        this.url = url;
        this.options = options;
        this.s = {
            parsedUrl: null,
            pool: null,
        };
    }

    async connect() {
        // ==========================================
        // 🔍 URI Parsing & Auth Extraction
        // ==========================================
        const parsed = new URL(this.url);
        this.s.parsedUrl = parsed;

        // 1. Basic Connection Info
        const host = parsed.hostname || "localhost";
        const port = parsed.port ? parseInt(parsed.port, 10) : 27017;

        // 2. Extract Credentials (SCRAM-SHA-256)
        const username = decodeURIComponent(parsed.username);
        const password = decodeURIComponent(parsed.password);

        // 3. Extract Options from Query Params
        const authSource = parsed.searchParams.get('authSource') || 'admin';
        const minPoolSize = parseInt(parsed.searchParams.get('minPoolSize')) || this.options.minPoolSize || 1;
        const maxPoolSize = parseInt(parsed.searchParams.get('maxPoolSize')) || this.options.maxPoolSize || 10;

        // ==========================================
        // ⚙️ Initialize Connection Pool
        // ==========================================
        this.s.pool = new ConnectionPool({
            host,
            port,
            minSize: minPoolSize,
            maxSize: maxPoolSize,
            tls: this.options.tls || parsed.protocol === 'mongodb+srv:',
            // 👇 Pass credentials to the pool
            auth: (username && password) ? { username, password } : null,
            authSource: authSource
        });

        // Forward pool errors
        this.s.pool.on("error", (err) => this.emit("error", err));
        this.s.pool.on("close", () => this.emit("close"));

        await this.s.pool.connect();

        // ==========================================
        // 🌍 Global ORM Setup
        // ==========================================
        // Automatically link this client to the ORM
        Model.setClient(this);
        Mongo.setClient(this);

        // Determine default DB name (e.g. /my_db)
        const defaultDb = parsed.pathname.length > 1 ? parsed.pathname.substring(1) : 'test';
        
        Model._dbName = defaultDb;
        Mongo.setDbName(defaultDb);

        return this;
    }

    /**
     * Select a database.
     * @param {string} [dbName] - The name of the database.
     * @returns {Db}
     */
    db(dbName) {
        // Default to the DB in the connection string if not provided
        const name = dbName || (this.s.parsedUrl && this.s.parsedUrl.pathname.length > 1 
            ? this.s.parsedUrl.pathname.slice(1) 
            : "test");
            
        return new Db(this, name);
    }

    /**
     * Start a new logical session.
     * @param {Object} options
     * @returns {ClientSession}
     */
    startSession(options = {}) {
        return new ClientSession(this, options);
    }

    async close() {
        if (this.s.pool) {
            await this.s.pool.close();
        }
    }

    /**
     * Internal method to execute a command.
     * Used by Db and Collection classes.
     * @param {string} dbName - Target database name
     * @param {Object} command - BSON command object
     * @param {Object} options - Execution options
     */
    async executeCommand(dbName, command, options = {}) {
        if (!this.s.pool) throw new Error("Client must be connected before running operations");

        // Acquire connection
        const conn = await this.s.pool.acquire();
        try {
            // Prepare the final command
            const finalCommand = { ...command, $db: dbName };

            // Session & Transaction Handling
            if (options.session) {
                const session = options.session;

                // 1. Inject Logical Session ID (lsid)
                finalCommand.lsid = { id: session.id };

                // 2. Inject Transaction fields if active
                if (session.inTransaction) {
                    finalCommand.txnNumber = new BSON.Long(session.txnNumber);
                    finalCommand.autocommit = false;

                    // If this is the FIRST command in the transaction, add startTransaction flag
                    if (session.isStartingTransaction) {
                        finalCommand.startTransaction = true;
                        session.isStartingTransaction = false; // Reset flag after use
                    }
                }
            }

            const result = await conn.command(finalCommand, options);
            return result;
        } finally {
            this.s.pool.release(conn);
        }
    }

    /**
     * Watch for changes across the entire cluster (Replica Set / Sharded).
     * Requires admin privileges.
     */
    watch(pipeline = [], options = {}) {
        return new ChangeStream(this, pipeline, options);
    }
}
```


# Dependencies (Internal)

1. Pool: src/rawmongo/core/pool.js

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

2. db: src/rawmongo/driver/db.js

```js
'use strict';

// src/rawmongo/driver/db.js

import { Collection } from './collection.js';
//import { ReadPreference } from './read_preference.js'; // Optional stub if not yet created
import { Admin } from './admin.js';

import { ChangeStream } from './change_stream.js';
import { AggregationCursor } from './cursor.js'; // Ensure imported

/**
 * Represents a MongoDB Database.
 * The core command hub for database-level operations.
 */
export class Db {
  /**
   * @param {MongoClient} client
   * @param {string} databaseName
   * @param {Object} options
   */
  constructor(client, databaseName, options = {}) {
    this.client = client;
    this.databaseName = databaseName;
    this.options = options;
    
    // 6️⃣ Read/Write Concern & Preferences
    this.readPreference = options.readPreference || 'primary';
    this.readConcern = options.readConcern;
    this.writeConcern = options.writeConcern;
  }

  // ==========================================
  // 1️⃣ Collection Access & Management
  // ==========================================

  /**
   * Get a Collection instance.
   * @param {string} name - The name of the collection
   * @returns {Collection}
   */
  collection(name, options = {}) {
    return new Collection(this, name, options);
  }

  /**
   * Create a collection explicitly.
   * @param {string} name 
   * @param {Object} options 
   */
  async createCollection(name, options = {}) {
    return this.command({ create: name, ...options });
  }

  /**
   * Drop a collection.
   * @param {string} name 
   */
  async dropCollection(name) {
    return this.command({ drop: name });
  }

  /**
   * Rename a collection.
   * Note: This must be run against the 'admin' db effectively.
   * @param {string} fromCollection 
   * @param {string} toCollection 
   * @param {Object} options 
   */
  async renameCollection(fromCollection, toCollection, options = {}) {
    // renameCollection command must be run against the 'admin' database
    const cmd = {
      renameCollection: `${this.databaseName}.${fromCollection}`,
      to: `${this.databaseName}.${toCollection}`,
      dropTarget: options.dropTarget || false,
      ...options
    };
    return this.client.executeCommand('admin', cmd);
  }

  /**
   * Fetch all collections in the database.
   * @param {Object} options 
   * @returns {Promise<Collection[]>}
   */
  async collections(options = {}) {
    const res = await this.command({ listCollections: 1, ...options });
    const batch = res.cursor?.firstBatch || [];
    // Convert raw info objects to Collection instances
    return batch.map(info => new Collection(this, info.name));
  }

  // ==========================================
  // 2️⃣ Database Lifecycle
  // ==========================================

  /**
   * Drop the current database.
   */
  async dropDatabase() {
    return this.command({ dropDatabase: 1 });
  }

  /**
   * Get database statistics.
   * @param {Object} options 
   */
  async stats(options = {}) {
    return this.command({ dbStats: 1, scale: options.scale || 1 });
  }

  // ==========================================
  // 3️⃣ Commands & Low-Level Access
  // ==========================================

  /**
   * Execute a database-level command.
   * @param {Object} command - The command to execute
   * @returns {Promise<Object>}
   */
  async command(command, options = {}) {
    // Inject default read/write concerns if not present
    // (Simplified for this architecture)
    return this.client.executeCommand(this.databaseName, command, options);
  }

  /**
   * Return a Db instance for the 'admin' database.
   */
/**
   * Return an Admin instance for this database.
   * @returns {Admin}
   */
  admin() {
    return new Admin(this);
  }

  /**
   * Execute a command against the admin database.
   * (Internal/Legacy helper)
   */
  async executeDbAdminCommand(command, options = {}) {
    return this.client.executeCommand('admin', command, options);
  }

  // ==========================================
  // 4️⃣ Index Management (Database-Scoped)
  // These proxy to collection commands.
  // ==========================================

  async createIndex(collectionName, indexSpec, options = {}) {
    return this.createIndexes(collectionName, [ { key: indexSpec, ...options } ]);
  }

  async createIndexes(collectionName, indexSpecs, options = {}) {
    // Ensure specs are formatted correctly (name generation if missing)
    const indexes = indexSpecs.map(spec => {
      if (!spec.name) {
        // Simple name generation: key_1_key_minus_1
        spec.name = Object.entries(spec.key).map(([k, v]) => `${k}_${v}`).join('_');
      }
      return spec;
    });

    const cmd = {
      createIndexes: collectionName,
      indexes: indexes,
      ...options
    };
    return this.command(cmd);
  }

  async dropIndex(collectionName, indexName, options = {}) {
    const cmd = {
      dropIndexes: collectionName,
      index: indexName,
      ...options
    };
    return this.command(cmd);
  }

  async dropIndexes(collectionName, options = {}) {
    return this.dropIndex(collectionName, '*', options);
  }

  async listIndexes(collectionName, options = {}) {
    const cmd = {
      listIndexes: collectionName,
      ...options
    };
    const res = await this.command(cmd);
    return res.cursor?.firstBatch || [];
  }

  async indexInformation(collectionName, options = {}) {
    const indexes = await this.listIndexes(collectionName, options);
    // Transform into object map { name: [[key, direction], ...] }
    const info = {};
    for (const idx of indexes) {
      info[idx.name] = Object.entries(idx.key);
    }
    return info;
  }

  // ==========================================
  // 5️⃣ User & Authentication (Legacy/Admin)
  // ==========================================

  async addUser(username, password, options = {}) {
    const cmd = {
      createUser: username,
      pwd: password,
      roles: options.roles || ['readWrite'],
      ...options
    };
    return this.command(cmd);
  }

  async removeUser(username, options = {}) {
    return this.command({ dropUser: username, ...options });
  }

  // 'authenticate' and 'logout' are largely deprecated in modern drivers 
  // (auth happens at connection handshake), but stubbing them for compat:
  async authenticate() {
    throw new Error('authenticate() is not supported. Provide auth credentials in connection string.');
  }
  
  async logout() {
    // No-op or simply close client? Usually no-op in modern drivers.
    return { ok: 1 };
  }
  /**
   * Watch for changes on the entire database.
   */
  watch(pipeline = [], options = {}) {
    return new ChangeStream(this, pipeline, options);
  }

  /**
   * Run an aggregation pipeline on the database (e.g. $currentOp).
   */
  aggregate(pipeline, options = {}) {
     // DB-level aggregation usually targets collection '1' conceptually
     const ns = `${this.databaseName}.1`;
     return new AggregationCursor(this.client, ns, pipeline, { ...options, aggregate: 1 });
  }



  // ==========================================
  // 🐚 Shell Compatibility & Helpers
  // ==========================================

  /**
   * Returns the current connection object.
   */
  getMongo() {
    return this.client;
  }

  /**
   * Returns the current database name.
   */
  getName() {
    return this.databaseName;
  }

  /**
   * Returns a collection object (Alias for .collection()).
   * Useful for reserved names or shell parity.
   */
  getCollection(name) {
    return this.collection(name);
  }

  /**
   * Accesses another database without switching the current db instance.
   */
  getSiblingDB(name) {
    return this.client.db(name);
  }

  /**
   * Runs an arbitrary database command (Alias for .command()).
   */
  async runCommand(command, options = {}) {
    return this.command(command, options);
  }

  // ==========================================
  // 👁️ Views & Collections Management
  // ==========================================

  /**
   * Creates a view.
   * @param {string} name - Name of the view to create
   * @param {string} source - Name of the source collection
   * @param {Array} pipeline - Aggregation pipeline
   */
  async createView(name, source, pipeline, options = {}) {
    const cmd = {
      create: name,
      viewOn: source,
      pipeline: pipeline,
      ...options
    };
    return this.command(cmd);
  }

  /**
   * Returns info on collections and views.
   */
  async getCollectionInfos(filter = {}, options = {}) {
    const res = await this.command({ 
      listCollections: 1, 
      filter: filter, 
      ...options 
    });
    return res.cursor?.firstBatch || [];
  }

  /**
   * Lists names of all collections and views.
   */
  async getCollectionNames() {
    const infos = await this.getCollectionInfos();
    return infos.map(info => info.name);
  }

  // ==========================================
  // ⚙️ Admin & Profiling
  // ==========================================

  /**
   * Lists all database commands provided by the server.
   */
  async listCommands() {
    return this.command({ listCommands: 1 });
  }

  /**
   * Returns the current profiling level and slowms setting.
   */
  async getProfilingStatus() {
    return this.command({ profile: -1 });
  }

  /**
   * Sets the database profiler level.
   * @param {number} level - 0=off, 1=slow ops, 2=all
   * @param {Object} options - { slowms: 100, ... }
   */
  async setProfilingLevel(level, options = {}) {
    const cmd = { profile: level, ...options };
    return this.command(cmd);
  }

  // ==========================================
  // 📝 Logging & Diagnostics (Admin Context)
  // ==========================================

  /**
   * Returns log verbosity settings (Must run on Admin).
   */
  async getLogComponents() {
    return this.client.executeCommand('admin', { getParameter: 1, logComponentVerbosity: 1 });
  }

  /**
   * Sets verbosity for log components (Must run on Admin).
   */
  async setLogLevel(level, component) {
    const verbosity = component ? { [component]: level } : { verbosity: level };
    return this.client.executeCommand('admin', { 
      setParameter: 1, 
      logComponentVerbosity: verbosity 
    });
  }

  // printShardingStatus is strictly a shell pretty-printer helper.
  // We can stub it or simply omit it as it requires complex formatting of config DB data.
  printShardingStatus() {
    console.warn("RawMongo: printShardingStatus() is a shell-only helper. Use getSiblingDB('config') to inspect sharding.");
  }

  commandHelp(command) {
      console.warn("RawMongo: commandHelp() is a shell-only documentation helper.");
  }
}
```

3. session: src/rawmongo/driver/session.js

```js
'use strict';

// src/rawmongo/driver/session.js

import BSON  from "#bson";

/**
 * ClientSession
 * Manages the lifecycle of a session (lsid) and associated transactions.
 */
export class ClientSession {
    /**
     * @param {MongoClient} client
     * @param {Object} options
     */
    constructor(client, options = {}) {
        this.client = client;
        this.options = options;

        // Generate a unique session ID (lsid)
        // MongoDB requires the ID to be wrapped in an object: { id: UUID }
        this.id = { id: new BSON.UUID() };

        // Transaction State
        this.inTransaction = false;
        this.txnNumber = 0; // Renamed from transactionId to match MongoClient expectation
        this.isStartingTransaction = false; // Required for the first command flag
        this.hasEnded = false;

        // Cluster Time & Operation Time (Gossip Protocol)
        this.clusterTime = null;
        this.operationTime = null;
    }

    // ==========================================
    // Transactions
    // ==========================================

    startTransaction(options = {}) {
        if (this.inTransaction) {
            throw new Error("Transaction already in progress");
        }
        if (this.hasEnded) {
            throw new Error("Session has ended");
        }

        this.inTransaction = true;
        this.isStartingTransaction = true; // 🚩 Important: Tells Client to send startTransaction:true
        this.txnNumber++; 
        this.txnOptions = options;
    }

    async commitTransaction() {
        if (!this.inTransaction) throw new Error("No transaction in progress");

        try {
            // We delegate to executeCommand to inject lsid/txnNumber automatically
            await this.client.executeCommand("admin", {
                commitTransaction: 1,
            }, { session: this });
        } finally {
            this.inTransaction = false;
            this.isStartingTransaction = false;
        }
    }

    async abortTransaction() {
        if (!this.inTransaction) throw new Error("No transaction in progress");

        try {
            await this.client.executeCommand("admin", {
                abortTransaction: 1,
            }, { session: this });
        } catch (e) {
            // Ignore errors during abort (best effort)
        } finally {
            this.inTransaction = false;
            this.isStartingTransaction = false;
        }
    }

    /**
     * Helper to run a function within a transaction.
     * Automatically commits if successful, aborts on error.
     */
    async withTransaction(fn, options = {}) {
        this.startTransaction(options);
        try {
            const result = await fn(this);
            await this.commitTransaction();
            return result;
        } catch (err) {
            if (this.inTransaction) {
                await this.abortTransaction();
            }
            throw err;
        }
    }

    endSession() {
        if (this.hasEnded) return;
        this.hasEnded = true;

        // Send endSessions command (fire and forget)
        this.client
            .executeCommand("admin", {
                endSessions: [this.id],
            }, { session: null }) // Explicitly null session to prevent recursion
            .catch(() => {});
    }

    // ==========================================
    // Session State (Causal Consistency / Gossip)
    // ==========================================

    advanceClusterTime(clusterTime) {
        if (!clusterTime) return;
        if (!this.clusterTime || (clusterTime.clusterTime && this.clusterTime.clusterTime && clusterTime.clusterTime.greaterThan(this.clusterTime.clusterTime))) {
            this.clusterTime = clusterTime;
        }
    }

    advanceOperationTime(operationTime) {
        if (!operationTime) return;
        if (!this.operationTime || operationTime.greaterThan(this.operationTime)) {
            this.operationTime = operationTime;
        }
    }
}
```

4. ChangeStream: src/rawmongo/driver/change_stream.js

```js
'use strict';

// src/rawmongo/driver/change_stream.js

import { EventEmitter } from 'node:events';

/**
 * ChangeStream
 * * Supports two consumption modes:
 * 1. Event Emitter: stream.on('change', fn)
 * 2. Async Iterator: await stream.next() or for await (const change of stream)
 */
export class ChangeStream extends EventEmitter {
  /**
   * @param {MongoClient|Db|Collection} parent 
   * @param {Array} pipeline 
   * @param {Object} options 
   */
  constructor(parent, pipeline = [], options = {}) {
    super();
    this.parent = parent;
    this.pipeline = pipeline;
    this.options = options;
    this.cursor = null;
    this.isClosed = false;
    this.resumeToken = options.resumeAfter || options.startAfter || null;
    
    // If user adds a listener immediately, start streaming automatically
    this.on('newListener', (event) => {
      if (event === 'change' && !this.cursor) {
        this._initCursor().then(() => this._streamEvents());
      }
    });
  }

  /**
   * Initialize the underlying AggregationCursor based on parent type.
   */
  async _initCursor() {
    if (this.cursor) return;

    const finalPipeline = [
      { $changeStream: { fullDocument: this.options.fullDocument || 'default' } },
      ...this.pipeline
    ];

    if (this.resumeToken) {
      finalPipeline[0].$changeStream.resumeAfter = this.resumeToken;
    }

    // 1. Determine Scope & Execute Aggregate
    // Parent is Collection
    if (this.parent.collectionName && this.parent.db) {
       this.cursor = this.parent.aggregate(finalPipeline, this.options);
    } 
    // Parent is Db
    else if (this.parent.databaseName && this.parent.client) {
       // Db watch: run aggregate on the DB but with '1' (or collection name ignored for $changeStream on DB)
       // Usually run command { aggregate: 1, ... }
       // We can use the Db.aggregate helper if it exists, or manually build cursor
       // We'll reuse the infrastructure by making a dummy "Db level" aggregation
       // Ideally, Db.aggregate() should be added, but we can hack it via a temporary collection object 
       // or calling client directly.
       // Easiest: Use a raw cursor on the DB.
       const ns = `${this.parent.databaseName}.$cmd`; // Logic specific to DB-level
       // Actually, for DB watch, we execute aggregate on non-existent collection or literally '1'
       // But our AggregationCursor expects a namespace.
       // Let's rely on the fact that drivers usually execute this on the DB with { aggregate: 1 }
       // We will construct the AggregationCursor manually here.
       
       const AggregationCursor = (await import('./cursor.js')).AggregationCursor;
       this.cursor = new AggregationCursor(this.parent.client, `${this.parent.databaseName}.1`, finalPipeline, {
         ...this.options,
         aggregate: 1 // Override the command field to be integer 1
       });
    }
    // Parent is MongoClient
    else if (this.parent.connect) {
       // Cluster watch: Run on 'admin' DB with { aggregate: 1, ... $changeStream: { allChangesForCluster: true } }
       finalPipeline[0].$changeStream.allChangesForCluster = true;
       const AggregationCursor = (await import('./cursor.js')).AggregationCursor;
       this.cursor = new AggregationCursor(this.parent, 'admin.1', finalPipeline, {
         ...this.options,
         aggregate: 1
       });
    }
  }

  // ==========================================
  // Iterator API (next, hasNext)
  // ==========================================

  async next() {
    if (!this.cursor) await this._initCursor();
    
    const change = await this.cursor.next();
    if (change && change._id) {
      this.resumeToken = change._id;
    }
    return change;
  }

  async hasNext() {
    if (!this.cursor) await this._initCursor();
    return this.cursor.hasNext();
  }

  async *[Symbol.asyncIterator]() {
    if (!this.cursor) await this._initCursor();
    while (await this.hasNext()) {
      yield await this.next();
    }
  }

  // ==========================================
  // Event Emitter Internals
  // ==========================================

  async _streamEvents() {
    if (this.isClosed) return;
    try {
      while (!this.isClosed && await this.hasNext()) {
        const change = await this.next();
        if (change) this.emit('change', change);
      }
    } catch (err) {
      if (!this.isClosed) this.emit('error', err);
    }
  }

  async close() {
    this.isClosed = true;
    if (this.cursor) await this.cursor.close();
    this.emit('close');
  }
}
```

5. Model: rc/rawmongo/orm/model.js

```js
'use strict';

// src/rawmongo/orm/model.js

import BSON from "#bson";
import { QueryBuilder } from "./builder.js";
import { Validator } from "./validator.js";

const { ObjectId } = BSON;

const EMPTY_ARRAY = Object.freeze([]);

const kCollectionCache = Symbol("rawmongo.model.collectionCache");
const kAttrMetaCache = Symbol("rawmongo.model.attrMetaCache");
const kRegistered = Symbol("rawmongo.model.registered");

export class Model {
    static _client = null;
    static _cache = null;

    // Bumped whenever any Model (or subclass) calls setClient().
    // Used to invalidate hot-path caches without scanning subclasses.
    static _clientEpoch = 0;

    // Optional registry for polymorphic relationships (type -> ModelClass).
    // Shared across all subclasses.
    static _registry = new Map();

    // Cache for dynamically created morph models (dbName + collectionName -> DynamicModel).
    // Shared across all subclasses.
    static _dynamicMorphModels = new Map();

    constructor(data = {}) {
        this._doc = data;
        this._id = data?._id ?? null;

        // Opportunistically auto-register the class for polymorphic lookups.
        const ctor = this.constructor;
        if (ctor && ctor !== Model && ctor.name && ctor[kRegistered] !== true) {
            ctor[kRegistered] = true;
            if (!Model._registry.has(ctor.name)) {
                Model._registry.set(ctor.name, ctor);
            }
        }
    }

    // ==========================================
    // Global wiring
    // ==========================================

    static setClient(client) {
        this._client = client;
        // Global epoch bump (invalidates all cached collection handles).
        Model._clientEpoch = (Model._clientEpoch + 1) | 0;
    }

    static setCache(cache) {
        this._cache = cache;
    }

    /**
     * Register a model for polymorphic relations.
     * Usage:
     *   Model.register(User); // registers by class name
     *   Model.registerAs('User', User);
     */
    static register(modelClass, name = modelClass?.name) {
        if (!modelClass) return modelClass;
        if (!name) throw new Error("Model.register(modelClass): modelClass.name is required");
        modelClass[kRegistered] = true;
        Model._registry.set(name, modelClass);
        return modelClass;
    }

    static registerAs(name, modelClass) {
        if (!name) throw new Error("Model.registerAs(name, modelClass): name is required");
        if (!modelClass) throw new Error("Model.registerAs(name, modelClass): modelClass is required");
        modelClass[kRegistered] = true;
        Model._registry.set(name, modelClass);
        return modelClass;
    }

    static resolve(name) {
        return name ? Model._registry.get(name) || null : null;
    }

    // ==========================================
    // Schema hooks (optional override)
    // ==========================================

    static get schema() {
        return null; // By default, schemaless
    }

    static get defaults() {
        return null; // By default, no defaults
    }

    /**
     * Default collection name: 'users' for User model.
     */
    static get collectionName() {
        return this.name.toLowerCase() + "s";
    }

    // ==========================================
    // Ultra-hot helpers
    // ==========================================

    static _cacheEngine() {
        return this._cache || Model._cache;
    }

    static _resolveClient() {
        const client = this._client || Model._client;
        if (!client) throw new Error("Database client not set. Call Model.setClient(client).");
        return client;
    }

    static _resolveDbName() {
        // Intentionally allows undefined, because MongoClient.db(undefined)
        // resolves to the URL dbName (or 'test') internally.
        return this._dbName;
    }

    static _collection() {
        // Cache the resolved Collection handle per subclass.
        // This avoids allocating model instances just to resolve a collection,
        // and avoids repeated db()/collection() calls in hot paths.
        const client = this._resolveClient();
        const dbName = this._resolveDbName();
        const colName = this.collectionName;

        const cached = this[kCollectionCache];
        if (
            cached &&
            cached.epoch === Model._clientEpoch &&
            cached.client === client &&
            cached.dbName === dbName &&
            cached.colName === colName
        ) {
            return cached.col;
        }

        const col = client.db(dbName).collection(colName);
        this[kCollectionCache] = {
            epoch: Model._clientEpoch,
            client,
            dbName,
            colName,
            col,
        };
        return col;
    }

    /**
     * Public escape hatch: return the raw driver Collection for this Model.
     * (Backwards compatible addition.)
     */
    static native() {
        return this._collection();
    }

    /**
     * Manually clear per-class caches (useful in tests or dynamic schema setups).
     * Backwards compatible addition.
     */
    static clearCaches(options = {}) {
        // Per-class caches
        this[kCollectionCache] = null;
        this[kAttrMetaCache] = null;

        // Optional global clears
        if (options.global === true) {
            Model._registry.clear();
            Model._dynamicMorphModels.clear();
        }
    }

    // ==========================================
    // Fluent Query Builder
    // ==========================================

    static query() {
        return new QueryBuilder(this._collection(), this, this._cacheEngine());
    }

    static where(...args) {
        return this.query().where(...args);
    }

    static select(...args) {
        return this.query().select(...args);
    }

    static orderBy(...args) {
        return this.query().orderBy(...args);
    }

    static first() {
        return this.query().first();
    }

    // ==========================================
    // Collection helpers (instance)
    // ==========================================

    _getCollection() {
        return this.constructor._collection();
    }

    // Deprecated shim (kept for compatibility if anyone used it).
    _getCollectionOLD() {
        return this._getCollection();
    }

    // ==========================================
    // Validation
    // ==========================================

    validate() {
        const schema = this.constructor.schema;
        if (schema) {
            // Validator returns the doc with defaults applied
            this._doc = Validator.validate(this._doc, schema);
        }
    }

    // ==========================================
    // Instance CRUD
    // ==========================================

    static async create(attributes = {}, options = {}) {
        const instance = new this(attributes);
        await instance.save(options);
        return instance;
    }

    async save(options = {}) {
        // 1. Run Validation (Auto-applies defaults & checks types)
        this.validate();

        // 2. Save
        const col = this._getCollection();
        const doc = this._doc;

        if (doc && doc._id) {
            // Update (never $set _id – immutable)
            const _id = doc._id;
            const set = {};
            let hasAny = false;

            // for..in avoids allocating Object.keys() arrays on large docs
            for (const k in doc) {
                if (k === "_id") continue;
                set[k] = doc[k];
                hasAny = true;
            }

            // If nothing changed besides _id, don't send a no-op update.
            if (hasAny) {
                await col.updateOne({ _id }, { $set: set }, options);
            }
        } else {
            // Insert
            const res = await col.insertOne(doc, options);
            if (res && res.insertedId) {
                doc._id = res.insertedId;
                this._id = res.insertedId;
            }
        }

        return this;
    }

    async delete(options = {}) {
        const id = this._doc?._id;
        if (!id) return;
        const col = this._getCollection();
        await col.deleteOne({ _id: id }, options);
    }

    // ==========================================
    // Accessors & Mutators (Virtual Fields)
    // ==========================================

    static _studlyCase(str) {
        // Keep behavior identical to the original implementation.
        // NOTE: This intentionally preserves trailing underscores (matches the RegExp behavior).
        return String(str).replace(/(?:^|_)(.)/g, (_, c) => c.toUpperCase());
    }

    static _attributeMeta(key, instance) {
        // Per-subclass cache of accessor/mutator lookups.
        // Avoids repeated RegExp + string concat + prototype chain checks.
        let cache = this[kAttrMetaCache];
        if (!cache) {
            cache = new Map();
            this[kAttrMetaCache] = cache;
        }

        const hit = cache.get(key);
        if (hit) return hit;

        const studly = this._studlyCase(key);
        const getterName = "get" + studly + "Attribute";
        const setterName = "set" + studly + "Attribute";

        // Use instance lookup (supports instance-level overrides), but cached per-class.
        const getter = typeof instance[getterName] === "function" ? instance[getterName] : null;
        const setter = typeof instance[setterName] === "function" ? instance[setterName] : null;

        const meta = { getter, setter };
        cache.set(key, meta);
        return meta;
    }

    /**
     * Get a value (supports Accessors).
     * e.g. get('full_name') -> calls getFullNameAttribute()
     */
    get(key) {
        const meta = this.constructor._attributeMeta(key, this);
        if (meta.getter) {
            return meta.getter.call(this, this._doc[key]);
        }
        return this._doc[key];
    }

    /**
     * Set a value (supports Mutators).
     * e.g. set('password', 'secret') -> calls setPasswordAttribute('secret')
     */
    set(key, value) {
        const meta = this.constructor._attributeMeta(key, this);
        if (meta.setter) {
            meta.setter.call(this, value);
        } else {
            this._doc[key] = value;
        }

        // Keep _id mirror in sync if user sets it.
        if (key === "_id") {
            this._id = this._doc._id || null;
        }

        return this;
    }

    /**
     * Mass-assign (mutator aware).
     * Backwards compatible addition.
     */
    fill(attributes = {}) {
        for (const k in attributes) {
            this.set(k, attributes[k]);
        }
        return this;
    }

    /**
     * Convert Model to JSON (for API responses).
     * Includes 'appends' fields and removes 'hidden' fields.
     */
    toJSON() {
        const appends = this.constructor.appends || EMPTY_ARRAY;
        const hidden = this.constructor.hidden || EMPTY_ARRAY;

        // Fast path: no transforms => just shallow clone
        if (appends.length === 0 && hidden.length === 0) {
            return { ...this._doc };
        }

        const output = { ...this._doc };

        if (appends.length > 0) {
            for (let i = 0; i < appends.length; i++) {
                const field = appends[i];
                output[field] = this.get(field);
            }
        }

        if (hidden.length > 0) {
            for (let i = 0; i < hidden.length; i++) {
                delete output[hidden[i]];
            }
        }

        return output;
    }

    /**
     * Alias for toJSON(), but semantically clearer when you want a plain object.
     * Backwards compatible addition.
     */
    toObject() {
        return this.toJSON();
    }

    // Compatibility shim (in case anything referenced the old instance helper)
    _studlyCase(str) {
        return this.constructor._studlyCase(str);
    }

    // ==========================================
    // Relationships
    // ==========================================

    hasMany(RelatedModel, foreignKey = null, localKey = "_id") {
        if (!foreignKey) foreignKey = this.constructor.name.toLowerCase() + "_id";
        return RelatedModel.query().where(foreignKey, this._doc[localKey]);
    }

    hasOne(RelatedModel, foreignKey = null, localKey = "_id") {
        return this.hasMany(RelatedModel, foreignKey, localKey);
    }

    belongsTo(RelatedModel, foreignKey = null, ownerKey = "_id") {
        if (!foreignKey) foreignKey = RelatedModel.name.toLowerCase() + "_id";

        const idToFind = this._doc[foreignKey];
        const builder = RelatedModel.query();

        if (!idToFind) return builder.where("_id", null);
        return builder.where(ownerKey, idToFind);
    }

    belongsToMany(RelatedModel, foreignKey = null, relatedKey = "_id") {
        if (!foreignKey) foreignKey = RelatedModel.name.toLowerCase() + "_ids";
        const ids = this._doc[foreignKey] || EMPTY_ARRAY;
        return RelatedModel.query().whereIn(relatedKey, ids);
    }

    belongsToManyInverse(RelatedModel, foreignKey = null) {
        if (!foreignKey) foreignKey = this.constructor.name.toLowerCase() + "_ids";
        // Query: { role_ids: this._id } matches arrays containing the value
        return RelatedModel.query().where(foreignKey, this._doc._id);
    }

    hasManyThrough(RelatedModel, IntermediateModel, firstKey = null, secondKey = null) {
        if (!firstKey) firstKey = this.constructor.name.toLowerCase() + "_id";
        if (!secondKey) secondKey = IntermediateModel.name.toLowerCase() + "_id";

        const builder = RelatedModel.query();
        builder._isAggregation = true;
        builder._pipeline.push(
            {
                $lookup: {
                    from: IntermediateModel.collectionName,
                    localField: secondKey,
                    foreignField: "_id",
                    as: "__intermediate_doc",
                },
            },
            { $match: { [`__intermediate_doc.${firstKey}`]: this._doc._id } },
            { $project: { __intermediate_doc: 0 } }
        );

        return builder;
    }

    morphMany(RelatedModel, name) {
        const type = this.constructor.name;
        const id = this._doc._id;

        return RelatedModel.query().where(`${name}_id`, id).where(`${name}_type`, type);
    }

    async morphTo(name) {
        const id = this._doc[`${name}_id`];
        const type = this._doc[`${name}_type`];

        if (!id || !type) return null;

        // 1) Prefer explicit registry (correct collectionName overrides)
        let Related = Model.resolve(type);

        // 2) Fallback: infer collection name (simple pluralizer) and cache a dynamic model
        if (!Related) {
            const collectionName = type.toLowerCase() + "s";
            const dbName = this.constructor._dbName;
            const cacheKey = `${dbName ?? ""}\u0000${collectionName}`;

            Related = Model._dynamicMorphModels.get(cacheKey);
            if (!Related) {
                Related = class DynamicModel extends Model {
                    static get collectionName() {
                        return collectionName;
                    }
                };
                // Bind to the same DB context as the parent model (if any).
                if (dbName !== undefined) Related._dbName = dbName;
                Model._dynamicMorphModels.set(cacheKey, Related);
            }
        }

        return Related.query().find(id);
    }

    // ==========================================
    // Hydration helpers
    // ==========================================

    static _hydrateOne(doc) {
        return doc ? new this(doc) : null;
    }

    static _hydrateMany(docs) {
        if (!docs || docs.length === 0) return [];
        const out = new Array(docs.length);
        for (let i = 0; i < docs.length; i++) out[i] = new this(docs[i]);
        return out;
    }

    // ==========================================
    // Mongosh parity & collection-level helpers
    // ==========================================

    static async createIndex(keySpec, options) {
        return this._collection().createIndex(keySpec, options);
    }

    static async createIndexes(indexSpecs, options) {
        return this._collection().createIndexes(indexSpecs, options);
    }

    static async dropIndex(indexName) {
        return this._collection().dropIndex(indexName);
    }

    static async dropIndexes(options) {
        return this._collection().dropIndexes(options);
    }

    static async getIndexes() {
        return this._collection().getIndexes();
    }

    static async listIndexes() {
        return this._collection().listIndexes();
    }

    static async reIndex() {
        return this._collection().reIndex();
    }

    static async hideIndex(indexName) {
        return this._collection().hideIndex(indexName);
    }

    static async unhideIndex(indexName) {
        return this._collection().unhideIndex(indexName);
    }

    static async distinct(key, filter, options) {
        return this._collection().distinct(key, filter, options);
    }

    static watch(pipeline, options) {
        return this._collection().watch(pipeline, options);
    }

    static async bulkWrite(operations, options) {
        return this._collection().bulkWrite(operations, options);
    }

    // ==========================================
    // Stats & diagnostics
    // ==========================================

    static async stats(options) {
        return this._collection().stats(options);
    }

    static async dataSize() {
        return this._collection().dataSize();
    }

    static async storageSize() {
        return this._collection().storageSize();
    }

    static async totalIndexSize() {
        return this._collection().totalIndexSize();
    }

    static async totalSize() {
        return this._collection().totalSize();
    }

    static async isCapped() {
        return this._collection().isCapped();
    }

    static async latencyStats(options) {
        return this._collection().latencyStats(options);
    }

    // ==========================================
    // Management
    // ==========================================

    static async validate(options) {
        return this._collection().validate(options);
    }

    static async renameCollection(newName, dropTarget) {
        return this._collection().renameCollection(newName, dropTarget);
    }

    static async drop() {
        return this._collection().drop();
    }

    static async mapReduce(map, reduce, options) {
        return this._collection().mapReduce(map, reduce, options);
    }

    static explain(verbosity) {
        return this._collection().explain(verbosity);
    }

    // ==========================================
    // Sharding
    // ==========================================

    static async getShardDistribution() {
        return this._collection().getShardDistribution();
    }

    static async getShardVersion() {
        return this._collection().getShardVersion();
    }

    static async analyzeShardKey(key) {
        return this._collection().analyzeShardKey(key);
    }

    static async configureQueryAnalyzer(options) {
        return this._collection().configureQueryAnalyzer(options);
    }

    // ==========================================
    // Legacy / Deprecated
    // ==========================================

    static async count(filter, options) {
        return this._collection().count(filter, options);
    }

    static async remove(filter, options) {
        return this._collection().remove(filter, options);
    }

    static async findAndModify(options) {
        return this._collection().findAndModify(options);
    }

    // ==========================================
    // Hydrated lookup helpers
    // ==========================================

    static async findById(id, options = {}) {
        const doc = await this._collection().findById(id, options);
        return this._hydrateOne(doc);
    }

    static async findBy(field, value, options = {}) {
        const doc = await this._collection().findBy(field, value, options);
        return this._hydrateOne(doc);
    }

    static async findAllBy(field, value, options = {}) {
        const docs = await this._collection().findAllBy(field, value, options);
        return this._hydrateMany(docs);
    }

    static async findByEmail(email, options = {}) {
        const doc = await this._collection().findByEmail(email, options);
        return this._hydrateOne(doc);
    }

    static async findByUsername(username, options = {}) {
        const doc = await this._collection().findByUsername(username, options);
        return this._hydrateOne(doc);
    }

    static async exists(filter = {}) {
        return this._collection().exists(filter);
    }

    static async pluck(field, filter = {}) {
        return this._collection().pluck(field, filter);
    }

    static async random(size = 1) {
        const docs = await this._collection().random(size);
        return this._hydrateMany(docs);
    }

    static async latest(limit = 1) {
        const docs = await this._collection().latest(limit);
        return this._hydrateMany(docs);
    }

    static async oldest(limit = 1) {
        const docs = await this._collection().oldest(limit);
        return this._hydrateMany(docs);
    }

    static async chunk(size, callback) {
        const col = this._collection();
        return col.chunk(size, async (batch) => {
            const models = this._hydrateMany(batch);
            return callback(models);
        });
    }

    // ==========================================
    // Native Driver pass-throughs (raw driver behavior)
    // ==========================================

    static async insertOne(doc, options) {
        return this._collection().insertOne(doc, options);
    }

    static async insertMany(docs, options) {
        return this._collection().insertMany(docs, options);
    }

    /**
     * Universal Find.
     * - If arg is ID (string/ObjectId) -> Promise<Model> (ORM Mode)
     * - If arg is Filter (Object) -> FindCursor (Driver Mode)
     */
    static find(arg, options) {
        if (typeof arg === "string" || arg instanceof ObjectId) {
            return this.query().find(arg);
        }
        return this._collection().find(arg || {}, options);
    }

    static async findOne(filter, options) {
        return this._collection().findOne(filter, options);
    }

    static async estimatedDocumentCount(options) {
        return this._collection().estimatedDocumentCount(options);
    }

    static async countDocuments(filter, options) {
        return this._collection().countDocuments(filter, options);
    }

    static aggregate(pipeline, options) {
        return this._collection().aggregate(pipeline, options);
    }

    static async updateOne(filter, update, options) {
        return this._collection().updateOne(filter, update, options);
    }

    static async updateMany(filter, update, options) {
        return this._collection().updateMany(filter, update, options);
    }

    static async replaceOne(filter, replacement, options) {
        return this._collection().replaceOne(filter, replacement, options);
    }

    // Raw (driver-mode) atomic helpers
    static async findOneAndUpdate(filter, update, options) {
        return this._collection().findOneAndUpdate(filter, update, options);
    }

    static async findOneAndReplace(filter, replacement, options) {
        return this._collection().findOneAndReplace(filter, replacement, options);
    }

    static async deleteOne(filter, options) {
        return this._collection().deleteOne(filter, options);
    }

    static async deleteMany(filter, options) {
        return this._collection().deleteMany(filter, options);
    }

    static async findOneAndDelete(filter, options) {
        return this._collection().findOneAndDelete(filter, options);
    }

    // Hydrated variants (opt-in, no behavior changes to existing raw pass-throughs)
    static async findOneAndUpdateModel(filter, update, options) {
        const doc = await this._collection().findOneAndUpdate(filter, update, options);
        return this._hydrateOne(doc);
    }

    static async findOneAndDeleteModel(filter, options) {
        const doc = await this._collection().findOneAndDelete(filter, options);
        return this._hydrateOne(doc);
    }

    // ==========================================
    // Atlas Search Indexes
    // ==========================================

    static async createSearchIndex(description) {
        return this._collection().createSearchIndex(description);
    }

    static async createSearchIndexes(descriptions) {
        return this._collection().createSearchIndexes(descriptions);
    }

    static async dropSearchIndex(name) {
        return this._collection().dropSearchIndex(name);
    }

    static async updateSearchIndex(name, definition) {
        return this._collection().updateSearchIndex(name, definition);
    }

    static async listSearchIndexes(options = {}) {
        return this._collection().listSearchIndexes(options);
    }
}

```

6. Mongo: src/rawmongo/orm/mongo.js

```js


'use strict';

// src/rawmongo/orm/mongo.js
import { Collection } from "../driver/collection.js";
import { Model } from "./model.js"; // Import strictly for shared client reference if needed

/**
 * Pillar 3: Mongo (The True Native Driver Replica)
 * * A lightweight factory that returns a raw Driver Collection instance.
 * It strictly mimics the MongoDB Node.js Driver API and mongosh behavior.
 * * Usage:
 * const users = new Mongo('users');
 * await users.insertOne({ name: 'Alice' }); // Exact Native Driver
 */
export class Mongo {
    static _client = null;
    static _dbName = null;

    /**
     * @param {string} collectionName - The name of the collection.
     * @param {Object} options - { dbName, client }
     * @returns {Collection} - Returns a raw driver Collection instance.
     */
    constructor(collectionName, options = {}) {
        // 1. Resolve Client (Shared with Model for convenience, or standalone)
        const client = options.client || Mongo._client || Model._client;
        if (!client) {
            throw new Error("Mongo: Client not connected. Call Mongo.setClient(client) first.");
        }

        // 2. Resolve Database
        const dbName = options.dbName || Mongo._dbName || Model._dbName || "test";

        // 3. Return the Native Driver Collection
        // This effectively makes 'new Mongo()' an alias for 'client.db().collection()'
        return client.db(dbName).collection(collectionName);
    }

    // ==========================================
    // Configuration
    // ==========================================

    static setClient(client) {
        Mongo._client = client;
    }

    static setDbName(name) {
        Mongo._dbName = name;
    }

    // ==========================================
    // Static Shortcuts (Shell-like)
    // ==========================================

    /**
     * Alias for `new Mongo(name)`.
     * Usage: Mongo.collection('users').find(...)
     */
    static collection(name, options = {}) {
        return new Mongo(name, options);
    }

    /**
     * Alias for accessing a collection (Mongosh style).
     * Usage: Mongo.get('users').find(...)
     */
    static get(name) {
        return new Mongo(name);
    }

    /**
     * Access a specific database (returns a Db instance, not Collection).
     * Usage: Mongo.db('admin').command({ ping: 1 })
     */
    static db(name) {
        const client = Mongo._client || Model._client;
        if (!client) throw new Error("Mongo: Client not connected.");
        return client.db(name);
    }

    /**
     * Start a fluent query builder for a collection.
     * Usage: Mongo.table('users').where(...)
     */
    static table(name) {
        // new Mongo(name) returns a Collection instance
        // Collection instance has .table() method which returns QueryBuilder
        return new Mongo(name).table();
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