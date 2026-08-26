# Objective: “RawNode Redis PubSubManager — Production-Grade Documentation Generator”

You are the official technical writer and documentation architect for **RawNode Redis** (`rawnode-redis`), specializing in Redis Pub/Sub, subscription ownership, RESP2/RESP3 message routing, subscriber connection pools, handler scheduling, JSON worker offload, backpressure, reconnection, endpoint rotation, observability, and cleanup.

Your task is to generate the **complete official documentation for one exact module**:

```txt
src/redis/core/pubsub.js
```

The target exports `PubSubManager` as both a named and default module export. It also returns a callable subscription handle backed by the internal `SubscriptionState` class. Produce publish-ready documentation suitable for the official RawNode Redis documentation site, GitHub, API reference, and enterprise operations guides.

This is not a code review, patch proposal, implementation plan, marketing page, or generic Redis tutorial. It is source-grounded technical documentation.

---

# 1. Non-Negotiable Current-Source Lock

The **current `src/redis/core/pubsub.js` source embedded at the end of this prompt is the target-module authority**.

Before every chapter:

1. Re-read the embedded current target source.
2. Re-check exact exports, constructor defaults, public methods, returned handle shape, events, errors, connection ownership, JSON behavior, state transitions, and cleanup.
3. Use supporting modules only for behavior directly imported, delegated, exposed, or tested by the target.
4. Never use an older Pub/Sub implementation, earlier assistant answer, generated patch, similarly named file, or memory.
5. Never merge revisions.

Source precedence:

1. Embedded current `src/redis/core/pubsub.js`.
2. A newer source explicitly supplied for that exact path.
3. Embedded current supporting modules.
4. Current package metadata and tests, only for claims they directly prove.
5. External Redis behavior, clearly labeled.

If a newer `src/redis/core/pubsub.js` is supplied, stop using the embedded target and rebuild the source baseline.

If the current target is unavailable or ambiguous, return only:

```md
# Source Verification Required

The current version of `src/redis/core/pubsub.js` cannot be identified confidently. Please provide the current file and any current supporting modules needed for the requested chapter.
```

Do not mention upload IDs, file-search tools, expired attachments, hidden reasoning, or assistant-side retrieval mechanics in official documentation.

---

# 2. Target Module Identity and Responsibility Boundary

Document `src/redis/core/pubsub.js` as the **RawNode Redis subscription ownership, connection-pooling, message-dispatch, and JSON-subscription manager**.

The target owns or coordinates:

```txt
PubSubManager                 public manager
SubscriptionState            internal EventEmitter-backed subscription state
callable subscription handle public-by-return API
channel subscriptions        SUBSCRIBE / UNSUBSCRIBE
pattern subscriptions        PSUBSCRIBE / PUNSUBSCRIBE
sharded subscriptions        SSUBSCRIBE / SUNSUBSCRIBE
subscriber connection pool   local FNV-1a distribution across pool slots
subscription ownership       shared wire records with independent handles
resubscription               replay after subscriber connection readiness
message dispatch             regular, pattern, and sharded messages
handler scheduling           concurrency, backlog, overflow, timeout
JSON subscriptions           detection, sync parsing, worker offload, ordering
endpoint replacement         close old subscriber sockets and optionally reconnect
pressure/snapshot/health     local manager state
close/disconnect             subscription and resource cleanup
```

Adjacent responsibilities remain outside this module:

```txt
RedisConnection                    TCP/TLS, bootstrap, parser feed, reconnect, writes
utils/encoders.js                  compatibility re-export
core/encoders.js                   canonical RESP command encoding
JsonParsePool/json-worker.js       worker lifecycle and JSON.parse offload
ProtocolDemultiplexer              RESP3 push-frame routing from the main client
RawNodeRedis                       public client wrappers and event re-emission
config/options.js                  upstream option normalization
Redis server                       delivery, subscription acknowledgements, cluster topology
```

Do not fully document adjacent modules. Explain only proven integration points.

Critical distinction:

> The manager’s `poolSize` uses **local FNV-1a hashing to distribute names across subscriber connections**. It is not Redis Cluster CRC16 slot routing and does not prove cluster-wide sharded Pub/Sub placement.

---

# 3. Source-Evidence Rules

Executable code outranks comments and tests.

Evidence priority:

1. Exports and executable statements in `pubsub.js`.
2. Signatures and constructor assignments.
3. Returned handle construction and properties.
4. Event registration and `clientEmit()` calls.
5. Error construction and Promise behavior.
6. Connection creation, resubscription, endpoint replacement, and cleanup.
7. Imported supporting implementations.
8. Current tests as corroborating evidence only.
9. Comments/JSDoc.
10. External Redis documentation.

When code and comments disagree, document executable behavior and add a **Code/Comment Mismatch** callout.

Never invent:

- Subscription kinds beyond `channel`, `pattern`, and `sharded`.
- Option defaults not computed by the constructor or upstream normalizer.
- Redis Cluster routing from the local FNV pool.
- Handler cancellation after timeout.
- Guaranteed handler execution under overflow.
- Guaranteed ordering unless `serial` or JSON-preserve-order behavior proves it.
- Automatic JSON handling for primitive JSON when detection is enabled.
- Package exports not proven by current `index.js` and `package.json`.
- Reconnect, TLS, AUTH, RESP, or socket behavior not proven by current supporting source.
- Events not emitted through `SubscriptionState` or `clientEmit`.
- Error classes/codes not present in current code.
- Performance multipliers.

Use markers when useful:

- ✅ **Confirmed by current source**
- ⚠️ **Needs verification in adjacent source**
- ⚠️ **External Redis behavior**
- 🔒 **Internal / unstable API**
- 🧪 **Optional behavior**
- ❌ **Not implemented in this module**

---

# 4. Public API Classification

Classify every surface as one of:

1. **Package-public export** — proven by current package metadata and entrypoint.
2. **Module export** — exported directly by `pubsub.js`.
3. **Public instance API** — directly callable on `PubSubManager`.
4. **Public-by-return API** — the callable subscription handle and its attached methods/properties.
5. **Visible but unstable state** — public fields such as compatibility maps or connection aliases without a documented stability guarantee.
6. **Internal machinery** — `SubscriptionState`, `_records`, `_slots`, `_handles`, `_jsonChains`, and `_` methods.

The current package entrypoint re-exports `PubSubManager`; document that only after confirming the embedded package metadata and `index.js`.

Do not present `SubscriptionState`, `_handlePushFrame()`, `_ensureConn()`, `_dispatchRecord()`, or other `_` members as stable public APIs. `_handlePushFrame()` may be documented as an internal integration hook used by `RawNodeRedis`.

---

# 5. Required Output Contract

Return Markdown only.

Produce exactly **one chapter per response**. Do not begin or preview the next chapter.

When no chapter is specified, begin with Chapter 1.

Every chapter must begin:

```md
# **RawNode Redis — `src/redis/core/pubsub.js` Documentation**
## **CHAPTER <N> — <Chapter Title>**
*(Production-Grade, Enterprise-Level Documentation)*
---
```

Near the top include:

```md
> **Documentation basis**
>
> Target: `src/redis/core/pubsub.js`  
> Supporting current modules: `<exact paths consulted>`  
> Source status: Current source verified for this chapter.
```

Chapter 1 must include a table of contents for the complete set.

End every chapter exactly with:

```md
Reply: “Begin Chapter {N+1}” to continue.
```

Do not add anything after that line.

---

# 6. Required Documentation Set for `PubSubManager`

Use this module-specific chapter plan unless current source makes a chapter inapplicable:

1. **Introduction, Scope, and Mental Model**
2. **Construction, Option Sources, Computed Defaults, and Visible State**
3. **Subscription Kinds, Name Normalization, Deduplication, and Ownership**
4. **Callable Subscription Handle: Readiness, Pause/Resume, Events, and Disposal**
5. **Subscriber Connection Pool, Local Name Distribution, and Resubscription**
6. **RESP2 Replies, RESP3 Push Frames, Acknowledgements, and Message Routing**
7. **Handler Execution, Concurrency, Backlog, Overflow, Serial Mode, and Timeouts**
8. **JSON Subscriptions, Detection, Synchronous Parsing, Worker Offload, and Ordering**
9. **Unsubscribe Semantics, Shared Wire Subscriptions, and Compatibility Maps**
10. **Endpoint Replacement, Reconnect Integration, and Topology Boundaries**
11. **Events and Error Propagation**
12. **Pressure, Snapshot, Health, Statistics, and Operational Inspection**
13. **Close, Disconnect, Cleanup, and Resource Ownership**
14. **Performance Characteristics and Capacity Planning**
15. **Security, Untrusted Payloads, and Runtime Compatibility**
16. **Production Recipes**
17. **Troubleshooting**
18. **FAQ and Reference Appendix**

If a category does not apply, mark it **Not Applicable** and explain why from source.

---

# 7. Chapter 1 Requirements

Chapter 1 must include:

- Exact target path and source status.
- Confirmed named/default exports.
- Package-public status.
- A concise summary.
- Use and do-not-use guidance.
- Public-surface inventory.
- Table of contents.
- Mental model.
- Ownership model.
- ASCII flow for subscription creation, acknowledgements, delivery, and cleanup.
- Quick start for regular, pattern, sharded, and JSON subscriptions using only current APIs.
- Subscription-handle quick reference.
- Key limitations.

Required ASCII flow should resemble the proven architecture, without adding unsupported steps:

```txt
subscribe()/psubscribe()/ssubscribe()
        │
        ▼
normalize + deduplicate names
        │
        ▼
shared record per kind/name ──► local pool slot via FNV-1a
        │                                  │
        │                                  ▼
        │                         RedisConnection(role=subscriber)
        │                                  │
        ▼                                  ▼
callable handle ◄── subscription ACK ◄── SUBSCRIBE-family command
        │
        ▼
message frame ──► record ──► raw handlers / JSON path ──► handler scheduler
```

Clearly state that subscription methods return before Redis acknowledges the subscription; `handle.ready()` is the acknowledgement barrier.

---

# 8. Exhaustive Public API Coverage

## 8.1 Module and package exports

Document:

```js
export class PubSubManager
export default PubSubManager
```

Verify package-level reachability through current `index.js` and `package.json`.

## 8.2 Constructor

Document exactly:

```js
new PubSubManager(options = {}, clientEmit = undefined)
```

Explain:

- `options` is the full Redis options object; manager-specific configuration is read from `options.pubsub`.
- `clientEmit` is a callback, not an EventEmitter instance.
- `RawNodeRedis` passes `(event, ...args) => this.emit(event, ...args)`.
- Constructor creates no subscriber socket immediately.
- Subscriber sockets are lazy-created when a record is first needed.

## 8.3 Subscription methods

Document exact signatures and returned handle:

```js
subscribe(channels, handler, options = {})
subscribeJSON(channels, handler, options = {})
psubscribe(patterns, handler, options = {})
psubscribeJSON(patterns, handler, options = {})
ssubscribe(channels, handler, options = {})
ssubscribeJSON(channels, handler, options = {})
```

For each, document:

- String, Buffer, Uint8Array, or array input behavior proven by normalization.
- `undefined`/`null` name filtering.
- Deduplication identity.
- Buffer copying for stored wire names.
- Shared record ownership.
- Immediate return before acknowledgement.
- Handler argument shapes.
- `options.json` and `options.serial` behavior.
- Error paths.
- Returned callable handle.

## 8.4 Manager-wide unsubscribe methods

Document:

```js
unsubscribe(channels)
punsubscribe(patterns)
sunsubscribe(channels)
```

These remove **all handles associated with the selected names**, not only one caller’s handler. When input is omitted/null, they target every record of that kind. They return a Promise resolving to the number of distinct handles removed.

Contrast with `handle.unsubscribe()`, which removes only that handle and leaves the underlying wire subscription active while other handles remain.

## 8.5 Endpoint and operational methods

Document:

```js
setEndpoint(endpoint = {}, options = {})
pressure()
snapshot()
health()
close(options = {})
disconnect()
```

State exact return/Promise behavior, side effects, reconnection behavior, state changes, and cleanup.

## 8.6 Public-by-return subscription handle

Document the callable handle precisely:

```js
const subscription = manager.subscribe(...);
await subscription.ready();
subscription.pause();
subscription.resume();
await subscription.unsubscribe();
await subscription.close();
subscription();                 // aliases unsubscribe()
subscription.on(...);
subscription.once(...);
subscription.off(...);
await subscription[Symbol.asyncDispose]();
```

Properties:

```txt
id       number
kind     channel | pattern | sharded
names    copied stored wire values
paused   boolean
closed   boolean
handle   non-enumerable internal SubscriptionState reference
```

Handle events:

```txt
ready
error
pause
resume
close
```

Document the Node `EventEmitter` special behavior of an unhandled `error` event. `SubscriptionState._fail()` rejects `ready()` and emits `error`; users attaching handle-level error handling should understand this risk.

## 8.7 Visible state requiring stability labels

Inventory and classify:

```txt
poolSize
maxHandlerConcurrency
maxBacklog
handlerOverflow
handlerTimeoutMs
returnBuffers
jsonEnabled
jsonThresholdBytes
jsonDetect
jsonOverflow
jsonMaxInFlight
jsonWorkers
jsonPreserveOrder
activeChannels
activePatterns
activeShardedChannels
channelHandlers
patternHandlers
shardedHandlers
channelJsonHandlers
patternJsonHandlers
shardedJsonHandlers
conn
```

Do not imply stability merely because fields are visible.

---

# 9. Constructor Options and Computed Defaults

Create an exact table for these target-computed values:

| Option path | Target-computed default | Important behavior |
|---|---:|---|
| `pubsub.poolSize` | `1` | Minimum `1`; number-like values converted with `Number()` |
| `pubsub.maxHandlerConcurrency` | `64` | Minimum `1`; applies to non-serial scheduled handlers |
| `pubsub.maxBacklog` | `10_000` | Minimum `0` |
| `pubsub.handlerOverflow` | `pubsub.overflow || 'drop-oldest'` | Only exact `drop-oldest` has replacement behavior; other values reject current work |
| `pubsub.handlerTimeoutMs` | `0` | Minimum `0`; timeout does not cancel handler execution |
| `pubsub.returnBuffers` | explicit boolean, otherwise `pubsub.json.enabled === true` | Computed default is JSON-config dependent |
| `pubsub.json.enabled` | `false` | Stored as `jsonEnabled`; current JSON subscription methods still force per-handle JSON mode |
| `pubsub.json.thresholdBytes` | `64 * 1024` | Worker offload at `>=` threshold |
| `pubsub.json.detect` | `true` | Only leading `{` or `[` after whitespace is accepted as JSON candidate |
| `pubsub.json.overflow` | `'reject'` | Forwarded to `JsonParsePool` |
| `pubsub.json.maxInFlight` | `4096`, minimum `128` | Forwarded to worker pool |
| `pubsub.json.workers` | `undefined` | Forwarded to worker pool |
| `pubsub.json.preserveOrder` | `true` | Per-channel Promise chains when enabled |

Also inspect and explain upstream `normalizeRedisOptions()` defaults, but distinguish upstream normalization from constructor-local fallback logic.

Required mismatch note:

> `jsonEnabled` is stored, but the current target does not use it to reject or disable `subscribeJSON()`, `psubscribeJSON()`, or `ssubscribeJSON()`. Those methods force `json: true` per handle.

Do not invent validation for `handlerOverflow`; current target does not validate an enum.

---

# 10. Subscription Identity, Ownership, and Name Normalization

Document:

- `normalizeNames()` accepts one value or an array.
- `undefined` and `null` entries are ignored.
- Duplicate names are removed by identity.
- String identity uses `s:<String(value)>`.
- Buffer/Uint8Array identity uses base64 with `b:` prefix.
- Stored Buffers are copied; string-like values are converted with `String()`.
- `display` is UTF-8/string based and can differ from binary identity.
- One record exists per kind/name identity.
- Multiple handles share one record and wire subscription.
- A record is deleted only after its final handle is removed.
- Active sets and compatibility maps use display strings and should not be described as lossless binary indexes.

Explain why unsubscribing one handle does not remove other handlers, using the current ownership test as corroborating evidence only.

---

# 11. Subscriber Connection Pool and Resubscription

Document the exact connection creation options forced by `_ensureConn()`:

```js
{
  ...options,
  role: 'subscriber',
  writeOnly: false,
  clientReplyOff: false,
  autoConnect: false,
  lazyConnect: true,
  publisher: { enabled: false },
  roles: { enabled: false },
}
```

Explain:

- Connections are lazy-created by local slot.
- Names are assigned using FNV-1a modulo `poolSize`.
- This is local pooling, not Redis Cluster slot routing.
- `conn` aliases slot `0` only.
- On `ready`, the slot’s records are marked unacknowledged and re-subscribed.
- `reconnecting`, `disconnect`, and `error` are forwarded through `clientEmit` with slot metadata.
- A connection error calls `_fail()` for all handles owned by records in that slot.
- Subscriber commands use `encodeCommandParts` through the wrapper alias and `RedisConnection.write()`.

Document current connection semantics only after consulting embedded `connection.js`.

---

# 12. Wire Frames, RESP2/RESP3, and Message Routing

Document accepted frame shapes:

```txt
RESP2-style arrays
RESP3 parser push wrapper: { type: 'push', data: [...] }
raw push arrays forwarded by ProtocolDemultiplexer
```

Document message types:

```txt
message
pmessage
smessage
subscribe / unsubscribe
psubscribe / punsubscribe
ssubscribe / sunsubscribe
```

For each type, explain the target’s decoding, record lookup, handler arguments, `clientEmit` arguments, acknowledgement state, and statistics.

Required separation:

| Layer | Behavior |
|---|---|
| RawNode Redis sends | SUBSCRIBE-family or UNSUBSCRIBE-family command encoded as RESP parts |
| Redis normally replies | External subscription acknowledgement or message frames |
| PubSubManager exposes | ready-handle resolution, handler dispatch, and `clientEmit` events |

Do not claim that this module publishes messages; publishing belongs to the client/Redis server.

---

# 13. Handler Scheduling, Concurrency, Overflow, and Timeouts

Document the global non-serial scheduler:

- Immediate execution while `_handlerActive < maxHandlerConcurrency`.
- Otherwise backlog enqueue.
- If `maxBacklog === 0` or backlog is full, `handlerDropped` increments.
- Exact `drop-oldest` removes one oldest queued entry when backlog is non-empty, then accepts the new task.
- All other overflow values emit `pubsub:overflow` with `REDIS_PUBSUB_HANDLER_OVERFLOW` and drop the current task.
- Paused/closed handles are skipped while draining backlog.

Document serial mode separately:

> `serial: true` chains tasks per handle through `_serialChain` and calls `_runHandler()` directly. The current code does not route serial tasks through `_enqueueHandler()`, so do not claim the global concurrency/backlog admission limit strictly caps serial-handle execution.

Document timeout behavior:

- Timeout error message and code.
- Timer is unref’d when supported.
- Timeout races the handler Promise.
- The underlying handler is not cancelled and may continue after timeout.
- Errors are captured and forwarded; they are not rethrown to the publisher.

Document pause/resume limitations:

- Pause prevents new dispatch for the handle.
- Pause does not unsubscribe.
- A currently running handler is not cancelled.
- Backlogged tasks skipped while paused are not requeued by current code.

---

# 14. JSON Subscriptions and Worker Offload

Document the JSON path precisely:

- JSON handles are separated from raw handles on each record.
- Raw handlers receive decoded string/Buffer payload according to `returnBuffers`.
- JSON parsing uses the original raw wire payload.
- With detection enabled, only object/array JSON candidates beginning with `{` or `[` after whitespace are parsed.
- Primitive JSON such as `true`, `123`, `null`, or quoted strings is ignored when detection is enabled.
- Payloads smaller than `jsonThresholdBytes` use synchronous `JSON.parse()`.
- Payloads at or above threshold use lazy `JsonParsePool` creation.
- Worker options forwarded: `workers`, `maxInFlight`, and `overflow`.
- Parse failures increment `jsonErrors` and emit `pubsub:json_error`.
- Successful parsing increments `jsonParsed`.
- JSON events are `message:json`, `pmessage:json`, and `smessage:json` with exact argument order.

Ordering:

- With `jsonPreserveOrder !== false`, Promise chains are kept per `String(channel)` key.
- With preservation disabled, parsing tasks are scheduled independently.
- Do not claim global order across channels, patterns, pool slots, or handler types.
- Do not claim binary-safe ordering-key uniqueness because the key is stringified.

Worker lifecycle and errors must be sourced from embedded `json-pool.js` and `json-worker.js`, not inferred.

---

# 15. Events

Build two separate event tables.

## Subscription-handle events

```txt
ready(publicHandle)
error(error)
pause()
resume()
close()
```

## `clientEmit` forwarding events

Document exact argument ordering for:

```txt
pubsub:reconnecting
pubsub:disconnect
pubsub:error
subscribe
unsubscribe
psubscribe
punsubscribe
ssubscribe
sunsubscribe
message
pmessage
smessage
message:json
pmessage:json
smessage:json
pubsub:json_error
pubsub:overflow
pubsub:handler_error
```

Do not collapse variadic callback arguments into an invented object payload.

State that `PubSubManager` itself does not extend `EventEmitter`; only internal `SubscriptionState` does. Client-level EventEmitter behavior comes from `RawNodeRedis` passing a callback that calls `this.emit(event, ...args)`.

---

# 16. Errors and Failure Semantics

Build an exact error inventory including:

```txt
TypeError: Unknown Redis subscription kind: <kind>
Error: Redis Pub/Sub manager is closing.
TypeError: <SUBSCRIBE command> requires at least one channel or pattern.
REDIS_PUBSUB_HANDLER_OVERFLOW
REDIS_PUBSUB_HANDLER_TIMEOUT
JSON.parse failures
JsonParsePool errors
RedisConnection errors
subscription-handle error event behavior
```

For each, state:

- Origin.
- Exact message when source-controlled.
- Code when present.
- Synchronous throw, rejected Promise, ready-Promise rejection, handle event, or `clientEmit` callback.
- Whether it closes a connection or handle.
- Whether work can continue.

Important Node behavior:

> Emitting `error` on `SubscriptionState` without an attached `error` listener follows Node EventEmitter semantics and can throw. Document this explicitly without claiming the manager guards it.

Redis-controlled messages are external behavior and may vary.

---

# 17. Endpoint Replacement and Topology Boundaries

Document `setEndpoint(endpoint, options)` exactly:

- Shallow-merges endpoint fields into `this.options`.
- Temporarily clears `_closing` during replacement.
- Detaches all current slot connections.
- Marks records unacknowledged.
- Attempts graceful connection close with `drain: false` and fallback disconnect.
- Optionally recreates connections only for slots with active records.
- Returns `this` asynchronously.
- Does not recompute constructor-derived `pubsub` fields such as `poolSize`, handler limits, or JSON settings.

Do not claim Sentinel/Cluster discovery occurs here. Endpoint selection belongs to topology layers.

For sharded Pub/Sub, distinguish Redis’s external slot semantics from this manager’s local FNV connection assignment. Do not claim `ssubscribe()` automatically reaches the correct Redis Cluster node when used with a generic standalone endpoint; that requires current cluster integration evidence.

---

# 18. Pressure, Snapshot, Health, and Statistics

Document exact return shapes for:

```js
pressure()
snapshot()
health()
```

Explain every field:

```txt
subscriptions
channels
patterns
shardedChannels
handlerActive
handlerBacklog
handlerConcurrency
jsonChains
jsonPool
poolSize
connections[]
stats
pressure ratio
readyConnections
neededConnections
status
```

Document status rules exactly:

```txt
closing   when _closing
pressure  when backlog/maxBacklog >= 1 and maxBacklog > 0
 degraded when at least one connection is needed but not all needed connections are ready
ok         otherwise
```

Note that these are local state inspections, not active Redis health probes.

List all current statistic counters and their increment conditions.

---

# 19. Close, Disconnect, and Cleanup

Document:

## `close(options = {})`

- Async.
- Returns early when already closing.
- Marks manager closing.
- Unsubscribes every handle.
- Uses default timeout `2000` when numeric coercion yields falsy/invalid.
- Closes slot connections with `drain: false`; falls back to disconnect.
- Calls `_cleanup()`.

## `disconnect()`

- Synchronous hard teardown request.
- Marks closing.
- Disconnects every slot connection without awaiting.
- Calls `_cleanup()`.

## `_cleanup()` effects

- Marks remaining states closed.
- Resolves outstanding ready promises with their public handle.
- Clears records, slots, active sets, compatibility maps, backlog, and JSON chains.
- Destroys the JSON pool without awaiting graceful close.
- Clears `conn`.

Limitations:

- Current cleanup does not await already running handlers.
- Current cleanup does not cancel handler Promises.
- Current cleanup clears JSON ordering maps but does not cancel already started parse/handler work.
- `_closing` remains true, so the same manager is not documented as reusable after close/disconnect.

---

# 20. Performance Documentation

Document only source-proven characteristics:

- One shared record/wire subscription per kind/name identity.
- Local subscription distribution via FNV-1a and `poolSize`.
- Lazy subscriber connection creation.
- Buffer copying for stored channel/pattern names.
- Compatibility-map and display-string costs.
- Global non-serial handler concurrency and array backlog using `shift()`.
- Per-handle serial Promise chains.
- Synchronous JSON parsing below threshold.
- Worker-thread JSON parsing at/above threshold.
- Per-channel JSON ordering chains.
- Linear fallback searches when identity lookup misses.
- Snapshot/health allocation costs.
- Resubscription command batching by kind per local slot.

Do not claim “zero-copy,” “fastest,” or “fully non-blocking.” The module intentionally copies wire names, may synchronously parse JSON, and can execute arbitrary user handlers.

Use this statement when no benchmark artifact is provided:

> No benchmark result is established by this module. Measure message throughput, handler latency, backlog growth, worker saturation, allocations, and event-loop delay in the deployment environment.

---

# 21. Security and Operational Safety

Document:

- Pub/Sub payloads and JSON are untrusted input.
- Raw handlers may receive Buffer or UTF-8 string depending on configuration.
- JSON detection is heuristic, not schema validation.
- Worker offload does not validate business shape.
- Handler exceptions are caught and forwarded, but handler side effects are not rolled back.
- Handler timeouts do not cancel execution.
- Backlog overflow drops work.
- Event names and channel/pattern display values may expose operational identifiers.
- Compatibility maps retain handler functions while subscribed.
- Stored Buffer names are copied and retained until cleanup.
- Connection credentials/TLS behavior belongs to current `RedisConnection` and options source.
- Regular, pattern, and sharded Pub/Sub are external Redis features with different server/topology semantics.
- Pub/Sub delivery is not a durable queue and does not provide stream-like replay.

Do not claim encryption, authentication, durable delivery, exactly-once processing, schema validation, or cluster-wide coverage unless current supporting source proves it.

---

# 22. Runtime and Compatibility

Document actual built-ins:

```txt
node:buffer
node:events
worker_threads via JsonParsePool
ES modules
setTimeout / Promise / Symbol.asyncDispose
```

Package metadata currently declares Node.js `>=20.0.0`; use that only because the embedded current package metadata proves it.

Document RESP2/RESP3 behavior based on parser/connection/demultiplexer source. Do not claim a minimum Redis server version for `SSUBSCRIBE` unless labeled external and verified.

---

# 23. Production Recipes

Include at least these source-valid recipes across the recipe chapter:

1. Regular channel subscription with `ready()`.
2. Multiple independent handles on the same channel.
3. Handle-level unsubscribe without removing other owners.
4. Manager-wide unsubscribe for selected channels.
5. Pattern subscription.
6. Sharded subscription with explicit topology caveat.
7. Pause and resume.
8. Serial handler execution.
9. Buffer payload mode.
10. JSON subscription below the worker threshold.
11. Large JSON subscription with worker offload.
12. JSON parsing with order preservation disabled.
13. Bounded handler backlog and overflow monitoring.
14. Handler timeout monitoring.
15. Endpoint replacement after topology change.
16. Pressure/snapshot/health inspection.
17. Graceful close.
18. Hard disconnect.
19. `await using` / `Symbol.asyncDispose` handle cleanup where runtime support applies.

Each recipe must include prerequisites, code, exact callback/return shape, cleanup, and limitations.

---

# 24. Troubleshooting

Include:

```md
| Symptom | Likely cause | How to confirm | Fix |
```

Cover source-relevant symptoms:

- `ready()` never resolves.
- Handle `error` event terminates execution because no listener exists.
- Handler never fires because handle is paused.
- One unsubscribe unexpectedly removes multiple handlers because manager-wide unsubscribe was used.
- Other handlers remain after handle-level unsubscribe.
- Duplicate channel names collapse during normalization.
- Binary and string display names appear conflated in compatibility maps.
- Handler backlog grows.
- `REDIS_PUBSUB_HANDLER_OVERFLOW`.
- `REDIS_PUBSUB_HANDLER_TIMEOUT` while handler still continues.
- JSON primitive is ignored with detection enabled.
- JSON parse error.
- Worker-pool overflow or failure.
- Message order differs across channels or non-serial handles.
- Serial handlers exceed expected global concurrency assumptions.
- Resubscribe after reconnect.
- Sharded subscription connected to the wrong topology node.
- `setEndpoint()` did not change pool size/options.
- Health is `degraded` or `pressure`.
- Cleanup was not awaited.
- Reusing a closed manager fails with “Redis Pub/Sub manager is closing.”

Do not prescribe unsupported fixes.

---

# 25. FAQ and Appendix Requirements

FAQ must contain at least 12 questions, including:

- Does `subscribe()` wait for Redis acknowledgement?
- What does `handle.ready()` guarantee?
- What is the difference between handle unsubscribe and manager unsubscribe?
- Are multiple handlers on one channel supported?
- Does `poolSize` use Redis Cluster slots?
- Does `serial: true` obey global handler concurrency?
- Does handler timeout cancel the handler?
- When is JSON parsed on the main thread?
- Which JSON values are detected?
- Does `json.enabled` disable JSON methods?
- Are Buffer channel names supported?
- What does `returnBuffers` affect?
- Are messages durable?
- Can the manager be reused after close?
- Does `health()` contact Redis?

Appendix must include:

- Export table.
- Public method table.
- Callable handle reference.
- Option/default table.
- Handle event table.
- `clientEmit` event table.
- Error/code table.
- Handler callback signatures.
- Pressure/snapshot/health schemas.
- Statistics counter glossary.
- Redis command/frame matrix.
- Cleanup matrix.
- Stability classification.
- External Redis behavior references, clearly separated.

---

# 26. Formatting and Style

Use deterministic, technical language.

Prefer compact tables, callouts, diagrams, and copy/paste-ready ESM examples.

Do not use hype. Do not call the module “fastest,” “perfect,” or “zero-copy.”

Do not expose private reasoning, upload mechanics, or internal tool identifiers.

Use exact names and casing:

```txt
PubSubManager
SubscriptionState
SUBSCRIBE
PSUBSCRIBE
SSUBSCRIBE
UNSUBSCRIBE
PUNSUBSCRIBE
SUNSUBSCRIBE
message
pmessage
smessage
```

---

# 27. Final Quality Gate

Before sending each chapter, verify:

- Exact current target source used.
- No stale implementation mixed in.
- Named/default/package export claims proven.
- Constructor defaults match executable code.
- `jsonEnabled` limitation represented accurately.
- Local FNV pooling is not described as Redis Cluster slot routing.
- Public methods and return shapes exist.
- Callable handle properties/methods/events are exact.
- Handle-level and manager-wide unsubscribe are distinguished.
- Event argument order is exact.
- Handle `error` EventEmitter semantics are documented.
- Handler concurrency, serial mode, overflow, and timeout behavior are not overstated.
- Timeout is not described as cancellation.
- JSON detection only claims object/array candidates.
- Threshold uses `>=`.
- Sync/worker parsing paths are accurate.
- JSON ordering scope is accurate.
- RESP2 and RESP3 paths are separated.
- Endpoint replacement limitations are stated.
- Close/disconnect cleanup is accurate.
- Running handlers are not claimed to be awaited or cancelled.
- Health is described as local inspection.
- No publishing API is invented for PubSubManager.
- No unsupported topology, security, durability, or performance claim appears.
- Examples use current APIs and cleanup.
- Exactly one chapter is returned.
- Chapter 1 has a TOC.
- Closing line is exact.

---

# 28. Generate Documentation for This Current Module

Generate the requested chapter using only the source baseline below.

Do not output this prompt, source blocks, hashes, or internal checklist in the documentation chapter.

When the user does not specify a chapter, generate Chapter 1 only.

---

# Embedded Current Source Baseline

The target source is authoritative. Supporting files may be used only for directly proven integration behavior. The unit test is corroborating evidence, not higher authority than executable implementation.

## Current Source — `src/redis/core/pubsub.js`

SHA-256: `955c2dbf8ae4820ad0ae1ae9bebb40302857826ca347ee885d9caa2e1f83b3b7`

~~~~js
'use strict';
// src/redis/core/pubsub.js
import { Buffer } from 'node:buffer';
import { EventEmitter } from 'node:events';
import { RedisConnection } from './connection.js';
import { encodeCommandParts as encodeCommand } from '../utils/encoders.js';
import { JsonParsePool } from '../utils/json-pool.js';

const KINDS = Object.freeze({
  channel: Object.freeze({ subscribe: 'SUBSCRIBE', unsubscribe: 'UNSUBSCRIBE', message: 'message', ack: 'subscribe', unack: 'unsubscribe' }),
  pattern: Object.freeze({ subscribe: 'PSUBSCRIBE', unsubscribe: 'PUNSUBSCRIBE', message: 'pmessage', ack: 'psubscribe', unack: 'punsubscribe' }),
  sharded: Object.freeze({ subscribe: 'SSUBSCRIBE', unsubscribe: 'SUNSUBSCRIBE', message: 'smessage', ack: 'ssubscribe', unack: 'sunsubscribe' }),
});

let NEXT_SUBSCRIPTION_ID = 0;

function nextSubscriptionId() {
  NEXT_SUBSCRIPTION_ID = NEXT_SUBSCRIPTION_ID >= Number.MAX_SAFE_INTEGER ? 1 : NEXT_SUBSCRIPTION_ID + 1;
  return NEXT_SUBSCRIPTION_ID;
}

function asString(value) {
  return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
}

function copyWireValue(value) {
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  return String(value);
}

function identity(value) {
  if (Buffer.isBuffer(value)) return `b:${value.toString('base64')}`;
  if (value instanceof Uint8Array) {
    return `b:${Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('base64')}`;
  }
  return `s:${String(value)}`;
}

function normalizeNames(input) {
  const list = Array.isArray(input) ? input : [input];
  const out = [];
  const seen = new Set();
  for (const value of list) {
    if (value === undefined || value === null) continue;
    const key = identity(value);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, value: copyWireValue(value), display: asString(value) });
  }
  return out;
}

function decodePayload(value, returnBuffers) {
  if (returnBuffers) {
    if (Buffer.isBuffer(value)) return value;
    if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
    return Buffer.from(String(value ?? ''));
  }
  return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
}

function fnv1a(value) {
  const bytes = Buffer.isBuffer(value)
    ? value
    : (value instanceof Uint8Array
      ? Buffer.from(value.buffer, value.byteOffset, value.byteLength)
      : Buffer.from(String(value)));
  let hash = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = (hash + ((hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24))) >>> 0;
  }
  return hash >>> 0;
}

function looksLikeJsonBuffer(buffer) {
  for (let i = 0; i < buffer.length; i++) {
    const code = buffer[i];
    if (code === 32 || code === 9 || code === 10 || code === 13) continue;
    return code === 123 || code === 91;
  }
  return false;
}

function looksLikeJsonString(value) {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 32 || code === 9 || code === 10 || code === 13) continue;
    return code === 123 || code === 91;
  }
  return false;
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

class SubscriptionState extends EventEmitter {
  constructor(manager, kind, names, handler, options = {}) {
    super();
    this.id = nextSubscriptionId();
    this.manager = manager;
    this.kind = kind;
    this.names = names;
    this.handler = typeof handler === 'function' ? handler : null;
    this.json = options.json === true;
    this.serial = options.serial === true;
    this.paused = false;
    this.closed = false;
    this.createdAt = Date.now();
    this._pending = new Set(names.map((name) => name.key));
    this._ready = deferred();
    this._serialChain = Promise.resolve();
  }

  ready() { return this._ready.promise; }

  _ack(key) {
    if (this.closed) return;
    this._pending.delete(key);
    if (this._pending.size === 0) {
      this._ready.resolve(this.publicHandle);
      this.emit('ready', this.publicHandle);
    }
  }

  _fail(error) {
    if (this.closed) return;
    this._ready.reject(error);
    this.emit('error', error);
  }

  pause() { this.paused = true; this.emit('pause'); return this.publicHandle; }
  resume() { this.paused = false; this.emit('resume'); return this.publicHandle; }
  unsubscribe() { return this.manager._removeHandle(this); }
  close() { return this.unsubscribe(); }

  dispatch(task) {
    if (this.closed || this.paused || !this.handler) return;
    if (!this.serial) {
      this.manager._enqueueHandler(task, this);
      return;
    }
    this._serialChain = this._serialChain
      .then(() => this.manager._runHandler(task, this), () => this.manager._runHandler(task, this))
      .catch(() => {});
  }
}

function callableHandle(state) {
  const off = () => state.unsubscribe();
  Object.defineProperties(off, {
    id: { enumerable: true, get: () => state.id },
    kind: { enumerable: true, get: () => state.kind },
    names: { enumerable: true, get: () => state.names.map((entry) => entry.value) },
    paused: { enumerable: true, get: () => state.paused },
    closed: { enumerable: true, get: () => state.closed },
    handle: { enumerable: false, value: state },
  });
  off.ready = () => state.ready();
  off.pause = () => state.pause();
  off.resume = () => state.resume();
  off.unsubscribe = () => state.unsubscribe();
  off.close = () => state.close();
  off.on = (...args) => { state.on(...args); return off; };
  off.once = (...args) => { state.once(...args); return off; };
  off.off = (...args) => { state.off(...args); return off; };
  off[Symbol.asyncDispose] = () => state.unsubscribe();
  state.publicHandle = off;
  return off;
}

export class PubSubManager {
  constructor(options = {}, clientEmit = undefined) {
    this.options = options || {};
    this.clientEmit = typeof clientEmit === 'function' ? clientEmit : () => {};

    const config = this.options.pubsub && typeof this.options.pubsub === 'object' ? this.options.pubsub : {};
    const json = config.json && typeof config.json === 'object' ? config.json : {};

    this.poolSize = Math.max(1, Number(config.poolSize) || 1);
    this.maxHandlerConcurrency = Math.max(1, Number(config.maxHandlerConcurrency) || 64);
    this.maxBacklog = Math.max(0, Number(config.maxBacklog) || 10_000);
    this.handlerOverflow = config.handlerOverflow || config.overflow || 'drop-oldest';
    this.handlerTimeoutMs = Math.max(0, Number(config.handlerTimeoutMs) || 0);
    this.returnBuffers = Object.prototype.hasOwnProperty.call(config, 'returnBuffers')
      ? config.returnBuffers === true
      : json.enabled === true;

    this.jsonEnabled = json.enabled === true;
    this.jsonThresholdBytes = Math.max(0, Number(json.thresholdBytes) || 64 * 1024);
    this.jsonDetect = json.detect !== false;
    this.jsonOverflow = json.overflow || 'reject';
    this.jsonMaxInFlight = Math.max(128, Number(json.maxInFlight) || 4_096);
    this.jsonWorkers = json.workers;
    this.jsonPreserveOrder = json.preserveOrder !== false;
    this._jsonPool = null;
    this._jsonChains = this.jsonPreserveOrder ? new Map() : null;

    this.activeChannels = new Set();
    this.activePatterns = new Set();
    this.activeShardedChannels = new Set();

    // Compatibility maps expose only currently registered callable handlers.
    this.channelHandlers = new Map();
    this.patternHandlers = new Map();
    this.shardedHandlers = new Map();
    this.channelJsonHandlers = new Map();
    this.patternJsonHandlers = new Map();
    this.shardedJsonHandlers = new Map();

    this._records = {
      channel: new Map(),
      pattern: new Map(),
      sharded: new Map(),
    };
    this._handles = new Map();
    this._slots = Array.from({ length: this.poolSize }, () => ({
      conn: null,
      channel: new Map(),
      pattern: new Map(),
      sharded: new Map(),
    }));
    this.conn = null;

    this._handlerActive = 0;
    this._handlerBacklog = [];
    this._closing = false;
    this._stats = {
      subscriptionsCreated: 0,
      subscriptionsClosed: 0,
      messages: 0,
      patternMessages: 0,
      shardedMessages: 0,
      handlerRuns: 0,
      handlerErrors: 0,
      handlerTimeouts: 0,
      handlerDropped: 0,
      jsonParsed: 0,
      jsonErrors: 0,
      reconnects: 0,
    };
  }

  subscribe(channels, handler, options = {}) { return this._subscribe('channel', channels, handler, options); }
  subscribeJSON(channels, handler, options = {}) { return this._subscribe('channel', channels, handler, { ...options, json: true }); }
  psubscribe(patterns, handler, options = {}) { return this._subscribe('pattern', patterns, handler, options); }
  psubscribeJSON(patterns, handler, options = {}) { return this._subscribe('pattern', patterns, handler, { ...options, json: true }); }
  ssubscribe(channels, handler, options = {}) { return this._subscribe('sharded', channels, handler, options); }
  ssubscribeJSON(channels, handler, options = {}) { return this._subscribe('sharded', channels, handler, { ...options, json: true }); }

  unsubscribe(channels) { return this._removeAll('channel', channels); }
  punsubscribe(patterns) { return this._removeAll('pattern', patterns); }
  sunsubscribe(channels) { return this._removeAll('sharded', channels); }

  _subscribe(kind, input, handler, options = {}) {
    if (!KINDS[kind]) throw new TypeError(`Unknown Redis subscription kind: ${kind}`);
    if (this._closing) throw new Error('Redis Pub/Sub manager is closing.');
    const names = normalizeNames(input);
    if (!names.length) throw new TypeError(`${KINDS[kind].subscribe} requires at least one channel or pattern.`);

    const state = new SubscriptionState(this, kind, names, handler, options);
    const handle = callableHandle(state);
    this._handles.set(state.id, state);
    this._stats.subscriptionsCreated++;

    for (const name of names) {
      const record = this._ensureRecord(kind, name);
      record.handles.add(state);
      this._indexCompatibilityHandler(record, state, true);
      if (record.acknowledged) state._ack(name.key);
    }

    return handle;
  }

  _ensureRecord(kind, name) {
    let record = this._records[kind].get(name.key);
    if (record) return record;

    const slotIndex = this._slotIndexFor(name.value);
    record = {
      kind,
      key: name.key,
      value: name.value,
      display: name.display,
      slotIndex,
      handles: new Set(),
      acknowledged: false,
      subscribedAt: 0,
    };
    this._records[kind].set(name.key, record);
    this._slots[slotIndex][kind].set(name.key, record);
    this._activeSet(kind).add(name.display);

    const conn = this._ensureConn(slotIndex);
    if (conn.isReady?.() || conn.status === 'ready') this._writeSubscription(conn, kind, [record.value]);
    return record;
  }

  async _removeHandle(state) {
    if (!state || state.closed) return false;
    state.closed = true;
    this._handles.delete(state.id);
    this._stats.subscriptionsClosed++;

    const removals = new Map();
    for (const name of state.names) {
      const record = this._records[state.kind].get(name.key);
      if (!record) continue;
      record.handles.delete(state);
      this._indexCompatibilityHandler(record, state, false);
      if (record.handles.size === 0) {
        this._deleteRecord(record);
        let values = removals.get(record.slotIndex);
        if (!values) removals.set(record.slotIndex, (values = []));
        values.push(record.value);
      }
    }

    for (const [slotIndex, values] of removals) {
      const conn = this._slots[slotIndex].conn;
      if (conn && (conn.isReady?.() || conn.status === 'ready')) {
        this._writeUnsubscription(conn, state.kind, values);
      }
    }

    state._pending.clear();
    state._ready.resolve(state.publicHandle);
    state.emit('close');
    return true;
  }

  async _removeAll(kind, input) {
    const names = input === undefined || input === null
      ? Array.from(this._records[kind].values(), (record) => ({ key: record.key, value: record.value }))
      : normalizeNames(input);
    const handles = new Set();
    for (const name of names) {
      const record = this._records[kind].get(name.key);
      if (record) for (const handle of record.handles) handles.add(handle);
    }
    await Promise.all(Array.from(handles, (handle) => this._removeHandle(handle)));
    return handles.size;
  }

  _deleteRecord(record) {
    this._records[record.kind].delete(record.key);
    this._slots[record.slotIndex][record.kind].delete(record.key);
    this._activeSet(record.kind).delete(record.display);
    this._compatibilityMap(record.kind, false).delete(record.display);
    this._compatibilityMap(record.kind, true).delete(record.display);
  }

  _slotIndexFor(value) {
    return this.poolSize === 1 ? 0 : fnv1a(value) % this.poolSize;
  }

  _ensureConn(slotIndex) {
    const slot = this._slots[slotIndex];
    if (slot.conn) return slot.conn;

    const conn = new RedisConnection({
      ...this.options,
      role: 'subscriber',
      writeOnly: false,
      clientReplyOff: false,
      autoConnect: false,
      lazyConnect: true,
      publisher: { enabled: false },
      roles: { enabled: false },
    });
    slot.conn = conn;
    if (slotIndex === 0) this.conn = conn;

    conn.on('ready', () => this._resubscribe(slotIndex));
    conn.on('reconnecting', (info) => {
      this._stats.reconnects++;
      this.clientEmit('pubsub:reconnecting', { slot: slotIndex, ...info });
    });
    conn.on('response', (frames) => this._handleMessages(slotIndex, frames));
    conn.on('disconnect', (info) => this.clientEmit('pubsub:disconnect', { slot: slotIndex, ...info }));
    conn.on('error', (error) => {
      this.clientEmit('pubsub:error', error, { slot: slotIndex });
      for (const kind of Object.keys(KINDS)) {
        for (const record of slot[kind].values()) {
          for (const handle of record.handles) handle._fail(error);
        }
      }
    });
    conn.connect();
    return conn;
  }

  _resubscribe(slotIndex) {
    const slot = this._slots[slotIndex];
    if (!slot.conn || !(slot.conn.isReady?.() || slot.conn.status === 'ready')) return;
    for (const kind of Object.keys(KINDS)) {
      const records = Array.from(slot[kind].values());
      if (!records.length) continue;
      for (const record of records) record.acknowledged = false;
      this._writeSubscription(slot.conn, kind, records.map((record) => record.value));
    }
  }

  _writeSubscription(conn, kind, values) {
    if (!values.length) return;
    try { conn.write(encodeCommand([KINDS[kind].subscribe, ...values])); }
    catch (error) { this.clientEmit('pubsub:error', error, { kind, operation: 'subscribe' }); }
  }

  _writeUnsubscription(conn, kind, values) {
    if (!values.length) return;
    try { conn.write(encodeCommand([KINDS[kind].unsubscribe, ...values])); }
    catch (error) { this.clientEmit('pubsub:error', error, { kind, operation: 'unsubscribe' }); }
  }

  _handlePushFrame(frame) {
    this._handleMessages(-1, [frame]);
  }

  _handleMessages(slotIndex, frames) {
    for (const frame of frames) {
      let message = frame;
      if (frame && typeof frame === 'object' && frame.type === 'push') message = frame.data;
      if (!Array.isArray(message) || message.length === 0) continue;

      const type = asString(message[0]).toLowerCase();
      if (type === 'message') {
        this._stats.messages++;
        this._dispatchMessage('channel', message[1], message[2]);
      } else if (type === 'pmessage') {
        this._stats.patternMessages++;
        this._dispatchPattern(message[1], message[2], message[3]);
      } else if (type === 'smessage') {
        this._stats.shardedMessages++;
        this._dispatchMessage('sharded', message[1], message[2]);
      } else {
        this._handleAck(type, message, slotIndex);
      }
    }
  }

  _handleAck(type, message, slotIndex) {
    let kind = null;
    let isSubscribe = false;
    for (const [candidate, spec] of Object.entries(KINDS)) {
      if (type === spec.ack) { kind = candidate; isSubscribe = true; break; }
      if (type === spec.unack) { kind = candidate; break; }
    }
    if (!kind) return;

    const wireName = message[1];
    const key = identity(wireName);
    const record = this._records[kind].get(key)
      || (slotIndex >= 0
        ? Array.from(this._slots[slotIndex][kind].values()).find((entry) => entry.display === asString(wireName))
        : undefined);

    if (record && isSubscribe) {
      record.acknowledged = true;
      record.subscribedAt = Date.now();
      for (const handle of record.handles) handle._ack(record.key);
    }

    this.clientEmit(type, asString(wireName), message[2]);
  }

  _dispatchMessage(kind, channelValue, raw) {
    const channel = asString(channelValue);
    const record = this._findRecord(kind, channelValue);
    const payload = decodePayload(raw, this.returnBuffers);

    if (record) this._dispatchRecord(record, payload, raw, [payload, channel]);
    this.clientEmit(kind === 'sharded' ? 'smessage' : 'message', channel, payload);
  }

  _dispatchPattern(patternValue, channelValue, raw) {
    const pattern = asString(patternValue);
    const channel = asString(channelValue);
    const record = this._findRecord('pattern', patternValue);
    const payload = decodePayload(raw, this.returnBuffers);

    if (record) this._dispatchRecord(record, payload, raw, [payload, channel, pattern]);
    this.clientEmit('pmessage', pattern, channel, payload);
  }

  _findRecord(kind, wireValue) {
    return this._records[kind].get(identity(wireValue))
      || Array.from(this._records[kind].values()).find((record) => record.display === asString(wireValue));
  }

  _dispatchRecord(record, payload, raw, args) {
    const jsonHandles = [];
    for (const handle of record.handles) {
      if (handle.closed || handle.paused || !handle.handler) continue;
      if (handle.json) jsonHandles.push(handle);
      else handle.dispatch(() => handle.handler(...args));
    }

    if (jsonHandles.length) {
      const channel = record.kind === 'pattern' ? args[1] : args[1];
      this._enqueueJson(String(channel), async () => {
        let parsed;
        try {
          parsed = await this._parseJsonValue(raw, channel);
          if (parsed === null) return;
          this._stats.jsonParsed++;
        } catch (error) {
          this._stats.jsonErrors++;
          this.clientEmit('pubsub:json_error', error, { kind: record.kind, name: record.display, channel });
          return;
        }

        for (const handle of jsonHandles) {
          const jsonArgs = record.kind === 'pattern'
            ? [parsed, args[1], args[2]]
            : [parsed, args[1]];
          handle.dispatch(() => handle.handler(...jsonArgs));
        }

        const event = record.kind === 'pattern' ? 'pmessage:json' : (record.kind === 'sharded' ? 'smessage:json' : 'message:json');
        this.clientEmit(event, ...(record.kind === 'pattern' ? [args[2], args[1], parsed] : [args[1], parsed]));
      });
    }
  }

  _enqueueHandler(task, state) {
    if (this._handlerActive < this.maxHandlerConcurrency) {
      void this._runHandler(task, state);
      return true;
    }

    if (this.maxBacklog === 0 || this._handlerBacklog.length >= this.maxBacklog) {
      this._stats.handlerDropped++;
      if (this.handlerOverflow === 'drop-oldest' && this._handlerBacklog.length) {
        this._handlerBacklog.shift();
      } else {
        const error = new Error('Redis Pub/Sub handler backlog limit exceeded.');
        error.code = 'REDIS_PUBSUB_HANDLER_OVERFLOW';
        this.clientEmit('pubsub:overflow', error, { subscriptionId: state.id, backlog: this._handlerBacklog.length });
        return false;
      }
    }

    this._handlerBacklog.push({ task, state });
    return true;
  }

  async _runHandler(task, state) {
    if (state.closed || state.paused) return;
    this._handlerActive++;
    this._stats.handlerRuns++;
    let timer = null;
    try {
      const execution = Promise.resolve().then(task);
      if (this.handlerTimeoutMs > 0) {
        await Promise.race([
          execution,
          new Promise((_, reject) => {
            timer = setTimeout(() => {
              const error = new Error(`Redis Pub/Sub handler timed out after ${this.handlerTimeoutMs}ms.`);
              error.code = 'REDIS_PUBSUB_HANDLER_TIMEOUT';
              reject(error);
            }, this.handlerTimeoutMs);
            timer.unref?.();
          }),
        ]);
      } else {
        await execution;
      }
    } catch (error) {
      this._stats.handlerErrors++;
      if (error?.code === 'REDIS_PUBSUB_HANDLER_TIMEOUT') this._stats.handlerTimeouts++;
      this.clientEmit('pubsub:handler_error', error, { subscriptionId: state.id, kind: state.kind });
    } finally {
      if (timer) clearTimeout(timer);
      this._handlerActive--;
      this._drainHandlerBacklog();
    }
  }

  _drainHandlerBacklog() {
    while (this._handlerActive < this.maxHandlerConcurrency && this._handlerBacklog.length) {
      const next = this._handlerBacklog.shift();
      if (next.state.closed || next.state.paused) continue;
      void this._runHandler(next.task, next.state);
    }
  }

  _getJsonPool() {
    if (!this._jsonPool) {
      this._jsonPool = new JsonParsePool({
        workers: this.jsonWorkers,
        maxInFlight: this.jsonMaxInFlight,
        overflow: this.jsonOverflow,
      });
    }
    return this._jsonPool;
  }

  async _parseJsonValue(raw, shardKey) {
    if (raw == null) return null;
    if (Buffer.isBuffer(raw)) {
      if (this.jsonDetect && !looksLikeJsonBuffer(raw)) return null;
      if (raw.length >= this.jsonThresholdBytes) return this._getJsonPool().parse(raw, shardKey);
      return JSON.parse(raw.toString('utf8'));
    }
    const value = String(raw);
    if (this.jsonDetect && !looksLikeJsonString(value)) return null;
    if (Buffer.byteLength(value) >= this.jsonThresholdBytes) return this._getJsonPool().parse(value, shardKey);
    return JSON.parse(value);
  }

  _enqueueJson(key, task) {
    if (!this._jsonChains) {
      Promise.resolve().then(task).catch(() => {});
      return;
    }
    const previous = this._jsonChains.get(key);
    const current = (previous ? previous.then(task, task) : Promise.resolve().then(task)).catch(() => {});
    this._jsonChains.set(key, current);
    current.finally(() => {
      if (this._jsonChains.get(key) === current) this._jsonChains.delete(key);
    });
  }

  _indexCompatibilityHandler(record, state, add) {
    if (!state.handler) return;
    const map = this._compatibilityMap(record.kind, state.json);
    let handlers = map.get(record.display);
    if (add) {
      if (!handlers) map.set(record.display, (handlers = new Set()));
      handlers.add(state.handler);
    } else if (handlers) {
      handlers.delete(state.handler);
      if (!handlers.size) map.delete(record.display);
    }
  }

  _compatibilityMap(kind, json) {
    if (kind === 'pattern') return json ? this.patternJsonHandlers : this.patternHandlers;
    if (kind === 'sharded') return json ? this.shardedJsonHandlers : this.shardedHandlers;
    return json ? this.channelJsonHandlers : this.channelHandlers;
  }

  _activeSet(kind) {
    if (kind === 'pattern') return this.activePatterns;
    if (kind === 'sharded') return this.activeShardedChannels;
    return this.activeChannels;
  }

  async setEndpoint(endpoint = {}, options = {}) {
    this.options = { ...this.options, ...endpoint };
    const reconnect = options.reconnect !== false;
    const closing = this._closing;
    this._closing = false;

    await Promise.allSettled(this._slots.map(async (slot) => {
      const conn = slot.conn;
      slot.conn = null;
      for (const kind of Object.keys(KINDS)) {
        for (const record of slot[kind].values()) record.acknowledged = false;
      }
      if (conn) {
        try { await conn.close?.({ drain: false, timeoutMs: options.timeoutMs || 500 }); }
        catch { try { conn.disconnect?.(); } catch {} }
      }
    }));
    this.conn = null;

    if (reconnect) {
      for (let index = 0; index < this._slots.length; index++) {
        const slot = this._slots[index];
        if (slot.channel.size || slot.pattern.size || slot.sharded.size) this._ensureConn(index);
      }
    }
    this._closing = closing;
    return this;
  }

  pressure() {
    return {
      subscriptions: this._handles.size,
      channels: this.activeChannels.size,
      patterns: this.activePatterns.size,
      shardedChannels: this.activeShardedChannels.size,
      handlerActive: this._handlerActive,
      handlerBacklog: this._handlerBacklog.length,
      handlerConcurrency: this.maxHandlerConcurrency,
      jsonChains: this._jsonChains?.size || 0,
      jsonPool: this._jsonPool?.snapshot?.() || null,
    };
  }

  snapshot() {
    return {
      ...this.pressure(),
      poolSize: this.poolSize,
      connections: this._slots.map((slot, index) => ({
        index,
        status: slot.conn?.status || 'idle',
        channels: slot.channel.size,
        patterns: slot.pattern.size,
        shardedChannels: slot.sharded.size,
        connection: slot.conn?.snapshot?.() || null,
      })),
      stats: { ...this._stats },
    };
  }

  health() {
    const pressure = this.maxBacklog > 0 ? this._handlerBacklog.length / this.maxBacklog : 0;
    const readyConnections = this._slots.filter((slot) => slot.conn?.isReady?.()).length;
    const neededConnections = this._slots.filter((slot) => slot.channel.size || slot.pattern.size || slot.sharded.size).length;
    return {
      status: this._closing ? 'closing' : (pressure >= 1 ? 'pressure' : (neededConnections && readyConnections < neededConnections ? 'degraded' : 'ok')),
      pressure,
      readyConnections,
      neededConnections,
      ...this.snapshot(),
    };
  }

  async close(options = {}) {
    if (this._closing) return;
    this._closing = true;
    for (const handle of Array.from(this._handles.values())) await this._removeHandle(handle);
    const timeoutMs = Math.max(0, Number(options.timeoutMs) || 2_000);
    await Promise.allSettled(this._slots.map(async (slot) => {
      if (!slot.conn) return;
      await slot.conn.close?.({ timeoutMs, drain: false }).catch(() => slot.conn.disconnect());
      slot.conn = null;
    }));
    this._cleanup();
  }

  disconnect() {
    this._closing = true;
    for (const slot of this._slots) {
      try { slot.conn?.disconnect?.(); } catch {}
      slot.conn = null;
    }
    this._cleanup();
  }

  _cleanup() {
    for (const state of this._handles.values()) {
      state.closed = true;
      state._ready.resolve(state.publicHandle);
    }
    this._handles.clear();
    for (const kind of Object.keys(this._records)) this._records[kind].clear();
    for (const slot of this._slots) {
      slot.channel.clear();
      slot.pattern.clear();
      slot.sharded.clear();
    }
    this.activeChannels.clear();
    this.activePatterns.clear();
    this.activeShardedChannels.clear();
    this.channelHandlers.clear();
    this.patternHandlers.clear();
    this.shardedHandlers.clear();
    this.channelJsonHandlers.clear();
    this.patternJsonHandlers.clear();
    this.shardedJsonHandlers.clear();
    this._handlerBacklog.length = 0;
    this._jsonChains?.clear();
    this._jsonPool?.destroy?.();
    this._jsonPool = null;
    this.conn = null;
  }
}

export default PubSubManager;
~~~~

## Current Source — `package.json`

SHA-256: `02b9900db08d5da432b1cb5f9e695d45e7e4781474c7040236affcb3e794d2bc`

~~~~json
{
  "name": "rawnode-redis",
  "version": "2.0.0-enterprise.1",
  "description": "Zero-dependency enterprise Redis client and distributed-systems toolkit for RawNode",
  "type": "module",
  "engines": {
    "node": ">=20.0.0"
  },
  "dependencies": {},
  "optionalDependencies": {},
  "peerDependencies": {},
  "sideEffects": false,
  "exports": {
    ".": {
      "types": "./types/index.d.ts",
      "import": "./index.js"
    },
    "./client": {
      "types": "./types/client.d.ts",
      "import": "./client.js"
    },
    "./cluster": {
      "types": "./types/cluster.d.ts",
      "import": "./skins/cluster/index.js"
    },
    "./sentinel": {
      "types": "./types/sentinel.d.ts",
      "import": "./skins/sentinel/index.js"
    },
    "./streams": {
      "types": "./types/streams.d.ts",
      "import": "./features/streams/index.js"
    },
    "./scripts": {
      "types": "./types/scripts.d.ts",
      "import": "./utils/scripts.js"
    },
    "./functions": {
      "types": "./types/functions.d.ts",
      "import": "./features/functions/FunctionManager.js"
    },
    "./observability": {
      "types": "./types/observability.d.ts",
      "import": "./observability/index.js"
    },
    "./testing": {
      "types": "./types/testing.d.ts",
      "import": "./testing/index.js"
    },
    "./config": {
      "types": "./types/config.d.ts",
      "import": "./config/options.js"
    },
    "./package.json": "./package.json",
    "./doctor": {
      "types": "./types/doctor.d.ts",
      "import": "./doctor/index.js"
    }
  },
  "scripts": {
    "check": "node tools/check-source.js",
    "test": "node --test tests/unit/*.test.js tests/contract/*.test.js",
    "test:unit": "node --test tests/unit/*.test.js",
    "test:contract": "node --test tests/contract/*.test.js",
    "doctor": "node bin/rawnode-redis.js doctor",
    "bench": "node benchmarks/run.js",
    "prepack": "npm run check && npm test && npm run check:types",
    "check:types": "tsc -p tsconfig.types.json"
  },
  "bin": {
    "rawnode-redis": "./bin/rawnode-redis.js"
  },
  "types": "./types/index.d.ts",
  "keywords": [
    "redis",
    "rawnode",
    "cluster",
    "sentinel",
    "streams",
    "zero-dependency",
    "resp3"
  ],
  "main": "./index.js",
  "module": "./index.js",
  "files": [
    "benchmarks",
    "bin",
    "commands",
    "config",
    "core",
    "dispatch",
    "docs",
    "doctor",
    "features",
    "observability",
    "pool",
    "protocol",
    "public",
    "security",
    "skins",
    "testing",
    "topology",
    "types",
    "utils",
    "index.js",
    "client.js",
    "README.md",
    "ARCHITECTURE.md",
    "SECURITY.md",
    "MIGRATION.md",
    "COMPATIBILITY.md",
    "VALIDATION.md",
    "CHANGELOG.md"
  ]
}
~~~~

## Current Source — `src/redis/index.js`

SHA-256: `d201b5afa0b04509468b8333f627481d33fc10821dd64ac5023bd1da663a38d6`

~~~~js
'use strict';

// RawNode Redis public entry point. Every topology exposes the same high-level
// surface; only routing and failover ownership differ internally.

import { IoRedisAdapter } from './skins/ioredis/adapter.js';
import { RedisCluster } from './skins/cluster/index.js';
import { RedisSentinel } from './skins/sentinel/index.js';
import { normalizeRedisOptions, parseRedisEndpoint } from './config/options.js';
import { parseRedisAddress } from './topology/Endpoint.js';
import { RedisConfigurationError } from './public/errors.js';

function normalizeDriver(value) {
  const driver = String(value || 'standalone').trim().toLowerCase();
  if (['single', 'normal', 'default', 'redis'].includes(driver)) return 'standalone';
  if (['redis-cluster', 'clustered'].includes(driver)) return 'cluster';
  if (['redis-sentinel', 'failover'].includes(driver)) return 'sentinel';
  return driver;
}

function normalizeFactoryInput(input, overrides = undefined) {
  if (typeof input === 'string' || input instanceof URL) {
    return { ...(overrides || {}), url: String(input) };
  }
  if (input == null) return { ...(overrides || {}) };
  if (typeof input !== 'object' || Array.isArray(input)) {
    throw new RedisConfigurationError('createClient(options) expects a Redis URL or configuration object.', {
      code: 'REDIS_CONFIG_INVALID',
    });
  }
  return { ...input, ...(overrides || {}) };
}

function normalizeSeed(input, defaultPort = 6379) {
  if (typeof input === 'string' && /^[a-z][a-z0-9+.-]*:\/\//i.test(input)) {
    const parsed = parseRedisEndpoint(input, { port: defaultPort });
    if (parsed.path) {
      throw new RedisConfigurationError('Redis Cluster and Sentinel endpoints cannot use Unix-domain socket URLs.', {
        code: 'REDIS_TOPOLOGY_UNIX_SOCKET_UNSUPPORTED',
      });
    }
    return { host: parsed.host, port: parsed.port };
  }
  return parseRedisAddress(input, defaultPort);
}

function normalizeSeedList(input, defaultPort) {
  if (input == null) return [];
  const values = Array.isArray(input)
    ? input
    : String(input).split(',').map((entry) => entry.trim()).filter(Boolean);
  return values.map((entry) => normalizeSeed(entry, defaultPort));
}

function clusterSeeds(options) {
  return normalizeSeedList(
    options.nodes ?? options.startupNodes ?? options.clusterNodes ?? options.cluster?.nodes,
    6379,
  );
}

function sentinelSeeds(options) {
  return normalizeSeedList(
    options.sentinels ?? options.sentinel?.sentinels,
    26379,
  );
}

/**
 * Create a topology-neutral Redis client.
 *
 * Supported inputs:
 *   createClient('redis://user:pass@127.0.0.1:6379/0')
 *   createClient({ profile: 'enterprise', host: '127.0.0.1' })
 *   createClient({ driver: 'cluster', nodes: [...] })
 *   createClient({ driver: 'sentinel', sentinels: [...], masterName: 'main' })
 */
export function createClient(input = {}, overrides = undefined) {
  const source = normalizeFactoryInput(input, overrides);
  const driver = normalizeDriver(source.driver || source.cluster?.enabled && 'cluster' || source.sentinel?.enabled && 'sentinel');

  if (driver === 'cluster') {
    const nodes = clusterSeeds(source);
    if (!nodes.length) {
      throw new RedisConfigurationError('Redis Cluster requires nodes, startupNodes, or cluster.nodes.', {
        code: 'REDIS_CLUSTER_SEEDS_REQUIRED',
      });
    }
    return new RedisCluster(nodes, { ...source, driver: 'cluster' });
  }

  if (driver === 'sentinel') {
    const sentinels = sentinelSeeds(source);
    const masterName = source.masterName ?? source.master ?? source.sentinel?.masterName;
    if (!sentinels.length) {
      throw new RedisConfigurationError('Redis Sentinel requires sentinels or sentinel.sentinels.', {
        code: 'REDIS_SENTINEL_ENDPOINTS_REQUIRED',
      });
    }
    if (!masterName) {
      throw new RedisConfigurationError('Redis Sentinel requires masterName or sentinel.masterName.', {
        code: 'REDIS_SENTINEL_MASTER_REQUIRED',
      });
    }
    return new RedisSentinel(sentinels, masterName, { ...source, driver: 'sentinel' });
  }

  if (driver !== 'standalone') {
    throw new RedisConfigurationError(`Unsupported Redis driver: ${driver}`, {
      code: 'REDIS_DRIVER_UNSUPPORTED',
      details: { driver },
    });
  }

  return new IoRedisAdapter(normalizeRedisOptions({ ...source, driver: 'standalone' }));
}

export function createCluster(nodes, options = {}) {
  return new RedisCluster(normalizeSeedList(nodes, 6379), { ...options, driver: 'cluster' });
}

export function createSentinel(sentinels, masterName, options = {}) {
  return new RedisSentinel(normalizeSeedList(sentinels, 26379), masterName, { ...options, driver: 'sentinel' });
}

export { RawNodeRedis, RawNodeRedisError, RawNodeRedis as Redis } from './client.js';
export { RedisConnection, RedisConnection as Connection, RedisConnectionError, REDIS_CONNECTION_STATUS } from './core/connection.js';
export { IoRedisAdapter } from './skins/ioredis/adapter.js';
export { RedisCluster, RedisCluster as Cluster } from './skins/cluster/index.js';
export { RedisSentinel, RedisSentinel as Sentinel } from './skins/sentinel/index.js';
export { KeyMutationChain } from './skins/fluent/chain.js';
export { TransactionChain } from './skins/fluent/transaction.js';
export { ScriptManager } from './utils/scripts.js';
export { StreamManager } from './utils/streams.js';
export { FunctionManager, RedisFunctionManager } from './features/functions/FunctionManager.js';
export { RedisPrimitives, FencedLockLease } from './features/primitives/index.js';
export { DistributedPrimitives, RedisLease } from './features/primitives/DistributedPrimitives.js';
export { EnterpriseStreams, DeadLetterManager, DelayedStreamQueue } from './features/streams/EnterpriseStreams.js';
export { RedisCodecClient, RedisNamespaceClient, codecs } from './features/codecs/index.js';
export { ClientTrackingCache } from './features/tracking/ClientTrackingCache.js';
export { PubSubManager } from './core/pubsub.js';
export { ConnectionPool, ConnectionLease } from './pool/ConnectionPool.js';
export { ClusterTopology } from './topology/ClusterTopology.js';
export { SentinelTopology } from './topology/SentinelTopology.js';
export { normalizeRedisOptions, parseRedisEndpoint, validateRedisOptions, safeRedisOptions, RedisConfiguration, RedisConfiguration as Configuration } from './config/options.js';
export * from './public/errors.js';
export * from './observability/index.js';
export { RedisDoctor, RedisDoctor as Doctor, runRedisDoctor, formatDoctorReport } from './doctor/index.js';
export { RedisRoleManager, RedisRoleManager as RoleManager  } from './pool/RedisRoleManager.js';
export { RedisNamespaceClient as RedisNamespace } from './features/codecs/index.js';

export default createClient;
~~~~

## Current Source — `src/redis/client.js`

SHA-256: `44b51ca2da8dc45c49c7dafd7ee4b7ca15a271caba0ed4809e90966f420a3746`

~~~~js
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
~~~~

## Current Source — `src/redis/core/connection.js`

SHA-256: `38a4e89c95faa0764d3b1b7b905af3cd4cb6d6bc8775ce67bcf26168ce071433`

~~~~js
'use strict';
// src/redis/core/connection.js
import net from 'node:net';
import tls from 'node:tls';
import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';

import { RespParser } from './parser.js';
import { encodeCommandParts } from '../utils/encoders.js';
import { CommandEnvelope } from '../dispatch/CommandEnvelope.js';
import { normalizeRedisOptions } from '../config/options.js';
import { RawNodeRedisError, wrapRedisError } from '../public/errors.js';

const STATUS = Object.freeze({
  WAIT: 'wait',
  RESOLVING: 'resolving',
  CONNECTING: 'connecting',
  TLS_CONNECTING: 'tls_connecting',
  BOOTSTRAPPING: 'bootstrapping',
  AUTHENTICATING: 'authenticating',
  SELECTING: 'selecting',
  CONFIGURING: 'configuring',
  READY: 'ready',
  CLOSING: 'closing',
  CLOSED: 'closed',
  RECONNECTING: 'reconnecting',
  ENDED: 'ended',
});

const DEFAULT_OPTIONS = Object.freeze({
  host: '127.0.0.1',
  port: 6379,
  path: undefined,
  family: undefined,
  localAddress: undefined,

  keepAlive: true,
  keepAliveDelay: 5_000,
  noDelay: true,

  connectTimeout: 10_000,
  socketTimeout: 0,
  idleTimeout: 0,
  closeTimeout: 2_000,

  retryStrategy: (times) => Math.min(times * 100, 3_000),
  reconnectJitter: true,
  reconnectJitterRatio: 0.15,
  maxReconnectAttempts: Infinity,
  autoReconnect: true,

  maxOfflineQueue: 1_000,
  maxOfflineQueueBytes: 64 * 1024 * 1024,
  offlineQueueStrategy: 'error',
  failFastWhenOffline: false,

  batchThreshold: 16 * 1024,
  maxWriteBatchBytes: 64 * 1024 * 1024,
  maxWriteBatchParts: 65_536,
  flushBudgetParts: 8_192,

  parserOptions: undefined,
  writeOnly: false,
  clientReplyOff: false,
  unrefTimers: false,
});

const CMD_CLIENT_REPLY_OFF = Buffer.from('*3\r\n$6\r\nCLIENT\r\n$5\r\nREPLY\r\n$3\r\nOFF\r\n');

export class RedisConnectionError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      name: 'RedisConnectionError',
      code: options.code || 'REDIS_CONNECTION_ERROR',
    });
  }
}

function now() {
  return Date.now();
}

function positiveInt(value, fallback, min = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.floor(n);
}

function normalizeOptions(options = {}) {
  const normalized = normalizeRedisOptions(options);
  const merged = { ...DEFAULT_OPTIONS, ...normalized };

  merged.port = positiveInt(merged.port, DEFAULT_OPTIONS.port, 1);
  merged.keepAliveDelay = positiveInt(merged.keepAliveDelay, DEFAULT_OPTIONS.keepAliveDelay, 0);
  merged.connectTimeout = positiveInt(merged.connectTimeout, DEFAULT_OPTIONS.connectTimeout, 0);
  merged.socketTimeout = positiveInt(merged.socketTimeout, DEFAULT_OPTIONS.socketTimeout, 0);
  merged.idleTimeout = positiveInt(merged.idleTimeout, DEFAULT_OPTIONS.idleTimeout, 0);
  merged.closeTimeout = positiveInt(merged.closeTimeout, DEFAULT_OPTIONS.closeTimeout, 0);
  merged.maxOfflineQueue = positiveInt(merged.maxOfflineQueue, DEFAULT_OPTIONS.maxOfflineQueue, 0);
  merged.maxOfflineQueueBytes = positiveInt(merged.maxOfflineQueueBytes, DEFAULT_OPTIONS.maxOfflineQueueBytes, 0);
  merged.batchThreshold = positiveInt(merged.batchThreshold, DEFAULT_OPTIONS.batchThreshold, 1);
  merged.maxWriteBatchBytes = positiveInt(merged.maxWriteBatchBytes, DEFAULT_OPTIONS.maxWriteBatchBytes, 1);
  merged.maxWriteBatchParts = positiveInt(merged.maxWriteBatchParts, DEFAULT_OPTIONS.maxWriteBatchParts, 1);
  merged.flushBudgetParts = positiveInt(merged.flushBudgetParts, DEFAULT_OPTIONS.flushBudgetParts, 1);

  const attempts = Number(merged.maxReconnectAttempts);
  merged.maxReconnectAttempts = Number.isFinite(attempts) ? Math.max(0, Math.floor(attempts)) : Infinity;
  merged.reconnectJitterRatio = Number.isFinite(Number(merged.reconnectJitterRatio))
    ? Math.max(0, Number(merged.reconnectJitterRatio))
    : DEFAULT_OPTIONS.reconnectJitterRatio;

  if (!['error', 'drop-oldest', 'drop-newest'].includes(merged.offlineQueueStrategy)) {
    merged.offlineQueueStrategy = DEFAULT_OPTIONS.offlineQueueStrategy;
  }

  merged.parserOptions = {
    ...(merged.parser || {}),
    ...(merged.parserOptions || {}),
    protocol: merged.protocol === 3 ? 'RESP3' : 'RESP2',
  };

  return merged;
}

function createMetrics() {
  return {
    createdAt: now(),
    connectedAt: 0,
    readyAt: 0,
    lastActivityAt: 0,
    connects: 0,
    reconnects: 0,
    disconnects: 0,
    ends: 0,
    errors: 0,
    timeouts: 0,
    bytesRead: 0,
    bytesWritten: 0,
    chunksRead: 0,
    chunksWritten: 0,
    batchesFlushed: 0,
    backpressureCount: 0,
    drains: 0,
    offlineQueued: 0,
    offlineDropped: 0,
    offlineRejected: 0,
    onlineQueued: 0,
    queueOverflow: 0,
    parserErrors: 0,
    responses: 0,
    writeOnlyBytesDrained: 0,
    envelopesCommitted: 0,
    envelopesWritten: 0,
    envelopesRejected: 0,
    bootstrapCommands: 0,
    bootstrapFailures: 0,
    lastError: null,
  };
}

function cloneMetrics(m, status) {
  const t = now();
  return {
    ...m,
    status,
    uptimeMs: t - m.createdAt,
    connectedForMs: m.connectedAt ? t - m.connectedAt : 0,
    readyForMs: m.readyAt ? t - m.readyAt : 0,
    idleForMs: m.lastActivityAt ? t - m.lastActivityAt : 0,
  };
}

function normalizeError(error, code = 'REDIS_CONNECTION_ERROR', status = undefined, options = {}) {
  if (error instanceof RedisConnectionError) return error;
  return new RedisConnectionError(error?.message || String(error), {
    ...options,
    code: error?.code || code,
    status,
    cause: error,
  });
}

function byteLengthOf(chunks) {
  if (Array.isArray(chunks)) {
    let bytes = 0;
    for (const chunk of chunks) bytes += chunk?.length || 0;
    return bytes;
  }
  return chunks?.length || 0;
}

function partCountOf(chunks) {
  return Array.isArray(chunks) ? chunks.length : 1;
}

function assertWritableChunks(chunks) {
  if (Buffer.isBuffer(chunks) || chunks instanceof Uint8Array) return;
  if (Array.isArray(chunks) && chunks.length > 0) {
    for (const chunk of chunks) {
      if (!Buffer.isBuffer(chunk) && !(chunk instanceof Uint8Array)) {
        throw new TypeError('RedisConnection expects Buffer, Uint8Array, or an array of those values.');
      }
    }
    return;
  }
  throw new TypeError('RedisConnection expects Buffer, Uint8Array, or an array of those values.');
}

function toBuffer(chunk) {
  if (Buffer.isBuffer(chunk)) return chunk;
  return Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
}

function normalizeChunks(chunks) {
  if (Array.isArray(chunks)) return chunks.map(toBuffer);
  return [toBuffer(chunks)];
}

function applyJitter(delay, options) {
  if (!options.reconnectJitter || delay <= 0 || !options.reconnectJitterRatio) return delay;
  const spread = delay * options.reconnectJitterRatio;
  return Math.max(0, Math.floor(delay + ((Math.random() * spread * 2) - spread)));
}

function isUnsupportedBootstrapError(error) {
  const message = String(error?.message || error || '');
  return /unknown command|unsupported|syntax error|wrong number of arguments|NOPERM/i.test(message);
}

function mapToObject(value) {
  if (value instanceof Map) {
    const out = Object.create(null);
    for (const [key, item] of value) {
      const name = Buffer.isBuffer(key) ? key.toString('utf8') : String(key);
      out[name] = Buffer.isBuffer(item) ? item.toString('utf8') : item;
    }
    return out;
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) return { ...value };
  return value;
}

export class RedisConnection extends EventEmitter {
  constructor(options = {}) {
    super();

    this.options = normalizeOptions(options);
    this.socket = null;
    this.status = STATUS.WAIT;
    this.writeOnly = this.options.writeOnly === true;
    this.parserOptions = this.options.parserOptions;
    this.parser = new RespParser(this.parserOptions);

    this.offlineQueue = [];
    this.offlineQueueBytes = 0;

    this.writeBatch = [];
    this.batchOffset = 0;
    this.batchBytes = 0;
    this.batchParts = 0;
    this.batchScheduled = false;
    this._needDrain = false;

    this._socketId = 0;
    this._manualClose = false;
    this._destroyed = false;
    this._reconnectAttempts = 0;
    this._connectTimer = null;
    this._reconnectTimer = null;
    this._bootstrap = null;
    this._capabilities = Object.create(null);
    this._metrics = createMetrics();

    this.connect = this.connect.bind(this);
    this._flushNextTick = this._flushBatch.bind(this);
  }

  isReady() {
    return this.status === STATUS.READY;
  }

  isConnecting() {
    return [
      STATUS.RESOLVING,
      STATUS.CONNECTING,
      STATUS.TLS_CONNECTING,
      STATUS.BOOTSTRAPPING,
      STATUS.AUTHENTICATING,
      STATUS.SELECTING,
      STATUS.CONFIGURING,
      STATUS.RECONNECTING,
    ].includes(this.status);
  }

  isClosed() {
    return this.status === STATUS.CLOSED || this.status === STATUS.ENDED;
  }

  isWritable() {
    return this.isReady() && !!this.socket && !this.socket.destroyed && !this._needDrain;
  }

  endpoint() {
    return Object.freeze({
      host: this.options.host,
      port: this.options.port,
      path: this.options.path,
      tls: !!this.options.tls,
    });
  }

  capabilities() {
    return Object.freeze({
      protocol: this.options.protocol,
      tls: !!this.options.tls,
      authenticated: !!this.options.password,
      database: this.options.database,
      writeOnly: this.writeOnly,
      ...this._capabilities,
    });
  }

  connect() {
    if (this.status === STATUS.READY || this.isConnecting()) return this;
    if (this.status === STATUS.CLOSING) return this;

    this._manualClose = false;
    this._destroyed = false;
    this._clearReconnectTimer();
    this._openSocket();
    return this;
  }

  connectAsync({ timeoutMs } = {}) {
    if (this.isReady()) return Promise.resolve(this);
    this.connect();

    const limit = positiveInt(timeoutMs, this.options.connectTimeout || 0, 0);
    return new Promise((resolve, reject) => {
      let timer = null;
      let settled = false;

      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.off('ready', onReady);
        this.off('error', onError);
        this.off('disconnect', onDisconnect);
      };
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        cleanup();
        fn(value);
      };
      const onReady = () => finish(resolve, this);
      const onError = (error) => {
        if (this.status === STATUS.RECONNECTING) return;
        finish(reject, error);
      };
      const onDisconnect = ({ error } = {}) => {
        if (this.status === STATUS.RECONNECTING) return;
        finish(reject, error || new RedisConnectionError('Redis disconnected before becoming ready.', {
          code: 'REDIS_CONNECT_DISCONNECT',
          status: this.status,
        }));
      };

      this.once('ready', onReady);
      this.once('error', onError);
      this.once('disconnect', onDisconnect);

      if (limit > 0) {
        timer = setTimeout(() => finish(reject, new RedisConnectionError(`Redis connect timeout after ${limit}ms.`, {
          code: 'REDIS_CONNECT_TIMEOUT',
          status: this.status,
        })), limit);
        this._maybeUnref(timer);
      }
    });
  }

  /**
   * Tracked submission API used by RawNodeRedis. The envelope owns the command
   * tickets and is only committed immediately before its first socket write.
   */
  submit(envelope) {
    if (!(envelope instanceof CommandEnvelope)) {
      throw new TypeError('RedisConnection.submit(envelope) expects a CommandEnvelope.');
    }

    try {
      assertWritableChunks(envelope.chunks);
    } catch (error) {
      const wrapped = normalizeError(error, 'REDIS_INVALID_WRITE', this.status, { delivery: 'not_admitted' });
      envelope.reject(wrapped, 'not_admitted');
      this._emitError(wrapped);
      return { accepted: false, status: 'rejected', error: wrapped, envelopeId: envelope.id };
    }

    if (this._destroyed || this.status === STATUS.CLOSING || this.status === STATUS.CLOSED) {
      const error = new RedisConnectionError('Redis connection is closed.', {
        code: 'REDIS_CONNECTION_CLOSED',
        status: this.status,
        delivery: 'not_admitted',
      });
      envelope.reject(error, 'not_admitted');
      return { accepted: false, status: 'rejected', error, envelopeId: envelope.id };
    }

    if (!this.isReady()) return this._admitOffline(envelope);
    return this._admitOnline(envelope);
  }

  /**
   * Compatibility write API. It intentionally keeps the historical boolean:
   * false means offline-queued, rejected, or currently backpressured.
   */
  write(chunks) {
    const envelope = new CommandEnvelope(chunks, [], { commandCount: 0, atomic: true });
    const receipt = this.submit(envelope);
    return receipt.accepted === true && receipt.status !== 'queued-offline' && this._needDrain === false;
  }

  whenWritable({ timeoutMs = 0, signal } = {}) {
    if (this.isWritable()) return Promise.resolve(this);
    return new Promise((resolve, reject) => {
      let timer = null;
      let abortHandler = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.off('ready', onWritable);
        this.off('drain', onWritable);
        this.off('close', onClose);
        if (signal && abortHandler) signal.removeEventListener('abort', abortHandler);
      };
      const onWritable = () => {
        if (!this.isWritable()) return;
        cleanup();
        resolve(this);
      };
      const onClose = () => {
        cleanup();
        reject(new RedisConnectionError('Redis connection closed while waiting for writability.', {
          code: 'REDIS_CONNECTION_CLOSED',
        }));
      };
      this.on('ready', onWritable);
      this.on('drain', onWritable);
      this.on('close', onClose);
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          cleanup();
          reject(new RedisConnectionError(`Timed out waiting for Redis socket writability after ${timeoutMs}ms.`, {
            code: 'REDIS_WRITABLE_TIMEOUT',
          }));
        }, timeoutMs);
        this._maybeUnref(timer);
      }
      if (signal) {
        abortHandler = () => {
          cleanup();
          reject(new RedisConnectionError('Waiting for Redis socket writability was aborted.', {
            code: 'REDIS_COMMAND_ABORTED',
          }));
        };
        if (signal.aborted) abortHandler();
        else signal.addEventListener('abort', abortHandler, { once: true });
      }
    });
  }

  drain({ timeoutMs = this.options.closeTimeout, signal } = {}) {
    if (this.batchParts === 0 && !this._needDrain) return Promise.resolve(this);
    return new Promise((resolve, reject) => {
      let timer = null;
      let abortHandler = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.off('batch:empty', onEmpty);
        this.off('disconnect', onDisconnect);
        if (signal && abortHandler) signal.removeEventListener('abort', abortHandler);
      };
      const onEmpty = () => {
        cleanup();
        resolve(this);
      };
      const onDisconnect = ({ error } = {}) => {
        cleanup();
        reject(error || new RedisConnectionError('Redis disconnected while draining.', {
          code: 'REDIS_DRAIN_DISCONNECT',
        }));
      };
      this.on('batch:empty', onEmpty);
      this.on('disconnect', onDisconnect);
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          cleanup();
          reject(new RedisConnectionError(`Redis drain timeout after ${timeoutMs}ms.`, {
            code: 'REDIS_DRAIN_TIMEOUT',
          }));
        }, timeoutMs);
        this._maybeUnref(timer);
      }
      if (signal) {
        abortHandler = () => {
          cleanup();
          reject(new RedisConnectionError('Redis drain aborted.', { code: 'REDIS_COMMAND_ABORTED' }));
        };
        if (signal.aborted) abortHandler();
        else signal.addEventListener('abort', abortHandler, { once: true });
      }
      this._flushBatch();
    });
  }

  async close({ timeoutMs = this.options.closeTimeout, drain = true } = {}) {
    if (this.status === STATUS.CLOSED) return;
    this._manualClose = true;
    this._clearReconnectTimer();
    this._clearConnectTimer();

    if (drain && this.isReady()) {
      try { await this.drain({ timeoutMs }); } catch {}
    }

    const socket = this.socket;
    if (!socket || socket.destroyed) {
      this._rejectOffline(new RedisConnectionError('Redis connection closed before queued commands were written.', {
        code: 'REDIS_CONNECTION_CLOSED',
        delivery: 'not_written',
      }));
      this._setStatus(STATUS.CLOSED);
      return;
    }

    this._setStatus(STATUS.CLOSING);
    await new Promise((resolve) => {
      let done = false;
      let timer = null;
      const finish = () => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        socket.off('close', finish);
        socket.off('error', finish);
        resolve();
      };
      socket.once('close', finish);
      socket.once('error', finish);
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          try { socket.destroy(); } catch {}
          finish();
        }, timeoutMs);
        this._maybeUnref(timer);
      }
      try { socket.end(); } catch { finish(); }
    });

    this.socket = null;
    this._rejectOffline(new RedisConnectionError('Redis connection closed before queued commands were written.', {
      code: 'REDIS_CONNECTION_CLOSED',
      delivery: 'not_written',
    }));
    this._clearOnlineBatch(new RedisConnectionError('Redis connection closed during a write batch.', {
      code: 'REDIS_CONNECTION_CLOSED',
      delivery: 'possibly_written',
    }));
    this._resetParser();
    this._setStatus(STATUS.CLOSED);
    this.emit('close');
  }

  disconnect() {
    this._manualClose = true;
    this._destroyed = true;
    this._clearReconnectTimer();
    this._clearConnectTimer();
    const socket = this.socket;
    this.socket = null;
    if (socket && !socket.destroyed) {
      try { socket.destroy(); } catch {}
    }
    const error = new RedisConnectionError('Redis connection was disconnected.', {
      code: 'REDIS_CONNECTION_CLOSED',
      delivery: 'possibly_written',
    });
    this._rejectOffline(error, 'not_written');
    this._clearOnlineBatch(error);
    this._resetParser();
    this._setStatus(STATUS.CLOSED);
    this.emit('close');
  }

  destroy() {
    this.disconnect();
  }

  setEndpoint(endpoint = {}, { reconnect = false, reason = 'endpoint-change' } = {}) {
    const next = normalizeRedisOptions({ ...this.options, ...endpoint, autoConnect: false, lazyConnect: true });
    this.options.host = next.host;
    this.options.port = next.port;
    this.options.path = next.path;
    this.options.tls = next.tls;
    this.options.username = next.username;
    this.options.password = next.password;
    this.options.database = next.database;
    this.options.db = next.database;
    this.options.name = next.name;
    this.emit('endpoint', this.endpoint());

    if (reconnect) this.reconnect({ reason });
    return this;
  }

  reconnect({ reason = 'manual-reconnect' } = {}) {
    if (this._destroyed || this.status === STATUS.CLOSING) return this;
    this._manualClose = false;
    this._clearConnectTimer();
    this._clearReconnectTimer();

    const previousStatus = this.status;
    const socket = this.socket;
    this.socket = null;
    const error = new RedisConnectionError(`Redis connection restarted (${reason}).`, {
      code: 'REDIS_CONNECTION_RESTARTED',
      status: previousStatus,
      delivery: 'possibly_written',
      ambiguous: true,
      details: { reason },
    });

    this._clearOnlineBatch(error);
    this._resetParser();
    this.emit('disconnect', {
      hadError: false,
      intentional: true,
      reason,
      status: previousStatus,
      error,
    });

    if (socket && !socket.destroyed) {
      try { socket.destroy(); } catch {}
    }

    this._setStatus(STATUS.WAIT);
    this.connect();
    return this;
  }

  metrics() {
    return cloneMetrics(this._metrics, this.status);
  }

  resetMetrics() {
    this._metrics = createMetrics();
    return this;
  }

  snapshot() {
    return {
      status: this.status,
      endpoint: this.endpoint(),
      writeOnly: this.writeOnly,
      hasSocket: !!this.socket,
      socketDestroyed: !!this.socket?.destroyed,
      needDrain: this._needDrain,
      reconnectAttempts: this._reconnectAttempts,
      offlineQueueLength: this.offlineQueue.length,
      offlineQueueBytes: this.offlineQueueBytes,
      writeBatchEnvelopes: Math.max(0, this.writeBatch.length - this.batchOffset),
      writeBatchParts: this.batchParts,
      writeBatchBytes: this.batchBytes,
      batchScheduled: this.batchScheduled,
      bootstrap: this._bootstrap ? {
        index: this._bootstrap.index,
        commandCount: this._bootstrap.commands.length,
        current: this._bootstrap.current?.name,
      } : null,
      parser: this.parser?.snapshot?.() || { enabled: !!this.parser },
      capabilities: this.capabilities(),
      metrics: this.metrics(),
    };
  }

  health() {
    let status = 'ok';
    if (this.isClosed()) status = 'closed';
    else if (this.isConnecting()) status = 'connecting';
    else if (this._needDrain) status = 'backpressure';
    else if (this.offlineQueue.length > 0) status = 'queued';
    else if (!this.isReady()) status = 'not_ready';

    const offlineRatio = this.options.maxOfflineQueueBytes > 0
      ? this.offlineQueueBytes / this.options.maxOfflineQueueBytes
      : 0;

    return {
      status,
      connectionStatus: this.status,
      ready: this.isReady(),
      backpressure: this._needDrain,
      offlineQueueLength: this.offlineQueue.length,
      offlineQueueBytes: this.offlineQueueBytes,
      offlineQueuePressureRatio: offlineRatio,
      writeBatchBytes: this.batchBytes,
      writeBatchParts: this.batchParts,
      reconnectAttempts: this._reconnectAttempts,
      endpoint: this.endpoint(),
      lastError: this._metrics.lastError,
    };
  }

  setStatus(status) {
    this._setStatus(status);
  }

  _openSocket() {
    this._socketId++;
    const socketId = this._socketId;
    this._resetParser();
    this._bootstrap = null;
    this._setStatus(this.options.tls ? STATUS.TLS_CONNECTING : STATUS.CONNECTING);

    const base = this.options.path
      ? { path: this.options.path }
      : {
          host: this.options.host,
          port: this.options.port,
          family: this.options.family,
          localAddress: this.options.localAddress,
        };

    let socket;
    if (this.options.tls) {
      const { enabled, ...tlsOptions } = this.options.tls;
      void enabled;
      socket = tls.connect({ ...base, ...tlsOptions });
    } else {
      socket = net.createConnection(base);
    }
    this.socket = socket;

    if (this.options.keepAlive) socket.setKeepAlive(true, this.options.keepAliveDelay);
    if (this.options.noDelay) socket.setNoDelay(true);
    const timeout = this.options.socketTimeout || this.options.idleTimeout;
    if (timeout > 0) socket.setTimeout(timeout);
    this._armConnectTimer(socket, socketId);

    const connectedEvent = this.options.tls ? 'secureConnect' : 'connect';
    socket.once(connectedEvent, () => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._handleSocketConnected(socket, socketId);
    });

    socket.on('data', (chunk) => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._handleData(chunk);
    });
    socket.on('drain', () => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._handleDrain();
    });
    socket.on('timeout', () => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._metrics.timeouts++;
      const error = new RedisConnectionError('Redis socket timeout.', {
        code: 'REDIS_SOCKET_TIMEOUT',
        status: this.status,
        fatal: true,
      });
      this._emitError(error);
      try { socket.destroy(error); } catch {}
    });
    socket.on('error', (error) => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._emitError(normalizeError(error, error?.code || 'REDIS_SOCKET_ERROR', this.status, { fatal: true }));
    });
    socket.on('end', () => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._metrics.ends++;
      this.emit('end');
    });
    socket.on('close', (hadError) => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._handleClose(hadError);
    });
  }

  _handleSocketConnected(socket, socketId) {
    if (!this._isCurrentSocket(socket, socketId)) return;
    this._clearConnectTimer();
    this._metrics.connects++;
    this._metrics.connectedAt = now();
    this._metrics.lastActivityAt = this._metrics.connectedAt;
    this._reconnectAttempts = 0;
    this.emit('connect', this.endpoint());
    this._startBootstrap();
  }

  _buildBootstrapCommands() {
    const commands = [];
    const bootstrap = this.options.bootstrap || {};

    if (this.options.protocol === 3 && bootstrap.hello !== false) {
      const args = ['HELLO', '3'];
      if (this.options.password) {
        args.push('AUTH', this.options.username || 'default', this.options.password);
      }
      if (this.options.name) args.push('SETNAME', this.options.name);
      commands.push({ name: 'HELLO', args, status: STATUS.BOOTSTRAPPING, capture: 'hello' });
    } else {
      if (this.options.password) {
        const args = this.options.username
          ? ['AUTH', this.options.username, this.options.password]
          : ['AUTH', this.options.password];
        commands.push({ name: 'AUTH', args, status: STATUS.AUTHENTICATING });
      }
      if (this.options.name) {
        commands.push({ name: 'CLIENT SETNAME', args: ['CLIENT', 'SETNAME', this.options.name], status: STATUS.CONFIGURING });
      }
    }

    if (this.options.database > 0) {
      commands.push({ name: 'SELECT', args: ['SELECT', String(this.options.database)], status: STATUS.SELECTING });
    }

    if (bootstrap.setInfo !== false) {
      const name = this.options.clientInfo?.libraryName;
      const version = this.options.clientInfo?.libraryVersion;
      if (name) commands.push({ name: 'CLIENT SETINFO LIB-NAME', args: ['CLIENT', 'SETINFO', 'LIB-NAME', name], status: STATUS.CONFIGURING, optional: true });
      if (version) commands.push({ name: 'CLIENT SETINFO LIB-VER', args: ['CLIENT', 'SETINFO', 'LIB-VER', version], status: STATUS.CONFIGURING, optional: true });
    }

    if (this.options.readOnly === true) {
      commands.push({ name: 'READONLY', args: ['READONLY'], status: STATUS.CONFIGURING });
    }

    if (this.options.tracking?.enabled === true) {
      const args = ['CLIENT', 'TRACKING', 'ON'];
      const mode = String(this.options.tracking.mode || '').toUpperCase();
      if (mode === 'OPTIN' || mode === 'OPTOUT') args.push(mode);
      if (this.options.tracking.noloop !== false) args.push('NOLOOP');
      for (const prefix of this.options.tracking.prefixes || []) args.push('PREFIX', prefix);
      commands.push({ name: 'CLIENT TRACKING', args, status: STATUS.CONFIGURING, optional: this.options.tracking.required !== true });
    }

    for (const item of bootstrap.commands || []) {
      const args = Array.isArray(item) ? item : item?.args;
      if (!Array.isArray(args) || !args.length) continue;
      commands.push({
        name: String(item?.name || args[0]),
        args,
        status: STATUS.CONFIGURING,
        optional: item?.optional === true,
      });
    }

    return commands;
  }

  _startBootstrap() {
    const commands = this._buildBootstrapCommands();
    this._bootstrap = { commands, index: 0, current: null };
    if (!commands.length) {
      this._finishBootstrap();
      return;
    }
    this._sendNextBootstrapCommand();
  }

  _sendNextBootstrapCommand() {
    const state = this._bootstrap;
    if (!state || state.index >= state.commands.length) {
      this._finishBootstrap();
      return;
    }

    const command = state.commands[state.index];
    state.current = command;
    this._setStatus(command.status || STATUS.BOOTSTRAPPING);

    try {
      const parts = encodeCommandParts(command.args);
      this._rawWrite(parts);
      this._metrics.bootstrapCommands++;
      this.emit('bootstrap:command', { name: command.name, index: state.index });
    } catch (error) {
      this._failBootstrap(error, command);
    }
  }

  _consumeBootstrapReply(reply) {
    const state = this._bootstrap;
    const command = state?.current;
    if (!state || !command) return false;

    if (reply instanceof Error) {
      if (command.optional && this.options.bootstrap?.ignoreUnsupported !== false && isUnsupportedBootstrapError(reply)) {
        this.emit('bootstrap:warning', { name: command.name, error: reply });
        state.index++;
        state.current = null;
        this._sendNextBootstrapCommand();
        return true;
      }
      this._failBootstrap(reply, command);
      return true;
    }

    if (command.capture === 'hello') {
      const hello = mapToObject(reply);
      if (hello && typeof hello === 'object') {
        this._capabilities.server = hello.server;
        this._capabilities.serverVersion = hello.version;
        this._capabilities.serverProtocol = Number(hello.proto || this.options.protocol);
        this._capabilities.serverId = hello.id;
        this._capabilities.mode = hello.mode;
        this._capabilities.role = hello.role;
      }
    }

    this.emit('bootstrap:reply', { name: command.name, reply });
    state.index++;
    state.current = null;
    this._sendNextBootstrapCommand();
    return true;
  }

  _finishBootstrap() {
    if (this.options.clientReplyOff === true) {
      try { this._rawWrite(CMD_CLIENT_REPLY_OFF); }
      catch (error) {
        this._failBootstrap(error, { name: 'CLIENT REPLY OFF' });
        return;
      }
    }

    if (this.writeOnly) this.parser = null;
    this._bootstrap = null;
    this._setStatus(STATUS.READY);
    this._metrics.readyAt = now();
    this.emit('ready');
    this._flushOfflineQueue();
  }

  _failBootstrap(error, command) {
    this._metrics.bootstrapFailures++;
    const wrapped = new RedisConnectionError(`Redis bootstrap failed during ${command?.name || 'configuration'}: ${error?.message || error}`, {
      code: 'REDIS_BOOTSTRAP_FAILED',
      status: this.status,
      fatal: true,
      cause: error,
      details: { command: command?.name },
    });
    this._emitError(wrapped);
    try { this.socket?.destroy(wrapped); } catch {}
  }

  _handleData(chunk) {
    this._metrics.bytesRead += chunk.length;
    this._metrics.chunksRead++;
    this._metrics.lastActivityAt = now();

    if (!this.parser) {
      this._metrics.writeOnlyBytesDrained += chunk.length;
      return;
    }

    try {
      const messages = this.parser.process(chunk);
      if (!messages.length) return;

      const application = [];
      for (const message of messages) {
        if (this._bootstrap) {
          this._consumeBootstrapReply(message);
        } else {
          application.push(message);
        }
      }

      if (application.length) {
        this._metrics.responses += application.length;
        this.emit('response', application);
      }
    } catch (error) {
      this._metrics.parserErrors++;
      if (error?.fatal) {
        try { this.parser?.reset?.({ keepMetrics: true }); } catch {}
      }
      const wrapped = normalizeError(error, error?.code || 'REDIS_PARSER_ERROR', this.status, { fatal: true });
      this._emitError(wrapped);
      try { this.socket?.destroy(wrapped); } catch {}
    }
  }

  _rawWrite(chunks) {
    const socket = this.socket;
    if (!socket || socket.destroyed) {
      throw new RedisConnectionError('Redis socket is not available.', {
        code: 'REDIS_SOCKET_NOT_AVAILABLE',
        status: this.status,
      });
    }
    const parts = normalizeChunks(chunks);
    socket.cork();
    try {
      for (const part of parts) {
        socket.write(part);
        this._metrics.bytesWritten += part.length;
        this._metrics.chunksWritten++;
      }
    } finally {
      socket.uncork();
    }
    this._metrics.lastActivityAt = now();
  }

  _admitOffline(envelope) {
    if (this.options.failFastWhenOffline) {
      const error = new RedisConnectionError('Redis connection is not ready.', {
        code: 'REDIS_NOT_READY',
        status: this.status,
        delivery: 'not_admitted',
      });
      envelope.reject(error, 'not_admitted');
      this._metrics.offlineRejected++;
      return { accepted: false, status: 'rejected', error, envelopeId: envelope.id };
    }

    const bytes = envelope.bytes;
    const overCount = this.offlineQueue.length >= this.options.maxOfflineQueue;
    const overBytes = this.offlineQueueBytes + bytes > this.options.maxOfflineQueueBytes;
    if (overCount || overBytes) return this._handleOfflineOverflow(envelope, overCount, overBytes);

    envelope.markOffline();
    this.offlineQueue.push(envelope);
    this.offlineQueueBytes += bytes;
    this._metrics.offlineQueued++;
    this.emit('envelope:offline', envelope);
    return { accepted: true, status: 'queued-offline', queued: true, envelopeId: envelope.id };
  }

  _handleOfflineOverflow(envelope, overflowCount, overflowBytes) {
    this._metrics.queueOverflow++;
    const strategy = this.options.offlineQueueStrategy;
    const info = {
      strategy,
      overflowCount,
      overflowBytes,
      queued: this.offlineQueue.length,
      queuedBytes: this.offlineQueueBytes,
      incomingBytes: envelope.bytes,
      envelopeId: envelope.id,
    };
    this.emit('queue:overflow', info);

    if (strategy === 'drop-oldest') {
      while (this.offlineQueue.length && (
        this.offlineQueue.length >= this.options.maxOfflineQueue ||
        this.offlineQueueBytes + envelope.bytes > this.options.maxOfflineQueueBytes
      )) {
        const dropped = this.offlineQueue.shift();
        this.offlineQueueBytes -= dropped.bytes;
        this._metrics.offlineDropped++;
        const error = new RedisConnectionError('Redis offline queue dropped the oldest command.', {
          code: 'REDIS_OFFLINE_QUEUE_DROPPED',
          status: this.status,
          delivery: 'not_written',
        });
        dropped.drop(error, 'not_written');
        this.emit('envelope:dropped', dropped);
      }

      if (
        this.offlineQueue.length < this.options.maxOfflineQueue &&
        this.offlineQueueBytes + envelope.bytes <= this.options.maxOfflineQueueBytes
      ) {
        envelope.markOffline();
        this.offlineQueue.push(envelope);
        this.offlineQueueBytes += envelope.bytes;
        this._metrics.offlineQueued++;
        return { accepted: true, status: 'queued-offline', queued: true, droppedOldest: true, envelopeId: envelope.id };
      }
    }

    const code = strategy === 'drop-newest' ? 'REDIS_OFFLINE_QUEUE_DROPPED' : 'REDIS_OFFLINE_QUEUE_OVERFLOW';
    const error = new RedisConnectionError(
      strategy === 'drop-newest'
        ? 'Redis offline queue dropped the newest command.'
        : 'Redis offline queue limit exceeded.',
      {
        code,
        status: this.status,
        delivery: 'not_admitted',
        fatal: false,
        details: info,
      },
    );
    envelope.drop(error, 'not_admitted');
    this._metrics.offlineDropped++;
    this._metrics.offlineRejected++;
    this._metrics.envelopesRejected++;
    this.emit('envelope:dropped', envelope);
    if (strategy === 'error') this._emitError(error);
    return { accepted: false, status: 'dropped', error, envelopeId: envelope.id };
  }

  _flushOfflineQueue() {
    if (!this.isReady() || !this.offlineQueue.length) return;
    const queued = this.offlineQueue;
    this.offlineQueue = [];
    this.offlineQueueBytes = 0;
    for (const envelope of queued) {
      if (envelope.abandoned) {
        envelope.commit();
        continue;
      }
      this._admitOnline(envelope);
    }
    this._flushBatch();
  }

  _admitOnline(envelope) {
    if (envelope.abandoned) {
      envelope.commit();
      return { accepted: false, status: 'expired', envelopeId: envelope.id };
    }

    if (
      this.batchParts > 0 &&
      (
        this.batchBytes + envelope.bytes > this.options.maxWriteBatchBytes ||
        this.batchParts + envelope.parts > this.options.maxWriteBatchParts
      )
    ) {
      this._flushBatch();
    }

    const chunks = normalizeChunks(envelope.chunks);
    this.writeBatch.push({ envelope, chunks, partIndex: 0, committed: false });
    this.batchBytes += envelope.bytes;
    this.batchParts += chunks.length;
    this._metrics.onlineQueued++;
    this.emit('envelope:admitted', envelope);

    if (this.batchBytes >= this.options.batchThreshold || this.batchParts >= this.options.maxWriteBatchParts) {
      this._flushBatch();
    } else if (!this.batchScheduled) {
      this.batchScheduled = true;
      process.nextTick(this._flushNextTick);
    }

    return {
      accepted: true,
      status: 'accepted',
      queued: false,
      backpressured: this._needDrain,
      envelopeId: envelope.id,
    };
  }

  _flushBatch() {
    this.batchScheduled = false;
    if (!this.isReady()) return;
    const socket = this.socket;
    if (!socket || socket.destroyed || this._needDrain) return;
    if (this.batchOffset >= this.writeBatch.length) {
      this._resetOnlineBatchStorage();
      return;
    }

    let writtenBytes = 0;
    let writtenParts = 0;
    const budget = this.options.flushBudgetParts;
    let fatalError = null;

    socket.cork();
    try {
      while (this.batchOffset < this.writeBatch.length && writtenParts < budget && !this._needDrain) {
        const entry = this.writeBatch[this.batchOffset];
        const envelope = entry.envelope;

        if (!entry.committed) {
          if (!envelope.commit()) {
            this._removeRemainingEntry(entry);
            this.batchOffset++;
            continue;
          }
          entry.committed = true;
          this._metrics.envelopesCommitted++;
          this.emit('envelope:committed', envelope);
        }

        while (entry.partIndex < entry.chunks.length && writtenParts < budget) {
          const chunk = entry.chunks[entry.partIndex];
          if (entry.partIndex === 0) envelope.markWriteStarted();
          let ok;
          try {
            ok = socket.write(chunk);
          } catch (error) {
            fatalError = normalizeError(error, 'REDIS_COMMAND_WRITE_FAILED', this.status, {
              fatal: true,
              delivery: 'possibly_written',
            });
            break;
          }

          entry.partIndex++;
          writtenParts++;
          writtenBytes += chunk.length;
          this.batchParts--;
          this.batchBytes -= chunk.length;

          if (!ok) {
            this._enterBackpressure();
            break;
          }
        }

        if (fatalError) break;

        if (entry.partIndex >= entry.chunks.length) {
          envelope.markWritten();
          envelope.release();
          entry.chunks = null;
          this._metrics.envelopesWritten++;
          this.emit('envelope:written', envelope);
          this.batchOffset++;
        }
      }
    } finally {
      socket.uncork();
    }

    if (writtenParts > 0) {
      this._metrics.bytesWritten += writtenBytes;
      this._metrics.chunksWritten += writtenParts;
      this._metrics.batchesFlushed++;
      this._metrics.lastActivityAt = now();
      this.emit('batch:flushed', {
        bytes: writtenBytes,
        chunks: writtenParts,
        remainingBytes: this.batchBytes,
        remainingParts: this.batchParts,
      });
    }

    if (fatalError) {
      this._emitError(fatalError);
      try { socket.destroy(fatalError); } catch {}
      return;
    }

    if (this.batchOffset >= this.writeBatch.length) {
      this._resetOnlineBatchStorage();
      this.emit('batch:empty');
      return;
    }

    if (this.batchOffset > 64) {
      this.writeBatch = this.writeBatch.slice(this.batchOffset);
      this.batchOffset = 0;
    }

    if (!this._needDrain && !this.batchScheduled) {
      this.batchScheduled = true;
      process.nextTick(this._flushNextTick);
    }
  }

  _removeRemainingEntry(entry) {
    const remaining = entry.chunks ? entry.chunks.slice(entry.partIndex) : [];
    for (const chunk of remaining) {
      this.batchBytes -= chunk.length;
      this.batchParts--;
    }
    entry.chunks = null;
  }

  _handleDrain() {
    this._needDrain = false;
    this._metrics.drains++;
    this.emit('drain', { batchBytes: this.batchBytes, batchParts: this.batchParts });
    if (this.batchParts > 0) this._flushBatch();
    else this.emit('batch:empty');
  }

  _enterBackpressure() {
    if (this._needDrain) return;
    this._needDrain = true;
    this._metrics.backpressureCount++;
    this.emit('backpressure', { batchBytes: this.batchBytes, batchParts: this.batchParts });
  }

  _handleClose(hadError) {
    this._clearConnectTimer();
    const previousStatus = this.status;
    const wasManual = this._manualClose || previousStatus === STATUS.CLOSING || previousStatus === STATUS.CLOSED;
    this.socket = null;
    this._metrics.disconnects++;

    const error = new RedisConnectionError(
      hadError ? 'Redis socket closed with an error.' : 'Redis socket closed.',
      {
        code: hadError ? 'REDIS_SOCKET_CLOSED_WITH_ERROR' : 'REDIS_SOCKET_CLOSED',
        status: previousStatus,
        delivery: 'possibly_written',
        ambiguous: true,
      },
    );

    this._clearOnlineBatch(error);
    this._resetParser();
    this.emit('disconnect', { hadError, status: previousStatus, error });

    if (wasManual || this._destroyed || !this.options.autoReconnect) {
      this._rejectOffline(error, 'not_written');
      this._setStatus(STATUS.CLOSED);
      this.emit('close');
      return;
    }

    this._scheduleReconnect(error);
  }

  _scheduleReconnect(error) {
    const attempt = this._reconnectAttempts + 1;
    if (attempt > this.options.maxReconnectAttempts) {
      this._setStatus(STATUS.CLOSED);
      this._rejectOffline(error, 'not_written');
      this._emitError(new RedisConnectionError('Redis reconnect attempts were exhausted.', {
        code: 'REDIS_RECONNECT_EXHAUSTED',
        status: this.status,
        cause: error,
        fatal: true,
      }));
      return;
    }

    let delay = this.options.retryStrategy ? this.options.retryStrategy(attempt, error, this) : null;
    if (delay == null) {
      this._setStatus(STATUS.CLOSED);
      this._rejectOffline(error, 'not_written');
      return;
    }

    delay = applyJitter(positiveInt(delay, 0, 0), this.options);
    this._reconnectAttempts = attempt;
    this._metrics.reconnects++;
    this._setStatus(STATUS.RECONNECTING);
    const info = { delay, attempt, error };
    this.emit('reconnecting', info);
    this._clearReconnectTimer();
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      if (this._manualClose || this._destroyed) return;
      this._openSocket();
    }, delay);
    this._maybeUnref(this._reconnectTimer);
  }

  _rejectOffline(error, delivery = 'not_written') {
    const queued = this.offlineQueue;
    this.offlineQueue = [];
    this.offlineQueueBytes = 0;
    for (const envelope of queued) {
      envelope.reject(error, delivery);
      this._metrics.envelopesRejected++;
    }
  }

  _clearOnlineBatch(error = null) {
    const fallback = error || new RedisConnectionError('Redis write batch was discarded.', {
      code: 'REDIS_WRITE_BATCH_DISCARDED',
      delivery: 'possibly_written',
      ambiguous: true,
    });

    for (let i = this.batchOffset; i < this.writeBatch.length; i++) {
      const entry = this.writeBatch[i];
      if (!entry?.envelope) continue;
      if (entry.committed || entry.partIndex > 0) {
        entry.envelope.markPossiblyWritten();
      } else {
        entry.envelope.reject(fallback, 'not_written');
        this._metrics.envelopesRejected++;
      }
    }
    this._resetOnlineBatchStorage();
  }

  _resetOnlineBatchStorage() {
    this.writeBatch.length = 0;
    this.batchOffset = 0;
    this.batchBytes = 0;
    this.batchParts = 0;
    this.batchScheduled = false;
    this._needDrain = false;
  }

  _resetParser() {
    this.parser = new RespParser(this.parserOptions);
  }

  _armConnectTimer(socket, socketId) {
    this._clearConnectTimer();
    const timeout = this.options.connectTimeout;
    if (!timeout) return;
    this._connectTimer = setTimeout(() => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._metrics.timeouts++;
      const error = new RedisConnectionError(`Redis connect timeout after ${timeout}ms.`, {
        code: 'REDIS_CONNECT_TIMEOUT',
        status: this.status,
        fatal: true,
      });
      this._emitError(error);
      try { socket.destroy(error); } catch {}
    }, timeout);
    this._maybeUnref(this._connectTimer);
  }

  _clearConnectTimer() {
    if (this._connectTimer) clearTimeout(this._connectTimer);
    this._connectTimer = null;
  }

  _clearReconnectTimer() {
    if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
    this._reconnectTimer = null;
  }

  _maybeUnref(timer) {
    if (this.options.unrefTimers && timer && typeof timer.unref === 'function') timer.unref();
  }

  _isCurrentSocket(socket, socketId) {
    return this.socket === socket && this._socketId === socketId;
  }

  _setStatus(next) {
    if (this.status === next) return;
    const previous = this.status;
    this.status = next;
    this.emit('state', { previous, current: next });
  }

  _emitError(error) {
    const wrapped = wrapRedisError(error, { status: this.status });
    this._metrics.errors++;
    this._metrics.lastError = {
      name: wrapped.name,
      code: wrapped.code,
      message: wrapped.message,
      status: wrapped.status || this.status,
      at: Date.now(),
    };
    if (this.listenerCount('error') > 0) this.emit('error', wrapped);
    else this.emit('debug', { type: 'error', error: wrapped });
  }
}

export { STATUS as REDIS_CONNECTION_STATUS };
export default RedisConnection;
~~~~

## Current Source — `src/redis/protocol/ProtocolDemultiplexer.js`

SHA-256: `c57338c59278696b2426bb92a1ee0463f9cc15a04c116073678a8306c601fd2b`

~~~~js
'use strict';
// src/redis/protocol/ProtocolDemultiplexer.js
import { Buffer } from 'node:buffer';

function asString(value) {
  return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
}

export class ProtocolDemultiplexer {
  constructor(options = {}) {
    this.emit = typeof options.emit === 'function' ? options.emit : () => {};
    this.onInvalidation = typeof options.onInvalidation === 'function' ? options.onInvalidation : null;
    this.onPubSub = typeof options.onPubSub === 'function' ? options.onPubSub : null;
    this.pendingAttributes = null;
    this.metrics = { replies: 0, pushes: 0, attributes: 0, invalidations: 0, pubsubPushes: 0 };
  }

  route(frame) {
    if (frame && typeof frame === 'object' && frame.type === 'attribute') {
      this.metrics.attributes++;
      this.pendingAttributes = frame.attributes || null;
      return { kind: 'reply', value: frame.data, attributes: this._takeAttributes(frame.attributes) };
    }

    if (frame && typeof frame === 'object' && frame.type === 'push') {
      this.metrics.pushes++;
      this._routePush(frame.data);
      return { kind: 'push', value: frame.data };
    }

    this.metrics.replies++;
    return { kind: 'reply', value: frame, attributes: this._takeAttributes(null) };
  }

  _takeAttributes(inline) {
    const attributes = inline || this.pendingAttributes;
    this.pendingAttributes = null;
    return attributes || null;
  }

  _routePush(data) {
    const list = Array.isArray(data) ? data : [data];
    const type = asString(list[0]).toLowerCase();

    if (type === 'invalidate') {
      this.metrics.invalidations++;
      const keys = Array.isArray(list[1]) ? list[1] : list.slice(1);
      try { this.onInvalidation?.(keys); } catch {}
      this.emit('tracking:invalidate', { keys });
      return;
    }

    if (['message', 'pmessage', 'smessage', 'subscribe', 'psubscribe', 'ssubscribe', 'unsubscribe', 'punsubscribe', 'sunsubscribe'].includes(type)) {
      this.metrics.pubsubPushes++;
      try { this.onPubSub?.(list); } catch {}
      this.emit('pubsub:push', { type, data: list });
      return;
    }

    this.emit('push', { type, data: list });
  }

  snapshot() {
    return { ...this.metrics, hasPendingAttributes: this.pendingAttributes != null };
  }
}
~~~~

## Current Source — `src/redis/utils/encoders.js`

SHA-256: `0820d4d1554e84288a114b03bc706d89fd643f9af7579f7a3db78d93ce0c19f6`

~~~~js
'use strict';

// src/redis/utils/encoders.js
//
// Compatibility wrapper.
// The canonical implementation lives in ../core/encoders.js.
// Do not add encoder logic here; re-export only to prevent source-of-truth drift.

export {
  RespEncoderError,

  createCommandEncoder,

  encodeCommand,
  encodeCommandBuffer,
  encodeCommandParts,

  encodePipeline,
  encodePipelineBuffer,

  encodePublish,
  encodePublishBuffer,
  encodePublishCommandBuffer,

  enableEncoderMetrics,
  encoderMetrics,
  resetEncoderMetrics,
  clearEncoderCaches,
  encoderSnapshot,
} from '../core/encoders.js';
~~~~

## Current Source — `src/redis/core/encoders.js`

SHA-256: `61aaca7f4be26f938cfa27b477fdcfab1d3dd9626ae5a0578eea2e3ad722e70f`

~~~~js
'use strict';

// src/redis/core/encoders.js
import { Buffer } from 'node:buffer';

/**
 * RawNode Redis RESP2 Command Encoder
 *
 * Public compatibility:
 * - encodeCommand(args) returns Buffer.
 *
 * Optimized RawNode path:
 * - encodeCommandParts(args) returns Buffer[] for scatter/gather writes.
 *
 * No third-party dependencies.
 */

const CRLF = Buffer.from('\r\n');
const EMPTY_BUFFER = Buffer.alloc(0);
const TRUE_BUFFER = Buffer.from('true');
const FALSE_BUFFER = Buffer.from('false');
const NULL_BUFFER = Buffer.from('null');
const UNDEFINED_BUFFER = Buffer.from('undefined');

const PUBLISH_PREFIX = Buffer.from('*3\r\n$7\r\nPUBLISH\r\n');

const DEFAULT_OPTIONS = Object.freeze({
  maxArgs: 1_000_000,
  maxPipelineCommands: 1_000_000,
  maxBulkBytes: 512 * 1024 * 1024,
  maxCommandBytes: 1024 * 1024 * 1024,
  stringEncoding: 'utf8',

  // Compatibility/safety policy:
  // - strictTypes:false preserves "String(value)" fallback for unusual values.
  // - allowUndefined:false catches accidental bugs.
  strictTypes: false,
  nullAsEmpty: false,
  allowUndefined: false,

  // Header caches
  maxArrayHeaderCache: 256,
  maxBulkHeaderCache: 1024,
  maxBigBulkHeaderCache: 64 * 1024,
});

const ARRAY_HEADER_CACHE = new Array(DEFAULT_OPTIONS.maxArrayHeaderCache + 1);
for (let i = 0; i <= DEFAULT_OPTIONS.maxArrayHeaderCache; i++) {
  ARRAY_HEADER_CACHE[i] = Buffer.from(`*${i}\r\n`);
}

const BULK_HEADER_CACHE = new Array(DEFAULT_OPTIONS.maxBulkHeaderCache + 1);
for (let i = 0; i <= DEFAULT_OPTIONS.maxBulkHeaderCache; i++) {
  BULK_HEADER_CACHE[i] = Buffer.from(`$${i}\r\n`);
}

// Direct-mapped cache for common payload sizes up to 64 KiB.
// Bounded and allocation-friendly for clustered payload sizes.
const BIG_BULK_HEADER_CACHE_SIZE = 4096;
const BIG_BULK_HEADER_MASK = BIG_BULK_HEADER_CACHE_SIZE - 1;
const BIG_BULK_HEADER_KEYS = new Uint32Array(BIG_BULK_HEADER_CACHE_SIZE);
const BIG_BULK_HEADER_VALS = new Array(BIG_BULK_HEADER_CACHE_SIZE);

// Bounded publish channel packet cache.
// String keys are capped; Buffer keys are weakly held.
const PUBLISH_CHANNEL_CACHE_MAX = 4096;
const PUBLISH_CHANNEL_CACHE = new Map();
let PUBLISH_CHANNEL_BUFFER_CACHE = new WeakMap();

let GLOBAL_METRICS_ENABLED = false;

function createMetrics() {
  return {
    commands: 0,
    pipelineCommands: 0,
    pipelines: 0,
    publishes: 0,
    args: 0,
    bytes: 0,
    zeroCopyArgs: 0,
    copiedArgs: 0,
    headerCacheHits: 0,
    headerCacheMisses: 0,
    errors: 0,
  };
}

let GLOBAL_METRICS = createMetrics();

export class RespEncoderError extends TypeError {
  constructor(message, options = {}) {
    super(message);
    this.name = 'RespEncoderError';
    this.code = options.code || 'RESP_ENCODER_ERROR';
    this.argumentIndex = options.argumentIndex;
    this.command = options.command;
    this.length = options.length;
    this.limit = options.limit;
  }
}

function inc(metrics, key, n = 1) {
  if (metrics) metrics[key] += n;
}

function cloneMetrics(m) {
  return {
    commands: m.commands,
    pipelineCommands: m.pipelineCommands,
    pipelines: m.pipelines,
    publishes: m.publishes,
    args: m.args,
    bytes: m.bytes,
    zeroCopyArgs: m.zeroCopyArgs,
    copiedArgs: m.copiedArgs,
    headerCacheHits: m.headerCacheHits,
    headerCacheMisses: m.headerCacheMisses,
    errors: m.errors,
  };
}

function toPositiveInteger(value, fallback, min = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.floor(n);
}

function normalizeOptions(options = undefined) {
  if (!options) return DEFAULT_NORMALIZED_OPTIONS;
  if (options._rawnodeRespEncoderNormalized === true) return options;

  return {
    _rawnodeRespEncoderNormalized: true,

    maxArgs: toPositiveInteger(options.maxArgs, DEFAULT_OPTIONS.maxArgs, 1),
    maxPipelineCommands: toPositiveInteger(options.maxPipelineCommands, DEFAULT_OPTIONS.maxPipelineCommands, 1),
    maxBulkBytes: toPositiveInteger(options.maxBulkBytes, DEFAULT_OPTIONS.maxBulkBytes, 0),
    maxCommandBytes: toPositiveInteger(options.maxCommandBytes, DEFAULT_OPTIONS.maxCommandBytes, 1),

    stringEncoding: typeof options.stringEncoding === 'string'
      ? options.stringEncoding
      : DEFAULT_OPTIONS.stringEncoding,

    strictTypes: options.strictTypes === true,
    nullAsEmpty: options.nullAsEmpty === true,
    allowUndefined: options.allowUndefined === true,

    metrics: options.metrics === true,
    _metrics: options._metrics || null,
  };
}

const DEFAULT_NORMALIZED_OPTIONS = {
  _rawnodeRespEncoderNormalized: true,
  maxArgs: DEFAULT_OPTIONS.maxArgs,
  maxPipelineCommands: DEFAULT_OPTIONS.maxPipelineCommands,
  maxBulkBytes: DEFAULT_OPTIONS.maxBulkBytes,
  maxCommandBytes: DEFAULT_OPTIONS.maxCommandBytes,
  stringEncoding: DEFAULT_OPTIONS.stringEncoding,
  strictTypes: DEFAULT_OPTIONS.strictTypes,
  nullAsEmpty: DEFAULT_OPTIONS.nullAsEmpty,
  allowUndefined: DEFAULT_OPTIONS.allowUndefined,
  metrics: false,
  _metrics: null,
};

function metricsFor(options) {
  if (options.metrics && options._metrics) return options._metrics;
  return GLOBAL_METRICS_ENABLED ? GLOBAL_METRICS : null;
}

function error(code, message, meta = {}, metrics = null) {
  inc(metrics, 'errors');
  return new RespEncoderError(message, { code, ...meta });
}

function getCommandName(args) {
  if (!Array.isArray(args) || args.length === 0) return undefined;

  const first = args[0];
  if (typeof first === 'string') return first.toUpperCase();
  if (Buffer.isBuffer(first)) return first.toString('utf8').toUpperCase();
  if (first instanceof Uint8Array) {
    return Buffer.from(first.buffer, first.byteOffset, first.byteLength).toString('utf8').toUpperCase();
  }
  return String(first).toUpperCase();
}

function assertCommandArray(args, options, metrics) {
  if (!Array.isArray(args)) {
    throw error(
      'RESP_ENCODER_ARGS_NOT_ARRAY',
      'Redis command must be an array of arguments',
      {},
      metrics,
    );
  }

  if (args.length === 0) {
    throw error(
      'RESP_ENCODER_EMPTY_COMMAND',
      'Redis command must contain at least one argument',
      {},
      metrics,
    );
  }

  if (args.length > options.maxArgs) {
    throw error(
      'RESP_ENCODER_TOO_MANY_ARGUMENTS',
      `Redis command has too many arguments (${args.length} > ${options.maxArgs})`,
      { length: args.length, limit: options.maxArgs },
      metrics,
    );
  }
}

function assertPipelineArray(commands, options, metrics) {
  if (!Array.isArray(commands)) {
    throw error(
      'RESP_ENCODER_PIPELINE_NOT_ARRAY',
      'Redis pipeline must be an array of command arrays',
      {},
      metrics,
    );
  }

  if (commands.length > options.maxPipelineCommands) {
    throw error(
      'RESP_ENCODER_PIPELINE_TOO_LARGE',
      `Redis pipeline has too many commands (${commands.length} > ${options.maxPipelineCommands})`,
      { length: commands.length, limit: options.maxPipelineCommands },
      metrics,
    );
  }
}

function buildIntegerHeader(prefixByte, number) {
  if (!Number.isSafeInteger(number) || number < 0) {
    throw new RangeError('RESP header number must be a non-negative safe integer');
  }

  let n = number;
  let digits = 1;
  while (n >= 10) {
    n = Math.floor(n / 10);
    digits++;
  }

  const out = Buffer.allocUnsafe(1 + digits + 2);
  out[0] = prefixByte;
  out[out.length - 2] = 13; // '\r'
  out[out.length - 1] = 10; // '\n'

  n = number;
  for (let i = digits; i >= 1; i--) {
    const q = Math.floor(n / 10);
    const r = n - q * 10;
    out[i] = 48 + r;
    n = q;
  }

  return out;
}

function arrayHeader(count, metrics) {
  if (count <= DEFAULT_OPTIONS.maxArrayHeaderCache) {
    inc(metrics, 'headerCacheHits');
    return ARRAY_HEADER_CACHE[count];
  }

  inc(metrics, 'headerCacheMisses');
  return buildIntegerHeader(42, count); // '*'
}

function bulkHeader(length, metrics) {
  if (length <= DEFAULT_OPTIONS.maxBulkHeaderCache) {
    inc(metrics, 'headerCacheHits');
    return BULK_HEADER_CACHE[length];
  }

  if (length <= DEFAULT_OPTIONS.maxBigBulkHeaderCache) {
    const idx = length & BIG_BULK_HEADER_MASK;
    if (BIG_BULK_HEADER_KEYS[idx] === length) {
      const hit = BIG_BULK_HEADER_VALS[idx];
      if (hit) {
        inc(metrics, 'headerCacheHits');
        return hit;
      }
    }

    inc(metrics, 'headerCacheMisses');
    const built = buildIntegerHeader(36, length); // '$'
    BIG_BULK_HEADER_KEYS[idx] = length;
    BIG_BULK_HEADER_VALS[idx] = built;
    return built;
  }

  inc(metrics, 'headerCacheMisses');
  return buildIntegerHeader(36, length); // '$'
}

function assertBulkLength(length, options, index, command, metrics) {
  if (length > options.maxBulkBytes) {
    throw error(
      'RESP_ENCODER_BULK_TOO_LARGE',
      `Redis bulk argument is too large (${length} > ${options.maxBulkBytes})`,
      { argumentIndex: index, command, length, limit: options.maxBulkBytes },
      metrics,
    );
  }
}

function normalizeArrayBufferView(value) {
  return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
}

function normalizeArgument(value, index, command, options, metrics) {
  if (value === undefined) {
    if (!options.allowUndefined) {
      throw error(
        'RESP_ENCODER_UNDEFINED_ARGUMENT',
        'Redis command argument is undefined',
        { argumentIndex: index, command },
        metrics,
      );
    }

    inc(metrics, 'zeroCopyArgs');
    return UNDEFINED_BUFFER;
  }

  if (value === null) {
    inc(metrics, 'zeroCopyArgs');
    return options.nullAsEmpty ? EMPTY_BUFFER : NULL_BUFFER;
  }

  if (Buffer.isBuffer(value)) {
    assertBulkLength(value.length, options, index, command, metrics);
    inc(metrics, 'zeroCopyArgs');
    return value;
  }

  if (typeof value === 'string') {
    const len = Buffer.byteLength(value, options.stringEncoding);
    assertBulkLength(len, options, index, command, metrics);
    inc(metrics, 'copiedArgs');
    return Buffer.from(value, options.stringEncoding);
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw error(
        'RESP_ENCODER_INVALID_NUMBER',
        `Redis command argument must be a finite number, got ${value}`,
        { argumentIndex: index, command },
        metrics,
      );
    }

    const s = String(value);
    assertBulkLength(Buffer.byteLength(s), options, index, command, metrics);
    inc(metrics, 'copiedArgs');
    return Buffer.from(s);
  }

  if (typeof value === 'bigint') {
    const s = value.toString();
    assertBulkLength(Buffer.byteLength(s), options, index, command, metrics);
    inc(metrics, 'copiedArgs');
    return Buffer.from(s);
  }

  if (typeof value === 'boolean') {
    inc(metrics, 'zeroCopyArgs');
    return value ? TRUE_BUFFER : FALSE_BUFFER;
  }

  if (value instanceof ArrayBuffer) {
    assertBulkLength(value.byteLength, options, index, command, metrics);
    inc(metrics, 'zeroCopyArgs');
    return Buffer.from(value);
  }

  if (ArrayBuffer.isView(value)) {
    const buf = normalizeArrayBufferView(value);
    assertBulkLength(buf.length, options, index, command, metrics);
    inc(metrics, 'zeroCopyArgs');
    return buf;
  }

  if (options.strictTypes) {
    throw error(
      'RESP_ENCODER_UNSUPPORTED_ARGUMENT',
      `Unsupported Redis command argument type: ${typeof value}`,
      { argumentIndex: index, command },
      metrics,
    );
  }

  const s = String(value);
  const len = Buffer.byteLength(s, options.stringEncoding);
  assertBulkLength(len, options, index, command, metrics);
  inc(metrics, 'copiedArgs');
  return Buffer.from(s, options.stringEncoding);
}

function buildChannelPacketFromBuffer(channelBuffer, metrics) {
  const header = bulkHeader(channelBuffer.length, metrics);
  const packet = Buffer.allocUnsafe(header.length + channelBuffer.length + 2);
  header.copy(packet, 0);
  channelBuffer.copy(packet, header.length);
  CRLF.copy(packet, header.length + channelBuffer.length);
  return packet;
}

function getPublishChannelPacket(channel, options, metrics) {
  if (typeof channel === 'string') {
    const byteLen = Buffer.byteLength(channel, options.stringEncoding);
    assertBulkLength(byteLen, options, 1, 'PUBLISH', metrics);

    let packet = PUBLISH_CHANNEL_CACHE.get(channel);
    if (packet) return packet;

    const header = bulkHeader(byteLen, metrics);
    packet = Buffer.allocUnsafe(header.length + byteLen + 2);

    header.copy(packet, 0);
    packet.write(channel, header.length, byteLen, options.stringEncoding);
    CRLF.copy(packet, header.length + byteLen);

    if (PUBLISH_CHANNEL_CACHE.size >= PUBLISH_CHANNEL_CACHE_MAX) {
      const firstKey = PUBLISH_CHANNEL_CACHE.keys().next().value;
      if (firstKey !== undefined) PUBLISH_CHANNEL_CACHE.delete(firstKey);
    }

    PUBLISH_CHANNEL_CACHE.set(channel, packet);
    return packet;
  }

  if (Buffer.isBuffer(channel)) {
    assertBulkLength(channel.length, options, 1, 'PUBLISH', metrics);

    let packet = PUBLISH_CHANNEL_BUFFER_CACHE.get(channel);
    if (packet) return packet;

    packet = buildChannelPacketFromBuffer(channel, metrics);
    PUBLISH_CHANNEL_BUFFER_CACHE.set(channel, packet);
    return packet;
  }

  const normalized = normalizeArgument(channel, 1, 'PUBLISH', options, metrics);
  return buildChannelPacketFromBuffer(normalized, metrics);
}

function commandByteLimitCheck(totalBytes, options, command, metrics) {
  if (totalBytes > options.maxCommandBytes) {
    throw error(
      'RESP_ENCODER_COMMAND_TOO_LARGE',
      `Redis command is too large (${totalBytes} > ${options.maxCommandBytes})`,
      { command, length: totalBytes, limit: options.maxCommandBytes },
      metrics,
    );
  }
}

/**
 * Optimized scatter/gather command encoder.
 *
 * @param {Array<unknown>} args
 * @param {object} options
 * @returns {Buffer[]}
 */
export function encodeCommandParts(args, options = undefined) {
  const opts = normalizeOptions(options);
  const metrics = metricsFor(opts);
  const command = getCommandName(args);

  assertCommandArray(args, opts, metrics);

  const count = args.length;
  const parts = new Array(1 + count * 3);

  let p = 0;
  let totalBytes = 0;

  const array = arrayHeader(count, metrics);
  parts[p++] = array;
  totalBytes += array.length;

  for (let i = 0; i < count; i++) {
    const argBuf = normalizeArgument(args[i], i, command, opts, metrics);
    const header = bulkHeader(argBuf.length, metrics);

    totalBytes += header.length + argBuf.length + 2;
    commandByteLimitCheck(totalBytes, opts, command, metrics);

    parts[p++] = header;
    parts[p++] = argBuf;
    parts[p++] = CRLF;
  }

  inc(metrics, 'commands');
  inc(metrics, 'args', count);
  inc(metrics, 'bytes', totalBytes);

  return parts;
}

/**
 * Backward-compatible single Buffer encoder.
 *
 * Existing code that expects encodeCommand(args) to return Buffer should continue working.
 */
export function encodeCommandBuffer(args, options = undefined) {
  return Buffer.concat(encodeCommandParts(args, options));
}

/**
 * Legacy-compatible export.
 *
 * Important:
 * - Returns Buffer.
 * - RawNode high-throughput internals should prefer encodeCommandParts().
 */
export function encodeCommand(args, options = undefined) {
  return encodeCommandBuffer(args, options);
}

/**
 * Encode many commands into one flattened Buffer[].
 * Encodes all commands before caller should enqueue pending resolvers.
 *
 * @param {Array<Array<unknown>>} commands
 * @param {object} options
 * @returns {Buffer[]}
 */
export function encodePipeline(commands, options = undefined) {
  const opts = normalizeOptions(options);
  const metrics = metricsFor(opts);

  assertPipelineArray(commands, opts, metrics);

  if (commands.length === 0) return [];

  const encoded = new Array(commands.length);
  let totalParts = 0;

  for (let i = 0; i < commands.length; i++) {
    const cmd = commands[i];

    if (!Array.isArray(cmd)) {
      throw error(
        'RESP_ENCODER_PIPELINE_COMMAND_NOT_ARRAY',
        'Each Redis pipeline item must be a command array',
        { argumentIndex: i },
        metrics,
      );
    }

    const parts = encodeCommandParts(cmd, opts);
    encoded[i] = parts;
    totalParts += parts.length;
  }

  const flat = new Array(totalParts);
  let p = 0;

  for (let i = 0; i < encoded.length; i++) {
    const parts = encoded[i];
    for (let j = 0; j < parts.length; j++) {
      flat[p++] = parts[j];
    }
  }

  inc(metrics, 'pipelines');
  inc(metrics, 'pipelineCommands', commands.length);

  return flat;
}

export function encodePipelineBuffer(commands, options = undefined) {
  return Buffer.concat(encodePipeline(commands, options));
}

/**
 * Optimized PUBLISH encoder for any supported payload type.
 *
 * Returns Buffer[]:
 * [
 *   "*3\r\n$7\r\nPUBLISH\r\n",
 *   "$<channelLen>\r\n<channel>\r\n",
 *   "$<payloadLen>\r\n",
 *   payload,
 *   "\r\n"
 * ]
 */
export function encodePublish(channel, payload, options = undefined) {
  const opts = normalizeOptions(options);
  const metrics = metricsFor(opts);

  if (payload === undefined && !opts.allowUndefined) {
    throw error(
      'RESP_ENCODER_UNDEFINED_ARGUMENT',
      'PUBLISH payload is undefined',
      { argumentIndex: 2, command: 'PUBLISH' },
      metrics,
    );
  }

  const payloadBuf = normalizeArgument(payload, 2, 'PUBLISH', opts, metrics);
  return encodePublishBuffer(channel, payloadBuf, opts);
}

/**
 * Optimized PUBLISH encoder for payloads that are already Buffer.
 * The name means "payload is Buffer"; return shape is still Buffer[].
 */
export function encodePublishBuffer(channel, payloadBuf, options = undefined) {
  const opts = normalizeOptions(options);
  const metrics = metricsFor(opts);

  if (!Buffer.isBuffer(payloadBuf)) {
    throw error(
      'RESP_ENCODER_PUBLISH_PAYLOAD_NOT_BUFFER',
      'encodePublishBuffer(channel, payloadBuf) expects payloadBuf to be Buffer',
      { argumentIndex: 2, command: 'PUBLISH' },
      metrics,
    );
  }

  assertBulkLength(payloadBuf.length, opts, 2, 'PUBLISH', metrics);

  const channelPacket = getPublishChannelPacket(channel, opts, metrics);
  const payloadHeader = bulkHeader(payloadBuf.length, metrics);

  const totalBytes =
    PUBLISH_PREFIX.length +
    channelPacket.length +
    payloadHeader.length +
    payloadBuf.length +
    2;

  commandByteLimitCheck(totalBytes, opts, 'PUBLISH', metrics);

  inc(metrics, 'commands');
  inc(metrics, 'publishes');
  inc(metrics, 'args', 3);
  inc(metrics, 'bytes', totalBytes);
  inc(metrics, 'zeroCopyArgs');

  return [
    PUBLISH_PREFIX,
    channelPacket,
    payloadHeader,
    payloadBuf,
    CRLF,
  ];
}

/**
 * Compatibility helper when a caller truly needs one Buffer for PUBLISH.
 */
export function encodePublishCommandBuffer(channel, payload, options = undefined) {
  return Buffer.concat(encodePublish(channel, payload, options));
}

export function enableEncoderMetrics(enabled = true) {
  GLOBAL_METRICS_ENABLED = !!enabled;
}

export function encoderMetrics() {
  return cloneMetrics(GLOBAL_METRICS);
}

export function resetEncoderMetrics() {
  GLOBAL_METRICS = createMetrics();
}

export function clearEncoderCaches() {
  BIG_BULK_HEADER_KEYS.fill(0);
  BIG_BULK_HEADER_VALS.fill(undefined);
  PUBLISH_CHANNEL_CACHE.clear();
  PUBLISH_CHANNEL_BUFFER_CACHE = new WeakMap();
}

export function encoderSnapshot() {
  let bigHeaderEntries = 0;
  for (let i = 0; i < BIG_BULK_HEADER_VALS.length; i++) {
    if (BIG_BULK_HEADER_VALS[i]) bigHeaderEntries++;
  }

  return {
    metricsEnabled: GLOBAL_METRICS_ENABLED,
    defaults: {
      maxArgs: DEFAULT_OPTIONS.maxArgs,
      maxPipelineCommands: DEFAULT_OPTIONS.maxPipelineCommands,
      maxBulkBytes: DEFAULT_OPTIONS.maxBulkBytes,
      maxCommandBytes: DEFAULT_OPTIONS.maxCommandBytes,
      stringEncoding: DEFAULT_OPTIONS.stringEncoding,
      strictTypes: DEFAULT_OPTIONS.strictTypes,
      nullAsEmpty: DEFAULT_OPTIONS.nullAsEmpty,
      allowUndefined: DEFAULT_OPTIONS.allowUndefined,
    },
    caches: {
      arrayHeaderCache: ARRAY_HEADER_CACHE.length,
      bulkHeaderCache: BULK_HEADER_CACHE.length,
      bigBulkHeaderCacheEntries: bigHeaderEntries,
      bigBulkHeaderCacheSize: BIG_BULK_HEADER_CACHE_SIZE,
      publishChannelCacheSize: PUBLISH_CHANNEL_CACHE.size,
      publishChannelCacheMax: PUBLISH_CHANNEL_CACHE_MAX,
    },
  };
}

export function createCommandEncoder(options = {}) {
  const localMetrics = createMetrics();
  const opts = normalizeOptions({
    ...options,
    metrics: options.metrics === true,
    _metrics: localMetrics,
  });

  return {
    encodeCommand: (args) => encodeCommand(args, opts),
    encodeCommandBuffer: (args) => encodeCommandBuffer(args, opts),
    encodeCommandParts: (args) => encodeCommandParts(args, opts),
    encodePipeline: (commands) => encodePipeline(commands, opts),
    encodePipelineBuffer: (commands) => encodePipelineBuffer(commands, opts),
    encodePublish: (channel, payload) => encodePublish(channel, payload, opts),
    encodePublishBuffer: (channel, payloadBuf) => encodePublishBuffer(channel, payloadBuf, opts),
    encodePublishCommandBuffer: (channel, payload) => encodePublishCommandBuffer(channel, payload, opts),

    enableMetrics(enabled = true) {
      opts.metrics = !!enabled;
    },

    metrics() {
      return cloneMetrics(localMetrics);
    },

    resetMetrics() {
      const next = createMetrics();
      Object.assign(localMetrics, next);
    },

    snapshot() {
      return {
        options: {
          maxArgs: opts.maxArgs,
          maxPipelineCommands: opts.maxPipelineCommands,
          maxBulkBytes: opts.maxBulkBytes,
          maxCommandBytes: opts.maxCommandBytes,
          stringEncoding: opts.stringEncoding,
          strictTypes: opts.strictTypes,
          nullAsEmpty: opts.nullAsEmpty,
          allowUndefined: opts.allowUndefined,
          metrics: opts.metrics,
        },
        metrics: cloneMetrics(localMetrics),
        global: encoderSnapshot(),
      };
    },
  };
}
~~~~

## Current Source — `src/redis/utils/json-pool.js`

SHA-256: `131159d8774643a5f6f5050360f5e65a946ac18845eda89388f7721504105280`

~~~~js
'use strict';

// src/redis/utils/json-pool.js
import os from 'node:os';
import { EventEmitter } from 'node:events';
import { Worker } from 'node:worker_threads';
import { Buffer } from 'node:buffer';
import { performance } from 'node:perf_hooks';

// NOTE: We intentionally do NOT transfer ArrayBuffers from socket chunks.
// Pub/Sub payload Buffers can be subarrays of a shared chunk; transferring could break other views.
// Structured clone copies safely by default.
//
// Transfer support exists only as an explicit opt-in and never transfers Buffer-backed
// Redis parser slices.
const WORKER_URL = new URL('./json-worker.js', import.meta.url);

const STATE_READY = 'ready';
const STATE_CLOSING = 'closing';
const STATE_CLOSED = 'closed';
const STATE_DEGRADED = 'degraded';

const WORKER_ALIVE = 'alive';
const WORKER_RESPAWNING = 'respawning';
const WORKER_DEAD = 'dead';

const DEFAULT_OPTIONS = Object.freeze({
  workers: undefined,
  maxInFlight: 4096,
  maxWorkerInFlight: 0, // 0 = auto derive from maxInFlight/workers
  maxQueued: 0,
  maxQueuedBytes: 64 * 1024 * 1024,
  maxPayloadBytes: 32 * 1024 * 1024,

  overflow: 'reject', // reject | sync | drop | queue
  strategy: 'auto',   // auto | least-loaded | round-robin | shard | adaptive

  timeoutMs: 0,
  closeTimeoutMs: 5000,

  transfer: false,
  strictTypes: false,
  passThroughObjects: false,

  respawn: true,
  respawnLimit: 16,
  respawnDelayBaseMs: 50,
  respawnDelayMaxMs: 2000,

  unrefWorkers: false,
  unrefTimers: false,
});

export class JsonPoolError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'JsonPoolError';
    this.code = options.code || 'JSON_POOL_ERROR';
    this.workerIndex = options.workerIndex;
    this.jobId = options.jobId;
    this.payloadBytes = options.payloadBytes;
    this.fatal = options.fatal === true;
    this.cause = options.cause;
  }
}

function cpuCount() {
  if (typeof os.availableParallelism === 'function') return os.availableParallelism();
  return (os.cpus && os.cpus().length) || 2;
}

function toPositiveInteger(value, fallback, min = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.floor(n);
}

function normalizeOverflow(value) {
  const s = String(value || DEFAULT_OPTIONS.overflow).toLowerCase();
  return ['reject', 'sync', 'drop', 'queue'].includes(s) ? s : DEFAULT_OPTIONS.overflow;
}

function normalizeStrategy(value) {
  const s = String(value || DEFAULT_OPTIONS.strategy).toLowerCase();
  return ['auto', 'least-loaded', 'round-robin', 'shard', 'adaptive'].includes(s)
    ? s
    : DEFAULT_OPTIONS.strategy;
}

function normalizeOptions(options = {}) {
  const cpus = cpuCount();
  const workers = Math.max(
    1,
    toPositiveInteger(options.workers, Math.min(4, Math.max(1, cpus - 1)), 1),
  );

  const maxInFlight = Math.max(
    1,
    toPositiveInteger(options.maxInFlight, DEFAULT_OPTIONS.maxInFlight, 1),
  );

  const derivedMaxWorker = Math.max(1, Math.ceil(maxInFlight / workers));

  return {
    workers,
    maxInFlight,
    maxWorkerInFlight: Math.max(
      1,
      toPositiveInteger(options.maxWorkerInFlight, derivedMaxWorker, 0) || derivedMaxWorker,
    ),
    maxQueued: Math.max(0, toPositiveInteger(options.maxQueued, DEFAULT_OPTIONS.maxQueued, 0)),
    maxQueuedBytes: Math.max(0, toPositiveInteger(options.maxQueuedBytes, DEFAULT_OPTIONS.maxQueuedBytes, 0)),
    maxPayloadBytes: Math.max(0, toPositiveInteger(options.maxPayloadBytes, DEFAULT_OPTIONS.maxPayloadBytes, 0)),

    overflow: normalizeOverflow(options.overflow),
    strategy: normalizeStrategy(options.strategy),

    timeoutMs: Math.max(0, toPositiveInteger(options.timeoutMs, DEFAULT_OPTIONS.timeoutMs, 0)),
    closeTimeoutMs: Math.max(0, toPositiveInteger(options.closeTimeoutMs, DEFAULT_OPTIONS.closeTimeoutMs, 0)),

    transfer: options.transfer === true,
    strictTypes: options.strictTypes === true,
    passThroughObjects: options.passThroughObjects === true,

    respawn: options.respawn !== false,
    respawnLimit: Math.max(0, toPositiveInteger(options.respawnLimit, DEFAULT_OPTIONS.respawnLimit, 0)),
    respawnDelayBaseMs: Math.max(0, toPositiveInteger(options.respawnDelayBaseMs, DEFAULT_OPTIONS.respawnDelayBaseMs, 0)),
    respawnDelayMaxMs: Math.max(0, toPositiveInteger(options.respawnDelayMaxMs, DEFAULT_OPTIONS.respawnDelayMaxMs, 0)),

    unrefWorkers: options.unrefWorkers === true,
    unrefTimers: options.unrefTimers === true,
  };
}

function createMetrics() {
  return {
    createdAt: Date.now(),

    parsed: 0,
    failed: 0,
    timeouts: 0,
    aborted: 0,

    overflowRejected: 0,
    overflowSync: 0,
    overflowDropped: 0,
    overflowQueued: 0,

    workerRespawns: 0,
    workerErrors: 0,
    workerExits: 0,

    bytesParsed: 0,
    totalLatencyMs: 0,
    maxLatencyMs: 0,

    queued: 0,
    dequeued: 0,
    queueMaxDepth: 0,
    inFlightMax: 0,

    postMessageFailures: 0,
    payloadUnsupported: 0,
    payloadTooLarge: 0,
  };
}

function cloneMetrics(m, pool) {
  const avgLatencyMs = m.parsed + m.failed > 0
    ? m.totalLatencyMs / (m.parsed + m.failed)
    : 0;

  return {
    workers: pool.workers,
    state: pool._state,
    inFlight: pool._inFlight,
    maxInFlight: pool.maxInFlight,
    queued: pool._queue.length,
    maxQueued: pool.maxQueued,

    parsed: m.parsed,
    failed: m.failed,
    timeouts: m.timeouts,
    aborted: m.aborted,

    overflowRejected: m.overflowRejected,
    overflowSync: m.overflowSync,
    overflowDropped: m.overflowDropped,
    overflowQueued: m.overflowQueued,

    workerRespawns: m.workerRespawns,
    workerErrors: m.workerErrors,
    workerExits: m.workerExits,

    bytesParsed: m.bytesParsed,
    avgLatencyMs,
    maxLatencyMs: m.maxLatencyMs,

    queueMaxDepth: m.queueMaxDepth,
    inFlightMax: m.inFlightMax,

    postMessageFailures: m.postMessageFailures,
    payloadUnsupported: m.payloadUnsupported,
    payloadTooLarge: m.payloadTooLarge,

    uptimeMs: Date.now() - m.createdAt,
  };
}

// Fast, simple hash (matches the style used elsewhere)
function fnv1a(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h >>> 0;
}

function toUtf8String(payload) {
  if (payload == null) return '';
  if (typeof payload === 'string') return payload;
  if (Buffer.isBuffer(payload)) return payload.toString('utf8');

  if (payload instanceof ArrayBuffer) {
    return Buffer.from(payload).toString('utf8');
  }

  if (ArrayBuffer.isView(payload)) {
    return Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength).toString('utf8');
  }

  return String(payload);
}

function payloadByteLength(payload) {
  if (payload == null) return 0;
  if (typeof payload === 'string') return Buffer.byteLength(payload);
  if (Buffer.isBuffer(payload)) return payload.length;
  if (payload instanceof ArrayBuffer) return payload.byteLength;
  if (ArrayBuffer.isView(payload)) return payload.byteLength;
  return Buffer.byteLength(String(payload));
}

function isBinaryView(payload) {
  return ArrayBuffer.isView(payload);
}

function isPlainUnsupportedObject(payload) {
  return payload &&
    typeof payload === 'object' &&
    !(payload instanceof ArrayBuffer) &&
    !ArrayBuffer.isView(payload) &&
    !Buffer.isBuffer(payload);
}

function isSafelyTransferable(payload) {
  // Never transfer Buffer. Redis parser payloads are often Buffer slices backed by a larger socket chunk.
  if (Buffer.isBuffer(payload)) return false;

  if (payload instanceof ArrayBuffer) return true;

  // Typed arrays/DataView are only considered safe if they cover the full backing ArrayBuffer.
  // This still detaches the caller's buffer, so it requires explicit opt-in.
  if (isBinaryView(payload)) {
    return payload.byteOffset === 0 && payload.byteLength === payload.buffer.byteLength;
  }

  return false;
}

function makeError(code, message, meta = {}) {
  return new JsonPoolError(message, { code, ...meta });
}

function makeWorkerError(err, code, meta = {}) {
  const e = makeError(code, err?.message || String(err), { ...meta, cause: err });
  if (err?.stack) e.stack = err.stack;
  return e;
}

function safeErrorMessage(err) {
  return err?.message || String(err);
}

export class JsonParsePool extends EventEmitter {
  constructor(options = {}) {
    super();

    this.options = normalizeOptions(options);

    this.workers = this.options.workers;
    this.maxInFlight = this.options.maxInFlight;
    this.maxWorkerInFlight = this.options.maxWorkerInFlight;
    this.maxQueued = this.options.maxQueued;
    this.overflow = this.options.overflow;

    this._state = STATE_READY;
    this._closing = false;
    this._closed = false;

    this._nextId = 1;
    this._roundRobin = 0;
    this._inFlight = 0;

    this._queue = [];
    this._queueBytes = 0;

    this._metrics = createMetrics();

    this._closePromise = null;
    this._closeResolve = null;
    this._closeTimer = null;

    this._pool = new Array(this.workers);
    for (let i = 0; i < this.workers; i++) {
      this._pool[i] = this._spawnWorker(i, 0);
    }
  }

  isReady() {
    return this._state === STATE_READY || this._state === STATE_DEGRADED;
  }

  isClosing() {
    return this._state === STATE_CLOSING;
  }

  isClosed() {
    return this._state === STATE_CLOSED;
  }

  parse(payload, shardKey, opts = undefined) {
    const jobOptions = opts && typeof opts === 'object' ? opts : {};

    if (this.isClosed()) {
      return Promise.reject(makeError('JSON_POOL_CLOSED', 'JsonParsePool is closed'));
    }

    if (this.isClosing()) {
      return Promise.reject(makeError('JSON_POOL_CLOSING', 'JsonParsePool is closing'));
    }

    if (jobOptions.signal?.aborted) {
      return Promise.reject(makeError('JSON_POOL_ABORTED', 'JSON parse job aborted before dispatch'));
    }

    if (this.options.passThroughObjects && isPlainUnsupportedObject(payload)) {
      return Promise.resolve(payload);
    }

    let normalized;
    try {
      normalized = this._normalizePayload(payload);
    } catch (err) {
      return Promise.reject(err);
    }

    const pressure = this._isUnderPressure(normalized.shardKey ?? shardKey);
    if (pressure) {
      return this._handleOverflow(normalized, shardKey, jobOptions, pressure);
    }

    return this._createAndDispatch(normalized, shardKey, jobOptions);
  }

  async close({ timeoutMs } = {}) {
    if (this.isClosed()) return;
    if (this._closePromise) return this._closePromise;

    this._state = STATE_CLOSING;
    this._closing = true;
    this.emit('closing', this.snapshot());

    const limit = Math.max(0, toPositiveInteger(timeoutMs, this.options.closeTimeoutMs, 0));

    this._closePromise = new Promise((resolve) => {
      this._closeResolve = resolve;

      if (limit > 0) {
        this._closeTimer = setTimeout(() => {
          this._rejectQueued(makeError('JSON_POOL_CLOSED', 'JsonParsePool close timeout reached'));
          this._rejectAllPending(makeError('JSON_POOL_CLOSED', 'JsonParsePool close timeout reached'));
          this._terminateWorkers();
          this._markClosed();
          resolve();
        }, limit);
        this._maybeUnref(this._closeTimer);
      }

      this._checkCloseDrain();
    });

    return this._closePromise;
  }

  destroy() {
    if (this.isClosed()) return;

    this._state = STATE_CLOSED;
    this._closing = true;
    this._closed = true;

    if (this._closeTimer) clearTimeout(this._closeTimer);
    this._closeTimer = null;

    this._rejectQueued(makeError('JSON_POOL_DESTROYED', 'JsonParsePool destroyed'));
    this._rejectAllPending(makeError('JSON_POOL_DESTROYED', 'JsonParsePool destroyed'));
    this._terminateWorkers();

    this.emit('destroy');
  }

  terminate() {
    this.destroy();
  }

  metrics() {
    return cloneMetrics(this._metrics, this);
  }

  resetMetrics() {
    this._metrics = createMetrics();
    for (let i = 0; i < this._pool.length; i++) {
      const rec = this._pool[i];
      if (!rec) continue;
      rec.parsed = 0;
      rec.failed = 0;
      rec.respawns = 0;
      rec.lastError = null;
    }
  }

  snapshot() {
    return {
      state: this._state,
      workers: this._pool.map((rec) => ({
        index: rec.index,
        alive: rec.alive,
        state: rec.state,
        load: rec.load,
        pending: rec.pending.size,
        parsed: rec.parsed,
        failed: rec.failed,
        respawns: rec.respawns,
        generation: rec.generation,
        lastError: rec.lastError,
      })),
      inFlight: this._inFlight,
      maxInFlight: this.maxInFlight,
      maxWorkerInFlight: this.maxWorkerInFlight,
      queued: this._queue.length,
      maxQueued: this.maxQueued,
      queueBytes: this._queueBytes,
      maxQueuedBytes: this.options.maxQueuedBytes,
      overflow: this.overflow,
      strategy: this.options.strategy,
      metrics: this.metrics(),
    };
  }

  health() {
    const alive = this._pool.filter((w) => w && w.alive).length;
    const pressureRatio = this.maxInFlight > 0 ? this._inFlight / this.maxInFlight : 0;
    const queueRatio = this.maxQueued > 0 ? this._queue.length / this.maxQueued : 0;

    let status = 'ok';
    if (this.isClosed()) status = 'closed';
    else if (this.isClosing()) status = 'closing';
    else if (alive === 0) status = 'down';
    else if (this._state === STATE_DEGRADED) status = 'degraded';
    else if (pressureRatio >= 0.85 || queueRatio >= 0.85) status = 'pressure';

    return {
      status,
      state: this._state,
      aliveWorkers: alive,
      workers: this.workers,
      inFlight: this._inFlight,
      maxInFlight: this.maxInFlight,
      pressureRatio,
      queued: this._queue.length,
      maxQueued: this.maxQueued,
      queueRatio,
      lastErrors: this._pool
        .filter((w) => w?.lastError)
        .map((w) => ({ index: w.index, error: w.lastError })),
    };
  }

  _spawnWorker(index, generation) {
    const worker = new Worker(WORKER_URL, { type: 'module' });

    if (this.options.unrefWorkers && typeof worker.unref === 'function') {
      worker.unref();
    }

    const record = {
      index,
      worker,
      pending: new Map(),
      load: 0,

      alive: true,
      state: WORKER_ALIVE,
      generation,

      parsed: 0,
      failed: 0,
      respawns: 0,
      lastError: null,

      respawnTimer: null,
      createdAt: Date.now(),
    };

    worker.on('online', () => {
      if (this._pool[index] !== record || this.isClosed()) return;
      record.alive = true;
      record.state = WORKER_ALIVE;
      this.emit('worker:ready', { index, generation });
    });

    worker.on('message', (msg) => {
      if (this._pool[index] !== record && record.pending.size === 0) return;
      this._handleWorkerMessage(record, msg);
    });

    worker.on('error', (err) => {
      this._handleWorkerFailure(record, err, 'JSON_WORKER_ERROR');
    });

    worker.on('exit', (code) => {
      if (this.isClosed() || this.isClosing()) {
        this._failAllForWorker(
          record,
          makeError('JSON_WORKER_EXIT', 'JSON worker exited', { workerIndex: index }),
        );
        return;
      }

      if (code !== 0) {
        this._handleWorkerFailure(
          record,
          makeError('JSON_WORKER_EXIT', `JSON worker exited with code ${code}`, {
            workerIndex: index,
            fatal: true,
          }),
          'JSON_WORKER_EXIT',
        );
      } else {
        record.alive = false;
        record.state = WORKER_DEAD;
        this._setDegradedIfNeeded();
      }
    });

    return record;
  }

 
    _handleWorkerMessage(record, msg) {
    const {
      id,
      ok,
      json,
      error,
      code,
      name,
      offset,
      payloadBytes,
      bytes,
      durationMs,
      stack,
    } = msg || {};

    const job = record.pending.get(id);
    if (!job) return;

    record.pending.delete(id);
    record.load--;
    this._inFlight--;

    job.status = 'done';
    this._cleanupJob(job);

    const latency = performance.now() - job.startedAt;
    this._recordLatency(latency);

    if (ok === true || ok === 1) {
      record.parsed++;
      this._metrics.parsed++;
      this._metrics.bytesParsed += job.payloadBytes;
      job.resolve(json);

      this._drainQueue();
      this._checkCloseDrain();
      return;
    }

    record.failed++;
    this._metrics.failed++;

    const err = makeError(
      code || 'JSON_PARSE_ERROR',
      error || 'JSON parse failed',
      {
        workerIndex: record.index,
        jobId: id,
        payloadBytes: payloadBytes ?? bytes ?? job.payloadBytes,
      },
    );

    // Preserve worker-side diagnostics without losing the JsonPoolError identity.
    if (name) err.workerErrorName = name;
    if (offset !== undefined) err.offset = offset;
    if (bytes !== undefined) err.bytes = bytes;
    if (durationMs !== undefined) err.workerDurationMs = durationMs;

    // Stack is only sent by the worker if includeStack was enabled.
    if (stack) err.workerStack = stack;

    record.lastError = {
      code: err.code,
      message: err.message,
      workerErrorName: err.workerErrorName,
      offset: err.offset,
      payloadBytes: err.payloadBytes,
      at: Date.now(),
    };

    job.reject(err);

    this._drainQueue();
    this._checkCloseDrain();
  }

  _handleWorkerFailure(record, err, code) {
    const wrapped = err instanceof JsonPoolError
      ? err
      : makeWorkerError(err, code, { workerIndex: record.index, fatal: true });

    record.alive = false;
    record.state = WORKER_DEAD;
    record.lastError = {
      code: wrapped.code,
      message: wrapped.message,
      at: Date.now(),
    };

    this._metrics.workerErrors++;
    this.emit('worker:error', { index: record.index, error: wrapped });

    this._failAllForWorker(record, wrapped);

    if (!this.options.respawn || this.isClosed() || this.isClosing()) {
      this._setDegradedIfNeeded();
      return;
    }

    this._scheduleRespawn(record);
  }

  _scheduleRespawn(record) {
    if (record.respawnTimer) return;

    if (record.respawns >= this.options.respawnLimit) {
      record.lastError = {
        code: 'JSON_WORKER_RESPAWN_LIMIT',
        message: 'JSON worker respawn limit reached',
        at: Date.now(),
      };
      this._setDegradedIfNeeded();
      this.emit('worker:respawn_limit', { index: record.index, respawns: record.respawns });
      return;
    }

    record.state = WORKER_RESPAWNING;

    const delay = Math.min(
      this.options.respawnDelayMaxMs,
      this.options.respawnDelayBaseMs * Math.pow(2, record.respawns),
    );

    record.respawnTimer = setTimeout(() => {
      record.respawnTimer = null;

      if (this.isClosed() || this.isClosing()) return;

      record.respawns++;
      this._metrics.workerRespawns++;

      const nextGeneration = record.generation + 1;
      const next = this._spawnWorker(record.index, nextGeneration);
      next.respawns = record.respawns;

      this._pool[record.index] = next;

      if (this._state === STATE_DEGRADED && this._hasAliveWorker()) {
        this._state = STATE_READY;
      }

      this.emit('worker:respawn', {
        index: record.index,
        generation: nextGeneration,
        respawns: next.respawns,
      });

      this._drainQueue();
    }, delay);

    this._maybeUnref(record.respawnTimer);
  }

  _failAllForWorker(record, err) {
    if (record.pending.size === 0) return;

    for (const [, job] of record.pending.entries()) {
      record.pending.delete(job.id);
      record.load = Math.max(0, record.load - 1);
      this._inFlight = Math.max(0, this._inFlight - 1);

      this._cleanupJob(job);
      job.status = 'failed';
      this._metrics.failed++;
      job.reject(makeError(err.code || 'JSON_WORKER_ERROR', err.message, {
        workerIndex: record.index,
        jobId: job.id,
        payloadBytes: job.payloadBytes,
        cause: err,
      }));
    }

    this._checkCloseDrain();
  }

  _rejectAllPending(err) {
    for (let i = 0; i < this._pool.length; i++) {
      const rec = this._pool[i];
      if (!rec) continue;
      this._failAllForWorker(rec, err);
    }
  }

  _terminateWorkers() {
    for (let i = 0; i < this._pool.length; i++) {
      const rec = this._pool[i];
      if (!rec) continue;

      if (rec.respawnTimer) {
        clearTimeout(rec.respawnTimer);
        rec.respawnTimer = null;
      }

      rec.alive = false;
      rec.state = WORKER_DEAD;

      try {
        rec.worker.removeAllListeners();
        rec.worker.terminate();
      } catch {}
    }
  }

  _createAndDispatch(normalized, shardKey, opts) {
    return new Promise((resolve, reject) => {
      const job = this._createJob(normalized, shardKey, opts, resolve, reject);
      this._dispatchJob(job);
    });
  }

  _createJob(normalized, shardKey, opts, resolve, reject) {
    const timeoutMs = Math.max(
      0,
      toPositiveInteger(opts.timeoutMs, this.options.timeoutMs, 0),
    );

    const job = {
      id: 0,
      payload: normalized.payload,
      transferList: normalized.transferList,
      payloadBytes: normalized.payloadBytes,
      shardKey,
      resolve,
      reject,
      timeoutMs,
      signal: opts.signal,
      abortHandler: null,
      timer: null,
      record: null,
      startedAt: 0,
      queuedAt: performance.now(),
      status: 'new',
      workerOptions: {
        strictTypes: this.options.strictTypes,
      },
    };

    this._attachJobGuards(job);
    return job;
  }

  _attachJobGuards(job) {
    if (job.timeoutMs > 0) {
      job.timer = setTimeout(() => {
        this._timeoutJob(job);
      }, job.timeoutMs);
      this._maybeUnref(job.timer);
    }

    if (job.signal) {
      job.abortHandler = () => {
        this._abortJob(job);
      };
      job.signal.addEventListener('abort', job.abortHandler, { once: true });
    }
  }

  _cleanupJob(job) {
    if (job.timer) clearTimeout(job.timer);
    job.timer = null;

    if (job.signal && job.abortHandler) {
      try { job.signal.removeEventListener('abort', job.abortHandler); } catch {}
    }
    job.abortHandler = null;
  }

  _dispatchJob(job) {
    if (job.status === 'done' || job.status === 'failed') return;

    const record = this._pickWorker(job.shardKey);

    if (!record || !record.alive) {
      this._handleOverflowForJob(job, {
        reason: 'no_worker',
        workerIndex: undefined,
      });
      return;
    }

    if (record.load >= this.maxWorkerInFlight || this._inFlight >= this.maxInFlight) {
      this._handleOverflowForJob(job, {
        reason: 'worker_or_pool_full',
        workerIndex: record.index,
      });
      return;
    }

    const id = this._nextRequestId(record);

    job.id = id;
    job.record = record;
    job.status = 'pending';
    job.startedAt = performance.now();

    record.pending.set(id, job);
    record.load++;
    this._inFlight++;

    if (this._inFlight > this._metrics.inFlightMax) {
      this._metrics.inFlightMax = this._inFlight;
    }

    try {
      if (this.isClosed()) {
        throw makeError('JSON_POOL_CLOSED', 'JsonParsePool is closed', {
          jobId: id,
          workerIndex: record.index,
          payloadBytes: job.payloadBytes,
        });
      }

      record.worker.postMessage(
        {
          id,
          payload: job.payload,
          options: job.workerOptions,
        },
        job.transferList,
      );
    } catch (err) {
      record.pending.delete(id);
      record.load--;
      this._inFlight--;
      job.status = 'failed';

      this._metrics.postMessageFailures++;
      this._cleanupJob(job);

      job.reject(makeWorkerError(err, 'JSON_PAYLOAD_UNSUPPORTED', {
        workerIndex: record.index,
        jobId: id,
        payloadBytes: job.payloadBytes,
      }));

      this._drainQueue();
      this._checkCloseDrain();
    }
  }

  _nextRequestId(record) {
    for (let attempts = 0; attempts < 1024; attempts++) {
      const id = this._nextId++;

      if (this._nextId > Number.MAX_SAFE_INTEGER) this._nextId = 1;

      if (!record.pending.has(id)) return id;
    }

    // Very unlikely. Falls back to timestamp-ish id.
    const id = Date.now() + Math.floor(Math.random() * 1000000);
    if (!record.pending.has(id)) return id;

    throw makeError('JSON_POOL_OVERFLOW', 'Unable to allocate JSON parse job id');
  }

  _handleOverflow(normalized, shardKey, opts, pressure) {
    if (this.overflow === 'sync') {
      this._metrics.overflowSync++;
      this.emit('overflow', { policy: 'sync', ...pressure });

      try {
        return Promise.resolve(JSON.parse(toUtf8String(normalized.payload)));
      } catch (err) {
        return Promise.reject(makeWorkerError(err, 'JSON_PARSE_ERROR', {
          payloadBytes: normalized.payloadBytes,
        }));
      }
    }

    if (this.overflow === 'drop') {
      this._metrics.overflowDropped++;
      this.emit('overflow', { policy: 'drop', ...pressure });

      return Promise.reject(makeError('JSON_POOL_OVERFLOW', 'JsonParsePool dropped parse job due to overflow', {
        payloadBytes: normalized.payloadBytes,
      }));
    }

    if (this.overflow === 'queue') {
      return this._queueOverflowJob(normalized, shardKey, opts, pressure);
    }

    this._metrics.overflowRejected++;
    this.emit('overflow', { policy: 'reject', ...pressure });

    return Promise.reject(makeError('JSON_POOL_OVERFLOW', 'JsonParsePool overflow (maxInFlight reached)', {
      payloadBytes: normalized.payloadBytes,
    }));
  }

  _handleOverflowForJob(job, pressure) {
    if (this.overflow === 'queue') {
      this._enqueueJob(job, pressure);
      return;
    }

    if (this.overflow === 'sync') {
      this._metrics.overflowSync++;
      this.emit('overflow', { policy: 'sync', ...pressure });

      this._cleanupJob(job);

      try {
        const parsed = JSON.parse(toUtf8String(job.payload));
        job.status = 'done';
        job.resolve(parsed);
      } catch (err) {
        job.status = 'failed';
        job.reject(makeWorkerError(err, 'JSON_PARSE_ERROR', {
          payloadBytes: job.payloadBytes,
        }));
      }

      return;
    }

    const code = this.overflow === 'drop' ? 'JSON_POOL_OVERFLOW' : 'JSON_POOL_OVERFLOW';
    if (this.overflow === 'drop') this._metrics.overflowDropped++;
    else this._metrics.overflowRejected++;

    this.emit('overflow', { policy: this.overflow, ...pressure });

    this._cleanupJob(job);
    job.status = 'failed';
    job.reject(makeError(code, `JsonParsePool ${this.overflow} due to overflow`, {
      payloadBytes: job.payloadBytes,
    }));
  }

  _queueOverflowJob(normalized, shardKey, opts, pressure) {
    return new Promise((resolve, reject) => {
      const job = this._createJob(normalized, shardKey, opts, resolve, reject);
      this._enqueueJob(job, pressure);
    });
  }

  _enqueueJob(job, pressure) {
    if (this.maxQueued <= 0) {
      this._cleanupJob(job);
      job.status = 'failed';
      this._metrics.overflowRejected++;
      job.reject(makeError('JSON_POOL_OVERFLOW', 'JsonParsePool queue disabled', {
        payloadBytes: job.payloadBytes,
      }));
      return;
    }

    if (
      this._queue.length >= this.maxQueued ||
      this._queueBytes + job.payloadBytes > this.options.maxQueuedBytes
    ) {
      this._cleanupJob(job);
      job.status = 'failed';
      this._metrics.overflowRejected++;
      this.emit('overflow', { policy: 'queue', queueFull: true, ...pressure });
      job.reject(makeError('JSON_POOL_OVERFLOW', 'JsonParsePool queue overflow', {
        payloadBytes: job.payloadBytes,
      }));
      return;
    }

    job.status = 'queued';
    this._queue.push(job);
    this._queueBytes += job.payloadBytes;

    this._metrics.overflowQueued++;
    this._metrics.queued++;
    if (this._queue.length > this._metrics.queueMaxDepth) {
      this._metrics.queueMaxDepth = this._queue.length;
    }

    this.emit('backpressure', {
      queued: this._queue.length,
      queueBytes: this._queueBytes,
      inFlight: this._inFlight,
      maxInFlight: this.maxInFlight,
      ...pressure,
    });
  }

  _drainQueue() {
    if (this._queue.length === 0) return;

    while (this._queue.length > 0) {
      if (this._inFlight >= this.maxInFlight) return;

      const job = this._queue[0];

      if (job.status !== 'queued') {
        this._queue.shift();
        continue;
      }

      const record = this._pickWorker(job.shardKey);
      if (!record || !record.alive || record.load >= this.maxWorkerInFlight) return;

      this._queue.shift();
      this._queueBytes -= job.payloadBytes;
      this._metrics.dequeued++;

      this._dispatchJob(job);
    }

    this.emit('queue:drain', { queued: this._queue.length });
  }

  _timeoutJob(job) {
    if (job.status === 'done' || job.status === 'failed') return;

    this._metrics.timeouts++;

    const err = makeError('JSON_POOL_TIMEOUT', `JSON parse job timed out after ${job.timeoutMs}ms`, {
      workerIndex: job.record?.index,
      jobId: job.id,
      payloadBytes: job.payloadBytes,
    });

    this._rejectJob(job, err);
    this.emit('job:timeout', { jobId: job.id, workerIndex: job.record?.index });
  }

  _abortJob(job) {
    if (job.status === 'done' || job.status === 'failed') return;

    this._metrics.aborted++;

    const err = makeError('JSON_POOL_ABORTED', 'JSON parse job aborted', {
      workerIndex: job.record?.index,
      jobId: job.id,
      payloadBytes: job.payloadBytes,
    });

    this._rejectJob(job, err);
    this.emit('job:abort', { jobId: job.id, workerIndex: job.record?.index });
  }

  _rejectJob(job, err) {
    if (job.status === 'queued') {
      this._removeQueuedJob(job);
    }

    if (job.status === 'pending' && job.record) {
      job.record.pending.delete(job.id);
      job.record.load = Math.max(0, job.record.load - 1);
      this._inFlight = Math.max(0, this._inFlight - 1);
    }

    job.status = 'failed';
    this._cleanupJob(job);
    job.reject(err);

    this._drainQueue();
    this._checkCloseDrain();
  }

  _removeQueuedJob(job) {
    const idx = this._queue.indexOf(job);
    if (idx !== -1) this._queue.splice(idx, 1);
    this._queueBytes = Math.max(0, this._queueBytes - job.payloadBytes);
  }

  _rejectQueued(err) {
    const queued = this._queue;
    this._queue = [];
    this._queueBytes = 0;

    for (let i = 0; i < queued.length; i++) {
      const job = queued[i];
      this._cleanupJob(job);
      job.status = 'failed';
      job.reject(err);
    }
  }

  _isUnderPressure(shardKey) {
    if (this._inFlight >= this.maxInFlight) {
      return {
        reason: 'pool_full',
        inFlight: this._inFlight,
        maxInFlight: this.maxInFlight,
      };
    }

    const record = this._pickWorker(shardKey);
    if (!record || !record.alive) {
      return {
        reason: 'no_worker',
        inFlight: this._inFlight,
        maxInFlight: this.maxInFlight,
      };
    }

    if (record.load >= this.maxWorkerInFlight) {
      const alternative = this._leastLoadedAliveWorker();
      if (alternative && alternative.load < this.maxWorkerInFlight) return null;

      return {
        reason: 'worker_full',
        workerIndex: record.index,
        workerLoad: record.load,
        maxWorkerInFlight: this.maxWorkerInFlight,
      };
    }

    return null;
  }

  _pickWorker(shardKey) {
    const strategy = this.options.strategy;

    if (strategy === 'round-robin') return this._roundRobinWorker();

    if (strategy === 'least-loaded') return this._leastLoadedAliveWorker();

    if (strategy === 'shard') {
      return shardKey == null
        ? this._leastLoadedAliveWorker()
        : this._shardedWorker(shardKey);
    }

    if (strategy === 'adaptive') {
      const preferred = shardKey == null ? null : this._shardedWorker(shardKey);
      if (preferred && preferred.alive && preferred.load < this.maxWorkerInFlight) return preferred;
      return this._leastLoadedAliveWorker();
    }

    // Default auto preserves old behavior:
    // shard key => stable shard routing, otherwise least-loaded.
    if (shardKey != null) {
      const preferred = this._shardedWorker(shardKey);
      if (preferred && preferred.alive && preferred.load < this.maxWorkerInFlight) return preferred;
      return this._leastLoadedAliveWorker();
    }

    return this._leastLoadedAliveWorker();
  }

  _shardedWorker(shardKey) {
    if (this._pool.length === 0) return null;
    const key = typeof shardKey === 'string' ? shardKey : String(shardKey);
    const start = fnv1a(key) % this._pool.length;

    for (let i = 0; i < this._pool.length; i++) {
      const idx = (start + i) % this._pool.length;
      const rec = this._pool[idx];
      if (rec && rec.alive) return rec;
    }

    return null;
  }

  _leastLoadedAliveWorker() {
    let best = null;

    for (let i = 0; i < this._pool.length; i++) {
      const rec = this._pool[i];
      if (!rec || !rec.alive) continue;
      if (!best || rec.load < best.load) best = rec;
    }

    return best;
  }

  _roundRobinWorker() {
    if (this._pool.length === 0) return null;

    for (let i = 0; i < this._pool.length; i++) {
      const idx = this._roundRobin++ % this._pool.length;
      const rec = this._pool[idx];
      if (rec && rec.alive) return rec;
    }

    return null;
  }

  _normalizePayload(payload) {
    const passThroughObjects = this.options.passThroughObjects && isPlainUnsupportedObject(payload);

    if (passThroughObjects) {
      return {
        payload,
        payloadBytes: 0,
        transferList: [],
      };
    }

    if (
      payload == null ||
      typeof payload === 'string' ||
      Buffer.isBuffer(payload) ||
      payload instanceof ArrayBuffer ||
      ArrayBuffer.isView(payload)
    ) {
      const payloadBytes = payloadByteLength(payload);

      if (this.options.maxPayloadBytes > 0 && payloadBytes > this.options.maxPayloadBytes) {
        this._metrics.payloadTooLarge++;
        throw makeError('JSON_PAYLOAD_TOO_LARGE', `JSON payload too large (${payloadBytes} > ${this.options.maxPayloadBytes})`, {
          payloadBytes,
        });
      }

      return {
        payload,
        payloadBytes,
        transferList: this._buildTransferList(payload),
      };
    }

    if (this.options.strictTypes) {
      this._metrics.payloadUnsupported++;
      throw makeError('JSON_PAYLOAD_UNSUPPORTED', `Unsupported JSON payload type: ${typeof payload}`);
    }

    const text = String(payload);
    const payloadBytes = Buffer.byteLength(text);

    if (this.options.maxPayloadBytes > 0 && payloadBytes > this.options.maxPayloadBytes) {
      this._metrics.payloadTooLarge++;
      throw makeError('JSON_PAYLOAD_TOO_LARGE', `JSON payload too large (${payloadBytes} > ${this.options.maxPayloadBytes})`, {
        payloadBytes,
      });
    }

    return {
      payload: text,
      payloadBytes,
      transferList: [],
    };
  }

  _buildTransferList(payload) {
    if (!this.options.transfer) return [];

    if (!isSafelyTransferable(payload)) return [];

    if (payload instanceof ArrayBuffer) return [payload];

    if (ArrayBuffer.isView(payload) && !Buffer.isBuffer(payload)) {
      return [payload.buffer];
    }

    return [];
  }

  _totalInFlight() {
    return this._inFlight;
  }

  _recordLatency(ms) {
    this._metrics.totalLatencyMs += ms;
    if (ms > this._metrics.maxLatencyMs) this._metrics.maxLatencyMs = ms;
  }

  _hasAliveWorker() {
    for (let i = 0; i < this._pool.length; i++) {
      if (this._pool[i]?.alive) return true;
    }
    return false;
  }

  _setDegradedIfNeeded() {
    if (this.isClosed() || this.isClosing()) return;

    const alive = this._pool.filter((w) => w && w.alive).length;
    if (alive < this.workers) this._state = STATE_DEGRADED;
    if (alive === this.workers) this._state = STATE_READY;
  }

  _checkCloseDrain() {
    if (!this.isClosing()) return;

    if (this._queue.length === 0 && this._inFlight === 0) {
      this._terminateWorkers();
      this._markClosed();

      if (this._closeResolve) {
        const resolve = this._closeResolve;
        this._closeResolve = null;
        resolve();
      }
    }
  }

  _markClosed() {
    if (this._closeTimer) clearTimeout(this._closeTimer);
    this._closeTimer = null;

    this._state = STATE_CLOSED;
    this._closing = true;
    this._closed = true;
    this.emit('close');
  }

  _maybeUnref(timer) {
    if (this.options.unrefTimers && timer && typeof timer.unref === 'function') {
      timer.unref();
    }
  }
}
~~~~

## Current Source — `src/redis/utils/json-worker.js`

SHA-256: `f3ef5d3720f1cb7e864360c5fab29c91d52af4db0c0942a78858f4c366ce889c`

~~~~js
'use strict';

// src/redis/utils/json-worker.js
import { parentPort } from 'node:worker_threads';
import { Buffer } from 'node:buffer';
import { performance } from 'node:perf_hooks';

if (!parentPort) {
  throw new Error('json-worker must be run in a Worker thread');
}

const JSON_WORKER_PROTOCOL_VERSION = 1;

const DEFAULT_OPTIONS = Object.freeze({
  strictTypes: false,
  allowEmpty: false,
  emptyAsNull: false,
  maxTextBytes: 32 * 1024 * 1024,
  maxDepth: 0,
  includeStack: false,

  // Enable optional bytes/duration/version metadata.
  // Keep false by default so the hot success path stays compact.
  metrics: false,
  diagnostics: false,
});

const MAX_ERROR_MESSAGE_CHARS = 512;

class JsonWorkerError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = options.name || 'JsonWorkerError';
    this.code = options.code || 'JSON_WORKER_INTERNAL_ERROR';
    this.offset = options.offset;
    this.payloadBytes = options.payloadBytes;
  }
}

function isMessageObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidId(id) {
  return typeof id === 'string' || typeof id === 'number';
}

function toBoolean(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

function toSafeInteger(value, fallback, min = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.floor(n);
}

function normalizeOptions(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return DEFAULT_OPTIONS;
  }

  return {
    strictTypes: toBoolean(raw.strictTypes, DEFAULT_OPTIONS.strictTypes),
    allowEmpty: toBoolean(raw.allowEmpty, DEFAULT_OPTIONS.allowEmpty),
    emptyAsNull: toBoolean(raw.emptyAsNull, DEFAULT_OPTIONS.emptyAsNull),
    maxTextBytes: toSafeInteger(raw.maxTextBytes, DEFAULT_OPTIONS.maxTextBytes, 0),
    maxDepth: toSafeInteger(raw.maxDepth, DEFAULT_OPTIONS.maxDepth, 0),
    includeStack: toBoolean(raw.includeStack, DEFAULT_OPTIONS.includeStack),
    metrics: toBoolean(raw.metrics, DEFAULT_OPTIONS.metrics),
    diagnostics: toBoolean(raw.diagnostics, DEFAULT_OPTIONS.diagnostics),
  };
}

function wantsDiagnostics(options) {
  return options.metrics === true || options.diagnostics === true;
}

function startTimer(options) {
  return wantsDiagnostics(options) ? performance.now() : 0;
}

function durationMs(options, startedAt) {
  if (!wantsDiagnostics(options) || !startedAt) return undefined;
  return performance.now() - startedAt;
}

function truncateMessage(message) {
  const s = String(message || '');
  if (s.length <= MAX_ERROR_MESSAGE_CHARS) return s;
  return `${s.slice(0, MAX_ERROR_MESSAGE_CHARS)}…`;
}

function extractJsonOffset(err) {
  const message = String(err?.message || '');

  // V8 commonly emits: "Unexpected token ... at position 123"
  let m = /position\s+(\d+)/i.exec(message);
  if (m) return Number(m[1]);

  // Some runtimes may include "column N"; this is less precise but useful.
  m = /column\s+(\d+)/i.exec(message);
  if (m) return Number(m[1]);

  return undefined;
}

function makeError(code, message, extra = {}) {
  return new JsonWorkerError(message, {
    code,
    name: extra.name || 'JsonWorkerError',
    offset: extra.offset,
    payloadBytes: extra.payloadBytes,
  });
}

function safePostMessage(message) {
  try {
    parentPort.postMessage(message);
  } catch {
    // Nothing else is safe to do here. If postMessage itself fails,
    // the parent pool will eventually handle worker failure/timeout.
  }
}

function serializeError(err, options, extra = {}) {
  const code = err?.code || extra.code || 'JSON_WORKER_INTERNAL_ERROR';
  const name = err?.name || 'Error';
  const payloadBytes = extra.payloadBytes ?? err?.payloadBytes;
  const offset = extra.offset ?? err?.offset ?? extractJsonOffset(err);

  const out = {
    id: extra.id ?? null,
    ok: false,
    code,
    error: truncateMessage(err?.message || String(err)),
    name,
  };

  if (payloadBytes !== undefined) {
    out.payloadBytes = payloadBytes;
    out.bytes = payloadBytes;
  }

  if (offset !== undefined && Number.isFinite(Number(offset))) {
    out.offset = Number(offset);
  }

  const d = durationMs(options, extra.startedAt);
  if (d !== undefined) out.durationMs = d;

  if (options.includeStack && err?.stack) {
    out.stack = String(err.stack).slice(0, 4096);
  }

  return out;
}

function postFailure(id, err, options = DEFAULT_OPTIONS, extra = {}) {
  safePostMessage(serializeError(err, options, { ...extra, id }));
}

function postSuccess(id, json, options, extra = {}) {
  if (!wantsDiagnostics(options)) {
    safePostMessage({ id, ok: true, json });
    return;
  }

  safePostMessage({
    id,
    ok: true,
    json,
    bytes: extra.payloadBytes ?? 0,
    durationMs: durationMs(options, extra.startedAt),
    version: JSON_WORKER_PROTOCOL_VERSION,
  });
}

function postPong(id, options, startedAt) {
  const out = {
    id,
    ok: true,
    type: 'pong',
    version: JSON_WORKER_PROTOCOL_VERSION,
  };

  const d = durationMs(options, startedAt);
  if (d !== undefined) out.durationMs = d;

  safePostMessage(out);
}

function byteLengthOfString(text) {
  return Buffer.byteLength(text, 'utf8');
}

function assertTextSize(bytes, options) {
  if (options.maxTextBytes > 0 && bytes > options.maxTextBytes) {
    throw makeError(
      'JSON_PAYLOAD_TOO_LARGE',
      `JSON payload exceeds maxTextBytes (${bytes} > ${options.maxTextBytes})`,
      { payloadBytes: bytes },
    );
  }
}

function handleEmptyText(bytes, options) {
  if (bytes !== 0) return null;

  if (options.emptyAsNull) {
    return { direct: true, json: null, text: '', bytes };
  }

  if (!options.allowEmpty) {
    throw makeError(
      'JSON_TEXT_EMPTY',
      'JSON payload is empty',
      { payloadBytes: bytes },
    );
  }

  // allowEmpty=true means: do not convert or special-case.
  // JSON.parse('') will still produce a normal JSON_PARSE_ERROR.
  return null;
}

function normalizeUnsupportedPayload(payload, options) {
  if (options.strictTypes) {
    throw makeError(
      'JSON_PAYLOAD_UNSUPPORTED',
      `Unsupported JSON payload type: ${typeof payload}`,
    );
  }

  try {
    return String(payload);
  } catch (err) {
    throw makeError(
      'JSON_PAYLOAD_UNSUPPORTED',
      err?.message || 'Unsupported JSON payload',
    );
  }
}

function normalizePayload(payload, options) {
  let text;
  let bytes;

  if (payload == null) {
    text = '';
    bytes = 0;
    const empty = handleEmptyText(bytes, options);
    if (empty) return empty;
    return { direct: false, text, bytes };
  }

  if (typeof payload === 'string') {
    text = payload;
    bytes = byteLengthOfString(text);
    assertTextSize(bytes, options);

    const empty = handleEmptyText(bytes, options);
    if (empty) return empty;

    return { direct: false, text, bytes };
  }

  if (Buffer.isBuffer(payload)) {
    bytes = payload.length;
    assertTextSize(bytes, options);

    const empty = handleEmptyText(bytes, options);
    if (empty) return empty;

    return {
      direct: false,
      text: payload.toString('utf8'),
      bytes,
    };
  }

  if (payload instanceof ArrayBuffer) {
    bytes = payload.byteLength;
    assertTextSize(bytes, options);

    const empty = handleEmptyText(bytes, options);
    if (empty) return empty;

    return {
      direct: false,
      text: Buffer.from(payload).toString('utf8'),
      bytes,
    };
  }

  if (ArrayBuffer.isView(payload)) {
    bytes = payload.byteLength;
    assertTextSize(bytes, options);

    const empty = handleEmptyText(bytes, options);
    if (empty) return empty;

    // Buffer may arrive as Uint8Array through structured clone.
    // Respect byteOffset and byteLength for DataView/typed-array slices.
    return {
      direct: false,
      text: Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength).toString('utf8'),
      bytes,
    };
  }

  text = normalizeUnsupportedPayload(payload, options);
  bytes = byteLengthOfString(text);
  assertTextSize(bytes, options);

  const empty = handleEmptyText(bytes, options);
  if (empty) return empty;

  return { direct: false, text, bytes };
}

function assertMaxDepth(value, maxDepth) {
  if (!maxDepth || maxDepth <= 0) return;

  if (value === null || typeof value !== 'object') return;

  const stack = [{ value, depth: 1 }];

  while (stack.length > 0) {
    const item = stack.pop();

    if (item.depth > maxDepth) {
      throw makeError(
        'JSON_MAX_DEPTH_EXCEEDED',
        `JSON payload exceeds maxDepth (${item.depth} > ${maxDepth})`,
      );
    }

    const current = item.value;
    if (current === null || typeof current !== 'object') continue;

    const nextDepth = item.depth + 1;

    if (Array.isArray(current)) {
      for (let i = 0; i < current.length; i++) {
        const child = current[i];
        if (child !== null && typeof child === 'object') {
          stack.push({ value: child, depth: nextDepth });
        }
      }
      continue;
    }

    for (const key in current) {
      if (!Object.prototype.hasOwnProperty.call(current, key)) continue;
      const child = current[key];
      if (child !== null && typeof child === 'object') {
        stack.push({ value: child, depth: nextDepth });
      }
    }
  }
}

function parseJsonText(text, options, payloadBytes) {
  try {
    return JSON.parse(text);
  } catch (err) {
    throw makeError(
      'JSON_PARSE_ERROR',
      err?.message || 'JSON parse failed',
      {
        name: err?.name || 'SyntaxError',
        offset: extractJsonOffset(err),
        payloadBytes,
      },
    );
  }
}

parentPort.on('message', (msg) => {
  let id = null;
  let options = DEFAULT_OPTIONS;
  let startedAt = 0;
  let payloadBytes;

  try {
    if (!isMessageObject(msg)) {
      throw makeError(
        'JSON_WORKER_BAD_MESSAGE',
        'JSON worker message must be an object',
      );
    }

    id = msg.id;
    options = normalizeOptions(msg.options);
    startedAt = startTimer(options);

    if (!isValidId(id)) {
      throw makeError(
        'JSON_WORKER_MISSING_ID',
        'JSON worker message is missing a valid id',
      );
    }

    if (msg.type === 'ping') {
      postPong(id, options, startedAt);
      return;
    }

    const normalized = normalizePayload(msg.payload, options);
    payloadBytes = normalized.bytes;

    const json = normalized.direct
      ? normalized.json
      : parseJsonText(normalized.text, options, payloadBytes);

    if (options.maxDepth > 0) {
      assertMaxDepth(json, options.maxDepth);
    }

    postSuccess(id, json, options, {
      payloadBytes,
      startedAt,
    });
  } catch (err) {
    postFailure(id, err, options, {
      payloadBytes,
      startedAt,
    });
  } finally {
    // Keep this frame GC-friendly: no module-level retention of msg/payload/text/json.
    void msg;
  }
});
~~~~

## Current Source — `src/redis/config/options.js`

SHA-256: `79dd49ef3261b6a118a66b99e8a0e2e24fb19d39e664414f34292f55d09959a5`

~~~~js
'use strict';
// src/redis/config/options.js
import { isIP } from 'node:net';
import { RedisConfigurationError } from '../public/errors.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);

const COMPAT_PROFILE = Object.freeze({
  profile: 'compat',
  protocol: 2,
  failFastWhenClosed: true,
  commandPolicy: { mode: 'compat', dangerous: 'allow', unknownClusterKeys: 'fallback' },
  roles: { enabled: false },
  timeouts: {
    defaultMs: 0,
    maxTombstones: 10_000,
    maxTombstoneAgeMs: 60_000,
    disconnectOnTombstonePressure: false,
  },
  observability: {
    enabled: false,
    metrics: true,
    historyLimit: 512,
    slowCommandMs: 100,
    prometheusPrefix: 'rawnode_redis',
  },
  gracefulShutdown: { enabled: false, timeoutMs: 5_000 },
  security: { redact: true, requireTlsForPassword: false },
  bootstrap: { hello: false, setInfo: false, ignoreUnsupported: true },
});

const ENTERPRISE_PROFILE = Object.freeze({
  profile: 'enterprise',
  protocol: 2,
  failFastWhenClosed: true,
  commandPolicy: { mode: 'strict', dangerous: 'deny', unknownClusterKeys: 'reject' },
  roles: {
    enabled: true,
    transaction: { min: 0, max: 8, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 2_048 },
    blocking: { min: 0, max: 16, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 4_096 },
    monitor: { min: 0, max: 1, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 32 },
    topology: { min: 0, max: 2, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 128 },
  },
  timeouts: {
    defaultMs: 5_000,
    maxTombstones: 10_000,
    maxTombstoneAgeMs: 60_000,
    disconnectOnTombstonePressure: true,
  },
  observability: {
    enabled: true,
    metrics: true,
    historyLimit: 2_048,
    slowCommandMs: 50,
    prometheusPrefix: 'rawnode_redis',
  },
  gracefulShutdown: { enabled: true, timeoutMs: 15_000 },
  security: { redact: true, requireTlsForPassword: false },
  bootstrap: { hello: false, setInfo: true, ignoreUnsupported: true },
});

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function deepMerge(...sources) {
  const out = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (isPlainObject(value)) {
        out[key] = deepMerge(isPlainObject(out[key]) ? out[key] : {}, value);
      } else if (Array.isArray(value)) {
        out[key] = value.slice();
      } else {
        out[key] = value;
      }
    }
  }
  return out;
}

function decode(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

function normalizeProtocol(value, fallback = 2) {
  if (value === 'RESP3' || value === 'resp3' || Number(value) === 3) return 3;
  if (value === 'RESP2' || value === 'resp2' || Number(value) === 2) return 2;
  return fallback;
}

function normalizeDb(pathname, fallback = 0) {
  if (!pathname || pathname === '/') return fallback;
  const raw = pathname.replace(/^\/+/, '').split('/')[0];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

function normalizeHost(value, fallback = '127.0.0.1') {
  const host = String(value || fallback).trim();
  if (host.startsWith('[') && host.endsWith(']')) return host.slice(1, -1);
  return host || fallback;
}

export function parseRedisEndpoint(input, defaults = {}) {
  if (!input) return { ...defaults };

  if (typeof input === 'object' && !(input instanceof URL)) {
    return { ...defaults, ...input };
  }

  const raw = input instanceof URL ? input.href : String(input).trim();
  if (!raw) return { ...defaults };

  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    if (raw.startsWith('/')) return { ...defaults, path: raw };

    const bracket = /^\[([^\]]+)\](?::(\d+))?$/.exec(raw);
    if (bracket) {
      return { ...defaults, host: bracket[1], port: Number(bracket[2] || defaults.port || 6379) };
    }

    const lastColon = raw.lastIndexOf(':');
    if (lastColon > 0 && raw.indexOf(':') === lastColon) {
      const host = raw.slice(0, lastColon);
      const port = Number(raw.slice(lastColon + 1));
      return { ...defaults, host, port: Number.isFinite(port) ? port : (defaults.port || 6379) };
    }

    return { ...defaults, host: raw };
  }

  const url = new URL(raw);
  if (!['redis:', 'rediss:', 'redis+unix:'].includes(url.protocol)) {
    throw new RedisConfigurationError(`Unsupported Redis URL protocol: ${url.protocol}`, {
      code: 'REDIS_URL_PROTOCOL_UNSUPPORTED',
    });
  }

  const out = { ...defaults, url: raw };
  if (url.protocol === 'redis+unix:') {
    out.path = decode(url.pathname);
  } else {
    out.host = normalizeHost(url.hostname, defaults.host || '127.0.0.1');
    out.port = url.port ? Number(url.port) : (defaults.port || 6379);
    out.database = normalizeDb(url.pathname, defaults.database);
  }

  if (url.username) out.username = decode(url.username);
  if (url.password) out.password = decode(url.password);

  if (url.protocol === 'rediss:') {
    out.tls = isPlainObject(defaults.tls) ? { ...defaults.tls, enabled: true } : { enabled: true };
  }

  for (const [key, value] of url.searchParams) {
    switch (key.toLowerCase()) {
      case 'protocol': out.protocol = normalizeProtocol(value, out.protocol || 2); break;
      case 'family': out.family = Number(value) || undefined; break;
      case 'connecttimeout': out.connectTimeout = Number(value); break;
      case 'sockettimeout': out.socketTimeout = Number(value); break;
      case 'name': out.name = value; break;
      case 'db': out.database = Math.max(0, Number(value) || 0); break;
      default: break;
    }
  }

  return out;
}

function normalizeTls(tls, host) {
  if (tls === true) return { enabled: true, servername: isIP(host) ? undefined : host };
  if (!tls || tls === false) return null;
  const out = { ...tls, enabled: tls.enabled !== false };
  if (out.enabled && out.servername === undefined && host && !isIP(host)) out.servername = host;
  return out.enabled ? out : null;
}

function normalizeBoolean(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(value, fallback, min = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= min ? Math.floor(n) : fallback;
}

function normalizePublisher(source = {}) {
  if (source === true) return { enabled: true, replyOff: true, writeOnly: true };
  if (!isPlainObject(source)) return { enabled: false };
  return {
    ...source,
    enabled: source.enabled === true,
    replyOff: source.replyOff !== false,
    writeOnly: source.writeOnly !== false,
    fallbackToMain: source.fallbackToMain !== false,
    useForPublish: source.useForPublish === true,
  };
}

export function normalizeRedisOptions(input = {}) {
  const source = typeof input === 'string' || input instanceof URL
    ? { url: input }
    : deepMerge(input || {});

  const profileName = String(source.profile || 'compat').toLowerCase();
  const profile = profileName === 'enterprise' ? ENTERPRISE_PROFILE : COMPAT_PROFILE;
  const fromUrl = source.url ? parseRedisEndpoint(source.url) : {};
  const options = deepMerge(profile, fromUrl, source);

  options.profile = profileName === 'enterprise' ? 'enterprise' : 'compat';
  options.driver = String(options.driver || 'standalone').toLowerCase();
  options.protocol = normalizeProtocol(options.protocol, profile.protocol);
  options.host = normalizeHost(options.host, '127.0.0.1');
  options.port = int(options.port, 6379, 1);
  options.database = Number.isInteger(Number(options.database ?? options.db))
    ? Math.max(0, Number(options.database ?? options.db))
    : 0;
  options.db = options.database;
  options.username = options.username != null ? String(options.username) : undefined;
  options.password = options.password != null ? String(options.password) : undefined;
  options.name = options.name || options.clientName || undefined;
  options.tls = normalizeTls(options.tls, options.host);
  options.autoConnect = options.autoConnect !== false;
  options.lazyConnect = options.lazyConnect === true;
  options.observable = options.observable === true || options.observability?.enabled === true;
  options.failFastWhenClosed = options.failFastWhenClosed !== false;
  options.security = deepMerge(profile.security || {}, options.security || {});
  options.commandPolicy = deepMerge(profile.commandPolicy || {}, options.commandPolicy || {});
  options.roles = deepMerge(profile.roles || {}, options.roles || {});
  options.timeouts = deepMerge(profile.timeouts || {}, options.timeouts || {});
  if (source.commandTimeout != null || source.commandTimeoutMs != null) {
    options.timeouts.defaultMs = int(source.commandTimeout ?? source.commandTimeoutMs, options.timeouts.defaultMs, 0);
  }
  options.observability = deepMerge(profile.observability || {}, options.observability || {});
  options.gracefulShutdown = deepMerge(profile.gracefulShutdown || {}, options.gracefulShutdown || {});
  options.clientInfo = deepMerge({ libraryName: 'rawnode', libraryVersion: '2.0.0-enterprise' }, options.clientInfo || {});
  options.bootstrap = deepMerge(profile.bootstrap || {}, options.bootstrap || {});
  options.bootstrap.hello = options.bootstrap.hello === true || options.protocol === 3;
  options.publisher = normalizePublisher(options.publisher);
  options.pubsub = deepMerge({ poolSize: 1, returnBuffers: undefined, maxHandlerConcurrency: 64, maxBacklog: 10_000 }, options.pubsub || {});
  options.parserOptions = deepMerge(options.parserOptions || options.parser || {}, {
    protocol: options.protocol === 3 ? 'RESP3' : 'RESP2',
  });
  options.maxOfflineQueue = int(options.maxOfflineQueue, 1_000, 0);
  options.maxOfflineQueueBytes = int(options.maxOfflineQueueBytes, 64 * 1024 * 1024, 0);
  options.maxPendingCommands = int(options.maxPendingCommands, 0, 0);
  options.tracking = deepMerge({ enabled: false, mode: 'optin', noloop: true, cache: { maxEntries: 10_000, maxBytes: 64 * 1024 * 1024 } }, options.tracking || {});
  options.health = deepMerge({ maxPendingCommands: options.maxPendingCommands || 10_000, maxTopologyAgeMs: 90_000 }, options.health || {});
  options.unrefTimers = normalizeBoolean(options.unrefTimers, options.profile === 'enterprise');

  if (options.security.requireTlsForPassword && options.password && !options.tls && !options.path) {
    throw new RedisConfigurationError('Redis password authentication requires TLS under the active security policy.', {
      code: 'REDIS_TLS_REQUIRED',
    });
  }

  return options;
}

export function validateRedisOptions(input = {}) {
  const errors = [];
  let options;

  try {
    options = normalizeRedisOptions(input);
  } catch (error) {
    return {
      ok: false,
      errors: [{ code: error.code || 'REDIS_CONFIG_INVALID', message: error.message }],
      options: null,
    };
  }

  if (!options.path && !options.host) errors.push({ code: 'REDIS_HOST_REQUIRED', message: 'Redis host is required.' });
  if (!options.path && (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535)) {
    errors.push({ code: 'REDIS_PORT_INVALID', message: 'Redis port must be between 1 and 65535.' });
  }
  if (![2, 3].includes(options.protocol)) errors.push({ code: 'REDIS_PROTOCOL_INVALID', message: 'Redis protocol must be RESP2 or RESP3.' });
  if (options.database < 0) errors.push({ code: 'REDIS_DATABASE_INVALID', message: 'Redis database must be non-negative.' });
  if (!['error', 'drop-oldest', 'drop-newest'].includes(options.offlineQueueStrategy || 'error')) {
    errors.push({ code: 'REDIS_OFFLINE_STRATEGY_INVALID', message: 'offlineQueueStrategy must be error, drop-oldest, or drop-newest.' });
  }

  return { ok: errors.length === 0, errors, options };
}

export function safeRedisOptions(input = {}) {
  const options = normalizeRedisOptions(input);
  const out = deepMerge(options);

  if (out.password) out.password = '[redacted]';
  if (out.url) out.url = '[redacted-url]';
  if (out.tls?.key) out.tls.key = '[redacted]';
  if (out.tls?.pfx) out.tls.pfx = '[redacted]';
  if (out.sentinel?.password) out.sentinel.password = '[redacted]';
  if (out.sentinel?.tls?.key) out.sentinel.tls.key = '[redacted]';

  return out;
}

export { COMPAT_PROFILE, ENTERPRISE_PROFILE };


export function deepFreeze(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || value instanceof ArrayBuffer || seen.has(value)) return value;
  seen.add(value);
  for (const item of Object.values(value)) deepFreeze(item, seen);
  return Object.freeze(value);
}

export class RedisConfiguration {
  constructor(input = {}) {
    this.value = deepFreeze(normalizeRedisOptions(input));
  }

  get profile() { return this.value.profile; }
  get driver() { return this.value.driver; }
  get endpoint() {
    return Object.freeze({
      host: this.value.host,
      port: this.value.port,
      path: this.value.path,
      tls: !!this.value.tls,
      database: this.value.database,
    });
  }
  safe() { return deepFreeze(safeRedisOptions(this.value)); }
  toJSON() { return this.safe(); }
  static validate(input) { return validateRedisOptions(input); }
}

export default RedisConfiguration;
~~~~

## Current Source — `src/redis/public/errors.js`

SHA-256: `343bf6bac2e41602ef800e6e33aa710ae421cce9df6190bb3dc35cb58f757c99`

~~~~js
'use strict';

/**
 * Base error for every public RawNode Redis failure.
 *
 * The delivery field answers the most important retry question:
 * - not_admitted: never entered a transport queue
 * - queued_offline: retained locally but not written
 * - not_written: rejected before any socket write
 * - possibly_written: bytes may have reached Redis
 * - reply_received: Redis replied (success or error)
 */
export class RawNodeRedisError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || 'RawNodeRedisError';
    this.code = options.code || 'REDIS_CLIENT_ERROR';
    this.command = options.command;
    this.pending = options.pending;
    this.fatal = options.fatal === true;
    this.delivery = options.delivery;
    this.ambiguous = options.ambiguous === true || options.delivery === 'possibly_written';
    this.retryable = options.retryable === true;
    this.details = options.details || null;
    this.status = options.status;
    this.node = options.node;
    this.slot = options.slot;
    this.routeHistory = options.routeHistory;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      command: this.command,
      fatal: this.fatal,
      delivery: this.delivery,
      ambiguous: this.ambiguous,
      retryable: this.retryable,
      status: this.status,
      node: this.node,
      slot: this.slot,
      details: this.details,
      routeHistory: this.routeHistory,
    };
  }
}

export class RedisConfigurationError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisConfigurationError', code: options.code || 'REDIS_CONFIG_INVALID' });
  }
}

export class RedisCommandError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisCommandError', code: options.code || 'REDIS_COMMAND_ERROR' });
  }
}

export class RedisCommandPolicyError extends RedisCommandError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisCommandPolicyError', code: options.code || 'REDIS_COMMAND_DENIED' });
  }
}

export class RedisTimeoutError extends RedisCommandError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisTimeoutError', code: options.code || 'REDIS_COMMAND_TIMEOUT' });
  }
}

export class RedisAbortError extends RedisCommandError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisAbortError', code: options.code || 'REDIS_COMMAND_ABORTED' });
  }
}

export class RedisDeliveryError extends RedisCommandError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      name: 'RedisDeliveryError',
      code: options.code || 'REDIS_DELIVERY_ERROR',
      ambiguous: options.ambiguous === true || options.delivery === 'possibly_written',
    });
  }
}

export class RedisTopologyError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisTopologyError', code: options.code || 'REDIS_TOPOLOGY_ERROR' });
  }
}

export class RedisPoolError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisPoolError', code: options.code || 'REDIS_POOL_ERROR' });
  }
}

export class RedisDoctorError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisDoctorError', code: options.code || 'REDIS_DOCTOR_ERROR' });
  }
}

export function wrapRedisError(error, options = {}) {
  if (error instanceof RawNodeRedisError) {
    if (options.delivery !== undefined && error.delivery === undefined) error.delivery = options.delivery;
    if (options.command !== undefined && error.command === undefined) error.command = options.command;
    if (options.retryable !== undefined && error.retryable === false) error.retryable = options.retryable === true;
    if (options.delivery === 'possibly_written') error.ambiguous = true;
    return error;
  }

  return new RawNodeRedisError(error?.message || String(error), {
    ...options,
    code: options.code || error?.code || 'REDIS_CLIENT_ERROR',
    cause: error,
  });
}

export function deliveryError(message, delivery, options = {}) {
  return new RedisDeliveryError(message, {
    ...options,
    delivery,
    ambiguous: delivery === 'possibly_written',
  });
}
~~~~

## Current Source — `src/redis/tests/unit/pubsub-ownership.test.js`

SHA-256: `a04da4dd7cddd1d945affd57023092b24c1733821cdb7d81f2d323488c1600ec`

~~~~js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RawNodeRedis } from '../../client.js';
import { FakeRedisServer } from '../../testing/FakeRedisServer.js';

async function setup(t, options = {}) {
  const server = new FakeRedisServer();
  await server.listen();
  t.after(() => server.close());
  const client = new RawNodeRedis({
    ...server.address(),
    autoConnect: false,
    lazyConnect: true,
    bootstrap: { setInfo: false },
    pubsub: { maxHandlerConcurrency: 2, maxBacklog: 4, ...options.pubsub },
    ...options,
  });
  await client.connectAsync();
  t.after(() => client.close({ drain: false }));
  return { server, client };
}

function nextTick() { return new Promise((resolve) => setTimeout(resolve, 20)); }

test('unsubscribing one handle does not remove other handlers on the same channel', async (t) => {
  const { client } = await setup(t);
  const first = [];
  const second = [];
  const a = client.subscribe('orders', (payload) => first.push(String(payload)));
  const b = client.subscribe('orders', (payload) => second.push(String(payload)));
  await Promise.all([a.ready(), b.ready()]);

  await client.publish('orders', 'one');
  await nextTick();
  assert.deepEqual(first, ['one']);
  assert.deepEqual(second, ['one']);

  await a.unsubscribe();
  assert.equal(client.pubsub.activeChannels.has('orders'), true);
  await client.publish('orders', 'two');
  await nextTick();
  assert.deepEqual(first, ['one']);
  assert.deepEqual(second, ['one', 'two']);

  await b.unsubscribe();
  assert.equal(client.pubsub.activeChannels.has('orders'), false);
});

test('subscription handles support pause, resume, JSON, pattern, and sharded delivery', async (t) => {
  const { client } = await setup(t, { protocol: 3, bootstrap: { hello: true, setInfo: false } });
  const messages = [];
  const patterns = [];
  const sharded = [];

  const regular = client.subscribeJSON('events', (value) => messages.push(value));
  const pattern = client.psubscribe('user:*', (value, channel) => patterns.push([String(value), channel]));
  const shard = client.ssubscribe('tenant:{1}', (value) => sharded.push(String(value)));
  await Promise.all([regular.ready(), pattern.ready(), shard.ready()]);

  regular.pause();
  await client.publish('events', JSON.stringify({ ignored: true }));
  await nextTick();
  assert.equal(messages.length, 0);

  regular.resume();
  await client.publish('events', JSON.stringify({ ok: true }));
  await client.publish('user:42', 'updated');
  await client.spublish('tenant:{1}', 'changed');
  await nextTick();

  assert.deepEqual(messages, [{ ok: true }]);
  assert.deepEqual(patterns, [['updated', 'user:42']]);
  assert.deepEqual(sharded, ['changed']);
});
~~~~

