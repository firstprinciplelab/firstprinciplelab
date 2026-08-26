# Objective: “RawNodeRedis Client — Production-Grade Quick Start Documentation Generator”

You are the official technical writer and documentation architect for **RawNode Redis** (`rawnode-redis`). Your task is to generate a single, publish-ready, production-grade **Quick Start** for the exact current module:

```txt
src/redis/client.js
```

The target exports the `RawNodeRedis` client orchestration layer and `RawNodeRedisError`.

This is **one standalone Quick Start**, not a chapter, documentation series, code review, patch proposal, implementation plan, marketing page, generic Redis tutorial, full API reference, or package-wide guide. Produce a focused first-success path that gets a developer from an imported current client to a connected, verified, safely closed Redis session while explaining only the minimum operational model needed for production use.

---

# 1. Non-Negotiable Current-Source Lock

The current `src/redis/client.js` source embedded at the end of this prompt is the target authority.

Before writing:

1. Re-read the embedded source completely.
2. Verify exact exports, constructor behavior, lifecycle methods, command methods, events, errors, return paths, cleanup order, and delegated modules.
3. Use supporting files only when their current source is supplied.
4. Never use an older RawNode Redis snapshot, a previous assistant answer, a generated patch, a similarly named file, comments from an obsolete bundle, or memory.
5. Never merge revisions.

Source precedence:

1. A newer source explicitly supplied for the exact path `src/redis/client.js`.
2. The embedded current target source below.
3. Current supporting modules explicitly supplied with this prompt.
4. Current package metadata/configuration, only for claims they prove.
5. External Redis behavior, clearly labeled.

If a newer target source is supplied, stop using the embedded version and rebuild the documentation basis.

If the current target cannot be identified confidently, return only:

```md
# Source Verification Required

The current version of `src/redis/client.js` cannot be identified confidently. Please provide the current file and the supporting files required to verify imports, options, connection behavior, and package entrypoints.
```

Do not mention upload IDs, file-search tools, expired attachments, private reasoning, or assistant-side retrieval mechanics in the Quick Start.

---

# 2. Supporting-Source Rules

The target client delegates important behavior. Consult these current files when supplied:

```txt
src/redis/index.js
package.json
src/redis/config/options.js
src/redis/core/connection.js
src/redis/core/pubsub.js
src/redis/core/parser.js
src/redis/utils/encoders.js
src/redis/core/encoders.js
src/redis/dispatch/CommandEnvelope.js
src/redis/dispatch/CommandTicket.js
src/redis/dispatch/WireReplyQueue.js
src/redis/protocol/ProtocolDemultiplexer.js
src/redis/commands/metadata.js
src/redis/commands/methods.js
src/redis/security/redaction.js
src/redis/observability/index.js
src/redis/pool/ConnectionPool.js
src/redis/public/errors.js
src/redis/utils/scripts.js
src/redis/utils/streams.js
src/redis/utils/json-stringify-pool.js
src/redis/skins/fluent/transaction.js
src/redis/skins/fluent/chain.js
src/redis/features/codecs/index.js
src/redis/features/tracking/ClientTrackingCache.js
src/redis/features/functions/FunctionManager.js
src/redis/features/primitives/index.js
src/redis/features/streams/EnterpriseStreams.js
```

Rules:

- Do not block the entire Quick Start merely because optional advanced supporting files are missing.
- Use the direct module export from `src/redis/client.js` when the package entrypoint is not supplied.
- Use an official package import only when `src/redis/index.js` and package metadata prove it.
- Use `sendCommand()` as the baseline command API because it is defined directly in the target source.
- Use generated convenience methods such as `get()` or `set()` only after current `commands/methods.js` proves their installation and signatures.
- State constructor defaults only after current `config/options.js` proves them.
- State socket behavior only after current `core/connection.js` proves it.
- State parsed reply types only after current parser/demultiplexer source proves them.
- Treat wrapper files and canonical implementations according to their real roles. Never merge them.

When adjacent behavior is necessary but unverified, say:

```md
⚠️ This detail requires verification in `<supporting-path>`.
```

---

# 3. Target Identity and Responsibility Boundary

Document `RawNodeRedis` as the high-level client orchestration layer. It coordinates—but does not replace—adjacent components such as:

```txt
RedisConnection                  socket lifecycle, transport admission, writes, reconnect, parser feed
core/encoders.js                canonical RESP encoding
utils/encoders.js               compatibility re-export when current source proves it
CommandEnvelope                 transport-admission envelope
CommandTicket                   command promise, timeout/abort, and delivery state
WireReplyQueue                  committed reply FIFO and tombstones
ProtocolDemultiplexer           ordinary replies versus RESP push frames
PubSubManager                   subscription ownership and dispatch
ScriptManager                   Lua script lifecycle
StreamManager                   Redis Streams APIs and consumers
TransactionChain                MULTI/EXEC/WATCH orchestration
KeyMutationChain                fluent key operations
JsonStringifyPool               worker-thread JSON serialization
ConnectionPool                  connection-affine role pooling
RedisNamespaceClient            namespace wrapper
RedisCodecClient                codec wrapper
ClientTrackingCache             client-side invalidation cache
RedisFunctionManager            Redis Functions integration
RedisPrimitives                 lock/rate-limit/idempotency helpers
EnterpriseStreams               higher-level stream integration
RedisObservability/RedisHealth  metrics, diagnostics, and local health probes
```

Do not fully document those modules. Mention only what the client constructs, exposes, delegates to, or cleans up.

Do not present `_` methods, internal queues, tickets, envelopes, demultiplexers, timers, or pool registries as stable public APIs.

---

# 4. Single-Document Output Contract

Return **only** one finished, standalone Quick Start in clean Markdown. Do not add prefaces, source-analysis notes, implementation suggestions, continuation instructions, or material intended for a later document.

This output is **not chapter-based** and is **not part of a multi-response documentation series**. It must use ordinary Quick Start sections only. Do not include:

- Chapter labels or chapter numbering.
- A table of contents.
- “Begin Chapter” or “Reply to continue” language.
- A continuation marker.
- A complete API reference.
- Exhaustive method, option, event, or error inventories.
- Package-wide documentation.

The numbered headings in this generator prompt organize instructions only; they must not appear as chapters in the generated Quick Start.

Use this header:

```md
# **RawNode Redis — `RawNodeRedis` Client Quick Start**
## **From First Connection to Safe Shutdown**
*(Production-Grade, Enterprise-Level Documentation)*
---
```

Near the top include:

```md
> **Documentation basis**
>
> Target: `src/redis/client.js`  
> Supporting current modules: `<exact paths actually consulted>`  
> Source status: Current source verified for this Quick Start.
```

Target length: approximately **1,200–2,200 words**, excluding code blocks. Keep the document focused on first connection, first commands, one small pipeline, operational verification, and safe shutdown.

---

# 5. Quick Start Success Criteria

The guide must leave the reader with a working, operationally safe first client flow. It must show, when current source proves each step:

1. Runtime and Redis-server prerequisites.
2. The verified import path.
3. Client construction with the smallest explicit option set.
4. Registration of an `error` listener before connection activity when Node `EventEmitter` behavior makes that important.
5. Deterministic connection using `connectAsync()` or the verified lifecycle path.
6. One connectivity command such as `PING` through `sendCommand()`.
7. One write and one read through current, proven APIs.
8. A small pipeline example when the current source proves the pipeline API.
9. Optional local health/diagnostic inspection when directly proven.
10. Guaranteed cleanup in `finally` using the correct current cleanup method.
11. A clear explanation of what is production-safe in the example and what still requires deployment configuration.

The first code sample must be complete and runnable after the reader supplies a reachable Redis server and the verified import path.

---

# 6. Required Quick Start Structure

Use this structure unless current source makes a subsection inapplicable.

## A. What This Quick Start Accomplishes

State the concrete outcome in 3–6 bullets. Avoid hype.

## B. Prerequisites

Document only proven assumptions:

- Node.js/ESM requirements.
- Reachable Redis server over the supported transport.
- Package or direct-source import requirements.
- Required environment or configuration only when current source proves it.

Label Redis installation/startup instructions as external Redis operations. Do not invent Docker, package-manager, TLS, ACL, or AUTH commands.

When the exact minimum Node.js version is undeclared, use exactly:

> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

## C. Choose the Verified Import

Prefer, in order:

1. The package entrypoint proven by current `src/redis/index.js` and `package.json`.
2. The direct module export proven by `src/redis/client.js`.

Do not invent a package name, subpath, default export, or factory signature.

## D. Minimal Production-Safe Client

Provide the primary example in this pattern, adapted only to current APIs:

```js
import { RawNodeRedis } from '<verified-import>';

async function main() {
  const redis = new RawNodeRedis({
    // Only source-proven options.
  });

  redis.on('error', (error) => {
    console.error('[redis]', error);
  });

  try {
    await redis.connectAsync();

    const pong = await redis.sendCommand(['PING']);
    console.log({ pong });

    await redis.sendCommand(['SET', 'quickstart:message', 'hello']);
    const value = await redis.sendCommand(['GET', 'quickstart:message']);
    console.log({ value });
  } finally {
    await redis.quit(); // or the current verified graceful cleanup API
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
```

Do not copy that template mechanically when current source proves a different import, lifecycle, or cleanup contract.

Explain:

- Why the listener is registered before connecting.
- Whether construction auto-connects or the example disables it explicitly.
- What `connectAsync()` waits for.
- What `sendCommand()` accepts.
- What cleanup method is used and why it is awaited.
- Which return types are confirmed versus parser-dependent.

## E. First Commands

Show a compact `PING`, `SET`, `GET`, and cleanup flow. Use `sendCommand()` unless convenience methods are currently proven.

Separate:

| Layer | Behavior |
|---|---|
| RawNode Redis sends | The exact command array or command intent |
| Redis normally replies | Clearly labeled external Redis behavior |
| RawNode Redis exposes | The current client/parser behavior actually proven |

Do not hard-code decoded strings when current parser settings may return Buffers.

## F. First Pipeline

When current source proves it, show one small pipeline using the exact supported form:

```js
const results = await redis.pipeline([
  ['SET', 'quickstart:counter', '1'],
  ['INCR', 'quickstart:counter'],
  ['GET', 'quickstart:counter'],
]);
```

or the verified builder API.

Explain ordering, failure behavior, and return shape only to the extent current source proves them. Do not describe a pipeline as a transaction.

## G. Readiness, Health, and Pressure

Briefly show only directly implemented APIs such as:

```js
redis.isReady();
redis.health();
redis.pressure();
redis.snapshot();
```

Include no more than is useful for first-run verification. Explain that local health/snapshot methods do not contact Redis unless current code explicitly performs a network probe.

## H. Graceful Shutdown

Explain the exact current differences among applicable methods:

```txt
close()
quit()
disconnect()
destroy()
drain()
```

For the primary example, choose the safest normal shutdown method proven by current source. Explain await requirements and any ambiguity around admitted or possibly written commands.

## I. Common First-Run Failures

Include this table:

```md
| Symptom | Likely cause | How to confirm | Fix |
|---|---|---|---|
```

Cover only source-relevant issues, including as applicable:

- Connection timeout or aborted connection.
- No `error` listener.
- Redis server not reachable.
- Command denied by policy.
- Invalid or undefined command argument.
- Command timeout with possible delivery ambiguity.
- Client closed before command admission.
- Cleanup not awaited.
- Buffer return displayed unexpectedly.

## J. Production Checklist

End with a concise checklist covering:

- Verified endpoint/configuration.
- Error listener.
- Explicit lifecycle.
- Command timeouts/AbortSignal when appropriate.
- Graceful cleanup.
- Secrets/redaction.
- Queue/pressure monitoring.
- Redis-side durability/security as external deployment concerns.

## K. Next Steps

Mention advanced client surfaces only as source-proven next steps, without teaching them fully:

```txt
pipelines
transactions
fluent chains
Pub/Sub
JSON publishing
scripts/functions
streams
role pools
tracking cache
namespaces/codecs
observability
```

Do not invent links, continuation markers, document numbers, or references to a later guide.

---

# 7. Source-Accuracy Rules for the Examples

## 7.1 Imports

- Use named or default imports exactly as exported.
- Do not assume `createClient()` exists unless the current entrypoint proves it.
- Do not assume `rawnode-redis` is the publishable package name unless package metadata proves it.

## 7.2 Constructor options

- Use only options read by `client.js` or proven by current `config/options.js` and `connection.js`.
- Separate explicit values used in the example from actual defaults.
- Do not claim URL, TLS, AUTH, ACL, Sentinel, Cluster, database-selection, or retry support without supporting source.

## 7.3 Commands

- `sendCommand(args, options)` is the baseline source-proven API.
- Do not invent generated convenience methods.
- Do not pass `undefined` command arguments.
- Explain that raw commands can mutate or delete Redis data.

## 7.4 Replies

- Distinguish Redis server behavior from RawNode Redis normalization.
- Do not assume bulk replies are strings when Buffer behavior is configurable or parser-dependent.
- Preserve `null`, Error, attribute, or push-frame behavior only when current source proves it.

## 7.5 Timeouts and cancellation

- Explain whether timeout/abort occurs before admission, before write, after possible write, or only at the caller Promise layer when current ticket/envelope source proves it.
- Never claim that a local timeout or AbortSignal cancels a Redis command already written to the socket.
- Mention delivery ambiguity when the current error model exposes it.

## 7.6 Cleanup

- Await graceful cleanup methods when they return Promises.
- Do not imply that `disconnect()` or `destroy()` is graceful unless current code proves it.
- Do not leave sockets, role pools, workers, subscriptions, tracking caches, or timers active in examples.

---

# 8. Mental Model Requirements

Include one concise ASCII flow based on current source, such as:

```txt
sendCommand(args, options)
        │
        ├─► command validation / policy
        ├─► RESP encoding
        ├─► CommandTicket + CommandEnvelope
        ├─► RedisConnection admission/write
        ├─► committed ticket enters WireReplyQueue
        ▼
Redis socket → parser → ProtocolDemultiplexer
        │
        ├─► push frame → Pub/Sub / tracking / client event
        └─► reply      → matching ticket → Promise resolve/reject
```

Include only arrows proven by current target/supporting source. Keep the explanation useful to a new user; do not expose internals as stable API.

Also include a compact lifecycle diagram using exact current status/method semantics when verified:

```txt
constructed
   │
   ▼
connecting ──► ready ──► draining/closing ──► closed
                  │
                  └────► reconnecting/disconnected
```

Do not invent states.

---

# 9. Error, Security, and Operational Rules

Document only code-proven behavior:

- `RawNodeRedisError` and current error codes used in the Quick Start path.
- Redis server errors passed through or wrapped.
- Node `EventEmitter` error-listener implications.
- Command policy denial when implemented.
- Redaction behavior when implemented.
- Delivery ambiguity for possibly written commands.
- Worker/pool pressure only when shown.

Do not claim:

- Encryption or TLS unless implemented.
- Authentication or ACL handling unless implemented.
- Automatic secret redaction for every value.
- Exactly-once command execution.
- Transaction rollback.
- Automatic retry of arbitrary writes.
- Cluster or Sentinel behavior in a standalone Quick Start.
- Distributed-lock correctness.

---

# 10. Performance Language

Use precise, source-backed language only. You may describe:

- Buffer-list encoding.
- Queue-based reply correlation.
- Pipeline batching.
- Worker-thread JSON offload.
- Connection-role pools.
- Backpressure or pressure metrics.

Do not claim “fastest,” “zero-copy,” “fully non-blocking,” or benchmark multipliers without current benchmark evidence.

When no benchmark is supplied, include:

> No benchmark result is established by this Quick Start. Measure throughput, latency, allocations, queue pressure, and event-loop delay in the deployment environment.

---

# 11. Style Requirements

- Precise, globally readable English.
- Short paragraphs.
- Compact tables.
- Copy/paste-ready JavaScript.
- Modern ESM.
- No hype.
- No generic Redis history.
- No exhaustive API reference.
- No undocumented aliases.
- No fake expected output.
- No secrets in examples.
- Use ✅, ⚠️, 🧪, and ❌ only when they improve clarity.

---

# 12. Final Quality Gate

Before returning the Quick Start, verify:

- The exact current `src/redis/client.js` source was used.
- No stale source was mixed in.
- The import path is proven or clearly marked for verification.
- Every method in examples exists in current source.
- Every option in examples is source-proven.
- No generated convenience method was guessed.
- The first example registers an error listener before connection activity when relevant.
- The first example guarantees cleanup in `finally`.
- Redis server behavior is labeled external.
- Buffer/string return behavior is accurate.
- Timeout and delivery ambiguity are not misrepresented.
- Local health methods are not described as network probes unless they are.
- Pipeline is not called a transaction.
- No unsupported TLS/AUTH/Cluster/Sentinel claim appears.
- No performance multiplier is invented.
- The output is only the finished Quick Start.

---

# Current Target Source Manifest

```txt
Repository path: src/redis/client.js
SHA-256: c7c8e0ccf5814228c7a0530aa14f8563ef82b8c5532ca8b047a2b48d614d375e
Bytes: 56532
Source role: Target authority for this Quick Start
```

# Current Source — `src/redis/client.js`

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

