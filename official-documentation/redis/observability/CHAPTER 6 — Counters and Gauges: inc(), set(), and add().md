# **RawNode Redis — Observability Documentation**

## **CHAPTER 6 — Counters and Gauges: `inc()`, `set()`, and `add()`**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Introduction**

`RedisMetrics` provides three synchronous methods for counter and gauge measurements:

```js
inc(name, value = 1, labels = undefined)
set(name, value, labels = undefined)
add(name, value, labels = undefined)
```

Their responsibilities are distinct:

* `inc()` creates or increments a **counter** series.
* `set()` creates or replaces a **gauge** series value.
* `add()` creates or incrementally adjusts a **gauge** series.

All three methods:

* Operate entirely in process.
* Normalize metric names and labels.
* Use the registry-wide series-admission budget.
* Mutate a `Map` synchronously.
* Return a JavaScript number.
* Perform no Redis command or network operation.
* Return no Promise.
* Emit no event.
* Apply no automatic redaction.
* Enforce no metric-name or unit schema beyond the source-defined sanitizer.

> **Important semantic boundary**
>
> The class calls one registry a counter registry, but `inc()` does not enforce monotonicity. Negative, fractional, and non-finite numeric values are accepted when JavaScript coercion produces them.

---

# **2. What Problem Do Counters and Gauges Solve?**

Operational measurements generally fall into two arithmetic models.

## **2.1 Challenge 1 — Event totals need accumulation**

Applications may need to retain totals such as:

```txt
commands attempted
operations completed
timeouts observed
admission failures
late replies
```

A counter operation needs to find the existing series and add a delta to its current value.

`inc()` provides that behavior.

## **2.2 Challenge 2 — Current values need replacement**

Some measurements represent a value at the current moment:

```txt
pending commands
queue depth
active workers
open resources
current backlog
```

These values may rise or fall and may be recalculated from another data structure.

`set()` replaces the previous gauge value with a newly supplied value.

## **2.3 Challenge 3 — Current values may also change by deltas**

Some callers do not recalculate an authoritative total. Instead, they know that a current value changed by a relative amount:

```txt
one operation started       +1
one operation completed     -1
three items entered queue   +3
two items left queue        -2
```

`add()` applies the supplied delta to the current gauge value.

## **2.4 Challenge 4 — Equivalent labels must address one series**

Calls with equivalent normalized names and labels must update the same stored entry rather than create another variable.

All three methods use the registry’s normalized series identity:

```txt
normalized prefixed name
        +
normalized label set
        +
metric-type Map
```

## **2.5 Challenge 5 — Dynamic series creation needs admission control**

Creating a new label combination consumes another registry entry.

All three methods call the shared admission mechanism before creating a new series. Existing series remain updateable after the budget is reached.

---

# **These methods provide three explicit numeric mutation models.**

## **✓ `inc()` — accumulate a counter**

```txt
counter = counter + delta
```

## **✓ `set()` — replace a gauge**

```txt
gauge = supplied value
```

## **✓ `add()` — adjust a gauge**

```txt
gauge = gauge + delta
```

---

# **3. Choosing the Correct Method**

| Requirement                                  | Method  | Mutation                          |
| -------------------------------------------- | ------- | --------------------------------- |
| Count another occurrence                     | `inc()` | Adds `1` by default               |
| Add several occurrences at once              | `inc()` | Adds the supplied value           |
| Replace a current measurement                | `set()` | Discards the previous gauge value |
| Increase a current measurement relatively    | `add()` | Adds a positive delta             |
| Decrease a current measurement relatively    | `add()` | Adds a negative delta             |
| Force counter monotonicity                   | None    | ❌ Not implemented                 |
| Delete one counter or gauge series           | None    | ❌ Not implemented                 |
| Atomically update another process’s registry | None    | ❌ Not implemented                 |

A typical interpretation is:

```txt
inc()  → cumulative activity
set()  → authoritative current state
add()  → relative current-state adjustment
```

That interpretation is a caller convention. The implementation does not validate whether a metric name is being used appropriately.

---

# **4. Public API Overview**

`RedisMetrics` is available as a package-public named export through both the package root and the dedicated observability subpath.

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';
```

## **4.1 Counter and gauge method matrix**

| Member  | Kind   | Purpose                       | Returns                | Side effects                       | Stability           |
| ------- | ------ | ----------------------------- | ---------------------- | ---------------------------------- | ------------------- |
| `inc()` | Method | Adds to a counter series      | Updated counter number | Creates or mutates a counter entry | Public instance API |
| `set()` | Method | Replaces a gauge series value | Stored gauge number    | Creates or replaces a gauge entry  | Public instance API |
| `add()` | Method | Adds to a gauge series        | Updated gauge number   | Creates or mutates a gauge entry   | Public instance API |

## **4.2 Map ownership**

The methods write to:

```txt
inc()        ─► counters Map

set()        ─┐
              ├─► gauges Map
add()        ─┘
```

Counters and gauges do not share stored entries.

`set()` and `add()` do share gauge entries.

---

# **5. Shared Mutation Pipeline**

For enabled registries, each method follows this general flow:

```txt
method call
    │
    ├─► resolve method-specific overload
    │
    ├─► normalize and prefix metric name
    │
    ├─► normalize labels
    │      ├─ sort source keys
    │      ├─ sanitize keys
    │      ├─ omit undefined/null/""
    │      ├─ stringify retained values
    │      └─ freeze normalized object
    │
    ├─► construct internal series key
    │
    ├─► check target Map for existing key
    │      ├─ existing ─► admit
    │      └─ new ─────► check shared maxSeries budget
    │
    ├─► coerce numeric value
    │
    ├─► mutate target Map
    │
    └─► return resulting number
```

The target Map affects series identity:

```txt
same name + same labels in counters Map
```

is separate from:

```txt
same name + same labels in gauges Map
```

---

# **6. `inc()` — Counter Increment**

## **6.1 Signature**

```js
inc(name, value = 1, labels = undefined)
```

The source also implements this convenience form:

```js
inc(name, labelsObject)
```

## **6.2 Purpose**

Creates or updates one counter entry.

Its arithmetic is:

```js
entry.value += Number(value) || 0;
```

The resulting value is stored and returned.

## **6.3 Parameters**

| Parameter | Default           | Source behavior                                                       |   |                                 |
| --------- | ----------------- | --------------------------------------------------------------------- | - | ------------------------------- |
| `name`    | No formal default | Sanitized and prefixed; falsy values become `metric` before prefixing |   |                                 |
| `value`   | `1`               | Converted with `Number(value)                                         |   | 0` unless interpreted as labels |
| `labels`  | `undefined`       | Normalized into a frozen label object                                 |   |                                 |

Because JavaScript default parameters apply to explicit `undefined`, both calls increment by one:

```js
metrics.inc('requests_total');
metrics.inc('requests_total', undefined);
```

## **6.4 Exact labels overload**

The second argument becomes `labels` when all of these conditions are true:

```txt
value is truthy
typeof value === "object"
labels === undefined
```

The method then sets:

```txt
labels = value
value = 1
```

Example:

```js
metrics.inc(
  'requests_total',
  {
    route: '/orders',
    outcome: 'resolved',
  },
);
```

This is equivalent to:

```js
metrics.inc(
  'requests_total',
  1,
  {
    route: '/orders',
    outcome: 'resolved',
  },
);
```

## **6.5 Overload limitations**

The overload is based on JavaScript object identity, not on a plain-object check.

These truthy values are also objects and are therefore interpreted as labels when supplied as the second and final argument:

```txt
arrays
Buffer instances
Date instances
Map instances
boxed primitives
class instances
```

Their enumerable keys are then processed as labels.

Use an ordinary object for predictable behavior:

```js
{
  command: 'GET',
  outcome: 'resolved',
}
```

A second argument of `null` does not activate the overload because `null` is falsy.

## **6.6 Return value**

Returns the updated counter value.

```js
const metrics = new RedisMetrics();

console.log(
  metrics.inc('operations_total'),
);
// 1

console.log(
  metrics.inc('operations_total', 4),
);
// 5
```

The return value is a number, not a counter entry object.

## **6.7 New-series behavior**

When the series does not exist and is admitted, its initial state is:

```js
{
  name: normalizedMetricName,
  labels: normalizedLabels,
  value: 0,
}
```

The supplied delta is then added.

```js
const result = metrics.inc(
  'operations_total',
  3,
  {
    component: 'cache',
  },
);

console.log(result);
// 3
```

## **6.8 Existing-series behavior**

The existing entry object is retrieved and its `value` property is mutated.

```js
const metrics = new RedisMetrics();

metrics.inc(
  'operations_total',
  2,
  {
    component: 'cache',
  },
);

const result = metrics.inc(
  'operations_total',
  5,
  {
    component: 'cache',
  },
);

console.log(result);
// 7
```

Equivalent normalized label sets address the same entry regardless of source property order:

```js
metrics.inc('requests_total', 1, {
  command: 'GET',
  outcome: 'resolved',
});

metrics.inc('requests_total', 1, {
  outcome: 'resolved',
  command: 'GET',
});
```

The resulting counter value is `2`.

## **6.9 Negative values**

Negative deltas are accepted.

```js
const metrics = new RedisMetrics();

metrics.inc('operations_total', 10);

const result = metrics.inc(
  'operations_total',
  -3,
);

console.log(result);
// 7
```

The method does not:

* Reject negative values.
* Clamp at zero.
* Mark a counter invalid.
* Prevent a counter from decreasing.

> **Counter monotonicity**
>
> Monotonic counter semantics are not enforced by `RedisMetrics`. Callers must avoid negative deltas when monotonicity is required.

## **6.10 Fractional values**

Fractional numbers are accepted.

```js
metrics.inc('work_units_total', 0.25);
metrics.inc('work_units_total', 0.5);

console.log(
  metrics.snapshot().counters[0].value,
);
// 0.75
```

The implementation does not require integer increments.

## **6.11 Zero and nonnumeric deltas**

A delta that converts to zero still creates a new counter series when it is admitted.

```js
const metrics = new RedisMetrics();

const result = metrics.inc(
  'operations_total',
  'not-a-number',
);

console.log(result);
// 0

console.log(metrics.snapshot().counters.length);
// 1
```

The series occupies one position in the shared cardinality budget even though its value is zero.

---

# **7. `inc()` Overload Matrix**

| Call                             | Interpretation                    |                          Delta | Labels                  |    |                |
| -------------------------------- | --------------------------------- | -----------------------------: | ----------------------- | -- | -------------- |
| `inc(name)`                      | Default increment                 |                            `1` | Empty                   |    |                |
| `inc(name, undefined)`           | Default increment                 |                            `1` | Empty                   |    |                |
| `inc(name, 5)`                   | Numeric form                      |                            `5` | Empty                   |    |                |
| `inc(name, 5, labels)`           | Numeric form                      |                            `5` | Supplied labels         |    |                |
| `inc(name, labelsObject)`        | Labels overload                   |                            `1` | Second argument         |    |                |
| `inc(name, {})`                  | Labels overload                   |                            `1` | Empty normalized labels |    |                |
| `inc(name, null)`                | Numeric form                      |                            `0` | Empty                   |    |                |
| `inc(name, false)`               | Numeric form                      |                            `0` | Empty                   |    |                |
| `inc(name, true)`                | Numeric form                      |                            `1` | Empty                   |    |                |
| `inc(name, '2.5')`               | Numeric form                      |                          `2.5` | Empty                   |    |                |
| `inc(name, 'invalid')`           | Numeric form                      |                            `0` | Empty                   |    |                |
| `inc(name, objectValue, labels)` | Numeric form, not labels overload | Result of `Number(objectValue) |                         | 0` | Third argument |

The overload does not activate when the third argument is supplied, even when the second argument is an object.

---

# **8. Counter Snapshot Shape**

A counter appears in `snapshot().counters` as:

```js
{
  name: 'rawnode_redis_requests_total',
  labels: {
    command: 'GET',
    outcome: 'resolved',
  },
  value: 12,
}
```

The snapshot entry is newly created.

The snapshot’s `labels` object is also a new plain-object copy and is not the frozen normalized object retained internally.

```js
const snapshot = metrics.snapshot();

snapshot.counters[0].value = 999;
snapshot.counters[0].labels.command = 'CHANGED';
```

Those changes do not update the registry.

---

# **9. `set()` — Gauge Replacement**

## **9.1 Signature**

```js
set(name, value, labels = undefined)
```

The current implementation also supports an alternate argument order:

```js
set(name, labelsObject, actualValue)
```

This overload has exact, narrow selection conditions.

## **9.2 Purpose**

Creates or replaces a gauge entry.

Its stored numeric value is:

```js
Number(value) || 0
```

Unlike `add()`, `set()` does not incorporate the previous gauge value.

## **9.3 Standard argument order**

The normal form is:

```js
set(name, value, labels)
```

Example:

```js
const metrics = new RedisMetrics();

const result = metrics.set(
  'pending_commands',
  7,
  {
    queue: 'main',
  },
);

console.log(result);
// 7
```

## **9.4 Alternate argument order**

The alternate form is:

```js
set(name, labelsObject, actualValue)
```

It is selected only when all four conditions are true:

```txt
the second argument is truthy
typeof the second argument === "object"
the third argument is not undefined
typeof the third argument !== "object"
```

Example:

```js
const metrics = new RedisMetrics();

const result = metrics.set(
  'pending_commands',
  {
    queue: 'main',
  },
  7,
);

console.log(result);
// 7
```

After overload resolution, the method behaves as though it received:

```js
set(
  'pending_commands',
  7,
  {
    queue: 'main',
  },
);
```

## **9.5 Why the overload is unusual**

`inc()` supports:

```js
inc(name, labelsObject)
```

as a one-unit increment.

`set()` does **not** treat a two-argument object call as labels with an implied value.

This call does not mean “set a labeled gauge”:

```js
metrics.set(
  'pending_commands',
  {
    queue: 'main',
  },
);
```

Because the third argument is `undefined`, the alternate overload is not selected.

The second argument remains the numeric `value`. A normal plain object typically converts to `NaN`, which becomes `0`, and the gauge has no labels.

The resulting effective call is equivalent to:

```js
metrics.set(
  'pending_commands',
  0,
  undefined,
);
```

> **Common trap**
>
> `set(name, labelsObject)` is not a supported labels-only shorthand. Supply the value explicitly in either documented argument order.

## **9.6 Exact overload exclusions**

The alternate form is not selected when the third argument is an object.

That includes:

```txt
plain objects
arrays
Map instances
Date instances
null
```

Although `null` is falsy, its `typeof` result is `"object"`.

For example:

```js
metrics.set(
  'pending_commands',
  {
    queue: 'main',
  },
  null,
);
```

does not use the alternate form.

The second argument remains the value, and `null` becomes the labels input. The normal plain-object value typically coerces to `0`, while `null` normalizes to an empty label set.

## **9.7 Replacement behavior**

`set()` creates a new gauge entry object on every admitted call:

```js
{
  name: metric,
  labels: normalized,
  value: Number(value) || 0,
}
```

It then writes that object to the gauge Map.

```js
const metrics = new RedisMetrics();

metrics.set(
  'pending_commands',
  10,
  {
    queue: 'main',
  },
);

metrics.set(
  'pending_commands',
  3,
  {
    queue: 'main',
  },
);

console.log(
  metrics.snapshot().gauges[0].value,
);
// 3
```

The second call replaces `10`; it does not add `3`.

## **9.8 Return value**

Returns the stored numeric value.

```js
console.log(
  metrics.set('queue_depth', '12'),
);
// 12
```

The return value is not an indication that the series definitely exists when the registry is disabled. Disabled behavior is documented later in this chapter.

## **9.9 Missing value**

`set()` does not define a default for `value`.

Calling:

```js
metrics.set('queue_depth');
```

converts `undefined` to zero and creates an unlabeled zero-valued gauge when admitted.

```js
console.log(
  metrics.set('queue_depth'),
);
// 0

console.log(
  metrics.snapshot().gauges.length,
);
// 1
```

## **9.10 Negative and fractional values**

Gauge values are not restricted.

```js
metrics.set('temperature_delta', -2.5);

console.log(
  metrics.snapshot().gauges[0].value,
);
// -2.5
```

The method applies no minimum, maximum, integer, or sign validation.

---

# **10. `set()` Argument-Resolution Matrix**

| Call                                   | Overload selected? | Effective value | Effective labels |
| -------------------------------------- | -----------------: | --------------: | ---------------- |
| `set(name, 7)`                         |                 No |             `7` | Empty            |
| `set(name, 7, labelsObject)`           |                 No |             `7` | Third argument   |
| `set(name, labelsObject, 7)`           |                Yes |             `7` | Second argument  |
| `set(name, labelsObject, 0)`           |                Yes |             `0` | Second argument  |
| `set(name, labelsObject, false)`       |                Yes |             `0` | Second argument  |
| `set(name, labelsObject, '')`          |                Yes |             `0` | Second argument  |
| `set(name, labelsObject)`              |                 No |     Usually `0` | Empty            |
| `set(name, labelsObject, undefined)`   |                 No |     Usually `0` | Empty            |
| `set(name, labelsObject, null)`        |                 No |     Usually `0` | Empty            |
| `set(name, labelsObject, otherObject)` |                 No |     Usually `0` | `otherObject`    |
| `set(name)`                            |                 No |             `0` | Empty            |

“Usually `0`” reflects the ordinary result of converting a plain object with `Number()`. Objects with custom primitive-conversion behavior can produce another number or throw.

---

# **11. Recommended `set()` Forms**

For the clearest call sites, use the standard order:

```js
metrics.set(
  'pending_commands',
  7,
  {
    queue: 'main',
  },
);
```

The alternate order is source-supported:

```js
metrics.set(
  'pending_commands',
  {
    queue: 'main',
  },
  7,
);
```

However, its overload conditions depend on the JavaScript type of the third argument. The standard order does not have that ambiguity.

---

# **12. `add()` — Relative Gauge Adjustment**

## **12.1 Signature**

```js
add(name, value, labels = undefined)
```

## **12.2 Purpose**

Creates or updates a gauge by adding a delta to its current value.

Its arithmetic is:

```js
entry.value += Number(value) || 0;
```

The resulting gauge value is stored and returned.

## **12.3 No labels overload**

`add()` has no equivalent to:

```js
inc(name, labelsObject)
```

and no equivalent to the alternate `set()` order.

This call does not add one to a labeled gauge:

```js
metrics.add(
  'in_flight_operations',
  {
    operation: 'GET',
  },
);
```

The object occupies the `value` position. With an ordinary plain object, it converts to zero, while the labels remain empty.

Use:

```js
metrics.add(
  'in_flight_operations',
  1,
  {
    operation: 'GET',
  },
);
```

## **12.4 New-series behavior**

A missing gauge begins at zero before the supplied delta is applied.

```js
const metrics = new RedisMetrics();

const result = metrics.add(
  'in_flight_operations',
  3,
  {
    operation: 'GET',
  },
);

console.log(result);
// 3
```

## **12.5 Existing-series behavior**

An existing gauge entry object is retrieved and mutated.

```js
const metrics = new RedisMetrics();

metrics.add(
  'in_flight_operations',
  1,
  {
    operation: 'GET',
  },
);

const result = metrics.add(
  'in_flight_operations',
  2,
  {
    operation: 'GET',
  },
);

console.log(result);
// 3
```

## **12.6 Negative deltas**

Negative adjustments are accepted.

```js
const metrics = new RedisMetrics();

metrics.add(
  'in_flight_operations',
  3,
);

const result = metrics.add(
  'in_flight_operations',
  -1,
);

console.log(result);
// 2
```

The result can become negative:

```js
metrics.add('in_flight_operations', -5);

console.log(
  metrics.snapshot().gauges[0].value,
);
// -3
```

The method does not clamp gauges at zero.

## **12.7 Missing value**

`add()` has no default for `value`.

```js
const result = metrics.add('queue_depth');

console.log(result);
// 0
```

When the series is new and admitted, this still creates an unlabeled zero-valued gauge.

## **12.8 Return value**

Returns the updated gauge value.

```js
metrics.set('queue_depth', 10);

console.log(
  metrics.add('queue_depth', -4),
);
// 6
```

---

# **13. How `set()` and `add()` Interact**

Both methods use the same `gauges` Map.

For the same normalized name and label set:

```txt
set() and add() address the same gauge entry
```

## **13.1 Set, then add**

```js
const metrics = new RedisMetrics();

metrics.set(
  'queue_depth',
  10,
  {
    queue: 'main',
  },
);

const result = metrics.add(
  'queue_depth',
  -3,
  {
    queue: 'main',
  },
);

console.log(result);
// 7
```

## **13.2 Add, then set**

```js
metrics.add(
  'queue_depth',
  5,
  {
    queue: 'main',
  },
);

metrics.set(
  'queue_depth',
  2,
  {
    queue: 'main',
  },
);

console.log(
  metrics.snapshot().gauges[0].value,
);
// 2
```

The final `set()` discards the previously accumulated value.

## **13.3 Different labels create different gauges**

```js
const metrics = new RedisMetrics();

metrics.set(
  'queue_depth',
  4,
  {
    queue: 'main',
  },
);

metrics.set(
  'queue_depth',
  2,
  {
    queue: 'offline',
  },
);

console.log(
  metrics.snapshot().gauges,
);
// [
//   {
//     name: 'rawnode_redis_queue_depth',
//     labels: { queue: 'main' },
//     value: 4
//   },
//   {
//     name: 'rawnode_redis_queue_depth',
//     labels: { queue: 'offline' },
//     value: 2
//   }
// ]
```

Each normalized label combination consumes another series position.

---

# **14. Counter and Gauge Type Separation**

A counter and gauge can use the same normalized name and labels because they reside in different Maps.

```js
const metrics = new RedisMetrics();

metrics.inc(
  'operations',
  1,
  {
    component: 'cache',
  },
);

metrics.set(
  'operations',
  7,
  {
    component: 'cache',
  },
);

const snapshot = metrics.snapshot();

console.log(snapshot.counters.length);
// 1

console.log(snapshot.gauges.length);
// 1
```

This consumes two entries from the shared series budget.

The class does not:

* Detect the cross-type name collision.
* Reject the second metric type.
* Rename either series.
* Decide which semantic type is correct.

> **Prometheus exposure warning**
>
> Reusing one normalized metric name across different metric-type Maps can produce conflicting exposition. `RedisMetrics` does not prevent this.

---

# **15. Exact Numeric Coercion**

All three methods ultimately use:

```js
Number(value) || 0
```

The important exception is the `inc()` object-as-labels overload, which can replace `value` with `1` before numeric conversion.

## **15.1 General coercion matrix**

| Input       |                               Numeric result |   |             |
| ----------- | -------------------------------------------: | - | ----------- |
| `12`        |                                         `12` |   |             |
| `-3`        |                                         `-3` |   |             |
| `0`         |                                          `0` |   |             |
| `-0`        |                            `0` through the ` |   | 0` fallback |
| `1.5`       |                                        `1.5` |   |             |
| `'12'`      |                                         `12` |   |             |
| `'1.5'`     |                                        `1.5` |   |             |
| `''`        |                                          `0` |   |             |
| `'invalid'` |                                          `0` |   |             |
| `true`      |                                          `1` |   |             |
| `false`     |                                          `0` |   |             |
| `null`      |                                          `0` |   |             |
| `undefined` |         `0`, except `inc()` defaulting rules |   |             |
| `NaN`       |                                          `0` |   |             |
| `Infinity`  |                                   `Infinity` |   |             |
| `-Infinity` |                                  `-Infinity` |   |             |
| `1n`        | `1` through JavaScript `Number()` conversion |   |             |
| `Symbol()`  |      Synchronous `TypeError` from `Number()` |   |             |

> ⚠️ **External JavaScript behavior**
>
> Conversion of objects, BigInts, symbols, boxed primitives, proxies, and custom `valueOf()` or `toString()` implementations is governed by JavaScript.

## **15.2 `inc()` defaulting distinction**

Because `inc()` declares:

```js
value = 1
```

both an omitted value and explicit `undefined` become `1` before the method body runs.

```js
metrics.inc('events_total');
metrics.inc('events_total', undefined);
```

Each call adds one.

By contrast:

```js
metrics.set('current_value', undefined);
metrics.add('current_value', undefined);
```

each uses a numeric value of zero.

## **15.3 Non-finite arithmetic**

The input coercion does not reject `Infinity` or `-Infinity`.

For accumulated methods, ordinary JavaScript arithmetic applies:

```js
const metrics = new RedisMetrics();

metrics.inc('operations_total', Infinity);
metrics.inc('operations_total', -Infinity);
```

The resulting counter becomes `NaN` because:

```js
Infinity + -Infinity
```

is `NaN`.

The accumulated result is not passed back through `Number(value) || 0`.

The same caveat applies to `add()`.

## **15.4 Object conversion and overloads**

A numeric-looking object can be interpreted differently by each method.

For example:

```js
const boxed = new Number(4);
```

With:

```js
metrics.inc('counter', boxed);
```

`boxed` is treated as a labels object and the counter increments by one.

With:

```js
metrics.add('gauge', boxed);
```

there is no overload, so `Number(boxed)` produces `4`.

Use primitive numbers for unambiguous numeric behavior.

---

# **16. Names and Labels**

Chapter 5 documents the registry identity model in full. The rules directly affect all three methods.

## **16.1 Metric names**

Metric names are:

1. Converted to strings.
2. Sanitized by replacing unsupported characters with `_`.
3. Prefixed unless already beginning with `<prefix>_`.

Example:

```js
const metrics = new RedisMetrics({
  prefix: 'checkout.redis',
});

metrics.inc('requests-total');

console.log(
  metrics.snapshot().counters[0].name,
);
// 'checkout_redis_requests_total'
```

## **16.2 Label keys**

Label keys are sanitized using the same replacement rule.

```js
metrics.inc(
  'requests_total',
  1,
  {
    'http.method': 'GET',
  },
);
```

produces:

```js
{
  http_method: 'GET',
}
```

## **16.3 Label values**

Label values are:

* Omitted when `undefined`.
* Omitted when `null`.
* Omitted when `''`.
* Otherwise converted with `String()`.

```js
metrics.set(
  'queue_depth',
  4,
  {
    shard: 0,
    saturated: false,
    omitted: '',
  },
);
```

stores:

```js
{
  saturated: 'false',
  shard: '0',
}
```

Source keys are sorted before normalization.

## **16.4 No input mutation**

The caller’s labels object is not frozen or modified.

```js
const labels = {
  queue: 'main',
};

metrics.set(
  'queue_depth',
  4,
  labels,
);

console.log(Object.isFrozen(labels));
// false
```

A separate normalized label object is created and frozen internally.

## **16.5 Getter and conversion side effects**

Normalizing an object uses:

```txt
Object.keys()
sorted key traversal
property reads
String(value)
```

Property getters and proxy traps may execute.

A getter or string-conversion method that throws causes the metric method to throw synchronously.

---

# **17. Disabled Registry Behavior**

A registry is disabled only when constructed with:

```js
new RedisMetrics({
  enabled: false,
});
```

Disabled behavior differs by method.

## **17.1 Disabled return matrix**

| Method  |         Disabled return | Numeric conversion performed? | Map mutation? |     |    |
| ------- | ----------------------: | ----------------------------: | ------------: | --- | -- |
| `inc()` |                     `0` |                            No |            No |     |    |
| `set()` | `Number(effectiveValue) |                               |            0` | Yes | No |
| `add()` |                     `0` |                            No |            No |     |    |

For `set()`, “effective value” means the value remaining after its alternate-overload resolution.

## **17.2 Disabled `inc()`**

```js
const metrics = new RedisMetrics({
  enabled: false,
});

console.log(
  metrics.inc('requests_total', 10),
);
// 0
```

The method performs no:

* Name normalization.
* Label normalization.
* Series admission.
* Counter mutation.
* Numeric conversion after its overload check.

## **17.3 Disabled `set()`**

```js
const metrics = new RedisMetrics({
  enabled: false,
});

console.log(
  metrics.set('queue_depth', 10),
);
// 10
```

No gauge is stored:

```js
console.log(
  metrics.snapshot().gauges,
);
// []
```

The returned `10` is only the coerced input value.

It is not proof that the metric was written.

The alternate overload is resolved before the disabled check:

```js
console.log(
  metrics.set(
    'queue_depth',
    {
      queue: 'main',
    },
    7,
  ),
);
// 7
```

The labels are still not normalized or stored.

## **17.4 Disabled `add()`**

```js
console.log(
  metrics.add('queue_depth', 10),
);
// 0
```

No numeric conversion or map mutation occurs after the enabled check.

## **17.5 Disabled snapshot**

```js
console.log(metrics.snapshot());
// {
//   enabled: false,
//   prefix: 'rawnode_redis',
//   createdAt: <number>,
//   uptimeMs: <number>,
//   droppedSeries: 0,
//   counters: [],
//   gauges: [],
//   histograms: []
// }
```

---

# **18. Series Admission and Return Values**

All three methods use the shared registry admission budget.

## **18.1 Existing series**

An existing series is always admitted by `_admit()`.

This remains true after the registry reaches `maxSeries`.

## **18.2 New series**

For a new series, the method computes:

```js
this.counters.size
+ this.gauges.size
+ this.histograms.size
```

When the total is at or above `maxSeries`:

* `droppedSeries` increments.
* No entry is created.
* The method returns `0`.

## **18.3 Rejection example**

```js
const metrics = new RedisMetrics({
  maxSeries: 32,
});

for (let index = 0; index < 32; index++) {
  metrics.inc(
    'requests_total',
    1,
    {
      route: `/route-${index}`,
    },
  );
}

const denied = metrics.inc(
  'requests_total',
  1,
  {
    route: '/overflow',
  },
);

console.log(denied);
// 0

console.log(
  metrics.snapshot().droppedSeries,
);
// 1
```

## **18.4 Existing series still updates**

```js
const existing = metrics.inc(
  'requests_total',
  1,
  {
    route: '/route-0',
  },
);

console.log(existing);
// 2
```

## **18.5 `0` is an ambiguous return value**

A result of `0` can mean several things.

### For `inc()`

It may mean:

* The registry is disabled.
* A new series was denied.
* The delta was zero.
* The delta was nonnumeric and became zero.
* A negative delta brought the counter to zero.

### For `set()`

It may mean:

* The supplied value became zero.
* A new series was denied.
* The disabled registry returned the coerced zero value.
* The supplied value was missing.

### For `add()`

It may mean:

* The registry is disabled.
* A new series was denied.
* The delta was zero.
* The updated gauge became zero.

No method returns a separate admission boolean.

Use `snapshot()` to inspect:

```txt
droppedSeries
the relevant series array
the retained value
```

when admission status must be distinguished from a valid zero.

## **18.6 Nonzero disabled `set()` is also ambiguous**

A disabled `set()` can return a nonzero number even though no series was stored.

```js
const metrics = new RedisMetrics({
  enabled: false,
});

console.log(
  metrics.set('queue_depth', 9),
);
// 9

console.log(
  metrics.snapshot().gauges.length,
);
// 0
```

Return values should not be used as write-confirmation signals.

---

# **19. Evaluation Order**

Evaluation order affects errors and work performed.

## **19.1 `inc()`**

```txt
resolve object-as-labels overload
        │
        ├─ disabled ─► return 0
        │
        ▼
normalize name and labels
        │
        ▼
admission check
        │
        ├─ denied ─► return 0
        │
        ▼
Number(value) || 0
        │
        ▼
update counter
```

A disabled or denied call does not perform numeric conversion.

## **19.2 `set()`**

```txt
resolve alternate argument order
        │
        ├─ disabled ─► Number(value) || 0, then return
        │
        ▼
normalize name and labels
        │
        ▼
admission check
        │
        ├─ denied ─► return 0
        │
        ▼
Number(value) || 0
        │
        ▼
replace gauge entry
```

Disabled `set()` can therefore still throw during unusual numeric conversion.

## **19.3 `add()`**

```txt
disabled?
    │
    ├─ yes ─► return 0
    │
    ▼
normalize name and labels
    │
    ▼
admission check
    │
    ├─ denied ─► return 0
    │
    ▼
Number(value) || 0
    │
    ▼
update gauge
```

## **19.4 Admission occurs before numeric conversion**

For enabled registries, a denied new series returns `0` before its numeric value is converted.

By contrast, name and label normalization have already occurred.

This means:

* A problematic label getter can throw before admission rejection.
* A problematic numeric value is not evaluated when the new series is denied.
* An existing admitted series proceeds to numeric conversion.

---

# **20. Error Behavior**

These methods define no custom errors.

All failures are synchronous.

## **20.1 Error matrix**

| Failure source                       | Applicable methods                                   | Behavior                                 |
| ------------------------------------ | ---------------------------------------------------- | ---------------------------------------- |
| Metric-name conversion throws        | All enabled calls                                    | Synchronous exception propagates         |
| `Object.keys(labels)` throws         | All enabled calls with object labels                 | Synchronous exception propagates         |
| Label property getter throws         | All enabled calls with retained label key            | Synchronous exception propagates         |
| Label `String()` conversion throws   | All enabled calls with affected label                | Synchronous exception propagates         |
| Numeric `Number()` conversion throws | Admitted `inc()`, `set()`, `add()`; disabled `set()` | Synchronous exception propagates         |
| Registry Map was directly corrupted  | Any affected method                                  | Native JavaScript behavior may propagate |

## **20.2 Symbol values**

`Number(Symbol())` throws a native `TypeError`.

```js
const metrics = new RedisMetrics();

metrics.set(
  'current_value',
  Symbol('value'),
);
// Throws synchronously.
```

A disabled `set()` also performs this numeric conversion and can throw.

Disabled `inc()` and `add()` return before numeric conversion.

## **20.3 No Promise rejection**

These methods do not return Promises.

Use ordinary synchronous error handling when accepting unusual caller-provided objects:

```js
try {
  metrics.set(
    'current_value',
    Symbol('value'),
  );
} catch (error) {
  console.error(error);
}
```

## **20.4 No error event**

`RedisMetrics` is not an `EventEmitter`.

It emits no `error`, `drop`, `counter`, or `gauge` event.

---

# **21. State Mutation and Ownership**

## **21.1 `inc()`**

For an existing series:

* Reads the retained counter entry.
* Mutates its `value`.
* Writes the same entry reference back to the Map.

For a new series:

* Creates a new counter entry.
* Stores it in `counters`.

## **21.2 `set()`**

For every admitted call:

* Creates a new gauge entry object.
* Replaces any previous gauge entry at the same key.

## **21.3 `add()`**

For an existing series:

* Reads the retained gauge entry.
* Mutates its `value`.
* Writes the same entry reference back to the Map.

For a new series:

* Creates a new gauge entry starting at zero.
* Applies the supplied delta.
* Stores the entry.

## **21.4 Caller inputs**

The methods do not intentionally mutate:

```txt
name input
labels input
numeric input
```

However, caller-defined conversion methods and property getters may execute.

## **21.5 No per-series cleanup**

The class has no supported method to delete one counter or gauge.

All retained series remain until:

```js
metrics.reset();
```

`reset()` clears counters, gauges, histograms, and drop accounting together.

---

# **22. Counter and Gauge Snapshot Example**

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics = new RedisMetrics({
  prefix: 'orders_redis',
});

metrics.inc(
  'commands_total',
  1,
  {
    command: 'GET',
    outcome: 'resolved',
  },
);

metrics.set(
  'pending_commands',
  4,
  {
    queue: 'main',
  },
);

metrics.add(
  'pending_commands',
  -1,
  {
    queue: 'main',
  },
);

const snapshot = metrics.snapshot();

console.log(snapshot.counters);
// [
//   {
//     name: 'orders_redis_commands_total',
//     labels: {
//       command: 'GET',
//       outcome: 'resolved'
//     },
//     value: 1
//   }
// ]

console.log(snapshot.gauges);
// [
//   {
//     name: 'orders_redis_pending_commands',
//     labels: {
//       queue: 'main'
//     },
//     value: 3
//   }
// ]

metrics.reset();
```

No network cleanup is required. `reset()` is an optional state reset, not a socket or worker cleanup operation.

---

# **23. Operation-Tracking Pattern**

A gauge can represent active work by pairing positive and negative `add()` calls.

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics = new RedisMetrics({
  prefix: 'application_redis',
});

async function runObservedOperation(
  operation,
  handler,
) {
  metrics.add(
    'in_flight_operations',
    1,
    {
      operation,
    },
  );

  metrics.inc(
    'operations_total',
    1,
    {
      operation,
      stage: 'started',
    },
  );

  try {
    const result = await handler();

    metrics.inc(
      'operations_total',
      1,
      {
        operation,
        outcome: 'resolved',
      },
    );

    return result;
  } catch (error) {
    metrics.inc(
      'operations_total',
      1,
      {
        operation,
        outcome: 'rejected',
      },
    );

    throw error;
  } finally {
    metrics.add(
      'in_flight_operations',
      -1,
      {
        operation,
      },
    );
  }
}

const result = await runObservedOperation(
  'cache-read',
  async () => {
    return {
      found: true,
    };
  },
);

console.log(result);
// { found: true }

console.log(metrics.snapshot());
```

The wrapper defines the metric semantics.

`RedisMetrics` does not discover the operation, its outcome, or its cleanup boundary automatically.

---

# **24. Absolute Gauge Refresh Pattern**

When an authoritative value already exists elsewhere, prefer `set()` over trying to reconstruct it through deltas.

```js
const pendingQueue = [
  { id: 1 },
  { id: 2 },
  { id: 3 },
];

metrics.set(
  'pending_commands',
  pendingQueue.length,
  {
    queue: 'main',
  },
);
```

A later refresh replaces the value:

```js
pendingQueue.shift();

metrics.set(
  'pending_commands',
  pendingQueue.length,
  {
    queue: 'main',
  },
);

console.log(
  metrics.snapshot().gauges[0].value,
);
// 2
```

`set()` does not retain the previous numeric value in history.

---

# **25. Counter Naming Does Not Enforce `_total`**

The class does not append `_total` to counter names.

```js
metrics.inc('commands');
```

stores:

```txt
rawnode_redis_commands
```

not:

```txt
rawnode_redis_commands_total
```

The caller controls the name.

> ⚠️ **External Prometheus behavior**
>
> Counter naming conventions and semantic expectations outside this registry belong to Prometheus and deployment policy. `RedisMetrics` performs only its source-defined character sanitization and prefixing.

---

# **26. Concurrency and Process Scope**

## **26.1 Synchronous method execution**

`inc()`, `set()`, and `add()` are synchronous.

On one JavaScript event-loop thread, each call completes its Map mutation before another asynchronous callback can run.

## **26.2 Shared registry**

All code using the same instance updates the same counter and gauge Maps.

```txt
operation A ─┐
operation B ─┼─► one RedisMetrics registry
operation C ─┘
```

## **26.3 No cross-process atomicity**

The registry contains ordinary JavaScript objects and Maps.

It is not automatically shared across:

```txt
Node.js processes
cluster workers
worker threads
containers
hosts
```

There is no synchronization or aggregation protocol.

## **26.4 No multi-series transaction**

The class provides no atomic batch that groups several metric mutations.

```js
metrics.inc('operations_total');
metrics.add('in_flight_operations', 1);
```

are two separate synchronous method calls.

---

# **27. Performance Characteristics**

## **27.1 Per-call normalization**

Each enabled, non-denied update performs:

* Metric-name sanitization and prefix checking.
* Label-container inspection.
* Label-key enumeration.
* Label-key sorting.
* Label-key sanitization.
* Label-value string conversion.
* Frozen normalized-label allocation.
* Internal key-string construction.
* Target-Map lookup.

This occurs even when the target series already exists.

## **27.2 Admission does not scan all series**

The admission check reads:

```js
this.counters.size
+ this.gauges.size
+ this.histograms.size
```

It does not iterate through all existing series to calculate the count.

## **27.3 Entry allocation differences**

| Method  | Existing series                   | New series                  |
| ------- | --------------------------------- | --------------------------- |
| `inc()` | Reuses and mutates existing entry | Allocates one counter entry |
| `set()` | Allocates and replaces entry      | Allocates one gauge entry   |
| `add()` | Reuses and mutates existing entry | Allocates one gauge entry   |

All methods allocate normalization structures and an internal key string before Map mutation.

## **27.4 Dropped calls still perform name and label work**

Admission occurs after name and label normalization.

A rejected new series avoids entry creation and numeric conversion, but it does not avoid all allocation.

## **27.5 No background work**

The methods create no:

```txt
timer
interval
worker
socket
export task
polling loop
```

All work happens in the calling stack.

> No benchmark result is established by this subsystem. Measure instrumentation overhead, series cardinality, snapshot cost, formatter allocations, retained flight-record data, and AsyncLocalStorage impact in the deployment environment.

---

# **28. Security and Operational Safety**

## **28.1 Labels are not redacted**

Labels may later appear in:

* Metric snapshots.
* Prometheus text.
* Application-owned diagnostics output.

Do not use labels for:

```txt
passwords
authentication tokens
session secrets
connection strings containing credentials
full personal identifiers
unrestricted command arguments
```

## **28.2 Dynamic labels consume series capacity**

A caller-controlled identifier can create one series per distinct value.

```js
metrics.inc(
  'requests_total',
  1,
  {
    requestId: untrustedValue,
  },
);
```

With a valid finite `maxSeries`, this can consume the available admission budget and prevent later new series from being created.

## **28.3 The budget does not limit label size**

`maxSeries` limits entry count under a valid finite configuration.

It does not limit:

* Name length.
* Label-key length.
* Label-value length.
* Internal series-key length.
* Snapshot output size.

## **28.4 Numeric conversion can execute caller code**

Objects can define:

```txt
valueOf()
toString()
Symbol.toPrimitive
property getters
Proxy traps
```

Metric mutation methods do not isolate or catch failures from those operations.

Prefer primitive numbers and plain label objects at trust boundaries.

## **28.5 Counters can decrease**

Do not rely on the method name `inc()` as an enforcement boundary.

A caller with access to the registry can supply negative values.

## **28.6 No authorization boundary**

The class does not control who may update or read metrics.

Access control belongs to the application that owns the registry and exposes its snapshots.

---

# **29. Redis Request/Reply Behavior**

## **Not Applicable**

`inc()`, `set()`, and `add()` do not send Redis commands.

There is no Redis request/reply separation for these methods because they perform only local Map mutations.

```txt
caller
  │
  ▼
RedisMetrics method
  │
  ▼
in-process Map
```

No Redis server reply, parser output, socket write, or pending command is involved.

---

# **30. Events and Cleanup**

## **30.1 Events**

Not applicable.

`RedisMetrics` does not extend `EventEmitter` and emits no events when:

* A series is created.
* A value changes.
* A new series is rejected.
* The registry is reset.

Use `snapshot().droppedSeries` to inspect rejected-attempt accounting.

## **30.2 Cleanup**

The methods allocate no external resource requiring cleanup.

Optional retained-state cleanup is:

```js
metrics.reset();
```

This clears all counter, gauge, and histogram series together.

There is no per-series deletion API.

---

# **31. Method Comparison**

| Behavior                       | `inc()`             | `set()`                              | `add()`           |
| ------------------------------ | ------------------- | ------------------------------------ | ----------------- |
| Registry                       | Counters            | Gauges                               | Gauges            |
| Default numeric value          | `1`                 | `undefined` → `0`                    | `undefined` → `0` |
| Arithmetic                     | Previous + delta    | Replace                              | Previous + delta  |
| Labels shorthand               | `inc(name, labels)` | Alternate `set(name, labels, value)` | None              |
| Negative values                | Accepted            | Accepted                             | Accepted          |
| Fractional values              | Accepted            | Accepted                             | Accepted          |
| Nonnumeric values              | Coerce to `0`       | Coerce to `0`                        | Coerce to `0`     |
| Existing entry at budget limit | Updated             | Replaced                             | Updated           |
| New denied series              | Returns `0`         | Returns `0`                          | Returns `0`       |
| Disabled return                | `0`                 | Coerced effective value              | `0`               |
| Mutates existing entry object  | Yes                 | No; replaces it                      | Yes               |
| Promise                        | No                  | No                                   | No                |
| Event                          | None                | None                                 | None              |
| Redis I/O                      | None                | None                                 | None              |

---

# **32. Common Mistakes**

| Mistake                                                       | Actual behavior                                                   |
| ------------------------------------------------------------- | ----------------------------------------------------------------- |
| Assuming `inc()` cannot decrease                              | Negative deltas are accepted                                      |
| Assuming `inc(name, undefined)` adds zero                     | The default parameter changes it to `1`                           |
| Calling `set(name, labelsObject)`                             | Creates or replaces an unlabeled gauge, usually with value `0`    |
| Assuming `add(name, labelsObject)` increments a labeled gauge | No labels overload exists; the object occupies the value position |
| Treating `0` as definite admission failure                    | Zero may be a valid stored result                                 |
| Treating nonzero disabled `set()` return as proof of storage  | Disabled `set()` returns a coerced value without writing          |
| Expecting the same name to identify one type globally         | Counters and gauges use separate Maps                             |
| Expecting `_total` to be added automatically                  | Names are sanitized and prefixed only                             |
| Expecting nullish label values to be retained                 | `undefined`, `null`, and `''` are omitted                         |
| Expecting metric updates to reach Redis                       | All state is in process                                           |
| Expecting one-series deletion                                 | Only full `reset()` is provided                                   |
| Expecting deep validation                                     | JavaScript coercion behavior is used directly                     |

---

# **33. Confirmed Limitations**

| Limitation                                 | Consequence                                                       |
| ------------------------------------------ | ----------------------------------------------------------------- |
| No monotonic counter enforcement           | `inc()` can reduce a counter                                      |
| No numeric finiteness validation           | `Infinity` and `-Infinity` can be stored                          |
| Accumulated arithmetic can produce `NaN`   | Opposite infinities can corrupt an accumulated value              |
| No integer restriction                     | Fractional counters and gauges are accepted                       |
| Lossy numeric coercion                     | Nonnumeric inputs usually become zero                             |
| `inc()` object overload is broad           | Arrays, Buffers, and class instances can be interpreted as labels |
| `set()` overload is type-sensitive         | `null` or object third arguments do not select it                 |
| No `add()` overload                        | Labels must be the third argument                                 |
| Zero-delta calls can create series         | They consume cardinality capacity                                 |
| `0` return is ambiguous                    | It does not uniquely identify admission rejection                 |
| Disabled `set()` returns the coerced value | A nonzero result does not prove storage                           |
| Counters and gauges can share a name       | Type conflicts are not prevented                                  |
| No metric schema                           | Units, descriptions, and intended types are caller-defined        |
| No per-series deletion                     | Entries remain until full reset                                   |
| No eviction                                | Admitted entries retain capacity until reset                      |
| No redaction                               | Metric labels can expose sensitive values                         |
| No label-size limit                        | A small series count can still retain large strings               |
| No cross-process aggregation               | Every process has independent values                              |
| No multi-series transaction                | Related updates are separate calls                                |
| No events                                  | Drops and value changes produce no notification                   |
| No persistence                             | Values disappear when the process exits                           |
| No Redis I/O                               | The methods do not reflect Redis server state automatically       |

---

# **34. API Summary**

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics = new RedisMetrics({
  prefix: 'application_redis',
  maxSeries: 256,
});

// Counter: default delta is 1.
metrics.inc(
  'operations_total',
  {
    operation: 'GET',
  },
);

// Counter: explicit delta.
metrics.inc(
  'operations_total',
  4,
  {
    operation: 'GET',
  },
);

// Gauge: replace current value.
metrics.set(
  'pending_commands',
  10,
  {
    queue: 'main',
  },
);

// Gauge: adjust current value.
metrics.add(
  'pending_commands',
  -3,
  {
    queue: 'main',
  },
);

const snapshot = metrics.snapshot();

console.log(snapshot.counters);
console.log(snapshot.gauges);
console.log(snapshot.droppedSeries);

// Clear retained metric state when required.
metrics.reset();
```

The three methods can be summarized as:

```txt
inc()
  └─► counter = counter + delta

set()
  └─► gauge = supplied value

add()
  └─► gauge = gauge + delta
```

All three remain explicit, synchronous, process-local operations governed by the registry’s normalization and admission rules.

Reply: “Begin Chapter 7” to continue.
