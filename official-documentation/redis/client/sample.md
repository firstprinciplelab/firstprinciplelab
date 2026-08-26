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

**Module name:** `Rawnode Redis Client`
**Module path:** `src/redis/client.js`
**Source code:** (provided below)

```js
'use strict';

// src/redis/client.js

import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';

import { RedisConnection } from './core/connection.js';
import {
  encodeCommandParts,
  encodePipeline,
  encodePublish,
  encodePublishBuffer,
} from './utils/encoders.js';

import { KeyMutationChain } from './skins/fluent/chain.js';
import { PubSubManager } from './core/pubsub.js';
import { CommandEnvelope } from './dispatch/CommandEnvelope.js';
import { WireReplyQueue } from './dispatch/WireReplyQueue.js';
import { ScriptManager } from './utils/scripts.js';
import { TransactionChain } from './skins/fluent/transaction.js';
import { StreamManager } from './utils/streams.js';
import { JsonStringifyPool } from './utils/json-stringify-pool.js';
import { normalizeRedisOptions } from './config/options.js';
import { CommandTicket, createTicketError } from './dispatch/CommandTicket.js';
import { ProtocolDemultiplexer } from './protocol/ProtocolDemultiplexer.js';
import { assertCommandAllowed, getCommandMetadata } from './commands/metadata.js';
import { redactRedisCommand, redactError } from './security/redaction.js';
import { RedisHealth, RedisObservability } from './observability/index.js';
import { ConnectionPool } from './pool/ConnectionPool.js';
import { RedisNamespaceClient, RedisCodecClient, codecs } from './features/codecs/index.js';
import { ClientTrackingCache } from './features/tracking/ClientTrackingCache.js';
import { FunctionManager as RedisFunctionManager } from './features/functions/FunctionManager.js';
import { RedisPrimitives } from './features/primitives/index.js';
import { EnterpriseStreams } from './features/streams/EnterpriseStreams.js';
import { installCommandMethods } from './commands/methods.js';
import { RawNodeRedisError as BaseRawNodeRedisError } from './public/errors.js';

export class RawNodeRedisError extends BaseRawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RawNodeRedisError', code: options.code || 'REDIS_CLIENT_ERROR' });
    this.pending = options.pending;
    this.retryClass = options.retryClass;
    this.ticketId = options.ticketId;
  }
}

function createClientMetrics() {
  return {
    createdAt: Date.now(),

    commandsSent: 0,
    commandsResolved: 0,
    commandsRejected: 0,
    redisErrors: 0,
    localErrors: 0,

    pending: 0,
    maxPendingSeen: 0,
    pendingUnderflows: 0,
    lateReplies: 0,
    timeouts: 0,
    aborts: 0,
    ambiguousWrites: 0,
    deniedCommands: 0,
    pushes: 0,

    pipelines: 0,
    pipelineCommands: 0,

    publishes: 0,
    publishBytes: 0,
    publisherWrites: 0,

    pubsubMessages: 0,

    jsonStringifyOffloads: 0,
    jsonStringifySyncFallbacks: 0,

    reconnects: 0,
    disconnects: 0,
    closes: 0,
    destroys: 0,

    lastError: null,
  };
}

function cloneClientMetrics(m, client) {
  return {
    status: client.status,
    ready: client.isReady(),
    commandsSent: m.commandsSent,
    commandsResolved: m.commandsResolved,
    commandsRejected: m.commandsRejected,
    redisErrors: m.redisErrors,
    localErrors: m.localErrors,
    pending: client.pendingQueue?.length || 0,
    maxPendingSeen: m.maxPendingSeen,
    pendingUnderflows: m.pendingUnderflows,
    lateReplies: m.lateReplies,
    timeouts: m.timeouts,
    aborts: m.aborts,
    ambiguousWrites: m.ambiguousWrites,
    deniedCommands: m.deniedCommands,
    pushes: m.pushes,
    pipelines: m.pipelines,
    pipelineCommands: m.pipelineCommands,
    publishes: m.publishes,
    publishBytes: m.publishBytes,
    publisherWrites: m.publisherWrites,
    pubsubMessages: m.pubsubMessages,
    jsonStringifyOffloads: m.jsonStringifyOffloads,
    jsonStringifySyncFallbacks: m.jsonStringifySyncFallbacks,
    reconnects: m.reconnects,
    disconnects: m.disconnects,
    closes: m.closes,
    destroys: m.destroys,
    uptimeMs: Date.now() - m.createdAt,
    lastError: m.lastError,
  };
}

function normalizeCommandName(args, fallback = undefined) {
  if (fallback) return String(fallback).toUpperCase();
  if (!Array.isArray(args) || args.length === 0) return undefined;
  const first = args[0];
  return Buffer.isBuffer(first) ? first.toString('utf8').toUpperCase() : String(first).toUpperCase();
}

function assertCommandArray(args) {
  if (!Array.isArray(args) || args.length === 0) {
    throw new RawNodeRedisError('Redis command must be a non-empty array.', {
      code: 'REDIS_COMMAND_INVALID',
    });
  }
}

function maybeByteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (value instanceof Uint8Array) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  return Buffer.byteLength(String(value));
}

function redactedCommandPreview(args) {
  return redactRedisCommand(args);
}


export class RawNodeRedis extends EventEmitter {
  constructor(options = {}) {
    super();
    options = normalizeRedisOptions(options);
    this.options = options;
    this.status = 'wait';
    this._closed = false;
    this._destroyed = false;
    this._closing = false;

    const obs = options.observability && typeof options.observability === 'object'
      ? options.observability
      : {};

    this._observable = obs.enabled === true || options.observable === true;
    this._metricsEnabled = obs.metrics !== false;
    this._redactEvents = obs.redact !== false;
    this._eventsDispatcher = obs.events || options.events || null;
    this._logger = obs.logger || options.logger || null;
    this._failFastWhenClosed = options.failFastWhenClosed !== false;

    this._metrics = createClientMetrics();
    this._observability = new RedisObservability({
      ...(options.observability || {}),
      enabled: options.observability?.metrics !== false,
    });
    this._health = new RedisHealth(this, options.health || {});
    this._rolePools = new Map();
    this._tombstoneTimer = null;
    this._tombstoneResetting = false;

    this.connection = new RedisConnection(options);



    // Optional publish-only connection (absurd throughput mode).
    // Uses CLIENT REPLY OFF (by default) to avoid reply traffic + any pendingQueue pressure.
    const pub = (options.publisher && typeof options.publisher === 'object') ? options.publisher : null;

    this._publisherEnabled = !!(pub && pub.enabled);
    this._publisherUseForPublish = !!(pub && pub.useForPublish);
    this._publisherReplyOff = pub ? (pub.replyOff !== false) : true;
    this._publisherFallbackToMain = pub ? (pub.fallbackToMain !== false) : true;
    this._publisherSetName = pub && pub.name ? String(pub.name) : '';

    this.publisher = null;


    if (this._publisherEnabled) {
      const pubOpts = { ...options };
      if (pub && pub.maxOfflineQueue != null) pubOpts.maxOfflineQueue = pub.maxOfflineQueue;

      // Publisher bootstrap is completed before the connection switches to
      // write-only drain mode. This keeps ACL/TLS/SELECT/SETNAME compatible
      // while retaining CLIENT REPLY OFF throughput after readiness.
      pubOpts.writeOnly = (pub && pub.writeOnly === false) ? false : true;
      pubOpts.clientReplyOff = this._publisherReplyOff;
      const publisherName = this._publisherSetName || pubOpts.clientName || pubOpts.name;
      pubOpts.clientName = publisherName;
      pubOpts.name = publisherName;
      pubOpts.role = 'publisher';

      this.publisher = new RedisConnection(pubOpts);

    }


    // Only commands committed to the socket stream enter this FIFO. Offline
    // commands remain in the transport admission queue and cannot steal replies.
    this.pendingQueue = new WireReplyQueue({
      nodePool: true,
      maxPoolSize: 4096,
      metrics: options.observability?.enabled === true,
    });


    this._demux = new ProtocolDemultiplexer({
      emit: (event, payload) => {
        if (event === 'push') this._metrics.pushes++;
        this._emitSafe(event, payload);
      },
      onInvalidation: (keys) => this._trackingCache?.invalidate(keys),
      onPubSub: (frame) => this.pubsub?._handlePushFrame?.(frame),
    });


    // Feature managers wrap the existing high-performance command path.
    this.scripts = new ScriptManager(
      this,
      (options.scripts && typeof options.scripts === 'object') ? options.scripts : {}
    );

    this.streams = new StreamManager(
      this,
      (options.streams && typeof options.streams === 'object') ? options.streams : {}
    );

    this.functions = new RedisFunctionManager(this, options.functions || {});
    this.primitives = new RedisPrimitives(this, options.primitives || {});
    this.enterpriseStreams = new EnterpriseStreams(this, this.streams);
    this._trackingCache = options.tracking?.enabled === true && options.tracking?.cache !== false
      ? new ClientTrackingCache(this, {
          ...(typeof options.tracking.cache === 'object' ? options.tracking.cache : {}),
          mode: options.tracking.mode,
        })
      : null;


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

    // Worker-side serialization policy only. The pool still owns lifecycle/overflow.
    this._jsonStringifyWorkerOptions =
      (js && js.workerOptions && typeof js.workerOptions === 'object')
        ? js.workerOptions
        : ((js && js.serialization && typeof js.serialization === 'object') ? js.serialization : {});

    // Pool-side scheduling/lifecycle/backpressure options.
    // json-stringify-worker.js still owns the actual serialization policy.
    this._jsonStringifyPoolOptions = {
      workers: this._jsonStringifyWorkers,
      maxInFlight: this._jsonStringifyMaxInFlight,
      maxWorkerInFlight: js && js.maxWorkerInFlight,
      maxQueued: js && js.maxQueued,
      maxQueuedBytes: js && js.maxQueuedBytes,
      overflow: this._jsonStringifyOverflow,
      strategy: js && js.strategy,
      timeoutMs: js && js.timeoutMs,
      closeTimeoutMs: js && js.closeTimeoutMs,
      respawn: js && js.respawn,
      maxRespawnsPerWorker: js && js.maxRespawnsPerWorker,
      respawnWindowMs: js && js.respawnWindowMs,
      respawnBackoffMs: js && js.respawnBackoffMs,
      respawnBackoffMaxMs: js && js.respawnBackoffMaxMs,
      workerOptions: this._jsonStringifyWorkerOptions,
    };

    this._jsonStringifyPool = null;

    this.pubsub = new PubSubManager(options, (event, ...args) => {
      this.emit(event, ...args);
    });

    this._init();
  }
  get ready() {
    return this.isReady();
  }

  isReady() {
    return this.connection?.status === 'ready';
  }

  isConnecting() {
    return this.connection?.isConnecting?.() === true;
  }

  isClosed() {
    return this._closed === true || this._destroyed === true || this.connection?.status === 'closed';
  }

  /** Explicit connect() is useful for lazy and manually managed clients. */
  connect() {
    this._closed = false;
    this._destroyed = false;
    this._closing = false;
    this.status = 'connecting';

    this.connection.connect();

    if (this.publisher && !this.publisher.isReady?.() && !this.publisher.isConnecting?.()) {
      this.publisher.connect();
    }

    return this;
  }

  connectAsync({ timeoutMs = this.options.connectTimeout || 10_000, signal } = {}) {
    if (this.isReady()) return Promise.resolve(this);
    if (signal?.aborted) {
      return Promise.reject(new RawNodeRedisError('Redis connect aborted.', {
        code: 'REDIS_CONNECT_ABORTED',
        delivery: 'not_admitted',
      }));
    }

    this.connect();

    return new Promise((resolve, reject) => {
      let done = false;
      let timer = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.off('ready', onReady);
        this.off('error', onError);
        signal?.removeEventListener?.('abort', onAbort);
      };
      const finish = (handler, value) => {
        if (done) return;
        done = true;
        cleanup();
        handler(value);
      };
      const onReady = () => finish(resolve, this);
      const onError = (error) => finish(reject, error);
      const onAbort = () => finish(reject, new RawNodeRedisError('Redis connect aborted.', {
        code: 'REDIS_CONNECT_ABORTED',
        delivery: 'not_admitted',
      }));

      this.once('ready', onReady);
      this.once('error', onError);
      signal?.addEventListener?.('abort', onAbort, { once: true });

      if (timeoutMs > 0) {
        timer = setTimeout(() => finish(reject, new RawNodeRedisError(
          `Redis connect timeout after ${timeoutMs}ms.`,
          { code: 'REDIS_CONNECT_TIMEOUT', delivery: 'not_admitted' },
        )), timeoutMs);
        timer.unref?.();
      }

      if (this.isReady()) onReady();
    });
  }

  /** Start a connection-affine Redis transaction. */
  multi(options = {}) {
    return new TransactionChain(this, options);
  }

  transaction(optionsOrHandler = {}, maybeHandler = undefined) {
    if (typeof optionsOrHandler === 'function') {
      return this.withTransaction({}, async ({ tx }) => optionsOrHandler(tx));
    }
    if (typeof maybeHandler === 'function') {
      return this.withTransaction(optionsOrHandler || {}, maybeHandler);
    }
    return new TransactionChain(this, optionsOrHandler || {});
  }

  tx(optionsOrHandler = {}, maybeHandler = undefined) {
    return this.transaction(optionsOrHandler, maybeHandler);
  }

  async withTransaction(options = {}, handler) {
    if (typeof handler !== 'function') {
      throw new TypeError('withTransaction(options, handler) expects a handler function.');
    }

    const retries = Number.isSafeInteger(Number(options.retries))
      ? Math.max(0, Number(options.retries))
      : 0;
    let lastResult;

    for (let attempt = 0; attempt <= retries; attempt++) {
      const tx = new TransactionChain(this, options);
      try {
        if (Array.isArray(options.watch) && options.watch.length > 0) {
          await tx.watchNow(...options.watch);
        }

        const result = await handler({ redis: this, tx, attempt });
        if (tx.isExecuted() || tx.isDiscarded()) lastResult = result;
        else if (result !== undefined && tx.isEmpty()) {
          await tx.discard();
          lastResult = result;
        } else {
          lastResult = await tx.exec(options);
        }
      } catch (error) {
        await tx.dispose?.().catch?.(() => {});
        throw error;
      }

      // EXEC returns null when WATCH detects a concurrent modification.
      if (lastResult !== null) return lastResult;
    }

    return lastResult;
  }

  _init() {
    this.connection.on('ready', () => {
      this.status = 'ready';
      this._emitSafe('ready', { status: this.status });
    });

    this.connection.on('reconnecting', (info) => {
      this.status = 'reconnecting';
      this._metrics.reconnects++;
      this._emitSafe('reconnecting', info);
    });

    this.connection.on('end', () => {
      this.status = 'ended';
      this._emitSafe('end');
    });

    const hardFail = (err) => {
      this._recordError(err, err?.redis ? 'redisErrors' : 'localErrors');
      this._observability.record('connection:error', { error: redactError(err) });
      if (this.listenerCount('error') > 0) this._emitSafe('error', err);
    };

    this.connection.on('error', hardFail);

    if (this.publisher) {
      this.publisher.on('ready', () => {
        this._emitSafe('publisher:ready', {
          writeOnly: !!this.publisher.writeOnly,
          replyOff: this._publisherReplyOff,
          name: this._publisherSetName || undefined,
        });
      });

      this.publisher.on('reconnecting', (info) => this._emitSafe('publisher:reconnecting', info));
      this.publisher.on('end', () => this._emitSafe('publisher:end'));
      this.publisher.on('disconnect', ({ hadError } = {}) => {
        this._emitSafe('publisher:disconnect', { hadError });
      });
      this.publisher.on('drain', () => this._emitSafe('publisher:drain'));

      this.publisher.on('error', (err) => {
        this._recordError(err, 'localErrors');
        if (this.listenerCount('publisher:error') > 0) this._emitSafe('publisher:error', err);
        else if (this.listenerCount('error') > 0) this._emitSafe('error', err);
      });

      if (this.options.autoConnect !== false && this.options.lazyConnect !== true) {
        this.publisher.connect();
      }
    }

    this.connection.on('disconnect', ({ hadError, error, status } = {}) => {
      this.status = 'disconnected';
      this._metrics.disconnects++;
      // A reconnect may land on a process that has not loaded the same Lua or
      // Redis Function state. Preserve optimistic execution while making the
      // deployment manifests honest and allowing NOSCRIPT recovery to run.
      this.scripts?.markUnloaded?.();
      this.functions?.invalidate?.();

      const err = error || Object.assign(
        new Error(`Redis connection lost${hadError ? ' (hadError=true)' : ''}`),
        { code: 'REDIS_DISCONNECT' }
      );

      this._rejectAllPending(err);
      this._emitSafe('disconnect', { hadError, status, error: err });
    });

    this.connection.on('response', (results) => {
      for (const frame of results) {
        const routed = this._demux.route(frame);
        if (routed.kind !== 'reply') continue;

        const ticket = this.pendingQueue.shift();
        if (!ticket) {
          const err = new RawNodeRedisError('Redis response received without a pending command.', {
            code: 'REDIS_RESPONSE_WITHOUT_PENDING',
            pending: this.pendingQueue.length,
          });
          this._metrics.pendingUnderflows++;
          this._recordError(err, 'localErrors');
          this._observability.metrics.inc('pending_underflows_total');
          this._observability.record('pending:underflow', { error: redactError(err) });
          this._emitSafe('pending:underflow', { error: err });
          continue;
        }

        this._metrics.pending = this.pendingQueue.length;
        this._observability.metrics.set('pending_commands', this.pendingQueue.length);
        if (this.pendingQueue.length === 0) this._emitSafe('pending:empty', { pending: 0 });

        if (routed.value instanceof Error) {
          this._metrics.commandsRejected++;
          this._metrics.redisErrors++;
          ticket.rejectWire(routed.value, { delivery: 'reply_received', ambiguous: false });
          this._observability.metrics.inc('command_errors_total', 1, { command: ticket.command || 'UNKNOWN', source: 'redis' });
          this._observability.record('command:error', { command: ticket.command, error: redactError(routed.value), durationMs: ticket.durationMs() });
        } else {
          const outcome = ticket.resolveWire(routed.value, routed.attributes);
          if (outcome.late) {
            this._metrics.lateReplies++;
            this._observability.metrics.inc('late_replies_total', 1, { command: ticket.command || 'UNKNOWN' });
            this._observability.record('command:late-reply', { command: ticket.command, durationMs: ticket.durationMs() });
          } else {
            this._metrics.commandsResolved++;
            this._observability.metrics.inc('commands_total', 1, { command: ticket.command || 'UNKNOWN', outcome: 'resolved' });
            this._observability.metrics.observe('command_duration_seconds', ticket.durationMs() / 1000, { command: ticket.command || 'UNKNOWN' });
          }
        }
        this._scheduleTombstonePressureCheck();
      }
    });

    if (this.options.autoConnect !== false && this.options.lazyConnect !== true) {
      this.connection.connect();
    }
  }

  _rejectAllPending(err) {
    const delivery = err?.delivery || 'possibly_written';
    if (err && typeof err === 'object') {
      err.delivery ??= delivery;
      err.ambiguous ??= delivery === 'possibly_written';
    }

    this.pendingQueue.rejectAll(err, delivery);
    this._clearTombstoneTimer();
    this._metrics.pending = 0;
    this._observability.metrics.set('pending_commands', 0);
    this._emitSafe('pending:empty', { pending: 0 });
  }


  _clearTombstoneTimer() {
    if (this._tombstoneTimer) clearTimeout(this._tombstoneTimer);
    this._tombstoneTimer = null;
  }

  _scheduleTombstonePressureCheck() {
    this._clearTombstoneTimer();
    const stats = this.pendingQueue.tombstoneStats();
    if (!stats.count) return stats;

    const policy = this.options.timeouts || {};
    const maxCount = Math.max(0, Number(policy.maxTombstones) || 0);
    const maxAgeMs = Math.max(0, Number(policy.maxTombstoneAgeMs) || 0);
    const overCount = maxCount > 0 && stats.count > maxCount;
    const overAge = maxAgeMs > 0 && stats.oldestAgeMs >= maxAgeMs;

    this._observability.metrics.set('tombstones', stats.count);
    this._observability.metrics.set('oldest_tombstone_age_seconds', stats.oldestAgeMs / 1000);

    if (overCount || overAge) {
      this._handleTombstonePressure({ ...stats, maxCount, maxAgeMs, overCount, overAge });
      return stats;
    }

    if (maxAgeMs > 0) {
      const remaining = Math.max(1, maxAgeMs - stats.oldestAgeMs);
      this._tombstoneTimer = setTimeout(() => this._scheduleTombstonePressureCheck(), remaining);
      this._tombstoneTimer.unref?.();
    }
    return stats;
  }

  _handleTombstonePressure(details) {
    this._observability.metrics.inc('tombstone_pressure_total');
    this._observability.record('tombstone:pressure', details);
    this._emitSafe('tombstone:pressure', details);

    if (this.options.timeouts?.disconnectOnTombstonePressure !== true || this._tombstoneResetting) return;
    this._tombstoneResetting = true;
    const error = new RawNodeRedisError('Redis command timeout tombstones exceeded the configured safety budget.', {
      code: 'REDIS_TOMBSTONE_PRESSURE',
      delivery: 'possibly_written',
      ambiguous: true,
      fatal: true,
      pending: this.pendingQueue.length,
      details,
    });

    try {
      this._rejectAllPending(error);
      this.connection.reconnect({ reason: 'tombstone-pressure' });
    } finally {
      queueMicrotask(() => { this._tombstoneResetting = false; });
    }
  }

  _recordError(err, bucket = 'localErrors') {
    if (bucket && typeof this._metrics[bucket] === 'number') {
      this._metrics[bucket]++;
    }

    this._metrics.lastError = {
      code: err?.code,
      message: err?.message || String(err),
      at: Date.now(),
    };
  }

  _emitSafe(event, payload = undefined) {
    const listeners = typeof this.rawListeners === 'function'
      ? this.rawListeners(event)
      : this.listeners(event);

    for (const listener of listeners) {
      try {
        listener.call(this, payload);
      } catch {}
    }

    if (!this._observable) return;

    const dispatcher = this._eventsDispatcher;
    if (!dispatcher) return;

    const name = `redis:${event}`;

    try {
      if (typeof dispatcher.dispatch === 'function') {
        Promise.resolve(dispatcher.dispatch(name, payload)).catch(() => {});
      } else if (typeof dispatcher.emit === 'function') {
        dispatcher.emit(name, payload);
      }
    } catch {}
  }

 

    _getJsonStringifyPool() {
    let pool = this._jsonStringifyPool;
    if (pool) return pool;

    pool = new JsonStringifyPool(this._jsonStringifyPoolOptions || {
      workers: this._jsonStringifyWorkers,
      maxInFlight: this._jsonStringifyMaxInFlight,
      overflow: this._jsonStringifyOverflow,
      workerOptions: this._jsonStringifyWorkerOptions || {},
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

  _shouldOffloadJsonStringify(value, thresholdBytes = this._jsonStringifyThresholdBytes) {
    const mode = this._jsonStringifyMode;
    if (mode === 'never') return false;
    if (mode === 'always') return true;

    // auto mode heuristics
    if (value == null) return false;

    const t = typeof value;

    if (t === 'string') {
      return Buffer.byteLength(value, 'utf8') >= thresholdBytes;
    }
    if (t === 'number' || t === 'boolean') return false;

    // Buffers / TypedArrays / ArrayBuffers: JSON.stringify can be massive
    if (Buffer.isBuffer(value)) {
      return value.byteLength >= thresholdBytes;
    }
    if (value instanceof ArrayBuffer) {
      return value.byteLength >= thresholdBytes;
    }
    if (ArrayBuffer.isView(value)) {
      return value.byteLength >= thresholdBytes;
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



  _sendEncoded(parts, options = {}, meta = {}) {
    if (this._destroyed || this._closing || (this._closed && this._failFastWhenClosed)) {
      return Promise.reject(new RawNodeRedisError('Redis client is closed.', {
        code: 'REDIS_CLIENT_CLOSED',
        command: meta.command,
        pending: this.pendingQueue.length,
        delivery: 'not_admitted',
      }));
    }

    const command = meta.command || options.commandName;
    const metadata = meta.metadata || getCommandMetadata(command);
    const timeoutMs = options.timeoutMs ?? this.options.timeouts?.defaultMs ?? 0;

    const ticket = new CommandTicket({
      command,
      argsPreview: meta.argsPreview,
      metadata,
      hooks: {
        unrefTimers: this.options.unrefTimers === true,
        onTimeout: (current, error) => {
          this._metrics.timeouts++;
          if (error.ambiguous) this._metrics.ambiguousWrites++;
          this._observability.metrics.inc('timeouts_total', 1, { command: current.command || 'UNKNOWN' });
          this._observability.record('command:timeout', {
            command: current.command,
            delivery: error.delivery,
            ambiguous: error.ambiguous,
          });
          this._emitSafe('command:timeout', { command: current.command, error });
          this._scheduleTombstonePressureCheck();
        },
        onAbort: (current, error) => {
          this._metrics.aborts++;
          if (error.ambiguous) this._metrics.ambiguousWrites++;
          this._observability.metrics.inc('aborts_total', 1, { command: current.command || 'UNKNOWN' });
          this._observability.record('command:abort', {
            command: current.command,
            delivery: error.delivery,
            ambiguous: error.ambiguous,
          });
          this._emitSafe('command:abort', { command: current.command, error });
          this._scheduleTombstonePressureCheck();
        },
      },
    });

    ticket.configureTimeout(timeoutMs, options.signal, (type) => createTicketError(
      type === 'abort' ? 'Redis command aborted.' : `Redis command timed out after ${timeoutMs}ms.`,
      type === 'abort' ? 'REDIS_COMMAND_ABORTED' : 'REDIS_COMMAND_TIMEOUT',
      ticket,
    ));

    const envelope = new CommandEnvelope(parts, [ticket], {
      atomic: true,
      meta: { command, argsPreview: meta.argsPreview },
      onCommit: () => {
        this.pendingQueue.push(ticket);
        this._metrics.commandsSent++;
        this._metrics.pending = this.pendingQueue.length;
        if (this.pendingQueue.length > this._metrics.maxPendingSeen) {
          this._metrics.maxPendingSeen = this.pendingQueue.length;
        }
        this._observability.metrics.set('pending_commands', this.pendingQueue.length);
        this._observability.record('command:committed', { command, ticketId: ticket.id });
      },
      onWritten: () => ticket.written({ delivery: 'written_reply_missing' }),
      onReject: (_current, error, delivery) => {
        this._metrics.commandsRejected++;
        this._recordError(error, 'localErrors');
        this._observability.metrics.inc('command_errors_total', 1, {
          command: command || 'UNKNOWN',
          source: 'admission',
        });
        this._observability.record('command:rejected', {
          command,
          error: redactError(error),
          delivery,
        });
      },
      onExpired: () => {
        this._observability.record('command:expired-before-commit', { command, ticketId: ticket.id });
      },
    });

    this._emitSafe('command:start', {
      command,
      pending: this.pendingQueue.length,
      argsPreview: meta.argsPreview,
      ticketId: ticket.id,
    });
    this._observability.record('command:start', { command, ticketId: ticket.id });

    let receipt;
    try {
      receipt = this.connection.submit(envelope);
    } catch (error) {
      envelope.reject(new RawNodeRedisError(error?.message || 'Redis command submission failed.', {
        code: 'REDIS_COMMAND_NOT_ADMITTED',
        command,
        delivery: 'not_admitted',
        cause: error,
      }), 'not_admitted');
      return ticket.promise;
    }

    if (receipt.accepted && ticket.state === 'created') {
      ticket.admitted({ delivery: receipt.status === 'queued-offline' ? 'queued_offline' : 'admitted' });
    }

    return ticket.promise;
  }

  sendCommand(args, options = {}) {
    const command = normalizeCommandName(args, options.commandName);

    try {
      assertCommandArray(args);
      const metadata = assertCommandAllowed(args, this.options.commandPolicy || {});

      if (
        metadata.blocking &&
        this.options.roles?.enabled === true &&
        options.dedicated !== false &&
        options.role !== 'blocking'
      ) {
        return this.withRole('blocking', (client) => client.sendCommand(args, { ...options, dedicated: false, role: 'blocking' }), {
          timeoutMs: options.acquireTimeoutMs,
          signal: options.signal,
        });
      }

      let encoded;
      try {
        encoded = encodeCommandParts(args);
      } catch (err) {
        throw new RawNodeRedisError(err?.message || 'Redis command encode failed.', {
          code: 'REDIS_COMMAND_ENCODE_FAILED', command, cause: err, delivery: 'not_admitted',
        });
      }

      return this._sendEncoded(encoded, options, {
        command,
        metadata,
        argsPreview: this._redactEvents ? redactedCommandPreview(args) : args.slice(),
      });
    } catch (err) {
      if (err?.code === 'REDIS_COMMAND_DENIED') {
        this._metrics.deniedCommands++;
        this._observability.metrics.inc('denied_commands_total', 1, { command: command || 'UNKNOWN' });
        this._observability.record('command:denied', { command });
      }
      return Promise.reject(err);
    }
  }
    /**
   * Pipeline API:
   *   await redis.pipeline([['SET','a','1'], ['GET','a']]);
   *
   * Builder API:
   *   const p = redis.pipeline();
   *   p.set('a', '1').get('a');
   *   await p.exec();
   */
  pipeline(commands = undefined, options = {}) {
    if (Array.isArray(commands)) {
      return this._executePipeline(commands, options);
    }

    const client = this;
    const state = { cmds: [] };

    const builder = {
      add(cmd) {
        state.cmds.push(cmd);
        return proxy;
      },
      raw(cmd) {
        state.cmds.push(cmd);
        return proxy;
      },
      clear() {
        state.cmds.length = 0;
        return proxy;
      },
      length() {
        return state.cmds.length;
      },
      commands() {
        return state.cmds.map((cmd) => cmd.slice());
      },
      exec(execOptions = {}) {
        return client._executePipeline(state.cmds, { ...options, ...execOptions })
          .finally(() => {
            state.cmds.length = 0;
          });
      },
    };

    const proxy = new Proxy(builder, {
      get(target, prop, receiver) {
        if (prop === 'then') return undefined;
        if (prop in target) return Reflect.get(target, prop, receiver);
        if (typeof prop === 'symbol') return undefined;

        return (...args) => {
          state.cmds.push([String(prop).toUpperCase(), ...args]);
          return proxy;
        };
      },
    });

    return proxy;
  }

  _executePipeline(commands, options = {}) {
    if (!Array.isArray(commands)) {
      return Promise.reject(new RawNodeRedisError('pipeline(commands) expects an array of command arrays.', {
        code: 'REDIS_COMMAND_INVALID', command: 'PIPELINE', delivery: 'not_admitted',
      }));
    }
    if (commands.length === 0) {
      return Promise.resolve(options.detailed ? { results: [], commands: [], count: 0 } : []);
    }

    const metadata = [];
    try {
      for (const command of commands) {
        assertCommandArray(command);
        metadata.push(assertCommandAllowed(command, this.options.commandPolicy || {}));
      }
    } catch (error) {
      return Promise.reject(error);
    }

    let flatParts;
    try {
      flatParts = encodePipeline(commands);
    } catch (error) {
      return Promise.reject(new RawNodeRedisError(error?.message || 'Redis pipeline encode failed.', {
        code: 'REDIS_COMMAND_ENCODE_FAILED',
        command: 'PIPELINE',
        cause: error,
        delivery: 'not_admitted',
      }));
    }

    const timeoutMs = options.timeoutMs ?? this.options.timeouts?.defaultMs ?? 0;
    const tickets = commands.map((command, index) => {
      const name = normalizeCommandName(command);
      const ticket = new CommandTicket({
        command: name,
        argsPreview: this._redactEvents ? redactedCommandPreview(command) : command.slice(),
        metadata: metadata[index],
        hooks: {
          unrefTimers: this.options.unrefTimers === true,
          onTimeout: (current, error) => {
            this._metrics.timeouts++;
            if (error.ambiguous) this._metrics.ambiguousWrites++;
            this._observability.metrics.inc('timeouts_total', 1, { command: current.command || 'UNKNOWN' });
          },
          onAbort: (current, error) => {
            this._metrics.aborts++;
            if (error.ambiguous) this._metrics.ambiguousWrites++;
            this._observability.metrics.inc('aborts_total', 1, { command: current.command || 'UNKNOWN' });
          },
        },
      });
      ticket.configureTimeout(timeoutMs, options.signal, (type) => createTicketError(
        type === 'abort' ? 'Redis pipeline command aborted.' : `Redis pipeline command timed out after ${timeoutMs}ms.`,
        type === 'abort' ? 'REDIS_COMMAND_ABORTED' : 'REDIS_COMMAND_TIMEOUT',
        ticket,
      ));
      return ticket;
    });

    const envelope = new CommandEnvelope(flatParts, tickets, {
      atomic: true,
      meta: { command: 'PIPELINE', count: commands.length },
      onCommit: () => {
        this.pendingQueue.pushMany(tickets);
        this._metrics.commandsSent += tickets.length;
        this._metrics.pending = this.pendingQueue.length;
        if (this.pendingQueue.length > this._metrics.maxPendingSeen) {
          this._metrics.maxPendingSeen = this.pendingQueue.length;
        }
        this._observability.metrics.set('pending_commands', this.pendingQueue.length);
      },
      onWritten: () => {
        for (const ticket of tickets) ticket.written({ delivery: 'written_reply_missing' });
      },
      onReject: (_current, error, delivery) => {
        this._metrics.commandsRejected += tickets.length;
        this._observability.record('pipeline:rejected', {
          count: tickets.length,
          error: redactError(error),
          delivery,
        });
      },
      onExpired: () => this._observability.record('pipeline:expired-before-commit', { count: tickets.length }),
    });

    this._metrics.pipelines++;
    this._metrics.pipelineCommands += commands.length;
    this._observability.record('pipeline:start', { count: commands.length });

    let receipt;
    try {
      receipt = this.connection.submit(envelope);
    } catch (error) {
      envelope.reject(new RawNodeRedisError(error?.message || 'Redis pipeline submission failed.', {
        code: 'REDIS_COMMAND_NOT_ADMITTED',
        command: 'PIPELINE',
        delivery: 'not_admitted',
        cause: error,
      }), 'not_admitted');
      receipt = { accepted: false, status: 'rejected' };
    }

    if (receipt.accepted) {
      const delivery = receipt.status === 'queued-offline' ? 'queued_offline' : 'admitted';
      for (const ticket of tickets) {
        if (ticket.state === 'created') ticket.admitted({ delivery });
      }
    }

    return Promise.all(tickets.map((ticket) => ticket.promise)).then((results) => {
      this._observability.record('pipeline:success', { count: commands.length });
      if (!options.detailed) return results;
      return {
        results,
        commands: commands.map((command) => redactedCommandPreview(command)),
        count: commands.length,
      };
    });
  }

  chain(key, options = {}) {
    return new KeyMutationChain(this, key, options);
  }

  key(key, options = {}) {
    return this.chain(key, options);
  }

  forKey(key, options = {}) {
    return this.chain(key, options);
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

  ssubscribe(channels, handler) {
    return this.pubsub.ssubscribe(channels, handler);
  }

  sunsubscribe(channels) {
    return this.pubsub.sunsubscribe(channels);
  }

  ssubscribeJSON(channels, handler) {
    return this.pubsub.ssubscribeJSON(channels, handler);
  }

  spublish(channel, message, options = {}) {
    return this.sendCommand(['SPUBLISH', channel, message], options);
  }



  /**
   * Fire-and-forget publish on a dedicated publisher socket.
   *
   * With CLIENT REPLY OFF this gives maximum throughput but no per-command
   * acknowledgement. Use publish() on the main connection if you need Redis'
   * subscriber-count reply.
   */
  publishFast(channel, message) {
    if (!this.publisher) {
      throw new RawNodeRedisError('publishFast() requires options.publisher.enabled = true.', {
        code: 'REDIS_PUBLISHER_NOT_READY',
        command: 'PUBLISH',
      });
    }

    const parts = Buffer.isBuffer(message)
      ? encodePublishBuffer(channel, message)
      : encodePublish(channel, message);

    const ok = this.publisher.write(parts);

    this._metrics.publisherWrites++;
    this._metrics.publishes++;
    this._metrics.publishBytes += maybeByteLength(message);

    this._emitSafe('publish', {
      channel,
      fast: true,
      bytes: maybeByteLength(message),
      backpressured: ok === false,
    });

    return ok;
  }

  publish(channel, message) {
    if (this._publisherUseForPublish && this.publisher) {
      try {
        this.publishFast(channel, message);
        return Promise.resolve(-1);
      } catch (err) {
        if (!this._publisherFallbackToMain) return Promise.reject(err);
      }
    }

    let parts;
    try {
      parts = Buffer.isBuffer(message)
        ? encodePublishBuffer(channel, message)
        : encodePublish(channel, message);
    } catch (err) {
      return Promise.reject(new RawNodeRedisError(err?.message || 'Redis publish encode failed.', {
        code: 'REDIS_COMMAND_ENCODE_FAILED',
        command: 'PUBLISH',
        cause: err,
      }));
    }

    this._metrics.publishes++;
    this._metrics.publishBytes += maybeByteLength(message);

    return this._sendEncoded(parts, {}, {
      command: 'PUBLISH',
      argsPreview: ['PUBLISH', channel, '[redacted]'],
    });
  }

  publishBuffer(channel, buffer) {
    if (!Buffer.isBuffer(buffer)) {
      return Promise.reject(new RawNodeRedisError('publishBuffer(channel, buffer) expects a Buffer.', {
        code: 'REDIS_COMMAND_INVALID',
        command: 'PUBLISH',
      }));
    }

    return this.publish(channel, buffer);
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
    const {
      disableOffload = false,
      thresholdBytes = this._jsonStringifyThresholdBytes,
      offload,
      timeoutMs,
      signal,
      workerOptions,
    } = opts || {};

    const stringifySync = () => {
      const out = JSON.stringify(value);
      // Preserve the historical RawNode behavior for undefined payloads.
      return out === undefined ? 'undefined' : out;
    };

    if (!this._jsonStringifyEnabled || disableOffload || offload === false) {
      this._metrics.jsonStringifySyncFallbacks++;
      return this.publish(channel, stringifySync());
    }

    const shouldOffload = offload === true || this._shouldOffloadJsonStringify(value, thresholdBytes);
    if (!shouldOffload) {
      this._metrics.jsonStringifySyncFallbacks++;
      return this.publish(channel, stringifySync());
    }

    this._metrics.jsonStringifyOffloads++;
    this._emitSafe('json:stringify:offload', { channel, thresholdBytes });

    try {
      const buffer = await this._getJsonStringifyPool().stringifyToBuffer(value, channel, {
        timeoutMs,
        signal,
        workerOptions,
      });
      return this.publish(channel, buffer);
    } catch (error) {
      // `reject` is the strict non-blocking policy. The compatibility policy
      // falls back to the main thread when the worker pool is saturated.
      if (this._jsonStringifyOverflow === 'reject') throw error;
      this._metrics.jsonStringifySyncFallbacks++;
      return this.publish(channel, stringifySync());
    }
  }

  duplicate(overrides = {}) {
    const roles = { ...(this.options.roles || {}), enabled: false };
    const publisher = { ...(this.options.publisher || {}), enabled: false };
    const options = {
      ...this.options,
      ...overrides,
      roles,
      publisher,
      autoConnect: overrides.autoConnect ?? false,
      lazyConnect: overrides.lazyConnect ?? true,
      name: overrides.name || this.options.name,
    };
    return new this.constructor(options);
  }

  _poolFor(role, overrides = {}) {
    const key = String(role || 'general');
    let pool = this._rolePools.get(key);
    if (pool) return pool;

    const roleOptions = {
      min: 0,
      max: key === 'blocking' ? 16 : (key === 'transaction' ? 8 : 2),
      acquireTimeoutMs: 5_000,
      idleTimeoutMs: 30_000,
      ...(this.options.roles?.[key] || {}),
      ...overrides,
    };

    pool = new ConnectionPool({
      ...roleOptions,
      name: key,
      factory: async () => {
        const duplicate = this.duplicate({
          autoConnect: false,
          lazyConnect: true,
          name: this.options.name ? `${this.options.name}:${key}` : undefined,
          publisher: { enabled: false },
          roles: { enabled: false },
        });
        await duplicate.connectAsync({ timeoutMs: roleOptions.connectTimeoutMs || this.options.connectTimeout });
        return duplicate;
      },
    });

    pool.on('error', (error) => this._emitSafe('pool:error', { role: key, error }));
    this._rolePools.set(key, pool);
    return pool;
  }

  acquireRole(role, options = {}) {
    return this._poolFor(role, options.pool).acquire(options);
  }

  withRole(role, handler, options = {}) {
    if (typeof handler !== 'function') throw new TypeError('withRole(role, handler) expects a function.');
    return this._poolFor(role, options.pool).withResource((client, lease) => handler(client, lease), options);
  }

  blockingClient(options = {}) { return this.acquireRole('blocking', options); }
  transactionClient(options = {}) { return this.acquireRole('transaction', options); }
  monitorClient(options = {}) { return this.acquireRole('monitor', options); }
  publisherClient(options = {}) { return this.duplicate({ ...options, publisher: { enabled: true, useForPublish: true } }); }
  subscriberClient(options = {}) { return this.duplicate({ ...options, publisher: { enabled: false } }); }

  namespace(prefix, options = {}) { return new RedisNamespaceClient(this, prefix, options); }
  withCodec(codec = codecs.json()) { return new RedisCodecClient(this, codec); }
  trackingCache(options = {}) {
    if (!this._trackingCache) this._trackingCache = new ClientTrackingCache(this, {
      mode: this.options.tracking?.mode,
      ...(typeof this.options.tracking?.cache === 'object' ? this.options.tracking.cache : {}),
      ...options,
    });
    return this._trackingCache;
  }
  lock(name) { return this.primitives.lock(name); }
  rateLimit(name, options = {}) { return this.primitives.rateLimit(name, options); }
  idempotent(name, ttlMs, handler) { return this.primitives.idempotent(name, ttlMs, handler); }

  sendCommandToKey(_key, args, options = {}) { return this.sendCommand(args, options); }
  async forEachNode(fn) { return [await fn(this)]; }

  capabilities() {
    return {
      standalone: true,
      cluster: false,
      sentinel: false,
      protocol: this.options.protocol,
      resp3: this.options.protocol === 3,
      tls: !!this.options.tls,
      acl: !!this.options.username || !!this.options.password,
      clientTracking: this.options.protocol === 3 && this.options.tracking?.enabled === true,
      functions: true,
      streams: true,
      scripting: true,
      pubsub: true,
      shardedPubSub: this.options.protocol === 3,
      rolePools: true,
    };
  }

  pressure() {
    const pools = {};
    for (const [role, pool] of this._rolePools) pools[role] = pool.snapshot();
    return {
      pendingCommands: this.pendingQueue.length,
      connection: this.connection?.pressure?.(),
      publisher: this.publisher?.pressure?.(),
      pools,
      jsonStringify: this._jsonStringifyPool?.snapshot?.() || null,
      pubsub: this.pubsub?.pressure?.() || null,
      streams: this.streams?.snapshot?.() || null,
    };
  }

  async drain({ timeoutMs = this.options.gracefulShutdown?.timeoutMs || 15_000, signal } = {}) {
    await this.connection?.drain?.({ timeoutMs, signal });
    if (this.pendingQueue.length === 0) return true;
    return new Promise((resolve, reject) => {
      let timer = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.off('pending:empty', onEmpty);
        this.off('disconnect', onDisconnect);
        signal?.removeEventListener?.('abort', onAbort);
      };
      const onEmpty = () => { cleanup(); resolve(true); };
      const onDisconnect = ({ error } = {}) => { cleanup(); reject(error || new RawNodeRedisError('Redis disconnected while draining.', { code: 'REDIS_DRAIN_DISCONNECT' })); };
      const onAbort = () => { cleanup(); reject(new RawNodeRedisError('Redis drain aborted.', { code: 'REDIS_DRAIN_ABORTED' })); };
      this.on('pending:empty', onEmpty);
      this.on('disconnect', onDisconnect);
      signal?.addEventListener?.('abort', onAbort, { once: true });
      if (timeoutMs > 0) {
        timer = setTimeout(() => { cleanup(); reject(new RawNodeRedisError(`Redis drain timed out after ${timeoutMs}ms.`, { code: 'REDIS_DRAIN_TIMEOUT', pending: this.pendingQueue.length })); }, timeoutMs);
        timer.unref?.();
      }
      if (this.pendingQueue.length === 0) onEmpty();
    });
  }

  runWithContext(context, handler) { return this._observability.run(context, handler); }
  diagnostics() {
    return {
      recent: (limit) => this._observability.flight.recent(limit),
      snapshot: () => this._observability.snapshot(),
      clear: () => this._observability.flight.clear(),
    };
  }
  prometheus() { return this._observability.prometheus(); }

  async _closeJsonStringifyPool(timeoutMs = 1000) {
    if (!this._jsonStringifyPool) return;

    try {
      if (typeof this._jsonStringifyPool.close === 'function') {
        await this._jsonStringifyPool.close({ timeoutMs });
      } else {
        this._jsonStringifyPool.destroy();
      }
    } catch {
      try { this._jsonStringifyPool.destroy(); } catch {}
    }

    this._jsonStringifyPool = null;
  }

  async close(options = {}) {
    if (this._closing || this._closed) return;

    const timeoutMs = Number(options.timeoutMs || this.options.gracefulShutdown?.timeoutMs || 5_000);
    const graceful = options.drain ?? this.options.gracefulShutdown?.enabled === true;

    try {
      if (this.streams && typeof this.streams.stopAll === 'function') {
        await this.streams.stopAll({ timeoutMs }).catch(() => {});
      }

      this._closing = true;
      this.status = 'closing';

      if (graceful) {
        try { await this.drain({ timeoutMs, signal: options.signal }); }
        catch (error) {
          this._observability.record('close:drain-failed', { error: redactError(error), pending: this.pendingQueue.length });
          this._rejectAllPending(new RawNodeRedisError('Redis client closing before all replies completed.', {
            code: 'REDIS_CLIENT_CLOSED', fatal: true, delivery: 'possibly_written', ambiguous: true, cause: error,
          }));
        }
      } else {
        this._rejectAllPending(new RawNodeRedisError('Redis client closing.', {
          code: 'REDIS_CLIENT_CLOSED', fatal: true, delivery: 'possibly_written', ambiguous: true,
        }));
      }

      if (this.pubsub && typeof this.pubsub.close === 'function') await this.pubsub.close({ timeoutMs }).catch(() => this.pubsub.disconnect());
      else this.pubsub?.disconnect?.();

      await Promise.allSettled(Array.from(this._rolePools.values(), (pool) => pool.close({ force: !graceful })));
      this._rolePools.clear();
      this._trackingCache?.close?.();
      this._trackingCache = null;
      this.functions?.close?.();
      await this._closeJsonStringifyPool(timeoutMs);

      if (this.publisher) {
        if (typeof this.publisher.close === 'function') await this.publisher.close({ timeoutMs, drain: graceful }).catch(() => this.publisher.disconnect());
        else this.publisher.disconnect();
        this.publisher = null;
      }

      if (typeof this.connection.close === 'function') await this.connection.close({ timeoutMs, drain: false }).catch(() => this.connection.disconnect());
      else this.connection.disconnect();

      this._metrics.closes++;
      this._closed = true;
      this.status = 'closed';
      this._observability.record('client:close', { graceful });
      this._emitSafe('close', { status: this.status, graceful });
    } finally {
      this._closing = false;
    }
  }

  async quit() {
    if (this._closed || this._destroyed) return;

    try {
      if (this.isReady()) {
        await this.sendCommand(['QUIT']).catch((err) => {
          throw new RawNodeRedisError(err?.message || 'Redis QUIT failed.', {
            code: 'REDIS_QUIT_FAILED',
            cause: err,
          });
        });
      }
    } finally {
      await this.close({ timeoutMs: 1000 });
    }
  }

  disconnect() {
    this._closed = true;
    this.status = 'closed';

    this._rejectAllPending(new RawNodeRedisError('Redis client disconnected.', {
      code: 'REDIS_CLIENT_CLOSED', fatal: true, delivery: 'possibly_written', ambiguous: true,
    }));

    for (const pool of this._rolePools.values()) void pool.close({ force: true }).catch(() => {});
    this._rolePools.clear();
    this._trackingCache?.close?.();
    this._trackingCache = null;
    this.functions?.close?.();

    try { this.publisher?.disconnect?.(); } catch {}
    this.publisher = null;
    try { this.pubsub?.disconnect?.(); } catch {}
    try { this.connection?.disconnect?.(); } catch {}
    try { this._jsonStringifyPool?.destroy?.(); } catch {}
    this._jsonStringifyPool = null;

    this._observability.record('client:disconnect', { hard: true });
    this._emitSafe('close', { status: this.status, hard: true });
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this._metrics.destroys++;
    this.disconnect();
  }

  metrics() {
    return {
      ...cloneClientMetrics(this._metrics, this),
      enterprise: this._observability.metrics.snapshot(),
    };
  }

  resetMetrics() {
    this._metrics = createClientMetrics();
    return this;
  }

  snapshot() {
    const pools = {};
    for (const [role, pool] of this._rolePools) pools[role] = pool.snapshot();
    return {
      status: this.status,
      ready: this.isReady(),
      connecting: this.isConnecting(),
      closed: this.isClosed(),
      pending: this.pendingQueue.length,
      capabilities: this.capabilities(),
      pressure: this.pressure(),
      publisher: {
        enabled: this._publisherEnabled,
        active: !!this.publisher,
        useForPublish: this._publisherUseForPublish,
        replyOff: this._publisherReplyOff,
      },
      jsonStringify: {
        enabled: this._jsonStringifyEnabled,
        mode: this._jsonStringifyMode,
        pool: this._jsonStringifyPool?.snapshot?.() || null,
      },
      connection: this.connection?.snapshot?.() || { status: this.connection?.status },
      pubsub: this.pubsub?.snapshot?.() || {
        activeChannels: this.pubsub?.activeChannels?.size,
        activePatterns: this.pubsub?.activePatterns?.size,
      },
      streams: this.streams?.snapshot?.() || null,
      functions: this.functions?.snapshot?.() || null,
      trackingCache: this._trackingCache?.snapshot?.() || null,
      pools,
      protocol: this._demux?.snapshot?.(),
      metrics: this.metrics(),
    };
  }

  health() {
    const pending = this.pendingQueue.length;
    const pendingLimit = Number(this.options.health?.maxPendingCommands || 10_000);
    let status = 'ok';

    if (this._destroyed) status = 'destroyed';
    else if (this._closed) status = 'closed';
    else if (!this.isReady()) status = 'not_ready';
    else if (pending > pendingLimit) status = 'pressure';

    const pools = {};
    for (const [role, pool] of this._rolePools) pools[role] = pool.health();

    return {
      status,
      // Preserve the historical string fields and expose richer probe objects
      // additively for orchestrators and dependency health endpoints.
      liveness: this._destroyed ? 'failed' : 'ok',
      readiness: this.isReady() ? 'ready' : 'not_ready',
      probes: this._health?.snapshot?.() || null,
      ready: this.isReady(),
      pending,
      pressure: this.pressure(),
      publisherReady: !!this.publisher && this.publisher.status === 'ready',
      connection: this.connection?.health?.(),
      pools,
      jsonStringify: this._jsonStringifyPool?.health?.(),
      pubsub: this.pubsub?.health?.(),
      trackingCache: this._trackingCache?.snapshot?.(),
      lastError: this._metrics.lastError,
    };
  }

}


// Generated once at module load; ordinary commands avoid per-call Proxy overhead.
installCommandMethods(RawNodeRedis);

export default RawNodeRedis;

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