# **RawNode Redis — Observability Documentation**

## **CHAPTER 2 — Module Graph, Exports, Stability, and Construction**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: `src/redis/index.js`, `src/redis/client.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Chapter Scope**

This chapter defines the structural contract of RawNode Redis Observability:

* How the six modules depend on one another.
* Which symbols are exposed by the observability entrypoint.
* Which symbols are package-public.
* Which component exports are not re-exported.
* How public surfaces differ from visible implementation state.
* What each constructor allocates or retains.
* How `RedisObservability` selects injected components.
* Which options are shared across default-created components.
* What happens when the current `RawNodeRedis` client constructs observability.
* Which operations occur at module import time.

Detailed method behavior is covered in later chapters. This chapter focuses on **module boundaries, construction, ownership, and API classification**.

---

# **2. Subsystem Placement**

The subsystem belongs to RawNode Redis’s observability layer.

It does not own command dispatch, Redis sockets, RESP parsing, Pub/Sub connections, topology discovery, or worker pools.

```txt
RawNode Redis package
│
├─ client and transport layers
│  ├─ RawNodeRedis
│  ├─ RedisConnection
│  ├─ command tickets and queues
│  └─ Redis protocol processing
│
└─ observability layer
   ├─ RedisObservability
   ├─ RedisMetrics
   ├─ FlightRecorder
   ├─ RedisContext
   ├─ RedisHealth
   └─ formatPrometheus
```

The current `RawNodeRedis` client imports the observability entrypoint, but the observability modules do not import `RawNodeRedis`.

This establishes a one-directional integration relationship:

```txt
RawNodeRedis ──imports and constructs──► observability components
```

The observability subsystem can therefore be constructed independently of the high-level Redis client, except that meaningful `RedisHealth` reports require a compatible client-like object.

---

# **3. Module Dependency Graph**

The primary entrypoint imports three components for direct use and re-exports the remaining public surfaces.

```txt
src/redis/observability/index.js
│
├─► node:async_hooks
│    └─ AsyncLocalStorage
│
├─► RedisMetrics.js
│    └─► node:perf_hooks
│         └─ performance
│
├─► FlightRecorder.js
│
├─► prometheus.js
│
├─► RedisHealth.js
│    └─ re-exported; not constructed by RedisObservability
│
└─► RedisContext.js
     ├─► node:async_hooks
     │    └─ AsyncLocalStorage
     ├─ RedisContext class
     └─ redisContext singleton
```

## **3.1 Direct construction dependencies**

`RedisObservability` directly constructs only:

```txt
AsyncLocalStorage
RedisMetrics
FlightRecorder
```

It does not construct:

```txt
RedisContext
redisContext
RedisHealth
```

`formatPrometheus()` is not constructed. It is called by `RedisObservability.prometheus()`.

## **3.2 No internal import cycle**

The six-module graph contains no import back-edge:

* `RedisMetrics.js` does not import the entrypoint.
* `FlightRecorder.js` does not import the entrypoint.
* `RedisContext.js` does not import the entrypoint.
* `RedisHealth.js` does not import the entrypoint.
* `prometheus.js` does not import the entrypoint.

This keeps component construction independent of the facade.

## **3.3 Direct Node.js dependencies**

| Built-in           | Imported by                   | Purpose                                  |
| ------------------ | ----------------------------- | ---------------------------------------- |
| `node:async_hooks` | `index.js`, `RedisContext.js` | Creates `AsyncLocalStorage` instances    |
| `node:perf_hooks`  | `RedisMetrics.js`             | Measures elapsed time for timer closures |

No observability component directly imports:

```txt
node:net
node:tls
node:events
node:fs
node:worker_threads
```

---

# **4. Package Entry Points**

The current package metadata exposes observability through two supported package-level paths.

## **4.1 Dedicated observability subpath**

The package export map declares:

```txt
rawnode-redis/observability
    └─► ./observability/index.js
```

The associated type declaration target is:

```txt
./types/observability.d.ts
```

Use named imports:

```js
import {
  RedisObservability,
  RedisMetrics,
  FlightRecorder,
  formatPrometheus,
  RedisHealth,
  RedisContext,
  redisContext,
} from 'rawnode-redis/observability';
```

This is the clearest package import when only observability functionality is required.

## **4.2 Package root**

The package root entrypoint contains:

```js
export * from './observability/index.js';
```

The same named exports are therefore also reachable from:

```js
import {
  RedisObservability,
  RedisMetrics,
  FlightRecorder,
  formatPrometheus,
  RedisHealth,
  RedisContext,
  redisContext,
} from 'rawnode-redis';
```

The package root’s default export is the Redis client factory, not an observability object.

## **4.3 Import-path matrix**

| Import path                                   | Runtime target                         | Observability access             | Default export       |
| --------------------------------------------- | -------------------------------------- | -------------------------------- | -------------------- |
| `rawnode-redis`                               | Package `index.js`                     | Named exports through `export *` | Redis client factory |
| `rawnode-redis/observability`                 | `observability/index.js`               | Direct named exports             | None                 |
| `rawnode-redis/observability/RedisMetrics.js` | Not declared in the package export map | Not a supported package subpath  | Not applicable       |
| Repository-relative component path            | Exact component file                   | Component exports only           | Depends on component |

> **Recommended package boundary**
>
> Use `rawnode-redis/observability` for direct observability imports. Use component-file paths only inside the repository or when deliberately working with component-only exports.

---

# **5. No Default Export from the Observability Entrypoint**

`src/redis/observability/index.js` defines no default export.

This form is not supported:

```js
import observability from 'rawnode-redis/observability';
```

Use named imports:

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';
```

The distinction is important because individual component files do define defaults, but those defaults are not forwarded by the observability entrypoint.

The package root also has a default export, but it is unrelated to observability:

```js
import createClient from 'rawnode-redis';
```

---

# **6. Entrypoint Export Inventory**

The observability entrypoint exposes seven named symbols.

| Export               | Kind     | Defined in               | Package-public? | Stability classification       |
| -------------------- | -------- | ------------------------ | --------------- | ------------------------------ |
| `RedisObservability` | Class    | `observability/index.js` | Yes             | Package-public class           |
| `RedisMetrics`       | Class    | `RedisMetrics.js`        | Yes             | Package-public class           |
| `FlightRecorder`     | Class    | `FlightRecorder.js`      | Yes             | Package-public class           |
| `formatPrometheus`   | Function | `prometheus.js`          | Yes             | Package-public function        |
| `RedisHealth`        | Class    | `RedisHealth.js`         | Yes             | Package-public class           |
| `RedisContext`       | Class    | `RedisContext.js`        | Yes             | Package-public class           |
| `redisContext`       | Instance | `RedisContext.js`        | Yes             | Package-public shared instance |

All seven symbols are:

1. Re-exported by `src/redis/observability/index.js`.
2. Re-exported by the package root.
3. Exposed through the dedicated `rawnode-redis/observability` package subpath.

No symbol in this table is marked experimental by the current source.

That does not establish an independent compatibility guarantee beyond the current package surface.

---

# **7. Component-Module Export Inventory**

Each component file has its own export contract.

## **7.1 `RedisMetrics.js`**

```js
export class RedisMetrics
export { DEFAULT_BUCKETS }
export default RedisMetrics
```

| Export            | Form                 | Entrypoint re-exported? | Classification           |
| ----------------- | -------------------- | ----------------------: | ------------------------ |
| `RedisMetrics`    | Named class          |                     Yes | Package-public           |
| `DEFAULT_BUCKETS` | Named frozen array   |                      No | Component-module export  |
| `default`         | `RedisMetrics` class |                      No | Component-module default |

`DEFAULT_BUCKETS` cannot be imported from the package observability entrypoint:

```js
// ❌ Not exported by observability/index.js
import {
  DEFAULT_BUCKETS,
} from 'rawnode-redis/observability';
```

Within the repository, its exact component export can be accessed directly:

```js
import {
  DEFAULT_BUCKETS,
} from './src/redis/observability/RedisMetrics.js';
```

That direct source-path form is not the declared public package subpath.

## **7.2 `FlightRecorder.js`**

```js
export class FlightRecorder
export default FlightRecorder
```

| Export                   | Entrypoint re-exported? | Classification           |
| ------------------------ | ----------------------: | ------------------------ |
| Named `FlightRecorder`   |                     Yes | Package-public           |
| Default `FlightRecorder` |                      No | Component-module default |

## **7.3 `prometheus.js`**

```js
export function formatPrometheus
export default formatPrometheus
```

| Export                     | Entrypoint re-exported? | Classification           |
| -------------------------- | ----------------------: | ------------------------ |
| Named `formatPrometheus`   |                     Yes | Package-public           |
| Default `formatPrometheus` |                      No | Component-module default |

## **7.4 `RedisContext.js`**

```js
export class RedisContext
export const redisContext = new RedisContext()
export default redisContext
```

| Export         | Kind                 | Entrypoint re-exported? | Classification           |
| -------------- | -------------------- | ----------------------: | ------------------------ |
| `RedisContext` | Class                |                     Yes | Package-public           |
| `redisContext` | Shared instance      |                     Yes | Package-public           |
| Default export | Same shared instance |                      No | Component-module default |

> **Default-export distinction**
>
> The default export of `RedisContext.js` is the `redisContext` instance, not the `RedisContext` class.

A direct component import would therefore have this shape:

```js
import redisContext, {
  RedisContext,
} from './src/redis/observability/RedisContext.js';
```

The package subpath exposes both as named exports:

```js
import {
  RedisContext,
  redisContext,
} from 'rawnode-redis/observability';
```

## **7.5 `RedisHealth.js`**

```js
export class RedisHealth
export default RedisHealth
```

| Export                | Entrypoint re-exported? | Classification           |
| --------------------- | ----------------------: | ------------------------ |
| Named `RedisHealth`   |                     Yes | Package-public           |
| Default `RedisHealth` |                      No | Component-module default |

## **7.6 `index.js`**

`index.js` exports `RedisObservability` directly and re-exports the named component symbols.

It does not forward any component default export.

---

# **8. API-Stability Boundaries**

The source exposes several different categories of runtime-visible state.

## **8.1 Package-public classes and functions**

These are directly importable through supported package entrypoints:

```txt
RedisObservability
RedisMetrics
FlightRecorder
formatPrometheus
RedisHealth
RedisContext
redisContext
```

Their documented constructors and methods form the package-public observability API.

## **8.2 Public composition handles**

A `RedisObservability` instance exposes three directly assigned properties:

```txt
context
metrics
flight
```

| Property  | Runtime value           | Intended use                       | Stability                           |
| --------- | ----------------------- | ---------------------------------- | ----------------------------------- |
| `context` | Raw `AsyncLocalStorage` | Context storage used by the facade | Publicly visible composition handle |
| `metrics` | `RedisMetrics`          | Metric updates and snapshots       | Publicly visible composition handle |
| `flight`  | `FlightRecorder`        | Diagnostic recording and history   | Publicly visible composition handle |

These properties are not prefixed with `_`, and current client integration calls through `metrics` and `flight`.

However, direct reassignment after construction has no validation or lifecycle contract. Treat replacement as an advanced, unstable operation.

## **8.3 Public instance methods**

| Class                | Public methods                                                                  |
| -------------------- | ------------------------------------------------------------------------------- |
| `RedisObservability` | `run()`, `current()`, `record()`, `snapshot()`, `prometheus()`                  |
| `RedisMetrics`       | `inc()`, `set()`, `add()`, `observe()`, `startTimer()`, `snapshot()`, `reset()` |
| `FlightRecorder`     | `record()`, `recent()`, `clear()`, `snapshot()`                                 |
| `RedisContext`       | `run()`, `enter()`, `get()`, `bind()`                                           |
| `RedisHealth`        | `liveness()`, `readiness()`, `dependency()`, `pressure()`, `snapshot()`         |

Detailed signatures and behavior are documented in their dedicated chapters.

## **8.4 Public-by-return surfaces**

Several public APIs return objects or functions that form part of the callable contract.

| Origin                       | Returned surface                   | Classification            |
| ---------------------------- | ---------------------------------- | ------------------------- |
| `RedisMetrics.startTimer()`  | Elapsed-time recorder closure      | Public-by-return function |
| `RedisContext.bind()`        | Context-capturing callback wrapper | Public-by-return function |
| `FlightRecorder.record()`    | Frozen event object or `null`      | Public-by-return object   |
| Snapshot methods             | Newly created snapshot objects     | Public-by-return objects  |
| `RedisHealth` report methods | Health report objects              | Public-by-return objects  |
| `formatPrometheus()`         | Formatted text string              | Public return value       |

## **8.5 Visible but unstable state**

The following fields are runtime-visible, but the source does not establish direct external mutation as a stable API.

| Component            | Visible fields                                                                                     | Reason to avoid direct mutation                                       |
| -------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `RedisMetrics`       | `enabled`, `prefix`, `maxSeries`, `counters`, `gauges`, `histograms`, `droppedSeries`, `createdAt` | Methods maintain map entry shapes, normalization, and accounting      |
| `FlightRecorder`     | `enabled`, `limit`, `items`, `cursor`, `size`, `sequence`                                          | Ring-buffer invariants depend on coordinated updates                  |
| `RedisContext`       | `storage`                                                                                          | It is the underlying context engine, not a documented replacement API |
| `RedisHealth`        | `client`, `options`                                                                                | Reports expect a particular client-like shape                         |
| `RedisObservability` | Direct reassignment of `context`, `metrics`, or `flight`                                           | No setter validation or ownership transition exists                   |

Reading these fields for diagnostics may work, but mutating them can bypass source-defined invariants.

## **8.6 Internal machinery**

These helpers are not exported:

```txt
sanitizeName()
normalizeLabels()
seriesKey()
cloneHistogram()
escapeLabel()
labelsText()
```

They are implementation details and must not be treated as callable package APIs.

---

# **9. `RedisObservability` Construction**

## **9.1 Signature**

```js
new RedisObservability(options = {})
```

The constructor creates or retains three components:

```js
this.context
this.metrics
this.flight
```

Its effective construction algorithm is:

```txt
options.context instanceof AsyncLocalStorage?
  ├─ yes ─► retain options.context
  └─ no  ─► new AsyncLocalStorage()

options.metrics instanceof RedisMetrics?
  ├─ yes ─► retain options.metrics
  └─ no  ─► new RedisMetrics(options)

options.flight instanceof FlightRecorder?
  ├─ yes ─► retain options.flight
  └─ no  ─► new FlightRecorder(options)
```

## **9.2 Exact constructor selection rules**

| Option    | Accepted injection              | Invalid or nonmatching value | Default                       |
| --------- | ------------------------------- | ---------------------------- | ----------------------------- |
| `context` | An `AsyncLocalStorage` instance | Ignored as an injection      | `new AsyncLocalStorage()`     |
| `metrics` | A `RedisMetrics` instance       | Ignored as an injection      | `new RedisMetrics(options)`   |
| `flight`  | A `FlightRecorder` instance     | Ignored as an injection      | `new FlightRecorder(options)` |

The checks use `instanceof`.

Structurally compatible objects are not accepted merely because they have matching methods.

For example, this object is not used as the metrics registry:

```js
const metricsLike = {
  inc() {},
  snapshot() {
    return {};
  },
};

const observability = new RedisObservability({
  metrics: metricsLike,
});

// A new RedisMetrics was constructed instead.
console.log(observability.metrics === metricsLike); // false
```

## **9.3 `RedisContext` is not accepted as `context`**

`options.context` must be a raw `AsyncLocalStorage` instance.

A `RedisContext` instance does not satisfy that check:

```js
import {
  RedisContext,
  RedisObservability,
} from 'rawnode-redis/observability';

const context = new RedisContext();

const observability = new RedisObservability({
  context,
});

console.log(observability.context === context); // false
```

`RedisObservability.context` and `RedisContext` are separate context models.

## **9.4 Injected instances are retained as-is**

The constructor does not clone or reconfigure injected instances.

```js
import { AsyncLocalStorage } from 'node:async_hooks';

import {
  RedisObservability,
  RedisMetrics,
  FlightRecorder,
} from 'rawnode-redis/observability';

const context = new AsyncLocalStorage();

const metrics = new RedisMetrics({
  enabled: true,
  prefix: 'checkout_redis',
  maxSeries: 256,
});

const flight = new FlightRecorder({
  enabled: true,
  limit: 128,
});

const observability = new RedisObservability({
  context,
  metrics,
  flight,

  // This does not alter the injected metrics or flight instances.
  enabled: false,
});

console.log(observability.context === context); // true
console.log(observability.metrics === metrics); // true
console.log(observability.flight === flight);   // true
```

The facade does not assume cleanup ownership over injected objects.

## **9.5 Default-created components receive the same options object**

When no valid component instances are supplied, the original top-level `options` object is passed to both constructors:

```txt
new RedisMetrics(options)
new FlightRecorder(options)
```

This produces shared option-name effects.

The most important shared option is:

```txt
enabled
```

With default-created components:

```js
const observability = new RedisObservability({
  enabled: false,
});
```

the resulting state is:

```txt
observability.metrics.enabled === false
observability.flight.enabled === false
```

The context store is still created.

---

# **10. Facade Option Boundary**

`RedisObservability` itself recognizes only the three injection properties:

```txt
context
metrics
flight
```

Other top-level properties are consumed by default-created components.

## **10.1 Construction-option matrix**

| Option             | Facade interpretation                     | `RedisMetrics` interpretation                   | `FlightRecorder` interpretation         |
| ------------------ | ----------------------------------------- | ----------------------------------------------- | --------------------------------------- |
| `context`          | Inject raw `AsyncLocalStorage` when valid | None                                            | None                                    |
| `metrics`          | Inject `RedisMetrics` when valid          | No nested metrics configuration                 | None                                    |
| `flight`           | Inject `FlightRecorder` when valid        | None                                            | No nested flight configuration          |
| `enabled`          | Not retained by facade                    | Disables metric operations when exactly `false` | Disables recording when exactly `false` |
| `prefix`           | Forwarded                                 | Metric prefix                                   | None                                    |
| `prometheusPrefix` | Forwarded                                 | Fallback metric prefix                          | None                                    |
| `maxSeries`        | Forwarded                                 | Shared metric-series budget                     | None                                    |
| `limit`            | Forwarded                                 | None                                            | Ring-buffer record limit                |
| `historyLimit`     | Forwarded                                 | None                                            | Fallback ring-buffer record limit       |

## **10.2 Configuration is top-level, not nested**

These nested objects are not interpreted as component configurations:

```js
const observability = new RedisObservability({
  metrics: {
    prefix: 'checkout',
    maxSeries: 128,
  },
  flight: {
    limit: 32,
  },
});
```

Neither object passes the required `instanceof` check.

The facade therefore creates default components from the outer options object, where `prefix`, `maxSeries`, and `limit` are absent.

Use top-level component settings:

```js
const observability = new RedisObservability({
  prefix: 'checkout',
  maxSeries: 128,
  limit: 32,
});
```

Or construct and inject explicit component instances:

```js
const observability = new RedisObservability({
  metrics: new RedisMetrics({
    prefix: 'checkout',
    maxSeries: 128,
  }),
  flight: new FlightRecorder({
    limit: 32,
  }),
});
```

> **Configuration rule**
>
> `metrics` and `flight` are instance-injection slots. They are not nested configuration namespaces.

---

# **11. Default Facade Construction**

Calling the constructor without options produces this composition:

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability = new RedisObservability();
```

## **11.1 Resulting component state**

```txt
RedisObservability
│
├─ context
│  └─ new AsyncLocalStorage()
│
├─ metrics
│  └─ new RedisMetrics({})
│     ├─ enabled: true
│     ├─ prefix: "rawnode_redis"
│     ├─ maxSeries: 4096
│     ├─ counters: empty Map
│     ├─ gauges: empty Map
│     ├─ histograms: empty Map
│     ├─ droppedSeries: 0
│     └─ createdAt: Date.now()
│
└─ flight
   └─ new FlightRecorder({})
      ├─ limit: 512
      ├─ enabled: true
      ├─ items: Array(512)
      ├─ cursor: 0
      ├─ size: 0
      └─ sequence: 0
```

No Redis server connection is required for this construction.

## **11.2 Construction allocations**

| Allocation                    | Count under default construction |
| ----------------------------- | -------------------------------: |
| `AsyncLocalStorage` instances |                                1 |
| Metric `Map` objects          |                                3 |
| Flight-recorder backing array |             1, with length `512` |
| Redis sockets                 |                                0 |
| Worker threads                |                                0 |
| Scheduled timers              |                                0 |
| Event emitters                |                                0 |
| Files                         |                                0 |

The `createdAt` timestamp is captured with `Date.now()`. It is not a scheduled timer.

---

# **12. Configured Facade Construction**

A single top-level configuration object can configure both default-created components.

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability = new RedisObservability({
  prefix: 'inventory_redis',
  maxSeries: 512,
  limit: 200,
});
```

The resulting composition is:

```txt
context
  └─ new AsyncLocalStorage()

metrics
  ├─ prefix: "inventory_redis"
  └─ maxSeries: 512

flight
  ├─ limit: 200
  └─ backing array length: 200
```

The configuration does not:

* Connect to Redis.
* Start collection automatically.
* Register an HTTP route.
* Schedule periodic snapshots.
* Create a health reporter.
* Attach itself to a `RawNodeRedis` instance.

Instrumentation remains explicit.

---

# **13. Component Construction**

## **13.1 `RedisMetrics`**

### Signature

```js
new RedisMetrics(options = {})
```

### Initial state

The constructor creates:

```txt
counters      Map
gauges        Map
histograms    Map
droppedSeries 0
createdAt     current Date.now() value
```

### Construction options

| Option             | Computed behavior                           |   |         |
| ------------------ | ------------------------------------------- | - | ------- |
| `enabled`          | Enabled unless the value is exactly `false` |   |         |
| `prefix`           | Preferred prefix value                      |   |         |
| `prometheusPrefix` | Used when `prefix` is falsy                 |   |         |
| `maxSeries`        | `Math.max(32, Number(options.maxSeries      |   | 4096))` |

The selected prefix is sanitized immediately.

The registry does not register any metric series during construction.

### Disabled construction

```js
const metrics = new RedisMetrics({
  enabled: false,
});
```

Disabled construction still allocates:

* Three `Map` objects.
* Configuration properties.
* A creation timestamp.

It disables subsequent metric mutation through the public methods; it does not eliminate object allocation.

### `maxSeries` construction edges

The exact expression has observable consequences:

* `maxSeries: 0` falls back to `4096`.
* A negative numeric value is clamped to `32`.
* A truthy nonnumeric value can produce `NaN`.
* There is no custom constructor validation for these cases.

Cardinality behavior is documented in Chapter 5.

## **13.2 `FlightRecorder`**

### Signature

```js
new FlightRecorder(options = {})
```

### Construction options

| Option         | Precedence and computation                                                        |
| -------------- | --------------------------------------------------------------------------------- |
| `limit`        | Preferred when not `null` or `undefined`                                          |
| `historyLimit` | Used only when `limit` is nullish                                                 |
| Default limit  | `512`                                                                             |
| `enabled`      | Enabled unless exactly `false`, and only when computed limit is greater than zero |

The effective limit is calculated as:

```js
Math.max(
  0,
  Number(options.limit ?? options.historyLimit ?? 512) || 0,
);
```

### Initial state

```txt
cursor   0
size     0
sequence 0
```

When the computed limit is greater than zero:

```js
this.items = new Array(this.limit);
```

When the limit is zero:

```js
this.items = [];
```

### Disabled construction and allocation

This configuration disables recording:

```js
const flight = new FlightRecorder({
  enabled: false,
});
```

However, because the default limit remains `512`, the constructor still creates an array with length `512`.

To disable recording and avoid the fixed-capacity backing array:

```js
const flight = new FlightRecorder({
  limit: 0,
});
```

Values that produce an invalid native JavaScript array length can propagate a native `RangeError`; the constructor has no custom wrapper for that failure.

## **13.3 `RedisContext`**

### Signature

```js
new RedisContext()
```

The constructor accepts no documented options and creates:

```js
this.storage = new AsyncLocalStorage();
```

Each new `RedisContext` receives an independent storage instance.

```js
const first = new RedisContext();
const second = new RedisContext();

console.log(first.storage === second.storage); // false
```

The constructor does not start an async context. A store becomes active only through methods such as `run()` or `enter()`.

## **13.4 `redisContext` singleton**

`RedisContext.js` creates one instance at module scope:

```js
export const redisContext = new RedisContext();
```

The same object is also the component file’s default export.

```txt
module evaluation
      │
      ▼
new RedisContext()
      │
      ▼
redisContext
```

The singleton is independent of every default-created `RedisObservability.context`.

```js
import {
  RedisObservability,
  redisContext,
} from 'rawnode-redis/observability';

const observability = new RedisObservability();

console.log(observability.context === redisContext); // false
```

The two values also have different types:

```txt
observability.context  AsyncLocalStorage
redisContext           RedisContext
```

## **13.5 `RedisHealth`**

### Signature

```js
new RedisHealth(client, options = {})
```

The constructor retains two references:

```js
this.client = client;
this.options = options;
```

It does not:

* Validate the client shape.
* Clone the client.
* Clone or freeze the options object.
* Connect the client.
* Send `PING`.
* Start health polling.
* Schedule a timer.

Current report methods read state from the retained client-like object when called.

The current `options` value is stored but is not read by the health methods.

```js
const healthOptions = {
  example: true,
};

const health = new RedisHealth(client, healthOptions);

console.log(health.options === healthOptions); // true
```

## **13.6 `formatPrometheus`**

`formatPrometheus` is a stateless function:

```js
formatPrometheus(snapshot)
```

It has no constructor, retained registry, cache, or background lifecycle.

State must be supplied on every call.

## **13.7 `DEFAULT_BUCKETS`**

`DEFAULT_BUCKETS` is created and frozen at module evaluation:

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

It is used as the default `RedisMetrics.observe()` bucket definition.

It is a component-module export, not an observability-entrypoint export.

---

# **14. Import-Time Behavior**

Importing the observability entrypoint evaluates the component graph.

The confirmed import-time work is limited to:

* Loading Node.js built-ins.
* Defining classes and functions.
* Creating the frozen `DEFAULT_BUCKETS` array.
* Constructing the exported `redisContext` singleton.

It does not:

* Construct a `RedisObservability` instance.
* Construct `RedisMetrics` or `FlightRecorder` instances for the caller.
* Construct `RedisHealth`.
* Open a Redis socket.
* Start an HTTP server.
* Start a worker.
* Start an interval.
* Register an operating-system signal handler.
* Write to a file.
* Emit an event.

```txt
import 'rawnode-redis/observability'
            │
            ├─► define classes/functions
            ├─► create DEFAULT_BUCKETS
            ├─► create redisContext singleton
            └─► expose named exports
```

---

# **15. Current `RawNodeRedis` Construction Integration**

The current high-level client imports:

```js
import {
  RedisHealth,
  RedisObservability,
} from './observability/index.js';
```

Its constructor creates the two objects separately:

```txt
RawNodeRedis constructor
│
├─► new RedisObservability(...)
└─► new RedisHealth(this, options.health || {})
```

This preserves the subsystem boundary:

```txt
RedisObservability
  ├─ AsyncLocalStorage
  ├─ RedisMetrics
  └─ FlightRecorder

RedisHealth
  └─ retained RawNodeRedis reference
```

`RedisHealth` is not inserted into the `RedisObservability` facade.

## **15.1 Client observability construction**

The current client constructs the facade with:

```js
new RedisObservability({
  ...(options.observability || {}),
  enabled: options.observability?.metrics !== false,
});
```

The spread occurs before the explicit `enabled` assignment, so that assignment determines the effective value passed to default-created components.

Consequently:

```js
{
  observability: {
    metrics: false,
  },
}
```

causes the facade to receive:

```js
{
  metrics: false,
  enabled: false,
}
```

Because `enabled` is shared by default-created `RedisMetrics` and `FlightRecorder`, both components are disabled by that current client construction path.

> **Current client integration consequence**
>
> `observability.metrics: false` does not only disable the default metric registry. Through the facade’s shared top-level `enabled` option, it also disables the default flight recorder.

An explicitly injected `FlightRecorder` instance would be retained as-is, but direct access to the client’s internal observability construction is not established as a public injection contract.

## **15.2 Health construction**

The client separately creates:

```js
new RedisHealth(this, options.health || {});
```

The `RedisHealth` instance retains the client.

Its current methods obtain thresholds from the client’s normalized options rather than from `RedisHealth.options`.

## **15.3 Client-owned fields**

The client stores these objects in underscore-prefixed fields:

```txt
_observability
_health
```

These fields are internal and should not be treated as stable public access points.

The current client provides public delegation through methods such as:

```txt
runWithContext()
diagnostics()
prometheus()
health()
metrics()
```

The complete delegation and emitted metric/record inventory is documented in Chapter 11.

---

# **16. Ownership Model**

## **16.1 Default construction**

```txt
caller
  │
  ▼
new RedisObservability(options)
  │
  ├─ owns reference to new AsyncLocalStorage
  ├─ owns reference to new RedisMetrics
  └─ owns reference to new FlightRecorder
```

The facade creates the objects, but it does not expose a matching aggregate destruction method.

## **16.2 Injected construction**

```txt
caller-created components
  │
  ├─ AsyncLocalStorage
  ├─ RedisMetrics
  └─ FlightRecorder
  │
  ▼
new RedisObservability({
  context,
  metrics,
  flight
})
  │
  └─ retains references only
```

The facade does not:

* Clone injected objects.
* Reset them.
* Clear them.
* Disable them.
* Replace their configuration.
* Close them.

Ownership remains with the caller that created them.

## **16.3 Separate singleton ownership**

```txt
RedisContext.js module
  │
  └─ owns redisContext singleton
```

The facade does not own or reference that singleton.

## **16.4 Health ownership**

```txt
caller or RawNodeRedis
  │
  └─► new RedisHealth(client, options)
          ├─ retains client reference
          └─ retains options reference
```

`RedisHealth` does not own the client’s sockets, queues, workers, or cleanup lifecycle.

---

# **17. Multiple Instances and Isolation**

Default construction creates isolated in-memory component state.

```js
const first = new RedisObservability();
const second = new RedisObservability();

console.log(first.context === second.context); // false
console.log(first.metrics === second.metrics); // false
console.log(first.flight === second.flight);   // false
```

Metrics written to one default-created registry do not update the other.

Flight records written to one default-created recorder do not appear in the other.

Context stores are also independent.

The exception is the explicitly exported `redisContext` singleton, which is created separately at module scope and shared by code that imports and uses that instance.

---

# **18. Construction Patterns**

## **18.1 Use the complete facade**

Use `RedisObservability` when one object should coordinate raw context, metrics, diagnostic history, snapshots, and Prometheus formatting.

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability = new RedisObservability({
  prefix: 'orders_redis',
  maxSeries: 512,
  limit: 100,
});
```

## **18.2 Use only metrics**

Use `RedisMetrics` independently when context and event history are unnecessary.

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics = new RedisMetrics({
  prefix: 'orders_redis',
  maxSeries: 512,
});
```

## **18.3 Use only bounded event history**

```js
import {
  FlightRecorder,
} from 'rawnode-redis/observability';

const flight = new FlightRecorder({
  limit: 100,
});
```

## **18.4 Use merging context semantics**

Use `RedisContext` when shallow parent-context merging and top-level freezing are required.

```js
import {
  RedisContext,
} from 'rawnode-redis/observability';

const context = new RedisContext();
```

Do not substitute it for `RedisObservability.context`; the facade expects raw `AsyncLocalStorage`.

## **18.5 Use the shared context instance**

```js
import {
  redisContext,
} from 'rawnode-redis/observability';
```

Use this only when intentionally sharing one `RedisContext` object across importing modules.

## **18.6 Add local health projection**

```js
import {
  RedisHealth,
} from 'rawnode-redis/observability';

const health = new RedisHealth(redisClient);
```

Construction alone performs no health check. A report is calculated when a report method is called.

---

# **19. Constructor Validation and Failure Boundary**

The subsystem does not define a general configuration-schema validator.

| Constructor          | Custom construction validation                       |
| -------------------- | ---------------------------------------------------- |
| `RedisObservability` | `instanceof` checks for optional injected components |
| `RedisMetrics`       | No custom options-object validation                  |
| `FlightRecorder`     | No custom options-object validation                  |
| `RedisContext`       | No constructor options                               |
| `RedisHealth`        | No client-shape or options validation                |

Use ordinary objects for constructors that accept options:

```js
new RedisObservability({});
new RedisMetrics({});
new FlightRecorder({});
new RedisHealth(client, {});
```

Passing `undefined` activates default parameters.

Passing `null` to constructors that access option properties can cause an unwrapped JavaScript property-access error.

The constructors do not convert that failure into a RawNode Redis custom error.

---

# **20. Construction Does Not Start Instrumentation**

Construction creates storage primitives. It does not begin observation automatically.

```js
const observability = new RedisObservability();
```

After this statement:

* No command has been counted.
* No histogram observation exists.
* No flight record exists.
* No context is active.
* No Prometheus text has been generated.
* No health object exists.
* No Redis client is attached.
* No Redis server has been contacted.

Callers or current client integration must explicitly invoke the relevant APIs.

```txt
construct
   │
   ▼
empty in-memory state
   │
   ├─ explicit metric update
   ├─ explicit flight record
   ├─ explicit context execution
   └─ explicit snapshot/format request
```

---

# **21. Runtime and Module Compatibility**

The current package metadata declares:

```txt
type: module
Node.js: >=20.0.0
```

The package export map provides `import` targets and does not declare CommonJS `require` targets.

The observability subsystem therefore uses ESM syntax:

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';
```

Direct runtime requirements include:

* `AsyncLocalStorage`.
* `performance.now()`.
* JavaScript `Map`.
* JavaScript arrays.
* `Object.freeze()`.
* ESM imports and exports.

The package metadata currently declares no external dependencies, optional dependencies, or peer dependencies.

This subsystem still depends on the Node.js built-ins listed earlier.

No browser runtime guarantee is established.

---

# **22. Construction Limitations**

| Limitation                                      | Source-backed consequence                                                          |
| ----------------------------------------------- | ---------------------------------------------------------------------------------- |
| No facade default export                        | Imports from `rawnode-redis/observability` must be named                           |
| No aggregate cleanup method                     | Component state must be reset or cleared individually                              |
| Injection uses `instanceof`                     | Duck-typed replacements are ignored                                                |
| Component configuration is top-level            | Plain nested `metrics` and `flight` option objects are not consumed                |
| Shared `enabled` option                         | It affects both default metrics and default flight recording                       |
| No `RedisHealth` inside facade                  | Health must be constructed separately                                              |
| Raw facade context only                         | `RedisObservability.context` is not a `RedisContext`                               |
| Disabled components still allocate state        | Maps and, with a positive limit, the flight array are still constructed            |
| No client attachment during direct construction | Instrumentation remains explicit                                                   |
| No constructor schema validation                | Invalid native values can propagate JavaScript errors                              |
| No component-default re-export                  | Component default imports are not available from the package observability subpath |
| `DEFAULT_BUCKETS` is component-only             | It is not available from the package root or observability entrypoint              |

---

# **23. Construction Summary**

The package boundary is:

```txt
rawnode-redis
        │
        └─ export * from observability/index.js

rawnode-redis/observability
        │
        └─ observability/index.js
```

The facade boundary is:

```txt
new RedisObservability(options)
        │
        ├─ raw AsyncLocalStorage
        ├─ RedisMetrics
        └─ FlightRecorder
```

The independent exports are:

```txt
RedisContext / redisContext
RedisHealth
formatPrometheus
```

The central construction rules are:

1. `RedisObservability` exposes named exports only.
2. Package users can import the seven entrypoint symbols from either the package root or the dedicated observability subpath.
3. The facade accepts only actual `AsyncLocalStorage`, `RedisMetrics`, and `FlightRecorder` instances for injection.
4. Default-created metrics and flight components receive the same top-level options object.
5. `enabled` therefore affects both default-created components.
6. `RedisContext` is a separate wrapper and is not used by the facade.
7. `redisContext` is constructed once at module evaluation.
8. `RedisHealth` is constructed separately and retains a client-like reference.
9. Construction allocates only in-memory JavaScript state.
10. No Redis socket, exporter, worker, event emitter, or background collection loop is created.

Reply: “Begin Chapter 3” to continue.
