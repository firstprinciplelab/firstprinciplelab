
**Wonderful. I want to push our `RawNodeRedis` client at `src/redis/client.js` to a truly advanced, production-grade, enterprise-grade level.**

I have updated, uploaded, and shared the latest RawNode Redis, events, cache, WebSocket, session, auth, config, provider, and framework source code. Please treat the uploaded source code as the source of truth, especially:

* `src/redis/client.js`
* `src/redis/core/connection.js`
* `src/redis/core/parser.js`
* `src/redis/core/encoders.js`
* `src/redis/utils/encoders.js`
* `src/redis/utils/queue.js`
* `src/redis/core/pubsub.js`
* `src/redis/utils/scripts.js`
* `src/redis/utils/streams.js`
* `src/redis/utils/json-pool.js`
* `src/redis/utils/json-worker.js`
* `src/redis/utils/json-stringify-pool.js`
* `src/redis/utils/json-stringify-worker.js`
* `src/redis/utils/crc16.js`
* `src/redis/skins/fluent/chain.js`
* `src/redis/skins/fluent/transaction.js`
* `src/redis/skins/ioredis/index.js`
* `src/redis/skins/ioredis/adapter.js`
* `src/redis/skins/cluster/index.js`
* `src/redis/skins/sentinel/index.js`
* `src/redis/index.js`
* `src/events/AdvancedEventDispatcher.js`
* `src/foundation/providers/EventServiceProvider.js`
* related cache, session, WebSocket, Live, editor, auth, config, and service-provider files that use Redis for storage, pub/sub, event bridges, sessions, queues, streams, locks, or realtime coordination

## Core Goal

Take `RawNodeRedis` far beyond a simple Redis client wrapper.

The goal is to make it a **world-class first-party Redis client engine** for RawNode:

* zero-dependency
* extremely fast
* fully non-blocking
* connection-safe
* reconnect-safe
* pending-queue-safe
* parser-safe
* pipeline-safe
* transaction-safe
* pub/sub-safe
* stream-ready
* script-ready
* cluster/sentinel-ready
* JSON offload-ready
* publisher-socket optimized
* optionally observable where advantageous
* production-grade
* enterprise-grade
* deeply aligned with RawNode’s performance-first philosophy

`RawNodeRedis` should become the clean orchestration layer that coordinates the lower-level Redis pieces without duplicating their responsibilities.

---

## Important Architectural Boundary

Please clearly separate responsibilities:

| Layer                        | Responsibility                                                                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RawNodeRedis` / `client.js` | High-level client API, pending queue coordination, command lifecycle, pub/sub integration, publisher socket, JSON offload policy, helper managers |
| `RedisConnection`            | TCP socket, reconnect, write batching, parser integration, backpressure, write-only mode                                                          |
| `encoders.js`                | RESP command encoding, pipeline encoding, publish encoding                                                                                        |
| `RespParser`                 | Redis protocol parsing only                                                                                                                       |
| `FastQueue`                  | pending command queue primitive                                                                                                                   |
| `PubSubManager`              | subscriptions and pub/sub message dispatch                                                                                                        |
| `ScriptManager`              | Lua script registry/loading/execution                                                                                                             |
| `StreamManager`              | Redis Streams / consumer groups                                                                                                                   |
| `TransactionChain`           | MULTI / EXEC transaction builder                                                                                                                  |
| `KeyMutationChain`           | fluent single-key command builder                                                                                                                 |
| `JsonStringifyPool`          | worker-thread JSON serialization offload                                                                                                          |
| `JsonParsePool`              | worker-thread JSON parse offload                                                                                                                  |
| cluster/sentinel skins       | topology, routing, failover                                                                                                                       |
| events provider              | app-level event dispatch and observability bridge                                                                                                 |

Do not turn `RawNodeRedis` into a monolith. It should orchestrate, validate, expose, and integrate.

---

## Preserve Existing Public Behavior

The current public API must continue working:

```js
const redis = new RawNodeRedis(options);

redis.on('ready', () => {});
redis.on('error', err => {});
redis.on('message', (...args) => {});

redis.connect();

const value = await redis.sendCommand(['GET', 'key']);
await redis.sendCommand(['SET', 'key', 'value']);

const tx = redis.multi();
await tx.set('a', '1').incr('counter').exec();

await redis.publish('events', 'hello');
await redis.publishJSON('events', { ok: true });

await redis.subscribe('events', handler);
await redis.subscribeJSON('events', handler);

await redis.quit();
```

Preserve:

* `RawNodeRedis` export
* constructor signature
* `connect()`
* `sendCommand(args)`
* pending queue behavior
* response event handling
* error event handling
* `multi()`
* `transaction()` / `tx()` if currently present
* `chain(key)`
* `pubsub`
* `scripts`
* `streams`
* publisher socket options
* JSON stringify offload options
* `publish()`
* `publishJSON()`
* `publishJSONRaw()`, if present
* `subscribe()` / `unsubscribe()`
* pub/sub event compatibility
* compatibility with `RedisConnection`
* compatibility with `FastQueue`
* compatibility with current Redis skins
* compatibility with `createClient()` / `#redis` exports

All improvements must be additive or backward-compatible unless fixing a clear bug.

---

## Critical Current-Code Review Requirements

Please inspect the actual uploaded source and diagnose these areas before proposing changes:

### 1. Pending Queue Safety

`RawNodeRedis` uses `FastQueue` as `pendingQueue`.

Verify:

* encoding happens before pending resolver is queued
* if encoding fails, no pending entry is leaked
* every normal command gets exactly one pending entry
* every Redis response resolves/rejects exactly one pending entry
* pipeline responses preserve reply ordering
* transaction `QUEUED` replies do not corrupt alignment
* pub/sub mode does not incorrectly consume normal pending replies
* disconnect/reconnect rejects pending commands safely

### 2. Publisher Socket Safety

The client has optional publisher mode with a write-only `RedisConnection` and a prebuilt `CLIENT REPLY OFF` command.

Verify:

* publisher socket is connected when needed
* `CLIENT REPLY OFF` is sent after every publisher reconnect if enabled
* publish commands use the publisher only when safe
* no pending queue entries are created for write-only publisher sends
* publish failures propagate appropriately
* fallback to main connection is clear and configurable
* write-only mode does not parse replies and does not leak buffers

### 3. JSON Stringify Offload

The client has `json.stringify` options and lazy `JsonStringifyPool`.

Verify:

* `publishJSON()` creates the pool lazily when enabled
* `publishJSON()` does not accidentally fall back to sync only because the pool is not yet created
* offload heuristics are cheap and do not stringify twice
* `stringifyToBuffer()` feeds `publish(channel, buffer)`
* buffer publish path reaches `encodePublishBuffer()`
* worker errors, overflow, and close behavior are handled safely
* `publishJSONRaw()` remains the fastest path for already-serialized JSON

### 4. Lifecycle and Cleanup

Verify:

* `quit()` / `disconnect()` / `close()` cleanup both main connection and publisher connection
* JSON worker pools are closed or destroyed
* pub/sub connections are cleaned up
* scripts/streams managers do not hold stale client state
* pending commands are rejected on fatal close
* no timers or worker threads are leaked

### 5. Observability Tradeoff

Since `RawNodeRedis` already extends `EventEmitter`, evaluate whether observability should use:

* existing client events
* optional metrics counters
* optional `AdvancedEventDispatcher` bridge
* optional logger hooks
* no extra overhead when disabled

Do not add heavy observability to the hot path unless it is clearly beneficial.

---

## Major Objectives

### 1. Production-Grade Client Lifecycle

Make the high-level client lifecycle explicit and safe.

Support:

```js
redis.status;
redis.isReady();
redis.isConnecting();
redis.isClosed();

redis.connect();
await redis.connectAsync();

await redis.close();
await redis.quit();
redis.disconnect();
redis.destroy();
```

Coordinate:

* main connection
* publisher connection
* pub/sub manager
* JSON stringify pool
* pending queue
* stream consumers
* script manager state
* reconnect events
* error propagation

Rules:

* `connect()` should preserve current behavior.
* if `connect()` currently returns `this`, keep it.
* add `connectAsync()` if a Promise-based connect is needed.
* `quit()` should prefer graceful Redis `QUIT` where safe.
* `destroy()` should be hard close.
* repeated close/destroy must be idempotent.

---

### 2. Command Execution Excellence

Upgrade `sendCommand(args)` into a production-grade command lifecycle while preserving compatibility.

Requirements:

* validate command array
* encode before pending queue mutation
* support `Buffer[]` scatter/gather encoded writes
* support per-command timeout if safe
* support `AbortSignal` if safe
* support command metadata for observability
* preserve return shape
* preserve pending reply alignment
* reject immediately when closed if fail-fast is configured
* avoid unhandled promise rejections
* avoid leaking pending entries on write failure
* handle Redis error replies cleanly
* distinguish local client errors from Redis server errors

Desired optional API:

```js
await redis.sendCommand(['SET', 'k', 'v'], {
  timeoutMs: 5000,
  signal,
  commandName: 'SET',
  routeKey: 'k',
});
```

Backward compatibility must remain:

```js
await redis.sendCommand(['GET', 'k']);
```

---

### 3. Pipeline and Batch Execution

Make pipeline execution first-class and safe.

Support:

```js
await redis.pipeline([
  ['SET', 'a', '1'],
  ['GET', 'a'],
  ['DEL', 'a'],
]);
```

Or:

```js
const pipe = redis.pipeline();
pipe.set('a', '1');
pipe.get('a');
const results = await pipe.exec();
```

Requirements:

* encode all commands before queuing pending resolvers
* fail fast if encoding fails
* preserve reply ordering
* reject all pending pipeline commands if the socket drops
* support detailed result mode
* support per-pipeline timeout if safe
* support no unnecessary `Buffer.concat()`
* integrate with `encodePipeline()`
* avoid event-loop blocking on massive pipelines where practical

Do not corrupt `FastQueue` alignment.

---

### 4. High-Level Convenience Commands

Add or improve ergonomic command helpers without sacrificing raw command power.

Common helpers:

```js
redis.get(key);
redis.set(key, value, ...args);
redis.del(...keys);
redis.exists(...keys);
redis.expire(key, seconds);
redis.ttl(key);
redis.incr(key);
redis.incrBy(key, amount);
redis.hget(key, field);
redis.hset(key, fieldOrObject, value);
redis.hgetall(key);
redis.lpush(key, ...values);
redis.rpop(key);
redis.sadd(key, ...members);
redis.zadd(key, score, member);
```

Rules:

* keep `sendCommand()` as the source of truth
* avoid implementing hundreds of commands manually unless there is a clean pattern
* keep helpers minimal, high-value, and ioredis-familiar
* ensure helper return values match Redis semantics
* maintain compatibility with `IoRedisAdapter`

---

### 5. Pub/Sub Integration

Improve client-level pub/sub behavior while keeping `PubSubManager` focused.

Support:

```js
await redis.subscribe('events', handler);
await redis.unsubscribe('events', handler);
await redis.psubscribe('events:*', handler);
await redis.punsubscribe('events:*', handler);

await redis.subscribeJSON('events', handler);
await redis.psubscribeJSON('events:*', handler);
```

Requirements:

* dedicated pub/sub connection if needed
* no mixing normal commands on subscribed connections unless Redis allows it safely
* JSON parse offload integration if available
* handler errors isolated
* unsubscribe cleanup
* message metrics
* no listener leaks
* bridge compatibility with RawNode events and WebSocket adapters
* clear behavior under reconnect

---

### 6. Publisher Socket and `CLIENT REPLY OFF`

Make publisher optimization enterprise-grade.

Options:

```js
const redis = new RawNodeRedis({
  publisher: {
    enabled: true,
    useForPublish: true,
    replyOff: true,
    writeOnly: true,
    maxOfflineQueue: 100_000,
  }
});
```

Requirements:

* `CLIENT REPLY OFF` handshake after publisher connect/reconnect
* optional `CLIENT SETNAME` for publisher connection
* fallback behavior if `CLIENT REPLY OFF` fails
* metrics for publisher writes
* backpressure handling through `RedisConnection`
* publish-only no-pending-queue path
* graceful publisher shutdown
* no response parser allocations in write-only mode

Be honest about semantics: write-only publishing prioritizes throughput and may not provide command-level acknowledgement unless configured otherwise.

---

### 7. JSON Publishing and Offload

Make JSON publish paths explicit, fast, and safe.

Desired APIs:

```js
await redis.publishJSON('events', { type: 'user.created', userId: 1 });

await redis.publishJSONRaw('events', '{"already":"stringified"}');

await redis.publishBuffer('events', Buffer.from('payload'));
```

Requirements:

* sync stringify for small payloads
* worker stringify for large payloads when enabled
* `stringifyToBuffer()` for high-throughput publish path
* `encodePublishBuffer()` integration
* overflow policy documented
* worker pool lifecycle cleanup
* malformed/circular/BigInt behavior documented
* optional serialization policy delegated to worker options
* no double stringification
* no blocking fallback unless configured

---

### 8. Transaction, Fluent Chain, Scripts, and Streams Integration

Coordinate the high-level modules cleanly.

Ensure:

* `redis.multi()` returns `TransactionChain`
* `redis.transaction()` / `redis.tx()` aliases are clean if present
* `redis.chain(key)` returns `KeyMutationChain`
* `redis.scripts` is initialized once and uses this client safely
* `redis.streams` is initialized once and can emit or forward observability if configured
* managers do not duplicate connection logic
* managers can access `sendCommand()` safely
* closing the client cleans up long-running managers where applicable

Do not move `TransactionChain`, `ScriptManager`, `StreamManager`, or `KeyMutationChain` logic into `client.js`.

---

### 9. Cluster and Sentinel Readiness

Review how cluster and sentinel skins extend `RawNodeRedis`.

Requirements:

* do not break subclassing
* keep protected/internal methods stable where skins depend on them
* clear route-key metadata for cluster routing
* script/transaction same-slot support through helper layers
* reconnect/failover safe pending rejection
* sentinel failover should not leak temp clients
* cluster MOVED/ASK handling belongs in cluster skin, not base client
* base client should expose enough hooks for skins without becoming cluster-specific

---

### 10. Optional Observability

Make `RawNodeRedis` fully observable **only if advantageous**.

Since the client already extends `EventEmitter`, prefer low-overhead events and optional metrics.

Possible events:

```js
redis.on('ready', info => {});
redis.on('close', info => {});
redis.on('reconnecting', info => {});
redis.on('command:start', info => {});
redis.on('command:success', info => {});
redis.on('command:error', info => {});
redis.on('pipeline:start', info => {});
redis.on('pipeline:success', info => {});
redis.on('pipeline:error', info => {});
redis.on('publish', info => {});
redis.on('pubsub:message', info => {});
redis.on('pending:overflow', info => {});
redis.on('json:stringify:offload', info => {});
redis.on('publisher:ready', info => {});
redis.on('publisher:error', info => {});
```

Metrics APIs:

```js
redis.metrics();
redis.snapshot();
redis.health();
redis.resetMetrics();
```

Example metrics:

```js
{
  status,
  ready,
  commandsSent,
  commandsResolved,
  commandsRejected,
  redisErrors,
  localErrors,
  pending,
  maxPendingSeen,
  pipelines,
  pipelineCommands,
  publishes,
  publishBytes,
  publisherWrites,
  pubsubMessages,
  jsonStringifyOffloads,
  jsonStringifySyncFallbacks,
  reconnects,
  disconnects,
  uptimeMs,
}
```

Rules:

* no full command values in events by default
* redact values unless explicitly disabled
* listener errors must never crash command execution
* metrics must be optional or extremely cheap
* integrate optionally with RawNode `events` dispatcher if provided
* do not dispatch app-level events for every command by default in high-throughput production

---

### 11. Structured Error Model

Create clear client-side errors.

Suggested type:

```js
class RawNodeRedisError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'RawNodeRedisError';
    this.code = options.code;
    this.command = options.command;
    this.pending = options.pending;
    this.fatal = options.fatal === true;
    this.cause = options.cause;
  }
}
```

Suggested codes:

* `REDIS_CLIENT_CLOSED`
* `REDIS_CLIENT_NOT_READY`
* `REDIS_COMMAND_INVALID`
* `REDIS_COMMAND_ENCODE_FAILED`
* `REDIS_COMMAND_WRITE_FAILED`
* `REDIS_COMMAND_TIMEOUT`
* `REDIS_COMMAND_ABORTED`
* `REDIS_PENDING_QUEUE_OVERFLOW`
* `REDIS_PENDING_QUEUE_UNDERFLOW`
* `REDIS_RESPONSE_WITHOUT_PENDING`
* `REDIS_PUBLISHER_NOT_READY`
* `REDIS_JSON_STRINGIFY_FAILED`
* `REDIS_PUBSUB_ERROR`
* `REDIS_QUIT_FAILED`

Do not replace Redis server errors with generic errors; preserve useful Redis error messages and metadata.

---

## Required Output Structure

Please structure the response exactly like this:

1. **Architectural Diagnosis**

   * What `RawNodeRedis` already does well
   * What is missing for enterprise production use
   * Current command lifecycle risks
   * Current pending queue risks
   * Current pipeline risks
   * Current transaction integration risks
   * Current publisher socket risks
   * Current JSON offload risks
   * Current pub/sub risks
   * Current lifecycle/cleanup risks
   * Current observability tradeoffs
   * What must remain backward-compatible

2. **Target Architecture**

   * client lifecycle layer
   * command execution layer
   * pending queue layer
   * response dispatch layer
   * pipeline layer
   * publisher socket layer
   * pub/sub integration layer
   * JSON offload policy layer
   * helper manager layer
   * optional observability layer
   * RawNode framework integration layer
   * cluster/sentinel extension layer

3. **Design Principles**

   * zero dependencies
   * no npm packages
   * no external Redis client
   * no ioredis dependency
   * no node-redis dependency
   * preserve current public API
   * preserve `sendCommand`
   * preserve `pendingQueue`
   * preserve `multi`
   * preserve `chain`
   * preserve `scripts`
   * preserve `streams`
   * preserve pub/sub behavior
   * preserve publisher socket behavior
   * preserve JSON stringify offload behavior
   * keep hot paths extremely fast
   * encode before queueing pending resolvers
   * no pending queue corruption
   * no unbounded memory
   * no listener overhead unless observability is enabled
   * no value leakage in logs/events
   * no undeclared helpers
   * no undeclared properties
   * no pseudocode
   * source-first implementation

4. **Implementation Plan**

   * phased but concrete
   * what belongs in `src/redis/client.js`
   * what belongs in `src/redis/core/connection.js`
   * what belongs in `src/redis/core/pubsub.js`
   * what belongs in `src/redis/utils/encoders.js`
   * what belongs in `src/redis/utils/queue.js`
   * what belongs in `src/redis/utils/json-stringify-pool.js`
   * what belongs in helper managers
   * what belongs in cluster/sentinel skins
   * what should remain untouched
   * how to preserve backward compatibility
   * how to validate with current RawNodeRedis usage

5. **Code Changes**

   * use exact Anchor / Change / Payload patches
   * no line numbers
   * no vague suggestions
   * no pseudocode
   * include all imports
   * include all helper classes/functions before use
   * preserve existing behavior
   * modern ESM only

6. **RawNodeRedis API Contract**

   * constructor options
   * public properties
   * public methods
   * lifecycle methods
   * `sendCommand`
   * `pipeline`
   * `multi` / `transaction` / `tx`
   * `chain`
   * `scripts`
   * `streams`
   * `publish`
   * `publishJSON`
   * `publishJSONRaw`
   * `subscribe` / `unsubscribe`
   * metrics/snapshot/health if added
   * backward-compatible usage

7. **Command Lifecycle Contract**

   * validation behavior
   * encoding behavior
   * pending queue behavior
   * write behavior
   * response mapping behavior
   * Redis error behavior
   * local error behavior
   * disconnect behavior
   * timeout/cancellation behavior
   * pending underflow behavior
   * failure propagation

8. **Pipeline and Transaction Contract**

   * pipeline encoding
   * pipeline pending queue alignment
   * pipeline failure behavior
   * transaction `MULTI` behavior
   * transaction `QUEUED` behavior
   * transaction `EXEC` behavior
   * transaction abort behavior
   * `TransactionChain` integration
   * what belongs outside `client.js`

9. **Publisher and Pub/Sub Contract**

   * publisher connection behavior
   * `CLIENT REPLY OFF` behavior
   * publisher reconnect behavior
   * main connection publish behavior
   * write-only publish semantics
   * pub/sub subscribe behavior
   * JSON subscribe behavior
   * handler error isolation
   * reconnect behavior
   * cleanup behavior

10. **JSON Offload Contract**

* offload decision policy
* sync stringify behavior
* worker stringify behavior
* buffer output behavior
* overflow behavior
* worker failure behavior
* lazy pool creation
* close/destroy behavior
* `encodePublishBuffer()` integration
* production recommendations

11. **Observability Contract**

* whether full observability is advantageous
* client EventEmitter events
* optional RawNode events dispatcher bridge
* metrics fields
* snapshot shape
* health shape
* redaction policy
* listener error isolation
* overhead expectations
* production recommendations

12. **Cluster and Sentinel Contract**

* base client responsibilities
* subclassing contract
* route-key metadata
* pending rejection on failover
* sentinel temporary-client cleanup
* cluster routing boundaries
* script/transaction same-slot boundaries
* what must not be moved into base client

13. **RawNode Framework Integration**

* `#redis` import compatibility
* `createClient()` compatibility
* cache module usage
* session invalidation usage
* events bridge usage
* WebSocket Redis adapter usage
* Live/editor realtime usage
* service provider usage
* logger/config/events integration

14. **Usage Examples**

* existing usage preserved
* basic commands
* pipeline
* transaction
* fluent chain
* publish
* publishJSON
* write-only publisher mode
* subscribe
* subscribeJSON
* scripts
* streams
* metrics/health if implemented
* graceful shutdown

15. **Testing Strategy**

* constructor tests
* connect/disconnect tests
* sendCommand tests
* encoding failure tests
* pending queue tests
* response mapping tests
* Redis error tests
* disconnect pending rejection tests
* pipeline tests
* transaction alignment tests
* publisher socket tests
* `CLIENT REPLY OFF` tests
* publish tests
* publishJSON tests
* JSON worker pool tests
* pub/sub tests
* subscribeJSON tests
* script manager integration tests
* stream manager integration tests
* cluster/sentinel subclass compatibility tests
* metrics/observability tests
* no-leak tests
* backward compatibility tests

16. **Benchmarking Plan**

* raw `sendCommand()` throughput
* SET/GET latency
* pipeline throughput
* pending queue overhead
* parser/response dispatch overhead
* publish throughput on main connection
* publish throughput on write-only publisher
* publishJSON small payloads
* publishJSON large payloads with worker offload
* sync vs worker stringify
* observability disabled vs enabled
* memory under massive pipelines
* comparison against current RawNodeRedis
* comparison against common Redis client strategies

17. **Final Production Checklist**

* what must be true before calling `RawNodeRedis` enterprise-ready

---

## Required Code Modification Format

For every code change, use this exact format:

**File**: `src/redis/client.js`

**Anchor**: Locate this exact block:

```js
// existing code here
```

**Change**: Replace it with / Insert before it / Insert after it

**Payload**:

```js
// production-ready code here
```

If connection integration changes are required, use:

**File**: `src/redis/core/connection.js`

**Anchor**: Locate this exact block:

```js
// existing code here
```

**Change**: Replace it with / Insert before it / Insert after it

**Payload**:

```js
// production-ready code here
```

If pub/sub integration changes are required, use:

**File**: `src/redis/core/pubsub.js`

**Anchor**: Locate this exact block:

```js
// existing code here
```

**Change**: Replace it with / Insert before it / Insert after it

**Payload**:

```js
// production-ready code here
```

If encoder integration changes are required, use:

**File**: `src/redis/utils/encoders.js`

**Anchor**: Locate this exact block:

```js
// existing code here
```

**Change**: Replace it with / Insert before it / Insert after it

**Payload**:

```js
// production-ready code here
```

If queue integration changes are required, use:

**File**: `src/redis/utils/queue.js`

**Anchor**: Locate this exact block:

```js
// existing code here
```

**Change**: Replace it with / Insert before it / Insert after it

**Payload**:

```js
// production-ready code here
```

If JSON stringify pool integration changes are required, use:

**File**: `src/redis/utils/json-stringify-pool.js`

**Anchor**: Locate this exact block:

```js
// existing code here
```

**Change**: Replace it with / Insert before it / Insert after it

**Payload**:

```js
// production-ready code here
```

If framework events integration changes are required, use:

**File**: `src/events/AdvancedEventDispatcher.js`

**Anchor**: Locate this exact block:

```js
// existing code here
```

**Change**: Replace it with / Insert before it / Insert after it

**Payload**:

```js
// production-ready code here
```

Do not use line numbers.

Do not provide incomplete fragments unless they are explicitly anchored and copy-ready.

---

## Non-Negotiables

* No third-party dependencies
* No npm packages
* No external Redis client
* No ioredis dependency
* No node-redis dependency
* Preserve `RawNodeRedis`
* Preserve constructor compatibility
* Preserve `sendCommand(args)`
* Preserve `connect()`
* Preserve `pendingQueue`
* Preserve `FastQueue` integration
* Preserve `RedisConnection` integration
* Preserve `PubSubManager` integration
* Preserve `ScriptManager` integration
* Preserve `StreamManager` integration
* Preserve `TransactionChain` integration
* Preserve `KeyMutationChain` integration
* Preserve JSON stringify offload configuration
* Preserve publisher socket configuration
* Preserve pub/sub compatibility
* Preserve pending queue safety
* Preserve pipeline reply ordering
* Preserve transaction reply alignment
* Do not queue pending resolvers before successful encoding
* Do not silently drop pending commands
* Do not leak command values in logs, metrics, or events
* Do not add EventEmitter overhead beyond the existing client unless observability is explicitly enabled or clearly worth it
* No undeclared helpers
* No undeclared properties
* No pseudocode
* Keep the common command hot path extremely fast
* Keep RawNodeRedis as the orchestrator, not a monolith

---

## Desired Final Outcome

The final result should make `src/redis/client.js` feel like a serious first-party RawNode Redis client engine:

* fast
* clean
* safe
* pending-queue correct
* pipeline-safe
* transaction-safe
* pub/sub-safe
* publisher-optimized
* JSON-offload aware
* lifecycle-safe
* reconnect-aware
* observable when useful
* health-checkable
* cluster/sentinel extensible
* cache/session/events/WebSocket ready
* backward-compatible
* production-grade
* enterprise-ready
* zero-dependency
* deeply aligned with RawNode Redis’s performance-first philosophy

Please be highly creative, but remain precise, source-first, implementation-focused, and brutally honest about what belongs in `RawNodeRedis` versus what belongs in `RedisConnection`, `RespParser`, encoders, `FastQueue`, `PubSubManager`, `ScriptManager`, `StreamManager`, transaction/fluent skins, cluster/sentinel skins, worker pools, or higher-level framework modules.
