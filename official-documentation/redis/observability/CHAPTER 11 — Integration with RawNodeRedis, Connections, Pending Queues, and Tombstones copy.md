# **RawNode Redis — Observability Documentation**

## **CHAPTER 11 — Integration with `RawNodeRedis`, Connections, Pending Queues, and Tombstones**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/core/connection.js`, `src/redis/dispatch/CommandEnvelope.js`, `src/redis/dispatch/CommandTicket.js`, `src/redis/dispatch/WireReplyQueue.js`, `src/redis/protocol/ProtocolDemultiplexer.js`, `src/redis/utils/queue.js`, `src/redis/config/options.js`, `src/redis/security/redaction.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Introduction**

The current standalone `RawNodeRedis` client contains explicit built-in integration with the observability subsystem.

The client constructs:

```txt
one RedisObservability facade
one RedisHealth reporter
```

It then calls observability APIs from selected command, reply, pipeline, queue, timeout, tombstone, connection-error, and client-lifecycle paths.

This integration provides:

* Automatic updates to selected `RedisMetrics` series.
* Automatic `FlightRecorder` records for selected lifecycle events.
* Async context attachment through `runWithContext()`.
* Client-level access to diagnostics snapshots.
* Prometheus formatting of the observability metric registry.
* Local health probes derived from connection and pending-queue state.

The integration remains explicit at the source-code level:

```txt
RawNodeRedis calls RedisObservability methods
```

The observability classes do not attach themselves to a client, monkey-patch commands, subscribe to arbitrary client events, or inspect Redis traffic independently.

> **Integration boundary**
>
> The current `RawNodeRedis` client is instrumented because `src/redis/client.js` explicitly invokes `RedisObservability`, `RedisMetrics`, `FlightRecorder`, and `RedisHealth`. Constructing those observability components independently does not instrument another Redis client automatically.

This chapter documents the standalone `RawNodeRedis` path. Cluster and Sentinel clients may add topology-specific instrumentation through their own implementations; those additional surfaces are outside this chapter’s scope.

---

# **2. What Problem Does the Client Integration Solve?**

A Redis command passes through several local states before a reply can be associated with its caller:

```txt
created
admitted
possibly queued offline
committed
written
resolved or rejected
```

Timeouts and aborts add another complication: the caller may already have received a rejection while the command’s Redis reply is still expected on the wire.

## **2.1 Challenge 1 — Pending replies must remain aligned**

Redis replies ordinarily arrive in command order on one connection.

A client therefore needs an ordered structure mapping each reply-bearing write to the correct pending command.

The current client uses:

```txt
WireReplyQueue
```

for committed command tickets awaiting wire settlement.

## **2.2 Challenge 2 — Offline commands are not yet reply-pending**

A command can be accepted while the connection is not ready and retained in the connection’s offline queue.

That command must not enter the reply queue before it is committed to the socket stream. Otherwise, an earlier Redis reply could be assigned to a command that has not been written.

## **2.3 Challenge 3 — Caller settlement and wire settlement can diverge**

A timeout or abort can reject the command’s caller while the committed command remains on the wire.

The pending ticket must stay in the reply queue until its eventual reply is consumed. The current ticket model identifies this state as a **tombstone**.

## **2.4 Challenge 4 — Operational views need different representations**

The current client maintains:

* Native client counters.
* `RedisMetrics` counters, gauges, and histograms.
* Bounded flight-recorder history.
* Prometheus text.
* Local health probes.
* A broader client snapshot.

These are related but not identical reporting surfaces.

## **2.5 Challenge 5 — Context needs to accompany selected diagnostics**

A request or job can execute through `runWithContext()`.

Every `RedisObservability.record()` call inserts whatever facade context is active when the record is created.

---

# **The current integration addresses these concerns through coordinated client, transport, ticket, and observability state.**

## **✓ Commit-time pending-queue insertion**

Tickets enter `pendingQueue` only when their command envelope commits immediately before socket writing begins.

## **✓ Reply demultiplexing**

RESP push frames are routed separately and do not consume pending reply tickets.

## **✓ Tombstone preservation**

Committed timed-out or aborted tickets remain queued until their replies are consumed or the queue is rejected.

## **✓ Selected automatic metrics**

The client updates command, error, duration, pending, timeout, abort, denial, late-reply, underflow, and tombstone series.

## **✓ Selected automatic diagnostic records**

The client appends records for command, pipeline, connection-error, tombstone-pressure, and shutdown paths.

## **✓ Public reporting delegation**

The client exposes context, diagnostics, metrics, Prometheus, and health through public methods rather than requiring direct access to underscore-prefixed fields.

---

# **3. Integration Ownership Model**

```txt
RawNodeRedis
│
├─ connection: RedisConnection
│  ├─ socket
│  ├─ parser
│  ├─ offlineQueue
│  └─ writeBatch
│
├─ pendingQueue: WireReplyQueue
│  └─ committed CommandTicket objects awaiting wire settlement
│
├─ _observability: RedisObservability
│  ├─ context: AsyncLocalStorage
│  ├─ metrics: RedisMetrics
│  └─ flight: FlightRecorder
│
├─ _health: RedisHealth
│  └─ retained reference to RawNodeRedis
│
└─ _metrics
   └─ separate native client counters
```

`RedisObservability` does not own the connection or pending queue.

`RedisHealth` does not own either resource. It reads them through the retained client reference when a report is requested.

The current client’s observability and health fields are:

```txt
_observability
_health
```

Both are underscore-prefixed and internal.

Use the public client methods documented later in this chapter.

---

# **4. Current Construction Path**

The standalone client normalizes its input options before constructing observability.

The relevant sequence is:

```txt
new RawNodeRedis(input)
        │
        ▼
normalizeRedisOptions(input)
        │
        ├─► merge active profile defaults
        ├─► normalize observability options
        ├─► normalize timeout options
        └─► normalize health thresholds
        │
        ▼
new RedisObservability({
  ...options.observability,
  enabled: options.observability?.metrics !== false
})
        │
        ▼
new RedisHealth(
  client,
  options.health || {}
)
```

The client then constructs:

```txt
RedisConnection
WireReplyQueue
```

and registers its integration handlers.

## **4.1 Exact client construction**

The client uses:

```js
this._observability = new RedisObservability({
  ...(options.observability || {}),
  enabled: options.observability?.metrics !== false,
});

this._health = new RedisHealth(
  this,
  options.health || {},
);
```

The explicit final `enabled` property overwrites an `enabled` value previously spread from `options.observability`.

## **4.2 Current profile defaults**

The normalized compatibility profile currently includes:

```js
observability: {
  enabled: false,
  metrics: true,
  historyLimit: 512,
  slowCommandMs: 100,
  prometheusPrefix: 'rawnode_redis',
}
```

The normalized enterprise profile currently includes:

```js
observability: {
  enabled: true,
  metrics: true,
  historyLimit: 2_048,
  slowCommandMs: 50,
  prometheusPrefix: 'rawnode_redis',
}
```

The active profile is `compat` unless `profile: 'enterprise'` is selected.

## **4.3 `enabled` and `metrics` have different client-level roles**

| Option                           | Current client use                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------- |
| `observability.enabled`          | Enables optional external event-dispatch integration and pending-queue hot-path metrics            |
| `observability.metrics`          | Determines the final `enabled` value passed to default-created `RedisMetrics` and `FlightRecorder` |
| `observability.historyLimit`     | Configures the default-created `FlightRecorder` when `limit` is not supplied                       |
| `observability.prometheusPrefix` | Configures the default-created `RedisMetrics` prefix when `prefix` is not supplied                 |
| `observability.maxSeries`        | Passed through to default-created `RedisMetrics`                                                   |
| `observability.redact`           | Controls whether command argument previews used by current client events/tickets are redacted      |
| `observability.slowCommandMs`    | Present in normalized profiles but not consumed by the current standalone client instrumentation   |
| `observability.events`           | Optional external dispatcher used by the client’s `_emitSafe()` integration                        |
| `observability.logger`           | Retained internally but not consumed by the current standalone client source                       |

## **4.4 Non-obvious option combinations**

| Configuration                       | `RedisMetrics` | `FlightRecorder`     | Optional external dispatcher          | Pending-queue hot-path metrics |
| ----------------------------------- | -------------- | -------------------- | ------------------------------------- | ------------------------------ |
| Compatibility defaults              | Enabled        | Enabled, limit 512   | Disabled                              | Disabled                       |
| Enterprise defaults                 | Enabled        | Enabled, limit 2,048 | Enabled when a dispatcher is supplied | Enabled                        |
| `{ enabled: false, metrics: true }` | Enabled        | Enabled              | Disabled                              | Disabled                       |
| `{ enabled: true, metrics: false }` | Disabled       | Disabled             | Enabled when a dispatcher is supplied | Enabled                        |
| `{ metrics: false }`                | Disabled       | Disabled             | Depends on `enabled`                  | Depends on `enabled`           |

> **Shared facade-option consequence**
>
> `observability.metrics: false` causes the client to pass `enabled: false` to `RedisObservability`. Because the facade forwards that same top-level option to both default-created components, it disables both metrics and flight recording—not metrics alone.

The context store is still constructed when metrics and flight recording are disabled.

## **4.5 Instance injection through client options**

Because the complete observability options object is forwarded, actual component instances can still satisfy the facade’s constructor checks:

```js
import { AsyncLocalStorage } from 'node:async_hooks';

import {
  FlightRecorder,
  RawNodeRedis,
  RedisMetrics,
} from 'rawnode-redis';

const context = new AsyncLocalStorage();
const metrics = new RedisMetrics({
  prefix: 'checkout_redis',
});
const flight = new FlightRecorder({
  limit: 128,
});

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,

  observability: {
    context,
    metrics,
    flight,
  },
});
```

The facade retains valid injected instances as-is.

No public client method replaces or releases those instances later.

---

# **5. The Command-to-Reply Data Flow**

The current source separates transport admission from reply ownership.

```txt
sendCommand(args)
      │
      ├─► validate command array
      ├─► apply command policy
      ├─► encode command
      └─► create CommandTicket + CommandEnvelope
                  │
                  ▼
        connection.submit(envelope)
                  │
          ┌───────┴────────┐
          │                │
   connection ready?       no
          │                │
         yes               ▼
          │         connection.offlineQueue
          ▼         [not in pendingQueue]
   connection.writeBatch
          │
          ▼
   envelope.commit()
          │
          ├─► ticket.committed()
          ├─► pendingQueue.push(ticket)
          ├─► pending_commands gauge update
          └─► command:committed record
          │
          ▼
      socket.write()
          │
          ▼
     Redis response
          │
          ▼
 ProtocolDemultiplexer
          │
     ┌────┴─────┐
     │          │
   push       reply
     │          │
     │          ▼
     │   pendingQueue.shift()
     │          │
     │          ├─► resolve/reject ticket
     │          ├─► update metrics
     │          ├─► append selected records
     │          └─► check tombstone pressure
     │
     └─► does not consume a pending ticket
```

This is the central integration invariant:

> **Only committed reply-bearing commands enter the pending reply queue.**

---

# **6. Three Distinct Command-Holding Structures**

The current client can retain command work in three different structures.

| Structure                 | Owner             | Contents                                                      | Has entered reply order? |
| ------------------------- | ----------------- | ------------------------------------------------------------- | -----------------------: |
| `connection.offlineQueue` | `RedisConnection` | Command envelopes accepted while the connection is not ready  |                       No |
| `connection.writeBatch`   | `RedisConnection` | Online command envelopes awaiting or undergoing socket writes |          Not necessarily |
| `client.pendingQueue`     | `WireReplyQueue`  | Committed command tickets awaiting wire settlement            |                      Yes |

## **6.1 Offline queue**

When the connection is not ready and does not fail fast, `RedisConnection.submit()` can retain the envelope in:

```js
connection.offlineQueue
```

The envelope and ticket are marked offline/admitted.

The ticket is not pushed into:

```js
client.pendingQueue
```

at this stage.

## **6.2 Online write batch**

When ready, the connection places the envelope into its write batch.

A `process.nextTick()` flush may be scheduled when the batch threshold has not already caused an immediate flush.

## **6.3 Commit boundary**

Inside the connection’s batch flush, the first processing of an entry invokes:

```js
envelope.commit();
```

`CommandEnvelope.commit()`:

1. Rejects the commit when every ticket is abandoned.
2. Marks each ticket committed.
3. Calls the client-provided `onCommit` callback.

The client callback then pushes the ticket or tickets into `pendingQueue`.

## **6.4 Why pending insertion occurs at commit**

This ordering prevents an offline command from occupying the next expected reply position before the command is being committed to the socket stream.

```txt
offline queued command
    ≠
reply-pending command
```

---

# **7. `WireReplyQueue` Integration**

The client constructs:

```js
this.pendingQueue = new WireReplyQueue({
  nodePool: true,
  maxPoolSize: 4_096,
  metrics: options.observability?.enabled === true,
});
```

## **7.1 The 4,096 value is a node-pool limit**

`maxPoolSize: 4_096` limits retained reusable linked-list nodes in the underlying `FastQueue` pool.

It is not the maximum pending command count.

The client does not pass a `maxLength` option to the underlying queue.

The current pending reply queue is therefore not bounded by `WireReplyQueue` itself.

## **7.2 Pending health thresholds are not admission limits**

The current options include:

```txt
health.maxPendingCommands
maxPendingCommands
```

Those values are used for health calculations.

They do not reject or remove tickets from `pendingQueue`.

## **7.3 FIFO operations**

| Operation                    | Use in current client                                          |
| ---------------------------- | -------------------------------------------------------------- |
| `push(ticket)`               | One committed command                                          |
| `pushMany(tickets)`          | One committed pipeline                                         |
| `shift()`                    | One routed Redis reply                                         |
| `rejectAll(error, delivery)` | Disconnect, close, tombstone-pressure, or other full rejection |
| `tombstoneStats()`           | Timeout-tombstone pressure calculation                         |
| `length`                     | Pending gauge, health, snapshots, and native metrics           |

The underlying linked-list `push()` and `shift()` paths are constant with respect to queue length.

## **7.4 Push frames do not shift the queue**

Before shifting a ticket, the client passes each parser frame through `ProtocolDemultiplexer.route()`.

RESP push frames return:

```js
{
  kind: 'push',
  value: frame.data,
}
```

The client then skips the pending-ticket path:

```js
if (routed.kind !== 'reply') continue;
```

Tracking invalidations and Pub/Sub-style push frames therefore do not consume ordinary pending reply tickets.

## **7.5 Attribute frames**

A protocol frame represented as an attribute wrapper is treated as a reply with associated attributes.

It does consume one pending ticket.

---

# **8. Meaning of the `pending_commands` Gauge**

The current client writes this gauge when:

* A single command envelope commits.
* A pipeline envelope commits.
* One reply ticket is shifted.
* All pending tickets are rejected.

The gauge is not updated when:

* A command is only created.
* A command is queued offline.
* A command merely enters the online write batch.
* A command is denied before ticket creation.
* A command fails encoding before ticket creation.

## **8.1 Pending includes tombstones**

A committed ticket remains in the pending queue after its caller times out or aborts.

The gauge therefore represents:

```txt
committed tickets awaiting wire settlement
```

not:

```txt
unsettled caller Promises
```

The pending count can include tickets whose caller Promise has already rejected.

## **8.2 Pending decreases at reply routing**

For each routed reply, the client shifts one ticket and then updates:

```js
pending_commands = pendingQueue.length
```

The gauge is updated before the shifted ticket is resolved or rejected.

## **8.3 Full rejection**

`_rejectAllPending()`:

1. Rejects every retained ticket through transport rejection.
2. Clears the tombstone timer.
3. Sets native pending state to zero.
4. Sets the observability `pending_commands` gauge to zero.
5. emits the client event `pending:empty`.

It does not append a flight record named `pending:empty`.

---

# **9. Reply Underflow**

A reply underflow occurs when a routed reply is received but:

```js
pendingQueue.shift()
```

returns no ticket.

The client creates:

```txt
RawNodeRedisError
code: REDIS_RESPONSE_WITHOUT_PENDING
message: Redis response received without a pending command.
```

The current integration then:

* Increments native `pendingUnderflows`.
* Updates native `lastError`.
* Increments `pending_underflows_total`.
* Appends `pending:underflow` with a redacted error.
* Emits the client event `pending:underflow`.
* Continues processing later frames.

A push frame does not cause this path because pushes are filtered before the shift.

---

# **10. `CommandTicket` Lifecycle**

Each ordinary command receives one `CommandTicket`.

Each pipeline command receives its own ticket.

The current ticket states are:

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

## **10.1 State diagram**

```txt
created
  │
  ├─► admitted
  │      │
  │      ├─► committed
  │      │      │
  │      │      ├─► written
  │      │      │      │
  │      │      │      ├─► resolved
  │      │      │      └─► rejected
  │      │      │
  │      │      ├─► timed_out ──► late_reply_discarded
  │      │      └─► aborted   ──► late_reply_discarded
  │      │
  │      ├─► timed_out before commit
  │      └─► aborted before commit
  │
  ├─► timed_out before admission/commit
  └─► aborted before admission/commit
```

The exact path depends on when the timeout or abort occurs.

## **10.2 Two settlement dimensions**

A ticket tracks:

```txt
caller settlement
wire settlement
```

These are independent fields:

```js
_callerSettled
_wireSettled
```

A caller can be settled before the wire reply is consumed.

## **10.3 Ticket duration**

`durationMs()` returns:

```js
(completedAt || Date.now()) - createdAt
```

For a normally completed command, the duration begins at ticket construction and ends when the reply is processed.

The client’s `command_duration_seconds` histogram therefore includes any time spent in:

* Local admission.
* Offline queuing.
* Write batching.
* Socket transmission.
* Redis processing.
* Reply transport and parsing.

It is not a network-only round-trip measurement.

---

# **11. Tombstone Definition**

The current ticket defines a tombstone as:

```js
callerSettled &&
!wireSettled &&
committedAt > 0
```

Conceptually:

```txt
The caller is finished,
but the committed command's Redis reply
still has to be consumed in wire order.
```

## **11.1 Timeout or abort before commit**

A ticket that times out or aborts before commit has:

```txt
committedAt = 0
```

It is not a tombstone.

For a one-command envelope, the envelope is abandoned and expires rather than entering the pending queue.

The client appends:

```txt
command:expired-before-commit
```

## **11.2 Timeout or abort after commit**

A committed ticket that times out or aborts:

* Rejects the caller.
* Remains wire-unsettled.
* Remains in `pendingQueue`.
* Becomes a tombstone.
* Continues occupying one pending position.

Removing it early would cause the eventual Redis reply to be assigned to the next command incorrectly.

## **11.3 Partial pipeline abandonment**

A pipeline envelope is considered abandoned only when every ticket reports `abandoned === true`.

If only some pipeline tickets time out or abort before the pipeline commits, the envelope can still commit for the remaining tickets. The caller-settled tickets then acquire `committedAt` and become tombstones.

---

# **12. Late Replies and Late Errors**

## **12.1 Non-error late reply**

When a normal reply reaches a caller-settled ticket:

```js
ticket.resolveWire()
```

returns:

```js
{
  late: true,
  ignored: true,
}
```

The client then:

* Increments native `lateReplies`.
* Increments `late_replies_total`.
* Appends `command:late-reply`.
* Does not resolve the caller again.

## **12.2 Late Redis error**

For an error reply, the client calls:

```js
ticket.rejectWire()
```

but does not inspect that method’s late/ignored return object.

The current integration still:

* Increments native command rejection and Redis-error counters.
* Increments `command_errors_total` with `source: 'redis'`.
* Appends `command:error`.

A Redis error arriving after the caller has already timed out or aborted is therefore not counted in `late_replies_total` by the current source.

## **12.3 Queue removal**

Whether the reply is normal, an error, or late, the ticket is shifted from the queue before wire settlement is attempted.

---

# **13. Automatic Metric Inventory**

The following metric names are supplied by the current standalone client to `RedisMetrics`.

The final stored name is prefixed by the registry. With the current default prefix, the base name:

```txt
commands_total
```

becomes:

```txt
rawnode_redis_commands_total
```

| Base name                      | Type      | Labels                          | Current update trigger                                          |
| ------------------------------ | --------- | ------------------------------- | --------------------------------------------------------------- |
| `pending_underflows_total`     | Counter   | None                            | A routed reply has no pending ticket                            |
| `pending_commands`             | Gauge     | None                            | Command/pipeline commit, reply shift, or full pending rejection |
| `command_errors_total`         | Counter   | `command`, `source`             | Redis error reply or single-command envelope rejection          |
| `late_replies_total`           | Counter   | `command`                       | A non-error reply reaches a caller-settled ticket               |
| `commands_total`               | Counter   | `command`, `outcome="resolved"` | Successful, non-late reply                                      |
| `command_duration_seconds`     | Histogram | `command`                       | Successful, non-late reply                                      |
| `timeouts_total`               | Counter   | `command`                       | One command or pipeline ticket times out                        |
| `aborts_total`                 | Counter   | `command`                       | One command or pipeline ticket aborts                           |
| `denied_commands_total`        | Counter   | `command`                       | Command-policy rejection with `REDIS_COMMAND_DENIED`            |
| `tombstones`                   | Gauge     | None                            | A positive tombstone scan                                       |
| `oldest_tombstone_age_seconds` | Gauge     | None                            | A positive tombstone scan                                       |
| `tombstone_pressure_total`     | Counter   | None                            | Tombstone count or age exceeds the client pressure policy       |

## **13.1 Command-label fallback**

Where the current client supplies a command metric label, it generally uses:

```js
ticket.command || 'UNKNOWN'
```

or:

```js
command || 'UNKNOWN'
```

## **13.2 No automatic context labels**

The current client does not merge async context fields into metric labels.

A context such as:

```js
{
  requestId: 'req-42',
  tenantId: 'tenant-7',
}
```

can appear in flight records, but it is not automatically added to:

```txt
commands_total
command_duration_seconds
command_errors_total
```

## **13.3 `commands_total` is resolved-success-only**

Despite its broad name, the standalone integration increments `commands_total` only for replies that are:

* Not Redis `Error` objects.
* Not late.
* Successfully delivered to the caller.

It does not increment this series for:

* Redis error replies.
* Admission rejections.
* Timeouts.
* Aborts.
* Policy denials.
* Late replies.

## **13.4 Duration observations are success-only**

`command_duration_seconds` is observed only alongside a successful, non-late reply.

The current integration does not add duration observations for:

* Redis errors.
* Local admission errors.
* Timeouts.
* Aborts.
* Late replies.

## **13.5 Error metric boundaries**

`command_errors_total` currently includes:

```txt
source="redis"
source="admission"
```

It does not include:

* `REDIS_COMMAND_DENIED`; that uses `denied_commands_total`.
* Timeouts; those use `timeouts_total`.
* Aborts; those use `aborts_total`.
* Reply underflow; that uses `pending_underflows_total`.
* Encoding failure before `_sendEncoded()`.
* Client-closed rejection before ticket construction.
* Pipeline envelope rejection as a separate command-error increment.

## **13.6 Pipeline command metrics**

Once pipeline tickets are committed, each reply is processed through the same common reply handler.

Consequently, successful individual pipeline replies contribute to:

```txt
commands_total
command_duration_seconds
```

Redis error replies inside a pipeline contribute to:

```txt
command_errors_total{source="redis"}
```

There is no separate automatic `pipelines_total` series in `RedisMetrics`.

---

# **14. Tombstone Gauge Update Edge**

The tombstone check begins with:

```js
const stats = pendingQueue.tombstoneStats();

if (!stats.count) return stats;
```

The current client updates:

```txt
tombstones
oldest_tombstone_age_seconds
```

only after confirming that `stats.count` is nonzero.

When the tombstone count later returns to zero, this method does not explicitly write zero into those gauges.

The most recently stored positive gauge values can therefore remain in the registry until:

* A later positive scan replaces them.
* The registry is reset directly.
* The registry instance is discarded.

> **Current integration limitation**
>
> `pending_commands` is explicitly reset to zero by `_rejectAllPending()`. The tombstone-count and oldest-age gauges do not have an equivalent zero-write path in the current standalone client source.

---

# **15. Automatic Flight-Record Inventory**

Every call below is made through:

```js
RedisObservability.record(type, payload)
```

The facade constructs:

```js
{
  context: currentContextOrNull,
  ...payload,
}
```

inside the stored event’s `data`.

| Record type                      | Payload fields supplied by `RawNodeRedis`  | Trigger                                                         |
| -------------------------------- | ------------------------------------------ | --------------------------------------------------------------- |
| `connection:error`               | `error`                                    | Main connection error reaches the client integration            |
| `pending:underflow`              | `error`                                    | A routed reply has no pending ticket                            |
| `command:start`                  | `command`, `ticketId`                      | Single-command ticket is prepared, before `connection.submit()` |
| `command:committed`              | `command`, `ticketId`                      | Single-command envelope commits                                 |
| `command:rejected`               | `command`, `error`, `delivery`             | Single-command envelope is rejected by the transport path       |
| `command:expired-before-commit`  | `command`, `ticketId`                      | Single-command envelope is abandoned before commit              |
| `command:denied`                 | `command`                                  | Command policy rejects the command                              |
| `command:timeout`                | `command`, `delivery`, `ambiguous`         | Single-command ticket timeout hook runs                         |
| `command:abort`                  | `command`, `delivery`, `ambiguous`         | Single-command ticket abort hook runs                           |
| `command:error`                  | `command`, `error`, `durationMs`           | A Redis error reply is routed to a ticket                       |
| `command:late-reply`             | `command`, `durationMs`                    | A non-error reply reaches a caller-settled ticket               |
| `pipeline:start`                 | `count`                                    | Pipeline envelope and tickets are prepared                      |
| `pipeline:success`               | `count`                                    | Every pipeline ticket Promise resolves                          |
| `pipeline:rejected`              | `count`, `error`, `delivery`               | Pipeline envelope is rejected                                   |
| `pipeline:expired-before-commit` | `count`                                    | Every ticket is abandoned before pipeline commit                |
| `tombstone:pressure`             | Tombstone statistics and configured limits | Count or age exceeds the client policy                          |
| `close:drain-failed`             | `error`, `pending`                         | Graceful client drain rejects or times out                      |
| `client:close`                   | `graceful`                                 | `close()` completes its shutdown path                           |
| `client:disconnect`              | `hard: true`                               | Explicit `disconnect()` reaches its recording path              |

## **15.1 No full command arguments in current flight records**

The current flight payloads above do not include `argsPreview`.

The client does create an argument preview for tickets and the client-level `command:start` event, but its flight record for that stage contains only:

```txt
command
ticketId
context
```

## **15.2 Selected error redaction**

The current client passes errors through `redactError()` for records including:

```txt
connection:error
pending:underflow
command:error
command:rejected
pipeline:rejected
close:drain-failed
```

The reduced error shape contains selected fields such as:

```txt
name
code
message
command
delivery
ambiguous
```

when present.

This is selective integration behavior. `FlightRecorder` and `RedisObservability.record()` do not implement a general redaction engine.

## **15.3 No records for every client state**

The current standalone integration does not append dedicated flight records for:

```txt
connection ready
connection reconnecting
connection end
ordinary connection disconnect
pending empty
publisher errors
publisher ready
every socket drain
every batch flush
```

Some of those conditions are available through native client events or other snapshots, but they are not automatically retained as flight records by this integration.

---

# **16. Single-Command Instrumentation Sequence**

For a command that passes validation and policy checks, the typical sequence is:

```txt
ticket created
      │
      ├─► timeout/abort configured
      │
      ├─► command:start record
      │
      ▼
connection.submit(envelope)
      │
      ├─► rejected
      │      ├─ command_errors_total{source="admission"}
      │      └─ command:rejected
      │
      ├─► queued offline
      │      └─ no pending_commands update yet
      │
      └─► admitted online
             │
             ▼
        envelope commits
             │
             ├─ pendingQueue.push(ticket)
             ├─ pending_commands gauge
             └─ command:committed
             │
             ▼
        Redis reply arrives
             │
       ┌─────┴──────────┐
       │                │
   Redis Error       non-error
       │                │
       │         ┌──────┴──────┐
       │         │             │
       │       late          normal
       │         │             │
       ▼         ▼             ▼
command_errors  late_replies  commands_total
command:error   record        duration histogram
```

## **16.1 Validation and encoding failures before ticket construction**

The following failures occur before `_sendEncoded()` creates and instruments a ticket:

* Empty or non-array command.
* Command-policy denial.
* Command encoding failure.

A policy denial has its own:

```txt
denied_commands_total
command:denied
```

An encoding or structural validation failure does not receive a `command:start` record through this path.

## **16.2 Client-closed rejection**

`_sendEncoded()` checks the client’s closed/destroyed/closing state before constructing the ticket.

A rejection from that initial guard does not update the observability command metrics or flight history.

## **16.3 Already-aborted signal edge**

`CommandTicket.configureTimeout()` can process an already-aborted signal immediately.

The abort hook may run before the later `command:start` record.

If the ticket remains uncommitted, the envelope subsequently expires before commit.

The current source does not impose a record-order guarantee that `command:start` must precede every abort record.

---

# **17. Pipeline Instrumentation**

A pipeline creates one ticket per command and one shared `CommandEnvelope`.

## **17.1 Pipeline start**

Before submission, the client:

* Increments native pipeline counters.
* Appends `pipeline:start`.
* Does not append one `command:start` flight record per pipeline command.

## **17.2 Pipeline commit**

On commit:

* Every ticket enters `pendingQueue` in command order.
* Native `commandsSent` increases by the ticket count.
* `pending_commands` is set to the resulting queue length.

The current client does not append:

```txt
pipeline:committed
```

or one `command:committed` record per pipeline ticket.

## **17.3 Pipeline timeout and abort hooks**

Each pipeline ticket timeout or abort updates:

```txt
timeouts_total
aborts_total
```

and native timeout/abort counters.

Unlike the ordinary single-command hooks, the pipeline hooks do not append:

```txt
command:timeout
command:abort
```

and do not immediately call `_scheduleTombstonePressureCheck()`.

A later routed reply still triggers the common reply path and a tombstone pressure check.

## **17.4 Pipeline success**

`pipeline:success` is appended only after:

```js
Promise.all(ticketPromises)
```

resolves.

A Redis error reply, timeout, abort, or transport rejection prevents this success record.

## **17.5 Pipeline rejection**

`pipeline:rejected` means that the shared envelope was rejected by the submission/transport path.

It does not mean that Redis returned an error for one command after the pipeline was committed.

An individual Redis error reply inside a committed pipeline follows the common `command:error` path.

## **17.6 No automatic pipeline duration metric**

The current standalone integration defines no pipeline-level duration histogram.

Successful individual command tickets can still contribute to `command_duration_seconds`.

---

# **18. Context Integration**

The current client exposes:

```js
runWithContext(context, handler)
```

as a direct delegation to:

```js
RedisObservability.run(context, handler)
```

## **18.1 Signature**

```js
client.runWithContext(context, handler)
```

## **18.2 Return behavior**

The method returns the handler’s result directly:

* A synchronous value remains synchronous.
* A Promise remains a Promise.
* A thrown exception propagates.
* A rejected Promise remains rejected.

## **18.3 Raw replacement semantics**

This client API uses the facade’s raw `AsyncLocalStorage` behavior.

It does not use the independently exported `RedisContext`.

Nested calls replace the active store for the nested callback instead of shallow-merging parent fields.

## **18.4 Record-time context sampling**

Every client flight record passes through:

```js
this._observability.record(...)
```

which reads:

```js
this._observability.current()
```

at the time the record is created.

The client does not store an observability context field on `CommandTicket` or `CommandEnvelope`.

Consequently:

* `command:start` usually samples the context active during the command call.
* Commit records sample context during connection batch processing.
* Reply records sample context during socket response processing.
* Timeout and abort records sample context during their timer/signal callback.
* Tombstone-pressure records sample context during the pressure-check callback.
* Shutdown records sample context active during the shutdown method call.

> **Context-correlation limitation**
>
> The current integration does not capture one immutable context on each ticket and replay it for every later lifecycle record. Asynchronous records contain whatever `AsyncLocalStorage` store is active when that record call executes.

The exact propagation of `AsyncLocalStorage` through timers, socket callbacks, promises, and `process.nextTick()` is external Node.js behavior.

## **18.5 Shared write batches**

A connection write batch can contain work admitted from different application execution paths.

The client does not preserve a separate captured observability context in each envelope for commit-time recording.

## **18.6 Metrics remain context-independent**

Async context is attached to flight records only.

It is not automatically:

* Added to metric labels.
* Sent to Redis.
* Stored in the command argument array.
* Propagated to another process.
* Added to health reports.
* Added to Prometheus text.

---

# **19. Client Events and Flight Records Are Separate Channels**

`RawNodeRedis` extends `EventEmitter`.

The observability components do not.

The current integration can therefore produce both:

```txt
client event
flight-recorder event-shaped record
```

for related conditions.

## **19.1 Payloads can differ**

For `command:start`, the client event payload contains:

```js
{
  command,
  pending,
  argsPreview,
  ticketId,
}
```

The flight-record payload contains:

```js
{
  context,
  command,
  ticketId,
}
```

## **19.2 Error visibility can differ**

The flight record receives a reduced redacted error object.

The client event can receive the original error object.

## **19.3 Not every event is recorded**

The client emits more operational events than it stores in `FlightRecorder`.

Conversely, a flight record is retained in bounded history and does not require an event listener.

## **19.4 Error-listener behavior**

The client’s main connection error handler records `connection:error` before deciding whether to invoke client-level `error` listeners.

A main connection error can therefore appear in diagnostics even when the application has not registered a client `error` listener.

Publisher-connection errors use a separate path and are not automatically written as `connection:error` flight records.

---

# **20. Tombstone Statistics**

`WireReplyQueue.tombstoneStats()` scans the current pending queue.

Its return shape is:

```js
{
  count,
  oldestCreatedAt,
  oldestCommittedAt,
  oldestAgeMs,
}
```

## **20.1 Age basis**

`oldestAgeMs` is calculated from the oldest tombstone’s:

```txt
createdAt
```

not its `committedAt`.

The returned `oldestCommittedAt` is available in the statistics but is not used to calculate `oldestAgeMs`.

## **20.2 Scan behavior**

The method walks every linked-list node and tests:

```js
ticket?.tombstone === true
```

The scan is linear in the current pending queue length.

## **20.3 Public health use**

`RedisHealth.pressure()` reads only:

```txt
count
oldestAgeMs
```

from these statistics.

The client’s tombstone-pressure flight record includes the complete statistics object plus policy fields.

---

# **21. Client Tombstone-Pressure Policy**

The client’s `_scheduleTombstonePressureCheck()` performs the following sequence:

```txt
clear previous tombstone timer
        │
        ▼
scan pendingQueue for tombstones
        │
        ├─ count = 0
        │     └─► return without updating tombstone gauges
        │
        ▼
update tombstones gauge
update oldest_tombstone_age_seconds gauge
        │
        ├─ count above limit?
        ├─ age at/above limit?
        │
        ├─ yes ─► handle pressure
        │
        └─ no  ─► schedule age recheck timer
```

## **21.1 Exact pressure comparisons**

```js
overCount =
  maxCount > 0 &&
  stats.count > maxCount;
```

```js
overAge =
  maxAgeMs > 0 &&
  stats.oldestAgeMs >= maxAgeMs;
```

The count comparison is strict:

```txt
count > maxCount
```

The age comparison is inclusive:

```txt
age >= maxAgeMs
```

## **21.2 Current timeout-policy defaults**

| Profile      | `maxTombstones` | `maxTombstoneAgeMs` | `disconnectOnTombstonePressure` |
| ------------ | --------------: | ------------------: | ------------------------------: |
| `compat`     |          10,000 |           60,000 ms |                         `false` |
| `enterprise` |          10,000 |           60,000 ms |                          `true` |

## **21.3 Pressure record**

When the count or age condition is exceeded, the client:

1. Increments `tombstone_pressure_total`.
2. Appends `tombstone:pressure`.
3. Emits the client event `tombstone:pressure`.

The record payload includes:

```js
{
  count,
  oldestCreatedAt,
  oldestCommittedAt,
  oldestAgeMs,
  maxCount,
  maxAgeMs,
  overCount,
  overAge,
}
```

## **21.4 Optional reconnect response**

When:

```js
timeouts.disconnectOnTombstonePressure === true
```

the client creates:

```txt
RawNodeRedisError
code: REDIS_TOMBSTONE_PRESSURE
delivery: possibly_written
ambiguous: true
fatal: true
```

It then:

* Rejects all pending tickets.
* Sets `pending_commands` to zero.
* Clears the tombstone timer.
* Restarts the connection with reason `tombstone-pressure`.

A microtask later clears the internal reconnect guard.

## **21.5 Timer behavior**

When tombstones exist but have not reached the age threshold, the client schedules a one-shot timer for the remaining age interval.

The timer is unreferenced when the runtime supports `unref()`.

This timer is owned by `RawNodeRedis`, not by the observability modules.

---

# **22. Difference Between Client Pressure and `RedisHealth` Pressure**

Two current pressure mechanisms inspect tombstones.

They do not use identical thresholds.

## **22.1 Client tombstone-policy count threshold**

The client’s reconnect/record policy uses:

```txt
count > maxTombstones
```

## **22.2 `RedisHealth` tombstone ratio**

`RedisHealth.pressure()` calculates:

```txt
tombstoneRatio =
  count / maxTombstones
```

and marks pressure `critical` when:

```txt
tombstoneRatio >= 1
```

Therefore, at exactly the configured count limit:

```txt
count === maxTombstones
```

the current outcomes can be:

```txt
RedisHealth pressure: critical

client overCount: false
```

unless the age condition is also exceeded.

## **22.3 Age is not part of `RedisHealth` status**

`RedisHealth` reports:

```txt
oldestTombstoneAgeMs
```

but does not compare it with `maxTombstoneAgeMs`.

The client’s separate tombstone-pressure policy does perform that comparison.

---

# **23. When Tombstone Checks Run**

The standalone client invokes or schedules tombstone checking after:

* Each routed reply.
* A single-command timeout.
* A single-command abort.

It also clears the timer when all pending tickets are rejected.

The pipeline-specific timeout and abort hooks update their corresponding metrics but do not immediately invoke `_scheduleTombstonePressureCheck()` in the current source.

A later reply processed through the common response handler still triggers a check.

---

# **24. `RedisHealth` Integration with the Current Client**

The client constructs:

```js
new RedisHealth(
  this,
  options.health || {},
);
```

The second argument is retained by `RedisHealth` but is not read by its current methods.

The methods read thresholds and state through the client reference.

## **24.1 Data-source map**

```txt
RawNodeRedis
│
├─ _destroyed
│    └─► liveness
│
├─ isReady()
│    ├─► readiness
│    └─► dependency
│
├─ connection.health()
│    └─► readiness.connection
│
├─ connection.snapshot()
│    ├─► offlineQueueLength
│    ├─► offlineQueueBytes
│    └─► needDrain
│
├─ connection.endpoint()
│    └─► dependency.endpoint
│
├─ capabilities()
│    └─► dependency.capabilities
│
├─ pendingQueue.length
│    └─► pending pressure
│
├─ pendingQueue.tombstoneStats()
│    └─► tombstone pressure and age
│
└─ options
     ├─► health.maxPendingCommands
     ├─► maxOfflineQueueBytes
     └─► timeouts.maxTombstones
```

## **24.2 Pending ratio meaning**

The pending numerator is:

```js
pendingQueue.length
```

It therefore counts committed tickets awaiting wire settlement, including tombstones.

It does not include commands retained only in:

```js
connection.offlineQueue
```

## **24.3 Offline ratio meaning**

The offline numerator is:

```js
connection.snapshot().offlineQueueBytes
```

The returned offline queue length is informational; only the byte count participates in the ratio.

## **24.4 Backpressure**

`connection.snapshot().needDrain === true` becomes:

```js
backpressure: true
```

but does not directly increase the pressure status.

---

# **25. Current Connection Values Used by Health**

The current `RedisConnection.snapshot()` returns a broad report.

`RedisHealth.pressure()` consumes only:

```txt
offlineQueueLength
offlineQueueBytes
needDrain
```

The current connection health report is passed through in `RedisHealth.readiness()`.

Its relevant shape is:

```js
{
  status,
  connectionStatus,
  ready,
  backpressure,
  offlineQueueLength,
  offlineQueueBytes,
  offlineQueuePressureRatio,
  writeBatchBytes,
  writeBatchParts,
  reconnectAttempts,
  endpoint,
  lastError,
}
```

`RedisHealth.readiness()` includes this object but does not use its internal `status` or `ready` values to calculate probe readiness.

The probe readiness boolean uses:

```txt
client.isReady() === true
and
pressure.status !== "critical"
```

---

# **26. Public Client Observability Surfaces**

The current package root exports `RawNodeRedis`, and the class exposes the following integration methods.

| Client method                      | Delegation or result                                               |
| ---------------------------------- | ------------------------------------------------------------------ |
| `runWithContext(context, handler)` | `RedisObservability.run()`                                         |
| `diagnostics()`                    | Returns flight and combined-snapshot closures                      |
| `prometheus()`                     | `RedisObservability.prometheus()`                                  |
| `metrics()`                        | Native client metrics plus `enterprise` `RedisMetrics` snapshot    |
| `resetMetrics()`                   | Resets native client metrics only                                  |
| `snapshot()`                       | Full client snapshot containing `metrics()`                        |
| `health()`                         | Broader client health plus `RedisHealth.snapshot()` under `probes` |

---

# **27. `diagnostics()`**

## **27.1 Return shape**

Each call returns a new object:

```js
{
  recent: (limit) => FlightRecorderEvent[],
  snapshot: () => RedisObservabilitySnapshot,
  clear: () => undefined,
}
```

## **27.2 `recent(limit)`**

Delegates to:

```js
this._observability.flight.recent(limit)
```

The client wrapper exposes only the limit parameter.

It does not expose the recorder’s predicate parameter.

The `FlightRecorder` edge behavior remains applicable:

```js
client.diagnostics().recent(0)
```

returns up to the entire current retained size when the recorder is nonempty.

## **27.3 `snapshot()`**

Returns:

```js
{
  metrics: RedisMetricsSnapshot,
  flight: FlightRecorderSnapshot,
  context: currentStoreOrNull,
}
```

This is an observability snapshot—not the full client snapshot returned by:

```js
client.snapshot()
```

The context is whatever store is active when the closure is invoked.

## **27.4 `clear()`**

Delegates to:

```js
FlightRecorder.clear()
```

It:

* Removes retained flight events.
* Resets the ring cursor and size.
* Preserves the recorder sequence.
* Does not reset `RedisMetrics`.
* Does not reset native client metrics.
* Does not clear async context storage.

---

# **28. `prometheus()`**

The client method delegates to:

```js
this._observability.prometheus()
```

The resulting path is:

```txt
client.prometheus()
       │
       ▼
RedisMetrics.snapshot()
       │
       ▼
formatPrometheus()
       │
       ▼
string
```

The output includes only the `RedisMetrics` registry.

It does not include the client’s native counters returned at the top level of:

```js
client.metrics()
```

It also does not include:

* Flight records.
* Async context.
* Health.
* Connection snapshots.
* Pending ticket details.

When the enterprise registry contains no series, the returned string is:

```js
'\n'
```

because the facade formats a truthy empty snapshot.

---

# **29. `metrics()`**

## **29.1 Return model**

The client combines two metric systems:

```js
{
  ...nativeClientMetrics,
  enterprise: RedisMetricsSnapshot,
}
```

## **29.2 Native client metrics**

The current native portion includes fields such as:

```txt
status
ready
commandsSent
commandsResolved
commandsRejected
redisErrors
localErrors
pending
maxPendingSeen
pendingUnderflows
lateReplies
timeouts
aborts
ambiguousWrites
deniedCommands
pushes
pipelines
pipelineCommands
publishes
publishBytes
publisherWrites
pubsubMessages
jsonStringifyOffloads
jsonStringifySyncFallbacks
reconnects
disconnects
closes
destroys
uptimeMs
lastError
```

## **29.3 Enterprise observability metrics**

The `enterprise` field is the output of:

```js
this._observability.metrics.snapshot()
```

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

## **29.4 The two metric systems are not automatically reconciled**

A native counter and an observability metric can have different update boundaries.

For example:

* Native `commandsSent` increments at envelope commit.
* Observability `commands_total` increments only on successful, non-late replies.

These fields are not intended to be numerically identical.

---

# **30. `resetMetrics()` Does Not Reset Enterprise Metrics**

The public method:

```js
client.resetMetrics()
```

replaces only:

```js
client._metrics
```

with a new native metrics object.

It does not call:

```js
client._observability.metrics.reset()
```

Consequently:

```txt
client native counters          reset
enterprise RedisMetrics series  preserved
flight history                  preserved
```

The underscore-prefixed `_observability` field is internal and should not be used as a stable reset path.

A client-public aggregate enterprise-metric reset method is not implemented in the current source.

---

# **31. `snapshot()`**

The full client snapshot contains:

```js
{
  status,
  ready,
  connecting,
  closed,
  pending,
  capabilities,
  pressure,
  publisher,
  jsonStringify,
  connection,
  pubsub,
  streams,
  functions,
  trackingCache,
  pools,
  protocol,
  metrics,
}
```

Its `metrics` field is the complete output of:

```js
client.metrics()
```

including the nested `enterprise` snapshot.

The full client snapshot does not directly include flight-recorder history.

Use:

```js
client.diagnostics().snapshot()
```

for the combined metrics/flight/context observability report.

---

# **32. `health()`**

The current client’s health report combines historical top-level fields with richer probe objects.

```js
{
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

## **32.1 Probe placement**

The `RedisHealth` aggregate appears under:

```js
health.probes
```

with:

```js
{
  liveness,
  readiness,
  dependency,
  pressure,
}
```

## **32.2 Top-level readiness is different**

The current top-level string is:

```js
this.isReady()
  ? 'ready'
  : 'not_ready'
```

It does not apply the critical-pressure gate.

The probe readiness does.

These fields can therefore differ:

```txt
health.readiness = "ready"

health.probes.readiness.status = "not_ready"
```

when the connection is ready but probe pressure is critical.

## **32.3 Top-level status pending threshold**

The client’s top-level status changes to `pressure` when:

```js
pending > pendingLimit
```

The probe pending ratio becomes critical when:

```js
pending / pendingLimit >= 1
```

At exactly the limit:

```txt
pending === pendingLimit
```

the top-level status can remain `ok`, while probe readiness is `not_ready`.

## **32.4 Two pressure shapes**

```js
health.pressure
```

is the broader client pressure report.

```js
health.probes.pressure
```

is the `RedisHealth` pending/offline/tombstone ratio report.

They are not interchangeable.

## **32.5 Repeated calculations**

Within one `client.health()` call:

* `RedisHealth.snapshot()` calculates probe pressure twice—once inside readiness and once at the aggregate top level.
* The client separately calculates its broader pressure report.
* The client separately calls `connection.health()` outside the probes.

The complete report is pull-based but not atomic.

---

# **33. Current Client Lifecycle Integration**

## **33.1 Graceful `close()`**

When graceful draining fails, the client first appends:

```txt
close:drain-failed
```

with a redacted error and current pending count.

It then rejects all pending tickets.

After resource shutdown completes, it appends:

```txt
client:close
```

with:

```js
{
  graceful,
}
```

## **33.2 Non-graceful `close()`**

The client rejects all pending tickets immediately and later appends:

```txt
client:close
```

with `graceful: false`.

## **33.3 `disconnect()`**

The explicit hard-disconnect method:

* Marks the client closed.
* Rejects all pending tickets.
* Disconnects owned resources.
* Appends `client:disconnect` with `hard: true`.

## **33.4 `destroy()`**

`destroy()`:

1. Sets `_destroyed = true`.
2. Increments the native destroy counter.
3. Delegates to `disconnect()`.

There is no separate:

```txt
client:destroy
```

flight-record type in the current standalone integration.

## **33.5 `quit()`**

`quit()` can produce normal command instrumentation for:

```txt
QUIT
```

before delegating to `close()`.

## **33.6 Observability state survives shutdown**

Neither `close()`, `disconnect()`, nor `destroy()` automatically:

* Clears flight history.
* Resets enterprise metrics.
* Replaces the context storage.
* Destroys the `RedisObservability` facade.
* Releases the `RedisHealth` reference.

Lifecycle records can therefore be inspected after shutdown while the client object remains reachable.

---

# **34. Connection-Loss Integration**

When the main connection emits `disconnect`, the client:

1. Sets client status to `disconnected`.
2. Increments native disconnect counters.
3. Invalidates selected script/function loading state.
4. Creates or uses a disconnect error.
5. Rejects all pending tickets.
6. Sets `pending_commands` to zero.
7. Emits the client `disconnect` event.

It does not append a dedicated flight record named:

```txt
connection:disconnect
```

through this handler.

The explicit client `disconnect()` method separately appends:

```txt
client:disconnect
```

---

# **35. Redaction and Data Exposure**

## **35.1 Command argument previews**

For ordinary commands and pipeline tickets, the current client chooses between:

```js
redactRedisCommand(args)
```

and:

```js
args.slice()
```

according to:

```js
observability.redact !== false
```

These previews are used by tickets and selected client events.

They are not included in the current flight-record payloads.

## **35.2 Error records**

Selected flight records use `redactError()`.

This reduces the error object and redacts `AUTH`-shaped text in the message.

It is not a complete application-data redaction policy.

## **35.3 Context data**

The current client does not redact the async context attached by `RedisObservability.record()`.

A context can contain arbitrary application values and is retained by reference inside flight data.

## **35.4 Metric labels**

The current standalone integration uses relatively constrained automatic labels:

```txt
command
source
outcome
```

The metric registry itself still accepts arbitrary application labels when accessed through direct component APIs.

## **35.5 Health exposure**

Health can expose:

* Endpoint host, port, path, and TLS boolean.
* Client capability flags.
* Pending counts.
* Offline queue lengths and bytes.
* Tombstone count and age.
* Connection last-error information through delegated reports.

No HTTP access control is implemented by these modules or client methods.

---

# **36. Public Integration Example**

> **Prerequisite**
>
> A Redis server must be reachable at the configured endpoint. Redis reply values may be Buffers or other parser-produced values according to the active parser configuration.

```js
import { Buffer } from 'node:buffer';

import {
  RawNodeRedis,
} from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,

  autoConnect: false,
  lazyConnect: true,

  observability: {
    enabled: true,
    metrics: true,
    historyLimit: 128,
    maxSeries: 256,
    prometheusPrefix: 'checkout_redis',
  },
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

try {
  await redis.connectAsync();

  const reply = await redis.runWithContext(
    {
      requestId: 'req-42',
      tenantId: 'tenant-7',
    },
    async () => {
      await redis.sendCommand([
        'SET',
        'observability:example',
        'ready',
      ]);

      return redis.sendCommand([
        'GET',
        'observability:example',
      ]);
    },
  );

  console.log(
    Buffer.isBuffer(reply)
      ? reply.toString('utf8')
      : reply,
  );

  const diagnostics = redis.diagnostics();

  const recent = diagnostics.recent(20);

  const observabilitySnapshot =
    diagnostics.snapshot();

  const metrics = redis.metrics();

  const prometheusText =
    redis.prometheus();

  const health =
    redis.health();

  console.log({
    recentRecordTypes:
      recent.map((event) => event.type),

    activeSnapshotContext:
      observabilitySnapshot.context,

    enterpriseMetrics:
      metrics.enterprise,

    probeReadiness:
      health.probes?.readiness,

    prometheusText,
  });
} finally {
  await redis.close({
    drain: true,
  });
}
```

## **36.1 Expected context behavior**

The immediate `command:start` record created inside `runWithContext()` includes a `data.context` value equivalent to:

```js
{
  requestId: 'req-42',
  tenantId: 'tenant-7',
}
```

Later asynchronous lifecycle records sample the context active when their record calls execute.

## **36.2 Reporting effects**

The successful commands can create or update series including:

```txt
checkout_redis_pending_commands
checkout_redis_commands_total
checkout_redis_command_duration_seconds
```

The exact current values depend on other activity through the same client.

## **36.3 Cleanup effect**

`close()` cleans up client-owned transport and feature resources.

It does not clear the retained observability metrics or flight history.

The successful close path appends `client:close`.

---

# **37. Integration Error Matrix**

| Condition                                          | Current integration result                                                              |
| -------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Command policy denies a command                    | `denied_commands_total`; `command:denied`; rejected Promise                             |
| Encoding fails before ticket creation              | Rejected Promise; no current command-start metric/record                                |
| Client is already closed at `_sendEncoded()` guard | Rejected Promise; no ticket or command-start record                                     |
| Transport rejects one command envelope             | `command_errors_total{source="admission"}`; `command:rejected`                          |
| Transport rejects a pipeline envelope              | `pipeline:rejected`; no dedicated pipeline-error metric                                 |
| Redis returns an error                             | `command_errors_total{source="redis"}`; `command:error`                                 |
| Command times out                                  | `timeouts_total`; single-command `command:timeout`; caller Promise rejects              |
| Command aborts                                     | `aborts_total`; single-command `command:abort`; caller Promise rejects                  |
| Late non-error reply                               | `late_replies_total`; `command:late-reply`; caller is not settled again                 |
| Reply has no pending ticket                        | `pending_underflows_total`; `pending:underflow`                                         |
| Tombstone budget exceeded                          | `tombstone_pressure_total`; `tombstone:pressure`; optional full rejection and reconnect |
| Main connection error                              | `connection:error` record; native last-error update                                     |
| Graceful drain fails                               | `close:drain-failed`; pending tickets rejected                                          |
| Flight recorder disabled                           | Record calls return through the facade without retaining events                         |
| Metrics registry disabled                          | Metric calls return their disabled-mode results without storing series                  |

---

# **38. Performance Characteristics**

## **38.1 Pending FIFO**

The underlying `FastQueue` uses a linked list.

Normal:

```txt
push
shift
```

operations do not scan the queue.

## **38.2 Node pooling**

The pending queue enables node pooling with a maximum pool size of 4,096.

This can reuse released linked-list nodes.

It does not bound queued ticket count.

## **38.3 Tombstone scans**

`tombstoneStats()` walks the complete pending queue.

With:

```txt
N = pendingQueue.length
```

the scan work is proportional to `N`.

## **38.4 Scan frequency**

The current client can scan after:

* Every routed reply.
* Every single-command timeout.
* Every single-command abort.
* Tombstone age-timer expiration.

## **38.5 Health repeats scans**

`RedisHealth.snapshot()` invokes pressure once inside readiness and once again for its top-level pressure field.

With the current pending queue, one probe snapshot can perform two tombstone scans.

A complete `client.health()` call also calculates the broader client pressure report separately.

## **38.6 Observability updates**

Every automatic `RedisMetrics` call performs the registry’s normal name, label, key, admission, and Map operations.

Every flight record allocates one data wrapper in the facade and one event wrapper in the recorder when enabled.

## **38.7 Prometheus generation**

`client.prometheus()`:

1. Clones the complete enterprise metric registry.
2. Formats all snapshot entries and histogram buckets.
3. Constructs one complete string synchronously.

## **38.8 Diagnostic snapshots**

`diagnostics().snapshot()` clones enterprise metric entries and creates a flight snapshot containing up to 100 recent records by default.

The event data remains reference-based.

> No benchmark result is established by this subsystem. Measure instrumentation overhead, series cardinality, snapshot cost, formatter allocations, retained flight-record data, and AsyncLocalStorage impact in the deployment environment.

For the current client integration, also measure pending-queue length, tombstone-scan cost, and health-report frequency under realistic timeout and disconnect conditions.

---

# **39. Operational Safety**

## **39.1 Pending queue memory**

The reply queue has no current `maxLength` admission bound.

A health threshold is not a memory limit.

Operational control must account for:

* Command concurrency.
* Redis latency.
* Timeout behavior.
* Disconnect behavior.
* Tombstone retention until wire settlement.
* Full pending rejection during shutdown or connection loss.

## **39.2 Offline queue is separate and bounded**

The connection’s offline queue has its own count and byte options.

Those limits do not bound the committed pending queue.

## **39.3 Tombstones preserve protocol correctness**

Removing a tombstone before consuming its reply would break reply alignment.

The current design retains tombstones until:

* The reply is consumed.
* The entire pending queue is rejected.
* A pressure-triggered reconnect resets the connection path.

## **39.4 Context is not a security boundary**

Async context can contain arbitrary mutable values.

Automatic flight-record attachment should not be used for secrets unless the application deliberately accepts their diagnostic exposure.

## **39.5 Prometheus and diagnostics are not protected endpoints**

The client returns objects and strings only.

Authentication, authorization, TLS, routing, rate limiting, and response-size controls belong to the application-owned exposure layer.

---

# **40. Runtime and Compatibility**

The current integration depends on:

```txt
node:events
node:buffer
node:async_hooks
node:perf_hooks
```

The connection and ticket layers also use:

```txt
process.nextTick()
setTimeout()
queueMicrotask()
AbortSignal-compatible listener methods
```

The current package metadata declares:

```txt
ES modules
Node.js >= 20.0.0
```

The integration is process-local.

It does not automatically aggregate across:

```txt
Node.js processes
cluster workers
worker threads
containers
hosts
```

No Redis server is required to construct the observability components, but meaningful automatic client instrumentation requires using the current client paths, and command/reply metrics require actual client activity.

---

# **41. Common Integration Misunderstandings**

| Assumption                                                     | Current behavior                                                                       |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `observability.enabled: false` disables metrics                | Metrics remain enabled unless `observability.metrics === false`                        |
| `observability.metrics: false` disables metrics only           | It also disables the default flight recorder                                           |
| `historyLimit` limits pending commands                         | It limits retained flight records                                                      |
| `maxPendingCommands` limits queue admission                    | It is a health threshold, not a pending-queue bound                                    |
| A queued offline command is already pending                    | It enters `pendingQueue` only at envelope commit                                       |
| `pending_commands` counts unresolved caller Promises           | It counts committed tickets awaiting wire settlement, including tombstones             |
| Timeout removes a committed ticket                             | The tombstone remains until its reply is consumed or the queue is rejected             |
| Every late wire outcome increments `late_replies_total`        | A late Redis error follows the `command:error` path                                    |
| Every command attempt increments `commands_total`              | Only successful, non-late replies do                                                   |
| Duration is Redis execution time only                          | It begins at ticket creation and includes local waiting                                |
| Pipelines produce per-ticket `command:start` records           | The current source records `pipeline:start` instead                                    |
| Pipeline ticket timeouts append `command:timeout`              | They update timeout metrics but do not append that record in the current pipeline hook |
| Async context is permanently stored on each ticket             | Records sample the active context at record time                                       |
| Metrics automatically contain request IDs                      | Current automatic metrics do not use context labels                                    |
| `client.prometheus()` includes all native client metrics       | It formats only the enterprise `RedisMetrics` registry                                 |
| `client.resetMetrics()` clears Prometheus series               | It resets native metrics only                                                          |
| `diagnostics().clear()` resets flight sequence                 | Sequence is preserved                                                                  |
| Tombstone gauges are reset when count reaches zero             | The current scan returns before writing zero                                           |
| Probe pressure and reconnect pressure use identical thresholds | Probe count criticality uses `>=`; client over-count handling uses `>`                 |
| `client.health().readiness` is pressure-aware                  | The top-level string is not; `health.probes.readiness` is                              |
| Client events and flight records have identical payloads       | They are separate channels with different payload shapes                               |

---

# **42. Confirmed Integration Limitations**

| Limitation                                        | Consequence                                                                                   |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Explicit client-side call sites                   | Instrumentation covers only paths currently wired in `client.js`                              |
| No per-ticket observability context capture       | Later records can contain a different or null active context                                  |
| No context-derived metric labels                  | Request and tenant fields are absent from automatic metrics                                   |
| No pending-queue length bound                     | Health thresholds do not prevent memory growth                                                |
| Tombstone scanning is linear                      | High pending counts increase pressure-check cost                                              |
| Pipeline timeout/abort record asymmetry           | Metrics update, but single-command record types are not appended by pipeline hooks            |
| No pipeline-level metrics                         | Pipeline records exist, but no dedicated enterprise pipeline counter or duration series       |
| `commands_total` is success-only                  | It is not a total attempt count                                                               |
| Duration histogram is success-only                | Errors and timeouts are absent from the distribution                                          |
| Late Redis errors are not counted as late replies | They follow `command:error`                                                                   |
| Admission errors have incomplete coverage         | Early validation, encoding, and closed-client guards do not all update `command_errors_total` |
| Tombstone gauges lack a zero-write path           | Last positive values can remain visible                                                       |
| Client pressure thresholds differ                 | Health criticality and reconnect handling can diverge at exact limits                         |
| `resetMetrics()` is partial                       | Enterprise metrics remain retained                                                            |
| Diagnostics clear is partial                      | It clears flight history only                                                                 |
| Prometheus excludes native metrics                | Only the enterprise registry is formatted                                                     |
| Health snapshot is not atomic                     | Queue and connection state can change between reads                                           |
| Pressure is calculated repeatedly                 | Aggregate health can scan tombstones more than once                                           |
| Selected redaction only                           | Context and arbitrary component use remain unredacted                                         |
| No automatic endpoint protection                  | Diagnostics, metrics, and health exposure is application-owned                                |
| No lifecycle cleanup of observability state       | Metrics and records remain after client shutdown                                              |
| No automatic cross-process aggregation            | Every client/process retains independent data                                                 |
| Internal fields remain unstable                   | `_observability`, `_health`, `_metrics`, and queue internals are not stable public APIs       |

---

# **43. Integration Summary**

The current standalone integration can be summarized as:

```txt
RawNodeRedis command
        │
        ▼
CommandTicket + CommandEnvelope
        │
        ├─► offline connection queue
        │       [not reply-pending]
        │
        ▼
transport commit
        │
        ├─► pending reply FIFO
        ├─► pending gauge
        └─► commit diagnostic
        │
        ▼
socket write and Redis reply
        │
        ▼
protocol demultiplexing
        │
        ├─► push frame: no pending shift
        │
        └─► reply: shift one ticket
                    │
          ┌─────────┼───────────┐
          │         │           │
       success    error       late
          │         │           │
          ▼         ▼           ▼
      counters   errors      late-reply
      histogram  record      accounting
                    │
                    ▼
            tombstone scan
```

The public reporting path is:

```txt
runWithContext() ─► raw async context

diagnostics()
  ├─► recent flight events
  ├─► combined observability snapshot
  └─► flight clear

metrics()
  ├─► native client metrics
  └─► enterprise RedisMetrics snapshot

prometheus()
  └─► enterprise RedisMetrics text

health()
  ├─► broader client health
  └─► RedisHealth probes
```

The integration provides useful automatic local instrumentation while preserving clear boundaries:

* The connection owns transport queues and socket state.
* The pending queue owns reply ordering.
* Tickets separate caller and wire settlement.
* `RedisObservability` owns context, metrics, and bounded history.
* `RedisHealth` reads local client state on demand.
* Applications own exposure, access control, aggregation, and durable retention.

Reply: “Begin Chapter 12” to continue.
