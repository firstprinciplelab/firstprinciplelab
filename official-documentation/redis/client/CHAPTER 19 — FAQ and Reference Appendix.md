# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 19 — FAQ and Reference Appendix**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/index.js`, `src/redis/package.json`, `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/core/parser.js`, `src/redis/core/pubsub.js`, `src/redis/core/encoders.js`, `src/redis/utils/encoders.js`, `src/redis/dispatch/CommandEnvelope.js`, `src/redis/dispatch/CommandTicket.js`, `src/redis/dispatch/WireReplyQueue.js`, `src/redis/protocol/ProtocolDemultiplexer.js`, `src/redis/commands/metadata.js`, `src/redis/commands/methods.js`, `src/redis/security/redaction.js`, `src/redis/public/errors.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/skins/fluent/transaction.js`, `src/redis/skins/fluent/chain.js`, `src/redis/features/codecs/index.js`, `src/redis/features/tracking/ClientTrackingCache.js`, `src/redis/features/functions/FunctionManager.js`, `src/redis/features/primitives/index.js`, `src/redis/features/streams/EnterpriseStreams.js`, `src/redis/utils/scripts.js`, `src/redis/utils/streams.js`, `src/redis/utils/json-stringify-pool.js`, `src/redis/utils/json-stringify-worker.js`, `src/redis/utils/json-pool.js`, `src/redis/utils/json-worker.js`, `src/redis/observability/index.js`, `src/redis/observability/RedisMetrics.js`, `src/redis/observability/FlightRecorder.js`, `src/redis/observability/RedisHealth.js`, `src/redis/observability/prometheus.js`
> Source status: Current source verified for this chapter.

# **1. Reference Scope**

This chapter consolidates the frequently asked questions and source-backed reference matrices for `RawNodeRedis`.

The stability labels used below are:

| Label                     | Meaning                                                                                        |
| ------------------------- | ---------------------------------------------------------------------------------------------- |
| **Package-public export** | Reachable through the active package export map                                                |
| **Public instance API**   | Direct non-underscore method or documented integration property on `RawNodeRedis`              |
| **Generated runtime API** | Method installed once by `installCommandMethods(RawNodeRedis)`                                 |
| **Public-by-return API**  | Builder, handle, wrapper, lease, controller, or facade returned by a public call               |
| **Visible but unstable**  | Runtime-visible implementation object that should not be treated as a stable orchestration API |
| **Internal / unstable**   | `_`-prefixed machinery and supporting dispatch state                                           |

---

# **2. Frequently Asked Questions**

## **2.1 What should I import?**

The class is available as a named package-root export:

```js
import {
  RawNodeRedis,
  RawNodeRedisError,
} from 'rawnode-redis';
```

It is also the default export of the client subpath:

```js
import RawNodeRedis, {
  RawNodeRedisError,
} from 'rawnode-redis/client';
```

The package-root default export is different:

```js
import createClient from 'rawnode-redis';
```

That default is the topology-neutral `createClient()` factory. For standalone configuration, the factory currently returns an `IoRedisAdapter`, which is built on `RawNodeRedis`.

---

## **2.2 Must I call `connect()` or `connectAsync()`?**

It depends on construction options.

The constructor starts the main connection only when:

```txt
autoConnect !== false
and
lazyConnect !== true
```

For explicitly managed clients:

```js
const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

await redis.connectAsync();
```

`connect()` starts connection work and returns the client immediately.

`connectAsync()` waits for the main connection’s `ready` event and resolves with the same client.

---

## **2.3 Does `lazyConnect: true` connect when the first command is sent?**

No.

A command sent while the connection is in `wait` can enter the offline queue, but command submission does not call `connect()`.

```js
const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

const pending = redis.get('key');

// Starts the connection and later flushes eligible offline work.
await redis.connectAsync();

const value = await pending;
```

---

## **2.4 Does `connectAsync()` wait for every client resource?**

No.

It waits for the main command connection only.

It does not wait for:

* The dedicated publisher connection.
* A Pub/Sub subscriber connection.
* Subscription acknowledgement.
* Role-pool resources.
* JSON workers.
* Stream consumers.

Those resources have separate lazy or event-based readiness contracts.

---

## **2.5 Are Redis replies returned as strings?**

Not universally.

The parser returns values according to RESP type and parser configuration. With current parser defaults:

* Bulk strings are normally `Buffer` instances.
* Simple strings are strings.
* Integers are numbers when representable under the active parser policy.
* Null replies are `null`.
* Arrays contain parser-shaped values.
* Redis Error replies reject the corresponding ticket.

Typical bulk handling:

```js
const value = await redis.get('profile');

const text = Buffer.isBuffer(value)
  ? value.toString('utf8')
  : value;
```

Namespace wrappers do not decode values. Codec wrappers can add value decoding.

---

## **2.6 Can I send any Redis command?**

`sendCommand()` accepts a non-empty command array:

```js
await redis.sendCommand([
  'GET',
  'profile:42',
]);
```

The command still passes through the active local command policy.

The current strict policy denies a fixed administrative set. It is not a complete allowlist and does not replace Redis ACL authorization.

Unknown commands are not automatically denied unless they match a recognized dangerous command or subcommand.

---

## **2.7 Does the local command policy replace Redis ACLs?**

No.

The policy runs in the JavaScript client before normal command encoding and admission. It denies only its source-defined dangerous set.

Redis ACLs remain responsible for server-side authorization.

Some internal paths also bypass the high-level policy, including:

* Connection bootstrap commands.
* Direct low-level connection writes.
* Dedicated publisher writes.
* Pub/Sub subscription writes.

---

## **2.8 Does a command timeout cancel Redis execution?**

Not after commitment.

A timeout settles the caller’s Promise, but a ticket that already entered the wire-reply FIFO remains there as a tombstone until its reply is consumed or the connection is reset.

```txt
timeout before commitment
    └─► non-ambiguous; envelope can expire before writing

timeout after commitment
    └─► ambiguous; Redis can still process the command
```

Always inspect:

```txt
error.delivery
error.ambiguous
error.retryClass
```

before deciding whether to retry.

---

## **2.9 What does `delivery` mean?**

`delivery` records how far a command progressed.

| Value                   | Meaning                                                |
| ----------------------- | ------------------------------------------------------ |
| `not_admitted`          | Never entered a transport queue                        |
| `queued_offline`        | Retained locally; no socket write had occurred         |
| `admitted`              | Entered the online write batch but had not committed   |
| `committed`             | Entered the wire-reply FIFO immediately before writing |
| `not_written`           | Rejected before socket writing                         |
| `possibly_written`      | Some or all bytes may have reached Redis               |
| `written_reply_missing` | Complete write path ran, but no reply had yet arrived  |
| `reply_received`        | Redis returned a reply or Redis Error                  |

`possibly_written` is treated as ambiguous.

---

## **2.10 Can a RESP push consume the next command Promise?**

No.

Parsed frames are passed through `ProtocolDemultiplexer` first.

Recognized push frames are routed to:

* Client-tracking invalidation.
* Pub/Sub push handling.
* Generic push events.

Only frames routed as normal replies shift a ticket from `pendingQueue`.

This preserves the critical invariant:

> A RESP push frame must not consume a normal command ticket.

---

## **2.11 Is a pipeline a Redis transaction?**

No.

A direct pipeline uses one `CommandEnvelope` for atomic local transport admission, but it still represents several ordinary Redis commands.

```txt
Pipeline
    └─► grouped transport admission and ordered replies

Transaction
    └─► MULTI, queued commands, and EXEC
```

Redis execution and transaction semantics are ⚠️ **external Redis behavior**.

---

## **2.12 What happens when one pipeline command fails?**

The pipeline’s returned Promise uses `Promise.all()` over its command tickets.

The first rejected ticket rejects the pipeline Promise, but:

* Other commands may already have executed.
* Remaining replies continue through the FIFO.
* Other ticket Promises continue settling internally.
* No partial success object is returned after rejection.

`detailed: true` adds detail only when every ticket resolves successfully.

---

## **2.13 What does `EXEC === null` mean?**

When `WATCH` is involved, a strict `null` `EXEC` result is treated as an optimistic-lock abort.

That result is controlled by Redis and is ⚠️ **external Redis behavior**.

`withTransaction()` retries only this exact result, up to its configured retry count. It does not automatically retry command errors, pool failures, timeouts, or handler exceptions.

---

## **2.14 Does a Redis transaction roll back like a SQL transaction?**

No.

The transaction helper sends `MULTI`, queued commands, and `EXEC`, but Redis transaction semantics do not provide SQL-style rollback.

A local transaction timeout also does not cancel commands that were already submitted.

---

## **2.15 Why did my blocking command use another connection?**

When roles are enabled, `sendCommand()` automatically detects metadata-classified blocking commands and uses the `blocking` role unless:

```js
{
  dedicated: false,
}
```

was supplied or the call is already on the blocking role.

This isolation is enabled by default in the `enterprise` profile and disabled by default in the `compat` profile.

Pipelines do not perform this automatic role routing.

---

## **2.16 Can I explicitly acquire a role client when `roles.enabled` is false?**

Yes.

`roles.enabled` controls automatic routing. It does not disable the explicit APIs:

```js
const lease = await redis.acquireRole('blocking');

try {
  await lease.client.sendCommand(
    ['BLPOP', 'jobs', '1'],
    {
      dedicated: false,
      role: 'blocking',
    },
  );
} finally {
  await lease.release();
}
```

---

## **2.17 What does `publish()` return?**

On the normal main-connection path, `publish()` resolves with Redis’s parsed `PUBLISH` reply.

⚠️ **External Redis behavior:** Redis ordinarily returns a recipient count.

When `publish()` is routed through an enabled dedicated publisher, it resolves with synthetic:

```txt
-1
```

because no per-publication Redis reply is correlated.

---

## **2.18 What does `publishFast()` returning `true` mean?**

It means the dedicated publisher accepted the envelope into its current online write path without already reporting drain pressure.

It does not prove:

* Redis processed the command.
* A subscriber received the message.
* A Redis reply existed.
* The message was durably stored.

A `false` result can indicate offline queueing, rejection, or current socket backpressure. It does not uniquely identify which condition occurred.

---

## **2.19 Does `fallbackToMain` run when `publishFast()` returns `false`?**

No.

Publisher fallback occurs only when `publishFast()` throws.

A publisher-routed `publish()` still resolves with `-1` when `publishFast()` returns `false` without throwing.

---

## **2.20 Does `subscribe()` return a Promise?**

No.

It returns a callable subscription handle immediately.

```js
const subscription = redis.subscribe(
  'events',
  handler,
);

subscription.on('error', console.error);

await subscription.ready();
```

Calling or awaiting `subscription.unsubscribe()` removes the complete local handle.

---

## **2.21 Do subscriptions use the main command connection?**

No.

`PubSubManager` lazily creates separate subscriber `RedisConnection` instances.

The first subscription assigned to a local subscription slot creates and connects that slot’s subscriber connection.

The main connection remains available for normal commands and publishing.

---

## **2.22 Why does a subscription handle need an `error` listener?**

The handle’s internal state extends Node.js `EventEmitter` and emits the special `error` event.

Without a handle-level error listener, normal EventEmitter error semantics can throw.

```js
const subscription = redis.subscribe(
  'events',
  handler,
);

subscription.on('error', console.error);
await subscription.ready();
```

This differs from the high-level client’s safe-emitted connection `error`, which is emitted only when a high-level client error listener exists.

---

## **2.23 Are Pub/Sub handler timeouts cancellation?**

No.

A Pub/Sub handler timeout reports that the timeout race won. The underlying handler Promise can continue running and performing side effects.

The scheduler decrements its active-handler accounting after the timeout and can admit more work.

---

## **2.24 Are JSON workers always used by `publishJSON()`?**

No.

Worker use requires:

1. `json.stringify.enabled` to be truthy.
2. No per-call sync override.
3. Selection by `mode`, `offload`, or automatic heuristics.

The first selected offload lazily creates the worker pool.

Small values normally use native main-thread `JSON.stringify()` in `auto` mode.

---

## **2.25 How do I prevent JSON worker failures from falling back to the main thread?**

Use the exact overflow value:

```js
json: {
  stringify: {
    enabled: true,
    overflow: 'reject',
  },
}
```

For any other configured value, `publishJSON()` can catch a pool rejection and run native synchronous serialization.

`drop` is therefore not a guaranteed high-level drop policy.

---

## **2.26 Does the tracking cache intercept ordinary `get()` calls?**

No.

The cache is opt-in through:

```js
const cache = redis.trackingCache();

const value = await cache.getRedis('profile:42');
```

Ordinary:

```js
await redis.get('profile:42');
```

does not automatically read or populate the cache.

---

## **2.27 Will same-client writes always invalidate the tracking cache?**

No.

The normalized tracking default uses `NOLOOP`.

⚠️ **External Redis behavior:** invalidations caused by the same tracking connection can be suppressed.

After same-client writes, explicitly invalidate affected local entries when immediate coherence is required:

```js
await redis.set('profile:42', 'updated');

redis
  .trackingCache()
  .invalidate('profile:42');
```

---

## **2.28 Does `duplicate()` copy the parent’s live state?**

No.

It copies normalized constructor options, subject to duplicate overrides and forced role/publisher disablement.

It does not copy:

* Sockets.
* Event listeners.
* Pending tickets.
* Role pools.
* Pub/Sub handles.
* Tracking-cache entries.
* Custom script definitions.
* Registered Function libraries.
* Active Stream consumers.
* Metrics history.
* JSON workers.

The duplicate owns an independent lifecycle.

---

## **2.29 Why does `publisherClient()` not create a publisher-enabled duplicate?**

The current implementation calls `duplicate()` with a publisher override, but `duplicate()` later replaces the publisher object and forces:

```txt
publisher.enabled = false
```

This is a confirmed current integration mismatch.

Use a separately constructed top-level `RawNodeRedis` when a dedicated publisher is required.

---

## **2.30 Does `close()` send `QUIT`?**

No.

Only `quit()` attempts:

```txt
QUIT
```

when the main connection is ready.

The shutdown methods differ:

| Method         | Behavior                                                                        |
| -------------- | ------------------------------------------------------------------------------- |
| `drain()`      | Waits for main write-batch and committed pending-reply state; keeps client open |
| `close()`      | Staged cleanup; does not send `QUIT`                                            |
| `quit()`       | Sends `QUIT` when ready, then always runs `close()`                             |
| `disconnect()` | Hard synchronous cleanup initiation; no `QUIT`                                  |
| `destroy()`    | Marks destroyed, then calls `disconnect()`                                      |

---

## **2.31 Can I reconnect a client after `close()` or `destroy()`?**

Executable code allows `connect()` to reset the high-level closed, destroyed, and closing flags and reopen the main connection.

However, it does not reconstruct every removed or closed subsystem, including:

* The dedicated publisher.
* The closed Pub/Sub manager.
* The closed Function manager.
* Previous role pools.
* The previous tracking cache.
* Previous JSON workers.

Use a new client instance for a fresh complete lifecycle.

---

## **2.32 Do I need a high-level client `error` listener?**

Attach one for operational visibility:

```js
redis.on('error', console.error);
```

The high-level client emits its safe `error` event only when at least one such listener exists, so a missing high-level listener does not by itself produce Node’s ordinary unhandled-`error` throw.

Different returned resources have different behavior:

* Subscription handles use standard `EventEmitter` `error` behavior and need a listener.
* Pub/Sub manager events are emitted through ordinary client `emit()` calls.
* Stream manager events use StreamManager’s defensive listener loop.

---

## **2.33 Does `resetMetrics()` reset all metrics?**

No.

It resets only the basic client metric record.

It does not reset:

* Labeled `RedisMetrics` series.
* Flight-recorder history.
* Connection metrics.
* Pub/Sub statistics.
* Stream metrics.
* Role-pool statistics.
* Worker-pool metrics.
* Tracking-cache metrics.
* Function-manager metrics.
* Protocol-demultiplexer metrics.

Clear diagnostics separately:

```js
redis.diagnostics().clear();
```

---

## **2.34 Does `capabilities()` prove the Redis server supports a feature?**

No.

The object is derived from client class identity and normalized configuration.

For example:

```js
redis.capabilities().shardedPubSub
```

is true when protocol 3 is configured. It is not a Redis server version or command-authorization probe.

---

## **2.35 Does the base client route Cluster slots or perform Sentinel discovery?**

No.

The base class reports:

```txt
standalone: true
cluster: false
sentinel: false
```

Its `sendCommandToKey()` ignores the supplied routing key and delegates to `sendCommand()`.

Cluster and Sentinel behavior belongs to the package’s separate topology classes and factory paths.

---

## **2.36 What runtime is required?**

Package metadata declares:

```txt
Node.js >= 20.0.0
ESM package
```

The package does not define CommonJS `require` export targets.

`RawNodeRedis` is server-side Node.js code. Its effective dependency graph uses TCP/TLS sockets, Buffers, worker threads, cryptography, timers, AsyncLocalStorage, and other Node.js built-ins.

---

## **2.37 Why is the Node.js process still alive?**

Possible retained resources include:

* The main Redis socket.
* A dedicated publisher socket.
* Subscriber sockets.
* Role-pool clients.
* Manually created duplicate clients.
* JSON stringify workers.
* Pub/Sub JSON parse workers.
* Active Stream consumer loops and referenced timers.
* Application-owned leases or other resources.

Use awaited `close()` for normal shutdown, stop active Stream controllers, and close manually owned duplicates.

---

# **3. Appendix A — Export Matrix**

| Export              | Type                 | Package reachability                                              | Purpose                                    | Stability                      |
| ------------------- | -------------------- | ----------------------------------------------------------------- | ------------------------------------------ | ------------------------------ |
| `RawNodeRedisError` | Class                | Named package-root export and named `rawnode-redis/client` export | Client-level error subclass                | Package-public                 |
| `RawNodeRedis`      | Class                | Named package-root export and named `rawnode-redis/client` export | High-level standalone client orchestration | Package-public                 |
| `default`           | `RawNodeRedis` class | Default export of `rawnode-redis/client`                          | Client-subpath default                     | Package-public through subpath |

> **Package-root default**
>
> The default export of `rawnode-redis` is `createClient()`, not `RawNodeRedis`.

## **3.1 `RawNodeRedisError` fields**

`RawNodeRedisError` extends the current public base error.

Inherited or base-provided fields include:

```txt
name
code
message
command
pending
fatal
delivery
ambiguous
retryable
details
status
node
slot
routeHistory
cause
```

The client subclass explicitly assigns:

```txt
pending
retryClass
ticketId
```

The inherited `toJSON()` currently returns:

```js
{
  name,
  code,
  message,
  command,
  fatal,
  delivery,
  ambiguous,
  retryable,
  status,
  node,
  slot,
  details,
  routeHistory,
}
```

It does not include the subclass’s `retryClass` or `ticketId`, and it does not include `pending`.

---

# **4. Appendix B — Public Property and Manager Matrix**

| Property            | Value                           | Classification               | Ownership and notes                                                                       |
| ------------------- | ------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------- |
| `options`           | Normalized options object       | Public instance state        | Can contain credentials and TLS material; do not log directly                             |
| `status`            | High-level client status string | Public instance state        | Begins as `wait`                                                                          |
| `ready`             | Boolean getter                  | Public instance API          | Delegates to `isReady()`                                                                  |
| `connection`        | Main `RedisConnection`          | Visible integration property | Lower-level transport object; direct writes can bypass client policy and ticket ownership |
| `publisher`         | `RedisConnection` or `null`     | Visible integration property | Optional dedicated publisher; becomes `null` during shutdown                              |
| `pendingQueue`      | `WireReplyQueue`                | Visible internal machinery   | Committed command-reply FIFO; direct mutation is unsafe                                   |
| `pubsub`            | `PubSubManager`                 | Public manager integration   | Owns subscriber connections, subscription records, handlers, and parse workers            |
| `scripts`           | `ScriptManager`                 | Public manager integration   | Owns local Lua definitions and script loaded-state assumptions                            |
| `streams`           | `StreamManager`                 | Public manager integration   | Owns Stream consumer controllers and Stream helper methods                                |
| `functions`         | `FunctionManager`               | Public manager integration   | Owns Function-library registration and loaded-state tracking                              |
| `primitives`        | `RedisPrimitives`               | Public manager integration   | Exposes locks, rate limiting, and idempotency helpers                                     |
| `enterpriseStreams` | `EnterpriseStreams`             | Public manager integration   | Higher-level Stream facade over the client and existing StreamManager                     |

## **4.1 Internal client state**

The following are 🔒 **internal / unstable**:

```txt
_metrics
_observability
_health
_demux
_rolePools
_trackingCache
_jsonStringifyPool
_tombstoneTimer
_publisherEnabled
_publisherUseForPublish
_publisherReplyOff
```

All `_`-prefixed methods are internal implementation machinery.

---

# **5. Appendix C — Direct Public Instance Method Matrix**

## **5.1 Connection and lifecycle**

| Method                                     | Returns                 | Core behavior                                                                       |
| ------------------------------------------ | ----------------------- | ----------------------------------------------------------------------------------- |
| `isReady()`                                | Boolean                 | Tests whether the main connection status is `ready`                                 |
| `isConnecting()`                           | Boolean                 | Delegates to the main connection’s connecting-state test                            |
| `isClosed()`                               | Boolean                 | Tests client closed/destroyed flags or main connection status `closed`              |
| `connect()`                                | Same client             | Resets high-level terminal flags and starts main and eligible publisher connections |
| `connectAsync({ timeoutMs, signal } = {})` | `Promise<RawNodeRedis>` | Waits for main readiness only                                                       |
| `drain({ timeoutMs, signal } = {})`        | `Promise<true>`         | Waits for main write-batch drain and empty committed reply FIFO                     |
| `close(options = {})`                      | `Promise<void>`         | Performs staged cleanup                                                             |
| `quit()`                                   | `Promise<void>`         | Attempts `QUIT` when ready, then closes                                             |
| `disconnect()`                             | `undefined`             | Initiates hard cleanup synchronously                                                |
| `destroy()`                                | `undefined`             | Marks destroyed and invokes hard disconnect                                         |

## **5.2 Commands, pipelines, transactions, and chains**

| Method                                        | Returns                                 | Core behavior                                                       |
| --------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------- |
| `sendCommand(args, options = {})`             | Command Promise                         | Policy-checks, encodes, tickets, admits, and correlates one command |
| `pipeline(commands, options)`                 | Pipeline Promise                        | Encodes and admits a direct command array                           |
| `pipeline()`                                  | Pipeline Proxy                          | Creates a non-thenable fluent pipeline builder                      |
| `multi(options = {})`                         | `TransactionChain` Proxy                | Creates a transaction chain                                         |
| `transaction(optionsOrHandler, maybeHandler)` | Chain or Promise                        | Chain constructor or managed transaction overload                   |
| `tx(optionsOrHandler, maybeHandler)`          | Chain or Promise                        | Alias of `transaction()`                                            |
| `withTransaction(options, handler)`           | Promise for final handler/`EXEC` result | Runs optional WATCH and retries strict `null` results               |
| `chain(key, options = {})`                    | `KeyMutationChain`                      | Creates a fluent key chain                                          |
| `key(key, options = {})`                      | `KeyMutationChain`                      | Alias of `chain()`                                                  |
| `forKey(key, options = {})`                   | `KeyMutationChain`                      | Alias of `chain()`                                                  |

## **5.3 Subscription and publishing**

| Method                                     | Returns                      | Core behavior                                                            |
| ------------------------------------------ | ---------------------------- | ------------------------------------------------------------------------ |
| `subscribe(channels, handler)`             | Callable subscription handle | Channel subscription                                                     |
| `unsubscribe(channels)`                    | `Promise<number>`            | Closes matching complete local handles                                   |
| `psubscribe(patterns, handler)`            | Callable subscription handle | Pattern subscription                                                     |
| `punsubscribe(patterns)`                   | `Promise<number>`            | Closes matching pattern handles                                          |
| `subscribeJSON(channels, handler)`         | Callable subscription handle | Channel subscription with parsed JSON delivery                           |
| `psubscribeJSON(patterns, handler)`        | Callable subscription handle | Pattern subscription with parsed JSON delivery                           |
| `ssubscribe(channels, handler)`            | Callable subscription handle | Sharded subscription                                                     |
| `sunsubscribe(channels)`                   | `Promise<number>`            | Closes matching sharded handles                                          |
| `ssubscribeJSON(channels, handler)`        | Callable subscription handle | Sharded subscription with parsed JSON delivery                           |
| `spublish(channel, message, options = {})` | Command Promise              | Sends `SPUBLISH` through the normal ticketed command path                |
| `publishFast(channel, message)`            | Boolean                      | Ticketless write through the dedicated publisher                         |
| `publish(channel, message)`                | Promise                      | Main `PUBLISH` reply or synthetic `-1` on publisher route                |
| `publishBuffer(channel, buffer)`           | Promise                      | Requires a Node.js Buffer and delegates to `publish()`                   |
| `publishJSONRaw(channel, json)`            | Promise                      | Publishes caller-supplied payload without serialization                  |
| `publishJSON(channel, value, opts = {})`   | Promise                      | Serializes synchronously or through the lazy worker pool, then publishes |

## **5.4 Duplicates, roles, wrappers, and managers**

| Method                                  | Returns                      | Core behavior                                                       |
| --------------------------------------- | ---------------------------- | ------------------------------------------------------------------- |
| `duplicate(overrides = {})`             | New client                   | Creates an independent instance with roles and publisher forced off |
| `acquireRole(role, options = {})`       | `Promise<ConnectionLease>`   | Acquires a connected duplicate from a role pool                     |
| `withRole(role, handler, options = {})` | Promise for handler result   | Acquires, executes, and releases a role lease                       |
| `blockingClient(options = {})`          | `Promise<ConnectionLease>`   | Acquires the `blocking` role                                        |
| `transactionClient(options = {})`       | `Promise<ConnectionLease>`   | Acquires the `transaction` role                                     |
| `monitorClient(options = {})`           | `Promise<ConnectionLease>`   | Acquires the `monitor` role                                         |
| `publisherClient(options = {})`         | Duplicate client             | Current publisher override is neutralized by `duplicate()`          |
| `subscriberClient(options = {})`        | Duplicate client             | Returns a manual/lazy duplicate with publisher disabled             |
| `namespace(prefix, options = {})`       | `RedisNamespaceClient`       | Creates a key-prefixing wrapper                                     |
| `withCodec(codec = codecs.json())`      | `RedisCodecClient`           | Creates a value-codec wrapper                                       |
| `trackingCache(options = {})`           | `ClientTrackingCache`        | Returns or lazily creates the client-owned cache                    |
| `lock(name)`                            | Lock facade                  | Delegates to `RedisPrimitives.lock()`                               |
| `rateLimit(name, options = {})`         | Promise for rate result      | Delegates to sliding-window primitive                               |
| `idempotent(name, ttlMs, handler)`      | Promise for execution result | Delegates to SET-NX idempotency gate                                |

## **5.5 Topology hooks and operations**

| Method                                       | Returns                       | Core behavior                                               |
| -------------------------------------------- | ----------------------------- | ----------------------------------------------------------- |
| `sendCommandToKey(_key, args, options = {})` | Command Promise               | Base standalone implementation ignores the routing key      |
| `forEachNode(fn)`                            | Promise for one-element array | Calls `fn(this)` once                                       |
| `capabilities()`                             | Plain object                  | Reports configured/base-client capabilities                 |
| `pressure()`                                 | Plain object                  | Aggregates pending, pool, worker, Pub/Sub, and Stream state |
| `runWithContext(context, handler)`           | Handler return                | Runs through client observability `AsyncLocalStorage`       |
| `diagnostics()`                              | Diagnostics facade            | Exposes recent records, observability snapshot, and clear   |
| `prometheus()`                               | String                        | Formats labeled `RedisMetrics` series                       |
| `metrics()`                                  | Plain object                  | Returns basic client metrics and labeled-series snapshot    |
| `resetMetrics()`                             | Same client                   | Resets only basic client counters                           |
| `snapshot()`                                 | Plain object                  | Returns comprehensive non-atomic operational state          |
| `health()`                                   | Plain object                  | Returns compatibility health fields and richer probes       |

---

# **6. Appendix D — Generated Runtime Command API**

`installCommandMethods(RawNodeRedis)` installs **180 methods** once at module evaluation:

```txt
170 simple forwarding methods
6 specialized forwarding methods
4 async scan iterators
```

A simple method sends:

```js
this.sendCommand([
  UPPERCASE_COMMAND_NAME,
  ...args,
]);
```

The method names ending in `_ro` map to Redis command names ending in `_RO`.

## **6.1 General and server methods**

```txt
ping
echo
info
time
dbsize
command
role
```

## **6.2 String and key methods**

```txt
append
decr
decrby
exists
expire
expireat
getdel
getex
getrange
getset
incr
incrby
incrbyfloat
mget
mset
msetnx
persist
pexpire
pexpireat
pexpiretime
psetex
pttl
setex
setnx
strlen
touch
ttl
expiretime
type
unlink
```

## **6.3 Hash methods**

```txt
hdel
hexists
hget
hgetall
hincrby
hincrbyfloat
hkeys
hlen
hmget
hrandfield
hscan
hstrlen
hvals
```

## **6.4 List methods**

```txt
lindex
linsert
llen
lmove
lmpop
lpop
lpos
lpush
lpushx
lrange
lrem
lset
ltrim
rpop
rpoplpush
rpush
rpushx
blmpop
blpop
brpop
brpoplpush
blmove
```

## **6.5 Set methods**

```txt
sadd
scard
sdiff
sdiffstore
sinter
sintercard
sinterstore
sismember
smembers
smismember
smove
spop
srandmember
srem
sscan
sunion
sunionstore
```

## **6.6 Sorted-set methods**

```txt
zadd
zcard
zcount
zdiff
zdiffstore
zincrby
zinter
zintercard
zinterstore
zlexcount
zmpop
zmscore
zpopmax
zpopmin
zrandmember
zrange
zrangebylex
zrangebyscore
zrangestore
zrank
zrem
zremrangebylex
zremrangebyrank
zremrangebyscore
zrevrange
zrevrangebylex
zrevrangebyscore
zrevrank
zscan
zscore
zunion
zunionstore
bzmpop
bzpopmax
bzpopmin
```

## **6.7 Stream methods**

```txt
xack
xadd
xautoclaim
xclaim
xdel
xgroup
xinfo
xlen
xpending
xrange
xread
xreadgroup
xrevrange
xtrim
```

## **6.8 Geospatial methods**

```txt
geoadd
geodist
geohash
geopos
georadius
georadiusbymember
geosearch
geosearchstore
```

## **6.9 Bit, HyperLogLog, scan, and miscellaneous methods**

```txt
getbit
setbit
bitcount
bitfield
bitfield_ro
bitop
bitpos
pfadd
pfcount
pfmerge
scan
randomkey
keys
rename
renamenx
copy
restore
dump
object
memory
sort
sort_ro
wait
waitaof
```

## **6.10 Specialized generated methods**

| Method                           | Special behavior                                                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `set(key, value, ...args)`       | Supports one trailing structured option object containing `ex`, `px`, `exat`, `pxat`, `nx`, `xx`, `keepttl`/`keepTtl`, and `get` |
| `hset(key, ...values)`           | Flattens one plain object or `Map` into field/value arguments                                                                    |
| `get(key)`                       | Sends `GET`                                                                                                                      |
| `del(...keys)`                   | Flattens key arrays one level                                                                                                    |
| `call(command, ...args)`         | Sends a caller-supplied command token                                                                                            |
| `commandRaw(args, options = {})` | Direct alias to `sendCommand(args, options)`                                                                                     |

## **6.11 Generated async iterators**

| Method                             | Yield shape             |
| ---------------------------------- | ----------------------- |
| `scanIterator(options = {})`       | Individual SCAN values  |
| `sscanIterator(key, options = {})` | Individual SSCAN values |
| `hscanIterator(key, options = {})` | `[field, value]` pairs  |
| `zscanIterator(key, options = {})` | `[member, score]` pairs |

Iterator options include:

```txt
cursor
match
count
type
timeoutMs
signal
```

`type` is inserted into every iterator command, including keyed scans. Redis command support for such combinations is ⚠️ **external Redis behavior**.

> **Generated API boundary**
>
> These methods do not cover every Redis command. Use `sendCommand()`, `commandRaw()`, or `call()` for other commands.

---

# **7. Appendix E — Public-by-Return Surfaces**

## **7.1 Pipeline builder**

Returned by:

```js
redis.pipeline()
```

| Member                | Return                                                                |
| --------------------- | --------------------------------------------------------------------- |
| `add(command)`        | Same Proxy                                                            |
| `raw(command)`        | Same Proxy                                                            |
| `clear()`             | Same Proxy                                                            |
| `length()`            | Number                                                                |
| `commands()`          | Shallow-copied command arrays                                         |
| `exec(options = {})`  | Pipeline Promise                                                      |
| Unknown property call | Queues `[PROPERTY_NAME.toUpperCase(), ...args]` and returns the Proxy |
| `then`                | `undefined`; builder is deliberately non-thenable                     |

`exec()` clears the builder’s captured command list in `finally`.

## **7.2 Transaction chain**

Returned by:

```js
redis.multi();
redis.transaction();
redis.tx();
```

Important public members include:

```txt
command
add
raw
set
get
del
hset
expire
incr
incrBy
xadd
watch
watchNow
unwatch
unwatchNow
key
keys
allKeys
slot
slotInfo
assertSameSlot
commands
toPipeline
preview
clear
reset
clone
isEmpty
isExecuted
isDiscarded
isAborted
state
lastResult
lastError
exec
discard
retryOnAbort
dispose
```

Unknown Proxy method names queue uppercase Redis commands.

The Proxy is deliberately non-thenable.

## **7.3 Fluent key chain**

Returned by:

```js
redis.chain(key);
redis.key(key);
redis.forKey(key);
```

Configuration and builder members include:

```txt
data
value
set
json
asJson
buffer
text
number
expire
ex
expireMs
px
expireAt
exAt
expireAtMs
pxAt
keepTTL
notExists
nx
exists
xx
getOld
returnOld
ifNew
toCommand
command
dryRun
preview
debug
clone
reset
```

Execution and inspection members include:

```txt
save
exec
get
del
delete
ttl
pttl
persist
touch
type
rename
renameNX
renameNx
applyTTL
incr
incrBy
incrByFloat
decr
decrBy
append
strlen
getRange
setRange
hset
hget
hgetall
hdel
hexists
hincrBy
hincrByFloat
slot
slotInfo
sameSlot
assertSameSlot
lock
unlock
getOrSet
metrics
```

## **7.4 Subscription handle**

A subscription handle is both a function and a controller.

| Member                    | Shape                                       |
| ------------------------- | ------------------------------------------- |
| `handle()`                | `Promise<boolean>`; unsubscribe this handle |
| `id`                      | Subscription ID                             |
| `kind`                    | `channel`, `pattern`, or `sharded`          |
| `names`                   | Stored subscription names                   |
| `paused`                  | Boolean                                     |
| `closed`                  | Boolean                                     |
| `ready()`                 | `Promise<handle>`                           |
| `pause()`                 | Same handle                                 |
| `resume()`                | Same handle                                 |
| `unsubscribe()`           | `Promise<boolean>`                          |
| `close()`                 | Alias of `unsubscribe()`                    |
| `on()`, `once()`, `off()` | Event-listener helpers returning the handle |
| `[Symbol.asyncDispose]()` | Unsubscribe Promise                         |

The non-enumerable `handle` field exposes internal subscription state and is 🔒 **internal / unstable**.

## **7.5 Connection lease**

Returned by role acquisition.

| Member                      | Shape                   |
| --------------------------- | ----------------------- |
| `id`                        | Numeric lease ID        |
| `pool`                      | Owning `ConnectionPool` |
| `resource`                  | Borrowed resource       |
| `client`                    | Alias of `resource`     |
| `role`                      | Pool role               |
| `acquiredAt`                | Timestamp               |
| `releasedAt`                | Timestamp               |
| `released`                  | Boolean                 |
| `dirty`                     | Boolean                 |
| `markDirty()`               | Same lease              |
| `release({ destroy } = {})` | `Promise<void>`         |
| `[Symbol.asyncDispose]()`   | Release Promise         |

## **7.6 Namespace wrapper**

`RedisNamespaceClient` exposes:

```txt
key
sendCommand
set
get
del
exists
expire
hset
hget
chain
namespace
withCodec
```

It owns no connection or cleanup lifecycle.

## **7.7 Codec wrapper**

`RedisCodecClient` exposes:

```txt
raw
set
get
mget
hset
hget
sendCommand
```

It owns no connection or cleanup lifecycle.

## **7.8 Tracking cache**

`ClientTrackingCache` exposes:

```txt
has
get
set
remember
getRedis
invalidate
clear
snapshot
close
```

## **7.9 Stream consumer controller**

`streams.process()` resolves to a callable stop controller with:

```txt
stop
pause
resume
close
destroy
metrics
snapshot
health
isRunning
isPaused
isStopped
```

The non-enumerable `controller` property is 🔒 **internal / unstable**.

## **7.10 Fenced lock lease**

A successful lock acquisition returns:

```txt
name
token
fence
value
ttlMs
released
lost
extend()
release()
dispose()
[Symbol.asyncDispose]()
```

## **7.11 Diagnostics facade**

`diagnostics()` returns:

```js
{
  recent(limit),
  snapshot(),
  clear(),
}
```

## **7.12 Lock facade**

`lock(name)` returns:

```js
{
  acquire(options = {}): Promise<FencedLockLease>
}
```

---

# **8. Appendix F — Event Matrix**

## **8.1 Safe-emitted high-level client events**

These events use `_emitSafe()`.

Direct listener exceptions are suppressed. When external observability dispatching is enabled, the client can also dispatch:

```txt
redis:<event>
```

| Event                    | Payload                                       | When it fires                                                       |
| ------------------------ | --------------------------------------------- | ------------------------------------------------------------------- |
| `ready`                  | `{ status: 'ready' }`                         | Main connection becomes ready                                       |
| `reconnecting`           | `{ delay, attempt, error }`                   | Main reconnect is scheduled                                         |
| `end`                    | `undefined`                                   | Main socket readable side ends                                      |
| `error`                  | Error                                         | Main connection reports an error and a client error listener exists |
| `disconnect`             | `{ hadError, status, error }`                 | Main connection emits disconnect                                    |
| `pending:empty`          | `{ pending: 0 }`                              | Pending FIFO reaches or is forced to zero                           |
| `pending:underflow`      | `{ error }`                                   | A normal reply arrives without a pending ticket                     |
| `tombstone:pressure`     | Tombstone statistics and limits               | Timeout tombstone budget is exceeded                                |
| `command:start`          | `{ command, pending, argsPreview, ticketId }` | Direct ticket/envelope creation completes                           |
| `command:timeout`        | `{ command, error }`                          | Direct ticket timeout settles the caller                            |
| `command:abort`          | `{ command, error }`                          | Direct ticket AbortSignal settles the caller                        |
| `publisher:ready`        | `{ writeOnly, replyOff, name }`               | Dedicated publisher becomes ready                                   |
| `publisher:reconnecting` | Connection reconnect info                     | Publisher reconnect is scheduled                                    |
| `publisher:end`          | `undefined`                                   | Publisher readable side ends                                        |
| `publisher:disconnect`   | `{ hadError }`                                | Publisher disconnects                                               |
| `publisher:drain`        | `undefined`                                   | Publisher socket drain event occurs                                 |
| `publisher:error`        | Error                                         | Publisher error occurs and a publisher-error listener exists        |
| `publish`                | `{ channel, fast, bytes, backpressured }`     | `publishFast()` writes or queues a fast publication                 |
| `json:stringify:offload` | `{ channel, thresholdBytes }`                 | `publishJSON()` selects the worker path                             |
| `pool:error`             | `{ role, error }`                             | A role pool reports a background error                              |
| `close`                  | `{ status, graceful }`                        | Graceful or non-graceful `close()` completes                        |
| `close`                  | `{ status, hard: true }`                      | Hard `disconnect()` or `destroy()` runs                             |

## **8.2 Protocol-demultiplexer events**

These also use `_emitSafe()`.

| Event                 | Payload          | Trigger                                              |
| --------------------- | ---------------- | ---------------------------------------------------- |
| `tracking:invalidate` | `{ keys }`       | RESP3 `invalidate` push                              |
| `pubsub:push`         | `{ type, data }` | Recognized RESP3 Pub/Sub push on the main connection |
| `push`                | `{ type, data }` | Other RESP3 push                                     |

Push frames do not shift `pendingQueue`.

## **8.3 Pub/Sub manager events emitted on the client**

These events use ordinary:

```js
client.emit(event, ...args)
```

Listener exceptions are not suppressed by `_emitSafe()`, and these events are not automatically forwarded to the `redis:<event>` dispatcher.

| Event                  | Listener signature                  |
| ---------------------- | ----------------------------------- |
| `subscribe`            | `(channel, count)`                  |
| `unsubscribe`          | `(channel, count)`                  |
| `psubscribe`           | `(pattern, count)`                  |
| `punsubscribe`         | `(pattern, count)`                  |
| `ssubscribe`           | `(channel, count)`                  |
| `sunsubscribe`         | `(channel, count)`                  |
| `message`              | `(channel, payload)`                |
| `pmessage`             | `(pattern, channel, payload)`       |
| `smessage`             | `(channel, payload)`                |
| `message:json`         | `(channel, parsedValue)`            |
| `pmessage:json`        | `(pattern, channel, parsedValue)`   |
| `smessage:json`        | `(channel, parsedValue)`            |
| `pubsub:reconnecting`  | `({ slot, delay, attempt, error })` |
| `pubsub:disconnect`    | `({ slot, ...connectionInfo })`     |
| `pubsub:error`         | `(error, context)`                  |
| `pubsub:json_error`    | `(error, context)`                  |
| `pubsub:overflow`      | `(error, context)`                  |
| `pubsub:handler_error` | `(error, context)`                  |

`pubsub:overflow` is emitted when the incoming task is dropped. The `drop-oldest` branch can remove an older task without emitting this event for that removed task.

## **8.4 Subscription-handle events**

| Event    | Payload                     |
| -------- | --------------------------- |
| `ready`  | Public handle               |
| `error`  | Subscriber connection Error |
| `pause`  | None                        |
| `resume` | None                        |
| `close`  | None                        |

The handle’s `error` event uses standard Node.js EventEmitter semantics.

## **8.5 Stream-manager-local events**

These belong to:

```js
client.streams
```

not directly to `RawNodeRedis`.

```txt
stream:add
group:created
group:exists
consumer:start
consumer:stop
consumer:pause
consumer:resume
message:received
message:processed
message:ack
message:failed
message:retry
message:deadletter
pending:claimed
backpressure
loop:error
```

StreamManager invokes its listeners defensively and can optionally forward separate `redis:stream:*` events to its own configured dispatcher.

## **8.6 Lock event**

| Event       | Payload                  | Behavior                                                    |
| ----------- | ------------------------ | ----------------------------------------------------------- |
| `lock:lost` | `{ name, fence, error }` | Direct ordinary client `emit()` from an auto-renewing lease |

Listener exceptions for `lock:lost` are not suppressed by `_emitSafe()`.

---

# **9. Appendix G — Option and Default Matrix**

## **9.1 Profile defaults**

| Setting                                  |        `compat` |    `enterprise` |
| ---------------------------------------- | --------------: | --------------: |
| `protocol`                               |             `2` |             `2` |
| `failFastWhenClosed`                     |          `true` |          `true` |
| `commandPolicy.mode`                     |        `compat` |        `strict` |
| `commandPolicy.dangerous`                |         `allow` |          `deny` |
| `commandPolicy.unknownClusterKeys`       |      `fallback` |        `reject` |
| `roles.enabled`                          |         `false` |          `true` |
| `timeouts.defaultMs`                     |             `0` |          `5000` |
| `timeouts.maxTombstones`                 |         `10000` |         `10000` |
| `timeouts.maxTombstoneAgeMs`             |         `60000` |         `60000` |
| `timeouts.disconnectOnTombstonePressure` |         `false` |          `true` |
| `observability.enabled`                  |         `false` |          `true` |
| `observability.metrics`                  |          `true` |          `true` |
| `observability.historyLimit`             |           `512` |          `2048` |
| `observability.slowCommandMs`            |           `100` |            `50` |
| `observability.prometheusPrefix`         | `rawnode_redis` | `rawnode_redis` |
| `gracefulShutdown.enabled`               |         `false` |          `true` |
| `gracefulShutdown.timeoutMs`             |          `5000` |         `15000` |
| `security.requireTlsForPassword`         |         `false` |         `false` |
| `bootstrap.setInfo`                      |         `false` |          `true` |
| `bootstrap.ignoreUnsupported`            |          `true` |          `true` |
| Computed `unrefTimers`                   |         `false` |          `true` |

## **9.2 Endpoint, protocol, and connection options**

| Option                 |                  Computed default | Consumer and notes                                                                  |
| ---------------------- | --------------------------------: | ----------------------------------------------------------------------------------- |
| `driver`               |                      `standalone` | Stored by normalizer; factory selects topology before constructing this base client |
| `url`                  |                              None | Supports `redis:`, `rediss:`, and `redis+unix:` parsing                             |
| `host`                 |                       `127.0.0.1` | TCP/TLS endpoint                                                                    |
| `port`                 |                            `6379` | TCP/TLS endpoint                                                                    |
| `path`                 |                       `undefined` | Unix-domain socket path                                                             |
| `family`               |                       `undefined` | Forwarded to `node:net`                                                             |
| `localAddress`         |                       `undefined` | Forwarded to `node:net`                                                             |
| `protocol`             |                               `2` | Normalized to RESP2 or RESP3                                                        |
| `database` / `db`      |                               `0` | Positive database numbers cause `SELECT` bootstrap                                  |
| `username`             |                       `undefined` | Used only with a truthy password during current AUTH bootstrap                      |
| `password`             |                       `undefined` | Enables AUTH/HELLO AUTH bootstrap                                                   |
| `name` / `clientName`  |                       `undefined` | Used for HELLO SETNAME or `CLIENT SETNAME`                                          |
| `tls`                  |                            `null` | `true`, object, or `rediss:` enables Node TLS                                       |
| `readOnly`             |                  False by absence | Exact `true` adds `READONLY` bootstrap                                              |
| `autoConnect`          |                            `true` | Constructor connects unless lazy mode is enabled                                    |
| `lazyConnect`          |                           `false` | Suppresses constructor auto-connect when true                                       |
| `keepAlive`            |                            `true` | Calls `socket.setKeepAlive()`                                                       |
| `keepAliveDelay`       |                            `5000` | Keepalive delay                                                                     |
| `noDelay`              |                            `true` | Calls `socket.setNoDelay(true)`                                                     |
| `connectTimeout`       |                           `10000` | Lower connection timer and default high-level connect wait                          |
| `socketTimeout`        |                               `0` | Socket inactivity timeout; zero disables                                            |
| `idleTimeout`          |                               `0` | Used when `socketTimeout` is zero                                                   |
| `closeTimeout`         |                            `2000` | Default lower connection close timeout                                              |
| `autoReconnect`        |                            `true` | Enables reconnect after non-manual close                                            |
| `retryStrategy`        | `times => min(times * 100, 3000)` | Returns reconnect delay or nullish to stop                                          |
| `reconnectJitter`      |                            `true` | Enables jitter                                                                      |
| `reconnectJitterRatio` |                            `0.15` | Jitter ratio                                                                        |
| `maxReconnectAttempts` |                        `Infinity` | Reconnect-attempt limit                                                             |
| `unrefTimers`          |                 Profile-dependent | Used by connection and command-ticket timers                                        |

## **9.3 Queueing and write batching**

| Option                 |    Default | Meaning                                                         |
| ---------------------- | ---------: | --------------------------------------------------------------- |
| `failFastWhenOffline`  |    `false` | Reject instead of retaining an offline envelope                 |
| `maxOfflineQueue`      |     `1000` | Offline envelope-count limit                                    |
| `maxOfflineQueueBytes` | `67108864` | Offline encoded-byte limit                                      |
| `offlineQueueStrategy` |    `error` | `error`, `drop-oldest`, or `drop-newest`                        |
| `batchThreshold`       |    `16384` | Online batch size that triggers immediate flush                 |
| `maxWriteBatchBytes`   | `67108864` | Existing-batch rollover threshold                               |
| `maxWriteBatchParts`   |    `65536` | Existing-batch part rollover threshold                          |
| `flushBudgetParts`     |     `8192` | Maximum parts processed by one flush invocation                 |
| `maxPendingCommands`   |        `0` | Reporting input only; does not bound `WireReplyQueue`           |
| `failFastWhenClosed`   |     `true` | Reject new high-level commands after client close/closing state |

## **9.4 Parser options**

Accepted under `parserOptions` or the compatibility `parser` object.

| Option                      |                      Default |
| --------------------------- | ---------------------------: |
| `protocol`                  | Derived from client protocol |
| `maxBufferedBytes`          |                     `64 MiB` |
| `maxReplyBytes`             |                     `64 MiB` |
| `maxBulkBytes`              |                     `32 MiB` |
| `maxArrayLength`            |                    `1000000` |
| `maxLineBytes`              |                      `1 MiB` |
| `maxDepth`                  |                        `256` |
| `returnBuffers`             |                       `true` |
| `bigint`                    |                      `false` |
| `mapsAsObjects`             |                      `false` |
| `setsAsArrays`              |                      `false` |
| `pushAsArray`               |                      `false` |
| `strict`                    |                       `true` |
| `metrics`                   |                      `false` |
| `resetOnProtocolError`      |                       `true` |
| `compactAfterChunks`        |                         `64` |
| `copyBulkStringsBelowBytes` |                          `0` |

## **9.5 Bootstrap and security**

| Option                           | Default or computation                | Notes                                                               |
| -------------------------------- | ------------------------------------- | ------------------------------------------------------------------- |
| `bootstrap.hello`                | Profile value, forced true for RESP3  | Controls HELLO bootstrap                                            |
| `bootstrap.setInfo`              | Profile-dependent                     | Adds optional `CLIENT SETINFO` commands                             |
| `bootstrap.ignoreUnsupported`    | `true`                                | Allows optional unsupported/NOPERM bootstrap failures to be ignored |
| `bootstrap.commands`             | Empty by absence                      | Arbitrary current-source custom bootstrap commands                  |
| `clientInfo.libraryName`         | `rawnode`                             | Used by `CLIENT SETINFO`                                            |
| `clientInfo.libraryVersion`      | `2.0.0-enterprise`                    | Used by `CLIENT SETINFO`                                            |
| `security.requireTlsForPassword` | `false`                               | Constructor guard for normalized password configuration             |
| `security.redact`                | `true`                                | Normalized but not consumed by current command-preview code         |
| `observability.redact`           | Effective `true` unless exactly false | Actual client command-preview switch                                |

## **9.6 Publisher options**

| Option                      |             Default | Meaning                                    |
| --------------------------- | ------------------: | ------------------------------------------ |
| `publisher.enabled`         |             `false` | Construct a dedicated publisher connection |
| `publisher.replyOff`        |              `true` | Request `CLIENT REPLY OFF` after bootstrap |
| `publisher.writeOnly`       |              `true` | Remove the parser after bootstrap          |
| `publisher.useForPublish`   |             `false` | Route `publish()` through publisher        |
| `publisher.fallbackToMain`  |              `true` | Fall back only when `publishFast()` throws |
| `publisher.name`            | Inherit client name | Publisher connection name                  |
| `publisher.maxOfflineQueue` | Inherit main option | Optional publisher-specific count override |

## **9.7 Pub/Sub options**

| Option                                       |     Effective default | Meaning                                                           |
| -------------------------------------------- | --------------------: | ----------------------------------------------------------------- |
| `pubsub.poolSize`                            |                   `1` | Maximum lazy subscriber connection slots                          |
| `pubsub.returnBuffers`                       |               `false` | Deliver raw payloads as strings unless explicitly true            |
| `pubsub.maxHandlerConcurrency`               |                  `64` | Global ordinary-handler concurrency                               |
| `pubsub.maxBacklog`                          |               `10000` | Handler backlog limit                                             |
| `pubsub.handlerOverflow` / `pubsub.overflow` |         `drop-oldest` | Handler overflow behavior                                         |
| `pubsub.handlerTimeoutMs`                    |                   `0` | Handler timeout reporting; zero disables                          |
| `pubsub.json.enabled`                        |               `false` | Stored manager flag; JSON methods themselves mark handles as JSON |
| `pubsub.json.thresholdBytes`                 |               `65536` | Worker parse threshold                                            |
| `pubsub.json.detect`                         |                `true` | Attempt object/array-looking payloads only                        |
| `pubsub.json.overflow`                       |              `reject` | JSON parse-pool overflow policy                                   |
| `pubsub.json.maxInFlight`                    | `4096`, minimum `128` | Parse-pool in-flight limit                                        |
| `pubsub.json.workers`                        |   CPU-derived by pool | Lazy worker count                                                 |
| `pubsub.json.preserveOrder`                  |                `true` | Maintain per-channel parse scheduling chains                      |

The manager does not forward JSON parse-pool queue size, payload limit, or worker-unref options.

## **9.8 JSON stringify options**

| Option                   |          Client/pool default | Meaning                                                               |
| ------------------------ | ---------------------------: | --------------------------------------------------------------------- |
| `json.stringify.enabled` |                      `false` | Enable worker eligibility                                             |
| `json.stringify.mode`    |                       `auto` | `auto`, `always`, or `never`; unknown values use automatic heuristics |
| `thresholdBytes`         |                      `65536` | String/binary threshold                                               |
| `arrayThreshold`         |                       `4096` | Array-length threshold                                                |
| `objectKeyThreshold`     |                       `1024` | Own-key threshold                                                     |
| `workers`                |   CPU-derived, capped at `4` | Lazy pool worker count                                                |
| `maxInFlight`            | `4096`, client minimum `128` | Pool-wide active jobs                                                 |
| `maxWorkerInFlight`      |                      Derived | Per-worker active jobs                                                |
| `maxQueued`              |                          `0` | Waiting queue disabled                                                |
| `maxQueuedBytes`         |                     `64 MiB` | Estimated waiting-byte limit                                          |
| `overflow`               |                       `sync` | Pool overflow policy and client fallback selector                     |
| `strategy`               |                       `auto` | Worker selection strategy                                             |
| `timeoutMs`              |                          `0` | Default worker-job timeout                                            |
| `closeTimeoutMs`         |                       `5000` | Pool default close timeout                                            |
| `respawn`                |                       `true` | Respawn failed workers                                                |
| `maxRespawnsPerWorker`   |                         `10` | Respawn budget                                                        |
| `respawnWindowMs`        |                      `60000` | Respawn accounting window                                             |
| `respawnBackoffMs`       |                        `250` | Initial linear backoff unit                                           |
| `respawnBackoffMaxMs`    |                       `5000` | Backoff cap                                                           |
| `workerOptions`          |                         `{}` | Worker serialization policy                                           |
| `serialization`          |                 Legacy alias | Used only when `workerOptions` is absent                              |

The client does not forward `unrefWorkers` or `unrefTimers`; the pool defaults remain false.

## **9.9 Role-pool options**

| Role             | Computed fallback maximum |
| ---------------- | ------------------------: |
| `blocking`       |                      `16` |
| `transaction`    |                       `8` |
| Other role names |                       `2` |

Generic fallbacks:

```txt
min = 0
acquireTimeoutMs = 5000
idleTimeoutMs = 30000
maxWaiters = 2048 from ConnectionPool
```

Enterprise profile overrides include:

| Role          |  Max | Max waiters |
| ------------- | ---: | ----------: |
| `blocking`    | `16` |      `4096` |
| `transaction` |  `8` |      `2048` |
| `monitor`     |  `1` |        `32` |
| `topology`    |  `2` |       `128` |

First pool creation fixes the effective settings for that role.

## **9.10 Tracking cache options**

| Option              |                                            Default |
| ------------------- | -------------------------------------------------: |
| `tracking.enabled`  |                                            `false` |
| `tracking.mode`     |                                            `optin` |
| `tracking.noloop`   |                                             `true` |
| `tracking.required` |                                   False by absence |
| `tracking.prefixes` |                                   Empty by absence |
| `tracking.cache`    | Enabled object by default when tracking is enabled |
| Cache `maxEntries`  |                                            `10000` |
| Cache `maxBytes`    |                                           `64 MiB` |
| Cache `ttlMs`       |                                                `0` |

## **9.11 Manager options**

| Manager           | Important defaults                                                                                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scripts           | `maxScripts: 10000`, `maxScriptBytes: 512 KiB`, `maxKeys: 100000`, `maxArgs: 100000`, `maxInFlightLoads: 4096`, `noscriptStrategy: load-then-evalsha`, `validateClusterKeys: true` |
| Streams           | `strict: false`, `maxFieldCount: 100000`, `maxConsumers: 10000`, `observability: true`, `jsonFields: false`                                                                        |
| Functions         | `prefix: rawnode`, `maxLibraries: 1000`, `maxSourceBytes: 1 MiB`, `concurrency: 4`                                                                                                 |
| Primitives        | `prefix: rawnode`                                                                                                                                                                  |
| Key chain         | `allowNull: true`, `allowUndefined: false`, `json: false`, `parseJson: false`, `redact: true`, `validateClusterKeys: true`                                                         |
| Transaction chain | `validateClusterKeys: true`, `commandLimit: 100000`, `timeoutMs: 0`, `isolate: true`, `acquireTimeoutMs: 5000`, `destroyLeaseOnError: true`                                        |

## **9.12 Observability and health**

| Option                           |                                    Default |   |        |
| -------------------------------- | -----------------------------------------: | - | ------ |
| `observability.enabled`          | Profile-dependent external dispatch switch |   |        |
| `observability.metrics`          |                                     `true` |   |        |
| `observability.maxSeries`        |                       `4096`, minimum `32` |   |        |
| `observability.historyLimit`     |                          Profile-dependent |   |        |
| `observability.prometheusPrefix` |                            `rawnode_redis` |   |        |
| `health.maxPendingCommands`      |                        `maxPendingCommands |   | 10000` |
| `health.maxTopologyAgeMs`        |                                    `90000` |   |        |

`slowCommandMs` and `maxTopologyAgeMs` are normalized but not consumed by the current base client’s operational logic.

---

# **10. Appendix H — Error-Code Matrix**

## **10.1 Client-originated codes**

| Code                             | Trigger                                                                                     | Delivery surface                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `REDIS_CLIENT_ERROR`             | Default `RawNodeRedisError` code                                                            | Throw, rejection, or wrapped failure depending caller               |
| `REDIS_COMMAND_INVALID`          | Invalid command array, invalid pipeline command form, or non-Buffer `publishBuffer()` input | Rejected Promise; some manager constructors can throw synchronously |
| `REDIS_CONNECT_ABORTED`          | High-level connect wait is aborted                                                          | Rejected `connectAsync()` Promise                                   |
| `REDIS_CONNECT_TIMEOUT`          | High-level connect wait timer expires                                                       | Rejected `connectAsync()` Promise                                   |
| `REDIS_DISCONNECT`               | Client synthesizes a connection-loss Error when none was supplied                           | Pending rejection cause and disconnect event                        |
| `REDIS_RESPONSE_WITHOUT_PENDING` | Normal reply arrives without a ticket                                                       | `pending:underflow` event and metrics                               |
| `REDIS_TOMBSTONE_PRESSURE`       | Timeout tombstones exceed configured count or age budget                                    | Bulk pending rejection and optional reconnect                       |
| `REDIS_CLIENT_CLOSED`            | New command after close/closing state, or shutdown rejects pending work                     | Rejected command Promise                                            |
| `REDIS_COMMAND_ENCODE_FAILED`    | Command, pipeline, or acknowledged publish encoding fails                                   | Rejected Promise                                                    |
| `REDIS_COMMAND_NOT_ADMITTED`     | `connection.submit()` unexpectedly throws                                                   | Rejected command or pipeline ticket                                 |
| `REDIS_COMMAND_ABORTED`          | Command ticket AbortSignal settles caller                                                   | Rejected command/pipeline ticket                                    |
| `REDIS_COMMAND_TIMEOUT`          | Command ticket timer settles caller                                                         | Rejected command/pipeline ticket                                    |
| `REDIS_COMMAND_DENIED`           | Local policy denies a recognized dangerous command                                          | Rejected Promise with `not_admitted`                                |
| `REDIS_PUBLISHER_NOT_READY`      | `publishFast()` is called without a publisher object                                        | Synchronous throw                                                   |
| `REDIS_DRAIN_DISCONNECT`         | Drain wait observes disconnect                                                              | Rejected drain Promise, subject to current event ordering           |
| `REDIS_DRAIN_ABORTED`            | High-level pending-reply drain is aborted                                                   | Rejected drain Promise                                              |
| `REDIS_DRAIN_TIMEOUT`            | Drain stage timer expires                                                                   | Rejected drain Promise                                              |
| `REDIS_QUIT_FAILED`              | `QUIT` command rejects                                                                      | Rejected `quit()` Promise after cleanup attempt                     |

## **10.2 Transport codes**

| Code                                             | Meaning                                                                   |
| ------------------------------------------------ | ------------------------------------------------------------------------- |
| `REDIS_CONNECTION_ERROR`                         | Default connection error                                                  |
| `REDIS_CONNECTION_CLOSED`                        | Connection is closed or queued/write-batch work is discarded during close |
| `REDIS_CONNECTION_RESTARTED`                     | Manual/tombstone reconnect restarts transport                             |
| `REDIS_CONNECT_DISCONNECT`                       | Connection closes before becoming ready                                   |
| `REDIS_CONNECT_TIMEOUT`                          | Lower connection timer expires                                            |
| `REDIS_NOT_READY`                                | Fail-fast offline admission                                               |
| `REDIS_OFFLINE_QUEUE_OVERFLOW`                   | Offline count or byte limit exceeded under `error`                        |
| `REDIS_OFFLINE_QUEUE_DROPPED`                    | Offline overflow strategy drops an envelope                               |
| `REDIS_INVALID_WRITE`                            | Invalid chunk shape                                                       |
| `REDIS_COMMAND_WRITE_FAILED`                     | `socket.write()` throws                                                   |
| `REDIS_WRITE_BATCH_DISCARDED`                    | Online batch is discarded                                                 |
| `REDIS_SOCKET_NOT_AVAILABLE`                     | Raw bootstrap/write path has no socket                                    |
| `REDIS_SOCKET_TIMEOUT`                           | Node socket timeout fires                                                 |
| `REDIS_SOCKET_ERROR`                             | Socket reports an error                                                   |
| `REDIS_SOCKET_CLOSED`                            | Socket closes without `hadError`                                          |
| `REDIS_SOCKET_CLOSED_WITH_ERROR`                 | Socket closes with `hadError`                                             |
| `REDIS_RECONNECT_EXHAUSTED`                      | Reconnect-attempt limit is exceeded                                       |
| `REDIS_BOOTSTRAP_FAILED`                         | Required bootstrap stage fails                                            |
| `REDIS_WRITABLE_TIMEOUT`                         | `whenWritable()` timer expires                                            |
| `REDIS_DRAIN_DISCONNECT` / `REDIS_DRAIN_TIMEOUT` | Lower connection drain fails                                              |

## **10.3 Pool and wrapper codes**

| Origin                      | Codes                                                                                                                              |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `ConnectionPool`            | `REDIS_POOL_CLOSED`, `REDIS_POOL_ABORTED`, `REDIS_POOL_WAITERS_EXCEEDED`, `REDIS_POOL_ACQUIRE_TIMEOUT`, `REDIS_POOL_CREATE_FAILED` |
| Namespace/key specification | `REDIS_KEY_TOO_LONG`, `REDIS_KEYSPEC_UNKNOWN`, `REDIS_KEYSPEC_ERROR`                                                               |
| Primitives                  | `REDIS_LOCK_NOT_ACQUIRED`, `REDIS_OPERATION_ABORTED`                                                                               |

## **10.4 Transaction and key-chain codes**

| Origin             | Codes                                                                                                                                                                                                                                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TransactionChain` | `TX_ERROR`, `TX_INVALID_COMMAND`, `TX_INVALID_STATE`, `TX_WATCH_FAILED`, `TX_CLUSTER_CROSS_SLOT`, `TX_TIMEOUT`, `TX_ABORTED`, `TX_EXEC_FAILED`, `TX_DISCARD_FAILED`, `TX_ALREADY_EXECUTED`, `TX_ALREADY_DISCARDED`, `TX_CLIENT_MISSING_SEND_COMMAND`, `TX_LEASE_ACQUIRE_FAILED`, `TX_LEASE_INVALID` |
| `KeyMutationChain` | `CHAIN_ERROR`, `CHAIN_INVALID_KEY`, `CHAIN_INVALID_VALUE`, `CHAIN_INVALID_TTL`, `CHAIN_OPTION_CONFLICT`, `CHAIN_MISSING_VALUE`, `CHAIN_JSON_STRINGIFY_FAILED`, `CHAIN_JSON_PARSE_FAILED`, `CHAIN_INVALID_COMMAND`, `CHAIN_CLUSTER_CROSS_SLOT`, `CHAIN_CLIENT_MISSING_SEND_COMMAND`                  |

## **10.5 Script, Function, and Stream codes**

| Origin            | Codes                                                                                                                                                                                                                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ScriptManager`   | `SCRIPT_MANAGER_ERROR`, `SCRIPT_INVALID_NAME`, `SCRIPT_INVALID_SOURCE`, `SCRIPT_INVALID_KEYS`, `SCRIPT_INVALID_ARGS`, `SCRIPT_NOT_DEFINED`, `SCRIPT_CLUSTER_CROSS_SLOT`, `SCRIPT_LOAD_FAILED`, `SCRIPT_SHA_MISMATCH`, `SCRIPT_NOSCRIPT`, `SCRIPT_TIMEOUT`, `SCRIPT_MANAGER_CLOSED`                                       |
| `FunctionManager` | `REDIS_FUNCTION_NAME_INVALID`, `REDIS_FUNCTION_SOURCE_INVALID`, `REDIS_FUNCTION_SOURCE_TOO_LARGE`, `REDIS_FUNCTION_REGISTRY_FULL`, `REDIS_FUNCTION_NOT_REGISTERED`, `REDIS_FUNCTION_MANAGER_CLOSED`                                                                                                                      |
| `StreamManager`   | `STREAM_ERROR`, `STREAM_INVALID_KEY`, `STREAM_INVALID_GROUP`, `STREAM_INVALID_CONSUMER`, `STREAM_INVALID_ID`, `STREAM_INVALID_DATA`, `STREAM_INVALID_HANDLER`, `STREAM_CONSUMER_EXISTS`, `STREAM_BACKPRESSURE`, `STREAM_GROUP_CREATE_FAILED`, `STREAM_CLAIM_FAILED`, `STREAM_DEADLETTER_FAILED`, `STREAM_HANDLER_FAILED` |

## **10.6 Encoder and parser codes**

Canonical encoder errors are normally wrapped by `REDIS_COMMAND_ENCODE_FAILED` in the high-level command path.

```txt
RESP_ENCODER_ERROR
RESP_ENCODER_ARGS_NOT_ARRAY
RESP_ENCODER_EMPTY_COMMAND
RESP_ENCODER_TOO_MANY_ARGUMENTS
RESP_ENCODER_UNDEFINED_ARGUMENT
RESP_ENCODER_INVALID_NUMBER
RESP_ENCODER_UNSUPPORTED_ARGUMENT
RESP_ENCODER_BULK_TOO_LARGE
RESP_ENCODER_COMMAND_TOO_LARGE
RESP_ENCODER_PIPELINE_NOT_ARRAY
RESP_ENCODER_PIPELINE_COMMAND_NOT_ARRAY
RESP_ENCODER_PIPELINE_TOO_LARGE
RESP_ENCODER_PUBLISH_PAYLOAD_NOT_BUFFER
```

Parser errors can retain these codes when wrapped by the connection:

```txt
RESP_PROTOCOL_ERROR
RESP_UNKNOWN_TYPE
RESP_UNSUPPORTED_TYPE
RESP_BUFFER_OVERFLOW
RESP_BULK_TOO_LARGE
RESP_ARRAY_TOO_LARGE
RESP_LINE_TOO_LONG
RESP_MAX_DEPTH_EXCEEDED
RESP_INVALID_INTEGER
RESP_INVALID_BULK_LENGTH
RESP_INVALID_ARRAY_LENGTH
RESP_INVALID_CRLF
```

## **10.7 JSON stringify worker/pool codes**

```txt
JSON_STRINGIFY_ERROR
JSON_STRINGIFY_POOL_ABORTED
JSON_STRINGIFY_POOL_TIMEOUT
JSON_STRINGIFY_POOL_OVERFLOW
JSON_STRINGIFY_POOL_CLOSING
JSON_STRINGIFY_POOL_CLOSED
JSON_STRINGIFY_POOL_DESTROYED
JSON_STRINGIFY_POSTMESSAGE_FAILED
JSON_STRINGIFY_WORKER_ERROR
JSON_STRINGIFY_WORKER_EXIT
JSON_STRINGIFY_WORKER_RESPAWN_LIMIT
JSON_STRINGIFY_BIGINT
JSON_STRINGIFY_CIRCULAR
JSON_STRINGIFY_UNSUPPORTED_VALUE
JSON_STRINGIFY_OUTPUT_TOO_LARGE
JSON_STRINGIFY_TRANSFER_FAILED
JSON_STRINGIFY_BAD_MESSAGE
JSON_STRINGIFY_MISSING_ID
JSON_STRINGIFY_WORKER_PROTOCOL_VERSION
JSON_STRINGIFY_INTERNAL_ERROR
```

Worker/pool errors reach `publishJSON()` callers only when strict rejection applies or a subsequent synchronous fallback also fails.

## **10.8 Pub/Sub JSON parse worker/pool codes**

```txt
JSON_POOL_ERROR
JSON_POOL_ABORTED
JSON_POOL_TIMEOUT
JSON_POOL_OVERFLOW
JSON_POOL_CLOSING
JSON_POOL_CLOSED
JSON_POOL_DESTROYED
JSON_WORKER_ERROR
JSON_WORKER_EXIT
JSON_WORKER_RESPAWN_LIMIT
JSON_PARSE_ERROR
JSON_PAYLOAD_TOO_LARGE
JSON_PAYLOAD_UNSUPPORTED
JSON_TEXT_EMPTY
JSON_MAX_DEPTH_EXCEEDED
JSON_WORKER_BAD_MESSAGE
JSON_WORKER_MISSING_ID
JSON_WORKER_PROTOCOL_VERSION
JSON_WORKER_INTERNAL_ERROR
```

These are reported through `pubsub:json_error` for JSON subscription parsing.

## **10.9 Uncoded validation errors**

Current APIs can also produce ordinary `TypeError` or `Error` instances without a code, including:

* Invalid `withRole()` handler.
* Invalid `withTransaction()` handler.
* Empty subscription names.
* Subscription creation after Pub/Sub shutdown.
* Invalid codec shape.
* Missing wrapper clients.
* Invalid manager constructor inputs.

---

# **11. Appendix I — Lifecycle State Matrix**

## **11.1 High-level client status**

| Status         | Set by                                                   |
| -------------- | -------------------------------------------------------- |
| `wait`         | Initial construction                                     |
| `connecting`   | `connect()`                                              |
| `ready`        | Main connection `ready` event                            |
| `reconnecting` | Main connection `reconnecting` event                     |
| `ended`        | Main connection `end` event                              |
| `disconnected` | Main connection `disconnect` event                       |
| `closing`      | Staged `close()` after Stream stop stage                 |
| `closed`       | Completed `close()`, hard `disconnect()`, or `destroy()` |

`destroyed` is a Boolean flag, not a high-level `status` string.

## **11.2 Main `RedisConnection` states**

```txt
wait
resolving
connecting
tls_connecting
bootstrapping
authenticating
selecting
configuring
ready
reconnecting
closing
closed
ended
```

`isConnecting()` recognizes:

```txt
resolving
connecting
tls_connecting
bootstrapping
authenticating
selecting
configuring
reconnecting
```

## **11.3 High-level flag behavior**

| Operation           |                `_closed` |                   `_closing` | `_destroyed` |
| ------------------- | -----------------------: | ---------------------------: | -----------: |
| Construction        |                  `false` |                      `false` |      `false` |
| Active `close()`    | `false` until completion | `true` after Stream stopping |    Unchanged |
| Completed `close()` |                   `true` |                      `false` |    Unchanged |
| `disconnect()`      |                   `true` |                    Unchanged |    Unchanged |
| First `destroy()`   |        Set by disconnect |                    Unchanged |       `true` |
| `connect()`         |                  `false` |                      `false` |      `false` |

---

# **12. Appendix J — Ticket, Envelope, and Delivery States**

## **12.1 Command ticket states**

```txt
created
admitted
committed
written
timed_out
aborted
resolved
rejected
late_reply_discarded
```

## **12.2 Envelope states**

```txt
created
offline
committed
writing
written
expired
rejected
dropped
```

## **12.3 Main lifecycle flow**

```txt
CommandTicket: created
        │
        ▼
connection.submit(envelope)
        │
        ├─ offline ─► admitted / queued_offline
        │
        └─ online  ─► admitted
                         │
                         ▼
                  envelope.commit()
                         │
                         ├─ ticket -> committed
                         └─ pendingQueue.push(ticket)
                         │
                         ▼
                  socket.write(parts)
                         │
                         ▼
               ticket -> written
                         │
              ┌──────────┴──────────┐
              ▼                     ▼
       reply received         caller timeout/abort
              │                     │
              ▼                     ▼
      resolved/rejected        tombstone if committed
                                    │
                                    ▼
                              late reply consumed
```

---

# **13. Appendix K — Basic Metrics Field Matrix**

| Field                        | Current meaning                                                                              |
| ---------------------------- | -------------------------------------------------------------------------------------------- |
| `status`                     | High-level client status at read time                                                        |
| `ready`                      | Main connection readiness                                                                    |
| `commandsSent`               | Tickets committed into the reply FIFO                                                        |
| `commandsResolved`           | Non-late successful replies                                                                  |
| `commandsRejected`           | Current paths that increment command rejection accounting; not every bulk shutdown rejection |
| `redisErrors`                | Redis Error replies and selected Redis-origin connection errors                              |
| `localErrors`                | Selected local, transport, and publisher errors                                              |
| `pending`                    | Live committed pending-ticket count                                                          |
| `maxPendingSeen`             | Maximum committed pending count since basic-metric epoch                                     |
| `pendingUnderflows`          | Normal replies without matching tickets                                                      |
| `lateReplies`                | Successful replies received after caller timeout/abort                                       |
| `timeouts`                   | Direct and pipeline ticket timeouts                                                          |
| `aborts`                     | Direct and pipeline ticket aborts                                                            |
| `ambiguousWrites`            | Timeout/abort cases considered ambiguous                                                     |
| `deniedCommands`             | Direct `sendCommand()` policy denials                                                        |
| `pushes`                     | Generic demultiplexer `push` events only                                                     |
| `pipelines`                  | Non-empty pipeline preparations                                                              |
| `pipelineCommands`           | Commands included in those pipelines                                                         |
| `publishes`                  | Specialized publish attempts                                                                 |
| `publishBytes`               | Estimated publication payload bytes                                                          |
| `publisherWrites`            | `publishFast()` calls reaching publisher `write()`                                           |
| `pubsubMessages`             | Defined but not incremented by the current Pub/Sub integration                               |
| `jsonStringifyOffloads`      | Calls selected for a JSON worker attempt                                                     |
| `jsonStringifySyncFallbacks` | Every client-side synchronous stringify path                                                 |
| `reconnects`                 | Main connection reconnecting events                                                          |
| `disconnects`                | Main connection disconnect events                                                            |
| `closes`                     | Completed high-level `close()` calls                                                         |
| `destroys`                   | First `destroy()` call                                                                       |
| `uptimeMs`                   | Time since construction or last basic `resetMetrics()`                                       |
| `lastError`                  | Selective `{ code, message, at }` record                                                     |
| `enterprise`                 | Labeled `RedisMetrics.snapshot()` regardless of active profile                               |

## **13.1 Labeled client metric names**

Current client paths can update:

```txt
pending_underflows_total
pending_commands
command_errors_total
late_replies_total
commands_total
command_duration_seconds
tombstones
oldest_tombstone_age_seconds
tombstone_pressure_total
timeouts_total
aborts_total
denied_commands_total
```

`resetMetrics()` does not reset these labeled series.

---

# **14. Appendix L — Capability Matrix**

| Field            | Value/calculation                 | What it proves                                       |
| ---------------- | --------------------------------- | ---------------------------------------------------- |
| `standalone`     | `true`                            | This base client identifies as standalone            |
| `cluster`        | `false`                           | Base client does not own Cluster routing             |
| `sentinel`       | `false`                           | Base client does not own Sentinel discovery          |
| `protocol`       | Normalized option                 | Configured RESP protocol                             |
| `resp3`          | `protocol === 3`                  | RESP3 was configured                                 |
| `tls`            | Boolean of normalized TLS options | TLS configuration is present                         |
| `acl`            | Username or password configured   | Credential options are present                       |
| `clientTracking` | RESP3 and tracking enabled        | Tracking was configured                              |
| `functions`      | `true`                            | Function-manager surface exists                      |
| `streams`        | `true`                            | Stream-manager surface exists                        |
| `scripting`      | `true`                            | Script-manager surface exists                        |
| `pubsub`         | `true`                            | Pub/Sub surface exists                               |
| `shardedPubSub`  | `protocol === 3`                  | Client declares sharded Pub/Sub for configured RESP3 |
| `rolePools`      | `true`                            | Explicit role-pool APIs exist                        |

These values do not independently prove Redis server version, command support, authentication success, or authorization.

---

# **15. Appendix M — Return-Shape Matrix**

| API                                    | Return shape                                                                                                      |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `connect()`                            | Same `RawNodeRedis` instance                                                                                      |
| `connectAsync()`                       | `Promise<RawNodeRedis>`                                                                                           |
| `sendCommand()`                        | Promise for raw parser result                                                                                     |
| Empty direct pipeline                  | `[]`, or `{ results: [], commands: [], count: 0 }` in detailed mode                                               |
| Successful direct pipeline             | Result array                                                                                                      |
| Detailed direct pipeline               | `{ results, commands, count }`                                                                                    |
| `pipeline()`                           | Non-thenable Proxy builder                                                                                        |
| `multi()` / chain-form `transaction()` | Non-thenable `TransactionChain` Proxy                                                                             |
| Detailed transaction                   | `{ ok, aborted, transactionId, state, multi, queued, results, commands, watchedKeysCount, keySlots, durationMs }` |
| `chain()`                              | `KeyMutationChain`                                                                                                |
| Key-chain preview                      | `{ key, slot, command, args, redacted }`                                                                          |
| `subscribe*()`                         | Callable subscription handle                                                                                      |
| `unsubscribe*()`                       | `Promise<number>` counting closed local handles                                                                   |
| `publishFast()`                        | Immediate Boolean                                                                                                 |
| Main `publish()`                       | Promise for Redis parser result                                                                                   |
| Publisher-routed `publish()`           | Promise resolving with `-1`                                                                                       |
| `spublish()`                           | Normal command Promise                                                                                            |
| `duplicate()`                          | New instance of `this.constructor`                                                                                |
| `acquireRole()`                        | `Promise<ConnectionLease>`                                                                                        |
| `withRole()`                           | Promise for handler result                                                                                        |
| `namespace()`                          | `RedisNamespaceClient`                                                                                            |
| `withCodec()`                          | `RedisCodecClient`                                                                                                |
| `trackingCache()`                      | `ClientTrackingCache`                                                                                             |
| `rateLimit()`                          | `{ allowed, count, remaining, limit, resetAt, retryAfterMs }`                                                     |
| Successful `idempotent()`              | `{ executed: true, duplicate: false, value }`                                                                     |
| Duplicate `idempotent()`               | `{ executed: false, duplicate: true }`                                                                            |
| `forEachNode()`                        | Promise for `[handlerResult]`                                                                                     |
| `drain()`                              | `Promise<true>`                                                                                                   |
| `diagnostics()`                        | `{ recent, snapshot, clear }`                                                                                     |
| `prometheus()`                         | Prometheus text string                                                                                            |
| `metrics()`                            | Basic metrics plus `enterprise` labeled snapshot                                                                  |
| `snapshot()`                           | Comprehensive nested operational object                                                                           |
| `health()`                             | Compatibility status fields, probes, and subsystem health                                                         |
| `close()` / `quit()`                   | `Promise<void>`                                                                                                   |
| `disconnect()` / `destroy()`           | `undefined`                                                                                                       |

---

# **16. Appendix N — Cleanup and Ownership Matrix**

| Resource                   | Owner                   | Normal cleanup                                | Hard cleanup                                  |
| -------------------------- | ----------------------- | --------------------------------------------- | --------------------------------------------- |
| Main connection            | Client                  | Awaited near end of `close()`                 | Immediate `disconnect()`                      |
| Dedicated publisher        | Client                  | Awaited close with optional local write drain | Immediate disconnect                          |
| Subscriber connections     | `PubSubManager`         | Manager close after local handle removal      | Manager disconnect                            |
| Subscription handle        | Caller until removal    | `unsubscribe()` or parent close               | Marked closed by hard manager cleanup         |
| Role pool                  | Parent client           | Pools closed with `Promise.allSettled()`      | Close initiated without awaiting              |
| Role lease                 | Caller                  | `release()`                                   | Parent pool close can destroy active resource |
| Manual duplicate           | Caller                  | Duplicate `close()`                           | Caller-owned hard disconnect                  |
| Stream consumer            | StreamManager/caller    | `stop()` or parent graceful close             | **Not stopped by parent hard disconnect**     |
| Tracking cache             | Parent client           | Listener removed and local entries cleared    | Same local cleanup                            |
| Function manager           | Parent client           | `close()`                                     | `close()`                                     |
| Script manager             | Remains attached        | **Not closed by parent client**               | **Not closed by parent client**               |
| JSON stringify pool        | Parent client           | Graceful pool close with destroy fallback     | Immediate pool destroy                        |
| Pub/Sub JSON parse pool    | PubSubManager           | Destroyed during manager cleanup              | Destroyed                                     |
| Namespace wrapper          | No independent resource | None                                          | None                                          |
| Codec wrapper              | No independent resource | None                                          | None                                          |
| Fenced lock lease          | Caller                  | `release()`                                   | Not automatically released                    |
| Primitive fence key        | Redis state             | Not removed by lock release                   | Not removed by client cleanup                 |
| Diagnostics/health objects | Client memory           | No dedicated close                            | No dedicated close                            |

## **16.1 `close()` ordering**

```txt
1. Stop Stream consumers, best effort
2. Enter high-level closing state
3. Drain or reject committed pending tickets
4. Close Pub/Sub
5. Close role pools
6. Close tracking cache
7. Close Function manager
8. Close JSON stringify pool
9. Close dedicated publisher
10. Close main connection
11. Mark client closed and emit close
```

## **16.2 Hard-disconnect limitations**

`disconnect()`:

* Does not stop Stream consumers.
* Does not await role-pool cleanup.
* Does not await each worker termination Promise.
* Does not release caller-owned lock leases.
* Does not close manually created duplicates.

---

# **17. Appendix O — Redis Request/Reply Behavior Matrix**

| API                                  | RawNode Redis sends                                                          | Redis normally replies                                        | RawNode Redis exposes                                                 |
| ------------------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------- |
| `sendCommand()`                      | Encoded command array                                                        | ⚠️ Command-specific reply or Error                            | Raw parser result or rejection                                        |
| Direct pipeline                      | Consecutive encoded commands in one envelope                                 | ⚠️ One reply per command                                      | Ordered result array; first rejected ticket rejects aggregate Promise |
| Transaction `exec()`                 | `MULTI`, queued commands, `EXEC`                                             | ⚠️ MULTI acknowledgement, QUEUED replies, EXEC result or null | Raw EXEC result, or detailed wrapper                                  |
| Main `publish()`                     | `PUBLISH <channel> <payload>`                                                | ⚠️ Ordinarily recipient count                                 | Parsed Redis reply                                                    |
| `publishFast()`                      | `PUBLISH` on dedicated socket                                                | Often no visible reply under `CLIENT REPLY OFF`               | Immediate local Boolean                                               |
| Publisher-routed `publish()`         | Dedicated `PUBLISH`                                                          | Reply hidden/not correlated                                   | Synthetic `-1`                                                        |
| `spublish()`                         | `SPUBLISH <channel> <payload>`                                               | ⚠️ Server-defined sharded publish reply                       | Parsed command result                                                 |
| `subscribe()`                        | `SUBSCRIBE <channels...>` on subscriber connection                           | ⚠️ Acknowledgements and message frames                        | Handle readiness, handlers, and events                                |
| `psubscribe()`                       | `PSUBSCRIBE <patterns...>`                                                   | ⚠️ Pattern acknowledgements/messages                          | Pattern handler and events                                            |
| `ssubscribe()`                       | `SSUBSCRIBE <channels...>`                                                   | ⚠️ Sharded acknowledgements/messages                          | Sharded handler and events                                            |
| `unsubscribe*()`                     | Matching unsubscribe command after final local owner is removed              | ⚠️ Unsubscribe acknowledgement                                | Local Boolean/count; does not wait for acknowledgement                |
| `publishJSON()`                      | `PUBLISH` with serialized text or Buffer                                     | ⚠️ Normal PUBLISH behavior                                    | Publishing-path result                                                |
| Script run                           | Usually `EVALSHA`, with possible `SCRIPT LOAD`/retry or `EVAL`               | ⚠️ Script result or Error                                     | Raw parser result                                                     |
| Function call                        | `FCALL` or `FCALL_RO`                                                        | ⚠️ Function-specific reply                                    | Raw parser result                                                     |
| Tracking `getRedis()` in opt-in mode | Pipeline with `CLIENT CACHING YES` and `GET`                                 | ⚠️ Caching acknowledgement and value                          | Second pipeline result, cached locally                                |
| Stream `add()`                       | `XADD`                                                                       | ⚠️ Entry ID                                                   | Raw parser ID, normally Buffer                                        |
| Stream consumer                      | Group creation, repeated `XREADGROUP`, optional `XACK` and recovery commands | ⚠️ Command-specific replies                                   | Callable controller and message callbacks                             |
| `quit()`                             | `QUIT` only when main connection is ready                                    | ⚠️ Normally acknowledgement and server close                  | No Redis reply; resolves after local close                            |

---

# **18. Appendix P — Supporting-Module Dependency Map**

```txt
src/redis/client.js
│
├─ node:events
│    └─ EventEmitter base
│
├─ node:buffer
│    └─ command names, byte lengths, binary detection
│
├─ core/connection.js
│    ├─ main RedisConnection
│    └─ optional publisher RedisConnection
│
├─ utils/encoders.js
│    └─ compatibility re-export of canonical core/encoders.js
│
├─ dispatch/CommandTicket.js
│    └─ command Promise, timeout, abort, delivery state
│
├─ dispatch/CommandEnvelope.js
│    └─ atomic transport-admission unit
│
├─ dispatch/WireReplyQueue.js
│    └─ committed reply FIFO and tombstones
│
├─ protocol/ProtocolDemultiplexer.js
│    └─ reply vs push routing
│
├─ commands/metadata.js
│    └─ command classification and dangerous-command policy
│
├─ commands/methods.js
│    └─ 180 generated runtime methods
│
├─ security/redaction.js
│    └─ selected command and error previews
│
├─ core/pubsub.js
│    └─ subscription ownership and handler scheduling
│
├─ skins/fluent/transaction.js
│    └─ TransactionChain
│
├─ skins/fluent/chain.js
│    └─ KeyMutationChain
│
├─ utils/scripts.js
│    └─ ScriptManager
│
├─ utils/streams.js
│    └─ StreamManager and consumer controllers
│
├─ utils/json-stringify-pool.js
│    └─ lazy worker-thread JSON serialization
│
├─ config/options.js
│    └─ normalization, profiles, URL/TLS/security defaults
│
├─ observability/index.js
│    ├─ RedisObservability
│    └─ RedisHealth
│
├─ pool/ConnectionPool.js
│    └─ role pools and ConnectionLease
│
├─ features/codecs/index.js
│    ├─ RedisNamespaceClient
│    ├─ RedisCodecClient
│    └─ built-in codecs
│
├─ features/tracking/ClientTrackingCache.js
│    └─ optional local tracked-value cache
│
├─ features/functions/FunctionManager.js
│    └─ Redis Function registration, loading, and calls
│
├─ features/primitives/index.js
│    └─ locks, rate limiting, idempotency
│
├─ features/streams/EnterpriseStreams.js
│    └─ higher-level Stream facade
│
└─ public/errors.js
     └─ public base error model
```

## **18.1 Canonical encoder role**

```txt
src/redis/utils/encoders.js
    compatibility re-export

src/redis/core/encoders.js
    canonical implementation
```

`client.js` imports through the compatibility path, but command encoding logic resides in the canonical core module.

---

# **19. Appendix Q — Core Invariants**

## **19.1 Reply ownership**

```txt
Only committed tickets enter pendingQueue.
```

Offline envelopes do not reserve reply positions.

## **19.2 Push ownership**

```txt
Push frames are demultiplexed before normal reply matching.
```

## **19.3 Commitment boundary**

```txt
Envelope commit occurs immediately before the first socket write.
```

## **19.4 Timeout boundary**

```txt
Caller timeout is not Redis cancellation after commitment.
```

## **19.5 Pipeline boundary**

```txt
A pipeline is one atomic local admission envelope,
not one Redis command and not a Redis transaction.
```

## **19.6 Publisher boundary**

```txt
Ticketless publishing removes per-command reply evidence.
```

## **19.7 Role boundary**

```txt
Role pools provide connection isolation, not server-side roles.
```

## **19.8 Cache boundary**

```txt
Tracking-cache use is explicit and does not intercept ordinary reads or writes.
```

## **19.9 Capability boundary**

```txt
Capabilities report client configuration and API surfaces,
not independently verified Redis server support.
```

## **19.10 Shutdown boundary**

```txt
A fully closed client does not reconstruct every removed subsystem on reconnect.
```

---

# **20. Appendix R — Glossary**

| Term                         | Meaning in this module                                                                                     |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Admission**                | Acceptance of a `CommandEnvelope` into the offline or online transport path                                |
| **Ambiguous write**          | A command whose bytes may have reached Redis but whose final outcome is unknown to the caller              |
| **Backpressure**             | State entered when `socket.write()` returns false                                                          |
| **Bootstrap**                | Connection setup commands such as HELLO, AUTH, SELECT, SETINFO, READONLY, or tracking                      |
| **Command envelope**         | Encoded Buffer parts plus one or more command tickets admitted as a unit                                   |
| **Command ticket**           | One caller Promise and its timeout, abort, delivery, and reply lifecycle                                   |
| **Commitment**               | Transition immediately before an envelope’s first socket write, when tickets enter the reply FIFO          |
| **Dedicated publisher**      | Optional additional RedisConnection used for ticketless publishing                                         |
| **Delivery**                 | Ticket metadata describing how far a command progressed                                                    |
| **Demultiplexer**            | Router that separates RESP push frames from normal replies                                                 |
| **Drain**                    | Waiting for current main write-batch and committed reply state to become empty                             |
| **Envelope atomicity**       | All-or-nothing local transport admission for the envelope; not Redis transaction atomicity                 |
| **Flight recorder**          | Bounded circular history of selected client operations                                                     |
| **Generated command method** | Prototype method installed by `installCommandMethods()`                                                    |
| **Late reply**               | Redis reply received after the caller Promise already timed out or aborted                                 |
| **Offline queue**            | Encoded envelopes retained before a connection is ready                                                    |
| **Pending queue**            | FIFO containing committed tickets awaiting replies                                                         |
| **Protocol push**            | RESP3 unsolicited frame such as invalidation or Pub/Sub traffic                                            |
| **Public-by-return API**     | Controller, builder, lease, wrapper, or handle returned from a public method                               |
| **Reply suppression**        | `CLIENT REPLY OFF` behavior used by the dedicated publisher                                                |
| **Role client**              | Connected duplicate borrowed from a named local connection pool                                            |
| **Role lease**               | Ownership object that must be released or destroyed                                                        |
| **Scatter/gather encoding**  | Command representation as `Buffer[]` rather than mandatory whole-command concatenation                     |
| **Subscription handle**      | Callable local controller representing one channel/pattern/sharded subscription registration               |
| **Synthetic `-1`**           | High-level `publish()` result used when no Redis reply is correlated                                       |
| **Tombstone**                | Committed ticket whose caller settled before its wire reply                                                |
| **Tracking cache**           | Bounded local cache that can react to RESP3 invalidation pushes                                            |
| **Wire-reply FIFO**          | Ordered queue mapping normal Redis replies to committed command tickets                                    |
| **Write-only connection**    | Connection whose parser is removed after bootstrap and whose incoming bytes are drained rather than parsed |

---

# **21. Final Reference Summary**

`RawNodeRedis` is the high-level standalone orchestration layer that joins together:

```txt
normalized configuration
main connection lifecycle
command policy and RESP encoding
atomic envelope admission
command-ticket delivery state
committed reply correlation
RESP push demultiplexing
pipelines and generated methods
transactions and key chains
publishing and Pub/Sub
JSON workers
role pools and duplicates
scripts, Functions, Streams, and primitives
tracking cache
metrics, diagnostics, health, and shutdown
```

Its most important operational distinctions are:

```txt
offline queue is not pendingQueue

admission is not commitment

commitment is not proof of Redis execution

timeout is not cancellation

pipeline admission is not Redis transaction atomicity

fast publish is not acknowledgement

subscription creation is not subscription readiness

client capability is not server verification

hard disconnect is not fully awaited cleanup

main reconnection is not full feature-graph reconstruction
```

Reply: “Begin Chapter 20” to continue.
