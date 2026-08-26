# **RawNode Redis — Observability Documentation**

## **CHAPTER 3 — `RedisObservability`: Context, Recording, Snapshots, and Prometheus Facade**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Introduction**

`RedisObservability` is the primary composition facade for RawNode Redis’s in-process observability primitives.

A single instance coordinates:

```txt
raw AsyncLocalStorage context
RedisMetrics registry
FlightRecorder diagnostic history
combined snapshots
Prometheus text formatting
```

Its public surface is intentionally small:

```js
new RedisObservability(options = {})
run(context, fn)
current()
record(type, payload)
snapshot()
prometheus()
```

The facade also exposes its three composed objects directly:

```txt
context
metrics
flight
```

`RedisObservability` does not open a Redis connection, listen for Redis commands, create a health reporter, expose an HTTP route, start a polling loop, or automatically populate metrics.

Callers—or the current `RawNodeRedis` integration—must explicitly call its methods and component APIs.

> **Core operating model**
>
> `RedisObservability` coordinates observability state. It does not discover activity on its own.

---

# **2. What Problem Does `RedisObservability` Solve?**

A Redis integration may need several related but distinct observability capabilities:

* Async request or operation context.
* Counters, gauges, and histograms.
* Recent diagnostic events.
* Combined diagnostic snapshots.
* Prometheus-formatted metric text.

Constructing and coordinating those capabilities separately can produce inconsistent ownership and reporting paths.

## **2.1 Challenge 1 — Context, metrics, and diagnostics are separate concerns**

Async context belongs to an execution path.

Metrics belong to a shared registry.

Flight records belong to a bounded diagnostic history.

These three kinds of state have different retention and access behavior.

## **2.2 Challenge 2 — Callers need one inspection point**

Without a facade, an operations endpoint may need to separately query:

```txt
context storage
metric registry
flight recorder
formatter
```

`RedisObservability.snapshot()` provides one top-level object containing the first three reportable values.

## **2.3 Challenge 3 — Prometheus formatting should use current metric state**

A caller could manually obtain a metric snapshot and pass it to `formatPrometheus()`.

The facade provides a direct method that always formats a newly created metric snapshot:

```js
observability.prometheus();
```

## **2.4 Challenge 4 — Tests and integrations may need controlled component ownership**

A caller may already own:

* An `AsyncLocalStorage`.
* A configured `RedisMetrics`.
* A configured `FlightRecorder`.

The constructor accepts actual instances of those types, allowing the caller to define their configuration and ownership before constructing the facade.

---

# **`RedisObservability` solves these coordination problems through one small facade.**

## **✓ One composition root**

The constructor selects or creates the context, metrics, and flight-recorder components.

## **✓ One context execution method**

`run()` establishes a raw `AsyncLocalStorage` store while a callback executes.

## **✓ One context lookup method**

`current()` returns the active store or `null`.

## **✓ One diagnostic recording method**

`record()` attaches the active context to a payload and delegates storage to `FlightRecorder`.

## **✓ One combined snapshot method**

`snapshot()` returns metrics, flight history, and active context together.

## **✓ One Prometheus formatting method**

`prometheus()` snapshots the metric registry and synchronously returns formatted text.

---

# **3. What the Facade Does Not Solve**

The facade’s small API boundary is as important as the behavior it provides.

| Capability                           | Status                              |
| ------------------------------------ | ----------------------------------- |
| Automatic Redis command interception | ❌ **Not implemented by the facade** |
| Automatic metric naming              | ❌ **Not implemented by the facade** |
| Automatic event discovery            | ❌ **Not implemented by the facade** |
| `RedisHealth` construction           | ❌ **Not implemented**               |
| HTTP `/metrics` route                | ❌ **Not implemented**               |
| Health endpoint                      | ❌ **Not implemented**               |
| OpenTelemetry spans                  | ❌ **Not implemented**               |
| Distributed context propagation      | ❌ **Not implemented**               |
| Durable diagnostic storage           | ❌ **Not implemented**               |
| Cross-process aggregation            | ❌ **Not implemented**               |
| Sensitive-data redaction             | ❌ **Not implemented**               |
| Aggregate `reset()`                  | ❌ **Not implemented**               |
| `close()` or `destroy()` lifecycle   | ❌ **Not implemented**               |
| EventEmitter events                  | ❌ **Not implemented**               |

The current `RawNodeRedis` client explicitly calls observability methods from selected client paths. That integration does not make the facade itself an automatic instrumentation engine.

---

# **4. Core Mental Model**

A `RedisObservability` instance contains two kinds of state.

## **4.1 Execution-local state**

The raw `AsyncLocalStorage` stores a value associated with the current asynchronous execution path.

```txt
request A async path ──► context A
request B async path ──► context B
```

## **4.2 Instance-shared state**

The metrics and flight-recorder components belong to the facade instance and are shared by every execution path that uses it.

```txt
request A ─┐
request B ─┼─► one RedisMetrics registry
request C ─┘

request A ─┐
request B ─┼─► one FlightRecorder history
request C ─┘
```

This means contexts can differ across concurrent async operations while metrics and records accumulate into the same component instances.

## **4.3 Complete facade model**

```txt
RedisObservability instance
│
├─ context: AsyncLocalStorage
│  ├─ execution path A ─► store A
│  ├─ execution path B ─► store B
│  └─ no active store  ─► current() returns null
│
├─ metrics: RedisMetrics
│  ├─ counters
│  ├─ gauges
│  └─ histograms
│
└─ flight: FlightRecorder
   └─ bounded newest-first event history
```

The context is execution-local.

The metric registry and flight history are instance-shared.

---

# **5. Public API Overview**

## **5.1 Export classification**

| Surface              | Kind                 | Purpose                                                       | Stability                 |
| -------------------- | -------------------- | ------------------------------------------------------------- | ------------------------- |
| `RedisObservability` | Package-public class | Composes context, metrics, records, snapshots, and formatting | Package-public            |
| `context`            | Instance property    | Raw `AsyncLocalStorage` used by the facade                    | Public composition handle |
| `metrics`            | Instance property    | Composed `RedisMetrics` instance                              | Public composition handle |
| `flight`             | Instance property    | Composed `FlightRecorder` instance                            | Public composition handle |
| `run()`              | Instance method      | Runs a callback inside a context store                        | Public instance API       |
| `current()`          | Instance method      | Returns the current context store or `null`                   | Public instance API       |
| `record()`           | Instance method      | Records context-enriched diagnostic data                      | Public instance API       |
| `snapshot()`         | Instance method      | Returns a combined report                                     | Public instance API       |
| `prometheus()`       | Instance method      | Formats a fresh metric snapshot                               | Public instance API       |

The observability entrypoint has no default export.

Use a named import:

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';
```

## **5.2 Return and side-effect summary**

| API                        | Returns                       | Primary side effect                             |
| -------------------------- | ----------------------------- | ----------------------------------------------- |
| `new RedisObservability()` | New facade instance           | Allocates or retains three component references |
| `run(context, fn)`         | Callback result               | Establishes a temporary async context store     |
| `current()`                | Active store or `null`        | None                                            |
| `record(type, payload)`    | `undefined`                   | May append one flight record                    |
| `snapshot()`               | New top-level snapshot object | Allocates report objects and arrays             |
| `prometheus()`             | String                        | Allocates a metric snapshot and formatted text  |

---

# **6. Construction**

## **6.1 Signature**

```js
new RedisObservability(options = {})
```

## **6.2 Exact constructor behavior**

The constructor selects each component independently:

```txt
options.context instanceof AsyncLocalStorage
  ├─ true  ─► retain options.context
  └─ false ─► create new AsyncLocalStorage

options.metrics instanceof RedisMetrics
  ├─ true  ─► retain options.metrics
  └─ false ─► create new RedisMetrics(options)

options.flight instanceof FlightRecorder
  ├─ true  ─► retain options.flight
  └─ false ─► create new FlightRecorder(options)
```

## **6.3 Facade options**

| Option    | Accepted value                      | Default behavior                      | Notes                                                     |
| --------- | ----------------------------------- | ------------------------------------- | --------------------------------------------------------- |
| `context` | Actual `AsyncLocalStorage` instance | Creates a new `AsyncLocalStorage`     | A `RedisContext` instance is not accepted                 |
| `metrics` | Actual `RedisMetrics` instance      | Creates `new RedisMetrics(options)`   | A plain metrics configuration object is not accepted here |
| `flight`  | Actual `FlightRecorder` instance    | Creates `new FlightRecorder(options)` | A plain flight configuration object is not accepted here  |

Additional top-level values are forwarded to default-created `RedisMetrics` and `FlightRecorder`.

Examples include:

```txt
enabled
prefix
prometheusPrefix
maxSeries
limit
historyLimit
```

The facade itself does not retain those additional option values.

## **6.4 Default construction**

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability = new RedisObservability();
```

This creates:

```txt
one AsyncLocalStorage
one RedisMetrics
one FlightRecorder
```

It creates no Redis client or network resource.

## **6.5 Configured default components**

```js
const observability = new RedisObservability({
  prefix: 'billing_redis',
  maxSeries: 512,
  limit: 200,
});
```

The top-level values are interpreted by the components:

```txt
RedisMetrics
  prefix: billing_redis
  maxSeries: 512

FlightRecorder
  limit: 200
```

## **6.6 Explicit component injection**

```js
import { AsyncLocalStorage } from 'node:async_hooks';

import {
  FlightRecorder,
  RedisMetrics,
  RedisObservability,
} from 'rawnode-redis/observability';

const context = new AsyncLocalStorage();

const metrics = new RedisMetrics({
  prefix: 'billing_redis',
  maxSeries: 512,
});

const flight = new FlightRecorder({
  limit: 200,
});

const observability = new RedisObservability({
  context,
  metrics,
  flight,
});

console.log(observability.context === context); // true
console.log(observability.metrics === metrics); // true
console.log(observability.flight === flight);   // true
```

Injected instances are retained as-is.

The facade does not clone, reset, clear, or reconfigure them.

---

# **7. `run(context, fn)`**

## **7.1 Signature**

```js
run(context, fn)
```

## **7.2 Purpose**

Runs `fn` using the facade’s raw `AsyncLocalStorage` instance.

The implementation delegates directly to:

```js
this.context.run(context || {}, fn);
```

## **7.3 Parameters**

| Parameter |              Required | Behavior                                                                                 |
| --------- | --------------------: | ---------------------------------------------------------------------------------------- |
| `context` | No runtime validation | A truthy value is passed directly as the store; a falsy value becomes a new empty object |
| `fn`      |  Required in practice | Passed directly to `AsyncLocalStorage.run()`                                             |

For predictable observability data, use a plain object as `context`.

```js
{
  requestId: 'req-42',
  operation: 'cache-read',
}
```

## **7.4 Return behavior**

`run()` is not declared `async`.

It returns whatever the callback returns.

| Callback result       | `run()` result           |
| --------------------- | ------------------------ |
| Plain value           | Same value               |
| `undefined`           | `undefined`              |
| Promise               | Same Promise             |
| Thenable              | Same thenable            |
| Synchronous exception | Exception propagates     |
| Rejected Promise      | Returned Promise rejects |

### Synchronous callback

```js
const observability = new RedisObservability();

const result = observability.run(
  { operation: 'read' },
  () => 'complete',
);

console.log(result); // 'complete'
```

### Async callback

```js
const result = await observability.run(
  { operation: 'read' },
  async () => {
    await Promise.resolve();
    return { ok: true };
  },
);

console.log(result);
// { ok: true }
```

## **7.5 Context visibility**

Inside the callback, `current()` reads the active store:

```js
await observability.run(
  {
    requestId: 'req-42',
    operation: 'GET',
  },
  async () => {
    console.log(observability.current());
    // {
    //   requestId: 'req-42',
    //   operation: 'GET'
    // }
  },
);
```

Outside the active execution path:

```js
console.log(observability.current()); // null
```

## **7.6 No parent-context merge**

Nested `run()` calls replace the current store while the nested callback executes.

They do not merge parent properties.

```js
await observability.run(
  {
    requestId: 'req-outer',
    tenant: 'example',
  },
  async () => {
    console.log(observability.current());
    // { requestId: 'req-outer', tenant: 'example' }

    await observability.run(
      {
        span: 'inner',
      },
      async () => {
        console.log(observability.current());
        // { span: 'inner' }
        //
        // requestId and tenant were not merged.
      },
    );

    console.log(observability.current());
    // { requestId: 'req-outer', tenant: 'example' }
  },
);
```

The restoration of the outer store after the nested callback is governed by `AsyncLocalStorage`.

> ⚠️ **External Node.js behavior**
>
> Propagation and restoration across asynchronous boundaries are provided by Node.js `AsyncLocalStorage`, not reimplemented by RawNode Redis.

## **7.7 No cloning or freezing**

The supplied truthy context value is passed to `AsyncLocalStorage` directly.

For an object, the same reference is returned by `current()`.

```js
const context = {
  requestId: 'req-42',
  stage: 'start',
};

await observability.run(context, async () => {
  console.log(observability.current() === context); // true

  observability.current().stage = 'complete';
});

console.log(context.stage); // 'complete'
```

The facade does not:

* Clone the object.
* Freeze the object.
* Deep-freeze nested values.
* Prevent mutation.
* Redact properties.

## **7.8 No callback argument forwarding**

The facade calls `AsyncLocalStorage.run()` with the store and callback only.

It does not expose a `...args` parameter.

Use closure variables:

```js
const command = 'GET';

await observability.run(
  { requestId: 'req-42' },
  async () => {
    console.log(command);
  },
);
```

This differs from `RedisContext.run()`, which accepts and forwards additional callback arguments.

## **7.9 Error behavior**

`RedisObservability.run()` defines no custom validation or custom error.

| Failure                         | Behavior                                                   |
| ------------------------------- | ---------------------------------------------------------- |
| `fn` is not callable            | Synchronous error delegated from `AsyncLocalStorage.run()` |
| Callback throws                 | Same error propagates synchronously                        |
| Async callback rejects          | Returned Promise rejects                                   |
| Context object is later mutated | Mutation is visible because the reference is shared        |

The exact invalid-callback error wording belongs to external Node.js behavior.

---

# **8. `current()`**

## **8.1 Signature**

```js
current()
```

## **8.2 Return value**

Returns:

```txt
active AsyncLocalStorage store
```

or:

```js
null
```

when no truthy store is active.

The implementation is:

```js
this.context.getStore() || null;
```

## **8.3 No active context**

```js
const observability = new RedisObservability();

console.log(observability.current()); // null
```

## **8.4 Active context**

```js
observability.run(
  {
    requestId: 'req-42',
  },
  () => {
    const current = observability.current();

    console.log(current.requestId); // 'req-42'
  },
);
```

## **8.5 Reference semantics**

`current()` does not return a snapshot.

It returns the store value held by the underlying `AsyncLocalStorage`.

For object stores:

```js
const source = {
  requestId: 'req-42',
};

observability.run(source, () => {
  const current = observability.current();

  console.log(current === source); // true
});
```

Mutating the returned object mutates the original store object.

## **8.6 Context is not globally active**

The active store is associated with an execution path rather than permanently assigned to the facade.

```txt
outside run()                current() ─► null

inside run(contextA, fn)     current() ─► contextA

inside nested run(contextB)  current() ─► contextB

after nested callback        current() ─► contextA

after outer callback         current() ─► null
```

The exact asynchronous propagation behavior is controlled by Node.js.

---

# **9. `run()` Compared with `RedisContext.run()`**

`RedisObservability` uses a raw `AsyncLocalStorage`.

`RedisContext` is a separate package-public wrapper with additional semantics.

| Behavior                       | `RedisObservability.run()` | `RedisContext.run()`              |
| ------------------------------ | -------------------------- | --------------------------------- |
| Storage property               | Raw `AsyncLocalStorage`    | Wrapper-owned `AsyncLocalStorage` |
| Parent-store merge             | No                         | Yes, shallow merge                |
| Top-level freeze               | No                         | Yes                               |
| Nested-value cloning           | No                         | No                                |
| Nested-value freezing          | No                         | No                                |
| Additional callback arguments  | No facade parameter        | Supported through `...args`       |
| Custom callback validation     | No                         | Yes                               |
| Current-store accessor         | `current()`                | `get()`                           |
| Shared singleton               | None                       | `redisContext`                    |
| Default falsy context behavior | Replaced with `{}`         | Merged as an empty object         |

Use `RedisObservability.run()` when working with the facade’s raw context.

Use `RedisContext.run()` when shallow parent merging and top-level freezing are specifically required.

The two storage instances are independent unless application code deliberately coordinates them.

---

# **10. `record(type, payload)`**

## **10.1 Signature**

```js
record(type, payload)
```

## **10.2 Purpose**

Creates a new data wrapper containing the current context and supplied payload properties, then delegates it to the composed `FlightRecorder`.

The exact construction is:

```js
{
  context: this.current(),
  ...payload,
}
```

That object is passed to:

```js
this.flight.record(type, data);
```

## **10.3 Return value**

`record()` returns:

```js
undefined
```

The underlying `FlightRecorder.record()` returns an event object or `null`, but the facade does not return that value.

```js
const result = observability.record('operation:start', {
  operation: 'GET',
});

console.log(result); // undefined
```

Inspect the flight recorder to retrieve stored events:

```js
const [latest] = observability.flight.recent(1);
```

## **10.4 Recording inside an active context**

```js
await observability.run(
  {
    requestId: 'req-42',
    operation: 'GET',
  },
  async () => {
    observability.record('command:start', {
      command: 'GET',
      keyCategory: 'session',
    });
  },
);

const [event] = observability.flight.recent(1);

console.log(event.type); // 'command:start'
console.log(event.data);
// {
//   context: {
//     requestId: 'req-42',
//     operation: 'GET'
//   },
//   command: 'GET',
//   keyCategory: 'session'
// }
```

The complete stored event also contains the sequence and timestamp created by `FlightRecorder`:

```js
{
  sequence,
  type,
  at,
  data,
}
```

## **10.5 Recording without an active context**

```js
observability.record('maintenance:start', {
  task: 'cache-refresh',
});

const [event] = observability.flight.recent(1);

console.log(event.data.context); // null
```

## **10.6 Payload properties are shallow-copied**

The payload object itself is not stored as the `data` object.

Its enumerable properties are copied into a new wrapper.

```js
const payload = {
  command: 'GET',
};

observability.record('command:start', payload);

const [event] = observability.flight.recent(1);

console.log(event.data === payload); // false
console.log(event.data.command);     // 'GET'
```

Nested values are retained by reference:

```js
const detail = {
  keyCategory: 'session',
};

observability.record('command:start', {
  detail,
});

const [event] = observability.flight.recent(1);

console.log(event.data.detail === detail); // true
```

## **10.7 Context is retained by reference**

The current context is inserted without cloning.

```js
const context = {
  requestId: 'req-42',
  stage: 'start',
};

observability.run(context, () => {
  observability.record('operation', {
    result: 'accepted',
  });
});

const [event] = observability.flight.recent(1);

context.stage = 'complete';

console.log(event.data.context.stage); // 'complete'
```

The event wrapper is shallow-frozen by `FlightRecorder`, but its `data` object and nested context reference are not deeply frozen.

## **10.8 Payload `context` overrides the active context**

Because payload properties are spread after the initial `context` property, a payload property named `context` replaces the active store in the stored data.

```js
observability.run(
  {
    requestId: 'req-active',
  },
  () => {
    observability.record('operation', {
      context: {
        source: 'payload-override',
      },
    });
  },
);

const [event] = observability.flight.recent(1);

console.log(event.data.context);
// { source: 'payload-override' }
```

> **Context override warning**
>
> `record()` does not reserve or protect the `context` field. Avoid including a payload property named `context` unless replacing the active context is deliberate.

## **10.9 Disabled flight recording**

When the composed `FlightRecorder` is disabled, its `record()` method returns `null` and retains no event.

The facade still returns `undefined`.

```js
const observability = new RedisObservability({
  enabled: false,
});

observability.record('operation', {
  status: 'ignored',
});

console.log(observability.flight.size); // 0
```

With default-created components, `enabled: false` also disables `RedisMetrics`.

## **10.10 No automatic redaction**

`record()` stores the supplied properties without applying a general redaction policy.

Do not pass:

* Passwords.
* Authentication tokens.
* Full command arguments containing secrets.
* Personal data not intended for diagnostics.
* Unbounded request or response objects.

The current high-level client performs selected redaction before some calls, but the facade itself does not redact payloads.

---

# **11. Flight-Record Data Flow**

```txt
record(type, payload)
        │
        ├─► current()
        │      └─► active store or null
        │
        ├─► create new data object
        │      {
        │        context: currentStore,
        │        ...payload
        │      }
        │
        └─► flight.record(type, data)
                 │
                 ├─► assign sequence
                 ├─► assign Date.now()
                 ├─► shallow-freeze event wrapper
                 └─► store in bounded ring buffer
```

The following values remain reference-based:

```txt
current context object
nested payload values
the generated data object inside the event
```

Only the outer event object is frozen by `FlightRecorder`.

---

# **12. `snapshot()`**

## **12.1 Signature**

```js
snapshot()
```

## **12.2 Purpose**

Returns a combined, synchronous view of:

* The metric registry.
* The flight recorder.
* The currently active context.

## **12.3 Top-level return shape**

```js
{
  metrics: RedisMetricsSnapshot,
  flight: FlightRecorderSnapshot,
  context: currentStoreOrNull,
}
```

The top-level object is newly created on every call.

## **12.4 Example**

```js
const observability = new RedisObservability({
  prefix: 'checkout_redis',
  limit: 50,
});

let snapshot;

await observability.run(
  {
    requestId: 'req-42',
  },
  async () => {
    observability.metrics.inc('operations_total', 1, {
      operation: 'lookup',
    });

    observability.record('operation:complete', {
      operation: 'lookup',
    });

    snapshot = observability.snapshot();
  },
);

console.log(snapshot.context);
// { requestId: 'req-42' }

console.log(snapshot.metrics.counters.length);
// 1

console.log(snapshot.flight.recent.length);
// 1
```

## **12.5 Context depends on where the snapshot is taken**

Inside `run()`:

```js
let inside;

observability.run(
  {
    requestId: 'req-42',
  },
  () => {
    inside = observability.snapshot();
  },
);

console.log(inside.context);
// { requestId: 'req-42' }
```

Outside `run()`:

```js
const outside = observability.snapshot();

console.log(outside.context); // null
```

A snapshot does not search historical records for a context. It includes only the store active at the moment `snapshot()` is called.

## **12.6 Metric snapshot behavior**

`metrics` is produced by:

```js
this.metrics.snapshot()
```

That component snapshot includes:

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

Metric entries and their label objects are copied into newly created snapshot structures.

Histogram bucket and count arrays are also copied.

## **12.7 Flight snapshot behavior**

`flight` is produced by:

```js
this.flight.snapshot()
```

Its shape is:

```js
{
  enabled,
  limit,
  size,
  sequence,
  recent,
}
```

Because the facade supplies no limit, `FlightRecorder.snapshot()` uses its default:

```js
Math.min(this.size, 100)
```

Therefore, a combined facade snapshot contains at most 100 recent flight events, even when the recorder retains more.

```txt
flight.size     total currently retained records
flight.recent   newest-first array, at most 100 by default
```

To retrieve another count, use the composed recorder directly:

```js
const recent = observability.flight.recent(250);
```

## **12.8 Event references are reused**

The flight snapshot creates a new `recent` array, but the event objects inside it are the stored event objects.

```js
const firstSnapshot = observability.snapshot();
const secondSnapshot = observability.snapshot();

if (
  firstSnapshot.flight.recent.length > 0 &&
  secondSnapshot.flight.recent.length > 0
) {
  console.log(
    firstSnapshot.flight.recent[0] ===
    secondSnapshot.flight.recent[0],
  );
  // true when both arrays contain the same retained event
}
```

Those event wrappers are shallow-frozen.

Their nested `data` values are not cloned by `snapshot()`.

## **12.9 Context reference is reused**

The snapshot includes:

```js
context: this.current()
```

It does not clone the store.

```js
const context = {
  requestId: 'req-42',
};

let snapshot;

observability.run(context, () => {
  snapshot = observability.snapshot();
});

console.log(snapshot.context === context); // true
```

## **12.10 Snapshot does not include health**

`RedisHealth` is not owned by `RedisObservability`.

The combined facade snapshot does not contain:

```txt
liveness
readiness
dependency
pressure
```

Construct and call `RedisHealth` separately, or use the current client’s health surface.

## **12.11 Snapshot does not include client-native metrics**

The current high-level client maintains its own client metrics in addition to `RedisMetrics`.

`RedisObservability.snapshot()` contains only the observability metric registry, flight history, and active context.

It does not automatically include the client’s separate counters such as connection, pipeline, or publishing totals unless those values have also been explicitly written to `RedisMetrics`.

---

# **13. Snapshot Ownership Matrix**

| Snapshot value            | Newly allocated? | Nested cloning behavior                          |
| ------------------------- | ---------------: | ------------------------------------------------ |
| Top-level facade object   |              Yes | Contains three independently obtained values     |
| `metrics` snapshot object |              Yes | Metric entries and histogram arrays are copied   |
| `flight` snapshot object  |              Yes | `recent` array is new                            |
| Flight event objects      |               No | Existing shallow-frozen event objects are reused |
| Flight event `data`       |    No deep clone | Stored reference is exposed                      |
| `context`                 |               No | Current store reference is exposed               |

Do not treat the combined snapshot as a deep immutable archive.

---

# **14. `prometheus()`**

## **14.1 Signature**

```js
prometheus()
```

## **14.2 Purpose**

Returns Prometheus text generated from the current metric registry.

The exact flow is:

```txt
RedisMetrics.snapshot()
        │
        ▼
formatPrometheus(snapshot)
        │
        ▼
one synchronous string
```

## **14.3 Fresh metric snapshot on every call**

The implementation always invokes:

```js
formatPrometheus(this.metrics.snapshot());
```

It does not cache:

* A previous metric snapshot.
* The previous formatted text.
* Individual formatted series.
* A background export result.

## **14.4 Example**

```js
const observability = new RedisObservability();

observability.metrics.inc(
  'operations_total',
  1,
  {
    operation: 'GET',
  },
);

const text = observability.prometheus();

console.log(text);
```

The default prefix produces output equivalent to:

```txt
# TYPE rawnode_redis_operations_total counter
rawnode_redis_operations_total{operation="GET"} 1
```

The returned string ends with a newline.

## **14.5 Prometheus output contains metrics only**

`prometheus()` does not include:

* Current async context.
* Flight records.
* Health reports.
* Client-native metric fields.
* Logs.
* Error stack traces.

Any sensitive information exposed by this method comes from metric names or labels already stored in `RedisMetrics`.

## **14.6 Empty registry behavior**

`RedisMetrics.snapshot()` returns a truthy snapshot object even when it contains no series.

The formatter returns a final newline for a truthy but otherwise empty snapshot.

```js
const observability = new RedisObservability();

const text = observability.prometheus();

console.log(text === '\n'); // true
```

This differs from calling:

```js
formatPrometheus(null);
```

which returns an empty string.

## **14.7 Synchronous formatting**

`prometheus()` returns a string immediately.

It does not return a Promise and does not stream output.

The complete metric snapshot and complete output string are allocated before the method returns.

## **14.8 No HTTP exporter**

This method does not:

* Create a server.
* Register `/metrics`.
* Set a content type.
* Authenticate requests.
* Restrict network access.
* Push metrics remotely.
* Schedule collection.

An application-owned HTTP layer may return the generated string, but that server is external integration.

## **14.9 No formatter options**

The facade method accepts no parameters.

Callers cannot use it to:

* Filter metric names.
* Change the prefix.
* Select metric types.
* Add `HELP` lines.
* Add timestamps.
* Stream selected series.

Configure names and labels when metrics are recorded, or use `formatPrometheus()` directly with a separately prepared snapshot.

---

# **15. Complete Context-to-Report Flow**

```txt
application operation
        │
        ▼
observability.run(context, callback)
        │
        ├─► AsyncLocalStorage store becomes active
        │
        ├─► observability.current()
        │       └─► same active store reference
        │
        ├─► observability.metrics.*
        │       └─► mutate shared metric registry
        │
        ├─► observability.record(type, payload)
        │       ├─► read current store
        │       ├─► create shallow payload wrapper
        │       └─► append to shared flight recorder
        │
        ├─► observability.snapshot()
        │       ├─► clone metric report structures
        │       ├─► collect up to 100 recent events
        │       └─► expose current store reference
        │
        └─► observability.prometheus()
                ├─► create fresh metric snapshot
                └─► build complete text string
```

---

# **16. Core Usage Pattern: Instrumenting an Operation Manually**

The facade does not automatically instrument arbitrary code.

A wrapper can call its components explicitly.

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability = new RedisObservability({
  prefix: 'orders_redis',
  maxSeries: 256,
  limit: 100,
});

async function observeOperation(
  {
    requestId,
    operation,
  },
  handler,
) {
  return observability.run(
    {
      requestId,
      operation,
    },
    async () => {
      const stopTimer = observability.metrics.startTimer(
        'operation_duration_seconds',
        {
          operation,
        },
      );

      observability.metrics.add(
        'in_flight_operations',
        1,
        {
          operation,
        },
      );

      observability.record('operation:start', {
        operation,
      });

      try {
        const result = await handler();

        observability.metrics.inc(
          'operations_total',
          1,
          {
            operation,
            outcome: 'resolved',
          },
        );

        observability.record('operation:complete', {
          operation,
          outcome: 'resolved',
        });

        return result;
      } catch (error) {
        observability.metrics.inc(
          'operations_total',
          1,
          {
            operation,
            outcome: 'rejected',
          },
        );

        observability.record('operation:complete', {
          operation,
          outcome: 'rejected',
          errorCode: error?.code || 'UNKNOWN',
        });

        throw error;
      } finally {
        observability.metrics.add(
          'in_flight_operations',
          -1,
          {
            operation,
          },
        );

        stopTimer();
      }
    },
  );
}

const result = await observeOperation(
  {
    requestId: 'req-42',
    operation: 'cache-read',
  },
  async () => {
    return {
      found: true,
    };
  },
);

console.log(result);
// { found: true }
```

This wrapper explicitly defines:

* Metric names.
* Labels.
* Recorded event types.
* Error details.
* Context fields.
* Timing boundaries.

None of those are inferred by `RedisObservability`.

---

# **17. Capturing a Snapshot Within the Correct Context**

A common mistake is taking the combined snapshot after `run()` has completed and expecting it to contain the previous operation’s context.

It will not.

## **17.1 Snapshot after the context has ended**

```js
await observability.run(
  {
    requestId: 'req-42',
  },
  async () => {
    observability.record('operation', {
      status: 'complete',
    });
  },
);

const snapshot = observability.snapshot();

console.log(snapshot.context); // null
```

The flight record still contains the context attached when `record()` ran:

```js
console.log(snapshot.flight.recent[0].data.context);
// { requestId: 'req-42' }
```

## **17.2 Snapshot while the context is active**

```js
let contextualSnapshot;

await observability.run(
  {
    requestId: 'req-42',
  },
  async () => {
    contextualSnapshot = observability.snapshot();
  },
);

console.log(contextualSnapshot.context);
// { requestId: 'req-42' }
```

Use the active-context snapshot only when exposing the current execution store is intentional.

---

# **18. Current `RawNodeRedis` Integration**

The current high-level client constructs one `RedisObservability` instance internally.

It provides selected public delegations.

| `RawNodeRedis` API                 | Facade/component delegation                |
| ---------------------------------- | ------------------------------------------ |
| `runWithContext(context, handler)` | `RedisObservability.run(context, handler)` |
| `diagnostics().snapshot()`         | `RedisObservability.snapshot()`            |
| `diagnostics().recent(limit)`      | `FlightRecorder.recent(limit)`             |
| `diagnostics().clear()`            | `FlightRecorder.clear()`                   |
| `prometheus()`                     | `RedisObservability.prometheus()`          |
| `metrics().enterprise`             | `RedisMetrics.snapshot()`                  |

Example with the current high-level client surface:

```js
await redis.runWithContext(
  {
    requestId: 'req-42',
  },
  async () => {
    await redis.sendCommand([
      'GET',
      'session:42',
    ]);
  },
);

const diagnostics = redis.diagnostics().snapshot();
const prometheusText = redis.prometheus();
```

The client’s field holding the facade is underscore-prefixed and internal.

Do not access:

```js
redis._observability
```

as a stable API.

Use the public delegating methods.

> **Integration boundary**
>
> The current client explicitly calls observability methods from selected command, pipeline, connection, timeout, queue, and lifecycle paths. `RedisObservability` itself does not listen to the client’s events or intercept commands.

The complete client integration inventory is documented separately in Chapter 11.

---

# **19. Lifecycle and State**

`RedisObservability` has no status machine.

It is usable immediately after construction.

```txt
construct
   │
   ├─► choose/create AsyncLocalStorage
   ├─► choose/create RedisMetrics
   └─► choose/create FlightRecorder
   │
   ▼
usable in-memory facade
   │
   ├─► run()/current()
   ├─► metrics methods
   ├─► record()
   ├─► snapshot()
   └─► prometheus()
   │
   ├─► metrics.reset()     optional state reset
   └─► flight.clear()      optional history clear
```

There is no transition to a closed or destroyed state.

## **19.1 No aggregate reset**

The facade does not define:

```js
observability.reset();
```

Reset component state separately:

```js
observability.metrics.reset();
observability.flight.clear();
```

Those operations do not reset or replace the raw `AsyncLocalStorage`.

## **19.2 No aggregate cleanup**

The facade does not define:

```txt
close()
disconnect()
destroy()
disable()
```

It opens no socket, worker, file, or exporter server requiring such cleanup.

## **19.3 Injected ownership**

When components are injected, the caller retains lifecycle responsibility.

```js
const observability = new RedisObservability({
  context,
  metrics,
  flight,
});
```

The facade does not clear or reset them automatically.

## **19.4 Direct component replacement**

The properties are writable JavaScript fields:

```js
observability.metrics = anotherMetrics;
```

However, no setter validates replacement after construction, and no ownership-transition behavior exists.

Treat direct post-construction reassignment as visible but unstable behavior rather than a documented lifecycle API.

---

# **20. Errors and Failure Propagation**

`RedisObservability` defines no custom error class and catches no errors.

## **20.1 Error matrix**

| Operation      | Possible source                                     | Result                                            |
| -------------- | --------------------------------------------------- | ------------------------------------------------- |
| Constructor    | Invalid options value such as `null`                | Native synchronous JavaScript error may propagate |
| `run()`        | Invalid callback                                    | Synchronous delegated `AsyncLocalStorage` error   |
| `run()`        | Callback throws                                     | Same exception propagates                         |
| `run()`        | Async callback rejects                              | Returned Promise rejects                          |
| `record()`     | Payload property getter throws during object spread | Synchronous exception propagates                  |
| `record()`     | Flight-recorder implementation throws               | Exception propagates                              |
| `snapshot()`   | Component snapshot method throws                    | Exception propagates                              |
| `prometheus()` | Metric snapshot or formatter throws                 | Exception propagates                              |

There is no error event because the facade is not an `EventEmitter`.

## **20.2 No error isolation around callbacks**

```js
try {
  await observability.run(
    {
      requestId: 'req-42',
    },
    async () => {
      throw new Error('operation failed');
    },
  );
} catch (error) {
  console.error(error.message);
  // 'operation failed'
}
```

The facade does not convert the error into a flight record or metric automatically.

Add those actions explicitly when required.

## **20.3 No error isolation around recording**

A payload getter can execute during object spread:

```js
const payload = {
  get detail() {
    throw new Error('detail unavailable');
  },
};

observability.record('operation', payload);
// Throws synchronously.
```

The facade has no validation or fallback wrapper around payload construction.

---

# **21. Concurrency and Async Context**

## **21.1 Context is execution-path-specific**

Multiple async operations can use the same facade with different stores.

```js
const first = observability.run(
  {
    requestId: 'req-1',
  },
  async () => {
    await Promise.resolve();
    return observability.current().requestId;
  },
);

const second = observability.run(
  {
    requestId: 'req-2',
  },
  async () => {
    await Promise.resolve();
    return observability.current().requestId;
  },
);

console.log(await Promise.all([first, second]));
// ['req-1', 'req-2']
```

> ⚠️ **External Node.js behavior**
>
> Context propagation across asynchronous resources is governed by `AsyncLocalStorage`.

## **21.2 Metrics are shared**

Both operations update the same metric registry unless separate facades or separate registries are used.

```js
await Promise.all([
  observability.run({ requestId: 'req-1' }, async () => {
    observability.metrics.inc('operations_total');
  }),

  observability.run({ requestId: 'req-2' }, async () => {
    observability.metrics.inc('operations_total');
  }),
]);

const snapshot = observability.metrics.snapshot();

console.log(snapshot.counters[0].value); // 2
```

## **21.3 Flight history is shared**

Records from all execution paths are retained in one sequence.

```txt
sequence 1 ─► request A event
sequence 2 ─► request B event
sequence 3 ─► request A event
```

The recorder orders records by call time and returns them newest-first.

## **21.4 No cross-process or cross-worker sharing**

The facade stores ordinary in-process JavaScript references.

Separate processes or worker threads do not automatically share:

* Context stores.
* Metric maps.
* Flight records.
* Sequence counters.
* Snapshots.

No aggregation transport is implemented.

---

# **22. Performance Characteristics**

## **22.1 `run()`**

`run()` delegates directly to `AsyncLocalStorage.run()`.

The facade adds no merge, freeze, or context cloning step.

The runtime overhead of context propagation is primarily external Node.js behavior.

## **22.2 `current()`**

`current()` performs one store lookup followed by a falsy-to-`null` conversion.

It does not allocate a context snapshot.

## **22.3 `record()`**

The facade allocates one shallow wrapper object:

```js
{
  context,
  ...payload,
}
```

`FlightRecorder` then performs its bounded ring-buffer append.

Nested payload data is not cloned.

## **22.4 `snapshot()`**

A facade snapshot performs all of the following synchronously:

1. Clones the entire current metric snapshot.
2. Builds a flight snapshot.
3. Allocates a newest-first recent-event array containing at most 100 events by default.
4. Reads the active context reference.
5. Allocates the top-level facade object.

Snapshot cost therefore grows with metric-series count and histogram bucket arrays.

The flight portion’s default returned-event count is capped at 100, although retained event data can still reference large object graphs.

## **22.5 `prometheus()`**

A call:

1. Clones the complete metric registry into a snapshot.
2. Iterates every snapshot series.
3. Iterates every histogram bucket.
4. Builds one complete string.

It is synchronous and does not stream.

Frequent formatting under high cardinality can produce allocation and event-loop costs.

> No benchmark result is established by this subsystem. Measure instrumentation overhead, series cardinality, snapshot cost, formatter allocations, retained flight-record data, and AsyncLocalStorage impact in the deployment environment.

---

# **23. Security and Privacy**

## **23.1 Context can contain sensitive values**

The facade does not inspect or redact a context object.

Avoid storing:

```txt
passwords
authentication tokens
session secrets
complete authorization headers
raw personal information
full Redis credentials
```

## **23.2 Records attach context automatically**

Calling `record()` inside `run()` can copy the active context reference into flight history.

A diagnostics snapshot may therefore expose context fields long after the active callback has ended.

## **23.3 Record payloads are not redacted**

The facade accepts and shallow-copies enumerable payload properties.

Nested objects remain accessible by reference.

## **23.4 Payload context can replace active context**

A payload property named `context` overrides the automatically inserted store.

This can:

* Remove expected correlation fields.
* Substitute a different object.
* Introduce sensitive content.
* Produce inconsistent diagnostic records.

## **23.5 Snapshot context is a live reference**

The `context` value in a snapshot is not copied.

Code receiving the snapshot may be able to mutate the active store object.

Do not treat a snapshot as an isolation boundary.

## **23.6 Prometheus text may expose labels**

`prometheus()` excludes async context and flight data, but it includes metric labels.

Do not place secrets or unbounded identifiers in metric labels.

## **23.7 No access control**

The facade does not authenticate or authorize access to snapshots or Prometheus text.

Any application route exposing these values must provide its own access policy.

---

# **24. Runtime Assumptions**

The facade directly requires:

```txt
node:async_hooks
```

Its default metric component also requires:

```txt
node:perf_hooks
```

The active package metadata declares:

```txt
Node.js >= 20.0.0
ES modules
```

A Redis server is not required to construct or use the standalone facade.

The facade does not support a browser runtime through the current Node.js-specific implementation.

---

# **25. Practical Guidance**

## **Use `RedisObservability` when:**

* One object should own or reference context, metrics, and flight history.
* Manual instrumentation needs a consistent composition root.
* Diagnostics need a combined snapshot.
* Prometheus text should be generated from the current registry.
* Tests need explicitly injected components.
* A high-level client integration needs shared observability state.

## **Use a component directly when:**

* Only metrics are needed: use `RedisMetrics`.
* Only bounded diagnostic history is needed: use `FlightRecorder`.
* Shallow context merging and top-level freezing are needed: use `RedisContext`.
* A prebuilt metric snapshot must be formatted: use `formatPrometheus()`.
* Local health projection is needed: use `RedisHealth`.

## **Do not use the facade as:**

* A network exporter.
* A durable event store.
* A distributed tracing backend.
* A Redis server monitor.
* An automatic command interceptor.
* A cross-process metrics service.
* A security or redaction layer.

---

# **26. Confirmed Facade Limitations**

| Limitation                                    | Consequence                                                               |
| --------------------------------------------- | ------------------------------------------------------------------------- |
| No automatic instrumentation                  | Callers must update metrics and records explicitly                        |
| Raw context store                             | No merge or freeze semantics                                              |
| Falsy context becomes `{}`                    | `null`, `undefined`, `false`, `0`, and `''` are not retained as the store |
| No callback argument forwarding               | Use closure variables                                                     |
| `record()` returns `undefined`                | Retrieve events through `flight.recent()`                                 |
| Payload may override `context`                | Stored context is not protected                                           |
| Context retained by reference                 | Later mutations can appear in records and snapshots                       |
| Payload nested values retained by reference   | Records can retain large or mutable object graphs                         |
| Snapshot context is not cloned                | Snapshot is not a deep immutable archive                                  |
| Facade flight snapshot defaults to 100 events | More retained events require direct `flight.recent(limit)`                |
| Prometheus output contains metrics only       | Context, flight records, and health are excluded                          |
| Empty metric registry formats as `"\n"`       | It does not return an empty string through the facade                     |
| No health ownership                           | Construct `RedisHealth` separately                                        |
| No aggregate reset                            | Reset metrics and clear flight history independently                      |
| No close/destroy method                       | The facade has no resource lifecycle                                      |
| No redaction                                  | Sensitive values must be excluded before recording                        |
| No HTTP endpoint                              | Exposure belongs to application code                                      |
| No cross-process aggregation                  | Every process retains independent state                                   |

---

# **27. API Summary**

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability = new RedisObservability({
  prefix: 'application_redis',
  maxSeries: 512,
  limit: 200,
});

const result = await observability.run(
  {
    requestId: 'req-42',
  },
  async () => {
    observability.metrics.inc('operations_total');

    observability.record('operation:start', {
      operation: 'lookup',
    });

    const current = observability.current();

    const snapshot = observability.snapshot();

    return {
      current,
      snapshot,
    };
  },
);

const prometheusText = observability.prometheus();

observability.metrics.reset();
observability.flight.clear();
```

The facade’s responsibility can be summarized as:

```txt
select or create components
        │
        ▼
establish raw async context
        │
        ▼
allow explicit metric and record updates
        │
        ▼
produce snapshots and text on demand
```

It coordinates local observability primitives without introducing automatic discovery, network delivery, persistence, or health ownership.

Reply: “Begin Chapter 4” to continue.
