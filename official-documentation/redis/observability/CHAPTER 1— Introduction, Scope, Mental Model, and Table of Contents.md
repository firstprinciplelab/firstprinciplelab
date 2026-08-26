# **RawNode Redis — Observability Documentation**

## **CHAPTER 1 — Introduction, Scope, Mental Model, and Table of Contents**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Introduction**

RawNode Redis Observability is the package’s **in-process observability subsystem**. It provides focused primitives for:

* Recording counters, gauges, and histogram observations.
* Measuring elapsed time with histogram-backed timer closures.
* Retaining a bounded history of recent diagnostic records.
* Associating context with asynchronous application work.
* Producing snapshots for diagnostics and operations tooling.
* Formatting metric snapshots as Prometheus text.
* Deriving local liveness, readiness, dependency, and pressure reports from a client-like object.

The subsystem consists of six source modules and exposes seven named package exports:

```txt
RedisObservability
RedisMetrics
FlightRecorder
formatPrometheus
RedisHealth
RedisContext
redisContext
```

The implementation is deliberately **in-process**, **stateful**, and **pull-based**:

```txt
callers explicitly update state
            │
            ▼
state remains in JavaScript memory
            │
            ▼
callers request snapshots or text
```

It does not operate as a monitoring daemon, Redis server scraper, network exporter, distributed tracing backend, or durable audit store.

> **Essential distinction**
>
> `RedisObservability` does not independently discover or intercept Redis operations. The current `RawNodeRedis` client provides built-in integration by explicitly calling observability APIs from its own command, pipeline, connection, timeout, queue, and lifecycle paths.

---

# **2. What Problem Does RawNode Redis Observability Solve?**

Operating a Redis client requires more than knowing whether one command succeeded. Applications often need a coherent view of recent activity, queue pressure, elapsed operation time, asynchronous request context, and locally derived health.

Without a shared observability layer, those concerns become separate application-specific data structures with different naming, retention, and reporting behavior.

## **2.1 Challenge 1 — Operational measurements need consistent local storage**

A Redis integration may need to retain:

* Command counts.
* Error counts.
* Current queue depth.
* In-flight operation gauges.
* Duration distributions.
* Timeout and retry-related measurements.

Raw JavaScript variables can store these values, but they do not provide a common series model, label normalization, cardinality admission, snapshot format, or Prometheus formatting path.

## **2.2 Challenge 2 — Asynchronous work needs context continuity**

A command or diagnostic record may belong to a request, tenant, job, trace, or application operation.

Passing that context through every function manually is repetitive and can become inconsistent across promises and callbacks.

The subsystem provides two `AsyncLocalStorage`-based context models:

* The raw context owned by `RedisObservability`.
* The separately exported merging and freezing behavior of `RedisContext`.

These models are intentionally different and must not be treated as aliases.

## **2.3 Challenge 3 — Recent failures need history without unlimited accumulation**

A single aggregate counter can show that failures occurred, but it cannot explain their order or retain selected details about the most recent occurrences.

An unrestricted array of events can grow indefinitely.

`FlightRecorder` addresses this with an array-backed ring buffer that retains only the configured number of recent event objects.

## **2.4 Challenge 4 — Monitoring integrations need reportable data**

Mutable internal `Map` objects are useful for updates, but diagnostics pages and monitoring systems need report-shaped values.

The subsystem provides:

* Metric snapshots.
* Flight-recorder snapshots.
* A combined observability snapshot.
* Local health reports.
* A synchronous Prometheus text formatter.

The reporting APIs are invoked on demand. They do not push data to a remote system.

## **2.5 Challenge 5 — Health is not one boolean**

Several distinct operational questions can be asked about a Redis client:

* Has the local client object been destroyed?
* Does the client currently report itself as ready?
* Is the dependency locally considered available?
* Are pending commands, offline bytes, or timeout tombstones approaching configured limits?

`RedisHealth` returns separate reports for:

```txt
liveness
readiness
dependency
pressure
```

It does not combine those questions into a network probe, and it does not send `PING`.

---

# **The subsystem addresses these problems through focused, composable primitives.**

## **✓ In-memory counters, gauges, and histograms**

`RedisMetrics` stores explicitly admitted metric series in three `Map` objects and returns cloned snapshots on demand.

## **✓ Async context propagation**

`RedisObservability` owns a raw `AsyncLocalStorage` instance, while `RedisContext` provides a separate shallow-merge and top-level-freeze model.

## **✓ Bounded diagnostic history**

`FlightRecorder` overwrites older records after its configured ring-buffer limit is reached.

## **✓ Pull-based reporting**

Snapshots and Prometheus text are generated only when their corresponding methods are called.

## **✓ Local health projection**

`RedisHealth` reads client-visible state, optional connection reports, queue length, and tombstone information to calculate local health objects.

## **✓ Current client integration**

The current `RawNodeRedis` implementation constructs `RedisObservability` and `RedisHealth`, explicitly updates them from selected client paths, and exposes their output through client-facing diagnostics, metrics, Prometheus, context, and health methods.

---

# **3. Documentation Table of Contents**

1. **Introduction, Scope, Mental Model, and Table of Contents**
2. **Module Graph, Exports, Stability, and Construction**
3. **`RedisObservability`: Context, Recording, Snapshots, and Prometheus Facade**
4. **`RedisContext`: AsyncLocalStorage Propagation, Merge Semantics, and Binding**
5. **`RedisMetrics`: Registry Model, Naming, Labels, Cardinality, and Limits**
6. **Counters and Gauges: `inc()`, `set()`, and `add()`**
7. **Histograms and Timers: `observe()`, Buckets, and `startTimer()`**
8. **`FlightRecorder`: Ring Buffer, Ordering, Filtering, Clearing, and Snapshots**
9. **Prometheus Text Formatting: Counters, Gauges, Histograms, Labels, and Limitations**
10. **`RedisHealth`: Liveness, Readiness, Dependency, Pressure, and Snapshot Semantics**
11. **Integration with `RawNodeRedis`, Connections, Pending Queues, and Tombstones**
12. **State, Lifecycle, Reset/Clear Behavior, and Resource Ownership**
13. **Performance, Cardinality, Memory, and Operational Tuning**
14. **Security, Privacy, Sensitive Context, and Metrics Exposure**
15. **Production Recipes**
16. **Troubleshooting**
17. **FAQ and Reference Appendix**

---

# **4. Why an In-Process, Pull-Based Design?**

The implementation stores all observability state inside the current Node.js process.

It does not introduce an exporter socket, monitoring thread, worker pool, file store, database connection, or recurring background collection loop.

## **4.1 State stays close to the instrumented code**

Metric updates, flight records, and async context are written directly from application or client integration code.

The basic path is:

```txt
application or client action
          │
          ▼
synchronous in-memory update
          │
          ▼
later snapshot or formatting call
```

There is no intermediate network service between an instrumentation call and the local registry.

## **4.2 Reporting remains under caller control**

The subsystem returns JavaScript objects and strings.

The application decides:

* When to collect a snapshot.
* When to generate Prometheus text.
* Whether to expose the result through HTTP.
* Whether to log or store a diagnostic record externally.
* Whether access control is required.
* How often reports should be generated.

The subsystem itself makes none of those deployment decisions.

## **4.3 Retention is explicit**

`FlightRecorder` uses an explicit record-count limit.

`RedisMetrics` uses a configurable cross-type series admission budget under normal valid configuration.

These controls constrain retained item counts, but they do not establish a byte-level memory limit. A flight record can retain a reference to a large object, and metric labels can contain long strings.

## **4.4 No hidden collection lifecycle**

These modules do not start polling intervals or scheduled metric harvesters.

`RedisMetrics.startTimer()` does not schedule a timer. It captures `performance.now()` and returns a closure that calculates elapsed seconds when invoked.

## **4.5 Trade-offs remain visible**

Because state is in-process:

* It is lost when the process exits.
* It is not automatically shared across processes.
* It is not automatically aggregated across worker threads.
* It is not durable.
* It is not a substitute for an external monitoring backend.

The implementation supplies local instrumentation primitives; external retention and aggregation remain application or infrastructure responsibilities.

---

# **5. Relationship to RawNode Redis**

The observability subsystem can be used directly, and it is also integrated into the current high-level Redis client.

## **5.1 Package exposure**

The active package entrypoint re-exports the observability entrypoint:

```js
export * from './observability/index.js';
```

The package also defines a dedicated observability subpath:

```txt
rawnode-redis/observability
```

This makes the named observability exports reachable through both:

```js
import {
  RedisObservability,
  RedisMetrics,
  FlightRecorder,
  RedisHealth,
  RedisContext,
  redisContext,
  formatPrometheus,
} from 'rawnode-redis/observability';
```

and the package root:

```js
import {
  RedisObservability,
  RedisMetrics,
  RedisHealth,
} from 'rawnode-redis';
```

The dedicated subpath makes the intended subsystem boundary clearer.

## **5.2 Direct use**

Applications and internal libraries can construct the components independently.

For example:

```js
import {
  RedisMetrics,
  FlightRecorder,
  RedisContext,
} from 'rawnode-redis/observability';
```

Direct use does not require a Redis connection for metrics, context, flight recording, or Prometheus formatting.

`RedisHealth` requires a compatible client-like object for meaningful reports.

## **5.3 Current `RawNodeRedis` integration**

The current `RawNodeRedis` constructor creates:

```txt
one RedisObservability instance
one RedisHealth instance
```

The client exposes or delegates observability through these surfaces:

| `RawNodeRedis` surface             | Observability delegation                |
| ---------------------------------- | --------------------------------------- |
| `runWithContext(context, handler)` | Calls `RedisObservability.run()`        |
| `diagnostics().recent(limit)`      | Calls `FlightRecorder.recent()`         |
| `diagnostics().snapshot()`         | Calls `RedisObservability.snapshot()`   |
| `diagnostics().clear()`            | Calls `FlightRecorder.clear()`          |
| `prometheus()`                     | Calls `RedisObservability.prometheus()` |
| `metrics().enterprise`             | Returns `RedisMetrics.snapshot()`       |
| `health().probes`                  | Returns `RedisHealth.snapshot()`        |

The current client also makes explicit observability calls from selected paths involving:

* Connection errors.
* Command starts and commits.
* Resolved commands and Redis errors.
* Admission failures.
* Timeouts and aborts.
* Late replies.
* Pending-queue underflows.
* Pipeline activity.
* Timeout tombstone pressure.
* Client close and disconnect behavior.

> **Important distinction**
>
> This is built-in instrumentation at the `RawNodeRedis` client layer because `src/redis/client.js` explicitly calls the subsystem. `RedisObservability` itself does not monkey-patch clients, subscribe to arbitrary events, inspect Redis traffic, or automatically instrument unrelated code.

## **5.4 `RedisHealth` remains separate from the facade**

`RedisObservability` does not construct or own `RedisHealth`.

Their relationship is:

```txt
RedisObservability
  ├─ context
  ├─ metrics
  └─ flight

RedisHealth
  └─ client-like object
```

The current `RawNodeRedis` client constructs both objects separately.

---

# **6. Source-Visible Design Principles**

The current implementation reflects several clear operational principles.

## **6.1 Explicit instrumentation over hidden interception**

Metrics change only when `inc()`, `set()`, `add()`, `observe()`, or a timer closure is called.

Flight history changes only when `record()` is called.

The subsystem does not infer command activity from sockets or parser traffic.

## **6.2 Composable components over a single mandatory object**

Each major responsibility is separately exported:

```txt
metrics
flight history
context
health
formatting
```

Applications can use only the pieces they need.

## **6.3 Pull reporting over automatic delivery**

Snapshots, health objects, and Prometheus text are generated by direct method calls.

No reporting channel is opened automatically.

## **6.4 Bounded record count over unlimited history**

`FlightRecorder` allocates a ring-buffer array from its configured limit and overwrites the oldest position as new records arrive.

## **6.5 Local projection over remote probing**

`RedisHealth` derives reports from the supplied client-like object.

It does not independently connect to Redis, send commands, or verify server state over the network.

## **6.6 Separate context models over hidden equivalence**

`RedisObservability.run()` and `RedisContext.run()` both use `AsyncLocalStorage`, but they have different behavior.

| Behavior            | `RedisObservability.run()` | `RedisContext.run()`                     |
| ------------------- | -------------------------- | ---------------------------------------- |
| Storage object      | Raw `AsyncLocalStorage`    | `RedisContext`-owned `AsyncLocalStorage` |
| Parent-store merge  | No                         | Yes, shallow merge                       |
| Supplied context    | Becomes the callback store | Overwrites matching parent properties    |
| Top-level freeze    | No                         | Yes                                      |
| Nested clone/freeze | No                         | No                                       |
| Shared singleton    | No                         | `redisContext`                           |

## **6.7 Application ownership of exposure**

The subsystem formats data but does not decide who may read it.

Authentication, authorization, HTTP routing, network encryption, and rate limiting must be implemented by the application or deployment layer that exposes the output.

---

# **7. Who Should Use This Subsystem?**

RawNode Redis Observability is appropriate for developers who need one or more of the following.

## **7.1 RawNode Redis client diagnostics**

The current high-level client already integrates these components. Client users can retrieve:

* Recent diagnostics.
* Enterprise metric snapshots.
* Prometheus text.
* Async context integration.
* Local health probes.

## **7.2 Application-owned Redis wrappers**

A service wrapper can record operation-specific metrics and diagnostic events around its Redis calls without modifying the underlying registry implementation.

## **7.3 Internal operational endpoints**

Applications can use the snapshot and formatting APIs as inputs to their own authenticated diagnostics or metrics routes.

The HTTP layer remains external to this subsystem.

## **7.4 Test and verification tooling**

The in-memory state and explicit reset/clear methods support deterministic assertions around:

* Counter changes.
* Gauge values.
* Histogram observations.
* Recorded event order.
* Active async context.
* Local health calculations.

## **7.5 Libraries that need injectable observability state**

`RedisObservability` accepts existing `AsyncLocalStorage`, `RedisMetrics`, and `FlightRecorder` instances when they are instances of the expected classes.

This permits controlled state ownership and component reuse.

---

# **8. Who Should Not Use It as a Complete Monitoring Solution?**

Do not treat this subsystem as a replacement for:

* A Prometheus server.
* A network exporter process.
* A durable logging platform.
* A distributed tracing backend.
* An OpenTelemetry SDK.
* A Redis server monitoring agent.
* A cross-process metrics aggregator.
* A persistent audit trail.
* A remote liveness probe.
* A centralized incident-management system.

It can provide data to those systems through application-owned integration, but it does not implement them.

Do not use `RedisHealth.liveness()` as proof that Redis is reachable. That method checks whether the supplied client has been marked destroyed.

Do not store secrets or unrestricted payloads in labels, context, or flight records and assume the subsystem will redact them. It does not contain an automatic redaction policy.

---

# **9. Exact Module Composition**

| Repository path                             | Primary responsibility                               | Retained state                                             |
| ------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------- |
| `src/redis/observability/index.js`          | Entrypoint exports and `RedisObservability` facade   | Context, metrics, and flight-recorder references           |
| `src/redis/observability/RedisMetrics.js`   | Counter, gauge, histogram, and elapsed-time registry | Three `Map` objects, series-drop count, creation timestamp |
| `src/redis/observability/FlightRecorder.js` | Bounded newest-first diagnostic history              | Ring-buffer array, cursor, size, sequence                  |
| `src/redis/observability/prometheus.js`     | Prometheus text formatting                           | None                                                       |
| `src/redis/observability/RedisContext.js`   | Shallow-merging and top-level-freezing async context | One `AsyncLocalStorage` per instance                       |
| `src/redis/observability/RedisHealth.js`    | Local client health and pressure projection          | Client reference and options reference                     |

## **9.1 Direct Node.js dependencies**

The subsystem directly imports:

```txt
node:async_hooks
node:perf_hooks
```

`AsyncLocalStorage` provides asynchronous context storage.

`performance.now()` provides elapsed-time measurement for `RedisMetrics.startTimer()`.

## **9.2 Network and resource boundary**

None of the six observability modules directly imports:

```txt
node:net
node:tls
node:worker_threads
node:fs
```

They do not directly create:

* Redis sockets.
* HTTP servers.
* Worker threads.
* Files.
* Reconnect loops.
* Polling intervals.
* Event emitters.

`RedisHealth` may call methods on a supplied client-like object, but it does not own that client’s resources.

---

# **10. Public-Surface Overview**

The active package root and the `rawnode-redis/observability` package subpath expose the observability entrypoint’s named exports.

| Export               | Kind     | Purpose                                                                           | Classification              |
| -------------------- | -------- | --------------------------------------------------------------------------------- | --------------------------- |
| `RedisObservability` | Class    | Facade over raw async context, metrics, flight history, snapshots, and formatting | Package-public named export |
| `RedisMetrics`       | Class    | In-memory counter, gauge, and histogram registry                                  | Package-public named export |
| `FlightRecorder`     | Class    | Bounded diagnostic ring buffer                                                    | Package-public named export |
| `formatPrometheus`   | Function | Converts a supplied metric snapshot into text                                     | Package-public named export |
| `RedisHealth`        | Class    | Calculates local liveness, readiness, dependency, and pressure reports            | Package-public named export |
| `RedisContext`       | Class    | Provides shallow-merging, top-level-frozen async context                          | Package-public named export |
| `redisContext`       | Instance | Shared `RedisContext` singleton                                                   | Package-public named export |

## **10.1 No observability-entrypoint default export**

`src/redis/observability/index.js` defines no default export.

This is invalid:

```js
import observability from 'rawnode-redis/observability';
```

Use named imports:

```js
import {
  RedisObservability,
  RedisMetrics,
} from 'rawnode-redis/observability';
```

## **10.2 Component default exports**

Several component files define their own default exports:

```txt
RedisMetrics.js
FlightRecorder.js
prometheus.js
RedisContext.js
RedisHealth.js
```

Those component-level defaults do not create a default export on the observability entrypoint.

## **10.3 `DEFAULT_BUCKETS` export boundary**

`DEFAULT_BUCKETS` is a named export from:

```txt
src/redis/observability/RedisMetrics.js
```

It is not re-exported by:

```txt
src/redis/observability/index.js
```

It is therefore a component-module export rather than an observability-entrypoint or package-root export.

## **10.4 Main instance surfaces**

| Instance             | Main methods                                                                    | Important visible properties               |
| -------------------- | ------------------------------------------------------------------------------- | ------------------------------------------ |
| `RedisObservability` | `run()`, `current()`, `record()`, `snapshot()`, `prometheus()`                  | `context`, `metrics`, `flight`             |
| `RedisMetrics`       | `inc()`, `set()`, `add()`, `observe()`, `startTimer()`, `snapshot()`, `reset()` | Configuration values and three metric maps |
| `FlightRecorder`     | `record()`, `recent()`, `clear()`, `snapshot()`                                 | Ring storage, cursor, size, sequence       |
| `RedisContext`       | `run()`, `enter()`, `get()`, `bind()`                                           | `storage`                                  |
| `RedisHealth`        | `liveness()`, `readiness()`, `dependency()`, `pressure()`, `snapshot()`         | `client`, `options`                        |

Visible mutable maps, arrays, counters, cursors, storage objects, and retained client references are not automatically established as stable mutation APIs.

---

# **11. Mental Model**

The subsystem can be understood as five cooperating operations.

## **11.1 Establish context**

A caller runs work inside an async context:

```txt
context object
     │
     ▼
AsyncLocalStorage.run()
     │
     ▼
context available during callback execution
```

The facade and `RedisContext` use separate storage instances unless the caller explicitly coordinates them.

## **11.2 Record measurements**

Callers update metrics explicitly:

```txt
inc()      ──► counter Map
set/add()  ──► gauge Map
observe()  ──► histogram Map
```

Metric series are identified by normalized metric names and normalized labels.

## **11.3 Record diagnostic events**

Callers append records explicitly:

```txt
type + data
     │
     ▼
shallow-frozen event wrapper
     │
     ▼
FlightRecorder ring buffer
```

When the buffer is full, the next event overwrites the oldest position.

## **11.4 Pull reports**

A caller requests:

```txt
metrics.snapshot()
flight.snapshot()
observability.snapshot()
observability.prometheus()
health.snapshot()
```

Each report is constructed when requested.

## **11.5 Expose or transport externally**

The application may then:

```txt
return through an HTTP route
log through an application logger
send to an external collector
inspect in tests
display in an operations console
```

Those actions are outside the observability subsystem.

---

# **12. Composition and Data Flow**

## **12.1 Standalone observability flow**

```txt
application or integration code
              │
              ├─► RedisObservability.run(context, fn)
              │       └─► raw AsyncLocalStorage store
              │
              ├─► RedisObservability.current()
              │       └─► active store or null
              │
              ├─► RedisObservability.metrics
              │       └─► RedisMetrics
              │              ├─► counter Map
              │              ├─► gauge Map
              │              └─► histogram Map
              │
              ├─► RedisObservability.record(type, payload)
              │       └─► FlightRecorder ring buffer
              │
              ├─► RedisObservability.snapshot()
              │       ├─► metrics.snapshot()
              │       ├─► flight.snapshot()
              │       └─► current context reference
              │
              └─► RedisObservability.prometheus()
                      └─► formatPrometheus(metrics.snapshot())
                                  │
                                  └─► one synchronous text string
```

## **12.2 Independent merged-context flow**

```txt
caller
  │
  ├─► RedisContext.run(context, fn)
  │       ├─► read parent store
  │       ├─► shallow-merge parent + supplied context
  │       ├─► freeze merged top-level object
  │       └─► execute callback in merged store
  │
  ├─► RedisContext.enter(context)
  │       └─► enter merged store for current execution chain
  │
  └─► RedisContext.bind(fn)
          └─► return context-capturing wrapper
```

## **12.3 Local health flow**

```txt
client-like object
      │
      ├─► destroyed state
      ├─► isReady()
      ├─► connection.health()
      ├─► connection.snapshot()
      ├─► connection.endpoint()
      ├─► pendingQueue.length
      ├─► pendingQueue.tombstoneStats()
      └─► client options and capabilities
                    │
                    ▼
               RedisHealth
                    │
                    ├─► liveness()
                    ├─► readiness()
                    ├─► dependency()
                    ├─► pressure()
                    └─► snapshot()
```

## **12.4 Current `RawNodeRedis` integration flow**

```txt
RawNodeRedis
    │
    ├─► selected client lifecycle paths
    │       ├─► metrics.inc/set/observe()
    │       └─► flight.record()
    │
    ├─► runWithContext()
    │       └─► RedisObservability.run()
    │
    ├─► diagnostics()
    │       ├─► recent()
    │       ├─► snapshot()
    │       └─► clear()
    │
    ├─► prometheus()
    │       └─► RedisObservability.prometheus()
    │
    ├─► metrics().enterprise
    │       └─► RedisMetrics.snapshot()
    │
    └─► health().probes
            └─► RedisHealth.snapshot()
```

---

# **13. State and Ownership Model**

All observability-owned state is retained in JavaScript memory.

```txt
Node.js process
│
├─ RedisObservability instance
│  │
│  ├─ context
│  │    └─ AsyncLocalStorage
│  │       [injected or created by the facade]
│  │
│  ├─ metrics
│  │    └─ RedisMetrics
│  │       ├─ counters: Map
│  │       ├─ gauges: Map
│  │       ├─ histograms: Map
│  │       ├─ droppedSeries
│  │       └─ createdAt
│  │
│  └─ flight
│       └─ FlightRecorder
│          ├─ ring-buffer array
│          ├─ cursor
│          ├─ size
│          └─ sequence
│
├─ RedisContext instance
│  └─ storage: AsyncLocalStorage
│
├─ redisContext singleton
│  └─ one shared RedisContext instance
│
├─ RedisHealth instance
│  ├─ retained client-like reference
│  └─ retained options reference
│
└─ formatPrometheus()
   └─ stateless synchronous formatter
```

## **13.1 Facade ownership**

When valid component instances are supplied to `RedisObservability`, the facade retains references to them.

When they are not supplied, the facade creates:

```txt
new AsyncLocalStorage()
new RedisMetrics(options)
new FlightRecorder(options)
```

The facade does not later close, disable, replace, or destroy injected components.

## **13.2 Reset and clear ownership**

The available state-management methods are:

```txt
RedisMetrics.reset()
FlightRecorder.clear()
```

There is no facade-level aggregate reset.

`RedisContext` exposes no reset, disable, or close method.

`RedisHealth` exposes no cleanup method because it creates no resource of its own; it retains a reference to the supplied client-like object.

---

# **14. Minimal Quick Start**

The dedicated package subpath can be used directly:

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability = new RedisObservability({
  prefix: 'checkout_redis',
  maxSeries: 256,
  limit: 128,
});

let operationSnapshot;

await observability.run(
  {
    requestId: 'req-42',
    component: 'cache',
  },
  async () => {
    const stopTimer = observability.metrics.startTimer(
      'operation_duration_seconds',
      { operation: 'lookup' },
    );

    observability.metrics.inc(
      'operations_total',
      1,
      { operation: 'lookup' },
    );

    observability.metrics.set(
      'in_flight_operations',
      1,
      { operation: 'lookup' },
    );

    observability.record('operation:start', {
      operation: 'lookup',
    });

    try {
      // Application-owned Redis work belongs here.

      observability.record('operation:success', {
        operation: 'lookup',
      });
    } finally {
      const elapsedSeconds = stopTimer({
        outcome: 'complete',
      });

      observability.metrics.set(
        'in_flight_operations',
        0,
        { operation: 'lookup' },
      );

      observability.record('operation:complete', {
        operation: 'lookup',
        elapsedSeconds,
      });
    }

    // The active context is present because this snapshot is taken
    // inside RedisObservability.run().
    operationSnapshot = observability.snapshot();
  },
);

const prometheusText = observability.prometheus();

console.log(operationSnapshot.context);
console.log(operationSnapshot.metrics);
console.log(operationSnapshot.flight);
console.log(prometheusText);

// Outside run(), no context store is active for this execution path.
console.log(observability.current()); // null

// Explicitly clear retained component state when required.
observability.metrics.reset();
observability.flight.clear();
```

## **14.1 What this example creates**

The constructor creates:

* One raw `AsyncLocalStorage`.
* One `RedisMetrics` registry.
* One `FlightRecorder`.

It does not create:

* A Redis client.
* A Redis connection.
* A worker.
* An HTTP server.
* A scheduled reporting task.

## **14.2 What the example records**

The example creates or updates:

* A counter series for completed operation attempts.
* A gauge series for in-flight operations.
* A histogram series containing elapsed seconds.
* Three flight-recorder events.
* An active context while the callback runs.

## **14.3 Combined snapshot shape**

At the top level, `RedisObservability.snapshot()` returns:

```js
{
  metrics: RedisMetricsSnapshot,
  flight: FlightRecorderSnapshot,
  context: currentStoreOrNull,
}
```

The top-level wrapper is newly created for the call.

The current context is included by reference. The facade does not deep-clone it.

## **14.4 Prometheus output ownership**

`prometheus()` takes a fresh metric snapshot, formats it synchronously, and returns a string.

The application remains responsible for serving, securing, caching, or transporting that string.

---

# **15. Runtime and Compatibility**

The observability subsystem uses ESM import and export syntax.

The active package metadata declares:

```txt
Node.js >= 20.0.0
```

The direct runtime requirements used by these modules include:

| Requirement                                 | Used by                                       |
| ------------------------------------------- | --------------------------------------------- |
| `AsyncLocalStorage` from `node:async_hooks` | `RedisObservability`, `RedisContext`          |
| `performance.now()` from `node:perf_hooks`  | `RedisMetrics.startTimer()`                   |
| JavaScript `Map`                            | Metric registries                             |
| JavaScript arrays                           | Flight recorder, snapshots, histogram buckets |
| `Date.now()`                                | Records, uptime values, health timestamps     |

No browser compatibility claim is established by these Node-oriented modules.

A Redis server is not required to use:

* `RedisMetrics`.
* `FlightRecorder`.
* `RedisContext`.
* `RedisObservability` without client integration.
* `formatPrometheus()`.

`RedisHealth` can be instantiated with any object, but meaningful reports require the client-like fields and methods it reads.

---

# **16. Confirmed Limitations**

## **16.1 The subsystem alone does not automatically instrument Redis commands**

Creating `RedisObservability` does not attach it to a client or discover command activity.

The current `RawNodeRedis` client supplies explicit built-in integration from `src/redis/client.js`.

Other clients or application wrappers must call the APIs themselves.

## **16.2 No exporter server is included**

`formatPrometheus()` and `RedisObservability.prometheus()` return text.

They do not:

* Open a port.
* Register an HTTP route.
* Add access control.
* Push data to Prometheus.
* Perform remote write.
* Implement service discovery.

## **16.3 No durable storage is included**

Metric series and flight history are lost when the process exits.

No file, Redis key, database table, or remote service is used for persistence.

## **16.4 No cross-process aggregation is included**

Each instance owns process-local state.

There is no automatic merge across:

* Multiple application processes.
* Cluster workers.
* Worker threads.
* Containers.
* Hosts.

## **16.5 No OpenTelemetry implementation is included**

The subsystem does not create:

* Spans.
* Trace IDs.
* Span exporters.
* OpenTelemetry metrics.
* Sampling policies.
* Context propagators for network boundaries.

Context objects may contain caller-defined identifiers, but that does not make them OpenTelemetry spans.

## **16.6 No automatic sensitive-data redaction is included**

The observability components store the context, labels, and event data supplied to them.

The current `RawNodeRedis` client redacts selected data before passing it to some observability calls, but the subsystem itself has no general redaction engine.

## **16.7 Context immutability is limited**

`RedisContext` freezes the merged top-level context object.

It does not:

* Deep-freeze nested objects.
* Clone nested objects.
* Prevent mutation through another retained reference.

`RedisObservability.run()` does not freeze its context object.

## **16.8 Flight-record data is retained by reference**

The event wrapper created by `FlightRecorder.record()` is shallow-frozen.

Its `data` value is not cloned or recursively frozen.

A retained data object can therefore:

* Be mutated elsewhere.
* Retain a larger object graph.
* Contain sensitive application values.

## **16.9 Health is a local projection**

`RedisHealth` does not send `PING`.

Its reports depend on the supplied client-like object’s local state and optional methods.

A non-destroyed but disconnected client can therefore report liveness as `up`.

## **16.10 Backpressure is not itself a pressure-status threshold**

`RedisHealth.pressure()` reports connection `needDrain` as `backpressure`.

The calculated pressure status is based on pending, offline-byte, and tombstone ratios. The backpressure boolean does not directly raise that status.

## **16.11 No aggregate cleanup method exists**

`RedisObservability` has no:

```txt
close()
destroy()
reset()
```

Callers must use component-level state methods where applicable.

## **16.12 No observability events are emitted**

These six modules do not extend `EventEmitter` and do not expose an event-listener API.

The current high-level client emits client events separately and also records selected observability data.

## **16.13 Prometheus formatting is not a validation service**

The formatter trusts the supplied snapshot structure.

It does not provide complete schema validation, metric conflict detection, HTTP content negotiation, or external Prometheus server behavior.

## **16.14 Record count and series count are not byte limits**

A configured flight-recorder limit constrains event count, not the size of referenced data.

The metric series budget constrains admitted series under a valid effective configuration, not label length, string size, or generated snapshot size.

---

# **17. Operational Summary**

RawNode Redis Observability supplies a focused in-process path from explicit instrumentation to application-owned reporting:

```txt
application or RawNodeRedis integration
                 │
                 ▼
      context + metrics + records
                 │
                 ▼
       process-local retained state
                 │
                 ▼
   snapshots + health reports + text
                 │
                 ▼
 application-owned exposure or storage
```

Its responsibility ends at the generated object or string.

It does not own the monitoring transport, durable backend, HTTP boundary, access policy, or external aggregation system.

The central operating model is:

```txt
instrument explicitly
retain locally
report on demand
expose deliberately
```

Reply: “Begin Chapter 2” to continue.
