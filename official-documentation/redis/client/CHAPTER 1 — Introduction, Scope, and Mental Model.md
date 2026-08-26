# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 1 — Introduction, Scope, and Mental Model**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/index.js`, `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/core/parser.js`, `src/redis/core/pubsub.js`, `src/redis/core/encoders.js`, `src/redis/utils/encoders.js`, `src/redis/dispatch/CommandEnvelope.js`, `src/redis/dispatch/CommandTicket.js`, `src/redis/dispatch/WireReplyQueue.js`, `src/redis/protocol/ProtocolDemultiplexer.js`, `src/redis/commands/methods.js`, `src/redis/public/errors.js`, `src/redis/skins/ioredis/adapter.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Introduction**

`src/redis/client.js` defines RawNode Redis’s high-level standalone client orchestration layer. It turns application-facing Redis operations into validated, encoded, transport-owned commands; correlates normal replies with command Promises; separates RESP push frames from command replies; coordinates pipelines, transactions, publishing, Pub/Sub, feature managers, dedicated connection roles, observability, and shutdown; and exposes the `RawNodeRedis` and `RawNodeRedisError` package APIs.

The module does **not** implement the TCP transport, RESP parser, canonical command encoder, topology routing, transaction internals, stream processing, or Pub/Sub state machine itself. It constructs or delegates to the modules that own those responsibilities.

---

# **2. What Problem Does `client.js` Solve?**

Using Redis from Node.js requires more than opening a socket and writing a command. A high-level client must preserve the relationship between application calls, transport admission, socket writes, parser frames, and eventual Promise settlement.

## **2.1 Challenge 1 — A Redis socket is an ordered byte stream, not a Promise API**

`RedisConnection` can admit and write encoded data, but application code expects an operation such as:

```js
const value = await redis.sendCommand(['GET', 'account:42']);
```

The client must create a Promise owner for the command, track its transport state, and settle it when the corresponding Redis reply arrives.

`RawNodeRedis` addresses this through:

* `CommandTicket` for caller and wire completion.
* `CommandEnvelope` for atomic transport admission.
* `WireReplyQueue` for committed command ordering.
* Client-side response handling that resolves or rejects the next ticket.

## **2.2 Challenge 2 — Offline queues and write batching can break naïve reply correlation**

A command may be accepted while the connection is not ready and retained in the connection’s offline queue. Another command may later be admitted to an active socket batch.

If the client inserted every accepted command into the reply FIFO immediately, an offline command that had not reached the socket stream could incorrectly consume another command’s reply.

The current implementation avoids that problem by adding tickets to `pendingQueue` only from the envelope’s commit callback. `RedisConnection` commits an envelope immediately before beginning its socket write.

```txt
Accepted into offline queue
          │
          └──► not yet in pendingQueue

Committed for socket writing
          │
          └──► ticket enters pendingQueue
```

## **2.3 Challenge 3 — RESP push frames share the connection but are not command replies**

Under RESP3, the parser can produce push frames such as:

* Client-tracking invalidations.
* Pub/Sub messages and subscription acknowledgements.
* Other server push data.

Those frames must not remove a normal command ticket from the reply FIFO.

`RawNodeRedis` routes every parser frame through `ProtocolDemultiplexer` before calling `pendingQueue.shift()`.

> **Critical invariant**
>
> A frame classified as a push does not consume a pending command ticket.

## **2.4 Challenge 4 — Caller completion and wire completion are different events**

A command can time out or be aborted after it has already been committed to the socket stream.

In that case:

* The caller’s Promise is rejected.
* Redis may still process the command.
* The eventual wire reply must still occupy its original FIFO position.
* Removing the ticket early would misalign every later reply.

The ticket therefore remains as a timeout or abort tombstone until its wire reply is consumed or the connection is reset.

A timeout is **not** Redis command cancellation.

## **2.5 Challenge 5 — Different workloads require different connection ownership**

Some Redis workloads should not share the main command connection:

* Blocking commands can occupy a connection.
* Pub/Sub uses subscription-oriented connection state.
* Transactions require connection affinity.
* A reply-disabled publisher has different acknowledgement semantics.
* Monitoring and other role-specific work may require dedicated clients.

The client coordinates these workloads through:

* Optional role-based `ConnectionPool` instances.
* A constructor-owned `PubSubManager`.
* An optional dedicated publisher connection.
* Duplicate clients with selected features disabled.
* Transaction and fluent key-chain objects.

## **2.6 Challenge 6 — A production client owns more than a socket**

The client can coordinate:

* Main and publisher connections.
* Subscription connections.
* Role pools and duplicate clients.
* Pending command tickets.
* Stream consumers.
* A tracking cache.
* Redis Function state.
* A JSON stringify worker pool.
* Metrics, diagnostics, and health state.
* Timers used for command timeouts and tombstone pressure.

Without a central lifecycle owner, these resources can outlive the operation that created them or keep the Node.js process active.

`RawNodeRedis` provides explicit `drain()`, `close()`, `quit()`, `disconnect()`, and `destroy()` paths for these different shutdown requirements.

## **2.7 How the module addresses these concerns**

| Concern                                   | Source-backed client mechanism                                        |
| ----------------------------------------- | --------------------------------------------------------------------- |
| Per-command Promise ownership             | One `CommandTicket` per command                                       |
| Atomic command or pipeline admission      | `CommandEnvelope` with `atomic: true`                                 |
| Wire-order reply matching                 | `WireReplyQueue`                                                      |
| Offline commands taking another reply     | Tickets enter the FIFO only on envelope commit                        |
| RESP push/reply separation                | `ProtocolDemultiplexer`                                               |
| Timeout and abort ambiguity               | Delivery metadata and committed-ticket tombstones                     |
| Blocking command isolation                | Optional automatic `blocking` role routing                            |
| Pub/Sub ownership                         | Constructor-owned `PubSubManager` with lazy subscription connections  |
| High-throughput reply-disabled publishing | Optional publisher `RedisConnection`                                  |
| Connection-affine transactions            | `TransactionChain`                                                    |
| Role-specific clients                     | Lazily constructed `ConnectionPool` objects                           |
| Operational inspection                    | Metrics, pressure, snapshot, diagnostics, Prometheus, and health APIs |
| Resource cleanup                          | Graceful and hard shutdown methods with different guarantees          |

---

# **3. Documentation Set**

This documentation is organized into the following chapters:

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

---

# **4. Why Use a Dedicated Client-Orchestration Layer?**

The current implementation establishes a separation between application semantics and lower-level Redis mechanics.

| Layer                         | Confirmed responsibility                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------- |
| `RawNodeRedis`                | Application-facing command lifecycle, pending-reply ownership, delegation, metrics, and cleanup          |
| `RedisConnection`             | Socket lifecycle, bootstrap, offline admission, write batching, backpressure, reconnect, and parser feed |
| `src/redis/core/encoders.js`  | Canonical RESP command, pipeline, and optimized publish encoding                                         |
| `src/redis/utils/encoders.js` | Compatibility re-export of the canonical encoder API                                                     |
| `RespParser`                  | RESP2/RESP3 frame parsing and reply shaping                                                              |
| `CommandEnvelope`             | Transport-admission unit containing encoded chunks and tickets                                           |
| `CommandTicket`               | Caller Promise, timeout, abort, delivery state, and wire settlement                                      |
| `WireReplyQueue`              | FIFO of committed commands awaiting wire replies                                                         |
| `ProtocolDemultiplexer`       | Classification of ordinary replies, attributes, and push frames                                          |
| `PubSubManager`               | Subscription records, subscription connections, acknowledgements, handlers, and JSON message handling    |
| Feature managers              | Scripts, Functions, Streams, distributed primitives, and higher-level stream facilities                  |
| `ConnectionPool`              | Dedicated role-client acquisition and lifecycle                                                          |

Applications that use `RawNodeRedis` do not need to reproduce those ownership rules manually.

Using `RedisConnection` directly would require the caller to provide its own:

* Command-to-Promise correlation.
* Reply FIFO.
* Push-frame routing.
* Timeout and late-reply handling.
* Pipeline ticket management.
* Manager integration.
* Client-level cleanup coordination.

---

# **5. Relationship to the RawNode Redis Package**

`RawNodeRedis` is package-public, but it is not the package root’s default export.

```txt
rawnode-redis
│
├─ default export: createClient
│      ├─ standalone ─► IoRedisAdapter extends RawNodeRedis
│      ├─ cluster    ─► RedisCluster
│      └─ sentinel   ─► RedisSentinel
│
├─ named export: RawNodeRedis
├─ named export: RawNodeRedisError
│
└─ rawnode-redis/client
       ├─ default export: RawNodeRedis
       ├─ named export: RawNodeRedis
       └─ named export: RawNodeRedisError
```

The standalone factory path returns `IoRedisAdapter`. The current adapter extends `RawNodeRedis` and adds no duplicate command implementation. Generated command methods are installed on `RawNodeRedis.prototype`, so they are inherited by the adapter.

## **5.1 Topology-neutral construction**

Use the root factory when configuration may select standalone, Cluster, or Sentinel behavior:

```js
import createClient from 'rawnode-redis';

const redis = createClient({
  driver: 'standalone',
});
```

## **5.2 Direct class construction**

Use the named package export when the exact standalone orchestration class is required:

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis();
```

The equivalent client-subpath import is:

```js
import RawNodeRedis from 'rawnode-redis/client';
```

---

# **6. Source-Backed Design Principles**

These are implementation characteristics established by executable code, not general Redis guarantees.

## **6.1 Commit before correlation**

A ticket enters `pendingQueue` only when its envelope commits for socket writing.

This keeps transport admission order aligned with Redis reply order.

## **6.2 Demultiplex before dequeue**

Every application frame is routed through `ProtocolDemultiplexer` before a pending ticket is shifted.

Push frames therefore remain outside the normal command-reply FIFO.

## **6.3 Preserve wire order after caller timeout**

Timeout and abort settle the caller independently from the wire. A committed ticket remains available to consume its late reply.

## **6.4 Separate connection roles**

The implementation provides separate ownership paths for:

* Main commands.
* Pub/Sub.
* Optional publish-only traffic.
* Blocking commands.
* Transactions.
* Monitoring.
* User-requested role pools.

Role separation is conditional on configuration and API use.

## **6.5 Normalize configuration before allocating resources**

The first constructor operation is:

```js
options = normalizeRedisOptions(options);
```

Every subsequent constructor decision uses the normalized object stored as `this.options`.

## **6.6 Centralize lifecycle ownership**

The client coordinates shutdown across its pending commands, stream manager, Pub/Sub manager, role pools, tracking cache, Function manager, JSON stringify pool, optional publisher, and main connection.

The graceful and hard paths intentionally have different behavior.

## **6.7 Install ordinary command methods once**

`installCommandMethods(RawNodeRedis)` runs at module evaluation time. Ordinary generated command methods therefore live on the class prototype rather than being synthesized by a per-command Proxy.

The fluent pipeline builder is a separate public-by-return Proxy.

## **6.8 Expose operational state without claiming server guarantees**

`capabilities()`, `pressure()`, `metrics()`, `snapshot()`, and `health()` report client configuration and local runtime state. They do not independently prove Redis server support, permissions, topology health, or command success.

---

# **7. Who Should Use `RawNodeRedis`?**

Use `RawNodeRedis` directly when an application needs a standalone client and one or more of the following:

* Raw command arrays through `sendCommand()`.
* Generated Redis convenience methods.
* Direct or fluent pipelines.
* Connection-affine transactions.
* Fluent key mutation chains.
* Normal, Buffer, JSON, or sharded publishing.
* Channel, pattern, JSON, or sharded subscriptions.
* Dedicated blocking, transaction, monitor, publisher, or subscriber clients.
* Script, Function, Stream, primitive, or enterprise-stream managers.
* Namespace and codec wrappers.
* Client-tracking cache integration.
* Per-command timeouts and `AbortSignal`.
* Delivery and ambiguity metadata for command failures.
* Metrics, diagnostics, pressure, snapshots, Prometheus output, and health data.
* Explicit graceful or hard shutdown ownership.

`RawNodeRedis` is also the implementation base inherited by the package’s standalone ioredis-style adapter.

---

# **8. When Not to Use It Directly**

| Requirement                                                | Use instead                                  | Reason                                                                                |
| ---------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------- |
| Select standalone, Cluster, or Sentinel from configuration | `createClient()` from `rawnode-redis`        | The package factory owns topology selection                                           |
| Redis Cluster slot routing                                 | `RedisCluster` or the cluster factory path   | Base `RawNodeRedis` performs no slot calculation or node routing                      |
| Redis Sentinel discovery and failover                      | `RedisSentinel` or the Sentinel factory path | Base `RawNodeRedis` does not discover or follow Sentinel masters                      |
| Own only a TCP/TLS Redis transport                         | `RedisConnection`                            | `RawNodeRedis` adds tickets, reply correlation, managers, and lifecycle orchestration |
| Encode commands without creating a client                  | Exports from `src/redis/core/encoders.js`    | Encoding is a separate responsibility                                                 |
| Use the compatibility encoder path                         | Exports from `src/redis/utils/encoders.js`   | That file re-exports the canonical encoder and contains no encoder implementation     |
| Directly manipulate reply tickets or FIFO state            | Do not use `pendingQueue` or `_` members     | These are internal protocol-ownership mechanisms                                      |
| Browser-side Redis access                                  | Not this package surface                     | The implementation is ESM for Node.js and uses Node networking/runtime APIs           |

> **Standalone routing boundary**
>
> `sendCommandToKey(_key, args, options)` ignores `_key` and delegates to `sendCommand(args, options)`. It is a topology integration hook, not a Cluster routing implementation.

---

# **9. Module Identity and Exports**

## **9.1 Export matrix**

| Export              | Kind                                        | Classification                       | Purpose                                                               | Stability |
| ------------------- | ------------------------------------------- | ------------------------------------ | --------------------------------------------------------------------- | --------- |
| `RawNodeRedis`      | Class extending `EventEmitter`              | Package-public export                | High-level standalone Redis client orchestration                      | Public    |
| `RawNodeRedisError` | Class extending the public base Redis error | Package-public export                | Client-oriented error type with additional command-correlation fields | Public    |
| `default`           | `RawNodeRedis`                              | Package-public client-subpath export | Default class export from `rawnode-redis/client`                      | Public    |

## **9.2 `RawNodeRedisError`**

The module’s error class extends the base error exported by `src/redis/public/errors.js`.

Its constructor:

```js
new RawNodeRedisError(message, options?)
```

It:

* Forces `name` to `RawNodeRedisError`.
* Uses `REDIS_CLIENT_ERROR` when `options.code` is absent.
* Passes the remaining options to the public base error.
* Explicitly adds:

  * `pending`
  * `retryClass`
  * `ticketId`

The inherited base error also carries source-proven fields such as `command`, `fatal`, `delivery`, `ambiguous`, `retryable`, `details`, `status`, `node`, and `slot`. Detailed error behavior is covered later in this documentation set.

## **9.3 Import distinction**

```js
// Package-root default: topology-neutral factory
import createClient from 'rawnode-redis';

// Package-root named class
import { RawNodeRedis } from 'rawnode-redis';

// Client-subpath default class
import RawNodeRedisClient from 'rawnode-redis/client';
```

These imports are not interchangeable: the package-root default is `createClient`, while the client-subpath default is the `RawNodeRedis` class.

---

# **10. Where `RawNodeRedis` Sits in the Stack**

```txt
Application
    │
    ├─► createClient(...)                  topology-neutral factory
    │       ├─► IoRedisAdapter             standalone
    │       ├─► RedisCluster               Cluster
    │       └─► RedisSentinel              Sentinel
    │
    └─► new RawNodeRedis(...)              direct standalone class
                    │
                    ├─► sendCommand / generated methods
                    ├─► pipelines
                    ├─► transactions and key chains
                    ├─► publishing and Pub/Sub delegation
                    ├─► scripts / Functions / Streams / primitives
                    ├─► role pools / duplicates / wrappers
                    ├─► metrics / diagnostics / health
                    │
                    ├─► Main RedisConnection
                    │       ├─► canonical RESP encoder
                    │       ├─► offline admission queue
                    │       ├─► write batching and backpressure
                    │       ├─► TCP or TLS socket
                    │       └─► RESP parser
                    │
                    ├─► Optional publisher RedisConnection
                    ├─► PubSubManager-owned connection(s)
                    ├─► Lazily created role-client pools
                    └─► Lazily created JSON stringify worker pool
```

The class is the boundary at which lower-level transport events become application-facing Promise, event, manager, and lifecycle behavior.

---

# **11. Public-Surface Overview**

This section inventories the surface without replacing the detailed API chapters.

## **11.1 Lifecycle and state**

| Member           | Kind   | Purpose                                                           |
| ---------------- | ------ | ----------------------------------------------------------------- |
| `ready`          | Getter | Returns the result of `isReady()`                                 |
| `isReady()`      | Method | Checks whether the main connection status is `ready`              |
| `isConnecting()` | Method | Delegates connecting-state inspection to the main connection      |
| `isClosed()`     | Method | Checks client flags and main connection state                     |
| `connect()`      | Method | Starts the main connection and optional publisher; returns `this` |
| `connectAsync()` | Method | Connects and returns a Promise with timeout and abort support     |
| `drain()`        | Method | Waits for transport drain and an empty pending-reply queue        |
| `close()`        | Method | Performs awaited client shutdown                                  |
| `quit()`         | Method | Sends `QUIT` when ready, then closes                              |
| `disconnect()`   | Method | Performs hard, primarily non-awaited cleanup                      |
| `destroy()`      | Method | Marks the client destroyed and invokes `disconnect()`             |

## **11.2 Commands and pipelines**

| Member                        | Kind                  | Purpose                                                                     |
| ----------------------------- | --------------------- | --------------------------------------------------------------------------- |
| `sendCommand()`               | Public instance API   | Validate, authorize, encode, admit, correlate, and settle one Redis command |
| `pipeline(commands, options)` | Public instance API   | Execute an array of commands in one envelope                                |
| `pipeline()`                  | Public instance API   | Return a fluent non-thenable pipeline Proxy                                 |
| Generated command methods     | Generated runtime API | Convert method calls into command arrays                                    |
| `call()`                      | Generated runtime API | Send a command name followed by arguments                                   |
| `commandRaw()`                | Generated runtime API | Alias to the raw command-array path                                         |
| Scan iterators                | Generated runtime API | Expose async iteration over scan-family commands                            |

Specialized generated methods include `set()`, `hset()`, `get()`, and `del()`. The complete generated-method inventory belongs to Chapter 6.

## **11.3 Transactions and fluent key chains**

| Member              | Returns                                                              |
| ------------------- | -------------------------------------------------------------------- |
| `multi()`           | `TransactionChain`                                                   |
| `transaction()`     | A `TransactionChain` or a Promise from managed transaction execution |
| `tx()`              | Alias of `transaction()`                                             |
| `withTransaction()` | Promise for managed transaction execution                            |
| `chain()`           | `KeyMutationChain`                                                   |
| `key()`             | `KeyMutationChain`                                                   |
| `forKey()`          | `KeyMutationChain`                                                   |

These returned objects are public-by-return APIs. Their internal command behavior remains owned by their respective modules.

## **11.4 Publishing and subscriptions**

| Area                      | Confirmed members                                    |
| ------------------------- | ---------------------------------------------------- |
| Channel subscriptions     | `subscribe()`, `unsubscribe()`                       |
| Pattern subscriptions     | `psubscribe()`, `punsubscribe()`                     |
| JSON subscriptions        | `subscribeJSON()`, `psubscribeJSON()`                |
| Sharded subscriptions     | `ssubscribe()`, `sunsubscribe()`, `ssubscribeJSON()` |
| Sharded publishing        | `spublish()`                                         |
| Reply-disabled publishing | `publishFast()`                                      |
| General publishing        | `publish()`, `publishBuffer()`                       |
| JSON publishing           | `publishJSONRaw()`, `publishJSON()`                  |

Subscription methods return callable subscription handles supplied by `PubSubManager`.

## **11.5 Dedicated roles, duplicates, and wrappers**

| Area                         | Confirmed members                                            |
| ---------------------------- | ------------------------------------------------------------ |
| Duplication                  | `duplicate()`                                                |
| Generic role use             | `acquireRole()`, `withRole()`                                |
| Role conveniences            | `blockingClient()`, `transactionClient()`, `monitorClient()` |
| Publish/subscribe duplicates | `publisherClient()`, `subscriberClient()`                    |
| Namespaces                   | `namespace()`                                                |
| Codecs                       | `withCodec()`                                                |
| Tracking cache               | `trackingCache()`                                            |

## **11.6 Feature-manager integration**

| Property or method  | Delegated responsibility                         |
| ------------------- | ------------------------------------------------ |
| `scripts`           | Lua script lifecycle                             |
| `streams`           | Redis Streams operations and consumers           |
| `functions`         | Redis Functions                                  |
| `primitives`        | Locks, rate limiting, and idempotency primitives |
| `enterpriseStreams` | Higher-level stream facilities                   |
| `lock()`            | Delegates to `primitives.lock()`                 |
| `rateLimit()`       | Delegates to `primitives.rateLimit()`            |
| `idempotent()`      | Delegates to `primitives.idempotent()`           |

## **11.7 Operations and observability**

| Member             | Purpose                                                                 |
| ------------------ | ----------------------------------------------------------------------- |
| `capabilities()`   | Return client-reported capability flags                                 |
| `pressure()`       | Aggregate queue, connection, pool, worker, Pub/Sub, and stream pressure |
| `runWithContext()` | Delegate contextual execution to observability                          |
| `diagnostics()`    | Return recent-record, snapshot, and clear closures                      |
| `prometheus()`     | Return observability output in Prometheus format                        |
| `metrics()`        | Return client and observability metrics                                 |
| `resetMetrics()`   | Reset client metrics and return `this`                                  |
| `snapshot()`       | Aggregate client subsystem state                                        |
| `health()`         | Return client-oriented health information                               |

---

# **12. Visible Properties and Stability Boundaries**

| Property            | Classification                           | Meaning                                    | Guidance                                                    |
| ------------------- | ---------------------------------------- | ------------------------------------------ | ----------------------------------------------------------- |
| `options`           | Publicly visible normalized state        | Result of `normalizeRedisOptions()`        | Suitable for inspection; mutation safety is not established |
| `status`            | Publicly visible lifecycle summary       | Client-level status string                 | Prefer readiness methods for state checks                   |
| `connection`        | Visible but unstable subsystem           | Main `RedisConnection`                     | Avoid bypassing client ticket and reply ownership           |
| `publisher`         | Visible but unstable subsystem           | Optional publisher connection or `null`    | Prefer `publish()` and `publishFast()`                      |
| `pendingQueue`      | 🔒 Internal machinery exposed at runtime | FIFO of committed tickets awaiting replies | Do not push, shift, clear, or reject tickets directly       |
| `pubsub`            | Public manager integration               | `PubSubManager`                            | Prefer client subscription methods for normal use           |
| `scripts`           | Public manager integration               | `ScriptManager`                            | Detailed contract belongs to its own module                 |
| `streams`           | Public manager integration               | `StreamManager`                            | Detailed contract belongs to its own module                 |
| `functions`         | Public manager integration               | Redis Function manager                     | Detailed contract belongs to its own module                 |
| `primitives`        | Public manager integration               | Distributed primitive manager              | Convenience delegates also exist on the client              |
| `enterpriseStreams` | Public manager integration               | Higher-level Streams manager               | Detailed contract belongs to its own module                 |

All underscore-prefixed fields and methods are internal unless a later chapter explicitly identifies an application-facing contract.

Examples of internal machinery include:

```txt
_demux
_rolePools
_jsonStringifyPool
_tombstoneTimer
_sendEncoded()
_executePipeline()
_poolFor()
_init()
```

---

# **13. Core Mental Model**

The central mental model is:

> Each application command is represented by a `CommandTicket`. The ticket travels inside a `CommandEnvelope`. It enters the pending wire-reply FIFO only when the envelope commits for socket writing. A normal parser reply later removes the next ticket from that FIFO and settles its wire state.

## **13.1 Command validation and encoding happen before transport ownership**

`sendCommand()`:

1. Normalizes the command name.
2. Requires a non-empty command array.
3. Applies the configured command policy.
4. Optionally reroutes blocking commands through a dedicated role.
5. Calls `encodeCommandParts()`.
6. Creates the ticket and envelope.
7. Submits the envelope to `RedisConnection`.

An encoding failure occurs before transport admission.

## **13.2 Transport admission and reply admission are separate**

`RedisConnection.submit()` may:

* Reject the envelope.
* Retain it in the offline queue.
* Admit it to the online write batch.

Only envelope commit inserts its ticket into `pendingQueue`.

## **13.3 Reply ownership is FIFO per connection**

For each normal response:

```js
const ticket = this.pendingQueue.shift();
```

The client does not search pending tickets by command name, key, or ticket ID.

The next normal Redis reply belongs to the next committed ticket on that connection.

## **13.4 Push routing happens first**

The response path first executes:

```js
const routed = this._demux.route(frame);
```

Only `routed.kind === 'reply'` continues to `pendingQueue.shift()`.

Push handling can instead:

* Invalidate the tracking cache.
* Forward Pub/Sub frames.
* Emit tracking, Pub/Sub, or general push events.

## **13.5 A Redis error reply still completes one wire position**

When a routed reply is an `Error`:

* The next ticket is removed.
* The ticket is rejected with `delivery: 'reply_received'`.
* The reply is not treated as a transport disconnect.

The exact Redis server message remains external Redis behavior.

## **13.6 A timeout does not remove committed wire ownership**

When a ticket times out after commit:

* Its caller is rejected.
* Its wire state remains unsettled.
* `tombstone` becomes true.
* The eventual reply is consumed and recorded as late.
* The next ticket remains aligned with the next Redis reply.

---

# **14. Constructor-Owned State and Resources**

The constructor normalizes options before allocating client subsystems.

## **14.1 Resources created immediately**

| Resource or state            | Creation condition                                 | Role                                                             |
| ---------------------------- | -------------------------------------------------- | ---------------------------------------------------------------- |
| EventEmitter state           | Always                                             | Client event registration                                        |
| Normalized `options`         | Always                                             | Shared configuration for client subsystems                       |
| Client lifecycle flags       | Always                                             | `_closed`, `_destroyed`, and `_closing` state                    |
| Client metrics record        | Always                                             | Local counters and last-error state                              |
| `RedisObservability`         | Always                                             | Metrics, records, context, and Prometheus integration            |
| `RedisHealth`                | Always                                             | Health probe integration                                         |
| Role-pool registry           | Always                                             | Empty `Map`; pools themselves remain lazy                        |
| Tombstone state              | Always                                             | Timer reference and reset guard; no timer is initially scheduled |
| Main `RedisConnection`       | Always                                             | Main standalone transport                                        |
| Publisher connection         | Only when `publisher.enabled` is true              | Dedicated publishing transport                                   |
| `WireReplyQueue`             | Always                                             | FIFO of committed command tickets                                |
| `ProtocolDemultiplexer`      | Always                                             | Reply, attribute, and push classification                        |
| `ScriptManager`              | Always                                             | Script integration                                               |
| `StreamManager`              | Always                                             | Stream integration                                               |
| Redis Function manager       | Always                                             | Function integration                                             |
| `RedisPrimitives`            | Always                                             | Distributed primitive integration                                |
| `EnterpriseStreams`          | Always                                             | Higher-level stream integration                                  |
| Tracking cache               | When tracking is enabled and cache is not disabled | Client-side invalidation cache                                   |
| JSON stringify configuration | Always                                             | Stores offload thresholds and pool options                       |
| `PubSubManager`              | Always                                             | Subscription state and lazy subscriber ownership                 |

## **14.2 Resources created lazily**

| Resource                                       | Creation trigger                                 |
| ---------------------------------------------- | ------------------------------------------------ |
| JSON stringify worker pool                     | First publish that selects worker offload        |
| A role-specific `ConnectionPool`               | First `_poolFor()` use through a public role API |
| Duplicate role clients                         | Pool acquisition or resource use                 |
| Pub/Sub `RedisConnection` instances            | First subscription assigned to each Pub/Sub slot |
| Tracking cache, when not constructed initially | First call to `trackingCache()`                  |

## **14.3 Socket implications**

A client instance can eventually coordinate:

```txt
1 main connection
+ 1 optional publisher connection
+ 0..N Pub/Sub connections
+ 0..N role-pool duplicate clients
```

Construction of a connection object is distinct from opening its socket.

The main and optional publisher connections are automatically connected only when:

```txt
autoConnect !== false
and
lazyConnect !== true
```

The Pub/Sub manager does not create its subscription connection merely because the parent client exists.

---

# **15. Command and Reply Flow**

```txt
Application
    │
    ▼
sendCommand(args, options)
    │
    ├─► normalize command name
    ├─► require a non-empty command array
    ├─► assertCommandAllowed(args, commandPolicy)
    │
    ├─► blocking command and roles enabled?
    │       └─► optionally execute through blocking role client
    │
    ├─► encodeCommandParts(args)
    ├─► create CommandTicket
    │       ├─ configure timeout
    │       └─ register AbortSignal
    │
    ├─► create atomic CommandEnvelope
    └─► RedisConnection.submit(envelope)
                 │
                 ├─► rejected
                 │      └─► ticket Promise rejects
                 │
                 ├─► queued offline
                 │      └─► ticket not yet in pendingQueue
                 │
                 └─► admitted to write batch
                            │
                            ├─► envelope commit
                            │      └─► pendingQueue.push(ticket)
                            │
                            ├─► first socket write begins
                            └─► envelope written

Redis server
    │
    ▼
TCP/TLS socket
    │
    ▼
RespParser inside RedisConnection
    │
    ▼
RedisConnection emits "response"
    │
    ▼
ProtocolDemultiplexer
    │
    ├─► push frame
    │      ├─► tracking invalidation
    │      ├─► Pub/Sub dispatch
    │      └─► push-related client event
    │
    │      pendingQueue is unchanged
    │
    └─► normal reply
           │
           ▼
      pendingQueue.shift()
           │
           ├─► no ticket
           │      └─► pending:underflow
           │
           ├─► Error reply
           │      └─► ticket.rejectWire(...)
           │
           └─► value reply
                  └─► ticket.resolveWire(...)
                              │
                              ├─► normal caller resolution
                              └─► late reply consumed after timeout/abort
```

---

# **16. Lifecycle Mental Model**

`RawNodeRedis.status` is a client-level summary. `RedisConnection.status` contains more detailed transport phases.

```txt
new RawNodeRedis()
        │
        ▼
client.status = "wait"
connection.status = "wait"
        │
        ├─► automatic connection
        │      autoConnect !== false
        │      lazyConnect !== true
        │
        │      client.status may remain "wait"
        │      while the transport connects
        │
        └─► explicit connect()
               client.status = "connecting"
                         │
                         ▼
             transport connection phases
         connecting / tls_connecting / bootstrap
       authenticating / selecting / configuring
                         │
                         ▼
               connection emits "ready"
                         │
                         ▼
                client.status = "ready"
                         │
              ┌──────────┴───────────┐
              │                      │
              ▼                      ▼
       connection loss            close()
              │                      │
              ▼                      ▼
 client.status="disconnected"  client.status="closing"
              │                      │
              ▼                      ▼
     "reconnecting" event      client.status="closed"
              │
              ▼
 client.status="reconnecting"
              │
              └──────────────► "ready"

Additional paths:

connection "end" ───────► client.status = "ended"

disconnect() ───────────► client.status = "closed"
                          hard cleanup

destroy() ──────────────► _destroyed = true
                          then disconnect()
```

> **Status nuance**
>
> Constructor-triggered automatic connection calls `this.connection.connect()` directly. It does not first assign the client-level status `connecting`. Use `isConnecting()` when the underlying transport phase matters.

---

# **17. Minimal Quick Start**

This example uses the package-public named class, disables automatic connection so event listeners are attached first, connects explicitly, sends one command, and performs awaited cleanup.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis client error:', {
    code: error.code,
    message: error.message,
    delivery: error.delivery,
    ambiguous: error.ambiguous,
  });
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const pong = await redis.sendCommand(['PING'], {
    timeoutMs: 2_000,
  });

  console.log(pong);
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

## **17.1 What happens**

1. `normalizeRedisOptions()` produces the stored client options.
2. The constructor creates the main connection and orchestration resources without opening the socket.
3. `connectAsync()` calls `connect()` and listens for readiness, an error, timeout, or abort.
4. `sendCommand()` validates policy and encodes `PING`.
5. A ticket and atomic envelope are created.
6. The ticket enters `pendingQueue` when the envelope commits.
7. The normal Redis reply removes and resolves that ticket.
8. `close({ drain: true })` attempts to drain outstanding work before closing owned resources.

## **17.2 Request/reply separation**

| Layer                  | Behavior                                                          |
| ---------------------- | ----------------------------------------------------------------- |
| RawNode Redis sends    | RESP-encoded `PING`                                               |
| Redis normally replies | ⚠️ **External Redis behavior:** ordinarily a `PONG` simple string |
| RawNode Redis exposes  | The parser result, ordinarily the JavaScript string `"PONG"`      |

A Redis server error reply rejects the corresponding command Promise. A local connection, admission, encoding, timeout, or abort failure can reject it before a successful reply is received.

---

# **18. Confirmed Limitations and Boundaries**

## **18.1 The base class is standalone**

`capabilities()` reports:

```txt
standalone: true
cluster: false
sentinel: false
```

Cluster routing and Sentinel discovery belong to different package surfaces.

## **18.2 `sendCommandToKey()` does not route by key**

The base implementation discards the routing key and calls `sendCommand()` on the same client.

It does not:

* Calculate a Cluster slot.
* Select a Cluster node.
* Validate same-slot keys.
* Handle `MOVED` or `ASK`.

## **18.3 Capability flags are not server verification**

The capability object reflects client configuration and implemented client surfaces.

For example:

* `resp3` is based on configured protocol.
* `tls` is based on configured TLS options.
* `acl` is based on configured username or password.
* `shardedPubSub` is based on configured RESP3.
* Functions and Streams are reported as available client features.

Those values do not prove that the connected Redis server supports, permits, or has correctly configured every feature.

## **18.4 Bulk-string replies are binary by default**

The current parser default is `returnBuffers: true`.

As a result:

* Simple strings are JavaScript strings.
* Bulk strings are normally `Buffer` values.
* Aggregate replies can contain Buffers.
* The client does not globally convert every Redis value to UTF-8 text.

Applications must decode Buffers deliberately when text is expected.

## **18.5 Timeout and abort do not cancel Redis execution**

Once committed, a command may already be partly or fully written.

A timeout or abort:

* Rejects the caller.
* Can be marked ambiguous.
* Does not send a cancellation command to Redis.
* Does not prove that Redis skipped the operation.

Retry decisions must consider `delivery` and `ambiguous`.

## **18.6 Fire-and-forget publishing has no Redis acknowledgement**

`publishFast()` writes through the optional publisher connection and returns the connection’s boolean write result.

It does not return Redis’s subscriber count.

When `publish()` is configured to use that publisher, the client returns the synthetic result:

```js
-1
```

That value means the acknowledged subscriber-count reply was not exposed by this path.

## **18.7 Optional features can increase resource count**

Using Pub/Sub, role pools, a dedicated publisher, tracking, or JSON worker offload can create additional sockets, clients, caches, workers, queues, or timers.

These resources require lifecycle cleanup.

## **18.8 Hard disconnect is not graceful shutdown**

`disconnect()`:

* Rejects pending commands as possibly written.
* Starts forced role-pool closure without awaiting it.
* Closes or destroys several subsystems synchronously where possible.
* Does not perform the same stream-consumer stop sequence as `close()`.

Use awaited `close()` when orderly cleanup matters.

## **18.9 Reconnecting a previously closed instance does not rebuild every subsystem**

`connect()` resets client-level closed, destroyed, and closing flags and reconnects existing connection objects.

However, shutdown paths can:

* Set `publisher` to `null`.
* Set the tracking cache to `null`.
* Clear role pools.
* Close Pub/Sub state.
* Destroy the JSON stringify pool.

`connect()` does not reconstruct the entire constructor-owned resource graph. Create a new client instance when a fully fresh lifecycle is required after shutdown.

## **18.10 Worker offload is conditional**

`publishJSON()` does not always use a worker.

It may stringify on the main thread when:

* Worker stringify is disabled.
* Per-call offload is disabled.
* Heuristics do not select offload.
* Worker execution fails and the configured overflow policy permits synchronous fallback.

Main-thread `JSON.stringify()` can delay the event loop for sufficiently large values.

## **18.11 No benchmark result is established**

> No benchmark result is established by this module. Measure throughput, latency, allocations, socket pressure, worker saturation, and event-loop delay in the deployment environment.

## **18.12 Node.js runtime boundary**

The package is ESM and declares:

```txt
Node.js >=20.0.0
```

`client.js` directly imports:

```txt
node:events
node:buffer
```

Its connection and optional worker dependencies use additional Node.js server-runtime facilities. This is not a browser Redis client.

---

# **19. Chapter Summary**

`src/redis/client.js` solves the application-level coordination problems that exist above a Redis socket: validating and encoding commands, assigning Promise ownership, committing tickets in true wire order, distinguishing push frames from replies, preserving FIFO alignment after timeouts, separating specialized connection roles, exposing feature managers, and coordinating cleanup.

Its central invariants are:

```txt
Only committed commands enter the reply FIFO.

Push frames do not consume command tickets.

Caller timeout does not imply wire cancellation.

The base client is standalone and performs no topology routing.

Graceful and hard shutdown are different operations.
```

Application code should use the public methods and manager integrations, treat underscore-prefixed fields and pending-queue machinery as internal, use `createClient()` for topology-neutral construction, and await `close()` when orderly resource cleanup is required.

Reply: “Begin Chapter 2” to continue.
