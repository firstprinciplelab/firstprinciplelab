# **RawNode Redis — Observability Documentation**

## **CHAPTER 16 — Troubleshooting**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/core/connection.js`, `src/redis/dispatch/CommandTicket.js`, `src/redis/dispatch/WireReplyQueue.js`, `src/redis/config/options.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter. 

# **1. Troubleshooting Scope**

RawNode Redis Observability is an in-process toolkit. Most failures in this subsystem originate from one of five categories:

```txt
unexpected async-context scope
configuration coercion
bounded-state admission or retention
reference and snapshot semantics
misinterpreted local health or formatted output
```

The observability components do not:

* Open a Redis connection.
* Send `PING`.
* Scrape a Redis server.
* Register an HTTP endpoint.
* Emit `EventEmitter` events.
* Persist diagnostic history.
* Validate every supplied object or snapshot.
* Apply general redaction.

When troubleshooting, first determine whether the behavior comes from:

```txt
standalone observability components
```

or from:

```txt
the current RawNodeRedis client integration
```

The current `RawNodeRedis` client explicitly updates selected metrics and flight records, but those calls remain separate from the behavior of the standalone classes. 

---

# **2. Recommended Diagnostic Order**

Use this order before changing configuration:

```txt
1. Confirm the exact component instance being inspected.
2. Inspect the component's current snapshot.
3. Confirm whether the component is enabled.
4. Confirm the effective limit or cardinality state.
5. Confirm the exact call signature and overload selected.
6. Confirm whether the value is copied or retained by reference.
7. For health, inspect the individual component ratios.
8. For RawNodeRedis, distinguish native metrics from enterprise metrics.
9. Confirm whether the behavior is an intentional source edge.
10. Change application configuration only after identifying the cause.
```

## **2.1 Minimal facade inspection**

```js
function inspectObservability(
  observability,
) {
  const snapshot =
    observability.snapshot();

  return {
    activeContext:
      snapshot.context,

    metrics: {
      enabled:
        snapshot.metrics.enabled,

      prefix:
        snapshot.metrics.prefix,

      droppedSeries:
        snapshot.metrics
          .droppedSeries,

      counters:
        snapshot.metrics
          .counters.length,

      gauges:
        snapshot.metrics
          .gauges.length,

      histograms:
        snapshot.metrics
          .histograms.length,
    },

    flight: {
      enabled:
        snapshot.flight.enabled,

      limit:
        snapshot.flight.limit,

      size:
        snapshot.flight.size,

      sequence:
        snapshot.flight.sequence,
    },
  };
}
```

This inspection performs no Redis command and changes no component state.

---

# **3. Rapid Triage Matrix**

| Symptom                                                                     | Likely cause                                                                                                                           | How to confirm                                                                              | Fix                                                                                                  |                                                 |                                                                                   |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------- |
| `RedisObservability.current()` returns `null`                               | The call is outside an active `run()` scope, uses another facade instance, or executes on an async path that did not inherit the store | Call `current()` immediately inside the same `run()` callback and compare facade identities | Read the context inside the active callback and use the same facade instance                         |                                                 |                                                                                   |
| Nested `RedisObservability.run()` loses parent fields                       | The facade uses raw `AsyncLocalStorage.run()` and replaces the nested store                                                            | Log `current()` in the outer and nested callbacks                                           | Explicitly merge the current store into the nested context or use `RedisContext.run()`               |                                                 |                                                                                   |
| `RedisContext.run()` throws a function-required `TypeError`                 | The callback is missing or occupies the wrong argument position                                                                        | Inspect the exact error message and call signature                                          | Call `run(context, fn, ...args)` rather than `run(fn)`                                               |                                                 |                                                                                   |
| `RedisContext.bind()` restores an unexpected context                        | The default context was captured when `bind()` ran, then merged over invocation-time context                                           | Log `get()` when binding and when invoking                                                  | Bind inside the intended context or pass the desired context explicitly                              |                                                 |                                                                                   |
| Nested context data changes despite `Object.freeze()`                       | The freeze is shallow                                                                                                                  | Check `Object.isFrozen(context)` and `Object.isFrozen(context.nested)`                      | Use compact primitive fields or independently copy/freeze nested application data                    |                                                 |                                                                                   |
| A flight record is not retained                                             | Recorder is disabled, capacity is zero, or an older record was overwritten                                                             | Inspect `flight.snapshot()`                                                                 | Use a positive integer `limit`/`historyLimit` and ensure `enabled !== false`                         |                                                 |                                                                                   |
| `RedisObservability.record()` returns `undefined`                           | The facade does not return `FlightRecorder.record()`’s result                                                                          | Inspect `observability.flight.recent(1)`                                                    | Treat the facade method as a side-effecting `void` method                                            |                                                 |                                                                                   |
| `recent(0)` returns records                                                 | `Number(0)                                                                                                                             |                                                                                             | this.size` resolves to the current size                                                              | Compare `recent(0)` with `recent()`             | Do not use zero as an empty-result sentinel                                       |
| `clear()` does not reset flight sequence                                    | `clear()` resets items, cursor, and size only                                                                                          | Compare `sequence` before and after clear                                                   | Construct a new `FlightRecorder` when a new sequence domain is required                              |                                                 |                                                                                   |
| A metric mutation returns `0`                                               | Registry disabled, new series denied, value coerced to zero, or the valid result is zero                                               | Inspect `enabled`, `droppedSeries`, and the relevant series array                           | Correct enablement, cardinality, or numeric input; do not use the return alone as write confirmation |                                                 |                                                                                   |
| `droppedSeries` keeps increasing                                            | New normalized series identities are being attempted after the shared budget is full                                                   | Sum all counter, gauge, and histogram entries                                               | Reduce label cardinality, use a larger validated finite limit, or reset the complete registry        |                                                 |                                                                                   |
| `maxSeries: 0` behaves like `4096`                                          | Constructor uses `options.maxSeries                                                                                                    |                                                                                             | 4096`                                                                                                | Inspect the effective property during diagnosis | Use `enabled: false` to disable metrics; validate `maxSeries` before construction |
| Negative `maxSeries` becomes `32`                                           | The value is clamped with `Math.max(32, ...)`                                                                                          | Inspect the effective value                                                                 | Supply a validated integer of at least `32`                                                          |                                                 |                                                                                   |
| Nonnumeric `maxSeries` fails to limit growth                                | A truthy nonnumeric value can produce `NaN`                                                                                            | Check `Number.isNaN(metrics.maxSeries)`                                                     | Validate that the value is a finite integer before construction                                      |                                                 |                                                                                   |
| Labels disappear                                                            | Values are `undefined`, `null`, or `''`, or labels are not an object                                                                   | Inspect the snapshot’s normalized labels                                                    | Supply a plain object and nonempty values; `0` and `false` are retained                              |                                                 |                                                                                   |
| Distinct labels unexpectedly merge                                          | Metric or label-key sanitization produced the same normalized name                                                                     | Compare original names after replacing unsupported characters with `_`                      | Choose source names that remain distinct after sanitization                                          |                                                 |                                                                                   |
| `set(name, labelsObject)` creates an unlabeled zero gauge                   | That two-argument form is not the labels overload                                                                                      | Inspect the resulting gauge labels and value                                                | Use `set(name, value, labels)`                                                                       |                                                 |                                                                                   |
| A counter decreases                                                         | `inc()` accepts negative values                                                                                                        | Inspect call-site deltas and the retained counter                                           | Use nonnegative deltas for monotonic counters; use a gauge for values that rise and fall             |                                                 |                                                                                   |
| Histogram buckets do not change                                             | The first admitted observation fixes the series layout                                                                                 | Inspect the existing histogram’s `buckets` array                                            | Reset the registry or deliberately create another series identity                                    |                                                 |                                                                                   |
| Timer values appear 1,000 times smaller than expected                       | `startTimer()` records seconds, not milliseconds                                                                                       | Inspect the returned number and metric name                                                 | Use seconds-oriented buckets and names for timer-created histograms                                  |                                                 |                                                                                   |
| Prometheus text repeats `# TYPE` lines                                      | Formatting is entry-driven and emits one declaration per snapshot entry                                                                | Count entries sharing the same name                                                         | Accept the current output or use an application-owned formatter                                      |                                                 |                                                                                   |
| Empty metrics output equals `"\n"`                                          | A truthy empty snapshot is formatted with a final newline                                                                              | Check `text === '\n'`                                                                       | Normalize the body in the application when an empty string is required                               |                                                 |                                                                                   |
| No `# HELP` lines appear                                                    | The formatter does not emit them                                                                                                       | Inspect the formatter output                                                                | No built-in setting exists; use an application-owned formatter when needed                           |                                                 |                                                                                   |
| Health reports liveness `up` while disconnected                             | Liveness checks only `_destroyed === true`                                                                                             | Compare liveness, readiness, dependency, and connection status                              | Use readiness or dependency for Redis availability                                                   |                                                 |                                                                                   |
| Readiness is `not_ready` while the client is ready                          | One pressure ratio is `critical`                                                                                                       | Inspect `readiness.pressure`                                                                | Reduce the pressure source or configure the appropriate client-side limit                            |                                                 |                                                                                   |
| Pressure remains `normal` despite high counts                               | Corresponding limits are absent, invalid, or nonpositive                                                                               | Inspect `client.options`, not `RedisHealth.options`                                         | Put effective limits on the client-like object                                                       |                                                 |                                                                                   |
| Endpoint or capabilities are `null`                                         | Optional synchronous methods are absent or return falsy values                                                                         | Inspect `connection.endpoint` and `client.capabilities`                                     | Supply compatible synchronous methods or use the current `RawNodeRedis` client                       |                                                 |                                                                                   |
| Snapshot or Prometheus generation is expensive                              | High cardinality, many histogram buckets, or frequent full-report generation                                                           | Count series, buckets, output bytes, and call duration                                      | Reduce cardinality/buckets and call full-report APIs at a deliberate cadence                         |                                                 |                                                                                   |
| Sensitive values appear in output                                           | No general redaction is performed                                                                                                      | Inspect contexts, labels, payloads, and direct snapshot input                               | Minimize or redact data before it enters the subsystem                                               |                                                 |                                                                                   |
| `client.resetMetrics()` leaves Prometheus values unchanged                  | It resets native client metrics only                                                                                                   | Compare `client.metrics()` native fields with `.enterprise`                                 | Treat the two metric systems separately                                                              |                                                 |                                                                                   |
| `client.diagnostics().clear()` leaves metrics intact                        | It clears only the flight recorder                                                                                                     | Inspect the diagnostics snapshot afterward                                                  | This is intentional; no public aggregate reset is implemented                                        |                                                 |                                                                                   |
| `client.health().readiness` and `client.health().probes.readiness` disagree | The top-level string ignores critical pressure; the probe does not                                                                     | Inspect both fields and `probes.pressure`                                                   | Use the pressure-aware probe for orchestration decisions                                             |                                                 |                                                                                   |

---

# **4. Context Troubleshooting**

# **4.1 `RedisObservability.current()` Returns `null`**

The facade reads:

```js
this.context.getStore() || null;
```

A `null` result means no truthy store is active in the current execution path.

## **Common causes**

### **The call occurs outside `run()`**

```js
const observability =
  new RedisObservability();

console.log(
  observability.current(),
);
// null
```

This is expected.

### **The scope has already completed**

```js
await observability.run(
  {
    requestId: 'req-42',
  },
  async () => {
    console.log(
      observability.current(),
    );
    // { requestId: 'req-42' }
  },
);

console.log(
  observability.current(),
);
// null
```

The store is scoped to the callback’s asynchronous execution path.

### **Another facade instance is being queried**

```js
const first =
  new RedisObservability();

const second =
  new RedisObservability();

first.run(
  {
    requestId: 'req-42',
  },
  () => {
    console.log(
      first.current(),
    );
    // { requestId: 'req-42' }

    console.log(
      second.current(),
    );
    // null
  },
);
```

Each facade creates its own `AsyncLocalStorage` unless the same instance is injected.

## **Corrective pattern**

```js
const result =
  await observability.run(
    {
      requestId: 'req-42',
    },
    async () => {
      const current =
        observability.current();

      return {
        requestId:
          current?.requestId,
      };
    },
  );
```

> ⚠️ **External Node.js behavior**
>
> Propagation through asynchronous resources is implemented by Node.js `AsyncLocalStorage`. RawNode Redis does not independently propagate context across process, worker, or network boundaries.

---

# **4.2 Nested `RedisObservability.run()` Does Not Merge Parent Fields**

The facade delegates directly to:

```js
AsyncLocalStorage.run(
  context || {},
  fn,
);
```

A nested store replaces the active store for the nested callback.

```js
observability.run(
  {
    requestId: 'req-42',
    tenantId: 'tenant-a',
  },
  () => {
    observability.run(
      {
        operation: 'GET',
      },
      () => {
        console.log(
          observability.current(),
        );

        // {
        //   operation: 'GET'
        // }
      },
    );
  },
);
```

## **Fix 1 — Merge explicitly**

```js
observability.run(
  {
    requestId: 'req-42',
    tenantId: 'tenant-a',
  },
  () => {
    const parent =
      observability.current() || {};

    observability.run(
      {
        ...parent,
        operation: 'GET',
      },
      () => {
        console.log(
          observability.current(),
        );

        // {
        //   requestId: 'req-42',
        //   tenantId: 'tenant-a',
        //   operation: 'GET'
        // }
      },
    );
  },
);
```

## **Fix 2 — Use `RedisContext`**

```js
import {
  RedisContext,
} from 'rawnode-redis/observability';

const context =
  new RedisContext();

context.run(
  {
    requestId: 'req-42',
    tenantId: 'tenant-a',
  },
  () => {
    context.run(
      {
        operation: 'GET',
      },
      () => {
        console.log(
          context.get(),
        );
      },
    );
  },
);
```

`RedisContext` shallow-merges parent fields and freezes the new top-level object.

---

# **4.3 `RedisContext.run()` Throws Its Function-Required `TypeError`**

The method requires:

```js
run(context, fn, ...args)
```

This call is invalid:

```js
context.run(() => {
  // ...
});
```

The function occupies the `context` parameter, leaving `fn` as `undefined`.

The exact synchronous error is:

```txt
TypeError:
RedisContext.run(context, fn) requires a function.
```

## **Correct call**

```js
context.run(
  {
    requestId: 'req-42',
  },
  () => {
    // ...
  },
);
```

## **Calling without context fields**

Use an empty object:

```js
context.run(
  {},
  () => {
    // ...
  },
);
```

There is no source-defined `run(fn)` overload.

---

# **4.4 `RedisContext.bind()` Captures an Unexpected Context**

The default parameter:

```js
context = this.get()
```

is evaluated when `bind()` is called.

```js
let bound;

context.run(
  {
    requestId: 'captured',
  },
  () => {
    bound =
      context.bind(
        () => context.get(),
      );
  },
);

const result =
  context.run(
    {
      requestId: 'invocation',
      tenantId: 'tenant-a',
    },
    () => bound(),
  );

console.log(result);
// {
//   requestId: 'captured',
//   tenantId: 'tenant-a'
// }
```

The invocation-time store becomes the parent.

The captured context is merged second and wins matching fields.

## **Confirm the capture point**

```js
let bound;

context.run(
  {
    requestId: 'req-42',
  },
  () => {
    console.log(
      'binding:',
      context.get(),
    );

    bound =
      context.bind(
        () => {
          console.log(
            'invoking:',
            context.get(),
          );
        },
      );
  },
);
```

## **Pass an explicit context**

```js
const bound =
  context.bind(
    handler,
    {
      requestId: 'fixed',
      component: 'cache',
    },
  );
```

An explicit object is retained by reference until invocation. Its top-level properties are copied into a new frozen store each time the wrapper runs.

## **Binding outside an active context**

When `bind()` is called without an active store, its captured default is `null`.

The wrapper later calls:

```js
run({}, fn, ...args)
```

Because `RedisContext.run()` merges with the invocation-time parent, a callback bound outside context can still inherit context active when it is invoked.

---

# **4.5 Nested Data Changes Despite the Frozen Context**

`RedisContext` performs:

```js
Object.freeze({
  ...parent,
  ...context,
});
```

This is a shallow freeze.

```js
const details = {
  state: 'created',
};

context.run(
  {
    details,
  },
  () => {
    console.log(
      Object.isFrozen(
        context.get(),
      ),
    );
    // true

    console.log(
      Object.isFrozen(
        context.get().details,
      ),
    );
    // false

    details.state =
      'changed';
  },
);
```

## **Fix**

Use compact primitive correlation fields:

```js
context.run(
  {
    requestId: 'req-42',
    tenantId: 'tenant-a',
    operation: 'GET',
  },
  handler,
);
```

Where nested data is required, application code can provide an independently copied or frozen value before entering the context.

RawNode Redis does not provide a deep-clone or deep-freeze context option.

---

# **4.6 A Facade Snapshot Has `context: null` After the Operation**

`snapshot()` reads the context active at the moment the method is called.

```js
await observability.run(
  {
    requestId: 'req-42',
  },
  async () => {
    observability.record(
      'operation',
    );
  },
);

const snapshot =
  observability.snapshot();

console.log(
  snapshot.context,
);
// null
```

The record can still contain the context captured when `record()` ran:

```js
console.log(
  snapshot.flight
    .recent[0]
    .data.context,
);
// { requestId: 'req-42' }
```

To include the active context in the top-level snapshot, take it inside the active scope:

```js
let contextualSnapshot;

await observability.run(
  {
    requestId: 'req-42',
  },
  async () => {
    contextualSnapshot =
      observability.snapshot();
  },
);
```

---

# **5. Flight Recorder Troubleshooting**

# **5.1 A Flight Record Is Not Stored**

A recorder is enabled only when both conditions pass:

```txt
options.enabled !== false
limit > 0
```

Inspect:

```js
const report =
  flight.snapshot();

console.log({
  enabled:
    report.enabled,

  limit:
    report.limit,

  size:
    report.size,

  sequence:
    report.sequence,
});
```

## **Common causes**

### **Explicitly disabled**

```js
new FlightRecorder({
  enabled: false,
});
```

### **Zero capacity**

```js
new FlightRecorder({
  limit: 0,
});
```

### **Zero fallback through `historyLimit`**

```js
new FlightRecorder({
  historyLimit: 0,
});
```

### **The record was overwritten**

With a limit of two:

```js
flight.record('A');
flight.record('B');
flight.record('C');
```

the retained history is:

```txt
C
B
```

`A` is no longer retained by the recorder.

## **Correct configuration**

```js
const flight =
  new FlightRecorder({
    enabled: true,
    limit: 128,
  });
```

Use a non-negative integer capacity. A positive fractional value can reach native `new Array(limit)` construction and throw a `RangeError`.

---

# **5.2 `RedisObservability.record()` Returns `undefined`**

The facade method has no return statement:

```js
record(type, payload) {
  this.flight.record(...);
}
```

This is expected:

```js
const result =
  observability.record(
    'operation',
  );

console.log(result);
// undefined
```

## **Confirm retention through the recorder**

```js
const [latest] =
  observability.flight
    .recent(1);

console.log(latest);
// {
//   sequence,
//   type,
//   at,
//   data
// }
```

Direct `FlightRecorder.record()` returns:

* The stored event when enabled.
* `null` when disabled.

The facade intentionally discards that return value.

---

# **5.3 `recent(0)` Returns the Full Retained History**

The method computes:

```js
Number(limit) || this.size
```

Numeric zero is falsy, so:

```js
flight.recent(0)
```

uses the current retained size.

The same applies to:

```js
flight.snapshot(0)
```

## **Confirm**

```js
flight.record('A');
flight.record('B');

console.log(
  flight.recent(0)
    .map((event) => event.type),
);
// ['B', 'A']
```

## **Fix**

Do not use zero as an empty-result signal.

Application code can avoid the retrieval entirely:

```js
const recent = [];
```

Under the exact current implementation, a negative numeric limit returns an empty array:

```js
flight.recent(-1);
// []
```

There is no dedicated `recentNone()` API.

---

# **5.4 `clear()` Does Not Reset `sequence`**

`clear()` changes only:

```txt
items
cursor
size
```

It preserves:

```txt
enabled
limit
sequence
```

```js
flight.record('before');

flight.clear();

const after =
  flight.record('after');

console.log(
  after.sequence,
);
// 2
```

This preserves sequence continuity across retained-history windows.

## **Fix**

A public sequence-reset method is not implemented.

For a standalone recorder requiring a new sequence domain, construct a new instance:

```js
const nextFlight =
  new FlightRecorder({
    limit: 128,
  });
```

The current `RawNodeRedis.diagnostics().clear()` delegates to `FlightRecorder.clear()` and therefore also preserves sequence.

---

# **5.5 Event Data Changes After Recording**

The outer event is shallow-frozen.

Its `data` value is retained by reference.

```js
const data = {
  state: 'created',
};

const event =
  flight.record(
    'operation',
    data,
  );

data.state = 'changed';

console.log(
  event.data.state,
);
// 'changed'
```

## **Fix**

Construct a compact diagnostic payload whose later mutation is acceptable, or create an application-owned copy before recording:

```js
flight.record(
  'operation',
  {
    requestId:
      source.requestId,

    state:
      source.state,
  },
);
```

No deep-cloning option is implemented by `FlightRecorder`.

---

# **5.6 Filtering Throws an Error**

Predicate exceptions propagate synchronously:

```js
flight.recent(
  10,
  () => {
    throw new Error(
      'predicate failed',
    );
  },
);
```

The retained history is not cleared.

## **Fix**

Handle failure inside the application predicate or wrap the call:

```js
const recent =
  flight.recent(
    10,
    (event) => {
      try {
        return matches(event);
      } catch {
        return false;
      }
    },
  );
```

A non-function predicate is ignored rather than treated as a query object.

---

# **6. Metric Registry Troubleshooting**

# **6.1 A Metric Mutation Returns `0`**

A zero result is not a unique error signal.

## **For `inc()`**

`0` can mean:

* Registry disabled.
* New series rejected.
* Delta converted to zero.
* A negative delta reduced the counter to zero.

## **For `set()`**

`0` can mean:

* Stored value is zero.
* New series rejected.
* Missing or nonnumeric input became zero.
* Disabled registry returned the coerced zero value.

## **For `add()`**

`0` can mean:

* Registry disabled.
* New series rejected.
* Delta became zero.
* Gauge arithmetic resulted in zero.

## **Diagnostic code**

```js
function inspectMetricResult(
  metrics,
) {
  const snapshot =
    metrics.snapshot();

  return {
    enabled:
      snapshot.enabled,

    droppedSeries:
      snapshot.droppedSeries,

    counters:
      snapshot.counters,

    gauges:
      snapshot.gauges,

    histograms:
      snapshot.histograms,
  };
}
```

Do not treat a method’s numeric return as a standalone admission acknowledgement.

---

# **6.2 `droppedSeries` Keeps Increasing**

A new identity is rejected when the combined series count is at or above `maxSeries`.

The shared count is:

```txt
counters.size
+
gauges.size
+
histograms.size
```

Every rejected attempt increments `droppedSeries`.

The rejected identity is not stored, so repeating the same denied call increments the count again.

## **Confirm**

```js
const snapshot =
  metrics.snapshot();

const admitted =
  snapshot.counters.length +
  snapshot.gauges.length +
  snapshot.histograms.length;

console.log({
  admitted,
  dropped:
    snapshot.droppedSeries,
});
```

The snapshot does not include `maxSeries`. Retain the validated configuration separately when calculating utilization.

## **Fix options**

### **Reduce cardinality**

Remove labels whose values grow with requests or users.

### **Construct a registry with a larger validated threshold**

```js
const metrics =
  new RedisMetrics({
    maxSeries: 2_048,
  });
```

### **Reset the entire registry**

```js
metrics.reset();
```

This removes every counter, gauge, and histogram series and resets `droppedSeries`.

There is no per-series deletion or eviction API.

---

# **6.3 `maxSeries` Behaves Unexpectedly**

The exact constructor expression is:

```js
Math.max(
  32,
  Number(
    options.maxSeries || 4_096,
  ),
);
```

## **Edge matrix**

| Supplied value | Effective value | Explanation                                     |   |              |
| -------------- | --------------: | ----------------------------------------------- | - | ------------ |
| Omitted        |          `4096` | Default                                         |   |              |
| `0`            |          `4096` | Numeric zero is falsy before conversion         |   |              |
| `'0'`          |            `32` | String is truthy; converts to zero, then clamps |   |              |
| `-5`           |            `32` | Clamped to the minimum                          |   |              |
| `1`            |            `32` | Clamped to the minimum                          |   |              |
| `32`           |            `32` | Exact minimum                                   |   |              |
| `32.5`         |          `32.5` | Not rounded                                     |   |              |
| Actual `NaN`   |          `4096` | `NaN` is falsy in the `                         |   | ` expression |
| `'NaN'`        |           `NaN` | Truthy string converts to `NaN`                 |   |              |
| `'invalid'`    |           `NaN` | Admission comparison never rejects              |   |              |
| `Infinity`     |      `Infinity` | No finite count reaches the threshold           |   |              |

A fractional threshold such as `32.5` can admit 33 entries because the integer total is checked before the new entry is created.

## **Fix — Validate before construction**

```js
function requireMaxSeries(
  input,
) {
  const value =
    Number(input);

  if (
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < 32
  ) {
    throw new TypeError(
      'maxSeries must be a finite integer of at least 32.',
    );
  }

  return value;
}

const metrics =
  new RedisMetrics({
    maxSeries:
      requireMaxSeries(
        process.env.REDIS_METRICS_MAX_SERIES,
      ),
  });
```

Use:

```js
enabled: false
```

when the goal is to disable public metric mutation.

---

# **6.4 Labels Disappear**

The registry omits labels whose values are:

```txt
undefined
null
empty string
```

```js
metrics.inc(
  'operations_total',
  1,
  {
    omittedUndefined:
      undefined,

    omittedNull:
      null,

    omittedEmpty:
      '',

    retainedZero:
      0,

    retainedFalse:
      false,
  },
);
```

The retained labels are:

```js
{
  retainedFalse: 'false',
  retainedZero: '0',
}
```

## **Other causes**

### **Labels are not an object**

```js
metrics.inc(
  'operations_total',
  1,
  'not-an-object',
);
```

The third argument normalizes to an empty label set.

### **Sanitized keys collide**

```txt
http-method
http.method
http/method
```

all normalize to:

```txt
http_method
```

A later processed source key can overwrite the earlier normalized property.

## **Fix**

Use plain objects, nonempty bounded values, and label keys that remain distinct after unsupported characters are replaced with `_`.

---

# **6.5 `set()` Uses the Wrong Argument Order**

The recommended form is:

```js
metrics.set(
  name,
  value,
  labels,
);
```

This is correct:

```js
metrics.set(
  'queue_depth',
  7,
  {
    queue: 'main',
  },
);
```

This is not a labels-only shorthand:

```js
metrics.set(
  'queue_depth',
  {
    queue: 'main',
  },
);
```

The object remains in the `value` position. An ordinary plain object converts to `NaN`, then to zero, while labels remain empty.

## **Supported alternate form**

```js
metrics.set(
  'queue_depth',
  {
    queue: 'main',
  },
  7,
);
```

The alternate overload is selected only when:

```txt
second argument is a truthy object
third argument is defined
third argument is not an object
```

Using the standard value-then-labels order avoids this type-sensitive behavior.

---

# **6.6 A Counter Decreases**

`inc()` performs:

```js
entry.value +=
  Number(value) || 0;
```

Negative values are accepted.

```js
metrics.inc(
  'operations_total',
  10,
);

metrics.inc(
  'operations_total',
  -3,
);

console.log(
  metrics
    .snapshot()
    .counters[0]
    .value,
);
// 7
```

## **Fix**

For a monotonic application convention, validate the delta before calling `inc()`:

```js
function incrementCounter(
  metrics,
  name,
  delta,
  labels,
) {
  const value =
    Number(delta);

  if (
    !Number.isFinite(value) ||
    value < 0
  ) {
    throw new TypeError(
      'Counter delta must be a non-negative finite number.',
    );
  }

  return metrics.inc(
    name,
    value,
    labels,
  );
}
```

Use a gauge through `set()` or `add()` for a measurement that legitimately rises and falls.

The registry itself does not enforce counter monotonicity.

---

# **6.7 A Metric Contains `Infinity` or `NaN`**

Input conversion does not reject positive or negative infinity.

Accumulated arithmetic can also produce `NaN`:

```js
metrics.inc(
  'operations_total',
  Infinity,
);

metrics.inc(
  'operations_total',
  -Infinity,
);
```

JavaScript calculates:

```txt
Infinity + -Infinity = NaN
```

The resulting accumulated value is not normalized back to zero.

## **Fix**

Validate application numeric inputs with:

```js
Number.isFinite(value)
```

before mutation.

The metric class provides no built-in finiteness policy.

---

# **6.8 Disabled `set()` Returns a Nonzero Number**

Disabled behavior differs across methods.

```js
const metrics =
  new RedisMetrics({
    enabled: false,
  });

console.log(
  metrics.set(
    'queue_depth',
    9,
  ),
);
// 9

console.log(
  metrics
    .snapshot()
    .gauges.length,
);
// 0
```

The returned `9` is the numeric-coerced input. It is not proof of storage.

`inc()` and `add()` return `0` when disabled.

## **Fix**

Use the snapshot’s `enabled` and series arrays to confirm retention.

---

# **6.9 The Same Name Appears Under Multiple Metric Types**

Counters, gauges, and histograms use separate Maps.

This is permitted:

```js
metrics.inc(
  'operations',
);

metrics.set(
  'operations',
  7,
);
```

The snapshot contains one counter and one gauge with the same normalized name.

The Prometheus formatter emits conflicting type declarations.

## **Fix**

Use a distinct metric name for each semantic type.

The registry and formatter provide no metric-type conflict detector.

---

# **7. Histogram and Timer Troubleshooting**

# **7.1 Custom Buckets Do Not Change on a Later Observation**

Buckets are created only when the histogram series is first admitted.

```js
metrics.observe(
  'latency',
  0.5,
  {
    command: 'GET',
  },
  [
    0.1,
    1,
  ],
);

metrics.observe(
  'latency',
  5,
  {
    command: 'GET',
  },
  [
    10,
    100,
  ],
);
```

The second call reuses:

```txt
0.1
1
```

The later bucket argument is ignored for that existing series.

## **Fix**

### **Reset before recreating the series**

```js
metrics.reset();

metrics.observe(
  'latency',
  5,
  {
    command: 'GET',
  },
  [
    10,
    100,
  ],
);
```

This clears all registry state.

### **Create another intentional series identity**

Use a different metric name or bounded layout label:

```js
metrics.observe(
  'latency_v2',
  5,
  {
    command: 'GET',
  },
  [
    10,
    100,
  ],
);
```

There is no histogram-layout migration API.

---

# **7.2 Histogram Counts Are Not Cumulative in the Snapshot**

`RedisMetrics` stores one count per assigned bucket plus one overflow count.

```js
{
  buckets: [
    0.1,
    0.5,
    1,
  ],

  counts: [
    2,
    3,
    1,
    4,
  ],
}
```

These are per-bucket assignments:

```txt
0.1 bucket: 2
0.5 bucket: 3
1 bucket:   1
overflow:   4
```

`formatPrometheus()` converts them to cumulative samples:

```txt
le="0.1"  2
le="0.5"  5
le="1"    6
le="+Inf" 10
```

Do not cumulatively transform the counts before passing a normal `RedisMetrics.snapshot()` to the formatter.

---

# **7.3 Timer Units Are Misunderstood**

`startTimer()` calculates:

```js
seconds =
  (
    performance.now() -
    started
  ) / 1000;
```

The returned value and observed value are seconds.

```js
const stop =
  metrics.startTimer(
    'operation_duration_seconds',
  );

const seconds =
  stop();

console.log(seconds);
// Seconds, not milliseconds.
```

## **Fix**

Use seconds-oriented boundaries:

```js
metrics.observe(
  'operation_duration_seconds',
  seconds,
  labels,
  [
    0.001,
    0.01,
    0.1,
    1,
  ],
);
```

`observe()` itself is unit-agnostic. When manually observing milliseconds, use millisecond-oriented names and buckets consistently.

---

# **7.4 Calling a Timer Closure Twice Records Two Observations**

The returned closure can be invoked repeatedly.

Every invocation measures from the same original start timestamp.

```js
const stop =
  metrics.startTimer(
    'duration_seconds',
  );

const first =
  stop();

const second =
  stop();

console.log(
  metrics
    .snapshot()
    .histograms[0]
    .count,
);
// 2
```

## **Fix**

Retain an application-level boolean when the timer must complete exactly once:

```js
let completed = false;

const stop =
  metrics.startTimer(
    'duration_seconds',
  );

function finish(labels) {
  if (completed) return null;

  completed = true;

  return stop(labels);
}
```

RawNode Redis does not provide a one-shot timer wrapper.

---

# **7.5 Custom Buckets Produce a Constructor or Observation Error**

The source uses:

```js
Array.from(buckets || DEFAULT_BUCKETS)
```

A truthy non-iterable object can throw synchronously.

A positive fractional `FlightRecorder` limit can similarly fail native array construction, but histogram bucket arrays accept fractional boundary values because boundaries are ordinary numbers.

## **Fix**

Supply an iterable of numeric-convertible values:

```js
[
  0.001,
  0.01,
  0.1,
  1,
]
```

Non-finite values are removed.

Duplicate finite boundaries are retained rather than deduplicated.

---

# **8. Prometheus Formatting Troubleshooting**

# **8.1 Repeated `# TYPE` Lines**

The formatter emits metadata once per entry.

Two label series under one name produce:

```txt
# TYPE rawnode_redis_commands_total counter
rawnode_redis_commands_total{command="GET"} 3
# TYPE rawnode_redis_commands_total counter
rawnode_redis_commands_total{command="SET"} 2
```

This is current formatter behavior.

## **Fix**

There is no built-in grouping or metadata-deduplication setting.

Where a consumer requires one declaration per family, use an application-owned formatter or normalize the output outside this function.

> ⚠️ **External Prometheus behavior**
>
> Acceptance and interpretation of repeated metadata declarations belong to the receiving Prometheus-compatible parser.

---

# **8.2 Empty Output Is a Newline**

A falsy snapshot returns:

```js
''
```

A truthy empty snapshot returns:

```js
'\n'
```

```js
formatPrometheus(null);
// ''

formatPrometheus({
  counters: [],
  gauges: [],
  histograms: [],
});
// '\n'
```

`RedisObservability.prometheus()` always supplies a truthy metrics snapshot, so a new empty registry returns `'\n'`.

## **Fix**

Normalize the result in application-owned transport code:

```js
const text =
  observability.prometheus();

const body =
  text === '\n'
    ? ''
    : text;
```

The formatter itself has no empty-output option.

---

# **8.3 No `# HELP` Lines Appear**

The formatter emits:

```txt
# TYPE
sample lines
histogram bucket/sum/count lines
```

It does not emit:

```txt
# HELP
# UNIT
timestamps
exemplars
OpenMetrics EOF
```

## **Fix**

No configuration option enables those lines.

Use an application-owned formatter where additional metadata is required.

---

# **8.4 Formatting a Manually Constructed Snapshot Throws**

The formatter trusts the supplied shape.

This can fail:

```js
formatPrometheus({
  counters: {},
});
```

because a truthy plain object is not iterable by the `for...of` loop.

A histogram without `buckets` or `counts` can also throw.

## **Fix**

Prefer a snapshot produced by:

```js
metrics.snapshot()
```

For a manually constructed snapshot, provide:

```js
{
  counters: [],
  gauges: [],
  histograms: [],
}
```

and the expected entry shapes.

There is no custom validation wrapper.

---

# **8.5 Label Text Looks Escaped but Still Exposes a Secret**

The formatter escapes:

```txt
backslash
line feed
double quote
```

It does not redact the value.

```js
{
  token:
    'private-value',
}
```

still appears as:

```txt
token="private-value"
```

## **Fix**

Remove, hash, categorize, or redact sensitive values before passing them to `RedisMetrics` or `formatPrometheus()`.

No general label-redaction policy is implemented.

---

# **8.6 `client.prometheus()` Does Not Contain Native Client Metrics**

The current client maintains two metric systems:

```txt
native client metrics
enterprise RedisMetrics registry
```

`client.prometheus()` formats only:

```js
this._observability
  .metrics
  .snapshot()
```

It does not include native fields such as:

```txt
commandsSent
commandsResolved
reconnects
disconnects
```

unless equivalent values were separately written into `RedisMetrics`.

## **Confirm**

```js
const metrics =
  redis.metrics();

console.log({
  nativeCommandsSent:
    metrics.commandsSent,

  enterprise:
    metrics.enterprise,
});
```

This separation is intentional.

---

# **9. `RedisHealth` Troubleshooting**

# **9.1 Liveness Is `up` While Redis Is Disconnected**

`liveness()` checks only:

```js
client?._destroyed === true
```

It does not inspect:

```txt
connection status
isReady()
socket availability
dependency availability
pressure
```

A client can therefore be:

```txt
liveness: up
readiness: not_ready
dependency: unavailable
```

## **Correct interpretation**

| Probe          | Question                                                 |
| -------------- | -------------------------------------------------------- |
| `liveness()`   | Has the client been marked destroyed?                    |
| `readiness()`  | Is `isReady()` exactly true and pressure below critical? |
| `dependency()` | Does `isReady()` exactly return true?                    |
| `pressure()`   | How close are selected local counts to their limits?     |

## **Fix**

Use readiness or dependency for Redis availability:

```js
const probes =
  health.snapshot();

console.log({
  alive:
    probes.liveness.alive,

  ready:
    probes.readiness.ready,

  available:
    probes.dependency.available,
});
```

No probe sends `PING`.

---

# **9.2 Readiness Is `not_ready` Despite `isReady() === true`**

Readiness requires both:

```txt
isReady() === true
pressure.status !== "critical"
```

Inspect:

```js
const report =
  health.readiness();

console.log({
  ready:
    report.ready,

  pressureStatus:
    report.pressure.status,

  pendingRatio:
    report.pressure
      .pendingRatio,

  offlineRatio:
    report.pressure
      .offlineRatio,

  tombstoneRatio:
    report.pressure
      .tombstoneRatio,
});
```

A ratio of `1` or greater makes status `critical`.

## **Fix**

Identify the maximum component:

```txt
pendingRatio
offlineRatio
tombstoneRatio
```

Then address the underlying client state or configure an appropriate client-side limit before constructing the client.

For the current `RawNodeRedis` integration, relevant option paths are:

```txt
health.maxPendingCommands
maxOfflineQueueBytes
timeouts.maxTombstones
```

Do not put these limits only in the second argument to `new RedisHealth()`. Current health methods do not read that options object.

---

# **9.3 Pressure Remains `normal` Despite Nonzero Counts**

A ratio is calculated only when its corresponding denominator is greater than zero.

```txt
maxPending <= 0
  → pendingRatio = 0

maxOfflineQueueBytes <= 0
  → offlineRatio = 0

maxTombstones <= 0
  → tombstoneRatio = 0
```

## **Common mistake**

```js
const health =
  new RedisHealth(
    client,
    {
      maxPendingCommands: 100,
    },
  );
```

The second constructor argument is retained but not read by current methods.

## **Fix**

Put limits on the client-like object:

```js
client.options = {
  health: {
    maxPendingCommands: 100,
  },

  maxOfflineQueueBytes:
    1_000_000,

  timeouts: {
    maxTombstones: 100,
  },
};
```

For `RawNodeRedis`, supply those options through its constructor so its normal option normalization applies.

---

# **9.4 Endpoint or Capabilities Are `null`**

`dependency()` calls:

```js
client.connection.endpoint?.()
client.capabilities?.()
```

and converts falsy results to `null`.

## **Confirm**

```js
console.log({
  endpointType:
    typeof client
      ?.connection
      ?.endpoint,

  capabilitiesType:
    typeof client
      ?.capabilities,
});
```

## **Fix for a custom client-like object**

Supply synchronous methods:

```js
const client = {
  isReady() {
    return true;
  },

  connection: {
    endpoint() {
      return {
        host:
          '127.0.0.1',

        port:
          6379,
      };
    },
  },

  capabilities() {
    return {
      standalone: true,
    };
  },
};
```

A Promise-returning method is not awaited by `RedisHealth`.

A present non-function value can cause a native `TypeError` because optional calls only skip nullish values.

---

# **9.5 `backpressure: true` but Pressure Is `normal`**

The pressure report sets:

```js
backpressure:
  connection.needDrain === true
```

That boolean is informational.

It is not included in the maximum ratio used to choose:

```txt
normal
elevated
high
critical
```

## **Fix**

Inspect both fields independently:

```js
const pressure =
  health.pressure();

if (
  pressure.backpressure
) {
  // Application-owned operational response.
}
```

A `normal` pressure status does not imply `backpressure` is false.

---

# **9.6 Two Pressure Reports in One Snapshot Differ**

`RedisHealth.snapshot()` calls:

```txt
readiness()
  └─ pressure()

pressure()
```

The nested readiness pressure and top-level pressure are separate objects calculated at different moments.

```js
const snapshot =
  health.snapshot();

console.log(
  snapshot.readiness
    .pressure ===
  snapshot.pressure,
);
// false
```

Client queue state can change between those calls.

## **Fix**

When one internally consistent pressure object is required, call:

```js
health.pressure()
```

once and retain that result.

There is no atomic aggregate-health snapshot.

---

# **9.7 Health Method Throws Even Though Optional Chaining Is Used**

Optional chaining skips missing or nullish methods.

It does not catch exceptions from an existing method.

```js
const client = {
  isReady() {
    throw new Error(
      'state unavailable',
    );
  },
};
```

Calling `readiness()` or `dependency()` propagates the exception synchronously.

Likewise, a present non-function such as:

```js
{
  isReady: true,
}
```

can produce a native `TypeError`.

## **Fix**

Ensure the supplied client-like methods are synchronous functions with the expected return shapes.

Wrap health calls at an untrusted integration boundary when delegated methods can fail.

---

# **10. Current `RawNodeRedis` Integration Troubleshooting**

The current client constructs observability with:

```js
new RedisObservability({
  ...options.observability,
  enabled:
    options.observability
      ?.metrics !== false,
});
```

This creates several option interactions that can look surprising. 

# **10.1 `observability.enabled: false` Does Not Disable Metrics or Flight History**

The current compatibility profile has:

```js
{
  observability: {
    enabled: false,
    metrics: true,
  },
}
```

The client uses:

```txt
observability.enabled
```

for optional external event dispatch and pending-queue internal metrics.

It uses:

```txt
observability.metrics !== false
```

to determine the `enabled` option passed to the default metric registry and flight recorder.

## **Confirm**

```js
const diagnostics =
  redis.diagnostics()
    .snapshot();

console.log({
  metricsEnabled:
    diagnostics.metrics.enabled,

  flightEnabled:
    diagnostics.flight.enabled,
});
```

## **Fix**

To disable default metrics and flight recording together:

```js
{
  observability: {
    metrics: false,
  },
}
```

To keep metrics enabled but disable flight retention:

```js
{
  observability: {
    metrics: true,
    historyLimit: 0,
  },
}
```

---

# **10.2 `observability.metrics: false` Also Disables the Default Flight Recorder**

The final facade option:

```js
enabled:
  options.observability
    ?.metrics !== false
```

is forwarded to both default-created components.

Consequently:

```js
{
  observability: {
    metrics: false,
  },
}
```

creates:

```txt
RedisMetrics.enabled = false
FlightRecorder.enabled = false
```

## **Fix**

Where metrics should be disabled but flight recording should remain enabled, inject independently configured component instances through the current facade options accepted by the client:

```js
import {
  FlightRecorder,
  RedisMetrics,
  RawNodeRedis,
} from 'rawnode-redis';

const redis =
  new RawNodeRedis({
    autoConnect: false,
    lazyConnect: true,

    observability: {
      metrics:
        new RedisMetrics({
          enabled: false,
        }),

      flight:
        new FlightRecorder({
          enabled: true,
          limit: 128,
        }),
    },
  });
```

The facade accepts those values only when they are actual component instances.

---

# **10.3 `runWithContext()` Context Appears on `command:start` but Not Every Later Record**

The current client delegates:

```js
runWithContext(
  context,
  handler,
)
```

to raw `RedisObservability.run()`.

It does not store one immutable observability context on each `CommandTicket`.

Later records are created from transport, timeout, reply, or shutdown callbacks and sample whichever store is active at record time.

## **Confirm**

Inspect record types separately:

```js
const recent =
  redis.diagnostics()
    .recent(50);

for (
  const event of recent
) {
  console.log(
    event.type,
    event.data?.context,
  );
}
```

## **Interpretation**

The current source proves context attachment at each call to `RedisObservability.record()`.

It does not guarantee that all lifecycle records for one command carry the same context.

---

# **10.4 `client.resetMetrics()` Does Not Clear Enterprise Metrics**

The client’s public reset replaces only its native `_metrics` object.

It does not call:

```js
this._observability
  .metrics
  .reset();
```

## **Confirm**

```js
const before =
  redis.metrics();

redis.resetMetrics();

const after =
  redis.metrics();

console.log({
  nativeBefore:
    before.commandsSent,

  nativeAfter:
    after.commandsSent,

  enterpriseBefore:
    before.enterprise,

  enterpriseAfter:
    after.enterprise,
});
```

The enterprise series remain.

## **Fix**

A public client-level enterprise-metric reset method is not implemented.

Treat native and enterprise metrics as separate measurement systems.

Direct access to:

```js
redis._observability
```

is internal and not a stable API.

---

# **10.5 `diagnostics().clear()` Does Not Clear Metrics**

The current method delegates only to:

```js
FlightRecorder.clear()
```

It preserves:

```txt
enterprise metrics
native metrics
context storage
flight sequence
```

## **Confirm**

```js
redis.diagnostics()
  .clear();

const snapshot =
  redis.diagnostics()
    .snapshot();

console.log({
  flightSize:
    snapshot.flight.size,

  flightSequence:
    snapshot.flight.sequence,

  counters:
    snapshot.metrics
      .counters.length,
});
```

This separation is intentional.

---

# **10.6 Top-Level and Probe Readiness Disagree**

The current client reports top-level readiness as:

```js
this.isReady()
  ? 'ready'
  : 'not_ready'
```

The richer probe also requires pressure below `critical`.

A report can therefore contain:

```js
{
  readiness: 'ready',

  probes: {
    readiness: {
      status:
        'not_ready',

      ready:
        false,

      pressure: {
        status:
          'critical',
      },
    },
  },
}
```

## **Fix**

Use:

```js
redis.health()
  .probes
  .readiness
```

when pressure-aware readiness is required.

Use the top-level string only for its documented historical client-ready interpretation.

---

# **10.7 A Tombstone Gauge Remains Positive After Tombstones Reach Zero**

The current client’s tombstone check returns immediately when:

```js
stats.count === 0
```

It writes:

```txt
tombstones
oldest_tombstone_age_seconds
```

only when the count is positive.

A previously positive enterprise gauge can therefore remain stored after current tombstone count reaches zero.

## **Confirm Current State**

Use the freshly calculated health probe:

```js
const current =
  redis.health()
    .probes
    .pressure;

console.log({
  tombstones:
    current.tombstones,

  oldestAgeMs:
    current
      .oldestTombstoneAgeMs,
});
```

## **Interpretation**

Do not use a previously retained enterprise tombstone gauge as the sole source of current tombstone count.

The current client does not expose a public enterprise-metric reset or a dedicated zero-write repair operation.

---

# **11. Performance Troubleshooting**

# **11.1 Full Snapshots Are Expensive Under High Cardinality**

`RedisMetrics.snapshot()` copies:

* Every counter entry.
* Every gauge entry.
* Every histogram entry.
* Every label object.
* Every histogram bucket array.
* Every histogram count array.

## **Confirm the registry size**

```js
const snapshot =
  metrics.snapshot();

const series =
  snapshot.counters.length +
  snapshot.gauges.length +
  snapshot.histograms.length;

const histogramBuckets =
  snapshot.histograms
    .reduce(
      (
        total,
        entry,
      ) =>
        total +
        entry.buckets.length,
      0,
    );

console.log({
  series,
  histogramBuckets,
});
```

## **Fix**

* Reduce high-cardinality labels.
* Use fewer histogram boundaries where the reporting model allows it.
* Avoid generating complete snapshots on every operation.
* Release old snapshots when they are no longer needed.

No paging API is implemented.

---

# **11.2 Prometheus Generation Blocks the Calling Stack**

`RedisObservability.prometheus()`:

1. Creates a complete metric snapshot.
2. Traverses every entry.
3. Expands every histogram boundary.
4. Creates one complete string.

## **Measure locally**

```js
import {
  performance,
} from 'node:perf_hooks';

const started =
  performance.now();

const text =
  observability.prometheus();

const durationMs =
  performance.now() -
  started;

console.log({
  durationMs,
  bytes:
    Buffer.byteLength(text),
});
```

## **Fix**

Generate the output at an intentional scrape cadence rather than per command or per application request.

The subsystem has no cache or streaming formatter.

---

# **11.3 Aggregate Health Is More Expensive Than Liveness**

Under the current client integration, `RedisHealth.pressure()` calls:

```txt
connection.snapshot()
pendingQueue.tombstoneStats()
```

`WireReplyQueue.tombstoneStats()` scans the pending queue.

`RedisHealth.snapshot()` calculates pressure twice.

## **Fix**

Use the narrowest required probe:

```js
const liveness =
  health.liveness();
```

for a destroyed-state check, or:

```js
const pressure =
  health.pressure();
```

for one pressure calculation.

Call the aggregate `snapshot()` only when all reports are needed.

---

# **11.4 Flight Filtering Is Slow with a Large Ring**

`recent(limit, predicate)` can scan the complete retained ring when few events match.

## **Confirm**

Compare:

```js
flight.snapshot().size
```

with:

```js
flight.recent(
  20,
  predicate,
).length
```

A result of one match from a large retained size may require scanning every retained event.

## **Fix**

* Use a smaller flight limit where appropriate.
* Use selective record types and compact payloads.
* Avoid repeatedly running expensive predicates against the entire ring.

No indexed search structure is implemented.

---

# **12. Sensitive-Data Troubleshooting**

# **12.1 Sensitive Context Appears in Flight History**

`RedisObservability.record()` automatically inserts:

```js
context:
  this.current()
```

The context is retained by reference.

## **Confirm**

```js
const latest =
  observability.flight
    .recent(1)[0];

console.log(
  latest?.data?.context,
);
```

## **Fix**

Use compact correlation metadata:

```js
await observability.run(
  {
    requestId: 'req-42',
    operation: 'cache-read',
  },
  handler,
);
```

Do not place:

```txt
passwords
tokens
authorization headers
complete request objects
complete user records
Redis values
```

into the context.

---

# **12.2 Sensitive Labels Appear in Prometheus Text**

Metric labels are retained as strings and exposed by snapshots and formatting.

## **Fix**

Convert unbounded or sensitive values into a bounded safe category before mutation:

```js
metrics.inc(
  'cache_lookups_total',
  1,
  {
    outcome:
      hit
        ? 'hit'
        : 'miss',
  },
);
```

The registry does not hash or redact labels automatically.

---

# **12.3 Clearing Does Not Remove Previously Returned Sensitive Data**

`FlightRecorder.clear()` removes the current ring’s references.

Previously returned event objects and arrays remain valid.

`RedisMetrics.reset()` does not invalidate older snapshots or Prometheus strings.

## **Fix**

Release application-held references according to the application’s data-retention policy.

Neither operation provides secure memory erasure.

---

# **13. Error and Exception Matrix**

| Operation                        | Failure                                   | Exposed behavior                                                   |
| -------------------------------- | ----------------------------------------- | ------------------------------------------------------------------ |
| `RedisObservability.run()`       | Invalid callback                          | Delegated synchronous `AsyncLocalStorage.run()` error              |
| `RedisObservability.record()`    | Payload getter or spread operation throws | Original synchronous exception                                     |
| `RedisContext.run()`             | Callback is not a function                | Synchronous `TypeError` with exact module message                  |
| `RedisContext.bind()`            | Callback is not a function                | Synchronous `TypeError` with exact module message                  |
| `RedisContext.run()` / `enter()` | Getter or Proxy throws during merge       | Original synchronous exception                                     |
| `RedisMetrics` mutation          | Label getter or string conversion throws  | Original synchronous exception                                     |
| `RedisMetrics` mutation          | Numeric conversion of a symbol            | Native synchronous `TypeError`                                     |
| `FlightRecorder` construction    | Positive invalid array length             | Native `RangeError`                                                |
| `FlightRecorder.record()`        | Event-type conversion throws              | Original synchronous exception; sequence may already have advanced |
| `FlightRecorder.recent()`        | Predicate throws                          | Original synchronous exception                                     |
| `formatPrometheus()`             | Collection is truthy but non-iterable     | Native synchronous exception                                       |
| `formatPrometheus()`             | Malformed histogram entry                 | Native synchronous exception                                       |
| `RedisHealth`                    | Present optional member is non-callable   | Native synchronous `TypeError`                                     |
| `RedisHealth`                    | Delegated client method throws            | Original synchronous exception                                     |
| `RedisHealth.pressure()`         | Threshold conversion throws               | Original synchronous exception                                     |

No observability method creates a Promise rejection unless it returns or invokes caller code that itself returns a Promise.

The subsystem emits no `error` event.

---

# **14. Diagnostic Checklists**

# **14.1 Context Checklist**

```txt
[ ] Am I calling current()/get() inside the active scope?
[ ] Am I using the same facade or RedisContext instance?
[ ] Do I need replacement semantics or merge semantics?
[ ] Was bind() called in the intended context?
[ ] Is enter() unintentionally affecting later work?
[ ] Does nested data remain mutable by design?
```

# **14.2 Flight Checklist**

```txt
[ ] Is enabled true?
[ ] Is limit greater than zero?
[ ] Is limit a valid non-negative integer?
[ ] Was the event overwritten by ring capacity?
[ ] Am I inspecting the recorder instead of record()'s facade return?
[ ] Did recent(0) trigger the zero-limit edge?
[ ] Am I expecting clear() to reset sequence?
[ ] Is event data changing because it is retained by reference?
```

# **14.3 Metrics Checklist**

```txt
[ ] Is the registry enabled?
[ ] Was the returned zero a valid value?
[ ] Did droppedSeries increase?
[ ] Is maxSeries finite and valid?
[ ] Are labels being omitted because they are nullish or empty?
[ ] Did sanitized names or keys collide?
[ ] Did set() select the intended overload?
[ ] Are counter deltas nonnegative and finite?
[ ] Was the histogram layout already established?
[ ] Are timer-created observations interpreted as seconds?
```

# **14.4 Prometheus Checklist**

```txt
[ ] Is the input snapshot truthy?
[ ] Is a newline-only result expected for an empty snapshot?
[ ] Are repeated TYPE lines expected from multiple entries?
[ ] Are HELP lines incorrectly expected?
[ ] Are direct snapshot names and keys already valid?
[ ] Are sensitive labels being exposed?
[ ] Is full-string generation occurring too frequently?
```

# **14.5 Health Checklist**

```txt
[ ] Am I interpreting liveness as "not destroyed" only?
[ ] Does isReady() return the literal boolean true?
[ ] Which pressure ratio is the maximum?
[ ] Are limits on client.options rather than RedisHealth.options?
[ ] Are endpoint() and capabilities() synchronous functions?
[ ] Is backpressure being evaluated separately from pressure status?
[ ] Do I need one targeted probe instead of the aggregate snapshot?
[ ] Am I comparing top-level RawNodeRedis readiness with probe readiness?
```

---

# **15. Not Applicable — Redis Server Repair**

This chapter does not prescribe Redis server repair actions because the standalone observability subsystem:

* Sends no Redis command.
* Opens no Redis socket.
* Performs no authentication.
* Selects no database.
* Checks no replication role.
* Discovers no cluster topology.
* Contacts no Sentinel.
* Performs no active health probe.

When a `RawNodeRedis` command or connection fails, use the corresponding client, connection, parser, topology, or server-operation documentation.

`RedisHealth` reports local state only. It is not a replacement for an application-owned active dependency probe.

---

# **16. Troubleshooting Summary**

The shortest reliable diagnosis path is:

```txt
unexpected result
      │
      ▼
inspect component snapshot
      │
      ├─ context null?
      │      └─► verify scope and instance
      │
      ├─ flight disabled or empty?
      │      └─► verify enabled, limit, overwrite, and clear semantics
      │
      ├─ metric missing?
      │      └─► verify enabled, coercion, identity, and droppedSeries
      │
      ├─ histogram unexpected?
      │      └─► verify first-created layout and measurement units
      │
      ├─ Prometheus unexpected?
      │      └─► verify entry-driven formatting and empty-snapshot behavior
      │
      ├─ health unexpected?
      │      └─► inspect readiness and each pressure ratio
      │
      └─ RawNodeRedis mismatch?
             └─► distinguish native metrics, enterprise metrics,
                 flight history, top-level health, and probe health
```

The most important recurring rules are:

1. `RedisObservability.run()` replaces nested context; `RedisContext.run()` shallow-merges it.
2. `current()` and `get()` return only the context active in the current execution path.
3. Flight recording requires a positive capacity and enabled recorder.
4. `RedisObservability.record()` returns `undefined`.
5. `recent(0)` means the current retained size, not zero records.
6. `clear()` preserves flight sequence.
7. Metric returns of zero are ambiguous and must be checked against snapshots.
8. `maxSeries` must be validated before construction when a finite hard bound matters.
9. Histogram layouts are fixed by the first admitted observation.
10. `startTimer()` records seconds.
11. Prometheus formatting is entry-driven, synchronous, and metadata-light.
12. `RedisHealth.liveness()` means “not destroyed,” not “Redis reachable.”
13. Pressure limits come from the client-like object’s options.
14. Current `RawNodeRedis` native metrics and enterprise metrics have separate reset and reporting behavior.
15. Sensitive data must be minimized or redacted before it enters context, labels, or flight payloads.

Reply: “Begin Chapter 17” to continue.
