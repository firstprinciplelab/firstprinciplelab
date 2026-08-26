# **RawNode Redis — Observability Documentation**

## **CHAPTER 12 — State, Lifecycle, Reset/Clear Behavior, and Resource Ownership**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Introduction**

RawNode Redis Observability has an **in-memory lifecycle**, not a socket lifecycle.

The subsystem creates or retains JavaScript objects for:

```txt
asynchronous context
metric series
diagnostic records
health-report inputs
snapshot results
formatted Prometheus text
```

It does not directly create:

* Redis sockets.
* HTTP servers.
* Worker threads.
* Files.
* Exporter connections.
* Polling intervals.
* Event emitters.
* Background collectors.

The primary lifecycle operations are therefore:

```txt
construct
retain state
read or mutate state
snapshot state
reset metrics
clear flight history
release application references
```

There is no subsystem-wide:

```txt
close()
destroy()
dispose()
reset()
disable()
```

method.

Instead, each component has its own state and ownership rules:

| Component            | State-management API                             |
| -------------------- | ------------------------------------------------ |
| `RedisObservability` | No aggregate cleanup or reset                    |
| `RedisMetrics`       | `reset()`                                        |
| `FlightRecorder`     | `clear()`                                        |
| `RedisContext`       | No wrapper-level reset, clear, disable, or close |
| `redisContext`       | Shared singleton with no reset API               |
| `RedisHealth`        | No reset or cleanup API                          |
| `formatPrometheus()` | Stateless function; no lifecycle                 |

> **Core lifecycle principle**
>
> Resetting retained measurements is different from shutting down Redis resources. The observability subsystem owns in-process state only; the current `RawNodeRedis` client owns its connections, queues, timers, pools, workers, and feature managers separately.

---

# **2. What Problem Does an Explicit State and Ownership Model Solve?**

Observability data often outlives the operation that produced it. Without clear ownership rules, applications can accidentally clear the wrong state, retain sensitive data longer than expected, or assume that closing a Redis client automatically deletes diagnostics.

## **2.1 Challenge 1 — Different components retain different kinds of state**

The subsystem contains:

* Execution-path context.
* Long-lived metric Maps.
* A bounded diagnostic ring.
* A shared context singleton.
* Health objects that retain client references.
* Snapshots with different clone boundaries.

One cleanup rule cannot accurately describe all of them.

## **2.2 Challenge 2 — “Reset” and “clear” have different semantics**

`RedisMetrics.reset()`:

* Clears every metric series.
* Clears dropped-series accounting.
* Restarts the metrics age timestamp.

`FlightRecorder.clear()`:

* Clears retained event slots.
* Resets the cursor and retained size.
* Preserves the global record sequence.

These operations are intentionally not equivalent.

## **2.3 Challenge 3 — Closing a Redis client is not observability cleanup**

The current `RawNodeRedis.close()` and `disconnect()` methods clean up client-owned operational resources.

They do not automatically:

* Reset enterprise metrics.
* Clear diagnostic history.
* Replace the async context storage.
* Destroy the `RedisObservability` facade.
* Release the `RedisHealth` object.

The client appends shutdown diagnostics to the existing recorder when recording is enabled.

## **2.4 Challenge 4 — Returned data may remain reachable after reset**

A reset or clear operation changes the component’s current retained state.

It does not revoke objects already returned to application code.

Examples include:

* Metric snapshots created before `reset()`.
* Flight events returned before `clear()`.
* Context objects saved outside `run()`.
* Bound callback closures.
* Health reports.
* Prometheus strings.

## **2.5 Challenge 5 — Injected objects need caller-defined ownership**

`RedisObservability` can retain caller-created context, metrics, and flight-recorder instances.

The facade does not:

* Clone them.
* Transfer ownership explicitly.
* Reset them automatically.
* Clear them automatically.
* Disable them.
* Dispose of them.

---

# **The subsystem addresses these concerns through explicit, component-level state operations.**

## **✓ Metrics have an explicit full reset**

```js
metrics.reset();
```

## **✓ Flight history has an explicit clear**

```js
flight.clear();
```

## **✓ Context scopes are established explicitly**

```js
observability.run(context, fn);
redisContext.run(context, fn);
redisContext.enter(context);
```

## **✓ Health is recalculated on demand**

No health state is cached between method calls.

## **✓ Resource shutdown remains outside the subsystem**

Redis connections, pending commands, pools, and workers remain owned by the current client and adjacent modules.

---

# **3. Lifecycle Categories**

The subsystem contains four lifecycle categories.

| Category                 | Components                                                           | Lifecycle model                                               |
| ------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------- |
| Mutable registries       | `RedisMetrics`, `FlightRecorder`                                     | Retain state until reset, clear, overwrite, or object release |
| Async context storage    | `RedisObservability.context`, `RedisContext.storage`, `redisContext` | Context follows execution paths and retained callbacks        |
| Retained references      | `RedisObservability`, `RedisHealth`                                  | Hold component or client references while reachable           |
| Stateless transformation | `formatPrometheus()`                                                 | Retains nothing after returning                               |

## **3.1 No common “closed” state**

None of the observability classes defines a terminal state such as:

```txt
closing
closed
destroyed
disposed
```

A component remains callable after:

* `RedisMetrics.reset()`.
* `FlightRecorder.clear()`.
* A `RedisObservability.run()` callback completes.
* The associated `RawNodeRedis` client closes.
* A health report is generated.

## **3.2 Enabled flags are configuration, not lifecycle states**

`RedisMetrics.enabled` and `FlightRecorder.enabled` affect whether new mutations are retained.

They do not represent a full state machine.

The classes provide no public transition methods such as:

```txt
enable()
disable()
pause()
resume()
```

Their fields are writable JavaScript properties, but direct reassignment is visible-but-unstable behavior.

---

# **4. Import-Time State**

Importing the observability entrypoint evaluates all six modules.

The source performs limited import-time state creation.

```txt
import 'rawnode-redis/observability'
            │
            ├─► define classes and functions
            ├─► create frozen DEFAULT_BUCKETS
            ├─► construct redisContext singleton
            └─► expose named exports
```

## **4.1 `DEFAULT_BUCKETS`**

`RedisMetrics.js` creates one frozen array:

```js
Object.freeze([
  0.0005,
  0.001,
  0.0025,
  0.005,
  0.01,
  0.025,
  0.05,
  0.1,
  0.25,
  0.5,
  1,
  2.5,
  5,
  10,
]);
```

It remains module-level state.

It is not mutated by:

```txt
observe()
snapshot()
reset()
```

`DEFAULT_BUCKETS` is a component-module export and is not re-exported by `src/redis/observability/index.js`.

## **4.2 `redisContext`**

`RedisContext.js` constructs one shared instance during module evaluation:

```js
export const redisContext =
  new RedisContext();
```

That instance creates one `AsyncLocalStorage`.

Within the same evaluated module instance, code importing `redisContext` receives the same object.

> ⚠️ **External Node.js behavior**
>
> ESM module evaluation, caching, async-resource context retention, and garbage-collection timing are controlled by Node.js.

## **4.3 What is not constructed at import time**

Importing the module does not create:

* A `RedisObservability` facade.
* A `RedisMetrics` registry for the caller.
* A `FlightRecorder` for the caller.
* A `RedisHealth` object.
* A Redis client.
* A Redis socket.
* A scheduled health check.
* A Prometheus output string.

---

# **5. Top-Level State and Ownership Diagram**

```txt
Node.js process
│
├─ observability module instance
│  ├─ DEFAULT_BUCKETS
│  │    └─ frozen module-level array
│  │
│  └─ redisContext
│       └─ RedisContext
│          └─ AsyncLocalStorage
│
├─ RedisObservability instance
│  │
│  ├─ context
│  │    └─ raw AsyncLocalStorage
│  │       [created or injected]
│  │
│  ├─ metrics
│  │    └─ RedisMetrics
│  │       ├─ counters Map
│  │       ├─ gauges Map
│  │       ├─ histograms Map
│  │       ├─ droppedSeries
│  │       └─ createdAt
│  │
│  └─ flight
│       └─ FlightRecorder
│          ├─ items array
│          ├─ cursor
│          ├─ size
│          └─ sequence
│
├─ RedisHealth instance
│  ├─ retained client reference
│  └─ retained options reference
│
├─ returned objects
│  ├─ metric snapshots
│  ├─ flight snapshots
│  ├─ health reports
│  ├─ timer closures
│  ├─ bound callbacks
│  └─ Prometheus strings
│
└─ RawNodeRedis integration
   ├─ owns connection and socket lifecycle
   ├─ owns pending queue
   ├─ owns tombstone timer
   ├─ owns feature managers and pools
   └─ retains RedisObservability and RedisHealth
```

---

# **6. `RedisObservability` Lifecycle**

## **6.1 Construction**

```js
new RedisObservability(options = {})
```

The constructor immediately selects or creates three objects:

```txt
context
metrics
flight
```

There is no asynchronous initialization step.

The instance is usable immediately.

```txt
construct
   │
   ├─► retain or create AsyncLocalStorage
   ├─► retain or create RedisMetrics
   └─► retain or create FlightRecorder
   │
   ▼
active facade
```

## **6.2 Default-created composition**

```js
const observability =
  new RedisObservability();
```

creates:

```txt
new AsyncLocalStorage()
new RedisMetrics({})
new FlightRecorder({})
```

The facade retains those references for its own lifetime.

## **6.3 Injected composition**

```js
const observability =
  new RedisObservability({
    context,
    metrics,
    flight,
  });
```

retains each value only when it passes the constructor’s exact `instanceof` check.

| Injection | Required runtime type |
| --------- | --------------------- |
| `context` | `AsyncLocalStorage`   |
| `metrics` | `RedisMetrics`        |
| `flight`  | `FlightRecorder`      |

## **6.4 No ownership-transfer protocol**

The constructor does not record whether a component was:

```txt
caller-created
facade-created
shared elsewhere
exclusive to this facade
```

There is no source-visible ownership flag.

The facade treats injected and default-created instances the same after construction.

## **6.5 No aggregate state operation**

These methods do not exist:

```js
observability.reset();
observability.clear();
observability.close();
observability.destroy();
observability.dispose();
```

State must be managed through the component properties:

```js
observability.metrics.reset();
observability.flight.clear();
```

No equivalent facade operation resets its raw async context.

## **6.6 No terminal state**

After metrics are reset or flight history is cleared, the facade remains fully usable:

```js
observability.metrics.reset();
observability.flight.clear();

observability.metrics.inc(
  'operations_total',
);

observability.record(
  'operation:start',
);
```

---

# **7. Injected Component Ownership**

Caller-created instances remain independently reachable when the caller retains them.

```js
import { AsyncLocalStorage } from 'node:async_hooks';

import {
  FlightRecorder,
  RedisMetrics,
  RedisObservability,
} from 'rawnode-redis/observability';

const context = new AsyncLocalStorage();

const metrics = new RedisMetrics({
  prefix: 'orders_redis',
});

const flight = new FlightRecorder({
  limit: 100,
});

const observability =
  new RedisObservability({
    context,
    metrics,
    flight,
  });

console.log(
  observability.context === context,
);
// true

console.log(
  observability.metrics === metrics,
);
// true

console.log(
  observability.flight === flight,
);
// true
```

## **7.1 State is shared through the same references**

```js
metrics.inc('operations_total');

console.log(
  observability.metrics
    .snapshot()
    .counters[0]
    .value,
);
// 1
```

## **7.2 Reset and clear are visible to every holder**

```js
observability.metrics.reset();

console.log(
  metrics.snapshot().counters,
);
// []

flight.record('before-clear');

observability.flight.clear();

console.log(
  flight.snapshot().recent,
);
// []
```

## **7.3 The facade does not clean injected components**

Dropping the facade reference does not invoke:

```txt
metrics.reset()
flight.clear()
context.disable()
```

No automatic cleanup hook exists.

## **7.4 Post-construction replacement**

These fields are writable:

```js
observability.metrics = anotherMetrics;
observability.flight = anotherFlight;
observability.context = anotherContext;
```

No setter validates the replacement or cleans the previous object.

Treat post-construction replacement as **visible but unstable**, not as a supported ownership-transfer API.

---

# **8. `RedisMetrics` State Lifecycle**

A `RedisMetrics` instance begins with empty Maps and retains admitted series until `reset()`.

```txt
constructed
    │
    ▼
empty registry
    │
    ├─► inc()
    ├─► set()
    ├─► add()
    └─► observe()
    │
    ▼
populated registry
    │
    ├─► existing series continue mutating
    ├─► new series consume admission capacity
    └─► denied attempts increase droppedSeries
    │
    ▼
reset()
    │
    ├─► clear three Maps
    ├─► droppedSeries = 0
    ├─► createdAt = Date.now()
    └─► preserve configuration
    │
    ▼
empty, reusable registry
```

## **8.1 Retained mutable state**

```txt
counters
gauges
histograms
droppedSeries
createdAt
```

## **8.2 Retained configuration**

```txt
enabled
prefix
maxSeries
```

These configuration values are not changed by `reset()`.

## **8.3 No individual series lifecycle**

There is no supported API for:

```txt
delete one counter
delete one gauge
delete one histogram
remove one label set
expire inactive series
evict the oldest series
```

A series remains until the complete registry is reset.

---

# **9. `RedisMetrics.reset()`**

## **9.1 Signature**

```js
reset()
```

## **9.2 Exact effects**

```js
this.counters.clear();
this.gauges.clear();
this.histograms.clear();
this.droppedSeries = 0;
this.createdAt = Date.now();
```

## **9.3 Return value**

```js
undefined
```

## **9.4 Preserved values**

| State             |       Preserved? |
| ----------------- | ---------------: |
| `enabled`         |              Yes |
| `prefix`          |              Yes |
| `maxSeries`       |              Yes |
| Counter entries   |               No |
| Gauge entries     |               No |
| Histogram entries |               No |
| `droppedSeries`   | No; reset to `0` |
| `createdAt`       |     No; replaced |
| Map identities    |              Yes |

## **9.5 Map identity is preserved**

The class invokes `.clear()` rather than replacing each Map.

```js
const counters =
  metrics.counters;

metrics.reset();

console.log(
  metrics.counters === counters,
);
// true

console.log(counters.size);
// 0
```

Direct Map references are visible-but-unstable. This example demonstrates current behavior rather than recommending direct Map access.

## **9.6 Uptime restarts**

The next snapshot calculates:

```js
uptimeMs =
  Date.now() - createdAt;
```

Because `createdAt` is replaced during reset, registry uptime restarts from the reset operation.

## **9.7 Reset works while disabled**

`reset()` does not inspect `enabled`.

A disabled registry can still be cleared and have its timestamp restarted.

## **9.8 Reset does not invalidate snapshots**

A snapshot created before reset remains an independent object.

```js
metrics.inc('operations_total');

const before =
  metrics.snapshot();

metrics.reset();

const after =
  metrics.snapshot();

console.log(
  before.counters.length,
);
// 1

console.log(
  after.counters.length,
);
// 0
```

Counter, gauge, and histogram snapshot structures are cloned by `snapshot()`.

---

# **10. Timer Closure Lifecycle**

`RedisMetrics.startTimer()` creates a closure.

```js
const stopTimer =
  metrics.startTimer(
    'operation_duration_seconds',
  );
```

The closure retains:

```txt
the RedisMetrics instance
the start timestamp
the base-label reference
```

## **10.1 Reset does not cancel timer closures**

```js
const stopTimer =
  metrics.startTimer(
    'operation_duration_seconds',
  );

metrics.reset();

const seconds =
  stopTimer();
```

When invoked, the closure calls:

```js
metrics.observe(...)
```

against the registry’s current state.

It can therefore create a new histogram after reset.

## **10.2 No timer cancellation method**

The closure has no:

```txt
cancel()
close()
discard()
dispose()
```

method.

Applications can choose not to invoke it, but the module provides no explicit invalidation API.

## **10.3 It is not a scheduled timer**

`startTimer()` does not create:

```txt
setTimeout
setInterval
Node.js Timeout object
background callback
```

It captures `performance.now()` and waits for the returned function to be called.

## **10.4 Retained references**

As ordinary JavaScript closure behavior, retaining the completion function can also retain its `RedisMetrics` instance and base-label value.

> ⚠️ **External JavaScript behavior**
>
> Exact garbage-collection timing and closure reachability are runtime behavior, not controlled by RawNode Redis.

---

# **11. `FlightRecorder` State Lifecycle**

A recorder begins empty and grows until it reaches its configured capacity.

```txt
constructed
    │
    ▼
empty ring
    │
    ├─► record()
    │
    ▼
partially filled ring
    │
    ├─► record()
    │
    ▼
full ring
    │
    ├─► record()
    │      └─► overwrite oldest retained event
    │
    ├─► recent()
    ├─► snapshot()
    └─► clear()
           │
           ├─► new backing array
           ├─► cursor = 0
           ├─► size = 0
           └─► sequence preserved
```

## **11.1 Retained state**

```txt
items
cursor
size
sequence
```

## **11.2 Retained configuration**

```txt
limit
enabled
```

## **11.3 Capacity overwrite is automatic**

When full, new records replace older ring slots.

This is retention management, not explicit cleanup.

## **11.4 No terminal state**

After `clear()`, the same recorder accepts new records when enabled.

---

# **12. `FlightRecorder.clear()`**

## **12.1 Signature**

```js
clear()
```

## **12.2 Exact effects**

```js
this.items =
  this.limit
    ? new Array(this.limit)
    : [];

this.cursor = 0;
this.size = 0;
```

## **12.3 Return value**

```js
undefined
```

## **12.4 Preserved values**

| State                  |       Preserved? |
| ---------------------- | ---------------: |
| `enabled`              |              Yes |
| `limit`                |              Yes |
| `sequence`             |              Yes |
| `cursor`               | No; reset to `0` |
| `size`                 | No; reset to `0` |
| Retained ring entries  |               No |
| Backing-array identity |               No |

## **12.5 Sequence continuity**

```js
const first =
  flight.record('first');

flight.clear();

const second =
  flight.record('second');

console.log(first.sequence);
// 1

console.log(second.sequence);
// 2
```

`clear()` marks a new retained-history window. It does not create a new recorder identity.

## **12.6 Backing-array replacement**

Unlike `RedisMetrics.reset()`, which preserves Map identities, `FlightRecorder.clear()` replaces `items`.

```js
const previousItems =
  flight.items;

flight.clear();

console.log(
  flight.items === previousItems,
);
// false
```

Direct access to `items` is visible-but-unstable.

## **12.7 Disabled recorder allocation**

A recorder constructed with:

```js
{
  enabled: false,
  limit: 512,
}
```

still has a positive-capacity array.

Calling `clear()` allocates another array with that same length even though recording remains disabled.

## **12.8 Clear does not invalidate returned events**

```js
const event =
  flight.record('operation', {
    state: 'complete',
  });

const recent =
  flight.recent();

flight.clear();

console.log(event.type);
// 'operation'

console.log(recent[0] === event);
// true
```

Clearing removes the recorder’s current references.

It does not revoke application-held references.

## **12.9 Clear does not deeply erase event data**

The recorder does not:

* Mutate event data.
* Clear nested objects.
* Overwrite strings or Buffers.
* Invalidate external snapshots.
* Provide secure memory erasure.

---

# **13. `RedisObservability.record()` and Clear Behavior**

The facade delegates records to its current recorder:

```js
record(type, payload) {
  this.flight.record(
    type,
    {
      context: this.current(),
      ...payload,
    },
  );
}
```

## **13.1 Facade return value**

The facade does not return the event object.

```js
const result =
  observability.record(
    'operation:start',
  );

console.log(result);
// undefined
```

## **13.2 Disabled recording**

When the recorder is disabled:

* `FlightRecorder.record()` returns `null`.
* The facade discards that value.
* The facade still returns `undefined`.
* No sequence or size change occurs.

## **13.3 Clearing through the facade**

The facade has no direct `clear()` method.

Use:

```js
observability.flight.clear();
```

## **13.4 Metrics and context are unaffected**

Clearing flight history does not:

* Reset metric series.
* Reset dropped-series accounting.
* End an active context.
* Replace `AsyncLocalStorage`.
* Change the metric prefix.
* Clear returned snapshots.

---

# **14. Context Lifecycle: `RedisObservability.run()`**

`RedisObservability.run()` delegates to raw `AsyncLocalStorage.run()`.

```js
run(context, fn) {
  return this.context.run(
    context || {},
    fn,
  );
}
```

## **14.1 Scope model**

```txt
no active facade store
        │
        ▼
run(context, callback)
        │
        ├─► store active during callback execution
        │
        ├─► asynchronous descendants may retain it
        │
        └─► nested run() temporarily replaces it
        │
        ▼
callback scope completes
        │
        ▼
previous store restored
```

> ⚠️ **External Node.js behavior**
>
> Propagation and restoration across asynchronous resources are controlled by `AsyncLocalStorage`.

## **14.2 No context history**

The facade does not retain completed context stores in a history collection.

After the scope ends:

```js
observability.current();
// null, unless another context is active
```

A flight event may still retain the context reference attached when the event was recorded.

## **14.3 No facade context reset**

There is no:

```js
observability.resetContext();
observability.clearContext();
```

method.

## **14.4 Raw storage remains exposed**

`observability.context` is the raw `AsyncLocalStorage` instance.

Calling Node-specific lifecycle methods directly is outside the `RedisObservability` lifecycle contract.

The facade does not invoke those methods automatically.

## **14.5 Returned context references can outlive the scope**

```js
let retained;

observability.run(
  {
    requestId: 'req-42',
  },
  () => {
    retained =
      observability.current();
  },
);

console.log(
  observability.current(),
);
// null

console.log(retained);
// { requestId: 'req-42' }
```

The async store is no longer active in the current execution path, but application code can still retain the object reference.

---

# **15. `RedisContext` Lifecycle**

Each `RedisContext` instance owns one `AsyncLocalStorage`.

```txt
new RedisContext()
        │
        ▼
storage allocated
        │
        ├─► run()
        ├─► enter()
        ├─► get()
        └─► bind()
```

There is no wrapper-level terminal state.

## **15.1 `run()` provides a bounded callback scope**

`run()`:

1. Reads the active parent.
2. Creates a new shallow-merged object.
3. Freezes the top-level object.
4. Runs the callback in that store.
5. Relies on `AsyncLocalStorage` to restore the previous context.

## **15.2 `enter()` has no wrapper-controlled restoration**

`enter()` calls:

```js
this.storage.enterWith(value);
```

and returns the entered object.

It does not return:

* A cleanup function.
* A restoration controller.
* A disposable handle.
* A previous-store token.

Use `run()` when a bounded context lifetime is required.

## **15.3 No reset or disable API**

`RedisContext` defines no:

```txt
reset()
clear()
disable()
close()
dispose()
exit()
```

method.

Its visible `storage` property is not a documented lifecycle-management API.

## **15.4 Independent replacement by construction**

A new context domain requires another instance:

```js
const first =
  new RedisContext();

const second =
  new RedisContext();

console.log(
  first.storage === second.storage,
);
// false
```

This does not reset the first instance. It creates a separate storage domain.

---

# **16. Bound Callback Lifecycle**

`RedisContext.bind()` returns a closure:

```js
const bound =
  context.bind(fn);
```

The wrapper retains:

```txt
the RedisContext instance
the supplied function
the captured context reference
```

## **16.1 No unbind method**

The returned wrapper has no:

```txt
unbind()
dispose()
release()
close()
```

method.

To release it, application code must stop retaining the wrapper and remove it from any external callback registry that owns it.

## **16.2 Captured default context remains referenced**

When `bind()` uses its default parameter:

```js
context = this.get()
```

the active context object is captured when `bind()` is called.

## **16.3 Explicit context is copied only on invocation**

An explicit context object is retained by reference by the closure.

Each invocation passes it into `run()`, which creates a new shallow merged, frozen store.

## **16.4 Nested values can remain reachable**

Because merge and freeze behavior is shallow, nested objects referenced from captured context remain mutable and reachable while the bound callback is reachable.

> ⚠️ **External JavaScript behavior**
>
> Closure retention and garbage-collection timing are controlled by the JavaScript runtime.

---

# **17. Shared `redisContext` Lifecycle**

`redisContext` is a module-level singleton.

## **17.1 Shared within the evaluated module instance**

```js
import {
  redisContext,
} from 'rawnode-redis/observability';
```

returns the module-created instance.

## **17.2 No reset**

The singleton has no reset method.

A caller cannot replace the exported binding.

## **17.3 Context lifetime remains execution-based**

The singleton does not permanently hold one current context value globally.

Its active store is still determined by `AsyncLocalStorage` execution context.

## **17.4 Bound functions can extend reachability**

Callbacks created with:

```js
redisContext.bind(...)
```

can retain captured context references after the original `run()` scope has ended.

## **17.5 Independent context domains**

Use:

```js
new RedisContext()
```

when code should not share the singleton’s storage domain.

That creates new state rather than clearing the singleton.

---

# **18. `RedisHealth` Lifecycle**

`RedisHealth` retains two references:

```js
this.client = client;
this.options = options;
```

## **18.1 No internally accumulated health state**

The class does not retain:

* Previous liveness results.
* Previous readiness results.
* Previous pressure ratios.
* Previous timestamps.
* Previous errors.
* A polling interval.
* A status history.

Every report is recalculated on demand.

## **18.2 Fresh report wrappers**

Each call to:

```txt
liveness()
readiness()
dependency()
pressure()
snapshot()
```

creates a new outer object.

## **18.3 Retained client reference**

The health object keeps the supplied client reachable while the health object itself remains reachable.

There is no:

```txt
detach()
releaseClient()
close()
destroy()
```

method.

## **18.4 Stored `options` reference**

The constructor retains the exact `options` reference.

Current health methods do not read it.

No reset or clone is performed.

## **18.5 Reports remain callable after client shutdown**

`RedisHealth` does not enter a closed state when the associated client closes.

Later calls continue to project whatever fields and methods the retained client exposes.

For the current `RawNodeRedis` integration:

* `close()` leaves `_destroyed` false.
* `destroy()` sets `_destroyed` true.
* Liveness therefore has different results for close and destroy.
* Pressure and dependency continue to be calculated from current local state.

## **18.6 Aggregate snapshot does not cache subreports**

`RedisHealth.snapshot()` calls the component methods again on every invocation.

It also calculates pressure twice within one aggregate operation:

1. Inside `readiness()`.
2. Again for the top-level `pressure` field.

No previous result is retained for reuse.

---

# **19. `formatPrometheus()` Lifecycle**

`formatPrometheus()` is stateless.

```js
const text =
  formatPrometheus(snapshot);
```

The function:

1. Allocates a local line array.
2. Reads the supplied snapshot.
3. Builds one string.
4. Returns that string.
5. Retains no reference after returning.

## **19.1 No formatter instance**

There is no constructor or formatter object.

## **19.2 No cache**

Repeated calls rebuild the output.

## **19.3 No stream to close**

The function does not open:

```txt
file
socket
HTTP response
worker
stream
```

## **19.4 Output survives registry reset**

A previously returned string is independent of the metric registry:

```js
const before =
  observability.prometheus();

observability.metrics.reset();

console.log(before);
// Previous string remains unchanged.
```

## **19.5 Output after reset**

After the registry is reset, the facade formats a new empty, truthy metrics snapshot.

The current result is:

```js
'\n'
```

not an empty string.

---

# **20. Snapshot Lifetimes and Clone Boundaries**

Reset and clear behavior depends on whether a returned structure is copied or retained by reference.

| Returned value                  | Top-level allocation | Important nested references                                                   |
| ------------------------------- | -------------------: | ----------------------------------------------------------------------------- |
| `RedisMetrics.snapshot()`       |                  New | Entries, labels, buckets, and counts are copied                               |
| `FlightRecorder.recent()`       |            New array | Existing event objects are reused                                             |
| `FlightRecorder.snapshot()`     | New object and array | Existing event objects and their data are reused                              |
| `RedisObservability.snapshot()` |                  New | Metrics snapshot, flight snapshot, and current context reference              |
| `RedisHealth` reports           |    New outer objects | Delegated endpoint, capabilities, and connection values may be passed through |
| `formatPrometheus()` result     |           New string | No retained object graph                                                      |
| Timer closure                   |         New function | Retains metrics instance and labels                                           |
| Bound callback                  |         New function | Retains `RedisContext`, callback, and captured context                        |

## **20.1 Metric snapshot after reset**

Metric snapshots contain copied entry structures.

A later reset does not empty an older snapshot.

## **20.2 Flight snapshot after clear**

A flight snapshot contains an independent `recent` array but references the stored event objects.

A later clear does not remove those objects from the older array.

## **20.3 Event data remains reference-based**

Even before clear:

```js
event.data
```

is not cloned or frozen by the recorder.

Changes to the original object can remain visible through old snapshots.

## **20.4 Context snapshot is a reference**

The `context` field in `RedisObservability.snapshot()` is the result of:

```js
this.current()
```

It is not cloned.

## **20.5 Health pass-through values**

`RedisHealth` does not clone results returned by:

```txt
connection.health()
connection.endpoint()
client.capabilities()
```

Reference behavior is defined by the supplied client.

---

# **21. Reset, Clear, Disable, and Close Matrix**

| Operation                                      | Metrics series               | Flight records                            | Sequence       | Context                         | Client resources                                  |
| ---------------------------------------------- | ---------------------------- | ----------------------------------------- | -------------- | ------------------------------- | ------------------------------------------------- |
| `RedisMetrics.reset()`                         | Cleared                      | Unchanged                                 | Unchanged      | Unchanged                       | Unchanged                                         |
| `FlightRecorder.clear()`                       | Unchanged                    | Cleared                                   | Preserved      | Unchanged                       | Unchanged                                         |
| Construct `RedisMetrics({ enabled: false })`   | New updates disabled         | Not applicable                            | Not applicable | Unchanged                       | Unchanged                                         |
| Construct `FlightRecorder({ enabled: false })` | Not applicable               | New recording disabled                    | Starts at `0`  | Unchanged                       | Unchanged                                         |
| `RedisObservability.run()` completes           | Unchanged                    | Unchanged                                 | Unchanged      | Previous store restored         | Unchanged                                         |
| `RedisContext.run()` completes                 | Unchanged                    | Unchanged                                 | Unchanged      | Previous wrapper store restored | Unchanged                                         |
| `RedisContext.enter()`                         | Unchanged                    | Unchanged                                 | Unchanged      | Enters new merged store         | Unchanged                                         |
| `RawNodeRedis.diagnostics().clear()`           | Enterprise metrics unchanged | Cleared                                   | Preserved      | Unchanged                       | Unchanged                                         |
| `RawNodeRedis.resetMetrics()`                  | Enterprise metrics unchanged | Unchanged                                 | Unchanged      | Unchanged                       | Native client metrics reset                       |
| `RawNodeRedis.close()`                         | Preserved                    | Preserved; close record may be added      | Continues      | Storage preserved               | Client resources closed                           |
| `RawNodeRedis.disconnect()`                    | Preserved                    | Preserved; disconnect record may be added | Continues      | Storage preserved               | Client resources disconnected                     |
| `RawNodeRedis.destroy()`                       | Preserved                    | Preserved; disconnect record may be added | Continues      | Storage preserved               | Client resources disconnected; destroyed flag set |

---

# **22. No Aggregate Facade Cleanup**

The absence of aggregate cleanup is deliberate source behavior.

This is not available:

```js
await observability.close();
```

This is not available:

```js
observability.reset();
```

The component-level equivalent is:

```js
observability.metrics.reset();
observability.flight.clear();
```

There is no wrapper operation for resetting:

```txt
AsyncLocalStorage associations
RedisContext singleton state
RedisHealth client reference
returned snapshots
bound callbacks
timer closures
```

## **22.1 Reset order**

The source establishes no required ordering between:

```js
metrics.reset();
flight.clear();
```

They operate on independent components.

## **22.2 Partial cleanup is allowed**

Applications can deliberately preserve one state type while clearing another.

For example:

```js
observability.flight.clear();
```

can clear detailed diagnostic history while preserving aggregate metrics.

Conversely:

```js
observability.metrics.reset();
```

can restart a measurement window while preserving recent diagnostic records.

---

# **23. Current `RawNodeRedis` Resource Ownership**

The high-level client owns operational resources that the observability subsystem does not.

```txt
RawNodeRedis
│
├─ RedisConnection
│  ├─ TCP/TLS socket
│  ├─ parser
│  ├─ offline queue
│  ├─ write batch
│  ├─ connect timer
│  └─ reconnect timer
│
├─ pending reply queue
├─ tombstone age timer
├─ optional publisher connection
├─ Pub/Sub manager
├─ role pools
├─ JSON stringify worker pool
├─ tracking cache
├─ script/function/stream managers
│
├─ RedisObservability
│  ├─ context
│  ├─ metrics
│  └─ flight
│
└─ RedisHealth
   └─ retained client reference
```

## **23.1 Separation of responsibilities**

| Resource                | Owner                            |
| ----------------------- | -------------------------------- |
| Main Redis socket       | `RedisConnection`                |
| Reconnect timer         | `RedisConnection`                |
| Offline command queue   | `RedisConnection`                |
| Write batch             | `RedisConnection`                |
| Pending reply queue     | `RawNodeRedis`                   |
| Tombstone age timer     | `RawNodeRedis`                   |
| Metrics Maps            | `RedisMetrics`                   |
| Flight ring             | `FlightRecorder`                 |
| Raw context storage     | `RedisObservability` composition |
| Merging context storage | `RedisContext`                   |
| Health client reference | `RedisHealth`                    |
| Prometheus output       | Caller receiving the string      |

## **23.2 Client shutdown does not delegate into observability cleanup**

The current client closes or disconnects its operational resources directly.

It does not call:

```js
this._observability.metrics.reset();
this._observability.flight.clear();
```

---

# **24. Current `RawNodeRedis.close()` and Observability State**

`RawNodeRedis.close()` is asynchronous and performs client-resource shutdown.

When its path completes, it records:

```txt
client:close
```

with:

```js
{
  graceful,
}
```

when flight recording is enabled.

## **24.1 Observability state is preserved**

After close:

```js
const diagnostics =
  redis.diagnostics().snapshot();

const metrics =
  redis.metrics().enterprise;

const text =
  redis.prometheus();
```

remain callable while the client object remains reachable.

## **24.2 Close record timing**

The source:

1. Closes client-owned resources.
2. Increments the native close counter.
3. Sets `_closed = true`.
4. Sets client status to `closed`.
5. Appends `client:close`.

The retained flight history can therefore include a record describing the completed client close path.

## **24.3 Graceful-drain failure**

When graceful draining fails, the client first appends:

```txt
close:drain-failed
```

and then rejects pending commands before continuing resource cleanup.

That record also remains until overwrite, clear, or object release.

## **24.4 Repeated close**

The current `close()` implementation returns early when the client is already closing or closed.

It does not append another `client:close` record through that early-return path.

## **24.5 No enterprise reset**

Closing does not reset:

```txt
commands_total
command_duration_seconds
pending_commands
timeouts_total
other RedisMetrics series
droppedSeries
metrics createdAt
```

---

# **25. Current `RawNodeRedis.disconnect()` and `destroy()`**

## **25.1 `disconnect()`**

The synchronous hard-disconnect path:

* Marks the client closed.
* Rejects pending commands.
* Disconnects client-owned resources.
* Appends `client:disconnect` with `{ hard: true }`.
* Leaves observability components attached to the client.

## **25.2 Repeated `disconnect()`**

The current method has no early return for an already closed client.

Repeated direct calls can repeat shutdown work and can append additional `client:disconnect` records while recording remains enabled.

The source does not establish idempotence for the flight-record side effect.

## **25.3 `destroy()`**

`destroy()`:

1. Returns early when `_destroyed` is already true.
2. Sets `_destroyed = true`.
3. Increments native destroy accounting.
4. Delegates to `disconnect()`.

There is no separate:

```txt
client:destroy
```

flight-record type in the current standalone client integration.

## **25.4 Health after lifecycle changes**

Because `RedisHealth` retains the client reference:

* After `close()`, liveness can remain `up` because `_destroyed` remains false.
* After `destroy()`, liveness reports `down`.
* Readiness reflects the connection no longer being ready.
* Dependency reports unavailable.
* Pressure continues to project current local queue state.

---

# **26. Reconnect and Observability Retention**

The current client’s `connect()` method clears its closed, destroyed, and closing flags before reconnecting.

It does not construct a new `RedisObservability` or `RedisHealth`.

```txt
client closes or disconnects
        │
        ├─ observability state remains
        │
        ▼
client.connect()
        │
        ├─ reuses existing metrics
        ├─ reuses existing flight recorder
        ├─ reuses existing context storage
        └─ reuses existing RedisHealth
```

## **26.1 Metrics span connection cycles**

Unless explicitly reset through a retained `RedisMetrics` reference, enterprise metrics can accumulate across:

```txt
initial connection
disconnect
reconnect
later connection
```

## **26.2 Flight sequence spans connection cycles**

Unless the complete recorder object is replaced, its `sequence` continues across:

```txt
clear operations
close records
disconnect records
reconnect activity
later commands
```

`clear()` removes retained records but does not restart the sequence.

## **26.3 Client lifecycle and registry age differ**

The enterprise registry’s:

```txt
createdAt
uptimeMs
```

describe the `RedisMetrics` lifecycle.

They are not automatically restarted when the Redis connection reconnects.

---

# **27. `RawNodeRedis.diagnostics().clear()`**

The current client exposes:

```js
redis.diagnostics().clear();
```

This delegates only to:

```js
this._observability.flight.clear();
```

## **27.1 Cleared state**

```txt
flight items
flight cursor
flight size
```

## **27.2 Preserved state**

```txt
flight sequence
RedisMetrics series
droppedSeries
metrics createdAt
async context storage
RedisHealth reference
native client metrics
client resources
```

## **27.3 Return value**

The delegated `clear()` returns:

```js
undefined
```

## **27.4 Previously returned diagnostics**

Previously returned event objects and snapshots remain accessible through any application references that still hold them.

---

# **28. `RawNodeRedis.resetMetrics()`**

The current public client method:

```js
redis.resetMetrics();
```

replaces only the client’s native `_metrics` object.

It returns the client instance.

## **28.1 Reset state**

Native fields such as:

```txt
commandsSent
commandsResolved
commandsRejected
pendingUnderflows
lateReplies
timeouts
aborts
reconnects
disconnects
closes
destroys
lastError
native createdAt
```

are restarted.

## **28.2 Preserved enterprise state**

It does not call:

```js
this._observability.metrics.reset();
```

The nested:

```js
redis.metrics().enterprise
```

registry therefore remains unchanged.

## **28.3 Preserved diagnostics**

Flight history is also unchanged.

## **28.4 No public aggregate reset**

The current client defines no public method that resets both:

```txt
native client metrics
enterprise RedisMetrics
```

in one operation.

---

# **29. Lifecycle Example: Standalone Observability**

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability =
  new RedisObservability({
    prefix: 'checkout_redis',
    maxSeries: 256,
    limit: 128,
  });

try {
  await observability.run(
    {
      requestId: 'req-42',
    },
    async () => {
      observability.metrics.inc(
        'operations_total',
        1,
        {
          operation: 'lookup',
        },
      );

      observability.record(
        'operation:complete',
        {
          operation: 'lookup',
        },
      );
    },
  );

  console.log(
    observability.snapshot(),
  );
} finally {
  observability.metrics.reset();
  observability.flight.clear();
}
```

## **29.1 State effects**

Before cleanup:

```txt
one counter series
one retained flight event
no active context outside run()
```

After cleanup:

```txt
metric Maps empty
droppedSeries = 0
new metrics createdAt
flight size = 0
flight sequence preserved
```

## **29.2 External resources**

No socket, worker, file, or server cleanup is required because this standalone facade creates none.

---

# **30. Lifecycle Example: Caller-Owned Components**

```js
import { AsyncLocalStorage } from 'node:async_hooks';

import {
  FlightRecorder,
  RedisMetrics,
  RedisObservability,
} from 'rawnode-redis/observability';

const context =
  new AsyncLocalStorage();

const metrics =
  new RedisMetrics({
    prefix: 'worker_redis',
  });

const flight =
  new FlightRecorder({
    limit: 50,
  });

const observability =
  new RedisObservability({
    context,
    metrics,
    flight,
  });

observability.metrics.inc(
  'jobs_total',
);

observability.record(
  'job:complete',
);

const report =
  observability.snapshot();

console.log(report);

// Caller-managed retained-state cleanup.
metrics.reset();
flight.clear();
```

The facade performs no later cleanup of the injected objects.

---

# **31. Lifecycle Example: Inspect After Client Close**

This example does not require a reachable Redis server because auto-connect is disabled and no Redis command is sent.

```js
import {
  RawNodeRedis,
} from 'rawnode-redis';

const redis =
  new RawNodeRedis({
    autoConnect: false,
    lazyConnect: true,

    observability: {
      metrics: true,
      historyLimit: 64,
    },
  });

redis.on('error', (error) => {
  console.error(error);
});

await redis.close({
  drain: false,
});

const afterClose =
  redis.diagnostics().snapshot();

console.log(
  afterClose.flight.recent
    .map((event) => event.type),
);
// Includes 'client:close' when flight recording is enabled.

console.log(
  redis.metrics().enterprise,
);

console.log(
  redis.prometheus(),
);

// Clear retained diagnostic history explicitly.
redis.diagnostics().clear();
```

## **31.1 Shutdown versus retained state**

`close()` handles client-owned resource lifecycle.

`diagnostics().clear()` handles retained flight history.

They are separate operations.

---

# **32. Memory Reachability**

The subsystem applies count limits to some state, but reachability depends on every reference held by the application and runtime.

## **32.1 Metrics**

`RedisMetrics.reset()` removes the registry Maps’ references to entries.

Older snapshots remain independent objects.

Timer closures can retain the registry.

## **32.2 Flight recorder**

Ring overwrite and `clear()` remove the recorder’s references to events.

Older:

```txt
record() return values
recent() arrays
snapshot() arrays
```

can retain those event objects.

Each event’s `data` can retain a larger object graph.

## **32.3 Context**

Active async resources, retained context objects, and bound callbacks can retain context values.

Top-level freezing does not reduce reachability.

## **32.4 Health**

A `RedisHealth` instance retains its client reference.

If the client retains connections, pools, managers, diagnostics, or other state, retaining the health object can indirectly keep that object graph reachable.

## **32.5 Exact collection timing**

> ⚠️ **External JavaScript and Node.js behavior**
>
> Objects become eligible for garbage collection only when no relevant application or runtime references remain. RawNode Redis does not control when the JavaScript engine reclaims them.

---

# **33. Reset and Clear Are Not Rollback**

Neither operation restores a previous value.

## **33.1 Metrics**

`reset()` does not:

* Restore an earlier snapshot.
* Reverse increments.
* Retain previous histogram totals.
* Reopen dropped series.
* Reset only measurements created after a checkpoint.

## **33.2 Flight history**

`clear()` does not:

* Restore overwritten events.
* Recover records later.
* Restart sequence numbering.
* Remove externally retained copies.
* Produce an undo controller.

## **33.3 Context**

Completing a `run()` scope restores the previous active store according to `AsyncLocalStorage`.

That is context scoping, not a general application-state rollback.

---

# **34. Errors During State Operations**

The state-management methods define no custom lifecycle errors.

## **34.1 `RedisMetrics.reset()`**

Under normal constructed state, `reset()` is synchronous and returns `undefined`.

If visible internal Maps were directly replaced with incompatible values, native JavaScript errors could occur. Direct mutation is unsupported.

## **34.2 `FlightRecorder.clear()`**

Under normal constructed state, `clear()` is synchronous and returns `undefined`.

An invalid externally mutated `limit` could cause native array-construction behavior during clear.

Direct mutation of `limit` is unsupported.

## **34.3 Context operations**

`RedisContext.run()` and `bind()` retain their documented function-required `TypeError`s.

`RedisContext.enter()` has no custom lifecycle error wrapper.

## **34.4 Health operations**

A health method can propagate errors from the retained client’s optional methods.

There is no cleanup fallback or cached report.

## **34.5 Client shutdown**

Errors and rejections from `RawNodeRedis.close()`, `disconnect()`, pending rejection, or connection cleanup belong to the client and adjacent resource owners.

They are not produced by the observability components themselves.

---

# **35. Concurrency and Ordering**

## **35.1 Component operations are synchronous**

The following methods complete synchronously:

```txt
RedisMetrics mutations
RedisMetrics.reset()
FlightRecorder.record()
FlightRecorder.recent()
FlightRecorder.clear()
FlightRecorder.snapshot()
RedisHealth report methods
formatPrometheus()
```

## **35.2 Async context is execution-path-specific**

Multiple concurrent operations may have different active context stores while updating one shared metrics registry and one shared flight recorder.

## **35.3 Reset during concurrent application work**

The subsystem provides no lock or transaction coordinating:

```txt
metrics.reset()
active metric updates
flight.clear()
active record calls
snapshot generation
```

On a single Node.js event-loop thread, each synchronous call completes before another asynchronous callback runs.

The class defines no cross-thread synchronization or worker-sharing protocol.

## **35.4 Async operations can continue after reset**

A Promise or callback started before reset can later:

* Increment a metric.
* Complete a timer.
* Append a flight record.
* Read an active context.

Reset and clear do not cancel application work.

## **35.5 Snapshot operations are not atomic across components**

`RedisObservability.snapshot()` calls:

1. `metrics.snapshot()`.
2. `flight.snapshot()`.
3. `current()`.

There is no lock binding those reads into one transactional instant.

---

# **36. Sockets, Workers, Files, and Exporter Servers**

## **Not Applicable**

This category does not apply directly to the observability subsystem because the six current modules do not create or own:

```txt
Redis sockets
TCP/TLS connections
worker threads
files
HTTP servers
exporter listeners
polling intervals
reconnect timers
command queues
```

`RedisMetrics.startTimer()` is an elapsed-time closure, not a scheduled timer.

`RedisHealth.checkedAt`, `FlightRecorder.at`, and metrics `createdAt` are timestamp reads, not background jobs.

The current `RawNodeRedis` integration does own sockets, pending queues, pools, workers, and timers through adjacent modules. Their shutdown is handled by client and connection lifecycle methods, not by observability cleanup.

---

# **37. Events**

## **Not Applicable to the Observability Components**

None of the six observability modules extends `EventEmitter`.

They emit no lifecycle events for:

```txt
reset
clear
record
drop
context enter
context exit
health change
snapshot
Prometheus formatting
```

The current `RawNodeRedis` client emits client events separately and also writes selected observability records.

Those are distinct channels.

---

# **38. Lifecycle Guidance**

## **Use component-level state operations when:**

* Restarting a metrics measurement window.
* Removing retained diagnostic details.
* Preserving metrics while clearing event payloads.
* Preserving event history while resetting aggregate metrics.
* Reusing an observability facade after an operational phase.

## **Release application references when:**

* A facade is no longer needed.
* A bound callback should no longer retain context.
* A timer closure should no longer retain a metrics registry.
* A health object should no longer retain its client.
* An old snapshot contains data that should not remain reachable.

## **Do not assume that:**

* Client shutdown clears diagnostics.
* Metrics reset clears flight history.
* Flight clear resets sequence.
* Context scopes cancel application work.
* Clearing a ring securely erases external references.
* Returning a snapshot transfers ownership away from the component.
* Injected objects will be cleaned automatically.

---

# **39. Common Lifecycle Misunderstandings**

| Assumption                                             | Actual behavior                                                         |
| ------------------------------------------------------ | ----------------------------------------------------------------------- |
| `RedisObservability` has a `close()` method            | It has no aggregate lifecycle method                                    |
| `metrics.reset()` disables future updates              | It preserves `enabled` and the registry remains reusable                |
| `metrics.reset()` changes the prefix                   | Prefix is preserved                                                     |
| `metrics.reset()` creates new Maps                     | Existing Maps are cleared and retained                                  |
| `flight.clear()` resets sequence                       | Sequence is preserved                                                   |
| `flight.clear()` empties old result arrays             | Previously returned arrays and events remain valid                      |
| A disabled recorder has no backing allocation          | A positive `limit` still allocates an array                             |
| `run()` permanently stores the context                 | It establishes an execution scope                                       |
| `RedisContext.enter()` returns a cleanup handle        | It returns the entered context object                                   |
| `RedisContext` has a reset method                      | No reset or disable method is exported                                  |
| `redisContext` is recreated per import statement       | It is one instance per evaluated module instance                        |
| Health stores previous report history                  | Every report is calculated on demand                                    |
| Closing `RawNodeRedis` resets enterprise metrics       | Enterprise metrics are preserved                                        |
| Closing `RawNodeRedis` clears diagnostics              | Flight history is preserved and a close record may be added             |
| `redis.resetMetrics()` resets Prometheus series        | It resets native client metrics only                                    |
| `redis.diagnostics().clear()` resets all observability | It clears only flight history                                           |
| Reconnect starts a new observability lifecycle         | The same facade, metrics, flight recorder, and health object are reused |
| Reset cancels active timers from `startTimer()`        | Returned closures remain callable                                       |
| Clear securely erases event payloads                   | External references and nested data can remain reachable                |

---

# **40. Confirmed Lifecycle Limitations**

| Limitation                              | Consequence                                                       |
| --------------------------------------- | ----------------------------------------------------------------- |
| No aggregate reset                      | Metrics and flight history require separate operations            |
| No facade close/destroy                 | The facade has no terminal state                                  |
| No context reset                        | Raw and merging context stores have no wrapper-level clear API    |
| No singleton reset                      | `redisContext` cannot be reinitialized through its public API     |
| No timer cancellation                   | `startTimer()` closures remain callable after reset               |
| No bound-callback disposer              | `bind()` closures must be released through application ownership  |
| No per-series metric deletion           | A complete reset is required                                      |
| No sequence reset                       | `FlightRecorder.clear()` preserves sequence                       |
| Clear replaces the ring array           | Unstable external `items` references retain the old array         |
| Snapshot data has mixed clone semantics | Metrics are copied; flight events and context are reference-based |
| No secure erase                         | Clear/reset do not revoke external references or scrub memory     |
| Health retains its client               | There is no detach method                                         |
| Health reports are not cached           | Every call repeats data collection                                |
| Health snapshot repeats pressure        | One aggregate snapshot calculates pressure more than once         |
| Client shutdown preserves observability | Metrics and flight data can outlive sockets and queues            |
| Client native reset is partial          | Enterprise metrics remain unchanged                               |
| Client diagnostics clear is partial     | Metrics and context remain unchanged                              |
| Reconnect reuses accumulated state      | Measurement windows can span multiple connections                 |
| No lifecycle events                     | Reset and clear cannot be observed through the subsystem          |
| No cancellation of application work     | Reset/clear do not stop pending callbacks or Promises             |
| No cross-component atomic snapshot      | Metrics, flight, and context are read independently               |
| No cross-thread coordination            | State is process-local and no sharing protocol is implemented     |
| Garbage-collection timing is external   | RawNode Redis cannot guarantee immediate reclamation              |

---

# **41. Lifecycle Summary**

The observability lifecycle is:

```txt
module evaluation
      │
      ├─► DEFAULT_BUCKETS
      └─► redisContext singleton
      │
      ▼
component construction
      │
      ├─► AsyncLocalStorage
      ├─► metric Maps
      ├─► flight ring
      └─► retained client/options references
      │
      ▼
runtime use
      │
      ├─► context scopes
      ├─► metric mutations
      ├─► diagnostic records
      ├─► health calculations
      └─► snapshots/text
      │
      ├─► metrics.reset()
      │      └─ clear series and restart metrics age
      │
      └─► flight.clear()
             └─ clear retained ring, preserve sequence
```

The current client integration adds a separate operational lifecycle:

```txt
RawNodeRedis construction
        │
        ├─► connections, queues, pools, managers
        ├─► RedisObservability
        └─► RedisHealth
        │
        ▼
client close/disconnect/destroy
        │
        ├─► operational resources cleaned
        ├─► shutdown diagnostic may be recorded
        └─► observability state remains retained
```

The central ownership rules are:

1. `RedisObservability` retains context, metrics, and flight references.
2. Injected components are not cloned or cleaned automatically.
3. `RedisMetrics.reset()` clears all measurement state but preserves configuration and Map identities.
4. `FlightRecorder.clear()` clears retained history but preserves configuration and sequence.
5. Context lifecycle follows `AsyncLocalStorage`; no wrapper-level reset exists.
6. Timer and bound-callback closures can outlive their original operational scope.
7. `RedisHealth` retains its client and options but caches no reports.
8. `formatPrometheus()` retains no state.
9. `RawNodeRedis` owns operational resources and does not clear observability during shutdown.
10. Final memory reclamation depends on application reference release and external JavaScript runtime behavior.

Reply: “Begin Chapter 13” to continue.
