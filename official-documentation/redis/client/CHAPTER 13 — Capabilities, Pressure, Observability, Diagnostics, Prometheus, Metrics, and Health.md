# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 13 — Capabilities, Pressure, Observability, Diagnostics, Prometheus, Metrics, and Health**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/config/options.js`, `src/redis/observability/index.js`, `src/redis/observability/RedisMetrics.js`, `src/redis/observability/FlightRecorder.js`, `src/redis/observability/RedisHealth.js`, `src/redis/observability/prometheus.js`, `src/redis/security/redaction.js`, `src/redis/core/connection.js`, `src/redis/core/pubsub.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/protocol/ProtocolDemultiplexer.js`, `src/redis/utils/streams.js`, `src/redis/utils/json-stringify-pool.js`, `src/redis/features/functions/FunctionManager.js`, `src/redis/features/tracking/ClientTrackingCache.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Chapter Overview**

`RawNodeRedis` exposes a synchronous operational-inspection surface for declared capabilities, queue and subsystem pressure, request-context propagation, recent diagnostic records, Prometheus text formatting, client counters, comprehensive state snapshots, and health summaries.

These surfaces are local observations. They do not send `PING`, query Redis topology, negotiate server features, or perform another active server probe when called.

The operational APIs are:

```js
client.capabilities();
client.pressure();
client.runWithContext(context, handler);
client.diagnostics();
client.prometheus();
client.metrics();
client.resetMetrics();
client.snapshot();
client.health();
```

They represent several distinct layers:

```txt
capabilities()
    └─► configuration and client-surface declarations

pressure()
    └─► queue and delegated subsystem state

metrics()
    ├─► basic client counters
    └─► labeled RedisMetrics series

diagnostics()
    └─► bounded flight-recorder history and current context

prometheus()
    └─► RedisMetrics series rendered as Prometheus text

snapshot()
    └─► comprehensive nested operational state

health()
    ├─► compact top-level state
    ├─► delegated subsystem health
    └─► richer RedisHealth probes
```

---

# **2. What Problem Does the Operations Surface Solve?**

## **2.1 Challenge 1 — Feature presence and server support are different questions**

Applications need to know what the base client exposes:

* Standalone operation.
* RESP2 or RESP3 configuration.
* Scripts.
* Functions.
* Streams.
* Pub/Sub.
* Client tracking.
* Role-pool APIs.

However, a method existing on the client does not prove that the connected Redis server supports, permits, or successfully configured that feature.

`capabilities()` provides a compact declaration of client configuration and surface availability. It is not server-feature negotiation.

## **2.2 Challenge 2 — Pending commands are only one form of operational pressure**

A client can experience pressure through:

* Committed pending commands.
* Main-connection offline queue bytes.
* Timeout tombstones.
* Role-pool saturation and waiters.
* Pub/Sub handler backlog.
* JSON worker jobs.
* Active Stream consumers.
* Publisher connection state.

The client provides both a broad delegated `pressure()` object and a focused `RedisHealth.pressure()` probe.

## **2.3 Challenge 3 — Counters, events, and diagnostic history serve different purposes**

A production client needs to answer different questions:

```txt
How many operations occurred?
    └─► metrics()

What happened recently?
    └─► diagnostics().recent()

What is happening now?
    └─► snapshot() / pressure()

Should an orchestrator consider this client ready?
    └─► health() / health().probes

How can a monitoring system scrape the labeled series?
    └─► prometheus()
```

RawNode Redis keeps these concerns separate.

## **2.4 Challenge 4 — Concurrent requests need correlation**

A shared Redis client can serve many application requests simultaneously. Diagnostic records need an application context such as:

```txt
requestId
tenantId
traceId
jobId
```

`runWithContext()` uses a client-owned `AsyncLocalStorage` context. Records created while that asynchronous context is current include it in their flight-recorder data.

## **2.5 Challenge 5 — Operational history must be bounded**

An unbounded diagnostic history would consume memory indefinitely.

`FlightRecorder` uses a fixed-size circular buffer. Its default capacity depends on the normalized profile:

```txt
compat profile:     512 records
enterprise profile: 2048 records
```

## **2.6 Challenge 6 — Metric cardinality must be bounded**

Command names and label combinations can create many Prometheus series.

`RedisMetrics` limits the total admitted counter, gauge, and histogram series. Its default limit is:

```txt
4096 series
```

Additional new series are dropped after the limit is reached, while existing series continue updating.

---

# **3. Public Operations API**

| Member                             | Kind                | Purpose                                                              | Returns                 |                   Redis I/O | Stability |
| ---------------------------------- | ------------------- | -------------------------------------------------------------------- | ----------------------- | --------------------------: | --------- |
| `capabilities()`                   | Public instance API | Report configured topology/protocol and implemented feature surfaces | Plain object            |                          No | Public    |
| `pressure()`                       | Public instance API | Aggregate current queue and subsystem snapshots                      | Plain object            |                          No | Public    |
| `runWithContext(context, handler)` | Public instance API | Run a handler inside the client’s observability context              | Handler’s return value  | Only if handler performs it | Public    |
| `diagnostics()`                    | Public instance API | Create a bounded-history inspection facade                           | Public-by-return object |                          No | Public    |
| `prometheus()`                     | Public instance API | Render internal labeled metrics as Prometheus text                   | String                  |                          No | Public    |
| `metrics()`                        | Public instance API | Return basic client metrics plus labeled metric-series state         | Plain object            |                          No | Public    |
| `resetMetrics()`                   | Public instance API | Reset basic client counters                                          | Same client             |                          No | Public    |
| `snapshot()`                       | Public instance API | Return comprehensive nested operational state                        | Plain object            |                          No | Public    |
| `health()`                         | Public instance API | Return compact health, pressure, and subsystem summaries             | Plain object            |                          No | Public    |

The following objects coordinate these methods internally:

| Object               | Classification         | Role                                                             |
| -------------------- | ---------------------- | ---------------------------------------------------------------- |
| `_observability`     | 🔒 Internal / unstable | Context, labeled metrics, flight recorder, Prometheus formatting |
| `_health`            | 🔒 Internal / unstable | Rich liveness, readiness, dependency, and pressure probes        |
| `_metrics`           | 🔒 Internal / unstable | Basic client counters                                            |
| `_rolePools`         | 🔒 Internal / unstable | Current role-pool registry                                       |
| `_demux`             | 🔒 Internal / unstable | Protocol reply/push metrics                                      |
| `_jsonStringifyPool` | 🔒 Internal / unstable | Lazily created worker-pool state                                 |

Applications should use the public methods rather than reading or mutating these internal fields.

---

# **4. Operational Data Flow**

```txt
Application command or lifecycle operation
                     │
          ┌──────────┼──────────┐
          │          │          │
          ▼          ▼          ▼
   basic counters  RedisMetrics  FlightRecorder
   client._metrics labeled maps  bounded records
          │          │          │
          │          │          └─► diagnostics()
          │          └────────────► prometheus()
          └───────────────────────► metrics()
                     │
                     ▼
             snapshot() / health()
                     │
       ┌─────────────┼────────────────────┐
       │             │                    │
       ▼             ▼                    ▼
 main connection  role pools      feature managers
 snapshot/health  snapshot/health  Pub/Sub / Streams /
                                  Functions / tracking /
                                  JSON stringify
```

Context propagation is a separate path:

```txt
runWithContext(context, handler)
                  │
                  ▼
         client AsyncLocalStorage
                  │
                  ▼
       _observability.record(...)
                  │
                  ▼
  FlightRecorder event.data.context
```

Metrics are not automatically labeled with the current request context.

---

# **5. Construction and Configuration**

The constructor creates:

```js
this._metrics = createClientMetrics();

this._observability = new RedisObservability({
  ...(options.observability || {}),
  enabled: options.observability?.metrics !== false,
});

this._health = new RedisHealth(
  this,
  options.health || {},
);
```

It also computes:

```js
this._observable =
  observability.enabled === true ||
  options.observable === true;

this._redactEvents =
  observability.redact !== false;

this._eventsDispatcher =
  observability.events ||
  options.events ||
  null;
```

## **5.1 Profile defaults**

| Option                           |                `compat` profile | `enterprise` profile |        |                                 |   |        |
| -------------------------------- | ------------------------------: | -------------------: | ------ | ------------------------------- | - | ------ |
| `observability.enabled`          |                         `false` |               `true` |        |                                 |   |        |
| `observability.metrics`          |                          `true` |               `true` |        |                                 |   |        |
| `observability.historyLimit`     |                           `512` |               `2048` |        |                                 |   |        |
| `observability.slowCommandMs`    |                           `100` |                 `50` |        |                                 |   |        |
| `observability.prometheusPrefix` |                 `rawnode_redis` |      `rawnode_redis` |        |                                 |   |        |
| `health.maxPendingCommands`      | Computed as `maxPendingCommands |                      | 10000` | Computed as `maxPendingCommands |   | 10000` |
| `health.maxTopologyAgeMs`        |                         `90000` |              `90000` |        |                                 |   |        |

## **5.2 Observability options consumed by the current implementation**

| Option                           | Type                               |                                      Computed default | Current consumer                | Effect                                                                                    |
| -------------------------------- | ---------------------------------- | ----------------------------------------------------: | ------------------------------- | ----------------------------------------------------------------------------------------- |
| `observability.enabled`          | Boolean                            |                                     Profile-dependent | `RawNodeRedis`                  | Enables external safe-event dispatching                                                   |
| `observable`                     | Boolean                            | `true` when itself or `observability.enabled` is true | `RawNodeRedis`                  | Alternate external-dispatch enablement flag                                               |
| `observability.metrics`          | Boolean or `RedisMetrics` instance |                                                `true` | Client and `RedisObservability` | Controls default labeled metrics/flight enablement, or supplies a custom metrics instance |
| `observability.flight`           | `FlightRecorder` instance          |                                          New recorder | `RedisObservability`            | Supplies a custom flight recorder                                                         |
| `observability.context`          | `AsyncLocalStorage` instance       |                             New client-owned instance | `RedisObservability`            | Supplies context storage                                                                  |
| `observability.historyLimit`     | Number                             |                                     Profile-dependent | `FlightRecorder`                | Circular-record capacity                                                                  |
| `observability.limit`            | Number                             |                          Falls back to `historyLimit` | `FlightRecorder`                | Direct capacity alias                                                                     |
| `observability.prometheusPrefix` | String                             |                                       `rawnode_redis` | `RedisMetrics`                  | Metric-name prefix                                                                        |
| `observability.prefix`           | String                             |                      Falls back to `prometheusPrefix` | `RedisMetrics`                  | Direct prefix alias                                                                       |
| `observability.maxSeries`        | Number                             |                         `4096`, minimum normally `32` | `RedisMetrics`                  | Maximum distinct series                                                                   |
| `observability.events`           | Dispatcher object                  |                                                `null` | `_emitSafe()`                   | Receives `redis:<event>`                                                                  |
| `events`                         | Dispatcher object                  |                                                `null` | `_emitSafe()`                   | Top-level fallback dispatcher                                                             |
| `observability.redact`           | Boolean                            |                                                `true` | Command event previews          | Disables redacted command previews only when exactly false                                |
| `observability.logger`           | Any                                |                                                `null` | Stored by client                | No current client operation uses it                                                       |
| `logger`                         | Any                                |                                                `null` | Stored fallback                 | No current client operation uses it                                                       |
| `observability.slowCommandMs`    | Number                             |                                     Profile-dependent | Normalization only              | No slow-command detector currently consumes it                                            |

## **5.3 Health options**

| Option                      | Type   |    Computed default | Current behavior                                                          |        |                                                                      |
| --------------------------- | ------ | ------------------: | ------------------------------------------------------------------------- | ------ | -------------------------------------------------------------------- |
| `health.maxPendingCommands` | Number | `maxPendingCommands |                                                                           | 10000` | Top-level pending-pressure threshold and rich pending-pressure ratio |
| `health.maxTopologyAgeMs`   | Number |             `90000` | Stored, but not consumed by base `RawNodeRedis` health probes             |        |                                                                      |
| `maxPendingCommands`        | Number |                 `0` | Supplies the health default when truthy; does not bound command admission |        |                                                                      |

> **Health-boundary note**
>
> `maxPendingCommands` is used for reporting. It does not limit the length of `WireReplyQueue`.

---

# **6. Observability Enablement Has Separate Meanings**

The current client has three independent observability behaviors:

```txt
basic client counters
labeled metrics / flight recorder
external event dispatching
```

They are not controlled by one identical switch.

## **6.1 Basic client counters**

The basic `_metrics` record is updated directly throughout `client.js`.

These updates are not conditional on:

```txt
observability.enabled
observability.metrics
```

`client.metrics()` therefore continues returning basic counters even when labeled metrics are disabled.

## **6.2 Labeled metrics and the default flight recorder**

The constructor passes this value to `RedisObservability`:

```js
enabled:
  options.observability?.metrics !== false
```

For the internally created `RedisMetrics` and `FlightRecorder` objects:

| `observability.metrics` |         Labeled series |                                              Default flight recorder |
| ----------------------: | ---------------------: | -------------------------------------------------------------------: |
|       Omitted or `true` |                Enabled |                               Enabled when history limit is positive |
|                 `false` |               Disabled |                                                             Disabled |
| `RedisMetrics` instance | Uses supplied instance | Default recorder receives enabled state based on `metrics !== false` |

An explicitly supplied `FlightRecorder` instance retains its own configured behavior.

## **6.3 External dispatcher forwarding**

External dispatcher forwarding requires:

```txt
observability.enabled === true
or
observable === true
```

This controls `_emitSafe()` forwarding to:

```txt
redis:<event>
```

It does not control direct client EventEmitter listeners.

## **6.4 Direct EventEmitter listeners**

`_emitSafe()` invokes direct listeners before checking `_observable`.

Therefore:

```js
redis.on('ready', handler);
```

still works when:

```js
observability: {
  enabled: false,
}
```

## **6.5 Configuration mismatch**

> **Code/Configuration Mismatch**
>
> `observability.enabled` does not disable the internally constructed flight recorder when `observability.metrics` remains true. Under the current `compat` profile, external dispatching is disabled by default, but labeled metrics and the bounded flight recorder are still enabled because `observability.metrics` defaults to true.

The internal fields:

```txt
_metricsEnabled
_logger
```

are assigned by the client but are not read again by the current `client.js` implementation.

---

# **7. `capabilities()`**

## **7.1 Signature**

```js
capabilities(): {
  standalone: boolean,
  cluster: boolean,
  sentinel: boolean,
  protocol: number,
  resp3: boolean,
  tls: boolean,
  acl: boolean,
  clientTracking: boolean,
  functions: boolean,
  streams: boolean,
  scripting: boolean,
  pubsub: boolean,
  shardedPubSub: boolean,
  rolePools: boolean,
}
```

The method is synchronous and allocates a new plain object.

It sends no Redis command.

## **7.2 Exact capability fields**

| Field            | Current value or calculation          | Meaning                                                             |                     |                                               |
| ---------------- | ------------------------------------- | ------------------------------------------------------------------- | ------------------- | --------------------------------------------- |
| `standalone`     | `true`                                | This base class identifies itself as the standalone client          |                     |                                               |
| `cluster`        | `false`                               | Base `RawNodeRedis` does not identify itself as a Cluster topology  |                     |                                               |
| `sentinel`       | `false`                               | Base `RawNodeRedis` does not identify itself as a Sentinel topology |                     |                                               |
| `protocol`       | `options.protocol`                    | Configured RESP protocol number                                     |                     |                                               |
| `resp3`          | `options.protocol === 3`              | RESP3 was configured                                                |                     |                                               |
| `tls`            | `!!options.tls`                       | TLS configuration is present                                        |                     |                                               |
| `acl`            | `!!options.username                   |                                                                     | !!options.password` | Username or password configuration is present |
| `clientTracking` | RESP3 and `tracking.enabled === true` | Tracking was configured in a RESP3 client                           |                     |                                               |
| `functions`      | `true`                                | Function-manager surface is present                                 |                     |                                               |
| `streams`        | `true`                                | Stream-manager surface is present                                   |                     |                                               |
| `scripting`      | `true`                                | Script-manager surface is present                                   |                     |                                               |
| `pubsub`         | `true`                                | Pub/Sub manager surface is present                                  |                     |                                               |
| `shardedPubSub`  | `options.protocol === 3`              | Sharded Pub/Sub is declared for configured RESP3                    |                     |                                               |
| `rolePools`      | `true`                                | Explicit role-pool APIs are present                                 |                     |                                               |

## **7.3 Capability values are not active server probes**

The method does not verify:

* Successful TCP or TLS establishment.
* Successful authentication.
* Redis version.
* Redis Function support.
* Stream command support.
* Script command permissions.
* Successful client-tracking bootstrap.
* Sharded Pub/Sub command support.
* Whether automatic role routing is enabled.
* Redis ACL authorization.

For example:

```js
redis.capabilities().rolePools === true;
```

even when:

```js
redis.options.roles.enabled === false;
```

This reports API availability, not automatic use.

Likewise:

```js
redis.capabilities().clientTracking === true;
```

means RESP3 and tracking were configured. A tracking bootstrap command can still have been ignored as optional or rejected by Redis.

## **7.4 Runtime connection capabilities**

`client.snapshot().connection.capabilities` comes from `RedisConnection.snapshot()` and is a separate, lower-level object.

It can contain:

```txt
protocol
tls
authenticated
database
writeOnly
server
serverVersion
serverProtocol
serverId
mode
role
```

The server-related fields are populated only when the connection captures them from its configured RESP3 `HELLO` reply.

Even there:

```txt
tls
authenticated
database
```

are primarily configuration-derived fields rather than independent post-connect verification checks.

## **7.5 Example**

```js
const declared = redis.capabilities();

console.log({
  topology: declared.standalone
    ? 'standalone'
    : declared.cluster
      ? 'cluster'
      : declared.sentinel
        ? 'sentinel'
        : 'unknown',
  protocol: declared.protocol,
  configuredForTracking: declared.clientTracking,
  rolePoolApiAvailable: declared.rolePools,
});
```

---

# **8. `pressure()`**

## **8.1 Signature**

```js
pressure(): {
  pendingCommands,
  connection,
  publisher,
  pools,
  jsonStringify,
  pubsub,
  streams,
}
```

The method aggregates current in-memory state synchronously.

It sends no Redis command.

## **8.2 Return fields**

| Field             | Current source                          | Shape                                                                                    |
| ----------------- | --------------------------------------- | ---------------------------------------------------------------------------------------- |
| `pendingCommands` | `pendingQueue.length`                   | Number                                                                                   |
| `connection`      | `connection.pressure?.()`               | `undefined` under the current `RedisConnection`                                          |
| `publisher`       | `publisher.pressure?.()`                | `undefined` under the current `RedisConnection`; also undefined when no publisher exists |
| `pools`           | Every created role pool’s `snapshot()`  | Object keyed by role                                                                     |
| `jsonStringify`   | Lazy JSON stringify pool’s `snapshot()` | Snapshot object or `null`                                                                |
| `pubsub`          | `PubSubManager.pressure()`              | Pressure object or `null`                                                                |
| `streams`         | `StreamManager.snapshot()`              | Full Stream snapshot or `null`                                                           |

## **8.3 Role-pool pressure data**

Each value in `pressure().pools` contains:

```js
{
  name,
  closed,
  min,
  max,
  size,
  idle,
  active,
  creating,
  waiters,
  stats,
}
```

The pool snapshot does not calculate a normalized pressure ratio. That calculation is available through each pool’s `health()` result, which is included by `client.health()`.

## **8.4 JSON stringify state**

Before a JSON stringify worker pool has been created:

```js
redis.pressure().jsonStringify === null;
```

After lazy creation, the field can include:

```txt
pool state
per-worker state
in-flight count
queue depth and bytes
configured limits
overflow policy
selection strategy
pool metrics
```

## **8.5 Pub/Sub pressure**

The Pub/Sub pressure object contains:

```js
{
  subscriptions,
  channels,
  patterns,
  shardedChannels,
  handlerActive,
  handlerBacklog,
  handlerConcurrency,
  jsonChains,
  jsonPool,
}
```

## **8.6 Stream field is a full snapshot**

The field named:

```txt
streams
```

is produced by:

```js
this.streams.snapshot()
```

It is not a compact pressure-only result.

It can contain:

* Every active consumer snapshot.
* Stream-manager metrics.
* Selected Stream-manager options.

## **8.7 Main-connection pressure mismatch**

> **Current Integration Mismatch**
>
> `RawNodeRedis.pressure()` attempts to call:
>
> ```js
> this.connection?.pressure?.()
> this.publisher?.pressure?.()
> ```
>
> The current `RedisConnection` implementation exposes `snapshot()` and `health()`, but no `pressure()` method.
>
> Consequently, both fields evaluate to `undefined` under the current base client.

The properties exist on the returned JavaScript object with `undefined` values. `JSON.stringify()` omits those properties.

Current main-connection queue and backpressure data remain available through:

```js
redis.snapshot().connection;
redis.health().connection;
redis.health().probes.pressure;
```

## **8.8 What `pressure()` does not provide**

It does not directly provide:

* A single overall severity.
* Main offline-queue bytes under the current integration.
* Tombstone count or age.
* Tracking-cache occupancy.
* Function-manager load pressure.
* A health decision.
* Redis server CPU, memory, latency, or client count.

The richer local pending/offline/tombstone severity is exposed through:

```js
redis.health().probes.pressure;
```

---

# **9. `runWithContext()`**

## **9.1 Signature**

```js
runWithContext(
  context,
  handler,
): unknown
```

The method delegates to:

```js
this._observability.run(context, handler);
```

`RedisObservability.run()` uses:

```js
AsyncLocalStorage.run(context || {}, handler)
```

## **9.2 Return and Promise behavior**

`runWithContext()` returns exactly what the handler returns.

```js
const value = redis.runWithContext(
  { requestId: 'req-42' },
  () => 42,
);

console.log(value); // 42
```

For an async handler, it returns that Promise:

```js
const reply = await redis.runWithContext(
  { requestId: 'req-42' },
  () => redis.sendCommand(['PING']),
);
```

A synchronous handler throw propagates synchronously. A rejected handler Promise remains rejected.

The client does not wrap handler errors.

## **9.3 Context storage**

By default, each client constructs its own `AsyncLocalStorage`.

The context:

* Is not merged with an existing parent context by `RedisObservability.run()`.
* Is not frozen.
* Is not copied.
* Is not redacted.
* Is not automatically converted into metric labels.
* Is not automatically added to EventEmitter payloads.
* Is attached to flight-recorder records at record time.

Nested calls replace the current client observability context for the nested handler:

```js
await redis.runWithContext(
  { requestId: 'outer' },
  async () => {
    await redis.runWithContext(
      { requestId: 'inner' },
      async () => {
        await redis.sendCommand(['PING']);
      },
    );
  },
);
```

## **9.4 Context-correlation boundary**

`RedisObservability.record()` reads the current context when the record is created.

The client does not store context on:

* `CommandTicket`.
* `CommandEnvelope`.
* Pending queue nodes.
* Prometheus metric labels.

Records created synchronously or through async resources descended from `runWithContext()` can contain the context.

Records produced later from independent socket-event resources can have a different or null current context.

Do not treat `runWithContext()` as a guaranteed end-to-end trace context attached to every later reply-phase record.

## **9.5 Example**

```js
await redis.runWithContext(
  {
    requestId: 'req-42',
    tenantId: 'tenant-7',
  },
  async () => {
    await redis.sendCommand([
      'SET',
      'context:example',
      'value',
    ]);
  },
);

const recent = redis.diagnostics().recent(20);

const start = recent.find((entry) => (
  entry.type === 'command:start' &&
  entry.data?.context?.requestId === 'req-42'
));

console.log(start);
```

---

# **10. Safe Event Forwarding and External Dispatchers**

Several client events use `_emitSafe()`.

Its behavior is:

```txt
read raw EventEmitter listeners
          │
          ▼
invoke each inside try/catch
          │
          └─► suppress listener exceptions
          │
          ▼
external observability enabled?
          │
          ├─ no ─► stop
          │
          └─ yes
                │
                ▼
      dispatcher.dispatch("redis:<event>", payload)
      or dispatcher.emit("redis:<event>", payload)
```

## **10.1 Dispatcher contract**

A dispatcher can provide either:

```js
dispatch(name, payload)
```

or:

```js
emit(name, payload)
```

When `dispatch()` returns a Promise, rejection is suppressed.

Synchronous dispatcher errors are also suppressed.

The client does not await external event processing.

## **10.2 Event forwarding is separate from diagnostics**

An event sent to:

```txt
redis:command:start
```

is not automatically a flight-recorder record merely because it was dispatched.

Flight records exist only where `client.js` explicitly calls:

```js
_observability.record(...)
```

Likewise, a flight record does not automatically produce an EventEmitter event.

## **10.3 Pub/Sub boundary**

Most events emitted by `PubSubManager` use the parent client’s ordinary:

```js
this.emit(event, ...args)
```

They do not pass through `_emitSafe()` and are not automatically sent to the `redis:<event>` external dispatcher.

The main-connection demultiplexer’s low-level `pubsub:push` event does use `_emitSafe()`.

---

# **11. `diagnostics()`**

## **11.1 Signature**

```js
diagnostics(): {
  recent(limit),
  snapshot(),
  clear(),
}
```

The returned object is a **public-by-return diagnostics facade**.

It contains closures bound to the client’s current internal observability objects.

## **11.2 Returned methods**

| Method          | Return                  | Behavior                                                           |
| --------------- | ----------------------- | ------------------------------------------------------------------ |
| `recent(limit)` | Array of flight records | Return recent records, newest first                                |
| `snapshot()`    | Observability snapshot  | Return labeled metrics, flight-recorder state, and current context |
| `clear()`       | `undefined`             | Clear flight-recorder entries                                      |

## **11.3 `recent()` record shape**

Each record has:

```js
{
  sequence,
  type,
  at,
  data,
}
```

| Field      | Meaning                                            |
| ---------- | -------------------------------------------------- |
| `sequence` | Monotonically increasing recorder sequence         |
| `type`     | Record type string                                 |
| `at`       | `Date.now()` timestamp                             |
| `data`     | Record-specific data, normally including `context` |

Records are returned newest first.

## **11.4 Flight-recorder capacity**

`FlightRecorder` stores records in a fixed-size circular array.

| Setting                            | Behavior                     |
| ---------------------------------- | ---------------------------- |
| Positive `historyLimit` or `limit` | Bounded recorder is enabled  |
| `0`                                | Recorder is disabled         |
| Capacity reached                   | Oldest record is overwritten |

## **11.5 `clear()` behavior**

Clearing:

* Allocates a fresh backing array.
* Sets current size to zero.
* Resets the write cursor.
* Preserves the sequence counter.

The next recorded event therefore continues with a higher sequence rather than starting at one.

## **11.6 Immutability boundary**

The outer flight event is frozen with `Object.freeze()`.

Its nested `data` object is not deeply frozen.

A caller that mutates:

```js
record.data
```

can mutate data still referenced by the recorder.

Treat diagnostic records as read-only.

## **11.7 `diagnostics().snapshot()` shape**

```js
{
  metrics: {
    enabled,
    prefix,
    createdAt,
    uptimeMs,
    droppedSeries,
    counters,
    gauges,
    histograms,
  },
  flight: {
    enabled,
    limit,
    size,
    sequence,
    recent,
  },
  context,
}
```

This is not the same as:

```js
client.snapshot()
```

`diagnostics().snapshot()` focuses on the internal observability subsystem.

---

# **12. Flight-Recorder Record Inventory**

The current client writes the following record types.

| Record type                      | Data written by `client.js`        | Notes                                                |
| -------------------------------- | ---------------------------------- | ---------------------------------------------------- |
| `connection:error`               | `{ error }`                        | Error is passed through `redactError()`              |
| `pending:underflow`              | `{ error }`                        | Error is redacted                                    |
| `command:error`                  | `{ command, error, durationMs }`   | Redis reply error; error is redacted                 |
| `command:late-reply`             | `{ command, durationMs }`          | Late successful reply                                |
| `tombstone:pressure`             | Tombstone pressure fields          | Count/age/limit details are spread into record data  |
| `command:timeout`                | `{ command, delivery, ambiguous }` | Direct command timeout                               |
| `command:abort`                  | `{ command, delivery, ambiguous }` | Direct command abort                                 |
| `command:committed`              | `{ command, ticketId }`            | Ticket entered the wire-reply FIFO                   |
| `command:rejected`               | `{ command, error, delivery }`     | Admission/transport rejection; error is redacted     |
| `command:expired-before-commit`  | `{ command, ticketId }`            | Abandoned direct command skipped before write        |
| `command:start`                  | `{ command, ticketId }`            | Ticket and envelope were created                     |
| `command:denied`                 | `{ command }`                      | Direct `sendCommand()` policy denial                 |
| `pipeline:rejected`              | `{ count, error, delivery }`       | Pipeline envelope rejection; error is redacted       |
| `pipeline:expired-before-commit` | `{ count }`                        | Entire pipeline envelope abandoned before commitment |
| `pipeline:start`                 | `{ count }`                        | Non-empty pipeline preparation                       |
| `pipeline:success`               | `{ count }`                        | Every pipeline ticket resolved                       |
| `close:drain-failed`             | `{ error, pending }`               | Drain error is redacted                              |
| `client:close`                   | `{ graceful }`                     | Graceful or non-graceful `close()` completion        |
| `client:disconnect`              | `{ hard: true }`                   | Hard `disconnect()` path                             |

Every record created through `RedisObservability.record()` additionally receives:

```js
context: currentAsyncLocalStorageValue
```

unless the supplied payload itself overrides the `context` property.

## **12.1 Records that do not currently exist**

The client does not create flight records named:

```txt
client:ready
client:reconnecting
publisher:ready
publish
json:stringify:offload
pool:error
command:success
command:written
health
snapshot
```

Some of these names exist as events, counters, or delegated states, but not as flight records.

---

# **13. Diagnostic Redaction**

`client.js` uses `redactError()` for selected recorded errors.

The redacted shape is:

```js
{
  name,
  code,
  message,
  command?,
  delivery?,
  ambiguous?,
}
```

The message redactor replaces credentials appearing in text matching an `AUTH` command pattern.

It does not provide universal secret detection.

## **13.1 Data that remains visible**

Operational outputs can include:

* Command names.
* User-supplied diagnostic `commandName` overrides.
* Context values supplied to `runWithContext()`.
* Endpoint host, port, path, and TLS Boolean.
* Stream, group, and consumer names.
* Function library names and metadata.
* Error messages not matched by the AUTH redactor.
* Metric label values.

Do not place secrets in:

```txt
request context
command names
stream names
function metadata
channel names
error messages under application control
```

---

# **14. `prometheus()`**

## **14.1 Signature**

```js
prometheus(): string
```

The method delegates to:

```js
this._observability.prometheus()
```

which formats the current `RedisMetrics.snapshot()`.

The method is synchronous and sends no Redis command.

## **14.2 Output behavior**

The formatter emits:

* `# TYPE` lines.
* Counter samples.
* Gauge samples.
* Histogram bucket samples.
* Histogram `_sum`.
* Histogram `_count`.
* A trailing newline.

It does not emit:

* `# HELP` lines.
* Timestamps.
* Basic `client.metrics()` fields automatically.
* Connection metrics.
* Pool snapshots.
* Pub/Sub statistics.
* Stream-manager metrics.
* Tracking-cache metrics.
* JSON pool metrics.
* `droppedSeries` as its own metric.

When no series exist, the current formatter still returns a trailing newline.

## **14.3 Metric names**

Metric names are prefixed through `RedisMetrics`.

With the default:

```txt
prometheusPrefix = rawnode_redis
```

the internal name:

```txt
commands_total
```

becomes:

```txt
rawnode_redis_commands_total
```

Names and label keys are sanitized by replacing unsupported characters with underscores.

Label values are converted to strings and escaped for:

```txt
backslash
newline
double quote
```

## **14.4 Histogram behavior**

`command_duration_seconds` uses these default bucket boundaries:

```txt
0.0005
0.001
0.0025
0.005
0.01
0.025
0.05
0.1
0.25
0.5
1
2.5
5
10
+Inf
```

The metrics object stores per-bucket counts. The formatter converts them into cumulative Prometheus bucket counts.

## **14.5 Example output**

```txt
# TYPE rawnode_redis_commands_total counter
rawnode_redis_commands_total{command="SET",outcome="resolved"} 1
# TYPE rawnode_redis_pending_commands gauge
rawnode_redis_pending_commands 0
# TYPE rawnode_redis_command_duration_seconds histogram
rawnode_redis_command_duration_seconds_bucket{command="SET",le="0.0005"} 0
...
rawnode_redis_command_duration_seconds_bucket{command="SET",le="+Inf"} 1
rawnode_redis_command_duration_seconds_sum{command="SET"} 0.0012
rawnode_redis_command_duration_seconds_count{command="SET"} 1
```

Values depend on current operations and timing.

---

# **15. Client-Generated Labeled Metric Series**

The current `client.js` updates these internal metric names. `RedisMetrics` adds the configured prefix.

| Base metric name               | Type      | Labels               | Update condition                                            |
| ------------------------------ | --------- | -------------------- | ----------------------------------------------------------- |
| `pending_underflows_total`     | Counter   | None                 | Normal reply arrives without a pending ticket               |
| `pending_commands`             | Gauge     | None                 | Ticket commitment, reply shift, or bulk pending rejection   |
| `command_errors_total`         | Counter   | `command`, `source`  | Redis reply error or direct-command admission rejection     |
| `late_replies_total`           | Counter   | `command`            | Late successful reply                                       |
| `commands_total`               | Counter   | `command`, `outcome` | Non-late successful reply; current outcome is `resolved`    |
| `command_duration_seconds`     | Histogram | `command`            | Non-late successful reply                                   |
| `tombstones`                   | Gauge     | None                 | Tombstone pressure check when at least one tombstone exists |
| `oldest_tombstone_age_seconds` | Gauge     | None                 | Same tombstone pressure check                               |
| `tombstone_pressure_total`     | Counter   | None                 | Tombstone count or age exceeds configured budget            |
| `timeouts_total`               | Counter   | `command`            | Direct or pipeline ticket timeout                           |
| `aborts_total`                 | Counter   | `command`            | Direct or pipeline ticket abort                             |
| `denied_commands_total`        | Counter   | `command`            | Direct `sendCommand()` policy denial                        |

## **15.1 Direct and pipeline differences**

A direct command envelope rejection increments:

```txt
command_errors_total{source="admission"}
```

The pipeline envelope rejection path records a flight event and updates basic rejection counters, but it does not increment that labeled admission-error counter.

A direct `sendCommand()` policy denial increments:

```txt
denied_commands_total
```

A policy denial detected while validating `_executePipeline()` does not update the current direct-command denied counter.

## **15.2 Tombstone-gauge persistence**

When no tombstones remain, `_scheduleTombstonePressureCheck()` returns before explicitly setting:

```txt
tombstones = 0
oldest_tombstone_age_seconds = 0
```

A previously emitted nonzero tombstone gauge can therefore remain in the labeled metric map after the final tombstone disappears.

Use live queue inspection or `health().probes.pressure` when exact current tombstone state is required.

---

# **16. Metric-Series Cardinality**

`RedisMetrics` stores counters, gauges, and histograms in separate Maps.

The total admitted series count across all three Maps is bounded by:

```txt
observability.maxSeries
```

The default is:

```txt
4096
```

A numeric configuration is normally clamped to at least 32.

## **16.1 New versus existing series**

When the total series limit is reached:

* Existing series continue updating.
* A new label combination is not admitted.
* `droppedSeries` increments.

Inspect:

```js
redis.metrics().enterprise.droppedSeries;
```

`droppedSeries` is not emitted as a Prometheus metric by the current formatter.

## **16.2 Command-label cardinality**

The `command` label usually contains a normalized Redis command name:

```txt
GET
SET
HGET
PIPELINE ticket command names
```

A caller can override diagnostic command identity with:

```js
{
  commandName: ...
}
```

Using request IDs, keys, or other high-cardinality data as `commandName` can exhaust the series budget.

Use stable operation names.

---

# **17. Prometheus Endpoint Example**

```js
import { createServer } from 'node:http';
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
  observability: {
    enabled: true,
    maxSeries: 1024,
    prometheusPrefix: 'rawnode_redis',
  },
});

redis.on('error', (error) => {
  console.error('Redis error:', {
    code: error.code,
    message: error.message,
  });
});

const server = createServer((request, response) => {
  if (request.url !== '/metrics') {
    response.writeHead(404);
    response.end();
    return;
  }

  const body = redis.prometheus();

  response.writeHead(200, {
    'content-type': 'text/plain; charset=utf-8',
    'content-length': Buffer.byteLength(body),
  });
  response.end(body);
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  await redis.sendCommand(['PING']);

  await new Promise((resolve) => {
    server.listen(9464, '127.0.0.1', resolve);
  });
} finally {
  await new Promise((resolve) => {
    server.close(resolve);
  });

  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* The HTTP request does not contact Redis.
* The response is generated from the in-process labeled-series snapshot.
* Basic counters not represented in `RedisMetrics` are absent.
* The Redis client and HTTP server both require cleanup.

---

# **18. `metrics()`**

## **18.1 Signature**

```js
metrics(): {
  status,
  ready,
  commandsSent,
  commandsResolved,
  commandsRejected,
  redisErrors,
  localErrors,
  pending,
  maxPendingSeen,
  pendingUnderflows,
  lateReplies,
  timeouts,
  aborts,
  ambiguousWrites,
  deniedCommands,
  pushes,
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
  closes,
  destroys,
  uptimeMs,
  lastError,
  enterprise,
}
```

The method is synchronous and returns a new top-level object.

## **18.2 Basic command metrics**

| Field              | Meaning                                                                        |
| ------------------ | ------------------------------------------------------------------------------ |
| `commandsSent`     | Tickets committed into the wire-reply FIFO                                     |
| `commandsResolved` | Non-late successful replies                                                    |
| `commandsRejected` | Admission/transport rejections and Redis reply errors counted by current paths |
| `redisErrors`      | Redis reply errors and connection errors marked as Redis-origin errors         |
| `localErrors`      | Selected client, admission, connection, and publisher failures                 |
| `deniedCommands`   | Direct command-policy denials                                                  |
| `ambiguousWrites`  | Ticket timeouts/aborts after commitment                                        |

`commandsSent` does not prove that Redis processed a command. It increments at envelope commitment before the first socket write has necessarily completed.

## **18.3 Pending and timeout metrics**

| Field               | Meaning                                                                |
| ------------------- | ---------------------------------------------------------------------- |
| `pending`           | Live `pendingQueue.length` at the time of the call                     |
| `maxPendingSeen`    | Highest committed pending length observed since the basic metric epoch |
| `pendingUnderflows` | Normal replies received without pending tickets                        |
| `lateReplies`       | Late successful replies                                                |
| `timeouts`          | Direct and pipeline ticket timeouts                                    |
| `aborts`            | Direct and pipeline ticket aborts                                      |

Late Redis error replies do not increment the current `lateReplies` field.

## **18.4 Protocol-push metric**

`pushes` increments only when the demultiplexer emits the generic:

```txt
push
```

event.

It does not include:

* Client-tracking invalidations.
* Recognized Pub/Sub pushes.

The complete demultiplexer counts are available under:

```js
redis.snapshot().protocol;
```

## **18.5 Pipeline metrics**

| Field              | Meaning                              |
| ------------------ | ------------------------------------ |
| `pipelines`        | Non-empty pipeline preparations      |
| `pipelineCommands` | Commands included in those pipelines |

These counters increment before transport admission. A later pipeline rejection does not remove them.

## **18.6 Publishing metrics**

| Field             | Meaning                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| `publishes`       | Specialized `publish()` or `publishFast()` attempts after successful encoding/write invocation |
| `publishBytes`    | Estimated payload bytes, not complete RESP wire bytes                                          |
| `publisherWrites` | Calls to `publishFast()` that reached `publisher.write()`                                      |

The fields do not prove Redis acknowledgement or subscriber delivery.

`SPUBLISH` uses the generic command path and does not increment these specialized publish fields.

## **18.7 Pub/Sub metric boundary**

The basic metric record contains:

```txt
pubsubMessages
```

but the current `RawNodeRedis`/`PubSubManager` integration does not increment it.

Use:

```js
redis.pubsub.snapshot().stats;
```

for current channel, pattern, and sharded-message counts.

## **18.8 JSON stringify metrics**

| Field                        | Meaning                                                                           |
| ---------------------------- | --------------------------------------------------------------------------------- |
| `jsonStringifyOffloads`      | Calls selected for a worker-pool attempt                                          |
| `jsonStringifySyncFallbacks` | Every client-side synchronous stringify path, including deliberate sync selection |

An offload count does not prove worker success. It increments before the pool operation.

## **18.9 Lifecycle metrics**

| Field         | Meaning                                                         |
| ------------- | --------------------------------------------------------------- |
| `reconnects`  | Main connection `reconnecting` events                           |
| `disconnects` | Main connection `disconnect` events                             |
| `closes`      | Completed high-level `close()` calls that reached metric update |
| `destroys`    | First `destroy()` call                                          |
| `status`      | Current high-level client status                                |
| `ready`       | Current main-connection readiness                               |

Publisher reconnects and disconnects do not increment the main client’s reconnect/disconnect fields.

## **18.10 `uptimeMs`**

`uptimeMs` is calculated from:

```js
_metrics.createdAt
```

`resetMetrics()` replaces that metric record.

After a reset, `uptimeMs` represents time since the basic metrics reset, not time since client construction.

## **18.11 `lastError`**

The basic shape is:

```js
{
  code,
  message,
  at,
}
```

It is updated only by paths that call `_recordError()`.

It is not a complete record of every command failure.

For example, a normal Redis error reply increments Redis error counters but does not call `_recordError()` in the current response branch.

## **18.12 `enterprise` field**

The field named:

```js
enterprise
```

contains:

```js
RedisMetrics.snapshot()
```

It exists regardless of whether the current client profile is `compat` or `enterprise`.

Its shape is:

```js
{
  enabled,
  prefix,
  createdAt,
  uptimeMs,
  droppedSeries,
  counters,
  gauges,
  histograms,
}
```

---

# **19. `resetMetrics()`**

## **19.1 Signature**

```js
resetMetrics(): this
```

The method replaces the basic client metrics record and returns the same client instance.

```js
redis.resetMetrics() === redis; // true
```

## **19.2 What is reset**

It resets:

* Basic command counters.
* Pending maxima.
* Timeout and abort counters.
* Publish counters.
* Lifecycle counters.
* Basic `lastError`.
* The basic metric epoch used by `uptimeMs`.

## **19.3 What is not reset**

It does not reset:

* `RedisMetrics` labeled counters, gauges, or histograms.
* Flight-recorder history.
* Connection metrics.
* Publisher connection metrics.
* Pub/Sub manager statistics.
* Stream-manager metrics.
* Role-pool statistics.
* JSON stringify pool metrics.
* Tracking-cache metrics.
* Function-manager metrics.
* Protocol-demultiplexer metrics.
* Encoder metrics.
* Existing pending commands.

```js
redis.resetMetrics();

console.log(redis.metrics().commandsSent); // reset
console.log(redis.metrics().enterprise);   // retained
```

## **19.4 Diagnostics clearing is separate**

To clear flight-recorder history:

```js
redis.diagnostics().clear();
```

That operation does not reset either basic or labeled metrics.

---

# **20. `snapshot()`**

## **20.1 Signature**

```js
snapshot(): object
```

`snapshot()` creates a comprehensive nested state object.

It performs no Redis I/O.

## **20.2 Top-level shape**

| Field           | Source                           | Meaning                                                                |
| --------------- | -------------------------------- | ---------------------------------------------------------------------- |
| `status`        | Client status                    | Current high-level status string                                       |
| `ready`         | `isReady()`                      | Main connection ready                                                  |
| `connecting`    | `isConnecting()`                 | Main connection connecting/bootstrap/reconnecting                      |
| `closed`        | `isClosed()`                     | Client or main connection considered closed                            |
| `pending`       | `pendingQueue.length`            | Committed pending ticket count                                         |
| `capabilities`  | `capabilities()`                 | Declared base-client features/configuration                            |
| `pressure`      | `pressure()`                     | Broad delegated pressure object                                        |
| `publisher`     | Client publisher flags           | Configuration and active-object summary                                |
| `jsonStringify` | Client JSON policy and pool      | Worker-offload configuration/state                                     |
| `connection`    | `RedisConnection.snapshot()`     | Main transport, parser, queue, bootstrap, capability, and metric state |
| `pubsub`        | `PubSubManager.snapshot()`       | Subscription slots, handlers, worker state, and statistics             |
| `streams`       | `StreamManager.snapshot()`       | Consumer snapshots and Stream metrics                                  |
| `functions`     | `FunctionManager.snapshot()`     | Registry, loaded-state, in-flight loads, metrics, and manifest         |
| `trackingCache` | `ClientTrackingCache.snapshot()` | Cache occupancy, limits, mode, and metrics                             |
| `pools`         | Role-pool snapshots              | Object keyed by created role                                           |
| `protocol`      | Demultiplexer snapshot           | Reply, push, attribute, invalidation, and Pub/Sub-push counts          |
| `metrics`       | `metrics()`                      | Basic and labeled metrics                                              |

## **20.3 Publisher summary**

```js
{
  enabled,
  active,
  useForPublish,
  replyOff,
}
```

| Field           | Meaning                                                  |
| --------------- | -------------------------------------------------------- |
| `enabled`       | Publisher was configured as enabled during construction  |
| `active`        | `publisher` currently contains a connection object       |
| `useForPublish` | `publish()` is configured to use the dedicated publisher |
| `replyOff`      | Reply suppression was configured                         |

This section does not include the publisher connection’s full snapshot.

## **20.4 JSON stringify summary**

```js
{
  enabled,
  mode,
  pool,
}
```

`pool` is `null` until the first selected offload constructs the worker pool.

## **20.5 Protocol snapshot**

The demultiplexer exposes:

```js
{
  replies,
  pushes,
  attributes,
  invalidations,
  pubsubPushes,
  hasPendingAttributes,
}
```

The `pushes` value counts every parser frame classified as a push, unlike the basic client `pushes` metric.

## **20.6 Function snapshot**

The Function section includes:

```txt
registered library count
loaded library count
in-flight load count
function-manager metrics
library manifest
```

The manifest includes names, checksums, metadata, and loaded scopes. It does not include Function source text.

## **20.7 Tracking-cache snapshot**

When present:

```js
{
  size,
  bytes,
  maxEntries,
  maxBytes,
  ttlMs,
  mode,
  inFlight,
  metrics,
}
```

Individual keys and cached values are not exposed.

## **20.8 Data not included**

The client snapshot does not include:

* Script-manager snapshot.
* Primitive state.
* EnterpriseStreams state.
* Flight-recorder records.
* Current AsyncLocalStorage context.
* Normalized client options.
* Passwords or TLS key material.

Use:

```js
redis.diagnostics().snapshot()
```

for flight-recorder and current-context state.

## **20.9 Snapshot consistency**

`snapshot()` is not an atomic transaction across subsystems.

During one call:

* Pending length can change.
* A pool lease can be acquired or released.
* A reply can update metrics.
* A consumer can change state.
* A worker job can complete.

Different nested sections can therefore describe moments separated by a small amount of execution time.

## **20.10 Repeated delegated work**

`snapshot()` calls:

```js
pressure()
```

and later independently snapshots several of the same subsystems again.

Current duplication includes:

* Role pools.
* JSON stringify pool.
* Pub/Sub state.
* Stream state.

This increases allocation and inspection cost for large subsystem states.

---

# **21. Snapshot Example**

```js
const state = redis.snapshot();

console.log({
  status: state.status,
  pending: state.pending,
  endpoint: state.connection.endpoint,
  offlineQueueBytes: state.connection.offlineQueueBytes,
  rolePools: Object.keys(state.pools),
  subscriptions: state.pubsub.subscriptions,
  streamConsumers: state.streams.metrics.activeConsumers,
  trackingEntries: state.trackingCache?.size ?? 0,
  protocolPushes: state.protocol.pushes,
});
```

The call is synchronous and uses only local state.

---

# **22. `health()`**

## **22.1 Signature**

```js
health(): {
  status,
  liveness,
  readiness,
  probes,
  ready,
  pending,
  pressure,
  publisherReady,
  connection,
  pools,
  jsonStringify,
  pubsub,
  trackingCache,
  lastError,
}
```

The method sends no Redis command.

It combines:

1. A compact historical client health summary.
2. Rich `RedisHealth` probes.
3. Delegated subsystem health.
4. Broad pressure state.

---

# **23. Top-Level Health Status**

The current status selection is:

```txt
_destroyed === true
       └─► "destroyed"

else _closed === true
       └─► "closed"

else main connection not ready
       └─► "not_ready"

else pending > health.maxPendingCommands
       └─► "pressure"

else
       └─► "ok"
```

The comparison is strictly:

```js
pending > pendingLimit
```

A pending count exactly equal to the limit does not produce the top-level `pressure` status.

## **23.1 Top-level status values**

| Status      | Trigger                                                   |
| ----------- | --------------------------------------------------------- |
| `destroyed` | `_destroyed === true`                                     |
| `closed`    | `_closed === true` and not destroyed                      |
| `not_ready` | Main connection status is not `ready`                     |
| `pressure`  | Ready client with pending count over the configured limit |
| `ok`        | Ready and pending count is not over that limit            |

The top-level status does not directly consider:

* Offline queue bytes.
* Tombstone count.
* Tombstone age.
* Socket backpressure.
* Role-pool waiters.
* Pub/Sub backlog.
* JSON worker pressure.
* Stream consumer errors.
* Tracking-cache occupancy.

Some of those values remain visible elsewhere in the returned object.

## **23.2 Closing-state boundary**

The top-level health selector does not inspect:

```js
_closing
```

During part of graceful close, the client can have:

```txt
client.status = "closing"
main connection still ready
_closed = false
```

The top-level health status can temporarily remain `ok` or `pressure` during that interval.

---

# **24. Top-Level Liveness and Readiness Strings**

The current compatibility fields are:

```js
liveness:
  this._destroyed ? 'failed' : 'ok'

readiness:
  this.isReady() ? 'ready' : 'not_ready'
```

## **24.1 Liveness**

A client closed with:

```js
await redis.close();
```

but not destroyed reports:

```txt
status: "closed"
liveness: "ok"
```

Only `destroy()` changes this compatibility liveness string to:

```txt
failed
```

## **24.2 Readiness**

The top-level readiness string checks only main-connection readiness.

It does not consider critical pending/offline/tombstone pressure.

For pressure-aware readiness, inspect:

```js
health.probes.readiness;
```

---

# **25. Rich Health Probes**

`health().probes` is produced by:

```js
RedisHealth.snapshot()
```

It contains:

```js
{
  liveness,
  readiness,
  dependency,
  pressure,
}
```

## **25.1 Liveness probe**

```js
{
  status: 'up' | 'down',
  alive: boolean,
  checkedAt,
}
```

The probe is down only when:

```js
client._destroyed === true
```

A closed but not destroyed client remains alive according to this probe.

## **25.2 Readiness probe**

```js
{
  status: 'ready' | 'not_ready',
  ready: boolean,
  connection,
  pressure,
  checkedAt,
}
```

The probe is ready when:

```txt
main connection is ready
and
focused pressure status is not "critical"
```

It includes the current main-connection `health()` object.

## **25.3 Dependency probe**

```js
{
  status: 'available' | 'unavailable',
  available: boolean,
  endpoint,
  capabilities,
  checkedAt,
}
```

Availability checks only:

```js
client.isReady() === true
```

It does not send `PING`.

The endpoint is the configured main connection endpoint:

```js
{
  host,
  port,
  path,
  tls,
}
```

## **25.4 Focused pressure probe**

The rich pressure probe contains:

```js
{
  status,
  pending,
  pendingRatio,
  offlineQueueLength,
  offlineQueueBytes,
  offlineRatio,
  backpressure,
  tombstones,
  oldestTombstoneAgeMs,
  tombstoneRatio,
}
```

It obtains main-connection queue state through:

```js
connection.snapshot()
```

and tombstone state through:

```js
pendingQueue.tombstoneStats()
```

## **25.5 Focused pressure thresholds**

The status is based on the maximum of:

```txt
pendingRatio
offlineRatio
tombstoneRatio
```

|        Maximum ratio | Pressure status |
| -------------------: | --------------- |
|              `< 0.5` | `normal`        |
| `>= 0.5` and `< 0.8` | `elevated`      |
|   `>= 0.8` and `< 1` | `high`          |
|               `>= 1` | `critical`      |

Socket backpressure is exposed as a Boolean but does not directly change this status calculation.

## **25.6 Focused ratios**

```txt
pendingRatio =
  pending / health.maxPendingCommands

offlineRatio =
  connection.offlineQueueBytes /
  options.maxOfflineQueueBytes

tombstoneRatio =
  tombstoneCount /
  timeouts.maxTombstones
```

A configured limit of zero disables the associated ratio by making it zero.

---

# **26. Delegated Health Fields**

## **26.1 Main connection**

```js
health.connection
```

comes from `RedisConnection.health()` and can include:

```txt
connection status
ready
backpressure
offline queue length and bytes
offline queue pressure ratio
write-batch bytes and parts
reconnect attempts
endpoint
last connection error
```

## **26.2 Role pools**

```js
health.pools[role]
```

contains:

```js
{
  status,
  pressure,
  name,
  closed,
  min,
  max,
  size,
  idle,
  active,
  creating,
  waiters,
  stats,
}
```

Pool status is:

| Status     | Trigger                                       |
| ---------- | --------------------------------------------- |
| `closed`   | Pool has closed                               |
| `pressure` | Active ratio is at least one or waiters exist |
| `ok`       | Otherwise                                     |

## **26.3 JSON stringify pool**

Before lazy creation:

```js
health.jsonStringify === undefined;
```

After creation, it can contain:

```js
{
  status,
  state,
  aliveWorkers,
  workers,
  inFlight,
  maxInFlight,
  pressureRatio,
  queued,
  maxQueued,
  queueRatio,
  lastError,
}
```

No worker pool is not treated as a failure; it means offload has not created one.

## **26.4 Pub/Sub**

```js
health.pubsub
```

includes:

* Handler backlog pressure ratio.
* Required subscriber connection count.
* Ready subscriber connection count.
* Subscription and handler state.
* Connection-slot snapshots.
* Pub/Sub statistics.

Possible Pub/Sub statuses are:

```txt
ok
degraded
pressure
closing
```

## **26.5 Tracking cache**

When present:

```js
health.trackingCache
```

is the cache snapshot rather than a separate normalized health object.

When the cache is absent, this field evaluates to `undefined`.

## **26.6 Publisher readiness**

```js
publisherReady:
  !!publisher &&
  publisher.status === 'ready'
```

When publisher support is disabled, the result is false.

That false value is not a client failure unless the deployment requires a dedicated publisher.

## **26.7 Stream health boundary**

`client.health()` does not include:

```js
streams.health()
```

directly.

Stream state is available through:

```js
health.pressure.streams
```

which currently contains a Stream snapshot, and through:

```js
client.streams.health()
```

on the public manager.

## **26.8 Function health boundary**

`client.health()` does not include the Function manager snapshot.

Use:

```js
client.functions.snapshot()
```

or:

```js
client.snapshot().functions
```

---

# **27. Health Semantics Can Diverge**

The current health result intentionally preserves historical top-level strings while adding richer probe objects.

This can produce different but source-consistent answers.

## **27.1 Ready connection under critical pressure**

```txt
health.status                 = "pressure"
health.readiness              = "ready"
health.probes.readiness.status = "not_ready"
```

The top-level readiness string checks only the main connection.

The rich readiness probe also checks whether focused pressure is critical.

## **27.2 Closed but not destroyed**

```txt
health.status                  = "closed"
health.liveness                = "ok"
health.probes.liveness.status  = "up"
health.probes.dependency.status = "unavailable"
```

Liveness represents process-side object existence rather than Redis availability.

## **27.3 Publisher disabled**

```txt
health.status         = "ok"
health.publisherReady = false
```

The publisher flag must be interpreted alongside:

```js
client.snapshot().publisher.enabled;
```

## **27.4 Worker pool not yet created**

```txt
health.status        = "ok"
health.jsonStringify = undefined
```

This is normal for a lazy worker subsystem.

---

# **28. Health Endpoint Example**

```js
import { createServer } from 'node:http';
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

const server = createServer((request, response) => {
  if (request.url !== '/health/redis') {
    response.writeHead(404);
    response.end();
    return;
  }

  const health = redis.health();

  // Use the richer readiness probe when critical local queue pressure should
  // remove this dependency from readiness.
  const ready = health.probes.readiness.ready;

  const body = JSON.stringify(health);

  response.writeHead(ready ? 200 : 503, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(body),
  });

  response.end(body);
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  await new Promise((resolve) => {
    server.listen(8080, '127.0.0.1', resolve);
  });
} finally {
  await new Promise((resolve) => {
    server.close(resolve);
  });

  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* The endpoint reads local client state.
* It does not send `PING`.
* The rich readiness probe can fail under critical pending/offline/tombstone pressure.
* Closed or disconnected clients report unavailable dependency state.
* Cleanup is awaited.

---

# **29. Inspecting Pressure Safely**

```js
const health = redis.health();
const focused = health.probes.pressure;

console.log({
  status: focused.status,
  pending: focused.pending,
  pendingRatio: focused.pendingRatio,
  offlineQueueBytes: focused.offlineQueueBytes,
  offlineRatio: focused.offlineRatio,
  tombstones: focused.tombstones,
  tombstoneRatio: focused.tombstoneRatio,
  socketBackpressure: focused.backpressure,
});

for (const [role, pool] of Object.entries(health.pools)) {
  console.log({
    role,
    status: pool.status,
    active: pool.active,
    max: pool.max,
    waiters: pool.waiters,
    pressure: pool.pressure,
  });
}
```

The focused RedisHealth pressure probe and role-pool health serve different scopes:

```txt
focused probe
    └─► main pending, offline bytes, tombstones

pool health
    └─► active leases and waiting borrowers
```

---

# **30. Operational Methods and Error Behavior**

| API                        | Explicit current error behavior                                                                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `capabilities()`           | No explicit error path                                                                                           |
| `pressure()`               | Delegated snapshot errors would propagate synchronously; current supporting snapshots do not intentionally throw |
| `runWithContext()`         | Handler throw/rejection passes through; invalid handler behavior is controlled by `AsyncLocalStorage.run()`      |
| `diagnostics()`            | Creating the facade has no explicit error path                                                                   |
| `diagnostics().recent()`   | Delegated recorder behavior; no client wrapping                                                                  |
| `diagnostics().snapshot()` | Delegated observability behavior; no client wrapping                                                             |
| `diagnostics().clear()`    | Clears history; no explicit error path                                                                           |
| `prometheus()`             | Formatting errors, including custom metric-state errors, would propagate synchronously                           |
| `metrics()`                | No explicit error path with current built-in metrics                                                             |
| `resetMetrics()`           | No explicit error path                                                                                           |
| `snapshot()`               | Delegated subsystem errors would propagate synchronously                                                         |
| `health()`                 | Delegated health/snapshot errors would propagate synchronously                                                   |

None of these methods wraps failures in `RawNodeRedisError`.

They are local operational methods rather than Redis command APIs.

---

# **31. Performance and Resource Characteristics**

## **31.1 Basic client metrics**

Basic counters are simple object-field updates.

They are updated regardless of the labeled-metrics setting.

## **31.2 Labeled metrics**

Each distinct metric/label series occupies a Map entry.

Typical update complexity is constant-time on average, but every new series checks the combined counter, gauge, and histogram size.

Histograms retain:

* Bucket boundaries.
* Per-bucket counts.
* Sum.
* Count.
* Labels.

## **31.3 Flight recorder**

The recorder retains a fixed-size array.

Recording is constant-time:

```txt
write current cursor
advance cursor modulo limit
increase size up to limit
```

`recent(limit)` walks backward through the ring until it collects the requested number of records.

## **31.4 Prometheus formatting**

Formatting cost grows with:

* Counter series.
* Gauge series.
* Histogram series.
* Histogram bucket count.

Each histogram expands into:

```txt
one sample per bucket
+Inf bucket
sum
count
```

The complete output string is allocated on every call.

## **31.5 `RedisHealth.pressure()`**

The focused pressure probe calls:

```js
pendingQueue.tombstoneStats()
```

That method scans the committed pending queue.

Its cost grows linearly with pending ticket count.

## **31.6 `snapshot()`**

Snapshot cost grows with:

* Number of role pools.
* Number of Pub/Sub connection slots.
* Number of active subscriptions.
* Number of Stream consumers.
* Number of Function libraries and loaded scopes.
* Number of metric series.
* Number of JSON workers.
* Number of tracking-cache in-flight loaders.

It also duplicates some delegated data through both `pressure` and dedicated top-level fields.

## **31.7 `health()`**

`health()` is not necessarily a minimal constant-size operation.

It calls:

* `pressure()`, which includes the full Stream snapshot.
* `RedisHealth.snapshot()`, which scans tombstones and inspects connection state.
* Every created pool’s `health()`.
* Pub/Sub health and snapshot.
* JSON pool health.
* Tracking-cache snapshot.

Avoid invoking the full method at extremely high frequency without measuring allocation and event-loop impact.

## **31.8 No benchmark result**

> No benchmark result is established by this module. Measure throughput, latency, allocations, socket pressure, worker saturation, and event-loop delay in the deployment environment.

---

# **32. Security and Operational Safety**

## **32.1 Context is not redacted**

Values passed to:

```js
runWithContext()
```

can enter the flight recorder as supplied.

Do not include:

* Passwords.
* Authentication tokens.
* Raw personal data.
* Private payload contents.
* TLS key material.

## **32.2 Redaction is selective**

`redactError()` primarily protects text matching an AUTH command pattern and exposes selected operational fields.

It is not a universal log-scrubbing system.

## **32.3 Prometheus labels can reveal operation names**

Metric output includes command labels.

A custom `commandName` appears in labeled series and can reveal internal operation names or create high cardinality.

## **32.4 Error messages are exposed operationally**

Basic `lastError`, connection health, pool statistics, worker health, and diagnostic records can contain error messages.

Treat health, metrics, and diagnostic endpoints as operationally sensitive.

## **32.5 Snapshot reveals internal topology and workload metadata**

A snapshot can reveal:

* Redis host, port, path, and TLS usage.
* Client role-pool names and utilization.
* Stream, group, and consumer names.
* Function library names and metadata.
* Subscription counts.
* Queue sizes.
* Command names.
* Internal error codes and messages.

Do not expose the complete snapshot to untrusted clients.

## **32.6 Inspection is local, not authoritative Redis telemetry**

These methods do not report:

* Redis server memory usage.
* Redis CPU usage.
* Redis connected-client count.
* Replication lag.
* Keyspace size.
* Persistence status.
* Cluster health.

Those require explicit Redis commands or topology-specific tools outside this client inspection surface.

---

# **33. Confirmed Limitations and Integration Boundaries**

## **33.1 Capabilities are configuration and surface declarations**

They do not prove server support, successful authentication, or successful bootstrap.

## **33.2 Role-pool capability is always true**

`capabilities().rolePools` reports API availability even when automatic roles are disabled.

## **33.3 Sharded Pub/Sub capability is protocol-derived**

It is true for configured RESP3 without a Redis server version check.

## **33.4 Client-tracking capability is configuration-derived**

It can be true even when an optional tracking bootstrap command was not accepted.

## **33.5 Main and publisher pressure fields are undefined**

The client calls optional `pressure()` methods that the current `RedisConnection` does not implement.

## **33.6 The broad pressure object has no overall severity**

Use `health().probes.pressure.status` for the focused main pending/offline/tombstone severity.

## **33.7 The broad pressure object uses a full Stream snapshot**

It is larger than its field name may suggest.

## **33.8 Basic metrics are always collected**

The current `_metricsEnabled` assignment does not gate basic metric updates.

## **33.9 `observability.enabled` and `observability.metrics` control different behavior**

The former controls external safe-event dispatching. The latter controls default labeled metrics and flight recording.

## **33.10 Slow-command thresholds are not implemented here**

`slowCommandMs` is normalized but not consumed by `client.js` or the current core observability modules.

## **33.11 Topology-age health is not implemented in the base client**

`health.maxTopologyAgeMs` is normalized but not read by the current `RedisHealth`.

## **33.12 `resetMetrics()` is partial**

It resets only the basic client metric record.

## **33.13 `pubsubMessages` is not updated**

Use Pub/Sub manager statistics.

## **33.14 `lastError` is selective**

It is not guaranteed to represent the most recent rejected command.

## **33.15 Tombstone gauges can remain stale**

The labeled gauges are not explicitly reset when tombstone count reaches zero.

## **33.16 Prometheus excludes basic and delegated metrics**

Only the internal `RedisMetrics` series are formatted.

## **33.17 Flight records are not deeply immutable**

The frozen record contains mutable nested data.

## **33.18 Context is captured only at record time**

It is not persisted on command tickets for guaranteed reply-phase tracing.

## **33.19 Snapshots are not atomic**

Concurrent state changes can make nested sections represent slightly different moments.

## **33.20 Top-level readiness and rich readiness can differ**

The top-level field checks only main connection readiness. The rich probe also rejects critical focused pressure.

## **33.21 Closed clients can remain “live”**

Liveness fails only after `destroy()`, not ordinary `close()`.

## **33.22 Publisher readiness must be interpreted with configuration**

A disabled publisher reports `publisherReady: false` without making the main client unhealthy.

## **33.23 No active Redis health command is sent**

Health and dependency probes are local-state observations.

---

# **34. Chapter Summary**

The current operations surface separates several distinct questions:

```txt
What client features are configured or exposed?
    └─► capabilities()

What local subsystems are under load?
    └─► pressure()

What happened during a request context?
    └─► runWithContext() + diagnostics()

What labeled series can monitoring scrape?
    └─► prometheus()

What basic counters have accumulated?
    └─► metrics()

What is the complete current client state?
    └─► snapshot()

Is the client locally live, ready, available, or pressured?
    └─► health()
```

The main operational invariants are:

```txt
Inspection methods perform no Redis I/O.

Capabilities are not server-feature probes.

Basic counters and labeled metrics are separate systems.

External event dispatching and flight recording use separate enablement rules.

Flight history is bounded.

Metric-series cardinality is bounded.

runWithContext() adds context to records at record time, not to tickets.

prometheus() formats labeled RedisMetrics series only.

resetMetrics() resets only basic client counters.

snapshot() is comprehensive but non-atomic and allocation-heavy.

health() preserves compact historical fields and adds richer probes.

Top-level readiness checks the connection only.

Rich readiness also rejects critical main pending/offline/tombstone pressure.

Closed and destroyed have different liveness semantics.
```

Reply: “Begin Chapter 14” to continue.
