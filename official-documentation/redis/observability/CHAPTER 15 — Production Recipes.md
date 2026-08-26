# **RawNode Redis — Observability Documentation**

## **CHAPTER 15 — Production Recipes**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: `src/redis/index.js`, `src/redis/client.js`, `src/redis/core/connection.js`, `src/redis/dispatch/WireReplyQueue.js`, `package.json`
> Source status: Current source verified for this chapter. 

# **1. Chapter Scope**

This chapter provides source-valid recipes for using RawNode Redis Observability directly and through application-owned integration code.

The recipes cover:

* Facade construction.
* Component injection.
* Raw and merging async context.
* Bound callbacks.
* Counters and gauges.
* Default and custom histograms.
* Elapsed-time measurement.
* Bounded diagnostic history.
* State reset and clearing.
* Prometheus text generation.
* Series-budget enforcement.
* Local health projection.
* Manual command instrumentation.
* An application-owned HTTP metrics endpoint.

The current package exposes the observability entrypoint through:

```txt
rawnode-redis/observability
```

and re-exports its named exports from the package root. 

All standalone recipes use:

```js
import {
  RedisObservability,
  RedisMetrics,
  FlightRecorder,
  RedisContext,
  RedisHealth,
  formatPrometheus,
} from 'rawnode-redis/observability';
```

The current package metadata declares:

```txt
ES modules
Node.js >= 20.0.0
```

> **Important operating boundary**
>
> Except where an application-provided handler performs Redis work, these recipes do not send Redis commands. Metrics, context, records, snapshots, formatting, and `RedisHealth` calculations are local in-process operations.

---

# **2. Recipe Index**

| Recipe | Primary API                    | Result                                                   |
| -----: | ------------------------------ | -------------------------------------------------------- |
|      1 | `new RedisObservability()`     | Default facade with context, metrics, and flight history |
|      2 | Constructor injection          | Caller-owned component composition                       |
|      3 | `RedisObservability.run()`     | Raw async context propagation                            |
|      4 | `RedisContext.run()`           | Shallow parent-context merging                           |
|      5 | `RedisContext.enter()`         | Unbounded execution-chain context entry                  |
|      6 | `RedisContext.bind()`          | Deferred callback with captured context                  |
|      7 | `RedisMetrics.inc()`           | Normalized labeled counter                               |
|      8 | `RedisMetrics.set()` / `add()` | Absolute and relative gauges                             |
|      9 | `RedisMetrics.observe()`       | Histogram with default buckets                           |
|     10 | `observe()` custom buckets     | Sorted custom layout and layout reuse                    |
|     11 | `startTimer()`                 | Elapsed-seconds histogram observation                    |
|     12 | `FlightRecorder`               | Bounded, filtered, newest-first diagnostics              |
|     13 | `reset()` / `clear()`          | Independent metric and history cleanup                   |
|     14 | `formatPrometheus()`           | Complete Prometheus text string                          |
|     15 | `maxSeries`                    | Shared metric-series admission budget                    |
|     16 | `RedisHealth`                  | Local liveness, readiness, dependency, and pressure      |
|     17 | Manual operation wrapper       | Context, metrics, timing, and records together           |
|     18 | `node:http` + `prometheus()`   | Application-owned protected metrics route                |

---

# **3. Recipe 1 — Construct `RedisObservability` with Defaults**

## **Scenario**

Create the complete observability facade without a Redis client.

## **Prerequisites**

* Node.js runtime satisfying the current package contract.
* ESM.
* No Redis server is required.

## **Code**

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability =
  new RedisObservability();

const snapshot =
  observability.snapshot();

console.log(snapshot);
```

## **Return shape**

The initial combined snapshot has this structure:

```js
{
  metrics: {
    enabled: true,
    prefix: 'rawnode_redis',
    createdAt: Number,
    uptimeMs: Number,
    droppedSeries: 0,
    counters: [],
    gauges: [],
    histograms: [],
  },

  flight: {
    enabled: true,
    limit: 512,
    size: 0,
    sequence: 0,
    recent: [],
  },

  context: null,
}
```

`createdAt` and `uptimeMs` are runtime-generated numbers.

## **State effects**

Construction creates or retains:

```txt
one raw AsyncLocalStorage
one RedisMetrics registry
  ├─ one counter Map
  ├─ one gauge Map
  └─ one histogram Map
one FlightRecorder
  └─ backing array with logical length 512
```

It does not:

* Open a Redis socket.
* Create a health reporter.
* Start a scheduled timer.
* Start a worker.
* Register an HTTP endpoint.
* Automatically record any operation.

## **Cleanup**

No external-resource cleanup is required.

Optional retained-state cleanup is:

```js
observability.metrics.reset();
observability.flight.clear();
```

## **Limitations**

* `RedisHealth` is not part of this facade.
* Creating the object does not automatically instrument arbitrary code.
* The facade has no aggregate `reset()`, `close()`, or `destroy()` method.
* The default flight capacity limits event count, not event-data size.

---

# **4. Recipe 2 — Inject Caller-Owned Components**

## **Scenario**

Use a caller-owned `AsyncLocalStorage`, metric registry, and flight recorder so several application objects can share the same state.

## **Prerequisites**

* The `context` value must be an actual `AsyncLocalStorage` instance.
* The metric and flight values must be actual `RedisMetrics` and `FlightRecorder` instances.
* Duck-typed substitutes do not satisfy the constructor’s `instanceof` checks.

## **Code**

```js
import {
  AsyncLocalStorage,
} from 'node:async_hooks';

import {
  FlightRecorder,
  RedisMetrics,
  RedisObservability,
} from 'rawnode-redis/observability';

const context =
  new AsyncLocalStorage();

const metrics =
  new RedisMetrics({
    prefix: 'orders_redis',
    maxSeries: 256,
  });

const flight =
  new FlightRecorder({
    limit: 100,
  });

const observability =
  new RedisObservability({
    context,
    metrics,
    flight,
  });

metrics.inc('operations_total');

flight.record(
  'application:started',
  {
    component: 'orders',
  },
);

console.log({
  sameContext:
    observability.context === context,

  sameMetrics:
    observability.metrics === metrics,

  sameFlight:
    observability.flight === flight,

  snapshot:
    observability.snapshot(),
});
```

## **Return shape**

The identity fields are:

```js
{
  sameContext: true,
  sameMetrics: true,
  sameFlight: true,
}
```

The snapshot contains:

```js
{
  metrics: {
    prefix: 'orders_redis',
    counters: [
      {
        name:
          'orders_redis_operations_total',
        labels: {},
        value: 1,
      },
    ],
    // Other metrics snapshot fields...
  },

  flight: {
    enabled: true,
    limit: 100,
    size: 1,
    sequence: 1,
    recent: [
      {
        sequence: 1,
        type: 'application:started',
        at: Number,
        data: {
          component: 'orders',
        },
      },
    ],
  },

  context: null,
}
```

## **State effects**

The facade retains the supplied objects by reference.

Updating `metrics` directly changes what the facade sees:

```js
metrics.inc('operations_total');

console.log(
  observability
    .metrics
    .snapshot()
    .counters[0]
    .value,
);
// 2
```

## **Cleanup**

The caller that created the components remains responsible for their retained state:

```js
metrics.reset();
flight.clear();
```

There is no facade operation that disables or releases the injected `AsyncLocalStorage`.

## **Limitations**

* The facade does not clone the components.
* It does not record whether an instance is shared or exclusively owned.
* It does not clear injected components when the facade becomes unreachable.
* Post-construction replacement of `context`, `metrics`, or `flight` has no validation or ownership-transfer contract.

---

# **5. Recipe 3 — Run Work with Raw Facade Context**

## **Scenario**

Associate a request or operation object with an asynchronous execution path and inspect it through `current()`.

## **Prerequisites**

* Use a plain object for predictable context semantics.
* Understand that the supplied truthy context object is stored directly.

## **Code**

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability =
  new RedisObservability();

const sourceContext = {
  requestId: 'req-42',
  operation: 'cache-read',
};

const result =
  await observability.run(
    sourceContext,
    async () => {
      await Promise.resolve();

      return {
        sameReference:
          observability.current() ===
          sourceContext,

        current:
          observability.current(),
      };
    },
  );

console.log(result);

console.log(
  observability.current(),
);
```

## **Return shape**

Inside the callback:

```js
{
  sameReference: true,

  current: {
    requestId: 'req-42',
    operation: 'cache-read',
  },
}
```

Outside the completed scope:

```js
null
```

`run()` returns the callback’s result directly. When the callback returns a Promise, `run()` returns that Promise.

## **State effects**

The raw `AsyncLocalStorage` store is active during the callback and its associated asynchronous execution path.

This recipe does not mutate:

* Metrics.
* Flight history.
* Health state.

## **Cleanup**

No explicit cleanup method is required for a bounded `run()` call.

Application code should still release any separately retained reference to `sourceContext` when it is no longer needed.

## **Limitations**

* Parent context is not merged into a nested `run()`.
* The context object is not cloned.
* The context object is not frozen.
* Mutating `observability.current()` mutates `sourceContext`.
* Async propagation and restoration are external Node.js `AsyncLocalStorage` behavior.

---

# **6. Recipe 4 — Merge Parent and Child Context with `RedisContext.run()`**

## **Scenario**

Retain parent request metadata while adding or replacing fields for a nested operation.

## **Prerequisites**

* Use `RedisContext`, not `RedisObservability.run()`, when shallow parent merging is required.
* The resulting top-level store is frozen.
* Nested values are not deep-frozen.

## **Code**

```js
import {
  RedisContext,
} from 'rawnode-redis/observability';

const context =
  new RedisContext();

const result =
  context.run(
    {
      requestId: 'req-42',
      tenantId: 'tenant-a',
      operation: 'request',
    },
    () => {
      return context.run(
        {
          operation: 'redis-read',
        },
        () => {
          const current =
            context.get();

          return {
            current,
            topLevelFrozen:
              Object.isFrozen(current),
          };
        },
      );
    },
  );

console.log(result);

console.log(context.get());
```

## **Return shape**

```js
{
  current: {
    requestId: 'req-42',
    tenantId: 'tenant-a',
    operation: 'redis-read',
  },

  topLevelFrozen: true,
}
```

After the outer callback ends:

```js
null
```

## **State effects**

The child store is created as if by:

```js
Object.freeze({
  ...parent,
  ...child,
});
```

The child field:

```js
operation: 'redis-read'
```

replaces the parent field with the same key.

The parent store is restored when the child `run()` completes.

## **Cleanup**

No explicit cleanup method is exported.

The bounded callback scopes restore their previous stores through `AsyncLocalStorage.run()` behavior.

## **Limitations**

* Merging is shallow.
* Nested objects remain mutable and retain their original references.
* Supplying `undefined` for a child property overwrites the parent property with `undefined`; it does not delete the key.
* This context is independent of a `RedisObservability` facade’s raw context unless application code coordinates both explicitly.

---

# **7. Recipe 5 — Use `RedisContext.enter()` for a Dedicated Execution Chain**

## **Scenario**

Establish context where no callback boundary is available and the remaining execution chain is intentionally dedicated to that context.

## **Prerequisites**

* Use this only where the execution chain should intentionally retain the entered store.
* Prefer `run()` for request handlers and multiplexed asynchronous work.
* `enter()` has no restoration handle.

## **Code**

```js
import {
  RedisContext,
} from 'rawnode-redis/observability';

const workerContext =
  new RedisContext();

const entered =
  workerContext.enter({
    workerId: 'worker-1',
    component: 'stream-consumer',
  });

console.log({
  entered,
  sameReference:
    workerContext.get() === entered,

  topLevelFrozen:
    Object.isFrozen(entered),
});
```

## **Return shape**

```js
{
  entered: {
    workerId: 'worker-1',
    component: 'stream-consumer',
  },

  sameReference: true,
  topLevelFrozen: true,
}
```

`enter()` returns the exact merged, frozen object supplied to the underlying `enterWith()` call.

## **State effects**

The merged object becomes the active store for the current execution chain according to external Node.js `AsyncLocalStorage.enterWith()` behavior.

A later call on the same context instance merges with the entered store:

```js
workerContext.enter({
  jobId: 'job-7',
});

console.log(
  workerContext.get(),
);
// {
//   workerId: 'worker-1',
//   component: 'stream-consumer',
//   jobId: 'job-7'
// }
```

## **Cleanup**

`RedisContext` exposes no restoration, clear, disable, or close method.

Use `run()` instead when a bounded scope and automatic restoration are required.

## **Limitations**

* Misuse can associate later work with an unintended request, job, or tenant.
* The entered top-level object is frozen, but nested objects remain mutable.
* The method is not a substitute for an application authentication or tenant-isolation boundary.
* Exact propagation is external Node.js behavior.

---

# **8. Recipe 6 — Bind a Deferred Callback to Captured Context**

## **Scenario**

Create a callback while one context is active and invoke it later while preserving captured correlation fields.

## **Prerequisites**

* `bind()` captures its default context when `bind()` is called.
* Invocation-time context is merged first.
* Captured context is merged second and therefore wins conflicting keys.

## **Code**

```js
import {
  RedisContext,
} from 'rawnode-redis/observability';

const context =
  new RedisContext();

let boundHandler;

context.run(
  {
    requestId: 'req-captured',
    source: 'captured',
  },
  () => {
    boundHandler =
      context.bind(
        (value) => {
          return {
            value,
            context:
              context.get(),
          };
        },
      );
  },
);

const result =
  context.run(
    {
      tenantId: 'tenant-a',
      source: 'invocation',
    },
    () => {
      return boundHandler(42);
    },
  );

console.log(result);
```

## **Return shape**

```js
{
  value: 42,

  context: {
    tenantId: 'tenant-a',
    source: 'captured',
    requestId: 'req-captured',
  },
}
```

Property order is ordinary JavaScript object-property behavior; the source-defined semantic guarantee is that captured values overwrite conflicting invocation-time values.

## **State effects**

Calling `bind()` allocates one wrapper function.

Each wrapper invocation:

1. Reads the invocation-time parent.
2. Merges the captured context over it.
3. Freezes the new top-level object.
4. Calls the original function.
5. Returns the original function’s result.

## **Cleanup**

Release the wrapper from application registries when it is no longer required:

```js
boundHandler = null;
```

The class exposes no `unbind()` or disposer method.

## **Limitations**

* Captured context can remain reachable for as long as the wrapper remains reachable.
* Nested captured values remain mutable.
* The wrapper forwards arguments but does not preserve an arbitrary invocation receiver for an unbound object method.
* Bind object methods explicitly when `this` matters:

```js
const bound =
  context.bind(
    object.method.bind(object),
  );
```

---

# **9. Recipe 7 — Increment a Counter with Normalized Labels**

## **Scenario**

Count successful command-like operations using a stable, bounded label set.

## **Prerequisites**

* Metric names and label keys are sanitized.
* Retained label values are converted to strings.
* `undefined`, `null`, and empty-string label values are omitted.
* `inc(name, labelsObject)` is a supported one-unit shorthand.

## **Code**

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics =
  new RedisMetrics({
    prefix: 'checkout.redis',
    maxSeries: 256,
  });

const first =
  metrics.inc(
    'commands-total',
    {
      'redis.command': 'GET',
      outcome: 'resolved',
      omitted: '',
    },
  );

const second =
  metrics.inc(
    'commands.total',
    1,
    {
      outcome: 'resolved',
      'redis.command': 'GET',
    },
  );

const snapshot =
  metrics.snapshot();

console.log({
  first,
  second,
  counters:
    snapshot.counters,
});
```

## **Return shape**

```js
{
  first: 1,
  second: 2,

  counters: [
    {
      name:
        'checkout_redis_commands_total',

      labels: {
        outcome: 'resolved',
        redis_command: 'GET',
      },

      value: 2,
    },
  ],
}
```

Both supplied metric names normalize to the same name:

```txt
commands-total
commands.total
        │
        ▼
commands_total
```

The label key:

```txt
redis.command
```

normalizes to:

```txt
redis_command
```

The empty-string `omitted` value is removed.

## **State effects**

One counter series is admitted into the counter Map.

Both calls update the same series because their normalized names and label sets are identical.

## **Cleanup**

```js
metrics.reset();
```

## **Limitations**

* Negative increments are accepted; counter monotonicity is not enforced.
* Fractional increments are accepted.
* A nonnumeric value generally becomes zero through `Number(value) || 0`.
* Name and label-key normalization is lossy; distinct spellings can collide.
* Dynamic request IDs or user IDs can consume series capacity rapidly.

---

# **10. Recipe 8 — Set and Adjust Gauges**

## **Scenario**

Track an authoritative queue depth and then adjust it as work leaves the queue.

## **Prerequisites**

* Use `set()` when replacing an authoritative current value.
* Use `add()` when applying a relative delta.
* `set()` and `add()` use the same gauge Map.

## **Code**

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics =
  new RedisMetrics();

const setResult =
  metrics.set(
    'pending_commands',
    10,
    {
      queue: 'main',
    },
  );

const addResult =
  metrics.add(
    'pending_commands',
    -3,
    {
      queue: 'main',
    },
  );

const snapshot =
  metrics.snapshot();

console.log({
  setResult,
  addResult,
  gauges:
    snapshot.gauges,
});
```

## **Return shape**

```js
{
  setResult: 10,
  addResult: 7,

  gauges: [
    {
      name:
        'rawnode_redis_pending_commands',

      labels: {
        queue: 'main',
      },

      value: 7,
    },
  ],
}
```

## **State effects**

The first call creates or replaces the gauge with value `10`.

The second call retrieves that gauge and applies:

```txt
10 + (-3) = 7
```

## **Supported alternate `set()` order**

The source also supports:

```js
metrics.set(
  'pending_commands',
  {
    queue: 'main',
  },
  10,
);
```

This overload is selected only when:

```txt
second argument is a truthy object
third argument is defined
third argument is not an object
```

The standard value-then-labels form is less ambiguous.

## **Cleanup**

```js
metrics.reset();
```

## **Limitations**

* `add()` has no labels-only shorthand.
* Gauges can become negative.
* `set(name, labelsObject)` is not a labels-only form; a normal plain object in the value position generally becomes numeric zero.
* Disabled `set()` returns its coerced value even though no gauge is stored.
* A return value alone is not proof that a new series was admitted.

---

# **11. Recipe 9 — Observe a Histogram with Default Buckets**

## **Scenario**

Record one operation-duration observation using the component’s default finite boundaries.

## **Prerequisites**

* `observe()` itself is unit-agnostic.
* In this recipe, the caller chooses seconds as the measurement unit.
* `DEFAULT_BUCKETS` is used internally when no custom bucket list is supplied.

## **Code**

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics =
  new RedisMetrics();

const returnValue =
  metrics.observe(
    'operation_duration_seconds',
    0.025,
    {
      operation: 'lookup',
    },
  );

const [histogram] =
  metrics
    .snapshot()
    .histograms;

console.log({
  returnValue,
  histogram,
});
```

## **Return shape**

`observe()` returns:

```js
undefined
```

The histogram entry is:

```js
{
  name:
    'rawnode_redis_operation_duration_seconds',

  labels: {
    operation: 'lookup',
  },

  buckets: [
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
  ],

  counts: [
    0,
    0,
    0,
    0,
    0,
    1,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
  ],

  sum: 0.025,
  count: 1,
}
```

The count at index `5` is incremented because:

```txt
0.025 <= 0.025
```

and that is the first matching boundary.

## **State effects**

One histogram series is admitted.

The registry retains:

```txt
14 finite boundaries
15 per-bucket/overflow counts
sum
total observation count
```

## **Cleanup**

```js
metrics.reset();
```

## **Limitations**

* The histogram does not infer units from its name.
* Negative values are accepted and normally enter the first matching bucket.
* Nonnumeric values become zero through `Number(value) || 0`.
* The stored counts are per-bucket assignments, not cumulative Prometheus counts.
* The Prometheus formatter converts them to cumulative bucket samples later.

---

# **12. Recipe 10 — Use Custom Histogram Buckets**

## **Scenario**

Create a histogram with application-selected boundaries, then demonstrate that later calls reuse the original layout.

## **Prerequisites**

* Custom buckets are converted to numbers.
* Non-finite values are removed.
* Remaining values are sorted ascending.
* The layout is established only when the series is first created.

## **Code**

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics =
  new RedisMetrics();

metrics.observe(
  'latency',
  0.75,
  {
    operation: 'GET',
  },
  [
    1,
    0.1,
    Infinity,
    0.5,
  ],
);

// This later bucket argument is ignored for
// the already-created series.
metrics.observe(
  'latency',
  5,
  {
    operation: 'GET',
  },
  [
    10,
  ],
);

const [histogram] =
  metrics
    .snapshot()
    .histograms;

console.log(histogram);
```

## **Return shape**

Both `observe()` calls return:

```js
undefined
```

The resulting histogram is:

```js
{
  name:
    'rawnode_redis_latency',

  labels: {
    operation: 'GET',
  },

  buckets: [
    0.1,
    0.5,
    1,
  ],

  counts: [
    0,
    0,
    1,
    1,
  ],

  sum: 5.75,
  count: 2,
}
```

The first observation, `0.75`, enters the `1` boundary.

The second observation, `5`, enters the overflow position because the original layout remains:

```txt
0.1, 0.5, 1
```

## **State effects**

The first call allocates the boundary and count arrays.

The second call mutates those existing arrays and does not rebuild the layout.

## **Cleanup**

```js
metrics.reset();
```

## **Limitations**

* Duplicate boundaries are not removed.
* An empty or entirely non-finite bucket list creates only the overflow count position.
* Changing a supplied bucket list later does not migrate an existing series.
* Use a different normalized series identity or reset the registry before recreating a layout.

---

# **13. Recipe 11 — Time an Operation with `startTimer()`**

## **Scenario**

Measure elapsed wall-clock duration through `performance.now()` and record the result in seconds.

## **Prerequisites**

* `startTimer()` returns a closure.
* The closure records an observation when invoked.
* Extra labels replace conflicting base labels.

## **Code**

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics =
  new RedisMetrics();

const stopTimer =
  metrics.startTimer(
    'operation_duration_seconds',
    {
      operation: 'lookup',
      outcome: 'started',
    },
  );

await Promise.resolve();

const seconds =
  stopTimer({
    outcome: 'resolved',
  });

const [histogram] =
  metrics
    .snapshot()
    .histograms;

console.log({
  seconds,
  labels:
    histogram.labels,

  count:
    histogram.count,

  sumEqualsReturnedSeconds:
    histogram.sum === seconds,
});
```

## **Return shape**

```js
{
  seconds:
    Number,

  labels: {
    operation: 'lookup',
    outcome: 'resolved',
  },

  count: 1,

  sumEqualsReturnedSeconds:
    true,
}
```

The returned number is elapsed seconds:

```js
(
  performance.now() -
  started
) / 1000
```

## **State effects**

Invoking the returned closure creates or updates one histogram series.

The extra label:

```js
{
  outcome: 'resolved',
}
```

overwrites the base value:

```js
{
  outcome: 'started',
}
```

## **Cleanup**

After the closure is no longer needed, release application references to it.

Reset retained metric state when required:

```js
metrics.reset();
```

## **Limitations**

* The closure has no cancellation or disposer method.
* It can be invoked more than once; each invocation records another observation measured from the same original start time.
* The method does not schedule a Node.js timer.
* Disabled metrics still allow the closure to calculate and return elapsed seconds, though the observation is not retained.

---

# **14. Recipe 12 — Record and Filter Recent Flight Events**

## **Scenario**

Retain a bounded diagnostic trail and query only recent error records.

## **Prerequisites**

* Event data should be compact and contain no secrets.
* Filtering predicates execute synchronously.
* Results are newest-first.

## **Code**

```js
import {
  FlightRecorder,
} from 'rawnode-redis/observability';

const flight =
  new FlightRecorder({
    limit: 5,
  });

const started =
  flight.record(
    'command:start',
    {
      command: 'GET',
    },
  );

flight.record(
  'command:error',
  {
    command: 'SET',
  },
);

flight.record(
  'command:error',
  {
    command: 'GET',
  },
);

const errors =
  flight.recent(
    2,
    (event) =>
      event.type ===
      'command:error',
  );

console.log({
  startedIsFrozen:
    Object.isFrozen(started),

  commands:
    errors.map(
      (event) =>
        event.data.command,
    ),

  snapshot:
    flight.snapshot(),
});
```

## **Return shape**

```js
{
  startedIsFrozen: true,

  commands: [
    'GET',
    'SET',
  ],

  snapshot: {
    enabled: true,
    limit: 5,
    size: 3,
    sequence: 3,

    recent: [
      {
        sequence: 3,
        type: 'command:error',
        at: Number,
        data: {
          command: 'GET',
        },
      },
      {
        sequence: 2,
        type: 'command:error',
        at: Number,
        data: {
          command: 'SET',
        },
      },
      {
        sequence: 1,
        type: 'command:start',
        at: Number,
        data: {
          command: 'GET',
        },
      },
    ],
  },
}
```

## **State effects**

Three events are retained.

The event wrapper is shallow-frozen.

The `data` object is retained by reference and is not frozen or cloned.

## **Cleanup**

```js
flight.clear();
```

## **Limitations**

* Predicate exceptions propagate synchronously.
* `recent()` returns a new array but reuses retained event objects.
* Mutating an event’s nested `data` can alter what later retrievals expose.
* `recent(0)` returns up to the entire retained size when the recorder is nonempty.
* The limit bounds record count, not event-data bytes.

---

# **15. Recipe 13 — Reset Metrics and Clear Flight History Independently**

## **Scenario**

Begin a new measurement window while proving that metric reset and flight clear have different state effects.

## **Prerequisites**

* `RedisMetrics.reset()` clears all three metric Maps.
* `FlightRecorder.clear()` preserves record sequence.

## **Code**

```js
import {
  FlightRecorder,
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics =
  new RedisMetrics();

const flight =
  new FlightRecorder({
    limit: 3,
  });

metrics.inc(
  'operations_total',
);

flight.record('first');
flight.record('second');

const before = {
  metrics:
    metrics.snapshot(),

  flight:
    flight.snapshot(),
};

metrics.reset();
flight.clear();

const cleared = {
  metrics:
    metrics.snapshot(),

  flight:
    flight.snapshot(),
};

const next =
  flight.record(
    'after-clear',
  );

console.log({
  before,
  cleared,
  next,
});
```

## **Return and state shape**

Before cleanup:

```js
{
  metrics: {
    counters: [
      {
        name:
          'rawnode_redis_operations_total',
        labels: {},
        value: 1,
      },
    ],
    // Other fields...
  },

  flight: {
    size: 2,
    sequence: 2,
    // Other fields...
  },
}
```

Immediately after cleanup:

```js
{
  metrics: {
    droppedSeries: 0,
    counters: [],
    gauges: [],
    histograms: [],
    // enabled and prefix preserved
  },

  flight: {
    enabled: true,
    limit: 3,
    size: 0,
    sequence: 2,
    recent: [],
  },
}
```

The next event has:

```js
{
  sequence: 3,
  type: 'after-clear',
  at: Number,
  data: null,
}
```

## **State effects**

`metrics.reset()`:

```txt
clears counters
clears gauges
clears histograms
sets droppedSeries to 0
replaces createdAt
preserves enabled, prefix, maxSeries, and Map identities
```

`flight.clear()`:

```txt
replaces the backing array
sets cursor to 0
sets size to 0
preserves enabled, limit, and sequence
```

## **Cleanup**

After inspecting the final event:

```js
flight.clear();
```

## **Limitations**

* Older metric snapshots remain independent objects after reset.
* Older flight arrays retain their event references after clear.
* Neither operation is secure memory erasure.
* No facade-wide reset operation exists.

---

# **16. Recipe 14 — Generate Prometheus Text**

## **Scenario**

Convert a metric snapshot into a complete text string.

## **Prerequisites**

* The formatter is synchronous.
* The input snapshot should have the expected counter, gauge, and histogram arrays.
* The normal `RedisMetrics.snapshot()` path supplies the expected shape.

## **Code**

```js
import {
  formatPrometheus,
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics =
  new RedisMetrics();

metrics.inc(
  'operations_total',
  1,
  {
    outcome: 'resolved',
  },
);

metrics.set(
  'pending_commands',
  3,
);

const text =
  formatPrometheus(
    metrics.snapshot(),
  );

console.log(text);
```

## **Exact return value**

```txt
# TYPE rawnode_redis_operations_total counter
rawnode_redis_operations_total{outcome="resolved"} 1
# TYPE rawnode_redis_pending_commands gauge
rawnode_redis_pending_commands 3
```

The actual JavaScript string includes a final newline:

```js
text.endsWith('\n');
// true
```

Its exact value is equivalent to:

```js
'# TYPE rawnode_redis_operations_total counter\n' +
'rawnode_redis_operations_total{outcome="resolved"} 1\n' +
'# TYPE rawnode_redis_pending_commands gauge\n' +
'rawnode_redis_pending_commands 3\n'
```

## **State effects**

Formatting does not mutate or reset the registry.

It allocates:

* A local line array.
* Formatted sample strings.
* One complete output string.

## **Cleanup**

```js
metrics.reset();
```

The returned string requires no cleanup.

## **Limitations**

* No HTTP endpoint is created.
* No `# HELP` lines are emitted.
* No timestamps or exemplars are emitted.
* A truthy empty snapshot returns `'\n'`.
* Multiple entries sharing one metric name each receive another `# TYPE` declaration.
* Metric names and label keys in a directly constructed snapshot are trusted rather than validated.
* Label escaping is not sensitive-data redaction.

---

# **17. Recipe 15 — Enforce and Observe a `maxSeries` Budget**

## **Scenario**

Bound the number of admitted metric entries and inspect rejected new-series attempts.

## **Prerequisites**

* The minimum finite effective threshold is `32`.
* The budget is shared by counters, gauges, and histograms.
* Existing series remain updateable after the budget is full.

## **Code**

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics =
  new RedisMetrics({
    maxSeries: 32,
  });

const returns = [];

for (
  let index = 0;
  index < 34;
  index++
) {
  returns.push(
    metrics.inc(
      'requests_total',
      1,
      {
        route:
          `/route-${index}`,
      },
    ),
  );
}

const afterAdmissions =
  metrics.snapshot();

const existingResult =
  metrics.inc(
    'requests_total',
    1,
    {
      route: '/route-0',
    },
  );

const final =
  metrics.snapshot();

console.log({
  lastThreeReturns:
    returns.slice(-3),

  admitted:
    afterAdmissions
      .counters
      .length,

  droppedAttempts:
    afterAdmissions
      .droppedSeries,

  existingResult,

  finalDroppedAttempts:
    final.droppedSeries,
});
```

## **Return shape**

```js
{
  lastThreeReturns: [
    1,
    0,
    0,
  ],

  admitted: 32,
  droppedAttempts: 2,

  existingResult: 2,

  finalDroppedAttempts: 2,
}
```

The final three admission attempts correspond to:

```txt
32nd identity → admitted, returns 1
33rd identity → denied, returns 0
34th identity → denied, returns 0
```

Updating `/route-0` remains admitted because the series already exists.

## **State effects**

The registry retains 32 counter entries.

Each denied new identity increments:

```js
droppedSeries
```

The denied identities are not stored.

## **Cleanup**

```js
metrics.reset();
```

## **Limitations**

* `droppedSeries` counts rejected attempts, not unique identities.
* `maxSeries: 0` falls back to `4096`; it does not disable metrics.
* A negative finite value is clamped to `32`.
* A truthy nonnumeric value can produce `NaN`, making the admission comparison ineffective.
* `Infinity` provides no finite bound.
* The threshold constrains entry count, not label length or histogram bucket size.

---

# **18. Recipe 16 — Build Local Health Reports**

## **Scenario**

Project liveness, readiness, dependency availability, and pressure from a controlled client-like object.

## **Prerequisites**

The client-like object should provide synchronous forms of the fields and methods read by `RedisHealth`:

```txt
_destroyed
isReady()
connection.health()
connection.snapshot()
connection.endpoint()
capabilities()
pendingQueue.length
pendingQueue.tombstoneStats()
options
```

Missing members use source-defined fallbacks, but present non-functions can throw.

## **Code**

```js
import {
  RedisHealth,
} from 'rawnode-redis/observability';

const client = {
  _destroyed: false,

  isReady() {
    return true;
  },

  connection: {
    health() {
      return {
        status:
          'backpressure',

        ready: true,
      };
    },

    snapshot() {
      return {
        offlineQueueLength: 3,
        offlineQueueBytes: 500,
        needDrain: true,
      };
    },

    endpoint() {
      return {
        host: '127.0.0.1',
        port: 6379,
      };
    },
  },

  pendingQueue: {
    length: 80,

    tombstoneStats() {
      return {
        count: 2,
        oldestAgeMs: 2_500,
      };
    },
  },

  options: {
    health: {
      maxPendingCommands: 100,
    },

    maxOfflineQueueBytes:
      1_000,

    timeouts: {
      maxTombstones: 10,
    },
  },

  capabilities() {
    return {
      standalone: true,
      protocol: 2,
    };
  },
};

const health =
  new RedisHealth(client);

const snapshot =
  health.snapshot();

console.log(snapshot);
```

## **Return shape**

```js
{
  liveness: {
    status: 'up',
    alive: true,
    checkedAt: Number,
  },

  readiness: {
    status: 'ready',
    ready: true,

    connection: {
      status: 'backpressure',
      ready: true,
    },

    pressure: {
      status: 'high',

      pending: 80,
      pendingRatio: 0.8,

      offlineQueueLength: 3,
      offlineQueueBytes: 500,
      offlineRatio: 0.5,

      backpressure: true,

      tombstones: 2,
      oldestTombstoneAgeMs: 2500,
      tombstoneRatio: 0.2,
    },

    checkedAt: Number,
  },

  dependency: {
    status: 'available',
    available: true,

    endpoint: {
      host: '127.0.0.1',
      port: 6379,
    },

    capabilities: {
      standalone: true,
      protocol: 2,
    },

    checkedAt: Number,
  },

  pressure: {
    status: 'high',

    pending: 80,
    pendingRatio: 0.8,

    offlineQueueLength: 3,
    offlineQueueBytes: 500,
    offlineRatio: 0.5,

    backpressure: true,

    tombstones: 2,
    oldestTombstoneAgeMs: 2500,
    tombstoneRatio: 0.2,
  },
}
```

The maximum calculated ratio is:

```txt
max(0.8, 0.5, 0.2) = 0.8
```

which maps to:

```txt
high
```

`high` does not block readiness. Only `critical` does.

## **State effects**

No health history is retained.

Every call creates a fresh report from the current client-like state.

## **Cleanup**

None.

`RedisHealth` owns no socket or polling timer.

Release the health object when it should no longer retain its client reference.

## **Limitations**

* No Redis `PING` is sent.
* Liveness checks only whether `_destroyed === true`.
* The constructor’s `options` argument is stored but is not read by current health methods.
* Backpressure is reported but does not directly affect the pressure status.
* Offline queue length and tombstone age are informational rather than status-driving fields.
* `snapshot()` calculates pressure inside readiness and again for the top-level pressure field.

---

# **19. Recipe 17 — Build a Manual Observed Operation Wrapper**

## **Scenario**

Instrument arbitrary application work with:

* Raw async context.
* A counter.
* An in-flight gauge.
* An elapsed-time histogram.
* Start and completion records.

The wrapper does not assume that the work is a RawNode Redis client operation.

## **Prerequisites**

* The handler must be a function returning a value or Promise.
* Metric labels should use bounded value sets.
* Do not place full request objects or secrets in context or flight payloads.

## **Code**

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability =
  new RedisObservability({
    prefix: 'manual_redis',
    maxSeries: 128,
    limit: 64,
  });

async function observeCommand(
  {
    requestId,
    command,
  },
  handler,
) {
  return observability.run(
    {
      requestId,
      command,
    },
    async () => {
      const stopTimer =
        observability
          .metrics
          .startTimer(
            'command_duration_seconds',
            {
              command,
            },
          );

      observability.metrics.add(
        'in_flight_commands',
        1,
        {
          command,
        },
      );

      observability.record(
        'command:start',
        {
          command,
        },
      );

      let outcome =
        'rejected';

      try {
        const result =
          await handler();

        outcome =
          'resolved';

        observability.metrics.inc(
          'commands_total',
          1,
          {
            command,
            outcome,
          },
        );

        observability.record(
          'command:complete',
          {
            command,
            outcome,
          },
        );

        return result;
      } catch (error) {
        observability.metrics.inc(
          'commands_total',
          1,
          {
            command,
            outcome,
          },
        );

        observability.record(
          'command:complete',
          {
            command,
            outcome,
            errorCode:
              error?.code ||
              'ERROR',
          },
        );

        throw error;
      } finally {
        observability.metrics.add(
          'in_flight_commands',
          -1,
          {
            command,
          },
        );

        stopTimer({
          outcome,
        });
      }
    },
  );
}

const result =
  await observeCommand(
    {
      requestId: 'req-42',
      command: 'GET',
    },
    async () => {
      return {
        value: 'ok',
      };
    },
  );

const snapshot =
  observability.snapshot();

console.log({
  result,
  snapshot,
});
```

## **Return shape**

The wrapper returns the handler’s value unchanged:

```js
{
  value: 'ok',
}
```

Outside the completed context scope:

```js
snapshot.context === null;
```

The metric snapshot contains:

```txt
manual_redis_commands_total
  labels:
    command="GET"
    outcome="resolved"
  value: 1

manual_redis_in_flight_commands
  labels:
    command="GET"
  value: 0

manual_redis_command_duration_seconds
  labels:
    command="GET"
    outcome="resolved"
  count: 1
```

The flight history contains, newest-first:

```txt
command:complete
command:start
```

Each record’s `data.context` contains the active context reference:

```js
{
  requestId: 'req-42',
  command: 'GET',
}
```

## **State effects**

On success:

```txt
in-flight gauge: +1, then -1
commands counter: +1
duration histogram: one observation
flight history: two records
```

On failure:

```txt
commands counter with outcome="rejected": +1
completion record includes errorCode
original error is rethrown
in-flight gauge still decrements
duration is still observed
```

## **Redis request/reply separation**

| Layer                       | Behavior                                                        |
| --------------------------- | --------------------------------------------------------------- |
| Observability wrapper sends | Nothing                                                         |
| Redis normally replies      | Determined by the supplied handler, when it performs Redis work |
| Wrapper exposes             | The handler’s result unchanged, or the original rejection       |

## **Cleanup**

```js
observability.metrics.reset();
observability.flight.clear();
```

## **Limitations**

* This is explicit manual instrumentation.
* The wrapper does not discover commands automatically.
* It does not send a Redis command by itself.
* The caller defines metric names, labels, timing boundaries, and error classification.
* Context is retained by reference in the flight records.
* A handler using the current `RawNodeRedis` client may also trigger the client’s separate built-in observability calls.

---

# **20. Recipe 18 — Expose Metrics Through an Application-Owned HTTP Route**

## **Scenario**

Serve `RedisObservability.prometheus()` through a small Node.js HTTP server while keeping network ownership and access control outside the observability subsystem.

## **Prerequisites**

* `METRICS_TOKEN` must be supplied by the deployment environment.
* This example binds only to `127.0.0.1`.
* The application remains responsible for its complete authentication, authorization, TLS, proxy, and network policy.

## **Code**

```js
import {
  Buffer,
} from 'node:buffer';

import {
  createServer,
} from 'node:http';

import {
  RedisObservability,
} from 'rawnode-redis/observability';

const metricsToken =
  process.env.METRICS_TOKEN;

if (!metricsToken) {
  throw new Error(
    'METRICS_TOKEN is required.',
  );
}

const observability =
  new RedisObservability({
    prefix: 'checkout_redis',
    maxSeries: 256,
    limit: 64,
  });

// Example application-owned metric update.
observability.metrics.inc(
  'service_starts_total',
);

const server =
  createServer(
    (request, response) => {
      if (
        request.method !== 'GET' ||
        request.url !== '/metrics'
      ) {
        response.writeHead(
          404,
          {
            'content-type':
              'text/plain; charset=utf-8',
          },
        );

        response.end(
          'Not Found\n',
        );

        return;
      }

      const expected =
        `Bearer ${metricsToken}`;

      if (
        request.headers
          .authorization !==
        expected
      ) {
        response.writeHead(
          401,
          {
            'content-type':
              'text/plain; charset=utf-8',

            'cache-control':
              'no-store',
          },
        );

        response.end(
          'Unauthorized\n',
        );

        return;
      }

      const body =
        observability
          .prometheus();

      response.writeHead(
        200,
        {
          'content-type':
            'text/plain; version=0.0.4; charset=utf-8',

          'cache-control':
            'no-store',

          'content-length':
            Buffer.byteLength(body),
        },
      );

      response.end(body);
    },
  );

await new Promise(
  (resolve, reject) => {
    const onError =
      (error) => {
        reject(error);
      };

    server.once(
      'error',
      onError,
    );

    server.listen(
      9464,
      '127.0.0.1',
      () => {
        server.off(
          'error',
          onError,
        );

        resolve();
      },
    );
  },
);

console.log(
  'Metrics server is listening on 127.0.0.1:9464',
);

async function closeMetricsServer() {
  await new Promise(
    (resolve, reject) => {
      server.close(
        (error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        },
      );
    },
  );

  observability
    .metrics
    .reset();

  observability
    .flight
    .clear();
}

export {
  observability,
  closeMetricsServer,
};
```

## **HTTP return behavior**

A valid authenticated request to:

```txt
GET /metrics
```

returns:

```txt
HTTP status: 200
Body type: text string
Body terminator: final newline
```

The initial body includes:

```txt
# TYPE checkout_redis_service_starts_total counter
checkout_redis_service_starts_total 1
```

An invalid token returns:

```txt
HTTP status: 401
Body: Unauthorized
```

An unmatched method or path returns:

```txt
HTTP status: 404
Body: Not Found
```

## **State effects**

A scrape:

* Creates a fresh metric snapshot.
* Formats a complete string.
* Does not reset metric state.
* Does not mutate flight history.
* Does not contact Redis.

The Node.js server—not RawNode Redis Observability—owns the listening socket.

## **Cleanup**

Invoke:

```js
await closeMetricsServer();
```

during the application’s shutdown path.

That function:

1. Closes the application-owned HTTP server.
2. Resets retained metrics.
3. Clears retained flight history.

## **Limitations**

* `RedisObservability` does not create this endpoint automatically.
* The example’s token comparison is application code, not an observability feature.
* The server is plaintext HTTP; TLS is not configured here.
* The route formats the complete registry synchronously for every request.
* No response cache, pagination, streaming, compression, or output-size limit is implemented.
* Metric labels remain visible to every authorized reader.
* The formatter provides no general sensitive-data redaction.
* Production deployment policy may place this server behind another application-owned proxy or access-control layer; that behavior is external to the subsystem.

---

# **21. Production Recipe Selection Guide**

| Requirement                                     | Use                                                       |
| ----------------------------------------------- | --------------------------------------------------------- |
| Complete local toolkit                          | `RedisObservability`                                      |
| Custom ownership or shared component state      | Constructor injection                                     |
| Raw context replacement semantics               | `RedisObservability.run()`                                |
| Parent/child context merging                    | `RedisContext.run()`                                      |
| Context without a callback boundary             | `RedisContext.enter()`                                    |
| Deferred callback correlation                   | `RedisContext.bind()`                                     |
| Cumulative occurrence count                     | `RedisMetrics.inc()`                                      |
| Authoritative current value                     | `RedisMetrics.set()`                                      |
| Relative current-value adjustment               | `RedisMetrics.add()`                                      |
| Caller-selected numeric distribution            | `RedisMetrics.observe()`                                  |
| Elapsed seconds                                 | `RedisMetrics.startTimer()`                               |
| Bounded recent diagnostics                      | `FlightRecorder`                                          |
| Metrics state restart                           | `RedisMetrics.reset()`                                    |
| Diagnostic-history removal                      | `FlightRecorder.clear()`                                  |
| Prometheus text body                            | `formatPrometheus()` or `RedisObservability.prometheus()` |
| Local client-state projection                   | `RedisHealth`                                             |
| Arbitrary application-operation instrumentation | Manual wrapper                                            |
| Network exposure                                | Application-owned server                                  |

---

# **22. Cross-Recipe Operational Rules**

## **22.1 Keep metric labels bounded**

Prefer controlled values such as:

```txt
command
outcome
component
queue
operation category
```

Avoid unrestricted values such as:

```txt
request ID
session ID
full Redis key
email address
timestamp
raw error message
access token
```

## **22.2 Keep contexts compact**

A context containing only correlation fields has a different retention profile from one containing a complete request, response, user, or service object.

## **22.3 Keep flight payloads selective**

`FlightRecorder` retains `data` by reference.

Record the fields required for diagnostics rather than entire application objects.

## **22.4 Treat reset and clear as state management**

They are not secure erasure.

Previously returned snapshots, event objects, strings, callbacks, and context references remain valid while application code retains them.

## **22.5 Separate instrumentation from reporting**

Metric updates can occur on operation paths.

Complete snapshots and Prometheus formatting traverse the entire current registry and should be invoked at an intentional reporting cadence.

## **22.6 Treat health as local projection**

`RedisHealth` does not issue `PING` or prove network reachability.

Its output depends on the supplied client-like object’s current local state.

## **22.7 Protect external exposure**

The observability subsystem implements no:

```txt
HTTP authentication
HTTP authorization
TLS termination
network allowlist
tenant filtering
response-size limit
persistent audit delivery
```

Those responsibilities belong to the application and deployment environment.

Reply: “Begin Chapter 16” to continue.
