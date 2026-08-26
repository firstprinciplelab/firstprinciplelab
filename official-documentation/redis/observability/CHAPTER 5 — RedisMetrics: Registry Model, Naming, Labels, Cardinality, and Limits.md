# **RawNode Redis — Observability Documentation**

## **CHAPTER 5 — `RedisMetrics`: Registry Model, Naming, Labels, Cardinality, and Limits**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: `src/redis/index.js`, `src/redis/package.json`
> Source status: Current source verified for this chapter.

# **1. Introduction**

`RedisMetrics` is RawNode Redis Observability’s synchronous, in-process registry for:

```txt
counters
gauges
histograms
elapsed-time observations
```

A registry instance owns three separate `Map` objects:

```js
counters
gauges
histograms
```

Each stored series is identified by:

```txt
normalized metric name
        +
normalized label set
        +
the metric-type Map in which it is stored
```

The class also tracks:

* Whether public metric updates are enabled.
* The normalized metric prefix.
* A shared admission budget across all three metric types.
* The number of rejected new-series attempts.
* The registry creation or last-reset timestamp.

Its public API is:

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

`RedisMetrics` does not automatically inspect Redis commands, scrape a Redis server, listen to sockets, emit events, or expose an HTTP metrics endpoint.

> **Core operating model**
>
> Callers explicitly update the registry. The registry normalizes the series identity, admits or rejects new series, mutates in-memory state, and produces cloned snapshots on demand.

---

# **2. What Problem Does `RedisMetrics` Solve?**

Applications can store operational measurements in ordinary variables, but doing so does not provide a shared model for names, labels, metric types, cardinality, or snapshots.

## **2.1 Challenge 1 — Measurements need a consistent registry**

Without a registry, different integration paths may represent measurements differently:

```txt
one counter in a plain object
one gauge in a class field
one duration list in an array
one error count in a closure
```

That makes reporting, reset behavior, and formatting inconsistent.

`RedisMetrics` places the supported metric types behind one API and one in-memory ownership boundary.

## **2.2 Challenge 2 — Metric names need deterministic normalization**

Operational code may supply names containing spaces, dashes, dots, slashes, or other punctuation.

The registry applies one source-defined normalization rule and one prefixing rule before series storage.

For example, with the default prefix:

```txt
requests-total
      │
      ▼
rawnode_redis_requests_total
```

## **2.3 Challenge 3 — Label order must not create duplicate series**

These two calls should address the same series:

```js
metrics.inc('requests_total', 1, {
  method: 'GET',
  route: '/items',
});

metrics.inc('requests_total', 1, {
  route: '/items',
  method: 'GET',
});
```

The registry sorts source label keys before constructing its internal series key, so ordinary input-property order does not create separate entries.

## **2.4 Challenge 4 — Unbounded label cardinality can retain unlimited series**

A dynamic label such as a request ID, timestamp, user ID, or random value can create a new series on every call.

`RedisMetrics` applies one shared `maxSeries` admission budget across counters, gauges, and histograms when that option resolves to a valid finite effective limit.

## **2.5 Challenge 5 — Reporting should not expose the mutable Maps directly**

Operational consumers need report-shaped arrays rather than direct mutation access to the registry’s internal entries.

`snapshot()` creates:

* A new top-level snapshot object.
* New counter entry objects.
* New gauge entry objects.
* New histogram entry objects.
* New label objects.
* New histogram bucket and count arrays.

---

# **`RedisMetrics` addresses these concerns through deterministic in-memory series management.**

## **✓ Separate metric-type registries**

Counters, gauges, and histograms are retained in separate `Map` objects.

## **✓ Source-defined name normalization**

Names and label keys use the same character-replacement rule.

## **✓ Stable label-set identity**

Source label keys are sorted before the series key is constructed.

## **✓ Shared series admission**

New entries across all three maps consume one combined series budget.

## **✓ Drop accounting**

Every rejected new-series attempt increments `droppedSeries`.

## **✓ Pull-based snapshots**

Callers request cloned report data only when needed.

## **✓ Explicit reset**

`reset()` clears all series and restarts the registry’s age timestamp.

---

# **3. Responsibility Boundary**

| Capability                              | Status                                                        |
| --------------------------------------- | ------------------------------------------------------------- |
| In-memory counters                      | ✅ **Confirmed by current source**                             |
| In-memory gauges                        | ✅ **Confirmed by current source**                             |
| In-memory histograms                    | ✅ **Confirmed by current source**                             |
| Elapsed-time observation                | ✅ **Confirmed through `startTimer()`**                        |
| Metric-name normalization               | ✅ **Confirmed by current source**                             |
| Label normalization                     | ✅ **Confirmed by current source**                             |
| Shared series admission budget          | ✅ **Confirmed when `maxSeries` is an effective finite value** |
| Snapshot cloning                        | ✅ **Confirmed by current source**                             |
| Registry reset                          | ✅ **Confirmed by current source**                             |
| Automatic Redis command instrumentation | ❌ **Not implemented by this class**                           |
| Automatic metric-name selection         | ❌ **Not implemented**                                         |
| Redis server scraping                   | ❌ **Not implemented**                                         |
| Prometheus HTTP endpoint                | ❌ **Not implemented**                                         |
| Metric persistence                      | ❌ **Not implemented**                                         |
| Cross-process aggregation               | ❌ **Not implemented**                                         |
| Worker-thread aggregation               | ❌ **Not implemented**                                         |
| Per-series expiration                   | ❌ **Not implemented**                                         |
| Per-series deletion                     | ❌ **Not implemented**                                         |
| Series eviction                         | ❌ **Not implemented**                                         |
| Label-value redaction                   | ❌ **Not implemented**                                         |
| Metric schema registration              | ❌ **Not implemented**                                         |
| Metric-type conflict detection          | ❌ **Not implemented**                                         |
| EventEmitter events                     | ❌ **Not implemented**                                         |
| Background collection                   | ❌ **Not implemented**                                         |

`RedisMetrics` creates no socket, file, interval, worker, or network connection.

`startTimer()` captures a high-resolution timestamp but does not create a scheduled timer.

---

# **4. Exports and Stability**

`RedisMetrics.js` defines three export forms:

```js
export class RedisMetrics
export { DEFAULT_BUCKETS }
export default RedisMetrics
```

## **4.1 Export matrix**

| Export            | Kind                 | Observability entrypoint |    Package root | Stability                |
| ----------------- | -------------------- | -----------------------: | --------------: | ------------------------ |
| `RedisMetrics`    | Class                |          Named re-export | Named re-export | Package-public           |
| `DEFAULT_BUCKETS` | Frozen array         |          Not re-exported | Not re-exported | Component-module export  |
| Component default | `RedisMetrics` class |            Not forwarded |   Not forwarded | Component-module default |

The package exposes `RedisMetrics` through:

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';
```

It is also re-exported by the package root:

```js
import {
  RedisMetrics,
} from 'rawnode-redis';
```

The dedicated observability subpath is the clearer import when only observability components are required.

## **4.2 `DEFAULT_BUCKETS` boundary**

`DEFAULT_BUCKETS` exists in:

```txt
src/redis/observability/RedisMetrics.js
```

It is not re-exported by:

```txt
src/redis/observability/index.js
```

It is therefore unavailable from:

```js
import {
  DEFAULT_BUCKETS,
} from 'rawnode-redis/observability';
```

The package export map also does not declare a public deep subpath for `RedisMetrics.js`.

Detailed histogram-bucket behavior is documented with `observe()`.

## **4.3 Public instance API**

| Member         | Kind   | Purpose                                    | Returns                  | Stability           |
| -------------- | ------ | ------------------------------------------ | ------------------------ | ------------------- |
| `inc()`        | Method | Creates or increments a counter series     | Updated counter value    | Public instance API |
| `set()`        | Method | Creates or replaces a gauge series value   | Stored gauge value       | Public instance API |
| `add()`        | Method | Creates or increments a gauge series       | Updated gauge value      | Public instance API |
| `observe()`    | Method | Records one histogram observation          | `undefined`              | Public instance API |
| `startTimer()` | Method | Captures a start time                      | Timer-completion closure | Public instance API |
| `snapshot()`   | Method | Creates a report of current registry state | Snapshot object          | Public instance API |
| `reset()`      | Method | Clears retained series and drop accounting | `undefined`              | Public instance API |

## **4.4 Visible but unstable fields**

| Field           | Runtime value                           | Role                              | Stability            |
| --------------- | --------------------------------------- | --------------------------------- | -------------------- |
| `enabled`       | Boolean                                 | Controls public mutation methods  | Visible but unstable |
| `prefix`        | String                                  | Normalized metric prefix          | Visible but unstable |
| `maxSeries`     | Number, potentially `NaN` or `Infinity` | Shared admission threshold        | Visible but unstable |
| `counters`      | `Map`                                   | Mutable counter entries           | Visible but unstable |
| `gauges`        | `Map`                                   | Mutable gauge entries             | Visible but unstable |
| `histograms`    | `Map`                                   | Mutable histogram entries         | Visible but unstable |
| `droppedSeries` | Number                                  | Rejected new-series attempt count | Visible but unstable |
| `createdAt`     | Number                                  | Construction or reset timestamp   | Visible but unstable |

The fields are directly accessible at runtime, but the module does not establish direct external mutation as a stable API.

## **4.5 Internal machinery**

The following members and helpers are not stable package APIs:

```txt
_name()
_admit()
sanitizeName()
normalizeLabels()
seriesKey()
cloneHistogram()
```

`_name()` and `_admit()` are underscore-prefixed instance methods.

The remaining helpers are not exported.

---

# **5. Core Mental Model**

Every metric update follows the same identity and admission path before type-specific mutation occurs.

```txt
caller supplies
name + labels + value
        │
        ▼
normalize and prefix metric name
        │
        ▼
normalize label keys and values
        │
        ▼
construct deterministic internal series key
        │
        ▼
select metric-type Map
        │
        ├─ existing key in that Map?
        │       └─► update is admitted
        │
        └─ new key?
                │
                ▼
      sum counter + gauge + histogram sizes
                │
                ├─ below maxSeries
                │       └─► create new series
                │
                └─ at or above maxSeries
                        ├─► increment droppedSeries
                        └─► do not create series
```

The metric type is represented by the selected `Map`, not by part of the internal key string.

Consequently:

```txt
same normalized name
same normalized labels
different type Map
```

creates separate stored series when the shared budget permits it.

---

# **6. Construction**

## **6.1 Signature**

```js
new RedisMetrics(options = {})
```

## **6.2 Constructor options**

| Option             | Raw default | Exact computation                      | Meaning                                                          |          |                             |
| ------------------ | ----------- | -------------------------------------- | ---------------------------------------------------------------- | -------- | --------------------------- |
| `enabled`          | `undefined` | `options.enabled !== false`            | Public mutations are enabled unless the value is exactly `false` |          |                             |
| `prefix`           | `undefined` | Preferred by `options.prefix           |                                                                  | ...`     | Primary metric-prefix input |
| `prometheusPrefix` | `undefined` | Used when `prefix` is falsy            | Fallback metric-prefix input                                     |          |                             |
| `maxSeries`        | `undefined` | `Math.max(32, Number(options.maxSeries |                                                                  | 4_096))` | Shared admission threshold  |

## **6.3 Default construction**

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics = new RedisMetrics();
```

The resulting initial state is equivalent to:

```txt
enabled:       true
prefix:        "rawnode_redis"
maxSeries:     4096
counters:      empty Map
gauges:        empty Map
histograms:    empty Map
droppedSeries: 0
createdAt:     current Date.now() value
```

## **6.4 Initial allocation**

Default construction creates:

| Resource         | Count |
| ---------------- | ----: |
| Counter Maps     |     1 |
| Gauge Maps       |     1 |
| Histogram Maps   |     1 |
| Sockets          |     0 |
| Worker threads   |     0 |
| Scheduled timers |     0 |
| Event emitters   |     0 |
| Files            |     0 |

No series is registered automatically.

## **6.5 Configured construction**

```js
const metrics = new RedisMetrics({
  enabled: true,
  prefix: 'checkout.redis',
  maxSeries: 512,
});

console.log(metrics.snapshot().prefix);
// 'checkout_redis'
```

The dot in the prefix becomes an underscore.

## **6.6 Construction through `RedisObservability`**

When `RedisObservability` does not receive an actual `RedisMetrics` instance, it forwards the same top-level options object to the constructor:

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability = new RedisObservability({
  prefix: 'checkout.redis',
  maxSeries: 512,
});

console.log(observability.metrics.prefix);
// 'checkout_redis'

console.log(observability.metrics.maxSeries);
// 512
```

`metrics` is an instance-injection property on the facade, not a nested configuration namespace.

This does not configure the registry:

```js
const observability = new RedisObservability({
  metrics: {
    prefix: 'checkout',
    maxSeries: 512,
  },
});
```

The plain object is not a `RedisMetrics` instance, and its nested fields are not read by the `RedisMetrics` constructor.

Use top-level settings or inject a constructed registry:

```js
const observability = new RedisObservability({
  metrics: new RedisMetrics({
    prefix: 'checkout',
    maxSeries: 512,
  }),
});
```

## **6.7 No constructor schema validation**

The constructor assumes `options` supports property access.

Passing `undefined` uses the default empty object.

Passing `null` causes a native synchronous JavaScript property-access error.

The module does not wrap that failure in a custom RawNode Redis error.

---

# **7. Registry State Model**

A `RedisMetrics` instance owns three independent series maps.

```txt
RedisMetrics
│
├─ counters: Map
│  └─ key ─► { name, labels, value }
│
├─ gauges: Map
│  └─ key ─► { name, labels, value }
│
└─ histograms: Map
   └─ key ─► {
        name,
        labels,
        buckets,
        counts,
        sum,
        count
      }
```

## **7.1 Counter entry shape**

Internally and in snapshots, counter entries use:

```js
{
  name: 'rawnode_redis_requests_total',
  labels: {
    method: 'GET',
  },
  value: 12,
}
```

## **7.2 Gauge entry shape**

Gauge entries use the same structural fields:

```js
{
  name: 'rawnode_redis_pending_commands',
  labels: {},
  value: 4,
}
```

## **7.3 Histogram entry shape**

Histogram entries use:

```js
{
  name: 'rawnode_redis_command_duration_seconds',
  labels: {
    command: 'GET',
  },
  buckets: [
    // numeric boundaries
  ],
  counts: [
    // one count per boundary plus one overflow count
  ],
  sum: 0,
  count: 0,
}
```

The bucket and observation algorithms are documented separately.

## **7.4 Stored entry mutability**

The stored counter, gauge, and histogram entry objects are not frozen.

The normalized label object retained by a series is frozen:

```js
Object.isFrozen(
  metrics.counters.values().next().value.labels,
);
// true
```

That freeze applies only to the normalized registry label object.

Snapshot label objects are separate, unfrozen copies.

## **7.5 Map ownership**

The Maps are created once during construction.

`reset()` calls `.clear()` on them rather than replacing them.

Code retaining a direct reference to an internal Map would therefore observe that same Map become empty after reset.

Direct Map access is visible but unstable and should not be used as a mutation API.

---

# **8. Metric-Name Normalization**

The module applies one internal sanitization rule to both metric names and prefixes.

The rule is equivalent to:

```js
String(value || 'metric')
  .replace(/[^a-zA-Z0-9_:]/g, '_');
```

## **8.1 Preserved characters**

The source preserves:

```txt
A–Z
a–z
0–9
_
:
```

Every other matched character becomes:

```txt
_
```

## **8.2 Falsy name behavior**

A falsy metric-name input becomes:

```txt
metric
```

before prefixing.

Examples include:

```txt
undefined
null
""
0
false
NaN
```

With the default prefix, the resulting metric name is:

```txt
rawnode_redis_metric
```

## **8.3 Prefix precedence**

The constructor selects the first truthy value from:

```txt
options.prefix
options.prometheusPrefix
"rawnode_redis"
```

The selected value is then sanitized.

```js
new RedisMetrics({
  prefix: 'checkout.redis',
  prometheusPrefix: 'ignored',
}).prefix;

// 'checkout_redis'
```

A falsy `prefix` does not disable prefixing:

```js
new RedisMetrics({
  prefix: '',
}).prefix;

// 'rawnode_redis'
```

There is no source-defined no-prefix mode.

## **8.4 Metric prefixing**

After sanitizing a method-supplied name, the registry checks:

```js
raw.startsWith(`${this.prefix}_`)
```

If the check passes, the name is retained.

Otherwise, the registry prepends:

```txt
<prefix>_
```

## **8.5 Naming examples**

| Prefix input     | Metric-name input              | Stored metric name              |
| ---------------- | ------------------------------ | ------------------------------- |
| Omitted          | `requests_total`               | `rawnode_redis_requests_total`  |
| Omitted          | `requests-total`               | `rawnode_redis_requests_total`  |
| Omitted          | `requests.total`               | `rawnode_redis_requests_total`  |
| Omitted          | `requests/total`               | `rawnode_redis_requests_total`  |
| Omitted          | `rawnode_redis_requests_total` | `rawnode_redis_requests_total`  |
| Omitted          | `null`                         | `rawnode_redis_metric`          |
| `checkout.redis` | `requests-total`               | `checkout_redis_requests_total` |
| `checkout.redis` | `checkout.redis.requests`      | `checkout_redis_requests`       |
| `!!!`            | `requests_total`               | `____requests_total`            |

For the final row:

```txt
prefix "!!!"       ─► "___"
separator "_"      ─► "_"
metric name        ─► "requests_total"
```

producing four leading underscores.

## **8.6 Exact-prefix names are not treated as already prefixed**

The check requires:

```txt
<prefix>_
```

A raw name equal to the prefix itself does not pass.

With the default prefix:

```js
metrics.inc('rawnode_redis');
```

stores the name:

```txt
rawnode_redis_rawnode_redis
```

## **8.7 Name collisions**

Normalization is lossy.

These names become the same stored metric name:

```txt
cache-hit
cache.hit
cache/hit
cache hit
```

All become:

```txt
rawnode_redis_cache_hit
```

Example:

```js
const metrics = new RedisMetrics();

metrics.inc('cache-hit');
metrics.inc('cache.hit');

console.log(metrics.snapshot().counters);
// [
//   {
//     name: 'rawnode_redis_cache_hit',
//     labels: {},
//     value: 2
//   }
// ]
```

The module does not detect or report this collision.

> **Naming limitation**
>
> The source sanitizer is a normalization rule, not a complete external Prometheus-name validator. The formatter does not subsequently perform full metric-name validation.

---

# **9. Label Normalization**

Labels are normalized before series admission and before every metric-type mutation.

The internal algorithm is equivalent to:

```js
if (!labels || typeof labels !== 'object') {
  return Object.freeze({});
}

const out = {};

for (const key of Object.keys(labels).sort()) {
  const value = labels[key];

  if (
    value === undefined ||
    value === null ||
    value === ''
  ) {
    continue;
  }

  out[sanitizedKey] = String(value);
}

return Object.freeze(out);
```

## **9.1 Accepted label container**

The source does not require a plain object.

Any truthy value whose `typeof` is `"object"` enters the object-key path.

For predictable behavior, use an ordinary object:

```js
{
  command: 'GET',
  outcome: 'resolved',
}
```

## **9.2 Non-object label values**

These inputs produce an empty normalized label object:

```txt
undefined
null
false
0
"labels"
function
symbol
```

The result is a newly created frozen object:

```js
{}
```

## **9.3 Key enumeration**

The source uses:

```js
Object.keys(labels)
```

Consequently:

* Own enumerable string keys are considered.
* Inherited keys are ignored.
* Symbol keys are ignored.
* Non-enumerable keys are ignored.
* A `Map` does not contribute entries through its map contents.
* An array contributes its enumerable index keys.

## **9.4 Key sorting**

The source keys are sorted with JavaScript’s default `.sort()` before their values are processed.

This makes ordinary label-object insertion order irrelevant.

```js
metrics.inc('requests_total', 1, {
  method: 'GET',
  route: '/items',
});

metrics.inc('requests_total', 1, {
  route: '/items',
  method: 'GET',
});
```

Both calls resolve to the same internal series identity.

## **9.5 Label-key sanitization**

Label keys use the same internal rule as metric names:

```txt
unsupported character ─► "_"
```

Examples:

| Supplied key    | Normalized key  |
| --------------- | --------------- |
| `command`       | `command`       |
| `http.method`   | `http_method`   |
| `http-method`   | `http_method`   |
| `http/method`   | `http_method`   |
| `redis:command` | `redis:command` |
| Empty string    | `metric`        |

## **9.6 Label-value filtering and coercion**

| Supplied value | Retained? | Normalized value                             |
| -------------- | --------: | -------------------------------------------- |
| `undefined`    |        No | —                                            |
| `null`         |        No | —                                            |
| `''`           |        No | —                                            |
| `0`            |       Yes | `'0'`                                        |
| `false`        |       Yes | `'false'`                                    |
| `true`         |       Yes | `'true'`                                     |
| `NaN`          |       Yes | `'NaN'`                                      |
| `1`            |       Yes | `'1'`                                        |
| `'1'`          |       Yes | `'1'`                                        |
| `1n`           |       Yes | `'1'`                                        |
| Array          |       Yes | Result of `String(array)`                    |
| Object         |       Yes | Result of `String(object)` unless customized |

The module does not retain the original label-value type.

## **9.7 Type collapse**

Because remaining values are converted to strings, these calls target the same series:

```js
metrics.inc('requests_total', 1, {
  status: 200,
});

metrics.inc('requests_total', 1, {
  status: '200',
});
```

The normalized label in both calls is:

```js
{
  status: '200',
}
```

## **9.8 Omitted-value equivalence**

These label objects all produce the same empty normalized label set:

```js
{}
```

```js
{
  result: undefined,
}
```

```js
{
  result: null,
}
```

```js
{
  result: '',
}
```

They therefore address the same series.

## **9.9 Label-key collisions**

Key sanitization is also lossy.

```js
{
  'http-method': 'GET',
  'http.method': 'POST',
}
```

contains two source keys that normalize to:

```txt
http_method
```

Because source keys are sorted before assignment, the later processed property overwrites the earlier value in the normalized plain object.

For the object above, the resulting label object is:

```js
{
  http_method: 'POST',
}
```

There is no collision error or warning.

## **9.10 Shallow freeze**

The normalized label object is frozen with:

```js
Object.freeze(out)
```

Its values have already been converted to strings, so the current normalized shape contains no caller-owned nested value objects.

The original labels object is not frozen or mutated.

```js
const supplied = {
  command: 'GET',
};

metrics.inc('commands_total', 1, supplied);

console.log(Object.isFrozen(supplied));
// false

const stored = metrics.counters.values().next().value.labels;

console.log(Object.isFrozen(stored));
// true
```

## **9.11 Snapshot labels are not frozen**

`snapshot()` creates each label result with object spread:

```js
{
  ...entry.labels,
}
```

The returned copy is not frozen.

Changing the snapshot copy does not change the normalized labels stored in the registry.

---

# **10. Internal Series Identity**

Within a metric-type Map, the internal key is formed from:

```txt
normalized prefixed metric name
+
normalized labels
```

Conceptually:

```txt
rawnode_redis_requests_total{
  method="GET",
  route="/items"
}
```

The actual internal string uses:

```txt
key=JSON-quoted-string
```

entries joined with commas.

For example:

```txt
rawnode_redis_requests_total{method="GET",route="/items"}
```

This string is an internal Map key, not the final Prometheus text produced by `formatPrometheus()`.

## **10.1 Series identity formula**

A practical definition is:

```txt
series identity =
  selected metric-type Map
  + normalized metric name
  + normalized label-key/value set
```

## **10.2 Label order does not normally change identity**

These are the same counter series:

```js
metrics.inc('requests_total', 1, {
  a: 1,
  b: 2,
});

metrics.inc('requests_total', 1, {
  b: 2,
  a: 1,
});
```

The snapshot contains one entry with value `2`.

## **10.3 Label value types do not remain distinct**

These are the same series:

```js
{
  attempt: 1,
}
```

```js
{
  attempt: '1',
}
```

Both normalize to:

```js
{
  attempt: '1',
}
```

## **10.4 Omitted labels collapse into the unlabeled series**

These target the same series:

```js
metrics.inc('operations_total');

metrics.inc('operations_total', 1, {
  result: '',
});

metrics.inc('operations_total', 1, {
  result: null,
});
```

The resulting counter value is `3`.

## **10.5 Quoting protects internal key boundaries**

Label values are JSON-quoted when the internal series key is constructed.

A value containing:

```txt
comma
quote
brace
newline
backslash
```

does not become an unquoted internal delimiter.

This is series-key construction only. Prometheus label escaping is performed separately by the formatter.

## **10.6 Metric type is not included in the key string**

Counters, gauges, and histograms use different Maps.

The same normalized name and labels may therefore exist once in each type:

```js
const metrics = new RedisMetrics();

metrics.inc('operations', 1, {
  mode: 'active',
});

metrics.set('operations', 1, {
  mode: 'active',
});

metrics.observe('operations', 1, {
  mode: 'active',
});

const snapshot = metrics.snapshot();

console.log(snapshot.counters.length);   // 1
console.log(snapshot.gauges.length);     // 1
console.log(snapshot.histograms.length); // 1
```

These consume three entries from the shared budget.

The registry performs no type-conflict detection.

---

# **11. Shared Cardinality Admission**

`maxSeries` applies to the combined entry count of:

```txt
counters.size
+
gauges.size
+
histograms.size
```

It is not a per-type or per-name budget.

## **11.1 Admission algorithm**

The internal admission method performs:

```txt
Is this key already in the target type Map?
        │
        ├─ yes
        │   └─► admit update without checking the total
        │
        └─ no
            │
            ▼
  total = counters.size + gauges.size + histograms.size
            │
            ├─ total >= maxSeries
            │     ├─► droppedSeries++
            │     └─► reject new series
            │
            └─ total < maxSeries
                  └─► admit new series
```

## **11.2 Existing-series updates continue at the limit**

Once the registry is full, calls targeting already stored series remain admitted.

```js
const metrics = new RedisMetrics({
  maxSeries: 32,
});

for (let index = 0; index < 32; index++) {
  metrics.inc('requests_total', 1, {
    route: `/route-${index}`,
  });
}

// Existing series: admitted.
metrics.inc('requests_total', 1, {
  route: '/route-0',
});

// New series: denied.
metrics.inc('requests_total', 1, {
  route: '/route-32',
});

const snapshot = metrics.snapshot();

console.log(snapshot.counters.length); // 32
console.log(snapshot.droppedSeries);   // 1

const first = snapshot.counters.find(
  (entry) => entry.labels.route === '/route-0',
);

console.log(first.value); // 2
```

## **11.3 Rejected attempts are not retained**

A rejected series is not inserted into any Map.

Attempting it again is another new-series attempt and increments `droppedSeries` again.

```js
metrics.inc('requests_total', 1, {
  route: '/overflow',
});

metrics.inc('requests_total', 1, {
  route: '/overflow',
});

console.log(metrics.snapshot().droppedSeries);
// Increased by 2.
```

`droppedSeries` counts rejected attempts, not unique rejected identities.

## **11.4 Shared budget across types**

Suppose a registry with `maxSeries: 32` contains:

```txt
30 counter entries
1 gauge entry
1 histogram entry
```

Its combined size is:

```txt
32
```

A new counter, gauge, or histogram series is then denied.

An update to any of the 32 existing entries remains admitted.

## **11.5 Same identity in another type is still new**

If a counter exists under a name and label set, creating a gauge with that same name and labels is a new gauge-map entry.

```js
const metrics = new RedisMetrics({
  maxSeries: 32,
});

// Assume this loop fills all 32 positions with counters.
for (let index = 0; index < 32; index++) {
  metrics.inc('operations', 1, {
    id: index,
  });
}

// The counter identity exists, but the gauge identity does not.
metrics.set('operations', 1, {
  id: 0,
});

console.log(metrics.snapshot().gauges.length);
// 0

console.log(metrics.snapshot().droppedSeries);
// 1
```

Existence is checked only in the target type Map.

## **11.6 No eviction**

When the limit is reached, the registry does not:

* Remove the oldest series.
* Remove the least-used series.
* Remove a zero-valued series.
* Reassign budget from another type.
* Expire an inactive series.
* Compress similar labels.

The series remains present until `reset()` clears all Maps or unstable direct mutation changes them.

## **11.7 No individual deletion API**

The class has no supported method such as:

```txt
delete()
remove()
drop()
unregister()
clearSeries()
```

`reset()` clears the complete registry.

---

# **12. Exact `maxSeries` Computation**

The constructor uses:

```js
Math.max(
  32,
  Number(options.maxSeries || 4_096),
);
```

Each part of that expression has observable consequences.

## **12.1 Minimum value**

A truthy value that converts to a finite number below `32` is clamped to:

```txt
32
```

```js
new RedisMetrics({
  maxSeries: 1,
}).maxSeries;

// 32
```

The constructor cannot configure a finite limit below 32 through this option.

Use:

```js
enabled: false
```

to disable public metric updates.

## **12.2 Falsy values use the default**

Because `||` is applied before numeric conversion, these values select `4_096`:

```txt
undefined
null
false
0
""
NaN
```

Most notably:

```js
new RedisMetrics({
  maxSeries: 0,
}).maxSeries;

// 4096
```

`maxSeries: 0` does not disable series admission.

## **12.3 Truthy strings are converted**

The string:

```js
'0'
```

is truthy, so it is not replaced by `4_096`.

It is converted with:

```js
Number('0')
```

and then clamped:

```js
new RedisMetrics({
  maxSeries: '0',
}).maxSeries;

// 32
```

## **12.4 Exact edge matrix**

| Supplied `maxSeries` | Effective property value | Admission consequence                                               |
| -------------------- | -----------------------: | ------------------------------------------------------------------- |
| Omitted              |                   `4096` | Up to 4096 entries                                                  |
| `undefined`          |                   `4096` | Up to 4096 entries                                                  |
| `null`               |                   `4096` | Up to 4096 entries                                                  |
| `false`              |                   `4096` | Up to 4096 entries                                                  |
| `0`                  |                   `4096` | Does not disable metrics                                            |
| `''`                 |                   `4096` | Up to 4096 entries                                                  |
| `NaN`                |                   `4096` | `NaN` is falsy before conversion                                    |
| `'0'`                |                     `32` | Minimum finite threshold                                            |
| `true`               |                     `32` | `Number(true)` is `1`, then clamped                                 |
| `1`                  |                     `32` | Minimum finite threshold                                            |
| `-5`                 |                     `32` | Clamped to minimum                                                  |
| `32`                 |                     `32` | Exactly 32 entries                                                  |
| `32.5`               |                   `32.5` | 33 entries can be admitted                                          |
| `4096`               |                   `4096` | Default-sized finite threshold                                      |
| `Infinity`           |               `Infinity` | No finite series count reaches the threshold                        |
| `'Infinity'`         |               `Infinity` | No effective finite cap                                             |
| `'NaN'`              |                    `NaN` | Admission comparison never rejects                                  |
| `{}`                 |            Usually `NaN` | Admission comparison never rejects unless custom conversion differs |

## **12.5 Fractional thresholds**

The source does not round or floor `maxSeries`.

Admission checks the current integer total before creating a new entry:

```js
if (total >= this.maxSeries)
```

With:

```js
maxSeries: 32.5
```

the state progresses as follows:

```txt
total 32 >= 32.5  ─► false
33rd series admitted

total 33 >= 32.5  ─► true
later new series denied
```

A finite fractional threshold therefore permits up to its mathematical ceiling.

## **12.6 `NaN` removes the effective admission bound**

A truthy value that converts to `NaN` produces:

```js
this.maxSeries = NaN;
```

In JavaScript:

```js
total >= NaN
```

is always `false`.

The registry therefore continues admitting new series and does not increase `droppedSeries` because of the budget.

```js
const metrics = new RedisMetrics({
  maxSeries: 'not-a-number',
});

console.log(Number.isNaN(metrics.maxSeries));
// true

for (let index = 0; index < 10_000; index++) {
  metrics.inc('requests_total', 1, {
    requestId: index,
  });
}

console.log(metrics.snapshot().counters.length);
// 10000
```

There is no constructor validation or warning for this state.

## **12.7 `Infinity` also removes the finite bound**

With:

```js
maxSeries: Infinity
```

the comparison:

```js
total >= Infinity
```

does not become true for any finite Map size.

## **12.8 Predictable configuration**

A finite positive integer produces the most direct relationship between the configured value and the admitted entry count.

The class does not validate or normalize that policy on the caller’s behalf beyond the exact expression above.

## **12.9 `maxSeries` is absent from snapshots**

`RedisMetrics.snapshot()` does not include:

```txt
maxSeries
```

The effective threshold is visible on the instance, but that field is classified as visible and unstable.

Applications that must report the configured limit should retain their validated configuration separately rather than depending on internal fields.

---

# **13. Cardinality State Model**

Under a valid finite effective limit, the registry follows this lifecycle:

```txt
constructed
    │
    ▼
empty registry
    │
    ├─ new normalized identities admitted
    │
    ▼
partially populated
    │
    ├─ existing identities updated
    ├─ new identities admitted while below limit
    │
    ▼
budget reached
    │
    ├─ existing identities continue updating
    ├─ new counter identity rejected
    ├─ new gauge identity rejected
    ├─ new histogram identity rejected
    └─ each rejected attempt increments droppedSeries
    │
    ▼
reset()
    │
    ├─ clear all three Maps
    ├─ droppedSeries = 0
    └─ createdAt = Date.now()
    │
    ▼
empty registry
```

There is no closed or destroyed state.

---

# **14. Cardinality Example**

The constructor enforces a minimum finite threshold of 32.

The following example admits exactly 32 counter series and rejects two later attempts:

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics = new RedisMetrics({
  prefix: 'api_redis',
  maxSeries: 32,
});

const returns = [];

for (let index = 0; index < 34; index++) {
  returns.push(
    metrics.inc(
      'requests_total',
      1,
      {
        route: `/route-${index}`,
      },
    ),
  );
}

const snapshot = metrics.snapshot();

console.log(snapshot.counters.length);
// 32

console.log(snapshot.droppedSeries);
// 2

console.log(returns.slice(-3));
// [1, 0, 0]
```

The 32nd admitted series returns its updated value, `1`.

The two denied `inc()` calls return `0`.

A return value of `0` alone is not a unique admission-failure indicator because valid numeric coercion can also produce a counter value of zero. Use `droppedSeries` and the snapshot inventory when admission status matters.

---

# **15. Label Cardinality Guidance**

A new normalized label value creates another series identity.

This pattern has bounded cardinality:

```js
metrics.inc('commands_total', 1, {
  command: 'GET',
  outcome: 'resolved',
});
```

when `command` and `outcome` come from small, controlled value sets.

This pattern can create one series per request:

```js
metrics.inc('commands_total', 1, {
  requestId,
});
```

`maxSeries` can stop new admissions under a valid finite configuration, but it does not prevent the earlier high-cardinality identities from occupying the available budget.

Once the budget is full, lower-cardinality series that have not yet been admitted are also rejected.

The registry does not assign priorities to series.

---

# **16. Name and Label Collision Example**

Both metric names and label keys use lossy sanitization.

```js
const metrics = new RedisMetrics();

metrics.inc(
  'cache-hit',
  1,
  {
    'http-method': 'GET',
  },
);

metrics.inc(
  'cache.hit',
  1,
  {
    'http.method': 'GET',
  },
);

console.log(metrics.snapshot().counters);
// [
//   {
//     name: 'rawnode_redis_cache_hit',
//     labels: {
//       http_method: 'GET'
//     },
//     value: 2
//   }
// ]
```

The source does not retain the original spellings after normalization.

Use distinct names and keys that remain distinct under the replacement rule.

---

# **17. Disabled Registry Behavior**

The registry is disabled only when:

```js
options.enabled === false
```

All other values enable it, including:

```txt
undefined
null
0
"false"
{}
```

## **17.1 Construction while disabled**

```js
const metrics = new RedisMetrics({
  enabled: false,
});
```

The constructor still allocates:

* Three Maps.
* The normalized prefix.
* The computed `maxSeries`.
* The `createdAt` timestamp.

Disabling does not eliminate the object’s in-memory structure.

## **17.2 Public-method behavior while disabled**

| Method         | Disabled behavior                                                                                      |   |                                     |
| -------------- | ------------------------------------------------------------------------------------------------------ | - | ----------------------------------- |
| `inc()`        | Returns `0`; no series is created or updated                                                           |   |                                     |
| `set()`        | Returns `Number(value)                                                                                 |   | 0`; no series is created or updated |
| `add()`        | Returns `0`; no series is created or updated                                                           |   |                                     |
| `observe()`    | Returns `undefined`; no histogram is created or updated                                                |   |                                     |
| `startTimer()` | Still returns a closure; completion returns elapsed seconds, while its `observe()` call stores nothing |   |                                     |
| `snapshot()`   | Returns registry metadata and currently retained series                                                |   |                                     |
| `reset()`      | Clears Maps and resets accounting normally                                                             |   |                                     |

Detailed per-method coercion and return behavior is covered with the mutation APIs.

## **17.3 Disabled snapshot**

```js
const metrics = new RedisMetrics({
  enabled: false,
});

metrics.inc('operations_total');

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

## **17.4 Shared facade option**

When `RedisObservability` creates its default components, the top-level `enabled` option is passed to both `RedisMetrics` and `FlightRecorder`.

```js
const observability = new RedisObservability({
  enabled: false,
});

console.log(observability.metrics.enabled);
// false

console.log(observability.flight.enabled);
// false
```

An explicitly injected `RedisMetrics` instance retains its own existing configuration.

## **17.5 Directly changing `enabled`**

The field is writable at runtime, but the class provides no validated configuration method.

Treat direct changes such as:

```js
metrics.enabled = false;
```

as visible but unstable behavior.

There is no event, transition callback, or ownership contract associated with reassignment.

---

# **18. Snapshot Model**

## **18.1 Signature**

```js
snapshot()
```

## **18.2 Return shape**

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

## **18.3 Field matrix**

| Field           | Type    | Meaning                              |
| --------------- | ------- | ------------------------------------ |
| `enabled`       | Boolean | Current registry enable flag         |
| `prefix`        | String  | Normalized prefix                    |
| `createdAt`     | Number  | Construction or last-reset timestamp |
| `uptimeMs`      | Number  | `Date.now() - createdAt`             |
| `droppedSeries` | Number  | Rejected new-series attempt count    |
| `counters`      | Array   | Cloned counter entries               |
| `gauges`        | Array   | Cloned gauge entries                 |
| `histograms`    | Array   | Cloned histogram entries             |

The snapshot does not include:

```txt
maxSeries
internal Map keys
Map object references
internal helper functions
```

## **18.4 Counter and gauge snapshot entries**

Each entry is newly created:

```js
{
  name,
  labels: {
    // copied labels
  },
  value,
}
```

## **18.5 Histogram snapshot entries**

Each histogram result is newly created:

```js
{
  name,
  labels: {
    // copied labels
  },
  buckets: [
    // copied array
  ],
  counts: [
    // copied array
  ],
  sum,
  count,
}
```

## **18.6 Clone boundary**

For the current entry shapes, these snapshot mutations do not modify registry state:

```js
const snapshot = metrics.snapshot();

snapshot.counters[0].value = 999;
snapshot.counters[0].labels.command = 'CHANGED';

snapshot.histograms[0]?.buckets.push(999);
snapshot.histograms[0]?.counts.push(999);
```

A later snapshot is created from the retained Map entries, not the modified snapshot copies.

## **18.7 Snapshot order**

The source builds arrays using:

```js
Array.from(map.values())
```

Snapshot entries therefore follow each Map’s current iteration order.

The registry does not sort snapshot entries by metric name or labels.

Updating an existing Map key does not create a source-defined alphabetical ordering.

## **18.8 Snapshot cost**

`snapshot()` synchronously traverses every stored entry.

For histograms, it also copies every bucket and count array.

The operation does not stream or paginate results.

## **18.9 Snapshot does not reset state**

Calling:

```js
metrics.snapshot()
```

does not:

* Clear measurements.
* Reset `droppedSeries`.
* Change `createdAt`.
* Alter the admission budget.
* Mutate Map entries.

---

# **19. Reset Behavior**

## **19.1 Signature**

```js
reset()
```

## **19.2 Exact state changes**

`reset()` performs:

```js
this.counters.clear();
this.gauges.clear();
this.histograms.clear();
this.droppedSeries = 0;
this.createdAt = Date.now();
```

## **19.3 Preserved configuration**

Reset does not change:

```txt
enabled
prefix
maxSeries
Map object identities
```

## **19.4 Return value**

`reset()` has no explicit return statement.

It returns:

```js
undefined
```

## **19.5 Example**

```js
const metrics = new RedisMetrics({
  prefix: 'checkout',
  maxSeries: 64,
});

metrics.inc('operations_total');
metrics.set('pending', 3);
metrics.observe('duration', 0.01);

const previousCreatedAt = metrics.createdAt;

metrics.reset();

const snapshot = metrics.snapshot();

console.log(snapshot.counters);      // []
console.log(snapshot.gauges);        // []
console.log(snapshot.histograms);    // []
console.log(snapshot.droppedSeries); // 0
console.log(snapshot.prefix);        // 'checkout'
console.log(metrics.maxSeries);      // 64
console.log(snapshot.createdAt >= previousCreatedAt);
// true
```

## **19.6 No partial reset**

The class does not provide separate operations for:

```txt
counter reset only
gauge reset only
histogram reset only
one metric name
one label series
droppedSeries only
creation timestamp only
```

---

# **20. Public-By-Return Snapshot Inventory**

| Origin                    | Returned surface            | Ownership     |
| ------------------------- | --------------------------- | ------------- |
| `snapshot()`              | Top-level registry snapshot | Newly created |
| `snapshot().counters`     | Counter-entry array         | Newly created |
| Counter snapshot entry    | `{ name, labels, value }`   | Newly created |
| Counter snapshot labels   | Plain object                | Newly created |
| `snapshot().gauges`       | Gauge-entry array           | Newly created |
| Gauge snapshot entry      | `{ name, labels, value }`   | Newly created |
| Gauge snapshot labels     | Plain object                | Newly created |
| `snapshot().histograms`   | Histogram-entry array       | Newly created |
| Histogram snapshot entry  | Full histogram report       | Newly created |
| Histogram snapshot labels | Plain object                | Newly created |
| Histogram `buckets`       | Numeric array               | Copied        |
| Histogram `counts`        | Numeric array               | Copied        |

No returned snapshot object is frozen by this module.

---

# **21. Direct Map Access**

The runtime-visible Maps permit ordinary JavaScript access:

```js
metrics.counters
metrics.gauges
metrics.histograms
```

They are not underscored, but the current class does not establish their direct mutation as a stable API.

## **21.1 Why direct mutation is unsafe**

Writing directly can bypass:

* Prefix application.
* Name sanitization.
* Label sorting.
* Label-value filtering.
* Label string conversion.
* Label freezing.
* Internal series-key construction.
* Shared cardinality admission.
* `droppedSeries` accounting.
* Expected entry shapes.

For example:

```js
metrics.counters.set('custom', {
  anything: true,
});
```

creates an entry that `snapshot()` may expose in an incomplete shape and that `formatPrometheus()` may not handle as intended.

## **21.2 No stable internal-key contract**

The internal Map key contains implementation-specific formatting based on:

```txt
normalized metric name
normalized labels
JSON-quoted values
```

Do not construct or depend on that string externally.

## **21.3 No direct replacement contract**

Assignments such as:

```js
metrics.counters = new Map();
```

are possible JavaScript operations, but no setter validation, synchronization, or lifecycle handling exists.

Treat such reassignment as unstable.

---

# **22. Concurrency and Process Scope**

## **22.1 Synchronous mutations**

All registry mutation methods are synchronous.

They return before another asynchronous callback can run on the same JavaScript event-loop thread.

No method returns a Promise.

## **22.2 Shared instance state**

Every caller using the same `RedisMetrics` instance updates the same three Maps.

```txt
operation A ─┐
operation B ─┼─► one RedisMetrics instance
operation C ─┘
```

Labels do not create isolated registries; they create additional entries inside the same registry.

## **22.3 No cross-process sharing**

Separate Node.js processes have separate registry instances and memory.

The class does not:

* Merge process snapshots.
* Use shared memory.
* Send IPC messages.
* Persist measurements.
* Coordinate cluster workers.

## **22.4 No worker-thread aggregation**

A registry object is not automatically shared with worker threads.

Explicit application-level transfer or aggregation would be required.

That behavior is outside this subsystem.

## **22.5 No locking API**

The class defines no:

```txt
lock
mutex
transaction
atomic batch
compare-and-swap
```

API.

It relies on ordinary synchronous JavaScript execution within the owning runtime.

---

# **23. Performance Characteristics**

## **23.1 Name normalization occurs on every mutation call**

Each update invokes:

```txt
sanitize metric name
check prefix
normalize labels
construct series key
perform Map lookup
```

This occurs even when the series already exists.

## **23.2 Label normalization allocates**

For object labels, each call creates:

* A key array through `Object.keys()`.
* A sorted key order.
* A new normalized object.
* String-converted values.
* A frozen normalized object.
* An internal series-key string.

Using no labels avoids the sort but still creates a new frozen empty object during normalization.

## **23.3 Admission performs no series scan**

The source calculates the combined total from:

```js
this.counters.size
+ this.gauges.size
+ this.histograms.size
```

It reads three Map sizes and performs no iteration over existing entries for the admission count.

## **23.4 Map-based lookup**

Series retrieval and storage use `Map.has()`, `Map.get()`, and `Map.set()` with the generated key string.

The implementation does not search entry arrays to find a series.

## **23.5 Snapshot allocation**

Every snapshot copies all current entries.

Histogram snapshots also copy:

```txt
bucket arrays
count arrays
```

Repeated snapshots under high cardinality can produce significant temporary allocation.

## **23.6 Series count is not a byte limit**

A valid finite `maxSeries` constrains the number of admitted Map entries.

It does not constrain:

* Metric-name length.
* Label-key length.
* Label-value length.
* Internal key-string length.
* Histogram bucket count.
* Snapshot string size.
* Prometheus output size.

A small number of series can still retain large strings or large histogram arrays.

## **23.7 Dropped attempts still perform normalization work**

The registry constructs the normalized metric name, normalized label object, and series key before admission is checked.

Rejected new-series attempts therefore avoid Map insertion but do not avoid all per-call allocation.

## **23.8 No background cost**

The class creates no polling loop or exporter task.

Work occurs only when callers invoke its methods.

> No benchmark result is established by this subsystem. Measure instrumentation overhead, series cardinality, snapshot cost, formatter allocations, retained flight-record data, and AsyncLocalStorage impact in the deployment environment.

---

# **24. Memory Model**

Under a valid finite effective `maxSeries`, the combined Map-entry count is bounded after normal API admission.

The complete retained memory is not strictly bounded by that count alone.

```txt
registry memory
│
├─ three Map structures
├─ internal key strings
├─ normalized metric-name strings
├─ frozen label objects
├─ label-key strings
├─ label-value strings
├─ numeric entry values
└─ histogram arrays
```

## **24.1 No eviction means long-lived retention**

Once a unique series is admitted, it remains stored until `reset()`.

A series that was used once consumes a budget position for the rest of that registry lifecycle.

## **24.2 Dynamic labels retain converted strings**

Caller values are converted with `String(value)`.

The registry retains the resulting strings, not the original object.

Long converted strings can still consume significant memory.

## **24.3 Invalid effective limits can remove the series-count bound**

These effective values do not establish a finite admission ceiling:

```txt
NaN
Infinity
```

Validate application configuration before constructing the registry when a hard series-count policy is required.

---

# **25. Security and Operational Safety**

## **25.1 No label redaction**

Metric labels are stored and later exposed through snapshots and Prometheus formatting.

Do not place secrets in labels, including:

```txt
passwords
Redis credentials
session tokens
authorization headers
private keys
full connection strings containing credentials
personal information not approved for metrics
```

## **25.2 Names are not redacted**

Metric names are sanitized for characters but not inspected for sensitive content.

Replacing punctuation with underscores is not a confidentiality control.

## **25.3 High-cardinality input can exhaust the budget**

An untrusted label value can consume available series positions.

For example:

```js
metrics.inc('requests_total', 1, {
  suppliedId: userControlledValue,
});
```

Once the budget is full, later new series are rejected regardless of their operational importance.

## **25.4 The first admitted identities retain the capacity**

The registry has no priority or eviction policy.

It cannot preferentially discard untrusted or low-value series to admit a later critical series.

## **25.5 Sanitization collisions can merge measurements**

Distinct caller names or label keys may normalize to the same value.

This can combine measurements that the caller intended to keep separate.

The module provides no collision report.

## **25.6 `maxSeries` must be validated externally**

A truthy nonnumeric value can produce `NaN`, disabling effective admission rejection.

`Infinity` also removes the finite ceiling.

The constructor does not enforce a safe finite integer.

## **25.7 Snapshots contain operational data**

A snapshot exposes:

* Metric names.
* Label keys.
* Label values.
* Current numeric values.
* Histogram distributions.
* Registry age.
* Drop count.

Any route or diagnostic system exposing that snapshot must apply its own authentication and authorization.

`RedisMetrics` implements no network security boundary.

---

# **26. Error Contract**

`RedisMetrics` defines no custom error class and no custom error message.

All methods are synchronous.

## **26.1 Error matrix**

| Operation                | Possible origin                                     | Behavior                            |
| ------------------------ | --------------------------------------------------- | ----------------------------------- |
| `new RedisMetrics(null)` | Property access on `null`                           | Native synchronous JavaScript error |
| Prefix normalization     | Caller-defined string conversion                    | Exception propagates synchronously  |
| `maxSeries` conversion   | `Number()` on unusual input                         | Exception propagates synchronously  |
| Label enumeration        | `Object.keys()` or Proxy traps                      | Exception propagates synchronously  |
| Label value access       | Property getter                                     | Exception propagates synchronously  |
| Label string conversion  | Caller-defined `toString()` or primitive conversion | Exception propagates synchronously  |
| Series-key construction  | Native object/string operations                     | Exception propagates synchronously  |
| Histogram creation       | Supplied bucket iterable or conversion              | Exception propagates synchronously  |
| `snapshot()`             | Directly corrupted internal entry shape             | Native exception may propagate      |

There is no:

```txt
error event
Promise rejection
Redis server error
socket destruction
pending-command rejection
```

originating from this class itself.

## **26.2 No validation wrapper**

The module does not catch malformed or adversarial JavaScript objects and convert failures into a RawNode Redis error type.

Callers receive the original synchronous failure.

---

# **27. Runtime and Compatibility**

`RedisMetrics.js` directly imports:

```txt
node:perf_hooks
```

It uses:

```js
performance.now()
```

for `startTimer()`.

The active package metadata declares:

```txt
ES modules
Node.js >= 20.0.0
```

## **27.1 Runtime requirements**

| Requirement               | Status                                   |
| ------------------------- | ---------------------------------------- |
| Node.js runtime           | Required by current package              |
| ESM imports and exports   | Required                                 |
| `node:perf_hooks`         | Required for timer closures              |
| JavaScript `Map`          | Required                                 |
| `Object.freeze()`         | Required                                 |
| Redis server              | Not required for standalone registry use |
| Redis connection          | Not required                             |
| Browser support           | Not established                          |
| Cross-process aggregation | Not implemented                          |

The registry can be constructed and used without creating a Redis client.

---

# **28. Focused Usage Examples**

## **28.1 Create a registry and inspect normalized output**

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics = new RedisMetrics({
  prefix: 'orders.redis',
  maxSeries: 256,
});

metrics.inc(
  'requests-total',
  1,
  {
    method: 'GET',
    route: '/orders',
  },
);

console.log(metrics.snapshot());
// {
//   enabled: true,
//   prefix: 'orders_redis',
//   createdAt: <number>,
//   uptimeMs: <number>,
//   droppedSeries: 0,
//   counters: [
//     {
//       name: 'orders_redis_requests_total',
//       labels: {
//         method: 'GET',
//         route: '/orders'
//       },
//       value: 1
//     }
//   ],
//   gauges: [],
//   histograms: []
// }
```

## **28.2 Prove label-order independence**

```js
const metrics = new RedisMetrics();

metrics.inc('operations_total', 1, {
  command: 'GET',
  outcome: 'resolved',
});

metrics.inc('operations_total', 1, {
  outcome: 'resolved',
  command: 'GET',
});

const snapshot = metrics.snapshot();

console.log(snapshot.counters.length);
// 1

console.log(snapshot.counters[0].value);
// 2
```

## **28.3 Observe omitted and retained label values**

```js
const metrics = new RedisMetrics();

metrics.inc('operations_total', 1, {
  omittedUndefined: undefined,
  omittedNull: null,
  omittedEmpty: '',
  retainedZero: 0,
  retainedFalse: false,
});

console.log(metrics.snapshot().counters[0].labels);
// {
//   retainedFalse: 'false',
//   retainedZero: '0'
// }
```

Source keys are sorted before storage, so the snapshot’s label-property order follows the normalized construction order.

## **28.4 Demonstrate type-separated series**

```js
const metrics = new RedisMetrics();

metrics.inc('active_operations', 1, {
  component: 'cache',
});

metrics.set('active_operations', 7, {
  component: 'cache',
});

const snapshot = metrics.snapshot();

console.log(snapshot.counters);
// [
//   {
//     name: 'rawnode_redis_active_operations',
//     labels: { component: 'cache' },
//     value: 1
//   }
// ]

console.log(snapshot.gauges);
// [
//   {
//     name: 'rawnode_redis_active_operations',
//     labels: { component: 'cache' },
//     value: 7
//   }
// ]
```

The registry does not prevent the same metric name from being used as both a counter and a gauge.

## **28.5 Reset all registry state**

```js
const metrics = new RedisMetrics({
  prefix: 'worker_redis',
  maxSeries: 64,
});

metrics.inc('jobs_total');
metrics.set('active_jobs', 4);

metrics.reset();

console.log(metrics.snapshot());
// {
//   enabled: true,
//   prefix: 'worker_redis',
//   createdAt: <new timestamp>,
//   uptimeMs: <number>,
//   droppedSeries: 0,
//   counters: [],
//   gauges: [],
//   histograms: []
// }
```

The prefix and `maxSeries` configuration remain unchanged.

---

# **29. Confirmed Limitations**

| Limitation                                    | Consequence                                                    |
| --------------------------------------------- | -------------------------------------------------------------- |
| Explicit updates only                         | The class does not discover Redis activity                     |
| Three separate type Maps                      | The same name and labels can exist under multiple metric types |
| No type-conflict detection                    | Conflicting metric families can reach the formatter            |
| Lossy name sanitization                       | Distinct names can become one metric name                      |
| Lossy label-key sanitization                  | Distinct label keys can overwrite or merge                     |
| Label values become strings                   | Original value types are not retained                          |
| Nullish and empty-string labels are omitted   | Those inputs collapse into the absence of a label              |
| No label schema                               | Arbitrary enumerable keys are accepted                         |
| No label-length limit                         | A label can retain a large string                              |
| Shared `maxSeries` budget                     | One metric type can consume capacity needed by another         |
| Minimum finite threshold is 32                | Smaller finite limits cannot be configured through `maxSeries` |
| Numeric `maxSeries: 0` means 4096             | Zero does not disable the registry                             |
| Fractional limits are not rounded             | A fractional value can admit its ceiling number of entries     |
| `NaN` effective limit                         | New-series admission is no longer rejected                     |
| `Infinity` effective limit                    | No finite cap exists                                           |
| No eviction                                   | Admitted identities remain until reset                         |
| No per-series deletion                        | Only a full registry reset is provided                         |
| Rejected attempts are counted, not identities | Repeating one denied series repeatedly raises `droppedSeries`  |
| `maxSeries` absent from snapshot              | Snapshot consumers cannot derive the configured threshold      |
| Stored entries are mutable                    | Direct unstable Map access can corrupt invariants              |
| Snapshot generation is synchronous            | High-cardinality snapshots allocate and traverse all entries   |
| No persistence                                | All metrics are lost when the process exits                    |
| No aggregation                                | Processes and worker threads retain independent state          |
| No HTTP exporter                              | The registry returns data but serves nothing                   |
| No redaction                                  | Sensitive names or labels remain exposed                       |
| No events                                     | Admission drops and reset actions emit no notification         |
| No close/destroy lifecycle                    | The registry remains usable until it becomes unreachable       |

---

# **30. Registry Summary**

`RedisMetrics` applies the following pipeline to every supported measurement:

```txt
explicit caller update
        │
        ▼
normalize prefixed metric name
        │
        ▼
sort, filter, sanitize, and stringify labels
        │
        ▼
construct metric-type-local series identity
        │
        ▼
admit existing identity
or evaluate shared new-series budget
        │
        ├─► mutate counter/gauge/histogram Map
        └─► increment droppedSeries when denied
        │
        ▼
clone current state through snapshot()
```

The registry’s central guarantees are:

1. Names receive one deterministic prefixing and character-replacement pass.
2. Ordinary label-object insertion order does not change series identity.
3. Nullish and empty-string label values are omitted.
4. Remaining label values become strings.
5. A valid finite `maxSeries` budget is shared across all three metric types.
6. Existing series remain updatable after the budget is reached.
7. Rejected new-series attempts are counted but not retained.
8. No eviction or individual deletion occurs.
9. Snapshots clone the current entry data instead of returning Map references.
10. All state remains synchronous and process-local.

Reply: “Begin Chapter 6” to continue.
