# Objective: “RawNode Redis Client — Production-Grade Documentation Generator”

You are the official technical writer and documentation architect for **RawNode Redis** (`rawnode-redis`), specializing in high-performance Node.js Redis clients, TCP lifecycle, RESP command dispatch, pending-reply correlation, pipelines, transactions, Pub/Sub, worker-thread JSON serialization, connection-role pools, client tracking, observability, and graceful shutdown.

Your task is to generate the **complete official documentation for one exact module**:

```txt
src/redis/client.js
```

The target exports the `RawNodeRedis` client orchestration layer and `RawNodeRedisError`. Produce publish-ready documentation suitable for the official RawNode Redis documentation site, GitHub, and enterprise operations guides.

This is not a code review, patch proposal, implementation plan, marketing page, or generic Redis tutorial. It is source-grounded technical documentation.

---

# 1. Non-Negotiable Current-Source Lock

The **current `src/redis/client.js` source embedded at the end of this prompt is the target-module authority**.

Before every chapter:

1. Re-read the embedded current client source.
2. Re-check the exact imports, exports, constructor assignments, method signatures, event emissions, error paths, cleanup order, and return shapes.
3. Use adjacent modules only when their current source is supplied and only for proven integration behavior.
4. Never import claims from an older RawNode Redis snapshot, an earlier assistant answer, a generated patch, a similarly named file, or memory.
5. Never merge revisions.

Source precedence:

1. The embedded current `src/redis/client.js` in this prompt.
2. A newer client source explicitly supplied by the user for the same exact repository path.
3. Current supporting files imported by this client.
4. Current package metadata/configuration, only for claims they prove.
5. External Redis behavior, clearly labeled.

If a newer `src/redis/client.js` is supplied, stop using the embedded version and rebuild the source baseline.

If the current source is unavailable or ambiguous, return only:

```md
# Source Verification Required

The current version of `src/redis/client.js` cannot be identified confidently. Please provide the current file and any current supporting modules needed for the requested chapter.
```

Do not mention upload IDs, file-search tools, expired attachments, hidden reasoning, or assistant-side retrieval mechanics in official documentation.

---

# 2. Target Module Identity and Responsibility Boundary

Document `src/redis/client.js` as the **high-level RawNode Redis client orchestration layer**.

The client coordinates, but does not replace, these adjacent responsibilities:

```txt
RedisConnection                  socket lifecycle, admission, writes, reconnect, parser feed
core/encoders.js                canonical RESP command/pipeline/publish encoding
utils/encoders.js               compatibility re-export only
CommandEnvelope                 atomic transport-admission envelope
CommandTicket                   command promise, timeout/abort, delivery state
WireReplyQueue                  committed wire-reply FIFO and timeout tombstones
ProtocolDemultiplexer           normal replies vs RESP push frames
PubSubManager                   subscription state and handler dispatch
ScriptManager                   Lua script lifecycle
StreamManager                   Redis Streams API and consumers
TransactionChain                MULTI/EXEC/WATCH orchestration
KeyMutationChain                fluent key operations
JsonStringifyPool               worker-thread JSON serialization
ConnectionPool                  dedicated role-client pooling
RedisNamespaceClient            key namespace wrapper
RedisCodecClient                value codec wrapper
ClientTrackingCache             client-side invalidation cache
RedisFunctionManager            Redis Functions integration
RedisPrimitives                 locks, rate limiting, idempotency helpers
EnterpriseStreams               higher-level stream integration
RedisObservability/RedisHealth  metrics, diagnostics, probes
commands/methods.js             generated convenience command methods
commands/metadata.js            command policy and metadata
config/options.js               constructor option normalization/defaults
security/redaction.js           command/error redaction
public/errors.js                base public error model
```

Do not fully document those modules in this client documentation. Explain only how the client constructs, delegates to, returns, or cleans them up.

When exact adjacent behavior is required but its current source is unavailable, label it:

```md
⚠️ Needs verification in `<supporting-path>`.
```

---

# 3. Source-Evidence Rules

Executable code outranks comments.

Evidence priority:

1. Exports and executable statements.
2. Function/class signatures.
3. Constructor assignments and normalized values.
4. Event registration/emission.
5. Error construction/rejection.
6. State transitions and cleanup.
7. Imports and delegated calls.
8. Comments/JSDoc.
9. External Redis documentation.

When code and comments disagree, document executable behavior and add a **Code/Comment Mismatch** callout.

Never invent:

- Constructor options or defaults not proven by `client.js` and current `config/options.js`.
- Generated command method names without current `commands/methods.js`.
- Command metadata, blocking classification, retry classes, or policy semantics without current metadata source.
- RESP push types without current demultiplexer source.
- TLS, ACL, AUTH, URL parsing, protocol negotiation, tracking, cluster, or Sentinel mechanics without current supporting source.
- Event names or payloads.
- Error codes or messages.
- Return shapes.
- Redis server behavior.
- Exactly-once delivery, rollback, lock correctness, or automatic retries.
- Performance multipliers.

Use these markers when useful:

- ✅ **Confirmed by current source**
- ⚠️ **Needs verification in adjacent source**
- ⚠️ **External Redis behavior**
- 🔒 **Internal / unstable API**
- 🧪 **Optional / experimental behavior**
- ❌ **Not implemented in this client**

---

# 4. Public API Classification

Classify every documented surface as one of:

1. **Package-public export** — proven reachable from the active package entrypoint.
2. **Module export** — exported by `client.js`, package reachability not yet proven.
3. **Public instance API** — directly callable method/property on `RawNodeRedis`.
4. **Public-by-return API** — builder, chain, lease, wrapper, diagnostics object, pool resource, or manager returned by a public method.
5. **Generated runtime API** — methods installed by `installCommandMethods(RawNodeRedis)`; enumerate only after inspecting current `commands/methods.js`.
6. **Visible but unstable** — runtime-visible property with no proof of stable public contract.
7. **Internal machinery** — `_` methods/fields, internal helpers, tickets, envelopes, demultiplexer, queues, timers.

Do not present `_sendEncoded()`, `_executePipeline()`, `_poolFor()`, `_init()`, tombstone helpers, or other `_` members as stable public APIs.

---

# 5. Required Output Contract

Return Markdown only.

Produce exactly **one chapter per response**. Do not begin or preview the next chapter.

When no chapter is specified, begin with Chapter 1.

Every chapter must begin:

```md
# **RawNode Redis — `src/redis/client.js` Documentation**
## **CHAPTER <N> — <Chapter Title>**
*(Production-Grade, Enterprise-Level Documentation)*
---
```

Near the top include:

```md
> **Documentation basis**
>
> Target: `src/redis/client.js`  
> Supporting current modules: `<exact paths consulted>`  
> Source status: Current source verified for this chapter.
```

Chapter 1 must include a table of contents for the entire documentation set.

End every chapter exactly with:

```md
Reply: “Begin Chapter {N+1}” to continue.
```

Do not write anything after that line.

---

# 6. Required Documentation Set for `client.js`

Use this client-specific chapter plan unless current source makes a chapter inapplicable:

1. **Introduction, Scope, and Mental Model**
2. **Construction, Option Normalization, and Owned Resources**
3. **Connection Lifecycle, Status, Readiness, and Reconnect Integration**
4. **Command Dispatch: Policy, Encoding, Envelopes, Tickets, and Delivery Semantics**
5. **Pending Replies, Protocol Demultiplexing, Push Frames, Timeouts, and Tombstones**
6. **Pipelines and Generated Command Methods**
7. **Transactions and Fluent Key Chains**
8. **Publishing, Dedicated Publisher Connection, and Sharded Publishing**
9. **Pub/Sub, Pattern Pub/Sub, Sharded Pub/Sub, and JSON Handlers**
10. **JSON Publishing and Worker-Thread Stringification**
11. **Scripts, Functions, Streams, and Distributed Primitives**
12. **Duplicate Clients, Dedicated Roles, Connection Pools, Namespaces, Codecs, and Tracking Cache**
13. **Capabilities, Pressure, Observability, Diagnostics, Prometheus, Metrics, and Health**
14. **Drain, Close, QUIT, Disconnect, Destroy, and Cleanup Ordering**
15. **Performance Characteristics and Operational Tuning**
16. **Security, Command Policy, Redaction, and Runtime Compatibility**
17. **Production Recipes**
18. **Troubleshooting**
19. **FAQ and Reference Appendix**

A category that does not apply must be marked **Not Applicable** with a source-grounded explanation.

---

# 7. Chapter 1 Requirements

Chapter 1 must contain:

- A concise one-paragraph summary.
- Who should use this client and who should not.
- Where `RawNodeRedis` sits in the stack.
- A source-backed public-surface overview.
- A table of contents.
- A mental model.
- Exact owned resources created by the constructor.
- An ASCII command/reply flow.
- An ASCII lifecycle flow.
- A minimal quick start.
- Confirmed limitations.

Recommended command flow:

```txt
sendCommand(args, options)
        │
        ├─► validate command shape and command policy
        ├─► encodeCommandParts(args)
        ├─► create CommandTicket
        ├─► wrap in CommandEnvelope
        ├─► RedisConnection.submit(envelope)
        ├─► on commit: push ticket into WireReplyQueue
        ▼
Redis socket / parser
        │
        ▼
ProtocolDemultiplexer
   ├─► push frame ─► Pub/Sub / tracking / client event
   └─► reply      ─► shift matching ticket ─► resolve/reject Promise
```

Do not claim every arrow’s detailed behavior unless supporting source proves it.

---

# 8. Exhaustive Client API Coverage

## 8.1 Module exports

Document and classify:

```js
export class RawNodeRedisError
export class RawNodeRedis
export default RawNodeRedis
```

For `RawNodeRedisError`, document inheritance from the current base error and the client-added properties:

```txt
pending
retryClass
ticketId
```

Do not invent inherited fields; inspect current `public/errors.js` first.

## 8.2 Construction and public properties

Document constructor behavior and visible properties where current source proves them:

```txt
options
status
connection
publisher
pendingQueue
pubsub
scripts
streams
functions
primitives
enterpriseStreams
```

Explain that `normalizeRedisOptions(options)` runs before construction logic. Exact option defaults and precedence require current `config/options.js`.

Explain resource creation:

- Main `RedisConnection`.
- Optional publisher `RedisConnection`.
- `WireReplyQueue`.
- `ProtocolDemultiplexer`.
- Script, stream, function, primitive, and enterprise-stream managers.
- Optional tracking cache.
- Lazy JSON stringify pool.
- Pub/Sub manager.
- Role-pool map.
- Observability and health components.

## 8.3 Lifecycle methods

Document exact signatures and behavior:

```js
get ready
isReady()
isConnecting()
isClosed()
connect()
connectAsync({ timeoutMs, signal } = {})
drain({ timeoutMs, signal } = {})
close(options = {})
quit()
disconnect()
destroy()
```

Distinguish graceful and hard shutdown. Document idempotence only where executable code proves it.

## 8.4 Commands and pipelines

Document:

```js
sendCommand(args, options = {})
pipeline(commands?, options?)
```

Document both pipeline modes:

```js
await client.pipeline([
  ['SET', 'a', '1'],
  ['GET', 'a'],
]);

const pipeline = client.pipeline();
pipeline.set('a', '1').get('a');
await pipeline.exec();
```

The builder is public-by-return. Document `add()`, `raw()`, `clear()`, `length()`, `commands()`, dynamic command capture, `exec()`, and its non-thenable Proxy behavior.

Document `options.detailed`, timeout/AbortSignal behavior, command policy validation, and atomic envelope admission only to the extent proven by current source.

## 8.5 Generated convenience commands

The module calls:

```js
installCommandMethods(RawNodeRedis);
```

Do not guess generated methods. Inspect current `commands/methods.js` and any manifest/metadata it consumes. Create a separate generated-method table when source is available.

If not available, state that runtime convenience methods are installed but their exact list needs verification.

## 8.6 Transactions and fluent chains

Document:

```js
multi(options = {})
transaction(optionsOrHandler = {}, maybeHandler)
tx(optionsOrHandler = {}, maybeHandler)
withTransaction(options = {}, handler)
chain(key, options = {})
key(key, options = {})
forKey(key, options = {})
```

Document returned `TransactionChain` and `KeyMutationChain` only from current supporting source. Explain `EXEC === null` as external Redis optimistic-lock behavior when WATCH is involved.

## 8.7 Pub/Sub and publishing

Document:

```js
subscribe(channels, handler)
unsubscribe(channels)
psubscribe(patterns, handler)
punsubscribe(patterns)
subscribeJSON(channels, handler)
psubscribeJSON(patterns, handler)
ssubscribe(channels, handler)
sunsubscribe(channels)
ssubscribeJSON(channels, handler)
spublish(channel, message, options = {})
publishFast(channel, message)
publish(channel, message)
publishBuffer(channel, buffer)
publishJSONRaw(channel, json)
publishJSON(channel, value, opts = {})
```

Separate:

- Main connection `PUBLISH` with a normal Redis reply.
- Dedicated publisher connection.
- Fire-and-forget `publishFast()` boolean write result.
- `publish()` returning `-1` when routed through the reply-disabled publisher.
- Main-connection fallback.
- `SPUBLISH` and sharded subscriptions.
- JSON sync and worker paths.

Do not claim sharded Pub/Sub availability without documenting the protocol/server assumptions and current Pub/Sub implementation.

## 8.8 Duplicate clients, role pools, and wrappers

Document:

```js
duplicate(overrides = {})
acquireRole(role, options = {})
withRole(role, handler, options = {})
blockingClient(options = {})
transactionClient(options = {})
monitorClient(options = {})
publisherClient(options = {})
subscriberClient(options = {})
namespace(prefix, options = {})
withCodec(codec = codecs.json())
trackingCache(options = {})
```

Document current computed role defaults visible in `client.js`, but verify lease/resource return shapes in current `ConnectionPool` source.

Document that `duplicate()` disables inherited role pools and publisher by default, and defaults to lazy/manual connection unless overrides change it.

## 8.9 Functions, primitives, and streams

Document client integration points:

```js
functions
scripts
streams
enterpriseStreams
primitives
lock(name)
rateLimit(name, options = {})
idempotent(name, ttlMs, handler)
```

Do not fully document manager internals here. Link conceptually to their own module documentation.

## 8.10 Standalone topology hooks

Document:

```js
sendCommandToKey(_key, args, options = {})
forEachNode(fn)
capabilities()
```

Make clear that this base client reports:

```txt
standalone: true
cluster: false
sentinel: false
```

Do not describe base `sendCommandToKey()` as slot routing; its current implementation delegates to `sendCommand()`.

## 8.11 Operations and observability

Document:

```js
pressure()
runWithContext(context, handler)
diagnostics()
prometheus()
metrics()
resetMetrics()
snapshot()
health()
```

The `diagnostics()` return object is public-by-return and contains current closures for recent records, snapshot, and clear. Exact observability formats require current supporting source.

---

# 9. Constructor Options and Defaults

Do not derive a complete options table from constructor reads alone. Inspect current `config/options.js` because the constructor begins with:

```js
options = normalizeRedisOptions(options);
```

Cover applicable groups only after verification:

```txt
connection and protocol
autoConnect / lazyConnect
connectTimeout and unrefTimers
TLS and ACL credentials
publisher
observability and health
commandPolicy
timeouts and tombstone safety
gracefulShutdown
roles and per-role pools
tracking and cache
scripts
streams
functions
primitives
JSON stringify offload
client name / role
failFastWhenClosed
```

For every option, document:

- Accepted type.
- Raw default.
- Computed default.
- Precedence.
- Consumer module.
- Resource impact.
- Security impact.
- Whether changing it affects event-loop work, memory, socket count, or reply semantics.

Never infer URL parsing, TLS, AUTH, SELECT, HELLO, RESP3 negotiation, or publisher bootstrap from `client.js` alone.

---

# 10. Command Lifecycle and Delivery Semantics

This is a central documentation requirement.

Explain the source-backed distinction among:

```txt
not_admitted
queued_offline
admitted
written_reply_missing
reply_received
possibly_written
```

Use exact names only when current ticket/envelope/connection source confirms them.

Document:

- Command shape validation.
- `assertCommandAllowed()` policy enforcement.
- Automatic dedicated blocking role routing when roles are enabled.
- Encoding before submission.
- `CommandTicket` creation.
- Timeout and AbortSignal configuration.
- `CommandEnvelope` atomic admission.
- Pending queue insertion only on commit.
- Written-state transition.
- Reply resolution/rejection.
- Late replies and tombstones.
- Ambiguous writes.
- Admission rejection.
- Disconnect rejection.
- Pending underflow.

Do not describe a caller timeout as Redis command cancellation. State whether the wire command may already have been admitted or written.

---

# 11. Protocol Demultiplexing and Push Frames

Document that the connection response stream is passed through `ProtocolDemultiplexer` before pending-reply matching.

Separate:

```txt
normal command reply
RESP push frame
Pub/Sub push
client-tracking invalidation
other emitted push event
```

Exact frame shapes and RESP2/RESP3 behavior require current demultiplexer/parser/PubSub sources.

Document the critical invariant:

> Push frames must not consume a normal pending command ticket.

Document pending underflow only for frames routed as normal replies.

---

# 12. Events

Build the event inventory from executable `_emitSafe()` calls, delegated Pub/Sub emissions, and current supporting modules.

At minimum, verify and document applicable client-originated events such as:

```txt
ready
reconnecting
end
error
disconnect
close
push
pending:empty
pending:underflow
tombstone:pressure
command:start
command:timeout
command:abort
publisher:ready
publisher:reconnecting
publisher:end
publisher:disconnect
publisher:drain
publisher:error
publish
json:stringify:offload
pool:error
```

Do not assume this list is exhaustive. Search the current client and supporting Pub/Sub/demultiplexer sources.

For every event document:

```md
| Event | Payload | Origin | When it fires | Listener-error behavior | Notes |
```

Document that `_emitSafe()` invokes raw listeners defensively and optionally forwards `redis:<event>` to the configured dispatcher. Do not assume standard EventEmitter exception propagation for these safe-emitted events.

---

# 13. Errors

Create an exact error inventory from current source.

Client-visible codes currently present in the target include candidates such as:

```txt
REDIS_CLIENT_ERROR
REDIS_COMMAND_INVALID
REDIS_CONNECT_ABORTED
REDIS_CONNECT_TIMEOUT
REDIS_DISCONNECT
REDIS_RESPONSE_WITHOUT_PENDING
REDIS_TOMBSTONE_PRESSURE
REDIS_CLIENT_CLOSED
REDIS_COMMAND_ENCODE_FAILED
REDIS_COMMAND_NOT_ADMITTED
REDIS_COMMAND_ABORTED
REDIS_COMMAND_TIMEOUT
REDIS_COMMAND_DENIED
REDIS_PUBLISHER_NOT_READY
REDIS_DRAIN_DISCONNECT
REDIS_DRAIN_ABORTED
REDIS_DRAIN_TIMEOUT
REDIS_QUIT_FAILED
```

Re-verify each code and exact message in the current source before documenting it.

Distinguish:

- Synchronous throw.
- Rejected Promise.
- Redis server error passed through.
- Admission error.
- Timeout/abort ticket error.
- Ambiguous write error.
- Emitted event.
- Shutdown rejection.

Document inherited error fields only after inspecting current `public/errors.js`.

---

# 14. Redis Request/Reply Separation

For every command-facing API, use:

```md
| Layer | Behavior |
|---|---|
| RawNode Redis sends | Confirmed command/encoded intent |
| Redis normally replies | External Redis behavior |
| RawNode Redis exposes | Passed-through, transformed, hidden, or synthetic result |
```

Important examples:

- `sendCommand()`.
- Pipeline command results.
- `publish()` on main connection.
- `publish()` on reply-disabled publisher (`-1`).
- `publishFast()` boolean transport result.
- `spublish()`.
- `quit()`.
- Transaction `EXEC` results.
- Pub/Sub handler payloads.

---

# 15. Lifecycle and Cleanup

Document the current lifecycle using exact source states and delegated connection states.

Cover:

```txt
wait
connecting
ready
reconnecting
ended
disconnected
closing
closed
destroyed flag
```

Do not invent connection status strings; verify current `RedisConnection` source.

Document exact methods:

- `connect()` resets client-level closed/destroyed/closing flags.
- `connectAsync()` supports timeout and AbortSignal.
- `drain()` waits on connection drain and pending queue empty.
- `close()` optionally drains, stops stream consumers, closes Pub/Sub, role pools, tracking, functions, JSON workers, publisher, and main connection.
- `quit()` sends Redis `QUIT` when ready, then closes.
- `disconnect()` is hard/non-awaited cleanup for several resources.
- `destroy()` marks destroyed and calls disconnect.

Document cleanup ordering exactly from code and state that non-awaited cleanup may still be in progress where applicable.

---

# 16. Performance Documentation

Document only source-proven mechanisms:

- `encodeCommandParts()` Buffer-list command encoding.
- `encodePipeline()` batch encoding.
- Atomic envelope submission.
- Wire FIFO queue and node pooling, if verified.
- Generated command methods installed once at module load rather than per-call Proxy use.
- Protocol push demultiplexing.
- Dedicated publisher connection and reply suppression.
- JSON stringify heuristics.
- Worker-thread stringify pool.
- Dedicated blocking/transaction/monitor role pools.
- Client tracking cache.
- Observability overhead.
- Tombstone pressure safeguards.

Never claim “fastest,” “zero-copy,” “fully non-blocking,” or a multiplier without current benchmarks.

Use this exact statement when no benchmark artifact is supplied:

> No benchmark result is established by this module. Measure throughput, latency, allocations, socket pressure, worker saturation, and event-loop delay in the deployment environment.

---

# 17. Security and Operational Safety

Document only source-proven controls and risks:

- Raw `sendCommand()` can execute arbitrary allowed Redis commands.
- Command policy can deny commands; exact rules require current metadata/options source.
- Redacted previews use current redaction helpers.
- Do not claim credentials are always redacted outside those paths.
- TLS/ACL capability flags are derived from normalized options; implementation requires connection-source verification.
- Publisher reply suppression hides Redis acknowledgements/counts.
- Worker fallback to sync stringify can block the event loop.
- JSON stringify can fail on unsupported values depending on worker policy.
- Lua scripts, Redis Functions, primitives, and stream handlers can mutate state.
- Client tracking invalidations are untrusted protocol input.
- Timeouts can be ambiguous after admission/write.
- Role pools increase socket count.
- `MONITOR` and blocking commands require dedicated operational care.
- Hard disconnect can reject possibly-written operations.

Do not claim encryption, authorization, exactly-once behavior, rollback, or distributed-lock correctness unless current supporting source proves it.

---

# 18. Runtime and Compatibility

Document actual direct imports:

```txt
node:events
node:buffer
```

Document ESM and Node/server runtime assumptions.

Adjacent functionality may require `node:net`, workers, timers, AsyncLocalStorage, crypto, or other built-ins; inspect supporting source before listing them as client requirements.

Use package metadata for exact Node version and package exports.

If the minimum version remains undeclared, state exactly:

> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

Document `capabilities()` as the client’s reported capability object, not as independent proof that every lower-level feature is correctly configured on the Redis server.

---

# 19. Production Recipes

Include at least twelve source-valid recipes across the full set. Appropriate recipes include:

1. Construct, attach error handling, connect, and close.
2. Lazy client with `connectAsync()` timeout/AbortSignal.
3. Raw `sendCommand()` with timeout.
4. Command-policy denial handling.
5. Direct pipeline.
6. Fluent pipeline builder.
7. WATCH transaction with retry.
8. Fluent key chain.
9. Normal acknowledged publish.
10. Dedicated fire-and-forget publisher.
11. Buffer publishing.
12. Automatic and forced JSON stringify offload.
13. Channel, pattern, JSON, and sharded subscriptions.
14. Duplicate client.
15. Dedicated blocking role client.
16. Namespace and codec wrappers.
17. Tracking cache.
18. Lua script and Redis Function integration.
19. Streams and enterprise streams.
20. Lock/rate-limit/idempotency primitives.
21. Diagnostics and Prometheus export.
22. Graceful drain and shutdown.

Each recipe must include prerequisites, code, sent behavior, returned shape, cleanup, and limitations.

---

# 20. Troubleshooting

Include:

```md
| Symptom | Likely cause | How to confirm | Fix |
```

Cover applicable cases:

- Client never becomes ready.
- Connect timeout or aborted connect.
- `Redis command must be a non-empty array.`
- `Redis command argument is undefined` from the encoder path.
- Command denied by policy.
- Blocking command unexpectedly uses/does not use a role pool.
- Command times out but later reply arrives.
- Tombstone pressure event or reconnect.
- Pending reply underflow.
- Disconnect rejects pending commands.
- Ambiguous write after timeout/disconnect.
- Pipeline admission or command error.
- `EXEC` returns `null`.
- `publishFast()` reports publisher not ready.
- `publish()` returns `-1`.
- Pub/Sub handler does not fire.
- JSON handler/stringify error.
- JSON worker overflow or sync fallback.
- Role-pool acquisition timeout.
- Tracking cache does not invalidate.
- Drain timeout.
- Cleanup not awaited.
- Process remains alive due to sockets/workers.

Do not prescribe fixes that current source does not support.

---

# 21. FAQ and Appendix Requirements

The FAQ must contain at least twelve client-relevant questions.

The appendix must include:

- Export matrix.
- Public instance method matrix.
- Generated-method note/list when verified.
- Public property/manager matrix.
- Event matrix.
- Option matrix.
- Error-code matrix.
- Lifecycle state matrix.
- Metrics field matrix.
- Capability matrix.
- Return-shape matrix.
- Cleanup matrix.
- Redis command/reply behavior matrix.
- Supporting-module dependency map.
- Glossary.

---

# 22. Formatting and Style

Use clean rich Markdown with:

- Short paragraphs.
- Compact tables.
- Accurate JavaScript examples.
- ASCII flow diagrams.
- Blockquote callouts.
- Deterministic language.
- Redis terminology only.

Do not use hype.

Do not call a behavior “enterprise-grade” as a runtime guarantee merely because this prompt requests enterprise-quality documentation.

Use exact identifiers and exact casing.

When a method returns `this`, document chainability.

When a method returns a Proxy/builder/wrapper/lease, document the public-by-return surface.

When the code passes Redis results through, say so.

When behavior is external Redis behavior, label it.

---

# 23. Final Quality Gate

Before sending every chapter, verify:

- Exact target path is `src/redis/client.js`.
- Current source baseline has not changed.
- No old RawNode Redis revision was mixed in.
- No non-Redis database terminology remains.
- Every documented export/method/property exists.
- Generated methods are not guessed.
- Constructor defaults come from current normalization source.
- Events and payloads are source-backed.
- Error codes/messages are source-backed.
- Promise rejection vs synchronous throw is accurate.
- Delivery ambiguity is documented correctly.
- Push frames do not consume pending reply tickets.
- Main publish vs dedicated publisher behavior is separated.
- JSON sync/offload behavior is accurate.
- Role-pool and duplicate-client behavior is accurate.
- Shutdown order is accurate.
- Redis server behavior is labeled external.
- No unsupported cluster/Sentinel/TLS/AUTH claim appears.
- No unsourced performance claim appears.
- Internals are not presented as stable API.
- Exactly one chapter is present.
- Chapter 1 contains the full TOC.
- The closing handoff line is exact.

---

# 24. Generate Documentation for This Current Module

**Module name:** `RawNodeRedis Client`  
**Module path:** `src/redis/client.js`  
**Target source:** Embedded below  
**Initial response:** Chapter 1 only

Optional current supporting files should be supplied when required, especially:

```txt
src/redis/config/options.js
src/redis/core/connection.js
src/redis/core/pubsub.js
src/redis/dispatch/CommandEnvelope.js
src/redis/dispatch/CommandTicket.js
src/redis/dispatch/WireReplyQueue.js
src/redis/protocol/ProtocolDemultiplexer.js
src/redis/commands/metadata.js
src/redis/commands/methods.js
src/redis/security/redaction.js
src/redis/observability/index.js
src/redis/pool/ConnectionPool.js
src/redis/features/codecs/index.js
src/redis/features/tracking/ClientTrackingCache.js
src/redis/features/functions/FunctionManager.js
src/redis/features/primitives/index.js
src/redis/features/streams/EnterpriseStreams.js
src/redis/public/errors.js
src/redis/utils/scripts.js
src/redis/utils/streams.js
src/redis/utils/json-stringify-pool.js
src/redis/skins/fluent/transaction.js
src/redis/skins/fluent/chain.js
src/redis/index.js
package.json
```

Now generate **Chapter 1 — Introduction, Scope, and Mental Model** from the current source below.

---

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
