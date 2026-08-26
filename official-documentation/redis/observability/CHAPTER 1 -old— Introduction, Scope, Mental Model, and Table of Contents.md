# **RawNode Redis — Observability Documentation**

## **CHAPTER 1 — Introduction, Scope, Mental Model, and Table of Contents**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: None for this chapter.
> Source status: Current source verified for this chapter.

# **1. Introduction**

RawNode Redis Observability is a small, in-process toolkit for collecting application-defined Redis metrics, retaining bounded diagnostic history, propagating asynchronous context, formatting Prometheus text, and projecting local client health.

The subsystem is intentionally compositional:

* `RedisObservability` combines raw `AsyncLocalStorage`, `RedisMetrics`, and `FlightRecorder`.
* `RedisMetrics` stores counters, gauges, and histograms in memory.
* `FlightRecorder` retains a bounded, newest-first history of diagnostic records.
* `formatPrometheus()` converts a metrics snapshot into one Prometheus-compatible text string.
* `RedisContext` provides a separate context-propagation model with shallow merging and top-level freezing.
* `RedisHealth` derives local health and pressure reports from a client-like object.

> **Core operating model**
>
> Instrumentation is explicit, state is process-local, and reporting is pull-based. Callers update metrics and flight history themselves, then retrieve snapshots or Prometheus text when needed.

This subsystem does **not** automatically observe Redis commands merely because a Redis client exists. Automatic integration requires explicit calls from adjacent client code and must be verified in the current client implementation.

# **2. Responsibility Boundary**

The observability subsystem owns or references in-memory JavaScript state. It does not own a Redis transport or monitoring server.

## **2.1 What it provides**

| Capability               | Component                       | Source-backed behavior                                                             |
| ------------------------ | ------------------------------- | ---------------------------------------------------------------------------------- |
| Async execution context  | `RedisObservability`            | Uses a raw `AsyncLocalStorage` instance                                            |
| Merged, frozen context   | `RedisContext`                  | Shallow-merges parent and supplied context, then freezes the top-level object      |
| Counters                 | `RedisMetrics`                  | Stores explicitly updated counter series in a `Map`                                |
| Gauges                   | `RedisMetrics`                  | Stores explicitly set or incremented gauge series in a `Map`                       |
| Histograms               | `RedisMetrics`                  | Stores observations in caller-selected or default buckets                          |
| Elapsed-time observation | `RedisMetrics.startTimer()`     | Uses `performance.now()` and records elapsed seconds                               |
| Diagnostic history       | `FlightRecorder`                | Stores bounded records in an in-memory ring buffer                                 |
| Metrics exposition       | `formatPrometheus()`            | Synchronously formats a supplied snapshot into text                                |
| Local health projection  | `RedisHealth`                   | Calculates liveness, readiness, dependency, and pressure from client-visible state |
| Combined snapshot        | `RedisObservability.snapshot()` | Returns metrics, flight-recorder, and current-context values                       |

## **2.2 What it does not provide**

| Capability                                          | Status                                       |
| --------------------------------------------------- | -------------------------------------------- |
| Automatic Redis command instrumentation             | ❌ **Not implemented by these modules alone** |
| Network metrics exporter                            | ❌ **Not implemented**                        |
| HTTP `/metrics`, `/health`, or readiness routes     | ❌ **Not implemented**                        |
| Redis server scraping                               | ❌ **Not implemented**                        |
| Active `PING` health probes                         | ❌ **Not implemented**                        |
| OpenTelemetry spans or trace export                 | ❌ **Not implemented**                        |
| Logging pipeline or log transport                   | ❌ **Not implemented**                        |
| Persistence or durable diagnostic storage           | ❌ **Not implemented**                        |
| Cross-process or worker-thread aggregation          | ❌ **Not implemented**                        |
| Prometheus remote write                             | ❌ **Not implemented**                        |
| Authentication or authorization for exposed metrics | ❌ **Not implemented**                        |
| Automatic sensitive-data redaction                  | ❌ **Not implemented**                        |
| Aggregate `close()`, `destroy()`, or `reset()`      | ❌ **Not implemented**                        |

No module in this subsystem opens a Redis socket, spawns a worker, writes a file, emits `EventEmitter` events, or performs network I/O. `startTimer()` measures elapsed time; it does not create a scheduled timer.

# **3. Who Should Use This Subsystem?**

Use RawNode Redis Observability when application or client integration code needs:

* In-process counters, gauges, and histograms with bounded series admission.
* Short-lived operational snapshots for diagnostics or support tooling.
* A bounded history of recent events without file or database persistence.
* Async request or operation context associated with manually recorded activity.
* Prometheus text that an application-owned HTTP layer can expose.
* Local health reports derived from an existing Redis client’s state, queues, and connection snapshots.
* Building blocks that can be injected, replaced, reset, or cleared independently.

Typical consumers include:

* Redis client orchestration code.
* Application service wrappers around Redis commands.
* Internal diagnostics endpoints.
* Test harnesses that need deterministic in-memory metrics.
* Operational tooling that periodically pulls snapshots.
* Application-owned monitoring routes.

# **4. Who Should Not Use It?**

Do not treat this subsystem as a replacement for:

* A Prometheus exporter process.
* A distributed tracing system.
* A durable audit log.
* A centralized metrics backend.
* A network-level Redis availability probe.
* Cross-process metrics aggregation.
* A command interceptor that automatically discovers every Redis operation.
* A security boundary for diagnostic output.

Use an application-owned integration layer when metrics must be served over HTTP, authenticated, aggregated across processes, retained durably, or forwarded to an external monitoring system.

> ⚠️ **Integration verification**
>
> Whether `RawNodeRedis` constructs this subsystem, emits specific metric names, records command events, or exposes diagnostics through client methods requires verification in the current `src/redis/client.js`.

# **5. Exact Module Composition**

| Repository path                             | Primary responsibility                                | Retained state                                           |
| ------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------- |
| `src/redis/observability/index.js`          | Entrypoint exports and `RedisObservability` facade    | Context, metrics, and flight-recorder references         |
| `src/redis/observability/RedisMetrics.js`   | Counter, gauge, histogram, and timer registry         | Three `Map` objects, dropped-series count, creation time |
| `src/redis/observability/FlightRecorder.js` | Bounded newest-first diagnostic history               | Ring-buffer array, cursor, size, sequence                |
| `src/redis/observability/prometheus.js`     | Prometheus text formatting                            | None                                                     |
| `src/redis/observability/RedisContext.js`   | Merging and freezing wrapper over `AsyncLocalStorage` | One `AsyncLocalStorage` per instance                     |
| `src/redis/observability/RedisHealth.js`    | Local client health and pressure projection           | Client and options references                            |

The subsystem directly uses these Node.js built-ins:

```txt
node:async_hooks
node:perf_hooks
```

The modules use ESM import and export syntax and assume a Node.js or compatible server runtime.

> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

# **6. Public-Surface Overview**

The observability entrypoint exports seven named symbols.

| Export               | Kind     | Purpose                                                                           | Classification                  |
| -------------------- | -------- | --------------------------------------------------------------------------------- | ------------------------------- |
| `RedisObservability` | Class    | Facade over raw async context, metrics, flight history, snapshots, and formatting | Observability entrypoint export |
| `RedisMetrics`       | Class    | In-memory counter, gauge, and histogram registry                                  | Observability entrypoint export |
| `FlightRecorder`     | Class    | Bounded diagnostic ring buffer                                                    | Observability entrypoint export |
| `formatPrometheus`   | Function | Formats a supplied metrics snapshot as text                                       | Observability entrypoint export |
| `RedisHealth`        | Class    | Computes local health and pressure reports                                        | Observability entrypoint export |
| `RedisContext`       | Class    | Wraps `AsyncLocalStorage` with shallow merge and freeze semantics                 | Observability entrypoint export |
| `redisContext`       | Instance | Shared `RedisContext` singleton                                                   | Observability entrypoint export |

Package-level reachability is not established by the observability entrypoint itself.

> ⚠️ **Needs verification in `src/redis/index.js` or the active package entrypoint.**

The entrypoint has **no default export**.

`DEFAULT_BUCKETS` is a named export from `src/redis/observability/RedisMetrics.js`. It is **not** re-exported by `src/redis/observability/index.js`.

Component files also define their own default exports, but those defaults do not create a default export on the observability entrypoint.

## **6.1 Main instance surfaces**

| Instance             | Public methods                                                                  | Important visible properties                     |
| -------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------ |
| `RedisObservability` | `run()`, `current()`, `record()`, `snapshot()`, `prometheus()`                  | `context`, `metrics`, `flight`                   |
| `RedisMetrics`       | `inc()`, `set()`, `add()`, `observe()`, `startTimer()`, `snapshot()`, `reset()` | Maps, prefix, series limit, dropped-series count |
| `FlightRecorder`     | `record()`, `recent()`, `clear()`, `snapshot()`                                 | Ring-buffer storage, cursor, size, sequence      |
| `RedisContext`       | `run()`, `enter()`, `get()`, `bind()`                                           | `storage`                                        |
| `RedisHealth`        | `liveness()`, `readiness()`, `dependency()`, `pressure()`, `snapshot()`         | `client`, `options`                              |

Mutable maps, arrays, counters, cursors, storage objects, and retained client references are visible implementation fields. Their visibility does not establish them as stable APIs.

# **7. Documentation Table of Contents**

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

# **8. Mental Model**

The subsystem follows four principles.

## **8.1 Instrument explicitly**

Nothing in these six modules intercepts Redis commands or listens to Redis client events.

The caller decides when to:

* Increment a counter.
* Set or add to a gauge.
* Observe a histogram value.
* Start and stop a duration measurement.
* Append a flight record.
* Enter an async context.
* Calculate health.

## **8.2 Retain only in-process state**

Metrics, context, and diagnostic records exist inside the current JavaScript process.

* `RedisMetrics` retains metric series in `Map` objects.
* `FlightRecorder` retains event objects in an array-backed ring buffer.
* `AsyncLocalStorage` retains context associations for asynchronous execution.
* `RedisHealth` reads a retained client reference when a report is requested.
* `formatPrometheus()` retains nothing after it returns.

## **8.3 Pull reports when needed**

The subsystem does not push data to a monitoring server.

Callers pull information through:

```txt
RedisMetrics.snapshot()
FlightRecorder.snapshot()
RedisObservability.snapshot()
RedisObservability.prometheus()
RedisHealth.liveness()
RedisHealth.readiness()
RedisHealth.dependency()
RedisHealth.pressure()
RedisHealth.snapshot()
```

## **8.4 Keep facade context and merged context separate**

`RedisObservability.context` is a raw `AsyncLocalStorage`.

`RedisContext` is an independent wrapper with different semantics.

| Behavior                    | `RedisObservability.run()`                 | `RedisContext.run()`                  |
| --------------------------- | ------------------------------------------ | ------------------------------------- |
| Storage object              | Raw `AsyncLocalStorage`                    | Internally owned `AsyncLocalStorage`  |
| Parent-store merge          | No                                         | Yes, shallow merge                    |
| Supplied context precedence | Replaces the active store for the callback | Overwrites matching parent properties |
| Top-level freeze            | No                                         | Yes                                   |
| Nested cloning or freezing  | No                                         | No                                    |
| Shared singleton available  | No                                         | Yes, through `redisContext`           |

These APIs should not be treated as interchangeable.

# **9. Composition and Data Flow**

```txt
application / RawNodeRedis integration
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

`RedisContext` is independent of the facade:

```txt
caller
  │
  ├─► RedisContext.run(context, fn)
  │       ├─► read parent store
  │       ├─► shallow-merge parent + context
  │       ├─► freeze merged top-level object
  │       └─► AsyncLocalStorage.run()
  │
  ├─► RedisContext.enter(context)
  │       └─► AsyncLocalStorage.enterWith()
  │
  └─► RedisContext.bind(fn)
          └─► context-capturing wrapper function
```

`RedisHealth` is exported separately and is not owned by `RedisObservability`:

```txt
client-like object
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

`RedisHealth` performs local projection only. It does not send `PING` or another Redis command.

# **10. State and Ownership Model**

```txt
Node.js process
│
├─ RedisObservability instance
│  │
│  ├─ context
│  │    └─ AsyncLocalStorage
│  │       [externally injected or created by the facade]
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
│          ├─ fixed-capacity array when limit > 0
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

`RedisObservability` can accept externally created context, metrics, and flight-recorder objects when they are instances of the expected classes. It does not close, reset, disable, or otherwise manage the lifecycle of injected objects.

There is no facade-level cleanup method.

Component-level state management consists of:

```txt
RedisMetrics.reset()
FlightRecorder.clear()
```

`RedisContext` exposes no reset, disable, or close method. `RedisHealth` exposes no cleanup method.

# **11. Minimal Quick Start**

Because package-level re-export status is not established here, import from the exact observability module path.

```js
import { RedisObservability } from './src/redis/observability/index.js';

const observability = new RedisObservability({
  prefix: 'checkout_redis',
  maxSeries: 256,
  limit: 128,
});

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
      stopTimer({ outcome: 'complete' });

      observability.metrics.set(
        'in_flight_operations',
        0,
        { operation: 'lookup' },
      );
    }
  },
);

const snapshot = observability.snapshot();
const prometheusText = observability.prometheus();

console.log(snapshot.metrics);
console.log(snapshot.flight);
console.log(prometheusText);

// Explicitly clear retained component state when required.
observability.metrics.reset();
observability.flight.clear();
```

## **11.1 What this example changes**

The example explicitly:

* Creates one `RedisObservability` facade.
* Creates its default `AsyncLocalStorage`, `RedisMetrics`, and `FlightRecorder`.
* Establishes a context while the callback runs.
* Creates counter, gauge, and histogram series.
* Appends diagnostic records.
* Pulls a combined snapshot.
* Pulls Prometheus text.
* Resets metric state.
* Clears retained flight history.

It does not open a Redis connection or expose an HTTP endpoint.

## **11.2 Combined snapshot shape**

At the top level, `snapshot()` returns:

```js
{
  metrics: RedisMetricsSnapshot,
  flight: FlightRecorderSnapshot,
  context: currentStoreOrNull,
}
```

The top-level object is newly created for each call. The current context is included as the active store reference; it is not deep-cloned by the facade.

## **11.3 Prometheus output ownership**

`prometheus()` synchronously formats a fresh metrics snapshot and returns a string.

Serving that string over HTTP is the application’s responsibility.

# **12. Confirmed Limitations**

## **12.1 No automatic instrumentation**

Calling `new RedisObservability()` does not cause Redis commands, pipelines, errors, reconnects, or queue changes to be recorded automatically.

An integration layer must call the metric and recording APIs.

## **12.2 No exporter server**

`formatPrometheus()` and `RedisObservability.prometheus()` return text. They do not:

* Open a port.
* Register a route.
* Perform content negotiation.
* Implement authentication.
* Apply access control.
* Push metrics to a remote system.

## **12.3 No persistence**

Metrics and flight records are lost with the process.

`FlightRecorder.clear()` removes retained records but preserves its sequence counter. `RedisMetrics.reset()` clears metric series and restarts its creation timestamp.

## **12.4 No deep immutability**

Top-level flight event wrappers and normalized label objects are frozen, but referenced nested values are not automatically cloned or deeply frozen.

`RedisContext` freezes only its merged top-level context object.

## **12.5 No automatic redaction**

Context values, labels, event payloads, endpoint details, capabilities, and health information can contain operational or sensitive data. These modules do not redact them.

## **12.6 Health is local state projection**

`RedisHealth` bases reports on fields and methods exposed by the supplied client-like object. It does not independently verify Redis availability over the network.

A client that is not marked destroyed can therefore report liveness as `up` even when it is not ready.

## **12.7 No aggregate lifecycle**

The facade has no `close()`, `destroy()`, or aggregate `reset()` method.

Callers must invoke component-specific state-management methods where applicable.

## **12.8 Package-public status is unresolved**

The observability entrypoint exports all documented symbols, but their reachability from the active package root is not proven by these modules.

> ⚠️ **Needs verification in the active RawNode Redis package entrypoint.**

# **13. Operational Summary**

RawNode Redis Observability is best understood as an in-process set of primitives:

```txt
explicit instrumentation
        │
        ▼
bounded local state
        │
        ▼
on-demand snapshots and formatting
        │
        ▼
application-owned monitoring integration
```

It provides deterministic local data structures and report builders without owning Redis transport, HTTP exposure, persistence, distributed aggregation, or external telemetry delivery.

Reply: “Begin Chapter 2” to continue.
