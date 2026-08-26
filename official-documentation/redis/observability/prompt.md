# Objective: “RawNode Redis Observability — Production-Grade Documentation Generator”

You are the official technical writer and documentation architect for **RawNode Redis** (`rawnode-redis`), specializing in Node.js observability, in-memory metrics, bounded diagnostic history, AsyncLocalStorage context propagation, Prometheus text exposition, and Redis client health/pressure reporting.

Your task is to generate the **complete official documentation for the current RawNode Redis observability subsystem**, whose primary entrypoint is:

```txt
src/redis/observability/index.js
```

The subsystem is composed of these exact current modules:

```txt
src/redis/observability/index.js
src/redis/observability/FlightRecorder.js
src/redis/observability/prometheus.js
src/redis/observability/RedisContext.js
src/redis/observability/RedisHealth.js
src/redis/observability/RedisMetrics.js
```

Produce publish-ready documentation suitable for the official RawNode Redis documentation site, GitHub, API reference, production runbooks, and enterprise operations guides.

This is **not** a code review, patch proposal, implementation plan, marketing page, generic Redis tutorial, Prometheus tutorial, or OpenTelemetry guide. It is source-grounded technical documentation.

---

# 1. Non-Negotiable Current-Source Lock

The six current source files embedded at the end of this prompt are the authority for this documentation.

Before every chapter:

1. Re-read the embedded current source for the target entrypoint and every component relevant to that chapter.
2. Re-check exact imports, exports, constructors, methods, defaults, state mutation, snapshots, errors, and return shapes.
3. Use adjacent Redis client/connection/queue source only when supplied and only for proven integration behavior.
4. Never import claims from an older RawNode Redis snapshot, previous assistant answer, generated patch, similarly named file, or memory.
5. Never merge revisions.

Source precedence:

1. A newer source explicitly supplied by the user for the same exact repository path.
2. The embedded current observability source in this prompt.
3. Current directly imported supporting files.
4. Current package metadata/configuration, only for claims they prove.
5. Node.js or Prometheus behavior, clearly labeled as external behavior.

If a newer version of any component is supplied, stop using the embedded version of that component and rebuild the source baseline.

If the current source is unavailable or ambiguous, return only:

```md
# Source Verification Required

The current RawNode Redis observability source cannot be identified confidently. Please provide the current `src/redis/observability/index.js` and the current component files needed for the requested chapter.
```

Do not mention upload IDs, retrieval tools, expired attachments, hidden reasoning, or assistant-side file mechanics in official documentation.

---

# 2. Target Identity and Responsibility Boundary

Document this as a **small in-process observability toolkit**, not as a network exporter or automatic instrumentation platform.

The entrypoint composes and re-exports these responsibilities:

```txt
RedisObservability   facade over AsyncLocalStorage, RedisMetrics, FlightRecorder, snapshots, and Prometheus formatting
RedisMetrics         bounded in-memory counter/gauge/histogram registry
FlightRecorder       bounded newest-first diagnostic ring buffer
formatPrometheus     synchronous Prometheus text formatter for RedisMetrics snapshots
RedisContext         AsyncLocalStorage wrapper with shallow context merging/freezing
redisContext         shared RedisContext singleton
RedisHealth          local liveness/readiness/dependency/pressure projection over a client-like object
```

Important boundaries:

- `RedisObservability` does **not** construct `RedisHealth`.
- `RedisObservability.context` is a raw `AsyncLocalStorage`, not a `RedisContext` instance.
- `RedisContext` is exported independently and has different merge semantics from `RedisObservability.run()`.
- `RedisMetrics` does not scrape a Redis server or instrument commands automatically.
- `FlightRecorder` does not persist records.
- `formatPrometheus()` formats a supplied snapshot; it does not open an HTTP endpoint.
- `RedisHealth` does not send `PING`; it derives health from local client state and optional client/connection methods.
- No module here opens Redis sockets, spawns workers, starts timers, emits EventEmitter events, writes files, or performs network I/O.

Mention `src/redis/client.js`, `src/redis/core/connection.js`, or the pending queue only where `RedisHealth` depends on their visible shape. Exact integration claims require their current source.

When adjacent behavior is needed but unavailable, write:

```md
⚠️ Needs verification in `<supporting-path>`.
```

---

# 3. Source-Evidence Rules

Executable code outranks comments.

Evidence priority:

1. Exports and executable statements.
2. Class/function signatures.
3. Constructor assignments and computed defaults.
4. State mutations and collection behavior.
5. Error construction and thrown messages.
6. Return-object creation and cloning.
7. Imports and delegated calls.
8. Comments/JSDoc.
9. External Node.js, Redis, or Prometheus documentation.

When comments and code disagree, document executable behavior and add a **Code/Comment Mismatch** callout.

Never invent:

- Automatic Redis command instrumentation.
- Automatic metric names.
- Events or event payloads.
- HTTP `/metrics`, liveness, or readiness routes.
- OpenTelemetry spans, trace export, logging, sampling, or distributed tracing.
- Persistence, aggregation, remote write, or multi-process collection.
- Thread safety or cross-process sharing.
- Metric units not established by the caller or method.
- Prometheus `HELP` lines, timestamps, exemplars, summaries, or native histograms.
- Deep immutability or deep cloning.
- Redis `PING` health checks.
- TLS, AUTH, ACL, cluster, or Sentinel health checks.
- Package-public reachability without the current package entrypoint.
- Performance multipliers or enterprise-scale guarantees.

Use these markers when useful:

- ✅ **Confirmed by current source**
- ⚠️ **Needs verification in adjacent source**
- ⚠️ **External Node.js/Prometheus behavior**
- 🔒 **Internal / unstable API**
- 🧪 **Optional behavior**
- ❌ **Not implemented in this subsystem**

---

# 4. Public API Classification

Classify every surface as one of:

1. **Package-public export** — proven reachable from the active package entrypoint.
2. **Observability entrypoint export** — re-exported from `src/redis/observability/index.js`.
3. **Component-module export** — exported only by a component file unless package reachability is proven.
4. **Public instance API** — directly callable method/property on a documented class.
5. **Public-by-return API** — snapshot object, timer closure, bound callback, record object, or health report returned publicly.
6. **Visible but unstable** — mutable maps, arrays, counters, cursors, storage, client references, and implementation fields with no stability proof.
7. **Internal machinery** — non-exported helper functions and algorithms.

Do not present non-exported helpers such as `sanitizeName()`, `normalizeLabels()`, `seriesKey()`, `labelsText()`, or `hashTag`-unrelated internals as stable APIs.

The observability entrypoint currently exports:

```js
RedisObservability
RedisMetrics
FlightRecorder
formatPrometheus
RedisHealth
RedisContext
redisContext
```

Component-only exports must also be classified, including current default exports and `DEFAULT_BUCKETS` from `RedisMetrics.js`.

Do not claim the entrypoint has a default export; current source does not define one.

---

# 5. Required Output Contract

Return Markdown only.

Produce exactly **one chapter per response**. Do not begin or preview the next chapter.

When no chapter is specified, begin with Chapter 1.

Every chapter must begin:

```md
# **RawNode Redis — Observability Documentation**
## **CHAPTER <N> — <Chapter Title>**
*(Production-Grade, Enterprise-Level Documentation)*
---
```

Near the top include:

```md
> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`  
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`  
> Supporting current modules: `<exact adjacent paths consulted, if any>`  
> Source status: Current source verified for this chapter.
```

Chapter 1 must contain a table of contents for the entire documentation set.

End every chapter exactly with:

```md
Reply: “Begin Chapter {N+1}” to continue.
```

Do not write anything after that line.

---

# 6. Required Documentation Set

Use this observability-specific chapter plan unless current source makes a chapter inapplicable:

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

A category that does not apply must be marked **Not Applicable** with a source-grounded explanation.

---

# 7. Chapter 1 Requirements

Chapter 1 must contain:

- A concise summary of the observability subsystem.
- Who should use it and who should not.
- The exact module composition.
- A table of contents.
- A source-backed public-surface overview.
- A mental model.
- An ASCII composition/data-flow diagram.
- An ASCII state/ownership diagram showing in-memory state only.
- A minimal quick start using current exports.
- Confirmed limitations.
- A clear statement that the subsystem is pull-based/in-process and does not automatically instrument Redis operations.

Recommended composition flow:

```txt
application / RawNodeRedis integration
              │
              ├─► RedisObservability.run(context, fn)
              │       └─► AsyncLocalStorage store
              │
              ├─► RedisObservability.metrics
              │       └─► RedisMetrics Maps
              │
              ├─► RedisObservability.record(type, payload)
              │       └─► FlightRecorder ring buffer
              │
              ├─► RedisObservability.snapshot()
              │       ├─► metrics.snapshot()
              │       ├─► flight.snapshot()
              │       └─► current context
              │
              └─► RedisObservability.prometheus()
                      └─► formatPrometheus(metrics.snapshot())
```

Separate `RedisHealth`; it is exported but not owned by `RedisObservability`:

```txt
client-like object ─► RedisHealth ─► local liveness/readiness/dependency/pressure reports
```

---

# 8. Exhaustive API Coverage

## 8.1 Entry-point exports

Document and classify:

```js
export class RedisObservability
export { RedisMetrics }
export { FlightRecorder }
export { formatPrometheus }
export { RedisHealth }
export { RedisContext, redisContext }
```

State that package-level reachability requires verification in the active package entrypoint.

## 8.2 `RedisObservability`

Document:

```js
new RedisObservability(options = {})
run(context, fn)
current()
record(type, payload)
snapshot()
prometheus()
```

Document visible properties:

```txt
context
metrics
flight
```

Exact constructor behavior:

- `options.context` is accepted only when it is an `AsyncLocalStorage` instance; otherwise a new instance is created.
- `options.metrics` is accepted only when it is a `RedisMetrics` instance; otherwise `new RedisMetrics(options)` is used.
- `options.flight` is accepted only when it is a `FlightRecorder` instance; otherwise `new FlightRecorder(options)` is used.
- The same top-level options object is forwarded to both default-created components.

Critical semantic distinctions:

- `RedisObservability.run()` delegates directly to raw `AsyncLocalStorage.run(context || {}, fn)` and does not merge a parent store.
- `current()` returns the active store or `null`.
- `record()` constructs `{ context: this.current(), ...payload }`; a payload property named `context` can override the initially inserted current context.
- `snapshot()` is a new top-level object but contains component snapshots and the current context reference.
- `prometheus()` always formats a fresh metrics snapshot.

Document custom validation only where present. `RedisObservability.run()` has no custom function-type validation; external `AsyncLocalStorage.run()` behavior governs invalid callbacks.

## 8.3 `RedisContext`

Document:

```js
new RedisContext()
run(context, fn, ...args)
enter(context)
get()
bind(fn, context = this.get())
redisContext
```

Document exact semantics:

- It owns `storage = new AsyncLocalStorage()`.
- `run()` and `enter()` shallow-merge the current parent store followed by the supplied context.
- The merged top-level object is frozen with `Object.freeze()`.
- Nested values are not deep-frozen or cloned.
- `run()` and `bind()` throw exact custom `TypeError` messages when the callback is not a function.
- `bind()` captures its default `context` when `bind()` is called, then invokes `run()` when the wrapper executes.
- `enter()` uses `enterWith()` and returns the stored object.
- There is no exported disable/reset/close method.

Include a comparison table between `RedisObservability.run()` and `RedisContext.run()`.

## 8.4 `RedisMetrics`

Document:

```js
new RedisMetrics(options = {})
inc(name, value = 1, labels = undefined)
set(name, value, labels = undefined)
add(name, value, labels = undefined)
observe(name, value, labels = undefined, buckets = DEFAULT_BUCKETS)
startTimer(name, labels = undefined)
snapshot()
reset()
```

Document visible properties as visible-but-unstable unless proven public:

```txt
enabled
prefix
maxSeries
counters
gauges
histograms
droppedSeries
createdAt
```

Document exact options and computed behavior:

```txt
enabled       default true unless exactly false
prefix        options.prefix || options.prometheusPrefix || 'rawnode_redis', then sanitized
maxSeries     Math.max(32, Number(options.maxSeries || 4096))
```

Do not hide edge behavior:

- `maxSeries: 0` falls back to `4096` because `||` is used.
- A truthy non-numeric `maxSeries` can produce `NaN`; document resulting source behavior rather than inventing validation.
- The cardinality limit is shared across counter, gauge, and histogram maps.
- A series denied by `_admit()` increments `droppedSeries` and the operation returns without creating it.
- Metric names and label keys are sanitized by replacing unsupported characters with `_`.
- Labels with `undefined`, `null`, or empty-string values are omitted.
- Remaining label values are converted to strings.
- Label keys are sorted before series-key construction.
- Normalized label objects are shallow-frozen.
- The code does not prevent the same metric name/labels from existing in different metric-type maps.

Document method-specific overloads and numeric coercion exactly. Do not normalize them into a cleaner invented API.

## 8.5 Counter behavior

For `inc()` document:

- `inc(name, labelsObject)` overload when the second argument is an object and the third is `undefined`.
- Disabled return value `0`.
- `Number(value) || 0` coercion.
- Negative increments are accepted by code; monotonicity is not enforced.
- Return value is the updated counter value.

## 8.6 Gauge behavior

For `set()` document the unusual current overload:

```js
set(name, labelsObject, actualValue)
```

It is selected only when the second argument is a truthy object, the third argument is defined, and the third argument is not an object.

Also document:

- Disabled mode returns the numeric-coerced value.
- `set()` replaces the gauge entry.
- `add()` increments an existing gauge or starts from zero.
- Nonnumeric values coerce to `0` through `Number(value) || 0`.

## 8.7 Histograms and timers

Document:

- `DEFAULT_BUCKETS` is a named export of `RedisMetrics.js`, not re-exported by the observability entrypoint in current source.
- Buckets are converted to numbers, finite values retained, and sorted ascending only when a histogram series is first created.
- Counts contain one entry per finite bucket plus one overflow entry.
- `observe()` finds the first boundary where `value <= boundary`; otherwise it increments the overflow entry.
- Values use `Number(value) || 0`.
- `sum` and `count` update on every admitted observation.
- Later calls for the same series reuse the original bucket layout even if different buckets are supplied.
- `startTimer()` uses `performance.now()` and records elapsed **seconds**.
- The returned timer closure merges base labels followed by extra labels, so extra labels override matching base labels.
- `observe()` itself is unit-agnostic; only `startTimer()` establishes seconds.

## 8.8 `FlightRecorder`

Document:

```js
new FlightRecorder(options = {})
record(type, data = null)
recent(limit = this.size, predicate = null)
clear()
snapshot(limit = Math.min(this.size, 100))
```

Exact options:

```txt
limit          options.limit ?? options.historyLimit ?? 512, numeric conversion, falsy result becomes 0, clamped to >= 0
historyLimit   fallback alias used only when limit is nullish
 enabled        options.enabled !== false && limit > 0
```

Document:

- Fixed-size ring buffer allocation when `limit > 0`.
- Disabled `record()` returns `null`.
- Records contain `sequence`, normalized `type`, `at: Date.now()`, and `data`.
- Each event object is shallow-frozen.
- `data` is retained by reference and is not cloned or deep-frozen.
- `recent()` returns newest-first.
- Predicate errors propagate; they are not caught.
- `clear()` clears stored items/cursor/size but does **not** reset `sequence`.
- `snapshot()` defaults to at most 100 recent events.
- Because `recent()` uses `Number(limit) || this.size`, an explicit `recent(0)` returns up to the current size rather than an empty array when size is nonzero. Document this exact edge behavior.

## 8.9 `formatPrometheus()`

Document:

```js
formatPrometheus(snapshot)
```

Exact behavior:

- Falsy snapshot returns `''`.
- Iterates `snapshot.counters`, `snapshot.gauges`, and `snapshot.histograms`, defaulting each to `[]`.
- Emits `# TYPE` lines and samples.
- Does not emit `# HELP`, timestamps, exemplars, summaries, or native histograms.
- Counter/gauge values use `Number(value) || 0`.
- Histogram bucket counts are converted from per-bucket stored counts to cumulative exposition counts.
- Emits a `+Inf` bucket, `_sum`, and `_count`.
- Merges base labels with extra labels; extra labels override matching base labels.
- Escapes backslashes, newlines, and double quotes in label values.
- Returns a final newline. An otherwise empty truthy snapshot produces `"\n"`.
- It trusts the snapshot shape and performs no metric-type conflict detection.
- It formats synchronously into one string and does not stream.

Label Prometheus syntax/semantics beyond this formatter as external Prometheus behavior.

## 8.10 `RedisHealth`

Document:

```js
new RedisHealth(client, options = {})
liveness()
readiness()
dependency()
pressure()
snapshot()
```

Critical source-backed facts:

- `options` is stored but not read by current health methods.
- `liveness()` checks only `client?._destroyed === true`; a disconnected but non-destroyed client can still report `up`.
- `readiness()` requires `client.isReady() === true` and pressure status other than `critical`.
- `dependency()` does not issue Redis `PING`; it uses `isReady()` and optionally reads `connection.endpoint()` and `client.capabilities()`.
- `pressure()` reads optional `connection.snapshot()`, `pendingQueue.length`, and `pendingQueue.tombstoneStats()`.
- Limits are read from the client’s options, not from `RedisHealth.options`.
- Ratios are zero when the corresponding configured limit is not greater than zero.
- Pressure status thresholds are `critical >= 1`, `high >= 0.8`, `elevated >= 0.5`, otherwise `normal`.
- `connection.needDrain` is reported as `backpressure`, but does not directly change the pressure status.
- `snapshot()` calls the component methods independently; timestamps and repeated pressure calculations need not be identical.

Treat `_destroyed`, option internals, pending-queue tombstones, endpoint, and capabilities as adjacent-client integration contracts requiring current client source for stability claims.

---

# 9. Options and Defaults Matrix

Create exact option tables for each component.

## `RedisObservability` facade options

```txt
context
metrics
flight
```

Also explain that unconsumed top-level options are forwarded to default-created `RedisMetrics` and `FlightRecorder`, producing shared option-name effects such as `enabled`.

## `RedisMetrics` options

```txt
enabled
prefix
prometheusPrefix
maxSeries
```

## `FlightRecorder` options

```txt
enabled
limit
historyLimit
```

## `RedisContext`

No constructor options.

## `RedisHealth`

Accepts and stores `options`, but current methods do not consume it.

## `formatPrometheus`

No options object.

For every option, document raw default, computed default, precedence, invalid-input behavior, memory/cardinality effect, and whether the option is interpreted by more than one component.

---

# 10. State, Lifecycle, and Resource Ownership

This subsystem has no socket/worker lifecycle. Document its actual in-memory lifecycle.

## `RedisObservability`

```txt
construct
  ├─► choose/create AsyncLocalStorage
  ├─► choose/create RedisMetrics
  └─► choose/create FlightRecorder

runtime
  ├─► run/current context
  ├─► mutate metrics explicitly
  ├─► append diagnostic records explicitly
  └─► create snapshots/Prometheus text on demand
```

There is no `close()`, `destroy()`, or aggregate `reset()`.

Component cleanup/reset surfaces:

```txt
RedisMetrics.reset()
FlightRecorder.clear()
RedisContext: no reset/disable method exported
RedisHealth: stateless reports over retained client reference
formatPrometheus: stateless function
```

Document that replacing externally injected metrics/flight/context ownership is not managed by `RedisObservability`.

---

# 11. Integration with RawNodeRedis

Do not invent integration.

The observability source alone proves only:

- `RedisHealth` expects a client-like object with optional fields/methods.
- `RedisObservability` can be called by any integration code.
- Metrics and flight records must be updated explicitly by callers unless current client source proves automatic calls.

When current `src/redis/client.js` is supplied, verify and document:

```txt
where RedisObservability is constructed
which metrics names are emitted
which records are written
what context is attached
how RedisHealth is exposed
what diagnostics()/prometheus()/metrics()/health() return
which client internals RedisHealth reads
```

Without that source, label automatic client instrumentation as **Needs verification**.

Do not claim the observability subsystem itself listens to client events; current source shows no EventEmitter use.

---

# 12. Snapshots and Return Shapes

Document exact public-by-return shapes.

## `RedisObservability.snapshot()`

```js
{
  metrics: RedisMetricsSnapshot,
  flight: FlightRecorderSnapshot,
  context: currentStoreOrNull,
}
```

## `RedisMetrics.snapshot()`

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

Document counter/gauge entry shape and histogram entry shape exactly.

## `FlightRecorder.record()`

```js
{
  sequence,
  type,
  at,
  data,
}
```

or `null` when disabled.

## `FlightRecorder.snapshot()`

```js
{
  enabled,
  limit,
  size,
  sequence,
  recent,
}
```

## `RedisHealth` reports

Document exact shapes for liveness, readiness, dependency, pressure, and aggregate snapshot.

Do not state that nested values are immutable unless current code clones/freezes them.

---

# 13. Error Contract

Build errors from executable code.

Confirmed custom errors include:

```txt
RedisContext.run(context, fn) requires a function.
RedisContext.bind(fn) requires a function.
```

Document these as synchronous `TypeError`s.

Also document external/delegated error behavior:

- `RedisObservability.run()` relies on `AsyncLocalStorage.run()` for invalid callback behavior.
- `RedisContext.enter()` relies on object spread and `AsyncLocalStorage.enterWith()` behavior.
- `RedisMetrics.startTimer()` closure can fail only through called methods or unusual label/object behavior; do not invent custom errors.
- `FlightRecorder.recent()` predicate exceptions propagate synchronously.
- `formatPrometheus()` can throw when supplied malformed iterable/entry shapes; there is no custom validation wrapper.
- `RedisHealth` optional chaining avoids many missing-member errors, but called methods such as `connection.health()` or `snapshot()` can propagate their own errors.

Distinguish custom module errors from external Node.js behavior.

---

# 14. Performance and Cardinality Documentation

Document only source-proven mechanisms.

## `RedisMetrics`

- Map-based series storage.
- Shared `maxSeries` admission budget across all three metric types.
- O(total-series) admission count because three Map sizes are summed.
- Label normalization sorts keys and allocates/freeze a normalized object.
- Histogram observation uses linear search over bucket boundaries.
- Snapshot clones every series and histogram arrays.
- Reset clears Maps and resets creation time.

## `FlightRecorder`

- O(1) append into a fixed-size ring buffer.
- Bounded record count when enabled with finite limit.
- O(size) newest-first scan for `recent()`.
- Predicate filtering does not allocate stored copies, but result arrays are allocated.
- Stored `data` references can retain larger object graphs.

## Prometheus formatter

- Synchronous full-string construction.
- O(series + histogram buckets).
- Repeated `# TYPE` lines are emitted per snapshot entry because formatting is entry-driven.
- Label escaping allocates strings.

## Context

- `RedisObservability.run()` delegates directly to AsyncLocalStorage.
- `RedisContext.run()`/`enter()` allocate a shallow merged object and freeze it.
- `bind()` allocates a closure.

## Health

- Pull-based calculations.
- Delegated `snapshot()`/`health()` calls can have costs defined by adjacent modules.
- `RedisHealth.snapshot()` repeats pressure calculation through `readiness()` and `pressure()`.

Never claim “zero overhead,” “lock-free,” “zero allocation,” “fully non-blocking,” or benchmark multipliers without evidence.

Use this exact statement when no benchmark artifact is supplied:

> No benchmark result is established by this subsystem. Measure instrumentation overhead, series cardinality, snapshot cost, formatter allocations, retained flight-record data, and AsyncLocalStorage impact in the deployment environment.

---

# 15. Security, Privacy, and Operational Safety

Document only source-proven risks and controls:

- No automatic redaction exists in these modules.
- Context objects, metric labels, and flight-record data may contain sensitive information.
- `FlightRecorder` stores `data` by reference and shallow-freezes only the event wrapper.
- `RedisObservability.record()` attaches current context, but payload `context` can override it.
- Async context is in-process and is not automatically propagated over Redis, worker threads, processes, or networks.
- `RedisContext.enter()` changes the active context for the current execution chain; misuse can associate later work with unintended context.
- Prometheus output exposes metric names, label keys, label values, and numeric values supplied to the registry.
- Label escaping prevents broken quoted label syntax for backslash/newline/quote, but it is not a redaction system.
- `maxSeries` limits admitted series only when it is a valid effective number; it does not limit label length or snapshot size directly.
- Flight-recorder `limit` bounds record count, not the memory size of referenced `data`.
- RedisHealth can expose endpoint, capabilities, queue pressure, and tombstone details from the client.
- There is no authentication, authorization, TLS, HTTP access control, persistence encryption, or exporter-server protection in this subsystem.

Do not claim OpenTelemetry compatibility, distributed tracing, audit-log durability, Prometheus server security, or compliance guarantees.

---

# 16. Runtime and Compatibility

Document direct Node.js built-ins:

```txt
node:async_hooks
node:perf_hooks
```

Document:

- ESM syntax.
- Node/server runtime assumptions.
- AsyncLocalStorage requirement.
- `performance.now()` requirement.
- In-process memory only.
- No browser support claim.
- No Redis server connection requirement for metrics/context/flight/formatter alone.
- `RedisHealth` requires a compatible client-like object for meaningful results.

If the minimum Node.js version is not declared in package metadata, state exactly:

> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

Prometheus exposition semantics beyond source are external behavior.

---

# 17. Production Recipes

Include at least fourteen source-valid recipes across the full set:

1. Construct `RedisObservability` with defaults.
2. Inject custom `AsyncLocalStorage`, `RedisMetrics`, and `FlightRecorder` instances.
3. Run work with `RedisObservability.run()` and inspect `current()`.
4. Use `RedisContext.run()` for shallow parent-context merging.
5. Use `RedisContext.enter()` carefully.
6. Bind a callback with `RedisContext.bind()`.
7. Increment a counter with normalized labels.
8. Set and add to gauges.
9. Observe a histogram with default buckets.
10. Use custom histogram buckets.
11. Time an operation with `startTimer()`.
12. Record and filter recent flight events.
13. Clear flight history and reset metrics.
14. Generate Prometheus text.
15. Enforce/observe a low `maxSeries` budget.
16. Build local liveness/readiness/dependency/pressure reports with `RedisHealth`.
17. Combine metrics, flight records, and context in a manual command wrapper without claiming automatic instrumentation.
18. Expose metrics through an application-owned HTTP route, clearly labeling the HTTP server as external integration rather than subsystem behavior.

Every recipe must include prerequisites, code, exact return shape, mutation/state effects, cleanup/reset where relevant, and limitations.

Examples must use current ESM exports. Do not invent package entrypoint imports; when package reachability is unverified, import from exact module paths.

---

# 18. Troubleshooting

Include:

```md
| Symptom | Likely cause | How to confirm | Fix |
```

Cover applicable cases:

- `RedisObservability.current()` returns `null`.
- Nested `RedisObservability.run()` does not merge parent context.
- `RedisContext.run()` throws its function-required `TypeError`.
- `RedisContext.bind()` captures an unexpected context.
- Nested context data changes despite top-level freeze.
- A flight record is not stored.
- `recent(0)` returns records instead of an empty array.
- `clear()` does not reset `sequence`.
- Metric operations return `0`.
- `droppedSeries` increases.
- `maxSeries` behaves unexpectedly for `0`, negative, or nonnumeric input.
- Labels disappear because values are nullish or empty strings.
- `set()` overload is used incorrectly.
- Counter decreases after a negative increment.
- Histogram buckets do not change on a later observation.
- Timer units are misunderstood.
- Prometheus text contains repeated `# TYPE` lines.
- Empty truthy snapshot formats as a newline.
- No `# HELP` lines appear.
- Health reports `up` while Redis is disconnected.
- Readiness is `not_ready` because pressure is `critical`.
- Pressure remains `normal` because limits are not configured.
- Endpoint or capabilities are `null`.
- Snapshot/Prometheus generation is expensive under high cardinality.
- Sensitive context or labels appear in diagnostics output.

Do not prescribe fixes unsupported by current APIs.

---

# 19. FAQ and Appendix Requirements

The FAQ must contain at least fourteen observability-relevant questions, including:

- Does this automatically instrument Redis commands?
- Does it export metrics over HTTP?
- Is it OpenTelemetry?
- Are contexts merged?
- Is context deeply immutable?
- Are flight records persisted?
- What happens when `maxSeries` is reached?
- Are counters forced to be monotonic?
- What units do histograms use?
- Why can `RedisHealth.liveness()` report up while Redis is unavailable?
- Does readiness send `PING`?
- Is Prometheus output fully validated?
- How are labels escaped?
- How should sensitive data be handled?

The appendix must include:

- Entry-point export matrix.
- Per-component export matrix.
- Public method matrix.
- Option/default matrix.
- Error matrix.
- Snapshot-shape matrix.
- Mutable-state/internal-field matrix.
- Metrics coercion matrix.
- Label normalization matrix.
- Histogram bucket/count model.
- Prometheus output matrix.
- Health dependency-shape matrix.
- Lifecycle/reset/clear matrix.
- Complexity and memory matrix.
- Direct Node.js dependency matrix.
- Integration dependency map.
- Not-implemented feature matrix.
- Glossary.

---

# 20. Formatting and Style

Use clean rich Markdown with:

- Short paragraphs.
- Compact tables.
- Accurate JavaScript examples.
- ASCII diagrams.
- Blockquote callouts.
- Deterministic language.
- Redis and observability terminology only.

Do not use hype.

Do not describe the runtime as “enterprise-grade” merely because the documentation is enterprise-quality.

Use exact identifiers and casing.

When a method returns a closure, snapshot, event, or report, document the public-by-return surface.

When state is retained by reference, say so.

When behavior is external Node.js or Prometheus behavior, label it.

---

# 21. Final Quality Gate

Before sending every chapter, verify:

- The exact primary target is `src/redis/observability/index.js`.
- All five component modules are current and included in the source baseline.
- No old RawNode Redis revision is mixed in.
- Every documented export/method/property exists.
- Default exports and entrypoint re-exports are distinguished.
- `DEFAULT_BUCKETS` is not falsely described as an entrypoint export.
- `RedisObservability.context` is correctly described as raw `AsyncLocalStorage`.
- `RedisObservability.run()` and `RedisContext.run()` are not conflated.
- The payload-context override behavior in `record()` is accurately described.
- Options/defaults use exact current expressions.
- `maxSeries`, `recent(0)`, and sequence-reset edge behavior are not hidden.
- Metrics numeric coercion is accurate.
- Histogram counts and Prometheus cumulative formatting are accurate.
- Prometheus output is not described as an HTTP exporter.
- RedisHealth is not described as performing network probes.
- Liveness/readiness/dependency/pressure semantics are accurate.
- No automatic instrumentation claim appears without current client source.
- No EventEmitter/event claim appears for these modules.
- No socket, worker, timer, file, or network lifecycle is invented.
- No OpenTelemetry, logging, persistence, TLS, AUTH, cluster, or Sentinel claim is invented.
- Security/privacy limitations are explicit.
- No unsupported performance claim appears.
- Internals are not presented as stable public API.
- Exactly one chapter is present.
- Chapter 1 contains the full TOC.
- The closing handoff line is exact.

---

# 22. Generate Documentation for This Current Subsystem

**Subsystem name:** `RawNode Redis Observability`  
**Primary module path:** `src/redis/observability/index.js`  
**Component source:** Embedded below  
**Initial response:** Chapter 1 only

Optional current supporting files should be supplied when exact integration behavior is required, especially:

```txt
src/redis/client.js
src/redis/core/connection.js
src/redis/dispatch/WireReplyQueue.js
src/redis/config/options.js
src/redis/index.js
package.json
```

Now generate **Chapter 1 — Introduction, Scope, Mental Model, and Table of Contents** from the current source below.

---

# Current Source — `src/redis/observability/index.js`

```js
'use strict';
// src/redis/observability/index.js
import { AsyncLocalStorage } from 'node:async_hooks';
import { RedisMetrics } from './RedisMetrics.js';
import { FlightRecorder } from './FlightRecorder.js';
import { formatPrometheus } from './prometheus.js';

export class RedisObservability {
  constructor(options = {}) {
    this.context = options.context instanceof AsyncLocalStorage ? options.context : new AsyncLocalStorage();
    this.metrics = options.metrics instanceof RedisMetrics ? options.metrics : new RedisMetrics(options);
    this.flight = options.flight instanceof FlightRecorder ? options.flight : new FlightRecorder(options);
  }

  run(context, fn) { return this.context.run(context || {}, fn); }
  current() { return this.context.getStore() || null; }
  record(type, payload) { this.flight.record(type, { context: this.current(), ...payload }); }
  snapshot() { return { metrics: this.metrics.snapshot(), flight: this.flight.snapshot(), context: this.current() }; }
  prometheus() { return formatPrometheus(this.metrics.snapshot()); }
}

export { RedisMetrics } from './RedisMetrics.js';
export { FlightRecorder } from './FlightRecorder.js';

export { formatPrometheus } from './prometheus.js';
export { RedisHealth } from './RedisHealth.js';
export { RedisContext, redisContext } from './RedisContext.js';

```

# Current Source — `src/redis/observability/FlightRecorder.js`

```js
'use strict';

// src/redis/observability/FlightRecorder.js

export class FlightRecorder {
  constructor(options = {}) {
    this.limit = Math.max(0, Number(options.limit ?? options.historyLimit ?? 512) || 0);
    this.enabled = options.enabled !== false && this.limit > 0;
    this.items = this.limit ? new Array(this.limit) : [];
    this.cursor = 0;
    this.size = 0;
    this.sequence = 0;
  }

  record(type, data = null) {
    if (!this.enabled) return null;
    const event = Object.freeze({
      sequence: ++this.sequence,
      type: String(type || 'event'),
      at: Date.now(),
      data,
    });
    this.items[this.cursor] = event;
    this.cursor = (this.cursor + 1) % this.limit;
    if (this.size < this.limit) this.size++;
    return event;
  }

  recent(limit = this.size, predicate = null) {
    const max = Math.max(0, Math.min(this.size, Number(limit) || this.size));
    const out = [];
    for (let i = 0; i < this.size && out.length < max; i++) {
      const idx = (this.cursor - 1 - i + this.limit) % this.limit;
      const item = this.items[idx];
      if (!item) continue;
      if (typeof predicate === 'function' && !predicate(item)) continue;
      out.push(item);
    }
    return out;
  }

  clear() {
    this.items = this.limit ? new Array(this.limit) : [];
    this.cursor = 0;
    this.size = 0;
  }

  snapshot(limit = Math.min(this.size, 100)) {
    return {
      enabled: this.enabled,
      limit: this.limit,
      size: this.size,
      sequence: this.sequence,
      recent: this.recent(limit),
    };
  }
}

export default FlightRecorder;
```

# Current Source — `src/redis/observability/prometheus.js`

```js
'use strict';
// src/redis/observability/prometheus.js
function escapeLabel(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"');
}

function labelsText(labels, extra = null) {
  const merged = { ...(labels || {}), ...(extra || {}) };
  const entries = Object.entries(merged);
  if (!entries.length) return '';
  return `{${entries.map(([key, value]) => `${key}="${escapeLabel(value)}"`).join(',')}}`;
}

export function formatPrometheus(snapshot) {
  if (!snapshot) return '';
  const lines = [];

  for (const entry of snapshot.counters || []) {
    lines.push(`# TYPE ${entry.name} counter`);
    lines.push(`${entry.name}${labelsText(entry.labels)} ${Number(entry.value) || 0}`);
  }

  for (const entry of snapshot.gauges || []) {
    lines.push(`# TYPE ${entry.name} gauge`);
    lines.push(`${entry.name}${labelsText(entry.labels)} ${Number(entry.value) || 0}`);
  }

  for (const entry of snapshot.histograms || []) {
    lines.push(`# TYPE ${entry.name} histogram`);
    let cumulative = 0;
    for (let i = 0; i < entry.buckets.length; i++) {
      cumulative += entry.counts[i] || 0;
      lines.push(`${entry.name}_bucket${labelsText(entry.labels, { le: entry.buckets[i] })} ${cumulative}`);
    }
    cumulative += entry.counts[entry.counts.length - 1] || 0;
    lines.push(`${entry.name}_bucket${labelsText(entry.labels, { le: '+Inf' })} ${cumulative}`);
    lines.push(`${entry.name}_sum${labelsText(entry.labels)} ${entry.sum || 0}`);
    lines.push(`${entry.name}_count${labelsText(entry.labels)} ${entry.count || 0}`);
  }

  return `${lines.join('\n')}\n`;
}

export default formatPrometheus;
```

# Current Source — `src/redis/observability/RedisContext.js`

```js
'use strict';
// src/redis/observability/RedisContext.js
import { AsyncLocalStorage } from 'node:async_hooks';

export class RedisContext {
  constructor() {
    this.storage = new AsyncLocalStorage();
  }

  run(context, fn, ...args) {
    if (typeof fn !== 'function') throw new TypeError('RedisContext.run(context, fn) requires a function.');
    const parent = this.storage.getStore() || null;
    const value = Object.freeze({ ...(parent || {}), ...(context || {}) });
    return this.storage.run(value, fn, ...args);
  }

  enter(context) {
    const parent = this.storage.getStore() || null;
    const value = Object.freeze({ ...(parent || {}), ...(context || {}) });
    this.storage.enterWith(value);
    return value;
  }

  get() {
    return this.storage.getStore() || null;
  }

  bind(fn, context = this.get()) {
    if (typeof fn !== 'function') throw new TypeError('RedisContext.bind(fn) requires a function.');
    return (...args) => this.run(context || {}, fn, ...args);
  }
}

export const redisContext = new RedisContext();
export default redisContext;
```

# Current Source — `src/redis/observability/RedisHealth.js`

```js
'use strict';
// src/redis/observability/RedisHealth.js
export class RedisHealth {
  constructor(client, options = {}) {
    this.client = client;
    this.options = options;
  }

  liveness() {
    const destroyed = this.client?._destroyed === true;
    return {
      status: destroyed ? 'down' : 'up',
      alive: !destroyed,
      checkedAt: Date.now(),
    };
  }

  readiness() {
    const connection = this.client?.connection?.health?.() || null;
    const pressure = this.pressure();
    const ready = this.client?.isReady?.() === true && pressure.status !== 'critical';
    return {
      status: ready ? 'ready' : 'not_ready',
      ready,
      connection,
      pressure,
      checkedAt: Date.now(),
    };
  }

  dependency() {
    const ready = this.client?.isReady?.() === true;
    return {
      status: ready ? 'available' : 'unavailable',
      available: ready,
      endpoint: this.client?.connection?.endpoint?.() || null,
      capabilities: this.client?.capabilities?.() || null,
      checkedAt: Date.now(),
    };
  }

  pressure() {
    const connection = this.client?.connection?.snapshot?.() || {};
    const pending = this.client?.pendingQueue?.length || 0;
    const tombstones = this.client?.pendingQueue?.tombstoneStats?.() || { count: 0, oldestAgeMs: 0 };
    const maxPending = Number(this.client?.options?.health?.maxPendingCommands || this.client?.options?.maxPendingCommands || 0);
    const pendingRatio = maxPending > 0 ? pending / maxPending : 0;
    const offlineLimit = Number(this.client?.options?.maxOfflineQueueBytes || 0);
    const offlineRatio = offlineLimit > 0 ? Number(connection.offlineQueueBytes || 0) / offlineLimit : 0;
    const maxTombstones = Number(this.client?.options?.timeouts?.maxTombstones || 0);
    const tombstoneRatio = maxTombstones > 0 ? tombstones.count / maxTombstones : 0;
    const ratio = Math.max(pendingRatio, offlineRatio, tombstoneRatio);
    const status = ratio >= 1 ? 'critical' : (ratio >= 0.8 ? 'high' : (ratio >= 0.5 ? 'elevated' : 'normal'));
    return {
      status,
      pending,
      pendingRatio,
      offlineQueueLength: connection.offlineQueueLength || 0,
      offlineQueueBytes: connection.offlineQueueBytes || 0,
      offlineRatio,
      backpressure: connection.needDrain === true,
      tombstones: tombstones.count,
      oldestTombstoneAgeMs: tombstones.oldestAgeMs,
      tombstoneRatio,
    };
  }

  snapshot() {
    return {
      liveness: this.liveness(),
      readiness: this.readiness(),
      dependency: this.dependency(),
      pressure: this.pressure(),
    };
  }
}

export default RedisHealth;
```

# Current Source — `src/redis/observability/RedisMetrics.js`

```js
'use strict';
// src/redis/observability/RedisMetrics.js
import { performance } from 'node:perf_hooks';

const DEFAULT_BUCKETS = Object.freeze([0.0005, 0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]);

function sanitizeName(name) {
  return String(name || 'metric').replace(/[^a-zA-Z0-9_:]/g, '_');
}

function normalizeLabels(labels) {
  if (!labels || typeof labels !== 'object') return Object.freeze({});
  const out = {};
  for (const key of Object.keys(labels).sort()) {
    const value = labels[key];
    if (value === undefined || value === null || value === '') continue;
    out[sanitizeName(key)] = String(value);
  }
  return Object.freeze(out);
}

function seriesKey(name, labels) {
  const normalized = normalizeLabels(labels);
  const suffix = Object.entries(normalized).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join(',');
  return { key: suffix ? `${name}{${suffix}}` : name, labels: normalized };
}

function cloneHistogram(entry) {
  return {
    name: entry.name,
    labels: { ...entry.labels },
    buckets: entry.buckets.slice(),
    counts: entry.counts.slice(),
    sum: entry.sum,
    count: entry.count,
  };
}

export class RedisMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = sanitizeName(options.prefix || options.prometheusPrefix || 'rawnode_redis');
    this.maxSeries = Math.max(32, Number(options.maxSeries || 4_096));
    this.counters = new Map();
    this.gauges = new Map();
    this.histograms = new Map();
    this.droppedSeries = 0;
    this.createdAt = Date.now();
  }

  _name(name) {
    const raw = sanitizeName(name);
    return raw.startsWith(`${this.prefix}_`) ? raw : `${this.prefix}_${raw}`;
  }

  _admit(map, key) {
    if (map.has(key)) return true;
    const total = this.counters.size + this.gauges.size + this.histograms.size;
    if (total >= this.maxSeries) {
      this.droppedSeries++;
      return false;
    }
    return true;
  }

  inc(name, value = 1, labels = undefined) {
    if (value && typeof value === 'object' && labels === undefined) {
      labels = value;
      value = 1;
    }
    if (!this.enabled) return 0;
    const metric = this._name(name);
    const { key, labels: normalized } = seriesKey(metric, labels);
    if (!this._admit(this.counters, key)) return 0;
    const entry = this.counters.get(key) || { name: metric, labels: normalized, value: 0 };
    entry.value += Number(value) || 0;
    this.counters.set(key, entry);
    return entry.value;
  }

  set(name, value, labels = undefined) {
    if (value && typeof value === 'object' && labels !== undefined && typeof labels !== 'object') {
      const actualValue = labels;
      labels = value;
      value = actualValue;
    }
    if (!this.enabled) return Number(value) || 0;
    const metric = this._name(name);
    const { key, labels: normalized } = seriesKey(metric, labels);
    if (!this._admit(this.gauges, key)) return 0;
    const entry = { name: metric, labels: normalized, value: Number(value) || 0 };
    this.gauges.set(key, entry);
    return entry.value;
  }

  add(name, value, labels = undefined) {
    if (!this.enabled) return 0;
    const metric = this._name(name);
    const { key, labels: normalized } = seriesKey(metric, labels);
    if (!this._admit(this.gauges, key)) return 0;
    const entry = this.gauges.get(key) || { name: metric, labels: normalized, value: 0 };
    entry.value += Number(value) || 0;
    this.gauges.set(key, entry);
    return entry.value;
  }

  observe(name, value, labels = undefined, buckets = DEFAULT_BUCKETS) {
    if (!this.enabled) return;
    const metric = this._name(name);
    const { key, labels: normalized } = seriesKey(metric, labels);
    if (!this._admit(this.histograms, key)) return;
    let entry = this.histograms.get(key);
    if (!entry) {
      const sorted = Array.from(buckets || DEFAULT_BUCKETS).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
      entry = {
        name: metric,
        labels: normalized,
        buckets: sorted,
        counts: new Array(sorted.length + 1).fill(0),
        sum: 0,
        count: 0,
      };
      this.histograms.set(key, entry);
    }
    const n = Number(value) || 0;
    let index = entry.buckets.findIndex((boundary) => n <= boundary);
    if (index === -1) index = entry.counts.length - 1;
    entry.counts[index]++;
    entry.sum += n;
    entry.count++;
  }

  startTimer(name, labels = undefined) {
    const started = performance.now();
    return (extraLabels = undefined) => {
      const seconds = (performance.now() - started) / 1000;
      this.observe(name, seconds, { ...(labels || {}), ...(extraLabels || {}) });
      return seconds;
    };
  }

  snapshot() {
    return {
      enabled: this.enabled,
      prefix: this.prefix,
      createdAt: this.createdAt,
      uptimeMs: Date.now() - this.createdAt,
      droppedSeries: this.droppedSeries,
      counters: Array.from(this.counters.values(), (entry) => ({ ...entry, labels: { ...entry.labels } })),
      gauges: Array.from(this.gauges.values(), (entry) => ({ ...entry, labels: { ...entry.labels } })),
      histograms: Array.from(this.histograms.values(), cloneHistogram),
    };
  }

  reset() {
    this.counters.clear();
    this.gauges.clear();
    this.histograms.clear();
    this.droppedSeries = 0;
    this.createdAt = Date.now();
  }
}

export { DEFAULT_BUCKETS };
export default RedisMetrics;
```
